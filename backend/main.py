"""PermitPulse backend: serves the website and connects it to the Supabase database.

Forecasts come from the OLS fit in ml/ols_model.json. The database stores saved projects only.

Security:
  - Every query uses parameters, never string building.
  - Saved projects belong to the browser that saved them (a random key kept in that browser).
    Others cannot see or delete them. The three example projects are read-only.
  - Saves are rate limited and the table has a size cap, so nobody can fill the database.
  - Database use is limited to a few connections at a time.
  - The page is sent with strict security headers (CSP, no framing, HTTPS only).
  - No API docs, no cross-site access, no error details.
"""
import base64
import hashlib
import json
import math
import os
import re
import threading
import time
from collections import deque
from contextlib import contextmanager
from datetime import date, timedelta
from pathlib import Path
from typing import Literal

import psycopg
from fastapi import FastAPI, Header, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import HTMLResponse, JSONResponse
from psycopg.rows import dict_row
from pydantic import BaseModel, ConfigDict, Field, field_validator

ROOT = Path(__file__).resolve().parent.parent
MODEL_FILE = ROOT / "ml" / "ols_model.json"
MODEL = json.loads(MODEL_FILE.read_text(encoding="utf-8"))
LINEAR_MODEL = MODEL["name"]

MAX_BODY_BYTES = 16_384          # a project is well under 1 KB
MAX_PROJECTS = 2_000             # whole table
MAX_PROJECTS_PER_BROWSER = 100
SAVES_PER_MINUTE = 30            # across everyone
DB_REQUESTS_PER_MINUTE = 300     # across everyone
DB_CONNECTIONS = 4               # at the same time
HEALTH_CACHE_SECONDS = 15

COMMUNITY_BOARDS = {
    int(term[len("Community Board["):-1])
    for term in MODEL["coefficients"]
    if term.startswith("Community Board[")
}
COMMUNITY_BOARDS.add(int(MODEL["references"]["Community Board"]))
BOROUGH_BY_DIGIT = {"1": "Manhattan", "2": "Bronx", "3": "Brooklyn", "4": "Queens", "5": "Staten Island"}

# No public API docs: the only client is our own page
app = FastAPI(title="PermitPulse", docs_url=None, redoc_url=None, openapi_url=None)


# ---------- The page, its fonts and security headers ----------

PAGE = (ROOT / "index.html").read_text(encoding="utf-8")
FONTS = {name: (ROOT / "fonts" / name).read_bytes() for name in ("overpass.woff2", "public-sans.woff2")}


def script_hashes(html):
    # Only the page's own inline scripts may run (CSP hashes), nothing injected
    return " ".join(
        "'sha256-" + base64.b64encode(hashlib.sha256(body.encode("utf-8")).digest()).decode() + "'"
        for body in re.findall(r"<script>(.*?)</script>", html, re.S)
    )


CSP = (
    "default-src 'none'; "
    f"script-src 'self' {script_hashes(PAGE)}; "
    "style-src 'self' 'unsafe-inline'; "
    "font-src 'self'; img-src 'self' data:; connect-src 'self'; "
    "base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
)
SECURITY_HEADERS = {
    "Content-Security-Policy": CSP,
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
}


@app.middleware("http")
async def guard(request: Request, call_next):
    if request.method in ("POST", "PUT", "PATCH"):
        length = request.headers.get("content-length")
        if length is None:
            return JSONResponse({"detail": "Request body needs a length."}, status_code=411)
        if not length.isdigit() or int(length) > MAX_BODY_BYTES:
            return JSONResponse({"detail": "Request body is too large."}, status_code=413)
    response = await call_next(request)
    for key, value in SECURITY_HEADERS.items():
        response.headers[key] = value
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(RequestValidationError)
async def bad_input(request: Request, exc: RequestValidationError):
    # Say which field is wrong without echoing back what was sent
    errors = [{"loc": [str(part) for part in e.get("loc", ())][-2:], "msg": str(e.get("msg", "Invalid value"))}
              for e in exc.errors()[:10]]
    return JSONResponse({"detail": errors}, status_code=422)


@app.get("/", include_in_schema=False)
def home():
    return HTMLResponse(PAGE, headers={"Cache-Control": "no-cache"})


@app.get("/fonts/{name}", include_in_schema=False)
def font(name: str):
    data = FONTS.get(name)
    if data is None:
        raise HTTPException(404, "Not found")
    return Response(data, media_type="font/woff2", headers={"Cache-Control": "public, max-age=31536000, immutable"})


# ---------- Input ----------

class ProjectIn(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    name: str = Field("", max_length=200)
    review_type: Literal["Professional Certification", "Standard Plan Examination"]
    job_type: Literal[
        "Alteration",
        "New Building",
        "Alteration CO",
        "ALT-CO - New Building with Existing Elements to Remain",
        "Full Demolition",
    ]
    owner_type: Literal[
        "Corporation",
        "Individual",
        "Partnership",
        "Non-Profit Organization Owned and Operated",
        "Condo Unit Owner or Co-Op Tenant-shareholder",
        "NYCHA/HHC Owned and Operated",
        "School Construction Authority",
        "NYC Agency",
        "Other Government Owned and Operated",
        "HPD",
    ]
    building_code: Literal["2022", "2014", "1968", "Prior to 1968", "2008"]
    community_board: int
    floor_area: float = Field(ge=0, le=50_000_000)
    special_inspections: int = Field(ge=0, le=23)
    nycecc: bool
    curb_cut: bool
    sprinkler: bool
    shed: bool
    planned_filing_date: date

    @field_validator("name")
    @classmethod
    def clean_name(cls, value):
        # drop control and invisible formatting characters (e.g. right-to-left overrides)
        return "".join(ch for ch in value if ch.isprintable()).strip()

    @field_validator("community_board")
    @classmethod
    def known_board(cls, value):
        if value not in COMMUNITY_BOARDS:
            raise ValueError("unknown community board")
        return value

    @field_validator("planned_filing_date")
    @classmethod
    def sensible_date(cls, value):
        if not date(2020, 1, 1) <= value <= date(2035, 12, 31):
            raise ValueError("must be between 2020 and 2035")
        return value


def borough_for(board):
    return BOROUGH_BY_DIGIT.get(str(board)[0], "Manhattan")


def owner_hash(key, required):
    """The browser's random key -> the hash we store. The key itself is never stored."""
    if key is None and not required:
        return None
    if key is None or not re.fullmatch(r"[0-9a-f]{64}", key):
        raise HTTPException(400, "Missing or invalid browser key.")
    return hashlib.sha256(key.encode()).hexdigest()


# ---------- Limits ----------

class RateLimit:
    def __init__(self, count, seconds):
        self.count, self.seconds = count, seconds
        self.times = deque()
        self.lock = threading.Lock()

    def allow(self):
        now = time.monotonic()
        with self.lock:
            while self.times and now - self.times[0] > self.seconds:
                self.times.popleft()
            if len(self.times) >= self.count:
                return False
            self.times.append(now)
            return True


save_limit = RateLimit(SAVES_PER_MINUTE, 60)
db_limit = RateLimit(DB_REQUESTS_PER_MINUTE, 60)
db_slots = threading.BoundedSemaphore(DB_CONNECTIONS)


def connect():
    url = os.environ.get("DATABASE_URL")
    if not url:
        raise HTTPException(503, "The server has no database connection.")
    options = {"row_factory": dict_row, "prepare_threshold": None, "connect_timeout": 10}
    if "sslmode" not in url:
        options["sslmode"] = "require"  # always encrypt the connection to Supabase
    try:
        # prepare_threshold=None keeps this working with Supabase's connection pooler
        return psycopg.connect(url, **options)
    except psycopg.OperationalError:
        raise HTTPException(503, "Could not reach the database. Try again in a minute.")


@contextmanager
def database():
    if not db_limit.allow():
        raise HTTPException(429, "Too many requests right now. Try again in a minute.")
    if not db_slots.acquire(timeout=10):
        raise HTTPException(503, "The server is busy. Try again in a moment.")
    try:
        with connect() as conn:
            yield conn
    finally:
        db_slots.release()


# ---------- Dates ----------

def add_business_days(start, n):
    try:
        import holidays
        closed = holidays.US(subdiv="NY", years=range(start.year, start.year + 4), observed=True)
    except ImportError:
        closed = {}
    day, left = start, int(round(n))
    while left > 0:
        day += timedelta(days=1)
        if day.weekday() < 5 and day not in closed:
            left -= 1
    return day


def to_date(start, days, unit):
    if unit == "business_days":
        return add_business_days(start, days)
    return start + timedelta(days=int(round(days)))


# ---------- Linear regression (coefficients from ml/ols_model.json) ----------

def term_label(term):
    if term == "log Floor Area":
        return "Floor area"
    if term == "Special Inspection Count":
        return "Special inspections"
    if term.endswith("]") and "[" in term:
        name, level = term[:-1].split("[", 1)
        prefix = {
            "Filing Review Type": "Review",
            "Job Type": "Job type",
            "Owner Type": "Owner",
            "Review Building Code": "Building code",
            "Community Board": "Community board",
        }.get(name, name)
        return prefix + ": " + level
    return term


def term_value(term, p):
    """x for one coefficient. A dropped reference level is 0 for every dummy of that category."""
    if term == "(Intercept)":
        return 1.0
    if term == "log Floor Area":
        return math.log1p(p.floor_area)
    if term == "Special Inspection Count":
        return float(p.special_inspections)
    if term == "In Compliance with NYCECC":
        return 1.0 if p.nycecc else 0.0
    if term == "Curb Cut":
        return 1.0 if p.curb_cut else 0.0
    if term == "Sprinkler":
        return 1.0 if p.sprinkler else 0.0
    if term == "Shed":
        return 1.0 if p.shed else 0.0
    if term.endswith("]") and "[" in term:
        name, level = term[:-1].split("[", 1)
        actual = {
            "Filing Review Type": p.review_type,
            "Job Type": p.job_type,
            "Owner Type": p.owner_type,
            "Review Building Code": p.building_code,
            "Community Board": str(p.community_board),
        }.get(name)
        return 1.0 if actual == level else 0.0
    return 0.0


def linear_forecast(p):
    base, total, factors = 0.0, 0.0, []
    for term, estimate in MODEL["coefficients"].items():
        days = estimate * term_value(term, p)
        total += days
        if term == "(Intercept)":
            base = days
        elif abs(days) >= 0.05:
            factors.append({"label": term_label(term), "days": round(days, 1)})
    factors.sort(key=lambda f: -abs(f["days"]))
    other = total - base - sum(f["days"] for f in factors)
    if abs(other) >= 0.05:
        factors.append({"label": "Other small factors", "days": round(other, 1)})

    # 80% range: +/- 1.2816 residual standard errors around the prediction
    spread = 1.2816 * MODEL["residual_std_error"]
    p50 = max(0.0, total)
    return {
        "model": LINEAR_MODEL,
        "model_type": "linear_regression",
        "unit": "calendar_days",
        "p50_days": round(p50, 1),
        "low_days": round(max(0.0, total - spread), 1),
        "high_days": round(max(p50, total + spread), 1),
        "base_days": round(base, 1),
        "factors": factors,
        "model_info": {"r_squared": round(MODEL["r_squared"], 3), "n_obs": MODEL["n_obs"]},
        "notes": ["Calendar days from filing to approval. The range is about an 80% interval around the prediction."],
    }


def forecast(p):
    return with_dates(linear_forecast(p), p.planned_filing_date)


def with_dates(result, start):
    for key in ("p50", "low", "high"):
        result[key + "_date"] = to_date(start, result[key + "_days"], result["unit"]).isoformat()
    return result


# ---------- API ----------

_health_cache = {"at": 0.0, "database": None}


@app.get("/api/health")
def health():
    status = {"server": "ok", "model": LINEAR_MODEL}
    if time.monotonic() - _health_cache["at"] > HEALTH_CACHE_SECONDS:
        try:
            with database() as conn:
                conn.execute("select 1")
            _health_cache["database"] = "connected"
        except HTTPException:
            _health_cache["database"] = "unavailable"
        _health_cache["at"] = time.monotonic()
    status["database"] = _health_cache["database"]
    return status


@app.post("/api/predict")
def predict(p: ProjectIn):
    return forecast(p)


@app.get("/api/projects")
def list_projects(x_owner_key: str | None = Header(None)):
    owner = owner_hash(x_owner_key, required=False)
    with database() as conn:
        rows = conn.execute(
            """
            select p.id, p.name, p.borough, p.job_type, p.review_type, p.owner_type, p.building_code,
                   p.community_board, p.floor_area, p.special_inspections, p.nycecc, p.curb_cut,
                   p.sprinkler, p.shed, p.planned_filing_date,
                   f.model_name, f.predicted_days, f.low_days, f.high_days, f.unit,
                   coalesce(p.owner_hash = %(owner)s, false) as mine
            from projects p
            left join lateral (
                select * from forecasts where project_id = p.id order by created_at desc, id desc limit 1
            ) f on true
            where p.owner_hash is null or p.owner_hash = %(owner)s
            order by p.created_at desc, p.id desc
            limit 100
            """,
            {"owner": owner},
        ).fetchall()
    for row in rows:
        row["p50_date"] = None
        if row["predicted_days"] is not None:
            row["p50_date"] = to_date(row["planned_filing_date"], float(row["predicted_days"]), row["unit"]).isoformat()
    return rows


@app.post("/api/projects", status_code=201)
def save_project(p: ProjectIn, x_owner_key: str | None = Header(None)):
    owner = owner_hash(x_owner_key, required=True)
    if not save_limit.allow():
        raise HTTPException(429, "Too many saves right now. Try again in a minute.")
    result = forecast(p)
    with database() as conn:
        counts = conn.execute(
            "select count(*) as total, count(*) filter (where owner_hash = %s) as mine from projects", [owner]
        ).fetchone()
        if counts["total"] >= MAX_PROJECTS:
            raise HTTPException(503, "Saving is paused because the database is full.")
        if counts["mine"] >= MAX_PROJECTS_PER_BROWSER:
            raise HTTPException(429, f"You can keep up to {MAX_PROJECTS_PER_BROWSER} projects. Delete some to save more.")
        conn.execute(
            """
            insert into model_runs (name, description, n_obs, r_squared, adj_r_squared, residual_std_error)
            values (%s, %s, %s, %s, %s, %s)
            on conflict (name) do update set
              n_obs = excluded.n_obs,
              r_squared = excluded.r_squared,
              adj_r_squared = excluded.adj_r_squared,
              residual_std_error = excluded.residual_std_error
            """,
            [LINEAR_MODEL,
             "OLS of calendar days to first permit on the 11-predictor specification",
             MODEL["n_obs"], MODEL["r_squared"], MODEL["adj_r_squared"], MODEL["residual_std_error"]],
        )
        try:
            project = conn.execute(
                """
                insert into projects (name, borough, job_type, review_type, owner_type, building_code,
                                      community_board, floor_area, special_inspections, nycecc, curb_cut,
                                      sprinkler, shed, planned_filing_date, owner_hash)
                values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                returning id
                """,
                [p.name or "Untitled project", borough_for(p.community_board), p.job_type, p.review_type,
                 p.owner_type, p.building_code, p.community_board, p.floor_area, p.special_inspections,
                 p.nycecc, p.curb_cut, p.sprinkler, p.shed, p.planned_filing_date, owner],
            ).fetchone()
        except psycopg.errors.UndefinedColumn:
            raise HTTPException(503, "The database needs db/004_ols_inputs.sql before projects can be saved.")
        conn.execute(
            """
            insert into forecasts (project_id, model_name, predicted_days, low_days, high_days, unit)
            values (%s, %s, %s, %s, %s, %s)
            """,
            [project["id"], result["model"], result["p50_days"], result["low_days"], result["high_days"], result["unit"]],
        )
    return {"id": project["id"], "forecast": result}


@app.delete("/api/projects/{project_id}", status_code=204)
def delete_project(project_id: int, x_owner_key: str | None = Header(None)):
    owner = owner_hash(x_owner_key, required=True)
    with database() as conn:
        # only the browser that saved a project can delete it; the examples have no owner
        deleted = conn.execute(
            "delete from projects where id = %s and owner_hash = %s", [project_id, owner]
        ).rowcount
    if deleted == 0:
        raise HTTPException(404, "Project not found")
    return Response(status_code=204)

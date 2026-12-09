"""PermitPulse app: a Flask API and a React page.

The page shows a sample from the database, and forecasts a permit's approval date with
the fitted v1 regression in model.json (fitted in the permitpulse-model repo).
Signed-in users can save projects and default answers. The forecast works without an account.

Run locally: python main.py, and in another terminal: cd frontend && npm install && npm run dev
Then open the Vite address (http://127.0.0.1:5173). Vite proxies /api to this app.
"""
import json
import math
import os
import secrets
import urllib.error
import urllib.parse
import urllib.request
from contextlib import contextmanager
from datetime import date, timedelta
from pathlib import Path

import psycopg
from flask import Flask, jsonify, redirect, request, send_file, send_from_directory, session
from psycopg.types.json import Json
from werkzeug.middleware.proxy_fix import ProxyFix

HERE = Path(__file__).parent
DIST = HERE / "frontend" / "dist"


def load_env():
    """Fill in variables from .env without overriding ones already set (Railway)."""
    path = HERE / ".env"
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


load_env()
DATABASE_URL = os.environ.get("DATABASE_URL")
MODEL = json.loads((HERE / "model.json").read_text(encoding="utf-8"))

app = Flask(__name__)
app.wsgi_app = ProxyFix(app.wsgi_app, x_proto=1, x_host=1)
app.secret_key = os.environ.get("SESSION_SECRET") or "dev-only-secret"
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    PERMANENT_SESSION_LIFETIME=timedelta(days=30),
)


@app.before_request
def session_cookie_flags():
    app.config["SESSION_COOKIE_SECURE"] = request.is_secure


def clean_inputs(inputs):
    """Check the calculator answers and return them in model order."""
    if not isinstance(inputs, dict):
        raise ValueError("Check the form and try again.")
    cleaned = {}
    for x in MODEL["inputs"]:
        value = inputs.get(x["name"])
        if x["type"] == "category":
            if value != x["reference"] and value not in x["effects"]:
                raise ValueError(f"Choose a {x['label'].lower()}.")
            cleaned[x["name"]] = value
        elif x["type"] == "yes/no":
            if not isinstance(value, bool):
                raise ValueError(f"Answer yes or no: {x['label']}.")
            cleaned[x["name"]] = value
        else:
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 <= value <= x["max"]:
                raise ValueError(f"Enter a number from 0 to {x['max']:,} for {x['label'].lower()}.")
            cleaned[x["name"]] = value
    return cleaned


def default_inputs():
    inputs = {}
    for x in MODEL["inputs"]:
        if x["type"] == "category":
            inputs[x["name"]] = x["reference"]
        elif x["type"] == "yes/no":
            inputs[x["name"]] = False
        else:
            inputs[x["name"]] = 1500 if x.get("log") else 0
    return inputs


def predict_days(inputs):
    """The v1 regression: intercept + the effect of each input, in calendar days."""
    cleaned = clean_inputs(inputs)
    days = MODEL["intercept"]
    for x in MODEL["inputs"]:
        value = cleaned[x["name"]]
        if x["type"] == "category":
            days += x["effects"].get(value, 0.0)  # the most common level is the reference: 0 days
        elif x["type"] == "yes/no":
            days += x["coefficient"] if value else 0.0
        else:
            days += x["coefficient"] * (math.log1p(value) if x.get("log") else value)
    return max(0, round(days))  # a straight line can dip below zero; a permit can't


def decide(approval_date, start_date):
    """Decision rule: book the crew only if the permit should be approved by the day work starts."""
    return "book" if approval_date <= start_date else "wait"


def error_message(error):
    message = str(error)
    return message if message.endswith(".") else "Check the form and try again."


@contextmanager
def connect():
    if not DATABASE_URL:
        raise RuntimeError("No database connected.")
    with psycopg.connect(DATABASE_URL, connect_timeout=30) as conn:
        conn.execute((HERE / "db" / "schema.sql").read_text())
        yield conn


def require_user():
    user_id = session.get("user_id")
    if not user_id:
        return None, (jsonify({"error": "Sign in first."}), 401)
    return user_id, None


def project_json(row):
    inputs = row[4]
    if isinstance(inputs, str):
        inputs = json.loads(inputs)
    return {
        "id": row[0],
        "name": row[1],
        "filing_date": row[2].isoformat(),
        "start_date": row[3].isoformat(),
        "inputs": inputs,
    }


def http_json(url, data=None, headers=None):
    req_headers = {"Accept": "application/json", "User-Agent": "PermitPulse"}
    body = None
    if data is not None:
        body = urllib.parse.urlencode(data).encode()
        req_headers["Content-Type"] = "application/x-www-form-urlencoded"
    if headers:
        req_headers.update(headers)
    req = urllib.request.Request(url, data=body, headers=req_headers)
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            return json.loads(resp.read().decode())
    except urllib.error.HTTPError as error:
        error.read()
        raise RuntimeError("Sign-in failed.") from error


def callback_url(provider):
    return request.host_url.rstrip("/") + f"/api/auth/{provider}/callback"


def start_oauth(provider, authorize_url, extra):
    client_id = os.environ.get(f"{provider.upper()}_CLIENT_ID")
    if not client_id or not os.environ.get("SESSION_SECRET"):
        return jsonify({"error": "Sign-in is not configured."}), 503
    state = secrets.token_urlsafe(24)
    session.permanent = True
    session["oauth_state"] = state
    session["oauth_provider"] = provider
    query = {"client_id": client_id, "redirect_uri": callback_url(provider), "state": state, **extra}
    return redirect(authorize_url + "?" + urllib.parse.urlencode(query))


def finish_oauth(provider, account_id, display_name, email):
    with connect() as conn:
        row = conn.execute(
            """
            insert into users (provider, provider_account_id, display_name, email)
            values (%s, %s, %s, %s)
            on conflict (provider, provider_account_id) do update
            set display_name = excluded.display_name, email = excluded.email
            returning id
            """,
            (provider, account_id, display_name or "PermitPulse user", email),
        ).fetchone()
    session.permanent = True
    session["user_id"] = row[0]
    session.pop("oauth_state", None)
    session.pop("oauth_provider", None)
    return redirect("/")


def oauth_state_ok(provider):
    state = request.args.get("state", "")
    saved = session.get("oauth_state", "")
    if not state or not saved or len(state) != len(saved):
        return False
    return secrets.compare_digest(state, saved) and session.get("oauth_provider") == provider


@app.get("/")
def page():
    built = DIST / "index.html"
    if built.is_file():
        return send_file(built)
    return ("Build the page first: cd frontend && npm install && npm run build", 503)


@app.get("/assets/<path:name>")
def frontend_assets(name):
    return send_from_directory(DIST / "assets", name)


@app.get("/static/<path:name>")
def font_file(name):
    built = DIST / "static" / name
    folder = DIST / "static" if built.is_file() else HERE / "static"
    return send_from_directory(folder, name)


@app.get("/api/sample")
def sample():
    if not DATABASE_URL:
        return jsonify([])
    try:
        with connect() as conn:
            rows = conn.execute(
                "select job_filing_number, job_type, days_to_permit from filings order by filing_date limit 3"
            ).fetchall()
    except (psycopg.Error, RuntimeError, OSError):
        return jsonify([])
    return jsonify([{"job_filing_number": r[0], "job_type": r[1], "days_to_permit": r[2]} for r in rows])


@app.get("/api/model")
def model():
    return jsonify(MODEL)


@app.post("/api/forecast")
def forecast():
    body = request.get_json(silent=True) or {}
    try:
        filing_date = date.fromisoformat(body.get("filing_date", ""))
        start_date = date.fromisoformat(body.get("start_date", ""))
        days = predict_days(body.get("inputs") or {})
        approval_date = filing_date + timedelta(days=days)
    except (ValueError, TypeError, AttributeError, OverflowError) as error:
        return jsonify({"error": error_message(error)}), 400
    return jsonify({
        "days": days,
        "approval_date": approval_date.isoformat(),
        "decision": decide(approval_date, start_date),
    })


@app.get("/api/auth/google")
def auth_google():
    return start_oauth("google", "https://accounts.google.com/o/oauth2/v2/auth", {
        "response_type": "code",
        "scope": "openid email profile",
    })


@app.get("/api/auth/google/callback")
def auth_google_callback():
    if not oauth_state_ok("google") or not request.args.get("code"):
        return redirect("/?auth=failed")
    try:
        token = http_json("https://oauth2.googleapis.com/token", {
            "code": request.args["code"],
            "client_id": os.environ["GOOGLE_CLIENT_ID"],
            "client_secret": os.environ["GOOGLE_CLIENT_SECRET"],
            "redirect_uri": callback_url("google"),
            "grant_type": "authorization_code",
        })
        profile = http_json(
            "https://www.googleapis.com/oauth2/v2/userinfo",
            headers={"Authorization": f"Bearer {token['access_token']}"},
        )
        return finish_oauth("google", str(profile["id"]), profile.get("name") or profile.get("email"), profile.get("email"))
    except (RuntimeError, KeyError, psycopg.Error, OSError):
        return redirect("/?auth=failed")


@app.get("/api/auth/github")
def auth_github():
    return start_oauth("github", "https://github.com/login/oauth/authorize", {"scope": "read:user user:email"})


@app.get("/api/auth/github/callback")
def auth_github_callback():
    if not oauth_state_ok("github") or not request.args.get("code"):
        return redirect("/?auth=failed")
    try:
        token = http_json("https://github.com/login/oauth/access_token", {
            "code": request.args["code"],
            "client_id": os.environ["GITHUB_CLIENT_ID"],
            "client_secret": os.environ["GITHUB_CLIENT_SECRET"],
            "redirect_uri": callback_url("github"),
        })
        auth = {"Authorization": f"Bearer {token['access_token']}"}
        profile = http_json("https://api.github.com/user", headers=auth)
        email = profile.get("email")
        if not email:
            emails = http_json("https://api.github.com/user/emails", headers=auth)
            primary = next((item for item in emails if item.get("primary")), None)
            email = (primary or emails[0]).get("email") if emails else None
        return finish_oauth("github", str(profile["id"]), profile.get("name") or profile.get("login"), email)
    except (RuntimeError, KeyError, psycopg.Error, OSError, IndexError, StopIteration):
        return redirect("/?auth=failed")


@app.post("/api/auth/logout")
def logout():
    session.clear()
    return "", 204


@app.get("/api/me")
def me():
    user_id, denied = require_user()
    if denied:
        return denied
    try:
        with connect() as conn:
            row = conn.execute("select display_name, provider from users where id = %s", (user_id,)).fetchone()
    except (psycopg.Error, RuntimeError, OSError):
        return jsonify({"error": "No database connected."}), 503
    if not row:
        session.clear()
        return jsonify({"error": "Sign in first."}), 401
    return jsonify({"name": row[0], "provider": row[1]})


@app.get("/api/preferences")
def get_preferences():
    user_id, denied = require_user()
    if denied:
        return denied
    try:
        with connect() as conn:
            row = conn.execute("select inputs from preferences where user_id = %s", (user_id,)).fetchone()
    except (psycopg.Error, RuntimeError, OSError):
        return jsonify({"error": "No database connected."}), 503
    inputs = row[0] if row else default_inputs()
    if isinstance(inputs, str):
        inputs = json.loads(inputs)
    return jsonify({"inputs": inputs})


@app.put("/api/preferences")
def put_preferences():
    user_id, denied = require_user()
    if denied:
        return denied
    try:
        inputs = clean_inputs((request.get_json(silent=True) or {}).get("inputs") or {})
    except (ValueError, TypeError) as error:
        return jsonify({"error": error_message(error)}), 400
    try:
        with connect() as conn:
            conn.execute(
                """
                insert into preferences (user_id, inputs) values (%s, %s)
                on conflict (user_id) do update set inputs = excluded.inputs
                """,
                (user_id, Json(inputs)),
            )
    except (psycopg.Error, RuntimeError, OSError):
        return jsonify({"error": "No database connected."}), 503
    return jsonify({"inputs": inputs})


@app.get("/api/projects")
def list_projects():
    user_id, denied = require_user()
    if denied:
        return denied
    try:
        with connect() as conn:
            rows = conn.execute(
                """
                select id, name, filing_date, start_date, inputs
                from projects where user_id = %s order by updated_at desc, id desc
                """,
                (user_id,),
            ).fetchall()
    except (psycopg.Error, RuntimeError, OSError):
        return jsonify({"error": "No database connected."}), 503
    return jsonify([project_json(row) for row in rows])


def read_project_body():
    body = request.get_json(silent=True) or {}
    name = str(body.get("name") or "").strip()
    if not name:
        raise ValueError("Name the project.")
    if len(name) > 80:
        raise ValueError("Use a shorter project name.")
    filing_date = date.fromisoformat(body.get("filing_date") or "")
    start_date = date.fromisoformat(body.get("start_date") or "")
    inputs = clean_inputs(body.get("inputs") or {})
    return name, filing_date, start_date, inputs


@app.post("/api/projects")
def create_project():
    user_id, denied = require_user()
    if denied:
        return denied
    try:
        name, filing_date, start_date, inputs = read_project_body()
    except (ValueError, TypeError) as error:
        return jsonify({"error": error_message(error)}), 400
    try:
        with connect() as conn:
            row = conn.execute(
                """
                insert into projects (user_id, name, filing_date, start_date, inputs)
                values (%s, %s, %s, %s, %s)
                returning id, name, filing_date, start_date, inputs
                """,
                (user_id, name, filing_date, start_date, Json(inputs)),
            ).fetchone()
    except psycopg.errors.UniqueViolation:
        return jsonify({"error": "You already have a project with that name."}), 400
    except (psycopg.Error, RuntimeError, OSError):
        return jsonify({"error": "No database connected."}), 503
    return jsonify(project_json(row)), 201


@app.put("/api/projects/<int:project_id>")
def update_project(project_id):
    user_id, denied = require_user()
    if denied:
        return denied
    try:
        name, filing_date, start_date, inputs = read_project_body()
    except (ValueError, TypeError) as error:
        return jsonify({"error": error_message(error)}), 400
    try:
        with connect() as conn:
            row = conn.execute(
                """
                update projects
                set name = %s, filing_date = %s, start_date = %s, inputs = %s, updated_at = now()
                where id = %s and user_id = %s
                returning id, name, filing_date, start_date, inputs
                """,
                (name, filing_date, start_date, Json(inputs), project_id, user_id),
            ).fetchone()
    except psycopg.errors.UniqueViolation:
        return jsonify({"error": "You already have a project with that name."}), 400
    except (psycopg.Error, RuntimeError, OSError):
        return jsonify({"error": "No database connected."}), 503
    if not row:
        return jsonify({"error": "That project is not on your account."}), 404
    return jsonify(project_json(row))


@app.delete("/api/projects/<int:project_id>")
def delete_project(project_id):
    user_id, denied = require_user()
    if denied:
        return denied
    try:
        with connect() as conn:
            row = conn.execute(
                "delete from projects where id = %s and user_id = %s returning id",
                (project_id, user_id),
            ).fetchone()
    except (psycopg.Error, RuntimeError, OSError):
        return jsonify({"error": "No database connected."}), 503
    if not row:
        return jsonify({"error": "That project is not on your account."}), 404
    return "", 204


if __name__ == "__main__":
    app.run(debug=True)

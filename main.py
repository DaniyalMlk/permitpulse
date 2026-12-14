"""PermitPulse app: a Flask API and a React page.

The page forecasts a permit's approval date with the fitted
v2 LightGBM models in model_v2/ (fitted in the permitpulse-model repo, applied in permit_model.py).
Signed-in users can save projects and default answers. The forecast works without an account.

Run locally: python main.py, and in another terminal: cd frontend && npm install && npm run dev
Then open the Vite address (http://127.0.0.1:5173). Vite proxies /api to this app.
"""
import json
import os
from contextlib import contextmanager
from datetime import date
from pathlib import Path

import psycopg
from flask import Flask, jsonify, request, send_file, send_from_directory
from psycopg.types.json import Json
from werkzeug.middleware.proxy_fix import ProxyFix

import permit_model
from auth import configure_session, init_auth, require_user
from permit_model import clean_inputs, default_inputs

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

app = Flask(__name__)
# Railway sits behind one proxy, so read the visitor's address from it (sign-in limits count per visitor)
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)
configure_session(app)


def error_message(error):
    message = str(error)
    return message if message.endswith(".") else "Check the form and try again."


def verification_ready(conn):
    row = conn.execute(
        """
        select
            exists (
                select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'users' and column_name = 'email_verified_at'
            )
            and exists (
                select 1 from information_schema.tables
                where table_schema = 'public' and table_name = 'email_verification_tokens'
            )
        """
    ).fetchone()
    return bool(row and row[0])


def auth_schema_ready(conn):
    row = conn.execute(
        """
        select
            exists (
                select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'users' and column_name = 'session_version'
            )
            and exists (
                select 1 from information_schema.tables
                where table_schema = 'public' and table_name = 'password_reset_tokens'
            )
        """
    ).fetchone()
    return bool(row and row[0])


@contextmanager
def connect():
    if not DATABASE_URL:
        raise RuntimeError("No database connected.")
    with psycopg.connect(DATABASE_URL, connect_timeout=30) as conn:
        conn.execute((HERE / "db" / "schema.sql").read_text(encoding="utf-8"))
        if not auth_schema_ready(conn):
            conn.execute((HERE / "db" / "migrations" / "001_email_password_auth.sql").read_text(encoding="utf-8"))
        if not verification_ready(conn):
            conn.execute((HERE / "db" / "migrations" / "002_email_verification.sql").read_text(encoding="utf-8"))
        yield conn


init_auth(app, connect)


PROJECT_COLUMNS = "id, name, filing_date, start_date, inputs, saved_days"


def project_json(row):
    inputs = row[4]
    if isinstance(inputs, str):
        inputs = json.loads(inputs)
    try:
        today = permit_model.forecast(inputs, row[2], row[3])
    except (ValueError, TypeError, OverflowError):
        today = None
    return {
        "id": row[0],
        "name": row[1],
        "filing_date": row[2].isoformat(),
        "start_date": row[3].isoformat(),
        "inputs": inputs,
        "saved_days": row[5],
        "forecast": today,
    }


@app.get("/")
@app.get("/check")
@app.get("/sign-in")
@app.get("/projects")
def page():
    built = DIST / "index.html"
    if built.is_file():
        return send_file(built)
    return ("Build the page first: cd frontend && npm install && npm run build", 503)


@app.get("/reset-password")
@app.get("/reset-password/")
def reset_password_page():
    return page()


@app.get("/verify-email")
@app.get("/verify-email/")
def verify_email_page():
    return page()


@app.get("/assets/<path:name>")
def frontend_assets(name):
    return send_from_directory(DIST / "assets", name)


@app.get("/static/<path:name>")
def font_file(name):
    built = DIST / "static" / name
    folder = DIST / "static" if built.is_file() else HERE / "static"
    return send_from_directory(folder, name)


@app.get("/api/model")
def model():
    return jsonify({
        "name": permit_model.SPEC["name"],
        "inputs": permit_model.INPUTS,
        "scores": permit_model.SCORES,
    })


@app.post("/api/forecast")
def forecast():
    body = request.get_json(silent=True) or {}
    try:
        filing_date = date.fromisoformat(body.get("filing_date", ""))
        start_date = date.fromisoformat(body.get("start_date", ""))
        result = permit_model.forecast(body.get("inputs") or {}, filing_date, start_date)
    except (ValueError, TypeError, AttributeError, OverflowError) as error:
        return jsonify({"error": error_message(error)}), 400
    return jsonify(result)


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
                select id, name, filing_date, start_date, inputs, saved_days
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
    days = permit_model.forecast(inputs, filing_date, start_date)["days"]
    return name, filing_date, start_date, inputs, days


@app.post("/api/projects")
def create_project():
    user_id, denied = require_user()
    if denied:
        return denied
    try:
        name, filing_date, start_date, inputs, days = read_project_body()
    except (ValueError, TypeError, OverflowError) as error:
        return jsonify({"error": error_message(error)}), 400
    try:
        with connect() as conn:
            row = conn.execute(
                f"""
                insert into projects (user_id, name, filing_date, start_date, inputs, saved_days)
                values (%s, %s, %s, %s, %s, %s)
                returning {PROJECT_COLUMNS}
                """,
                (user_id, name, filing_date, start_date, Json(inputs), days),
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
        name, filing_date, start_date, inputs, days = read_project_body()
    except (ValueError, TypeError, OverflowError) as error:
        return jsonify({"error": error_message(error)}), 400
    try:
        with connect() as conn:
            row = conn.execute(
                f"""
                update projects
                set name = %s, filing_date = %s, start_date = %s, inputs = %s, saved_days = %s, updated_at = now()
                where id = %s and user_id = %s
                returning {PROJECT_COLUMNS}
                """,
                (name, filing_date, start_date, Json(inputs), days, project_id, user_id),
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

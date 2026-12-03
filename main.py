"""PermitPulse app: a Flask API and a React page.

The page shows a sample from the database, and forecasts a permit's approval date with
the fitted v1 regression in model.json (fitted in the permitpulse-model repo).

Run locally: python main.py, and in another terminal: cd frontend && npm install && npm run dev
Then open the Vite address (http://127.0.0.1:5173). Vite proxies /api to this app.
DATABASE_URL points at the Postgres database; without it the forecast still works.
"""
import json
import math
import os
from datetime import date, timedelta
from pathlib import Path

import psycopg
from flask import Flask, jsonify, request, send_file, send_from_directory

HERE = Path(__file__).parent
DIST = HERE / "frontend" / "dist"
DATABASE_URL = os.environ.get("DATABASE_URL")
MODEL = json.loads((HERE / "model.json").read_text(encoding="utf-8"))

app = Flask(__name__)


def predict_days(inputs):
    """The v1 regression: intercept + the effect of each input, in calendar days."""
    days = MODEL["intercept"]
    for x in MODEL["inputs"]:
        value = inputs.get(x["name"])
        if x["type"] == "category":
            if value != x["reference"] and value not in x["effects"]:
                raise ValueError(f"Choose a {x['label'].lower()}.")
            days += x["effects"].get(value, 0.0)  # the most common level is the reference: 0 days
        elif x["type"] == "yes/no":
            if not isinstance(value, bool):
                raise ValueError(f"Answer yes or no: {x['label']}.")
            days += x["coefficient"] if value else 0.0
        else:
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 <= value <= x["max"]:
                raise ValueError(f"Enter a number from 0 to {x['max']:,} for {x['label'].lower()}.")
            days += x["coefficient"] * (math.log1p(value) if x.get("log") else value)
    return max(0, round(days))  # a straight line can dip below zero; a permit can't


def decide(approval_date, start_date):
    """Decision rule: book the crew only if the permit should be approved by the day work starts."""
    return "book" if approval_date <= start_date else "wait"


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
    with psycopg.connect(DATABASE_URL, connect_timeout=30) as conn:
        conn.execute((HERE / "db" / "schema.sql").read_text())  # creates the table and sample rows if missing
        rows = conn.execute(
            "select job_filing_number, job_type, days_to_permit from filings order by filing_date limit 3"
        ).fetchall()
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
        message = str(error) if str(error).endswith(".") else "Check the form and try again."
        return jsonify({"error": message}), 400
    return jsonify({
        "days": days,
        "approval_date": approval_date.isoformat(),
        "decision": decide(approval_date, start_date),
    })


if __name__ == "__main__":
    app.run(debug=True)

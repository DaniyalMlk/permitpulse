"""PermitPulse app: a Flask backend and one HTML page.

Run locally: python main.py   (then open http://127.0.0.1:5000)
DATABASE_URL points at the Postgres database; without it the page still loads.
"""
import os
from pathlib import Path

import psycopg
from flask import Flask, jsonify, send_file

HERE = Path(__file__).parent
DATABASE_URL = os.environ.get("DATABASE_URL")

app = Flask(__name__)


def database():
    return psycopg.connect(DATABASE_URL, connect_timeout=30)


if DATABASE_URL:
    with database() as conn:
        conn.execute((HERE / "db" / "schema.sql").read_text())


@app.get("/")
def page():
    return send_file(HERE / "index.html")


@app.get("/api/sample")
def sample():
    if not DATABASE_URL:
        return jsonify([])
    with database() as conn:
        rows = conn.execute(
            "select job_filing_number, job_type, days_to_permit from filings order by filing_date limit 3"
        ).fetchall()
    return jsonify([{"job_filing_number": r[0], "job_type": r[1], "days_to_permit": r[2]} for r in rows])


if __name__ == "__main__":
    app.run(debug=True)

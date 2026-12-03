# PermitPulse app

TECH-UB 24 Fall 2026 team project: Daniyal Malik, Walter Kusuma, Allan You, Justin Sun, Jiayi "Kalem" Xu.

A Flask backend and one HTML/JavaScript page. The page shows a sample of NYC permit filings from our Postgres database. All modeling code lives in the model repo, [permitpulse-model](https://github.com/DaniyalMlk/permitpulse-model).

## Files

| File | What it does |
|---|---|
| `main.py` | Flask backend: serves the page and reads the database |
| `index.html` | The page |
| `db/schema.sql` | The `filings` table and its sample rows. The app runs it on start |
| `requirements.txt` | Python packages |
| `hello.py` | The team's hello-world program |

## Run it locally

```bash
pip install -r requirements.txt
python main.py
```

Open http://127.0.0.1:5000. To show the database sample, set `DATABASE_URL` to a Postgres connection string first; without it the page still loads.

## Deploy on Railway

1. New project → Deploy from GitHub repo → this repo. Railway sees Flask and gunicorn and starts `gunicorn main:app`.
2. Add a PostgreSQL database to the same project.
3. App service → Variables: `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`.
4. App service → Settings → Networking → Generate Domain.

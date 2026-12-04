# PermitPulse app

TECH-UB 24 Fall 2026 team project: Daniyal Malik, Walter Kusuma, Allan You, Justin Sun, Jiayi "Kalem" Xu.

A Flask backend and a React page. The page shows a sample of NYC permit filings from our Postgres database. Fill in a filing and the day you want work to start, press **Check my dates**, and it shows the predicted days to approval and whether to book your crew for that day.

All modeling code (data, fitting, evaluation) lives in the model repo, [permitpulse-model](https://github.com/DaniyalMlk/permitpulse-model). This app holds only the fitted model and the decision rule.

## Files

| File | What it does |
|---|---|
| `main.py` | Flask backend: serves the built page, reads the database sample, applies the model and the decision rule |
| `model.json` | The fitted v1 linear regression, copied from the model repo: intercept and each input's coefficients |
| `frontend/` | The React page (Vite). `npm run build` writes `frontend/dist`, which Flask serves |
| `static/` | The Archivo font (SIL Open Font License). The React app copies it into `frontend/public/static` |
| `db/schema.sql` | The `filings` table and its sample rows. The app runs it before reading the table |
| `requirements.txt` | Python packages |
| `hello.py` | The team's hello-world program |

## Model and decision

- **Predicted days** = intercept + each input's coefficient. A category, for example job type, adds the coefficient of the chosen level; its most common level adds 0. A yes/no input adds its coefficient when the answer is yes. Floor area goes in as log(1 + square feet). A prediction below 0 is shown as 0.
- **Approval date** = filing date + predicted days.
- **Decision:** if the approval date is on or before the day you want work to start, book the crew. Otherwise wait, and start on or after the approval date.

## Run it locally

Two terminals.

```bash
pip install -r requirements.txt
python main.py
```

```bash
cd frontend
npm install
npm run dev
```

Open the Vite address, http://127.0.0.1:5173. The page talks to Flask through `/api`, which Vite forwards to http://127.0.0.1:5000. The forecast works without a database. To show the database sample, set `DATABASE_URL` to a Postgres connection string first.

`npm run build` writes `frontend/dist`. Flask serves that build at http://127.0.0.1:5000, which is what the Docker image does.

## Deploy on Railway

1. New project → Deploy from GitHub repo → this repo. The Dockerfile builds the React page, then starts `gunicorn main:app` on Railway's port.
2. Add a PostgreSQL database to the same project.
3. App service → Variables: `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`.
4. App service → Settings → Networking → Generate Domain.

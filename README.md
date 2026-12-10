# PermitPulse app

TECH-UB 24 Fall 2026 team project: Daniyal Malik, Walter Kusuma, Allan You, Justin Sun, Jiayi "Kalem" Xu.

A Flask backend and a React site with four pages: `/` (what PermitPulse does, with a live example and a sample of NYC permit filings from our Postgres database), `/check` (the form and the forecast), `/sign-in` (Google) and `/projects` (saved jobs with today's forecast, flagged when it changed since saving, and your usual answers). Fill in a filing and the day you want work to start, press **Check my dates**, and it shows the predicted days to approval, the likely range, the chance the permit is ready by your start day, what moves the forecast, and whether to book your crew for that day. Signed-in users can save projects and default answers.

All modeling code (data, fitting, evaluation) lives in the model repo, [permitpulse-model](https://github.com/DaniyalMlk/permitpulse-model). This app holds only the fitted model and the decision rule.

## Files

| File | What it does |
|---|---|
| `main.py` | Flask backend: serves the built page, reads the database sample, sign-in, saved projects, and the `/api/forecast` endpoint |
| `permit_model.py` | Applies the fitted v2 model: turns the answers into model inputs, reads off the forecast, range and drivers, and the decision rule. No fitting |
| `model_v2/` | The fitted v2 files, copied from the model repo (`train_v2.py`): four LightGBM models, the job-description model, and the input list |
| `frontend/` | The React page (Vite). `npm run build` writes `frontend/dist`, which Flask serves |
| `static/` | The Archivo font (SIL Open Font License). The React app copies it into `frontend/public/static` |
| `db/schema.sql` | The `filings` table and its sample rows, plus `users`, `preferences` and `projects` for saved work. The app runs it before reading the tables |
| `docs/` | Product notes, such as the saved-projects spec |
| `requirements.txt` | Python packages |
| `hello.py` | The team's hello-world program |

## Model and decision

v2 replaced v1 behind the same endpoint, `POST /api/forecast`, with the same request and the same `days`, `approval_date` and `decision` in the answer.

- **Model:** LightGBM (gradient-boosted trees) on the answers to the form: job type, who checks the plans, owner, building code, borough, floor area, estimated cost, special inspections, the four yes/no questions, and a score of the job description. Fitted in [permitpulse-model](https://github.com/DaniyalMlk/permitpulse-model) by `train_v2.py`.
- **Predicted days** = the main model's expected wait. A prediction below 0 is shown as 0.
- **Likely range** = the 10th and 90th percentile models. On the held-out filings it held the real wait 79% of the time.
- **Chance ready by the start day** = read off the 10th, 50th and 90th percentile models.
- **What moves the forecast** = each answer's contribution compared with a typical filing (LightGBM's TreeSHAP values).
- **Approval date** = filing date + predicted days.
- **Decision:** if the approval date is on or before the day you want work to start, book the crew. Otherwise wait, and start on or after the approval date.

On the same 160,006 held-out filings as v1, v2 misses by 81 days on average, against 97 for v1 and 120 for guessing the average. The model repo README has the full comparison.

## Run it locally

Two terminals.

```bash
pip install -r requirements.txt
python main.py
```

On a Mac, LightGBM needs OpenMP first: `brew install libomp`.

```bash
cd frontend
npm install
npm run dev
```

Open the Vite address, http://127.0.0.1:5173. The page talks to Flask through `/api`, which Vite forwards to http://127.0.0.1:5000. The forecast works without a database. To show the database sample, set `DATABASE_URL` to a Postgres connection string first.

`npm run build` writes `frontend/dist`. Flask serves that build at http://127.0.0.1:5000, which is what the Docker image does.

## Deploy on Railway

1. New project → Deploy from GitHub repo → this repo. The Dockerfile builds the React page, installs the OpenMP library LightGBM needs, then starts `gunicorn main:app` on Railway's port.
2. Add a PostgreSQL database to the same project.
3. App service → Variables: `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`.
4. App service → Settings → Networking → Generate Domain.
5. For sign-in: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and `SESSION_SECRET` in the same Variables tab. Never commit them.

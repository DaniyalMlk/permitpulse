# PermitPulse

PermitPulse forecasts how long an NYC construction permit will take to reach its first permit. The live model is an ordinary linear regression on review path, job type, owner type, building code, community board, log floor area, special-inspection count, NYCECC compliance, curb cut, sprinkler, and shed. Each forecast comes with an error range.

TECH-UB 24 Projects in Programming & Data Science · Fall 2026 team project

**Live app (frontend + backend + database):** https://permitpulse-qroy.onrender.com
Free hosting: the first visit after 15 quiet minutes takes about a minute while the server wakes up.

https://daniyalmlk.github.io/permitpulse/ forwards to the live app.

## How it fits together

```
browser (index.html)  ->  FastAPI backend (backend/main.py, on Render)  ->  Supabase Postgres
  form inputs              POST /api/predict  scores ml/ols_model.json    saved projects only
                           POST /api/projects saves project + forecast   projects, forecasts
                           GET  /api/projects lists saved projects
```

Forecasts add up the coefficients in `ml/ols_model.json`, written by `ml/ols_days_to_permit.py` from `data/dob_now_cleaned.csv`. The outcome is calendar days from filing to the first permit. Category predictors are dummies. The dropped reference levels are Professional Certification, Alteration, Corporation, building code 2022, and community board 105. Floor area enters as log(1 + square feet). The range is ±1.2816 residual standard errors around the prediction (about an 80% interval).

| | Fit (R²) | Adjusted R² | Residual standard error | Filings |
|---|---|---|---|---|
| Linear regression (live) | 0.234 train, 0.234 test | 0.234 train | 179.1 test RMSE | 373,348 train / 160,006 test |

The coefficients come from the training 70% only (seed 42). Train R² is 0.234 and the held-out test R² is 0.234, with a test RMSE of 179.1 days. A forecast does not need the database. Saving a project does. Run `db/004_ols_inputs.sql` before saving, so the new input columns exist.

## Data

[NYC DOB NOW: Build – Job Application Filings](https://data.cityofnewyork.us/d/w9ak-ipjd) (NYC Open Data)

## Repo layout

- `index.html` – the website (served by the backend at `/`; on GitHub Pages it forwards to the live app)
- `fonts/` – the two fonts, served by our backend (SIL Open Font License)
- `backend/main.py` – FastAPI backend: forecasts, saved projects, health check
- `requirements.txt` – packages the website needs to run
- `ml/ols_days_to_permit.py` – fits the live regression and writes `ml/ols_model.json`
- `ml/ols_model.json` – coefficients the website scores
- `data/dob_now_cleaned.csv` – the cleaned filings (kept out of git)
- `db/schema.sql` – database tables (Supabase / Postgres)
- `db/seed.sql` – sample data: our regression model, 2,000 training filings, example users, projects and forecasts
- `db/002_backend.sql` – small update for the backend (forecast units)
- `db/003_security.sql` – private saved projects and no public access to the tables
- `db/check.sql` – confirms the database holds the current model and data
- `render.yaml` – Render deploy settings
- `hello.py` – team hello-world (each member added their name through a pull request)

## API

| Method | Path | What it does |
|---|---|---|
| GET | `/api/health` | server, model and database status |
| POST | `/api/predict` | forecast for a project (nothing saved) |
| GET | `/api/projects` | the 3 examples plus this browser's saved projects |
| POST | `/api/projects` | save a project and its forecast |
| DELETE | `/api/projects/{id}` | delete one of this browser's saved projects |

Saving and deleting need the `X-Owner-Key` header: a random 64-character key the page creates and keeps in the browser.

## Database

Supabase (free plan, Postgres). In the Supabase SQL Editor run `db/schema.sql`, `db/seed.sql`, `db/002_backend.sql`, `db/003_security.sql`, then `db/004_ols_inputs.sql`.
Never commit database passwords or API keys.

To check the database is current, run `db/check.sql`. It should return:

| has_community_board | n_obs | r_squared | saved_projects |
|---|---|---|---|
| 1 | 373348, after the first save | 0.2343, after the first save | 3 on a fresh database |

`n_obs` and `r_squared` stay empty until someone saves a project. That save records the model run the forecast already used.

## Security

- Every query uses parameters, so input can never change the SQL.
- Saved projects are private to the browser that saved them. Only a hash of the browser's key is stored. The examples cannot be deleted.
- The tables have row level security and no rights for Supabase's public roles, so the public API key cannot read or change anything. Only the backend, using the database password from Render's settings, can.
- The connection to Supabase is always encrypted.
- Saves are rate limited, each browser can keep up to 100 projects, the table is capped at 2,000, and only a few database connections run at once.
- The page is sent with a strict Content Security Policy (only its own scripts run), and it cannot be framed. It loads nothing from other sites.
- No API docs, no cross-site API access, and errors never echo input or internals.
- Packages are pinned to versions with no known vulnerabilities (checked with `pip-audit`).

## Run it locally

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
export DATABASE_URL="postgresql://..."   # Supabase > Connect > Session pooler
uvicorn backend.main:app --reload
```

Open http://localhost:8000

## Deploy (Render, free)

1. Render > New > Blueprint, pick this repo (it reads `render.yaml`).
2. Set `DATABASE_URL` to the Supabase **Session pooler** connection string (Render has no IPv6, so the direct connection does not work).
3. Deploy. The health check is `/api/health`.

To change the regression, edit `ml/ols_days_to_permit.py`, rerun it, and deploy the new `ml/ols_model.json`. `term_value()` in `backend/main.py` has to compute each term the same way that script fit it.

## Team

Daniyal, Walter Kusuma, Allan You, Jiayi Kalem Xu, Justin Sun

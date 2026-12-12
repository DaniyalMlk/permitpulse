# PermitPulse app

TECH-UB 24 Fall 2026 team project: Daniyal Malik, Walter Kusuma, Allan You, Justin Sun, Jiayi "Kalem" Xu.

A Flask backend and a React page. The page shows a sample of NYC permit filings from our Postgres database. Fill in a filing and the day you want work to start, press **Check my dates**, and it shows the median calendar-day estimate to the first permit date, the 10th-to-90th-percentile range, and how that date compares with the planned start. Anyone can run a forecast. An email and password account can save projects and default answers.

All modeling code (data, fitting, evaluation) lives in the model repo, [permitpulse-model](https://github.com/DaniyalMlk/permitpulse-model). This app holds only the fitted model and applies it.

## Files

| File | What it does |
|---|---|
| `main.py` | Flask backend: serves the built page, reads the database sample, saved projects, and the `/api/forecast` endpoint |
| `auth.py` | Email/password accounts, profile, password reset, and the legacy Google/GitHub routes |
| `mailer.py` | Sends verification and password-reset email, or writes it to `dev_mailbox/` in local development |
| `permit_model.py` | Applies the fitted v2 model: turns the answers into model inputs and reads off the median and the percentile estimates. No fitting |
| `model_v2/` | The fitted v2 files, copied from the model repo (`train_v2.py`): four LightGBM models, the job-description model, the input list, and `scores.json` |
| `frontend/` | The React page (Vite). `npm run build` writes `frontend/dist`, which Flask serves |
| `static/` | The Archivo font (SIL Open Font License). The React app copies it into `frontend/public/static` |
| `db/schema.sql` | The `filings` table and its sample rows, plus `users`, `preferences` and `projects` for saved work. The app runs it before reading the tables |
| `db/migrations/001_email_password_auth.sql` | Adds password hashes, session versions, and reset tokens to an existing database. The app runs it when those columns are missing |
| `db/migrations/002_email_verification.sql` | Adds email verification to an existing database. The app runs it when that column or its token table is missing |
| `docs/` | Product notes, such as the saved-projects spec |
| `requirements.txt` | Python packages |
| `hello.py` | The team's hello-world program |

## Model

v2 replaced v1 behind the same endpoint, `POST /api/forecast`. The fitted target in `model_v2/v2.json` is calendar days from the filing date to the first permit date. It is not a business-day count, and it is not a prediction that construction can legally begin.

- **Model:** four LightGBM regression models (average wait, 10th percentile, median, and 90th percentile) plus a text score for the job description. Fitted in [permitpulse-model](https://github.com/DaniyalMlk/permitpulse-model) by `train_v2.py`.
- **Displayed days** = the median model, rounded on its own. The 10th and 90th percentile outputs are not raised or reordered.
- **Estimated range** = those percentile estimates, shown only when the 10th percentile is at or below the median and the median is at or below the 90th. Otherwise the page says no interval is shown.
- **First-permit date** = filing date plus the median calendar days, including weekends.
- The page does not show feature contributions, an approval probability, or a crew-idle estimate. The reported test-set average miss (81 days) and 79% interval coverage are training-evaluation figures from the model repo, not a guarantee for a new filing.

The published test-set scores live in `model_v2/scores.json`, copied from the model repo's `results/v2_scores.json`. On the same 160,006 held-out filings as v1, that file reports an average miss of 80.8 days, against 97.4 for v1 and 120.4 for guessing the average, and an R² of 0.388. The page and the downloaded report read those scores from the file. This app does not recompute them, and it does not turn them into a probability for one filing.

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

Open the Vite address, http://127.0.0.1:5173. The page talks to Flask through `/api`, which Vite forwards to http://127.0.0.1:5000. The forecast works without a database. Accounts, saved projects, and the database sample need `DATABASE_URL`.

New accounts stay signed out until the email is verified. For local verification and password-reset links, set `EMAIL_DELIVERY=dev-file`. The link is written to `dev_mailbox/` and is not emailed. Production needs the SMTP variables below instead. `APP_ENV` should stay unset for local HTTP.

`npm run build` writes `frontend/dist`. Flask serves that build at http://127.0.0.1:5000, which is what the Docker image does.

## Deploy on Railway

1. New project → Deploy from GitHub repo → this repo. The Dockerfile builds the React page, installs the OpenMP library LightGBM needs, then starts `gunicorn main:app` on Railway's port.
2. Add a PostgreSQL database to the same project.
3. App service → Variables: `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`.
4. App service → Settings → Networking → Generate Domain.
5. For accounts: set `APP_ENV=production` and `SESSION_SECRET` to a random string of at least 32 characters (`python -c "import secrets; print(secrets.token_urlsafe(32))"`). Never commit it.
6. To email verification and password-reset links: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`, and `APP_BASE_URL` (the public site URL, no trailing slash). `SMTP_USE_TLS` defaults to true. Set `SMTP_USE_SSL=true` for port 465.
7. Older Google and GitHub accounts still sign in through the existing API routes if `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_ID`, and `GITHUB_CLIENT_SECRET` are set. The page no longer shows those buttons.

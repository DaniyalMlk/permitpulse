# PermitPulse app

TECH-UB 24 Fall 2026 team project: Daniyal Malik, Walter Kusuma, Allan You, Justin Sun, Jiayi "Kalem" Xu.

A Flask backend and a React page. The page shows a sample of NYC permit filings from our Postgres database. Fill in a filing and the day you want work to start, press **Check my dates**, and it shows the predicted days to approval, the likely range, the chance the permit is ready by your start day, what moves the forecast, and whether to book your crew for that day. Anyone can run a forecast. An email and password account can save projects and default answers.

All modeling code (data, fitting, evaluation) lives in the model repo, [permitpulse-model](https://github.com/DaniyalMlk/permitpulse-model). This app holds only the fitted model and the decision rule.

## Files

| File | What it does |
|---|---|
| `main.py` | Flask backend: serves the built page, reads the database sample, saved projects, and the `/api/forecast` endpoint |
| `auth.py` | Email/password accounts, profile, password reset, and the legacy Google/GitHub routes |
| `mailer.py` | Sends password-reset email, or writes it to `dev_mailbox/` in local development |
| `permit_model.py` | Applies the fitted v2 model: turns the answers into model inputs, reads off the forecast, range and drivers, and the decision rule. No fitting |
| `model_v2/` | The fitted v2 files, copied from the model repo (`train_v2.py`): four LightGBM models, the job-description model, the input list, and `scores.json` |
| `frontend/` | The React page (Vite). `npm run build` writes `frontend/dist`, which Flask serves |
| `static/` | The Archivo font (SIL Open Font License). The React app copies it into `frontend/public/static` |
| `db/schema.sql` | The `filings` table and its sample rows, plus `users`, `preferences` and `projects` for saved work. The app runs it before reading the tables |
| `db/migrations/001_email_password_auth.sql` | Adds password hashes, session versions, and reset tokens to an existing database. The app runs it when those columns are missing |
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

On the same 160,006 held-out filings as v1, v2's average miss is 80.8 days, against 97.4 for v1 and 120.4 for guessing the average. It explains 38.8% of the variation in wait (R² 0.388). The likely range held the real wait 79% of the time, and the book-or-wait call was right for 77% of filings when work starts 90 days after filing. Those figures live in `model_v2/scores.json`, copied from the model repo's `results/v2_scores.json`. The page and the downloaded report both read them from there.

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

For local password-reset links, set `EMAIL_DELIVERY=dev-file`. The link is written to `dev_mailbox/` and is not emailed. Production needs the SMTP variables below instead. `APP_ENV` should stay unset for local HTTP.

`npm run build` writes `frontend/dist`. Flask serves that build at http://127.0.0.1:5000, which is what the Docker image does.

## Deploy on Railway

1. New project → Deploy from GitHub repo → this repo. The Dockerfile builds the React page, installs the OpenMP library LightGBM needs, then starts `gunicorn main:app` on Railway's port.
2. Add a PostgreSQL database to the same project.
3. App service → Variables: `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`.
4. App service → Settings → Networking → Generate Domain.
5. For accounts: set `APP_ENV=production` and `SESSION_SECRET` to a random string of at least 32 characters (`python -c "import secrets; print(secrets.token_urlsafe(32))"`). Never commit it.
6. To email password resets: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`, and `APP_BASE_URL` (the public site URL, no trailing slash). `SMTP_USE_TLS` defaults to true. Set `SMTP_USE_SSL=true` for port 465.
7. Older Google and GitHub accounts still sign in through the existing API routes if `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_ID`, and `GITHUB_CLIENT_SECRET` are set. The page no longer shows those buttons.

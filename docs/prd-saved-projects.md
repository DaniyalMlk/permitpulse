# PRD: Saved projects and default answers

## Problem

Checking a filing means filling in the dates, the job, the size, and the extras. If one or two of those answers change later, the whole form has to be entered again. People also repeat the same answers on most of their jobs.

## User

A PermitPulse user who forecasts more than one filing, or who comes back to the same filing after an answer changes. They sign in with Google or GitHub so the projects and the defaults belong to them and are there on the next visit. Someone who is not signed in can still run a forecast. They cannot save.

## What is saved

A **project** is one filing. It has a name and every answer on the calculator, including both dates:

- Filing date and the day work starts
- Filing Review Type, Job Type, Owner Type, Review Building Code
- Floor area and special inspection count
- NYC Energy Code, curb cut, sprinkler, sidewalk shed

The **gear** stores default answers. It stores the same list, except the two dates. Opening the page, or starting a new project, fills the calculator from the gear. The dates stay the usual ones: today, and 60 days from today.

## Screen

**Check my dates**, in the top bar and in the hero, only scrolls to the calculator. It does not save anything.

The calculator's own **Check my dates** button still runs the forecast. Next to it is a new **Save my projects** button. A gear icon sits in the top bar.

**Not signed in.** Save my projects and the gear open a sign-in panel with two buttons: **Sign in with Google** and **Sign in with GitHub**. The forecast still works.

**Signed in.** The gear panel shows the person's name, every default question except the two dates, **Save preferences**, and **Sign out**. Save my projects opens the project list:

- Each row shows the project name, the filing date, and the start date.
- **Load** fills the whole calculator, including the dates, and shows that project's name above the list.
- A name field, **Update this project** (only while a project is loaded), and **Save as new project**.
- **Delete** on the row, with a confirm step.

Update writes the calculator's current answers, including the dates, over the loaded project. Changing the name in the field renames it. Save as new project creates another project and leaves it loaded. Delete removes the project. The answers stay on screen, and no project stays loaded.

## Acceptance criteria

1. The top-bar and hero **Check my dates** links scroll to the calculator and do not change any answer.
2. With no account, the calculator still forecasts, and Save my projects and the gear both offer Google and GitHub sign-in.
3. After signing in with either provider, the gear and the project list show that person's name. Sign out brings back the sign-in panel.
4. Saving preferences, then reloading the page, fills every answer except the dates. The dates are today and 60 days from today.
5. Starting a new project does the same fill as a reload.
6. Saving a named project, then loading it, restores the name, both dates, and every other answer.
7. Changing one answer and choosing **Update this project** keeps the same project. Loading it again shows the new answer.
8. **Save as new project** adds a second project and does not remove the first.
9. Delete asks for confirmation, removes that project from the list, and leaves the other answers on screen.
10. Signing in on a later visit shows the same preferences and the same projects.

## Data needed

Postgres, through the existing `DATABASE_URL`. Three tables:

- **users:** id, provider (`google` or `github`), provider account id, display name, email.
- **projects:** id, user id, name, filing date, start date, the answers listed above, updated time. Names are unique per user.
- **preferences:** one row per user, with the answers listed above and no dates.

Environment variables the app does not have yet:

- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`
- `SESSION_SECRET`

Each provider needs a callback URL registered on that provider's app: `/api/auth/google/callback` and `/api/auth/github/callback`.

## Endpoint contract

Every route below, except the two sign-in redirects, requires the session cookie. Without it the response is `401 {"error": "Sign in first."}`. Answers use the same names and values as `POST /api/forecast`.

| Method and path | Request | Response |
|---|---|---|
| `GET /api/auth/google` | none | redirect to Google |
| `GET /api/auth/google/callback` | provider's `code` | sets the session cookie and redirects to `/` |
| `GET /api/auth/github` | none | redirect to GitHub |
| `GET /api/auth/github/callback` | provider's `code` | sets the session cookie and redirects to `/` |
| `POST /api/auth/logout` | none | `204`, cookie cleared |
| `GET /api/me` | none | `{"name": "…", "provider": "google"}` |
| `GET /api/preferences` | none | `{"inputs": {…}}`. Missing preferences return the model's usual defaults. |
| `PUT /api/preferences` | `{"inputs": {…}}` with no dates | `{"inputs": {…}}` |
| `GET /api/projects` | none | `[{"id": 1, "name": "…", "filing_date": "2026-12-03", "start_date": "2027-02-01", "inputs": {…}}]` |
| `POST /api/projects` | `{"name": "…", "filing_date": "…", "start_date": "…", "inputs": {…}}` | `201` and the saved project. `400` if the name is blank or already used. |
| `PUT /api/projects/<id>` | the same body as create | the saved project. `404` if it is not this user's. `400` if the new name belongs to a different project. |
| `DELETE /api/projects/<id>` | none | `204`. `404` if it is not this user's. |

`POST /api/forecast` stays as it is. The model files are not part of this feature.

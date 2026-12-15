import hashlib
import os
import secrets
import uuid
from datetime import date, timedelta
from urllib.parse import urlparse

import pytest


@pytest.fixture(scope="session")
def flask_app():
    from main import app
    app.config.update(TESTING=True)
    return app


@pytest.fixture
def client(flask_app):
    return flask_app.test_client()


@pytest.fixture(autouse=True)
def reset_limiter():
    from auth import limiter
    limiter.reset()
    yield
    limiter.reset()


@pytest.fixture
def database():
    url = os.environ.get("TEST_DATABASE_URL", "")
    name = urlparse(url).path.lower()
    if "test" not in name:
        pytest.skip("Set TEST_DATABASE_URL to a Postgres database whose name contains 'test'.")
    from mailer import DEV_MAILBOX
    from main import connect

    def wipe():
        with connect() as conn:
            conn.execute(
                "delete from users where email like %s or provider_account_id like %s",
                ("pp-auth-test-%", "pp-auth-test-%"),
            )

    def clear_mailbox():
        if DEV_MAILBOX.exists():
            for path in DEV_MAILBOX.glob("*.txt"):
                path.unlink()

    wipe()
    clear_mailbox()
    yield connect
    wipe()
    clear_mailbox()


def new_email():
    return f"pp-auth-test-{uuid.uuid4().hex}@example.com"


def mailbox_token(prefix, email):
    from mailer import DEV_MAILBOX
    wanted = f"To: {email.strip().lower()}"
    match = None
    for path in sorted(DEV_MAILBOX.glob(f"{prefix}-*.txt")):
        text = path.read_text(encoding="utf-8")
        if wanted in text:
            match = text
    assert match, f"expected a {prefix} email for {email}"
    line = next(item for item in match.splitlines() if item.startswith("Link: "))
    token = line.split("#token=", 1)[1].strip()
    assert token
    return token


def signup(client, email=None, name="Test User", password="password1"):
    address = email or new_email()
    response = client.post("/api/auth/signup", json={
        "name": name,
        "email": address,
        "password": password,
        "confirm_password": password,
    })
    assert response.status_code == 201, response.get_data(as_text=True)
    token = mailbox_token("verify", address)
    verified = client.post("/api/auth/verify-email", json={"token": token})
    return verified, address


def csrf_header(payload):
    return {"X-CSRF-Token": payload["csrf_token"]}


def project_body(name):
    from permit_model import default_inputs
    return {
        "name": name,
        "filing_date": date.today().isoformat(),
        "start_date": (date.today() + timedelta(days=30)).isoformat(),
        "inputs": default_inputs(),
    }


def forecast_body():
    from permit_model import default_inputs
    return {
        "filing_date": date.today().isoformat(),
        "start_date": (date.today() + timedelta(days=60)).isoformat(),
        "inputs": default_inputs(),
    }


def reset_token_from_mailbox():
    from mailer import DEV_MAILBOX
    files = sorted(DEV_MAILBOX.glob("reset-*.txt"))
    assert len(files) == 1
    line = next(item for item in files[0].read_text(encoding="utf-8").splitlines() if item.startswith("Link: "))
    token = line.split("#token=", 1)[1].strip()
    assert token
    return token


def test_routes_are_registered_once(flask_app):
    seen = set()
    for rule in flask_app.url_map.iter_rules():
        for method in rule.methods - {"HEAD", "OPTIONS"}:
            key = (rule.rule, method)
            assert key not in seen, key
            seen.add(key)
    for route in (
        ("/api/auth/signup", "POST"),
        ("/api/auth/login", "POST"),
        ("/api/auth/logout", "POST"),
        ("/api/auth/forgot-password", "POST"),
        ("/api/auth/reset-password", "POST"),
        ("/api/auth/verify-email", "POST"),
        ("/api/auth/resend-verification", "POST"),
        ("/api/me", "GET"),
        ("/api/profile", "GET"),
        ("/api/profile", "PATCH"),
        ("/api/profile/change-password", "POST"),
        ("/api/forecast", "POST"),
        ("/api/projects", "GET"),
        ("/api/preferences", "PUT"),
        ("/reset-password", "GET"),
        ("/verify-email", "GET"),
    ):
        assert route in seen


def test_homepage_and_reset_link_serve_the_app(client):
    home = client.get("/")
    reset = client.get("/reset-password")
    verify = client.get("/verify-email")
    assert reset.status_code == home.status_code
    assert reset.data == home.data
    assert verify.data == home.data
    if home.status_code == 200:
        assert b'id="root"' in home.data


def test_guest_forecast(client):
    response = client.post("/api/forecast", json=forecast_body())
    assert response.status_code == 200
    body = response.get_json()
    assert body["unit"] == "calendar_days"
    assert body["target"] == "first_permit_date"
    assert "drivers" not in body
    assert "chance_ready" not in body
    assert "decision" not in body


def test_guest_cannot_open_private_routes(client):
    assert client.get("/api/me").status_code == 401
    assert client.get("/api/profile").status_code == 401
    assert client.get("/api/projects").status_code == 401
    assert client.get("/api/preferences").status_code == 401
    created = client.post("/api/projects", json=project_body("Guest"))
    assert created.status_code == 401
    assert client.delete("/api/projects/1").status_code == 401


def test_signup_validation_does_not_need_the_database(client):
    short = client.post("/api/auth/signup", json={
        "name": "Test User",
        "email": "pp-auth-test-short@example.com",
        "password": "short1",
        "confirm_password": "short1",
    })
    assert short.status_code == 400
    mismatch = client.post("/api/auth/signup", json={
        "name": "Test User",
        "email": "pp-auth-test-mismatch@example.com",
        "password": "password1",
        "confirm_password": "password2",
    })
    assert mismatch.status_code == 400
    assert mismatch.get_json()["error"] == "Passwords don't match."


def test_login_hides_whether_the_email_is_valid(client):
    response = client.post("/api/auth/login", json={"email": "not-an-email", "password": "password1"})
    assert response.status_code == 401
    assert response.get_json()["error"] == "Invalid email or password."


def test_login_is_rate_limited(client):
    last = None
    for _ in range(11):
        last = client.post("/api/auth/login", json={"email": "not-an-email", "password": "password1"})
    assert last.status_code == 429


def test_forgot_password_without_email_delivery(client, monkeypatch):
    monkeypatch.setattr("auth.delivery_mode", lambda: None)
    first = client.post("/api/auth/forgot-password", json={"email": "missing@example.com"})
    second = client.post("/api/auth/forgot-password", json={"email": "other@example.com"})
    assert first.status_code == 503
    assert first.get_json() == second.get_json()
    assert "token" not in first.get_json()


def test_production_session_secret_is_required(monkeypatch):
    from flask import Flask
    from auth import configure_session
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.delenv("RAILWAY_ENVIRONMENT", raising=False)
    monkeypatch.delenv("SESSION_SECRET", raising=False)
    with pytest.raises(RuntimeError):
        configure_session(Flask("secret-check"))
    monkeypatch.setenv("SESSION_SECRET", "dev-only-secret")
    with pytest.raises(RuntimeError):
        configure_session(Flask("secret-check-known"))


def test_signup_login_logout_and_me(client, database):
    created, address = signup(client, email=f"PP-Auth-Test-{uuid.uuid4().hex}@Example.com", name="Ada Lovelace")
    assert created.status_code == 200
    account = created.get_json()
    assert account["name"] == "Ada Lovelace"
    assert account["email"] == address.lower()
    assert account["id"]
    assert account["csrf_token"]
    assert "password" not in account
    assert "password_hash" not in account
    cookie = client.get_cookie("session")
    assert cookie.http_only is True
    assert str(cookie.same_site).lower() == "lax"
    me = client.get("/api/me")
    assert me.status_code == 200
    assert me.get_json()["email"] == address.lower()
    assert "password_hash" not in me.get_json()
    with database() as conn:
        stored = conn.execute("select password_hash from users where email = %s", (address.lower(),)).fetchone()
    assert stored[0] != "password1"
    assert stored[0].startswith(("scrypt:", "pbkdf2:"))
    client.post("/api/auth/logout", headers=csrf_header(account))
    assert client.get("/api/me").status_code == 401
    logged_in = client.post("/api/auth/login", json={"email": address.upper(), "password": "password1"})
    assert logged_in.status_code == 200
    assert logged_in.get_json()["email"] == address.lower()
    wrong = client.post("/api/auth/login", json={"email": address, "password": "wrong-password1"})
    unknown = client.post("/api/auth/login", json={"email": new_email(), "password": "password1"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.get_json() == unknown.get_json()


def test_duplicate_email_is_rejected(client, database):
    _, address = signup(client)
    again = client.post("/api/auth/signup", json={
        "name": "Someone Else",
        "email": address.upper(),
        "password": "password1",
        "confirm_password": "password1",
    })
    assert again.status_code == 409


def test_projects_belong_to_one_account(client, flask_app, database):
    first, _ = signup(client, name="First")
    assert first.status_code == 200
    owner = first.get_json()
    blocked = client.post("/api/projects", json=project_body("Shed job"))
    assert blocked.status_code == 403
    created = client.post("/api/projects", json=project_body("Shed job"), headers=csrf_header(owner))
    assert created.status_code == 201
    project_id = created.get_json()["id"]
    another = client.post("/api/projects", json=project_body("Kitchen job"), headers=csrf_header(owner))
    assert another.status_code == 201
    loaded = client.get("/api/projects")
    assert {item["id"] for item in loaded.get_json()} == {project_id, another.get_json()["id"]}
    forecast = client.post("/api/forecast", json=forecast_body())
    assert forecast.status_code == 200
    other = flask_app.test_client()
    second, _ = signup(other, name="Second")
    assert second.status_code == 200
    stranger = second.get_json()
    assert other.get("/api/projects").get_json() == []
    missing = other.put(
        f"/api/projects/{project_id}",
        json=project_body("Stolen"),
        headers=csrf_header(stranger),
    )
    assert missing.status_code == 404
    denied = other.delete(f"/api/projects/{project_id}", headers=csrf_header(stranger))
    assert denied.status_code == 404
    removed = client.delete(f"/api/projects/{project_id}", headers=csrf_header(owner))
    assert removed.status_code == 204
    removed_other = client.delete(f"/api/projects/{another.get_json()['id']}", headers=csrf_header(owner))
    assert removed_other.status_code == 204
    assert client.get("/api/projects").get_json() == []


def test_preferences_are_per_user(client, flask_app, database):
    from permit_model import default_inputs
    first, _ = signup(client, name="Prefs One")
    owner = first.get_json()
    inputs = default_inputs()
    inputs["Job Description"] = "alpha description"
    saved = client.put("/api/preferences", json={"inputs": inputs}, headers=csrf_header(owner))
    assert saved.status_code == 200
    assert client.get("/api/preferences").get_json()["inputs"]["Job Description"] == "alpha description"
    other = flask_app.test_client()
    signup(other, name="Prefs Two")
    theirs = other.get("/api/preferences").get_json()["inputs"]["Job Description"]
    assert theirs != "alpha description"


def test_profile_and_password_change(client, flask_app, database):
    created, address = signup(client, name="Before")
    account = created.get_json()
    other = flask_app.test_client()
    other.post("/api/auth/login", json={"email": address, "password": "password1"})
    profile = client.get("/api/profile")
    assert profile.status_code == 200
    assert profile.get_json()["name"] == "Before"
    assert profile.get_json()["email"] == address
    assert "password_hash" not in profile.get_json()
    renamed = client.patch("/api/profile", json={"name": "After"}, headers=csrf_header(account))
    assert renamed.status_code == 200
    assert renamed.get_json()["name"] == "After"
    assert client.get("/api/me").get_json()["name"] == "After"
    rejected = client.post("/api/profile/change-password", json={
        "current_password": "wrong-password1",
        "password": "newpassword2",
        "confirm_password": "newpassword2",
    }, headers=csrf_header(account))
    assert rejected.status_code == 400
    changed = client.post("/api/profile/change-password", json={
        "current_password": "password1",
        "password": "newpassword2",
        "confirm_password": "newpassword2",
    }, headers=csrf_header(account))
    assert changed.status_code == 200
    assert "newpassword2" not in changed.get_data(as_text=True)
    still_in = client.get("/api/me", headers={"X-CSRF-Token": changed.get_json()["csrf_token"]})
    assert still_in.status_code == 200
    assert other.get("/api/me").status_code == 401
    client.post("/api/auth/logout", headers={"X-CSRF-Token": changed.get_json()["csrf_token"]})
    old_login = client.post("/api/auth/login", json={"email": address, "password": "password1"})
    new_login = client.post("/api/auth/login", json={"email": address, "password": "newpassword2"})
    assert old_login.status_code == 401
    assert new_login.status_code == 200


def test_password_reset_is_single_use(client, flask_app, database):
    created, address = signup(client)
    account = created.get_json()
    asked = client.post("/api/auth/forgot-password", json={"email": address}, headers=csrf_header(account))
    missing = client.post("/api/auth/forgot-password", json={"email": new_email()}, headers=csrf_header(account))
    assert asked.status_code == missing.status_code == 200
    assert asked.get_json() == missing.get_json()
    assert "token" not in asked.get_json()
    token = reset_token_from_mailbox()
    assert token not in asked.get_data(as_text=True)
    digest = hashlib.sha256(token.encode()).hexdigest()
    with database() as conn:
        row = conn.execute(
            "select token_hash from password_reset_tokens where token_hash = %s",
            (digest,),
        ).fetchone()
    assert row[0] == digest
    assert token not in row[0]
    other = flask_app.test_client()
    reset = other.post("/api/auth/reset-password", json={
        "token": token,
        "password": "resetpassword3",
        "confirm_password": "resetpassword3",
    })
    assert reset.status_code == 200
    assert client.get("/api/me").status_code == 401
    again = other.post("/api/auth/reset-password", json={
        "token": token,
        "password": "resetpassword4",
        "confirm_password": "resetpassword4",
    })
    assert again.status_code == 400
    assert client.post("/api/auth/login", json={"email": address, "password": "password1"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": address, "password": "resetpassword3"}).status_code == 200
    assert account["id"]


def test_expired_reset_token_is_rejected(client, database):
    created, _ = signup(client)
    user_id = created.get_json()["id"]
    raw = secrets.token_urlsafe(32)
    digest = hashlib.sha256(raw.encode()).hexdigest()
    with database() as conn:
        conn.execute(
            """
            insert into password_reset_tokens (user_id, token_hash, expires_at)
            values (%s, %s, now() - interval '2 hours')
            """,
            (user_id, digest),
        )
    response = client.post("/api/auth/reset-password", json={
        "token": raw,
        "password": "resetpassword3",
        "confirm_password": "resetpassword3",
    })
    assert response.status_code == 400
    assert response.get_json()["error"] == "That reset link is invalid or has expired."


def test_signup_stays_signed_out_until_the_email_is_verified(client, database):
    address = new_email()
    created = client.post("/api/auth/signup", json={
        "name": "Needs Verify",
        "email": address,
        "password": "password1",
        "confirm_password": "password1",
    })
    assert created.status_code == 201
    assert "csrf_token" not in created.get_json()
    assert client.get("/api/me").status_code == 401
    wrong = client.post("/api/auth/login", json={"email": address, "password": "wrong-password1"})
    assert wrong.status_code == 401
    assert wrong.get_json()["error"] == "Invalid email or password."
    blocked = client.post("/api/auth/login", json={"email": address, "password": "password1"})
    assert blocked.status_code == 403
    assert blocked.get_json()["code"] == "unverified"
    token = mailbox_token("verify", address)
    assert token not in created.get_data(as_text=True)
    verified = client.post("/api/auth/verify-email", json={"token": token})
    assert verified.status_code == 200
    assert verified.get_json()["email"] == address
    assert client.get("/api/me").status_code == 200
    used = client.post("/api/auth/verify-email", json={"token": token})
    assert used.status_code == 400
    with database() as conn:
        stored = conn.execute(
            "select email_verified_at is not null from users where email = %s",
            (address,),
        ).fetchone()
    assert stored[0] is True


def test_resend_verification_does_not_reveal_the_account(client, database):
    address = new_email()
    client.post("/api/auth/signup", json={
        "name": "Needs Verify",
        "email": address,
        "password": "password1",
        "confirm_password": "password1",
    })
    missing = new_email()
    again = client.post("/api/auth/resend-verification", json={"email": address})
    unknown = client.post("/api/auth/resend-verification", json={"email": missing})
    assert again.status_code == unknown.status_code == 200
    assert again.get_json() == unknown.get_json()
    assert "token" not in again.get_json()
    from mailer import DEV_MAILBOX
    sent = [path.read_text(encoding="utf-8") for path in DEV_MAILBOX.glob("verify-*.txt")]
    assert any(f"To: {address}" in text for text in sent)
    assert all(f"To: {missing}" not in text for text in sent)


def test_expired_verification_token_is_rejected(client, database):
    address = new_email()
    client.post("/api/auth/signup", json={
        "name": "Needs Verify",
        "email": address,
        "password": "password1",
        "confirm_password": "password1",
    })
    with database() as conn:
        user_id = conn.execute("select id from users where email = %s", (address,)).fetchone()[0]
        conn.execute(
            "update email_verification_tokens set expires_at = now() - interval '2 hours' where user_id = %s",
            (user_id,),
        )
    token = mailbox_token("verify", address)
    response = client.post("/api/auth/verify-email", json={"token": token})
    assert response.status_code == 400
    assert response.get_json()["error"] == "That verification link is invalid or has expired."
    assert client.post("/api/auth/login", json={"email": address, "password": "password1"}).status_code == 403


def test_signup_without_email_delivery_creates_no_account(client, database, monkeypatch):
    monkeypatch.setattr("auth.delivery_mode", lambda: None)
    address = new_email()
    response = client.post("/api/auth/signup", json={
        "name": "No Mail",
        "email": address,
        "password": "password1",
        "confirm_password": "password1",
    })
    assert response.status_code == 503
    with database() as conn:
        row = conn.execute("select id from users where email = %s", (address,)).fetchone()
    assert row is None


def test_oauth_rows_survive_the_migration(database):
    email = new_email()
    provider_id = f"pp-auth-test-{uuid.uuid4().hex}"
    with database() as conn:
        conn.execute(
            """
            insert into users (provider, provider_account_id, display_name, email)
            values ('google', %s, 'OAuth Person', %s)
            """,
            (provider_id, email),
        )
    with database() as conn:
        row = conn.execute(
            """
            select provider, password_hash, email
            from users where provider_account_id = %s
            """,
            (provider_id,),
        ).fetchone()
        index = conn.execute(
            "select indexdef from pg_indexes where indexname = 'users_local_email_key'"
        ).fetchone()
    assert row == ("google", None, email)
    assert index and "UNIQUE" in index[0].upper()


def test_site_pages_serve_the_app(client):
    home = client.get("/")
    for path in ("/check", "/sign-in", "/projects"):
        page = client.get(path)
        assert page.status_code == home.status_code
        assert page.data == home.data


def test_rate_limits_count_each_visitor_behind_the_proxy(client):
    # Railway forwards every request, so the limit must use the visitor's address, not the proxy's
    attempt = {"email": "not-an-email", "password": "password1"}
    for _ in range(10):
        client.post("/api/auth/login", json=attempt, headers={"X-Forwarded-For": "203.0.113.7"})
    blocked = client.post("/api/auth/login", json=attempt, headers={"X-Forwarded-For": "203.0.113.7"})
    assert blocked.status_code == 429
    someone_else = client.post("/api/auth/login", json=attempt, headers={"X-Forwarded-For": "198.51.100.4"})
    assert someone_else.status_code == 401


def test_an_earlier_unverified_signup_cannot_keep_its_password(flask_app, database):
    address = new_email()
    stranger = flask_app.test_client()
    first = stranger.post("/api/auth/signup", json={
        "name": "Not The Owner", "email": address, "password": "stranger1", "confirm_password": "stranger1",
    })
    assert first.status_code == 201
    owner = flask_app.test_client()
    verified, _ = signup(owner, email=address, name="Real Owner", password="owner-pass1")
    assert verified.status_code == 200
    assert verified.get_json()["name"] == "Real Owner"
    assert stranger.post("/api/auth/login", json={"email": address, "password": "stranger1"}).status_code == 401
    again = flask_app.test_client().post("/api/auth/login", json={"email": address, "password": "owner-pass1"})
    assert again.status_code == 200


def test_saved_projects_keep_the_forecast_they_were_saved_with(client, database):
    verified, _ = signup(client)
    body = verified.get_json()
    created = client.post("/api/projects", json=project_body("Kitchen"), headers=csrf_header(body))
    assert created.status_code == 201
    saved = created.get_json()
    assert saved["saved_days"] == saved["forecast"]["days"]
    listed = client.get("/api/projects").get_json()
    assert listed[0]["saved_days"] == saved["saved_days"]


def test_email_delivery_falls_back_to_the_mock(monkeypatch):
    from mailer import delivery_mode
    monkeypatch.setenv("SMTP_HOST", "")
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("EMAIL_DELIVERY", "dev-file")
    assert delivery_mode() == "mock"  # the dev mailbox never runs in production
    monkeypatch.setenv("EMAIL_DELIVERY", "off")
    assert delivery_mode() is None
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    assert delivery_mode() == "smtp"


def test_mock_signup_confirms_on_screen_and_reset_stays_off(flask_app, database, monkeypatch):
    monkeypatch.setattr("auth.delivery_mode", lambda: "mock")
    client = flask_app.test_client()
    address = new_email()
    created = client.post("/api/auth/signup", json={
        "name": "Mock Mail", "email": address, "password": "password1", "confirm_password": "password1",
    })
    assert created.status_code == 201
    link = created.get_json()["confirm_link"]
    assert link.startswith("/verify-email#token=")
    verified = client.post("/api/auth/verify-email", json={"token": link.split("token=", 1)[1]})
    assert verified.status_code == 200
    assert verified.get_json()["email"] == address
    reset = flask_app.test_client().post("/api/auth/forgot-password", json={"email": address})
    assert reset.status_code == 503
    assert "token" not in reset.get_data(as_text=True)

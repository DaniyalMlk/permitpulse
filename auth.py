"""Email/password accounts on the existing Flask session.

OAuth routes stay so older Google and GitHub accounts can still sign in.
The page no longer shows those buttons. Passwords are hashed with Werkzeug.
Reset links store a hash of a random token, not the token itself.
"""
import hashlib
import os
import re
import secrets
import time
from datetime import datetime, timedelta, timezone

import psycopg
from flask import Blueprint, current_app, jsonify, redirect, request, session
from werkzeug.security import check_password_hash, generate_password_hash

from mailer import delivery_mode, is_production, send_reset_email, send_verification_email

auth_bp = Blueprint("auth", __name__)
_connect = None
_limiter_hits = {}
_DUMMY_HASH = generate_password_hash("permitpulse-dummy-password")

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
WINDOW_SECONDS = 15 * 60
INVALID_LOGIN = "Invalid email or password."
RESET_INVALID = "That reset link is invalid or has expired."
RESET_SENT = "If an account exists for that email, we sent a password reset link."
VERIFY_SENT = "Check your email for a verification link."
VERIFY_MOCK = "Email sending isn't connected yet, so confirm your email here."
RESET_MOCK = "Resetting a password by email isn't connected yet."
VERIFY_INVALID = "That verification link is invalid or has expired."
UNVERIFIED = "Verify your email before signing in."
RESEND_SENT = "If an unverified account exists for that email, we sent a verification link."
PASSWORD_RULE = "Password must be at least 8 characters and include a letter and a number."


class RateLimiter:
    def reset(self):
        _limiter_hits.clear()

    def allow(self, key, limit, window=WINDOW_SECONDS):
        now = time.monotonic()
        recent = [stamp for stamp in _limiter_hits.get(key, []) if now - stamp < window]
        if len(recent) >= limit:
            _limiter_hits[key] = recent
            return False
        recent.append(now)
        _limiter_hits[key] = recent
        return True


limiter = RateLimiter()


def configure_session(app):
    secret = os.environ.get("SESSION_SECRET", "")
    if is_production():
        if len(secret) < 32 or secret == "dev-only-secret":
            raise RuntimeError(
                "Set SESSION_SECRET to a random string of at least 32 characters before running in production."
            )
        app.secret_key = secret
        secure_cookie = True
    else:
        app.secret_key = secret or "dev-only-secret"
        secure_cookie = False
    app.config.update(
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=secure_cookie,
        PERMANENT_SESSION_LIFETIME=timedelta(days=30),
    )


def init_auth(app, connect):
    global _connect
    _connect = connect

    @app.before_request
    def session_cookie_flags():
        if not is_production():
            app.config["SESSION_COOKIE_SECURE"] = request.is_secure

    @app.before_request
    def csrf_protect():
        if request.method not in {"POST", "PUT", "PATCH", "DELETE"}:
            return None
        if request.path in {
            "/api/forecast",
            "/api/auth/login",
            "/api/auth/signup",
            "/api/auth/forgot-password",
            "/api/auth/reset-password",
            "/api/auth/verify-email",
            "/api/auth/resend-verification",
        }:
            return None
        if not session.get("user_id"):
            return None
        if same_token(session.get("csrf_token"), request.headers.get("X-CSRF-Token")):
            return None
        return jsonify({"error": "The form expired. Refresh the page and try again."}), 403

    app.register_blueprint(auth_bp, url_prefix="/api")


def require_user():
    user_id = session.get("user_id")
    version = session.get("session_version")
    if not user_id or version is None:
        return None, (jsonify({"error": "Sign in first."}), 401)
    try:
        with _connect() as conn:
            row = conn.execute(
                "select session_version from users where id = %s",
                (user_id,),
            ).fetchone()
    except (psycopg.Error, RuntimeError, OSError):
        return None, (jsonify({"error": "No database connected."}), 503)
    if not row or int(row[0]) != int(version):
        session.clear()
        return None, (jsonify({"error": "Sign in first."}), 401)
    return user_id, None


def establish_session(user_id, session_version):
    session.clear()
    session.permanent = True
    session["user_id"] = int(user_id)
    session["session_version"] = int(session_version)
    session["csrf_token"] = secrets.token_urlsafe(32)
    return session["csrf_token"]


def same_token(expected, provided):
    if not isinstance(expected, str) or not isinstance(provided, str):
        return False
    if not expected or len(expected) != len(provided):
        return False
    return secrets.compare_digest(expected, provided)


def json_body():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def client_ip():
    return request.remote_addr or "unknown"


def normalize_email(value):
    if not isinstance(value, str):
        return ""
    return value.strip().lower()


def valid_email(email):
    return bool(email) and len(email) <= 254 and EMAIL_RE.match(email)


def clean_name(value):
    if not isinstance(value, str):
        return None, "Display name is required."
    name = value.strip()
    if not name:
        return None, "Display name is required."
    if len(name) > 80:
        return None, "Use a shorter display name."
    return name, None


def password_problem(value):
    if not isinstance(value, str) or not value:
        return "Password is required."
    if len(value) > 128:
        return "Use a shorter password."
    if len(value) < 8 or not re.search(r"[A-Za-z]", value) or not re.search(r"\d", value):
        return PASSWORD_RULE
    return None


def passwords_match(password, confirm):
    return isinstance(confirm, str) and password == confirm


def password_matches(stored_hash, password):
    try:
        return bool(stored_hash) and check_password_hash(stored_hash, password)
    except (TypeError, ValueError):
        return False


def public_user(row, csrf_token=None):
    created = row[3]
    payload = {
        "id": row[0],
        "name": row[1],
        "email": row[2],
        "created_at": created.isoformat() if created else None,
    }
    if csrf_token:
        payload["csrf_token"] = csrf_token
    return payload


def load_account(user_id):
    with _connect() as conn:
        return conn.execute(
            """
            select id, display_name, email, created_at, session_version, password_hash
            from users where id = %s
            """,
            (user_id,),
        ).fetchone()


def database_error(exc):
    current_app.logger.error("auth database error: %s", type(exc).__name__)
    if isinstance(exc, (psycopg.OperationalError, RuntimeError, OSError)):
        return jsonify({"error": "No database connected."}), 503
    return jsonify({"error": "Something went wrong. Try again."}), 500


def base_url():
    configured = os.environ.get("APP_BASE_URL", "").strip().rstrip("/")
    if configured:
        return configured
    return request.host_url.rstrip("/")


def http_json(url, data=None, headers=None):
    import json
    import urllib.error
    import urllib.parse
    import urllib.request

    req_headers = {"Accept": "application/json", "User-Agent": "PermitPulse"}
    body = None
    if data is not None:
        body = urllib.parse.urlencode(data).encode()
        req_headers["Content-Type"] = "application/x-www-form-urlencoded"
    if headers:
        req_headers.update(headers)
    req = urllib.request.Request(url, data=body, headers=req_headers)
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            return json.loads(resp.read().decode())
    except urllib.error.HTTPError as error:
        error.read()
        raise RuntimeError("Sign-in failed.") from error


def callback_url(provider):
    return request.host_url.rstrip("/") + f"/api/auth/{provider}/callback"


def urllib_parse_query(query):
    import urllib.parse
    return urllib.parse.urlencode(query)


def start_oauth(provider, authorize_url, extra):
    client_id = os.environ.get(f"{provider.upper()}_CLIENT_ID")
    if not client_id or not os.environ.get("SESSION_SECRET"):
        return jsonify({"error": "Sign-in is not configured."}), 503
    state = secrets.token_urlsafe(24)
    session.permanent = True
    session["oauth_state"] = state
    session["oauth_provider"] = provider
    query = {"client_id": client_id, "redirect_uri": callback_url(provider), "state": state, **extra}
    return redirect(authorize_url + "?" + urllib_parse_query(query))


def finish_oauth(provider, account_id, display_name, email):
    with _connect() as conn:
        row = conn.execute(
            """
            insert into users (provider, provider_account_id, display_name, email, email_verified_at)
            values (%s, %s, %s, %s, now())
            on conflict (provider, provider_account_id) do update
            set display_name = excluded.display_name,
                email = excluded.email,
                updated_at = now(),
                email_verified_at = coalesce(users.email_verified_at, excluded.email_verified_at)
            returning id, session_version
            """,
            (provider, account_id, display_name or "PermitPulse user", email),
        ).fetchone()
    establish_session(row[0], row[1])
    return redirect("/")


def oauth_state_ok(provider):
    state = request.args.get("state", "")
    saved = session.get("oauth_state", "")
    if not isinstance(saved, str) or not state or len(state) != len(saved):
        return False
    return secrets.compare_digest(state, saved) and session.get("oauth_provider") == provider


def issue_reset(conn, user_id):
    raw = secrets.token_urlsafe(32)
    digest = hashlib.sha256(raw.encode()).hexdigest()
    expires = datetime.now(timezone.utc) + timedelta(hours=1)
    conn.execute(
        """
        update password_reset_tokens
        set used_at = now()
        where user_id = %s and used_at is null
        """,
        (user_id,),
    )
    conn.execute(
        """
        insert into password_reset_tokens (user_id, token_hash, expires_at)
        values (%s, %s, %s)
        """,
        (user_id, digest, expires),
    )
    return raw, digest


def issue_verification(conn, user_id):
    raw = secrets.token_urlsafe(32)
    digest = hashlib.sha256(raw.encode()).hexdigest()
    expires = datetime.now(timezone.utc) + timedelta(hours=24)
    conn.execute(
        """
        update email_verification_tokens
        set used_at = now()
        where user_id = %s and used_at is null
        """,
        (user_id,),
    )
    conn.execute(
        """
        insert into email_verification_tokens (user_id, token_hash, expires_at)
        values (%s, %s, %s)
        """,
        (user_id, digest, expires),
    )
    return raw, digest


def deliver_verification(email, raw, digest, delete_user_id=None):
    link = f"{base_url()}/verify-email#token={raw}"
    try:
        send_verification_email(email, link)
    except Exception:
        current_app.logger.error("verification email could not be sent")
        try:
            with _connect() as conn:
                if delete_user_id:
                    conn.execute("delete from users where id = %s", (delete_user_id,))
                else:
                    conn.execute(
                        "delete from email_verification_tokens where token_hash = %s",
                        (digest,),
                    )
        except (psycopg.Error, RuntimeError, OSError):
            current_app.logger.error("verification token cleanup failed")
        return False
    return True


@auth_bp.post("/auth/signup")
def signup():
    if not limiter.allow(f"signup:{client_ip()}", 5):
        return jsonify({"error": "Too many attempts. Try again later."}), 429
    data = json_body()
    name, name_error = clean_name(data.get("name"))
    if name_error:
        return jsonify({"error": name_error}), 400
    email = normalize_email(data.get("email"))
    if not valid_email(email):
        return jsonify({"error": "Enter a valid email address."}), 400
    if not limiter.allow(f"signup-email:{email}", 5):
        return jsonify({"error": "Too many attempts. Try again later."}), 429
    problem = password_problem(data.get("password"))
    if problem:
        return jsonify({"error": problem}), 400
    if not passwords_match(data.get("password"), data.get("confirm_password")):
        return jsonify({"error": "Passwords don't match."}), 400
    if delivery_mode() is None:
        return jsonify({"error": "Email verification is not available right now."}), 503
    password_hash = generate_password_hash(data["password"])
    created_id = None
    try:
        with _connect() as conn:
            existing = conn.execute(
                """
                select id, email_verified_at
                from users
                where provider = 'local' and lower(email) = %s
                """,
                (email,),
            ).fetchone()
            if existing and existing[1] is not None:
                return jsonify({"error": "An account with that email already exists."}), 409
            if existing:
                # Not verified yet, so nobody has proven they own this email. The newest sign-up's name and
                # password win; otherwise someone could sign up first with another person's email and keep a
                # password on the account that person later verifies.
                user_id = existing[0]
                conn.execute(
                    """
                    update users
                    set display_name = %s, password_hash = %s,
                        session_version = session_version + 1, updated_at = now()
                    where id = %s and email_verified_at is null
                    """,
                    (name, password_hash, user_id),
                )
            else:
                row = conn.execute(
                    """
                    insert into users (
                        provider, provider_account_id, display_name, email, password_hash, created_at, updated_at
                    )
                    values ('local', %s, %s, %s, %s, now(), now())
                    returning id
                    """,
                    (email, name, email, password_hash),
                ).fetchone()
                user_id = row[0]
                created_id = user_id
            raw, digest = issue_verification(conn, user_id)
    except psycopg.errors.UniqueViolation:
        return jsonify({"error": "An account with that email already exists."}), 409
    except (psycopg.Error, RuntimeError, OSError) as exc:
        return database_error(exc)
    if delivery_mode() == "mock":
        # The skeleton: no email provider yet, so the confirm link comes back to the page that signed up
        return jsonify({"message": VERIFY_MOCK, "confirm_link": f"/verify-email#token={raw}"}), 201
    if not deliver_verification(email, raw, digest, created_id):
        return jsonify({"error": "Email verification is not available right now."}), 503
    return jsonify({"message": VERIFY_SENT}), 201


@auth_bp.post("/auth/login")
def login():
    if not limiter.allow(f"login:{client_ip()}", 10):
        return jsonify({"error": "Too many attempts. Try again later."}), 429
    data = json_body()
    email = normalize_email(data.get("email"))
    password = data.get("password")
    if not valid_email(email) or not isinstance(password, str) or not password:
        return jsonify({"error": INVALID_LOGIN}), 401
    try:
        with _connect() as conn:
            row = conn.execute(
                """
                select id, display_name, email, created_at, session_version, password_hash, email_verified_at
                from users
                where provider = 'local' and lower(email) = %s
                """,
                (email,),
            ).fetchone()
    except (psycopg.Error, RuntimeError, OSError) as exc:
        return database_error(exc)
    stored = row[5] if row and row[5] else _DUMMY_HASH
    if not password_matches(stored, password) or not row or not row[5]:
        return jsonify({"error": INVALID_LOGIN}), 401
    if row[6] is None:
        return jsonify({"error": UNVERIFIED, "code": "unverified"}), 403
    token = establish_session(row[0], row[4])
    return jsonify(public_user(row, token))


@auth_bp.post("/auth/logout")
def logout():
    session.clear()
    return "", 204


@auth_bp.get("/me")
def me():
    user_id, denied = require_user()
    if denied:
        return denied
    try:
        row = load_account(user_id)
    except (psycopg.Error, RuntimeError, OSError) as exc:
        return database_error(exc)
    if not row:
        session.clear()
        return jsonify({"error": "Sign in first."}), 401
    if not session.get("csrf_token"):
        session["csrf_token"] = secrets.token_urlsafe(32)
    return jsonify(public_user(row, session["csrf_token"]))


@auth_bp.post("/auth/forgot-password")
def forgot_password():
    data = json_body()
    email = normalize_email(data.get("email"))
    if not valid_email(email):
        return jsonify({"error": "Enter a valid email address."}), 400
    if not limiter.allow(f"forgot-ip:{client_ip()}", 5) or not limiter.allow(f"forgot-email:{email}", 5):
        return jsonify({"error": "Too many attempts. Try again later."}), 429
    if delivery_mode() is None:
        return jsonify({"error": "Password reset email is not available right now."}), 503
    if delivery_mode() == "mock":
        # Never show a reset link on screen: anyone could reset anyone's password
        return jsonify({"error": RESET_MOCK}), 503
    try:
        raw = None
        digest = None
        with _connect() as conn:
            row = conn.execute(
                """
                select id from users
                where provider = 'local' and lower(email) = %s and password_hash is not null
                """,
                (email,),
            ).fetchone()
            if row:
                raw, digest = issue_reset(conn, row[0])
        if raw:
            link = f"{base_url()}/reset-password#token={raw}"
            try:
                send_reset_email(email, link)
            except Exception:
                current_app.logger.error("password reset email could not be sent")
                try:
                    with _connect() as conn:
                        conn.execute(
                            "delete from password_reset_tokens where token_hash = %s",
                            (digest,),
                        )
                except (psycopg.Error, RuntimeError, OSError):
                    current_app.logger.error("password reset token cleanup failed")
    except (psycopg.Error, RuntimeError, OSError) as exc:
        return database_error(exc)
    return jsonify({"message": RESET_SENT})


@auth_bp.post("/auth/reset-password")
def reset_password():
    if not limiter.allow(f"reset:{client_ip()}", 10):
        return jsonify({"error": "Too many attempts. Try again later."}), 429
    data = json_body()
    token = data.get("token")
    password = data.get("password")
    if not isinstance(token, str) or not token.strip():
        return jsonify({"error": RESET_INVALID}), 400
    problem = password_problem(password)
    if problem:
        return jsonify({"error": problem}), 400
    if not passwords_match(password, data.get("confirm_password")):
        return jsonify({"error": "Passwords don't match."}), 400
    digest = hashlib.sha256(token.encode()).hexdigest()
    try:
        with _connect() as conn:
            row = conn.execute(
                """
                update password_reset_tokens
                set used_at = now()
                where token_hash = %s and used_at is null and expires_at > now()
                returning user_id
                """,
                (digest,),
            ).fetchone()
            if not row:
                return jsonify({"error": RESET_INVALID}), 400
            conn.execute(
                """
                update users
                set password_hash = %s,
                    session_version = session_version + 1,
                    updated_at = now(),
                    email_verified_at = coalesce(email_verified_at, now())
                where id = %s
                """,
                (generate_password_hash(password), row[0]),
            )
    except (psycopg.Error, RuntimeError, OSError) as exc:
        return database_error(exc)
    session.clear()
    return jsonify({"message": "Your password has been reset. You can log in now."})


@auth_bp.post("/auth/verify-email")
def verify_email():
    if not limiter.allow(f"verify:{client_ip()}", 10):
        return jsonify({"error": "Too many attempts. Try again later."}), 429
    token = json_body().get("token")
    if not isinstance(token, str) or not token.strip():
        return jsonify({"error": VERIFY_INVALID}), 400
    digest = hashlib.sha256(token.encode()).hexdigest()
    try:
        with _connect() as conn:
            row = conn.execute(
                """
                update email_verification_tokens
                set used_at = now()
                where token_hash = %s and used_at is null and expires_at > now()
                returning user_id
                """,
                (digest,),
            ).fetchone()
            if not row:
                return jsonify({"error": VERIFY_INVALID}), 400
            account = conn.execute(
                """
                update users
                set email_verified_at = coalesce(email_verified_at, now()), updated_at = now()
                where id = %s
                returning id, display_name, email, created_at, session_version
                """,
                (row[0],),
            ).fetchone()
    except (psycopg.Error, RuntimeError, OSError) as exc:
        return database_error(exc)
    csrf = establish_session(account[0], account[4])
    return jsonify(public_user(account, csrf))


@auth_bp.post("/auth/resend-verification")
def resend_verification():
    data = json_body()
    email = normalize_email(data.get("email"))
    if not valid_email(email):
        return jsonify({"error": "Enter a valid email address."}), 400
    if not limiter.allow(f"resend-ip:{client_ip()}", 5) or not limiter.allow(f"resend-email:{email}", 5):
        return jsonify({"error": "Too many attempts. Try again later."}), 429
    if delivery_mode() is None:
        return jsonify({"error": "Email verification is not available right now."}), 503
    try:
        raw = None
        digest = None
        with _connect() as conn:
            row = conn.execute(
                """
                select id from users
                where provider = 'local' and lower(email) = %s
                  and password_hash is not null and email_verified_at is null
                """,
                (email,),
            ).fetchone()
            if row:
                raw, digest = issue_verification(conn, row[0])
        if raw and delivery_mode() == "mock":
            return jsonify({"message": VERIFY_MOCK, "confirm_link": f"/verify-email#token={raw}"})
        if raw:
            deliver_verification(email, raw, digest)
    except (psycopg.Error, RuntimeError, OSError) as exc:
        return database_error(exc)
    return jsonify({"message": RESEND_SENT})


@auth_bp.get("/profile")
def get_profile():
    user_id, denied = require_user()
    if denied:
        return denied
    try:
        row = load_account(user_id)
    except (psycopg.Error, RuntimeError, OSError) as exc:
        return database_error(exc)
    if not row:
        session.clear()
        return jsonify({"error": "Sign in first."}), 401
    return jsonify(public_user(row))


@auth_bp.patch("/profile")
def patch_profile():
    user_id, denied = require_user()
    if denied:
        return denied
    data = json_body()
    if "email" in data:
        return jsonify({"error": "Email can't be changed yet."}), 400
    name, name_error = clean_name(data.get("name"))
    if name_error:
        return jsonify({"error": name_error}), 400
    try:
        with _connect() as conn:
            row = conn.execute(
                """
                update users
                set display_name = %s, updated_at = now()
                where id = %s
                returning id, display_name, email, created_at
                """,
                (name, user_id),
            ).fetchone()
    except (psycopg.Error, RuntimeError, OSError) as exc:
        return database_error(exc)
    if not row:
        session.clear()
        return jsonify({"error": "Sign in first."}), 401
    return jsonify(public_user(row))


@auth_bp.post("/profile/change-password")
def change_password():
    user_id, denied = require_user()
    if denied:
        return denied
    if not limiter.allow(f"change:{user_id}", 5):
        return jsonify({"error": "Too many attempts. Try again later."}), 429
    data = json_body()
    current_password = data.get("current_password")
    new_password = data.get("password")
    if not isinstance(current_password, str) or not current_password:
        return jsonify({"error": "Current password is required."}), 400
    problem = password_problem(new_password)
    if problem:
        return jsonify({"error": problem}), 400
    if not passwords_match(new_password, data.get("confirm_password")):
        return jsonify({"error": "Passwords don't match."}), 400
    try:
        with _connect() as conn:
            row = conn.execute(
                "select password_hash from users where id = %s",
                (user_id,),
            ).fetchone()
            if not row or not row[0]:
                return jsonify({"error": "Password sign-in isn't set up for this account."}), 400
            if not password_matches(row[0], current_password):
                return jsonify({"error": "Current password is incorrect."}), 400
            updated = conn.execute(
                """
                update users
                set password_hash = %s, session_version = session_version + 1, updated_at = now()
                where id = %s
                returning session_version
                """,
                (generate_password_hash(new_password), user_id),
            ).fetchone()
    except (psycopg.Error, RuntimeError, OSError) as exc:
        return database_error(exc)
    session["session_version"] = int(updated[0])
    session["csrf_token"] = secrets.token_urlsafe(32)
    return jsonify({"message": "Password updated.", "csrf_token": session["csrf_token"]})


@auth_bp.get("/auth/google")
def auth_google():
    return start_oauth("google", "https://accounts.google.com/o/oauth2/v2/auth", {
        "response_type": "code",
        "scope": "openid email profile",
    })


@auth_bp.get("/auth/google/callback")
def auth_google_callback():
    if not oauth_state_ok("google") or not request.args.get("code"):
        return redirect("/?auth=failed")
    try:
        token = http_json("https://oauth2.googleapis.com/token", {
            "code": request.args["code"],
            "client_id": os.environ["GOOGLE_CLIENT_ID"],
            "client_secret": os.environ["GOOGLE_CLIENT_SECRET"],
            "redirect_uri": callback_url("google"),
            "grant_type": "authorization_code",
        })
        profile = http_json(
            "https://www.googleapis.com/oauth2/v2/userinfo",
            headers={"Authorization": f"Bearer {token['access_token']}"},
        )
        return finish_oauth("google", str(profile["id"]), profile.get("name") or profile.get("email"), profile.get("email"))
    except (RuntimeError, KeyError, psycopg.Error, OSError):
        return redirect("/?auth=failed")


@auth_bp.get("/auth/github")
def auth_github():
    return start_oauth("github", "https://github.com/login/oauth/authorize", {"scope": "read:user user:email"})


@auth_bp.get("/auth/github/callback")
def auth_github_callback():
    if not oauth_state_ok("github") or not request.args.get("code"):
        return redirect("/?auth=failed")
    try:
        token = http_json("https://github.com/login/oauth/access_token", {
            "code": request.args["code"],
            "client_id": os.environ["GITHUB_CLIENT_ID"],
            "client_secret": os.environ["GITHUB_CLIENT_SECRET"],
            "redirect_uri": callback_url("github"),
        })
        auth = {"Authorization": f"Bearer {token['access_token']}"}
        profile = http_json("https://api.github.com/user", headers=auth)
        email = profile.get("email")
        if not email:
            emails = http_json("https://api.github.com/user/emails", headers=auth)
            primary = next((item for item in emails if item.get("primary")), None)
            email = (primary or emails[0]).get("email") if emails else None
        return finish_oauth("github", str(profile["id"]), profile.get("name") or profile.get("login"), email)
    except (RuntimeError, KeyError, psycopg.Error, OSError, IndexError, StopIteration):
        return redirect("/?auth=failed")

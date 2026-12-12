"""Auth tests talk only to a database whose name contains 'test'."""
import os
import sys
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

os.environ["APP_ENV"] = "development"
os.environ.pop("RAILWAY_ENVIRONMENT", None)
if len(os.environ.get("SESSION_SECRET", "")) < 32 or os.environ.get("SESSION_SECRET") == "dev-only-secret":
    os.environ["SESSION_SECRET"] = "test-session-secret-32chars-minimum!!"
os.environ["EMAIL_DELIVERY"] = "dev-file"
os.environ["SMTP_HOST"] = ""

def database_name(url):
    return urlparse(url or "").path.lstrip("/").split("?")[0]


def database_is_safe(url):
    name = database_name(url)
    return bool(name) and "test" in name.lower()


_candidate = os.environ.get("TEST_DATABASE_URL", "").strip()
if not database_is_safe(_candidate):
    _existing = os.environ.get("DATABASE_URL", "").strip()
    _candidate = _existing if database_is_safe(_existing) else ""

if database_is_safe(_candidate):
    os.environ["TEST_DATABASE_URL"] = _candidate
    os.environ["DATABASE_URL"] = _candidate
else:
    os.environ["DATABASE_URL"] = "postgresql://127.0.0.1:1/permitpulse_test_disabled"

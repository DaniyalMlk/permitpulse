"""Password-reset email. SMTP settings come from the environment.

Development can write the link to dev_mailbox/ when EMAIL_DELIVERY=dev-file.
That folder is gitignored. It is refused when APP_ENV=production or Railway is set.
"""
import os
import smtplib
import time
from email.message import EmailMessage
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEV_MAILBOX = HERE / "dev_mailbox"


def is_production():
    env = os.environ.get("APP_ENV", "").strip().lower()
    if env in {"production", "prod"}:
        return True
    return bool(os.environ.get("RAILWAY_ENVIRONMENT"))


def delivery_mode():
    """smtp, dev-file, or None when a reset email cannot be delivered."""
    if os.environ.get("SMTP_HOST", "").strip():
        return "smtp"
    if is_production():
        return None
    if os.environ.get("EMAIL_DELIVERY", "").strip() == "dev-file":
        return "dev-file"
    return None


def send_reset_email(to_email, link):
    mode = delivery_mode()
    if mode == "smtp":
        _send_smtp(to_email, link)
        return
    if mode == "dev-file":
        _write_dev_file(to_email, link)
        return
    raise RuntimeError("Email delivery is not configured.")


def _send_smtp(to_email, link):
    host = os.environ["SMTP_HOST"].strip()
    port = int(os.environ.get("SMTP_PORT", "587"))
    username = os.environ.get("SMTP_USERNAME", "")
    password = os.environ.get("SMTP_PASSWORD", "")
    sender = os.environ.get("SMTP_FROM", "").strip() or username
    if not sender:
        raise RuntimeError("SMTP_FROM is not set.")
    use_ssl = os.environ.get("SMTP_USE_SSL", "").strip().lower() in {"1", "true", "yes"}
    use_tls = os.environ.get("SMTP_USE_TLS", "true").strip().lower() not in {"0", "false", "no"}

    message = EmailMessage()
    message["Subject"] = "Reset your PermitPulse password"
    message["From"] = sender
    message["To"] = to_email
    message.set_content(
        "We received a request to reset your PermitPulse password.\n\n"
        "Open this link to choose a new password. It expires in one hour and works once:\n\n"
        f"{link}\n\n"
        "If you did not ask for this, you can ignore this email.\n"
    )

    if use_ssl:
        smtp = smtplib.SMTP_SSL(host, port, timeout=20)
    else:
        smtp = smtplib.SMTP(host, port, timeout=20)
        if use_tls:
            smtp.starttls()
    try:
        if username:
            smtp.login(username, password)
        smtp.send_message(message)
    finally:
        smtp.quit()


def _write_dev_file(to_email, link):
    DEV_MAILBOX.mkdir(exist_ok=True)
    path = DEV_MAILBOX / f"reset-{time.time_ns()}.txt"
    path.write_text(
        "PermitPulse development mailbox. This file is not created in production.\n"
        f"To: {to_email}\n"
        f"Link: {link}\n",
        encoding="utf-8",
    )

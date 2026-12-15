"""Verification and password-reset email. SMTP settings come from the environment.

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
    """smtp, dev-file, mock, or None when email is switched off.

    smtp: SMTP_HOST is set, so real email goes out.
    dev-file: local development only, the link is written to dev_mailbox/.
    mock: no email provider yet. A skeleton for the class demo (Prof. Haaf: a mock version is fine):
    sign-up shows its confirm link on screen instead of emailing it, and password reset by email is off.
    EMAIL_DELIVERY=off switches sign-up off instead.
    """
    if os.environ.get("SMTP_HOST", "").strip():
        return "smtp"
    setting = os.environ.get("EMAIL_DELIVERY", "").strip()
    if setting == "off":
        return None
    if setting == "dev-file" and not is_production():
        return "dev-file"
    return "mock"


def send_reset_email(to_email, link):
    send_email(
        to_email,
        link,
        "Reset your PermitPulse password",
        "We received a request to reset your PermitPulse password.\n\n"
        "Open this link to choose a new password. It expires in one hour and works once:\n\n"
        f"{link}\n\n"
        "If you did not ask for this, you can ignore this email.\n",
        "reset",
    )


def send_verification_email(to_email, link):
    send_email(
        to_email,
        link,
        "Verify your PermitPulse email",
        "Confirm this email address to finish creating your PermitPulse account.\n\n"
        "Open this link to verify it. It expires in 24 hours and works once:\n\n"
        f"{link}\n\n"
        "If you did not create an account, you can ignore this email.\n",
        "verify",
    )


def send_email(to_email, link, subject, body, prefix):
    mode = delivery_mode()
    if mode == "smtp":
        _send_smtp(to_email, subject, body)
        return
    if mode == "dev-file":
        _write_dev_file(to_email, link, prefix)
        return
    raise RuntimeError("Email delivery is not configured.")


def _send_smtp(to_email, subject, body):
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
    message["Subject"] = subject
    message["From"] = sender
    message["To"] = to_email
    message.set_content(body)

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


def _write_dev_file(to_email, link, prefix):
    DEV_MAILBOX.mkdir(exist_ok=True)
    path = DEV_MAILBOX / f"{prefix}-{time.time_ns()}.txt"
    path.write_text(
        "PermitPulse development mailbox. This file is not created in production.\n"
        f"To: {to_email}\n"
        f"Link: {link}\n",
        encoding="utf-8",
    )

import { useState } from "react";
import { apiFetch, readBody } from "./api.js";
import { AuthCard } from "./Account.jsx";
import { validEmail } from "./validators.js";

export function Login({ onSignup, onForgot, onSuccess }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [unverified, setUnverified] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(event) {
    event.preventDefault();
    if (!validEmail(email) || !password) {
      setError("Invalid email or password.");
      return;
    }
    setError("");
    setPending(true);
    try {
      const response = await apiFetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await readBody(response);
      if (!response.ok) {
        setUnverified(response.status === 403 && data.code === "unverified");
        setNote("");
        setError(data.error || "Invalid email or password.");
        return;
      }
      onSuccess(data);
    } catch {
      setError("Couldn't reach the server. Please try again.");
    } finally {
      setPending(false);
    }
  }

  async function resend() {
    setError("");
    setNote("");
    setPending(true);
    try {
      const response = await apiFetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await readBody(response);
      if (!response.ok) {
        setError(data.error || "Couldn't send that email.");
        return;
      }
      if (typeof data.confirm_link === "string" && data.confirm_link.startsWith("/verify-email#")) {
        // Email sending isn't connected yet: confirm straight away
        window.location.assign(data.confirm_link);
        return;
      }
      setNote(data.message || "If an unverified account exists for that email, we sent a verification link.");
    } catch {
      setError("Couldn't reach the server. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthCard title="Log in to save your jobs">
      <form className="auth-form" onSubmit={onSubmit} noValidate>
        <p className="sheet-note">Come back to your jobs anytime and see if a forecast changes.</p>
        <label className="q" htmlFor="login-email">
          <span className="q-label">Email</span>
          <input
            id="login-email"
            className="control"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>
        <label className="q" htmlFor="login-password">
          <span className="q-label">Password</span>
          <input
            id="login-password"
            className="control"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        <button type="button" className="text-button" onClick={onForgot}>Forgot password?</button>
        {unverified ? (
          <button type="button" className="text-button" onClick={resend} disabled={pending}>Resend verification email</button>
        ) : null}
        {note ? <p className="sheet-note" role="status">{note}</p> : null}
        <p className="error" role="alert">{error}</p>
        <button className="cta big" type="submit" disabled={pending}>{pending ? "Logging in…" : "Log in"}</button>
        <p className="auth-switch">
          New here?{" "}
          <button type="button" className="text-button" onClick={onSignup}>Create an account</button>
        </p>
      </form>
    </AuthCard>
  );
}

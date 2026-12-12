import { useState } from "react";
import { apiFetch, readBody } from "./api.js";
import { Sheet } from "./Account.jsx";
import { validEmail } from "./validators.js";

export function ForgotPassword({ onClose, onBack, onLogin }) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event) {
    event.preventDefault();
    if (!validEmail(email)) {
      setError("Enter a valid email address.");
      setMessage("");
      return;
    }
    setError("");
    setMessage("");
    setPending(true);
    try {
      const response = await apiFetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await readBody(response);
      if (!response.ok) {
        setError(data.error || "Password reset email is not available right now.");
        return;
      }
      setMessage(data.message || "If an account exists for that email, we sent a password reset link.");
    } catch {
      setError("Couldn't reach the server. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Sheet title="Forgot password" onClose={onClose} compact>
      <form className="auth-form" onSubmit={onSubmit} noValidate>
        <p className="sheet-note">Enter the email on your account. If it matches, we'll send a link to choose a new password.</p>
        <label className="q" htmlFor="forgot-email">
          <span className="q-label">Email</span>
          <input
            id="forgot-email"
            className="control"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>
        <p className="error" role="alert">{error}</p>
        <p className="sheet-note" role="status">{message}</p>
        <button className="cta big" type="submit" disabled={pending}>{pending ? "Sending…" : "Send reset link"}</button>
        <button type="button" className="text-button" onClick={onLogin}>Back to log in</button>
        <button type="button" className="text-button" onClick={onBack}>Back</button>
      </form>
    </Sheet>
  );
}

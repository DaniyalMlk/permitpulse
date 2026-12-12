import { useState } from "react";
import { apiFetch, readBody } from "./api.js";
import { Sheet } from "./Account.jsx";
import { validEmail } from "./validators.js";

export function Login({ onClose, onBack, onSignup, onForgot, onSuccess }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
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

  return (
    <Sheet title="Log in" onClose={onClose} compact>
      <form className="auth-form" onSubmit={onSubmit} noValidate>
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
        <p className="error" role="alert">{error}</p>
        <button className="cta big" type="submit" disabled={pending}>{pending ? "Logging in…" : "Log In"}</button>
        <p className="auth-switch">
          Don't have an account?{" "}
          <button type="button" className="text-button" onClick={onSignup}>Sign Up</button>
        </p>
        <button type="button" className="text-button" onClick={onBack}>Back</button>
      </form>
    </Sheet>
  );
}

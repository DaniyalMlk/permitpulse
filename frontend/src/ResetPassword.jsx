import { useState } from "react";
import { apiFetch, readBody, setCsrfToken } from "./api.js";
import { Sheet } from "./Account.jsx";
import { passwordProblem } from "./validators.js";

export function ResetPassword({ token, onClose, onLogin, onSessionCleared }) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(event) {
    event.preventDefault();
    if (!token) {
      setError("That reset link is invalid or has expired.");
      return;
    }
    const problem = passwordProblem(password);
    if (problem) {
      setError(problem);
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords don't match.");
      return;
    }
    setError("");
    setPending(true);
    try {
      const response = await apiFetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password, confirm_password: confirmPassword }),
      });
      const data = await readBody(response);
      if (!response.ok) {
        setError(data.error || "That reset link is invalid or has expired.");
        return;
      }
      setCsrfToken("");
      onSessionCleared();
      window.history.replaceState({}, "", "/");
      setDone(true);
    } catch {
      setError("Couldn't reach the server. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Sheet title="Reset password" onClose={onClose} compact>
      {done ? (
        <div className="auth-form">
          <p className="sheet-note" role="status">Your password has been reset. You can log in now.</p>
          <button className="cta big" type="button" onClick={onLogin}>Log In</button>
        </div>
      ) : (
        <form className="auth-form" onSubmit={onSubmit} noValidate>
          {!token ? <p className="error" role="alert">That reset link is invalid or has expired.</p> : null}
          <label className="q" htmlFor="reset-password">
            <span className="q-label">New password</span>
            <span className="q-hint">At least 8 characters with a number and a letter.</span>
            <input
              id="reset-password"
              className="control"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
          <label className="q" htmlFor="reset-confirm">
            <span className="q-label">Confirm new password</span>
            <input
              id="reset-confirm"
              className="control"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              required
            />
          </label>
          <p className="error" role="alert">{error}</p>
          <button className="cta big" type="submit" disabled={pending || !token}>{pending ? "Resetting…" : "Reset password"}</button>
        </form>
      )}
    </Sheet>
  );
}

import { useState } from "react";
import { apiFetch, readBody } from "./api.js";
import { AuthCard } from "./Account.jsx";
import { passwordProblem, validEmail } from "./validators.js";

export function Signup({ onLogin }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [confirmLink, setConfirmLink] = useState("");

  async function onSubmit(event) {
    event.preventDefault();
    if (!name.trim()) {
      setError("Enter your name.");
      return;
    }
    if (!validEmail(email)) {
      setError("Enter a valid email address.");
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
      const response = await apiFetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
          confirm_password: confirmPassword,
        }),
      });
      const data = await readBody(response);
      if (!response.ok) {
        setError(data.error || "Couldn't create that account.");
        return;
      }
      setConfirmLink(typeof data.confirm_link === "string" && data.confirm_link.startsWith("/verify-email#") ? data.confirm_link : "");
      setSent(true);
    } catch {
      setError("Couldn't reach the server. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthCard title="Create an account">
      {sent ? (
        <div className="auth-form">
          {confirmLink ? (
            <>
              <p className="sheet-note" role="status">Email sending isn't connected in this version yet, so confirm your email here.</p>
              <button type="button" className="cta big" onClick={() => window.location.assign(confirmLink)}>Confirm my email</button>
            </>
          ) : (
            <>
              <p className="sheet-note" role="status">Check your email for a link to confirm it. The link works for 24 hours.</p>
              <button type="button" className="cta big" onClick={onLogin}>Log in</button>
            </>
          )}
        </div>
      ) : (
      <form className="auth-form" onSubmit={onSubmit} noValidate>
        <p className="sheet-note">Save your jobs and come back to them later. We keep only your name and email.</p>
        <label className="q" htmlFor="signup-name">
          <span className="q-label">Your name</span>
          <input
            id="signup-name"
            className="control"
            type="text"
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            maxLength={80}
          />
        </label>
        <label className="q" htmlFor="signup-email">
          <span className="q-label">Email</span>
          <input
            id="signup-email"
            className="control"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>
        <label className="q" htmlFor="signup-password">
          <span className="q-label">Password</span>
          <span className="q-hint">At least 8 characters with a number and a letter.</span>
          <input
            id="signup-password"
            className="control"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        <label className="q" htmlFor="signup-confirm">
          <span className="q-label">Confirm password</span>
          <input
            id="signup-confirm"
            className="control"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            required
          />
        </label>
        <p className="error" role="alert">{error}</p>
        <button className="cta big" type="submit" disabled={pending}>{pending ? "Creating account…" : "Create account"}</button>
        <p className="auth-switch">
          Already have an account?{" "}
          <button type="button" className="text-button" onClick={onLogin}>Log in</button>
        </p>
      </form>
      )}
    </AuthCard>
  );
}

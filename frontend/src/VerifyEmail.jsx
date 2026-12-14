import { useEffect, useState } from "react";
import { apiFetch, readBody } from "./api.js";
import { AuthCard } from "./Account.jsx";

const submitted = new Set();

export function VerifyEmail({ token, onLogin, onSuccess }) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(Boolean(token));

  async function verify(value) {
    setError("");
    setPending(true);
    try {
      const response = await apiFetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: value }),
      });
      const data = await readBody(response);
      if (!response.ok) {
        setError(data.error || "That verification link is invalid or has expired.");
        setPending(false);
        return;
      }
      onSuccess(data);
    } catch {
      submitted.delete(value);
      setError("Couldn't reach the server. Please try again.");
      setPending(false);
    }
  }

  useEffect(() => {
    if (!token) {
      setError("That verification link is invalid or has expired.");
      setPending(false);
      return;
    }
    if (submitted.has(token)) return;
    submitted.add(token);
    verify(token);
  }, [token]);

  return (
    <AuthCard title="Confirming your email">
      <div className="auth-form">
        {pending ? <p className="sheet-note">Verifying your email…</p> : null}
        <p className="error" role="alert">{error}</p>
        {error ? <button type="button" className="cta big" onClick={onLogin}>Go to log in</button> : null}
      </div>
    </AuthCard>
  );
}

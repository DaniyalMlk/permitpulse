import { useEffect, useRef, useState } from "react";
import { apiFetch, readBody, setCsrfToken } from "./api.js";
import { Sheet } from "./Account.jsx";
import { passwordProblem } from "./validators.js";

function joined(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

function Avatar() {
  return (
    <div className="avatar" aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <path fill="currentColor" d="M12 12.2a4.2 4.2 0 1 0-4.2-4.2 4.2 4.2 0 0 0 4.2 4.2zm0 2.1c-3.9 0-7.2 2.1-7.2 4.7v.8h14.4v-.8c0-2.6-3.3-4.7-7.2-4.7z" />
      </svg>
    </div>
  );
}

export function Profile({ user, onClose, onBack, onUser, onProjects, onPreferences, onSignOut, onUnauthorized }) {
  const [profile, setProfile] = useState(null);
  const [mode, setMode] = useState("view");
  const [name, setName] = useState(user?.name || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);

  const expired = useRef(onUnauthorized);
  expired.current = onUnauthorized;

  useEffect(() => {
    let cancel = false;
    (async () => {
      const response = await apiFetch("/api/profile");
      if (response.status === 401) {
        expired.current();
        return;
      }
      const data = await readBody(response);
      if (cancel) return;
      if (!response.ok) {
        setError(data.error || "Couldn't load your profile.");
        return;
      }
      setProfile(data);
      setName(data.name || "");
    })();
    return () => { cancel = true; };
  }, []);

  async function saveName(event) {
    event.preventDefault();
    if (!name.trim()) {
      setError("Display name is required.");
      return;
    }
    setError("");
    setNote("");
    setPending(true);
    try {
      const response = await apiFetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() }),
      });
      const data = await readBody(response);
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      if (!response.ok) {
        setError(data.error || "Couldn't save your profile.");
        return;
      }
      setProfile(data);
      setName(data.name);
      onUser(data);
      setMode("view");
      setNote("Profile saved.");
    } catch {
      setError("Couldn't reach the server. Please try again.");
    } finally {
      setPending(false);
    }
  }

  async function savePassword(event) {
    event.preventDefault();
    if (!currentPassword) {
      setError("Current password is required.");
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
    setNote("");
    setPending(true);
    try {
      const response = await apiFetch("/api/profile/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          current_password: currentPassword,
          password,
          confirm_password: confirmPassword,
        }),
      });
      const data = await readBody(response);
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      if (!response.ok) {
        setError(data.error || "Couldn't change that password.");
        return;
      }
      if (data.csrf_token) setCsrfToken(data.csrf_token);
      setCurrentPassword("");
      setPassword("");
      setConfirmPassword("");
      setMode("view");
      setNote("Password updated.");
    } catch {
      setError("Couldn't reach the server. Please try again.");
    } finally {
      setPending(false);
    }
  }

  const shown = profile || user;
  const created = joined(shown?.created_at);

  return (
    <Sheet title={mode === "edit" ? "Edit profile" : mode === "password" ? "Change password" : "My Profile"} onClose={onClose} compact>
      <div className="profile-card">
        <Avatar />
        <div>
          <p className="profile-name">{shown?.name}</p>
          <p className="profile-email">{shown?.email || "No email on file"}</p>
          {created ? <p className="sheet-note">Joined {created}</p> : null}
        </div>
      </div>

      {mode === "edit" ? (
        <form className="auth-form" onSubmit={saveName}>
          <label className="q" htmlFor="profile-name">
            <span className="q-label">Display name</span>
            <input id="profile-name" className="control" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required />
          </label>
          <p className="sheet-note">Email stays {shown?.email || "unchanged"} for now.</p>
          <div className="sheet-actions">
            <button className="cta" type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
            <button className="text-button" type="button" onClick={() => { setMode("view"); setError(""); setName(shown?.name || ""); }}>Cancel</button>
          </div>
        </form>
      ) : null}

      {mode === "password" ? (
        <form className="auth-form" onSubmit={savePassword}>
          <label className="q" htmlFor="profile-current">
            <span className="q-label">Current password</span>
            <input id="profile-current" className="control" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required />
          </label>
          <label className="q" htmlFor="profile-new">
            <span className="q-label">New password</span>
            <span className="q-hint">At least 8 characters with a number and a letter.</span>
            <input id="profile-new" className="control" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
          </label>
          <label className="q" htmlFor="profile-confirm">
            <span className="q-label">Confirm new password</span>
            <input id="profile-confirm" className="control" type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required />
          </label>
          <div className="sheet-actions">
            <button className="cta" type="submit" disabled={pending}>{pending ? "Saving…" : "Change password"}</button>
            <button className="text-button" type="button" onClick={() => { setMode("view"); setError(""); }}>Cancel</button>
          </div>
        </form>
      ) : null}

      {mode === "view" ? (
        <div className="account-menu">
          <button type="button" onClick={() => { setMode("edit"); setError(""); setNote(""); }}>Edit Profile</button>
          <button type="button" onClick={() => { setMode("password"); setError(""); setNote(""); }}>Change Password</button>
          <button type="button" onClick={onProjects}>Saved Projects</button>
          <button type="button" onClick={onPreferences}>Preferences</button>
          <button type="button" onClick={onSignOut}>Log Out</button>
        </div>
      ) : null}

      <p className="error" role="alert">{error}</p>
      <p className="sheet-note" role="status">{note}</p>
      <button type="button" className="text-button" onClick={onBack}>Back</button>
    </Sheet>
  );
}

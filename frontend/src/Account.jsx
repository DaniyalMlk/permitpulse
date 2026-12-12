import { useEffect, useRef, useState } from "react";
import { apiFetch, readBody } from "./api.js";
import { ExtraQuestions, JobQuestions, SizeQuestions } from "./Questions.jsx";
import { shortDate } from "./dates.js";

function focusable(node) {
  return [...node.querySelectorAll("button, a[href], input, select, textarea")].filter((el) => !el.disabled);
}

export function Sheet({ title, onClose, children, compact }) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const node = ref.current;
    const previous = document.activeElement;
    const field = node.querySelector("input, textarea, select");
    (field || node.querySelector("button"))?.focus();
    function onKey(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab" || !node) return;
      const items = focusable(node);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, []);

  return (
    <div className="sheet-back" onMouseDown={() => closeRef.current()}>
      <div
        ref={ref}
        className={compact ? "sheet compact" : "sheet"}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        tabIndex={-1}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="sheet-head">
          <h3 id="sheet-title">{title}</h3>
          <button type="button" className="sheet-close" aria-label="Close" onClick={() => closeRef.current()}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function UserIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M12 12.2a4.2 4.2 0 1 0-4.2-4.2 4.2 4.2 0 0 0 4.2 4.2zm0 2.1c-3.9 0-7.2 2.1-7.2 4.7v.8h14.4v-.8c0-2.6-3.3-4.7-7.2-4.7z" />
    </svg>
  );
}

export function UserButton({ onClick, name }) {
  return (
    <button
      type="button"
      className="account-button"
      aria-label={name ? `Account for ${name}` : "Account"}
      aria-haspopup="dialog"
      onClick={onClick}
    >
      <UserIcon />
    </button>
  );
}

export function GuestPrompt({ onLogin, onSignup }) {
  return (
    <div className="signin">
      <p>Create an account to save your predictions and access them later.</p>
      <button className="cta big" type="button" onClick={onLogin}>Log In</button>
      <button className="cta big secondary" type="button" onClick={onSignup}>Sign Up</button>
    </div>
  );
}

export function AccountMenu({ user, onClose, onLogin, onSignup, onProfile, onProjects, onPreferences, onSignOut }) {
  if (!user) {
    return (
      <Sheet title="Sign in to save" onClose={onClose} compact>
        <GuestPrompt onLogin={onLogin} onSignup={onSignup} />
      </Sheet>
    );
  }
  return (
    <Sheet title="My Account" onClose={onClose} compact>
      <div className="account-id">
        <strong>{user.name}</strong>
        <span>{user.email || "No email on file"}</span>
      </div>
      <div className="account-menu">
        <button type="button" onClick={onProfile}>My Profile</button>
        <button type="button" onClick={onProjects}>Saved Projects</button>
        <button type="button" onClick={onPreferences}>Preferences</button>
        <button type="button" onClick={onSignOut}>Log Out</button>
      </div>
    </Sheet>
  );
}

export function PreferencesPanel({ model, user, values, onChange, onClose, onBack, onSignOut, onSaved, onLogin, onSignup, onUnauthorized }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function save(event) {
    event.preventDefault();
    setNote("");
    setError("");
    setPending(true);
    try {
      const response = await apiFetch("/api/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inputs: values }),
      });
      const body = await readBody(response);
      if (response.status === 401) {
        onUnauthorized();
        return;
      }
      if (!response.ok) {
        setError(body.error || "Couldn't save those defaults.");
        return;
      }
      onSaved(body.inputs);
      setNote("Saved. A new project will open with these answers.");
    } catch {
      setError("Couldn't reach the server. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Sheet title="Preferences" onClose={onClose}>
      {user ? (
        <form onSubmit={save}>
          <p className="sheet-note">Signed in as {user.name}. These answers fill the calculator when you open the page or start a new project. Dates are not saved here.</p>
          {model && values ? (
            <>
              <JobQuestions model={model} values={values} onChange={onChange} />
              <SizeQuestions model={model} values={values} onChange={onChange} />
              <ExtraQuestions model={model} values={values} onChange={onChange} />
            </>
          ) : null}
          <div className="sheet-actions">
            <button className="cta big" type="submit" disabled={pending}>{pending ? "Saving…" : "Save preferences"}</button>
            <button className="text-button" type="button" onClick={onBack}>Back</button>
            <button className="text-button" type="button" onClick={onSignOut}>Log Out</button>
          </div>
          <p className="error" role="alert">{error}</p>
          <p className="sheet-note">{note}</p>
        </form>
      ) : <GuestPrompt onLogin={onLogin} onSignup={onSignup} />}
    </Sheet>
  );
}

export function ProjectsPanel({ user, projects, openProject, name, onName, onLoad, onNew, onUpdate, onCreate, onDelete, onClose, onBack, onSignOut, onLogin, onSignup, error, note }) {
  const [confirming, setConfirming] = useState(null);
  return (
    <Sheet title="Saved projects" onClose={onClose}>
      {user ? (
        <>
          <p className="sheet-note">Signed in as {user.name}.</p>
          <div className="sheet-actions">
            <button className="text-button" type="button" onClick={onNew}>New project</button>
            <button className="text-button" type="button" onClick={onBack}>Back</button>
            <button className="text-button" type="button" onClick={onSignOut}>Log Out</button>
          </div>
          {openProject ? <p className="open-project">Open: {openProject.name}</p> : null}
          <ul className="project-list">
            {projects.map((project) => (
              <li key={project.id} className="project-row">
                <div>
                  <strong>{project.name}</strong>
                  <span className="meta">{shortDate(project.filing_date)} · work starts {shortDate(project.start_date)}</span>
                </div>
                <button type="button" className="text-button" onClick={() => onLoad(project)}>Load</button>
                {confirming === project.id ? (
                  <button type="button" className="text-button danger" onClick={() => { setConfirming(null); onDelete(project); }}>Delete this project?</button>
                ) : (
                  <button type="button" className="text-button" onClick={() => setConfirming(project.id)}>Delete</button>
                )}
              </li>
            ))}
          </ul>
          {!projects.length ? <p className="sheet-note">No saved projects yet.</p> : null}
          <label className="q">
            <span className="q-label">Project name</span>
            <input className="control" value={name} onChange={(event) => onName(event.target.value)} maxLength={80} />
          </label>
          <div className="sheet-actions">
            {openProject ? <button className="cta" type="button" onClick={onUpdate}>Update this project</button> : null}
            <button className="cta" type="button" onClick={onCreate}>Save as new project</button>
          </div>
          <p className="error" role="alert">{error}</p>
          <p className="sheet-note">{note}</p>
        </>
      ) : <GuestPrompt onLogin={onLogin} onSignup={onSignup} />}
    </Sheet>
  );
}

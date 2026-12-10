import { useEffect, useState } from "react";
import { ExtraQuestions, JobQuestions, SizeQuestions } from "./Questions.jsx";
import { shortDate } from "./dates.js";

function SignIn() {
  return (
    <div className="signin">
      <h3>Sign in to save</h3>
      <p>Projects and default answers stay with your account.</p>
      <a className="cta big" href="/api/auth/google">Sign in with Google</a>
      <a className="cta big github" href="/api/auth/github">Sign in with GitHub</a>
    </div>
  );
}

function Sheet({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (event) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="sheet-back" onMouseDown={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(event) => event.stopPropagation()}>
        <div className="sheet-head">
          <h3>{title}</h3>
          <button type="button" className="sheet-close" aria-label="Close" onClick={onClose}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function GearButton({ onClick }) {
  return (
    <button type="button" className="gear" aria-label="Default answers" onClick={onClick}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path fill="currentColor" d="M19.1 12.9a7.4 7.4 0 0 0 .1-1.8l2-1.6-2-3.4-2.5 1a7.6 7.6 0 0 0-1.6-.9l-.4-2.6h-4l-.4 2.6a7.6 7.6 0 0 0-1.6.9l-2.5-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 1.8l-2 1.6 2 3.4 2.5-1c.5.4 1 .7 1.6.9l.4 2.6h4l.4-2.6c.6-.2 1.1-.5 1.6-.9l2.5 1 2-3.4-2-1.6zM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z" />
      </svg>
    </button>
  );
}

export function GearPanel({ model, user, values, onChange, onClose, onSignOut, onSaved }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  async function save(event) {
    event.preventDefault();
    setNote("");
    setError("");
    const response = await fetch("/api/preferences", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputs: values }),
    });
    const body = response.status === 204 ? {} : await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(body.error || "Couldn't save those defaults.");
      return;
    }
    onSaved(body.inputs);
    setNote("Saved. A new project will open with these answers.");
  }

  return (
    <Sheet title="Default answers" onClose={onClose}>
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
            <button className="cta big" type="submit">Save preferences</button>
            <button className="text-button" type="button" onClick={onSignOut}>Sign out</button>
          </div>
          <p className="error" role="alert">{error}</p>
          <p className="sheet-note">{note}</p>
        </form>
      ) : <SignIn />}
    </Sheet>
  );
}

export function ProjectsPanel({ user, projects, openProject, name, onName, onLoad, onNew, onUpdate, onCreate, onDelete, onClose, onSignOut, error, note }) {
  const [confirming, setConfirming] = useState(null);
  return (
    <Sheet title="Saved projects" onClose={onClose}>
      {user ? (
        <>
          <p className="sheet-note">Signed in as {user.name}.</p>
          <div className="sheet-actions">
            <button className="text-button" type="button" onClick={onNew}>New project</button>
            <button className="text-button" type="button" onClick={onSignOut}>Sign out</button>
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
      ) : <SignIn />}
    </Sheet>
  );
}

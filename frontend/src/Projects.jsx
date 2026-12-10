import { useEffect, useState } from "react";
import { DefaultsForm } from "./Account.jsx";
import { dayCount, longDate, shortDate } from "./dates.js";
import { Link } from "./router.jsx";

function ProjectCard({ project, onOpen, onDelete }) {
  const [confirming, setConfirming] = useState(false);
  const now = project.forecast;
  const change = now && project.saved_days != null ? now.days - project.saved_days : 0;
  return (
    <li className="project-card">
      <div className="project-main">
        <h3>{project.name}</h3>
        <p className="meta">Filed {shortDate(project.filing_date)}. Work starts {shortDate(project.start_date)}.</p>
        {now ? (
          <>
            <p className="project-forecast"><strong>{dayCount(now.days)}</strong> to approval, around {longDate(now.approval_date)}</p>
            <span className={"chip " + now.decision}>{now.decision === "book" ? "Book the crew" : "Don't book yet"}</span>
            {change ? (
              <p className={"changed " + (change > 0 ? "up" : "down")}>
                {change > 0 ? `${dayCount(change)} longer` : `${dayCount(-change)} shorter`} than when you saved it ({dayCount(project.saved_days)}).
              </p>
            ) : null}
          </>
        ) : <p className="meta">Open it to see the forecast.</p>}
      </div>
      <div className="project-actions">
        <button className="cta" type="button" onClick={() => onOpen(project)}>Open</button>
        {confirming ? (
          <button type="button" className="text-button danger" onClick={() => onDelete(project)}>Delete it for good?</button>
        ) : (
          <button type="button" className="text-button" onClick={() => setConfirming(true)}>Delete</button>
        )}
      </div>
    </li>
  );
}

export function Projects({ model, user, preferences, onPreferences, onOpen, onNewJob, onSignOut, focusDefaults }) {
  const [projects, setProjects] = useState(null);
  const [error, setError] = useState("");

  async function load() {
    const response = await fetch("/api/projects");
    if (response.ok) setProjects(await response.json());
    else setError("Couldn't load your projects. Refresh to try again.");
  }

  useEffect(() => { if (user) load(); }, [user]);
  useEffect(() => {
    const section = document.getElementById("defaults");
    if (!focusDefaults || !section) return;
    section.open = true;
    section.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [focusDefaults, preferences, user]);

  async function remove(project) {
    const response = await fetch(`/api/projects/${project.id}`, { method: "DELETE" });
    if (!response.ok) setError("Couldn't delete that job.");
    load();
  }

  if (user === undefined) return <section className="page-top"><div className="wrap" /></section>;
  if (!user) {
    return (
      <section className="page-top narrow-page">
        <div className="wrap">
          <div className="card signin-card">
            <h1>My projects</h1>
            <p>Sign in to see the jobs you've saved.</p>
            <Link className="cta big" to="/sign-in">Sign in</Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="page-top">
      <div className="wrap">
        <div className="page-head">
          <div>
            <h1 className="section-title">My projects</h1>
            <p className="section-intro">Signed in as {user.name}. Forecasts here are today's, so you see when one changes.</p>
          </div>
          <div className="page-head-actions">
            <button className="cta big" type="button" onClick={onNewJob}>Check a new job</button>
            <button className="text-button light" type="button" onClick={onSignOut}>Sign out</button>
          </div>
        </div>

        <p className="error light" role="alert">{error}</p>
        {projects === null ? <p className="section-intro">Loading your jobs…</p> : null}
        {projects && !projects.length ? (
          <div className="card empty-projects">
            <h3>No saved jobs yet</h3>
            <p>Check a job's dates, then use <strong>Save this job</strong> under the forecast.</p>
            <button className="cta" type="button" onClick={onNewJob}>Check a job</button>
          </div>
        ) : null}
        {projects?.length ? (
          <ul className="project-list">
            {projects.map((project) => <ProjectCard key={project.id} project={project} onOpen={onOpen} onDelete={remove} />)}
          </ul>
        ) : null}

        <details className="card defaults" id="defaults">
          <summary>
            <span><strong>Your usual answers</strong><span className="sheet-note">Every new job starts from these. Dates aren't included.</span></span>
          </summary>
          <DefaultsForm model={model} preferences={preferences} onSaved={onPreferences} />
        </details>
      </div>
    </section>
  );
}

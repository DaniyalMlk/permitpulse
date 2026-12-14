import { useEffect, useState } from "react";
import { apiFetch } from "./api.js";
import { DefaultsForm } from "./Account.jsx";
import { Profile } from "./Profile.jsx";
import { verdictCopy } from "./forecastCopy.js";
import { dayCount, longDate, shortDate } from "./dates.js";
import { Link } from "./router.jsx";

function ProjectCard({ project, onOpen, onDelete }) {
  const [confirming, setConfirming] = useState(false);
  const now = project.forecast;
  const tone = now ? verdictCopy(now.approval_date, project.start_date).tone : null;
  const change = now && project.saved_days != null ? now.days - project.saved_days : 0;
  return (
    <li className="project-card">
      <div className="project-top">
        {/* The name opens the job; its ::after stretches over the whole card */}
        <h3><button type="button" className="project-open" onClick={() => onOpen(project)}>{project.name}</button></h3>
        {now ? <span className={"chip " + tone}>{tone === "book" ? "Book the crew" : "Don't book yet"}</span> : null}
      </div>
      {now
        ? <p className="project-forecast"><strong>{dayCount(now.days)}</strong> to the first permit, around {longDate(now.approval_date)}</p>
        : <p className="project-forecast">Open it to see the forecast.</p>}
      {change ? (
        <p className={"changed " + (change > 0 ? "up" : "down")}>
          {change > 0 ? `${dayCount(change)} longer` : `${dayCount(-change)} shorter`} than when you saved it.
        </p>
      ) : null}
      <div className="project-foot">
        <p className="meta">Filed {shortDate(project.filing_date)}. Work starts {shortDate(project.start_date)}.</p>
        {confirming ? (
          <button type="button" className="text-button danger" onClick={() => onDelete(project)}>Delete it for good?</button>
        ) : (
          <button type="button" className="text-button quiet" onClick={() => setConfirming(true)}>Delete</button>
        )}
      </div>
    </li>
  );
}

export function Projects({ model, user, preferences, onPreferences, onOpen, onNewJob, onSignOut, onUser, onExpired, focusDefaults, welcome, onCloseWelcome, onDefaults }) {
  const [projects, setProjects] = useState(null);
  const [error, setError] = useState("");

  async function load() {
    const response = await apiFetch("/api/projects");
    if (response.status === 401) {
      onExpired();
      return;
    }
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
    const response = await apiFetch(`/api/projects/${project.id}`, { method: "DELETE" });
    if (response.status === 401) {
      onExpired();
      return;
    }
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
            <p>Log in to see the jobs you've saved.</p>
            <Link className="cta big" to="/sign-in">Log in</Link>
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
            <p className="section-intro">Logged in as {user.name.replace(/\.$/, "")}.</p>
          </div>
          <div className="page-head-actions">
            <button className="cta big" type="button" onClick={onNewJob}>Check a new job</button>
          </div>
        </div>

        {welcome ? (
          <div className="welcome-note" role="status">
            <p>Welcome{user.name ? `, ${user.name.split(" ")[0]}` : ""}. Jobs you save show up here.</p>
            <button className="text-button light" type="button" onClick={onDefaults}>Set your usual answers</button>
            <button className="welcome-close" type="button" aria-label="Dismiss" onClick={onCloseWelcome}>×</button>
          </div>
        ) : null}
        <p className="error light" role="alert">{error}</p>
        {projects === null ? (
          <ul className="project-list" aria-label="Loading your jobs">
            <li className="project-card placeholder" /><li className="project-card placeholder" />
          </ul>
        ) : null}
        {projects && !projects.length ? (
          <div className="card empty-projects">
            <h3>No saved jobs yet</h3>
            <p>Check a job, then save it under the forecast.</p>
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
            <span><strong>Your usual answers</strong><span className="sheet-note">New jobs start from these.</span></span>
          </summary>
          <DefaultsForm model={model} preferences={preferences} onSaved={onPreferences} onExpired={onExpired} />
        </details>

        <Profile user={user} onUser={onUser} onSignOut={onSignOut} onUnauthorized={onExpired} />
      </div>
    </section>
  );
}

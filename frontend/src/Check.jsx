import { useEffect, useRef, useState } from "react";
import { ForecastView } from "./ForecastView.jsx";
import { DescriptionQuestion, ExtraQuestions, JobQuestions, SizeQuestions } from "./Questions.jsx";
import { saveDraft } from "./dates.js";
import { Link, navigate } from "./router.jsx";

const PARTS = [
  { id: "part-dates", label: "Dates" },
  { id: "part-job", label: "The job" },
  { id: "part-size", label: "Size" },
  { id: "part-extras", label: "Extras" },
];

/* Which part of the form you're on. Tap one to jump to it. */
function StepBar() {
  const [here, setHere] = useState(PARTS[0].id);
  useEffect(() => {
    const seen = new IntersectionObserver((entries) => {
      const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (top) setHere(top.target.id);
    }, { rootMargin: "-140px 0px -55% 0px" });
    PARTS.forEach((part) => { const el = document.getElementById(part.id); if (el) seen.observe(el); });
    return () => seen.disconnect();
  }, []);
  return (
    <nav className="stepbar" aria-label="Parts of the form">
      {PARTS.map((part, i) => (
        <a key={part.id} href={`#${part.id}`} className={part.id === here ? "here" : ""} aria-current={part.id === here ? "step" : undefined}>
          <span className="n">{i + 1}</span>{part.label}
        </a>
      ))}
    </nav>
  );
}

/* Save under the forecast: name it and save, or sign in first */
function SaveBar({ user, openProject, draft, onSaved }) {
  const [name, setName] = useState(openProject?.name || "");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const justSaved = useRef(false);

  // A different job opened: clear the messages. Our own save: keep "Saved." on screen.
  useEffect(() => {
    setName(openProject?.name || "");
    if (justSaved.current) {
      justSaved.current = false;
      return;
    }
    setNote("");
    setError("");
  }, [openProject]);

  if (user === undefined) return null;
  if (!user) {
    return (
      <div className="savebar">
        <p><strong>Want to come back to this job?</strong> Sign in and we keep it, with today's forecast.</p>
        <button className="cta" type="button" onClick={() => { saveDraft(draft()); navigate("/sign-in?next=/check"); }}>Sign in to save it</button>
      </div>
    );
  }

  async function save(creating) {
    setNote("");
    setError("");
    const response = await fetch(creating ? "/api/projects" : `/api/projects/${openProject.id}`, {
      method: creating ? "POST" : "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, ...draft() }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(body.error || "Couldn't save this job.");
      return;
    }
    justSaved.current = true;
    onSaved(body);
    setNote(creating ? "Saved." : "Changes saved.");
  }

  return (
    <form className="savebar" onSubmit={(event) => { event.preventDefault(); save(!openProject); }}>
      <label className="q-label" htmlFor="project_name">{openProject ? "Saved job" : "Save this job"}</label>
      <div className="savebar-row">
        <input id="project_name" className="control" value={name} maxLength={80} placeholder="Name it, e.g. 5th Ave kitchen" onChange={(event) => setName(event.target.value)} />
        <button className="cta" type="submit">{openProject ? "Save changes" : "Save"}</button>
      </div>
      {openProject ? <button className="text-button" type="button" onClick={() => save(true)}>Save as a new job instead</button> : null}
      <p className="error" role="alert">{error}</p>
      {note ? <p className="sheet-note" role="status">{note} <Link to="/projects">See my projects</Link></p> : null}
    </form>
  );
}

export function Check({
  model, values, onChange, filingDate, startDate, onFilingDate, onStartDate,
  result, error, onSubmit, user, openProject, onSaved, onNewJob, draft,
}) {
  const resultRef = useRef(null);

  async function submit(event) {
    event.preventDefault();
    if (await onSubmit()) resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <section className="tool page-top">
      <div className="wrap">
        <h1 className="section-title">Check your dates</h1>
        <p className="section-intro">
          {openProject
            ? <>Editing <strong>{openProject.name}</strong>. Press <strong>Save changes</strong> under the forecast to keep what you change. <button className="text-button light" type="button" onClick={onNewJob}>Start a new job</button></>
            : "It takes about a minute. Each question starts on the most common answer, so change only what's different about your job."}
        </p>
        <div className="layout">
          <form className="card" noValidate onSubmit={submit}>
            <StepBar />
            <div className="part" id="part-dates">
              <div className="part-head"><span className="n">1</span><h3>Dates</h3></div>
              <div className="two">
                <div className="q">
                  <label className="q-label" htmlFor="filing_date">When do you file with DOB?</label>
                  <input className="control" type="date" id="filing_date" required value={filingDate} onChange={(event) => onFilingDate(event.target.value)} />
                </div>
                <div className="q">
                  <label className="q-label" htmlFor="start_date">When do you want work to start?</label>
                  <input className="control" type="date" id="start_date" required value={startDate} onChange={(event) => onStartDate(event.target.value)} />
                </div>
              </div>
              <p className="q-hint">Already filed? Use the day you filed.</p>
            </div>
            <div className="part" id="part-job">
              <div className="part-head"><span className="n">2</span><h3>The job</h3></div>
              {model && values ? (
                <>
                  <DescriptionQuestion model={model} values={values} onChange={onChange} />
                  <JobQuestions model={model} values={values} onChange={onChange} />
                </>
              ) : null}
            </div>
            <div className="part" id="part-size">
              <div className="part-head"><span className="n">3</span><h3>Size</h3></div>
              {model && values ? <SizeQuestions model={model} values={values} onChange={onChange} /> : null}
            </div>
            <div className="part" id="part-extras">
              <div className="part-head"><span className="n">4</span><h3>Anything else?</h3></div>
              {model && values ? <ExtraQuestions model={model} values={values} onChange={onChange} /> : null}
            </div>
            <button className="cta big submit" type="submit">Check my dates</button>
            <p className="error" role="alert">{error}</p>
          </form>

          <div className="result-column" ref={resultRef}>
            <section className="card result" aria-live="polite">
              <h3>Your forecast</h3>
              {result ? (
                <ForecastView filing={result.filing} start={result.start} result={result.result} inputs={result.inputs} />
              ) : (
                <div className="empty">
                  <p className="days">?<small>days</small></p>
                  <span className="track" />
                  <p>Answer the questions, then press <strong>Check my dates</strong>. Your forecast shows up here.</p>
                </div>
              )}
            </section>
            {result ? <SaveBar user={user} openProject={openProject} draft={draft} onSaved={onSaved} /> : null}
          </div>
        </div>
      </div>
    </section>
  );
}

import { useEffect, useRef, useState } from "react";
import { ForecastView } from "./ForecastView.jsx";
import { DescriptionQuestion, ExtraQuestions, JobQuestions, SizeQuestions } from "./Questions.jsx";
import { motion } from "./copy.js";
import { saveDraft } from "./dates.js";
import { Link, navigate } from "./router.jsx";

/* The four stages of a first check. After the first forecast, all of them sit on one page. */
const STAGES = [
  { title: "Dates", note: "When you file with DOB, and when you'd like work to start." },
  { title: "The job", note: "What the work is and who checks the plans. The most common answers are already picked." },
  { title: "Size", note: "Rough numbers are fine." },
  { title: "Anything else?", note: "Tick what applies, or leave them all empty." },
];

function DateFields({ filingDate, startDate, onFilingDate, onStartDate }) {
  return (
    <>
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
    </>
  );
}

function StageQuestions({ stage, props }) {
  const { model, values, onChange } = props;
  if (stage === 0) return <DateFields {...props} />;
  if (!model || !values) return null;
  if (stage === 1) return <><DescriptionQuestion model={model} values={values} onChange={onChange} /><JobQuestions model={model} values={values} onChange={onChange} /></>;
  if (stage === 2) return <SizeQuestions model={model} values={values} onChange={onChange} />;
  return <ExtraQuestions model={model} values={values} onChange={onChange} />;
}

/* What's missing on a stage, in plain words. The server checks everything again. */
function stageProblem(stage, { filingDate, startDate, model, values }) {
  if (stage === 0 && (!filingDate || !startDate)) return "Pick both dates.";
  if (stage === 2 && model) {
    const empty = model.inputs.find((x) => x.type === "number" && (values[x.name] === "" || values[x.name] == null));
    if (empty) return `Enter a number for ${empty.label.toLowerCase()}. A rough guess is fine.`;
  }
  return "";
}

function Guided(props) {
  const { onSubmit, error } = props;
  const [stage, setStage] = useState(0);
  const [problem, setProblem] = useState("");
  const [direction, setDirection] = useState(1);
  const headingRef = useRef(null);
  const last = stage === STAGES.length - 1;

  useEffect(() => { headingRef.current?.focus({ preventScroll: true }); }, [stage]);

  async function next(event) {
    event.preventDefault();
    const issue = stageProblem(stage, props);
    setProblem(issue);
    if (issue) return;
    if (last) {
      if (await onSubmit()) {
        // The page switches to the full view; bring the forecast into view (it sits below the form on phones)
        setTimeout(() => document.querySelector(".result-column")?.scrollIntoView({ behavior: motion ? "smooth" : "auto", block: "start" }), 60);
      }
      return;
    }
    setDirection(1);
    setStage(stage + 1);
    window.scrollTo({ top: 0, behavior: motion ? "smooth" : "auto" });
  }

  function back() {
    setProblem("");
    setDirection(-1);
    setStage(stage - 1);
  }

  return (
    <form className="card guided" noValidate onSubmit={next}>
      <div className="progress" aria-hidden="true">
        {STAGES.map((s, i) => <span key={s.title} className={i <= stage ? "done" : ""} />)}
      </div>
      <p className="stage-count">Step {stage + 1} of {STAGES.length}</p>
      <div key={stage} className={"stage " + (direction > 0 ? "from-right" : "from-left")}>
        <h2 ref={headingRef} tabIndex={-1}>{STAGES[stage].title}</h2>
        <p className="stage-note">{STAGES[stage].note}</p>
        <StageQuestions stage={stage} props={props} />
      </div>
      <p className="error" role="alert">{problem || error}</p>
      <div className="stage-nav">
        {stage > 0 ? <button className="text-button" type="button" onClick={back}>Back</button> : <span />}
        <button className="cta big" type="submit">{last ? "See my forecast" : "Next"}</button>
      </div>
    </form>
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

function Full(props) {
  const { result, error, onSubmit, user, openProject, onSaved, draft } = props;
  const resultRef = useRef(null);

  async function submit(event) {
    event.preventDefault();
    if (await onSubmit()) resultRef.current?.scrollIntoView({ behavior: motion ? "smooth" : "auto", block: "start" });
  }

  return (
    <div className="layout">
      <form className="card" noValidate onSubmit={submit}>
        {STAGES.map((stage, i) => (
          <div className="part" key={stage.title}>
            <div className="part-head"><span className="n">{i + 1}</span><h3>{stage.title}</h3></div>
            <StageQuestions stage={i} props={props} />
          </div>
        ))}
        <button className="cta big submit" type="submit">Check my dates</button>
        <p className="error" role="alert">{error}</p>
      </form>
      <div className="result-column" ref={resultRef}>
        <section className="card result" aria-live="polite">
          <h3>Your forecast</h3>
          {result ? <ForecastView filing={result.filing} start={result.start} result={result.result} inputs={result.inputs} /> : null}
        </section>
        {result ? <SaveBar user={user} openProject={openProject} draft={draft} onSaved={onSaved} /> : null}
      </div>
    </div>
  );
}

export function Check(props) {
  const { result, openProject, onNewJob } = props;
  const guided = !result && !openProject;
  return (
    <section className="tool page-top">
      <div className="wrap">
        <h1 className="section-title">Check your dates</h1>
        <p className="section-intro">
          {openProject
            ? <>Editing <strong>{openProject.name}</strong>. Press <strong>Save changes</strong> under the forecast to keep what you change. <button className="text-button light" type="button" onClick={onNewJob}>Start a new job</button></>
            : guided
              ? "Four short steps. Each question starts on the most common answer, so change only what's different about your job."
              : <>Change any answer and the forecast updates. <button className="text-button light" type="button" onClick={onNewJob}>Start a new job</button></>}
        </p>
        {guided ? <Guided {...props} /> : <Full {...props} />}
      </div>
    </section>
  );
}

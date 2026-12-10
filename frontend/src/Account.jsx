import { useEffect, useState } from "react";
import { ExtraQuestions, JobQuestions, SizeQuestions } from "./Questions.jsx";

export function Sheet({ title, onClose, children }) {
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

/* Shown once, right after the first sign-in in this browser */
export function Welcome({ user, onClose, onDefaults }) {
  const first = (user?.name || "").split(" ")[0];
  return (
    <Sheet title={first ? `Welcome, ${first}` : "Welcome"} onClose={onClose}>
      <p className="sheet-note">Three things you can do now that you're signed in:</p>
      <ol className="welcome-steps">
        <li><strong>Set your usual answers.</strong> Owner, borough, building code: whatever's normal for your jobs. Every new job starts from them.</li>
        <li><strong>Check a job.</strong> Change only what's different about it, and see when the permit should come through.</li>
        <li><strong>Save it.</strong> Your jobs stay in My projects, and we show you when a forecast changes.</li>
      </ol>
      <div className="sheet-actions">
        <button className="cta big" type="button" onClick={onClose}>Got it</button>
        <button className="text-button" type="button" onClick={onDefaults}>Set my usual answers</button>
      </div>
    </Sheet>
  );
}

/* The answers a new job starts from */
export function DefaultsForm({ model, preferences, onSaved }) {
  const [values, setValues] = useState(preferences);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  useEffect(() => { setValues(preferences); }, [preferences]);

  async function save(event) {
    event.preventDefault();
    setNote("");
    setError("");
    const response = await fetch("/api/preferences", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputs: values }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(body.error || "Couldn't save your usual answers.");
      return;
    }
    onSaved(body.inputs);
    setNote("Saved. New jobs start from these answers.");
  }

  if (!model || !values) return null;
  const change = (name, value) => setValues((current) => ({ ...current, [name]: value }));
  return (
    <form onSubmit={save}>
      <JobQuestions model={model} values={values} onChange={change} />
      <SizeQuestions model={model} values={values} onChange={change} />
      <ExtraQuestions model={model} values={values} onChange={change} />
      <div className="sheet-actions">
        <button className="cta big" type="submit">Save my usual answers</button>
      </div>
      <p className="error" role="alert">{error}</p>
      <p className="sheet-note" role="status">{note}</p>
    </form>
  );
}

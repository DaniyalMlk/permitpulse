import { useEffect, useState } from "react";
import { ExtraQuestions, JobQuestions, SizeQuestions } from "./Questions.jsx";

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

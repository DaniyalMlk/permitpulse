import { useEffect, useState } from "react";
import { apiFetch, readBody } from "./api.js";
import { ExtraQuestions, JobQuestions, SizeQuestions } from "./Questions.jsx";

/* The frame every sign-in step sits in: one card on its own page, no pop-up */
export function AuthCard({ title, children }) {
  return (
    <section className="page-top narrow-page">
      <div className="wrap">
        <div className="card signin-card">
          <h1>{title}</h1>
          {children}
        </div>
      </div>
    </section>
  );
}

/* The answers a new job starts from */
export function DefaultsForm({ model, preferences, onSaved, onExpired }) {
  const [values, setValues] = useState(preferences);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  useEffect(() => { setValues(preferences); }, [preferences]);

  async function save(event) {
    event.preventDefault();
    setNote("");
    setError("");
    const response = await apiFetch("/api/preferences", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputs: values }),
    });
    if (response.status === 401) {
      onExpired();
      return;
    }
    const body = await readBody(response);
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

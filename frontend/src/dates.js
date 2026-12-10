export function isoDate(daysFromToday) {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export const toDate = (iso) => new Date(iso + "T00:00");
export const longDate = (iso) => toDate(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
export const shortDate = (iso) => toDate(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
export const dayCount = (n) => n === 1 ? "1 day" : `${n.toLocaleString("en-US")} days`;

export function initialValues(model) {
  const values = {};
  for (const x of model.inputs) {
    if (x.type === "category") values[x.name] = x.reference;
    else if (x.type === "yes/no") values[x.name] = false;
    else values[x.name] = x.default ?? (x.type === "text" ? "" : 0);
  }
  return values;
}

export async function forecast(filing, start, inputs) {
  try {
    const response = await fetch("/api/forecast", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filing_date: filing, start_date: start, inputs }),
    });
    return [response.ok, await response.json()];
  } catch {
    return [false, { error: "Couldn't reach PermitPulse. Check your connection and try again." }];
  }
}

/* What you typed survives the trip to Google's sign-in page (this browser tab only) */
const DRAFT = "permitpulse-draft";

export function saveDraft(draft) {
  try { sessionStorage.setItem(DRAFT, JSON.stringify(draft)); } catch { /* private mode: nothing kept */ }
}

export function takeDraft() {
  try {
    const raw = sessionStorage.getItem(DRAFT);
    sessionStorage.removeItem(DRAFT);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

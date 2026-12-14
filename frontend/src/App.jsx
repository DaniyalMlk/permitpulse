import { useEffect, useRef, useState } from "react";
import { apiFetch, readBody, setCsrfToken } from "./api.js";
import { Check } from "./Check.jsx";
import { Home } from "./Home.jsx";
import { Projects } from "./Projects.jsx";
import { ResetPassword } from "./ResetPassword.jsx";
import { SignIn } from "./SignIn.jsx";
import { VerifyEmail } from "./VerifyEmail.jsx";
import { forecast, initialValues, isoDate } from "./dates.js";
import { buildReport, downloadReport, reportFile, reportText } from "./report.js";
import { Link, navigate, usePath } from "./router.jsx";

const WELCOMED = "permitpulse-welcomed";

function seenWelcome() {
  try { return localStorage.getItem(WELCOMED) === "1"; } catch { return true; }
}

function markWelcomed() {
  try { localStorage.setItem(WELCOMED, "1"); } catch { /* fine: it just shows again */ }
}

/* The token in an emailed link (reset password, confirm email), from the query or the hash */
function linkToken() {
  const query = new URLSearchParams(window.location.search).get("token");
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, "")).get("token");
  return query || hash || "";
}

const AFTER_SIGN_IN = ["/check", "/projects"];

export function App() {
  const path = usePath();
  const [model, setModel] = useState(null);
  const [user, setUser] = useState(undefined); // undefined while loading, null when logged out
  const [preferences, setPreferences] = useState(null);
  const [filingDate, setFilingDate] = useState(isoDate(0));
  const [startDate, setStartDate] = useState(isoDate(60));
  const [values, setValues] = useState(null);
  const [live, setLive] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [openProject, setOpenProject] = useState(null);
  const [demo, setDemo] = useState(null);
  const [welcome, setWelcome] = useState(false);
  const [focusDefaults, setFocusDefaults] = useState(0);
  const [barButton, setBarButton] = useState(false);
  const [token] = useState(linkToken);
  const latest = useRef(0);
  const timer = useRef(null);

  // On the landing page, the top bar's button shows only once the hero's button has scrolled away
  useEffect(() => {
    setBarButton(false);
    const heroButton = path === "/" && document.querySelector(".hero .actions");
    if (!heroButton) return undefined;
    const watch = new IntersectionObserver(([entry]) => setBarButton(!entry.isIntersecting), { rootMargin: "-80px 0px 0px 0px" });
    watch.observe(heroButton);
    return () => watch.disconnect();
  }, [path]);

  useEffect(() => {
    let cancel = false;
    (async () => {
      const loaded = await (await fetch("/api/model")).json();
      if (cancel) return;
      setModel(loaded);
      const starting = initialValues(loaded);
      let firstValues = starting;
      let signedIn = null;
      try {
        const me = await fetch("/api/me");
        if (me.ok) {
          const account = await me.json();
          setCsrfToken(account.csrf_token);
          signedIn = { id: account.id, name: account.name, email: account.email, created_at: account.created_at };
          const pref = await (await apiFetch("/api/preferences")).json();
          if (pref.inputs) {
            firstValues = { ...starting, ...pref.inputs };
            if (!cancel) setPreferences(firstValues);
          }
        }
      } catch { /* the forecast works without an account */ }
      if (cancel) return;
      setUser(signedIn);
      setValues(firstValues);

      // The landing page's example: kitchen and bath renovation in Brooklyn, plans checked by a city examiner
      const demoInputs = { ...starting, "Job Type": "Alteration", "Filing Review Type": "Standard Plan Examination", "Borough": "Brooklyn", "Estimated Cost": 60000, "log Floor Area": 900, "Job Description": "Interior renovation of apartment, new kitchen and bathroom." };
      const [ok, demoResult] = await forecast(isoDate(0), isoDate(60), demoInputs);
      if (ok && !cancel) setDemo(demoResult);
    })();
    return () => { cancel = true; };
  }, []);

  function inputsFor(nextValues) {
    const inputs = {};
    for (const input of model.inputs) {
      const value = nextValues[input.name];
      inputs[input.name] = input.type === "number" ? (value === "" || value == null ? null : Number(value)) : value;
    }
    return inputs;
  }

  async function update() {
    const mine = ++latest.current;
    const inputs = inputsFor(values);
    const [ok, answer] = await forecast(filingDate, startDate, inputs);
    if (mine !== latest.current) return false;
    setError(ok ? "" : answer.error || "Check the form and try again.");
    if (!ok) return false;
    setResult({ filing: filingDate, start: startDate, result: answer, inputs });
    return true;
  }

  // After the first forecast, every change updates it
  useEffect(() => {
    if (!live || !values || !model) return undefined;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => update(), 250);
    return () => clearTimeout(timer.current);
  }, [values, filingDate, startDate, live, model]);

  async function submit() {
    clearTimeout(timer.current);
    const ok = await update();
    if (ok) setLive(true);
    return ok;
  }

  function newJob() {
    setOpenProject(null);
    setFilingDate(isoDate(0));
    setStartDate(isoDate(60));
    setValues({ ...initialValues(model), ...(preferences || {}) });
    setResult(null);
    setLive(false);
    setError("");
    navigate("/check");
  }

  function openSaved(project) {
    setOpenProject(project);
    setFilingDate(project.filing_date);
    setStartDate(project.start_date);
    setValues({ ...initialValues(model), ...project.inputs });
    setLive(true);
    navigate("/check");
  }

  function forgetAccount() {
    setCsrfToken("");
    setUser(null);
    setPreferences(null);
    setOpenProject(null);
  }

  // The session ended on the server (logged out elsewhere, password changed): ask to log in again
  function expired() {
    forgetAccount();
    navigate("/sign-in");
  }

  async function signOut() {
    await apiFetch("/api/auth/logout", { method: "POST" });
    forgetAccount();
    navigate("/");
  }

  async function signedIn(account) {
    // A confirm-email link's token is used up; keep it out of the address bar and history
    if (window.location.hash) window.history.replaceState({}, "", window.location.pathname + window.location.search);
    setCsrfToken(account.csrf_token);
    if (user && user.id !== account.id) setOpenProject(null);
    setUser({ id: account.id, name: account.name, email: account.email, created_at: account.created_at });
    try {
      const response = await apiFetch("/api/preferences");
      if (response.ok && model) {
        const pref = await readBody(response);
        if (pref.inputs) setPreferences({ ...initialValues(model), ...pref.inputs });
      }
    } catch { /* keep the forecast already on screen */ }
    const next = new URLSearchParams(window.location.search).get("next");
    if (!seenWelcome()) setWelcome(true);
    navigate(AFTER_SIGN_IN.includes(next) ? next : "/projects");
  }

  function closeWelcome() {
    markWelcomed();
    setWelcome(false);
  }

  // The forecast on screen as a PDF, a Word file, or text on the clipboard
  async function download(format) {
    if (!result || !model) return false;
    const report = buildReport({
      filing: result.filing,
      start: result.start,
      inputs: result.inputs,
      result: result.result,
      projectName: openProject?.name || "",
      modelInputs: model.inputs,
      scores: model.scores,
    });
    if (format === "copy") {
      try {
        await navigator.clipboard.writeText(reportText(report));
        return true;
      } catch {
        return false;
      }
    }
    const slug = (openProject?.name || "forecast").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "forecast";
    const file = reportFile(report, format);
    downloadReport(`permitpulse-${slug}.${file.ext}`, file.blob);
    return true;
  }

  const accountPage = ["/sign-in", "/reset-password", "/verify-email"].includes(path);

  return (
    <>
      <header className="topbar">
        <div className="wrap">
          <Link className="brand" to="/">PermitPulse</Link>
          <nav>
            {user ? <Link className={path === "/projects" ? "nav-link here" : "nav-link"} to="/projects">My projects</Link> : null}
            {user === null && !accountPage ? <Link className="nav-link" to="/sign-in">Log in</Link> : null}
            {path === "/" && barButton ? <Link className="cta bar-button" to="/check">Check my dates</Link> : null}
          </nav>
        </div>
      </header>
      <main>
        {path === "/" ? <Home demo={demo} /> : null}
        {path === "/check" ? (
          <Check
            model={model}
            values={values}
            onChange={(name, value) => setValues((current) => ({ ...current, [name]: value }))}
            filingDate={filingDate}
            startDate={startDate}
            onFilingDate={setFilingDate}
            onStartDate={setStartDate}
            result={result}
            error={error}
            onSubmit={submit}
            user={user}
            openProject={openProject}
            onSaved={setOpenProject}
            onExpired={expired}
            onDownload={download}
            onNewJob={newJob}
            draft={() => ({ filing_date: filingDate, start_date: startDate, inputs: inputsFor(values) })}
          />
        ) : null}
        {path === "/sign-in" ? <SignIn user={user} onSignedIn={signedIn} /> : null}
        {path === "/reset-password" ? (
          <ResetPassword token={token} onLogin={() => navigate("/sign-in")} onSessionCleared={forgetAccount} />
        ) : null}
        {path === "/verify-email" ? (
          <VerifyEmail token={token} onLogin={() => navigate("/sign-in")} onSuccess={signedIn} />
        ) : null}
        {path === "/projects" ? (
          <Projects
            model={model}
            user={user}
            preferences={preferences}
            onPreferences={setPreferences}
            onOpen={openSaved}
            onNewJob={newJob}
            onSignOut={signOut}
            onUser={(next) => setUser((current) => ({ ...current, ...next }))}
            onExpired={expired}
            focusDefaults={focusDefaults}
            welcome={welcome}
            onCloseWelcome={closeWelcome}
            onDefaults={() => { closeWelcome(); setFocusDefaults((n) => n + 1); }}
          />
        ) : null}
      </main>
      <footer>
        <div className="wrap">
          <p>PermitPulse is a student project for TECH-UB 24 at NYU, Fall 2026, by Daniyal Malik, Walter Kusuma, Allan You, Justin Sun and Jiayi Xu. It is not affiliated with the NYC Department of Buildings.</p>
          <div className="links"><a href="https://github.com/DaniyalMlk/permitpulse">App code</a><a href="https://github.com/DaniyalMlk/permitpulse-model">Model code</a></div>
        </div>
      </footer>
    </>
  );
}

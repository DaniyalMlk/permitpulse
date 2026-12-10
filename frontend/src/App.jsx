import { useEffect, useRef, useState } from "react";
import { Welcome } from "./Account.jsx";
import { Check } from "./Check.jsx";
import { Home } from "./Home.jsx";
import { Projects } from "./Projects.jsx";
import { SignIn } from "./SignIn.jsx";
import { motion } from "./copy.js";
import { forecast, initialValues, isoDate, takeDraft } from "./dates.js";
import { Link, navigate, usePath } from "./router.jsx";

const WELCOMED = "permitpulse-welcomed";

function seenWelcome() {
  try { return localStorage.getItem(WELCOMED) === "1"; } catch { return true; }
}

function markWelcomed() {
  try { localStorage.setItem(WELCOMED, "1"); } catch { /* fine: it just shows again */ }
}

export function App() {
  const path = usePath();
  const [model, setModel] = useState(null);
  const [user, setUser] = useState(undefined); // undefined while loading, null when signed out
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
  const latest = useRef(0);
  const timer = useRef(null);

  // On the landing page, the top bar's button shows only once the hero's button has scrolled away
  useEffect(() => {
    setBarButton(false);
    const heroButton = path === "/" && document.querySelector(".hero .actions");
    if (!heroButton) return undefined;
    const watch = new IntersectionObserver(([entry]) => setBarButton(!entry.isIntersecting), { rootMargin: "-64px 0px 0px 0px" });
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
          signedIn = await me.json();
          const pref = await (await fetch("/api/preferences")).json();
          if (pref.inputs) {
            firstValues = { ...starting, ...pref.inputs };
            if (!cancel) setPreferences(firstValues);
          }
        }
      } catch { /* the forecast works without an account */ }
      if (cancel) return;
      setUser(signedIn);

      // Back from Google's sign-in page: put back what was typed, and show the forecast again
      const draft = takeDraft();
      if (draft) {
        const restored = { ...firstValues };
        for (const [name, value] of Object.entries(draft.inputs || {})) restored[name] = value ?? "";
        firstValues = restored;
        if (draft.filing_date) setFilingDate(draft.filing_date);
        if (draft.start_date) setStartDate(draft.start_date);
        setLive(true);
      }
      setValues(firstValues);

      const params = new URLSearchParams(window.location.search);
      if (params.get("signed_in") && signedIn) {
        if (!seenWelcome()) setWelcome(true);
        window.history.replaceState({}, "", window.location.pathname);
      }

      const demoInputs = { ...starting, "Filing Review Type": "Standard Plan Examination", "Job Type": "New Building", "Estimated Cost": 2500000, "log Floor Area": 12000 };
      const filing = isoDate(0);
      const start = isoDate(60);
      const [ok, demoResult] = await forecast(filing, start, demoInputs);
      if (ok && !cancel) setTimeout(() => setDemo({ filing, start, result: demoResult, inputs: demoInputs }), motion ? 700 : 0);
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

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setPreferences(null);
    setOpenProject(null);
    navigate("/");
  }

  function closeWelcome() {
    markWelcomed();
    setWelcome(false);
  }

  return (
    <>
      <header className="topbar">
        <div className="wrap">
          <Link className="brand" to="/">PermitPulse</Link>
          <nav>
            {user ? <Link className={path === "/projects" ? "nav-link here" : "nav-link"} to="/projects">My projects</Link> : null}
            {user === null && path !== "/sign-in" ? <Link className="nav-link" to="/sign-in">Sign in</Link> : null}
            {path === "/" ? <Link className={barButton ? "cta bar-button in" : "cta bar-button"} to="/check">Check my dates</Link> : null}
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
            onNewJob={newJob}
            draft={() => ({ filing_date: filingDate, start_date: startDate, inputs: inputsFor(values) })}
          />
        ) : null}
        {path === "/sign-in" ? <SignIn user={user} /> : null}
        {path === "/projects" ? (
          <Projects
            model={model}
            user={user}
            preferences={preferences}
            onPreferences={setPreferences}
            onOpen={openSaved}
            onNewJob={newJob}
            onSignOut={signOut}
            focusDefaults={focusDefaults}
          />
        ) : null}
      </main>
      {welcome ? (
        <Welcome
          user={user}
          onClose={closeWelcome}
          onDefaults={() => { closeWelcome(); setFocusDefaults((n) => n + 1); navigate("/projects"); }}
        />
      ) : null}
      <footer>
        <div className="wrap">
          <p>PermitPulse is a student project for TECH-UB 24 at NYU, Fall 2026, by Daniyal Malik, Walter Kusuma, Allan You, Justin Sun and Jiayi Xu. It is not affiliated with the NYC Department of Buildings.</p>
          <div className="links"><a href="https://github.com/DaniyalMlk/permitpulse">App code</a><a href="https://github.com/DaniyalMlk/permitpulse-model">Model code</a></div>
        </div>
      </footer>
    </>
  );
}

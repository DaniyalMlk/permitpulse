import { useEffect, useRef, useState } from "react";
import { apiFetch, readBody, setCsrfToken } from "./api.js";
import { AccountMenu, PreferencesPanel, ProjectsPanel, UserButton } from "./Account.jsx";
import { ForecastView } from "./ForecastView.jsx";
import { ForgotPassword } from "./ForgotPassword.jsx";
import { Login } from "./Login.jsx";
import { Profile } from "./Profile.jsx";
import { ExtraQuestions, JobQuestions, SizeQuestions } from "./Questions.jsx";
import { ResetPassword } from "./ResetPassword.jsx";
import { Signup } from "./Signup.jsx";
import { VerifyEmail } from "./VerifyEmail.jsx";
import { motion } from "./copy.js";
import { forecast, initialValues, isoDate } from "./dates.js";
import { scoreCopy } from "./modelStats.js";
import { buildReport, downloadReport, reportFile, reportText } from "./report.js";

function linkToken(route) {
  const path = window.location.pathname.replace(/\/$/, "") || "/";
  if (path !== route) return null;
  const query = new URLSearchParams(window.location.search).get("token");
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, "")).get("token");
  return query || hash || "";
}

export function App() {
  const [model, setModel] = useState(null);
  const [filingDate, setFilingDate] = useState(isoDate(0));
  const [startDate, setStartDate] = useState(isoDate(60));
  const [values, setValues] = useState(null);
  const [live, setLive] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [demo, setDemo] = useState(null);
  const [rows, setRows] = useState([]);
  const [sampleNote, setSampleNote] = useState("");
  const [user, setUser] = useState(null);
  const [preferences, setPreferences] = useState(null);
  const [panel, setPanel] = useState(null);
  const [projects, setProjects] = useState([]);
  const [openProject, setOpenProject] = useState(null);
  const [projectName, setProjectName] = useState("");
  const [gearValues, setGearValues] = useState(null);
  const [accountError, setAccountError] = useState("");
  const [accountNote, setAccountNote] = useState("");
  const [authIntent, setAuthIntent] = useState(null);
  const [resetToken, setResetToken] = useState(() => linkToken("/reset-password"));
  const [verifyToken, setVerifyToken] = useState(() => linkToken("/verify-email"));
  const [sharing, setSharing] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shareNote, setShareNote] = useState("");
  const shareRef = useRef(null);
  const resultRef = useRef(null);
  const latest = useRef(0);
  const timer = useRef(null);
  const copyTimer = useRef(null);

  useEffect(() => {
    if (!shareOpen) return undefined;
    function onPointer(event) {
      if (!shareRef.current?.contains(event.target)) setShareOpen(false);
    }
    function onKey(event) {
      if (event.key === "Escape") setShareOpen(false);
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [shareOpen]);

  useEffect(() => {
    let cancel = false;
    (async () => {
      const loaded = await (await fetch("/api/model")).json();
      if (cancel) return;
      setModel(loaded);
      const starting = initialValues(loaded);
      setValues(starting);
      setGearValues(starting);
      try {
        const me = await fetch("/api/me");
        if (me.ok && !cancel) {
          const account = await me.json();
          if (cancel) return;
          setCsrfToken(account.csrf_token);
          setUser({ id: account.id, name: account.name, email: account.email, created_at: account.created_at });
          const pref = await (await apiFetch("/api/preferences")).json();
          if (!cancel && pref.inputs) {
            const withDefaults = { ...starting, ...pref.inputs };
            setPreferences(withDefaults);
            setValues(withDefaults);
            setGearValues(withDefaults);
          }
        }
      } catch { /* the forecast still works without an account */ }
      const demoInputs = initialValues(loaded);
      demoInputs["Filing Review Type"] = "Standard Plan Examination";
      demoInputs["Job Type"] = "New Building";
      demoInputs["Estimated Cost"] = 2500000;
      demoInputs["log Floor Area"] = 12000;
      const filing = isoDate(0);
      const start = isoDate(60);
      const [ok, forecastResult] = await forecast(filing, start, demoInputs);
      if (ok && !cancel) setTimeout(() => setDemo({ filing, start, result: forecastResult, inputs: demoInputs }), motion ? 700 : 0);
      try {
        const sample = await (await fetch("/api/sample")).json();
        if (!cancel) {
          setRows(sample);
          if (!sample.length) setSampleNote("No database connected.");
        }
      } catch {
        if (!cancel) setSampleNote("No database connected.");
      }
    })();
    return () => { cancel = true; };
  }, []);

  function change(name, value) {
    setValues((current) => ({ ...current, [name]: value }));
  }

  function inputsFor(nextValues) {
    const inputs = {};
    for (const input of model.inputs) {
      const value = nextValues[input.name];
      inputs[input.name] = input.type === "number" ? (value === "" || value == null ? null : Number(value)) : value;
    }
    return inputs;
  }

  async function update(nextValues = values, filing = filingDate, start = startDate) {
    const mine = ++latest.current;
    const inputs = inputsFor(nextValues);
    const [ok, forecastResult] = await forecast(filing, start, inputs);
    if (mine !== latest.current) return false;
    setError(ok ? "" : forecastResult.error || "Check the form and try again.");
    if (!ok) return false;
    setResult({ filing, start, result: forecastResult, inputs });
    return true;
  }

  useEffect(() => {
    if (!live || !values) return undefined;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => update(), 250);
    return () => clearTimeout(timer.current);
  }, [values, filingDate, startDate, live]);

  function closePanel() {
    setPanel(null);
    setAuthIntent(null);
  }

  function openAccount() {
    setAuthIntent(null);
    setPanel("account");
  }

  function openPreferences() {
    setPanel("preferences");
    if (preferences) setGearValues({ ...preferences });
  }

  function sessionExpired() {
    setCsrfToken("");
    setUser(null);
    setPreferences(null);
    setProjects([]);
    setOpenProject(null);
    setProjectName("");
    setAuthIntent(null);
    setPanel("account");
  }

  async function openProjects() {
    setAccountError("");
    setAccountNote("");
    if (!user) {
      setAuthIntent("projects");
      setPanel("account");
      return;
    }
    setPanel("projects");
    const response = await apiFetch("/api/projects");
    if (response.status === 401) {
      sessionExpired();
      return;
    }
    if (response.ok) setProjects(await response.json());
  }

  async function signOut() {
    await apiFetch("/api/auth/logout", { method: "POST" });
    setCsrfToken("");
    setUser(null);
    setPreferences(null);
    setProjects([]);
    setOpenProject(null);
    setProjectName("");
    setAccountError("");
    setAccountNote("");
    if (model) setGearValues(initialValues(model));
    setPanel(null);
    setAuthIntent(null);
  }

  async function afterAuth(account) {
    const nextUser = {
      id: account.id,
      name: account.name,
      email: account.email,
      created_at: account.created_at,
    };
    setCsrfToken(account.csrf_token);
    if (!user || user.id !== nextUser.id) {
      setOpenProject(null);
      setProjectName("");
      setProjects([]);
    }
    setUser(nextUser);
    try {
      const prefResponse = await apiFetch("/api/preferences");
      if (prefResponse.ok && model) {
        const pref = await prefResponse.json();
        if (pref.inputs) setPreferences({ ...initialValues(model), ...pref.inputs });
      }
    } catch { /* keep the forecast already on screen */ }
    if (authIntent === "projects") {
      setAuthIntent(null);
      setAccountError("");
      setAccountNote("");
      setPanel("projects");
      const list = await apiFetch("/api/projects");
      if (list.ok) setProjects(await list.json());
    } else {
      setAuthIntent(null);
      setPanel(null);
    }
  }

  function clearResetSession() {
    setCsrfToken("");
    setUser(null);
    setPreferences(null);
    setProjects([]);
    setOpenProject(null);
    setProjectName("");
  }

  function startNewProject() {
    setOpenProject(null);
    setProjectName("");
    setFilingDate(isoDate(0));
    setStartDate(isoDate(60));
    if (preferences) setValues({ ...preferences });
    setAccountError("");
    setAccountNote("Started a new project from your defaults.");
  }

  function loadProject(project) {
    setOpenProject(project);
    setProjectName(project.name);
    setFilingDate(project.filing_date);
    setStartDate(project.start_date);
    setValues({ ...initialValues(model), ...project.inputs });
    setAccountError("");
    setAccountNote("");
  }

  async function saveProject(creating) {
    setAccountError("");
    setAccountNote("");
    const response = await apiFetch(creating ? "/api/projects" : `/api/projects/${openProject.id}`, {
      method: creating ? "POST" : "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: projectName,
        filing_date: filingDate,
        start_date: startDate,
        inputs: inputsFor(values),
      }),
    });
    const body = await readBody(response);
    if (response.status === 401) {
      sessionExpired();
      return;
    }
    if (!response.ok) {
      setAccountError(body.error || "Couldn't save that project.");
      return;
    }
    setOpenProject(body);
    setProjectName(body.name);
    const list = await apiFetch("/api/projects");
    if (list.ok) setProjects(await list.json());
    setAccountNote(creating ? "Saved as a new project." : "Updated this project.");
  }

  async function deleteProject(project) {
    setAccountError("");
    const response = await apiFetch(`/api/projects/${project.id}`, { method: "DELETE" });
    if (response.status === 401) {
      sessionExpired();
      return;
    }
    if (!response.ok) {
      const body = await readBody(response);
      setAccountError(body.error || "Couldn't delete that project.");
      return;
    }
    if (openProject && openProject.id === project.id) {
      setOpenProject(null);
      setProjectName("");
    }
    const list = await apiFetch("/api/projects");
    if (list.ok) setProjects(await list.json());
  }

  async function shareReport(format) {
    if (!model || !values || sharing) return;
    setSharing(true);
    setError("");
    const inputs = inputsFor(values);
    const [ok, forecastResult] = await forecast(filingDate, startDate, inputs);
    setSharing(false);
    if (!ok) {
      setShareOpen(false);
      setError(forecastResult.error || "Check the form and try again.");
      return;
    }
    setResult({ filing: filingDate, start: startDate, result: forecastResult, inputs });
    setLive(true);
    const report = buildReport({
      filing: filingDate,
      start: startDate,
      inputs,
      result: forecastResult,
      projectName: openProject ? projectName : "",
      modelInputs: model.inputs,
      scores: model.scores,
    });
    if (format === "copy") {
      try {
        await navigator.clipboard.writeText(reportText(report));
        setCopied(true);
        clearTimeout(copyTimer.current);
        copyTimer.current = setTimeout(() => setCopied(false), 1600);
      } catch {
        setShareNote("Couldn't copy. Use Download text instead.");
      }
      return;
    }
    setShareOpen(false);
    const slug = (openProject && projectName ? projectName : "forecast").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "forecast";
    const file = reportFile(report, format);
    downloadReport(`permitpulse-${slug}.${file.ext}`, file.blob);
  }

  async function onSubmit(event) {
    event.preventDefault();
    clearTimeout(timer.current);
    if (await update()) {
      setLive(true);
      resultRef.current?.scrollIntoView({ behavior: motion ? "smooth" : "auto", block: "start" });
    }
  }

  const scored = scoreCopy(model?.scores);

  return (
    <>
      <header className="topbar">
        <div className="wrap">
          <a className="brand" href="#top">PermitPulse</a>
          <nav>
            <a href="#how">How it works</a>
            <a href="#data">The data</a>
            <div className="share" ref={shareRef}>
              <button type="button" className="account-button" aria-label="Share this forecast" aria-haspopup="menu" aria-expanded={shareOpen} disabled={sharing} onClick={() => { setShareNote(""); setShareOpen((open) => !open); }}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" d="M12 13V4m0 0L8 8m4-4l4 4M6 10v7a1 1 0 001 1h10a1 1 0 001-1v-7" />
                </svg>
              </button>
              {shareOpen ? (
                <div className="share-menu" role="menu" aria-label="Share this forecast">
                  <p>Share this forecast</p>
                  <button type="button" role="menuitem" disabled={sharing} onClick={() => shareReport("pdf")}>Download PDF</button>
                  <button type="button" role="menuitem" disabled={sharing} onClick={() => shareReport("docx")}>Download Word</button>
                  <button type="button" role="menuitem" disabled={sharing} onClick={() => shareReport("txt")}>Download text</button>
                  <button type="button" role="menuitem" disabled={sharing} onClick={() => shareReport("copy")}>{copied ? "Copied" : "Copy text"}</button>
                  {shareNote ? <p className="share-note">{shareNote}</p> : null}
                </div>
              ) : null}
            </div>
            <UserButton onClick={openAccount} name={user?.name} />
            <a className="cta" href="#tool">Check my dates</a>
          </nav>
        </div>
      </header>
      <main id="top">
        <section className="hero">
          <div className="wrap">
            <div>
              <h1><span>Will your permit</span><span>be ready when</span><span>work starts?</span></h1>
              <p className="lead">PermitPulse estimates calendar days from a NYC DOB job filing to its first permit date. Compare that estimate with the day you want work to start. A first permit does not mean every approval required before construction can begin.</p>
              <div className="actions">
                <a className="cta big" href="#tool">Check my dates</a>
                <a className="link" href="#how">How it works</a>
              </div>
            </div>
            <div className="posted" aria-live="polite">
              <span className="sticker">Example</span>
              <p className="about">Illustrative example. A $2.5 million new building, plans checked by a city examiner, filed today, with work planned 60 days out. The numbers are this model's estimate for that sample job, not your filing.</p>
              {demo ? <ForecastView demo filing={demo.filing} start={demo.start} result={demo.result} /> : (
                <div className="fc" id="demo_fc">
                  <p className="kicker">Estimated calendar days to first permit</p>
                  <p className="days">0<small>days</small></p>
                  <p className="approval">&nbsp;</p>
                  <div className="timeline"><div className="track" /><div className="fill" /><div className="gap" /><div className="pin" /></div>
                  <p className="filed">&nbsp;</p>
                  <ul className="key">
                    <li><i className="sw-fill" />Waiting for the first permit</li>
                    <li><i className="sw-pin" />Planned start<b /></li>
                    <li><i className="sw-gap" />Estimated difference<b /></li>
                  </ul>
                  <div className="decision" />
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="how" id="how">
          <div className="wrap">
            <h2 className="section-title">How it works</h2>
            <ol className="steps">
              <li><strong>Answer a few questions</strong>What the job is, who checks the plans, where it is and how big. The most common answers are already picked.</li>
              <li><strong>We estimate the wait</strong>{scored ? `The model was trained on ${scored.total} NYC Department of Buildings job filings from 2019 to 2026. It estimates calendar days to the first permit date.` : "The model was trained on 533,354 NYC DOB job filings from 2019 to 2026. It estimates calendar days to the first permit date."}</li>
              <li><strong>Compare the dates</strong>The result shows the median estimate, a 10th-to-90th-percentile range, and how that compares with your planned start. It does not tell you to book a crew.</li>
            </ol>
          </div>
        </section>

        <section className="tool" id="tool">
          <div className="wrap">
            <h2 className="section-title">Check your dates</h2>
            <p className="section-intro">It takes about a minute. Each question starts on the most common answer, so change only what's different about your job.</p>
            {new URLSearchParams(window.location.search).get("auth") === "failed" ? <p className="section-intro">Sign-in didn't finish. Try again.</p> : null}
            <div className="layout">
              <form className="card" id="form" noValidate onSubmit={onSubmit}>
                <div className="part">
                  <div className="part-head"><span className="n">1</span><h3>Dates</h3></div>
                  <div className="two">
                    <div className="q">
                      <label className="q-label" htmlFor="filing_date">When do you file with the Department of Buildings?</label>
                      <input className="control" type="date" id="filing_date" required value={filingDate} onChange={(event) => setFilingDate(event.target.value)} />
                    </div>
                    <div className="q">
                      <label className="q-label" htmlFor="start_date">When do you want work to start?</label>
                      <input className="control" type="date" id="start_date" required value={startDate} onChange={(event) => setStartDate(event.target.value)} />
                    </div>
                  </div>
                  <p className="q-hint">Already filed? Use the day you filed.</p>
                </div>
                <div className="part">
                  <div className="part-head"><span className="n">2</span><h3>The job</h3></div>
                  <div id="job">{model && values ? <JobQuestions model={model} values={values} onChange={change} /> : null}</div>
                </div>
                <div className="part">
                  <div className="part-head"><span className="n">3</span><h3>Size</h3></div>
                  <div id="size">{model && values ? <SizeQuestions model={model} values={values} onChange={change} /> : null}</div>
                </div>
                <div className="part">
                  <div className="part-head"><span className="n">4</span><h3>Anything else?</h3></div>
                  <div id="extras">{model && values ? <ExtraQuestions model={model} values={values} onChange={change} /> : null}</div>
                </div>
                <div className="form-actions">
                  <button className="cta big submit" type="submit">Check my dates</button>
                  <button className="cta big save-projects" type="button" onClick={openProjects}>Save my projects</button>
                </div>
                <p id="error" className="error" role="alert">{error}</p>
              </form>

              <section className="card result" aria-live="polite" ref={resultRef}>
                <h3>Your forecast</h3>
                {result ? (
                  <ForecastView filing={result.filing} start={result.start} result={result.result} />
                ) : (
                  <div className="empty" id="waiting">
                    <p className="days">?<small>days</small></p>
                    <span className="track" />
                    <p>Answer the questions, then press <strong>Check my dates</strong>. Your forecast shows up here.</p>
                  </div>
                )}
              </section>
            </div>
          </div>
        </section>

        <section className="data" id="data">
          <div className="wrap">
            <div className="panel">
              <div>
                <h2 className="section-title">The data behind it</h2>
                <p>{scored ? scored.intro : "Every forecast comes from 533,354 NYC Department of Buildings job filings from 2019 to 2026. The model learned from 70% of them. We kept the other 30% aside to test it."}</p>
                <div className="compare">
                  {(scored ? scored.bars : [
                    { label: "Our forecast", miss: "off by 81 days", width: "67.1%", ours: true },
                    { label: "Our first model (v1)", miss: "off by 97 days", width: "80.9%", ours: false },
                    { label: "Guessing 103 days for every job", miss: "off by 120 days", width: "100%", ours: false },
                  ]).map((bar) => (
                    <div key={bar.label}>
                      <div className="label">{bar.label}<b>{bar.miss}</b></div>
                      <div className="meter"><i className={bar.ours ? "ours" : "plain"} style={{ width: bar.width }} /></div>
                    </div>
                  ))}
                </div>
                {scored ? <ul className="score-list">{scored.lines.map((line) => <li key={line}>{line}</li>)}</ul> : null}
                <p>These figures are from the filings held out from training. Shorter is better on the average miss. They are not a guarantee for a new filing.</p>
              </div>
              <div className="sample">
                <table>
                  <caption>A few filings from our database</caption>
                  <thead><tr><th>Job filing</th><th>Job type</th><th className="num">Calendar days to first permit</th></tr></thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.job_filing_number}>
                        <td>{row.job_filing_number}</td>
                        <td>{row.job_type}</td>
                        <td className="num">{row.days_to_permit}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p id="sample_note">{sampleNote}</p>
              </div>
            </div>
          </div>
        </section>
      </main>
      {resetToken === null && verifyToken === null && panel === "account" ? (
        <AccountMenu
          user={user}
          onClose={closePanel}
          onLogin={() => setPanel("login")}
          onSignup={() => setPanel("signup")}
          onProfile={() => setPanel("profile")}
          onProjects={openProjects}
          onPreferences={openPreferences}
          onSignOut={signOut}
        />
      ) : null}
      {resetToken === null && verifyToken === null && panel === "login" ? (
        <Login
          onClose={closePanel}
          onSignup={() => setPanel("signup")}
          onForgot={() => setPanel("forgot")}
          onSuccess={afterAuth}
        />
      ) : null}
      {resetToken === null && verifyToken === null && panel === "signup" ? (
        <Signup
          onClose={closePanel}
          onLogin={() => setPanel("login")}
        />
      ) : null}
      {resetToken === null && verifyToken === null && panel === "forgot" ? (
        <ForgotPassword
          onClose={closePanel}
          onLogin={() => setPanel("login")}
        />
      ) : null}
      {resetToken === null && verifyToken === null && panel === "profile" ? (
        <Profile
          user={user}
          onClose={closePanel}
          onUser={(next) => setUser((current) => ({ ...current, ...next }))}
          onProjects={openProjects}
          onPreferences={openPreferences}
          onSignOut={signOut}
          onUnauthorized={sessionExpired}
        />
      ) : null}
      {resetToken === null && verifyToken === null && panel === "preferences" ? (
        <PreferencesPanel
          model={model}
          user={user}
          values={gearValues}
          onChange={(name, value) => setGearValues((current) => ({ ...(current || {}), [name]: value }))}
          onClose={closePanel}
          onSignOut={signOut}
          onSaved={(inputs) => { setPreferences(inputs); setGearValues(inputs); }}
          onLogin={() => setPanel("login")}
          onSignup={() => setPanel("signup")}
          onUnauthorized={sessionExpired}
        />
      ) : null}
      {resetToken === null && verifyToken === null && panel === "projects" ? (
        <ProjectsPanel
          user={user}
          projects={projects}
          openProject={openProject}
          name={projectName}
          onName={setProjectName}
          onLoad={loadProject}
          onNew={startNewProject}
          onUpdate={() => saveProject(false)}
          onCreate={() => saveProject(true)}
          onDelete={deleteProject}
          onClose={closePanel}
          onSignOut={signOut}
          onLogin={() => setPanel("login")}
          onSignup={() => setPanel("signup")}
          error={accountError}
          note={accountNote}
        />
      ) : null}
      {resetToken !== null ? (
        <ResetPassword
          token={resetToken}
          onClose={() => { window.history.replaceState({}, "", "/"); setResetToken(null); }}
          onLogin={() => { window.history.replaceState({}, "", "/"); setResetToken(null); setPanel("login"); }}
          onSessionCleared={clearResetSession}
        />
      ) : null}
      {verifyToken !== null ? (
        <VerifyEmail
          token={verifyToken}
          onClose={() => { window.history.replaceState({}, "", "/"); setVerifyToken(null); }}
          onSuccess={(account) => {
            window.history.replaceState({}, "", "/");
            setVerifyToken(null);
            afterAuth(account);
          }}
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

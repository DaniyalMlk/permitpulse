import { useEffect, useRef, useState } from "react";
import { ForecastView } from "./ForecastView.jsx";
import { ExtraQuestions, JobQuestions, SizeQuestions } from "./Questions.jsx";
import { motion } from "./copy.js";
import { forecast, initialValues, isoDate } from "./dates.js";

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
  const resultRef = useRef(null);
  const latest = useRef(0);
  const timer = useRef(null);

  useEffect(() => {
    let cancel = false;
    (async () => {
      const loaded = await (await fetch("/api/model")).json();
      if (cancel) return;
      setModel(loaded);
      setValues(initialValues(loaded));
      const demoInputs = initialValues(loaded);
      demoInputs["Filing Review Type"] = "Standard Plan Examination";
      demoInputs["Job Type"] = "New Building";
      const filing = isoDate(0);
      const start = isoDate(60);
      const [ok, forecastResult] = await forecast(filing, start, demoInputs);
      if (ok && !cancel) setTimeout(() => setDemo({ filing, start, result: forecastResult }), motion ? 700 : 0);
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
    const [ok, forecastResult] = await forecast(filing, start, inputsFor(nextValues));
    if (mine !== latest.current) return false;
    setError(ok ? "" : forecastResult.error || "Check the form and try again.");
    if (!ok) return false;
    setResult({ filing, start, result: forecastResult });
    return true;
  }

  useEffect(() => {
    if (!live || !values) return undefined;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => update(), 250);
    return () => clearTimeout(timer.current);
  }, [values, filingDate, startDate, live]);

  async function onSubmit(event) {
    event.preventDefault();
    clearTimeout(timer.current);
    if (await update()) {
      setLive(true);
      resultRef.current?.scrollIntoView({ behavior: motion ? "smooth" : "auto", block: "start" });
    }
  }

  return (
    <>
      <header className="topbar">
        <div className="wrap">
          <a className="brand" href="#top">PermitPulse</a>
          <nav>
            <a href="#how">How it works</a>
            <a href="#data">The data</a>
            <a className="cta" href="#tool">Check my dates</a>
          </nav>
        </div>
      </header>
      <main id="top">
        <section className="hero">
          <div className="wrap">
            <div>
              <h1><span>Will your permit</span><span>be ready when</span><span>work starts?</span></h1>
              <p className="lead">In New York City, work can't begin until the Department of Buildings approves your permit. Book a crew too early and you pay them to wait. Answer a few questions and we'll estimate when your permit will be approved.</p>
              <div className="actions">
                <a className="cta big" href="#tool">Check my dates</a>
                <a className="link" href="#how">How it works</a>
              </div>
            </div>
            <div className="posted" aria-live="polite">
              <span className="sticker">Example</span>
              <p className="about">A new building, plans checked by a city examiner, filed today. Work is planned 60 days from now.</p>
              {demo ? <ForecastView demo filing={demo.filing} start={demo.start} result={demo.result} /> : (
                <div className="fc" id="demo_fc">
                  <p className="kicker">Permit likely approved in</p>
                  <p className="days">0<small>days</small></p>
                  <p className="approval">&nbsp;</p>
                  <div className="timeline"><div className="track" /><div className="fill" /><div className="gap" /><div className="pin" /></div>
                  <p className="filed">&nbsp;</p>
                  <ul className="key">
                    <li><i className="sw-fill" />Waiting for the permit</li>
                    <li><i className="sw-pin" />Day work starts<b /></li>
                    <li><i className="sw-gap" />A booked crew would sit idle<b /></li>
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
              <li><strong>Answer a few questions</strong>What kind of job it is, who checks the plans, and how big it is. The most common answers are already picked.</li>
              <li><strong>We estimate the wait</strong>Our model learned from 533,354 real NYC permit filings from 2019 to 2026.</li>
              <li><strong>Book or wait</strong>If the permit should be ready by your start day, book the crew. If not, we tell you when to start instead.</li>
            </ol>
          </div>
        </section>

        <section className="tool" id="tool">
          <div className="wrap">
            <h2 className="section-title">Check your dates</h2>
            <p className="section-intro">It takes about a minute. Each question starts on the most common answer, so change only what's different about your job.</p>
            <div className="layout">
              <form className="card" id="form" noValidate onSubmit={onSubmit}>
                <div className="part">
                  <div className="part-head"><span className="n">1</span><h3>Dates</h3></div>
                  <div className="two">
                    <div className="q">
                      <label className="q-label" htmlFor="filing_date">When do you file with DOB?</label>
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
                <button className="cta big submit" type="submit">Check my dates</button>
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
                <p>Every forecast comes from <strong>533,354 NYC Department of Buildings job filings</strong> from 2019 to 2026. The model learned from 70% of them. We kept the other 30% aside to test it.</p>
                <div className="compare">
                  <div>
                    <div className="label">Our forecast<b>off by 97 days</b></div>
                    <div className="meter"><i className="ours" style={{ width: "80.9%" }} /></div>
                  </div>
                  <div>
                    <div className="label">Guessing 103 days for every job<b>off by 120 days</b></div>
                    <div className="meter"><i className="plain" style={{ width: "100%" }} /></div>
                  </div>
                </div>
                <p>Average miss on the 160,006 test filings. Shorter is better.</p>
              </div>
              <div className="sample">
                <table>
                  <caption>A few filings from our database</caption>
                  <thead><tr><th>Job filing</th><th>Job type</th><th className="num">Days to permit</th></tr></thead>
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
      <footer>
        <div className="wrap">
          <p>PermitPulse is a student project for TECH-UB 24 at NYU, Fall 2026, by Daniyal Malik, Walter Kusuma, Allan You, Justin Sun and Jiayi Xu. It is not affiliated with the NYC Department of Buildings.</p>
          <div className="links"><a href="https://github.com/DaniyalMlk/permitpulse">App code</a><a href="https://github.com/DaniyalMlk/permitpulse-model">Model code</a></div>
        </div>
      </footer>
    </>
  );
}

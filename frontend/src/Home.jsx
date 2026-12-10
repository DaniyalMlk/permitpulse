import { ForecastView } from "./ForecastView.jsx";
import { Link } from "./router.jsx";

function ExampleCard({ demo }) {
  return (
    <div className="posted" aria-live="polite">
      <span className="sticker">Example</span>
      <p className="about">A $2.5 million new building, plans checked by a city examiner, filed today. Work is planned 60 days from now.</p>
      {demo ? <ForecastView demo filing={demo.filing} start={demo.start} result={demo.result} inputs={demo.inputs} /> : (
        <div className="fc">
          <p className="kicker">Permit likely approved in</p>
          <p className="days">0<small>days</small></p>
          <p className="approval">&nbsp;</p>
          <div className="timeline"><div className="track" /></div>
        </div>
      )}
    </div>
  );
}

export function Home({ demo, rows, sampleNote, user }) {
  return (
    <>
      <section className="hero">
        <div className="wrap">
          <div>
            <h1><span>Will your permit</span><span>be ready when</span><span>work starts?</span></h1>
            <p className="lead">In New York City, work can't begin until the Department of Buildings approves your permit. Book a crew too early and you pay them to wait. Answer a few questions and we'll estimate when your permit will be approved.</p>
            <div className="actions">
              <Link className="cta big" to="/check">Check my dates</Link>
              <a className="link" href="#how">How it works</a>
            </div>
            <p className="hero-note">Free, and no account needed. {user ? <Link to="/projects">Go to my projects</Link> : <>Sign in only to <Link to="/sign-in">save your jobs</Link>.</>}</p>
          </div>
          <ExampleCard demo={demo} />
        </div>
      </section>

      <section className="how" id="how">
        <div className="wrap">
          <h2 className="section-title">How it works</h2>
          <ol className="steps">
            <li><strong>Answer a few questions</strong>What the job is, who checks the plans, where it is and how big. The most common answers are already picked.</li>
            <li><strong>We estimate the wait</strong>Our model learned from 533,354 real NYC permit filings from 2019 to 2026, including how each job was described.</li>
            <li><strong>Book or wait</strong>If the permit should be ready by your start day, book the crew. If not, we tell you when to start. Save the job and we show you when the forecast changes.</li>
          </ol>
          <Link className="cta big how-cta" to="/check">Check my dates</Link>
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
                  <div className="label">Our forecast<b>off by 81 days</b></div>
                  <div className="meter"><i className="ours" style={{ width: "67.1%" }} /></div>
                </div>
                <div>
                  <div className="label">Our first model (v1)<b>off by 97 days</b></div>
                  <div className="meter"><i className="plain" style={{ width: "80.9%" }} /></div>
                </div>
                <div>
                  <div className="label">Guessing 103 days for every job<b>off by 120 days</b></div>
                  <div className="meter"><i className="plain" style={{ width: "100%" }} /></div>
                </div>
              </div>
              <p>Average miss on the same 160,006 test filings. Shorter is better. The likely range we show held the real wait for 79% of them.</p>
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
    </>
  );
}

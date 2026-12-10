import { ForecastView } from "./ForecastView.jsx";
import { Link } from "./router.jsx";

function ExampleCard({ demo }) {
  return (
    <div className="posted" aria-live="polite">
      <span className="sticker">Example</span>
      <p className="about">New $2.5M building, filed today. Work in 60 days.</p>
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

export function Home({ demo }) {
  return (
    <>
      <section className="hero">
        <div className="wrap">
          <div>
            <h1><span>Will your permit</span><span>be ready when</span><span>work starts?</span></h1>
            <p className="lead">In NYC, work can't start until the Department of Buildings approves your permit. Find out when that will be before you book a crew.</p>
            <div className="actions">
              <Link className="cta big" to="/check">Check my dates</Link>
              <a className="link" href="#how">How it works</a>
            </div>
            <p className="hero-note">Free. No account needed.</p>
          </div>
          <ExampleCard demo={demo} />
        </div>
      </section>

      <section className="how" id="how">
        <div className="wrap">
          <h2 className="section-title">How it works</h2>
          <ol className="steps">
            <li><strong>Answer four short steps</strong>Your dates and a few things about the job.</li>
            <li><strong>Get a date</strong>When your permit will likely be approved, based on 533,354 past NYC filings.</li>
            <li><strong>Book or wait</strong>We tell you if your crew can start on the day you want.</li>
          </ol>
          <Link className="cta big how-cta" to="/check">Check my dates</Link>
        </div>
      </section>
    </>
  );
}

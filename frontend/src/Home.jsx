import { useEffect, useRef } from "react";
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

/* The three steps as a route: it lights up stop by stop the first time it scrolls into view */
function Route() {
  const ref = useRef(null);
  useEffect(() => {
    const node = ref.current;
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      node.classList.add("go");
      watch.disconnect();
    }, { threshold: 0.5 });
    watch.observe(node);
    return () => watch.disconnect();
  }, []);
  return (
    <ol className="route" ref={ref}>
      <li><strong>Tell us the job</strong>Your dates, then a few taps about the work.</li>
      <li><strong>See the approval date</strong>Based on 533,354 past NYC filings.</li>
      <li><strong>Book or wait</strong>We tell you if your crew can start on time.</li>
    </ol>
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
          </div>
          {/* Painted on nearly every NYC construction fence; our forecast gets pasted right over it */}
          <p className="stencil" aria-hidden="true"><span>Post</span> <span>no</span> <span>bills</span></p>
          <ExampleCard demo={demo} />
        </div>
      </section>

      <section className="how" id="how">
        <div className="wrap">
          <h2 className="section-title">How it works</h2>
          <Route />
        </div>
      </section>
    </>
  );
}

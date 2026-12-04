import { useEffect, useRef } from "react";
import { motion } from "./copy.js";
import { dayCount, longDate, shortDate, toDate } from "./dates.js";

const ICONS = {
  book: (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  wait: (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M5.5 3.5v9M10.5 3.5v9" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  ),
};

export function ForecastView({ filing, start, result, demo }) {
  const daysRef = useRef(null);
  const fillRef = useRef(null);
  const pinRef = useRef(null);
  const gapRef = useRef(null);
  const decisionRef = useRef(null);
  const boxRef = useRef(null);
  const shownValue = useRef(0);
  const runId = useRef(0);
  const first = useRef(true);

  const t0 = toDate(filing);
  const tApprove = toDate(result.approval_date);
  const tStart = toDate(start);
  const span = (Math.max(tApprove, tStart, t0.getTime() + 864e5) - t0) * 1.04;
  const pct = (d) => Math.max(0, Math.min(100, ((d - t0) / span) * 100));
  const spare = Math.round((tStart - tApprove) / 864e5);
  const book = result.decision === "book";

  useEffect(() => {
    const node = daysRef.current;
    const to = result.days;
    const from = shownValue.current || 0;
    const id = ++runId.current;
    const ms = first.current ? 900 : 500;
    const begin = performance.now();
    const frame = (now) => {
      if (runId.current !== id) return;
      const t = motion ? Math.min(1, (now - begin) / ms) : 1;
      const value = Math.round(from + (to - from) * (1 - Math.pow(1 - t, 3)));
      shownValue.current = value;
      node.replaceChildren(document.createTextNode(value.toLocaleString("en-US")));
      const small = document.createElement("small");
      small.textContent = to === 1 ? "day" : "days";
      node.append(small);
      if (t < 1) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);

    const fill = fillRef.current;
    if (first.current) {
      fill.style.width = "0";
      void fill.offsetWidth;
    }
    pinRef.current.style.left = pct(tStart) + "%";
    gapRef.current.style.left = pct(Math.min(tStart, tApprove)) + "%";
    gapRef.current.style.width = (spare < 0 ? pct(tApprove) - pct(tStart) : 0) + "%";
    fill.style.width = pct(tApprove) + "%";
    boxRef.current.classList.add("shown");
    if (!first.current && motion) {
      decisionRef.current.animate(
        [{ opacity: 0.5, scale: 0.98 }, { opacity: 1, scale: 1 }],
        { duration: 250, easing: "ease-out" },
      );
    }
    first.current = false;
  }, [result, filing, start]);

  return (
    <div className="fc" ref={boxRef} id={demo ? "demo_fc" : "fc"}>
      <p className="kicker">Permit likely approved in</p>
      <p className="days" ref={daysRef}>{demo ? <>0<small>days</small></> : null}</p>
      <p className="approval">around <strong>{longDate(result.approval_date)}</strong></p>
      <div className="timeline">
        <div className="track" />
        <div className="fill" ref={fillRef} />
        <div className="gap" ref={gapRef} />
        <div className="pin" ref={pinRef} />
      </div>
      <p className="filed">Filed {shortDate(filing)}</p>
      <ul className="key">
        <li><i className="sw-fill" />Waiting for the permit</li>
        <li><i className="sw-pin" />Day work starts<b>{shortDate(start)}</b></li>
        <li hidden={spare >= 0}><i className="sw-gap" />A booked crew would sit idle<b>{dayCount(Math.max(0, -spare))}</b></li>
      </ul>
      <div className={"decision " + result.decision} ref={decisionRef}>
        <span className="icon">{ICONS[result.decision]}</span>
        <div>
          {book ? `Book your crew for ${longDate(start)}.` : "Don't book your crew yet."}
          <span>
            {book
              ? (spare === 0 ? "The permit should be approved that same day." : `The permit should be approved about ${dayCount(spare)} before that.`)
              : `The permit likely comes ${dayCount(-spare)} after your start day. Plan to start on or after ${longDate(result.approval_date)}.`}
          </span>
        </div>
      </div>
      {demo ? null : (
        <>
          <p className="live">Change any answer and this updates.</p>
          <p className="fine">This is an estimate, not a promise. On filings it had never seen, it was off by about 97 days on average.</p>
        </>
      )}
    </div>
  );
}

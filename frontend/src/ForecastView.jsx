import { useEffect, useRef } from "react";
import { motion, optionText, PLAIN } from "./copy.js";
import { dayCount, longDate, shortDate, toDate } from "./dates.js";
import { scoreCopy } from "./modelStats.js";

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

const NOT_TICKED = {
  "In Compliance with NYCECC": "No energy code statement",
  "Curb Cut": "No curb cut",
  "Sprinkler": "No sprinkler work",
  "Shed": "No sidewalk shed",
};

/* One line per answer that moves the forecast, in the contractor's words */
function driverText(name, inputs) {
  const value = inputs[name];
  const n = Number(value) || 0;
  switch (name) {
    case "Filing Review Type": return "Plans checked by " + optionText(name, value)[0].toLowerCase();
    case "Job Type": return optionText(name, value)[0];
    case "Owner Type": return "Owner: " + optionText(name, value)[0].toLowerCase();
    case "Review Building Code": return (value === "Prior to 1968" ? "Pre-1968" : value) + " building code";
    case "Borough": return "In " + value;
    case "log Floor Area": return n.toLocaleString("en-US") + " sq ft of floor area";
    case "Estimated Cost": return "$" + n.toLocaleString("en-US") + " job cost";
    case "Special Inspection Count": return n === 1 ? "1 special inspection" : `${n} special inspections`;
    case "Job Description": return value ? "What your job description says" : "No job description given";
    default: {
      const text = PLAIN[name];
      if (value) return Array.isArray(text) ? text[0] : name;
      return NOT_TICKED[name] || name;
    }
  }
}

function chanceText(chance) {
  if (chance <= 0.1) return "Less than a 10% chance";
  if (chance >= 0.9) return "More than a 90% chance";
  return `About a ${Math.round(chance * 20) * 5}% chance`;
}

const addDays = (iso, days) => {
  const d = toDate(iso);
  d.setDate(d.getDate() + days);
  return d;
};

export function ForecastView({ filing, start, result, inputs, demo, scores }) {
  const daysRef = useRef(null);
  const fillRef = useRef(null);
  const pinRef = useRef(null);
  const gapRef = useRef(null);
  const bandRef = useRef(null);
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
  const tLow = addDays(filing, result.low_days);
  const tHigh = addDays(filing, result.high_days);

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
    bandRef.current.style.left = pct(tLow) + "%";
    bandRef.current.style.width = Math.max(0, pct(tHigh) - pct(tLow)) + "%";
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
      <p className="range">8 in 10 similar filings took <strong>{result.low_days} to {result.high_days} days</strong>.</p>
      <div className="timeline">
        <div className="track" />
        <div className="band" ref={bandRef} />
        <div className="fill" ref={fillRef} />
        <div className="gap" ref={gapRef} />
        <div className="pin" ref={pinRef} />
      </div>
      <p className="filed">Filed {shortDate(filing)}</p>
      <ul className="key">
        <li><i className="sw-fill" />Waiting for the permit</li>
        <li><i className="sw-band" />Likely range<b>{shortDate(tLow.toISOString().slice(0, 10))} to {shortDate(tHigh.toISOString().slice(0, 10))}</b></li>
        <li><i className="sw-pin" />Day work starts<b>{shortDate(start)}</b></li>
        <li hidden={spare >= 0}><i className="sw-gap" />A booked crew would sit idle<b>{dayCount(Math.max(0, -spare))}</b></li>
      </ul>
      <div className={"decision " + result.decision} ref={decisionRef}>
        <span className="icon">{ICONS[result.decision]}</span>
        <div>
          {book ? `Book the crew for ${longDate(start)}.` : "Wait to book the crew."}
          <span>
            {book
              ? (spare === 0 ? "The permit should be approved that same day." : `The permit should be approved about ${dayCount(spare)} before that day.`)
              : `The permit likely comes ${dayCount(-spare)} after ${longDate(start)}. Plan to start on or after ${longDate(result.approval_date)}.`}
            {" "}{chanceText(result.chance_ready)} it's approved by your start day.
          </span>
        </div>
      </div>
      {demo || !result.drivers?.length ? null : (
        <div className="drivers">
          <h4>What moves your forecast</h4>
          <p>Compared with a typical filing ({dayCount(result.typical_days)})</p>
          <ul>
            {result.drivers.map((driver) => (
              <li key={driver.name}>
                <span>{driverText(driver.name, inputs || {})}</span>
                <b className={driver.days > 0 ? "up" : "down"}>{driver.days > 0 ? "+" : "−"}{dayCount(Math.abs(driver.days))}</b>
              </li>
            ))}
          </ul>
        </div>
      )}
      {demo ? null : (
        <>
          <p className="live">Change any answer and this updates.</p>
          <p className="fine">{scoreCopy(scores)?.fine || "This is an estimate, not a promise. On filings it had never seen, it was off by about 81 days on average."}</p>
        </>
      )}
    </div>
  );
}

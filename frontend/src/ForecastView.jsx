import { useEffect, useRef } from "react";
import { motion, optionText, PLAIN } from "./copy.js";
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
  if (chance >= 0.9) return "Over a 90% chance";
  const percent = Math.round(chance * 20) * 5;
  return `About ${percent >= 80 ? "an" : "a"} ${percent}% chance`;
}

const addDays = (iso, days) => {
  const d = toDate(iso);
  d.setDate(d.getDate() + days);
  return d;
};

export function ForecastView({ filing, start, result, inputs, demo }) {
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

    // Each layer spans the whole bar and is clipped (or shifted) into place, so nothing animates layout
    const clip = (from, to, round) => `inset(0 ${100 - to}% 0 ${from}% round ${round})`;
    const fill = fillRef.current;
    if (first.current) {
      fill.style.clipPath = clip(0, 0, "999px");
      void fill.offsetWidth;
    }
    const gapFrom = pct(Math.min(tStart, tApprove));
    pinRef.current.style.translate = pct(tStart) + "% 0";
    gapRef.current.style.clipPath = clip(gapFrom, spare < 0 ? pct(tApprove) : gapFrom, "0 999px 999px 0");
    fill.style.clipPath = clip(0, pct(tApprove), "999px");
    bandRef.current.style.clipPath = clip(pct(tLow), Math.max(pct(tLow), pct(tHigh)), "999px");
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
      <p className="range">Likely between <strong>{result.low_days} and {result.high_days} days</strong></p>
      <div className={"decision " + result.decision} ref={decisionRef}>
        <span className="icon">{ICONS[result.decision]}</span>
        <div>
          {book ? `Book your crew for ${longDate(start)}.` : "Don't book your crew yet."}
          <span>
            {book ? "" : `Plan to start on or after ${longDate(result.approval_date)}. `}
            {chanceText(result.chance_ready)} the permit is ready in time.
          </span>
        </div>
      </div>
      <div className="timeline">
        <div className="track" />
        <div className="band" ref={bandRef} />
        <div className="fill" ref={fillRef} />
        <div className="gap" ref={gapRef} />
        <div className="pin" ref={pinRef} />
      </div>
      <p className="filed">Filed {shortDate(filing)}</p>
      <ul className="key">
        <li><i className="sw-pin" />Day work starts<b>{shortDate(start)}</b></li>
        <li hidden={spare >= 0}><i className="sw-gap" />A booked crew would sit idle<b>{dayCount(Math.max(0, -spare))}</b></li>
      </ul>
      {demo || !result.drivers?.length ? null : (
        <details className="drivers">
          <summary>Why {dayCount(result.days)}?</summary>
          <p>A typical filing takes {dayCount(result.typical_days)}. Your answers change that:</p>
          <ul>
            {result.drivers.map((driver) => (
              <li key={driver.name}>
                <span>{driverText(driver.name, inputs || {})}</span>
                <b className={driver.days > 0 ? "up" : "down"}>{driver.days > 0 ? "+" : "−"}{dayCount(Math.abs(driver.days))}</b>
              </li>
            ))}
          </ul>
        </details>
      )}
      {demo ? null : (
        <>
          <p className="live">Change any answer and this updates.</p>
          <p className="fine">An estimate, not a promise.</p>
        </>
      )}
    </div>
  );
}

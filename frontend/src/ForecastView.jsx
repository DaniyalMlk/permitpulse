import { useEffect, useId, useRef, useState } from "react";
import { motion } from "./copy.js";
import { dayCount, isoFromDate, longDate, shortDate, toDate } from "./dates.js";
import { ABOUT_DAYS, ABOUT_RANGE, FINE_PRINT, calendarGap, rangeIsValid, rangeText, readyLine, verdictCopy } from "./forecastCopy.js";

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

const addDays = (iso, days) => {
  const d = toDate(iso);
  d.setDate(d.getDate() + days);
  return d;
};

/* A small (i) next to a number. Tapping it opens one sentence about what the number means. */
function Info({ label, text }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <button type="button" className="info" aria-label={label} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>i</button>
      <span className="info-text" id={id} hidden={!open}>{text}</span>
    </>
  );
}

export function ForecastView({ filing, start, result }) {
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

  const valid = rangeIsValid(result.low_days, result.days, result.high_days);
  const t0 = toDate(filing);
  const tApprove = toDate(result.approval_date);
  const tStart = toDate(start);
  const tLow = addDays(filing, result.low_days);
  const tHigh = addDays(filing, result.high_days);
  // The bar is long enough to show the whole likely range, the permit date and the start day
  const span = (Math.max(tApprove, tStart, valid ? tHigh : 0, t0.getTime() + 864e5) - t0) * 1.04;
  const pct = (d) => Math.max(0, Math.min(100, ((d - t0) / span) * 100));
  const gap = calendarGap(result.approval_date, start);
  const said = verdictCopy(result.approval_date, start);
  const ready = readyLine(Math.round((tStart - t0) / 864e5), result.low_days, result.days, result.high_days);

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
    // The striped part is the wait after work was meant to start; it sits on top of the green wait
    const gapFrom = pct(Math.min(tStart, tApprove));
    pinRef.current.style.translate = pct(tStart) + "% 0";
    gapRef.current.style.clipPath = clip(gapFrom, gap > 0 ? pct(tApprove) : gapFrom, "0 999px 999px 0");
    fill.style.clipPath = clip(0, pct(tApprove), "999px");
    bandRef.current.style.clipPath = valid ? clip(pct(tLow), Math.max(pct(tLow), pct(tHigh)), "999px") : clip(0, 0, "999px");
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
    <div className="fc" ref={boxRef} id="fc">
      <p className="kicker">First permit likely in <Info label="What this number means" text={ABOUT_DAYS} /></p>
      <p className="days" ref={daysRef} />
      <p className="approval">around <strong>{longDate(result.approval_date)}</strong></p>
      {valid ? <p className="range">{rangeText(result.low_days, result.days, result.high_days)} <Info label="What the likely range means" text={ABOUT_RANGE} /></p> : null}
      <div className={"decision " + said.tone} ref={decisionRef}>
        <span className="icon">{ICONS[said.tone]}</span>
        <div>
          {said.title}
          <span>{said.detail}{ready ? ` ${ready}` : ""}</span>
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
        <li><i className="sw-fill" />Waiting for the permit<b>{shortDate(result.approval_date)}</b></li>
        {valid ? <li><i className="sw-band" />Likely range<b>{shortDate(isoFromDate(tLow))} to {shortDate(isoFromDate(tHigh))}</b></li> : null}
        <li><i className="sw-pin" />Work starts<b>{shortDate(start)}</b></li>
        {gap > 0 ? <li><i className="sw-gap" />A booked crew would wait<b>{dayCount(gap)}</b></li> : null}
      </ul>
      <p className="live">Change any answer and this updates.</p>
      <p className="fine">{FINE_PRINT}</p>
    </div>
  );
}

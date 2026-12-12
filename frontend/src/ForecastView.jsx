import { useEffect, useRef } from "react";
import { motion } from "./copy.js";
import { isoFromDate, longDate, shortDate, toDate } from "./dates.js";
import { DISCLAIMER, calendarGap, gapLine, rangeIsValid, rangeText, riskCopy } from "./forecastCopy.js";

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

export function ForecastView({ filing, start, result, demo }) {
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
  const gap = calendarGap(result.approval_date, start);
  const validRange = rangeIsValid(result.low_days, result.days, result.high_days);
  const tLow = addDays(filing, result.low_days);
  const tHigh = addDays(filing, result.high_days);
  const highGap = validRange ? calendarGap(isoFromDate(tHigh), start) : 0;
  const risk = riskCopy(gap, validRange, highGap);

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
    gapRef.current.style.width = (gap > 0 ? pct(tApprove) - pct(tStart) : 0) + "%";
    fill.style.width = pct(tApprove) + "%";
    bandRef.current.style.left = validRange ? pct(tLow) + "%" : "0";
    bandRef.current.style.width = validRange ? Math.max(0, pct(tHigh) - pct(tLow)) + "%" : "0";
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
      <p className="kicker">Estimated calendar days to first permit</p>
      <p className="days" ref={daysRef}>{demo ? <>0<small>days</small></> : null}</p>
      <p className="approval">Median estimate: <strong>{longDate(result.approval_date)}</strong></p>
      <p className="range">{rangeText(result.low_days, result.days, result.high_days)}</p>
      <div className="timeline">
        <div className="track" />
        <div className="band" ref={bandRef} />
        <div className="fill" ref={fillRef} />
        <div className="gap" ref={gapRef} />
        <div className="pin" ref={pinRef} />
      </div>
      <p className="filed">Filed {shortDate(filing)}</p>
      <ul className="key">
        <li><i className="sw-fill" />Waiting for the first permit</li>
        {validRange ? <li><i className="sw-band" />Estimated range<b>{shortDate(isoFromDate(tLow))} to {shortDate(isoFromDate(tHigh))}</b></li> : null}
        <li><i className="sw-pin" />Planned start<b>{shortDate(start)}</b></li>
        <li><i className="sw-gap" />{gapLine(gap)}</li>
      </ul>
      <div className={"decision " + (gap > 0 ? "wait" : "book")} ref={decisionRef}>
        <span className="icon">{gap > 0 ? ICONS.wait : ICONS.book}</span>
        <div>
          {risk.title}
          <span>{risk.detail}</span>
        </div>
      </div>
      {demo ? null : <p className="live">Change any answer and this updates.</p>}
      <p className="fine">{DISCLAIMER}</p>
    </div>
  );
}

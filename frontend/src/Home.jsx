import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion } from "./copy.js";
import { dayCount, isoDate, shortDate } from "./dates.js";
import { Link } from "./router.jsx";

/* What the model says for the example job (kitchen and bath renovation in Brooklyn, $60,000, plans checked
   by a city examiner, filed today). Shown at once; the live forecast replaces it when it loads. */
const EXAMPLE = { days: 57, low_days: 18, high_days: 170 };
// The example's start day, in days after filing: about halfway to the likely permit, so it opens on "Don't book yet"
const plannedStart = (days) => Math.max(1, Math.round(days * 0.5));

/* Where a day sits on the line. The range input's thumb travels from half a thumb in to half a thumb in. */
const THUMB = 30;
const at = (share) => `calc(${THUMB / 2}px + (100% - ${THUMB}px) * ${share})`;
const span = (share) => `calc((100% - ${THUMB}px) * ${share})`;
const noYear = (iso) => shortDate(iso).replace(/, \d{4}$/, "");

function Hero({ live }) {
  const example = live || EXAMPLE;
  const scale = Math.ceil((Math.max(example.high_days, example.days + 60) * 1.05) / 10) * 10;
  const [start, setStart] = useState(() => plannedStart(example.days));
  const touched = useRef(false);
  const heroRef = useRef(null);
  const floodRef = useRef(null);
  const knobRef = useRef(null);
  const flooding = useRef(null);

  const book = example.days <= start; // the app's rule: book only if the permit should be approved by the start day
  const tone = book ? "book" : "wait";
  // The colors fully painted right now. While a flood runs, the new colors sit on top, clipped to a growing circle.
  const [shown, setShown] = useState(tone);
  const shownRef = useRef(tone);
  const share = (days) => Math.min(1, Math.max(0, days / scale));
  const gap = Math.abs(start - example.days);
  const approval = isoDate(example.days);
  const startDate = isoDate(start);

  // Once, a couple of seconds in: glide the start day past the likely approval, so the answer flips by itself
  useEffect(() => {
    const from = plannedStart(example.days);
    if (!touched.current) setStart(from);
    if (!motion) return undefined;
    let raf = 0;
    const to = Math.min(scale - 5, example.days + 35);
    const wait = setTimeout(() => {
      const began = performance.now();
      const step = (now) => {
        if (touched.current) return;
        const t = Math.min(1, (now - began) / 1700);
        const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        setStart(Math.round(from + (to - from) * eased));
        if (t < 1) raf = requestAnimationFrame(step);
      };
      if (!touched.current) raf = requestAnimationFrame(step);
    }, 2200);
    return () => { clearTimeout(wait); cancelAnimationFrame(raf); };
  }, [scale, example.days]);

  // When the answer flips, the new colors flood out from the start-day handle
  useEffect(() => {
    if (flooding.current) {
      // Flipped again mid-flood: take the half-painted colors as done, then flood from there
      flooding.current.run.cancel();
      shownRef.current = flooding.current.tone;
      flooding.current = null;
      setShown(shownRef.current);
    }
    if (tone === shownRef.current) return;
    if (!motion) { shownRef.current = tone; setShown(tone); return; }
    const box = heroRef.current.getBoundingClientRect();
    const knob = knobRef.current.getBoundingClientRect();
    const x = knob.left + knob.width / 2 - box.left;
    const y = knob.top + knob.height / 2 - box.top;
    const reach = Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y));
    const run = floodRef.current.animate(
      [{ clipPath: `circle(0px at ${x}px ${y}px)` }, { clipPath: `circle(${reach}px at ${x}px ${y}px)` }],
      { duration: 750, easing: "cubic-bezier(0.23, 1, 0.32, 1)", fill: "forwards" },
    );
    flooding.current = { run, tone };
    run.onfinish = () => { shownRef.current = tone; setShown(tone); };
  }, [tone]);

  // The flood is done once the layer underneath has repainted in the new colors (before the browser paints)
  useLayoutEffect(() => {
    if (flooding.current && flooding.current.tone === shown && flooding.current.run.playState === "finished") {
      flooding.current.run.cancel();
      flooding.current = null;
    }
  }, [shown]);

  const choose = (event) => { touched.current = true; setStart(Number(event.target.value)); };

  // The same content, painted in one set of colors. The top copy is only a picture: no input, not focusable.
  const layer = (layerTone, top) => (
    <div className="wrap">
      <h1>Will your permit be ready when work starts?</h1>
      <p className="example-line">Illustrative example: a kitchen and bath renovation in Brooklyn, filed today.</p>

      <p className="verdict" aria-live={top ? undefined : "polite"}><span key={layerTone}>{layerTone === "book" ? "Book the crew." : "Don't book yet."}</span></p>
      <p className="verdict-sub">
        The first permit likely comes {shortDate(approval)}.{" "}
        {book
          ? (gap === 0 ? "That's the day your crew starts." : <>Your crew starts {shortDate(startDate)} with <strong>{dayCount(gap)}</strong> to spare.</>)
          : <>A crew booked for {shortDate(startDate)} would wait <strong>{dayCount(gap)}</strong> for it.</>}
      </p>

      <div className="wait-line">
        <span className="wl-band" style={{ left: at(share(example.low_days)), width: span(share(example.high_days) - share(example.low_days)) }} />
        <span className="wl-track" />
        <span className="wl-fill" style={{ width: at(share(Math.min(start, example.days))) }} />
        {book
          ? <span className="wl-spare" style={{ left: at(share(example.days)), width: span(share(start) - share(example.days)) }} />
          : <span className="wl-idle" style={{ left: at(share(start)), width: span(share(example.days) - share(start)) }} />}
        <span className="wl-permit" style={{ left: at(share(example.days)) }}>
          <span className="wl-label">Permit, likely {noYear(approval)}</span>
        </span>
        <span className="wl-start" style={{ left: `clamp(60px, ${at(share(start))}, calc(100% - 60px))` }}>Work starts {noYear(startDate)}</span>
        <span className="wl-knob" ref={top ? undefined : knobRef} style={{ left: at(share(start)) }} />
        {top ? null : (
          <input
            type="range"
            min={0}
            max={scale}
            step={1}
            value={start}
            aria-label="Day work starts"
            aria-valuetext={`Work starts ${shortDate(startDate)}`}
            onChange={choose}
            onPointerDown={() => { touched.current = true; }}
            onKeyDown={() => { touched.current = true; }}
          />
        )}
      </div>

      <div className="actions">
        <Link className="cta big" to="/check">Check my dates</Link>
        <span className="hint">Drag the start day to try it.</span>
      </div>
    </div>
  );

  return (
    <section className="hero" ref={heroRef}>
      <div className={"hero-layer is-" + shown}>{layer(shown, false)}</div>
      <div className={"hero-layer flood is-" + tone} ref={floodRef} aria-hidden="true" inert>{layer(tone, true)}</div>
    </section>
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
      <li><strong>See the permit date</strong>Based on past NYC Department of Buildings filings.</li>
      <li><strong>Book or wait</strong>We tell you if your crew can start on time.</li>
    </ol>
  );
}

export function Home({ demo }) {
  return (
    <>
      <Hero live={demo} />
      <section className="how" id="how">
        <div className="wrap">
          <h2 className="section-title">How it works</h2>
          <Route />
        </div>
      </section>
    </>
  );
}

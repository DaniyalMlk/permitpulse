import { useEffect, useRef } from "react";
import { motion } from "./copy.js";

/* A night skyline made of window-sized squares, standing behind the fence.
   On load the windows fly in and stack floor by floor. With a mouse, the cursor pushes them aside
   and they settle back. One canvas; it draws only while something moves. */

const PAPER = "rgb(243, 244, 238)";
const LIT = "rgb(244, 196, 48)";

// The same city on every visit (mulberry32)
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildCity(width, height, pitch) {
  const rand = seeded(24);
  const cols = Math.floor(width / pitch);
  const rows = Math.floor(height / pitch);
  const dark = [];
  const lit = [];
  const add = (col, row, isLit, alpha) => {
    if (col < 0 || col >= cols || row >= rows) return;
    (isLit ? lit : dark).push({ col, row, alpha });
  };

  let x = Math.floor(rand() * 3);
  while (x < cols) {
    const w = 6 + Math.floor(rand() * 11);
    const across = Math.min(1, (x + w / 2) / cols);
    // Wide screens: low-rise under the headline, towers on the right. Phones: an even skyline.
    const reach = cols > 90 ? 0.1 + 0.74 * Math.pow(across, 2.4) : 0.5 + 0.14 * across;
    const h = Math.max(5, Math.floor(rows * reach * (0.72 + rand() * 0.36)));
    const tone = 0.06 + rand() * 0.08;
    const setback = h > rows * 0.42 ? Math.floor(h * (0.7 + rand() * 0.12)) : h;
    for (let r = 0; r < h; r++) {
      const inset = r >= setback ? 2 : 0;
      for (let c = inset; c < w - inset; c++) {
        const on = rand() < 0.09;
        add(x + c, r, on, on ? 0.35 + rand() * 0.45 : tone);
      }
    }
    // Some roofs get a water tower: two legs, a tank and a pointed lid
    if (rand() < 0.5 && w >= 8) {
      const mid = x + Math.floor(w / 2);
      const tank = Math.min(0.32, tone + 0.12);
      add(mid - 2, h, false, tank); add(mid + 1, h, false, tank);
      for (let r = h + 1; r < h + 4; r++) for (let c = mid - 2; c <= mid + 1; c++) add(c, r, false, tank);
      add(mid - 1, h + 4, false, tank); add(mid, h + 4, false, tank);
    }
    x += w + 1 + Math.floor(rand() * 2);
  }

  const start = seeded(7);
  const size = Math.max(3, Math.round(pitch * 0.62));
  const place = (cell) => {
    cell.x = cell.col * pitch;
    cell.y = height - (cell.row + 1) * pitch;
    cell.delay = 250 + (cell.row / rows) * 1100 + start() * 300; // ground floors first
    cell.sx = (start() - 0.5) * 240;
    cell.sy = (start() - 0.5) * 240;
    cell.ox = 0;
    cell.oy = 0;
  };
  dark.forEach(place);
  lit.forEach(place);
  return { dark, lit, size };
}

export function Skyline() {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    const host = canvas.parentElement;
    const ctx = canvas.getContext("2d");
    const pointerFine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const RADIUS = 110;
    const PUSH = 26;
    let city = null;
    let width = 0;
    let height = 0;
    let began = motion ? null : -Infinity; // no fly-in when motion is reduced
    let pointer = null;
    let raf = 0;

    function layout() {
      const box = canvas.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      width = box.width;
      height = box.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      city = buildCity(width, height, width < 700 ? 7 : 8);
      wake();
    }

    function drawSet(cells, color, t) {
      ctx.fillStyle = color;
      let moving = false;
      for (const cell of cells) {
        let k = t === -Infinity ? 1 : Math.min(1, Math.max(0, (t - cell.delay) / 750));
        if (k < 1) moving = true;
        k = 1 - Math.pow(1 - k, 3);
        let tx = 0;
        let ty = 0;
        if (pointer) {
          const dx = cell.x - pointer.x;
          const dy = cell.y - pointer.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < RADIUS * RADIUS && d2 > 0.01) {
            const d = Math.sqrt(d2);
            const force = Math.pow(1 - d / RADIUS, 2) * PUSH;
            tx = (dx / d) * force;
            ty = (dy / d) * force;
          }
        }
        cell.ox += (tx - cell.ox) * 0.14;
        cell.oy += (ty - cell.oy) * 0.14;
        if (Math.abs(cell.ox - tx) > 0.05 || Math.abs(cell.oy - ty) > 0.05) moving = true;
        if (k <= 0) continue;
        ctx.globalAlpha = cell.alpha * k;
        ctx.fillRect(cell.x + cell.sx * (1 - k) + cell.ox, cell.y + cell.sy * (1 - k) + cell.oy, city.size, city.size);
      }
      return moving;
    }

    function frame(now) {
      raf = 0;
      if (!city) return;
      if (began === null) began = now;
      const t = began === -Infinity ? -Infinity : now - began;
      ctx.clearRect(0, 0, width, height);
      const a = drawSet(city.dark, PAPER, t);
      const b = drawSet(city.lit, LIT, t);
      ctx.globalAlpha = 1;
      if (a || b) raf = requestAnimationFrame(frame);
    }

    function wake() {
      if (!raf) raf = requestAnimationFrame(frame);
    }

    const resize = new ResizeObserver(() => {
      if (began !== null && began !== -Infinity) began = -Infinity; // after the first build, resizes skip the fly-in
      layout();
    });
    resize.observe(canvas);

    const move = (event) => {
      const box = canvas.getBoundingClientRect();
      pointer = { x: event.clientX - box.left, y: event.clientY - box.top };
      wake();
    };
    const leave = () => {
      pointer = null;
      wake();
    };
    if (pointerFine && motion) {
      host.addEventListener("pointermove", move);
      host.addEventListener("pointerleave", leave);
    }

    return () => {
      resize.disconnect();
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerleave", leave);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return <canvas className="skyline" ref={ref} aria-hidden="true" />;
}

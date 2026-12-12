import assert from "node:assert/strict";
import test from "node:test";
import { isoFromDate, toDate } from "./dates.js";
import { calendarGap, gapLine, rangeText, riskCopy } from "./forecastCopy.js";

test("local calendar dates are not shifted into the previous UTC day", () => {
  const friday = toDate("2026-12-11");
  friday.setDate(friday.getDate() + 1);
  assert.equal(isoFromDate(friday), "2026-12-12");
});

test("calendar days include the weekend", () => {
  assert.equal(calendarGap("2026-12-12", "2026-12-11"), 1);
  assert.equal(calendarGap("2026-12-14", "2026-12-11"), 3);
});

test("the date difference is never shown as a negative duration", () => {
  assert.match(gapLine(330), /330 days after/);
  assert.match(gapLine(-12), /12 days before/);
  assert.equal(gapLine(0), "Estimated first permit is on your planned start date.");
  assert.doesNotMatch(gapLine(-12), /-|idle|book/i);
});

test("the range is labeled as percentile estimates", () => {
  const text = rangeText(74, 302, 694);
  assert.match(text, /74–694 calendar days/);
  assert.match(text, /10th to 90th percentile/);
  assert.doesNotMatch(text, /8 in 10|similar filings/);
});

test("a crossed percentile estimate is not shown as an interval", () => {
  const text = rangeText(80, 10, 40);
  assert.match(text, /no interval is shown/);
  assert.doesNotMatch(text, /80–40|40–80/);
});

test("risk language does not state an exact probability", () => {
  for (const copy of [riskCopy(10, true, 20), riskCopy(-5, true, 4), riskCopy(-20, true, -1), riskCopy(-5, false, 4)]) {
    assert.doesNotMatch(`${copy.title} ${copy.detail}`, /%|chance|idle|book your crew/i);
  }
  assert.match(riskCopy(10, true, 20).title, /may be too early/);
  assert.doesNotMatch(riskCopy(-5, false, 4).detail, /range/);
});

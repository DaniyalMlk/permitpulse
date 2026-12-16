import assert from "node:assert/strict";
import test from "node:test";
import { isoFromDate, toDate } from "./dates.js";
import { calendarGap, rangeText, readyLine, verdict, verdictCopy } from "./forecastCopy.js";

test("local calendar dates are not shifted into the previous UTC day", () => {
  const friday = toDate("2026-12-11");
  friday.setDate(friday.getDate() + 1);
  assert.equal(isoFromDate(friday), "2026-12-12");
});

test("calendar days include the weekend", () => {
  assert.equal(calendarGap("2026-12-12", "2026-12-11"), 1);
  assert.equal(calendarGap("2026-12-14", "2026-12-11"), 3);
});

test("book only when the permit should come by the start day", () => {
  assert.equal(verdict(1), "wait");
  assert.equal(verdict(0), "book");
  assert.equal(verdict(-30), "book");
});

test("the verdict never shows a negative number of days", () => {
  const wait = verdictCopy("2027-03-01", "2027-02-01");
  assert.equal(wait.tone, "wait");
  assert.match(wait.detail, /28 days after your start day/);
  const book = verdictCopy("2027-01-02", "2027-02-01");
  assert.equal(book.tone, "book");
  assert.match(book.detail, /30 days before work starts/);
  assert.match(verdictCopy("2027-02-01", "2027-02-01").detail, /the day work starts/);
  for (const copy of [wait, book]) assert.doesNotMatch(copy.detail, /-\d/);
});

test("the start day is read against the percentiles, with no made-up probability", () => {
  assert.match(readyLine(700, 74, 302, 694), /^Most /);
  assert.match(readyLine(400, 74, 302, 694), /^Over half /);
  assert.match(readyLine(302, 74, 302, 694), /^About half /);
  assert.match(readyLine(100, 74, 302, 694), /^Under half /);
  assert.match(readyLine(30, 74, 302, 694), /^Very few /);
  for (const days of [30, 100, 302, 400, 700]) assert.doesNotMatch(readyLine(days, 74, 302, 694), /%|chance|8 in 10/);
});

test("crossed percentiles show no range and no comparison", () => {
  assert.equal(rangeText(80, 10, 40), "");
  assert.equal(readyLine(20, 80, 10, 40), "");
  assert.equal(rangeText(74, 302, 694), "Likely between 74 and 694 days");
});

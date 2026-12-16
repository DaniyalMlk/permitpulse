import { dayCount, longDate, toDate } from "./dates.js";

/* The words the forecast, the example on the landing page and the downloaded report all share.
   The headline is the median model: half of similar past filings got their first permit sooner, half later.
   The likely range is the 10th and 90th percentile models. Nothing here is a made-up percentage. */

export const FINE_PRINT = "An estimate from past NYC filings, not a promise.";

export const ABOUT_DAYS = "The middle estimate for jobs like yours: half of similar past filings got their first permit sooner, half later. Some jobs need more than one permit before work starts.";

export const ABOUT_RANGE = "Most similar past filings got their first permit inside this range. A few took less time or more.";

export function calendarGap(approvalIso, startIso) {
  return Math.round((toDate(approvalIso) - toDate(startIso)) / 864e5);
}

export function rangeIsValid(lowDays, medianDays, highDays) {
  return lowDays <= medianDays && medianDays <= highDays;
}

/* The app's rule: book the crew only if the permit should come by the day work starts */
export function verdict(gap) {
  return gap > 0 ? "wait" : "book";
}

export function verdictCopy(approvalIso, startIso) {
  const gap = calendarGap(approvalIso, startIso);
  const when = longDate(approvalIso);
  if (gap > 0) {
    return {
      tone: "wait",
      title: "Don't book yet.",
      detail: `The permit likely comes ${when}, ${dayCount(gap)} after your start day. Plan work for that day or later.`,
    };
  }
  return {
    tone: "book",
    title: "Book the crew.",
    detail: gap === 0
      ? `The permit likely comes ${when}, the day work starts.`
      : `The permit likely comes ${when}, ${dayCount(-gap)} before work starts.`,
  };
}

/* How the start day sits against the 10th, 50th and 90th percentiles, in plain words */
export function readyLine(startDays, lowDays, medianDays, highDays) {
  if (!rangeIsValid(lowDays, medianDays, highDays)) return "";
  if (startDays >= highDays) return "Most similar filings got their first permit by your start day.";
  if (startDays > medianDays) return "Over half of similar filings got their first permit by your start day.";
  if (startDays === medianDays) return "About half of similar filings got their first permit by your start day.";
  if (startDays >= lowDays) return "Under half of similar filings got their first permit by your start day.";
  return "Very few similar filings got their first permit that fast.";
}

export function rangeText(lowDays, medianDays, highDays) {
  if (!rangeIsValid(lowDays, medianDays, highDays)) return "";
  return `Likely between ${lowDays.toLocaleString("en-US")} and ${dayCount(highDays)}`;
}

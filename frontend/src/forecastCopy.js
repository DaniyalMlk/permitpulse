import { dayCount, toDate } from "./dates.js";

export const DISCLAIMER = "Estimates are based on historical NYC DOB filings and predict calendar days from the filing date to the first permit date. A first permit does not mean every approval needed to start construction is done. Actual times may vary.";

export function calendarGap(approvalIso, startIso) {
  return Math.round((toDate(approvalIso) - toDate(startIso)) / 864e5);
}

export function gapLine(gap) {
  if (gap > 0) return `Estimated first permit is ${dayCount(gap)} after your planned start date.`;
  if (gap < 0) return `Estimated first permit is ${dayCount(-gap)} before your planned start date.`;
  return "Estimated first permit is on your planned start date.";
}

export function rangeIsValid(lowDays, medianDays, highDays) {
  return lowDays <= medianDays && medianDays <= highDays;
}

export function riskCopy(gap, rangeValid, highGap) {
  if (gap > 0) {
    return {
      title: "Your planned start date may be too early.",
      detail: "The median estimate is after that day. Consider allowing additional time before scheduling construction.",
    };
  }
  if (!rangeValid) {
    return gap < 0
      ? { title: "The median estimate is before your planned start date.", detail: "Actual timing can still differ." }
      : { title: "The median estimate is on your planned start date.", detail: "Actual timing can still differ." };
  }
  if (highGap > 0) {
    return {
      title: "The later end of the range is after your planned start date.",
      detail: "The median estimate is on or before that day. Consider allowing additional time.",
    };
  }
  return {
    title: "The estimated range is on or before your planned start date.",
    detail: "Actual timing can still differ.",
  };
}

export function rangeText(lowDays, medianDays, highDays) {
  if (!rangeIsValid(lowDays, medianDays, highDays)) {
    return "The percentile estimates do not form a range for this filing, so no interval is shown.";
  }
  return `Estimated range: ${lowDays.toLocaleString("en-US")}–${highDays.toLocaleString("en-US")} calendar days (10th to 90th percentile).`;
}

import { realDate } from "./strictTime";
export type CalendarYear = {
  year: number;
  version: string;
  reviewedOn: string;
  sources: string[];
  holidays: string[];
  excludedSpecialSessions: string[];
};
export function validateCalendar(c: CalendarYear): CalendarYear {
  if (
    !Number.isInteger(c.year) ||
    !c.version ||
    !realDate(c.reviewedOn) ||
    !c.sources?.length ||
    c.sources.some(
      (s) =>
        !/^https:\/\/nsearchives\.nseindia\.com\/content\/circulars\/[^/]+\.pdf$/.test(
          s,
        ),
    ) ||
    !Array.isArray(c.holidays) ||
    !Array.isArray(c.excludedSpecialSessions) ||
    [...c.holidays, ...c.excludedSpecialSessions].some(
      (d) => !realDate(d) || !d.startsWith(`${c.year}-`),
    ) ||
    new Set(c.holidays).size !== c.holidays.length
  )
    throw Error("Invalid verified calendar manifest.");
  return c;
}
const holidays = [
  "2026-01-15",
  "2026-01-26",
  "2026-03-03",
  "2026-03-26",
  "2026-03-31",
  "2026-04-03",
  "2026-04-14",
  "2026-05-01",
  "2026-05-28",
  "2026-06-26",
  "2026-09-14",
  "2026-10-02",
  "2026-10-20",
  "2026-11-10",
  "2026-11-24",
  "2026-12-25",
];

// Add future years only after reviewing official CM and FO circulars, then run calendar regressions.
export const VERIFIED_CALENDARS: Readonly<Record<number, CalendarYear>> =
  Object.freeze({
    2026: validateCalendar({
      year: 2026,
      version: "NSE-2026-CMTR71775-72260-FO71777-72262-v1",
      reviewedOn: "2026-12-02",
      sources: ["CMTR71775", "CMTR72260", "FAOP71777", "FAOP72262"].map(
        (n) => `https://nsearchives.nseindia.com/content/circulars/${n}.pdf`,
      ),
      holidays,
      excludedSpecialSessions: ["2026-11-08"],
    }),
  });
export function calendarFor(day: string, registry = VERIFIED_CALENDARS) {
  return realDate(day) ? registry[Number(day.slice(0, 4))] : undefined;
}
export function verifiedSession(day: string, registry = VERIFIED_CALENDARS) {
  const c = calendarFor(day, registry);
  if (!c)
    throw Error(
      `Trading calendar: unverified year ${day.slice(0, 4)}. Refresh the reviewed calendar before new plans.`,
    );
  const weekday = new Date(day + "T12:00:00Z").getUTCDay();
  return (
    weekday !== 0 &&
    weekday !== 6 &&
    !c.holidays.includes(day) &&
    !c.excludedSpecialSessions.includes(day)
  );
}
export function shiftDate(day: string, n: number) {
  if (!realDate(day)) throw Error("Invalid session date.");
  return new Date(Date.parse(day + "T12:00:00Z") + n * 86400000)
    .toISOString()
    .slice(0, 10);
}
export function adjacentSession(
  day: string,
  direction: 1 | -1,
  registry = VERIFIED_CALENDARS,
) {
  for (let n = 1; n <= 31; n++) {
    const d = shiftDate(day, n * direction);
    if (verifiedSession(d, registry)) return d;
  }
  throw Error("No verified adjacent trading session.");
}

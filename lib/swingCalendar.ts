import {
  CALENDAR_YEAR,
  getISTMinutes,
  isTradingDayIST,
  istDateKey,
} from "./marketHours";

export const dateAt = (day: string, time = "12:00") =>
  new Date(`${day}T${time}:00+05:30`);
export function moveDay(day: string, amount: number) {
  return new Date(Date.parse(`${day}T12:00:00Z`) + amount * 86400000)
    .toISOString()
    .slice(0, 10);
}
export function sessionDay(day: string) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    !Number.isFinite(dateAt(day).getTime())
  )
    throw new Error("Invalid session date.");
  if (!day.startsWith(`${CALENDAR_YEAR}-`))
    throw new Error(
      `Trading calendar is verified only for ${CALENDAR_YEAR}. No new swing entry can cross an unverified year.`,
    );
  return isTradingDayIST(dateAt(day));
}
export function nextSession(day: string) {
  for (let i = 1; i <= 14; i++) {
    const next = moveDay(day, i);
    if (sessionDay(next)) return next;
  }
  throw new Error("No verified next trading session.");
}
export function completedSession(now = new Date()) {
  let day = istDateKey(now);
  // Allow publication time; never use today's unfinished daily candle.
  if (sessionDay(day) && getISTMinutes(now) >= 960) return day;
  for (let i = 1; i <= 14; i++) {
    const candidate = moveDay(day, -i);
    if (sessionDay(candidate)) return candidate;
  }
  throw new Error("No verified completed daily session.");
}
export function holdingSessions(entryDay: string) {
  if (!sessionDay(entryDay))
    throw new Error("Entry date is not a regular trading session.");
  const days = [entryDay];
  while (days.length < 5) days.push(nextSession(days.at(-1)!));
  return days;
}

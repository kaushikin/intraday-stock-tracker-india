import { realDate } from "./strictTime";
import { verifiedSession, shiftDate, adjacentSession } from "./tradingCalendar";
import {
  CALENDAR_YEAR,
  getISTMinutes,
  isTradingDayIST,
  istDateKey,
} from "./marketHours";

export const dateAt = (day: string, time = "12:00") =>
  new Date(`${day}T${time}:00+05:30`);
export const moveDay = shiftDate;
export function sessionDay(day: string) {
  if (!realDate(day)) throw Error("Invalid session date.");
  return verifiedSession(day);
}
export function nextSession(day: string) {
  return adjacentSession(day, 1);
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

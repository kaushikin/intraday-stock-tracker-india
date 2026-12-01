import {
  getISTMinutes,
  isFreshSignalWindowOpenIST,
  isIndianMarketOpen,
  istDateKey,
} from "./marketHours";
export type IntradayMode = "INTRADAY" | "AFTERNOON";
export const intradayHours = (mode: IntradayMode) =>
  mode === "AFTERNOON" ? "13:00–14:45" : "09:45–11:15";
// A separate forward-test window, not a claim of validated profitability.
export function intradayWindow(mode: IntradayMode, now: Date) {
  return mode === "INTRADAY"
    ? isFreshSignalWindowOpenIST(now)
    : isIndianMarketOpen(now) &&
        getISTMinutes(now) >= 780 &&
        getISTMinutes(now) < 885;
}
export function intradayExpiry(mode: IntradayMode, confirmation: number) {
  const normal = confirmation + 10 * 60000;
  return new Date(
    mode === "AFTERNOON"
      ? Math.min(
          normal,
          Date.parse(`${istDateKey(new Date(confirmation))}T14:45:00+05:30`),
        )
      : normal,
  ).toISOString();
}

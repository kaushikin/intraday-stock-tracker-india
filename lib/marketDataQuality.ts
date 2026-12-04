import type { CandleData, PriceData } from "@/contexts/AppContext";
import { getISTMinutes, istDateKey, isTradingDayIST } from "./marketHours";

export const BAR_MS = 5 * 60_000;
export const MAX_QUOTE_AGE_MS = 30_000;
export const BAR_PUBLICATION_GRACE_MS = 30_000;
export type CandleAsset = "cash" | "option" | "legacy";
// Dated NSE CAS rules. Cash/index indicators deliberately use the common
// continuous window; auction bars are not interchangeable five-minute trades.
// Sources: NSE CAS FAQ v3 (03-Sep-2026); SEBI 23843/2026 (15-Oct-2026).
export function researchEndMinutes(day: string, asset: CandleAsset = "cash") {
  if (asset === "legacy") return 930;
  if (asset === "option") return day >= "2026-12-07" ? 945 : day >= "2026-08-03" ? 940 : 930;
  return day >= "2026-08-03" && day < "2026-12-07" ? 915 : 930;
}
function sessionEndMinutes(day: string, asset: CandleAsset) {
  if (asset === "legacy") return 930;
  if (asset === "option") return researchEndMinutes(day, asset);
  return day >= "2026-12-07" ? 940 : day >= "2026-08-03" ? 935 : 930;
}

export { exchangeTimestamp } from "./strictTime";
import { exchangeTimestamp, timestampProblem } from "./strictTime";
import { adjacentSession } from "./tradingCalendar";
import { nseCashProblem } from "./nseCashEvidence";

export type CandleQuality = {
  bars: CandleData[];
  errors: string[];
  excludedForming: number;
  excludedOutsideResearch: number;
};
export function validateCandles(
  raw: unknown,
  now = new Date(),
  intervalMinutes = 5,
  asset: CandleAsset = "cash",
): CandleQuality {
  const byTime = new Map<number, CandleData>(),
    errors = new Set<string>();
  let excludedForming = 0;
  if (!Array.isArray(raw))
    return {
      bars: [],
      errors: ["Candle response is not an array."],
      excludedForming,
      excludedOutsideResearch: 0,
    };
  for (const candle of raw) {
    const stamp = exchangeTimestamp(candle?.time);
    if (!stamp) {
      errors.add("Invalid candle timestamp.");
      continue;
    }
    const time = Date.parse(stamp),
      date = new Date(time),
      minutes = getISTMinutes(date);
    if (
      !isTradingDayIST(date) ||
      minutes < 555 ||
      minutes + intervalMinutes > sessionEndMinutes(istDateKey(date), asset) ||
      (minutes - 555) % intervalMinutes !== 0 ||
      date.getUTCSeconds() ||
      date.getUTCMilliseconds()
    ) {
      errors.add(`Candle outside a verified regular interval/session: ${stamp}.`);
      continue;
    }
    if (time > now.getTime() + 5000) {
      errors.add("Candle timestamp is in the future.");
      continue;
    }
    if (time + intervalMinutes * 60000 > now.getTime()) {
      excludedForming++;
      continue;
    }
    const { open, high, low, close, volume } = candle;
    if (
      ![open, high, low, close, volume].every(Number.isFinite) ||
      Math.min(open, high, low, close) <= 0 ||
      volume < 0 ||
      high < Math.max(open, close, low) ||
      low > Math.min(open, close, high)
    ) {
      errors.add("Invalid completed candle OHLC/volume.");
      continue;
    }
    const value = { time: stamp, open, high, low, close, volume },
      previous = byTime.get(time);
    if (previous && JSON.stringify(previous) !== JSON.stringify(value))
      errors.add("Conflicting duplicate completed candle.");
    else byTime.set(time, value);
  }
  const valid = [...byTime.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, c]) => c);
  const bars = valid.filter(c => {
    const date = new Date(c.time);
    return getISTMinutes(date) + intervalMinutes <= researchEndMinutes(istDateKey(date), asset);
  });
  for (let i = 1; i < bars.length; i++)
    // Option premium gaps are not corporate actions. All structural, clock,
    // session and continuity checks still apply to option history.
    if (asset !== "option" && Math.abs(bars[i].open / bars[i - 1].close - 1) > 0.25)
      errors.add(
        "Unexplained price discontinuity; verify corporate actions before reviewing.",
      );
  return { bars, errors: [...errors], excludedForming, excludedOutsideResearch: valid.length - bars.length };
}
// Compatibility callers fail closed; API consumers receive explicit errors via validateCandles.
export function completedCandles(
  raw: CandleData[],
  now = new Date(),
  intervalMinutes = 5,
  asset: CandleAsset = "cash",
): CandleData[] {
  const q = validateCandles(raw, now, intervalMinutes, asset);
  return q.errors.length ? [] : q.bars;
}
export function candleProblem(
  candles: CandleData[],
  now = new Date(),
  minimum = 150,
  asset: CandleAsset = "cash",
): string | null {
  const q = validateCandles(candles, now, 5, asset);
  if (q.errors.length) return q.errors.join(" ");
  if (q.bars.length < minimum)
    return `Need ${minimum} completed bars for indicator warm-up (${q.bars.length} available).`;
  const bars = q.bars,
    latest = bars[bars.length - 1];
  const continuity = candleContinuityProblem(bars, asset);
  if (continuity) return continuity;
  if (istDateKey(new Date(latest.time)) !== istDateKey(now))
    return "Candle data belongs to an earlier session.";
  if (
    now.getTime() - Date.parse(latest.time) - BAR_MS >=
    BAR_MS + BAR_PUBLICATION_GRACE_MS
  )
    return "Latest completed candle is stale.";
  return null;
}
// Independent of quote/session age, so a weekend does not conceal a real hole.
export function candleContinuityProblem(bars: CandleData[], asset: CandleAsset = "cash"): string | null {
  // Check all supplied indicator history, including overnight and holiday transitions.
  for (let i = 1; i < bars.length; i++) {
    const prev = new Date(bars[i - 1].time);
    let expected = prev.getTime() + BAR_MS;
    if (getISTMinutes(prev) === researchEndMinutes(istDateKey(prev), asset) - 5) {
      try {
        expected = Date.parse(
          adjacentSession(istDateKey(prev), 1) + "T09:15:00+05:30",
        );
      } catch (e) {
        return (e as Error).message;
      }
    }
    if (Date.parse(bars[i].time) !== expected)
      return `Required indicator history has missing bars across verified sessions. Expected ${new Date(expected).toISOString()}, received ${bars[i].time}.`;
  }
  return null;
}
export function quoteProblem(
  quote?: PriceData,
  now = new Date(),
): string | null {
  if (!quote || !Number.isFinite(quote.price) || quote.price <= 0)
    return "Quote unavailable.";
  if (quote.qualityErrors?.length) return quote.qualityErrors.join(" ");
  return (
    timestampProblem(quote.exchangeTime, "Exchange quote", now) ||
    timestampProblem(quote.lastUpdated, "Server receipt", now) ||
    (quote.master?.instrumentKind === "CASH" || (quote.exchange === "NSE" && typeof quote.tradingSymbol === "string" && quote.tradingSymbol.endsWith("-EQ"))
      ? nseCashProblem(quote, now) : null)
  );
}
export function brokerCandles(raw: unknown): CandleData[] {
  // Keep malformed rows for the validator; never filter them into an apparently clean series.
  if (!Array.isArray(raw)) throw Error("Candle response is not an array.");
  return raw.map((r) => ({
    time: r?.[0],
    open: r?.[1] == null ? NaN : Number(r[1]),
    high: r?.[2] == null ? NaN : Number(r[2]),
    low: r?.[3] == null ? NaN : Number(r[3]),
    close: r?.[4] == null ? NaN : Number(r[4]),
    volume: r?.[5] == null ? NaN : Number(r[5]),
  }));
}
export function candleRange(now = new Date(), sessions = 7, asset: CandleAsset = "cash") {
  let day = istDateKey(now);
  if (!isTradingDayIST(now) || getISTMinutes(now) < 555)
    day = adjacentSession(day, -1);
  let from = day;
  for (let i = 1; i < sessions; i++) from = adjacentSession(from, -1);
  const end = researchEndMinutes(day, asset), minute = day === istDateKey(now) ? Math.min(getISTMinutes(now), end) : end;
  return {
    fromdate: from + " 09:15",
    todate: day + " " + String(Math.floor(minute / 60)).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0"),
  };
}

export function aggregate15Minutes(candles: CandleData[]): CandleData[] {
  const groups = new Map<number, CandleData[]>();
  for (const candle of candles) {
    const time = Date.parse(candle.time);
    const bucket = time - ((getISTMinutes(new Date(time)) - 555) % 15) * 60_000;
    groups.set(bucket, [...(groups.get(bucket) || []), candle]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a - b)
    .flatMap(([time, group]) => {
      group.sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
      if (
        group.length !== 3 ||
        group.some((c, i) => Date.parse(c.time) !== time + i * BAR_MS)
      )
        return [];
      return [
        {
          time: new Date(time).toISOString(),
          open: group[0].open,
          high: Math.max(...group.map((c) => c.high)),
          low: Math.min(...group.map((c) => c.low)),
          close: group[2].close,
          volume: group.reduce((n, c) => n + c.volume, 0),
        },
      ];
    });
}

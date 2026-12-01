import type { CandleData, PriceData } from "@/contexts/AppContext";
import { addIndicators } from "./technicalIndicators";
import {
  aggregate15Minutes,
  BAR_MS,
  candleProblem,
  completedCandles,
  quoteProblem,
} from "./marketDataQuality";
import { isFreshSignalWindowOpenIST, istDateKey } from "./marketHours";

export const SHORT_VERSION = "intraday-short-pullback-3r-v1";
export type ShortSetup = {
  symbol: string;
  side: "SELL";
  version: typeof SHORT_VERSION;
  barTime: string;
  createdAt: string;
  expiresAt: string;
  entry: number;
  stop: number;
  target: number;
  tickSize: number;
};
export function trendDirection(raw: CandleData[]) {
  const bars = addIndicators(aggregate15Minutes(raw));
  if (bars.length < 100) return "UNKNOWN";
  const last = bars.at(-1)!,
    prior = bars.at(-4)!;
  if (last.close > last.ema20! && last.ema20! > prior.ema20!) return "UP";
  if (last.close < last.ema20! && last.ema20! < prior.ema20!) return "DOWN";
  return "MIXED";
}
// Separate research strategy. It does not create or modify a BUY-only journal setup.
export function findIntradayShortSetup(
  symbol: string,
  raw: CandleData[],
  indexRaw: CandleData[],
  quote: PriceData | undefined,
  now = new Date(),
): { setup?: ShortSetup; reasons: string[]; dataReady: boolean } {
  const fail = (reason: string, dataReady = false) => ({
    reasons: [reason],
    dataReady,
  });
  if (!isFreshSignalWindowOpenIST(now))
    return fail("Short research entries use the 09:45–11:15 IST window.");
  const bars = completedCandles(raw, now),
    index = completedCandles(indexRaw, now);
  const issue =
    candleProblem(bars, now, 300) ||
    candleProblem(index, now, 300) ||
    quoteProblem(quote, now);
  if (issue) return fail(issue);
  if (bars.at(-1)!.time !== index.at(-1)!.time)
    return fail("Stock and Nifty candles are not aligned.");
  const tick = quote?.tickSize || 0;
  if (
    !Number.isFinite(tick) ||
    tick <= 0 ||
    quote?.instrumentAsOf !== istDateKey(now)
  )
    return fail("Current cash instrument and tick size unavailable.");
  const indicators = addIndicators(bars),
    round = (n: number) => Math.round(n * 10000) / 10000;
  for (
    let i = indicators.length - 1;
    i >= Math.max(2, indicators.length - 2);
    i--
  ) {
    const a = indicators[i - 2],
      b = indicators[i - 1],
      c = indicators[i],
      closesAt = Date.parse(c.time) + BAR_MS;
    if (
      now.getTime() >= closesAt + 2 * BAR_MS ||
      !isFreshSignalWindowOpenIST(new Date(closesAt))
    )
      continue;
    if (
      [a, b, c].some((x) => istDateKey(new Date(x.time)) !== istDateKey(now)) ||
      Date.parse(c.time) - Date.parse(b.time) !== BAR_MS ||
      Date.parse(b.time) - Date.parse(a.time) !== BAR_MS
    )
      continue;
    if (
      ![a, b].every(
        (x) => x.vwap !== undefined && x.close < x.vwap && x.close < x.ema20!,
      )
    )
      continue;
    // A pullback up to the average, followed by a bearish close below VWAP and EMA.
    if (
      c.vwap === undefined ||
      c.high < c.ema20! ||
      c.close >= c.ema20! ||
      c.close >= c.vwap ||
      c.close >= c.open
    )
      continue;
    const history = bars.slice(0, i + 1),
      indexHistory = index.filter(
        (x) => Date.parse(x.time) + BAR_MS <= closesAt,
      );
    if (
      trendDirection(history) !== "DOWN" ||
      trendDirection(indexHistory) !== "DOWN"
    )
      return fail(
        "Short setup needs both stock and Nifty in falling 15-minute trends.",
        true,
      );
    const entry = round((Math.ceil(c.low / tick - 1e-7) - 1) * tick),
      stop = round((Math.floor(c.high / tick + 1e-7) + 1) * tick),
      target = round(entry - 3 * (stop - entry));
    if (!(target > 0 && target < entry && entry < stop))
      return fail("Short price levels are invalid.", true);
    const day = istDateKey(now),
      priorDay = history
        .map((x) => istDateKey(new Date(x.time)))
        .filter((d) => d < day)
        .at(-1);
    const lows = [
      Math.min(
        ...history
          .filter((x) => istDateKey(new Date(x.time)) === day)
          .map((x) => x.low),
      ),
    ];
    if (priorDay)
      lows.push(
        Math.min(
          ...history
            .filter((x) => istDateKey(new Date(x.time)) === priorDay)
            .map((x) => x.low),
        ),
      );
    if (lows.some((p) => p < entry && p > target))
      return fail("A session low obstructs the proposed short target.", true);
    if (bars.slice(i + 1).some((x) => x.high >= stop || x.low <= target))
      return fail(
        "Short setup already reached its stop or target. Do not enter late.",
        true,
      );
    return {
      dataReady: true,
      reasons: [],
      setup: {
        symbol,
        side: "SELL",
        version: SHORT_VERSION,
        barTime: c.time,
        createdAt: new Date(closesAt).toISOString(),
        expiresAt: new Date(closesAt + 2 * BAR_MS).toISOString(),
        entry,
        stop,
        target,
        tickSize: tick,
      },
    };
  }
  return fail("No completed bearish pullback-and-rejection setup.", true);
}

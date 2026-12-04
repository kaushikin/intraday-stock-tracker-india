import { exchangeTimestamp } from "./strictTime";
import type { ManualTradePlan } from "./manualTradePlan";
import type { CandleData, PriceData } from "@/contexts/AppContext";
import {
  completedSession,
  dateAt,
  holdingSessions,
  moveDay,
  nextSession,
  sessionDay,
} from "./swingCalendar";
import { getISTMinutes, isIndianMarketOpen, istDateKey } from "./marketHours";
import { quoteProblem } from "./marketDataQuality";
import { estimateDeliveryCharges } from "./deliveryCharges";
import { calendarFor } from "./tradingCalendar";

export const SWING_VERSION = "daily-pullback-delivery-v1";
export const SWING_RULES = Object.freeze({
  risk: 50,
  cash: 9500,
  purchase: 5000,
  minNetRR: 1.2,
  history: 80,
});
export type DailyBar = CandleData & { day: string };
export type SwingSetup = {
  id: string;
  version: typeof SWING_VERSION;
  symbol: string;
  day: string;
  validOn: string;
  trigger: number;
  stop: number;
  target: number;
  tick: number;
  atr: number;
  close: number;
};
export type SwingPlan = {
  entry: number;
  quantity: number;
  atStop: ReturnType<typeof estimateDeliveryCharges>;
  atTarget: ReturnType<typeof estimateDeliveryCharges>;
  fees: number;
  reserve: number;
  risk: number;
  reward: number;
  netRR: number;
  cashRequired: number;
  extraCharges: number;
};
export type SwingResult = {
  symbol: string;
  status: "WATCH" | "REVIEW" | "SKIP" | "DATA";
  reasons: string[];
  passed: string[];
  setup?: SwingSetup;
  plan?: SwingPlan;
  day?: string;
  close?: number;
  reviewPlan?: ManualTradePlan;
  chart?: CandleData[];
};

export function normalizeDaily(raw: unknown, now = new Date()): DailyBar[] {
  return normalizeDailyWithEvidence(raw, now).bars;
}
export function normalizeDailyWithEvidence(raw: unknown, now = new Date()): { bars: DailyBar[]; excludedSessions: string[] } {
  if (!Array.isArray(raw)) throw new Error("Daily history is missing.");
  const expected = completedSession(now),
    days = new Set<string>();
  const result: DailyBar[] = [];
  for (const item of raw) {
    const obj = Array.isArray(item)
      ? {
          time: item[0],
          open: item[1],
          high: item[2],
          low: item[3],
          close: item[4],
          volume: item[5],
        }
      : item;
    if (!obj || typeof obj.time !== "string" || !exchangeTimestamp(obj.time))
      throw new Error("Daily history has an invalid timestamp.");
    const day = istDateKey(new Date(exchangeTimestamp(obj.time)!));
    // Old warm-up dates outside the verified calendar are not silently classified as sessions.
    if (day > expected) continue;
    if (!sessionDay(day) && !calendarFor(day)?.excludedSpecialSessions.includes(day))
      throw Error(`Daily candle outside a verified regular session: ${day}.`);
    const values = [obj.open, obj.high, obj.low, obj.close, obj.volume].map(
      Number,
    );
    const [open, high, low, close, volume] = values;
    if (
      !values.every(Number.isFinite) ||
      low <= 0 ||
      volume < 0 ||
      high < Math.max(open, close) ||
      low > Math.min(open, close)
    )
      throw new Error(
        "Daily history contains duplicate dates or invalid prices/volume.",
      );
    const previous = result.find((r) => r.day === day);
    if (previous) {
      if (
        [
          previous.open,
          previous.high,
          previous.low,
          previous.close,
          previous.volume,
        ].every((v, i) => v === values[i])
      )
        continue;
      throw Error("Conflicting duplicate daily candle.");
    }
    days.add(day);
    result.push({
      day,
      time: dateAt(day, "09:15").toISOString(),
      open,
      high,
      low,
      close,
      volume,
    });
  }
  const sorted = result.sort((a, b) => a.day.localeCompare(b.day));
  // Validate OHLC, volume and duplicates before excluding a reviewed special
  // session. No other weekend/holiday, malformed row or missing day is excused.
  const excludedSessions = sorted.filter(b => calendarFor(b.day)?.excludedSpecialSessions.includes(b.day)).map(b => b.day);
  return { bars: sorted.filter(b => !excludedSessions.includes(b.day)), excludedSessions };
}
export function dailyProblem(bars: DailyBar[], now = new Date()) {
  if (bars.length < SWING_RULES.history)
    return `Need ${SWING_RULES.history} completed daily sessions; received ${bars.length}.`;
  const expected = completedSession(now);
  if (bars.at(-1)!.day !== expected)
    return `Daily data is not current: need completed session ${expected}.`;
  const recent = bars.slice(-SWING_RULES.history);
  for (let i = 1; i < recent.length; i++) {
    if (nextSession(recent[i - 1].day) !== recent[i].day)
      return "Daily history has missing sessions. Recheck the feed.";
    if (Math.abs(recent[i].open / recent[i - 1].close - 1) > 0.25)
      return "Large price discontinuity: verify corporate actions and adjusted history before using this chart.";
  }
  return "";
}
function ema(values: number[], period: number) {
  let n = values[0];
  return values.map(
    (v) => (n = v * (2 / (period + 1)) + n * (1 - 2 / (period + 1))),
  );
}
const tickUp = (price: number, tick: number) =>
  Math.ceil((price - 1e-8) / tick) * tick;
const tickDown = (price: number, tick: number) =>
  Math.floor((price + 1e-8) / tick) * tick;
export function sizeSwing(
  setup: SwingSetup,
  entry: number,
  risk = 50,
  cash = 9500,
  spread = 0,
  extraCharges = 0,
): { plan?: SwingPlan; reasons: string[] } {
  if (
    ![entry, risk, cash, spread, extraCharges].every(Number.isFinite) ||
    entry <= setup.stop ||
    entry >= setup.target ||
    risk <= 0 ||
    cash <= 0 ||
    spread < 0 ||
    extraCharges < 0
  )
    return { reasons: ["Entry, available cash or risk budget is invalid."] };
  const maximum = Math.floor(Math.min(cash, SWING_RULES.purchase) / entry);
  if (maximum > 100000)
    return { reasons: ["Quantity exceeds the supported range."] };
  let fitsRisk = false;
  for (let quantity = maximum; quantity >= 1; quantity--) {
    const atStop = estimateDeliveryCharges(entry, setup.stop, quantity),
      atTarget = estimateDeliveryCharges(entry, setup.target, quantity);
    const fees = Math.max(atStop.total, atTarget.total) + 1 + extraCharges;
    const reserve = Math.max(
      5,
      2 * spread * quantity,
      2 * setup.tick * quantity,
    );
    const loss = (entry - setup.stop) * quantity + fees + reserve;
    const reward = (setup.target - entry) * quantity - fees - reserve;
    const cashRequired = entry * quantity + fees + reserve;
    if (
      loss <= Math.min(50, risk) + 1e-8 &&
      cashRequired <= Math.min(9500, cash) + 1e-8
    ) {
      fitsRisk = true;
      if (reward / loss >= SWING_RULES.minNetRR)
        return {
          plan: {
            entry,
            quantity,
            atStop,
            atTarget,
            fees,
            reserve,
            risk: loss,
            reward,
            netRR: reward / loss,
            cashRequired,
            extraCharges,
          },
          reasons: [],
        };
    }
  }
  return {
    reasons: [
      fitsRisk
        ? "Delivery fees leave too little net reward: below 1.2 times planned risk."
        : "No whole-share quantity fits available cash and the ₹50 planned-risk ceiling after delivery fees and reserves.",
    ],
  };
}

export function screenSwing(
  symbol: string,
  bars: DailyBar[],
  index: DailyBar[],
  tick: number,
  now = new Date(),
): SwingResult {
  const result: SwingResult = {
    symbol,
    status: "DATA",
    reasons: [],
    passed: [],
    day: bars.at(-1)?.day,
    close: bars.at(-1)?.close,
  };
  try {
    const problem = dailyProblem(bars, now) || dailyProblem(index, now);
    if (problem) return { ...result, reasons: [problem] };
    if (!Number.isFinite(tick) || tick <= 0)
      return {
        ...result,
        reasons: ["Current share tick size is unavailable."],
      };
    result.chart = bars
      .slice(-60)
      .map(({ time, open, high, low, close, volume }) => ({
        time,
        open,
        high,
        low,
        close,
        volume,
      }));
    const validOn = nextSession(bars.at(-1)!.day);
    holdingSessions(validOn);
    const close = bars.map((b) => b.close),
      e20 = ema(close, 20),
      e50 = ema(close, 50),
      last = bars.at(-1)!;
    const nc = index.map((b) => b.close),
      n20 = ema(nc, 20).at(-1)!,
      n50 = ema(nc, 50).at(-1)!;
    const failures: string[] = [],
      passed: string[] = [];
    const check = (ok: boolean, yes: string, no: string) =>
      (ok ? passed : failures).push(ok ? yes : no);
    check(
      last.close > e20.at(-1)! &&
        e20.at(-1)! > e50.at(-1)! &&
        e50.at(-1)! > e50.at(-6)!,
      "Share is above rising daily trend averages.",
      "Daily share trend does not meet the upward-trend rule.",
    );
    check(
      nc.at(-1)! > n20 && n20 > n50,
      "Nifty daily trend supports long setups.",
      "Nifty daily trend does not support this long setup.",
    );
    check(
      bars.slice(-3).some((b, i) => b.low <= e20[e20.length - 3 + i] * 1.005) &&
        Math.min(...bars.slice(-3).map((b) => b.low)) > e50.at(-1)!,
      "Recent pullback reached the 20-day trend area without breaking the 50-day trend.",
      "No controlled three-session pullback near the 20-day trend area.",
    );
    check(
      last.close > last.open && last.close > bars.at(-2)!.close,
      "Latest completed day shows a recovery.",
      "Latest completed day has not confirmed a recovery.",
    );
    const volumeAverage =
      bars.slice(-21, -1).reduce((n, b) => n + b.volume, 0) / 20;
    check(
      volumeAverage > 0 && last.volume >= volumeAverage,
      "Recovery volume meets the prior 20-session average.",
      "Recovery volume is below the prior 20-session average.",
    );
    const atr =
      bars.slice(-14).reduce((n, b, i) => {
        const prev = bars[bars.length - 15 + i].close;
        return (
          n +
          Math.max(
            b.high - b.low,
            Math.abs(b.high - prev),
            Math.abs(b.low - prev),
          )
        );
      }, 0) / 14;
    const trigger = tickUp(last.high + tick, tick),
      stop = tickDown(
        Math.min(...bars.slice(-3).map((b) => b.low)) - tick,
        tick,
      );
    const prior = bars.slice(-60, -3);
    const peaks = prior.filter(
      (b, i) =>
        i > 0 &&
        i < prior.length - 1 &&
        b.high >= prior[i - 1].high &&
        b.high >= prior[i + 1].high &&
        b.high > trigger + tick,
    );
    const resistance = peaks.length
      ? Math.min(...peaks.map((b) => b.high))
      : trigger;
    const target = tickDown(
      Math.min(resistance - tick, trigger + 3 * atr),
      tick,
    );
    check(
      stop > 0 && trigger - stop <= 1.5 * atr,
      "Stop distance fits the daily volatility rule.",
      "Required stop is too wide for this daily setup.",
    );
    check(
      target - trigger >= 2 * (trigger - stop),
      "Nearest prior daily resistance leaves at least twice the price risk before costs.",
      "Nearby resistance leaves insufficient room, or a prior target level could not be established.",
    );
    // A valid chart still yields reference levels when qualification or sizing fails.
    // Keep these separate from setup/plan, which authorize only the rule-based journal.
    result.reviewPlan = {
      version: 1,
      symbol,
      mode: "SWING",
      asOf: last.time,
      entry: trigger,
      stop,
      target:
        target > trigger
          ? target
          : tickUp(trigger + 2 * (trigger - stop), tick),
      tick,
      ...(peaks.length ? { resistance } : {}),
      basis:
        target > trigger
          ? "Entry one tick above the completed daily high; stop below the last three daily lows. Target uses the nearest prior resistance, capped at three daily volatility units. Rule failures remain visible."
          : "Entry one tick above the completed daily high; stop below the last three daily lows. No prior resistance target was established. The displayed target is a calculated 2R scenario, not a price forecast.",
    };
    if (failures.length)
      return { ...result, status: "SKIP", reasons: failures, passed };
    const setup: SwingSetup = {
      id: `${SWING_VERSION}:${symbol}:${last.day}`,
      version: SWING_VERSION,
      symbol,
      day: last.day,
      validOn,
      trigger,
      stop,
      target,
      tick,
      atr,
      close: last.close,
    };
    const sizing = sizeSwing(setup, trigger);
    if (!sizing.plan)
      return {
        ...result,
        status: "SKIP",
        setup,
        passed,
        reasons: sizing.reasons,
      };
    return {
      ...result,
      status: "WATCH",
      setup,
      plan: sizing.plan,
      passed,
      reasons: [
        `Daily setup passes. Watch for the entry trigger on ${validOn}; fresh quote and manual event/fee checks are still required.`,
      ],
    };
  } catch (e) {
    return {
      ...result,
      reasons: [
        e instanceof Error ? e.message : "Daily setup could not be evaluated.",
      ],
    };
  }
}

export function reviewSwingQuote(
  setup: SwingSetup,
  quote: PriceData | undefined,
  now = new Date(),
  risk = 50,
  cash = 9500,
  extraCharges = 0,
) {
  const reasons: string[] = [];
  if (!isIndianMarketOpen(now) || getISTMinutes(now) >= 920)
    reasons.push(
      "New swing paper entries require an open regular session before 15:20 IST.",
    );
  if (setup.validOn !== istDateKey(now))
    reasons.push(
      `This setup is valid only on ${setup.validOn}. Run a new daily scan when it expires.`,
    );
  const issue = quoteProblem(quote, now);
  if (issue) reasons.push(issue);
  if (
    quote?.instrumentAsOf !== istDateKey(now) ||
    quote?.tickSize !== setup.tick
  )
    reasons.push("Instrument details need refreshing.");
  const ask = quote?.ask || 0,
    bid = quote?.bid || 0,
    distance = setup.trigger - setup.stop;
  if (!(ask > 0 && bid > 0 && ask >= bid))
    reasons.push("Executable bid and ask are missing.");
  if (ask < setup.trigger)
    reasons.push("Waiting for price to reach the entry trigger.");
  if (ask > setup.trigger + distance * 0.1)
    reasons.push(
      "Price has moved too far above the trigger. Do not chase the gap.",
    );
  if (ask - bid > distance * 0.1)
    reasons.push("Spread is too wide for this setup.");
  const sized = sizeSwing(
    setup,
    ask,
    risk,
    cash,
    Math.max(0, ask - bid),
    extraCharges,
  );
  reasons.push(...sized.reasons);
  if (
    sized.plan &&
    (!Number.isFinite(quote?.askQuantity) ||
      quote!.askQuantity! < sized.plan.quantity)
  )
    reasons.push("Displayed ask quantity cannot cover the paper position.");
  return {
    reasons: [...new Set(reasons)],
    plan: sized.plan,
    allowed: reasons.length === 0,
  };
}

import { cashDataProblem } from "./reviewDataStatus";
import { exchangeTimestamp } from "./strictTime";
import type { CandleData, PriceData } from "@/contexts/AppContext";
import {
  completedCandles,
  candleProblem,
  BAR_MS,
  BAR_PUBLICATION_GRACE_MS,
  validateCandles,
} from "./marketDataQuality";
import { findScanner3RSetup, findAfternoonSetup } from "./paperStrategy";
import { findIntradayShortSetup, trendDirection } from "./intradayShort";
import { intradayReferencePlan, type ManualTradePlan } from "./manualTradePlan";
import { isIndianMarketOpen, getISTMinutes, istDateKey } from "./marketHours";
import { completedSession } from "./swingCalendar";
import type { SwingResult } from "./swingStrategy";

import {
  intradayWindow,
  intradayHours,
  type IntradayMode,
} from "./intradaySession";

export type PlanEvidence = {
  qualified: boolean;
  reasons: string[];
  passed: string[];
  checkedAt: string;
  dataProblem?: string;
  candleTime?: string;
  expiresAt?: string;
  validOn?: string;
};
export function intradayPlanDetails(
  symbol: string,
  raw: CandleData[],
  indexRaw: CandleData[],
  quote: PriceData | undefined,
  at: Date,
  errors: string[] = [],
  mode: IntradayMode = "INTRADAY",
) {
  errors = [
    ...errors,
    ...validateCandles(raw, at).errors,
    ...validateCandles(indexRaw, at).errors.map((e) => "NIFTY: " + e),
  ];
  const candles = completedCandles(raw, at),
    index = completedCandles(indexRaw, at);
  const buy = (mode === "AFTERNOON" ? findAfternoonSetup : findScanner3RSetup)(
      symbol,
      raw,
      indexRaw,
      quote,
      at,
    ),
    short = findIntradayShortSetup(symbol, raw, indexRaw, quote, at, mode);
  const found = errors.length ? undefined : buy.setup || short.setup;
  const stockTrend = trendDirection(candles),
    indexTrend = trendDirection(index);
  const side =
    found?.side ||
    (stockTrend === "DOWN" && indexTrend === "DOWN" ? "SELL" : "BUY");
  const reference = intradayReferencePlan(symbol, raw, quote, at, side, mode);
  const plan: ManualTradePlan | undefined = found
    ? {
        version: 1,
        symbol,
        mode,
        side,
        asOf: found.barTime,
        entry: found.entry,
        stop: found.stop,
        target: found.target,
        tick: found.tickSize,
        basis:
          side === "SELL"
            ? "Qualified bearish pattern: entry below the rejection candle, stop above it, calculated 3R buy-back target. Fresh quote, depth and costs still need to pass."
            : "Qualified bullish pattern: entry above the recovery candle, stop below it, calculated 3R target. Fresh quote, depth and costs still need to pass.",
      }
    : reference;
  const evidence: PlanEvidence = {
    qualified: !!found,
    checkedAt: at.toISOString(),
    candleTime: candles.at(-1)?.time,
    dataProblem:
      errors[0] ||
      candleProblem(raw, at, 300) ||
      (candleProblem(indexRaw, at, 300)
        ? "NIFTY: " + candleProblem(indexRaw, at, 300)
        : undefined),
    reasons: errors.length
      ? errors
      : found
        ? []
        : [
            `Buy check: ${buy.reasons.join(" ")}`,
            `Short check: ${short.reasons.join(" ")}`,
          ],
    passed: [
      `Stock 15-minute trend: ${stockTrend.toLowerCase()}. Nifty: ${indexTrend.toLowerCase()}.`,
      ...(found
        ? ["Completed pullback pattern and session target-room checks passed."]
        : []),
    ],
    ...(found ? { expiresAt: found.expiresAt } : {}),
  };
  const prior = candles.slice(-21, -1),
    mean = prior.reduce((n, b) => n + b.volume, 0) / prior.length;
  if (prior.length === 20 && mean > 0)
    evidence.passed.push(
      `Latest bar volume is ${(candles.at(-1)!.volume / mean).toFixed(2)}× the previous 20-bar average (context only).`,
    );
  return { plan, candles, evidence };
}
export function swingEvidence(
  result: SwingResult,
  checkedAt: string,
): PlanEvidence {
  return {
    qualified: !!result.setup,
    reasons: result.setup ? [] : result.reasons,
    passed: result.passed,
    checkedAt,
    candleTime: result.chart?.at(-1)?.time,
    dataProblem:
      result.status === "DATA"
        ? result.reasons.join(" ") || "Daily history missing."
        : undefined,
    validOn: result.setup?.validOn,
  };
}
export function planDataProblem(
  plan: ManualTradePlan,
  evidence: PlanEvidence | undefined,
  quote: PriceData | undefined,
  now: Date,
  referenceOnly = false,
): string | null {
  const quoteIssue = cashDataProblem(quote, now, referenceOnly);
  if (quoteIssue) return quoteIssue;
  if (!evidence) return "Chart review missing. Recheck data.";
  if (evidence.dataProblem) return evidence.dataProblem;
  const stamp = exchangeTimestamp(evidence.candleTime || plan.asOf);
  if (!stamp) return "Completed candle timestamp invalid.";
  try {
    if (plan.mode === "SWING") {
      if (istDateKey(new Date(stamp)) !== completedSession(now))
        return "Daily candle is stale. Recheck the latest completed session.";
    } else if (
      istDateKey(new Date(stamp)) !== istDateKey(now) ||
      now.getTime() - Date.parse(stamp) - BAR_MS >=
        BAR_MS + BAR_PUBLICATION_GRACE_MS
    ) {
      return "Latest completed candle is stale. Recheck data.";
    }
  } catch (e) {
    return (e as Error).message;
  }
  return null;
}
export type PlanCheck = { label: string; ok: boolean; detail: string };
export function assessPlan(
  plan: ManualTradePlan,
  evidence: PlanEvidence | undefined,
  quote: PriceData | undefined,
  now: Date,
  quantity: number,
  netReward: number | undefined,
  referenceOnly = false,
  edited = false,
  totalLoss?: number,
) {
  const side = plan.side || "BUY",
    checks: PlanCheck[] = [];
  const check = (label: string, ok: boolean, detail: string) =>
    checks.push({ label, ok, detail });
  const open =
    plan.mode !== "SWING"
      ? intradayWindow(plan.mode, now)
      : isIndianMarketOpen(now) && getISTMinutes(now) < 920;
  check(
    "Entry window",
    open,
    plan.mode !== "SWING"
      ? `${intradayHours(plan.mode)} IST, same-day paper research.`
      : "Regular session before 15:20 IST.",
  );
  const problem = planDataProblem(plan, evidence, quote, now, referenceOnly);
  check(
    "Fresh quote",
    !problem && !referenceOnly,
    referenceOnly
      ? "Saved, cancelled or recheck in progress."
      : problem || "Exchange and receipt timestamps are within 30 seconds.",
  );
  check(
    "Chart setup",
    !!evidence?.qualified && !edited,
    edited
      ? "Edited levels are your own scenario; the strategy has not validated them."
      : evidence?.qualified
        ? "The directional chart rules passed."
        : evidence?.reasons.join(" ") ||
          "Recheck this share to evaluate its chart rules.",
  );
  let valid = false;
  try {
    valid =
      plan.mode !== "SWING"
        ? !!evidence?.expiresAt &&
          Date.parse(exchangeTimestamp(plan.asOf) || "") <= now.getTime() &&
          now.getTime() <
            Date.parse(exchangeTimestamp(evidence.expiresAt) || "") &&
          istDateKey(new Date(plan.asOf)) === istDateKey(now)
        : !!evidence?.validOn &&
          evidence.validOn === istDateKey(now) &&
          istDateKey(new Date(plan.asOf)) === completedSession(now);
  } catch {
    valid = false;
  }
  check(
    "Plan validity",
    valid,
    plan.mode !== "SWING"
      ? "The pattern expires two bars after confirmation."
      : `Uses a completed daily candle; valid session ${evidence?.validOn || "not established"}.`,
  );
  check(
    "Instrument",
    quote?.instrumentAsOf === istDateKey(now) && quote?.tickSize === plan.tick,
    "Today’s provider instrument and tick size must match the plan; fetch date is not independent exchange verification.",
  );
  const bid = quote?.bid || 0,
    ask = quote?.ask || 0,
    distance = Math.abs(plan.entry - plan.stop),
    price = side === "SELL" ? bid : ask;
  const book =
    bid > 0 && ask >= bid && Number.isFinite(bid) && Number.isFinite(ask);
  check(
    "Bid / ask",
    book,
    book
      ? `Bid ₹${bid.toFixed(2)} · Ask ₹${ask.toFixed(2)}.`
      : "Executable bid and ask are missing.",
  );
  const trigger =
    book && (side === "SELL" ? price <= plan.entry : price >= plan.entry);
  check(
    "Entry trigger",
    trigger,
    side === "SELL"
      ? `Sell/short only at or below ₹${plan.entry.toFixed(2)}.`
      : `Buy only at or above ₹${plan.entry.toFixed(2)}.`,
  );
  const notLate =
    book &&
    (side === "SELL"
      ? price >= plan.entry - distance * 0.1 && price > plan.target
      : price <= plan.entry + distance * 0.1 && price < plan.target);
  check(
    "Do not chase",
    notLate,
    "Entry must stay within 10% of the stop distance beyond the trigger.",
  );
  check(
    "Spread",
    book && ask - bid <= distance * 0.1,
    book
      ? `Spread ₹${(ask - bid).toFixed(2)}; maximum ₹${(distance * 0.1).toFixed(2)}.`
      : "Recheck the bid/ask spread.",
  );
  const depth = side === "SELL" ? quote?.bidQuantity : quote?.askQuantity;
  check(
    "Available depth",
    Number.isFinite(depth) && Number(depth) >= quantity && quantity >= 1,
    `${side === "SELL" ? "Bid" : "Ask"} depth: ${Number.isFinite(depth) ? depth : "unavailable"} shares; your quantity: ${quantity}.`,
  );
  check(
    "After-cost target",
    netReward !== undefined && Number.isFinite(netReward) && netReward > 0,
    netReward === undefined
      ? "Complete the calculator."
      : `Estimated net target result ₹${netReward.toFixed(2)}.`,
  );
  check(
    "After-cost reward / risk",
    Number.isFinite(netReward) &&
      Number.isFinite(totalLoss) &&
      Number(totalLoss) > 0 &&
      Number(netReward) > Number(totalLoss),
    totalLoss === undefined || netReward === undefined
      ? "Enter quantity and costs to compare net gain with total planned loss."
      : `Net target ₹${netReward.toFixed(2)} versus total planned loss ₹${totalLoss.toFixed(2)}. Net reward must exceed loss; do not enlarge quantity or move the stop just to pass.`,
  );
  const pass = checks.every((c) => c.ok),
    needsData = open && (!!problem || referenceOnly || !book);
  return {
    action: pass
      ? side === "SELL"
        ? "SELL / SHORT SETUP"
        : "BUY SETUP"
      : needsData
        ? "RECHECK DATA"
        : "WAIT",
    checks,
    pass,
    headline: pass
      ? "Chart and quote checks pass for paper review. Verify events and broker availability."
      : checks
          .filter((c) => !c.ok)
          .slice(0, 2)
          .map((c) => `${c.label}: ${c.detail}`)
          .join(" "),
  };
}

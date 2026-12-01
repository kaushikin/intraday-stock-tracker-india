import type { PriceData } from "@/contexts/AppContext";
import type { ManualTradePlan } from "./manualTradePlan";
import { assessPlan, type PlanEvidence } from "./planAssessment";
import { isIndianMarketOpen, getISTMinutes, istDateKey } from "./marketHours";

import { intradayWindow } from "./intradaySession";
export type RadarMode = "INTRADAY" | "AFTERNOON" | "SWING";
export type RadarCandidate = {
  id: string;
  symbol: string;
  side: "BUY" | "SELL";
  mode: RadarMode;
  entry: number;
  stop: number;
  target: number;
  checkedAt: string;
  expiresAt: string;
  reason: string;
};
export function radarWindow(mode: RadarMode, now = new Date()) {
  return mode !== "SWING"
    ? intradayWindow(mode, now)
    : isIndianMarketOpen(now) && getISTMinutes(now) < 920;
}
// A radar candidate is a verified chart pattern to review, not an entry approval.
// Quantity, net costs and the trigger are explicitly left to the review screen.
export function radarCandidate(
  plan: ManualTradePlan | undefined,
  evidence: PlanEvidence | undefined,
  quote: PriceData | undefined,
  now: Date,
): RadarCandidate | null {
  if (!plan || !evidence?.qualified || !radarWindow(plan.mode, now))
    return null;
  const assessment = assessPlan(plan, evidence, quote, now, 1, undefined);
  const required = [
    "Entry window",
    "Fresh quote",
    "Chart setup",
    "Plan validity",
    "Instrument",
    "Bid / ask",
    "Do not chase",
    "Spread",
    "Available depth",
  ];
  if (assessment.checks.some((c) => required.includes(c.label) && !c.ok))
    return null;
  const expiry =
    plan.mode !== "SWING"
      ? evidence.expiresAt!
      : `${evidence.validOn}T15:20:00+05:30`;
  return {
    id: `${plan.mode}:${plan.symbol}:${plan.side || "BUY"}:${plan.asOf}`,
    symbol: plan.symbol,
    side: plan.side || "BUY",
    mode: plan.mode,
    entry: plan.entry,
    stop: plan.stop,
    target: plan.target,
    checkedAt: now.toISOString(),
    expiresAt: expiry,
    reason: `${plan.side === "SELL" ? "Bearish" : "Bullish"} pattern and fresh quote checks passed. ${assessment.checks.find((c) => c.label === "Entry trigger")?.ok ? "Trigger reached; recheck before acting." : "Waiting for the entry trigger."} Choose quantity and check costs.`,
  };
}
export const RADAR_SEEN_KEY = "stock_radar_seen_v1";
export function unseenRadar(
  candidates: RadarCandidate[],
  raw: string | null,
  now: Date,
) {
  let seen: Record<string, string> = {};
  try {
    const value = JSON.parse(raw || "{}");
    if (value && typeof value === "object" && !Array.isArray(value))
      for (const [id, day] of Object.entries(value))
        if (typeof day === "string" && day === istDateKey(now)) seen[id] = day;
  } catch {
    /* unreadable alert history must not touch other app data */
  }
  const fresh = candidates.filter(
    (c) =>
      !seen[c.id] &&
      Date.parse(c.expiresAt) > now.getTime() &&
      now.getTime() - Date.parse(c.checkedAt) <= 30000 &&
      Date.parse(c.checkedAt) <= now.getTime() + 5000,
  );
  for (const c of fresh) seen[c.id] = istDateKey(now);
  return { fresh, saved: JSON.stringify(seen) };
}
export function scanDelay(mode: RadarMode, failed: boolean) {
  return (mode === "SWING" ? 15 : failed ? 10 : 5) * 60000;
}

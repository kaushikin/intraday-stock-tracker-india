import type { CandleData } from "@/contexts/AppContext";
import { validManualPlan, type ManualTradePlan } from "./manualTradePlan";

export type ReviewMode = "INTRADAY" | "AFTERNOON" | "SWING";
export const REVIEW_LIMIT = 5;
export const reviewKey = (mode: ReviewMode) =>
  `my_review_list_${mode.toLowerCase()}_v1`;
export type ReviewSnapshot = {
  plan: ManualTradePlan;
  candles: CandleData[];
  checkedAt: string;
};
export type ReviewItem = {
  symbol: string;
  name: string;
  savedAt: string;
  snapshot?: ReviewSnapshot;
};
export type ReviewList = { version: 1; mode: ReviewMode; items: ReviewItem[] };
export const emptyReviewList = (mode: ReviewMode): ReviewList => ({
  version: 1,
  mode,
  items: [],
});
const symbolOK = (s: unknown) =>
  typeof s === "string" && /^[A-Z0-9][A-Z0-9&.-]{0,29}$/.test(s);
const dateOK = (s: unknown) =>
  typeof s === "string" && Number.isFinite(Date.parse(s));
export function validChartBars(bars: unknown): bars is CandleData[] {
  return (
    Array.isArray(bars) &&
    bars.length <= 80 &&
    bars.every(
      (b, i) =>
        b &&
        dateOK(b.time) &&
        [b.open, b.high, b.low, b.close, b.volume].every(Number.isFinite) &&
        Math.min(b.open, b.high, b.low, b.close) > 0 &&
        b.volume >= 0 &&
        b.high >= Math.max(b.open, b.close, b.low) &&
        b.low <= Math.min(b.open, b.close, b.high) &&
        (!i || Date.parse(b.time) > Date.parse(bars[i - 1].time)),
    )
  );
}
export function reviewSnapshot(
  plan: ManualTradePlan | undefined,
  bars: CandleData[],
  checkedAt: string,
): ReviewSnapshot | undefined {
  if (!validManualPlan(plan) || !dateOK(checkedAt)) return;
  const candles = bars
    .slice(-60)
    .map(({ time, open, high, low, close, volume }) => ({
      time,
      open,
      high,
      low,
      close,
      volume,
    }));
  if (
    !validChartBars(candles) ||
    candles.some((b) => Date.parse(b.time) > Date.parse(checkedAt))
  )
    return;
  return { plan, candles, checkedAt };
}
export function parseReviewList(
  raw: string | null,
  mode: ReviewMode,
): ReviewList {
  if (!raw) return emptyReviewList(mode);
  if (raw.length > 350000)
    throw Error("Saved review list is too large. Your journals are separate.");
  const list = JSON.parse(raw) as ReviewList;
  const bad = () => {
    throw Error(
      "Saved review list could not be read. It has not been overwritten; your journals are separate.",
    );
  };
  if (
    !list ||
    list.version !== 1 ||
    list.mode !== mode ||
    !Array.isArray(list.items) ||
    list.items.length > REVIEW_LIMIT
  )
    return bad();
  const seen = new Set<string>();
  for (const item of list.items) {
    if (
      !item ||
      !symbolOK(item.symbol) ||
      seen.has(item.symbol) ||
      typeof item.name !== "string" ||
      item.name.length > 160 ||
      !dateOK(item.savedAt)
    )
      return bad();
    seen.add(item.symbol);
    const s = item.snapshot;
    if (
      s &&
      (!validManualPlan(s.plan) ||
        s.plan.mode !== mode ||
        s.plan.symbol !== item.symbol ||
        !dateOK(s.checkedAt) ||
        !validChartBars(s.candles) ||
        s.candles.some((b) => Date.parse(b.time) > Date.parse(s.checkedAt)))
    )
      return bad();
  }
  return list;
}
export function addReviewItem(list: ReviewList, item: ReviewItem): ReviewList {
  if (list.items.some((i) => i.symbol === item.symbol)) return list;
  if (list.items.length >= REVIEW_LIMIT)
    throw Error("Five shares are saved. Remove one before adding another.");
  return parseReviewList(
    JSON.stringify({ ...list, items: [...list.items, item] }),
    list.mode,
  );
}
export function removeReviewItem(list: ReviewList, symbol: string): ReviewList {
  return { ...list, items: list.items.filter((i) => i.symbol !== symbol) };
}

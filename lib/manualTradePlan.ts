import type { CandleData, PriceData } from "@/contexts/AppContext";
import { completedCandles, BAR_MS } from "./marketDataQuality";
import { istDateKey } from "./marketHours";
import { estimateCashCharges, CHARGE_SCHEDULE } from "./brokerCharges";
import { estimateDeliveryCharges } from "./deliveryCharges";

export type ManualTradePlan = {
  version: 1;
  symbol: string;
  mode: "INTRADAY" | "SWING";
  asOf: string;
  entry: number;
  stop: number;
  target: number;
  tick: number;
  resistance?: number;
  basis: string;
};

export function validManualPlan(value: unknown): value is ManualTradePlan {
  const p = value as ManualTradePlan;
  return (
    !!p &&
    p.version === 1 &&
    /^[A-Z0-9][A-Z0-9&.-]{0,29}$/.test(p.symbol) &&
    ["INTRADAY", "SWING"].includes(p.mode) &&
    Number.isFinite(Date.parse(p.asOf)) &&
    [p.entry, p.stop, p.target, p.tick].every(
      (n) => Number.isFinite(n) && n > 0,
    ) &&
    p.entry > p.stop &&
    p.target > p.entry &&
    (p.resistance === undefined ||
      (Number.isFinite(p.resistance) && p.resistance > p.entry)) &&
    typeof p.basis === "string" &&
    p.basis.length <= 1000
  );
}

// Produces a chart reference even when a risk-budget screen rejects the share.
// It never changes the scanner's qualification or creates a journal entry.
export function intradayReferencePlan(
  symbol: string,
  raw: CandleData[],
  quote: PriceData | undefined,
  now = new Date(),
): ManualTradePlan | undefined {
  const tick = quote?.tickSize;
  if (!tick || !Number.isFinite(tick) || tick <= 0) return;
  const bars = completedCandles(raw, now),
    last = bars.at(-1),
    recent = bars.slice(-3);
  if (
    !last ||
    recent.length !== 3 ||
    recent.some(
      (b, i) =>
        istDateKey(new Date(b.time)) !== istDateKey(new Date(last.time)) ||
        (i > 0 &&
          Date.parse(b.time) - Date.parse(recent[i - 1].time) !== BAR_MS),
    )
  )
    return;
  const up = (n: number) =>
    Math.round(Math.ceil(n / tick - 1e-8) * tick * 10000) / 10000;
  const down = (n: number) =>
    Math.round(Math.floor(n / tick + 1e-8) * tick * 10000) / 10000;
  const entry = up(last.high + tick),
    stop = down(Math.min(...recent.map((b) => b.low)) - tick);
  const target = up(entry + 3 * (entry - stop));
  const earlierHighs = bars
    .slice(-63, -3)
    .filter((b) => b.high > entry)
    .map((b) => b.high);
  const p: ManualTradePlan = {
    version: 1,
    symbol,
    mode: "INTRADAY",
    asOf: last.time,
    entry,
    stop,
    target,
    tick,
    ...(earlierHighs.length ? { resistance: Math.min(...earlierHighs) } : {}),
    basis:
      "Reference: one tick above the last completed five-minute high; stop below the last three lows. Target is a calculated 3R scenario, not a price forecast. Check the strategy reasons separately.",
  };
  return validManualPlan(p) ? p : undefined;
}

export function manualPlanCosts(
  mode: ManualTradePlan["mode"],
  entry: number,
  exit: number,
  quantity: number,
  brokerage = 65,
) {
  if (!Number.isFinite(brokerage) || brokerage < 0)
    throw new Error("Enter non-negative round-trip brokerage.");
  const delivery =
    mode === "SWING"
      ? estimateDeliveryCharges(entry, exit, quantity)
      : undefined;
  const published = delivery ?? estimateCashCharges(entry, exit, quantity);
  const gst =
    (brokerage + published.exchange + published.sebi + published.ipft) *
    CHARGE_SCHEDULE.gstRate;
  const dp = delivery?.dp ?? 0,
    dpGST = delivery?.dpGST ?? 0;
  const taxes =
    published.stt +
    published.stamp +
    published.exchange +
    published.sebi +
    published.ipft +
    gst;
  const total = Math.ceil((brokerage + taxes + dp + dpGST) * 100 - 1e-8) / 100;
  if (![gst, taxes, total].every(Number.isFinite))
    throw new Error("Values exceed the supported calculation range.");
  return { brokerage, taxes, gst, dp, dpGST, total };
}

export function evaluateManualPlan(
  mode: ManualTradePlan["mode"],
  entry: number,
  stop: number,
  target: number,
  quantity: number,
  brokerage = 65,
  extraReserve = 0,
) {
  if (
    ![entry, stop, target, quantity, brokerage, extraReserve].every(
      Number.isFinite,
    ) ||
    !(stop > 0 && entry > stop && target > entry) ||
    !Number.isSafeInteger(quantity) ||
    quantity < 1 ||
    quantity > 100000 ||
    extraReserve < 0
  )
    throw new Error(
      "Use a positive stop below entry, a target above entry, whole shares and non-negative costs.",
    );
  const atStop = manualPlanCosts(mode, entry, stop, quantity, brokerage),
    atTarget = manualPlanCosts(mode, entry, target, quantity, brokerage);
  const priceLoss = (entry - stop) * quantity,
    grossReward = (target - entry) * quantity;
  const totalLoss = priceLoss + atStop.total + extraReserve,
    netReward = grossReward - atTarget.total - extraReserve;
  const cash =
    entry * quantity + Math.max(atStop.total, atTarget.total) + extraReserve;
  if (![totalLoss, netReward, cash].every(Number.isFinite))
    throw new Error("Values exceed the supported calculation range.");
  return {
    quantity,
    atStop,
    atTarget,
    priceLoss,
    grossReward,
    totalLoss,
    netReward,
    cash,
    netRR: netReward / totalLoss,
  };
}

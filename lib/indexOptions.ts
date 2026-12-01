import type { CandleData } from "@/contexts/AppContext";
import {
  aggregate15Minutes,
  candleProblem,
  completedCandles,
  exchangeTimestamp,
} from "./marketDataQuality";
import {
  getIndianMarketStatus,
  getISTMinutes,
  istDateKey,
} from "./marketHours";

export type OptionIndex = "NIFTY" | "BANKNIFTY";
export type OptionKind = "CE" | "PE";
export type IndexOption = {
  underlying: OptionIndex;
  kind: OptionKind;
  symbol: string;
  token: string;
  expiry: string;
  strike: number;
  lotSize: number;
  tick: number;
  freezeUnits: number;
  asOf: string;
};
export type OptionQuote = {
  price?: number;
  bid?: number;
  ask?: number;
  bidQty?: number;
  askQty?: number;
  volume?: number;
  oi?: number;
  feedTime?: string;
  tradeTime?: string;
  receivedAt: string;
  error?: string;
};
export type OptionBias = {
  side: OptionKind | "WAIT";
  reason: string;
  asOf?: string;
};
export type OptionsSnapshot = {
  underlying: OptionIndex;
  checkedAt: string;
  spot?: number;
  bias: OptionBias;
  expiries: string[];
  expiry: string;
  rows: { contract: IndexOption; quote: OptionQuote }[];
  selected?: {
    contract: IndexOption;
    quote: OptionQuote;
    candles: CandleData[];
  };
};
const positive = (v: unknown) =>
  v !== null && v !== "" && Number.isFinite(Number(v)) && Number(v) > 0;
const months = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];
export function parseIndexOptions(raw: unknown, today: string): IndexOption[] {
  if (!Array.isArray(raw))
    throw Error("Current option contract list is unreadable.");
  const out = new Map<string, IndexOption>(),
    tokens = new Map<string, string>();
  for (const r of raw) {
    if (
      r?.exch_seg !== "NFO" ||
      r.instrumenttype !== "OPTIDX" ||
      !["NIFTY", "BANKNIFTY"].includes(r.name)
    )
      continue;
    const m = /^(\d{2})([A-Z]{3})(\d{4})$/.exec(r.expiry || "");
    if (!m || !months.includes(m[2])) continue;
    const expiry =
      m[3] +
      "-" +
      String(months.indexOf(m[2]) + 1).padStart(2, "0") +
      "-" +
      m[1];
    const time = Date.parse(expiry + "T00:00:00Z");
    if (
      !Number.isFinite(time) ||
      new Date(time).toISOString().slice(0, 10) !== expiry ||
      expiry < today
    )
      continue;
    // Angel NFO index-option strike and tick fields are in paise. Cross-check the symbol.
    const strike = Number(r.strike) / 100,
      tick = Number(r.tick_size) / 100,
      lotSize = Number(r.lotsize);
    const kind = String(r.symbol).slice(-2) as OptionKind;
    const expected = r.name + m[1] + m[2] + m[3].slice(-2) + strike + kind;
    if (
      !["CE", "PE"].includes(kind) ||
      r.symbol !== expected ||
      !positive(strike) ||
      !positive(tick) ||
      tick > 1 ||
      !Number.isSafeInteger(lotSize) ||
      lotSize < 1 ||
      !/^\d+$/.test(String(r.token))
    )
      continue;
    const freezeUnits = Number(r.freeze_qty);
    if (!Number.isSafeInteger(freezeUnits) || freezeUnits <= lotSize) continue;
    const c: IndexOption = {
      underlying: r.name,
      kind,
      symbol: r.symbol,
      token: String(r.token),
      expiry,
      strike,
      lotSize,
      tick,
      freezeUnits,
      asOf: today,
    };
    const previous = out.get(c.symbol),
      tokenSymbol = tokens.get(c.token);
    if (
      (previous && JSON.stringify(previous) !== JSON.stringify(c)) ||
      (tokenSymbol && tokenSymbol !== c.symbol)
    )
      throw Error(
        "Conflicting option contract identifiers. Refresh the contract list.",
      );
    out.set(c.symbol, c);
    tokens.set(c.token, c.symbol);
  }
  return [...out.values()];
}
export function nearbyOptions(
  contracts: IndexOption[],
  index: OptionIndex,
  spot: number,
  today: string,
  requested?: string,
) {
  if (!positive(spot))
    throw Error("Index price unavailable; strikes were not guessed.");
  const available = contracts.filter(
    (c) => c.underlying === index && c.expiry > today && c.asOf === today,
  );
  const expiries = [...new Set(available.map((c) => c.expiry))]
    .sort()
    .slice(0, 2);
  const expiry = requested || expiries[0];
  if (!expiry || !expiries.includes(expiry))
    throw Error("Choose an available non-expiry-day contract.");
  const strikes = [
    ...new Set(
      available.filter((c) => c.expiry === expiry).map((c) => c.strike),
    ),
  ]
    .sort((a, b) => Math.abs(a - spot) - Math.abs(b - spot) || a - b)
    .slice(0, 3);
  const rows = available
    .filter((c) => c.expiry === expiry && strikes.includes(c.strike))
    .sort((a, b) => a.strike - b.strike || a.kind.localeCompare(b.kind));
  return { expiries, expiry, contracts: rows };
}
export function readOptionQuote(
  payload: any,
  c: IndexOption,
  receivedAt: string,
): OptionQuote {
  const rows = Array.isArray(payload?.data?.fetched)
    ? payload.data.fetched.filter(
        (r: any) =>
          r.exchange === "NFO" &&
          String(r.symbolToken) === c.token &&
          r.tradingSymbol === c.symbol,
      )
    : [];
  if (rows.length !== 1 || !positive(rows[0].ltp))
    return {
      receivedAt,
      error: "Exact option quote unavailable. Check NFO data access in Angel.",
    };
  const r = rows[0];
  const levels = (side: "buy" | "sell") =>
    (Array.isArray(r.depth?.[side]) ? r.depth[side] : [])
      .filter(
        (x: any) =>
          positive(x.price) &&
          Number.isSafeInteger(Number(x.quantity)) &&
          Number(x.quantity) > 0,
      )
      .sort((a: any, b: any) =>
        side === "buy"
          ? Number(b.price) - Number(a.price)
          : Number(a.price) - Number(b.price),
      );
  const bid = levels("buy")[0],
    ask = levels("sell")[0];
  const nonnegative = (v: unknown) =>
    v !== null &&
    v !== undefined &&
    v !== "" &&
    Number.isFinite(Number(v)) &&
    Number(v) >= 0
      ? Number(v)
      : undefined;
  return {
    price: Number(r.ltp),
    bid: bid ? Number(bid.price) : undefined,
    ask: ask ? Number(ask.price) : undefined,
    bidQty: bid ? Number(bid.quantity) : undefined,
    askQty: ask ? Number(ask.quantity) : undefined,
    volume: nonnegative(r.tradeVolume),
    oi: nonnegative(r.opnInterest),
    feedTime: exchangeTimestamp(r.exchFeedTime),
    tradeTime: exchangeTimestamp(r.exchTradeTime),
    receivedAt,
  };
}
export function optionQuoteIssue(q: OptionQuote, now: Date) {
  if (q.error) return q.error;
  if (!positive(q.price)) return "Premium unavailable.";
  for (const s of [q.feedTime, q.tradeTime, q.receivedAt]) {
    const t = Date.parse(s || "");
    if (
      !Number.isFinite(t) ||
      now.getTime() - t > 30000 ||
      t > now.getTime() + 5000 ||
      istDateKey(new Date(t)) !== istDateKey(now)
    )
      return "Option quote is stale or its timestamps are missing. Refresh before reviewing.";
  }
  if (
    !positive(q.bid) ||
    !positive(q.ask) ||
    q.bid! > q.ask! ||
    !positive(q.bidQty) ||
    !positive(q.askQty)
  )
    return "Usable bid/ask and depth are missing.";
  if ((q.ask! - q.bid!) / q.ask! > 0.02)
    return "Bid/ask spread exceeds the 2% paper-review limit.";
  return null;
}
export function optionsWindow(now: Date) {
  return (
    getIndianMarketStatus(now) === "OPEN" &&
    getISTMinutes(now) >= 585 &&
    getISTMinutes(now) < 885
  );
}
function ema(a: number[], period: number) {
  let value = a.slice(0, period).reduce((s, n) => s + n, 0) / period;
  for (const n of a.slice(period)) value += (2 / (period + 1)) * (n - value);
  return value;
}
export function optionIndexBias(raw: CandleData[], now: Date): OptionBias {
  const bars = completedCandles(raw, now),
    problem = candleProblem(bars, now, 300);
  if (problem) return { side: "WAIT", reason: problem };
  const fifteen = aggregate15Minutes(bars);
  if (fifteen.length < 100)
    return {
      side: "WAIT",
      reason: "Need 100 completed 15-minute bars for index trend context.",
    };
  if (now.getTime() - Date.parse(fifteen.at(-1)!.time) - 900000 > 930000)
    return { side: "WAIT", reason: "Completed 15-minute trend data is stale." };
  const direction = (a: CandleData[]) => {
    const p = a.map((c) => c.close),
      fast = ema(p, 20),
      slow = ema(p, 50),
      previous = ema(p.slice(0, -1), 50),
      last = p.at(-1)!;
    return last > fast && fast > slow && slow > previous
      ? 1
      : last < fast && fast < slow && slow < previous
        ? -1
        : 0;
  };
  const a = direction(bars),
    b = direction(fifteen),
    asOf = bars.at(-1)!.time;
  if (a === 1 && b === 1)
    return {
      side: "CE",
      asOf,
      reason:
        "Index is above rising 20/50 EMAs on completed 5-minute and 15-minute bars. Calls to review; premium checks still matter.",
    };
  if (a === -1 && b === -1)
    return {
      side: "PE",
      asOf,
      reason:
        "Index is below falling 20/50 EMAs on completed 5-minute and 15-minute bars. Puts to review; premium checks still matter.",
    };
  return {
    side: "WAIT",
    asOf,
    reason: "The two index timeframes disagree or lack a clear trend. Wait.",
  };
}
export const OPTIONS_FEE_SOURCES = {
  exchange: "https://nsearchives.nseindia.com/content/circulars/FA73061.pdf",
  stt: "https://nsearchives.nseindia.com/content/circulars/FATAX73524.pdf",
  other: "https://www.angelone.in/exchange-transaction-charges",
};
export function optionFees(
  entry: number,
  exit: number,
  units: number,
  brokerage: number,
) {
  const buy = entry * units,
    sell = exit * units,
    turnover = buy + sell;
  const exchange = turnover * 0.000355299,
    ipft = turnover * 0.000000001,
    sebi = turnover * 0.000001,
    stt = sell * 0.0015,
    stamp = buy * 0.00003;
  const gst = (brokerage + exchange + ipft + sebi) * 0.18;
  return {
    brokerage,
    exchange,
    ipft,
    sebi,
    stt,
    stamp,
    gst,
    total: brokerage + exchange + ipft + sebi + stt + stamp + gst,
  };
}
export type OptionInputs = {
  lots: number;
  entry: number;
  stop: number;
  target: number;
  brokerage: number;
  reserve: number;
};
export function optionMath(c: IndexOption, p: OptionInputs) {
  if (
    !Number.isSafeInteger(p.lots) ||
    p.lots < 1 ||
    p.lots > 100 ||
    !Number.isSafeInteger(c.lotSize) ||
    c.lotSize < 1 ||
    ![p.entry, p.stop, p.target, p.brokerage, p.reserve].every(
      Number.isFinite,
    ) ||
    p.stop <= 0 ||
    p.entry <= p.stop ||
    p.target <= p.entry ||
    p.target > 1e7 ||
    p.brokerage < 0 ||
    p.reserve < 0
  )
    throw Error(
      "Enter whole lots and premium prices: stop below entry, target above entry. Both CE and PE are buys here.",
    );
  if (
    ![p.entry, p.stop, p.target].every(
      (n) => Math.abs(n / c.tick - Math.round(n / c.tick)) < 1e-6,
    )
  )
    throw Error(
      "Premium prices must match the contract tick of ₹" + c.tick + ".",
    );
  const units = p.lots * c.lotSize,
    stopFees = optionFees(p.entry, p.stop, units, p.brokerage),
    targetFees = optionFees(p.entry, p.target, units, p.brokerage);
  const priceLoss = (p.entry - p.stop) * units,
    totalLoss = priceLoss + stopFees.total + p.reserve,
    netTarget = (p.target - p.entry) * units - targetFees.total - p.reserve;
  return {
    units,
    priceLoss,
    totalLoss,
    netTarget,
    netRR: netTarget / totalLoss,
    premium: p.entry * units,
    stopFees,
    targetFees,
    premiumAtRisk: p.entry * units,
  };
}
export function assessOption(s: OptionsSnapshot, p: OptionInputs, now: Date) {
  const reasons: string[] = [];
  const selected = s.selected;
  if (!selected)
    return {
      ok: false,
      reasons: ["Open a contract and refresh its data."],
      math: undefined,
    };
  const { contract: c, quote: q, candles } = selected;
  if (!optionsWindow(now))
    reasons.push(
      "Paper review window is 09:45–14:45 IST on verified regular sessions.",
    );
  if (c.asOf !== istDateKey(now) || c.expiry <= istDateKey(now))
    reasons.push("Contract is outdated or on/past expiry day.");
  const age = now.getTime() - Date.parse(s.checkedAt),
    biasAge = now.getTime() - (Date.parse(s.bias.asOf || "") + 300000);
  if (
    !Number.isFinite(age) ||
    age > 30000 ||
    age < -5000 ||
    !Number.isFinite(biasAge) ||
    biasAge > 330000 ||
    biasAge < 0
  )
    reasons.push(
      "Refresh the index and contract together; this review has expired.",
    );
  if (s.bias.side !== c.kind)
    reasons.push(
      s.bias.side === "WAIT"
        ? s.bias.reason
        : "Index trend currently favours the other option type.",
    );
  const issue = optionQuoteIssue(q, now);
  if (issue) reasons.push(issue);
  const barIssue = candleProblem(completedCandles(candles, now), now, 20);
  if (barIssue) reasons.push("Option chart: " + barIssue);
  let math: ReturnType<typeof optionMath> | undefined;
  try {
    math = optionMath(c, p);
    if (math.units >= c.freezeUnits)
      reasons.push(
        "Quantity reaches the contract freeze limit. This estimate covers one buy and one sell order only.",
      );
    if ((q.askQty || 0) < math.units || (q.bidQty || 0) < math.units)
      reasons.push(
        "Displayed depth is insufficient for your quantity on entry or exit.",
      );
    if (
      q.ask !== undefined &&
      (q.ask < p.entry - c.tick / 2 ||
        q.ask > p.entry + Math.min(p.entry * 0.02, (p.entry - p.stop) * 0.1))
    )
      reasons.push(
        "Your premium entry is not currently available within the paper-review tolerance.",
      );
    if (
      q.ask !== undefined &&
      q.bid !== undefined &&
      q.ask - q.bid > (p.entry - p.stop) * 0.1
    )
      reasons.push("Spread exceeds 10% of the planned premium stop distance.");
    if (math.netTarget <= math.totalLoss)
      reasons.push(
        "After costs, target gain does not exceed planned loss. Wait; do not change size or widen the stop just to pass.",
      );
  } catch (e) {
    reasons.push((e as Error).message);
  }
  return { ok: reasons.length === 0, reasons, math };
}

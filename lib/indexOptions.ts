import { realDate, timestampProblem } from "./strictTime";
import { masterProblem, type MasterProvenance } from "./masterProvenance";
import { nseContractProblem } from "./nseContractEvidence";
import { exactQuote, spotProblem, type SpotQuote } from "./quoteIdentity";
import type { CandleData } from "@/contexts/AppContext";
import {
  aggregate15Minutes,
  candleProblem,
  completedCandles,
  validateCandles,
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
  exchange?: "NFO";
  instrumentType?: "OPTIDX";
  master?: MasterProvenance;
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
  spotQuote?: SpotQuote;
  indexCandles?: CandleData[];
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
export function contractProblem(value: unknown): string | null {
  const c = value as IndexOption;
  if (
    !c ||
    !["NIFTY", "BANKNIFTY"].includes(c.underlying) ||
    !["CE", "PE"].includes(c.kind) ||
    (c.exchange !== undefined && c.exchange !== "NFO") ||
    (c.instrumentType !== undefined && c.instrumentType !== "OPTIDX") ||
    typeof c.token !== "string" ||
    !/^\d+$/.test(c.token) ||
    !realDate(c.expiry) ||
    !realDate(c.asOf) ||
    !Number.isFinite(c.strike) ||
    c.strike <= 0 ||
    !Number.isFinite(c.tick) ||
    c.tick <= 0 ||
    c.tick > 1 ||
    !Number.isSafeInteger(c.lotSize) ||
    c.lotSize <= 0 ||
    !Number.isSafeInteger(c.freezeUnits) ||
    c.freezeUnits <= c.lotSize
  )
    return "Contract identity or lot/tick/freeze metadata missing or invalid.";
  const [year, month, day] = c.expiry.split("-");
  if (
    c.symbol !==
    c.underlying +
      day +
      months[Number(month) - 1] +
      year.slice(-2) +
      c.strike +
      c.kind
  )
    return "Contract symbol/expiry/strike/type mismatch.";
  return null;
}
export function snapshotProblem(value: unknown): string | null {
  const s = value as OptionsSnapshot;
  if (
    !s ||
    !["NIFTY", "BANKNIFTY"].includes(s.underlying) ||
    !exchangeTimestamp(s.checkedAt) ||
    !realDate(s.expiry) ||
    !Array.isArray(s.expiries) ||
    s.expiries.some((e) => !realDate(e)) ||
    !s.expiries.includes(s.expiry) ||
    !Array.isArray(s.rows) ||
    !s.rows.length ||
    !s.bias ||
    !["CE", "PE", "WAIT"].includes(s.bias.side) ||
    typeof s.bias.reason !== "string"
  )
    return "Options response metadata invalid.";
  const ids = new Set<string>(),
    tokens = new Set<string>();
  for (const row of s.rows) {
    const c = row?.contract,
      error = contractProblem(c);
    if (error) return error;
    if (
      c.underlying !== s.underlying ||
      c.expiry !== s.expiry ||
      ids.has(c.symbol) ||
      tokens.has(c.token) ||
      !row.quote
    )
      return "Options response contains conflicting contracts.";
    ids.add(c.symbol);
    tokens.add(c.token);
  }
  if (s.selected) {
    const c = s.selected.contract,
      error = contractProblem(c);
    if (error) return error;
    const match = s.rows.find((r) => r.contract.symbol === c.symbol);
    if (
      !match ||
      JSON.stringify(match.contract) !== JSON.stringify(c) ||
      c.underlying !== s.underlying ||
      c.expiry !== s.expiry ||
      !Array.isArray(s.selected.candles) ||
      !s.selected.quote
    )
      return "Selected contract does not match this index/expiry review.";
    if (JSON.stringify(match.quote) !== JSON.stringify(s.selected.quote))
      return "Selected quote disagrees with the contract list.";
  }
  return null;
}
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
      exchange: "NFO",
      instrumentType: "OPTIDX",
    };
    if (contractProblem(c)) continue;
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
  let r: any;
  try {
    r = exactQuote(payload, {
      exchange: "NFO",
      token: c.token,
      tradingSymbol: c.symbol,
    });
  } catch (e) {
    return { receivedAt, error: (e as Error).message };
  }
  if (!positive(r.ltp))
    return { receivedAt, error: "Exact option quote unavailable." };
  if (r.exchFeedTime && !exchangeTimestamp(r.exchFeedTime))
    return { receivedAt, error: "Option exchange timestamp invalid." };
  if (r.exchTradeTime && !exchangeTimestamp(r.exchTradeTime))
    return { receivedAt, error: "Option last-trade timestamp invalid." };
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
  for (const [label, value] of [
    ["Option exchange quote", q.feedTime],
    ["Option last trade", q.tradeTime],
    ["Option receipt", q.receivedAt],
  ] as const) {
    const issue = timestampProblem(value, label, now);
    if (issue) return issue;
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
    problem =
      validateCandles(raw, now).errors[0] || candleProblem(bars, now, 300);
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
  const invalid = contractProblem(c);
  if (invalid) throw Error(invalid);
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
export function underlyingDataProblem(
  s: OptionsSnapshot | null | undefined,
  now: Date,
): string | null {
  if (!s) return "Underlying data missing. Recheck data.";
  const invalid = snapshotProblem(s);
  if (invalid) return invalid;
  const quoteIssue = spotProblem(s.spotQuote, s.underlying, now);
  if (quoteIssue) return quoteIssue;
  if (s.spot !== s.spotQuote?.price)
    return "Displayed spot disagrees with its exchange quote.";
  const masterIssue = masterProblem(s.rows[0]?.contract.master, now);
  if (masterIssue) return masterIssue;
  if (!Array.isArray(s.indexCandles))
    return "Underlying candle history missing.";
  const chartIssue =
    validateCandles(s.indexCandles, now).errors[0] ||
    candleProblem(s.indexCandles, now, 300);
  if (chartIssue) return "Underlying: " + chartIssue;
  if (
    exchangeTimestamp(s.bias.asOf) !==
    completedCandles(s.indexCandles, now).at(-1)?.time
  )
    return "Underlying bias timestamp does not match the completed chart.";
  return null;
}
export function optionDataProblem(s: OptionsSnapshot, now: Date) {
  const invalid = snapshotProblem(s);
  if (invalid) return invalid;
  const underlyingIssue = underlyingDataProblem(s, now);
  if (underlyingIssue) return underlyingIssue;
  if (!s.selected) return "Open a contract and recheck its data.";
  const c = s.selected;
  return (
    masterProblem(c.contract.master, now) ||
    nseContractProblem(c.contract, now) ||
    optionQuoteIssue(c.quote, now) ||
    validateCandles(c.candles, now, 5, "option").errors[0] ||
    candleProblem(c.candles, now, 20, "option")
  );
}
export function optionMarketChecks(s: OptionsSnapshot, now: Date) {
  const reasons: string[] = [];
  const invalid = snapshotProblem(s);
  if (invalid) return { ok: false, reasons: [invalid], math: undefined };
  const selected = s.selected;
  if (!selected)
    return {
      ok: false,
      reasons: ["Open a contract and refresh its data."],
      math: undefined,
    };
  const { contract: c, quote: q, candles } = selected;
  const underlyingIssue = underlyingDataProblem(s, now);
  if (underlyingIssue) reasons.push(underlyingIssue);
  const masterIssue = masterProblem(c.master, now);
  if (masterIssue) reasons.push(masterIssue);
  const exchangeIssue = nseContractProblem(c, now);
  if (exchangeIssue) reasons.push(exchangeIssue);
  if (!optionsWindow(now))
    reasons.push(
      "Paper review window is 09:45–14:45 IST on verified regular sessions.",
    );
  if (c.asOf !== istDateKey(now) || c.expiry <= istDateKey(now))
    reasons.push("Contract is outdated or on/past expiry day.");
  const age = now.getTime() - Date.parse(exchangeTimestamp(s.checkedAt) || ""),
    biasAge =
      now.getTime() -
      (Date.parse(exchangeTimestamp(s.bias.asOf) || "") + 300000);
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
  const barIssue =
    validateCandles(candles, now, 5, "option").errors[0] || candleProblem(candles, now, 20, "option");
  if (barIssue) reasons.push("Option chart: " + barIssue);
  return {ok:reasons.length===0,reasons,math:undefined};
}
export function assessOption(s: OptionsSnapshot, p: OptionInputs, now: Date) {
  const market=optionMarketChecks(s,now);
  if (!s?.selected || snapshotProblem(s)) return market;
  const {reasons}=market;
  const {contract:c,quote:q}=s.selected;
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

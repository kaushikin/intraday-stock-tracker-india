import type { PriceData, CandleData } from "@/contexts/AppContext";
import { cashDataProblem } from "./reviewDataStatus";
import { candleProblem, BAR_MS } from "./marketDataQuality";
import { getIndianMarketStatus, istDateKey, getISTMinutes } from "./marketHours";
import { INDEX_IDENTITIES } from "./quoteIdentity";
import { optionDataProblem, optionsWindow, snapshotProblem, type OptionsSnapshot } from "./indexOptions";
import { contractMatchKey } from "./nseContractEvidence";
import { timestampProblem } from "./strictTime";
import { intradayWindow } from "./intradaySession";
import { completedSession } from "./swingCalendar";
import type { OutcomeRecord } from "./outcomeJournal";
import { nseCashProblem } from "./nseCashEvidence";

export type CashFeedSample = {
  symbol: string; checkedAt: string; quotes: Record<string, PriceData>;
  candles: Record<string, CandleData[]>; errors: string[];
};
export class FeedCheckError extends Error {
  constructor(message: string, public retryAfterMs = 60000) { super(message); }
}
async function request(url: string, body: unknown, signal: AbortSignal) {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body), cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(55000)]) });
  if (response.status === 401) throw new FeedCheckError("Sign in again before validating the feed.");
  const data = await response.json();
  const retry = response.headers.get("retry-after");
  const delay = retry ? (/^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - Date.now()) : 0;
  const errors = Array.isArray(data.errors) ? data.errors : [];
  const throttle = response.status === 429 || errors.some((e: any) => e.retryAfterMs > 0 || /RATE_LIMIT/i.test(e.kind || e.code || ""));
  if (!response.ok || data.success !== true || throttle)
    throw new FeedCheckError(String(data.error || (throttle ? "Provider cooldown is active. Wait before another check." : "Feed request failed.")),
      Math.max(60000, Number(data.retryAfterMs) || 0, delay || 0, ...errors.map((e: any) => Number(e.retryAfterMs) || 0)));
  return data;
}
export async function loadCashFeedSample(symbol: string, signal: AbortSignal): Promise<CashFeedSample> {
  if (!/^[A-Z0-9][A-Z0-9&.-]{0,29}$/.test(symbol) || symbol === "NIFTY" || symbol === "BANKNIFTY") throw Error("Choose an NSE cash share.");
  const symbols = [symbol, "NIFTY"];
  // History first, quotes last. No retries, no polling, and no stale fallback.
  const history = await request("/api/market/candles", { symbols, interval: "FIVE_MINUTE" }, signal);
  signal.throwIfAborted();
  const response = await request("/api/market/quote", { items: symbols.map(symbol => ({ symbol, exchange: "NSE", token: "resolve" })) }, signal);
  const errors = [...(history.errors || []), ...(response.errors || [])].map((e: any) => String(e.error || "Provider returned a partial response."));
  const quotes: Record<string, PriceData> = {};
  for (const s of symbols) {
    const matches = Array.isArray(response.quotes) ? response.quotes.filter((q: any) => q.symbol === s) : [];
    if (matches.length !== 1) errors.push(s + ": exact quote missing or ambiguous.");
    else quotes[s] = matches[0];
  }
  return { symbol, quotes, candles: history.candles || {}, errors, checkedAt: new Date().toISOString() };
}
export function cashFeedChecks(sample: CashFeedSample, now = new Date()) {
  const rows: { label: string; problem: string | null }[] = [
    { label: "Regular market session", problem: getIndianMarketStatus(now) === "OPEN" ? null : "Market is not in its regular live session. Reference data only." },
    { label: "Completed request", problem: timestampProblem(sample.checkedAt, "Validation receipt", now) || sample.errors.join(" ") || null },
  ];
  for (const symbol of [sample.symbol, "NIFTY"]) {
    const q = sample.quotes[symbol], id = symbol === "NIFTY" ? INDEX_IDENTITIES.NIFTY : undefined;
    const identity = q?.exchange !== "NSE" || !/^\d+$/.test(q?.token || "") ||
      q?.tradingSymbol !== (id?.tradingSymbol || symbol + "-EQ") || (id && q?.token !== id.token);
    rows.push({ label: symbol + " quote identity", problem: identity ? "Quote exchange/token/trading symbol mismatch or missing." : null });
    if (!id) rows.push({ label: symbol + " NSE cash verification", problem: nseCashProblem(q, now) });
    rows.push({ label: symbol + " quote age & master", problem: cashDataProblem(q, now) || (q?.instrumentAsOf !== istDateKey(now) ? "Provider instrument date is not current." : null) });
    rows.push({ label: symbol + " candle continuity", problem: candleProblem(sample.candles[symbol] || [], now, 300) });
  }
  return rows;
}
export type EntryFeed = { kind: "cash"; sample: CashFeedSample } | { kind: "option"; snapshot: OptionsSnapshot };
export async function loadEntryFeed(r: OutcomeRecord, signal: AbortSignal): Promise<EntryFeed> {
  if (r.mode !== "OPTIONS") return { kind: "cash", sample: await loadCashFeedSample(r.symbol, signal) };
  if (!r.optionContract) throw Error("This legacy option has no captured contract identity. Keep its history; review the contract again for a new paper plan.");
  const data = await request("/api/market/options", { underlying: r.optionContract.underlying, expiry: r.optionContract.expiry, symbol: r.symbol }, signal);
  const invalid = snapshotProblem(data.snapshot);
  if (invalid) throw Error(invalid);
  return { kind: "option", snapshot: data.snapshot };
}
export function entryFeedProblem(r: OutcomeRecord, feed: EntryFeed, now = new Date()): string | null {
  if (r.mode === "OPTIONS") {
    if (feed.kind !== "option" || !r.optionContract || !feed.snapshot.selected ||
      feed.snapshot.selected.contract.symbol !== r.symbol || contractMatchKey(feed.snapshot.selected.contract) !== contractMatchKey(r.optionContract))
      return "Fresh option contract does not match the saved plan.";
    if (!optionsWindow(now) || r.option!.expiry <= istDateKey(now)) return "Outside the option paper-entry window or contract expired/expiring today.";
    return timestampProblem(feed.snapshot.checkedAt, "Option review", now) || optionDataProblem(feed.snapshot, now);
  }
  if (feed.kind !== "cash" || feed.sample.symbol !== r.symbol) return "Fresh cash feed does not match the saved plan.";
  const problem = cashFeedChecks(feed.sample, now).find(c => c.problem)?.problem;
  if (problem) return problem;
  const prefix = `${r.mode.toLowerCase()}:${r.symbol}:${r.side}:`;
  const barTime = r.id.startsWith(prefix) ? r.id.slice(prefix.length) : "";
  if (!Number.isFinite(Date.parse(barTime))) return "Saved plan candle identity is missing. Review a fresh plan.";
  if (r.mode === "SWING") {
    try {
      if (getISTMinutes(now) >= 920 || istDateKey(new Date(barTime)) !== completedSession(now)) return "Swing plan needs the latest completed daily candle and entry before 15:20 IST.";
    } catch { return "Swing calendar unavailable. Recheck the plan."; }
  } else if (!intradayWindow(r.mode, now) || Date.parse(barTime) + 3 * BAR_MS <= now.getTime())
    return "Saved intraday plan has expired or its entry window is closed. Review a fresh plan.";
  return null;
}

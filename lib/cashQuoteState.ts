import type { PriceData } from "@/contexts/AppContext";
import { INDEX_IDENTITIES } from "./quoteIdentity";
import { cashMatchKey } from "./nseCashEvidence";
// REST prices are already rupees. Preserve LTP, percentage, provenance and timestamps independently.
export function cashQuoteState(q: any): PriceData | undefined {
  const id = INDEX_IDENTITIES[q?.symbol as keyof typeof INDEX_IDENTITIES];
  if (!q || typeof q.symbol !== "string" || q.exchange !== "NSE" || !/^\d+$/.test(String(q.token || "")) ||
      q.tradingSymbol !== (id?.tradingSymbol || `${q.symbol}-EQ`) || (id && q.token !== id.token) ||
      !Number.isFinite(Number(q.price)) || Number(q.price) <= 0) return undefined;
  if (q.master?.cash && q.master.cash.matchKey !== cashMatchKey(q)) return undefined;
  const number = (v: unknown) => v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? undefined : Number(v);
  return { price: Number(q.price), change: number(q.changePercent) ?? NaN, changePercent: number(q.changePercent), netChange: number(q.netChange ?? q.change),
    exchange: q.exchange, token: String(q.token), tradingSymbol: q.tradingSymbol,
    open: number(q.open), high: number(q.high), low: number(q.low), close: number(q.close), previousClose: number(q.previousClose ?? q.close),
    lastUpdated: q.lastUpdated, exchangeTime: q.exchangeTime, tradeTime: q.tradeTime, tickSize: number(q.tickSize), instrumentAsOf: q.instrumentAsOf,
    master: q.master, qualityErrors: Array.isArray(q.qualityErrors) ? q.qualityErrors : [],
    bid: number(q.bid), ask: number(q.ask), bidQuantity: number(q.bidQuantity), askQuantity: number(q.askQuantity) };
}

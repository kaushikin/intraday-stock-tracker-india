import { exchangeTimestamp, timestampProblem } from "./strictTime";
import type { MasterProvenance } from "./masterProvenance";
// Explicit index identities from the app's Angel instrument catalogue. No fuzzy matching.
export const INDEX_IDENTITIES = {
  NIFTY: { exchange: "NSE", token: "99926000", tradingSymbol: "Nifty 50" },
  BANKNIFTY: {
    exchange: "NSE",
    token: "99926009",
    tradingSymbol: "Nifty Bank",
  },
} as const;
export type QuoteIdentity = {
  exchange: string;
  token: string;
  tradingSymbol: string;
  symbol: string;
  tickSize?: number;
  asOf?: string;
  provenance?: MasterProvenance;
};
export function exactQuote(
  payload: any,
  id: { exchange: string; token: string; tradingSymbol: string },
) {
  const all = Array.isArray(payload?.data?.fetched) ? payload.data.fetched : [];
  // Token collision/wrong exchange cannot be silently relabelled; a duplicate identity is ambiguous even if values agree.
  const candidates = all.filter(
    (r: any) => String(r?.symbolToken) === id.token,
  );
  if (candidates.length !== 1)
    throw Error(
      candidates.length
        ? "Ambiguous duplicate quote identity."
        : "Exact quote missing.",
    );
  const r = candidates[0];
  if (r.exchange !== id.exchange || r.tradingSymbol !== id.tradingSymbol)
    throw Error("Quote exchange/token/trading-symbol mismatch.");
  return r;
}
export function mapCashQuotes(
  payload: unknown,
  items: QuoteIdentity[],
  receivedAt: string,
) {
  const quotes: any[] = [],
    errors: { symbol: string; error: string }[] = [];
  for (const item of items)
    try {
      const id =
        INDEX_IDENTITIES[item.symbol as keyof typeof INDEX_IDENTITIES] || item;
      const r = exactQuote(payload, id);
      if (!Number.isFinite(Number(r.ltp)) || Number(r.ltp) <= 0)
        throw Error("Quote price invalid.");
      const feed = exchangeTimestamp(r.exchFeedTime),
        trade = exchangeTimestamp(r.exchTradeTime);
      const qualityErrors = !r.exchFeedTime
        ? ["Exchange quote timestamp missing."]
        : !feed
          ? ["Exchange quote timestamp invalid."]
          : [];
      quotes.push({
        symbol: item.symbol,
        exchange: r.exchange,
        token: String(r.symbolToken),
        tradingSymbol: r.tradingSymbol,
        price: Number(r.ltp),
        change: Number(r.netChange || 0),
        netChange: Number(r.netChange || 0),
        changePercent: Number(r.percentChange || 0),
        open: Number(r.open),
        high: Number(r.high),
        low: Number(r.low),
        close: Number(r.close),
        previousClose: Number(r.close),
        tickSize: item.tickSize,
        instrumentAsOf: item.asOf,
        master: item.provenance,
        lastUpdated: receivedAt,
        exchangeTime: feed,
        tradeTime: trade,
        qualityErrors,
        bid: Number(r.depth?.buy?.[0]?.price || 0),
        ask: Number(r.depth?.sell?.[0]?.price || 0),
        askQuantity: Number(r.depth?.sell?.[0]?.quantity || 0),
        bidQuantity: Number(r.depth?.buy?.[0]?.quantity || 0),
      });
    } catch (e) {
      errors.push({ symbol: item.symbol, error: (e as Error).message });
    }
  return { quotes, errors };
}
export type SpotQuote = {
  exchange: string;
  token: string;
  tradingSymbol: string;
  price: number;
  feedTime?: string;
  receivedAt: string;
  error?: string;
};
export function spotProblem(
  q: SpotQuote | undefined,
  index: string,
  now: Date,
) {
  const id = INDEX_IDENTITIES[index as keyof typeof INDEX_IDENTITIES];
  if (
    !id ||
    !q ||
    q.exchange !== id.exchange ||
    q.token !== id.token ||
    q.tradingSymbol !== id.tradingSymbol ||
    !Number.isFinite(q.price) ||
    q.price <= 0
  )
    return "Underlying spot identity/price missing or invalid.";
  return (
    q.error ||
    timestampProblem(q.feedTime, "Underlying exchange quote", now) ||
    timestampProblem(q.receivedAt, "Underlying receipt", now)
  );
}

import type { CashInstrument } from "./cashInstruments";
import { istDateKey } from "./marketHours";
import { nseCashProblem } from "./nseCashEvidence";

// Reviewed historical events, not a complete or automatically updated action feed.
// No price/volume adjustment, symbol alias, or journal migration is performed.
export const CASH_HISTORY_EVENTS = Object.freeze([Object.freeze({
  symbol: "TECHM", exchange: "NSE", token: "13538", tradingSymbol: "TECHM-EQ",
  isin: "INE669C01036", exDate: "2026-11-30", description: "1:1 bonus",
  reviewedAt: "2026-12-05",
  source: "https://nsearchives.nseindia.com/content/circulars/FAOP77656.pdf",
  listingSource: "https://nsearchives.nseindia.com/content/circulars/CML77628.pdf",
})]);
export function cashHistoryBasis(instrument: CashInstrument, fromdate: string, now = new Date()) {
  const event = CASH_HISTORY_EVENTS.find(e => e.symbol === instrument.symbol && e.exchange === instrument.exchange &&
    e.token === instrument.token && e.tradingSymbol === instrument.tradingSymbol && e.isin === instrument.provenance?.cash?.isin);
  if (!event || istDateKey(now) < event.exDate || fromdate.slice(0, 10) >= event.exDate ||
      nseCashProblem({ ...instrument, master: instrument.provenance }, now)) return undefined;
  return { ...event, notBefore: event.exDate, fromdate: `${event.exDate} 09:15`,
    policy: "POST_ACTION_ONLY" as const,
    message: `${event.symbol}: verified ${event.description}, ex-date ${event.exDate}. Only post-bonus history is requested; OHLC and volume are unchanged. Full indicator warm-up and all other data checks remain required.` };
}

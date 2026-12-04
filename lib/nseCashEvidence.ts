import type { MasterProvenance } from "./masterProvenance";
import { INDEX_IDENTITIES } from "./quoteIdentity";
import { istDateKey } from "./marketHours";
import { adjacentSession } from "./tradingCalendar";
import { realDate, timestampProblem } from "./strictTime";

export type CashIdentity = { exchange?: string; token?: string; tradingSymbol?: string; tickSize?: number };
export type NseCashEvidence = {
  source: string; reportDate: string; fetchedAt: string; contentHash: string;
  matchKey: string; isin: string; series: "EQ"; lotSize: number;
};
export function cashMatchKey(c: CashIdentity) {
  return [c.exchange, c.token, c.tradingSymbol, 1, c.tickSize].join("|");
}
export function isIndexReference(c: CashIdentity | undefined) {
  return !!c && Object.values(INDEX_IDENTITIES).some(id =>
    c.exchange === id.exchange && c.token === id.token && c.tradingSymbol === id.tradingSymbol);
}
export function nseCashProblem(q: (CashIdentity & { master?: MasterProvenance }) | undefined, now: Date): string | null {
  // These are broker index identifiers, not tradable EQ securities in the CM file.
  if (isIndexReference(q)) return null;
  if (!q || q.exchange !== "NSE" || !/^\d+$/.test(q.token || "") ||
      !/^[A-Z0-9][A-Z0-9&.-]{0,29}-EQ$/.test(q.tradingSymbol || "") ||
      !Number.isFinite(q.tickSize) || !(q.tickSize! > 0))
    return "NSE cash identity is missing or invalid. Recheck before a new plan.";
  const m = q.master, e = m?.cash;
  if (!m?.exchangeVerified || m.instrumentKind !== "CASH" || !e)
    return "Independent NSE cash comparison unavailable or mismatched. New cash plans are blocked.";
  if (!realDate(e.reportDate) || typeof e.source !== "string" || typeof e.contentHash !== "string" ||
      !/^IN[A-Z0-9]{10}$/.test(e.isin || "") || e.series !== "EQ" || e.lotSize !== 1)
    return "NSE cash evidence is invalid. Recheck before a new plan.";
  let previous: string;
  const today = istDateKey(now);
  try { previous = adjacentSession(today, -1); } catch { return "NSE cash verification calendar is unavailable."; }
  const [y, month, day] = e.reportDate.split("-");
  if (![today, previous].includes(e.reportDate) ||
      !new RegExp(`^https://nsearchives\\.nseindia\\.(?:in|com)/content/cm/NSE_CM_security_${day}${month}${y}\\.csv\\.gz$`).test(e.source) ||
      !/^[a-f0-9]{64}$/.test(e.contentHash) || e.matchKey !== cashMatchKey(q) ||
      timestampProblem(e.fetchedAt, "NSE cash file receipt", now, 86400000) ||
      istDateKey(new Date(e.fetchedAt)) !== today)
    return "NSE cash evidence is stale, mismatched or invalid. Recheck before a new plan.";
  return null;
}

import type { IndexOption } from "./indexOptions";
import { istDateKey } from "./marketHours";
import { adjacentSession } from "./tradingCalendar";
import { timestampProblem, realDate } from "./strictTime";
export type NseContractEvidence = {
  source: string; reportDate: string; fetchedAt: string; contentHash: string; matchKey: string;
};
export function contractMatchKey(c: Pick<IndexOption, "underlying" | "token" | "expiry" | "strike" | "kind" | "lotSize" | "tick" | "freezeUnits">) {
  return [c.underlying,c.token,c.expiry,c.strike,c.kind,c.lotSize,c.tick,c.freezeUnits].join("|");
}
export function nseContractProblem(c: IndexOption, now: Date): string | null {
  const e = c.master?.exchange;
  if (!c.master?.exchangeVerified || !e) return "Independent NSE contract comparison is pending. New option plans are blocked.";
  if (typeof e !== "object" || typeof e.reportDate !== "string" || !realDate(e.reportDate) ||
      typeof e.source !== "string" || typeof e.fetchedAt !== "string" ||
      typeof e.contentHash !== "string" || typeof e.matchKey !== "string")
    return "NSE contract evidence is malformed. Recheck the contract.";
  const today = istDateKey(now);
  let previous: string;
  try { previous = adjacentSession(today, -1); } catch { return "NSE verification calendar is unavailable."; }
  const parts = e.reportDate?.split("-");
  const expected = parts?.length === 3 ? `${parts[2]}${parts[1]}${parts[0]}` : "";
  if (![today, previous].includes(e.reportDate) ||
      !new RegExp(`^https://nsearchives\\.nseindia\\.(?:in|com)/content/fo/NSE_FO_contract_${expected}\\.csv\\.gz$`).test(e.source) ||
      !/^[a-f0-9]{64}$/.test(e.contentHash) ||
      e.matchKey !== contractMatchKey(c) ||
      timestampProblem(e.fetchedAt,"NSE file receipt",now,86400000) ||
      istDateKey(new Date(e.fetchedAt)) !== today)
    return "NSE contract evidence is stale, mismatched or invalid. Recheck the contract.";
  return null;
}

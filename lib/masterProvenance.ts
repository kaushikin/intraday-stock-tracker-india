import { exchangeTimestamp, timestampProblem } from "./strictTime";
import { istDateKey } from "./marketHours";
import type { NseContractEvidence } from "./nseContractEvidence";
export type MasterProvenance = {
  fetchedAt: string;
  source: string;
  contentHash: string;
  publicationTime?: string;
  version?: string;
  exchangeVerified: boolean;
  verification: string;
  exchange?: NseContractEvidence;
  instrumentKind?: "CASH" | "INDEX";
  cash?: import("./nseCashEvidence").NseCashEvidence;
};
export function masterProblem(
  m: MasterProvenance | undefined,
  now: Date,
): string | null {
  if (
    !m ||
    !exchangeTimestamp(m.fetchedAt) ||
    !/^https:\/\/margincalculator\.angel(?:broking\.com|one\.in)\/OpenAPI_File\/files\/OpenAPIScripMaster\.json$/.test(
      m.source,
    ) ||
    !/^[a-f0-9]{64}$/.test(m.contentHash) ||
    typeof m.exchangeVerified !== "boolean" ||
    !m.verification
  )
    return "Instrument master provenance missing or invalid.";
  if (
    timestampProblem(m.fetchedAt, "Master receipt", now, 86400000) ||
    istDateKey(new Date(m.fetchedAt)) !== istDateKey(now)
  )
    return "Instrument master is from an earlier IST day or has an invalid clock. Recheck.";
  return null;
}

import type { PriceData } from "@/contexts/AppContext";
import { quoteProblem } from "./marketDataQuality";
import { masterProblem } from "./masterProvenance";
import { nseCashProblem } from "./nseCashEvidence";
export function cashDataProblem(
  q: PriceData | undefined,
  now: Date,
  reference = false,
) {
  if (reference) return "Saved or paused reference. Recheck before a new plan.";
  return quoteProblem(q, now) || masterProblem(q?.master, now) || nseCashProblem(q, now);
}
export function qualityLabel(problem?: string | null) {
  if (!problem) return "CURRENT";
  if (/reference|paused/i.test(problem)) return "REFERENCE";
  if (/stale|earlier|expired/i.test(problem)) return "STALE";
  if (/invalid|mismatch|conflict|future/i.test(problem)) return "INVALID";
  if (/missing|unavailable|unverified|need /i.test(problem)) return "MISSING";
  return "PARTIAL";
}

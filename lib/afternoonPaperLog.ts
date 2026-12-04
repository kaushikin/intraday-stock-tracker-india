import {
  evaluateManualPlan,
  validManualPlan,
  type ManualTradePlan,
} from "./manualTradePlan";
import { assertPaperRisk } from "./paperAccountStorage";
import { withPaperRiskLock } from "./paperRisk";
export const AFTERNOON_LOG_KEY = "afternoon_paper_plans_v1";
export const AFTERNOON_LOG_EVENT = "afternoon-paper-log-updated";
export type AfternoonRecord = {
  id: string;
  status: "PLANNED";
  savedAt: string;
  plan: ManualTradePlan;
  quantity: number;
  brokerage: number;
  reserve: number;
};
export function parseAfternoonLog(raw: string | null): AfternoonRecord[] {
  if (!raw) return [];
  const bad = () => {
    throw Error(
      "The afternoon log could not be read. It has not been overwritten.",
    );
  };
  if (raw.length > 250000) return bad();
  let rows: AfternoonRecord[];
  try {
    rows = JSON.parse(raw);
  } catch {
    return bad();
  }
  if (!Array.isArray(rows) || rows.length > 100) return bad();
  const seen = new Set<string>();
  for (const r of rows) {
    if (
      !r ||
      !validManualPlan(r.plan) ||
      r.plan.mode !== "AFTERNOON" ||
      r.id !== `${r.plan.symbol}:${r.plan.side || "BUY"}:${r.plan.asOf}` ||
      seen.has(r.id) ||
      r.status !== "PLANNED" ||
      !Number.isFinite(Date.parse(r.savedAt))
    )
      return bad();
    try {
      evaluateManualPlan(
        "AFTERNOON",
        r.plan.entry,
        r.plan.stop,
        r.plan.target,
        r.quantity,
        r.brokerage,
        r.reserve,
        r.plan.side,
      );
    } catch {
      return bad();
    }
    seen.add(r.id);
  }
  return rows;
}
export async function saveAfternoonPlan(
  record: AfternoonRecord,
  validate?: () => void,
) {
  const save = () => {
    validate?.();
    const rows = parseAfternoonLog(localStorage.getItem(AFTERNOON_LOG_KEY));
    if (rows.some((r) => r.id === record.id))
      return "This pattern is already in the paper log.";
    if (rows.length >= 100)
      throw Error("Paper log is full. Export it before starting a new study.");
    const next = JSON.stringify([...rows, record]);
    parseAfternoonLog(next);
    const c = evaluateManualPlan("AFTERNOON", record.plan.entry, record.plan.stop, record.plan.target, record.quantity, record.brokerage, record.reserve, record.plan.side);
    assertPaperRisk(c.totalLoss, c.cash);
    localStorage.setItem(AFTERNOON_LOG_KEY, next);
    window.dispatchEvent(new Event(AFTERNOON_LOG_EVENT));
    return "Paper plan saved — not a filled trade.";
  };
  if (!navigator.locks)
    throw Error(
      "This browser cannot safely save the paper log. Use My review list instead.",
    );
  return withPaperRiskLock(save);
}

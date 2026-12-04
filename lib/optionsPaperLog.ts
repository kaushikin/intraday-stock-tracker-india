import { istDateKey } from "./marketHours";
import { exchangeTimestamp } from "./strictTime";
import { contractProblem } from "./indexOptions";
import { assertPaperRisk } from "./paperAccountStorage";
import { withPaperRiskLock } from "./paperRisk";
import {
  historicalOptionFeesV1,
  OPTIONS_FEE_VERSION,
} from "./optionsHistoricalFees";
import {
  assessOption,
  optionMath,
  type IndexOption,
  type OptionInputs,
  type OptionsSnapshot,
} from "./indexOptions";
export const OPTIONS_LOG_KEY = "index_options_paper_plans_v1";
export type OptionRecord = {
  schemaVersion?: 2;
  feeVersion?: typeof OPTIONS_FEE_VERSION;
  capturedCosts?: { stop: number; target: number };
  id: string;
  status: "PLANNED";
  savedAt: string;
  contract: IndexOption;
  inputs: OptionInputs;
  indexReason: string;
  quoteTime: string;
  netTarget: number;
  totalLoss: number;
};
export function parseOptionsLog(raw: string | null): OptionRecord[] {
  if (!raw) return [];
  const bad = () => {
    throw Error(
      "Options paper records could not be read. Existing records were not overwritten.",
    );
  };
  if (raw.length > 250000) return bad();
  let rows: OptionRecord[];
  try {
    rows = JSON.parse(raw);
  } catch {
    return bad();
  }
  if (!Array.isArray(rows) || rows.length > 100) return bad();
  const ids = new Set<string>();
  for (const r of rows) {
    if (
      !r ||
      typeof r.id !== "string" ||
      ids.has(r.id) ||
      r.status !== "PLANNED" ||
      !exchangeTimestamp(r.savedAt) ||
      !exchangeTimestamp(r.quoteTime) ||
      Date.parse(r.quoteTime) > Date.parse(r.savedAt) + 5000 ||
      !r.contract ||
      !["NIFTY", "BANKNIFTY"].includes(r.contract.underlying) ||
      !["CE", "PE"].includes(r.contract.kind) ||
      !!contractProblem(r.contract) ||
      typeof r.contract.symbol !== "string" ||
      r.contract.symbol.length > 60 ||
      typeof r.indexReason !== "string" ||
      r.indexReason.length > 1500 ||
      ![r.netTarget, r.totalLoss].every(Number.isFinite) ||
      r.totalLoss <= 0 ||
      (r.schemaVersion !== undefined && r.schemaVersion !== 2) ||
      (r.schemaVersion === 2 &&
        (r.feeVersion !== OPTIONS_FEE_VERSION || !r.capturedCosts)) ||
      (r.schemaVersion === undefined &&
        (r.feeVersion !== undefined || r.capturedCosts !== undefined))
    )
      return bad();
    try {
      // Validate plan geometry/ticks without applying today's charges to stored results.
      const c = r.contract,
        p = r.inputs;
      if (
        !p ||
        !Number.isSafeInteger(p.lots) ||
        p.lots < 1 ||
        p.lots > 100 ||
        ![p.entry, p.stop, p.target, p.brokerage, p.reserve].every(
          Number.isFinite,
        ) ||
        p.stop <= 0 ||
        p.entry <= p.stop ||
        p.target <= p.entry ||
        p.target > 1e7 ||
        p.brokerage < 0 ||
        p.reserve < 0 ||
        [p.entry, p.stop, p.target].some(
          (n) => Math.abs(n / c.tick - Math.round(n / c.tick)) > 1e-6,
        )
      )
        return bad();
      const suffix = r.id.slice(c.symbol.length + 1),
        stamp = exchangeTimestamp(suffix);
      if (
        !r.id.startsWith(c.symbol + ":") ||
        !stamp ||
        Date.parse(stamp) > Date.parse(r.savedAt)
      )
        return bad();
      if (
        c.asOf !== istDateKey(new Date(r.savedAt)) ||
        c.expiry <= istDateKey(new Date(r.savedAt)) ||
        Date.parse(r.savedAt) - Date.parse(r.quoteTime) > 30000
      )
        return bad();
      const units = p.lots * c.lotSize;
      const stop = historicalOptionFeesV1(
        p.entry,
        p.stop,
        units,
        p.brokerage,
      ).total;
      const target = historicalOptionFeesV1(
        p.entry,
        p.target,
        units,
        p.brokerage,
      ).total;
      const equal = (a: number, b: number) =>
        Number.isFinite(a) && Math.abs(a - b) < 0.000001;
      if (
        !equal(r.totalLoss, (p.entry - p.stop) * units + stop + p.reserve) ||
        !equal(
          r.netTarget,
          (p.target - p.entry) * units - target - p.reserve,
        ) ||
        (r.capturedCosts &&
          (!equal(r.capturedCosts.stop, stop) ||
            !equal(r.capturedCosts.target, target)))
      )
        return bad();
    } catch {
      return bad();
    }
    ids.add(r.id);
  }
  return rows;
}
export async function saveOptionsPlan(
  snapshot: OptionsSnapshot,
  inputs: OptionInputs,
  stillCurrent: () => boolean = () => true,
) {
  if (!navigator.locks)
    throw Error("Use Chrome with secure storage locks to save a paper plan.");
  return withPaperRiskLock(() => {
    if (!stillCurrent())
      throw Error("Review paused or changed. Recheck before saving.");
    const now = new Date(),
      check = assessOption(snapshot, inputs, now);
    if (!check.ok || !check.math)
      throw Error("Refresh and resolve the Wait reasons before saving.");
    const selected = snapshot.selected!,
      id = selected.contract.symbol + ":" + snapshot.bias.asOf;
    const rows = parseOptionsLog(localStorage.getItem(OPTIONS_LOG_KEY));
    if (rows.some((r) => r.id === id))
      return "This contract and index candle are already saved.";
    assertPaperRisk(check.math.totalLoss, check.math.premium + Math.max(check.math.stopFees.total, check.math.targetFees.total) + inputs.reserve);
    if (rows.length >= 100)
      throw Error(
        "Options log is full. Export your records before starting another study.",
      );
    const record: OptionRecord = {
      id,
      schemaVersion: 2,
      feeVersion: OPTIONS_FEE_VERSION,
      capturedCosts: {
        stop: check.math.stopFees.total,
        target: check.math.targetFees.total,
      },
      status: "PLANNED",
      savedAt: now.toISOString(),
      contract: selected.contract,
      inputs: { ...inputs },
      indexReason: snapshot.bias.reason,
      quoteTime: selected.quote.feedTime || "",
      netTarget: check.math.netTarget,
      totalLoss: check.math.totalLoss,
    };
    const next = JSON.stringify([...rows, record]);
    parseOptionsLog(next);
    localStorage.setItem(OPTIONS_LOG_KEY, next);
    window.dispatchEvent(new Event("options-paper-log-updated"));
    return "Options paper plan saved. No trade was executed.";
  });
}

// Validation happens before requesting a lock and again after merging. Never repairs original bytes.
export async function restoreOptionsLog(raw: string) {
  const incoming = parseOptionsLog(raw);
  if (!navigator.locks) throw Error("Secure storage locks unavailable.");
  return withPaperRiskLock(() => {
    const current = parseOptionsLog(localStorage.getItem(OPTIONS_LOG_KEY)),
      map = new Map(current.map((r) => [r.id, r]));
    for (const r of incoming) {
      const old = map.get(r.id);
      if (old && JSON.stringify(old) !== JSON.stringify(r))
        throw Error("Conflicting options backup. Original records unchanged.");
      map.set(r.id, r);
    }
    const next = JSON.stringify([...map.values()]);
    parseOptionsLog(next);
    localStorage.setItem(OPTIONS_LOG_KEY, next);
    window.dispatchEvent(new Event("options-paper-log-updated"));
  });
}

import {
  assessOption,
  optionMath,
  type IndexOption,
  type OptionInputs,
  type OptionsSnapshot,
} from "./indexOptions";
export const OPTIONS_LOG_KEY = "index_options_paper_plans_v1";
export type OptionRecord = {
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
      !Number.isFinite(Date.parse(r.savedAt)) ||
      !r.contract ||
      !["NIFTY", "BANKNIFTY"].includes(r.contract.underlying) ||
      !["CE", "PE"].includes(r.contract.kind) ||
      !Number.isFinite(Date.parse(r.contract.expiry)) ||
      typeof r.contract.symbol !== "string" ||
      r.contract.symbol.length > 60 ||
      typeof r.indexReason !== "string" ||
      r.indexReason.length > 1500 ||
      ![r.netTarget, r.totalLoss].every(Number.isFinite)
    )
      return bad();
    try {
      optionMath(r.contract, r.inputs);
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
) {
  if (!navigator.locks)
    throw Error("Use Chrome with secure storage locks to save a paper plan.");
  return navigator.locks.request(OPTIONS_LOG_KEY, () => {
    const now = new Date(),
      check = assessOption(snapshot, inputs, now);
    if (!check.ok || !check.math)
      throw Error("Refresh and resolve the Wait reasons before saving.");
    const selected = snapshot.selected!,
      id = selected.contract.symbol + ":" + snapshot.bias.asOf;
    const rows = parseOptionsLog(localStorage.getItem(OPTIONS_LOG_KEY));
    if (rows.some((r) => r.id === id))
      return "This contract and index candle are already saved.";
    if (rows.length >= 100)
      throw Error(
        "Options log is full. Export your records before starting another study.",
      );
    const record: OptionRecord = {
      id,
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
    return "Options paper plan saved. No trade was executed.";
  });
}

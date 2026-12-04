import { contractProblem, type IndexOption } from "./indexOptions";
import { assessPlan, type PlanEvidence } from "./planAssessment";
import {
  evaluateManualPlan,
  validManualPlan,
  type ManualTradePlan,
} from "./manualTradePlan";
import type { PriceData } from "@/contexts/AppContext";
import {
  AFTERNOON_LOG_KEY,
  parseAfternoonLog,
  saveAfternoonPlan,
} from "./afternoonPaperLog";
import { OPTIONS_LOG_KEY, parseOptionsLog } from "./optionsPaperLog";
import { withPaperRiskLock } from "./paperRisk";
import { assertPaperRisk, outcomeRiskCost } from "./paperAccountStorage";
import { loadEntryFeed, entryFeedProblem, type EntryFeed } from "./liveFeedValidation";

export const OUTCOME_KEY = "manual_outcome_journal_v1";
export const OUTCOME_EVENT = "manual-outcome-updated";
export const MODE_LABELS = {
  INTRADAY: "Morning",
  AFTERNOON: "Afternoon",
  SWING: "Swing",
  OPTIONS: "CE / PE",
} as const;
export type OutcomeMode = keyof typeof MODE_LABELS;
export type ObservedEntry = { price: number; quantity: number; at: string };
export type ObservedExit = {
  price: number;
  charges: number;
  at: string;
  reason: "TARGET" | "STOP" | "TIME" | "MANUAL";
  notes: string;
};
export type OutcomeState = {
  status: "PLANNED" | "OPEN" | "CLOSED" | "SKIPPED";
  entry?: ObservedEntry;
  exit?: ObservedExit;
  skipped?: { at: string; reason: string };
};
export type OutcomeRecord = OutcomeState & {
  id: string;
  mode: OutcomeMode;
  symbol: string;
  side: "BUY" | "SELL";
  strategy: string;
  savedAt: string;
  plan: {
    entry: number;
    stop: number;
    target: number;
    quantity: number;
    netTarget: number;
    plannedLoss: number;
    brokerage: number;
    reserve: number;
  };
  optionContract?: IndexOption;
  option?: { kind: "CE" | "PE"; expiry: string; lotSize: number };
  revision: number;
  corrections: { at: string; previous: OutcomeState }[];
};
const timestamp = (s: unknown): s is string =>
  typeof s === "string" &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString() ===
    (s.length === 20 ? s.slice(0, -1) + ".000Z" : s);
const positive = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n) && n > 0 && n <= 1e8;
const nonnegative = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1e10;
const text = (s: unknown, max: number, empty = false): s is string =>
  typeof s === "string" && s.length <= max && (empty || !!s.trim());
const integer = (n: number) => positive(n) && Number.isSafeInteger(n);
function validState(s: OutcomeState, r: OutcomeRecord) {
  if (!s || !["PLANNED", "OPEN", "CLOSED", "SKIPPED"].includes(s.status))
    return false;
  if (s.status === "PLANNED") return !s.entry && !s.exit && !s.skipped;
  if (s.status === "SKIPPED")
    return (
      !s.entry &&
      !s.exit &&
      !!s.skipped &&
      timestamp(s.skipped.at) &&
      Date.parse(s.skipped.at) >= Date.parse(r.savedAt) &&
      text(s.skipped.reason, 500)
    );
  const e = s.entry;
  if (
    !e ||
    s.skipped ||
    !positive(e.price) ||
    !integer(e.quantity) ||
    !timestamp(e.at) ||
    Date.parse(e.at) < Math.floor(Date.parse(r.savedAt) / 1000) * 1000 ||
    (r.option && e.quantity % r.option.lotSize !== 0)
  )
    return false;
  if (s.status === "OPEN") return !s.exit;
  const x = s.exit;
  return (
    !!x &&
    positive(x.price) &&
    nonnegative(x.charges) &&
    timestamp(x.at) &&
    Date.parse(x.at) >= Date.parse(e.at) &&
    ["TARGET", "STOP", "TIME", "MANUAL"].includes(x.reason) &&
    text(x.notes, 1000, true)
  );
}
export function validateOutcome(r: OutcomeRecord) {
  const p = r?.plan;
  if (
    !r ||
    !text(r.id, 240) ||
    !Object.hasOwn(MODE_LABELS, r.mode) ||
    !text(r.symbol, 60) ||
    !/^[A-Z0-9&.:-]+$/.test(r.symbol) ||
    !["BUY", "SELL"].includes(r.side) ||
    !text(r.strategy, 120) ||
    !timestamp(r.savedAt) ||
    !p ||
    ![p.entry, p.stop, p.target].every(positive) ||
    !integer(p.quantity) ||
    !Number.isFinite(p.netTarget) ||
    Math.abs(p.netTarget) > 1e15 ||
    !positive(p.plannedLoss) ||
    !nonnegative(p.brokerage) ||
    !nonnegative(p.reserve) ||
    !Number.isSafeInteger(r.revision) ||
    r.revision < 0 ||
    !Array.isArray(r.corrections) ||
    r.corrections.length > 20
  )
    throw Error(
      "Outcome journal contains invalid records. It has not been overwritten.",
    );
  if (
    !(r.side === "BUY"
      ? p.stop < p.entry && p.entry < p.target
      : p.target < p.entry && p.entry < p.stop) ||
    (r.mode === "SWING" && r.side !== "BUY")
  )
    throw Error("Invalid saved plan direction.");
  if (r.mode === "OPTIONS") {
    if (
      !r.option ||
      r.side !== "BUY" ||
      !["CE", "PE"].includes(r.option.kind) ||
      !/^\d{4}-\d\d-\d\d$/.test(r.option.expiry) ||
      !timestamp(r.option.expiry + "T00:00:00.000Z") ||
      !integer(r.option.lotSize) ||
      p.quantity % r.option.lotSize !== 0
    )
      throw Error("Invalid option contract in the outcome journal.");
    if (
      r.optionContract &&
      (contractProblem(r.optionContract) ||
        r.optionContract.symbol !== r.symbol ||
        r.optionContract.expiry !== r.option.expiry ||
        r.optionContract.kind !== r.option.kind ||
        r.optionContract.lotSize !== r.option.lotSize)
    )
      throw Error("Invalid captured option contract.");
    const match =
      /^(NIFTY|BANKNIFTY)(\d{2})(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)(\d{2})(\d+(?:\.\d+)?)(CE|PE)$/.exec(
        r.symbol,
      );
    if (
      !match ||
      match[6] !== r.option.kind ||
      `20${match[4]}-${String(["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"].indexOf(match[3]) + 1).padStart(2, "0")}-${match[2]}` !==
        r.option.expiry
    )
      throw Error("Saved option symbol disagrees with expiry/type.");
  } else if (r.option || r.optionContract)
    throw Error("Unexpected option contract in a stock plan.");
  if (
    !validState(r, r) ||
    r.corrections.some(
      (c) =>
        !c ||
        !timestamp(c.at) ||
        !c.previous ||
        !["OPEN", "CLOSED"].includes(c.previous.status) ||
        !validState(c.previous, r) ||
        Date.parse(c.at) <
          Math.max(
            Date.parse(r.savedAt),
            Date.parse(c.previous.entry!.at),
            c.previous.exit ? Date.parse(c.previous.exit.at) : 0,
          ),
    )
  )
    throw Error("Invalid entry, exit or correction in the outcome journal.");
  return r;
}
export function parseOutcomeBook(raw: string | null): OutcomeRecord[] {
  if (raw === null) return [];
  try {
    if (raw.length > 5e6) throw Error();
    const book = JSON.parse(raw);
    if (book.version !== 1 || !Array.isArray(book.records)) throw Error();
    const ids = new Set<string>();
    for (const r of book.records) {
      validateOutcome(r);
      if (ids.has(r.id)) throw Error();
      ids.add(r.id);
    }
    return book.records;
  } catch {
    throw Error(
      "Outcome journal could not be read. Existing data has not been overwritten; export it for recovery.",
    );
  }
}
export const serialiseOutcomes = (records: OutcomeRecord[]) =>
  JSON.stringify({ version: 1, records }, null, 2);

export function cashRecord(
  plan: ManualTradePlan,
  quantity: number,
  brokerage: number,
  reserve: number,
  savedAt: string,
): OutcomeRecord {
  if (!validManualPlan(plan)) throw Error("Invalid trade plan.");
  const cost = evaluateManualPlan(
    plan.mode,
    plan.entry,
    plan.stop,
    plan.target,
    quantity,
    brokerage,
    reserve,
    plan.side,
  );
  return validateOutcome({
    id: `${plan.mode === "AFTERNOON" ? "afternoon" : plan.mode.toLowerCase()}:${plan.symbol}:${plan.side || "BUY"}:${plan.asOf}`,
    mode: plan.mode,
    symbol: plan.symbol,
    side: plan.side || "BUY",
    strategy:
      plan.mode === "SWING"
        ? "daily-pullback-delivery-v1"
        : plan.mode === "AFTERNOON"
          ? plan.side === "SELL"
            ? "afternoon-short-pullback-3r-v1"
            : "afternoon-cash-3r-v1"
          : plan.side === "SELL"
            ? "intraday-short-pullback-3r-v1"
            : "scanner-cash-3r-v2",
    savedAt,
    status: "PLANNED",
    revision: 0,
    corrections: [],
    plan: {
      entry: plan.entry,
      stop: plan.stop,
      target: plan.target,
      quantity,
      brokerage,
      reserve,
      netTarget: cost.netReward,
      plannedLoss: cost.totalLoss,
    },
  });
}
// Legacy plan files are read only. An explicit outcome action takes a snapshot in the new journal.
export function readOutcomeJournal(
  storage: Pick<Storage, "getItem"> = localStorage,
) {
  const current = parseOutcomeBook(storage.getItem(OUTCOME_KEY));
  const legacy: OutcomeRecord[] = [];
  for (const r of parseAfternoonLog(storage.getItem(AFTERNOON_LOG_KEY)))
    legacy.push(
      cashRecord(r.plan, r.quantity, r.brokerage, r.reserve, r.savedAt),
    );
  for (const r of parseOptionsLog(storage.getItem(OPTIONS_LOG_KEY))) {
    legacy.push(
      validateOutcome({
        id: "options:" + r.id,
        mode: "OPTIONS",
        symbol: r.contract.symbol,
        side: "BUY",
        strategy: "index-trend-premium-review-v1",
        savedAt: r.savedAt,
        status: "PLANNED",
        revision: 0,
        corrections: [],
        optionContract: r.contract,
        option: {
          kind: r.contract.kind,
          expiry: r.contract.expiry,
          lotSize: r.contract.lotSize,
        },
        plan: {
          entry: r.inputs.entry,
          stop: r.inputs.stop,
          target: r.inputs.target,
          quantity: r.inputs.lots * r.contract.lotSize,
          brokerage: r.inputs.brokerage,
          reserve: r.inputs.reserve,
          netTarget: r.netTarget,
          plannedLoss: r.totalLoss,
        },
      }),
    );
  }
  const byId = new Map(legacy.map((r) => [r.id, r]));
  for (const r of current) byId.set(r.id, r);
  return [...byId.values()].sort(
    (a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt),
  );
}
function write(records: OutcomeRecord[]) {
  const raw = serialiseOutcomes(records);
  parseOutcomeBook(raw);
  localStorage.setItem(OUTCOME_KEY, raw);
  window.dispatchEvent(new Event(OUTCOME_EVENT));
}
async function locked<T>(action: () => T) {
  if (!navigator.locks)
    throw Error(
      "Open this app in Chrome with secure storage to save your journal.",
    );
  return withPaperRiskLock(action);
}
export async function saveCashOutcomePlan(args: {
  plan: ManualTradePlan;
  quantity: number;
  brokerage: number;
  reserve: number;
  evidence?: PlanEvidence;
  quote?: PriceData;
  referenceOnly: boolean;
  modified: boolean;
  stillCurrent?: () => boolean;
}) {
  const {
    plan,
    quantity,
    brokerage,
    reserve,
    evidence,
    quote,
    referenceOnly,
    modified,
  } = args;
  const validate = () => {
    if (args.stillCurrent && !args.stillCurrent())
      throw Error("Review paused or changed. Recheck before saving.");
    const cost = evaluateManualPlan(
      plan.mode,
      plan.entry,
      plan.stop,
      plan.target,
      quantity,
      brokerage,
      reserve,
      plan.side,
    );
    if (
      !assessPlan(
        plan,
        evidence,
        quote,
        new Date(),
        quantity,
        cost.netReward,
        referenceOnly,
        modified,
        cost.totalLoss,
      ).pass
    )
      throw Error(
        "The setup needs a fresh recheck before saving a paper plan.",
      );
  };
  if (plan.mode === "AFTERNOON")
    return saveAfternoonPlan(
      {
        id: `${plan.symbol}:${plan.side || "BUY"}:${plan.asOf}`,
        status: "PLANNED",
        savedAt: new Date().toISOString(),
        plan,
        quantity,
        brokerage,
        reserve,
      },
      validate,
    );
  return locked(() => {
    validate();
    const rows = parseOutcomeBook(localStorage.getItem(OUTCOME_KEY));
    const r = cashRecord(
      plan,
      quantity,
      brokerage,
      reserve,
      new Date().toISOString(),
    );
    if (rows.some((x) => x.id === r.id))
      return "This pattern is already in the outcome journal.";
    const cost = outcomeRiskCost(r);
    assertPaperRisk(cost.risk, cost.cash);
    write([...rows, r]);
    return "Paper plan saved. Record an entry only if you observe one.";
  });
}
export type OutcomeAction =
  | { type: "ENTER"; entry: ObservedEntry }
  | { type: "CLOSE"; exit: ObservedExit }
  | { type: "SKIP"; reason: string }
  | { type: "CORRECT_ENTRY"; entry: ObservedEntry }
  | { type: "CORRECT"; entry: ObservedEntry; exit: ObservedExit };
export function applyOutcome(
  r: OutcomeRecord,
  action: OutcomeAction,
  now = new Date(),
): OutcomeRecord {
  validateOutcome(r);
  const next: OutcomeRecord = JSON.parse(JSON.stringify(r));
  if (action.type === "ENTER") {
    if (r.status !== "PLANNED")
      throw Error(
        "This plan is no longer waiting for an entry. Refresh the journal.",
      );
    next.entry = { ...action.entry };
    next.status = "OPEN";
  } else if (action.type === "CLOSE") {
    if (r.status !== "OPEN")
      throw Error("Only an open paper entry can be closed.");
    next.exit = { ...action.exit };
    next.status = "CLOSED";
  } else if (action.type === "SKIP") {
    if (r.status !== "PLANNED")
      throw Error("Only an unentered plan can be skipped.");
    next.skipped = { at: now.toISOString(), reason: action.reason.trim() };
    next.status = "SKIPPED";
  } else {
    if (
      action.type === "CORRECT_ENTRY"
        ? r.status !== "OPEN"
        : r.status !== "CLOSED"
    )
      throw Error(
        "This record is no longer in the expected state. Refresh before correcting it.",
      );
    if (r.corrections.length >= 20)
      throw Error(
        "Correction history is full. Export this record before further changes.",
      );
    next.corrections.push({
      at: now.toISOString(),
      previous: { status: r.status, entry: r.entry, exit: r.exit },
    });
    next.entry = { ...action.entry };
    if (action.type === "CORRECT") next.exit = { ...action.exit };
  }
  const times = [
    next.savedAt,
    next.entry?.at,
    next.exit?.at,
    next.skipped?.at,
  ].filter(Boolean) as string[];
  if (times.some((t) => !timestamp(t) || Date.parse(t) > now.getTime()))
    throw Error("Use observed times in IST, not future times.");
  next.revision++;
  validateOutcome(next);
  return next;
}
export async function updateOutcome(
  id: string,
  revision: number,
  action: OutcomeAction,
  signal?: AbortSignal,
) {
  let feed: EntryFeed | undefined;
  if (action.type === "ENTER") {
    if (document.hidden || navigator.onLine === false) throw Error("Keep this app visible and online to validate a paper entry.");
    const current = readOutcomeJournal().find(r => r.id === id);
    if (!current || current.revision !== revision || current.status !== "PLANNED") throw Error("This record changed in another tab. Review the latest journal before saving.");
    const candidate = applyOutcome(current, action), cost = outcomeRiskCost(candidate);
    assertPaperRisk(cost.risk, cost.cash);
    feed = await loadEntryFeed(current, signal || AbortSignal.timeout(55000));
  }
  return locked(() => {
    const r = readOutcomeJournal().find((r) => r.id === id);
    if (!r || r.revision !== revision)
      throw Error(
        "This record changed in another tab. Review the latest journal before saving.",
      );
    const next = applyOutcome(r, action);
    if (action.type === "ENTER") {
      signal?.throwIfAborted();
      if (document.hidden || navigator.onLine === false) throw Error("Review paused. Recheck the live feed before entry.");
      const problem = feed ? entryFeedProblem(r, feed) : "Fresh entry feed missing.";
      if (problem) throw Error("WAIT · " + problem);
      const cost = outcomeRiskCost(next);
      assertPaperRisk(cost.risk, cost.cash);
      // Backdated observations cannot sidestep a loss limit at the entry time.
      assertPaperRisk(cost.risk, cost.cash, undefined, new Date(next.entry!.at));
    }
    const rows = parseOutcomeBook(localStorage.getItem(OUTCOME_KEY)).filter(
      (x) => x.id !== id,
    );
    write([...rows, next]);
    return next;
  });
}
export function outcomeResult(r: OutcomeRecord) {
  if (r.status !== "CLOSED" || !r.entry || !r.exit) return undefined;
  const gross =
    (r.side === "SELL" ? -1 : 1) *
    (r.exit.price - r.entry.price) *
    r.entry.quantity;
  return { gross, charges: r.exit.charges, net: gross - r.exit.charges };
}
export function outcomeStats(rows: OutcomeRecord[]) {
  const closed = rows.filter((r) => r.status === "CLOSED");
  const results = closed.map((r) => outcomeResult(r)!);
  return {
    closed: closed.length,
    net: results.reduce((s, r) => s + r.net, 0),
    charges: results.reduce((s, r) => s + r.charges, 0),
    open: rows.filter((r) => r.status === "OPEN").length,
    skipped: rows.filter((r) => r.status === "SKIPPED").length,
  };
}
export async function restoreOutcomes(raw: string) {
  const incoming = parseOutcomeBook(raw);
  if (!incoming.length) throw Error("This backup has no outcome records.");
  return locked(() => {
    const current = readOutcomeJournal(),
      map = new Map(current.map((r) => [r.id, r]));
    const ownIds = new Set(
      parseOutcomeBook(localStorage.getItem(OUTCOME_KEY)).map((r) => r.id),
    );
    const basis = (r: OutcomeRecord) =>
      JSON.stringify({
        id: r.id,
        mode: r.mode,
        symbol: r.symbol,
        side: r.side,
        strategy: r.strategy,
        savedAt: r.savedAt,
        plan: r.plan,
        option: r.option,
        optionContract: r.optionContract,
      });
    for (const r of incoming) {
      if (
        [
          r.savedAt,
          r.entry?.at,
          r.exit?.at,
          r.skipped?.at,
          ...r.corrections.map((c) => c.at),
        ].some((t) => t && Date.parse(t) > Date.now())
      )
        throw Error(
          "Backup contains future observations. Nothing was restored.",
        );
      const old = map.get(r.id);
      if (
        old &&
        JSON.stringify(old) !== JSON.stringify(r) &&
        (ownIds.has(r.id) || basis(old) !== basis(r))
      )
        throw Error(
          "Backup conflicts with an existing record. Nothing was overwritten.",
        );
      map.set(r.id, r);
    }
    write([...map.values()]);
    return `${incoming.length} backup records checked and merged without overwriting history.`;
  });
}
export function istInput(at = new Date().toISOString()) {
  return new Date(Date.parse(at) + 330 * 60000).toISOString().slice(0, 19);
}
export function fromISTInput(value: string) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?$/.test(value))
    throw Error("Enter a valid IST date and time.");
  const d = new Date(value + "+05:30");
  if (
    !Number.isFinite(d.getTime()) ||
    istInput(d.toISOString()) !== (value.length === 16 ? value + ":00" : value)
  )
    throw Error("Enter a valid IST date and time.");
  return d.toISOString();
}

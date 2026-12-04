import { readOutcomeJournal, outcomeResult, type OutcomeRecord } from "./outcomeJournal";
import { evaluateManualPlan } from "./manualTradePlan";
import { optionFees } from "./indexOptions";
import { parsePaperBook, PAPER_BOOK_KEY, type AccountPosition } from "./paperBook";
import { parseScannerBook, SCANNER_BOOK_KEY } from "./scannerJournal";
import { parseSwingBook, SWING_BOOK_KEY } from "./swingJournal";
import { paperRiskAccount, paperRiskReasons, type RiskPosition } from "./paperRisk";

export function outcomeRiskCost(r: OutcomeRecord, entry = r.entry) {
  const price = entry?.price ?? r.plan.entry, quantity = entry?.quantity ?? r.plan.quantity;
  if (r.mode !== "OPTIONS") {
    const c = evaluateManualPlan(r.mode, price, r.plan.stop, r.plan.target, quantity, r.plan.brokerage, r.plan.reserve, r.side);
    return { risk: c.totalLoss, cash: c.cash };
  }
  if (!(price > r.plan.stop && price < r.plan.target) || !Number.isSafeInteger(quantity) || quantity <= 0 || !r.option || quantity % r.option.lotSize)
    throw Error("Entry must fit the saved stop, target and whole option lots.");
  const stop = optionFees(price, r.plan.stop, quantity, r.plan.brokerage).total,
    target = optionFees(price, r.plan.target, quantity, r.plan.brokerage).total;
  return { risk: (price - r.plan.stop) * quantity + stop + r.plan.reserve,
    cash: price * quantity + Math.max(stop, target) + r.plan.reserve };
}
export function legacyRiskPosition(p: AccountPosition, source: string): RiskPosition {
  // Legacy plannedRisk includes its captured fee/slippage reserve. Do not reprice history.
  return { id: source + ":" + p.id, strategy: "Legacy " + source, enteredAt: p.enteredAt, exitedAt: p.exitedAt,
    risk: p.plannedRisk, cash: p.entry * p.quantity + p.plannedRisk,
    net: p.exitedAt ? (p.exit! - p.entry) * p.quantity - p.charges! : undefined };
}
export function readRiskPositions(storage: Pick<Storage, "getItem"> = localStorage): RiskPosition[] {
  const rows: RiskPosition[] = readOutcomeJournal(storage).filter(r => r.entry).map(r => {
    // Closed records use observed amounts, never today's fee estimate.
    const cost = r.status === "CLOSED" ? { risk: r.plan.plannedLoss, cash: r.entry!.price * r.entry!.quantity } : outcomeRiskCost(r);
    return { id: "outcome:" + r.id, strategy: r.strategy, enteredAt: r.entry!.at, exitedAt: r.exit?.at,
      ...cost, net: outcomeResult(r)?.net };
  });
  for (const [source, book] of [
    ["study", parsePaperBook(storage.getItem(PAPER_BOOK_KEY))],
    ["scanner", parseScannerBook(storage.getItem(SCANNER_BOOK_KEY))],
    ["swing", parseSwingBook(storage.getItem(SWING_BOOK_KEY))],
  ] as const) rows.push(...book.positions.map(p => legacyRiskPosition(p, source)));
  return rows;
}
export function assertPaperRisk(risk: number, cash: number, excludeId?: string, now = new Date()) {
  const positions = readRiskPositions().filter(p => p.id !== excludeId);
  const reasons = paperRiskReasons(paperRiskAccount(positions, now), risk, cash);
  if (reasons.length) throw Error("WAIT · " + reasons.join(" "));
}
export function guardLegacyRisk(before: AccountPosition[], after: AccountPosition[], source: string) {
  const additions = after.filter(p => !p.exitedAt && (!before.some(old => old.id === p.id) || before.some(old => old.id === p.id && old.exitedAt)));
  if (!additions.length) return;
  // The caller already validated the proposed book. Use it for this source,
  // including restored closed history, so explicit corrupt-book recovery remains possible.
  const ownKey = { study: PAPER_BOOK_KEY, scanner: SCANNER_BOOK_KEY, swing: SWING_BOOK_KEY }[source];
  if (!ownKey) throw Error("Unknown paper journal.");
  const existing = readRiskPositions({ getItem: key => key === ownKey ? null : localStorage.getItem(key) });
  existing.push(...after.filter(p => !additions.some(a => a.id === p.id)).map(p => legacyRiskPosition(p, source)));
  for (const p of additions) {
    const row = legacyRiskPosition(p, source);
    const reasons = paperRiskReasons(paperRiskAccount(existing), row.risk, row.cash);
    if (reasons.length) throw Error("WAIT · " + reasons.join(" "));
    existing.push(row);
  }
}

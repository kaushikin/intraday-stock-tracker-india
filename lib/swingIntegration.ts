import {
  PAPER_BOOK_KEY,
  parsePaperBook,
  paperAccount,
  type AccountPosition,
} from "./paperBook";
import { SCANNER_BOOK_KEY, parseScannerBook } from "./scannerJournal";
import {
  SWING_BOOK_KEY,
  parseSwingBook,
  validateSwingTimeline,
} from "./swingJournal";

export function readOtherCashPositions() {
  return [
    ...parsePaperBook(localStorage.getItem(PAPER_BOOK_KEY)).positions,
    ...parseScannerBook(localStorage.getItem(SCANNER_BOOK_KEY)).positions,
  ];
}
export function readSwingPositions(now = new Date()) {
  return parseSwingBook(localStorage.getItem(SWING_BOOK_KEY), now).positions;
}
// Called while holding the existing common study lock, immediately before a journal write.
// Exit-only changes remain possible if the other journal is unreadable.
export function guardCashWrite(
  before: AccountPosition[],
  after: AccountPosition[],
  other: AccountPosition[],
  now = new Date(),
) {
  const additions = after.filter(
    (p) =>
      !before.some((old) => old.id === p.id) ||
      (!p.exitedAt && before.some((old) => old.id === p.id && old.exitedAt)),
  );
  if (!additions.length) return;
  const swing = readSwingPositions(now);
  validateSwingTimeline(swing, [...after, ...other]);
  for (const p of additions.filter((p) => !p.exitedAt)) {
    const account = paperAccount(
      { positions: [...before, ...other, ...swing] },
      now,
    );
    if (
      account.reasons.length ||
      p.plannedRisk > account.riskBudget + 1e-8 ||
      p.entry * p.quantity > account.availableCapital
    )
      throw new Error(
        [
          "Shared cash journals:",
          ...account.reasons,
          "Recheck available capital and risk before entry.",
        ].join(" "),
      );
  }
}

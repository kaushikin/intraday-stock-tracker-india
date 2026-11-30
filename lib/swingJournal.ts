import type { PriceData } from "@/contexts/AppContext";
import {
  paperAccount,
  positionPL,
  type AccountPosition,
  type ExitReason,
} from "./paperBook";
import {
  reviewSwingQuote,
  SWING_VERSION,
  type SwingPlan,
  type SwingSetup,
} from "./swingStrategy";
import { dateAt, holdingSessions, nextSession } from "./swingCalendar";
import { getISTMinutes, isIndianMarketOpen, istDateKey } from "./marketHours";
import { DELIVERY_SCHEDULE, estimateDeliveryCharges } from "./deliveryCharges";
import { estimateCashCharges } from "./brokerCharges";

export const SWING_BOOK_KEY = "swing_paper_journal_v1";
export type SwingEvidence = {
  brokerPrice: number;
  brokerClose: number;
  feeStop: number;
  feeTarget: number;
  eventsClear: boolean;
  historyChecked: boolean;
  notes: string;
};
export type SwingPosition = AccountPosition & {
  mode: "PAPER";
  setup: SwingSetup;
  plan: SwingPlan;
  quote: PriceData;
  days: string[];
  evidence: SwingEvidence;
  feeSchedule: typeof DELIVERY_SCHEDULE.id;
  exitReason?: ExitReason;
  exitNotes?: string;
};
export type SwingBook = {
  version: 1;
  kind: "SWING_PAPER";
  positions: SwingPosition[];
};
export const emptySwingBook = (): SwingBook => ({
  version: 1,
  kind: "SWING_PAPER",
  positions: [],
});
const equal = (a: number, b: number) =>
  Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 0.011;
const validText = (v: unknown) =>
  typeof v === "string" && v.trim().length >= 5 && v.length <= 2000;
export function swingAccount(
  book: SwingBook,
  other: AccountPosition[],
  now = new Date(),
) {
  return paperAccount({ positions: [...book.positions, ...other] }, now);
}
export function swingEntryIssues(
  book: SwingBook,
  other: AccountPosition[],
  now = new Date(),
) {
  const account = swingAccount(book, other, now);
  return [
    ...account.reasons,
    ...(account.tradesToday
      ? [
          "One new swing entry is allowed only when no paper entry exists today across the cash journals.",
        ]
      : []),
  ];
}
export function evidenceIssues(
  setup: SwingSetup,
  quote: PriceData | undefined,
  plan: SwingPlan | undefined,
  e: SwingEvidence,
) {
  const reasons: string[] = [];
  if (
    !Number.isFinite(e.brokerPrice) ||
    !quote ||
    Math.abs(e.brokerPrice - quote.price) > setup.tick * 2
  )
    reasons.push(
      "Compare the current price with your broker; it must match within two ticks.",
    );
  if (
    !Number.isFinite(e.brokerClose) ||
    Math.abs(e.brokerClose - setup.close) > setup.tick * 2
  )
    reasons.push(
      "Enter the matching completed daily close from your broker chart.",
    );
  if (
    !plan ||
    !Number.isFinite(e.feeStop) ||
    !Number.isFinite(e.feeTarget) ||
    e.feeStop < plan.atStop.total ||
    e.feeTarget < plan.atTarget.total
  )
    reasons.push(
      "Verify both total delivery charges, including DP, at stop and target.",
    );
  if (plan && Math.max(e.feeStop, e.feeTarget) + 1 > plan.fees + 1e-8)
    reasons.push(
      "Verified fees exceed the plan. Increase extra charges and refresh the review.",
    );
  if (!e.eventsClear || !e.historyChecked || !validText(e.notes))
    reasons.push(
      "Check results/events through day 5 and corporate actions in the price history; add your sources/notes.",
    );
  return reasons;
}
export function openSwingPosition(
  book: SwingBook,
  other: AccountPosition[],
  setup: SwingSetup,
  quote: PriceData | undefined,
  evidence: SwingEvidence,
  extraCharges = 0,
  now = new Date(),
): SwingBook {
  const account = swingAccount(book, other, now);
  const review = reviewSwingQuote(
    setup,
    quote,
    now,
    account.riskBudget,
    account.availableCapital,
    extraCharges,
  );
  const reasons = [
    ...swingEntryIssues(book, other, now),
    ...review.reasons,
    ...evidenceIssues(setup, quote, review.plan, evidence),
  ];
  if (book.positions.some((p) => p.id === setup.id))
    reasons.push("This setup is already recorded.");
  if (reasons.length) throw new Error([...new Set(reasons)].join(" "));
  const plan = review.plan!;
  const position: SwingPosition = {
    id: setup.id,
    mode: "PAPER",
    setup: { ...setup },
    plan: { ...plan },
    quote: { ...quote! },
    evidence: { ...evidence },
    days: holdingSessions(istDateKey(now)),
    feeSchedule: DELIVERY_SCHEDULE.id,
    entry: plan.entry,
    quantity: plan.quantity,
    plannedRisk: plan.risk,
    enteredAt: now.toISOString(),
  };
  const next = { ...book, positions: [...book.positions, position] };
  parseSwingBook(JSON.stringify(next), now);
  return next;
}
export function swingExitFees(p: SwingPosition, exit: number, at: string) {
  // Early same-day exits are intraday for cost estimation, even in this swing journal.
  const sameDay =
    istDateKey(new Date(at)) === istDateKey(new Date(p.enteredAt));
  return (
    (sameDay
      ? estimateCashCharges(p.entry, exit, p.quantity)
      : estimateDeliveryCharges(p.entry, exit, p.quantity)
    ).total +
    1 +
    p.plan.extraCharges
  );
}
export function closeSwingPosition(
  book: SwingBook,
  id: string,
  exit: number,
  at: string,
  charges: number,
  reason: ExitReason,
  notes: string,
  now = new Date(),
): SwingBook {
  const p = book.positions.find((p) => p.id === id && !p.exitedAt),
    time = Date.parse(at);
  if (!p) throw new Error("No open swing paper position found.");
  if (
    !Number.isFinite(time) ||
    time < Date.parse(p.enteredAt) ||
    time > now.getTime() ||
    !Number.isFinite(exit) ||
    exit <= 0 ||
    !Number.isFinite(charges) ||
    charges < 0 ||
    !validText(notes)
  )
    throw new Error(
      "Enter the observed positive exit price, time between entry and now, full charges and notes.",
    );
  if (
    getISTMinutes(new Date(time)) < 555 ||
    getISTMinutes(new Date(time)) >= 930
  )
    throw new Error("Exit observation must be during a trading session.");
  if (
    istDateKey(new Date(time)).startsWith("2026-") &&
    !isIndianMarketOpen(new Date(time))
  )
    throw new Error("Exit observation falls on a holiday or weekend.");
  if (!["STOP", "TARGET", "TIME", "MANUAL"].includes(reason))
    throw new Error("Choose an exit reason.");
  if (reason === "STOP" && exit > p.setup.stop)
    throw new Error(
      "Observed price is above the stop; choose the actual exit reason.",
    );
  if (reason === "TARGET" && exit < p.setup.target)
    throw new Error("Observed price has not reached the target.");
  if (reason === "TIME" && time < dateAt(p.days[4], "15:20").getTime())
    throw new Error("The fifth-session time exit is not due yet.");
  if (charges + 1e-8 < swingExitFees(p, exit, at))
    throw new Error(
      "Exit charges are below the published estimate plus saved reserves.",
    );
  const next = {
    ...book,
    positions: book.positions.map((x) =>
      x.id === id
        ? {
            ...x,
            exit,
            exitedAt: new Date(time).toISOString(),
            charges,
            exitReason: reason,
            exitNotes: notes,
          }
        : x,
    ),
  };
  parseSwingBook(JSON.stringify(next), now);
  return next;
}
export function parseSwingBook(
  raw: string | null,
  now = new Date(),
): SwingBook {
  if (raw === null) return emptySwingBook();
  const b = JSON.parse(raw);
  const bad = () => {
    throw new Error(
      "Swing journal is invalid. Export its raw backup before repairing it.",
    );
  };
  if (
    b?.version !== 1 ||
    b.kind !== "SWING_PAPER" ||
    !Array.isArray(b.positions) ||
    b.positions.length > 10000
  )
    return bad();
  const ids = new Set<string>();
  for (const p of b.positions as SwingPosition[]) {
    const s = p?.setup,
      plan = p?.plan;
    if (
      !s ||
      s.version !== SWING_VERSION ||
      s.id !== `${SWING_VERSION}:${s.symbol}:${s.day}` ||
      p.id !== s.id ||
      ids.has(p.id) ||
      p.mode !== "PAPER" ||
      !plan ||
      p.feeSchedule !== DELIVERY_SCHEDULE.id ||
      !/^[A-Z0-9][A-Z0-9&.-]{0,29}$/.test(s.symbol) ||
      ["NIFTY", "BANKNIFTY"].includes(s.symbol)
    )
      return bad();
    if (
      ![
        s.trigger,
        s.stop,
        s.target,
        s.tick,
        s.atr,
        s.close,
        p.entry,
        p.quantity,
        p.plannedRisk,
        plan.extraCharges,
        plan.reserve,
        plan.fees,
        plan.risk,
        plan.reward,
        plan.netRR,
        plan.cashRequired,
      ].every(Number.isFinite) ||
      s.stop <= 0 ||
      s.trigger <= s.stop ||
      s.target <= s.trigger ||
      s.tick <= 0 ||
      s.atr <= 0 ||
      s.close <= 0 ||
      p.quantity <= 0 ||
      !Number.isSafeInteger(p.quantity) ||
      plan.extraCharges < 0 ||
      plan.reserve < 5 ||
      p.plannedRisk > 50 + 1e-8
    )
      return bad();
    if (
      !isIndianMarketOpen(new Date(p.enteredAt)) ||
      getISTMinutes(new Date(p.enteredAt)) >= 920 ||
      Date.parse(p.enteredAt) > now.getTime() ||
      istDateKey(new Date(p.enteredAt)) !== s.validOn ||
      nextSession(s.day) !== s.validOn ||
      JSON.stringify(p.days) !== JSON.stringify(holdingSessions(s.validOn))
    )
      return bad();
    const stopFees = estimateDeliveryCharges(p.entry, s.stop, p.quantity),
      targetFees = estimateDeliveryCharges(p.entry, s.target, p.quantity);
    const fees =
        Math.max(stopFees.total, targetFees.total) + 1 + plan.extraCharges,
      risk = (p.entry - s.stop) * p.quantity + fees + plan.reserve,
      reward = (s.target - p.entry) * p.quantity - fees - plan.reserve;
    if (
      !equal(plan.atStop?.total, stopFees.total) ||
      !equal(plan.atTarget?.total, targetFees.total) ||
      !equal(plan.entry, p.entry) ||
      plan.quantity !== p.quantity ||
      !equal(plan.fees, fees) ||
      !equal(p.plannedRisk, risk) ||
      !equal(plan.risk, risk) ||
      !equal(plan.reward, reward) ||
      !equal(plan.netRR, reward / risk) ||
      !equal(plan.cashRequired, p.entry * p.quantity + fees + plan.reserve) ||
      plan.netRR < 1.2 ||
      plan.cashRequired > 9500 ||
      p.entry * p.quantity > 5000
    )
      return bad();
    if (
      !p.evidence ||
      evidenceIssues(s, p.quote, plan, p.evidence).length ||
      !reviewSwingQuote(
        s,
        p.quote,
        new Date(p.enteredAt),
        p.plannedRisk,
        9500,
        plan.extraCharges,
      ).allowed ||
      !equal(p.quote.ask!, p.entry) ||
      plan.reserve + 1e-8 <
        Math.max(
          5,
          2 * (p.quote.ask! - p.quote.bid!) * p.quantity,
          2 * s.tick * p.quantity,
        )
    )
      return bad();
    if (p.exitedAt !== undefined) {
      if (
        getISTMinutes(new Date(p.exitedAt)) < 555 ||
        getISTMinutes(new Date(p.exitedAt)) >= 930 ||
        (istDateKey(new Date(p.exitedAt)).startsWith("2026-") &&
          !isIndianMarketOpen(new Date(p.exitedAt)))
      )
        return bad();
      if (
        !Number.isFinite(Date.parse(p.exitedAt)) ||
        Date.parse(p.exitedAt) < Date.parse(p.enteredAt) ||
        Date.parse(p.exitedAt) > now.getTime() ||
        !Number.isFinite(p.exit) ||
        p.exit! <= 0 ||
        !Number.isFinite(p.charges) ||
        p.charges! < swingExitFees(p, p.exit!, p.exitedAt) - 1e-8 ||
        !["STOP", "TARGET", "TIME", "MANUAL"].includes(p.exitReason!) ||
        !validText(p.exitNotes)
      )
        return bad();
      if (
        (p.exitReason === "STOP" && p.exit! > s.stop) ||
        (p.exitReason === "TARGET" && p.exit! < s.target) ||
        (p.exitReason === "TIME" &&
          Date.parse(p.exitedAt) < dateAt(p.days[4], "15:20").getTime())
      )
        return bad();
    } else if (
      p.exit !== undefined ||
      p.charges !== undefined ||
      p.exitReason !== undefined
    )
      return bad();
    ids.add(p.id);
  }
  validateSwingTimeline(b.positions, []);
  return b;
}
export function validateSwingTimeline(
  swing: SwingPosition[],
  other: AccountPosition[],
) {
  const all = [...swing, ...other].sort(
    (a, b) => Date.parse(a.enteredAt) - Date.parse(b.enteredAt),
  );
  for (const s of swing) {
    if (other.some((p) => p.id === s.id))
      throw new Error("Duplicate setup across journals.");
    const entry = Date.parse(s.enteredAt),
      end = Date.parse(s.exitedAt || "") || Infinity;
    for (const p of all)
      if (p !== s) {
        const otherEntry = Date.parse(p.enteredAt),
          otherEnd = Date.parse(p.exitedAt || "") || Infinity;
        if (entry < otherEnd && otherEntry < end)
          throw new Error(
            "Swing positions cannot overlap another cash paper position.",
          );
        if (
          istDateKey(new Date(p.enteredAt)) ===
          istDateKey(new Date(s.enteredAt))
        )
          throw new Error(
            "A swing entry uses the single cash-entry allowance for that day.",
          );
      }
  }
}
export function mergeSwingBooks(
  current: SwingBook,
  incoming: SwingBook,
  other: AccountPosition[],
  now = new Date(),
): SwingBook {
  const positions = new Map(current.positions.map((p) => [p.id, p]));
  for (const p of incoming.positions) {
    if (
      positions.has(p.id) &&
      JSON.stringify(positions.get(p.id)) !== JSON.stringify(p)
    )
      throw new Error(
        "Conflicting swing record. Existing history was not replaced.",
      );
    positions.set(p.id, p);
  }
  const next = parseSwingBook(
    JSON.stringify({ ...current, positions: [...positions.values()] }),
    now,
  );
  validateSwingTimeline(next.positions, other);
  return next;
}
export function swingStats(book: SwingBook) {
  const closed = book.positions.filter((p) => p.exitedAt),
    values = closed.map(positionPL);
  return {
    closed: closed.length,
    open: book.positions.length - closed.length,
    net: values.reduce((a, b) => a + b, 0),
    wins: values.filter((x) => x > 0).length,
  };
}

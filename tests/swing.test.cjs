require("./load-ts.cjs");
const test = require("node:test"),
  assert = require("node:assert/strict");
const f = require("./swing-fixtures.cjs");
const fees = require("../lib/deliveryCharges.ts"),
  intraday = require("../lib/brokerCharges.ts");
const cal = require("../lib/swingCalendar.ts"),
  s = require("../lib/swingStrategy.ts"),
  j = require("../lib/swingJournal.ts"),
  p = require("../lib/paperBook.ts");
const integration = require("../lib/swingIntegration.ts");
function opened() {
  const plan = s.reviewSwingQuote(f.setup, f.quote, f.now).plan;
  assert.ok(plan);
  return j.openSwingPosition(
    j.emptySwingBook(),
    [],
    f.setup,
    f.quote,
    f.evidence(plan),
    0,
    f.now,
  );
}

test("delivery costs include both-side STT, delivery stamp duty and one DP debit with GST; intraday stays unchanged", () => {
  const d = fees.estimateDeliveryCharges(200, 210, 10),
    i = intraday.estimateCashCharges(200, 210, 10);
  assert.equal(d.stt, 4.1);
  assert.equal(d.stamp, 0.3);
  assert.equal(d.dp, 20);
  assert.ok(Math.abs(d.dpGST - 3.6) < 1e-8);
  assert.equal(d.brokerage, i.brokerage);
  assert.equal(d.exchange, i.exchange);
  assert.equal(i.stt, 0.525);
  assert.ok(Math.abs(i.stamp - 0.06) < 1e-8);
  assert.ok(d.total > i.total + 23.6);
  assert.throws(() => fees.estimateDeliveryCharges(200, 210, 0.5));
});
test("daily sessions skip holidays/weekends, exclude unfinished daily bars, and block unverifiable year-crossing holds", () => {
  assert.equal(
    cal.completedSession(new Date("2026-12-01T10:00:00Z")),
    "2026-11-30",
  );
  assert.equal(
    cal.completedSession(new Date("2026-12-01T10:30:00Z")),
    "2026-12-01",
  );
  assert.equal(cal.nextSession("2026-12-24"), "2026-12-28");
  assert.deepEqual(cal.holdingSessions("2026-12-01"), [
    "2026-12-01",
    "2026-12-02",
    "2026-12-03",
    "2026-12-04",
    "2026-12-07",
  ]);
  assert.throws(() => cal.holdingSessions("2026-12-29"), /unverified year/);
  const bars = f.bars();
  const next = {
    ...bars.at(-1),
    time: "2026-12-01T09:15:00+05:30",
    day: "2026-12-01",
    close: 400,
    high: 401,
  };
  assert.deepEqual(
    s.normalizeDaily([...bars, next], f.now),
    s.normalizeDaily(bars, f.now),
  );
  assert.equal(s.dailyProblem(bars, f.now), "");
  assert.match(s.dailyProblem(bars.slice(0, -1), f.now), /not current/);
  assert.match(
    s.dailyProblem(
      bars.filter((_, i) => i !== 85),
      f.now,
    ),
    /missing sessions/,
  );
  assert.equal(
    s.normalizeDaily([...bars, bars.at(-1)], f.now).length,
    bars.length,
  );
  assert.throws(
    () => s.normalizeDaily([...bars, { ...bars.at(-1), volume: 99999 }], f.now),
    /duplicate/,
  );
  assert.throws(
    () => s.normalizeDaily([{ ...bars.at(-1), high: 1 }], f.now),
    /invalid prices/,
  );
});
test("results retain explicit trend failures and distinguish feed problems; future daily candles never change a decision", () => {
  const bars = f.bars(),
    result = s.screenSwing("SBIN", bars, bars, 0.01, f.now);
  assert.equal(result.status, "SKIP");
  assert.ok(result.reasons.some((x) => /pullback/.test(x)));
  assert.ok(result.passed.length);
  const missing = s.screenSwing("SBIN", [], bars, 0.01, f.now);
  assert.equal(missing.status, "DATA");
  assert.match(missing.reasons.join(), /80 completed/);
  const jump = structuredClone(bars);
  jump[85].open = 300;
  jump[85].high = 310;
  assert.match(s.dailyProblem(jump, f.now), /discontinuity/);
});
test("sizing counts full delivery charges and reserves, refuses tiny budgets and preserves the original stop/target", () => {
  const setup = structuredClone(f.setup),
    sized = s.sizeSwing(setup, 200);
  assert.ok(sized.plan);
  assert.ok(sized.plan.risk <= 50);
  assert.ok(sized.plan.netRR >= 1.2);
  assert.ok(sized.plan.cashRequired <= 9500);
  assert.ok(sized.plan.quantity * 200 <= 5000);
  assert.ok(sized.plan.fees >= sized.plan.atTarget.total + 1);
  assert.ok(sized.plan.reserve >= 5);
  assert.equal(s.sizeSwing(setup, 200, 20).plan, undefined);
  assert.equal(s.sizeSwing(setup, 200, 50, 100).plan, undefined);
  assert.deepEqual(setup, f.setup);
  assert.equal(s.sizeSwing({ ...setup, target: 200.5 }, 200).plan, undefined);
});
test("fresh quote review rejects wrong date, out-of-hours, missed trigger, chase, stale timestamp and inadequate depth", () => {
  assert.equal(s.reviewSwingQuote(f.setup, f.quote, f.now).allowed, true);
  for (const quote of [
    { ...f.quote, exchangeTime: "2026-11-30T04:30:00Z" },
    { ...f.quote, ask: 199.9, bid: 199.89 },
    { ...f.quote, ask: 201, bid: 200.99 },
    { ...f.quote, askQuantity: 0 },
    { ...f.quote, tickSize: 0.05 },
  ])
    assert.equal(s.reviewSwingQuote(f.setup, quote, f.now).allowed, false);
  assert.equal(
    s.reviewSwingQuote(f.setup, f.quote, new Date("2026-12-01T00:00:00Z"))
      .allowed,
    false,
  );
  assert.equal(
    s.reviewSwingQuote(f.setup, f.quote, new Date("2026-12-02T04:30:00Z"))
      .allowed,
    false,
  );
});
test("paper entry requires evidence, stores a separate immutable plan, and applies combined position/cash risk", () => {
  const book = opened(),
    position = book.positions[0];
  assert.equal(book.kind, "SWING_PAPER");
  assert.equal(position.days.length, 5);
  const parsed = j.parseSwingBook(JSON.stringify(book), f.now);
  assert.deepEqual(parsed, book);
  assert.throws(
    () =>
      j.openSwingPosition(
        book,
        [],
        f.setup,
        f.quote,
        position.evidence,
        0,
        f.now,
      ),
    /already|existing|one/i,
  );
  assert.throws(
    () =>
      j.openSwingPosition(
        j.emptySwingBook(),
        [{ ...position, id: "other" }],
        f.setup,
        f.quote,
        position.evidence,
        0,
        f.now,
      ),
    /existing|one/i,
  );
  assert.throws(
    () =>
      j.openSwingPosition(
        j.emptySwingBook(),
        [],
        f.setup,
        f.quote,
        { ...position.evidence, eventsClear: false },
        0,
        f.now,
      ),
    /events/,
  );
  assert.throws(
    () =>
      j.openSwingPosition(
        j.emptySwingBook(),
        [],
        f.setup,
        f.quote,
        { ...position.evidence, brokerPrice: 210 },
        0,
        f.now,
      ),
    /broker/,
  );
  const broken = structuredClone(book);
  broken.positions[0].plan.fees = 0;
  assert.throws(
    () => j.parseSwingBook(JSON.stringify(broken), f.now),
    /invalid/,
  );
  const lowRisk = s.reviewSwingQuote(f.setup, f.quote, f.now, 45, 9500).plan;
  if (lowRisk) {
    const other = [
      {
        id: "prior",
        enteredAt: "2026-11-27T04:30:00Z",
        exitedAt: "2026-11-27T05:00:00Z",
        entry: 100,
        exit: 90,
        quantity: 100,
        charges: 0,
        plannedRisk: 50,
      },
    ];
    assert.throws(() =>
      j.openSwingPosition(
        j.emptySwingBook(),
        other,
        f.setup,
        f.quote,
        f.evidence(lowRisk),
        0,
        f.now,
      ),
    );
  }
});
test("overnight gap exits use observed price and delivery costs; same-day exits use intraday costs; time exit waits until session 5", () => {
  const book = opened(),
    position = book.positions[0],
    at = "2026-12-02T04:30:00Z",
    now = new Date(at),
    exit = 190,
    cost = j.swingExitFees(position, exit, at);
  const closed = j.closeSwingPosition(
    book,
    position.id,
    exit,
    at,
    cost,
    "STOP",
    "Observed gap below stop in test fixture.",
    now,
  );
  assert.equal(closed.positions[0].exit, 190);
  assert.ok(p.positionPL(closed.positions[0]) < -position.plannedRisk);
  assert.equal(
    cost,
    fees.estimateDeliveryCharges(position.entry, 190, position.quantity).total +
      1,
  );
  assert.equal(
    j.swingExitFees(position, 190, "2026-12-01T05:00:00Z"),
    intraday.estimateCashCharges(position.entry, 190, position.quantity).total +
      1,
  );
  assert.throws(
    () =>
      j.closeSwingPosition(
        book,
        position.id,
        200,
        at,
        cost,
        "TIME",
        "Day two is too early.",
        now,
      ),
    /fifth/,
  );
  assert.throws(
    () =>
      j.closeSwingPosition(
        book,
        position.id,
        200,
        at,
        cost,
        "STOP",
        "Not below stop.",
        now,
      ),
    /above the stop/,
  );
  assert.throws(
    () =>
      j.closeSwingPosition(
        book,
        position.id,
        190,
        at,
        0,
        "STOP",
        "Missing fees.",
        now,
      ),
    /charges/,
  );
});
test("backup merge preserves history, rejects conflicts and cross-journal overlap, and never mutates an existing book", () => {
  const book = opened(),
    copy = structuredClone(book);
  assert.deepEqual(j.mergeSwingBooks(book, copy, [], f.now), book);
  const conflict = structuredClone(book);
  conflict.positions[0].evidence.notes = "Another verification reference";
  assert.throws(
    () => j.mergeSwingBooks(book, conflict, [], f.now),
    /Conflicting/,
  );
  assert.throws(
    () =>
      j.mergeSwingBooks(
        j.emptySwingBook(),
        book,
        [{ ...book.positions[0], id: "intraday" }],
        f.now,
      ),
    /overlap/,
  );
  assert.deepEqual(book, copy);
});
test("cash journal writer blocks overlap/unreadable swing storage but allows exit-only updates", () => {
  const book = opened();
  const original = global.localStorage;
  global.localStorage = { getItem: () => JSON.stringify(book) };
  try {
    const other = { ...book.positions[0], id: "intraday" };
    assert.throws(
      () => integration.guardCashWrite([], [other], [], f.now),
      /overlap/,
    );
    global.localStorage = { getItem: () => "{broken" };
    assert.throws(() => integration.guardCashWrite([], [other], [], f.now));
    assert.doesNotThrow(() =>
      integration.guardCashWrite(
        [other],
        [{ ...other, exit: 200, exitedAt: f.now.toISOString(), charges: 0 }],
        [],
        f.now,
      ),
    );
  } finally {
    global.localStorage = original;
  }
});

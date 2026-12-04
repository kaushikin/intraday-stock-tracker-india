require("./load-ts.cjs");
const test = require("node:test"),
  assert = require("node:assert/strict");
const j = require("../lib/outcomeJournal.ts");
const { JSDOM } = require("jsdom");
const dom = new JSDOM("", { pretendToBeVisual: true, url: "https://outcome.test" });
for (const k of ["window", "document", "navigator", "localStorage", "Event"])
  Object.defineProperty(global, k, {
    value: dom.window[k],
    configurable: true,
  });
let queue = Promise.resolve();
Object.defineProperty(navigator, "locks", {
  configurable: true,
  value: {
    request: (_, fn) => {
      const p = queue.then(fn);
      queue = p.catch(() => {});
      return p;
    },
  },
});
// Persistence tests isolate networking; live-feed gate has dedicated integration tests.
const feedModule = require("../lib/liveFeedValidation.ts");
feedModule.loadEntryFeed = async () => ({kind: "cash"});
feedModule.entryFeedProblem = () => null;
const plan = {
  version: 1,
  symbol: "SBIN",
  mode: "INTRADAY",
  side: "BUY",
  asOf: "2026-12-01T04:15:00.000Z",
  entry: 200,
  stop: 198,
  target: 206,
  tick: 0.05,
  basis: "Test pattern",
};
const savedAt = "2026-12-01T04:20:00.000Z",
  now = new Date("2026-12-01T06:00:00Z");
const entry = { price: 201, quantity: 10, at: "2026-12-01T04:21:00.000Z" };
const exit = {
  price: 206,
  charges: 65,
  at: "2026-12-01T04:30:00.000Z",
  reason: "MANUAL",
  notes: "Observed prices; verified paper costs.",
};
const row = (over = {}) =>
  j.cashRecord({ ...plan, ...over }, 10, 0, 0, savedAt);
const put = (r) => localStorage.setItem(j.OUTCOME_KEY, j.serialiseOutcomes(r));
test.beforeEach(() => localStorage.clear());

test("combined journal backup round-trips more than 500 records within the size limit", async () => {
  const records = Array.from({length: 700}, (_, i) => row({symbol: `TEST${i}`}));
  const raw = j.serialiseOutcomes(records);
  assert.equal(j.parseOutcomeBook(raw).length, 700);
  await j.restoreOutcomes(raw);
  assert.equal(j.readOutcomeJournal().length, 700);
  assert.throws(() => j.parseOutcomeBook(' '.repeat(5000001)));
});

test("planned/open/skipped never become profits; Buy and Short subtract total charges once, not reserves", () => {
  const r = row();
  assert.equal(j.outcomeResult(r), undefined);
  const opened = j.applyOutcome(r, { type: "ENTER", entry }, now);
  assert.equal(j.outcomeResult(opened), undefined);
  const closed = j.applyOutcome(opened, { type: "CLOSE", exit }, now);
  assert.deepEqual(j.outcomeResult(closed), {
    gross: 50,
    charges: 65,
    net: -15,
  });
  const short = row({ side: "SELL", entry: 200, stop: 202, target: 194 });
  const s = j.applyOutcome(
    j.applyOutcome(
      short,
      { type: "ENTER", entry: { ...entry, price: 199 } },
      now,
    ),
    { type: "CLOSE", exit: { ...exit, price: 194, charges: 10 } },
    now,
  );
  assert.deepEqual(j.outcomeResult(s), { gross: 50, charges: 10, net: 40 });
  const skipped = j.applyOutcome(
    row({ symbol: "INFY" }),
    { type: "SKIP", reason: "Missed trigger" },
    now,
  );
  assert.deepEqual(j.outcomeStats([closed, s, opened, skipped]), {
    closed: 2,
    net: 25,
    charges: 75,
    open: 1,
    skipped: 1,
  });
});
test("observations reject impossible order, future times, zero/fractional quantity and invalid charges", () => {
  for (const e of [
    { ...entry, quantity: 0 },
    { ...entry, quantity: 1.5 },
    { ...entry, at: "2026-12-01T04:19:00.000Z" },
    { ...entry, at: "2026-12-01T09:00:00.000Z" },
    { ...entry, price: NaN },
  ])
    assert.throws(() =>
      j.applyOutcome(row(), { type: "ENTER", entry: e }, now),
    );
  assert.throws(() => j.applyOutcome(row(), { type: "CLOSE", exit }, now));
  const open = j.applyOutcome(row(), { type: "ENTER", entry }, now);
  for (const x of [
    { ...exit, charges: -1 },
    { ...exit, charges: NaN },
    { ...exit, at: "2026-12-01T04:20:00.000Z" },
    { ...exit, price: 0 },
  ])
    assert.throws(() => j.applyOutcome(open, { type: "CLOSE", exit: x }, now));
  assert.throws(() =>
    j.applyOutcome(open, { type: "SKIP", reason: "mistake" }, now),
  );
});
test("CE and PE are premium buys; observed option quantity must be whole lots", () => {
  for (const kind of ["CE", "PE"]) {
    const r = {
      ...row(),
      mode: "OPTIONS",
      symbol: "NIFTY08DEC2625900" + kind,
      option: { kind, expiry: "2026-12-08", lotSize: 65 },
      plan: { ...row().plan, quantity: 65 },
    };
    const open = j.applyOutcome(
      r,
      { type: "ENTER", entry: { ...entry, quantity: 65 } },
      now,
    );
    assert.equal(
      j.outcomeResult(j.applyOutcome(open, { type: "CLOSE", exit }, now)).net,
      260,
    );
    assert.throws(() =>
      j.applyOutcome(
        r,
        { type: "ENTER", entry: { ...entry, quantity: 64 } },
        now,
      ),
    );
  }
});
test("closed outcome correction keeps original observation and recalculates net", () => {
  const closed = j.applyOutcome(
    j.applyOutcome(row(), { type: "ENTER", entry }, now),
    { type: "CLOSE", exit },
    now,
  );
  const corrected = j.applyOutcome(
    closed,
    {
      type: "CORRECT",
      entry: { ...entry, quantity: 20 },
      exit: { ...exit, charges: 80 },
    },
    now,
  );
  assert.equal(j.outcomeResult(corrected).net, 20);
  assert.equal(corrected.corrections.length, 1);
  assert.deepEqual(corrected.corrections[0].previous.exit, exit);
  assert.equal(closed.exit.charges, 65);
  assert.equal(corrected.revision, 3);
});
test("an open entry can be corrected without inventing an exit", () => {
  const open = j.applyOutcome(row(), { type: "ENTER", entry }, now);
  const corrected = j.applyOutcome(
    open,
    { type: "CORRECT_ENTRY", entry: { ...entry, quantity: 12 } },
    now,
  );
  assert.equal(corrected.status, "OPEN");
  assert.equal(corrected.exit, undefined);
  assert.equal(corrected.entry.quantity, 12);
  assert.equal(corrected.corrections[0].previous.entry.quantity, 10);
  assert.equal(j.outcomeResult(corrected), undefined);
});
test("legacy afternoon plans appear without writes and acquire outcomes only on explicit action", async () => {
  const p = { ...plan, mode: "AFTERNOON" };
  const old = JSON.stringify([
    {
      id: `${p.symbol}:BUY:${p.asOf}`,
      status: "PLANNED",
      savedAt,
      plan: p,
      quantity: 10,
      brokerage: 0,
      reserve: 0,
    },
  ]);
  localStorage.setItem("afternoon_paper_plans_v1", old);
  localStorage.setItem("paper_trading_book_v1", '{"version":1,"positions":[],"observations":[]}');
  const before = localStorage.length,
    r = j.readOutcomeJournal()[0];
  assert.equal(localStorage.length, before);
  assert.equal(r.mode, "AFTERNOON");
  await j.updateOutcome(r.id, 0, { type: "ENTER", entry });
  assert.equal(localStorage.getItem("afternoon_paper_plans_v1"), old);
  assert.equal(localStorage.getItem("paper_trading_book_v1"), '{"version":1,"positions":[],"observations":[]}');
  assert.equal(j.readOutcomeJournal().length, 1);
  assert.equal(j.readOutcomeJournal()[0].status, "OPEN");
});
test("competing clicks and stale forms cannot double-enter or overwrite a newer outcome", async () => {
  put([row()]);
  const results = await Promise.allSettled([
    j.updateOutcome(row().id, 0, { type: "ENTER", entry }),
    j.updateOutcome(row().id, 0, {
      type: "ENTER",
      entry: { ...entry, price: 202 },
    }),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(j.readOutcomeJournal()[0].entry.price, 201);
  await assert.rejects(
    j.updateOutcome(row().id, 0, { type: "SKIP", reason: "stale" }),
    /changed/,
  );
});
test("corrupt storage or quota failure preserves existing records", async () => {
  localStorage.setItem(j.OUTCOME_KEY, "broken");
  await assert.rejects(
    j.updateOutcome("x", 0, { type: "SKIP", reason: "x" }),
    /not been overwritten/,
  );
  assert.equal(localStorage.getItem(j.OUTCOME_KEY), "broken");
  put([row()]);
  const before = localStorage.getItem(j.OUTCOME_KEY),
    original = dom.window.Storage.prototype.setItem;
  dom.window.Storage.prototype.setItem = function () {
    throw Error("storage full");
  };
  try {
    await assert.rejects(
      j.updateOutcome(row().id, 0, { type: "ENTER", entry }),
      /storage full/,
    );
  } finally {
    dom.window.Storage.prototype.setItem = original;
  }
  assert.equal(localStorage.getItem(j.OUTCOME_KEY), before);
});
test("backup restore deduplicates identical history and refuses conflicts atomically", async () => {
  put([row()]);
  const raw = j.serialiseOutcomes([
    row(),
    row({ symbol: "INFY", mode: "SWING" }),
  ]);
  await j.restoreOutcomes(raw);
  await j.restoreOutcomes(raw);
  assert.equal(j.readOutcomeJournal().length, 2);
  const before = localStorage.getItem(j.OUTCOME_KEY);
  const altered = { ...row(), plan: { ...row().plan, quantity: 11 } };
  await assert.rejects(
    j.restoreOutcomes(j.serialiseOutcomes([row({ symbol: "ONGC" }), altered])),
    /conflicts/,
  );
  assert.equal(localStorage.getItem(j.OUTCOME_KEY), before);
});
test("restoring outcomes over matching legacy plan originals preserves both", async () => {
  const p = { ...plan, mode: "AFTERNOON" };
  const old = JSON.stringify([
    {
      id: `${p.symbol}:BUY:${p.asOf}`,
      status: "PLANNED",
      savedAt,
      plan: p,
      quantity: 10,
      brokerage: 0,
      reserve: 0,
    },
  ]);
  localStorage.setItem("afternoon_paper_plans_v1", old);
  const r = j.readOutcomeJournal()[0];
  const closed = j.applyOutcome(
    j.applyOutcome(r, { type: "ENTER", entry }, now),
    { type: "CLOSE", exit },
    now,
  );
  await j.restoreOutcomes(j.serialiseOutcomes([closed]));
  assert.equal(j.readOutcomeJournal()[0].status, "CLOSED");
  assert.equal(localStorage.getItem("afternoon_paper_plans_v1"), old);
});
test("IST conversion is independent of device time zone and rejects impossible dates", () => {
  assert.equal(j.istInput("2026-12-01T04:21:00.000Z"), "2026-12-01T09:51:00");
  assert.equal(j.fromISTInput("2026-12-01T09:51"), "2026-12-01T04:21:00.000Z");
  assert.throws(() => j.fromISTInput("2026-02-30T09:51"));
});
test("cash saving keeps manual quantity, isolates modes, deduplicates and rechecks freshness inside the lock", async () => {
  const f = require("./scanner-fixtures.cjs"),
    { intradayPlanDetails } = require("../lib/planAssessment.ts");
  const RealDate = global.Date;
  class FakeDate extends RealDate {
    constructor(...a) {
      super(...(a.length ? a : [f.now.getTime()]));
    }
    static now() {
      return f.now.getTime();
    }
  }
  global.Date = FakeDate;
  try {
    const d = intradayPlanDetails(
      "ONGC",
      f.setupBars(),
      f.setupBars(),
      f.quote,
      f.now,
    );
    const args = {
      plan: d.plan,
      evidence: d.evidence,
      quote: f.quote,
      quantity: 10,
      brokerage: 0,
      reserve: 0,
      referenceOnly: false,
      modified: false,
    };
    await j.saveCashOutcomePlan(args);
    await j.saveCashOutcomePlan(args);
    assert.equal(j.readOutcomeJournal().length, 1);
    assert.equal(j.readOutcomeJournal()[0].plan.quantity, 10);
    assert.equal(localStorage.getItem("paper_trading_book_v1"), null);
    await assert.rejects(
      j.saveCashOutcomePlan({ ...args, modified: true }),
      /fresh recheck/,
    );
    const locks = navigator.locks;
    Object.defineProperty(navigator, "locks", {
      configurable: true,
      value: {
        request: async (_, fn) => {
          global.Date = RealDate;
          return fn();
        },
      },
    });
    await assert.rejects(j.saveCashOutcomePlan(args), /fresh recheck/);
    Object.defineProperty(navigator, "locks", {
      configurable: true,
      value: locks,
    });
  } finally {
    global.Date = RealDate;
  }
});

test('restore rejects impossible dates and malformed correction history without any writes',async()=>{
 put([row()]);const before=localStorage.getItem(j.OUTCOME_KEY);
 const closed=j.applyOutcome(j.applyOutcome(row({symbol:'INFY'}),{type:'ENTER',entry},now),{type:'CLOSE',exit},now);
 const invalid=[
  {...closed,savedAt:'2026-02-30T04:20:00.000Z'},
  {...closed,mode:'OPTIONS',option:{kind:'CE',expiry:'2026-02-30',lotSize:1}},
  {...closed,corrections:[{at:now.toISOString(),previous:{status:'PLANNED'}}]},
  {...closed,corrections:[{at:savedAt,previous:{status:'CLOSED',entry,exit}}]},
 ];
 for(const r of invalid){await assert.rejects(j.restoreOutcomes(j.serialiseOutcomes([r])));assert.equal(localStorage.getItem(j.OUTCOME_KEY),before);}
});

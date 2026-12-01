require("./load-ts.cjs");
const test = require("node:test"),
  assert = require("node:assert/strict");
const f = require("./afternoon-fixtures.cjs"),
  morning = require("./scanner-fixtures.cjs");
const p = require("../lib/paperStrategy.ts"),
  a = require("../lib/planAssessment.ts"),
  r = require("../lib/stockRadar.ts"),
  s = require("../lib/intradaySession.ts"),
  m = require("../lib/manualTradePlan.ts"),
  review = require("../lib/reviewList.ts"),
  log = require("../lib/afternoonPaperLog.ts");
const detail = (short = false) =>
  a.intradayPlanDetails(
    "SBIN",
    short ? f.mirror(f.bars()) : f.bars(),
    short ? f.mirror(f.bars()) : f.bars(),
    short
      ? { ...f.quote, price: 197.79, bid: 197.79, ask: 197.8, bidQuantity: 100 }
      : f.quote,
    f.now,
    [],
    "AFTERNOON",
  );
test("afternoon independently qualifies Buy and Short; morning cannot leak into afternoon or vice versa", () => {
  for (const short of [false, true]) {
    const d = detail(short);
    assert.equal(d.evidence.qualified, true, JSON.stringify(d.evidence));
    assert.equal(d.plan.mode, "AFTERNOON");
    assert.equal(d.plan.side, short ? "SELL" : "BUY");
    const q = short
      ? { ...f.quote, price: 197.79, bid: 197.79, ask: 197.8, bidQuantity: 100 }
      : f.quote;
    assert.equal(
      r.radarCandidate(d.plan, d.evidence, q, f.now).mode,
      "AFTERNOON",
    );
    assert.equal(
      r.radarCandidate(
        d.plan,
        d.evidence,
        q,
        new Date(f.now.getTime() + 31000),
      ),
      null,
    );
  }
  assert.match(
    p.findAfternoonSetup("SBIN", f.bars(), f.bars(), f.quote, f.now).setup
      .version,
    /afternoon/,
  );
  assert.equal(
    p.findScanner3RSetup("SBIN", f.bars(), f.bars(), f.quote, f.now).setup,
    undefined,
  );
  assert.equal(
    p.findAfternoonSetup(
      "SBIN",
      morning.setupBars(),
      morning.setupBars(),
      morning.quote,
      morning.now,
    ).setup,
    undefined,
  );
  assert.ok(
    p.findScanner3RSetup(
      "SBIN",
      morning.setupBars(),
      morning.setupBars(),
      morning.quote,
      morning.now,
    ).setup,
  );
  assert.equal(
    a.intradayPlanDetails(
      "SBIN",
      f.bars(),
      f.bars(),
      f.quote,
      f.now,
      ["NIFTY failed"],
      "AFTERNOON",
    ).evidence.qualified,
    false,
  );
});
test("afternoon boundary, holidays, unverified calendar and expiry fail closed", () => {
  for (const [time, expected] of [
    ["12:59:59", false],
    ["13:00:00", true],
    ["14:44:59", true],
    ["14:45:00", false],
  ])
    assert.equal(
      r.radarWindow("AFTERNOON", new Date(`2026-12-02T${time}+05:30`)),
      expected,
    );
  for (const date of ["2026-12-25", "2026-12-05", "2027-01-04"])
    assert.equal(
      r.radarWindow("AFTERNOON", new Date(`${date}T13:30:00+05:30`)),
      false,
    );
  assert.equal(
    s.intradayExpiry("AFTERNOON", Date.parse("2026-12-02T14:40:00+05:30")),
    new Date("2026-12-02T14:45:00+05:30").toISOString(),
  );
  assert.equal(
    r.radarWindow("INTRADAY", new Date("2026-12-02T11:15:00+05:30")),
    false,
  );
});
test("positive net profit alone cannot approve a setup; costs must leave reward above total loss", () => {
  const d = detail();
  const check = (net, loss) =>
    a.assessPlan(
      d.plan,
      d.evidence,
      f.quote,
      f.now,
      10,
      net,
      false,
      false,
      loss,
    );
  for (const [net, loss] of [
    [-1, 100],
    [0, 100],
    [99, 100],
    [100, 100],
    [100, undefined],
    [NaN, 100],
    [100, 0],
  ])
    assert.equal(check(net, loss).pass, false);
  assert.equal(check(100.01, 100).action, "BUY SETUP");
  const c = m.evaluateManualPlan(
    "AFTERNOON",
    d.plan.entry,
    d.plan.stop,
    d.plan.target,
    10,
  );
  assert.ok(c.netReward > 0);
  assert.ok(c.netRR < 1);
  assert.equal(check(c.netReward, c.totalLoss).action, "WAIT");
  assert.deepEqual(
    m.manualPlanCosts("AFTERNOON", 200, 180, 10, 65, "SELL"),
    m.manualPlanCosts("INTRADAY", 200, 180, 10, 65, "SELL"),
  );
});
test("afternoon review data and paper plans are separate and cannot be mistaken for fills", () => {
  const d = detail(),
    snapshot = review.reviewSnapshot(d.plan, d.candles, f.now.toISOString());
  const list = review.addReviewItem(review.emptyReviewList("AFTERNOON"), {
    symbol: "SBIN",
    name: "State Bank",
    savedAt: f.now.toISOString(),
    snapshot,
  });
  assert.equal(list.items[0].snapshot.plan.mode, "AFTERNOON");
  assert.notEqual(review.reviewKey("AFTERNOON"), review.reviewKey("INTRADAY"));
  assert.throws(() => review.parseReviewList(JSON.stringify(list), "INTRADAY"));
  const row = {
    id: `SBIN:BUY:${d.plan.asOf}`,
    status: "PLANNED",
    savedAt: f.now.toISOString(),
    plan: d.plan,
    quantity: 100,
    brokerage: 65,
    reserve: 5,
  };
  assert.equal(log.parseAfternoonLog(JSON.stringify([row])).length, 1);
  assert.throws(() =>
    log.parseAfternoonLog(JSON.stringify([{ ...row, status: "FILLED" }])),
  );
  assert.throws(() => log.parseAfternoonLog(JSON.stringify([row, row])));
  assert.throws(() => log.parseAfternoonLog("{broken"));
  assert.throws(() =>
    log.parseAfternoonLog(
      JSON.stringify([{ ...row, plan: { ...d.plan, mode: "INTRADAY" } }]),
    ),
  );
});

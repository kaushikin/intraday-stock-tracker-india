require("./load-ts.cjs");
const test = require("node:test"),
  assert = require("node:assert/strict");
const m = require("../lib/manualTradePlan.ts"),
  s = require("../lib/swingStrategy.ts");
const f = require("./scanner-fixtures.cjs"),
  sf = require("./swing-fixtures.cjs");
const fees = require("../lib/brokerCharges.ts"),
  delivery = require("../lib/deliveryCharges.ts");
test("custom brokerage is charged once per round trip with additional GST, taxes and delivery DP; published estimators stay unchanged", () => {
  const i = m.manualPlanCosts("INTRADAY", 200, 210, 10, 65),
    d = m.manualPlanCosts("SWING", 200, 210, 10, 65);
  assert.equal(i.brokerage, 65);
  assert.equal(d.brokerage, 65);
  assert.equal(i.dp, 0);
  assert.equal(d.dp, 20);
  assert.ok(Math.abs(d.dpGST - 3.6) < 1e-9);
  assert.ok(i.gst > 11.7);
  assert.ok(d.total > i.total + 23.6);
  assert.equal(fees.estimateCashCharges(200, 210, 10).brokerage, 10);
  assert.equal(delivery.estimateDeliveryCharges(200, 210, 10).brokerage, 10);
  assert.ok(m.manualPlanCosts("INTRADAY", 200, 210, 10, 0).total < i.total);
});
test("manual quantity is not rejected by old ₹50 or ₹400 budgets; price loss and all-in loss remain separate", () => {
  const r = m.evaluateManualPlan("SWING", 200, 196, 208, 100, 65, 5);
  assert.equal(r.quantity, 100);
  assert.equal(r.priceLoss, 400);
  assert.ok(r.totalLoss > 465);
  assert.equal(r.totalLoss, 400 + r.atStop.total + 5);
  assert.equal(r.netReward, 800 - r.atTarget.total - 5);
  assert.ok(r.cash > 20000);
  assert.ok(
    m.evaluateManualPlan("INTRADAY", 200, 190, 230, 100).priceLoss > 400,
  );
  assert.ok(m.evaluateManualPlan("SWING", 200, 196, 200.1, 1).netReward < 0);
  for (const args of [
    [200, 201, 210, 1],
    [200, 196, 199, 1],
    [200, 196, 210, 0],
    [200, 196, 210, 1.5],
    [200, 196, 210, Infinity],
  ])
    assert.throws(() => m.evaluateManualPlan("SWING", ...args));
  assert.throws(() => m.evaluateManualPlan("SWING", 200, 196, 208, 1, 65, -1));
});
test("intraday chart references use completed consecutive candles and do not invent missing feed data", () => {
  const bars = f.setupBars(),
    p = m.intradayReferencePlan("SBIN", bars, f.quote, f.now);
  assert.ok(m.validManualPlan(p));
  assert.equal(p.entry, 202.21);
  assert.equal(p.stop, 194.99);
  assert.equal(p.target, 223.87);
  assert.match(p.basis, /calculated 3R/);
  const future = {
    ...bars.at(-1),
    time: "2026-11-20T10:00:00+05:30",
    high: 999,
  };
  assert.deepEqual(
    m.intradayReferencePlan("SBIN", [...bars, future], f.quote, f.now),
    undefined,
  );
  assert.equal(
    m.intradayReferencePlan(
      "SBIN",
      bars.filter((_, i) => i !== bars.length - 2),
      f.quote,
      f.now,
    ),
    undefined,
  );
  assert.equal(
    m.intradayReferencePlan("SBIN", bars, undefined, f.now),
    undefined,
  );
  assert.equal(m.validManualPlan({ ...p, entry: 0 }), false);
  assert.equal(m.validManualPlan({ ...p, resistance: NaN }), false);
});
test("a rejected swing chart still has an explicit manual reference, while an invalid history does not", () => {
  const bars = sf.bars(),
    r = s.screenSwing("SBIN", bars, bars, 0.01, sf.now);
  assert.equal(r.status, "SKIP");
  assert.ok(m.validManualPlan(r.reviewPlan));
  assert.ok(r.reasons.length);
  assert.equal(r.setup, undefined);
  assert.match(r.reviewPlan.basis, /calculated 2R/);
  assert.equal(
    s.screenSwing("SBIN", [], bars, 0.01, sf.now).reviewPlan,
    undefined,
  );
  const invalid = structuredClone(bars);
  invalid[85].open = 300;
  invalid[85].high = 310;
  assert.equal(
    s.screenSwing("SBIN", invalid, bars, 0.01, sf.now).reviewPlan,
    undefined,
  );
});

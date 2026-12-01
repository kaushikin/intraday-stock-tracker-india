require("./load-ts.cjs");
const test = require("node:test"),
  assert = require("node:assert/strict");
const f = require("./scanner-fixtures.cjs"),
  short = require("../lib/intradayShort.ts"),
  a = require("../lib/planAssessment.ts"),
  m = require("../lib/manualTradePlan.ts"),
  fees = require("../lib/brokerCharges.ts"),
  p = require("../lib/paperStrategy.ts");
const mirror = (bars) =>
  bars.map((b) => ({
    ...b,
    open: 400 - b.open,
    high: 400 - b.low,
    low: 400 - b.high,
    close: 400 - b.close,
  }));
const bars = () => mirror(f.setupBars());
const quote = () => ({
  ...f.quote,
  price: 197.79,
  bid: 197.79,
  ask: 197.8,
  bidQuantity: 1000,
});
test("bearish short needs its own pattern; a rejected buy is not treated as a sell", () => {
  const q = quote(),
    found = short.findIntradayShortSetup("SBIN", bars(), bars(), q, f.now);
  assert.equal(found.setup.side, "SELL");
  assert.equal(found.setup.entry, 197.79);
  assert.equal(found.setup.stop, 205.01);
  assert.ok(Math.abs(found.setup.target - 176.13) < 1e-8);
  assert.equal(
    p.findScanner3RSetup("SBIN", bars(), bars(), q, f.now).setup,
    undefined,
  );
  assert.equal(
    short.findIntradayShortSetup(
      "SBIN",
      f.setupBars(),
      f.setupBars(),
      f.quote,
      f.now,
    ).setup,
    undefined,
  );
  assert.equal(
    short.findIntradayShortSetup("SBIN", bars(), f.setupBars(), q, f.now).setup,
    undefined,
  );
  const stale = {
    ...q,
    exchangeTime: new Date(f.now.getTime() - 31000).toISOString(),
  };
  assert.equal(
    short.findIntradayShortSetup("SBIN", bars(), bars(), stale, f.now)
      .dataReady,
    false,
  );
  assert.equal(
    short.findIntradayShortSetup("SBIN", bars().slice(-20), bars(), q, f.now)
      .setup,
    undefined,
  );
  const details = a.intradayPlanDetails("SBIN", bars(), bars(), q, f.now);
  assert.equal(details.plan.side, "SELL");
  assert.equal(details.evidence.qualified, true);
  const buy = a.intradayPlanDetails(
      "SBIN",
      f.setupBars(),
      f.setupBars(),
      f.quote,
      f.now,
    ),
    setup = p.findScanner3RSetup(
      "SBIN",
      f.setupBars(),
      f.setupBars(),
      f.quote,
      f.now,
    ).setup;
  assert.equal(buy.plan.entry, setup.entry);
  assert.equal(buy.plan.stop, setup.stop);
  assert.equal(buy.plan.target, setup.target);
  assert.equal(buy.plan.asOf, setup.barTime);
});
test("short assessment gates quotes, bid depth, costs, edited levels, saved references and expiry", () => {
  const q = quote(),
    d = a.intradayPlanDetails("SBIN", bars(), bars(), q, f.now),
    money = m.evaluateManualPlan(
      "INTRADAY",
      d.plan.entry,
      d.plan.stop,
      d.plan.target,
      100,
      65,
      0,
      "SELL",
    );
  const check = (
    extra = {},
    at = f.now,
    reference = false,
    edited = false,
    reward = money.netReward,
  ) =>
    a.assessPlan(
      d.plan,
      d.evidence,
      { ...q, ...extra },
      at,
      100,
      reward,
      reference,
      edited,
      money.totalLoss,
    );
  assert.equal(check().action, "SELL / SHORT SETUP");
  assert.equal(check({ bidQuantity: 99 }).action, "WAIT");
  assert.equal(check({ bidQuantity: undefined }).pass, false);
  assert.equal(
    check({}, new Date(f.now.getTime() + 31000)).action,
    "RECHECK DATA",
  );
  assert.equal(check({}, f.now, true).pass, false);
  assert.equal(check({}, f.now, false, true).pass, false);
  assert.equal(check({}, f.now, false, false, -1).pass, false);
  assert.equal(check({ bid: 190, ask: 190.01 }).pass, false);
  assert.equal(check({ bid: 205.02, ask: 205.03 }).pass, false);
  assert.equal(check({ instrumentAsOf: "2026-11-19" }).pass, false);
  const later = new Date(f.now.getTime() + 10 * 60000);
  assert.equal(
    check(
      { exchangeTime: later.toISOString(), lastUpdated: later.toISOString() },
      later,
    ).pass,
    false,
  );
});
test("short fees tax the opening sell and closing buy correctly, with no delivery short support", () => {
  const actual = m.manualPlanCosts("INTRADAY", 200, 180, 10, 65, "SELL"),
    published = fees.estimateCashCharges(180, 200, 10);
  const gst =
    (65 + published.exchange + published.sebi + published.ipft) *
    fees.CHARGE_SCHEDULE.gstRate;
  assert.ok(
    Math.abs(
      actual.taxes -
        (published.stt +
          published.stamp +
          published.exchange +
          published.sebi +
          published.ipft +
          gst),
    ) < 1e-8,
  );
  assert.equal(actual.brokerage, 65);
  assert.equal(actual.dp, 0);
  const result = m.evaluateManualPlan(
    "INTRADAY",
    200,
    210,
    170,
    50,
    65,
    0,
    "SELL",
  );
  assert.equal(result.priceLoss, 500);
  assert.equal(result.grossReward, 1500);
  assert.ok(result.totalLoss > 565);
  assert.throws(
    () => m.evaluateManualPlan("SWING", 200, 210, 170, 10, 65, 0, "SELL"),
    /intraday only/,
  );
  assert.equal(
    m.validManualPlan({
      version: 1,
      symbol: "SBIN",
      mode: "SWING",
      side: "SELL",
      asOf: f.now.toISOString(),
      entry: 200,
      stop: 210,
      target: 170,
      tick: 0.01,
      basis: "short",
    }),
    false,
  );
});

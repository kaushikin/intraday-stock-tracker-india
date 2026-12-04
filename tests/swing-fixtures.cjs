require("./load-ts.cjs");
const strategy = require("../lib/swingStrategy.ts"),
  calendar = require("../lib/swingCalendar.ts");
const now = new Date("2026-12-01T04:30:00Z");
const setup = {
  id: `${strategy.SWING_VERSION}:SBIN:2026-11-30`,
  version: strategy.SWING_VERSION,
  symbol: "SBIN",
  day: "2026-11-30",
  validOn: "2026-12-01",
  trigger: 200,
  stop: 199.7,
  target: 230,
  tick: 0.01,
  atr: 10,
  close: 199.8,
};
const quote = {
  exchange: 'NSE', token: '3045', tradingSymbol: 'SBIN-EQ',
  price: 200,
  bid: 199.99,
  ask: 200,
  askQuantity: 1000,
  change: 0,
  tickSize: 0.01,
  instrumentAsOf: "2026-12-01",
  master: require("./data-provenance-fixture.cjs").cashMaster(now.toISOString()),
  exchangeTime: now.toISOString(),
  lastUpdated: now.toISOString(),
};
function evidence(plan) {
  return {
    brokerPrice: 200,
    brokerClose: 199.8,
    feeStop: plan.atStop.total,
    feeTarget: plan.atTarget.total,
    eventsClear: true,
    historyChecked: true,
    notes: "Fictional test: independent chart, events and fee comparison.",
  };
}
function bars() {
  const days = [];
  let day = "2026-11-30";
  while (days.length < 90) {
    if (calendar.sessionDay(day)) days.unshift(day);
    day = calendar.moveDay(day, -1);
  }
  return days.map((day, i) => ({
    day,
    time: calendar.dateAt(day, "09:15").toISOString(),
    open: 198 + i * 0.01,
    close: 198 + i * 0.01 + 0.005,
    high: 235,
    low: 190,
    volume: 100000,
  }));
}
module.exports = { now, setup, quote, evidence, bars };

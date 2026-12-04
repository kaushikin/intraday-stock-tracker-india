const f = require("./scanner-fixtures.cjs");
const now = new Date("2026-11-20T13:00:05+05:30");
function bars() {
  const history = f.setupBars().slice(0, 300);
  for (let i = 0; i < 39; i++)
    history.push(
      f.bar(
        Date.parse("2026-11-20T09:15:00+05:30") + i * 300000,
        196 + i * 0.08,
      ),
    );
  return [
    ...history,
    ...f
      .setupBars()
      .slice(-6)
      .map((b) => ({
        ...b,
        time: new Date(Date.parse(b.time) + 195 * 60000).toISOString(),
      })),
  ];
}
const quote = {
  ...f.quote,
  master: require("./data-provenance-fixture.cjs").cashMaster(now.toISOString()),
  exchangeTime: now.toISOString(),
  lastUpdated: now.toISOString(),
};
const mirror = (bars) =>
  bars.map((b) => ({
    ...b,
    open: 400 - b.open,
    high: 400 - b.low,
    low: 400 - b.high,
    close: 400 - b.close,
  }));
module.exports = { now, bars, quote, mirror };

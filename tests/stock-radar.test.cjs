require("./load-ts.cjs");
const test = require("node:test"),
  assert = require("node:assert/strict");
const r = require("../lib/stockRadar.ts"),
  a = require("../lib/planAssessment.ts"),
  f = require("./scanner-fixtures.cjs");
const buy = () =>
  a.intradayPlanDetails("SBIN", f.setupBars(), f.setupBars(), f.quote, f.now);
test("radar emits only a qualified fresh directional pattern; references, stale data, wide spread, missing depth and late entries do not alert", () => {
  const d = buy(),
    c = r.radarCandidate(d.plan, d.evidence, f.quote, f.now);
  assert.equal(c.side, "BUY");
  assert.match(c.reason, /Choose quantity and check costs/);
  assert.equal(
    r.radarCandidate(
      d.plan,
      { ...d.evidence, qualified: false },
      f.quote,
      f.now,
    ),
    null,
  );
  assert.equal(
    r.radarCandidate(
      d.plan,
      d.evidence,
      f.quote,
      new Date(f.now.getTime() + 31000),
    ),
    null,
  );
  assert.equal(
    r.radarCandidate(
      d.plan,
      d.evidence,
      { ...f.quote, ask: f.quote.bid + 10 },
      f.now,
    ),
    null,
  );
  assert.equal(
    r.radarCandidate(d.plan, d.evidence, { ...f.quote, askQuantity: 0 }, f.now),
    null,
  );
  assert.equal(
    r.radarCandidate(
      d.plan,
      d.evidence,
      { ...f.quote, ask: d.plan.entry + 5, bid: d.plan.entry + 4.99 },
      f.now,
    ),
    null,
  );
  assert.equal(
    r.radarCandidate(
      d.plan,
      d.evidence,
      f.quote,
      new Date("2026-11-20T11:16:00+05:30"),
    ),
    null,
  );
  const mirror = (bs) =>
      bs.map((b) => ({
        ...b,
        open: 400 - b.open,
        high: 400 - b.low,
        low: 400 - b.high,
        close: 400 - b.close,
      })),
    q = {
      ...f.quote,
      price: 197.79,
      bid: 197.79,
      ask: 197.8,
      bidQuantity: 1000,
    };
  const short = a.intradayPlanDetails(
    "SBIN",
    mirror(f.setupBars()),
    mirror(f.setupBars()),
    q,
    f.now,
  );
  assert.equal(
    r.radarCandidate(short.plan, short.evidence, q, f.now).side,
    "SELL",
  );
  assert.equal(
    r.radarCandidate(
      short.plan,
      short.evidence,
      { ...q, bidQuantity: 0 },
      f.now,
    ),
    null,
  );
});
test("same candle is alerted once across rescan/reload; later candles can alert, stale payloads and expired candidates cannot", () => {
  const d = buy(),
    c = r.radarCandidate(d.plan, d.evidence, f.quote, f.now);
  const first = r.unseenRadar([c], null, f.now);
  assert.equal(first.fresh.length, 1);
  assert.equal(r.unseenRadar([c], first.saved, f.now).fresh.length, 0);
  assert.equal(
    r.unseenRadar([{ ...c, id: c.id + ":next" }], first.saved, f.now).fresh
      .length,
    1,
  );
  assert.equal(
    r.unseenRadar([c], null, new Date(f.now.getTime() + 31000)).fresh.length,
    0,
  );
  assert.equal(
    r.unseenRadar([{ ...c, expiresAt: f.now.toISOString() }], null, f.now).fresh
      .length,
    0,
  );
  assert.equal(
    r.unseenRadar([{ ...c, checkedAt: "bad" }], null, f.now).fresh.length,
    0,
  );
  assert.equal(r.unseenRadar([c], "{bad", f.now).fresh.length, 1);
});
test("cash radar respects verified exchange days and separate windows without widening strategies", () => {
  assert.equal(
    r.radarWindow("INTRADAY", new Date("2026-12-02T09:44:59+05:30")),
    false,
  );
  assert.equal(
    r.radarWindow("INTRADAY", new Date("2026-12-02T09:45:00+05:30")),
    true,
  );
  assert.equal(
    r.radarWindow("INTRADAY", new Date("2026-12-02T11:15:00+05:30")),
    false,
  );
  assert.equal(
    r.radarWindow("SWING", new Date("2026-12-02T12:00:00+05:30")),
    true,
  );
  assert.equal(
    r.radarWindow("SWING", new Date("2026-12-02T15:20:00+05:30")),
    false,
  );
  assert.equal(
    r.radarWindow("INTRADAY", new Date("2026-12-25T10:00:00+05:30")),
    false,
  );
  assert.equal(
    r.radarWindow("INTRADAY", new Date("2027-01-04T10:00:00+05:30")),
    false,
  );
  assert.equal(r.scanDelay("INTRADAY", false), 300000);
  assert.equal(r.scanDelay("INTRADAY", true), 600000);
});

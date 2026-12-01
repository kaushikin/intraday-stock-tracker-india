require("./load-ts.cjs");
const test = require("node:test"),
  assert = require("node:assert/strict");
const q = require("../lib/marketDataQuality.ts"),
  time = require("../lib/strictTime.ts"),
  identity = require("../lib/quoteIdentity.ts"),
  cal = require("../lib/tradingCalendar.ts"),
  hours = require("../lib/marketHours.ts");
const f = require("./scanner-fixtures.cjs"),
  of = require("./options-fixtures.cjs"),
  opt = require("../lib/indexOptions.ts"),
  log = require("../lib/optionsPaperLog.ts");
const { master } = require("./data-provenance-fixture.cjs");
const now = f.now;
test("strict timestamps distinguish real leap dates, impossible dates, clock errors and missing values", () => {
  for (const value of [
    "2026-02-30T10:00:00Z",
    "2026-02-29 10:00:00",
    "31-Apr-2026 12:00:00",
    "2026-11-20T24:00:00Z",
    "2026-11-20T10:60:00Z",
    "2026-11-20T10:00:60Z",
    "2026-11-20T10:00:00+14:01",
    "2026-11-20T10:00:00+05:99",
    "2026-11-20T10:00:00junkZ",
    1700000000,
  ])
    assert.equal(time.exchangeTimestamp(value), undefined, String(value));
  assert.equal(
    time.exchangeTimestamp("2024-02-29 10:00:00"),
    "2024-02-29T04:30:00.000Z",
  );
  for (const value of [
    "20-Nov-2026 09:45:05",
    "20-11-2026 09:45:05",
    "2026-11-20 09:45:05",
    "2026-11-20T09:45:05+0530",
    "2026-11-20T04:15:05Z",
  ])
    assert.equal(time.exchangeTimestamp(value), now.toISOString());
  assert.match(time.timestampProblem(undefined, "Quote", now), /missing/);
  assert.match(
    time.timestampProblem("2026-02-30T10:00:00Z", "Quote", now),
    /invalid/,
  );
  assert.equal(
    q.quoteProblem(
      { ...f.quote, exchangeTime: new Date(+now - 30000).toISOString() },
      now,
    ),
    null,
  );
  assert.match(
    q.quoteProblem(
      { ...f.quote, exchangeTime: new Date(+now - 31000).toISOString() },
      now,
    ),
    /stale/,
  );
  assert.equal(
    q.quoteProblem(
      { ...f.quote, exchangeTime: new Date(+now + 5000).toISOString() },
      now,
    ),
    null,
  );
  assert.match(
    q.quoteProblem(
      { ...f.quote, exchangeTime: new Date(+now + 5001).toISOString() },
      now,
    ),
    /future/,
  );
});
test("cash mapping requires one exchange/token/symbol match and preserves partial unrelated results", () => {
  const items = [
    {
      symbol: "SBIN",
      token: "3045",
      exchange: "NSE",
      tradingSymbol: "SBIN-EQ",
    },
    { symbol: "TCS", token: "11536", exchange: "NSE", tradingSymbol: "TCS-EQ" },
  ];
  const row = {
    symbolToken: "3045",
    exchange: "NSE",
    tradingSymbol: "SBIN-EQ",
    ltp: 200,
    exchFeedTime: "20-Nov-2026 09:45:05",
    exchTradeTime: "20-Nov-2026 09:40:05",
  };
  const tcs = { ...row, symbolToken: "11536", tradingSymbol: "TCS-EQ" };
  for (const rows of [
    [{ ...row, exchange: "BSE" }, tcs],
    [{ ...row, tradingSymbol: "OTHER-EQ" }, tcs],
    [row, row, tcs],
    [tcs],
  ]) {
    const r = identity.mapCashQuotes(
      { data: { fetched: rows } },
      items,
      now.toISOString(),
    );
    assert.deepEqual(
      r.quotes.map((x) => x.symbol),
      ["TCS"],
    );
    assert.equal(r.errors[0].symbol, "SBIN");
  }
  const r = identity.mapCashQuotes(
    { data: { fetched: [row, tcs] } },
    items,
    now.toISOString(),
  );
  assert.equal(r.errors.length, 0);
  assert.equal(r.quotes[0].tradeTime, "2026-11-20T04:10:05.000Z");
  assert.notEqual(r.quotes[0].tradeTime, r.quotes[0].lastUpdated);
  const idx = {
    ...identity.INDEX_IDENTITIES.NIFTY,
    price: 25000,
    feedTime: now.toISOString(),
    receivedAt: now.toISOString(),
  };
  assert.equal(identity.spotProblem(idx, "NIFTY", now), null);
  assert.match(
    identity.spotProblem({ ...idx, tradingSymbol: "NIFTY" }, "NIFTY", now),
    /identity/,
  );
});
test("completed quality errors remain explicit; identical duplicates and forming bars are safe", () => {
  const bars = f.setupBars();
  const last = bars.at(-1),
    forming = { ...last, time: "2026-11-20T09:45:00+05:30" };
  const good = q.validateCandles([...bars, last, forming], now);
  assert.equal(good.bars.length, bars.length);
  assert.equal(good.errors.length, 0);
  assert.equal(good.excludedForming, 1);
  for (const extra of [
    { ...last, high: last.low - 1 },
    { ...last, close: last.close - 0.1 },
    { ...last, time: "2026-11-20T10:00:00+05:30" },
    { ...last, time: "2026-02-30T09:40:00+05:30" },
  ]) {
    const r = q.validateCandles([...bars, extra], now);
    assert.ok(r.errors.length);
    assert.ok(r.bars.length);
    assert.deepEqual(q.completedCandles([...bars, extra], now), []);
  }
  assert.equal(q.candleProblem(bars, now, 300), null);
  assert.match(
    q.candleProblem(
      bars.filter((_, i) => i !== 50),
      now,
      300,
    ),
    /history.*missing/,
  );
  assert.match(q.candleProblem(bars.slice(-30), now, 300), /Need 300/);
  const weekend = of.bars();
  assert.equal(q.candleProblem(weekend, of.now, 300), null);
  const gap = structuredClone(bars);
  gap[50].open = 1;
  gap[50].low = 1;
  assert.match(q.validateCandles(gap, now).errors.join(" "), /discontinuity/);
});
test("calendar manifests are sourced and unknown years never become weekday-only sessions", () => {
  assert.ok(cal.VERIFIED_CALENDARS[2026].sources.length === 4);
  assert.equal(cal.adjacentSession("2026-11-23", 1), "2026-11-25");
  assert.throws(() => cal.adjacentSession("2026-12-31", 1), /unverified year/);
  assert.equal(
    hours.getIndianMarketStatus(new Date("2027-01-04T10:00:00+05:30")),
    "CALENDAR_UNVERIFIED",
  );
  // Deliberately synthetic next-year calendar tests the registry update mechanism, not real holidays.
  const fixture = {
    ...cal.VERIFIED_CALENDARS[2026],
    year: 2027,
    version: "TEST-ONLY",
    holidays: ["2027-01-01"],
    excludedSpecialSessions: [],
  };
  const registry = {
    ...cal.VERIFIED_CALENDARS,
    2027: cal.validateCalendar(fixture),
  };
  assert.equal(cal.adjacentSession("2026-12-31", 1, registry), "2027-01-04");
  assert.equal(cal.adjacentSession("2027-01-04", -1, registry), "2026-12-31");
  assert.throws(() =>
    cal.validateCalendar({ ...fixture, holidays: ["2027-02-30"] }),
  );
  assert.throws(() => cal.validateCalendar({ ...fixture, sources: [] }));
});
test("runtime option boundaries reject malformed contracts, selected identities and stale underlying", () => {
  for (const kind of ["CE", "PE"])
    assert.equal(
      opt.assessOption(of.snapshot(kind), of.inputs, of.now).ok,
      true,
    );
  for (const patch of [
    { underlying: "OTHER" },
    { token: "abc" },
    { symbol: "OTHER" },
    { strike: 0 },
    { tick: undefined },
    { freezeUnits: undefined },
    { freezeUnits: 65.5 },
    { lotSize: 1.5 },
    { expiry: "2026-02-30" },
    { exchange: "BSE" },
    { instrumentType: "FUTIDX" },
  ]) {
    const s = of.snapshot();
    Object.assign(s.selected.contract, patch);
    assert.equal(
      opt.assessOption(s, of.inputs, of.now).ok,
      false,
      JSON.stringify(patch),
    );
    assert.ok(opt.contractProblem(s.selected.contract));
  }
  for (const mutate of [
    (s) => (s.underlying = "BANKNIFTY"),
    (s) => (s.expiry = "2026-12-15"),
    (s) => (s.selected.contract = { ...s.selected.contract, token: "99999" }),
    (s) => s.rows.push(s.rows[0]),
    (s) => (s.spotQuote.feedTime = new Date(+of.now - 31000).toISOString()),
    (s) => (s.spotQuote.tradingSymbol = "WRONG"),
    (s) => delete s.selected.contract.master,
    (s) => (s.selected.quote.bid = 110),
    (s) => (s.selected.quote.askQty = undefined),
    (s) => s.selected.candles.splice(7, 1),
  ]) {
    const s = of.snapshot();
    mutate(s);
    assert.equal(opt.assessOption(s, of.inputs, of.now).ok, false);
  }
  assert.equal(
    opt.assessOption(of.snapshot(), { ...of.inputs, lots: 1.5 }, of.now).ok,
    false,
  );
});
test("historical options preserve frozen fees and expired contracts; invalid imports cannot write", async () => {
  const s = of.snapshot(),
    math = opt.optionMath(s.selected.contract, of.inputs);
  const r = {
    id: s.selected.contract.symbol + ":" + s.bias.asOf,
    status: "PLANNED",
    savedAt: of.now.toISOString(),
    contract: s.selected.contract,
    inputs: of.inputs,
    indexReason: s.bias.reason,
    quoteTime: of.now.toISOString(),
    netTarget: math.netTarget,
    totalLoss: math.totalLoss,
  };
  const raw = JSON.stringify([r]);
  assert.equal(log.parseOptionsLog(raw)[0].contract.expiry, "2026-12-08");
  const realFees = opt.optionFees;
  opt.optionFees = () => {
    throw Error("Must not recalculate historical fees with live schedule");
  };
  try {
    assert.equal(log.parseOptionsLog(raw)[0].totalLoss, math.totalLoss);
  } finally {
    opt.optionFees = realFees;
  }
  let writes = 0;
  Object.defineProperty(global, "localStorage", {
    configurable: true,
    value: { getItem: () => raw, setItem: () => writes++ },
  });
  Object.defineProperty(global, "navigator", {
    configurable: true,
    value: { locks: { request: async (k, fn) => fn() } },
  });
  for (const patch of [
    { savedAt: "2026-02-30T10:00:00Z" },
    { quoteTime: "bad" },
    { id: "incoherent" },
    { totalLoss: -10 },
    { totalLoss: math.totalLoss + 1 },
    { netTarget: math.netTarget + 1 },
    { schemaVersion: 99 },
  ])
    await assert.rejects(() =>
      log.restoreOptionsLog(JSON.stringify([{ ...r, ...patch }])),
    );
  assert.equal(writes, 0);
  assert.equal(localStorage.getItem(), raw);
});

test("fresh option/spot cannot hide corrupt or missing underlying indicator history", () => {
  for (const change of [
    (s) => delete s.indexCandles,
    (s) => s.indexCandles.splice(40, 1),
    (s) => (s.indexCandles[50].high = -1),
  ]) {
    const s = of.snapshot();
    change(s);
    assert.ok(opt.underlyingDataProblem(s, of.now));
    assert.equal(opt.assessOption(s, of.inputs, of.now).ok, false);
    assert.equal(
      opt.optionDataProblem(s, of.now),
      opt.underlyingDataProblem(s, of.now),
    );
  }
});

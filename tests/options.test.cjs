require("./load-ts.cjs");
const test = require("node:test"),
  assert = require("node:assert/strict"),
  o = require("../lib/indexOptions.ts"),
  f = require("./options-fixtures.cjs");
test("NFO contracts validate symbol, paise conversion, expiry, lot, freeze and identity conflicts", () => {
  const [c] = o.parseIndexOptions([f.masterRow()], "2026-12-02");
  assert.equal(c.strike, 25000);
  assert.equal(c.tick, 0.05);
  assert.equal(c.lotSize, 65);
  assert.equal(c.freezeUnits, 1801);
  for (const patch of [
    { strike: "25000" },
    { exch_seg: "NSE" },
    { instrumenttype: "FUTIDX" },
    { lotsize: "0" },
    { expiry: "32DEC2026" },
    { token: "oops" },
    { freeze_qty: "0" },
    { tick_size: "0" },
    { symbol: "NIFTY08DEC2626000CE" },
  ])
    assert.equal(
      o.parseIndexOptions([{ ...f.masterRow(), ...patch }], "2026-12-02")
        .length,
      0,
    );
  assert.throws(
    () =>
      o.parseIndexOptions(
        [f.masterRow(), { ...f.masterRow(), token: "54321" }],
        "2026-12-02",
      ),
    /Conflicting/,
  );
  assert.throws(
    () =>
      o.parseIndexOptions(
        [f.masterRow(), { ...f.masterRow("PE"), token: "12345" }],
        "2026-12-02",
      ),
    /Conflicting/,
  );
});
test("nearest contracts use real expiry/strike lists and exclude expiry day", () => {
  const a = [
    f.contract(),
    f.contract("PE"),
    { ...f.contract(), symbol: "expired", expiry: "2026-12-02" },
  ];
  assert.equal(
    o.nearbyOptions(a, "NIFTY", 25010, "2026-12-02").contracts.length,
    2,
  );
  assert.throws(
    () => o.nearbyOptions(a, "BANKNIFTY", 55000, "2026-12-02"),
    /available/,
  );
  assert.throws(
    () => o.nearbyOptions(a, "NIFTY", NaN, "2026-12-02"),
    /guessed/,
  );
  assert.throws(
    () => o.nearbyOptions(a, "NIFTY", 25000, "2026-12-02", "2026-12-02"),
    /available/,
  );
});
test("CE and PE bias require independently aligned completed index timeframes", () => {
  assert.equal(o.optionIndexBias(f.bars(), f.now).side, "CE");
  assert.equal(o.optionIndexBias(f.bars(true), f.now).side, "PE");
  assert.equal(o.optionIndexBias(f.bars().slice(-20), f.now).side, "WAIT");
  assert.equal(
    o.optionIndexBias(f.bars(), new Date(f.now.getTime() + 360000)).side,
    "WAIT",
  );
  const flat = f
    .bars()
    .map((b) => ({ ...b, open: 100, close: 100, high: 101, low: 99 }));
  assert.equal(o.optionIndexBias(flat, f.now).side, "WAIT");
});
test("exact option identity and sorted best depth; missing and stale feeds fail closed", () => {
  const c = f.contract(),
    row = {
      exchange: "NFO",
      symbolToken: c.token,
      tradingSymbol: c.symbol,
      ltp: 100,
      depth: {
        buy: [
          { price: 99, quantity: 100 },
          { price: 99.95, quantity: 500 },
        ],
        sell: [
          { price: 101, quantity: 100 },
          { price: 100, quantity: 500 },
        ],
      },
      exchFeedTime: f.now.toISOString(),
      exchTradeTime: f.now.toISOString(),
    };
  const q = o.readOptionQuote(
    { data: { fetched: [row] } },
    c,
    f.now.toISOString(),
  );
  assert.equal(q.bid, 99.95);
  assert.equal(q.ask, 100);
  assert.equal(o.optionQuoteIssue(q, f.now), null);
  assert.ok(
    o.readOptionQuote(
      { data: { fetched: [{ ...row, tradingSymbol: "WRONG" }] } },
      c,
      f.now.toISOString(),
    ).error,
  );
  assert.ok(o.optionQuoteIssue({ ...q, tradeTime: undefined }, f.now));
  assert.ok(o.optionQuoteIssue(q, new Date(f.now.getTime() + 31000)));
  assert.ok(o.optionQuoteIssue({ ...q, bid: 101 }, f.now));
  assert.ok(o.optionQuoteIssue({ ...q, bid: 90 }, f.now));
});
test("option charges use premium turnover and April 2026 STT, with no delivery DP", () => {
  const c = o.optionFees(100, 130, 65, 65);
  assert.equal(c.stt, 12.675);
  assert.equal(c.stamp, 0.195);
  assert.ok(Math.abs(c.exchange - 5.31172005) < 1e-8);
  assert.equal(c.sebi, 0.01495);
  assert.ok(Math.abs(c.ipft - 0.00001495) < 1e-12);
  assert.ok(
    Math.abs(c.gst - (65 + c.exchange + c.ipft + c.sebi) * 0.18) < 1e-8,
  );
  const math = o.optionMath(f.contract(), f.inputs);
  assert.equal(math.units, 65);
  assert.equal(math.priceLoss, 650);
  assert.ok(math.totalLoss > 650);
  assert.ok(math.netTarget < 1950);
});
test("both purchases need stop below premium entry; no fractional lots or unticked prices", () => {
  for (const kind of ["CE", "PE"])
    assert.ok(o.assessOption(f.snapshot(kind), f.inputs, f.now).ok);
  for (const patch of [
    { lots: 0.5 },
    { lots: 0 },
    { lots: 101 },
    { entry: NaN },
    { stop: 110 },
    { target: 90 },
    { brokerage: -1 },
    { entry: 100.01 },
  ])
    assert.throws(() => o.optionMath(f.contract(), { ...f.inputs, ...patch }));
});
test("paper save eligibility includes expiry, window, depth, stale bias, chase and after-cost loss", () => {
  assert.ok(o.assessOption(f.snapshot(), f.inputs, f.now).ok);
  const cases = [
    (s) => {
      s.bias.side = "PE";
    },
    (s) => {
      s.selected.quote.askQty = 1;
    },
    (s) => {
      s.selected.quote.bidQty = 1;
    },
    (s) => {
      s.selected.quote.ask = 105;
    },
    (s) => {
      s.selected.contract.expiry = "2026-12-02";
    },
    (s) => {
      s.selected.contract.asOf = "2026-12-01";
    },
    (s) => {
      s.selected.candles = [];
    },
    (s) => {
      s.checkedAt = "bad";
    },
    (s) => {
      s.bias.asOf = "bad";
    },
  ];
  for (const mutate of cases) {
    const s = f.snapshot();
    mutate(s);
    assert.equal(o.assessOption(s, f.inputs, f.now).ok, false);
  }
  assert.equal(
    o.assessOption(f.snapshot(), { ...f.inputs, target: 100.05 }, f.now).ok,
    false,
  );
  assert.equal(
    o.assessOption(f.snapshot(), { ...f.inputs, lots: 28 }, f.now).ok,
    false,
  );
  for (const date of [
    "2026-12-02T09:44:59+05:30",
    "2026-12-02T14:45:00+05:30",
    "2026-12-25T13:00:00+05:30",
    "2027-01-04T13:00:00+05:30",
  ])
    assert.equal(o.optionsWindow(new Date(date)), false);
  assert.equal(
    o.assessOption(f.snapshot(), f.inputs, new Date(f.now.getTime() + 31000))
      .ok,
    false,
  );
});
test("API rejects arbitrary exchanges, symbols and tokens before any provider call", async () => {
  const { NextRequest } = require("next/server"),
    route = require("../app/api/market/options/route.ts");
  for (const input of [
    { underlying: "SBIN" },
    { underlying: "NIFTY", token: "12345" },
    { underlying: "NIFTY", symbol: "arbitrary" },
    { underlying: "NIFTY", expiry: "soon" },
  ]) {
    const r = await route.POST(
      new NextRequest("http://localhost/api/market/options", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    );
    assert.equal(r.status, 400);
  }
});

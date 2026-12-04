require("./load-ts.cjs");
const test = require("node:test"),
  assert = require("node:assert/strict"),
  f = require("./options-fixtures.cjs"),
  angel = require("../lib/angel.ts"),
  nse = require("../lib/nseContractFile.ts"),
  opt = require("../lib/indexOptions.ts");
const RealDate = Date;
let clock = +f.now;
const init = (t, change = {}) => {
  const original = {
    fetch: global.fetch,
    market: angel.getAngelMarketData,
    candles: angel.getAngelCandleData,
    verify: nse.verifyNseContracts,
  };
  global.Date = class extends RealDate {
    constructor(...a) {
      super(...(a.length ? a : [clock]));
    }
    static now() {
      return clock;
    }
  };
  const calls = [];
  nse.verifyNseContracts = async contracts => contracts.map(f.verified);
  global.fetch = async () => {
    calls.push("master");
    const raw = ["CE", "PE"].flatMap((k) => [
      f.masterRow(k),
      {
        ...f.masterRow(k),
        name: "BANKNIFTY",
        symbol: "BANKNIFTY08DEC2655000" + k,
        strike: "5500000",
        token: k === "CE" ? "22345" : "22346",
        lotsize: "30",
        freeze_qty: "601",
      },
    ]);
    if (change.master) change.master(raw);
    return Response.json(raw, { headers: { etag: "test-version" } });
  };
  angel.getAngelMarketData = async (tokens) => {
    const fetched = [];
    if (tokens.NSE) {
      if (!tokens.NFO) calls.push("spot");
      let row = {
        exchange: "NSE",
        symbolToken: "99926000",
        tradingSymbol: "Nifty 50",
        ltp: 25000,
        exchFeedTime: new Date(clock).toISOString(),
      };
      if (change.spot) change.spot(row);
      fetched.push(row);
      if (!tokens.NFO) return { data: { fetched } };
    }
    calls.push("option-quotes");
    let rows = tokens.NFO.map((token) => ({
      exchange: "NFO",
      symbolToken: token,
      tradingSymbol:
        token === "12345" ? "NIFTY08DEC2625000CE" : "NIFTY08DEC2625000PE",
      ltp: 99.95,
      exchFeedTime: new Date(clock).toISOString(),
      exchTradeTime: new Date(clock).toISOString(),
      depth: {
        buy: [{ price: 99.95, quantity: 1000 }],
        sell: [{ price: 100, quantity: 1000 }],
      },
    }));
    if (change.quotes) change.quotes(rows);
    return { data: { fetched: [...fetched, ...rows] } };
  };
  angel.getAngelCandleData = async (request) => {
    calls.push(
      request.exchange === "NSE" ? "index-candles" : "selected-candles",
    );
    assert.equal(request.interval, "FIVE_MINUTE");
    let bars = request.exchange === "NSE" ? f.bars() : f.premiumBars();
    if (change.candles) change.candles(bars, request);
    return {
      data: bars.map((b) => [b.time, b.open, b.high, b.low, b.close, b.volume]),
    };
  };
  t.after(() => {
    global.fetch = original.fetch;
    angel.getAngelMarketData = original.market;
    angel.getAngelCandleData = original.candles;
    nse.verifyNseContracts = original.verify;
    global.Date = RealDate;
  });
  delete require.cache[require.resolve("../lib/indexOptionFeed.ts")];
  delete require.cache[require.resolve("../lib/researchCandles.ts")];
  return { feed: require("../lib/indexOptionFeed.ts"), calls };
};
test("complete mocked flow fetches history before final independently timed spot and CE quotes", async (t) => {
  clock = +f.now;
  const { feed, calls } = init(t);
  const s = await feed.readIndexOptions(
    "NIFTY",
    undefined,
    f.contract().symbol,
    new AbortController().signal,
  );
  assert.deepEqual(calls, [
    "master",
    "spot",
    "index-candles",
    "selected-candles",
    "option-quotes",
  ]);
  assert.equal(opt.assessOption(s, f.inputs, new Date()).ok, true);
  assert.match(s.selected.contract.master.contentHash, /^[a-f0-9]{64}$/);
  assert.equal(s.selected.contract.master.exchangeVerified, true);
  assert.equal(s.spotQuote.tradeTime, undefined);
  assert.equal(s.spotQuote.tradingSymbol, "Nifty 50");
});
test("complete flow rejects wrong underlying identity before using candles or premiums", async (t) => {
  clock = +f.now;
  const { feed, calls } = init(t, {
    spot: (r) => (r.tradingSymbol = "BANKNIFTY"),
  });
  await assert.rejects(
    () =>
      feed.readIndexOptions(
        "NIFTY",
        undefined,
        undefined,
        new AbortController().signal,
      ),
    /mismatch/,
  );
  assert.deepEqual(calls, ["master", "spot"]);
});
test("full flow retains stale underlying provenance and valid independent option timestamps but stays WAIT", async (t) => {
  clock = +f.now;
  const { feed } = init(t, {
    spot: (r) => (r.exchFeedTime = new Date(clock - 31000).toISOString()),
  });
  const s = await feed.readIndexOptions(
    "NIFTY",
    undefined,
    f.contract().symbol,
    new AbortController().signal,
  );
  assert.equal(s.bias.side, "WAIT");
  assert.match(opt.optionDataProblem(s, new Date()), /Underlying.*stale/);
  assert.equal(opt.optionQuoteIssue(s.selected.quote, new Date()), null);
});
test("malformed selected candle or master is never silently cleaned into eligibility", async (t) => {
  clock = +f.now;
  const { feed } = init(t, {
    candles: (bars, r) => {
      if (r.exchange === "NFO") bars[5].high = -1;
    },
  });
  await assert.rejects(
    () =>
      feed.readIndexOptions(
        "NIFTY",
        undefined,
        f.contract().symbol,
        new AbortController().signal,
      ),
    /Invalid completed/,
  );
});
test("day rollover and failed master refresh cannot reuse yesterday’s contracts", async (t) => {
  clock = +f.now;
  const { feed } = init(t);
  await feed.getIndexOptions();
  clock += 86400000;
  global.fetch = async () => new Response("", { status: 503 });
  await assert.rejects(() => feed.getIndexOptions(), /refresh failed/);
});

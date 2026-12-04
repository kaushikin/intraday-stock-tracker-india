const a = require("./afternoon-fixtures.cjs");
const now = new Date("2026-12-02T13:00:05+05:30");
const dates = {
  "2026-11-13": "2026-11-25",
  "2026-11-16": "2026-11-26",
  "2026-11-17": "2026-11-27",
  "2026-11-18": "2026-11-30",
  "2026-11-19": "2026-12-01",
  "2026-11-20": "2026-12-02",
};
const times = a
  .bars()
  .map((b) => b.time.replace(b.time.slice(0, 10), dates[b.time.slice(0, 10)]));
const bars = (down = false) =>
  times.map((time, i) => {
    const p = down ? 26000 - i : 25000 + i;
    return {
      time,
      open: p,
      high: p + 2,
      low: p - 2,
      close: p + (down ? -1 : 1),
      volume: 1000,
    };
  });
const premiumBars = () =>
  times.slice(-40).map((time, i) => ({
    time,
    open: 97 + i * 0.05,
    high: 100,
    low: 96,
    close: 98 + i * 0.05,
    volume: 100,
  }));
const verified = c => ({...c,master:{...c.master,exchangeVerified:true,exchange:{
  source:'https://nsearchives.nseindia.in/content/fo/NSE_FO_contract_02122026.csv.gz',
  reportDate:'2026-12-02',fetchedAt:now.toISOString(),contentHash:'b'.repeat(64),
  matchKey:require('../lib/nseContractEvidence.ts').contractMatchKey(c),
},verification:'Synthetic NSE match fixture, not live evidence.'}});
const contract = (kind = "CE", underlying = "NIFTY") => verified({
  underlying,
  kind,
  symbol:
    underlying + "08DEC26" + (underlying === "NIFTY" ? 25000 : 55000) + kind,
  token: kind === "CE" ? "12345" : "12346",
  expiry: "2026-12-08",
  strike: underlying === "NIFTY" ? 25000 : 55000,
  lotSize: underlying === "NIFTY" ? 65 : 30,
  tick: 0.05,
  freezeUnits: underlying === "NIFTY" ? 1801 : 601,
  asOf: "2026-12-02",
  master: require("./data-provenance-fixture.cjs").master(now.toISOString()),
});
const quote = () => ({
  price: 99.95,
  bid: 99.95,
  ask: 100,
  bidQty: 1000,
  askQty: 1000,
  volume: 12345,
  oi: 54321,
  feedTime: now.toISOString(),
  tradeTime: now.toISOString(),
  receivedAt: now.toISOString(),
});
const snapshot = (kind = "CE", underlying = "NIFTY") => {
  const c = contract(kind, underlying),
    q = quote();
  return {
    underlying,
    checkedAt: now.toISOString(),
    spot: c.strike,
    indexCandles: bars(kind === "PE"),
    spotQuote: {
      ...require("../lib/quoteIdentity.ts").INDEX_IDENTITIES[underlying],
      price: c.strike,
      feedTime: now.toISOString(),
      receivedAt: now.toISOString(),
    },
    bias: { side: kind, asOf: times.at(-1), reason: "Synthetic aligned trend" },
    expiries: [c.expiry],
    expiry: c.expiry,
    rows: [{ contract: c, quote: q }],
    selected: { contract: c, quote: q, candles: premiumBars() },
  };
};
const inputs = {
  lots: 1,
  entry: 100,
  stop: 90,
  target: 130,
  brokerage: 65,
  reserve: 0,
};
const masterRow = (kind = "CE") => ({
  exch_seg: "NFO",
  instrumenttype: "OPTIDX",
  name: "NIFTY",
  symbol: "NIFTY08DEC2625000" + kind,
  token: kind === "CE" ? "12345" : "12346",
  expiry: "08DEC2026",
  strike: "2500000",
  tick_size: "5",
  lotsize: "65",
  freeze_qty: "1801",
});
module.exports = {
  verified,
  now,
  bars,
  premiumBars,
  contract,
  quote,
  snapshot,
  inputs,
  masterRow,
};

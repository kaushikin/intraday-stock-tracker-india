require("./load-ts.cjs");
const test = require("node:test"),
  assert = require("node:assert/strict"),
  { JSDOM } = require("jsdom");
const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "https://scanner.example.test",
});
for (const key of [
  "window",
  "self",
  "document",
  "navigator",
  "localStorage",
  "HTMLElement",
  "Event",
])
  Object.defineProperty(global, key, {
    value: dom.window[key],
    configurable: true,
    writable: true,
  });
global.IS_REACT_ACT_ENVIRONMENT = true;
let hidden = false;
Object.defineProperty(document, "hidden", {
  get: () => hidden,
  configurable: true,
});
const OriginalDate = Date,
  f = require("./scanner-fixtures.cjs");
let currentTime = f.now.getTime();
global.Date = class extends OriginalDate {
  constructor(...args) {
    super(...(args.length ? args : [currentTime]));
  }
  static now() {
    return currentTime;
  }
};
const React = require("react"),
  { act } = React,
  { createRoot } = require("react-dom/client"),
  { Simulate } = require("react-dom/test-utils");
const feeds = require("../lib/scannerFeed.ts"),
  universeModule = require("../lib/nifty50.ts");
const members = universeModule.parseNifty50CSV(f.csv);
const universe = {
  members,
  source: universeModule.NIFTY50_SOURCE,
  asOf: "2026-11-20",
  checkedAt: f.now.toISOString(),
};
const Page = require("../app/market/page.tsx").default;
const sample = () => ({
  quotes: { SBIN: f.quote },
  candles: { SBIN: f.setupBars(), NIFTY: f.setupBars() },
  errors: {},
  completedAt: new Date().toISOString(),
});
const button = (node, text) =>
  [...node.querySelectorAll("button")].find((b) => b.textContent === text);
async function mount(t, page = Page) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  const originalLoad = feeds.loadScannerUniverse,
    originalData = feeds.fetchScannerData;
  feeds.loadScannerUniverse = async () => universe;
  feeds.fetchScannerData = async () => sample();
  t.after(async () => {
    await act(async () => root.unmount());
    el.remove();
    feeds.loadScannerUniverse = originalLoad;
    feeds.fetchScannerData = originalData;
    localStorage.clear();
    hidden = false;
    currentTime = f.now.getTime();
  });
  await act(async () => root.render(React.createElement(page)));
  return el;
}
async function change(el, label, value) {
  const input = [...el.querySelectorAll("label")]
    .find((l) => l.textContent === label)
    ?.querySelector("input");
  assert.ok(input, label);
  await act(async () => Simulate.change(input, { target: { value } }));
}

const click = async (el, text) => {
  const b = button(el, text);
  assert.ok(b, text);
  await act(async () => b.click());
};
const search = async (el, value) =>
  act(async () =>
    Simulate.change(el.querySelector('#scanner-results input[type="search"]'), {
      target: { value },
    }),
  );
const storage = () =>
  JSON.stringify(
    Object.fromEntries(
      Object.entries({ ...localStorage }).filter(
        ([k]) => !k.startsWith("stock_radar_"),
      ),
    ),
  );
test("one scan separates a real Buy pattern from data issues; details open without scrolling through 50 cards and journals are untouched", async (t) => {
  localStorage.setItem(
    "paper_trading_book_v1",
    JSON.stringify({
      version: 1,
      positions: [],
      observations: [],

    }),
  );
  localStorage.setItem("watchlist", '["SBIN"]');
  const book = localStorage.getItem("paper_trading_book_v1"),
    el = await mount(t);
  let requested;
  feeds.fetchScannerData = async (symbols) => {
    requested = symbols;
    return sample();
  };
  await click(el, "Scan Nifty 50");
  assert.equal(requested.length, 50);
  assert.match(el.textContent, /Full scan completed · 50\/50 shares checked/);
  assert.match(
    el.querySelector('article[aria-label="SBIN scan result"]').textContent,
    /REVIEW · BUY/,
  );
  assert.equal(el.querySelectorAll("#scanner-results article").length, 1);
  assert.match(el.textContent, /49 need fresh or usable data/);
  assert.ok(el.querySelector('[aria-label="New stock radar candidates"]'));
  await click(el, "View plan SBIN");
  assert.equal(el.querySelector('[aria-label="New stock radar candidates"]'), null, 'candidate popup must not cover the review');
  const plan = el.querySelector('[aria-label="Manual plan for SBIN"]');
  assert.ok(plan.querySelector("svg"));
  assert.ok(el.querySelector("#scanner-results").closest("[hidden]"));
  await change(el, "Your quantity (shares)", "10");
  await change(el, "Round-trip brokerage (₹)", "0");
  assert.equal(
    plan.querySelector('[aria-label="Trade decision"] [role="status"]')
      .textContent,
    "SETUP ELIGIBLE · Paper buy",
  );
  assert.equal(localStorage.getItem("paper_trading_book_v1"), book);
  assert.equal(localStorage.getItem("watchlist"), '["SBIN"]');
  assert.equal(localStorage.getItem("scanner_paper_journal_v1"), null);
});
test("quote expiry removes current radar status and old saved reports never restore it", async (t) => {
  const original = window.setInterval;
  const ticks = [];
  window.setInterval = (fn, ms) => {
    if (ms === 5000) ticks.push(fn);
    return 123;
  };
  t.after(() => (window.setInterval = original));
  const el = await mount(t);
  await click(el, "Scan Nifty 50");
  assert.match(el.textContent, /1 to review/);
  currentTime += 31000;
  await act(async () => ticks.forEach((fn) => fn()));
  assert.match(el.textContent, /WAIT · Refresh quote/);
  assert.equal(el.querySelectorAll("#scanner-results article").length, 1);
  const restored = await mount(t);
  assert.match(restored.textContent, /Saved scan · reference only/);
  assert.match(restored.textContent, /0 to review/);
  assert.equal(button(restored, "Export scan snapshot").disabled, true);
});
test("all shares remain searchable, results paginate and empty search is explicit", async (t) => {
  const el = await mount(t);
  await click(el, "Scan Nifty 50");
  await click(el, "All shares 50");
  assert.equal(el.querySelectorAll("#scanner-results article").length, 8);
  await click(el, "Show 8 more · 42 remaining");
  assert.equal(el.querySelectorAll("#scanner-results article").length, 16);
  await search(el, "State Bank");
  assert.equal(el.querySelectorAll("#scanner-results article").length, 1);
  await search(el, "no-such-share");
  assert.match(el.textContent, /No matching share/);
  await search(el, "");
  assert.equal(el.querySelectorAll("#scanner-results article").length, 8);
});
test("invalid optional reserves show a warning without blocking signal scans", async (t) => {
  const el = await mount(t);
  await change(el, "Execution reserve floor (₹, min 5)", "4.99");
  assert.equal(button(el, "Scan Nifty 50").disabled, false);
  assert.match(el.textContent,/optional sizing example uses defaults/);
  await change(el, "Execution reserve floor (₹, min 5)", "5");
  await change(el, "Tax-rounding reserve (₹, min 1)", "0.99");
  assert.equal(button(el, "Scan Nifty 50").disabled, false);
  assert.match(el.textContent,/optional sizing example uses defaults/);
  await change(el, "Tax-rounding reserve (₹, min 1)", "1");
  assert.equal(button(el, "Scan Nifty 50").disabled, false);
});
test("hiding the app aborts a scan and duplicate starts cannot make extra requests", async (t) => {
  const el = await mount(t);
  let calls = 0;
  feeds.fetchScannerData = async (_s, signal) => {
    calls++;
    return new Promise((_resolve, reject) =>
      signal.addEventListener(
        "abort",
        () => reject(new DOMException("Cancelled", "AbortError")),
        { once: true },
      ),
    );
  };
  await click(el, "Scan Nifty 50");
  assert.equal(calls, 1);
  assert.equal(button(el, "Scanning…").disabled, true);
  await act(async () => {
    hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  assert.match(el.textContent, /cancelled or paused/);
  assert.equal(calls, 1);
  assert.equal(el.querySelectorAll("#scanner-results article").length, 0);
});
test("cross-tab cancellation makes no feed request and preserves all non-alert storage", async (t) => {
  const old = Object.getOwnPropertyDescriptor(navigator, "locks"),
    locks = require("./lock-fixture.cjs").lockFixture();
  Object.defineProperty(navigator, "locks", {
    value: locks,
    configurable: true,
  });
  t.after(() =>
    old
      ? Object.defineProperty(navigator, "locks", old)
      : delete navigator.locks,
  );
  const el = await mount(t),
    before = storage();
  let finish,
    requests = 0;
  const held = locks.request(
    require("../lib/candleFeedLock.ts").CANDLE_FEED_LOCK,
    () => new Promise((r) => (finish = r)),
  );
  await act(async () => new Promise((r) => setImmediate(r)));
  feeds.fetchScannerData = async () => {
    requests++;
    return sample();
  };
  await click(el, "Scan Nifty 50");
  assert.match(el.textContent, /Waiting for another tracker tab/);
  await click(el, "Cancel scan");
  await act(async () => {
    finish();
    await held;
  });
  assert.equal(requests, 0);
  assert.equal(storage(), before);
});
test("failed recheck invalidates both stock and index and recovers only on a fresh retry", async (t) => {
  const el = await mount(t);
  await click(el, "Scan Nifty 50");
  await click(el, "View plan SBIN");
  const before = storage();
  feeds.loadScannerUniverse = async () => {
    throw new Error("Provider unavailable");
  };
  await click(el, "Refresh plan data");
  assert.match(el.textContent, /SBIN recheck failed/);
  assert.match(el.textContent, /0 to review/);
  assert.equal(el.querySelector('[aria-label="Manual plan for SBIN"]'), null);
  assert.match(el.textContent, /Recheck the share to load usable chart data/);
  feeds.loadScannerUniverse = async () => universe;
  await click(el, "Refresh plan data");
  assert.match(el.textContent, /1 to review/);
  assert.doesNotMatch(el.textContent, /SBIN recheck failed/);
  assert.equal(storage(), before);
});
test("off-hours and failed full scans retain references without a qualified radar alert", async (t) => {
  const el = await mount(t);
  await click(el, "Scan Nifty 50");
  feeds.loadScannerUniverse = async () => {
    throw new Error("Membership unavailable");
  };
  await click(el, "Scan Nifty 50");
  assert.match(el.textContent, /0 to review/);
  assert.match(el.textContent, /Membership unavailable/);
  const before = JSON.parse(localStorage.getItem("scanner_last_report_v1"));
  assert.equal(before.rows.length, 50);
  currentTime = Date.parse("2026-11-21T10:00:00+05:30");
  const off = await mount(t);
  feeds.loadScannerUniverse = async () => ({
    ...universe,
    asOf: "2026-11-21",
    checkedAt: new Date().toISOString(),
  });
  await click(off, "Check Nifty 50 feeds");
  assert.match(off.textContent, /0 to review/);
  assert.equal(
    off.querySelector('[aria-label="New stock radar candidates"]'),
    null,
  );
});
test("corrupt cache and full browser storage do not block scanning or modify journals", async (t) => {
  localStorage.setItem("scanner_last_report_v1", "{broken");
  localStorage.setItem("watchlist", '["SBIN"]');
  const el = await mount(t);
  assert.match(el.textContent, /saved scan could not be read/);
  const proto = Object.getPrototypeOf(localStorage),
    original = proto.setItem;
  proto.setItem = function (k, v) {
    if (k === "scanner_last_report_v1")
      throw new DOMException("Full", "QuotaExceededError");
    return original.call(this, k, v);
  };
  t.after(() => (proto.setItem = original));
  await click(el, "Scan Nifty 50");
  assert.match(el.textContent, /could not save/);
  assert.equal(localStorage.getItem("watchlist"), '["SBIN"]');
  assert.match(el.textContent, /1 to review/);
});
test("review list retains five saved shares across reload, rechecks only one and removes without journal writes", async (t) => {
  const el = await mount(t);
  await click(el, "Scan Nifty 50");
  for (const symbol of ["SBIN", "TCS", "INFY", "ITC", "RELIANCE"]) {
    await search(el, symbol);
    await click(el, `Save ${symbol}`);
  }
  const { reviewKey, parseReviewList } = require("../lib/reviewList.ts"),
    key = reviewKey("INTRADAY");
  assert.equal(
    parseReviewList(localStorage.getItem(key), "INTRADAY").items.length,
    5,
  );
  await search(el, "LT");
  await click(el, "Save LT");
  assert.match(el.textContent, /Five shares are saved/);
  const restored = await mount(t);
  await click(restored, "Open SBIN");
  assert.ok(restored.querySelector('[aria-label="Manual plan for SBIN"] svg'));
  assert.match(restored.textContent, /Saved reference/);
  let requested;
  feeds.fetchScannerData = async (symbols) => {
    requested = symbols;
    return sample();
  };
  await click(restored, "Refresh plan data");
  assert.deepEqual(requested, ["SBIN"]);
  await click(restored, "Remove SBIN");
  assert.equal(
    parseReviewList(localStorage.getItem(key), "INTRADAY").items.length,
    4,
  );
  assert.equal(localStorage.getItem(reviewKey("SWING")), null);
  assert.equal(localStorage.getItem("scanner_paper_journal_v1"), null);
});
test("short radar uses its own bearish strategy and exact chart levels; editing quantity cannot write the BUY journal", async (t) => {
  const el = await mount(t),
    mirror = (bs) =>
      bs.map((b) => ({
        ...b,
        open: 400 - b.open,
        high: 400 - b.low,
        low: 400 - b.high,
        close: 400 - b.close,
      }));
  feeds.fetchScannerData = async () => ({
    ...sample(),
    quotes: {
      SBIN: {
        ...f.quote,
        price: 197.79,
        bid: 197.79,
        ask: 197.8,
        bidQuantity: 1000,
      },
    },
    candles: { SBIN: mirror(f.setupBars()), NIFTY: mirror(f.setupBars()) },
  });
  await click(el, "Scan Nifty 50");
  await click(el, "Short 1");
  assert.equal(el.querySelectorAll("#scanner-results article").length, 1);
  assert.match(el.querySelector("article").textContent, /REVIEW · SELL/);
  await click(el, "View plan SBIN");
  await change(el, "Your quantity (shares)", "10");
  await change(el, "Round-trip brokerage (₹)", "0");
  const panel = el.querySelector('[aria-label="Manual plan for SBIN"]');
  assert.equal(
    panel.querySelector('[aria-label="Trade decision"] [role="status"]')
      .textContent,
    "SETUP ELIGIBLE · Paper short",
  );
  assert.match(
    panel.querySelector("svg title").textContent,
    /entry ₹197.79, stop ₹205.01, target ₹176.13/,
  );
  assert.equal(localStorage.getItem("scanner_paper_journal_v1"), null);
});

test("afternoon scan shows cost WAIT, saves only an explicit plan, deduplicates and leaves other modes untouched", async (t) => {
  const af = require("./afternoon-fixtures.cjs");
  currentTime = af.now.getTime();
  const protectedKeys = [
    "paper_trading_book_v1",
    "scanner_paper_journal_v1",
    "swing_paper_journal_v1",
    "my_review_list_intraday_v1",
    "scanner_last_report_v1",
  ];
  const preserved = {
    paper_trading_book_v1: JSON.stringify(require("../lib/paperBook.ts").emptyPaperBook()),
    scanner_paper_journal_v1: JSON.stringify(require("../lib/scannerJournal.ts").emptyScannerBook()),
    swing_paper_journal_v1: JSON.stringify(require("../lib/swingJournal.ts").emptySwingBook()),
  };
  protectedKeys.forEach(k => localStorage.setItem(k, preserved[k] || "preserve"));
  const originalLocks = navigator.locks;
  Object.defineProperty(navigator, "locks", {
    configurable: true,
    value: { request: async (name, ...args) => args.at(-1)({ name }) },
  });
  t.after(() =>
    Object.defineProperty(navigator, "locks", {
      configurable: true,
      value: originalLocks,
    }),
  );
  const Page = require("../app/market/afternoon/page.tsx").default;
  const el = await mount(t, Page);
  feeds.fetchScannerData = async () => ({
    quotes: { SBIN: af.quote },
    candles: { SBIN: af.bars(), NIFTY: af.bars() },
    errors: {},
    completedAt: af.now.toISOString(),
  });
  assert.match(el.textContent, /Afternoon paper test/);
  assert.doesNotMatch(el.textContent, /Optional rule-based paper journal/);
  assert.ok(button(el, "Start auto"));
  await click(el, "Scan Nifty 50");
  assert.match(el.textContent, /REVIEW · BUY/);
  assert.ok(localStorage.getItem("scanner_afternoon_last_report_v1"));
  await click(el, "View plan SBIN");
  await change(el, "Your quantity (shares)", "10");
  assert.match(
    el.querySelector('[aria-label="Manual plan for SBIN"]').textContent,
    /WAIT · costs leave too little reward/,
  );
  assert.equal(button(el, "Save paper plan").disabled, true);
  await change(el, "Your quantity (shares)", "10");
  await change(el, "Round-trip brokerage (₹)", "0");
  assert.equal(button(el, "Save paper plan").disabled, false);
  await click(el, "Save paper plan");
  await click(el, "Save paper plan");
  const log = JSON.parse(localStorage.getItem("afternoon_paper_plans_v1"));
  assert.equal(log.length, 1);
  assert.equal(log[0].status, "PLANNED");
  assert.equal(log[0].plan.mode, "AFTERNOON");
  assert.match(el.textContent, /already in the paper log/);
  await click(el, "Save SBIN");
  assert.equal(
    JSON.parse(localStorage.getItem("my_review_list_afternoon_v1")).items[0]
      .symbol,
    "SBIN",
  );
  for (const key of protectedKeys)
    assert.equal(localStorage.getItem(key), preserved[key] || "preserve", key);
  currentTime += 31000;
  await click(el, "Save paper plan");
  assert.match(el.textContent, /needs a fresh recheck/);
  assert.equal(
    JSON.parse(localStorage.getItem("afternoon_paper_plans_v1")).length,
    1,
  );
});

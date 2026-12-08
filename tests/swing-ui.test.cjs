require("./load-ts.cjs");
const test = require("node:test"),
  assert = require("node:assert/strict"),
  { JSDOM } = require("jsdom");
const dom = new JSDOM("<html><body></body></html>", {
  url: "https://swing.example.test/market/swing",
  pretendToBeVisual: true,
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
const f = require("./swing-fixtures.cjs"),
  OriginalDate = Date;
let clock = f.now.getTime();
global.Date = class extends OriginalDate {
  constructor(...args) {
    super(...(args.length ? args : [clock]));
  }
  static now() {
    return clock;
  }
};
Object.defineProperty(navigator, "locks", {
  configurable: true,
  value: {
    request: async (name, options, callback) => (callback || options)(),
  },
});
HTMLElement.prototype.scrollIntoView = function () {};
const React = require("react"),
  { act } = React,
  { createRoot } = require("react-dom/client"),
  { Simulate } = require("react-dom/test-utils");
const feed = require("../lib/swingFeed.ts"),
  j = require("../lib/swingJournal.ts"),
  s = require("../lib/swingStrategy.ts"),
  p = require("../lib/paperBook.ts"),
  scanner = require("../lib/scannerJournal.ts");
const Page = require("../app/market/swing/page.tsx").default;
function fixture() {
  const plan = s.sizeSwing(f.setup, 200).plan;
  const results = Array.from({ length: 50 }, (_, i) =>
    i
      ? {
          symbol: `TEST${i}`,
          status: "SKIP",
          passed: [],
          reasons: ["Daily share trend does not meet the upward-trend rule."],
        }
      : {
          symbol: "SBIN",
          status: "WATCH",
          passed: ["Fictional daily setup meets test conditions."],
          reasons: ["Watch for the trigger."],
          day: f.setup.day,
          close: f.setup.close,
          setup: f.setup,
          plan,
          reviewPlan: {
            version: 1,
            symbol: "SBIN",
            mode: "SWING",
            asOf: "2026-11-30T03:45:00Z",
            entry: 200,
            stop: 199.7,
            target: 230,
            tick: 0.01,
            basis: "Fictional manual plan.",
          },
        },
  );
  return {
    checkedAt: f.now.toISOString(),
    universe: {
      asOf: "2026-12-01",
      checkedAt: f.now.toISOString(),
      source:
        "https://www.niftyindices.com/IndexConstituent/ind_nifty50list.csv",
      members: results.map((r) => ({
        symbol: r.symbol,
        name:
          r.symbol === "SBIN"
            ? "State Bank of India"
            : `Test company ${r.symbol}`,
      })),
    },
    results,
  };
}
const button = (el, text) =>
  [...el.querySelectorAll("button")].find((x) => x.textContent === text);
async function mount(t) {
  localStorage.clear();
  clock = f.now.getTime();
  const study = JSON.stringify(p.emptyPaperBook()),
    old = JSON.stringify(scanner.emptyScannerBook());
  localStorage.setItem(p.PAPER_BOOK_KEY, study);
  localStorage.setItem(scanner.SCANNER_BOOK_KEY, old);
  const original = {
    scan: feed.fetchSwingScan,
    recheck: feed.recheckSwing,
    quotes: feed.fetchSwingRadarQuotes,
  };
  feed.fetchSwingRadarQuotes = async () => ({ SBIN: f.quote });
  let scans = 0;
  feed.fetchSwingScan = async (signal, progress) => {
    scans++;
    progress(50);
    return fixture();
  };
  feed.recheckSwing = async () => ({
    universe: fixture().universe,
    result: fixture().results[0],
    quote: f.quote,
  });
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => root.render(React.createElement(Page)));
  t.after(async () => {
    await act(async () => root.unmount());
    el.remove();
    feed.fetchSwingScan = original.scan;
    feed.recheckSwing = original.recheck;
    feed.fetchSwingRadarQuotes = original.quotes;
    localStorage.clear();
  });
  return { el, study, old, scans: () => scans, root };
}
async function click(el, text) {
  const b = button(el, text);
  assert.ok(b, text);
  await act(async () => Simulate.click(b));
}
async function change(el, label, value) {
  const field = [...el.querySelectorAll("label")]
    .find((l) => l.textContent === label)
    ?.querySelector("input,textarea");
  assert.ok(field, label);
  await act(async () => Simulate.change(field, { target: { value } }));
}
test("swing radar leads with current patterns, offers searchable remaining shares, and preserves journals", async (t) => {
  const { el, study, old, scans } = await mount(t);
  await click(el, "Scan swing setups");
  assert.equal(scans(), 1);
  assert.match(el.textContent, /Full scan completed · 50\/50 shares checked/);
  assert.equal(el.querySelectorAll("article").length, 1);
  assert.match(el.querySelector("article").textContent, /Buy candidate/);
  await click(el, "All shares 50");
  assert.equal(el.querySelectorAll("article").length, 8);
  await change(el, "Find a share", "TEST12");
  assert.equal(el.querySelectorAll("article").length, 1);
  await change(el, "Find a share", "NORESULT");
  assert.match(el.textContent, /No matching share/);
  assert.equal(localStorage.getItem(j.SWING_BOOK_KEY), null);
  assert.equal(localStorage.getItem(p.PAPER_BOOK_KEY), study);
  assert.equal(localStorage.getItem(scanner.SCANNER_BOOK_KEY), old);
});
test("review requires independent evidence and a fresh quote; explicit entry writes only the swing journal", async (t) => {
  const { el, study, old } = await mount(t);
  await click(el, "Scan swing setups");
  await click(el, "View plan SBIN");
  assert.equal(button(el, "Record swing paper entry").disabled, true);
  await click(el, "Recheck daily data & quote");
  assert.equal(button(el, "Record swing paper entry").disabled, true);
  const plan = s.reviewSwingQuote(f.setup, f.quote, f.now).plan;
  await change(el, "Broker current share price (₹)", "200");
  await change(el, `Broker daily close for ${f.setup.day} (₹)`, "199.8");
  await change(
    el,
    "Broker total delivery charges at stop (₹)",
    String(plan.atStop.total),
  );
  await change(
    el,
    "Broker total delivery charges at target (₹)",
    String(plan.atTarget.total),
  );
  await change(
    el,
    "Sources, fee differences and supervision notes",
    "Fictional broker and official event check for UI test.",
  );
  for (const input of el.querySelectorAll('input[type="checkbox"]'))
    await act(async () =>
      Simulate.change(input, { target: { checked: true } }),
    );
  assert.equal(button(el, "Record swing paper entry").disabled, false);
  await click(el, "Record swing paper entry");
  assert.equal(
    j.parseSwingBook(localStorage.getItem(j.SWING_BOOK_KEY)).positions.length,
    1,
  );
  assert.match(el.textContent, /Day 1 \/ 5/);
  assert.equal(button(el, "Record swing paper entry").disabled, true);
  assert.equal(localStorage.getItem(p.PAPER_BOOK_KEY), study);
  assert.equal(localStorage.getItem(scanner.SCANNER_BOOK_KEY), old);
});
test("failed recheck invalidates the quote and leaves the daily report visible without authorizing entry", async (t) => {
  const { el } = await mount(t);
  await click(el, "Scan swing setups");
  await click(el, "View plan SBIN");
  await click(el, "Recheck daily data & quote");
  feed.recheckSwing = async () => {
    throw new Error("Provider temporarily unavailable");
  };
  await click(el, "Recheck daily data & quote");
  assert.match(el.textContent, /Provider temporarily unavailable/);
  assert.equal(button(el, "Record swing paper entry").disabled, true);
  assert.match(el.textContent, /50 shares checked/);
  assert.match(el.textContent, /0 to review/);
  assert.equal(localStorage.getItem(j.SWING_BOOK_KEY), null);
});

test("manual swing quantities stay visible above the old risk budget and do not create a journal entry", async (t) => {
  const { el, study, old } = await mount(t);
  await click(el, "Scan swing setups");
  await click(el, "View plan SBIN");
  await change(el, "Your quantity (shares)", "1000");
  const planner = el.querySelector('[aria-label="Manual plan for SBIN"]');
  assert.ok(planner);
  assert.match(planner.textContent, /₹300.00/);
  assert.match(planner.textContent, /₹65/);
  assert.equal(localStorage.getItem(j.SWING_BOOK_KEY), null);
  assert.equal(localStorage.getItem(p.PAPER_BOOK_KEY), study);
  assert.equal(localStorage.getItem(scanner.SCANNER_BOOK_KEY), old);
});

test("saved swing share can recheck without a full scan and remains separate from intraday and journals", async (t) => {
  const { el, study, old } = await mount(t),
    r = require("../lib/reviewList.ts");
  const cached = fixture().results[0].reviewPlan,
    candles = [
      {
        time: cached.asOf,
        open: 199,
        high: 201,
        low: 198,
        close: 200,
        volume: 100,
      },
    ];
  localStorage.setItem(
    r.reviewKey("SWING"),
    JSON.stringify(
      r.addReviewItem(r.emptyReviewList("SWING"), {
        symbol: "SBIN",
        name: "State Bank of India",
        savedAt: f.now.toISOString(),
        snapshot: r.reviewSnapshot(cached, candles, f.now.toISOString()),
      }),
    ),
  );
  await act(async () => window.dispatchEvent(new Event("reviewListUpdated")));
  await click(el, "Open SBIN");
  assert.match(el.textContent, /Saved reference/);
  assert.ok(el.querySelector('[aria-label="SBIN daily chart"]'));
  let calls = 0;
  feed.recheckSwing = async (symbol) => {
    calls++;
    assert.equal(symbol, "SBIN");
    return {
      universe: fixture().universe,
      result: { ...fixture().results[0], chart: candles },
      quote: f.quote,
    };
  };
  await click(el, "Recheck SBIN");
  assert.equal(calls, 1);
  assert.match(el.textContent, /daily data and quote refreshed/);
  assert.ok(el.querySelector('[aria-label="Manual plan for SBIN"] svg'));
  const key = r.reviewKey("SWING"),
    saved = localStorage.getItem(key);
  feed.recheckSwing = async () => {
    throw Error("Data unavailable");
  };
  await click(el, "Recheck SBIN");
  assert.equal(localStorage.getItem(key), saved);
  assert.match(el.textContent, /Data unavailable/);
  await click(el, "Remove SBIN");
  assert.equal(
    r.parseReviewList(localStorage.getItem(key), "SWING").items.length,
    0,
  );
  assert.equal(localStorage.getItem(r.reviewKey("INTRADAY")), null);
  assert.equal(localStorage.getItem(p.PAPER_BOOK_KEY), study);
  assert.equal(localStorage.getItem(scanner.SCANNER_BOOK_KEY), old);
  assert.equal(localStorage.getItem(j.SWING_BOOK_KEY), null);
});

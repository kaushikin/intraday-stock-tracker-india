require("./load-ts.cjs");
const test = require("node:test"),
  assert = require("node:assert/strict"),
  { JSDOM } = require("jsdom");
const dom = new JSDOM("<html><body></body></html>", {
  pretendToBeVisual: true, url: "https://outcome.test/outcomes",
});
for (const k of [
  "window",
  "self",
  "document",
  "navigator",
  "localStorage",
  "HTMLElement",
  "Event",
])
  Object.defineProperty(global, k, {
    value: dom.window[k],
    configurable: true,
    writable: true,
  });
global.IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(navigator, "locks", {
  configurable: true,
  value: { request: async (_, fn) => fn() },
});
const React = require("react"),
  { act } = React,
  { createRoot } = require("react-dom/client"),
  { Simulate } = require("react-dom/test-utils");
const Component = require("../components/OutcomeJournal.tsx").default,
  j = require("../lib/outcomeJournal.ts");
// Persistence tests isolate networking; live-feed gate has dedicated integration tests.
const feedModule = require("../lib/liveFeedValidation.ts");
feedModule.loadEntryFeed = async () => ({kind: "cash"});
feedModule.entryFeedProblem = () => null;
const plan = {
  version: 1,
  symbol: "SBIN",
  mode: "INTRADAY",
  side: "BUY",
  asOf: "2026-12-01T04:15:00.000Z",
  entry: 200,
  stop: 198,
  target: 206,
  tick: 0.05,
  basis: "Test pattern",
};
const row = (p = {}) =>
  j.cashRecord({ ...plan, ...p }, 10, 0, 0, "2026-12-01T04:20:00.000Z");
const button = (el, text) =>
  [...el.querySelectorAll("button")].find((x) => x.textContent === text);
const click = async (el, text) => {
  const b = button(el, text);
  assert.ok(b, text);
  await act(async () => Simulate.click(b));
};
const field = async (el, label, value) => {
  const l = [...el.querySelectorAll("label")].find(
    (x) => x.firstChild.textContent === label,
  );
  assert.ok(l, label);
  await act(async () =>
    Simulate.change(l.querySelector("input,select,textarea"), {
      target: { value },
    }),
  );
};
const submit = async (el) =>
  act(async () => Simulate.submit(el.querySelector("form")));
async function mount(t) {
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  await act(async () => root.render(React.createElement(Component)));
  t.after(async () => {
    await act(async () => root.unmount());
    el.remove();
    localStorage.clear();
  });
  return el;
}
test.beforeEach(() => localStorage.clear());
test("simple entry/exit flow requires explicit charges and reports a loss despite a gross gain; reload retains it", async (t) => {
  localStorage.setItem(j.OUTCOME_KEY, j.serialiseOutcomes([row()]));
  localStorage.setItem("paper_trading_book_v1", '{"version":1,"positions":[],"observations":[]}');
  const el = await mount(t);
  assert.match(el.textContent, /No closed outcomes yet/);
  await click(el, "Record paper entry");
  await field(el, "Observed entry ₹", "201");
  await field(el, "Your quantity (shares)", "20");
  await field(el, "Entry time (IST)", "2026-12-01T09:51:00");
  assert.equal(el.querySelector('form').checkValidity(), true, 'browser accepts whole quantity and normal prices');
  await submit(el);
  assert.equal(j.readOutcomeJournal()[0].entry.quantity, 20);
  assert.match(el.textContent, /Open paper entry/);
  await click(el, "Record paper exit");
  await field(el, "Observed exit ₹", "203");
  await field(el, "Exit time (IST)", "2026-12-01T10:01:00");
  await submit(el);
  assert.equal(j.readOutcomeJournal()[0].status, "OPEN");
  assert.match(el.querySelector('[role="alert"]').textContent, /total charges/);
  await field(el, "Total charges ₹", "65");
  assert.equal(el.querySelector('form').checkValidity(), true, 'browser accepts exit and charges');
  assert.match(el.textContent, /Net result after charges: −₹25.00/);
  await submit(el);
  assert.equal(j.readOutcomeJournal()[0].status, "CLOSED");
  assert.match(
    el.querySelector('[aria-label="Outcome totals"]').textContent,
    /−₹25.00/,
  );
  await field(el, "Show", "CLOSED");
  assert.match(el.querySelector("article[aria-label$=outcome]").textContent, /Net result −₹25.00/);
  assert.equal(localStorage.getItem("paper_trading_book_v1"), '{"version":1,"positions":[],"observations":[]}');
  const other = await mount(t);
  await field(other, "Show", "CLOSED");
  assert.match(other.textContent, /−₹25.00/);
});
test("Short and skipped plans remain separate; correction keeps history and updates totals", async (t) => {
  const e = { price: 200, quantity: 10, at: "2026-12-01T04:21:00.000Z" },
    x = {
      price: 194,
      charges: 15,
      at: "2026-12-01T04:30:00.000Z",
      reason: "MANUAL",
      notes: "",
    };
  const short = row({
    symbol: "INFY",
    side: "SELL",
    entry: 200,
    stop: 202,
    target: 194,
  });
  const closed = j.applyOutcome(
    j.applyOutcome(short, { type: "ENTER", entry: e }),
    { type: "CLOSE", exit: x },
  );
  localStorage.setItem(
    j.OUTCOME_KEY,
    j.serialiseOutcomes([closed, row({ mode: "SWING" })]),
  );
  const el = await mount(t);
  await click(el, "Skip plan");
  await field(el, "Reason", "Missed the trigger");
  await submit(el);
  assert.match(el.textContent, /1 skipped/);
  await field(el, "Show", "CLOSED");
  assert.match(el.querySelector("article[aria-label$=outcome]").textContent, /Short/);
  await click(el, "Correct outcome");
  await field(el, "Total charges ₹", "25");
  await submit(el);
  assert.match(el.textContent, /Net result ₹35.00/);
  assert.match(el.textContent, /Correction history · 1/);
  await field(el, "Mode", "SWING");
  assert.match(el.textContent, /No closed outcomes yet/);
  assert.doesNotMatch(el.textContent, /Net result ₹35.00/);
});
test("an open correction form rejects a concurrent change instead of overwriting the newer result", async (t) => {
  const e = { price: 200, quantity: 10, at: "2026-12-01T04:21:00.000Z" },
    x = {
      price: 206,
      charges: 15,
      at: "2026-12-01T04:30:00.000Z",
      reason: "MANUAL",
      notes: "",
    };
  const closed = j.applyOutcome(
    j.applyOutcome(row(), { type: "ENTER", entry: e }),
    { type: "CLOSE", exit: x },
  );
  localStorage.setItem(j.OUTCOME_KEY, j.serialiseOutcomes([closed]));
  const el = await mount(t);
  await field(el, "Show", "CLOSED");
  await click(el, "Correct outcome");
  await act(async () =>
    j.updateOutcome(closed.id, closed.revision, {
      type: "CORRECT",
      entry: e,
      exit: { ...x, charges: 20 },
    }),
  );
  await field(el, "Total charges ₹", "30");
  await submit(el);
  assert.match(
    el.querySelector('[role="alert"]').textContent,
    /changed in another tab/,
  );
  assert.equal(j.readOutcomeJournal()[0].exit.charges, 20);
});
test("corrupt journal exposes recovery, never overwrites it and makes no market requests", async (t) => {
  const fetch = global.fetch;
  let count = 0;
  global.fetch = async () => {
    count++;
    throw Error("unexpected request");
  };
  t.after(() => (global.fetch = fetch));
  localStorage.setItem(j.OUTCOME_KEY, "corrupt");
  const el = await mount(t);
  assert.match(
    el.querySelector('[role="alert"]').textContent,
    /not been overwritten/,
  );
  assert.ok(button(el, "Download original records for recovery"));
  assert.equal(button(el, "Export all outcomes").disabled, true);
  assert.equal(localStorage.getItem(j.OUTCOME_KEY), "corrupt");
  assert.equal(count, 0);
});

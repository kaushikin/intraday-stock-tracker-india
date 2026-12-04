require("./load-ts.cjs");
const test = require("node:test"),
  assert = require("node:assert/strict"),
  { JSDOM } = require("jsdom");
const dom = new JSDOM("<html><body></body></html>", {
  url: "https://options-test.example.test",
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
Object.defineProperty(document, "hidden", {
  value: false,
  writable: true,
  configurable: true,
});
Object.defineProperty(navigator, "locks", {
  value: { request: async (_key, fn) => fn() },
  configurable: true,
});
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require("react"),
  { act } = React,
  { createRoot } = require("react-dom/client"),
  { Simulate } = require("react-dom/test-utils"),
  f = require("./options-fixtures.cjs"),
  log = require("../lib/optionsPaperLog.ts"),
  Component = require("../components/IndexOptionsWorkspace.tsx").default;
const RealDate = Date;
let clock = f.now.getTime(),
  calls = [];
global.Date = class extends RealDate {
  constructor(...a) {
    super(...(a.length ? a : [clock]));
  }
  static now() {
    return clock;
  }
};
const find = (el, text) =>
  [...el.querySelectorAll("button")].find((b) => b.textContent === text);
async function click(el, text) {
  const b = find(el, text);
  assert.ok(b, text);
  assert.ok(!b.disabled, text + " disabled");
  await act(async () => b.click());
}
async function field(el, label, value) {
  const l = [...el.querySelectorAll("label")].find(
    (l) => l.firstChild?.textContent === label,
  );
  assert.ok(l, label);
  await act(async () =>
    Simulate.change(l.querySelector("input"), { target: { value } }),
  );
}
async function mount(t) {
  clock = f.now.getTime();
  calls = [];
  localStorage.clear();
  document.hidden = false;
  global.fetch = async (_url, init) => {
    const input = JSON.parse(init.body);
    calls.push(input);
    const s = f.snapshot(
      input.underlying === "BANKNIFTY" ? "PE" : "CE",
      input.underlying,
    );
    s.checkedAt = new Date().toISOString();
    for (const q of [s.selected.quote, ...s.rows.map((r) => r.quote)])
      q.feedTime = q.tradeTime = q.receivedAt = new Date().toISOString();
    if (!input.symbol) delete s.selected;
    return { ok: true, json: async () => ({ success: true, snapshot: s }) };
  };
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  await act(async () => root.render(React.createElement(Component)));
  t.after(async () => {
    await act(async () => root.unmount());
    el.remove();
    localStorage.clear();
    document.hidden = false;
  });
  return el;
}
test("simple CE review has no mount fetch, saves only explicitly and preserves stock journals", async (t) => {
  const el = await mount(t);
  localStorage.setItem("paper_trading_book_v1", '{"version":1,"positions":[],"observations":[]}');
  assert.equal(calls.length, 0);
  await click(el, "Check CE / PE");
  assert.match(el.textContent, /CE to review/);
  clock += 6000;
  await act(async () => {
    await new Promise((r) => setTimeout(r, 1050));
  });
  await click(el, "Review 25000 CE");
  await field(el, "Stop premium ₹", "99");
  await field(el, "Brokerage total ₹", "0");
  await field(el, "Target premium ₹", "130");
  assert.match(el.textContent, /Paper checks passed/);
  assert.equal(localStorage.getItem(log.OPTIONS_LOG_KEY), null);
  assert.equal(find(el, "Save options paper plan").disabled, true);
  await act(async () =>
    Simulate.change(el.querySelector("input[type=checkbox]"), {
      target: { checked: true },
    }),
  );
  await click(el, "Save options paper plan");
  assert.equal(
    log.parseOptionsLog(localStorage.getItem(log.OPTIONS_LOG_KEY)).length,
    1,
  );
  assert.equal(localStorage.getItem("paper_trading_book_v1"), '{"version":1,"positions":[],"observations":[]}');
  await click(el, "Save options paper plan");
  assert.equal(
    log.parseOptionsLog(localStorage.getItem(log.OPTIONS_LOG_KEY)).length,
    1,
  );
});
test("Bank Nifty PE remains an option purchase; bad net reward blocks saving", async (t) => {
  const el = await mount(t);
  await click(el, "Bank Nifty");
  await click(el, "Check CE / PE");
  clock += 6000;
  await act(async () => {
    await new Promise((r) => setTimeout(r, 1050));
  });
  await click(el, "Review 55000 PE");
  await field(el, "Stop premium ₹", "99");
  await field(el, "Brokerage total ₹", "0");
  await field(el, "Target premium ₹", "100.05");
  assert.match(el.textContent, /After costs, target gain does not exceed/);
  assert.equal(find(el, "Save options paper plan").disabled, true);
  await field(el, "Target premium ₹", "150");
  assert.match(el.textContent, /Paper checks passed/);
  assert.match(el.textContent, /Buy PE/);
  assert.equal(calls.at(-1).underlying, "BANKNIFTY");
});
test("save rechecks time inside storage lock and never overwrites corrupt records", async (t) => {
  const el = await mount(t);
  await click(el, "Check CE / PE");
  clock += 6000;
  await act(async () => {
    await new Promise((r) => setTimeout(r, 1050));
  });
  await click(el, "Review 25000 CE");
  await field(el, "Stop premium ₹", "99");
  await field(el, "Brokerage total ₹", "0");
  await field(el, "Target premium ₹", "130");
  await act(async () =>
    Simulate.change(el.querySelector("input[type=checkbox]"), {
      target: { checked: true },
    }),
  );
  clock += 31000;
  await click(el, "Save options paper plan");
  assert.equal(localStorage.getItem(log.OPTIONS_LOG_KEY), null);
  assert.match(el.textContent, /Refresh and resolve/);
  clock = f.now.getTime();
  localStorage.setItem(log.OPTIONS_LOG_KEY, "corrupt");
  await assert.rejects(
    () => log.saveOptionsPlan(f.snapshot(), f.inputs),
    /not overwritten/,
  );
  assert.equal(localStorage.getItem(log.OPTIONS_LOG_KEY), "corrupt");
});
test("switching index or hiding aborts in-flight work and rejects late replies", async (t) => {
  const el = await mount(t);
  let signal, resolve;
  global.fetch = (_url, init) => {
    signal = init.signal;
    return new Promise((r) => {
      resolve = r;
    });
  };
  await act(async () => find(el, "Check CE / PE").click());
  await click(el, "Bank Nifty");
  assert.equal(signal.aborted, true);
  await act(async () =>
    resolve({
      ok: true,
      json: async () => ({ success: true, snapshot: f.snapshot() }),
    }),
  );
  assert.doesNotMatch(el.textContent, /Review 25000/);
  await act(async () => find(el, "Check CE / PE").click());
  await act(async () => {
    document.hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  assert.equal(signal.aborted, true);
});

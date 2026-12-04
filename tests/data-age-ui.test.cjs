require("./load-ts.cjs");
const test = require("node:test"),
  assert = require("node:assert/strict"),
  { JSDOM } = require("jsdom");
const dom = new JSDOM("<html><body></body></html>", {
  url: "https://integrity.test",
  pretendToBeVisual: true,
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
    configurable: true,
    value: dom.window[k],
  });
Object.defineProperty(document, "hidden", {
  configurable: true,
  value: false,
  writable: true,
});
Object.defineProperty(navigator, "onLine", {
  configurable: true,
  value: true,
  writable: true,
});
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require("react"),
  { act } = React,
  { createRoot } = require("react-dom/client"),
  { Simulate } = require("react-dom/test-utils");
const Component = require("../components/ManualTradePlan.tsx").default,
  f = require("./scanner-fixtures.cjs"),
  { intradayPlanDetails } = require("../lib/planAssessment.ts"),
  j = require("../lib/outcomeJournal.ts"),
  o = require("../lib/optionsPaperLog.ts"),
  of = require("./options-fixtures.cjs");
const OriginalDate = Date;
let clock = +f.now;
global.Date = class extends OriginalDate {
  constructor(...a) {
    super(...(a.length ? a : [clock]));
  }
  static now() {
    return clock;
  }
};
const d = intradayPlanDetails(
  "SBIN",
  f.setupBars(),
  f.setupBars(),
  f.quote,
  f.now,
);
test("visible ages and save eligibility change locally, hide/resume and reconnect require recheck, with zero network requests", async (t) => {
  let fetches = 0;
  global.fetch = () => {
    fetches++;
    throw Error("No requests allowed");
  };
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  t.after(async () => {
    await act(async () => root.unmount());
    el.remove();
    global.Date = OriginalDate;
  });
  const props = () => ({
    plan: d.plan,
    evidence: { ...d.evidence, checkedAt: new Date().toISOString() },
    quote: {
      ...f.quote,
      exchangeTime: new Date().toISOString(),
      lastUpdated: new Date().toISOString(),
    },
    now: new Date(),
    candles: d.candles,
  });
  let p = props();
  await act(async () => root.render(React.createElement(Component, p)));
  const quantity = [...el.querySelectorAll("label")]
    .find((l) => l.textContent.includes("Your quantity"))
    .querySelector("input");
  await act(async () =>
    Simulate.change(quantity, { target: { value: "10" } }),
  );
  const brokerage = [...el.querySelectorAll("label")].find(l => l.textContent.includes("Round-trip brokerage")).querySelector("input");
  await act(async () => Simulate.change(brokerage, { target: { value: "0" } }));
  const save = () =>
    [...el.querySelectorAll("button")].find(
      (b) => b.textContent === "Save paper plan",
    );
  assert.equal(save().disabled, false);
  assert.match(
    el.querySelector('[aria-label="Data status"]').textContent,
    /CURRENT/,
  );
  await act(async () =>
    root.render(
      React.createElement(Component, {
        ...p,
        evidence: {
          ...p.evidence,
          dataProblem:
            "Required indicator history has missing bars across verified sessions.",
        },
      }),
    ),
  );
  assert.equal(save().disabled, true);
  assert.match(
    el.querySelector('[aria-label="Data status"]').textContent,
    /MISSING.*missing bars/s,
  );
  await act(async () => root.render(React.createElement(Component, p)));
  assert.equal(save().disabled, false);
  clock += 30000;
  await act(async () => window.dispatchEvent(new Event("focus")));
  assert.equal(save().disabled, false);
  clock += 1000;
  await act(async () => window.dispatchEvent(new Event("focus")));
  assert.equal(save().disabled, true);
  assert.match(
    el.querySelector('[aria-label="Data status"]').textContent,
    /STALE.*31s ago/s,
  );
  p = props();
  await act(async () => root.render(React.createElement(Component, p)));
  assert.equal(save().disabled, false);
  await act(async () => {
    document.hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  clock++;
  await act(async () => {
    document.hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  assert.equal(save().disabled, true);
  assert.match(el.textContent, /paused reference/i);
  p = props();
  await act(async () => root.render(React.createElement(Component, p)));
  assert.equal(save().disabled, false);
  await act(async () => {
    navigator.onLine = false;
    window.dispatchEvent(new Event("offline"));
  });
  clock++;
  await act(async () => {
    navigator.onLine = true;
    window.dispatchEvent(new Event("online"));
  });
  assert.equal(save().disabled, true);
  assert.equal(fetches, 0);
  assert.equal(localStorage.length, 0);
});
test("cash and options expire while waiting for locks; paused guard rejects even fresh timestamps without storage writes", async () => {
  global.Date = class extends OriginalDate {
    constructor(...a) {
      super(...(a.length ? a : [clock]));
    }
    static now() {
      return clock;
    }
  };
  let callback,
    writes = 0;
  Object.defineProperty(navigator, "locks", {
    configurable: true,
    value: {
      request: async (_k, fn) => {
        callback = fn;
        return new Promise((resolve) =>
          setImmediate(() => {
            try {
              resolve(callback());
            } catch (e) {
              resolve(Promise.reject(e));
            }
          }),
        );
      },
    },
  });
  const oldSet = localStorage.setItem;
  localStorage.clear();
  clock = +f.now;
  const pending = j.saveCashOutcomePlan({
    plan: d.plan,
    quantity: 100,
    brokerage: 65,
    reserve: 0,
    evidence: d.evidence,
    quote: f.quote,
    referenceOnly: false,
    modified: false,
  });
  clock += 31000;
  await assert.rejects(() => pending, /fresh recheck/);
  assert.equal(localStorage.length, 0);
  clock = +of.now;
  const pendingOption = o.saveOptionsPlan(of.snapshot(), of.inputs);
  clock += 31000;
  await assert.rejects(() => pendingOption, /Refresh/);
  assert.equal(localStorage.length, 0);
  clock = +of.now;
  await assert.rejects(
    () => o.saveOptionsPlan(of.snapshot(), of.inputs, () => false),
    /paused/,
  );
  assert.equal(localStorage.length, 0);
  global.Date = OriginalDate;
});

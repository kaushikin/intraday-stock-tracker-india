require("./load-ts.cjs");
const test = require("node:test"),
  assert = require("node:assert/strict"),
  { JSDOM } = require("jsdom");
const dom = new JSDOM("<html><body></body></html>", {
  url: "https://planner.example.test",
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
const React = require("react"),
  { act } = React,
  { createRoot } = require("react-dom/client"),
  { Simulate } = require("react-dom/test-utils");
const Component = require("../components/ManualTradePlan.tsx").default;
const fixture = {
  version: 1,
  symbol: "SBIN",
  mode: "SWING",
  asOf: "2026-11-30T03:45:00Z",
  entry: 200.00000000000003,
  stop: 196,
  target: 208,
  tick: 0.01,
  resistance: 207,
  basis: "Fictional test chart reference.",
};
test("manual plan updates quantity/costs, exposes negative reward and editable levels without journal writes or entry buttons", async (t) => {
  localStorage.setItem("paper_trading_book_v1", "preserve-existing-journal");
  const before = localStorage.getItem("paper_trading_book_v1");
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  t.after(async () => {
    await act(async () => root.unmount());
    el.remove();
    localStorage.clear();
  });
  await act(async () =>
    root.render(
      React.createElement(Component, { plan: fixture, referenceOnly: true }),
    ),
  );
  const field = (label) =>
    [...el.querySelectorAll("label")]
      .find((x) => x.textContent === label)
      .querySelector("input");
  const value = (label) =>
    [...el.querySelectorAll("dt")].find((x) => x.textContent === label)
      .nextElementSibling.textContent;
  assert.equal(field("Round-trip brokerage (₹)").value, "65");
  assert.equal(field("Entry trigger (₹)").value, "200.00");
  assert.doesNotMatch(el.textContent, /now your own scenario/);
  assert.equal(value("Price loss at stop"), "₹4.00");
  assert.match(el.textContent, /does not cover estimated costs/);
  await act(async () =>
    Simulate.change(field("Your quantity (shares)"), {
      target: { value: "100" },
    }),
  );
  assert.equal(value("Price loss at stop"), "₹400.00");
  assert.ok(Number(value("Total planned loss").slice(1)) > 465);
  await act(async () =>
    Simulate.change(field("Target price (₹)"), { target: { value: "220" } }),
  );
  assert.match(el.textContent, /now your own scenario/);
  assert.match(el.textContent, /crosses this level/);
  await act(async () =>
    Simulate.change(field("Your quantity (shares)"), {
      target: { value: "1.5" },
    }),
  );
  assert.match(el.querySelector('[role="alert"]').textContent, /whole shares/);
  assert.equal(localStorage.getItem("paper_trading_book_v1"), before);
  assert.equal(localStorage.length, 1);
  assert.equal(el.querySelectorAll("button").length, 3);
  assert.match(el.textContent,/Check research for/);
  assert.equal([...el.querySelectorAll("button")].find(b => b.textContent === "Save paper plan").disabled, true);
});

test("chart uses supplied candles, updates price levels and stops approving manually edited levels", async (t) => {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  t.after(async () => {
    await act(async () => root.unmount());
    el.remove();
  });
  const candles = [
    {
      time: fixture.asOf,
      open: 199,
      high: 201,
      low: 195,
      close: 200,
      volume: 100,
    },
  ];
  await act(async () =>
    root.render(
      React.createElement(Component, {
        plan: fixture,
        candles,
        referenceOnly: true,
      }),
    ),
  );
  const svg = el.querySelector("svg");
  assert.ok(svg);
  assert.match(
    svg.querySelector("title").textContent,
    /entry ₹200.00, stop ₹196.00, target ₹208.00/,
  );
  assert.equal(svg.querySelectorAll('[role="button"]').length, 1);
  assert.ok(!/NaN|Infinity/.test(svg.outerHTML));
  const target = [...el.querySelectorAll("label")]
    .find((l) => l.textContent === "Target price (₹)")
    .querySelector("input");
  await act(async () => Simulate.change(target, { target: { value: "220" } }));
  assert.match(svg.querySelector("title").textContent, /target ₹220.00/);
  assert.match(el.textContent, /strategy has not validated/);
  assert.equal(el.querySelectorAll("button").length, 3);
  assert.match(el.textContent,/Check research for/);
  assert.equal([...el.querySelectorAll("button")].find(b => b.textContent === "Save paper plan").disabled, true);
});

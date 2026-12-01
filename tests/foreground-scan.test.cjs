require("./load-ts.cjs");
const test = require("node:test"),
  assert = require("node:assert/strict"),
  { JSDOM } = require("jsdom");
const dom = new JSDOM("<html><body></body></html>", {
  url: "https://radar.test",
});
for (const k of [
  "window",
  "document",
  "navigator",
  "localStorage",
  "Event",
  "HTMLElement",
])
  Object.defineProperty(global, k, {
    value: dom.window[k],
    configurable: true,
  });
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require("react"),
  { act } = React,
  { createRoot } = require("react-dom/client");
const { useForegroundScan } = require("../hooks/useForegroundScan.ts");
let now = Date.parse("2026-12-02T10:00:00+05:30"),
  hidden = false,
  online = true,
  tick,
  api;
const OriginalDate = Date;
global.Date = class extends OriginalDate {
  constructor(...args) {
    super(...(args.length ? args : [now]));
  }
  static now() {
    return now;
  }
};
Object.defineProperty(document, "hidden", { get: () => hidden });
Object.defineProperty(navigator, "onLine", { get: () => online });
window.setInterval = (fn) => {
  tick = fn;
  return 1;
};
window.clearInterval = () => {};
function Harness(props) {
  api = useForegroundScan(props);
  return React.createElement("p", null, api.status);
}
test("automatic scans pause hidden/offline/in review, wait after completion, do not overlap and stop without touching journals", async (t) => {
  const el = document.createElement("div"),
    root = createRoot(el);
  document.body.append(el);
  localStorage.setItem("paper_trading_book_v1", "keep");
  let calls = 0,
    release;
  let props = {
    mode: "INTRADAY",
    busy: false,
    reviewing: false,
    failed: false,
    run: async () => {
      calls++;
      await new Promise((r) => (release = r));
    },
  };
  const render = () =>
    act(async () => root.render(React.createElement(Harness, props)));
  t.after(async () => {
    await act(async () => root.unmount());
    el.remove();
    localStorage.clear();
  });
  await render();
  await act(async () => tick());
  assert.equal(calls, 0);
  await act(async () => api.setEnabled(true));
  hidden = true;
  await act(async () => tick());
  assert.equal(calls, 0);
  hidden = false;
  online = false;
  await act(async () => tick());
  assert.equal(calls, 0);
  online = true;
  props = { ...props, reviewing: true };
  await render();
  await act(async () => tick());
  assert.equal(calls, 0);
  props = { ...props, reviewing: false };
  await render();
  let pending;
  await act(async () => {
    pending = tick();
  });
  assert.equal(calls, 1);
  await act(async () => tick());
  assert.equal(calls, 1);
  await act(async () => {
    release();
    await pending;
  });
  now += 299000;
  await act(async () => tick());
  assert.equal(calls, 1);
  now += 2000;
  await act(async () => {
    pending = tick();
  });
  assert.equal(calls, 2);
  await act(async () => {
    release();
    await pending;
    api.setEnabled(false);
  });
  now += 600000;
  await act(async () => tick());
  assert.equal(calls, 2);
  assert.equal(localStorage.getItem("paper_trading_book_v1"), "keep");
  await act(async () => api.setEnabled(true));
  now = Date.parse("2026-12-02T11:15:00+05:30");
  await act(async () => tick());
  assert.equal(calls, 2);
});
test("a second tab respects the completed-scan cooldown; rejected reads back off rather than spinning", async (t) => {
  now = Date.parse("2026-12-02T10:00:00+05:30");
  hidden = false;
  online = true;
  localStorage.setItem("stock_radar_scan_intraday_v1", String(now + 300000));
  const el = document.createElement("div"),
    root = createRoot(el);
  let calls = 0;
  t.after(async () => {
    await act(async () => root.unmount());
    localStorage.clear();
  });
  await act(async () =>
    root.render(
      React.createElement(Harness, {
        mode: "INTRADAY",
        busy: false,
        reviewing: false,
        failed: false,
        run: async () => {
          calls++;
          throw new Error("rate limit");
        },
      }),
    ),
  );
  await act(async () => api.setEnabled(true));
  await act(async () => tick());
  assert.equal(calls, 0);
  now += 300001;
  await act(async () => tick());
  assert.equal(calls, 1);
  now += 599000;
  await act(async () => tick());
  assert.equal(calls, 1);
  now += 1001;
  await act(async () => tick());
  assert.equal(calls, 2);
});

test("afternoon auto uses its own cooldown, waits until 13:00 and stops at 14:45 or when hidden", async (t) => {
  now = Date.parse("2026-12-02T12:59:59+05:30");
  hidden = false;
  online = true;
  localStorage.clear();
  const el = document.createElement("div"),
    root = createRoot(el);
  let calls = 0;
  t.after(async () => {
    await act(async () => root.unmount());
    localStorage.clear();
  });
  await act(async () =>
    root.render(
      React.createElement(Harness, {
        mode: "AFTERNOON",
        busy: false,
        reviewing: false,
        failed: false,
        run: async () => {
          calls++;
        },
      }),
    ),
  );
  await act(async () => api.setEnabled(true));
  await act(async () => tick());
  assert.equal(calls, 0);
  now += 1001;
  await act(async () => tick());
  assert.equal(calls, 1);
  assert.ok(localStorage.getItem("stock_radar_scan_afternoon_v1"));
  assert.equal(localStorage.getItem("stock_radar_scan_intraday_v1"), null);
  now += 300001;
  hidden = true;
  await act(async () => tick());
  assert.equal(calls, 1);
  hidden = false;
  await act(async () => tick());
  assert.equal(calls, 2);
  now = Date.parse("2026-12-02T14:45:00+05:30");
  await act(async () => tick());
  assert.equal(calls, 2);
  assert.equal(api.status, "Waiting for entry hours");
});

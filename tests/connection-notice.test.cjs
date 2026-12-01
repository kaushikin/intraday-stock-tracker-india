require("./load-ts.cjs");
const test = require("node:test"),
  assert = require("node:assert/strict"),
  { JSDOM } = require("jsdom");
const dom = new JSDOM("<html><body></body></html>", {
  url: "https://notice.test/market/options",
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
  });
Object.defineProperty(navigator, "onLine", {
  value: true,
  writable: true,
  configurable: true,
});
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require("react"),
  { act } = React,
  { createRoot } = require("react-dom/client");
const Notice = require("../components/ConnectionNotice.tsx").default;
const Version = require("../components/AppVersion.tsx").default;
async function mount(t) {
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  t.after(async () => {
    await act(async () => root.unmount());
    el.remove();
    navigator.onLine = true;
  });
  await act(async () => root.render(React.createElement(Notice)));
  return el;
}
test("initial offline state and immediate reconnect transitions work with no quote, network calls or journal writes", async (t) => {
  localStorage.setItem("manual_outcome_journal_v1", "existing-journal");
  localStorage.setItem("my_review_list_intraday_v1", "existing-review-list");
  let calls = 0;
  const previous = global.fetch;
  global.fetch = () => {
    calls++;
    throw Error("No network request expected");
  };
  t.after(() => {
    global.fetch = previous;
  });
  navigator.onLine = false;
  const el = await mount(t);
  assert.match(
    el.querySelector("[role=alert]").textContent,
    /offline.*recheck data/s,
  );
  await act(async () => {
    navigator.onLine = true;
    window.dispatchEvent(new Event("online"));
  });
  assert.equal(el.querySelector("[role=alert]"), null);
  await act(async () => {
    navigator.onLine = false;
    window.dispatchEvent(new Event("offline"));
  });
  assert.match(
    el.querySelector("[role=alert]").textContent,
    /Market data cannot refresh/,
  );
  assert.equal(calls, 0);
  assert.equal(
    localStorage.getItem("manual_outcome_journal_v1"),
    "existing-journal",
  );
  assert.equal(
    localStorage.getItem("my_review_list_intraday_v1"),
    "existing-review-list",
  );
  assert.equal(localStorage.length, 2);
});
test("focus and visibility resume catch missed network events without showing a false online guarantee", async (t) => {
  navigator.onLine = true;
  const el = await mount(t);
  assert.equal(el.textContent, "");
  await act(async () => {
    navigator.onLine = false;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  assert.match(el.textContent, /offline/);
  await act(async () => {
    navigator.onLine = true;
    window.dispatchEvent(new Event("focus"));
  });
  assert.equal(el.textContent, "");
});
test("build exposes only version and validated revision, and the visible version identifies that build", async (t) => {
  const prior = process.env.VERCEL_GIT_COMMIT_SHA,
    previousVersion = process.env.NEXT_PUBLIC_APP_VERSION,
    previousRevision = process.env.NEXT_PUBLIC_APP_REVISION;
  t.after(() => {
    for (const [key, value] of [
      ["VERCEL_GIT_COMMIT_SHA", prior],
      ["NEXT_PUBLIC_APP_VERSION", previousVersion],
      ["NEXT_PUBLIC_APP_REVISION", previousRevision],
    ]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.VERCEL_GIT_COMMIT_SHA =
    "0123456789abcdef0123456789abcdef01234567";
  const cfg = (await import("../next.config.mjs?connection-notice")).default;
  assert.deepEqual(Object.keys(cfg.env).sort(), [
    "NEXT_PUBLIC_APP_REVISION",
    "NEXT_PUBLIC_APP_VERSION",
  ]);
  assert.equal(
    cfg.env.NEXT_PUBLIC_APP_VERSION,
    require("../package.json").version,
  );
  assert.equal(
    cfg.env.NEXT_PUBLIC_APP_REVISION,
    process.env.VERCEL_GIT_COMMIT_SHA,
  );
  Object.assign(process.env, cfg.env);
  const { renderToStaticMarkup } = require("react-dom/server");
  const markup = renderToStaticMarkup(React.createElement(Version));
  assert.match(markup, /App version/);
  assert.match(markup, /v0\.1\.1 · 0123456/);
  assert.match(markup, /build 0123456789abcdef0123456789abcdef01234567/);
});

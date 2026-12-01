require("./load-ts.cjs");
const test = require("node:test"),
  assert = require("node:assert/strict");
const r = require("../lib/reviewList.ts");
const now = "2026-12-01T04:30:00Z";
const item = (s) => ({ symbol: s, name: s, savedAt: now });
test("review lists cap at five independently, deduplicate and remove without mutating the original", () => {
  let intraday = r.emptyReviewList("INTRADAY"),
    swing = r.emptyReviewList("SWING");
  for (const s of ["SBIN", "TCS", "INFY", "ITC", "RELIANCE"])
    intraday = r.addReviewItem(intraday, item(s));
  assert.equal(r.addReviewItem(intraday, item("SBIN")).items.length, 5);
  assert.throws(() => r.addReviewItem(intraday, item("LT")), /Five shares/);
  swing = r.addReviewItem(swing, item("LT"));
  assert.equal(swing.items.length, 1);
  const reduced = r.removeReviewItem(intraday, "ITC");
  assert.equal(reduced.items.length, 4);
  assert.equal(intraday.items.length, 5);
  assert.equal(r.addReviewItem(reduced, item("LT")).items.length, 5);
  assert.notEqual(r.reviewKey("SWING"), r.reviewKey("INTRADAY"));
});
test("review storage rejects corrupt, wrong-mode and mismatched snapshots instead of overwriting them", () => {
  assert.throws(() => r.parseReviewList("{bad", "SWING"));
  assert.throws(() =>
    r.parseReviewList(JSON.stringify(r.emptyReviewList("INTRADAY")), "SWING"),
  );
  const plan = {
    version: 1,
    symbol: "SBIN",
    mode: "SWING",
    asOf: "2026-11-30T03:45:00Z",
    entry: 200,
    stop: 190,
    target: 220,
    tick: 0.01,
    basis: "Reference",
  };
  const bars = [
    {
      time: plan.asOf,
      open: 196,
      high: 201,
      low: 194,
      close: 199,
      volume: 100,
    },
  ];
  const snapshot = r.reviewSnapshot(plan, bars, now);
  assert.ok(snapshot);
  const list = r.addReviewItem(r.emptyReviewList("SWING"), {
    ...item("SBIN"),
    snapshot,
  });
  assert.deepEqual(r.parseReviewList(JSON.stringify(list), "SWING"), list);
  assert.throws(() =>
    r.addReviewItem(r.emptyReviewList("SWING"), { ...item("TCS"), snapshot }),
  );
  assert.equal(r.reviewSnapshot(plan, [...bars, ...bars], now), undefined);
  assert.equal(
    r.reviewSnapshot(plan, [{ ...bars[0], high: 1 }], now),
    undefined,
  );
  assert.equal(
    r.reviewSnapshot(plan, [{ ...bars[0], time: "2026-12-02T03:45:00Z" }], now),
    undefined,
  );
});

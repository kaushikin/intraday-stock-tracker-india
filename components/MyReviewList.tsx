"use client";
import type { ReviewItem, ReviewMode } from "@/lib/reviewList";
import { displayTime } from "./DataStatusPanel";
export default function MyReviewList({
  mode,
  items,
  busy,
  error,
  message,
  open,
  recheck,
  remove,
}: {
  mode: ReviewMode;
  items: ReviewItem[];
  busy: boolean;
  error: string;
  message: string;
  open: (symbol: string) => void;
  recheck: (symbol: string) => void;
  remove: (symbol: string) => void;
}) {
  return (
    <section
      className="scanner-card scroll-mt-24"
      id="my-review-list"
      aria-label={`${mode === "SWING" ? "Swing" : mode === "AFTERNOON" ? "Afternoon" : "Intraday"} review list`}
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-xl font-semibold">My review list</h2>
        <span className="shrink-0 text-sm text-teal-200">
          {items.length} / 5 saved
        </span>
      </div>
      <p className="mt-2 text-xs text-slate-400">
        {mode === "SWING"
          ? "Swing"
          : mode === "AFTERNOON"
            ? "Afternoon"
            : "Intraday"}{" "}
        only · saved on this browser. Recheck refreshes one share and Nifty; it
        does not record a trade.
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-amber-200">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="mt-3 text-sm text-teal-200">
          {message}
        </p>
      )}
      {!items.length ? (
        <p className="mt-4 text-sm text-slate-300">
          Tap Save beside a scan result. Keep up to five shares here for your
          next review.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {items.map((item) => (
            <li
              key={item.symbol}
              className="rounded-xl border border-slate-700 p-3"
            >
              <div className="flex flex-wrap justify-between gap-2">
                <strong>{item.symbol}</strong>
                <span className="text-xs text-slate-400">
                  {item.snapshot
                    ? `Last checked ${displayTime(item.snapshot.checkedAt)}`
                    : `Saved ${displayTime(item.savedAt)}`}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                {item.name} · reference only until rechecked
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  className="min-h-11 rounded-lg border border-slate-600 px-3 text-sm"
                  disabled={busy}
                  onClick={() => open(item.symbol)}
                >
                  Open {item.symbol}
                </button>
                <button
                  className="min-h-11 rounded-lg bg-teal-200 px-3 text-sm font-semibold text-slate-950 disabled:opacity-40"
                  disabled={busy}
                  onClick={() => recheck(item.symbol)}
                >
                  Recheck {item.symbol}
                </button>
                <button
                  className="min-h-11 px-3 text-sm text-slate-300 underline"
                  onClick={() => remove(item.symbol)}
                >
                  Remove {item.symbol}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

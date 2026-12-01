"use client";
import { useMemo, useState, type ReactNode } from "react";
import type { ScanReportRow } from "@/lib/scannerReport";
import { displayTime } from "./DataStatusPanel";

const names = {
  SHORTLIST: "Fits budget",
  WATCH: "Rules not met",
  UNAVAILABLE: "Needs fresh data",
  CLOSED: "Outside entry hours",
};
const colors = {
  SHORTLIST: "border-teal-700 bg-teal-950/40 text-teal-200",
  WATCH: "border-slate-600 bg-slate-800 text-slate-200",
  UNAVAILABLE: "border-amber-800 bg-amber-950/30 text-amber-200",
  CLOSED: "border-slate-700 bg-slate-900 text-slate-300",
};
const order = { SHORTLIST: 0, WATCH: 1, UNAVAILABLE: 2, CLOSED: 3 };
type Props = {
  rows: ScanReportRow[];
  saved: boolean;
  busy: boolean;
  completedAt?: string;
  renderDetails?: (symbol: string) => ReactNode;
  openPlan?: (symbol: string) => void;
  saveReview?: (symbol: string) => void;
  savedSymbols?: string[];
  planLabel?: (symbol: string) => string;
  planReason?: (symbol: string) => string;
};
export default function ScannerResults({
  rows,
  saved,
  busy,
  completedAt,
  renderDetails,
  openPlan,
  saveReview,
  savedSymbols = [],
  planLabel,
  planReason,
}: Props) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ScanReportRow["status"] | "ALL">("ALL");
  const [direction, setDirection] = useState("ALL");
  const kind = (symbol: string) =>
    planLabel?.(symbol).startsWith("BUY")
      ? "BUY"
      : planLabel?.(symbol).startsWith("SELL")
        ? "SELL"
        : "WAIT";
  const counts = useMemo(
    () =>
      rows.reduce(
        (total, row) => {
          total[row.status]++;
          return total;
        },
        { SHORTLIST: 0, WATCH: 0, UNAVAILABLE: 0, CLOSED: 0 },
      ),
    [rows],
  );
  const visible = useMemo(
    () =>
      rows
        .filter(
          (row) =>
            (filter === "ALL" || row.status === filter) &&
            (!planLabel ||
              direction === "ALL" ||
              kind(row.symbol) === direction) &&
            `${row.symbol} ${row.name}`
              .toLowerCase()
              .includes(query.trim().toLowerCase()),
        )
        .sort(
          (a, b) =>
            order[a.status] - order[b.status] ||
            a.symbol.localeCompare(b.symbol),
        ),
    [rows, query, filter, direction, planLabel],
  );
  return (
    <section
      id="scanner-results"
      className="scanner-card scroll-mt-4"
      aria-label="Scan results"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">
            {saved ? "Last saved scan" : "Scan results"}
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            {rows.length
              ? `All ${rows.length} results`
              : "Your scanned shares will appear here"}
            {completedAt && ` · fetched ${displayTime(completedAt)}`}
          </p>
        </div>
        {!planLabel && (
          <span className="rounded-lg border border-slate-700 px-3 py-2 text-sm">
            {saved ? "Matched at that scan" : "Shortlist"} · {counts.SHORTLIST}
          </span>
        )}
      </div>
      {saved && (
        <p
          className="mt-3 rounded-lg bg-amber-950/40 p-3 text-sm text-amber-200"
          role="status"
        >
          Reference only — these are saved results, not current signals. Run a
          new scan to verify prices, rules and entry eligibility. Saved on this
          browser only.
        </p>
      )}
      {busy && (
        <p className="mt-3 text-sm text-amber-200" role="status">
          Scan in progress. Previous rows remain visible for reference; no
          candidate is approved.
        </p>
      )}
      {!rows.length ? (
        <p className="mt-4 text-sm text-slate-300">
          {busy
            ? "Building the scan; no candidates are approved while it is incomplete."
            : "Run a scan to evaluate the current official Nifty 50 list."}
        </p>
      ) : (
        <>
          {!planLabel && !counts.SHORTLIST && !saved && !busy && (
            <p className="mt-3 text-sm text-slate-300" role="status">
              {counts.CLOSED === rows.length
                ? "Outside the entry window. This is a feed check only."
                : counts.UNAVAILABLE === rows.length
                  ? "All results need fresh data. Check the reasons below and recheck a share."
                  : "No share currently fits every rule. Every scanned share and its reason is shown below."}
            </p>
          )}
          {planLabel && (
            <div
              className="mt-4 flex flex-wrap gap-2"
              role="group"
              aria-label="Filter trade direction"
            >
              {[
                ["ALL", "All plans"],
                ["BUY", "Buy patterns"],
                ["SELL", "Short patterns"],
                ["WAIT", "Wait / data"],
              ].map(([key, label]) => (
                <button
                  key={key}
                  className={`rounded-lg border px-3 py-2 text-xs ${direction === key ? "border-teal-400 bg-teal-950" : "border-slate-700"}`}
                  aria-pressed={direction === key}
                  onClick={() => {
                    setDirection(key);
                    setFilter("ALL");
                  }}
                >
                  {label} (
                  {key === "ALL"
                    ? rows.length
                    : rows.filter((r) => kind(r.symbol) === key).length}
                  )
                </button>
              ))}
            </div>
          )}
          <details open={!planLabel} className="mt-3">
            <summary className="cursor-pointer text-xs text-slate-400">
              Existing buy-journal filters ·{" "}
              {saved ? "Matched at that scan" : "Shortlist"} ·{" "}
              {counts.SHORTLIST}
            </summary>
            <div
              className="mt-4 flex flex-wrap gap-2"
              role="group"
              aria-label={
                saved ? "Filter saved results" : "Filter scan results"
              }
            >
              {(
                ["ALL", "SHORTLIST", "WATCH", "UNAVAILABLE", "CLOSED"] as const
              ).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={filter === value}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium ${filter === value ? "border-teal-400 bg-teal-950 text-teal-100" : "border-slate-700 text-slate-300"}`}
                  onClick={() => setFilter(value)}
                >
                  {value === "ALL"
                    ? `All (${rows.length})`
                    : `${names[value]} (${counts[value]})`}
                </button>
              ))}
            </div>
          </details>
          <label className="mt-4 block text-xs text-slate-300">
            Find a share
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name or symbol, e.g. SBIN"
              className="mt-1 w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-3 text-sm text-white"
            />
          </label>
          <p className="my-3 text-xs text-slate-400" role="status">
            Showing {visible.length} of {rows.length} shares
            {saved ? " from the saved scan" : ""}.
          </p>
          {!visible.length && (
            <div className="rounded-lg border border-slate-700 p-4 text-sm text-slate-300">
              No shares match this filter or search.
              <button
                type="button"
                onClick={() => {
                  setFilter("ALL");
                  setDirection("ALL");
                  setQuery("");
                }}
                className="ml-2 text-teal-300 underline"
              >
                Show all results
              </button>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {visible.map((row) => (
              <article
                key={row.symbol}
                aria-label={`${row.symbol} scan result`}
                className="min-w-0 rounded-xl border border-slate-700 bg-slate-950/40 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">{row.symbol}</h3>
                  <span
                    className={`rounded-md border px-2 py-1 text-[11px] ${colors[row.status]}`}
                  >
                    {planLabel
                      ? planLabel(row.symbol)
                      : `${saved ? "At scan: " : ""}${names[row.status]}`}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-400">{row.name}</p>
                <p className="mt-3 text-sm">
                  {row.price !== undefined
                    ? `Last fetched price ₹${row.price.toFixed(2)}`
                    : "Price unavailable"}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Exchange {displayTime(row.exchangeTime)}
                </p>
                <p className="mt-3 break-words text-sm leading-relaxed text-slate-300">
                  {(planReason ? planReason(row.symbol) : row.reason) ||
                    "Fits estimated budget. Verify data and charges before reviewing a paper entry."}
                </p>
                {openPlan && (
                  <button
                    className="mt-3 min-h-11 text-sm font-semibold text-teal-200 underline"
                    disabled={busy}
                    onClick={() => openPlan(row.symbol)}
                  >
                    View plan {row.symbol}
                  </button>
                )}
                {renderDetails && (
                  <details className="mt-3 border-t border-slate-800 pt-3">
                    <summary className="cursor-pointer text-sm text-teal-200">
                      Details &amp; recheck {row.symbol}
                    </summary>
                    {planLabel && (
                      <p className="mt-2 text-xs text-slate-400">
                        Existing buy journal: {names[row.status]}. {row.reason}
                      </p>
                    )}
                    {renderDetails(row.symbol)}
                  </details>
                )}
                {saveReview && (
                  <button
                    className="mt-3 min-h-11 rounded-lg border border-slate-600 px-3 text-sm disabled:opacity-50"
                    disabled={busy || savedSymbols.includes(row.symbol)}
                    onClick={() => saveReview(row.symbol)}
                  >
                    {savedSymbols.includes(row.symbol)
                      ? `Saved ${row.symbol}`
                      : `Save ${row.symbol}`}
                  </button>
                )}
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

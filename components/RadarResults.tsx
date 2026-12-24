"use client";
import { marketLabel } from "@/lib/deskSignals";
import { useState } from "react";
import { displayTime } from "./DataStatusPanel";
import { PlanLevels } from "./TradeDecisionCard";
import CashActionNotice from "./CashActionNotice";
export type RadarRow = {
  symbol: string;
  name: string;
  price?: number;
  time?: string;
  direction: "BUY" | "SELL" | "WAIT" | "DATA";
  reason: string;
  needsRecheck?: boolean;
  failedSetup?: boolean;
  levels?: { entry: number; stop: number; target: number };
};
export default function RadarResults({
  rows,
  busy,
  saved,
  completedAt,
  open,
  save,
  savedSymbols,
  swing = false,
}: {
  rows: RadarRow[];
  busy: boolean;
  saved: boolean;
  completedAt?: string;
  open: (symbol: string) => void;
  save?: (symbol: string) => void;
  savedSymbols: string[];
  swing?: boolean;
}) {
  const [filter, setFilter] = useState("RADAR"),
    [query, setQuery] = useState(""),
    [limit, setLimit] = useState(8);
  const safe = rows.map((r) =>
    saved || busy ? { ...r, direction: "DATA" as const } : r,
  );
  const candidates = safe.filter(
    (r) => !r.needsRecheck && (r.direction === "BUY" || r.direction === "SELL"),
  );
  const order = { BUY: 0, SELL: 0, WAIT: 1, DATA: 2 };
  const found = safe
    .filter(
      (r) =>
        (filter === "ALL" ||
          (filter === "RADAR"
            ? r.direction === "BUY" || r.direction === "SELL"
            : !r.needsRecheck && r.direction === filter)) &&
        `${r.symbol} ${r.name}`
          .toLowerCase()
          .includes(query.toLowerCase().trim()),
    )
    .sort(
      (a, b) =>
        Number(b.symbol.toLowerCase() === query.trim().toLowerCase()) -
          Number(a.symbol.toLowerCase() === query.trim().toLowerCase()) ||
        order[a.direction] - order[b.direction] ||
        a.symbol.localeCompare(b.symbol),
    );
  return (
    <section
      id={swing ? "swing-results" : "scanner-results"}
      className="scanner-card scroll-mt-24"
      aria-label="Scan results"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">
            {swing ? "Swing radar" : "Your radar"}
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            {rows.length
              ? `${rows.length} shares checked`
              : "Your scan will appear here"}
            {completedAt ? ` · ${displayTime(completedAt)}` : ""}
          </p>
        </div>
        <span className="rounded-xl bg-teal-950 px-3 py-2 text-sm text-teal-200">
          {candidates.length} to review
        </span>
      </div>
      <p className="mt-3 text-xs text-slate-400">
        {saved
          ? "Saved scan · reference only. Scan again for current patterns."
          : busy
            ? "Scanning · earlier results are references until the scan finishes."
            : "REVIEW = check the setup. WAIT = recheck later. AVOID = setup failed. SELL means a short setup. Balance and sizing are separate."}
      </p>
      <div
        className="mt-4 flex flex-wrap gap-2"
        aria-label="Filter radar"
        role="group"
      >
        {[
          ["RADAR", "On radar", candidates.length],
          ["BUY", "Buy", candidates.filter((r) => r.direction === "BUY").length],
          ...(!swing
            ? [
                [
                  "SELL",
                  "Short",
                  candidates.filter((r) => r.direction === "SELL").length,
                ],
              ]
            : []),
          ["ALL", "All shares", rows.length],
        ].map(([key, label, count]) => (
          <button
            key={key}
            aria-pressed={filter === key}
            className={`min-h-11 rounded-xl border px-3 text-sm ${filter === key ? "border-teal-300 bg-teal-950 text-teal-100" : "border-slate-700 text-slate-300"}`}
            onClick={() => {
              setFilter(String(key));
              setLimit(8);
            }}
          >
            {label} <span className="ml-1 text-xs">{count}</span>
          </button>
        ))}
      </div>
      {!candidates.length && !busy && filter !== "ALL" && (
        <div className="mt-4 rounded-xl bg-slate-950/60 p-4">
          <p className="font-medium">
            {rows.length
              ? "No current pattern to review"
              : "Start with one scan"}
          </p>
          <p className="mt-1 text-sm text-slate-400">
            {rows.length
              ? "Open All shares to see why each is waiting or needs data."
              : "We’ll separate Buy and Short candidates and explain what is still missing."}
          </p>
          <button
            className="mt-2 min-h-11 text-sm text-teal-200 underline"
            onClick={() => {
              setFilter("ALL");
              setLimit(8);
            }}
          >
            Show all shares and reasons
          </button>
        </div>
      )}
      {rows.length > 0 && (
        <label className="mt-4 block text-xs text-slate-400">
          Find a share
          <input
            className="mt-1 w-full rounded-xl border border-slate-600 bg-slate-950 px-3 py-3 text-sm text-white"
            placeholder="Search name or symbol"
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setFilter("ALL");
              setLimit(8);
            }}
          />
        </label>
      )}
      <div className="mt-3 divide-y divide-slate-800">
        {found.slice(0, limit).map((row) => (
          <article
            key={row.symbol}
            aria-label={`${row.symbol} ${swing ? "swing" : "scan"} result`}
            className="py-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold">{row.symbol}</h3>
                <p className="mt-1 text-xs text-slate-400">{row.name}</p>
              </div>
              <span
                className={`max-w-[55%] rounded-lg px-2 py-1 text-xs ${row.needsRecheck ? "bg-amber-950 text-amber-200" : row.direction === "BUY" ? "bg-teal-950 text-teal-200" : row.direction === "SELL" ? "bg-rose-950 text-rose-200" : row.direction === "DATA" ? "bg-amber-950 text-amber-200" : "bg-slate-800 text-slate-300"}`}
              >
                {marketLabel(row.direction, row.needsRecheck, row.failedSetup)}

                {row.needsRecheck && " · Refresh quote"}
              </span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              {saved
                ? "Saved reference. Recheck this share for current data and reasons."
                : row.reason}
            </p>
            {row.levels && (
              <>
                <PlanLevels {...row.levels} />
                <p className="mt-2 text-xs text-slate-400">
                  {saved ||
                  row.direction === "WAIT" ||
                  row.direction === "DATA" ||
                  row.needsRecheck
                    ? "Reference levels only · recheck before use."
                    : "Candidate levels · review the trigger before entry."}{" "}
                  Enter your quantity in the plan to see results after charges.
                </p>
              </>
            )}
            <CashActionNotice symbol={row.symbol} swing={swing} />
            {row.price !== undefined && (
              <p className="mt-2 text-xs text-slate-500">
                Last fetched ₹{row.price.toFixed(2)}
                {row.time ? ` · ${displayTime(row.time)}` : ""}
              </p>
            )}
            <div className="mt-3 flex gap-2">
              <button
                className="min-h-11 flex-1 rounded-xl bg-slate-800 px-3 text-sm font-semibold text-teal-100 disabled:opacity-40"
                disabled={busy}
                onClick={() => open(row.symbol)}
              >
                View plan {row.symbol}
              </button>
              {save && (
                <button
                  disabled={busy || savedSymbols.includes(row.symbol)}
                  className="min-h-11 rounded-xl border border-slate-600 px-3 text-sm disabled:opacity-50"
                  onClick={() => save(row.symbol)}
                >
                  {savedSymbols.includes(row.symbol)
                    ? `Saved ${row.symbol}`
                    : `Save ${row.symbol}`}
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
      {found.length > limit && (
        <button
          className="mt-3 min-h-11 w-full rounded-xl border border-slate-600 text-sm"
          onClick={() => setLimit((n) => n + 8)}
        >
          Show 8 more · {found.length - limit} remaining
        </button>
      )}
      {query && !found.length && (
        <p className="mt-4 text-sm text-slate-300">
          No matching share. Try its exchange symbol.
        </p>
      )}
      {safe.some((r) => r.direction === "DATA") && (
        <p className="mt-3 text-xs text-amber-200">
          {safe.filter((r) => r.direction === "DATA").length} need fresh or
          usable data. Missing data is not a failed trading setup.
        </p>
      )}
    </section>
  );
}

"use client";
import {PositionMonitor} from "@/components/Astra";
import {exitWatch} from "@/lib/astra";
import Link from "@/components/WorkspaceLink";
import { useEffect, useRef, useState } from "react";
import { PaperStrategyStats } from "./PaperRiskDashboard";
import { FeedCheckError } from "@/lib/liveFeedValidation";
import {
  AFTERNOON_LOG_KEY,
  AFTERNOON_LOG_EVENT,
} from "@/lib/afternoonPaperLog";
import { OPTIONS_LOG_KEY } from "@/lib/optionsPaperLog";
import {
  OUTCOME_KEY,
  OUTCOME_EVENT,
  MODE_LABELS,
  readOutcomeJournal,
  serialiseOutcomes,
  parseOutcomeBook,
  outcomeResult,
  outcomeStats,
  updateOutcome,
  restoreOutcomes,
  istInput,
  fromISTInput,
  type OutcomeRecord,
  type OutcomeMode,
  type ObservedExit,
} from "@/lib/outcomeJournal";

const money = (n: number) =>
  (n < 0 ? "−" : "") +
  "₹" +
  Math.abs(n).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const stamp = (s: string) =>
  new Date(s).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }) + " IST";
const input =
  "mt-1 w-full min-w-0 rounded-xl border border-slate-600 bg-slate-950 p-3 text-white";
const button =
  "min-h-11 rounded-xl border border-slate-600 px-4 py-3 text-sm disabled:opacity-40";
const labels = {
  PLANNED: "Planned",
  OPEN: "Open",
  CLOSED: "Closed",
  SKIPPED: "Skipped",
};
function download(name: string, text: string) {
  const u = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}
export function OutcomeJournalLink({ mode }: { mode?: OutcomeMode }) {
  return (
    <Link
      className="mt-3 block rounded-xl border border-slate-600 px-4 py-3 text-sm font-semibold text-teal-200"
      href={"/outcomes" + (mode ? "?mode=" + mode : "")}
    >
      Outcome journal → entry, exit &amp; net result
    </Link>
  );
}
function OutcomeForm({
  record,
  action,
  onDone,
}: {
  record: OutcomeRecord;
  action: "ENTER" | "CLOSE" | "SKIP" | "CORRECT" | "CORRECT_ENTRY";
  onDone: (message?: string) => void;
}) {
  const correction = action === "CORRECT";
  const editingEntry = action === "CORRECT_ENTRY";
  const [revision] = useState(record.revision);
  const [v, setV] = useState({
    entry: correction || editingEntry ? String(record.entry!.price) : "",
    quantity: String(record.entry?.quantity || record.plan.quantity),
    entryAt: istInput(record.entry?.at),
    exit: correction ? String(record.exit!.price) : "",
    exitAt: istInput(record.exit?.at),
    charges: correction ? String(record.exit!.charges) : "",
    reason: record.exit?.reason || "MANUAL",
    notes: record.exit?.notes || "",
    skip: "",
  });
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const job = useRef<AbortController | null>(null);
  const [cooldown, setCooldown] = useState(0), [clock, setClock] = useState(0);
  useEffect(() => {
    const pause = () => { if (document.hidden || navigator.onLine === false) job.current?.abort(); };
    const timer = setInterval(() => setClock(Date.now()), 1000);
    document.addEventListener("visibilitychange", pause); window.addEventListener("offline", pause);
    return () => { job.current?.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", pause); window.removeEventListener("offline", pause); };
  }, []);
  const field = (key: keyof typeof v, label: string, type = "number") => (
    <label className="block min-w-0 text-sm">
      {label}
      <input
        className={input}
        type={type}
        step={
          type === "datetime-local"
            ? 1
            : key === "quantity"
              ? record.option?.lotSize || 1
              : "0.01"
        }
        min={type === "number" ? (key === "charges" ? 0 : key === "quantity" ? record.option?.lotSize || 1 : 0.01) : undefined}
        value={v[key]}
        disabled={busy}
        onChange={(e) => setV({ ...v, [key]: e.target.value })}
      />
    </label>
  );
  const observedEntry = () => {
    if (!v.entry.trim() || !v.quantity.trim())
      throw Error("Enter the observed entry and your quantity.");
    return {
      price: Number(v.entry),
      quantity: Number(v.quantity),
      at: fromISTInput(v.entryAt),
    };
  };
  const observedExit = () => {
    if (!v.exit.trim() || !v.charges.trim())
      throw Error(
        "Enter the observed exit and total charges, including taxes. Use 0 only when verified.",
      );
    return {
      price: Number(v.exit),
      charges: Number(v.charges),
      at: fromISTInput(v.exitAt),
      reason: v.reason as ObservedExit["reason"],
      notes: v.notes.trim(),
    };
  };
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || Date.now() < cooldown) return;
    setBusy(true);
    setError("");
    const controller = new AbortController(); job.current = controller;
    try {
      await updateOutcome(
        record.id,
        revision,
        action === "SKIP"
          ? { type: "SKIP", reason: v.skip }
          : action === "ENTER" || editingEntry
            ? {
                type: editingEntry ? "CORRECT_ENTRY" : "ENTER",
                entry: observedEntry(),
              }
            : action === "CLOSE"
              ? { type: "CLOSE", exit: observedExit() }
              : {
                  type: "CORRECT",
                  entry: observedEntry(),
                  exit: observedExit(),
                },
        controller.signal,
      );
      onDone(
        action === "CLOSE"
          ? "Paper outcome saved. Choose Closed to review it."
          : action === "ENTER"
            ? "Paper entry recorded."
            : action === "SKIP"
              ? "Plan marked skipped."
              : "Correction saved with history.",
      );
    } catch (e) {
      setError((e as Error).message);
      if (action === "ENTER") setCooldown(Date.now() + (e instanceof FeedCheckError ? e.retryAfterMs : 5000));
    } finally {
      setBusy(false);
    }
  }
  let preview: number | undefined;
  if ((action === "CLOSE" || correction) && v.exit.trim() && v.charges.trim()) {
    const entry = correction ? Number(v.entry) : record.entry!.price,
      quantity = correction ? Number(v.quantity) : record.entry!.quantity;
    if (
      Number(v.exit) > 0 &&
      Number(v.charges) >= 0 &&
      entry > 0 &&
      quantity > 0
    )
      preview =
        (record.side === "SELL" ? -1 : 1) *
          (Number(v.exit) - entry) *
          quantity -
        Number(v.charges);
  }
  return (
    <form
      onSubmit={submit}
      className="mt-4 space-y-3 rounded-xl bg-slate-950 p-4"
      aria-label={`${action.toLowerCase()} ${record.symbol}`}
    >
      <p className="font-semibold">
        {action === "ENTER" || editingEntry
          ? "Record observed paper entry"
          : action === "CLOSE"
            ? "Record full paper exit"
            : action === "SKIP"
              ? "Why did you skip?"
              : "Correct the recorded outcome"}
      </p>
      {(action === "ENTER" || correction || editingEntry) && (
        <>
          <div className="grid grid-cols-2 gap-3">
            {field("entry", "Observed entry ₹")}
            {field(
              "quantity",
              record.option
                ? `Your quantity (units, multiples of ${record.option.lotSize})`
                : "Your quantity (shares)",
            )}
          </div>
          {field("entryAt", "Entry time (IST)", "datetime-local")}
          <p className="text-xs text-slate-400">
            Enter the price you observed. This does not place a broker order or
            choose a quantity for you.
          </p>
          {action === "ENTER" && <p className="text-xs text-amber-200">Saving a new entry checks the live feed and remaining account limits again. An old saved plan is not a fresh entry signal. Past records, exits and corrections remain available.</p>}
        </>
      )}
      {(action === "CLOSE" || correction) && (
        <>
          <div className="grid grid-cols-2 gap-3">
            {field("exit", "Observed exit ₹")}
            {field("charges", "Total charges ₹")}
          </div>
          {field("exitAt", "Exit time (IST)", "datetime-local")}
          <label className="block text-sm">
            Exit reason
            <select
              className={input}
              value={v.reason}
              disabled={busy}
              onChange={(e) =>
                setV({ ...v, reason: e.target.value as ObservedExit["reason"] })
              }
            >
              <option value="MANUAL">Manual exit</option>
              <option value="TARGET">Target exit</option>
              <option value="STOP">Stop exit</option>
              <option value="TIME">Time exit</option>
            </select>
          </label>
          <label className="block text-sm">
            Notes (optional)
            <textarea
              className={input}
              maxLength={1000}
              value={v.notes}
              disabled={busy}
              onChange={(e) => setV({ ...v, notes: e.target.value })}
            />
          </label>
          <p className="text-xs text-slate-400">
            Charges = total entry + exit brokerage, taxes and other fees. For
            paper trading, enter the verified cost estimate for these observed
            prices. Your planning reserve is not deducted again. Records here
            are paper observations, not broker-confirmed trades. This closes the
            full quantity; partial exits are not modelled.
          </p>
          {preview !== undefined && Number.isFinite(preview) && (
            <p className="font-semibold">
              Net result after charges: {money(preview)}
            </p>
          )}
        </>
      )}
      {action === "SKIP" && (
        <label className="block text-sm">
          Reason
          <input
            className={input}
            maxLength={500}
            value={v.skip}
            disabled={busy}
            onChange={(e) => setV({ ...v, skip: e.target.value })}
          />
        </label>
      )}
      {(correction || editingEntry) && (
        <p className="text-xs text-slate-400">
          The previous entry and exit remain in correction history.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-amber-200">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          className={button + " bg-teal-800 text-white"}
          disabled={busy || cooldown > clock}
          type="submit"
        >
          {busy
            ? action === "ENTER" ? "Checking live feed and limits…" : "Saving…"
            : cooldown > clock ? "Wait before retrying"
            : action === "ENTER"
              ? "Save paper entry"
              : action === "CLOSE"
                ? "Save paper outcome"
                : action === "SKIP"
                  ? "Save skipped plan"
                  : "Save correction"}
        </button>
        <button
          className={button}
          disabled={busy}
          type="button"
          onClick={() => onDone()}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
export default function OutcomeJournal({view="classic"}:{view?:"classic"|"paper"|"history"}={}) {
  const [rows, setRows] = useState<OutcomeRecord[]>([]),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [mode, setMode] = useState<OutcomeMode | "ALL">("ALL"),
    [status, setStatus] = useState(view==="history"?"CLOSED":"ACTIVE"),
    [limit, setLimit] = useState(10);
  const [edit, setEdit] = useState<{
    id: string;
    action: "ENTER" | "CLOSE" | "SKIP" | "CORRECT" | "CORRECT_ENTRY";
  } | null>(null);
  const [backup, setBackup] = useState<{ raw: string; count: number } | null>(
      null,
    ),
    [restoring, setRestoring] = useState(false);
  function refresh() {
    try {
      setRows(readOutcomeJournal());
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    const m = new URLSearchParams(window.location.search).get("mode");
    if (m && Object.hasOwn(MODE_LABELS, m)) {setMode(m as OutcomeMode);setStatus("ACTIVE");}
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener(OUTCOME_EVENT, refresh);
    window.addEventListener(AFTERNOON_LOG_EVENT, refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener(OUTCOME_EVENT, refresh);
      window.removeEventListener(AFTERNOON_LOG_EVENT, refresh);
    };
  }, []);
  const selected = rows.filter((r) => mode === "ALL" || r.mode === mode),
    stats = outcomeStats(selected);
  const shown = selected.filter(
    (r) =>
      status === "ALL" ||
      (status === "ACTIVE"
        ? ["PLANNED", "OPEN"].includes(r.status)
        : r.status === status),
  );
  function exportAll() {
    try {
      const raw = serialiseOutcomes(readOutcomeJournal());
      parseOutcomeBook(raw);
      download("paper-outcomes.json", raw);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function inspect(file?: File) {
    setBackup(null);
    setMessage("");
    if (!file) return;
    try {
      if (file.size > 5e6) throw Error("Backup is too large.");
      const raw = await file.text();
      const { parseOutcomeBook } = await import("@/lib/outcomeJournal");
      const r = parseOutcomeBook(raw);
      if (!r.length) throw Error("Backup is empty.");
      setBackup({ raw, count: r.length });
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div className="space-y-5 pb-16">
      <div>
        <Link href="/market" className="text-sm text-teal-200">
          ← Back to scan
        </Link>
        <h1 className="mt-3 text-2xl font-semibold">{view==="paper"?"Plans and open trades":view==="history"?"Trade history":"Paper outcome journal"}</h1>
        <p className="mt-2 text-sm text-slate-300">
          Save a plan → record entry → record exit and charges.
        </p>
        <p className="mt-2 text-xs text-slate-400">
          Your quantity and loss planning stay yours. Nothing fills or closes
          automatically. Saved in this browser; export a backup before changing
          devices.
        </p>
      </div>
      {view==="paper" && <details className="scanner-card"><summary>Older rule-based positions and exits</summary>
        <div className="nd-tools mt-3"><Link href="/market#scanner-journal">Intraday journal</Link><Link href="/market/swing#swing-journal">Swing journal</Link></div>
      </details>}
      {view!=="paper" && <PaperStrategyStats />}
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm">
          Mode
          <select
            className={input}
            value={mode}
            onChange={(e) => {
              setMode(e.target.value as OutcomeMode | "ALL");
              setLimit(10);
              setEdit(null);
            }}
          >
            <option value="ALL">All modes</option>
            {Object.entries(MODE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Show
          <select
            className={input}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setLimit(10);
              setEdit(null);
            }}
          >
            <option value="ACTIVE">Planned + open</option>
            <option value="PLANNED">Planned</option>
            <option value="OPEN">Open</option>
            <option value="CLOSED">Closed</option>
            <option value="SKIPPED">Skipped</option>
            <option value="ALL">Everything</option>
          </select>
        </label>
      </div>
      {!error && (
        <section
          className="rounded-2xl border border-slate-700 bg-slate-900 p-4"
          aria-label="Outcome totals"
        >
          {view==="history" && <p className="mb-3 text-sm">Win rate · {stats.closed ? ((selected.filter(r=>r.status==="CLOSED" && outcomeResult(r)!.net>0).length/stats.closed)*100).toFixed(1)+"%" : "—"} · {stats.closed} closed in this selection after charges</p>}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs text-slate-400">
                Closed paper result after charges
              </p>
              <p className="mt-1 text-xl font-semibold">
                {stats.closed ? money(stats.net) : "No closed outcomes yet"}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Recorded charges</p>
              <p className="mt-1 text-xl font-semibold">
                {money(stats.charges)}
              </p>
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-400">
            {stats.closed} closed · {stats.open} open · {stats.skipped} skipped.
            Includes all statuses in the chosen mode. Plans and open entries are
            excluded from net results.
          </p>
          {mode === "ALL" && (
            <p className="mt-2 text-xs text-slate-400">
              Combined bookkeeping total only. Choose a mode to review it
              separately; this is not a validated strategy return.
            </p>
          )}
        </section>
      )}
      {error && (
        <div
          role="alert"
          className="rounded-xl bg-amber-950 p-4 text-sm text-amber-100"
        >
          <p>{error}</p>
          <button
            className={button + " mt-3"}
            onClick={() =>
              download(
                "paper-journal-recovery.json",
                JSON.stringify(
                  Object.fromEntries(
                    [OUTCOME_KEY, AFTERNOON_LOG_KEY, OPTIONS_LOG_KEY].map(
                      (k) => [k, localStorage.getItem(k)],
                    ),
                  ),
                  null,
                  2,
                ),
              )
            }
          >
            Download original records for recovery
          </button>
        </div>
      )}
      {message && (
        <p role="status" className="text-sm text-teal-200">
          {message}
        </p>
      )}
      {!error && !shown.length && (
        <p className="rounded-xl bg-slate-900 p-4 text-sm">
          {rows.length
            ? "No records in this view. Change Show or Mode."
            : "Start by reviewing a share or option and saving a paper plan. Earlier saved afternoon and options plans appear here automatically; their original files stay unchanged."}
        </p>
      )}
      {!error &&
        shown.slice(0, limit).map((r) => {
          const result = outcomeResult(r);
          return (
            <article
              key={r.id}
              aria-label={`${r.symbol} outcome`}
              className="rounded-2xl border border-slate-700 bg-slate-900 p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="break-all font-semibold">{r.symbol}</h2>
                  <p className="mt-1 text-xs text-slate-400">
                    {MODE_LABELS[r.mode]} ·{" "}
                    {r.option
                      ? "Buy " + r.option.kind
                      : r.side === "SELL"
                        ? "Short"
                        : "Buy"}{" "}
                    · {stamp(r.savedAt)}
                  </p>
                </div>
                <span className="rounded-lg bg-slate-800 px-3 py-1 text-sm">
                  {labels[r.status]}
                </span>
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-2 text-sm">
                {[
                  ["Entry", r.plan.entry],
                  ["Stop", r.plan.stop],
                  ["Target", r.plan.target],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs text-slate-400">{k}</dt>
                    <dd className="mt-1 break-words font-semibold">
                      {money(Number(v))}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-xs text-slate-400">
                Planned {r.plan.quantity} {r.option ? "units" : "shares"} ·
                Estimated net target {money(r.plan.netTarget)} · Planned loss
                including costs {money(r.plan.plannedLoss)}.
              </p>
              {r.entry && (
                <p className="mt-3 text-sm">
                  Recorded entry {money(r.entry.price)} × {r.entry.quantity} ·{" "}
                  {stamp(r.entry.at)}
                </p>
              )}
              {r.exit && result && (
                <>
                  <p className="mt-2 text-sm">
                    Recorded exit {money(r.exit.price)} · {stamp(r.exit.at)}
                  </p>
                  <p className="mt-2 text-sm">
                    Gross {money(result.gross)} − total charges{" "}
                    {money(result.charges)}
                  </p>
                  <p
                    className={
                      "mt-2 text-lg font-semibold " +
                      (result.net >= 0 ? "text-teal-200" : "text-rose-200")
                    }
                  >
                    Net result {money(result.net)}
                  </p>
                  <p className="mt-2 whitespace-pre-wrap text-xs text-slate-400">
                    {r.exit.reason} exit
                    {r.exit.notes ? " · " + r.exit.notes : ""}
                  </p>
                </>
              )}
              {r.status==="OPEN"&&r.entry&&r.mode!=="OPTIONS"&&<PositionMonitor key={r.id+":"+r.revision} qty={r.entry.quantity} watch={exitWatch(r.symbol,r.side,r.mode,r.entry.price,r.plan.stop,r.plan.target,r.entry.at)}/>}
              {r.status === "OPEN" && (
                <p className="mt-2 text-sm text-amber-200">
                  Open paper entry. Record the observed full exit to calculate
                  its result.
                </p>
              )}
              {r.skipped && (
                <p className="mt-3 text-sm">Skipped: {r.skipped.reason}</p>
              )}
              {edit?.id === r.id ? (
                <OutcomeForm
                  key={r.id + ":" + edit.action}
                  record={r}
                  action={edit.action}
                  onDone={(m) => {
                    setEdit(null);
                    if (m) setMessage(m);
                    refresh();
                  }}
                />
              ) : (
                <div className="mt-4 flex flex-wrap gap-2">
                  {r.status === "PLANNED" && (
                    <>
                      <button
                        className={button + " bg-teal-800"}
                        onClick={() => setEdit({ id: r.id, action: "ENTER" })}
                      >
                        Record paper entry
                      </button>
                      <button
                        className={button}
                        onClick={() => setEdit({ id: r.id, action: "SKIP" })}
                      >
                        Skip plan
                      </button>
                    </>
                  )}
                  {r.status === "OPEN" && (
                    <>
                      <button
                        className={button + " bg-teal-800"}
                        onClick={() => setEdit({ id: r.id, action: "CLOSE" })}
                      >
                        Record paper exit
                      </button>
                      <button
                        className={button}
                        onClick={() =>
                          setEdit({ id: r.id, action: "CORRECT_ENTRY" })
                        }
                      >
                        Correct entry
                      </button>
                    </>
                  )}
                  {r.status === "CLOSED" && (
                    <button
                      className={button}
                      onClick={() => setEdit({ id: r.id, action: "CORRECT" })}
                    >
                      Correct outcome
                    </button>
                  )}
                </div>
              )}
              {!!r.corrections.length && (
                <details className="mt-3 text-xs text-slate-400">
                  <summary>Correction history · {r.corrections.length}</summary>
                  {r.corrections.map((c, i) => (
                    <p className="mt-2" key={i}>
                      {stamp(c.at)} · Previous entry{" "}
                      {money(c.previous.entry!.price)} ×{" "}
                      {c.previous.entry!.quantity};{" "}
                      {c.previous.exit
                        ? `exit ${money(c.previous.exit.price)}; charges ${money(c.previous.exit.charges)}.`
                        : "entry correction."}
                    </p>
                  ))}
                </details>
              )}
            </article>
          );
        })}
      {!error && shown.length > limit && (
        <button
          className={button + " w-full"}
          onClick={() => setLimit((n) => n + 10)}
        >
          Show 10 more
        </button>
      )}
      <details className="rounded-xl border border-slate-700 p-4">
        <summary className="cursor-pointer text-sm">
          Backup &amp; restore
        </summary>
        <p className="mt-3 text-xs text-slate-400">
          Exports all modes, entries, exits and corrections. Older research
          journals remain separate.
        </p>
        <button
          className={button + " mt-3"}
          disabled={!!error || !rows.length}
          onClick={exportAll}
        >
          Export all outcomes
        </button>
        <label className="mt-3 block text-sm">
          Choose an outcome backup
          <input
            className="mt-2 block w-full text-sm"
            type="file"
            accept="application/json,.json"
            onChange={(e) => inspect(e.target.files?.[0])}
          />
        </label>
        {backup && (
          <div className="mt-3">
            <p className="text-sm">
              {backup.count} records found. Identical records are skipped;
              conflicting history will not be overwritten.
            </p>
            <button
              className={button + " mt-2"}
              disabled={restoring}
              onClick={async () => {
                setRestoring(true);
                try {
                  setMessage(await restoreOutcomes(backup.raw));
                  setBackup(null);
                  refresh();
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setRestoring(false);
                }
              }}
            >
              Merge backup
            </button>
          </div>
        )}
      </details>
    </div>
  );
}

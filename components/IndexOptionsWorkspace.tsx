"use client";
import {useContext} from "react";
import {NiftydeskContext} from "./WorkspaceLink";
import { useEffect, useRef, useState } from "react";
import ScanModeSwitch from "./ScanModeSwitch";
import TradePlanChart from "./TradePlanChart";
import ReviewDataStatus from "./ReviewDataStatus";
import { useReviewGuard } from "@/hooks/useReviewGuard";
import TradeDecisionCard from "./TradeDecisionCard";
import { usePaperRisk } from "@/hooks/usePaperRisk";
import { affordableQuantity, paperRiskReasons } from "@/lib/paperRisk";
import { optionMath } from "@/lib/indexOptions";
import { OutcomeJournalLink } from "./OutcomeJournal";
import {
  assessOption, optionMarketChecks,
  snapshotProblem,
  optionDataProblem,
  underlyingDataProblem,
  optionQuoteIssue,
  optionsWindow,
  OPTIONS_FEE_SOURCES,
  type OptionIndex,
  type OptionInputs,
  type OptionKind,
  type OptionsSnapshot,
} from "@/lib/indexOptions";
import {
  OPTIONS_LOG_KEY,
  parseOptionsLog,
  saveOptionsPlan,
  type OptionRecord,
} from "@/lib/optionsPaperLog";
const money = (n: number | undefined) =>
  n === undefined || !Number.isFinite(n)
    ? "—"
    : "₹" +
      n.toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
const stamp = (s: string | undefined) =>
  s
    ? new Date(s).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }) + " IST"
    : "Unavailable";
const panel = "rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5";
const button =
  "rounded-xl bg-teal-300 px-4 py-3 font-semibold text-slate-950 disabled:opacity-40";
const inputClass =
  "mt-2 w-full min-w-0 rounded-xl border border-slate-600 bg-slate-950 px-3 py-3 text-white";
export default function IndexOptionsWorkspace() {
  const [sizing,setSizing]=useState(!useContext(NiftydeskContext));
  const risk = usePaperRisk(sizing);
  const [index, setIndex] = useState<OptionIndex>("NIFTY"),
    [kind, setKind] = useState<OptionKind>("CE");
  const [snapshot, setSnapshot] = useState<OptionsSnapshot | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [now, setNow] = useState<Date | null>(null),
    [cooldown, setCooldown] = useState(0),
    [records, setRecords] = useState<OptionRecord[]>([]),
    [storageError, setStorageError] = useState("");
  const [entry, setEntry] = useState(""),
    [stop, setStop] = useState(""),
    [target, setTarget] = useState(""),
    [lots, setLots] = useState("1"),
    [brokerage, setBrokerage] = useState("65"),
    [reserve, setReserve] = useState("0"),
    [ack, setAck] = useState(false);
  const request = useRef<AbortController | null>(null),
    serial = useRef(0);
  const guard = useReviewGuard(snapshot?.checkedAt);
  const latest = useRef({ snapshot, busy, ack });
  latest.current = { snapshot, busy, ack };
  function loadRecords() {
    try {
      setRecords(parseOptionsLog(localStorage.getItem(OPTIONS_LOG_KEY)));
      setStorageError("");
    } catch (e) {
      setStorageError((e as Error).message);
    }
  }
  useEffect(() => {
    setNow(new Date());
    loadRecords();
    const timer = setInterval(() => setNow(new Date()), 1000);
    const hidden = () => {
      setNow(new Date());
      if (document.hidden || navigator.onLine === false) {
        serial.current++;
        request.current?.abort();
        setBusy(false);
        setAck(false);
      }
    };
    const storage = (e: StorageEvent) => {
      if (e.key === OPTIONS_LOG_KEY) loadRecords();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("offline", hidden);
    window.addEventListener("online", hidden);
    window.addEventListener("focus", hidden);
    window.addEventListener("storage", storage);
    return () => {
      serial.current++;
      request.current?.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("offline", hidden);
      window.removeEventListener("online", hidden);
      window.removeEventListener("focus", hidden);
      window.removeEventListener("storage", storage);
    };
  }, []);
  async function refresh(expiry?: string, symbol?: string) {
    if (document.hidden || busy || Date.now() < cooldown) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const id = ++serial.current;
    setBusy(true);
    setError("");
    setMessage("");
    setAck(false);
    try {
      const response = await fetch("/api/market/options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          underlying: index,
          ...(expiry ? { expiry } : {}),
          ...(symbol ? { symbol } : {}),
        }),
        signal: controller.signal,
      });
      const data = await response.json();
      if (id !== serial.current || document.hidden) return;
      if (!response.ok || !data.success) {
        setCooldown(
          Date.now() + Math.max(30000, Number(data.retryAfterMs) || 0),
        );
        throw Error(data.error || "Option data unavailable.");
      }
      const next = data.snapshot as OptionsSnapshot;
      if (
        next.underlying !== index ||
        !Array.isArray(next.rows) ||
        (symbol && next.selected?.contract.symbol !== symbol)
      )
        throw Error("Option response did not match your selection.");
      const invalid = snapshotProblem(next);
      if (invalid) throw Error(invalid);
      const same =
        snapshot?.selected?.contract.symbol === next.selected?.contract.symbol;
      setSnapshot(next);
      setNow(new Date());
      setCooldown(Date.now() + 5000);
      if (!symbol && next.bias.side !== "WAIT") setKind(next.bias.side);
      if (next.selected && !same) {
        setEntry(
          String(next.selected.quote.ask || next.selected.quote.price || ""),
        );
        setStop("");
        setTarget("");
        setLots("1");
      }
    } catch (e) {
      if (id === serial.current && !controller.signal.aborted) {
        setError((e as Error).message);
        setSnapshot(null);
      }
    } finally {
      if (id === serial.current) setBusy(false);
    }
  }
  function changeIndex(value: OptionIndex) {
    serial.current++;
    request.current?.abort();
    setIndex(value);
    setSnapshot(null);
    setBusy(false);
    setError("");
    setMessage("");
    setAck(false);
    setCooldown(0);
  }
  const p: OptionInputs = {
    lots: Number(lots),
    entry: Number(entry),
    stop: Number(stop),
    target: Number(target),
    brokerage: Number(brokerage),
    reserve: Number(reserve),
  };
  const check =
      snapshot?.selected && now ? assessOption(snapshot, p, now) : null,
    selected = snapshot?.selected;
  const market = snapshot && selected && now && !busy && !guard.paused ? optionMarketChecks(snapshot,now) : null;
  const riskReasons = paperRiskReasons(risk.account, check?.math?.totalLoss, check?.math ? check.math.premium + Math.max(check.math.stopFees.total, check.math.targetFees.total) + p.reserve : undefined, risk.error);
  const riskOK = sizing && riskReasons.length === 0;
  const sizedUnits = selected ? affordableQuantity(risk.account, selected.contract.lotSize, Math.min(selected.contract.lotSize * 100, selected.contract.freezeUnits - 1), quantity => {
    const c = optionMath(selected.contract, { ...p, lots: quantity / selected.contract.lotSize });
    return { risk: c.totalLoss, cash: c.premium + Math.max(c.stopFees.total, c.targetFees.total) + p.reserve };
  }) : 0;
  const unavailable = busy || !!(now && now.getTime() < cooldown);
  const snapshotExpired =
    !snapshot ||
    !now ||
    now.getTime() - Date.parse(snapshot.checkedAt) > 30000 ||
    guard.paused ||
    !!(now && snapshot && underlyingDataProblem(snapshot, now));
  async function save() {
    if (!snapshot || busy || !ack || !riskOK || document.hidden) return;
    try {
      setMessage(
        await saveOptionsPlan(
          snapshot,
          p,
          () =>
            guard.canSave() &&
            latest.current.snapshot === snapshot &&
            !latest.current.busy &&
            latest.current.ack,
        ),
      );
      loadRecords();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const numberField = (
    label: string,
    value: string,
    set: (v: string) => void,
    step: string,
    min: string,
  ) => (
    <label className="block min-w-0 text-sm">
      {label}
      <input
        type="number"
        inputMode="decimal"
        step={step}
        min={min}
        value={value}
        disabled={busy}
        onChange={(e) => {
          set(e.target.value);
          setAck(false);
        }}
        className={inputClass}
      />
    </label>
  );
  return (
    <div className="space-y-5 pb-12">
      <ScanModeSwitch mode="options" />
      <header>
        <p className="text-sm text-teal-200">
          Nifty & Bank Nifty · paper research
        </p>
        <h1 className="mt-2 text-2xl font-semibold">Calls & Puts, clearly</h1>
        <p className="mt-2 text-slate-300">
          Choose an index → review a contract → check premium and costs.
        </p>
      </header>
      <div className="grid grid-cols-2 gap-2" aria-label="Choose index">
        {(["NIFTY", "BANKNIFTY"] as const).map((v) => (
          <button
            key={v}
            aria-pressed={index === v}
            onClick={() => changeIndex(v)}
            className={
              "rounded-xl border p-3 font-semibold " +
              (index === v
                ? "border-teal-300 bg-teal-950 text-teal-200"
                : "border-slate-600")
            }
          >
            {v === "NIFTY" ? "Nifty" : "Bank Nifty"}
          </button>
        ))}
      </div>
      <p className="rounded-xl border border-amber-800 bg-amber-950/20 p-3 text-sm text-amber-100">
        Paper review only · 09:45–14:45 IST. Buy CE = an upward view; Buy PE = a
        downward view. Both buy an option; neither shorts it. Time decay and
        volatility can reduce its premium even when the index moves your way.
      </p>
      {now && !optionsWindow(now) && (
        <p role="status" className="text-sm text-amber-200">
          Outside the paper-review window. You can inspect contract data, but
          new plans remain Wait.
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-red-950 p-3 text-red-100">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="rounded-xl bg-teal-950 p-3 text-teal-100">
          {message}
        </p>
      )}
      {!busy && now && now.getTime() < cooldown && (
        <p className="text-xs text-slate-400" role="status">
          Refresh available in {Math.ceil((cooldown - now.getTime()) / 1000)}{" "}
          seconds.
        </p>
      )}
      <ReviewDataStatus
        now={now || undefined}
        label="Underlying data status"
        feedTime={snapshot?.spotQuote?.feedTime}
        receivedAt={snapshot?.spotQuote?.receivedAt}
        completedAt={snapshot?.checkedAt}
        candleTime={snapshot?.bias.asOf}
        master={snapshot?.rows[0]?.contract.master}
        problem={
          guard.paused
            ? "Paused reference. Recheck data."
            : now
              ? underlyingDataProblem(snapshot, now)
              : "Data missing."
        }
        onRecheck={() =>
          void refresh(snapshot?.expiry, selected?.contract.symbol)
        }
        disabled={unavailable}
      />
      {!selected ? (
        <>
          <section className={panel}>
            <div className="flex flex-wrap items-end gap-3">
              {snapshot && (
                <label className="min-w-0 flex-1 text-sm">
                  Expiry
                  <select
                    value={snapshot.expiry}
                    disabled={unavailable}
                    onChange={(e) => refresh(e.target.value)}
                    className={inputClass}
                  >
                    {snapshot.expiries.map((e) => (
                      <option key={e} value={e}>
                        {e}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button
                disabled={unavailable}
                onClick={() => refresh(snapshot?.expiry)}
                className={button}
              >
                {busy ? "Checking…" : "Check CE / PE"}
              </button>
            </div>
            <p className="mt-3 text-xs text-slate-400">
              Manual refresh · a few nearby strikes · no background scans.
              Expiry-day contracts are excluded from this first paper version.
              Uses your existing Angel connection.
            </p>
            <p className="mt-2 text-xs text-slate-400">
              Index indicators use continuous-session history and exclude the cash closing auction.
              Option history uses the dated derivatives session hours. Missing regular bars still block review.
            </p>
          </section>
          {snapshot && (
            <>
              <section className={panel} aria-label="Index direction">
                <p className="text-sm text-slate-400">
                  {index} index {money(snapshot.spot)} ·{" "}
                  {stamp(snapshot.spotQuote?.feedTime)} · exchange feed
                </p>
                <h2 className="mt-2 text-xl font-semibold">
                  {snapshotExpired
                    ? "Refresh needed"
                    : !now ||
                        !optionsWindow(now) ||
                        snapshot.bias.side === "WAIT"
                      ? "Wait"
                      : snapshot.bias.side + " to review"}
                </h2>
                <p className="mt-2 text-sm text-slate-300">
                  {snapshot.bias.reason}
                </p>
                <p className="mt-2 text-xs text-slate-400">
                  Trend context, not a prediction or an option entry signal.
                </p>
              </section>
              <div className="grid grid-cols-2 gap-2" aria-label="Option type">
                {(["CE", "PE"] as const).map((k) => (
                  <button
                    key={k}
                    onClick={() => setKind(k)}
                    aria-pressed={kind === k}
                    className={
                      "rounded-xl border p-3 " +
                      (kind === k
                        ? "border-teal-300 bg-teal-950"
                        : "border-slate-600")
                    }
                  >
                    {k === "CE" ? "CE · Calls" : "PE · Puts"}
                  </button>
                ))}
              </div>
              <div className="space-y-3">
                {snapshot.rows
                  .filter((r) => r.contract.kind === kind)
                  .map(({ contract: c, quote: q }) => {
                    const issue = now
                      ? optionQuoteIssue(q, now)
                      : "Checking time…";
                    return (
                      <article
                        key={c.symbol}
                        className={panel}
                        aria-label={c.symbol + " option"}
                      >
                        <h3 className="font-semibold">
                          {c.strike.toLocaleString("en-IN")} {c.kind}{" "}
                          <span className="text-sm font-normal text-slate-400">
                            · {c.expiry}
                          </span>
                        </h3>
                        <p className="mt-1 text-sm text-slate-300">
                          1 lot = {c.lotSize} units · Premium {money(q.price)}
                        </p>
                        <p className="mt-1 text-sm">
                          Buy quote {money(q.ask)} · Sell quote {money(q.bid)}
                        </p>
                        <p
                          className={
                            "mt-2 text-sm " +
                            (issue ? "text-amber-200" : "text-teal-200")
                          }
                        >
                          {issue ||
                            "Quote checks pass. Review your premium plan next."}
                        </p>
                        <button
                          disabled={unavailable}
                          onClick={() => refresh(c.expiry, c.symbol)}
                          className={"mt-3 " + button}
                        >
                          Review {c.strike} {c.kind}
                        </button>
                      </article>
                    );
                  })}
              </div>
            </>
          )}
        </>
      ) : (
        <section className={panel} aria-label="Option paper review">
          <button
            className="text-teal-200 underline"
            disabled={busy}
            onClick={() => {
              setSnapshot((s) => (s ? { ...s, selected: undefined } : s));
              setAck(false);
              setMessage("");
            }}
          >
            ← Back to contracts
          </button>
          <h2 className="mt-4 text-xl font-semibold">
            Contract · {selected.contract.kind} ·{" "}
            {selected.contract.strike.toLocaleString("en-IN")}
          </h2>
          <p className="mt-1 break-words text-sm text-slate-300">
            {selected.contract.underlying} · Expiry {selected.contract.expiry} ·{" "}
            {selected.contract.lotSize} units per lot · freeze threshold{" "}
            {selected.contract.freezeUnits} units (current policy requires less
            than this provider threshold)
          </p>
          <p className="mt-2 text-sm text-slate-400">
            Quote {stamp(selected.quote.feedTime)} · Tick{" "}
            {money(selected.contract.tick)}
          </p>
          <button
            disabled={unavailable}
            className={"mt-3 " + button}
            onClick={() =>
              refresh(selected.contract.expiry, selected.contract.symbol)
            }
          >
            {busy ? "Refreshing…" : "Refresh this contract"}
          </button>
          <ReviewDataStatus
            now={now || undefined}
            label="Option data status"
            feedTime={selected.quote.feedTime}
            receivedAt={selected.quote.receivedAt}
            tradeTime={selected.quote.tradeTime || ""}
            completedAt={snapshot!.checkedAt}
            candleTime={selected.candles.at(-1)?.time}
            master={selected.contract.master}
            problem={
              guard.paused
                ? "Paused reference. Recheck data."
                : now
                  ? optionDataProblem(snapshot!, now)
                  : "Data missing."
            }
            onRecheck={() =>
              void refresh(snapshot?.expiry, selected.contract.symbol)
            }
            disabled={unavailable}
          />
          <div className="nd-signal"><strong>{market?.ok ? "REVIEW · BUY "+selected.contract.kind : market?.reasons.length===1 && market.reasons[0]==="Index trend currently favours the other option type." ? "AVOID" : "WAIT"}</strong>
            <p>{market?.reasons[0] || (market?.ok ? "Contract and trend checked. Confirm premium levels separately." : "Refresh the contract.")}</p>
          </div>
          <details onToggle={e=>{if(e.currentTarget.open)setSizing(true)}}><summary className="cursor-pointer py-3 font-semibold">Paper sizing · Check lots, costs and account limits</summary>
          <TradeDecisionCard
            action={check?.ok && !guard.paused && riskOK ? "BUY" : "WAIT"}
            optionKind={selected.contract.kind}
            headline={
              !riskOK ? [...riskReasons, ...(check?.reasons || [])].join(" ") : check?.ok && !guard.paused
                ? "Paper checks passed. Confirm your levels and event risk before saving."
                : guard.paused
                  ? "Paused reference. Recheck data before a new plan."
                  : check?.reasons.slice(0, 2).join(" ") ||
                    "Enter your premium levels and lots to review."
            }
            entry={p.entry}
            stop={p.stop}
            target={p.target}
            quantity={p.lots * selected.contract.lotSize}
            netTarget={check?.math?.netTarget}
            totalLoss={check?.math?.totalLoss}
          />
          <div className="mt-3 rounded-xl border border-slate-700 p-3 text-sm"><strong>CE / PE stays in paper mode.</strong><p className="mt-2">Maximum within your account budget: {sizedUnits / selected.contract.lotSize} whole lots ({sizedUnits} units), including costs and reserve.</p>
            <button type="button" className="mt-2 rounded-lg border border-teal-600 px-3 py-2 disabled:opacity-40" disabled={!sizedUnits || busy} onClick={() => { setLots(String(sizedUnits / selected.contract.lotSize)); setAck(false); }}>Use risk-sized lots</button>
            {!sizedUnits && <p className="mt-2 text-amber-200">WAIT · even one whole lot does not fit, or premium inputs are incomplete. Do not change the stop merely to fit.</p>}
          </div>

          </details>
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer py-2 text-teal-200">
              Why this direction?
            </summary>
            <p className="mt-2">{snapshot!.bias.reason}</p>
            <p className="mt-2">
              The rule compares completed 5-minute and 15-minute index trends.
              The option must separately have recent trades, usable quotes,
              enough depth and a workable premium plan. IV and Greeks are not
              included in this first version; do not treat the trend as a full
              options valuation.
            </p>
            <p className="mt-2">
              Volume: {selected.quote.volume ?? "unavailable"} · Open interest:{" "}
              {selected.quote.oi ?? "unavailable"} (context only)
            </p>
          </details>
          <div className="mt-4 grid grid-cols-2 gap-3">
            {numberField("Lots", lots, setLots, "1", "1")}
            {numberField(
              "Entry premium ₹",
              entry,
              setEntry,
              String(selected.contract.tick),
              "0",
            )}
            {numberField(
              "Stop premium ₹",
              stop,
              setStop,
              String(selected.contract.tick),
              "0",
            )}
            {numberField(
              "Target premium ₹",
              target,
              setTarget,
              String(selected.contract.tick),
              "0",
            )}
          </div>
          <p className="mt-2 text-xs text-slate-400">
            For both CE and PE purchases: stop premium below entry, target
            premium above entry. Choose valid levels first; the account sizes only whole lots within your risk and cash limits.
          </p>
          <TradePlanChart
            plan={{
              version: 1,
              symbol: selected.contract.symbol,
              mode: "INTRADAY",
              side: "BUY",
              asOf: snapshot!.checkedAt,
              entry: p.entry,
              stop: p.stop,
              target: p.target,
              tick: selected.contract.tick,
              basis: "Manually entered option premium levels",
            }}
            candles={selected.candles}
            entry={p.entry}
            stop={p.stop}
            target={p.target}
          />
          <details className="mt-4 rounded-xl border border-slate-700 p-3">
            <summary className="cursor-pointer text-sm">
              Charges & execution reserve · custom brokerage{" "}
              {money(p.brokerage)}
            </summary>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {numberField(
                "Brokerage total ₹",
                brokerage,
                setBrokerage,
                "1",
                "0",
              )}
              {numberField("Extra reserve ₹", reserve, setReserve, "1", "0")}
            </div>
            <p className="mt-3 text-xs text-slate-400">
              Custom ₹65 total for one buy and one sell, not a verified Angel
              tariff. Estimates include sell-premium STT 0.15%, NSE
              transaction/IPFT charges, SEBI fees, buy stamp duty and trading
              GST. Exercise/expiry settlement and extra orders are excluded.
            </p>
            <p className="mt-2 text-xs">
              <a
                className="text-teal-200 underline"
                href={OPTIONS_FEE_SOURCES.exchange}
                target="_blank"
                rel="noreferrer"
              >
                NSE fee schedule
              </a>{" "}
              ·{" "}
              <a
                className="text-teal-200 underline"
                href={OPTIONS_FEE_SOURCES.stt}
                target="_blank"
                rel="noreferrer"
              >
                STT schedule
              </a>
            </p>
            {check?.math && (
              <dl className="mt-3 space-y-1 text-sm">
                {Object.entries(check.math.targetFees).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-2">
                    <dt>{k}</dt>
                    <dd>{money(v)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </details>
          {check?.math && (
            <>
              <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-950 p-3 text-sm">
                {[
                  ["Units", String(check.math.units)],
                  ["Premium outlay", money(check.math.premium)],
                  ["Price loss at stop", money(check.math.priceLoss)],
                  ["Charges at stop", money(check.math.stopFees.total)],
                  ["Total planned loss", money(check.math.totalLoss)],
                  ["Net gain at target", money(check.math.netTarget)],
                  ["Net reward / risk", check.math.netRR.toFixed(2) + "×"],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-slate-400">{k}</dt>
                    <dd className="mt-1 font-semibold">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-sm text-amber-200">
                A stop does not cap actual loss. The full premium of{" "}
                {money(check.math.premiumAtRisk)} can be lost, plus charges.{" "}
                {check.math.netRR < 2
                  ? "After-cost reward is below twice planned loss. "
                  : ""}
                Do not increase lots or widen the stop to force a pass.
              </p>
            </>
          )}
          <label className="mt-4 flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={ack}
              disabled={busy || guard.paused || !check?.ok || !riskOK}
              onChange={(e) => setAck(e.target.checked)}
              className="mt-1 h-5 w-5 shrink-0"
            />
            {!sizing && "Open Paper sizing above to check lots before saving. "}I reviewed the premium levels, expiry, costs and event risk. Save as
            a paper plan only.
          </label>
          <button
            className={"mt-4 w-full " + button}
            disabled={
              busy || guard.paused || !check?.ok || !riskOK || !ack || !!storageError
            }
            onClick={save}
          >
            Save options paper plan
          </button>
        </section>
      )}
      <section className={panel}>
        <p className="font-semibold">Options paper plans · {records.length}</p>
        <p className="mt-2 text-sm text-slate-400">
          Record your observed entry, exit and total charges in the outcome
          journal.
        </p>
        {storageError && (
          <p role="alert" className="mt-2 text-amber-200">
            {storageError}
          </p>
        )}
        <p className="mt-2 text-xs text-slate-400">
          Older v1 plans retain the original nfo-paper-2026-v1 fee schedule.
          They have no separately captured fee breakdown. Their expiry does not
          erase history.
        </p>
        <button
          className="mt-3 rounded-lg border border-slate-600 p-2 text-sm"
          onClick={() => {
            try {
              const raw = localStorage.getItem(OPTIONS_LOG_KEY) || "[]";
              const url = URL.createObjectURL(
                new Blob([raw], { type: "application/json" }),
              );
              const a = document.createElement("a");
              a.href = url;
              a.download = "options-raw-backup.json";
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            } catch {
              setStorageError("Browser storage is unavailable for export.");
            }
          }}
        >
          Export original options records
        </button>
        <OutcomeJournalLink mode="OPTIONS" />
      </section>
    </div>
  );
}

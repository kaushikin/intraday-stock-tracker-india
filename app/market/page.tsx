"use client";
import Link from "next/link";
import ScanModeSwitch from "@/components/ScanModeSwitch";
import ManualTradePlan from "@/components/ManualTradePlan";
import { intradayPlanDetails } from "@/lib/planAssessment";
import { quoteProblem } from "@/lib/marketDataQuality";
import { reviewSnapshot } from "@/lib/reviewList";
import { useReviewList } from "@/hooks/useReviewList";
import MyReviewList from "@/components/MyReviewList";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  getIndianMarketStatus,
  isFreshSignalWindowOpenIST,
  istDateKey,
} from "@/lib/marketHours";
import { type ScanConfig, type ScanResult } from "@/lib/niftyScanner";
import {
  DEFAULT_SCAN_CONFIG_3R as DEFAULT_SCAN_CONFIG,
  SCANNER_3R_SCREEN_VERSION as SCANNER_VERSION,
  screenScanner3R as screenCandidate,
  validateScanConfig3R as validateScanConfig,
} from "@/lib/scanner3R";
import {
  fetchScannerData,
  loadScannerUniverse,
  type ScanProgress,
  type ScannerData,
} from "@/lib/scannerFeed";
import ScannerJournal from "@/components/ScannerJournal";
import ScannerResults from "@/components/ScannerResults";
import {
  SCANNER_REPORT_KEY,
  parseScanReport,
  type ScanReport,
  type ScanReportRow,
} from "@/lib/scannerReport";
import ScannerMondayChecklist from "@/components/ScannerMondayChecklist";
import AngelBudgetPanel from "@/components/AngelBudgetPanel";
import UpstoxComparisonPanel from "@/components/UpstoxComparisonPanel";
import type { NiftyUniverse } from "@/lib/nifty50";
import { CHARGE_SCHEDULE } from "@/lib/brokerCharges";
import { displayTime } from "@/components/DataStatusPanel";
import { runScannerFeed } from "@/lib/candleFeedLock";
const card = "scanner-card";
const input =
  "mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white";
const button = "scanner-primary";
const money = (n: number) => `₹${n.toFixed(2)}`;
type Snapshot = {
  universe: NiftyUniverse;
  data: ScannerData;
  startedAt: string;
  config: ScanConfig;
};
function evaluateSnapshot(
  snapshot: Snapshot,
  now: Date,
  extraErrors: string[] = [],
) {
  return snapshot.universe.members.map((m) =>
    screenCandidate(
      m.symbol,
      snapshot.data.quotes[m.symbol],
      snapshot.data.candles[m.symbol] || [],
      snapshot.data.candles.NIFTY || [],
      snapshot.config,
      now,
      [
        ...extraErrors,
        ...(snapshot.universe.asOf !== istDateKey(now)
          ? ["Universe verification belongs to an earlier day. Run a new scan."]
          : []),
        ...(snapshot.data.errors[m.symbol] || []),
        ...(snapshot.data.errors.NIFTY || []).map((e) => `NIFTY: ${e}`),
      ],
    ),
  );
}
function reportRows(
  snapshot: Snapshot,
  results: ScanResult[],
): ScanReportRow[] {
  return results.map((result) => {
    const quote = snapshot.data.quotes[result.symbol];
    return {
      symbol: result.symbol,
      name:
        snapshot.universe.members.find((m) => m.symbol === result.symbol)
          ?.name || result.symbol,
      status: result.status,
      reason: (result.reasons[0] || "").slice(0, 1000),
      price:
        quote && Number.isFinite(quote.price) && quote.price > 0
          ? quote.price
          : undefined,
      exchangeTime:
        result.exchangeTime && Number.isFinite(Date.parse(result.exchangeTime))
          ? result.exchangeTime
          : undefined,
    };
  });
}
export default function MarketPage() {
  const reviewList = useReviewList("INTRADAY");
  const updateReviews = reviewList.update;
  const [values, setValues] = useState(
    Object.fromEntries(
      Object.entries(DEFAULT_SCAN_CONFIG).map(([k, v]) => [k, String(v)]),
    ),
  );
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [busy, setBusy] = useState(false),
    [waitingForFeed, setWaitingForFeed] = useState(false),
    [error, setError] = useState(""),
    [progress, setProgress] = useState<ScanProgress | null>(null),
    [now, setNow] = useState<Date | null>(null),
    [auto, setAuto] = useState(false),
    [selected, setSelected] = useState(""),
    [savedReport, setSavedReport] = useState<ScanReport | null>(null),
    [storageMessage, setStorageMessage] = useState(""),
    [invalidated, setInvalidated] = useState("");
  const controller = useRef<AbortController | null>(null),
    mounted = useRef(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(SCANNER_REPORT_KEY);
      const saved = parseScanReport(raw);
      setSavedReport(saved);
      if (raw && !saved)
        setStorageMessage(
          "The saved scan could not be read. Run a new scan; your journals are unchanged.",
        );
    } catch {
      setStorageMessage(
        "This browser cannot restore the last scan. New scan results will still appear here.",
      );
    }
  }, []);
  useEffect(() => {
    // Keep existing checklist and budget deep links usable inside disclosures.
    const reveal = () => {
      let target = document.getElementById(window.location.hash.slice(1));
      const destination = target;
      while (target) {
        if (target.tagName === "DETAILS")
          (target as HTMLDetailsElement).open = true;
        target = target.parentElement;
      }
      destination?.scrollIntoView?.({ block: "start" });
    };
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, []);
  const config = useMemo(() => {
    try {
      if (Object.values(values).some((v) => !v.trim()))
        throw new Error("Complete every budget and cost field.");
      const parsed = Object.fromEntries(
        Object.entries(values).map(([k, v]) => [k, Number(v)]),
      ) as ScanConfig;
      validateScanConfig(parsed);
      return { value: parsed, error: "" };
    } catch (e) {
      return {
        value: undefined,
        error: e instanceof Error ? e.message : "Invalid settings.",
      };
    }
  }, [values]);
  useEffect(() => {
    mounted.current = true;
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 5000);
    const hide = () => {
      if (document.hidden) controller.current?.abort();
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      mounted.current = false;
      controller.current?.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);
  const run = useCallback(
    async (symbol?: string) => {
      if (controller.current || !config.value || document.hidden) return;
      const abort = new AbortController();
      controller.current = abort;
      setBusy(true);
      setError("");
      setProgress(null);
      const previous = snapshot,
        startedAt = new Date().toISOString();

      try {
        const universe = await loadScannerUniverse(abort.signal);
        if (symbol && !universe.members.some((m) => m.symbol === symbol))
          throw new Error(
            "This symbol is no longer in the verified Nifty 50 list. Run a full scan.",
          );
        const symbols = symbol
          ? [symbol]
          : universe.members.map((m) => m.symbol);
        setWaitingForFeed(true);
        const result = await runScannerFeed(abort.signal, () => {
          if (mounted.current) setWaitingForFeed(false);
          return fetchScannerData(symbols, abort.signal, (p) => {
            if (mounted.current) setProgress(p);
          });
        });
        abort.signal.throwIfAborted();
        // A one-share recheck retains other snapshots; freshness is still evaluated for each row.
        const sameUniverse =
          previous &&
          JSON.stringify(previous.universe.members.map((m) => m.symbol)) ===
            JSON.stringify(universe.members.map((m) => m.symbol));
        const data =
          symbol && sameUniverse
            ? {
                ...result,
                quotes: { ...previous.data.quotes, ...result.quotes },
                candles: { ...previous.data.candles, ...result.candles },
                errors: { ...previous.data.errors, ...result.errors },
              }
            : result;
        if (symbol && sameUniverse) {
          delete data.quotes[symbol];
          if (result.quotes[symbol])
            data.quotes[symbol] = result.quotes[symbol];
          delete data.errors[symbol];
          delete data.errors.NIFTY;
          if (result.errors[symbol])
            data.errors[symbol] = result.errors[symbol];
          if (result.errors.NIFTY) data.errors.NIFTY = result.errors.NIFTY;
        }
        if (mounted.current) {
          const next = {
            universe,
            data,
            startedAt,
            config: { ...config.value },
          };
          const evaluatedAt = new Date();
          setSnapshot(next);
          if (symbol) setSelected(symbol);
          setNow(evaluatedAt);
          setInvalidated("");
          const report: ScanReport = {
            version: 1,
            completedAt: data.completedAt,
            rows: reportRows(next, evaluateSnapshot(next, evaluatedAt)),
          };
          setSavedReport(report);
          await updateReviews(
            Object.fromEntries(
              symbols.map((s) => {
                const detail = intradayPlanDetails(
                  s,
                  data.candles[s] || [],
                  data.candles.NIFTY || [],
                  data.quotes[s],
                  new Date(data.completedAt),
                  [...(data.errors[s] || []), ...(data.errors.NIFTY || [])],
                );
                return [
                  s,
                  reviewSnapshot(detail.plan, detail.candles, data.completedAt),
                ];
              }),
            ),
          );
          try {
            localStorage.setItem(SCANNER_REPORT_KEY, JSON.stringify(report));
            setStorageMessage("");
          } catch {
            setStorageMessage(
              "Results are visible, but this browser could not save them. Export the scan before leaving this page.",
            );
          }
        }
      } catch (e) {
        if (mounted.current) {
          const message = abort.signal.aborted
            ? "Scan cancelled or paused when the tab was hidden. Run again when ready."
            : e instanceof Error
              ? e.message
              : "Scan failed.";
          setError(
            symbol
              ? `${symbol} recheck failed. ${message} Previous results remain for reference; recheck again before entry.`
              : message,
          );
          if (!symbol && previous)
            setInvalidated(
              "Latest full scan did not complete. Previous results are for reference only; run a new scan.",
            );
          if (symbol && previous) {
            // Keep context for retry, but invalidate the failed share AND the unverified index.
            const quotes = { ...previous.data.quotes };
            delete quotes[symbol];
            setSnapshot({
              ...previous,
              data: {
                ...previous.data,
                quotes,
                candles: { ...previous.data.candles, [symbol]: [], NIFTY: [] },
                errors: {
                  ...previous.data.errors,
                  [symbol]: [message],
                  NIFTY: [
                    "Latest recheck failed; index confirmation must be refreshed.",
                  ],
                },
              },
            });
            setNow(new Date());
          }
        }
      } finally {
        if (controller.current === abort) controller.current = null;
        if (mounted.current) {
          setBusy(false);
          setWaitingForFeed(false);
        }
      }
    },
    [config, snapshot, updateReviews],
  );
  useEffect(() => {
    if (!auto) return;
    const timer = window.setInterval(() => {
      if (!document.hidden && isFreshSignalWindowOpenIST()) void run();
    }, 300_000);
    return () => window.clearInterval(timer);
  }, [auto, run]);
  const results = useMemo(() => {
    if (!snapshot || !now) return [];
    return evaluateSnapshot(snapshot, now, [
      ...(busy
        ? ["Recheck in progress. Previous results are for reference only."]
        : []),
      ...(invalidated ? [invalidated] : []),
    ]);
  }, [snapshot, now, busy, invalidated]);
  const rows = useMemo(
    () => (snapshot ? reportRows(snapshot, results) : savedReport?.rows || []),
    [snapshot, results, savedReport],
  );
  const planDetails = useMemo(
    () =>
      snapshot
        ? Object.fromEntries(
            snapshot.universe.members.map((m) => [
              m.symbol,
              intradayPlanDetails(
                m.symbol,
                snapshot.data.candles[m.symbol] || [],
                snapshot.data.candles.NIFTY || [],
                snapshot.data.quotes[m.symbol],
                new Date(snapshot.data.completedAt),
                [
                  ...(snapshot.data.errors[m.symbol] || []),
                  ...(snapshot.data.errors.NIFTY || []),
                ],
              ),
            ]),
          )
        : {},
    [snapshot],
  );
  const selectedDetail = planDetails[selected];
  const savedItem = reviewList.items.find((i) => i.symbol === selected);
  const referencePlan = selectedDetail?.plan || savedItem?.snapshot?.plan;
  const referenceOnly = !selectedDetail?.plan || busy || !!invalidated || !now;
  function saveReview(symbol: string) {
    const row = rows.find((r) => r.symbol === symbol),
      d = planDetails[symbol];
    void reviewList.save(
      symbol,
      row?.name || symbol,
      d && snapshot
        ? reviewSnapshot(d.plan, d.candles, snapshot.data.completedAt)
        : undefined,
    );
  }
  function directionLabel(symbol: string) {
    const d = planDetails[symbol];
    if (!d?.plan || !snapshot || !now) return "WAIT · recheck saved data";
    if (busy || invalidated || quoteProblem(snapshot.data.quotes[symbol], now))
      return "RECHECK DATA";
    const current =
      d.evidence.qualified &&
      !!d.evidence.expiresAt &&
      now.getTime() < Date.parse(d.evidence.expiresAt) &&
      isFreshSignalWindowOpenIST(now);
    return current
      ? d.plan.side === "SELL"
        ? "SELL / SHORT pattern"
        : "BUY pattern"
      : `WAIT · ${d.plan.side === "SELL" ? "short" : "buy"} reference`;
  }
  function openManualPlan(symbol: string) {
    setSelected(symbol);
    setTimeout(
      () =>
        document
          .getElementById("manual-trade-plan")
          ?.scrollIntoView?.({ behavior: "smooth", block: "start" }),
      50,
    );
  }
  function exportScan() {
    if (!snapshot) return;
    const text = JSON.stringify(
      {
        version: SCANNER_VERSION,
        purpose: "exploratory-screen-only",
        ...snapshot,
        results,
        evaluatedAt: now?.toISOString(),
      },
      null,
      2,
    );
    const url = URL.createObjectURL(
      new Blob([text], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `nifty50-scan-${istDateKey()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function detail(r: ScanResult) {
    return (
      <>
        <p className="mt-2 text-xs text-slate-400">
          Exchange {displayTime(r.exchangeTime)} · candle start{" "}
          {displayTime(r.candleTime)}
        </p>
        {r.setup && (
          <p className="mt-2 text-sm">
            Trigger {money(r.setup.entry)} · stop {money(r.setup.stop)} · target{" "}
            {money(r.setup.target)}
          </p>
        )}
        {r.plan && (
          <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-slate-950 p-3 text-xs">
            <p>
              Observed ask <strong>{money(r.plan.entry)}</strong>
            </p>
            <p>
              Quantity <strong>{r.plan.quantity}</strong>
            </p>
            <p>
              Total planned risk <strong>{money(r.plan.risk)}</strong>
            </p>
            <p>
              Net target reward <strong>{money(r.plan.reward)}</strong>
            </p>
            <p>
              Net reward/risk <strong>{r.plan.netRR.toFixed(3)}</strong>
            </p>
            <p>
              Cash with costs <strong>{money(r.plan.cashRequired)}</strong>
            </p>
            <p>Fees at stop {money(r.plan.atStop.total)}</p>
            <p>Fees at target {money(r.plan.atTarget.total)}</p>
            <p className="col-span-2">
              Planning fees + rounding / extra charges{" "}
              {money(r.plan.planningCharges)}; slippage{" "}
              {money(snapshot?.config.slippage || 0)} separately included.
            </p>
          </div>
        )}
        {r.reasons.map((reason) => (
          <p key={reason} className="mt-2 text-sm text-amber-200">
            {reason}
          </p>
        ))}
        {r.status === "SHORTLIST" && (
          <p className="mt-3 text-xs text-amber-200">
            Broker price/candle comparison, exact account charges and event
            review still required. This is an estimated screen result, not a
            trade approval.
          </p>
        )}
        <button
          className="mt-3 text-sm text-teal-300 underline disabled:opacity-40"
          disabled={busy || !now}
          onClick={() => void run(r.symbol)}
        >
          Recheck {r.symbol}
        </button>
        <a
          href="#scanner-journal"
          className="ml-4 text-sm text-teal-300 underline"
          onClick={() => setSelected(r.symbol)}
        >
          Review paper entry
        </a>
      </>
    );
  }
  return (
    <div className="space-y-5 pb-12">
      <ScanModeSwitch mode="intraday" />
      <header className="scanner-hero">
        <p className="text-xs font-semibold text-teal-200">
          Paper trading only
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
          Nifty 50 scanner
        </h1>
        <p className="mt-2 text-sm text-slate-300">
          Scan → open a trade plan → choose your quantity. Price loss, brokerage
          and taxes are shown separately.
        </p>
        <nav
          aria-label="Scanner workflow"
          className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-teal-200"
        >
          <a href="#scanner-results" className="underline underline-offset-4">
            Results
          </a>
          <a href="#scanner-journal" className="underline underline-offset-4">
            Paper journal
          </a>
          <a href="#scanner-budget" className="underline underline-offset-4">
            Settings
          </a>
          <a href="#scanner-guide" className="underline underline-offset-4">
            Help
          </a>
        </nav>
      </header>
      <section id="scanner-run" className={card}>
        <h2 className="text-lg font-semibold">Run a scan</h2>

        {config.error && (
          <p role="alert" className="mt-2 text-sm text-amber-200">
            Review budget settings: {config.error}
          </p>
        )}
        <p className="mt-1 text-xs text-teal-200">
          {now
            ? getIndianMarketStatus(now).replaceAll("_", " ")
            : "Checking session…"}{" "}
          · shortlist window 09:45–11:15 IST
        </p>
        <p className="mt-2 text-sm text-slate-300">
          Scan all 50 shares, then check every result below. Keep this tab
          visible while scanning.
        </p>
        <p className="mt-2 text-xs text-slate-400">
          Quotes expire after 30 seconds. A row stays visible when it needs a
          recheck.
        </p>
        {now && !isFreshSignalWindowOpenIST(now) && (
          <p className="mt-3 rounded-xl border border-amber-800/50 bg-amber-950/20 px-3 py-2 text-xs text-amber-200">
            New paper entries are closed. You can still check feeds and
            supervise or exit an existing position.
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            className={button}
            disabled={busy || !config.value}
            onClick={() => void run()}
          >
            {busy
              ? "Scanning…"
              : now && isFreshSignalWindowOpenIST(now)
                ? "Scan Nifty 50"
                : "Check Nifty 50 feeds"}
          </button>
          <a
            href="#scanner-results"
            className="self-center text-sm text-teal-200 underline"
          >
            View scan results
          </a>
          {busy && (
            <button
              className="text-sm text-amber-200 underline"
              onClick={() => controller.current?.abort()}
            >
              Cancel scan
            </button>
          )}
        </div>
        {waitingForFeed && (
          <p className="mt-3 text-sm text-amber-200" role="status">
            Waiting for another tracker tab to finish its candle check. Keep
            this tab visible, or use Cancel scan.
          </p>
        )}
        {progress && (
          <p role="status" className="mt-3 text-sm">
            {progress.stage === "CANDLES" ? "Candle history" : "Fresh quotes"}:{" "}
            {progress.done} / {progress.total}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-3 text-sm text-amber-200">
            {error}
          </p>
        )}
        <details className="mt-4 border-t border-slate-800 pt-3">
          <summary className="cursor-pointer text-xs text-slate-400">
            More scan options{auto ? " · auto-repeat on" : ""}
          </summary>
          <div className="mt-3 space-y-3">
            <button
              className="text-sm text-teal-300 underline disabled:opacity-40"
              disabled={!snapshot || busy}
              onClick={exportScan}
            >
              Export scan snapshot
            </button>
            <label className="mt-3 flex gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={auto}
                onChange={(e) => {
                  setAuto(e.target.checked);
                  if (e.target.checked && isFreshSignalWindowOpenIST())
                    void run();
                }}
              />
              Repeat full scan five minutes after completion while visible in
              the entry window
            </label>
            {snapshot && (
              <p className="mt-3 text-xs text-slate-400">
                50 official constituents verified{" "}
                {displayTime(snapshot.universe.checkedAt)} ·{" "}
                <a
                  className="underline"
                  href={snapshot.universe.source}
                  target="_blank"
                  rel="noreferrer"
                >
                  source CSV
                </a>
                . Last fetch completed {displayTime(snapshot.data.completedAt)}.{" "}
                Rechecks refresh one stock and NIFTY only; other rows keep their
                original timestamps.
              </p>
            )}{" "}
          </div>
        </details>
      </section>
      <MyReviewList
        mode="INTRADAY"
        items={reviewList.items}
        busy={busy}
        error={reviewList.error}
        message={reviewList.message}
        open={openManualPlan}
        recheck={(symbol) => {
          openManualPlan(symbol);
          void run(symbol);
        }}
        remove={(symbol) => void reviewList.remove(symbol)}
      />
      <ScannerResults
        rows={rows}
        saved={!snapshot && Boolean(savedReport)}
        busy={busy}
        completedAt={snapshot?.data.completedAt || savedReport?.completedAt}
        openPlan={openManualPlan}
        saveReview={reviewList.ready ? saveReview : undefined}
        savedSymbols={reviewList.items.map((i) => i.symbol)}
        planLabel={directionLabel}
        planReason={(symbol) =>
          planDetails[symbol]?.evidence.qualified
            ? "Pattern found. Review the trigger, spread, depth and your after-cost result."
            : planDetails[symbol]?.evidence.reasons[0] ||
              "Recheck this saved share to evaluate both directions."
        }
        renderDetails={
          snapshot
            ? (symbol) => {
                const result = results.find((r) => r.symbol === symbol);
                return result ? detail(result) : null;
              }
            : undefined
        }
      />
      {selected && (
        <section id="manual-trade-plan" className="scanner-card scroll-mt-28">
          <h2 className="text-xl font-semibold">Review {selected}</h2>
          {referencePlan ? (
            <ManualTradePlan
              key={`${selected}:${referencePlan.side}:${referencePlan.asOf}:${referencePlan.entry}:${referencePlan.stop}:${referencePlan.target}`}
              plan={referencePlan}
              referenceOnly={referenceOnly}
              candles={
                selectedDetail?.plan
                  ? selectedDetail.candles.slice(-60)
                  : savedItem?.snapshot?.candles
              }
              evidence={selectedDetail?.evidence}
              quote={snapshot?.data.quotes[selected]}
              now={now || new Date(0)}
            />
          ) : (
            <p className="mt-3 text-sm text-amber-200">
              A plan needs three consecutive completed candles and a verified
              tick size. Recheck the share to load usable chart data.
            </p>
          )}
          <button
            className="mt-3 min-h-11 rounded-lg border border-slate-600 px-3 text-sm disabled:opacity-50"
            disabled={
              !reviewList.ready ||
              busy ||
              reviewList.items.some((i) => i.symbol === selected)
            }
            onClick={() => saveReview(selected)}
          >
            {reviewList.items.some((i) => i.symbol === selected)
              ? `Saved ${selected}`
              : `Save ${selected}`}
          </button>
          <button
            className="scanner-primary mt-4"
            disabled={busy}
            onClick={() => void run(selected)}
          >
            Refresh plan data
          </button>
        </section>
      )}
      {storageMessage && (
        <p role="status" className="text-sm text-amber-200">
          {storageMessage}
        </p>
      )}
      <details id="scanner-budget" className={card}>
        <summary className="text-sm font-semibold">
          Optional journal: budget and cost assumptions{" "}
          <span className="mt-1 block font-normal text-slate-400">
            ₹{values.riskBudget} total risk · ₹{values.cash} available cash ·
            review or adjust
          </span>
        </summary>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {Object.keys(DEFAULT_SCAN_CONFIG).map((key) => (
            <label className="text-xs" key={key}>
              {
                {
                  riskBudget: "Total risk budget (₹, max 50)",
                  cash: "Available cash (₹, max 9500)",
                  slippage: "Execution reserve floor (₹, min 5)",
                  roundingReserve: "Tax-rounding reserve (₹, min 1)",
                  extraCharges: "Extra round-trip charges (₹)",
                }[key]
              }
              <input
                className={input}
                type="number"
                min={key === "slippage" ? 5 : key === "roundingReserve" ? 1 : 0}
                step="0.01"
                disabled={busy}
                value={values[key]}
                onChange={(e) => {
                  setValues((v) => ({ ...v, [key]: e.target.value }));
                  setSnapshot(null);
                }}
              />
            </label>
          ))}
        </div>
        {config.error && (
          <p role="alert" className="mt-3 text-amber-200">
            {config.error}
          </p>
        )}
        <p className="mt-3 text-xs text-slate-400">
          One buy and one sell order, no leverage. Standard{" "}
          <a
            href={CHARGE_SCHEDULE.source}
            target="_blank"
            rel="noreferrer"
            className="text-teal-300 underline"
          >
            Angel One published charges
          </a>{" "}
          checked {CHARGE_SCHEDULE.reviewedAt}; your account costs remain
          unverified. Keep realistic reserves. A valid result may contain zero
          candidates.
        </p>
      </details>
      <details id="scanner-feed-tools" className={card}>
        <summary className="cursor-pointer text-sm font-semibold">
          Feed connection &amp; comparison tools
        </summary>
        <AngelBudgetPanel scanBusy={busy} />
        <UpstoxComparisonPanel selected={selected} scanBusy={busy} now={now} />
      </details>
      <details className={card}>
        <summary className="cursor-pointer text-sm font-semibold">
          Optional rule-based paper journal
        </summary>
        <p className="mt-3 text-xs text-slate-400">
          These existing rules and published-fee estimates are separate from
          your manual trade plan. Manual quantities do not create journal
          entries.
        </p>
        <ScannerJournal
          selected={selected}
          context={
            snapshot && selected && !invalidated && !busy
              ? { ...snapshot, symbol: selected }
              : null
          }
          now={now}
          scanBusy={busy}
          recheck={() => void run(selected)}
        />
      </details>
      <details id="scanner-guide" className={card}>
        <summary className="font-semibold">
          Session guide &amp; ONGC practice demo
        </summary>
        <div className="mt-5 space-y-5">
          <section
            id="scanner-demo"
            className={`${card} scroll-mt-6 border-indigo-700`}
          >
            <h2 className="font-semibold">Practise first: ONGC demo mode</h2>
            <p className="mt-2 text-sm text-slate-300">
              Walk through fictional data verification, charges and a 3R entry.
              Practise stop-loss, target-hit and 30-minute time exits. Demo
              progress stays in memory; neither journal nor your three-stock
              study is changed. Use it when you have no open paper position to
              supervise.
            </p>
            <Link
              href="/market/demo"
              className="mt-3 inline-block rounded-xl bg-indigo-700 px-4 py-3 text-sm font-semibold"
            >
              Open ONGC practice demo
            </Link>
          </section>
          <section className={card}>
            <h2 className="font-semibold">
              Your three-share study stays separate
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              Scanner trades use their own paper journal below and never add to
              the study’s 100-trade / 50-session results. Continue the fixed
              study in{" "}
              <Link href="/signals" className="text-teal-300 underline">
                Practice
              </Link>
              . Scanner candidates outside that list are exploratory
              observations.
            </p>
            <p className="mt-2 text-xs text-slate-400">
              The shortlist uses the entered scenario. Before a paper entry, the
              scanner journal applies the remaining combined cash and loss
              limits across both journals. Study shares can only be entered in
              Practice.
            </p>
          </section>
          <ScannerMondayChecklist hasCandidate={Boolean(selected)} />
          <section className={card}>
            <h2 className="font-semibold">Cost headroom</h2>
            <p className="mt-2 text-sm text-slate-300">
              At a 3R price target, this budget permits total costs and reserves
              of at most {money(((config.value?.riskBudget || 0) * 1.8) / 4)} to
              meet net reward/risk 1.2 when the whole risk budget can be used.
              Whole shares, a later ask and the chart can reduce that allowance.
            </p>
            <p className="mt-2 text-xs text-slate-400">
              Each quantity uses the largest of your execution reserve, ₹5, two
              spreads × quantity and two ticks × quantity. Tax rounding stays at
              least ₹1. Purchase value is capped at ₹5,000; cash and all costs
              must fit ₹9,500. Costs stay inside the ₹50 planned-risk cap.
              Targets remain 3× the original chart stop distance; no chasing or
              moving the target.
            </p>
            <p className="mt-2 text-xs text-amber-200">
              One 3R entry per day across the shared account. No leverage or
              broker orders. Zero candidates is valid. Refresh other open app
              tabs before saving; old scanner versions cannot write the new
              backup format.
            </p>
            <Link
              href="/cash-plan"
              className="mt-3 inline-block text-sm text-teal-300 underline"
            >
              Read the active 3R rules and cost examples
            </Link>
          </section>
        </div>
      </details>
      <p className="text-xs text-slate-500">
        Market data and membership failures are shown explicitly. No bullish or
        bearish score is substituted for the fixed setup. Exported scans remain
        separate from study backups. No scanner orders or paper fills are
        recorded automatically.
      </p>
    </div>
  );
}

"use client";
import ScanRunStatus from "./ScanRunStatus";
import ReviewDataStatus from "@/components/ReviewDataStatus";
import CashActionNotice from "@/components/CashActionNotice";
import { cashDataProblem } from "@/lib/reviewDataStatus";
import Link from "@/components/WorkspaceLink";
import { OutcomeJournalLink } from "@/components/OutcomeJournal";
import ScanModeSwitch from "@/components/ScanModeSwitch";
import ManualTradePlan from "@/components/ManualTradePlan";
import { intradayPlanDetails } from "@/lib/planAssessment";
import { quoteProblem } from "@/lib/marketDataQuality";
import { reviewSnapshot } from "@/lib/reviewList";
import { useReviewList } from "@/hooks/useReviewList";
import MyReviewList from "@/components/MyReviewList";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getIndianMarketStatus, istDateKey } from "@/lib/marketHours";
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
import RadarResults from "@/components/RadarResults";
import AutoScanControl from "@/components/AutoScanControl";
import RadarPopup from "@/components/RadarPopup";
import { useForegroundScan } from "@/hooks/useForegroundScan";
import { radarCandidate } from "@/lib/stockRadar";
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
import {
  intradayWindow,
  intradayHours,
  type IntradayMode,
} from "@/lib/intradaySession";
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
function afternoonRows(snapshot: Snapshot, now: Date): ScanReportRow[] {
  return snapshot.universe.members.map((m) => {
    const quote = snapshot.data.quotes[m.symbol];
    const d = intradayPlanDetails(
      m.symbol,
      snapshot.data.candles[m.symbol] || [],
      snapshot.data.candles.NIFTY || [],
      quote,
      now,
      [
        ...(snapshot.data.errors[m.symbol] || []),
        ...(snapshot.data.errors.NIFTY || []),
        ...(snapshot.universe.asOf !== istDateKey(now)
          ? ["Universe verification is out of date."]
          : []),
      ],
      "AFTERNOON",
    );
    return {
      symbol: m.symbol,
      name: m.name,
      status: d.evidence.qualified ? "WATCH" : "UNAVAILABLE",
      reason: (
        d.evidence.reasons[0] ||
        "Afternoon paper pattern; review quote, quantity and costs."
      ).slice(0, 1000),
      price: quote?.price,
      exchangeTime: quote?.exchangeTime,
    };
  });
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
export default function IntradayWorkspace({
  mode = "INTRADAY",
}: {
  mode?: IntradayMode;
}) {
  const reportKey =
    mode === "AFTERNOON"
      ? "scanner_afternoon_last_report_v1"
      : SCANNER_REPORT_KEY;
  const reviewList = useReviewList(mode);
  const updateReviews = reviewList.update;
  const [values, setValues] = useState(
    Object.fromEntries(
      Object.entries(DEFAULT_SCAN_CONFIG).map(([k, v]) => [k, String(v)]),
    ),
  );
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [busy, setBusy] = useState(false),
    [waitingForFeed, setWaitingForFeed] = useState(false),
    [scanSummary, setScanSummary] = useState(""),
    [error, setError] = useState(""),
    [progress, setProgress] = useState<ScanProgress | null>(null),
    [now, setNow] = useState<Date | null>(null),
    [selected, setSelected] = useState(""),
    [savedReport, setSavedReport] = useState<ScanReport | null>(null),
    [storageMessage, setStorageMessage] = useState(""),
    [invalidated, setInvalidated] = useState("");
  const controller = useRef<AbortController | null>(null),
    mounted = useRef(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(reportKey);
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
      setNow(new Date());
      if (document.hidden || navigator.onLine === false) {
        controller.current?.abort();
        setInvalidated("Review paused. Recheck data before a new plan.");
      }
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("offline", hide);
    window.addEventListener("online", hide);
    window.addEventListener("focus", hide);
    return () => {
      mounted.current = false;
      controller.current?.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("offline", hide);
      window.removeEventListener("online", hide);
      window.removeEventListener("focus", hide);
    };
  }, []);
  const run = useCallback(
    async (symbol?: string) => {
      if (controller.current || document.hidden) return;
      const abort = new AbortController();
      controller.current = abort;
      setBusy(true);
      setError("");
      setProgress(null);
      setScanSummary("");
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
            config: { ...(config.value ?? DEFAULT_SCAN_CONFIG) },
          };
          const evaluatedAt = new Date();
          setSnapshot(next);
          setScanSummary(`${symbol ? "Share check" : "Full scan"} completed · ${symbols.length}/${symbols.length} shares checked. ${symbols.filter(s => result.errors[s]?.length || result.errors.NIFTY?.length || !result.quotes[s] || !result.candles[s]?.length).length} with data errors. WAIT and freshness checks still apply.`);
          if (!symbol && !previous)
            setTimeout(
              () =>
                document
                  .getElementById("scanner-results")
                  ?.scrollIntoView?.({ behavior: "smooth", block: "start" }),
              50,
            );
          if (symbol) setSelected(symbol);
          setNow(evaluatedAt);
          setInvalidated("");
          const report: ScanReport = {
            version: 1,
            completedAt: data.completedAt,
            rows:
              mode === "AFTERNOON"
                ? afternoonRows(next, evaluatedAt)
                : reportRows(next, evaluateSnapshot(next, evaluatedAt)),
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
                  mode,
                );
                return [
                  s,
                  reviewSnapshot(detail.plan, detail.candles, data.completedAt),
                ];
              }),
            ),
          );
          try {
            localStorage.setItem(reportKey, JSON.stringify(report));
            setStorageMessage("");
          } catch {
            setStorageMessage(
              "Results are visible, but this browser could not save them. Export the scan before leaving this page.",
            );
          }
        }
      } catch (e) {
        if (mounted.current) {
          setScanSummary("Scan incomplete · WAIT. No completed scan is available from this attempt.");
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
    [config, snapshot, updateReviews, mode, reportKey],
  );
  const autoScan = useForegroundScan({
    mode,
    busy,
    reviewing: !!selected,
    failed:
      !!error || (!!snapshot && Object.keys(snapshot.data.errors).length > 0),
    run: () => run(),
  });
  const results = useMemo(() => {
    if (!snapshot || !now || mode === "AFTERNOON") return [];
    return evaluateSnapshot(snapshot, now, [
      ...(busy
        ? ["Recheck in progress. Previous results are for reference only."]
        : []),
      ...(invalidated ? [invalidated] : []),
    ]);
  }, [snapshot, now, busy, invalidated, mode]);
  const rows = useMemo(
    () =>
      snapshot
        ? mode === "AFTERNOON"
          ? afternoonRows(snapshot, new Date(snapshot.data.completedAt))
          : reportRows(snapshot, results)
        : savedReport?.rows || [],
    [snapshot, results, savedReport, mode],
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
                  ...(snapshot.universe.asOf !==
                  istDateKey(new Date(snapshot.data.completedAt))
                    ? ["Universe verification is out of date."]
                    : []),
                ],
                mode,
              ),
            ]),
          )
        : {},
    [snapshot, mode],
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
  const candidates = useMemo(() => {
    if (!snapshot || !now || busy || invalidated) return [];
    return Object.values(planDetails).flatMap((d) => {
      const c = radarCandidate(
        d.plan,
        d.evidence,
        d.plan ? snapshot.data.quotes[d.plan.symbol] : undefined,
        now,
      );
      return c ? [c] : [];
    });
  }, [snapshot, now, busy, invalidated, planDetails]);
  const radarRows = rows.map((row) => {
    const d = planDetails[row.symbol],
      c = candidates.find((c) => c.symbol === row.symbol);
    const earlier =
      d &&
      snapshot &&
      now &&
      !busy &&
      !invalidated &&
      intradayWindow(mode, now) &&
      Date.parse(d.evidence.expiresAt || "") > now.getTime()
        ? radarCandidate(
            d.plan,
            d.evidence,
            snapshot.data.quotes[row.symbol],
            new Date(snapshot.data.completedAt),
          )
        : null;
    const dataProblem =
      !snapshot ||
      !!invalidated ||
      (snapshot.data.errors[row.symbol] || []).length > 0 ||
      (snapshot.data.errors.NIFTY || []).length > 0 ||
      !d?.plan ||
      (!!now && !!quoteProblem(snapshot.data.quotes[row.symbol], now));
    return {
      ...row,
      time: row.exchangeTime,
      levels: d?.plan,
      direction: c
        ? c.side
        : earlier
          ? earlier.side
          : dataProblem
            ? ("DATA" as const)
            : ("WAIT" as const),
      needsRecheck: !c && !!earlier,
      failedSetup: !!now && intradayWindow(mode, now) && !dataProblem && !d?.evidence.dataProblem && d?.evidence.qualified===false,
      reason:
        c?.reason ||
        (earlier
          ? "Earlier pattern · quote expired. Open the plan and refresh its data; do not use the old price."
          : "") ||
        (dataProblem
          ? d?.evidence.reasons[0] ||
            "Recheck this share to load fresh chart and quote data."
          : d?.evidence.reasons[0] ||
            "Pattern found earlier. Recheck the price, spread and validity."),
    };
  });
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
  return (
    <div className="space-y-5 pb-12">
      <ScanModeSwitch mode="intraday" />
      {!selected && (
        <ReviewDataStatus
          label="Latest scan data"
          now={now || undefined}
          feedTime={Object.values(snapshot?.data.quotes || {})[0]?.exchangeTime}
          receivedAt={
            Object.values(snapshot?.data.quotes || {})[0]?.lastUpdated
          }
          candleTime={snapshot?.data.candles.NIFTY?.at(-1)?.time}
          completedAt={snapshot?.data.completedAt}
          master={Object.values(snapshot?.data.quotes || {})[0]?.master}
          problem={
            invalidated ||
            (!snapshot
              ? "Run a scan, then select a share to review its data."
              : busy
                ? "Review in progress."
                : cashDataProblem(
                    Object.values(snapshot.data.quotes)[0],
                    now || new Date(0),
                  ))
          }
          onRecheck={() => void run()}
          disabled={busy}
        />
      )}
      <nav aria-label="Intraday session" className="grid grid-cols-2 gap-2">
        {(
          [
            ["INTRADAY", "Morning", "/market"],
            ["AFTERNOON", "Afternoon · Paper", "/market/afternoon"],
          ] as const
        ).map(([key, label, href]) => (
          <Link
            key={key}
            href={href}
            aria-current={mode === key ? "page" : undefined}
            className={`rounded-xl border px-3 py-3 text-center text-sm ${mode === key ? "border-teal-500 bg-teal-950 text-teal-100" : "border-slate-700 text-slate-300"}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      {mode === "AFTERNOON" && (
        <p className="rounded-xl border border-amber-800/60 p-3 text-sm text-amber-200">
          Afternoon paper test · 13:00–14:45 IST. Same chart rules, separately
          tracked; performance is not yet validated. Review same-day exits
          yourself. No broker orders or automatic fills.
        </p>
      )}
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs text-teal-200">Paper research · Nifty 50</p>
          <h1 className="mt-1 text-2xl font-semibold">Find your next setup</h1>
          <p className="mt-2 text-sm text-slate-400">
            Scan → review the reason → check chart & costs.
          </p>
        </div>
      </header>
      {!selected && (
        <RadarPopup candidates={candidates} open={openManualPlan} />
      )}
      <div hidden={!!selected} className="space-y-4">
        <section id="scanner-run" className={card}>
          <h2 className="text-lg font-semibold">Scan the market</h2>

          {config.error && (
            <p role="alert" className="mt-2 text-sm text-amber-200">
              Market scan available. The optional sizing example uses defaults until you fix these settings. {config.error}
            </p>
          )}
          <p className="mt-1 text-xs text-teal-200">
            {now
              ? getIndianMarketStatus(now).replaceAll("_", " ")
              : "Checking session…"}{" "}
            · shortlist window {intradayHours(mode)} IST
          </p>
          <p className="mt-2 text-sm text-slate-300">
            Find Buy and Short patterns. Keep this tab visible until the scan
            finishes.
          </p>
          <p className="mt-2 text-xs text-slate-400">
            Quotes expire after 30 seconds. A row stays visible when it needs a
            recheck.
          </p>
          {now && !intradayWindow(mode, now) && (
            <p className="mt-3 rounded-xl border border-amber-800/50 bg-amber-950/20 px-3 py-2 text-xs text-amber-200">
              Outside this strategy’s {intradayHours(mode)} entry window. Feed
              checks are still available; no new candidate alerts will appear.
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              className={button}
              disabled={busy}
              onClick={() => void run()}
            >
              {busy
                ? "Scanning…"
                : now && intradayWindow(mode, now)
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
          <ScanRunStatus busy={busy} summary={scanSummary} progress={waitingForFeed ? "Waiting for another tracker tab to finish…" : progress ? `${progress.stage === "CANDLES" ? "Candle history" : "Quote requests checked"}: ${progress.done} / ${progress.total}` : "Loading the verified Nifty 50 list…"}/>
          {error && (
            <p role="alert" className="mt-3 text-sm text-amber-200">
              {error}
            </p>
          )}
          <details className="mt-4 border-t border-slate-800 pt-3">
            <summary className="cursor-pointer text-xs text-slate-400">
              Scan details & export
            </summary>
            <div className="mt-3 space-y-3">
              <button
                className="text-sm text-teal-300 underline disabled:opacity-40"
                disabled={!snapshot || busy}
                onClick={exportScan}
              >
                Export scan snapshot
              </button>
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
                  . Last fetch completed{" "}
                  {displayTime(snapshot.data.completedAt)}. Rechecks refresh one
                  stock and NIFTY only; other rows keep their original
                  timestamps.
                </p>
              )}{" "}
            </div>
          </details>
          <AutoScanControl
            mode={mode}
            enabled={autoScan.enabled}
            status={autoScan.status}
            toggle={autoScan.setEnabled}
          />
        </section>
        <details className="scanner-card">
          <summary className="cursor-pointer text-sm font-semibold">
            My review list · {reviewList.items.length}/5 saved
          </summary>
          <MyReviewList
            mode={mode}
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
        </details>
        <RadarResults
          rows={radarRows}
          saved={!snapshot && Boolean(savedReport)}
          busy={busy}
          completedAt={snapshot?.data.completedAt || savedReport?.completedAt}
          open={openManualPlan}
          save={reviewList.ready ? saveReview : undefined}
          savedSymbols={reviewList.items.map((i) => i.symbol)}
        />
      </div>
      {selected && (
        <section id="manual-trade-plan" className="scanner-card scroll-mt-28">
          <button
            className="mb-3 min-h-11 text-sm text-teal-200"
            onClick={() => {
              setSelected("");
              window.scrollTo({ top: 0 });
            }}
          >
            ← Back to radar
          </button>
          <h2 className="text-xl font-semibold">Review {selected}</h2>
          <CashActionNotice symbol={selected} />
          {autoScan.enabled && (
            <p className="mt-2 text-xs text-slate-400">
              Auto scan is paused while you review. Return to radar to resume.
            </p>
          )}
          <div className="mb-4 flex flex-wrap gap-2">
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
          </div>
          {referencePlan ? (
            <ManualTradePlan
              key={`${selected}:${referencePlan.side}:${referencePlan.asOf}:${referencePlan.entry}:${referencePlan.stop}:${referencePlan.target}`}
              plan={referencePlan}
              onRecheck={() => void run(selected)}
              rechecking={busy}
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
        </section>
      )}
      {storageMessage && (
        <p role="status" className="text-sm text-amber-200">
          {storageMessage}
        </p>
      )}
      {mode === "INTRADAY" && (
        <details className="scanner-card">
          <summary className="cursor-pointer text-sm font-semibold">
            More tools & paper journal
          </summary>
          <div className="mt-4 space-y-4">
            <details id="scanner-budget" className={card}>
              <summary className="text-sm font-semibold">
                Optional journal: budget and cost assumptions{" "}
                <span className="mt-1 block font-normal text-slate-400">
                  ₹{values.riskBudget} total risk · ₹{values.cash} available
                  cash · review or adjust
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
                      min={
                        key === "slippage"
                          ? 5
                          : key === "roundingReserve"
                            ? 1
                            : 0
                      }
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
                unverified. Keep realistic reserves. A valid result may contain
                zero candidates.
              </p>
            </details>
            <details id="scanner-feed-tools" className={card}>
              <summary className="cursor-pointer text-sm font-semibold">
                Feed connection &amp; comparison tools
              </summary>
              <AngelBudgetPanel scanBusy={busy} />
              <UpstoxComparisonPanel
                selected={selected}
                scanBusy={busy}
                now={now}
              />
            </details>
            <details className={card}>
              <summary className="cursor-pointer text-sm font-semibold">
                Optional rule-based paper journal
              </summary>
              <p className="mt-3 text-xs text-slate-400">
                These existing rules and published-fee estimates are separate
                from your manual trade plan. Manual quantities do not create
                journal entries.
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
                  <h2 className="font-semibold">
                    Practise first: ONGC demo mode
                  </h2>
                  <p className="mt-2 text-sm text-slate-300">
                    Walk through fictional data verification, charges and a 3R
                    entry. Practise stop-loss, target-hit and 30-minute time
                    exits. Demo progress stays in memory; neither journal nor
                    your three-stock study is changed. Use it when you have no
                    open paper position to supervise.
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
                    Scanner trades use their own paper journal below and never
                    add to the study’s 100-trade / 50-session results. Continue
                    the fixed study in{" "}
                    <Link href="/signals" className="text-teal-300 underline">
                      Practice
                    </Link>
                    . Scanner candidates outside that list are exploratory
                    observations.
                  </p>
                  <p className="mt-2 text-xs text-slate-400">
                    The shortlist uses the entered scenario. Before a paper
                    entry, the scanner journal applies the remaining combined
                    cash and loss limits across both journals. Study shares can
                    only be entered in Practice.
                  </p>
                </section>
                <ScannerMondayChecklist hasCandidate={Boolean(selected)} />
                <section className={card}>
                  <h2 className="font-semibold">Cost headroom</h2>
                  <p className="mt-2 text-sm text-slate-300">
                    At a 3R price target, this budget permits total costs and
                    reserves of at most{" "}
                    {money(((config.value?.riskBudget || 0) * 1.8) / 4)} to meet
                    net reward/risk 1.2 when the whole risk budget can be used.
                    Whole shares, a later ask and the chart can reduce that
                    allowance.
                  </p>
                  <p className="mt-2 text-xs text-slate-400">
                    Each quantity uses the largest of your execution reserve,
                    ₹5, two spreads × quantity and two ticks × quantity. Tax
                    rounding stays at least ₹1. Purchase value is capped at
                    ₹5,000; cash and all costs must fit ₹9,500. Costs stay
                    inside the ₹50 planned-risk cap. Targets remain 3× the
                    original chart stop distance; no chasing or moving the
                    target.
                  </p>
                  <p className="mt-2 text-xs text-amber-200">
                    One 3R entry per day across the shared account. No leverage
                    or broker orders. Zero candidates is valid. Refresh other
                    open app tabs before saving; old scanner versions cannot
                    write the new backup format.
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
          </div>
        </details>
      )}
      <OutcomeJournalLink mode={mode} />
      {mode === "AFTERNOON" && (
        <details className="scanner-card">
          <summary className="cursor-pointer text-sm">Feed connection</summary>
          <AngelBudgetPanel scanBusy={busy} />
        </details>
      )}
      <p className="text-xs text-slate-500">
        Market data and membership failures are shown explicitly. No bullish or
        bearish score is substituted for the fixed setup. Exported scans remain
        separate from study backups. No scanner orders or paper fills are
        recorded automatically.
      </p>
    </div>
  );
}

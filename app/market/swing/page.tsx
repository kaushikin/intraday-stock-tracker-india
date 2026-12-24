"use client";
import ScanRunStatus from "@/components/ScanRunStatus";
import ReviewDataStatus from "@/components/ReviewDataStatus";
import { cashDataProblem } from "@/lib/reviewDataStatus";
import { useEffect, useMemo, useRef, useState } from "react";
import AutoScanControl from "@/components/AutoScanControl";
import RadarResults from "@/components/RadarResults";
import { OutcomeJournalLink } from "@/components/OutcomeJournal";
import RadarPopup from "@/components/RadarPopup";
import { useForegroundScan } from "@/hooks/useForegroundScan";
import { radarCandidate } from "@/lib/stockRadar";
import ScanModeSwitch from "@/components/ScanModeSwitch";
import ManualTradePlan from "@/components/ManualTradePlan";
import { validManualPlan } from "@/lib/manualTradePlan";
import { swingEvidence } from "@/lib/planAssessment";
import { reviewSnapshot } from "@/lib/reviewList";
import { useReviewList } from "@/hooks/useReviewList";
import MyReviewList from "@/components/MyReviewList";
import { runScannerFeed } from "@/lib/candleFeedLock";
import {
  fetchSwingScan,
  fetchSwingRadarQuotes,
  fetchSwingQuote,
  recheckSwing,
  type SwingScan,
} from "@/lib/swingFeed";
import {
  reviewSwingQuote,
  type SwingResult,
  type SwingPlan,
} from "@/lib/swingStrategy";
import { useSwingBook } from "@/hooks/useSwingBook";
import {
  closeSwingPosition,
  evidenceIssues,
  mergeSwingBooks,
  openSwingPosition,
  parseSwingBook,
  SWING_BOOK_KEY,
  swingAccount,
  swingEntryIssues,
  swingExitFees,
  swingStats,
  type SwingEvidence,
  type SwingPosition,
  type SwingBook,
} from "@/lib/swingJournal";
import { DELIVERY_SCHEDULE } from "@/lib/deliveryCharges";
import { positionPL, type ExitReason } from "@/lib/paperBook";
import { istDateKey } from "@/lib/marketHours";
import { quoteProblem } from "@/lib/marketDataQuality";
import type { PriceData } from "@/contexts/AppContext";

const input =
  "mt-1 w-full rounded-xl border border-slate-600 bg-slate-950 px-3 py-3 text-sm text-white";
const money = (n: number) => `₹${n.toFixed(2)}`;
const labels = {
  WATCH: "Watch",
  REVIEW: "Ready for review",
  SKIP: "Skip",
  DATA: "Needs data",
};
const order = { REVIEW: 0, WATCH: 1, SKIP: 2, DATA: 3 };
const REPORT = "swing_scan_report_v1";
const blank = () => ({
  brokerPrice: "",
  brokerClose: "",
  feeStop: "",
  feeTarget: "",
  eventsClear: false,
  historyChecked: false,
  notes: "",
});
function download(name: string, text: string, type = "application/json") {
  const url = URL.createObjectURL(new Blob([text], { type })),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function NumberField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block text-sm text-slate-300">
      {label}
      <input
        className={input}
        type="number"
        min="0"
        step="0.01"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
function Plan({ plan }: { plan: SwingPlan }) {
  return (
    <div className="mt-4 rounded-xl border border-slate-700 p-4">
      <dl className="grid grid-cols-2 gap-4 text-sm">
        {[
          ["Entry", money(plan.entry)],
          ["Shares", String(plan.quantity)],
          ["Cash including reserves", money(plan.cashRequired)],
          ["Planned loss at stop", money(plan.risk)],
          ["Net target reward", money(plan.reward)],
          ["Net reward / risk", `${plan.netRR.toFixed(2)}×`],
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-slate-400">{k}</dt>
            <dd className="mt-1 font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      <details className="mt-4 border-t border-slate-700 pt-3">
        <summary className="cursor-pointer text-sm text-teal-200">
          Delivery charges & reserves
        </summary>
        <p className="mt-2 text-xs text-slate-400">
          One buy and one delivery sell; standard published tariff, not your
          contract note.
        </p>
        <dl className="mt-3 space-y-2 text-sm">
          {[
            ["Brokerage (buy + sell)", plan.atTarget.brokerage],
            ["STT (buy + sell)", plan.atTarget.stt],
            ["Stamp duty (buy)", plan.atTarget.stamp],
            [
              "Exchange, SEBI and IPFT",
              plan.atTarget.exchange + plan.atTarget.sebi + plan.atTarget.ipft,
            ],
            ["GST on trading charges", plan.atTarget.gst],
            [
              "DP + GST on delivery sell",
              plan.atTarget.dp + plan.atTarget.dpGST,
            ],
            ["Total at stop", plan.atStop.total],
            ["Total at target", plan.atTarget.total],
            ["Extra account charges", plan.extraCharges],
            ["Tax rounding reserve", 1],
            ["Execution reserve", plan.reserve],
          ].map(([k, v]) => (
            <div key={String(k)} className="flex justify-between gap-3">
              <dt>{k}</dt>
              <dd className="shrink-0">{money(Number(v))}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-slate-400">
          Planning uses the larger of stop/target charges. Overnight gaps can
          exceed planned loss. Early same-day exits use intraday charges in the
          journal.
        </p>
        <a
          href={DELIVERY_SCHEDULE.source}
          target="_blank"
          rel="noreferrer"
          className="mt-2 block text-sm text-teal-200 underline"
        >
          Published Angel One charges
        </a>
      </details>
    </div>
  );
}

export default function SwingPage() {
  const reviewList = useReviewList("SWING");
  const journal = useSwingBook();
  const [scan, setScan] = useState<SwingScan | null>(null),
    [saved, setSaved] = useState(false),
    [selected, setSelected] = useState("");
  const [quotes, setQuotes] = useState<Record<string, PriceData>>({}),
    [clock, setClock] = useState<Date | null>(null),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState(""),
    [scanSummary, setScanSummary] = useState(""),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [form, setForm] = useState(blank),
    [extra, setExtra] = useState("0"),
    [incoming, setIncoming] = useState<SwingBook | null>(null);
  const controller = useRef<AbortController | null>(null),
    writing = useRef(false);
  useEffect(() => {
    setClock(new Date());
    const timer = setInterval(() => setClock(new Date()), 5000);
    try {
      const raw = localStorage.getItem(REPORT);
      if (raw) {
        const value = JSON.parse(raw);
        if (
          value?.universe?.members?.length === 50 &&
          Array.isArray(value.results) &&
          value.results.length === 50 &&
          value.results.every(
            (r: SwingResult) =>
              typeof r.symbol === "string" &&
              Array.isArray(r.reasons) &&
              Array.isArray(r.passed) &&
              r.status in labels,
          )
        ) {
          setScan(value);
          setSaved(true);
        }
      }
    } catch {
      setError(
        "Saved scan could not be read. Your paper journal is separate; run a new scan.",
      );
    }
    const hide = () => {
      setClock(new Date());
      if (document.hidden || navigator.onLine === false) {
        controller.current?.abort();
        setQuotes({});
      }
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("offline", hide);
    window.addEventListener("online", hide);
    window.addEventListener("focus", hide);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("offline", hide);
      window.removeEventListener("online", hide);
      window.removeEventListener("focus", hide);
      controller.current?.abort();
    };
  }, []);
  const now = clock || new Date(0),
    account = swingAccount(journal.book, journal.other, now),
    stats = swingStats(journal.book);
  const savedItem = reviewList.items.find((i) => i.symbol === selected);
  const currentResult = scan?.results.find((r) => r.symbol === selected);
  const result =
      currentResult ||
      (savedItem?.snapshot
        ? ({
            symbol: selected,
            status: "DATA" as const,
            reasons: ["Saved chart reference. Recheck this share."],
            passed: [],
            reviewPlan: savedItem.snapshot.plan,
            chart: savedItem.snapshot.candles,
          } as SwingResult)
        : undefined),
    setup = result?.setup;
  const review =
    setup && !saved && clock
      ? reviewSwingQuote(
          setup,
          quotes[selected],
          now,
          account.riskBudget,
          account.availableCapital,
          Number(extra),
        )
      : null;
  const evidence: SwingEvidence = {
    ...form,
    brokerPrice: Number(form.brokerPrice),
    brokerClose: Number(form.brokerClose),
    feeStop: Number(form.feeStop),
    feeTarget: Number(form.feeTarget),
  };
  const blocked = [
    ...(!journal.ready || !journal.otherReady
      ? ["Journals must be readable before entry."]
      : []),
    ...swingEntryIssues(journal.book, journal.other, now),
    ...(result?.status === "SKIP" || result?.status === "DATA"
      ? result.reasons
      : []),
    ...(saved ? ["Saved scan is reference only. Recheck this share."] : []),
    ...(review?.reasons || ["Recheck daily data and the current quote."]),
    ...(setup
      ? evidenceIssues(setup, quotes[selected], review?.plan, evidence)
      : []),
  ];
  const rows = (scan?.results || []).map((r) => {
    if (r.setup && clock && r.setup.validOn < istDateKey(now))
      return {
        ...r,
        status: "SKIP" as const,
        reasons: [
          `Setup expired after ${r.setup.validOn}. Run a new daily scan.`,
          ...r.reasons,
        ],
      };
    if (
      r.status === "WATCH" &&
      r.setup &&
      !saved &&
      clock &&
      quotes[r.symbol]
    ) {
      const q = reviewSwingQuote(
        r.setup,
        quotes[r.symbol],
        now,
        account.riskBudget,
        account.availableCapital,
      );
      if (q.allowed)
        return {
          ...r,
          status: "REVIEW" as const,
          reasons: [
            "Current setup, quote and estimated budget pass. Event, chart and fee verification still required.",
          ],
        };
    }
    return r;
  });
  const candidates = useMemo(() => {
    if (!scan || saved || busy || !clock) return [];
    return scan.results.flatMap((r) => {
      const c = radarCandidate(
        r.reviewPlan,
        swingEvidence(r, scan.checkedAt),
        quotes[r.symbol],
        clock,
      );
      return c ? [c] : [];
    });
  }, [scan, saved, busy, clock, quotes]);
  const autoScan = useForegroundScan({
    mode: "SWING",
    busy,
    reviewing: !!selected,
    failed: !!error || !!scan?.results.some((r) => r.status === "DATA"),
    run: () => run(),
  });
  const radarRows = rows.map((r) => ({
    symbol: r.symbol,
    name:
      scan?.universe.members.find((m) => m.symbol === r.symbol)?.name ||
      r.symbol,
    price: quotes[r.symbol]?.price || r.close,
    time: quotes[r.symbol]?.exchangeTime,
    levels: r.reviewPlan,
    direction: candidates.some((c) => c.symbol === r.symbol)
      ? ("BUY" as const)
      : r.status === "DATA" ||
          saved ||
          (!!r.setup && !!quoteProblem(quotes[r.symbol], now))
        ? ("DATA" as const)
        : ("WAIT" as const),
    reason:
      candidates.find((c) => c.symbol === r.symbol)?.reason ||
      (r.setup
        ? `Daily pattern: ${r.reasons[0] || "Review its trigger and validity."} Recheck the current quote before use.`
        : r.reasons[0] || "No current daily pattern."),
  }));
  async function run(symbol?: string) {
    if (controller.current || writing.current || document.hidden) return;
    const ac = new AbortController();
    controller.current = ac;
    setBusy(true);
    setError("");
    setMessage("");
    setScanSummary("");
    setProgress("Waiting for another tracker tab to finish…");
    if (symbol)
      setQuotes((q) => {
        const next = { ...q };
        delete next[symbol];
        return next;
      });
    else {
      setSaved(!!scan);
      setQuotes({});
      setSelected("");
      setForm(blank());
    }
    try {
      await runScannerFeed(ac.signal, async () => {
        setProgress(symbol ? `Rechecking ${symbol}…` : "Loading daily Nifty data…");
        if (symbol) {
          const value = await recheckSwing(symbol, ac.signal);
          ac.signal.throwIfAborted();
          setScan((old) =>
            old
              ? {
                  ...old,
                  universe: value.universe,
                  results: old.results.some((r) => r.symbol === symbol)
                    ? old.results.map((r) =>
                        r.symbol === symbol ? value.result : r,
                      )
                    : [...old.results, value.result],
                  checkedAt: new Date().toISOString(),
                }
              : {
                  universe: value.universe,
                  results: [value.result],
                  checkedAt: new Date().toISOString(),
                },
          );
          await reviewList.update({
            [symbol]: reviewSnapshot(
              value.result.reviewPlan,
              value.result.chart || [],
              new Date().toISOString(),
            ),
          });
          ac.signal.throwIfAborted();
          setQuotes((q) => ({ ...q, [symbol]: value.quote }));
          // Only this selected share is now current. Other saved rows cannot authorize an entry.
          setSaved(false);
          setSelected(symbol);
          setMessage(
            `${symbol} daily data and quote refreshed. No entry recorded.`,
          );
        } else {
          const value = await fetchSwingScan(ac.signal, (n) =>
            setProgress(`Daily history: ${n} / 50`),
          );
          ac.signal.throwIfAborted();
          const patternSymbols = value.results
            .filter((r) => r.setup?.validOn === istDateKey())
            .map((r) => r.symbol);
          setProgress(`Daily history: ${value.results.length} / ${value.universe.members.length}. Checking quotes for ${patternSymbols.length} current patterns…`);
          const freshQuotes = await fetchSwingRadarQuotes(
            patternSymbols,
            ac.signal,
          );
          ac.signal.throwIfAborted();
          setScanSummary(`Full scan completed · ${value.results.length}/${value.universe.members.length} shares checked. ${value.results.filter(r=>r.status === "DATA").length} with data errors. WAIT and freshness checks still apply.`);
          setQuotes(freshQuotes);
          setScan(value);
          if (!scan)
            setTimeout(
              () =>
                document
                  .getElementById("swing-results")
                  ?.scrollIntoView?.({ behavior: "smooth", block: "start" }),
              50,
            );
          await reviewList.update(
            Object.fromEntries(
              value.results.map((r) => [
                r.symbol,
                reviewSnapshot(r.reviewPlan, r.chart || [], value.checkedAt),
              ]),
            ),
          );
          setSaved(false);
          try {
            localStorage.setItem(REPORT, JSON.stringify(value));
          } catch {
            setMessage(
              "Scan is visible, but saving the report failed. Export it before leaving.",
            );
          }
        }
      });
      if (symbol) setScanSummary("Share check completed · 1/1 share checked. WAIT and data warnings still apply.");
      setClock(new Date());
    } catch (e) {
      setScanSummary("Scan incomplete · WAIT. No completed scan is available from this attempt.");
      setError(
        ac.signal.aborted
          ? "Scan stopped. Previous rows remain for reference."
          : e instanceof Error
            ? e.message
            : "Scan failed.",
      );
      if (!symbol) setSaved(true);
    } finally {
      controller.current = null;
      setBusy(false);
    }
  }
  async function action(fn: () => Promise<void>, success: string) {
    if (writing.current || controller.current) return;
    writing.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await fn();
      setMessage(success);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed.");
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  function choose(symbol: string) {
    setSelected(symbol);
    setForm(blank());
    setExtra("0");
    setMessage("");
    setTimeout(
      () =>
        document
          .getElementById("swing-review")
          ?.scrollIntoView?.({ behavior: "smooth", block: "start" }),
      50,
    );
  }
  function saveReview(symbol: string) {
    const r = scan?.results.find((x) => x.symbol === symbol);
    void reviewList.save(
      symbol,
      scan?.universe.members.find((m) => m.symbol === symbol)?.name || symbol,
      r && scan
        ? reviewSnapshot(r.reviewPlan, r.chart || [], scan.checkedAt)
        : undefined,
    );
  }
  return (
    <div className="space-y-5 pb-12">
      <ScanModeSwitch mode="swing" />
      {!selected && (
        <ReviewDataStatus
          label="Latest swing scan data"
          now={now}
          feedTime={Object.values(quotes)[0]?.exchangeTime}
          receivedAt={Object.values(quotes)[0]?.lastUpdated}
          candleTime={
            scan?.results.find((r) => r.chart?.length)?.chart?.at(-1)?.time
          }
          daily
          master={Object.values(quotes)[0]?.master}
          completedAt={scan?.checkedAt}
          problem={
            saved
              ? "Saved reference. Recheck data."
              : busy
                ? "Review in progress."
                : cashDataProblem(Object.values(quotes)[0], now)
          }
          onRecheck={() => void run()}
          disabled={busy}
        />
      )}
      <OutcomeJournalLink mode="SWING" />
      <header>
        <p className="text-xs text-teal-200">
          Paper research · delivery buys only
        </p>
        <h1 className="mt-1 text-2xl font-semibold">
          Swing · 3–5 trading days
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          1. Scan shares → 2. Review a plan → 3. Check costs before a paper entry.
        </p>
      </header>
      {!selected && <RadarPopup candidates={candidates} open={choose} />}
      {(error || journal.error) && (
        <p
          role="alert"
          className="rounded-xl border border-red-800 bg-red-950/30 p-4 text-sm text-red-200"
        >
          {error || journal.error}
        </p>
      )}
      {message && (
        <p role="status" className="text-sm text-teal-200">
          {message}
        </p>
      )}
      <div hidden={!!selected} className="space-y-4">
        <section className="scanner-card">
          <h2 className="text-xl font-semibold">Scan daily setups</h2>
          <p className="mt-2 text-teal-200">{busy ? "Scanning · Keep this page open" : saved ? "Saved results · Recheck before using a price" : scan ? "Open a plan to check its price and risk. WAIT means skip the entry." : "Start here · Look for a setup in the Nifty 50"}</p>
          <p className="mt-2 text-sm text-slate-300">
            Nifty 50 · long cash shares · no leverage. Today’s daily candle is
            used only after 4 PM IST.
          </p>
          <p className="mt-2 text-xs text-slate-400">
            Keep this tab visible for this scan. To close the app while it runs, choose Swing scan in <a className="underline text-teal-200" href="/niftydesk/research">Server scans</a> instead.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              className="scanner-primary"
              disabled={busy || !clock}
              onClick={() => void run()}
            >
              {busy ? progress || "Working…" : "Scan swing setups"}
            </button>
            {controller.current && (
              <button
                className="rounded-xl border border-slate-600 px-4 py-3 text-sm"
                onClick={() => controller.current?.abort()}
              >
                Cancel scan
              </button>
            )}
          </div>
          <ScanRunStatus busy={busy && !!controller.current} progress={progress} summary={scanSummary}/>
          <p className="mt-3 text-sm text-slate-400">
            Viewing a plan never records a trade. The paper journal checks your risk limits separately.
          </p>
          <AutoScanControl
            mode="SWING"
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
            mode="SWING"
            items={reviewList.items}
            busy={busy}
            error={reviewList.error}
            message={reviewList.message}
            open={choose}
            recheck={(symbol) => {
              choose(symbol);
              void run(symbol);
            }}
            remove={(symbol) => void reviewList.remove(symbol)}
          />
        </details>
        <RadarResults
          rows={radarRows}
          busy={busy}
          saved={saved}
          completedAt={scan?.checkedAt}
          open={choose}
          save={reviewList.ready ? saveReview : undefined}
          savedSymbols={reviewList.items.map((i) => i.symbol)}
          swing
        />
      </div>
      {selected && (
        <section id="swing-review" className="scanner-card scroll-mt-28">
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
          <div className="mt-3 rounded-xl bg-slate-900 p-4" role="status">
            {busy ? "Checking data…" : !clock || !setup || blocked.length ?
              <><strong className="text-amber-200">WAIT · No paper entry</strong><p className="mt-1 text-sm">{blocked[0] || "Recheck daily data and the quote."}</p></> :
              <strong className="text-teal-200">Checks passed · Review the paper entry below</strong>}
          </div>
          {autoScan.enabled && (
            <p className="mt-2 text-xs text-slate-400">
              Auto scan is paused while you review. Return to radar to resume.
            </p>
          )}
          <p className="mt-2 text-sm text-slate-300">
            Events and corporate actions are not automatically verified. Use the
            broker chart and official filings before entry.
          </p>
          <button
            className="mr-2 mt-4 min-h-11 rounded-xl border border-slate-600 px-3 text-sm disabled:opacity-50"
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
            Recheck daily data & quote
          </button>
          {quotes[selected] && (
            <p className="mt-2 text-xs text-slate-400">
              Last price {money(quotes[selected].price)} · exchange{" "}
              {new Date(quotes[selected].exchangeTime || "").toLocaleTimeString(
                "en-IN",
                { timeZone: "Asia/Kolkata" },
              )}{" "}
              IST. Quote expires after 30 seconds.
            </p>
          )}
          {validManualPlan(result?.reviewPlan) ? (
            <ManualTradePlan
              key={`${selected}:${result!.reviewPlan!.asOf}:${result!.reviewPlan!.entry}:${result!.reviewPlan!.stop}:${result!.reviewPlan!.target}`}
              plan={result!.reviewPlan!}
              onRecheck={() => void run(selected)}
              rechecking={busy}
              referenceOnly={
                saved || busy || !clock || !currentResult || !quotes[selected]
              }
              candles={result!.chart}
              evidence={
                currentResult && scan
                  ? swingEvidence(currentResult, scan.checkedAt)
                  : undefined
              }
              quote={quotes[selected]}
              now={now}
            />
          ) : (
            <p className="mt-4 text-sm text-amber-200">
              Recheck this share to prepare chart levels. A data problem must be
              resolved before a plan can be shown.
            </p>
          )}
          <details className="mt-5 rounded-xl border border-slate-700 p-4">
            <summary className="cursor-pointer text-sm font-semibold">
              Paper entry · Review all checks
            </summary>
            <p className="mt-3 text-xs text-slate-400">
              This older journal keeps its original sizing and published-fee
              rules. The manual plan above does not change or create its trades.
            </p>
            {setup && (
              <p className="mt-4 text-sm">
                Entry trigger {money(setup.trigger)} · stop {money(setup.stop)}{" "}
                · target {money(setup.target)} · valid {setup.validOn} only.
              </p>
            )}
            {review?.plan ? (
              <Plan plan={review.plan} />
            ) : (
              result?.plan && (
                <>
                  <p className="mt-4 text-xs text-amber-200">
                    Planning example at the trigger; not a current entry.
                  </p>
                  <Plan plan={result.plan} />
                </>
              )
            )}
            {setup && (
              <details
                className="mt-4 rounded-xl border border-slate-700 p-4"
                open
              >
                <summary className="cursor-pointer font-semibold">
                  Broker, event and fee checks
                </summary>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <NumberField
                    label="Broker current share price (₹)"
                    value={form.brokerPrice}
                    onChange={(v) => setForm((f) => ({ ...f, brokerPrice: v }))}
                  />
                  <NumberField
                    label={`Broker daily close for ${setup.day} (₹)`}
                    value={form.brokerClose}
                    onChange={(v) => setForm((f) => ({ ...f, brokerClose: v }))}
                  />
                  <NumberField
                    label="Broker total delivery charges at stop (₹)"
                    value={form.feeStop}
                    onChange={(v) => setForm((f) => ({ ...f, feeStop: v }))}
                  />
                  <NumberField
                    label="Broker total delivery charges at target (₹)"
                    value={form.feeTarget}
                    onChange={(v) => setForm((f) => ({ ...f, feeTarget: v }))}
                  />
                  <NumberField
                    label="Extra round-trip account charges (₹)"
                    value={extra}
                    onChange={setExtra}
                  />
                </div>
                <p className="mt-3 text-xs text-slate-400">
                  Use Equity → Delivery → NSE in the broker calculator, and
                  include DP charges if excluded there. Do not copy the app’s
                  numbers as independent verification.
                </p>
                <a
                  className="mt-2 block text-sm text-teal-200 underline"
                  href="https://www.nseindia.in/companies-listing/corporate-filings-event-calendar"
                  target="_blank"
                  rel="noreferrer"
                >
                  Open NSE event calendar
                </a>
                <label className="mt-4 flex gap-3 text-sm">
                  <input
                    type="checkbox"
                    checked={form.eventsClear}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, eventsClear: e.target.checked }))
                    }
                  />
                  I checked announced results/events through day 5; no known
                  event conflicts with this plan.
                </label>
                <label className="mt-3 flex gap-3 text-sm">
                  <input
                    type="checkbox"
                    checked={form.historyChecked}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        historyChecked: e.target.checked,
                      }))
                    }
                  />
                  I compared the daily history and checked splits, bonuses and
                  other corporate actions.
                </label>
                <label className="mt-3 block text-sm">
                  Sources, fee differences and supervision notes
                  <textarea
                    className={input}
                    maxLength={2000}
                    value={form.notes}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, notes: e.target.value }))
                    }
                  />
                </label>
              </details>
            )}
            <div className="mt-4 space-y-2" aria-label="Paper entry checks">
              {[...new Set(blocked)].map((r) => (
                <p className="text-sm text-amber-200" key={r}>
                  {r}
                </p>
              ))}
            </div>
            <button
              className="scanner-primary mt-4"
              disabled={busy || !setup || blocked.length > 0 || !clock}
              onClick={() =>
                void action(async () => {
                  if (
                    !setup ||
                    saved ||
                    document.hidden ||
                    result.status === "SKIP" ||
                    result.status === "DATA"
                  )
                    throw new Error("Run a current setup review first.");
                  await journal.transact(
                    (b, other) =>
                      openSwingPosition(
                        b,
                        other,
                        setup,
                        quotes[selected],
                        evidence,
                        Number(extra),
                      ),
                    true,
                  );
                  setForm(blank());
                }, "Swing paper entry saved. No broker order was sent.")
              }
            >
              Record swing paper entry
            </button>
          </details>
        </section>
      )}
      <details
        id="swing-journal"
        className="scanner-card scroll-mt-28"
        open={stats.open > 0}
      >
        <summary className="cursor-pointer font-semibold">
          Swing paper journal · {stats.open} open
        </summary>
        <p className="mt-2 text-sm text-slate-300">
          {stats.open} open · {stats.closed} closed · net {money(stats.net)}{" "}
          after recorded costs. Separate from intraday performance.
        </p>
        <p className="mt-2 text-xs text-amber-200">
          Saved on this browser only. Export backups. No background monitoring,
          automatic exits or broker orders.
        </p>
        {!stats.open && (
          <p className="mt-4 text-sm text-slate-400">
            No open swing paper position.
          </p>
        )}
        {journal.book.positions
          .filter((p) => !p.exitedAt)
          .map((p) => (
            <OpenPosition
              key={p.id}
              position={p}
              now={now}
              busy={busy}
              save={(exit, at, charges, reason, notes) =>
                action(
                  () =>
                    journal.transact((b) =>
                      closeSwingPosition(
                        b,
                        p.id,
                        exit,
                        at,
                        charges,
                        reason,
                        notes,
                      ),
                    ),
                  "Observed swing paper exit saved.",
                )
              }
              onError={setError}
            />
          ))}
        <details className="mt-5">
          <summary className="cursor-pointer font-semibold">
            Closed trades ({stats.closed})
          </summary>
          <div className="mt-3 space-y-3">
            {journal.book.positions
              .filter((p) => p.exitedAt)
              .slice()
              .reverse()
              .map((p) => (
                <article
                  key={p.id}
                  className="rounded-xl border border-slate-700 p-3 text-sm"
                >
                  <strong>
                    {p.setup.symbol} · {money(positionPL(p))}
                  </strong>
                  <p className="mt-1 text-slate-400">
                    {istDateKey(new Date(p.enteredAt))} →{" "}
                    {istDateKey(new Date(p.exitedAt!))} · {p.exitReason}
                  </p>
                  <p className="mt-2">
                    {p.quantity} shares · {money(p.entry)} → {money(p.exit!)} ·
                    costs {money(p.charges!)}
                  </p>
                  <p className="mt-2 break-words text-slate-400">
                    {p.exitNotes}
                  </p>
                </article>
              ))}
          </div>
        </details>
        <details className="mt-5 border-t border-slate-700 pt-4">
          <summary className="cursor-pointer text-sm text-teal-200">
            Backup & restore
          </summary>
          <div className="mt-3 flex flex-wrap gap-3">
            <button
              className="rounded-xl border border-slate-600 px-3 py-3 text-sm"
              onClick={() =>
                download(
                  `swing-journal-${istDateKey()}.json`,
                  localStorage.getItem(SWING_BOOK_KEY) ||
                    JSON.stringify(journal.book),
                )
              }
            >
              Export swing JSON backup
            </button>
            {scan && (
              <button
                className="rounded-xl border border-slate-600 px-3 py-3 text-sm"
                onClick={() =>
                  download(
                    `swing-scan-${istDateKey()}.json`,
                    JSON.stringify(scan),
                  )
                }
              >
                Export scan report
              </button>
            )}
          </div>
          <label className="mt-4 block text-sm">
            Choose swing journal backup
            <input
              className={`${input} max-w-full`}
              type="file"
              accept="application/json,.json"
              onChange={async (e) => {
                setIncoming(null);
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  if (file.size > 5 * 1024 * 1024)
                    throw new Error("Backup exceeds 5 MB.");
                  const parsed = parseSwingBook(await file.text());
                  setIncoming(parsed);
                  setMessage(
                    `Backup contains ${parsed.positions.length} swing records. Review before merging.`,
                  );
                } catch (x) {
                  setError(x instanceof Error ? x.message : "Invalid backup.");
                }
              }}
            />
          </label>
          {incoming && (
            <button
              className="scanner-primary mt-3"
              disabled={busy || !journal.ready || !journal.otherReady}
              onClick={() =>
                void action(async () => {
                  await journal.transact(
                    (b, other) => mergeSwingBooks(b, incoming, other),
                    true,
                  );
                  setIncoming(null);
                }, "Swing backup merged. Other journals were not changed.")
              }
            >
              Merge {incoming.positions.length} swing records
            </button>
          )}
          <p className="mt-3 text-xs text-slate-400">
            Conflicting or overlapping records are rejected. An unreadable
            journal is never silently overwritten.
          </p>
        </details>
      </details>
      <details id="swing-help" className="scanner-card">
        <summary className="cursor-pointer font-semibold">
          How this pilot works
        </summary>
        <ol className="mt-4 list-decimal space-y-3 pl-5 text-sm text-slate-300">
          <li>
            Scan completed daily charts after 4 PM, or review the last completed
            session before the next market open.
          </li>
          <li>
            Open View plan on any share with usable chart data. Choose your own
            quantity; the calculator shows costs and loss without a fixed loss
            cap. Watch = the separate journal rules pass. Ready for review = a
            fresh quote also meets the trigger. Neither means a guaranteed rise.
          </li>
          <li>
            The daily trend, three-session pullback, recovery volume, volatility
            and resistance rules are fixed for this pilot. No suitable setup is
            a valid result.
          </li>
          <li>
            Recheck one share, compare the broker chart, review events and
            delivery charges, then explicitly record a paper entry.
          </li>
          <li>
            Review progress on day 3. Exit earlier at stop/target if observed,
            or record the fifth-session time exit from 15:20 IST. Use the
            observed price, including any gap—not an invented stop fill.
          </li>
          <li>
            The optional rule-based journal retains its ₹50 planned-risk
            setting. It does not limit the manual planner. One open cash
            position is shared with Intraday and Practice. Refresh other app
            tabs before using this update.
          </li>
          <li>
            Calendar verified for regular 2026 sessions only. A holding period
            crossing an unverified year is blocked. Price-history adjustments
            and events require your broker/official-source check.
          </li>
        </ol>
      </details>
    </div>
  );
}

function OpenPosition({
  position: p,
  now,
  busy,
  save,
  onError,
}: {
  position: SwingPosition;
  now: Date;
  busy: boolean;
  save: (
    exit: number,
    at: string,
    cost: number,
    reason: ExitReason,
    notes: string,
  ) => Promise<void>;
  onError: (message: string) => void;
}) {
  const [quote, setQuote] = useState<PriceData | null>(null),
    [loading, setLoading] = useState(false),
    [exit, setExit] = useState(""),
    [at, setAt] = useState(""),
    [charges, setCharges] = useState(""),
    [reason, setReason] = useState<ExitReason>("MANUAL"),
    [notes, setNotes] = useState("");
  const ctrl = useRef<AbortController | null>(null);
  useEffect(() => () => ctrl.current?.abort(), []);
  const day = p.days.filter((d) => d <= istDateKey(now)).length;
  let estimate: number | null = null;
  try {
    if (Number(exit) > 0 && at)
      estimate = swingExitFees(p, Number(exit), `${at}:00+05:30`);
  } catch {}
  async function refresh() {
    if (loading) return;
    setLoading(true);
    setQuote(null);
    const ac = new AbortController();
    ctrl.current = ac;
    try {
      const q = await fetchSwingQuote(p.setup.symbol, ac.signal);
      setQuote(q);
    } catch (e) {
      onError(e instanceof Error ? e.message : "Quote unavailable.");
    } finally {
      setLoading(false);
      ctrl.current = null;
    }
  }
  const issue = quoteProblem(quote || undefined, now);
  return (
    <article className="mt-4 rounded-xl border border-teal-800 bg-teal-950/10 p-4">
      <h3 className="font-semibold">
        {p.setup.symbol} · Day {Math.min(day, 5)} / 5
      </h3>
      <p className="mt-2 text-sm">
        {p.quantity} shares at {money(p.entry)} · stop {money(p.setup.stop)} ·
        target {money(p.setup.target)}
      </p>
      <p className="mt-2 text-sm text-slate-400">
        Day 3 review: {p.days[2]} · time exit: {p.days[4]}, 15:20 IST
      </p>
      {istDateKey(now) >= p.days[4] && (
        <p className="mt-2 text-sm text-amber-200">
          Fifth session reached. Review the time-exit deadline; no exit is
          recorded automatically.
        </p>
      )}
      <button
        className="mt-3 min-h-11 text-sm text-teal-200 underline disabled:opacity-40"
        disabled={busy || loading}
        onClick={() => void refresh()}
      >
        {loading ? "Refreshing…" : "Refresh position quote"}
      </button>
      {quote && (
        <p className="mt-2 text-sm">
          Last fetched price {money(quote.price)} · {issue || "Quote is fresh."}
        </p>
      )}
      {quote?.bid && !issue ? (
        <p className="mt-2 text-sm">
          Estimated net exit P/L{" "}
          {money(
            (quote.bid - p.entry) * p.quantity -
              swingExitFees(p, quote.bid, now.toISOString()),
          )}
          . Observed quote is not a guaranteed fill.
        </p>
      ) : null}
      <details className="mt-4">
        <summary className="cursor-pointer text-sm text-teal-200">
          Record observed paper exit
        </summary>
        <p className="mt-3 text-xs text-slate-400">
          Use the actual observation. A gap below the stop must be recorded at
          the observed price.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <NumberField
            label="Observed exit price (₹)"
            value={exit}
            onChange={setExit}
          />
          <label className="block text-sm">
            Observed time (IST)
            <input
              className={input}
              type="datetime-local"
              value={at}
              onChange={(e) => setAt(e.target.value)}
            />
          </label>
          <NumberField
            label="Total round-trip charges (₹)"
            value={charges}
            onChange={setCharges}
          />
          <label className="block text-sm">
            Exit reason
            <select
              className={input}
              value={reason}
              onChange={(e) => setReason(e.target.value as ExitReason)}
            >
              <option value="MANUAL">Manual / other</option>
              <option value="STOP">Stop reached</option>
              <option value="TARGET">Target reached</option>
              <option value="TIME">Fifth-session time exit</option>
            </select>
          </label>
        </div>
        {estimate !== null && (
          <p className="mt-2 text-xs text-slate-400">
            Published estimate plus saved reserves: {money(estimate)}. Enter the
            total after checking any account differences.
          </p>
        )}
        <label className="mt-3 block text-sm">
          Exit observation / gap notes
          <textarea
            className={input}
            value={notes}
            maxLength={2000}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>
        <button
          className="scanner-primary mt-3"
          disabled={
            busy ||
            loading ||
            !at ||
            !exit ||
            !charges ||
            notes.trim().length < 5
          }
          onClick={() =>
            void save(
              Number(exit),
              `${at}:00+05:30`,
              Number(charges),
              reason,
              notes,
            )
          }
        >
          Save paper exit
        </button>
      </details>
    </article>
  );
}

"use client";
import { useEffect, useRef, useState } from "react";
import { cashFeedChecks, FeedCheckError, loadCashFeedSample, type CashFeedSample } from "@/lib/liveFeedValidation";
import { getIndianMarketStatus } from "@/lib/marketHours";
import ReviewDataStatus from "./ReviewDataStatus";
import Link from "./WorkspaceLink";
import CashPriceEvidence from "./CashPriceEvidence";
export default function LiveFeedValidation() {
  const [symbol, setSymbol] = useState("RELIANCE"), [sample, setSample] = useState<CashFeedSample | null>(null),
    [now, setNow] = useState<Date | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(""),
    [paused, setPaused] = useState(false), [cooldown, setCooldown] = useState(0);
  const job = useRef<AbortController | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date()); tick();
    const pause = () => { if (document.hidden || navigator.onLine === false) { job.current?.abort(); setBusy(false); setPaused(true); } tick(); };
    const timer = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", pause); window.addEventListener("offline", pause);
    return () => { job.current?.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", pause); window.removeEventListener("offline", pause); };
  }, []);
  async function check() {
    if (busy || document.hidden || Date.now() < cooldown) return;
    const controller = new AbortController(); job.current = controller;
    setBusy(true); setSample(null); setError(""); setPaused(false);
    try {
      const data = await loadCashFeedSample(symbol, controller.signal);
      if (controller.signal.aborted || document.hidden || job.current !== controller) return;
      setSample(data); setNow(new Date()); setCooldown(Date.now() + 5000);
    } catch (e) {
      if (!controller.signal.aborted) { setError((e as Error).message); setCooldown(Date.now() + (e instanceof FeedCheckError ? e.retryAfterMs : 60000)); }
    } finally { if (job.current === controller) setBusy(false); }
  }
  const checks = sample && now ? cashFeedChecks(sample, now) : [], passed = checks.length > 0 && checks.every(c => !c.problem) && !paused;
  // Report the successful on-request connection separately from entry readiness.
  // All age, session and candle checks remain visible and continue to block entry.
  const connectedWeekend = sample && now && getIndianMarketStatus(now) === "WEEKEND" &&
    sample.errors.length === 0 && checks.filter(c => c.label.endsWith(" quote identity")).every(c => !c.problem) &&
    [sample.symbol, "NIFTY"].every(s => sample.candles[s]?.length > 0);
  const remaining = Math.max(0, Math.ceil((cooldown - (now?.getTime() || Date.now())) / 1000));
  return <section className="scanner-card space-y-3" aria-label="Live feed validation">
    <h2 className="text-xl font-semibold">Live feed validation</h2>
    <p className="text-sm">Checks an actual Angel One quote and candle history for one NSE share plus Nifty 50. This is an on-request sample, not a streaming connection or certification of all 50 shares.</p>
    <label className="block text-sm">NSE sample share<select className="ml-3 rounded-lg border border-slate-600 bg-slate-950 p-2" value={symbol} disabled={busy} onChange={e => {setSymbol(e.target.value); setSample(null); setError("");}}>{["RELIANCE", "HDFCBANK", "ICICIBANK", "INFY", "SBIN"].map(s => <option key={s}>{s}</option>)}</select></label>
    <button className="scanner-primary" disabled={busy || remaining > 0} onClick={check}>{busy ? "Validating actual feed…" : remaining ? `Recheck in ${remaining}s` : "Validate live feed now"}</button>
    <p role="status" className={passed ? "text-teal-200 font-semibold" : "text-amber-200 font-semibold"}>{busy ? "CHECKING" : error ? "UNAVAILABLE · WAIT" : paused ? "PAUSED REFERENCE · WAIT" : sample ? passed ? "LIVE SAMPLE PASSED" : connectedWeekend ? "Angel connected · Market closed · WAIT" : "DATA CHECK FAILED · WAIT" : "NOT CHECKED"}</p>
    {error && <p role="alert">{error} No earlier result has been substituted.</p>}
    {sample && now && <><ul className="space-y-1 text-sm">{checks.map(c => <li key={c.label}>{c.problem ? "✕" : "✓"} {c.label}: {c.problem || "Passed"}</li>)}</ul>{[sample.symbol, "NIFTY"].map(s => <div key={s}><CashPriceEvidence quote={sample.quotes[s]} candle={sample.candles[s]?.at(-1)}/><ReviewDataStatus label={s + " feed evidence"} now={now}
      feedTime={sample.quotes[s]?.exchangeTime} receivedAt={sample.quotes[s]?.lastUpdated} tradeTime={s === "NIFTY" ? undefined : sample.quotes[s]?.tradeTime || ""}
      candleTime={sample.candles[s]?.at(-1)?.time} completedAt={sample.checkedAt} master={sample.quotes[s]?.master}
      problem={paused ? "Paused reference. Recheck data." : checks.find(c => c.problem && (c.label.startsWith(s) || c.label === "Completed request" || c.label === "Regular market session"))?.problem} /></div>)}</>}
    <p className="text-xs text-slate-400">A recent server receipt cannot make an old exchange quote current. Ages update every second; no automatic broker requests. Cash shares require an exact NSE security-file match. Index feed tokens are checked separately against Angel identities; they are not cash securities. Independent NSE contract-file checks apply to options. A passed feed check is not an entry signal.</p>
    <Link className="text-teal-200 underline" href="/market/options">Validate a selected CE / PE contract on the options desk →</Link>
  </section>;
}

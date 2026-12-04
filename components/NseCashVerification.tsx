"use client";
import { useState } from "react";
type Result = { source: string; reportDate: string; fetchedAt: string; sha256: string; providerShares: number; matched: number; unmatched: string[];
  blocked?: { symbol: string; code: string; reason: string; source?: string }[];
  nifty50: { total: number; matched: number; members: { symbol: string; verified: boolean; problem: string | null }[] }; indexNote: string };
export default function NseCashVerification() {
  const [result, setResult] = useState<Result | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function verify() {
    if (busy) return;
    setBusy(true); setResult(null); setError("");
    try {
      const r = await fetch("/api/niftydesk/exchange-cash", { cache: "no-store", signal: AbortSignal.timeout(55000) });
      const data = await r.json();
      if (!r.ok || !data.fileAvailable) throw Error(data.error || "NSE cash verification unavailable.");
      setResult(data);
    } catch (e) { setError(e instanceof Error ? e.message : "NSE cash verification failed."); }
    finally { setBusy(false); }
  }
  return <section className="scanner-card space-y-3" aria-label="NSE cash verification">
    <h2 className="text-xl font-semibold">NSE cash verification</h2>
    <p>Compare Angel share identities with the latest NSE cash security file: token, symbol, EQ series, lot, tick and regular-market eligibility. Also compare all 50 Nifty members and their ISINs with the official constituent list. No broker quote or order is requested here.</p>
    <button className="scanner-primary" disabled={busy} onClick={verify}>{busy ? "Verifying NSE cash…" : "Verify NSE cash instruments"}</button>
    {error && <p role="alert" className="text-amber-200">{error}</p>}
    {result && <div className="space-y-2 text-sm break-words">
      <p role="status">Nifty 50: {result.nifty50.matched}/{result.nifty50.total} cash shares verified.</p>
      <p>All supported Angel EQ shares: {result.matched}/{result.providerShares} verified; {result.unmatched.length} blocked for review.</p>
      <p>NSE file date: {result.reportDate}. Metadata verification does not make stale prices current or permit entries while the market is closed.</p>
      <p>{result.indexNote}</p>
      {result.nifty50.members.filter(m => !m.verified).map(m => <p key={m.symbol} className="text-amber-200">{m.symbol}: {m.problem}</p>)}
      {result.blocked && <details><summary>Why {result.blocked.length} instruments are blocked</summary><ul className="mt-2 space-y-3">{result.blocked.map(b => <li key={b.symbol}><strong>{b.symbol}</strong>: {b.reason}{b.source && <> <a className="underline" href={b.source}>NSE circular</a></>}</li>)}</ul></details>}
      <details><summary>Source and verification evidence</summary><a className="underline" href={result.source}>Official NSE cash security file</a><p>Retrieved: {new Date(result.fetchedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST</p><p>SHA-256: {result.sha256}</p>{result.unmatched.length > 0 && <p>Unmatched or ineligible: {result.unmatched.join(", ")}</p>}</details>
    </div>}
  </section>;
}

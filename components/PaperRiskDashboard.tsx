"use client";
import Link from "next/link";
import { usePaperRisk } from "@/hooks/usePaperRisk";
import { strategyStats } from "@/lib/paperRisk";
export const paperMoney = (n: number) => (n < 0 ? "−" : "") + "₹" + Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export default function PaperRiskDashboard() {
  const { account: a, error } = usePaperRisk();
  return <section className="scanner-card my-4 space-y-3" aria-label="Paper account risk dashboard">
    <div className="flex flex-wrap justify-between gap-2"><h2 className="font-semibold">₹10,000 paper account · CE / PE paper only</h2><Link className="underline text-teal-200 text-sm" href="/niftydesk/health">Validate live feed →</Link></div>
    <p className="text-sm">Trade risk ≤ ₹100 · daily loss ₹200 · monthly loss ₹1,000 · total open risk ≤ ₹100</p>
    {error ? <p role="alert" className="text-amber-200">WAIT · {error} Existing records are unchanged. Recover the journal before new entries.</p> : !a ? <p>Reading saved paper account…</p> : <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4 text-sm">{[
        ["Book balance", a.balance], ["Available cash", a.availableCash], ["Open planned risk", a.openRisk], ["Next trade risk available", a.riskBudget],
      ].map(([label,value]) => <div key={label}><dt className="text-slate-400">{label}</dt><dd className="font-semibold mt-1">{paperMoney(Number(value))}</dd></div>)}</dl>
      {a.reasons.length > 0 && <p role="status" className="text-amber-200">WAIT · {a.reasons.join(" ")}</p>}
      <details><summary className="cursor-pointer text-sm text-teal-200">Daily / monthly results & account rules</summary>
        <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">{[
          ["Today’s closed net result (IST)", a.daily], ["This month’s closed net result (IST)", a.monthly],
          ["Daily loss room after open risk", a.dailyStopped ? 0 : a.dailyRemaining], ["Monthly loss room after open risk", a.monthlyStopped ? 0 : a.monthlyRemaining],
          ["Current closed-result drawdown", a.drawdown], ["Largest closed-result drawdown", a.maxDrawdown],
        ].map(([label,value]) => <div key={label}><dt className="text-slate-400">{label}</dt><dd>{paperMoney(Number(value))}</dd></div>)}</dl>
        <p className="mt-3 text-xs text-slate-400">Starting capital plus all recorded closed results, including legacy cash journals. {a.open} open positions; {a.closed} closed. Planned and skipped records do not spend capital. No leverage. Costs and execution reserve count toward risk.</p>
        <p className="mt-2 text-xs text-slate-400">Loss limits stop new plans and entries; exits and corrections remain available. A breached period stays paused even if later wins recover it. Periods reset by the IST calendar. Gaps can exceed a stop. Book balance excludes unrealised P&amp;L; open planned risk is a reserve, not a live valuation.</p>
      </details>
    </>}
    <p className="text-xs text-slate-400">This browser’s journals only. Devices do not synchronise automatically. Existing strategy checks may be stricter than the account ceilings. No broker orders or automatic fills.</p>
  </section>;
}
export function PaperStrategyStats() {
  const { positions, error, account } = usePaperRisk();
  const rows = strategyStats(positions);
  return <section className="scanner-card space-y-3" aria-label="Strategy outcome statistics"><h2 className="text-lg font-semibold">Learn from closed paper trades</h2>
    <p className="text-sm text-slate-400">Observed results after recorded charges, grouped by strategy. Plans, open positions and skipped trades are excluded. Expectancy means average net result per closed trade, not a forecast. Drawdown uses closed results only.</p>
    {error ? <p>Statistics unavailable until the journal is recovered; original data has not been overwritten.</p> : !account ? <p>Reading journals…</p> : !rows.length ? <p>No closed outcomes yet. Build a 30–50 trade sample without forcing entries.</p> : rows.map(r => <article className="rounded-xl border border-slate-700 p-3" key={r.strategy}>
      <h3 className="break-words font-semibold">{r.strategy}</h3><p className="text-xs text-slate-400">{r.count} closed · {r.wins} wins · {r.losses} losses · {r.count-r.wins-r.losses} flat{r.count < 30 ? " · Small sample; results are not established." : " · Past results do not establish future profitability."}</p>
      <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 text-sm">{[
        ["Net result", paperMoney(r.net)], ["Win rate", r.winRate.toFixed(1) + "%"], ["Average winner", paperMoney(r.averageWin)], ["Average loser", paperMoney(r.averageLoss)], ["Expectancy / trade", paperMoney(r.expectancy)], ["Largest drawdown", paperMoney(r.maxDrawdown)],
      ].map(([label,value]) => <div key={label}><dt className="text-slate-400">{label}</dt><dd>{value}</dd></div>)}</dl>
    </article>)}
  </section>;
}

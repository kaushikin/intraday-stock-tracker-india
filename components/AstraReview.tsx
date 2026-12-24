import {tone} from '@/lib/marketLens';
import type {LabRow,Job} from '@/lib/researchLab';
export default function AstraReview({row,job}:{row:LabRow,job:Job}){
 const notes=(row.automatic||[]).filter(n=>n.symbol===row.symbol&&Date.parse(n.at)<=Date.parse(row.at));
 const feeling=tone(notes,Date.parse(row.at));
 const replay=row.replay,held=row.segments?.at(-1);
 const fields=[
  ['Market',row.market],
  ['News',notes.find(n=>n.kind==='News')?.note],
  ['Sentiment',feeling.label+' · '+feeling.details.length+' distinct filings'],
  ['Research',job.macro?.find(n=>Date.parse(n.at)<=Date.parse(row.at))?.note],
  ['Technical',row.history+' · '+row.flow],
  ['Fundamentals',notes.find(n=>n.kind==='Fundamentals')?.note],
  ['Strategy',row.pattern+' · '+row.reason],
  ['Portfolio',row.personal?'Personal list · Check purchase-cost weights in My Stocks':'Outside personal list at scan time'],
  ['Risk','Paper sizing required separately. No account data used for direction.'],
  ['Eligibility',row.issue||'Historical sample only. Confirm the latest exchange identity and session.'],
  ['Execution',replay?replay.trades.length+' simulated fills · '+replay.rejected+' risk vetoes':'No simulated fills available'],
  ['Performance',held?'Held-out net ₹'+held.strategy.net.toFixed(2)+' vs ₹'+held.baseline.net.toFixed(2)+' baseline':'Insufficient replay history']
 ];
 return <details><summary>ASTRA · 12 checks at scan time</summary>
 <dl className="grid gap-2 mt-3 sm:grid-cols-2">{fields.map(([label,value])=><div key={label} className="rounded-xl border p-3"><dt className="font-semibold">{label}</dt><dd className="text-sm break-words">{value||'Unavailable'}</dd></div>)}</dl>
 <p className="text-xs">Rule-based summary. Missing research is unknown. The performance comparison is a separate breakout simulation.</p></details>
}

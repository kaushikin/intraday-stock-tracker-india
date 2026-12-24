'use client';
import AstraReview from './AstraReview';
import VerificationPanel from './VerificationPanel';
import {LivePrices,InstitutionPanel,FilingPanel} from './MarketLens';
import {useState,useEffect} from 'react';
import {status,evidence,type Job,type Evidence} from '@/lib/researchLab';
import {istDateKey} from '@/lib/marketHours';
import {readOutcomeJournal,outcomeResult,OUTCOME_EVENT} from '@/lib/outcomeJournal';
const endpoint='/api/niftydesk/research';
function daily(){
 const day=istDateKey(),rows=readOutcomeJournal(),closed=rows.filter(r=>r.status==='CLOSED'&&r.exit&&istDateKey(new Date(r.exit.at))===day);
 const results=closed.map(r=>outcomeResult(r)!);
 return {day,wins:results.filter(r=>r.net>0).length,losses:results.filter(r=>r.net<0).length,net:results.reduce((n,r)=>n+r.net,0),charges:results.reduce((n,r)=>n+r.charges,0),skipped:rows.filter(r=>r.skipped&&istDateKey(new Date(r.skipped.at))===day).length,details:closed.map(r=>({symbol:r.symbol,strategy:r.strategy,...outcomeResult(r)}))};
}
export default function ResearchDesk(){
 const [job,setJob]=useState<Job|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[now,setNow]=useState(0),[search,setSearch]=useState(''),[mine,setMine]=useState(false),[notes,setNotes]=useState<Evidence[]>([]),[report,setReport]=useState<ReturnType<typeof daily>|null>(null);
 async function update(action?:string,mode?:string){
 setBusy(true);
 try{const r=await fetch(endpoint+(!action&&(mode||job?.mode)?"?mode="+(mode||job?.mode):""),{cache:'no-store',signal:AbortSignal.timeout(35000),...(action?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,mode,id:job?.id})}:{})});
 if(r.status===401)throw Error('Sign in again to reconnect.');
 const d=await r.json();if(!r.ok)throw Error(d.error);setJob(d.job);setError('');
 }catch(e){setError((e as Error).message+' · Refresh to check saved progress.')}finally{setBusy(false)}
 }
 useEffect(()=>{void update();const tick=()=>{setNow(Date.now());try{setReport(daily())}catch{setReport(null)}};tick();const t=setInterval(tick,5000);window.addEventListener(OUTCOME_EVENT,tick);return()=>{clearInterval(t);window.removeEventListener(OUTCOME_EVENT,tick)}},[]);
 const state=job&&status(job,now),running=state==='running',cool=!!job?.retryAt&&job.retryAt>now;
 useEffect(()=>{if(!running||busy)return;const t=setTimeout(()=>void update(),6000);return()=>clearTimeout(t)},[running,busy,job]);
 function download(){
 const url=URL.createObjectURL(new Blob([JSON.stringify({report,job,notes},null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='niftydesk-'+istDateKey()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
 }
 return <div className="space-y-4"><LivePrices/><VerificationPanel/>{job&&<InstitutionPanel job={job}/>}<section className="scanner-card space-y-3">
 <h2 className="text-xl font-semibold">Server scans</h2><p>Check Nifty 50 and My stocks together. Once running, you can close this page. Reopen to see progress. The latest run for each scan type is kept for 24 hours and replaced by a new scan.</p>
 <div className="flex gap-3 flex-wrap">{['cash','swing'].map(m=><button className="scanner-primary" key={m} disabled={busy||(job?.mode===m&&(running||cool))} onClick={()=>void update('start',m)}>{m==='cash'?'Intraday + replay':'Swing scan'}</button>)}
 {['cash','swing'].map(m=><button disabled={busy} key={'view'+m} onClick={()=>void update(undefined,m)}>View {m}</button>)}
 <button disabled={busy} onClick={()=>void update()}>Refresh</button>
 {job&&state!=='complete'&&<button disabled={busy||(!running&&cool)} onClick={()=>void update(running?'stop':'resume')}>{running?'Stop scan':'Resume saved scan'}</button>}</div>
 {error&&<p role="alert" className="text-amber-200">{error}</p>}
 {job&&<div role="status"><strong>{job.mode} · {state} · {job.rows.length}/{job.symbols.length}</strong><progress className="block w-full my-2" value={job.rows.length} max={job.symbols.length}/>{state==='interrupted'?'Worker stopped responding. Resume to continue.':job.message} {cool&&'Retry after '+new Date(job.retryAt!).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST'}<p>{job.day} · {job.retries} retries · {job.rows.filter(r=>r.issue).length} data warnings · {job.rows.filter(r=>r.personal).length}/{job.personal.length} personal · {job.rows.filter(r=>r.nifty).length}/50 Nifty</p></div>}
 {job&&<p>Automatic coverage · {job.rows.filter(r=>r.automatic?.some(e=>e.kind==='News')).length} shares with filings · {job.rows.filter(r=>r.automatic?.some(e=>e.kind==='Fundamentals')).length} with quarterly figures · {job.macro?.length||0} RBI releases</p>}
 <p className="text-amber-200">Reference only · WAIT for a fresh desk check. Each row has its own observation time. Earlier quotes expire during a scan.</p></section>
 <section className="scanner-card space-y-2"><h2>Today’s observed paper outcomes · this browser</h2>
 {report?<p>{report.day} · {report.wins} wins · {report.losses} losses · {report.skipped} skipped · ₹{report.charges.toFixed(2)} charges · ₹{report.net.toFixed(2)} net</p>:<p>Journal unavailable. No totals assumed.</p>}
 <button className="underline" onClick={download}>Download daily report and latest scan</button>
 <details><summary>Research inputs and replay rules</summary><p>Twelve rule-based research and paper checks. Automatic sources include RBI releases (7 days, undated zones interpreted as IST), BSE announcements via Screener (30 days), and consolidated quarters via Screener (185 days). Company pages may be cached for an hour. Unknown means no usable evidence. Add optional notes below, one per line. Use News, Macro or Fundamentals. Use * for market-wide events. Notes stay on this page and in your export. They cannot approve a trade.</p>
 <textarea className="w-full bg-slate-900 p-2" aria-label="Dated research" placeholder="News | BEL | YYYY-MM-DDTHH:mm:ss+05:30 | https://… | Summary" onChange={e=>{try{setNotes(evidence(e.target.value));e.target.setCustomValidity('')}catch(err){setNotes([]);e.target.setCustomValidity((err as Error).message);e.target.reportValidity()}}}/>
 <p>Historical illustration per share, independent ₹10,000 accounts. First close above five prior highs per day, next open entry, prior five-bar low stop, 2R target, stop first on ties. Exit at last available bar otherwise. Estimated cash fees and 0.05% slippage each way. No portfolio aggregation or journal fills.</p></details></section>
 <input className="rounded bg-slate-900 p-3" placeholder="Find a symbol" value={search} onChange={e=>setSearch(e.target.value)}/> <label><input type="checkbox" checked={mine} onChange={e=>setMine(e.target.checked)}/> My stocks only</label>
 {job?.rows.filter(r=>(!mine||r.personal)&&r.symbol.includes(search.toUpperCase())).map(r=><article key={r.symbol} className="scanner-card space-y-2">
 <h3 className="font-semibold">{r.symbol} {r.personal?'· My stocks':''} · {r.pattern} at scan</h3>
 <p>{r.issue||r.reason}</p><FilingPanel row={r}/>
 <p className="text-xs">Angel One · {r.at} · {r.price?'₹'+r.price+' at '+r.exchange:''} {r.exchange&&now-Date.parse(r.exchange)>30000?'· STALE':''}</p>
 <AstraReview row={r} job={job}/>
 <details><summary>Sources and historical results</summary>
 <p>Data · {r.history}</p><p>Flow · {r.flow}</p><p>Macro · {r.market}</p>
 {(['News','Macro','Fundamentals'] as const).map(k=>{const items=[...(r.automatic||[]),...(job.macro||[]),...notes].filter(n=>n.kind===k&&(n.symbol===r.symbol||n.symbol==='*')&&Date.parse(n.at)<=Date.parse(r.at));return <p key={k}>{k} evidence · {items.length?items.map(n=><a className="block underline my-1" key={n.source+n.at} href={n.source} target="_blank" rel="noreferrer">{notes.includes(n)?'Manual':k==='News'?'BSE via Screener':k==='Macro'?'RBI':'Screener observed'} · {n.at} · {n.note} </a>):'Unknown'}</p>})}
 <p>Strategy · {r.reason}</p><p>Risk · WAIT. Recheck quote, exposure, costs and ₹100 trade / ₹200 daily / ₹1,000 monthly limits at the paper desk.</p>
 <p>Execution · {r.replay?replayLabel(r.replay):'No intraday replay available.'}</p>
 {r.segments&&<section className="space-y-2"><h4>Chronological replay · NSE cash</h4>
 <p>Fixed five-bar breakout vs unconditional seventh-bar entry. Same stop, fees, slippage and next-open rules. Each period resets the simulated account. Historical only, using current membership.</p>
 {!r.segments.length&&<p>Need three earlier sessions for separate periods.</p>}
 {r.segments.map(s=><div key={s.phase}><strong>{s.phase} · {s.start} – {s.end}</strong>
 {[s.strategy,s.baseline].map((v,i)=><p key={i}>{i?'Baseline':'Breakout'} · {v.count} trades · {v.rate===null?'No win rate':v.rate.toFixed(1)+'% wins'} · ₹{v.net.toFixed(2)} net · ₹{v.fees.toFixed(2)} fees · ₹{v.drawdown.toFixed(2)} max drawdown · {v.rejected} skipped</p>)}</div>)}</section>}
 {r.replay?.trades.map(t=><p key={t.day}>{t.day} · {t.qty} × ₹{t.entry.toFixed(2)} → ₹{t.exit.toFixed(2)} · {t.reason} · ₹{t.pnl.toFixed(2)} net</p>)}
 </details><a className="underline" href={job.mode==='swing'?'/niftydesk/swing':r.personal?'/niftydesk/personal':'/niftydesk/opportunities'}>Open desk for fresh review</a></article>)}</div>
}
function replayLabel(r:{wins:number,losses:number,net:number,rejected:number}){return 'Simulation only · '+r.wins+' wins · '+r.losses+' losses · '+r.rejected+' risk vetoes · ₹'+r.net.toFixed(2)+' net'}

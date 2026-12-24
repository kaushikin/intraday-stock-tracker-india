'use client';
import {useEffect,useState} from 'react';
import {decision,exposure,levelState,previewExit,validWatch,type Watch} from '@/lib/astra';
import {tone,type flows} from '@/lib/marketLens';
import type {Evidence} from '@/lib/researchLab';
import type {PersonalStock} from '@/lib/personalStocks';
import type {PriceData} from '@/contexts/AppContext';
import type {ManualTradePlan} from '@/lib/manualTradePlan';
import type {PlanEvidence} from '@/lib/planAssessment';
const url='/api/niftydesk/astra';
const money=(n:number)=>'₹'+n.toFixed(2);
const stamp=(t:number)=>new Date(t).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST';
async function update(body:object,path=url){
 const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error();
 return r.json();
}
function AlertButton({watch}:{watch:Watch}){
 const [status,set]=useState(''),[busy,lock]=useState(false);
 async function arm(){
 lock(true);
 try{
 if(!window.Notification||!navigator.serviceWorker||!window.PushManager||await Notification.requestPermission()!=='granted'){
 set('Allow notifications in your phone browser to enable this alert.');return}
 const {key}=await update({action:'key'},'/api/niftydesk/verification');
 await navigator.serviceWorker.register('/sw.js');
 const reg=await navigator.serviceWorker.ready;
 const subscription=await reg.pushManager.getSubscription()||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
 await update({watch,subscription});set('Alert enabled. Manage it in Paper Trades.');window.dispatchEvent(new Event('astra-change'));
 }catch{set('Could not enable. Check sign-in, expiry, permissions and the 10-alert limit.')}
 finally{lock(false)}
 }
 return <details className="mt-3 text-sm"><summary>Notify me · {watch.kind==='entry'?'Entry trigger':'Stop, target or time exit'}</summary>
 <p>One cloud alert until {stamp(watch.until)}. Saves levels and this browser subscription privately. Replaces the same symbol and alert type. Price and symbol may appear on your lock screen.</p>
 <p>Samples roughly every 5 minutes when open. Delays and missed crossings are possible. Recheck before acting.</p>
 <button type="button" disabled={busy} className="scanner-primary mt-2" onClick={()=>void arm()}>Enable phone alert</button>
 <p role="status">{status}</p></details>
}
type Context={notes:Evidence[],macro:Evidence[],flow:ReturnType<typeof flows>,at:number,symbol:string};
function Research({symbol}:{symbol:string}){
 const [data,show]=useState<Context>(),[msg,set]=useState('');
 async function load(){
 set('Loading…');show(undefined);
 try{
 const r=await fetch(url+'?symbol='+encodeURIComponent(symbol),{cache:'no-store',signal:AbortSignal.timeout(15000)});
 const d=await r.json();if(!r.ok||d.symbol!==symbol)throw Error();show(d);set('');
 }catch{set('Research unavailable. Check filings separately.')}
 }
 const t=data&&tone(data.notes,data.at),f=data?.flow?.days[0];
 return <details className="mt-3"><summary>News, fundamentals and institutional activity</summary>
 <button type="button" disabled={msg==='Loading…'} onClick={()=>void load()} className="py-3 underline">Check research for {symbol}</button>
 <p>{msg}</p>
 {data&&<div className="space-y-2 text-sm">
 <p>Retrieved {stamp(data.at)} · Filing tone {t?.label} ({t?.details.length} unique headlines). Keyword analysis only.</p>
 <p>{f?'Market-wide cash flows · '+f.date+' · FII '+f.fii+' · DII '+f.dii+' (₹ crore)':'Institutional flow unavailable'}</p>
 {(['News','Fundamentals','Ownership','Macro'] as const).map(kind=>{
 const items=[...data.notes,...data.macro].filter(i=>i.kind===kind&&Date.parse(i.at)<=data.at);
 return <div key={kind}><strong>{kind}</strong>{!items.length?' · Unavailable':items.map((n,i)=><p key={i}>{n.note} · {stamp(Date.parse(n.at))} {/^https:\/\/(www\.)?(bseindia\.com|screener\.in|rbi\.org\.in)\//.test(n.source)&&<a target="_blank" rel="noreferrer" className="underline" href={n.source}>Source</a>}</p>)}</div>
 })}
 <p>These sources can lag. Ownership and financial dates above indicate retrieval. Verify material events independently.</p>
 </div>}</details>
}
export function AstraCard({plan,evidence,quote,now,paused}:{plan:ManualTradePlan,evidence?:PlanEvidence,quote?:PriceData,now:Date,paused:boolean}){
 const result=decision(plan,evidence,quote,now,paused);
 return <section className="nd-signal" aria-label="Market decision">
 <strong className="text-lg">{result.label}</strong><p>{result.why}</p>
 <p>Entry {money(plan.entry)} · Stop {money(plan.stop)} · Target {money(plan.target)}</p>
 <p className="text-xs">Original setup · Levels are references while waiting. SELL is an intraday short.</p>
 {result.watch&&<AlertButton watch={result.watch}/>}
 <Research key={plan.symbol} symbol={plan.symbol}/>
 </section>
}
export function Allocation({items}:{items:PersonalStock[]}){
 const rows=exposure(items);if(!rows.length)return null;
 return <details className="scanner-card"><summary>Portfolio · {rows.length} holdings · Largest {rows[0].symbol} {rows[0].weight.toFixed(1)}%</summary>
 <p>Share of purchase cost. Watchlist entries are excluded. These weights do not affect signals.</p>
 {rows.map(r=><div key={r.symbol} className="my-2"><p>{r.symbol} · {money(r.cost)} · {r.weight.toFixed(1)}%</p><progress className="w-full" value={r.weight} max={100}/></div>)}</details>
}
export function PositionMonitor({watch,qty}:{watch:Watch|null,qty:number}){
 const [q,quote]=useState<PriceData>(),[now,time]=useState(0),[busy,lock]=useState(false),[message,set]=useState('');
 useEffect(()=>{time(Date.now());const t=setInterval(()=>time(Date.now()),2000);return()=>clearInterval(t)},[]);
 if(!watch||!now)return null;
 const state=levelState(watch,q,new Date(now)),fill=q&&previewExit(watch,q,qty,new Date(now));
 async function check(w:Watch){
 lock(true);quote(undefined);set('');
 try{
 const data=await update({items:[{symbol:w.symbol,exchange:'NSE',token:'resolve'}]},'/api/market/quote');
 if(!data.success||data.errors?.length||data.quotes.length!==1||data.quotes[0].symbol!==w.symbol)throw Error();
 quote(data.quotes[0]);time(Date.now());
 }catch{set('Quote unavailable. Recheck Angel One.')}finally{lock(false)}
 }
 return <section className="nd-signal"><strong>{state==='EXPIRED'?'EXIT REVIEW · Holding window ended':state}</strong>
 <p>{message||'Check the latest bid or ask. No automatic exit.'}</p>
 <button type="button" className="underline py-2" disabled={busy} onClick={()=>void check(watch)}>Check position now</button>
 {q&&<p>Quote · {q.exchangeTime} · ₹{q.price}</p>}
 {fill?<p>Simulated full exit {money(fill.exit)} · Fees {money(fill.fees)} · Net {money(fill.net)}. Uses displayed depth and 0.05% adverse slippage. No journal write.</p>:q&&<p>Exit estimate unavailable. Check freshness, session and full quantity depth.</p>}
 {validWatch(watch,now)&&<AlertButton watch={watch}/>}</section>
}
export function AlertList(){
 const [rows,list]=useState<{id:string,w:Watch}[]>([]),[note,set]=useState('Checking alerts…');
 async function load(){
 try{
 const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error();
 const d=await r.json();list(d.rows);set(d.health?stamp(d.health.at)+' · '+d.health.state:'No recent cloud sample.');
 }catch{set('Could not confirm alerts. Refresh to retry.')}
 }
 useEffect(()=>{void load();window.addEventListener('astra-change',load);return()=>window.removeEventListener('astra-change',load)},[]);
 return <section id="astra" className="scanner-card"><h2>Phone alerts · {rows.length} active</h2>
 <p>{note}</p><button className="py-2 underline" onClick={()=>void load()}>Refresh alerts</button>
 {rows.map(({id,w})=><div className="border-t py-2" key={id}>{w.symbol} · {w.kind} · until {stamp(w.until)} <button className="underline" onClick={async()=>{try{await update({cancel:id});await load()}catch{set('Cancellation unconfirmed. Refresh and retry.')}}}>Cancel alert</button></div>)}
 <p className="text-xs">One alert per watch. Cancel after any manual entry or exit. Cloud watches cannot read your local journals.</p></section>
}

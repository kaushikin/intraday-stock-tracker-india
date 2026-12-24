'use client';
import {Allocation} from "@/components/Astra";
import { useEffect, useRef, useState } from 'react';
import { personalBook, personalItems, type PersonalBook, type PersonalStock } from '@/lib/personalStocks';
import { fetchScannerData, type ScannerData, type ScanProgress } from '@/lib/scannerFeed';
import { personalReview } from '@/lib/personalReview';
import { runScannerFeed } from '@/lib/candleFeedLock';
import { intradayHours, type IntradayMode } from '@/lib/intradaySession';
import { displayTime } from './DataStatusPanel';
import ManualTradePlan from './ManualTradePlan';
import CashActionNotice from './CashActionNotice';
import ScanRunStatus from './ScanRunStatus';
const money = (n?: number) => n === undefined ? 'Unavailable' : '₹' + n.toLocaleString('en-IN', {minimumFractionDigits:2,maximumFractionDigits:2});
export default function PersonalStocks() {
  const [book,setBook]=useState<PersonalBook|null>(null),[error,setError]=useState(''),[saving,setSaving]=useState(false),[busy,setBusy]=useState(false),[data,setData]=useState<ScannerData|null>(null),[progress,setProgress]=useState<ScanProgress|null>(null),[selected,setSelected]=useState(''),[paused,setPaused]=useState(false),[now,setNow]=useState<Date|null>(null),[mode,setMode]=useState<IntradayMode>('INTRADAY');
  const [scanSummary,setScanSummary]=useState(''),[waiting,setWaiting]=useState(false);
  const [form,setForm]=useState({symbol:'',quantity:'',averagePrice:''});
  const controller=useRef<AbortController|null>(null),running=useRef(false);
  async function load(signal?:AbortSignal) {
    try { const r=await fetch('/api/niftydesk/personal',{cache:'no-store',signal}); const d=await r.json(); if(!r.ok||!d.success)throw Error(d.error||'Could not load the personal list.');setBook(personalBook(d.book));setError(''); }
    catch(e){if(!signal?.aborted)setError(e instanceof Error?e.message:'Could not load the personal list.');}
  }
  useEffect(()=>{const c=new AbortController();void load(c.signal);const tick=()=>setNow(new Date());tick();const timer=setInterval(tick,1000);
    const pause=()=>{if(document.hidden||navigator.onLine===false){setPaused(true);controller.current?.abort();}};
    document.addEventListener('visibilitychange',pause);window.addEventListener('offline',pause);
    return()=>{c.abort();controller.current?.abort();clearInterval(timer);document.removeEventListener('visibilitychange',pause);window.removeEventListener('offline',pause);};},[]);
  async function save(items:PersonalStock[]) {
    if(!book||saving)return;controller.current?.abort();setPaused(true);setSaving(true);setError('');
    try{const r=await fetch('/api/niftydesk/personal',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:personalItems(items),expectedRevision:book.revision})});const d=await r.json();if(!r.ok||!d.success)throw Error(d.error||'Save failed. Reload to check the current list.');setBook(personalBook(d.book));setForm({symbol:'',quantity:'',averagePrice:''});setSelected('');}
    catch(e){setError(e instanceof Error?e.message:'Save failed.');}finally{setSaving(false);}
  }
  async function scan(symbol?:string) {
    if(!book?.items.length||running.current||saving)return;
    if(document.hidden||navigator.onLine===false){setError('Keep the app visible and online to check feeds.');return;}
    running.current=true;const c=new AbortController();controller.current=c;setBusy(true);setPaused(true);setError('');setProgress(null);setScanSummary('');setWaiting(true);
    try{const fresh=await runScannerFeed(c.signal,()=>{setWaiting(false);return fetchScannerData(symbol?[symbol]:book.items.map(i=>i.symbol),c.signal,setProgress);});c.signal.throwIfAborted();setData(old=>symbol&&old?{...fresh,quotes:{...old.quotes,...fresh.quotes},candles:{...old.candles,...fresh.candles},errors:{...old.errors,[symbol]:[],NIFTY:[],...fresh.errors}}:fresh);setPaused(false);const count=symbol?1:book.items.length;setScanSummary(`${symbol?'Share check':'Full scan'} completed · ${count}/${count} shares checked. ${(symbol?[symbol]:book.items.map(i=>i.symbol)).filter(s=>fresh.errors[s]?.length||fresh.errors.NIFTY?.length||!fresh.quotes[s]||!fresh.candles[s]?.length).length} with data errors. WAIT and freshness checks still apply.`);}
    catch(e){setScanSummary('Scan incomplete · WAIT. No completed scan is available from this attempt.');setError(c.signal.aborted?'Feed check paused. Recheck before use.':e instanceof Error?e.message:'Feed check failed.');}
    finally{running.current=false;setBusy(false);setWaiting(false);controller.current=null;}
  }
  const review=now&&book?.items.find(i=>i.symbol===selected)?personalReview(book.items.find(i=>i.symbol===selected)!,data,now,mode,paused||busy):null;
  return <div className="space-y-5"><section className="scanner-card"><h2 className="text-xl font-semibold">My stocks</h2>
    <p className="mt-2 text-sm text-slate-300">Your holdings and watchlist, separate from the paper account. Buy and bearish patterns are prompts to review, not automatic orders or delivery sell instructions.</p>
    <p className="mt-2 text-xs text-slate-400">This list syncs through your private app. Paper journals stay in their existing browser storage. Quantities and average prices are manually supplied; verify corporate-action adjustments with your broker.</p>
    {error&&<p role="alert" className="mt-3 text-amber-200">{error}</p>}
    <div className="mt-3 flex flex-wrap gap-3"><button className="scanner-primary" disabled={!book?.items.length||busy||saving} onClick={()=>void scan()}>{busy?'Checking feeds…':'Check my stocks'}</button><button disabled={busy||saving} className="text-teal-200 underline disabled:opacity-50" onClick={()=>void load()}>Reload saved list</button>{busy&&<button onClick={()=>controller.current?.abort()} className="text-amber-200 underline">Cancel check</button>}</div>
    <label className="mt-4 block text-sm">Paper research window <select aria-label="Personal research mode" className="ml-2 rounded bg-slate-900 p-2" value={mode} disabled={busy} onChange={e=>{setMode(e.target.value as IntradayMode);setPaused(true);}}><option value="INTRADAY">Morning</option><option value="AFTERNOON">Afternoon</option></select></label>
    <p className="mt-2 text-xs text-slate-400">{intradayHours(mode)} IST · on request while visible. Quotes expire after 30 seconds. WAIT means do not start a new paper entry; read the reason and recheck when eligible.</p>
    <ScanRunStatus busy={busy} summary={scanSummary} progress={waiting?'Waiting for another tracker tab to finish…':progress?`${progress.stage==='CANDLES'?'Candle history':'Quote requests checked'}: ${progress.done}/${progress.total}`:'Loading candle history…'}/>
    <details className="mt-4"><summary className="cursor-pointer">Add or edit a share</summary><form className="mt-3 grid gap-3 sm:grid-cols-3" onSubmit={e=>{e.preventDefault();try{const symbol=form.symbol.trim().toUpperCase(),item=personalItems([{symbol,...(form.quantity||form.averagePrice?{quantity:Number(form.quantity),averagePrice:Number(form.averagePrice)}:{})}])[0];void save([...(book?.items||[]).filter(i=>i.symbol!==symbol),item]);}catch(e){setError((e as Error).message);}}}>
      {(['symbol','quantity','averagePrice'] as const).map(k=><label key={k} className="text-xs">{{symbol:'NSE symbol',quantity:'Shares held (optional)',averagePrice:'Average price ₹ (optional)'}[k]}<input className="mt-1 w-full rounded border border-slate-600 bg-slate-950 p-3" value={form[k]} onChange={e=>setForm(v=>({...v,[k]:e.target.value}))} type={k==='symbol'?'text':'number'} step={k==='quantity'?'1':'any'} min={k==='symbol'?undefined:0}/></label>)}
      <p className="text-xs text-slate-400 sm:col-span-3">Leave both holding fields blank for watchlist only. Saving an existing symbol updates its holding fields.</p><button className="scanner-primary" disabled={!book||saving||busy}>Save share</button></form></details>
    {!book&&!error&&<p className="mt-3">Loading personal list…</p>}{book?.items.length===0&&<p className="mt-3">No personal shares saved yet. Add a symbol above.</p>}
  </section>
  {book&&<Allocation items={book.items}/>}
  <section className="grid gap-4 md:grid-cols-2">{book?.items.map(item=>{const r=now?personalReview(item,data,now,mode,paused||busy):null;return <article key={item.symbol} aria-label={`${item.symbol} personal stock`} className="scanner-card min-w-0">
    <div className="flex items-start justify-between gap-2"><h3 className="text-lg font-semibold">{item.symbol}</h3><span className="text-xs text-amber-200">{r?.state==='BUY_REVIEW'?'REVIEW · BUY':r?.state==='BEARISH_REVIEW'?'REVIEW · SELL':r?.avoid?'AVOID':'WAIT'}</span></div>
    <p className="mt-2 text-sm">{item.quantity?`${item.quantity} shares · Average ${money(item.averagePrice)}`:'Watchlist only · no holding quantity supplied'}</p>
    <p className="mt-3 text-xl font-mono">{money(r?.price)} <span className="text-xs text-slate-400">NSE LTP · {r?.candidate?'fresh sample':'reference / recheck'}</span></p>
    <p className="mt-1 text-xs text-slate-400">Exchange time: {r?.quote?.exchangeTime?displayTime(r.quote.exchangeTime):'Not available'}{r?.quote?.exchangeTime&&now?` · ${Math.max(0,Math.floor((+now-Date.parse(r.quote.exchangeTime))/1000))}s old`:''}</p>
    {item.quantity&&<p className="mt-2 text-sm">Indicative holding P/L: {money(r?.grossPnl)} <span className="text-xs text-slate-400">before charges and taxes; not paper P/L</span></p>}
    {r?.candidate&&<p className="nd-signal">Entry {money(r.candidate.entry)} · Stop {money(r.candidate.stop)} · Target {money(r.candidate.target)}</p>}
    <p className="mt-3 text-sm text-slate-300">{r?.reason||'Not checked.'}</p>{r?.problem&&r.problem!==r.reason&&<p className="mt-2 text-xs text-amber-200">{r.problem}</p>}<CashActionNotice symbol={item.symbol}/>
    <div className="mt-3 flex flex-wrap gap-3"><button className="scanner-primary" disabled={busy||saving} onClick={()=>{setSelected(item.symbol);if(!data?.quotes[item.symbol])void scan(item.symbol);}}>Review {item.symbol}</button><button className="text-xs text-teal-200 underline" disabled={busy||saving} onClick={()=>setForm({symbol:item.symbol,quantity:item.quantity?.toString()||'',averagePrice:item.averagePrice?.toString()||''})}>Edit holding</button><button className="text-xs text-slate-400 underline" disabled={busy||saving} onClick={()=>void save(book.items.filter(i=>i.symbol!==item.symbol))}>Remove from list</button></div>
  </article>})}</section>
  {selected&&<section className="scanner-card"><h2 className="text-xl font-semibold">Market review · {selected}</h2><p className="mt-2 text-sm text-slate-400">This uses an intraday paper strategy. A bearish setup is not an instruction to sell your delivery holding. Your holding quantity is never copied into the paper plan.</p><button className="scanner-primary mt-3" disabled={busy||saving} onClick={()=>void scan(selected)}>Refresh selected share</button>
    {review?.details.plan&&now?<ManualTradePlan key={`${selected}:${mode}:${review.details.plan.asOf}:${review.details.plan.side}`} plan={review.details.plan} candles={review.details.candles.slice(-60)} evidence={review.details.evidence} quote={review.quote} now={now} referenceOnly={paused||busy||!review.candidate} onRecheck={()=>void scan(selected)} rechecking={busy}/>:<p className="mt-3 text-amber-200">{review?.reason||'Recheck to load usable candles and a verified instrument.'}</p>}
  </section>}</div>;
}

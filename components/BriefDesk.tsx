'use client';
import {useState,useEffect} from 'react';
import type {Brief} from '@/lib/brief';
import {istDateKey} from '@/lib/marketHours';
const money=(x:number)=>'₹'+x.toFixed(2);
export default function BriefDesk(){
 const [reports,set]=useState<Brief[]>([]),[index,select]=useState(0),[error,fail]=useState('Loading private reports…'),[query,search]=useState('');
 useEffect(()=>{const c=new AbortController();fetch('/api/niftydesk/brief',{cache:'no-store',signal:c.signal}).then(async r=>{
 if(!r.ok)throw Error();const d=await r.json();set(d.reports);fail(d.reports.length?'':'No published sessions yet. The morning worker needs to finish first.');
 }).catch(()=>fail('Report unavailable. Check your sign-in and refresh.'));return()=>c.abort()},[]);
 const b=reports[index];if(!b)return <p role="status">{error}</p>;
 const list=b.ranked.filter(r=>r.watch).slice(0,5);
 return <div className="space-y-4"><section className="scanner-card space-y-3">
 <h2 className="text-xl font-semibold">Daily research · NSE</h2>
 <select className="bg-slate-900 p-2" aria-label="Dated reports" value={index} onChange={e=>select(Number(e.target.value))}>{reports.map((r,i)=><option key={r.at} value={i}>{r.day} · {r.mode}</option>)}</select>
 <p>{b.day!==istDateKey()?'Archived · ':''}Through {b.session} close · {b.ranked.length} ranked · {b.blocked.length} excluded</p>
 <p className="text-amber-200">Research only · WAIT for fresh prices and all paper checks. No trades are recorded here.</p>
 {b.mode==='morning'?<><h3>Morning watchlist</h3><p>{list.map(r=>r.symbol).join(' · ')||'No qualifying shares'}</p><p>Up to five positive Qlib estimates with rising five-day prices, a stronger short trend and no negative or mixed filing signal. Missing filings remain unknown.</p></>:<><h3>Morning watchlist at the close</h3>{b.review?.length?b.review.map(r=><p key={r.symbol}>{r.symbol} · {r.change===null?'Unavailable':r.change+'% close to close'}</p>):'No morning qualifiers.'}<p>Observed price changes only. No assumed entries.</p></>}
 <details><summary>RBI releases and exclusions</summary>{b.macro.map(e=><p key={e.source}>{e.at} · {e.note}</p>)}{b.blocked.map(r=><p key={r.symbol}>{r.symbol} · {r.reason}</p>)}</details>
 </section>
 <section className="scanner-card space-y-3"><h2>Strategy tracker · 30 sessions</h2>
 <p>Each strategy starts with ₹10,000. One long position per day at most. Prior data selects the share, next open enters, 1 ATR stop (minimum 1%), 2R target, stop first on ties, otherwise exit at close. Estimated charges and 0.05% slippage each way.</p>
 {Object.entries(b.strategies).map(([name,v])=><details key={name}><summary>{name} · {money(v.net)} net · {v.wins} wins / {v.losses} losses · {v.trades.length?(100*v.wins/v.trades.length).toFixed(1)+"% historical wins":"No closed trades"}</summary>
 <p>Max drawdown {money(v.drawdown)} · longest losing streak {v.lossStreak} · fees {money(v.fees)}</p>
 {v.trades.map(t=><p key={t.day}>{t.day} · {t.symbol} · {t.reason} · {money(t.net)}</p>)}
 <h3>Recent rolling results</h3>{reports.slice(index,index+10).map(r=><p key={r.at}>{r.day} {r.mode} · {money(r.strategies[name].net)}</p>)}</details>)}
 <p className="text-xs">Overlapping windows, current membership, daily bars and simplified fills can bias results. No live returns. NautilusTrader computes indicators. Qlib fits a ridge model using earlier sessions only. Each replay uses its own simulated account.</p></section>
 <section className="scanner-card space-y-3"><h2>Ranked research</h2><input className="bg-slate-900 p-2" placeholder="Find a share" value={query} onChange={e=>search(e.target.value)}/>
 <p>The review order starts with Qlib percentile points (0–80), adds or subtracts 2 per rising or falling financial or ownership metric and 4 for positive or negative filing tone. Missing evidence adds zero. These weights are untested. Qlib estimates next-session open-to-close change from trend, momentum, range and volume. TradingAgents bull and bear roles use a local rules adapter, without a paid language model.</p>
 {b.ranked.map((r,i)=>r.symbol.includes(query.trim().toUpperCase())&&<details className="border-t border-slate-700 py-3" key={r.symbol}><summary>{i+1}. {r.symbol} {r.personal?'· My stocks':''} · {r.score.toFixed(3)}% model estimate</summary>
 <p>Prior close {money(r.close)} · filings {r.tone}</p><p className="text-teal-200">{r.bull}</p><p className="text-amber-200">{r.bear}</p>
 {r.notes.map((n,k)=><p key={k}>{n.kind} · {n.note} {/^https:\/\/www\.(screener\.in|bseindia\.com)\//.test(n.source)&&<a className="underline" href={n.source} rel="noreferrer" target="_blank">Source</a>}</p>)}
 </details>)}</section></div>
}

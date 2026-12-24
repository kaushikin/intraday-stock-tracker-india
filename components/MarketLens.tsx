'use client';
import {useEffect,useState} from 'react';
import {tone} from '@/lib/marketLens';
import type {Job,LabRow} from '@/lib/researchLab';
import {isIndianMarketOpen} from '@/lib/marketHours';
import {tickWindows} from '@/lib/tickWindow';
type Tick={preview?:string,symbol:string,time:number,price:number};
export function LivePrices(){
 const [enabled,toggle]=useState(false),[state,setState]=useState('Paused'),[ticks,setTicks]=useState<Tick[]>([]),[now,clock]=useState(0),[filter,search]=useState('');
 useEffect(()=>{
 if(!enabled)return;
 let observe=tickWindows();const candles=new Map<string,string>();
 let source:EventSource|undefined,retry:ReturnType<typeof setTimeout>|undefined,failures=0,last=Date.now();
 function stop(){source?.close();source=undefined;clearTimeout(retry);setTicks([])}
 function reconnect(reason:string){
 if(reason!=="Renewing feed"){observe=tickWindows();candles.clear()}
 stop();setState(reason);const delay=reason==='Renewing feed'?1000:Math.min(60000,5000*2**Math.min(4,failures++));
 retry=setTimeout(connect,delay);
 }
 function connect(){
 stop();
 if(document.hidden||!navigator.onLine){setState('Paused · reopen online');return}
 if(!isIndianMarketOpen()){setState('Market closed · waiting for session');retry=setTimeout(connect,30000);return}
 if(!window.EventSource){setState('Streaming unsupported in this browser');return}
 last=Date.now();setState('Connecting…');
 const current=new EventSource('/api/niftydesk/ticks');source=current;
 current.onerror=()=>{if(source===current)reconnect('Disconnected · retrying')};
 current.onmessage=e=>{
 if(current!==source)return;
 last=Date.now();const msg=JSON.parse(e.data);
 if(msg.end)return reconnect(msg.end);
 if(msg.state)setState(msg.state);
 for(const [symbol,time,price] of msg.observations||[]){
 const bar=observe({symbol,time,price});
 if(bar)candles.set(symbol,'Indicative 5m OHLC '+new Date(bar.start).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'})+' IST · '+[bar.open,bar.high,bar.low,bar.close].join(' / '));
 }
 if(msg.ticks){failures=0;setState('Receiving prices');setTicks(prev=>{const m=new Map(prev.map(t=>[t.symbol,t]));for(const t of msg.ticks)m.set(t.symbol,{...t,preview:candles.get(t.symbol)});return Array.from(m.values()).sort((a,b)=>a.symbol.localeCompare(b.symbol))})}
 };
 }
 const timer=setInterval(()=>{clock(Date.now());if(source&&(!isIndianMarketOpen()||Date.now()-last>32000))reconnect('Feed paused')},1000);
 document.addEventListener('visibilitychange',connect);window.addEventListener('online',connect);window.addEventListener('offline',connect);connect();
 return()=>{clearInterval(timer);stop();document.removeEventListener('visibilitychange',connect);window.removeEventListener('online',connect);window.removeEventListener('offline',connect)};
 },[enabled]);
 const fresh=ticks.filter(t=>now>=t.time&&now-t.time<=30000);
 return <section className="scanner-card space-y-3"><h2 className="text-xl font-semibold">Angel One · live prices</h2>
 <button className="scanner-primary" onClick={()=>toggle(!enabled)}>{enabled?'Stop live prices':'Start live prices'}</button>
 <p>{enabled?state+' · '+fresh.length+' fresh':'Off'} · NSE cash and Nifty 50 index. Display only while visible. Recheck at the desk before a paper entry.</p>
 {enabled&&<><input className="rounded bg-slate-900 p-2" placeholder="Filter live symbols" value={filter} onChange={e=>search(e.target.value)}/>
 <div className="max-h-64 overflow-auto">{ticks.filter(t=>t.symbol.includes(filter.trim().toUpperCase())).map(t=><div className="flex justify-between gap-2 py-1" key={t.symbol}><strong>{t.symbol}{t.preview&&<small className="block">{t.preview} · sampled prices only</small>}</strong><span>{fresh.includes(t)?'₹'+t.price.toFixed(2):'STALE · WAIT'}</span><span>{new Date(t.time).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'})} IST</span></div>)}</div></>}
 </section>
}
export function InstitutionPanel({job}:{job:Job}){
 const flow=job.institutions;
 if(!flow)return <p>Daily institutional data unavailable for this scan.</p>;
 const side=(v:number)=>v>0?'net buying':v<0?'net selling':'flat';
 return <details><summary>Market cash flows · {flow.asOf} · FII {side(flow.days[0].fii)} · DII {side(flow.days[0].dii)}</summary>
 {flow.days.map(d=><p key={d.date}>{d.date} · FII {d.fii} · DII {d.dii}</p>)}
 <p>{flow.days.length} reported days · FII {flow.days.reduce((v,d)=>v+d.fii,0).toFixed(2)} · DII {flow.days.reduce((v,d)=>v+d.dii,0).toFixed(2)} · ₹ crore, provisional market totals. <a className="underline" href={flow.source}>Moneycontrol</a></p></details>
}
export function FilingPanel({row}:{row:LabRow}){
 const result=tone(row.automatic||[],Date.parse(row.at)),stake=row.automatic?.find(e=>e.kind==='Ownership');
 return <details><summary>Filing sentiment · {result.label} · {result.details.length} items</summary>
 <p>Rule-based balance {result.balance} / ±100 at scan time. Weight halves every seven days. No price forecast.</p>
 {result.details.map(d=><a className="block underline" href={d.source} key={d.source} target="_blank" rel="noreferrer">{d.at} · {d.label} · {d.why}</a>)}
 {stake?<a className="block underline" href={stake.source}>{stake.note} · percentage points, delayed holdings</a>:<p>Quarterly ownership unavailable</p>}</details>
}

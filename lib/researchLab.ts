import type { CandleData } from '@/contexts/AppContext';
import { estimateCashCharges } from './brokerCharges';
import { istDateKey } from './marketHours';

export type Evidence={symbol:string,kind:'Ownership'|'News'|'Macro'|'Fundamentals',source:string,at:string,note:string};
export function evidence(lines:string,now=Date.now()):Evidence[]{
 if(!lines.trim())return [];
 return lines.trim().split('\n').map(line=>{
 const [kind,symbol,at,source,note,...extra]=line.split('|').map(v=>v.trim());
 if(!['News','Macro','Fundamentals'].includes(kind)||!/^([A-Z0-9&-]+|\*)$/.test(symbol)||!note||extra.length||!/^https:\/\//.test(source)||!new URL(source).hostname||!/(Z|[+-]\d\d:\d\d)$/.test(at)||!(Date.parse(at)<=now))throw Error('Check evidence fields, HTTPS source and timestamp with timezone.');
 return {kind,symbol,at,source,note} as Evidence;
 });
}
// One hypothetical long breakout per session. Decisions use only closed bars.
// A gap through a stop fills at the worse open. Ambiguous bars hit stop first.
export function replay(bars:CandleData[],baseline=false){
 if(bars.some((b,i)=>!Number.isFinite(Date.parse(b.time))||(i>0&&Date.parse(b.time)<=Date.parse(bars[i-1].time))||
 [b.open,b.high,b.low,b.close].some(n=>!Number.isFinite(n)||n<=0)||b.low>Math.min(b.open,b.close)||b.high<Math.max(b.open,b.close)))throw Error('Invalid replay sequence');
 const trades=[];let net=0,month=0,key='',rejected=0;
 for(const day of Array.from(new Set(bars.map(b=>istDateKey(new Date(b.time)))))){
 const a=bars.filter(b=>istDateKey(new Date(b.time))===day);
 if(key!==day.slice(0,7)){key=day.slice(0,7);month=0}
 for(let i=5;i<a.length-1;i++){
 const prev=a.slice(i-5,i),signal=a[i];
 if(!baseline&&signal.close<=Math.max(...prev.map(b=>b.high)))continue;
 const stop=Math.min(...prev.map(b=>b.low)),entry=a[i+1].open*1.0005,r=entry-stop,target=entry+2*r;
 let qty=r>0&&stop>0?Math.min(Math.floor((10000+Math.min(0,net))/entry),Math.floor(100/r)):0;
 while(qty>0){
 const costs=estimateCashCharges(entry,stop*.9995,qty).total,loss=(entry-stop*.9995)*qty+costs;
 if(entry*qty+costs<=10000+Math.min(net,0)&&loss<=Math.min(100,200,1000+month))break;
 qty--;
 }
 if(!qty){rejected++;break}
 for(let j=i+1;j<a.length;j++){
 const b=a[j],hit=b.low<=stop,win=!hit&&b.high>=target;
 if(!hit&&!win&&j<a.length-1)continue;
 const exit=(hit?Math.min(stop,b.open):win?target:b.close)*.9995;
 const fees=estimateCashCharges(entry,exit,qty).total,pnl=(exit-entry)*qty-fees;
 trades.push({id:(baseline?"base":"breakout")+":"+day,day,signal:signal.time,entered:a[i+1].time,exited:b.time,entry,exit,stop,target,qty,fees,pnl,reason:hit?'Stop':win?'Target':'Last observed bar'});
 net+=pnl;month+=pnl;break;
 }
 break;
 }
 }
 return {trades,net,rejected,wins:trades.filter(t=>t.pnl>0).length,losses:trades.filter(t=>t.pnl<0).length};
}
export function performance(r:ReturnType<typeof replay>){
 let balance=0,peak=0,drawdown=0,fees=0;
 for(const t of r.trades){balance+=t.pnl;peak=Math.max(peak,balance);drawdown=Math.max(drawdown,peak-balance);fees+=t.fees}
 return {net:r.net,fees,drawdown,count:r.trades.length,wins:r.wins,rate:r.trades.length?r.wins*100/r.trades.length:null,rejected:r.rejected};
}
export function segments(bars:CandleData[]){
 const day=(b:CandleData)=>istDateKey(new Date(b.time));
 const days=Array.from(new Set(bars.map(day)));
 if(days.length<3)return [];
 const i=Math.max(1,Math.floor(days.length*.6)),j=Math.max(i+1,Math.floor(days.length*.8));
 return [days.slice(0,i),days.slice(i,j),days.slice(j)].map((dates,k)=>{
 const input=bars.filter(b=>dates.includes(day(b)));
 return {phase:['Development','Validation','Held out'][k],start:dates[0],end:dates.at(-1),strategy:performance(replay(input)),baseline:performance(replay(input,true))};
 });
}
export type LabRow={segments?:ReturnType<typeof segments>,automatic?:Evidence[],symbol:string,personal:boolean,nifty:boolean,at:string,price?:number,exchange?:string,issue?:string,pattern:string,reason:string,flow:string,market:string,history:string,replay?:ReturnType<typeof replay>};
export type Job={autoResume?:boolean,cooldowns?:number,institutions?:ReturnType<typeof import('./marketLens').flows>,macro?:Evidence[],id:string,day:string,mode:'cash'|'swing',symbols:string[],personal:string[],members:string[],rows:LabRow[],state:'running'|'paused'|'complete'|'stopped',message:string,updated:number,lease:string,retries:number,retryAt?:number};
export function pending(job:Job){const done=new Set(job.rows.map(r=>r.symbol));return job.symbols.filter(s=>!done.has(s))}
export function status(job:Job,now=Date.now()){
 return job.state==='running'&&now-job.updated>115000?'interrupted':job.state;
}

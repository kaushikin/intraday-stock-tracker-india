import {canRecover} from './scanRecovery';
import {notifyPhone} from './verificationPush';
import {NextRequest,NextResponse} from 'next/server';
import {alertRedis} from './goldPetalAlertStore';
import {personalStore,personalStoreKey} from './personalStockStore';
import {getISTMinutes,isIndianMarketOpen,istDateKey} from './marketHours';
import {GET as stream} from '@/app/api/niftydesk/ticks/route';
import {POST as quotes} from '@/app/api/market/quote/route';
import {GET as current,POST as start} from '@/app/api/niftydesk/research/route';
import {angelBudget} from './angelRateLimit';
import type {Job} from './researchLab';
const send=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export function windowOpen(now:Date){
 return istDateKey(now)==='2026-12-24'&&getISTMinutes(now)>=600&&isIndianMarketOpen(now);
}
export function exhausted(j:Job,now=Date.now()){
 return j.state==='paused' && !j.autoResume && (j.cooldowns||0)>3 && !!j.retryAt && j.retryAt<=now;
}
export function coverage(j:Job){
 const expected=new Set([...j.members,...j.personal]),actual=new Set(j.rows.map(r=>r.symbol));
 return {exhausted:exhausted(j),message:j.message,retryAt:j.retryAt,id:j.id,mode:j.mode,state:j.state,total:expected.size,checked:actual.size,nifty:j.members.filter(s=>actual.has(s)).length,personal:j.personal.filter(s=>actual.has(s)).length,
 complete:j.state==='complete'&&new Set(j.members).size===50&&j.rows.length===expected.size&&actual.size===expected.size&&[...expected].every(s=>actual.has(s)),
 warnings:j.rows.filter(r=>r.issue).length,retries:j.retries,fresh:j.mode==='cash'?j.rows.filter(r=>{const ms=Date.parse(r.at)-Date.parse(r.exchange||'');return ms>=0&&ms<=30000}).length:null,
 filings:j.rows.filter(r=>r.automatic?.some(n=>n.kind==='News')).length,financials:j.rows.filter(r=>r.automatic?.some(n=>n.kind==='Fundamentals')).length,macro:j.macro?.length||0};
}
export async function verify(req:NextRequest,op:string){
 if(!windowOpen(new Date()))return send({},403);
 const key=personalStoreKey()+':check:20261224:',id=req.headers.get('x-check-id');
 if(!id||!/^\d{1,24}$/.test(id))return send({},400);
 const get=(k:string)=>alertRedis(['GET',key+k]);
 const once=(k:string,v:string)=>alertRedis(['SET',key+k,v,'NX','EX',604800]);
 const read=async()=>{const r=await current();if(!r.ok)throw Error();return (await r.json()).job as Job|null};
 const request=(body:unknown)=>new NextRequest(req.url,{method:'POST',headers:{origin:req.nextUrl.origin},body:JSON.stringify(body)});
 if(op==='notify'){
 const owner=await get('owner');
 if(owner&&owner!==id)return send({},403);
 await notifyPhone();
 return send({ok:true});
 }
 if(op==='begin'){
 const prev=await read();
 if(prev&&prev.state!=='complete'&&prev.state!=='stopped')return send({error:'Unfinished scan'},409);
 const book=await personalStore.read();
 if(!await once('owner',id))return send({},409);
 await once('revision',book.revision);
 if(prev)await once('backup',JSON.stringify(prev));
 return send({ok:true});
 }
 if(await get('owner')!==id)return send({},403);
 if(op==='review'){
 const raw=await get('result');
 return raw?send(JSON.parse(raw)):send({},404);
 }
 if(op==='save'){
 const body=await req.text();if(body.length>18000)return send({},400);
 const report={...JSON.parse(body),unchanged:(await personalStore.read()).revision===await get('revision'),updated:new Date().toISOString()};
 await alertRedis(['SET',key+'result',JSON.stringify(report),'EX',2592000]);return send({ok:true});
 }
 if(op==='progress'){
 const j=await read();if(!j||j.id!==await get(j.mode))return send({},409);
 if(canRecover(j,Date.now())&&j.day===istDateKey()){
 const r=await start(request({action:'resume',id:j.id,continuation:j.lease}));
 if(r.status===202)return send(coverage((await r.json()).job));
 }
 return send(coverage(j));
 }
 const budget=await angelBudget.status();if(budget.retryAfterMs>5000)return send({},429);
 if(op==='stream')return stream(req);
 if(op==='quote')return quotes(request({items:['NIFTY','HDFCBANK','ICICIBANK'].map(symbol=>({symbol,exchange:'NSE',token:'resolve'}))}));
 if(op==='cash'||op==='swing'){
 const prev=await read();
 const stalled=op==='swing'&&prev&&exhausted(prev);
 if(prev&&prev.state!=='complete'&&prev.state!=='stopped'&&!stalled)return send({},409);
 if(op==='swing'){
 if(!prev||prev.id!==await get('cash')||(!coverage(prev).complete&&!stalled))return send({},409);
 if(!await once('cashBackup',JSON.stringify(prev)))return send({},409);
 }
 if(!await once('started-'+op,id))return send({},409);
 const r=await start(request({action:'start',mode:op}));
 if(r.status!==202)return send({},409);
 const j=(await r.json()).job;await once(op,j.id);return send(coverage(j));
 }
 return send({},400)
}

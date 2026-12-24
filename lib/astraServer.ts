import {NextRequest} from 'next/server';
import {randomUUID} from 'node:crypto';
import {alertRedis as redis} from './goldPetalAlertStore';
import {petalAlerts,validSubscription} from './goldPetalAlertServer';
import {personalStoreKey} from './personalStockStore';
import {isIndianMarketOpen} from './marketHours';
import {cashDataProblem} from './reviewDataStatus';
import {angelBudget} from './angelRateLimit';
import {POST as quotes} from '@/app/api/market/quote/route';
import {levelState,validWatch,type Watch} from './astra';
import type {PushSubscription} from 'web-push';
type Entry={id:string,w:Watch,sub:PushSubscription};
const key=()=>personalStoreKey()+':astra:v1';
async function list(){
 const raw:string[]=await redis(['HVALS',key()])||[];
 return raw.map(x=>JSON.parse(x) as Entry).filter(x=>validWatch(x.w,Date.now()));
}
export async function watchList(){
 const rows=await list();
 return {rows:rows.map(({id,w})=>({id,w})),health:JSON.parse(await redis(['GET',key()+':health'])||'null')};
}
export async function changeWatch(body:{cancel?:string,watch:Watch,subscription:unknown}){
 if(body.cancel&&/^[a-f0-9-]{36}$/.test(body.cancel)){
 await redis(['HDEL',key(),body.cancel]);return;
 }
 const w=body.watch;
 if(!validWatch(w,Date.now())||Object.keys(w).some(k=>!['symbol','entry','stop','target','side','mode','until','kind','entered'].includes(k)))throw Error();
 const sub=validSubscription(body.subscription);
 const id=randomUUID();
 const ok=await redis(['EVAL',`local data=redis.call('HGETALL',KEYS[1])
 for i=1,#data,2 do local x=cjson.decode(data[i+1])
 if x.w['until']<=tonumber(ARGV[3]) or (x.w.symbol==ARGV[4] and x.w.kind==ARGV[5]) then redis.call('HDEL',KEYS[1],data[i]) end end
 if redis.call('HLEN',KEYS[1])>=10 then return 0 end
 redis.call('HSET',KEYS[1],ARGV[1],ARGV[2]);redis.call('EXPIRE',KEYS[1],1209600);return 1`,1,key(),id,JSON.stringify({id,w,sub}),Date.now(),w.symbol,w.kind]);
 if(ok!==1)throw Error();
}
export async function pollWatches(){
 if(!isIndianMarketOpen())return;
 const rows=await list();
 if(!rows.length||!await redis(['SET',key()+':busy','1','NX','EX',90]))return;
 const health=(state:string)=>redis(['SET',key()+':health',JSON.stringify({at:Date.now(),state}),'EX',86400]);
 try{
 if((await angelBudget.status()).retryAfterMs>0){await health('Angel cooldown · WAIT');return}
 const items=Array.from(new Set(rows.map(x=>x.w.symbol)),symbol=>({symbol,exchange:'NSE',token:'resolve'}));
 const res=await quotes(new NextRequest('https://localhost/api/market/quote',{method:'POST',body:JSON.stringify({items})}));
 if(!res.ok)throw Error();
 const data=await res.json();
 if(!data.success||!Array.isArray(data.quotes))throw Error();
 let sent=0,failed=0;
 for(const {w,id,sub} of rows){
 const matches=data.quotes.filter((q:{symbol:string})=>q.symbol===w.symbol);
 const q=matches.length===1?matches[0]:undefined;
 const state=levelState(w,q,new Date());
 if(!q||cashDataProblem(q,new Date())||state==='WAIT'&&w.kind==='exit'){failed++;continue}
 if(!['ENTRY REVIEW','STOP HIT','TARGET HIT','EXIT REVIEW'].includes(state))continue;
 if(!await redis(['HEXISTS',key(),id])||levelState(w,q,new Date())!==state)continue;
 if(!await redis(['SET',key()+':sent:'+id,'1','NX','EX',1209600]))continue;
 try{
 await petalAlerts.sendBrowserAlert(sub,{kind:'ASTRA',title:w.symbol+' · '+state,
 body:'NSE · '+w.side+' plan · Last ₹'+q.price+' at '+new Date(q.exchangeTime).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'})+' IST. Recheck data. No order or fill.',
 expiresAt:Date.now()+120000,tag:id},120);
 sent++;await redis(['HDEL',key(),id]);
 }catch{failed++;await redis(['DEL',key()+':sent:'+id])}
 }
 await health(sent+' sent · '+failed+' unavailable · sampled prices only');
 }catch{await health('Check failed · WAIT for next sample');throw Error('Alert check incomplete')}
}

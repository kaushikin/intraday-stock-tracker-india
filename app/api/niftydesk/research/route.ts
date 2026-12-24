import {indexBucket,reusableIndex,throttleDelay} from '@/lib/scanRecovery';
import {macroResearch,stockResearch,institutional} from '@/lib/automatedResearch';
import {NextRequest,NextResponse} from 'next/server';
import {waitUntil} from '@vercel/functions';
import {randomUUID} from 'node:crypto';
import {personalStore,personalStoreKey} from '@/lib/personalStockStore';
import {alertRedis} from '@/lib/goldPetalAlertStore';
import {getNifty50Universe} from '@/lib/nifty50';
import {istDateKey,getISTMinutes} from '@/lib/marketHours';
import {personalReview} from '@/lib/personalReview';
import {screenSwing} from '@/lib/swingStrategy';
import {pending,status,replay,segments,type Job,type LabRow} from '@/lib/researchLab';
import {POST as candles} from '@/app/api/market/candles/route';
import {POST as daily} from '@/app/api/market/daily/route';
import {POST as quotes} from '@/app/api/market/quote/route';
import {validateCandles,candleContinuityProblem} from '@/lib/marketDataQuality';
export const dynamic='force-dynamic';
export const maxDuration=300;
const key=()=>personalStoreKey().replace('personal-stocks:v1','research:v1');
async function read(mode?:string,id?:string){
 const keys=['cash','swing'].map(m=>key()+':'+m);
 const data:string[]=await alertRedis(['MGET',...keys,key()]);
 const jobs=data.map(x=>JSON.parse(x||'null') as Job|null);
 const legacy=jobs.pop();
 if(legacy&&!jobs.some(j=>j?.mode===legacy.mode)){
 const k=key()+':'+legacy.mode;
 await alertRedis(['SET',k,JSON.stringify(legacy),'NX','EX',86400]);
 jobs.push(JSON.parse(await alertRedis(['GET',k])||'null'));
 }
 return jobs.filter((j):j is Job=>!!j&&(!mode||j.mode===mode)&&(!id||j.id===id)).sort((a,b)=>b.updated-a.updated)[0]||null;
}
const send=(data:unknown,code=200)=>NextResponse.json(data,{status:code,headers:{'Cache-Control':'private, no-store'}});
async function save(job:Job,expected:string){
 job.updated=Date.now();
 return await alertRedis(['EVAL',"local x=redis.call('GET',KEYS[1]); if (x and cjson.decode(x).lease or '')~=ARGV[1] then return 0 end; redis.call('SET',KEYS[1],ARGV[2],'EX',86400);return 1",1,key()+':'+job.mode,expected,JSON.stringify(job)])===1;
}
export async function GET(req?:NextRequest){try{return send({job:await read(req?.nextUrl.searchParams.get("mode")||undefined)})}catch{return send({error:'Scan storage unavailable. Recheck shortly.'},503)}}
class Hold extends Error{constructor(message:string,public delay=0,public auto=false){super(message)}}
async function batch(route:(req:NextRequest)=>Promise<Response>,body:unknown,j:Job){
 for(let i=0;;i++){
 try{
 const res=await route(new NextRequest('https://localhost/api/market',{method:'POST',body:JSON.stringify(body)}));
 const d=await res.json(),errors=[...(d.errors||[]),d];
 const blocked=errors.find(e=>e.retryAfterMs>0||[401,403,429].includes(e.providerStatus)||/LIMIT|AUTH|ACCESS|TRACKING|rate.?limit|too many requests|session expired/i.test([e.code,e.error].join(' ')));
 const wait=throttleDelay(blocked||d,res.status);
 if(wait)throw new Hold('Angel One cooldown. Saved progress is preserved.',wait,true);
 if(blocked||[401,403,429].includes(res.status))throw new Hold('Angel access or request budget paused. Check Data health.',Math.max(60000,Number(blocked?.retryAfterMs)||0));
 if(!res.ok||!d.success||errors.some(e=>e.retryable||/timed out|network/i.test(e.error||'')))throw Error();
 return d;
 }catch(e){if(e instanceof Hold)throw e;if(i)throw new Hold('Batch unavailable after retry. Resume from the saved count.',30000,true);j.retries++;await new Promise(r=>setTimeout(r,2000))}
 }
}
async function work(j:Job){
 const start=Date.now(),swing=j.mode==='swing';
 try{
 let lastHistory=0;
 const history=async(symbols:string[])=>{
 const spacing=swing?0:j.cooldowns?10000:5500;
 const delay=spacing-(Date.now()-lastHistory);
 if(delay>0)await new Promise(r=>setTimeout(r,delay));
 if((await read(j.mode))?.lease!==j.lease)throw new Hold('Scan changed.');
 lastHistory=Date.now();
 return batch(swing?daily:candles,{symbols,screenOnly:swing},j);
 };
 if(!j.macro?.length)[j.macro,j.institutions]=await Promise.all([macroResearch(),institutional()]);
 let bucket='',idx:import('@/contexts/AppContext').CandleData[]=[];
 async function refreshIndex(){
 const time=new Date(),next=indexBucket(j.mode,time);
 if(bucket===next&&idx.length)return;
 const cache=key()+':index:'+j.id+':'+next;
 try{
 const cached=JSON.parse(await alertRedis(['GET',cache])||'null');
 if(reusableIndex(j.mode,cached,time)){idx=cached;bucket=next;return}
 }catch{/* A cache miss still requires verified provider data. */}
 const index=await history(['NIFTY']);idx=index.candles.NIFTY;
 if(!idx||idx.length<2||index.errors?.length)throw new Hold('Nifty history unavailable. Check Data health.',60000);
 bucket=next;
 if(reusableIndex(j.mode,idx,new Date()))await alertRedis(['SET',cache,JSON.stringify(idx),'EX',swing?1800:300]).catch(()=>{});
 }
 while(pending(j).length){
 if(j.day!==istDateKey())throw new Hold('Session date changed. Start a new scan.');
 if(Date.now()-start>150000){
 j.state='paused';j.message='Continuing from saved progress…';
 if(await save(j,j.lease))await fetch('https://intraday-stock-tracker-india.vercel.app/api/niftydesk/research',{method:'POST',redirect:'error',headers:{cookie:'app_auth='+process.env.APP_AUTH_TOKEN,origin:'https://intraday-stock-tracker-india.vercel.app','Content-Type':'application/json'},body:JSON.stringify({action:'resume',id:j.id,continuation:j.lease}),signal:AbortSignal.timeout(15000)});
 return;
 }
 await refreshIndex();
 const symbols=pending(j).slice(0,1);
 if((await read(j.mode))?.lease!==j.lease)return;
 const [h,automatic]=await Promise.all([history(symbols),Promise.all(symbols.map(stockResearch))]);
 const q=swing?null:await batch(quotes,{items:symbols.map(symbol=>({symbol,exchange:'NSE',token:'resolve'}))},j);
 const now=new Date();
 for(const symbol of symbols){
 const bars=h.candles[symbol]||[],last=bars.at(-1),prior=bars.at(-2);
 const matches=q?.quotes?.filter((x:any)=>x.symbol===symbol)||[],quote=matches.length===1?matches[0]:undefined;
 const issue=h.errors?.find((x:any)=>x.symbol===symbol)?.error||(!bars.length?'Missing history':undefined);
 const quoteError=q?.errors?.find((x:any)=>x.symbol===symbol||x.symbols?.includes(symbol)||(!x.symbol&&!x.symbols))?.error;
 const row:LabRow={automatic:automatic[symbols.indexOf(symbol)],symbol,personal:j.personal.includes(symbol),nifty:j.members.includes(symbol),at:now.toISOString(),price:quote?.price,exchange:quote?.exchangeTime,issue,pattern:'WAIT',reason:issue||'',history:bars.length+' bars · '+(last?.time||'unavailable'),market:'Nifty '+(idx.at(-1)!.close>=idx.at(-2)!.close?'up':'down')+' vs preceding bar · '+idx.at(-1)!.time,flow:'Volume '+(last?.volume??'unknown')+' vs '+(prior?.volume??'unknown')+' prior bar'};
 if(!issue&&swing){
 const result=screenSwing(symbol,bars,idx as import("@/lib/swingStrategy").DailyBar[],h.ticks[symbol],now);
 row.pattern=result.status;row.reason=result.reasons.join(' ');if(result.status==='DATA')row.issue=row.reason;
 }else if(!issue){
 const review=personalReview({symbol},{candles:{[symbol]:bars,NIFTY:idx},quotes:{[symbol]:quote},errors:quoteError?{[symbol]:[quoteError]}:{},completedAt:row.at},now,getISTMinutes(now)>=780?'AFTERNOON':'INTRADAY');
 row.issue=quoteError||review.problem||undefined;row.pattern=review.state;row.reason=review.reason||'Recheck required';
 const v=validateCandles(bars,now);
 if(!v.errors.length&&!candleContinuityProblem(v.bars,'cash')){
 const completed=v.bars.filter(b=>Date.parse(b.time)+300000<=+now);
 row.replay=replay(completed);
 row.segments=segments(completed.filter(b=>istDateKey(new Date(b.time))<istDateKey(now)));
 }
 }
 j.rows.push(row);
 }
 if(!await save(j,j.lease))return;
 }
 j.state='complete';j.message='All shares checked. Review data warnings separately.';
 }catch(e){
 j.state='paused';j.message=e instanceof Hold?e.message:'Scan interrupted. Resume from the last saved share.';
 if(e instanceof Hold&&e.delay)j.retryAt=Date.now()+e.delay;
 if(e instanceof Hold&&e.auto){
 j.cooldowns=(j.cooldowns||0)+1;
 j.autoResume=j.cooldowns<=3;
 if(j.autoResume){
 j.retries++;j.message+=' Automatic retry after '+new Date(j.retryAt!).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'})+' IST.';
 if(!await save(j,j.lease))return;
 if(Date.now()-start+e.delay<265000){
 await new Promise(resolve=>setTimeout(resolve,e.delay));
 const current=await read(j.mode);
 if(current?.lease===j.lease&&current.state==='paused'&&current.autoResume&&current.day===istDateKey())
 await fetch('https://intraday-stock-tracker-india.vercel.app/api/niftydesk/research',{method:'POST',redirect:'error',headers:{cookie:'app_auth='+process.env.APP_AUTH_TOKEN,origin:'https://intraday-stock-tracker-india.vercel.app','Content-Type':'application/json'},body:JSON.stringify({action:'resume',id:j.id,continuation:j.lease}),signal:AbortSignal.timeout(15000)});
 }
 return;
 }
 j.message+=' Automatic retries exhausted. Check Data health before resuming.';
 }
 }
 await save(j,j.lease);
}
export async function POST(req:NextRequest){
 if(req.headers.get('origin')!==req.nextUrl.origin)return send({error:'Origin mismatch'},403);
 try{
 const {action,mode,id,continuation}=await req.json(),old=await read(mode,action==="start"?undefined:id),lease=randomUUID();
 if(action==='recover'&&old&&old.day===istDateKey()&&old.lease===continuation&&
 (status(old)==='interrupted'||(old.state==='paused'&&(old.autoResume||old.message.startsWith('Continuing from'))))&&old.retries<12){
 const next={...old,state:'running' as const,lease,retries:old.retries+1,autoResume:false,retryAt:undefined};
 if(old.retryAt&&old.retryAt>Date.now()||!await save(next,old.lease))return send({},409);
 waitUntil(work(next).catch(()=>{}));return send({job:next},202)
 }
 if(continuation&&old?.lease!==continuation)return send({error:'Superseded'},409);
 if(action==='stop'&&old&&old.id===id&&old.state!=='complete'){
 const stopped={...old,state:'stopped' as const,lease,message:'Stopped by you.'};
 return await save(stopped,old.lease)?send({job:stopped}):send({error:'Scan changed. Refresh.'},409);
 }
 if(old&&status(old)==='running')return send({job:old});
 if(old?.retryAt&&old.retryAt>Date.now())return send({error:'Wait for the displayed cooldown before retrying.'},429);
 let j:Job;
 if(action==='resume'&&old&&old.id===id&&old.state!=='complete'&&old.day===istDateKey()){
 j={...old,state:'running',message:'Resuming saved list',lease,retryAt:undefined,autoResume:false,cooldowns:!continuation&&(old.cooldowns||0)>3?1:old.cooldowns};
 }else if(action==='start'&&['cash','swing'].includes(mode)){
 const u=await getNifty50Universe(),members=u.members.map(m=>m.symbol),personal=(await personalStore.read()).items.map(i=>i.symbol);
 if(u.asOf!==istDateKey()||new Set(members).size!==50)throw Error();
 j={id:randomUUID(),day:u.asOf,mode,members,personal,symbols:Array.from(new Set([...members,...personal])),rows:[],state:'running',message:'Reading Angel One batches',updated:Date.now(),lease,retries:0};
 }else return send({error:'Start a new scan for this session.'},400);
 if(!await save(j,old?.lease||''))return send({error:'Another scan started. Refresh.'},409);
 waitUntil(work(j).catch(()=>{}));return send({job:j},202);
 }catch{return send({error:'Could not verify the list or reach private scan storage. Retry shortly.'},503)}
}

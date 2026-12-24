import {pollWatches} from '@/lib/astraServer';
import {verify} from '@/lib/cloudVerification';
import {NextRequest,NextResponse} from 'next/server';
import {runnerAuth} from '@/lib/runnerAuth';
import {GET as reports,POST as publish} from '../brief/route';
import {GET as scan,POST as restart} from '../research/route';
import {POST as daily} from '../../market/daily/route';
import {getNifty50Universe} from '@/lib/nifty50';
import {personalStore} from '@/lib/personalStockStore';
import {getIndianMarketStatus,istDateKey,getISTMinutes} from '@/lib/marketHours';
import {verifiedSession} from '@/lib/tradingCalendar';
export const dynamic='force-dynamic';
export const maxDuration=300;
const send=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(req:NextRequest){
 const op=req.nextUrl.searchParams.get('op');
 if(!await runnerAuth(req.headers.get('authorization'),op==='probe'))return send({error:'Unauthorized'},401);
 if(op==='probe')return send({ready:true});
 try{
 if(op==='astra'){for(const mode of ['cash','swing']){
 const u=new URL(req.url);u.searchParams.set('mode',mode);
 const j=(await (await scan(new NextRequest(u))).json()).job;
 if(j&&(j.state==='paused'||(j.state==='running'&&Date.now()-j.updated>115000)))
 await restart(new NextRequest(u,{method:'POST',headers:{origin:u.origin},body:JSON.stringify({action:'recover',mode,id:j.id,continuation:j.lease})}));
 }
 await pollWatches();return send({ok:true})}
 if(op?.startsWith('check-'))return await verify(req,op.slice(6));
 const day=istDateKey(),session=getIndianMarketStatus(),minutes=getISTMinutes();
 if(!verifiedSession(day)||!((session==='BEFORE_OPEN'&&minutes>=420)||(session==='AFTER_CLOSE'&&minutes>=960)))return send({error:'Outside research window'},409);
 const mode=session==='BEFORE_OPEN'?'morning':'close';
 const busy=await scan();if(!busy.ok||(await busy.json()).job?.state==='running')return send({error:'Active scan or unavailable storage'},409);
 const universe=await getNifty50Universe(),personal=(await personalStore.read()).items.map(x=>x.symbol);
 if(universe.asOf!==day||universe.members.length!==50)return send({},503);
 const symbols=Array.from(new Set([...universe.members.map(m=>m.symbol),...personal]));
 if(op==='init'){
 const history=await reports();if(!history.ok)return send({},503);
 const today=(await history.json()).reports.filter((b:any)=>b.day===day);
 const morning=today.find((b:any)=>b.mode==='morning');
 return send({day,mode,symbols,personal,done:today.some((b:any)=>b.mode===mode),morning:morning&&{day,session:morning.session,ranked:morning.ranked.map(({symbol,close,watch}:any)=>({symbol,close,watch}))}});
 }
 const body=await req.json();
 if(op==='daily'&&Array.isArray(body.symbols)&&body.symbols.length<=2&&body.symbols.every((s:string)=>symbols.includes(s))){
 return daily(new NextRequest(req.url,{method:'POST',signal:req.signal,body:JSON.stringify({symbols:body.symbols})}));
 }
 if(op==='publish'&&body.mode===mode){
 const got=new Set([...body.ranked,...body.blocked].map(r=>r.symbol));
 if(got.size!==symbols.length||symbols.some(s=>!got.has(s)))return send({},409);
 return publish(new NextRequest(req.url,{method:'POST',headers:{origin:req.nextUrl.origin},body:JSON.stringify(body)}));
 }
 return send({},400);
 }catch{return send({error:'Research unavailable'},503)}
}

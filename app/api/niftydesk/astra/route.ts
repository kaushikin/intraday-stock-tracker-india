import {NextRequest,NextResponse} from 'next/server';
import {ALERT_ORIGIN} from '@/lib/goldPetalAlertServer';
import {watchList,changeWatch} from '@/lib/astraServer';
import {stockResearch,macroResearch,institutional} from '@/lib/automatedResearch';
export const dynamic='force-dynamic';
const send=(data:object,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
export async function GET(req:NextRequest){
 try{
 const symbol=req.nextUrl.searchParams.get('symbol');
 if(!symbol)return send(await watchList());
 if(!/^[A-Z0-9][A-Z0-9&.-]{0,29}$/.test(symbol))return send({},400);
 const [notes,macro,flow]=await Promise.all([stockResearch(symbol),macroResearch(),institutional()]);
 return send({symbol,notes,macro,flow,at:Date.now()});
 }catch{return send({},503)}
}
export async function POST(req:NextRequest){
 if(req.headers.get('origin')!==ALERT_ORIGIN||process.env.VERCEL_ENV==='preview')return send({},403);
 try{
 const raw=await req.text();if(raw.length>5000)return send({},413);
 await changeWatch(JSON.parse(raw));return send({ok:true});
 }catch{return send({error:'Unable to update. Check expiry, phone permission and the 10-alert limit.'},400)}
}

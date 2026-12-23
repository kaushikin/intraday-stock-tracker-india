import {NextRequest,NextResponse} from 'next/server';
import {personalStoreKey} from '@/lib/personalStockStore';
import {alertRedis} from '@/lib/goldPetalAlertStore';
import {validBrief} from '@/lib/brief';
export const dynamic='force-dynamic';
const key=()=>personalStoreKey().replace('personal-stocks:v1','brief:v1');
const send=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function GET(){
 try{const raw=await alertRedis(['LRANGE',key(),0,59]);return send({reports:raw.map((x:string)=>JSON.parse(x))})}
 catch{return send({error:'Report storage unavailable'},503)}
}
export async function POST(req:NextRequest){
 if(req.headers.get('origin')!==req.nextUrl.origin)return send({error:'Origin mismatch'},403);
 let value;
 try{const raw=await req.text();if(raw.length>450000)return send({error:'Report too large'},413);
 const b=JSON.parse(raw);if(!validBrief(b))throw Error();value=JSON.stringify(b)}
 catch{return send({error:'Invalid or outdated report'},400)}
 try{
 const result=await alertRedis(['EVAL',`local old=redis.call('LINDEX',KEYS[1],0)
 if old then local a=cjson.decode(old); local b=cjson.decode(ARGV[1])
 if a.day==b.day and a.mode==b.mode then return 0 end end
 redis.call('LPUSH',KEYS[1],ARGV[1]);redis.call('LTRIM',KEYS[1],0,59);return 1`,1,key(),value]);
 return send({saved:result===1,alreadyPresent:result===0})
 }catch{return send({error:'Report storage unavailable'},503)}
}

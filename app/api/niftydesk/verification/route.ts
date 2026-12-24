import {NextResponse} from 'next/server';
import {alertRedis} from '@/lib/goldPetalAlertStore';
import {personalStoreKey} from '@/lib/personalStockStore';
export const dynamic='force-dynamic';
export async function GET(){
 try{
 const raw=await alertRedis(['GET',personalStoreKey()+':check:20261224:result']);
 const key=personalStoreKey()+':check:20261224:';
 const [registered,displayed]=await Promise.all([alertRedis(['EXISTS',key+'phone']),alertRedis(['GET',key+'displayed'])]);
 const delivery=await alertRedis(['GET',personalStoreKey()+':check:20261224:delivery']).catch(()=>null);
 return NextResponse.json({registered:!!registered,delivery:displayed?'Browser confirmed notification display at '+displayed:delivery,report:raw?JSON.parse(raw):null},{headers:{'Cache-Control':'private, no-store'}})
 }catch{return NextResponse.json({error:'Report unavailable'},{status:503})}
}
import {ALERT_ORIGIN,petalAlerts} from '@/lib/goldPetalAlertServer';
import {registerPhone} from '@/lib/verificationPush';
export async function POST(req:Request){
 if(req.headers.get('origin')!==ALERT_ORIGIN||process.env.VERCEL_ENV==='preview')return new Response(null,{status:403});
 try{
 const body=await req.text();
 if(body.length>5000)return new Response(null,{status:400});
 const input=JSON.parse(body);
 if(input.action==='receipt'){
 const key=personalStoreKey()+':check:20261224:';
 if(typeof input.receipt!=='string'||!input.receipt||input.receipt!==await alertRedis(['GET',key+'receipt']))return new Response(null,{status:403});
 await alertRedis(['SET',key+'displayed',new Date().toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'})+' IST','NX','EX',86400]);
 return NextResponse.json({ok:true});
 }
 if(input.action==='key')return NextResponse.json({key:await petalAlerts.browserKey()});
 if(input.action==='cancel')await alertRedis(['DEL',personalStoreKey()+':check:20261224:phone']);
 else if(input.action==='enable')await registerPhone(input.subscription);
 else return new Response(null,{status:400});
 return NextResponse.json({ok:true});
 }catch{return new Response(null,{status:503})}
}

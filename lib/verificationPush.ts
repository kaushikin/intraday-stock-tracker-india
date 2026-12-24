import {randomUUID} from 'node:crypto';
import {petalAlerts,validSubscription} from './goldPetalAlertServer';
import {alertRedis} from './goldPetalAlertStore';
import {personalStoreKey} from './personalStockStore';

const prefix=()=>personalStoreKey()+':check:20261224:';
type Report={
 phase:string;issues?:string[];reconnectMs?:number;streamError?:string;
 prices:{symbol:string;round:number;stream:number;angel:number;result:string}[];
 scans:{mode:string;checked:number;total:number;complete:boolean;warnings:number}[];
};
export function summary(r:Report|null){
 if(!r)return 'No saved report. Check the cloud run and any unfinished scan.';
 const lines=['Stream / Angel · before → after'];
 for(const [symbol,name] of [['NIFTY','Nifty 50'],['HDFCBANK','HDFC Bank'],['ICICIBANK','ICICI Bank']]){
 const pairs=[1,2].map(round=>{
 const p=r.prices.find(v=>v.symbol===symbol&&v.round===round);
 return p?.stream&&p.angel?p.stream+'/'+p.angel+(p.result==='matched'?'':' ⚠'):'missing';
 });
 lines.push(name+' '+pairs.join(' → '));
 }
 lines.push('Reconnect '+(r.reconnectMs?(r.reconnectMs/1000).toFixed(1)+'s':'unconfirmed'));
 for(const mode of ['cash','swing']){
 const j=r.scans.find(s=>s.mode===mode);
 lines.push((mode==='cash'?'Cash':'Swing')+' '+(j?j.checked+'/'+j.total+(j.complete?' complete':' incomplete')+' · '+j.warnings+' warnings':'unconfirmed'));
 }
 return [...lines,...(r.issues?.length?r.issues:[r.phase]),r.streamError||''].join('\n').trim();
}
export async function registerPhone(input:unknown){
 const sub=validSubscription(input);
 if(Date.now()>=Date.parse('2026-12-24T15:30:00+05:30')||await alertRedis(['GET',prefix()+'delivery']))throw Error();
 await petalAlerts.sendBrowserAlert(sub,{kind:'VERIFY',title:'NiftyDesk · Test',body:'This phone can receive the 10 AM verification report.',expiresAt:Date.now()+120000},120);
 await alertRedis(['SET',prefix()+'phone',JSON.stringify(sub),'EX',86400]);
}
export async function notifyPhone(){
 const key=prefix();
 const raw=await alertRedis(['GET',key+'phone']);
 if(!raw){await alertRedis(['SET',key+'delivery','No phone registered for this report','NX','EX',86400]);return;}
 const report=JSON.parse(await alertRedis(['GET',key+'result'])||'null') as Report|null;
 if(!await alertRedis(['SET',key+'delivery','Sending','NX','EX',86400]))return;
 try{
 const receipt=randomUUID();
 await alertRedis(['SET',key+'receipt',receipt,'EX',3600]);
 await petalAlerts.sendBrowserAlert(JSON.parse(raw),{kind:'VERIFY',receipt,title:'NiftyDesk · 10 AM · '+(report?.phase.startsWith('Verified')?'Verified':'Review needed'),body:summary(report),expiresAt:Date.now()+3600000},3600);
 }catch{
 await alertRedis(['SET',key+'delivery','Push failed. Read the report here.','EX',86400]);throw Error();
 }
 await alertRedis(['SET',key+'delivery','Accepted by push service','EX',86400]);
 await alertRedis(['DEL',key+'phone']);
}

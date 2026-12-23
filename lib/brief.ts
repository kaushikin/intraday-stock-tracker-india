import {istDateKey} from './marketHours';
import {completedSession} from './swingCalendar';
import type {Evidence} from './researchLab';
export type Brief={
 day:string,session:string,mode:'morning'|'close',at:string,
 ranked:{symbol:string,score:number,bull:string,bear:string,close:number,tone:string,watch:boolean,personal:boolean,notes:Evidence[]}[],
 blocked:{symbol:string,reason:string}[],
 strategies:Record<string,{net:number,drawdown:number,lossStreak:number,wins:number,losses:number,fees:number,trades:{day:string,symbol:string,net:number,reason:string,fees:number}[]}>,
 review?:{symbol:string,change:number|null}[],macro:Evidence[]
};
export function validBrief(b:Brief,now=new Date()){
 if(!b||!['morning','close'].includes(b.mode)||b.day!==istDateKey(now)||b.session!==completedSession(now)||!(Date.parse(b.at)<=+now+5000)||istDateKey(new Date(b.at))!==b.day||((b.mode==='close')!==(b.session===b.day)))return false;
 const all=[...b.ranked,...b.blocked].map(r=>r.symbol);
 return all.length>=50&&all.length<=100&&new Set(all).size===all.length&&all.every(s=>/^[A-Z0-9&.-]{1,30}$/.test(s))&&
 b.ranked.every(r=>Number.isFinite(r.score)&&r.close>0&&typeof r.bull==='string'&&typeof r.bear==='string'&&typeof r.watch==='boolean'&&Array.isArray(r.notes))&&
 ['Qlib ridge','Five-day momentum'].every(k=>{const v=b.strategies[k];return v&&[v.net,v.drawdown,v.lossStreak,v.wins,v.losses,v.fees].every(Number.isFinite)&&v.trades.length<=30&&v.trades.every(t=>t.day<=b.session&&Number.isFinite(t.net))});
}

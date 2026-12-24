import type {PriceData} from '@/contexts/AppContext';
import type {ManualTradePlan} from './manualTradePlan';
import {assessPlan,planDataProblem,type PlanEvidence} from './planAssessment';
import {radarCandidate,radarWindow} from './stockRadar';
import {cashDataProblem} from './reviewDataStatus';
import {getISTMinutes,isIndianMarketOpen,istDateKey} from './marketHours';
import {holdingSessions} from './swingCalendar';
import type {PersonalStock} from './personalStocks';
import {estimateCashCharges} from './brokerCharges';
import {estimateDeliveryCharges} from './deliveryCharges';

export type Watch={symbol:string,side:'BUY'|'SELL',mode:ManualTradePlan['mode'],kind:'entry'|'exit',entry:number,stop:number,target:number,until:number,entered?:string};
export function validWatch(w:Watch,now:number){
 if(!w||w.entered!==undefined&&(typeof w.entered!=='string'||!(Date.parse(w.entered)<=now))||!['INTRADAY','AFTERNOON','SWING'].includes(w.mode)||!['entry','exit'].includes(w.kind)||
 !['BUY','SELL'].includes(w.side)||typeof w.symbol!=='string'||!/^[A-Z0-9][A-Z0-9&.-]{0,29}$/.test(w.symbol)||
 [w.entry,w.stop,w.target,w.until].some(v=>!Number.isFinite(v)||v<=0)||w.until<=now||w.until>now+14*86400000)return false;
 return w.side==='SELL'?w.mode!=='SWING'&&w.stop>w.entry&&w.entry>w.target:w.stop<w.entry&&w.entry<w.target;
}
export function exitWatch(symbol:string,side:Watch['side'],mode:Watch['mode'],entry:number,stop:number,target:number,entered:string):Watch|null{
 try{
 const day=istDateKey(new Date(entered));
 const last=mode==='SWING'?holdingSessions(day)[4]:day;
 return {symbol,side,mode,entry,stop,target,entered,kind:'exit',until:Date.parse(last+'T15:30:00+05:30')};
 }catch{return null}
}
export function levelState(w:Watch,q:PriceData|undefined,now:Date){
 if(!validWatch(w,+now))return 'EXPIRED';
 if(!isIndianMarketOpen(now)||!q||q.tradingSymbol!==w.symbol+'-EQ'||q.instrumentAsOf!==istDateKey(now)||cashDataProblem(q,now))return 'WAIT';
 const sell=w.side==='SELL',bid=q.bid||0,ask=q.ask||0;
 if(!(ask>=bid&&bid>0&&Number.isFinite(ask)))return 'WAIT';
 if(w.kind==='entry'){
 if(!radarWindow(w.mode,now))return 'WAIT';
 const distance=Math.abs(w.entry-w.stop);
 const delta=sell?w.entry-bid:ask-w.entry;
 if(delta<0||ask-bid>distance*.1||!((sell?q.bidQuantity:q.askQuantity)!>=1))return 'WAIT';
 return delta>distance*.1?'AVOID':'ENTRY REVIEW';
 }
 const price=sell?ask:bid;
 if(sell?price>=w.stop:price<=w.stop)return 'STOP HIT';
 if(sell?price<=w.target:price>=w.target)return 'TARGET HIT';
 if(w.until-(+now)<=600000&&getISTMinutes(now)>=920)return 'EXIT REVIEW';
 return 'HOLD';
}
// Direction is derived exclusively from market evidence. Never take account inputs here.
export function decision(plan:ManualTradePlan,e:PlanEvidence|undefined,q:PriceData|undefined,now:Date,paused=false){
 const wait=(why:string)=>({label:'WAIT',why,watch:null as Watch|null});
 if(paused||!e)return wait('Recheck this share for a fresh chart and quote.');
 if(!radarWindow(plan.mode,now))return wait('Outside the entry window. Levels are references only.');
 const problem=planDataProblem(plan,e,q,now);
 if(problem||q?.tradingSymbol!==plan.symbol+'-EQ')return wait(problem||'Instrument mismatch.');
 if(!e.qualified)return {...wait(e.reasons[0]||'Chart conditions failed.'),label:'AVOID'};
 const signal=radarCandidate(plan,e,q,now);
 if(!signal){
 const failures=assessPlan(plan,e,q,now,1,undefined).checks.filter(c=>!c.ok&&['Plan validity','Instrument','Bid / ask','Do not chase','Spread','Available depth'].includes(c.label));
 const first=failures[0];
 return {...wait(first?.detail||'Recheck market evidence.'),label:first?.label==='Do not chase'?'AVOID':'WAIT'};
 }
 const watch:Watch={symbol:plan.symbol,side:signal.side,mode:plan.mode,entry:plan.entry,stop:plan.stop,target:plan.target,kind:'entry',until:Date.parse(signal.expiresAt)};
 const state=levelState(watch,q,now);
 if(state==='ENTRY REVIEW')return {label:'REVIEW · '+signal.side,why:'Trigger reached. Recheck the quote and costs before a paper entry.',watch:null};
 if(state==='AVOID')return {...wait('Price moved beyond the entry range. Do not chase.'),label:'AVOID'};
 const price=signal.side==='BUY'?q?.ask:q?.bid;
 return {label:'WAIT',why:signal.side+' setup · '+(price?'₹'+Math.abs(plan.entry-price).toFixed(2)+' from trigger.':'Refresh bid and ask.'),watch:validWatch(watch,+now)?watch:null};
}
export function exposure(items:PersonalStock[]){
 const held=items.filter(i=>i.quantity&&i.averagePrice).map(i=>({symbol:i.symbol,cost:i.quantity!*i.averagePrice!})).sort((a,b)=>b.cost-a.cost);
 const total=held.reduce((s,i)=>s+i.cost,0);
 return held.map(i=>({...i,weight:100*i.cost/total}));
}
// Explicit isolated simulation. Use the actionable side of the book, adverse slippage and fees.
export function previewExit(w:Watch,q:PriceData,qty:number,now:Date){
 if(w.kind!=='exit'||!['HOLD','STOP HIT','TARGET HIT','EXIT REVIEW'].includes(levelState(w,q,now)))return null;
 const short=w.side==='SELL',price=short?q.ask!:q.bid!,depth=short?q.askQuantity:q.bidQuantity;
 if(!Number.isSafeInteger(qty)||qty<1||!(depth!>=qty)||!q.tickSize)return null;
 const tick=q.tickSize;
 const exit=(short?Math.ceil(price*1.0005/tick):Math.floor(price*.9995/tick))*tick;
 if(!(exit>0))return null;
 const fees=(w.mode==='SWING'&&w.entered&&istDateKey(new Date(w.entered))!==istDateKey(now)?estimateDeliveryCharges(w.entry,exit,qty):estimateCashCharges(short?exit:w.entry,short?w.entry:exit,qty)).total;
 return {exit,fees,net:(short?w.entry-exit:exit-w.entry)*qty-fees};
}

import {evaluateManualPlan} from './manualTradePlan';
import {paperRiskReasons,type PaperRiskAccount} from './paperRisk';
// Separate from market direction and journal entry. The user must request sizing.
export function entryPreview(plan:ManualTradePlan,e:PlanEvidence|undefined,q:PriceData|undefined,now:Date,
 quantity:number,brokerage:number,reserve:number,account:PaperRiskAccount|null){
 if(!q||!e||!Number.isSafeInteger(quantity)||quantity<1||!account||!Number.isFinite(plan.tick)||plan.tick<=0)return null;
 const short=plan.side==='SELL';
 if(!assessPlan(plan,e,q,now,quantity,undefined).checks.filter(c=>!c.label.startsWith('After-cost')).every(c=>c.ok))return null;
 if(decision(plan,e,q,now).label!=='REVIEW · '+(plan.side||'BUY'))return null;
 const fill=plan.tick*(short?Math.floor(q.bid!*.9995/plan.tick):Math.ceil(q.ask!*1.0005/plan.tick));
 try{
 const math=evaluateManualPlan(plan.mode,fill,plan.stop,plan.target,quantity,brokerage,reserve,plan.side);
 if(math.netReward<=math.totalLoss||paperRiskReasons(account,math.totalLoss,math.cash).length)return null;
 return {id:[plan.mode,plan.symbol,plan.asOf,q.exchangeTime].join('/'),fill,loss:math.totalLoss,reward:math.netReward};
 }catch{return null}
}

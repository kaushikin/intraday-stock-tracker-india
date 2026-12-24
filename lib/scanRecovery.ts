import type {Job} from './researchLab';
export function throttleDelay(error:{code?:string,error?:string,retryAfterMs?:number,providerStatus?:number},status:number) {
 if(['AUTH','ACCESS','TRACKING_WARMUP','TRACKING_UNAVAILABLE'].includes(error.code||''))return 0;
 if(error.code==='RATE_LIMIT'||error.code==='SHARED_LIMIT'||error.providerStatus===429||status===429||/rate.?limit|too many requests|shared Angel request allowance/i.test(error.error||'')){
 const wait=Number(error.retryAfterMs);
 return Math.max(60000,Number.isFinite(wait)?wait:0)+2500;
 }
 return 0;
}
export function canRecover(j:Job,now:number){
 return j.state==='paused'&&!!j.retryAt&&now>=j.retryAt&&!!j.autoResume&&
 (j.cooldowns||0)<=3;
}

import {candleProblem} from './marketDataQuality';
import {dailyProblem} from './swingStrategy';
import {completedSession} from './swingCalendar';
import type {DailyBar} from './swingStrategy';
import type {CandleData} from '@/contexts/AppContext';
export function indexBucket(mode:Job['mode'], now:Date){
 return mode==='swing'?completedSession(now):String(Math.floor(+now/300000));
}
export function reusableIndex(mode:Job['mode'],bars:CandleData[],now:Date) {
 if(!Array.isArray(bars)||!bars.length)return false;
 try{
 if(mode==='swing')return !dailyProblem(bars as DailyBar[],now)&&
   (bars.at(-1) as DailyBar).day===completedSession(now);
 const last=Date.parse(bars.at(-1)!.time);
 return !candleProblem(bars,now,300)&&last+300000<=+now&&last+600000>+now;
 }catch{return false}
}

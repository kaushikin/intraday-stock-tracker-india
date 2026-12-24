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

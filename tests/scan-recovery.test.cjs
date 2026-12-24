require('./load-ts.cjs');
const test=require('node:test'),assert=require('node:assert/strict');
const {throttleDelay,canRecover}=require('../lib/scanRecovery.ts');
test('provider delays survive 200 and 403 wrappers without resuming access failures',()=>{
 assert.equal(throttleDelay({code:'RATE_LIMIT',providerStatus:403,retryAfterMs:93000},200),95500);
 assert.equal(throttleDelay({error:'Angel rate limit'},200),62500);
 assert.equal(throttleDelay({code:'ACCESS',providerStatus:403},403),0);
 assert.equal(throttleDelay({code:'AUTH'},401),0);
});
test('recovery is bounded and never restarts a stopped job or overrides a cooldown',()=>{
 const job={state:'paused',retryAt:100,autoResume:true,cooldowns:1};
 assert.equal(canRecover(job,99),false);assert.equal(canRecover(job,100),true);
 for(const patch of [{state:'stopped'},{state:'running'},{autoResume:false},{cooldowns:4}])assert.equal(canRecover({...job,...patch},120),false);
});
test('only history reads request extra atomic spacing',async()=>{
 const calls=[];
 const read=require('../lib/angelTransport.ts').createAngelReader({acquire:async(_,history)=>calls.push(history),fetcher:async()=>Response.json({status:true,data:[]})});
 for(const path of ['historical/v1/getCandleData','market/v1/quote/'])await read('https://apiconnect.angelone.in/rest/secure/angelbroking/'+path,{},'test');
 assert.deepEqual(calls,[true,false]);
});
test('second verification only advances after saving a fully cooled exhausted pause',()=>{
 const {exhausted}=require('../lib/cloudVerification.ts');
 const j={state:'paused',retryAt:100,autoResume:false,cooldowns:4};
 assert.equal(exhausted(j,100),true);
 assert.equal(exhausted(j,99),false);
 for(const patch of [{state:'running'},{state:'stopped'},{autoResume:true},{cooldowns:3}])assert.equal(exhausted({...j,...patch},101),false);
});
test('daily checkpoint expires on session change and partial intraday history cannot qualify',()=>{
 const {indexBucket,reusableIndex}=require('../lib/scanRecovery.ts');
 const f=require('./swing-fixtures.cjs');
 assert.equal(indexBucket('swing',f.now),'2026-11-30');
 assert.equal(reusableIndex('swing',f.bars(),f.now),true);
 assert.equal(reusableIndex('swing',f.bars(),new Date('2026-12-01T11:00Z')),false);
 assert.equal(reusableIndex('cash',f.bars(),f.now),false);
 assert.equal(reusableIndex('cash',[],f.now),false);
});

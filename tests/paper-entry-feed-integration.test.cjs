require('./load-ts.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom');
const dom=new JSDOM('',{url:'https://entry.test',pretendToBeVisual:true});
for(const k of ['window','document','navigator','localStorage','Event'])Object.defineProperty(global,k,{value:dom.window[k],configurable:true});
Object.defineProperty(navigator,'locks',{value:{request:async(_,fn)=>fn()},configurable:true});
const f=require('./scanner-fixtures.cjs'),j=require('../lib/outcomeJournal.ts'),{intradayPlanDetails}=require('../lib/planAssessment.ts');
test('observed cash entry uses real validation logic: fresh exact sample permits save, stale sample preserves planned bytes',async t=>{
 const RealDate=Date,originalFetch=global.fetch;let stale=false,verified=true,calls=0;
 global.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[+f.now]));}static now(){return +f.now;}};
 t.after(()=>{global.Date=RealDate;global.fetch=originalFetch;localStorage.clear();});
 global.fetch=async(url,init)=>{
  calls++;const body=JSON.parse(init.body),symbol=(body.symbols||body.items.map(i=>i.symbol))[0];
  return {ok:true,status:200,headers:new Headers(),json:async()=>url.endsWith('candles')?{success:true,errors:[],candles:{[symbol]:f.setupBars(),NIFTY:f.setupBars()}}:{success:true,errors:[],quotes:[
   {symbol,...f.quote,exchange:'NSE',token:'3045',tradingSymbol:symbol+'-EQ',master:verified?f.quote.master:{...f.quote.master,exchangeVerified:false,cash:undefined},exchangeTime:stale?new Date(+f.now-31000).toISOString():f.quote.exchangeTime},
   {symbol:'NIFTY',...f.quote,exchange:'NSE',token:'99926000',tradingSymbol:'Nifty 50'},
  ]}};
 };
 const details=intradayPlanDetails('SBIN',f.setupBars(),f.setupBars(),f.quote,f.now);
 const row=j.cashRecord(details.plan,10,0,0,f.now.toISOString());
 localStorage.setItem(j.OUTCOME_KEY,j.serialiseOutcomes([row]));
 const action={type:'ENTER',entry:{price:details.plan.entry,quantity:10,at:f.now.toISOString()}};
 await j.updateOutcome(row.id,0,action);assert.equal(j.readOutcomeJournal()[0].status,'OPEN');assert.equal(calls,2);
 localStorage.setItem(j.OUTCOME_KEY,j.serialiseOutcomes([row]));const before=localStorage.getItem(j.OUTCOME_KEY);stale=true;
 await assert.rejects(j.updateOutcome(row.id,0,action),/stale/);assert.equal(localStorage.getItem(j.OUTCOME_KEY),before);assert.equal(calls,4);
 stale=false;verified=false;
 await assert.rejects(j.updateOutcome(row.id,0,action),/NSE cash/);assert.equal(localStorage.getItem(j.OUTCOME_KEY),before);assert.equal(calls,6);
});

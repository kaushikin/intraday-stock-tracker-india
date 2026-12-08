require('./load-ts.cjs');
const test=require('node:test'),assert=require('node:assert/strict');
const scanner=require('../lib/scannerFeed.ts'),swing=require('../lib/swingFeed.ts'),strategy=require('../lib/swingStrategy.ts'),{istDateKey}=require('../lib/marketHours.ts');
function setup(t){
 const before={fetch:global.fetch,universe:scanner.loadScannerUniverse,screen:strategy.screenSwing};
 t.after(()=>{global.fetch=before.fetch;scanner.loadScannerUniverse=before.universe;strategy.screenSwing=before.screen;});
 scanner.loadScannerUniverse=async()=>({asOf:istDateKey(),members:Array.from({length:50},(_,i)=>({symbol:'S'+i}))});
 strategy.screenSwing=symbol=>({symbol,status:'SKIP',reasons:[],passed:[]});
}
for(const status of [401,429])test(`swing stops on HTTP ${status} without querying the remaining 48 shares`,async t=>{
 setup(t);let calls=0;global.fetch=async()=>++calls===1?Response.json({success:true,candles:{NIFTY:[{}]}}):Response.json({success:false,error:'Request rejected'},{status});
 await assert.rejects(swing.fetchSwingScan(new AbortController().signal,()=>{}));assert.equal(calls,2);
});
test('swing stops on a provider rate limit inside a successful batch response',async t=>{
 setup(t);let calls=0;global.fetch=async()=>++calls===1?Response.json({success:true,candles:{NIFTY:[{}]}}):Response.json({success:true,candles:{},errors:[{symbol:'S0',error:'RATE_LIMIT; HTTP 403'}]});
 await assert.rejects(swing.fetchSwingScan(new AbortController().signal,()=>{}),/rate limit/i);assert.equal(calls,2);
});
test('one invalid history remains blocked while swing still checks every other share',async t=>{
 setup(t);let calls=0;const progress=[];global.fetch=async()=>++calls===1?Response.json({success:true,candles:{NIFTY:[{}]}}):Response.json({success:true,candles:{},ticks:{},errors:calls===2?[{symbol:'S0',error:'Missing session'}]:[]});
 const result=await swing.fetchSwingScan(new AbortController().signal,n=>progress.push(n));assert.equal(result.results.length,50);assert.equal(result.results[0].status,'DATA');assert.equal(result.results.filter(r=>r.status==='SKIP').length,49);assert.equal(progress.at(-1),50);assert.equal(calls,26);
});

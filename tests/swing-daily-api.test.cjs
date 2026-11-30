require('./load-ts.cjs');
const test=require('node:test'),assert=require('node:assert/strict');
const f=require('./swing-fixtures.cjs'),OriginalDate=Date;
global.Date=class extends OriginalDate{constructor(...args){super(...(args.length?args:[f.now.getTime()]));}static now(){return f.now.getTime();}};
const angel=require('../lib/angel.ts'),master=require('../lib/cashInstruments.ts');
const route=require('../app/api/market/daily/route.ts');
const request=(symbols)=>({json:async()=>({symbols}),signal:new AbortController().signal});
test('daily route uses ONE_DAY separately, resolves instruments, excludes partial data and reports per-share failures',async t=>{
 const original=angel.getAngelCandleData,old=master.getCashInstruments,calls=[];
 master.getCashInstruments=async()=>({SBIN:{symbol:'SBIN',token:'3045',exchange:'NSE',tickSize:.01},NIFTY:{symbol:'NIFTY',token:'26000',exchange:'NSE',tickSize:0}});
 angel.getAngelCandleData=async r=>{calls.push(r);return {data:f.bars().map(b=>[b.time,b.open,b.high,b.low,b.close,b.volume])};};
 t.after(()=>{angel.getAngelCandleData=original;master.getCashInstruments=old;});
 const response=await route.POST(request(['SBIN','NIFTY','UNKNOWN']));const body=await response.json();assert.equal(response.status,200);assert.equal(body.day,'2026-11-30');assert.equal(body.candles.SBIN.length,90);assert.equal(body.errors[0].symbol,'UNKNOWN');assert.ok(calls.every(r=>r.interval==='ONE_DAY'));assert.equal(calls[0].symboltoken,'3045');
 const repeat=await route.POST(request(['SBIN']));assert.equal((await repeat.json()).candles.SBIN.length,90);assert.equal(calls.length,2);
 const bad=await route.POST(request(['A','B','C','D']));assert.equal(bad.status,400);
});

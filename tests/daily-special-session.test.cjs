require('./load-ts.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),s=require('../lib/swingStrategy.ts'),f=require('./swing-fixtures.cjs');
const special={...f.bars()[0],time:'2026-11-08T09:15:00+05:30'};
test('reviewed Muhurat daily row is validated and explicitly excluded without breaking regular-session history',()=>{
 const before=f.bars(),expected=s.normalizeDaily(before,f.now),r=s.normalizeDailyWithEvidence([...before,special],f.now);assert.deepEqual(r.bars,expected);assert.deepEqual(r.excludedSessions,['2026-11-08']);assert.equal(s.dailyProblem(r.bars,f.now),'');assert.deepEqual(s.normalizeDaily([...before,special],f.now),expected);
 for(const b of [{...special,time:'2026-11-07T09:15:00+05:30'},{...special,time:'2026-11-10T09:15:00+05:30'},{...special,high:0},{...special,volume:-1}])assert.throws(()=>s.normalizeDailyWithEvidence([...before,b],f.now));
 assert.throws(()=>s.normalizeDailyWithEvidence([...before,special,{...special,close:special.close+.01}],f.now),/Conflicting/);assert.match(s.dailyProblem(r.bars.filter((_,i)=>i!==20),f.now),/missing sessions/);
});
test('daily endpoint exposes actual special-session exclusions and preserves the same evidence on cache hits',async t=>{
 const master=require('../lib/cashInstruments.ts'),angel=require('../lib/angel.ts'),oldM=master.getCashInstruments,oldA=angel.getAngelCandleData,RealDate=Date;
 global.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[+f.now]));}static now(){return +f.now}};
 t.after(()=>{global.Date=RealDate;master.getCashInstruments=oldM;angel.getAngelCandleData=oldA});master.getCashInstruments=async()=>({SBIN:{symbol:'SBIN',exchange:'NSE',token:'3045',tradingSymbol:'SBIN-EQ',tickSize:.01}});let calls=0;angel.getAngelCandleData=async()=>{calls++;return {data:[...f.bars(),special].map(b=>[b.time,b.open,b.high,b.low,b.close,b.volume])}};
 const route=require('../app/api/market/daily/route.ts'),req=()=>({json:async()=>({symbols:['SBIN']}),signal:new AbortController().signal});
 for(let i=0;i<2;i++){const data=await(await route.POST(req())).json();assert.deepEqual(data.errors,[]);assert.deepEqual(data.excludedSessions.SBIN,['2026-11-08']);assert.equal(data.candles.SBIN.length,f.bars().length);}assert.equal(calls,1);
});

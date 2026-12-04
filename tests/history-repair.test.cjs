require('./load-ts.cjs');
const test=require('node:test'),assert=require('node:assert/strict');
const f=require('./options-fixtures.cjs'),q=require('../lib/marketDataQuality.ts'),h=require('../lib/researchCandles.ts');
const RealDate=Date;
function freeze(t) { global.Date=class extends RealDate { constructor(...a){super(...(a.length?a:[+f.now]))} static now(){return +f.now} };t.after(()=>global.Date=RealDate); }
const payload=bars=>({data:bars.map(b=>[b.time,b.open,b.high,b.low,b.close,b.volume])});
test('CE and PE premium gaps do not invoke corporate-action checks; cash and structural checks remain strict',()=>{
  const bars=f.premiumBars().slice(-3);bars[1]={...bars[1],open:150,high:155,low:140,close:145};
  assert.match(q.validateCandles(bars,f.now).errors.join(' '),/corporate actions/);
  assert.deepEqual(q.validateCandles(bars,f.now,5,'option').errors,[]);
  assert.equal(q.candleProblem(bars,f.now,3,'option'),null);
  bars[1].high=10;
  assert.match(q.validateCandles(bars,f.now,5,'option').errors.join(' '),/OHLC/);
});
test('option validation follows dated 15:40 close and retains exact out-of-session diagnostics',()=>{
  const b={...f.premiumBars()[0],time:'2026-12-01T15:30:00+05:30'};
  assert.deepEqual(q.validateCandles([b],f.now,5,'option').errors,[]);
  b.time='2026-12-01T15:40:00+05:30';
  assert.match(q.validateCandles([b],f.now,5,'option').errors[0],/2026-12-01T10:10:00.000Z/);
});
test('targeted repairs restore real missing candles with unchanged original values',async t=>{
  freeze(t);const all=f.bars(),hole=all[10],base=all.filter(b=>b!==hole),calls=[];
  const bars=await h.fetchResearchCandles('NSE','99926000',new AbortController().signal,f.now,async p=>{calls.push(p);return payload(calls.length===1?base:[hole])});
  assert.deepEqual(bars,q.validateCandles(all,f.now).bars);
  assert.equal(calls.length,2);assert.equal(calls[1].fromdate,h.angelTime(new RealDate(hole.time)));assert.equal(calls[1].todate,calls[1].fromdate);
  assert.equal(q.candleProblem(bars,f.now,300),null);
});
test('empty repairs never manufacture candles and conflicting overlaps fail closed',async t=>{
  freeze(t);const all=f.bars(),base=all.filter((_,i)=>i!==10);
  let n=0;const bars=await h.fetchResearchCandles('NSE','99926000',new AbortController().signal,f.now,async()=>payload(++n===1?base:[]));
  assert.equal(bars.length,q.validateCandles(base,f.now).bars.length);assert.match(q.candleProblem(bars,f.now,300),/missing bars/);
  n=0;await assert.rejects(()=>h.fetchResearchCandles('NSE','99926000',new AbortController().signal,f.now,async()=>payload(++n===1?base:[{...all[9],volume:9},all[10]])),/Conflicting duplicate/);
});
test('repair ranges respect verified weekends and are capped at two requests',()=>{
  const all=q.validateCandles(f.bars(),f.now).bars;assert.deepEqual(h.missingCandleRanges(all,f.now),[]);
  assert.equal(h.missingCandleRanges(all.filter((_,i)=>![1,4,8].includes(i)),f.now).length,2);
  const withoutLast=all.slice(0,-1);assert.deepEqual(h.missingCandleRanges(withoutLast,f.now),[]);assert.equal(h.missingCandleRanges(withoutLast,new RealDate(+f.now+30_000)).at(-1).todate,h.angelTime(new RealDate(all.at(-1).time)));
});
test('CAS bars are explicitly excluded; real missing continuous bars still block and date boundaries are applied',()=>{
  const all=[...f.bars(),{...f.bars()[0],time:'2026-12-01T15:25:00+05:30'}],clean=q.validateCandles(all,f.now);
  assert.equal(clean.errors.length,0);assert.ok(clean.excludedOutsideResearch>0);
  assert.equal(q.candleProblem(clean.bars,f.now,300),null);
  assert.match(q.candleProblem(clean.bars.filter((_,i)=>i!==10),f.now,300),/missing bars/);
  assert.equal(q.researchEndMinutes('2026-07-31'),930);
  assert.equal(q.researchEndMinutes('2026-08-03'),915);
  assert.equal(q.researchEndMinutes('2026-12-07'),930);
  assert.equal(q.researchEndMinutes('2026-08-03','option'),940);
  assert.equal(q.researchEndMinutes('2026-12-07','option'),945);
});
test('shared candle load survives one caller cancellation and reuses only valid completed history',async t=>{
  freeze(t);let calls=0,release,workerSignal;
  const read=h.createResearchCandleReader(async(_e,_t,s)=>{calls++;workerSignal=s;return new Promise(r=>release=r)});
  const a=new AbortController(),b=new AbortController();
  const first=read('NSE','99926000',a.signal),second=read('NSE','99926000',b.signal);
  const rejected=assert.rejects(first,/abort/i);a.abort();await rejected;
  assert.equal(workerSignal.aborted,false);release(f.bars());await second;
  await read('NSE','99926000',new AbortController().signal);assert.equal(calls,1);
});
test('when all candle consumers cancel the shared worker is aborted and a later retry starts cleanly',async t=>{
  freeze(t);let calls=0,signals=[];
  const read=h.createResearchCandleReader(async(_e,_t,s)=>{calls++;signals.push(s);if(calls===1)return new Promise((_,reject)=>s.addEventListener('abort',()=>reject(s.reason),{once:true}));return f.bars()});
  const a=new AbortController(),first=read('NSE','99926000',a.signal);const rejected=assert.rejects(first,/abort/i);a.abort();await rejected;
  assert.equal(signals[0].aborted,true);await read('NSE','99926000',new AbortController().signal);assert.equal(calls,2);
});
test('rate limit on repair propagates and no incomplete cache is published',async t=>{
  freeze(t);const all=f.bars().filter((_,i)=>i!==10);let calls=0;
  const read=h.createResearchCandleReader((e,token,s,now)=>h.fetchResearchCandles(e,token,s,now,async()=>{calls++;if(calls%2===0)throw Error('Rate limited');return payload(all)}));
  for(let i=0;i<2;i++)await assert.rejects(()=>read('NSE','99926000',new AbortController().signal),/Rate limited/);
  assert.equal(calls,4);
});

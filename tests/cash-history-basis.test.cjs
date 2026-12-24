require('./load-ts.cjs');
const test=require('node:test'),assert=require('node:assert/strict');
const {cashMaster}=require('./data-provenance-fixture.cjs');
const {cashHistoryBasis}=require('../lib/cashHistoryBasis.ts'),h=require('../lib/researchCandles.ts'),q=require('../lib/marketDataQuality.ts');
const RealDate=Date,now=new RealDate('2026-12-05T01:45:00+05:30'),floor='2026-11-30';
const days=['2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04'];
const bars=()=>days.flatMap(day=>Array.from({length:72},(_,i)=>({time:new RealDate(+new RealDate(day+'T09:15:00+05:30')+i*300000).toISOString(),open:911,high:912,low:910,close:911,volume:100+i})));
const pre=()=>({time:'2026-11-27T09:40:00.000Z',open:1820.6,high:1821.6,low:1815.2,close:1815.4,volume:84343});
const payload=bs=>({data:bs.map(b=>[b.time,b.open,b.high,b.low,b.close,b.volume])});
function instrument(){const provenance=cashMaster(now.toISOString(),'13538','TECHM-EQ',.05);provenance.cash.isin='INE669C01036';provenance.cash.reportDate='2026-12-04';provenance.cash.source='https://nsearchives.nseindia.com/content/cm/NSE_CM_security_04122026.csv.gz';return {symbol:'TECHM',exchange:'NSE',token:'13538',tradingSymbol:'TECHM-EQ',tickSize:.05,asOf:'2026-12-05',provenance};}
function freeze(t){global.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[+now]));}static now(){return +now}};t.after(()=>global.Date=RealDate);}
const signal=()=>new AbortController().signal;
test('known action requires current exact NSE identity and only bounds history crossing its effective date',()=>{
 const c=instrument(),before=JSON.stringify(c),basis=cashHistoryBasis(c,'2026-11-26 09:15',now);
 assert.equal(basis.notBefore,floor);assert.equal(basis.policy,'POST_ACTION_ONLY');assert.match(basis.source,/FAOP77656/);assert.equal(JSON.stringify(c),before);
 for(const patch of [{symbol:'SBIN'},{token:'1333'},{tradingSymbol:'TECHM-BE'},{exchange:'BSE'},{tickSize:.01},{provenance:undefined}])assert.equal(cashHistoryBasis({...c,...patch},'2026-11-26',now),undefined);
 for(const patch of [{isin:'INE062A01020'},{fetchedAt:'2026-12-04T01:00:00Z'},{matchKey:'wrong'}]){const bad=structuredClone(c);Object.assign(bad.provenance.cash,patch);assert.equal(cashHistoryBasis(bad,'2026-11-26',now),undefined);}
 assert.equal(cashHistoryBasis(c,'2026-11-26',new RealDate('2026-11-27T10:00:00+05:30')),undefined);
 assert.equal(cashHistoryBasis(c,'2026-12-01',now),undefined);
});
test('post-bonus intraday request preserves every provider value; generic mixed-basis and later gap checks stay strict',async t=>{
 freeze(t);const post=bars(),calls=[];
 assert.match(q.validateCandles([pre(),...post],now).errors.join(' '),/discontinuity/);
 const result=await h.fetchResearchCandles('NSE','13538',signal(),now,async p=>{calls.push(p);return payload(post)},floor);
 assert.equal(calls[0].fromdate,'2026-11-30 09:15');assert.deepEqual(result,post);assert.equal(result.length,360);
 assert.match(q.candleProblem(result,now,300),/earlier session/); // weekend is still WAIT
 assert.equal(q.candleProblem(result,new RealDate('2026-12-04T15:15:05+05:30'),300),null);
 assert.match(q.candleProblem(result.slice(-299),now,300),/Need 300/);
 await assert.rejects(h.fetchResearchCandles('NSE','13538',signal(),now,async()=>payload([pre(),...post]),floor),/pre-action candles/);
 const jump=structuredClone(post);jump[150]={...jump[150],open:450,high:451,low:449,close:450};
 await assert.rejects(h.fetchResearchCandles('NSE','13538',signal(),now,async()=>payload(jump),floor),/discontinuity/);
 const bad=structuredClone(post);bad[2].high=1;
 await assert.rejects(h.fetchResearchCandles('NSE','13538',signal(),now,async()=>payload(bad),floor),/OHLC/);
 await assert.rejects(h.fetchResearchCandles('NFO','13538',signal(),now,async()=>payload(post),floor),/Invalid post-action/);
});
test('post-action repairs preserve missing-bar, duplicate, boundary and throttle failures',async t=>{
 freeze(t);const all=bars(),base=all.filter((_,i)=>i!==10);let calls=0;
 await assert.rejects(h.fetchResearchCandles('NSE','13538',signal(),now,async()=>payload(++calls===1?base:[]),floor),e=>{assert.equal(e.validBars.length,base.length);return /missing bars/.test(e.message);});
 assert.match(q.candleProblem(base,now,300),/missing bars/);
 for(const repair of [[pre()],[{...all[9],volume:9},all[10]]]){calls=0;await assert.rejects(h.fetchResearchCandles('NSE','13538',signal(),now,async()=>payload(++calls===1?base:repair),floor),/pre-action|Conflicting duplicate/);}
 calls=0;await assert.rejects(h.fetchResearchCandles('NSE','13538',signal(),now,async()=>{if(++calls===1)return payload(base);throw Error('Rate limited')},floor),/Rate limited/);assert.equal(calls,2);
});
test('shared requests cannot reuse a full-history load for a post-action request',async t=>{
 freeze(t);const boundaries=[],releases=[];const reader=h.createResearchCandleReader(async(_e,_t,_s,_now,_read,boundary)=>{boundaries.push(boundary);return new Promise(resolve=>releases.push(()=>resolve(bars())))});
 const a=reader('NSE','13538',signal()),b=reader('NSE','13538',signal(),floor);assert.deepEqual(boundaries,[undefined,floor]);releases.forEach(fn=>fn());await Promise.all([a,b]);
});
test('cash route applies server-verified basis, exposes it, ignores client overrides and keeps unknown instruments strict',async t=>{
 freeze(t);const master=require('../lib/cashInstruments.ts'),angel=require('../lib/angel.ts'),oldM=master.getCashInstruments,oldA=angel.getAngelCandleData;
 t.after(()=>{master.getCashInstruments=oldM;angel.getAngelCandleData=oldA;delete global.angelCandleCache});
 master.getCashInstruments=async()=>({TECHM:instrument(),OTHER:{...instrument(),symbol:'OTHER',tradingSymbol:'OTHER-EQ',token:'100'}});
 const calls=[];angel.getAngelCandleData=async p=>{calls.push(p);return payload(p.symboltoken==='13538'?bars():[pre(),...bars()])};
 const route=require('../app/api/market/candles/route.ts'),body={symbols:['TECHM','OTHER'],interval:'FIVE_MINUTE',notBefore:'2026-12-04',fromdate:'2026-12-04'};
 const data=await (await route.POST({json:async()=>body,signal:signal()})).json();
 assert.equal(data.candles.TECHM.length,360);assert.equal(data.historyBasis.TECHM.notBefore,floor);assert.equal(data.historyBasis.OTHER,undefined);
 assert.equal(calls.find(c=>c.symboltoken==='13538').fromdate,'2026-11-30 09:15');assert.match(data.errors.find(e=>e.symbol==='OTHER').error,/discontinuity/);
});
test('daily route reports the known bonus and unchanged 80-session warm-up; pre-action rows cannot bypass it',async t=>{
 freeze(t);const master=require('../lib/cashInstruments.ts'),angel=require('../lib/angel.ts'),oldM=master.getCashInstruments,oldA=angel.getAngelCandleData;
 t.after(()=>{master.getCashInstruments=oldM;angel.getAngelCandleData=oldA});master.getCashInstruments=async()=>({TECHM:instrument()});
 let mixed=false;const calls=[];angel.getAngelCandleData=async p=>{calls.push(p);return payload([...(mixed?[pre()]:[]),...bars().filter((_,i)=>i%72===0)])};
 const route=require('../app/api/market/daily/route.ts'),request=()=>({json:async()=>({symbols:['TECHM']}),signal:signal()});
 const data=await (await route.POST(request())).json();assert.equal(calls[0].fromdate,'2026-11-30 00:00');assert.deepEqual(data.candles.TECHM,[]);assert.match(data.errors[0].error,/verified 1:1 bonus/);assert.match(data.errors[0].error,/Need 80 completed daily sessions; received 5/);
 mixed=true;const again=await (await route.POST(request())).json();assert.match(again.errors[0].error,/pre-action daily/);assert.equal(calls.length,2);
 const screen=await (await route.POST({...request(),json:async()=>({symbols:['TECHM'],screenOnly:true})})).json();
 assert.match(screen.errors[0].error,/WAIT until 80/);assert.equal(calls.length,2);
});
test('TECHM notice explains the action and unchanged warm-up without any journal interaction',()=>{
 const React=require('react'),{renderToStaticMarkup}=require('react-dom/server'),Notice=require('../components/CashActionNotice.tsx').default;
 const html=renderToStaticMarkup(React.createElement(Notice,{symbol:'TECHM',swing:true}));assert.match(html,/1:1 bonus/);assert.match(html,/80 completed daily/);assert.match(html,/saved trades are not rescaled/);assert.match(html,/FAOP77656/);assert.equal(renderToStaticMarkup(React.createElement(Notice,{symbol:'HDFCBANK'})),'');
});

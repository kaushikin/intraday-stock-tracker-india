require('./load-ts.cjs');
const test=require('node:test'),assert=require('node:assert/strict');
const f=require('./scanner-fixtures.cjs'),o=require('./options-fixtures.cjs');
const live=require('../lib/liveFeedValidation.ts');
const sample=()=>({symbol:'SBIN',checkedAt:f.now.toISOString(),errors:[],candles:{SBIN:f.setupBars(),NIFTY:f.setupBars()},quotes:{SBIN:{...f.quote,exchange:'NSE',token:'3045',tradingSymbol:'SBIN-EQ'},NIFTY:{...f.quote,exchange:'NSE',token:'99926000',tradingSymbol:'Nifty 50'}}});
const failures=(s,now=f.now)=>live.cashFeedChecks(s,now).filter(c=>c.problem).map(c=>c.problem).join(' ');
test('live sample passes on exact identity and continuous history, then ages without a new request',()=>{
 assert.equal(failures(sample()),'');
 assert.match(failures(sample(),new Date(+f.now+31000)),/stale/);
 const s=sample();s.quotes.SBIN.lastUpdated=new Date(+f.now+20000).toISOString();
 assert.match(failures(s,new Date(+f.now+31000)),/Exchange quote.*stale/);
});
test('missing and conflicting history, future clocks, wrong token, stale receipt and closed market fail visibly',()=>{
 let s=sample();s.candles.SBIN.splice(200,1);assert.match(failures(s),/missing bars/);
 s=sample();s.candles.SBIN.push({...s.candles.SBIN[50],close:999});assert.match(failures(s),/Invalid|Conflicting/);
 s=sample();s.quotes.NIFTY.token='123';assert.match(failures(s),/mismatch/);
 s=sample();s.quotes.SBIN.exchangeTime=new Date(+f.now+10000).toISOString();assert.match(failures(s),/future/);
 s=sample();delete s.quotes.SBIN;assert.match(failures(s),/missing|unavailable/i);
 s=sample();s.errors=['partial provider response'];assert.match(failures(s),/partial provider/);
 assert.match(failures(sample(),new Date('2026-11-20T18:00:00+05:30')),/not in its regular live session/);
});
test('exact CE and PE entry feeds require NSE verification and fail mismatched contracts or a stale underlying',()=>{
 for(const kind of ['CE','PE']){
  const s=o.snapshot(kind);const r={mode:'OPTIONS',symbol:s.selected.contract.symbol,optionContract:s.selected.contract,option:{expiry:s.expiry}};
  assert.equal(live.entryFeedProblem(r,{kind:'option',snapshot:s},o.now),null);
  const wrong=structuredClone(s);wrong.selected.contract.token='wrong';assert.match(live.entryFeedProblem(r,{kind:'option',snapshot:wrong},o.now),/does not match/);
  const unverified=structuredClone(s);delete unverified.selected.contract.master.exchange;delete unverified.rows[0].contract.master.exchange;
  assert.match(live.entryFeedProblem(r,{kind:'option',snapshot:unverified},o.now),/NSE|comparison/);
  s.spotQuote.feedTime=new Date(+o.now-31000).toISOString();assert.match(live.entryFeedProblem(r,{kind:'option',snapshot:s},o.now),/stale/);
 }
});
test('feed loader fetches history before quotes, never retries a cooldown, never accepts duplicate quotes',async t=>{
 const old=global.fetch;t.after(()=>global.fetch=old);let calls=[];
 global.fetch=async(url,init)=>{calls.push(url);const s=sample();return {ok:true,status:200,headers:new Headers(),json:async()=>url.endsWith('candles')?{success:true,candles:s.candles,errors:[]}:{success:true,quotes:Object.entries(s.quotes).map(([symbol,q])=>({symbol,...q})),errors:[]}};};
 const s=await live.loadCashFeedSample('SBIN',new AbortController().signal);assert.equal(calls.length,2);assert.match(calls[0],/candles/);assert.match(calls[1],/quote/);assert.equal(s.errors.length,0);
 calls=[];global.fetch=async()=>{calls.push(1);return {ok:false,status:429,headers:new Headers({'retry-after':'90'}),json:async()=>({success:false,error:'rate limited'})};};
 await assert.rejects(live.loadCashFeedSample('SBIN',new AbortController().signal),e=>e.retryAfterMs===90000);assert.equal(calls.length,1);
 global.fetch=async(url)=>({ok:true,status:200,headers:new Headers(),json:async()=>url.endsWith('candles')?{success:true,candles:sample().candles,errors:[]}:{success:true,quotes:[{symbol:'SBIN',...sample().quotes.SBIN},{symbol:'SBIN',...sample().quotes.SBIN}],errors:[]}});
 assert.match((await live.loadCashFeedSample('SBIN',new AbortController().signal)).errors.join(' '),/ambiguous/);
});

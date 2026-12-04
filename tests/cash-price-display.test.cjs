require('./load-ts.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom');
const {cashQuoteState}=require('../lib/cashQuoteState.ts'),{cashMaster}=require('./data-provenance-fixture.cjs');
const at='2026-11-20T04:15:05.000Z';
const bank=(symbol='HDFCBANK')=>{const h=symbol==='HDFCBANK',token=h?'1333':'4963',tick=h?.05:.1;return {symbol,exchange:'NSE',token,tradingSymbol:symbol+'-EQ',price:h?862.1:1663,close:h?862:1643,change:h?.1:20,changePercent:h?.01:1.22,exchangeTime:at,lastUpdated:at,tradeTime:at,tickSize:tick,master:cashMaster(at,token,symbol+'-EQ',tick),qualityErrors:[],bid:h?862.05:1662.9,ask:h?862.1:1663,askQuantity:100,bidQuantity:100}};
test('REST bank LTP remains in rupees and cannot be confused with previous close, rupee change or percentage',()=>{
 for(const symbol of ['HDFCBANK','ICICIBANK']){
  const raw=bank(symbol),q=cashQuoteState(raw);assert.equal(q.price,raw.price);assert.equal(q.previousClose,raw.close);assert.equal(q.change,raw.changePercent);assert.equal(q.netChange,raw.change);
  assert.equal(q.token,raw.token);assert.equal(q.master,raw.master);assert.equal(q.tradeTime,raw.tradeTime);assert.equal(q.exchangeTime,raw.exchangeTime);
 }
 const bad=bank();bad.qualityErrors=['Feed validation failed'];assert.deepEqual(cashQuoteState(bad).qualityErrors,bad.qualityErrors);
 for(const patch of [{price:0},{price:null},{price:'bad'},{exchange:'BSE'},{tradingSymbol:'ICICIBANK-EQ'},{token:''},{token:'4963'}])assert.equal(cashQuoteState({...bank(),...patch}),undefined);
 assert.equal(cashQuoteState(null),undefined);
});
test('watchlist keeps identity and master evidence, ages visibly, removes ambiguous prices and never shows missing prices as zero',async t=>{
 const dom=new JSDOM('<html><body></body></html>',{url:'https://prices.test',pretendToBeVisual:true});
 for(const k of ['window','self','document','navigator','localStorage','HTMLElement','Event'])Object.defineProperty(global,k,{configurable:true,value:dom.window[k]});
 global.IS_REACT_ACT_ENVIRONMENT=true;
 const RealDate=Date,oldFetch=global.fetch,oldInterval=global.setInterval,oldClear=global.clearInterval;let clock=Date.parse(at),timer=0,reply=[bank(),bank('ICICIBANK')],calls=0;const timers=new Map();
 global.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[clock]));}static now(){return clock;}};
 global.setInterval=fn=>{timers.set(++timer,fn);return timer};global.clearInterval=id=>timers.delete(id);
 global.fetch=async()=>{calls++;return Response.json({success:true,quotes:reply,errors:[]})};
 localStorage.setItem('watchlist',JSON.stringify(['HDFCBANK','ICICIBANK']));localStorage.setItem('manual_outcome_journal_v1','preserved journal bytes');
 const React=require('react'),{act}=React,{createRoot}=require('react-dom/client'),{Simulate}=require('react-dom/test-utils');
 const {AppProvider,useApp}=require('../contexts/AppContext.tsx'),Stock=require('../components/StockCard.tsx').default,Values=require('../components/CashPriceEvidence.tsx').default;
 let state;function Probe(){state=useApp();return React.createElement(React.Fragment,null,React.createElement('button',{onClick:()=>state.updatePrices()},'Refresh'),...['HDFCBANK','ICICIBANK'].map(symbol=>React.createElement(Stock,{key:symbol,symbol})));}
 const el=document.createElement('div');document.body.append(el);const root=createRoot(el);
 t.after(async()=>{await act(async()=>root.unmount());global.Date=RealDate;global.fetch=oldFetch;global.setInterval=oldInterval;global.clearInterval=oldClear;dom.window.close()});
 await act(async()=>root.render(React.createElement(AppProvider,{autoRefresh:false},React.createElement(Probe))));
 assert.equal(calls,0);assert.match(el.textContent,/Unavailable/);assert.doesNotMatch(el.textContent,/₹0\.00/);
 await act(async()=>Simulate.click(el.querySelector('button')));
 assert.equal(state.prices.HDFCBANK.master.exchangeVerified,true);assert.equal(state.prices.ICICIBANK.token,'4963');
 assert.match(el.textContent,/₹862\.10/);assert.match(el.textContent,/₹1,663\.00/);assert.match(el.textContent,/1\.22%/);assert.doesNotMatch(el.textContent,/20\.00%/);
 await act(async()=>{clock+=31000;[...timers.values()].forEach(fn=>fn())});assert.match(el.textContent,/Stale \/ invalid · WAIT/);assert.match(el.textContent,/Exchange quote is stale/);
 reply=[bank(),bank(),bank('ICICIBANK'),null];await act(async()=>Simulate.click(el.querySelector('button')));
 assert.equal(state.prices.HDFCBANK,undefined);assert.equal(state.prices.ICICIBANK.price,1663);assert.equal(state.quoteFeed.state,'PARTIAL');assert.doesNotMatch(el.textContent,/₹862\.10/);
 await act(async()=>root.render(React.createElement(Values,{quote:cashQuoteState(bank()),candle:{time:'2026-11-20T04:10:00Z',close:866.05}})));
 assert.match(el.textContent,/Last traded price \(LTP\): ₹862\.10/);assert.match(el.textContent,/Previous session close: ₹862\.00/);assert.match(el.textContent,/research candle close: ₹866\.05/);
 assert.equal(localStorage.getItem('manual_outcome_journal_v1'),'preserved journal bytes');
});

require('./load-ts.cjs');
const test=require('node:test'),assert=require('node:assert/strict');
const p=require('../lib/personalStocks.ts'),store=require('../lib/personalStockStore.ts'),{personalReview}=require('../lib/personalReview.ts'),f=require('./scanner-fixtures.cjs');
const id='00000000-0000-0000-0000-000000000001';
test('personal holdings validate independently and never invent quantity or cost for watchlist shares',()=>{
 assert.deepEqual(p.personalItems([{symbol:'SBIN'},{symbol:'INFY',quantity:2,averagePrice:100}]),[{symbol:'SBIN'},{symbol:'INFY',quantity:2,averagePrice:100}]);
 for(const raw of [[{symbol:'SBIN',quantity:1}],[{symbol:'SBIN',quantity:-1,averagePrice:10}],[{symbol:'SBIN',quantity:1.2,averagePrice:10}],[{symbol:'SBIN',quantity:1,averagePrice:NaN}],[{symbol:'NIFTY'}],[{symbol:'NSETEST!',quantity:1}],[{symbol:'SBIN'},{symbol:'SBIN'}],Array.from({length:51},(_,i)=>({symbol:'S'+i}))])assert.throws(()=>p.personalItems(raw));
 assert.throws(()=>p.personalBook({version:1,revision:'bad',items:[]}));assert.equal(p.personalBook(p.emptyPersonalBook()).items.length,0);
});
test('account store refuses conflicting edits and unreadable records, with no journal or limiter keys touched',async()=>{
 let saved=null;const commands=[];const redis=async c=>{commands.push(c);if(c[0]==='GET')return saved;if(c[0]==='EVAL'){const revision=saved?JSON.parse(saved).revision:'empty';if(revision!==c[4])return 0;saved=c[5];return 1;}throw Error('Unexpected command');};
 const s=store.createPersonalStore(redis,()=> 'niftydesk:personal-stocks:v1:test');assert.equal((await s.read()).revision,'empty');
 const a=await s.write([{symbol:'SBIN',quantity:2,averagePrice:100}],'empty');assert.equal((await s.read()).items[0].quantity,2);
 await assert.rejects(s.write([{symbol:'INFY'}],'empty'),store.PersonalConflict);assert.equal((await s.read()).revision,a.revision);
 assert.ok(commands.every(c=>c[0]==='GET'?c[1]==='niftydesk:personal-stocks:v1:test':c[3]==='niftydesk:personal-stocks:v1:test'));saved='{broken';await assert.rejects(s.read());await assert.rejects(s.write([],a.revision));assert.equal(saved,'{broken');
});
test('personal reviews use the existing directional gates; failed buys never imply sell, and holdings never become paper quantity',()=>{
 const item={symbol:'SBIN',quantity:200,averagePrice:100},data={quotes:{SBIN:f.quote},candles:{SBIN:f.setupBars(),NIFTY:f.setupBars()},errors:{},completedAt:f.now.toISOString()};
 const r=personalReview(item,data,f.now,'INTRADAY');assert.equal(r.state,'BUY_REVIEW');assert.equal(r.grossPnl,(f.quote.price-100)*200);assert.equal(r.details.plan.quantity,undefined);
 for(const now of [new Date(+f.now+31000),new Date('2026-12-05T10:00:00+05:30')])assert.equal(personalReview(item,data,now,'INTRADAY').state,'WAIT');
 assert.equal(personalReview(item,data,f.now,'INTRADAY',true).state,'WAIT');assert.equal(personalReview(item,{...data,errors:{SBIN:['unverified']}},f.now,'INTRADAY').state,'WAIT');
 assert.equal(personalReview(item,{...data,quotes:{SBIN:{...f.quote,master:undefined}}},f.now,'INTRADAY').state,'WAIT');
 const mirror=bs=>bs.map(b=>({...b,open:400-b.open,high:400-b.low,low:400-b.high,close:400-b.close}));
 const short={...data,candles:{SBIN:mirror(f.setupBars()),NIFTY:mirror(f.setupBars())},quotes:{SBIN:{...f.quote,price:197.79,bid:197.79,ask:197.8,bidQuantity:1000}}};assert.equal(personalReview(item,short,f.now,'INTRADAY').state,'BEARISH_REVIEW');
 assert.equal(personalReview({symbol:'UNKNOWN'},null,f.now,'INTRADAY').state,'WAIT');
});
test('personal API stays private, validates origin and shape, redacts storage errors, and reports write conflicts',async t=>{
 const old=process.env.APP_AUTH_TOKEN;process.env.APP_AUTH_TOKEN='fixture';t.after(()=>old===undefined?delete process.env.APP_AUTH_TOKEN:process.env.APP_AUTH_TOKEN=old);
 const {middleware}=require('../middleware.ts'),{NextRequest}=require('next/server'),route=require('../app/api/niftydesk/personal/route.ts');
 assert.equal(middleware(new NextRequest('https://app.test/api/niftydesk/personal')).status,401);assert.equal(middleware(new NextRequest('https://app.test/niftydesk/personal')).status,307);
 const oldR=store.personalStore.read,oldW=store.personalStore.write;t.after(()=>{store.personalStore.read=oldR;store.personalStore.write=oldW});let writes=0;
 store.personalStore.read=async()=>p.emptyPersonalBook();store.personalStore.write=async()=>{writes++;throw new store.PersonalConflict('Reload list');};
 const response=await route.GET();assert.match(response.headers.get('cache-control'),/no-store/);assert.equal((await response.json()).book.revision,'empty');
 const put=(body,origin='https://app.test')=>route.PUT(new NextRequest('https://app.test/api/niftydesk/personal',{method:'PUT',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)}));
 assert.equal((await put({items:[],expectedRevision:'empty'},'https://evil.test')).status,403);assert.equal((await put({items:[{symbol:'SBIN',quantity:-1}],expectedRevision:'empty'})).status,400);assert.equal(writes,0);
 assert.equal((await put({items:[{symbol:'SBIN'}],expectedRevision:'empty'})).status,409);assert.equal(writes,1);
 store.personalStore.read=async()=>{throw Error('private-token-value')};const failure=await route.GET();assert.equal(failure.status,503);assert.doesNotMatch(JSON.stringify(await failure.json()),/private-token/);
});
test('personal phone workspace loads, scans, expires, edits with revision protection, pauses when hidden and leaves journals untouched',async t=>{
 const {JSDOM}=require('jsdom'),dom=new JSDOM('<html><body></body></html>',{url:'https://app.test',pretendToBeVisual:true});
 for(const k of ['window','self','document','navigator','localStorage','HTMLElement','Event'])Object.defineProperty(global,k,{configurable:true,value:dom.window[k]});global.IS_REACT_ACT_ENVIRONMENT=true;
 const RealDate=Date,oldFetch=global.fetch;let clock=+f.now;global.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[clock]));}static now(){return clock}};
 localStorage.setItem('manual_outcome_journal_v1','saved-journal-sentinel');localStorage.setItem('paper_book_v1','existing-paper-sentinel');
 let book={version:1,revision:id,updatedAt:f.now.toISOString(),items:[{symbol:'SBIN',quantity:2,averagePrice:100},{symbol:'INFY'}]},writes=0,scans=0,activeSignal;
 global.fetch=async(url,init)=>{assert.equal(url,'/api/niftydesk/personal');if(init?.method==='PUT'){writes++;const body=JSON.parse(init.body);assert.equal(body.expectedRevision,book.revision);book={...book,revision:'00000000-0000-0000-0000-000000000002',items:body.items};}return Response.json({success:true,book});};
 const feed=require('../lib/scannerFeed.ts'),original=feed.fetchScannerData;feed.fetchScannerData=async(symbols,signal,progress)=>{scans++;activeSignal=signal;assert.deepEqual(symbols,['SBIN','INFY']);progress({stage:'QUOTES',done:2,total:2});return {quotes:{SBIN:f.quote},candles:{SBIN:f.setupBars(),NIFTY:f.setupBars()},errors:{INFY:['Unavailable']},completedAt:new Date().toISOString()};};
 const React=require('react'),{act}=React,{createRoot}=require('react-dom/client'),{Simulate}=require('react-dom/test-utils'),Component=require('../components/PersonalStocks.tsx').default;const el=document.createElement('div');document.body.append(el);const root=createRoot(el);
 t.after(async()=>{await act(async()=>root.unmount());global.Date=RealDate;global.fetch=oldFetch;feed.fetchScannerData=original;dom.window.close();});
 const button=text=>[...el.querySelectorAll('button')].find(b=>b.textContent===text);
 await act(async()=>root.render(React.createElement(Component)));assert.match(el.textContent,/2 shares/);assert.match(el.textContent,/Watchlist only/);assert.equal(scans,0);
 await act(async()=>Simulate.click(button('Check my stocks')));assert.equal(scans,1);assert.match(el.textContent,/REVIEW · BUY/);assert.match(el.textContent,/Indicative holding P\/L/);assert.match(el.textContent,/Full scan completed · 2\/2 shares checked. 1 with data errors/);
 await act(async()=>{clock+=31000;await new Promise(r=>setTimeout(r,1100))});assert.doesNotMatch(el.querySelector('[aria-label="SBIN personal stock"]').textContent,/REVIEW · BUY/);assert.match(el.textContent,/stale/);
 await act(async()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});assert.match(el.textContent,/Paused/);
 await act(async()=>Simulate.click(button('Edit holding')));const fields=el.querySelectorAll('form input');await act(async()=>Simulate.change(fields[1],{target:{value:'3'}}));await act(async()=>Simulate.submit(el.querySelector('form')));assert.equal(writes,1);assert.equal(book.items.find(i=>i.symbol==='SBIN').quantity,3);
 assert.equal(localStorage.getItem('manual_outcome_journal_v1'),'saved-journal-sentinel');assert.equal(localStorage.getItem('paper_book_v1'),'existing-paper-sentinel');
});

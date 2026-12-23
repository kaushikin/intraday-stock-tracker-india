require('./load-ts.cjs');
const test=require('node:test'),assert=require('node:assert/strict');
const {tone,flows,ownership}=require('../lib/marketLens.ts'),{decodeTick}=require('../lib/angelTicks.ts');
const now=Date.parse('2026-12-24T04:30:00Z');
test('LTP packets validate NSE mode, exact identity, timestamp, length and paise',()=>{
 const b=Buffer.alloc(51),m=new Map([['123','BEL']]);b[0]=b[1]=1;b.write('123',2);b.writeBigInt64LE(BigInt(now),35);b.writeBigInt64LE(12345n,43);
 assert.deepEqual(decodeTick(b,m,now),{symbol:'BEL',price:123.45,time:now});
 for(const [packet,map,t] of [[b,m,now+30001],[b,m,now-1],[b,new Map(),now],[b.subarray(0,50),m,now]])assert.equal(decodeTick(packet,map,t),undefined);
 b[1]=2;assert.equal(decodeTick(b,m,now),undefined);b[1]=1;b[0]=3;assert.equal(decodeTick(b,m,now),undefined);
});
test('conflicting and negated filings are not promoted and future or duplicate evidence is excluded',()=>{
 const item=(note,k,ms=0)=>({kind:'News',note,source:'https://www.bseindia.com/'+k,at:new Date(now+ms).toISOString()});
 const r=tone([item('order win',1),item('order win',2),item('profit falls',3,-604800000),item('denies fraud',4),item('downgrade',5,1000)],now);
 assert.equal(r.details.length,3);assert.equal(r.label,'Mixed');assert.equal(r.details[2].label,'Uncertain');assert.equal(r.balance,33);
});
test('cash flow dates must be completed, unique and recent, and both values numeric',()=>{
 const html=rows=>'<script id="__NEXT_DATA__" type="application/json">'+JSON.stringify({props:{pageProps:{FiiDiiChartData:{fiiDiiChartData:rows}}}})+'</script>';
 const row={date:'2026-12-23',fiiCM:'-2,000.34',diiCM:'100.20'};
 assert.equal(flows(html([row]),new Date(now)).days[0].fii,-2000.34);
 for(const rows of [[row,row],[{...row,date:'2026-12-24'}],[{...row,diiCM:''}],[{...row,date:'2026-11-01'}]])assert.equal(flows(html(rows),new Date(now)),null);
});
test('quarterly ownership compares percentage points and rejects a missing prior period',()=>{
 const s='<div id="quarterly-shp"><table><th data-date-key="2026-06-30"></th><th data-date-key="2026-09-30"></th><tr><td>FIIs +</td><td>17.00%</td><td>15.50%</td></tr></table>';
 assert.match(ownership(s,now),/-1.50 pp/);assert.equal(ownership(s.replace('06-30','03-31'),now),'');
});
test('closed session stream ends without broker login or credentials',async t=>{
 const hours=require('../lib/marketHours.ts'),old=hours.isIndianMarketOpen;t.after(()=>hours.isIndianMarketOpen=old);hours.isIndianMarketOpen=()=>false;
 const r=await require('../app/api/niftydesk/ticks/route.ts').GET(new Request('https://app.test/api/niftydesk/ticks'));
 assert.match(r.headers.get('content-type'),/event-stream/);const data=await r.text();assert.match(data,/Market closed/);assert.doesNotMatch(data,/feedToken|jwtToken|authorization/i);
});
test('open session subscribes only verified instruments and drops stale or out of order ticks',async t=>{
 const {EventEmitter}=require('node:events'),route=require('../app/api/niftydesk/ticks/route.ts');
 function mock(obj,k,v){const old=obj[k];obj[k]=v;t.after(()=>obj[k]=old)}
 const hours=require('../lib/marketHours.ts');mock(hours,'isIndianMarketOpen',()=>true);
 const syms=Array.from({length:50},(_,i)=>({symbol:'S'+i}));
 mock(require('../lib/nifty50.ts'),'getNifty50Universe',async()=>({asOf:hours.istDateKey(),members:syms}));
 mock(require('../lib/personalStockStore.ts').personalStore,'read',async()=>({items:[]}));
 mock(require('../lib/cashInstruments.ts'),'getCashInstruments',async()=>Object.fromEntries(['NIFTY','S0','S1'].map((symbol,i)=>[symbol,{symbol,token:String(i+1),asOf:hours.istDateKey()}])));
 mock(require('../lib/nseCashEvidence.ts'),'nseCashProblem',c=>c.symbol==='S1'?'blocked':null);
 mock(require('../lib/angel.ts'),'getAngelSession',async()=>({jwtToken:'private-test',feedToken:'feed-test'}));
 mock(require('../lib/angelRateLimit.ts').angelBudget,'acquire',async()=>{});
 const ws=require('ws');let socket;
 class Fake extends EventEmitter{constructor(){super();socket=this;setImmediate(()=>this.emit('open'))}send(body){this.sent=JSON.parse(body)}terminate(){this.closed=true}}
 const original=ws.prototype;
 // Mock the imported constructor via the module cache before loading the route.
 const path=require.resolve('../app/api/niftydesk/ticks/route.ts'),cached=require.cache[path];delete require.cache[path];t.after(()=>require.cache[path]=cached);
 mock(require.cache[require.resolve('ws')],'exports',Fake);
 const r=await require(path).GET(new Request('https://app.test/api/niftydesk/ticks'));const reader=r.body.getReader();t.after(()=>reader.cancel());
 const next=async()=>new TextDecoder().decode((await reader.read()).value);
 await next();assert.match(await next(),/Subscribed/);assert.deepEqual(socket.sent.params.tokenList[0].tokens,['1','2']);
 const packet=Buffer.alloc(51);packet[0]=packet[1]=1;packet.write('2',2);
 const at=Date.now();
 for(const [ms,p] of [[at-40000,20],[at,12345],[at-500,500]]){packet.writeBigInt64LE(BigInt(ms),35);packet.writeBigInt64LE(BigInt(p),43);socket.emit('message',packet,true)}
 const data=await next();assert.match(data,/123.45/);assert.doesNotMatch(data,/private-test|feed-test/);await reader.cancel();assert.ok(socket.closed);
});

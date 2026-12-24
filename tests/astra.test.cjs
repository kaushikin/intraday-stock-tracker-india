const test=require('node:test'),assert=require('node:assert/strict');
const f=require('./swing-fixtures.cjs'),a=require('../lib/astra.ts');
const {segments,replay}=require('../lib/researchLab.ts');
const p={symbol:'SBIN',side:'BUY',mode:'SWING',entry:200,stop:199.7,target:230,tick:.01,asOf:f.bars().at(-1).time};
const e={qualified:true,validOn:f.setup.validOn,reasons:[],passed:[],checkedAt:f.now.toISOString()};
const q={...f.quote,bidQuantity:10};
test('independent trigger decision rejects wrong quotes, stale evidence and chasing',()=>{
 assert.equal(a.decision(p,e,q,f.now).label,'REVIEW · BUY');
 const before=a.decision(p,e,{...q,ask:199.95,bid:199.94},f.now);
 assert.equal(before.label,'WAIT');assert.equal(a.levelState(before.watch,q,f.now),'ENTRY REVIEW');
 assert.equal(a.decision(p,e,{...q,ask:200.2,bid:200.19},f.now).label,'AVOID');
 for(const wrong of [{tradingSymbol:'BAD-EQ'},{askQuantity:0},{exchangeTime:'2026-12-01T04:29:00Z'},{master:undefined}])
 assert.equal(a.decision(p,e,{...q,...wrong},f.now).label,'WAIT');
 assert.equal(a.decision(p,e,q,f.now,true).watch,null);
});
test('position status checks the exit side, gap, depth, time limit and short direction',()=>{
 const w=a.exitWatch('SBIN','BUY','SWING',200,199,205,f.now.toISOString());
 assert.equal(a.levelState(w,q,f.now),'HOLD');
 const gap={...q,bid:195,ask:195.1};
 assert.equal(a.levelState(w,gap,f.now),'STOP HIT');
 const v=a.previewExit(w,gap,5,f.now);assert.ok(v.exit<195&&v.net< -25&&v.fees>0);
 assert.equal(a.previewExit(w,gap,11,f.now),null);
 assert.equal(a.levelState(w,{...q,bid:206,ask:206.1},f.now),'TARGET HIT');
 const short=a.exitWatch('SBIN','SELL','INTRADAY',200,203,196,f.now.toISOString());
 assert.equal(a.levelState(short,gap,f.now),'TARGET HIT');
 assert.equal(a.levelState(short,{...q,ask:205},f.now),'STOP HIT');
 assert.equal(a.levelState(short,q,new Date(short.until)),'EXPIRED');
 const late=new Date(short.until-300000);
 assert.equal(a.levelState(short,{...q,lastUpdated:late.toISOString(),exchangeTime:late.toISOString()},late),'EXIT REVIEW');
 assert.equal(a.validWatch({...short,stop:197},+f.now),false);
});
test('cost weights exclude unowned shares and ignore paper account',()=>{
 const list=a.exposure([{symbol:'A',averagePrice:100,quantity:3},{symbol:'B',averagePrice:50,quantity:2},{symbol:'C'}]);
 assert.deepEqual(list.map(r=>r.weight),[75,25]);
});
test('chronological replay isolates later sessions, simulates fees and vetoes duplicates',()=>{
 const bars=Array.from({length:5},(_,d)=>Array.from({length:7},(_,i)=>({time:new Date(Date.parse('2026-12-07T03:45Z')+d*86400000+i*300000).toISOString(),open:i===6?102:100,high:i===6?130:i===5?103:101,low:99,close:i===5?102:100,volume:100}))).flat();
 const result=segments(bars);assert.equal(result.length,3);assert.equal(result[2].strategy.count,1);
 assert.ok(result[2].strategy.fees>0&&result[2].baseline.drawdown>0);
 bars.at(-1).high=500;assert.deepEqual(segments(bars)[0],result[0]);
 assert.throws(()=>replay([...bars,bars.at(-1)]));assert.throws(()=>replay([{...bars[0],low:1000}]));
});
test('blocked cross-origin alert calls cannot touch private state',async()=>{
 const {POST}=require('../app/api/niftydesk/astra/route.ts');
 assert.equal((await POST(new Request('https://site.test',{method:'POST',headers:{origin:'https://other.test'}}))).status,403);
});
test('paper fill changes with limits but BUY survives zero budget',()=>{
 const {paperRiskAccount}=require('../lib/paperRisk.ts'),account=paperRiskAccount([],f.now);
 const sim=a.entryPreview(p,e,q,f.now,10,10,1,account);
 assert.ok(sim.fill>=q.ask&&sim.loss>0&&sim.reward>sim.loss);
 assert.equal(a.entryPreview(p,e,q,f.now,10,10,1,{...account,riskBudget:0}),null);
 assert.equal(a.entryPreview(p,e,q,f.now,10000,10,1,account),null);
 assert.equal(a.decision(p,e,q,f.now).label,'REVIEW · BUY');
});
test('scheduled delivery skips unarmed, blocked and stale samples and only sends a matched watch once',async t=>{
 const store=require('../lib/goldPetalAlertStore.ts'),alerts=require('../lib/goldPetalAlertServer.ts').petalAlerts;
 const budget=require('../lib/angelRateLimit.ts').angelBudget,route=require('../app/api/market/quote/route.ts');
 const orig=global.Date;class Clock extends orig{constructor(...args){super(...(args.length?args:[+f.now]))}static now(){return +f.now}}
 global.Date=Clock;t.after(()=>global.Date=orig);
 t.mock.method(require('../lib/personalStockStore.ts'),'personalStoreKey',()=> 'test');
 let active=false,throttle=true,expired=true,reads=0;const sent=[],keys=new Set();
 const w=a.exitWatch('SBIN','BUY','SWING',210,201,220,f.now.toISOString());
 t.mock.method(store,'alertRedis',async ([op,key])=>{
 if(op==='HVALS')return active?[JSON.stringify({w,id:'fake',sub:{}})]:[];
 if(op==='HEXISTS')return 1;
 if(op==='SET'&&key.includes(':sent:')){if(keys.has(key))return null;keys.add(key)}
 return 'OK'});
 t.mock.method(budget,'status',async()=>({retryAfterMs:throttle?5000:0}));
 t.mock.method(route,'POST',async()=>{reads++;return Response.json({success:true,quotes:[{...q,symbol:'SBIN',...(expired?{exchangeTime:'2026-12-01T04:28:00Z'}:{})}]})});
 t.mock.method(alerts,'sendBrowserAlert',async(s,p)=>sent.push(p));
 const {pollWatches}=require('../lib/astraServer.ts');
 await pollWatches();active=true;await pollWatches();assert.equal(reads,0);
 throttle=false;await pollWatches();assert.equal(sent.length,0);
 expired=false;await pollWatches();await pollWatches();assert.equal(sent.length,1);assert.match(sent[0].title,/STOP HIT/);
});

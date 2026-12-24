const assert=require('node:assert/strict');const origin='https://intraday-stock-tracker-india.vercel.app';
async function api(op,...args){
 // Retry only idempotent storage operations. Never restart a scan.
 for(let attempt=0;;attempt++){
 try{return await requestOnce(op,...args)}
 catch(e){
 if(!['progress','review','save'].includes(op)||attempt>=2||
 !(e instanceof TypeError||e.name==='TimeoutError'||/^HTTP (429|50[0234]) /.test(e.message)))throw e;
 await sleep(3000*(attempt+1));
 }
 }
}
async function requestOnce(op,body={},signal){
 const url=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
 url.searchParams.set('audience','niftydesk-private-research-v1');
 const oidc=await fetch(url,{redirect:'error',headers:{Authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},signal:AbortSignal.timeout(10000)});
 assert(oidc.ok);
 const token=(await oidc.json()).value;
 const r=await fetch(origin+'/api/niftydesk/runner?op=check-'+op,{method:'POST',redirect:'error',headers:{'x-check-id':process.env.GITHUB_RUN_ID,authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body),signal:signal||AbortSignal.timeout(55000)});
 if(!r.ok)throw Error('HTTP '+r.status+' '+op);
 return op==='stream'?r:r.json();
}
const names=['NIFTY','HDFCBANK','ICICIBANK'],sleep=ms=>new Promise(r=>setTimeout(r,ms));
function compare(q,ticks){
 const time=Date.parse(q.exchangeTime),t=ticks.filter(v=>v.symbol===q.symbol).sort((a,b)=>Math.abs(a.time-time)-Math.abs(b.time-time))[0];
 if(!t||!Number.isFinite(time)||!(q.price>0))return {symbol:q.symbol,result:'missing'};
 const skew=Math.abs(t.time-time),diff=Number((t.price-q.price).toFixed(2));
 return {symbol:q.symbol,stream:t.price,angel:q.price,streamIST:new Date(t.time).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'}),quoteIST:new Date(time).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'}),skewMs:skew,diff,result:skew>2000?'inconclusive':diff===0?'matched':skew?'different times · recheck':'same-time discrepancy'};
}
function assess(r){
 const issues=[];
 for(const symbol of names){
 if(![1,2].every(round=>{
 const pair=r.prices.filter(p=>p.symbol===symbol&&p.round===round);
 const p=pair[0];
 return pair.length===1&&p.result==='matched'&&p.stream>0&&p.stream===p.angel&&p.skewMs>=0&&p.skewMs<=2000;
 }))issues.push(symbol+' price not confirmed in both rounds');
 }
 if(r.streamError||!(r.reconnectMs>0))issues.push('Stream test incomplete');
 for(const mode of ['cash','swing']){
 const j=r.scans.find(j=>j.mode===mode);
 if(!j?.complete||j.state!=='complete'||j.nifty!==50||j.checked!==j.total||j.total<50)issues.push(mode+' scan incomplete');
 else if(j.warnings||mode==='cash'&&j.fresh!==j.total)issues.push(mode+' scan has warnings or stale data');
 }
 if(!r.unchanged)issues.push('Personal list changed');
 return issues;
}
if(process.argv[2]==='test'){
 const fixture={prices:names.flatMap(symbol=>[1,2].map(round=>({symbol,round,stream:100,angel:100,result:'matched',skewMs:50}))),reconnectMs:3000,unchanged:true,scans:['cash','swing'].map(mode=>({mode,complete:true,state:'complete',checked:55,total:55,nifty:50,fresh:55,warnings:0}))};
 assert.deepEqual(assess(fixture),[]);
 for(const change of [{prices:fixture.prices.slice(1)},{reconnectMs:0},{scans:fixture.scans.slice(1)},{unchanged:false}])assert.ok(assess({...fixture,...change}).length);
 fixture.scans[0].fresh=54;assert.ok(assess(fixture).length);
 fixture.prices[0].angel=101;assert.ok(assess(fixture).length===2);

 const q={symbol:'NIFTY',price:100,exchangeTime:new Date(10000).toISOString()};
 assert.equal(compare(q,[{symbol:'NIFTY',price:100,time:11000}]).result,'matched');
 assert.equal(compare(q,[{symbol:'NIFTY',price:100,time:14000}]).result,'inconclusive');
 assert.equal(compare(q,[{symbol:'NIFTY',price:99,time:10000}]).result,'same-time discrepancy');
 assert.equal(compare(q,[]).result,'missing');console.log('Comparison checks passed');process.exit(0);
}
require('../tests/load-ts.cjs');
const {JSDOM}=require('jsdom'),dom=new JSDOM('<main></main>',{url:origin,pretendToBeVisual:true});
for(const k of ['window','document','navigator','HTMLElement','Event'])Object.defineProperty(global,k,{configurable:true,value:dom.window[k]});
const channels=[];
class Stream{
 constructor(path){
 assert.equal(path,'/api/niftydesk/ticks');this.ticks=[];this.started=Date.now();channels.push(this);this.c=new AbortController();
 this.read().catch(()=>{if(!this.c.signal.aborted)this.onerror?.()});
 }
 close(){this.c.abort()}
 async read(){
 const r=await api('stream',{},this.c.signal);
 if(!r.ok||!r.headers.get('content-type')?.includes('text/event-stream'))throw Error('SSE unavailable');
 let buf='';const decoder=new TextDecoder();
 for await(const bytes of r.body){
 buf+=decoder.decode(bytes,{stream:true}).replaceAll('\r','');
 while(buf.includes('\n\n')){
 const i=buf.indexOf('\n\n'),line=buf.slice(0,i);buf=buf.slice(i+2);
 if(!line.startsWith('data:'))continue;
 const data=line.slice(5),msg=JSON.parse(data);
 for(const tick of msg.ticks||[])if(names.includes(tick.symbol)&&tick.price>0&&Date.now()-tick.time>=0&&Date.now()-tick.time<=30000)this.ticks.push(tick);
 this.onmessage?.({data});
 }
 }
 if(!this.c.signal.aborted)this.onerror?.();
 }
}
window.EventSource=global.EventSource=Stream;
const React=require('react'),{createRoot}=require('react-dom/client'),{LivePrices}=require('../components/MarketLens.tsx');
const root=createRoot(document.querySelector('main'));
async function until(fn){for(let i=0;i<180;i++){if(fn())return;await sleep(250)}throw Error('Timed out awaiting fresh ticks or automatic reconnection')}
async function streamCheck(){
 root.render(React.createElement(LivePrices));await until(()=>document.querySelector('button'));document.querySelector('button').click();
 let prior,cut;
 for(let round=0;round<2;round++){
 await until(()=>channels.length===round+1&&names.every(s=>channels[round].ticks.some(t=>t.symbol===s&&(!prior||t.time>prior[s]))));
 const ch=channels[round];if(round)report.reconnectMs=Date.now()-cut;
 const res={data:await api('quote')};assert.ok(res.data.success&&!res.data.errors?.length);
 await sleep(2500);assert.equal(channels.length,round+1);
 for(const symbol of names){
 const matches=res.data.quotes.filter(q=>q.symbol===symbol);assert.equal(matches.length,1);
 const q=matches[0];assert.equal(q.exchange,'NSE');assert.equal(q.tradingSymbol,symbol==='NIFTY'?'Nifty 50':symbol+'-EQ');
 const age=Date.now()-Date.parse(q.exchangeTime);assert.ok(age>=0&&age<=30000,'Stale or invalid REST timestamp');
 report.prices.push({round:round+1,...compare(q,ch.ticks)});
 }
 if(!round){prior=Object.fromEntries(names.map(s=>[s,Math.max(...ch.ticks.filter(t=>t.symbol===s).map(t=>t.time))]));cut=Date.now();ch.close();ch.onerror();await sleep(400);assert.ok(!document.querySelector('main').textContent.includes('₹'),'Old prices remained after disconnect')}
 }
}
const report={started:new Date().toISOString(),prices:[],scans:[],phase:'Connecting'};
const save=()=>api('save',report);
async function run(){
 await api('begin');report.begun=true;await save();
 try{await streamCheck()}catch{report.streamError='Incomplete stream comparison or reconnection. Check data health.'}
 finally{root.unmount();channels.forEach(c=>c.close());dom.window.close()}
 report.phase='Checking scans';await save();
 for(const mode of ['cash','swing']){
 const start=Date.now();let job=await api(mode);const id=job.id;
 report.scans.push(job);await save();
 for(let n=0;n<72&&!job.complete;n++){
 await sleep(10000);
 job=await api('progress');assert.equal(job.id,id);assert.equal(job.mode,mode);
 report.scans[report.scans.length-1]={...job,seconds:Math.round((Date.now()-start)/1000)};
 if(n%3===0||job.state!=='running')await save();
 if(job.state==='stopped'||job.exhausted)break;
 }
 if(!job.complete&&!job.exhausted)throw Error('Incomplete '+mode);
 }
 report.phase='Reviewing saved results';await save();
}
async function review(){
 const stored=await api('review');
 assert.equal(stored.started,report.started);
 assert.deepEqual(stored.scans,report.scans);
 assert.deepEqual(stored.prices,report.prices);
 report.issues=assess(stored);
 report.phase=report.issues.length?'WAIT · Review needed':'Verified · Prices, reconnection and both scans passed';
 if(report.issues.length)process.exitCode=1;
 await save();
}
run().catch(async e=>{
 report.phase='Incomplete · '+(/^HTTP [0-9]+ [a-z]+$|^Incomplete (cash|swing)$/.test(e.message)?e.message:'Check data health');
 process.exitCode=1;
 if(report.begun)await save();
}).then(async()=>{if(report.begun)await review()}).catch(async()=>{
 report.phase='WAIT · Saved results could not be verified';
 await save().catch(()=>{});process.exitCode=1;
}).finally(async()=>{
 try{await api('notify')}catch{process.exitCode=1}
});

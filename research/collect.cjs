const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
require('../tests/load-ts.cjs');
const {istDateKey}=require('../lib/marketHours.ts'),{completedSession}=require('../lib/swingCalendar.ts'),{verifiedSession}=require('../lib/tradingCalendar.ts');
const {stockResearch,macroResearch,institutional}=require('../lib/automatedResearch.ts'),{tone}=require('../lib/marketLens.ts');
const base='https://intraday-stock-tracker-india.vercel.app';
const dir=path.resolve(__dirname,'../../nd-private');
fs.mkdirSync(dir,{recursive:true,mode:0o700});
const secret=process.env.APP_AUTH_TOKEN||fs.readFileSync('/Users/knataraj/Documents/intraday-stock-tracker-india/.env.local','utf8').match(/^APP_AUTH_TOKEN=(.+)$/m)?.[1].trim().replace(/^['"]|['"]$/g,'');
async function api(url,body){
 assert(secret);
 const r=await fetch(base+url,{method:body?'POST':'GET',redirect:'error',headers:{origin:base,cookie:'app_auth='+secret,'content-type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(55000)});
 if(!r.ok)throw Error('HTTP '+r.status+' '+url);
 return r.json();
}
async function run(){
 const mode=process.argv[2],day=istDateKey(),session=completedSession();
 assert(verifiedSession(day)&&['morning','close','upload'].includes(mode));
 if(mode==='upload'){
 const data=JSON.parse(fs.readFileSync(path.join(dir,day+'-report.json')));
 assert.equal(data.day,day);assert.equal(data.session,session);
 console.log(await api('/api/niftydesk/brief',data));return;
 }
 const h=await api('/api/niftydesk/status');assert.equal(h.executionMode,'PAPER_ONLY');
 assert.equal(h.session,mode==='morning'?'BEFORE_OPEN':'AFTER_CLOSE');
 assert.notEqual((await api('/api/niftydesk/research')).job?.state,'running');
 const book=(await api('/api/niftydesk/personal')).book;
 const u=(await api('/api/market/nifty50')).universe;assert.equal(u.asOf,day);assert.equal(u.members.length,50);
 const symbols=Array.from(new Set([...u.members.map(m=>m.symbol),...book.items.map(i=>i.symbol)]));
 const file=path.join(dir,day+'-'+mode+'.json');
 const data=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):{day,session,mode,symbols,rows:{},macro:await macroResearch(),flow:await institutional()};
 assert.deepEqual(data.symbols,symbols);assert.equal(data.session,session);
 const pending=symbols.filter(s=>!data.rows[s]);
 for(let i=0;i<pending.length;i+=2){
 const batch=pending.slice(i,i+2);
 const [daily,notes]=await Promise.all([api('/api/market/daily',{symbols:batch}),Promise.all(batch.map(stockResearch))]);
 assert(daily.success);if(daily.errors?.some(e=>/limit|auth|tracking|timeout/i.test(e.error)||e.retryAfterMs))throw Error('Provider hold. Resume later.');
 for(const [n,s] of batch.entries()){
 const bars=daily.candles[s],error=daily.errors.find(e=>e.symbol===s)?.error;
 data.rows[s]={personal:book.items.some(x=>x.symbol===s),bars:error?[]:bars,error,notes:notes[n],tone:tone(notes[n],Date.now()).label};
 }
 data.at=new Date().toISOString();fs.writeFileSync(file+'.tmp',JSON.stringify(data),{mode:0o600});fs.renameSync(file+'.tmp',file);console.log(Object.keys(data.rows).length,symbols.length);
 }
}
run().catch(e=>{console.error(e.message.slice(0,180));process.exitCode=1})

const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
require('../tests/load-ts.cjs');
const {istDateKey}=require('../lib/marketHours.ts'),{completedSession}=require('../lib/swingCalendar.ts'),{verifiedSession}=require('../lib/tradingCalendar.ts');
const {stockResearch,macroResearch,institutional}=require('../lib/automatedResearch.ts'),{tone}=require('../lib/marketLens.ts');
const base='https://intraday-stock-tracker-india.vercel.app';
const dir=path.resolve(__dirname,'../../nd-private');
fs.mkdirSync(dir,{recursive:true,mode:0o700});
async function api(op,body={}){
 const url=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
 url.searchParams.set('audience','niftydesk-private-research-v1');
 const oidc=await fetch(url,{redirect:'error',headers:{Authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},signal:AbortSignal.timeout(10000)});
 assert(oidc.ok);
 const token=(await oidc.json()).value;
 const r=await fetch(base+'/api/niftydesk/runner?op='+op,{method:'POST',redirect:'error',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(55000)});
 if(!r.ok)throw Error('HTTP '+r.status+' '+op);
 return r.json();
}
async function run(){
 const mode=process.argv[2],day=istDateKey(),session=completedSession();
 if(mode==='probe'){assert((await api('probe')).ready);console.log('Workflow identity verified');return}
 assert(verifiedSession(day)&&['morning','close','upload'].includes(mode));
 if(mode==='upload'){
 const data=JSON.parse(fs.readFileSync(path.join(dir,day+'-report.json')));
 assert.equal(data.day,day);assert.equal(data.session,session);
 console.log(await api('publish',data));return;
 }
 const init=await api('init');assert.equal(init.mode,mode);assert.equal(init.day,day);
 if(init.done){console.log('Report already published');process.exitCode=42;return}
 const {symbols,personal,morning}=init;
 if(mode==='close'&&morning)fs.writeFileSync(path.join(dir,day+'-morning-report.json'),JSON.stringify(morning),{mode:0o600});
 const file=path.join(dir,day+'-'+mode+'.json');
 const data=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):{day,session,mode,symbols,rows:{},macro:await macroResearch(),flow:await institutional()};
 assert.deepEqual(data.symbols,symbols);assert.equal(data.session,session);
 const pending=symbols.filter(s=>!data.rows[s]);
 for(let i=0;i<pending.length;i+=2){
 const batch=pending.slice(i,i+2);
 const [daily,notes]=await Promise.all([api('daily',{symbols:batch}),Promise.all(batch.map(stockResearch))]);
 assert(daily.success);if(daily.errors?.some(e=>/limit|auth|tracking|timeout/i.test(e.error)||e.retryAfterMs))throw Error('Provider hold. Resume later.');
 for(const [n,s] of batch.entries()){
 const bars=daily.candles[s],error=daily.errors.find(e=>e.symbol===s)?.error;
 data.rows[s]={personal:personal.includes(s),bars:error?[]:bars,error,notes:notes[n],tone:tone(notes[n],Date.now()).label};
 }
 data.at=new Date().toISOString();fs.writeFileSync(file+'.tmp',JSON.stringify(data),{mode:0o600});fs.renameSync(file+'.tmp',file);console.log(Object.keys(data.rows).length,symbols.length);
 }
}
run().catch(e=>{console.error(/^HTTP [0-9]+ [a-z]+$/.test(e.message)?e.message:'Research collection failed');process.exitCode=1})

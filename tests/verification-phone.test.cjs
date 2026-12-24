require('./load-ts.cjs');
const {summary}=require('../lib/verificationPush.ts');
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
test('phone report includes both rounds, both scans, timing and failures',()=>{
 const body=summary({phase:'WAIT',issues:['cash stale'],reconnectMs:5200,
 prices:['NIFTY','HDFCBANK','ICICIBANK'].flatMap(symbol=>[1,2].map(round=>({symbol,round,stream:100+round,angel:100+round,result:'matched'}))),
 scans:[{mode:'cash',checked:56,total:56,complete:true,warnings:1},{mode:'swing',checked:30,total:56,complete:false,warnings:0}]});
 for(const name of ['Nifty 50','HDFC Bank','ICICI Bank'])assert.ok(body.includes(name+' 101/101 → 102/102'));
 for(const text of ['5.2s','Cash 56/56 complete','Swing 30/56 incomplete','cash stale'])assert.ok(body.includes(text));
 assert.match(summary(null),/No saved report/);
});
test('report push opens only the private report and drops expired prices',async()=>{
 const handlers={},shown=[],opened=[];
 const self={location:{origin:'https://example.test'},addEventListener:(n,h)=>handlers[n]=h,
 registration:{showNotification:async(t,v)=>shown.push(v)},clients:{openWindow:async u=>opened.push(u)}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../public/sw.js'),'utf8'),{self});
 for(const dt of [-10000,10000])handlers.push({data:{json:()=>({kind:'VERIFY',title:'Report',body:'Swing',expiresAt:Date.now()+dt})},waitUntil(){}});
 assert.equal(shown.length,1);
 handlers.notificationclick({notification:{data:shown[0].data,close(){}},waitUntil(){}});
 assert.deepEqual(opened,['https://example.test/niftydesk/research#verification']);
});
test('ASTRA notification opens private monitoring only and excludes stale messages',()=>{
 const handlers={},shown=[],opened=[];
 const self={location:{origin:'https://example.test'},addEventListener:(n,h)=>handlers[n]=h,
 registration:{showNotification:async(t,v)=>shown.push(v)},clients:{openWindow:async u=>opened.push(u)}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../public/sw.js'),'utf8'),{self});
 for(const dt of [-10000,10000])handlers.push({data:{json:()=>({kind:'ASTRA',title:'SBIN',body:'Review',expiresAt:Date.now()+dt})},waitUntil(){}});
 assert.equal(shown.length,1);
 handlers.notificationclick({notification:{data:shown[0].data,close(){}},waitUntil(){}});
 assert.deepEqual(opened,['https://example.test/niftydesk/paper#astra']);
});

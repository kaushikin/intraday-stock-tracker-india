require('./load-ts.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),{validBrief}=require('../lib/brief.ts');
const now=new Date('2026-12-24T08:15:00+05:30');
function sample(){
 const stats={net:0,drawdown:0,lossStreak:0,wins:0,losses:0,fees:0,trades:[]};
 return {day:'2026-12-24',session:'2026-12-23',mode:'morning',at:now.toISOString(),ranked:Array.from({length:50},(_,i)=>({symbol:'T'+i,watch:false,score:1,close:100,bull:'',bear:'',notes:[]})),blocked:[],strategies:{'Qlib ridge':stats,'Five-day momentum':stats}};
}
test('only current, complete and unique research reports accepted',()=>{
 const b=sample();assert.ok(validBrief(b,now));
 for(const edit of [{day:'2026-12-23'},{mode:'close'},{session:'2026-12-24'},{ranked:b.ranked.slice(1)},{blocked:[{symbol:'T1'}]}])assert.equal(validBrief({...b,...edit},now),false);
 b.strategies['Qlib ridge'].trades.push({day:'2026-12-24',net:5});assert.equal(validBrief(b,now),false);
});
test('report writes reject off-origin requests without accessing saved data',async()=>{
 const route=require('../app/api/niftydesk/brief/route.ts'),{NextRequest}=require('next/server');
 const r=await route.POST(new NextRequest('https://app.test/api/niftydesk/brief',{method:'POST',headers:{origin:'https://other.test'}}));assert.equal(r.status,403);
});

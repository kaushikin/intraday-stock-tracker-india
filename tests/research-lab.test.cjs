require('./load-ts.cjs');
const test=require('node:test'),assert=require('node:assert/strict');
const {replay,evidence,pending,status}=require('../lib/researchLab.ts');
const bars=Array.from({length:7},(_,i)=>({time:new Date(Date.parse('2026-12-22T03:45Z')+i*300000).toISOString(),open:i===6?102:100,high:i===6?130:i===5?103:101,low:i===6?98:99,close:i===5?102:100,volume:100}));
test('simulation needs a later bar, includes costs and treats simultaneous stop and target as loss',()=>{
 assert.equal(replay(bars.slice(0,6)).trades.length,0);
 const t=replay(bars).trades[0];assert.equal(t.entered,bars[6].time);assert.equal(t.reason,'Stop');assert.ok(t.fees>0&&t.pnl<0&&t.pnl>=-100&&t.qty*t.entry<10000);
 const win=replay([...bars.slice(0,6),{...bars[6],low:101,close:104}]);assert.equal(win.wins,1);
 assert.equal(replay([...bars.slice(0,6),{...bars[6],open:300,high:305}]).rejected,1);
});
test('a stalled run keeps completed symbols and excludes duplicate work',()=>{
 const j={symbols:['A','B','C'],rows:[{symbol:'B'}],state:'running',updated:1};
 assert.deepEqual(pending(j),['A','C']);assert.equal(status(j,100),'running');assert.equal(status(j,120000),'interrupted');
});
test('research evidence excludes future publications and unsafe URLs',()=>{
 const row='News | BEL | 2026-12-21T10:00:00+05:30 | https://example.org | filing';
 assert.equal(evidence(row,Date.parse('2026-12-22'))[0].symbol,'BEL');
 assert.throws(()=>evidence(row,1));assert.throws(()=>evidence(row.replace('https://','javascript:')));
});
test('private scan rejects cross-origin changes before reading any storage',async()=>{
 const route=require('../app/api/niftydesk/research/route.ts'),{NextRequest}=require('next/server');
 assert.equal((await route.POST(new NextRequest('https://app.test/api/niftydesk/research',{method:'POST',headers:{origin:'https://other.test'}}))).status,403);
});

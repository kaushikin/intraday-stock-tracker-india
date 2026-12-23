require('./load-ts.cjs');
const test=require('node:test'),assert=require('node:assert/strict');
const {windowOpen,coverage}=require('../lib/cloudVerification.ts');
test('only the approved date during trading after 10 IST is eligible',()=>{
 for(const [d,ok] of [['2026-12-24T09:59',false],['2026-12-24T10:00',true],['2026-12-24T15:31',false],['2027-12-24T10:00',false]])assert.equal(windowOpen(new Date(d+':00+05:30')),ok);
});
test('neither duplicates nor incorrect symbols can pass full scan verification',()=>{
 const members=Array.from({length:50},(_,i)=>'A'+i),j={members,personal:['A1','B'],state:'complete',rows:[...members,'B'].map(symbol=>({symbol}))};
 assert.equal(coverage(j).complete,true);assert.equal(coverage({...j,state:'paused'}).complete,false);
 for(const symbol of ['A1','C'])assert.equal(coverage({...j,rows:[...j.rows.slice(0,-1),{symbol}]}).complete,false);
});

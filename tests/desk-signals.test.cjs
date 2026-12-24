require('./load-ts.cjs');
const test=require('node:test'),assert=require('node:assert/strict');
const {marketLabel,winSummary}=require('../lib/deskSignals.ts');
test('market labels depend on direction, data validity and setup only',()=>{
 for(const side of ['BUY','SELL']){
  assert.equal(marketLabel(side),'REVIEW · '+side);
  assert.equal(marketLabel(side,true),'WAIT');
 }
 assert.equal(marketLabel('DATA',false,true),'WAIT');
 assert.equal(marketLabel('WAIT',false,true),'AVOID');
 assert.equal(marketLabel('WAIT'),'WAIT');
});
test('win rate includes flat closes and excludes missing results, future closes and open positions',()=>{
 assert.equal(winSummary([]).rate,'—');
 const rows=[1,-1,0,undefined].map(net=>({net,exitedAt:'2025-01-01'}));
 assert.deepEqual(winSummary([...rows,{net:20},{net:40,exitedAt:'2027-01-01'}],Date.parse('2026-01-01')),{wins:1,closed:3,rate:'33.3%'});
});

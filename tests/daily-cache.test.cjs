require('./load-ts.cjs')
const test=require('node:test'),assert=require('node:assert/strict')
const {tickWindows}=require('../lib/tickWindow.ts')
const {parseDay}=require('../lib/nseDaily.ts')
test('daily archive rejects duplicates, wrong day, non EQ and invalid prices',()=>{
const header='SYMBOL,SERIES,DATE1,OPEN_PRICE,HIGH_PRICE,LOW_PRICE,CLOSE_PRICE,TTL_TRD_QNTY\n'
const row='BEL,EQ,23-Dec-2026,10,13,8,12,230'
const parse=x=>parseDay(header+x,'2026-12-23',false,new Set(['BEL']))
assert.equal(parse(row).BEL[4],12)
for(const bad of [row+'\n'+row,row.replace('EQ','BE'),row.replace('23-','22-'),row.replace('13','11')])assert.throws(()=>parse(bad))
})
test('sampled windows discard partial and interrupted periods',()=>{
for(const gap of [true,false]){
const record=tickWindows();let bar
for(let time=295000;time<=600000;time+=5000)if(!gap||time<400000||time>420000)bar=record({time,symbol:'BEL',price:time})
assert.equal(bar?.close,gap?undefined:595000)
}
})

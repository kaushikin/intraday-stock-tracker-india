require('./load-ts.cjs');
const test = require('node:test'), assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const dom = new JSDOM('', {url:'https://risk.test',pretendToBeVisual:true});
for (const k of ['window','document','navigator','localStorage','Event']) Object.defineProperty(global,k,{value:dom.window[k],configurable:true});
let queue = Promise.resolve();
Object.defineProperty(navigator,'locks',{configurable:true,value:{request:(_,fn)=>{const p=queue.then(fn);queue=p.catch(()=>{});return p;}}});
const risk = require('../lib/paperRisk.ts'), store = require('../lib/paperAccountStorage.ts'), j = require('../lib/outcomeJournal.ts');
const feed = require('../lib/liveFeedValidation.ts');
const now = new Date('2026-12-04T10:00:00+05:30');
const closed = (id, net, at='2026-12-04T09:50:00+05:30') => ({id,net,strategy:'test',enteredAt:'2026-12-01T04:20:00Z',exitedAt:at,risk:50,cash:1000});
const planned = (symbol='SBIN',quantity=10) => j.cashRecord({version:1,symbol,mode:'INTRADAY',side:'BUY',asOf:'2026-12-04T04:15:00Z',entry:200,stop:194,target:220,tick:.05,basis:'Synthetic test'},quantity,0,0,'2026-12-04T04:16:00.000Z');
const enter = {type:'ENTER',entry:{price:200,quantity:10,at:'2026-12-04T04:17:00.000Z'}};
const put = rows => localStorage.setItem(j.OUTCOME_KEY,j.serialiseOutcomes(rows));
test.beforeEach(()=>localStorage.clear());
test('exact account ceilings, charges, cash affordability and minimum whole quantity',()=>{
 const a=risk.paperRiskAccount([],now);
 assert.equal(a.balance,10000);assert.equal(a.riskBudget,100);
 assert.deepEqual(risk.paperRiskReasons(a,100,10000),[]);
 assert.match(risk.paperRiskReasons(a,100.001,100).join(' '),/exceeds/);
 assert.match(risk.paperRiskReasons(a,50,10000.01).join(' '),/No leverage/);
 assert.ok(risk.paperRiskReasons(a,NaN,100).length);
 assert.equal(risk.affordableQuantity(a,1,100000,q=>({risk:q*7+20,cash:q*200+20})),11);
 assert.equal(risk.affordableQuantity(a,65,6500,q=>({risk:q*2+10,cash:q*100+10})),0);
 const cost=store.outcomeRiskCost(planned());assert.ok(cost.risk>60);assert.ok(cost.cash>2000);
});
test('daily and monthly stops latch despite recovery; resets use IST calendar and include open reserves',()=>{
 const rows=[closed('a',-200),closed('b',300,'2026-12-04T09:55:00+05:30')];
 let a=risk.paperRiskAccount(rows,now);assert.equal(a.daily,100);assert.equal(a.dailyStopped,true);assert.equal(a.riskBudget,0);
 a=risk.paperRiskAccount(rows,new Date('2026-12-05T00:00:00+05:30'));assert.equal(a.dailyStopped,false);assert.equal(a.riskBudget,100);
 const month=[closed('m',-1000,'2026-12-01T12:00:00+05:30'),closed('recovery',1500,'2026-12-02T12:00:00+05:30')];
 assert.equal(risk.paperRiskAccount(month,now).monthlyStopped,true);
 assert.equal(risk.paperRiskAccount(month,new Date('2027-01-01T00:00:00+05:30')).monthlyStopped,false);
 const open={id:'o',strategy:'test',enteredAt:'2026-12-04T04:20:00Z',risk:70,cash:1500};
 a=risk.paperRiskAccount([open,closed('loss',-150)],now);assert.equal(a.openRisk,70);assert.equal(a.riskBudget,0);assert.equal(a.availableCash,8350);
 a=risk.paperRiskAccount([open],now);assert.equal(a.riskBudget,30);
});
test('statistics exclude open/planned outcomes and retain net cost losses and drawdown per strategy',()=>{
 const stats=risk.strategyStats([closed('1',150),closed('2',-100,'2026-12-04T09:51:00+05:30'),closed('3',0,'2026-12-04T09:52:00+05:30'),{id:'o',strategy:'test',enteredAt:'2026-12-04T04:20:00Z',risk:50,cash:1000}]);
 assert.equal(stats.length,1);assert.equal(stats[0].count,3);assert.equal(stats[0].net,50);assert.equal(stats[0].averageWin,150);assert.equal(stats[0].averageLoss,100);assert.equal(stats[0].maxDrawdown,100);assert.equal(stats[0].expectancy,50/3);
});
test('reading account does not change any journal bytes; legacy positions count and malformed data fail closed',()=>{
 const fs=require('fs');const raw=fs.readFileSync(require('path').join(__dirname,'fixtures/scanner-v1-open.json'),'utf8');
 localStorage.setItem('scanner_paper_journal_v1',raw);put([planned()]);
 const before=JSON.stringify({...localStorage});const positions=store.readRiskPositions();
 assert.equal(positions.length,1);assert.ok(risk.paperRiskAccount(positions).openRisk>0);assert.equal(JSON.stringify({...localStorage}),before);
 localStorage.setItem('paper_trading_book_v1','broken');assert.throws(()=>store.readRiskPositions());assert.equal(localStorage.getItem('paper_trading_book_v1'),'broken');
});
test('two concurrent entries cannot spend the same risk budget; exits remain possible after a loss breach',async t=>{
 const load=feed.loadEntryFeed,problem=feed.entryFeedProblem;feed.loadEntryFeed=async()=>({kind:'cash'});feed.entryFeedProblem=()=>null;
 t.after(()=>{feed.loadEntryFeed=load;feed.entryFeedProblem=problem;});
 const a=planned('SBIN'),b=planned('INFY');put([a,b]);
 const results=await Promise.allSettled([j.updateOutcome(a.id,0,enter),j.updateOutcome(b.id,0,enter)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.match(results.find(r=>r.status==='rejected').reason.message,/risk budget/);
 const open=j.readOutcomeJournal().find(r=>r.status==='OPEN');
 await j.updateOutcome(open.id,open.revision,{type:'CLOSE',exit:{price:180,charges:10,at:'2026-12-04T04:25:00.000Z',reason:'STOP',notes:'Synthetic gap loss'}});
 assert.equal(j.readOutcomeJournal().find(r=>r.id===open.id).exit.charges,10);
 assert.equal(risk.paperRiskAccount(store.readRiskPositions(),now).dailyStopped,true);
});
test('stale live entry proof and changed risk at lock time cannot write a journal',async t=>{
 const load=feed.loadEntryFeed,problem=feed.entryFeedProblem;feed.loadEntryFeed=async()=>({kind:'cash'});feed.entryFeedProblem=()=> 'Exchange quote is stale';
 t.after(()=>{feed.loadEntryFeed=load;feed.entryFeedProblem=problem;});
 const row=planned();put([row]);const raw=localStorage.getItem(j.OUTCOME_KEY);
 await assert.rejects(j.updateOutcome(row.id,0,enter),/stale/);assert.equal(localStorage.getItem(j.OUTCOME_KEY),raw);
 feed.entryFeedProblem=()=>null;
 feed.loadEntryFeed=async()=>{const other=j.applyOutcome(planned('INFY'),enter);put([row,other]);return {kind:'cash'};};
 await assert.rejects(j.updateOutcome(row.id,0,enter),/risk budget/);assert.equal(j.readOutcomeJournal().find(r=>r.id===row.id).status,'PLANNED');
});
test('restoring oversized historical records preserves them without silently opening new trades',async()=>{
 const record=planned('SBIN',100);const raw=j.serialiseOutcomes([record]);
 await j.restoreOutcomes(raw);assert.equal(j.readOutcomeJournal()[0].plan.quantity,100);
 const before=localStorage.getItem(j.OUTCOME_KEY);
 await assert.rejects(j.updateOutcome(record.id,0,{...enter,entry:{...enter.entry,quantity:100}}),/risk budget|cash/);
 assert.equal(localStorage.getItem(j.OUTCOME_KEY),before);
});
test('legacy restore uses validated replacement and imported losses, while other corrupt books still block entry',()=>{
 const raw=JSON.parse(require('fs').readFileSync(require('path').join(__dirname,'fixtures/scanner-v1-open.json'),'utf8'));
 localStorage.setItem('scanner_paper_journal_v1','damaged-original');
 assert.doesNotThrow(()=>store.guardLegacyRisk([],raw.positions,'scanner'));
 assert.equal(localStorage.getItem('scanner_paper_journal_v1'),'damaged-original');
 localStorage.setItem('paper_trading_book_v1','damaged-other');
 assert.throws(()=>store.guardLegacyRisk([],raw.positions,'scanner'));
});

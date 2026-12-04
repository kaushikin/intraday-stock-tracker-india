require('./load-ts.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),{gzipSync}=require('node:zlib');
const n=require('../lib/nseCashFile.ts'),e=require('../lib/nseCashEvidence.ts'),{quoteProblem}=require('../lib/marketDataQuality.ts');
const {master}=require('./data-provenance-fixture.cjs');
const now=new Date('2026-12-05T01:00:00+05:30'),source='https://nsearchives.nseindia.in/content/cm/NSE_CM_security_04122026.csv.gz';
const row={FinInstrmId:'2885',TckrSymb:'RELIANCE',SctySrs:'EQ',ISIN:'INE002A01018',NewBrdLotQty:'1',BidIntrvl:'10',PrtdToTrad:'0',CallAuctnInd:'1',SctyStsNrmlMkt:'6',ElgbltyNrmlMkt:'1',DelFlg:'N',FinInstrmNm:'RELIANCE, INDUSTRIES'};
const columns=Object.keys(row),cell=s=>'"'+String(s).replaceAll('"','""')+'"';
const csv=(rows=[row])=>columns.join(',')+'\r\n'+rows.map(r=>columns.map(k=>cell(r[k]??'')).join(',')).join('\r\n');
const file=()=>({source,reportDate:'2026-12-04',fetchedAt:now.toISOString(),contentHash:'a'.repeat(64),entries:n.parseNseCash(csv())});
const instrument=()=>({exchange:'NSE',symbol:'RELIANCE',token:'2885',tradingSymbol:'RELIANCE-EQ',tickSize:.1,asOf:'2026-12-05',provenance:master(now.toISOString())});
const quote=c=>({...c,master:c.provenance,price:1341.6,exchangeTime:now.toISOString(),lastUpdated:now.toISOString()});
test('CM schema uses documented eligibility/session fields, excludes suspended and test securities, and converts paise ticks',()=>{
 const entries=n.parseNseCash('\uFEFF'+csv());assert.equal(entries.get('2885').tickSize,.1);assert.equal(entries.get('2885').isin,'INE002A01018');
 for(const patch of [{PrtdToTrad:'1'},{SctyStsNrmlMkt:'1'},{SctyStsNrmlMkt:'2'},{SctyStsNrmlMkt:'4'},{SctyStsNrmlMkt:'5'}])assert.equal(n.parseNseCash(csv([{...row,...patch}])).size,1);
 for(const patch of [{PrtdToTrad:'2'},{SctyStsNrmlMkt:'3'},{ElgbltyNrmlMkt:'0'},{DelFlg:'Y'},{CallAuctnInd:'4'},{NewBrdLotQty:'10'},{SctySrs:'BE'},{TckrSymb:'011NSETEST',ISIN:'DUMMYSAN005'}]){
  assert.equal(n.parseNseCash(csv([row,{...row,FinInstrmId:'9001',TckrSymb:'OTHER',...patch}])).size,1);
 }
 for(const patch of [{ISIN:'BAD'},{BidIntrvl:'0'},{NewBrdLotQty:'1.5'},{FinInstrmId:'bad'}])assert.throws(()=>n.parseNseCash(csv([{...row,...patch}])),/invalid/);
 assert.throws(()=>n.parseNseCash(csv([row,row])),/ambiguous/);
 assert.throws(()=>n.parseNseCash(csv().replace('BidIntrvl','TickSz')),/schema/);
 assert.throws(()=>n.parseNseCash(csv()+'\n1,2'),/incomplete/);
 assert.throws(()=>n.parseNseCash(csv()+'\n"unclosed'),/unterminated/);
});
test('cash evidence binds exact fields, fails unavailable/mismatched data, and never certifies index feed tokens as cash',()=>{
 const c=instrument(),before=JSON.stringify(c),checked=n.compareNseCash(c,file());
 assert.equal(e.nseCashProblem(quote(checked),now),null);assert.equal(JSON.stringify(c),before);
 assert.equal(quoteProblem(quote(checked),now),null);
 for(const patch of [{token:'1333'},{symbol:'OTHER'},{tradingSymbol:'OTHER-EQ'},{tickSize:.05},{exchange:'BSE'}]){
  const bad=n.compareNseCash({...c,...patch},file());assert.equal(bad.provenance.exchangeVerified,false);assert.ok(e.nseCashProblem(quote(bad),now));
 }
 const unavailable=n.compareNseCash(checked);assert.equal(unavailable.provenance.cash,undefined);assert.ok(quoteProblem(quote(unavailable),now));
 const idx=n.compareNseCash({...c,symbol:'NIFTY',token:'99926000',tradingSymbol:'Nifty 50',tickSize:0},file());
 assert.equal(idx.provenance.instrumentKind,'INDEX');assert.equal(idx.provenance.exchangeVerified,false);assert.equal(idx.provenance.cash,undefined);assert.equal(e.nseCashProblem(quote(idx),now),null);
 assert.ok(e.nseCashProblem({...quote(idx),token:'wrong'},now));
 assert.match(quoteProblem({...quote(checked),exchangeTime:new Date(+now-31000).toISOString()},now),/stale/);
});
test('receipt dates, file dates, source paths, hashes and match keys are independently enforced',()=>{
 const good=quote(n.compareNseCash(instrument(),file()));
 for(const patch of [{reportDate:'2026-12-03'},{reportDate:'2026-12-06'},{reportDate:'2026-02-30'},{source:'https://example.com/file'},{contentHash:'bad'},{matchKey:'wrong'},{isin:'bad'},{series:'BE'},{lotSize:2},{fetchedAt:'2026-12-04T10:00:00+05:30'},{fetchedAt:new Date(+now+6000).toISOString()}]){
  const q=structuredClone(good);Object.assign(q.master.cash,patch);assert.ok(e.nseCashProblem(q,now),JSON.stringify(patch));
 }
 for(const key of ['cash','exchangeVerified','instrumentKind']){const q=structuredClone(good);delete q.master[key];assert.ok(e.nseCashProblem(q,now));}
 assert.ok(e.nseCashProblem(good,new Date('2026-12-06T01:00:00+05:30')));
 assert.ok(e.nseCashProblem(good,new Date('2027-01-04T10:00:00+05:30')));
});
test('download falls back only on 404, preserves the actual report date and rejects corrupt, oversized and midnight responses',async()=>{
 const bytes=gzipSync(csv()),calls=[];
 const fetcher=async url=>{calls.push(url);return calls.length===1?new Response('',{status:404}):new Response(bytes)};
 const f=await n.downloadNseCashFile(now,fetcher,()=>now);assert.equal(calls.length,2);assert.equal(f.reportDate,'2026-12-04');assert.equal(f.source,source);assert.match(f.contentHash,/^[a-f0-9]{64}$/);
 for(const status of [403,429,500]){let count=0;await assert.rejects(n.downloadNseCashFile(now,async()=>{count++;return new Response('',{status})},()=>now));assert.equal(count,1);}
 await assert.rejects(n.downloadNseCashFile(now,async()=>new Response('',{status:404}),()=>now),/no current/);
 await assert.rejects(n.downloadNseCashFile(now,async()=>new Response('bad gzip'),()=>now));
 await assert.rejects(n.downloadNseCashFile(now,async()=>new Response(bytes,{headers:{'content-length':'8000001'}}),()=>now),/size limit/);
 await assert.rejects(n.downloadNseCashFile(now,async()=>new Response(bytes),()=>new Date('2026-12-06T00:00:00+05:30')),/crossed/);
});
test('NSE refresh failures never reuse cached success; cooldown and IST-day expiry are enforced',async t=>{
 const RealDate=Date,oldFetch=global.fetch;let clock=+now,calls=0,fail=false;
 global.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[clock]));}static now(){return clock;}};
 global.fetch=async()=>{calls++;return fail?new Response('',{status:503}):new Response(gzipSync(csv()))};
 t.after(()=>{global.Date=RealDate;global.fetch=oldFetch});
 const a=await n.getNseCashFile();assert.equal((await n.getNseCashFile()).contentHash,a.contentHash);assert.equal(calls,1);
 clock+=300001;fail=true;await assert.rejects(n.getNseCashFile(),/unavailable/);await assert.rejects(n.getNseCashFile());assert.equal(calls,2);
 clock+=60001;fail=false;await n.getNseCashFile();assert.equal(calls,3);
 clock=+new RealDate('2026-12-06T01:00:00+05:30');await n.getNseCashFile();assert.equal(calls,4);
});
test('blocked diagnostics preserve dummy, BE and call-auction exclusions and explain a dated rename without allowing aliases',()=>{
 const cases=[
  {symbol:'011NSETEST',token:'14747',code:'DUMMY',patch:{ISIN:'DUMMYSAN005'}},
  {symbol:'TAKE',token:'14917',code:'BE_ONLY',patch:{ElgbltyNrmlMkt:'0'}},
  {symbol:'DCMFINSERV',token:'4775',code:'CALL_AUCTION',patch:{ElgbltyNrmlMkt:'0',CallAuctnInd:'4'}},
 ];
 const rows=[row,...cases.map(c=>({...row,FinInstrmId:c.token,TckrSymb:c.symbol,...c.patch})),{...row,FinInstrmId:'14920',TckrSymb:'TAKE',SctySrs:'BE'}];
 const f={...file(),...n.parseNseCashDetails(csv(rows))};
 for(const c of cases){const i={...instrument(),symbol:c.symbol,token:c.token,tradingSymbol:c.symbol+'-EQ'};assert.equal(n.explainCashBlock(i,f,now).code,c.code);assert.equal(n.compareNseCash(i,f).provenance.exchangeVerified,false);}
 const rename={...row,FinInstrmId:'359',TckrSymb:'RAJCC',ISIN:'INE294G01026'};
 const rf={...file(),...n.parseNseCashDetails(csv([row,rename]))};
 const old={...instrument(),token:'359',symbol:'ROML',tradingSymbol:'ROML-EQ'};const before=JSON.stringify(old);
 const reason=n.explainCashBlock(old,rf,now);assert.equal(reason.code,'SYMBOL_TRANSITION');assert.equal(reason.effectiveDate,'2026-12-07');assert.match(reason.source,/CML77705/);
 assert.match(n.explainCashBlock(old,rf,new Date('2026-12-07T10:00:00+05:30')).reason,/Provider pending/);
 assert.equal(n.compareNseCash(old,rf).provenance.exchangeVerified,false);assert.equal(JSON.stringify(old),before);
 assert.equal(n.compareNseCash({...old,symbol:'RAJCC',tradingSymbol:'RAJCC-EQ'},rf).provenance.exchangeVerified,true);
});

require('./load-ts.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),{gzipSync}=require('node:zlib');
const nse=require('../lib/nseContractFile.ts'),e=require('../lib/nseContractEvidence.ts'),f=require('./options-fixtures.cjs'),opt=require('../lib/indexOptions.ts');
const header='FinInstrmId,FinInstrmNm,TckrSymb,XpryDt,StrkPric,OptnTp,PrtdToTrad,AdmssnTp,MktTpAndId,MinLot,NewBrdLotQty,BidIntrvl,MaxTradQty,DelFlg,TradgStsNrmlMkt,ElgbltyNrmlMkt';
const rows=[f.contract('CE'),f.contract('PE'),{...f.contract('CE','BANKNIFTY'),token:'22345'}];
function csv(cs=rows){return header+'\n'+cs.map(c=>[c.token,'OPTIDX',c.underlying,(Date.parse(c.expiry+'T14:30:00Z')-Date.UTC(1980,0,1))/1000,c.strike*100,c.kind,0,0,1,c.lotSize,c.lotSize,c.tick*100,c.freezeUnits.toExponential(6),'N',2,1].join(',')).join('\n');}
const file=()=>({source:'https://nsearchives.nseindia.in/content/fo/NSE_FO_contract_02122026.csv.gz',reportDate:'2026-12-02',fetchedAt:f.now.toISOString(),contentHash:'b'.repeat(64),entries:nse.parseNseContracts(csv())});
const RealDate=Date;
function freeze(t){global.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[+f.now]))}static now(){return +f.now}};t.after(()=>global.Date=RealDate);}
test('NSE ISO headers, 1980 expiry epoch, paise prices and scientific freeze quantities produce exact CE and PE matches',()=>{
  const data=file();assert.equal(data.entries.size,3);
  for(const kind of ['CE','PE']){const c=nse.compareNseContract(f.contract(kind),data);assert.equal(e.nseContractProblem(c,f.now),null);assert.equal(c.master.exchangeVerified,true);assert.equal(c.master.exchange.matchKey,e.contractMatchKey(c));}
});
test('every contract identity or sizing mismatch rejects verification without substituting provider values',()=>{
  const data=file(),c=f.contract();
  for(const change of [{token:'99999'},{underlying:'BANKNIFTY'},{expiry:'2026-12-15'},{strike:25050},{kind:'PE'},{lotSize:75},{tick:0.1},{freezeUnits:1800}]){
    const input={...c,...change},checked=nse.compareNseContract(input,data);assert.equal(checked.master.exchangeVerified,false,JSON.stringify(change));assert.match(e.nseContractProblem(checked,f.now),/pending/);assert.equal(checked.freezeUnits,input.freezeUnits);
  }
});
test('unknown schemas, malformed values, duplicate tokens and suspended contracts cannot be verified',()=>{
  assert.throws(()=>nse.parseNseContracts(csv().replace('BidIntrvl','Unknown')),/schema/);
  assert.throws(()=>nse.parseNseContracts(csv([...rows,rows[0]])),/duplicate/);
  assert.throws(()=>nse.parseNseContracts(csv().replace(',5,1.801000e+3',',oops,1.801000e+3')),/invalid/);
  const inactive=csv().replace(',N,2,1',',N,3,1');const entries=nse.parseNseContracts(inactive);assert.equal(entries.has('12345'),false);
});
test('MII reserved identifier is zero for listed contracts; reserved, deleted, suspended and ineligible rows never verify',()=>{
  // NSE FAOP73928 PART-D: Annexure 13 B17:D17; Annexure 1 C34:C39.
  // PrtdToTrad is NOT the vendor-feed permission flag. AdmssnTp is admission.
  const names=header.split(','),input=csv().split('\n');
  for(const [field,value] of [['PrtdToTrad','1'],['PrtdToTrad','2'],['PrtdToTrad',''],['AdmssnTp','2'],['MktTpAndId','2'],['DelFlg','Y'],['TradgStsNrmlMkt','3'],['ElgbltyNrmlMkt','0']]) {
    const changed=[...input],cells=changed[1].split(',');cells[names.indexOf(field)]=value;changed[1]=cells.join(',');
    const entries=nse.parseNseContracts(changed.join('\n'));
    assert.equal(entries.has(rows[0].token),false,field+'='+value);
    assert.equal(nse.compareNseContract(rows[0],{...file(),entries}).master.exchangeVerified,false);
  }
  const changed=[...input],cells=changed[1].split(',');cells[names.indexOf('AdmssnTp')]='1';changed[1]=cells.join(',');
  assert.equal(nse.parseNseContracts(changed.join('\n')).has(rows[0].token),true);
  assert.throws(()=>nse.parseNseContracts(csv().replace('AdmssnTp','MissingAdmission')),/schema/);
});
test('December 8 Nifty CE and PE normalize the live NSE expiry epoch and exact identifiers',()=>{
  const selected=['CE','PE'].map((kind,i)=>({...f.contract(kind),symbol:'NIFTY08DEC2625700'+kind,token:String(42750+i),strike:25700,expiry:'2026-12-08'}));
  const data={...file(),entries:nse.parseNseContracts(csv([...selected,rows[2]]))};
  assert.ok(csv(selected).includes('1481207400,2570000'));
  for(const c of selected){assert.equal(nse.compareNseContract(c,data).master.exchangeVerified,true);assert.equal(data.entries.get(c.token).expiry,'2026-12-08');}
});
test('evidence binds fields, trusted source, day, report date and hash; unverified plans fail closed',()=>{
  const c=nse.compareNseContract(f.contract(),file());
  for(const change of [{source:'https://example.test/file.csv.gz'},{reportDate:'2026-11-27'},{contentHash:'x'},{fetchedAt:'2026-12-01T10:00:00Z'},{matchKey:'different'}])
    assert.match(e.nseContractProblem({...c,master:{...c.master,exchange:{...c.master.exchange,...change}}},f.now),/stale|invalid/);
  assert.match(e.nseContractProblem({...c,lotSize:75},f.now),/mismatch/);
  assert.match(e.nseContractProblem({...c,master:{...c.master,exchange:{reportDate:42}}},f.now),/malformed/);
  const s=f.snapshot();s.selected.contract.master.exchangeVerified=false;assert.equal(opt.assessOption(s,f.inputs,f.now).ok,false);
});
test('download uses latest previous-session publication only on current-file 404, records provenance and refuses network or older fallback',async t=>{
  freeze(t);const calls=[];
  const data=await nse.downloadNseContractFile(f.now,async url=>{calls.push(url);return calls.length===1?new Response('',{status:404}):new Response(gzipSync(csv()))});
  assert.equal(calls.length,2);assert.equal(data.reportDate,'2026-12-01');assert.match(data.contentHash,/^[a-f0-9]{64}$/);
  assert.equal(e.nseContractProblem(nse.compareNseContract(f.contract(),data),f.now),null);
  let n=0;await assert.rejects(()=>nse.downloadNseContractFile(f.now,async()=>{n++;return new Response('',{status:403})}),/403/);assert.equal(n,1);
  n=0;await assert.rejects(()=>nse.downloadNseContractFile(f.now,async()=>{n++;return new Response('',{status:404})}),/no current/);assert.equal(n,2);
});
test('private metadata endpoint verifies exact selection with no broker quotes and does not equate download with verification',async t=>{
  freeze(t);const feed=require('../lib/indexOptionFeed.ts'),angel=require('../lib/angel.ts'),old={file:nse.getNseContractFile,master:feed.getIndexOptions,quote:angel.getAngelMarketData};
  t.after(()=>{nse.getNseContractFile=old.file;feed.getIndexOptions=old.master;angel.getAngelMarketData=old.quote});
  nse.getNseContractFile=async()=>file();feed.getIndexOptions=async()=>rows;angel.getAngelMarketData=async()=>{throw Error('Broker quote must not be used')};
  const {GET}=require('../app/api/niftydesk/exchange-contracts/route.ts'),{NextRequest}=require('next/server');
  const request=symbol=>new NextRequest('https://app.test/api/niftydesk/exchange-contracts'+(symbol?'?symbol='+symbol:''));
  let r=await GET(request(rows[0].symbol)),body=await r.json();assert.equal(r.status,200);assert.equal(body.verified,true);assert.equal(body.contract.token,rows[0].token);
  body=await (await GET(request())).json();assert.equal(body.fileAvailable,true);assert.equal(body.verified,undefined);
  nse.getNseContractFile=async()=>{throw Error('private fixture')};r=await GET(request());assert.equal(r.status,503);assert.equal(JSON.stringify(await r.json()).includes('private fixture'),false);
});

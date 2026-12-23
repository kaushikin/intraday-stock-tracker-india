require('./load-ts.cjs');
const {companyEvidence,releases,stockResearch}=require('../lib/automatedResearch.ts');
const test=require('node:test'),assert=require('node:assert/strict');
const now=Date.parse('2026-12-23T11:00:00Z');
const page='<a href="https://www.nseindia.com/get-quotes/equity?symbol=BEL"></a><section id="quarters">Figures in Rs. Crores<table><th data-date-key="2025-09-30"></th><th data-date-key="2026-09-30"></th><tr><td>Sales +</td><td>1,000</td><td>1,200</td></tr><tr><td>Net Profit</td><td>-5</td><td>8</td></tr></table></section><section id="documents"><a href="https://www.bseindia.com/file">Order<div><time datetime="2026-12-21T14:00:00+05:30"></time></div></a></section>';
test('company data binds exact NSE identity, quarter and dated BSE link',()=>{
 const r=companyEvidence('BEL',page,now);assert.equal(r.length,2);assert.match(r[1].note,/1200 cr \(20.0% YoY\)/);assert.match(r[1].note,/Net Profit ₹8 cr ·/);assert.equal(r[1].at,new Date(now).toISOString());
 assert.deepEqual(companyEvidence('BELL',page,now),[]);assert.deepEqual(companyEvidence('BEL',page,now+200*86400000),[]);assert.equal(companyEvidence('BEL',page.replace('2026-12-21','2026-12-25'),now).length,1);
 assert.equal(companyEvidence('BEL',page.replace('www.bseindia.com','www.bseindia.com.evil.test'),now).length,1);
});
test('RBI feed uses IST when unspecified, rejects future, stale and non RBI items',()=>{
 const xml='<item><title><![CDATA[Policy]]></title><link>https://www.rbi.org.in/a</link><pubDate>Wed, 23 Dec 2026 15:40:00</pubDate></item>';
 assert.equal(releases(xml,now)[0].at,'2026-12-23T10:10:00.000Z');for(const t of [now-3600000,now+8*86400000])assert.deepEqual(releases(xml,t),[]);
 assert.deepEqual(releases(xml.replace('www.rbi.org.in','other.test'),now),[]);
});
test('research source outage cannot abort Angel scans',async t=>{
 const old=global.fetch;t.after(()=>global.fetch=old);global.fetch=async()=>{throw Error('offline')};assert.deepEqual(await stockResearch('BEL'),[]);
});

require('./load-ts.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),feed=require('../lib/indexOptionFeed.ts');
const {AngelRequestError}=require('../lib/angelErrors.ts'),{POST}=require('../app/api/market/options/route.ts');
test('options endpoint maps Angel headerless 403 throttles to HTTP 429 with cooldown, keeping unexpected errors private',async t=>{
  const original=feed.readIndexOptions;t.after(()=>feed.readIndexOptions=original);
  const req={text:async()=>JSON.stringify({underlying:'NIFTY'}),signal:new AbortController().signal};
  feed.readIndexOptions=async()=>{throw new AngelRequestError('RATE_LIMIT',403,true,'Angel rate limit.',60000)};
  const r=await POST(req),body=await r.json();assert.equal(r.status,429);assert.equal(r.headers.get('retry-after'),'60');assert.equal(body.retryAfterMs,60000);assert.equal(body.snapshot,undefined);
  feed.readIndexOptions=async()=>{throw Error('secret fixture')};assert.equal(JSON.stringify(await (await POST(req)).json()).includes('secret fixture'),false);
});
test('NSE diagnostic download cannot claim verification from a successful HTTP response alone',async t=>{
  const fetch=global.fetch;t.after(()=>global.fetch=fetch);const {gzipSync}=require('node:zlib'),{GET}=require('../app/api/niftydesk/exchange-contracts/route.ts');
  let url;global.fetch=async u=>{if(u.includes('/api/'))return new Response('',{status:503});url=u;return new Response(gzipSync('token,name\n1,NIFTY\n'))};
  const req={signal:new AbortController().signal};const r=await GET(req),b=await r.json();assert.equal(r.status,200);assert.equal(b.verified,false);assert.match(b.sha256,/^[a-f0-9]{64}$/);assert.match(url,/^https:\/\/nsearchives\.nseindia\.in\/content\/fo\/NSE_FO_contract_\d{8}\.csv\.gz$/);
  global.fetch=async()=>{throw Error('secret fixture')};const fail=await GET(req);assert.equal(fail.status,503);assert.equal(JSON.stringify(await fail.json()).includes('secret fixture'),false);
});

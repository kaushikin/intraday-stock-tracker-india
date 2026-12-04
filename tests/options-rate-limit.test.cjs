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

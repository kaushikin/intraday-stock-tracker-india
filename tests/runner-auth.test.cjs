require('./load-ts.cjs');
const {allowedRunner}=require('../lib/runnerAuth.ts'),test=require('node:test'),assert=require('node:assert/strict');
const repo='kaushikin/intraday-stock-tracker-india',claims={repository_id:'1242674246',repository_owner_id:'95680521',repository:repo,ref:'refs/heads/main',workflow_ref:repo+'/.github/workflows/niftydesk.yml@refs/heads/main',runner_environment:'github-hosted',event_name:'schedule'};
test('only scheduled main workflow eligible for data; push can probe only',()=>{
 assert.equal(allowedRunner(claims,false),true);
 for(const key of Object.keys(claims))assert.equal(allowedRunner({...claims,[key]:'other'},false),false);
 assert.equal(allowedRunner({...claims,event_name:'push'},true),true);
 assert.equal(allowedRunner({...claims,event_name:'push'},false),false);
 assert.equal(allowedRunner({...claims,event_name:'pull_request'},true),false);
});
test('unsigned and invalid runner requests are rejected before any broker or storage operations',async()=>{
 const {POST}=require('../app/api/niftydesk/runner/route.ts'),{NextRequest}=require('next/server');
 for(const op of ['astra','probe','init','publish','daily','check-begin','check-stream','check-cash'])for(const authorization of ['','Bearer fake']){
 const res=await POST(new NextRequest('https://app.test/api/niftydesk/runner?op='+op,{method:'POST',headers:{authorization}}));assert.equal(res.status,401)}
});

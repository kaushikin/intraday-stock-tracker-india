require('./load-ts.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const {workspaceHref,NiftydeskContext,default:WorkspaceLink}=require('../components/WorkspaceLink.tsx');
test('workspace routes preserve mode query and external/classic destinations',()=>{
 assert.equal(workspaceHref('/market'),'/niftydesk/opportunities');assert.equal(workspaceHref('/market/afternoon'),'/niftydesk/afternoon');assert.equal(workspaceHref('/market/swing'),'/niftydesk/swing');assert.equal(workspaceHref('/market/options'),'/niftydesk/options');assert.equal(workspaceHref('/outcomes?mode=OPTIONS'),'/niftydesk/journal?mode=OPTIONS');assert.equal(workspaceHref('https://www.nseindia.com/'),'https://www.nseindia.com/');assert.equal(workspaceHref('/signals'),'/signals');
 const render=active=>renderToStaticMarkup(React.createElement(NiftydeskContext.Provider,{value:active},React.createElement(WorkspaceLink,{href:'/market/options'},'Options')));
 assert.match(render(true),/href="\/niftydesk\/options"/);assert.match(render(false),/href="\/market\/options"/);
});
test('configuration endpoint reveals booleans only and never calls broker',async()=>{
 const keys=['ANGEL_API_KEY','ANGEL_CLIENT_CODE','ANGEL_PIN','ANGEL_TOTP_SECRET'],old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));const fetch=global.fetch;let calls=0;global.fetch=()=>{calls++;throw Error('unexpected broker request')};
 try{keys.forEach(k=>process.env[k]='sensitive-test-value');const {GET}=require('../app/api/niftydesk/status/route.ts');const r=GET(),body=await r.json();assert.equal(body.configured,true);assert.equal(JSON.stringify(body).includes('sensitive-test-value'),false);assert.equal(calls,0);assert.match(r.headers.get('cache-control'),/no-store/);delete process.env.ANGEL_PIN;assert.equal((await GET().json()).configured,false);}finally{global.fetch=fetch;keys.forEach(k=>old[k]===undefined?delete process.env[k]:process.env[k]=old[k]);}
});
test('Niftydesk and status endpoint remain protected by existing auth middleware',()=>{
 const {middleware}=require('../middleware.ts'),{NextRequest}=require('next/server'),old=process.env.APP_AUTH_TOKEN;process.env.APP_AUTH_TOKEN='test-private-cookie';
 try{for(const path of ['/niftydesk','/niftydesk/options','/niftydesk/journal','/api/niftydesk/status','/api/niftydesk/exchange-contracts']){
  const no=middleware(new NextRequest('https://app.test'+path));assert.equal(no.status,path.startsWith('/api/')?401:307);
  const yes=middleware(new NextRequest('https://app.test'+path,{headers:{cookie:'app_auth=test-private-cookie'}}));assert.equal(yes.status,200);
 }}finally{if(old===undefined)delete process.env.APP_AUTH_TOKEN;else process.env.APP_AUTH_TOKEN=old;}
});

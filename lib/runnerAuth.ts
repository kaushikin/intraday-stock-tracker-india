import {createRemoteJWKSet,jwtVerify,type JWTPayload} from 'jose';
const issuer='https://token.actions.githubusercontent.com';
const keys=createRemoteJWKSet(new URL(issuer+'/.well-known/jwks'));
const repo='kaushikin/intraday-stock-tracker-india';
export function allowedRunner(p:JWTPayload,probe:boolean){
 return p.repository_id==='1242674246'&&p.repository_owner_id==='95680521'&&p.repository===repo&&
 p.ref==='refs/heads/main'&&p.workflow_ref===repo+'/.github/workflows/niftydesk.yml@refs/heads/main'&&
 p.runner_environment==='github-hosted'&&(p.event_name==='schedule'||(probe&&p.event_name==='push'));
}
export async function runnerAuth(header:string|null,probe:boolean){
 if(!header?.startsWith('Bearer '))return false;
 try{
 const {payload}=await jwtVerify(header.slice(7),keys,{issuer,audience:'niftydesk-private-research-v1',algorithms:['RS256'],requiredClaims:['exp','iat'],maxTokenAge:'5m'});
 return allowedRunner(payload,probe);
 }catch{return false}
}

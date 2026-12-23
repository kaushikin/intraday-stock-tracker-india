import {ownership,flows,flowSource} from './marketLens';
import type { Evidence } from './researchLab';
const text=(s:string)=>s.replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
const day=86400000;
export const rbi='https://rbi.org.in/pressreleases_rss.xml';
const company=(s:string)=>'https://www.screener.in/company/'+encodeURIComponent(s)+'/consolidated/';
function dated(at:string,now:number,days:number){
 const age=now-Date.parse(at);
 return age>=0&&age<=days*day;
}
export function releases(xml:string,now=Date.now()):Evidence[]{
 const out:Evidence[]=[];
 for(const part of xml.split('<item>').slice(1)){
 const source=part.match(/<link>([^<]+)<\/link>/)?.[1]||'';
 const title=text((part.match(/<title>([\s\S]*?)<\/title>/)?.[1]||'').replace(/^<!\[CDATA\[|\]\]>$/g,''));
 const raw=part.match(/<pubDate>([^<]+)</)?.[1]?.trim()||'';
 const ms=Date.parse(/\d\d:\d\d:\d\d$/.test(raw)?raw+' +0530':raw);
 if(!Number.isFinite(ms)||!title||!/^https:\/\/(www\.)?rbi\.org\.in\//i.test(source))continue;
 const at=new Date(ms).toISOString();
 if(dated(at,now,7))out.push({kind:'Macro',at,source,note:title.slice(0,180),symbol:'*'});
 }
 return out.sort((a,b)=>b.at.localeCompare(a.at)).slice(0,3);
}
export function companyEvidence(symbol:string,html:string,now=Date.now()):Evidence[]{
 const out:Evidence[]=[];
 if(!Array.from(html.matchAll(/https:\/\/www\.nseindia\.com\/get-quotes\/equity\?symbol=([^"]+)"/g)).some(m=>decodeURIComponent(m[1].replace(/&amp;/g,'&'))===symbol))return [];
 const docs=html.split('id="documents"')[1]?.split('</section>')[0]||'';
 for(const m of Array.from(docs.matchAll(/<a\s+href="(https:\/\/www\.bseindia\.com\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi))){
 const at=m[2].match(/<time datetime="([^"]+)"/)?.[1];
 if(!at||!dated(at,now,30)||!/(Z|[+-]\d\d:\d\d)$/.test(at))continue;
 out.push({symbol,kind:'News',source:m[1],at,note:text(m[2]).slice(0,360)});
 if(out.length===5)break;
 }
 const stake=ownership(html,now);
 if(stake)out.push({symbol,kind:'Ownership',source:company(symbol),at:new Date(now).toISOString(),note:stake});
 const q=html.split('id="quarters"')[1]?.split('</table>')[0]||'';
 const dates=Array.from(q.matchAll(/<th\b[^>]*data-date-key="(\d{4}-\d\d-\d\d)"/g),m=>m[1]);
 const end=dates.at(-1);
 if(!end||!dated(end,now,185)||!q.includes('Figures in Rs. Crores')||dates.some((v,i)=>i&&v<=dates[i-1]))return out;
 const metrics:string[]=[];
 for(const tr of q.split('</tr>')){
 const cells=Array.from(tr.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g),m=>text(m[1]));
 const label=cells[0]?.replace(/\s*\+$/,'');
 if(!['Sales','Revenue','Net Profit'].includes(label)||cells.length!==dates.length+1)continue;
 const num=(v:string)=>/^-?[\d,]+(?:\.\d+)?$/.test(v)?Number(v.replace(/,/g,'')):NaN;
 const latest=num(cells.at(-1)!),prev=num(cells[dates.indexOf(String(+end.slice(0,4)-1)+end.slice(4))+1]);
 if(Number.isFinite(latest))metrics.push(label+' ₹'+latest+' cr'+(prev>0?' ('+((latest/prev-1)*100).toFixed(1)+'% YoY)':''));
 }
 if(metrics.length)out.push({symbol,kind:'Fundamentals',at:new Date(now).toISOString(),source:company(symbol),note:'Consolidated quarter ended '+end+' · '+metrics.join(' · ')+' · observed at scan, release time unknown'});
 return out;
}
async function read(url:string,ttl:number){
 try{
 const res=await fetch(url,{next:{revalidate:ttl},signal:AbortSignal.timeout(5500),redirect:'error'});
 if(!res.ok||Number(res.headers.get('content-length'))>1500000)return '';
 const body=await res.text();return body.length<=1500000?body:'';
 }catch{return ''}
}
export async function macroResearch(){return releases(await read(rbi,900))}
export async function stockResearch(symbol:string){
 try{return companyEvidence(symbol,await read(company(symbol),3600))}catch{return []}
}

export async function institutional(){try{return flows(await read(flowSource,3600))}catch{return null}}

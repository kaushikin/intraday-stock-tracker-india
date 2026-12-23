import type { Evidence } from './researchLab';
import {istDateKey} from './marketHours';
const positive=/\b(order wins?|wins? (?:a |new )?(?:contract|order)|secures? (?:additional |new )?orders?|award of order|receipt of order|upgrad(?:ed?|es)|profit (?:rises|jumps|grows|surges)|beats? estimates|raises? guidance|approval received|debt reduction|record profit|buyback)\b/g;
const negative=/\b(defaults?|penalt(?:y|ies)|fraud|downgrad(?:ed?|es)|resignations?|profit (?:falls|drops|declines|slumps)|cuts? guidance|misses? estimates|order cancellation|loss widens|investigation|insolvency|recall|rejected|fine imposed)\b/g;
export function tone(items:Evidence[],now:number){
 const seen=new Set<string>(),details:{label:string,why:string,at:string,source:string}[]=[];
 let up=0,down=0;
 for(const item of items){
 const age=(now-Date.parse(item.at))/86400000;
 if(item.kind!=='News'||!(age>=0&&age<=30)||!/^https:\/\//.test(item.source))continue;
 const s=item.note.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 if(!s||seen.has(s)||seen.has(item.source))continue;
 seen.add(s);seen.add(item.source);
 const uncertain=/\b(denies|denial|rumou?rs?|may|could|not|no|clarification|alleged|withdrawn|proposed)\b/.test(s);
 const p=s.match(positive)||[],n=s.match(negative)||[];
 const weight=Math.pow(0.5,age/7);
 if(!uncertain){if(p.length)up+=weight;if(n.length)down+=weight}
 details.push({label:uncertain?'Uncertain':p.length&&n.length?'Mixed':p.length?'Positive':n.length?'Negative':'Unclassified',why:uncertain?'Unconfirmed or negated':Array.from(new Set([...p,...n])).join(', ')||'No directional event',at:item.at,source:item.source});
 }
 return {label:!details.length?'Unavailable':up&&down?'Mixed':up?'Positive':down?'Negative':'Inconclusive',balance:Math.round(100*(up-down)/Math.max(1,up+down)),details};
}
export const flowSource='https://www.moneycontrol.com/stocks/marketstats/fii_dii_activity/index.php';
export function flows(html:string,now=new Date()){
 const raw=html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
 if(!raw)return null;
 const rows=JSON.parse(raw)?.props?.pageProps?.FiiDiiChartData?.fiiDiiChartData;
 if(!Array.isArray(rows)||!rows.length)return null;
 const amount=(v:unknown)=>typeof v==='string'&&/^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(v)?Number(v.replace(/,/g,'')):NaN;
 const days=rows.slice(0,5).map(r=>({date:r.date,fii:amount(r.fiiCM),dii:amount(r.diiCM)}));
 if(days.some((r,i)=>!/^\d{4}-\d\d-\d\d$/.test(r.date)||!(Date.parse(r.date+'T15:30:00+05:30')<=+now)||!Number.isFinite(r.fii)||!Number.isFinite(r.dii)||(i>0&&r.date>=days[i-1].date)))return null;
 if(Date.parse(istDateKey(now))-Date.parse(days[0].date)>7*86400000)return null;
 return {days,asOf:days[0].date,source:flowSource};
}
export function ownership(html:string,now:number){
 const table=html.split('<div id="quarterly-shp"')[1]?.split('</table>')[0]||'';
 const dates=Array.from(table.matchAll(/data-date-key="(\d{4}-\d\d-\d\d)"/g),m=>m[1]);
 const end=dates.at(-1),prev=dates.at(-2);
 if(!end||!prev||!(Date.parse(end)<=now&&now-Date.parse(end)<185*86400000&&Date.parse(end)-Date.parse(prev)>85*86400000&&Date.parse(end)-Date.parse(prev)<96*86400000))return '';
 const parts:string[]=[];
 for(const tr of table.split('</tr>')){
 const cells=Array.from(tr.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g),m=>m[1].replace(/<[^>]+>|&nbsp;|\+/g,'').trim());
 if(!['FIIs','DIIs'].includes(cells[0])||cells.length!==dates.length+1)continue;
 const [a,b]=cells.slice(-2).map(x=>/^\d+(\.\d+)?%$/.test(x)?parseFloat(x):NaN);
 if(a<=100&&b<=100)parts.push(cells[0]+' '+b+'% ('+(b-a).toFixed(2)+' pp)');
 }
 return parts.length?'Ownership '+prev+' → '+end+' · '+parts.join(' · '):'';
}

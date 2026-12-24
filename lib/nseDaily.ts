import {alertRedis} from './goldPetalAlertStore'
import {personalStoreKey,personalStore} from './personalStockStore'
import {getNifty50Universe} from './nifty50'
import {adjacentSession} from './tradingCalendar'

export type Row=[string,number,number,number,number,number]
export function parseDay(csv:string,day:string,index:boolean,allowed:Set<string>){
 const [y,m,d]=day.split('-')
 const date=index?[d,m,y].join('-'):[d,'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[+m-1],y].join('-')
 const [header,...lines]=csv.trim().split(/\r?\n/).map(l=>l.split(',').map(x=>x.trim().replace(/^"|"$/g,'')))
 const names=index?['Index Name','Index Date','Open Index Value','High Index Value','Low Index Value','Closing Index Value','Volume']:['SYMBOL','DATE1','OPEN_PRICE','HIGH_PRICE','LOW_PRICE','CLOSE_PRICE','TTL_TRD_QNTY','SERIES']
 const cols=names.map(n=>header.indexOf(n))
 if(cols.includes(-1))throw Error('Unknown NSE format')
 const result:Record<string,Row>=Object.create(null)
 for(const line of lines){
 const [name,dateField,...v]=cols.map(i=>line[i])
 if(index?name!=='Nifty 50':v[5]!=='EQ'||!allowed.has(name))continue
 const symbol=index?'NIFTY':name
 if(result[symbol]||dateField!==date||line.length!==header.length||!v.slice(0,5).every(s=>/^\d+(\.\d+)?$/.test(s)))throw Error('Invalid NSE row')
 const [o,h,l,c,q]=v.map(Number)
 if(!(l>0&&l<=Math.min(o,c)&&h>=Math.max(o,c)&&Number.isFinite(h)&&Number.isSafeInteger(q)&&q>=0))throw Error('Invalid NSE values')
 result[symbol]=[day+'T09:15:00+05:30',o,h,l,c,q]
 }
 if(!Object.keys(result).length)throw Error('Empty NSE file')
 return result
}
async function load(day:string,index:boolean,key:string){
 if(!await alertRedis(['SET',key+':lock','1','NX','EX',90]))return
 const stamp=day.split('-').reverse().join('')
 const path=index?'content/indices/ind_close_all_':'products/content/sec_bhavdata_full_'
 const res=await fetch('https://nsearchives.nseindia.com/'+path+stamp+'.csv',{redirect:'error',signal:AbortSignal.timeout(5000),cache:'no-store'})
 if(!res.ok)throw Error('NSE unavailable')
 const allowed=index?new Set<string>():new Set([...(await getNifty50Universe()).members.map(m=>m.symbol),...(await personalStore.read()).items.map(i=>i.symbol)])
 const data=parseDay(await res.text(),day,index,allowed)
 await alertRedis(['SET',key,JSON.stringify(data),'EX',180*86400])
 return data
}
export async function dailyRows(symbol:string,first:string,last:string,token:string){
 const root=personalStoreKey()+':daily2:',index=symbol==='NIFTY'
 const days=[last]
 while(days[0]>first&&days.length<100)days.unshift(adjacentSession(days[0],-1))
 const keys=days.map(d=>root+(index?'index':'eq')+d)
 const cache=root+symbol+':'+token
 const values=await alertRedis(['MGET',cache,...keys])
 const prior:Row[]=JSON.parse(values.shift()||'[]')
 const map=new Map(prior.map(r=>[r[0].slice(0,10),r]))
 const rows=values.map((s:string|null,i:number)=>s?JSON.parse(s)[symbol] as Row:undefined)
 // Bounded cold start. Share each archive file across all stocks.
 for(const i of days.map((_,i)=>i).reverse().filter(i=>!values[i]&&!map.has(days[i])).slice(0,2)){
 const file=await load(days[i],index,keys[i]).catch(()=>undefined)
 if(!file)break
 rows[i]=file[symbol]
 }
 return {cache,days,rows:days.map((d,i):Row|undefined=>rows[i]??map.get(d))}
}

// Server-only authoritative comparison. No broker credentials or order APIs.
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import type { IndexOption } from "./indexOptions";
import { contractMatchKey, type NseContractEvidence } from "./nseContractEvidence";
import { istDateKey } from "./marketHours";
import { adjacentSession } from "./tradingCalendar";
type Entry = Pick<IndexOption,"underlying"|"token"|"expiry"|"strike"|"kind"|"lotSize"|"tick"|"freezeUnits">;
export type NseFile = { source: string; reportDate: string; fetchedAt: string; contentHash: string; entries: Map<string,Entry> };
function csvRow(line: string) {
  const cells: string[]=[];let value="",quoted=false;
  for(let i=0;i<line.length;i++) {
    const ch=line[i];
    if(ch==='"') { if(quoted && line[i+1]==='"') { value+='"';i++; } else quoted=!quoted; }
    else if(ch==="," && !quoted){cells.push(value.trim());value="";} else value+=ch;
  }
  if(quoted)throw Error("NSE contract CSV has an unterminated field.");
  cells.push(value.trim());return cells;
}
export function parseNseContracts(text: string) {
  const lines=text.replace(/^\uFEFF/,"").trim().split(/\r?\n/), names=csvRow(lines.shift()||"");
  const required=["FinInstrmId","FinInstrmNm","TckrSymb","XpryDt","StrkPric","OptnTp","PrtdToTrad","AdmssnTp","MktTpAndId","MinLot","NewBrdLotQty","BidIntrvl","MaxTradQty","DelFlg","TradgStsNrmlMkt","ElgbltyNrmlMkt"];
  if(required.some(n=>names.filter(x=>x===n).length!==1))throw Error("NSE contract CSV schema changed or is incomplete.");
  const positions=Object.fromEntries(required.map(n=>[n,names.indexOf(n)]));
  const entries=new Map<string,Entry>();
  for(const line of lines) {
    if(!line.trim())continue;
    const cells=csvRow(line),v=(n:string)=>cells[positions[n]];
    if(v("FinInstrmNm")!=="OPTIDX" || !["NIFTY","BANKNIFTY"].includes(v("TckrSymb")))continue;
    // FAOP73928 PART-D Annexure 13 B17:D17 maps this misleading ISO tag
    // to Reserved Identifier, not admission: Annexure 1 C34:C35 defines
    // 0 = unreserved, 1 = reserved. Admission is the separate AdmssnTp.
    if(v("PrtdToTrad")!=="0"||!["0","1"].includes(v("AdmssnTp"))||v("MktTpAndId")!=="1"||v("DelFlg")!=="N"||v("TradgStsNrmlMkt")!=="2"||v("ElgbltyNrmlMkt")!=="1")continue;
    const epoch=Number(v("XpryDt")),expiry=new Date(Date.UTC(1980,0,1)+epoch*1000);
    const c:Entry={ underlying:v("TckrSymb") as Entry["underlying"],token:v("FinInstrmId"),
      expiry:Number.isSafeInteger(epoch)&&epoch>0&&Number.isFinite(+expiry)?expiry.toISOString().slice(0,10):"",
      strike:Number(v("StrkPric"))/100,kind:v("OptnTp") as Entry["kind"],
      lotSize:Number(v("NewBrdLotQty")),tick:Number(v("BidIntrvl"))/100,freezeUnits:Number(v("MaxTradQty")) };
    if(!/^\d+$/.test(c.token)||!c.expiry||!["CE","PE"].includes(c.kind)||
       !Number.isFinite(c.strike)||c.strike<=0||!Number.isFinite(c.tick)||c.tick<=0||c.tick>1||
       !Number.isSafeInteger(c.lotSize)||c.lotSize<1||Number(v("MinLot"))!==c.lotSize||
       !Number.isSafeInteger(c.freezeUnits)||c.freezeUnits<=c.lotSize)
      throw Error("NSE index-option metadata is invalid.");
    if(entries.has(c.token))throw Error("NSE contract file contains duplicate option tokens.");
    entries.set(c.token,c);
  }
  if(!["NIFTY","BANKNIFTY"].every(index=>[...entries.values()].some(e=>e.underlying===index)))throw Error("NSE index-option file is incomplete.");
  return entries;
}
export async function downloadNseContractFile(now=new Date(),fetcher=fetch):Promise<NseFile> {
  const today=istDateKey(now),days=[today,adjacentSession(today,-1)];
  for(const reportDate of days) {
    const [y,m,d]=reportDate.split("-"),source=`https://nsearchives.nseindia.in/content/fo/NSE_FO_contract_${d}${m}${y}.csv.gz`;
    const r=await fetcher(source,{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000)});
    if(r.status===404)continue;
    if(!r.ok)throw Error(`NSE contract download returned HTTP ${r.status}.`);
    if(Number(r.headers.get("content-length"))>8_000_000)throw Error("NSE contract response exceeds size limit.");
    const compressed=Buffer.from(await r.arrayBuffer());
    if(compressed.length>8_000_000)throw Error("NSE contract response exceeds size limit.");
    const text=gunzipSync(compressed,{maxOutputLength:40_000_000}).toString("utf8");
    if(istDateKey()!==today)throw Error("NSE download crossed an IST day. Recheck.");
    return {source,reportDate,fetchedAt:new Date().toISOString(),contentHash:createHash("sha256").update(compressed).digest("hex"),entries:parseNseContracts(text)};
  }
  throw Error("NSE has no current or preceding-session contract file available.");
}
let cache:{day:string;until:number;file?:NseFile;error?:string}|undefined;
let pending:Promise<NseFile>|undefined;
export async function getNseContractFile():Promise<NseFile> {
  const day=istDateKey();
  if(cache?.day===day&&cache.until>Date.now()) {if(cache.file)return cache.file;throw Error(cache.error);}
  if(pending)return pending;
  pending=downloadNseContractFile().then(file=>{cache={day,until:Date.now()+300_000,file};return file;},()=>{
    const error="Official NSE contract verification unavailable. New option plans remain blocked.";
    cache={day,until:Date.now()+60_000,error};throw Error(error);
  });
  try{return await pending;}finally{pending=undefined;}
}
export function compareNseContract(c:IndexOption,file:NseFile):IndexOption {
  if(!c.master)return c;
  const match=file.entries.get(c.token),matched=!!match&&contractMatchKey(match)===contractMatchKey(c);
  const evidence:NseContractEvidence={source:file.source,reportDate:file.reportDate,fetchedAt:file.fetchedAt,contentHash:file.contentHash,matchKey:matched?contractMatchKey(c):""};
  return {...c,master:{...c.master,exchangeVerified:matched,exchange:evidence,verification:matched
    ?`Exact token, underlying, expiry, strike, CE/PE, lot, tick and freeze match NSE's ${file.reportDate} contract file. Unreserved, admitted, active regular-market flags checked. Latest published EOD file; not an execution guarantee.`
    :"Angel contract does not match an active contract in the latest NSE file. New plans are blocked."}};
}
export async function verifyNseContracts(contracts:IndexOption[]) {
  try {const file=await getNseContractFile();return contracts.map(c=>compareNseContract(c,file));}
  catch {return contracts.map(c=>({...c,master:c.master?{...c.master,exchangeVerified:false,exchange:undefined,verification:"Independent NSE file unavailable. New option plans are blocked until verification succeeds."}:undefined}));}
}

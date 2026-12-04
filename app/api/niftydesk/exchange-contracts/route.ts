// Authenticated metadata-only verification. Does not request broker prices or orders.
import { NextRequest, NextResponse } from "next/server";
import { getNseContractFile, compareNseContract } from "@/lib/nseContractFile";
import { getIndexOptions } from "@/lib/indexOptionFeed";
import { nseContractProblem, contractMatchKey } from "@/lib/nseContractEvidence";
export const dynamic = "force-dynamic";
export const maxDuration = 30;
export async function GET(req: NextRequest) {
  const headers={"Cache-Control":"private, no-store"};
  // Temporary authenticated download of the fixed public NSE format specification.
  if(req.nextUrl.searchParams.get("spec")==="1"){
    try{
      const response=await fetch("https://nsearchives.nseindia.in/content/circulars/FAOP73928.zip",{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12000)});
      if(!response.ok)throw Error();
      const bytes=await response.arrayBuffer();if(bytes.byteLength>4_000_000)throw Error();
      return new NextResponse(bytes,{headers:{...headers,"Content-Type":"application/zip"}});
    }catch{return NextResponse.json({error:"Public NSE format specification unavailable."},{status:503,headers});}
  }
  const symbol=req.nextUrl.searchParams.get("symbol");
  if(symbol && !/^(NIFTY|BANKNIFTY)\d{2}[A-Z]{3}\d{2}\d+(CE|PE)$/.test(symbol))
    return NextResponse.json({verified:false,error:"Choose an exact listed index-option symbol."},{status:400,headers});
  try {
    const [file,contracts]=await Promise.all([getNseContractFile(),getIndexOptions()]);
    const contract=symbol?contracts.find(c=>c.symbol===symbol):undefined;
    if(symbol&&!contract)return NextResponse.json({verified:false,error:"Contract not present in today's Angel master."},{status:404,headers});
    const checked=contract?compareNseContract(contract,file):undefined;
    const problem=checked?nseContractProblem(checked,new Date()):undefined;
    const counts=["NIFTY","BANKNIFTY"].map(underlying=>{
      const rows=contracts.filter(c=>c.underlying===underlying);
      const matched=rows.filter(c=>{const e=file.entries.get(c.token);return e&&contractMatchKey(e)===contractMatchKey(c)}).length;
      return {underlying,providerContracts:rows.length,matched,unmatched:rows.length-matched};
    });
    return NextResponse.json({fileAvailable:true,source:file.source,reportDate:file.reportDate,fetchedAt:file.fetchedAt,sha256:file.contentHash,activeIndexOptions:file.entries.size,counts,
      ...(checked?{verified:!problem,problem:problem||null,contract:checked,
        comparison:{byToken:file.entries.get(checked.token)||null,
          rawToken:file.rawIndexRows?.find(e=>e.FinInstrmId===checked.token)||null,
          rawStrike:file.rawIndexRows?.filter(e=>e.TckrSymb===checked.underlying&&Number(e.StrkPric)/100===checked.strike&&e.OptnTp===checked.kind).slice(0,5)||[],
          byIdentity:[...file.entries.values()].filter(e=>e.underlying===checked.underlying&&e.expiry===checked.expiry&&e.strike===checked.strike&&e.kind===checked.kind).slice(0,2),
          sameStrike:[...file.entries.values()].filter(e=>e.underlying===checked.underlying&&e.strike===checked.strike&&e.kind===checked.kind).slice(0,8),
          expiries:[...new Set([...file.entries.values()].filter(e=>e.underlying===checked.underlying).map(e=>e.expiry))].sort(),
          sample:[...file.entries.values()].filter(e=>e.underlying===checked.underlying).slice(0,2)}}
        :{verification:"Choose a contract to verify its exact fields; file availability alone is not contract verification."})},{headers});
  } catch {
    return NextResponse.json({fileAvailable:false,verified:false,error:"Current NSE comparison unavailable. New option plans remain blocked; saved journals are unchanged."},{status:503,headers});
  }
}

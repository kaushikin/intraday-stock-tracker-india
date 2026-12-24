'use client';
import VerificationPhone from './VerificationPhone';
import {useEffect,useState} from 'react';
type Report={issues?:string[],phase:string,updated:string,unchanged:boolean,reconnectMs?:number,streamError?:string,
 prices:{symbol:string,round:number,stream:number,angel:number,streamIST:string,quoteIST:string,diff:number,result:string}[],
 scans:{message?:string,mode:string,checked:number,total:number,complete:boolean,state:string,warnings:number,retries:number,seconds?:number,fresh:number|null,nifty:number,personal:number}[]};
export default function VerificationPanel(){
 const [result,set]=useState<Report|null>(null),[message,note]=useState('Loading…');
 async function load(){
 try{const r=await fetch('/api/niftydesk/verification',{cache:'no-store'});if(!r.ok)throw Error();const d=await r.json();set(d.report);note(d.delivery||(d.registered?'Phone registered for this report.':'No result yet. Cloud start times can vary.'))}catch{note('Unable to refresh. Check your sign-in.')}
 }
 useEffect(()=>{void load()},[]);
 return <section id="verification" className="scanner-card space-y-2"><h2 className="font-semibold">24 Dec 2026 · 10 AM IST verification</h2>
 {!result?.issues && message && Date.now()<Date.parse("2026-12-24T15:30:00+05:30") && <VerificationPhone/>}
 {result?<><p>{result.phase} · updated {new Date(result.updated).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST</p>
 {result.issues?.map(issue=><p key={issue}>{issue}</p>)}
 {result.prices.map(p=><p key={p.round+p.symbol}>{p.symbol} {p.round===1?'before':'after'} · stream ₹{p.stream} ({p.streamIST}) · Angel ₹{p.angel} ({p.quoteIST}) · Δ ₹{p.diff} · {p.result}</p>)}
 <p>{result.reconnectMs?'Newer ticks on all three after '+(result.reconnectMs/1000).toFixed(1)+'s':'Reconnection unconfirmed'} {result.streamError}</p>
 {result.scans.map(s=><p key={s.mode}>{s.mode} · {s.complete?'complete':'unconfirmed · '+s.state} · {s.checked}/{s.total} unique {s.state==='paused'?s.message:''} · {s.nifty} Nifty · {s.personal} personal · {s.warnings} warnings · {s.retries} retries {s.seconds?'· '+s.seconds+'s':''} {s.fresh!==null?'· '+s.fresh+' fresh when sampled':''}</p>)}
 <p>Personal list {result.unchanged?'unchanged':'changed during check'} · historical checks only</p></>:<p>{message}</p>}
 {result&&message!=='No result yet. Cloud start times can vary.'&&<p>{message}</p>}
 <button onClick={()=>void load()} className="underline">Refresh verification</button></section>
}

'use client';
import Link from 'next/link';
import {usePaperRisk} from '@/hooks/usePaperRisk';
import {paperMoney} from './PaperRiskDashboard';
import {winSummary} from '@/lib/deskSignals';

export default function DeskHome(){
 const {positions,account,error}=usePaperRisk();
 const stats=winSummary(positions);
 return <div className="nd-start">
   <section className="nd-welcome">
    <p>ANGEL ONE · NSE</p>
    <h1>Check the market</h1>
    <p>Validate quotes and candles before reviewing signals. A market session alone cannot confirm live prices.</p>
    <Link href="/niftydesk/health">Check live feed →</Link>
   </section>
   <nav className="nd-jumps" aria-label="Quick actions">
    {[
     ['Opportunities','Intraday, Swing and CE / PE','opportunities'],
     ['My Stocks','Check holdings and watchlist','personal'],
     ['Server scans','Scan in the background · Phone alerts','research'],
     ['Daily research','Read the latest reports','brief'],
    ].map(([label,detail,key])=><Link key={key} href={'/niftydesk/'+key}><strong>{label} ↗</strong><span>{detail}</span></Link>)}
   </nav>
   <section className="nd-summary">
    <h2>Paper performance</h2>
    {error?<p>Journal unavailable. Check saved records before recording a trade.</p>:!account?<p>Reading this browser’s journals…</p>:<>
    <dl><div><dt>Today’s net P&amp;L</dt><dd>{paperMoney(account.daily)}</dd></div>
    <div><dt>Win rate</dt><dd>{stats.rate}</dd></div></dl>
    <p>{stats.wins} wins / {stats.closed} closed after charges · {account.open} open</p>
    <p>All paper journals on this device. Flat trades count as closed. Historical results cannot predict the next trade.</p></>}
    <Link href="/niftydesk/paper">Check balance and risk →</Link>
   </section>
   <Link href="/niftydesk/guide">Daily guide</Link>
 </div>
}

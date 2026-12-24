"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Home, ScanLine, ListChecks, Wallet, BookOpen } from "lucide-react";
import MarketStatus from "./MarketStatus";
import ConnectionNotice from "./ConnectionNotice";
import { NiftydeskContext } from "./WorkspaceLink";

const navigation = [
  ["Home", "", Home],
  ["Opportunities", "/opportunities", ScanLine],
  ["My Stocks", "/personal", ListChecks],
  ["Paper Trades", "/paper", Wallet],
  ["Journal", "/journal", BookOpen],
] as const;
const tools = [["Data health","health"],["Server scans","research"],["Daily research","brief"],["Guide","guide"]] as const;

export default function NiftydeskShell({children}: {children: ReactNode}) {
  const path = usePathname().slice('/niftydesk'.length);
  const active = ['/swing','/afternoon','/options','/research','/brief'].includes(path)
    ? '/opportunities' : ['/health','/guide'].includes(path) ? '' : path;
  return <NiftydeskContext.Provider value={true}><div className="niftydesk-live">
    <a className="desk-skip-link" href="#nifty-content">Skip to workspace</a>
    <aside className="nd-rail">
      <Link href="/niftydesk" className="nd-brand"><span>n.</span>niftydesk</Link>
      <nav aria-label="Niftydesk workspace">{navigation.map(([title,suffix,Icon])=>
        <Link key={title} href={'/niftydesk'+suffix} aria-current={suffix===active?'page':undefined}><Icon size={19}/>{title}</Link>)}</nav>
      <div className="nd-rail-bottom"><Link href="/market">Classic workspace ↗</Link></div>
    </aside>
    <div className="nd-main">
      <header className="nd-header"><strong>{tools.find(([,k])=>path==='/'+k)?.[0]||navigation.find(([,p])=>p===active)?.[0]} · Paper only</strong>
        <div className="nd-session"><MarketStatus/><ConnectionNotice/></div></header>
      <main id="nifty-content" className="nd-content">
        {active==='/opportunities'&&<nav className="nd-tools" aria-label="Research tools">
          {['/research','/brief'].includes(path)&&<Link href="/niftydesk/opportunities">Open scanner</Link>}
          {tools.slice(1,3).map(([label,k])=><Link key={k} href={'/niftydesk/'+k}>{label}</Link>)}
        </nav>}
        <div className="nd-engine">{children}</div>
        <footer className="nd-footer">Angel One · Paper only · Journals stay in this browser. <Link href="/niftydesk/guide">Guide</Link></footer>
      </main>
    </div>
  </div></NiftydeskContext.Provider>;
}

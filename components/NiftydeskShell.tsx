"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { LayoutDashboard, ArrowLeftRight, BookOpen, Activity, ListChecks, ArrowUpRight } from "lucide-react";
import MarketStatus from "./MarketStatus";
import AppVersion from "./AppVersion";
import ConnectionNotice from "./ConnectionNotice";
import PaperRiskDashboard from "./PaperRiskDashboard";
import { NiftydeskContext } from "./WorkspaceLink";
const navigation = [
  ["Market radar", "/niftydesk", LayoutDashboard],
  ["Daily research", "/niftydesk/brief", BookOpen],
  ["Server scans", "/niftydesk/research", Activity],
  ["My stocks", "/niftydesk/personal", ListChecks],
  ["CE / PE desk", "/niftydesk/options", ArrowLeftRight],
  ["Paper journal", "/niftydesk/journal", BookOpen],
  ["Data health", "/niftydesk/health", Activity],
  ["Daily playbook", "/niftydesk/guide", ListChecks],
] as const;
export default function NiftydeskShell({children}: {children: ReactNode}) {
  const path = usePathname();
  const active = path === "/niftydesk/swing" || path === "/niftydesk/afternoon" ? "/niftydesk" : path;
  return <NiftydeskContext.Provider value={true}><div className="niftydesk-live">
    <a className="desk-skip-link" href="#nifty-content">Skip to workspace</a>
    <aside className="nd-rail"><Link href="/niftydesk" className="nd-brand"><span>n.</span>niftydesk</Link>
      <p className="nd-caption">PERSONAL WORKSPACE</p><nav aria-label="Niftydesk workspace">{navigation.map(([title,href,Icon])=><Link key={href} href={href} aria-current={href===active?'page':undefined}><Icon size={18}/>{title}</Link>)}</nav>
      <div className="nd-rail-bottom"><strong>Angel One · on request</strong><p>Private paper trading.<br/>No broker orders.</p><Link href="/market">Classic workspace <ArrowUpRight size={14}/></Link></div>
    </aside><div className="nd-main"><header className="nd-header"><div><span>Workspace / </span><strong>{navigation.find(([,href])=>href===active)?.[0] || 'Market radar'}</strong><AppVersion/></div><div className="nd-session"><MarketStatus/><ConnectionNotice/></div></header>
      <main id="nifty-content" className="nd-content"><div className="nd-intro"><p>OBSERVE FIRST. TRADE ON PAPER.</p><h1>{active==='/niftydesk/options'?'Every contract. Every detail.':active==='/niftydesk/journal'?'A record, not a prediction.':active==='/niftydesk/health'?'Know your data.':active==='/niftydesk/guide'?'A calmer daily routine.':'Your market, in focus.'}</h1><div>Real provider data on request. Review freshness, costs and the exact contract before saving.</div></div>
      <div className="nd-notice">Paper workspace · No automatic fills. Saved plans and observed outcomes remain separate. Provider metadata is not independent exchange verification.</div>
      <PaperRiskDashboard/>{active!=="/niftydesk/research"&&<Link className="block p-3 text-teal-200 underline" href="/niftydesk/research">Run a server scan · return later for results</Link>}<div className="nd-engine">{children}</div><footer className="nd-footer">Niftydesk · Uses your existing private app’s server connection and paper journals. The standalone demo journal is separate.</footer></main></div>
  </div></NiftydeskContext.Provider>;
}

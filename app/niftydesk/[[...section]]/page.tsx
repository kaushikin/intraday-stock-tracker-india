import {AlertList} from '@/components/Astra';
import DeskHome from '@/components/DeskHome';
import PaperRiskDashboard from '@/components/PaperRiskDashboard';
import BriefDesk from '@/components/BriefDesk';
import ResearchDesk from '@/components/ResearchDesk';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import IntradayWorkspace from '@/components/IntradayWorkspace';
import IndexOptionsWorkspace from '@/components/IndexOptionsWorkspace';
import OutcomeJournal from '@/components/OutcomeJournal';
import SwingPage from '@/app/market/swing/page';
import NiftydeskHealth from '@/components/NiftydeskHealth';
import PersonalStocks from '@/components/PersonalStocks';
export const metadata: Metadata={title:'Niftydesk · Private paper workspace',description:'Your private Angel One market review and paper outcome workspace.'};
export default function NiftydeskPage({params}:{params:{section?:string[]}}){
 const path=params.section?.join('/')||'';
 switch(path){
  case '':return <DeskHome/>;
  case 'paper':return <><AlertList/><PaperRiskDashboard/><OutcomeJournal key="paper" view="paper"/></>;
  case 'opportunities':return <IntradayWorkspace key="nifty-morning"/>;
  case 'afternoon':return <IntradayWorkspace key="nifty-afternoon" mode="AFTERNOON"/>;
  case 'swing':return <SwingPage/>;
  case 'options':return <IndexOptionsWorkspace/>;
  case 'journal':return <OutcomeJournal key="history" view="history"/>;
  case 'health':return <NiftydeskHealth/>;
  case 'brief':return <BriefDesk/>;
  case 'research':return <ResearchDesk/>;
  case 'personal':return <PersonalStocks/>;
  case 'guide':return <section className="scanner-card"><h2 className="text-xl font-semibold">Your daily playbook</h2><ol className="nd-playbook">{[
   ['Check your account and live feed','Start with Home. Review balance and limits under Paper Trades. Trade risk is at most ₹100, daily loss ₹200, monthly loss ₹1,000 and combined open risk ₹100. Open Data health → Validate live feed now. Inspect actual exchange ages, candle continuity and identity. A closed market or stale feed means WAIT.'],
   ['Choose your mode','Morning: 09:45–11:15 IST. Afternoon paper: 13:00–14:45. CE/PE: 09:45–14:45. Swing uses completed daily candles. These are research windows, not profit guarantees.'],
   ['Review a shortlist','Scan Nifty 50 or check CE/PE. Select a few candidates and read why they are Buy, Short or Wait.'],
   ['Size within the account','Choose your stop and target, verify fee inputs and execution reserve, then Use risk-sized quantity. It fits whole shares within available cash and after-cost risk, without leverage. CE/PE stays paper only and sizes whole lots. If one lot cannot fit, WAIT; do not alter the stop merely to pass. Check exact expiry, strike, type, lot, tick and NSE evidence.'],
   ['Recheck and save explicitly','Refresh plan data or this contract. Resolve WAIT reasons before Save paper plan. A saved plan is not an entry.'],
   ['Record observations','In the journal, saving an entry checks current feed quality and available risk again. An old saved plan is not a fresh signal. Record your observed full exit and total charges; the app does not invent fills. Loss limits block new entries, while exits and corrections remain available.'],
   ['Review and back up','Review strategy win rate, average winner/loser, net expectancy and closed-result drawdown. Aim to observe 30–50 paper trades without a daily profit quota. Export a backup. Journals remain local to this browser and do not sync automatically between phone and desktop. Hidden-app scans do not manage or close positions.'],
  ].map(([title,text])=><li key={title}><strong>{title}</strong><p>{text}</p></li>)}</ol></section>;
  default:notFound();
 }
}

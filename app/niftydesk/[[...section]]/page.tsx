import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import IntradayWorkspace from '@/components/IntradayWorkspace';
import IndexOptionsWorkspace from '@/components/IndexOptionsWorkspace';
import OutcomeJournal from '@/components/OutcomeJournal';
import SwingPage from '@/app/market/swing/page';
import NiftydeskHealth from '@/components/NiftydeskHealth';
export const metadata: Metadata={title:'Niftydesk · Private paper workspace',description:'Your private Angel One market review and paper outcome workspace.'};
export default function NiftydeskPage({params}:{params:{section?:string[]}}){
 const path=params.section?.join('/')||'';
 switch(path){
  case '':return <IntradayWorkspace key="nifty-morning"/>;
  case 'afternoon':return <IntradayWorkspace key="nifty-afternoon" mode="AFTERNOON"/>;
  case 'swing':return <SwingPage/>;
  case 'options':return <IndexOptionsWorkspace/>;
  case 'journal':return <OutcomeJournal/>;
  case 'health':return <NiftydeskHealth/>;
  case 'guide':return <section className="scanner-card"><h2 className="text-xl font-semibold">Your daily playbook</h2><ol className="nd-playbook">{[
   ['Check the data','Read market state and data status. Recheck stale or missing data. If paused, wait for the cooldown before rechecking. Unknown calendar dates block entries.'],
   ['Choose your mode','Morning: 09:45–11:15 IST. Afternoon paper: 13:00–14:45. CE/PE: 09:45–14:45. Swing uses completed daily candles. These are research windows, not profit guarantees.'],
   ['Review a shortlist','Scan Nifty 50 or check CE/PE. Select a few candidates and read why they are Buy, Short or Wait.'],
   ['Plan the full cost','Choose quantity and review entry, stop, target and after-cost loss. For options, check exact expiry, strike, CE/PE, whole lots, spread and the NSE comparison in Master source & version. Direction alone cannot guarantee premium profit.'],
   ['Recheck and save explicitly','Refresh plan data or this contract. Resolve WAIT reasons before Save paper plan. A saved plan is not an entry.'],
   ['Record observations','In the journal, record observed entry and full exit with total charges. Corrections preserve history. Do not invent fills from candle touches. Partial exits are not modelled.'],
   ['Review and back up','Review outcomes by mode, including losses and skipped plans. Export a backup. Hidden-app scans do not manage or close paper positions.'],
  ].map(([title,text])=><li key={title}><strong>{title}</strong><p>{text}</p></li>)}</ol></section>;
  default:notFound();
 }
}

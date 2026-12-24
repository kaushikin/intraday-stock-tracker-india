import type {RiskPosition} from './paperRisk';
export function winSummary(rows:RiskPosition[],now=Date.now()){
 const closed=rows.filter(r=>r.exitedAt && Date.parse(r.exitedAt)<=now && Number.isFinite(r.net));
 const wins=closed.filter(r=>Math.round(r.net!*100)>0).length;
 return {wins,closed:closed.length,rate:closed.length?(100*wins/closed.length).toFixed(1)+'%':'—'};
}
export function marketLabel(side:'BUY'|'SELL'|'WAIT'|'DATA',stale=false,failedSetup=false){
 if(stale||side==='DATA')return 'WAIT';
 if(side==='BUY'||side==='SELL')return 'REVIEW · '+side;
 return failedSetup?'AVOID':'WAIT';
}

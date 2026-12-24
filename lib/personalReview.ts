import type { PersonalStock } from './personalStocks';
import type { ScannerData } from './scannerFeed';
import type { IntradayMode } from './intradaySession';
import { intradayPlanDetails } from './planAssessment';
import { radarCandidate, radarWindow } from './stockRadar';
import { quoteProblem } from './marketDataQuality';
import { getIndianMarketStatus } from './marketHours';
export function personalReview(item: PersonalStock, data: ScannerData | null, now: Date, mode: IntradayMode, paused = false) {
  const quote = data?.quotes[item.symbol], errors = [...(data?.errors[item.symbol] || []), ...(data?.errors.NIFTY || []).map(e=>'NIFTY: '+e)];
  const details = intradayPlanDetails(item.symbol, data?.candles[item.symbol] || [], data?.candles.NIFTY || [], quote, now, errors, mode);
  const problem = paused ? 'Paused or recheck in progress. Refresh before reviewing.' : errors[0] || quoteProblem(quote, now) || details.evidence.dataProblem;
  const candidate = !problem && data ? radarCandidate(details.plan, details.evidence, quote, now) : null;
  const state = candidate ? candidate.side === 'BUY' ? 'BUY_REVIEW' : 'BEARISH_REVIEW' : 'WAIT';
  const reason = !data ? 'Not checked. Run a feed check.' : paused ? problem : getIndianMarketStatus(now) !== 'OPEN' ? 'Market closed. Prices and chart levels are references only.' : problem || candidate?.reason || details.evidence.reasons.join(' ') || 'No qualified setup. Wait for a fresh pattern.';
  const price = quote && Number.isFinite(quote.price) && quote.price > 0 ? quote.price : undefined;
  const grossPnl = price !== undefined && item.quantity && item.averagePrice ? (price-item.averagePrice)*item.quantity : undefined;
  return { state, avoid:!!data && !problem && radarWindow(mode,now) && !details.evidence.qualified, reason, problem, candidate, details, quote, price, grossPnl };
}

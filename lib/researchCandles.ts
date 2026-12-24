// Server-only history loader. Repairs use the same Angel transport/account budget.
// No interpolation, forward filling, other-provider substitution or silent truncation.
import type { CandleData } from "@/contexts/AppContext";
import { getAngelCandleData } from "./angel";
import { getISTMinutes, istDateKey, isTradingDayIST } from "./marketHours";
import { adjacentSession } from "./tradingCalendar";
import { BAR_MS, brokerCandles, candleProblem, candleContinuityProblem, candleRange, validateCandles, researchEndMinutes, type CandleAsset } from "./marketDataQuality";
import { exchangeTimestamp } from "./strictTime";

export class CandleHistoryError extends Error {
  constructor(message: string, public validBars: CandleData[] = []) { super(message); }
}
export function angelTime(d: Date) {
  return new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 16).replace("T", " ");
}
function nextBar(time: number, asset: CandleAsset) {
  const d = new Date(time);
  return getISTMinutes(d) === researchEndMinutes(istDateKey(d), asset) - 5
    ? Date.parse(adjacentSession(istDateKey(d), 1) + "T09:15:00+05:30")
    : time + BAR_MS;
}
// Return at most two bounded same-session ranges. Remaining holes stay blocked.
export function missingCandleRanges(bars: CandleData[], now: Date, asset: CandleAsset = "cash") {
  if (!bars.length) return [];
  const actual = new Set(bars.map(b => Date.parse(b.time)));
  let end = Date.parse(bars.at(-1)!.time);
  if (isTradingDayIST(now) && getISTMinutes(now) >= 560) {
    const endMinutes = researchEndMinutes(istDateKey(now), asset) - 5;
    const last = Date.parse(istDateKey(now) + `T${Math.floor(endMinutes / 60)}:${String(endMinutes % 60).padStart(2,"0")}:00+05:30`);
    end = Math.max(end, Math.min(last, Math.floor((+now - 30_000) / BAR_MS) * BAR_MS - BAR_MS));
  }
  const ranges: { fromdate: string; todate: string }[] = [];
  let prior = -1;
  for (let t = Date.parse(bars[0].time), n = 0; t <= end && n < 1200; t = nextBar(t, asset), n++) {
    if (actual.has(t)) { prior = -1; continue; }
    const at = angelTime(new Date(t));
    if (prior + BAR_MS === t && ranges.at(-1)!.fromdate.slice(0, 10) === at.slice(0, 10))
      ranges.at(-1)!.todate = at;
    else {
      if (ranges.length === 2) break;
      ranges.push({ fromdate: at, todate: at });
    }
    prior = t;
  }
  return ranges;
}
export async function fetchResearchCandles(
  exchange: "NSE" | "NFO", token: string, signal: AbortSignal,
  now = new Date(), read = getAngelCandleData,
  notBefore?: string,
) {
  const asset: CandleAsset = exchange === "NFO" ? "option" : "cash";
  const params = { exchange, symboltoken: token, interval: "FIVE_MINUTE" as const };
  const range = candleRange(now, exchange === "NFO" ? 2 : 7, asset);
  if (notBefore) {
    if (exchange !== "NSE" || !/^\d{4}-\d{2}-\d{2}$/.test(notBefore) || notBefore > istDateKey(now)) throw new CandleHistoryError("Invalid post-action history boundary.");
    if (range.fromdate.slice(0, 10) < notBefore) range.fromdate = `${notBefore} 09:15`;
  }

  const validate = (raw: CandleData[]) => {
    // Reject a provider that ignores the requested basis. Never silently filter,
    // rescale, or accept pre-action bars from the initial response or a repair.
    if (notBefore && raw.some(c => { const t = exchangeTimestamp(c?.time); return t && istDateKey(new Date(t)) < notBefore; }))
      throw new CandleHistoryError("Provider returned pre-action candles outside the requested post-bonus history. Recheck the feed.");
    const q = validateCandles(raw, new Date(), 5, asset);
    if (q.errors.length) throw new CandleHistoryError(q.errors.join(" "), q.bars);
    return q.bars;
  };
  let bars:CandleData[]=[],key="";
  const storage=exchange==="NSE"&&read===getAngelCandleData?await import("./goldPetalAlertStore"):null;
  if(storage)try{
    key=(await import("./personalStockStore")).personalStoreKey()+":bars5:"+token+":"+(notBefore||"full");
    const saved=validate(JSON.parse(await storage.alertRedis(["GET",key])||"[]")).filter(b=>angelTime(new Date(b.time))>=range.fromdate);
    if(saved.length>=300&&!candleContinuityProblem(saved,asset)){
      bars=saved;
      range.fromdate=angelTime(new Date(nextBar(Date.parse(saved.at(-1)!.time),asset)));
    }
  }catch{bars=[]}
  if(!bars.length||range.fromdate<=angelTime(new Date(+now-BAR_MS))&&range.fromdate<=range.todate){
    const r=await read({...params,...range},signal);
    bars=validate([...bars,...brokerCandles(r.data)]);
  }
  if (!bars.length) throw new CandleHistoryError("Angel returned no usable completed candles.");
  const gaps = missingCandleRanges(bars, now, asset);
  for (const range of gaps) {
    signal.throwIfAborted();
    const repair = await read({ ...params, ...range }, signal);
    const incoming = brokerCandles(repair.data);
    // Ignore no conflicting overlap: merging validates every returned row, then
    // checks duplicates against the original response before accepting any repair.
    bars = validate([...bars, ...incoming]);
  }
  const unresolved = candleContinuityProblem(bars, asset);
  if (unresolved) throw new CandleHistoryError(unresolved, bars);
  if(storage&&key&&!candleProblem(bars,now,300,asset))await storage.alertRedis(["SET",key,JSON.stringify(bars),"EX",172800]).catch(()=>{});
  return bars;
}

type Pending = { promise: Promise<CandleData[]>; controller: AbortController; users: number };
export function createResearchCandleReader(read = fetchResearchCandles) {
  const cache = new Map<string, { expires: number; bars: CandleData[] }>();
  const pending = new Map<string, Pending>();
  return async (exchange: "NSE" | "NFO", token: string, signal: AbortSignal, notBefore?: string): Promise<CandleData[]> => {
    signal.throwIfAborted();
    const now = new Date(), key = `${exchange}:${token}:${notBefore || "full"}:${istDateKey(now)}:${Math.floor(+now / BAR_MS)}`;
    const cached = cache.get(key);
    if (cached && cached.expires > +now) return cached.bars;
    let p = pending.get(key);
    if (!p) {
      const controller = new AbortController();
      p = { controller, users: 0, promise: read(exchange, token, AbortSignal.any([controller.signal, AbortSignal.timeout(45_000)]), now, undefined, notBefore).then(bars => {
        if (!controller.signal.aborted && !candleProblem(bars, new Date(), 1, exchange === "NFO" ? "option" : "cash")) {
          if (cache.size >= 50) cache.delete(cache.keys().next().value!);
          cache.set(key, { expires: Date.now() + 30_000, bars });
        }
        return bars;
      }) };
      pending.set(key, p);
      const entry = p;
      void p.promise.then(() => { if (pending.get(key) === entry) pending.delete(key); }, () => { if (pending.get(key) === entry) pending.delete(key); });
    }
    const entry = p;
    entry.users++;
    return new Promise((resolve, reject) => {
      let done = false;
      const finish = () => {
        if (done) return false;
        done = true;
        signal.removeEventListener("abort", abort);
        if (--entry.users === 0) {
          entry.controller.abort();
          if (pending.get(key) === entry) pending.delete(key);
        }
        return true;
      };
      const abort = () => { if (finish()) reject(signal.reason); };
      signal.addEventListener("abort", abort, { once: true });
      entry.promise.then(bars => { if (finish()) resolve(bars); }, e => { if (finish()) reject(e); });
      if (signal.aborted) abort();
    });
  };
}
export const readResearchCandles = createResearchCandleReader();

import {dailyRows,type Row} from "@/lib/nseDaily";
import {alertRedis} from "@/lib/goldPetalAlertStore";
import {AngelRequestError} from "@/lib/angelErrors";
import { adjacentSession } from "@/lib/tradingCalendar";
import { NextRequest, NextResponse } from "next/server";
import { getAngelCandleData } from "@/lib/angel";
import { getCashInstruments } from "@/lib/cashInstruments";
import { completedSession, moveDay } from "@/lib/swingCalendar";
import { cashHistoryBasis } from "@/lib/cashHistoryBasis";
import {
  normalizeDailyWithEvidence,
  dailyProblem,
  type DailyBar,
} from "@/lib/swingStrategy";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
type DailyHistory = { bars: DailyBar[]; excludedSessions: string[] };
const cache = new Map<string, { expires: number; history: DailyHistory }>();
const pending = new Map<string, Promise<DailyHistory>>();
export async function POST(req: NextRequest) {
  const signal = AbortSignal.any([req.signal, AbortSignal.timeout(45000)]);
  try {
    const body = await req.json();
    if (
      !Array.isArray(body.symbols) ||
      !body.symbols.length ||
      body.symbols.length > 3 ||
      body.symbols.some(
        (s: unknown) =>
          typeof s !== "string" || !/^[A-Z0-9][A-Z0-9&.-]{0,29}$/.test(s),
      )
    )
      return NextResponse.json(
        { success: false, error: "Request one to three valid NSE symbols." },
        { status: 400 },
      );
    const now = new Date(),
      day = completedSession(now),
      instruments = await getCashInstruments();
    let firstDay = day;
    for (let n = 1; n < 100; n++) firstDay = adjacentSession(firstDay, -1);
    const candles: Record<string, DailyBar[]> = {},
      errors: { symbol: string; error: string }[] = [],
      ticks: Record<string, number> = {};
    const historyBasis: Record<string, NonNullable<ReturnType<typeof cashHistoryBasis>>> = {};
    const excludedSessions: Record<string, string[]> = {};
    for (const [key, value] of cache)
      if (value.expires <= Date.now()) cache.delete(key);
    for (const symbol of new Set<string>(body.symbols)) {
      const instrument = instruments[symbol];
      try {
        signal.throwIfAborted();
        if (
          !instrument ||
          instrument.exchange !== "NSE" ||
          symbol === "BANKNIFTY"
        )
          throw new Error("Unsupported NSE share/index.");
        ticks[symbol] = instrument.tickSize;
        const basis = cashHistoryBasis(instrument, firstDay, now);
        if (basis) historyBasis[symbol] = basis;
        const key = `${instrument.token}:${basis?.notBefore || "full"}:${day}`;
        let value = cache.get(key)?.history;
        if (!value) {
          let job = pending.get(key);
          if (!job) {
            job = (async () => {
              const first=basis?.notBefore||firstDay;
              const saved=await dailyRows(symbol,first,day,instrument.token).catch(()=>null);
              const raw:unknown[]=[];
              const days=saved?.days||[first,day];
              for(let i=0;i<days.length;i++){
                if(saved?.rows[i]){raw.push(saved.rows[i]);continue}
                const start=days[i];
                while(i+1<days.length&&!saved?.rows[i+1])i++;
                const response=await getAngelCandleData({exchange:"NSE",symboltoken:instrument.token,interval:"ONE_DAY",fromdate:start+" 00:00",todate:days[i]+" 15:30"},signal);
                if(!Array.isArray(response.data))throw Error("Missing daily candles");
                raw.push(...response.data);
              }
              const history=normalizeDailyWithEvidence(raw,now),{bars}=history;
              if (basis && (bars.some(b => b.day < basis.notBefore) || history.excludedSessions.some(day => day < basis.notBefore))) throw new Error("Provider returned pre-action daily candles outside the requested post-bonus history.");
              const issue = dailyProblem(bars, now);
              if (issue) throw new Error(basis ? `${instrument.symbol}: verified ${basis.description} on ${basis.exDate}; post-bonus history only. ${issue}` : issue);
              if(saved)await alertRedis(["SET",saved.cache,JSON.stringify(bars.map((b):Row=>[b.day+"T09:15:00+05:30",b.open,b.high,b.low,b.close,b.volume])),"EX",1209600]).catch(()=>{});
              cache.set(key, { expires: Date.now() + 15 * 60000, history });
              return history;
            })();
            pending.set(key, job);
            void job.then(
              () => pending.delete(key),
              () => pending.delete(key),
            );
          }
          value = await job;
        }
        candles[symbol] = value.bars;
        excludedSessions[symbol] = value.excludedSessions;
      } catch (e) {
        candles[symbol] = [];
        errors.push({
          symbol,
          error: e instanceof Error ? e.message : "Daily feed failed.",
          ...(e instanceof AngelRequestError?{code:e.kind,retryAfterMs:e.retryAfterMs,providerStatus:e.httpStatus}:{}),
        });
        if(e instanceof AngelRequestError && (e.retryAfterMs>0||['AUTH','ACCESS','TRACKING_UNAVAILABLE'].includes(e.kind)))break;
      }
    }
    return NextResponse.json({
      success: true,
      day,
      candles,
      ticks,
      errors,
      historyBasis,
      excludedSessions,
      sessionPolicy: "Daily indicators use verified regular sessions. Reviewed special-session rows are validated then explicitly excluded; other invalid sessions remain errors.",
      checkedAt: new Date().toISOString(),
      adjustments:
        "NSE daily archives / Angel One history: corporate actions must be verified against the broker chart before entry.",
    });
  } catch (e) {
    return NextResponse.json(
      {
        success: false,
        error: e instanceof Error ? e.message : "Daily feed unavailable.",
      },
      { status: 503 },
    );
  }
}

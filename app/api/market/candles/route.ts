import { NextRequest, NextResponse } from "next/server";
import { readResearchCandles } from "@/lib/researchCandles";
import { getCashInstruments } from "@/lib/cashInstruments";
import {
  candleProblem,
  candleRange,
} from "@/lib/marketDataQuality";
import { AngelRequestError } from "@/lib/angelTransport";
import { cashHistoryBasis } from "@/lib/cashHistoryBasis";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Candle = {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

type CandleCacheValue = {
  expiresAt: number;
  candles: Candle[];
};

declare global {
  // eslint-disable-next-line no-var
  var angelCandleCache: Record<string, CandleCacheValue> | undefined;
}

const pendingCandles = new Map<string, Promise<Candle[]>>();

export async function POST(req: NextRequest) {
  // Leave time to return explicit failures before the client/serverless deadlines.
  const deadline = req.signal
    ? AbortSignal.any([req.signal, AbortSignal.timeout(45_000)])
    : AbortSignal.timeout(45_000);
  try {
    const body = await req.json();

    const symbols: string[] = Array.isArray(body.symbols)
      ? body.symbols.map((s: string) => String(s).toUpperCase().trim())
      : [];

    const interval = "FIVE_MINUTE";
    if (body.interval && body.interval !== interval)
      return NextResponse.json(
        {
          success: false,
          error: "Only five-minute research candles are supported.",
        },
        { status: 400 },
      );
    if (symbols.length > 20)
      return NextResponse.json(
        { success: false, error: "Request at most 20 symbols." },
        { status: 400 },
      );

    if (!symbols.length) {
      return NextResponse.json(
        {
          success: false,
          error: "No symbols provided",
        },
        {
          status: 400,
        },
      );
    }

    const { fromdate, todate } = candleRange();
    const instruments = await getCashInstruments();

    const result: Record<string, Candle[]> = {};
    const errors: any[] = [];
    const historyBasis: Record<string, NonNullable<ReturnType<typeof cashHistoryBasis>>> = {};

    if (!global.angelCandleCache) {
      global.angelCandleCache = {};
    }

    for (const [key, value] of Object.entries(global.angelCandleCache)) {
      if (value.expiresAt <= Date.now()) delete global.angelCandleCache[key];
    }
    for (const symbol of [...new Set(symbols)]) {
      const instrument = instruments[symbol];

      if (!instrument || instrument.exchange !== "NSE") {
        errors.push({
          symbol,
          error:
            "Only supported NSE cash shares and indices are available in this research feed",
        });
        continue;
      }

      const basis = cashHistoryBasis(instrument, fromdate);
      if (basis) historyBasis[symbol] = basis;
      const cacheKey = `${symbol}:${instrument.token}:${interval}:${basis?.fromdate || fromdate}:${Math.floor(Date.now() / 300000)}`;
      const cached = global.angelCandleCache[cacheKey];

      if (cached && cached.expiresAt > Date.now()) {
        result[symbol] = cached.candles;
        continue;
      }

      try {
        deadline.throwIfAborted();
        let pending = pendingCandles.get(cacheKey);
        if (!pending) {
          pending = (async () => {
            const candles = await readResearchCandles("NSE", instrument.token, deadline, basis?.notBefore);
            if (!candles.length)
              throw new Error("Angel returned no usable completed candles.");
            // Never cache beyond the next candle close or serve expired data after a failure.
            if (!candleProblem(candles, new Date(), 1)) global.angelCandleCache![cacheKey] = {
              expiresAt: Math.min(
                Date.now() + 60_000,
                Date.parse(candles.at(-1)!.time) + 600_000,
              ),
              candles,
            };
            return candles;
          })();
          pendingCandles.set(cacheKey, pending);
          // Both handlers consume the cleanup promise; no detached rejected promise.
          void pending.then(
            () => pendingCandles.delete(cacheKey),
            () => pendingCandles.delete(cacheKey),
          );
        }
        result[symbol] = await pending;
      } catch (error: any) {
        // Clear the failed symbol. Never silently promote stale cached candles.
        result[symbol] = Array.isArray(error?.validBars) ? error.validBars : [];
        errors.push({
          symbol,
          error: deadline.aborted
            ? "Candle request timed out. Recheck this stock."
            : error?.message || "Failed to fetch candles",
          ...(error instanceof AngelRequestError
            ? {
                providerStatus: error.httpStatus,
                retryAfterMs: error.retryAfterMs,
                code: error.kind,
                retryable: error.retryable,
              }
            : {}),
        });
        if(error instanceof AngelRequestError && (error.retryAfterMs>0||['AUTH','ACCESS','TRACKING_UNAVAILABLE'].includes(error.kind)))break;
      }
    }

    return NextResponse.json({
      success: true,
      interval,
      fromdate,
      todate,
      candles: result,
      errors,
      historyBasis,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        error: error?.message || "Failed to fetch candle data",
      },
      {
        status: 500,
      },
    );
  }
}

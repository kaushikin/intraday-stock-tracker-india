// Server-only option reads. Exact contracts are resolved from today's master, not client tokens.
import { getAngelCandleData, getAngelMarketData } from "./angel";
import { INSTRUMENTS } from "./instruments";
import { istDateKey } from "./marketHours";
import { completedCandles, exchangeTimestamp } from "./marketDataQuality";
import type { CandleData } from "@/contexts/AppContext";
import {
  nearbyOptions,
  optionIndexBias,
  parseIndexOptions,
  readOptionQuote,
  type IndexOption,
  type OptionIndex,
  type OptionsSnapshot,
} from "./indexOptions";
const MASTER =
  "https://margincalculator.angelone.in/OpenAPI_File/files/OpenAPIScripMaster.json";
let master: { day: string; rows: IndexOption[] } | undefined;
let pending: Promise<IndexOption[]> | undefined;
export async function getIndexOptions() {
  const day = istDateKey();
  if (master?.day === day) return master.rows;
  if (pending) return pending;
  pending = (async () => {
    const r = await fetch(MASTER, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) throw Error("Option master unavailable.");
    const rows = parseIndexOptions(await r.json(), day);
    if (
      !rows.some((c) => c.underlying === "NIFTY") ||
      !rows.some((c) => c.underlying === "BANKNIFTY")
    )
      throw Error("Option master incomplete.");
    master = { day, rows };
    return rows;
  })();
  try {
    return await pending;
  } finally {
    pending = undefined;
  }
}
const candleCache = new Map<string, { bucket: number; bars: CandleData[] }>();
function angelTime(d: Date) {
  return new Date(d.getTime() + 330 * 60000)
    .toISOString()
    .slice(0, 16)
    .replace("T", " ");
}
async function bars(
  exchange: "NSE" | "NFO",
  token: string,
  signal: AbortSignal,
) {
  const now = new Date(),
    bucket = Math.floor(now.getTime() / 300000),
    key = exchange + ":" + token,
    cached = candleCache.get(key);
  if (cached?.bucket === bucket) return completedCandles(cached.bars, now);
  const r = await getAngelCandleData(
    {
      exchange,
      symboltoken: token,
      interval: "FIVE_MINUTE",
      fromdate: angelTime(new Date(now.getTime() - 14 * 86400000)),
      todate: angelTime(now),
    },
    signal,
  );
  const values: CandleData[] = r.data
    .filter((a: unknown) => Array.isArray(a) && a.length >= 6)
    .map((a: any[]) => ({
      time: exchangeTimestamp(a[0]) || "",
      open: Number(a[1]),
      high: Number(a[2]),
      low: Number(a[3]),
      close: Number(a[4]),
      volume: Number(a[5]),
    }));
  const clean = completedCandles(values, now);
  if (candleCache.size >= 50)
    candleCache.delete(candleCache.keys().next().value!);
  candleCache.set(key, { bucket, bars: clean });
  return clean;
}
export async function readIndexOptions(
  index: OptionIndex,
  expiry: string | undefined,
  symbol: string | undefined,
  signal: AbortSignal,
): Promise<OptionsSnapshot> {
  const contracts = await getIndexOptions();
  signal.throwIfAborted();
  const instrument = INSTRUMENTS[index];
  const spotPayload = await getAngelMarketData(
    { NSE: [instrument.token] },
    signal,
  );
  const spotRows =
    spotPayload?.data?.fetched?.filter(
      (r: any) =>
        r.exchange === "NSE" && String(r.symbolToken) === instrument.token,
    ) || [];
  if (
    spotRows.length !== 1 ||
    !Number.isFinite(Number(spotRows[0].ltp)) ||
    Number(spotRows[0].ltp) <= 0
  )
    throw Error("Index quote missing.");
  const spot = Number(spotRows[0].ltp),
    today = istDateKey(),
    near = nearbyOptions(contracts, index, spot, today, expiry);
  const selected = symbol
    ? contracts.find(
        (c) =>
          c.symbol === symbol &&
          c.underlying === index &&
          c.expiry === near.expiry &&
          c.asOf === today,
      )
    : undefined;
  if (symbol && !selected)
    throw Error("Selected contract no longer matches the current list.");
  const indexBars = await bars("NSE", instrument.token, signal);
  const requested = [...near.contracts];
  if (selected && !requested.some((c) => c.token === selected.token))
    requested.push(selected);
  const payload = await getAngelMarketData(
      { NFO: requested.map((c) => c.token) },
      signal,
    ),
    receivedAt = new Date().toISOString();
  const candles = selected
    ? await bars("NFO", selected.token, signal)
    : undefined;
  const now = new Date(),
    bias = optionIndexBias(indexBars, now);
  const spotFeed = Date.parse(
    exchangeTimestamp(spotRows[0].exchFeedTime) || "",
  );
  if (
    !Number.isFinite(spotFeed) ||
    now.getTime() - spotFeed > 30000 ||
    spotFeed > now.getTime() + 5000
  ) {
    bias.side = "WAIT";
    bias.reason =
      "Index quote is stale or its timestamp is unavailable. Refresh during the paper window.";
  }
  return {
    underlying: index,
    checkedAt: now.toISOString(),
    spot,
    bias,
    expiries: near.expiries,
    expiry: near.expiry,
    rows: near.contracts.map((contract) => ({
      contract,
      quote: readOptionQuote(payload, contract, receivedAt),
    })),
    ...(selected
      ? {
          selected: {
            contract: selected,
            quote: readOptionQuote(payload, selected, receivedAt),
            candles: candles || [],
          },
        }
      : {}),
  };
}

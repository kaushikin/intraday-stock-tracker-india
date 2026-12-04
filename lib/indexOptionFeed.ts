import { downloadMaster } from "./masterDownload";
import {
  exactQuote,
  INDEX_IDENTITIES,
  spotProblem,
  type SpotQuote,
} from "./quoteIdentity";
// Server-only option reads. Exact contracts are resolved from today's master, not client tokens.
import { getAngelCandleData, getAngelMarketData } from "./angel";
import { INSTRUMENTS } from "./instruments";
import { istDateKey } from "./marketHours";
import {
  completedCandles,
  exchangeTimestamp,
  validateCandles,
  brokerCandles,
  candleRange,
} from "./marketDataQuality";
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
export class OptionDataQualityError extends Error {}
const MASTER =
  "https://margincalculator.angelone.in/OpenAPI_File/files/OpenAPIScripMaster.json";
let master: { day: string; rows: IndexOption[] } | undefined;
let pending: { day: string; promise: Promise<IndexOption[]> } | undefined;
export async function getIndexOptions() {
  const day = istDateKey();
  if (master?.day === day) return master.rows;
  if (pending?.day === day) return pending.promise;
  const promise = (async () => {
    const { rows: raw, provenance } = await downloadMaster(MASTER);
    if (istDateKey() !== day)
      throw Error("Master refresh crossed an IST day. Recheck.");
    const rows = parseIndexOptions(raw, day).map((c) => ({
      ...c,
      master: provenance,
    }));
    if (
      !rows.some((c) => c.underlying === "NIFTY") ||
      !rows.some((c) => c.underlying === "BANKNIFTY")
    )
      throw Error("Option master incomplete.");
    master = { day, rows };
    return rows;
  })();
  pending = { day, promise };
  try {
    return await promise;
  } finally {
    if (pending?.promise === promise) pending = undefined;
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
      ...candleRange(now),
    },
    signal,
  );
  const quality = validateCandles(brokerCandles(r.data), new Date());
  if (quality.errors.length) throw new OptionDataQualityError(`${exchange === "NFO" ? "Selected option" : "Underlying"} candle validation failed: ${quality.errors.join(" ")}`);
  const clean = quality.bars;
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
  const row = exactQuote(spotPayload, INDEX_IDENTITIES[index]);
  const spotQuote: SpotQuote = {
    ...INDEX_IDENTITIES[index],
    price: Number(row.ltp),
    feedTime: exchangeTimestamp(row.exchFeedTime),
    receivedAt: new Date().toISOString(),
    ...(row.exchFeedTime && !exchangeTimestamp(row.exchFeedTime)
      ? { error: "Underlying exchange timestamp invalid." }
      : {}),
  };
  if (!Number.isFinite(spotQuote.price) || spotQuote.price <= 0)
    throw Error("Index price invalid.");
  const spot = spotQuote.price,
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
  const spotIssue = spotProblem(spotQuote, index, now);
  if (spotIssue) {
    bias.side = "WAIT";
    bias.reason = spotIssue;
  }
  return {
    underlying: index,
    checkedAt: now.toISOString(),
    spot,
    spotQuote,
    indexCandles: indexBars,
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

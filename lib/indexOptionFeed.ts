import { downloadMaster } from "./masterDownload";
import {
  exactQuote,
  INDEX_IDENTITIES,
  spotProblem,
  type SpotQuote,
} from "./quoteIdentity";
// Server-only option reads. Exact contracts are resolved from today's master, not client tokens.
import { getAngelMarketData } from "./angel";
import { CandleHistoryError, readResearchCandles } from "./researchCandles";
import { verifyNseContracts } from "./nseContractFile";
import { INSTRUMENTS } from "./instruments";
import { istDateKey } from "./marketHours";
import {
  exchangeTimestamp,
} from "./marketDataQuality";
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
async function bars(
  exchange: "NSE" | "NFO",
  token: string,
  signal: AbortSignal,
) {
  try { return await readResearchCandles(exchange, token, signal); }
  catch (e) {
    if (e instanceof CandleHistoryError)
      throw new OptionDataQualityError(`${exchange === "NFO" ? "Selected option" : "Underlying"} candle validation failed: ${e.message}`);
    throw e;
  }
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
  let spotQuote: SpotQuote = {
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
  let selected = symbol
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
  const verified = await verifyNseContracts([...near.contracts, ...(selected && !near.contracts.some(c=>c.token===selected!.token) ? [selected] : [])]);
  near.contracts = near.contracts.map(c => verified.find(v=>v.token===c.token)!);
  if (selected) selected = verified.find(c=>c.token===selected!.token)!;
  const indexBars = await bars("NSE", instrument.token, signal);
  const requested = [...near.contracts];
  if (selected && !requested.some((c) => c.token === selected.token))
    requested.push(selected);
  const candles = selected
    ? await bars("NFO", selected.token, signal)
    : undefined;
  // Refresh both quote clocks AFTER historical requests and any repair waits.
  const payload = await getAngelMarketData(
      { NSE: [instrument.token], NFO: requested.map((c) => c.token) },
      signal,
    ),
    receivedAt = new Date().toISOString();
  const finalSpot = exactQuote(payload, INDEX_IDENTITIES[index]);
  spotQuote = {
    ...INDEX_IDENTITIES[index], price: Number(finalSpot.ltp),
    feedTime: exchangeTimestamp(finalSpot.exchFeedTime), receivedAt,
    ...(finalSpot.exchFeedTime && !exchangeTimestamp(finalSpot.exchFeedTime)
      ? { error: "Underlying exchange timestamp invalid." } : {}),
  };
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
    spot: spotQuote.price,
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

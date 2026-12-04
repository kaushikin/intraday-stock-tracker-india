import { downloadMaster } from "./masterDownload";
import type { MasterProvenance } from "./masterProvenance";
import { INSTRUMENTS } from "./instruments";
import { istDateKey } from "./marketHours";
import { compareNseCash, getNseCashFile } from "./nseCashFile";
import { INDEX_IDENTITIES } from "./quoteIdentity";

export type CashInstrument = {
  symbol: string;
  tradingSymbol: string;
  token: string;
  exchange: "NSE";
  tickSize: number;
  asOf: string;
  provenance?: MasterProvenance;
};
const MASTER_URL =
  "https://margincalculator.angelbroking.com/OpenAPI_File/files/OpenAPIScripMaster.json";
let cache: { date: string; values: Record<string, CashInstrument> } | undefined;
let pending:
  | { day: string; promise: Promise<Record<string, CashInstrument>> }
  | undefined;

export function parseCashMaster(
  rows: unknown,
  date: string,
): Record<string, CashInstrument> {
  if (!Array.isArray(rows))
    throw new Error("Instrument master is not an array.");
  const result: Record<string, CashInstrument> = {};
  const tokens = new Map<string, string>();
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const symbol = String(row.name || "");
    if (
      !/^[A-Z0-9][A-Z0-9&.-]{0,29}$/.test(symbol) ||
      row.exch_seg !== "NSE" ||
      row.symbol !== `${symbol}-EQ` ||
      row.expiry ||
      Number(row.lotsize) !== 1
    )
      continue;
    // Angel's NSE cash tick_size is expressed in paise (not the currency/derivative convention).
    const tick = Number(row.tick_size) / 100;
    if (!Number.isFinite(tick) || tick <= 0 || !/^\d+$/.test(String(row.token)))
      continue;
    if (
      result[symbol] &&
      (result[symbol].token !== String(row.token) ||
        result[symbol].tickSize !== tick)
    )
      throw Error("Conflicting cash master identifiers.");
    if (
      tokens.has(String(row.token)) &&
      tokens.get(String(row.token)) !== symbol
    )
      throw Error("Cash token has conflicting symbols.");
    tokens.set(String(row.token), symbol);
    result[symbol] = {
      symbol,
      tradingSymbol: row.symbol,
      token: String(row.token),
      exchange: "NSE",
      tickSize: tick,
      asOf: date,
    };
  }
  if (!Object.keys(result).length)
    throw new Error("No supported cash shares in instrument master.");
  for (const symbol of ["NIFTY", "BANKNIFTY"]) {
    result[symbol] = {
      ...INSTRUMENTS[symbol],
      ...INDEX_IDENTITIES[symbol as keyof typeof INDEX_IDENTITIES],
      exchange: "NSE",
      tickSize: 0,
      asOf: date,
    };
  }
  return result;
}

async function getCashProviderInstruments(): Promise<
  Record<string, CashInstrument>
> {
  const date = istDateKey();
  if (cache?.date === date) return cache.values;
  if (pending?.day === date) return pending.promise;
  const promise = (async () => {
    const { rows, provenance } = await downloadMaster(MASTER_URL);
    if (istDateKey() !== date)
      throw Error("Master request crossed an IST day. Recheck.");
    const values = parseCashMaster(rows, date);
    for (const value of Object.values(values)) value.provenance = provenance;
    cache = { date, values };
    return values;
  })();
  pending = { day: date, promise };
  try {
    return await promise;
  } finally {
    if (pending?.promise === promise) pending = undefined;
  }
}

export async function getCashInstruments(): Promise<Record<string, CashInstrument>> {
  // Re-check NSE on its bounded cache; never keep yesterday's exchange proof in the daily provider cache.
  const [values, file] = await Promise.all([getCashProviderInstruments(), getNseCashFile().catch(() => undefined)]);
  return Object.fromEntries(Object.entries(values).map(([symbol, c]) => [symbol, compareNseCash(c, file)]));
}

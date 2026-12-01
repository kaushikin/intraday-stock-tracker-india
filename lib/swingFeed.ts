import type { PriceData } from "@/contexts/AppContext";
import { loadScannerUniverse } from "./scannerFeed";
import type { NiftyUniverse } from "./nifty50";
import { screenSwing, type DailyBar, type SwingResult } from "./swingStrategy";
import { istDateKey } from "./marketHours";

export type SwingScan = {
  universe: NiftyUniverse;
  results: SwingResult[];
  checkedAt: string;
};
async function json(url: string, body: unknown, signal: AbortSignal) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.any([signal, AbortSignal.timeout(55000)]),
    cache: "no-store",
  });
  const data = await response.json();
  if (!response.ok || !data.success)
    throw new Error(data.error || "Data request failed.");
  return data;
}
export async function fetchSwingScan(
  signal: AbortSignal,
  onProgress: (done: number) => void,
): Promise<SwingScan> {
  const universe = await loadScannerUniverse(signal);
  const result = await json(
    "/api/market/daily",
    { symbols: ["NIFTY"] },
    signal,
  );
  const index: DailyBar[] = result.candles.NIFTY || [];
  if (result.errors?.length || !index.length)
    throw new Error(
      result.errors?.[0]?.error || "Nifty daily history is unavailable.",
    );
  const results: SwingResult[] = [];
  for (let offset = 0; offset < universe.members.length; offset += 2) {
    signal.throwIfAborted();
    const members = universe.members.slice(offset, offset + 2);
    try {
      const response = await json(
        "/api/market/daily",
        { symbols: members.map((m) => m.symbol) },
        signal,
      );
      for (const member of members) {
        const error = response.errors?.find(
          (e: { symbol: string }) => e.symbol === member.symbol,
        )?.error;
        results.push(
          error
            ? {
                symbol: member.symbol,
                status: "DATA",
                reasons: [error],
                passed: [],
              }
            : screenSwing(
                member.symbol,
                response.candles[member.symbol] || [],
                index,
                response.ticks[member.symbol],
                new Date(),
              ),
        );
      }
    } catch (e) {
      signal.throwIfAborted();
      for (const member of members)
        results.push({
          symbol: member.symbol,
          status: "DATA",
          reasons: [
            e instanceof Error ? e.message : "Daily history unavailable.",
          ],
          passed: [],
        });
    }
    onProgress(results.length);
  }
  if (universe.asOf !== istDateKey())
    throw new Error("The scan crossed a date boundary. Run it again.");
  return { universe, results, checkedAt: new Date().toISOString() };
}
export async function fetchSwingQuote(
  symbol: string,
  signal: AbortSignal,
): Promise<PriceData> {
  // The authenticated quote route resolves the token from the current instrument master.
  const response = await json(
    "/api/market/quote",
    { items: [{ symbol, exchange: "NSE", token: "resolve" }] },
    signal,
  );
  if (
    !Array.isArray(response.quotes) ||
    response.quotes.filter((q: any) => q.symbol === symbol).length !== 1
  )
    throw Error("Exact quote missing or ambiguous.");
  const quote = response.quotes?.find(
    (q: { symbol: string }) => q.symbol === symbol,
  );
  if (response.errors?.length || !quote)
    throw new Error(response.errors?.[0]?.error || "Fresh quote unavailable.");
  return quote;
}
export async function recheckSwing(symbol: string, signal: AbortSignal) {
  const universe = await loadScannerUniverse(signal);
  if (!universe.members.some((m) => m.symbol === symbol))
    throw new Error("Share is no longer in the verified Nifty 50 universe.");
  const response = await json(
    "/api/market/daily",
    { symbols: [symbol, "NIFTY"] },
    signal,
  );
  if (response.errors?.length)
    throw new Error(
      response.errors
        .map(
          (e: { symbol: string; error: string }) => `${e.symbol}: ${e.error}`,
        )
        .join(" "),
    );
  const result = screenSwing(
    symbol,
    response.candles[symbol] || [],
    response.candles.NIFTY || [],
    response.ticks[symbol],
  );
  const quote = await fetchSwingQuote(symbol, signal);
  return { universe, result, quote };
}

// Quote only shares with a current daily pattern; no repeated full-universe quote polling.
export async function fetchSwingRadarQuotes(
  symbols: string[],
  signal: AbortSignal,
): Promise<Record<string, PriceData>> {
  const quotes: Record<string, PriceData> = {};
  for (let offset = 0; offset < symbols.length; offset += 15) {
    const batch = symbols.slice(offset, offset + 15);
    const value = await json(
      "/api/market/quote",
      {
        items: batch.map((symbol) => ({
          symbol,
          exchange: "NSE",
          token: "resolve",
        })),
      },
      signal,
    );
    for (const q of Array.isArray(value.quotes) ? value.quotes : [])
      if (
        batch.includes(q.symbol) &&
        value.quotes.filter((x: any) => x.symbol === q.symbol).length === 1 &&
        !value.errors?.some(
          (e: { symbol?: string; symbols?: string[] }) =>
            (!e.symbol && !e.symbols) ||
            e.symbol === q.symbol ||
            e.symbols?.includes(q.symbol),
        )
      )
        quotes[q.symbol] = q;
  }
  return quotes;
}

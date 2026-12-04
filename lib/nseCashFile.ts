// Server-only NSE CM comparison. Schema: CMTR73927 PART-D Annexures 1 and 10.
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import type { CashInstrument } from "./cashInstruments";
import { cashMatchKey, isIndexReference } from "./nseCashEvidence";
import { istDateKey } from "./marketHours";
import { adjacentSession } from "./tradingCalendar";

export type NseCashEntry = { exchange: "NSE"; token: string; symbol: string; tradingSymbol: string; tickSize: number; lotSize: number; isin: string; series: "EQ" };
export type NseCashFile = { source: string; reportDate: string; fetchedAt: string; contentHash: string; entries: Map<string, NseCashEntry> };
function csvRow(line: string) {
  const cells: string[] = []; let value = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { if (quoted && line[i + 1] === '"') { value += '"'; i++; } else quoted = !quoted; }
    else if (ch === "," && !quoted) { cells.push(value.trim()); value = ""; } else value += ch;
  }
  if (quoted) throw Error("NSE cash CSV has an unterminated field.");
  cells.push(value.trim()); return cells;
}
export function parseNseCash(text: string) {
  const lines = text.replace(/^\uFEFF/, "").trim().split(/\r?\n/), names = csvRow(lines.shift() || "");
  const required = ["FinInstrmId", "TckrSymb", "SctySrs", "ISIN", "NewBrdLotQty", "BidIntrvl", "PrtdToTrad", "CallAuctnInd", "SctyStsNrmlMkt", "ElgbltyNrmlMkt", "DelFlg"];
  if (required.some(n => names.filter(x => x === n).length !== 1)) throw Error("NSE cash CSV schema changed or is incomplete.");
  const pos = Object.fromEntries(required.map(n => [n, names.indexOf(n)]));
  const entries = new Map<string, NseCashEntry>(), tokens = new Set<string>(), symbols = new Set<string>();
  for (const line of lines) {
    if (!line.trim()) continue;
    const cells = csvRow(line), v = (n: string) => cells[pos[n]];
    if (cells.length !== names.length) throw Error("NSE cash CSV row is incomplete.");
    if (v("SctySrs") !== "EQ") continue;
    if (tokens.has(v("FinInstrmId")) || symbols.has(v("TckrSymb"))) throw Error("NSE cash file has ambiguous EQ identifiers.");
    tokens.add(v("FinInstrmId")); symbols.add(v("TckrSymb"));
    // NSE's published test securities have dummy identifiers, not real ISINs.
    if (/NSETEST$/.test(v("TckrSymb")) && /^DUMMYSAN\d+$/.test(v("ISIN"))) continue;
    // PrtdToTrad: 0 listed / 1 permitted / 2 BSE listed. Unlike the FO tag, this is NOT reserved status.
    // SecurityStatus 1/2/4/5/6 are session states; 3 is suspended. EOD metadata is not a live-market-open flag.
    if (!["0", "1"].includes(v("PrtdToTrad")) || v("CallAuctnInd") !== "1" ||
        !["1", "2", "4", "5", "6"].includes(v("SctyStsNrmlMkt")) || v("ElgbltyNrmlMkt") !== "1" || v("DelFlg") !== "N") continue;
    const e: NseCashEntry = { exchange: "NSE", token: v("FinInstrmId"), symbol: v("TckrSymb"), tradingSymbol: v("TckrSymb") + "-EQ",
      tickSize: Number(v("BidIntrvl")) / 100, lotSize: Number(v("NewBrdLotQty")), isin: v("ISIN"), series: "EQ" };
    if (!/^\d+$/.test(e.token) || !/^[A-Z0-9][A-Z0-9&.-]{0,29}$/.test(e.symbol) || !/^IN[A-Z0-9]{10}$/.test(e.isin) ||
        !Number.isFinite(e.tickSize) || e.tickSize <= 0 || !Number.isSafeInteger(e.lotSize) || e.lotSize <= 0)
      throw Error("NSE cash metadata is invalid.");
    if (e.lotSize === 1) entries.set(e.token, e);
  }
  if (!entries.size) throw Error("NSE file has no supported regular-market EQ securities.");
  return entries;
}
export async function downloadNseCashFile(now = new Date(), fetcher = fetch, clock = () => new Date()): Promise<NseCashFile> {
  const today = istDateKey(now), days = [today, adjacentSession(today, -1)];
  for (const reportDate of days) {
    const [y, m, d] = reportDate.split("-"), source = `https://nsearchives.nseindia.in/content/cm/NSE_CM_security_${d}${m}${y}.csv.gz`;
    const r = await fetcher(source, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000) });
    if (r.status === 404) continue;
    if (!r.ok) throw Error(`NSE cash download returned HTTP ${r.status}.`);
    if (Number(r.headers.get("content-length")) > 8_000_000) throw Error("NSE cash response exceeds size limit.");
    const compressed = Buffer.from(await r.arrayBuffer());
    if (compressed.length > 8_000_000) throw Error("NSE cash response exceeds size limit.");
    const entries = parseNseCash(gunzipSync(compressed, { maxOutputLength: 40_000_000 }).toString("utf8")), fetched = clock();
    if (istDateKey(fetched) !== today) throw Error("NSE cash download crossed an IST day. Recheck.");
    return { source, reportDate, fetchedAt: fetched.toISOString(), contentHash: createHash("sha256").update(compressed).digest("hex"), entries };
  }
  throw Error("NSE has no current or preceding-session cash file available.");
}
let cache: { day: string; until: number; file?: NseCashFile; error?: string } | undefined;
let pending: { day: string; promise: Promise<NseCashFile> } | undefined;
export async function getNseCashFile(): Promise<NseCashFile> {
  const day = istDateKey();
  if (cache?.day === day && cache.until > Date.now()) { if (cache.file) return cache.file; throw Error(cache.error); }
  if (pending?.day === day) return pending.promise;
  const promise = downloadNseCashFile().then(file => { cache = { day, until: Date.now() + 300_000, file }; return file; }, () => {
    const error = "Official NSE cash verification unavailable. New cash plans remain blocked.";
    cache = { day, until: Date.now() + 60_000, error }; throw Error(error);
  });
  pending = { day, promise };
  try { return await promise; } finally { if (pending?.promise === promise) pending = undefined; }
}
export function compareNseCash(c: CashInstrument, file?: NseCashFile): CashInstrument {
  if (!c.provenance) return c;
  const { cash: _cash, exchange: _option, ...provenance } = c.provenance;
  if (isIndexReference(c)) return { ...c, provenance: { ...provenance, instrumentKind: "INDEX", exchangeVerified: false,
    verification: "Index reference: exact Angel index identity is checked on each quote. NSE's cash security file covers tradable shares, not index feed tokens." } };
  const e = file?.entries.get(c.token), matched = !!e && c.symbol === e.symbol && cashMatchKey(c) === cashMatchKey(e);
  return { ...c, provenance: { ...provenance, instrumentKind: "CASH", exchangeVerified: matched,
    ...(matched && file && e ? { cash: { source: file.source, reportDate: file.reportDate, fetchedAt: file.fetchedAt, contentHash: file.contentHash,
      matchKey: cashMatchKey(c), isin: e.isin, series: e.series, lotSize: e.lotSize } } : {}),
    verification: matched ? `Token, symbol, EQ series, one-share lot and tick match NSE's ${file!.reportDate} cash security file. Listing, deletion and regular-market eligibility checked. ISIN supplied by NSE; Angel does not supply an ISIN to cross-match. This is metadata verification, not a fresh price or execution guarantee.`
      : file ? "Angel cash identity or eligibility does not match the NSE file. New cash plans are blocked."
      : "Official NSE cash file unavailable. New cash plans are blocked until verification succeeds." } };
}

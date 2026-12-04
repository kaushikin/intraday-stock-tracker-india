// Private read-only diagnostics for the official daily contract file. No broker calls.
import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { istDateKey } from "@/lib/marketHours";
import { adjacentSession } from "@/lib/tradingCalendar";
export const dynamic = "force-dynamic";
export const maxDuration = 30;
export async function GET(req: NextRequest) {
  const day = istDateKey(), [y, m, d] = day.split("-");
  let source = `https://nsearchives.nseindia.in/content/fo/NSE_FO_contract_${d}${m}${y}.csv.gz`;
  const headers = { "Cache-Control": "private, no-store" };
  let catalogFiles: string[] = [];
  try {
    // Resolve the current official filename from NSE's report catalogue; never
    // follow a provider-supplied or user-supplied host.
    try {
      const metadata = await fetch("https://www.nseindia.in/api/daily-reports?key=FO", { cache: "no-store", redirect: "error", signal: AbortSignal.any([req.signal, AbortSignal.timeout(6000)]) });
      if (metadata.ok) {
        const catalog = await metadata.text();
        catalogFiles = [...new Set(catalog.match(/[^"\s]{0,160}NSE_FO_contract_\d{8}\.csv\.gz/g) || [])].slice(0, 6);
        const match = catalog.match(new RegExp(`https://nsearchives\\.nseindia\\.(?:com|in)/[^"\\s]*NSE_FO_contract_${d}${m}${y}\\.csv\\.gz`));
        if (match) source = match[0];
      }
    } catch { /* The fixed official dated path is still attempted. */ }
    let r = await fetch(source, { cache: "no-store", redirect: "error", signal: AbortSignal.any([req.signal, AbortSignal.timeout(8000)]) });
    // The previous session's EOD contract file may be the latest publication.
    // Retrieval alone is still NOT verification of today's selected contract.
    if (r.status === 404) {
      const [py, pm, pd] = adjacentSession(day, -1).split("-");
      source = `https://nsearchives.nseindia.in/content/fo/NSE_FO_contract_${pd}${pm}${py}.csv.gz`;
      r = await fetch(source, { cache: "no-store", redirect: "error", signal: AbortSignal.any([req.signal, AbortSignal.timeout(8000)]) });
    }
    if (!r.ok) throw Error(`NSE contract download returned HTTP ${r.status}.`);
    const compressed = Buffer.from(await r.arrayBuffer());
    if (compressed.length > 8_000_000) throw Error("NSE contract response exceeds the size limit.");
    const text = gunzipSync(compressed, { maxOutputLength: 40_000_000 }).toString("utf8");
    const lines = text.trim().split(/\r?\n/);
    return NextResponse.json({ day, source, fetchedAt: new Date().toISOString(), sha256: createHash("sha256").update(compressed).digest("hex"), rowCount: lines.length - 1, header: lines[0], samples: lines.filter(l => /(?:^|,)"?NIFTY"?,/.test(l)).slice(0, 2), verified: false, catalogFiles }, { headers });
  } catch (e) {
    return NextResponse.json({ day, source, verified: false, catalogFiles, error: e instanceof Error && e.message.startsWith("NSE ") ? e.message : "Official NSE contract file unavailable. Exchange verification remains pending." }, { status: 503, headers });
  }
}

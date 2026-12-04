// Private read-only diagnostics for the official daily contract file. No broker calls.
import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { istDateKey } from "@/lib/marketHours";
export const dynamic = "force-dynamic";
export const maxDuration = 30;
export async function GET(req: NextRequest) {
  const day = istDateKey(), [y, m, d] = day.split("-");
  const source = `https://nsearchives.nseindia.com/content/fo/NSE_FO_contract_${d}${m}${y}.csv.gz`;
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const r = await fetch(source, { cache: "no-store", redirect: "error", signal: AbortSignal.any([req.signal, AbortSignal.timeout(15000)]) });
    if (!r.ok) throw Error(`NSE contract download returned HTTP ${r.status}.`);
    const compressed = Buffer.from(await r.arrayBuffer());
    if (compressed.length > 8_000_000) throw Error("NSE contract response exceeds the size limit.");
    const text = gunzipSync(compressed, { maxOutputLength: 40_000_000 }).toString("utf8");
    const lines = text.trim().split(/\r?\n/);
    return NextResponse.json({ day, source, fetchedAt: new Date().toISOString(), sha256: createHash("sha256").update(compressed).digest("hex"), rowCount: lines.length - 1, header: lines[0], samples: lines.filter(l => /(?:^|,)"?NIFTY"?,/.test(l)).slice(0, 2), verified: false }, { headers });
  } catch (e) {
    return NextResponse.json({ day, source, verified: false, error: e instanceof Error && e.message.startsWith("NSE ") ? e.message : "Official NSE contract file unavailable. Exchange verification remains pending." }, { status: 503, headers });
  }
}

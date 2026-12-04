import { NextResponse } from "next/server";
import { getCashInstruments } from "@/lib/cashInstruments";
import { getNseCashFile, explainCashBlock } from "@/lib/nseCashFile";
import { nseCashProblem, isIndexReference } from "@/lib/nseCashEvidence";
import { getNifty50Universe } from "@/lib/nifty50";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const [file, instruments, universe] = await Promise.all([getNseCashFile(), getCashInstruments(), getNifty50Universe()]);
    const now = new Date(), rows = Object.values(instruments).filter(c => !isIndexReference(c));
    const problem = (c: typeof rows[number] | undefined) => nseCashProblem(c ? { ...c, master: c.provenance } : undefined, now);
    const unmatched = rows.filter(c => problem(c)).map(c => c.symbol).sort();
    const blocked = unmatched.map(symbol => explainCashBlock(instruments[symbol], file, now));
    const members = universe.members.map(m => {
      const c = instruments[m.symbol];
      const issue = problem(c) || (c?.provenance?.cash?.isin !== m.isin ? "NSE cash ISIN does not match the official Nifty constituent file." : null);
      return { symbol: m.symbol, verified: !issue, problem: issue, isin: c?.provenance?.cash?.isin };
    });
    return NextResponse.json({ fileAvailable: true, source: file.source, reportDate: file.reportDate, fetchedAt: file.fetchedAt, sha256: file.contentHash,
      eligibleSecurities: file.entries.size, providerShares: rows.length, matched: rows.length - unmatched.length, unmatched, blocked,
      nifty50: { source: universe.source, checkedAt: universe.checkedAt, total: members.length, matched: members.filter(m => m.verified).length, members },
      indexNote: "Nifty and Bank Nifty feed tokens are index references, not tradable securities in the NSE cash file." }, { headers });
  } catch {
    return NextResponse.json({ fileAvailable: false, error: "NSE cash verification is unavailable. New unverified cash plans remain blocked; saved journals are unchanged." }, { status: 503, headers });
  }
}

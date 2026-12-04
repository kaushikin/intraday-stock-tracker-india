import { NextRequest, NextResponse } from "next/server";
import { readIndexOptions, OptionDataQualityError } from "@/lib/indexOptionFeed";
import { AngelRequestError } from "@/lib/angelErrors";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const headers = { "Cache-Control": "private, no-store" };
export async function POST(req: NextRequest) {
  let input: any;
  try {
    const text = await req.text();
    if (text.length > 512) throw Error();
    input = JSON.parse(text);
    if (
      !input ||
      !["NIFTY", "BANKNIFTY"].includes(input.underlying) ||
      Object.keys(input).some(
        (k) => !["underlying", "expiry", "symbol"].includes(k),
      ) ||
      (input.expiry !== undefined &&
        !/^\d{4}-\d{2}-\d{2}$/.test(input.expiry)) ||
      (input.symbol !== undefined &&
        (typeof input.symbol !== "string" ||
          !/^(NIFTY|BANKNIFTY)\d{2}[A-Z]{3}\d{2}\d+(CE|PE)$/.test(
            input.symbol,
          ) ||
          input.symbol.length > 60))
    )
      throw Error();
  } catch {
    return NextResponse.json(
      {
        success: false,
        error: "Choose Nifty or Bank Nifty and a listed option contract.",
      },
      { status: 400, headers },
    );
  }
  try {
    const signal = AbortSignal.any([req.signal, AbortSignal.timeout(50000)]);
    const snapshot = await readIndexOptions(
      input.underlying,
      input.expiry,
      input.symbol,
      signal,
    );
    return NextResponse.json({ success: true, snapshot }, { headers });
  } catch (e) {
    const known = e instanceof AngelRequestError;
    return NextResponse.json(
      {
        success: false,
        error: known || e instanceof OptionDataQualityError
          ? e.message
          : "Options data unavailable or the contract changed. Refresh the list; no prices were guessed.",
        retryAfterMs: known ? e.retryAfterMs : 0,
      },
      {
        status: known && (e.kind === "RATE_LIMIT" || e.httpStatus === 429) ? 429 : 503,
        headers: {
          ...headers,
          ...(known && e.retryAfterMs > 0 ? { "Retry-After": String(Math.ceil(e.retryAfterMs / 1000)) } : {}),
        },
      },
    );
  }
}

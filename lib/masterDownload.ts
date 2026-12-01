import { createHash } from "node:crypto";
import type { MasterProvenance } from "./masterProvenance";
export async function downloadMaster(source: string) {
  const r = await fetch(source, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok)
    throw Error(
      "Current instrument master refresh failed. New plans are blocked.",
    );
  const text = await r.text(),
    fetchedAt = new Date().toISOString();
  const provenance: MasterProvenance = {
    fetchedAt,
    source,
    contentHash: createHash("sha256").update(text).digest("hex"),
    ...(r.headers.get("last-modified")
      ? { publicationTime: r.headers.get("last-modified")! }
      : {}),
    ...(r.headers.get("etag") ? { version: r.headers.get("etag")! } : {}),
    exchangeVerified: false,
    verification:
      "Provider metadata only. Fetch date/hash are not exchange verification. Lot/tick/freeze values retain provider units; independent current exchange comparison pending.",
  };
  return { rows: JSON.parse(text), provenance };
}

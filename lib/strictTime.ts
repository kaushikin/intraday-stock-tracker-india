// Explicit Angel formats. Unzoned values are exchange-local IST, never browser-local.
export function realDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const [y, m, d] = value.split("-").map(Number);
  return (
    y >= 1900 &&
    y <= 2200 &&
    m >= 1 &&
    m <= 12 &&
    d >= 1 &&
    d <= new Date(Date.UTC(y, m, 0)).getUTCDate()
  );
}
export function exchangeTimestamp(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  let s = value.trim();
  const named = /^(\d{2})-([A-Za-z]{3})-(\d{4}) (\d{2}:\d{2}:\d{2})$/.exec(s);
  const numeric = /^(\d{2})-(\d{2})-(\d{4}) (\d{2}:\d{2}:\d{2})$/.exec(s);
  if (named) {
    const month =
      [
        "jan",
        "feb",
        "mar",
        "apr",
        "may",
        "jun",
        "jul",
        "aug",
        "sep",
        "oct",
        "nov",
        "dec",
      ].indexOf(named[2].toLowerCase()) + 1;
    if (!month) return undefined;
    s = `${named[3]}-${String(month).padStart(2, "0")}-${named[1]}T${named[4]}`;
  } else if (numeric)
    s = `${numeric[3]}-${numeric[2]}-${numeric[1]}T${numeric[4]}`;
  const m =
    /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(
      s,
    );
  if (
    !m ||
    !realDate(m[1]) ||
    Number(m[2]) > 23 ||
    Number(m[3]) > 59 ||
    Number(m[4] || 0) > 59
  )
    return undefined;
  const zone = m[6] || "+05:30";
  if (zone !== "Z") {
    const z = zone.replace(":", "");
    const h = Number(z.slice(1, 3)),
      min = Number(z.slice(3, 5));
    if (h > 14 || min > 59 || (h === 14 && min !== 0)) return undefined;
  }
  const t = Date.parse(
    `${m[1]}T${m[2]}:${m[3]}:${m[4] || "00"}.${(m[5] || "0").padEnd(3, "0")}${zone}`,
  );
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
}
export function timestampProblem(
  value: unknown,
  label: string,
  now: Date,
  maxAge = 30000,
) {
  if (value === undefined || value === null || value === "")
    return `${label} timestamp missing.`;
  const normalized = exchangeTimestamp(value);
  if (!normalized) return `${label} timestamp invalid.`;
  const t = Date.parse(normalized),
    age = now.getTime() - t;
  if (age < -5000)
    return `${label} clock is more than 5 seconds in the future.`;
  if (age > maxAge)
    return `${label} is stale (${Math.floor(age / 1000)} seconds old).`;
  return null;
}

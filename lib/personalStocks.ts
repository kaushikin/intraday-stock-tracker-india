export type PersonalStock = { symbol: string; quantity?: number; averagePrice?: number };
export type PersonalBook = { version: 1; revision: string; updatedAt: string | null; items: PersonalStock[] };
export const emptyPersonalBook = (): PersonalBook => ({ version: 1, revision: 'empty', updatedAt: null, items: [] });
export function personalItems(raw: unknown): PersonalStock[] {
  if (!Array.isArray(raw) || raw.length > 50) throw Error('Use at most 50 personal shares.');
  const items = raw.map(r => {
    if (!r || typeof r.symbol !== 'string' || !/^[A-Z0-9][A-Z0-9&.-]{0,29}$/.test(r.symbol) || ['NIFTY','BANKNIFTY'].includes(r.symbol)) throw Error('Enter a valid NSE cash symbol.');
    const holding = r.quantity !== undefined || r.averagePrice !== undefined;
    if (holding && (!Number.isSafeInteger(r.quantity) || r.quantity < 1 || r.quantity > 100000 || typeof r.averagePrice !== 'number' || !Number.isFinite(r.averagePrice) || r.averagePrice <= 0 || r.averagePrice > 10000000)) throw Error('Holdings need whole-share quantity and a positive average price; leave both empty for a watchlist share.');
    return { symbol: r.symbol, ...(holding ? { quantity: r.quantity, averagePrice: r.averagePrice } : {}) };
  });
  if (new Set(items.map(r=>r.symbol)).size !== items.length) throw Error('Duplicate share: edit its existing row.');
  return items;
}
export function personalBook(raw: unknown): PersonalBook {
  const b = raw as PersonalBook;
  if (!b || b.version !== 1 || typeof b.revision !== 'string' || !/^(empty|[a-f0-9-]{36})$/.test(b.revision) ||
    (b.updatedAt !== null && (typeof b.updatedAt !== 'string' || !Number.isFinite(Date.parse(b.updatedAt))))) throw Error('Personal list is unreadable. Existing data has not been replaced.');
  return { version: 1, revision: b.revision, updatedAt: b.updatedAt, items: personalItems(b.items) };
}

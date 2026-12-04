// Server-only account storage. Distinct namespace; never reads/writes journals or rate-limit keys.
import { createHash, randomUUID } from 'node:crypto';
import { alertRedis, type AlertRedis } from './goldPetalAlertStore';
import { emptyPersonalBook, personalBook, personalItems } from './personalStocks';
export class PersonalConflict extends Error {}
export function personalStoreKey() {
  const client = process.env.ANGEL_CLIENT_CODE?.trim().toUpperCase();
  if (!client) throw Error('Personal stock storage is unavailable.');
  return 'niftydesk:personal-stocks:v1:' + createHash('sha256').update(client).digest('hex');
}
export const PERSONAL_CAS = `local raw=redis.call('GET',KEYS[1]); local revision='empty'; if raw then revision=cjson.decode(raw).revision end; if revision~=ARGV[1] then return 0 end; redis.call('SET',KEYS[1],ARGV[2]); return 1`;
export function createPersonalStore(redis: AlertRedis = alertRedis, key = personalStoreKey) {
  return {
    async read() { const raw = await redis(['GET', key()]); return raw === null ? emptyPersonalBook() : personalBook(JSON.parse(raw)); },
    async write(items: unknown, expectedRevision: string) {
      const normalized = personalItems(items);
      if (!/^(empty|[a-f0-9-]{36})$/.test(expectedRevision || '')) throw Error('Reload the personal list before saving.');
      const book = { version: 1 as const, revision: randomUUID(), updatedAt: new Date().toISOString(), items: normalized };
      if (await redis(['EVAL', PERSONAL_CAS, 1, key(), expectedRevision, JSON.stringify(book)]) !== 1) throw new PersonalConflict('The list changed on another device. Reload it before editing; no data was overwritten.');
      return book;
    },
  };
}
export const personalStore = createPersonalStore();

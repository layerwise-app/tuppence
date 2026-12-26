import { env } from 'cloudflare:workers';
import { sql } from 'drizzle-orm';
import { limits } from '~/config/tuppence';
import { db } from '~/db';
import { rateLimits } from '~/db/schema';

export type RateAction = keyof typeof limits.rates;

async function hashKey(action: string, who: string): Promise<string> {
  const encoder = new TextEncoder();
  const secret = env.BETTER_AUTH_SECRET || 'tuppence-local-preview';
  const key = await crypto.subtle.importKey('raw', encoder.encode(`rate:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signed = await crypto.subtle.sign('HMAC', key, encoder.encode(`${action}:${who}`));
  return Array.from(new Uint8Array(signed), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Counts 1 try and says whether it is allowed. The count and the check are 1
 * statement, so tries at the same moment can't slip past it.
 */
export async function takeTry(action: RateAction, who: string, now = Date.now()): Promise<{ ok: boolean; retryIn: number }> {
  const { tries, seconds } = limits.rates[action];
  const key = await hashKey(action, who);
  const reset = now + seconds * 1000;
  const [row] = await db
    .insert(rateLimits)
    .values({ key, count: 1, resetAt: reset })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`CASE WHEN ${rateLimits.resetAt} <= ${now} THEN 1 ELSE ${rateLimits.count} + 1 END`,
        resetAt: sql`CASE WHEN ${rateLimits.resetAt} <= ${now} THEN ${reset} ELSE ${rateLimits.resetAt} END`
      }
    })
    .returning({ count: rateLimits.count, resetAt: rateLimits.resetAt });
  // Old counters are of no use to anyone, so clear them now and then.
  if (Math.random() < 0.02) await db.delete(rateLimits).where(sql`${rateLimits.resetAt} < ${now}`);
  return { ok: row!.count <= tries, retryIn: Math.max(1, Math.ceil((row!.resetAt - now) / 1000)) };
}

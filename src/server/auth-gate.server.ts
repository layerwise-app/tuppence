import { auth } from '~/lib/auth';
import { takeTry, type RateAction } from './rate-limit.server';

/**
 * The only sign-in endpoints this app uses, with their limits. Everything
 * else Better Auth offers, such as its admin routes, stays closed.
 */
const open: Record<string, { method: 'GET' | 'POST'; rate?: RateAction; perEmail?: RateAction }> = {
  '/get-session': { method: 'GET' },
  '/sign-out': { method: 'POST' },
  '/sign-up/email': { method: 'POST', rate: 'signUp' },
  '/sign-in/email': { method: 'POST', rate: 'signIn', perEmail: 'signIn' },
  '/change-password': { method: 'POST', rate: 'check' },
  '/email-otp/send-verification-otp': { method: 'POST', rate: 'code', perEmail: 'code' },
  '/email-otp/verify-email': { method: 'POST', rate: 'check', perEmail: 'check' },
  '/email-otp/request-password-reset': { method: 'POST', rate: 'code', perEmail: 'code' },
  '/email-otp/reset-password': { method: 'POST', rate: 'check', perEmail: 'check' }
};

const reply = (status: number, code: string, message: string, headers?: HeadersInit) =>
  Response.json({ code, message }, { status, headers });

function wait(seconds: number): string {
  if (seconds < 90) return '1 minute';
  if (seconds < 3600) return `${Math.ceil(seconds / 60)} minutes`;
  return seconds < 5400 ? '1 hour' : `${Math.round(seconds / 3600)} hours`;
}

export async function handleAuth(request: Request): Promise<Response> {
  const path = new URL(request.url).pathname.replace(/^\/api\/auth/, '').replace(/\/$/, '');
  const route = Object.hasOwn(open, path) ? open[path] : undefined;
  if (!route || route.method !== request.method) return reply(404, 'NOT_FOUND', 'Not found');

  if (route.rate || path === '/email-otp/send-verification-otp') {
    const body = (await request.clone().json().catch(() => null)) as { email?: unknown; type?: unknown } | null;
    // Codes confirm an address or reset a password. They never sign anyone in.
    if (path === '/email-otp/send-verification-otp' && body?.type !== 'email-verification')
      return reply(400, 'BAD_REQUEST', 'Bad request');
    const address = request.headers.get('cf-connecting-ip') ?? 'local';
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase().slice(0, 254) : '';
    const tries = [await takeTry(route.rate!, `ip:${address}`)];
    if (route.perEmail && email) tries.push(await takeTry(route.perEmail, `email:${path}:${email}`));
    const blocked = tries.find((t) => !t.ok);
    if (blocked)
      return reply(429, 'TOO_MANY_TRIES', `Too many tries. Wait ${wait(blocked.retryIn)} and try again.`, { 'retry-after': String(blocked.retryIn) });
  }
  return auth.handler(request);
}

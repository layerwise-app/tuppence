import { createMiddleware, createServerFn } from '@tanstack/react-start';
import { getRequest, getRequestHeaders } from '@tanstack/react-start/server';
import { auth } from '~/lib/auth';

/** Who is signed in, or null. */
export const getAuthSession = createServerFn({ method: 'GET' }).handler(
  async () => {
    const session = await auth.api.getSession({ headers: getRequestHeaders() });
    if (!session) return null;
    const { id, name, email, emailVerified } = session.user;
    return { user: { id, name, email, emailVerified } };
  }
);

/**
 * Puts the signed-in user on `context`. Every function that touches money
 * uses it, and none of them accepts a user ID from the browser.
 */
export const authMiddleware = createMiddleware({ type: 'function' }).server(
  async ({ next }) => {
    const request = getRequest();
    // The session cookie also travels with requests from other sites, so only
    // take requests that this site's own pages made.
    const origin = request.headers.get('origin');
    const site = request.headers.get('sec-fetch-site');
    const host = request.headers.get('host') ?? new URL(request.url).host;
    if ((origin && new URL(origin).host !== host) || (site && site !== 'same-origin'))
      throw new Error('Unauthorized');
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) throw new Error('Unauthorized');
    return next({ context: { userId: session.user.id } });
  }
);

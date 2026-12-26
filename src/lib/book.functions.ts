import { createServerFn } from '@tanstack/react-start';
import { getRequestHeaders } from '@tanstack/react-start/server';
import { auth } from '~/lib/auth';
import { authMiddleware } from '~/lib/auth.functions';
import { claimBook, eraseUser, finishClaim, pullRows, pushRows, type PullInput, type PushInput } from '~/server/book.server';
import { takeTry } from '~/server/rate-limit.server';

// Input is checked inside each `book.server.ts` function, on the server.

export const pushChanges = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: PushInput) => input)
  .handler(({ data, context }) => pushRows(context.userId, data));

export const pullChanges = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: PullInput) => input)
  .handler(async ({ data, context }) => JSON.stringify(await pullRows(context.userId, data)));

export const claimAlbum = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: { bookId: string }) => input)
  .handler(({ data, context }) => claimBook(context.userId, data));

export const finishAlbumClaim = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: { bookId: string }) => input)
  .handler(({ data, context }) => finishClaim(context.userId, data));

export const deleteAccount = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((input: { password: string }) => input)
  .handler(async ({ data, context }): Promise<{ ok: boolean; message: string }> => {
    const tries = await takeTry('check', `delete:${context.userId}`);
    if (!tries.ok) return { ok: false, message: 'Too many tries. Wait 15 minutes and try again.' };
    if (typeof data?.password !== 'string' || data.password.length > 256) return { ok: false, message: 'Type your password.' };
    try {
      await auth.api.verifyPassword({ body: { password: data.password }, headers: getRequestHeaders() });
    } catch {
      return { ok: false, message: "That password isn't right." };
    }
    await eraseUser(context.userId);
    return { ok: true, message: '' };
  });

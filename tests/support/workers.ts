import { d1 } from './d1';

/** Stands in for `cloudflare:workers` in tests. */
export const env = { DB: d1(), BETTER_AUTH_SECRET: 'test-secret', BETTER_AUTH_URL: '', AUTH_EMAIL_URL: '' };

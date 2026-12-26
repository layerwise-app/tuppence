import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text
} from 'drizzle-orm/sqlite-core';

// Better Auth tables. After adding an auth plugin, run
// `pnpm run auth:generate --yes`, copy only its new tables and columns from the
// generated `auth-schema.ts` into this section, then delete that file.

export const user = sqliteTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' })
    .notNull()
    .default(false),
  image: text('image'),
  createdAt: integer('created_at', { mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date()),
  role: text('role'),
  banned: integer('banned', { mode: 'boolean' }).default(false),
  banReason: text('ban_reason'),
  banExpires: integer('ban_expires', { mode: 'timestamp' })
});

export const session = sqliteTable('session', {
  id: text('id').primaryKey(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  token: text('token').notNull().unique(),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  impersonatedBy: text('impersonated_by')
});

export const account = sqliteTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: integer('access_token_expires_at', {
    mode: 'timestamp'
  }),
  refreshTokenExpiresAt: integer('refresh_token_expires_at', {
    mode: 'timestamp'
  }),
  scope: text('scope'),
  password: text('password'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
});

export const verification = sqliteTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  ),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  )
});

// ----------------------------------------------------------------- Tuppence
//
// Every row belongs to 1 user: the primary key is (user_id, id), so the same
// ID in 2 albums is 2 rows, and 1 person's row can't be reached from another
// account. `rev` is the album's change number, used to fetch only what's new.
// A removed row keeps only its ID, so other devices learn that it is gone.
// `src/lib/model.ts` lists the same columns with their limits.

const mine = {
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  id: text('id').notNull(),
  rev: integer('rev').notNull(),
  updatedAt: integer('updated_at').notNull(),
  deleted: integer('deleted', { mode: 'boolean' }).notNull().default(false)
};

/** 1 per user: the change number, and which browser album moved in. */
export const books = sqliteTable('books', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  rev: integer('rev').notNull().default(0),
  /** The browser album that moved into this account, and when it finished. */
  movedFrom: text('moved_from'),
  movedAt: integer('moved_at'),
  /** NOT NULL on purpose: writing NULL here cancels a batch over a limit. */
  accountCount: integer('account_count').notNull().default(0),
  transactionCount: integer('transaction_count').notNull().default(0)
});

export const accounts = sqliteTable(
  'accounts',
  {
    ...mine,
    name: text('name').notNull(),
    type: text('type').notNull(),
    currency: text('currency').notNull(),
    opening: integer('opening').notNull(),
    counted: integer('counted', { mode: 'boolean' }).notNull()
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    index('accounts_rev_idx').on(t.userId, t.rev)
  ]
);

export const transactions = sqliteTable(
  'transactions',
  {
    ...mine,
    accountId: text('account_id').notNull(),
    date: text('date').notNull(),
    /** Smallest unit of the account's currency. Below 0 is money out. */
    amount: integer('amount').notNull(),
    merchant: text('merchant').notNull(),
    raw: text('raw').notNull(),
    categoryId: text('category_id').notNull(),
    note: text('note').notNull(),
    kind: text('kind').notNull(),
    subscriptionId: text('subscription_id'),
    billId: text('bill_id'),
    importId: text('import_id'),
    splits: text('splits', { mode: 'json' })
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    index('transactions_rev_idx').on(t.userId, t.rev),
    index('transactions_live_idx').on(t.userId, t.deleted)
  ]
);

export const subscriptions = sqliteTable(
  'subscriptions',
  {
    ...mine,
    name: text('name').notNull(),
    merchantKey: text('merchant_key').notNull(),
    kind: text('kind').notNull(),
    picture: text('picture').notNull(),
    price: integer('price').notNull(),
    currency: text('currency').notNull(),
    interval: text('interval').notNull(),
    anchor: integer('anchor').notNull(),
    nextDate: text('next_date').notNull(),
    startDate: text('start_date').notNull(),
    trialEnds: text('trial_ends'),
    categoryId: text('category_id').notNull(),
    note: text('note').notNull(),
    cancelUrl: text('cancel_url').notNull(),
    status: text('status').notNull(),
    canceledOn: text('canceled_on'),
    lastUsed: text('last_used'),
    accountId: text('account_id'),
    why: text('why').notNull(),
    importId: text('import_id')
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    index('subscriptions_rev_idx').on(t.userId, t.rev)
  ]
);

export const priceChanges = sqliteTable(
  'price_changes',
  {
    ...mine,
    subscriptionId: text('subscription_id').notNull(),
    date: text('date').notNull(),
    before: integer('before').notNull(),
    after: integer('after').notNull()
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    index('price_changes_rev_idx').on(t.userId, t.rev)
  ]
);

export const bills = sqliteTable(
  'bills',
  {
    ...mine,
    name: text('name').notNull(),
    merchantKey: text('merchant_key').notNull(),
    amount: integer('amount').notNull(),
    currency: text('currency').notNull(),
    interval: text('interval').notNull(),
    anchor: integer('anchor').notNull(),
    nextDate: text('next_date').notNull(),
    categoryId: text('category_id').notNull(),
    accountId: text('account_id'),
    type: text('type').notNull(),
    note: text('note').notNull(),
    importId: text('import_id')
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    index('bills_rev_idx').on(t.userId, t.rev)
  ]
);

export const incomes = sqliteTable(
  'incomes',
  {
    ...mine,
    name: text('name').notNull(),
    merchantKey: text('merchant_key').notNull(),
    amount: integer('amount').notNull(),
    currency: text('currency').notNull(),
    interval: text('interval').notNull(),
    anchor: integer('anchor').notNull(),
    nextDate: text('next_date').notNull(),
    accountId: text('account_id')
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    index('incomes_rev_idx').on(t.userId, t.rev)
  ]
);

export const categories = sqliteTable(
  'categories',
  {
    ...mine,
    name: text('name').notNull(),
    kind: text('kind').notNull(),
    position: integer('position').notNull()
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    index('categories_rev_idx').on(t.userId, t.rev)
  ]
);

export const rules = sqliteTable(
  'rules',
  {
    ...mine,
    type: text('type').notNull(),
    match: text('match').notNull(),
    value: text('value').notNull(),
    categoryId: text('category_id'),
    enabled: integer('enabled', { mode: 'boolean' }).notNull()
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    index('rules_rev_idx').on(t.userId, t.rev)
  ]
);

export const imports = sqliteTable(
  'imports',
  {
    ...mine,
    fileName: text('file_name').notNull(),
    accountId: text('account_id').notNull(),
    date: text('date').notNull(),
    bytes: integer('bytes').notNull(),
    rows: integer('rows').notNull(),
    added: integer('added').notNull(),
    skipped: integer('skipped').notNull(),
    signature: text('signature').notNull(),
    mapping: text('mapping').notNull()
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    index('imports_rev_idx').on(t.userId, t.rev)
  ]
);

export const settings = sqliteTable(
  'settings',
  {
    ...mine,
    ownerName: text('owner_name').notNull(),
    homeCurrency: text('home_currency').notNull(),
    keep: integer('keep').notNull(),
    rates: text('rates', { mode: 'json' }).notNull()
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] })]
);

/**
 * Tries per window. `key` is a keyed hash of the action and the address or
 * user, so no IP address or email is ever stored here.
 */
export const rateLimits = sqliteTable(
  'rate_limits',
  {
    key: text('key').primaryKey(),
    count: integer('count').notNull(),
    resetAt: integer('reset_at').notNull()
  },
  (t) => [index('rate_limits_reset_idx').on(t.resetAt)]
);

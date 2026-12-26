<a href="https://layerwise.app"><img src="https://layerwise.app/powered-by.png" alt="Powered by Layerwise" width="174" height="28" /></a>

# Tuppence

A private app for 1 person's money. It shows what every subscription costs,
which bills are coming, and what is safe to spend before the next payday.

It opens on a sample album: 14 months of made-up transactions of Noor
Whitfield, a fictional physical therapist in Asheville, North Carolina. Nobody
needs an account. Everything is kept in the browser until a person signs up,
and then the same album syncs between their devices.

## Commands

```bash
pnpm dev            # run it locally (Layerwise runs this for you)
pnpm test           # 144 tests: money, dates, CSV files, imports, sync, permissions
pnpm lint
pnpm check-types
pnpm build
pnpm theme          # after changing colors, fonts, or radii
pnpm db:generate --name <change>   # after changing src/db/schema.ts
pnpm db:migrate
```

## Change something

Nearly everything lives in 1 typed file, **`src/config/tuppence.ts`**: limits,
currencies, colors, fonts, categories, the 40 kinds of subscription, the name
rules, and the sample album.

### Replace a piece of sample data

1. Open `src/config/tuppence.ts` and find `export const sample`.
2. Change a line. For a subscription, `name` is what people see, `raw` is what
   the bank prints, `kind` picks the picture and category, and `price` is a
   whole number in cents, so `1_799` is $17.99. `was` is an earlier price.
   Names that differ from the bank's text get a name rule by themselves.
3. Save, and open the app. An untouched sample is built again with your change.
   If you edited the sample in this browser, go to Settings, Start over, and
   press **Reset the sample**.

The change shows up in the album, on Home, in Transactions, in Months, and in
exports. The opening balance is worked out again, so `checking.safeToday` is
always what Home shows as safe to spend, and the balances still add up.
Dates count back from today, so the sample never gets old.

### Change the look

Edit `theme` in the same file and run `pnpm theme`. It writes
`src/styles/design-system.css`; don't edit that one by hand. Layout and
components are in `src/styles/album.css`.

### Change a stamp's picture

Pictures are drawn in code in `src/components/album/pictures.ts`. Each one is a
few gray shapes, and `engrave.ts` cuts them into lines that swell and thin.

## How it works

| Where                       | What                                                             |
| --------------------------- | ---------------------------------------------------------------- |
| `src/lib/`                  | Money, calendar dates, CSV reading, finding what repeats, safe to spend |
| `src/workers/`              | Reads bank files off the main thread                             |
| `src/store/`                | The open album: saving in the browser, undo, and sync            |
| `src/server/`               | The database side: limits, sync, rate limits, and sign-in gate   |
| `src/lib/book.functions.ts` | The only functions the browser can call. All take the user from the session |
| `src/components/album/`     | Stamps, postmark, payday line, and forms                         |
| `public/sw.js`              | Keeps the app itself on the device for offline visits            |

- **Amounts** are whole numbers in the smallest unit of their currency. There
  are no decimals anywhere, and currencies are never added without a rate the
  person typed.
- **Dates** are plain calendar dates such as `2026-05-14`. A bill on the 31st
  lands on the last day of a short month.
- **Safe to spend** is the money in counted accounts, minus card debt, minus
  what is due before payday, minus the amount to keep.
- **Importing** gives each row an ID made from its account, date, amount, text,
  and place among equal rows of that day. The same file twice changes nothing,
  and 2 equal coffees on 1 day stay 2.
- **Bank files** are read in the browser and never uploaded. Only the rows are
  saved, and only when a person has an account. The server checks the row
  limits and the file size the browser reports.
- **Sync** sends changes in batches that are safe to repeat. The newest change
  to a row wins, and removed rows are emptied on the server.
- **Reminders** come from Home and from the calendar file in Settings.
- **Privacy**: no amounts, names, or bank text go into logs, analytics, page
  addresses, error messages, or emails. Rate limits store a keyed hash instead
  of an IP address.

## Email

The app sends 2 emails, both with a 6-digit code: one confirms an address, one
resets a password. In the local preview they land in Email → Local.

## Fonts, pictures, and sound

All fonts are under the SIL Open Font License 1.1 (copies in `LICENSES/`), served from
this app:

| Font                                                               | Used for                      | By                       |
| ------------------------------------------------------------------ | ----------------------------- | ------------------------ |
| [Chonburi](https://fonts.google.com/specimen/Chonburi)             | Headings and large amounts    | Cadson Demak             |
| [Diplomata SC](https://fonts.google.com/specimen/Diplomata+SC)     | The name and stamp lettering  | Eduardo Tunni            |
| [Libre Franklin](https://fonts.google.com/specimen/Libre+Franklin) | Everything else               | Impallari Type           |

The engravings, perforations, guilloche patterns, postmark, and logo are
original and drawn in code. The thump of the postmark is made with Web Audio.
There are no photos: an app for someone's own money has no place for one.

## Publishing

Layerwise applies the migrations in `drizzle/` when the app is published. After
connecting a custom domain, set `site.url` in `src/lib/site.ts`. Secrets
(`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `AUTH_EMAIL_URL`) come from the
Worker environment.

import { createFileRoute, Link } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { CurrencySelect, INTERVALS } from '~/components/album/forms';
import { MailSort } from '~/components/album/MailSort';
import { Shell } from '~/components/album/Shell';
import { everyWords, MiniStamp, Stamp } from '~/components/album/stamp';
import { Amt, AmtText, Field, NumberButton, PageHead, Section, useBehind } from '~/components/album/ui';
import { limits, type Currency } from '~/config/tuppence';
import type { Mapping, ReadResult } from '~/lib/csv';
import { longDate, mediumDate, plural } from '~/lib/dates';
import { guessKind, type Found } from '~/lib/detect';
import { accountForFile, changesForPlan, changesToUndoImport, practiceFile, whyFound, type Plan } from '~/lib/importer';
import { newId, type Account, type Change, type Import, type Subscription } from '~/lib/model';
import { parseAmount } from '~/lib/money';
import { LimitError } from '~/store/album';
import { useAlbum, useClient } from '~/store/client';
import { seo } from '~/utils/seo';
import type { Answer, Ask } from '~/workers/import.worker';

export const Route = createFileRoute('/import')({
  head: () => seo({ title: 'Import a bank file | Tuppence', noindex: true }),
  component: () => <Shell><ImportPage /></Shell>
});

/** 1 question, 1 answer, off the main thread. */
class Reader {
  private worker = new Worker(new URL('../workers/import.worker.ts', import.meta.url), { type: 'module' });
  private line: Promise<unknown> = Promise.resolve();
  ask<T extends Answer['type']>(ask: Ask & { type: T }, transfer: Transferable[] = []): Promise<Extract<Answer, { type: T }>> {
    const run = () =>
      new Promise<Extract<Answer, { type: T }>>((resolve, reject) => {
        this.worker.onmessage = ({ data }: MessageEvent<Answer>) => (data.type === 'error' ? reject(new Error(data.message)) : resolve(data as Extract<Answer, { type: T }>));
        this.worker.onerror = () => reject(new Error("This file couldn't be read."));
        this.worker.postMessage(ask, transfer);
      });
    const next = this.line.then(run, run);
    this.line = next.catch(() => {});
    return next;
  }
  close() { this.worker.terminate(); }
}

type Opened = { name: string; bytes: number; mapping: Mapping; signature: string; unsure: string[]; remembered: boolean; head: string[][]; read: ReadResult; rowCount: number };
type Sorted = { plan: Plan; bad: ReadResult['bad']; account: Account; isNew: boolean; importId: string; total: number };
type Step = { at: 'start' } | { at: 'reading' } | { at: 'check' } | { at: 'sorted'; sorted: Sorted } | { at: 'done'; record: Import; stamps: number; ms: number };

const NEW = 'new';

function ImportPage() {
  const { album, book, today } = useAlbum();
  const client = useClient();
  const reader = useRef<Reader | null>(null);
  const [step, setStep] = useState<Step>({ at: 'start' });
  const [error, setError] = useState('');
  const [over, setOver] = useState(false);
  const [paste, setPaste] = useState('');
  const [opened, setOpened] = useState<Opened | null>(null);
  const accounts = [...book.accounts.values()];
  // Nothing is picked until a file is open, so the choice always comes from the album as it is then.
  const [picked, setPicked] = useState<string | null>(null);
  const accountId = picked ?? accountForFile(book) ?? NEW;
  const [fresh, setFresh] = useState({ name: '', type: 'checking' as Account['type'], currency: (book.settings.get('settings')?.homeCurrency ?? 'USD') as Currency, balance: '' });
  const currency = book.accounts.get(accountId)?.currency ?? fresh.currency;

  useEffect(() => () => reader.current?.close(), []);
  const read = () => (reader.current ??= new Reader());

  const open = useCallback(async (name: string, bytes: ArrayBuffer) => {
    setError('');
    if (bytes.byteLength > limits.fileBytes) return setError(`This file is ${(bytes.byteLength / 1048576).toFixed(1)} MB. The limit is 5 MB, so export a shorter period.`);
    setStep({ at: 'reading' });
    try {
      const size = bytes.byteLength;
      const { book } = album.state;
      const usual = book.accounts.get(accountForFile(book) ?? '');
      const answer = await read().ask({ type: 'open', bytes, isCard: usual?.type === 'card' }, [bytes]);
      const past = [...book.imports.values()].filter((i) => i.signature === answer.guess.signature).sort((a, b) => b.updatedAt - a.updatedAt)[0];
      const mapping = past ? (JSON.parse(past.mapping) as Mapping) : answer.guess.mapping;
      const from = accountForFile(book, answer.guess.signature) ?? NEW;
      setPicked(from);
      const shown = await read().ask({ type: 'preview', mapping, currency: book.accounts.get(from)?.currency ?? currency });
      setOpened({ name, bytes: size, mapping, signature: answer.guess.signature, unsure: past ? [] : answer.guess.unsure, remembered: !!past, head: shown.head, read: shown.read, rowCount: shown.rowCount });
      setStep({ at: 'check' });
    } catch (e) {
      setError(e instanceof Error ? e.message : "This file couldn't be read.");
      setStep({ at: 'start' });
    }
  }, [album, currency]);

  const correct = async (patch: Partial<Mapping>, money = currency) => {
    if (!opened) return;
    const mapping = { ...opened.mapping, ...patch };
    const shown = await read().ask({ type: 'preview', mapping, currency: money });
    setOpened({ ...opened, mapping, head: shown.head, read: shown.read, rowCount: shown.rowCount });
  };

  const sort = async () => {
    if (!opened) return;
    const isNew = accountId === NEW || !book.accounts.has(accountId);
    if (isNew && !fresh.name.trim()) return setError('Give the new account a name.');
    if (isNew && accounts.length >= limits.accounts) return setError(`An album holds up to ${limits.accounts} accounts.`);
    const typed = fresh.balance.trim() ? parseAmount(fresh.balance, fresh.currency) : null;
    if (isNew && fresh.balance.trim() && typed === null) return setError('Type the balance as a number, such as 1,284.60.');
    setError('');
    setStep({ at: 'reading' });
    try {
      const id = isNew ? newId() : accountId;
      const importId = newId();
      const answer = await read().ask({
        type: 'plan', mapping: opened.mapping, currency,
        input: {
          accountId: id, importId, today, existing: [...book.transactions.values()], rules: [...book.rules.values()],
          subscriptions: [...book.subscriptions.values()].map((s) => ({ id: s.id, merchantKey: s.merchantKey, price: s.price })),
          bills: [...book.bills.values()].map((b) => ({ id: b.id, merchantKey: b.merchantKey, type: b.type })),
          incomes: [...book.incomes.values()].map((i) => ({ merchantKey: i.merchantKey }))
        }
      });
      const { plan } = answer;
      const now = typed === null ? answer.lastBalance : fresh.type === 'card' ? -typed : typed;
      const moved = plan.added.reduce((n, t) => n + t.amount, 0);
      const account: Account = isNew
        ? { id, updatedAt: 0, name: fresh.name.trim(), type: fresh.type, currency: fresh.currency, opening: now === null ? 0 : now - moved, counted: fresh.type !== 'savings' }
        : book.accounts.get(id)!;
      if (book.transactions.size + plan.added.length > limits.transactions) {
        setError(`This file would bring the album over ${limits.transactions.toLocaleString('en-US')} transactions. Import a shorter period.`);
        return setStep({ at: 'check' });
      }
      setStep({ at: 'sorted', sorted: { plan, bad: answer.bad, account, isNew, importId, total: answer.rowCount } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "This file couldn't be read.");
      setStep({ at: 'check' });
    }
  };

  const save = async (sorted: Sorted, yes: Set<string>, no: Set<string>) => {
    if (!opened) return;
    const started = performance.now();
    const { plan, account, importId, isNew } = sorted;
    const record: Import = {
      id: importId, updatedAt: 0, fileName: opened.name.slice(0, 200), accountId: account.id, date: today, bytes: opened.bytes, rows: sorted.total,
      added: plan.added.length, skipped: plan.skipped, signature: opened.signature, mapping: JSON.stringify(opened.mapping)
    };
    const withAccount = isNew ? { ...book, accounts: new Map(book.accounts).set(account.id, account) } : book;
    const changes: Change[] = [...(isNew ? [{ t: 'accounts', id: account.id, row: account } as Change] : []), ...changesForPlan(withAccount, plan, record, yes, no, today)];
    const settings = book.settings.get('settings');
    if (isNew && book.accounts.size === 0 && settings) changes.push({ t: 'settings', id: 'settings', row: { ...settings, homeCurrency: account.currency } });
    try {
      await album.commit(`Imported ${plural(plan.added.length, 'row')}`, changes);
      await client.syncNow();
      setStep({ at: 'done', record, stamps: changes.filter((c) => c.t === 'subscriptions' && c.row?.importId === importId).length, ms: performance.now() - started });
      setPaste('');
    } catch (e) {
      setError(e instanceof LimitError ? e.message : 'Saving did not work. Nothing was changed.');
    }
  };

  const drop = async (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    const file = event.dataTransfer.files[0];
    if (file) await open(file.name, await file.arrayBuffer());
    else { const text = event.dataTransfer.getData('text/plain'); if (text) await open('Dropped rows', new TextEncoder().encode(text).buffer); }
  };

  return (
    <>
      <PageHead title={step.at === 'sorted' ? 'Your rows, sorted' : step.at === 'check' ? 'Does this look right?' : step.at === 'done' ? 'Filed' : 'Import a bank file'}>
        {step.at === 'start' || step.at === 'reading' ? 'Download a CSV file from your bank and drop it here. It is read in this browser and never uploaded as a file.' : null}
        {step.at === 'check' && opened ? <>{opened.name}: {plural(opened.rowCount, 'row')}. {opened.remembered ? 'Read the same way as your last file from this bank.' : 'Check the first rows, and correct anything that was guessed wrong.'}</> : null}
        {step.at === 'sorted' ? 'Nothing is saved yet. Look it over, answer the open questions, and save.' : null}
      </PageHead>
      {error ? <p className='banner banner-alarm' role='alert'>{error}</p> : null}

      {step.at === 'start' || step.at === 'reading' ? (
        <>
          <label className={`drop ${over ? 'drop-over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => void drop(e)} aria-busy={step.at === 'reading' || undefined}>
            <input type='file' accept='.csv,.txt,.tsv,text/csv,text/plain' className='sr-only' disabled={step.at === 'reading'} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void file.arrayBuffer().then((b) => open(file.name, b)); }} />
            <strong>{step.at === 'reading' ? 'Reading the rows' : over ? 'Let go to open it' : 'Drop a CSV file here'}</strong>
            <span className='btn btn-primary' aria-hidden>Choose a file</span>
            <span className='note'>Up to 5 MB. Importing the same file twice never doubles a payment.</span>
          </label>
          <div className='import-ways'>
            <form className='form' onSubmit={(e) => { e.preventDefault(); if (paste.trim()) void open('Pasted rows', new TextEncoder().encode(paste).buffer); }}>
              <Field label='Or paste rows'><textarea className='input paste' rows={4} value={paste} placeholder={'2026-05-14, SQ *BLUE HERON 0921, -4.75'} onChange={(e) => setPaste(e.target.value)} /></Field>
              <button type='submit' className='btn' disabled={!paste.trim() || step.at === 'reading'}>Read these rows</button>
            </form>
            <div>
              <h2 className='small-title'>No file at hand?</h2>
              <p className='note'>Try the import with a practice file: 3 months from a made-up bank, with 2 new subscriptions and 2 questions for you.</p>
              <button type='button' className='btn' style={{ marginTop: 12 }} disabled={step.at === 'reading'} onClick={() => void open('practice-file.csv', new TextEncoder().encode(practiceFile(today)).buffer)}>Use a practice file</button>
            </div>
          </div>
          <PastImports />
        </>
      ) : null}

      {step.at === 'check' && opened ? (
        <Check
          opened={opened} currency={currency} correct={(p) => void correct(p)}
          account={
            <>
              <Field label='Which account is this file from?'>
                <select className='input' value={book.accounts.has(accountId) ? accountId : NEW} onChange={(e) => { setPicked(e.target.value); void correct({}, book.accounts.get(e.target.value)?.currency ?? fresh.currency); }}>
                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  <option value={NEW}>A new account</option>
                </select>
              </Field>
              {!book.accounts.has(accountId) ? (
                <>
                  <Field label='Its name'><input className='input' value={fresh.name} maxLength={60} placeholder='Everyday checking' onChange={(e) => setFresh({ ...fresh, name: e.target.value })} /></Field>
                  <Field label='Type'><select className='input' value={fresh.type} onChange={(e) => setFresh({ ...fresh, type: e.target.value as Account['type'] })}><option value='checking'>Checking</option><option value='card'>Credit card</option><option value='savings'>Savings</option><option value='cash'>Cash</option></select></Field>
                  <Field label='Currency'><CurrencySelect value={fresh.currency} onChange={(c) => { setFresh({ ...fresh, currency: c }); void correct({}, c); }} /></Field>
                  <Field label={fresh.type === 'card' ? 'Owed on it now' : 'Balance now'} hint='Needed for safe to spend. You can set it later.'><input className='input num amt' inputMode='decimal' value={fresh.balance} placeholder={opened.mapping.balance === null ? '0.00' : 'Taken from the file'} onChange={(e) => setFresh({ ...fresh, balance: e.target.value })} /></Field>
                </>
              ) : null}
            </>
          }
          actions={<><button type='button' className='btn btn-primary' disabled={!opened.rowCount} onClick={() => void sort()}>Sort {plural(opened.rowCount, 'row')}</button><button type='button' className='btn' onClick={() => { setStep({ at: 'start' }); setError(''); }}>Use another file</button></>}
        />
      ) : null}

      {step.at === 'sorted' ? <SortedView key={step.sorted.importId} sorted={step.sorted} onSave={save} onBack={() => setStep({ at: 'check' })} /> : null}

      {step.at === 'done' ? (
        <div className='done'>
          <p className='lede'>{plural(step.record.added, 'new row')} saved{step.stamps ? <>, and {plural(step.stamps, 'new stamp')} in the album</> : null}. {step.record.skipped ? `${plural(step.record.skipped, 'row')} were here already and stayed as they were.` : ''}</p>
          <div className='row-actions'>
            <Link to='/' className='btn btn-primary'>See what is safe to spend</Link>
            <Link to='/album' className='btn'>Open the album</Link>
            <button type='button' className='btn' onClick={() => setStep({ at: 'start' })}>Import another file</button>
          </div>
          <PastImports />
        </div>
      ) : null}
    </>
  );
}

function Check({ opened, correct, account, actions, currency }: { opened: Opened; correct: (patch: Partial<Mapping>) => void; account: React.ReactNode; actions: React.ReactNode; currency: Currency }) {
  const { mapping, head, read, unsure } = opened;
  const names = mapping.header >= 0 ? (head[mapping.header] ?? []) : [];
  const first = head[mapping.header + 1] ?? head[0] ?? [];
  const width = Math.max(...head.map((r) => r.length), 1);
  const options = Array.from({ length: width }, (_, i) => <option key={i} value={i}>{names[i]?.trim() || `Column ${i + 1}`}{first[i] ? `, such as ${first[i]!.trim().slice(0, 18)}` : ''}</option>);
  const column = (value: number | null) => (value === null ? '' : String(value));
  const num = (v: string) => (v === '' ? null : Number(v));
  const separate = mapping.debit !== null || mapping.credit !== null;
  return (
    <div className='check-grid'>
      <div>
        <h2 className='small-title'>As Tuppence reads it</h2>
        <div className='table-wrap'>
          <table className='preview'>
            <thead><tr><th>Date</th><th>Description</th><th className='num'>Amount</th></tr></thead>
            <tbody>{read.rows.map((r) => <tr key={r.line}><td>{mediumDate(r.date)}</td><td>{r.raw}</td><td className='num'><Amt value={r.amount} currency={currency} plus /></td></tr>)}</tbody>
          </table>
        </div>
        {!read.rows.length ? <p className='field-error'>No rows could be read this way. Pick other columns below.</p> : null}
        {read.bad.length ? <p className='note'>{plural(read.bad.length, 'row')} will be left out: line {read.bad.slice(0, 5).map((b) => b.line).join(', ')}.</p> : null}
        <h2 className='small-title' style={{ marginTop: 24 }}>How the file is laid out</h2>
        <div className='guess-grid'>
          <Field label='Date'><select className='input' value={mapping.date} onChange={(e) => correct({ date: Number(e.target.value) })}>{options}</select></Field>
          <Field label='Date order' hint={unsure.includes('dateOrder') ? <strong className='unsure'>A guess. Please check it.</strong> : undefined}>
            <select className='input' value={mapping.dateOrder} onChange={(e) => correct({ dateOrder: e.target.value as Mapping['dateOrder'] })}><option value='mdy'>Month first, 5/14/2026</option><option value='dmy'>Day first, 14/5/2026</option><option value='ymd'>Year first, 2026-05-14</option></select>
          </Field>
          <Field label='Description'><select className='input' value={mapping.description[0] ?? 0} onChange={(e) => correct({ description: [Number(e.target.value)] })}>{options}</select></Field>
          <Field label='Second description'><select className='input' value={mapping.description[1] ?? ''} onChange={(e) => correct({ description: [mapping.description[0] ?? 0, ...(e.target.value === '' ? [] : [Number(e.target.value)])] })}><option value=''>None</option>{options}</select></Field>
          <Field label='Amounts are in'><select className='input' value={separate ? '2' : '1'} onChange={(e) => correct(e.target.value === '2' ? { amount: null, side: null, debit: mapping.amount ?? 0, credit: Math.min(width - 1, (mapping.amount ?? 0) + 1), flip: false } : { amount: mapping.debit ?? 0, debit: null, credit: null })}><option value='1'>1 column</option><option value='2'>2 columns, out and in</option></select></Field>
          {separate ? (
            <>
              <Field label='Money out'><select className='input' value={column(mapping.debit)} onChange={(e) => correct({ debit: num(e.target.value) })}>{options}</select></Field>
              <Field label='Money in'><select className='input' value={column(mapping.credit)} onChange={(e) => correct({ credit: num(e.target.value) })}>{options}</select></Field>
            </>
          ) : (
            <>
              <Field label='Amount'><select className='input' value={column(mapping.amount)} onChange={(e) => correct({ amount: num(e.target.value) })}>{options}</select></Field>
              <Field label='Money out has' hint={unsure.includes('flip') ? <strong className='unsure'>A guess. Please check it.</strong> : undefined}><select className='input' value={mapping.flip ? 'plus' : 'minus'} onChange={(e) => correct({ flip: e.target.value === 'plus', side: null })}><option value='minus'>A minus sign</option><option value='plus'>No sign, as on cards</option></select></Field>
            </>
          )}
          <Field label='Decimals'><select className='input' value={mapping.decimal} onChange={(e) => correct({ decimal: e.target.value as Mapping['decimal'] })}><option value='.'>Point, 1,284.60</option><option value=','>Comma, 1.284,60</option></select></Field>
          <Field label='Cells are split by'><select className='input' value={mapping.delimiter} onChange={(e) => correct({ delimiter: e.target.value as Mapping['delimiter'] })}><option value=','>Commas</option><option value=';'>Semicolons</option><option value={'\t'}>Tabs</option><option value='|'>Bars</option></select></Field>
          <Field label='Names of the columns'><select className='input' value={mapping.header} onChange={(e) => correct({ header: Number(e.target.value) })}><option value={-1}>There are none</option>{head.slice(0, 8).map((r, i) => <option key={i} value={i}>In row {i + 1}: {r.join(' ').slice(0, 26)}</option>)}</select></Field>
        </div>
      </div>
      <div className='check-account form'>
        {account}
        <div className='row-actions' style={{ marginTop: 4 }}>{actions}</div>
      </div>
    </div>
  );
}

function asStamp(found: Found, currency: Currency): Subscription {
  const kind = guessKind(found.name, found.categoryId);
  return {
    id: found.key, updatedAt: 0, name: found.name, merchantKey: found.key, kind: kind.id, picture: kind.picture, price: found.price, currency, interval: found.interval,
    anchor: found.anchor, nextDate: found.lastDate, startDate: found.firstDate, trialEnds: null, categoryId: found.categoryId, note: '', cancelUrl: '', status: 'active',
    canceledOn: null, lastUsed: null, accountId: null, why: '', importId: null
  };
}

function SortedView({ sorted, onSave, onBack }: { sorted: Sorted; onSave: (sorted: Sorted, yes: Set<string>, no: Set<string>) => Promise<void>; onBack: () => void }) {
  const { plan, bad, account, total } = sorted;
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const stamps = plan.found.filter((f) => f.type === 'subscription');
  const bills = plan.found.filter((f) => f.type === 'bill');
  const holes = useMemo(() => {
    const repeats = new Set(plan.found.flatMap((f) => f.payments));
    const asked = new Set(plan.asks.flatMap((f) => f.payments));
    const count = { spend: 0, income: 0, moved: 0, repeat: 0, ask: 0 };
    for (const tx of plan.added)
      count[tx.kind !== 'normal' ? 'moved' : tx.amount > 0 ? 'income' : asked.has(tx.id) ? 'ask' : repeats.has(tx.id) || tx.subscriptionId || tx.billId ? 'repeat' : 'spend']++;
    return [
      { id: 'spend', label: 'Everyday', count: count.spend }, { id: 'repeat', label: 'Repeating', count: count.repeat }, { id: 'ask', label: 'To ask you', count: count.ask },
      { id: 'income', label: 'Money in', count: count.income }, { id: 'moved', label: 'Transfers and refunds', count: count.moved }, { id: 'old', label: 'Here already', count: plan.skipped }
    ];
  }, [plan]);
  const open = plan.asks.filter((a) => !(a.key in answers)).length;
  const save = async () => {
    setSaving(true);
    const yes = new Set(Object.keys(answers).filter((k) => answers[k]));
    const no = new Set(Object.keys(answers).filter((k) => !answers[k]));
    await onSave(sorted, yes, no);
    setSaving(false);
  };
  return (
    <>
      <MailSort holes={holes} total={total} />
      {stamps.length ? (
        <Section title={plural(stamps.length, 'new stamp')} note='These repeat clearly. Take one out if it is not a subscription.'>
          <ul className='new-stamps'>
            {stamps.map((f, i) => (
              <li key={f.key} className={answers[f.key] === false ? 'is-out' : ''} style={{ animationDelay: `${900 + i * 90}ms` }}>
                <Stamp sub={asStamp(f, account.currency)} scale={118} />
                <strong>{f.name}</strong>
                <span className='note'><AmtText>{whyFound(f, account.currency)}</AmtText></span>
                <Payments found={f} plan={plan} currency={account.currency} />
                <button type='button' className='link' onClick={() => setAnswers(({ [f.key]: was, ...rest }) => (was === false ? rest : { ...rest, [f.key]: false }))}>{answers[f.key] === false ? 'Put it back' : 'Not a subscription'}</button>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {plan.asks.length ? (
        <Section title={plural(plan.asks.length, 'question')} className='asks' note='These came more than once, but too few times to be sure.'>
          <ul className='plain-list'>
            {plan.asks.map((f) => (
              <li key={f.key} className='ask'>
                <MiniStamp picture={guessKind(f.name, f.categoryId).picture} size={54} />
                <div>
                  <h3>Is {f.name} a {f.type === 'bill' ? 'regular bill' : 'subscription'}?</h3>
                  <p className='note'><AmtText>{whyFound(f, account.currency)}</AmtText> <Payments found={f} plan={plan} currency={account.currency} /></p>
                </div>
                <div className='choices' role='group' aria-label={`${f.name}, ${everyWords(f.interval)}`}>
                  <button type='button' aria-pressed={answers[f.key] === true} onClick={() => setAnswers({ ...answers, [f.key]: true })}>Yes</button>
                  <button type='button' aria-pressed={answers[f.key] === false} onClick={() => setAnswers({ ...answers, [f.key]: false })}>No</button>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {bills.length || plan.income ? (
        <Section title='Bills and pay' note='These go on the line until payday, not in the album.'>
          <ul className='plain-list'>
            {bills.map((f) => <li key={f.key} className='behind-row'><span className='date'>{INTERVALS.find(([v]) => v === f.interval)?.[1]}</span><span>{f.name}</span><Amt value={f.price} currency={account.currency} /></li>)}
            {plan.income ? <li className='behind-row'><span className='date'>{INTERVALS.find(([v]) => v === plan.income?.interval)?.[1]}</span><span>{plan.income.name}, your pay</span><Amt value={plan.income.amount} currency={account.currency} plus /></li> : null}
          </ul>
        </Section>
      ) : null}
      {bad.length ? <p className='note' style={{ marginTop: 18 }}>{plural(bad.length, 'row')} had no date or no amount and {bad.length === 1 ? 'is' : 'are'} left out.</p> : null}
      <div className='save-bar'>
        <button type='button' className='btn btn-primary' disabled={saving} onClick={() => void save()}>{saving ? 'Saving' : plan.added.length ? `Save ${plural(plan.added.length, 'row')} to ${account.name}` : 'Nothing new to save'}</button>
        <button type='button' className='btn' disabled={saving} onClick={onBack}>Go back</button>
        {open ? <span className='note'>{plural(open, 'question')} still open. You can answer later: they come back with your next file.</span> : null}
      </div>
    </>
  );
}

function Payments({ found, plan, currency }: { found: Found; plan: Plan; currency: Currency }) {
  const { book } = useAlbum();
  const [open, setOpen] = useState(false);
  const list = useMemo(() => { const added = new Map(plan.added.map((t) => [t.id, t])); return found.payments.map((id) => added.get(id) ?? book.transactions.get(id)).filter((t) => t !== undefined).reverse(); }, [found, plan, book.transactions]);
  return (
    <>
      <button type='button' className='link' aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide the payments' : 'See the payments'}</button>
      {open ? <span className='payments'>{list.slice(0, 14).map((t) => <span key={t.id}>{mediumDate(t.date)} <Amt value={t.amount} currency={currency} /></span>)}</span> : null}
    </>
  );
}

function PastImports() {
  const { album, book } = useAlbum();
  const behind = useBehind();
  const list = [...book.imports.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  if (!list.length) return null;
  return (
    <Section title='Files you brought in' className='past'>
      <ul className='plain-list'>
        {list.map((i) => (
          <li key={i.id} className='past-row'>
            <span><strong>{i.fileName}</strong><small>{longDate(i.date)}, {book.accounts.get(i.accountId)?.name ?? 'an account that is gone'}</small></span>
            <NumberButton onClick={() => behind({ title: i.fileName, ids: [...book.transactions.values()].filter((t) => t.importId === i.id).map((t) => t.id) })}>{plural(i.added, 'new row')}</NumberButton>
            <button type='button' className='btn' onClick={() => void album.commit(`Took back ${i.fileName}`, changesToUndoImport(book, i.id))}>Undo this import</button>
          </li>
        ))}
      </ul>
    </Section>
  );
}


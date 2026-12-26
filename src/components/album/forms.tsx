import { useId, useMemo, useState, type FormEvent } from 'react';
import { currencies, kinds, type Currency } from '~/config/tuppence';
import { addMonths, dayOfMonth, isDay, type Day } from '~/lib/dates';
import { merchantKey, newId, type Account, type Bill, type Book, type Change, type Interval, type Subscription } from '~/lib/model';
import { parseAmount, toDecimal } from '~/lib/money';
import { step } from '~/lib/schedule';
import { useAlbum } from '~/store/client';
import { LimitError } from '~/store/album';
import { MiniStamp } from './stamp';
import { Field, Modal } from './ui';

export const INTERVALS: [Interval, string][] = [
  ['weekly', 'Every week'], ['biweekly', 'Every 2 weeks'], ['semimonthly', 'Twice a month'], ['monthly', 'Every month'],
  ['quarterly', 'Every 3 months'], ['yearly', 'Every year'], ['once', 'Only once']
];
const SUB_INTERVALS = INTERVALS.filter(([v]) => ['weekly', 'monthly', 'quarterly', 'yearly'].includes(v));

export function CategorySelect({ value, onChange, label, all, className }: { value: string; onChange: (id: string) => void; label?: string; all?: boolean; className?: string }) {
  const { book } = useAlbum();
  const list = [...book.categories.values()].sort((a, b) => a.position - b.position);
  return (
    <select className={className ?? 'input'} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {all ? <option value=''>All categories</option> : null}
      {!all && !book.categories.has(value) ? <option value={value}>No category</option> : null}
      {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  );
}

export function CurrencySelect({ value, onChange }: { value: Currency; onChange: (c: Currency) => void }) {
  return (
    <select className='input' value={value} onChange={(e) => onChange(e.target.value as Currency)}>
      {Object.entries(currencies).map(([code, c]) => <option key={code} value={code}>{code}, {c.name}</option>)}
    </select>
  );
}

const homeOf = (book: Book): Currency => book.settings.get('settings')?.homeCurrency ?? 'USD';

/** Name, amount, and date for a bill or a plan. */
export function BillForm({ bill, onDone }: { bill: Bill | null; onDone: () => void }) {
  const { album, book, today } = useAlbum();
  const currency = bill?.currency ?? homeOf(book);
  const [name, setName] = useState(bill?.name ?? '');
  const [amount, setAmount] = useState(bill ? toDecimal(bill.amount, currency) : '');
  const [date, setDate] = useState<Day>(bill?.nextDate ?? today);
  const [interval, setInterval] = useState<Interval>(bill?.interval ?? 'monthly');
  const [tried, setTried] = useState(false);
  const value = parseAmount(amount, currency);
  const good = name.trim() && value !== null && value > 0 && isDay(date);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (!good) return;
    const id = bill?.id ?? newId();
    const row: Bill = {
      id, updatedAt: 0, name: name.trim(), merchantKey: bill?.merchantKey ?? merchantKey(name), amount: value, currency, interval,
      anchor: bill && date === bill.nextDate ? bill.anchor : dayOfMonth(date), nextDate: date, categoryId: bill?.categoryId ?? 'home',
      accountId: bill?.accountId ?? null, type: bill?.type ?? 'bill', note: bill?.note ?? '', importId: bill?.importId ?? null
    };
    void album.commit(bill ? `Changed ${row.name}` : `Added ${row.name}`, [{ t: 'bills', id, row }]);
    onDone();
  };
  return (
    <form className='form' onSubmit={submit} noValidate>
      <Field label='Name' error={tried && !name.trim() ? 'Give it a name.' : undefined}><input className='input' value={name} maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} /></Field>
      <div className='form-pair'>
        <Field label={`Amount in ${currency}`} error={tried && !(value !== null && value > 0) ? 'Type an amount above 0.' : undefined}><input className='input num amt' inputMode='decimal' value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label='Next date' error={tried && !isDay(date) ? 'Pick a date.' : undefined}><input className='input' type='date' value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      <Field label='Repeats'>
        <select className='input' value={interval} onChange={(e) => setInterval(e.target.value as Interval)}>{INTERVALS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </Field>
      <div className='row-actions'>
        <button type='submit' className='btn btn-primary'>{bill ? 'Save' : 'Add bill'}</button>
        {bill ? <button type='button' className='btn btn-danger' onClick={() => { void album.commit(`Removed ${bill.name}`, [{ t: 'bills', id: bill.id, row: null }]); onDone(); }}>Remove</button> : null}
      </div>
    </form>
  );
}

/** Payday: what comes in, how often, and when next. */
export function IncomeForm({ onDone }: { onDone?: () => void }) {
  const { album, book, today } = useAlbum();
  const old = [...book.incomes.values()][0] ?? null;
  const currency = old?.currency ?? homeOf(book);
  const [name, setName] = useState(old?.name ?? 'Pay');
  const [amount, setAmount] = useState(old ? toDecimal(old.amount, currency) : '');
  const [date, setDate] = useState<Day>(old?.nextDate ?? '');
  const [interval, setInterval] = useState<Interval>(old?.interval ?? 'biweekly');
  const [tried, setTried] = useState(false);
  const value = amount.trim() ? parseAmount(amount, currency) : 0;
  const good = isDay(date) && value !== null && value >= 0;
  return (
    <form
      className='form' noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!good) return;
        const id = old?.id ?? newId();
        void album.commit('Changed payday', [{
          t: 'incomes', id,
          row: { id, updatedAt: 0, name: name.trim() || 'Pay', merchantKey: old && old.name === name ? old.merchantKey : merchantKey(name || 'Pay'), amount: Math.abs(value), currency, interval, anchor: dayOfMonth(date), nextDate: date, accountId: old?.accountId ?? null }
        }]);
        onDone?.();
      }}
    >
      <div className='form-pair'>
        <Field label='Next payday' error={tried && !isDay(date) ? 'Pick the date of your next pay.' : undefined}><input className='input' type='date' min={today} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label='Repeats'><select className='input' value={interval} onChange={(e) => setInterval(e.target.value as Interval)}>{INTERVALS.filter(([v]) => ['weekly', 'biweekly', 'semimonthly', 'monthly'].includes(v)).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
      </div>
      <div className='form-pair'>
        <Field label='From'><input className='input' value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={`Usual amount in ${currency}`} error={tried && value === null ? 'Type a number, or leave it empty.' : undefined}><input className='input num amt' inputMode='decimal' value={amount} placeholder='Optional' onChange={(e) => setAmount(e.target.value)} /></Field>
      </div>
      <button type='submit' className='btn btn-primary'>Save payday</button>
    </form>
  );
}

/** Add a subscription by hand: pick a kind, type a price, done. */
export function AddStamp({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (id: string) => void }) {
  return (
    <Modal open={open} onClose={onClose} title='Add a stamp' wide>
      <AddStampForm onAdded={(id) => { onClose(); onAdded(id); }} />
    </Modal>
  );
}

function AddStampForm({ onAdded }: { onAdded: (id: string) => void }) {
  const { album, book, today } = useAlbum();
  const list = useId();
  const [currency, setCurrency] = useState(homeOf(book));
  const [search, setSearch] = useState('');
  const [kindId, setKindId] = useState('video');
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [interval, setInterval] = useState<Interval>('monthly');
  const [next, setNext] = useState<Day>(addMonths(today, 1));
  const [trial, setTrial] = useState(false);
  const [dated, setDated] = useState(false);
  const [tried, setTried] = useState(false);
  const kind = kinds.find((k) => k.id === kindId)!;
  const shown = useMemo(() => {
    const words = search.trim().toLowerCase();
    return words ? kinds.filter((k) => k.name.toLowerCase().includes(words) || k.words.includes(words)) : kinds;
  }, [search]);
  const value = parseAmount(price, currency);
  const good = value !== null && value > 0 && isDay(next);
  const pick = (id: string) => {
    const k = kinds.find((x) => x.id === id)!;
    setKindId(id);
    setInterval(k.interval);
    if (!dated) setNext(step(today, k.interval, dayOfMonth(today)));
  };
  return (
    <form
      className='form' noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!good) return;
        const id = newId();
        const title = name.trim() || kind.name;
        const row: Subscription = {
          id, updatedAt: 0, name: title, merchantKey: merchantKey(title), kind: kind.id, picture: kind.picture, price: value, currency, interval,
          anchor: dayOfMonth(next), nextDate: next, startDate: today, trialEnds: trial ? next : null, categoryId: kind.category, note: '', cancelUrl: '',
          status: trial ? 'trial' : 'active', canceledOn: null, lastUsed: null, accountId: null, why: '', importId: null
        };
        void album.commit(`Added ${title}`, [{ t: 'subscriptions', id, row }]);
        onAdded(id);
      }}
    >
      <Field label='What kind of service is it?'><input className='input' type='search' value={search} placeholder='Search 40 kinds, such as music or gym' autoFocus aria-controls={list} onChange={(e) => { setSearch(e.target.value); const words = e.target.value.trim().toLowerCase(); const first = words && kinds.find((k) => k.name.toLowerCase().includes(words) || k.words.includes(words)); if (first) pick(first.id); }} /></Field>
      <div className='kinds' id={list} role='radiogroup' aria-label='Kind of service'>
        {shown.map((k) => (
          <label key={k.id} className='kind'>
            <input type='radio' name='kind' value={k.id} checked={k.id === kindId} onChange={() => pick(k.id)} />
            <MiniStamp picture={k.picture} size={44} />
            <span>{k.name}</span>
          </label>
        ))}
        {shown.length === 0 ? <p className='note'>No kind matches. Pick any picture and type your own name below.</p> : null}
      </div>
      <div className='form-pair form-3'>
        <Field label='Price' error={tried && !(value !== null && value > 0) ? 'Type a price above 0.' : undefined}><input className='input num amt' inputMode='decimal' value={price} placeholder='9.99' onChange={(e) => setPrice(e.target.value)} /></Field>
        <Field label='Name'><input className='input' value={name} maxLength={80} placeholder={kind.name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label='Repeats'><select className='input' value={interval} onChange={(e) => { const v = e.target.value as Interval; setInterval(v); if (!dated) setNext(step(today, v, dayOfMonth(today))); }}>{SUB_INTERVALS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
      </div>
      <div className='form-pair form-3'>
        <Field label={trial ? 'Trial ends' : 'Next payment'}><input className='input' type='date' value={next} onChange={(e) => { setDated(true); setNext(e.target.value); }} /></Field>
        <Field label='Currency'><CurrencySelect value={currency} onChange={setCurrency} /></Field>
        <label className='check'><input type='checkbox' checked={trial} onChange={(e) => setTrial(e.target.checked)} /> It is a free trial</label>
      </div>
      <button type='submit' className='btn btn-primary'>Add to the album</button>
    </form>
  );
}

const TYPES: [Account['type'], string][] = [['checking', 'Checking'], ['card', 'Credit card'], ['savings', 'Savings'], ['cash', 'Cash']];

/** A new account, or changes to one. The balance now sets the opening one. */
export function AccountForm({ account, balance, onDone }: { account: Account | null; balance: number; onDone: (id: string) => void }) {
  const { album, book } = useAlbum();
  const [name, setName] = useState(account?.name ?? '');
  const [type, setType] = useState<Account['type']>(account?.type ?? 'checking');
  const [currency, setCurrency] = useState<Currency>(account?.currency ?? homeOf(book));
  const isCard = type === 'card';
  const [amount, setAmount] = useState(account ? toDecimal(isCard ? -balance : balance, account.currency) : '');
  const [counted, setCounted] = useState(account?.counted ?? true);
  const [error, setError] = useState('');
  const used = account ? [...book.transactions.values()].some((tx) => tx.accountId === account.id) : false;
  return (
    <form
      className='form' noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const value = amount.trim() ? parseAmount(amount, currency) : 0;
        if (!name.trim()) return setError('Give the account a name.');
        if (value === null) return setError('Type the balance as a number, such as 1,284.60.');
        const now = isCard ? -value : value;
        const id = account?.id ?? newId();
        const row: Account = { id, updatedAt: 0, name: name.trim(), type, currency, opening: (account?.opening ?? 0) + now - (account ? balance : 0), counted };
        const changes: Change[] = [{ t: 'accounts', id, row }];
        // The first account sets the currency of the totals.
        const settings = book.settings.get('settings');
        if (!account && book.accounts.size === 0 && settings) changes.push({ t: 'settings', id: 'settings', row: { ...settings, homeCurrency: currency } });
        try {
          void album.commit(account ? `Changed ${row.name}` : `Added ${row.name}`, changes);
          onDone(id);
        } catch (e) {
          setError(e instanceof LimitError ? e.message : 'That did not work. Try again.');
        }
      }}
    >
      <Field label='Name'><input className='input' value={name} maxLength={60} autoFocus placeholder='Everyday checking' onChange={(e) => setName(e.target.value)} /></Field>
      <div className='form-pair'>
        <Field label='Type'><select className='input' value={type} onChange={(e) => { const t = e.target.value as Account['type']; setType(t); if (!account) setCounted(t !== 'savings'); }}>{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        <Field label='Currency' hint={used ? 'Set by its transactions.' : undefined}>{used ? <input className='input' value={currency} disabled /> : <CurrencySelect value={currency} onChange={setCurrency} />}</Field>
      </div>
      <Field label={isCard ? 'Owed on it now' : 'Balance now'} hint='Copy it from your bank. Tuppence works backward from here.'><input className='input num amt' inputMode='decimal' value={amount} placeholder='0' onChange={(e) => setAmount(e.target.value)} /></Field>
      <label className='check'><input type='checkbox' checked={counted} onChange={(e) => setCounted(e.target.checked)} /> Count it in safe to spend</label>
      {error ? <p className='field-error' role='alert'>{error}</p> : null}
      <button type='submit' className='btn btn-primary'>{account ? 'Save account' : 'Add account'}</button>
    </form>
  );
}

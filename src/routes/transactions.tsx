import { createFileRoute, Link } from '@tanstack/react-router';
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Shell } from '~/components/album/Shell';
import { CategorySelect } from '~/components/album/forms';
import { Amt, Modal, PageHead } from '~/components/album/ui';
import type { Currency } from '~/config/tuppence';
import { isDay, longMonth, mediumDate, plural } from '~/lib/dates';
import { merchantKey, newId, type Change, type Split, type Transaction } from '~/lib/model';
import { parseAmount, toDecimal } from '~/lib/money';
import { monthsIn } from '~/lib/months';
import { cn } from '~/lib/utils';
import { useAlbum } from '~/store/client';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/transactions')({
  head: () => seo({ title: 'Transactions | Tuppence', noindex: true }),
  component: () => <Shell><TransactionsPage /></Shell>
});

type Filter = { text: string; category: string; account: string; month: string; kind: '' | Transaction['kind'] | 'split' | 'in' };
const EMPTY: Filter = { text: '', category: '', account: '', month: '', kind: '' };

function TransactionsPage() {
  const { album, book } = useAlbum();
  // Filters stay in memory, because page addresses must not hold money data.
  const [filter, setFilter] = useState<Filter>(EMPTY);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [splitting, setSplitting] = useState<string | null>(null);
  const [renamed, setRenamed] = useState<{ tx: Transaction; name: string } | null>(null);
  const last = useRef<number>(-1);
  const search = useRef<HTMLInputElement>(null);
  const text = useDeferredValue(filter.text);

  const sorted = useMemo(
    () => [...book.transactions.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? -1 : 1)),
    [book.transactions]
  );
  const index = useMemo(() => new Map(sorted.map((tx) => [tx.id, `${tx.merchant} ${tx.raw} ${tx.note} ${book.categories.get(tx.categoryId)?.name ?? ''} ${toDecimal(Math.abs(tx.amount), book.accounts.get(tx.accountId)?.currency ?? 'USD')}`.toLowerCase()])), [sorted, book.categories, book.accounts]);
  const rows = useMemo(() => {
    const words = text.toLowerCase().replace(/[$€£¥,]/g, '').split(/\s+/).filter(Boolean);
    return sorted.filter(
      (tx) =>
        (!filter.category || tx.categoryId === filter.category || tx.splits?.some((s) => s.categoryId === filter.category)) &&
        (!filter.account || tx.accountId === filter.account) && (!filter.month || tx.date.startsWith(filter.month)) &&
        (!filter.kind || (filter.kind === 'split' ? tx.splits !== null : filter.kind === 'in' ? tx.amount > 0 : tx.kind === filter.kind)) &&
        words.every((w) => index.get(tx.id)!.includes(w))
    );
  }, [sorted, index, text, filter.category, filter.account, filter.month, filter.kind]);
  const months = useMemo(() => monthsIn(book), [book.transactions]);
  const active = JSON.stringify(filter) !== JSON.stringify(EMPTY);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && !(e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))) { e.preventDefault(); search.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const pick = useCallback((i: number, on: boolean, range: boolean) => {
    const since = range && last.current >= 0 ? last.current : i;
    const [from, to] = [Math.min(i, since), Math.max(i, since)];
    setChosen((old) => {
      const next = new Set(old);
      for (let k = from; k <= to; k++) { const id = rowsRef.current[k]?.id; if (id && on) next.add(id); else if (id) next.delete(id); }
      return next;
    });
    last.current = i;
  }, []);
  const edit = useCallback((tx: Transaction, patch: Partial<Transaction>, label: string) => {
    void album.commit(label, [{ t: 'transactions', id: tx.id, row: { ...tx, ...patch } }], { quiet: 'merchant' in patch });
    if (patch.merchant && merchantKey(patch.merchant) !== merchantKey(tx.merchant)) setRenamed({ tx, name: patch.merchant });
    else if (patch.categoryId) setRenamed({ tx: { ...tx, categoryId: patch.categoryId }, name: tx.merchant });
  }, [album]);
  const split = useCallback((id: string) => setSplitting(id), []);

  const selected = [...chosen].map((id) => book.transactions.get(id)).filter((tx) => tx !== undefined);
  const each = (label: string, patch: (tx: Transaction) => Partial<Transaction> | null) => {
    void album.commit(label, selected.map((tx): Change => { const p = patch(tx); return { t: 'transactions', id: tx.id, row: p && { ...tx, ...p } }; }));
    setChosen(new Set());
  };
  if (!book.transactions.size)
    return (
      <>
        <PageHead title='Transactions'>Every payment in 1 list, once there are some.</PageHead>
        <p className='empty'>Drop in a CSV file from your bank to fill this page. It takes about a minute.</p>
        <Link to='/import' className='btn btn-primary'>Import a file</Link>
      </>
    );
  const splitTx = splitting ? book.transactions.get(splitting) : undefined;
  const totals = new Map<Currency, number>();
  for (const tx of selected) { const c = book.accounts.get(tx.accountId)?.currency ?? 'USD'; totals.set(c, (totals.get(c) ?? 0) + tx.amount); }

  return (
    <>
      <PageHead title='Transactions' aside={<Link to='/import' className='btn'>Import a file</Link>}>
        {active ? `${rows.length.toLocaleString('en-US')} of ${plural(sorted.length, 'transaction')} match.` : `${plural(sorted.length, 'transaction')}. Press a name, a category, or a note to change it.`}
      </PageHead>
      <div className='filters' role='search'>
        <input ref={search} type='search' className='input' aria-label='Search transactions' placeholder='Search a name, a note, or an amount' value={filter.text} onChange={(e) => setFilter({ ...filter, text: e.target.value })} />
        <CategorySelect all label='Category' value={filter.category} onChange={(category) => setFilter({ ...filter, category })} />
        <select className='input' aria-label='Account' value={filter.account} onChange={(e) => setFilter({ ...filter, account: e.target.value })}><option value=''>All accounts</option>{[...book.accounts.values()].map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        <select className='input' aria-label='Month' value={filter.month} onChange={(e) => setFilter({ ...filter, month: e.target.value })}><option value=''>All months</option>{months.map((m) => <option key={m} value={m}>{longMonth(m)}</option>)}</select>
        <select className='input' aria-label='Kind' value={filter.kind} onChange={(e) => setFilter({ ...filter, kind: e.target.value as Filter['kind'] })}><option value=''>All kinds</option><option value='in'>Money in</option><option value='refund'>Refunds</option><option value='transfer'>Transfers</option><option value='split'>Split</option></select>
      </div>
      {renamed ? <SpreadChange key={`${renamed.tx.id}${renamed.name}${renamed.tx.categoryId}`} change={renamed} onDone={() => setRenamed(null)} /> : null}
      {rows.length ? (
        <>
          <div className='tx-head'>
            <input type='checkbox' aria-label={`Select all ${rows.length} shown`} checked={rows.length > 0 && rows.every((tx) => chosen.has(tx.id))} onChange={(e) => setChosen(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} />
            <span>Date</span><span>Name</span><span>Category</span><span className='num'>Amount</span><span />
          </div>
          <List rows={rows} chosen={chosen} pick={pick} edit={edit} split={split} />
        </>
      ) : (
        <div className='empty'><p>Nothing matches these filters.</p><button type='button' className='btn' onClick={() => setFilter(EMPTY)}>Clear the filters</button></div>
      )}
      {selected.length ? (
        <div className='bulk' role='region' aria-label='Selected transactions'>
          <strong>{selected.length.toLocaleString('en-US')} selected, {[...totals].map(([c, n], i) => <span key={c}>{i ? ' and ' : ''}<Amt value={n} currency={c} /></span>)}</strong>
          <div className='bulk-actions'>
            <BulkCategory onPick={(categoryId, name) => each(`Moved ${plural(selected.length, 'transaction')} to ${name}`, () => ({ categoryId, splits: null }))} />
            <button type='button' className='btn' onClick={() => each(`Marked ${plural(selected.length, 'transfer')}`, () => ({ kind: 'transfer' }))}>Transfer</button>
            <button type='button' className='btn' onClick={() => each(`Marked ${plural(selected.length, 'refund')}`, () => ({ kind: 'refund' }))}>Refund</button>
            <button type='button' className='btn' onClick={() => each(`Marked ${plural(selected.length, 'transaction')} as ordinary`, () => ({ kind: 'normal' }))}>Ordinary</button>
            <button type='button' className='btn' onClick={() => each(`Removed ${plural(selected.length, 'transaction')}`, () => null)}>Remove</button>
            <button type='button' className='btn btn-quiet' onClick={() => setChosen(new Set())}>Clear</button>
          </div>
        </div>
      ) : null}
      <Modal open={splitTx !== undefined} onClose={() => setSplitting(null)} title='Split this payment'>{splitTx ? <SplitForm key={splitTx.id} tx={splitTx} onDone={() => setSplitting(null)} /> : null}</Modal>
    </>
  );
}

function BulkCategory({ onPick }: { onPick: (id: string, name: string) => void }) {
  const { book } = useAlbum();
  return (
    <select className='input' aria-label='Move to a category' value='' onChange={(e) => onPick(e.target.value, book.categories.get(e.target.value)?.name ?? '')}>
      <option value='' disabled>Move to</option>
      {[...book.categories.values()].sort((a, b) => a.position - b.position).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  );
}

/** After 1 correction, offers the same for the others and for later files. */
function SpreadChange({ change, onDone }: { change: { tx: Transaction; name: string }; onDone: () => void }) {
  const { album, book } = useAlbum();
  const { tx, name } = change;
  const key = merchantKey(tx.merchant);
  const others = useMemo(() => [...book.transactions.values()].filter((t) => t.id !== tx.id && merchantKey(t.merchant) === key && (t.merchant !== name || t.categoryId !== tx.categoryId)), [book.transactions, tx, key, name]);
  const current = book.transactions.get(tx.id);
  if (!current || (others.length === 0 && name === tx.merchant)) return null;
  const isName = name !== tx.merchant;
  const category = book.categories.get(tx.categoryId)?.name ?? '';
  // The part of the bank's text that stays the same from payment to payment.
  const match = tx.raw.replace(/\s+(#\s?\d+|[\d/-]{2,})$/, '').slice(0, 120);
  return (
    <div className='banner' role='status'>
      <p>{isName ? <>{others.length ? <>Use “{name}” for the other {plural(others.length, 'payment')} too, and in later files?</> : <>Use “{name}” in later files too?</>}</> : <>Put the other {plural(others.length, 'payment')} from {tx.merchant} in {category} too?</>}</p>
      <div className='row-actions' style={{ marginTop: 0 }}>
        <button
          type='button' className='btn btn-primary'
          onClick={() => {
            const id = newId();
            const changes: Change[] = [{ t: 'rules', id, row: { id, updatedAt: 0, type: 'rename', match, value: name, categoryId: isName ? null : tx.categoryId, enabled: true } }];
            for (const rule of book.rules.values()) if (rule.type === 'rename' && rule.match.toUpperCase() === match.toUpperCase()) changes.push({ t: 'rules', id: rule.id, row: null });
            for (const t of others) changes.push({ t: 'transactions', id: t.id, row: { ...t, merchant: name, ...(isName ? {} : { categoryId: tx.categoryId }) } });
            // The stamp and the bill keep finding their payments.
            if (isName) {
              for (const s of book.subscriptions.values()) if (s.merchantKey === key) changes.push({ t: 'subscriptions', id: s.id, row: { ...s, merchantKey: merchantKey(name) } });
              for (const b of book.bills.values()) if (b.merchantKey && b.merchantKey === key) changes.push({ t: 'bills', id: b.id, row: { ...b, merchantKey: merchantKey(name) } });
            }
            void album.commit(isName ? `Renamed ${plural(others.length + 1, 'payment')}` : `Moved ${plural(others.length, 'payment')} to ${category}`, changes);
            onDone();
          }}
        >Yes, all of them</button>
        <button type='button' className='btn' onClick={onDone}>Just this one</button>
      </div>
    </div>
  );
}

const useLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect;
type ListProps = { rows: Transaction[]; chosen: ReadonlySet<string>; pick: (i: number, on: boolean, range: boolean) => void; edit: (tx: Transaction, patch: Partial<Transaction>, label: string) => void; split: (id: string) => void };

function List({ rows, chosen, pick, edit, split }: ListProps) {
  const { book } = useAlbum();
  const box = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const [narrow, setNarrow] = useState(false);
  useLayout(() => {
    const measure = () => { setTop((box.current?.getBoundingClientRect().top ?? 0) + window.scrollY); setNarrow(window.innerWidth < 760); };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  });
  const height = narrow ? 76 : 47;
  const list = useWindowVirtualizer({ count: rows.length, estimateSize: () => height, overscan: 14, scrollMargin: top });
  useEffect(() => list.measure(), [height, list]);
  return (
    <div ref={box} className='tx-list' role='list' style={{ height: list.getTotalSize() }}>
      {list.getVirtualItems().map((item) => {
        const tx = rows[item.index]!;
        return (
          <div key={tx.id} role='listitem' className='tx-slot' style={{ height, transform: `translateY(${item.start - top}px)` }}>
            <Row tx={tx} i={item.index} chosen={chosen.has(tx.id)} sameDay={item.index > 0 && rows[item.index - 1]!.date === tx.date} currency={book.accounts.get(tx.accountId)?.currency ?? 'USD'} account={book.accounts.get(tx.accountId)?.name ?? ''} pick={pick} edit={edit} split={split} />
          </div>
        );
      })}
    </div>
  );
}

const Row = memo(function Row({ tx, i, chosen, sameDay, currency, account, pick, edit, split }: { tx: Transaction; i: number; chosen: boolean; sameDay: boolean; currency: Currency; account: string } & Pick<ListProps, 'pick' | 'edit' | 'split'>) {
  const [open, setOpen] = useState<'' | 'name' | 'note' | 'date'>('');
  const save = (field: 'merchant' | 'note', value: string) => {
    setOpen('');
    const clean = value.trim();
    if (field === 'merchant' ? clean && clean !== tx.merchant : clean !== tx.note) edit(tx, { [field]: clean }, field === 'merchant' ? `Renamed ${tx.merchant}` : `Changed the note on ${tx.merchant}`);
  };
  const keys = (field: 'merchant' | 'note') => ({
    onBlur: (e: React.FocusEvent<HTMLInputElement>) => save(field, e.target.value),
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = field === 'merchant' ? tx.merchant : tx.note; e.currentTarget.blur(); } }
  });
  return (
    <div className={cn('tx', chosen && 'tx-chosen', !sameDay && 'tx-newday')}>
      <input type='checkbox' aria-label={`Select ${tx.merchant}, ${mediumDate(tx.date)}`} checked={chosen} onChange={() => {}} onClick={(e) => pick(i, !chosen, e.shiftKey)} />
      {open === 'date'
        ? <input type='date' className='input tx-input tx-date' defaultValue={tx.date} autoFocus aria-label='Date' onBlur={(e) => { setOpen(''); if (isDay(e.target.value) && e.target.value !== tx.date) edit(tx, { date: e.target.value }, `Moved ${tx.merchant} to ${mediumDate(e.target.value)}`); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { if (e.key === 'Escape') e.currentTarget.value = tx.date; e.currentTarget.blur(); } }} />
        : <button type='button' className={cn('tx-date', sameDay && 'soft')} title='Change the date' onClick={() => setOpen('date')}>{mediumDate(tx.date)}</button>}
      <div className='tx-name'>
        {open === 'name'
          ? <input className='input tx-input' defaultValue={tx.merchant} maxLength={120} autoFocus aria-label='Name' {...keys('merchant')} />
          : <button type='button' className='tx-merchant' title={`${tx.raw}, ${account}`} onClick={() => setOpen('name')}>{tx.merchant}</button>}
        {open === 'name' ? null : open === 'note'
          ? <input className='input tx-input' defaultValue={tx.note} maxLength={500} autoFocus aria-label='Note' {...keys('note')} />
          : <button type='button' className={cn('tx-note', !tx.note && 'tx-note-empty')} onClick={() => setOpen('note')}>{tx.note || 'Add a note'}</button>}
      </div>
      {tx.splits
        ? <button type='button' className='tx-split' onClick={() => split(tx.id)}>Split in {tx.splits.length} parts</button>
        : <CategorySelect className='tx-category' label={`Category of ${tx.merchant}`} value={tx.categoryId} onChange={(categoryId) => edit(tx, { categoryId }, `Moved ${tx.merchant}`)} />}
      <span className='tx-amount'>{tx.kind !== 'normal' ? <em>{tx.kind}</em> : null}<Amt value={tx.amount} currency={currency} plus /></span>
      <select className='tx-more' aria-label={`More for ${tx.merchant}`} value='' onChange={(e) => {
        const v = e.target.value;
        if (v === 'split') split(tx.id);
        else if (v === 'remove') pick(i, true, false);
        else edit(tx, { kind: v as Transaction['kind'] }, v === 'normal' ? `Marked ${tx.merchant} as ordinary` : `Marked ${tx.merchant} as a ${v}`);
      }}>
        <option value='' disabled>More</option>
        <option value='split'>{tx.splits ? 'Change the split' : 'Split into parts'}</option>
        {tx.kind !== 'transfer' ? <option value='transfer'>Mark as a transfer</option> : null}
        {tx.kind !== 'refund' ? <option value='refund'>Mark as a refund</option> : null}
        {tx.kind !== 'normal' ? <option value='normal'>Mark as ordinary</option> : null}
        <option value='remove'>Select it</option>
      </select>
    </div>
  );
});

function SplitForm({ tx, onDone }: { tx: Transaction; onDone: () => void }) {
  const { album, book } = useAlbum();
  const currency = book.accounts.get(tx.accountId)?.currency ?? 'USD';
  const sign = tx.amount < 0 ? -1 : 1;
  const whole = Math.abs(tx.amount);
  type Part = { key: string; categoryId: string; text: string; note: string };
  const [parts, setParts] = useState<Part[]>(() =>
    tx.splits
      ? tx.splits.map((s) => ({ key: newId(), categoryId: s.categoryId, text: toDecimal(Math.abs(s.amount), currency), note: s.note }))
      : [{ key: newId(), categoryId: tx.categoryId, text: toDecimal(whole - Math.floor(whole / 2), currency), note: '' }, { key: newId(), categoryId: 'other', text: toDecimal(Math.floor(whole / 2), currency), note: '' }]
  );
  const values = parts.map((p) => parseAmount(p.text, currency));
  const left = whole - values.reduce<number>((n, v) => n + (v ?? 0), 0);
  const good = left === 0 && values.every((v) => v !== null && v > 0);
  const set = (key: string, patch: Partial<Part>) => setParts(parts.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  return (
    <form className='form' noValidate onSubmit={(e) => {
      e.preventDefault();
      if (!good) return;
      const splits: Split[] = parts.map((p, i) => ({ categoryId: p.categoryId, amount: sign * values[i]!, note: p.note }));
      void album.commit(`Split ${tx.merchant}`, [{ t: 'transactions', id: tx.id, row: { ...tx, splits } }]);
      onDone();
    }}>
      <p className='note'>{tx.merchant}, {mediumDate(tx.date)}, <Amt value={tx.amount} currency={currency} /></p>
      {parts.map((p, i) => (
        <div key={p.key} className='split-row'>
          <CategorySelect label={`Category of part ${i + 1}`} value={p.categoryId} onChange={(categoryId) => set(p.key, { categoryId })} />
          <input className='input num amt' inputMode='decimal' aria-label={`Amount of part ${i + 1}`} value={p.text} onChange={(e) => set(p.key, { text: e.target.value })} />
          <button type='button' className='btn btn-quiet' disabled={parts.length <= 2} aria-label={`Remove part ${i + 1}`} onClick={() => setParts(parts.filter((x) => x.key !== p.key))}>Remove</button>
        </div>
      ))}
      <p className={left === 0 ? 'note' : 'field-error'} role='status'>{left === 0 ? 'The parts add up.' : <><Amt value={Math.abs(left)} currency={currency} /> {left > 0 ? 'left to place.' : 'too much.'}</>}</p>
      <div className='row-actions' style={{ marginTop: 0 }}>
        <button type='submit' className='btn btn-primary' disabled={!good}>Save the split</button>
        <button type='button' className='btn' disabled={parts.length >= 20} onClick={() => setParts([...parts, { key: newId(), categoryId: 'other', text: toDecimal(Math.max(0, left), currency), note: '' }])}>Add a part</button>
        {tx.splits ? <button type='button' className='btn' onClick={() => { void album.commit(`Joined ${tx.merchant} again`, [{ t: 'transactions', id: tx.id, row: { ...tx, splits: null } }]); onDone(); }}>Join it again</button> : null}
      </div>
    </form>
  );
}

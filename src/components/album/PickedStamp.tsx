import { Dialog } from 'radix-ui';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { paidAfterCancel, paymentsOf } from '~/lib/changes';
import { dayOfMonth, isDay, longDate, mediumDate, plural, relativeDay } from '~/lib/dates';
import type { Change, Interval, Subscription } from '~/lib/model';
import { parseAmount, toDecimal } from '~/lib/money';
import { ignoreRule } from '~/lib/importer';
import { nextDue, perMonth, perYear, savedInAYear } from '~/lib/schedule';
import { readyThump, thump } from '~/lib/thump';
import { useAlbum } from '~/store/client';
import { CategorySelect, INTERVALS } from './forms';
import { everyWords, Paper, Postmark, StampFront, stampSize } from './stamp';
import { Amt, AmtText, Field, useBehind, useFocusBack } from './ui';

const STRIKE_MS = 190;

/** Counts up to a number, unless the person prefers less motion. */
function useCountUp(target: number, run: boolean, ms = 900): number {
  const [shown, setShown] = useState(target);
  useEffect(() => {
    if (!run || matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(target); return; }
    setShown(0);
    let frame = 0;
    const begin = performance.now() + STRIKE_MS;
    const draw = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - begin) / ms));
      setShown(Math.round(target * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [target, run, ms]);
  return shown;
}

/** A stamp lifted off the page: look at it, turn it over, cancel it. */
export function PickedStamp({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { book } = useAlbum();
  const sub = id ? book.subscriptions.get(id) : undefined;
  // Keep the last one while the dialog closes.
  const last = useRef<Subscription | undefined>(undefined);
  if (sub) last.current = sub;
  const focusBack = useFocusBack(sub !== undefined);
  return (
    <Dialog.Root open={sub !== undefined} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className='overlay overlay-deep' />
        <Dialog.Content className='picked' onCloseAutoFocus={focusBack} aria-describedby={undefined}>
          {last.current ? <Picked key={last.current.id} sub={sub ?? last.current} onClose={onClose} /> : <Dialog.Title>Stamp</Dialog.Title>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Picked({ sub, onClose }: { sub: Subscription; onClose: () => void }) {
  const { album, book, today } = useAlbum();
  const behind = useBehind();
  const [turned, setTurned] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const [struck, setStruck] = useState(0);
  const [editing, setEditing] = useState(false);
  // Once the dialog has finished opening, so neither motion waits.
  useEffect(() => { const timer = setTimeout(readyThump, 320); return () => clearTimeout(timer); }, []);
  const small = typeof window !== 'undefined' && window.innerWidth < 700;
  const size = stampSize(sub.picture, small ? 206 : 300);
  const payments = useMemo(() => paymentsOf(book, sub), [book, sub]);
  const saved = sub.status === 'canceled' ? savedInAYear(sub, today) : 0;
  const counted = useCountUp(saved, struck > 0 && sub.status === 'canceled');
  const late = paidAfterCancel(book, sub);
  const change = (label: string, patch: Partial<Subscription>, options?: { quiet?: boolean }) =>
    album.commit(label, [{ t: 'subscriptions', id: sub.id, row: { ...sub, ...patch } }], options);
  const next = nextDue(sub, today);

  const cancel = () => {
    setTurned(false);
    // On a phone the button is below the stamp, so bring the stamp into view first.
    stage.current?.parentElement?.scrollTo({ top: 0 });
    setStruck((n) => n + 1);
    thump(matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : STRIKE_MS / 1000);
    void change(`Canceled ${sub.name}`, { status: 'canceled', canceledOn: today }, { quiet: true });
  };
  const back = () => {
    setStruck(0);
    void change(`Took back the cancel on ${sub.name}`, { status: sub.trialEnds && sub.trialEnds >= today ? 'trial' : 'active', canceledOn: null }, { quiet: true });
  };

  return (
    <>
      <div className='picked-stage' ref={stage}>
        <div className={`flipper ${turned ? 'is-turned' : ''} ${struck && sub.status === 'canceled' ? 'is-struck' : ''}`} key={struck} style={{ width: size.w, height: size.h } as CSSProperties}>
          <div className='stamp flip-front' style={{ width: size.w, height: size.h }} aria-hidden={turned}>
            <StampFront name={sub.name} picture={sub.picture} price={sub.price} currency={sub.currency} interval={sub.interval} w={size.w} h={size.h} />
            {sub.status === 'canceled' && sub.canceledOn ? <Postmark picture={sub.picture} date={sub.canceledOn} size={Math.min(size.w, size.h) * 0.62} strike={struck > 0} turn={-8 - (sub.name.length % 5) * 4} /> : null}
          </div>
          <div className='stamp flip-back' style={{ width: size.w, height: size.h }} aria-hidden={!turned}>
            <Paper w={size.w} h={size.h} />
            <StampBack sub={sub} payments={payments} />
          </div>
        </div>
        <button type='button' className='btn turn' aria-pressed={turned} onClick={() => setTurned(!turned)}>{turned ? 'Turn back' : 'Turn it over'}</button>
      </div>
      <div className='picked-facts'>
        <div className='modal-head'>
          <Dialog.Title className='modal-title'>{sub.name}</Dialog.Title>
          <Dialog.Close className='btn btn-quiet'>Close</Dialog.Close>
        </div>
        {editing ? (
          <EditStamp sub={sub} onDone={() => setEditing(false)} />
        ) : (
          <>
            {late.length ? (
              <div className='banner banner-alarm' role='alert'>
                <p><Amt value={Math.abs(late[0]!.amount)} currency={sub.currency} /> still went out on {mediumDate(late[0]!.date)}, after you canceled.</p>
                <button type='button' className='btn' onClick={() => behind({ title: sub.name, ids: late.map((t) => t.id) })}>See it</button>
              </div>
            ) : null}
            {sub.status === 'canceled' ? (
              <div className='saved' role='status'>
                <span>{late.length ? 'You would save' : 'You save'}</span>
                <Amt className='saved-number' value={counted} currency={sub.currency} />
                <p>{late.length ? 'over the next 12 months, once the payments stop.' : 'over the next 12 months.'} Canceled on {longDate(sub.canceledOn!)}.</p>
              </div>
            ) : (
              <p className='picked-price'><Amt value={sub.price} currency={sub.currency} /> <span>{everyWords(sub.interval)}</span></p>
            )}
            <dl className='facts'>
              {sub.status !== 'canceled' ? <div><dt>{sub.status === 'trial' ? 'Trial ends' : sub.status === 'paused' ? 'Paused' : 'Next payment'}</dt><dd>{sub.status === 'paused' ? 'No payments expected' : next ? <>{longDate(next)}, {relativeDay(next, today)}</> : 'None'}</dd></div> : null}
              <div><dt>Costs</dt><dd><Amt value={perMonth(sub.price, sub.interval)} currency={sub.currency} /> a month, <Amt value={perYear(sub.price, sub.interval)} currency={sub.currency} /> a year</dd></div>
              <div><dt>Last used</dt><dd>{sub.lastUsed ? <>{longDate(sub.lastUsed)}, {relativeDay(sub.lastUsed, today)}</> : 'Never marked'} {sub.lastUsed !== today && sub.status !== 'canceled' ? <button type='button' className='link' onClick={() => void change(`Marked ${sub.name} as used`, { lastUsed: today })}>I used it today</button> : null}</dd></div>
              <div><dt>Category</dt><dd>{book.categories.get(sub.categoryId)?.name ?? 'None'}</dd></div>
              <div><dt>Payments</dt><dd>{payments.length ? <button type='button' className='link' onClick={() => behind({ title: sub.name, ids: payments.map((t) => t.id) })}>{plural(payments.length, 'payment')} since {mediumDate(sub.startDate)}</button> : 'None in your files yet'}</dd></div>
              {sub.why ? <div><dt>Why it's here</dt><dd><AmtText>{sub.why}</AmtText></dd></div> : null}
              {sub.note ? <div><dt>Note</dt><dd>{sub.note}</dd></div> : null}
              {sub.cancelUrl ? <div><dt>To cancel</dt><dd><a href={sub.cancelUrl} target='_blank' rel='noopener noreferrer'>{sub.cancelUrl.replace(/^https?:\/\//, '')}</a></dd></div> : null}
            </dl>
            <div className='row-actions'>
              {sub.status === 'canceled'
                ? <button type='button' className='btn btn-primary' onClick={back}>Undo the postmark</button>
                : <button type='button' className='btn btn-strike' onClick={cancel}>Canceled</button>}
              {sub.status === 'active' || sub.status === 'paused' ? <button type='button' className='btn' onClick={() => void change(sub.status === 'paused' ? `Started ${sub.name} again` : `Paused ${sub.name}`, sub.status === 'paused' ? { status: 'active', nextDate: next ?? sub.nextDate } : { status: 'paused' })}>{sub.status === 'paused' ? 'Start again' : 'Pause'}</button> : null}
              <button type='button' className='btn' onClick={() => setEditing(true)}>Edit</button>
              <button
                type='button' className='btn btn-quiet'
                onClick={() => {
                  const changes: Change[] = [{ t: 'subscriptions', id: sub.id, row: null }];
                  if (sub.merchantKey) changes.push(ignoreRule(sub.merchantKey));
                  for (const c of book.priceChanges.values()) if (c.subscriptionId === sub.id) changes.push({ t: 'priceChanges', id: c.id, row: null });
                  for (const tx of payments) changes.push({ t: 'transactions', id: tx.id, row: { ...tx, subscriptionId: null } });
                  void album.commit(`Took ${sub.name} out of the album`, changes);
                  onClose();
                }}
              >Not a subscription</button>
            </div>
            {sub.status !== 'canceled' ? <p className='field-hint'>Canceled marks it here. Tell the company first, on its own site.</p> : null}
          </>
        )}
      </div>
    </>
  );
}

/** The back of the stamp: what it cost over time. */
function StampBack({ sub, payments }: { sub: Subscription; payments: { date: string; amount: number }[] }) {
  const { book } = useAlbum();
  const changes = [...book.priceChanges.values()].filter((c) => c.subscriptionId === sub.id).sort((a, b) => (a.date < b.date ? -1 : 1));
  const paid = payments.filter((p) => p.amount < 0);
  const total = paid.reduce((n, p) => n - p.amount, 0);
  const history = [...paid].reverse();
  const high = Math.max(1, ...history.map((p) => -p.amount));
  return (
    <div className='back'>
      <span className='hinge' aria-hidden />
      <p className='back-title'>{sub.name}</p>
      {history.length > 1 ? (
        <svg className='back-chart' viewBox={`0 0 ${history.length * 8} 40`} preserveAspectRatio='none' aria-hidden>
          {history.map((p, i) => <path key={`${p.date}${i}`} d={`M${i * 8 + 4} 40V${40 - (-p.amount / high) * 38}`} className={i > 0 && p.amount !== history[i - 1]!.amount ? 'moved' : undefined} />)}
        </svg>
      ) : null}
      <p>{paid.length ? <>{plural(paid.length, 'payment')}, <Amt value={total} currency={sub.currency} /> in all. First on {mediumDate(history[0]!.date)}.</> : <>No payments yet. Here since {mediumDate(sub.startDate)}.</>}</p>
      {changes.length ? (
        <ul>{changes.map((c) => <li key={c.id}>{mediumDate(c.date)}: <Amt value={c.before} currency={sub.currency} /> to <strong><Amt value={c.after} currency={sub.currency} /></strong></li>)}</ul>
      ) : <p>{paid.length > 1 ? 'The price never moved.' : ''}</p>}
      {sub.note ? <p className='back-note'>{sub.note}</p> : null}
    </div>
  );
}

function EditStamp({ sub, onDone }: { sub: Subscription; onDone: () => void }) {
  const { album } = useAlbum();
  const [draft, setDraft] = useState({ name: sub.name, price: toDecimal(sub.price, sub.currency), interval: sub.interval, nextDate: sub.nextDate, note: sub.note, cancelUrl: sub.cancelUrl, categoryId: sub.categoryId });
  const [tried, setTried] = useState(false);
  const set = (patch: Partial<typeof draft>) => setDraft({ ...draft, ...patch });
  const price = parseAmount(draft.price, sub.currency);
  const url = draft.cancelUrl.trim() && !/^https?:\/\//.test(draft.cancelUrl.trim()) ? `https://${draft.cancelUrl.trim()}` : draft.cancelUrl.trim();
  const urlOk = !url || URL.canParse(url);
  return (
    <form
      className='form' noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!draft.name.trim() || price === null || price < 0 || !isDay(draft.nextDate) || !urlOk) return;
        const moved = draft.nextDate !== sub.nextDate;
        const row: Subscription = {
          ...sub, name: draft.name.trim(), price, interval: draft.interval, nextDate: draft.nextDate, note: draft.note, cancelUrl: url, categoryId: draft.categoryId,
          anchor: moved ? dayOfMonth(draft.nextDate) : sub.anchor, trialEnds: sub.trialEnds && moved ? draft.nextDate : sub.trialEnds
        };
        const changes: Change[] = [{ t: 'subscriptions', id: sub.id, row }];
        if (price !== sub.price && sub.price > 0) {
          const id = crypto.randomUUID();
          const { today } = album.state;
          changes.push({ t: 'priceChanges', id, row: { id, updatedAt: 0, subscriptionId: sub.id, date: today, before: sub.price, after: price } });
        }
        void album.commit(`Changed ${row.name}`, changes);
        onDone();
      }}
    >
      <Field label='Name' error={tried && !draft.name.trim() ? 'Give it a name.' : undefined}><input className='input' value={draft.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} /></Field>
      <div className='form-pair'>
        <Field label={`Price in ${sub.currency}`} error={tried && (price === null || price < 0) ? 'Type a price.' : undefined}><input className='input num amt' inputMode='decimal' value={draft.price} onChange={(e) => set({ price: e.target.value })} /></Field>
        <Field label='Repeats'><select className='input' value={draft.interval} onChange={(e) => set({ interval: e.target.value as Interval })}>{INTERVALS.filter(([v]) => ['weekly', 'monthly', 'quarterly', 'yearly'].includes(v)).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
      </div>
      <div className='form-pair'>
        <Field label='Next date' error={tried && !isDay(draft.nextDate) ? 'Pick a date.' : undefined}><input className='input' type='date' value={draft.nextDate} onChange={(e) => set({ nextDate: e.target.value })} /></Field>
        <Field label='Category'><CategorySelect value={draft.categoryId} onChange={(categoryId) => set({ categoryId })} /></Field>
      </div>
      <Field label='Link for canceling' error={tried && !urlOk ? 'This link does not look right.' : undefined}><input className='input' type='url' value={draft.cancelUrl} maxLength={490} placeholder='https://' onChange={(e) => set({ cancelUrl: e.target.value })} /></Field>
      <Field label='Note'><textarea className='input' rows={2} maxLength={500} value={draft.note} onChange={(e) => set({ note: e.target.value })} /></Field>
      <div className='row-actions'><button type='submit' className='btn btn-primary'>Save</button><button type='button' className='btn' onClick={onDone}>Don't save</button></div>
    </form>
  );
}


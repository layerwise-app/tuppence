import { Dialog } from 'radix-ui';
import { createContext, useContext, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import type { Currency } from '~/config/tuppence';
import { mediumDate } from '~/lib/dates';
import { money } from '~/lib/money';
import { cn } from '~/lib/utils';
import { useAlbum } from '~/store/client';
import { ribbon, rosette } from './guilloche';

/** An amount. The hide button blurs every one of these. */
export function Amt({ value, currency, plus, whole, className }: { value: number; currency: Currency; plus?: boolean; whole?: boolean; className?: string }) {
  return <span className={cn('amt', className)}>{money(value, currency, { plus, whole })}</span>;
}

/** Sentences with amounts in them, such as "always $11.99". */
export function AmtText({ children }: { children: string }) {
  const parts = children.split(/([−+-]?(?:[A-Z]{1,3}\$|[$€£¥₹]|CHF |SEK |R\$)\d[\d,]*(?:\.\d+)?)/);
  return <>{parts.map((part, i) => (i % 2 ? <span key={i} className='amt'>{part}</span> : part))}</>;
}

export function Ribbon({ className }: { className?: string }) {
  const d = useMemo(() => ribbon(600, 14, { waves: 30, threads: 4 }), []);
  return (
    <svg className={cn('ribbon', className)} viewBox='0 0 600 14' preserveAspectRatio='none' aria-hidden>
      <path d={d} fill='none' stroke='currentColor' strokeWidth='0.5' vectorEffect='non-scaling-stroke' />
    </svg>
  );
}

export function Rosette({ size = 80, petals = 14, className }: { size?: number; petals?: number; className?: string }) {
  const d = useMemo(() => rosette(48, { petals, turns: 7 }), [petals]);
  return (
    <svg className={cn('rosette', className)} width={size} height={size} viewBox='-50 -50 100 100' aria-hidden>
      <path d={d} fill='none' stroke='currentColor' strokeWidth='0.5' />
    </svg>
  );
}

export function PageHead({ title, children, aside }: { title: string; children?: ReactNode; aside?: ReactNode }) {
  return (
    <header className='page-head'>
      <div>
        <h1>{title}</h1>
        {children ? <p className='lede'>{children}</p> : null}
      </div>
      {aside ? <div className='page-aside'>{aside}</div> : null}
    </header>
  );
}

export function Section({ title, note, children, className, id }: { title: string; note?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section className={cn('section', className)} id={id} aria-label={title}>
      <h2 className='section-title'><span>{title}</span></h2>
      {note ? <p className='note'>{note}</p> : null}
      {children}
    </section>
  );
}

export function Field({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn('field', className)}>
      <span className='field-label'>{label}</span>
      {children}
      {error ? <span className='field-error' role='alert'>{error}</span> : hint ? <span className='field-hint'>{hint}</span> : null}
    </label>
  );
}

/** Puts the focus back on what opened a dialog, so keyboard use goes on from there. */
export function useFocusBack(open: boolean) {
  const from = useRef<HTMLElement | null>(null);
  const was = useRef(false);
  if (open && !was.current && typeof document !== 'undefined') from.current = document.activeElement as HTMLElement | null;
  was.current = open;
  return (event: Event) => {
    event.preventDefault();
    if (from.current?.isConnected) from.current.focus({ preventScroll: true });
  };
}

export function Modal({ open, onClose, title, children, side, wide, description }: { open: boolean; onClose: () => void; title: string; description?: ReactNode; children: ReactNode; side?: boolean; wide?: boolean }) {
  const focusBack = useFocusBack(open);
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className='overlay' />
        <Dialog.Content onCloseAutoFocus={focusBack} className={cn(side ? 'drawer' : 'modal', wide && 'modal-wide')} {...(description ? {} : { 'aria-describedby': undefined })}>
          <div className='modal-head'>
            <Dialog.Title className='modal-title'>{title}</Dialog.Title>
            <Dialog.Close className='btn btn-quiet'>Close</Dialog.Close>
          </div>
          {description ? <Dialog.Description className='note'>{description}</Dialog.Description> : null}
          <div className='modal-body'>{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Asks before something that is hard to take back. */
export function Confirm({ open, title, children, action, onYes, onClose }: { open: boolean; title: string; children: ReactNode; action: string; onYes: () => void; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <div className='note'>{children}</div>
      <div className='row-actions'>
        <button type='button' className='btn btn-danger' onClick={() => { onYes(); onClose(); }}>{action}</button>
        <button type='button' className='btn' onClick={onClose}>Keep things as they are</button>
      </div>
    </Modal>
  );
}

type Behind = { title: string; note?: ReactNode; ids: string[] };
const BehindContext = createContext<(behind: Behind) => void>(() => {});

/** Every number opens the transactions behind it. */
export const useBehind = () => useContext(BehindContext);

export function BehindProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<Behind | null>(null);
  const [open, setOpen] = useState(false);
  const show = useMemo(() => (next: Behind) => { setShown(next); setOpen(true); }, []);
  return (
    <BehindContext.Provider value={show}>
      {children}
      <Modal side open={open} onClose={() => setOpen(false)} title={shown?.title ?? ''} description={shown?.note}>
        {shown ? <BehindList ids={shown.ids} /> : null}
      </Modal>
    </BehindContext.Provider>
  );
}

function BehindList({ ids }: { ids: string[] }) {
  const { book } = useAlbum();
  const [all, setAll] = useState(false);
  const rows = ids.map((id) => book.transactions.get(id)).filter((tx) => tx !== undefined).sort((a, b) => (a.date < b.date ? 1 : -1));
  if (!rows.length) return <p className='note'>No transactions yet.</p>;
  const totals = new Map<Currency, number>();
  for (const tx of rows) {
    const currency = book.accounts.get(tx.accountId)?.currency ?? 'USD';
    totals.set(currency, (totals.get(currency) ?? 0) + tx.amount);
  }
  const shown = all ? rows : rows.slice(0, 200);
  return (
    <>
      <p className='behind-total'>
        {rows.length.toLocaleString('en-US')} {rows.length === 1 ? 'transaction' : 'transactions'},{' '}
        {[...totals].map(([c, n], i) => <span key={c}>{i ? ' and ' : ''}<Amt value={n} currency={c} /></span>)}
      </p>
      <ul className='plain-list'>
        {shown.map((tx) => (
          <li key={tx.id} className='behind-row'>
            <span className='date'>{mediumDate(tx.date)}</span>
            <span className='who'>{tx.merchant}{tx.kind === 'refund' ? <em> refund</em> : null}</span>
            <Amt className='num' value={tx.amount} currency={book.accounts.get(tx.accountId)?.currency ?? 'USD'} />
          </li>
        ))}
      </ul>
      {rows.length > shown.length ? <button type='button' className='btn' onClick={() => setAll(true)}>Show all {rows.length.toLocaleString('en-US')}</button> : null}
    </>
  );
}

/** A number you can press. */
export function NumberButton({ children, className, ...props }: ComponentProps<'button'>) {
  return <button type='button' className={cn('number-button', className)} {...props}>{children}</button>;
}

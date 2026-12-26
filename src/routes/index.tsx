import { createFileRoute, Link } from '@tanstack/react-router';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { BillForm, IncomeForm } from '~/components/album/forms';
import { PaydayLine, parsePlan, type LineItem } from '~/components/album/PaydayLine';
import { PickedStamp } from '~/components/album/PickedStamp';
import { Shell } from '~/components/album/Shell';
import { MiniStamp } from '~/components/album/stamp';
import { Amt, AmtText, Modal, NumberButton, PageHead, Ribbon, Section, useBehind } from '~/components/album/ui';
import { whatChanged } from '~/lib/changes';
import { addDays, plural, relativeDay, shortWeekdayDate, weekdayDate, type Day } from '~/lib/dates';
import { newId, type Bill, type Change } from '~/lib/model';
import { parseAmount } from '~/lib/money';
import { dueBetween, safeToSpend, type Due, type SafeToSpend } from '~/lib/schedule';
import { site, siteUrl } from '~/lib/site';
import { useAlbum } from '~/store/client';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/')({
  head: () =>
    seo({
      title: 'Tuppence: every subscription, and what is safe to spend',
      description: site.description,
      path: '/',
      jsonLd: {
        '@context': 'https://schema.org', '@type': 'WebApplication', name: site.name, url: siteUrl('/'),
        applicationCategory: 'FinanceApplication', operatingSystem: 'Any', description: site.description
      }
    }),
  component: () => <Shell skeleton={<HomeSkeleton />}><Home /></Shell>
});

function HomeSkeleton() {
  return (
    <div aria-busy='true'>
      <PageHead title='What is safe to spend until payday?'>Tuppence shows what every subscription costs, which bills are coming, and what is left. Opening your album.</PageHead>
      <div className='wait-line' style={{ width: 300, height: 74 }} />
      <div className='wait-line' style={{ width: '100%', height: 300 }} />
    </div>
  );
}

function Home() {
  const { book } = useAlbum();
  if (book.accounts.size === 0) return <FirstSteps />;
  return <><Safe /><div className='home-pair'><Coming /><Changed /></div></>;
}

function FirstSteps() {
  const { album, book } = useAlbum();
  return (
    <>
      <PageHead title='An empty album'>3 steps, about 3 minutes, and you will know what repeats, what went up, and what is left until payday.</PageHead>
      <ol className='steps'>
        <li><h2>Bring in a bank file</h2><p>Download a CSV file from your bank and drop it on the Import page. It is read here, in your browser.</p><Link to='/import' className='btn btn-primary'>Import a file</Link></li>
        <li><h2>Say when you are paid</h2>{book.incomes.size ? <p>Your next payday is set. You can change it in Settings.</p> : <><p>If your file has your pay in it, Tuppence finds this by itself.</p><IncomeForm /></>}</li>
        <li><h2>Look at your stamps</h2><p>Every payment that repeats becomes a stamp. You can add one by hand, too.</p><Link to='/album' className='btn'>Open the album</Link></li>
      </ol>
      <p className='note'>Just looking? <button type='button' className='link' onClick={() => void album.openSample()}>Open the sample album</button></p>
    </>
  );
}

function Safe() {
  const { album, book, today } = useAlbum();
  const behind = useBehind();
  const view = useMemo(() => safeToSpend(book, today), [book, today]);
  const [shown, setShown] = useState(false);
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [editing, setEditing] = useState<Bill | null>(null);
  const [asking, setAsking] = useState(false);
  const plan = useMemo(() => parsePlan(text, today, (a) => parseAmount(a, view.currency)), [text, today, view.currency]);
  const planIn = plan && plan.date < view.payday ? plan : null;

  const items: LineItem[] = useMemo(() => {
    if (!plan) return view.due;
    const ghost: LineItem = { key: 'ghost', id: 'ghost', kind: 'plan', name: plan.name, date: plan.date, late: false, amount: plan.amount, inHome: plan.amount, currency: view.currency, first: true, ghost: true };
    return [...view.due, ghost].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }, [view, plan]);
  const safe = view.safe - (planIn?.amount ?? 0);

  const move = (item: LineItem, to: Day) => {
    const label = `Moved ${item.name} to ${shortWeekdayDate(to)}`;
    const table = item.kind === 'subscription' ? 'subscriptions' : 'bills';
    const row = book[table].get(item.id);
    if (row) void album.commit(label, [{ t: table, id: item.id, row: { ...row, nextDate: to } } as Change]);
  };
  const remove = (item: LineItem) => void album.commit(`Removed ${item.name}`, [{ t: 'bills', id: item.id, row: null }]);
  const open = (item: LineItem) => {
    if (item.kind === 'subscription') setPicked(item.id);
    else setEditing(book.bills.get(item.id) ?? null);
  };
  const keepPlan = () => {
    if (!plan) return;
    const id = newId();
    void album.commit(`Planned ${plan.name}`, [{ t: 'bills', id, row: { id, updatedAt: 0, name: plan.name.slice(0, 80), merchantKey: '', amount: plan.amount, currency: view.currency, interval: 'once', anchor: 1, nextDate: plan.date, categoryId: 'other', accountId: null, type: 'plan', note: '', importId: null } }]);
    setText('');
  };
  const txOf = (accountId: string) => [...book.transactions.values()].filter((t) => t.accountId === accountId).map((t) => t.id);
  const total = view.accounts.some((a) => a.account.type === 'card') ? 'In the bank, after the card' : 'In the bank';
  const allTx = view.accounts.flatMap((a) => txOf(a.account.id));
  const paid = (due: Due) => [...book.transactions.values()].filter((t) => t.subscriptionId === due.id || t.billId === due.id).map((t) => t.id);

  return (
    <section className='safe' aria-label='Safe to spend'>
      <h1>
        {safe < 0 ? 'Short' : 'Safe to spend'} until {view.income ? <button type='button' className='payday-link' onClick={() => setAsking(true)}>{weekdayDate(view.payday)}</button> : <>the next 14 days</>}
      </h1>
      <div className='safe-row'>
        <NumberButton className='safe-number' aria-expanded={shown} aria-controls='sum' onClick={() => setShown(!shown)}>
          <Amt value={safe} currency={view.currency} className={safe < 0 ? 'below' : undefined} />
        </NumberButton>
        <p className='safe-words'>
          {plan
            ? planIn
              ? <>With {plan.name.toLowerCase()} on {shortWeekdayDate(plan.date)}, down from <Amt value={view.safe} currency={view.currency} />.</>
              : <>{plan.name} falls after payday, so nothing changes.</>
            : <SumInWords view={view} />}
          {' '}<button type='button' className='link' aria-expanded={shown} aria-controls='sum' onClick={() => setShown(!shown)}>{shown ? 'Hide the sum' : 'Show the sum'}</button>
        </p>
        <form className='plan' onSubmit={(e) => { e.preventDefault(); keepPlan(); }}>
          <label htmlFor='plan'>Try a plan</label>
          <div className='plan-field'>
            <input id='plan' className='input amt-soft' value={text} placeholder='dinner, 60' autoComplete='off' onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setText(''); }} />
            <button type='submit' className='btn btn-primary' disabled={!plan}>Keep it</button>
          </div>
          <span className='field-hint'>{text && !plan ? 'Type a name, a comma, and an amount.' : 'Add a day if you like: dinner, 60, friday.'}</span>
        </form>
      </div>
      {view.missingRates.length ? <p className='banner banner-alarm'>Money in {view.missingRates.join(' and ')} is left out, because there is no rate for it. <Link to='/settings'>Type a rate in Settings</Link></p> : null}
      {!view.income ? <p className='banner'>Tuppence doesn't know your payday yet, so this looks 14 days ahead. <button type='button' className='btn' onClick={() => setAsking(true)}>Set payday</button></p> : null}

      {shown ? (
        <div className='sum' id='sum'>
          <table className='ledger'>
            <caption className='sr-only'>How the amount is worked out</caption>
            <tbody>
              {view.accounts.map(({ account, balance, inHome }) => (
                <tr key={account.id}>
                  <th scope='row'>{account.name}{account.type === 'card' ? ', owed' : ''}{account.currency !== view.currency ? <> (<Amt value={balance} currency={account.currency} />)</> : null}</th>
                  <td><NumberButton onClick={() => behind({ title: account.name, ids: txOf(account.id), note: <>It opened with <Amt value={account.opening} currency={account.currency} />. With these, it holds <Amt value={balance} currency={account.currency} />.</> })}><Amt value={inHome} currency={view.currency} /></NumberButton></td>
                </tr>
              ))}
              <tr className='ledger-total'><th scope='row'>{total}</th><td><NumberButton onClick={() => behind({ title: total, ids: allTx })}><Amt value={view.balance} currency={view.currency} /></NumberButton></td></tr>
              {view.due.map((due) => (
                <tr key={due.key}>
                  <th scope='row'>{due.name}, <span className='soft'>{due.late ? 'late' : shortWeekdayDate(due.date)}</span></th>
                  <td><NumberButton onClick={() => behind({ title: due.name, ids: paid(due), note: 'Earlier payments of the same bill.' })}><Amt value={-due.inHome} currency={view.currency} /></NumberButton></td>
                </tr>
              ))}
              {view.keep ? <tr><th scope='row'>Kept back. <Link to='/settings' hash='keep'>Change</Link></th><td><Amt value={-view.keep} currency={view.currency} /></td></tr> : null}
              <tr className='ledger-total'><th scope='row'>Safe to spend</th><td><Amt value={view.safe} currency={view.currency} /></td></tr>
            </tbody>
          </table>
          <p className='note'>This is a sum of what Tuppence knows, not advice. Cash you spent today and payments your bank hasn't posted aren't in it.</p>
        </div>
      ) : null}

      <PaydayLine view={view} items={items} onMove={move} onRemove={remove} onOpen={open} />
      <p className='note line-hint'>Drag a payment to another day to see the line change, or select it and use the arrow keys.</p>
      <PickedStamp id={picked} onClose={() => setPicked(null)} />
      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing?.name ?? ''}>{editing ? <BillForm key={editing.id} bill={editing} onDone={() => setEditing(null)} /> : null}</Modal>
      <Modal open={asking} onClose={() => setAsking(false)} title='Payday'><IncomeForm onDone={() => setAsking(false)} /></Modal>
    </section>
  );
}

/** The big amount in 1 sentence. It names everything the sum takes away. */
function SumInWords({ view }: { view: SafeToSpend }) {
  const cards = view.accounts.filter((a) => a.account.type === 'card');
  const owed = -cards.reduce((n, a) => n + a.inHome, 0);
  const card = cards.length > 1 ? 'your credit cards' : 'your credit card';
  const less: ReactNode[] = [];
  if (owed > 0) less.push(<><Amt value={owed} currency={view.currency} /> owed on {card}</>);
  if (view.due.length) less.push(`${plural(view.due.length, 'payment')} due before payday`);
  if (view.keep) less.push('the amount you keep back');
  return (
    <>
      What the bank holds{cards.length && owed <= 0 ? (owed ? <>, with <Amt value={-owed} currency={view.currency} /> in your favor on {card}</> : `, with nothing owed on ${card}`) : null}
      {less.map((part, i) => <Fragment key={i}>{i === 0 ? ', less ' : i < less.length - 1 ? ', ' : less.length > 2 ? ', and ' : ' and '}{part}</Fragment>)}.
    </>
  );
}

function Coming() {
  const { book, today } = useAlbum();
  const behind = useBehind();
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  const end = addDays(today, 31);
  const list = useMemo(() => dueBetween(book, today, end), [book, today, end]);
  const shown = all ? list : list.slice(0, 9);
  const totals = new Map<Due['currency'], number>();
  for (const due of list) totals.set(due.currency, (totals.get(due.currency) ?? 0) + due.amount);
  let lastDay = '';
  return (
    <Section title='What is coming' note={list.length ? <>{plural(list.length, 'payment')} in the next 30 days, {[...totals].map(([c, n], i) => <span key={c}>{i ? ' and ' : ''}<Amt value={n} currency={c} /></span>)} in all.</> : undefined}>
      {list.length === 0 ? <p className='empty'>Nothing is due in the next 30 days. Bills appear here once you import a file or add one.</p> : null}
      <ul className='plain-list coming'>
        {shown.map((due) => {
          const sub = due.kind === 'subscription' ? book.subscriptions.get(due.id) : undefined;
          const newDay = due.date !== lastDay;
          lastDay = due.date;
          const ids = [...book.transactions.values()].filter((t) => t.subscriptionId === due.id || t.billId === due.id).map((t) => t.id);
          return (
            <li key={due.key} className={newDay ? 'coming-row coming-new' : 'coming-row'}>
              <span className='date'>{newDay ? <>{shortWeekdayDate(due.date)}<small>{due.late ? 'late' : relativeDay(due.date, today)}</small></> : null}</span>
              {sub ? <MiniStamp picture={sub.picture} size={30} /> : <span className='bill-mark' aria-hidden />}
              <span className='who'>{due.name}{sub?.status === 'trial' ? <small>Trial ends, first payment</small> : null}</span>
              <NumberButton aria-label={`Earlier payments to ${due.name}`} onClick={() => behind({ title: due.name, ids })}><Amt value={due.amount} currency={due.currency} /></NumberButton>
            </li>
          );
        })}
      </ul>
      <div className='row-actions'>
        {list.length > 9 ? <button type='button' className='btn' onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${list.length}`}</button> : null}
        <button type='button' className='btn' onClick={() => setAdding(true)}>Add a bill</button>
      </div>
      <Modal open={adding} onClose={() => setAdding(false)} title='Add a bill'><BillForm bill={null} onDone={() => setAdding(false)} /></Modal>
    </Section>
  );
}

function Changed() {
  const { album, book, today } = useAlbum();
  const behind = useBehind();
  const [picked, setPicked] = useState<string | null>(null);
  const news = useMemo(() => whatChanged(book, today), [book, today]);
  return (
    <Section title='What changed'>
      {news.length === 0 ? <p className='empty'>No prices moved, no trials are ending, and nothing sits unused.</p> : null}
      <ul className='plain-list news'>
        {news.map((item) => (
          <li key={item.key} className={`news-row news-${item.kind}`}>
            <button type='button' className='news-stamp' aria-label={`Pick up ${item.sub.name}`} onClick={() => setPicked(item.sub.id)}><MiniStamp picture={item.sub.picture} size={52} /></button>
            <div>
              <h3><AmtText>{item.title}</AmtText></h3>
              <p><AmtText>{item.text}</AmtText></p>
              <div className='news-actions'>
                <button type='button' className='link' onClick={() => behind({ title: item.sub.name, ids: item.ids })}>See the payments</button>
                {item.kind === 'unused' ? <button type='button' className='link' onClick={() => void album.commit(`Marked ${item.sub.name} as used`, [{ t: 'subscriptions', id: item.sub.id, row: { ...item.sub, lastUsed: today } }])}>I used it</button> : null}
                {item.kind === 'trial' || item.kind === 'unused' ? <button type='button' className='link' onClick={() => setPicked(item.sub.id)}>Cancel it</button> : null}
              </div>
            </div>
          </li>
        ))}
      </ul>
      <Ribbon />
      <PickedStamp id={picked} onClose={() => setPicked(null)} />
    </Section>
  );
}

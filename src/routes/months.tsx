import { createFileRoute, Link } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { Shell } from '~/components/album/Shell';
import { Amt, AmtText, NumberButton, PageHead, useBehind } from '~/components/album/ui';
import { longMonth, monthOf, plural } from '~/lib/dates';
import { differenceInWords, monthsIn, monthView } from '~/lib/months';
import { useAlbum } from '~/store/client';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/months')({
  head: () => seo({ title: 'Months: spending against your usual | Tuppence', noindex: true }),
  component: () => <Shell><MonthsPage /></Shell>
});

function MonthsPage() {
  const { book, today } = useAlbum();
  const behind = useBehind();
  const months = useMemo(() => monthsIn(book), [book.transactions]);
  const [chosen, setChosen] = useState<string | null>(null);
  const month = chosen && months.includes(chosen) ? chosen : (months[0] ?? monthOf(today));
  const view = useMemo(() => monthView(book, month, today), [book, month, today]);
  const currency = book.settings.get('settings')?.homeCurrency ?? 'USD';
  const at = months.indexOf(month);
  const most = Math.max(1, ...view.rows.map((r) => Math.max(r.spent, r.usual)));
  if (!months.length)
    return (
      <>
        <PageHead title='Months'>Spending by category, held against your own usual month.</PageHead>
        <p className='empty'>There is nothing to compare yet. Import a bank file, and each month gets a page of its own.</p>
        <Link to='/import' className='btn btn-primary'>Import a file</Link>
      </>
    );
  const total = { spent: view.spent, usual: view.usual, difference: view.spent - view.usual };
  return (
    <>
      <PageHead
        title={longMonth(month)}
        aside={
          <div className='month-pick'>
            <button type='button' className='btn' disabled={at >= months.length - 1} onClick={() => setChosen(months[at + 1]!)}>Earlier</button>
            <select className='input' aria-label='Month' value={month} onChange={(e) => setChosen(e.target.value)}>{months.map((m) => <option key={m} value={m}>{longMonth(m)}</option>)}</select>
            <button type='button' className='btn' disabled={at <= 0} onClick={() => setChosen(months[at - 1]!)}>Later</button>
          </div>
        }
      >
        You spent <NumberButton onClick={() => behind({ title: longMonth(month), ids: view.rows.flatMap((r) => r.transactions) })}><Amt value={view.spent} currency={currency} /></NumberButton>.{' '}
        {view.usualMonths ? <AmtText>{`${differenceInWords(total, currency, view.usualMonths)}${view.through ? ` by day ${view.through} of the month` : ''}.`}</AmtText> : 'This is the first month, so there is no usual yet.'}
      </PageHead>
      {view.left ? <p className='banner banner-alarm'>{plural(view.left, 'payment')} in a currency without a rate {view.left === 1 ? 'is' : 'are'} left out. <Link to='/settings'>Type a rate in Settings</Link></p> : null}
      <div className='bars-key' aria-hidden><span><i className='key-bar' />This month</span>{view.usualMonths ? <span><i className='key-usual' />Your usual, the middle of the last {plural(view.usualMonths, 'month')}</span> : null}</div>
      <table className='bars'>
        <caption className='sr-only'>Spending by category in {longMonth(month)}</caption>
        <thead className='sr-only'><tr><th>Category</th><th>Bar</th><th>Spent</th><th>Against the usual</th></tr></thead>
        <tbody>
          {view.rows.map((row) => {
            const words = differenceInWords(row, currency, view.usualMonths);
            const over = row.difference > 0 && !words.startsWith('About');
            return (
              <tr key={row.categoryId}>
                <th scope='row'>{row.name}</th>
                <td className='bar-cell' aria-hidden>
                  <span className='bar' style={{ width: `${(Math.max(0, row.spent) / most) * 100}%` }} />
                  {over && row.usual > 0 ? <span className='bar-over' style={{ left: `${(row.usual / most) * 100}%`, width: `${((row.spent - row.usual) / most) * 100}%` }} /> : null}
                  {row.usual > 0 ? <span className='bar-usual' style={{ left: `${(row.usual / most) * 100}%` }} /> : null}
                </td>
                <td className='bar-amount'><NumberButton onClick={() => behind({ title: `${row.name}, ${longMonth(month)}`, ids: row.transactions, note: view.usualMonths ? <>Your usual is <Amt value={row.usual} currency={currency} />{view.through ? ` by day ${view.through}` : ''}.</> : undefined })}><Amt value={row.spent} currency={currency} /></NumberButton></td>
                <td className={over ? 'bar-words over' : 'bar-words'}><AmtText>{words}</AmtText></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className='note'>{view.income ? <>Money in: <Amt value={view.income} currency={currency} />. </> : null}Refunds lower the category they came from. Transfers between accounts are left out.</p>
    </>
  );
}

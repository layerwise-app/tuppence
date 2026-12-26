import { createFileRoute, Link } from '@tanstack/react-router';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Currency } from '~/config/tuppence';
import { AddStamp } from '~/components/album/forms';
import { PickedStamp } from '~/components/album/PickedStamp';
import { Shell } from '~/components/album/Shell';
import { everyWords, scaleFor, Stamp, stampSize } from '~/components/album/stamp';
import { Amt, PageHead } from '~/components/album/ui';
import { isUnused, paidAfterCancel } from '~/lib/changes';
import { plural, relativeDay, shortDate, type Day } from '~/lib/dates';
import type { Book, Subscription } from '~/lib/model';
import { nextDue, perMonth, perYear, savedInAYear } from '~/lib/schedule';
import { cn } from '~/lib/utils';
import { useAlbum } from '~/store/client';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/album')({
  head: () => seo({ title: 'The album: subscriptions as stamps | Tuppence', description: 'Every subscription as a postage stamp, sized by what it costs in a year. Turn one over for its price history, or strike it with a postmark.', path: '/album' }),
  component: () => <Shell><AlbumPage /></Shell>
});

type Sort = 'cost' | 'date' | 'category';
const SORTS: [Sort, string][] = [['cost', 'Cost'], ['date', 'Date'], ['category', 'Category']];

type Spot = { id: string; x: number; y: number; w: number; h: number; scale: number };
type Heading = { text: string; y: number };

const GAP = 26;
const CAPTION = 67;

/** Lays stamps out like an album page: centered rows, standing on 1 line. */
function layout(groups: { heading: string; subs: Subscription[] }[], width: number, most: number): { spots: Map<string, Spot>; headings: Heading[]; height: number } {
  const narrow = width < 560;
  const [small, large] = narrow ? [78, 148] : [102, 204];
  const gap = narrow ? 14 : GAP;
  const spots = new Map<string, Spot>();
  const headings: Heading[] = [];
  let y = 14;
  for (const group of groups) {
    if (group.heading) { headings.push({ text: group.heading, y }); y += 38; }
    let row: Spot[] = [];
    const flush = () => {
      if (!row.length) return;
      const high = Math.max(...row.map((s) => s.h));
      const wide = row.reduce((n, s) => n + s.w, 0) + gap * (row.length - 1);
      let x = (width - wide) / 2;
      for (const spot of row) { spot.x = Math.round(x); spot.y = Math.round(y + high - spot.h); x += spot.w + gap; spots.set(spot.id, spot); }
      y += high + CAPTION + (narrow ? 8 : 16);
      row = [];
    };
    for (const sub of group.subs) {
      const scale = scaleFor(sub, most, small, large);
      const { w, h } = stampSize(sub.picture, scale);
      const cell = Math.max(w, narrow ? 96 : 118) + 14;
      const used = row.reduce((n, s) => n + s.w, 0) + gap * row.length;
      if (row.length && used + cell > width - 4) flush();
      row.push({ id: sub.id, x: 0, y: 0, w: cell, h: h + 14, scale });
    }
    flush();
  }
  return { spots, headings, height: y };
}

const useLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect;

function AlbumPage() {
  const { book, today } = useAlbum();
  const [sort, setSort] = useState<Sort>('cost');
  const [picked, setPicked] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [width, setWidth] = useState(0);
  const sheet = useRef<HTMLDivElement>(null);
  const subs = useMemo(() => [...book.subscriptions.values()], [book.subscriptions]);

  useLayout(() => {
    const element = sheet.current;
    if (!element) return;
    const watch = new ResizeObserver(([entry]) => setWidth(Math.floor(entry!.contentRect.width)));
    watch.observe(element);
    return () => watch.disconnect();
  }, [subs.length === 0]);
  // Stamps slide when their order changes, never because the window did.
  const settled = useRef(0);
  const sliding = width > 0 && settled.current === width;
  useEffect(() => { settled.current = width; });

  const groups = useMemo(() => {
    const cost = (s: Subscription) => perYear(s.price, s.interval);
    const live = subs.filter((s) => s.status !== 'canceled');
    const gone = subs.filter((s) => s.status === 'canceled').sort((a, b) => ((a.canceledOn ?? '') < (b.canceledOn ?? '') ? 1 : -1));
    const byCost = [...live].sort((a, b) => cost(b) - cost(a));
    const out: { heading: string; subs: Subscription[] }[] = [];
    if (sort === 'cost') out.push({ heading: '', subs: byCost });
    else if (sort === 'date') out.push({ heading: '', subs: [...live].sort((a, b) => ((nextDue(a, today) ?? '9') < (nextDue(b, today) ?? '9') ? -1 : 1)) });
    else {
      const categories = [...book.categories.values()].sort((a, b) => a.position - b.position);
      for (const c of categories) { const mine = byCost.filter((s) => s.categoryId === c.id); if (mine.length) out.push({ heading: c.name, subs: mine }); }
      const rest = byCost.filter((s) => !book.categories.has(s.categoryId));
      if (rest.length) out.push({ heading: 'No category', subs: rest });
    }
    if (gone.length) out.push({ heading: 'Canceled', subs: gone });
    return out;
  }, [subs, sort, today, book.categories]);

  const most = Math.max(1, ...subs.map((s) => perYear(s.price, s.interval)));
  const { spots, headings, height } = useMemo(() => layout(groups, width || 1000, most), [groups, width, most]);
  const live = subs.filter((s) => s.status === 'active' || s.status === 'trial');
  const totals = new Map<Currency, { month: number; year: number }>();
  for (const s of live) {
    const t = totals.get(s.currency) ?? { month: 0, year: 0 };
    totals.set(s.currency, { month: t.month + perMonth(s.price, s.interval), year: t.year + perYear(s.price, s.interval) });
  }
  const saved = new Map<Currency, number>();
  for (const s of subs) {
    // Money that still goes out isn't saved.
    if (s.status !== 'canceled' || paidAfterCancel(book, s).length) continue;
    const ahead = savedInAYear(s, today);
    if (ahead) saved.set(s.currency, (saved.get(s.currency) ?? 0) + ahead);
  }
  const order = groups.flatMap((g) => g.subs);

  return (
    <>
      <PageHead title='The album' aside={<><div className='choices' role='group' aria-label='Sort by'>{SORTS.map(([value, label]) => <button key={value} type='button' aria-pressed={sort === value} onClick={() => setSort(value)}>{label}</button>)}</div><button type='button' className='btn btn-primary' onClick={() => setAdding(true)}>Add a stamp</button></>}>
        {live.length ? <>{plural(live.length, 'subscription')}: {[...totals].map(([c, t], i) => <span key={c}>{i ? ', plus ' : ''}<Amt value={t.month} currency={c} /> a month, <Amt value={t.year} currency={c} /> a year</span>)}. The bigger the stamp, the more it costs in a year.</> : 'Subscriptions live here as stamps, sized by what they cost in a year.'}
        {saved.size ? <> You save {[...saved].map(([c, n], i) => <span key={c}>{i ? ' and ' : ''}<Amt value={n} currency={c} /></span>)} over the next 12 months by canceling.</> : null}
      </PageHead>
      {subs.length === 0 ? (
        <div className='sheet sheet-empty'>
          <div className='wait-mounts' aria-hidden>{[150, 128, 128, 104, 104].map((w, i) => <span key={i} style={{ width: w, height: w * 1.22 }} />)}</div>
          <p className='empty'>No stamps yet. Import a bank file and they appear by themselves, or add your first one now.</p>
          <div className='row-actions'><Link to='/import' className='btn btn-primary'>Import a file</Link><button type='button' className='btn' onClick={() => setAdding(true)}>Add a stamp</button></div>
        </div>
      ) : (
        <div className='sheet' ref={sheet} style={{ height: width ? height : 900 }}>
          {headings.map((h) => <h2 key={h.text} className='sheet-heading' style={{ transform: `translateY(${h.y}px)` }}><span>{h.text}</span></h2>)}
          {width ? order.map((sub, i) => {
            const spot = spots.get(sub.id)!;
            return (
              <button
                key={sub.id} type='button' className={cn('mount', sliding && 'mount-slide')} onClick={() => setPicked(sub.id)}
                style={{ width: spot.w, transform: `translate(${spot.x}px, ${spot.y}px)`, transitionDelay: sliding ? `${Math.min(i * 14, 240)}ms` : undefined }}
              >
                <span className='mount-spot' style={{ height: spot.h }}><Stamp sub={sub} scale={spot.scale} /></span>
                <Caption book={book} sub={sub} today={today} late={paidAfterCancel(book, sub).length > 0} />
              </button>
            );
          }) : null}
        </div>
      )}
      <PickedStamp id={picked} onClose={() => setPicked(null)} />
      <AddStamp open={adding} onClose={() => setAdding(false)} onAdded={setPicked} />
    </>
  );
}

function Caption({ book, sub, today, late }: { book: Book; sub: Subscription; today: Day; late: boolean }) {
  const next = nextDue(sub, today);
  const flag = late ? 'Paid after canceling' : sub.status === 'trial' && next ? `Trial ends ${relativeDay(next, today)}` : isUnused(book, sub, today) ? 'Not used in 3 months' : null;
  return (
    <span className='caption'>
      <span className='caption-name'>{sub.name}</span>
      <span><Amt value={sub.price} currency={sub.currency} /> {sub.interval === 'quarterly' ? 'a quarter' : everyWords(sub.interval)}</span>
      {flag ? <span className='caption-flag'>{flag}</span> : <span className='caption-date'>{sub.status === 'paused' ? 'Paused' : sub.status === 'canceled' ? `Canceled ${shortDate(sub.canceledOn!)}` : next ? `Next ${shortDate(next)}` : ''}</span>}
    </span>
  );
}

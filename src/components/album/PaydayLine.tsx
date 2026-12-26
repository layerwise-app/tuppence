import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { addDays, dayOfMonth, daysBetween, longDate, shortWeekdayDate, weekday, weekdayDate, type Day } from '~/lib/dates';
import type { Due, SafeToSpend } from '~/lib/schedule';
import { cn } from '~/lib/utils';
import { Amt } from './ui';

export type LineItem = Due & { inHome: number; ghost?: boolean };

type Props = {
  view: SafeToSpend;
  /** The view plus a plan that isn't saved yet. */
  items: LineItem[];
  onMove: (item: LineItem, to: Day) => void;
  onRemove: (item: LineItem) => void;
  onOpen: (item: LineItem) => void;
};

const useLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const calm = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Eases a list of numbers toward new values, so the line bends, not jumps. */
function useEased(target: number[], ms = 340): number[] {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  const key = target.join();
  useLayout(() => {
    if (from.current.length !== target.length || calm()) {
      from.current = target;
      setShown(target);
      return;
    }
    const start = from.current;
    const begin = performance.now();
    let frame = 0;
    const draw = (now: number) => {
      const t = Math.min(1, (now - begin) / ms);
      const ease = 1 - (1 - t) ** 3;
      const next = target.map((v, i) => start[i]! + (v - start[i]!) * ease);
      from.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ms]);
  return shown.length === target.length ? shown : target;
}

const LANE = 47;
const TAG = 146;

export function PaydayLine({ view, items, onMove, onRemove, onOpen }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [drag, setDrag] = useState<{ key: string; date: Day; offset: number } | null>(null);
  useLayout(() => {
    const element = box.current;
    if (!element) return;
    const watch = new ResizeObserver(([entry]) => setWidth(Math.floor(entry!.contentRect.width)));
    watch.observe(element);
    setWidth(Math.floor(element.clientWidth));
    return () => watch.disconnect();
  }, []);

  const days = Math.max(1, daysBetween(view.today, view.payday));
  const placed = useMemo(
    () => items.map((item) => (drag && drag.key === item.key ? { ...item, date: drag.date } : item)),
    [items, drag]
  );
  const counted = placed.filter((item) => item.date < view.payday);
  const levels = useMemo(() => {
    const out: number[] = [];
    let left = view.balance;
    for (let i = 0; i < days; i++) {
      const day = addDays(view.today, i);
      for (const item of counted) if (item.date === day) left -= item.inHome;
      out.push(left);
    }
    return out;
  }, [counted, days, view.balance, view.today]);
  const eased = useEased(levels);
  const safe = levels[days - 1]! - view.keep;
  const tall = width > 0 && width < 640;
  const shared = { view, days, placed, eased, safe, drag, setDrag, onMove, onRemove, onOpen, width };
  return (
    <div ref={box} className='line-box'>
      {width ? tall ? <Tall {...shared} /> : <Wide {...shared} /> : <div style={{ height: 420 }} />}
      <p className='sr-only' role='status'>
        {drag ? `${shortWeekdayDate(drag.date)}.` : ''}
      </p>
    </div>
  );
}

type Shared = {
  view: SafeToSpend; days: number; placed: LineItem[]; eased: number[]; safe: number; width: number;
  drag: { key: string; date: Day; offset: number } | null;
  setDrag: (drag: { key: string; date: Day; offset: number } | null) => void;
  onMove: Props['onMove']; onRemove: Props['onRemove']; onOpen: Props['onOpen'];
};

/** Pointer and keyboard handling for a bill, in either direction. */
function useTag({ view, days, drag, setDrag, onMove, onRemove, onOpen }: Shared, item: LineItem, perDay: (distance: number) => number, axis: 'clientX' | 'clientY') {
  const start = useRef<{ at: number; moved: boolean; index: number } | null>(null);
  const index = daysBetween(view.today, item.date);
  const canMove = item.first && !item.ghost;
  const clamp = (n: number) => Math.max(0, Math.min(days, n));
  return {
    dragging: drag?.key === item.key,
    handle: {
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        if (!canMove || event.button) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = { at: event[axis], moved: false, index };
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        const from = start.current;
        if (!from) return;
        const distance = event[axis] - from.at;
        if (!from.moved && Math.abs(distance) < 5) return;
        from.moved = true;
        setDrag({ key: item.key, date: addDays(view.today, clamp(from.index + Math.round(perDay(distance)))), offset: distance });
      },
      onPointerUp: () => {
        const from = start.current;
        start.current = null;
        if (from?.moved && drag) { if (daysBetween(view.today, drag.date) !== from.index) onMove(item, drag.date); }
        else if (from) onOpen(item);
        setDrag(null);
      },
      onPointerCancel: () => { start.current = null; setDrag(null); }
    },
    keys: (event: KeyboardEvent) => {
      const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (by && canMove) {
        event.preventDefault();
        const next = clamp(index + by);
        if (next !== index) onMove(item, addDays(view.today, next));
      } else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onOpen(item); }
      else if ((event.key === 'Delete' || event.key === 'Backspace') && item.kind === 'plan') { event.preventDefault(); onRemove(item); }
    },
    label: `${item.name}, ${item.late ? 'late, counted today' : longDate(item.date)}.${canMove ? ' Press an arrow key to move it by 1 day.' : ''}`
  };
}

function Tag({ shared, item, style, perDay, axis }: { shared: Shared; item: LineItem; style: CSSProperties; perDay: (distance: number) => number; axis: 'clientX' | 'clientY' }) {
  const { dragging, handle, keys, label } = useTag(shared, item, perDay, axis);
  const out = item.date >= shared.view.payday;
  return (
    <div
      role='button' tabIndex={0} aria-label={label} onKeyDown={keys} {...(axis === 'clientX' ? handle : { onClick: () => shared.onOpen(item) })}
      className={cn('tag', item.kind === 'plan' && 'tag-plan', item.ghost && 'tag-ghost', dragging && 'tag-drag', !item.first && 'tag-fixed', out && 'tag-out')}
      style={style}
    >
      <span className='tag-name'>{item.name}</span>
      <Amt className='tag-amount' value={item.amount} currency={item.currency} />
      {axis === 'clientY' && item.first && !item.ghost ? <span className='tag-grip' aria-hidden {...handle} /> : null}
    </div>
  );
}

function scaleY(view: SafeToSpend, eased: number[], top: number, bottom: number) {
  const high = Math.max(view.balance, 1);
  const low = Math.min(0, ...eased);
  return (value: number) => bottom - ((value - low) / (high - low || 1)) * (bottom - top);
}

function Wide(shared: Shared) {
  const { view, days, placed, eased, safe, width, drag } = shared;
  const [left, right, top, bottom] = [2, 168, 58, 236];
  const plot = width - left - right;
  const per = plot / days;
  const x = (i: number) => left + i * per;
  const y = scaleY(view, eased, top, bottom);
  const last = eased[days - 1]!;

  // Tags hang in lanes, so 2 bills close together don't cover each other.
  const lanes: number[] = [];
  const tags = placed.map((item) => {
    const i = Math.min(days, daysBetween(view.today, item.date));
    const at = Math.min(x(i) + per / 2, width - TAG - 4);
    let lane = lanes.findIndex((end) => end <= at);
    if (lane < 0) lane = lanes.push(0) - 1;
    lanes[lane] = at + TAG + 6;
    return { item, i, at, lane };
  });
  const floor = bottom + 22;
  const height = floor + Math.max(1, lanes.length) * LANE + 4;

  let path = `M${left} ${y(view.balance)}`;
  eased.forEach((level, i) => { path += `H${x(i) + per / 2}V${y(level)}`; });
  path += `H${left + plot}`;

  return (
    <div className='line-wide' style={{ height }}>
      <svg width={width} height={height} aria-hidden>
        <defs>
          <pattern id='keep-hatch' width='5' height='5' patternUnits='userSpaceOnUse' patternTransform='rotate(-45)'><path d='M0 0H5' stroke='var(--rule)' strokeWidth='1.4' /></pattern>
        </defs>
        {Array.from({ length: days }, (_, i) => {
          const day = addDays(view.today, i);
          const weekend = [0, 6].includes(weekday(day));
          return (
            <g key={day} className={cn('line-day', weekend && 'line-weekend')}>
              <path d={`M${x(i) + per / 2} 40V${bottom}`} />
              <text x={x(i) + per / 2} y='14' textAnchor='middle'>{i === 0 ? 'Today' : 'SMTWTFS'[weekday(day)]}</text>
              <text x={x(i) + per / 2} y='31' textAnchor='middle' className='line-date'>{dayOfMonth(day)}</text>
            </g>
          );
        })}
        {view.keep > 0 ? <rect x={left} y={y(view.keep)} width={plot} height={Math.max(0, y(0) - y(view.keep))} fill='url(#keep-hatch)' opacity='0.8' /> : null}
        <path d={`M${left} ${y(0)}H${left + plot}`} className='line-zero' />
        {tags.map(({ item, i, lane }) => (
          <path key={item.key} className={cn('string', item.ghost && 'string-ghost')} d={`M${x(i) + per / 2} ${i < days ? y(eased[i]!) : y(last)}V${floor + lane * LANE + 5}`} />
        ))}
        <path d={path} className='line-path' />
        {tags.map(({ item, i }) => (i < days ? <circle key={item.key} cx={x(i) + per / 2} cy={y(eased[i]!)} r='2.6' className='line-knot' /> : null))}
        <path d={`M${left + plot} 34V${bottom}`} className='line-payday' />
        <path d={`M${left + plot + 12} ${y(last)}h7V${y(view.keep)}h-7`} className='line-bracket' />
      </svg>
      <div className='line-end' style={{ left: left + plot + 26, top: Math.min(bottom - 74, Math.max(40, (y(last) + y(view.keep)) / 2 - 34)) }}>
        <Amt className={cn('line-safe', safe < 0 && 'below')} value={safe} currency={view.currency} />
        <span>{safe < 0 ? 'short by payday' : 'safe to spend'}</span>
      </div>
      <div className='line-paylabel' style={{ left: left + plot - 4 }}>Payday, {shortWeekdayDate(view.payday).replace(/^\w+, /, '')}</div>
      {view.keep > 0 ? <div className='line-keep' style={{ left: 8, top: y(view.keep) - 20 }}>Kept back, <Amt value={view.keep} currency={view.currency} whole /></div> : null}
      {tags.map(({ item, at, lane }) => {
        const dragged = drag?.key === item.key;
        return (
          <Tag
            key={item.id + (item.first ? '' : item.date)} shared={shared} item={item} axis='clientX' perDay={(d) => d / per}
            style={{ transform: `translate(${at - 9}px, ${floor + lane * LANE}px)`, width: TAG, zIndex: dragged ? 5 : 1 }}
          />
        );
      })}
    </div>
  );
}

function Tall(shared: Shared) {
  const { view, days, placed, eased, safe, width } = shared;
  const byDay = Array.from({ length: days + 1 }, (_, i) => placed.filter((p) => daysBetween(view.today, p.date) === i));
  const ROW = 45;
  const tops: number[] = [];
  let at = 34;
  byDay.forEach((list, i) => {
    tops.push(at);
    at += i === days ? list.length * ROW + 8 : Math.max(27, list.length * ROW + 4);
  });
  const height = at + 62;
  const [x0, x1] = [40, Math.min(132, width * 0.36)];
  const flat = scaleY(view, eased, x0, x1);
  // The same scale, lying on its side: more money is further right.
  const x = (value: number) => x0 + (x1 - flat(value));
  let path = `M${x(view.balance)} 20`;
  eased.forEach((level, i) => { path += `V${tops[i]! + 14}H${x(level)}`; });
  const end = tops[days]!;
  path += `V${end}`;
  const last = eased[days - 1]!;
  const tagLeft = x1 + 18;
  const perDay = (distance: number) => distance / (Math.max(1, end - tops[0]!) / days);
  return (
    <div className='line-tall' style={{ height }}>
      <svg width={width} height={height} aria-hidden>
        <defs>
          <pattern id='keep-hatch-tall' width='5' height='5' patternUnits='userSpaceOnUse' patternTransform='rotate(-45)'><path d='M0 0H5' stroke='var(--rule)' strokeWidth='1.4' /></pattern>
        </defs>
        {view.keep > 0 ? <rect x={x(0)} y='20' width={Math.max(0, x(view.keep) - x(0))} height={end - 20} fill='url(#keep-hatch-tall)' opacity='0.8' /> : null}
        <path d={`M${x(0)} 20V${end}`} className='line-zero' />
        {byDay.map((list, i) => list.map((item, n) => (
          <path key={item.key} className={cn('string', item.ghost && 'string-ghost')} d={`M${i < days ? x(eased[i]!) : x(last)} ${tops[i]! + 14}${n ? `L${tagLeft - 8} ${tops[i]! + 14}V${tops[i]! + n * ROW + 18}` : ''}L${tagLeft + 2} ${tops[i]! + n * ROW + (n ? 18 : 14)}`} />
        )))}
        <path d={path} className='line-path' />
        <path d={`M0 ${end}H${width}`} className='line-payday' />
      </svg>
      {byDay.slice(0, days).map((_, i) => {
        const day = addDays(view.today, i);
        return <span key={day} className={cn('tall-day', [0, 6].includes(weekday(day)) && 'line-weekend')} style={{ top: tops[i]! + 5 }}>{i === 0 ? 'Today' : `${'SMTWTFS'[weekday(day)]} ${dayOfMonth(day)}`}</span>;
      })}
      {/* In a fixed order: a tag that changed places in the page would lose the finger that drags it. */}
      {placed.map((item) => {
        const i = byDay.findIndex((list) => list.includes(item));
        if (i < 0) return null;
        return <Tag key={item.id + (item.first ? '' : item.date)} shared={shared} item={item} axis='clientY' perDay={perDay} style={{ transform: `translate(${tagLeft}px, ${tops[i]! + byDay[i]!.indexOf(item) * ROW - 3}px)`, width: width - tagLeft - 2 }} />;
      })}
      <div className='tall-end' style={{ top: end + 10 }}>
        <span>{weekdayDate(view.payday)}, payday</span>
        <span><Amt className={cn('line-safe', safe < 0 && 'below')} value={safe} currency={view.currency} /> {safe < 0 ? 'short' : 'safe to spend'}</span>
      </div>
    </div>
  );
}

/** Reads "dinner, 60" or "dinner, 60, friday" while it is typed. */
export function parsePlan(text: string, today: Day, read: (amount: string) => number | null): { name: string; amount: number; date: Day } | null {
  const parts = text.split(/,\s+|;\s*|,(?=\D)/).map((p) => p.trim()).filter(Boolean);
  let name = '';
  let amount: number | null = null;
  let date = today;
  for (const part of parts.length > 1 ? parts : text.trim().split(/\s+(?=[^\s\d]?\d[\d.,]*$)/)) {
    const names = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const at = names.findIndex((d) => part.length > 2 && d.startsWith(part.toLowerCase()));
    if (part.toLowerCase() === 'tomorrow') date = addDays(today, 1);
    else if (at >= 0 && name) date = addDays(today, (at - weekday(today) + 7) % 7);
    else if (amount === null && /^\D{0,3}\d[\d.,]*$/.test(part)) amount = read(part);
    else if (part.toLowerCase() !== 'today' && !name) name = part;
  }
  return name && amount !== null && Math.abs(amount) > 0 ? { name: name.charAt(0).toUpperCase() + name.slice(1), amount: Math.abs(amount), date } : null;
}

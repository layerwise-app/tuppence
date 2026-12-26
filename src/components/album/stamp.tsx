import { memo, useEffect, useId, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { currencies, kinds, theme, type Currency, type PictureId } from '~/config/tuppence';
import { longDate, type Day } from '~/lib/dates';
import type { Interval, Subscription } from '~/lib/model';
import { toDecimal } from '~/lib/money';
import { perYear } from '~/lib/schedule';
import { cn } from '~/lib/utils';
import { engrave } from './engrave';
import { ribbon, rosette } from './guilloche';
import { pictures } from './pictures';

type Ink = keyof typeof theme.inks;
type Format = 'tablet' | 'oval' | 'wide' | 'arch';
type Look = { format: Format; frame: Ink; picture: Ink };

const LOOKS: Look[] = [
  { format: 'tablet', frame: 'blue', picture: 'blue' },
  { format: 'oval', frame: 'vermilion', picture: 'vermilion' },
  { format: 'wide', frame: 'blue', picture: 'vermilion' },
  { format: 'arch', frame: 'vermilion', picture: 'night' },
  { format: 'oval', frame: 'blue', picture: 'blue' },
  { format: 'tablet', frame: 'vermilion', picture: 'blue' },
  { format: 'wide', frame: 'vermilion', picture: 'vermilion' },
  { format: 'arch', frame: 'blue', picture: 'blue' }
];

/** Each picture always gets the same printing, so a stamp keeps its face. */
export function lookOf(picture: PictureId): Look {
  const index = kinds.findIndex((k) => k.picture === picture);
  return LOOKS[Math.max(0, index) % LOOKS.length]!;
}

/** Width and height at a given scale. Wide stamps cover the same area. */
export function stampSize(picture: PictureId, scale: number): { w: number; h: number } {
  return lookOf(picture).format === 'wide'
    ? { w: Math.round(scale * 1.24), h: Math.round(scale * 0.98) }
    : { w: Math.round(scale), h: Math.round(scale * 1.22) };
}

/** Bigger when it costs more in a year: area follows the money. */
export function scaleFor(sub: Pick<Subscription, 'price' | 'interval'>, most: number, small = 98, large = 196): number {
  const share = Math.sqrt(perYear(sub.price, sub.interval) / Math.max(1, most));
  return Math.round(small + (large - small) * Math.min(1, share));
}

/** Paper with whole teeth on every side, bitten out by round pins. */
function perforated(w: number, h: number): string {
  const r = 2.9;
  const across = Math.round((w - 6) / 9.2);
  const down = Math.round((h - 6) / 9.2);
  const [px, py] = [(w - 4) / across, (h - 4) / down];
  let d = 'M2 2';
  for (let i = 0; i < across; i++) d += `H${(2 + px * (i + 0.5) - r).toFixed(2)}a${r} ${r} 0 0 0 ${r * 2} 0H${(2 + px * (i + 1)).toFixed(2)}`;
  for (let i = 0; i < down; i++) d += `V${(2 + py * (i + 0.5) - r).toFixed(2)}a${r} ${r} 0 0 0 0 ${r * 2}V${(2 + py * (i + 1)).toFixed(2)}`;
  for (let i = across; i > 0; i--) d += `H${(2 + px * (i - 0.5) + r).toFixed(2)}a${r} ${r} 0 0 0 ${-r * 2} 0H${(2 + px * (i - 1)).toFixed(2)}`;
  for (let i = down; i > 0; i--) d += `V${(2 + py * (i - 0.5) + r).toFixed(2)}a${r} ${r} 0 0 0 0 ${-r * 2}V${(2 + py * (i - 1)).toFixed(2)}`;
  return `${d}Z`;
}

export const Paper = memo(function Paper({ w, h }: { w: number; h: number }) {
  const d = useMemo(() => perforated(w, h), [w, h]);
  return (
    <svg className='stamp-paper' width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <path d={d} fill='var(--stamp)' />
    </svg>
  );
});

// Cutting a picture takes a few milliseconds, so each one is kept.
const plates = new Map<string, HTMLCanvasElement>();

export function Engraving({ picture, ink, w, h, style, lines }: { picture: PictureId; ink: string; w: number; h: number; style?: CSSProperties; lines?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ratio = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
    const [pw, ph] = [Math.round(w * ratio), Math.round(h * ratio)];
    const key = `${picture}:${ink}:${pw}x${ph}`;
    let plate = plates.get(key);
    if (!plate) {
      plate = document.createElement('canvas');
      plate.width = pw;
      plate.height = ph;
      engrave(plate, pictures[picture], ink, lines ?? Math.max(26, Math.min(52, Math.min(w, h) / 2.4)));
      if (plates.size > 160) plates.clear();
      plates.set(key, plate);
    }
    canvas.width = pw;
    canvas.height = ph;
    canvas.getContext('2d')?.drawImage(plate, 0, 0);
  }, [picture, ink, w, h, lines]);
  return <canvas ref={ref} aria-hidden style={{ width: w, height: h, ...style }} />;
}

const EVERY: Record<Interval, string> = {
  once: 'once', weekly: 'a week', biweekly: 'every 2 weeks', semimonthly: 'twice a month', monthly: 'a month', quarterly: 'every 3 months', yearly: 'a year'
};
export const everyWords = (interval: Interval) => EVERY[interval];

/** The face value, with small raised cents as printers set it. */
export function FaceValue({ amount, currency, size, style }: { amount: number; currency: Currency; size: number; style?: CSSProperties }) {
  const [whole, cents] = toDecimal(amount, currency).split('.');
  const { symbol } = currencies[currency];
  return (
    <span className='face-value amt' style={{ fontSize: size, ...style }}>
      <span style={{ fontSize: '0.62em', verticalAlign: '0.3em' }}>{symbol.trim()}</span>
      {Number(whole).toLocaleString('en-US')}
      {cents ? <sup>{cents}</sup> : null}
    </span>
  );
}

// Advance widths of the engraved face in hundredths of its size, A to Z then a to z.
const ADVANCE = [140, 148, 110, 147, 136, 124, 137, 171, 100, 109, 166, 125, 186, 154, 135, 145, 135, 159, 126, 110, 122, 126, 203, 137, 131, 117];
const ADVANCE_SMALL = [119, 126, 94, 127, 118, 107, 117, 148, 88, 93, 143, 108, 159, 132, 114, 125, 116, 137, 111, 96, 105, 107, 173, 118, 112, 102];

/** How wide a line sets at size 1, letter spacing included. */
function setWidth(line: string): number {
  let width = 0;
  for (const letter of line) {
    const code = letter.charCodeAt(0);
    width += (letter === ' ' ? 45 : (ADVANCE[code - 65] ?? ADVANCE_SMALL[code - 97] ?? 118)) + 3;
  }
  return width / 100;
}

/** Splits a long name into 2 lines near the middle. */
function linesOf(name: string, max: number): string[] {
  if (name.length <= max || !name.includes(' ')) return [name];
  const words = name.split(' ');
  let best = [name];
  let gap = Infinity;
  for (let i = 1; i < words.length; i++) {
    const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    const width = Math.max(...pair.map(setWidth));
    if (width < gap) { gap = width; best = pair; }
  }
  return best;
}

type FrontProps = { name: string; picture: PictureId; price: number; currency: Currency; interval: Interval; w: number; h: number };

/** The printed side. */
export const StampFront = memo(function StampFront({ name, picture, price, currency, interval, w, h }: FrontProps) {
  const clip = useId();
  const look = lookOf(picture);
  const frame = theme.inks[look.frame];
  const ink = theme.inks[look.picture];
  const m = Math.max(8, w * 0.068);
  const [iw, ih] = [w - m * 2, h - m * 2];
  const unit = Math.min(w, h * 0.82);
  const value = Math.max(15, unit * 0.2);
  const lines = linesOf(name, look.format === 'wide' ? 20 : 13);
  const longest = Math.max(...lines.map(setWidth));
  const legend = (room: number, most: number) => Math.min(most, room / longest);

  let art: ReactNode;
  let view: { x: number; y: number; w: number; h: number; clip?: string };
  if (look.format === 'wide') {
    const panel = iw * 0.36;
    view = { x: m + 3, y: m + 3, w: iw - panel - 6, h: ih - 6 };
    // The name runs up the panel from just above the value.
    const fs = Math.min(legend(ih - value * 1.32 - 10, 9.5), panel / (lines.length * 1.5));
    art = (
      <>
        <rect x={m} y={m} width={iw} height={ih} fill='none' stroke={frame} strokeWidth='1.3' />
        <rect x={m + iw - panel} y={m} width={panel} height={ih} fill={frame} />
        <path d={ribbon(iw * 0.36 - 5, value * 1.1, { waves: 5, threads: 4 })} transform={`translate(${m + iw - panel + 2.5} ${m + ih - value * 1.32})`} fill='none' stroke='var(--stamp)' strokeWidth='0.35' opacity='0.42' />
        <g transform={`translate(${m + iw - panel / 2 - (fs * 1.3 * lines.length) / 2} ${m + ih - value * 1.32 - 4}) rotate(-90)`} className='legend' fill='var(--stamp)' fontSize={fs}>
          {lines.map((l, i) => <text key={l} y={fs * 1.3 * (i + 0.8)}>{l}</text>)}
        </g>
      </>
    );
  } else {
    const bottom = value * 1.16;
    const fs = legend(iw - 8, 9.5);
    const top = fs * 1.2 * lines.length + 5;
    if (look.format === 'tablet') {
      view = { x: m + 3, y: m + top + 1.5, w: iw - 6, h: ih - top - bottom - 5 };
      art = (
        <>
          <rect x={m} y={m} width={iw} height={ih} fill='none' stroke={frame} strokeWidth='1.3' />
          <rect x={m} y={m} width={iw} height={top - 1} fill={frame} />
          <path d={ribbon(iw - 4, bottom - 5, { waves: Math.round(iw / 14), threads: 4 })} transform={`translate(${m + 2} ${m + ih - bottom + 2.5})`} fill='none' stroke={frame} strokeWidth='0.35' opacity='0.5' />
          <rect x={m + iw * 0.2} y={m + ih - bottom - 1} width={iw * 0.6} height={bottom + 0.4} fill='var(--stamp)' />
          <path d={`M${m} ${m + ih - bottom - 1}H${m + iw}`} stroke={frame} strokeWidth='1' />
          <g className='legend' fill='var(--stamp)' fontSize={fs} textAnchor='middle'>
            {lines.map((l, i) => <text key={l} x={w / 2} y={m + 1 + fs * 1.2 * (i + 0.9)}>{l}</text>)}
          </g>
        </>
      );
    } else {
      const isOval = look.format === 'oval';
      view = { x: m + 4, y: m + 4, w: iw - 8, h: ih - bottom - top - 7 };
      const [cx, cy, rx, ry] = [view.x + view.w / 2, view.y + view.h / 2, view.w / 2, view.h / 2];
      const shape = isOval
        ? `M${cx - rx} ${cy}A${rx} ${ry} 0 1 1 ${cx + rx} ${cy}A${rx} ${ry} 0 1 1 ${cx - rx} ${cy}Z`
        : `M${view.x} ${view.y + view.h}V${view.y + rx * 0.72}A${rx} ${rx * 0.72} 0 0 1 ${view.x + view.w} ${view.y + rx * 0.72}V${view.y + view.h}Z`;
      view.clip = isOval ? `ellipse(50% 50%)` : `path('M0 ${view.h}V${rx * 0.72}A${rx} ${rx * 0.72} 0 0 1 ${view.w} ${rx * 0.72}V${view.h}Z')`;
      art = (
        <>
          <defs>
            <clipPath id={clip}><path clipRule='evenodd' d={`M${m} ${m}H${m + iw}V${m + ih - bottom - top}H${m}Z${shape}`} /></clipPath>
          </defs>
          <g clipPath={`url(#${clip})`}>
            <rect x={m} y={m} width={iw} height={ih} fill={frame} opacity='0.16' />
            {[[m, m], [m + iw, m], [m, m + ih - bottom - top], [m + iw, m + ih - bottom - top]].map(([x, y]) => (
              <path key={`${x}-${y}`} d={rosette(iw * 0.36, { petals: 18, turns: 6 })} transform={`translate(${x} ${y})`} fill='none' stroke={frame} strokeWidth='0.45' />
            ))}
          </g>
          <path d={shape} fill='none' stroke={frame} strokeWidth='1.6' />
          <rect x={m} y={m} width={iw} height={ih} fill='none' stroke={frame} strokeWidth='1.3' />
          <rect x={m} y={m + ih - bottom - top} width={iw} height={top} fill={frame} />
          <g className='legend' fill='var(--stamp)' fontSize={fs} textAnchor='middle'>
            {lines.map((l, i) => <text key={l} x={w / 2} y={m + ih - bottom - top + 1.4 + fs * 1.2 * (i + 0.9)}>{l}</text>)}
          </g>
        </>
      );
    }
  }
  const inPanel = look.format === 'wide';
  return (
    <>
      <Paper w={w} h={h} />
      <svg className='stamp-print' width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>{art}</svg>
      <Engraving picture={picture} ink={ink} w={Math.round(view.w)} h={Math.round(view.h)} style={{ left: view.x, top: view.y, clipPath: view.clip }} />
      <span
        className='stamp-value'
        style={inPanel
          ? { right: m, bottom: m + 3, width: iw * 0.36, color: 'var(--stamp)' }
          : { left: m, right: m, bottom: m + 1.5, color: frame }}
      >
        <FaceValue amount={price} currency={currency} size={inPanel ? Math.min(value, (iw * 0.3) / (toDecimal(price, currency).length * 0.47)) : value} />
      </span>
      <span className='sr-only'>{`${name}, ${everyWords(interval)}`}</span>
    </>
  );
});

/** A round dated cancel with wavy bars, in the ink the picture doesn't use. */
export function Postmark({ picture, date, size, strike = false, turn = -14, words = 'CANCELED' }: { picture: PictureId; date: Day; size: number; strike?: boolean; turn?: number; words?: string }) {
  const id = useId();
  const [month = '', day = ''] = longDate(date).replace(/, \d+$/, '').split(' ');
  return (
    <span className={cn('postmark', strike && 'postmark-strike')} style={{ width: size * 1.62, height: size, color: lookOf(picture).picture === 'vermilion' ? theme.inks.night : '#a52410', '--turn': `${turn}deg` } as CSSProperties} aria-hidden>
      <svg viewBox='0 0 162 100' width='100%' height='100%'>
        <defs>
          <path id={`${id}t`} d='M14 50A36 36 0 0 1 86 50' />
          <path id={`${id}b`} d='M9.6 50A40.4 40.4 0 0 0 90.4 50' />
          {/* Uneven ink: thin where the hand stamp didn't press. */}
          <filter id={`${id}w`} x='-5%' y='-5%' width='110%' height='110%'>
            <feTurbulence type='fractalNoise' baseFrequency='0.55' numOctaves='2' seed='8' result='grain' />
            <feColorMatrix in='grain' values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -3.6 2.75' result='holes' />
            <feComposite in='SourceGraphic' in2='holes' operator='in' />
          </filter>
        </defs>
        <g filter={`url(#${id}w)`} fill='none' stroke='currentColor'>
          <circle cx='50' cy='50' r='47' strokeWidth='2.4' />
          <circle cx='50' cy='50' r='30.5' strokeWidth='1.2' />
          {[26, 38, 50, 62, 74].map((y) => <path key={y} strokeWidth='2.2' d={`M${50 + Math.sqrt(47 ** 2 - (y - 50) ** 2) + 2} ${y}q6 -5 12 0t12 0t12 0t12 0t12 0t12 0`} />)}
          <g fill='currentColor' stroke='none' className='postmark-text' textAnchor='middle'>
            <text fontSize='11' letterSpacing='1.4'><textPath href={`#${id}t`} startOffset='50%'>{words}</textPath></text>
            <text fontSize='8' letterSpacing='1.2'><textPath href={`#${id}b`} startOffset='50%'>TUPPENCE</textPath></text>
            <text x='50' y='43' fontSize='11'>{month.slice(0, 3).toUpperCase()}</text>
            <text x='50' y='57' fontSize='15'>{day}</text>
            <text x='50' y='69' fontSize='10'>{date.slice(0, 4)}</text>
          </g>
        </g>
      </svg>
    </span>
  );
}

/** A stamp as it sits on the page, canceled or not. */
export function Stamp({ sub, scale, className, strike }: { sub: Subscription; scale: number; className?: string; strike?: boolean }) {
  const { w, h } = stampSize(sub.picture, scale);
  return (
    <span className={cn('stamp', sub.status === 'paused' && 'stamp-paused', className)} style={{ width: w, height: h }}>
      <StampFront name={sub.name} picture={sub.picture} price={sub.price} currency={sub.currency} interval={sub.interval} w={w} h={h} />
      {sub.status === 'canceled' && sub.canceledOn ? <Postmark picture={sub.picture} date={sub.canceledOn} size={Math.min(w, h) * 0.62} strike={strike} turn={-8 - (sub.name.length % 5) * 4} /> : null}
    </span>
  );
}

/** A small one for lists. It shows the picture only. */
export function MiniStamp({ picture, size = 40 }: { picture: PictureId; size?: number }) {
  const w = size;
  const h = Math.round(size * 1.16);
  const look = lookOf(picture);
  return (
    <span className='stamp stamp-mini' style={{ width: w, height: h }} aria-hidden>
      <svg className='stamp-paper' width={w} height={h} viewBox={`0 0 ${w} ${h}`}><path d={miniEdge(w, h)} fill='var(--stamp)' /></svg>
      <Engraving picture={picture} ink={theme.inks[look.picture]} w={w - 9} h={h - 9} lines={size < 36 ? 13 : 18} style={{ left: 4.5, top: 4.5, outline: `1px solid ${theme.inks[look.frame]}` }} />
    </span>
  );
}
function miniEdge(w: number, h: number): string {
  const n = 7;
  const m = 8;
  const [px, py, r] = [w / n, h / m, 1.35];
  let d = 'M0 0';
  for (let i = 0; i < n; i++) d += `H${px * (i + 0.5) - r}a${r} ${r} 0 0 0 ${r * 2} 0H${px * (i + 1)}`;
  for (let i = 0; i < m; i++) d += `V${py * (i + 0.5) - r}a${r} ${r} 0 0 0 0 ${r * 2}V${py * (i + 1)}`;
  for (let i = n; i > 0; i--) d += `H${px * (i - 0.5) + r}a${r} ${r} 0 0 0 ${-r * 2} 0H${px * (i - 1)}`;
  for (let i = m; i > 0; i--) d += `V${py * (i - 0.5) + r}a${r} ${r} 0 0 0 0 ${-r * 2}V${py * (i - 1)}`;
  return `${d}Z`;
}

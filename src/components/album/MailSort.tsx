import { useLayoutEffect, useRef, useState } from 'react';

export type Hole = { id: string; label: string; count: number };

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Rows drop from the bundle into labeled pigeonholes, and the counts climb. */
export function MailSort({ holes, total }: { holes: Hole[]; total: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [share, setShare] = useState(() => (calm() ? 1 : 0));
  useLayoutEffect(() => {
    const root = box.current;
    if (!root || calm()) return;
    const slips: HTMLElement[] = [];
    const from = root.querySelector('.bundle')!.getBoundingClientRect();
    const base = root.getBoundingClientRect();
    const all = Math.max(1, holes.reduce((n, h) => n + h.count, 0));
    // Few enough slips to stay smooth, at least 1 for each used hole.
    const plan = holes.flatMap((h) => Array.from({ length: h.count ? Math.max(1, Math.round((h.count / all) * 34)) : 0 }, () => h.id));
    plan.sort(() => Math.random() - 0.5);
    plan.forEach((id, i) => {
      const hole = root.querySelector(`[data-hole="${id}"]`)!.getBoundingClientRect();
      const slip = document.createElement('i');
      slip.className = 'slip';
      root.appendChild(slip);
      slips.push(slip);
      const [x0, y0] = [from.left - base.left + from.width / 2 - 21, from.bottom - base.top - 30];
      const [x1, y1] = [hole.left - base.left + hole.width / 2 - 21 + (Math.random() - 0.5) * hole.width * 0.3, hole.top - base.top - 12];
      const turn = (Math.random() - 0.5) * 34;
      slip.animate(
        [
          { transform: `translate(${x0}px, ${y0}px)`, opacity: 1, easing: 'cubic-bezier(0.3, 0, 0.6, 1)' },
          { transform: `translate(${(x0 + x1) / 2}px, ${y0 + (y1 - y0) * 0.45}px) rotate(${turn}deg)`, opacity: 1, offset: 0.45, easing: 'cubic-bezier(0.4, 0, 0.7, 1)' },
          { transform: `translate(${x1}px, ${y1}px) rotate(${turn * 0.2}deg)`, opacity: 1, offset: 0.92 },
          { transform: `translate(${x1}px, ${y1 + 8}px)`, opacity: 0 }
        ],
        { duration: 620, delay: i * 26, fill: 'both' }
      );
    });
    const length = plan.length * 26 + 560;
    const begin = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const t = Math.min(1, Math.max(0, (now - begin) / length));
      setShare(t);
      if (t < 1) frame = requestAnimationFrame(tick);
      else slips.forEach((s) => s.remove());
    });
    return () => { cancelAnimationFrame(frame); slips.forEach((s) => s.remove()); };
    // It plays once for each file.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className='mail' ref={box}>
      <p className='bundle'><strong>{total.toLocaleString('en-US')}</strong> rows</p>
      <ul className='holes'>
        {holes.map((h) => (
          <li key={h.id} data-hole={h.id} className={h.count ? '' : 'hole-empty'}>
            <strong>{(h.count && Math.max(1, Math.round(h.count * share))).toLocaleString('en-US')}</strong>
            <span>{h.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Fine interlaced lines, like those on old banknotes. */

/** A woven ribbon: many waves of the same length, each a little shifted. */
export function ribbon(width: number, height: number, { waves = 8, threads = 6, step = 2 } = {}): string {
  const paths: string[] = [];
  const mid = height / 2;
  for (let thread = 0; thread < threads; thread++) {
    const shift = (thread / threads) * Math.PI;
    for (const side of [1, -1]) {
      let d = '';
      for (let x = 0; x <= width + step; x += step) {
        const t = (x / width) * waves * Math.PI * 2;
        const swell = 0.72 + 0.28 * Math.cos(t / 2 + shift);
        const y = mid + side * Math.sin(t / 2 + shift) * mid * 0.94 * swell;
        d += `${x ? 'L' : 'M'}${Math.min(x, width).toFixed(1)} ${y.toFixed(1)}`;
      }
      paths.push(d);
    }
  }
  return paths.join('');
}

/** A rosette: rings of the same wave, each turned a little, that interlace. */
export function rosette(radius: number, { petals = 12, turns = 6 } = {}): string {
  let d = '';
  for (const [middle, swing] of [[0.76, 0.24], [0.4, 0.17]] as const)
    for (let ring = 0; ring < turns; ring++) {
      const shift = (ring / turns) * Math.PI * 2;
      const points = petals * 14;
      for (let i = 0; i <= points; i++) {
        const a = (i / points) * Math.PI * 2;
        const r = radius * (middle + swing * Math.cos(a * petals + shift) * (0.82 + 0.18 * Math.cos(shift)));
        d += `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
      }
      d += 'Z';
    }
  return d;
}

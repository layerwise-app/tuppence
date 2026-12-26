import type { PictureId } from '~/config/tuppence';

/**
 * Draws like an engraver. A picture is first shaded in gray on a hidden
 * canvas, then cut into parallel lines that swell where it is dark. Nothing
 * here is an image file.
 */

/** Which way the lines run. */
export type Cut = 'flat' | 'rise' | 'fall' | 'up';
const CUTS: Record<Cut, { code: number; angle: number }> = {
  flat: { code: 0, angle: 0 },
  rise: { code: 60, angle: -0.62 },
  fall: { code: 120, angle: 0.7 },
  up: { code: 180, angle: Math.PI / 2 }
};

export type Shade = {
  /** Darkness from 0, bare paper, to 1, solid ink. */
  from?: number;
  to?: number;
  /** Direction of the shading in degrees. 0 runs left to right. */
  at?: number;
  cut?: Cut;
  /** Outline width. 0 leaves it out. */
  line?: number;
};

/** The pen each picture draws with, on a 100 by 100 field. */
export class Burin {
  constructor(readonly tone: CanvasRenderingContext2D, readonly ink: CanvasRenderingContext2D) {}

  private paint(path: Path2D, fill: CanvasGradient | string, line: number) {
    this.tone.fillStyle = fill;
    this.tone.fill(path, 'evenodd');
    // A shape in front hides the outlines behind it.
    this.ink.save();
    this.ink.globalCompositeOperation = 'destination-out';
    this.ink.fill(path, 'evenodd');
    this.ink.restore();
    if (line) {
      this.ink.lineWidth = line;
      this.ink.stroke(path);
    }
  }

  private color(dark: number, cut: Cut) {
    return `rgb(${Math.round(Math.min(1, Math.max(0, dark)) * 255)} ${CUTS[cut].code} 0)`;
  }

  /** A shape from an SVG path, shaded in a straight run. */
  cut(d: string, { from = 0.2, to = from, at = 0, cut = 'fall', line = 0.9 }: Shade = {}) {
    const path = new Path2D(d);
    const box = bounds(d);
    const angle = (at * Math.PI) / 180;
    const half = (Math.abs(Math.cos(angle)) * box.w + Math.abs(Math.sin(angle)) * box.h) / 2;
    const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2];
    const run = this.tone.createLinearGradient(cx - Math.cos(angle) * half, cy - Math.sin(angle) * half, cx + Math.cos(angle) * half, cy + Math.sin(angle) * half);
    run.addColorStop(0, this.color(from, cut));
    run.addColorStop(1, this.color(to, cut));
    this.paint(path, run, line);
    return this;
  }

  /** A round thing with its light at the top left. */
  ball(x: number, y: number, r: number, { from = 0.05, to = 0.8, cut = 'fall', line = 0.9 }: Shade = {}, squash = 1) {
    const path = new Path2D();
    path.ellipse(x, y, r, r * squash, 0, 0, Math.PI * 2);
    const glow = this.tone.createRadialGradient(x - r * 0.35, y - r * 0.4 * squash, r * 0.1, x, y, r * 1.05);
    glow.addColorStop(0, this.color(from, cut));
    glow.addColorStop(1, this.color(to, cut));
    this.paint(path, glow, line);
    return this;
  }

  /** The sky: flat lines, thinner toward the horizon. */
  sky(top = 0.5, bottom = 0.12, horizon = 100) {
    return this.cut(`M-60 -60H160V${horizon}H-60Z`, { from: top, to: bottom, at: 90, cut: 'flat', line: 0 });
  }
  ground(y = 82, from = 0.35, to = 0.65) {
    return this.cut(`M-60 ${y}H160V160H-60Z`, { from, to, at: 90, cut: 'flat', line: 0.7 });
  }
  /** Fine detail in solid ink. */
  line(d: string, width = 0.8) {
    this.ink.lineWidth = width;
    this.ink.stroke(new Path2D(d));
    return this;
  }
  dot(d: string) {
    this.ink.fill(new Path2D(d));
    return this;
  }
}

/** The box around a path, close enough to place shading. */
function bounds(d: string) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  let [x, y] = [0, 0];
  const see = () => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const [, letter = '', rest = ''] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    const n = (rest.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    const relative = letter === letter.toLowerCase();
    const to = (dx: number, dy: number) => { x = relative ? x + dx : dx; y = relative ? y + dy : dy; see(); };
    const kind = letter.toUpperCase();
    if (kind === 'H') for (const v of n) { x = relative ? x + v : v; see(); }
    else if (kind === 'V') for (const v of n) { y = relative ? y + v : v; see(); }
    else {
      const size = { M: 2, L: 2, T: 2, Q: 4, S: 4, C: 6, A: 7 }[kind] ?? 0;
      for (let i = 0; size && i + size <= n.length; i += size) to(n[i + size - 2]!, n[i + size - 1]!);
    }
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export type Picture = (b: Burin) => void;

/** Cuts a picture into a canvas in 1 ink color. */
export function engrave(canvas: HTMLCanvasElement, picture: Picture, color: string, lines = 44) {
  const { width, height } = canvas;
  const out = canvas.getContext('2d');
  if (!out || !width || !height) return;
  const make = () => {
    const layer = document.createElement('canvas');
    layer.width = width;
    layer.height = height;
    const context = layer.getContext('2d', { willReadFrequently: true })!;
    // The 100 by 100 field always fits. The scene bleeds past it.
    const scale = Math.min(width, height) / 100;
    context.setTransform(scale, 0, 0, scale, (width - 100 * scale) / 2, (height - 100 * scale) / 2);
    return context;
  };
  const tone = make();
  const ink = make();
  ink.strokeStyle = ink.fillStyle = color;
  ink.lineJoin = ink.lineCap = 'round';
  picture(new Burin(tone, ink));
  const map = tone.getImageData(0, 0, width, height).data;

  out.clearRect(0, 0, width, height);
  out.fillStyle = color;
  const pitch = Math.max(2.4, Math.min(width, height) / lines);
  const sweep = (angle: number, code: number, gain: (dark: number) => number, gap: number) => {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const reach = Math.hypot(width, height) / 2;
    const path = new Path2D();
    const stride = Math.max(1, pitch / 5);
    for (let across = -reach; across < reach; across += gap) {
      let run: [number, number, number][] = [];
      const flush = () => {
        if (run.length > 1) {
          run.forEach(([x, y, h], i) => (i ? path.lineTo(x + sin * h, y - cos * h) : path.moveTo(x + sin * h, y - cos * h)));
          for (let i = run.length - 1; i >= 0; i--) path.lineTo(run[i]![0] - sin * run[i]![2], run[i]![1] + cos * run[i]![2]);
          path.closePath();
        }
        run = [];
      };
      for (let along = -reach; along <= reach; along += stride) {
        // A slight wave keeps the lines from looking ruled.
        const sway = across + Math.sin(along / (pitch * 9) + across * 0.02) * pitch * 0.22;
        const x = width / 2 + cos * along - sin * sway;
        const y = height / 2 + sin * along + cos * sway;
        const [px, py] = [Math.round(x), Math.round(y)];
        let half = 0;
        if (px >= 0 && py >= 0 && px < width && py < height) {
          const at = (py * width + px) * 4;
          if (map[at + 3]! > 100 && Math.abs(map[at + 1]! - code) < 30) half = gain(map[at]! / 255) * gap * 0.5;
        }
        if (half > 0.12) run.push([x, y, half]);
        else flush();
      }
      flush();
    }
    out.fill(path);
  };
  for (const { code, angle } of Object.values(CUTS)) {
    sweep(angle, code, (dark) => (dark < 0.03 ? 0 : Math.min(0.94, 0.08 + dark * 0.86)), pitch);
    // Deep shadows get a second set of lines across the first.
    sweep(angle + 1.15, code, (dark) => (dark < 0.52 ? 0 : (dark - 0.46) * 0.9), pitch * 1.1);
  }
  out.drawImage(ink.canvas, 0, 0);
}

export type { PictureId };

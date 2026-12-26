import { theme } from './tuppence.ts';

type Palette = Record<keyof typeof theme.light, string>;

const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const mix = (a: string, share: number, b: string) => `color-mix(in oklab, ${a} ${share}%, ${b})`;

function tokens(p: Palette): [string, string][] {
  const line = mix(p.rule, 60, p.paper);
  return [
    ...Object.entries(p).map(([name, value]): [string, string] => [kebab(name), value]),
    // The names shadcn/ui components read.
    ['background', p.paper], ['foreground', p.ink],
    ['card', p.paper], ['card-foreground', p.ink],
    ['popover', mix(p.paper, 82, p.stamp)], ['popover-foreground', p.ink],
    ['primary', p.blue], ['primary-foreground', p.onInk],
    ['secondary', p.paperDeep], ['secondary-foreground', p.ink],
    ['muted', p.paperDeep], ['muted-foreground', p.inkSoft],
    ['accent', p.paperDeep], ['accent-foreground', p.ink],
    ['destructive', p.vermilionInk], ['border', line], ['input', p.rule], ['ring', p.vermilion],
    ['success', p.good], ['warning', p.vermilionInk],
    ['chart-1', p.blue], ['chart-2', p.vermilion], ['chart-3', p.inkSoft], ['chart-4', p.good], ['chart-5', p.rule],
    ['sidebar', p.paper], ['sidebar-foreground', p.ink], ['sidebar-primary', p.blue], ['sidebar-primary-foreground', p.onInk],
    ['sidebar-accent', p.paperDeep], ['sidebar-accent-foreground', p.ink], ['sidebar-border', line], ['sidebar-ring', p.vermilion]
  ];
}

const block = (selector: string, rows: [string, string][]) =>
  `${selector} {\n${rows.map(([name, value]) => `  --${name}: ${value};`).join('\n')}\n}\n`;

/** The design tokens as CSS. `pnpm run theme` writes them to a file. */
export function designSystemCss(): string {
  return `/*
 * Design tokens for Tuppence. Written by \`pnpm run theme\` from \`theme\` in
 * src/config/tuppence.ts, so change them there and run it again.
 */

@import '@fontsource-variable/libre-franklin';
@import '@fontsource/chonburi/400.css';
@import '@fontsource/diplomata-sc/400.css';

${block(':root', [
  ['font-body', theme.fonts.body], ['font-display', theme.fonts.display], ['font-legend', theme.fonts.legend],
  ['font-code', 'ui-monospace, SFMono-Regular, Menlo, monospace'],
  ['font-size', '1rem'], ['font-weight-body', '430'], ['font-weight-heading', '400'], ['letter-spacing', '0em'],
  // Cut paper has square corners.
  ['radius', '0rem'], ['spacing', '0.25rem'],
  ['shadow-sm', '0 1px 1px rgb(30 40 30 / 0.22)'],
  ['shadow', '0 1px 2px rgb(30 40 30 / 0.28), 0 3px 8px -3px rgb(30 40 30 / 0.25)'],
  ['shadow-lg', '0 2px 3px rgb(30 40 30 / 0.25), 0 18px 40px -14px rgb(30 40 30 / 0.5)'],
  ...tokens(theme.light)
])}
${block('.dark', [
  ['shadow-sm', '0 1px 1px rgb(0 0 0 / 0.5)'],
  ['shadow', '0 1px 2px rgb(0 0 0 / 0.55), 0 4px 10px -3px rgb(0 0 0 / 0.5)'],
  ['shadow-lg', '0 2px 4px rgb(0 0 0 / 0.5), 0 22px 48px -14px rgb(0 0 0 / 0.8)'],
  ...tokens(theme.dark)
])}`;
}

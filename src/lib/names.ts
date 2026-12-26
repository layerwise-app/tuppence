import { categoryHints } from '~/config/tuppence';
import type { Rule } from './model';

const SMALL = new Set(['and', 'of', 'the', 'at', 'in', 'on', 'for', 'to', 'by']);
const TAIL =
  /[\s,]+(refund|return|reversal|trial|llc|inc|ltd|gmbh|corp|recurring|autopay)\.?$/i;

export type NameRule = Pick<Rule, 'type' | 'match' | 'value' | 'categoryId' | 'enabled'>;

function titleCase(text: string): string {
  return text
    .toLowerCase()
    .split(' ')
    .map((word, i) =>
      i > 0 && SMALL.has(word) ? word
        : word === '&' ? 'and'
          : word.replace(/(^|[-'’./(*])(\p{L})/gu, (_, before: string, letter: string) =>
              before === "'" || before === '’' ? before + letter : before + letter.toUpperCase())
    )
    .join(' ');
}

/** "SQ *BLUE HERON 0921" → "Blue Heron", using the person's rules first. */
export function cleanName(raw: string, rules: Iterable<NameRule>): { name: string; categoryId: string | null } {
  const upper = raw.toUpperCase();
  let text = raw.replace(/\s+/g, ' ').trim();
  const prefixes: string[] = [];
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (rule.type === 'rename' && upper.includes(rule.match.toUpperCase()))
      return { name: rule.value, categoryId: rule.categoryId };
    if (rule.type === 'prefix') prefixes.push(rule.match.toUpperCase());
  }
  for (let again = true, i = 0; again && i < 4; i++) {
    again = false;
    for (const prefix of prefixes)
      if (text.toUpperCase().startsWith(prefix)) {
        text = text.slice(prefix.length).trim();
        again = true;
      }
  }
  for (let i = 0; i < 4; i++) {
    const before = text;
    text = text
      // Store numbers, card endings, dates, and phone numbers at the end.
      .replace(/[\s,]+(#\s?\d+|\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?|x{2,}\d+|\*+\d+|[\d-]{2,})$/i, '')
      .replace(TAIL, '')
      .trim();
    if (text === before) break;
  }
  if (!text) text = raw.trim() || 'No description';
  const shouting = text === text.toUpperCase() || text === text.toLowerCase();
  return { name: (shouting ? titleCase(text) : text).slice(0, 80), categoryId: null };
}

const hints = categoryHints.map(([id, words]) => [id, new RegExp(`(^|[^a-z])(${words})`, 'i')] as const);

export function guessCategory(raw: string, amount: number): string {
  for (const [id, pattern] of hints) {
    if (id === 'pay' && amount <= 0) continue;
    if (pattern.test(raw)) return id;
  }
  return 'other';
}

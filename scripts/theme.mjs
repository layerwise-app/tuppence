// Writes src/styles/design-system.css from `theme` in src/config/tuppence.ts.
import { writeFileSync } from 'node:fs';
import { designSystemCss } from '../src/config/design-system.ts';

writeFileSync(new URL('../src/styles/design-system.css', import.meta.url), designSystemCss());
console.log('Wrote src/styles/design-system.css');

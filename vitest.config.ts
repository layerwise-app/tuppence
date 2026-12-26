import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const path = (file: string) => fileURLToPath(new URL(file, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^~\//, replacement: `${path('./src')}/` },
      { find: 'cloudflare:workers', replacement: path('./tests/support/workers.ts') }
    ]
  },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' }
});

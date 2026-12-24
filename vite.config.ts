import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import preact from '@preact/preset-vite';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Lists every built file in the service worker, so the whole app is stored on first visit. */
const offline = (): Plugin => ({
  name: 'offline', apply: 'build',
  closeBundle() {
    const files = (readdirSync('dist', { recursive: true, withFileTypes: true }))
      .filter((f) => f.isFile() && f.name !== 'sw.js')
      .map((f) => `${f.parentPath}/${f.name}`.replaceAll('\\', '/').replace(/^.*?dist\//, '')).sort();
    const hash = createHash('sha256');
    for (const f of files) hash.update(f).update(readFileSync(`dist/${f}`));
    writeFileSync('dist/sw.js', readFileSync('src/sw.js', 'utf8')
      .replace('__VERSION__', hash.digest('hex').slice(0, 12))
      .replace('[/*FILES*/]', JSON.stringify(['./', ...files])));
  },
});
export default defineConfig({ base: '/spatial-trainer/', plugins: [preact(), offline()], build: { target: 'safari16' }, test: { testTimeout: 120000 } });

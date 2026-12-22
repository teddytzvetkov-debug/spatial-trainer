/** Draws the app icon from the app's own geometry. Run: npm run icons */
import { chromium } from 'playwright';
import { boxOf, drawCube } from '../src/draw/draw.ts';
const inks = drawCube({ front: { g: 'arrow', t: 0 }, right: { g: 'bar', t: 1 }, top: { g: 'dot', t: 0 } });
const b = boxOf(inks, 0.75);
const css: Record<string, string> = { face: 'fill:#fdfefb', shade: 'fill:#38564a', mark: 'fill:#14251d', line: 'fill:none;stroke:#14251d;stroke-width:.07;stroke-linejoin:round' };
const size = Math.max(b.w, b.h);
const paths = inks.map((k) => `<path style="${k.cls === 'mark' && k.polys[0]!.length === 32 ? 'fill:#c2470a' : css[k.cls]}" opacity="${k.opacity ?? 1}" fill-rule="evenodd" d="${k.polys.map((p) => 'M' + p.map((q) => q.join(' ')).join('L') + 'Z').join('')}"/>`).join('');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.x - (size - b.w) / 2} ${b.y - (size - b.h) / 2} ${size} ${size}" style="display:block;width:100vw;height:100vh;background:#cfdcc5">${paths}</svg>`;
const browser = await chromium.launch({ channel: 'chrome' });
for (const s of [180, 192, 512]) {
  const page = await browser.newPage({ viewport: { width: s, height: s } });
  await page.setContent(`<body style="margin:0">${svg}`);
  await page.screenshot({ path: `public/icon-${s}.png` });
}
await browser.close();

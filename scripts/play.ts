/** Plays the built app in WebKit at iPhone sizes: checks layout, tap sizes and answers. Run after a build. */
import { chromium, webkit } from 'playwright';
import { preview } from 'vite';
import { buildQuestion } from '../src/engine/build';
import { LEVELS } from '../src/engine/types';

const server = await preview({ preview: { port: 4179 } });
const url = 'http://localhost:4179/spatial-trainer/';
const problems: string[] = [];
const want = new Map<string, string>();
for (const l of LEVELS) for (let i = 0; i < 60; i++) {
  const q = buildQuestion(`NET-${l}-${String(200000 + i)}`);
  const k = `${l}-${q.format}`;
  if (!want.has(k)) want.set(k, q.id);
}
const browser = await webkit.launch();
for (const [name, size, dark] of [['big', { width: 393, height: 852 }, false], ['dark', { width: 393, height: 852 }, true], ['small', { width: 375, height: 553 }, false]] as const) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: dark ? 'dark' : 'light' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`${name}: ${m.text()}`); });
  await page.goto(url);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `shots/${name}-home.png` });
  const fits = async (what: string) => {
    const bad = await page.evaluate(() => {
      const out: string[] = [];
      const d = document.documentElement;
      if (d.scrollWidth > innerWidth) out.push('sideways scroll');
      if (document.querySelector('.practice') && !(innerHeight <= 640 && document.querySelector('.after')) && d.scrollHeight > innerHeight + 1) out.push(`overflows by ${d.scrollHeight - innerHeight}`);
      for (const b of document.querySelectorAll('.practice button')) { const r = b.getBoundingClientRect(); if (r.height < 43.5 || r.width < 43.5) out.push(`small target ${b.textContent} ${r.width}x${r.height}`); }
      const st = document.querySelector('.stage')?.getBoundingClientRect(); if (st && st.height < 120) out.push('picture only ' + st.height + ' tall');
      const a = document.querySelector('.after');
      if (a && a.scrollHeight > a.clientHeight + 1) out.push(`answer panel cut by ${a.scrollHeight - a.clientHeight}`);
      return out;
    });
    bad.forEach((b) => problems.push(`${name} ${what}: ${b}`));
  };
  for (const [k, id] of want) {
    await page.goto(url);
    await page.click('summary');
    await page.fill('#seed', id);
    await page.click('form button');
    await page.waitForSelector('.option');
    await fits(k);
    await page.screenshot({ path: `shots/${name}-${k}-q.png` });
    const q = buildQuestion(id);
    await page.click(`.option:nth-child(${((q.answer + 1) % 4) + 1})`);
    await page.waitForTimeout(name === 'big' ? 1700 : 100);
    if (name === 'big') await page.screenshot({ path: `shots/${name}-${k}-mid.png` });
    await page.waitForTimeout(name === 'big' ? 2400 : 4000);
    await fits(`${k} after`);
    await page.screenshot({ path: `shots/${name}-${k}-a.png` });
  }
  // A real run of 12 questions, answered correctly by seed.
  await page.goto(url);
  await page.click('.levels label:nth-of-type(4)');
  await page.click('.dock button');
  for (let i = 0; i < 12; i++) {
    const id = (await page.textContent('.seed span'))!.replace('Seed ', '');
    await page.click(`.option:nth-child(${buildQuestion(id).answer + 1})`);
    if (!(await page.textContent('.after h1'))!.includes('Right')) problems.push(`${name}: ${id} marked wrong`);
    if (i === 0) { await page.click('.seed button'); await page.screenshot({ path: `shots/${name}-right.png` }); }
    await page.click('.primary');
  }
  await page.click('.icon');
  await page.waitForTimeout(300);
  const rec = await page.textContent('.levels label:nth-of-type(4) em');
  if (rec !== '12/12') problems.push(`${name}: history shows ${rec}`);
  await ctx.close();
}
await browser.close();

// Offline, in Chrome (Playwright can't drive WebKit service workers).
const chrome = await chromium.launch({ channel: 'chrome' });
const ctx = await chrome.newContext();
const page = await ctx.newPage();
await page.goto(url);
await page.evaluate(() => navigator.serviceWorker.ready);
await page.waitForTimeout(500);
await page.reload();
await server.close();
await ctx.setOffline(true);
await page.reload();
await page.click('.dock button');
await page.waitForSelector('.option');
console.log('offline reload works');
await chrome.close();
console.log(want.size, 'formats per size;', problems.length ? problems.join('\n') : 'no problems');
process.exit(problems.length ? 1 : 0);

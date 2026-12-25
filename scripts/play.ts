/** Plays the built app in WebKit at iPhone and iPad sizes: checks layout, tap sizes and answers. Run after a build. PADS=1 runs only the drawing part. */
import { chromium, webkit } from 'playwright';
import { readFileSync } from 'node:fs';
import { preview } from 'vite';
import { buildQuestion } from '../src/engine/build';
import { choiceOf, LEVELS } from '../src/engine/types';
import type { ViewsBody } from '../src/questions/views';
import { answerSheet, ends, gridSize, lineCount, type Drawing } from '../src/questions/views/grade';

/** WebKit on Windows sometimes never finishes closing. Don't let that hang the run. */
const shut = (b: { close(): Promise<void> }) => Promise.race([b.close(), new Promise<void>((r) => setTimeout(r, 5000))]);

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
for (const [name, size, dark] of [['big', { width: 393, height: 852 }, false], ['dark', { width: 393, height: 852 }, true], ['small', { width: 375, height: 553 }, false], ['se', { width: 375, height: 667 }, false], ['ipad', { width: 1032, height: 1376 }, false], ['ipadwide', { width: 1376, height: 1032 }, true]] as const) {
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
      if (document.querySelector('.practice') && !(innerHeight <= 700 && document.querySelector('.after, .s-grade')) && !(innerHeight <= 640 && document.querySelector('.s-halfway')) && d.scrollHeight > innerHeight + (innerHeight <= 600 && document.querySelector('.s-pad-draw') ? 51 : 1)) out.push(`overflows by ${d.scrollHeight - innerHeight}`);
      for (const b of document.querySelectorAll('.practice button')) { const r = b.getBoundingClientRect(); if (r.height < 43.5 || r.width < 43.5) out.push(`small target ${b.textContent} ${r.width}x${r.height}`); }
      const st = document.querySelector('.stage')?.getBoundingClientRect(); if (st && st.height < (innerHeight <= 640 ? 100 : 120)) out.push('picture only ' + st.height + ' tall');
      const a = document.querySelector('.after');
      if (a && a.scrollHeight > a.clientHeight + 1) out.push(`answer panel cut by ${a.scrollHeight - a.clientHeight}`);
      return out;
    });
    bad.forEach((b) => problems.push(`${name} ${what}: ${b}`));
  };
  const ipad = name.startsWith('ipad'), only = !!process.env.PADS;
  for (const [k, id] of only ? [] : ipad ? [...want].slice(0, 6) : want) {
    await page.goto(url);
    await page.click('details:nth-of-type(2) summary');
    await page.fill('#seed', id);
    await page.click('form button');
    await page.waitForSelector('.practice');
    const q = buildQuestion(id);
    const shot = (n: string) => page.screenshot({ path: `shots/${name}-${k}-${n}.png` });
    if (await page.$('.s-think')) {
      if (await page.$('.option')) problems.push(`${name} ${k}: options visible too early`);
      await fits(`${k} think`); await shot('0');
      await page.click('.primary');
    }
    await fits(k); await shot('1');
    const bad = (choiceOf(q).answer + 1) % 4;
    await page.click(`.option:nth-child(${bad + 1})`);
    await fits(`${k} retry`); await shot('2');
    if (!(await page.isDisabled(`.option:nth-child(${bad + 1})`))) problems.push(`${name} ${k}: wrong option still open`);
    if (await page.$('.after')) problems.push(`${name} ${k}: answer shown before the second try`);
    await page.click(`.option:nth-child(${((choiceOf(q).answer + 2) % 4) + 1})`);
    await page.waitForTimeout(1900);
    await fits(`${k} halfway`); await shot('3');
    await page.click(`.places button:nth-child(${(choiceOf(q).answer % 5) + 1})`);
    await page.waitForTimeout(3300);
    await fits(`${k} after`); await shot('4');
  }

  // Drawing views: one miss with the full loop, one all correct, one not sure, at each level.
  await page.goto(url);
  await page.click('.tabs button:has-text("Drawing views")');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `shots/${name}-V-home.png` });
  await page.click('.tabs button:has-text("Draw on paper")');
  for (const l of only ? [] : [1, 2, 3]) {
    await page.click(`.levels label:nth-of-type(${l})`);
    await page.click('.dock button');
    const shot = async (n: string) => { await fits(`view ${l} ${n}`); await page.screenshot({ path: `shots/${name}-V${l}-${n}.png` }); };
    await shot('0draw');
    await page.click('.primary');
    await shot('1grade');
    const n = await page.locator('.checks label').count();
    if (n !== [3, 4, 5][l - 1]) problems.push(`${name} view ${l}: ${n} checks`);
    for (let i = 1; i < n; i++) await page.click(`.checks label:nth-of-type(${i})`);
    await page.click('.primary');
    await shot('2turn');
    await page.click('.tabs button:first-child');
    await page.waitForTimeout(900);
    await shot('3front');
    await page.click('.primary');
    if (await page.locator('.stage svg').count()) problems.push(`${name} view ${l}: something to copy while redrawing`);
    await shot('4redraw');
    await page.click('.primary');
    await shot('5compare');
    await page.click('.primary');
    await page.waitForSelector('.s-draw');
    await page.click('.primary');
    for (let i = 1; i <= n; i++) await page.click(`.checks label:nth-of-type(${i})`);
    await page.click('.primary');
    await shot('6won');
    await page.click('.primary');
    await page.waitForSelector('.s-draw');
    await page.click('.unsure');
    await page.waitForSelector('.s-turn');
    await page.click('.icon');
    await page.waitForTimeout(200);
    const got = (await page.locator(`.levels label:nth-of-type(${l}) em`).allTextContents()).join();
    if (/\d/.test(got ?? '')) problems.push(`${name} view ${l}: paper drawings were scored: ${got}`);
  }

  // The same on the drawing pad, with real strokes: a miss then fixed from memory, all correct, not sure.
  await page.click('.tabs button:has-text("Draw on screen")');
  for (const l of [1, 2, 3]) {
    await page.click(`.levels label:nth-of-type(${l})`);
    await page.click('.dock button');
    const shot = async (n: string) => { await fits(`pad ${l} ${n}`); await page.screenshot({ path: `shots/${name}-P${l}-${n}.png` }); };
    const question = async () => { const q = buildQuestion((await page.textContent('.seed span'))!.replace('Seed ', '')).body as ViewsBody; return { ...q, n: gridSize(q.asked), sheet: answerSheet(q.cells, q.lines, q.asked, 0, 0) }; };
    const drag = async (d: Drawing, n: number) => {
      const box = (await page.locator('.pad .grid').boundingBox())!, u = box.width / (n + 1);
      const px = (p: readonly [number, number]) => [box.x + (p[0] + 0.5) * u, box.y + (n - p[1] + 0.5) * u] as const;
      for (const kind of ['visible', 'hidden'] as const) {
        const left = new Set([...d].filter(([, k]) => k === kind).map(([s]) => s));
        if (!left.size) continue;
        await page.click(`.tools button:has-text("${kind === 'visible' ? 'Solid' : 'Dashed'}")`);
        while (left.size) {
          // Follow straight runs, as a person would.
          const [a, b] = ends([...left][0]!); left.delete(`${a} ${b}`);
          let end = b;
          for (;;) {
            const nx = [end[0] + b[0] - a[0], end[1] + b[1] - a[1]] as const;
            if (!left.delete(`${end} ${nx}`)) break;
            end = nx;
          }
          await page.mouse.move(...px(a)); await page.mouse.down(); await page.mouse.move(...px(end), { steps: 3 }); await page.mouse.up();
        }
      }
    };
    let q = await question();
    const cell = await page.locator('.pad .grid').evaluate((e) => e.getBoundingClientRect().width) / (q.n + 1);
    if (cell < (size.height < 600 ? 24 : 30)) problems.push(`${name} pad ${l}: dots only ${cell.toFixed(0)} apart`);
    if (!(await page.isDisabled('.primary'))) problems.push(`${name} pad ${l}: empty grid can be checked`);
    const cut = new Map(q.sheet); cut.delete([...cut.keys()][0]!);
    await drag(cut, q.n);
    await shot('0draw');
    await page.click('.primary');
    if (await page.$('.s-pad-draw')) problems.push(`${name} pad ${l}: held back a complete layout`);
    await shot('1turn');
    if (lineCount(q.sheet.keys()) > 1 && !(await page.textContent('.found'))!.includes('missing')) problems.push(`${name} pad ${l}: missing edge not named`);
    await page.click('.act button, .primary');
    if (await page.locator('.look, .still, .stage').count()) problems.push(`${name} pad ${l}: something to copy while redrawing`);
    await drag(l === 2 ? cut : q.sheet, q.n);
    await shot('2redraw');
    await page.click('.primary');
    await shot('3result');
    if ((await page.textContent('.ask h1')) !== (l === 2 ? 'Here’s the difference' : 'You’ve got it now')) problems.push(`${name} pad ${l}: redraw judged wrongly`);
    await page.click('.primary');
    await page.waitForSelector('.s-pad-draw');
    q = await question();
    // Undo and erase must get back to a clean drawing.
    await drag(q.sheet, q.n);
    const count = () => page.locator('.pad .grid svg').getAttribute('aria-label');
    const full = await count();
    await page.click('.tools button:has-text("Clear")');
    await page.click('.tools button:has-text("Undo")');
    if ((await count()) !== full) problems.push(`${name} pad ${l}: undo did not restore a cleared grid`);
    if (l > 1) {
      const lone = new Map([...q.sheet].filter(([k]) => ends(k).every((p) => p[1] <= Math.max(...q.cells.map((c) => c[1])) + 1 && p[0] <= Math.max(...q.cells.map((c) => c[0])) + 1)));
      await page.click('.tools button:has-text("Clear")');
      await drag(lone, q.n);
      await page.click('.primary');
      if (!(await page.$('.s-pad-draw .hint'))) problems.push(`${name} pad ${l}: missing views not pointed out`);
      await shot('4warn');
      await page.click('.tools button:has-text("Clear")');
      await drag(q.sheet, q.n);
    }
    await page.click('.primary');
    await shot('5won');
    if (!(await page.$('.s-pad-won'))) problems.push(`${name} pad ${l}: correct drawing refused`);
    await page.click('.primary');
    await page.waitForSelector('.s-pad-draw');
    if (l === 1) {
      // A hand rests on the grid, then the Pencil draws, then the hand moves.
      const label = await page.evaluate(async () => {
        const g = document.querySelector<HTMLElement>('.pad .grid')!, r = g.getBoundingClientRect(), u = r.width / 7;
        const fire = (type: string, id: number, kind: string, x: number, y: number) => g.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: kind, bubbles: true, clientX: r.left + (x + 0.5) * u, clientY: r.top + (y + 0.5) * u }));
        fire('pointerdown', 50, 'touch', 4, 5); fire('pointermove', 50, 'touch', 5, 5);
        fire('pointerdown', 51, 'pen', 1, 1); fire('pointermove', 51, 'pen', 3, 1);
        fire('pointermove', 50, 'touch', 6, 5); fire('pointerup', 51, 'pen', 3, 1); fire('pointerup', 50, 'touch', 6, 5);
        await new Promise((ok) => setTimeout(ok, 100));
        fire('pointerdown', 52, 'touch', 4, 5); fire('pointermove', 52, 'touch', 6, 5); fire('pointerup', 52, 'touch', 6, 5);
        await new Promise((ok) => setTimeout(ok, 100));
        return g.querySelector('svg')!.getAttribute('aria-label');
      });
      if (!label?.includes(', 2 line')) problems.push(`${name}: a resting hand drew on the grid: ${label}`);
    }
    await page.click('.unsure');
    await page.waitForSelector('.s-pad-turn');
    await shot('6stuck');
    await page.click('.icon');
    await page.waitForTimeout(200);
    const got = await page.textContent(`.levels label:nth-of-type(${l}) em`);
    if (got !== '1/31 not sure') problems.push(`${name} pad ${l}: history shows ${got}`);
  }
  await page.click('.tabs button:has-text("Cube nets")');
  if (only || ipad) { await page.goto(url); await page.waitForTimeout(300); await page.screenshot({ path: `shots/${name}-home2.png` }); await ctx.close(); continue; }

  // A real run at level 4: 17 right, 1 not sure, 2 wrong. Should end by moving up to level 5.
  await page.goto(url);
  await page.click('.levels label:nth-of-type(4)');
  await page.click('.dock button');
  for (let i = 0; i < 20; i++) {
    const id = (await page.textContent('.seed span'))!.replace('Seed ', '');
    const { answer } = choiceOf(buildQuestion(id));
    if (i === 3) { await page.click('.unsure'); await page.click('.unsure'); }
    else {
      if (await page.$('.s-think')) await page.click('.primary');
      if (i === 5 || i === 6) {
        await page.click(`.option:nth-child(${((answer + 1) % 4) + 1})`);
        await page.click(`.option:nth-child(${answer + 1})`);
        await page.click('.places button:first-child');
        if (!(await page.textContent('.after h1'))!.includes('second try')) problems.push(`${name}: ${id} second try not recognised`);
      } else {
        await page.click(`.option:nth-child(${answer + 1})`);
        if (!(await page.textContent('.after h1'))!.includes('Right')) problems.push(`${name}: ${id} marked wrong`);
      }
    }
    if (i === 19) {
      await page.screenshot({ path: `shots/${name}-move.png` });
      if (!(await page.textContent('.move').catch(() => ''))!.includes('level 5')) problems.push(`${name}: did not move up`);
    }
    await page.waitForTimeout(150);
    await page.click('.primary');
  }
  if (!(await page.textContent('.bar'))!.includes('Level 5')) problems.push(`${name}: still on the old level`);
  await page.click('.icon');
  await page.waitForTimeout(300);
  const rec = await page.textContent('.levels label:nth-of-type(4) em');
  if (rec !== '17/201 not sure') problems.push(`${name}: history shows ${rec}`);
  await page.screenshot({ path: `shots/${name}-progress.png`, fullPage: true });
  await ctx.close();
}
await shut(browser);

// An existing phone: version 1 data must survive the upgrade, then an export and import.
{
  const b = await webkit.launch();
  const ctx = await b.newContext({ acceptDownloads: true });
  const page = await ctx.newPage();
  await page.goto(url + 'barlow-LICENSE.txt');
  await page.evaluate(() => new Promise<void>((ok, no) => {
    const r = indexedDB.open('spatial-trainer', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('attempts', { autoIncrement: true }); r.result.createObjectStore('reports', { keyPath: 'id' }); };
    r.onsuccess = () => {
      const tx = r.result.transaction(['attempts', 'reports'], 'readwrite');
      for (let i = 0; i < 40; i++) tx.objectStore('attempts').add({ id: `NET-2-OLD${100 + i}`, at: 1000 + i, type: 'NET', level: 2, format: 'whichCube', engine: 1, choice: i % 4, right: i % 3 === 0, tag: i % 3 ? 'mirror' : null, ms: 5000 + i, mode: 'practice' });
      tx.objectStore('reports').put({ id: 'NET-2-OLD100', at: 9, engine: 1, choice: 1 });
      tx.oncomplete = () => { r.result.close(); ok(); };
      tx.onerror = () => no(tx.error);
    };
  }));
  const exportText = async () => {
    await page.click('details:nth-of-type(1) summary');
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('text=/^Export/')]);
    return readFileSync((await d.path())!, 'utf8');
  };
  await page.goto(url);
  await page.waitForSelector('text=Export 40 answers', { state: 'attached' });
  const one = await exportText();
  const saved = JSON.parse(one);
  const kept = saved.attempts.every((a: any, i: number) => a.at === 1000 + i && a.ms === 5000 + i && a.right === (i % 3 === 0) && a.first === (i % 3 ? 'wrong' : 'right') && a.thinkMs === null);
  if (saved.attempts.length !== 40 || !kept || saved.reports.length !== 1) problems.push('upgrade lost or changed old answers');
  const file = { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(one) };
  await page.setInputFiles('input[type=file]', file);
  await page.waitForSelector('text=already here');
  const fresh = await (await b.newContext()).newPage();
  await fresh.goto(url);
  await fresh.click('details:nth-of-type(1) summary');
  await fresh.setInputFiles('input[type=file]', { ...file, buffer: Buffer.from(one.slice(0, 200)) });
  await fresh.waitForSelector('text=isn’t a Spatial Trainer backup');
  await fresh.setInputFiles('input[type=file]', file);
  await fresh.waitForSelector('text=Added 40 answers');
  await fresh.reload();
  await fresh.waitForSelector('text=Export 40 answers', { state: 'attached' });
  console.log('old data upgraded, exported and restored on a clean device');
  await shut(b);
}

// Offline, in Chrome (Playwright can't drive WebKit service workers).
const chrome = await chromium.launch({ channel: 'chrome' });
const ctx = await chrome.newContext();
const page = await ctx.newPage();
await page.goto(url);
await page.evaluate(() => navigator.serviceWorker.ready);
await page.waitForTimeout(500);
await page.reload();
void server.close(); // not awaited: an idle connection can hold it open forever
await ctx.setOffline(true);
await page.reload();
await page.click('.dock button');
await page.waitForSelector('.option');
console.log('offline reload works');
await shut(chrome);
console.log(want.size, 'formats per size;', problems.length ? problems.join('\n') : 'no problems');
process.exit(problems.length ? 1 : 0);

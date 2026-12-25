import { describe, expect, it } from 'vitest';
import { buildQuestion, questionId } from '../src/engine/build';
import { HALFWAY, visibleShare } from '../src/draw/camera';
import { makeRng } from '../src/engine/rng';
import { typeByKey } from '../src/engine/registry';
import { choiceOf, LEVELS, type Level } from '../src/engine/types';
import { ALL_NETS, variants } from '../src/geometry/net';
import { landingFor, placeByFolding, placeByRolling, PLACES } from '../src/questions/nets/landing';
import type { NetBody } from '../src/questions/nets/model';
import { fromFile, missingFrom, toFile, upgrade, type Attempt } from '../src/store/model';
import { features, pickQuestion } from '../src/training/pick';
import { commonMistake, due, nextLevel, recent } from '../src/training/progress';
import { Stopwatch } from '../src/training/stopwatch';

let clock = 1000;
const row = (over: Partial<Attempt> = {}): Attempt => ({
  id: `NET-3-${clock}`, at: (clock += 1000), type: 'NET', level: 3, format: 'whichCube', engine: 2, mode: 'practice', first: 'right',
  choice: 0, tag: null, ms: 9000, thinkMs: 6000, chooseMs: 3000, retry: null, retryRight: null, landing: null, revisit: null, checklist: null, item: null, graded: null, ...over,
});
const wrong = (tag = 'mirror', over: Partial<Attempt> = {}) => row({ first: 'wrong', tag, ...over });
const many = (n: number, f: () => Attempt) => Array.from({ length: n }, f);

describe('the halfway question', () => {
  it('has the same answer by folding and by rolling, for every net and every square', () => {
    for (const s of ALL_NETS.flatMap(variants)) for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) if (r !== c) {
      const a = placeByFolding(s, r, c);
      expect(a).not.toBeNull();
      expect(placeByRolling(s, r, c)).toBe(a);
    }
  });
  it('has no side that is a safe guess', () => {
    for (const l of LEVELS) {
      const n = PLACES.map(() => 0);
      for (let i = 0; i < 2000; i++) {
        const q = buildQuestion(questionId('NET', l, String(500000 + i)));
        n[landingFor(q.body as NetBody, (choiceOf(q).answer + 1) % 4).answer]!++;
      }
      console.log(`L${l} landing sides`, Object.fromEntries(PLACES.map((p, i) => [p, n[i]])));
      expect(Math.max(...n) / 2000).toBeLessThan(0.3);
    }
  });
  it('exists for every question and wrong pick', () => {
    for (const l of LEVELS) for (let i = 0; i < 300; i++) {
      const q = buildQuestion(questionId('NET', l, String(300000 + i)));
      for (const pick of [null, 0, 1, 2, 3]) {
        const x = landingFor(q.body as NetBody, pick);
        expect(PLACES[x.answer]).toBe(placeByRolling(x.net.shape, x.root, x.cell));
        expect(x.cell).not.toBe(x.root);
        expect(visibleShare(x.net.shape, x.root, x.cell, HALFWAY)).toBeGreaterThan(0.3);
      }
    }
  });
});

it('hints never name the answer', () => {
  for (const l of LEVELS) for (let i = 0; i < 1000; i++) {
    const q = buildQuestion(questionId('NET', l, String(400000 + i)));
    const hints = [0, 1, 2, 3].flatMap((c) => typeByKey('NET')!.explain(q, c)?.hint ?? []);
    expect(hints.length).toBe(3);
    for (const h of hints) expect(h).not.toMatch(/\b[ABCD]\b|°|\bupside|quarter|half/);
  }
});

describe('levels', () => {
  const run = (right: number, level: Level = 3) => [...many(20 - right, () => wrong('mirror', { level })), ...many(right, () => row({ level }))];
  it('moves up at 85%, down below 65%, and waits for 20 answers', () => {
    expect(nextLevel(run(17), 'NET', 3)).toBe(4);
    expect(nextLevel(run(16), 'NET', 3)).toBe(3);
    expect(nextLevel(run(13), 'NET', 3)).toBe(3);
    expect(nextLevel(run(12), 'NET', 3)).toBe(2);
    expect(nextLevel(many(19, () => row()), 'NET', 3)).toBe(3);
    expect(nextLevel(run(20, 5), 'NET', 5)).toBe(5);
    expect(nextLevel(run(0, 1), 'NET', 1)).toBe(1);
  });
  it('asks for 20 new answers after coming back to a level', () =>
    expect(nextLevel([...run(20), row({ level: 4 }), ...many(5, () => row())], 'NET', 3)).toBe(3));
  it('counts "not sure" as not right but keeps it apart from wrong', () => {
    const log = [...many(4, () => row({ first: 'unsure', choice: null })), ...many(16, () => row())];
    expect(nextLevel(log, 'NET', 3)).toBe(3);
    expect(recent(log, 'NET', 3)).toEqual({ right: 16, wrong: 0, unsure: 4, total: 20 });
  });
  it('scores only the last 20, and not answers from the old engine', () => {
    expect(recent([...many(30, () => wrong()), ...many(20, () => row())], 'NET', 3).right).toBe(20);
    expect(recent(many(20, () => row({ engine: 1 })), 'NET', 3).total).toBe(0);
  });
});

it('names the most common mistake', () => {
  const log = [...many(3, () => wrong('quarter-turn')), ...many(5, () => wrong('mirror')), wrong('possible-mirror'), row()];
  expect(commonMistake(log, 'NET')).toEqual({ name: 'Mirror images', count: 6, of: 9 });
  expect(commonMistake([wrong(), wrong()], 'NET')).toBeNull();
});

describe('mistakes coming back', () => {
  const day = 86400000;
  it('waits 4 questions, then 1, 3 and 7 days, then retires', () => {
    const log = [wrong()];
    expect(due(log, 'NET', 3, clock)).toEqual([]);
    log.push(...many(4, () => row()));
    expect(due(log, 'NET', 3, clock).map((p) => p.key)).toEqual(['whichCube:mirror']);
    for (const wait of [1, 3, 7]) {
      const at = clock;
      log.push(row({ at, revisit: 'whichCube:mirror' }));
      expect(due(log, 'NET', 3, at + wait * day - 1)).toEqual([]);
      expect(due(log, 'NET', 3, at + wait * day).length).toBe(1);
      clock = at + wait * day;
    }
    log.push(row({ revisit: 'whichCube:mirror' }));
    expect(due(log, 'NET', 3, clock + 99 * day)).toEqual([]);
  });
  it('starts over when missed again', () => {
    const log = [wrong(), ...many(4, () => row()), wrong('mirror', { revisit: 'whichCube:mirror' })];
    expect(due(log, 'NET', 3, clock + 99 * day)).toEqual([]);
  });
  it('returns as a different question with the same trap', async () => {
    const rng = makeRng('revisit');
    for (const [level, format, tag] of [[1, 'opposite', 'adjacent'], [3, 'whichCube', 'half-turn'], [3, 'notCube', 'possible-opposite'], [4, 'missing', 'quarter-turn'], [5, 'sameCube', 'swapped'], [4, 'edge', 'unsure']] as const) {
      const log = [wrong(tag, { level, format, ...(tag === 'unsure' ? { first: 'unsure' as const, tag: null } : {}) }), ...many(4, () => row({ level }))];
      let back = 0;
      for (let i = 0; i < 60; i++) {
        const { q, revisit } = await pickQuestion(log, 'NET', level, clock, rng.next);
        if (revisit) { back++; expect(features(q, { key: revisit, format, tag })).toBe(true); }
      }
      expect(back).toBeGreaterThan(8);
    }
  });
});

it('the stopwatch ignores time in the background', () => {
  let t = 0;
  const w = new Stopwatch(() => t);
  w.start(); t = 5000; w.pause(); t = 600000; w.start(); t = 602000;
  expect(w.lap()).toBe(7000);
  t = 603000;
  expect(w.lap()).toBe(1000);
});

describe('backups', () => {
  const old = { id: 'NET-1-AAAAAA', at: 5, type: 'NET', level: 1, format: 'whichCube', engine: 1, choice: 2, right: false, tag: 'mirror', ms: 4000, mode: 'practice' };
  it('survive a round trip', () => {
    const b = { attempts: [row(), wrong(), row({ first: 'unsure', choice: null })], reports: [{ id: 'NET-1-AAAAAA', at: 1, engine: 2, choice: null }] };
    expect(fromFile(toFile(b, new Date(0)))).toEqual(b);
  });
  it('upgrade old answers without losing anything', () => {
    expect(upgrade(old)).toMatchObject({ ...old, first: 'wrong', thinkMs: null, retry: null });
  });
  it('add only what is missing', () => {
    const a = row(), b = row();
    expect(missingFrom([a], [a, b, b])).toEqual([b]);
  });
  it('treat drawings from before app grading as self-graded, and leave them out of scores', () => {
    const { graded, ...before } = row({ checklist: { outline: true } });
    expect(graded).toBeNull();
    expect(upgrade(before).graded).toBe('self');
    expect(recent([upgrade(before)], 'NET', 3).total).toBe(0);
  });
  it('refuse damaged or foreign files', () => {
    for (const bad of ['', '{}', '[]', '{"app":"other"}', JSON.stringify({ app: 'spatial-trainer', format: 2, attempts: [{ ...row(), level: 9 }], reports: [] }),
      JSON.stringify({ app: 'spatial-trainer', format: 3, attempts: [], reports: [] })]) expect(() => fromFile(bad)).toThrow();
  });
});

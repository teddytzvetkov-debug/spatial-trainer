import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { buildQuestion, questionId } from '../src/engine/build';
import { ENGINE_VERSION, LEVELS } from '../src/engine/types';

/** A seed must keep giving the same question. If this changes on purpose, raise ENGINE_VERSION and update the value. */
it('cube-net seeds still give the questions they gave when engine 2 was released', () => {
  const h = createHash('sha256');
  for (const l of LEVELS) for (let i = 0; i < 400; i++) {
    const q = buildQuestion(questionId('NET', l, String(600000 + i))) as any;
    h.update(JSON.stringify([q.id, q.format, q.response?.answer ?? q.answer, q.body]));
  }
  expect([ENGINE_VERSION, h.digest('hex').slice(0, 16)]).toEqual([2, '9d122a7798e0a9e4']);
});

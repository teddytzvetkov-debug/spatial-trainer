import { choiceOf, type QuestionType } from '../../engine/types';
import { explain } from './diagnose';
import { generate } from './generate';
import type { NetBody } from './model';
import { verify } from './verify';

export const netsType: QuestionType<NetBody> = {
  key: 'NET',
  name: 'Cube nets',
  levels: {
    1: { title: 'Strip nets', detail: 'Four in a row plus two. Plain marks.' },
    2: { title: 'All 11 nets', detail: 'Every shape a cube can unfold into.' },
    3: { title: 'Arrows and stripes', detail: 'Which way a mark points now matters.' },
    4: { title: 'Near misses', detail: 'Repeated marks, one quarter turn apart.' },
    5: { title: 'Work backward', detail: 'From cube to net, and from net to net.' },
  },
  generate,
  verify,
  explain: (d, choice) => explain(d.body, choiceOf(d).answer, choice),
  picturable: (d, level) => level >= 3 && ['whichCube', 'edge', 'missing', 'sameCube'].includes(d.format),
};

import type { ComponentChildren } from 'preact';
import type { Question } from '../engine/types';
import { boxOf, drawCube, drawNet, drawTile, matchBoxes, type Ink } from '../draw/draw';
import { edgeTags, halfwayScene, scenesFor, type Scene } from '../draw/replay';
import { buildQuestion, newSeed, questionId } from '../engine/build';
import { landingFor, PLACES } from '../questions/nets/landing';
import { paint } from '../geometry/cube';
import { viewFault } from '../questions/nets/diagnose';
import { LETTERS, type NetBody } from '../questions/nets/model';
import { Picture } from './Picture';

/** How a question type appears. Add an entry to VIEWS for each new type. */
export interface TypeView {
  /** `hidden` while the options are still covered: leave out anything that gives them away. */
  Stimulus(p: { q: Question<any>; hidden: boolean }): ComponentChildren;
  /** Option pictures. After an answer, the picked wrong option can show where its fault is. */
  options(q: Question<any>, revealed: number | null): ComponentChildren[];
  scenes(q: Question<any>, choice: number | null): Scene[];
  /** Small options go in one row of four, leaving more room for the picture. */
  row(q: Question<any>): boolean;
  /** What to say after a right answer. */
  praise(q: Question<any>): string;
  /** A question asked with the replay stopped partway, before the answer is shown. */
  halfway(q: Question<any>, wrongPick: number | null): Halfway;
  /** Something to play with on the home screen. */
  toy(): Scene[];
}

export interface Halfway { scene: Scene; ask: string; note: string; options: readonly string[]; answer: number }

const set = (inks: Ink[][]) => { const b = matchBoxes(inks.map((k) => boxOf(k, 0.12))); return inks.map((k, i) => <Picture inks={k} box={b[i]!} />); };

const nets: TypeView = {
  Stimulus({ q, hidden }: { q: Question<NetBody>; hidden: boolean }) {
    const b = q.body;
    switch (b.kind) {
      case 'whichNet': return <Picture inks={drawCube(b.view)} label="The cube" />;
      case 'opposite': return <Picture inks={drawNet(b.net, (i) => ({ mark: b.net.marks[i], ...(i === b.asked ? { tone: 'hot' as const } : {}) }))} label="The net, one face marked" />;
      case 'edge': return <Picture inks={drawNet(b.net, (i) => ({ edges: edgeTags(i, b.asked, hidden ? [] : b.options) }))} label="The net, one edge marked" />;
      case 'missing': return (
        <div class="pair">
          <Picture inks={drawNet(b.net, (i) => (i === b.gap ? { tone: 'gap' as const } : { mark: b.net.marks[i] }))} label="The net with a gap" />
          <Picture inks={drawCube(b.view)} label="The cube it folds into" />
        </div>
      );
      default: return <Picture inks={drawNet(b.net)} label="The net" />;
    }
  },
  options(q: Question<NetBody>, revealed) {
    const b = q.body;
    switch (b.kind) {
      case 'whichCube':
      case 'notCube': {
        const flawed = revealed === null ? null : b.kind === 'notCube' ? q.answer : revealed;
        const cube = flawed === null ? null : paint(b.net);
        return set(b.options.map((v, i) => drawCube(v, i === flawed ? viewFault(cube!, v)?.faces : [])));
      }
      case 'opposite': return set(b.cells.map((i) => drawTile(b.net.marks[i]!)));
      case 'missing': return set(b.options.map((m) => drawTile(m)));
      case 'edge': return b.options.map((_, i) => <span class="letter">{LETTERS[i]}</span>);
      case 'whichNet':
      case 'sameCube': return set(b.options.map((n) => drawNet(n)));
    }
  },
  scenes: (q: Question<NetBody>, choice) => scenesFor(q.body, q.answer, choice),
  halfway(q: Question<NetBody>, wrongPick) {
    return {
      scene: halfwayScene(q.body, wrongPick), ask: 'Where does the orange face land?', options: PLACES,
      note: q.body.kind === 'whichNet' && wrongPick !== null ? 'This is the net you picked. The square marked FRONT stays still.' : 'The square marked FRONT stays still.',
      answer: landingFor(q.body, wrongPick).answer,
    };
  },
  toy() {
    for (;;) {
      const q = buildQuestion(questionId('NET', 3, newSeed())) as Question<NetBody>;
      if (q.format === 'whichCube') return scenesFor(q.body, q.answer, null);
    }
  },
  row: (q) => ['opposite', 'missing', 'edge'].includes(q.format),
  praise(q: Question<NetBody>) {
    const letter = LETTERS[q.answer]!;
    if (q.body.kind !== 'notCube') return `${letter} is correct. Fold it to check, or drag it to look around.`;
    const fault = viewFault(paint(q.body.net), q.body.options[q.answer]!)!;
    return `${letter} can’t be made. ${fault.title}: ${fault.detail[0]!.toLowerCase()}${fault.detail.slice(1)}`;
  },
};

export const VIEWS: Record<string, TypeView> = { NET: nets };

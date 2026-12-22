import type { Shape } from './net';

/**
 * The independent method. No vectors, no rotation matrices: a cube with eight numbered corners is
 * rolled across the back of the net, and each square records which corners touch its own corners.
 * Corners are listed clockwise from top left as the viewer sees the print.
 */
export type Corners = readonly [number, number, number, number];
interface Resting { near: Corners; far: Corners }

const roll: Record<'up' | 'right' | 'down' | 'left', (s: Resting) => Resting> = {
  right: ({ near: [a, b, c, d], far: [e, f, g, h] }) => ({ near: [b, f, g, c], far: [a, e, h, d] }),
  left: ({ near: [a, b, c, d], far: [e, f, g, h] }) => ({ near: [e, a, d, h], far: [f, b, c, g] }),
  up: ({ near: [a, b, c, d], far: [e, f, g, h] }) => ({ near: [e, f, b, a], far: [h, g, c, d] }),
  down: ({ near: [a, b, c, d], far: [e, f, g, h] }) => ({ near: [d, c, g, h], far: [a, b, f, e] }),
};

export function rollOver(shape: Shape): Corners[] {
  const out: Corners[] = [];
  const visit = (i: number, s: Resting) => {
    out[i] = s.near;
    const { r, c } = shape[i]!;
    shape.forEach((k, j) => {
      if (out[j]) return;
      if (k.r === r && k.c === c + 1) visit(j, roll.right(s));
      else if (k.r === r && k.c === c - 1) visit(j, roll.left(s));
      else if (k.c === c && k.r === r - 1) visit(j, roll.up(s));
      else if (k.c === c && k.r === r + 1) visit(j, roll.down(s));
    });
  };
  visit(0, { near: [0, 1, 2, 3], far: [4, 5, 6, 7] });
  return out;
}

export interface CornerFace { g: string; period: number; corners: readonly (number | string)[] }

/**
 * Can every face in `some` be laid onto a different face in `all`, same mark, same way up,
 * with one consistent one-to-one matching of cube corners? Both lists run clockwise from
 * outside, so a mirror image can never pass.
 */
export function fits(some: CornerFace[], all: CornerFace[]): boolean {
  const go = (i: number, used: number, map: Map<number | string, number | string>): boolean => {
    if (i === some.length) return true;
    const a = some[i]!;
    return all.some((b, j) => {
      if (used & (1 << j) || a.g !== b.g) return false;
      for (let shift = 0; shift < 4; shift += a.period) {
        const m = new Map(map);
        const taken = new Set(m.values());
        const ok = a.corners.every((from, k) => {
          const to = b.corners[(k + shift) % 4]!;
          if (m.has(from)) return m.get(from) === to;
          if (taken.has(to)) return false;
          m.set(from, to);
          taken.add(to);
          return true;
        });
        if (ok && go(i + 1, used | (1 << j), m)) return true;
      }
      return false;
    });
  };
  return go(0, 0, new Map());
}

import type { CubeView } from '../../geometry/cube';
import type { Mark, Net } from '../../geometry/net';

export interface Edge { cell: number; side: number } // side: 0 top, 1 right, 2 bottom, 3 left

export type NetBody =
  | { kind: 'whichCube'; net: Net; options: CubeView[] }
  | { kind: 'notCube'; net: Net; options: CubeView[] }
  | { kind: 'opposite'; net: Net; asked: number; cells: number[] }
  | { kind: 'edge'; net: Net; asked: Edge; options: Edge[] }
  | { kind: 'missing'; net: Net; gap: number; view: CubeView; options: Mark[] }
  | { kind: 'whichNet'; view: CubeView; options: Net[] }
  | { kind: 'sameCube'; net: Net; options: Net[] };

export const LETTERS = ['A', 'B', 'C', 'D'] as const;

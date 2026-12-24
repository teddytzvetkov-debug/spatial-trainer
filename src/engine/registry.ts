import type { QuestionType } from './types';
import { netsType } from '../questions/nets';
import { viewsType } from '../questions/views';

export const TYPES: readonly QuestionType[] = [netsType, viewsType];
export const typeByKey = (key: string) => TYPES.find((t) => t.key === key);

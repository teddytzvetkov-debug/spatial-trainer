import type { QuestionType } from './types';
import { netsType } from '../questions/nets';

export const TYPES: readonly QuestionType[] = [netsType];
export const typeByKey = (key: string) => TYPES.find((t) => t.key === key);

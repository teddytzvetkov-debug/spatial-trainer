import type { Level } from '../engine/types';

/** One line per answer, only ever added to. Everything the app shows about progress is worked out from these. */
export interface Attempt {
  id: string; // question seed
  at: number; // ms since 1970
  type: string;
  level: Level;
  format: string;
  engine: number;
  choice: number;
  right: boolean;
  tag: string | null;
  ms: number;
  mode: 'practice';
}
export interface Report { id: string; at: number; engine: number; choice: number | null }

let opening: Promise<IDBDatabase> | null = null;
const open = () => (opening ??= new Promise((ok, no) => {
  const r = indexedDB.open('spatial-trainer', 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('attempts', { autoIncrement: true });
    r.result.createObjectStore('reports', { keyPath: 'id' });
  };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => { opening = null; no(r.error); };
}));

async function run<T>(store: string, mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((ok, no) => {
    const tx = db.transaction(store, mode);
    const r = act(tx.objectStore(store));
    tx.oncomplete = () => ok(r.result);
    tx.onerror = tx.onabort = () => no(tx.error);
  });
}
export const saveAttempt = (a: Attempt) => run('attempts', 'readwrite', (s) => s.add(a));
export const allAttempts = () => run<Attempt[]>('attempts', 'readonly', (s) => s.getAll());
export const saveReport = (r: Report) => run('reports', 'readwrite', (s) => s.put(r));
export const allReports = () => run<Report[]>('reports', 'readonly', (s) => s.getAll());

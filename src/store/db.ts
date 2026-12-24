import { missingFrom, upgrade, type Attempt, type Backup, type Report } from './model';

let opening: Promise<IDBDatabase> | null = null;
const open = () => (opening ??= new Promise((ok, no) => {
  const r = indexedDB.open('spatial-trainer', 2);
  r.onupgradeneeded = (e) => {
    if (e.oldVersion < 1) {
      r.result.createObjectStore('attempts', { autoIncrement: true });
      r.result.createObjectStore('reports', { keyPath: 'id' });
    } else if (e.oldVersion < 2) {
      // Version 1 answers keep everything they had and gain the new fields.
      const all = r.transaction!.objectStore('attempts').openCursor();
      all.onsuccess = () => {
        const c = all.result;
        if (c) { c.update(upgrade(c.value)); c.continue(); }
      };
    }
  };
  r.onsuccess = () => {
    r.result.onversionchange = () => { r.result.close(); opening = null; };
    ok(r.result);
  };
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
export const addAttempt = (a: Attempt) => run('attempts', 'readwrite', (s) => s.add(a));
/** Adds the second try and halfway answer to a line already saved. */
export const updateAttempt = (key: IDBValidKey, a: Attempt) => run('attempts', 'readwrite', (s) => s.put(a, key));
export const allAttempts = () => run<Attempt[]>('attempts', 'readonly', (s) => s.getAll()).then((x) => x.map((a) => upgrade(a as unknown as Record<string, unknown>)).sort((a, b) => a.at - b.at));
export const saveReport = (r: Report) => run('reports', 'readwrite', (s) => s.put(r));
export const allReports = () => run<Report[]>('reports', 'readonly', (s) => s.getAll());

/** Adds what is missing and touches nothing else. One transaction: it all lands or none of it does. */
export async function importBackup(b: Backup): Promise<number> {
  const db = await open();
  return new Promise((ok, no) => {
    const tx = db.transaction(['attempts', 'reports'], 'readwrite');
    const attempts = tx.objectStore('attempts'), reports = tx.objectStore('reports');
    let added = 0;
    const have = attempts.getAll() as IDBRequest<Attempt[]>;
    have.onsuccess = () => { const fresh = missingFrom(have.result, b.attempts); added = fresh.length; fresh.forEach((a) => attempts.add(a)); };
    const known = reports.getAllKeys();
    known.onsuccess = () => b.reports.filter((r) => !known.result.includes(r.id)).forEach((r) => reports.put(r));
    tx.oncomplete = () => ok(added);
    tx.onerror = tx.onabort = () => no(tx.error);
  });
}

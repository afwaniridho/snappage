import type { CaptureRecord, PendingStitchSession } from '../shared/types';

const DB_NAME = 'snappage-db';
const DB_VERSION = 1;
const CAPTURES_STORE = 'captures';
const PENDING_STORE = 'pendingSessions';
const MAX_LOCAL_CAPTURES = 20;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CAPTURES_STORE)) {
        const store = db.createObjectStore(CAPTURES_STORE, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(PENDING_STORE)) {
        db.createObjectStore(PENDING_STORE, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Failed to open IndexedDB'));
    };
  });

  return dbPromise;
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction error'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function reqResult<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

export async function saveCapture(record: CaptureRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CAPTURES_STORE, 'readwrite');
  tx.objectStore(CAPTURES_STORE).put(record);
  await txDone(tx);
  await enforceCaptureLimit();
}

async function enforceCaptureLimit(): Promise<void> {
  const all = await listCaptures();
  if (all.length <= MAX_LOCAL_CAPTURES) return;
  const stale = all.slice(MAX_LOCAL_CAPTURES);
  const db = await openDb();
  const tx = db.transaction(CAPTURES_STORE, 'readwrite');
  const store = tx.objectStore(CAPTURES_STORE);
  for (const item of stale) {
    store.delete(item.id);
  }
  await txDone(tx);
}

export async function getCapture(id: string): Promise<CaptureRecord | null> {
  const db = await openDb();
  const tx = db.transaction(CAPTURES_STORE, 'readonly');
  const result = await reqResult(tx.objectStore(CAPTURES_STORE).get(id));
  return (result as CaptureRecord | undefined) ?? null;
}

export async function listCaptures(): Promise<CaptureRecord[]> {
  const db = await openDb();
  const tx = db.transaction(CAPTURES_STORE, 'readonly');
  const all = (await reqResult(tx.objectStore(CAPTURES_STORE).getAll())) as CaptureRecord[];
  return all.sort((a, b) => b.createdAt - a.createdAt);
}

export async function getLatestCapture(): Promise<CaptureRecord | null> {
  const all = await listCaptures();
  return all[0] ?? null;
}

export async function deleteCapture(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CAPTURES_STORE, 'readwrite');
  tx.objectStore(CAPTURES_STORE).delete(id);
  await txDone(tx);
}

export async function clearAllCaptures(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CAPTURES_STORE, 'readwrite');
  tx.objectStore(CAPTURES_STORE).clear();
  await txDone(tx);
}

export async function savePendingSession(session: PendingStitchSession): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(PENDING_STORE, 'readwrite');
  tx.objectStore(PENDING_STORE).put(session);
  await txDone(tx);
}

export async function getPendingSession(id: string): Promise<PendingStitchSession | null> {
  const db = await openDb();
  const tx = db.transaction(PENDING_STORE, 'readonly');
  const result = await reqResult(tx.objectStore(PENDING_STORE).get(id));
  return (result as PendingStitchSession | undefined) ?? null;
}

export async function deletePendingSession(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(PENDING_STORE, 'readwrite');
  tx.objectStore(PENDING_STORE).delete(id);
  await txDone(tx);
}

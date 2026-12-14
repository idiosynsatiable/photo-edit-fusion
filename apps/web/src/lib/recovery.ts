// Keep the existing document key readable by v1 clients. The separate revision
// is compared and advanced in the same transaction as the document write.
const DOCUMENT = 'autosave';
const REVISION = 'autosave-revision';

function readRevision(value: unknown): number {
  if (value === undefined) return 0;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value >= Number.MAX_SAFE_INTEGER) {
    throw new Error('Invalid recovery revision.');
  }
  return value;
}

export function readRecovery(db: IDBDatabase): Promise<{ document: unknown; revision: number }> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('documents', 'readonly');
    const store = tx.objectStore('documents');
    const saved = store.get(DOCUMENT);
    const revision = store.get(REVISION);
    tx.onabort = () => reject(tx.error);
    tx.oncomplete = () => {
      try { resolve({ document: saved.result, revision: readRevision(revision.result) }); }
      catch (error) { reject(error); }
    };
  });
}

/** False means another editor committed first. Its recovery must remain intact. */
export function writeRecovery(db: IDBDatabase, doc: unknown, expected: number): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('documents', 'readwrite');
    const store = tx.objectStore('documents');
    const revision = store.get(REVISION);
    let changed = false;
    tx.onabort = () => reject(tx.error);
    tx.oncomplete = () => resolve(changed);
    revision.onsuccess = () => {
      try {
        if (readRevision(revision.result) !== expected) return;
        store.put(doc, DOCUMENT);
        store.put(expected + 1, REVISION);
        changed = true;
      } catch (error) {
        tx.abort();
        reject(error);
      }
    };
  });
}

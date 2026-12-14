import { useEffect } from 'react';
import { fromProjectFile } from '@pef/canvas-engine';
import { useEditorStore } from '../store/editor-store.js';
import { readRecovery, writeRecovery } from '../lib/recovery.js';

export function useAutosave(): void {
  useEffect(() => {
    const state = useEditorStore.getState();
    const startupDoc = state.doc;
    let disposed = false, paused = false, writing = false, queued = false;
    let revision = 0;
    let savedDoc: typeof startupDoc | undefined;
    let db: IDBDatabase | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unsubscribe: (() => void) | undefined;

    function pause(message: string): void {
      if (disposed || paused) return;
      paused = true;
      if (timer) clearTimeout(timer);
      unsubscribe?.();
      db?.close();
      state.setSaveStatus('unavailable');
      state.setNotice(message);
    }

    function committedDoc(): typeof startupDoc {
      const current = useEditorStore.getState();
      return current.gestureStart ?? current.doc;
    }

    function save(): void {
      if (!db || disposed || paused) return;
      if (timer) clearTimeout(timer);
      if (writing) { queued = true; return; }
      const doc = committedDoc();
      if (doc === savedDoc) { state.setSaveStatus('saved'); return; }
      writing = true;
      state.setSaveStatus('saving');
      void writeRecovery(db, doc, revision).then((changed) => {
        if (disposed || paused) return;
        if (!changed) {
          pause('Another tab saved a newer project. Use Save Project here before reloading to keep both versions.');
          return;
        }
        revision++;
        savedDoc = doc;
        writing = false;
        if (queued) { queued = false; save(); }
        else if (committedDoc() === doc) state.setSaveStatus('saved');
      }).catch(() => {
        if (disposed || paused) return;
        writing = queued = false;
        state.setSaveStatus('unavailable');
        state.setNotice('Recovery could not be saved. Use Save Project to keep your work and check device storage.');
      });
    }

    function visibility(): void { if (document.visibilityState === 'hidden') save(); }

    let request: IDBOpenDBRequest;
    try { request = indexedDB.open('photo-edit-fusion-local', 1); }
    catch { state.setSaveStatus('unavailable'); return; }
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('documents')) request.result.createObjectStore('documents');
    };
    request.onerror = () => pause('Local storage is unavailable. Use Save Project to keep your work.');
    request.onsuccess = () => {
      if (disposed) { request.result.close(); return; }
      db = request.result;
      db.onversionchange = () => pause('Storage changed in another tab. Use Save Project before reloading.');
      void readRecovery(db).then((record) => {
        if (disposed || paused) return;
        revision = record.revision;
        if (record.document !== undefined) {
          if (useEditorStore.getState().doc !== startupDoc) {
            pause('Editing began before recovery finished. Use Save Project before reloading to see the earlier project.');
            return;
          }
          const restored = fromProjectFile(JSON.stringify({ formatVersion: 1, document: record.document }));
          state.applyDoc(restored);
          savedDoc = restored;
          state.setSaveStatus('saved');
        } else save();
        unsubscribe = useEditorStore.subscribe((s, prev) => {
          if (s.doc === prev.doc || s.gestureStart) return;
          s.setSaveStatus('saving');
          if (timer) clearTimeout(timer);
          timer = setTimeout(save, 500);
        });
        window.addEventListener('pagehide', save);
        document.addEventListener('visibilitychange', visibility);
      }).catch(() => pause('The recovery copy could not be opened. It was left intact. Use Save Project to keep new edits.'));
    };
    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      unsubscribe?.();
      window.removeEventListener('pagehide', save);
      document.removeEventListener('visibilitychange', visibility);
      db?.close();
    };
  }, []);
}

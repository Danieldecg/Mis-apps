import { AppSettings, EvaluationStats, FolderConfig, ImageRecord, TrashRecord } from '../types';
import { DEFAULT_SETTINGS } from '../constants';

const DB_NAME = 'smart_gallery_cleaner_local_v1';
const DB_VERSION = 1;

const STORE_RECORDS = 'image_records';
const STORE_FOLDERS = 'folder_configs';
const STORE_TRASH = 'trash_records';
const STORE_META = 'app_meta';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onerror = () => reject(req.error);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_RECORDS)) {
        db.createObjectStore(STORE_RECORDS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_FOLDERS)) {
        db.createObjectStore(STORE_FOLDERS, { keyPath: 'name' });
      }
      if (!db.objectStoreNames.contains(STORE_TRASH)) {
        db.createObjectStore(STORE_TRASH, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
  });
}

function stripRuntimeFields(record: ImageRecord): ImageRecord {
  const { objectUrl: _o, thumbUrl: _t, ...rest } = record;
  return rest;
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put({ key: 'settings', value: settings });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadSettings(): Promise<AppSettings> {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get('settings');
      req.onsuccess = () => {
        if (req.result?.value) {
          resolve({
            ...DEFAULT_SETTINGS,
            ...req.result.value,
            weights: {
              ...DEFAULT_SETTINGS.weights,
              ...(req.result.value.weights ?? {}),
            },
          });
        } else {
          resolve({ ...DEFAULT_SETTINGS });
        }
      };
      req.onerror = () => resolve({ ...DEFAULT_SETTINGS });
    });
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveEvaluationStats(stats: EvaluationStats): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put({ key: 'evalStats', value: stats });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadEvaluationStats(): Promise<EvaluationStats> {
  const empty: EvaluationStats = {
    totalReviewed: 0,
    confirmedWorkCandidates: 0,
    falsePositivesProtected: 0,
    manuallyProtected: 0,
    keptManually: 0,
    markedManually: 0,
  };
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get('evalStats');
      req.onsuccess = () => resolve(req.result?.value ? { ...empty, ...req.result.value } : empty);
      req.onerror = () => resolve(empty);
    });
  } catch {
    return empty;
  }
}

export async function saveImageRecordsBatch(records: ImageRecord[]): Promise<void> {
  if (records.length === 0) return;
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_RECORDS, 'readwrite');
    const store = tx.objectStore(STORE_RECORDS);
    for (const r of records) {
      store.put(stripRuntimeFields(r));
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadAllImageRecords(): Promise<ImageRecord[]> {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_RECORDS, 'readonly');
      const req = tx.objectStore(STORE_RECORDS).getAll();
      req.onsuccess = () => resolve((req.result as ImageRecord[]) ?? []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function saveFolderConfigs(configs: FolderConfig[]): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FOLDERS, 'readwrite');
    const store = tx.objectStore(STORE_FOLDERS);
    for (const c of configs) store.put(c);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadFolderConfigs(): Promise<FolderConfig[]> {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_FOLDERS, 'readonly');
      const req = tx.objectStore(STORE_FOLDERS).getAll();
      req.onsuccess = () => resolve((req.result as FolderConfig[]) ?? []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function saveTrashRecords(records: TrashRecord[]): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_TRASH, 'readwrite');
    const store = tx.objectStore(STORE_TRASH);
    store.clear();
    for (const r of records) store.put(r);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadTrashRecords(): Promise<TrashRecord[]> {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_TRASH, 'readonly');
      const req = tx.objectStore(STORE_TRASH).getAll();
      req.onsuccess = () => resolve((req.result as TrashRecord[]) ?? []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function clearAnalysisDataOnly(keepManualProtections: boolean): Promise<void> {
  const db = await openDB();
  if (keepManualProtections) {
    const existing = await loadAllImageRecords();
    const kept = existing.filter((r) => r.manualProtected || r.isFavorite);
    return new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_RECORDS, STORE_TRASH], 'readwrite');
      const store = tx.objectStore(STORE_RECORDS);
      store.clear();
      for (const r of kept) {
        store.put({
          ...stripRuntimeFields(r),
          processingState: 'pending',
          analyzedAt: undefined,
          signals: undefined,
          score: 0,
          rawScore: 0,
          contributions: [],
          duplicateGroupId: undefined,
          similarityGroupId: undefined,
        });
      }
      tx.objectStore(STORE_TRASH).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_RECORDS, STORE_FOLDERS, STORE_TRASH, STORE_META], 'readwrite');
    tx.objectStore(STORE_RECORDS).clear();
    tx.objectStore(STORE_FOLDERS).clear();
    tx.objectStore(STORE_TRASH).clear();
    tx.objectStore(STORE_META).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveRootDirHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({ key: 'rootDirHandle', value: handle });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Algunos navegadores no permiten serializar directory handles en IndexedDB
  }
}

export async function loadRootDirHandle(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await openDB();
    return await new Promise<FileSystemDirectoryHandle | null>((resolve) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get('rootDirHandle');
      req.onsuccess = () => resolve((req.result?.value as FileSystemDirectoryHandle) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function clearRootDirHandle(): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).delete('rootDirHandle');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // noop
  }
}

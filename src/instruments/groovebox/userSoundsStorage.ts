/**
 * src/instruments/groovebox/userSoundsStorage.ts
 *
 * Dedicated IndexedDB storage for Groovebox user-saved synth sounds (`My Sounds`),
 * allowing users to save any track's current synth patch with a custom name/category,
 * rename or delete it, and load it onto any track across projects.
 */

import type { ProSynthConfig, SynthEngineId } from './types';

const DB_NAME = 'suite_groovebox_sounds_db';
const DB_VERSION = 1;
const STORE_SOUNDS = 'userSounds';

export type GrooveboxSoundCategory =
  | 'Drum'
  | 'Bass'
  | 'Lead'
  | 'Pad'
  | 'Chord'
  | 'FX'
  | 'Custom';

export interface StoredGrooveboxSound {
  id: string;
  name: string;
  category: GrooveboxSoundCategory;
  sourceTrackIndex: number;
  engineId?: SynthEngineId;
  moduleParams?: Record<string, unknown>;
  synth: ProSynthConfig;
  createdAt: number;
  updatedAt: number;
}

const memorySounds = new Map<string, StoredGrooveboxSound>();

function openSoundsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_SOUNDS)) {
        db.createObjectStore(STORE_SOUNDS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error(`Failed to open ${DB_NAME}`));
  });
}

async function withSoundsStore<T>(
  mode: IDBTransactionMode,
  op: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openSoundsDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE_SOUNDS, mode);
    const store = tx.objectStore(STORE_SOUNDS);
    const req = op(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB operation failed'));
    tx.oncomplete = () => db.close();
    tx.onerror = () => db.close();
  });
}

export async function listGrooveboxUserSounds(): Promise<StoredGrooveboxSound[]> {
  try {
    const records = await withSoundsStore<StoredGrooveboxSound[]>('readonly', (store) =>
      store.getAll()
    );
    for (const r of records) memorySounds.set(r.id, r);
    return records.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return Array.from(memorySounds.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }
}

export async function saveGrooveboxUserSound(
  sound: Omit<StoredGrooveboxSound, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<StoredGrooveboxSound> {
  const now = Date.now();
  const id = sound.id ?? `gb_sound_${now}_${Math.random().toString(36).slice(2, 6)}`;
  const existing = memorySounds.get(id);
  const record: StoredGrooveboxSound = {
    id,
    name: sound.name.trim() || 'Untitled Sound',
    category: sound.category,
    sourceTrackIndex: sound.sourceTrackIndex,
    engineId: sound.engineId,
    moduleParams: sound.moduleParams
      ? (JSON.parse(JSON.stringify(sound.moduleParams)) as Record<string, unknown>)
      : undefined,
    synth: JSON.parse(JSON.stringify(sound.synth)) as ProSynthConfig,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  memorySounds.set(id, record);
  try {
    await withSoundsStore('readwrite', (store) => store.put(record));
  } catch {
    // Fallback already stored in memorySounds
  }
  return record;
}

export async function renameGrooveboxUserSound(
  id: string,
  nextName: string
): Promise<StoredGrooveboxSound | null> {
  const trimmed = nextName.trim();
  if (!trimmed) return null;
  const list = await listGrooveboxUserSounds();
  const target = list.find((s) => s.id === id);
  if (!target) return null;
  const updated: StoredGrooveboxSound = {
    ...target,
    name: trimmed,
    updatedAt: Date.now(),
  };
  memorySounds.set(id, updated);
  try {
    await withSoundsStore('readwrite', (store) => store.put(updated));
  } catch {
    // Fallback already stored in memorySounds
  }
  return updated;
}

export async function deleteGrooveboxUserSound(id: string): Promise<void> {
  memorySounds.delete(id);
  try {
    await withSoundsStore('readwrite', (store) => store.delete(id));
  } catch {
    // Fallback already removed
  }
}

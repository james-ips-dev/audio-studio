/**
 * src/core/sampleStorage.ts
 *
 * Reusable, strictly isolated IndexedDB storage manager for sample-capable
 * instruments (`sample-groovebox` and future `hybrid-groovebox`).
 *
 * Object Stores inside `${storageNamespace}_db`:
 * - `patches`       : Saved projects (`StoredPatchRecord<TProject>`)
 * - `autosave`      : Lightweight JSON autosave (`'last_session'`)
 * - `sampleBlobs`   : Deduplicated binary WAV audio blobs (`StoredSampleBlob`)
 * - `sampleKits`    : 8-slot sample kit definitions (`StoredSampleKit`)
 * - `samplePresets` : Single-track sample presets (`StoredSamplePreset`)
 */

import { IncompatiblePatchError } from './storageFactory';
import type { PatchExportEnvelope, StoredPatchRecord } from './types';

const SAMPLE_DB_VERSION = 2;
const STORE_PATCHES = 'patches';
const STORE_AUTOSAVE = 'autosave';
const STORE_SAMPLE_BLOBS = 'sampleBlobs';
const STORE_SAMPLE_KITS = 'sampleKits';
const STORE_SAMPLE_PRESETS = 'samplePresets';

export interface StoredSampleBlobRecord {
  sampleId: string; // Content SHA-256 hash (`sha256-...`) or `factory-...`
  name: string;
  mimeType: string;
  sampleRate: number;
  channels: number;
  durationSec: number;
  sizeBytes: number;
  tags: string[];
  isFactory: boolean;
  peaks?: number[]; // Lightweight 128-point normalized peak summary for library thumbnails
  createdAt: number;
  blob: Blob;
}

export interface StoredSampleKitRecord<TSampleConfig = unknown> {
  kitId: string;
  name: string;
  description?: string;
  tags: string[];
  isFactory: boolean;
  createdAt: number;
  slots: {
    trackIndex: number;
    sampleId: string;
    sampleName: string;
    config: TSampleConfig;
  }[];
}

export interface StoredSamplePresetRecord<TSampleConfig = unknown> {
  presetId: string;
  name: string;
  tags: string[];
  isFactory: boolean;
  createdAt: number;
  sampleId: string | null;
  config: TSampleConfig;
}

export interface SampleStorageMetrics {
  userSampleCount: number;
  totalBytes: number;
  projectCount: number;
  kitCount: number;
}

export interface SampleInstrumentStorage<
  TProject = unknown,
  TSampleConfig = unknown,
> {
  readonly dbName: string;
  readonly instrumentId: string;
  readonly schemaVersion: string;

  // Project / Patch CRUD
  savePatch: (
    id: string,
    name: string,
    payload: TProject
  ) => Promise<StoredPatchRecord<TProject>>;
  getPatch: (id: string) => Promise<StoredPatchRecord<TProject> | null>;
  listPatches: () => Promise<StoredPatchRecord<TProject>[]>;
  deletePatch: (id: string) => Promise<void>;

  // Debounced Lightweight Autosave
  saveAutosave: <TAuto = TProject>(payload: TAuto, key?: string) => Promise<void>;
  loadAutosave: <TAuto = TProject>(key?: string) => Promise<TAuto | null>;
  clearAutosave: (key?: string) => Promise<void>;

  // JSON Envelope I/O
  exportPatchToJsonFile: (
    filename: string,
    payload: TProject,
    patchName?: string
  ) => void;
  importPatchFromFile: (file: File) => Promise<PatchExportEnvelope<TProject>>;

  // Deduplicated Binary Audio Blob Pool
  saveSampleBlob: (record: StoredSampleBlobRecord) => Promise<StoredSampleBlobRecord>;
  getSampleBlob: (sampleId: string) => Promise<StoredSampleBlobRecord | null>;
  listSampleBlobs: () => Promise<StoredSampleBlobRecord[]>;
  deleteSampleBlob: (sampleId: string) => Promise<void>;

  // Sample Kits & Presets
  saveSampleKit: (
    kit: StoredSampleKitRecord<TSampleConfig>
  ) => Promise<StoredSampleKitRecord<TSampleConfig>>;
  listSampleKits: () => Promise<StoredSampleKitRecord<TSampleConfig>[]>;
  deleteSampleKit: (kitId: string) => Promise<void>;

  saveSamplePreset: (
    preset: StoredSamplePresetRecord<TSampleConfig>
  ) => Promise<StoredSamplePresetRecord<TSampleConfig>>;
  listSamplePresets: () => Promise<StoredSamplePresetRecord<TSampleConfig>[]>;
  deleteSamplePreset: (presetId: string) => Promise<void>;

  // Storage Health & Garbage Collection
  getStorageMetrics: () => Promise<SampleStorageMetrics>;
  cleanUnusedSampleBlobs: (activeProjectSampleIds: Iterable<string>) => Promise<number>;
}

const sampleDbCache = new Map<string, Promise<IDBDatabase>>();

function openSampleDatabase(dbName: string): Promise<IDBDatabase> {
  const cached = sampleDbCache.get(dbName);
  if (cached) return cached;

  const promise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      sampleDbCache.delete(dbName);
      reject(new Error('IndexedDB is not supported in this browser environment.'));
      return;
    }

    const request = indexedDB.open(dbName, SAMPLE_DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PATCHES)) {
        db.createObjectStore(STORE_PATCHES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_AUTOSAVE)) {
        db.createObjectStore(STORE_AUTOSAVE);
      }
      if (!db.objectStoreNames.contains(STORE_SAMPLE_BLOBS)) {
        db.createObjectStore(STORE_SAMPLE_BLOBS, { keyPath: 'sampleId' });
      }
      if (!db.objectStoreNames.contains(STORE_SAMPLE_KITS)) {
        db.createObjectStore(STORE_SAMPLE_KITS, { keyPath: 'kitId' });
      }
      if (!db.objectStoreNames.contains(STORE_SAMPLE_PRESETS)) {
        db.createObjectStore(STORE_SAMPLE_PRESETS, { keyPath: 'presetId' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        sampleDbCache.delete(dbName);
      };
      db.onclose = () => {
        sampleDbCache.delete(dbName);
      };
      resolve(db);
    };
    request.onerror = () => {
      sampleDbCache.delete(dbName);
      reject(request.error ?? new Error(`Failed to open IndexedDB: ${dbName}`));
    };
  });

  sampleDbCache.set(dbName, promise);
  return promise;
}

export function createSampleInstrumentStorage<
  TProject = unknown,
  TSampleConfig = unknown,
>(
  storageNamespace: string,
  instrumentId: string,
  schemaVersion: string = 'v1.0',
  extractSampleIdsFromProject?: (project: TProject) => string[]
): SampleInstrumentStorage<TProject, TSampleConfig> {
  const normalizedNamespace = storageNamespace.endsWith('_db')
    ? storageNamespace.slice(0, -3)
    : storageNamespace;
  const dbName = `${normalizedNamespace}_db`;

  // In-memory fallbacks for restricted/private browsing sessions
  const memPatches = new Map<string, StoredPatchRecord<TProject>>();
  const memAutosave = new Map<string, unknown>();
  const memBlobs = new Map<string, StoredSampleBlobRecord>();
  const memKits = new Map<string, StoredSampleKitRecord<TSampleConfig>>();
  const memPresets = new Map<string, StoredSamplePresetRecord<TSampleConfig>>();

  async function withStore<TResult>(
    storeName: string,
    mode: IDBTransactionMode,
    op: (store: IDBObjectStore) => IDBRequest<TResult>
  ): Promise<TResult> {
    let db = await openSampleDatabase(dbName);
    let tx: IDBTransaction;
    try {
      tx = db.transaction(storeName, mode);
    } catch {
      sampleDbCache.delete(dbName);
      db = await openSampleDatabase(dbName);
      tx = db.transaction(storeName, mode);
    }
    return new Promise<TResult>((resolve, reject) => {
      const store = tx.objectStore(storeName);
      const req = op(store);

      req.onsuccess = () => resolve(req.result);
      req.onerror = () =>
        reject(req.error ?? new Error(`IndexedDB op failed on ${dbName}/${storeName}`));
    });
  }

  return {
    dbName,
    instrumentId,
    schemaVersion,

    async savePatch(id, name, payload) {
      const record: StoredPatchRecord<TProject> = {
        id,
        name: name.trim() || 'Untitled Project',
        updatedAt: Date.now(),
        payload,
      };
      memPatches.set(id, record);
      try {
        await withStore(STORE_PATCHES, 'readwrite', (s) => s.put(record));
      } catch {
        // Memory fallback retained
      }
      return record;
    },

    async getPatch(id) {
      try {
        const res = await withStore<StoredPatchRecord<TProject> | undefined>(
          STORE_PATCHES,
          'readonly',
          (s) => s.get(id)
        );
        return res ?? memPatches.get(id) ?? null;
      } catch {
        return memPatches.get(id) ?? null;
      }
    },

    async listPatches() {
      try {
        const list = await withStore<StoredPatchRecord<TProject>[]>(
          STORE_PATCHES,
          'readonly',
          (s) => s.getAll()
        );
        return (list ?? []).sort((a, b) => b.updatedAt - a.updatedAt);
      } catch {
        return Array.from(memPatches.values()).sort(
          (a, b) => b.updatedAt - a.updatedAt
        );
      }
    },

    async deletePatch(id) {
      memPatches.delete(id);
      try {
        await withStore(STORE_PATCHES, 'readwrite', (s) => s.delete(id));
      } catch {
        // Ignore
      }
    },

    async saveAutosave<TAuto = TProject>(
      payload: TAuto,
      key: string = 'last_session'
    ) {
      memAutosave.set(key, payload);
      try {
        await withStore(STORE_AUTOSAVE, 'readwrite', (s) => s.put(payload, key));
      } catch {
        // Memory fallback retained
      }
    },

    async loadAutosave<TAuto = TProject>(
      key: string = 'last_session'
    ): Promise<TAuto | null> {
      try {
        const res = await withStore<TAuto | undefined>(
          STORE_AUTOSAVE,
          'readonly',
          (s) => s.get(key)
        );
        if (res !== undefined) return res;
      } catch {
        // Fallback below
      }
      return (memAutosave.get(key) as TAuto | undefined) ?? null;
    },

    async clearAutosave(key: string = 'last_session') {
      memAutosave.delete(key);
      try {
        await withStore(STORE_AUTOSAVE, 'readwrite', (s) => s.delete(key));
      } catch {
        // Ignore
      }
    },

    exportPatchToJsonFile(filename, payload, patchName) {
      const envelope: PatchExportEnvelope<TProject> = {
        instrumentId,
        schemaVersion,
        exportedAt: new Date().toISOString(),
        name: patchName,
        data: payload,
      };
      const json = JSON.stringify(envelope, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const safeFilename = filename.toLowerCase().endsWith('.json')
        ? filename
        : `${filename}.json`;
      const a = document.createElement('a');
      a.href = url;
      a.download = safeFilename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },

    async importPatchFromFile(file: File) {
      const raw = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new Error('Invalid JSON file: Could not parse file contents.');
      }

      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        !('instrumentId' in parsed) ||
        !('data' in parsed)
      ) {
        throw new Error(
          'Invalid Studio Suite patch file: Missing required "instrumentId" or "data" header.'
        );
      }

      const envelope = parsed as PatchExportEnvelope<TProject>;
      if (envelope.instrumentId !== instrumentId) {
        throw new IncompatiblePatchError(
          instrumentId,
          String(envelope.instrumentId)
        );
      }
      return envelope;
    },

    async saveSampleBlob(record) {
      memBlobs.set(record.sampleId, record);
      try {
        await withStore(STORE_SAMPLE_BLOBS, 'readwrite', (s) => s.put(record));
      } catch {
        // Memory fallback retained
      }
      return record;
    },

    async getSampleBlob(sampleId) {
      try {
        const res = await withStore<StoredSampleBlobRecord | undefined>(
          STORE_SAMPLE_BLOBS,
          'readonly',
          (s) => s.get(sampleId)
        );
        return res ?? memBlobs.get(sampleId) ?? null;
      } catch {
        return memBlobs.get(sampleId) ?? null;
      }
    },

    async listSampleBlobs() {
      try {
        const all = await withStore<StoredSampleBlobRecord[]>(
          STORE_SAMPLE_BLOBS,
          'readonly',
          (s) => s.getAll()
        );
        return (all ?? []).sort((a, b) => b.createdAt - a.createdAt);
      } catch {
        return Array.from(memBlobs.values()).sort(
          (a, b) => b.createdAt - a.createdAt
        );
      }
    },

    async deleteSampleBlob(sampleId) {
      memBlobs.delete(sampleId);
      try {
        await withStore(STORE_SAMPLE_BLOBS, 'readwrite', (s) => s.delete(sampleId));
      } catch {
        // Ignore
      }
    },

    async saveSampleKit(kit) {
      memKits.set(kit.kitId, kit);
      try {
        await withStore(STORE_SAMPLE_KITS, 'readwrite', (s) => s.put(kit));
      } catch {
        // Memory fallback retained
      }
      return kit;
    },

    async listSampleKits() {
      try {
        const kits = await withStore<StoredSampleKitRecord<TSampleConfig>[]>(
          STORE_SAMPLE_KITS,
          'readonly',
          (s) => s.getAll()
        );
        return (kits ?? []).sort((a, b) => b.createdAt - a.createdAt);
      } catch {
        return Array.from(memKits.values()).sort(
          (a, b) => b.createdAt - a.createdAt
        );
      }
    },

    async deleteSampleKit(kitId) {
      memKits.delete(kitId);
      try {
        await withStore(STORE_SAMPLE_KITS, 'readwrite', (s) => s.delete(kitId));
      } catch {
        // Ignore
      }
    },

    async saveSamplePreset(preset) {
      memPresets.set(preset.presetId, preset);
      try {
        await withStore(STORE_SAMPLE_PRESETS, 'readwrite', (s) => s.put(preset));
      } catch {
        // Memory fallback retained
      }
      return preset;
    },

    async listSamplePresets() {
      try {
        const presets = await withStore<StoredSamplePresetRecord<TSampleConfig>[]>(
          STORE_SAMPLE_PRESETS,
          'readonly',
          (s) => s.getAll()
        );
        return (presets ?? []).sort((a, b) => b.createdAt - a.createdAt);
      } catch {
        return Array.from(memPresets.values()).sort(
          (a, b) => b.createdAt - a.createdAt
        );
      }
    },

    async deleteSamplePreset(presetId) {
      memPresets.delete(presetId);
      try {
        await withStore(STORE_SAMPLE_PRESETS, 'readwrite', (s) =>
          s.delete(presetId)
        );
      } catch {
        // Ignore
      }
    },

    async getStorageMetrics() {
      const [blobs, projects, kits] = await Promise.all([
        this.listSampleBlobs(),
        this.listPatches(),
        this.listSampleKits(),
      ]);
      let totalBytes = 0;
      let userSampleCount = 0;
      for (const b of blobs) {
        if (!b.isFactory) {
          userSampleCount++;
          totalBytes += b.sizeBytes || b.blob.size || 0;
        }
      }
      return {
        userSampleCount,
        totalBytes,
        projectCount: projects.length,
        kitCount: kits.length,
      };
    },

    async cleanUnusedSampleBlobs(activeProjectSampleIds) {
      const referenced = new Set<string>(activeProjectSampleIds);

      const [projects, autosave, kits, presets, blobs] = await Promise.all([
        this.listPatches(),
        this.loadAutosave<TProject>(),
        this.listSampleKits(),
        this.listSamplePresets(),
        this.listSampleBlobs(),
      ]);

      if (extractSampleIdsFromProject) {
        for (const p of projects) {
          for (const sid of extractSampleIdsFromProject(p.payload)) {
            referenced.add(sid);
          }
        }
        if (autosave) {
          for (const sid of extractSampleIdsFromProject(autosave)) {
            referenced.add(sid);
          }
        }
      }

      for (const k of kits) {
        for (const slot of k.slots) {
          if (slot.sampleId) referenced.add(slot.sampleId);
        }
      }
      for (const pr of presets) {
        if (pr.sampleId) referenced.add(pr.sampleId);
      }

      let purged = 0;
      for (const b of blobs) {
        if (!b.isFactory && !referenced.has(b.sampleId)) {
          await this.deleteSampleBlob(b.sampleId);
          purged++;
        }
      }
      return purged;
    },
  };
}

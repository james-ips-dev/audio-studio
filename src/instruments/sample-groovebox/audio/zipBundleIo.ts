/**
 * src/instruments/sample-groovebox/audio/zipBundleIo.ts
 *
 * Zero-dependency standard PKZIP reader & writer for:
 * 1. Exporting self-contained `.sgb.zip` Project Bundles (`project.json` + `samples/<id>.wav`).
 * 2. Importing `.sgb.zip` Project Bundles OR standard `.zip` free online sample packs
 *    (supports both Store method `0` and Deflate method `8` via Web `DecompressionStream`).
 */

import type { StoredSampleBlobRecord } from '../../../core/sampleStorage';
import type { SamplerGrooveboxProject } from '../types';

export interface ZipEntryInput {
  path: string;
  data: Uint8Array;
}

export interface ExtractedZipEntry {
  path: string;
  data: Uint8Array;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Builds a standard PKZIP archive Blob (Store method 0 — instant & lossless for WAV files).
 */
export function buildZipArchive(entries: ZipEntryInput[]): Blob {
  const encoder = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.path.replace(/\\/g, '/'));
    const data = entry.data;
    const checksum = crc32(data);

    // Local File Header (30 bytes + filename)
    const localHeader = new ArrayBuffer(30 + nameBytes.length);
    const lv = new DataView(localHeader);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true);         // Version needed (2.0)
    lv.setUint16(6, 0x0800, true);     // UTF-8 filename flag
    lv.setUint16(8, 0, true);          // Compression method 0 (Store)
    lv.setUint16(10, 0, true);         // Mod time
    lv.setUint16(12, 0x21, true);      // Mod date
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, data.byteLength, true);
    lv.setUint32(22, data.byteLength, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    new Uint8Array(localHeader, 30).set(nameBytes);

    localChunks.push(new Uint8Array(localHeader), data);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = new ArrayBuffer(46 + nameBytes.length);
    const cv = new DataView(centralHeader);
    cv.setUint32(0, 0x02014b50, true); // Central dir signature
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x21, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, data.byteLength, true);
    cv.setUint32(24, data.byteLength, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    new Uint8Array(centralHeader, 46).set(nameBytes);

    centralChunks.push(new Uint8Array(centralHeader));
    offset += localHeader.byteLength + data.byteLength;
  }

  const centralDirOffset = offset;
  let centralDirSize = 0;
  for (const c of centralChunks) centralDirSize += c.byteLength;

  // End of Central Directory Record (22 bytes)
  const eocd = new ArrayBuffer(22);
  const ev = new DataView(eocd);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralDirSize, true);
  ev.setUint32(16, centralDirOffset, true);
  ev.setUint16(20, 0, true);

  const totalLen = centralDirOffset + centralDirSize + 22;
  const combined = new Uint8Array(totalLen);
  let pos = 0;
  for (const chunk of localChunks) {
    combined.set(chunk, pos);
    pos += chunk.byteLength;
  }
  for (const chunk of centralChunks) {
    combined.set(chunk, pos);
    pos += chunk.byteLength;
  }
  combined.set(new Uint8Array(eocd), pos);

  return new Blob([combined.buffer], { type: 'application/zip' });
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Deflate decompression is not supported in this browser.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const safeCopy = new Uint8Array(compressed.byteLength);
  safeCopy.set(compressed);
  void writer.write(safeCopy);
  void writer.close();

  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.byteLength;
    }
  }
  const out = new Uint8Array(total);
  let p = 0;
  for (const c of chunks) {
    out.set(c, p);
    p += c.byteLength;
  }
  return out;
}

/**
 * Extracts entries from a `.zip` archive (supporting Store `0` and Deflate `8`).
 */
export async function extractZipArchive(
  zipBlob: Blob
): Promise<ExtractedZipEntry[]> {
  const buf = await zipBlob.arrayBuffer();
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  const decoder = new TextDecoder();

  // Locate End of Central Directory (scan backwards from end)
  let eocdPos = -1;
  const minPos = Math.max(0, bytes.length - 65558);
  for (let i = bytes.length - 22; i >= minPos; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) {
    throw new Error('Invalid ZIP archive: End of Central Directory not found.');
  }

  const totalEntries = view.getUint16(eocdPos + 10, true);
  const centralDirOffset = view.getUint32(eocdPos + 16, true);

  const results: ExtractedZipEntry[] = [];
  let cdPos = centralDirOffset;

  for (let idx = 0; idx < totalEntries; idx++) {
    if (cdPos + 46 > bytes.length || view.getUint32(cdPos, true) !== 0x02014b50) {
      break;
    }
    const method = view.getUint16(cdPos + 10, true);
    const compSize = view.getUint32(cdPos + 20, true);
    const nameLen = view.getUint16(cdPos + 28, true);
    const extraLen = view.getUint16(cdPos + 30, true);
    const commentLen = view.getUint16(cdPos + 32, true);
    const localHeaderOffset = view.getUint32(cdPos + 42, true);

    const path = decoder.decode(bytes.subarray(cdPos + 46, cdPos + 46 + nameLen));
    cdPos += 46 + nameLen + extraLen + commentLen;

    // Skip directories & macOS resource forks
    if (path.endsWith('/') || path.includes('__MACOSX/')) continue;

    if (
      localHeaderOffset + 30 > bytes.length ||
      view.getUint32(localHeaderOffset, true) !== 0x04034b50
    ) {
      continue;
    }
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compSize);

    if (method === 0) {
      const copy = new Uint8Array(rawSlice.byteLength);
      copy.set(rawSlice);
      results.push({ path, data: copy });
    } else if (method === 8) {
      const inflated = await inflateRawBytes(rawSlice);
      results.push({ path, data: inflated });
    }
  }

  return results;
}

export interface ProjectBundleManifest {
  instrumentId: 'sample-groovebox';
  schemaVersion: string;
  exportedAt: string;
  project: SamplerGrooveboxProject;
  sampleMeta: Omit<StoredSampleBlobRecord, 'blob'>[];
}

/**
 * Packages a `SamplerGrooveboxProject` and all referenced user `StoredSampleBlobRecord`s
 * into a downloadable `.sgb.zip` bundle.
 */
export async function exportProjectZipBundle(
  project: SamplerGrooveboxProject,
  sampleRecords: StoredSampleBlobRecord[]
): Promise<void> {
  const encoder = new TextEncoder();
  const entries: ZipEntryInput[] = [];
  const sampleMeta: Omit<StoredSampleBlobRecord, 'blob'>[] = [];

  for (const rec of sampleRecords) {
    if (rec.isFactory) continue; // Factory samples regenerate/load automatically
    const wavBytes = new Uint8Array(await rec.blob.arrayBuffer());
    entries.push({
      path: `samples/${rec.sampleId}.wav`,
      data: wavBytes,
    });
    sampleMeta.push({
      sampleId: rec.sampleId,
      name: rec.name,
      mimeType: rec.mimeType,
      sampleRate: rec.sampleRate,
      channels: rec.channels,
      durationSec: rec.durationSec,
      sizeBytes: rec.sizeBytes,
      tags: rec.tags,
      isFactory: false,
      peaks: rec.peaks,
      createdAt: rec.createdAt,
    });
  }

  const manifest: ProjectBundleManifest = {
    instrumentId: 'sample-groovebox',
    schemaVersion: 'v1.0',
    exportedAt: new Date().toISOString(),
    project,
    sampleMeta,
  };

  entries.unshift({
    path: 'project.json',
    data: encoder.encode(JSON.stringify(manifest, null, 2)),
  });

  const zipBlob = buildZipArchive(entries);
  const slug =
    project.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'sampler-project';

  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}.sgb.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

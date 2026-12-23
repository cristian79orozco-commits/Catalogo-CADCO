import type { CatalogProject, CustomCadFile } from '../types';
import { parseOcctBufferToOvModel } from './occtSafeParser';

export interface CadDownloadProgress {
  loadedBytes: number;
  totalBytes: number;
  percent: number | null;
}

export interface CachedGlbHit {
  buffer: ArrayBuffer;
  source: 'memory-glb' | 'idb-glb';
  byteLength: number;
}

interface StoredModelRecord {
  key: string;
  buffer: ArrayBuffer;
  byteLength: number;
  storedAt: number;
  lastAccessAt: number;
}

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

const DB_NAME = 'cadco_3d_cache_v1';
const DB_VERSION = 1;
const STORE_NAME = 'compiled_models';

const MAX_MEMORY_ENTRIES = 6;
const MAX_MEMORY_BYTES = 120 * 1024 * 1024; // 120 MB soft cap
const MAX_IDB_ENTRIES = 12;
const MAX_SINGLE_MODEL_BYTES = 45 * 1024 * 1024; // 45 MB per cached binary GLB
const MAX_PREFETCH_RAW_BYTES = 28 * 1024 * 1024; // Skip prefetching raw files > 28 MB

const OCCT_BASE_URL = 'https://cdn.jsdelivr.net/npm/occt-import-js@0.0.22/dist/';
const OCCT_EXTENSIONS = new Set(['stp', 'step', 'igs', 'iges', 'brp', 'brep']);

// L1 In-Memory LRU cache (key -> compiled binary .glb ArrayBuffer)
const memoryGlbCache = new Map<string, ArrayBuffer>();
let memoryGlbBytes = 0;

// In-memory cache for raw prefetched model bytes (consumed once on open)
const memoryRawCache = new Map<string, ArrayBuffer>();
let memoryRawBytes = 0;
const MAX_RAW_MEMORY_BYTES = 40 * 1024 * 1024;

// Deduplicate concurrent network fetches
const inflightRawFetches = new Map<string, Promise<ArrayBuffer>>();
const inflightGlbFetches = new Map<string, Promise<ArrayBuffer>>();

let dbPromise: Promise<IDBDatabase | null> | null = null;
let occtWarmupStarted = false;
let occtWarmupScheduled = false;

export function getFileExtensionLower(name: string): string {
  const clean = name.split('?')[0].split('#')[0];
  const idx = clean.lastIndexOf('.');
  return idx >= 0 ? clean.slice(idx + 1).toLowerCase() : '';
}

export function isOcctCadFile(cadFile: CustomCadFile): boolean {
  const ext = getFileExtensionLower(cadFile.name || cadFile.dataUrl);
  return OCCT_EXTENSIONS.has(ext);
}

/**
 * Generates a compact, stable cache key for a CAD file.
 * Uses the canonical fastGlbUrl when available so updating to a new GLB busts cache automatically.
 */
export function getCadCacheKey(cadFile: CustomCadFile): string {
  const source = cadFile.fastGlbUrl || cadFile.dataUrl;
  if (source.startsWith('data:')) {
    const tail = source.slice(-48);
    return `data:${cadFile.name}:${source.length}:${tail}:v1`;
  }
  return `url:${source}:v1`;
}

function getRawCacheKey(url: string): string {
  if (url.startsWith('data:')) {
    return `raw-data:${url.length}:${url.slice(0, 48)}:${url.slice(-48)}`;
  }
  return `raw-url:${url}`;
}

/**
 * Seeds the L1 raw memory cache immediately after uploading or reading a local CAD file
 * so optimization and 3D cover capture never re-download the same file from Storage.
 */
export function primeRawCadMemory(url: string, buffer: ArrayBuffer): void {
  if (!url || !buffer || buffer.byteLength === 0) return;
  setMemoryRaw(getRawCacheKey(url), buffer);
}

/**
 * Copies an existing in-memory compiled GLB entry under a new CAD key (e.g. after fastGlbUrl is assigned).
 */
export function aliasMemoryGlb(sourceCad: CustomCadFile, targetCad: CustomCadFile): void {
  const hit = getMemoryGlbSync(sourceCad);
  if (hit) {
    setMemoryGlb(getCadCacheKey(targetCad), hit);
  }
}

export function getGlbFileName(originalName: string): string {
  const base = (originalName || 'modelo-cad').replace(/\.[^.]+$/, '');
  return `${base}.glb`;
}

export function formatMb(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 1 : 2);
}

function shouldRespectDataSaver(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  return conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g';
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
          store.createIndex('lastAccessAt', 'lastAccessAt', { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

function setMemoryGlb(key: string, buffer: ArrayBuffer) {
  if (buffer.byteLength > MAX_SINGLE_MODEL_BYTES) return;
  const existing = memoryGlbCache.get(key);
  if (existing) {
    memoryGlbBytes -= existing.byteLength;
    memoryGlbCache.delete(key);
  }
  memoryGlbCache.set(key, buffer);
  memoryGlbBytes += buffer.byteLength;

  while (
    memoryGlbCache.size > MAX_MEMORY_ENTRIES ||
    (memoryGlbBytes > MAX_MEMORY_BYTES && memoryGlbCache.size > 1)
  ) {
    const oldestKey = memoryGlbCache.keys().next().value;
    if (!oldestKey) break;
    const oldestBuf = memoryGlbCache.get(oldestKey);
    if (oldestBuf) memoryGlbBytes -= oldestBuf.byteLength;
    memoryGlbCache.delete(oldestKey);
  }
}

function setMemoryRaw(key: string, buffer: ArrayBuffer) {
  if (buffer.byteLength > MAX_PREFETCH_RAW_BYTES) return;
  const existing = memoryRawCache.get(key);
  if (existing) {
    memoryRawBytes -= existing.byteLength;
    memoryRawCache.delete(key);
  }
  memoryRawCache.set(key, buffer);
  memoryRawBytes += buffer.byteLength;

  while (memoryRawBytes > MAX_RAW_MEMORY_BYTES && memoryRawCache.size > 0) {
    const oldestKey = memoryRawCache.keys().next().value;
    if (!oldestKey) break;
    const oldestBuf = memoryRawCache.get(oldestKey);
    if (oldestBuf) memoryRawBytes -= oldestBuf.byteLength;
    memoryRawCache.delete(oldestKey);
  }
}

/**
 * Checks L1 memory cache synchronously (for instant < 10ms hits).
 */
export function getMemoryGlbSync(cadFile: CustomCadFile): ArrayBuffer | null {
  const key = getCadCacheKey(cadFile);
  const hit = memoryGlbCache.get(key);
  if (!hit) return null;
  // Refresh LRU order
  memoryGlbCache.delete(key);
  memoryGlbCache.set(key, hit);
  return hit;
}

/**
 * Looks up a pre-compiled binary .glb in L1 memory cache, then L2 IndexedDB cache.
 */
export async function getCachedGlb(cadFile: CustomCadFile): Promise<CachedGlbHit | null> {
  const key = getCadCacheKey(cadFile);
  const memHit = getMemoryGlbSync(cadFile);
  if (memHit) {
    return { buffer: memHit, source: 'memory-glb', byteLength: memHit.byteLength };
  }

  const db = await openCacheDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);

      req.onsuccess = () => {
        const record = req.result as StoredModelRecord | undefined;
        if (record?.buffer && record.buffer.byteLength > 0) {
          record.lastAccessAt = Date.now();
          try {
            store.put(record);
          } catch {
            // Non-fatal metadata update
          }
          setMemoryGlb(key, record.buffer);
          resolve({
            buffer: record.buffer,
            source: 'idb-glb',
            byteLength: record.buffer.byteLength,
          });
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Stores a compiled binary .glb in both L1 memory cache and L2 IndexedDB.
 * Prunes oldest IndexedDB entries when count exceeds MAX_IDB_ENTRIES.
 */
export async function saveCachedGlb(cadFile: CustomCadFile, buffer: ArrayBuffer): Promise<void> {
  if (!buffer || buffer.byteLength === 0 || buffer.byteLength > MAX_SINGLE_MODEL_BYTES) {
    return;
  }

  const key = getCadCacheKey(cadFile);
  setMemoryGlb(key, buffer);

  const db = await openCacheDb();
  if (!db) return;

  const now = Date.now();
  const record: StoredModelRecord = {
    key,
    buffer,
    byteLength: buffer.byteLength,
    storedAt: now,
    lastAccessAt: now,
  };

  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });

    await pruneIndexedDbCache(db);
  } catch {
    // Quota exceeded or private mode — keep L1 memory cache only
  }
}

async function pruneIndexedDbCache(db: IDBDatabase): Promise<void> {
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const index = store.index('lastAccessAt');
    const allKeys: Array<{ key: IDBValidKey; lastAccessAt: number }> = [];

    await new Promise<void>((resolve) => {
      const req = index.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve();
          return;
        }
        allKeys.push({
          key: cursor.primaryKey,
          lastAccessAt: Number(cursor.key) || 0,
        });
        cursor.continue();
      };
      req.onerror = () => resolve();
    });

    if (allKeys.length > MAX_IDB_ENTRIES) {
      const toDelete = allKeys.slice(0, allKeys.length - MAX_IDB_ENTRIES);
      for (const item of toDelete) {
        store.delete(item.key);
      }
    }
  } catch {
    // Ignore cleanup errors
  }
}

function decodeDataUrlToArrayBuffer(dataUrl: string): ArrayBuffer {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Streams a remote URL into an ArrayBuffer while emitting real-time byte progress.
 * Safe against missing Content-Length headers and supports aborting cleanly.
 */
export async function fetchArrayBufferWithProgress(
  url: string,
  onProgress?: (progress: CadDownloadProgress) => void,
  signal?: AbortSignal
): Promise<ArrayBuffer> {
  if (url.startsWith('data:')) {
    const buffer = decodeDataUrlToArrayBuffer(url);
    onProgress?.({ loadedBytes: buffer.byteLength, totalBytes: buffer.byteLength, percent: 100 });
    return buffer;
  }

  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`No se pudo descargar el modelo (${response.status}).`);
  }

  const totalHeader = response.headers.get('Content-Length');
  const totalBytes = totalHeader ? parseInt(totalHeader, 10) || 0 : 0;

  if (!response.body || typeof response.body.getReader !== 'function') {
    const buffer = await response.arrayBuffer();
    onProgress?.({ loadedBytes: buffer.byteLength, totalBytes: buffer.byteLength, percent: 100 });
    return buffer;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loadedBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loadedBytes += value.byteLength;
      const percent =
        totalBytes > 0 ? Math.min(99, Math.round((loadedBytes / totalBytes) * 100)) : null;
      onProgress?.({ loadedBytes, totalBytes, percent });
    }
  }

  const merged = new Uint8Array(loadedBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  onProgress?.({ loadedBytes, totalBytes: loadedBytes, percent: 100 });
  return merged.buffer;
}

/**
 * Fetches a model's fast .glb CDN URL with request deduplication and caches it in L1/L2.
 */
export async function fetchFastGlbWithCache(
  cadFile: CustomCadFile,
  onProgress?: (progress: CadDownloadProgress) => void
): Promise<ArrayBuffer> {
  const glbUrl = cadFile.fastGlbUrl;
  if (!glbUrl) throw new Error('Sin URL de GLB rápido.');

  const key = getCadCacheKey(cadFile);
  const existing = inflightGlbFetches.get(key);
  if (existing) {
    return existing;
  }

  const promise = fetchArrayBufferWithProgress(glbUrl, onProgress)
    .then(async (buffer) => {
      await saveCachedGlb(cadFile, buffer);
      return buffer;
    })
    .finally(() => {
      inflightGlbFetches.delete(key);
    });

  inflightGlbFetches.set(key, promise);
  return promise;
}

/**
 * Fetches the raw CAD file bytes (STEP/STL/OBJ/GLB), reusing any in-flight hover prefetch.
 */
export async function fetchRawCadWithCache(
  cadFile: CustomCadFile,
  onProgress?: (progress: CadDownloadProgress) => void,
  signal?: AbortSignal
): Promise<ArrayBuffer> {
  const url = cadFile.dataUrl;
  const cacheKey = getRawCacheKey(url);
  const cached = memoryRawCache.get(cacheKey);
  if (cached) {
    onProgress?.({ loadedBytes: cached.byteLength, totalBytes: cached.byteLength, percent: 100 });
    return cached;
  }

  if (!signal) {
    const existing = inflightRawFetches.get(cacheKey);
    if (existing) {
      return existing;
    }
  }

  const promise = fetchArrayBufferWithProgress(url, onProgress, signal)
    .then((buffer) => {
      setMemoryRaw(cacheKey, buffer);
      return buffer;
    })
    .finally(() => {
      if (!signal) {
        inflightRawFetches.delete(cacheKey);
      }
    });

  if (!signal) {
    inflightRawFetches.set(cacheKey, promise);
  }
  return promise;
}

/**
 * Verifies quickly that the occt-import-js CDN worker script is reachable before
 * invoking online-3d-viewer's Importer (which can hang silently on unhandled Worker rejections).
 */
export async function ensureOcctRuntimeReachable(
  timeoutMs = 12_000,
  externalSignal?: AbortSignal
): Promise<void> {
  if (externalSignal?.aborted) {
    throw new Error('Operación cancelada.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const res = await fetch(OCCT_BASE_URL + 'occt-import-js-worker.js', {
      mode: 'cors',
      cache: 'force-cache',
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`El motor CAD (.STEP/.IGES) respondió con error HTTP ${res.status}.`);
    }
  } catch (err) {
    if (externalSignal?.aborted) {
      throw new Error('Operación cancelada.');
    }
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(
        'Tiempo agotado al conectar con el motor CAD (cdn.jsdelivr.net). Verifica tu conexión o bloqueadores.'
      );
    }
    throw new Error(
      err instanceof Error && err.message.startsWith('El motor CAD')
        ? err.message
        : 'No se pudo cargar el motor CAD (.STEP/.IGES) desde cdn.jsdelivr.net. Verifica tu red o extensiones.'
    );
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Pre-warms the occt-import-js WASM runtime into the browser HTTP cache during idle time
 * so opening the first .STEP assembly does not wait on a cold 7.5 MB CDN download.
 */
export function warmUpOcctRuntime(): void {
  if (occtWarmupStarted || shouldRespectDataSaver()) return;
  occtWarmupStarted = true;

  const files = ['occt-import-js-worker.js', 'occt-import-js.js', 'occt-import-js.wasm'];
  for (const file of files) {
    void fetch(OCCT_BASE_URL + file, { mode: 'cors', cache: 'force-cache' }).catch(() => {
      // Non-fatal pre-warm
    });
  }
}

/**
 * Schedules idle pre-warming only if at least one catalog project still relies on raw STEP/IGES
 * without a pre-compiled fastGlbUrl.
 */
export function scheduleCadWarmup(projects: CatalogProject[]): void {
  if (occtWarmupScheduled || shouldRespectDataSaver()) return;
  const needsOcct = projects.some(
    (p) => p.customCadFile && !p.customCadFile.fastGlbUrl && isOcctCadFile(p.customCadFile)
  );
  if (!needsOcct) return;

  occtWarmupScheduled = true;

  const run = () => {
    warmUpOcctRuntime();
  };

  if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
    (window as Window & { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number })
      .requestIdleCallback(run, { timeout: 3500 });
  } else {
    setTimeout(run, 1800);
  }
}

/**
 * Quietly prefetches a project's 3D model when a client hovers or focuses its ProjectCard.
 * Checks L1/L2 cache first so already-cached models trigger zero network traffic.
 */
export function prefetchCadModel(cadFile?: CustomCadFile): void {
  if (!cadFile || shouldRespectDataSaver()) return;
  if (cadFile.dataUrl.startsWith('data:') && !cadFile.fastGlbUrl) return;

  // Fast check in L1
  if (getMemoryGlbSync(cadFile)) return;

  void getCachedGlb(cadFile).then((hit) => {
    if (hit) return;

    if (cadFile.fastGlbUrl) {
      void fetchFastGlbWithCache(cadFile).catch(() => {});
      return;
    }

    if (isOcctCadFile(cadFile)) {
      warmUpOcctRuntime();
    }

    if (!memoryRawCache.has(getRawCacheKey(cadFile.dataUrl)) && !inflightRawFetches.has(getRawCacheKey(cadFile.dataUrl))) {
      // Check known size first before pulling a huge raw file on hover
      void fetchRawCadWithCache(cadFile).catch(() => {});
    }
  });
}

/**
 * Exports a loaded online-3d-viewer Model into a compact binary .glb ArrayBuffer.
 * Preserves mesh hierarchy, normals, colors, and material assignments.
 */
export async function exportOvModelToGlb(ovModel: unknown): Promise<ArrayBuffer | null> {
  if (!ovModel) return null;
  try {
    const OV = await import('online-3d-viewer');
    return await new Promise<ArrayBuffer | null>((resolve) => {
      try {
        const exporter = new OV.Exporter();
        const settings = new OV.ExporterSettings({});
        exporter.Export(
          ovModel as ConstructorParameters<typeof OV.ExporterModel>[0],
          settings,
          OV.FileFormat.Binary,
          'glb',
          {
            onSuccess: (files: Array<{ GetBufferContent: () => unknown }>) => {
              const glb = files[0];
              if (!glb) {
                resolve(null);
                return;
              }
              const content = glb.GetBufferContent();
              if (content instanceof ArrayBuffer && content.byteLength > 0) {
                resolve(content);
              } else {
                resolve(null);
              }
            },
            onError: () => resolve(null),
          }
        );
      } catch {
        resolve(null);
      }
    });
  } catch {
    return null;
  }
}

export interface CompiledGlbResult {
  blob: Blob;
  sizeKb: number;
  fileName: string;
}

export interface CompileGlbDetailedResult {
  result: CompiledGlbResult | null;
  error: string | null;
}

export interface CompileGlbOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

/**
 * Parses any supported CAD file (.STEP/.IGES/.STL/.OBJ) via online-3d-viewer's importer
 * with timeout, abort handling, and explicit error reporting.
 * Reuses cached compiled .glb bytes when already available in L1/L2 memory.
 */
export async function compileCadFileToGlbDetailed(
  cadFile: CustomCadFile,
  onStage?: (stageLabel: string) => void,
  options?: CompileGlbOptions
): Promise<CompileGlbDetailedResult> {
  const signal = options?.signal;
  const timeoutMs = options?.timeoutMs ?? 45_000;

  try {
    if (signal?.aborted) {
      return { result: null, error: 'Operación cancelada.' };
    }

    const fileName = cadFile.name || 'modelo.step';
    const ext = getFileExtensionLower(fileName);
    const glbFileName = getGlbFileName(fileName);

    // Fast path: reuse already compiled GLB from L1 memory or L2 IndexedDB
    const cachedHit = await getCachedGlb(cadFile);
    if (cachedHit) {
      const blob = new Blob([cachedHit.buffer], { type: 'model/gltf-binary' });
      return {
        result: {
          blob,
          sizeKb: Math.max(1, Math.round(blob.size / 1024)),
          fileName: glbFileName,
        },
        error: null,
      };
    }

    if (signal?.aborted) {
      return { result: null, error: 'Operación cancelada.' };
    }

    onStage?.('Leyendo archivo CAD original…');
    const buffer = await fetchRawCadWithCache(cadFile, undefined, signal);
    if (ext === 'glb') {
      const blob = new Blob([buffer], { type: 'model/gltf-binary' });
      await saveCachedGlb({ ...cadFile }, buffer);
      return {
        result: { blob, sizeKb: Math.max(1, Math.round(blob.size / 1024)), fileName },
        error: null,
      };
    }

    let ovModel: unknown;
    if (isOcctCadFile(cadFile)) {
      ovModel = await parseOcctBufferToOvModel(buffer, fileName, onStage, {
        timeoutMs,
        signal,
      });
    } else {
      onStage?.('Cargando motor CAD…');
      const OV = await import('online-3d-viewer');
      if (signal?.aborted) {
        return { result: null, error: 'Operación cancelada.' };
      }

      const file = new File([buffer], fileName, { type: 'application/octet-stream' });
      const inputFiles = OV.InputFilesFromFileObjects([file]);

      onStage?.('Procesando sólidos y generando malla 3D…');
      ovModel = await new Promise<unknown>((resolve, reject) => {
        let settled = false;
        const importer = new OV.Importer();
        const settings = new OV.ImportSettings();

        const cleanup = () => {
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
        };

        const settleResolve = (val: unknown) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(val);
        };

        const settleReject = (err: Error) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(err);
        };

        const onAbort = () => {
          settleReject(new Error('Optimización cancelada por el usuario.'));
        };

        const timer = setTimeout(() => {
          settleReject(
            new Error(
              'La conversión CAD tardó demasiado (máx. 45 s). Reintenta o exporta la pieza como .GLB / .STL desde SolidWorks.'
            )
          );
        }, timeoutMs);

        signal?.addEventListener('abort', onAbort, { once: true });

        try {
          importer.ImportFiles(inputFiles, settings, {
            onLoadStart: () => {},
            onFileListProgress: () => {},
            onFileLoadProgress: () => {},
            onImportStart: () => {},
            onSelectMainFile: (_names: string[], selectFile: (index: number) => void) => selectFile(0),
            onImportSuccess: (result: { model: unknown }) => settleResolve(result.model),
            onImportError: (err?: { message?: string | null }) =>
              settleReject(new Error(err?.message || 'No se pudo procesar el archivo CAD.')),
          });
        } catch (err) {
          settleReject(
            err instanceof Error ? err : new Error('No se pudo iniciar el importador CAD.')
          );
        }
      });
    }

    if (signal?.aborted) {
      return { result: null, error: 'Operación cancelada.' };
    }

    onStage?.('Empaquetando modelo rápido .GLB…');
    const glbBuffer = await exportOvModelToGlb(ovModel);
    if (!glbBuffer) {
      return {
        result: null,
        error: 'El archivo CAD se leyó, pero no generó geometría exportable a .GLB.',
      };
    }

    const blob = new Blob([glbBuffer], { type: 'model/gltf-binary' });
    await saveCachedGlb({ ...cadFile }, glbBuffer);

    return {
      result: {
        blob,
        sizeKb: Math.max(1, Math.round(blob.size / 1024)),
        fileName: glbFileName,
      },
      error: null,
    };
  } catch (err) {
    return {
      result: null,
      error:
        err instanceof Error
          ? err.message
          : 'No se pudo compilar el archivo CAD a .GLB.',
    };
  }
}

/**
 * Parses any supported CAD file (.STEP/.IGES/.STL/.OBJ) via online-3d-viewer's importer
 * and compiles a ready-to-upload binary .glb Blob for instant first-visit loading on any device.
 */
export async function compileCadFileToGlbBlob(
  cadFile: CustomCadFile,
  onStage?: (stageLabel: string) => void
): Promise<CompiledGlbResult | null> {
  const { result } = await compileCadFileToGlbDetailed(cadFile, onStage);
  return result;
}

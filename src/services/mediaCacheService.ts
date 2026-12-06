import { useEffect, useState } from 'react';
import { CanvasState } from '../types/presentation';

const DB_NAME = 'arabic_presentation_cache_v1';
const DB_VERSION = 1;
const STORE_MEDIA = 'mediaBlobs';
const STORE_STATE = 'appState';
const STATE_KEY = 'latestCanvasState';
const MAX_DISPLAY_DIMENSION = 1920;
const MAX_DIRECT_BLOB_BYTES = 850 * 1024;

interface CachedMediaRecord {
  url: string;
  blob: Blob;
  updatedAt: number;
}

const memoryUrlMap = new Map<string, string>();
const inFlightCacheMap = new Map<string, Promise<string>>();
const mediaListeners = new Set<() => void>();

let dbPromise: Promise<IDBDatabase> | null = null;
let lastPrefetchSignature = '';

function notifyMediaListeners(): void {
  mediaListeners.forEach((cb) => cb());
}

function openCacheDatabase(): Promise<IDBDatabase> | null {
  if (typeof indexedDB === 'undefined') return null;
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_MEDIA)) {
        db.createObjectStore(STORE_MEDIA, { keyPath: 'url' });
      }
      if (!db.objectStoreNames.contains(STORE_STATE)) {
        db.createObjectStore(STORE_STATE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((err) => {
    dbPromise = null;
    throw err;
  });

  return dbPromise;
}

async function idbGetMedia(url: string): Promise<CachedMediaRecord | null> {
  const promise = openCacheDatabase();
  if (!promise) return null;
  try {
    const db = await promise;
    return await new Promise<CachedMediaRecord | null>((resolve) => {
      const tx = db.transaction(STORE_MEDIA, 'readonly');
      const store = tx.objectStore(STORE_MEDIA);
      const req = store.get(url);
      req.onsuccess = () =>
        resolve((req.result as CachedMediaRecord | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function idbPutMedia(record: CachedMediaRecord): Promise<void> {
  const promise = openCacheDatabase();
  if (!promise) return;
  try {
    const db = await promise;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_MEDIA, 'readwrite');
      const store = tx.objectStore(STORE_MEDIA);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore quota or private mode failures gracefully
  }
}

async function idbPruneUnusedMedia(validUrls: Set<string>): Promise<void> {
  const promise = openCacheDatabase();
  if (!promise) return;
  try {
    const db = await promise;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_MEDIA, 'readwrite');
      const store = tx.objectStore(STORE_MEDIA);
      const keysReq = store.getAllKeys();
      keysReq.onsuccess = () => {
        const keys = (keysReq.result as string[]) || [];
        for (const key of keys) {
          if (!validUrls.has(key)) {
            store.delete(key);
            const oldObjUrl = memoryUrlMap.get(key);
            if (oldObjUrl && oldObjUrl.startsWith('blob:')) {
              try {
                URL.revokeObjectURL(oldObjUrl);
              } catch {
                // Ignore
              }
              memoryUrlMap.delete(key);
            }
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

export async function saveStateToIndexedDB(state: CanvasState): Promise<void> {
  const promise = openCacheDatabase();
  if (!promise) return;
  try {
    const db = await promise;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_STATE, 'readwrite');
      const store = tx.objectStore(STORE_STATE);
      store.put(state, STATE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

export async function loadStateFromIndexedDB(): Promise<Partial<CanvasState> | null> {
  const promise = openCacheDatabase();
  if (!promise) return null;
  try {
    const db = await promise;
    return await new Promise<Partial<CanvasState> | null>((resolve) => {
      const tx = db.transaction(STORE_STATE, 'readonly');
      const store = tx.objectStore(STORE_STATE);
      const req = store.get(STATE_KEY);
      req.onsuccess = () =>
        resolve((req.result as Partial<CanvasState> | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

/**
 * Proportionally scales down oversized images to <= 1920px max dimension
 * before caching in IndexedDB, keeping full image dimensions intact (zero cropping).
 */
async function optimizeBlobForLocalCache(blob: Blob): Promise<Blob> {
  if (blob.type === 'image/svg+xml' || blob.type === 'image/gif') {
    return blob;
  }

  let objectUrl = '';
  try {
    objectUrl = URL.createObjectURL(blob);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode failed'));
      el.src = objectUrl;
    });

    const maxSide = Math.max(img.naturalWidth, img.naturalHeight);
    if (
      maxSide <= MAX_DISPLAY_DIMENSION &&
      blob.size <= MAX_DIRECT_BLOB_BYTES
    ) {
      return blob;
    }

    const scale = Math.min(1, MAX_DISPLAY_DIMENSION / Math.max(1, maxSide));
    const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
    const targetH = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return blob;
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const preferType =
      blob.type === 'image/png' ? 'image/webp' : 'image/jpeg';
    const encoded = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, preferType, 0.85)
    );
    if (encoded && encoded.size > 0 && encoded.size < blob.size) {
      return encoded;
    }
    return blob;
  } catch {
    return blob;
  } finally {
    if (objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // Ignore
      }
    }
  }
}

function predecodeImageUrl(src: string): void {
  if (typeof Image === 'undefined' || !src) return;
  const img = new Image();
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer';
  img.src = src;
  if (typeof img.decode === 'function') {
    img.decode().catch(() => {
      // Ignore decode warnings
    });
  }
}

export function getInstantMediaUrl(originalUrl?: string): string | undefined {
  if (!originalUrl) return undefined;
  return memoryUrlMap.get(originalUrl) ?? originalUrl;
}

export async function cacheMediaUrl(originalUrl: string): Promise<string> {
  if (!originalUrl) return '';

  const cachedMem = memoryUrlMap.get(originalUrl);
  if (cachedMem) {
    return cachedMem;
  }

  const pending = inFlightCacheMap.get(originalUrl);
  if (pending) {
    return pending;
  }

  const job = (async () => {
    try {
      // 1. Check IndexedDB first (zero network)
      const existing = await idbGetMedia(originalUrl);
      if (existing && existing.blob && existing.blob.size > 0) {
        const localUrl = URL.createObjectURL(existing.blob);
        memoryUrlMap.set(originalUrl, localUrl);
        predecodeImageUrl(localUrl);
        notifyMediaListeners();
        return localUrl;
      }

      // 2. Fetch from network / data URL
      const response = await fetch(originalUrl, {
        mode: originalUrl.startsWith('data:') ? 'same-origin' : 'cors',
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const rawBlob = await response.blob();
      const optimizedBlob = await optimizeBlobForLocalCache(rawBlob);

      await idbPutMedia({
        url: originalUrl,
        blob: optimizedBlob,
        updatedAt: Date.now(),
      });

      const localUrl = URL.createObjectURL(optimizedBlob);
      memoryUrlMap.set(originalUrl, localUrl);
      predecodeImageUrl(localUrl);
      notifyMediaListeners();
      return localUrl;
    } catch {
      // Fallback: warm standard HTTP browser cache via <img>
      predecodeImageUrl(originalUrl);
      return originalUrl;
    } finally {
      inFlightCacheMap.delete(originalUrl);
    }
  })();

  inFlightCacheMap.set(originalUrl, job);
  return job;
}

/**
 * Automatically downloads, optimizes (<= 1920px), and caches all project slides
 * and overlay images into IndexedDB so slide transitions are instantaneous.
 */
export function prefetchAllProjectMedia(state: CanvasState): void {
  if (typeof window === 'undefined') return;

  const activeUrls: string[] = [];
  const secondaryUrls: string[] = [];
  const allValidSet = new Set<string>();

  state.pages.forEach((page, pIdx) => {
    const bucket = pIdx === state.currentPageIndex ? activeUrls : secondaryUrls;
    page.elements.forEach((el) => {
      if (el.type === 'image' && el.imageUrl) {
        allValidSet.add(el.imageUrl);
        bucket.push(el.imageUrl);
      }
    });
    page.slides.forEach((slide) => {
      if (slide.imageUrl) {
        allValidSet.add(slide.imageUrl);
        bucket.push(slide.imageUrl);
      }
      slide.elements.forEach((el) => {
        if (el.type === 'image' && el.imageUrl) {
          allValidSet.add(el.imageUrl);
          bucket.push(el.imageUrl);
        }
      });
    });
  });

  const orderedUnique = Array.from(new Set([...activeUrls, ...secondaryUrls]));
  const signature = orderedUnique.join('|');
  if (signature === lastPrefetchSignature) {
    return;
  }
  lastPrefetchSignature = signature;

  void (async () => {
    await idbPruneUnusedMedia(allValidSet);
    const BATCH_SIZE = 3;
    for (let i = 0; i < orderedUnique.length; i += BATCH_SIZE) {
      const batch = orderedUnique.slice(i, i + BATCH_SIZE);
      await Promise.all(batch.map((url) => cacheMediaUrl(url)));
    }
  })();
}

export function useCachedImageSrc(originalUrl?: string): string | undefined {
  const [resolvedUrl, setResolvedUrl] = useState<string | undefined>(() =>
    getInstantMediaUrl(originalUrl)
  );

  useEffect(() => {
    if (!originalUrl) {
      setResolvedUrl(undefined);
      return;
    }

    const syncNow = () => {
      setResolvedUrl(getInstantMediaUrl(originalUrl));
    };

    syncNow();
    mediaListeners.add(syncNow);
    void cacheMediaUrl(originalUrl);

    return () => {
      mediaListeners.delete(syncNow);
    };
  }, [originalUrl]);

  return resolvedUrl;
}

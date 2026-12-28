/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BodyMeasurement } from '../types/workout';
import { safeStorage } from './storage';
import {
  IDB_PHOTO_SOFT_BUDGET_BYTES,
  getCachedPhotoBytes,
  isIdbPhotoRef,
  isPhotoVaultIndexedDbSupported,
  parsePhotoRef,
} from './photoVaultIdb';

export const LOCAL_PHOTO_SOFT_BUDGET_BYTES = 3_500_000; // Legacy localStorage budget fallback
export { IDB_PHOTO_SOFT_BUDGET_BYTES, isPhotoVaultIndexedDbSupported };

export function getEffectivePhotoBudgetBytes(
  idbSupported: boolean = isPhotoVaultIndexedDbSupported()
): number {
  return idbSupported ? IDB_PHOTO_SOFT_BUDGET_BYTES : LOCAL_PHOTO_SOFT_BUDGET_BYTES;
}

export function getLocalOnlyPhotosKey(userId?: string | null): string {
  return userId
    ? `meutreino_local_only_photos_${userId}`
    : 'meutreino_local_only_photos_global';
}

export function getLocalOnlyPhotosPref(userId?: string | null): boolean {
  return Boolean(safeStorage.get<boolean>(getLocalOnlyPhotosKey(userId), false));
}

export function setLocalOnlyPhotosPref(
  userId: string | null | undefined,
  enabled: boolean
): void {
  safeStorage.set(getLocalOnlyPhotosKey(userId), Boolean(enabled));
}

export function estimatePhotoStringBytes(dataUrl?: string): number {
  if (typeof dataUrl !== 'string' || !dataUrl || isIdbPhotoRef(dataUrl)) return 0;
  return dataUrl.length;
}

export function estimateMeasurementsPhotoBytes(
  measurements: BodyMeasurement[],
  userId?: string | null
): { totalBytes: number; photoCount: number } {
  let totalBytes = 0;
  let photoCount = 0;

  for (const m of measurements) {
    const entries: Array<{ slot: 'front' | 'back' | 'side'; val?: string }> = [
      { slot: 'front', val: m.photoFront },
      { slot: 'back', val: m.photoBack },
      { slot: 'side', val: m.photoSide },
    ];
    for (const { slot, val } of entries) {
      if (typeof val !== 'string' || val.length === 0) continue;
      if (isIdbPhotoRef(val)) {
        const parsed = parsePhotoRef(val);
        const targetId = parsed?.measurementId || m.id;
        const targetSlot = parsed?.slot || slot;
        const cachedBytes = getCachedPhotoBytes(userId, targetId, targetSlot, val);
        if (cachedBytes > 0) {
          totalBytes += cachedBytes;
          photoCount += 1;
        }
      } else {
        totalBytes += val.length;
        photoCount += 1;
      }
    }
  }

  return { totalBytes, photoCount };
}

export function formatPhotoByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}

/**
 * Libera imediatamente o buffer gráfico (GPU backing store) de um canvas após
 * exportação, prevenindo recarregamentos por falta de memória no iOS Safari.
 */
export function releaseCanvasMemory(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  try {
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // Ignore read-only canvas errors in synthetic test environments
  }
}

/**
 * Converte um Blob já comprimido em Data URL sem recodificar os pixels do canvas.
 */
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image blob'));
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Invalid blob data URL result'));
      }
    };
    reader.readAsDataURL(blob);
  });
}

/**
 * Compresses an HTMLImageElement to WebP (with automatic JPEG fallback when WebP
 * encoding is unsupported by the browser's canvas implementation).
 * Uses higher quality defaults (960px @ 0.80) now that photos live in IndexedDB rather than 5 MB localStorage.
 */
export function compressProgressPhotoCanvas(
  img: HTMLImageElement,
  maxDim = 960,
  quality = 0.8
): { dataUrl: string; format: 'webp' | 'jpeg' } {
  const canvas = document.createElement('canvas');
  try {
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!Number.isFinite(srcW) || !Number.isFinite(srcH) || srcW <= 0 || srcH <= 0) {
      throw new Error('Invalid image dimensions');
    }
    const largestSide = Math.max(srcW, srcH);
    const scaleSize = largestSide > maxDim ? maxDim / largestSide : 1;
    const width = srcW * scaleSize;
    const height = srcH * scaleSize;

    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    try {
      const webpUrl = canvas.toDataURL('image/webp', quality);
      if (webpUrl.startsWith('data:image/webp')) {
        return { dataUrl: webpUrl, format: 'webp' };
      }
    } catch {
      // Fallback to JPEG below
    }

    return {
      dataUrl: canvas.toDataURL('image/jpeg', quality),
      format: 'jpeg',
    };
  } finally {
    releaseCanvasMemory(canvas);
  }
}

/**
 * Decodifica e comprime uma foto selecionada pelo usuário usando Object URL
 * temporário (sem duplicar arquivos de 12–48 MP em base64 na RAM do iOS/Android),
 * liberando a URL e o buffer do canvas imediatamente ao concluir.
 */
export async function compressProgressPhotoFile(
  file: File,
  maxDim = 960,
  quality = 0.8
): Promise<{ dataUrl: string; format: 'webp' | 'jpeg' }> {
  const canUseObjectUrl =
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function' &&
    typeof URL.revokeObjectURL === 'function';

  let srcUrl: string;
  let shouldRevoke = false;

  if (canUseObjectUrl) {
    srcUrl = URL.createObjectURL(file);
    shouldRevoke = true;
  } else {
    srcUrl = await blobToDataUrl(file);
  }

  const img = new Image();
  img.decoding = 'async';

  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('INVALID_IMAGE'));
      img.src = srcUrl;
    });
    return compressProgressPhotoCanvas(img, maxDim, quality);
  } finally {
    img.onload = null;
    img.onerror = null;
    img.src = '';
    if (shouldRevoke) {
      try {
        URL.revokeObjectURL(srcUrl);
      } catch {
        // Ignore revoke errors
      }
    }
  }
}

/**
 * Preserves local-only progress photos when a remote measurement snapshot overwrites
 * metadata (weight, circumferences, notes) without carrying base64 photo fields.
 */
export function preserveLocalMeasurementPhotos(
  remote: BodyMeasurement,
  local: BodyMeasurement | undefined,
  localOnlyEnabled: boolean
): BodyMeasurement {
  if (!localOnlyEnabled || !local) {
    return remote;
  }
  return {
    ...remote,
    photoFront: local.photoFront ?? remote.photoFront,
    photoBack: local.photoBack ?? remote.photoBack,
    photoSide: local.photoSide ?? remote.photoSide,
  };
}

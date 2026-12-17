/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BodyMeasurement } from '../types/workout';
import { safeStorage } from './storage';

export const LOCAL_PHOTO_SOFT_BUDGET_BYTES = 3_500_000; // ~3.5 MB practical localStorage budget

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
  if (typeof dataUrl !== 'string' || !dataUrl) return 0;
  return dataUrl.length;
}

export function estimateMeasurementsPhotoBytes(
  measurements: BodyMeasurement[]
): { totalBytes: number; photoCount: number } {
  let totalBytes = 0;
  let photoCount = 0;

  for (const m of measurements) {
    for (const photo of [m.photoFront, m.photoBack, m.photoSide]) {
      if (typeof photo === 'string' && photo.length > 0) {
        totalBytes += photo.length;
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
 * Compresses an HTMLImageElement to WebP (with automatic JPEG fallback when WebP
 * encoding is unsupported by the browser's canvas implementation).
 */
export function compressProgressPhotoCanvas(
  img: HTMLImageElement,
  maxDim = 640,
  quality = 0.72
): { dataUrl: string; format: 'webp' | 'jpeg' } {
  const canvas = document.createElement('canvas');
  const largestSide = Math.max(img.width, img.height);
  const scaleSize = largestSide > maxDim ? maxDim / largestSide : 1;
  const width = img.width * scaleSize;
  const height = img.height * scaleSize;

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

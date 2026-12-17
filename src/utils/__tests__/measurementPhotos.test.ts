import { describe, it, expect, beforeEach } from 'vitest';
import {
  getLocalOnlyPhotosKey,
  getLocalOnlyPhotosPref,
  setLocalOnlyPhotosPref,
  estimateMeasurementsPhotoBytes,
  formatPhotoByteSize,
  preserveLocalMeasurementPhotos,
} from '../measurementPhotos';
import { safeStorage } from '../storage';
import { BodyMeasurement } from '../../types/workout';

describe('measurementPhotos utilities', () => {
  const userId = 'test_user_photos';

  beforeEach(() => {
    safeStorage.remove(getLocalOnlyPhotosKey(userId));
  });

  it('persists and reads local-only photos preference per user', () => {
    expect(getLocalOnlyPhotosPref(userId)).toBe(false);
    setLocalOnlyPhotosPref(userId, true);
    expect(getLocalOnlyPhotosPref(userId)).toBe(true);
    setLocalOnlyPhotosPref(userId, false);
    expect(getLocalOnlyPhotosPref(userId)).toBe(false);
  });

  it('estimates total photo byte usage and formats sizes cleanly', () => {
    const measurements: BodyMeasurement[] = [
      {
        id: 'm1',
        date: '2026-05-01',
        weightKg: 80,
        photoFront: 'data:image/webp;base64,' + 'A'.repeat(1000),
        photoSide: 'data:image/webp;base64,' + 'B'.repeat(500),
      },
      {
        id: 'm2',
        date: '2026-05-08',
        weightKg: 79.4,
      },
    ];

    const stats = estimateMeasurementsPhotoBytes(measurements);
    expect(stats.photoCount).toBe(2);
    expect(stats.totalBytes).toBe(1500 + 23 * 2);
    expect(formatPhotoByteSize(0)).toBe('0 KB');
    expect(formatPhotoByteSize(512)).toBe('512 B');
    expect(formatPhotoByteSize(42 * 1024)).toBe('42 KB');
    expect(formatPhotoByteSize(1.5 * 1024 * 1024)).toBe('1,50 MB');
  });

  it('preserves local progress photos during remote merge when local-only mode is active', () => {
    const local: BodyMeasurement = {
      id: 'm1',
      date: '2026-05-01',
      weightKg: 80,
      waistCm: 84,
      photoFront: 'data:image/webp;base64,LOCALFRONT',
      photoBack: 'data:image/webp;base64,LOCALBACK',
    };
    const remote: BodyMeasurement = {
      id: 'm1',
      date: '2026-05-01',
      weightKg: 79.5,
      waistCm: 83,
    };

    const mergedLocalOnly = preserveLocalMeasurementPhotos(remote, local, true);
    expect(mergedLocalOnly.weightKg).toBe(79.5);
    expect(mergedLocalOnly.waistCm).toBe(83);
    expect(mergedLocalOnly.photoFront).toBe('data:image/webp;base64,LOCALFRONT');
    expect(mergedLocalOnly.photoBack).toBe('data:image/webp;base64,LOCALBACK');

    const mergedCloudMode = preserveLocalMeasurementPhotos(remote, local, false);
    expect(mergedCloudMode.photoFront).toBeUndefined();
    expect(mergedCloudMode.photoBack).toBeUndefined();
  });
});

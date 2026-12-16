import { describe, it, expect, beforeEach } from 'vitest';
import {
  setUserPin,
  hasUserPinConfigured,
  verifyUserPin,
  removeUserPin,
  isBiometricAppLockEnabled,
  getAppLockTimeoutMinutes,
  setAppLockTimeoutMinutes,
} from '../biometricAuth';

describe('local PIN and auto-lock timeout', () => {
  const uid = 'test_pin_user_1';

  beforeEach(() => {
    removeUserPin(uid);
  });

  it('stores PIN with PBKDF2 hash and verifies correctly', async () => {
    expect(hasUserPinConfigured(uid)).toBe(false);
    const saveRes = await setUserPin(uid, '2580');
    expect(saveRes.success).toBe(true);
    expect(hasUserPinConfigured(uid)).toBe(true);
    expect(isBiometricAppLockEnabled(uid)).toBe(true);

    const ok = await verifyUserPin(uid, '2580');
    expect(ok.valid).toBe(true);

    const bad = await verifyUserPin(uid, '0000');
    expect(bad.valid).toBe(false);
  });

  it('rejects non-numeric or invalid-length PINs', async () => {
    const shortRes = await setUserPin(uid, '123');
    expect(shortRes.success).toBe(false);
    const alphaRes = await setUserPin(uid, '12ab');
    expect(alphaRes.success).toBe(false);
  });

  it('locks out after 5 consecutive failed PIN attempts', async () => {
    const rateUid = 'test_pin_rate_limit_user';
    removeUserPin(rateUid);
    await setUserPin(rateUid, '135790');

    for (let i = 0; i < 4; i++) {
      const res = await verifyUserPin(rateUid, '999999');
      expect(res.valid).toBe(false);
      expect(res.blocked).toBeFalsy();
    }

    const fifth = await verifyUserPin(rateUid, '999999');
    expect(fifth.valid).toBe(false);
    expect(fifth.blocked).toBe(true);
    expect((fifth.remainingSec || 0) > 0).toBe(true);

    removeUserPin(rateUid);
  });

  it('persists auto-lock timeout preference and defaults to 5 min', () => {
    expect(getAppLockTimeoutMinutes('fresh_user_timeout')).toBe(5);
    setAppLockTimeoutMinutes(uid, 0);
    expect(getAppLockTimeoutMinutes(uid)).toBe(0);
    setAppLockTimeoutMinutes(uid, 15);
    expect(getAppLockTimeoutMinutes(uid)).toBe(15);
  });
});

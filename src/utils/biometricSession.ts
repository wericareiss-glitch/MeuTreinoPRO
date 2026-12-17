/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Lightweight biometric/PIN lock session state (zero WebAuthn or WebCrypto PBKDF2 code).
 * Loaded eagerly at boot so full WebAuthn/crypto helpers in biometricAuth.ts stay lazy.
 */

import { safeStorage } from './storage';

export const BIOMETRIC_CREDENTIALS_KEY = 'mtp_webauthn_credentials_v1';
export const BIOMETRIC_APP_LOCK_KEY = 'mtp_webauthn_app_lock_v1';
export const BIOMETRIC_SESSION_UNLOCKED_KEY = 'mtp_webauthn_session_unlocked';
export const APP_LOCK_TIMEOUT_KEY = 'mtp_app_lock_timeout_v1';
export const LOCAL_PIN_STORE_KEY = 'mtp_local_pin_v1';
export const BIOMETRIC_EVENT_NAME = 'meutreino:biometric-updated';

export type AutoLockTimeoutMinutes = 0 | 1 | 5 | 15;

export interface StoredPinRecord {
  saltB64: string;
  hashB64: string;
  iterations: number;
  updatedAt: string;
}

export interface StoredBiometricCredential {
  credentialId: string; // Base64URL encoded rawId
  userId: string;
  username: string;
  userDisplayName: string;
  deviceLabel: string;
  createdAt: string;
  lastUsedAt: string;
  publicKeySpki?: string; // Base64URL encoded SPKI public key
  publicKeyAlgorithm?: number; // COSE algorithm (-7 ES256, -257 RS256)
}

export function notifyBiometricChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(BIOMETRIC_EVENT_NAME));
  }
}

export function onBiometricChange(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(BIOMETRIC_EVENT_NAME, callback);
  return () => window.removeEventListener(BIOMETRIC_EVENT_NAME, callback);
}

export function getStoredBiometricCredentials(): StoredBiometricCredential[] {
  return safeStorage.get<StoredBiometricCredential[]>(BIOMETRIC_CREDENTIALS_KEY, []);
}

export function getUserBiometricCredentials(userId: string): StoredBiometricCredential[] {
  if (!userId) return [];
  return getStoredBiometricCredentials().filter((c) => c.userId === userId);
}

export function hasUserBiometricEnabled(userId?: string | null): boolean {
  if (!userId) {
    return getStoredBiometricCredentials().length > 0;
  }
  return getUserBiometricCredentials(userId).length > 0;
}

export function hasUserPinConfigured(userId: string): boolean {
  if (!userId) return false;
  const store = safeStorage.get<Record<string, StoredPinRecord>>(LOCAL_PIN_STORE_KEY, {});
  const rec = store[userId];
  return Boolean(rec && rec.saltB64 && rec.hashB64);
}

export function isBiometricAppLockEnabled(userId: string): boolean {
  if (!userId || (!hasUserBiometricEnabled(userId) && !hasUserPinConfigured(userId))) return false;
  const map = safeStorage.get<Record<string, boolean>>(BIOMETRIC_APP_LOCK_KEY, {});
  return Boolean(map[userId]);
}

export function setBiometricAppLockEnabled(userId: string, enabled: boolean): void {
  if (!userId) return;
  const map = safeStorage.get<Record<string, boolean>>(BIOMETRIC_APP_LOCK_KEY, {});
  map[userId] = enabled;
  safeStorage.set(BIOMETRIC_APP_LOCK_KEY, map);
  if (enabled) {
    markBiometricSessionUnlocked(userId, true);
  }
  notifyBiometricChange();
}

export function getAppLockTimeoutMinutes(userId: string): AutoLockTimeoutMinutes {
  if (!userId) return 5;
  const map = safeStorage.get<Record<string, number>>(APP_LOCK_TIMEOUT_KEY, {});
  const val = map[userId];
  if (val === 0 || val === 1 || val === 5 || val === 15) return val;
  return 5;
}

export function setAppLockTimeoutMinutes(userId: string, minutes: AutoLockTimeoutMinutes): void {
  if (!userId) return;
  const map = safeStorage.get<Record<string, number>>(APP_LOCK_TIMEOUT_KEY, {});
  map[userId] = minutes;
  safeStorage.set(APP_LOCK_TIMEOUT_KEY, map);
  notifyBiometricChange();
}

// Nonce criptográfico em memória por execução para impedir bypass manual via DevTools sessionStorage
const SESSION_RUNTIME_NONCE = (() => {
  const arr = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(arr);
  }
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
})();
const unlockedUsersInMemory = new Set<string>();

function computeSessionUnlockToken(userId: string): string {
  return `mtp_bio_ok_${userId}_${SESSION_RUNTIME_NONCE}`;
}

export function isBiometricSessionUnlocked(userId: string): boolean {
  if (!userId) return false;
  if (typeof window === 'undefined') return false;
  if (!unlockedUsersInMemory.has(userId)) return false;
  try {
    const expectedToken = computeSessionUnlockToken(userId);
    return sessionStorage.getItem(`${BIOMETRIC_SESSION_UNLOCKED_KEY}_${userId}`) === expectedToken;
  } catch {
    return unlockedUsersInMemory.has(userId);
  }
}

export function markBiometricSessionUnlocked(userId: string, unlocked: boolean): void {
  if (!userId || typeof window === 'undefined') return;
  if (unlocked) {
    unlockedUsersInMemory.add(userId);
  } else {
    unlockedUsersInMemory.delete(userId);
  }
  try {
    if (unlocked) {
      sessionStorage.setItem(
        `${BIOMETRIC_SESSION_UNLOCKED_KEY}_${userId}`,
        computeSessionUnlockToken(userId)
      );
    } else {
      sessionStorage.removeItem(`${BIOMETRIC_SESSION_UNLOCKED_KEY}_${userId}`);
    }
  } catch {
    // Ignore sessionStorage restrictions; unlockedUsersInMemory still enforces state
  }
  notifyBiometricChange();
}

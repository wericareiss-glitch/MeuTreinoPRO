/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { safeStorage } from '../storage';
import {
  BIOMETRIC_APP_LOCK_KEY,
  LOCAL_PIN_STORE_KEY,
  StoredPinRecord,
  notifyBiometricChange,
  hasUserBiometricEnabled,
  setBiometricAppLockEnabled,
  markBiometricSessionUnlocked,
} from '../biometricSession';
import {
  bufferToBase64Url,
  base64UrlToUint8Array,
  constantTimeEquals,
  derivePinHash,
} from './biometricCrypto';

const PIN_PBKDF2_ITERATIONS = 100000;
const PIN_MAX_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 30000;
const PIN_ATTEMPTS_KEY = 'mtp_pin_attempts_v1';

interface PinAttemptState {
  fails: number;
  blockedUntil: number;
}

function getPinAttemptMap(): Record<string, PinAttemptState> {
  const raw = safeStorage.get<Record<string, PinAttemptState>>(PIN_ATTEMPTS_KEY, {});
  return raw && typeof raw === 'object' ? raw : {};
}

function getPinAttemptState(userId: string): PinAttemptState | undefined {
  return getPinAttemptMap()[userId];
}

function setPinAttemptState(userId: string, state: PinAttemptState): void {
  const map = getPinAttemptMap();
  map[userId] = state;
  safeStorage.set(PIN_ATTEMPTS_KEY, map);
}

function clearPinAttemptState(userId: string): void {
  const map = getPinAttemptMap();
  if (userId in map) {
    delete map[userId];
    safeStorage.set(PIN_ATTEMPTS_KEY, map);
  }
}

/**
 * Salva um PIN local de 4 a 6 dígitos usando PBKDF2-SHA256 com salt aleatório por usuário
 */
export async function setUserPin(
  userId: string,
  pin: string
): Promise<{ success: boolean; error?: string }> {
  if (!userId) return { success: false, error: 'Usuário inválido.' };
  if (!/^\d{4,6}$/.test(pin)) {
    return { success: false, error: 'O PIN deve conter entre 4 e 6 dígitos numéricos.' };
  }
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    return { success: false, error: 'Criptografia do navegador indisponível neste ambiente.' };
  }
  try {
    const salt = new Uint8Array(16);
    crypto.getRandomValues(salt);
    const hash = await derivePinHash(pin, salt, PIN_PBKDF2_ITERATIONS);
    const store = safeStorage.get<Record<string, StoredPinRecord>>(LOCAL_PIN_STORE_KEY, {});
    store[userId] = {
      saltB64: bufferToBase64Url(salt),
      hashB64: bufferToBase64Url(hash),
      iterations: PIN_PBKDF2_ITERATIONS,
      updatedAt: new Date().toISOString(),
    };
    safeStorage.set(LOCAL_PIN_STORE_KEY, store);
    clearPinAttemptState(userId);
    setBiometricAppLockEnabled(userId, true);
    markBiometricSessionUnlocked(userId, true);
    notifyBiometricChange();
    return { success: true };
  } catch {
    return { success: false, error: 'Não foi possível salvar o PIN neste dispositivo.' };
  }
}

/**
 * Remove o PIN local do usuário
 */
export function removeUserPin(userId: string): void {
  if (!userId) return;
  const store = safeStorage.get<Record<string, StoredPinRecord>>(LOCAL_PIN_STORE_KEY, {});
  delete store[userId];
  safeStorage.set(LOCAL_PIN_STORE_KEY, store);
  clearPinAttemptState(userId);
  if (!hasUserBiometricEnabled(userId)) {
    const map = safeStorage.get<Record<string, boolean>>(BIOMETRIC_APP_LOCK_KEY, {});
    delete map[userId];
    safeStorage.set(BIOMETRIC_APP_LOCK_KEY, map);
    markBiometricSessionUnlocked(userId, false);
  }
  notifyBiometricChange();
}

/**
 * Valida o PIN local com comparação em tempo constante e proteção contra força bruta persistente
 */
export async function verifyUserPin(
  userId: string,
  pin: string
): Promise<{ valid: boolean; blocked?: boolean; remainingSec?: number }> {
  if (!userId || !/^\d{4,6}$/.test(pin)) return { valid: false };
  const now = Date.now();
  const state = getPinAttemptState(userId);
  if (state && state.blockedUntil > now) {
    return {
      valid: false,
      blocked: true,
      remainingSec: Math.max(1, Math.ceil((state.blockedUntil - now) / 1000)),
    };
  }
  const store = safeStorage.get<Record<string, StoredPinRecord>>(LOCAL_PIN_STORE_KEY, {});
  const rec = store[userId];
  if (!rec || typeof crypto === 'undefined' || !crypto.subtle) {
    return { valid: false };
  }
  try {
    const salt = base64UrlToUint8Array(rec.saltB64);
    const expectedHash = base64UrlToUint8Array(rec.hashB64);
    const rawIter =
      typeof rec.iterations === 'number' && Number.isFinite(rec.iterations)
        ? Math.round(rec.iterations)
        : PIN_PBKDF2_ITERATIONS;
    const safeIterations = Math.min(500000, Math.max(100000, rawIter));
    const candidateHash = await derivePinHash(pin, salt, safeIterations);
    const isMatch = constantTimeEquals(candidateHash, expectedHash);
    if (isMatch) {
      clearPinAttemptState(userId);
      return { valid: true };
    }
    const nextFails = (state?.fails || 0) + 1;
    if (nextFails >= PIN_MAX_ATTEMPTS) {
      setPinAttemptState(userId, { fails: 0, blockedUntil: now + PIN_LOCKOUT_MS });
      return {
        valid: false,
        blocked: true,
        remainingSec: Math.ceil(PIN_LOCKOUT_MS / 1000),
      };
    }
    setPinAttemptState(userId, { fails: nextFails, blockedUntil: 0 });
    return { valid: false };
  } catch {
    return { valid: false };
  }
}

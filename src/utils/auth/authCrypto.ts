/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { UserProfile } from '../../types/workout';
import { safeStorage } from '../storage';

const LOGIN_RATE_LIMIT_KEY = 'mtp_auth_rate_limit_v1';
const HASH_PREFIX_V1 = 'mtp_hash_v1$';
export const HASH_PREFIX_V2 = 'mtp_hash_v2$';
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 60 * 1000; // 60 segundos de bloqueio após 5 tentativas inválidas

interface LoginAttemptRecord {
  count: number;
  lockedUntil: number;
}

export function generateSecureRandomHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Comparação em tempo constante para mitigar ataques de canal lateral por tempo (Timing Attacks)
 */
export function constantTimeEqual(a: string, b: string): boolean {
  const lenA = a.length;
  const lenB = b.length;
  const maxLen = Math.max(lenA, lenB);
  let diff = lenA ^ lenB;
  for (let i = 0; i < maxLen; i++) {
    const codeA = i < lenA ? a.charCodeAt(i) : 0;
    const codeB = i < lenB ? b.charCodeAt(i) : 0;
    diff |= codeA ^ codeB;
  }
  return diff === 0;
}

function computeSaltedDigestV1(password: string, salt: string): string {
  const input = `${salt}::${password}`;
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let round = 0; round < 64; round++) {
    for (let i = 0; i < input.length; i++) {
      const ch = input.charCodeAt(i) + round;
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  const part3 = ((h1 ^ h2) >>> 0).toString(16).padStart(8, '0');
  return `${part1}${part2}${part3}`;
}

/**
 * Key stretching V2 com 10.000 iterações com CSPRNG salt para credenciais locais
 */
function computeSaltedDigestV2(password: string, salt: string): string {
  const input = `${salt}::${password}`;
  let s0 = 0x6a09e667 ^ input.length;
  let s1 = 0xbb67ae85 ^ input.length;
  let s2 = 0x3c6ef372 ^ input.length;
  let s3 = 0xa54ff53a ^ input.length;

  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    s0 = Math.imul(s0 ^ ch, 0x85ebca6b);
    s1 = Math.imul(s1 ^ (ch + i), 0xc2b2ae35);
    s2 = Math.imul(s2 ^ (ch * 31), 0x27d4eb2f);
    s3 = Math.imul(s3 ^ (ch ^ (i * 17)), 0x165667b1);
  }

  for (let round = 0; round < 10000; round++) {
    s0 = Math.imul(s0 ^ (s0 >>> 16) ^ round, 0x85ebca6b) ^ s1;
    s1 = Math.imul(s1 ^ (s1 >>> 13), 0xc2b2ae35) ^ s2;
    s2 = Math.imul(s2 ^ (s2 >>> 15) ^ round, 0x27d4eb2f) ^ s3;
    s3 = Math.imul(s3 ^ (s3 >>> 14), 0x165667b1) ^ s0;
  }

  const p0 = (s0 >>> 0).toString(16).padStart(8, '0');
  const p1 = (s1 >>> 0).toString(16).padStart(8, '0');
  const p2 = (s2 >>> 0).toString(16).padStart(8, '0');
  const p3 = (s3 >>> 0).toString(16).padStart(8, '0');
  return `${p0}${p1}${p2}${p3}`;
}

export function isHashedPassword(value?: string): boolean {
  if (!value) return false;
  return value.startsWith(HASH_PREFIX_V2) || value.startsWith(HASH_PREFIX_V1);
}

export function hashPassword(plainPassword: string, existingSalt?: string): string {
  if (!plainPassword) return '';
  if (plainPassword.startsWith(HASH_PREFIX_V2)) return plainPassword;
  const salt = existingSalt || generateSecureRandomHex(16);
  const digest = computeSaltedDigestV2(plainPassword, salt);
  return `${HASH_PREFIX_V2}${salt}$${digest}`;
}

export function verifyPasswordHash(inputPassword: string, storedPassword: string): boolean {
  if (!storedPassword || !inputPassword) return false;
  if (storedPassword.startsWith(HASH_PREFIX_V2)) {
    const parts = storedPassword.split('$');
    const salt = parts[1] || '';
    const expected = parts[2] || '';
    if (!salt || !expected) return false;
    const actual = computeSaltedDigestV2(inputPassword, salt);
    return constantTimeEqual(actual, expected);
  }
  if (storedPassword.startsWith(HASH_PREFIX_V1)) {
    const parts = storedPassword.split('$');
    const salt = parts[1] || '';
    const expected = parts[2] || '';
    if (!salt || !expected) return false;
    const actual = computeSaltedDigestV1(inputPassword, salt);
    return constantTimeEqual(actual, expected);
  }
  return false;
}

export function checkRateLimit(identifier: string): { blocked: boolean; remainingSec: number } {
  const key = identifier.trim().toLowerCase();
  const map = safeStorage.get<Record<string, LoginAttemptRecord>>(LOGIN_RATE_LIMIT_KEY, {});
  const rec = map[key];
  if (!rec) return { blocked: false, remainingSec: 0 };
  const now = Date.now();
  if (rec.lockedUntil > now) {
    return { blocked: true, remainingSec: Math.ceil((rec.lockedUntil - now) / 1000) };
  }
  return { blocked: false, remainingSec: 0 };
}

export function recordFailedAttempt(identifier: string): void {
  const key = identifier.trim().toLowerCase();
  const map = safeStorage.get<Record<string, LoginAttemptRecord>>(LOGIN_RATE_LIMIT_KEY, {});
  const now = Date.now();
  const prev = map[key];
  const wasExpiredLockout = Boolean(prev && prev.lockedUntil > 0 && prev.lockedUntil <= now);
  const nextCount = prev && !wasExpiredLockout ? prev.count + 1 : 1;
  map[key] = {
    count: nextCount,
    lockedUntil: nextCount >= MAX_FAILED_ATTEMPTS ? now + LOCKOUT_DURATION_MS : 0,
  };
  safeStorage.set(LOGIN_RATE_LIMIT_KEY, map);
}

export function clearFailedAttempts(identifier: string): void {
  const key = identifier.trim().toLowerCase();
  const map = safeStorage.get<Record<string, LoginAttemptRecord>>(LOGIN_RATE_LIMIT_KEY, {});
  if (map[key]) {
    delete map[key];
    safeStorage.set(LOGIN_RATE_LIMIT_KEY, map);
  }
}

export function sanitizeSafeId(rawId: unknown): string {
  if (typeof rawId !== 'string' || !rawId.trim()) {
    return `user_${Date.now()}_${generateSecureRandomHex(6)}`;
  }
  const cleaned = rawId.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned || `user_${Date.now()}_${generateSecureRandomHex(6)}`;
}

export function sanitizeUntrustedObject<T>(input: T): T {
  if (input === null || typeof input !== 'object') return input;
  if (Array.isArray(input)) {
    return input.map((item) => sanitizeUntrustedObject(item)) as unknown as T;
  }
  const cleanObj: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    cleanObj[k] = sanitizeUntrustedObject(v);
  }
  return cleanObj as T;
}

export function sanitizeUserProfile(user: UserProfile): UserProfile {
  return {
    ...user,
    password: '', // Never expose password or hash in runtime memory or exports
  };
}

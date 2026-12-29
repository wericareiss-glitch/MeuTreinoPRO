/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

const LEGACY_PREFIX_V1 = '__mtp_sec_v1__:';
const LEGACY_PREFIX_V2 = '__mtp_sec_v2__:';
const LEGACY_CIPHER_KEY = 'MTP_PRO_2026_PRIVATE_VAULT_KEY_#9812';
export const LEGACY_SALT_KEY = '__mtp_device_vault_salt_v2__';

const sharedEncoder = new TextEncoder();
const sharedDecoder = new TextDecoder();
const LEGACY_KEY_BYTES = sharedEncoder.encode(LEGACY_CIPHER_KEY);

function getLegacyDeviceKeyBytes(): Uint8Array {
  try {
    if (typeof localStorage !== 'undefined') {
      const saltHex = localStorage.getItem(LEGACY_SALT_KEY);
      if (saltHex && saltHex.length >= 32) {
        return sharedEncoder.encode(`${LEGACY_CIPHER_KEY}::${saltHex}`);
      }
    }
  } catch {}
  return LEGACY_KEY_BYTES;
}

/**
 * Parses JSON while stripping dangerous prototype-pollution keys (__proto__, constructor, prototype)
 */
export function safeJsonParse<T>(rawJson: string): T {
  return JSON.parse(rawJson, (key, value) => {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return undefined;
    }
    return value;
  }) as T;
}

/**
 * Decodes legacy XOR-obfuscated records from older versions if present.
 * Standard records are saved as clean JSON without client-side fake encryption.
 */
export function decodeLegacyIfEncrypted(stored: string): string {
  if (stored.startsWith(LEGACY_PREFIX_V2)) {
    try {
      const payload = stored.slice(LEGACY_PREFIX_V2.length);
      const sepIdx = payload.indexOf(':');
      if (sepIdx !== 16) return stored;
      const nonceHex = payload.slice(0, 16);
      const b64 = payload.slice(17);
      const nonceBytes = new Uint8Array(8);
      for (let j = 0; j < 8; j++) {
        nonceBytes[j] = parseInt(nonceHex.slice(j * 2, j * 2 + 2), 16) || 0;
      }
      const binary = atob(b64);
      const keyBytes = getLegacyDeviceKeyBytes();
      const keyLen = keyBytes.length;
      const len = binary.length;
      const out = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        const nonceByte = nonceBytes[i & 7] ^ ((i * 53) & 0xff);
        out[i] = binary.charCodeAt(i) ^ keyBytes[i % keyLen] ^ nonceByte;
      }
      return sharedDecoder.decode(out);
    } catch {
      return stored;
    }
  }

  if (stored.startsWith(LEGACY_PREFIX_V1)) {
    try {
      const b64 = stored.slice(LEGACY_PREFIX_V1.length);
      const binary = atob(b64);
      const keyLen = LEGACY_KEY_BYTES.length;
      const len = binary.length;
      const out = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        out[i] = binary.charCodeAt(i) ^ LEGACY_KEY_BYTES[i % keyLen] ^ ((i * 31) & 0xff);
      }
      return sharedDecoder.decode(out);
    } catch {
      return stored;
    }
  }

  return stored;
}

export function isLegacyEncrypted(raw: string): boolean {
  return raw.startsWith(LEGACY_PREFIX_V2) || raw.startsWith(LEGACY_PREFIX_V1);
}

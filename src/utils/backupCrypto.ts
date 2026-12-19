/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const MAX_BACKUP_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const BACKUP_KDF_ITERATIONS = 150000;

export interface EncryptedBackupEnvelope {
  app: 'MeuTreinoPro';
  encrypted: true;
  version: '4.4-enc';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function deriveAesKey(
  password: string,
  salt: Uint8Array,
  iterations: number,
  usage: 'encrypt' | 'decrypt'
): Promise<CryptoKey> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Web Crypto API unavailable');
  }
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    [usage]
  );
}

export function isEncryptedBackupEnvelope(parsed: unknown): parsed is EncryptedBackupEnvelope {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
  const obj = parsed as Record<string, unknown>;
  return (
    obj.app === 'MeuTreinoPro' &&
    obj.encrypted === true &&
    obj.kdf === 'PBKDF2-SHA256' &&
    typeof obj.salt === 'string' &&
    typeof obj.iv === 'string' &&
    typeof obj.ciphertext === 'string'
  );
}

export async function encryptBackupJson(plainJson: string, password: string): Promise<string> {
  const trimmed = password.trim();
  if (trimmed.length < 4) {
    throw new Error('A senha do backup deve ter pelo menos 4 caracteres.');
  }
  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);

  const key = await deriveAesKey(trimmed, salt, BACKUP_KDF_ITERATIONS, 'encrypt');
  const encoded = new TextEncoder().encode(plainJson);
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    encoded
  );

  const envelope: EncryptedBackupEnvelope = {
    app: 'MeuTreinoPro',
    encrypted: true,
    version: '4.4-enc',
    kdf: 'PBKDF2-SHA256',
    iterations: BACKUP_KDF_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
  };

  return JSON.stringify(envelope, null, 2);
}

export async function decryptBackupEnvelope(
  envelope: EncryptedBackupEnvelope,
  password: string
): Promise<string> {
  const trimmed = password.trim();
  if (!trimmed) {
    throw new Error('Informe a senha do backup.');
  }
  const iterations =
    typeof envelope.iterations === 'number' &&
    Number.isFinite(envelope.iterations) &&
    envelope.iterations >= 100000 &&
    envelope.iterations <= 500000
      ? Math.round(envelope.iterations)
      : BACKUP_KDF_ITERATIONS;

  let salt: Uint8Array;
  let iv: Uint8Array;
  let ciphertext: Uint8Array;
  try {
    salt = base64ToBytes(envelope.salt);
    iv = base64ToBytes(envelope.iv);
    ciphertext = base64ToBytes(envelope.ciphertext);
  } catch {
    throw new Error('Arquivo de backup criptografado inválido.');
  }

  if (salt.length < 8 || iv.length !== 12 || ciphertext.length < 16) {
    throw new Error('Arquivo de backup criptografado inválido.');
  }

  const key = await deriveAesKey(trimmed, salt, iterations, 'decrypt');
  try {
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    throw new Error('Senha incorreta ou arquivo de backup corrompido.');
  }
}

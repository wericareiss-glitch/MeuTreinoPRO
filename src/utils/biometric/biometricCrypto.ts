/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Converte um ArrayBuffer ou Uint8Array para string Base64URL
 */
export function bufferToBase64Url(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Converte uma string Base64URL de volta para Uint8Array
 */
export function base64UrlToUint8Array(base64Url: string): Uint8Array {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function constantTimeEquals(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function derivePinHash(pin: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return new Uint8Array(bits);
}

/**
 * Converte assinatura ECDSA DER (ASN.1) retornada pelo WebAuthn para formato raw IEEE P1363 (64 bytes r||s) exigido pelo Web Crypto.
 * Valida estritamente tags, comprimentos multi-byte e limites do buffer.
 */
export function derSignatureToRawEcdsa(der: Uint8Array, coordinateSize = 32): Uint8Array | null {
  if (!der || der.length < 8 || der[0] !== 0x30) return null;

  const readDerLength = (buf: Uint8Array, pos: number): { length: number; nextOffset: number } | null => {
    if (pos >= buf.length) return null;
    const first = buf[pos];
    if ((first & 0x80) === 0) {
      return { length: first, nextOffset: pos + 1 };
    }
    const numBytes = first & 0x7f;
    if (numBytes === 0 || numBytes > 4 || pos + 1 + numBytes > buf.length) return null;
    let length = 0;
    for (let i = 0; i < numBytes; i++) {
      length = (length << 8) | buf[pos + 1 + i];
    }
    return { length, nextOffset: pos + 1 + numBytes };
  };

  const seqLen = readDerLength(der, 1);
  if (!seqLen) return null;
  const seqEnd = seqLen.nextOffset + seqLen.length;
  if (seqEnd > der.length) return null;

  let offset = seqLen.nextOffset;
  if (offset >= seqEnd || der[offset] !== 0x02) return null;
  const rLenInfo = readDerLength(der, offset + 1);
  if (!rLenInfo || rLenInfo.length === 0) return null;
  const rStart = rLenInfo.nextOffset;
  const rEnd = rStart + rLenInfo.length;
  if (rEnd > seqEnd) return null;
  const rBytes = der.slice(rStart, rEnd);

  offset = rEnd;
  if (offset >= seqEnd || der[offset] !== 0x02) return null;
  const sLenInfo = readDerLength(der, offset + 1);
  if (!sLenInfo || sLenInfo.length === 0) return null;
  const sStart = sLenInfo.nextOffset;
  const sEnd = sStart + sLenInfo.length;
  if (sEnd > seqEnd || sEnd !== seqEnd) return null;
  const sBytes = der.slice(sStart, sEnd);

  const trimPad = (bytes: Uint8Array): Uint8Array | null => {
    if (bytes.length === 0) return null;
    let start = 0;
    while (start < bytes.length - 1 && bytes[start] === 0x00) start++;
    const trimmed = bytes.slice(start);
    if (trimmed.length > coordinateSize) return null;
    const out = new Uint8Array(coordinateSize);
    out.set(trimmed, coordinateSize - trimmed.length);
    return out;
  };

  const r = trimPad(rBytes);
  const s = trimPad(sBytes);
  if (!r || !s) return null;
  const raw = new Uint8Array(coordinateSize * 2);
  raw.set(r, 0);
  raw.set(s, coordinateSize);
  return raw;
}

export async function verifyWebAuthnAssertionSignature(params: {
  publicKeySpkiB64: string;
  algorithm: number;
  authenticatorData: Uint8Array;
  clientDataJSON: ArrayBuffer;
  signature: Uint8Array;
}): Promise<boolean> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return false;
  try {
    const clientDataHash = new Uint8Array(
      await crypto.subtle.digest('SHA-256', params.clientDataJSON)
    );
    const signedData = new Uint8Array(params.authenticatorData.byteLength + clientDataHash.byteLength);
    signedData.set(params.authenticatorData, 0);
    signedData.set(clientDataHash, params.authenticatorData.byteLength);

    const spkiBytes = base64UrlToUint8Array(params.publicKeySpkiB64);

    if (params.algorithm === -7) {
      // ES256 (ECDSA P-256 + SHA-256)
      const key = await crypto.subtle.importKey(
        'spki',
        spkiBytes as BufferSource,
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify']
      );
      const rawSig = derSignatureToRawEcdsa(params.signature, 32);
      if (!rawSig) return false;
      return await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        key,
        rawSig as BufferSource,
        signedData as BufferSource
      );
    }

    if (params.algorithm === -257) {
      // RS256 (RSASSA-PKCS1-v1_5 + SHA-256)
      const key = await crypto.subtle.importKey(
        'spki',
        spkiBytes as BufferSource,
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify']
      );
      return await crypto.subtle.verify(
        { name: 'RSASSA-PKCS1-v1_5' },
        key,
        params.signature as BufferSource,
        signedData as BufferSource
      );
    }

    return false;
  } catch {
    return false;
  }
}

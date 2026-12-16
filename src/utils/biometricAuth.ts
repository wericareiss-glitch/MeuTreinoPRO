/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { UserProfile } from '../types/workout';
import { safeStorage } from './storage';
import { authStorage } from './auth';

const BIOMETRIC_CREDENTIALS_KEY = 'mtp_webauthn_credentials_v1';
const BIOMETRIC_APP_LOCK_KEY = 'mtp_webauthn_app_lock_v1';
const BIOMETRIC_SESSION_UNLOCKED_KEY = 'mtp_webauthn_session_unlocked';
const APP_LOCK_TIMEOUT_KEY = 'mtp_app_lock_timeout_v1';
const LOCAL_PIN_STORE_KEY = 'mtp_local_pin_v1';
const BIOMETRIC_EVENT_NAME = 'meutreino:biometric-updated';

export type AutoLockTimeoutMinutes = 0 | 1 | 5 | 15;

interface StoredPinRecord {
  saltB64: string;
  hashB64: string;
  iterations: number;
  updatedAt: string;
}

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

function constantTimeEquals(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function derivePinHash(pin: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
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

/**
 * Converte assinatura ECDSA DER (ASN.1) retornada pelo WebAuthn para formato raw IEEE P1363 (64 bytes r||s) exigido pelo Web Crypto
 */
function derSignatureToRawEcdsa(der: Uint8Array, coordinateSize = 32): Uint8Array | null {
  if (der.length < 8 || der[0] !== 0x30) return null;
  let offset = 2;
  if ((der[1] & 0x80) !== 0) {
    const lenBytes = der[1] & 0x7f;
    offset = 2 + lenBytes;
  }
  if (offset >= der.length || der[offset] !== 0x02) return null;
  const rLen = der[offset + 1];
  const rStart = offset + 2;
  const rBytes = der.slice(rStart, rStart + rLen);
  offset = rStart + rLen;
  if (offset >= der.length || der[offset] !== 0x02) return null;
  const sLen = der[offset + 1];
  const sStart = offset + 2;
  const sBytes = der.slice(sStart, sStart + sLen);

  const trimPad = (bytes: Uint8Array): Uint8Array | null => {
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

async function verifyWebAuthnAssertionSignature(params: {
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

export interface BiometricAvailability {
  isWebAuthnSupported: boolean;
  isPlatformAuthenticatorAvailable: boolean;
  biometricLabel: string;
}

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

/**
 * Detecta um nome amigável para o sensor biométrico conforme o sistema operacional
 */
export function getDeviceBiometricLabel(): string {
  if (typeof navigator === 'undefined') return 'FaceID / Biometria';
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) {
    return 'Face ID / Touch ID';
  }
  if (/Macintosh|Mac OS X/i.test(ua)) {
    return 'Touch ID';
  }
  if (/Android/i.test(ua)) {
    return 'Impressão Digital / Reconhecimento Facial';
  }
  if (/Windows/i.test(ua)) {
    return 'Windows Hello (Biometria)';
  }
  return 'Face ID / Impressão Digital';
}

/**
 * Verifica suporte à Web Authentication API (WebAuthn) e autenticador de plataforma (FaceID/TouchID/Android Biometrics)
 */
export async function checkBiometricAvailability(): Promise<BiometricAvailability> {
  const biometricLabel = getDeviceBiometricLabel();
  if (
    typeof window === 'undefined' ||
    typeof window.PublicKeyCredential === 'undefined' ||
    !navigator.credentials ||
    typeof navigator.credentials.create !== 'function' ||
    typeof navigator.credentials.get !== 'function'
  ) {
    return {
      isWebAuthnSupported: false,
      isPlatformAuthenticatorAvailable: false,
      biometricLabel,
    };
  }

  let isPlatformAuthenticatorAvailable = false;
  try {
    if (
      typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable ===
      'function'
    ) {
      isPlatformAuthenticatorAvailable =
        await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    } else {
      isPlatformAuthenticatorAvailable = true;
    }
  } catch {
    isPlatformAuthenticatorAvailable = false;
  }

  return {
    isWebAuthnSupported: true,
    isPlatformAuthenticatorAvailable,
    biometricLabel,
  };
}

function notifyBiometricChange() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(BIOMETRIC_EVENT_NAME));
  }
}

export function onBiometricChange(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(BIOMETRIC_EVENT_NAME, callback);
  return () => window.removeEventListener(BIOMETRIC_EVENT_NAME, callback);
}

/**
 * Retorna todas as credenciais biométricas salvas neste dispositivo
 */
export function getStoredBiometricCredentials(): StoredBiometricCredential[] {
  return safeStorage.get<StoredBiometricCredential[]>(BIOMETRIC_CREDENTIALS_KEY, []);
}

/**
 * Retorna as credenciais biométricas vinculadas a um usuário específico
 */
export function getUserBiometricCredentials(userId: string): StoredBiometricCredential[] {
  if (!userId) return [];
  return getStoredBiometricCredentials().filter((c) => c.userId === userId);
}

/**
 * Retorna se o usuário possui biometria configurada neste aparelho
 */
export function hasUserBiometricEnabled(userId?: string | null): boolean {
  if (!userId) {
    return getStoredBiometricCredentials().length > 0;
  }
  return getUserBiometricCredentials(userId).length > 0;
}

/**
 * Retorna se a exigência de desbloqueio (biometria ou PIN) ao abrir o app está ativa para o usuário
 */
export function isBiometricAppLockEnabled(userId: string): boolean {
  if (!userId || (!hasUserBiometricEnabled(userId) && !hasUserPinConfigured(userId))) return false;
  const map = safeStorage.get<Record<string, boolean>>(BIOMETRIC_APP_LOCK_KEY, {});
  return Boolean(map[userId]);
}

/**
 * Ativa ou desativa o bloqueio automático ao abrir o aplicativo
 */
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

/**
 * Retorna o tempo de inatividade em segundo plano (em minutos) antes de rebloquear o app
 */
export function getAppLockTimeoutMinutes(userId: string): AutoLockTimeoutMinutes {
  if (!userId) return 5;
  const map = safeStorage.get<Record<string, number>>(APP_LOCK_TIMEOUT_KEY, {});
  const val = map[userId];
  if (val === 0 || val === 1 || val === 5 || val === 15) return val;
  return 5;
}

/**
 * Define o tempo de inatividade em segundo plano (0 = imediato, 1, 5 ou 15 minutos)
 */
export function setAppLockTimeoutMinutes(userId: string, minutes: AutoLockTimeoutMinutes): void {
  if (!userId) return;
  const map = safeStorage.get<Record<string, number>>(APP_LOCK_TIMEOUT_KEY, {});
  map[userId] = minutes;
  safeStorage.set(APP_LOCK_TIMEOUT_KEY, map);
  notifyBiometricChange();
}

/**
 * Verifica se o usuário possui PIN numérico local configurado neste dispositivo
 */
export function hasUserPinConfigured(userId: string): boolean {
  if (!userId) return false;
  const store = safeStorage.get<Record<string, StoredPinRecord>>(LOCAL_PIN_STORE_KEY, {});
  const rec = store[userId];
  return Boolean(rec && rec.saltB64 && rec.hashB64);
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
    const candidateHash = await derivePinHash(pin, salt, rec.iterations || PIN_PBKDF2_ITERATIONS);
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

/**
 * Controla se a sessão atual já foi desbloqueada por biometria nesta abertura do app (Fail-Closed)
 */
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

/**
 * Remove credenciais biométricas de um usuário
 */
export function removeUserBiometricCredentials(userId: string): void {
  const remaining = getStoredBiometricCredentials().filter((c) => c.userId !== userId);
  safeStorage.set(BIOMETRIC_CREDENTIALS_KEY, remaining);
  if (!hasUserPinConfigured(userId)) {
    const map = safeStorage.get<Record<string, boolean>>(BIOMETRIC_APP_LOCK_KEY, {});
    delete map[userId];
    safeStorage.set(BIOMETRIC_APP_LOCK_KEY, map);
    markBiometricSessionUnlocked(userId, false);
  }
  notifyBiometricChange();
}

/**
 * Registra uma nova credencial WebAuthn (FaceID / TouchID / Impressão Digital) para o usuário
 */
export async function registerBiometricCredential(
  user: UserProfile
): Promise<{ success: boolean; credential?: StoredBiometricCredential; error?: string }> {
  if (
    typeof window === 'undefined' ||
    typeof window.PublicKeyCredential === 'undefined' ||
    !navigator.credentials?.create
  ) {
    return {
      success: false,
      error: 'Este navegador ou dispositivo não suporta autenticação biométrica (WebAuthn).',
    };
  }

  try {
    const challenge = new Uint8Array(32);
    window.crypto.getRandomValues(challenge);

    const userIdBytes = new TextEncoder().encode(user.id);
    const rpId = window.location.hostname || 'localhost';

    const existingForUser = getUserBiometricCredentials(user.id);
    const excludeCredentials: PublicKeyCredentialDescriptor[] = existingForUser.map((cred) => ({
      id: base64UrlToUint8Array(cred.credentialId) as BufferSource,
      type: 'public-key',
      transports: ['internal'],
    }));

    const publicKeyOptions: PublicKeyCredentialCreationOptions = {
      challenge: challenge as BufferSource,
      rp: {
        name: 'MeuTreino Pro',
        id: rpId,
      },
      user: {
        id: userIdBytes as BufferSource,
        name: user.username || user.name || user.id,
        displayName: user.name || user.username || 'Atleta',
      },
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' },   // ES256 (padrão iOS FaceID / Android Biometrics)
        { alg: -257, type: 'public-key' }, // RS256 (Windows Hello / compatibilidade ampla)
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred',
        requireResidentKey: false,
      },
      timeout: 60000,
      attestation: 'none',
      excludeCredentials,
    };

    const createdCredential = (await navigator.credentials.create({
      publicKey: publicKeyOptions,
    })) as PublicKeyCredential | null;

    if (!createdCredential || !createdCredential.rawId || !createdCredential.response) {
      return {
        success: false,
        error: 'Não foi possível concluir o registro da biometria.',
      };
    }

    // Valida clientDataJSON (type, challenge e origin) para garantir integridade da cerimônia WebAuthn
    const expectedChallengeB64 = bufferToBase64Url(challenge);
    try {
      const clientDataJsonStr = new TextDecoder().decode(
        createdCredential.response.clientDataJSON
      );
      const clientData = JSON.parse(clientDataJsonStr);
      if (
        clientData.type !== 'webauthn.create' ||
        clientData.challenge !== expectedChallengeB64 ||
        clientData.origin !== window.location.origin
      ) {
        return {
          success: false,
          error: 'Falha na validação criptográfica de origem/desafio da biometria.',
        };
      }
    } catch {
      return {
        success: false,
        error: 'Resposta de registro biométrico inválida.',
      };
    }

    const attestationResponse = createdCredential.response as AuthenticatorAttestationResponse;
    let publicKeySpki: string | undefined;
    let publicKeyAlgorithm: number | undefined;
    try {
      if (typeof attestationResponse.getPublicKey === 'function') {
        const spkiBuf = attestationResponse.getPublicKey();
        if (spkiBuf) {
          publicKeySpki = bufferToBase64Url(spkiBuf);
          publicKeyAlgorithm =
            typeof attestationResponse.getPublicKeyAlgorithm === 'function'
              ? attestationResponse.getPublicKeyAlgorithm()
              : -7;
        }
      }
    } catch {
      // Ignore if browser does not expose getPublicKey()
    }

    if (!publicKeySpki) {
      return {
        success: false,
        error:
          'Este navegador não disponibilizou a chave pública criptográfica do sensor biométrico. Atualize o navegador ou utilize senha para maior segurança.',
      };
    }

    const credentialId = bufferToBase64Url(createdCredential.rawId);
    const nowIso = new Date().toISOString();
    const record: StoredBiometricCredential = {
      credentialId,
      userId: user.id,
      username: user.username,
      userDisplayName: user.name,
      deviceLabel: getDeviceBiometricLabel(),
      createdAt: nowIso,
      lastUsedAt: nowIso,
      publicKeySpki,
      publicKeyAlgorithm,
    };

    const all = getStoredBiometricCredentials().filter(
      (c) => c.credentialId !== credentialId && c.userId !== user.id
    );
    all.push(record);
    safeStorage.set(BIOMETRIC_CREDENTIALS_KEY, all);

    // Ativa automaticamente o desbloqueio rápido por biometria
    setBiometricAppLockEnabled(user.id, true);
    markBiometricSessionUnlocked(user.id, true);
    notifyBiometricChange();

    return {
      success: true,
      credential: record,
    };
  } catch (err: any) {
    const errName = err?.name || '';
    const errMsg = err?.message || '';

    if (errName === 'InvalidStateError') {
      return {
        success: false,
        error: 'A biometria deste aparelho já está vinculada ao seu perfil.',
      };
    }
    if (
      errName === 'SecurityError' ||
      errMsg.toLowerCase().includes('feature policy') ||
      errMsg.toLowerCase().includes('permissions policy') ||
      errMsg.toLowerCase().includes('publickey-credentials')
    ) {
      return {
        success: false,
        error:
          'Para ativar o Face ID / Impressão Digital, abra o aplicativo diretamente no navegador do celular ou tela inicial (fora de janelas embutidas).',
      };
    }
    if (errName === 'NotAllowedError' || errName === 'AbortError') {
      return {
        success: false,
        error: 'Leitura biométrica cancelada ou não autorizada no aparelho.',
      };
    }

    return {
      success: false,
      error: 'Não foi possível registrar a biometria neste dispositivo. Verifique se o Face ID ou Impressão Digital está ativo no aparelho.',
    };
  }
}

/**
 * Realiza a autenticação biométrica (WebAuthn Assertion) para login sem senha ou desbloqueio do app
 */
export async function authenticateWithBiometrics(options?: {
  userId?: string;
  username?: string;
}): Promise<{
  success: boolean;
  user?: UserProfile;
  error?: string;
}> {
  if (
    typeof window === 'undefined' ||
    typeof window.PublicKeyCredential === 'undefined' ||
    !navigator.credentials?.get
  ) {
    return {
      success: false,
      error: 'Autenticação biométrica não disponível neste navegador.',
    };
  }

  const allCredentials = getStoredBiometricCredentials();
  let candidateCredentials = allCredentials;

  if (options?.userId) {
    candidateCredentials = allCredentials.filter((c) => c.userId === options.userId);
  } else if (options?.username) {
    const cleanUsername = options.username.trim().toLowerCase();
    candidateCredentials = allCredentials.filter(
      (c) => c.username.toLowerCase() === cleanUsername
    );
  }

  if (candidateCredentials.length === 0) {
    return {
      success: false,
      error: 'Nenhuma biometria cadastrada neste aparelho. Entre com sua senha e ative o Face ID / Impressão Digital no seu Perfil.',
    };
  }

  try {
    const challenge = new Uint8Array(32);
    window.crypto.getRandomValues(challenge);
    const rpId = window.location.hostname || 'localhost';

    const allowCredentials: PublicKeyCredentialDescriptor[] = candidateCredentials.map(
      (cred) => ({
        id: base64UrlToUint8Array(cred.credentialId) as BufferSource,
        type: 'public-key',
        transports: ['internal'],
      })
    );

    const publicKeyRequestOptions: PublicKeyCredentialRequestOptions = {
      challenge: challenge as BufferSource,
      rpId,
      allowCredentials,
      userVerification: 'required',
      timeout: 60000,
    };

    const assertion = (await navigator.credentials.get({
      publicKey: publicKeyRequestOptions,
    })) as PublicKeyCredential | null;

    if (!assertion || !assertion.rawId || !assertion.response) {
      return {
        success: false,
        error: 'Verificação biométrica não concluída.',
      };
    }

    const assertionResponse = assertion.response as AuthenticatorAssertionResponse;

    // 1. Verifica clientDataJSON (type === 'webauthn.get', challenge exato e origin exata)
    const expectedChallengeB64 = bufferToBase64Url(challenge);
    try {
      const clientDataStr = new TextDecoder().decode(assertionResponse.clientDataJSON);
      const clientData = JSON.parse(clientDataStr);
      if (
        clientData.type !== 'webauthn.get' ||
        clientData.challenge !== expectedChallengeB64 ||
        clientData.origin !== window.location.origin
      ) {
        return {
          success: false,
          error: 'Desafio ou origem WebAuthn inválidos. Autenticação bloqueada.',
        };
      }
    } catch {
      return {
        success: false,
        error: 'Dados de resposta WebAuthn corrompidos.',
      };
    }

    // 2. Exige authenticatorData válido (fail-closed), verifica rpIdHash e flags UP (0x01) + UV (0x04)
    if (!assertionResponse.authenticatorData || !assertionResponse.signature) {
      return {
        success: false,
        error: 'Resposta criptográfica WebAuthn incompleta. Autenticação bloqueada.',
      };
    }

    const authData = new Uint8Array(assertionResponse.authenticatorData);
    if (authData.byteLength < 37) {
      return {
        success: false,
        error: 'AuthenticatorData WebAuthn inválido.',
      };
    }

    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const expectedRpIdHash = new Uint8Array(
        await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rpId))
      );
      let rpMatch = true;
      for (let i = 0; i < 32; i++) {
        if (authData[i] !== expectedRpIdHash[i]) {
          rpMatch = false;
          break;
        }
      }
      if (!rpMatch) {
        return {
          success: false,
          error: 'Domínio WebAuthn (rpIdHash) não corresponde a esta aplicação.',
        };
      }
    }

    const flags = authData[32];
    const isUserPresent = (flags & 0x01) !== 0;
    const isUserVerified = (flags & 0x04) !== 0;
    if (!isUserPresent || !isUserVerified) {
      return {
        success: false,
        error: 'Verificação biométrica presencial não confirmada pelo sensor do dispositivo.',
      };
    }

    // 3. Exige correspondência exata do credentialId retornado pelo autenticador
    const assertedCredentialId = bufferToBase64Url(assertion.rawId);
    const matchedRecord = candidateCredentials.find(
      (c) => c.credentialId === assertedCredentialId
    );

    if (!matchedRecord) {
      return {
        success: false,
        error: 'Credencial biométrica não reconhecida para este perfil.',
      };
    }

    // 4. Verifica assinatura criptográfica contra a chave pública armazenada no registro
    const sigBytes = new Uint8Array(assertionResponse.signature);
    if (sigBytes.byteLength === 0) {
      return {
        success: false,
        error: 'Assinatura WebAuthn ausente ou vazia.',
      };
    }
    if (!matchedRecord.publicKeySpki) {
      return {
        success: false,
        error:
          'Esta credencial biométrica foi cadastrada sem chave pública criptográfica. Entre com sua senha e cadastre a biometria novamente no Perfil.',
      };
    }

    const sigValid = await verifyWebAuthnAssertionSignature({
      publicKeySpkiB64: matchedRecord.publicKeySpki,
      algorithm: matchedRecord.publicKeyAlgorithm ?? -7,
      authenticatorData: authData,
      clientDataJSON: assertionResponse.clientDataJSON,
      signature: sigBytes,
    });
    if (!sigValid) {
      return {
        success: false,
        error: 'Assinatura biométrica inválida. Autenticação bloqueada.',
      };
    }

    // Atualiza timestamp de último uso da credencial
    const updatedAll = allCredentials.map((c) =>
      c.credentialId === matchedRecord.credentialId
        ? { ...c, lastUsedAt: new Date().toISOString() }
        : c
    );
    safeStorage.set(BIOMETRIC_CREDENTIALS_KEY, updatedAll);

    const loginRes = authStorage.loginWithBiometricUserId(matchedRecord.userId);
    if (loginRes.error || !loginRes.user) {
      return {
        success: false,
        error: loginRes.error || 'Perfil vinculado à biometria não foi encontrado.',
      };
    }

    markBiometricSessionUnlocked(loginRes.user.id, true);
    notifyBiometricChange();

    return {
      success: true,
      user: loginRes.user,
    };
  } catch (err: any) {
    const errName = err?.name || '';
    const errMsg = err?.message || '';

    if (
      errName === 'SecurityError' ||
      errMsg.toLowerCase().includes('feature policy') ||
      errMsg.toLowerCase().includes('permissions policy') ||
      errMsg.toLowerCase().includes('publickey-credentials')
    ) {
      return {
        success: false,
        error:
          'O navegador bloqueou o sensor biométrico dentro desta visualização embutida. Abra o app em tela cheia no celular ou use sua senha.',
      };
    }

    if (errName === 'NotAllowedError' || errName === 'AbortError') {
      return {
        success: false,
        error: 'Leitura biométrica cancelada ou não reconhecida. Tente novamente ou use sua senha.',
      };
    }

    return {
      success: false,
      error: 'Falha ao validar biometria. Tente novamente ou acesse com sua senha.',
    };
  }
}

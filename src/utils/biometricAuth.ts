/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { UserProfile } from '../types/workout';
import { safeStorage } from './storage';
import { authStorage } from './auth';
import {
  BIOMETRIC_CREDENTIALS_KEY,
  BIOMETRIC_APP_LOCK_KEY,
  AutoLockTimeoutMinutes,
  StoredBiometricCredential,
  notifyBiometricChange,
  onBiometricChange,
  getStoredBiometricCredentials,
  getUserBiometricCredentials,
  hasUserBiometricEnabled,
  hasUserPinConfigured,
  isBiometricAppLockEnabled,
  setBiometricAppLockEnabled,
  getAppLockTimeoutMinutes,
  setAppLockTimeoutMinutes,
  isBiometricSessionUnlocked,
  markBiometricSessionUnlocked,
} from './biometricSession';
import {
  bufferToBase64Url,
  base64UrlToUint8Array,
  derSignatureToRawEcdsa,
  verifyWebAuthnAssertionSignature,
} from './biometric/biometricCrypto';
import { setUserPin, removeUserPin, verifyUserPin } from './biometric/localPinAuth';

export {
  onBiometricChange,
  getStoredBiometricCredentials,
  getUserBiometricCredentials,
  hasUserBiometricEnabled,
  hasUserPinConfigured,
  isBiometricAppLockEnabled,
  setBiometricAppLockEnabled,
  getAppLockTimeoutMinutes,
  setAppLockTimeoutMinutes,
  isBiometricSessionUnlocked,
  markBiometricSessionUnlocked,
  bufferToBase64Url,
  base64UrlToUint8Array,
  derSignatureToRawEcdsa,
  setUserPin,
  removeUserPin,
  verifyUserPin,
};
export type { AutoLockTimeoutMinutes, StoredBiometricCredential };

export interface BiometricAvailability {
  isWebAuthnSupported: boolean;
  isPlatformAuthenticatorAvailable: boolean;
  biometricLabel: string;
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

// Local PIN helpers (setUserPin, removeUserPin, verifyUserPin) are re-exported from ./biometric/localPinAuth above.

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
  } catch (err: unknown) {
    const errName = err instanceof Error ? err.name : '';
    const errMsg = err instanceof Error ? err.message : '';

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
  } catch (err: unknown) {
    const errName = err instanceof Error ? err.name : '';
    const errMsg = err instanceof Error ? err.message : '';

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

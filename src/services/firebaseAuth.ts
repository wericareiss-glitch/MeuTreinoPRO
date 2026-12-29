/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  onAuthStateChanged,
  User as FirebaseUser,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { logger } from '../utils/logger';

interface ExtendedFirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  firestoreDatabaseId?: string;
  measurementId?: string;
}

const typedConfig = firebaseConfig as ExtendedFirebaseConfig;

// Inicialização leve do Firebase App + Auth (sem carregar o SDK do Firestore no boot inicial)
const resolvedFirebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || typedConfig.apiKey,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || typedConfig.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || typedConfig.projectId,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || typedConfig.storageBucket,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || typedConfig.messagingSenderId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || typedConfig.appId,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || typedConfig.measurementId || '',
};

export const resolvedDatabaseId =
  import.meta.env.VITE_FIREBASE_DATABASE_ID || typedConfig.firestoreDatabaseId;

export const app = getApps().length > 0 ? getApp() : initializeApp(resolvedFirebaseConfig);
export const auth = getAuth(app);

// Provider Google
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function loginWithGoogle(): Promise<{
  user?: FirebaseUser;
  error?: string;
  code?: string;
  unauthorizedDomain?: string;
  rawMessage?: string;
}> {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return { user: cred.user };
  } catch (err: unknown) {
    logger.error('Erro no login com Google:', err);
    const errObj = err as { code?: string; message?: string } | null;
    const code = typeof errObj?.code === 'string' ? errObj.code : '';
    const rawMessage = typeof errObj?.message === 'string' ? errObj.message : String(err);
    const isIframe = typeof window !== 'undefined' && window.self !== window.top;
    const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';

    if (code === 'auth/unauthorized-domain' || rawMessage.includes('auth/unauthorized-domain')) {
      return {
        error:
          'Login com Google temporariamente indisponível neste endereço. Você pode entrar como visitante ou com usuário e senha.',
        code: 'auth/unauthorized-domain',
        unauthorizedDomain: currentHost,
        rawMessage,
      };
    }
    if (code === 'auth/operation-not-allowed' || rawMessage.includes('operation-not-allowed')) {
      return {
        error:
          'Login com Google não está disponível no momento. Entre com usuário e senha ou como visitante.',
        code: 'auth/operation-not-allowed',
        rawMessage,
      };
    }
    if (code === 'auth/popup-closed-by-user') {
      return {
        error: isIframe
          ? 'A janela do Google foi fechada ou bloqueada. Abra o aplicativo em uma nova aba para conectar sua conta Google.'
          : 'O login foi cancelado antes da conclusão. Tente novamente.',
        code,
        unauthorizedDomain: currentHost,
        rawMessage,
      };
    }
    if (code === 'auth/cancelled-popup-request') {
      return {
        error: 'A solicitação de login com Google foi cancelada porque outra tentativa foi iniciada.',
        code,
        rawMessage,
      };
    }
    if (code === 'auth/popup-blocked') {
      return {
        error: isIframe
          ? 'A janela de login foi bloqueada. Clique em "Abrir em Nova Aba" para conectar sua conta Google.'
          : 'O navegador bloqueou a janela de login. Permita pop-ups para este site e tente novamente.',
        code,
        rawMessage,
      };
    }
    if (code === 'auth/network-request-failed') {
      return {
        error: 'Sem conexão com a internet. Verifique sua rede e tente novamente.',
        code,
        rawMessage,
      };
    }
    return {
      error:
        'Não foi possível entrar com o Google no momento. Tente novamente ou continue como visitante.',
      code,
      rawMessage,
    };
  }
}

export async function logoutFirebase(): Promise<void> {
  try {
    await signOut(auth);
  } catch (err) {
    logger.error('Erro ao sair do Firebase:', err);
  }
}

export function subscribeToFirebaseAuth(
  callback: (user: FirebaseUser | null) => void
): () => void {
  return onAuthStateChanged(auth, callback);
}

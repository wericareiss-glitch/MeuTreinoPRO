import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { I18nProvider, ensureLanguageLoaded, getCurrentLanguage, pickLang } from './utils/i18n.tsx';
import { safeStorage } from './utils/storage.ts';
import { logger } from './utils/logger.ts';
import './index.css';

// Registra Service Worker (/sw.js) com escopo raiz para suporte PWA offline nativo e instalação WebAPK no Android
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const initServiceWorker = () => {
    const isDevHost =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname.includes('ais-dev') ||
      window.location.port === '3000';

    if (isDevHost) {
      if ('caches' in window) {
        caches
          .keys()
          .then((names) =>
            names
              .filter((name) => name !== 'meutreino-habit-reminders')
              .forEach((name) => caches.delete(name))
          )
          .catch(() => {});
      }
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((r) => r.unregister());
      }).catch(() => {});
      return;
    }

    // Cache version cleanup is handled atomically inside public/sw.js during SW activation.

    const regPromise = navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        registration.update().catch(() => {});

        if (registration.waiting && navigator.serviceWorker.controller) {
          window.dispatchEvent(new CustomEvent('meutreino:sw-update-available', { detail: { registration } }));
        }

        registration.addEventListener('updatefound', () => {
          const installingWorker = registration.installing;
          if (!installingWorker) return;
          installingWorker.addEventListener('statechange', () => {
            if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
              window.dispatchEvent(new CustomEvent('meutreino:sw-update-available', { detail: { registration } }));
            }
          });
        });

        return registration;
      })
      .catch(() => null);

    (window as Window & { __meutreinoSwRegPromise?: Promise<ServiceWorkerRegistration | null> }).__meutreinoSwRegPromise = regPromise;
  };

  if (document.readyState === 'complete') {
    initServiceWorker();
  } else {
    window.addEventListener('load', initServiceWorker, { once: true });
  }
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    logger.error('App Uncaught Error:', error, errorInfo);
    const msg = error?.message || '';
    const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
    if (
      typeof window !== 'undefined' &&
      isOnline &&
      (msg.includes("reading 'useState'") ||
        msg.includes('Invalid hook call') ||
        msg.includes('Failed to fetch dynamically imported module'))
    ) {
      const reloadKey = 'meutreino_vite_chunk_reload';
      let lastReload = 0;
      try {
        lastReload = Number(sessionStorage.getItem(reloadKey) || '0');
      } catch {
        lastReload = 0;
      }
      if (Date.now() - lastReload > 10000) {
        try {
          sessionStorage.setItem(reloadKey, String(Date.now()));
        } catch {}
        if (typeof window.caches !== 'undefined') {
          window.caches
            .keys()
            .then((names) =>
              Promise.all(
                names
                  .filter((n) => n !== 'meutreino-habit-reminders')
                  .map((n) => window.caches.delete(n))
              )
            )
            .finally(() => window.location.reload());
          return;
        }
        window.location.reload();
      }
    }
  }

  handleReset = () => {
    safeStorage.remove('alex_active_user_id');
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      const lang = getCurrentLanguage();
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      const title = isOffline
        ? pickLang(
            lang,
            'Você está offline no momento',
            'You are currently offline',
            'Estás sin conexión en este momento'
          )
        : pickLang(
            lang,
            'Ops! Algo inesperado aconteceu',
            'Oops! Something unexpected happened',
            '¡Vaya! Ocurrió algo inesperado'
          );
      const description = isOffline
        ? pickLang(
            lang,
            'Esta seção ainda não está salva em cache local. Reconecte-se à internet e tente recarregar.',
            'This section is not cached locally yet. Reconnect to the internet and try reloading.',
            'Esta sección aún no está guardada en caché local. Vuelve a conectarte e intenta recargar.'
          )
        : pickLang(
            lang,
            'Ocorreu uma inconsistência temporária ao carregar a interface. Clique no botão abaixo para reiniciar o aplicativo com segurança.',
            'A temporary issue occurred while loading the interface. Click the button below to safely reload the app.',
            'Ocurrió un problema temporal al cargar la interfaz. Pulsa el botón de abajo para reiniciar la aplicación de forma segura.'
          );
      const reloadLabel = pickLang(lang, 'Recarregar Página', 'Reload Page', 'Recargar Página');
      const resetLabel = pickLang(
        lang,
        'Resetar Sessão & Abrir Início',
        'Reset Session & Open Home',
        'Restablecer Sesión y Abrir Inicio'
      );

      return (
        <div className="min-h-dvh bg-[#070b14] text-slate-100 flex items-center justify-center p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="max-w-md w-full bg-[#0f172a] border border-[#1e293b] rounded-3xl p-6 text-center shadow-2xl space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center mx-auto text-2xl font-black">
              ⚡
            </div>
            <h1 className="text-xl font-black text-white">{title}</h1>
            <p className="text-xs text-slate-400 leading-relaxed">{description}</p>
            <div className="pt-2 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="w-full min-h-[44px] py-3 px-4 rounded-xl font-bold text-xs bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-all cursor-pointer shadow-lg shadow-emerald-500/20 active:scale-[0.98] touch-manipulation"
              >
                {reloadLabel}
              </button>
              <button
                type="button"
                onClick={this.handleReset}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-xl font-semibold text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 transition-all cursor-pointer active:scale-[0.98] touch-manipulation"
              >
                {resetLabel}
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const mountApp = () => {
  createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <ErrorBoundary>
        <I18nProvider>
          <App />
        </I18nProvider>
      </ErrorBoundary>
    </React.StrictMode>
  );
};

// Carrega apenas o dicionário do idioma ativo antes do primeiro render (PT, EN ou ES sob demanda).
const initialLanguage = getCurrentLanguage();
void ensureLanguageLoaded(initialLanguage).finally(mountApp);

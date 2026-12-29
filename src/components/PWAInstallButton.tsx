import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Download, Smartphone, X, Check, Share2, ExternalLink, Info } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useModalBodyLock } from '../hooks/useModalBodyLock';
import { useI18n } from '../utils/i18n';

interface PWAInstallButtonProps {
  className?: string;
  variant?: 'compact' | 'full';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ 
  className = '', 
  variant = 'compact' 
}) => {
  const { t } = useI18n();
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [showBrowserGuide, setShowBrowserGuide] = useState(false);
  const [installSuccess, setInstallSuccess] = useState(false);
  const installTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const iosDialogRef = useRef<HTMLDivElement | null>(null);
  const browserDialogRef = useRef<HTMLDivElement | null>(null);

  useModalBodyLock(showIOSGuide || showBrowserGuide);
  useFocusTrap(iosDialogRef, showIOSGuide, { onClose: () => setShowIOSGuide(false) });
  useFocusTrap(browserDialogRef, showBrowserGuide, { onClose: () => setShowBrowserGuide(false) });

  useEffect(() => {
    return () => {
      if (installTimerRef.current) {
        clearTimeout(installTimerRef.current);
      }
    };
  }, []);

  // If already running as an installed standalone app, hide
  if (isInstalled) {
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) {
        setInstallSuccess(true);
        if (installTimerRef.current) clearTimeout(installTimerRef.current);
        installTimerRef.current = setTimeout(() => setInstallSuccess(false), 3000);
        return;
      }
    }
    if (isIOS) {
      setShowIOSGuide(true);
    } else {
      setShowBrowserGuide(true);
    }
  };

  return (
    <>
      {installSuccess ? (
        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-xs font-bold">
          <Check className="w-3.5 h-3.5" />
          <span>{t.nav.appInstalled}</span>
        </div>
      ) : variant === 'full' ? (
        <button
          type="button"
          onClick={handleInstallClick}
          className={`min-h-[44px] flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs sm:text-sm shadow-lg shadow-emerald-500/20 active:scale-95 transition-[background-color,transform] cursor-pointer touch-manipulation ${className}`}
        >
          <Smartphone className="w-4 h-4" />
          <span>{t.nav.installAppBtn}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleInstallClick}
          className={`min-h-[44px] sm:min-h-[36px] flex items-center gap-1.5 px-3 sm:px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 font-bold text-xs transition-[background-color,transform] cursor-pointer active:scale-95 touch-manipulation ${className}`}
          title={t.nav.installAppTitle}
        >
          <Download className="w-3.5 h-3.5 text-emerald-400" />
          <span className="hidden xs:inline">{t.nav.installAppShort}</span>
        </button>
      )}

      {/* iOS Safari Guided Installation Modal */}
      {showIOSGuide && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[1100] flex items-center justify-center pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] bg-black/85 sm:bg-black/80 sm:backdrop-blur-sm animate-fadeIn">
          <button
            type="button"
            tabIndex={-1}
            aria-label={t.common.close}
            onClick={() => setShowIOSGuide(false)}
            className="fixed inset-0 w-full h-full bg-transparent cursor-default"
          />
          <div
            ref={iosDialogRef}
            tabIndex={-1}
            className="bg-[#0f172a] border border-slate-700 rounded-3xl w-full max-w-sm max-h-[90dvh] overflow-y-auto overscroll-contain p-5 shadow-2xl relative z-10 outline-none"
            role="dialog"
            aria-modal="true"
            aria-label={t.nav.installIosTitle}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <div className="flex items-center gap-2 text-white font-bold text-sm">
                <Smartphone className="w-4 h-4 text-emerald-400" />
                <span>{t.nav.installIosTitle}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label={t.common.close}
                className="w-11 h-11 sm:w-9 sm:h-9 flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer active:scale-95 touch-manipulation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="divide-y divide-slate-800/75 text-xs text-slate-300 leading-relaxed">
              <div className="flex items-start gap-3 py-3 first:pt-0">
                <span className="font-mono font-bold text-emerald-400 tabular-nums shrink-0">
                  01.
                </span>
                <p>
                  {t.nav.installIosStep1} <Share2 className="w-3.5 h-3.5 inline text-emerald-400" />
                </p>
              </div>

              <div className="flex items-start gap-3 py-3">
                <span className="font-mono font-bold text-emerald-400 tabular-nums shrink-0">
                  02.
                </span>
                <p>{t.nav.installIosStep2}</p>
              </div>

              <div className="flex items-start gap-3 py-3 last:pb-0">
                <span className="font-mono font-bold text-emerald-400 tabular-nums shrink-0">
                  03.
                </span>
                <p>{t.nav.installIosStep3}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 w-full min-h-[44px] sm:min-h-[42px] py-2.5 rounded-xl font-bold text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer active:scale-95 touch-manipulation"
            >
              {t.common.understood}
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* Android / Browser / Desktop Guided Installation Modal */}
      {showBrowserGuide && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[1100] flex items-center justify-center pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] bg-black/85 sm:bg-black/80 sm:backdrop-blur-sm animate-fadeIn">
          <button
            type="button"
            tabIndex={-1}
            aria-label={t.common.close}
            onClick={() => setShowBrowserGuide(false)}
            className="fixed inset-0 w-full h-full bg-transparent cursor-default"
          />
          <div
            ref={browserDialogRef}
            tabIndex={-1}
            className="bg-[#0f172a] border border-slate-700 rounded-3xl w-full max-w-sm max-h-[90dvh] overflow-y-auto overscroll-contain p-5 shadow-2xl relative z-10 outline-none"
            role="dialog"
            aria-modal="true"
            aria-label={isAndroid ? t.nav.installAndroidTitle : t.nav.installDesktopTitle}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <div className="flex items-center gap-2 text-white font-bold text-sm">
                <Smartphone className="w-4 h-4 text-emerald-400" />
                <span>{isAndroid ? t.nav.installAndroidTitle : t.nav.installDesktopTitle}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowBrowserGuide(false)}
                aria-label={t.common.close}
                className="w-11 h-11 sm:w-9 sm:h-9 flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer active:scale-95 touch-manipulation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
              {isInIframe && (
                <div className="p-3 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-amber-200 space-y-2">
                  <p className="font-semibold flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>{t.nav.installIframeTip}</span>
                  </p>
                  <p className="text-[11px] text-amber-100/90">{t.nav.installIframeDesc}</p>
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '/'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[44px] sm:min-h-[38px] py-2 px-3 rounded-xl font-black text-xs bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center gap-1.5 shadow-md transition-[background-color,transform] active:scale-95 touch-manipulation"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{t.nav.openNewTab}</span>
                  </a>
                </div>
              )}

              <div className="divide-y divide-slate-800/75">
                <div className="flex items-start gap-3 py-3 first:pt-0">
                  <span className="font-mono font-bold text-emerald-400 tabular-nums shrink-0">
                    01.
                  </span>
                  <p>{t.nav.installAndroidStep}</p>
                </div>
                <div className="flex items-start gap-3 py-3 last:pb-0">
                  <span className="font-mono font-bold text-emerald-400 tabular-nums shrink-0">
                    02.
                  </span>
                  <p>
                    {t.nav.installDesktopStep} <Download className="w-3.5 h-3.5 inline text-emerald-400 mx-0.5" />
                  </p>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowBrowserGuide(false)}
              className="mt-4 w-full min-h-[44px] sm:min-h-[42px] py-2.5 rounded-xl font-bold text-xs bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors cursor-pointer active:scale-95 touch-manipulation"
            >
              {t.common.understood}
            </button>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};

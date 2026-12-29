/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { subscribeToAppResume } from './appLifecycle';

class SoundManager {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;
  private silentAudioEl: HTMLAudioElement | null = null;
  private isKeepAliveActive: boolean = false;
  private wantsKeepAlive: boolean = false;
  private keepAliveTokens: Set<string> = new Set();

  private iosHapticLabel: HTMLLabelElement | null = null;
  private lastIosHapticAt: number = 0;
  private iosKeepAliveEnabledCache: boolean | null = null;
  private lastGestureRecoveryAt: number = 0;

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx || this.ctx.state === 'closed') {
      const AudioClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioClass) {
        const nextCtx = new AudioClass();
        nextCtx.onstatechange = () => {
          const st = nextCtx.state as string;
          if (
            (st === 'suspended' || st === 'interrupted') &&
            typeof document !== 'undefined' &&
            document.visibilityState === 'visible'
          ) {
            nextCtx.resume().catch(() => {});
          }
        };
        this.ctx = nextCtx;
      }
    }
    const state = this.ctx ? (this.ctx.state as string) : '';
    if (this.ctx && (state === 'suspended' || state === 'interrupted')) {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * Retoma o AudioContext e o keep-alive silencioso caso tenham sido interrompidos
   * por ligações, Siri, áudios do WhatsApp ou bloqueio de tela no iOS/Android.
   */
  public recoverAudioAfterInterruption(): void {
    const ctxState = this.ctx ? (this.ctx.state as string) : '';
    const needsCtxResume = ctxState === 'suspended' || ctxState === 'interrupted';
    const needsKeepAlive =
      this.wantsKeepAlive &&
      (!this.isIOSDevice() || this.getIOSKeepAliveEnabled()) &&
      (!this.silentAudioEl || this.silentAudioEl.paused || !this.isKeepAliveActive);

    if (!needsCtxResume && !needsKeepAlive) {
      return;
    }

    if (needsCtxResume && this.ctx) {
      this.ctx.resume().catch(() => {});
    }

    if (needsKeepAlive) {
      const audio = this.silentAudioEl;
      if (!audio) {
        const firstToken = this.keepAliveTokens.values().next().value;
        if (firstToken) {
          this.startBackgroundKeepAlive(firstToken);
        }
      } else if (audio.paused || !this.isKeepAliveActive) {
        try {
          const playPromise = audio.play();
          if (playPromise !== undefined) {
            playPromise
              .then(() => {
                if (this.wantsKeepAlive) {
                  this.isKeepAliveActive = true;
                } else {
                  audio.pause();
                  this.isKeepAliveActive = false;
                }
              })
              .catch(() => {
                this.isKeepAliveActive = false;
              });
          } else {
            this.isKeepAliveActive = this.wantsKeepAlive;
          }
        } catch {
          this.isKeepAliveActive = false;
        }
      }
    }
  }

  /**
   * Garante retomada automática do AudioContext e keep-alive após retorno do segundo plano
   * ou interrupções de áudio (ex.: ligações, Siri, WhatsApp/Spotify e tela bloqueada).
   */
  public bindLifecycleUnlock(): () => void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};

    const unlockOnResume = () => {
      this.recoverAudioAfterInterruption();
    };

    // Deduplica pointerdown + touchend disparados no mesmo toque no mobile
    const unlockOnGesture = () => {
      const now = Date.now();
      if (now - this.lastGestureRecoveryAt < 250) return;
      this.lastGestureRecoveryAt = now;
      this.recoverAudioAfterInterruption();
    };

    const unsubscribeResume = subscribeToAppResume(unlockOnResume);
    window.addEventListener('pointerdown', unlockOnGesture, { passive: true, capture: true });
    window.addEventListener('touchend', unlockOnGesture, { passive: true, capture: true });

    return () => {
      unsubscribeResume();
      window.removeEventListener('pointerdown', unlockOnGesture, true);
      window.removeEventListener('touchend', unlockOnGesture, true);
    };
  }

  public setMuted(muted: boolean) {
    if (this.isMuted === muted) return;
    this.isMuted = muted;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('meutreino:mute-changed', { detail: { muted } }));
    }
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  private silentAudioUrl: string | null = null;

  /**
   * Gera um WAV PCM 16-bit mono de 0,5s preenchido exclusivamente com zeros (silêncio digital puro).
   * Evita cliques/estalos de DC offset produzidos por buffers de 1 amostra não-zero em loop.
   */
  private getSilentWavUrl(): string | null {
    if (this.silentAudioUrl) return this.silentAudioUrl;
    if (typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      return null;
    }

    const sampleRate = 8000;
    const numSamples = 4000; // 0.5 segundo
    const dataSize = numSamples * 2; // 16-bit mono
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);

    const writeStr = (offset: number, str: string) => {
      for (let i = 0; i < str.length; i++) {
        view.setUint8(offset + i, str.charCodeAt(i));
      }
    };

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true); // PCM chunk size
    view.setUint16(20, 1, true); // PCM format
    view.setUint16(22, 1, true); // Mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true); // ByteRate
    view.setUint16(32, 2, true); // BlockAlign
    view.setUint16(34, 16, true); // BitsPerSample
    writeStr(36, 'data');
    view.setUint32(40, dataSize, true);
    // Os 8000 bytes restantes já são inicializados com 0x00 (silêncio absoluto)

    const blob = new Blob([buffer], { type: 'audio/wav' });
    this.silentAudioUrl = URL.createObjectURL(blob);
    return this.silentAudioUrl;
  }

  private readonly IOS_KEEPALIVE_KEY = 'meutreino_ios_keepalive';

  public isIOSDevice(): boolean {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent.toLowerCase();
    return (
      /iphone|ipad|ipod/.test(ua) ||
      (ua.includes('macintosh') && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1)
    );
  }

  public getIOSKeepAliveEnabled(): boolean {
    if (this.iosKeepAliveEnabledCache !== null) return this.iosKeepAliveEnabledCache;
    if (typeof window === 'undefined') return false;
    try {
      const enabled = window.localStorage.getItem(this.IOS_KEEPALIVE_KEY) === 'true';
      this.iosKeepAliveEnabledCache = enabled;
      return enabled;
    } catch {
      return false;
    }
  }

  public setIOSKeepAliveEnabled(enabled: boolean): void {
    this.iosKeepAliveEnabledCache = enabled;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(this.IOS_KEEPALIVE_KEY, enabled ? 'true' : 'false');
      } catch {
        // Ignore storage errors in private mode
      }
    }
    if (!enabled && this.isIOSDevice()) {
      this.stopBackgroundKeepAlive();
    }
  }

  /**
   * Ativa reprodução de áudio silencioso em loop contínuo.
   * No Android Chrome impede que o SO suspenda timers em segundo plano.
   * No iOS/iPadOS, é opt-in (desativado por padrão) para não pausar nem reduzir volume do Spotify / Apple Music.
   */
  public startBackgroundKeepAlive(token: string = 'default') {
    if (typeof window === 'undefined') return;
    if (this.isIOSDevice() && !this.getIOSKeepAliveEnabled()) return;
    this.keepAliveTokens.add(token);
    this.wantsKeepAlive = this.keepAliveTokens.size > 0;
    if (this.isKeepAliveActive && this.silentAudioEl) return;

    try {
      if (!this.silentAudioEl) {
        const silentUrl = this.getSilentWavUrl();
        if (!silentUrl) return;
        const audio = new Audio(silentUrl);
        audio.loop = true;
        audio.volume = 0.01; // Silêncio digital puro, mas ativo para o SO
        this.silentAudioEl = audio;
      }

      const playPromise = this.silentAudioEl.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            if (!this.wantsKeepAlive) {
              try {
                this.silentAudioEl?.pause();
                if (this.silentAudioEl) this.silentAudioEl.currentTime = 0;
              } catch {}
              this.isKeepAliveActive = false;
              return;
            }
            this.isKeepAliveActive = true;
          })
          .catch(() => {
            this.isKeepAliveActive = false;
            // Autoplay policy pode barrar até a 1ª interação do usuário
          });
      } else {
        this.isKeepAliveActive = this.wantsKeepAlive;
      }
    } catch {
      this.isKeepAliveActive = false;
      // Ignora falhas se mídia desabilitada
    }
  }

  public stopBackgroundKeepAlive(token?: string) {
    if (token) {
      this.keepAliveTokens.delete(token);
    } else {
      this.keepAliveTokens.clear();
    }
    this.wantsKeepAlive = this.keepAliveTokens.size > 0;
    if (this.wantsKeepAlive) {
      return;
    }
    if (this.silentAudioEl) {
      try {
        this.silentAudioEl.pause();
        this.silentAudioEl.currentTime = 0;
      } catch {}
    }
    this.isKeepAliveActive = false;
  }

  public playTone(
    freq: number,
    duration: number = 0.12,
    type: OscillatorType = 'sine',
    offsetSeconds: number = 0
  ) {
    if (this.isMuted) return;
    if (
      !Number.isFinite(freq) ||
      freq <= 0 ||
      !Number.isFinite(duration) ||
      duration <= 0 ||
      !Number.isFinite(offsetSeconds) ||
      offsetSeconds < 0
    ) {
      return;
    }
    try {
      const ctx = this.getContext();
      if (!ctx) return;

      const startAt = ctx.currentTime + offsetSeconds;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, startAt);

      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.linearRampToValueAtTime(0.18, startAt + Math.min(0.012, duration * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.onended = () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // Ignore disconnect errors on already-closed contexts
        }
      };
      osc.start(startAt);
      osc.stop(startAt + duration + 0.01);
    } catch {
      // Audio playback fails silently in case of unsupported policy
    }
  }

  public playTimerFinish() {
    if (this.isMuted) return;
    // Tom de alerta agendado no relógio nativo da Web Audio API (sem engasgos de setTimeout no iOS/Android)
    this.playTone(880, 0.25, 'sine', 0);
    this.playTone(1174.66, 0.45, 'sine', 0.18); // D6
    this.playTone(1318.51, 0.5, 'sine', 0.4); // E6
  }

  public playCelebration() {
    if (this.isMuted) return;
    // Fanfarra vitoriosa (C5, E5, G5, C6) no relógio nativo de áudio
    this.playTone(523.25, 0.12, 'triangle', 0);
    this.playTone(659.25, 0.12, 'triangle', 0.11);
    this.playTone(783.99, 0.15, 'triangle', 0.22);
    this.playTone(1046.5, 0.45, 'triangle', 0.34);
  }

  public playPRCelebration() {
    this.vibrate([100, 50, 150, 50, 300]);
    if (this.isMuted) return;
    // Fanfarra triunfal especial para Novo Recorde Pessoal (PR)
    this.playTone(587.33, 0.12, 'square', 0); // D5
    this.playTone(739.99, 0.14, 'square', 0.12); // F#5
    this.playTone(880.0, 0.16, 'square', 0.24); // A5
    this.playTone(1174.66, 0.5, 'square', 0.38); // D6
  }

  public playWarningBeep() {
    this.playTone(480, 0.08);
  }

  public playCountdownBeep(secondsRemaining: number) {
    if (this.isMuted) return;
    if (secondsRemaining === 3) {
      this.playTone(440, 0.1, 'sine');
      this.vibrate(50);
    } else if (secondsRemaining === 2) {
      this.playTone(554.37, 0.1, 'sine');
      this.vibrate(60);
    } else if (secondsRemaining === 1) {
      this.playTone(659.25, 0.12, 'sine');
      this.vibrate(80);
    }
  }

  public vibrateSetComplete() {
    this.vibrate([70, 50, 120]);
  }

  /**
   * Aciona o Taptic Engine nativo no iOS 17.4+ Safari via controle nativo `<input type="checkbox" switch>`
   * oculto (fallback silencioso quando `navigator.vibrate` não existe no iPhone).
   */
  private triggerIOSTapticFeedback(): void {
    if (typeof document === 'undefined' || !document.body || !this.isIOSDevice()) return;
    const now = Date.now();
    if (now - this.lastIosHapticAt < 40) return;
    this.lastIosHapticAt = now;

    try {
      if (!this.iosHapticLabel || !document.body.contains(this.iosHapticLabel)) {
        const label = document.createElement('label');
        label.setAttribute('aria-hidden', 'true');
        label.style.position = 'fixed';
        label.style.width = '1px';
        label.style.height = '1px';
        label.style.opacity = '0';
        label.style.pointerEvents = 'none';
        label.style.overflow = 'hidden';
        label.style.left = '-9999px';
        label.style.top = '0';

        const input = document.createElement('input');
        input.type = 'checkbox';
        input.setAttribute('switch', '');
        input.tabIndex = -1;
        input.setAttribute('aria-hidden', 'true');

        label.appendChild(input);
        document.body.appendChild(label);
        this.iosHapticLabel = label;
      }

      this.iosHapticLabel.click();
    } catch {
      // Ignore DOM/Taptic fallback errors on unsupported iOS versions
    }
  }

  public vibrate(pattern: number | number[]) {
    if (typeof window !== 'undefined' && 'navigator' in window && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
        return;
      } catch {
        // Safe fallback if vibration permissions rejected
      }
    }
    this.triggerIOSTapticFeedback();
  }
}

export const soundManager = new SoundManager();

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

class SoundManager {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;
  private silentAudioEl: HTMLAudioElement | null = null;
  private isKeepAliveActive: boolean = false;
  private wantsKeepAlive: boolean = false;
  private keepAliveTokens: Set<string> = new Set();

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx || this.ctx.state === 'closed') {
      const AudioClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioClass) {
        this.ctx = new AudioClass();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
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
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(this.IOS_KEEPALIVE_KEY) === 'true';
    } catch {
      return false;
    }
  }

  public setIOSKeepAliveEnabled(enabled: boolean): void {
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

  public playTone(freq: number, duration: number = 0.12, type: OscillatorType = 'sine') {
    if (this.isMuted) return;
    if (!Number.isFinite(freq) || freq <= 0 || !Number.isFinite(duration) || duration <= 0) return;
    try {
      const ctx = this.getContext();
      if (!ctx) return;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);

      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);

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
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch {
      // Audio playback fails silently in case of unsupported policy
    }
  }

  public playTimerFinish() {
    if (this.isMuted) return;
    // Tom de alerta potente e nítido mesmo de dentro do bolso
    this.playTone(880, 0.25);
    setTimeout(() => {
      this.playTone(1174.66, 0.45); // D6
    }, 180);
    setTimeout(() => {
      this.playTone(1318.51, 0.5); // E6
    }, 400);
  }

  public playCelebration() {
    if (this.isMuted) return;
    // Fanfarra vitoriosa (C5, E5, G5, C6)
    this.playTone(523.25, 0.12, 'triangle');
    setTimeout(() => this.playTone(659.25, 0.12, 'triangle'), 110);
    setTimeout(() => this.playTone(783.99, 0.15, 'triangle'), 220);
    setTimeout(() => this.playTone(1046.50, 0.45, 'triangle'), 340);
  }

  public playPRCelebration() {
    this.vibrate([100, 50, 150, 50, 300]);
    if (this.isMuted) return;
    // Fanfarra triunfal especial para Novo Recorde Pessoal (PR)
    this.playTone(587.33, 0.12, 'square'); // D5
    setTimeout(() => this.playTone(739.99, 0.14, 'square'), 120); // F#5
    setTimeout(() => this.playTone(880.00, 0.16, 'square'), 240); // A5
    setTimeout(() => this.playTone(1174.66, 0.5, 'square'), 380); // D6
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

  public vibrate(pattern: number | number[]) {
    if (typeof window !== 'undefined' && 'navigator' in window && navigator.vibrate) {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Safe fallback if vibration permissions rejected
      }
    }
  }
}

export const soundManager = new SoundManager();

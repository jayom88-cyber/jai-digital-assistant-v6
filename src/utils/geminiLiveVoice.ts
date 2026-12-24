import { OperationMode } from '../types';
import { getAuthToken } from './firebase';

export type GeminiVoiceName = 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir';

export const GEMINI_VOICE_OPTIONS: { id: GeminiVoiceName; label: string; description: string }[] = [
  { id: 'Zephyr', label: 'Zephyr (Warm & Clear)', description: 'Balanced, bright conversational presence' },
  { id: 'Kore', label: 'Kore (Expressive & Crisp)', description: 'Articulate, poised studio clarity' },
  { id: 'Puck', label: 'Puck (Lively & Dynamic)', description: 'Energetic, quick-paced resonance' },
  { id: 'Charon', label: 'Charon (Deep & Grounded)', description: 'Calm, authoritative baritone timbre' },
  { id: 'Fenrir', label: 'Fenrir (Bold & Resonant)', description: 'Rich, commanding vocal presence' },
];

export interface GeminiLiveSpeakOptions {
  voiceName: GeminiVoiceName;
  lang: string;
  tone: OperationMode;
  volume?: number;
  onStart?: () => void;
  onAmplitude?: (level: number) => void;
  onTranscriptChunk?: (text: string) => void;
  onEnd?: () => void;
}

/**
 * Client-side manager for JAI's primary native Gemini Live audio stream.
 * Connects to the server-side WebSocket bridge (/live) so API keys stay strictly on server.ts.
 * Schedules 24kHz PCM chunks gaplessly via AudioContext -> GainNode -> AnalyserNode -> destination,
 * streams real RMS amplitude via requestAnimationFrame, and supports instant barge-in cancellation.
 */
class GeminiLiveVoicePlayer {
  private ws: WebSocket | null = null;
  private audioCtx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private timeDomainData: Uint8Array<ArrayBuffer> | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private endTimer: number | null = null;
  private startupTimer: number | null = null;
  private telemetryRafId: number | null = null;
  private activeAmplitudeCallback: ((level: number) => void) | null = null;
  private currentSessionId = 0;

  private stopAmplitudeTelemetry(): void {
    if (this.telemetryRafId !== null) {
      cancelAnimationFrame(this.telemetryRafId);
      this.telemetryRafId = null;
    }
    if (this.activeAmplitudeCallback) {
      this.activeAmplitudeCallback(0);
    }
  }

  private startAmplitudeTelemetry(): void {
    if (this.telemetryRafId !== null || !this.analyserNode || !this.timeDomainData) return;

    const tick = () => {
      if (!this.analyserNode || !this.timeDomainData || this.activeSources.size === 0) {
        this.telemetryRafId = null;
        if (this.activeAmplitudeCallback) {
          this.activeAmplitudeCallback(0);
        }
        return;
      }

      this.analyserNode.getByteTimeDomainData(this.timeDomainData);
      let sumSq = 0;
      for (let i = 0; i < this.timeDomainData.length; i++) {
        const centered = (this.timeDomainData[i] - 128) / 128;
        sumSq += centered * centered;
      }
      const rms = Math.sqrt(sumSq / this.timeDomainData.length);
      const level = Math.min(1, rms * 3.8);

      if (this.activeAmplitudeCallback) {
        this.activeAmplitudeCallback(level);
      }

      this.telemetryRafId = requestAnimationFrame(tick);
    };

    this.telemetryRafId = requestAnimationFrame(tick);
  }

  public stopCurrentAudioPlayback(): void {
    for (const source of this.activeSources) {
      try {
        source.onended = null;
        source.stop();
        source.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeSources.clear();
    this.nextStartTime = this.audioCtx ? this.audioCtx.currentTime : 0;
    this.stopAmplitudeTelemetry();
  }

  public stop(): void {
    this.currentSessionId += 1;

    if (this.endTimer !== null) {
      window.clearTimeout(this.endTimer);
      this.endTimer = null;
    }
    if (this.startupTimer !== null) {
      window.clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }

    this.stopCurrentAudioPlayback();
    this.activeAmplitudeCallback = null;

    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
          this.ws.close();
        }
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
  }

  public setVolume(volume: number): void {
    if (this.gainNode) {
      this.gainNode.gain.value = Math.max(0, Math.min(1, volume));
    }
  }

  private ensureAudioContext(volume: number): AudioContext {
    const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      try {
        this.audioCtx = new AudioCtxClass({ sampleRate: 24000 });
      } catch {
        this.audioCtx = new AudioCtxClass();
      }
      this.gainNode = this.audioCtx.createGain();
      this.analyserNode = this.audioCtx.createAnalyser();
      this.analyserNode.fftSize = 256;
      this.analyserNode.smoothingTimeConstant = 0.72;
      this.timeDomainData = new Uint8Array(new ArrayBuffer(this.analyserNode.fftSize));

      // Playback chain: AudioBufferSourceNode -> GainNode -> AnalyserNode -> Destination
      this.gainNode.connect(this.analyserNode);
      this.analyserNode.connect(this.audioCtx.destination);
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    if (this.gainNode) {
      this.gainNode.gain.value = Math.max(0, Math.min(1, volume));
    }
    return this.audioCtx;
  }

  private schedulePcmChunk(base64Audio: string, volume: number): void {
    const ctx = this.ensureAudioContext(volume);
    const binary = atob(base64Audio);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    const int16 = new Int16Array(bytes.buffer);
    if (int16.length === 0) return;

    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) {
      float32[i] = int16[i] / 32768.0;
    }

    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.gainNode || this.analyserNode || ctx.destination);

    const now = ctx.currentTime;
    const startTime = Math.max(now + 0.015, this.nextStartTime);
    this.nextStartTime = startTime + buffer.duration;

    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.stopAmplitudeTelemetry();
      }
    };
    source.start(startTime);
    this.startAmplitudeTelemetry();
  }

  /**
   * Streams text through Gemini's native Live API audio pipeline.
   * Resolves to `true` once Gemini Live audio begins streaming and finishes cleanly,
   * or resolves to `false` if Gemini Live is offline/unavailable so caller falls back to speechSynthesis.
   */
  public speak(text: string, options: GeminiLiveSpeakOptions): Promise<boolean> {
    this.stop();

    if (
      typeof window === 'undefined' ||
      window.location.hostname.includes('vercel.app') ||
      !navigator.onLine ||
      !text.trim()
    ) {
      return Promise.resolve(false);
    }

    const sessionId = this.currentSessionId;
    const volume = options.volume ?? 1.0;
    this.activeAmplitudeCallback = options.onAmplitude || null;

    // Warm up AudioContext synchronously while still close to user interaction
    try {
      this.ensureAudioContext(volume);
    } catch {
      return Promise.resolve(false);
    }

    return new Promise<boolean>((resolve) => {
      let receivedAudio = false;
      let settled = false;

      const finish = (usedGemini: boolean, triggerOnEnd = false) => {
        if (settled) return;
        settled = true;

        if (this.startupTimer !== null) {
          window.clearTimeout(this.startupTimer);
          this.startupTimer = null;
        }
        if (this.endTimer !== null) {
          window.clearTimeout(this.endTimer);
          this.endTimer = null;
        }

        if (this.ws && sessionId === this.currentSessionId) {
          try {
            if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
              this.ws.close();
            }
          } catch {
            // ignore
          }
          this.ws = null;
        }

        if (triggerOnEnd && sessionId === this.currentSessionId) {
          this.stopAmplitudeTelemetry();
          if (options.onEnd) options.onEnd();
        }
        resolve(usedGemini);
      };

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({
        purpose: 'narrator',
        voice: options.voiceName,
        lang: options.lang,
        tone: options.tone,
      });

      const openLiveSocket = (token: string | null, attempt = 0) => {
        if (sessionId !== this.currentSessionId || settled) {
          finish(false);
          return;
        }
        const attemptParams = new URLSearchParams(params);
        if (token && token.trim()) {
          attemptParams.set('token', token.trim());
        }
        const wsUrl = `${protocol}//${window.location.host}/live?${attemptParams.toString()}`;

        let ws: WebSocket;
        let sawReady = false;
        let retrying = false;
        try {
          ws = new WebSocket(wsUrl);
        } catch {
          finish(false);
          return;
        }

        this.ws = ws;

        const armStartupTimer = (ms: number) => {
          if (this.startupTimer !== null) {
            window.clearTimeout(this.startupTimer);
          }
          this.startupTimer = window.setTimeout(() => {
            if (!receivedAudio && sessionId === this.currentSessionId) {
              console.warn('[Gemini Live Voice] First-audio timeout; falling back to browser speechSynthesis.');
              finish(false);
            }
          }, ms);
        };

        const retryOrFail = () => {
          if (retrying || settled || sessionId !== this.currentSessionId) return;
          if (!receivedAudio && !sawReady && attempt === 0) {
            retrying = true;
            if (this.startupTimer !== null) {
              window.clearTimeout(this.startupTimer);
              this.startupTimer = null;
            }
            window.setTimeout(() => {
              if (sessionId === this.currentSessionId && !settled) {
                openLiveSocket(token, 1);
              }
            }, 250);
            return;
          }
          finish(false);
        };

        // Generous connection & first-audio window so Gemini Live never prematurely falls back to speechSynthesis
        armStartupTimer(12000);

        ws.onmessage = (event) => {
          if (sessionId !== this.currentSessionId) return;

          try {
            const msg = JSON.parse(event.data);

            if (msg.error) {
              console.warn('[Gemini Live Voice] Server reported error:', msg.error);
              if (!receivedAudio) {
                finish(false);
              } else {
                finish(true, true);
              }
              return;
            }

            if (msg.ready) {
              sawReady = true;
              armStartupTimer(10000);
              ws.send(JSON.stringify({ speakText: text }));
              return;
            }

            if (msg.outputTranscript && options.onTranscriptChunk) {
              options.onTranscriptChunk(msg.outputTranscript);
            }

            if (msg.audio) {
              if (!receivedAudio) {
                receivedAudio = true;
                if (this.startupTimer !== null) {
                  window.clearTimeout(this.startupTimer);
                  this.startupTimer = null;
                }
                if (options.onStart) options.onStart();
              }
              this.schedulePcmChunk(msg.audio, volume);
            }

            if (msg.interrupted) {
              this.stopCurrentAudioPlayback();
              finish(receivedAudio, true);
              return;
            }

            if (msg.turnComplete) {
              if (!receivedAudio) {
                finish(false);
                return;
              }
              const remainingMs = this.audioCtx
                ? Math.max(120, Math.ceil((this.nextStartTime - this.audioCtx.currentTime) * 1000) + 120)
                : 150;
              this.endTimer = window.setTimeout(() => {
                finish(true, true);
              }, remainingMs);
            }
          } catch (err) {
            console.warn('[Gemini Live Voice] Failed to parse message:', err);
          }
        };

        ws.onerror = () => {
          if (sessionId !== this.currentSessionId || settled) return;
          if (receivedAudio) {
            finish(true, true);
          } else {
            retryOrFail();
          }
        };

        ws.onclose = () => {
          if (sessionId !== this.currentSessionId || settled || retrying) return;
          if (receivedAudio) {
            const remainingMs = this.audioCtx
              ? Math.max(120, Math.ceil((this.nextStartTime - this.audioCtx.currentTime) * 1000) + 120)
              : 150;
            this.endTimer = window.setTimeout(() => {
              finish(true, true);
            }, remainingMs);
          } else {
            retryOrFail();
          }
        };
      };

      getAuthToken()
        .then((token) => openLiveSocket(token))
        .catch(() => openLiveSocket(null));
    });
  }
}

export const geminiLiveVoice = new GeminiLiveVoicePlayer();

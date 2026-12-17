import React, { useState, useEffect, useRef } from 'react';
import { Mic, MicOff, PhoneOff, Radio, Volume2, AlertCircle } from 'lucide-react';
import { OperationMode } from '../types';
import { GEMINI_VOICE_OPTIONS, GeminiVoiceName } from '../utils/geminiLiveVoice';
import { getAuthToken } from '../utils/firebase';

interface LiveVoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAudioPulse?: (level: number) => void;
  voiceName?: GeminiVoiceName;
  language?: string;
  tone?: OperationMode;
  onVoiceChange?: (voice: GeminiVoiceName) => void;
}

export const LiveVoiceModal: React.FC<LiveVoiceModalProps> = ({
  isOpen,
  onClose,
  onAudioPulse,
  voiceName = 'Zephyr',
  language = 'en',
  tone = 'cloud',
  onVoiceChange,
}) => {
  const [isConnected, setIsConnected] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [transcriptLog, setTranscriptLog] = useState<{ sender: 'user' | 'jai'; text: string }[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const outputTimeDomainRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const telemetryRafRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef<number>(0);
  const isMutedRef = useRef<boolean>(false);
  const onAudioPulseRef = useRef<((level: number) => void) | undefined>(onAudioPulse);
  const speakResetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    onAudioPulseRef.current = onAudioPulse;
  }, [onAudioPulse]);

  useEffect(() => {
    if (isOpen) {
      startLiveSession();
    } else {
      stopLiveSession();
    }
    return () => {
      stopLiveSession();
    };
  }, [isOpen, voiceName, language, tone]);

  const stopOutputTelemetry = () => {
    if (telemetryRafRef.current !== null) {
      cancelAnimationFrame(telemetryRafRef.current);
      telemetryRafRef.current = null;
    }
    if (onAudioPulseRef.current) {
      onAudioPulseRef.current(0);
    }
  };

  const startOutputTelemetry = () => {
    if (telemetryRafRef.current !== null || !outputAnalyserRef.current || !outputTimeDomainRef.current) {
      return;
    }

    const tick = () => {
      const analyser = outputAnalyserRef.current;
      const data = outputTimeDomainRef.current;
      if (!analyser || !data || activeSourcesRef.current.size === 0) {
        telemetryRafRef.current = null;
        if (onAudioPulseRef.current) {
          onAudioPulseRef.current(0);
        }
        return;
      }

      analyser.getByteTimeDomainData(data);
      let sumSq = 0;
      for (let i = 0; i < data.length; i++) {
        const centered = (data[i] - 128) / 128;
        sumSq += centered * centered;
      }
      const rms = Math.sqrt(sumSq / data.length);
      const level = Math.min(1, rms * 3.8);

      if (onAudioPulseRef.current) {
        onAudioPulseRef.current(level);
      }

      telemetryRafRef.current = requestAnimationFrame(tick);
    };

    telemetryRafRef.current = requestAnimationFrame(tick);
  };

  const startLiveSession = async () => {
    stopLiveSession();
    setErrorMsg(null);
    setTranscriptLog([]);

    try {
      // 1. Initialize Audio Contexts (16kHz mic input, 24kHz Gemini Live output with AnalyserNode)
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      inputAudioCtxRef.current = new AudioCtxClass({ sampleRate: 16000 });
      const outputCtx = new AudioCtxClass({ sampleRate: 24000 });
      outputAudioCtxRef.current = outputCtx;

      const analyser = outputCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      analyser.connect(outputCtx.destination);
      outputAnalyserRef.current = analyser;
      outputTimeDomainRef.current = new Uint8Array(new ArrayBuffer(analyser.fftSize));
      nextStartTimeRef.current = outputCtx.currentTime;

      // 2. Request mic stream
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      // 3. Connect to server-side WebSocket bridge (/live)
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({
        purpose: 'conversation',
        voice: voiceName,
        lang: language,
        tone,
      });
      const idToken = await getAuthToken();
      if (idToken) {
        params.set('token', idToken);
      }
      const wsUrl = `${protocol}//${window.location.host}/live?${params.toString()}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setIsConnected(true);
        setupAudioInput(stream, ws);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.error) {
            setErrorMsg(msg.error);
          }
          if (msg.inputTranscript) {
            setTranscriptLog(prev => [...prev.slice(-8), { sender: 'user', text: msg.inputTranscript }]);
          }
          if (msg.outputTranscript) {
            setTranscriptLog(prev => [...prev.slice(-8), { sender: 'jai', text: msg.outputTranscript }]);
          } else if (msg.text) {
            setTranscriptLog(prev => [...prev.slice(-8), { sender: 'jai', text: msg.text }]);
          }
          if (msg.audio) {
            playRawPcmGapless(msg.audio);
          }
          if (msg.interrupted) {
            stopCurrentAudioPlayback();
          }
          if (msg.turnComplete) {
            scheduleSpeakingReset();
          }
        } catch (e) {
          console.error('Error parsing Live API message:', e);
        }
      };

      ws.onerror = () => {
        setErrorMsg('Unable to connect to the live voice session. Please try again shortly.');
        setIsConnected(false);
      };

      ws.onclose = () => {
        setIsConnected(false);
      };
    } catch (err: any) {
      console.error('Live Voice initiation error:', err);
      setErrorMsg(err.message || 'Failed to access microphone or initialize live audio.');
      setIsConnected(false);
    }
  };

  const setupAudioInput = (stream: MediaStream, ws: WebSocket) => {
    if (!inputAudioCtxRef.current) return;
    const ctx = inputAudioCtxRef.current;
    const source = ctx.createMediaStreamSource(stream);
    const processor = ctx.createScriptProcessor(2048, 1, 1);
    processorRef.current = processor;

    source.connect(processor);
    processor.connect(ctx.destination);

    processor.onaudioprocess = (e) => {
      if (isMutedRef.current || ws.readyState !== WebSocket.OPEN) return;
      const inputData = e.inputBuffer.getChannelData(0);

      // Forward mic RMS pulse only when AI output audio is idle so output AnalyserNode telemetry takes precedence
      if (activeSourcesRef.current.size === 0 && onAudioPulseRef.current) {
        let sumSq = 0;
        for (let i = 0; i < inputData.length; i++) {
          sumSq += inputData[i] * inputData[i];
        }
        const rms = Math.sqrt(sumSq / inputData.length);
        onAudioPulseRef.current(Math.min(1, rms * 4.5));
      }

      // Convert float32 [-1, 1] to 16-bit little-endian PCM
      const pcm16 = new Int16Array(inputData.length);
      for (let i = 0; i < inputData.length; i++) {
        const s = Math.max(-1, Math.min(1, inputData[i]));
        pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
      }

      // Convert to Base64
      let binary = '';
      const bytes = new Uint8Array(pcm16.buffer);
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const base64Audio = btoa(binary);

      ws.send(JSON.stringify({ audio: base64Audio }));
    };
  };

  const scheduleSpeakingReset = () => {
    if (speakResetTimerRef.current !== null) {
      window.clearTimeout(speakResetTimerRef.current);
    }
    const ctx = outputAudioCtxRef.current;
    const remainingMs = ctx
      ? Math.max(120, Math.ceil((nextStartTimeRef.current - ctx.currentTime) * 1000) + 120)
      : 150;
    speakResetTimerRef.current = window.setTimeout(() => {
      if (activeSourcesRef.current.size === 0) {
        setIsAiSpeaking(false);
        stopOutputTelemetry();
      }
    }, remainingMs);
  };

  const playRawPcmGapless = (base64Audio: string) => {
    try {
      const ctx = outputAudioCtxRef.current;
      if (!ctx || ctx.state === 'closed') return;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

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
      source.connect(outputAnalyserRef.current || ctx.destination);

      const now = ctx.currentTime;
      const startTime = Math.max(now + 0.015, nextStartTimeRef.current);
      nextStartTimeRef.current = startTime + buffer.duration;

      setIsAiSpeaking(true);
      activeSourcesRef.current.add(source);
      source.onended = () => {
        activeSourcesRef.current.delete(source);
        if (activeSourcesRef.current.size === 0) {
          setIsAiSpeaking(false);
          stopOutputTelemetry();
        }
      };

      source.start(startTime);
      startOutputTelemetry();
    } catch (e) {
      console.error('PCM decoding error:', e);
    }
  };

  const stopCurrentAudioPlayback = () => {
    if (speakResetTimerRef.current !== null) {
      window.clearTimeout(speakResetTimerRef.current);
      speakResetTimerRef.current = null;
    }
    for (const source of activeSourcesRef.current) {
      try {
        source.onended = null;
        source.stop();
        source.disconnect();
      } catch {
        // ignore already-stopped nodes
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = outputAudioCtxRef.current ? outputAudioCtxRef.current.currentTime : 0;
    setIsAiSpeaking(false);
    stopOutputTelemetry();
  };

  const stopLiveSession = () => {
    stopCurrentAudioPlayback();
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
        processorRef.current.onaudioprocess = null;
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.onopen = null;
        wsRef.current.onmessage = null;
        wsRef.current.onerror = null;
        wsRef.current.onclose = null;
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    if (inputAudioCtxRef.current && inputAudioCtxRef.current.state !== 'closed') {
      inputAudioCtxRef.current.close().catch(() => {});
    }
    if (outputAudioCtxRef.current && outputAudioCtxRef.current.state !== 'closed') {
      outputAudioCtxRef.current.close().catch(() => {});
    }
    outputAnalyserRef.current = null;
    outputTimeDomainRef.current = null;
    setIsConnected(false);
  };

  const handleToggleMute = () => {
    setIsMuted((prev) => {
      const next = !prev;
      isMutedRef.current = next;
      return next;
    });
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md">
      <div className="w-full max-w-lg rounded-2xl border border-cyan-500/40 bg-[#0a081e] text-slate-100 shadow-[0_0_50px_rgba(0,255,255,0.2)] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-cyan-500/20 flex items-center justify-between bg-black/40">
          <div className="flex items-center gap-2.5">
            <Radio className="w-5 h-5 text-cyan-400 animate-pulse" />
            <div>
              <h3 className="text-sm font-bold tracking-wide text-white">Gemini Live Stream</h3>
              <p className="text-[10px] text-cyan-300 font-mono">
                Bi-directional 24kHz Native Audio (gemini-4-live · {voiceName})
              </p>
            </div>
          </div>
          <span className={`px-2.5 py-1 text-[10px] font-mono font-bold rounded-full ${
            isConnected ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
          }`}>
            {isConnected ? 'LIVE' : 'CONNECTING...'}
          </span>
        </div>

        {/* Content Body */}
        <div className="p-6 flex flex-col items-center justify-center space-y-5">
          {/* Voice Persona Selector */}
          {onVoiceChange && (
            <div className="w-full flex items-center justify-between gap-3 bg-black/40 border border-slate-800 rounded-xl px-3.5 py-2">
              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                Native Voice
              </span>
              <select
                value={voiceName}
                onChange={(e) => onVoiceChange(e.target.value as GeminiVoiceName)}
                className="bg-slate-900 border border-slate-700 text-cyan-300 text-xs rounded-lg px-2.5 py-1 font-mono outline-none"
              >
                {GEMINI_VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Animated Core Orb */}
          <div className="relative flex items-center justify-center my-2">
            <div className={`w-32 h-32 rounded-full flex items-center justify-center transition-all duration-300 ${
              isAiSpeaking
                ? 'bg-gradient-to-tr from-cyan-500 via-indigo-500 to-purple-500 shadow-[0_0_40px_rgba(0,255,255,0.8)] scale-110'
                : isConnected
                  ? 'bg-gradient-to-tr from-cyan-900 to-indigo-950 shadow-[0_0_20px_rgba(0,255,255,0.3)]'
                  : 'bg-slate-900'
            }`}>
              <div className="w-24 h-24 rounded-full border border-cyan-400/40 flex items-center justify-center">
                <Volume2 className={`w-10 h-10 ${isAiSpeaking ? 'text-white animate-pulse' : 'text-cyan-400'}`} />
              </div>
            </div>
          </div>

          <div className="text-center">
            <p className="text-xs font-mono text-cyan-300 font-semibold uppercase tracking-wider">
              {isAiSpeaking ? `JAI Speaking (${voiceName})...` : isMuted ? 'Microphone Muted' : isConnected ? 'Listening to your voice...' : 'Establishing Live Socket...'}
            </p>
            <p className="text-[11px] text-slate-400 mt-1 max-w-sm">
              Speak naturally. Gemini 4 Live streams expressive 24kHz speech directly into the audio buffer with instant barge-in support.
            </p>
          </div>

          {/* Error Banner */}
          {errorMsg && (
            <div className="w-full bg-red-950/40 border border-red-500/40 rounded-xl p-3 text-xs text-red-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Transcript Feed Preview */}
          {transcriptLog.length > 0 && (
            <div className="w-full max-h-32 overflow-y-auto bg-black/40 border border-slate-800 rounded-xl p-3 text-xs font-mono space-y-1.5 custom-scroll">
              {transcriptLog.map((log, i) => (
                <div key={i} className="text-slate-300">
                  <span className="text-cyan-400 font-bold uppercase">{log.sender}:</span> {log.text}
                </div>
              ))}
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex items-center gap-4 pt-2">
            <button
              onClick={handleToggleMute}
              className={`p-3 rounded-full border transition-all cursor-pointer ${
                isMuted
                  ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                  : 'bg-slate-800 border-slate-700 text-slate-200 hover:border-cyan-400'
              }`}
              title={isMuted ? 'Unmute Mic' : 'Mute Mic'}
            >
              {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            <button
              onClick={onClose}
              className="px-6 py-3 rounded-full bg-red-600/20 border border-red-500/40 text-red-300 hover:bg-red-600/30 text-xs font-bold font-mono tracking-wider uppercase transition-all flex items-center gap-2 cursor-pointer shadow-lg"
            >
              <PhoneOff className="w-4 h-4" />
              <span>Disconnect</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

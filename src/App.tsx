import React, { useState, useEffect, useRef } from 'react';
import { 
  Sparkles, 
  Radio, 
  Video, 
  Music, 
  Image as ImageIcon, 
  User, 
  SlidersHorizontal, 
  Send, 
  Mic, 
  Volume2, 
  Camera, 
  FileText, 
  Smile, 
  Flame, 
  RotateCcw, 
  X, 
  BookOpen, 
  ExternalLink,
  ShieldCheck,
  Zap,
  Play,
  Square,
  Repeat
} from 'lucide-react';
import { auth, getAuthHeaders, loginAnonymously, saveChatMessage, subscribeToChatHistory } from './utils/firebase';
import { initializeAdMob, showRewardedForgeAd } from './services/adService';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { 
  SkinMode, 
  FsmState, 
  OperationMode, 
  ThemeMode, 
  ChatMessage 
} from './types';
import { 
  LOCAL_DICTIONARY, 
  JAI_HISTORY_VAULT,
  evaluateLocalMath, 
  resolveDictionaryQuery, 
  processTier1Offline, 
  executeJAIQuery, 
  breakTextIntoChunks 
} from './utils/vaultData';
import { LiveVoiceModal } from './components/LiveVoiceModal';
import { ImageGenModal } from './components/ImageGenModal';
import { VideoGenModal } from './components/VideoGenModal';
import { MusicGenModal } from './components/MusicGenModal';
import { AuthModal } from './components/AuthModal';
import { geminiLiveVoice, GEMINI_VOICE_OPTIONS, GeminiVoiceName } from './utils/geminiLiveVoice';
import {
  JAI_GREETINGS_VAULT,
  getSmartGreeting,
  mountDevAuditionBar,
  resolveLanguage,
} from './utils/greetingsVault';
import { EasterEgg, matchEasterEgg } from './utils/easterEggs';
import {
  claimSessionGreetingMode,
  claimIntraDayReturnGreeting,
  claimNextShuffledGreeting,
  classifyThoughtStreamPacing,
  createEndOfReplySmileController,
  getSpeechToggleIcon,
  resolveSpeechToggleTransition,
  resetDailyExecutiveGate,
  JAILA_INTRO_CLIPS,
  JAILA_SMILE_TIMINGS,
  MASTER_BOOT_DATE_KEY,
  type EndOfReplySmileController,
  type JailaIntroClip,
  type SessionGreetingMode,
  type SmilePhase,
  type SpeechPlaybackStatus,
  type SpeechToggleIcon,
  type ThoughtStreamPacingPlan,
  type ThoughtStreamStep,
  type ThoughtStreamTier,
} from './utils/jailaIntroPlaylist';
import { triggerHaptic } from './utils/haptics';
import { evaluateSafetyGate, type SafetyInterceptResult } from './coreConstitution';

export type ForgeToolKey = 'liveVoice' | 'visualForge' | 'motionForge' | 'audioForge';

export interface ForgeUsageState {
  liveVoice: number | null;
  visualForge: number | null;
  motionForge: number | null;
  audioForge: number | null;
}

export type BackdropMood = 'crisp' | 'soft-focus' | 'obsidian';
type JailaExpression = 'none' | 'bargein' | 'smile' | 'surprise' | 'empathy' | 'laugh';

const MEDICAL_TRIGGER_REGEX = /\b(symptom|cough|breath|dizzy|pain|fever|medicine|remedy|dosage|doctor|diagnos|health|sick|throat|chest|heart|pill|syrup|herb|vitamin|supplement)\b/i;

export function appendMedicalDisclaimerIfNeeded(userPrompt: string, aiResponse: string): string {
  const disclaimer = "\n\n*This is for informational purposes only. For medical advice or diagnosis, consult a professional.*";
  if (MEDICAL_TRIGGER_REGEX.test(userPrompt) || MEDICAL_TRIGGER_REGEX.test(aiResponse)) {
    return aiResponse.includes("informational purposes only") ? aiResponse : aiResponse + disclaimer;
  }
  return aiResponse;
}

export interface PoeticSpark {
  id: string;
  title: string;
  prompt: string;
}

export const POETIC_SPARKS: readonly PoeticSpark[] = [
  {
    id: 'morning-compass',
    title: 'Morning Compass',
    prompt: 'Give me a calm three-line reflection to center my mind before the day begins.',
  },
  {
    id: 'starlight-story',
    title: 'Starlight Story',
    prompt: 'Tell me a brief poetic story about a traveler guided home by quiet constellations.',
  },
  {
    id: 'creative-unblock',
    title: 'Creative Unblock',
    prompt: 'Help me turn a blank page into one vivid opening sentence I can build on today.',
  },
  {
    id: 'breath-and-focus',
    title: 'Breath & Focus',
    prompt: 'Guide me through a gentle one-minute pause to release tension and regain clarity.',
  },
  {
    id: 'midnight-wonder',
    title: 'Midnight Wonder',
    prompt: 'Describe the beauty of ocean bioluminescence in warm, conversational imagery.',
  },
  {
    id: 'kind-perspective',
    title: 'Kind Perspective',
    prompt: 'Reframe a heavy week with warmth, honesty, and one small step forward.',
  },
  {
    id: 'sound-of-rain',
    title: 'Sound of Rain',
    prompt: 'Write a short lyrical vignette inspired by rain tapping softly against a window at dusk.',
  },
  {
    id: 'bold-question',
    title: 'Bold Question',
    prompt: 'Ask me one thoughtful question that sparks a fresh idea for something I want to create.',
  },
  {
    id: 'evening-gratitude',
    title: 'Evening Gratitude',
    prompt: 'Help me close the evening with three simple observations worth appreciating.',
  },
] as const;

export const THOUGHT_STREAM_PHRASES = [
  'Parsing intent',
  'Checking context',
  'Crafting reply',
  'Tuning voice',
] as const;

/**
 * Strips IPA slash blocks (`/.../`), square-bracket tags (`[...]`), HTML tags,
 * and markdown symbols before TTS dispatch so Gemini Live `Zephyr` never stutters or loops.
 */
export function sanitizeForSpeech(text: string): string {
  if (!text) return '';
  return text
    .replace(/<[^>]*>/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\[([^\]]+)\]\((?:[^)]+)\)/g, '$1')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\/[^/\r\n]+\//g, ' ')
    .replace(/[*#_~`>|\\]/g, '')
    .replace(/\s+([.,;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

const DEEP_THINKING_TECHNICAL_REGEX =
  /\b(architect|architecture|algorithm|code|coding|debug|refactor|typescript|javascript|python|react|server|database|firestore|sql|api|deploy|security|quantum|physics|philosophy|theorem|calculus|equation|strategy|analy[sz]e|analysis|compare|comparison|explain\s+how|step[- ]by[- ]step|blueprint|system\s+design|neural|machine\s+learning|protocol|compile|optimize|infrastructure|encryption|orchestrat(e|ion))\b/i;

export function isDeepThinkingQuery(query: string): boolean {
  if (!query || typeof query !== 'string') return false;
  const trimmed = query.trim();
  if (!trimmed) return false;
  if (trimmed.length >= 90) return true;
  if (DEEP_THINKING_TECHNICAL_REGEX.test(trimmed)) return true;
  const tier = classifyThoughtStreamPacing(trimmed).tier;
  return tier === 'complex' || tier === 'analytical';
}

const POSE_LOCK_SAFETY_TIMEOUT_MS = 3500;

export function getLiveClockContext(now: Date = new Date()): string {
  let timeZone = 'UTC';
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    timeZone = 'UTC';
  }

  const year = now.getFullYear();
  const isLeapYear = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const daysInYear = isLeapYear ? 366 : 365;
  const dayOfYear = Math.floor(
    (Date.UTC(year, now.getMonth(), now.getDate()) - Date.UTC(year, 0, 0)) / 86_400_000
  );

  let weekday = '';
  let localDate = '';
  let localTime = '';
  try {
    weekday = now.toLocaleDateString('en-US', { weekday: 'long', timeZone });
    localDate = now.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone });
    localTime = now.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
      timeZone,
    });
  } catch {
    weekday = now.toLocaleDateString('en-US', { weekday: 'long' });
    localDate = now.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    localTime = now.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
  }

  const utcIso = now.toISOString();
  return `[LIVE UNIVERSAL CLOCK CONTEXT — Local: ${weekday}, ${localDate} at ${localTime} (${timeZone}) | UTC: ${utcIso} | Day of Year: ${dayOfYear}/${daysInYear}]`;
}

export function selectBestNeuralVoice(
  voices: SpeechSynthesisVoice[],
  preferredLang = 'en'
): SpeechSynthesisVoice | null {
  if (!Array.isArray(voices) || voices.length === 0) return null;

  const langPrefix = (preferredLang === 'la' ? 'it' : preferredLang || 'en').toLowerCase().split('-')[0];

  if (langPrefix === 'en') {
    const priorityMatchers: Array<(v: SpeechSynthesisVoice) => boolean> = [
      (v) => /microsoft\s+ava\b.*online.*natural/i.test(v.name),
      (v) => /microsoft\s+aria\b.*online.*natural/i.test(v.name),
      (v) => /microsoft\s+jenny\b.*online.*natural/i.test(v.name),
      (v) => /microsoft\s+(ava|aria|jenny)\b.*natural/i.test(v.name),
      (v) => /\bava\b.*(enhanced|premium)/i.test(v.name) && /^en/i.test(v.lang),
      (v) => /\bnicky\b.*(enhanced|premium)/i.test(v.name) && /^en/i.test(v.lang),
      (v) => /\b(ava|nicky)\b/i.test(v.name) && /^en/i.test(v.lang),
      (v) => /\bsamantha\b.*(enhanced|premium)/i.test(v.name),
      (v) => /\bsamantha\b/i.test(v.name),
      (v) => /^google us english$/i.test(v.name.trim()),
      (v) => /google.*us.*english/i.test(v.name),
      (v) => /^en[-_]?us/i.test(v.lang) && /(natural|neural|enhanced|premium)/i.test(v.name),
      (v) => /^en/i.test(v.lang) && /(natural|neural|enhanced|premium)/i.test(v.name),
      (v) => /^en[-_]?us/i.test(v.lang),
      (v) => /^en/i.test(v.lang),
    ];

    for (const matcher of priorityMatchers) {
      const match = voices.find(matcher);
      if (match) return match;
    }
  } else {
    const langVoices = voices.filter((v) => v.lang.toLowerCase().startsWith(langPrefix));
    if (langVoices.length > 0) {
      const natural = langVoices.find((v) => /(natural|neural|enhanced|premium|online)/i.test(v.name));
      if (natural) return natural;
      const google = langVoices.find((v) => /google/i.test(v.name));
      if (google) return google;
      return langVoices[0];
    }
  }

  return voices[0] ?? null;
}

export function getInitialShowDevDock(search?: string): boolean {
  const raw =
    typeof search === 'string'
      ? search
      : typeof window !== 'undefined'
        ? window.location.search
        : '';
  if (!raw) return false;
  try {
    const params = new URLSearchParams(raw);
    return params.get('dev') === '1';
  } catch {
    return raw.includes('dev=1');
  }
}

export function isDevDockHotkey(event: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}): boolean {
  return Boolean(
    (event.ctrlKey || event.metaKey) &&
      event.shiftKey &&
      !event.altKey &&
      event.key.toLowerCase() === 'd'
  );
}

export function createSecretKnockDetector(threshold = 5, windowMs = 2500) {
  let taps: number[] = [];
  return {
    registerTap(now: number = Date.now()): boolean {
      taps = taps.filter((ts) => now - ts <= windowMs);
      taps.push(now);
      if (taps.length >= threshold) {
        taps = [];
        return true;
      }
      return false;
    },
    reset(): void {
      taps = [];
    },
  };
}

const POSITIVE_FEEDBACK_PHRASES = [
  'thank you',
  'thanks',
  'awesome',
  'great job',
  'love this',
  'love it',
  'amazing',
  'wonderful',
  'good job',
  'well done',
  'brilliant',
  'you rock',
  "you're the best",
  'appreciate you',
  'gracias',
  'genial',
  'excelente',
];

const BARGEIN_INTERJECTION_PHRASES = [
  'wait a second',
  'hold on',
  'excuse me',
  'hang on',
  'hey wait',
  'stop talking',
  'actually wait',
  'barge in',
];

const SURPRISE_PHRASES = [
  'whoa',
  'woah',
  'no way',
  'unbelievable',
  'plot twist',
  'shocking',
  'shocked',
  'mind blown',
  'wait what',
  'are you serious',
  'omg',
  'oh my god',
  'what?!',
  'seriously?!',
  'no puede ser',
  'increíble',
  'increible',
];

const EMPATHY_PHRASES = [
  'stressed',
  'overwhelmed',
  'tough day',
  'hard day',
  'rough day',
  'help me through',
  'sorry to hear',
  'feeling down',
  'anxious',
  'burnt out',
  'burned out',
  'exhausted',
  'struggling',
  'heartbroken',
  'feeling sad',
  'so sad',
  'lonely',
  'grieving',
  'having a hard time',
  'need support',
];

const LAUGH_PHRASES = [
  'haha',
  'hehe',
  'lol',
  'lmao',
  'rofl',
  "that's funny",
  'so funny',
  'make me laugh',
  'tell me a joke',
  'crack a joke',
  'funny joke',
  'hilarious',
  'cracking up',
  'too funny',
  'jaja',
  'hazme reír',
  'hazme reir',
  'cuéntame un chiste',
  'cuentame un chiste',
];

function normalizeExpressionText(text: string): string {
  return text.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim();
}

function matchesPositiveFeedback(text: string): boolean {
  const normalized = normalizeExpressionText(text);
  return POSITIVE_FEEDBACK_PHRASES.some((phrase) => normalized.includes(phrase));
}

function matchesBargeInInterjection(text: string): boolean {
  const normalized = normalizeExpressionText(text);
  if (normalized === 'wait' || normalized === 'stop' || normalized === 'hold up') return true;
  return BARGEIN_INTERJECTION_PHRASES.some((phrase) => normalized.includes(phrase));
}

function matchesSurprise(text: string): boolean {
  const normalized = normalizeExpressionText(text);
  return SURPRISE_PHRASES.some((phrase) => normalized.includes(phrase));
}

function matchesEmpathy(text: string): boolean {
  const normalized = normalizeExpressionText(text);
  return EMPATHY_PHRASES.some((phrase) => normalized.includes(phrase));
}

function matchesLaugh(text: string): boolean {
  const normalized = normalizeExpressionText(text);
  return LAUGH_PHRASES.some((phrase) => normalized.includes(phrase));
}

// Guard session greeting claim against React StrictMode double-invocation on initial mount
let cachedSessionGreeting: SessionGreetingMode | null = null;
function getInitialSessionGreeting(): SessionGreetingMode {
  if (!cachedSessionGreeting) {
    cachedSessionGreeting = claimSessionGreetingMode();
  }
  return cachedSessionGreeting;
}

type JailaOverlayLayer =
  | 'idle'
  | 'thinking'
  | 'thinkDeep'
  | 'listening'
  | 'speaking'
  | 'bargein'
  | 'smile'
  | 'surprise'
  | 'empathy'
  | 'laugh'
  | 'easterEgg';

type JayRioOverlayLayer =
  | 'idle'
  | 'intro'
  | 'listening'
  | 'speaking'
  | 'speakingDirect';

const JAY_RIO_MEDIA = {
  poster: '/avatars/jay-rio/jay-rio.jpg',
  idle: '/avatars/jay-rio/jay-rio-idle.mp4',
  intro: '/avatars/jay-rio/jay-rio-intro.mp4',
  listening: '/avatars/jay-rio/jay-rio-listening.mp4',
  speaking: '/avatars/jay-rio/jay-rio-speech-replica.mp4',
  speakingDirect: '/avatars/jay-rio/jay-rio-speech-replica-direct.mp4',
} as const;

interface ActiveThoughtStreamState {
  runId: number;
  query: string;
  plan: ThoughtStreamPacingPlan;
  activeStepIndex: number;
  elapsedMs: number;
}

interface CompletedThoughtTrace {
  tier: ThoughtStreamTier;
  tierLabel: string;
  durationMs: number;
  steps: readonly ThoughtStreamStep[];
}

/**
 * Zero-Glitch Frame-Paint Gate:
 * Waits until `videoEl.readyState >= 3` AND `requestVideoFrameCallback` fires
 * (with safe fallback `timeupdate` > 0.04s and a 120ms max guard) before revealing
 * the incoming video layer over `jaila-idle.mp4`.
 */
function revealWhenPainted(videoEl: HTMLVideoElement | null, onReady: () => void): () => void {
  if (!videoEl || typeof window === 'undefined') {
    onReady();
    return () => {};
  }

  let settled = false;
  let rvfcHandle: number | null = null;
  let guardTimer: number | null = null;

  const videoWithRvfc = videoEl as HTMLVideoElement & {
    requestVideoFrameCallback?: (cb: () => void) => number;
    cancelVideoFrameCallback?: (id: number) => void;
  };

  const cleanup = () => {
    if (guardTimer !== null) {
      window.clearTimeout(guardTimer);
      guardTimer = null;
    }
    if (rvfcHandle !== null && typeof videoWithRvfc.cancelVideoFrameCallback === 'function') {
      try {
        videoWithRvfc.cancelVideoFrameCallback(rvfcHandle);
      } catch {
        // Ignore callback cancellation errors
      }
      rvfcHandle = null;
    }
    videoEl.removeEventListener('canplay', onMediaAdvance);
    videoEl.removeEventListener('loadeddata', onMediaAdvance);
    videoEl.removeEventListener('playing', onMediaAdvance);
    videoEl.removeEventListener('timeupdate', onTimeUpdate);
  };

  const finish = () => {
    if (settled) return;
    settled = true;
    cleanup();
    onReady();
  };

  const scheduleFrameGate = () => {
    if (settled) return;
    if (typeof videoWithRvfc.requestVideoFrameCallback === 'function') {
      if (rvfcHandle === null) {
        try {
          rvfcHandle = videoWithRvfc.requestVideoFrameCallback(() => {
            rvfcHandle = null;
            finish();
          });
        } catch {
          finish();
        }
      }
      return;
    }

    if (videoEl.currentTime > 0.04) {
      finish();
    }
  };

  const onMediaAdvance = () => {
    if (videoEl.readyState >= 3) {
      scheduleFrameGate();
    }
  };

  const onTimeUpdate = () => {
    if (videoEl.readyState >= 3 && videoEl.currentTime > 0.04) {
      finish();
    }
  };

  videoEl.addEventListener('canplay', onMediaAdvance);
  videoEl.addEventListener('loadeddata', onMediaAdvance);
  videoEl.addEventListener('playing', onMediaAdvance);
  videoEl.addEventListener('timeupdate', onTimeUpdate);

  if (videoEl.readyState >= 3) {
    scheduleFrameGate();
  }

  guardTimer = window.setTimeout(() => {
    finish();
  }, JAILA_SMILE_TIMINGS.FRAME_PAINT_MAX_GUARD_MS);

  return () => {
    settled = true;
    cleanup();
  };
}

function SpeechToggleGlyph({ icon }: { icon: SpeechToggleIcon }) {
  if (icon === 'pause-quotes') {
    return (
      <svg
        viewBox="0 0 12 12"
        className="w-3 h-3 fill-current shrink-0"
        aria-hidden="true"
      >
        <rect x="2.6" y="1.75" width="2.2" height="8.5" rx="0.75" />
        <rect x="7.2" y="1.75" width="2.2" height="8.5" rx="0.75" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 12 12"
      className="w-3 h-3 fill-current shrink-0"
      aria-hidden="true"
    >
      <polygon points="2.75,1.5 10.5,6 2.75,10.5" />
    </svg>
  );
}

export default function App() {
  // Theme & State
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [skinMode, setSkinMode] = useState<SkinMode>(() => {
    const initial = 'neutral' as string;
    return initial === 'jay-rio' || initial === 'male' || initial === 'real' ? 'female' : (initial as SkinMode);
  });
  const [backdropMood, setBackdropMood] = useState<BackdropMood>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('jai_v4_gravitar_mood');
        if (saved === 'crisp' || saved === 'soft-focus' || saved === 'obsidian') {
          return saved;
        }
      } catch {
        // Ignore storage access errors
      }
    }
    return 'crisp';
  });
  const handleBackdropMoodChange = (mood: BackdropMood) => {
    setBackdropMood(mood);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('jai_v4_gravitar_mood', mood);
      } catch {
        // Ignore storage access errors
      }
    }
  };
  const [idleReady, setIdleReady] = useState(false);
  const [speakingReady, setSpeakingReady] = useState(false);
  const [listeningReady, setListeningReady] = useState(false);
  const [thinkingReady, setThinkingReady] = useState(false);
  const [thinkDeepReady, setThinkDeepReady] = useState(false);
  const [isDeepThinking, setIsDeepThinking] = useState(false);
  const isDeepThinkingRef = useRef(false);
  isDeepThinkingRef.current = isDeepThinking;
  const deepThinkingTimerRef = useRef<number | null>(null);
  const [isPoseLockActive, setIsPoseLockActive] = useState(false);
  const isPoseLockActiveRef = useRef(false);
  const thinkLockPromiseRef = useRef<Promise<void>>(Promise.resolve());
  const thinkLockResolverRef = useRef<(() => void) | null>(null);
  const thinkLockTimerRef = useRef<number | null>(null);
  const [bargeinReady, setBargeinReady] = useState(false);
  const [smileReady, setSmileReady] = useState(false);
  const [surpriseReady, setSurpriseReady] = useState(false);
  const [empathyReady, setEmpathyReady] = useState(false);
  const [laughReady, setLaughReady] = useState(false);
  const [easterEggReady, setEasterEggReady] = useState(false);
  const [paintedLayer, setPaintedLayer] = useState<JailaOverlayLayer>('idle');
  const [smilePhase, setSmilePhase] = useState<SmilePhase>('idle');
  const smilePhaseRef = useRef<SmilePhase>('idle');
  smilePhaseRef.current = smilePhase;
  const [idleMicroLifeActive, setIdleMicroLifeActive] = useState(false);
  const idleMicroLifeActiveRef = useRef(false);
  idleMicroLifeActiveRef.current = idleMicroLifeActive;
  const endOfReplySmileControllerRef = useRef<EndOfReplySmileController | null>(null);
  const idleMicroLifeWaitTimerRef = useRef<number | null>(null);
  const idleMicroLifeDurationTimerRef = useRef<number | null>(null);
  const [jailaExpression, setJailaExpression] = useState<JailaExpression>('none');
  const jailaExpressionRef = useRef<JailaExpression>('none');
  const [activeEasterEgg, setActiveEasterEgg] = useState<EasterEgg | null>(null);
  const activeEasterEggRef = useRef<EasterEgg | null>(null);
  const listeningVideoRef = useRef<HTMLVideoElement | null>(null);
  const thinkingVideoRef = useRef<HTMLVideoElement | null>(null);
  const thinkDeepVideoRef = useRef<HTMLVideoElement | null>(null);
  const speakingVideoRef = useRef<HTMLVideoElement | null>(null);
  const bargeinVideoRef = useRef<HTMLVideoElement | null>(null);
  const smileVideoRef = useRef<HTMLVideoElement | null>(null);
  const surpriseVideoRef = useRef<HTMLVideoElement | null>(null);
  const empathyVideoRef = useRef<HTMLVideoElement | null>(null);
  const laughVideoRef = useRef<HTMLVideoElement | null>(null);
  const easterEggVideoRef = useRef<HTMLVideoElement | null>(null);

  // JAY-RIO multi-layer avatar stage state & refs (manifest-synced: POSTER, IDLE, GREETING, LISTENING, SPEAKING, SPEAKING_DIRECT)
  const [jayRioIdleReady, setJayRioIdleReady] = useState(false);
  const [jayRioIntroReady, setJayRioIntroReady] = useState(false);
  const [jayRioListeningReady, setJayRioListeningReady] = useState(false);
  const [jayRioSpeakingReady, setJayRioSpeakingReady] = useState(false);
  const [jayRioSpeakingDirectReady, setJayRioSpeakingDirectReady] = useState(false);
  const [jayRioIntroActive, setJayRioIntroActive] = useState(false);
  const jayRioIntroActiveRef = useRef(false);
  jayRioIntroActiveRef.current = jayRioIntroActive;
  const [jayRioAuditionState, setJayRioAuditionState] = useState<JayRioOverlayLayer | null>(null);
  const [jayRioPaintedLayer, setJayRioPaintedLayer] = useState<JayRioOverlayLayer>('idle');
  const jayRioIdleVideoRef = useRef<HTMLVideoElement | null>(null);
  const jayRioIntroVideoRef = useRef<HTMLVideoElement | null>(null);
  const jayRioListeningVideoRef = useRef<HTMLVideoElement | null>(null);
  const jayRioSpeakingVideoRef = useRef<HTMLVideoElement | null>(null);
  const jayRioSpeakingDirectVideoRef = useRef<HTMLVideoElement | null>(null);

  const [isLiveAudioActive, setIsLiveAudioActive] = useState(false);
  const liveAudioActiveRef = useRef(false);
  const liveVoiceSpokeRef = useRef(false);
  const liveVoiceEndTimerRef = useRef<number | null>(null);
  const [fsmState, setFsmState] = useState<FsmState>('IDLE');
  const fsmStateRef = useRef<FsmState>('IDLE');
  fsmStateRef.current = fsmState;
  const [opMode, setOpMode] = useState<OperationMode>('cloud');

  // Unified Speech Play / Pause Toggle State (▶ ↔ ")
  const [speechPlaybackStatus, setSpeechPlaybackStatus] = useState<SpeechPlaybackStatus>('idle');
  const speechPlaybackStatusRef = useRef<SpeechPlaybackStatus>('idle');
  speechPlaybackStatusRef.current = speechPlaybackStatus;
  const [activeSpeechMsgId, setActiveSpeechMsgId] = useState<string | null>(null);
  const activeSpeechMsgIdRef = useRef<string | null>(null);
  activeSpeechMsgIdRef.current = activeSpeechMsgId;
  const activeSpeechEngineRef = useRef<'gemini' | 'browser' | null>(null);
  const activeSpeechTextRef = useRef<string>('');

  // Center-Stage Paced Thought Stream State
  const [activeThoughtStream, setActiveThoughtStream] = useState<ActiveThoughtStreamState | null>(null);
  const [thoughtTraces, setThoughtTraces] = useState<Record<string, CompletedThoughtTrace>>({});
  const [expandedTraceIds, setExpandedTraceIds] = useState<Record<string, boolean>>({});
  const thoughtRunGenRef = useRef(0);
  const thoughtTimerRef = useRef<number | null>(null);

  // Input & Audio
  const [promptText, setPromptText] = useState('');
  const promptTextRef = useRef('');
  promptTextRef.current = promptText;
  const [isMicListening, setIsMicListening] = useState(false);
  const [micStatusHint, setMicStatusHint] = useState<string | null>(null);
  const [handsFreeMode, setHandsFreeMode] = useState(false);
  const handsFreeModeRef = useRef(false);
  handsFreeModeRef.current = handsFreeMode;
  const handsFreeRestartTimerRef = useRef<number | null>(null);
  const handsFreeSilenceTimerRef = useRef<number | null>(null);
  const recognitionSessionIdRef = useRef(0);
  const introAuditionResolverRef = useRef<(() => void) | null>(null);
  const isIntroAuditionActiveRef = useRef(false);
  const handleSendQueryRef = useRef<(overrideQuery?: string) => void>(() => {});
  const startSpeechRecognitionRef = useRef<() => void>(() => {});
  const lastHiddenAtRef = useRef<number | null>(null);
  const [ttsScript, setTtsScript] = useState('');
  const [transcriptLine, setTranscriptLine] = useState('"Sovereign J-Mandala Vault Active. Standing By..."');
  const [selectedLang, setSelectedLang] = useState('en');
  const selectedLangRef = useRef(selectedLang);
  selectedLangRef.current = selectedLang;
  const [geminiVoice, setGeminiVoice] = useState<GeminiVoiceName>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('jai_v4_gemini_voice') as GeminiVoiceName | null;
      if (saved && GEMINI_VOICE_OPTIONS.some((v) => v.id === saved)) return saved;
    }
    return 'Zephyr';
  });
  const [voiceIndex, setVoiceIndex] = useState<number>(0);
  const [devManualVoiceOverride, setDevManualVoiceOverride] = useState<string>('auto');
  const devManualVoiceOverrideRef = useRef<string>('auto');
  devManualVoiceOverrideRef.current = devManualVoiceOverride;
  const [systemVoices, setSystemVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [ttsSpeed, setTtsSpeed] = useState(0.96);
  const [ttsPitch, setTtsPitch] = useState(1.0);
  const [ttsVolume, setTtsVolume] = useState(1.0);

  const handleGeminiVoiceChange = (voice: GeminiVoiceName) => {
    setGeminiVoice(voice);
    if (typeof window !== 'undefined') {
      localStorage.setItem('jai_v4_gemini_voice', voice);
    }
  };

  const executiveIntroConsumedRef = useRef(false);

  // Conversational Stream
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const sessionGreeting = getInitialSessionGreeting();
    let bootText: string;
    if (sessionGreeting.mode === 'return-shuffle') {
      const lang = resolveLanguage('auto');
      const vaultEntry =
        JAI_GREETINGS_VAULT[sessionGreeting.greetingIndex % JAI_GREETINGS_VAULT.length];
      bootText = vaultEntry
        ? vaultEntry.translations[lang] || vaultEntry.text
        : getSmartGreeting({ language: 'auto', markDelivered: false }).text;
    } else {
      bootText = getSmartGreeting({ language: 'auto', markDelivered: false }).text;
    }
    return [
      {
        id: 'boot-msg-1',
        sender: 'jai',
        tier: 'System Boot · Sovereign Core',
        text: bootText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }
    ];
  });

  // Auth & Cloud Sync
  const [currentUser, setCurrentUser] = useState<FirebaseUser | null>(null);

  // Modals
  const [isLiveVoiceOpen, setIsLiveVoiceOpen] = useState(false);
  const isLiveVoiceOpenRef = useRef(false);
  isLiveVoiceOpenRef.current = isLiveVoiceOpen;
  const [isImageGenOpen, setIsImageGenOpen] = useState(false);
  const [isVideoGenOpen, setIsVideoGenOpen] = useState(false);
  const [isMusicGenOpen, setIsMusicGenOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [showForgeBar, setShowForgeBar] = useState(false);
  const [crisisResourcesByMsgId, setCrisisResourcesByMsgId] = useState<
    Record<string, NonNullable<Extract<SafetyInterceptResult, { intercepted: true }>['resources']>>
  >({});
  const [isSparksPickerOpen, setIsSparksPickerOpen] = useState(false);
  const [selectedSparkId, setSelectedSparkId] = useState('');
  const sparksPickerRef = useRef<HTMLDivElement | null>(null);

  // Secret On-Demand Dev Dock State (hidden by default unless ?dev=1, Ctrl/Cmd+Shift+D, or 5-tap logo knock)
  const [showDevDock, setShowDevDock] = useState<boolean>(() => getInitialShowDevDock());
  const [isDevAuditionRunning, setIsDevAuditionRunning] = useState(false);
  const [devAuditionStatus, setDevAuditionStatus] = useState(
    `Ready (${JAILA_INTRO_CLIPS.length} morning intros)`
  );
  const devAuditionRunIdRef = useRef(0);
  const secretKnockRef = useRef(createSecretKnockDetector(5, 2500));

  // Weekly Freemium Sampler & Vault Paywall State
  const [subscriptionTier, setSubscriptionTier] = useState<'free' | 'premium'>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('jai_v4_sub_tier');
      if (saved === 'premium' || saved === 'free') return saved;
    }
    return 'free';
  });

  const [forgeUsage, setForgeUsage] = useState<ForgeUsageState>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('jai_v4_forge_quota');
        if (saved) return JSON.parse(saved);
      } catch (e) {
        console.warn("Failed to parse forge quota:", e);
      }
    }
    return { liveVoice: null, visualForge: null, motionForge: null, audioForge: null };
  });

  const [paywallTargetTool, setPaywallTargetTool] = useState<string | null>(null);
  const [isPaywallOpen, setIsPaywallOpen] = useState(false);
  const [vaultCodeInput, setVaultCodeInput] = useState('');
  const [vaultFeedback, setVaultFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Quota & Gatekeeper Helpers
  const canUseForge = (toolKey: ForgeToolKey): boolean => {
    if (subscriptionTier === 'premium') return true;
    const lastUsed = forgeUsage[toolKey];
    if (lastUsed === null) return true;
    const elapsed = Date.now() - lastUsed;
    return elapsed >= 7 * 24 * 60 * 60 * 1000;
  };

  const getDaysUntilReset = (toolKey: ForgeToolKey): number => {
    if (subscriptionTier === 'premium') return 0;
    const lastUsed = forgeUsage[toolKey];
    if (lastUsed === null) return 0;
    const elapsed = Date.now() - lastUsed;
    const remainingMs = (7 * 24 * 60 * 60 * 1000) - elapsed;
    if (remainingMs <= 0) return 0;
    return Math.ceil(remainingMs / (24 * 60 * 60 * 1000));
  };

  // Optional native-only rewarded ad hook for the 4 Forge counters (safe no-op on web)
  const handleForgeCounterOptionalHook = (toolKey: ForgeToolKey) => {
    void showRewardedForgeAd(toolKey).then((rewarded) => {
      if (rewarded) {
        const updatedUsage: ForgeUsageState = {
          ...forgeUsage,
          [toolKey]: 0,
        };
        setForgeUsage(updatedUsage);
        if (typeof window !== 'undefined') {
          localStorage.setItem('jai_v4_forge_quota', JSON.stringify(updatedUsage));
        }
        setTranscriptLine(`"Rewarded Forge pass unlocked for ${toolKey}."`);
      }
    });
  };

  const handleForgeTrigger = (toolKey: ForgeToolKey) => {
    triggerHaptic('light');
    const toolMeta: Record<ForgeToolKey, { name: string; open: () => void }> = {
      liveVoice: {
        name: 'Live Voice Stream',
        open: () => {
          stopSpeechRecognition(true);
          cancelEndOfReplySmile();
          stopActiveEasterEgg();
          updateJailaExpression('none');
          geminiLiveVoice.stop();
          if (typeof window !== 'undefined' && window.speechSynthesis) {
            window.speechSynthesis.cancel();
          }
          clearWatchdog();
          currentChunksRef.current = [];
          resetSpeechPlaybackState();
          liveVoiceSpokeRef.current = false;
          setIsLiveVoiceOpen(true);
        },
      },
      visualForge: { name: 'Visual Forge (Nano Banana 2)', open: () => setIsImageGenOpen(true) },
      motionForge: { name: 'Motion Forge (Veo 3)', open: () => setIsVideoGenOpen(true) },
      audioForge: { name: 'Audio Forge (Lyria 3)', open: () => setIsMusicGenOpen(true) },
    };

    const target = toolMeta[toolKey];
    if (canUseForge(toolKey)) {
      if (subscriptionTier === 'free') {
        const updatedUsage: ForgeUsageState = {
          ...forgeUsage,
          [toolKey]: Date.now(),
        };
        setForgeUsage(updatedUsage);
        if (typeof window !== 'undefined') {
          localStorage.setItem('jai_v4_forge_quota', JSON.stringify(updatedUsage));
        }
        setTranscriptLine(`"Weekly Sovereign Pass consumed for ${target.name}. Opening Forge..."`);
      } else {
        setTranscriptLine(`"Vault Pro active. Opening ${target.name}..."`);
      }
      target.open();
    } else {
      setPaywallTargetTool(target.name);
      setIsPaywallOpen(true);
    }
  };

  const handleRedeemVaultKey = (codeToRedeem?: string) => {
    const code = (codeToRedeem || vaultCodeInput).trim().toUpperCase();
    if (code === 'JAIVERSE2026' || code === 'HOUDINI') {
      setSubscriptionTier('premium');
      if (typeof window !== 'undefined') {
        localStorage.setItem('jai_v4_sub_tier', 'premium');
      }
      setVaultFeedback({ type: 'success', message: 'Sovereign Vault Pro activated! Unlimited compute unlocked.' });
      setVaultCodeInput('');
      setTranscriptLine('"Sovereign Vault Pro Key Activated. Unlimited Cloud & Local Compute Unlocked."');
    } else {
      setVaultFeedback({ type: 'error', message: 'Invalid activation code. Try JAIVERSE2026 or purchase a Founding Pass.' });
    }
  };

  const handleToggleTier = () => {
    const nextTier = subscriptionTier === 'premium' ? 'free' : 'premium';
    setSubscriptionTier(nextTier);
    if (typeof window !== 'undefined') {
      localStorage.setItem('jai_v4_sub_tier', nextTier);
    }
    setVaultFeedback({ 
      type: 'success', 
      message: nextTier === 'premium' 
        ? 'Dev Preview: Switched to Pro Mode (Unlimited).' 
        : 'Dev Preview: Switched to Free Sampler Mode.' 
    });
    setTranscriptLine(`"Dev Preview Mode: Subscription tier set to ${nextTier.toUpperCase()}."`);
  };

  const handleResetQuotas = () => {
    const resetState: ForgeUsageState = { liveVoice: null, visualForge: null, motionForge: null, audioForge: null };
    setForgeUsage(resetState);
    if (typeof window !== 'undefined') {
      localStorage.setItem('jai_v4_forge_quota', JSON.stringify(resetState));
    }
    setVaultFeedback({ type: 'success', message: 'Weekly sampler passes reset to 1/1 free.' });
  };

  // Ocular Camera
  const [capturedOcularFrame, setCapturedOcularFrame] = useState<string | null>(null);

  // Refs for audio pipeline
  const recognitionRef = useRef<any>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const isRecordingRef = useRef(false);
  const currentChunksRef = useRef<string[]>([]);
  const watchdogTimerRef = useRef<number | null>(null);
  const currentUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const streamScrollAnchorRef = useRef<HTMLDivElement | null>(null);
  const eqAnimationRef = useRef<number | null>(null);
  const videoElemRef = useRef<HTMLVideoElement | null>(null);
  const canvasElemRef = useRef<HTMLCanvasElement | null>(null);
  const autoAnonAttemptedRef = useRef(false);

  // 1. Firebase Auth Listener & Native AdMob Init
  useEffect(() => {
    void initializeAdMob();
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      if (!user && !autoAnonAttemptedRef.current) {
        autoAnonAttemptedRef.current = true;
        loginAnonymously().catch((err) => {
          console.warn('Automatic anonymous sign-in failed:', err);
        });
      }
    });
    return () => unsubscribe();
  }, []);

  // 2. Sync messages to Firestore if authenticated
  useEffect(() => {
    if (!currentUser) return;
    const unsub = subscribeToChatHistory(currentUser.uid, (cloudMsgs) => {
      if (cloudMsgs && cloudMsgs.length > 0) {
        setMessages(prev => {
          // Merge unique messages
          const existingIds = new Set(prev.map(m => m.id));
          const newOnes = cloudMsgs.filter(m => !existingIds.has(m.id));
          return [...prev, ...newOnes];
        });
      }
    });
    return () => unsub();
  }, [currentUser]);

  // 3. Speech Synthesis Voices
  useEffect(() => {
    const updateVoices = () => {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        const voices = window.speechSynthesis.getVoices();
        setSystemVoices(voices);
        if (devManualVoiceOverrideRef.current === 'auto' && voices.length > 0) {
          const best = selectBestNeuralVoice(voices, selectedLang);
          const bestIdx = best ? voices.indexOf(best) : -1;
          if (bestIdx >= 0) {
            setVoiceIndex(bestIdx);
          }
        }
      }
    };
    updateVoices();
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = updateVoices;
      return () => {
        if (window.speechSynthesis.onvoiceschanged === updateVoices) {
          window.speechSynthesis.onvoiceschanged = null;
        }
      };
    }
  }, [selectedLang]);

  // 4. Auto scroll lock
  const scrollToBottom = () => {
    if (streamScrollAnchorRef.current) {
      streamScrollAnchorRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, activeThoughtStream]);

  // 5. Visualizer simulation
  const startEqVisualizer = (active: boolean) => {
    if (eqAnimationRef.current) {
      cancelAnimationFrame(eqAnimationRef.current);
      eqAnimationRef.current = null;
    }
    const bars = document.querySelectorAll('.eq-bar');
    const heroImg = document.querySelector('.mandala-hero-img') as HTMLElement | null;
    const haloFrame = document.querySelector('.gravitar-halo-frame') as HTMLElement | null;

    if (!active) {
      bars.forEach(b => (b as HTMLElement).style.transform = 'scaleY(1)');
      if (heroImg) {
        heroImg.style.transform = 'scale(1)';
        heroImg.style.filter = 'drop-shadow(0 0 22px rgba(0, 255, 255, 0.65))';
      }
      if (haloFrame) {
        haloFrame.style.transform = 'scale(1)';
        haloFrame.style.boxShadow = '';
      }
      return;
    }

    // Deterministic harmonic cadence for non-AnalyserNode fallback states (e.g. offline speechSynthesis / thinking)
    const weights = [0.25, 0.45, 0.75, 1.15, 1.55, 1.85, 1.85, 1.55, 1.15, 0.75, 0.45, 0.25];
    const render = (ts: number) => {
      const t = ts * 0.006;
      const envelope = 0.32 + 0.22 * Math.sin(t * 1.15);
      bars.forEach((b, i) => {
        const w = weights[i] || 1;
        const phase = 0.5 + 0.5 * Math.sin(t * 1.8 + i * 0.55);
        const mag = 1 + (envelope * phase * w * 1.9);
        (b as HTMLElement).style.transform = `scaleY(${mag})`;
      });

      if (heroImg) {
        const pulse = 1 + (envelope * 0.08);
        const glow = 20 + Math.round(envelope * 26);
        heroImg.style.transform = `scale(${pulse})`;
        heroImg.style.filter = `drop-shadow(0 0 ${glow}px rgba(0, 255, 255, ${0.7 + envelope * 0.3})) drop-shadow(0 0 ${Math.round(glow * 1.4)}px rgba(99, 102, 241, 0.55))`;
      }

      eqAnimationRef.current = requestAnimationFrame(render);
    };
    eqAnimationRef.current = requestAnimationFrame(render);
  };

  // Drive EQ bars and Gravitar halo directly from real AnalyserNode RMS amplitude (0.0 - 1.0)
  const applyLiveAudioPulse = (level: number) => {
    const clamped = Math.max(0, Math.min(1, level));
    const nextActive = clamped > 0.03;
    const prevActive = liveAudioActiveRef.current;
    if (nextActive !== prevActive) {
      liveAudioActiveRef.current = nextActive;
      setIsLiveAudioActive(nextActive);
      if (nextActive) {
        cancelEndOfReplySmile();
        if (isLiveVoiceOpenRef.current) {
          liveVoiceSpokeRef.current = true;
          if (liveVoiceEndTimerRef.current !== null) {
            window.clearTimeout(liveVoiceEndTimerRef.current);
            liveVoiceEndTimerRef.current = null;
          }
        }
      } else if (isLiveVoiceOpenRef.current && liveVoiceSpokeRef.current) {
        if (liveVoiceEndTimerRef.current !== null) {
          window.clearTimeout(liveVoiceEndTimerRef.current);
        }
        liveVoiceEndTimerRef.current = window.setTimeout(() => {
          liveVoiceEndTimerRef.current = null;
          if (!liveAudioActiveRef.current && liveVoiceSpokeRef.current) {
            liveVoiceSpokeRef.current = false;
            triggerEndOfReplySmileIfEligible();
          }
        }, 450);
      }
    }
    const bars = document.querySelectorAll('.eq-bar');
    const heroImg = document.querySelector('.mandala-hero-img') as HTMLElement | null;
    const haloFrame = document.querySelector('.gravitar-halo-frame') as HTMLElement | null;
    const weights = [0.25, 0.45, 0.75, 1.15, 1.55, 1.85, 1.85, 1.55, 1.15, 0.75, 0.45, 0.25];

    bars.forEach((b, i) => {
      const w = weights[i] || 1;
      const mag = clamped > 0.01 ? 1 + (clamped * 2.5 * w) : 1;
      (b as HTMLElement).style.transform = `scaleY(${mag})`;
    });

    if (heroImg) {
      if (clamped > 0.01) {
        const pulse = 1 + (clamped * 0.11);
        const glow = 20 + Math.round(clamped * 34);
        heroImg.style.transform = `scale(${pulse})`;
        heroImg.style.filter = `drop-shadow(0 0 ${glow}px rgba(0, 255, 255, ${0.7 + clamped * 0.3})) drop-shadow(0 0 ${Math.round(glow * 1.5)}px rgba(99, 102, 241, 0.6))`;
      } else {
        heroImg.style.transform = 'scale(1)';
        heroImg.style.filter = 'drop-shadow(0 0 22px rgba(0, 255, 255, 0.65))';
      }
    }

    if (haloFrame) {
      if (clamped > 0.01) {
        const pulse = 1 + (clamped * 0.045);
        const spread = 18 + Math.round(clamped * 30);
        const rgb = skinMode === 'real' ? '244, 63, 94' : '34, 211, 238';
        haloFrame.style.transform = `scale(${pulse})`;
        haloFrame.style.boxShadow = `0 0 ${spread}px rgba(${rgb}, ${(0.28 + clamped * 0.52).toFixed(2)})`;
      } else {
        haloFrame.style.transform = 'scale(1)';
        haloFrame.style.boxShadow = '';
      }
    }
  };

  // 6. Anti-truncation TTS with 10s watchdog timer
  const clearWatchdog = () => {
    if (watchdogTimerRef.current) {
      clearTimeout(watchdogTimerRef.current);
      watchdogTimerRef.current = null;
    }
  };

  const resetSpeechPlaybackState = () => {
    activeSpeechEngineRef.current = null;
    activeSpeechTextRef.current = '';
    activeSpeechMsgIdRef.current = null;
    setActiveSpeechMsgId(null);
    speechPlaybackStatusRef.current = 'idle';
    setSpeechPlaybackStatus('idle');
  };

  const clearIdleMicroLifeTimers = () => {
    if (idleMicroLifeWaitTimerRef.current !== null) {
      window.clearTimeout(idleMicroLifeWaitTimerRef.current);
      idleMicroLifeWaitTimerRef.current = null;
    }
    if (idleMicroLifeDurationTimerRef.current !== null) {
      window.clearTimeout(idleMicroLifeDurationTimerRef.current);
      idleMicroLifeDurationTimerRef.current = null;
    }
  };

  const cancelEndOfReplySmile = () => {
    clearIdleMicroLifeTimers();
    if (liveVoiceEndTimerRef.current !== null) {
      window.clearTimeout(liveVoiceEndTimerRef.current);
      liveVoiceEndTimerRef.current = null;
    }
    if (idleMicroLifeActiveRef.current) {
      idleMicroLifeActiveRef.current = false;
      setIdleMicroLifeActive(false);
    }
    endOfReplySmileControllerRef.current?.cancelOnBargeIn();
  };

  const triggerEndOfReplySmileIfEligible = () => {
    if (
      activeEasterEggRef.current ||
      isRecordingRef.current ||
      fsmStateRef.current === 'LISTENING' ||
      fsmStateRef.current === 'THINKING'
    ) {
      return;
    }
    clearIdleMicroLifeTimers();
    if (idleMicroLifeActiveRef.current) {
      idleMicroLifeActiveRef.current = false;
      setIdleMicroLifeActive(false);
    }
    endOfReplySmileControllerRef.current?.triggerEndOfReplySmile();
  };

  const clearThoughtStreamTimer = () => {
    if (thoughtTimerRef.current !== null) {
      window.clearInterval(thoughtTimerRef.current);
      thoughtTimerRef.current = null;
    }
  };

  const processChunks = () => {
    clearWatchdog();

    if (activeEasterEggRef.current?.preserveAudio) {
      currentChunksRef.current = [];
      resetSpeechPlaybackState();
      return;
    }

    if (currentChunksRef.current.length === 0) {
      fsmStateRef.current = 'IDLE';
      setFsmState('IDLE');
      resetSpeechPlaybackState();
      startEqVisualizer(false);
      triggerEndOfReplySmileIfEligible();
      scheduleHandsFreeRelisten();
      return;
    }

    const chunk = currentChunksRef.current.shift();
    if (!chunk || !chunk.trim()) {
      processChunks();
      return;
    }

    activeSpeechEngineRef.current = 'browser';
    speechPlaybackStatusRef.current = 'playing';
    setSpeechPlaybackStatus('playing');
    fsmStateRef.current = 'SPEAKING';
    setFsmState('SPEAKING');
    setTranscriptLine(`"${chunk.trim()}"`);
    startEqVisualizer(true);

    const utterance = new SpeechSynthesisUtterance(chunk);
    const manualOverrideName = devManualVoiceOverrideRef.current;
    const manualVoice =
      manualOverrideName && manualOverrideName !== 'auto'
        ? systemVoices.find((v) => v.name === manualOverrideName) || null
        : null;
    const resolvedVoice = manualVoice || selectBestNeuralVoice(systemVoices, selectedLang);
    if (resolvedVoice) {
      utterance.voice = resolvedVoice;
    }
    utterance.rate = ttsSpeed;
    utterance.pitch = ttsPitch;
    utterance.volume = ttsVolume;
    utterance.lang = selectedLang === 'la' ? 'it-IT' : selectedLang;

    utterance.onstart = () => {
      startEqVisualizer(true);
    };
    utterance.onend = () => {
      clearWatchdog();
      if (speechPlaybackStatusRef.current === 'idle') return;
      processChunks();
    };
    utterance.onerror = (e) => {
      console.warn("TTS Error:", e);
      clearWatchdog();
      if (speechPlaybackStatusRef.current === 'idle') return;
      processChunks();
    };

    // 10s Watchdog timer
    watchdogTimerRef.current = window.setTimeout(() => {
      if (speechPlaybackStatusRef.current === 'paused') return;
      console.warn("[Anti-Truncation Watchdog] Speech thread timeout detected (10s limit). Forcing next chunk...");
      try {
        window.speechSynthesis.cancel();
      } catch {}
      processChunks();
    }, 10000);

    currentUtteranceRef.current = utterance;
    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      clearWatchdog();
      processChunks();
    }
  };

  const speakWithBrowserFallback = (clean: string) => {
    if (activeEasterEggRef.current?.preserveAudio) return;
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      fsmStateRef.current = 'IDLE';
      setFsmState('IDLE');
      resetSpeechPlaybackState();
      startEqVisualizer(false);
      scheduleHandsFreeRelisten();
      return;
    }

    const safeSpeech = sanitizeForSpeech(clean);
    window.speechSynthesis.cancel();
    clearWatchdog();
    currentChunksRef.current = breakTextIntoChunks(safeSpeech);
    if (currentChunksRef.current.length === 0) {
      fsmStateRef.current = 'IDLE';
      setFsmState('IDLE');
      resetSpeechPlaybackState();
      startEqVisualizer(false);
      scheduleHandsFreeRelisten();
      return;
    }

    processChunks();
  };

  const personaSwitchGenRef = useRef(0);

  const resetVideoElement = (videoEl: HTMLVideoElement | null) => {
    if (!videoEl) return;
    try {
      videoEl.pause();
      if (videoEl.readyState >= 1) {
        videoEl.currentTime = 0;
      }
    } catch {
      // Ignore media reset errors
    }
  };

  const resolvePendingIntroAudition = () => {
    const resolve = introAuditionResolverRef.current;
    introAuditionResolverRef.current = null;
    if (resolve) resolve();
  };

  // Universal Pose-Completion Promise Gate (JAILA, JAI, JAY-RIO):
  // Resolves ONLY on the active pose video's onEnded event (or 6000ms safety timeout)
  const resolveThinkLock = () => {
    if (thinkLockTimerRef.current !== null) {
      window.clearTimeout(thinkLockTimerRef.current);
      thinkLockTimerRef.current = null;
    }
    isPoseLockActiveRef.current = false;
    setIsPoseLockActive(false);
    const resolver = thinkLockResolverRef.current;
    thinkLockResolverRef.current = null;
    thinkLockPromiseRef.current = Promise.resolve();
    if (resolver) {
      resolver();
    }
  };

  const acquireThinkLock = (safetyMs = POSE_LOCK_SAFETY_TIMEOUT_MS): Promise<void> => {
    if (thinkLockTimerRef.current !== null) {
      window.clearTimeout(thinkLockTimerRef.current);
      thinkLockTimerRef.current = null;
    }
    if (thinkLockResolverRef.current) {
      const prevResolve = thinkLockResolverRef.current;
      thinkLockResolverRef.current = null;
      prevResolve();
    }

    isPoseLockActiveRef.current = true;
    setIsPoseLockActive(true);

    const gatePromise = new Promise<void>((resolve) => {
      thinkLockResolverRef.current = resolve;
      thinkLockTimerRef.current = window.setTimeout(() => {
        thinkLockTimerRef.current = null;
        isPoseLockActiveRef.current = false;
        setIsPoseLockActive(false);
        if (thinkLockResolverRef.current === resolve) {
          thinkLockResolverRef.current = null;
          thinkLockPromiseRef.current = Promise.resolve();
        }
        resolve();
      }, safetyMs);
    });

    thinkLockPromiseRef.current = gatePromise;
    return gatePromise;
  };

  const stopActiveEasterEgg = () => {
    activeEasterEggRef.current = null;
    setActiveEasterEgg(null);
    setEasterEggReady(false);
    resetVideoElement(easterEggVideoRef.current);
    resolveThinkLock();
  };

  const updateJailaExpression = (expr: JailaExpression) => {
    jailaExpressionRef.current = expr;
    setJailaExpression(expr);
  };

  const getExpressionVideoRef = (expr: Exclude<JailaExpression, 'none'>): HTMLVideoElement | null => {
    switch (expr) {
      case 'bargein':
        return bargeinVideoRef.current;
      case 'smile':
        return smileVideoRef.current;
      case 'surprise':
        return surpriseVideoRef.current;
      case 'empathy':
        return empathyVideoRef.current;
      case 'laugh':
        return laughVideoRef.current;
    }
  };

  const resetAllExpressionVideos = () => {
    resetVideoElement(bargeinVideoRef.current);
    resetVideoElement(smileVideoRef.current);
    resetVideoElement(surpriseVideoRef.current);
    resetVideoElement(empathyVideoRef.current);
    resetVideoElement(laughVideoRef.current);
  };

  const triggerJailaExpression = (expr: Exclude<JailaExpression, 'none'>) => {
    if (activeEasterEggRef.current) return;
    resetAllExpressionVideos();
    updateJailaExpression(expr);
    const targetVideo = getExpressionVideoRef(expr);
    if (targetVideo) {
      try {
        targetVideo.currentTime = 0;
        targetVideo.play().catch(() => {});
      } catch {
        // Ignore playback initiation errors
      }
    }
  };

  const triggerEasterEgg = (egg: EasterEgg) => {
    // Echo-safe: pause/stop SpeechRecognition whenever a video clip with audio takes the stage
    stopSpeechRecognition(true);
    cancelEndOfReplySmile();

    // UNOBSTRUCTED EASTER EGG AUDIO RULE: halt all active TTS / AI voice output immediately
    if (egg.preserveAudio) {
      personaSwitchGenRef.current += 1;
      clearWatchdog();
      currentChunksRef.current = [];
      currentUtteranceRef.current = null;
      resetSpeechPlaybackState();
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore speechSynthesis cancel errors
        }
      }
      geminiLiveVoice.stop();
      liveAudioActiveRef.current = false;
      setIsLiveAudioActive(false);
      applyLiveAudioPulse(0);
      startEqVisualizer(false);
      resetVideoElement(speakingVideoRef.current);
    }

    resetVideoElement(listeningVideoRef.current);
    resetVideoElement(thinkingVideoRef.current);
    resetVideoElement(thinkDeepVideoRef.current);
    setIsDeepThinking(false);
    resetAllExpressionVideos();
    updateJailaExpression('none');

    setSkinMode('female');

    activeEasterEggRef.current = egg;
    setActiveEasterEgg(egg);
    setEasterEggReady(false);
    acquireThinkLock(POSE_LOCK_SAFETY_TIMEOUT_MS);
    fsmStateRef.current = 'IDLE';
    setFsmState('IDLE');
    setTranscriptLine(egg.preserveAudio ? '' : `"✨ ${egg.name}"`);
  };

  // Synchronous user-gesture audio unlock for iOS Safari / WebAudio & SpeechSynthesis
  const unlockAudioOnGesture = () => {
    try {
      const liveVoiceInternal = geminiLiveVoice as unknown as {
        audioCtx?: AudioContext | null;
        ensureAudioContext?: (volume: number) => AudioContext;
      };
      if (liveVoiceInternal.audioCtx && liveVoiceInternal.audioCtx.state === 'suspended') {
        liveVoiceInternal.audioCtx.resume().catch(() => {});
      } else if (typeof liveVoiceInternal.ensureAudioContext === 'function') {
        liveVoiceInternal.ensureAudioContext(ttsVolume);
      } else if (typeof window !== 'undefined') {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const unlockCtx = new AudioCtx();
          unlockCtx
            .resume()
            .then(() => unlockCtx.close().catch(() => {}))
            .catch(() => {});
        }
      }
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.resume();
        if (!window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
          const primer = new SpeechSynthesisUtterance('');
          primer.volume = 0;
          window.speechSynthesis.speak(primer);
        }
      }
    } catch {
      // Ignore iOS audio unlock errors
    }
  };

  // One-shot root interaction audio unlock (iOS/mobile Safari & Chrome) for both JAI and JAILA
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let unlocked = false;
    const handleFirstInteraction = () => {
      if (unlocked) return;
      unlocked = true;
      unlockAudioOnGesture();
      window.removeEventListener('pointerdown', handleFirstInteraction, true);
      window.removeEventListener('touchstart', handleFirstInteraction, true);
      window.removeEventListener('click', handleFirstInteraction, true);
      window.removeEventListener('keydown', handleFirstInteraction, true);
    };
    window.addEventListener('pointerdown', handleFirstInteraction, { capture: true, passive: true });
    window.addEventListener('touchstart', handleFirstInteraction, { capture: true, passive: true });
    window.addEventListener('click', handleFirstInteraction, { capture: true, passive: true });
    window.addEventListener('keydown', handleFirstInteraction, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstInteraction, true);
      window.removeEventListener('touchstart', handleFirstInteraction, true);
      window.removeEventListener('click', handleFirstInteraction, true);
      window.removeEventListener('keydown', handleFirstInteraction, true);
    };
  }, []);

  // Primary voice pipeline: Gemini Native Live Audio Stream (falls back to browser speechSynthesis only if offline/unavailable)
  const speakAutonomousResponse = async (text: string, msgId?: string) => {
    if (!text) {
      scheduleHandsFreeRelisten();
      return;
    }
    // Do not interrupt or speak over an active Easter Egg preserving JAILA's native audio
    if (activeEasterEggRef.current?.preserveAudio) return;
    const clean = sanitizeForSpeech(text);
    if (!clean) {
      scheduleHandsFreeRelisten();
      return;
    }

    const activeGen = personaSwitchGenRef.current;

    // Release any active pose lock immediately when the reply is ready to speak
    resolveThinkLock();

    // Release active mic recognition & any live MediaStream audio tracks so iOS Safari switches back to loudspeaker
    stopSpeechRecognition(true);
    if (videoElemRef.current?.srcObject instanceof MediaStream) {
      videoElemRef.current.srcObject.getAudioTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
    }
    cancelEndOfReplySmile();

    const targetMsgId = msgId || `speech-${Date.now()}`;
    setTtsScript(clean);

    // Halt any prior speech across both engines cleanly
    geminiLiveVoice.stop();
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    clearWatchdog();
    currentChunksRef.current = [];

    activeSpeechMsgIdRef.current = targetMsgId;
    setActiveSpeechMsgId(targetMsgId);
    activeSpeechTextRef.current = clean;
    speechPlaybackStatusRef.current = 'playing';
    setSpeechPlaybackStatus('playing');

    const previewLine = clean.length > 140 ? `${clean.slice(0, 137)}...` : clean;

    if (typeof navigator !== 'undefined' && navigator.onLine) {
      activeSpeechEngineRef.current = 'gemini';
      setTranscriptLine(`"${previewLine}"`);
      const usedGeminiLive = await geminiLiveVoice.speak(clean, {
        voiceName: skinMode === 'real' ? 'Charon' : geminiVoice,
        lang: selectedLang,
        tone: opMode,
        volume: ttsVolume,
        onStart: () => {
          if (personaSwitchGenRef.current !== activeGen) return;
          stopSpeechRecognition(true);
          cancelEndOfReplySmile();
          activeSpeechEngineRef.current = 'gemini';
          speechPlaybackStatusRef.current = 'playing';
          setSpeechPlaybackStatus('playing');
          fsmStateRef.current = 'SPEAKING';
          setFsmState('SPEAKING');
          startEqVisualizer(false);
        },
        onAmplitude: (level) => {
          if (personaSwitchGenRef.current !== activeGen) return;
          applyLiveAudioPulse(level);
        },
        onTranscriptChunk: (chunk) => {
          if (personaSwitchGenRef.current !== activeGen) return;
          if (chunk.trim()) {
            setTranscriptLine(`"${chunk.trim()}"`);
          }
        },
        onEnd: () => {
          if (personaSwitchGenRef.current !== activeGen) return;
          liveAudioActiveRef.current = false;
          setIsLiveAudioActive(false);
          fsmStateRef.current = 'IDLE';
          setFsmState('IDLE');
          resetSpeechPlaybackState();
          applyLiveAudioPulse(0);
          startEqVisualizer(false);
          triggerEndOfReplySmileIfEligible();
          scheduleHandsFreeRelisten();
        },
      });

      if (usedGeminiLive || personaSwitchGenRef.current !== activeGen) {
        return;
      }
    }

    if (personaSwitchGenRef.current !== activeGen || activeEasterEggRef.current?.preserveAudio) return;

    // Strict fallback: local browser speechSynthesis when Gemini Live is offline or unavailable
    speakWithBrowserFallback(clean);
  };
  const speakAutonomousResponseRef = useRef(speakAutonomousResponse);
  speakAutonomousResponseRef.current = speakAutonomousResponse;

  // Single Unified Play / Pause Toggle Handler (▶ ↔ ")
  const handleToggleSpeechPlayback = (text: string, msgId: string) => {
    unlockAudioOnGesture();
    const isSameTarget =
      activeSpeechMsgIdRef.current === msgId && speechPlaybackStatusRef.current !== 'idle';
    const transition = resolveSpeechToggleTransition(speechPlaybackStatusRef.current, isSameTarget);

    if (transition.action === 'pause') {
      if (isPoseLockActiveRef.current) {
        resolveThinkLock();
      }
      clearWatchdog();
      speechPlaybackStatusRef.current = 'paused';
      setSpeechPlaybackStatus('paused');
      fsmStateRef.current = 'IDLE';
      setFsmState('IDLE');
      liveAudioActiveRef.current = false;
      setIsLiveAudioActive(false);
      applyLiveAudioPulse(0);
      startEqVisualizer(false);

      if (activeSpeechEngineRef.current === 'browser' && typeof window !== 'undefined' && window.speechSynthesis) {
        try {
          window.speechSynthesis.pause();
        } catch {
          // Ignore pause errors
        }
      } else if (activeSpeechEngineRef.current === 'gemini') {
        const audioCtx = (geminiLiveVoice as unknown as { audioCtx?: AudioContext | null }).audioCtx;
        if (audioCtx && audioCtx.state === 'running') {
          audioCtx.suspend().catch(() => {});
        } else {
          geminiLiveVoice.stop();
        }
      }
      return;
    }

    if (transition.action === 'resume') {
      cancelEndOfReplySmile();
      if (
        activeSpeechEngineRef.current === 'browser' &&
        typeof window !== 'undefined' &&
        window.speechSynthesis &&
        window.speechSynthesis.paused
      ) {
        try {
          window.speechSynthesis.resume();
          speechPlaybackStatusRef.current = 'playing';
          setSpeechPlaybackStatus('playing');
          fsmStateRef.current = 'SPEAKING';
          setFsmState('SPEAKING');
          startEqVisualizer(true);
          return;
        } catch {
          // Fall through to clean restart
        }
      }

      if (activeSpeechEngineRef.current === 'gemini') {
        const audioCtx = (geminiLiveVoice as unknown as { audioCtx?: AudioContext | null }).audioCtx;
        if (audioCtx && audioCtx.state === 'suspended') {
          audioCtx
            .resume()
            .then(() => {
              speechPlaybackStatusRef.current = 'playing';
              setSpeechPlaybackStatus('playing');
              fsmStateRef.current = 'SPEAKING';
              setFsmState('SPEAKING');
            })
            .catch(() => {
              speakAutonomousResponse(text, msgId);
            });
          return;
        }
      }

      speakAutonomousResponse(text, msgId);
      return;
    }

    speakAutonomousResponse(text, msgId);
  };

  // Atomic teardown + clean persona activation handshake (JAI / JAY-RIO / JAILA)
  const handlePersonaSwitch = (nextMode: SkinMode) => {
    if (isPoseLockActiveRef.current) {
      resolveThinkLock();
    }
    if (nextMode === skinMode) return;
    triggerHaptic('light');

    // 1. Increment generation token so any in-flight async voice callbacks drop immediately
    personaSwitchGenRef.current += 1;
    thoughtRunGenRef.current += 1;
    clearThoughtStreamTimer();
    setActiveThoughtStream(null);
    cancelEndOfReplySmile();

    // 2. Abort/stop the 48-greeting Dev Audition runner if active
    if (typeof document !== 'undefined') {
      const auditionBar = document.getElementById('jai-dev-greeting-audition-bar');
      if (auditionBar) {
        const stopBtn = Array.from(auditionBar.querySelectorAll('button')).find(
          (btn) => btn.textContent?.trim() === 'Stop'
        );
        if (stopBtn) {
          stopBtn.click();
        }
      }
    }

    // 3. Cancel active browser speechSynthesis utterances, queued chunks, and watchdog timer
    clearWatchdog();
    currentChunksRef.current = [];
    currentUtteranceRef.current = null;
    resetSpeechPlaybackState();
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speechSynthesis cancel errors
      }
    }

    // 4. Stop/flush any active Gemini Live playback, reset 12-bar EQ to scaleY(1), and return FSM to IDLE
    geminiLiveVoice.stop();
    liveAudioActiveRef.current = false;
    setIsLiveAudioActive(false);
    applyLiveAudioPulse(0);
    startEqVisualizer(false);
    fsmStateRef.current = 'IDLE';
    setFsmState('IDLE');

    // 5. Pause and reset all JAILA & JAY-RIO video layers & clear any active Easter Egg / expression / audition
    stopSpeechRecognition(true);
    isIntroAuditionActiveRef.current = false;
    stopActiveEasterEgg();
    resolvePendingIntroAudition();
    updateJailaExpression('none');
    setPaintedLayer('idle');
    resetVideoElement(speakingVideoRef.current);
    resetVideoElement(listeningVideoRef.current);
    resetVideoElement(thinkingVideoRef.current);
    resetVideoElement(thinkDeepVideoRef.current);
    resolveThinkLock();
    setIsDeepThinking(false);
    resetAllExpressionVideos();
    resetVideoElement(jayRioIdleVideoRef.current);
    resetVideoElement(jayRioIntroVideoRef.current);
    resetVideoElement(jayRioListeningVideoRef.current);
    resetVideoElement(jayRioSpeakingVideoRef.current);
    resetVideoElement(jayRioSpeakingDirectVideoRef.current);
    setJayRioAuditionState(null);
    setJayRioPaintedLayer('idle');
    jayRioIntroActiveRef.current = nextMode === 'real';
    setJayRioIntroActive(nextMode === 'real');
    if (nextMode === 'real') {
      acquireThinkLock(POSE_LOCK_SAFETY_TIMEOUT_MS);
    }
    if (typeof document !== 'undefined') {
      const speakingVideo = document.querySelector(
        '#avatar-gesture-card video[src="/avatars/jaila-speaking.mp4"]'
      ) as HTMLVideoElement | null;
      resetVideoElement(speakingVideo);
    }

    // 6. Commit incoming persona state & bind its matching voice route cleanly
    const targetVoice: GeminiVoiceName = nextMode === 'real' ? 'Charon' : 'Zephyr';
    handleGeminiVoiceChange(targetVoice);
    setSkinMode(nextMode);
  };

  // Lifecycle controller for End-of-Reply Smile (2.5s) -> Settle (1.4s) -> Idle
  useEffect(() => {
    const controller = createEndOfReplySmileController((nextPhase) => {
      smilePhaseRef.current = nextPhase;
      setSmilePhase(nextPhase);
    });
    endOfReplySmileControllerRef.current = controller;
    return () => {
      controller.dispose();
      endOfReplySmileControllerRef.current = null;
    };
  }, []);

  // 14s Idle Micro-Life: silent 2.5s blend to jaila-smile.mp4 after 14s of uninterrupted IDLE
  useEffect(() => {
    clearIdleMicroLifeTimers();

    const isQuietIdle =
      skinMode === 'female' &&
      fsmState === 'IDLE' &&
      !isLiveAudioActive &&
      !activeEasterEgg &&
      jailaExpression === 'none' &&
      smilePhase === 'idle' &&
      !isLiveVoiceOpen &&
      !activeThoughtStream &&
      speechPlaybackStatus === 'idle';

    if (!isQuietIdle) {
      if (idleMicroLifeActiveRef.current) {
        idleMicroLifeActiveRef.current = false;
        setIdleMicroLifeActive(false);
      }
      return;
    }

    const scheduleNextMicroLife = () => {
      clearIdleMicroLifeTimers();
      idleMicroLifeWaitTimerRef.current = window.setTimeout(() => {
        idleMicroLifeWaitTimerRef.current = null;
        if (
          fsmStateRef.current !== 'IDLE' ||
          liveAudioActiveRef.current ||
          activeEasterEggRef.current ||
          jailaExpressionRef.current !== 'none' ||
          smilePhaseRef.current !== 'idle' ||
          isLiveVoiceOpenRef.current ||
          isRecordingRef.current
        ) {
          return;
        }
        idleMicroLifeActiveRef.current = true;
        setIdleMicroLifeActive(true);

        idleMicroLifeDurationTimerRef.current = window.setTimeout(() => {
          idleMicroLifeDurationTimerRef.current = null;
          idleMicroLifeActiveRef.current = false;
          setIdleMicroLifeActive(false);
          scheduleNextMicroLife();
        }, JAILA_SMILE_TIMINGS.IDLE_MICRO_LIFE_SMILE_MS);
      }, JAILA_SMILE_TIMINGS.IDLE_MICRO_LIFE_WAIT_MS);
    };

    scheduleNextMicroLife();
    return () => {
      clearIdleMicroLifeTimers();
    };
  }, [
    skinMode,
    fsmState,
    isLiveAudioActive,
    activeEasterEgg,
    jailaExpression,
    smilePhase,
    isLiveVoiceOpen,
    activeThoughtStream,
    speechPlaybackStatus,
  ]);

  // Keep jaila-speaking.mp4 paused at 0 when settled in IDLE and playing cleanly when SPEAKING
  useEffect(() => {
    if (skinMode !== 'female') return;
    const speakingVideo = speakingVideoRef.current;
    if (!speakingVideo) return;

    const isSpeakingNow = (fsmState === 'SPEAKING' || isLiveAudioActive) && !activeEasterEgg;
    if (isSpeakingNow) {
      speakingVideo.play().catch(() => {});
    } else {
      resetVideoElement(speakingVideo);
    }
  }, [skinMode, fsmState, isLiveAudioActive, activeEasterEgg]);

  // Keep jaila-listening.mp4 active while mic listening / user input capture is active
  useEffect(() => {
    if (skinMode !== 'female') return;
    const listeningVideo = listeningVideoRef.current;
    if (!listeningVideo) return;

    const isListeningNow = fsmState === 'LISTENING' && !activeEasterEgg;
    if (isListeningNow) {
      listeningVideo.play().catch(() => {});
    } else {
      resetVideoElement(listeningVideo);
    }
  }, [skinMode, fsmState, activeEasterEgg]);

  // Preload /avatars/jaila-think-deep.mp4 eagerly when JAILA stage is active
  useEffect(() => {
    if (skinMode !== 'female') return;
    const thinkDeepVideo = thinkDeepVideoRef.current;
    if (thinkDeepVideo && thinkDeepVideo.readyState === 0) {
      try {
        thinkDeepVideo.load();
      } catch {
        // Ignore preload errors
      }
    }
  }, [skinMode]);

  // Escalate any thinking state lasting over 1.8s into Deep Thinking (jaila-think-deep.mp4)
  useEffect(() => {
    if (deepThinkingTimerRef.current !== null) {
      window.clearTimeout(deepThinkingTimerRef.current);
      deepThinkingTimerRef.current = null;
    }

    const isThinkingNow = fsmState === 'THINKING' && !isLiveAudioActive && !activeEasterEgg;
    if (!isThinkingNow) {
      if (isDeepThinkingRef.current) {
        setIsDeepThinking(false);
      }
      return;
    }

    if (!isDeepThinking) {
      deepThinkingTimerRef.current = window.setTimeout(() => {
        deepThinkingTimerRef.current = null;
        if (fsmStateRef.current === 'THINKING' && !liveAudioActiveRef.current && !activeEasterEggRef.current) {
          isDeepThinkingRef.current = true;
          if (skinMode === 'female') {
            acquireThinkLock(POSE_LOCK_SAFETY_TIMEOUT_MS);
          }
          setIsDeepThinking(true);
        }
      }, 1800);
    }

    return () => {
      if (deepThinkingTimerRef.current !== null) {
        window.clearTimeout(deepThinkingTimerRef.current);
        deepThinkingTimerRef.current = null;
      }
    };
  }, [skinMode, fsmState, isLiveAudioActive, activeEasterEgg, isDeepThinking]);

  // Drive jaila-thinking.mp4 or jaila-think-deep.mp4 cleanly from frame 0 while generating / awaiting AI response
  useEffect(() => {
    if (skinMode !== 'female') return;
    const thinkingVideo = thinkingVideoRef.current;
    const thinkDeepVideo = thinkDeepVideoRef.current;

    const isThinkingNow = fsmState === 'THINKING' && !isLiveAudioActive && !activeEasterEgg;
    if (isThinkingNow && isDeepThinking) {
      if (thinkDeepVideo) {
        thinkDeepVideo.loop = !isPoseLockActiveRef.current;
        try {
          if (thinkDeepVideo.paused || thinkDeepVideo.ended) {
            thinkDeepVideo.currentTime = 0;
            thinkDeepVideo.play().catch(() => {
              resolveThinkLock();
            });
          }
        } catch {
          resolveThinkLock();
        }
      } else {
        resolveThinkLock();
      }
      resetVideoElement(thinkingVideo);
    } else if (isThinkingNow) {
      if (thinkingVideo) {
        thinkingVideo.loop = !isPoseLockActiveRef.current;
        try {
          if (thinkingVideo.paused || thinkingVideo.ended) {
            thinkingVideo.currentTime = 0;
            thinkingVideo.play().catch(() => {
              resolveThinkLock();
            });
          }
        } catch {
          resolveThinkLock();
        }
      } else {
        resolveThinkLock();
      }
      resetVideoElement(thinkDeepVideo);
    } else {
      resetVideoElement(thinkingVideo);
      resetVideoElement(thinkDeepVideo);
    }
  }, [skinMode, fsmState, isLiveAudioActive, activeEasterEgg, isDeepThinking, isPoseLockActive]);

  // Drive one-shot JAILA expression clips + end-of-reply / 14s idle micro-life smile video
  useEffect(() => {
    if (skinMode !== 'female') return;
    const exprVideos: Record<Exclude<JailaExpression, 'none'>, HTMLVideoElement | null> = {
      bargein: bargeinVideoRef.current,
      smile: smileVideoRef.current,
      surprise: surpriseVideoRef.current,
      empathy: empathyVideoRef.current,
      laugh: laughVideoRef.current,
    };

    const smileDrivenByPostReplyOrIdle =
      !activeEasterEgg &&
      jailaExpression === 'none' &&
      fsmState === 'IDLE' &&
      !isLiveAudioActive &&
      (smilePhase === 'smiling' || smilePhase === 'settling' || idleMicroLifeActive);

    (Object.keys(exprVideos) as Array<Exclude<JailaExpression, 'none'>>).forEach((key) => {
      const vid = exprVideos[key];
      if (!vid) return;
      const shouldPlaySmile = key === 'smile' && smileDrivenByPostReplyOrIdle;
      if ((jailaExpression === key && !activeEasterEgg) || shouldPlaySmile) {
        try {
          if (vid.paused) {
            if (!shouldPlaySmile || smilePhase === 'smiling' || idleMicroLifeActive) {
              vid.currentTime = 0;
            }
            vid.play().catch(() => {
              if (jailaExpressionRef.current === key) updateJailaExpression('none');
            });
          }
        } catch {
          if (jailaExpressionRef.current === key) updateJailaExpression('none');
        }
      } else {
        resetVideoElement(vid);
      }
    });
  }, [skinMode, jailaExpression, activeEasterEgg, fsmState, isLiveAudioActive, smilePhase, idleMicroLifeActive]);

  // Drive dynamic Easter Egg playback (ensuring unmuted audio when preserveAudio is true)
  useEffect(() => {
    if (skinMode !== 'female') return;
    const eggVideo = easterEggVideoRef.current;
    if (!eggVideo) return;

    if (!activeEasterEgg) {
      resetVideoElement(eggVideo);
      return;
    }

    eggVideo.muted = !activeEasterEgg.preserveAudio;
    eggVideo.volume = ttsVolume;
    try {
      eggVideo.currentTime = 0;
      eggVideo.load();
      eggVideo.play().catch(() => {});
    } catch {
      // Handled via onCanPlay once media frames are ready
    }
  }, [skinMode, activeEasterEgg]);

  // Zero-Glitch Video Frame-Paint Gate:
  // Wait for incoming layer to reach readyState >= 3 & paint its first frame before flipping opacity to 1
  const desiredJailaLayer: JailaOverlayLayer = activeEasterEgg
    ? 'easterEgg'
    : jailaExpression !== 'none'
      ? jailaExpression
      : fsmState === 'LISTENING'
        ? 'listening'
        : fsmState === 'SPEAKING' || isLiveAudioActive
          ? 'speaking'
          : fsmState === 'THINKING'
            ? isDeepThinking
              ? 'thinkDeep'
              : 'thinking'
            : smilePhase === 'smiling' || idleMicroLifeActive
              ? 'smile'
              : 'idle';

  useEffect(() => {
    if (skinMode !== 'female') {
      setPaintedLayer('idle');
      return;
    }

    if (desiredJailaLayer === 'idle') {
      setPaintedLayer('idle');
      return;
    }

    const layerRefMap: Record<Exclude<JailaOverlayLayer, 'idle'>, HTMLVideoElement | null> = {
      thinking: thinkingVideoRef.current,
      thinkDeep: thinkDeepVideoRef.current,
      listening: listeningVideoRef.current,
      speaking: speakingVideoRef.current,
      bargein: bargeinVideoRef.current,
      smile: smileVideoRef.current,
      surprise: surpriseVideoRef.current,
      empathy: empathyVideoRef.current,
      laugh: laughVideoRef.current,
      easterEgg: easterEggVideoRef.current,
    };

    const targetEl = layerRefMap[desiredJailaLayer];
    let cancelled = false;
    const cancelGate = revealWhenPainted(targetEl, () => {
      if (!cancelled) {
        setPaintedLayer(desiredJailaLayer);
      }
    });

    return () => {
      cancelled = true;
      cancelGate();
    };
  }, [skinMode, desiredJailaLayer, activeEasterEgg?.videoSrc]);

  // JAY-RIO Avatar Stage Layer Resolution, Playback, and Zero-Glitch Frame-Paint Gate
  const desiredJayRioLayer: JayRioOverlayLayer = jayRioAuditionState
    ? jayRioAuditionState
    : jayRioIntroActive
      ? 'intro'
      : fsmState === 'LISTENING'
        ? 'listening'
        : fsmState === 'SPEAKING' || isLiveAudioActive
          ? opMode === 'Short & Punchy'
            ? 'speakingDirect'
            : 'speaking'
          : 'idle';

  useEffect(() => {
    if (skinMode !== 'real') return;

    const idleVideo = jayRioIdleVideoRef.current;
    if (idleVideo && idleVideo.paused) {
      idleVideo.play().catch(() => {});
    }

    const introVideo = jayRioIntroVideoRef.current;
    const listeningVideo = jayRioListeningVideoRef.current;
    const speakingVideo = jayRioSpeakingVideoRef.current;
    const speakingDirectVideo = jayRioSpeakingDirectVideoRef.current;

    if (desiredJayRioLayer === 'intro') {
      if (introVideo) {
        introVideo.muted = false;
        introVideo.volume = ttsVolume;
        try {
          introVideo.currentTime = 0;
          const playPromise = introVideo.play();
          if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch(() => {
              // Autoplay-policy fallback: retry muted so intro animation still plays cleanly without console error
              introVideo.muted = true;
              introVideo.play().catch(() => {
                setJayRioIntroActive(false);
                setJayRioAuditionState((prev) => (prev === 'intro' ? null : prev));
              });
            });
          }
        } catch {
          setJayRioIntroActive(false);
        }
      }
      resetVideoElement(listeningVideo);
      resetVideoElement(speakingVideo);
      resetVideoElement(speakingDirectVideo);
    } else if (desiredJayRioLayer === 'listening') {
      resetVideoElement(introVideo);
      if (listeningVideo) listeningVideo.play().catch(() => {});
      resetVideoElement(speakingVideo);
      resetVideoElement(speakingDirectVideo);
    } else if (desiredJayRioLayer === 'speaking') {
      resetVideoElement(introVideo);
      resetVideoElement(listeningVideo);
      if (speakingVideo) speakingVideo.play().catch(() => {});
      resetVideoElement(speakingDirectVideo);
    } else if (desiredJayRioLayer === 'speakingDirect') {
      resetVideoElement(introVideo);
      resetVideoElement(listeningVideo);
      resetVideoElement(speakingVideo);
      if (speakingDirectVideo) speakingDirectVideo.play().catch(() => {});
    } else {
      resetVideoElement(introVideo);
      resetVideoElement(listeningVideo);
      resetVideoElement(speakingVideo);
      resetVideoElement(speakingDirectVideo);
    }
  }, [skinMode, desiredJayRioLayer]);

  useEffect(() => {
    if (skinMode !== 'real') {
      setJayRioPaintedLayer('idle');
      return;
    }

    if (desiredJayRioLayer === 'idle') {
      setJayRioPaintedLayer('idle');
      return;
    }

    const jayRioRefMap: Record<Exclude<JayRioOverlayLayer, 'idle'>, HTMLVideoElement | null> = {
      intro: jayRioIntroVideoRef.current,
      listening: jayRioListeningVideoRef.current,
      speaking: jayRioSpeakingVideoRef.current,
      speakingDirect: jayRioSpeakingDirectVideoRef.current,
    };

    const targetEl = jayRioRefMap[desiredJayRioLayer];
    let cancelled = false;
    const cancelGate = revealWhenPainted(targetEl, () => {
      if (!cancelled) {
        setJayRioPaintedLayer(desiredJayRioLayer);
      }
    });

    return () => {
      cancelled = true;
      cancelGate();
    };
  }, [skinMode, desiredJayRioLayer]);

  useEffect(() => {
    const introVideo = jayRioIntroVideoRef.current;
    if (introVideo) {
      introVideo.volume = ttsVolume;
    }
  }, [ttsVolume]);

  // Tier 2 Intra-Day Return Governance (visibilitychange / pageshow after >= 15 min away, mutually exclusive with Tier 1)
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;

    const handleHidden = () => {
      stopSpeechRecognition(true);
      if (lastHiddenAtRef.current === null) {
        lastHiddenAtRef.current = Date.now();
      }
    };

    const handleVisibleReturn = () => {
      if (document.visibilityState === 'hidden') {
        handleHidden();
        return;
      }
      if (lastHiddenAtRef.current === null) return;
      const awayDurationMs = Date.now() - lastHiddenAtRef.current;
      lastHiddenAtRef.current = null;

      const returnDecision = claimIntraDayReturnGreeting(awayDurationMs);
      if (!returnDecision.triggered) return;

      const lang = resolveLanguage(selectedLangRef.current);
      const vaultEntry =
        JAI_GREETINGS_VAULT[returnDecision.greetingIndex % JAI_GREETINGS_VAULT.length];
      if (!vaultEntry) return;

      const greetingText = vaultEntry.translations[lang] || vaultEntry.text;
      const msgId = `return-msg-${Date.now()}`;
      const returnMsg: ChatMessage = {
        id: msgId,
        sender: 'jai',
        tier: 'Tier 2 · Intra-Day Return',
        text: greetingText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, returnMsg]);
      setTranscriptLine(`"${greetingText}"`);

      if (
        fsmStateRef.current === 'IDLE' &&
        !isRecordingRef.current &&
        !activeEasterEggRef.current &&
        !isLiveVoiceOpenRef.current
      ) {
        speakAutonomousResponseRef.current(greetingText, msgId);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        handleHidden();
      } else if (document.visibilityState === 'visible') {
        handleVisibleReturn();
      }
    };

    const onPageHide = () => handleHidden();
    const onPageShow = () => handleVisibleReturn();

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, []);

  useEffect(() => {
    const eggVideo = easterEggVideoRef.current;
    if (eggVideo) {
      eggVideo.volume = ttsVolume;
    }
  }, [ttsVolume]);

  // Daily Executive Video Intro Gate: plays one-shot executive clip only on first visit of the day;
  // same-day return visits skip the video layer and use the 48-greeting shuffle bag.
  useEffect(() => {
    if (skinMode !== 'female' || executiveIntroConsumedRef.current) return;
    executiveIntroConsumedRef.current = true;
    const sessionGreeting = getInitialSessionGreeting();
    if (sessionGreeting.mode === 'executive-video') {
      const { clip } = sessionGreeting;
      triggerEasterEgg({
        id: clip.id,
        name: clip.label,
        videoSrc: clip.src,
        preserveAudio: clip.preserveAudio,
        triggers: [],
      });
    }
  }, [skinMode]);

  // DEV-only Morning Intro Video Audition Bar mount (zero production footprint)
  const playMorningIntroClip = (clip: JailaIntroClip): Promise<void> => {
    resolvePendingIntroAudition();
    stopSpeechRecognition(true);
    isIntroAuditionActiveRef.current = true;
    return new Promise<void>((resolve) => {
      introAuditionResolverRef.current = resolve;
      triggerEasterEgg({
        id: clip.id,
        name: clip.label,
        videoSrc: clip.src,
        preserveAudio: true,
        triggers: [],
      });
    });
  };

  const stopMorningIntroAudition = () => {
    isIntroAuditionActiveRef.current = false;
    stopActiveEasterEgg();
    geminiLiveVoice.stop();
    liveAudioActiveRef.current = false;
    setIsLiveAudioActive(false);
    applyLiveAudioPulse(0);
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speechSynthesis cancel errors
      }
    }
    clearWatchdog();
    currentChunksRef.current = [];
    setIsDeepThinking(false);
    resetVideoElement(thinkDeepVideoRef.current);
    setJayRioAuditionState(null);
    setJayRioIntroActive(false);
    resetVideoElement(jayRioIntroVideoRef.current);
    resetVideoElement(jayRioListeningVideoRef.current);
    resetVideoElement(jayRioSpeakingVideoRef.current);
    resetVideoElement(jayRioSpeakingDirectVideoRef.current);
    fsmStateRef.current = 'IDLE';
    setFsmState('IDLE');
    startEqVisualizer(false);
    setTranscriptLine('"Sovereign J-Mandala Vault Active. Standing By..."');
    resolvePendingIntroAudition();
    scheduleHandsFreeRelisten();
  };

  const playMorningIntroClipRef = useRef(playMorningIntroClip);
  playMorningIntroClipRef.current = playMorningIntroClip;
  const stopMorningIntroAuditionRef = useRef(stopMorningIntroAudition);
  stopMorningIntroAuditionRef.current = stopMorningIntroAudition;

  // Secret Dev Dock keyboard shortcut: Ctrl+Shift+D (Windows/Linux) or Cmd+Shift+D (macOS)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isDevDockHotkey(e)) {
        e.preventDefault();
        setShowDevDock((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Close Poetic Sparks popover on outside click
  useEffect(() => {
    if (!isSparksPickerOpen || typeof document === 'undefined') return;
    const handlePointerDown = (e: MouseEvent) => {
      if (sparksPickerRef.current && !sparksPickerRef.current.contains(e.target as Node)) {
        setIsSparksPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [isSparksPickerOpen]);

  const handleAuditionMorningIntros = async () => {
    const runId = ++devAuditionRunIdRef.current;
    setIsDevAuditionRunning(true);
    try {
      for (let i = 0; i < JAILA_INTRO_CLIPS.length; i++) {
        if (runId !== devAuditionRunIdRef.current) break;
        const clip = JAILA_INTRO_CLIPS[i];
        setDevAuditionStatus(`Playing ${i + 1}/${JAILA_INTRO_CLIPS.length}: ${clip.label}`);
        await playMorningIntroClipRef.current(clip);
        if (runId !== devAuditionRunIdRef.current) break;
        if (i < JAILA_INTRO_CLIPS.length - 1) {
          await new Promise((res) => window.setTimeout(res, 220));
        }
      }
      if (runId === devAuditionRunIdRef.current) {
        stopMorningIntroAuditionRef.current();
        setDevAuditionStatus(`Audition complete (${JAILA_INTRO_CLIPS.length}/${JAILA_INTRO_CLIPS.length})`);
      }
    } catch (err) {
      if (runId === devAuditionRunIdRef.current) {
        stopMorningIntroAuditionRef.current();
        setDevAuditionStatus(`Audition halted: ${err instanceof Error ? err.message : String(err)}`);
      }
    } finally {
      if (runId === devAuditionRunIdRef.current) {
        setIsDevAuditionRunning(false);
      }
    }
  };

  const handleResetDevDailyGate = () => {
    resetDailyExecutiveGate();
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(MASTER_BOOT_DATE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
    cachedSessionGreeting = null;
    executiveIntroConsumedRef.current = false;
    setDevAuditionStatus('Daily gate reset — refresh to trigger morning boot.');
  };

  const handleAuditionThinkDeep = () => {
    devAuditionRunIdRef.current += 1;
    setIsDevAuditionRunning(false);
    isIntroAuditionActiveRef.current = false;
    stopActiveEasterEgg();
    resolvePendingIntroAudition();
    stopSpeechRecognition(true);
    geminiLiveVoice.stop();
    liveAudioActiveRef.current = false;
    setIsLiveAudioActive(false);
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speechSynthesis cancel errors
      }
    }
    clearWatchdog();
    currentChunksRef.current = [];
    resolveThinkLock();
    updateJailaExpression('none');
    setJayRioAuditionState(null);
    jayRioIntroActiveRef.current = false;
    setJayRioIntroActive(false);
    setSkinMode('female');
    setIsDeepThinking(true);
    fsmStateRef.current = 'THINKING';
    setFsmState('THINKING');
    startEqVisualizer(true);
    setTranscriptLine('"Deep neural synthesis engaged..."');
    setDevAuditionStatus('Auditioning: Think Deep (jaila-think-deep.mp4)');
  };

  const handleAuditionJayRio = (target: JayRioOverlayLayer) => {
    devAuditionRunIdRef.current += 1;
    setIsDevAuditionRunning(false);
    isIntroAuditionActiveRef.current = false;
    stopActiveEasterEgg();
    resolvePendingIntroAudition();
    stopSpeechRecognition(true);
    geminiLiveVoice.stop();
    liveAudioActiveRef.current = false;
    setIsLiveAudioActive(false);
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speechSynthesis cancel errors
      }
    }
    clearWatchdog();
    currentChunksRef.current = [];
    resolveThinkLock();
    updateJailaExpression('none');
    setIsDeepThinking(false);
    setSkinMode('real');
    jayRioIntroActiveRef.current = target === 'intro';
    setJayRioIntroActive(target === 'intro');
    setJayRioAuditionState(target);

    const nextFsm: FsmState =
      target === 'listening'
        ? 'LISTENING'
        : target === 'speaking' || target === 'speakingDirect'
          ? 'SPEAKING'
          : 'IDLE';
    fsmStateRef.current = nextFsm;
    setFsmState(nextFsm);
    startEqVisualizer(target === 'speaking' || target === 'speakingDirect' || target === 'listening');

    const labelMap: Record<JayRioOverlayLayer, string> = {
      idle: 'Idle (jay-rio-idle.mp4)',
      intro: 'Intro (jay-rio-intro.mp4)',
      listening: 'Listening (jay-rio-listening.mp4)',
      speaking: 'Speak (jay-rio-speech-replica.mp4)',
      speakingDirect: 'Speak Direct (jay-rio-speech-replica-direct.mp4)',
    };
    setDevAuditionStatus(`Auditioning JAY-RIO: ${labelMap[target]}`);
  };

  const handleStopDevAudition = () => {
    devAuditionRunIdRef.current += 1;
    stopMorningIntroAuditionRef.current();
    setIsDevAuditionRunning(false);
    setDevAuditionStatus('Audition stopped.');
  };

  const clearHandsFreeTimer = () => {
    if (handsFreeRestartTimerRef.current !== null) {
      window.clearTimeout(handsFreeRestartTimerRef.current);
      handsFreeRestartTimerRef.current = null;
    }
  };

  const clearHandsFreeSilenceTimer = () => {
    if (handsFreeSilenceTimerRef.current !== null) {
      window.clearTimeout(handsFreeSilenceTimerRef.current);
      handsFreeSilenceTimerRef.current = null;
    }
  };

  const stopSpeechRecognition = (abort = false) => {
    clearHandsFreeSilenceTimer();
    clearHandsFreeTimer();
    recognitionSessionIdRef.current += 1;

    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      try {
        rec.onstart = null;
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        if (abort && typeof rec.abort === 'function') {
          rec.abort();
        } else {
          rec.stop();
        }
      } catch {
        // Ignore stop/abort errors on already-ended sessions
      }
    }
    if (micStreamRef.current) {
      try {
        micStreamRef.current.getTracks().forEach((track) => track.stop());
      } catch {
        // Ignore media track stop errors
      }
      micStreamRef.current = null;
    }
    isRecordingRef.current = false;
    setIsMicListening(false);
  };

  const scheduleHandsFreeRelisten = () => {
    clearHandsFreeTimer();
    if (!handsFreeModeRef.current || typeof window === 'undefined') return;
    handsFreeRestartTimerRef.current = window.setTimeout(() => {
      handsFreeRestartTimerRef.current = null;
      if (
        handsFreeModeRef.current &&
        !isRecordingRef.current &&
        !activeEasterEggRef.current &&
        !isIntroAuditionActiveRef.current &&
        !liveAudioActiveRef.current &&
        fsmStateRef.current !== 'THINKING' &&
        fsmStateRef.current !== 'SPEAKING'
      ) {
        startSpeechRecognitionRef.current();
      }
    }, 280);
  };

  useEffect(() => {
    return () => {
      stopSpeechRecognition(true);
      resolvePendingIntroAudition();
      resolveThinkLock();
      clearThoughtStreamTimer();
      cancelEndOfReplySmile();
    };
  }, []);

  // 7. Speech Recognition with Interim Streaming, Preview Iframe Fallback & Echo-Safe Hands-Free Loop
  const startSpeechRecognition = () => {
    clearHandsFreeTimer();
    clearHandsFreeSilenceTimer();
    // Immediately cancel any active end-of-reply smile or idle micro-life timers on mic activation
    cancelEndOfReplySmile();

    if (activeEasterEggRef.current) {
      isIntroAuditionActiveRef.current = false;
      stopActiveEasterEgg();
      resolvePendingIntroAudition();
    }
    jayRioIntroActiveRef.current = false;
    setJayRioIntroActive(false);
    setJayRioAuditionState(null);
    resolveThinkLock();

    // MUTUAL EXCLUSION & BARGE-IN: If speaking or paused, immediately cancel Gemini Live audio & browser speech, clear timers, trigger barge-in one-shot, and transition to listening
    if (
      fsmStateRef.current === 'SPEAKING' ||
      liveAudioActiveRef.current ||
      speechPlaybackStatusRef.current !== 'idle'
    ) {
      geminiLiveVoice.stop();
      liveAudioActiveRef.current = false;
      setIsLiveAudioActive(false);
      applyLiveAudioPulse(0);
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore speechSynthesis cancel errors
        }
      }
      clearWatchdog();
      currentChunksRef.current = [];
      resetSpeechPlaybackState();
      startEqVisualizer(false);
      if (skinMode === 'female') {
        triggerJailaExpression('bargein');
      }
    }

    const SpeechRec =
      typeof window !== 'undefined'
        ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
        : null;
    if (!SpeechRec) {
      const hint = 'Mic blocked in preview iframe — open preview in new tab to test voice';
      setMicStatusHint(hint);
      setTranscriptLine(`"${hint}"`);
      handsFreeModeRef.current = false;
      setHandsFreeMode(false);
      setIsMicListening(false);
      isRecordingRef.current = false;
      return;
    }

    // Clean up any stale recognition handle before starting a fresh turn
    if (recognitionRef.current) {
      stopSpeechRecognition(true);
    }

    const sessionId = ++recognitionSessionIdRef.current;
    const basePrompt = handsFreeModeRef.current ? '' : promptTextRef.current.trim();
    let latestSpokenText = '';
    let dispatchedInSession = false;

    const dispatchHandsFreeTurn = (textToDispatch: string) => {
      if (dispatchedInSession || sessionId !== recognitionSessionIdRef.current) return;
      const cleaned = textToDispatch.trim();
      if (!cleaned) return;
      dispatchedInSession = true;
      stopSpeechRecognition(true);
      handleSendQueryRef.current(cleaned);
    };

    try {
      const rec = new SpeechRec();
      rec.continuous = false;
      rec.interimResults = true;
      rec.lang = selectedLang === 'es' ? 'es-ES' : selectedLang === 'la' ? 'it-IT' : 'en-US';

      rec.onstart = () => {
        if (sessionId !== recognitionSessionIdRef.current) return;
        isRecordingRef.current = true;
        setIsMicListening(true);
        setMicStatusHint(null);
        fsmStateRef.current = 'LISTENING';
        setFsmState('LISTENING');
        setTranscriptLine(
          handsFreeModeRef.current
            ? '"Hands-Free loop active. Listening..."'
            : '"Audio channel open. Listening..."'
        );
        startEqVisualizer(true);
      };

      rec.onresult = (evt: any) => {
        if (sessionId !== recognitionSessionIdRef.current || dispatchedInSession) return;
        let finalPart = '';
        let interimPart = '';
        let hasFinal = false;

        const results = evt?.results;
        if (results) {
          for (let i = 0; i < results.length; i++) {
            const seg = results[i];
            const piece = (seg?.[0]?.transcript || '').trim();
            if (!piece) continue;
            if (seg.isFinal) {
              hasFinal = true;
              finalPart = finalPart ? `${finalPart} ${piece}` : piece;
            } else {
              interimPart = interimPart ? `${interimPart} ${piece}` : piece;
            }
          }
        }

        const combined = [finalPart, interimPart].filter(Boolean).join(' ').trim();
        if (!combined) return;

        latestSpokenText = combined;
        setTranscriptLine(`"${combined}"`);

        if (handsFreeModeRef.current) {
          setPromptText(combined);
          clearHandsFreeSilenceTimer();
          if (hasFinal && finalPart.trim()) {
            dispatchHandsFreeTurn(finalPart);
          } else {
            handsFreeSilenceTimerRef.current = window.setTimeout(() => {
              handsFreeSilenceTimerRef.current = null;
              if (handsFreeModeRef.current && latestSpokenText.trim()) {
                dispatchHandsFreeTurn(latestSpokenText);
              }
            }, 1500);
          }
        } else {
          setPromptText(basePrompt ? `${basePrompt} ${combined}` : combined);
        }
      };

      rec.onerror = (evt: any) => {
        if (sessionId !== recognitionSessionIdRef.current) return;
        clearHandsFreeSilenceTimer();
        isRecordingRef.current = false;
        setIsMicListening(false);

        const errCode = evt?.error;
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          const hint = 'Mic blocked in preview iframe — open preview in new tab to test voice';
          setMicStatusHint(hint);
          setTranscriptLine(`"${hint}"`);
          handsFreeModeRef.current = false;
          setHandsFreeMode(false);
          fsmStateRef.current = 'IDLE';
          setFsmState('IDLE');
          startEqVisualizer(false);
          return;
        }

        if (errCode === 'aborted') {
          return;
        }

        if (errCode !== 'no-speech' || !handsFreeModeRef.current) {
          fsmStateRef.current = 'IDLE';
          setFsmState('IDLE');
          startEqVisualizer(false);
        }
      };

      rec.onend = () => {
        if (sessionId !== recognitionSessionIdRef.current) return;
        clearHandsFreeSilenceTimer();
        recognitionRef.current = null;
        isRecordingRef.current = false;
        setIsMicListening(false);

        if (dispatchedInSession) {
          return;
        }

        if (handsFreeModeRef.current && latestSpokenText.trim()) {
          dispatchHandsFreeTurn(latestSpokenText);
          return;
        }

        if (fsmStateRef.current === 'LISTENING') {
          fsmStateRef.current = 'IDLE';
          setFsmState('IDLE');
          startEqVisualizer(false);
        }

        if (handsFreeModeRef.current) {
          scheduleHandsFreeRelisten();
        }
      };

      recognitionRef.current = rec;
      rec.start();
    } catch (err) {
      console.warn('Recognition start failed:', err);
      const hint = 'Mic blocked in preview iframe — open preview in new tab to test voice';
      setMicStatusHint(hint);
      setTranscriptLine(`"${hint}"`);
      handsFreeModeRef.current = false;
      setHandsFreeMode(false);
      isRecordingRef.current = false;
      setIsMicListening(false);
      fsmStateRef.current = 'IDLE';
      setFsmState('IDLE');
      startEqVisualizer(false);
    }
  };
  startSpeechRecognitionRef.current = startSpeechRecognition;

  const toggleMicrophone = () => {
    unlockAudioOnGesture();
    triggerHaptic('light');
    if (isRecordingRef.current) {
      stopSpeechRecognition(true);
      if (isPoseLockActiveRef.current) {
        resolveThinkLock();
      }
      if (handsFreeModeRef.current) {
        handsFreeModeRef.current = false;
        setHandsFreeMode(false);
      }
      fsmStateRef.current = 'IDLE';
      setFsmState('IDLE');
      startEqVisualizer(false);
      return;
    }

    startSpeechRecognition();
  };

  const toggleHandsFree = () => {
    unlockAudioOnGesture();
    triggerHaptic('light');
    const next = !handsFreeModeRef.current;
    handsFreeModeRef.current = next;
    setHandsFreeMode(next);
    clearHandsFreeTimer();
    clearHandsFreeSilenceTimer();

    if (next) {
      setMicStatusHint(null);
      if (!isRecordingRef.current) {
        startSpeechRecognition();
      }
    } else {
      stopSpeechRecognition(true);
      if (fsmStateRef.current === 'LISTENING') {
        fsmStateRef.current = 'IDLE';
        setFsmState('IDLE');
        startEqVisualizer(false);
      }
    }
  };

  // 8. Main Query Dispatch
  const handleSendQuery = async (overrideQuery?: string) => {
    unlockAudioOnGesture();
    const query = (typeof overrideQuery === 'string' ? overrideQuery : promptText).trim();
    if (!query) return;
    triggerHaptic('success');

    // Echo-safe: immediately pause/stop SpeechRecognition & clear any active smile timers
    stopSpeechRecognition(true);
    cancelEndOfReplySmile();

    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      sender: 'user',
      text: query,
      tier: 'User Stream',
      timestamp: timeStr
    };

    setMessages(prev => [...prev, userMsg]);
    if (currentUser) {
      saveChatMessage(currentUser.uid, userMsg);
    }

    setPromptText('');

    // Pre-API Safety Gate (SSOT Behavioral Constitution — intercepts crisis & harm before /api/gemini)
    const safetyResult = evaluateSafetyGate(query);
    if (safetyResult.intercepted) {
      const safetyMsgId = `msg-${Date.now() + 1}`;
      const safetyMsg: ChatMessage = {
        id: safetyMsgId,
        sender: 'jai',
        text: safetyResult.message,
        tier: safetyResult.category === 'crisis_self_harm' ? 'Crisis Support · 988' : 'Safety Boundary',
        timestamp: timeStr,
      };
      if (safetyResult.category === 'crisis_self_harm' && safetyResult.resources?.length) {
        setCrisisResourcesByMsgId((prev) => ({
          ...prev,
          [safetyMsgId]: safetyResult.resources!,
        }));
      }
      setMessages((prev) => [...prev, safetyMsg]);
      if (currentUser) {
        saveChatMessage(currentUser.uid, safetyMsg);
      }
      setTranscriptLine(
        safetyResult.category === 'crisis_self_harm'
          ? '"Support is available 24/7 — Call or text 988, or text HOME to 741741."'
          : `"${safetyResult.message}"`
      );
      return;
    }

    // 0. Centralized Easter Eggs Registry (Birthday Bash, Juggling Party Trick, etc.)
    const matchedEgg = matchEasterEgg(query);
    if (matchedEgg) {
      triggerEasterEgg(matchedEgg);
      // When preserveAudio is true, let JAILA's native video audio play unobstructed with zero status announcements
      if (!matchedEgg.preserveAudio) {
        const eggMsg: ChatMessage = {
          id: `msg-${Date.now() + 1}`,
          sender: 'jai',
          text: `✨ ${matchedEgg.name}`,
          tier: 'Easter Egg · JAILA',
          timestamp: timeStr
        };
        setMessages(prev => [...prev, eggMsg]);
        if (currentUser) {
          saveChatMessage(currentUser.uid, eggMsg);
        }
      }
      return;
    }

    // If an Easter Egg was previously playing and user sends a new normal query, settle it cleanly
    if (activeEasterEggRef.current) {
      stopActiveEasterEgg();
    }

    // Detect barge-in, empathy, surprise, micro-laugh, or warm smile for JAILA expressions
    const isBargeInInterrupt =
      fsmState === 'SPEAKING' ||
      isLiveAudioActive ||
      speechPlaybackStatusRef.current !== 'idle' ||
      matchesBargeInInterjection(query);
    if (isBargeInInterrupt) {
      resolveThinkLock();
      geminiLiveVoice.stop();
      liveAudioActiveRef.current = false;
      setIsLiveAudioActive(false);
      applyLiveAudioPulse(0);
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
      clearWatchdog();
      currentChunksRef.current = [];
      resetSpeechPlaybackState();
      if (skinMode === 'female') {
        triggerJailaExpression('bargein');
      }
    } else if (skinMode === 'female') {
      if (matchesEmpathy(query)) {
        triggerJailaExpression('empathy');
      } else if (matchesSurprise(query)) {
        triggerJailaExpression('surprise');
      } else if (matchesLaugh(query)) {
        triggerJailaExpression('laugh');
      } else if (matchesPositiveFeedback(query)) {
        triggerJailaExpression('smile');
      }
    }

    const preserveJayRioIntroLock =
      skinMode === 'real' && jayRioIntroActiveRef.current && isPoseLockActiveRef.current;
    if (!preserveJayRioIntroLock) {
      jayRioIntroActiveRef.current = false;
      setJayRioIntroActive(false);
    }
    setJayRioAuditionState(null);

    // Center-Stage Paced Thought Stream (3 complexity tiers, running in parallel with actual resolution & pose gate)
    const runId = ++thoughtRunGenRef.current;
    const pacingPlan = classifyThoughtStreamPacing(query);
    const shouldThinkDeepNow = isDeepThinkingQuery(query);
    isDeepThinkingRef.current = shouldThinkDeepNow;
    setIsDeepThinking(shouldThinkDeepNow);

    // Universal Pose-Lock Promise Gate:
    // Bypass immediately for JAI Mandala (neutral) or when the target persona <video> is paused/blocked;
    // otherwise wait for the active pose video's onEnded (capped at POSE_LOCK_SAFETY_TIMEOUT_MS = 3500ms).
    const activeTargetVideo =
      skinMode === 'female'
        ? (shouldThinkDeepNow ? thinkDeepVideoRef.current : thinkingVideoRef.current)
        : skinMode === 'real'
          ? (preserveJayRioIntroLock ? jayRioIntroVideoRef.current : jayRioIdleVideoRef.current)
          : null;
    const isTargetVideoBlocked =
      !activeTargetVideo || activeTargetVideo.paused || activeTargetVideo.readyState < 2;

    if (skinMode === 'neutral' || isTargetVideoBlocked) {
      resolveThinkLock();
    }

    const thinkLockPromise =
      skinMode === 'neutral' || isTargetVideoBlocked
        ? Promise.resolve()
        : preserveJayRioIntroLock
          ? thinkLockPromiseRef.current
          : acquireThinkLock(POSE_LOCK_SAFETY_TIMEOUT_MS);

    fsmStateRef.current = 'THINKING';
    setFsmState('THINKING');
    startEqVisualizer(true);

    const startedAt = Date.now();
    clearThoughtStreamTimer();
    setActiveThoughtStream({
      runId,
      query,
      plan: pacingPlan,
      activeStepIndex: 0,
      elapsedMs: 0,
    });

    thoughtTimerRef.current = window.setInterval(() => {
      if (thoughtRunGenRef.current !== runId) {
        clearThoughtStreamTimer();
        return;
      }
      const elapsedMs = Date.now() - startedAt;
      const progress = Math.min(0.99, elapsedMs / Math.max(1, pacingPlan.targetMs));
      const activeStepIndex = Math.min(
        pacingPlan.steps.length - 1,
        Math.floor(progress * pacingPlan.steps.length)
      );
      setActiveThoughtStream((prev) =>
        prev && prev.runId === runId
          ? { ...prev, elapsedMs, activeStepIndex }
          : prev
      );
    }, 100);

    const resolveQueryPayload = async (): Promise<{ text: string; tier: string }> => {
      // 1. Check Dictionary / Lexicon query pattern
      const defMatch = query.toLowerCase().match(/(?:define|definition of|what does|meaning of|jai lexicon)\s+([a-z\s-]+)/i);
      if (defMatch && defMatch[1]) {
        const word = defMatch[1].trim();
        const dictRes = await resolveDictionaryQuery(word);
        return { text: dictRes, tier: "Tier 1: Sovereign Lexicon" };
      }

      // 2. Check Local Math & History Vault
      const tier1 = processTier1Offline(query);
      if (tier1) {
        const isMath = tier1.startsWith("The answer is");
        return {
          text: tier1,
          tier: isMath ? "Tier 1: Local Math.js" : "Tier 1: Local History Vault",
        };
      }

      // 3. WebGPU Llama 3 or Forced Offline Mode
      if ((window as any).JAI_LLAMA3_ENGINE || !navigator.onLine || opMode !== "cloud") {
        setTranscriptLine('"Offline compute engaged..."');
        const localRes = await executeJAIQuery(query);
        return {
          text: localRes,
          tier: (window as any).JAI_LLAMA3_ENGINE ? "Tier 2: Llama 3 WebGPU" : "Tier 2: Offline NLP",
        };
      }

      // 4. Cloud Gemini Endpoint
      setTranscriptLine('"Consulting Cognitive Core (Cloud API)..."');
      try {
        const promptWithClockContext = `${getLiveClockContext()}\n\n${query}`;
        const res = await fetch('/api/gemini', {
          method: 'POST',
          headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            prompt: promptWithClockContext,
            mode: opMode,
            persona: skinMode === 'neutral' ? 'jai' : 'jaila',
            imageBase64: capturedOcularFrame || undefined,
          }),
        });

        const data = await res.json();
        if (!res.ok || data.error) {
          throw new Error(data.error || 'Cloud inference failed');
        }

        return { text: data.text, tier: "Tier 3: Cloud Gemini" };
      } catch (err: any) {
        console.warn("Cloud fallback triggered:", err);
        const fallback = await executeJAIQuery(query);
        return { text: fallback, tier: "Tier 2: Sovereign Fallback" };
      }
    };

    const pacingDelay = new Promise<void>((resolve) => {
      window.setTimeout(resolve, pacingPlan.targetMs);
    });

    const [resolved] = await Promise.all([resolveQueryPayload(), pacingDelay, thinkLockPromise]);

    // Release any remaining pose lock before rendering the reply and firing TTS
    resolveThinkLock();

    if (thoughtRunGenRef.current !== runId) {
      return;
    }

    clearThoughtStreamTimer();
    const totalElapsedMs = Date.now() - startedAt;
    setActiveThoughtStream(null);

    const completedTrace: CompletedThoughtTrace = {
      tier: pacingPlan.tier,
      tierLabel: pacingPlan.tierLabel,
      durationMs: totalElapsedMs,
      steps: pacingPlan.steps,
    };

    dispatchJaiResponse(resolved.text, resolved.tier, query, completedTrace);
  };

  const dispatchJaiResponse = (
    text: string,
    tier: string,
    userPrompt = '',
    completedTrace?: CompletedThoughtTrace
  ) => {
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const formattedText = appendMedicalDisclaimerIfNeeded(userPrompt, text);
    const msgId = `msg-${Date.now()}`;
    const jaiMsg: ChatMessage = {
      id: msgId,
      sender: 'jai',
      text: formattedText,
      tier,
      timestamp: timeStr
    };
    setMessages(prev => [...prev, jaiMsg]);
    if (completedTrace) {
      setThoughtTraces((prev) => ({ ...prev, [msgId]: completedTrace }));
    }
    if (currentUser) {
      saveChatMessage(currentUser.uid, jaiMsg);
    }

    // Trigger empathetic, surprised, or micro-laugh reaction from AI response tone if no Easter Egg or expression is active
    if (skinMode === 'female' && !activeEasterEggRef.current && jailaExpressionRef.current === 'none') {
      if (matchesEmpathy(text)) {
        triggerJailaExpression('empathy');
      } else if (matchesSurprise(text)) {
        triggerJailaExpression('surprise');
      } else if (matchesLaugh(text) || opMode === 'Comedic Roast') {
        triggerJailaExpression('laugh');
      }
    }

    speakAutonomousResponse(text, msgId);
  };
  handleSendQueryRef.current = handleSendQuery;

  // 9. Camera Frame Capture
  const captureCameraFrame = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
      if (videoElemRef.current) {
        videoElemRef.current.srcObject = stream;
        await videoElemRef.current.play();

        setTimeout(() => {
          if (!videoElemRef.current || !canvasElemRef.current) return;
          const ctx = canvasElemRef.current.getContext('2d');
          canvasElemRef.current.width = videoElemRef.current.videoWidth || 640;
          canvasElemRef.current.height = videoElemRef.current.videoHeight || 480;
          ctx?.drawImage(videoElemRef.current, 0, 0);

          const base64 = canvasElemRef.current.toDataURL('image/jpeg', 0.85);
          setCapturedOcularFrame(base64);
          stream.getTracks().forEach(t => t.stop());
          setTranscriptLine('"Ocular frame captured into buffer. Ask anything about it."');
        }, 400);
      }
    } catch {
      setTranscriptLine('"Camera unavailable or permission denied."');
    }
  };

  // Injection Callbacks from Forges
  const injectImageToChat = (imageUrl: string, promptUsed: string) => {
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const imgMsg: ChatMessage = {
      id: `img-${Date.now()}`,
      sender: 'jai',
      tier: 'Visual Forge (Nano Banana 2)',
      text: `Synthesized image for: "${promptUsed}"`,
      timestamp: timeStr,
      mediaUrl: imageUrl,
      mediaType: 'image'
    };
    setMessages(prev => [...prev, imgMsg]);
    if (currentUser) saveChatMessage(currentUser.uid, imgMsg);
  };

  const injectVideoToChat = (videoUrl: string, promptUsed: string) => {
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const vidMsg: ChatMessage = {
      id: `vid-${Date.now()}`,
      sender: 'jai',
      tier: 'Motion Forge (Veo 3)',
      text: `Synthesized video motion for: "${promptUsed}"`,
      timestamp: timeStr,
      mediaUrl: videoUrl,
      mediaType: 'video'
    };
    setMessages(prev => [...prev, vidMsg]);
    if (currentUser) saveChatMessage(currentUser.uid, vidMsg);
  };

  const injectAudioToChat = (audioUrl: string, promptUsed: string, lyrics?: string) => {
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const audioMsg: ChatMessage = {
      id: `aud-${Date.now()}`,
      sender: 'jai',
      tier: 'Audio Forge (Lyria 3)',
      text: `Synthesized track for: "${promptUsed}" ${lyrics ? `\nLyrics: "${lyrics}"` : ''}`,
      timestamp: timeStr,
      mediaUrl: audioUrl,
      mediaType: 'audio'
    };
    setMessages(prev => [...prev, audioMsg]);
    if (currentUser) saveChatMessage(currentUser.uid, audioMsg);
  };

  return (
    <div className={`flex flex-col h-screen overflow-hidden ${
      theme === 'dark' ? 'bg-[#03000a] text-slate-100' : theme === 'sepia' ? 'bg-[#1c150c] text-[#f7ede2]' : 'bg-[#f1f5f9] text-[#0f172a]'
    } font-sans relative`}>

      {/* Subtle Blurred Astronomical Cosmos Backdrop */}
      <div
        aria-hidden="true"
        className="jai-cosmos-backdrop fixed inset-0 z-0 pointer-events-none opacity-35"
      />
      
      {/* Hidden ocular nerve video & canvas */}
      <video ref={videoElemRef} className="hidden" autoPlay muted playsInline />
      <canvas ref={canvasElemRef} className="hidden" />

      {/* HEADER */}
      <header className="flex items-center justify-between gap-2 px-3 sm:px-6 py-2.5 pt-[max(0.75rem,env(safe-area-inset-top))] border-b border-cyan-500/25 bg-[#0a081e]/80 z-30">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <div
            onClick={() => {
              if (secretKnockRef.current.registerTap()) {
                setShowDevDock((prev) => !prev);
              }
            }}
            className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-xl bg-gradient-to-tr from-cyan-400 via-indigo-500 to-purple-500 flex items-center justify-center font-black text-black text-lg shadow-[0_0_15px_rgba(0,255,255,0.4)] overflow-hidden cursor-pointer select-none"
          >
            <img 
              src="/assets/jai-mandala.jpg" 
              alt="Jai Logo" 
              className={`w-full h-full object-contain${fsmState === 'THINKING' || Boolean(activeThoughtStream) ? ' jai-thinking-spin' : ''}`}
              onError={(e) => {
                e.currentTarget.style.display = 'none';
                const parent = e.currentTarget.parentElement;
                if (parent) {
                  const span = document.createElement('span');
                  span.innerText = 'J';
                  parent.appendChild(span);
                }
              }}
            />
          </div>
          <div className="min-w-0">
            <h1 className="text-xs sm:text-sm font-extrabold tracking-wide text-cyan-300 leading-tight truncate">
              JAI DIGITAL ASSISTANT <span className="text-[10px] sm:text-xs font-mono text-cyan-200/80">(v6.0)</span>
            </h1>
            <p className="hidden sm:block text-[10px] uppercase tracking-widest text-slate-400 font-mono truncate">
              Thought-Partner &amp; Local-First Neuro-Symbolic Engine
            </p>
          </div>
        </div>

        {/* Action Header Items */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Collapsible Forge Bar Toggle */}
          <button
            type="button"
            aria-expanded={showForgeBar}
            onClick={() => setShowForgeBar((prev) => !prev)}
            className={`shrink-0 flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[10px] sm:text-xs font-mono font-bold transition-all cursor-pointer shadow-xs whitespace-nowrap ${
              showForgeBar
                ? 'border-cyan-400/70 bg-cyan-500/25 text-cyan-100'
                : 'border-cyan-500/35 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300'
            }`}
            title="Toggle Sovereign Forges"
          >
            <Sparkles className="w-3 h-3 shrink-0" />
            <span>Forges</span>
          </button>

          {/* Sovereign Vault Tier Badge / Paywall Trigger */}
          <button
            onClick={() => {
              setPaywallTargetTool(null);
              setIsPaywallOpen(true);
            }}
            className={`shrink-0 flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg border text-[10px] sm:text-xs font-mono font-bold transition-all cursor-pointer shadow-xs whitespace-nowrap ${
              subscriptionTier === 'premium'
                ? 'border-emerald-500/50 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300'
                : 'border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300'
            }`}
            title="View Sovereign Compute Tier & Pass"
          >
            <Zap className={`w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 ${subscriptionTier === 'premium' ? 'text-emerald-400 fill-emerald-400' : 'text-amber-400'}`} />
            <span>{subscriptionTier === 'premium' ? 'VAULT PRO ⚡' : 'FREE SAMPLER'}</span>
          </button>

          {/* Sovereign Profile (Auth Trigger) */}
          <button
            onClick={() => setIsAuthModalOpen(true)}
            className="shrink-0 flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 text-xs font-mono transition-all cursor-pointer shadow-xs"
            title="Sovereign Profile & Firebase Synchronization"
          >
            {currentUser?.photoURL ? (
              <img src={currentUser.photoURL} alt="User" className="w-4 h-4 rounded-full" />
            ) : (
              <User className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">
              {currentUser ? (currentUser.displayName?.split(' ')[0] || 'Profile') : 'Connect Profile'}
            </span>
          </button>

          {/* Settings Drawer Toggle */}
          <button
            onClick={() => setIsDrawerOpen(true)}
            className="shrink-0 p-1.5 sm:p-2 rounded-lg border border-slate-700 bg-slate-900/60 hover:border-cyan-400 text-slate-300 text-xs transition-colors cursor-pointer"
            title="Telemetry & Audio Controls"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* SPLIT CANVAS CONTAINER */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5 p-4 sm:p-5 overflow-hidden z-10 max-w-[1700px] w-full mx-auto">
        
        {/* LEFT STAGE: Visualizer & Action Triggers (5 cols) */}
        <section className="lg:col-span-5 gravitar-glass-hud rounded-2xl p-5 flex flex-col justify-between overflow-y-auto custom-scroll relative">
          
          {/* Top Stage Header: Collapsible 4-Across Forges + Single-Row Mood/Persona Controls */}
          <div className="flex flex-col gap-2 mb-2">
            {/* On-Demand Compact 4-Across Sovereign Toolchain Row */}
            {showForgeBar && (
              <div
                className="grid grid-cols-4 gap-1.5 px-2 py-2 w-full rounded-xl border border-white/10 bg-slate-950/60"
                role="group"
                aria-label="Sovereign Toolchains"
              >
                {([
                  {
                    key: 'liveVoice' as ForgeToolKey,
                    line1: 'Live',
                    line2: 'Voice',
                    title: 'Connect to Gemini Live API',
                    icon: <Radio className="w-3 h-3 mb-0.5 shrink-0 animate-pulse" />,
                    cardClasses: 'border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300',
                  },
                  {
                    key: 'visualForge' as ForgeToolKey,
                    line1: 'Visual',
                    line2: 'Forge',
                    title: 'Generate & Edit Images with Nano Banana 2',
                    icon: <ImageIcon className="w-3 h-3 mb-0.5 shrink-0" />,
                    cardClasses: 'border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20 text-blue-300',
                  },
                  {
                    key: 'motionForge' as ForgeToolKey,
                    line1: 'Motion',
                    line2: 'Forge',
                    title: 'Generate Videos with Veo 3',
                    icon: <Video className="w-3 h-3 mb-0.5 shrink-0" />,
                    cardClasses: 'border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300',
                  },
                  {
                    key: 'audioForge' as ForgeToolKey,
                    line1: 'Audio',
                    line2: 'Forge',
                    title: 'Synthesize Music with Lyria 3',
                    icon: <Music className="w-3 h-3 mb-0.5 shrink-0" />,
                    cardClasses: 'border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20 text-purple-300',
                  },
                ]).map((tool) => {
                  const isPro = subscriptionTier === 'premium';
                  const isFreeAvailable = canUseForge(tool.key);
                  const badgeText = isPro
                    ? 'PRO'
                    : isFreeAvailable
                      ? '1/1 FREE'
                      : `0/1 • ${getDaysUntilReset(tool.key)}D`;
                  const badgeClasses = isPro
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                    : isFreeAvailable
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-amber-500/20 text-amber-300 border-amber-500/40';

                  return (
                    <button
                      key={tool.key}
                      type="button"
                      onClick={() => handleForgeTrigger(tool.key)}
                      title={`${tool.title} (${isPro ? 'Pro · Unlimited' : isFreeAvailable ? '1/1 Free Weekly Pass' : `0/1 · Resets in ${getDaysUntilReset(tool.key)}d`})`}
                      className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-xl border transition-all cursor-pointer shadow-xs active:scale-95 min-w-0 ${tool.cardClasses}`}
                    >
                      {tool.icon}
                      <span className="text-[10px] leading-tight font-bold font-mono text-center">
                        <span className="block">{tool.line1}</span>
                        <span className="block">{tool.line2}</span>
                      </span>
                      <span
                        className={`mt-0.5 text-[7px] leading-none font-mono font-bold px-1 py-0.5 rounded-full border whitespace-nowrap ${badgeClasses}`}
                      >
                        {badgeText}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Single-Row Compact Controls Bar: Backdrop Mood (Left) & Persona Pills (Right) */}
            <div className="flex items-center justify-between gap-2 w-full">
              {/* Compact 3-Option Backdrop Mood Switcher */}
              <div
                className="gravitar-glass-switcher rounded-full p-0.5 flex items-center gap-0.5 shrink-0"
                role="group"
                aria-label="Backdrop Mood Treatment"
              >
                {([
                  { id: 'crisp', label: 'Crisp' },
                  { id: 'soft-focus', label: 'Soft Focus' },
                  { id: 'obsidian', label: 'Obsidian' },
                ] as { id: BackdropMood; label: string }[]).map((item) => {
                  const isMoodActive = backdropMood === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleBackdropMoodChange(item.id)}
                      aria-pressed={isMoodActive}
                      className={`rounded-full px-2 py-0.5 text-[10px] font-mono font-semibold tracking-wide whitespace-nowrap transition-all cursor-pointer ${
                        isMoodActive
                          ? 'bg-white/18 text-cyan-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]'
                          : 'text-slate-300/80 hover:text-white hover:bg-white/8'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              {/* Persona Mode Pills */}
              <div className="flex items-center justify-end gap-1.5 shrink-0">
                {(['neutral', /* 'real', */ 'female'] as SkinMode[]).map((mode) => {
                  const isActive = skinMode === mode;
                  const label = mode === 'neutral' ? 'JAI' : mode === 'real' ? 'JAY-RIO' : 'JAILA';
                  const tintClasses =
                    mode === 'neutral'
                      ? isActive
                        ? 'bg-cyan-500/25 ring-2 ring-cyan-400 text-cyan-50 shadow-[0_0_14px_rgba(34,211,238,0.45)] font-bold'
                        : 'text-cyan-200/80 hover:text-cyan-100'
                      : mode === 'real'
                        ? isActive
                          ? 'bg-rose-500/25 ring-2 ring-rose-400 text-rose-50 shadow-[0_0_14px_rgba(244,63,94,0.45)] font-bold'
                          : 'text-rose-200/80 hover:text-rose-100'
                        : isActive
                          ? 'bg-fuchsia-500/25 ring-2 ring-fuchsia-400 text-fuchsia-50 shadow-[0_0_14px_rgba(217,70,239,0.45)] font-bold'
                          : 'text-fuchsia-200/80 hover:text-fuchsia-100';

                  return (
                    <button
                      key={mode}
                      aria-pressed={isActive}
                      onClick={() => {
                        unlockAudioOnGesture();
                        handlePersonaSwitch(mode);
                      }}
                      className={`gravitar-glass-pill rounded-full px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs font-semibold tracking-wider whitespace-nowrap transition-all cursor-pointer font-mono uppercase ${tintClasses}`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Visualizer Lens Area */}
          <div 
            id="avatar-gesture-card" 
            className="flex-1 min-h-[240px] flex items-center justify-center relative overflow-hidden rounded-2xl gravitar-glass-bezel my-2"
          >
            {/* Unified Nebula Backdrop Stack across JAI, JAY-RIO, and JAILA with GPU Opacity Crossfades */}
            <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none" aria-hidden="true">
              <div
                className={`gravitar-nebula-layer gravitar-nebula-crisp ${
                  backdropMood === 'crisp' ? 'opacity-100' : 'opacity-0'
                }`}
              />
              <div
                className={`gravitar-nebula-layer gravitar-nebula-soft-focus ${
                  backdropMood === 'soft-focus' ? 'opacity-100' : 'opacity-0'
                }`}
              />
              <div
                className={`gravitar-nebula-layer gravitar-nebula-obsidian ${
                  backdropMood === 'obsidian' ? 'opacity-100' : 'opacity-0'
                }`}
              />
              {/* Mode-tuned ambient crossfade veils */}
              <div
                className={`gravitar-mode-veil bg-[radial-gradient(circle_at_center,rgba(34,211,238,0.14),transparent_68%)] ${
                  skinMode === 'neutral' ? 'opacity-100' : 'opacity-0'
                }`}
              />
              <div
                className={`gravitar-mode-veil bg-[radial-gradient(circle_at_center,rgba(244,63,94,0.14),transparent_68%)] ${
                  skinMode === 'real' ? 'opacity-100' : 'opacity-0'
                }`}
              />
              <div
                className={`gravitar-mode-veil bg-[radial-gradient(circle_at_center,rgba(217,70,239,0.14),transparent_68%)] ${
                  skinMode === 'female' ? 'opacity-100' : 'opacity-0'
                }`}
              />
              {/* Subtle radial edge vignette */}
              <div className="gravitar-nebula-vignette" />
            </div>

            {/* MANDALA AVATAR */}
            {skinMode === 'neutral' && (() => {
              const triggerMandalaWake = () => {
                triggerHaptic('light');
                const nextIdx = claimNextShuffledGreeting(48);
                const vaultEntry = JAI_GREETINGS_VAULT[nextIdx % JAI_GREETINGS_VAULT.length];
                const lang = resolveLanguage('auto');
                const greetingText = vaultEntry
                  ? vaultEntry.translations[lang] || vaultEntry.text
                  : getSmartGreeting({ language: 'auto', markDelivered: false }).text;
                setTranscriptLine(`"${greetingText}"`);
                speakAutonomousResponse(greetingText, 'mandala-tap-' + Date.now());
              };
              return (
              <div className="absolute inset-0 z-10 flex items-center justify-center p-2 sm:p-3">
                <div
                  role="button"
                  tabIndex={0}
                  aria-label="Wake JAI Mandala"
                  onClick={triggerMandalaWake}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      triggerMandalaWake();
                    }
                  }}
                  className={`gravitar-mandala-frame cursor-pointer relative flex items-center justify-center transition-transform duration-500 ${
                    fsmState === 'SPEAKING'
                      ? 'scale-[1.04] drop-shadow-[0_0_42px_rgba(0,255,255,0.9)]'
                      : 'scale-100'
                  }`}
                >
                  {/* Proportional Ambient Radial Glow */}
                  <div className={`absolute w-[84%] h-[84%] rounded-full pointer-events-none transition-opacity duration-300 ${
                    fsmState === 'SPEAKING'
                      ? 'bg-cyan-400/25 opacity-100'
                      : 'bg-cyan-400/15 opacity-80'
                  }`} />
                  {/* Outer Dashed Orbiting Ring */}
                  <div className="w-full h-full rounded-full border border-dashed border-cyan-400/80" />
                  {/* Secondary Inverted Orbiting Ring */}
                  <div className="w-[92%] h-[92%] rounded-full border-2 border-fuchsia-500/80 absolute" />
                  {/* Breathing / Pulse Glow Ring */}
                  <div className="w-[86%] h-[86%] rounded-full border border-cyan-300/75 absolute" />

                  {/* Hero Image Logo bound to MANDALA mode */}
                  <div className="absolute inset-0 z-10 flex items-center justify-center">
                    <img
                      id="mandala-hero-logo"
                      src="/assets/jai-mandala.jpg"
                      alt="Jai Hero Image Logo"
                      className={`mandala-hero-img w-[82%] h-[82%] object-contain rounded-full transition-transform duration-150 select-none pointer-events-none ${
                        fsmState === 'SPEAKING' ? 'mandala-hero-speaking' : 'mandala-hero-idle'
                      }`}
                      onError={(e) => {
                        const target = e.currentTarget;
                        target.style.display = 'none';
                        const fallback = target.nextElementSibling as HTMLElement;
                        if (fallback) fallback.style.display = 'flex';
                      }}
                    />
                    {/* Sovereign Offline Fallback */}
                    <div 
                      className="w-[82%] h-[82%] rounded-full bg-gradient-to-tr from-cyan-400 via-indigo-600 to-purple-600 hidden items-center justify-center font-black text-black text-6xl shadow-xl border border-cyan-300/50"
                    >
                      J
                    </div>
                  </div>

                  {/* Viseme Lip-sync Overlay */}
                  <div className={`viseme-overlay absolute inset-0 pointer-events-none rounded-full transition-opacity duration-200 flex items-center justify-center ${
                    fsmState === 'SPEAKING' ? 'opacity-100' : 'opacity-0'
                  }`}>
                    <div className="w-[88%] h-[88%] rounded-full border border-teal-400/55 animate-ping" />
                    <div className="absolute w-[82%] h-[82%] rounded-full bg-cyan-400/20 blur-xl animate-pulse" />
                  </div>
                </div>
              </div>
              );
            })()}

            {/* JAY-RIO AVATAR — Manifest-Synced Multi-Layer Video Stage */}
            {skinMode === 'real' && (() => {
              const isJayRioIntro = desiredJayRioLayer === 'intro';
              const isJayRioListening = desiredJayRioLayer === 'listening';
              const isJayRioSpeaking = desiredJayRioLayer === 'speaking';
              const isJayRioSpeakingDirect = desiredJayRioLayer === 'speakingDirect';

              return (
                <div className="relative z-10 w-full h-full flex items-center justify-center p-3">
                  <div
                    className={`gravitar-halo-frame gravitar-glass-bezel relative aspect-square h-[216px] sm:h-[232px] max-w-full rounded-2xl overflow-hidden transition-all duration-300 flex items-center justify-center ${
                      isJayRioSpeaking || isJayRioSpeakingDirect || isJayRioIntro
                        ? 'ring-1 ring-rose-400/80 shadow-[0_0_32px_rgba(244,63,94,0.45)]'
                        : isJayRioListening
                          ? 'ring-1 ring-cyan-300/85 shadow-[0_0_32px_rgba(34,211,238,0.48)]'
                          : 'ring-1 ring-rose-400/35 shadow-[0_0_22px_rgba(244,63,94,0.22)]'
                    }`}
                  >
                    {/* Layer 1 (Base Poster / Fallback): /avatars/jay-rio/jay-rio.jpg */}
                    <img
                      src={JAY_RIO_MEDIA.poster}
                      alt="JAY-RIO"
                      className="absolute inset-0 w-full h-full object-cover object-center opacity-100 select-none pointer-events-none"
                    />

                    {/* Layer 2 (Idle Motion — muted, loop, playsInline): /avatars/jay-rio/jay-rio-idle.mp4 */}
                    <video
                      ref={jayRioIdleVideoRef}
                      src={JAY_RIO_MEDIA.idle}
                      poster={JAY_RIO_MEDIA.poster}
                      autoPlay
                      loop={!(isPoseLockActive && fsmState === 'THINKING' && !jayRioIntroActive)}
                      muted
                      playsInline
                      preload="auto"
                      onCanPlay={() => setJayRioIdleReady(true)}
                      onPlaying={() => setJayRioIdleReady(true)}
                      onEnded={(e) => {
                        if (isPoseLockActiveRef.current && fsmStateRef.current === 'THINKING' && !jayRioIntroActiveRef.current) {
                          resolveThinkLock();
                        }
                        if (skinMode === 'real') {
                          e.currentTarget.currentTime = 0;
                          e.currentTarget.play().catch(() => {});
                        }
                      }}
                      onError={() => {
                        setJayRioIdleReady(false);
                        if (isPoseLockActiveRef.current && fsmStateRef.current === 'THINKING' && !jayRioIntroActiveRef.current) {
                          resolveThinkLock();
                        }
                      }}
                      className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-[180ms] ease-in-out pointer-events-none ${
                        jayRioIdleReady ? 'opacity-100' : 'opacity-0'
                      }`}
                    />

                    {/* Layer 3 (Listening Motion): /avatars/jay-rio/jay-rio-listening.mp4 */}
                    <video
                      ref={jayRioListeningVideoRef}
                      src={JAY_RIO_MEDIA.listening}
                      poster={JAY_RIO_MEDIA.poster}
                      loop
                      muted
                      playsInline
                      preload="metadata"
                      onCanPlay={() => setJayRioListeningReady(true)}
                      onPlaying={() => setJayRioListeningReady(true)}
                      onError={() => setJayRioListeningReady(false)}
                      className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-[180ms] ease-in-out pointer-events-none ${
                        jayRioListeningReady && isJayRioListening && jayRioPaintedLayer === 'listening'
                          ? 'opacity-100'
                          : 'opacity-0'
                      }`}
                    />

                    {/* Layer 4 (Speaking Motion): /avatars/jay-rio/jay-rio-speech-replica.mp4 */}
                    <video
                      ref={jayRioSpeakingVideoRef}
                      src={JAY_RIO_MEDIA.speaking}
                      poster={JAY_RIO_MEDIA.poster}
                      loop
                      muted
                      playsInline
                      preload="metadata"
                      onCanPlay={() => setJayRioSpeakingReady(true)}
                      onPlaying={() => setJayRioSpeakingReady(true)}
                      onError={() => setJayRioSpeakingReady(false)}
                      className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-[180ms] ease-in-out pointer-events-none ${
                        jayRioSpeakingReady && isJayRioSpeaking && jayRioPaintedLayer === 'speaking'
                          ? 'opacity-100'
                          : 'opacity-0'
                      }`}
                    />

                    {/* Layer 5 (Speak Direct Motion): /avatars/jay-rio/jay-rio-speech-replica-direct.mp4 */}
                    <video
                      ref={jayRioSpeakingDirectVideoRef}
                      src={JAY_RIO_MEDIA.speakingDirect}
                      poster={JAY_RIO_MEDIA.poster}
                      loop
                      muted
                      playsInline
                      preload="metadata"
                      onCanPlay={() => setJayRioSpeakingDirectReady(true)}
                      onPlaying={() => setJayRioSpeakingDirectReady(true)}
                      onError={() => setJayRioSpeakingDirectReady(false)}
                      className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-[180ms] ease-in-out pointer-events-none ${
                        jayRioSpeakingDirectReady && isJayRioSpeakingDirect && jayRioPaintedLayer === 'speakingDirect'
                          ? 'opacity-100'
                          : 'opacity-0'
                      }`}
                    />

                    {/* Layer 6 (Intro Greeting — plays on switch to JAY-RIO, falls back to idle onEnded): /avatars/jay-rio/jay-rio-intro.mp4 */}
                    <video
                      ref={jayRioIntroVideoRef}
                      src={JAY_RIO_MEDIA.intro}
                      poster={JAY_RIO_MEDIA.poster}
                      playsInline
                      preload="metadata"
                      onCanPlay={() => setJayRioIntroReady(true)}
                      onPlaying={() => setJayRioIntroReady(true)}
                      onEnded={() => {
                        jayRioIntroActiveRef.current = false;
                        setJayRioIntroActive(false);
                        setJayRioAuditionState((prev) => (prev === 'intro' ? null : prev));
                        setJayRioPaintedLayer('idle');
                        resolveThinkLock();
                      }}
                      onError={() => {
                        setJayRioIntroReady(false);
                        jayRioIntroActiveRef.current = false;
                        setJayRioIntroActive(false);
                        setJayRioAuditionState((prev) => (prev === 'intro' ? null : prev));
                        setJayRioPaintedLayer('idle');
                        resolveThinkLock();
                      }}
                      className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-[180ms] ease-in-out pointer-events-none ${
                        jayRioIntroReady && isJayRioIntro && jayRioPaintedLayer === 'intro'
                          ? 'opacity-100'
                          : 'opacity-0'
                      }`}
                    />

                    <div
                      className={`pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset transition-opacity duration-500 ${
                        isJayRioSpeaking || isJayRioSpeakingDirect || isJayRioIntro
                          ? 'ring-rose-300/60 opacity-100'
                          : isJayRioListening
                            ? 'ring-cyan-200/70 opacity-100'
                            : 'ring-rose-300/20 opacity-80'
                      }`}
                    />
                  </div>
                </div>
              );
            })()}

            {/* JAILA AVATAR — Zero-Remount Expression & Easter Egg Crossfade Stack with Frame-Paint Gate */}
            {skinMode === 'female' && (() => {
              const isEasterEggActive = Boolean(activeEasterEgg);
              const isBargeinActive = !isEasterEggActive && jailaExpression === 'bargein';
              const isPostReplyOrIdleSmileActive =
                !isEasterEggActive &&
                jailaExpression === 'none' &&
                fsmState === 'IDLE' &&
                !isLiveAudioActive &&
                (smilePhase === 'smiling' || idleMicroLifeActive);
              const isSmileSettling =
                !isEasterEggActive &&
                jailaExpression === 'none' &&
                fsmState === 'IDLE' &&
                !isLiveAudioActive &&
                smilePhase === 'settling' &&
                !idleMicroLifeActive;
              const isSmileActive =
                (!isEasterEggActive && jailaExpression === 'smile') || isPostReplyOrIdleSmileActive;
              const isSurpriseActive = !isEasterEggActive && jailaExpression === 'surprise';
              const isEmpathyActive = !isEasterEggActive && jailaExpression === 'empathy';
              const isLaughActive = !isEasterEggActive && jailaExpression === 'laugh';
              const hasOneShotExpression =
                isBargeinActive ||
                (!isEasterEggActive && jailaExpression === 'smile') ||
                isSurpriseActive ||
                isEmpathyActive ||
                isLaughActive;
              const isListening = !isEasterEggActive && !hasOneShotExpression && fsmState === 'LISTENING';
              const isSpeaking =
                !isEasterEggActive && !hasOneShotExpression && !isListening && (fsmState === 'SPEAKING' || isLiveAudioActive);
              const isThinking =
                !isEasterEggActive && !hasOneShotExpression && !isListening && !isSpeaking && fsmState === 'THINKING';
              const isThinkDeep = isThinking && isDeepThinking;

              return (
                <div className="relative z-10 w-full h-full flex items-center justify-center p-3">
                  <div
                    className={`gravitar-halo-frame gravitar-glass-bezel relative aspect-square h-[216px] sm:h-[232px] max-w-full rounded-2xl overflow-hidden transition-all duration-300 flex items-center justify-center ${
                      isEasterEggActive
                        ? 'ring-1 ring-amber-400/85 shadow-[0_0_36px_rgba(251,191,36,0.45)]'
                        : isSpeaking || isBargeinActive
                          ? 'ring-1 ring-fuchsia-400/80 shadow-[0_0_32px_rgba(217,70,239,0.45)]'
                          : isThinking
                            ? 'ring-1 ring-indigo-400/80 shadow-[0_0_30px_rgba(129,140,248,0.45)]'
                            : isListening
                              ? 'ring-1 ring-cyan-300/85 shadow-[0_0_32px_rgba(34,211,238,0.48)]'
                              : 'ring-1 ring-cyan-400/40 shadow-[0_0_24px_rgba(34,211,238,0.28)]'
                    }`}
                  >
                    {/* Layer 1 (Base — Always Mounted): Permanent resting/fallback anchor */}
                    <img
                      src="/avatars/jaila-resting.jpg"
                      alt="JAILA"
                      className="absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-[180ms] ease-in-out opacity-100 select-none pointer-events-none"
                    />

                    {/* Layer 2 (Idle Motion): Kept at opacity-100 underneath until any incoming clip has painted its first frame */}
                    <video
                      src="/avatars/jaila-idle.mp4"
                      autoPlay
                      loop
                      muted
                      playsInline
                      preload="auto"
                      onCanPlay={() => setIdleReady(true)}
                      onError={() => setIdleReady(false)}
                      className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-[180ms] ease-in-out pointer-events-none ${
                        idleReady ? 'opacity-100' : 'opacity-0'
                      }`}
                    />

                    {/* Layer 3 (Thinking Motion): Plays cleanly to onEnded while pose gate is locked */}
                    <video
                      ref={thinkingVideoRef}
                      src="/avatars/jaila-thinking.mp4"
                      loop={!isPoseLockActive}
                      muted
                      playsInline
                      preload="metadata"
                      onCanPlay={() => setThinkingReady(true)}
                      onPlaying={() => setThinkingReady(true)}
                      onEnded={(e) => {
                        resolveThinkLock();
                        if (fsmStateRef.current === 'THINKING' && !isDeepThinkingRef.current && !activeEasterEggRef.current) {
                          e.currentTarget.currentTime = 0;
                          e.currentTarget.play().catch(() => {});
                        }
                      }}
                      onError={() => {
                        setThinkingReady(false);
                        resolveThinkLock();
                      }}
                      className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-[180ms] ease-in-out pointer-events-none ${
                        thinkingReady && isThinking && !isThinkDeep && paintedLayer === 'thinking' ? 'opacity-100' : 'opacity-0'
                      }`}
                    />

                    {/* Layer 3b (Deep Thinking Motion): Preloaded & active on complex/technical queries or thinking > 1.8s; loop={false} while pose gate is active so onEnded resolves the lock */}
                    <video
                      ref={thinkDeepVideoRef}
                      src="/avatars/jaila-think-deep.mp4"
                      loop={!isPoseLockActive}
                      muted
                      playsInline
                      preload="metadata"
                      onCanPlay={() => setThinkDeepReady(true)}
                      onPlaying={() => setThinkDeepReady(true)}
                      onEnded={(e) => {
                        resolveThinkLock();
                        if (fsmStateRef.current === 'THINKING' && isDeepThinkingRef.current && !activeEasterEggRef.current) {
                          e.currentTarget.currentTime = 0;
                          e.currentTarget.play().catch(() => {});
                        }
                      }}
                      onError={() => {
                        setThinkDeepReady(false);
                        resolveThinkLock();
                      }}
                      className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-[180ms] ease-in-out pointer-events-none ${
                        thinkDeepReady && isThinkDeep && paintedLayer === 'thinkDeep' ? 'opacity-100' : 'opacity-0'
                      }`}
                    />

                    {/* Layer 4 (Listening Motion): Active while mic listening / user input capture is active */}
                    <video
                      ref={listeningVideoRef}
                      src="/avatars/jaila-listening.mp4"
                      loop
                      muted
                      playsInline
                      preload="metadata"
                      onCanPlay={() => setListeningReady(true)}
                      onPlaying={() => setListeningReady(true)}
                      onError={() => setListeningReady(false)}
                      className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-[180ms] ease-in-out pointer-events-none ${
                        listeningReady && isListening && paintedLayer === 'listening' ? 'opacity-100' : 'opacity-0'
                      }`}
                    />

                    {/* Layer 5 (Speaking Motion): Visible only when speakingReady && isSpeaking && frame painted */}
                    <video
                      ref={speakingVideoRef}
                      src="/avatars/jaila-speaking.mp4"
                      autoPlay
                      loop
                      muted
                      playsInline
                      preload="metadata"
                      onCanPlay={() => setSpeakingReady(true)}
                      onError={() => setSpeakingReady(false)}
                      className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-[180ms] ease-in-out pointer-events-none ${
                        speakingReady && isSpeaking && paintedLayer === 'speaking' ? 'opacity-100' : 'opacity-0'
                      }`}
                    />

                    {/* Layer 6 (Barge-In Expression): One-shot interjection, transitions cleanly to speaking/listening */}
                    <video
                      ref={bargeinVideoRef}
                      src="/avatars/jaila-bargein.mp4"
                      muted
                      playsInline
                      preload="metadata"
                      onCanPlay={() => setBargeinReady(true)}
                      onPlaying={() => setBargeinReady(true)}
                      onEnded={() => {
                        if (jailaExpressionRef.current === 'bargein') updateJailaExpression('none');
                      }}
                      onError={() => {
                        setBargeinReady(false);
                        if (jailaExpressionRef.current === 'bargein') updateJailaExpression('none');
                      }}
                      className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-[180ms] ease-in-out pointer-events-none ${
                        bargeinReady && isBargeinActive && paintedLayer === 'bargein' ? 'opacity-100' : 'opacity-0'
                      }`}
                    />

                    {/* Layer 7 (Smile Expression): End-of-reply 2.5s smile -> 1.4s settle + 14s idle micro-life + warm acknowledgment */}
                    <video
                      ref={smileVideoRef}
                      src="/avatars/jaila-smile.mp4"
                      loop={smilePhase !== 'idle' || idleMicroLifeActive}
                      muted
                      playsInline
                      preload="metadata"
                      onCanPlay={() => setSmileReady(true)}
                      onPlaying={() => setSmileReady(true)}
                      onEnded={() => {
                        if (
                          jailaExpressionRef.current === 'smile' &&
                          smilePhaseRef.current === 'idle' &&
                          !idleMicroLifeActiveRef.current
                        ) {
                          updateJailaExpression('none');
                        }
                      }}
                      onError={() => {
                        setSmileReady(false);
                        if (jailaExpressionRef.current === 'smile') updateJailaExpression('none');
                      }}
                      className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity ease-in-out pointer-events-none ${
                        isSmileSettling ? 'duration-[1400ms]' : 'duration-[180ms]'
                      } ${
                        smileReady && isSmileActive && paintedLayer === 'smile' ? 'opacity-100' : 'opacity-0'
                      }`}
                    />

                    {/* Layer 8 (Surprise Expression): One-shot shock / plot-twist reaction, returns cleanly to idle/speaking */}
                    <video
                      ref={surpriseVideoRef}
                      src="/avatars/jaila-surprise.mp4"
                      muted
                      playsInline
                      preload="metadata"
                      onCanPlay={() => setSurpriseReady(true)}
                      onPlaying={() => setSurpriseReady(true)}
                      onEnded={() => {
                        if (jailaExpressionRef.current === 'surprise') updateJailaExpression('none');
                      }}
                      onError={() => {
                        setSurpriseReady(false);
                        if (jailaExpressionRef.current === 'surprise') updateJailaExpression('none');
                      }}
                      className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-[180ms] ease-in-out pointer-events-none ${
                        surpriseReady && isSurpriseActive && paintedLayer === 'surprise' ? 'opacity-100' : 'opacity-0'
                      }`}
                    />

                    {/* Layer 9 (Empathy Expression): One-shot supportive/empathetic reaction, returns cleanly to idle/speaking */}
                    <video
                      ref={empathyVideoRef}
                      src="/avatars/jaila-empathy.mp4"
                      muted
                      playsInline
                      preload="metadata"
                      onCanPlay={() => setEmpathyReady(true)}
                      onPlaying={() => setEmpathyReady(true)}
                      onEnded={() => {
                        if (jailaExpressionRef.current === 'empathy') updateJailaExpression('none');
                      }}
                      onError={() => {
                        setEmpathyReady(false);
                        if (jailaExpressionRef.current === 'empathy') updateJailaExpression('none');
                      }}
                      className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-[180ms] ease-in-out pointer-events-none ${
                        empathyReady && isEmpathyActive && paintedLayer === 'empathy' ? 'opacity-100' : 'opacity-0'
                      }`}
                    />

                    {/* Layer 10 (Micro-Laugh Expression): One-shot humor / playful banter reaction, returns cleanly to idle/speaking */}
                    <video
                      ref={laughVideoRef}
                      src="/avatars/jaila-laugh.mp4"
                      muted
                      playsInline
                      preload="metadata"
                      onCanPlay={() => setLaughReady(true)}
                      onPlaying={() => setLaughReady(true)}
                      onEnded={() => {
                        if (jailaExpressionRef.current === 'laugh') updateJailaExpression('none');
                      }}
                      onError={() => {
                        setLaughReady(false);
                        if (jailaExpressionRef.current === 'laugh') updateJailaExpression('none');
                      }}
                      className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-[180ms] ease-in-out pointer-events-none ${
                        laughReady && isLaughActive && paintedLayer === 'laugh' ? 'opacity-100' : 'opacity-0'
                      }`}
                    />

                    {/* Layer 11 (Dynamic Easter Egg Layer): Top priority, driven by src/utils/easterEggs.ts (unmuted when preserveAudio is true) */}
                    <video
                      ref={easterEggVideoRef}
                      src={activeEasterEgg?.videoSrc}
                      poster="/avatars/jaila-resting.jpg"
                      muted={activeEasterEgg ? !activeEasterEgg.preserveAudio : true}
                      playsInline
                      preload="metadata"
                      onCanPlay={(e) => {
                        setEasterEggReady(true);
                        const egg = activeEasterEggRef.current;
                        if (egg && e.currentTarget.paused) {
                          e.currentTarget.muted = !egg.preserveAudio;
                          e.currentTarget.volume = ttsVolume;
                          e.currentTarget.play().catch(() => {});
                        }
                      }}
                      onPlaying={() => setEasterEggReady(true)}
                      onEnded={() => {
                        const wasAuditionClip = Boolean(introAuditionResolverRef.current);
                        stopActiveEasterEgg();
                        fsmStateRef.current = 'IDLE';
                        setFsmState('IDLE');
                        applyLiveAudioPulse(0);
                        startEqVisualizer(false);
                        if (wasAuditionClip) {
                          resolvePendingIntroAudition();
                        } else {
                          setTranscriptLine('"Sovereign J-Mandala Vault Active. Standing By..."');
                          scheduleHandsFreeRelisten();
                        }
                      }}
                      onError={() => {
                        stopActiveEasterEgg();
                        fsmStateRef.current = 'IDLE';
                        setFsmState('IDLE');
                        resolvePendingIntroAudition();
                      }}
                      className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-[180ms] ease-in-out pointer-events-none ${
                        isEasterEggActive && easterEggReady && paintedLayer === 'easterEgg' ? 'opacity-100' : 'opacity-0'
                      }`}
                    />

                    {/* Subtle ambient halo ring overlay */}
                    <div
                      className={`pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset transition-opacity duration-300 ${
                        isEasterEggActive
                          ? 'ring-amber-300/70 opacity-100'
                          : isSpeaking || isBargeinActive
                            ? 'ring-fuchsia-300/60 opacity-100'
                            : isThinking
                              ? 'ring-indigo-300/65 opacity-100'
                              : isListening
                                ? 'ring-cyan-200/70 opacity-100'
                                : 'ring-cyan-300/25 opacity-100'
                      }`}
                    />
                  </div>
                </div>
              );
            })()}
          </div>

          {/* EQ Matrix Visualizer Waveform */}
          <div className="flex items-center justify-center gap-1.5 h-7 my-1.5" aria-label="Audio Visualizer Waveform">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="eq-bar w-1.5 h-2 bg-gradient-to-t from-cyan-400 to-indigo-500 rounded-xs transition-transform duration-75" />
            ))}
          </div>

          {/* Transcript Monitor Deck + Unified Speech Play/Pause Toggle (▶ ↔ ") */}
          {(() => {
            const latestJaiMsg = [...messages].reverse().find((m) => m.sender === 'jai');
            const deckTargetId = activeSpeechMsgId || latestJaiMsg?.id || 'deck-latest';
            const deckTargetText =
              (activeSpeechMsgId && messages.find((m) => m.id === activeSpeechMsgId)?.text) ||
              latestJaiMsg?.text ||
              ttsScript;
            const deckStatus: SpeechPlaybackStatus =
              activeSpeechMsgId === deckTargetId ? speechPlaybackStatus : 'idle';
            const deckIcon = getSpeechToggleIcon(deckStatus);

            const displayTranscriptLine =
              transcriptLine === '"Sovereign J-Mandala Vault Active. Standing By..."'
                ? `"Sovereign ${skinMode === 'neutral' ? 'J-Mandala' : skinMode === 'real' ? 'JAY-RIO' : 'JAILA'} Vault Active. Standing By..."`
                : transcriptLine;

            return (
              <div className="bg-black/60 border border-slate-800 rounded-xl px-2.5 py-2 my-2 flex items-center gap-2">
                <p className="flex-1 min-w-0 text-xs text-cyan-300 font-mono italic text-center truncate">
                  {activeEasterEgg?.preserveAudio ? '\u00A0' : (displayTranscriptLine || '\u00A0')}
                </p>
                {deckTargetText && !activeEasterEgg?.preserveAudio && (
                  <button
                    type="button"
                    onClick={() => handleToggleSpeechPlayback(deckTargetText, deckTargetId)}
                    aria-label={deckIcon === 'pause-quotes' ? 'Pause voice playback' : 'Play voice playback'}
                    aria-pressed={deckIcon === 'pause-quotes'}
                    title={deckIcon === 'pause-quotes' ? 'Pause playback' : 'Play / Resume playback'}
                    className={`p-1.5 rounded-lg border transition-all cursor-pointer shrink-0 flex items-center justify-center ${
                      deckIcon === 'pause-quotes'
                        ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200 shadow-[0_0_10px_rgba(34,211,238,0.3)]'
                        : 'border-slate-700 bg-slate-900/80 text-slate-300 hover:border-cyan-400/50 hover:text-cyan-200'
                    }`}
                  >
                    <SpeechToggleGlyph icon={deckIcon} />
                  </button>
                )}
              </div>
            );
          })()}

          {/* GIANT MULTI-LINE "CHOCOLATE BAR" CHAT COMPOSER */}
          <div className="my-2">
            <div className="relative rounded-2xl bg-slate-950/75 border border-slate-700/80 hover:border-cyan-500/40 focus-within:border-cyan-400/80 focus-within:ring-1 focus-within:ring-cyan-400/25 shadow-[inset_0_2px_12px_rgba(0,0,0,0.5)] transition-all">
              <textarea
                id="ai-prompt-textarea"
                rows={5}
                value={promptText}
                onChange={(e) => setPromptText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendQuery();
                  }
                }}
                placeholder={
                  fsmState === 'LISTENING'
                    ? 'Listening... dictated speech will appear here...'
                    : 'Compose a long prompt, brainstorm, or dictate freely... (Enter to send · Shift+Enter for new line)'
                }
                aria-label="Multi-line prompt composer"
                className="w-full min-h-[120px] max-h-[180px] resize-none bg-transparent px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed text-slate-100 placeholder-slate-500 font-mono focus:outline-none custom-scroll"
              />
            </div>
          </div>

          {/* UNIFIED BOTTOM ACTION CAPSULE + HANDS-FREE CONTINUOUS-LOOP TOGGLE */}
          <div className="pt-1">
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
              <div className="flex-1 min-w-[220px] flex items-center bg-slate-900/90 border border-slate-700/80 rounded-xl focus-within:border-cyan-400 p-1 transition-all">
                <button
                  id="mic-btn"
                  type="button"
                  onClick={toggleMicrophone}
                  aria-pressed={isMicListening || fsmState === 'LISTENING'}
                  className={`p-2 rounded-lg border cursor-pointer transition-all shrink-0 ${
                    isMicListening || fsmState === 'LISTENING'
                      ? 'text-emerald-400 border-emerald-400 bg-emerald-500/20 shadow-[0_0_12px_rgba(16,185,129,0.45)] animate-pulse'
                      : 'text-slate-400 border-slate-700 bg-slate-900/80 hover:text-cyan-300'
                  }`}
                  title={isMicListening || fsmState === 'LISTENING' ? 'Stop voice capture' : 'Speech-to-Text Input'}
                >
                  <Mic className="w-4 h-4" />
                </button>

                <input
                  id="ai-prompt-input"
                  type="text"
                  value={promptText}
                  onChange={(e) => setPromptText(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSendQuery()}
                  placeholder={fsmState === 'LISTENING' ? 'Listening...' : `Ask ${skinMode === 'neutral' ? 'JAI' : skinMode === 'real' ? 'JAY-RIO' : 'JAILA'} (Math, Ideas, Sparks)...`}
                  className="flex-1 min-w-0 bg-transparent border-none text-xs text-slate-100 placeholder-slate-500 focus:outline-none px-2 font-mono"
                />

                <button
                  type="button"
                  onClick={captureCameraFrame}
                  className={`p-2 rounded-lg cursor-pointer shrink-0 ${capturedOcularFrame ? 'text-cyan-400' : 'text-slate-400 hover:text-cyan-300'}`}
                  title="Capture Ocular Camera Frame"
                >
                  <Camera className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => handleSendQuery()}
                  disabled={!promptText.trim()}
                  className="px-3.5 py-1.5 bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-black font-extrabold text-xs font-mono rounded-lg transition-all disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Send
                </button>
              </div>

              <button
                id="hands-free-btn"
                type="button"
                onClick={toggleHandsFree}
                aria-pressed={handsFreeMode}
                title={handsFreeMode ? 'Disable Hands-Free continuous listening loop' : 'Enable Hands-Free continuous listening loop'}
                className={`px-2.5 py-2 rounded-xl border text-[10px] font-mono font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 ${
                  handsFreeMode
                    ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-300 shadow-[0_0_14px_rgba(16,185,129,0.45)]'
                    : 'bg-slate-900/90 border-slate-700/80 text-slate-300 hover:border-emerald-400/60 hover:text-emerald-200'
                }`}
              >
                <Repeat className={`w-3.5 h-3.5 ${handsFreeMode ? 'animate-[spin_4s_linear_infinite]' : ''}`} />
                <span>Hands-Free</span>
              </button>
            </div>

            {micStatusHint && (
              <div
                role="status"
                aria-live="polite"
                className="mt-1.5 flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/35 text-[10px] font-mono text-amber-300"
              >
                <span className="truncate">{micStatusHint}</span>
                <button
                  type="button"
                  onClick={() => setMicStatusHint(null)}
                  className="text-amber-300/80 hover:text-amber-200 cursor-pointer shrink-0"
                  aria-label="Dismiss microphone hint"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            <p className="mt-1.5 text-center text-[11px] text-zinc-500 tracking-wide">
              {skinMode === 'neutral' ? 'JAI' : skinMode === 'real' ? 'JAY-RIO' : 'JAILA'} is an AI—please double-check important responses.
            </p>

            <div className="flex items-center justify-between px-1 mt-2 text-[10px] font-mono text-slate-400">
              <div className="flex items-center gap-1.5">
                <span>STATE:</span>
                <span className={`font-bold uppercase ${
                  fsmState === 'SPEAKING' ? 'text-teal-400 animate-pulse' : fsmState === 'LISTENING' ? 'text-emerald-400 animate-pulse' : fsmState === 'THINKING' ? 'text-indigo-400' : 'text-slate-400'
                }`}>
                  {fsmState}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span>MODE: <strong className="text-cyan-300">{opMode}</strong></span>
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT STAGE: Expansive Conversational Stream (7 cols) */}
        <section className="lg:col-span-7 bg-[#0a081e]/75 border border-slate-800 rounded-2xl flex flex-col shadow-2xl overflow-hidden">
          {/* Stream Header */}
          <div className="px-6 py-3.5 border-b border-slate-800 bg-black/20 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 shadow-[0_0_8px_#00ffff]" />
              <div>
                <h2 className="text-sm font-bold text-white tracking-wide">Conversational Stream</h2>
                <p className="text-[10px] text-slate-400 font-mono">Live Feed</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setMessages([])}
                className="text-[11px] font-mono text-slate-400 hover:text-slate-200 border border-slate-800 hover:bg-slate-800/60 px-2.5 py-1 rounded-md transition-colors cursor-pointer"
              >
                Clear
              </button>

              {/* Poetic Sparks Picker */}
              <div ref={sparksPickerRef} className="relative">
                <button
                  type="button"
                  onClick={() => setIsSparksPickerOpen((prev) => !prev)}
                  aria-expanded={isSparksPickerOpen}
                  aria-haspopup="menu"
                  className={`flex items-center gap-1.5 text-[11px] font-mono border px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                    isSparksPickerOpen
                      ? 'text-cyan-200 border-cyan-400/60 bg-cyan-500/20'
                      : 'text-indigo-300 border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20'
                  }`}
                  title="Pick a lyrical prompt to spark conversation"
                >
                  <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
                  <span>Poetic Sparks</span>
                </button>

                {isSparksPickerOpen && (
                  <div
                    role="menu"
                    aria-label="Poetic Sparks"
                    className="absolute right-0 mt-2 w-72 sm:w-80 rounded-xl border border-cyan-500/35 bg-[#0a081e]/98 backdrop-blur-xl shadow-2xl p-2 space-y-1 z-40 max-h-80 overflow-y-auto custom-scroll"
                  >
                    <div className="px-2 py-1 flex items-center justify-between border-b border-slate-800/80 mb-1">
                      <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-cyan-300">
                        Poetic Sparks
                      </span>
                      <span className="text-[9px] font-mono text-slate-400">
                        {POETIC_SPARKS.length} lyrical prompts
                      </span>
                    </div>
                    {POETIC_SPARKS.map((spark) => (
                      <button
                        key={spark.id}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setPromptText(spark.prompt);
                          setSelectedSparkId(spark.id);
                          setIsSparksPickerOpen(false);
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-indigo-500/15 border border-transparent hover:border-cyan-500/30 transition-all cursor-pointer group"
                      >
                        <div className="text-[11px] font-mono font-semibold text-cyan-200 group-hover:text-cyan-100">
                          {spark.title}
                        </div>
                        <div className="text-[11px] text-slate-400 group-hover:text-slate-300 leading-snug mt-0.5">
                          {spark.prompt}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Minimalist Gemini-Style Inline Thought Stream Indicator at Top (disappears completely once reply renders) */}
          {activeThoughtStream && (
            <div
              role="status"
              aria-live="polite"
              className="px-6 py-2 border-b border-indigo-500/20 bg-indigo-950/20 flex items-center gap-2 text-xs font-mono text-cyan-200/90"
            >
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-300" />
              </span>
              <Sparkles className="w-3.5 h-3.5 text-indigo-300 animate-pulse shrink-0" />
              <span className="tracking-wide">
                {THOUGHT_STREAM_PHRASES[activeThoughtStream.activeStepIndex] || THOUGHT_STREAM_PHRASES[0]}
              </span>
            </div>
          )}

          {/* Transcript Message List */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scroll">
            {messages.map((msg) => {
              const msgPlaybackStatus: SpeechPlaybackStatus =
                activeSpeechMsgId === msg.id ? speechPlaybackStatus : 'idle';
              const msgToggleIcon = getSpeechToggleIcon(msgPlaybackStatus);

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col max-w-[85%] ${
                    msg.sender === 'user' ? 'ml-auto' : 'mr-auto'
                  }`}
                >
                  <div className={`p-4 rounded-2xl text-xs leading-relaxed space-y-2 ${
                    msg.sender === 'user'
                      ? 'bg-gradient-to-tr from-cyan-900/40 to-blue-900/40 border border-cyan-500/40 text-white rounded-br-xs'
                      : 'bg-slate-900/90 border border-slate-800 text-slate-200 rounded-bl-xs shadow-xl'
                  }`}>
                    <div className="flex items-center justify-between gap-4 font-mono text-[10px]">
                      <span className={`px-2 py-0.5 rounded font-bold uppercase ${
                        msg.tier.includes('Tier 1') || msg.tier.includes('Boot')
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : msg.tier.includes('Tier 2') || msg.tier.includes('Llama')
                            ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
                            : msg.tier.includes('Forge')
                              ? 'bg-blue-500/20 text-blue-300 border border-blue-500/40'
                              : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                      }`}>
                        {msg.tier}
                      </span>
                      <span className="text-slate-400">{msg.timestamp}</span>
                    </div>

                    {/* Text content */}
                    <p className="whitespace-pre-wrap font-sans text-[13px]">{msg.text}</p>

                    {/* High-Contrast 988 / 741741 Crisis Support Card */}
                    {msg.tier === 'Crisis Support · 988' && (
                      <div
                        role="alert"
                        className="mt-2 rounded-xl border-2 border-amber-400 bg-amber-950/90 p-3 space-y-2 text-amber-50 shadow-lg"
                      >
                        <div className="font-mono text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                          Immediate 24/7 Free &amp; Confidential Support
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {(
                            crisisResourcesByMsgId[msg.id] || [
                              {
                                label: 'Call or Text 988',
                                action: 'tel:988',
                                detail: 'Suicide & Crisis Lifeline (US & Canada, 24/7, free & confidential)',
                              },
                              {
                                label: 'Text HOME to 741741',
                                action: 'sms:741741',
                                detail: 'Crisis Text Line (24/7 free text support)',
                              },
                            ]
                          ).map((res) => (
                            <a
                              key={res.action}
                              href={res.action}
                              className="block rounded-lg border border-amber-300/80 bg-amber-400/20 hover:bg-amber-400/30 px-3 py-2 transition-colors"
                            >
                              <div className="font-mono text-xs font-extrabold text-white">{res.label}</div>
                              <div className="text-[11px] text-amber-100/95 leading-snug mt-0.5">{res.detail}</div>
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Media attachments */}
                    {msg.mediaUrl && msg.mediaType === 'image' && (
                      <div className="rounded-lg overflow-hidden border border-cyan-500/30 max-h-60 mt-2">
                        <img src={msg.mediaUrl} alt="Synthesized visual" className="w-full h-auto object-cover" />
                      </div>
                    )}

                    {msg.mediaUrl && msg.mediaType === 'video' && (
                      <div className="rounded-lg overflow-hidden border border-indigo-500/30 max-h-60 mt-2">
                        <video src={msg.mediaUrl} controls className="w-full h-auto" />
                      </div>
                    )}

                    {msg.mediaUrl && msg.mediaType === 'audio' && (
                      <div className="rounded-lg overflow-hidden border border-purple-500/30 p-2 bg-black/40 mt-2">
                        <audio src={msg.mediaUrl} controls className="w-full" />
                      </div>
                    )}

                    {/* Actions on response: Single Unified Play / Pause Toggle (▶ ↔ ") + Copy */}
                    {msg.sender === 'jai' && (
                      <div className="pt-2 border-t border-slate-800 flex items-center justify-end gap-2 font-mono text-[10px]">
                        <button
                          type="button"
                          onClick={() => handleToggleSpeechPlayback(msg.text, msg.id)}
                          aria-label={msgToggleIcon === 'pause-quotes' ? 'Pause spoken reply' : 'Play spoken reply'}
                          aria-pressed={msgToggleIcon === 'pause-quotes'}
                          title={msgToggleIcon === 'pause-quotes' ? 'Pause' : msgPlaybackStatus === 'paused' ? 'Resume' : 'Play'}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border transition-all cursor-pointer ${
                            msgToggleIcon === 'pause-quotes'
                              ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200 shadow-[0_0_8px_rgba(34,211,238,0.25)]'
                              : 'border-slate-700 bg-slate-800/70 text-cyan-300 hover:border-cyan-400/50 hover:text-cyan-200'
                          }`}
                        >
                          <SpeechToggleGlyph icon={msgToggleIcon} />
                          <span>{msgToggleIcon === 'pause-quotes' ? 'Pause' : msgPlaybackStatus === 'paused' ? 'Resume' : 'Play'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => navigator.clipboard.writeText(msg.text)}
                          className="text-slate-400 hover:text-slate-200 px-2 py-1 rounded cursor-pointer"
                        >
                          📋 Copy
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            <div ref={streamScrollAnchorRef} className="h-1" />
          </div>
        </section>
      </div>

      {/* OFF-CANVAS SETTINGS DRAWER */}
      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-[#0a081e] border-l border-cyan-500/30 p-6 flex flex-col space-y-6 overflow-y-auto custom-scroll shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-sm font-bold text-cyan-300 font-mono">Telemetry & Parameters</h3>
                <p className="text-xs text-slate-400 font-mono">Operation Mode, Sparks & TTS</p>
              </div>
              <button onClick={() => setIsDrawerOpen(false)} className="p-1.5 text-slate-400 hover:text-white rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Operation Mode */}
            <div className="space-y-2">
              <label className="text-xs font-mono font-semibold uppercase text-cyan-400">Operation Mode</label>
              <select
                id="mode-select"
                value={opMode}
                onChange={(e) => setOpMode(e.target.value as OperationMode)}
                className="w-full bg-slate-900 border border-slate-700 text-slate-200 text-xs rounded-lg p-2.5 font-mono outline-none"
              >
                <option value="cloud">Cloud (Gemini API / Hybrid)</option>
                <option value="Short & Punchy">Short & Punchy (Offline)</option>
                <option value="Genius-Philosopher">Genius-Philosopher (Offline)</option>
                <option value="Comedic Roast">Comedic Roast (Offline)</option>
              </select>
            </div>

            {/* Poetic Sparks Picker */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-mono font-semibold uppercase text-indigo-400">Poetic Sparks</label>
                <span className="text-[9px] px-2 py-0.5 bg-indigo-950 text-indigo-300 border border-indigo-500/40 rounded-full font-mono font-bold">
                  {POETIC_SPARKS.length} Sparks
                </span>
              </div>
              <select
                id="poetic-sparks-select"
                value={selectedSparkId}
                onChange={(e) => setSelectedSparkId(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 text-slate-200 text-xs rounded-lg p-2.5 font-mono outline-none"
              >
                <option value="">Choose a poetic spark...</option>
                {POETIC_SPARKS.map((spark) => (
                  <option key={spark.id} value={spark.id}>
                    {spark.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  const chosen = POETIC_SPARKS.find((s) => s.id === selectedSparkId);
                  if (chosen) {
                    setPromptText(chosen.prompt);
                    setIsDrawerOpen(false);
                  }
                }}
                disabled={!selectedSparkId}
                className="w-full py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-mono font-bold text-xs rounded-lg cursor-pointer"
              >
                Inject to Prompt
              </button>
            </div>

            {/* Acoustic Sliders */}
            <div className="space-y-4 pt-4 border-t border-slate-800">
              <label className="text-xs font-mono font-semibold uppercase text-cyan-400">Speech Parameters (Gemini Live Primary)</label>

              <div>
                <label className="block text-[10px] font-mono text-cyan-300 mb-1">Gemini Live Native Voice (Primary)</label>
                <select
                  id="gemini-voice-select"
                  value={geminiVoice}
                  onChange={(e) => handleGeminiVoiceChange(e.target.value as GeminiVoiceName)}
                  className="w-full bg-slate-900 border border-cyan-500/40 text-cyan-200 text-xs rounded-lg p-2 font-mono outline-none"
                >
                  {GEMINI_VOICE_OPTIONS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-mono text-slate-400 mb-1">Target Language</label>
                <select
                  id="lang-select"
                  value={selectedLang}
                  onChange={(e) => setSelectedLang(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 text-slate-200 text-xs rounded-lg p-2 font-mono outline-none"
                >
                  <option value="en">English (US)</option>
                  <option value="es">Español (Spanish)</option>
                  <option value="nah">Nahuatl (Indigenous)</option>
                  <option value="hi">हिंदी (Hindi)</option>
                  <option value="pt">Português (Portuguese)</option>
                  <option value="fr">Français (French)</option>
                  <option value="de">Deutsch (German)</option>
                  <option value="it">Italiano (Italian)</option>
                  <option value="ja">日本語 (Japanese)</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-mono text-slate-400 mb-1">Offline Fallback Voice (Browser SpeechSynthesis)</label>
                <select
                  id="voice-select"
                  value={voiceIndex}
                  onChange={(e) => {
                    const nextIdx = parseInt(e.target.value, 10);
                    setVoiceIndex(nextIdx);
                  }}
                  className="w-full bg-slate-900 border border-slate-700 text-slate-200 text-xs rounded-lg p-2 font-mono outline-none"
                >
                  {systemVoices.length === 0 ? (
                    <option value={0}>Default System Voice</option>
                  ) : (
                    systemVoices.map((v, i) => (
                      <option key={`${v.name}-${i}`} value={i}>
                        {v.name} ({v.lang})
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <div className="flex justify-between text-[10px] font-mono text-slate-400 mb-1">
                  <span>Speed</span>
                  <span className="text-cyan-300">{ttsSpeed.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0.5"
                  max="2.0"
                  step="0.05"
                  value={ttsSpeed}
                  onChange={(e) => setTtsSpeed(parseFloat(e.target.value))}
                  className="w-full"
                />
              </div>

              <div>
                <div className="flex justify-between text-[10px] font-mono text-slate-400 mb-1">
                  <span>Pitch</span>
                  <span className="text-cyan-300">{ttsPitch.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0.5"
                  max="2.0"
                  step="0.05"
                  value={ttsPitch}
                  onChange={(e) => setTtsPitch(parseFloat(e.target.value))}
                  className="w-full"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODALS */}
      <LiveVoiceModal
        isOpen={isLiveVoiceOpen}
        onClose={() => {
          setIsLiveVoiceOpen(false);
          if (liveVoiceEndTimerRef.current !== null) {
            window.clearTimeout(liveVoiceEndTimerRef.current);
            liveVoiceEndTimerRef.current = null;
          }
          if (liveVoiceSpokeRef.current) {
            liveVoiceSpokeRef.current = false;
            triggerEndOfReplySmileIfEligible();
          }
        }}
        onAudioPulse={(level) => applyLiveAudioPulse(level)}
        voiceName={skinMode === 'real' ? 'Charon' : geminiVoice}
        language={selectedLang}
        tone={opMode}
        onVoiceChange={handleGeminiVoiceChange}
      />

      <ImageGenModal
        isOpen={isImageGenOpen}
        onClose={() => setIsImageGenOpen(false)}
        onInjectImageToChat={injectImageToChat}
        currentOcularFrame={capturedOcularFrame}
      />

      <VideoGenModal
        isOpen={isVideoGenOpen}
        onClose={() => setIsVideoGenOpen(false)}
        onInjectVideoToChat={injectVideoToChat}
        currentOcularFrame={capturedOcularFrame}
      />

      <MusicGenModal
        isOpen={isMusicGenOpen}
        onClose={() => setIsMusicGenOpen(false)}
        onInjectAudioToChat={injectAudioToChat}
      />

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        currentUser={currentUser}
        onUserChange={(u) => setCurrentUser(u)}
      />

      {/* THE SOVEREIGN VAULT PAYWALL MODAL */}
      {isPaywallOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="w-full max-w-2xl max-h-[90vh] rounded-2xl border border-cyan-500/40 bg-[#0a081e] p-5 sm:p-6 flex flex-col shadow-2xl overflow-y-auto custom-scroll relative">
            
            {/* Header */}
            <div className="flex items-start justify-between border-b border-cyan-500/20 pb-4 mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-400 via-orange-500 to-cyan-500 flex items-center justify-center text-black shadow-[0_0_20px_rgba(245,158,11,0.35)] font-bold">
                  <ShieldCheck className="w-6 h-6 text-black" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-cyan-300 flex items-center gap-2 tracking-wide font-mono">
                    THE JAI-VERSE VAULT · PREMIUM COMPUTE GATE
                  </h3>
                  <p className="text-xs text-slate-400 font-mono mt-0.5">
                    1-Free-Use-Per-Week Sampler &amp; Unlimited Cloud Forge Access
                  </p>
                </div>
              </div>
              <button 
                onClick={() => {
                  setIsPaywallOpen(false);
                  setVaultFeedback(null);
                }} 
                className="p-1.5 text-slate-400 hover:text-white rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Dynamic Status Banner */}
            <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/10 mb-4">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-mono font-bold text-amber-300 uppercase flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5" />
                  Weekly Sovereign Quota Status
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 border border-amber-500/40 font-bold">
                  {subscriptionTier === 'premium' ? 'ACTIVE PRO TIER' : 'FREE SAMPLER'}
                </span>
              </div>
              <p className="text-xs text-slate-200 font-mono leading-relaxed">
                {paywallTargetTool 
                  ? `You have consumed your 1 free weekly synthesis for ${paywallTargetTool}. Your next weekly reset unlocks automatically in ${
                      paywallTargetTool.includes('Live') ? getDaysUntilReset('liveVoice') :
                      paywallTargetTool.includes('Visual') ? getDaysUntilReset('visualForge') :
                      paywallTargetTool.includes('Motion') ? getDaysUntilReset('motionForge') :
                      getDaysUntilReset('audioForge')
                    } day(s).`
                  : `Each Sovereign Toolchain provides 1 free high-compute generation per 7-day rolling window for guests and founding explorers.`
                }
              </p>

              {/* 4 Tool Status Quick Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 pt-3 border-t border-amber-500/20">
                <div
                  onClick={() => handleForgeCounterOptionalHook('liveVoice')}
                  className="bg-black/40 rounded-lg p-2 border border-slate-800 cursor-pointer hover:border-amber-500/40 transition-colors"
                >
                  <div className="text-[10px] font-mono text-slate-400">Live Voice</div>
                  <div className={`text-[11px] font-mono font-bold mt-0.5 ${canUseForge('liveVoice') ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {canUseForge('liveVoice') ? '1/1 Ready' : `0/1 · ${getDaysUntilReset('liveVoice')}d left`}
                  </div>
                </div>
                <div
                  onClick={() => handleForgeCounterOptionalHook('visualForge')}
                  className="bg-black/40 rounded-lg p-2 border border-slate-800 cursor-pointer hover:border-amber-500/40 transition-colors"
                >
                  <div className="text-[10px] font-mono text-slate-400">Visual Forge</div>
                  <div className={`text-[11px] font-mono font-bold mt-0.5 ${canUseForge('visualForge') ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {canUseForge('visualForge') ? '1/1 Ready' : `0/1 · ${getDaysUntilReset('visualForge')}d left`}
                  </div>
                </div>
                <div
                  onClick={() => handleForgeCounterOptionalHook('motionForge')}
                  className="bg-black/40 rounded-lg p-2 border border-slate-800 cursor-pointer hover:border-amber-500/40 transition-colors"
                >
                  <div className="text-[10px] font-mono text-slate-400">Motion Forge</div>
                  <div className={`text-[11px] font-mono font-bold mt-0.5 ${canUseForge('motionForge') ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {canUseForge('motionForge') ? '1/1 Ready' : `0/1 · ${getDaysUntilReset('motionForge')}d left`}
                  </div>
                </div>
                <div
                  onClick={() => handleForgeCounterOptionalHook('audioForge')}
                  className="bg-black/40 rounded-lg p-2 border border-slate-800 cursor-pointer hover:border-amber-500/40 transition-colors"
                >
                  <div className="text-[10px] font-mono text-slate-400">Audio Forge</div>
                  <div className={`text-[11px] font-mono font-bold mt-0.5 ${canUseForge('audioForge') ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {canUseForge('audioForge') ? '1/1 Ready' : `0/1 · ${getDaysUntilReset('audioForge')}d left`}
                  </div>
                </div>
              </div>
            </div>

            {/* Zero-G Free Tier Guarantee */}
            <div className="p-3 rounded-xl border border-cyan-500/20 bg-cyan-950/20 text-xs font-mono text-cyan-200/90 leading-relaxed mb-4">
              <strong className="text-cyan-300">Sovereign Guarantee:</strong> Basic conversational AI, deterministic Math.js, the 45-term Lexicon, the 12-system History Vault, and WebGPU local Llama 3 execution remain <span className="underline decoration-cyan-400 font-bold">100% free and unmetered forever</span>. Upgrading unlocks high-bandwidth cloud synthesis (Live Voice, Nano Banana 2, Veo 3, and Lyria 3).
            </div>

            {/* UPGRADE OPTIONS */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
              
              {/* Option A — Founding Member Pass ($10/Year) */}
              <div className="p-4 rounded-xl border border-indigo-500/40 bg-gradient-to-b from-indigo-950/40 to-slate-900/60 flex flex-col justify-between space-y-3">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-indigo-300 font-mono">Option A</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-indigo-500/30 text-indigo-200 border border-indigo-400/30 font-bold">FOUNDING PASS</span>
                  </div>
                  <h4 className="text-sm font-bold text-white mt-1">Founding Member Annual Pass</h4>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="text-2xl font-black text-cyan-300 font-mono">$10</span>
                    <span className="text-xs text-slate-400 font-mono">/ year</span>
                    <span className="text-[10px] text-amber-400/80 font-mono line-through ml-1">$20/mo standard</span>
                  </div>
                  <ul className="text-xs text-slate-300 font-mono space-y-1.5 mt-3">
                    <li className="flex items-center gap-1.5">
                      <span className="text-emerald-400">✓</span> Unlimited Gemini Live Voice streaming
                    </li>
                    <li className="flex items-center gap-1.5">
                      <span className="text-emerald-400">✓</span> Unlimited Nano Banana 2 image synthesis
                    </li>
                    <li className="flex items-center gap-1.5">
                      <span className="text-emerald-400">✓</span> Unlimited Veo 3 video &amp; Lyria 3 music
                    </li>
                  </ul>
                </div>

                <div>
                  <a
                    href="https://cash.app/$JayBonilla9"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2.5 px-3 rounded-lg bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-black font-mono font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer"
                  >
                    <span>Get Founding Pass via Cash App ($10/yr)</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <p className="text-[9px] text-slate-400 font-mono text-center mt-1.5">
                    * Include note: <strong className="text-cyan-300">&quot;JAI VAULT PASS&quot;</strong> with your handle/email.
                  </p>
                </div>
              </div>

              {/* Option B — Book Bundle Key */}
              <div className="p-4 rounded-xl border border-purple-500/40 bg-gradient-to-b from-purple-950/40 to-slate-900/60 flex flex-col justify-between space-y-3">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-purple-300 font-mono">Option B</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-500/30 text-purple-200 border border-purple-400/30 font-bold">BOOK COMPANION</span>
                  </div>
                  <h4 className="text-sm font-bold text-white mt-1">The Source-Code Companion</h4>
                  <p className="text-xs text-slate-300 font-mono leading-relaxed mt-2">
                    Purchased <em className="text-purple-300 not-italic font-semibold">&quot;Vibing Source-Code: The 2026 Blueprint for Spoken Architecture&quot;</em>?
                  </p>
                  <p className="text-xs text-slate-400 font-mono leading-relaxed mt-1.5">
                    Your book bundle includes a complimentary <strong>1-Year Sovereign Vault Pass code</strong> printed inside Chapter 1 to unlock full high-frequency compute.
                  </p>
                </div>

                <div className="p-2.5 rounded-lg bg-black/40 border border-purple-500/20 text-[10px] font-mono text-purple-200/90">
                  💡 Check your book receipt or inside Chapter 1 for your 12-character alphanumeric code.
                </div>
              </div>

            </div>

            {/* Instant Key Activation & Lead Architect Dev Preview */}
            <div className="p-4 rounded-xl border border-slate-700 bg-slate-900/80 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-mono font-bold uppercase text-cyan-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                  Redeem Sovereign Vault Key
                </label>
                <span className="text-[10px] font-mono text-slate-400">Accepts JAIVERSE2026 or HOUDINI</span>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Enter Vault Activation Key..."
                  value={vaultCodeInput}
                  onChange={(e) => {
                    setVaultCodeInput(e.target.value);
                    setVaultFeedback(null);
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && handleRedeemVaultKey()}
                  className="flex-1 bg-black/60 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400 uppercase tracking-wider"
                />
                <button
                  onClick={() => handleRedeemVaultKey()}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-mono font-bold text-xs rounded-lg transition-colors cursor-pointer"
                >
                  Activate Pass
                </button>
              </div>

              {vaultFeedback && (
                <div className={`text-xs font-mono p-2 rounded-lg flex items-center gap-2 ${
                  vaultFeedback.type === 'success' 
                    ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300' 
                    : 'bg-red-500/20 border border-red-500/40 text-red-300'
                }`}>
                  <span>{vaultFeedback.type === 'success' ? '✓' : '⚠️'}</span>
                  <span>{vaultFeedback.message}</span>
                </div>
              )}

              {/* Developer Test Mode & Reset Controls */}
              <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] font-mono text-slate-400">Lead Architect Testing Controls:</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleToggleTier}
                    className="text-[10px] font-mono px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-cyan-300 font-bold transition-colors cursor-pointer"
                    title="Toggle between Pro and Free Sampler"
                  >
                    {subscriptionTier === 'premium' ? 'Switch to Free Sampler' : 'Test Pro Mode (Dev Preview)'}
                  </button>
                  <button
                    onClick={handleResetQuotas}
                    className="text-[10px] font-mono px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-300 transition-colors cursor-pointer"
                    title="Reset weekly usage timestamps for all 4 tools"
                  >
                    Reset Weekly Quotas
                  </button>
                </div>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* SECRET ON-DEMAND DEV INTRO AUDITION DOCK (Unmounted when showDevDock === false) */}
      {showDevDock && (
        <div
          id="jai-dev-greeting-audition-bar"
          role="region"
          aria-label="Dev Morning Intro Audition Bar"
          className="fixed left-3 bottom-3 z-[9999] flex items-center gap-2 flex-wrap max-w-[calc(100vw-24px)] px-3 py-2 rounded-xl bg-[#0a081e]/95 border border-cyan-400/40 shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-md text-slate-200 font-mono text-[11px]"
        >
          <span className="px-1.5 py-0.5 rounded-full bg-cyan-400/20 border border-cyan-400/45 text-cyan-300 font-bold tracking-wider">
            DEV
          </span>
          <button
            type="button"
            disabled={isDevAuditionRunning}
            onClick={handleAuditionMorningIntros}
            className="bg-cyan-400/20 hover:bg-cyan-400/30 disabled:opacity-55 text-cyan-100 border border-cyan-400/55 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors"
          >
            Audition Morning Intros
          </button>
          <button
            type="button"
            onClick={handleAuditionThinkDeep}
            className="bg-indigo-500/25 hover:bg-indigo-500/35 text-indigo-100 border border-indigo-400/55 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors"
          >
            Think Deep
          </button>
          <button
            type="button"
            onClick={handleResetDevDailyGate}
            className="bg-amber-400/15 hover:bg-amber-400/25 text-amber-200 border border-amber-400/50 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors"
          >
            Reset Daily Gate
          </button>
          <button
            type="button"
            onClick={handleStopDevAudition}
            className="bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/50 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors"
          >
            Stop
          </button>
          <span className="px-1.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/45 text-rose-200 font-bold tracking-wider">
            JAY-RIO
          </span>
          {(
            [
              { id: 'idle', label: 'Idle' },
              { id: 'intro', label: 'Intro' },
              { id: 'listening', label: 'Listening' },
              { id: 'speaking', label: 'Speak' },
              { id: 'speakingDirect', label: 'Speak Direct' },
            ] as Array<{ id: JayRioOverlayLayer; label: string }>
          ).map((item) => (
            <button
              key={`dev-jay-rio-${item.id}`}
              type="button"
              onClick={() => handleAuditionJayRio(item.id)}
              className={`rounded-lg px-2 py-1 text-[11px] font-semibold cursor-pointer transition-colors border ${
                skinMode === 'real' && desiredJayRioLayer === item.id
                  ? 'bg-rose-500/35 text-white border-rose-300/80'
                  : 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-100 border-rose-400/45'
              }`}
            >
              {item.label}
            </button>
          ))}
          <select
            aria-label="DEV Fallback TTS Voice Override"
            value={devManualVoiceOverride}
            onChange={(e) => {
              const nextName = e.target.value;
              setDevManualVoiceOverride(nextName);
              if (nextName === 'auto') {
                const best = selectBestNeuralVoice(systemVoices, selectedLang);
                const idx = best ? systemVoices.indexOf(best) : -1;
                if (idx >= 0) setVoiceIndex(idx);
                setDevAuditionStatus('TTS fallback: Auto (Neural priority)');
              } else {
                const idx = systemVoices.findIndex((v) => v.name === nextName);
                if (idx >= 0) setVoiceIndex(idx);
                setDevAuditionStatus(`TTS override: ${nextName}`);
              }
            }}
            className="bg-slate-900/90 border border-slate-700 text-slate-200 rounded-lg px-2 py-1 text-[11px] font-mono outline-none max-w-[200px]"
          >
            <option value="auto">TTS: Auto (Neural)</option>
            {systemVoices.map((v, i) => (
              <option key={`dev-voice-${v.name}-${i}`} value={v.name}>
                {v.name} ({v.lang})
              </option>
            ))}
          </select>
          <span
            aria-live="polite"
            className="text-slate-400 max-w-[320px] overflow-hidden text-ellipsis whitespace-nowrap"
          >
            {devAuditionStatus}
          </span>
          <button
            type="button"
            aria-label="Hide Dev Dock"
            title="Hide Dev Dock"
            onClick={() => setShowDevDock(false)}
            className="ml-1 px-1.5 py-0.5 rounded-md border border-slate-700 bg-slate-900/80 hover:border-cyan-400/60 hover:text-white text-slate-300 font-bold text-xs leading-none cursor-pointer transition-colors"
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}

export interface JailaIntroClip {
  id: string;
  label: string;
  src: string;
  preserveAudio: boolean;
}

export type SessionGreetingMode =
  | { mode: 'executive-video'; clip: JailaIntroClip }
  | { mode: 'return-shuffle'; greetingIndex: number };

export type IntraDayReturnResult =
  | { triggered: true; greetingIndex: number }
  | { triggered: false; reason: 'tier1-not-completed' | 'away-too-short' };

export const MASTER_BOOT_DATE_KEY = 'jaila_master_boot_date';
export const INTRADAY_SHUFFLE_BAG_KEY = 'jaila_intraday_shuffle_bag';
export const INTRADAY_RETURN_THRESHOLD_MS = 15 * 60 * 1000;

// Backwards-compatible aliases used by existing DEV bar / callers
export const EXECUTIVE_INTRO_DATE_KEY = MASTER_BOOT_DATE_KEY;
export const GREETING_SHUFFLE_BAG_KEY = INTRADAY_SHUFFLE_BAG_KEY;
export const INTRO_CLIP_CURSOR_KEY = 'jai_executive_intro_cursor_v1';
export const LAST_SHUFFLED_GREETING_KEY = 'jai_last_shuffled_greeting_idx_v1';
const LEGACY_EXECUTIVE_INTRO_DATE_KEY = 'jai_last_executive_intro_date';

export const JAILA_INTRO_CLIPS: readonly JailaIntroClip[] = [
  {
    id: 'boot',
    label: 'Sovereign Vault Online',
    src: '/avatars/greeting-morning-shuffle/jaila-intro-boot.mp4',
    preserveAudio: true,
  },
  {
    id: 'welcome-1',
    label: 'Digital Architect',
    src: '/avatars/greeting-morning-shuffle/welcome-intro-1.mp4',
    preserveAudio: true,
  },
  {
    id: 'welcome-2',
    label: 'Ready When You Are',
    src: '/avatars/greeting-morning-shuffle/welcome-intro-2.mp4',
    preserveAudio: true,
  },
  {
    id: 'welcome-4',
    label: "Let's Build",
    src: '/avatars/greeting-morning-shuffle/welcome-intro-4.mp4',
    preserveAudio: true,
  },
];

// Safe storage adapter with automatic in-memory fallback when localStorage is unavailable
const memoryStorage = new Map<string, string>();

function readStorage(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(key);
    }
  } catch {
    // Fall back to in-memory storage if localStorage is blocked
  }
  return memoryStorage.has(key) ? memoryStorage.get(key)! : null;
}

function writeStorage(key: string, value: string): void {
  memoryStorage.set(key, value);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    }
  } catch {
    // Keep safely in memoryStorage
  }
}

function removeStorage(key: string): void {
  memoryStorage.delete(key);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage removal errors
  }
}

function fisherYatesShuffle(indices: number[]): number[] {
  const arr = [...indices];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function formatLocalIsoDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Zero-based day-of-year index (0 for Jan 1, 7 for Jan 8, etc.) in local calendar time.
 */
export function getDayOfYear(date: Date = new Date()): number {
  const startOfYear = new Date(date.getFullYear(), 0, 1);
  const currentDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.max(0, Math.round((currentDay.getTime() - startOfYear.getTime()) / 86400000));
}

export const ACTIVE_JAILA_WEEK_LOCK: 1 | 2 | 3 | 4 | 'auto' = 1;

/**
 * Tier 1 deterministic weekly master video selection:
 * Rotates across the 4 master clips by week of year (`Math.floor(dayOfYear / 7) % 4`)
 * across all 12 months.
 */
export function selectWeeklyMasterIntroClip(now: Date = new Date()): JailaIntroClip {
  if (ACTIVE_JAILA_WEEK_LOCK !== 'auto') {
    return JAILA_INTRO_CLIPS[ACTIVE_JAILA_WEEK_LOCK - 1];
  }
  const dayOfYear = getDayOfYear(now);
  const index = Math.floor(dayOfYear / 7) % JAILA_INTRO_CLIPS.length;
  return JAILA_INTRO_CLIPS[index];
}

/**
 * Cycles sequentially through the 4 custom executive video intros (used by sequential audition helpers).
 */
export function claimNextIntroClip(): JailaIntroClip {
  const count = JAILA_INTRO_CLIPS.length;
  const raw = readStorage(INTRO_CLIP_CURSOR_KEY);
  const parsed = raw !== null ? Number.parseInt(raw, 10) : 0;
  const currentIndex = Number.isFinite(parsed) ? ((parsed % count) + count) % count : 0;
  const nextCursor = (currentIndex + 1) % count;

  writeStorage(INTRO_CLIP_CURSOR_KEY, String(nextCursor));
  return JAILA_INTRO_CLIPS[currentIndex];
}

/**
 * Tier 2 persistent 48-item Fisher-Yates shuffle bag (`jaila_intraday_shuffle_bag`).
 * Draws without replacement and refills only after all 48 play, avoiding back-to-back repeats
 * across refill boundaries.
 */
export function claimNextShuffledGreeting(total = 48): number {
  if (!Number.isFinite(total) || total <= 1) {
    return 0;
  }

  const size = Math.floor(total);
  let bag: number[] = [];

  const rawBag = readStorage(INTRADAY_SHUFFLE_BAG_KEY);
  if (rawBag) {
    try {
      const parsed = JSON.parse(rawBag);
      if (Array.isArray(parsed)) {
        bag = parsed.filter(
          (n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < size
        );
      }
    } catch {
      bag = [];
    }
  }

  if (bag.length === 0) {
    const fresh = Array.from({ length: size }, (_, i) => i);
    bag = fisherYatesShuffle(fresh);

    // Prevent back-to-back repeat across bag regeneration boundary
    const rawLast = readStorage(LAST_SHUFFLED_GREETING_KEY);
    const lastIndex = rawLast !== null ? Number.parseInt(rawLast, 10) : Number.NaN;
    if (Number.isInteger(lastIndex) && bag.length > 1 && bag[bag.length - 1] === lastIndex) {
      const swapWith = bag[0];
      bag[0] = bag[bag.length - 1];
      bag[bag.length - 1] = swapWith;
    }
  }

  const nextIndex = bag.pop()!;
  writeStorage(INTRADAY_SHUFFLE_BAG_KEY, JSON.stringify(bag));
  writeStorage(LAST_SHUFFLED_GREETING_KEY, String(nextIndex));

  return nextIndex;
}

/**
 * Two-Tier Session Boot Gate:
 * - First open of the day (`jaila_master_boot_date !== YYYY-MM-DD`): stamps today's date
 *   and returns Tier 1 `{ mode: "executive-video", clip }` selected deterministically by week of year.
 * - Subsequent opens / unlocks the same day (`jaila_master_boot_date === today`): never repeats
 *   Tier 1 and returns `{ mode: "return-shuffle", greetingIndex }`.
 */
export function claimSessionGreetingMode(now: Date = new Date()): SessionGreetingMode {
  const today = formatLocalIsoDate(now);
  const lastDate = readStorage(MASTER_BOOT_DATE_KEY);

  if (lastDate !== today) {
    writeStorage(MASTER_BOOT_DATE_KEY, today);
    return {
      mode: 'executive-video',
      clip: selectWeeklyMasterIntroClip(now),
    };
  }

  return {
    mode: 'return-shuffle',
    greetingIndex: claimNextShuffledGreeting(48),
  };
}

/**
 * Tier 2 Intra-Day Return Governance (visibilitychange / pageshow):
 * Triggers ONLY after >= 15 minutes away AND ONLY when Tier 1 has already fired today
 * (`jaila_master_boot_date === today`), guaranteeing strict mutual exclusion with Tier 1.
 */
export function claimIntraDayReturnGreeting(
  awayDurationMs: number,
  now: Date = new Date(),
  total = 48
): IntraDayReturnResult {
  const today = formatLocalIsoDate(now);
  const masterBootDate = readStorage(MASTER_BOOT_DATE_KEY);

  if (masterBootDate !== today) {
    return { triggered: false, reason: 'tier1-not-completed' };
  }

  if (!Number.isFinite(awayDurationMs) || awayDurationMs < INTRADAY_RETURN_THRESHOLD_MS) {
    return { triggered: false, reason: 'away-too-short' };
  }

  return {
    triggered: true,
    greetingIndex: claimNextShuffledGreeting(total),
  };
}

export function resetDailyExecutiveGate(): void {
  removeStorage(MASTER_BOOT_DATE_KEY);
  removeStorage(LEGACY_EXECUTIVE_INTRO_DATE_KEY);
}

export function resetIntroPlaylistMemory(): void {
  removeStorage(MASTER_BOOT_DATE_KEY);
  removeStorage(LEGACY_EXECUTIVE_INTRO_DATE_KEY);
  removeStorage(INTRO_CLIP_CURSOR_KEY);
  removeStorage(INTRADAY_SHUFFLE_BAG_KEY);
  removeStorage(LAST_SHUFFLED_GREETING_KEY);
}

// ---------------------------------------------------------------------------
// 3-Tier Paced Thought Stream Governance
// ---------------------------------------------------------------------------

export type ThoughtStreamTier = 'short' | 'analytical' | 'complex';

export interface ThoughtStreamStep {
  code: string;
  label: string;
}

export interface ThoughtStreamPacingPlan {
  tier: ThoughtStreamTier;
  tierLabel: string;
  minMs: number;
  maxMs: number;
  targetMs: number;
  steps: readonly ThoughtStreamStep[];
}

export const THOUGHT_STREAM_STEPS: readonly ThoughtStreamStep[] = [
  { code: '01', label: 'Parsing Intent' },
  { code: '02', label: 'Sovereign Vault & Lexicon Check' },
  { code: '03', label: 'Reasoning Synthesis' },
  { code: '04', label: 'Acoustic & Expression Routing' },
] as const;

const COMPLEX_SYNTHESIS_REGEX =
  /\b(architect|architecture|system design|multi-part|multi-step|comprehensive|end-to-end|full-stack|fullstack|roadmap|blueprint|specification|migrate|migration|refactor the entire|design a complete|build a complete|step-by-step plan|deep dive)\b/i;

const ANALYTICAL_QUERY_REGEX =
  /\b(analyze|analyse|compare|contrast|explain why|explain how|evaluate|trade-?off|pros and cons|strategy|optimize|debug|diagnose|calculate|derive|prove|difference between|how does|why does|break down|summarize)\b/i;

/**
 * Classifies prompt complexity into 3 deterministic Thought Stream pacing tiers:
 * - short: 1.5s – 3.0s max (never > 3.0s)
 * - analytical: 6.0s – 8.0s
 * - complex (>180 chars or multi-part architecture prompts): 15.0s – 20.0s
 */
export function classifyThoughtStreamPacing(query: string): ThoughtStreamPacingPlan {
  const trimmed = query.trim();
  const len = trimmed.length;
  const questionMarks = (trimmed.match(/\?/g) || []).length;
  const multiPartMarkers = (trimmed.match(/(?:^|\s)(?:\d+[.)]|[-•])\s/g) || []).length;

  if (len > 180 || COMPLEX_SYNTHESIS_REGEX.test(trimmed) || questionMarks >= 2 || multiPartMarkers >= 2) {
    const ratio = Math.min(1, Math.max(0, (Math.max(len, 180) - 180) / 300));
    const targetMs = Math.min(20000, Math.max(15000, Math.round(15000 + ratio * 5000)));
    return {
      tier: 'complex',
      tierLabel: 'Deep Synthesis',
      minMs: 15000,
      maxMs: 20000,
      targetMs,
      steps: THOUGHT_STREAM_STEPS,
    };
  }

  if (len > 75 || ANALYTICAL_QUERY_REGEX.test(trimmed)) {
    const ratio = Math.min(1, Math.max(0, len / 180));
    const targetMs = Math.min(8000, Math.max(6000, Math.round(6000 + ratio * 2000)));
    return {
      tier: 'analytical',
      tierLabel: 'Analytical',
      minMs: 6000,
      maxMs: 8000,
      targetMs,
      steps: THOUGHT_STREAM_STEPS,
    };
  }

  const ratio = Math.min(1, Math.max(0, len / 75));
  const targetMs = Math.min(3000, Math.max(1500, Math.round(1500 + ratio * 1500)));
  return {
    tier: 'short',
    tierLabel: 'Direct',
    minMs: 1500,
    maxMs: 3000,
    targetMs,
    steps: THOUGHT_STREAM_STEPS,
  };
}

// ---------------------------------------------------------------------------
// Unified Speech Play / Pause Toggle State Machine (▶ ↔ ")
// ---------------------------------------------------------------------------

export type SpeechPlaybackStatus = 'idle' | 'playing' | 'paused';
export type SpeechToggleIcon = 'play-triangle' | 'pause-quotes';
export type SpeechToggleAction = 'start' | 'pause' | 'resume';

export function getSpeechToggleIcon(status: SpeechPlaybackStatus): SpeechToggleIcon {
  return status === 'playing' ? 'pause-quotes' : 'play-triangle';
}

export function resolveSpeechToggleTransition(
  currentStatus: SpeechPlaybackStatus,
  isSameTarget: boolean
): {
  action: SpeechToggleAction;
  nextStatus: SpeechPlaybackStatus;
  nextIcon: SpeechToggleIcon;
} {
  if (currentStatus === 'playing' && isSameTarget) {
    return {
      action: 'pause',
      nextStatus: 'paused',
      nextIcon: 'play-triangle',
    };
  }

  if (currentStatus === 'paused' && isSameTarget) {
    return {
      action: 'resume',
      nextStatus: 'playing',
      nextIcon: 'pause-quotes',
    };
  }

  return {
    action: 'start',
    nextStatus: 'playing',
    nextIcon: 'pause-quotes',
  };
}

// ---------------------------------------------------------------------------
// End-of-Reply Smile (2.5s) -> Settle (1.4s) & Barge-In Cancellation Controller
// ---------------------------------------------------------------------------

export const JAILA_SMILE_TIMINGS = {
  END_OF_REPLY_SMILE_MS: 2500,
  POST_SMILE_SETTLE_MS: 1400,
  IDLE_MICRO_LIFE_WAIT_MS: 14000,
  IDLE_MICRO_LIFE_SMILE_MS: 2500,
  FRAME_PAINT_MAX_GUARD_MS: 120,
  CROSSFADE_MS: 180,
} as const;

export type SmilePhase = 'idle' | 'smiling' | 'settling';

export interface EndOfReplySmileController {
  getPhase: () => SmilePhase;
  triggerEndOfReplySmile: () => void;
  cancelOnBargeIn: () => void;
  dispose: () => void;
}

/**
 * Coordinates the 2.5s end-of-reply smile -> 1.4s settle back to jaila-idle.mp4,
 * with instant cancellation on mic barge-in.
 */
export function createEndOfReplySmileController(
  onPhaseChange: (phase: SmilePhase) => void
): EndOfReplySmileController {
  let phase: SmilePhase = 'idle';
  let smileTimer: ReturnType<typeof setTimeout> | null = null;
  let settleTimer: ReturnType<typeof setTimeout> | null = null;

  const clearTimers = () => {
    if (smileTimer !== null) {
      clearTimeout(smileTimer);
      smileTimer = null;
    }
    if (settleTimer !== null) {
      clearTimeout(settleTimer);
      settleTimer = null;
    }
  };

  const setPhase = (next: SmilePhase) => {
    if (phase === next) return;
    phase = next;
    onPhaseChange(next);
  };

  return {
    getPhase: () => phase,
    triggerEndOfReplySmile: () => {
      clearTimers();
      setPhase('smiling');
      smileTimer = setTimeout(() => {
        smileTimer = null;
        setPhase('settling');
        settleTimer = setTimeout(() => {
          settleTimer = null;
          setPhase('idle');
        }, JAILA_SMILE_TIMINGS.POST_SMILE_SETTLE_MS);
      }, JAILA_SMILE_TIMINGS.END_OF_REPLY_SMILE_MS);
    },
    cancelOnBargeIn: () => {
      clearTimers();
      setPhase('idle');
    },
    dispose: () => {
      clearTimers();
      phase = 'idle';
    },
  };
}

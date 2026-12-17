import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('../src/utils/firebase', () => ({
  auth: {},
  db: {},
  googleProvider: {},
  loginWithGoogle: vi.fn(),
  loginAnonymously: vi.fn(),
  logoutUser: vi.fn(),
  getAuthToken: vi.fn(async () => null),
  getAuthHeaders: vi.fn(async (extra: Record<string, string> = {}) => ({ ...extra })),
  saveUserProfile: vi.fn(async () => {}),
  saveChatMessage: vi.fn(async () => {}),
  subscribeToChatHistory: vi.fn(() => () => {}),
}));

import { EASTER_EGGS, matchEasterEgg } from '../src/utils/easterEggs';
import {
  JAI_GREETINGS_VAULT,
  HOLIDAY_GREETING,
  FALLBACK_GREETING,
  resolveLanguage,
  isMorningWindow,
  getSmartGreeting,
  resetGreetingMemory,
} from '../src/utils/greetingsVault';
import {
  LOCAL_DICTIONARY,
  evaluateLocalMath,
  resolveDictionaryQuery,
  processTier1Offline,
  breakTextIntoChunks,
} from '../src/utils/vaultData';
import {
  EXECUTIVE_INTRO_DATE_KEY,
  GREETING_SHUFFLE_BAG_KEY,
  MASTER_BOOT_DATE_KEY,
  INTRADAY_SHUFFLE_BAG_KEY,
  INTRADAY_RETURN_THRESHOLD_MS,
  JAILA_INTRO_CLIPS,
  JAILA_SMILE_TIMINGS,
  THOUGHT_STREAM_STEPS,
  claimNextIntroClip,
  claimNextShuffledGreeting,
  claimSessionGreetingMode,
  claimIntraDayReturnGreeting,
  selectWeeklyMasterIntroClip,
  getDayOfYear,
  classifyThoughtStreamPacing,
  getSpeechToggleIcon,
  resolveSpeechToggleTransition,
  createEndOfReplySmileController,
  resetDailyExecutiveGate,
  resetIntroPlaylistMemory,
  type SmilePhase,
} from '../src/utils/jailaIntroPlaylist';
import {
  POETIC_SPARKS,
  THOUGHT_STREAM_PHRASES,
  getInitialShowDevDock,
  isDevDockHotkey,
  createSecretKnockDetector,
  sanitizeForSpeech,
} from '../src/App';

describe('Easter Eggs Registry (src/utils/easterEggs.ts)', () => {
  it('registers Birthday Bash and Juggling Party Trick with preserveAudio enabled', () => {
    const birthday = EASTER_EGGS.find((egg) => egg.id === 'birthday');
    const juggle = EASTER_EGGS.find((egg) => egg.id === 'juggle');

    expect(birthday).toBeDefined();
    expect(birthday?.name).toBe('Birthday Bash');
    expect(birthday?.videoSrc).toBe('/avatars/jaila-birthday.mp4');
    expect(birthday?.preserveAudio).toBe(true);

    expect(juggle).toBeDefined();
    expect(juggle?.name).toBe('Juggling Party Trick');
    expect(juggle?.videoSrc).toBe('/avatars/jaila-juggle.mp4');
    expect(juggle?.preserveAudio).toBe(true);
  });

  it('matches Birthday Bash case-insensitively with normalized whitespace, typos, and natural phrases', () => {
    const phrases = [
      'Happy Birthday JAILA!',
      '   IT\u2019S   MY   BIRTHDAY today  ',
      "hey, it's my birthday!",
      'its my birthday!!',
      'Celebrating a BIRTHDAY soon',
      'happy birhday to me',
      'is it my BDAY?',
      'Happy B-Day!',
      'Please wish me happy!',
      'Congratulate me today!',
    ];

    for (const phrase of phrases) {
      const matched = matchEasterEgg(phrase);
      expect(matched).not.toBeNull();
      expect(matched?.id).toBe('birthday');
      expect(matched?.preserveAudio).toBe(true);
    }
  });

  it('matches Juggling Party Trick phrases case-insensitively and preserves audio', () => {
    const phrases = [
      'Can you JUGGLE for me?',
      'Do a   PARTY   TRICK!',
      'SHOW ME A TRICK please',
      'Entertain Me right now',
      'show me something fun',
    ];

    for (const phrase of phrases) {
      const matched = matchEasterEgg(phrase);
      expect(matched).not.toBeNull();
      expect(matched?.id).toBe('juggle');
      expect(matched?.preserveAudio).toBe(true);
    }
  });

  it('registers Hidden Gym Spark (JAILA-MOTIV-01) with preserveAudio and 5 modular branch stubs', () => {
    const motivation = EASTER_EGGS.find((egg) => egg.id === 'motivation');

    expect(motivation).toBeDefined();
    expect(motivation?.name).toBe('Hidden Gym Spark (Candyland Park)');
    expect(motivation?.videoSrc).toBe('/avatars/jaila-motiv-01.mp4');
    expect(motivation?.preserveAudio).toBe(true);
    expect(motivation?.branches).toEqual([
      { id: 'clip_02_lunges', label: 'Weighted Lunges', videoSrc: null },
      { id: 'clip_03_pushups', label: 'Push-Ups', videoSrc: null },
      { id: 'clip_04_crunches', label: 'Sit-Ups & Crunches', videoSrc: null },
      { id: 'clip_05_pullups', label: 'Pull-Ups', videoSrc: null },
      { id: 'clip_06_curls', label: 'More Curls', videoSrc: null },
    ]);
  });

  it('matches Hidden Gym Spark phrases case-insensitively with normalized apostrophes and whitespace', () => {
    const phrases = [
      'Let\u2019s go to the gym!',
      '  LETS   GO   TO   THE   GYM  ',
      'Can you motivate me for the gym today?',
      'Workout with me JAILA',
      'Show me how to do dumbbells please',
      'I need some GYM MOTIVATION',
      "Let's move!",
    ];

    for (const phrase of phrases) {
      const matched = matchEasterEgg(phrase);
      expect(matched).not.toBeNull();
      expect(matched?.id).toBe('motivation');
      expect(matched?.videoSrc).toBe('/avatars/jaila-motiv-01.mp4');
      expect(matched?.preserveAudio).toBe(true);
    }
  });

  it('matches widened natural-language gym, workout, fitness, and voice-dictation motivation variants', () => {
    const widePhrases = [
      'Pump me up, JAILA!',
      'Get me hyped right now!',
      'Are you training with me today?',
      'I am lifting weights after work.',
      'Time for jump rope and calisthenics!',
      'Let’s do 20 push-ups and lunges.',
      'Ready to break a sweat!',
      'You are so motivating when exercising!',
      'Can we do sit-ups, crunches, and pull-ups?',
    ];

    for (const phrase of widePhrases) {
      const matched = matchEasterEgg(phrase);
      expect(matched).not.toBeNull();
      expect(matched?.id).toBe('motivation');
      expect(matched?.videoSrc).toBe('/avatars/jaila-motiv-01.mp4');
      expect(matched?.preserveAudio).toBe(true);
    }
  });

  it('returns null for non-matching, empty, or whitespace-only inputs', () => {
    expect(matchEasterEgg('')).toBeNull();
    expect(matchEasterEgg('    \t\n  ')).toBeNull();
    expect(matchEasterEgg('Tell me about quantum physics')).toBeNull();
  });
});

describe('Greetings Vault (src/utils/greetingsVault.ts)', () => {
  beforeEach(() => {
    resetGreetingMemory();
  });

  afterEach(() => {
    resetGreetingMemory();
    vi.unstubAllGlobals();
  });

  it('contains 48 monthly entries (4 per month) with non-empty EN and ES translations', () => {
    expect(JAI_GREETINGS_VAULT).toHaveLength(48);

    for (let month = 1; month <= 12; month++) {
      const monthEntries = JAI_GREETINGS_VAULT.filter((g) => g.month === month);
      expect(monthEntries).toHaveLength(4);
      for (const entry of monthEntries) {
        expect(entry.translations.en.trim().length).toBeGreaterThan(0);
        expect(entry.translations.es.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('resolves bilingual EN/ES language preferences accurately', () => {
    expect(resolveLanguage('en')).toBe('en');
    expect(resolveLanguage('en-US')).toBe('en');
    expect(resolveLanguage('es')).toBe('es');
    expect(resolveLanguage('es-MX')).toBe('es');
    expect(resolveLanguage('Spanish')).toBe('es');

    const morningDate = new Date(2026, 4, 15, 8, 30, 0); // May 15, 8:30 AM local
    const enGreeting = getSmartGreeting({
      language: 'en',
      now: morningDate,
      markDelivered: false,
    });
    expect(enGreeting.language).toBe('en');
    expect(enGreeting.text).toBe(enGreeting.translations.en);
    expect(enGreeting.month).toBe(5);

    resetGreetingMemory();

    const esGreeting = getSmartGreeting({
      language: 'es-CO',
      now: morningDate,
      markDelivered: false,
    });
    expect(esGreeting.language).toBe('es');
    expect(esGreeting.text).toBe(esGreeting.translations.es);
    expect(esGreeting.month).toBe(5);

    const holidayEs = getSmartGreeting({
      language: 'es',
      holidayMode: true,
      now: morningDate,
    });
    expect(holidayEs.id).toBe(HOLIDAY_GREETING.id);
    expect(holidayEs.text).toBe(HOLIDAY_GREETING.translations.es);
  });

  it('enforces local-time morning window and once-per-day delivery gating', () => {
    expect(isMorningWindow(new Date(2026, 4, 15, 4, 59, 0))).toBe(false);
    expect(isMorningWindow(new Date(2026, 4, 15, 5, 0, 0))).toBe(true);
    expect(isMorningWindow(new Date(2026, 4, 15, 11, 59, 0))).toBe(true);
    expect(isMorningWindow(new Date(2026, 4, 15, 12, 0, 0))).toBe(false);

    // Outside morning window with enforceMorningWindow enabled -> fallback, no auto-deliver
    const afternoon = new Date(2026, 4, 15, 15, 30, 0);
    const afternoonRes = getSmartGreeting({
      language: 'en',
      now: afternoon,
      enforceMorningWindow: true,
    });
    expect(afternoonRes.id).toBe(FALLBACK_GREETING.id);
    expect(afternoonRes.isMorning).toBe(false);
    expect(afternoonRes.shouldAutoDeliver).toBe(false);

    // First morning delivery on May 15 -> eligible to auto-deliver once
    const morningFirst = new Date(2026, 4, 15, 8, 0, 0);
    const first = getSmartGreeting({
      language: 'en',
      now: morningFirst,
      enforceMorningWindow: true,
    });
    expect(first.isMorning).toBe(true);
    expect(first.alreadyDeliveredToday).toBe(false);
    expect(first.shouldAutoDeliver).toBe(true);

    // Second check later that same morning -> same greeting, already delivered, no re-delivery
    const morningRepeat = new Date(2026, 4, 15, 10, 15, 0);
    const second = getSmartGreeting({
      language: 'en',
      now: morningRepeat,
      enforceMorningWindow: true,
    });
    expect(second.id).toBe(first.id);
    expect(second.alreadyDeliveredToday).toBe(true);
    expect(second.shouldAutoDeliver).toBe(false);
    expect(second.localDateKey).toBe(first.localDateKey);
  });

  it('avoids back-to-back repeats across consecutive days via anti-repeat tracking', () => {
    const day1 = getSmartGreeting({
      language: 'en',
      now: new Date(2026, 6, 10, 8, 0, 0), // July 10
    });
    const day2 = getSmartGreeting({
      language: 'en',
      now: new Date(2026, 6, 11, 8, 0, 0), // July 11
    });
    const day3 = getSmartGreeting({
      language: 'en',
      now: new Date(2026, 6, 12, 8, 0, 0), // July 12
    });

    expect(day1.shouldAutoDeliver).toBe(true);
    expect(day2.shouldAutoDeliver).toBe(true);
    expect(day2.alreadyDeliveredToday).toBe(false);
    expect(day2.id).not.toBe(day1.id);
    expect(day3.id).not.toBe(day2.id);
  });
});

describe('Offline Sovereign Vault (src/utils/vaultData.ts)', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { onLine: false, language: 'en-US' });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('evaluates deterministic local arithmetic and rejects non-math expressions', () => {
    expect(evaluateLocalMath('2 + 2')).toBe('The answer is 4');
    expect(evaluateLocalMath('What is (12 * 8) / 4?')).toBe('The answer is 24');
    expect(evaluateLocalMath('calculate 15 - 3.5 = ?')).toBe('The answer is 11.5');

    expect(evaluateLocalMath('')).toBeNull();
    expect(evaluateLocalMath('hello world')).toBeNull();
    expect(evaluateLocalMath('process.exit(1)')).toBeNull();
    expect(evaluateLocalMath('alert(1)')).toBeNull();
  });

  it('resolves exact and substring Sovereign Lexicon lookups and handles offline unmapped terms', async () => {
    expect(Object.keys(LOCAL_DICTIONARY).length).toBeGreaterThan(20);

    const exact = await resolveDictionaryQuery('jaiverse');
    expect(exact).toContain('Tier 1: Sovereign Lexicon');
    expect(exact).toContain('JaiVerse');

    const substring = await resolveDictionaryQuery('Please define PETRACODE for me');
    expect(substring).toContain('Tier 1: Sovereign Lexicon');
    expect(substring).toContain('Petracode');

    const unmapped = await resolveDictionaryQuery('zzzunmappedterm999');
    expect(unmapped).toContain('Offline Analysis');
    expect(unmapped).toContain('unmapped');
  });

  it('processes Tier 1 offline math and Sovereign History Vault queries', () => {
    expect(processTier1Offline('What is 7 * 9?')).toBe('The answer is 63');

    const mayaRes = processTier1Offline('Tell me about Maya vigesimal mathematics');
    expect(mayaRes).not.toBeNull();
    expect(mayaRes).toContain('Sovereign History Vault');
    expect(mayaRes).toContain('Maya Base-20');

    const quipuRes = processTier1Offline('Explain Inca quipu knotted telemetry');
    expect(quipuRes).not.toBeNull();
    expect(quipuRes).toContain('Inca Quipu');
  });

  it('chunks TTS text along grammatical boundaries while stripping markdown markers', () => {
    const sample =
      '**Welcome to JAIVERSE.** ## This is sentence two with plenty of clarity! ' +
      'Here is a third sentence that ensures we cross the chunk boundary cleanly. ' +
      'Finally, sentence four wraps up the spoken output safely.';

    const chunks = breakTextIntoChunks(sample, 90);
    expect(chunks.length).toBeGreaterThan(1);

    for (const chunk of chunks) {
      expect(chunk).not.toMatch(/[*#]/);
      expect(chunk.length).toBeGreaterThan(2);
      expect(chunk.length).toBeLessThanOrEqual(90);
    }

    const joined = chunks.join(' ');
    expect(joined).toContain('Welcome to JAIVERSE.');
    expect(joined).toContain('sentence four wraps up the spoken output safely.');

    // Tiny fragments (<= 2 chars) are filtered out
    expect(breakTextIntoChunks('Hi')).toEqual([]);
  });
});

describe('Daily Executive Intro Gate & 48-Greeting Shuffle Bag (src/utils/jailaIntroPlaylist.ts)', () => {
  const createMemoryLocalStorage = () => {
    const store = new Map<string, string>();
    return {
      getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
      setItem: (key: string, value: string) => {
        store.set(key, String(value));
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => {
        store.clear();
      },
    };
  };

  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryLocalStorage());
    resetIntroPlaylistMemory();
  });

  afterEach(() => {
    resetIntroPlaylistMemory();
    vi.unstubAllGlobals();
  });

  it('cycles sequentially through the 4 greeting-morning-shuffle clips and wraps back to boot', () => {
    expect(JAILA_INTRO_CLIPS).toHaveLength(4);
    expect(JAILA_INTRO_CLIPS.map((c) => ({ id: c.id, label: c.label, src: c.src }))).toEqual([
      {
        id: 'boot',
        label: 'Sovereign Vault Online',
        src: '/avatars/greeting-morning-shuffle/jaila-intro-boot.mp4',
      },
      {
        id: 'welcome-1',
        label: 'Digital Architect',
        src: '/avatars/greeting-morning-shuffle/welcome-intro-1.mp4',
      },
      {
        id: 'welcome-2',
        label: 'Ready When You Are',
        src: '/avatars/greeting-morning-shuffle/welcome-intro-2.mp4',
      },
      {
        id: 'welcome-4',
        label: "Let's Build",
        src: '/avatars/greeting-morning-shuffle/welcome-intro-4.mp4',
      },
    ]);

    const sequence = [
      claimNextIntroClip().id,
      claimNextIntroClip().id,
      claimNextIntroClip().id,
      claimNextIntroClip().id,
      claimNextIntroClip().id,
    ];
    expect(sequence).toEqual(['boot', 'welcome-1', 'welcome-2', 'welcome-4', 'boot']);
  });

  it('returns weekly deterministic Tier 1 executive-video on first visit of the day and never repeats same day', () => {
    const day1Morning = new Date(2026, 0, 1, 9, 0, 0); // Jan 1 -> dayOfYear 0 -> week 0 -> clip[0] ('boot')
    const day1Afternoon = new Date(2026, 0, 1, 15, 30, 0);
    const week2Morning = new Date(2026, 0, 8, 9, 0, 0); // Jan 8 -> dayOfYear 7 -> week 1 -> clip[1] ('welcome-1')

    expect(MASTER_BOOT_DATE_KEY).toBe('jaila_master_boot_date');
    expect(INTRADAY_SHUFFLE_BAG_KEY).toBe('jaila_intraday_shuffle_bag');

    const firstVisit = claimSessionGreetingMode(day1Morning);
    expect(firstVisit.mode).toBe('executive-video');
    if (firstVisit.mode === 'executive-video') {
      expect(firstVisit.clip.id).toBe('boot');
      expect(firstVisit.clip.src).toBe('/avatars/greeting-morning-shuffle/jaila-intro-boot.mp4');
    }
    expect(localStorage.getItem(MASTER_BOOT_DATE_KEY)).toBe('2026-01-01');
    expect(localStorage.getItem(EXECUTIVE_INTRO_DATE_KEY)).toBe('2026-01-01');

    // Lock/unlock or revisit later the same day must NOT repeat Tier 1
    const returnVisit = claimSessionGreetingMode(day1Afternoon);
    expect(returnVisit.mode).toBe('return-shuffle');
    if (returnVisit.mode === 'return-shuffle') {
      expect(returnVisit.greetingIndex).toBeGreaterThanOrEqual(0);
      expect(returnVisit.greetingIndex).toBeLessThan(48);
    }

    // Next week's first visit deterministically selects week 1 clip ('welcome-1')
    const nextWeekVisit = claimSessionGreetingMode(week2Morning);
    expect(nextWeekVisit.mode).toBe('executive-video');
    if (nextWeekVisit.mode === 'executive-video') {
      expect(nextWeekVisit.clip.id).toBe('welcome-1');
      expect(nextWeekVisit.clip.src).toBe('/avatars/greeting-morning-shuffle/welcome-intro-1.mp4');
    }
  });

  it('rotates Tier 1 weekly master videos deterministically across all 12 months via Math.floor(dayOfYear / 7) % 4', () => {
    const sampleDates = [
      new Date(2026, 0, 1),   // Jan 1 -> day 0 -> week 0 -> idx 0
      new Date(2026, 0, 8),   // Jan 8 -> day 7 -> week 1 -> idx 1
      new Date(2026, 0, 15),  // Jan 15 -> day 14 -> week 2 -> idx 2
      new Date(2026, 0, 22),  // Jan 22 -> day 21 -> week 3 -> idx 3
      new Date(2026, 0, 29),  // Jan 29 -> day 28 -> week 4 -> idx 0
      new Date(2026, 6, 15),  // Jul 15
      new Date(2026, 11, 25), // Dec 25
    ];

    for (const date of sampleDates) {
      const expectedIdx = Math.floor(getDayOfYear(date) / 7) % 4;
      const clip = selectWeeklyMasterIntroClip(date);
      expect(clip.id).toBe(JAILA_INTRO_CLIPS[expectedIdx].id);
    }
  });

  it('enforces strict mutual exclusion between Tier 1 and Tier 2 intra-day return greetings (>= 15 min threshold)', () => {
    const today = new Date(2026, 4, 15, 11, 0, 0);

    // Before Tier 1 has fired today, Tier 2 MUST NOT trigger even if away >= 15 minutes
    const beforeTier1 = claimIntraDayReturnGreeting(INTRADAY_RETURN_THRESHOLD_MS + 60000, today);
    expect(beforeTier1).toEqual({ triggered: false, reason: 'tier1-not-completed' });

    // Fire Tier 1 for today
    const tier1 = claimSessionGreetingMode(today);
    expect(tier1.mode).toBe('executive-video');
    expect(localStorage.getItem(MASTER_BOOT_DATE_KEY)).toBe('2026-05-15');

    // Away < 15 minutes must NOT trigger Tier 2
    const tooShort = claimIntraDayReturnGreeting(INTRADAY_RETURN_THRESHOLD_MS - 1000, today);
    expect(tooShort).toEqual({ triggered: false, reason: 'away-too-short' });

    // Away >= 15 minutes on the same day after Tier 1 fires triggers Tier 2 from the 48-item shuffle bag
    const seen = new Set<number>();
    for (let i = 0; i < 48; i++) {
      const res = claimIntraDayReturnGreeting(INTRADAY_RETURN_THRESHOLD_MS, today);
      expect(res.triggered).toBe(true);
      if (res.triggered) {
        seen.add(res.greetingIndex);
      }
    }
    expect(seen.size).toBe(48);
  });

  it('rotates all 48 greetings via persisted Fisher-Yates shuffle bag without duplicates or boundary repeats', () => {
    const firstCycle: number[] = [];
    for (let i = 0; i < 48; i++) {
      firstCycle.push(claimNextShuffledGreeting(48));
    }

    // All 48 indices seen exactly once in the first full cycle
    expect(new Set(firstCycle).size).toBe(48);
    expect(Math.min(...firstCycle)).toBe(0);
    expect(Math.max(...firstCycle)).toBe(47);
    expect(localStorage.getItem(GREETING_SHUFFLE_BAG_KEY)).toBe('[]');

    // Regenerating a fresh bag must not repeat the last popped index back-to-back
    const firstOfSecondCycle = claimNextShuffledGreeting(48);
    expect(firstOfSecondCycle).not.toBe(firstCycle[47]);
    const remainingBag = JSON.parse(localStorage.getItem(GREETING_SHUFFLE_BAG_KEY) || '[]');
    expect(remainingBag).toHaveLength(47);
  });

  it('resets only the daily executive gate via resetDailyExecutiveGate while keeping all 4 clips preserveAudio enabled', () => {
    for (const clip of JAILA_INTRO_CLIPS) {
      expect(clip.preserveAudio).toBe(true);
    }

    const sameDay = new Date(2026, 11, 13, 10, 0, 0);
    const expectedClip = selectWeeklyMasterIntroClip(sameDay);
    const first = claimSessionGreetingMode(sameDay);
    expect(first.mode).toBe('executive-video');
    expect(localStorage.getItem(MASTER_BOOT_DATE_KEY)).toBe('2026-12-13');

    // Same-day return visit normally uses return-shuffle
    expect(claimSessionGreetingMode(sameDay).mode).toBe('return-shuffle');

    // Resetting the daily gate clears jaila_master_boot_date so refresh re-triggers the weekly Tier 1 video
    resetDailyExecutiveGate();
    expect(localStorage.getItem(MASTER_BOOT_DATE_KEY)).toBeNull();

    const afterReset = claimSessionGreetingMode(sameDay);
    expect(afterReset.mode).toBe('executive-video');
    if (afterReset.mode === 'executive-video') {
      expect(afterReset.clip.id).toBe(expectedClip.id);
    }
  });
});

describe('3-Tier Paced Thought Stream Governance', () => {
  it('bounds short/direct queries strictly between 1.5s and 3.0s (never > 3.0s)', () => {
    const shortQueries = ['Hi JAILA', 'What is 2 + 2?', 'Define JAIVERSE', 'Good morning!'];
    for (const q of shortQueries) {
      const plan = classifyThoughtStreamPacing(q);
      expect(plan.tier).toBe('short');
      expect(plan.minMs).toBe(1500);
      expect(plan.maxMs).toBe(3000);
      expect(plan.targetMs).toBeGreaterThanOrEqual(1500);
      expect(plan.targetMs).toBeLessThanOrEqual(3000);
      expect(plan.steps).toEqual(THOUGHT_STREAM_STEPS);
    }
  });

  it('bounds demanding/analytical queries between 6.0s and 8.0s', () => {
    const analyticalQueries = [
      'Compare React server components and client islands',
      'Explain why quantum decoherence limits qubit coherence times',
      'Analyze the trade-offs between SQL and document databases',
    ];
    for (const q of analyticalQueries) {
      const plan = classifyThoughtStreamPacing(q);
      expect(plan.tier).toBe('analytical');
      expect(plan.minMs).toBe(6000);
      expect(plan.maxMs).toBe(8000);
      expect(plan.targetMs).toBeGreaterThanOrEqual(6000);
      expect(plan.targetMs).toBeLessThanOrEqual(8000);
      expect(plan.steps).toHaveLength(4);
    }
  });

  it('bounds long (>180 chars) or multi-part architecture synthesis queries between 15.0s and 20.0s', () => {
    const longPrompt =
      'Design a resilient distributed telemetry pipeline that ingests edge sensor streams across multiple geographic regions, normalizes timestamps under clock skew, persists time-series shards with deterministic compaction, and surfaces anomaly alerts in real time.';
    const archPrompt = 'Provide a full-stack architecture blueprint for a sovereign local-first assistant.';

    for (const q of [longPrompt, archPrompt]) {
      const plan = classifyThoughtStreamPacing(q);
      expect(plan.tier).toBe('complex');
      expect(plan.minMs).toBe(15000);
      expect(plan.maxMs).toBe(20000);
      expect(plan.targetMs).toBeGreaterThanOrEqual(15000);
      expect(plan.targetMs).toBeLessThanOrEqual(20000);
      expect(plan.steps.map((s) => `${s.code} · ${s.label}`)).toEqual([
        '01 · Parsing Intent',
        '02 · Sovereign Vault & Lexicon Check',
        '03 · Reasoning Synthesis',
        '04 · Acoustic & Expression Routing',
      ]);
    }
  });
});

describe('Unified Speech Play / Pause Toggle State Machine (▶ ↔ ")', () => {
  it('renders play-triangle when idle or paused and pause-quotes when actively playing', () => {
    expect(getSpeechToggleIcon('idle')).toBe('play-triangle');
    expect(getSpeechToggleIcon('paused')).toBe('play-triangle');
    expect(getSpeechToggleIcon('playing')).toBe('pause-quotes');
  });

  it('toggles cleanly between start, pause, resume, and switching targets', () => {
    // Idle -> click starts playback and flips icon to twin quote dashes (")
    expect(resolveSpeechToggleTransition('idle', false)).toEqual({
      action: 'start',
      nextStatus: 'playing',
      nextIcon: 'pause-quotes',
    });

    // Playing same message -> click pauses and flips icon back to triangle (▶)
    expect(resolveSpeechToggleTransition('playing', true)).toEqual({
      action: 'pause',
      nextStatus: 'paused',
      nextIcon: 'play-triangle',
    });

    // Paused same message -> click resumes and flips icon to twin quote dashes (")
    expect(resolveSpeechToggleTransition('paused', true)).toEqual({
      action: 'resume',
      nextStatus: 'playing',
      nextIcon: 'pause-quotes',
    });

    // Playing message A, user clicks message B -> starts message B with twin quote dashes (")
    expect(resolveSpeechToggleTransition('playing', false)).toEqual({
      action: 'start',
      nextStatus: 'playing',
      nextIcon: 'pause-quotes',
    });
  });
});

describe('End-of-Reply Smile (2.5s -> 1.4s Settle) & Mic Barge-In Cancellation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('transitions idle -> smiling (2.5s) -> settling (1.4s) -> idle after speech playback finishes', () => {
    const phases: SmilePhase[] = [];
    const controller = createEndOfReplySmileController((phase) => phases.push(phase));

    expect(controller.getPhase()).toBe('idle');
    controller.triggerEndOfReplySmile();
    expect(controller.getPhase()).toBe('smiling');
    expect(phases).toEqual(['smiling']);

    // Still smiling right before 2.5s
    vi.advanceTimersByTime(JAILA_SMILE_TIMINGS.END_OF_REPLY_SMILE_MS - 10);
    expect(controller.getPhase()).toBe('smiling');

    // Crosses 2.5s -> enters 1.4s settle phase
    vi.advanceTimersByTime(10);
    expect(controller.getPhase()).toBe('settling');
    expect(phases).toEqual(['smiling', 'settling']);

    // Still settling right before 1.4s
    vi.advanceTimersByTime(JAILA_SMILE_TIMINGS.POST_SMILE_SETTLE_MS - 10);
    expect(controller.getPhase()).toBe('settling');

    // Crosses 1.4s -> settles cleanly back into idle
    vi.advanceTimersByTime(10);
    expect(controller.getPhase()).toBe('idle');
    expect(phases).toEqual(['smiling', 'settling', 'idle']);

    controller.dispose();
  });

  it('cancels any active smile or settle timer immediately on mic barge-in', () => {
    const phases: SmilePhase[] = [];
    const controller = createEndOfReplySmileController((phase) => phases.push(phase));

    controller.triggerEndOfReplySmile();
    expect(controller.getPhase()).toBe('smiling');

    vi.advanceTimersByTime(1000);
    controller.cancelOnBargeIn();
    expect(controller.getPhase()).toBe('idle');
    expect(phases).toEqual(['smiling', 'idle']);

    // Advancing well past 2.5s + 1.4s must NOT emit any stale settling/idle callbacks
    vi.advanceTimersByTime(10000);
    expect(controller.getPhase()).toBe('idle');
    expect(phases).toEqual(['smiling', 'idle']);

    controller.dispose();
  });
});

describe('Secret Dev Dock Toggle Governance (src/App.tsx)', () => {
  it('defaults showDevDock to false unless ?dev=1 is present in query string', () => {
    expect(getInitialShowDevDock('')).toBe(false);
    expect(getInitialShowDevDock('?mode=preview')).toBe(false);
    expect(getInitialShowDevDock('?dev=0')).toBe(false);
    expect(getInitialShowDevDock('?dev=true')).toBe(false);
    expect(getInitialShowDevDock('?dev=1')).toBe(true);
    expect(getInitialShowDevDock('?foo=bar&dev=1&baz=2')).toBe(true);
  });

  it('matches Ctrl+Shift+D (Win/Linux) and Cmd+Shift+D (macOS) hotkey cleanly', () => {
    expect(isDevDockHotkey({ key: 'D', ctrlKey: true, shiftKey: true })).toBe(true);
    expect(isDevDockHotkey({ key: 'd', ctrlKey: true, shiftKey: true })).toBe(true);
    expect(isDevDockHotkey({ key: 'D', metaKey: true, shiftKey: true })).toBe(true);
    expect(isDevDockHotkey({ key: 'd', metaKey: true, shiftKey: true })).toBe(true);

    // Non-matching combinations must not toggle
    expect(isDevDockHotkey({ key: 'd', ctrlKey: true, shiftKey: false })).toBe(false);
    expect(isDevDockHotkey({ key: 'd', ctrlKey: false, metaKey: false, shiftKey: true })).toBe(false);
    expect(isDevDockHotkey({ key: 'k', ctrlKey: true, shiftKey: true })).toBe(false);
    expect(isDevDockHotkey({ key: 'd', ctrlKey: true, shiftKey: true, altKey: true })).toBe(false);
  });

  it('triggers toggle on 5 consecutive logo taps within 2.5 seconds and ignores spaced taps', () => {
    const knock = createSecretKnockDetector(5, 2500);

    // 4 rapid taps do not trigger yet
    expect(knock.registerTap(1000)).toBe(false);
    expect(knock.registerTap(1300)).toBe(false);
    expect(knock.registerTap(1600)).toBe(false);
    expect(knock.registerTap(1900)).toBe(false);

    // 5th tap within 2.5s triggers toggle and resets the counter
    expect(knock.registerTap(2200)).toBe(true);

    // Next single tap starts fresh and does not immediately re-trigger
    expect(knock.registerTap(2400)).toBe(false);

    // Taps spaced beyond the 2.5s window expire old taps and do not trigger
    const slowKnock = createSecretKnockDetector(5, 2500);
    expect(slowKnock.registerTap(0)).toBe(false);
    expect(slowKnock.registerTap(700)).toBe(false);
    expect(slowKnock.registerTap(1400)).toBe(false);
    expect(slowKnock.registerTap(2100)).toBe(false);
    expect(slowKnock.registerTap(3000)).toBe(false); // tap at 0 expired (3000 - 0 > 2500)
    expect(slowKnock.registerTap(3200)).toBe(true);  // 5 taps within [700..3200] (span 2500ms)
  });
});

describe('Speech Sanitizer, Poetic Sparks & Minimalist Thought Stream (src/App.tsx)', () => {
  it('strips IPA slashes, square-bracket tags, HTML, and markdown symbols cleanly for Zephyr TTS', () => {
    const raw =
      '**Welcome!** ## JAILA /ˈdʒeɪ.lə/ [from Greek & Sanskrit roots] brings *clarity* [warm smile] — check [this guide](https://example.com) and `code` <em>now</em>.';
    const sanitized = sanitizeForSpeech(raw);

    expect(sanitized).not.toMatch(/\/[^/]+\//);
    expect(sanitized).not.toMatch(/\[[^\]]*\]/);
    expect(sanitized).not.toMatch(/[*#_~`<>]/);
    expect(sanitized).toBe('Welcome! JAILA brings clarity — check this guide and code now.');
  });

  it('handles empty or symbol-only inputs safely in sanitizeForSpeech', () => {
    expect(sanitizeForSpeech('')).toBe('');
    expect(sanitizeForSpeech('   /kɪpu/ [etymology] **##**  ')).toBe('');
  });

  it('provides 8-10 clean, lyrical Poetic Sparks with zero IPA slashes or brackets and crisp 2-3 word thought phrases', () => {
    expect(POETIC_SPARKS.length).toBeGreaterThanOrEqual(8);
    expect(POETIC_SPARKS.length).toBeLessThanOrEqual(10);

    for (const spark of POETIC_SPARKS) {
      expect(spark.title.trim().length).toBeGreaterThan(0);
      expect(spark.prompt.trim().length).toBeGreaterThan(10);
      expect(spark.prompt).not.toMatch(/\/[^/]+\//);
      expect(spark.prompt).not.toMatch(/\[[^\]]*\]/);
    }

    expect(THOUGHT_STREAM_PHRASES).toHaveLength(4);
    for (const phrase of THOUGHT_STREAM_PHRASES) {
      const words = phrase.trim().split(/\s+/);
      expect(words.length).toBeGreaterThanOrEqual(2);
      expect(words.length).toBeLessThanOrEqual(3);
    }
  });
});




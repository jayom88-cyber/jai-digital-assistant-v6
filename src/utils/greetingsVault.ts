import {
  EXECUTIVE_INTRO_DATE_KEY,
  JAILA_INTRO_CLIPS,
  resetDailyExecutiveGate,
  type JailaIntroClip,
} from './jailaIntroPlaylist';

export type SupportedGreetingLang = 'en' | 'es';
export type GreetingType = 'morning' | 'holiday' | 'fallback';

export interface GreetingEntry {
  id: string;
  month: number; // 1-12 for monthly vault entries, 0 for holiday/fallback
  monthLabel: string;
  text: string;
  translations: {
    en: string;
    es: string;
  };
  type: GreetingType;
  avatarCue: 'greeting';
}

export interface SmartGreetingOptions {
  language?: string;
  holidayMode?: boolean;
  now?: Date;
  enforceMorningWindow?: boolean;
  enforceDailyGuard?: boolean;
  markDelivered?: boolean;
}

export interface ResolvedGreeting {
  id: string;
  month: number;
  monthLabel: string;
  text: string;
  translations: {
    en: string;
    es: string;
  };
  type: GreetingType;
  avatarCue: 'greeting';
  language: SupportedGreetingLang;
  isMorning: boolean;
  alreadyDeliveredToday: boolean;
  shouldAutoDeliver: boolean;
  localDateKey: string;
  timestamp: string;
}

export interface DevAuditionBarOptions {
  playIntroClip?: (clip: JailaIntroClip) => Promise<void>;
  stopIntroAudition?: () => void;
  onResetDailyGate?: () => void;
  speak?: (text: string, greeting: ResolvedGreeting) => Promise<void> | void;
  stop?: () => void;
  getLanguage?: () => string;
  language?: string;
}

export const LAST_GREETING_ID_KEY = 'jai_v4_last_greeting_id';
export const DELIVERED_DATE_KEY = 'jai_v4_greeting_delivered_date';

// Safe storage adapter with automatic in-memory fallback
const memoryFallback = new Map<string, string>();

function readStorage(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // Fall back to in-memory map when localStorage is unavailable or blocked
  }
  return memoryFallback.has(key) ? memoryFallback.get(key)! : null;
}

function writeStorage(key: string, value: string): void {
  memoryFallback.set(key, value);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Keep value safely in memoryFallback
  }
}

function removeStorage(key: string): void {
  memoryFallback.delete(key);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage removal errors
  }
}

function formatLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Lean 48-greeting monthly-rotation vault (4 distinct greetings x 12 months).
 */
export const JAI_GREETINGS_VAULT: readonly GreetingEntry[] = [
  // Month 1 — January
  {
    id: 'jai-m01-01',
    month: 1,
    monthLabel: 'January',
    text: "Hi, I'm glad you're here. What would you like to get into?",
    translations: {
      en: "Hi, I'm glad you're here. What would you like to get into?",
      es: 'Hola, me alegra que estés aquí. ¿Qué te gustaría hacer?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m01-02',
    month: 1,
    monthLabel: 'January',
    text: "What would make today feel well spent?",
    translations: {
      en: 'What would make today feel well spent?',
      es: '¿Qué haría que hoy valiera la pena?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m01-03',
    month: 1,
    monthLabel: 'January',
    text: "Let's make room for a fresh start. What's first?",
    translations: {
      en: "Let's make room for a fresh start. What's first?",
      es: 'Hagamos espacio para empezar de nuevo. ¿Qué va primero?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m01-04',
    month: 1,
    monthLabel: 'January',
    text: 'What small step could create momentum right now?',
    translations: {
      en: 'What small step could create momentum right now?',
      es: '¿Qué pequeño paso podría darte impulso ahora mismo?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },

  // Month 2 — February
  {
    id: 'jai-m02-01',
    month: 2,
    monthLabel: 'February',
    text: "Hello there—what's on your mind today?",
    translations: {
      en: "Hello there—what's on your mind today?",
      es: 'Hola, ¿qué tienes en mente hoy?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m02-02',
    month: 2,
    monthLabel: 'February',
    text: 'What would you like some company thinking through?',
    translations: {
      en: 'What would you like some company thinking through?',
      es: '¿Qué te gustaría pensar conmigo hoy?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m02-03',
    month: 2,
    monthLabel: 'February',
    text: 'What feels worth giving your quiet attention to today?',
    translations: {
      en: 'What feels worth giving your quiet attention to today?',
      es: '¿A qué vale la pena dedicarle tu atención tranquila hoy?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m02-04',
    month: 2,
    monthLabel: 'February',
    text: 'Would you like an answer, a plan, or a place to think out loud?',
    translations: {
      en: 'Would you like an answer, a plan, or a place to think out loud?',
      es: '¿Quieres una respuesta, un plan o un espacio para pensar en voz alta?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },

  // Month 3 — March
  {
    id: 'jai-m03-01',
    month: 3,
    monthLabel: 'March',
    text: "It's good to see you. Where should we begin?",
    translations: {
      en: "It's good to see you. Where should we begin?",
      es: 'Qué bueno verte. ¿Por dónde empezamos?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m03-02',
    month: 3,
    monthLabel: 'March',
    text: "Got a seed of an idea you'd like to grow?",
    translations: {
      en: "Got a seed of an idea you'd like to grow?",
      es: '¿Tienes una semilla de idea que quieras hacer crecer?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m03-03',
    month: 3,
    monthLabel: 'March',
    text: 'What would you like to move forward today?',
    translations: {
      en: 'What would you like to move forward today?',
      es: '¿Qué te gustaría impulsar hoy?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m03-04',
    month: 3,
    monthLabel: 'March',
    text: 'Where could a fresh perspective make things click?',
    translations: {
      en: 'Where could a fresh perspective make things click?',
      es: '¿Dónde podría una perspectiva nueva hacer que todo encaje?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },

  // Month 4 — April
  {
    id: 'jai-m04-01',
    month: 4,
    monthLabel: 'April',
    text: 'Welcome in. What would feel useful right now?',
    translations: {
      en: 'Welcome in. What would feel useful right now?',
      es: 'Bienvenido. ¿Qué te sería útil ahora?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m04-02',
    month: 4,
    monthLabel: 'April',
    text: "Have a rough idea? Let's give it somewhere to go.",
    translations: {
      en: "Have a rough idea? Let's give it somewhere to go.",
      es: '¿Tienes una idea en borrador? Démosle impulso.',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m04-03',
    month: 4,
    monthLabel: 'April',
    text: 'What are you curious about exploring today?',
    translations: {
      en: 'What are you curious about exploring today?',
      es: '¿Qué te da curiosidad explorar hoy?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m04-04',
    month: 4,
    monthLabel: 'April',
    text: 'Tell me what you want to untangle, and we can start there.',
    translations: {
      en: 'Tell me what you want to untangle, and we can start there.',
      es: 'Cuéntame qué quieres desenredar y empezamos por ahí.',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },

  // Month 5 — May
  {
    id: 'jai-m05-01',
    month: 5,
    monthLabel: 'May',
    text: "Hello! Bring me whatever you'd like to explore.",
    translations: {
      en: "Hello! Bring me whatever you'd like to explore.",
      es: '¡Hola! Cuéntame qué te gustaría explorar.',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m05-02',
    month: 5,
    monthLabel: 'May',
    text: 'What are you imagining that we could shape together?',
    translations: {
      en: 'What are you imagining that we could shape together?',
      es: '¿Qué estás imaginando que podríamos dar forma juntos?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m05-03',
    month: 5,
    monthLabel: 'May',
    text: "What's one priority you'd like to protect time for today?",
    translations: {
      en: "What's one priority you'd like to protect time for today?",
      es: '¿Qué prioridad quieres reservar tiempo para atender hoy?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m05-04',
    month: 5,
    monthLabel: 'May',
    text: "What's a project you'd enjoy making headway on?",
    translations: {
      en: "What's a project you'd enjoy making headway on?",
      es: '¿En qué proyecto te gustaría avanzar hoy?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },

  // Month 6 — June
  {
    id: 'jai-m06-01',
    month: 6,
    monthLabel: 'June',
    text: 'Glad you stopped by. What can we make easier?',
    translations: {
      en: 'Glad you stopped by. What can we make easier?',
      es: 'Qué bueno que pasaste. ¿Qué podemos hacer más fácil?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m06-02',
    month: 6,
    monthLabel: 'June',
    text: "What's the vibe today—focus, ideas, or a little of both?",
    translations: {
      en: "What's the vibe today—focus, ideas, or a little of both?",
      es: '¿Qué ambiente buscas hoy: concentración, ideas o un poco de ambas?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m06-03',
    month: 6,
    monthLabel: 'June',
    text: 'What would feel like a meaningful win before the day is out?',
    translations: {
      en: 'What would feel like a meaningful win before the day is out?',
      es: '¿Qué se sentiría como un logro importante antes de terminar el día?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m06-04',
    month: 6,
    monthLabel: 'June',
    text: 'Bring me a starting point and we will see what it can become.',
    translations: {
      en: 'Bring me a starting point and we will see what it can become.',
      es: 'Dame un punto de partida y veamos en qué se convierte.',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },

  // Month 7 — July
  {
    id: 'jai-m07-01',
    month: 7,
    monthLabel: 'July',
    text: 'Hey there. What would you like to focus on first?',
    translations: {
      en: 'Hey there. What would you like to focus on first?',
      es: 'Hola. ¿En qué te gustaría enfocarte primero?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m07-02',
    month: 7,
    monthLabel: 'July',
    text: 'Want to start with the easy thing or the interesting thing?',
    translations: {
      en: 'Want to start with the easy thing or the interesting thing?',
      es: '¿Empezamos por lo sencillo o por lo interesante?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m07-03',
    month: 7,
    monthLabel: 'July',
    text: 'What would you like to dream up or build from scratch?',
    translations: {
      en: 'What would you like to dream up or build from scratch?',
      es: '¿Qué te gustaría imaginar o construir desde cero?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m07-04',
    month: 7,
    monthLabel: 'July',
    text: 'Which task would give you the most breathing room once it is done?',
    translations: {
      en: 'Which task would give you the most breathing room once it is done?',
      es: '¿Qué tarea te daría más tranquilidad si la terminaras?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },

  // Month 8 — August
  {
    id: 'jai-m08-01',
    month: 8,
    monthLabel: 'August',
    text: 'Welcome back. What has your attention today?',
    translations: {
      en: 'Welcome back. What has your attention today?',
      es: 'Bienvenido de nuevo. ¿Qué ocupa tu atención hoy?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m08-02',
    month: 8,
    monthLabel: 'August',
    text: "Name the task and we'll take it one clear step at a time.",
    translations: {
      en: "Name the task and we'll take it one clear step at a time.",
      es: 'Dime la tarea y la abordamos paso a paso con claridad.',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m08-03',
    month: 8,
    monthLabel: 'August',
    text: 'Where could a second set of eyes help you right now?',
    translations: {
      en: 'Where could a second set of eyes help you right now?',
      es: '¿Dónde te ayudaría tener otra mirada en este momento?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m08-04',
    month: 8,
    monthLabel: 'August',
    text: 'What would you like to turn from a rough thought into a first draft?',
    translations: {
      en: 'What would you like to turn from a rough thought into a first draft?',
      es: '¿Qué pensamiento quieres convertir en un primer borrador?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },

  // Month 9 — September
  {
    id: 'jai-m09-01',
    month: 9,
    monthLabel: 'September',
    text: 'Good to have you here. What shall we work on?',
    translations: {
      en: 'Good to have you here. What shall we work on?',
      es: 'Qué gusto tenerte aquí. ¿En qué trabajamos?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m09-02',
    month: 9,
    monthLabel: 'September',
    text: 'Would it help to map out your next few steps together?',
    translations: {
      en: 'Would it help to map out your next few steps together?',
      es: '¿Te ayudaría trazar los próximos pasos juntos?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m09-03',
    month: 9,
    monthLabel: 'September',
    text: 'What feels important to notice or clarify today?',
    translations: {
      en: 'What feels important to notice or clarify today?',
      es: '¿Qué te parece importante notar o aclarar hoy?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m09-04',
    month: 9,
    monthLabel: 'September',
    text: 'Which goal should we make a little more concrete?',
    translations: {
      en: 'Which goal should we make a little more concrete?',
      es: '¿Qué objetivo podemos volver un poco más concreto?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },

  // Month 10 — October
  {
    id: 'jai-m10-01',
    month: 10,
    monthLabel: 'October',
    text: "I'm here with you. Where would you like to start?",
    translations: {
      en: "I'm here with you. Where would you like to start?",
      es: 'Estoy aquí contigo. ¿Por dónde quieres empezar?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m10-02',
    month: 10,
    monthLabel: 'October',
    text: 'What idea deserves a closer look today?',
    translations: {
      en: 'What idea deserves a closer look today?',
      es: '¿Qué idea merece una mirada más detenida hoy?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m10-03',
    month: 10,
    monthLabel: 'October',
    text: 'What would you like to look at from a brand-new angle?',
    translations: {
      en: 'What would you like to look at from a brand-new angle?',
      es: '¿Qué te gustaría mirar desde un ángulo completamente nuevo?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m10-04',
    month: 10,
    monthLabel: 'October',
    text: "What's the deeper question underneath what you're working on?",
    translations: {
      en: "What's the deeper question underneath what you're working on?",
      es: '¿Cuál es la pregunta de fondo detrás de lo que estás trabajando?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },

  // Month 11 — November
  {
    id: 'jai-m11-01',
    month: 11,
    monthLabel: 'November',
    text: "Welcome back—what would you like to carry forward today?",
    translations: {
      en: 'Welcome back—what would you like to carry forward today?',
      es: 'Bienvenido de nuevo. ¿Qué te gustaría seguir adelante hoy?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m11-02',
    month: 11,
    monthLabel: 'November',
    text: 'We can take this at your pace. What would help first?',
    translations: {
      en: 'We can take this at your pace. What would help first?',
      es: 'Podemos ir a tu ritmo. ¿Qué te ayudaría primero?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m11-03',
    month: 11,
    monthLabel: 'November',
    text: 'What can we break down into manageable pieces together?',
    translations: {
      en: 'What can we break down into manageable pieces together?',
      es: '¿Qué podemos dividir en partes manejables juntos?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m11-04',
    month: 11,
    monthLabel: 'November',
    text: 'Is there a loose end you would feel great tying up today?',
    translations: {
      en: 'Is there a loose end you would feel great tying up today?',
      es: '¿Hay algún asunto pendiente que te daría gusto cerrar hoy?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },

  // Month 12 — December
  {
    id: 'jai-m12-01',
    month: 12,
    monthLabel: 'December',
    text: "I'm ready when you are. What comes to mind?",
    translations: {
      en: "I'm ready when you are. What comes to mind?",
      es: 'Cuando quieras, empezamos. ¿Qué se te ocurre?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m12-02',
    month: 12,
    monthLabel: 'December',
    text: 'What would a calm, achievable start look like today?',
    translations: {
      en: 'What would a calm, achievable start look like today?',
      es: '¿Cómo sería un comienzo tranquilo y alcanzable hoy?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m12-03',
    month: 12,
    monthLabel: 'December',
    text: 'What would you like to reflect on or wrap up with care?',
    translations: {
      en: 'What would you like to reflect on or wrap up with care?',
      es: '¿Sobre qué te gustaría reflexionar o cerrar con calma?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
  {
    id: 'jai-m12-04',
    month: 12,
    monthLabel: 'December',
    text: 'What could you do next that future-you would appreciate?',
    translations: {
      en: 'What could you do next that future-you would appreciate?',
      es: '¿Qué podrías hacer ahora que tu yo del futuro agradecería?',
    },
    type: 'morning',
    avatarCue: 'greeting',
  },
];

/**
 * Generic localized holiday greeting, kept strictly separate from the 48-entry normal pool.
 */
export const HOLIDAY_GREETING: GreetingEntry = {
  id: 'holiday-generic',
  month: 0,
  monthLabel: 'Holiday',
  text: 'Happy holidays!',
  translations: {
    en: 'Happy holidays!',
    es: '¡Felices fiestas!',
  },
  type: 'holiday',
  avatarCue: 'greeting',
};

/**
 * Neutral fallback greeting outside the regular pool.
 */
export const FALLBACK_GREETING: GreetingEntry = {
  id: 'fallback-neutral',
  month: 0,
  monthLabel: 'Fallback',
  text: 'What would you like to do next?',
  translations: {
    en: 'What would you like to do next?',
    es: '¿Qué te gustaría hacer ahora?',
  },
  type: 'fallback',
  avatarCue: 'greeting',
};

/**
 * Resolve greeting language: explicit app language -> browser locale auto-detect -> 'en' default.
 */
export function resolveLanguage(explicitLanguage?: string): SupportedGreetingLang {
  const trimmed = (explicitLanguage || '').trim();
  const raw =
    trimmed && trimmed.toLowerCase() !== 'auto'
      ? trimmed
      : typeof navigator !== 'undefined' && navigator.language
        ? navigator.language
        : 'en';

  const normalized = raw.toLowerCase();
  if (normalized.startsWith('es') || normalized.startsWith('spanish')) {
    return 'es';
  }
  return 'en';
}

/**
 * Local-time morning eligibility window: 5:00 AM through 11:59 AM.
 */
export function isMorningWindow(now: Date = new Date(), startHour = 5, endHour = 12): boolean {
  const localHour = now.getHours();
  return localHour >= startHour && localHour < endHour;
}

function localizeEntry(
  entry: GreetingEntry,
  language: SupportedGreetingLang,
  meta: {
    isMorning: boolean;
    alreadyDeliveredToday: boolean;
    shouldAutoDeliver: boolean;
    localDateKey: string;
    now: Date;
  }
): ResolvedGreeting {
  return {
    ...entry,
    text: entry.translations[language] || entry.text,
    language,
    isMorning: meta.isMorning,
    alreadyDeliveredToday: meta.alreadyDeliveredToday,
    shouldAutoDeliver: meta.shouldAutoDeliver,
    localDateKey: meta.localDateKey,
    timestamp: meta.now.toISOString(),
  };
}

/**
 * Select a localized smart greeting using the current month's 4-entry slice,
 * anti-repeat memory (jai_v4_last_greeting_id), and once-per-day delivery guard
 * (jai_v4_greeting_delivered_date) with safe localStorage + in-memory fallback.
 */
export function getSmartGreeting(options: SmartGreetingOptions = {}): ResolvedGreeting {
  const now = options.now ?? new Date();
  const language = resolveLanguage(options.language);
  const localDateKey = formatLocalDateKey(now);
  const morning = isMorningWindow(now);

  const deliveredDate = readStorage(DELIVERED_DATE_KEY);
  const lastGreetingId = readStorage(LAST_GREETING_ID_KEY);
  const alreadyDeliveredToday = deliveredDate === localDateKey;

  if (options.holidayMode) {
    return localizeEntry(HOLIDAY_GREETING, language, {
      isMorning: morning,
      alreadyDeliveredToday,
      shouldAutoDeliver: morning && !alreadyDeliveredToday,
      localDateKey,
      now,
    });
  }

  if (options.enforceMorningWindow && !morning) {
    return localizeEntry(FALLBACK_GREETING, language, {
      isMorning: false,
      alreadyDeliveredToday,
      shouldAutoDeliver: false,
      localDateKey,
      now,
    });
  }

  // Once-per-day delivery guard: keep the same day's greeting consistent on reload
  if (options.enforceDailyGuard !== false && alreadyDeliveredToday && lastGreetingId) {
    const todaysGreeting = JAI_GREETINGS_VAULT.find((g) => g.id === lastGreetingId);
    if (todaysGreeting) {
      return localizeEntry(todaysGreeting, language, {
        isMorning: morning,
        alreadyDeliveredToday: true,
        shouldAutoDeliver: false,
        localDateKey,
        now,
      });
    }
  }

  const currentMonth = now.getMonth() + 1;
  const monthPool = JAI_GREETINGS_VAULT.filter((g) => g.month === currentMonth);
  const activePool = monthPool.length > 0 ? monthPool : [...JAI_GREETINGS_VAULT];

  // Anti-repeat filter against jai_v4_last_greeting_id
  const eligiblePool = activePool.filter((g) => g.id !== lastGreetingId);
  const selectionPool = eligiblePool.length > 0 ? eligiblePool : activePool;

  const daySeed = now.getDate() + now.getFullYear();
  const picked =
    selectionPool.length > 0
      ? selectionPool[daySeed % selectionPool.length]
      : FALLBACK_GREETING;

  if (picked.type === 'morning') {
    writeStorage(LAST_GREETING_ID_KEY, picked.id);
    if (options.markDelivered !== false) {
      writeStorage(DELIVERED_DATE_KEY, localDateKey);
    }
  }

  return localizeEntry(picked, language, {
    isMorning: morning,
    alreadyDeliveredToday,
    shouldAutoDeliver: morning && !alreadyDeliveredToday,
    localDateKey,
    now,
  });
}

export function resetGreetingMemory(): void {
  removeStorage(LAST_GREETING_ID_KEY);
  removeStorage(DELIVERED_DATE_KEY);
}

/**
 * Mount a minimal DEV-only floating audition bar to audition all 4 morning intro videos sequentially
 * and reset the daily executive intro gate.
 * Strictly gated behind import.meta.env.DEV so production builds tree-shake / no-op cleanly.
 */
export function mountDevAuditionBar(options: DevAuditionBarOptions): () => void {
  if (!import.meta.env.DEV || typeof document === 'undefined') {
    return () => {};
  }

  const existing = document.getElementById('jai-dev-greeting-audition-bar');
  if (existing) {
    existing.remove();
  }

  let activeRunId = 0;

  const bar = document.createElement('div');
  bar.id = 'jai-dev-greeting-audition-bar';
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Dev Morning Intro Audition Bar');
  bar.style.cssText = [
    'position:fixed',
    'left:12px',
    'bottom:12px',
    'z-index:9999',
    'display:flex',
    'align-items:center',
    'gap:8px',
    'flex-wrap:wrap',
    'max-width:calc(100vw - 24px)',
    'padding:8px 12px',
    'border-radius:12px',
    'background:rgba(10,8,30,0.92)',
    'border:1px solid rgba(34,211,238,0.4)',
    'box-shadow:0 8px 24px rgba(0,0,0,0.45)',
    'backdrop-filter:blur(10px)',
    'color:#e2e8f0',
    'font-family:ui-monospace,SFMono-Regular,Menlo,monospace',
    'font-size:11px',
  ].join(';');

  const badge = document.createElement('span');
  badge.textContent = 'DEV';
  badge.style.cssText =
    'padding:2px 6px;border-radius:999px;background:rgba(34,211,238,0.18);border:1px solid rgba(34,211,238,0.45);color:#67e8f9;font-weight:700;letter-spacing:0.06em;';

  const auditionBtn = document.createElement('button');
  auditionBtn.type = 'button';
  auditionBtn.textContent = 'Audition Morning Intros';
  auditionBtn.style.cssText =
    'background:rgba(34,211,238,0.2);color:#cffafe;border:1px solid rgba(34,211,238,0.55);border-radius:8px;padding:4px 10px;font-size:11px;font-weight:600;cursor:pointer;';

  const resetGateBtn = document.createElement('button');
  resetGateBtn.type = 'button';
  resetGateBtn.textContent = 'Reset Daily Gate';
  resetGateBtn.style.cssText =
    'background:rgba(251,191,36,0.16);color:#fde68a;border:1px solid rgba(251,191,36,0.48);border-radius:8px;padding:4px 10px;font-size:11px;font-weight:600;cursor:pointer;';

  const stopBtn = document.createElement('button');
  stopBtn.type = 'button';
  stopBtn.textContent = 'Stop';
  stopBtn.style.cssText =
    'background:rgba(244,63,94,0.18);color:#fecdd3;border:1px solid rgba(244,63,94,0.5);border-radius:8px;padding:4px 10px;font-size:11px;font-weight:600;cursor:pointer;';

  const statusEl = document.createElement('span');
  statusEl.setAttribute('aria-live', 'polite');
  statusEl.textContent = `Ready (${JAILA_INTRO_CLIPS.length} morning intros)`;
  statusEl.style.cssText =
    'color:#94a3b8;max-width:360px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';

  bar.append(badge, auditionBtn, resetGateBtn, stopBtn, statusEl);
  document.body.appendChild(bar);

  auditionBtn.onclick = async () => {
    const runId = ++activeRunId;
    auditionBtn.disabled = true;
    auditionBtn.style.opacity = '0.55';

    try {
      for (let i = 0; i < JAILA_INTRO_CLIPS.length; i++) {
        if (runId !== activeRunId) break;
        const clip = JAILA_INTRO_CLIPS[i];
        statusEl.textContent = `Playing ${i + 1}/${JAILA_INTRO_CLIPS.length}: ${clip.label}`;
        if (options.playIntroClip) {
          await options.playIntroClip(clip);
        }

        if (runId !== activeRunId) break;
        if (i < JAILA_INTRO_CLIPS.length - 1) {
          await new Promise((res) => window.setTimeout(res, 220));
        }
      }

      if (runId === activeRunId) {
        options.stopIntroAudition?.();
        statusEl.textContent = `Audition complete (${JAILA_INTRO_CLIPS.length}/${JAILA_INTRO_CLIPS.length})`;
      }
    } catch (err) {
      if (runId === activeRunId) {
        options.stopIntroAudition?.();
        statusEl.textContent = `Audition halted: ${err instanceof Error ? err.message : String(err)}`;
      }
    } finally {
      if (runId === activeRunId) {
        auditionBtn.disabled = false;
        auditionBtn.style.opacity = '1';
      }
    }
  };

  resetGateBtn.onclick = () => {
    resetDailyExecutiveGate();
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(EXECUTIVE_INTRO_DATE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
    options.onResetDailyGate?.();
    statusEl.textContent = 'Daily gate reset — refresh to trigger morning boot.';
  };

  stopBtn.onclick = () => {
    activeRunId += 1;
    options.stopIntroAudition?.();
    options.stop?.();
    auditionBtn.disabled = false;
    auditionBtn.style.opacity = '1';
    statusEl.textContent = 'Audition stopped.';
  };

  return () => {
    activeRunId += 1;
    bar.remove();
  };
}

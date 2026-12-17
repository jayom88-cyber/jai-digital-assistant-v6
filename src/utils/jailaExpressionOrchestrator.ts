import type { FsmState } from '../types';

export type ExpressionCue =
  | 'neutral'
  | 'smile'
  | 'laugh'
  | 'empathy'
  | 'surprise'
  | 'thinking'
  | 'juggle'
  | 'birthday'
  | 'bargein';

export type SpeechOpeningEmotion = 'empathy' | 'laugh' | 'surprise' | 'birthday' | 'smile';

export type ThinkingLayerCue = 'thinking' | 'juggle';

export type OrchestratorBackdropMood = 'crisp' | 'soft-focus' | 'obsidian';

export type JailaVisualLayer =
  | 'resting'
  | 'idle'
  | 'idle-dark'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'smile'
  | 'laugh'
  | 'empathy'
  | 'surprise'
  | 'bargein'
  | 'juggle'
  | 'birthday'
  | 'easter-egg';

export const JAILA_EXPRESSION_TIMINGS = {
  SPEECH_OPENING_EMOTION_MS: 2200,
  INTER_SENTENCE_SILENCE_MS: 400,
  POST_SPEECH_SETTLE_SMILE_MS: 1400,
  BARGE_IN_REFLEX_MS: 1100,
  IDLE_MICRO_LIFE_INTERVAL_MS: 14000,
  IDLE_MICRO_LIFE_SMILE_MS: 2500,
  CROSSFADE_DURATION_MS: 180,
} as const;

export const JAILA_AVATAR_ASSETS = {
  resting: '/avatars/jaila-resting.jpg',
  idle: '/avatars/jaila-idle.mp4',
  idleDark: '/avatars/jaila-dark/jaila-idle.mp4',
  listening: '/avatars/jaila-listening.mp4',
  thinking: '/avatars/jaila-thinking.mp4',
  speaking: '/avatars/jaila-speaking.mp4',
  smile: '/avatars/jaila-smile.mp4',
  laugh: '/avatars/jaila-laugh.mp4',
  empathy: '/avatars/jaila-empathy.mp4',
  surprise: '/avatars/jaila-surprise.mp4',
  bargein: '/avatars/jaila-bargein.mp4',
  juggle: '/avatars/jaila-juggle.mp4',
  birthday: '/avatars/jaila-birthday.mp4',
} as const;

export const POSITIVE_SMILE_PHRASES = [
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
  'glad to help',
  'happy to help',
  'you got this',
  'gracias',
  'genial',
  'excelente',
] as const;

export const BARGEIN_INTERJECTION_PHRASES = [
  'wait a second',
  'hold on',
  'excuse me',
  'hang on',
  'hey wait',
  'stop talking',
  'actually wait',
  'barge in',
] as const;

export const SURPRISE_PHRASES = [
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
] as const;

export const EMPATHY_PHRASES = [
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
  'here for you',
  'take a deep breath',
] as const;

export const LAUGH_PHRASES = [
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
] as const;

export const BIRTHDAY_PHRASES = [
  'happy birthday',
  'birthday',
  'birhday',
  'bday',
  'b-day',
  'wish me happy',
  'congratulate me',
] as const;

export const MULTI_STEP_BUILD_CODE_PHRASES = [
  'multi-step',
  'multistep',
  'refactor',
  'architect',
  'architecture',
  'scaffold',
  'orchestrate',
  'full-stack',
  'fullstack',
  'build an app',
  'build a web',
  'build a component',
  'build a feature',
  'implement',
  'write code',
  'typescript',
  'react component',
  'api endpoint',
  'database schema',
  'unit test',
  'debug this',
  'codebase',
  'pipeline',
  'algorithm',
  'deploy',
  'juggle',
  'party trick',
] as const;

export const ANALYTICAL_THINKING_PHRASES = [
  'analyze',
  'analyse',
  'compare',
  'explain how',
  'calculate',
  'step by step',
  'strategy',
  'plan out',
  'break down',
] as const;

export function normalizeOrchestratorText(text: string): string {
  return text.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim();
}

export function matchesBargeInCue(text: string): boolean {
  const normalized = normalizeOrchestratorText(text);
  if (!normalized) return false;
  if (normalized === 'wait' || normalized === 'stop' || normalized === 'hold up') return true;
  return BARGEIN_INTERJECTION_PHRASES.some((phrase) => normalized.includes(phrase));
}

export function isMultiStepBuildOrCodeTask(text: string): boolean {
  const normalized = normalizeOrchestratorText(text);
  if (!normalized) return false;
  return MULTI_STEP_BUILD_CODE_PHRASES.some((phrase) => normalized.includes(phrase));
}

export function resolveThinkingCue(userText: string): ThinkingLayerCue {
  return isMultiStepBuildOrCodeTask(userText) ? 'juggle' : 'thinking';
}

export function getSpeechOpeningEmotion(cue: ExpressionCue): SpeechOpeningEmotion | null {
  switch (cue) {
    case 'empathy':
    case 'laugh':
    case 'surprise':
    case 'birthday':
    case 'smile':
      return cue;
    default:
      return null;
  }
}

export interface ResolveExpressionCueOptions {
  opMode?: string;
  isBargeIn?: boolean;
  fsmState?: FsmState;
}

/**
 * Classifies user input + assistant response text into a deterministic JAILA ExpressionCue.
 */
export function resolveExpressionCue(
  userText = '',
  assistantText = '',
  options: ResolveExpressionCueOptions = {}
): ExpressionCue {
  const normUser = normalizeOrchestratorText(userText);
  const normAssistant = normalizeOrchestratorText(assistantText);
  const combined = [normUser, normAssistant].filter(Boolean).join(' ');

  if (options.isBargeIn || matchesBargeInCue(normUser)) {
    return 'bargein';
  }

  if (BIRTHDAY_PHRASES.some((phrase) => combined.includes(phrase))) {
    return 'birthday';
  }

  if (EMPATHY_PHRASES.some((phrase) => combined.includes(phrase))) {
    return 'empathy';
  }

  if (SURPRISE_PHRASES.some((phrase) => combined.includes(phrase))) {
    return 'surprise';
  }

  if (
    options.opMode === 'Comedic Roast' ||
    LAUGH_PHRASES.some((phrase) => combined.includes(phrase))
  ) {
    return 'laugh';
  }

  if (isMultiStepBuildOrCodeTask(normUser)) {
    return 'juggle';
  }

  if (POSITIVE_SMILE_PHRASES.some((phrase) => combined.includes(phrase))) {
    return 'smile';
  }

  if (
    options.fsmState === 'THINKING' ||
    ANALYTICAL_THINKING_PHRASES.some((phrase) => normUser.includes(phrase))
  ) {
    return 'thinking';
  }

  return 'neutral';
}

export interface JailaLayerOrchestratorState {
  fsmState: FsmState;
  backdropMood: OrchestratorBackdropMood;
  hasActiveEasterEgg: boolean;
  isAudioOutputActive: boolean;
  isInterSentenceSilence: boolean;
  bargeInActive: boolean;
  thinkingCue: ThinkingLayerCue;
  speakingOpeningCue: SpeechOpeningEmotion | null;
  postSpeechSettleActive: boolean;
  idleMicroLifeActive: boolean;
}

export function resolveIdleLayer(backdropMood: OrchestratorBackdropMood): 'idle' | 'idle-dark' {
  return backdropMood === 'obsidian' ? 'idle-dark' : 'idle';
}

/**
 * Resolves the single active visual layer in JAILA's 14-layer zero-remount crossfade stack.
 *
 * Precedence:
 * 1. Easter Egg / Morning Intro (unobstructed native audio)
 * 2. Barge-In Reflex (1.1s before transitioning cleanly into listening)
 * 3. Listening (active user voice capture)
 * 4. Speaking / Active Audio Output:
 *    - >400ms inter-sentence silence -> smile
 *    - First 2.2s opening emotion (empathy | laugh | surprise | birthday | smile)
 *    - Active audio/TTS output -> speaking
 * 5. Thinking (jaila-juggle.mp4 for multi-step build/code tasks, else jaila-thinking.mp4)
 * 6. Post-Speech Settle (1.4s smile immediately after audio/TTS finishes)
 * 7. Autonomous Idle Micro-Life (2.5s smile after 14s idle)
 * 8. Idle (jaila-dark/jaila-idle.mp4 in Obsidian mode, else jaila-idle.mp4)
 */
export function resolveActiveJailaLayer(state: JailaLayerOrchestratorState): JailaVisualLayer {
  if (state.hasActiveEasterEgg) {
    return 'easter-egg';
  }

  if (state.bargeInActive) {
    return 'bargein';
  }

  if (state.fsmState === 'LISTENING') {
    return 'listening';
  }

  if (state.fsmState === 'SPEAKING' || state.isAudioOutputActive) {
    if (state.isInterSentenceSilence) {
      return 'smile';
    }
    if (state.speakingOpeningCue) {
      return state.speakingOpeningCue;
    }
    if (state.isAudioOutputActive) {
      return 'speaking';
    }
    return state.postSpeechSettleActive ? 'smile' : resolveIdleLayer(state.backdropMood);
  }

  if (state.fsmState === 'THINKING') {
    return state.thinkingCue === 'juggle' ? 'juggle' : 'thinking';
  }

  if (state.postSpeechSettleActive) {
    return 'smile';
  }

  if (state.idleMicroLifeActive) {
    return 'smile';
  }

  return resolveIdleLayer(state.backdropMood);
}

export function getAssetForJailaLayer(layer: JailaVisualLayer): string | null {
  switch (layer) {
    case 'resting':
      return JAILA_AVATAR_ASSETS.resting;
    case 'idle':
      return JAILA_AVATAR_ASSETS.idle;
    case 'idle-dark':
      return JAILA_AVATAR_ASSETS.idleDark;
    case 'listening':
      return JAILA_AVATAR_ASSETS.listening;
    case 'thinking':
      return JAILA_AVATAR_ASSETS.thinking;
    case 'speaking':
      return JAILA_AVATAR_ASSETS.speaking;
    case 'smile':
      return JAILA_AVATAR_ASSETS.smile;
    case 'laugh':
      return JAILA_AVATAR_ASSETS.laugh;
    case 'empathy':
      return JAILA_AVATAR_ASSETS.empathy;
    case 'surprise':
      return JAILA_AVATAR_ASSETS.surprise;
    case 'bargein':
      return JAILA_AVATAR_ASSETS.bargein;
    case 'juggle':
      return JAILA_AVATAR_ASSETS.juggle;
    case 'birthday':
      return JAILA_AVATAR_ASSETS.birthday;
    case 'easter-egg':
      return null;
  }
}

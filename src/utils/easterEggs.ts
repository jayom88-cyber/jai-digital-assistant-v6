export interface EasterEggBranch {
  id: string;
  label: string;
  videoSrc: string | null;
}

export interface EasterEgg {
  id: string;
  name: string;
  videoSrc: string;
  preserveAudio: boolean;
  triggers: string[];
  branches?: EasterEggBranch[];
}

export const EASTER_EGGS: EasterEgg[] = [
  {
    id: 'birthday',
    name: 'Birthday Bash',
    videoSrc: '/avatars/jaila-birthday.mp4',
    preserveAudio: true,
    triggers: [
      'birthday',
      'birhday',
      'birtday',
      'brithday',
      'bday',
      'b-day',
      'b day',
      'happy birthday',
      "it's my birthday",
      'its my birthday',
      'wish me happy',
      'congratulate me',
    ],
  },
  {
    id: 'juggle',
    name: 'Juggling Party Trick',
    videoSrc: '/avatars/jaila-juggle.mp4',
    preserveAudio: true,
    triggers: [
      'juggle',
      'party trick',
      'show me a trick',
      'entertain me',
      'show me something fun',
    ],
  },
  {
    id: 'motivation',
    name: 'Hidden Gym Spark (Candyland Park)',
    videoSrc: '/avatars/jaila-motiv-01.mp4',
    preserveAudio: true,
    triggers: [
      'gym',
      'workout',
      'work out',
      'working out',
      'exercise',
      'exercising',
      'motivate me',
      'motivation',
      'pump me up',
      'get me hyped',
      'fire me up',
      'train with me',
      'lift weights',
      'dumbbells',
      'dumbbell',
      'jump rope',
      'jumprope',
      'calisthenics',
      'pushups',
      'push-ups',
      'lunges',
      'crunches',
      'sit-ups',
      'situps',
      'pull-ups',
      'pullups',
      "let's move",
      'lets move',
      'get active',
      'break a sweat',
    ],
    branches: [
      { id: 'clip_02_lunges', label: 'Weighted Lunges', videoSrc: null },
      { id: 'clip_03_pushups', label: 'Push-Ups', videoSrc: null },
      { id: 'clip_04_crunches', label: 'Sit-Ups & Crunches', videoSrc: null },
      { id: 'clip_05_pullups', label: 'Pull-Ups', videoSrc: null },
      { id: 'clip_06_curls', label: 'More Curls', videoSrc: null },
    ],
  },
];

const MOTIVATION_INTENT_REGEX =
  /\b(gym|work\s?out|working\s?out|exercis(e|ing)|motivat(e|ion|ing)|pump\s+me\s+up|hyped|fire\s+me\s+up|train(ing)?\s+with\s+me|lift(ing)?\s+weights|dumbbell(s)?|jump\s?rope|calisthenics|push-?ups?|lunges|crunches|sit-?ups?|pull-?ups?|break\s+a\s+sweat|let'?s\s+move)\b/i;

export function matchEasterEgg(userText: string): EasterEgg | null {
  if (!userText || typeof userText !== 'string') return null;

  const normalized = userText
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[^\w\s'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized) return null;

  for (const egg of EASTER_EGGS) {
    for (const trigger of egg.triggers) {
      if (normalized.includes(trigger.toLowerCase())) {
        return egg;
      }
    }
  }

  if (MOTIVATION_INTENT_REGEX.test(normalized)) {
    return EASTER_EGGS.find((egg) => egg.id === 'motivation') || null;
  }

  return null;
}

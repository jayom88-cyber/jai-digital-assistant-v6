export type SkinMode = 'neutral' | 'real' | 'pixar' | 'female';

export type FsmState = 'IDLE' | 'LISTENING' | 'THINKING' | 'SPEAKING';

export type OperationMode = 'cloud' | 'Short & Punchy' | 'Genius-Philosopher' | 'Comedic Roast';

export type ThemeMode = 'dark' | 'sepia' | 'light';

export interface ChatMessage {
  id: string;
  sender: 'user' | 'jai';
  text: string;
  tier: string;
  timestamp: string;
  mediaUrl?: string;
  mediaType?: 'image' | 'video' | 'audio';
}

export interface LexiconEntry {
  key: string;
  title: string;
  definition: string;
  phonetic?: string;
  etymology?: string;
}

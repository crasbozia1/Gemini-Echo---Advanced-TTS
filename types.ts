
export enum VoiceName {
  KORE = 'Kore',
  PUCK = 'Puck',
  CHARON = 'Charon',
  FENRIR = 'Fenrir',
  ZEPHYR = 'Zephyr'
}

export type LanguageCode = string;

export interface LanguageOption {
  code: LanguageCode;
  label: string;
  flag: string;
  dir: 'ltr' | 'rtl';
  region?: string;
}

export interface VoiceOption {
  id: VoiceName;
  name: string;
  description: string;
  gender: 'Male' | 'Female' | 'Neutral';
  style: 'Cheerful' | 'Dynamic' | 'Narrative' | 'Professional' | 'Conversational';
}

export interface AudioItem {
  id: string;
  text: string;
  voice: VoiceName;
  language: LanguageCode;
  timestamp: number;
  buffer: AudioBuffer;
}

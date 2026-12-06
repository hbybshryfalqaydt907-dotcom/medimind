export type VoiceTutorLanguageChoice = 'en' | 'mixed' | 'ar';
export type VoiceTutorRegister = 'dialect' | 'fusha';
export type VoiceTutorSpeed = 'slower' | 'normal' | 'faster';

export interface VoiceTutorPreferences {
  configured: boolean;
  languageMode: VoiceTutorLanguageChoice;
  register: VoiceTutorRegister;
  detectedDialect: string;
}

export interface VoiceTutorPdfMeta {
  name: string;
  size: number;
  totalPages: number;
  pdfId?: string;
}

export interface VoiceTutorMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  audioBase64?: string;
  partLabel?: string;
}

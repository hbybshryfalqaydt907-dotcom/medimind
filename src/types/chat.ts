import type {
  LanguageMode,
  LevelId,
  MedicalReference,
  SourceMode,
  SpecialtyId,
  SpecialtyOption,
  LevelOption,
} from '../data/medicalDefaults';

export type ArabicRegister = 'dialect' | 'fusha';

export interface GroundingLink {
  title: string;
  uri: string;
}

export interface FileAttachmentMeta {
  name: string;
  size: number;
  mimeType: string;
  pdfId?: string;
  totalPages?: number;
}

export interface FileAttachmentFull extends FileAttachmentMeta {
  dataBase64?: string;
  extractedText?: string;
  fileUri?: string;
  mode?: 'text' | 'file_uri' | 'inline';
}

export type VisionMode =
  | 'auto'
  | 'explain_text'
  | 'solve_questions'
  | 'identify_equipment'
  | 'clinical_symptom';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  groundingLinks?: GroundingLink[];
  fileName?: string;
  sourceModeUsed?: SourceMode;
  imageDataUrl?: string;
  imageMimeType?: string;
  visionMode?: VisionMode;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  specialtyId: SpecialtyId;
  levelId: LevelId;
  languageMode: LanguageMode;
  arabicRegister?: ArabicRegister;
  sourceMode: SourceMode;
  fileMeta: FileAttachmentMeta | null;
  messages: ChatMessage[];
}

export interface PublicConfig {
  specialties: SpecialtyOption[];
  levels: LevelOption[];
  references: MedicalReference[];
}

export interface UserPreferences {
  specialtyId: SpecialtyId;
  levelId: LevelId;
  languageMode: LanguageMode;
  arabicRegister: ArabicRegister;
  sourceMode: SourceMode;
  isDark: boolean;
  smartNotifications: boolean;
  dataPrivacy: boolean;
  smartSuggestions: boolean;
  favoriteReferences: string[];
}

export interface ExamResultItem {
  id: string;
  examType: 'mcq' | 'written' | 'osce' | 'viva' | 'lecture';
  topic: string;
  specialtyId: SpecialtyId;
  scorePercent: number;
  totalQuestions: number;
  correctCount: number;
  createdAtMs: number;
}

export type BottomNavId = 'home' | 'chats' | 'ai' | 'voice' | 'reports' | 'settings'| 'projects';

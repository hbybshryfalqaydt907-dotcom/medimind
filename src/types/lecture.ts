import type { GroundingLink } from './chat';

export type MainTabId = 'chat' | 'file' | 'recorder' | 'library' | 'tools'| 'projects';

export type LectureSpeaker = 'doctor' | 'student' | 'unknown';

export interface TranscriptSegment {
  id: string;
  timeSec: number;
  timeLabel: string;
  speaker: LectureSpeaker;
  text: string;
}

export interface LectureFocusPoint {
  id: string;
  topic: string;
  repeatCount: number;
  timestamps: string[];
  reason: string;
  alertMessage: string;
}

export interface LectureMcq {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  timeLabel?: string;
}

export interface LectureWrittenQuestion {
  question: string;
  modelAnswer: string;
  keyPoints: string[];
  timeLabel?: string;
}

export interface LectureFlashCard {
  id: string;
  front: string;
  back: string;
  category?: string;
}

export interface LectureQaMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  groundingLinks?: GroundingLink[];
}

export interface LectureItem {
  id: string;
  title: string;
  doctorName?: string;
  createdAt: number;
  durationSec: number;
  sourceType: 'mic' | 'upload';
  audioUrl?: string;
  hasLocalAudioBlob?: boolean;
  languageDetected?: 'ar' | 'en' | 'mixed';
  segments: TranscriptSegment[];
  summary?: string;
  professorExplanation?: string;
  focusPoints?: LectureFocusPoint[];
  quiz?: {
    mcqs: LectureMcq[];
    written: LectureWrittenQuestion[];
  };
  flashCards?: LectureFlashCard[];
  mindMap?: string;
  revisionPlan?: string;
  qaMessages: LectureQaMessage[];
}

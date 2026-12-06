import type { VoiceTutorPreferences } from '../types/voiceTutor';

export const VOICE_PREFS_KEY = 'medimind_voice_tutor_prefs_v1';

export const DEFAULT_VOICE_PREFS: VoiceTutorPreferences = {
  configured: false,
  languageMode: 'mixed',
  register: 'dialect',
  detectedDialect: '',
};

export function loadVoicePrefs(): VoiceTutorPreferences {
  try {
    const raw = localStorage.getItem(VOICE_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<VoiceTutorPreferences>;
      return {
        configured: Boolean(parsed.configured),
        languageMode:
          parsed.languageMode === 'en' ||
          parsed.languageMode === 'ar' ||
          parsed.languageMode === 'mixed'
            ? parsed.languageMode
            : 'mixed',
        register: parsed.register === 'fusha' ? 'fusha' : 'dialect',
        detectedDialect: parsed.detectedDialect || '',
      };
    }
  } catch {
    // Ignore parse error
  }
  return { ...DEFAULT_VOICE_PREFS };
}

export function saveVoicePrefs(prefs: VoiceTutorPreferences): void {
  try {
    localStorage.setItem(VOICE_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage error
  }
}

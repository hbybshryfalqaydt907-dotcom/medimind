import type { LectureItem } from '../types/lecture';

const LECTURES_STORAGE_KEY = 'medimind_lectures_v1';
const AUDIO_DB_NAME = 'medimind_lecture_audio_v1';
const AUDIO_STORE_NAME = 'audio_blobs';

function openAudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(AUDIO_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(AUDIO_STORE_NAME)) {
        db.createObjectStore(AUDIO_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveLectureAudioBlob(lectureId: string, blob: Blob): Promise<void> {
  try {
    const db = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
      tx.objectStore(AUDIO_STORE_NAME).put(blob, lectureId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal if IndexedDB is blocked
  }
}

export async function getLectureAudioBlob(lectureId: string): Promise<Blob | null> {
  try {
    const db = await openAudioDb();
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readonly');
      const req = tx.objectStore(AUDIO_STORE_NAME).get(lectureId);
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteLectureAudioBlob(lectureId: string): Promise<void> {
  try {
    const db = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
      tx.objectStore(AUDIO_STORE_NAME).delete(lectureId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

export function loadSavedLectures(): LectureItem[] {
  try {
    const raw = localStorage.getItem(LECTURES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LectureItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLecturesToStorage(lectures: LectureItem[]): void {
  try {
    localStorage.setItem(LECTURES_STORAGE_KEY, JSON.stringify(lectures));
  } catch {
    // If localStorage fills up, keep recent lectures intact
    try {
      const trimmed = lectures.slice(0, Math.max(1, lectures.length - 1));
      localStorage.setItem(LECTURES_STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // Ignore
    }
  }
}

export function formatTimeLabel(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (h > 0) {
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
  }
  return `${pad(m)}:${pad(s)}`;
}

export function parseTimeLabelToSeconds(label: string): number {
  const parts = label.trim().split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return 0;
}

export function formatSegmentsAsText(
  segments: LectureItem['segments'],
  withTimestamps = true
): string {
  return segments
    .map((seg) => {
      const speakerPrefix =
        seg.speaker === 'doctor'
          ? 'الدكتور قال: '
          : seg.speaker === 'student'
            ? 'طالب سأل: '
            : '';
      return withTimestamps
        ? `[${seg.timeLabel}] ${speakerPrefix}${seg.text}`
        : `${speakerPrefix}${seg.text}`;
    })
    .join('\n');
}

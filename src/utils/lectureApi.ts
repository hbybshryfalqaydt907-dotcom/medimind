import type { LanguageMode, LevelId, SpecialtyId } from '../data/medicalDefaults';
import type {
  LectureFlashCard,
  LectureFocusPoint,
  LectureMcq,
  LectureWrittenQuestion,
  TranscriptSegment,
} from '../types/lecture';

const CHUNK_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB slices for reliable mobile & proxy uploads

function uploadSingleChunkOnce(
  url: string,
  blob: Blob,
  onChunkProgress: (loadedBytes: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.timeout = 90000;
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        onChunkProgress(e.loaded);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onChunkProgress(blob.size);
        resolve();
      } else {
        let serverMsg = '';
        try {
          const parsed = JSON.parse(xhr.responseText || '{}') as { error?: string };
          if (parsed.error) serverMsg = parsed.error;
        } catch {
          // Ignore non-JSON
        }
        reject(new Error(serverMsg || `HTTP ${xhr.status}`));
      }
    };
    xhr.onerror = () => reject(new Error('تعذر الاتصال بالخادم أثناء رفع الملف'));
    xhr.ontimeout = () => reject(new Error('انتهت مهلة رفع الجزء، يرجى إعادة المحاولة'));
    xhr.send(blob);
  });
}

async function uploadSingleChunk(
  url: string,
  blob: Blob,
  onChunkProgress: (loadedBytes: number) => void
): Promise<void> {
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (attempt > 0) {
        await new Promise((r) => setTimeout(r, attempt * 1000));
      }
      await uploadSingleChunkOnce(url, blob, onChunkProgress);
      return;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('تعذر رفع جزء من الملف');
}

export async function uploadAndTranscribeLecture(params: {
  fileOrBlob: File | Blob;
  fileName: string;
  title: string;
  doctorName?: string;
  clientDurationSec?: number;
  specialtyId: SpecialtyId;
  levelId: LevelId;
  languageMode: LanguageMode;
  onUploadPercent: (pct: number) => void;
  onTranscribeProgress: (info: {
    phase: string;
    currentChunk: number;
    totalChunks: number;
    message: string;
  }) => void;
}): Promise<{
  lectureId: string;
  durationSec: number;
  audioUrl: string;
  segments: TranscriptSegment[];
  summary: string;
}> {
  const { fileOrBlob, fileName } = params;
  if (!fileOrBlob || fileOrBlob.size <= 0) {
    throw new Error('الملف المختار فارغ. يرجى اختيار ملف صوتي أو فيديو صالح.');
  }

  const uploadId = `up_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const extMatch = /\.([a-zA-Z0-9]+)$/.exec(fileName.trim());
  const ext = (extMatch?.[1] || 'webm').toLowerCase();

  const totalSize = fileOrBlob.size;
  const totalSlices = Math.max(1, Math.ceil(totalSize / CHUNK_SIZE_BYTES));

  for (let i = 0; i < totalSlices; i++) {
    const start = i * CHUNK_SIZE_BYTES;
    const end = Math.min(totalSize, start + CHUNK_SIZE_BYTES);
    const slice = fileOrBlob.slice(start, end);
    const url = `/api/lecture/upload-chunk?uploadId=${encodeURIComponent(uploadId)}&index=${i}&total=${totalSlices}&ext=${encodeURIComponent(ext)}`;

    await uploadSingleChunk(url, slice, (loaded) => {
      const overall = Math.min(100, Math.round(((start + loaded) / totalSize) * 100));
      params.onUploadPercent(overall);
    });
  }
  params.onUploadPercent(100);

  const response = await fetch('/api/lecture/transcribe-stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      uploadId,
      ext,
      title: params.title,
      doctorName: params.doctorName,
      clientDurationSec: params.clientDurationSec,
      specialtyId: params.specialtyId,
      levelId: params.levelId,
      languageMode: params.languageMode,
    }),
  });

  if (!response.ok || !response.body) {
    let errMsg = 'تعذر بدء معالجة المحاضرة على الخادم.';
    try {
      const data = (await response.json()) as { error?: string };
      if (data.error) errMsg = data.error;
    } catch {
      // Ignore
    }
    throw new Error(errMsg);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let result: {
    lectureId: string;
    durationSec: number;
    audioUrl: string;
    segments: TranscriptSegment[];
    summary: string;
  } | null = null;

  const processLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return;
    const jsonStr = trimmed.slice(5).trim();
    if (!jsonStr) return;
    const evt = JSON.parse(jsonStr) as {
      type: 'progress' | 'done' | 'error';
      phase?: string;
      currentChunk?: number;
      totalChunks?: number;
      message?: string;
      lectureId?: string;
      durationSec?: number;
      audioUrl?: string;
      segments?: TranscriptSegment[];
      summary?: string;
      error?: string;
    };

    if (evt.type === 'progress') {
      params.onTranscribeProgress({
        phase: evt.phase || 'transcribing',
        currentChunk: evt.currentChunk || 1,
        totalChunks: evt.totalChunks || 1,
        message: evt.message || 'جاري معالجة المحاضرة...',
      });
    } else if (evt.type === 'done') {
      result = {
        lectureId: evt.lectureId || uploadId,
        durationSec: evt.durationSec || params.clientDurationSec || 60,
        audioUrl: evt.audioUrl || '',
        segments: Array.isArray(evt.segments) ? evt.segments : [],
        summary: evt.summary || '',
      };
    } else if (evt.type === 'error') {
      throw new Error(evt.error || 'حدث خطأ أثناء تفريغ المحاضرة.');
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      processLine(line);
    }
  }
  if (buffer.trim()) {
    processLine(buffer);
  }

  if (!result) {
    throw new Error('لم يكتمل تفريغ المحاضرة. يرجى المحاولة مرة أخرى.');
  }
  return result;
}

export async function runLectureAnalysis(params: {
  action:
    | 'summary'
    | 'explain'
    | 'focus_points'
    | 'quiz'
    | 'flashcards'
    | 'mindmap'
    | 'revision_plan'
    | 'reexplain_point'
    | 'compare';
  title: string;
  doctorName?: string;
  durationSec?: number;
  transcriptText: string;
  secondTitle?: string;
  secondTranscriptText?: string;
  selectedPoint?: string;
  timeLabel?: string;
  specialtyId: SpecialtyId;
  levelId: LevelId;
  languageMode: LanguageMode;
}): Promise<{
  text?: string;
  focusPoints?: Array<Omit<LectureFocusPoint, 'id'>>;
  quiz?: { mcqs: LectureMcq[]; written: LectureWrittenQuestion[] };
  flashCards?: Array<Omit<LectureFlashCard, 'id'>>;
}> {
  const res = await fetch('/api/lecture/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as {
    text?: string;
    focusPoints?: Array<Omit<LectureFocusPoint, 'id'>>;
    quiz?: { mcqs: LectureMcq[]; written: LectureWrittenQuestion[] };
    flashCards?: Array<Omit<LectureFlashCard, 'id'>>;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'تعذر تنفيذ التحليل حالياً.');
  }
  return data;
}

export async function askAboutLectureStream(params: {
  question: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  title: string;
  transcriptText: string;
  specialtyId: SpecialtyId;
  levelId: LevelId;
  languageMode: LanguageMode;
  onDelta: (fullText: string) => void;
}): Promise<string> {
  const res = await fetch('/api/lecture/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      question: params.question,
      history: params.history,
      title: params.title,
      transcriptText: params.transcriptText,
      specialtyId: params.specialtyId,
      levelId: params.levelId,
      languageMode: params.languageMode,
    }),
  });
  if (!res.ok || !res.body) {
    throw new Error('تعذر الاتصال بخدمة الأسئلة.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let acc = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const jsonStr = trimmed.slice(5).trim();
      if (!jsonStr) continue;
      const evt = JSON.parse(jsonStr) as {
        type: 'delta' | 'done' | 'error';
        text?: string;
        error?: string;
      };
      if (evt.type === 'delta' && evt.text) {
        acc += evt.text;
        params.onDelta(acc);
      } else if (evt.type === 'error') {
        throw new Error(evt.error || 'حدث خطأ أثناء الإجابة.');
      }
    }
  }
  return acc;
}

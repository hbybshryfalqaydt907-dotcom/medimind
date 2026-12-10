import express, { type Express } from 'express';
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { GoogleGenAI, ThinkingLevel, Type, createPartFromUri } from '@google/genai';
import type {
  AppConfig,
  LanguageMode,
  LevelId,
  SpecialtyId,
} from '../data/medicalDefaults.ts';

const execFileAsync = promisify(execFile);

interface ServerDeps {
  ai: GoogleGenAI;
  loadConfig: () => AppConfig;
  dataDir: string;
}

interface ParsedSegment {
  id: string;
  timeSec: number;
  timeLabel: string;
  speaker: 'doctor' | 'student' | 'unknown';
  text: string;
}

function stripStars(text: string): string {
  return text.replace(/\*\*/g, '');
}

function formatTimeSec(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function parseTimestampToken(raw: string): number | null {
  const parts = raw.trim().split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

function detectSpeaker(line: string): {
  speaker: 'doctor' | 'student' | 'unknown';
  cleanedText: string;
} {
  const trimmed = line.trim();
  const doctorMatch =
    /^(?:الدكتور(?:\s+قال)?|الأستاذ|المحاضر|Doctor|Professor|Lecturer|Speaker\s*1)\s*[:：\-]\s*(.+)$/i.exec(
      trimmed
    );
  if (doctorMatch) {
    return { speaker: 'doctor', cleanedText: doctorMatch[1].trim() };
  }

  const studentMatch =
    /^(?:طالب(?:\s+سأل)?|الطالب|طالبة|Student|Speaker\s*2)\s*[:：\-]\s*(.+)$/i.exec(
      trimmed
    );
  if (studentMatch) {
    return { speaker: 'student', cleanedText: studentMatch[1].trim() };
  }

  return { speaker: 'unknown', cleanedText: trimmed };
}

function parseChunkTranscript(
  rawText: string,
  chunkOffsetSec: number,
  chunkDurationSec: number,
  chunkIdx: number
): ParsedSegment[] {
  const cleaned = stripStars(rawText || '').trim();
  if (!cleaned) return [];

  const lines = cleaned
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed: ParsedSegment[] = [];
  const lineTsRegex = /^\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s*(?:[-–—]\s*)?(.*)$/;

  let hasAnyTimestamp = false;
  for (const line of lines) {
    if (lineTsRegex.test(line)) {
      hasAnyTimestamp = true;
      break;
    }
  }

  if (hasAnyTimestamp) {
    let lastLocalSec = 0;
    lines.forEach((line, idx) => {
      const m = lineTsRegex.exec(line);
      let localSec = lastLocalSec;
      let rest = line;
      if (m) {
        const parsedSec = parseTimestampToken(m[1]);
        if (parsedSec !== null && parsedSec <= chunkDurationSec + 120) {
          localSec = parsedSec;
          lastLocalSec = parsedSec;
        }
        rest = m[2].trim();
      }
      if (!rest) return;
      const { speaker, cleanedText } = detectSpeaker(rest);
      const absSec = chunkOffsetSec + localSec;
      parsed.push({
        id: `seg_${chunkIdx}_${idx}_${absSec}`,
        timeSec: absSec,
        timeLabel: formatTimeSec(absSec),
        speaker: speaker === 'unknown' ? 'doctor' : speaker,
        text: cleanedText,
      });
    });
    return parsed;
  }

  // Fallback: split sentences and distribute timestamps evenly across chunk duration
  const units =
    lines.length > 2
      ? lines
      : cleaned
          .split(/(?<=[.؟!])\s+/)
          .map((s) => s.trim())
          .filter(Boolean);

  const count = Math.max(1, units.length);
  const safeDur = Math.max(10, chunkDurationSec);
  units.forEach((unit, idx) => {
    const localSec = Math.floor((idx / count) * safeDur);
    const absSec = chunkOffsetSec + localSec;
    const { speaker, cleanedText } = detectSpeaker(unit);
    parsed.push({
      id: `seg_${chunkIdx}_${idx}_${absSec}`,
      timeSec: absSec,
      timeLabel: formatTimeSec(absSec),
      speaker: speaker === 'unknown' ? 'doctor' : speaker,
      text: cleanedText,
    });
  });
  return parsed;
}

function selectRelevantTranscriptContext(
  transcript: string,
  query: string,
  maxChars = 68000
): string {
  if (transcript.length <= maxChars) return transcript;

  const lines = transcript.split('\n');
  const keywords = query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3);

  // Also check if student mentioned a timestamp like 12:30
  const timeMatch = /(\d{1,2}:\d{2})/.exec(query);
  const scored = lines.map((line, idx) => {
    const lower = line.toLowerCase();
    let score = 0;
    for (const kw of keywords) {
      if (lower.includes(kw)) score += 3;
    }
    if (timeMatch && line.includes(timeMatch[1].slice(0, 4))) score += 8;
    return { idx, score };
  });

  const pickedIndices = new Set<number>();
  // Include intro & outro + top matching windows
  for (let i = 0; i < Math.min(25, lines.length); i++) pickedIndices.add(i);
  for (let i = Math.max(0, lines.length - 20); i < lines.length; i++) pickedIndices.add(i);

  scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 60)
    .forEach((s) => {
      for (let d = -3; d <= 5; d++) {
        const target = s.idx + d;
        if (target >= 0 && target < lines.length) pickedIndices.add(target);
      }
    });

  const sorted = Array.from(pickedIndices).sort((a, b) => a - b);
  let out = '';
  for (const idx of sorted) {
    const next = `${lines[idx]}\n`;
    if (out.length + next.length > maxChars) break;
    out += next;
  }
  return out || transcript.slice(0, maxChars);
}

async function generateWithFallback(
  ai: GoogleGenAI,
  params: {
    contents: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'];
    config?: Parameters<GoogleGenAI['models']['generateContent']>[0]['config'];
    models?: string[];
  }
) {
  const modelList = params.models || ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
  let lastError: unknown = null;
  for (const model of modelList) {
    try {
      const config = { ...(params.config || {}) };
      if (model === 'gemini-4-hydrogen' && !config.thinkingConfig) {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      } else if (model !== 'gemini-4-hydrogen' && config.thinkingConfig) {
        delete config.thinkingConfig;
      }
      return await ai.models.generateContent({
        model,
        contents: params.contents,
        config,
      });
    } catch (err) {
      lastError = err;
      console.warn(`Lecture model fallback (${model}):`, err);
    }
  }
  throw lastError || new Error('Model generation failed');
}

export function registerLectureRoutes(app: Express, deps: ServerDeps): void {
  const { ai, loadConfig, dataDir } = deps;
  const lecturesDir = path.join(dataDir, 'lectures');
  const uploadsDir = path.join(lecturesDir, 'uploads');
  const audioDir = path.join(lecturesDir, 'audio');
  const chunksDir = path.join(lecturesDir, 'chunks');

try {
  for (const dir of [lectureDir, uploadsDir, audioDir, chunksDir]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
} catch {}

  // 1. Chunked Binary Upload (supports huge 3-hour MP3/WAV/M4A/MP4/OGG/AAC files through Cloud Run limits)
  app.post(
    '/api/lecture/upload-chunk',
    express.raw({
      type: () => true,
      limit: '16mb',
    }),
    (req, res) => {
      const uploadId = String(req.query.uploadId || '').replace(/[^a-zA-Z0-9_-]/g, '');
      const index = Number(req.query.index ?? 0);
      const rawExt = String(req.query.ext || 'webm')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
      const ext = rawExt || 'webm';

      if (!uploadId || !Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'تعذر استلام بيانات الصوت. يرجى التأكد من صلاحية الملف.' });
        return;
      }

      const targetPath = path.join(uploadsDir, `${uploadId}.${ext}`);
      try {
        if (index === 0) {
          fs.writeFileSync(targetPath, req.body);
        } else {
          fs.appendFileSync(targetPath, req.body);
        }
        res.json({ ok: true, bytesWritten: req.body.length });
      } catch (err) {
        console.error('Upload chunk write error:', err);
        res.status(500).json({ error: 'تعذر حفظ جزء من الملف على الخادم.' });
      }
    }
  );

  // 2. Transcribe Lecture (SSE streaming progress for chunked audio up to 3 hours)
  app.post('/api/lecture/transcribe-stream', async (req, res) => {
    const body = req.body as {
      uploadId?: string;
      ext?: string;
      title?: string;
      doctorName?: string;
      languageMode?: LanguageMode;
      specialtyId?: SpecialtyId;
      levelId?: LevelId;
      clientDurationSec?: number;
    };

    const uploadId = String(body.uploadId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const ext =
      String(body.ext || 'webm')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '') || 'webm';
    const inputPath = path.join(uploadsDir, `${uploadId}.${ext}`);

    if (!uploadId || !fs.existsSync(inputPath) || fs.statSync(inputPath).size === 0) {
      res.status(400).json({ error: 'لم يتم العثور على الملف المرفوع أو أن الملف فارغ. يرجى المحاولة مرة أخرى.' });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(': connected\n\n');

    let clientClosed = false;
    res.on('close', () => {
      if (!res.writableEnded) clientClosed = true;
    });

    const keepaliveTimer = setInterval(() => {
      if (!clientClosed && !res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 3000);

    const sendEvt = (payload: Record<string, unknown>) => {
      if (!clientClosed && !res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    const lectureId = `lec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const outAudioPath = path.join(audioDir, `${lectureId}.mp3`);
    const lectureChunkDir = path.join(chunksDir, lectureId);

    class UserFacingAudioError extends Error {}

    try {
      sendEvt({
        type: 'progress',
        phase: 'preparing',
        currentChunk: 0,
        totalChunks: 1,
        message: 'جاري فحص المحاضرة وتجهيز المسار الصوتي...',
      });

      // Probe duration + verify at least one audio stream exists
      let durationSec = Number(body.clientDurationSec) || 0;
      let hasAudioStream = true;
      try {
        const { stdout: streamsOut } = await execFileAsync('ffprobe', [
          '-v',
          'error',
          '-select_streams',
          'a',
          '-show_entries',
          'stream=codec_type',
          '-of',
          'csv=p=0',
          inputPath,
        ]);
        hasAudioStream = streamsOut.trim().length > 0;
      } catch {
        // Ignore probe failure here and let ffmpeg inspect the container
      }

      if (!hasAudioStream) {
        throw new UserFacingAudioError('الملف المرفوع لا يحتوي على أي مسار صوتي مسجل.');
      }

      try {
        const { stdout } = await execFileAsync('ffprobe', [
          '-v',
          'error',
          '-show_entries',
          'format=duration',
          '-of',
          'default=noprint_wrappers=1:nokey=1',
          inputPath,
        ]);
        const parsedDur = parseFloat(stdout.trim());
        if (!Number.isNaN(parsedDur) && parsedDur > 0) {
          durationSec = Math.round(parsedDur);
        }
      } catch {
        // Fallback to clientDurationSec
      }

      // Normalize to crisp fast-seekable mono MP3 (resilient to quirky mobile voice memos / containers)
      try {
        await execFileAsync(
          'ffmpeg',
          [
            '-y',
            '-nostdin',
            '-loglevel',
            'error',
            '-fflags',
            '+genpts+discardcorrupt',
            '-err_detect',
            'ignore_err',
            '-i',
            inputPath,
            '-vn',
            '-map',
            '0:a:0',
            '-ac',
            '1',
            '-ar',
            '22050',
            '-b:a',
            '48k',
            '-map_metadata',
            '-1',
            outAudioPath,
          ],
          { maxBuffer: 10 * 1024 * 1024 }
        );
      } catch (firstFfmpegErr) {
        console.warn('Primary ffmpeg pass failed, trying compatibility pass:', firstFfmpegErr);
        try {
          await execFileAsync(
            'ffmpeg',
            [
              '-y',
              '-nostdin',
              '-loglevel',
              'error',
              '-ignore_unknown',
              '-i',
              inputPath,
              '-vn',
              '-ac',
              '1',
              '-ar',
              '16000',
              '-b:a',
              '48k',
              outAudioPath,
            ],
            { maxBuffer: 10 * 1024 * 1024 }
          );
        } catch (secondFfmpegErr) {
          console.error('Compatibility ffmpeg pass failed:', secondFfmpegErr);
          throw new UserFacingAudioError(
            'تعذر قراءة هذا التنسيق الصوتي أو أن الملف تالف. جرب صيغة MP3 أو M4A أو WAV أو أعد تسجيل المحاضرة.'
          );
        }
      }

      // Clean raw upload immediately after conversion
      try {
        fs.unlinkSync(inputPath);
      } catch {
        // Ignore cleanup warning
      }

      if (!fs.existsSync(outAudioPath) || fs.statSync(outAudioPath).size === 0) {
        throw new UserFacingAudioError('لم يتم العثور على صوت قابل للمعالجة في هذا الملف.');
      }

      // Re-probe normalized MP3 duration if missing
      if (!durationSec) {
        try {
          const { stdout } = await execFileAsync('ffprobe', [
            '-v',
            'error',
            '-show_entries',
            'format=duration',
            '-of',
            'default=noprint_wrappers=1:nokey=1',
            outAudioPath,
          ]);
          const d = parseFloat(stdout.trim());
          if (!Number.isNaN(d) && d > 0) durationSec = Math.round(d);
        } catch {
          durationSec = 60;
        }
      }

     try {
  if (!fs.existsSync(lectureChunkDir)) {
    fs.mkdirSync(lectureChunkDir, { recursive: true });
  }
} catch {}

      // Split into 15-minute (900s ~ 5.4MB) chunks with stream copy for fast, timeout-free Gemini processing up to 3 hours
      const CHUNK_SECONDS = 900;
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-nostdin',
          '-loglevel',
          'error',
          '-i',
          outAudioPath,
          '-f',
          'segment',
          '-segment_time',
          String(CHUNK_SECONDS),
          '-c',
          'copy',
          path.join(lectureChunkDir, 'chunk_%03d.mp3'),
        ],
        { maxBuffer: 10 * 1024 * 1024 }
      );

      let chunkFiles = fs
        .readdirSync(lectureChunkDir)
        .filter((f) => f.endsWith('.mp3'))
        .sort();

      // Safety fallback if segmenter produced nothing for tiny clips
      if (chunkFiles.length === 0) {
        fs.copyFileSync(outAudioPath, path.join(lectureChunkDir, 'chunk_000.mp3'));
        chunkFiles = ['chunk_000.mp3'];
      }

      const totalChunks = chunkFiles.length;
      const allSegments: ParsedSegment[] = [];

      const cfg = loadConfig();
      const spec =
        cfg.specialties.find((s) => s.id === (body.specialtyId || 'medicine')) ||
        cfg.specialties[0];

      const transcribePrompt = `Transcribe ONLY the actual speech heard in this medical university lecture audio accurately in its original spoken language (Arabic, English, or Arabic mixed with English medical terminology).
Context specialty: ${spec?.nameEn || 'Medicine'}.
Rules:
1. Output EVERY spoken point with a timestamp at the start of each line in [MM:SS] format relative to THIS audio clip (starting from [00:00]).
2. Detect speakers and prefix each line as either:
   - "الدكتور قال: " (for the lecturer/professor, or "Doctor: " if lecture is purely English)
   - "طالب سأل: " (when a student asks or comments, or "Student: " if English)
3. Preserve exact medical terms, drug names, numbers, lab values, and formulas accurately.
4. Notice any phrases where the lecturer emphasizes exam importance (e.g. "هاد مهم", "بيجي بالامتحان", "important", "exam") and transcribe them faithfully.
5. NEVER invent speech if the audio is silent or contains only noise. If no speech is heard, return "[00:00] الدكتور قال: (مقطع صوتي صامت أو غير واضح)".
6. NEVER use ** (double asterisks) anywhere.`;

      for (let i = 0; i < chunkFiles.length; i++) {
        if (clientClosed) break;

        sendEvt({
          type: 'progress',
          phase: 'transcribing',
          currentChunk: i + 1,
          totalChunks,
          message:
            totalChunks > 1
              ? `جاري معالجة الجزء ${i + 1} من ${totalChunks}...`
              : 'جاري تفريغ المحاضرة وتحديد المتحدثين والتوقيت...',
        });

        const chunkPath = path.join(lectureChunkDir, chunkFiles[i]);
        const chunkBytes = fs.readFileSync(chunkPath);

        let chunkDuration = CHUNK_SECONDS;
        try {
          const { stdout } = await execFileAsync('ffprobe', [
            '-v',
            'error',
            '-show_entries',
            'format=duration',
            '-of',
            'default=noprint_wrappers=1:nokey=1',
            chunkPath,
          ]);
          const cd = parseFloat(stdout.trim());
          if (!Number.isNaN(cd) && cd > 0) chunkDuration = Math.round(cd);
        } catch {
          // Keep default
        }

        // For chunks > 2 MB, upload via Gemini Files API to avoid oversized inlineData JSON payloads
        let uploadedFileName: string | undefined;
        let audioPart: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'] = '';

        try {
          if (chunkBytes.length > 2 * 1024 * 1024) {
            try {
              let uploaded = await ai.files.upload({
                file: chunkPath,
                config: {
                  mimeType: 'audio/mpeg',
                  displayName: `${lectureId}_part_${i + 1}.mp3`,
                },
              });
              uploadedFileName = uploaded.name;
              if (uploaded.name && uploaded.state === 'PROCESSING') {
                const pollName = uploaded.name;
                for (let poll = 0; poll < 10; poll++) {
                  await new Promise((r) => setTimeout(r, 800));
                  uploaded = await ai.files.get({ name: pollName });
                  if (uploaded.state !== 'PROCESSING') break;
                }
              }
              if (uploaded.uri) {
                audioPart = {
                  parts: [
                    createPartFromUri(uploaded.uri, uploaded.mimeType || 'audio/mpeg'),
                    { text: transcribePrompt },
                  ],
                };
              }
            } catch (uploadErr) {
              console.warn('Gemini Files API audio upload fallback to inlineData:', uploadErr);
            }
          }

          if (!audioPart) {
            audioPart = {
              parts: [
                {
                  inlineData: {
                    mimeType: 'audio/mpeg',
                    data: chunkBytes.toString('base64'),
                  },
                },
                { text: transcribePrompt },
              ],
            };
          }

          const transcribeResp = await generateWithFallback(ai, {
            models: ['gemini-3.5-transcribe', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
            contents: audioPart,
          });

          const chunkText = transcribeResp.text || '';
          const chunkSegs = parseChunkTranscript(
            chunkText,
            i * CHUNK_SECONDS,
            chunkDuration,
            i
          );
          allSegments.push(...chunkSegs);
        } finally {
          if (uploadedFileName) {
            await ai.files.delete({ name: uploadedFileName }).catch(() => {});
          }
        }
      }

      // Clean temp chunks
      try {
        fs.rmSync(lectureChunkDir, { recursive: true, force: true });
      } catch {
        // Non-fatal
      }

      if (clientClosed) return;

      sendEvt({
        type: 'progress',
        phase: 'summarizing',
        currentChunk: totalChunks,
        totalChunks,
        message: 'جاري إعداد الملخص العلمي المبدئي...',
      });

      const mergedText = allSegments
        .map((s) => `[${s.timeLabel}] ${s.speaker === 'student' ? 'طالب سأل:' : 'الدكتور قال:'} ${s.text}`)
        .join('\n');

      let initialSummary = '';
      if (mergedText.trim()) {
        try {
          const langNote =
            body.languageMode === 'en'
              ? 'Write in clear clinical English.'
              : 'اكتب باللغة العربية الواضحة مع إبقاء المصطلحات الطبية الإنجليزية عند الحاجة.';
          const sumResp = await generateWithFallback(ai, {
            contents: `Summarize this medical lecture transcript cleanly for a ${spec?.nameEn || 'Medical'} student.
${langNote}
NEVER use ** (double asterisks) anywhere. Use clean ## headings and bullet points (- ):
## الفكرة الرئيسية للمحاضرة
## أهم 5-7 نقاط أساسية
## التعريفات والمصطلحات المهمة
## الأرقام والقيم المرجعية المهمة

Transcript:
${selectRelevantTranscriptContext(mergedText, 'summary main points definitions numbers', 60000)}`,
          });
          initialSummary = stripStars(sumResp.text || '').trim();
        } catch {
          initialSummary = '';
        }
      }

      sendEvt({
        type: 'done',
        lectureId,
        durationSec,
        audioUrl: `/api/lecture/audio/${lectureId}`,
        segments: allSegments,
        summary: initialSummary,
        message: 'خلصت',
      });
    } catch (err) {
      console.error('Lecture transcription error:', err);
      const errMsg =
        err instanceof UserFacingAudioError
          ? err.message
          : 'تعذر إتمام معالجة الصوت حالياً، يرجى المحاولة مرة أخرى.';
      sendEvt({
        type: 'error',
        error: errMsg,
      });
    } finally {
      clearInterval(keepaliveTimer);
      try {
        if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
        if (fs.existsSync(lectureChunkDir)) {
          fs.rmSync(lectureChunkDir, { recursive: true, force: true });
        }
      } catch {
        // Ignore
      }
      if (!res.writableEnded) res.end();
    }
  });

  // 3. Range-enabled Audio Streaming Endpoint (instant seeking to any minute up to 3 hours)
  app.get('/api/lecture/audio/:lectureId', (req, res) => {
    const lectureId = String(req.params.lectureId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const filePath = path.join(audioDir, `${lectureId}.mp3`);
    if (!lectureId || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Audio not found.' });
      return;
    }

    const stat = fs.statSync(filePath);
    const total = stat.size;
    const range = req.headers.range;

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : Math.min(start + 1024 * 1024 - 1, total - 1);
      if (Number.isNaN(start) || start >= total || end >= total) {
        res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
        return;
      }
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
        'Content-Type': 'audio/mpeg',
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': total,
        'Accept-Ranges': 'bytes',
        'Content-Type': 'audio/mpeg',
      });
      fs.createReadStream(filePath).pipe(res);
    }
  });

  // 4. Lecture AI Studio Actions (Summary, Professor Explain, Focus Points, 10+5 Quiz, FlashCards, MindMap, Revision Plan, Re-explain Point, Compare)
  app.post('/api/lecture/analyze', async (req, res) => {
    const body = req.body as {
      action?: string;
      title?: string;
      doctorName?: string;
      durationSec?: number;
      transcriptText?: string;
      secondTitle?: string;
      secondTranscriptText?: string;
      selectedPoint?: string;
      timeLabel?: string;
      specialtyId?: SpecialtyId;
      levelId?: LevelId;
      languageMode?: LanguageMode;
    };

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      return;
    }

    const transcript = (body.transcriptText || '').trim();
    if (!transcript) {
      res.status(400).json({ error: 'نص المحاضرة غير متوفر.' });
      return;
    }

    const cfg = loadConfig();
    const spec =
      cfg.specialties.find((s) => s.id === (body.specialtyId || 'medicine')) ||
      cfg.specialties[0];
    const lvl =
      cfg.levels.find((l) => l.id === (body.levelId || 'year2')) || cfg.levels[0];
    const langMode = body.languageMode || 'mixed';
    const langInstruction =
      langMode === 'en'
        ? 'Respond in clear academic clinical English.'
        : langMode === 'ar'
          ? 'اكتب الإجابة باللغة العربية الفصيحة الواضحة والمبسطة.'
          : 'اكتب بالعربية السلسة الواضحة مع إبقاء المصطلحات الطبية الإنجليزية الدقيقة عند الحاجة.';

    const action = body.action || 'summary';
    const slicedTranscript = selectRelevantTranscriptContext(transcript, action, 70000);

    try {
      if (action === 'focus_points') {
        const response = await generateWithFallback(ai, {
          contents: `Analyze this lecture transcript and find ALL concepts, terms, numbers, or exam hints that the professor repeated, emphasized, or flagged as important (e.g., "هاد مهم", "بيجي بالامتحان", "ركزوا", "important", "high yield", or repeated topics).
${langInstruction}
NEVER use ** anywhere.
Return a JSON array of 3 to 8 emphasized items, each with:
- topic: clear title of the emphasized concept
- repeatCount: integer count of times mentioned/emphasized (minimum 2 if repeated, or 1 if explicitly flagged as exam-important)
- timestamps: array of MM:SS or HH:MM:SS timestamps from the transcript where it appeared
- reason: short note on why/how the doctor emphasized it
- alertMessage: warning message in Arabic like "انتبه، الدكتور ركز على هاي النقطة 3 مرات"

Transcript:
${slicedTranscript}`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  topic: { type: Type.STRING },
                  repeatCount: { type: Type.INTEGER },
                  timestamps: { type: Type.ARRAY, items: { type: Type.STRING } },
                  reason: { type: Type.STRING },
                  alertMessage: { type: Type.STRING },
                },
                required: ['topic', 'repeatCount', 'timestamps', 'reason', 'alertMessage'],
              },
            },
          },
        });
        const items = JSON.parse((response.text || '[]').trim());
        res.json({ focusPoints: Array.isArray(items) ? items : [] });
        return;
      }

      if (action === 'quiz') {
        const response = await generateWithFallback(ai, {
          contents: `Create a university-exam-style assessment strictly from this lecture for a ${spec?.nameEn} student at level "${lvl?.nameEn}".
${langInstruction}
NEVER use ** stars anywhere.
Generate:
- mcqs: EXACTLY 10 multiple-choice questions (each with 4 options, correctIndex 0-3, detailed explanation, and timestamp timeLabel from the lecture)
- written: EXACTLY 5 short-essay / clinical written questions with modelAnswer, 2-4 keyPoints, and timeLabel.

Lecture Transcript:
${slicedTranscript}`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                mcqs: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      question: { type: Type.STRING },
                      options: { type: Type.ARRAY, items: { type: Type.STRING } },
                      correctIndex: { type: Type.INTEGER },
                      explanation: { type: Type.STRING },
                      timeLabel: { type: Type.STRING },
                    },
                    required: ['question', 'options', 'correctIndex', 'explanation', 'timeLabel'],
                  },
                },
                written: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      question: { type: Type.STRING },
                      modelAnswer: { type: Type.STRING },
                      keyPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
                      timeLabel: { type: Type.STRING },
                    },
                    required: ['question', 'modelAnswer', 'keyPoints', 'timeLabel'],
                  },
                },
              },
              required: ['mcqs', 'written'],
            },
          },
        });
        const parsed = JSON.parse((response.text || '{}').trim());
        res.json({ quiz: parsed });
        return;
      }

      if (action === 'flashcards') {
        const response = await generateWithFallback(ai, {
          contents: `Create 10 to 14 high-yield study Flash Cards strictly from this medical lecture for a ${spec?.nameEn} student (${lvl?.nameEn}).
${langInstruction}
NEVER use ** stars anywhere.

Lecture Transcript:
${slicedTranscript}`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  front: { type: Type.STRING },
                  back: { type: Type.STRING },
                  category: { type: Type.STRING },
                },
                required: ['front', 'back', 'category'],
              },
            },
          },
        });
        const cards = JSON.parse((response.text || '[]').trim());
        res.json({ flashCards: Array.isArray(cards) ? cards : [] });
        return;
      }

      let prompt = '';
      if (action === 'summary') {
        prompt = `Create a clean, structured, professional summary of this lecture for a ${spec?.nameEn} student (${lvl?.nameEn}).
${langInstruction}
NEVER use ** (double asterisks) anywhere. Use clean ## headings and - bullet points:
## الفكرة الرئيسية للمحاضرة
## أهم النقاط الأساسية (5-7 نقاط)
## التعريفات والمصطلحات المحورية
## الأرقام والنسب والمعدلات المهمة

Lecture: "${body.title || 'محاضرة طبية'}"
Transcript:
${slicedTranscript}`;
      } else if (action === 'explain') {
        prompt = `Explain this entire lecture like the world's warmest, clearest medical professor for a ${spec?.nameEn} student (${lvl?.nameEn}).
${langInstruction}
NEVER use ** (double asterisks) anywhere.
Include:
## الفكرة الجوهرية وبساطتها
## قصة مريض حقيقية توضح المحاضرة
## الشرح التفصيلي المتسلسل والآليات
## التطبيق السريري لتخصصك (${spec?.nameAr})
## المصادر العلمية: cite relevant StatPearls, NICE Guidelines, and WHO references with URLs (https://www.ncbi.nlm.nih.gov/books/NBK430685/ , https://www.nice.org.uk/guidance , https://www.who.int/publications/guidelines).

Transcript:
${slicedTranscript}`;
      } else if (action === 'mindmap') {
        prompt = `Create a visual Mind Map of this lecture for a ${spec?.nameEn} student.
${langInstruction}
NEVER use ** stars anywhere.
First output a crisp educational Mind Map SVG diagram strictly in:
[SVG_DIAGRAM title="خريطة ذهنية: ${(body.title || 'المحاضرة').replace(/"/g, '')}"]
<svg viewBox="0 0 720 420" xmlns="http://www.w3.org/2000/svg">...</svg>
[/SVG_DIAGRAM]
STRICT SVG RULES: NO markdown backticks around SVG, NO XML comments <!-- -->, NO unescaped "&", ALWAYS close </svg> and [/SVG_DIAGRAM]. Place central lecture node in the middle (#0F766E) with 4-6 clear radial branch nodes (#0284C7, #D97706, #E11D48, #1E293B) and readable labels.
Follow the diagram with a concise structured hierarchical outline of the branches.

Transcript:
${slicedTranscript}`;
      } else if (action === 'revision_plan') {
        prompt = `Create a practical Spaced Repetition Revision Plan for this lecture ("${body.title || 'المحاضرة'}") tailored to a ${spec?.nameEn} student (${lvl?.nameEn}).
${langInstruction}
NEVER use ** stars anywhere.
Structure the plan with:
## جدول المراجعة المتباعدة
- بعد يوم واحد (اليوم 1): ماذا يراجع تحديداً من المحاضرة وكم دقيقة
- بعد 3 أيام (اليوم 3): استرجاع نشط + حل الأسئلة + النقاط التي ركز عليها الدكتور
- بعد أسبوع (اليوم 7): مراجعة الخريطة الذهنية والربط السريري
- قبل الامتحان (المراجعة السريعة): أهم ما لا يُنسى في 15 دقيقة
## نصائح تثبيت المعلومة لهذه المحاضرة تحديداً

Transcript:
${slicedTranscript}`;
      } else if (action === 'reexplain_point') {
        prompt = `The student did NOT understand this specific point from the lecture (at ${body.timeLabel || ''}):
"${body.selectedPoint || ''}"

NEVER repeat the same phrasing. Re-explain this exact point from ZERO using a completely NEW, unforgettable method:
1. A vivid everyday analogy or mini-story
2. A clear real patient vignette
3. An illustrative visual SVG diagram wrapped strictly in [SVG_DIAGRAM title="..."]<svg viewBox="0 0 720 420" xmlns="http://www.w3.org/2000/svg">...</svg>[/SVG_DIAGRAM] (NO markdown fences, NO XML comments, NO raw "&", ALWAYS close </svg> and [/SVG_DIAGRAM])
4. Connect it directly back to the lecture context.
${langInstruction}
NEVER use ** stars anywhere.

Surrounding Lecture Context:
${selectRelevantTranscriptContext(transcript, body.selectedPoint || '', 30000)}`;
      } else if (action === 'compare') {
        const secondTranscript = selectRelevantTranscriptContext(
          (body.secondTranscriptText || '').trim(),
          'compare differences new points',
          34000
        );
        const firstTranscript = selectRelevantTranscriptContext(
          transcript,
          'compare differences new points',
          34000
        );
        prompt = `Compare these two medical lectures on related topics for a ${spec?.nameEn} student (${lvl?.nameEn}).
${langInstruction}
NEVER use ** stars anywhere.
Include clean sections:
## أوجه التشابه والمفاهيم المشتركة
## ما الجديد في المحاضرة الثانية ("${body.secondTitle || 'المحاضرة الثانية'}")؟
## الاختلافات والتفاصيل الإضافية (جدول مقارنة | العنصر | المحاضرة 1 | المحاضرة 2 |)
## خلاصة المذاكرة الموحدة للامتحان

Lecture 1 ("${body.title || 'المحاضرة الأولى'}"):
${firstTranscript}

Lecture 2 ("${body.secondTitle || 'المحاضرة الثانية'}"):
${secondTranscript}`;
      } else {
        res.status(400).json({ error: 'Unknown lecture action.' });
        return;
      }

      const resp = await generateWithFallback(ai, { contents: prompt });
      res.json({ text: stripStars(resp.text || '').trim() });
    } catch (err) {
      console.error('Lecture analyze error:', err);
      res.status(500).json({ error: 'تعذر تحليل المحاضرة حالياً. يرجى المحاولة مرة أخرى.' });
    }
  });

  // 5. Ask About Lecture (SSE Streaming Q&A citing exact minutes e.g. "الدكتور حكى هاد بالدقيقة 12:30")
  app.post('/api/lecture/ask', async (req, res) => {
    const body = req.body as {
      question?: string;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
      title?: string;
      transcriptText?: string;
      specialtyId?: SpecialtyId;
      levelId?: LevelId;
      languageMode?: LanguageMode;
    };

    const question = (body.question || '').trim();
    const transcript = (body.transcriptText || '').trim();
    if (!question || !transcript) {
      res.status(400).json({ error: 'Question and lecture transcript are required.' });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      return;
    }

    const cfg = loadConfig();
    const spec =
      cfg.specialties.find((s) => s.id === (body.specialtyId || 'medicine')) ||
      cfg.specialties[0];
    const lvl =
      cfg.levels.find((l) => l.id === (body.levelId || 'year2')) || cfg.levels[0];
    const activeRefs = cfg.references.filter((r) => r.enabled).slice(0, 6);

    const focusedTranscript = selectRelevantTranscriptContext(transcript, question, 65000);
    const langRule =
      body.languageMode === 'en'
        ? 'Answer in clear clinical English.'
        : 'أجب باللغة العربية الواضحة مع إبقاء المصطلحات الطبية الإنجليزية الدقيقة عند الحاجة.';

    const systemInstruction = `You are MediMind answering a ${spec?.nameEn} (${lvl?.nameEn}) student's question specifically about their recorded lecture "${body.title || 'المحاضرة'}".
RULES:
1. Answer primarily from the timestamped lecture transcript provided below, and reinforce with authoritative medical accuracy from the active medical base (${activeRefs.map((r) => r.shortName).join(', ')}) if helpful.
2. ALWAYS cite the exact minute/timestamp from the transcript when referencing what the professor said, e.g. "الدكتور حكى هاد بالدقيقة [12:30]" (use exact [MM:SS] or [HH:MM:SS] format from the transcript).
3. If something was NOT mentioned in the lecture, clearly say "لم يذكر الدكتور هذه النقطة في المحاضرة" first, then optionally clarify briefly from the medical base.
4. NEVER use ** (double asterisks) anywhere.
5. ${langRule}`;

    const contents = [
      {
        role: 'user' as const,
        parts: [{ text: `[نص المحاضرة الكامل بالتوقيت]\n${focusedTranscript}` }],
      },
      {
        role: 'model' as const,
        parts: [{ text: 'فهمت، قرأت نص المحاضرة كاملاً مع التوقيت وسأجيب بدقة مع ذكر الدقيقة.' }],
      },
      ...(Array.isArray(body.history) ? body.history.slice(-6) : []).map((m) => ({
        role: (m.role === 'assistant' ? 'model' : 'user') as 'model' | 'user',
        parts: [{ text: m.content }],
      })),
      {
        role: 'user' as const,
        parts: [{ text: question }],
      },
    ];

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(': connected\n\n');

    let clientClosed = false;
    res.on('close', () => {
      if (!res.writableEnded) clientClosed = true;
    });

    try {
      const stream = await ai.models.generateContentStream({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      for await (const chunk of stream) {
        if (clientClosed) break;
        const delta = chunk.text ? stripStars(chunk.text) : '';
        if (delta) {
          res.write(`data: ${JSON.stringify({ type: 'delta', text: delta })}\n\n`);
        }
      }
      if (!clientClosed && !res.writableEnded) {
        res.write(`data: ${JSON.stringify({ type: 'done' })}\n\n`);
        res.end();
      }
    } catch (err) {
      console.error('Lecture Q&A stream error:', err);
      if (!clientClosed && !res.writableEnded) {
        res.write(
          `data: ${JSON.stringify({ type: 'error', error: 'تعذر الإجابة عن السؤال حالياً.' })}\n\n`
        );
        res.end();
      }
    }
  });
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Mic,
  Square,
  Pause,
  Play,
  Upload,
  Clock,
  Calendar,
  User,
  Trash2,
  Search,
  Edit3,
  Check,
  X,
  Sparkles,
  BookOpen,
  AlertTriangle,
  HelpCircle,
  Layers,
  GitBranch,
  CalendarCheck,
  MessageSquare,
  FileDown,
  ArrowRight,
  GitCompare,
  Loader2,
  RefreshCw,
  Send,
  Volume2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type {
  LanguageMode,
  LevelOption,
  SpecialtyOption,
} from '../data/medicalDefaults';
import type {
  LectureItem,
  TranscriptSegment,
} from '../types/lecture';
import {
  deleteLectureAudioBlob,
  formatSegmentsAsText,
  formatTimeLabel,
  getLectureAudioBlob,
  parseTimeLabelToSeconds,
  saveLectureAudioBlob,
} from '../utils/lectureStore';
import {
  askAboutLectureStream,
  runLectureAnalysis,
  uploadAndTranscribeLecture,
} from '../utils/lectureApi';
import { MessageRenderer } from './MessageRenderer';

interface LectureRecorderViewProps {
  lectures: LectureItem[];
  onAddLecture: (lecture: LectureItem) => void;
  onUpdateLecture: (id: string, updater: (prev: LectureItem) => LectureItem) => void;
  onDeleteLecture: (id: string) => void;
  specialty: SpecialtyOption | undefined;
  level: LevelOption | undefined;
  languageMode: LanguageMode;
}

type LectureDetailTab = 'transcript' | 'study' | 'practice' | 'qa';

export function LectureRecorderView({
  lectures,
  onAddLecture,
  onUpdateLecture,
  onDeleteLecture,
  specialty,
  level,
  languageMode,
}: LectureRecorderViewProps) {
  const isArabic = languageMode !== 'en';
  const [selectedId, setSelectedId] = useState<string | null>(
    lectures[0]?.id || null
  );

  // Recording state
  const [isRecording, setIsRecording] = useState(false);
  const [isPausedRec, setIsPausedRec] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [recTitle, setRecTitle] = useState('');
  const [recDoctor, setRecDoctor] = useState('');
  const [recError, setRecError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const waveformCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileUploadRef = useRef<HTMLInputElement | null>(null);

  // Upload & Transcription Progress
  const [processingState, setProcessingState] = useState<{
    active: boolean;
    uploadPercent: number;
    phase: string;
    currentChunk: number;
    totalChunks: number;
    message: string;
  } | null>(null);

  // Audio playback state
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const [audioSrc, setAudioSrc] = useState<string>('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState<1 | 1.25 | 1.5 | 2>(1);

  // Detail sub-tabs & tools
  const [detailTab, setDetailTab] = useState<LectureDetailTab>('transcript');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingSegId, setEditingSegId] = useState<string | null>(null);
  const [editingSegText, setEditingSegText] = useState('');

  // AI loading flags
  const [aiLoading, setAiLoading] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  // Re-explain selected point modal
  const [reexplainModal, setReexplainModal] = useState<{
    pointText: string;
    timeLabel: string;
    loading: boolean;
    content: string;
  } | null>(null);

  // Quiz & Flashcards interactive state
  const [mcqAnswers, setMcqAnswers] = useState<Record<number, number>>({});
  const [revealedWritten, setRevealedWritten] = useState<Record<number, boolean>>({});
  const [cardIndex, setCardIndex] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);

  // Lecture Q&A state
  const [qaInput, setQaInput] = useState('');
  const [qaStreaming, setQaStreaming] = useState(false);

  // Export state
  const [exportingKind, setExportingKind] = useState<
    'pdf' | 'word' | 'summary_pdf' | null
  >(null);

  // Compare two lectures modal
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareIdA, setCompareIdA] = useState<string>('');
  const [compareIdB, setCompareIdB] = useState<string>('');
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareResult, setCompareResult] = useState<string>('');

  const selectedLecture = useMemo(
    () => lectures.find((l) => l.id === selectedId) || null,
    [lectures, selectedId]
  );

  // Load audio source when selected lecture changes
  useEffect(() => {
    let revokedUrl: string | null = null;
    setIsPlaying(false);
    setCurrentTimeSec(0);
    setAudioDuration(selectedLecture?.durationSec || 0);
    setMcqAnswers({});
    setRevealedWritten({});
    setCardIndex(0);
    setCardFlipped(false);

    if (!selectedLecture) {
      setAudioSrc('');
      return;
    }

    (async () => {
      if (selectedLecture.hasLocalAudioBlob) {
        const blob = await getLectureAudioBlob(selectedLecture.id);
        if (blob) {
          revokedUrl = URL.createObjectURL(blob);
          setAudioSrc(revokedUrl);
          return;
        }
      }
      if (selectedLecture.audioUrl) {
        setAudioSrc(selectedLecture.audioUrl);
      } else {
        setAudioSrc('');
      }
    })();

    return () => {
      if (revokedUrl) URL.revokeObjectURL(revokedUrl);
    };
  }, [selectedLecture?.id]);

  // Apply playback speed
  useEffect(() => {
    if (audioElRef.current) {
      audioElRef.current.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed, audioSrc]);

  // Cleanup recorder on unmount
  useEffect(() => {
    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      audioCtxRef.current?.close().catch(() => {});
    };
  }, []);

  const drawWaveform = () => {
    const canvas = waveformCanvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas || !analyser) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const data = new Uint8Array(analyser.frequencyBinCount);
    const render = () => {
      if (!analyserRef.current) return;
      analyserRef.current.getByteFrequencyData(data);
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const barCount = 36;
      const step = Math.max(1, Math.floor(data.length / barCount));
      const barWidth = Math.max(3, Math.floor(w / barCount) - 3);

      for (let i = 0; i < barCount; i++) {
        const val = data[i * step] || 0;
        const norm = Math.max(0.08, val / 255);
        const barH = Math.round(norm * (h - 8));
        const x = i * (barWidth + 3);
        const y = Math.round((h - barH) / 2);
        ctx.fillStyle = isPausedRec ? '#94a3b8' : '#e11d48';
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(x, y, barWidth, barH, 3);
        } else {
          ctx.rect(x, y, barWidth, barH);
        }
        ctx.fill();
      }
      animFrameRef.current = requestAnimationFrame(render);
    };
    render();
  };

  const startLiveRecording = async () => {
    setRecError(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setRecError('الميكروفون غير مدعوم في هذا المتصفح. يمكنك رفع ملف صوتي أو فيديو.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const audioCtx = new AudioContextCtor();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);
      analyserRef.current = analyser;

      const mimeOptions = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg',
      ];
      // تحويل على المتصفح - من WebM لـ WAV - عشان Vercel ما يحتاج ffmpeg
 const convertToWav = async (blob: Blob): Promise<Blob> => {
    const arrayBuffer = await blob.arrayBuffer();
    const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
    const targetRate = 16000;
    const offlineCtx = new OfflineAudioContext(1, Math.floor(audioBuffer.duration * targetRate), targetRate);
    const source = offlineCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(offlineCtx.destination);
    source.start();
    const resampled = await offlineCtx.startRendering();
    const channelData = resampled.getChannelData(0);
    const length = channelData.length;
    const wavBuffer = new ArrayBuffer(44 + length * 2);
    const view = new DataView(wavBuffer);
    const writeString = (offset: number, str: string) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };
    writeString(0, 'RIFF'); view.setUint32(4, 36 + length * 2, true); writeString(8, 'WAVE');
    writeString(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
    view.setUint16(22, 1, true); view.setUint32(24, targetRate, true);
    view.setUint32(28, targetRate * 2, true); view.setUint16(32, 2, true);
    view.setUint16(34, 16, true); writeString(36, 'data'); view.setUint32(40, length * 2, true);
    let offset = 44;
    for (let i = 0; i < length; i++) {
      const s = Math.max(-1, Math.min(1, channelData[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
      offset += 2;
    }
    await audioCtx.close();
    return new Blob([wavBuffer], { type: 'audio/wav' });
  };
      const supportedMime =
        mimeOptions.find((m) => MediaRecorder.isTypeSupported(m)) || '';

      const recorder = new MediaRecorder(
        stream,
        supportedMime ? { mimeType: supportedMime, audioBitsPerSecond: 48000 } : undefined
      );
      mediaRecorderRef.current = recorder;
      recordedChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          recordedChunksRef.current.push(e.data);
        }
      };

      recorder.start(5000); // 5s timeslices for safe long 3-hour recording
      setIsRecording(true);
      setIsPausedRec(false);
      setRecSeconds(0);

      timerIntervalRef.current = setInterval(() => {
        setRecSeconds((s) => s + 1);
      }, 1000);

      requestAnimationFrame(drawWaveform);
    } catch {
      setRecError('يرجى السماح بالوصول للميكروفون لبدء تسجيل المحاضرة.');
    }
  };

  const pauseOrResumeRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;
    if (isPausedRec) {
      recorder.resume();
      setIsPausedRec(false);
      timerIntervalRef.current = setInterval(() => {
        setRecSeconds((s) => s + 1);
      }, 1000);
    } else {
      recorder.pause();
      setIsPausedRec(true);
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
    }
  };

const stopAndProcessRecording = () => {
  if (timerIntervalRef.current) {
    clearInterval(timerIntervalRef.current);
    timerIntervalRef.current = null;
  }
  setIsRecording(false);
  setIsPaused(false);

  const recorder = mediaRecorderRef.current;
  if (!recorder) {
    alert('لا يوجد تسجيل نشط - التسجيل ضاع، جرب تسجيل جديد بدون ما تطلع من الشاشة');
    return;
  }
  const capturedDuration = Math.max(1, pausedSeconds);
  if (mediaStreamRef.current) {
    // لا توقف التراكات هون، وقفها جوا onstop
  }
  if (analyserRef.current) {
    try { analyserRef.current.close(); } catch {}
    analyserRef.current = null;
  }
  setIsRecording(false);
  setIsPaused(false);

  recorder.onstop = async () => {
    try {
      mediaStreamRef.current?.getTracks().forEach(t => t.stop());
      mediaStreamRef.current = null;

      const mimeType = recorder.mimeType || 'audio/webm';
      const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
      const blob = new Blob(recordedChunksRef.current, { type: mimeType });
      recordedChunksRef.current = [];
      setIsRecording(false);
      setIsPaused(false);

      if (blob.size <= 0) {
        setRecError('التسجيل قصير جداً أو لم يتم تسجيل أي صوت، حاول مرة أخرى');
        return;
      }
      const defaultTitle = `تسجيل ${new Date().toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' })}`;
      let wavBlob = blob;
      try {
        wavBlob = await convertToWav(blob);
      } catch {
        wavBlob = blob;
      }
      await processAudioSource(wavBlob, 'recording...', 'mic', capturedDuration);
      setRecTitle('');
      setRecDoctor('');
    } catch (e: any) {
      setRecError('تعذر معالجة التسجيل: ' + (e?.message || 'خطأ غير معروف'));
    }
  };

  try {
    if (recorder.state === 'recording' || recorder.state === 'paused') {
      recorder.stop();
    } else {
      // اذا كان واقف أصلاً، شغّل onstop يدوياً
      recorder.onstop?.call(recorder, new Event('stop') as any);
    }
  } catch (e: any) {
    setRecError('تعذر إيقاف التسجيل: ' + (e?.message || 'حاول مرة أخرى'));
  }
};

  const handleUploadAudioFile = async (file: File) => {
    setRecError(null);
    if (!file || file.size <= 0) {
      setRecError('الملف المختار فارغ (0 بايت). تأكد من تحميل الملف كاملاً على جهازك ثم حاول مجدداً.');
      return;
    }
    const defaultTitle =
      recTitle.trim() ||
      file.name.replace(/\.[^.]+$/, '') ||
      `محاضرة مرفوعة`;
    await processAudioSource(file, file.name, defaultTitle, 'upload');
    setRecTitle('');
    setRecDoctor('');
  };

  const processAudioSource = async (
    fileOrBlob: File | Blob,
    fileName: string,
    title: string,
    sourceType: 'mic' | 'upload',
    clientDurationSec?: number
  ) => {
    setProcessingState({
      active: true,
      uploadPercent: 0,
      phase: 'uploading',
      currentChunk: 0,
      totalChunks: 1,
      message: 'جاري رفع التسجيل...',
    });
    setAiError(null);

    try {
      const result = await uploadAndTranscribeLecture({
        fileOrBlob,
        fileName,
        title,
        doctorName: recDoctor.trim() || undefined,
        clientDurationSec,
        specialtyId: specialty?.id || 'medicine',
        levelId: level?.id || 'year2',
        languageMode,
        onUploadPercent: (pct) => {
          setProcessingState((prev) =>
            prev
              ? {
                  ...prev,
                  uploadPercent: pct,
                  message:
                    pct < 100
                      ? `جاري رفع المحاضرة (${pct}%)...`
                      : 'تم الرفع، جاري تقسيم المحاضرة ومعالجتها...',
                }
              : prev
          );
        },
        onTranscribeProgress: (info) => {
          setProcessingState({
            active: true,
            uploadPercent: 100,
            phase: info.phase,
            currentChunk: info.currentChunk,
            totalChunks: info.totalChunks,
            message: info.message,
          });
        },
      });

      let hasLocalBlob = false;
      if (fileOrBlob.size <= 35 * 1024 * 1024) {
        try {
          await saveLectureAudioBlob(result.lectureId, fileOrBlob);
          hasLocalBlob = true;
        } catch {
          // Non-fatal on browsers with strict IndexedDB quota (audio still streams from server)
          hasLocalBlob = false;
        }
      }

      const newLecture: LectureItem = {
        id: result.lectureId,
        title,
        doctorName: recDoctor.trim() || undefined,
        createdAt: Date.now(),
        durationSec: result.durationSec,
        sourceType,
        audioUrl: result.audioUrl,
        hasLocalAudioBlob: hasLocalBlob,
        languageDetected: languageMode,
        segments: result.segments,
        summary: result.summary || undefined,
        qaMessages: [],
      };

      onAddLecture(newLecture);
      setSelectedId(newLecture.id);
      setDetailTab('transcript');
      setProcessingState({
        active: false,
        uploadPercent: 100,
        phase: 'done',
        currentChunk: 1,
        totalChunks: 1,
        message: 'خلصت',
      });
      setTimeout(() => setProcessingState(null), 2200);
    } catch (err) {
      setProcessingState(null);
      setRecError(
        err instanceof Error ? err.message : 'تعذر معالجة المحاضرة. يرجى المحاولة مرة أخرى.'
      );
    }
  };

  const jumpToSeconds = (sec: number) => {
    const audio = audioElRef.current;
    if (!audio || !audioSrc) return;
    audio.currentTime = Math.max(0, sec);
    audio.play().catch(() => {});
    setIsPlaying(true);
  };

  const togglePlayPause = () => {
    const audio = audioElRef.current;
    if (!audio || !audioSrc) return;
    if (audio.paused) {
      audio.play().catch(() => {});
      setIsPlaying(true);
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  };

  const handleRunAiTool = async (
    action:
      | 'summary'
      | 'explain'
      | 'focus_points'
      | 'quiz'
      | 'flashcards'
      | 'mindmap'
      | 'revision_plan'
  ) => {
    if (!selectedLecture || aiLoading) return;
    setAiLoading(action);
    setAiError(null);
    try {
      const transcriptText = formatSegmentsAsText(selectedLecture.segments, true);
      const res = await runLectureAnalysis({
        action,
        title: selectedLecture.title,
        doctorName: selectedLecture.doctorName,
        durationSec: selectedLecture.durationSec,
        transcriptText,
        specialtyId: specialty?.id || 'medicine',
        levelId: level?.id || 'year2',
        languageMode,
      });

      onUpdateLecture(selectedLecture.id, (prev) => {
        if (action === 'summary' && res.text) return { ...prev, summary: res.text };
        if (action === 'explain' && res.text)
          return { ...prev, professorExplanation: res.text };
        if (action === 'focus_points' && res.focusPoints)
          return {
            ...prev,
            focusPoints: res.focusPoints.map((fp, i) => ({
              ...fp,
              id: `fp_${i}`,
            })),
          };
        if (action === 'quiz' && res.quiz) return { ...prev, quiz: res.quiz };
        if (action === 'flashcards' && res.flashCards)
          return {
            ...prev,
            flashCards: res.flashCards.map((fc, i) => ({
              ...fc,
              id: `fc_${i}`,
            })),
          };
        if (action === 'mindmap' && res.text) return { ...prev, mindMap: res.text };
        if (action === 'revision_plan' && res.text)
          return { ...prev, revisionPlan: res.text };
        return prev;
      });

      if (action === 'quiz') {
        setMcqAnswers({});
        setRevealedWritten({});
      }
      if (action === 'flashcards') {
        setCardIndex(0);
        setCardFlipped(false);
      }
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'تعذر تنفيذ التحليل حالياً.'
      );
    } finally {
      setAiLoading(null);
    }
  };

  const handleReexplainPoint = async (seg: TranscriptSegment) => {
    if (!selectedLecture) return;
    setReexplainModal({
      pointText: seg.text,
      timeLabel: seg.timeLabel,
      loading: true,
      content: '',
    });
    try {
      const transcriptText = formatSegmentsAsText(selectedLecture.segments, true);
      const res = await runLectureAnalysis({
        action: 'reexplain_point',
        title: selectedLecture.title,
        transcriptText,
        selectedPoint: seg.text,
        timeLabel: seg.timeLabel,
        specialtyId: specialty?.id || 'medicine',
        levelId: level?.id || 'year2',
        languageMode,
      });
      setReexplainModal((prev) =>
        prev ? { ...prev, loading: false, content: res.text || '' } : null
      );
    } catch {
      setReexplainModal((prev) =>
        prev
          ? {
              ...prev,
              loading: false,
              content: 'تعذر إعادة شرح هذه النقطة حالياً، يرجى المحاولة مرة أخرى.',
            }
          : null
      );
    }
  };

  const handleAskLecture = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selectedLecture || qaStreaming || !qaInput.trim()) return;

    const q = qaInput.trim();
    setQaInput('');
    setQaStreaming(true);

    const now = Date.now();
    const userMsg = { id: `qa_u_${now}`, role: 'user' as const, content: q, createdAt: now };
    const assistantId = `qa_a_${now + 1}`;
    const placeholder = {
      id: assistantId,
      role: 'assistant' as const,
      content: '',
      createdAt: now + 1,
    };

    const history = selectedLecture.qaMessages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    onUpdateLecture(selectedLecture.id, (prev) => ({
      ...prev,
      qaMessages: [...prev.qaMessages, userMsg, placeholder],
    }));

    try {
      const transcriptText = formatSegmentsAsText(selectedLecture.segments, true);
      await askAboutLectureStream({
        question: q,
        history,
        title: selectedLecture.title,
        transcriptText,
        specialtyId: specialty?.id || 'medicine',
        levelId: level?.id || 'year2',
        languageMode,
        onDelta: (fullText) => {
          onUpdateLecture(selectedLecture.id, (prev) => ({
            ...prev,
            qaMessages: prev.qaMessages.map((m) =>
              m.id === assistantId ? { ...m, content: fullText } : m
            ),
          }));
        },
      });
    } catch {
      onUpdateLecture(selectedLecture.id, (prev) => ({
        ...prev,
        qaMessages: prev.qaMessages.map((m) =>
          m.id === assistantId && !m.content
            ? { ...m, content: 'تعذر الإجابة عن السؤال حالياً، يرجى المحاولة مرة أخرى.' }
            : m
        ),
      }));
    } finally {
      setQaStreaming(false);
    }
  };

  const handleExportLecture = async (kind: 'pdf' | 'word' | 'summary_pdf') => {
    if (!selectedLecture || exportingKind) return;
    setExportingKind(kind);
    try {
      const { exportToPdf, exportToWordDocx } = await import('../utils/docExporter');
      const dateStr = new Date(selectedLecture.createdAt).toLocaleDateString('ar-EG');
      const durationStr = formatTimeLabel(selectedLecture.durationSec);
      const subtitleParts = [
        selectedLecture.doctorName ? `د. ${selectedLecture.doctorName}` : null,
        dateStr,
        `المدة: ${durationStr}`,
        specialty?.nameAr || null,
      ].filter(Boolean);

      if (kind === 'summary_pdf') {
        const focusSection = selectedLecture.focusPoints?.length
          ? `\n\n## نقاط ركز عليها الدكتور\n${selectedLecture.focusPoints
              .slice(0, 5)
              .map((fp) => `- ${fp.topic} (${fp.alertMessage}) [${fp.timestamps.slice(0, 2).join('، ')}]`)
              .join('\n')}`
          : '';
        const baseSummary =
          selectedLecture.summary ||
          formatSegmentsAsText(selectedLecture.segments.slice(0, 14), false);
        const summaryBody = `${baseSummary.slice(0, 2600)}${focusSection}`;
        await exportToPdf({
          title: `ملخص الساعة الأخيرة: ${selectedLecture.title}`,
          subtitle: subtitleParts.join(' · '),
          content: summaryBody,
          isArabic,
          fileName: `${selectedLecture.title}-ملخص`,
          singlePage: true,
        });
        return;
      }

      const fullSections: string[] = [];
      if (selectedLecture.summary) {
        fullSections.push(`## ملخص المحاضرة\n${selectedLecture.summary}`);
      }
      if (selectedLecture.focusPoints && selectedLecture.focusPoints.length > 0) {
        fullSections.push(
          `## النقاط التي ركز عليها الدكتور\n${selectedLecture.focusPoints
            .map((fp) => `- ${fp.topic}: ${fp.alertMessage} (${fp.timestamps.join('، ')})`)
            .join('\n')}`
        );
      }
      if (selectedLecture.professorExplanation) {
        fullSections.push(`## الشرح الطبي التفصيلي\n${selectedLecture.professorExplanation}`);
      }
      fullSections.push(
        `## النص الكامل للمحاضرة بالتوقيت\n${formatSegmentsAsText(selectedLecture.segments, true)}`
      );

      const payload = {
        title: selectedLecture.title,
        subtitle: subtitleParts.join(' · '),
        content: fullSections.join('\n\n'),
        isArabic,
        fileName: selectedLecture.title,
        coverMeta: {
          doctorName: selectedLecture.doctorName,
          dateLabel: dateStr,
          durationLabel: durationStr,
          specialtyLabel: specialty?.nameAr,
        },
      };

      if (kind === 'pdf') {
        await exportToPdf(payload);
      } else {
        await exportToWordDocx(payload);
      }
    } finally {
      setExportingKind(null);
    }
  };

  const handleRunCompare = async () => {
    const lecA = lectures.find((l) => l.id === compareIdA);
    const lecB = lectures.find((l) => l.id === compareIdB);
    if (!lecA || !lecB || lecA.id === lecB.id || compareLoading) return;
    setCompareLoading(true);
    setCompareResult('');
    try {
      const res = await runLectureAnalysis({
        action: 'compare',
        title: lecA.title,
        transcriptText: formatSegmentsAsText(lecA.segments, true),
        secondTitle: lecB.title,
        secondTranscriptText: formatSegmentsAsText(lecB.segments, true),
        specialtyId: specialty?.id || 'medicine',
        levelId: level?.id || 'year2',
        languageMode,
      });
      setCompareResult(res.text || '');
    } catch {
      setCompareResult('تعذر مقارنة المحاضرتين حالياً، يرجى المحاولة مرة أخرى.');
    } finally {
      setCompareLoading(false);
    }
  };

  const filteredSegments = useMemo(() => {
    if (!selectedLecture) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return selectedLecture.segments;
    return selectedLecture.segments.filter(
      (s) => s.text.toLowerCase().includes(q) || s.timeLabel.includes(q)
    );
  }, [selectedLecture, searchQuery]);

  return (
    <div
      dir="rtl"
      className="flex-1 min-w-0 min-h-0 flex flex-col bg-slate-50 dark:bg-slate-950 overflow-hidden"
    >
      {/* Audio Element for instant Range Seeking */}
      <audio
        ref={audioElRef}
        src={audioSrc || undefined}
        onTimeUpdate={(e) => setCurrentTimeSec(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setAudioDuration(Math.round(d));
        }}
        onEnded={() => setIsPlaying(false)}
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
        className="hidden"
      />

      {/* Hidden File Input for Upload Audio / Video (up to 3 hours) */}
      <input
        ref={fileUploadRef}
        type="file"
        accept=".mp3,.wav,.m4a,.mp4,.aac,.opus,.ogg,.3gp,.amr,.webm,.mov,.mkv,audio/*,video/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleUploadAudioFile(file);
          e.target.value = '';
        }}
      />

      {/* Contextual Lecture Header (shown when viewing a lecture or comparing 2+ lectures) */}
      {(selectedLecture || lectures.length >= 2) && (
        <header className="h-11 shrink-0 px-3 sm:px-5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {selectedLecture && (
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                <span>كل المحاضرات</span>
              </button>
            )}

            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                {selectedLecture ? selectedLecture.title : 'محاضراتي المسجلة'}
              </h2>
            </div>
          </div>

          {lectures.length >= 2 && (
            <button
              type="button"
              onClick={() => {
                setCompareIdA(selectedLecture?.id || lectures[0]?.id || '');
                setCompareIdB(
                  lectures.find((l) => l.id !== (selectedLecture?.id || lectures[0]?.id))
                    ?.id || ''
                );
                setCompareResult('');
                setCompareOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <GitCompare className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              <span>قارن محاضرتين</span>
            </button>
          )}
        </header>
      )}

      {/* Main Content */}
      {!selectedLecture ? (
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <div className="max-w-4xl mx-auto space-y-6">
            {/* Recorder + Upload Studio Card */}
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                    سجّل أو ارفع محاضرتك (حتى 3 ساعات)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    تفريغ تلقائي مع تحديد المتحدثين والتوقيت، ملخص، نقاط الامتحان، أسئلة، فلاش كارد، وخريطة ذهنية
                  </p>
                </div>
              </div>

              {/* Optional Title + Doctor Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={recTitle}
                  onChange={(e) => setRecTitle(e.target.value)}
                  disabled={isRecording || Boolean(processingState?.active)}
                  placeholder="عنوان المحاضرة (اختياري، مثلاً: أمراض القلب 1)"
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
                />
                <input
                  type="text"
                  value={recDoctor}
                  onChange={(e) => setRecDoctor(e.target.value)}
                  disabled={isRecording || Boolean(processingState?.active)}
                  placeholder="اسم الدكتور (اختياري لصفحة الغلاف)"
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
                />
              </div>

              {/* Big Record Button + Upload Button */}
              {!isRecording ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={Boolean(processingState?.active)}
                    onClick={startLiveRecording}
                    className="group rounded-2xl border-2 border-rose-500/80 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white p-5 flex items-center justify-center gap-3.5 shadow-sm transition-all"
                  >
                    <span className="w-12 h-12 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                      <Mic className="w-6 h-6" />
                    </span>
                    <div className="text-start">
                      <div className="text-base font-bold">سجل مباشرة</div>
                      <div className="text-[11px] text-rose-100">
                        تسجيل حي من الميكروفون مع موجات صوتية ومؤقت
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(processingState?.active)}
                    onClick={() => fileUploadRef.current?.click()}
                    className="rounded-2xl border-2 border-dashed border-teal-500/70 bg-teal-50/60 dark:bg-teal-950/30 hover:bg-teal-50 dark:hover:bg-teal-950/50 disabled:opacity-50 p-5 flex items-center justify-center gap-3.5 transition-all"
                  >
                    <span className="w-12 h-12 rounded-full bg-teal-700 text-white flex items-center justify-center shrink-0">
                      <Upload className="w-5 h-5" />
                    </span>
                    <div className="text-start">
                      <div className="text-base font-bold text-teal-900 dark:text-teal-200">
                        ارفع تسجيل من عندي
                      </div>
                      <div className="text-[11px] text-teal-800/80 dark:text-teal-300/80">
                        MP3, WAV, M4A, MP4 أو فيديو — حتى 3 ساعات
                      </div>
                    </div>
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl border-2 border-rose-500 bg-rose-50/70 dark:bg-rose-950/30 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="w-4 h-4 rounded-full bg-rose-600 animate-pulse" />
                      <span className="text-sm font-bold text-rose-800 dark:text-rose-200">
                        {isPausedRec ? 'التسجيل متوقف مؤقتاً' : 'جاري تسجيل المحاضرة الآن...'}
                      </span>
                    </div>
                    <div className="text-2xl font-mono-tabular font-bold text-rose-700 dark:text-rose-300">
                      {formatTimeLabel(recSeconds)}
                    </div>
                  </div>

                  <canvas
                    ref={waveformCanvasRef}
                    width={600}
                    height={64}
                    className="w-full h-16 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-rose-200 dark:border-rose-900/60"
                  />

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={pauseOrResumeRecording}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700"
                    >
                      {isPausedRec ? (
                        <>
                          <Play className="w-4 h-4 text-teal-600" />
                          <span>استئناف التسجيل</span>
                        </>
                      ) : (
                        <>
                          <Pause className="w-4 h-4 text-amber-600" />
                          <span>إيقاف مؤقت</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={stopAndProcessRecording}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs"
                    >
                      <Square className="w-4 h-4 fill-current" />
                      <span>إيقاف وتفريغ المحاضرة بالذكاء الاصطناعي</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Upload & Chunked Transcription Progress */}
              {processingState && (
                <div className="rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/30 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold text-teal-900 dark:text-teal-200">
                    <div className="flex items-center gap-2">
                      {processingState.active ? (
                        <Loader2 className="w-4 h-4 animate-spin text-teal-700 dark:text-teal-400" />
                      ) : (
                        <Check className="w-4 h-4 text-emerald-600" />
                      )}
                      <span>{processingState.message}</span>
                    </div>
                    <span className="font-mono-tabular">
                      {processingState.phase === 'uploading'
                        ? `${processingState.uploadPercent}%`
                        : processingState.totalChunks > 1
                          ? `${processingState.currentChunk}/${processingState.totalChunks}`
                          : ''}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-teal-200/70 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-teal-700 dark:bg-teal-500 transition-all duration-300"
                      style={{
                        width: `${
                          processingState.phase === 'uploading'
                            ? processingState.uploadPercent
                            : processingState.phase === 'done'
                              ? 100
                              : Math.min(
                                  95,
                                  Math.round(
                                    ((processingState.currentChunk || 1) /
                                      Math.max(1, processingState.totalChunks)) *
                                      90
                                  )
                                )
                        }%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {recError && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                  {recError}
                </div>
              )}
            </section>

            {/* Saved Lectures List */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  محاضراتك المسجلة ({lectures.length})
                </h3>
              </div>

              {lectures.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/60 dark:bg-slate-900/40 p-10 text-center space-y-2">
                  <Mic className="w-8 h-8 text-slate-400 mx-auto" />
                  <div className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                    لا توجد محاضرات مسجلة بعد
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    اضغط "سجل مباشرة" أثناء المحاضرة أو ارفع ملف MP3 / فيديو وستجد هنا التفريغ والملخص والأسئلة
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {lectures.map((lec) => (
                    <div
                      key={lec.id}
                      onClick={() => setSelectedId(lec.id)}
                      className="cursor-pointer rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-teal-500 dark:hover:border-teal-500 transition-colors flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {lec.title}
                          </h4>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="w-3 h-3" />
                              {new Date(lec.createdAt).toLocaleDateString('ar-EG')}
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono-tabular">
                              <Clock className="w-3 h-3" />
                              {formatTimeLabel(lec.durationSec)}
                            </span>
                            {lec.doctorName && (
                              <span className="inline-flex items-center gap-1">
                                <User className="w-3 h-3" />
                                د. {lec.doctorName}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedId(lec.id);
                              setTimeout(() => togglePlayPause(), 350);
                            }}
                            className="p-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white transition-colors"
                            title="تشغيل المحاضرة"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                          </button>
                          <button
                            type="button"
                            onClick={async (e) => {
                              e.stopPropagation();
                              await deleteLectureAudioBlob(lec.id);
                              onDeleteLecture(lec.id);
                            }}
                            className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                            title="حذف المحاضرة"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {lec.segments.length} مقطع نصي
                        </span>
                        {lec.summary && (
                          <span className="px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300">
                            ملخص جاهز
                          </span>
                        )}
                        {lec.focusPoints && lec.focusPoints.length > 0 && (
                          <span className="px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300">
                            {lec.focusPoints.length} نقاط امتحان
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      ) : (
        /* Full Lecture Workspace */
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Sticky Audio Player + Export Strip */}
          <div className="shrink-0 px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 space-y-2.5">
            <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
              {/* Player */}
              <div className="flex-1 min-w-[260px] flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={!audioSrc}
                  onClick={togglePlayPause}
                  className="w-9 h-9 rounded-full bg-teal-700 hover:bg-teal-800 disabled:opacity-40 text-white flex items-center justify-center shrink-0"
                  title={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
                >
                  {isPlaying ? (
                    <Pause className="w-4 h-4" />
                  ) : (
                    <Play className="w-4 h-4 fill-current" />
                  )}
                </button>

                <span className="text-[11px] font-mono-tabular text-slate-600 dark:text-slate-300 w-12 text-center shrink-0">
                  {formatTimeLabel(currentTimeSec)}
                </span>

                <input
                  type="range"
                  min={0}
                  max={Math.max(1, audioDuration || selectedLecture.durationSec)}
                  value={Math.min(
                    currentTimeSec,
                    Math.max(1, audioDuration || selectedLecture.durationSec)
                  )}
                  onChange={(e) => jumpToSeconds(Number(e.target.value))}
                  className="flex-1 accent-teal-700 h-1.5 cursor-pointer"
                />

                <span className="text-[11px] font-mono-tabular text-slate-500 w-12 text-center shrink-0">
                  {formatTimeLabel(audioDuration || selectedLecture.durationSec)}
                </span>

                <button
                  type="button"
                  onClick={() =>
                    setPlaybackSpeed((s) =>
                      s === 1 ? 1.25 : s === 1.25 ? 1.5 : s === 1.5 ? 2 : 1
                    )
                  }
                  className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-mono-tabular font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                >
                  {playbackSpeed}x
                </button>
              </div>

              {/* Export Buttons */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  disabled={exportingKind !== null}
                  onClick={() => handleExportLecture('pdf')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-[11px] font-semibold"
                >
                  {exportingKind === 'pdf' ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <FileDown className="w-3 h-3" />
                  )}
                  <span>حمّل PDF</span>
                </button>
                <button
                  type="button"
                  disabled={exportingKind !== null}
                  onClick={() => handleExportLecture('word')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white text-[11px] font-semibold"
                >
                  {exportingKind === 'word' ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <FileDown className="w-3 h-3" />
                  )}
                  <span>حمّل Word</span>
                </button>
                <button
                  type="button"
                  disabled={exportingKind !== null}
                  onClick={() => handleExportLecture('summary_pdf')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-teal-600 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40 disabled:opacity-50 text-[11px] font-semibold"
                >
                  {exportingKind === 'summary_pdf' ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <FileDown className="w-3 h-3" />
                  )}
                  <span>حمّل ملخص فقط</span>
                </button>
              </div>
            </div>

            {/* Sub-Tabs */}
            <div className="max-w-5xl mx-auto flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {[
                { id: 'transcript' as const, label: 'النص والتوقيت' },
                { id: 'study' as const, label: 'الملخص والشرح والتركيز' },
                { id: 'practice' as const, label: 'الأسئلة والفلاش كارد والخريطة' },
                { id: 'qa' as const, label: 'اسأل عن المحاضرة' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDetailTab(t.id)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                    detailTab === t.id
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Detail Tab Body */}
          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            <div className="max-w-5xl mx-auto space-y-5">
              {aiError && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                  {aiError}
                </div>
              )}

              {/* TAB 1: TRANSCRIPT + SEARCH + TIMESTAMPS + EDIT + RE-EXPLAIN */}
              {detailTab === 'transcript' && (
                <div className="space-y-4">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="ابحث داخل المحاضرة (اكتب أي كلمة أو رقم دقيقة)..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 py-2.5 ps-4 pe-10 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
                    />
                  </div>

                  <div className="space-y-2.5">
                    {filteredSegments.map((seg) => {
                      const isActiveSeg =
                        Math.abs(currentTimeSec - seg.timeSec) < 8 && isPlaying;
                      const isEditing = editingSegId === seg.id;
                      return (
                        <div
                          key={seg.id}
                          className={`rounded-xl border p-3.5 transition-colors ${
                            isActiveSeg
                              ? 'border-teal-500 bg-teal-50/50 dark:bg-teal-950/30'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => jumpToSeconds(seg.timeSec)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 font-mono-tabular text-[11px] font-semibold hover:bg-teal-100 dark:hover:bg-teal-900/60"
                                title="اضغط لسماع هذا الجزء"
                              >
                                <Volume2 className="w-3 h-3" />
                                <span>{seg.timeLabel}</span>
                              </button>

                              <span
                                className={`text-[11px] font-bold ${
                                  seg.speaker === 'student'
                                    ? 'text-sky-700 dark:text-sky-400'
                                    : 'text-teal-800 dark:text-teal-300'
                                }`}
                              >
                                {seg.speaker === 'student' ? 'طالب سأل:' : 'الدكتور قال:'}
                              </span>
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleReexplainPoint(seg)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-[11px] font-medium hover:bg-amber-100 dark:hover:bg-amber-950/60"
                              >
                                <RefreshCw className="w-3 h-3" />
                                <span>ما فهمت هاي النقطة</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingSegId(seg.id);
                                  setEditingSegText(seg.text);
                                }}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                                title="تعديل النص"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {isEditing ? (
                            <div className="space-y-2 mt-2">
                              <textarea
                                value={editingSegText}
                                onChange={(e) => setEditingSegText(e.target.value)}
                                rows={2}
                                className="w-full rounded-lg border border-teal-500 bg-slate-50 dark:bg-slate-800 p-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                              />
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onUpdateLecture(selectedLecture.id, (prev) => ({
                                      ...prev,
                                      segments: prev.segments.map((s) =>
                                        s.id === seg.id ? { ...s, text: editingSegText } : s
                                      ),
                                    }));
                                    setEditingSegId(null);
                                  }}
                                  className="px-3 py-1 rounded-lg bg-teal-700 text-white text-xs font-semibold"
                                >
                                  حفظ التعديل
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingSegId(null)}
                                  className="px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs"
                                >
                                  إلغاء
                                </button>
                              </div>
                            </div>
                          ) : (
                            <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                              {seg.text}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB 2: SUMMARY + PROFESSOR EXPLANATION + FOCUS POINTS (RED HIGHLIGHTS) */}
              {detailTab === 'study' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={aiLoading !== null}
                      onClick={() => handleRunAiTool('summary')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold"
                    >
                      {aiLoading === 'summary' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>ملخص المحاضرة</span>
                    </button>

                    <button
                      type="button"
                      disabled={aiLoading !== null}
                      onClick={() => handleRunAiTool('explain')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white text-xs font-semibold"
                    >
                      {aiLoading === 'explain' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <BookOpen className="w-3.5 h-3.5" />
                      )}
                      <span>اشرحلي المحاضرة</span>
                    </button>

                    <button
                      type="button"
                      disabled={aiLoading !== null}
                      onClick={() => handleRunAiTool('focus_points')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold"
                    >
                      {aiLoading === 'focus_points' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      )}
                      <span>النقاط اللي الدكتور ركز عليها</span>
                    </button>
                  </div>

                  {/* Red-Highlighted Doctor Emphasis Alerts */}
                  {selectedLecture.focusPoints && selectedLecture.focusPoints.length > 0 && (
                    <section className="rounded-2xl border-2 border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/20 p-4 sm:p-5 space-y-3">
                      <div className="flex items-center gap-2 text-rose-800 dark:text-rose-300 font-bold text-sm">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>تنبيهات الامتحان — نقاط ركز عليها الدكتور</span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {selectedLecture.focusPoints.map((fp) => (
                          <div
                            key={fp.id}
                            className="rounded-xl border border-rose-200 dark:border-rose-800/80 bg-white dark:bg-slate-900 p-3.5 space-y-2"
                          >
                            <div className="text-xs font-bold text-rose-700 dark:text-rose-400">
                              {fp.alertMessage}
                            </div>
                            <div className="text-sm font-semibold text-slate-900 dark:text-white">
                              {fp.topic}
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                              {fp.reason}
                            </p>
                            {fp.timestamps?.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {fp.timestamps.map((ts, idx) => (
                                  <button
                                    key={idx}
                                    type="button"
                                    onClick={() => jumpToSeconds(parseTimeLabelToSeconds(ts))}
                                    className="px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 font-mono-tabular text-[11px] font-semibold hover:bg-rose-200"
                                  >
                                    {ts}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {selectedLecture.summary && (
                    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                      <h3 className="text-sm font-bold text-teal-700 dark:text-teal-400 mb-3">
                        ملخص المحاضرة المنظم
                      </h3>
                      <MessageRenderer
                        content={selectedLecture.summary}
                        isArabicLayout={isArabic}
                      />
                    </section>
                  )}

                  {selectedLecture.professorExplanation && (
                    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                      <h3 className="text-sm font-bold text-sky-700 dark:text-sky-400 mb-3">
                        شرح البروفيسور التفصيلي (مع قصة مريض والمصادر)
                      </h3>
                      <MessageRenderer
                        content={selectedLecture.professorExplanation}
                        isArabicLayout={isArabic}
                      />
                    </section>
                  )}
                </div>
              )}

              {/* TAB 3: QUIZ (10 MCQ + 5 WRITTEN) + FLASH CARDS + MIND MAP + REVISION PLAN */}
              {detailTab === 'practice' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={aiLoading !== null}
                      onClick={() => handleRunAiTool('quiz')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold"
                    >
                      {aiLoading === 'quiz' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <HelpCircle className="w-3.5 h-3.5" />
                      )}
                      <span>أسئلة من المحاضرة (10 MCQ + 5 مقالي)</span>
                    </button>

                    <button
                      type="button"
                      disabled={aiLoading !== null}
                      onClick={() => handleRunAiTool('flashcards')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold"
                    >
                      {aiLoading === 'flashcards' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Layers className="w-3.5 h-3.5" />
                      )}
                      <span>Flash Cards</span>
                    </button>

                    <button
                      type="button"
                      disabled={aiLoading !== null}
                      onClick={() => handleRunAiTool('mindmap')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white text-xs font-semibold"
                    >
                      {aiLoading === 'mindmap' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <GitBranch className="w-3.5 h-3.5" />
                      )}
                      <span>Mind Map</span>
                    </button>

                    <button
                      type="button"
                      disabled={aiLoading !== null}
                      onClick={() => handleRunAiTool('revision_plan')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-semibold"
                    >
                      {aiLoading === 'revision_plan' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CalendarCheck className="w-3.5 h-3.5 text-teal-600" />
                      )}
                      <span>خطة مراجعة متباعدة</span>
                    </button>
                  </div>

                  {/* Interactive Flash Cards */}
                  {selectedLecture.flashCards && selectedLecture.flashCards.length > 0 && (
                    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          بطاقات الاستذكار (Flash Cards)
                        </h3>
                        <span className="text-xs font-mono-tabular text-slate-500">
                          {cardIndex + 1} / {selectedLecture.flashCards.length}
                        </span>
                      </div>

                      {(() => {
                        const card = selectedLecture.flashCards[cardIndex];
                        if (!card) return null;
                        return (
                          <div
                            onClick={() => setCardFlipped((f) => !f)}
                            className="cursor-pointer min-h-[150px] rounded-2xl border-2 border-teal-500/40 bg-teal-50/50 dark:bg-teal-950/30 p-6 flex flex-col items-center justify-center text-center gap-2 transition-colors hover:border-teal-500"
                          >
                            <span className="text-[11px] font-semibold text-teal-700 dark:text-teal-400">
                              {cardFlipped ? 'الإجابة' : card.category || 'السؤال / المفهوم'}
                            </span>
                            <div className="text-base font-bold text-slate-900 dark:text-white leading-relaxed">
                              {cardFlipped ? card.back : card.front}
                            </div>
                            <span className="text-[11px] text-slate-400 mt-1">
                              اضغط لقلب البطاقة
                            </span>
                          </div>
                        );
                      })()}

                      <div className="flex items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setCardFlipped(false);
                            setCardIndex((i) =>
                              i > 0 ? i - 1 : selectedLecture.flashCards!.length - 1
                            );
                          }}
                          className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCardFlipped(false);
                            setCardIndex((i) =>
                              i + 1 < selectedLecture.flashCards!.length ? i + 1 : 0
                            );
                          }}
                          className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                      </div>
                    </section>
                  )}

                  {/* Mind Map */}
                  {selectedLecture.mindMap && (
                    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-2">
                        الخريطة الذهنية للمحاضرة (Mind Map)
                      </h3>
                      <MessageRenderer
                        content={selectedLecture.mindMap}
                        isArabicLayout={isArabic}
                      />
                    </section>
                  )}

                  {/* Revision Plan */}
                  {selectedLecture.revisionPlan && (
                    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                      <h3 className="text-sm font-bold text-teal-700 dark:text-teal-400 mb-2">
                        خطة المراجعة المتباعدة
                      </h3>
                      <MessageRenderer
                        content={selectedLecture.revisionPlan}
                        isArabicLayout={isArabic}
                      />
                    </section>
                  )}

                  {/* 10 MCQs + 5 Written Questions */}
                  {selectedLecture.quiz && (
                    <section className="space-y-4">
                      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          أسئلة الاختيار من متعدد ({selectedLecture.quiz.mcqs.length})
                        </h3>
                        {selectedLecture.quiz.mcqs.map((q, qIdx) => {
                          const chosen = mcqAnswers[qIdx];
                          const answered = chosen !== undefined;
                          return (
                            <div
                              key={qIdx}
                              className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                                  {qIdx + 1}. {q.question}
                                </div>
                                {q.timeLabel && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      jumpToSeconds(parseTimeLabelToSeconds(q.timeLabel!))
                                    }
                                    className="px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 font-mono-tabular text-[11px] shrink-0"
                                  >
                                    {q.timeLabel}
                                  </button>
                                )}
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {q.options.map((opt, oIdx) => {
                                  const isCorrect = oIdx === q.correctIndex;
                                  const isChosen = chosen === oIdx;
                                  let cls =
                                    'border-slate-200 dark:border-slate-700 hover:border-teal-500';
                                  if (answered) {
                                    if (isCorrect)
                                      cls =
                                        'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-semibold';
                                    else if (isChosen)
                                      cls =
                                        'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200';
                                    else cls = 'border-slate-200 dark:border-slate-800 opacity-60';
                                  }
                                  return (
                                    <button
                                      key={oIdx}
                                      type="button"
                                      disabled={answered}
                                      onClick={() =>
                                        setMcqAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))
                                      }
                                      className={`text-start px-3 py-2 rounded-lg border text-xs transition-colors ${cls}`}
                                    >
                                      {opt}
                                    </button>
                                  );
                                })}
                              </div>
                              {answered && (
                                <div className="text-xs text-slate-600 dark:text-slate-300 pt-1 border-t border-slate-100 dark:border-slate-800">
                                  {q.explanation}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          الأسئلة المقالية والسريرية ({selectedLecture.quiz.written.length})
                        </h3>
                        {selectedLecture.quiz.written.map((wq, wIdx) => (
                          <div
                            key={wIdx}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                                {wIdx + 1}. {wq.question}
                              </div>
                              {wq.timeLabel && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    jumpToSeconds(parseTimeLabelToSeconds(wq.timeLabel!))
                                  }
                                  className="px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 font-mono-tabular text-[11px] shrink-0"
                                >
                                  {wq.timeLabel}
                                </button>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedWritten((prev) => ({
                                  ...prev,
                                  [wIdx]: !prev[wIdx],
                                }))
                              }
                              className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline"
                            >
                              {revealedWritten[wIdx]
                                ? 'إخفاء الإجابة النموذجية'
                                : 'عرض الإجابة النموذجية'}
                            </button>
                            {revealedWritten[wIdx] && (
                              <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3 text-xs space-y-1.5 text-slate-700 dark:text-slate-200">
                                <p className="leading-relaxed">{wq.modelAnswer}</p>
                                {wq.keyPoints?.length > 0 && (
                                  <ul className="list-disc ps-5 space-y-0.5 text-teal-800 dark:text-teal-300">
                                    {wq.keyPoints.map((kp, kIdx) => (
                                      <li key={kIdx}>{kp}</li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              )}

              {/* TAB 4: ASK ABOUT THIS LECTURE (Citing Exact Minute) */}
              {detailTab === 'qa' && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4 min-h-[300px]">
                    {selectedLecture.qaMessages.length === 0 ? (
                      <div className="py-12 text-center space-y-2">
                        <MessageSquare className="w-8 h-8 text-teal-600 mx-auto" />
                        <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                          اسأل أي سؤال عن هذه المحاضرة
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          سيجيبك MediMind من كلام الدكتور مع ذكر الدقيقة الدقيقة مثل: "الدكتور حكى هاد بالدقيقة 12:30"
                        </p>
                      </div>
                    ) : (
                      selectedLecture.qaMessages.map((msg) => {
                        const citedTimes =
                          msg.role === 'assistant'
                            ? Array.from(
                                new Set(
                                  msg.content.match(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g) || []
                                )
                              ).slice(0, 6)
                            : [];
                        return (
                          <div
                            key={msg.id}
                            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                          >
                            <div
                              className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${
                                msg.role === 'user'
                                  ? 'bg-teal-700 text-white'
                                  : 'bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {msg.role === 'user' ? (
                                msg.content
                              ) : (
                                <>
                                  <MessageRenderer
                                    content={msg.content || '...'}
                                    isArabicLayout={isArabic}
                                  />
                                  {citedTimes.length > 0 && (
                                    <div className="mt-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-700 flex flex-wrap items-center gap-1.5">
                                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                        سماع الدقيقة:
                                      </span>
                                      {citedTimes.map((tLabel) => (
                                        <button
                                          key={tLabel}
                                          type="button"
                                          onClick={() =>
                                            jumpToSeconds(parseTimeLabelToSeconds(tLabel))
                                          }
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 font-mono-tabular text-[11px] font-semibold hover:bg-teal-100 dark:hover:bg-teal-900/60"
                                        >
                                          <Volume2 className="w-3 h-3" />
                                          <span>{tLabel}</span>
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <form
                    onSubmit={handleAskLecture}
                    className="flex items-center gap-2 rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2"
                  >
                    <input
                      type="text"
                      value={qaInput}
                      onChange={(e) => setQaInput(e.target.value)}
                      placeholder="اسأل عن أي نقطة في هذه المحاضرة..."
                      className="flex-1 bg-transparent px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={qaStreaming || !qaInput.trim()}
                      className="p-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-40 text-white"
                    >
                      {qaStreaming ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Re-explain Point Modal */}
      {reexplainModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
          onClick={() => setReexplainModal(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[88dvh] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                شرح النقطة بأسلوب جديد ({reexplainModal.timeLabel})
              </div>
              <button
                type="button"
                onClick={() => setReexplainModal(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto custom-scrollbar space-y-4">
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 p-3 text-xs text-amber-900 dark:text-amber-200">
                "{reexplainModal.pointText}"
              </div>
              {reexplainModal.loading ? (
                <div className="flex items-center gap-2 py-8 justify-center text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
                  <span>جاري تحضير قصة وحالة مريض ورسمة توضيحية لهذه النقطة...</span>
                </div>
              ) : (
                <MessageRenderer
                  content={reexplainModal.content}
                  isArabicLayout={isArabic}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Compare Two Lectures Modal */}
      {compareOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
          onClick={() => setCompareOpen(false)}
        >
          <div
            className="w-full max-w-3xl max-h-[90dvh] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <GitCompare className="w-4 h-4 text-teal-600" />
                <span>مقارنة محاضرتين</span>
              </div>
              <button
                type="button"
                onClick={() => setCompareOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto custom-scrollbar space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={compareIdA}
                  onChange={(e) => setCompareIdA(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  {lectures.map((l) => (
                    <option key={l.id} value={l.id}>
                      المحاضرة 1: {l.title}
                    </option>
                  ))}
                </select>
                <select
                  value={compareIdB}
                  onChange={(e) => setCompareIdB(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  {lectures.map((l) => (
                    <option key={l.id} value={l.id}>
                      المحاضرة 2: {l.title}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                disabled={compareLoading || !compareIdA || !compareIdB || compareIdA === compareIdB}
                onClick={handleRunCompare}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {compareLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>قارن الآن وأظهر ما الجديد</span>
              </button>

              {compareResult && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                  <MessageRenderer
                    content={compareResult}
                    isArabicLayout={isArabic}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

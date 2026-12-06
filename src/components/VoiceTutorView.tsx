import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  FileText,
  Headphones,
  Loader2,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Play,
  Send,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { LevelOption, SpecialtyOption } from '../data/medicalDefaults';
import type { FileAttachmentFull } from '../types/chat';
import type {
  VoiceTutorMessage,
  VoiceTutorPdfMeta,
  VoiceTutorPreferences,
  VoiceTutorSpeed,
} from '../types/voiceTutor';
import { deleteChatFile, getChatFile, saveChatFile } from '../utils/fileStore';
import { loadVoicePrefs, saveVoicePrefs } from './VoiceTutorViewHelper';

const VOICE_SPEED_KEY = 'medimind_voice_tutor_speed_v1';
const VOICE_PDF_STORE_KEY = 'voice_tutor_chapter';
const MAX_PDF_BYTES = 20 * 1024 * 1024;

const SPEED_RATE_MAP: Record<VoiceTutorSpeed, number> = {
  slower: 0.85,
  normal: 1.0,
  faster: 1.25,
};

function loadVoiceSpeed(): VoiceTutorSpeed {
  try {
    const s = localStorage.getItem(VOICE_SPEED_KEY);
    if (s === 'slower' || s === 'normal' || s === 'faster') return s;
  } catch {
    // Ignore
  }
  return 'normal';
}

function downsampleAndEncodeInt16Base64(
  inputFloat32: Float32Array,
  inputSampleRate: number,
  targetSampleRate = 16000
): { base64: string; rms: number } {
  let samples: Float32Array;
  if (inputSampleRate === targetSampleRate) {
    samples = inputFloat32;
  } else {
    const ratio = inputSampleRate / targetSampleRate;
    const outLength = Math.max(1, Math.floor(inputFloat32.length / ratio));
    samples = new Float32Array(outLength);
    for (let i = 0; i < outLength; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = inputFloat32[idx] ?? 0;
      const s1 = inputFloat32[Math.min(idx + 1, inputFloat32.length - 1)] ?? s0;
      samples[i] = s0 + (s1 - s0) * frac;
    }
  }

  let sumSq = 0;
  const pcm16 = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    sumSq += clamped * clamped;
    pcm16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }

  const bytes = new Uint8Array(pcm16.buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }

  return {
    base64: btoa(binary),
    rms: Math.sqrt(sumSq / Math.max(1, samples.length)),
  };
}

function decodeBase64PcmToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }
  return float32;
}

interface VoiceTutorViewProps {
  specialty: SpecialtyOption | undefined;
  level: LevelOption | undefined;
  activeChatPdfMeta: {
    name: string;
    size: number;
    totalPages?: number;
    pdfId?: string;
  } | null;
  activeChatId: string;
  initialPrefs?: VoiceTutorPreferences;
  onPrefsSynced?: (prefs: VoiceTutorPreferences) => void;
  onBack: () => void;
}

export function VoiceTutorView({
  specialty,
  level,
  activeChatPdfMeta,
  activeChatId,
  initialPrefs,
  onPrefsSynced,
  onBack,
}: VoiceTutorViewProps) {
  const [prefs, setPrefs] = useState<VoiceTutorPreferences>(
    () => initialPrefs || loadVoicePrefs()
  );
  const [speed, setSpeed] = useState<VoiceTutorSpeed>(() => loadVoiceSpeed());
  const [chapterPdf, setChapterPdf] = useState<VoiceTutorPdfMeta | null>(null);
  const [chapterFileFull, setChapterFileFull] = useState<FileAttachmentFull | null>(
    null
  );
  const [currentPartIndex, setCurrentPartIndex] = useState(0);
  const [totalParts, setTotalParts] = useState(0);
  const [partLabel, setPartLabel] = useState('');

  // Live Call State
  const [callState, setCallState] = useState<
    'idle' | 'connecting' | 'live' | 'fallback'
  >('idle');
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);
  const [isPreparingPdf, setIsPreparingPdf] = useState(false);
  const [isSendingText, setIsSendingText] = useState(false);

  // Transcripts & History
  const [messages, setMessages] = useState<VoiceTutorMessage[]>([]);
  const [liveUserDraft, setLiveUserDraft] = useState('');
  const [liveAiDraft, setLiveAiDraft] = useState('');
  const [textInput, setTextInput] = useState('');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Refs for audio callbacks to avoid stale closures
  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const fallbackAudioRef = useRef<HTMLAudioElement | null>(null);
  const isMicMutedRef = useRef(false);
  const speedRef = useRef<VoiceTutorSpeed>(speed);
  const liveAiDraftRef = useRef('');
  const liveUserDraftRef = useRef('');
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    isMicMutedRef.current = isMicMuted;
  }, [isMicMuted]);

  useEffect(() => {
    speedRef.current = speed;
    try {
      localStorage.setItem(VOICE_SPEED_KEY, speed);
    } catch {
      // Ignore
    }
    const rate = SPEED_RATE_MAP[speed];
    activeSourcesRef.current.forEach((src) => {
      try {
        src.playbackRate.value = rate;
      } catch {
        // Ignore ended source
      }
    });
    if (fallbackAudioRef.current) {
      fallbackAudioRef.current.playbackRate = rate;
    }
  }, [speed]);

  useEffect(() => {
    if (initialPrefs) {
      setPrefs(initialPrefs);
    }
  }, [initialPrefs]);

  useEffect(() => {
    saveVoicePrefs(prefs);
  }, [prefs]);

  useEffect(() => {
    (async () => {
      const saved = await getChatFile(VOICE_PDF_STORE_KEY);
      if (saved) {
        setChapterFileFull(saved);
        setChapterPdf({
          name: saved.name,
          size: saved.size,
          totalPages: saved.totalPages || 1,
          pdfId: saved.pdfId,
        });
      }
    })();
  }, []);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, liveAiDraft, liveUserDraft]);

  const flushPlaybackQueue = useCallback(() => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // Ignore already stopped
      }
    });
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
    if (fallbackAudioRef.current) {
      fallbackAudioRef.current.pause();
      fallbackAudioRef.current.currentTime = 0;
    }
    setIsAiSpeaking(false);
  }, []);

  const endLiveCall = useCallback(() => {
    flushPlaybackQueue();
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'stop' }));
        }
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    setMicLevel(0);
    setLiveAiDraft('');
    setLiveUserDraft('');
    liveAiDraftRef.current = '';
    liveUserDraftRef.current = '';
    setCallState('idle');
  }, [flushPlaybackQueue]);

  useEffect(() => {
    return () => {
      endLiveCall();
    };
  }, [endLiveCall]);

  const schedulePcm24kChunk = useCallback((base64Data: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const float32 = decodeBase64PcmToFloat32(base64Data);
    if (float32.length === 0) return;

    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const rate = SPEED_RATE_MAP[speedRef.current];
    source.playbackRate.value = rate;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.02, nextStartTimeRef.current);
    nextStartTimeRef.current = startAt + buffer.duration / rate;

    activeSourcesRef.current.add(source);
    setIsAiSpeaking(true);

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        setIsAiSpeaking(false);
      }
    };

    source.start(startAt);
  }, []);

  const commitPendingTranscripts = useCallback(() => {
    const uText = liveUserDraftRef.current.trim();
    const aText = liveAiDraftRef.current.trim();
    if (!uText && !aText) return;

    const now = Date.now();
    const additions: VoiceTutorMessage[] = [];
    if (uText) {
      additions.push({
        id: `vt_u_${now}`,
        role: 'user',
        content: uText,
        createdAt: now,
      });
    }
    if (aText) {
      additions.push({
        id: `vt_a_${now + 1}`,
        role: 'assistant',
        content: aText,
        createdAt: now + 1,
      });
    }
    setMessages((prev) => [...prev, ...additions]);
    liveUserDraftRef.current = '';
    liveAiDraftRef.current = '';
    setLiveUserDraft('');
    setLiveAiDraft('');
  }, []);

  const startLiveSession = async () => {
    if (callState === 'connecting' || callState === 'live') return;
    setErrorBanner(null);
    setCallState('connecting');

    if (!navigator.mediaDevices?.getUserMedia) {
      setCallState('idle');
      setErrorBanner('الميكروفون غير مدعوم في هذا المتصفح، يمكنك استخدام الكتابة بالأسفل.');
      return;
    }

    try {
      // 1. Open mic & playback AudioContexts cleanly on user gesture
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      micStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;

      const inputCtx = new AudioCtx({ sampleRate: 16000 });
      const outputCtx = new AudioCtx({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = 0;

      // 2. Connect WebSocket bridge
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/voice-tutor`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'start',
            specialtyId: specialty?.id || 'medicine',
            levelId: level?.id || 'year2',
            preferences: prefs,
            pdfId: chapterFileFull?.pdfId || chapterPdf?.pdfId,
            fileName: chapterFileFull?.name || chapterPdf?.name,
            totalPages: chapterFileFull?.totalPages || chapterPdf?.totalPages,
            extractedText: chapterFileFull?.extractedText?.slice(0, 80000),
            currentPartIndex,
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type: string;
            data?: string;
            text?: string;
            final?: boolean;
            preferences?: VoiceTutorPreferences;
            currentPartIndex?: number;
            totalParts?: number;
            partLabel?: string;
            error?: string;
          };

          if (msg.type === 'ready') {
            setCallState('live');
            if (typeof msg.totalParts === 'number') setTotalParts(msg.totalParts);
            if (msg.partLabel) setPartLabel(msg.partLabel);

            // Start continuous 16kHz PCM streaming once Gemini Live session is ready
            const source = inputCtx.createMediaStreamSource(stream);
            const processor = inputCtx.createScriptProcessor(4096, 1, 1);
            processorRef.current = processor;

            processor.onaudioprocess = (e) => {
              if (
                isMicMutedRef.current ||
                ws.readyState !== WebSocket.OPEN
              ) {
                setMicLevel(0);
                return;
              }
              const channelData = e.inputBuffer.getChannelData(0);
              const { base64, rms } = downsampleAndEncodeInt16Base64(
                channelData,
                inputCtx.sampleRate,
                16000
              );
              setMicLevel(Math.min(1, rms * 5));
              ws.send(JSON.stringify({ type: 'audio', data: base64 }));
            };

            source.connect(processor);
            processor.connect(inputCtx.destination);
          } else if (msg.type === 'audio' && msg.data) {
            schedulePcm24kChunk(msg.data);
          } else if (msg.type === 'user_transcript' && msg.text) {
            liveUserDraftRef.current = msg.final
              ? `${liveUserDraftRef.current} ${msg.text}`.trim()
              : msg.text;
            setLiveUserDraft(liveUserDraftRef.current);
          } else if (msg.type === 'ai_transcript' && msg.text) {
            liveAiDraftRef.current = `${liveAiDraftRef.current}${msg.text}`;
            setLiveAiDraft(liveAiDraftRef.current);
          } else if (msg.type === 'interrupted') {
            flushPlaybackQueue();
            commitPendingTranscripts();
          } else if (msg.type === 'turn_complete') {
            commitPendingTranscripts();
          } else if (msg.type === 'prefs_updated' && msg.preferences) {
            setPrefs(msg.preferences);
            onPrefsSynced?.(msg.preferences);
          } else if (msg.type === 'part_changed') {
            if (typeof msg.currentPartIndex === 'number') {
              setCurrentPartIndex(msg.currentPartIndex);
            }
            if (typeof msg.totalParts === 'number') setTotalParts(msg.totalParts);
            if (msg.partLabel !== undefined) setPartLabel(msg.partLabel);
          } else if (msg.type === 'error' && msg.error) {
            setErrorBanner(msg.error);
          } else if (msg.type === 'closed') {
            endLiveCall();
          }
        } catch {
          // Ignore malformed WS message
        }
      };

      ws.onerror = () => {
        setErrorBanner('تعذر فتح الاتصال الصوتي المباشر، يرجى إعادة المحاولة.');
        endLiveCall();
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          endLiveCall();
        }
      };
    } catch {
      endLiveCall();
      setErrorBanner('يرجى السماح بالوصول للميكروفون لبدء الجلسة الصوتية المباشرة.');
    }
  };

  // Fallback unary text turn (used if user types while not in a live WebSocket call)
  const sendTurnOrLiveText = async (text: string) => {
    const clean = text.trim();
    if (!clean) return;

    if (callState === 'live' && wsRef.current?.readyState === WebSocket.OPEN) {
      if (clean === 'وقف') {
        flushPlaybackQueue();
      }
      setMessages((prev) => [
        ...prev,
        { id: `vt_u_${Date.now()}`, role: 'user', content: clean, createdAt: Date.now() },
      ]);
      wsRef.current.send(JSON.stringify({ type: 'text', text: clean }));
      return;
    }

    if (isSendingText) return;
    setIsSendingText(true);
    setErrorBanner(null);
    flushPlaybackQueue();

    try {
      const res = await fetch('/api/voice-tutor/turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userText: clean,
          pdfId: chapterFileFull?.pdfId || chapterPdf?.pdfId,
          extractedText: chapterFileFull?.extractedText,
          fileUri: chapterFileFull?.fileUri,
          fileName: chapterFileFull?.name || chapterPdf?.name,
          totalPages: chapterFileFull?.totalPages || chapterPdf?.totalPages,
          currentPartIndex,
          specialtyId: specialty?.id || 'medicine',
          levelId: level?.id || 'year2',
          preferences: prefs,
          history: messages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const data = (await res.json()) as {
        replyText?: string;
        nextPartIndex?: number;
        totalParts?: number;
        partLabel?: string;
        updatedPreferences?: VoiceTutorPreferences;
        audioBase64?: string;
        error?: string;
      };
      if (!res.ok || !data.replyText) {
        throw new Error(data.error || 'تعذر معالجة الرسالة.');
      }

      const now = Date.now();
      setMessages((prev) => [
        ...prev,
        { id: `vt_u_${now}`, role: 'user', content: clean, createdAt: now },
        {
          id: `vt_a_${now + 1}`,
          role: 'assistant',
          content: data.replyText!,
          createdAt: now + 1,
          audioBase64: data.audioBase64,
          partLabel: data.partLabel,
        },
      ]);

      if (data.updatedPreferences) {
        setPrefs(data.updatedPreferences);
        onPrefsSynced?.(data.updatedPreferences);
      }
      if (typeof data.nextPartIndex === 'number') setCurrentPartIndex(data.nextPartIndex);
      if (typeof data.totalParts === 'number') setTotalParts(data.totalParts);
      if (data.partLabel !== undefined) setPartLabel(data.partLabel);

      if (data.audioBase64) {
        const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
        audio.playbackRate = SPEED_RATE_MAP[speedRef.current];
        fallbackAudioRef.current = audio;
        audio.onended = () => setIsAiSpeaking(false);
        setIsAiSpeaking(true);
        await audio.play().catch(() => setIsAiSpeaking(false));
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'تعذر الإرسال.');
    } finally {
      setIsSendingText(false);
    }
  };

  const applyNewChapterPdf = async (full: FileAttachmentFull) => {
    await saveChatFile(VOICE_PDF_STORE_KEY, full);
    setChapterFileFull(full);
    setChapterPdf({
      name: full.name,
      size: full.size,
      totalPages: full.totalPages || 1,
      pdfId: full.pdfId,
    });
    setCurrentPartIndex(0);
    setPartLabel('');

    if (callState === 'live' && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'update_pdf',
          pdfId: full.pdfId,
          fileName: full.name,
          totalPages: full.totalPages,
          extractedText: full.extractedText?.slice(0, 80000),
        })
      );
    }
  };

  const handleUploadChapterPdf = async (file: File) => {
    if (
      file.type !== 'application/pdf' &&
      !file.name.toLowerCase().endsWith('.pdf')
    ) {
      setErrorBanner('يرجى رفع ملف فصل بصيغة PDF فقط.');
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      setErrorBanner('حجم الملف كبير جداً. الحد الأقصى 20 ميجابايت.');
      return;
    }

    setIsPreparingPdf(true);
    setErrorBanner(null);
    try {
      const res = await fetch(
        `/api/pdf/prepare-binary?name=${encodeURIComponent(file.name)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/pdf' },
          body: file,
        }
      );
      if (!res.ok) throw new Error('تعذر تجهيز ملف الفصل.');
      const prepared = (await res.json()) as {
        pdfId: string;
        totalPages: number;
        mode: 'text' | 'file_uri' | 'inline';
        extractedText?: string;
        fileUri?: string;
      };

      const full: FileAttachmentFull = {
        name: file.name,
        size: file.size,
        mimeType: 'application/pdf',
        pdfId: prepared.pdfId,
        totalPages: prepared.totalPages,
        mode: prepared.mode,
        extractedText: prepared.extractedText,
        fileUri: prepared.fileUri,
      };
      await applyNewChapterPdf(full);
    } catch {
      setErrorBanner('تعذر قراءة ملف PDF. يرجى المحاولة مرة أخرى.');
    } finally {
      setIsPreparingPdf(false);
    }
  };

  const handleUseCurrentChatPdf = async () => {
    if (!activeChatPdfMeta) return;
    const chatFile = await getChatFile(activeChatId);
    if (!chatFile) return;
    await applyNewChapterPdf(chatFile);
  };

  const handleRemoveChapterPdf = async () => {
    await deleteChatFile(VOICE_PDF_STORE_KEY);
    setChapterFileFull(null);
    setChapterPdf(null);
    setCurrentPartIndex(0);
    setTotalParts(0);
    setPartLabel('');
  };

  const prefsSummary = !prefs.configured
    ? 'سيسألك دكتورك سؤالين سريعين عند بدء الجلسة لحفظ لغتك ولهجتك'
    : [
        prefs.languageMode === 'en'
          ? 'إنجليزي كامل'
          : prefs.languageMode === 'ar'
            ? 'عربي بحت'
            : 'مكس عربي + إنجليزي',
        prefs.register === 'fusha'
          ? 'عربي فصحى'
          : prefs.detectedDialect
            ? `لهجة ${prefs.detectedDialect}`
            : 'لهجتك العادية',
      ].join(' · ');

  return (
    <div
      dir="rtl"
      className="flex-1 min-w-0 min-h-0 flex flex-col bg-slate-50 dark:bg-slate-950 overflow-hidden"
    >
      <input
        ref={pdfInputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleUploadChapterPdf(f);
          e.target.value = '';
        }}
      />

      {/* Top Header */}
      <header className="h-13 shrink-0 px-3 sm:px-5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => {
            endLiveCall();
            onBack();
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0"
        >
          <ArrowRight className="w-3.5 h-3.5" />
          <span>رجوع</span>
        </button>

        <div className="min-w-0">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate flex items-center gap-1.5">
            <Headphones className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
            <span>دكتورك الصوتي</span>
          </h2>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {specialty?.nameAr || 'الطب البشري'} · {prefsSummary}
          </div>
        </div>
      </header>

      {/* Chapter PDF Strip & Exact Speed Controls */}
      <div className="shrink-0 px-3 sm:px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90">
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            {chapterPdf ? (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/60 dark:bg-teal-950/30 text-xs min-w-0">
                <FileText className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                <span className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[180px]">
                  {chapterPdf.name}
                </span>
                <span className="text-[11px] text-slate-500 font-mono-tabular shrink-0">
                  {partLabel ||
                    (totalParts > 0
                      ? `جزء ${currentPartIndex + 1}/${totalParts}`
                      : `${chapterPdf.totalPages} ص`)}
                </span>
                <button
                  type="button"
                  onClick={() => pdfInputRef.current?.click()}
                  className="text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline shrink-0"
                >
                  تبديل
                </button>
                <button
                  type="button"
                  onClick={handleRemoveChapterPdf}
                  className="text-slate-400 hover:text-rose-600 shrink-0"
                  title="إزالة الملف"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isPreparingPdf}
                  onClick={() => pdfInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-dashed border-teal-500 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50/50 dark:bg-teal-950/30 hover:bg-teal-50"
                >
                  {isPreparingPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>ارفع فصل PDF للشرح الصوتي</span>
                </button>

                {activeChatPdfMeta && (
                  <button
                    type="button"
                    onClick={handleUseCurrentChatPdf}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <FileText className="w-3.5 h-3.5 text-teal-600" />
                    <span>استخدم: {activeChatPdfMeta.name.slice(0, 22)}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Speed Control: [أسرع] [أبطأ] [طبيعي] */}
          <div className="flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            {(
              [
                { id: 'faster' as const, label: 'أسرع' },
                { id: 'normal' as const, label: 'طبيعي' },
                { id: 'slower' as const, label: 'أبطأ' },
              ] as const
            ).map((sp) => (
              <button
                key={sp.id}
                type="button"
                onClick={() => setSpeed(sp.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                  speed === sp.id
                    ? 'bg-teal-700 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {sp.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {errorBanner && (
        <div className="px-4 py-2 bg-rose-50 dark:bg-rose-950/40 border-b border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200 text-center">
          {errorBanner}
        </div>
      )}

      {/* Main Interactive Private Tutor Stage + Conversation */}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-3 sm:px-6 py-4">
        <div className="max-w-3xl mx-auto space-y-4">
          {/* Live Interactive Tutor Card */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-xs flex flex-col items-center text-center gap-4">
            {/* Animated Speaking/Listening Ring */}
            <div className="relative flex items-center justify-center">
              {callState === 'live' && (
                <span
                  className="absolute rounded-full bg-teal-500/20 transition-transform duration-100 pointer-events-none"
                  style={{
                    width: 96,
                    height: 96,
                    transform: `scale(${1 + Math.max(micLevel * 0.45, isAiSpeaking ? 0.25 : 0)})`,
                  }}
                />
              )}
              <div
                className={`relative z-10 w-20 h-20 rounded-full flex items-center justify-center transition-all shadow-md ${
                  callState === 'live'
                    ? isAiSpeaking
                      ? 'bg-teal-700 text-white ring-4 ring-teal-500/30'
                      : isMicMuted
                        ? 'bg-amber-600 text-white'
                        : 'bg-emerald-600 text-white ring-4 ring-emerald-500/25'
                    : callState === 'connecting'
                      ? 'bg-teal-600 text-white animate-pulse'
                      : 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border-2 border-teal-500/40'
                }`}
              >
                {callState === 'connecting' ? (
                  <Loader2 className="w-8 h-8 animate-spin" />
                ) : isAiSpeaking ? (
                  <Volume2 className="w-8 h-8 animate-pulse" />
                ) : callState === 'live' ? (
                  isMicMuted ? (
                    <MicOff className="w-8 h-8" />
                  ) : (
                    <Mic className="w-8 h-8" />
                  )
                ) : (
                  <Headphones className="w-8 h-8" />
                )}
              </div>
            </div>

            <div className="space-y-1 max-w-md">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {callState === 'connecting'
                  ? 'جاري تجهيز الجلسة الحية مع دكتورك...'
                  : callState === 'live'
                    ? isAiSpeaking
                      ? 'الدكتور يتحدث معك الآن (قاطعه بصوتك في أي لحظة)'
                      : isMicMuted
                        ? 'الميكروفون مكتوم — اضغط لفتحه والتحدث بحرية'
                        : 'الجلسة حية — تحدث بشكل طبيعي كأنك مع دكتور خصوصي'
                    : 'جلسة مباشرة صوتاً بصوت مع دكتورك الخصوصي'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                تحدث بحرية دون أزرار: قاطعه في أي لحظة، اسأله، أو قل: وقف، ما فهمت، عيدها، كمل، اسألني، غير اللغة
              </p>
            </div>

            {/* Call Controls */}
            {callState === 'idle' ? (
              <button
                type="button"
                onClick={startLiveSession}
                className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold shadow-sm transition-all"
              >
                <Phone className="w-4 h-4" />
                <span>ابدأ جلسة تفاعلية حية مع دكتورك</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  disabled={callState !== 'live'}
                  onClick={() => setIsMicMuted((m) => !m)}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                    isMicMuted
                      ? 'bg-amber-600 hover:bg-amber-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {isMicMuted ? (
                    <>
                      <MicOff className="w-4 h-4" />
                      <span>فتح الميكروفون</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4 text-emerald-600" />
                      <span>كتم الميكروفون</span>
                    </>
                  )}
                </button>

                {isAiSpeaking && (
                  <button
                    type="button"
                    onClick={() => {
                      flushPlaybackQueue();
                      sendTurnOrLiveText('وقف');
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-100 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 hover:bg-amber-200 text-xs font-semibold"
                  >
                    <VolumeX className="w-4 h-4" />
                    <span>وقف الشرح</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={endLiveCall}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                >
                  <PhoneOff className="w-4 h-4" />
                  <span>إنهاء الجلسة</span>
                </button>
              </div>
            )}
          </section>

          {/* Dialogue Transcript + Live Subtitles */}
          {(messages.length > 0 || liveUserDraft || liveAiDraft) && (
            <div className="space-y-3">
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed space-y-1.5 ${
                        isUser
                          ? 'bg-teal-700 text-white'
                          : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {msg.partLabel && !isUser && (
                        <div className="text-[11px] font-semibold text-teal-700 dark:text-teal-400">
                          {msg.partLabel}
                        </div>
                      )}
                      <div className="whitespace-pre-wrap">{msg.content}</div>
                      {!isUser && msg.audioBase64 && (
                        <button
                          type="button"
                          onClick={async () => {
                            flushPlaybackQueue();
                            const audio = new Audio(
                              `data:audio/wav;base64,${msg.audioBase64}`
                            );
                            audio.playbackRate = SPEED_RATE_MAP[speedRef.current];
                            fallbackAudioRef.current = audio;
                            audio.onended = () => setIsAiSpeaking(false);
                            setIsAiSpeaking(true);
                            await audio.play().catch(() => setIsAiSpeaking(false));
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-teal-50 text-[11px] font-semibold text-teal-700 dark:text-teal-300"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>إعادة السماع</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {liveUserDraft && (
                <div className="flex justify-end">
                  <div className="max-w-[88%] rounded-2xl px-4 py-2.5 text-sm bg-teal-700/80 text-white">
                    {liveUserDraft}
                  </div>
                </div>
              )}

              {liveAiDraft && (
                <div className="flex justify-start">
                  <div className="max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed bg-white dark:bg-slate-900 border border-teal-300 dark:border-teal-800 text-slate-900 dark:text-slate-100">
                    {liveAiDraft}
                  </div>
                </div>
              )}

              <div ref={scrollEndRef} />
            </div>
          )}
        </div>
      </div>

      {/* Bottom Interactive Commands + Quiet Text Input */}
      <div className="shrink-0 px-3 sm:px-6 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-3xl mx-auto space-y-2">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {['وقف', 'ما فهمت', 'عيدها', 'كمل', 'اسألني', 'غير اللغة'].map(
              (cmd) => (
                <button
                  key={cmd}
                  type="button"
                  disabled={isSendingText}
                  onClick={() => sendTurnOrLiveText(cmd)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:border-teal-500 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap disabled:opacity-50"
                >
                  {cmd}
                </button>
              )
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!textInput.trim() || isSendingText) return;
              const v = textInput.trim();
              setTextInput('');
              sendTurnOrLiveText(v);
            }}
            className="flex items-center gap-2 rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3 py-1.5"
          >
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              disabled={isSendingText}
              placeholder={
                callState === 'live'
                  ? 'أو اكتب سؤالاً للدكتور أثناء الجلسة الحية...'
                  : 'اكتب رسالتك هنا أو اضغط "ابدأ جلسة تفاعلية حية" للتحدث مباشرة...'
              }
              className="flex-1 bg-transparent py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={isSendingText || !textInput.trim()}
              className="p-2 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-40 text-white"
            >
              {isSendingText ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

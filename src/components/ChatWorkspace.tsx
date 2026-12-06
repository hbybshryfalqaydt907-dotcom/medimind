import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  Square,
  Paperclip,
  Volume2,
  Pause,
  Play,
  VolumeX,
  Copy,
  Check,
  FileText,
  X,
  BookOpen,
  GitBranch,
  Stethoscope,
  HelpCircle,
  RefreshCw,
  ThumbsUp,
  Loader2,
  FileDown,
  Camera,
} from 'lucide-react';
import type {
  LanguageMode,
  LevelOption,
  SourceMode,
  SpecialtyId,
  SpecialtyOption,
} from '../data/medicalDefaults';
import type { ChatSession } from '../types/chat';
import { MessageRenderer } from './MessageRenderer';
import { PWAInstallButton } from './PWAInstallButton';
import {
  CameraCaptureModal,
  VISION_MODES,
  compressImageFile,
  type CapturedImagePayload,
} from './CameraCaptureModal';

interface ChatWorkspaceProps {
  chat: ChatSession;
  specialty: SpecialtyOption | undefined;
  level: LevelOption | undefined;
  isStreaming: boolean;
  isPreparingPdf: boolean;
  smartSuggestions?: boolean;
  openCameraTrigger?: number;
  errorBanner: string | null;
  onDismissError: () => void;
  onSendMessage: (text: string, imagePayload?: CapturedImagePayload) => void;
  onStopStreaming: () => void;
  onChangeSourceMode: (mode: SourceMode) => void;
  onUploadPdf: (file: File) => void;
  onRemovePdf: () => void;
  onOpenLibraryTab: () => void;
  onRetryLastFailed: () => void;
}

const SPECIALTY_STARTERS: Record<SpecialtyId, Array<{ title: string; prompt: string }>> = {
  medicine: [
    {
      title: 'متلازمة غيلان باريه (Guillain-Barré)',
      prompt: 'اشرحلي متلازمة غيلان باريه Guillain-Barré Syndrome بشكل كامل وواضح',
    },
    {
      title: 'فشل القلب الاحتقاني (Heart Failure)',
      prompt: 'اشرحلي فشل القلب الاحتقاني والفرق بين الحفاظ والانخفاض في الكسر القذفي',
    },
    {
      title: 'الحماض الكيتوني السكري (DKA)',
      prompt: 'اشرحلي الحماض الكيتوني السكري DKA وكيف يتصرف الطبيب في الطوارئ',
    },
    {
      title: 'محادثة طبيعية ودّية',
      prompt: 'كيفك؟ شو رأيك تبدأ معي خطوة بخطوة؟',
    },
  ],
  pharmacy: [
    {
      title: 'آلية حاصرات بيتا (Beta-Blockers)',
      prompt: 'اشرحلي آلية عمل حاصرات بيتا وتصنيفاتها وأهم التداخلات الدوائية',
    },
    {
      title: 'الوارفارين والمراقبة الدوائية (Warfarin)',
      prompt: 'اشرحلي دواء الوارفارين وآلية عمله وتداخلاته مع الغذاء والأدوية',
    },
    {
      title: 'المضادات الحيوية Beta-Lactams',
      prompt: 'اشرحلي مجموعة البيتا لاكتام وكيف تقاومها البكتيريا',
    },
    {
      title: 'محادثة طبيعية ودّية',
      prompt: 'كيفك؟ تحب الصيدلة السريرية؟',
    },
  ],
  labs: [
    {
      title: 'تفسير وظائف الكبد (LFTs)',
      prompt: 'اشرحلي تحاليل وظائف الكبد AST و ALT و ALP والبيليروبين وكيف نفسرها',
    },
    {
      title: 'غازات الدم الشرياني (ABG)',
      prompt: 'اشرحلي كيفية قراءة وتفسير غازات الدم الشرياني ABG خطوة بخطوة',
    },
    {
      title: 'مؤشرات فقر الدم (CBC & Iron Panel)',
      prompt: 'اشرحلي تحاليل فقر الدم والفرق المخبري بين نقص الحديد والثلاسيميا',
    },
    {
      title: 'محادثة طبيعية ودّية',
      prompt: 'كيفك؟ شو أهم نصيحة لطالب مختبرات طبية؟',
    },
  ],
  nutrition: [
    {
      title: 'التغذية العلاجية للسكري النوع الثاني',
      prompt: 'اشرحلي التغذية العلاجية لمرضى السكري النوع الثاني وحساب الكربوهيدرات حسب ADA',
    },
    {
      title: 'تغذية مرضى الكلى المزمن (CKD)',
      prompt: 'اشرحلي التغذية العلاجية لمرضى الفشل الكلوي المزمن والبروتين والبوتاسيوم',
    },
    {
      title: 'سوء الامتصاص ومرض السيلياك',
      prompt: 'اشرحلي مرض السيلياك وتأثيره على امتصاص المغذيات والخطة الغذائية',
    },
    {
      title: 'محادثة طبيعية ودّية',
      prompt: 'كيفك؟ شو بتحب تحكيلي عن التغذية العلاجية؟',
    },
  ],
  physiotherapy: [
    {
      title: 'تأهيل الرباط الصليبي الأمامي (ACL)',
      prompt: 'اشرحلي إصابة الرباط الصليبي الأمامي ACL والاختبارات الخاصة ومراحل التأهيل',
    },
    {
      title: 'عرق النسا والانزلاق الغضروفي',
      prompt: 'اشرحلي الانزلاق الغضروفي القطني وتقييم العصب الوركي وخطة العلاج الطبيعي',
    },
    {
      title: 'تأهيل السكتة الدماغية (Neuro Rehab)',
      prompt: 'اشرحلي مبادئ التأهيل الحركي العصبي بعد السكتة الدماغية',
    },
    {
      title: 'محادثة طبيعية ودّية',
      prompt: 'كيفك؟ مستعد تشرحلي تشريح وحركة؟',
    },
  ],
};

function getLanguageDisplay(lang: LanguageMode): string {
  if (lang === 'ar') return 'العربية فقط';
  if (lang === 'en') return 'English Only';
  return 'عربي + مصطلحات إنجليزية';
}

export function ChatWorkspace({
  chat,
  specialty,
  level,
  isStreaming,
  isPreparingPdf,
  smartSuggestions = true,
  openCameraTrigger = 0,
  errorBanner,
  onDismissError,
  onSendMessage,
  onStopStreaming,
  onChangeSourceMode,
  onUploadPdf,
  onRemovePdf,
  onOpenLibraryTab,
  onRetryLastFailed,
}: ChatWorkspaceProps) {
  const [input, setInput] = useState('');
  const [heroImgError, setHeroImgError] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [exportingMsg, setExportingMsg] = useState<{ id: string; type: 'pdf' | 'word' } | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [pendingImage, setPendingImage] = useState<CapturedImagePayload | null>(null);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  useEffect(() => {
    if (openCameraTrigger > 0) {
      setCameraOpen(true);
    }
  }, [openCameraTrigger]);

  // Voice playback state
  const [ttsLoadingId, setTtsLoadingId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.25 | 1.5>(1);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ttsCacheRef = useRef<Map<string, string>>(new Map());

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const isArabicLayout = chat.languageMode !== 'en';
  const lastMsgContent = chat.messages[chat.messages.length - 1]?.content || '';

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 260 || !isStreaming) {
      el.scrollTop = el.scrollHeight;
    }
  }, [chat.messages.length, lastMsgContent, isStreaming]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, [chat.id]);

  useEffect(() => {
    return () => {
      for (const url of ttsCacheRef.current.values()) {
        URL.revokeObjectURL(url);
      }
      ttsCacheRef.current.clear();
    };
  }, []);

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setPlayingId(null);
    setIsPaused(false);
    setTtsLoadingId(null);
  };

  const cyclePlaybackRate = () => {
    setPlaybackRate((prev) => (prev === 1 ? 1.25 : prev === 1.25 ? 1.5 : 1));
  };

  const handlePlayVoice = async (msgId: string, text: string) => {
    if (playingId === msgId) {
      if (audioRef.current) {
        if (isPaused) {
          audioRef.current.play();
          setIsPaused(false);
        } else {
          audioRef.current.pause();
          setIsPaused(true);
        }
      } else {
        stopAudio();
      }
      return;
    }

    stopAudio();

    const cachedUrl = ttsCacheRef.current.get(msgId);
    if (cachedUrl) {
      const audio = new Audio(cachedUrl);
      audio.playbackRate = playbackRate;
      audioRef.current = audio;
      audio.onended = () => stopAudio();
      audio.onerror = () => stopAudio();
      setPlayingId(msgId);
      setIsPaused(false);
      await audio.play();
      return;
    }

    setTtsLoadingId(msgId);

    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, languageMode: chat.languageMode }),
      });

      const data = (await res.json()) as { audioBase64?: string; mimeType?: string; error?: string };
      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || 'TTS unavailable');
      }

      const byteChars = atob(data.audioBase64);
      const byteNums = new Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) {
        byteNums[i] = byteChars.charCodeAt(i);
      }
      const blob = new Blob([new Uint8Array(byteNums)], {
        type: data.mimeType || 'audio/wav',
      });
      const url = URL.createObjectURL(blob);
      if (ttsCacheRef.current.size >= 20) {
        const oldestKey = ttsCacheRef.current.keys().next().value;
        if (oldestKey) {
          const oldUrl = ttsCacheRef.current.get(oldestKey);
          if (oldUrl) URL.revokeObjectURL(oldUrl);
          ttsCacheRef.current.delete(oldestKey);
        }
      }
      ttsCacheRef.current.set(msgId, url);

      const audio = new Audio(url);
      audio.playbackRate = playbackRate;
      audioRef.current = audio;
      audio.onended = () => {
        stopAudio();
      };
      audio.onerror = () => {
        stopAudio();
      };

      setTtsLoadingId(null);
      setPlayingId(msgId);
      setIsPaused(false);
      await audio.play();
    } catch {
      // Graceful fallback to browser speech synthesis if server audio fails
      setTtsLoadingId(null);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const cleaned = text
          .replace(/\[SVG_DIAGRAM[\s\S]*?\[\/SVG_DIAGRAM\]/g, '')
          .replace(/\[DOCUMENT[^\]]*\]|\[\/DOCUMENT\]|<\/DOCUMENT>/gi, '')
          .replace(/https?:\/\/\S+/g, '')
          .replace(/[#*_`]/g, '');
        const utter = new SpeechSynthesisUtterance(cleaned.slice(0, 1800));
        utter.lang = chat.languageMode === 'en' ? 'en-US' : 'ar-SA';
        utter.rate = playbackRate;
        utter.onend = () => setPlayingId(null);
        utter.onerror = () => setPlayingId(null);
        setPlayingId(msgId);
        window.speechSynthesis.speak(utter);
      }
    }
  };

  const handleCopy = async (msgId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text.replace(/\*\*/g, ''));
      setCopiedId(msgId);
      setTimeout(() => setCopiedId((curr) => (curr === msgId ? null : curr)), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleExportMessage = async (
    msgId: string,
    text: string,
    kind: 'pdf' | 'word'
  ) => {
    if (exportingMsg) return;
    setExportingMsg({ id: msgId, type: kind });
    try {
      const { exportToPdf, exportToWordDocx } = await import('../utils/docExporter');
      const docMatch = /\[DOCUMENT([^\]]*)\]/i.exec(text);
      const titleMatch = docMatch
        ? /title\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(docMatch[1] || '')
        : null;
      const headingMatch = /^#{1,3}\s+(.+)$/m.exec(text);
      const title =
        titleMatch?.[1] ||
        titleMatch?.[2] ||
        headingMatch?.[1]?.trim() ||
        chat.title ||
        'MediMind Medical Notes';
      const subtitle = `${specialty?.nameAr || 'الطب البشري'} · ${level?.nameAr || 'سنة ثانية'} · ${new Date().toLocaleDateString('ar-EG')}`;
      const payload = {
        title,
        subtitle,
        content: text,
        isArabic: isArabicLayout,
        fileName: title,
      };
      if (kind === 'pdf') {
        await exportToPdf(payload);
      } else {
        await exportToWordDocx(payload);
      }
    } finally {
      setExportingMsg(null);
    }
  };

  const getDefaultVisionPrompt = (mode: CapturedImagePayload['visionMode']) => {
    const found = VISION_MODES.find((m) => m.id === mode) || VISION_MODES[0];
    return isArabicLayout ? found.defaultPromptAr : found.defaultPromptEn;
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isStreaming) return;
    const trimmed = input.trim();
    if (!trimmed && !pendingImage) return;

    const finalPrompt =
      trimmed || (pendingImage ? getDefaultVisionPrompt(pendingImage.visionMode) : '');
    const imageToSend = pendingImage || undefined;

    setInput('');
    setPendingImage(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    onSendMessage(finalPrompt, imageToSend);
  };

  const handleImmediateCameraSend = (payload: CapturedImagePayload) => {
    if (isStreaming) {
      setPendingImage(payload);
      return;
    }
    const promptText = input.trim() || getDefaultVisionPrompt(payload.visionMode);
    setInput('');
    setPendingImage(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    onSendMessage(promptText, payload);
  };

  const starters = SPECIALTY_STARTERS[chat.specialtyId] || SPECIALTY_STARTERS.medicine;

  const showQuickFollowups = (msgContent: string) =>
    msgContent.length > 160 ||
    msgContent.includes('فهمت؟') ||
    msgContent.includes('بدك رسمة') ||
    msgContent.includes('Did that make sense');

  return (
    <main
      dir={isArabicLayout ? 'rtl' : 'ltr'}
      className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden bg-slate-50 dark:bg-[#070d19]"
    >
      {/* Desktop Subheader (Hidden on mobile so ProfileHeaderBar + MainTabsBar give maximum room to chat) */}
      <header className="hidden lg:flex h-11 shrink-0 px-4 border-b border-slate-200 dark:border-slate-800/90 bg-white/90 dark:bg-slate-900/85 backdrop-blur-md items-center justify-between gap-4">
        <div className="flex-1 min-w-0">
          <h1 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
            {chat.title || 'MediMind'}
          </h1>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {specialty?.nameAr || 'الطب البشري'} · {level?.nameAr || 'سنة ثانية'} ·{' '}
            {getLanguageDisplay(chat.languageMode)}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton isArabicLayout={isArabicLayout} />

          <button
            type="button"
            onClick={onOpenLibraryTab}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
            <span>المكتبة الطبية (18)</span>
          </button>
        </div>
      </header>

      {/* Error Banner */}
      {errorBanner && (
        <div className="px-4 py-2 bg-rose-50 dark:bg-rose-950/40 border-b border-rose-200 dark:border-rose-900 flex items-center justify-between gap-3 text-xs text-rose-800 dark:text-rose-200">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={onDismissError}
            className="p-1 rounded-md hover:bg-rose-100 dark:hover:bg-rose-900"
            aria-label="Dismiss error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Scrollable Chat Messages or Clean ChatGPT-style Welcome */}
      <div
        ref={scrollContainerRef}
        className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-2.5 sm:px-6 py-2.5 sm:py-4"
      >
        {chat.messages.length === 0 ? (
          <div className="max-w-3xl mx-auto min-h-full flex flex-col justify-start sm:justify-center py-2 sm:py-4 space-y-4">
            {/* Hero Visual Card */}
            <div className="shrink-0 rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-slate-900/80 backdrop-blur-md overflow-hidden shadow-xs">
              <div className="grid grid-cols-1 md:grid-cols-5 items-stretch">
                <div className="md:col-span-3 p-4 sm:p-5 flex flex-col justify-center space-y-2">
                  <div className="text-xs font-medium text-teal-700 dark:text-teal-400">
                    {isArabicLayout
                      ? 'مجاني لكل طالب طب وصيدلة وعلوم صحية في العالم'
                      : 'Free for every medical & health-science student worldwide'}
                  </div>
                  <h2
                    className="text-lg sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white leading-snug"
                    style={{ textWrap: 'balance' }}
                  >
                    {isArabicLayout
                      ? 'أفهم الطب بعمق، من القصة إلى الآلية السريرية'
                      : 'Master Medicine from Mechanism to Bedside'}
                  </h2>
                  <p className="text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {isArabicLayout
                      ? 'اسألني أي سؤال، ارفع ملف محاضرتك PDF، أو صوّر مباشرة من داخل خانة الكتابة بالأسفل.'
                      : 'Ask any clinical question, upload your lecture PDF, or capture a photo directly inside the input bar below.'}
                  </p>
                </div>

                <div className="md:col-span-2 min-h-[120px] sm:min-h-[155px] bg-slate-900 relative overflow-hidden">
                  {!heroImgError ? (
                    <img
                      src="/src/assets/images/medimind_dark_hero_1796574487845.jpg"
                      alt="MediMind anatomical medical intelligence"
                      onError={() => setHeroImgError(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center p-6 bg-gradient-to-br from-teal-950/60 to-slate-900">
                      <Stethoscope className="w-12 h-12 text-teal-400" />
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Starter Prompts (Clean grid, no camera banner above chat) */}
            {smartSuggestions && (
              <div className="shrink-0 space-y-2">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400 px-1">
                  {isArabicLayout
                    ? `ابدأ سريعاً (${specialty?.nameAr || 'الطب البشري'}):`
                    : `Suggested starters (${specialty?.nameEn || 'Medicine'}):`}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {starters.map((item) => (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => onSendMessage(item.prompt)}
                      className="text-start rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/75 p-3.5 hover:border-teal-500/60 hover:bg-teal-50/30 dark:hover:bg-teal-950/25 transition-colors"
                    >
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-1">
                        {item.prompt}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="max-w-3xl mx-auto space-y-4 sm:space-y-5 pb-2">
            {chat.messages.map((msg, index) => {
              const isUser = msg.role === 'user';
              const isLastAssistant =
                !isUser && index === chat.messages.length - 1;

              if (isUser) {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl rounded-te-sm bg-teal-700 dark:bg-teal-600 text-white px-4 py-3 text-[15px] leading-relaxed shadow-xs space-y-2">
                      {msg.fileName && (
                        <div className="inline-flex items-center gap-1.5 text-[11px] text-teal-100 border-b border-teal-500/40 pb-1">
                          <FileText className="w-3.5 h-3.5 shrink-0" />
                          <span>{msg.fileName}</span>
                        </div>
                      )}
                      {msg.imageDataUrl && (
                        <button
                          type="button"
                          onClick={() => setLightboxImage(msg.imageDataUrl || null)}
                          className="block rounded-xl overflow-hidden border border-white/25 hover:opacity-95 transition-opacity"
                          title={isArabicLayout ? 'تكبير الصورة' : 'Zoom image'}
                        >
                          <img
                            src={msg.imageDataUrl}
                            alt="Uploaded medical capture"
                            className="max-h-56 w-auto max-w-full object-contain bg-black/20"
                          />
                        </button>
                      )}
                      <div className="whitespace-pre-wrap">{msg.content}</div>
                    </div>
                  </div>
                );
              }

              const isCurrentlyStreamingMsg = isStreaming && isLastAssistant;

              return (
                <article
                  key={msg.id}
                  className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-3 sm:px-6 sm:py-5"
                >
                  <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-slate-100 dark:border-slate-800/80">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-bold text-teal-700 dark:text-teal-400">
                        MediMind
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {msg.sourceModeUsed === 'file_only'
                          ? 'من ملفك المرفق'
                          : 'القاعدة الطبية المعتمدة'}
                      </span>
                    </div>

                    {!isCurrentlyStreamingMsg && msg.content && (
                      <div className="flex items-center gap-1 flex-wrap">
                        <button
                          type="button"
                          onClick={() => handlePlayVoice(msg.id, msg.content)}
                          disabled={ttsLoadingId === msg.id}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                            playingId === msg.id
                              ? 'bg-teal-700 text-white dark:bg-teal-600'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-teal-50 dark:hover:bg-teal-950/40 hover:text-teal-800 dark:hover:text-teal-300'
                          }`}
                        >
                          {ttsLoadingId === msg.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : playingId === msg.id ? (
                            isPaused ? (
                              <Play className="w-3.5 h-3.5" />
                            ) : (
                              <Pause className="w-3.5 h-3.5" />
                            )
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {ttsLoadingId === msg.id
                              ? 'جاري التحضير...'
                              : playingId === msg.id
                                ? isPaused
                                  ? 'استئناف'
                                  : 'إيقاف مؤقت'
                                : 'اشرحلي بالصوت'}
                          </span>
                        </button>

                        {playingId === msg.id && (
                          <>
                            <button
                              type="button"
                              onClick={cyclePlaybackRate}
                              className="px-2 py-1 rounded-lg text-[11px] font-mono-tabular font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
                              title="سرعة القراءة الصوتية"
                            >
                              {playbackRate}x
                            </button>
                            <button
                              type="button"
                              onClick={stopAudio}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                              title="إيقاف الصوت"
                            >
                              <VolumeX className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          disabled={exportingMsg !== null}
                          onClick={() => handleExportMessage(msg.id, msg.content, 'pdf')}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50 transition-colors whitespace-nowrap"
                          title={isArabicLayout ? 'تصدير كملف PDF' : 'Export as PDF'}
                        >
                          {exportingMsg?.id === msg.id && exportingMsg.type === 'pdf' ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <FileDown className="w-3 h-3" />
                          )}
                          <span>PDF</span>
                        </button>

                        <button
                          type="button"
                          disabled={exportingMsg !== null}
                          onClick={() => handleExportMessage(msg.id, msg.content, 'word')}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 disabled:opacity-50 transition-colors whitespace-nowrap"
                          title={isArabicLayout ? 'تصدير كملف Word' : 'Export as Word (.docx)'}
                        >
                          {exportingMsg?.id === msg.id && exportingMsg.type === 'word' ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <FileDown className="w-3 h-3" />
                          )}
                          <span>Word</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.content)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          title="نسخ النص"
                        >
                          {copiedId === msg.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    )}
                  </div>

                  {msg.content ? (
                    <>
                      <MessageRenderer
                        content={msg.content}
                        groundingLinks={msg.groundingLinks}
                        isArabicLayout={isArabicLayout}
                        isStreaming={isCurrentlyStreamingMsg}
                        docSubtitle={`${specialty?.nameAr || 'الطب البشري'} · ${level?.nameAr || 'سنة ثانية'}`}
                      />
                      {!isCurrentlyStreamingMsg &&
                        isLastAssistant &&
                        msg.content ===
                          'عذراً، حدث انقطاع مؤقت أثناء الاتصال. يرجى المحاولة مرة أخرى.' && (
                          <div className="mt-3">
                            <button
                              type="button"
                              onClick={onRetryLastFailed}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium transition-colors whitespace-nowrap"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>
                                {isArabicLayout ? 'إعادة المحاولة' : 'Retry'}
                              </span>
                            </button>
                          </div>
                        )}
                    </>
                  ) : isCurrentlyStreamingMsg ? (
                    <div className="flex items-center gap-2 py-2 text-xs text-slate-400">
                      <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
                      <span>
                        {msg.sourceModeUsed === 'file_only'
                          ? isArabicLayout
                            ? 'يقرأ البروفيسور الملف ويرتب لك الشرح...'
                            : 'Reading your file and preparing explanation...'
                          : isArabicLayout
                            ? 'يفكر البروفيسور ويرتب لك الشرح...'
                            : 'Preparing your clinical explanation...'}
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-2 py-1 text-xs text-slate-500 dark:text-slate-400">
                      <div>لم تكتمل هذه الإجابة بسبب انقطاع سابق.</div>
                      {isLastAssistant && (
                        <button
                          type="button"
                          onClick={onRetryLastFailed}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium transition-colors whitespace-nowrap"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>{isArabicLayout ? 'إعادة المحاولة' : 'Retry'}</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Quick Interactive Follow-Up Buttons */}
                  {smartSuggestions &&
                    !isCurrentlyStreamingMsg &&
                    msg.content &&
                    isLastAssistant &&
                    showQuickFollowups(msg.content) && (
                      <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onSendMessage(
                              isArabicLayout
                                ? 'فهمت ممتاز! كمل معي إذا في نقاط إضافية مهمة'
                                : 'Got it! Please continue if there are more key pearls.'
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 text-xs font-medium hover:bg-emerald-100 dark:hover:bg-emerald-950/50 transition-colors whitespace-nowrap"
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                          <span>{isArabicLayout ? 'فهمت' : 'Got it'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onSendMessage(
                              isArabicLayout
                                ? 'ما فهمت هاي النقطة، أعد شرحها لي من الصفر بطريقة جديدة تماماً'
                                : "I didn't understand this point, please explain it from zero with a new analogy."
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-xs font-medium hover:bg-amber-100 dark:hover:bg-amber-950/50 transition-colors whitespace-nowrap"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>
                            {isArabicLayout
                              ? 'ما فهمت هاي النقطة'
                              : 'Re-explain simply'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onSendMessage(
                              isArabicLayout
                                ? 'نعم، بدي رسمة توضيحية تشرح هذا الموضوع خطوة بخطوة'
                                : 'Yes, please draw an illustrative diagram for this topic.'
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 text-xs font-medium hover:border-teal-500 transition-colors whitespace-nowrap"
                        >
                          <GitBranch className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                          <span>{isArabicLayout ? 'رسمة توضيحية' : 'Diagram'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onSendMessage(
                              isArabicLayout
                                ? 'نعم، أعطني قصة مريض حقيقية توضح هذا الموضوع'
                                : 'Yes, share a real patient case story for this topic.'
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 text-xs font-medium hover:border-teal-500 transition-colors whitespace-nowrap"
                        >
                          <Stethoscope className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                          <span>{isArabicLayout ? 'قصة مريض' : 'Patient case'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onSendMessage(
                              isArabicLayout
                                ? 'نعم، أعطني أسئلة تدريب سريرية أختبر فيها فهمي'
                                : 'Yes, give me clinical practice questions to test my understanding.'
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 text-xs font-medium hover:border-teal-500 transition-colors whitespace-nowrap"
                        >
                          <HelpCircle className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                          <span>{isArabicLayout ? 'أسئلة تدريب' : 'Practice quiz'}</span>
                        </button>
                      </div>
                    )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Floating Composer */}
      <div className="shrink-0 px-2.5 sm:px-6 pt-1 pb-1.5 sm:pb-2 bg-gradient-to-t from-slate-50 via-slate-50 to-transparent dark:from-[#070d19] dark:via-[#070d19]">
        <div className="max-w-3xl mx-auto space-y-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadPdf(file);
              e.target.value = '';
            }}
          />

          {/* Compact File Status Chip ONLY when preparing, attached, or in file_only without file */}
          {(isPreparingPdf || chat.fileMeta || chat.sourceMode === 'file_only') && (
            <div className="flex items-center justify-between gap-2 px-1">
              {isPreparingPdf ? (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/30 text-[11px] text-teal-800 dark:text-teal-200">
                  <Loader2 className="w-3 h-3 animate-spin text-teal-700 dark:text-teal-400" />
                  <span>جاري قراءة وتجهيز صفحات الملف...</span>
                </div>
              ) : chat.fileMeta ? (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/30 text-[11px] text-teal-900 dark:text-teal-200 max-w-full">
                  <FileText className="w-3 h-3 shrink-0 text-teal-700 dark:text-teal-400" />
                  <span className="truncate max-w-[180px]">{chat.fileMeta.name}</span>
                  {chat.fileMeta.totalPages && (
                    <span className="text-[10px] text-teal-700/80 dark:text-teal-300/80 whitespace-nowrap font-mono-tabular">
                      ({chat.fileMeta.totalPages} ص)
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={onRemovePdf}
                    className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                    title="إزالة الملف"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-dashed border-teal-500 text-[11px] font-medium text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/30 transition-colors whitespace-nowrap"
                >
                  <Paperclip className="w-3 h-3" />
                  <span>ارفع ملف محاضرتك PDF الآن</span>
                </button>
              )}

              {chat.sourceMode === 'file_only' && (
                <button
                  type="button"
                  onClick={() => onChangeSourceMode('medical_base')}
                  className="text-[11px] text-slate-500 dark:text-slate-400 hover:text-teal-400 whitespace-nowrap"
                >
                  العودة للقاعدة الطبية
                </button>
              )}
            </div>
          )}

          {/* Pending Captured Image Preview */}
          {pendingImage && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-teal-200 dark:border-teal-800 bg-white dark:bg-slate-900 p-2 shadow-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={pendingImage.dataUrl}
                  alt="Captured preview"
                  className="w-12 h-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {isArabicLayout ? 'صورة جاهزة للتحليل الطبي' : 'Photo ready for medical analysis'}
                  </div>
                  <div className="text-[11px] text-teal-700 dark:text-teal-400 truncate">
                    {(() => {
                      const m = VISION_MODES.find((v) => v.id === pendingImage.visionMode);
                      return m ? (isArabicLayout ? m.labelAr : m.labelEn) : '';
                    })()}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingImage(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
                title={isArabicLayout ? 'إزالة الصورة' : 'Remove photo'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Input Box */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-1 sm:gap-2 rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 sm:p-2 shadow-sm focus-within:border-teal-600 dark:focus-within:border-teal-500 transition-colors"
          >
            <button
              type="button"
              onClick={() => setCameraOpen(true)}
              className="p-2 rounded-xl text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40 transition-colors shrink-0"
              title={
                isArabicLayout
                  ? 'تصوير بالكاميرا (نص، أسئلة، أدوات طبية، أعراض)'
                  : 'Take or attach a medical photo'
              }
              aria-label="Open medical camera"
            >
              <Camera className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="p-2 rounded-xl text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
              title="رفع ملف PDF"
              aria-label="Upload PDF file"
            >
              <Paperclip className="w-4 h-4" />
            </button>

            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`;
              }}
              onPaste={async (e) => {
                const items = Array.from(e.clipboardData?.items || []);
                const imageItem = items.find((it) => it.type.startsWith('image/'));
                if (!imageItem) return;
                const file = imageItem.getAsFile();
                if (!file) return;
                e.preventDefault();
                try {
                  const compressed = await compressImageFile(file);
                  setPendingImage({
                    dataUrl: compressed.dataUrl,
                    mimeType: compressed.mimeType,
                    visionMode: 'auto',
                  });
                } catch {
                  // Ignore paste decode failure
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder={
                pendingImage
                  ? isArabicLayout
                    ? 'اكتب سؤالك عن الصورة...'
                    : 'Ask about this photo...'
                  : chat.sourceMode === 'file_only'
                    ? 'اسأل عن ملفك المرفق أو رقم صفحة...'
                    : 'اسأل MediMind أو صوّر بالكاميرا...'
              }
              className="flex-1 min-w-0 min-h-[36px] resize-none bg-transparent py-1.5 px-1 text-sm leading-5 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none max-h-36 custom-scrollbar"
            />

            {isStreaming ? (
              <button
                type="button"
                onClick={onStopStreaming}
                className="p-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white transition-colors shrink-0"
                title="إيقاف التوليد"
                aria-label="Stop generating"
              >
                <Square className="w-4 h-4 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim() && !pendingImage}
                className="p-2 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-40 disabled:hover:bg-teal-700 text-white transition-colors shrink-0"
                title="إرسال"
                aria-label="Send message"
              >
                <Send className="w-4 h-4" />
              </button>
            )}
          </form>
        </div>
      </div>

      {/* Live In-App Medical Camera Modal */}
      <CameraCaptureModal
        isOpen={cameraOpen}
        isArabicLayout={isArabicLayout}
        onClose={() => setCameraOpen(false)}
        onAttachImage={(payload) => setPendingImage(payload)}
        onSendImageImmediately={handleImmediateCameraSend}
      />

      {/* User Photo Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-xs"
          onClick={() => setLightboxImage(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            className="absolute top-4 right-4 p-2 rounded-xl bg-slate-900/80 text-white hover:bg-slate-800"
            aria-label="Close photo"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImage}
            alt="Zoomed medical capture"
            className="max-w-full max-h-[88dvh] rounded-xl shadow-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </main>
  );
}

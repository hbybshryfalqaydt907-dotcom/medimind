import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  X,
  SwitchCamera,
  ImagePlus,
  RotateCcw,
  Send,
  Check,
  Sparkles,
  BookOpen,
  HelpCircle,
  Stethoscope,
  Microscope,
  AlertCircle,
} from 'lucide-react';
import type { VisionMode } from '../types/chat';

export interface CapturedImagePayload {
  dataUrl: string;
  mimeType: string;
  visionMode: VisionMode;
}

export const VISION_MODES: Array<{
  id: VisionMode;
  labelAr: string;
  labelEn: string;
  defaultPromptAr: string;
  defaultPromptEn: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'auto',
    labelAr: 'تحليل ذكي شامل',
    labelEn: 'Smart Auto-Analyze',
    defaultPromptAr:
      'حلّل هذه الصورة بدقة متناهية: إذا كانت نصاً فاشرحه، وإذا كانت أسئلة فحلها، وإذا كانت أداة أو دواءً فعرّف به، وإذا كانت أعراضاً سريرية فحللها بدقة.',
    defaultPromptEn:
      'Analyze this image with high precision: explain any text, solve any questions, identify any medical tools/devices/medications, or clinically assess any visible findings.',
    icon: Sparkles,
  },
  {
    id: 'explain_text',
    labelAr: 'شرح نص / محاضرة',
    labelEn: 'Explain Text / Notes',
    defaultPromptAr: 'اقرأ النص أو الصفحة في هذه الصورة بدقة واشرح محتواها بالتفصيل وبأسلوب مبسط.',
    defaultPromptEn: 'Accurately read the text or lecture slide in this photo and explain it clearly.',
    icon: BookOpen,
  },
  {
    id: 'solve_questions',
    labelAr: 'حل أسئلة / امتحان',
    labelEn: 'Solve Questions',
    defaultPromptAr: 'اقرأ الأسئلة الموجودة في هذه الصورة وحلّها خطوة بخطوة مع شرح سبب الإجابة الصحيحة.',
    defaultPromptEn: 'Read the questions in this image and solve them step by step with clear explanations.',
    icon: HelpCircle,
  },
  {
    id: 'identify_equipment',
    labelAr: 'تعريف أداة / معدة / دواء',
    labelEn: 'Identify Tool / Device',
    defaultPromptAr:
      'تعرّف بدقة على الأداة الطبية أو الجهاز أو المستحضر الدوائي في الصورة، واشرح اسمه واستخدامه وأهم الملاحظات العملية.',
    defaultPromptEn:
      'Identify this medical instrument, equipment, or medication accurately and explain its purpose, key parts, and practical handling.',
    icon: Microscope,
  },
  {
    id: 'clinical_symptom',
    labelAr: 'فحص أعراض / حالة سريرية',
    labelEn: 'Symptom / Clinical Sign',
    defaultPromptAr:
      'افحص العلامات أو الأعراض أو النتيجة الظاهرة في هذه الصورة بدقة سريرية عالية، مع ذكر الاحتمالات التشخيصية وعلامات الخطر.',
    defaultPromptEn:
      'Assess the visible clinical signs, symptoms, or test findings in this photo with differential considerations and red flags.',
    icon: Stethoscope,
  },
];

export async function compressImageFile(file: File | Blob): Promise<{
  dataUrl: string;
  mimeType: string;
}> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('تعذر قراءة الصورة'));
      el.src = objectUrl;
    });

    const MAX_DIM = 1440;
    let width = img.naturalWidth || 1280;
    let height = img.naturalHeight || 720;
    if (width > MAX_DIM || height > MAX_DIM) {
      if (width >= height) {
        height = Math.round((height * MAX_DIM) / width);
        width = MAX_DIM;
      } else {
        width = Math.round((width * MAX_DIM) / height);
        height = MAX_DIM;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    return { dataUrl, mimeType: 'image/jpeg' };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

interface CameraCaptureModalProps {
  isOpen: boolean;
  isArabicLayout: boolean;
  onClose: () => void;
  onAttachImage: (payload: CapturedImagePayload) => void;
  onSendImageImmediately: (payload: CapturedImagePayload) => void;
}

export function CameraCaptureModal({
  isOpen,
  isArabicLayout,
  onClose,
  onAttachImage,
  onSendImageImmediately,
}: CameraCaptureModalProps) {
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [captured, setCaptured] = useState<{ dataUrl: string; mimeType: string } | null>(null);
  const [selectedMode, setSelectedMode] = useState<VisionMode>('auto');
  const [processingFile, setProcessingFile] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopCameraStream();
      setCameraError(null);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setCameraError(
          isArabicLayout
            ? 'الكاميرا المباشرة غير متوفرة في هذا المتصفح. يمكنك اختيار صورة أو التقاطها عبر الزر أدناه.'
            : 'Live camera is unavailable here. Use the photo picker button below.'
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setCameraReady(true);
        }
      } catch {
        setCameraError(
          isArabicLayout
            ? 'تعذر فتح الكاميرا المباشرة (تحقق من صلاحية الكاميرا) — يمكنك استخدام كاميرا الهاتف أو اختيار صورة من المعرض.'
            : 'Could not open live camera (check permissions). You can use your device camera or pick a photo.'
        );
      }
    },
    [isArabicLayout, stopCameraStream]
  );

  useEffect(() => {
    if (!isOpen) {
      stopCameraStream();
      setCaptured(null);
      setCameraError(null);
      setSelectedMode('auto');
      return;
    }

    if (!captured) {
      startCamera(facingMode);
    }

    return () => {
      stopCameraStream();
    };
  }, [isOpen, captured, facingMode, startCamera, stopCameraStream]);

  if (!isOpen) return null;

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const MAX_DIM = 1440;
    let width = video.videoWidth;
    let height = video.videoHeight;
    if (width > MAX_DIM || height > MAX_DIM) {
      if (width >= height) {
        height = Math.round((height * MAX_DIM) / width);
        width = MAX_DIM;
      } else {
        width = Math.round((width * MAX_DIM) / height);
        height = MAX_DIM;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    stopCameraStream();
    setCaptured({ dataUrl, mimeType: 'image/jpeg' });
  };

  const handleFilePick = async (file: File) => {
    if (!file.type.startsWith('image/')) return;
    setProcessingFile(true);
    setCameraError(null);
    try {
      const compressed = await compressImageFile(file);
      stopCameraStream();
      setCaptured(compressed);
    } catch {
      setCameraError(
        isArabicLayout
          ? 'تعذر قراءة هذه الصورة، يرجى اختيار صورة أخرى.'
          : 'Could not read this image, please try another one.'
      );
    } finally {
      setProcessingFile(false);
    }
  };

  return (
    <div
      dir={isArabicLayout ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="relative w-full h-full sm:h-auto sm:max-h-[92dvh] sm:max-w-xl sm:rounded-2xl bg-slate-900 text-white border border-slate-800 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-slate-900">
          <div className="flex items-center gap-2 min-w-0">
            <Camera className="w-4 h-4 text-teal-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">
                {isArabicLayout ? 'التقاط صورة طبية للتحليل' : 'Capture Medical Photo'}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {isArabicLayout
                  ? 'نص · أسئلة امتحان · أدوات ومعدات · أدوية · أعراض سريرية'
                  : 'Notes · Exam Questions · Medical Tools · Drugs · Symptoms'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Close camera"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Hidden Inputs for Gallery / Native Camera Fallback */}
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFilePick(f);
            e.target.value = '';
          }}
        />
        <input
          ref={nativeCameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFilePick(f);
            e.target.value = '';
          }}
        />

        {/* Body */}
        {!captured ? (
          <div className="flex-1 flex flex-col justify-between bg-black min-h-[340px]">
            <div className="relative flex-1 flex items-center justify-center overflow-hidden">
              {cameraError ? (
                <div className="p-6 text-center max-w-sm space-y-4">
                  <div className="mx-auto w-12 h-12 rounded-2xl bg-slate-800 flex items-center justify-center text-amber-400">
                    <AlertCircle className="w-6 h-6" />
                  </div>
                  <p className="text-xs leading-relaxed text-slate-300">{cameraError}</p>
                  <div className="flex flex-col sm:flex-row gap-2 justify-center">
                    <button
                      type="button"
                      onClick={() => nativeCameraInputRef.current?.click()}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-xs font-semibold text-white transition-colors"
                    >
                      <Camera className="w-4 h-4" />
                      <span>{isArabicLayout ? 'التصوير من داخل التطبيق' : 'Device Camera'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition-colors"
                    >
                      <ImagePlus className="w-4 h-4" />
                      <span>{isArabicLayout ? 'تحميل الصور من المعرض' : 'Choose Image'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className={`w-full h-full max-h-[60dvh] object-contain ${
                      facingMode === 'user' ? '-scale-x-100' : ''
                    }`}
                  />
                  {/* Subtle viewfinder alignment frame */}
                  <div className="pointer-events-none absolute inset-6 sm:inset-8 border border-white/25 rounded-2xl">
                    <div className="absolute -top-0.5 -left-0.5 w-5 h-5 border-t-2 border-l-2 border-teal-400 rounded-tl-lg" />
                    <div className="absolute -top-0.5 -right-0.5 w-5 h-5 border-t-2 border-r-2 border-teal-400 rounded-tr-lg" />
                    <div className="absolute -bottom-0.5 -left-0.5 w-5 h-5 border-b-2 border-l-2 border-teal-400 rounded-bl-lg" />
                    <div className="absolute -bottom-0.5 -right-0.5 w-5 h-5 border-b-2 border-r-2 border-teal-400 rounded-br-lg" />
                  </div>
                </>
              )}
            </div>

            {/* Camera Controls */}
            <div className="px-5 py-4 bg-slate-900 border-t border-slate-800 flex items-center justify-between gap-4 shrink-0">
              <button
                type="button"
                disabled={processingFile}
                onClick={() => galleryInputRef.current?.click()}
                className="flex flex-col items-center gap-1 text-[11px] text-slate-300 hover:text-white transition-colors min-w-[64px]"
              >
                <span className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 transition-colors">
                  <ImagePlus className="w-4 h-4" />
                </span>
                <span>{isArabicLayout ? 'من المعرض' : 'Gallery'}</span>
              </button>

              <button
                type="button"
                disabled={!cameraReady || processingFile}
                onClick={handleCaptureFrame}
                className="w-16 h-16 rounded-full border-4 border-white/80 bg-teal-600 hover:bg-teal-500 disabled:opacity-40 flex items-center justify-center shadow-lg active:scale-95 transition-all"
                aria-label={isArabicLayout ? 'التقاط الصورة' : 'Capture photo'}
              >
                <Camera className="w-6 h-6 text-white" />
              </button>

              <button
                type="button"
                onClick={() =>
                  setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))
                }
                className="flex flex-col items-center gap-1 text-[11px] text-slate-300 hover:text-white transition-colors min-w-[64px]"
              >
                <span className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 transition-colors">
                  <SwitchCamera className="w-4 h-4" />
                </span>
                <span>{isArabicLayout ? 'تبديل' : 'Flip'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col overflow-y-auto custom-scrollbar">
            <div className="bg-black flex items-center justify-center p-3 max-h-[44dvh]">
              <img
                src={captured.dataUrl}
                alt="Captured medical photo"
                className="max-h-[40dvh] w-auto object-contain rounded-xl border border-slate-800"
              />
            </div>

            <div className="p-4 space-y-4 bg-slate-900">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-200">
                  {isArabicLayout
                    ? 'اختر نوع التحليل المطلوب (أو اتركه تلقائياً):'
                    : 'Choose analysis focus (or leave automatic):'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {VISION_MODES.map((mode) => {
                    const Icon = mode.icon;
                    const active = selectedMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setSelectedMode(mode.id)}
                        className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs text-start transition-colors ${
                          active
                            ? 'border-teal-500 bg-teal-950/70 text-teal-200 font-semibold'
                            : 'border-slate-800 bg-slate-800/60 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                        <span className="truncate">
                          {isArabicLayout ? mode.labelAr : mode.labelEn}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCaptured(null)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-700 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isArabicLayout ? 'إعادة التصوير' : 'Retake'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onAttachImage({
                      dataUrl: captured.dataUrl,
                      mimeType: captured.mimeType,
                      visionMode: selectedMode,
                    });
                    onClose();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors"
                >
                  <Check className="w-3.5 h-3.5 text-teal-400" />
                  <span>{isArabicLayout ? 'إضافة مع سؤال' : 'Attach & Add Note'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onSendImageImmediately({
                      dataUrl: captured.dataUrl,
                      mimeType: captured.mimeType,
                      visionMode: selectedMode,
                    });
                    onClose();
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-xs font-semibold text-white transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isArabicLayout ? 'تحليل وإجابة الآن' : 'Analyze Now'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

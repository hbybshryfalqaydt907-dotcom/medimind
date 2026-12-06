import { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  FileDown,
  Loader2,
  Mic,
  TrendingUp,
} from 'lucide-react';
import type { SpecialtyOption } from '../data/medicalDefaults';
import type { ChatSession, ExamResultItem } from '../types/chat';
import type { LectureItem } from '../types/lecture';

interface ReportsViewProps {
  chats: ChatSession[];
  lectures: LectureItem[];
  examResults: ExamResultItem[];
  specialties: SpecialtyOption[];
  isArabic: boolean;
  onOpenChat: (chatId: string) => void;
  onOpenQuestions: () => void;
  onOpenLectureRecorder: () => void;
}

export function ReportsView({
  chats,
  lectures,
  examResults,
  specialties,
  isArabic,
  onOpenChat,
  onOpenQuestions,
  onOpenLectureRecorder,
}: ReportsViewProps) {
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [exportErr, setExportErr] = useState<string | null>(null);

  const stats = useMemo(() => {
    const validChats = chats.filter((c) => c.messages.length > 0);
    const totalMessages = chats.reduce((acc, c) => acc + c.messages.length, 0);
    const avgScore =
      examResults.length > 0
        ? Math.round(
            examResults.reduce((acc, e) => acc + e.scorePercent, 0) / examResults.length
          )
        : null;
    const predictedScore =
      avgScore !== null
        ? Math.min(98, Math.round(avgScore * 0.85 + Math.min(15, validChats.length * 1.5)))
        : null;

    return {
      validChatsCount: validChats.length,
      totalMessages,
      lecturesCount: lectures.length,
      examsCount: examResults.length,
      avgScore,
      predictedScore,
    };
  }, [chats, lectures, examResults]);

  const exportableChats = useMemo(
    () =>
      [...chats]
        .filter((c) => c.messages.some((m) => m.role === 'assistant' && m.content.trim()))
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 8),
    [chats]
  );

  const handleExportChat = async (chat: ChatSession, kind: 'pdf' | 'docx') => {
    const key = `${chat.id}_${kind}`;
    if (exportingKey) return;
    setExportingKey(key);
    setExportErr(null);
    try {
      const { buildSessionExportMarkdown, exportToPdf, exportToWordDocx } = await import(
        '../utils/docExporter'
      );
      const specName =
        specialties.find((s) => s.id === chat.specialtyId)?.nameAr || chat.specialtyId;
      const md = buildSessionExportMarkdown({
        title: chat.title || 'ملخص دراسي',
        messages: chat.messages,
        errorPlaceholder: 'عذراً، حدث انقطاع مؤقت أثناء الاتصال. يرجى المحاولة مرة أخرى.',
      });
      const payload = {
        title: chat.title || 'MediMind Study Report',
        subtitle: `${specName} · ${new Date(chat.updatedAt).toLocaleDateString('ar-EG')}`,
        content: md,
        isArabic: chat.languageMode !== 'en',
        fileName: chat.title || 'medimind-report',
      };
      if (kind === 'pdf') {
        await exportToPdf(payload);
      } else {
        await exportToWordDocx(payload);
      }
    } catch {
      setExportErr('تعذر تصدير الملف حالياً.');
    } finally {
      setExportingKey(null);
    }
  };

  const handleExportLectureSummary = async (lec: LectureItem) => {
    const key = `lec_${lec.id}`;
    if (exportingKey) return;
    setExportingKey(key);
    setExportErr(null);
    try {
      const { exportToPdf } = await import('../utils/docExporter');
      const focusPart =
        lec.focusPoints && lec.focusPoints.length > 0
          ? `\n\n## نقاط ركز عليها الدكتور\n${lec.focusPoints
              .map((fp) => `- ${fp.topic} (${fp.reason})`)
              .join('\n')}`
          : '';
      const body =
        lec.summary ||
        lec.professorExplanation ||
        lec.segments.map((s) => `[${s.timeLabel}] ${s.speaker}: ${s.text}`).join('\n');
      await exportToPdf({
        title: `${lec.title} — ملخص مراجعة الساعة الأخيرة`,
        subtitle: lec.doctorName
          ? `د. ${lec.doctorName} · ${new Date(lec.createdAt).toLocaleDateString('ar-EG')}`
          : new Date(lec.createdAt).toLocaleDateString('ar-EG'),
        content: `${body}${focusPart}`,
        isArabic,
        fileName: `${lec.title}-summary`,
        singlePage: true,
      });
    } catch {
      setExportErr('تعذر تصدير ملخص المحاضرة.');
    } finally {
      setExportingKey(null);
    }
  };

  const examTypeLabel = (t: ExamResultItem['examType']) => {
    if (t === 'osce') return 'OSCE';
    if (t === 'viva') return 'Viva';
    if (t === 'written') return 'مقالي';
    if (t === 'lecture') return 'محاضرة';
    return 'MCQ';
  };

  return (
    <div
      dir={isArabic ? 'rtl' : 'ltr'}
      className="flex-1 min-w-0 min-h-0 overflow-y-auto custom-scrollbar bg-slate-50 dark:bg-[#070d19] px-3 sm:px-6 py-4 sm:py-6"
    >
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Header & Score Predictor Summary */}
        <section className="rounded-3xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-slate-900/80 backdrop-blur-md p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-teal-600 dark:text-teal-400" />
                <span>{isArabic ? 'التقارير وتوقع الدرجة (Score Predictor)' : 'Reports & Score Predictor'}</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isArabic
                  ? 'تحليل أدائك في الاختبارات وملفات PDF و Word الجاهزة للتحميل'
                  : 'Your exam readiness predictor and instant PDF/Word study exports'}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenQuestions}
              className="px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-bold transition-colors"
            >
              {isArabic ? 'ابدأ اختبار جديد' : 'New Exam'}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">توقع النتيجة</div>
              <div className="text-xl font-bold text-teal-600 dark:text-teal-400 font-mono-tabular mt-1 flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4" />
                <span>{stats.predictedScore !== null ? `${stats.predictedScore}%` : '—'}</span>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">معدل الاختبارات</div>
              <div className="text-xl font-bold text-slate-900 dark:text-white font-mono-tabular mt-1 flex items-center gap-1.5">
                <Award className="w-4 h-4 text-amber-500" />
                <span>{stats.avgScore !== null ? `${stats.avgScore}%` : '—'}</span>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">الاختبارات المكتملة</div>
              <div className="text-xl font-bold text-slate-900 dark:text-white font-mono-tabular mt-1">
                {stats.examsCount}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">الجلسات والمحاضرات</div>
              <div className="text-xl font-bold text-slate-900 dark:text-white font-mono-tabular mt-1">
                {stats.validChatsCount + stats.lecturesCount}
              </div>
            </div>
          </div>
        </section>

        {exportErr && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-2.5 text-xs text-rose-300">
            {exportErr}
          </div>
        )}

        {/* Recent Exam History */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-slate-900/80 p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {isArabic ? 'سجل الامتحانات والتقييمات' : 'Exam & Simulation History'}
          </h3>
          {examResults.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
              {isArabic
                ? 'لم تكمل أي امتحان بعد. جرّب تبويب الأسئلة أو محاكي OSCE و Viva ليظهر تقييمك وتوقع درجتك هنا.'
                : 'No completed exams yet. Try an MCQ exam, OSCE, or Viva session to see your score predictor.'}
            </p>
          ) : (
            <div className="space-y-2">
              {examResults.slice(0, 12).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {item.topic}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {examTypeLabel(item.examType)} · {item.correctCount}/{item.totalQuestions} ·{' '}
                      {new Date(item.createdAtMs).toLocaleDateString('ar-EG')}
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold font-mono-tabular shrink-0 ${
                      item.scorePercent >= 75
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                        : item.scorePercent >= 50
                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                          : 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                    }`}
                  >
                    {item.scorePercent}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Export Center: Chats & Lectures PDF/Word */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-slate-900/80 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              <span>{isArabic ? 'تصدير الشروحات (PDF / Word)' : 'Export Chat Study Guides'}</span>
            </h3>
            {exportableChats.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                لا توجد محادثات مكتملة للتصدير بعد.
              </p>
            ) : (
              <div className="space-y-2">
                {exportableChats.map((chat) => (
                  <div
                    key={chat.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-3"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenChat(chat.id)}
                      className="min-w-0 flex-1 text-start"
                    >
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate hover:text-teal-500">
                        {chat.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {chat.messages.length} رسالة
                      </div>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={exportingKey !== null}
                        onClick={() => handleExportChat(chat, 'pdf')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-[11px] font-bold"
                      >
                        {exportingKey === `${chat.id}_pdf` ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <FileDown className="w-3 h-3" />
                        )}
                        <span>PDF</span>
                      </button>
                      <button
                        type="button"
                        disabled={exportingKey !== null}
                        onClick={() => handleExportChat(chat, 'docx')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-600 disabled:opacity-50 text-white text-[11px] font-bold"
                      >
                        {exportingKey === `${chat.id}_docx` ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <FileDown className="w-3 h-3" />
                        )}
                        <span>Word</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-slate-900/80 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Mic className="w-4 h-4 text-rose-500" />
                <span>{isArabic ? 'ملخصات المحاضرات المسجلة' : 'Lecture Summary Exports'}</span>
              </h3>
              <button
                type="button"
                onClick={onOpenLectureRecorder}
                className="text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline"
              >
                فتح المسجل
              </button>
            </div>
            {lectures.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                لا توجد محاضرات مسجلة بعد.
              </p>
            ) : (
              <div className="space-y-2">
                {lectures.slice(0, 8).map((lec) => (
                  <div
                    key={lec.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {lec.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {lec.segments.length} مقطع · {new Date(lec.createdAt).toLocaleDateString('ar-EG')}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={exportingKey !== null}
                      onClick={() => handleExportLectureSummary(lec)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-600 disabled:opacity-50 text-white text-[11px] font-bold shrink-0"
                    >
                      {exportingKey === `lec_${lec.id}` ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <FileDown className="w-3 h-3" />
                      )}
                      <span>ملخص صفحة واحدة</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

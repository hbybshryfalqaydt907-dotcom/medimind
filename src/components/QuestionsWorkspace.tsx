import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock,
  GitBranch,
  HelpCircle,
  Loader2,
  MessageSquare,
  Mic,
  RefreshCw,
  Send,
  Sparkles,
  Stethoscope,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import type {
  LanguageMode,
  LevelOption,
  SpecialtyId,
  SpecialtyOption,
} from '../data/medicalDefaults';
import type { ExamResultItem, FileAttachmentMeta } from '../types/chat';
import { MessageRenderer } from './MessageRenderer';

interface McqQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  reference: string;
}

interface WrittenQuestion {
  question: string;
  modelAnswer: string;
  keyPoints: string[];
  reference: string;
}

interface WrittenEvalResult {
  scorePercent: number;
  feedback: string;
  missedPoints: string[];
}

interface OsceStation {
  title: string;
  setting: string;
  durationMinutes: number;
  patientVignette: string;
  vitals: string[];
  candidateTask: string;
  checklistItems: string[];
  keyQuestionsToAsk: string[];
  modelManagement: string;
  redFlags: string[];
  reference: string;
}

interface VivaStartData {
  topicTitle: string;
  examinerOpening: string;
  firstQuestion: string;
  expectedKeyPoints: string[];
  reference: string;
}

interface VivaTurn {
  role: 'examiner' | 'student';
  text: string;
  scorePercent?: number;
  feedback?: string;
}

interface QuestionsWorkspaceProps {
  specialty: SpecialtyOption | undefined;
  level: LevelOption | undefined;
  languageMode: LanguageMode;
  fileMeta: FileAttachmentMeta | null;
  topicSummary: string;
  hasMessages: boolean;
  hasLectures: boolean;
  examResults: ExamResultItem[];
  onSaveExamResult: (result: ExamResultItem) => void;
  onOpenLectureRecorder: () => void;
  onAskQuestionPromptInChat: (prompt: string) => void;
}

type ExamSubTab = 'mcq_written' | 'osce' | 'viva' | 'predictor';

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function QuestionsWorkspace({
  specialty,
  level,
  languageMode,
  fileMeta,
  topicSummary,
  hasMessages,
  hasLectures,
  examResults,
  onSaveExamResult,
  onOpenLectureRecorder,
  onAskQuestionPromptInChat,
}: QuestionsWorkspaceProps) {
  const [subTab, setSubTab] = useState<ExamSubTab>('mcq_written');
  const [customTopic, setCustomTopic] = useState('');
  const isArabic = languageMode !== 'en';
  const specId = (specialty?.id || 'medicine') as SpecialtyId;

  // 1. MCQ + Written + Exam Mode Timer
  const [examTimerEnabled, setExamTimerEnabled] = useState(true);
  const [examMinutes, setExamMinutes] = useState(10);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [timerExpired, setTimerExpired] = useState(false);

  const [quizLoading, setQuizLoading] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [mcqs, setMcqs] = useState<McqQuestion[]>([]);
  const [mcqAnswers, setMcqAnswers] = useState<Record<number, number>>({});
  const [writtenQs, setWrittenQs] = useState<WrittenQuestion[]>([]);
  const [writtenDrafts, setWrittenDrafts] = useState<Record<number, string>>({});
  const [writtenEvals, setWrittenEvals] = useState<Record<number, WrittenEvalResult>>({});
  const [evaluatingWrittenIdx, setEvaluatingWrittenIdx] = useState<number | null>(null);
  const [savedMcqBatch, setSavedMcqBatch] = useState(false);

  // "ما فهمت هاي النقطة" per-question re-explanation state
  const [reexplainOpenKey, setReexplainOpenKey] = useState<string | null>(null);
  const [reexplainLoadingKey, setReexplainLoadingKey] = useState<string | null>(null);
  const [reexplainContent, setReexplainContent] = useState<Record<string, string>>({});

  // 2. OSCE Simulator state
  const [osceLoading, setOsceLoading] = useState(false);
  const [osceError, setOsceError] = useState<string | null>(null);
  const [osceStation, setOsceStation] = useState<OsceStation | null>(null);
  const [osceSecLeft, setOsceSecLeft] = useState<number | null>(null);
  const [osceChecked, setOsceChecked] = useState<Record<number, boolean>>({});
  const [osceAnswer, setOsceAnswer] = useState('');
  const [osceEval, setOsceEval] = useState<WrittenEvalResult | null>(null);
  const [osceEvaluating, setOsceEvaluating] = useState(false);

  // 3. Viva Oral Simulator state
  const [vivaLoading, setVivaLoading] = useState(false);
  const [vivaError, setVivaError] = useState<string | null>(null);
  const [vivaInfo, setVivaInfo] = useState<VivaStartData | null>(null);
  const [vivaTurns, setVivaTurns] = useState<VivaTurn[]>([]);
  const [vivaInput, setVivaInput] = useState('');
  const [vivaSending, setVivaSending] = useState(false);
  const [vivaCompleted, setVivaCompleted] = useState(false);

  // Countdown tick for MCQ Exam Mode
  useEffect(() => {
    if (remainingSec === null || remainingSec <= 0) return;
    const t = setInterval(() => {
      setRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          setTimerExpired(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [remainingSec]);

  // Countdown tick for OSCE station
  useEffect(() => {
    if (osceSecLeft === null || osceSecLeft <= 0) return;
    const t = setInterval(() => {
      setOsceSecLeft((prev) => (prev === null ? null : Math.max(0, prev - 1)));
    }, 1000);
    return () => clearInterval(t);
  }, [osceSecLeft]);

  const effectiveTopicSummary = () =>
    customTopic.trim() ||
    topicSummary ||
    `${specialty?.nameAr || 'الطب البشري'} - ${level?.nameAr || 'سنة ثانية'}`;

  // Save MCQ exam result automatically once all MCQs answered
  useEffect(() => {
    if (
      mcqs.length > 0 &&
      !savedMcqBatch &&
      Object.keys(mcqAnswers).length === mcqs.length
    ) {
      const correctCount = mcqs.filter((q, idx) => mcqAnswers[idx] === q.correctIndex).length;
      const scorePercent = Math.round((correctCount / mcqs.length) * 100);
      setSavedMcqBatch(true);
      onSaveExamResult({
        id: `exam_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        examType: 'mcq',
        topic: customTopic.trim() || fileMeta?.name || specialty?.nameAr || 'اختبار سريري',
        specialtyId: specId,
        scorePercent,
        totalQuestions: mcqs.length,
        correctCount,
        createdAtMs: Date.now(),
      });
    }
  }, [mcqs, mcqAnswers, savedMcqBatch, customTopic, fileMeta?.name, specialty?.nameAr, specId, onSaveExamResult]);

  const handleGenerateMixedExam = async () => {
    setQuizLoading(true);
    setQuizError(null);
    setMcqAnswers({});
    setWrittenDrafts({});
    setWrittenEvals({});
    setSavedMcqBatch(false);
    setTimerExpired(false);
    setReexplainOpenKey(null);
    setReexplainContent({});

    try {
      const res = await fetch('/api/exam/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'mcq_written',
          topicSummary: effectiveTopicSummary(),
          specialtyId: specId,
          levelId: level?.id || 'year2',
          languageMode,
          pdfId: fileMeta?.pdfId,
          mcqCount: 5,
          writtenCount: 2,
        }),
      });
      const data = (await res.json()) as {
        mcqs?: McqQuestion[];
        written?: WrittenQuestion[];
        error?: string;
      };
      if (!res.ok || (!data.mcqs?.length && !data.written?.length)) {
        throw new Error(data.error || 'تعذر توليد الامتحان');
      }
      setMcqs(data.mcqs || []);
      setWrittenQs(data.written || []);
      setRemainingSec(examTimerEnabled ? examMinutes * 60 : null);
    } catch (err) {
      setQuizError(err instanceof Error ? err.message : 'تعذر توليد الامتحان');
    } finally {
      setQuizLoading(false);
    }
  };

  const handleEvaluateWritten = async (idx: number) => {
    const q = writtenQs[idx];
    const draft = (writtenDrafts[idx] || '').trim();
    if (!q || !draft || evaluatingWrittenIdx !== null) return;
    setEvaluatingWrittenIdx(idx);
    try {
      const res = await fetch('/api/exam/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'written',
          questionOrPrompt: q.question,
          expectedGuidance: `${q.modelAnswer}\nKey points: ${(q.keyPoints || []).join(', ')}`,
          studentAnswer: draft,
          specialtyId: specId,
          levelId: level?.id || 'year2',
          languageMode,
        }),
      });
      const data = (await res.json()) as WrittenEvalResult & { error?: string };
      if (!res.ok || typeof data.scorePercent !== 'number') {
        throw new Error(data.error || 'تعذر تقييم الإجابة');
      }
      setWrittenEvals((prev) => ({ ...prev, [idx]: data }));
      onSaveExamResult({
        id: `exam_w_${Date.now()}_${idx}`,
        examType: 'written',
        topic: q.question.slice(0, 70),
        specialtyId: specId,
        scorePercent: data.scorePercent,
        totalQuestions: 1,
        correctCount: data.scorePercent >= 60 ? 1 : 0,
        createdAtMs: Date.now(),
      });
    } catch (err) {
      setQuizError(err instanceof Error ? err.message : 'تعذر تقييم الإجابة');
    } finally {
      setEvaluatingWrittenIdx(null);
    }
  };

  const handleReexplainPoint = async (
    key: string,
    questionText: string,
    explanationText: string,
    method: 'story' | 'diagram' | 'patient_case'
  ) => {
    setReexplainLoadingKey(key);
    try {
      const res = await fetch('/api/exam/reexplain-point', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: questionText,
          explanation: explanationText,
          method,
          specialtyId: specId,
          levelId: level?.id || 'year2',
          languageMode,
        }),
      });
      const data = (await res.json()) as { explanation?: string; error?: string };
      if (!res.ok || !data.explanation) {
        throw new Error(data.error || 'تعذر إعادة الشرح');
      }
      setReexplainContent((prev) => ({ ...prev, [key]: data.explanation! }));
    } catch (err) {
      setReexplainContent((prev) => ({
        ...prev,
        [key]: err instanceof Error ? err.message : 'تعذر إعادة الشرح حالياً.',
      }));
    } finally {
      setReexplainLoadingKey(null);
    }
  };

  const handleStartOsce = async () => {
    setOsceLoading(true);
    setOsceError(null);
    setOsceStation(null);
    setOsceChecked({});
    setOsceAnswer('');
    setOsceEval(null);
    try {
      const res = await fetch('/api/exam/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'osce',
          topicSummary: effectiveTopicSummary(),
          specialtyId: specId,
          levelId: level?.id || 'year2',
          languageMode,
          pdfId: fileMeta?.pdfId,
        }),
      });
      const data = (await res.json()) as { station?: OsceStation; error?: string };
      if (!res.ok || !data.station) {
        throw new Error(data.error || 'تعذر إنشاء محطة OSCE');
      }
      setOsceStation(data.station);
      setOsceSecLeft(Math.max(5, Math.min(15, data.station.durationMinutes || 8)) * 60);
    } catch (err) {
      setOsceError(err instanceof Error ? err.message : 'تعذر إنشاء محطة OSCE');
    } finally {
      setOsceLoading(false);
    }
  };

  const handleEvaluateOsce = async () => {
    if (!osceStation || !osceAnswer.trim() || osceEvaluating) return;
    setOsceEvaluating(true);
    setOsceError(null);
    try {
      const checkedCount = Object.values(osceChecked).filter(Boolean).length;
      const res = await fetch('/api/exam/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'osce',
          questionOrPrompt: `${osceStation.title}\nTask: ${osceStation.candidateTask}`,
          expectedGuidance: `Checklist (${checkedCount}/${osceStation.checklistItems.length} self-checked): ${osceStation.checklistItems.join('; ')}\nModel Management: ${osceStation.modelManagement}`,
          studentAnswer: osceAnswer.trim(),
          specialtyId: specId,
          levelId: level?.id || 'year2',
          languageMode,
        }),
      });
      const data = (await res.json()) as WrittenEvalResult & { error?: string };
      if (!res.ok || typeof data.scorePercent !== 'number') {
        throw new Error(data.error || 'تعذر تقييم محطة OSCE');
      }
      setOsceEval(data);
      onSaveExamResult({
        id: `osce_${Date.now()}`,
        examType: 'osce',
        topic: osceStation.title.slice(0, 70),
        specialtyId: specId,
        scorePercent: data.scorePercent,
        totalQuestions: osceStation.checklistItems.length || 5,
        correctCount: Math.round(
          ((osceStation.checklistItems.length || 5) * data.scorePercent) / 100
        ),
        createdAtMs: Date.now(),
      });
    } catch (err) {
      setOsceError(err instanceof Error ? err.message : 'تعذر تقييم محطة OSCE');
    } finally {
      setOsceEvaluating(false);
    }
  };

  const handleStartViva = async () => {
    setVivaLoading(true);
    setVivaError(null);
    setVivaInfo(null);
    setVivaTurns([]);
    setVivaInput('');
    setVivaCompleted(false);
    try {
      const res = await fetch('/api/exam/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'viva',
          topicSummary: effectiveTopicSummary(),
          specialtyId: specId,
          levelId: level?.id || 'year2',
          languageMode,
          pdfId: fileMeta?.pdfId,
        }),
      });
      const data = (await res.json()) as { viva?: VivaStartData; error?: string };
      if (!res.ok || !data.viva) {
        throw new Error(data.error || 'تعذر بدء امتحان Viva');
      }
      setVivaInfo(data.viva);
      setVivaTurns([
        {
          role: 'examiner',
          text: `${data.viva.examinerOpening}\n\nالسؤال الأول: ${data.viva.firstQuestion}`,
        },
      ]);
    } catch (err) {
      setVivaError(err instanceof Error ? err.message : 'تعذر بدء امتحان Viva');
    } finally {
      setVivaLoading(false);
    }
  };

  const handleSendVivaAnswer = async () => {
    if (!vivaInfo || !vivaInput.trim() || vivaSending || vivaCompleted) return;
    const answerText = vivaInput.trim();
    setVivaInput('');
    const updatedTurns: VivaTurn[] = [...vivaTurns, { role: 'student', text: answerText }];
    setVivaTurns(updatedTurns);
    setVivaSending(true);
    setVivaError(null);
    const studentTurnNum = updatedTurns.filter((t) => t.role === 'student').length;

    try {
      const res = await fetch('/api/exam/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'viva',
          questionOrPrompt: updatedTurns
            .filter((t) => t.role === 'examiner')
            .slice(-1)[0]?.text,
          expectedGuidance: vivaInfo.expectedKeyPoints.join('; '),
          studentAnswer: answerText,
          history: updatedTurns.map((t) => ({ role: t.role, text: t.text })),
          turnNumber: studentTurnNum,
          specialtyId: specId,
          levelId: level?.id || 'year2',
          languageMode,
        }),
      });
      const data = (await res.json()) as {
        scorePercent?: number;
        feedback?: string;
        nextQuestion?: string;
        isCompleted?: boolean;
        error?: string;
      };
      if (!res.ok || typeof data.scorePercent !== 'number') {
        throw new Error(data.error || 'تعذر تقييم إجابة Viva');
      }

      const examinerReply = data.isCompleted
        ? `${data.feedback || ''}\n\nانتهت جلسة الـ Viva بنجاح!`
        : `${data.feedback || ''}\n\nالسؤال التالي: ${data.nextQuestion || ''}`;

      const nextList: VivaTurn[] = [
        ...updatedTurns,
        {
          role: 'examiner',
          text: examinerReply,
          scorePercent: data.scorePercent,
          feedback: data.feedback,
        },
      ];
      setVivaTurns(nextList);

      if (data.isCompleted) {
        setVivaCompleted(true);
        const scores = nextList
          .filter((t) => typeof t.scorePercent === 'number')
          .map((t) => t.scorePercent as number);
        const avg =
          scores.length > 0
            ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
            : data.scorePercent;
        onSaveExamResult({
          id: `viva_${Date.now()}`,
          examType: 'viva',
          topic: vivaInfo.topicTitle.slice(0, 70),
          specialtyId: specId,
          scorePercent: avg,
          totalQuestions: scores.length || 1,
          correctCount: scores.filter((s) => s >= 60).length,
          createdAtMs: Date.now(),
        });
      }
    } catch (err) {
      setVivaError(err instanceof Error ? err.message : 'تعذر تقييم الإجابة');
    } finally {
      setVivaSending(false);
    }
  };

  const predictorStats = useMemo(() => {
    const count = examResults.length;
    const avg =
      count > 0
        ? Math.round(examResults.reduce((acc, r) => acc + r.scorePercent, 0) / count)
        : null;
    const byType = (type: ExamResultItem['examType']) => {
      const items = examResults.filter((r) => r.examType === type);
      if (!items.length) return null;
      return Math.round(items.reduce((a, b) => a + b.scorePercent, 0) / items.length);
    };
    return {
      count,
      avg,
      predicted: avg !== null ? Math.min(99, Math.round(avg * 0.9 + Math.min(10, count * 1.2))) : null,
      mcqAvg: byType('mcq'),
      writtenAvg: byType('written'),
      osceAvg: byType('osce'),
      vivaAvg: byType('viva'),
      weakTopics: examResults.filter((r) => r.scorePercent < 65).slice(0, 4),
    };
  }, [examResults]);

  const renderReexplainBlock = (key: string, questionText: string, explanationText: string) => {
    const isOpen = reexplainOpenKey === key;
    const isLoading = reexplainLoadingKey === key;
    const answerText = reexplainContent[key];

    return (
      <div className="pt-2">
        <button
          type="button"
          onClick={() => setReexplainOpenKey(isOpen ? null : key)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-400/50 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-semibold transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>ما فهمت هاي النقطة</span>
        </button>

        {isOpen && (
          <div className="mt-2.5 rounded-xl border border-teal-500/30 bg-slate-50 dark:bg-slate-950/70 p-3.5 space-y-3">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              اختر طريقة جديدة أشرحلك بها هذه النقطة من الصفر:
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={isLoading}
                onClick={() =>
                  handleReexplainPoint(key, questionText, explanationText, 'story')
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-600 disabled:opacity-50 text-white text-xs font-semibold"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>قصة وتشبيه بسيط</span>
              </button>
              <button
                type="button"
                disabled={isLoading}
                onClick={() =>
                  handleReexplainPoint(key, questionText, explanationText, 'diagram')
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-600 disabled:opacity-50 text-white text-xs font-semibold"
              >
                <GitBranch className="w-3.5 h-3.5" />
                <span>رسمة توضيحية</span>
              </button>
              <button
                type="button"
                disabled={isLoading}
                onClick={() =>
                  handleReexplainPoint(key, questionText, explanationText, 'patient_case')
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-semibold"
              >
                <Stethoscope className="w-3.5 h-3.5" />
                <span>حالة مريض واقعية</span>
              </button>
            </div>

            {isLoading && (
              <div className="flex items-center gap-2 text-xs text-teal-600 dark:text-teal-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جاري إعادة الشرح من الصفر بطريقة جديدة...</span>
              </div>
            )}

            {answerText && !isLoading && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                <MessageRenderer
                  content={answerText}
                  isArabicLayout={isArabic}
                />
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      dir="rtl"
      className="flex-1 min-w-0 min-h-0 flex flex-col bg-slate-50 dark:bg-[#070d19] overflow-hidden"
    >
      <header className="h-11 shrink-0 px-3 sm:px-5 border-b border-slate-200 dark:border-slate-800/90 bg-white dark:bg-slate-900/90 flex items-center gap-2">
        <HelpCircle className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
        <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
          بنك الأسئلة، OSCE، Viva وتوقع الدرجة ({specialty?.nameAr || 'الطب البشري'})
        </h2>
      </header>

      {/* Sub-navigation bar */}
      <div className="shrink-0 px-3 sm:px-5 py-2 border-b border-slate-200 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/60 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {(
          [
            { id: 'mcq_written' as const, label: 'MCQ + مقالي + مؤقت', icon: ClipboardList },
            { id: 'osce' as const, label: 'محاكي OSCE', icon: Stethoscope },
            { id: 'viva' as const, label: 'محاكي Viva الشفوي', icon: MessageSquare },
            { id: 'predictor' as const, label: 'توقع الدرجة', icon: TrendingUp },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                active
                  ? 'bg-teal-700 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="max-w-4xl mx-auto space-y-5">
          {/* Shared Topic Bar for Generators */}
          {subTab !== 'predictor' && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-slate-900/80 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {fileMeta
                    ? `مصدر الأسئلة: ملفك المرفق (${fileMeta.name}) أو اكتب موضوعاً محدداً:`
                    : hasMessages
                      ? 'مصدر الأسئلة: موضوع محادثتك الحالية أو اكتب موضوعاً جديداً:'
                      : 'اكتب الموضوع الطبي الذي تريد التدرب عليه:'}
                </div>
                {hasLectures && (
                  <button
                    type="button"
                    onClick={onOpenLectureRecorder}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-300 text-[11px] font-semibold"
                  >
                    <Mic className="w-3 h-3" />
                    <span>أسئلة من محاضراتي</span>
                  </button>
                )}
              </div>

              <input
                type="text"
                value={customTopic}
                onChange={(e) => setCustomTopic(e.target.value)}
                placeholder="مثال: فشل القلب الاحتقاني، المضادات الحيوية، غازات الدم ABG، ألم الصدر الحاد..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-teal-500"
              />
            </div>
          )}

          {/* SUB-TAB 1: MCQ + WRITTEN + TIMER */}
          {subTab === 'mcq_written' && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-slate-900/80 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={examTimerEnabled}
                      onChange={(e) => setExamTimerEnabled(e.target.checked)}
                      className="rounded border-slate-400 text-teal-600 focus:ring-teal-500"
                    />
                    <Clock className="w-4 h-4 text-teal-500" />
                    <span>وضع الامتحان (مؤقت)</span>
                  </label>
                  {examTimerEnabled && (
                    <select
                      value={examMinutes}
                      onChange={(e) => setExamMinutes(Number(e.target.value))}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1 text-xs font-mono-tabular text-slate-800 dark:text-slate-200"
                    >
                      <option value={5}>5 دقائق</option>
                      <option value={10}>10 دقائق</option>
                      <option value={15}>15 دقيقة</option>
                    </select>
                  )}
                  {remainingSec !== null && (
                    <span
                      className={`px-3 py-1 rounded-lg font-mono-tabular text-xs font-bold ${
                        remainingSec <= 60
                          ? 'bg-rose-500/20 text-rose-500'
                          : 'bg-teal-500/15 text-teal-500'
                      }`}
                    >
                      الوقت المتبقي: {formatClock(remainingSec)}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={quizLoading}
                  onClick={handleGenerateMixedExam}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-50 text-white text-xs font-bold transition-colors"
                >
                  {quizLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>توليد امتحان (5 MCQ + 2 مقالي)</span>
                </button>
              </div>

              {timerExpired && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-600 dark:text-amber-300">
                  انتهى وقت الامتحان المحدد! يمكنك استعراض الحلول والشرح وتقييم إجاباتك أدناه.
                </div>
              )}

              {quizError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-2.5 text-xs text-rose-300">
                  {quizError}
                </div>
              )}

              {mcqs.length > 0 && (
                <div className="space-y-3 pt-2">
                  {Object.keys(mcqAnswers).length === mcqs.length && (
                    <div className="rounded-xl border border-teal-500/40 bg-teal-500/10 px-4 py-2.5 text-xs font-bold text-teal-700 dark:text-teal-300 font-mono-tabular">
                      نتيجة الاختيار من متعدد:{' '}
                      {mcqs.filter((q, idx) => mcqAnswers[idx] === q.correctIndex).length} /{' '}
                      {mcqs.length} (تم حفظ النتيجة في توقع الدرجة ✓)
                    </div>
                  )}

                  {mcqs.map((q, qIdx) => {
                    const chosen = mcqAnswers[qIdx];
                    const answered = chosen !== undefined;
                    return (
                      <div
                        key={qIdx}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5"
                      >
                        <div className="text-sm font-semibold text-slate-900 dark:text-white leading-relaxed">
                          {qIdx + 1}. {q.question}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {q.options.map((opt, oIdx) => {
                            const isCorrectOpt = oIdx === q.correctIndex;
                            const isChosenOpt = chosen === oIdx;
                            let cls =
                              'border-slate-200 dark:border-slate-700 hover:border-teal-500 text-slate-700 dark:text-slate-200';
                            if (answered) {
                              if (isCorrectOpt) {
                                cls =
                                  'border-emerald-500 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 font-semibold';
                              } else if (isChosenOpt) {
                                cls =
                                  'border-rose-500 bg-rose-500/15 text-rose-800 dark:text-rose-200';
                              } else {
                                cls = 'border-slate-200 dark:border-slate-800 opacity-60';
                              }
                            }
                            return (
                              <button
                                key={oIdx}
                                type="button"
                                disabled={answered}
                                onClick={() =>
                                  setMcqAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))
                                }
                                className={`text-start px-3 py-2 rounded-lg border text-xs transition-colors flex items-center justify-between gap-2 ${cls}`}
                              >
                                <span>{opt}</span>
                                {answered && isCorrectOpt && (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                )}
                                {answered && isChosenOpt && !isCorrectOpt && (
                                  <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                        {answered && (
                          <div className="pt-2 text-xs text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800 space-y-1">
                            <div>{q.explanation}</div>
                            {q.reference && (
                              <div className="text-[11px] text-teal-600 dark:text-teal-400">
                                المرجع: {q.reference}
                              </div>
                            )}
                          </div>
                        )}
                        {renderReexplainBlock(
                          `mcq_${qIdx}`,
                          q.question,
                          q.explanation
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {writtenQs.length > 0 && (
                <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    الأسئلة المقالية والتعليل السريري
                  </h3>
                  {writtenQs.map((wq, wIdx) => {
                    const evalRes = writtenEvals[wIdx];
                    return (
                      <div
                        key={wIdx}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                      >
                        <div className="text-sm font-semibold text-slate-900 dark:text-white">
                          سؤال مقالي {wIdx + 1}: {wq.question}
                        </div>
                        <textarea
                          rows={3}
                          value={writtenDrafts[wIdx] || ''}
                          onChange={(e) =>
                            setWrittenDrafts((prev) => ({ ...prev, [wIdx]: e.target.value }))
                          }
                          placeholder="اكتب إجابتك السريرية هنا ليقوم البروفيسور بتقييمها وإعطائك الدرجة..."
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 p-3 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-teal-500"
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={
                              evaluatingWrittenIdx === wIdx || !(writtenDrafts[wIdx] || '').trim()
                            }
                            onClick={() => handleEvaluateWritten(wIdx)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-40 text-white text-xs font-bold"
                          >
                            {evaluatingWrittenIdx === wIdx ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Send className="w-3.5 h-3.5" />
                            )}
                            <span>تقييم الإجابة</span>
                          </button>
                        </div>

                        {evalRes && (
                          <div className="rounded-xl border border-teal-500/35 bg-teal-500/10 p-3 space-y-2 text-xs">
                            <div className="font-bold text-teal-700 dark:text-teal-300 font-mono-tabular">
                              الدرجة: {evalRes.scorePercent}%
                            </div>
                            <div className="text-slate-700 dark:text-slate-200 leading-relaxed">
                              {evalRes.feedback}
                            </div>
                            {evalRes.missedPoints?.length > 0 && (
                              <ul className="list-disc list-inside text-[11px] text-amber-700 dark:text-amber-300">
                                {evalRes.missedPoints.map((mp, i) => (
                                  <li key={i}>{mp}</li>
                                ))}
                              </ul>
                            )}
                            <div className="pt-1.5 border-t border-teal-500/20 text-[11px] text-slate-600 dark:text-slate-300">
                              الإجابة النموذجية: {wq.modelAnswer}
                            </div>
                          </div>
                        )}

                        {renderReexplainBlock(
                          `written_${wIdx}`,
                          wq.question,
                          wq.modelAnswer
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* SUB-TAB 2: OSCE SIMULATOR */}
          {subTab === 'osce' && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-slate-900/80 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Stethoscope className="w-4 h-4 text-teal-500" />
                    <span>محاكي محطات الـ OSCE السريرية</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    محطة سريرية مؤقتة بقائمة فحص (Checklist) وتقييم فوري لخطتك السريرية
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {osceSecLeft !== null && (
                    <span className="px-3 py-1.5 rounded-xl bg-teal-500/15 text-teal-500 font-mono-tabular text-xs font-bold">
                      {formatClock(osceSecLeft)}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={osceLoading}
                    onClick={handleStartOsce}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-50 text-white text-xs font-bold"
                  >
                    {osceLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Activity className="w-4 h-4" />
                    )}
                    <span>{osceStation ? 'محطة OSCE جديدة' : 'ابدأ محطة OSCE'}</span>
                  </button>
                </div>
              </div>

              {osceError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-2.5 text-xs text-rose-300">
                  {osceError}
                </div>
              )}

              {osceStation && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                        {osceStation.title}
                      </h4>
                      <span className="text-[11px] font-semibold text-teal-600 dark:text-teal-400">
                        {osceStation.setting}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                      {osceStation.patientVignette}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {osceStation.vitals.map((v, i) => (
                        <span
                          key={i}
                          className="px-2.5 py-1 rounded-lg bg-slate-200/80 dark:bg-slate-800 text-[11px] font-mono-tabular text-slate-800 dark:text-slate-200"
                        >
                          {v}
                        </span>
                      ))}
                    </div>
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-xs font-bold text-teal-700 dark:text-teal-300">
                      المطلوب منك: {osceStation.candidateTask}
                    </div>
                  </div>

                  {/* Checklist */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      قائمة التقييم السريري (OSCE Checklist):
                    </div>
                    {osceStation.checklistItems.map((item, idx) => (
                      <label
                        key={idx}
                        className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer py-1"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(osceChecked[idx])}
                          onChange={(e) =>
                            setOsceChecked((prev) => ({
                              ...prev,
                              [idx]: e.target.checked,
                            }))
                          }
                          className="mt-0.5 rounded border-slate-400 text-teal-600"
                        />
                        <span>{item}</span>
                      </label>
                    ))}
                  </div>

                  <textarea
                    rows={4}
                    value={osceAnswer}
                    onChange={(e) => setOsceAnswer(e.target.value)}
                    placeholder="اكتب أسئلتك للمريض، الفحص السريري المطلوب، التشخيص التفريقي، وخطة التدبير الأولية..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 p-3 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-teal-500"
                  />

                  <button
                    type="button"
                    disabled={osceEvaluating || !osceAnswer.trim()}
                    onClick={handleEvaluateOsce}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-40 text-white text-xs font-bold"
                  >
                    {osceEvaluating ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span>تقييم أدائي في المحطة</span>
                  </button>

                  {osceEval && (
                    <div className="rounded-2xl border border-teal-500/40 bg-teal-500/10 p-4 space-y-2.5 text-xs">
                      <div className="text-sm font-bold text-teal-700 dark:text-teal-300 font-mono-tabular">
                        درجة OSCE: {osceEval.scorePercent}%
                      </div>
                      <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                        {osceEval.feedback}
                      </p>
                      <div className="pt-2 border-t border-teal-500/20">
                        <div className="font-bold text-slate-900 dark:text-white mb-1">
                          التدبير النموذجي:
                        </div>
                        <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                          {osceStation.modelManagement}
                        </p>
                      </div>
                      {osceStation.redFlags?.length > 0 && (
                        <div className="text-rose-600 dark:text-rose-300">
                          علامات الخطر: {osceStation.redFlags.join(' · ')}
                        </div>
                      )}
                      {renderReexplainBlock(
                        'osce_station',
                        osceStation.title,
                        osceStation.modelManagement
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* SUB-TAB 3: VIVA ORAL EXAM SIMULATOR */}
          {subTab === 'viva' && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-slate-900/80 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-teal-500" />
                    <span>محاكي امتحان الـ Viva الشفوي</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    ممتحن جامعي يسألك 4 أسئلة متدرجة ويقيم إجابتك الفورية مع الدرجة النهائية
                  </p>
                </div>
                <button
                  type="button"
                  disabled={vivaLoading}
                  onClick={handleStartViva}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-50 text-white text-xs font-bold"
                >
                  {vivaLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>{vivaInfo ? 'جلسة Viva جديدة' : 'ابدأ امتحان Viva'}</span>
                </button>
              </div>

              {vivaError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-2.5 text-xs text-rose-300">
                  {vivaError}
                </div>
              )}

              {vivaTurns.length > 0 && (
                <div className="space-y-3">
                  {vivaTurns.map((t, i) => (
                    <div
                      key={i}
                      className={`rounded-2xl p-3.5 text-xs leading-relaxed ${
                        t.role === 'examiner'
                          ? 'bg-slate-100 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100'
                          : 'bg-teal-700 text-white ms-8'
                      }`}
                    >
                      {typeof t.scorePercent === 'number' && (
                        <div className="mb-1 text-[11px] font-bold text-teal-600 dark:text-teal-400 font-mono-tabular">
                          تقييم الإجابة: {t.scorePercent}%
                        </div>
                      )}
                      <div className="whitespace-pre-wrap">{t.text}</div>
                    </div>
                  ))}

                  {!vivaCompleted && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleSendVivaAnswer();
                      }}
                      className="flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={vivaInput}
                        disabled={vivaSending}
                        onChange={(e) => setVivaInput(e.target.value)}
                        placeholder="اكتب إجابتك للممتحن هنا..."
                        className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-teal-500"
                      />
                      <button
                        type="submit"
                        disabled={vivaSending || !vivaInput.trim()}
                        className="px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        {vivaSending ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>إجابة</span>
                      </button>
                    </form>
                  )}
                </div>
              )}
            </section>
          )}

          {/* SUB-TAB 4: SCORE PREDICTOR */}
          {subTab === 'predictor' && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-slate-900/80 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-teal-500" />
                    <span>توقع الدرجة (Score Predictor)</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    يعتمد على نتائجك المسجلة في اختبارات MCQ والمقالي و OSCE و Viva
                  </p>
                </div>
                <div className="px-4 py-2 rounded-2xl bg-teal-500/15 border border-teal-500/35 text-center">
                  <div className="text-[10px] text-teal-600 dark:text-teal-300">التوقع الحالي</div>
                  <div className="text-xl font-bold text-teal-600 dark:text-teal-300 font-mono-tabular">
                    {predictorStats.predicted !== null ? `${predictorStats.predicted}%` : '—'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: 'معدل MCQ', val: predictorStats.mcqAvg },
                  { label: 'معدل المقالي', val: predictorStats.writtenAvg },
                  { label: 'معدل OSCE', val: predictorStats.osceAvg },
                  { label: 'معدل Viva', val: predictorStats.vivaAvg },
                ].map((box) => (
                  <div
                    key={box.label}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 text-center"
                  >
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {box.label}
                    </div>
                    <div className="text-base font-bold text-slate-900 dark:text-white font-mono-tabular mt-1 flex items-center justify-center gap-1">
                      <Award className="w-3.5 h-3.5 text-teal-500" />
                      <span>{box.val !== null ? `${box.val}%` : '—'}</span>
                    </div>
                  </div>
                ))}
              </div>

              {predictorStats.weakTopics.length > 0 && (
                <div className="space-y-2 pt-2">
                  <div className="text-xs font-bold text-amber-600 dark:text-amber-300">
                    مواضيع يُنصح بمراجعتها لرفع توقع درجتك:
                  </div>
                  <div className="space-y-1.5">
                    {predictorStats.weakTopics.map((w) => (
                      <div
                        key={w.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs"
                      >
                        <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
                          {w.topic} ({w.scorePercent}%)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onAskQuestionPromptInChat(
                              `راجع معي موضوع "${w.topic}" بطريقة مبسطة جداً لأنني أريد تقوية أدائي فيه للامتحان.`
                            )
                          }
                          className="px-2.5 py-1 rounded-lg bg-teal-700 hover:bg-teal-600 text-white text-[11px] font-bold shrink-0"
                        >
                          راجع الموضوع الآن
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Classic Quick Case Prompts */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              {
                title: 'تدريب USMLE / امتحانات سريرية (5 أسئلة)',
                desc: 'حالات مرضية متكاملة مع تحليل كل خيار خاطئ وصحيح',
                prompt: `أعطني 5 أسئلة امتحانية سريرية بنظام USMLE في تخصص ${specialty?.nameAr || 'الطب'} لمستوى ${level?.nameAr || 'سنة ثانية'} مع الحل التفصيلي.`,
              },
              {
                title: 'حالة طوارئ تفاعلية (Case Study)',
                desc: 'مريض يدخل الطوارئ بأعراض حادة — كيف تشخص وتعالج؟',
                prompt: `اطرح علي حالة مريض حقيقية خطوة بخطوة في تخصص ${specialty?.nameAr || 'الطب'} لنحللها معاً.`,
              },
            ].map((item) => (
              <button
                key={item.title}
                type="button"
                onClick={() => onAskQuestionPromptInChat(item.prompt)}
                className="text-start rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-4 hover:border-teal-500 transition-colors flex items-start gap-3"
              >
                <Stethoscope className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    {item.title}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    {item.desc}
                  </div>
                </div>
              </button>
            ))}
          </section>
        </div>
      </div>
    </div>
  );
}

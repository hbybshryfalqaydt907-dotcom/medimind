import React, { useState } from 'react';
import {
  ArrowUpLeft,
  Camera,
  ClipboardCheck,
  FileDown,
  FileText,
  Headphones,
  Library,
  Mic,
  Search,
  Sparkles,
  Stethoscope,
} from 'lucide-react';
import type { LevelOption, SpecialtyOption } from '../data/medicalDefaults';

interface HomeViewProps {
  displayName: string;
  specialty: SpecialtyOption | undefined;
  level: LevelOption | undefined;
  chatsCount: number;
  lecturesCount: number;
  examsAvgPercent: number | null;
  isArabic: boolean;
  onSearchInAi: (query: string) => void;
  onOpenAiChat: () => void;
  onOpenExplainFile: () => void;
  onOpenCameraInChat: () => void;
  onOpenVoiceTutor: () => void;
  onOpenLectureRecorder: () => void;
  onOpenQuestions: () => void;
  onOpenLibrary: () => void;
  onOpenReports: () => void;
}

interface FeatureCardItem {
  title: string;
  desc: string;
  icon: typeof Sparkles;
  accent: string;
  onClick: () => void;
}

export function HomeView({
  displayName,
  specialty,
  level,
  chatsCount,
  lecturesCount,
  examsAvgPercent,
  isArabic,
  onSearchInAi,
  onOpenAiChat,
  onOpenExplainFile,
  onOpenCameraInChat,
  onOpenVoiceTutor,
  onOpenLectureRecorder,
  onOpenQuestions,
  onOpenLibrary,
  onOpenReports,
}: HomeViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [heroError, setHeroError] = useState(false);

  const greetingName =
    displayName && displayName !== 'طالب MediMind' && displayName !== 'ضيف MediMind'
      ? displayName
      : 'Habib';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setSearchQuery('');
    onSearchInAi(q);
  };

  const studyCards: FeatureCardItem[] = [
    {
      title: isArabic ? 'اسأل MediMind AI' : 'Ask MediMind AI',
      desc: isArabic
        ? 'شرح أستاذ جامعي من 18 مرجعاً طبياً مع رسومات توضيحية'
        : 'Professor-grade answers from 18 medical references with SVG diagrams',
      icon: Sparkles,
      accent: 'from-teal-500/20 to-cyan-500/10 border-teal-500/35 text-teal-400',
      onClick: onOpenAiChat,
    },
    {
      title: isArabic ? 'اشرحلي من ملفي (PDF)' : 'Explain My Lecture PDF',
      desc: isArabic
        ? 'ارفع ملف المحاضرة للشرح صفحة بصفحة مع رقم الصفحة'
        : 'Upload chapter PDF for strict page-cited explanations',
      icon: FileText,
      accent: 'from-sky-500/20 to-blue-500/10 border-sky-500/35 text-sky-400',
      onClick: onOpenExplainFile,
    },
    {
      title: isArabic ? 'التصوير الطبي بالكاميرا' : 'In-App Medical Camera',
      desc: isArabic
        ? 'صوّر نصاً، سؤال امتحان، أداة طبية، دواءً أو أعراضاً سريرية'
        : 'Snap text, exam questions, medical tools, drugs, or clinical signs',
      icon: Camera,
      accent: 'from-emerald-500/20 to-teal-500/10 border-emerald-500/35 text-emerald-400',
      onClick: onOpenCameraInChat,
    },
    {
      title: isArabic ? 'دكتورك الصوتي التفاعلي' : 'Interactive Voice Tutor',
      desc: isArabic
        ? 'حوار صوتي بشري طبيعي يفهم لهجتك ويشرح الفصل خطوة بخطوة'
        : 'Natural human voice tutor in your dialect with live interruption',
      icon: Headphones,
      accent: 'from-cyan-500/20 to-teal-500/10 border-cyan-500/35 text-cyan-400',
      onClick: onOpenVoiceTutor,
    },
  ];

  const practiceCards: FeatureCardItem[] = [
    {
      title: isArabic ? 'مسجل المحاضرات (حتى 3 ساعات)' : 'Lecture Recorder (Up to 3h)',
      desc: isArabic
        ? 'تسجيل أو رفع صوت/فيديو مع تفريغ زمني ونقاط الامتحان'
        : 'Record or upload audio/video with timestamps & exam highlights',
      icon: Mic,
      accent: 'from-rose-500/20 to-pink-500/10 border-rose-500/35 text-rose-400',
      onClick: onOpenLectureRecorder,
    },
    {
      title: isArabic ? 'الأسئلة، OSCE و Viva' : 'Exams, OSCE & Viva',
      desc: isArabic
        ? 'MCQ + مقالي مؤقت، محاكي OSCE و Viva وتوقع الدرجة'
        : 'Timed MCQ + Written exams, OSCE stations & Viva simulator',
      icon: ClipboardCheck,
      accent: 'from-amber-500/20 to-orange-500/10 border-amber-500/35 text-amber-400',
      onClick: onOpenQuestions,
    },
    {
      title: isArabic ? 'المكتبة الطبية (18 مرجعاً)' : 'Medical Library (18 Refs)',
      desc: isArabic
        ? 'StatPearls, NICE, WHO, Robbins, Harrison مع المفضلة'
        : '18 world medical references with synced favorites',
      icon: Library,
      accent: 'from-indigo-500/20 to-sky-500/10 border-indigo-500/35 text-indigo-400',
      onClick: onOpenLibrary,
    },
    {
      title: isArabic ? 'التقارير وتصدير PDF / Word' : 'Reports & PDF / Word Export',
      desc: isArabic
        ? 'متابعة مستواك وتصدير شروحاتك وملخصاتك بضغطة زر'
        : 'Study progress reports & 1-click PDF / Word downloads',
      icon: FileDown,
      accent: 'from-teal-500/20 to-emerald-500/10 border-teal-500/35 text-teal-300',
      onClick: onOpenReports,
    },
  ];

  const renderSection = (
    numberLabel: string,
    title: string,
    subtitle: string,
    cards: FeatureCardItem[]
  ) => (
    <section className="space-y-3 pt-1">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-1 border-b border-slate-200/80 dark:border-slate-800/80 pb-2">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          <span className="text-teal-600 dark:text-teal-400 font-mono-tabular me-1.5">
            {numberLabel}
          </span>
          <span>{title}</span>
        </h2>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">{subtitle}</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.title}
              type="button"
              onClick={card.onClick}
              className="group text-start rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-slate-900/80 backdrop-blur-md p-4 hover:border-teal-500/60 dark:hover:border-teal-500/60 hover:bg-teal-50/30 dark:hover:bg-slate-900 transition-all flex flex-col justify-between gap-3 shadow-xs min-h-[124px]"
            >
              <div className="flex items-start justify-between gap-2">
                <div
                  className={`w-10 h-10 rounded-xl border bg-gradient-to-br flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${card.accent}`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <ArrowUpLeft className="w-4 h-4 text-slate-400 group-hover:text-teal-400 transition-colors shrink-0" />
              </div>

              <div className="space-y-1">
                <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug">
                  {card.title}
                </h3>
                <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                  {card.desc}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );

  return (
    <div
      dir={isArabic ? 'rtl' : 'ltr'}
      className="flex-1 min-w-0 min-h-0 overflow-y-auto custom-scrollbar bg-slate-50 dark:bg-[#070d19] px-3 sm:px-6 py-4 sm:py-6"
    >
      <div className="max-w-5xl mx-auto space-y-6 pb-4">
        {/* Hero Greeting Card */}
        <section className="relative overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-slate-900/80 backdrop-blur-md shadow-sm">
          <div className="grid grid-cols-1 md:grid-cols-5 items-stretch">
            <div className="md:col-span-3 p-5 sm:p-6 flex flex-col justify-center space-y-3">
              <div className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                {specialty?.nameAr || 'الطب البشري'} · {level?.nameAr || 'سنة ثانية'}
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
                Hello {greetingName}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {isArabic
                  ? 'مرحباً بك في MediMind — اختر أداتك الطبية أو اسأل مباشرة في أي موضوع.'
                  : 'Welcome back to MediMind — choose a study tool below or ask any clinical question.'}
              </p>

              {/* Search / Quick Ask Bar */}
              <form onSubmit={handleSubmit} className="pt-1">
                <div className="flex items-center gap-2 rounded-2xl border border-slate-300 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-950/75 px-3 py-1.5 focus-within:border-teal-500">
                  <Search className="w-4 h-4 text-slate-400 shrink-0" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      isArabic
                        ? 'اسأل أي سؤال طبي، ابحث عن مرض، دواء، أو تحليل...'
                        : 'Ask any medical question, disease, drug, or lab value...'
                    }
                    className="flex-1 min-w-0 bg-transparent py-1.5 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!searchQuery.trim()}
                    className="px-3.5 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-40 text-white text-xs font-bold transition-colors shrink-0"
                  >
                    {isArabic ? 'اسأل AI' : 'Ask'}
                  </button>
                </div>
              </form>
            </div>

            <div className="md:col-span-2 min-h-[140px] sm:min-h-[190px] bg-slate-900 relative overflow-hidden">
              {!heroError ? (
                <img
                  src="/src/assets/images/medimind_dark_hero_1796574487845.jpg"
                  alt="MediMind medical visual showcase"
                  onError={() => setHeroError(true)}
                  className="w-full h-full object-cover opacity-90"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-900 to-teal-950">
                  <Stethoscope className="w-12 h-12 text-teal-400" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent flex items-end p-4">
                <div className="grid grid-cols-3 gap-2 w-full text-center">
                  <div className="rounded-xl bg-slate-900/80 backdrop-blur-md border border-slate-700/60 py-1.5 px-2">
                    <div className="text-xs font-bold text-white font-mono-tabular">
                      {chatsCount}
                    </div>
                    <div className="text-[10px] text-slate-300">محادثة</div>
                  </div>
                  <div className="rounded-xl bg-slate-900/80 backdrop-blur-md border border-slate-700/60 py-1.5 px-2">
                    <div className="text-xs font-bold text-white font-mono-tabular">
                      {lecturesCount}
                    </div>
                    <div className="text-[10px] text-slate-300">محاضرة</div>
                  </div>
                  <div className="rounded-xl bg-slate-900/80 backdrop-blur-md border border-slate-700/60 py-1.5 px-2">
                    <div className="text-xs font-bold text-teal-300 font-mono-tabular">
                      {examsAvgPercent !== null ? `${examsAvgPercent}%` : '—'}
                    </div>
                    <div className="text-[10px] text-slate-300">المعدل</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 1: AI Learning & Explain */}
        {renderSection(
          '01.',
          isArabic ? 'الدراسة والشرح بالذكاء الاصطناعي' : 'AI Study & Clinical Explanations',
          isArabic ? 'الشات، ملفات PDF، الكاميرا، ودكتورك الصوتي' : 'Chat, PDF, Camera & Voice Tutor',
          studyCards
        )}

        {/* Section 2: Lectures, Practice Exams, Library & Reports */}
        {renderSection(
          '02.',
          isArabic ? 'المحاضرات، الامتحانات والمراجع' : 'Lectures, Exams & Medical Library',
          isArabic ? 'التسجيل حتى 3 ساعات، OSCE/Viva، المكتبة والتصدير' : '3h Recorder, OSCE/Viva, Library & Exports',
          practiceCards
        )}
      </div>
    </div>
  );
}

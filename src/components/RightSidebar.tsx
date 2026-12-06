import { memo, useMemo, useRef, useState } from 'react';
import {
  SlidersHorizontal,
  Library,
  Sparkles,
  Upload,
  FileText,
  Trash2,
  ExternalLink,
  Search,
  BookOpenCheck,
  HelpCircle,
  GitBranch,
  Stethoscope,
  X,
  Download,
  CheckCircle2,
  XCircle,
  Loader2,
  ClipboardList,
} from 'lucide-react';
import type {
  LanguageMode,
  LevelId,
  LevelOption,
  MedicalReference,
  SourceMode,
  SpecialtyId,
  SpecialtyOption,
} from '../data/medicalDefaults';
import type { ArabicRegister, FileAttachmentMeta } from '../types/chat';

export type RightTabId = 'setup' | 'library' | 'tools';

interface RightSidebarProps {
  activeTab: RightTabId;
  onChangeTab: (tab: RightTabId) => void;
  specialties: SpecialtyOption[];
  levels: LevelOption[];
  references: MedicalReference[];
  selectedSpecialty: SpecialtyId;
  selectedLevel: LevelId;
  selectedLanguage: LanguageMode;
  selectedArabicRegister?: ArabicRegister;
  sourceMode: SourceMode;
  fileMeta: FileAttachmentMeta | null;
  isOpen: boolean;
  onCloseMobile: () => void;
  onChangeSpecialty: (id: SpecialtyId) => void;
  onChangeLevel: (id: LevelId) => void;
  onChangeLanguage: (lang: LanguageMode) => void;
  onChangeArabicRegister?: (reg: ArabicRegister) => void;
  onChangeSourceMode: (mode: SourceMode) => void;
  onUploadPdf: (file: File) => void;
  onRemovePdf: () => void;
  onQuickPrompt: (prompt: string) => void;
  onExportNotes: (format: 'pdf' | 'docx' | 'txt') => Promise<void> | void;
  topicSummary: string;
  hasMessages: boolean;
  isVoiceTutorActive?: boolean;
  onOpenVoiceTutor: () => void;
}

interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  reference: string;
}

const REF_CATEGORIES = [
  'All',
  'Guidelines',
  'Pathology & Medicine',
  'Pharmacology',
  'Anatomy & Physiology',
  'Diagnostics & Specialty',
  'Research',
] as const;

export const RightSidebar = memo(function RightSidebar({
  activeTab,
  onChangeTab,
  specialties,
  levels,
  references,
  selectedSpecialty,
  selectedLevel,
  selectedLanguage,
  selectedArabicRegister = 'dialect',
  sourceMode,
  fileMeta,
  isOpen,
  onCloseMobile,
  onChangeSpecialty,
  onChangeLevel,
  onChangeLanguage,
  onChangeArabicRegister,
  onChangeSourceMode,
  onUploadPdf,
  onRemovePdf,
  onQuickPrompt,
  onExportNotes,
  topicSummary,
  hasMessages,
  isVoiceTutorActive = false,
  onOpenVoiceTutor,
}: RightSidebarProps) {
  const [libSearch, setLibSearch] = useState('');
  const [libCategory, setLibCategory] = useState<string>('All');
  const [targetPage, setTargetPage] = useState('1');
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [exportingFormat, setExportingFormat] = useState<'pdf' | 'docx' | 'txt' | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSessionExport = async (format: 'pdf' | 'docx' | 'txt') => {
    if (exportingFormat) return;
    setExportingFormat(format);
    try {
      await onExportNotes(format);
    } finally {
      setExportingFormat(null);
    }
  };

  const handleGenerateQuiz = async () => {
    setQuizLoading(true);
    setQuizError(null);
    setQuizAnswers({});
    try {
      const res = await fetch('/api/quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topicSummary,
          specialtyId: selectedSpecialty,
          levelId: selectedLevel,
          languageMode: selectedLanguage,
          pdfId: fileMeta?.pdfId,
        }),
      });
      const data = (await res.json()) as { questions?: QuizQuestion[]; error?: string };
      if (!res.ok || !Array.isArray(data.questions) || data.questions.length === 0) {
        throw new Error(data.error || 'تعذر إنشاء الاختبار');
      }
      setQuizQuestions(data.questions);
    } catch (err) {
      setQuizError(err instanceof Error ? err.message : 'تعذر إنشاء الاختبار');
    } finally {
      setQuizLoading(false);
    }
  };

  const filteredRefs = useMemo(() => {
    const q = libSearch.trim().toLowerCase();
    return references.filter((ref) => {
      const catOk = libCategory === 'All' || ref.category === libCategory;
      if (!catOk) return false;
      if (!q) return true;
      return (
        ref.name.toLowerCase().includes(q) ||
        ref.shortName.toLowerCase().includes(q) ||
        ref.descriptionAr.toLowerCase().includes(q) ||
        ref.descriptionEn.toLowerCase().includes(q)
      );
    });
  }, [references, libSearch, libCategory]);

  const formatBytes = (bytes: number) => {
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <aside
      dir="rtl"
      className={`fixed lg:static inset-y-0 right-0 z-40 w-80 xl:w-[340px] shrink-0 flex flex-col border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-transform duration-200 ${
        isOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
      }`}
    >
      {/* Tab Bar */}
      <div className="p-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center gap-2">
        <div className="flex-1 grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => onChangeTab('setup')}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'setup'
                ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span>الإعدادات</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeTab('library')}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'library'
                ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Library className="w-3.5 h-3.5 shrink-0" />
            <span>المكتبة ({references.length})</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeTab('tools')}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'tools'
                ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>المراجعة</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="Close right sidebar"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-6">
        {activeTab === 'setup' && (
          <>
            {/* Source Mode */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  مصدر الشرح
                </h3>
                <span className="text-[11px] text-slate-400">2 مصادر</span>
              </div>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => onChangeSourceMode('medical_base')}
                  className={`text-start px-3.5 py-2.5 rounded-xl border transition-colors ${
                    sourceMode === 'medical_base'
                      ? 'border-teal-600 dark:border-teal-500 bg-teal-50/70 dark:bg-teal-950/40 text-teal-900 dark:text-teal-100'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="text-xs font-semibold">اسأل من القاعدة الطبية</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    إجابات موثقة من 18 مرجعاً طبياً عالمياً
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onChangeSourceMode('file_only')}
                  className={`text-start px-3.5 py-2.5 rounded-xl border transition-colors ${
                    sourceMode === 'file_only'
                      ? 'border-teal-600 dark:border-teal-500 bg-teal-50/70 dark:bg-teal-950/40 text-teal-900 dark:text-teal-100'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="text-xs font-semibold">اشرحلي من ملفي</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    التزام تام بملف الـ PDF مع ذكر رقم الصفحة
                  </div>
                </button>
              </div>
            </section>

            {/* PDF Upload */}
            <section className="space-y-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  ملف المحاضرة (PDF)
                </h3>
                <span className="text-[11px] text-slate-400">حتى 20 MB</span>
              </div>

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

              {fileMeta ? (
                <div className="rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/50 dark:bg-teal-950/30 p-3 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <FileText className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {fileMeta.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                        PDF · {formatBytes(fileMeta.size)}
                        {fileMeta.totalPages ? ` · ${fileMeta.totalPages} صفحات` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onRemovePdf}
                      className="p-1 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                      title="إزالة الملف"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {fileMeta.totalPages && fileMeta.totalPages > 1 && (
                    <div className="flex items-center gap-1.5 pt-1">
                      <input
                        type="number"
                        min={1}
                        max={fileMeta.totalPages}
                        value={targetPage}
                        onChange={(e) => setTargetPage(e.target.value)}
                        className="w-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-center font-mono-tabular focus:outline-none focus:border-teal-600"
                        aria-label="Page number"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const p = Math.max(1, Math.min(fileMeta.totalPages || 1, Number(targetPage) || 1));
                          onQuickPrompt(`اشرحلي صفحة ${p} من الملف المرفق بالتفصيل وبأسلوب مبسط`);
                          onCloseMobile();
                        }}
                        className="flex-1 py-1 px-2.5 rounded-lg border border-teal-300 dark:border-teal-700 bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-200 text-[11px] font-medium hover:bg-teal-50 dark:hover:bg-teal-950/40 transition-colors whitespace-nowrap"
                      >
                        اشرح صفحة محددة
                      </button>
                    </div>
                  )}

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onQuickPrompt('اشرحلي هذا الملف بالكامل صفحة بصفحة بأسلوب ممتع ومنظم');
                        onCloseMobile();
                      }}
                      className="flex-1 py-1.5 px-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-medium transition-colors whitespace-nowrap"
                    >
                      اشرح الملف الآن
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                    >
                      تبديل
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-teal-600 dark:hover:border-teal-500 bg-slate-50/70 dark:bg-slate-800/30 p-4 flex flex-col items-center gap-1.5 text-center transition-colors"
                >
                  <Upload className="w-5 h-5 text-teal-700 dark:text-teal-400" />
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    ارفع ملف محاضرتك (PDF)
                  </span>
                  <span className="text-[11px] text-slate-400">
                    سيشرحه البروفيسور مع ذكر رقم الصفحة
                  </span>
                </button>
              )}
            </section>

            {/* 5 Specialties */}
            <section className="space-y-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  التخصص الجامعي
                </h3>
                <span className="text-[11px] text-slate-400">{specialties.length} تخصصات</span>
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {specialties.map((spec) => {
                  const active = spec.id === selectedSpecialty;
                  return (
                    <button
                      key={spec.id}
                      type="button"
                      onClick={() => onChangeSpecialty(spec.id)}
                      className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs transition-colors ${
                        active
                          ? 'border-teal-600 dark:border-teal-500 bg-teal-50/70 dark:bg-teal-950/40 text-teal-900 dark:text-teal-100 font-semibold'
                          : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <span>{spec.nameAr}</span>
                      <span className="text-[11px] text-slate-400 dark:text-slate-500">
                        {spec.nameEn}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 4. Voice Tutor */}
            <section className="space-y-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  دكتورك الصوتي
                </h3>
                <span className="text-[11px] text-slate-400">Voice Tutor</span>
              </div>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onOpenVoiceTutor();
                    onCloseMobile();
                  }}
                  className={`text-start px-3.5 py-2.5 rounded-xl border transition-colors ${
                    isVoiceTutorActive
                      ? 'border-teal-600 dark:border-teal-500 bg-teal-50/70 dark:bg-teal-950/40 text-teal-900 dark:text-teal-100'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="text-xs font-semibold">دكتورك الصوتي</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    يشرح لك فصل الـ PDF بصوت بشري طبيعي ويتفاعل معك صوتياً
                  </div>
                </button>
              </div>
            </section>

            {/* 6 Levels */}
            <section className="space-y-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  المستوى العلمي
                </h3>
                <span className="text-[11px] text-slate-400">{levels.length} مستويات</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {levels.map((lvl) => {
                  const active = lvl.id === selectedLevel;
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => onChangeLevel(lvl.id)}
                      className={`px-2.5 py-2 rounded-lg border text-xs text-center transition-colors whitespace-nowrap truncate ${
                        active
                          ? 'border-teal-600 dark:border-teal-500 bg-teal-50/70 dark:bg-teal-950/40 text-teal-900 dark:text-teal-100 font-semibold'
                          : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      {lvl.nameAr}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 3 Languages */}
            <section className="space-y-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                لغة الشرح
              </h3>
              <div className="grid grid-cols-1 gap-1.5">
                {[
                  { id: 'mixed' as const, label: 'عربي + مصطلحات إنجليزية', sub: 'شرح عربي سلس مع المصطلح العلمي' },
                  { id: 'ar' as const, label: 'العربية فقط', sub: 'شرح عربي كامل مبسط وفصيح' },
                  { id: 'en' as const, label: 'English Only', sub: 'Full clinical English professor mode' },
                ].map((lang) => {
                  const active = selectedLanguage === lang.id;
                  return (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => onChangeLanguage(lang.id)}
                      className={`text-start px-3 py-2 rounded-lg border transition-colors ${
                        active
                          ? 'border-teal-600 dark:border-teal-500 bg-teal-50/70 dark:bg-teal-950/40 text-teal-900 dark:text-teal-100'
                          : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="text-xs font-semibold">{lang.label}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{lang.sub}</div>
                    </button>
                  );
                })}
              </div>
              {selectedLanguage !== 'en' && onChangeArabicRegister && (
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  {(
                    [
                      { id: 'dialect' as const, label: 'بلهجتك العادية' },
                      { id: 'fusha' as const, label: 'عربي فصحى' },
                    ] as const
                  ).map((reg) => {
                    const active = selectedArabicRegister === reg.id;
                    return (
                      <button
                        key={reg.id}
                        type="button"
                        onClick={() => onChangeArabicRegister(reg.id)}
                        className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-colors ${
                          active
                            ? 'border-teal-600 dark:border-teal-500 bg-teal-50/70 dark:bg-teal-950/40 text-teal-900 dark:text-teal-100'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {reg.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}

        {activeTab === 'library' && (
          <div className="space-y-3">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                المكتبة الطبية المعتمدة
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {references.length} مرجعاً عالمياً موثوقاً يعتمد عليها MediMind
              </p>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={libSearch}
                onChange={(e) => setLibSearch(e.target.value)}
                placeholder="ابحث عن مرجع (StatPearls, NICE...)"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 py-1.5 ps-8 pe-3 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {REF_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setLibCategory(cat)}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                    libCategory === cat
                      ? 'bg-teal-700 text-white dark:bg-teal-600'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {cat === 'All' ? 'الكل' : cat}
                </button>
              ))}
            </div>

            <div className="space-y-2 pt-1">
              {filteredRefs.map((ref) => (
                <div
                  key={ref.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 hover:border-teal-300 dark:hover:border-teal-700 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {ref.name}
                      </div>
                      <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                        {ref.category}
                      </div>
                    </div>
                    <a
                      href={ref.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40 transition-colors whitespace-nowrap"
                    >
                      <span>فتح</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                    {selectedLanguage === 'en' ? ref.descriptionEn : ref.descriptionAr}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'tools' && (
          <div className="space-y-3">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                أدوات الفهم والتدريب السريع
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                اضغط على أي أداة لتطبيقها فوراً على موضوع محادثتك الحالية
              </p>
            </div>

            <div className="space-y-2">
              {[
                {
                  icon: GitBranch,
                  title: 'رسمة توضيحية تفاعلية',
                  desc: 'ارسم لي مخططاً تشريحياً أو فسيولوجياً للموضوع الحالي',
                  prompt: 'ارسملي رسمة توضيحية تفاعلية تشرح هذا الموضوع خطوة بخطوة',
                },
                {
                  icon: Stethoscope,
                  title: 'قصة مريض حقيقية',
                  desc: 'حالة سريرية واقعية من الطوارئ أو العيادة مع التحليل',
                  prompt: 'أعطني قصة مريض حقيقية مفصلة توضح كيف يظهر هذا الموضوع سريرياً',
                },
                {
                  icon: HelpCircle,
                  title: 'أسئلة تدريب سريرية (MCQs)',
                  desc: '3 أسئلة بمستوى الامتحانات السريرية حسب تخصصي ومستواي',
                  prompt: 'أعطني 3 أسئلة تدريب سريرية متدرجة الصعوبة على هذا الموضوع',
                },
                {
                  icon: BookOpenCheck,
                  title: 'ملخص ليلة الامتحان',
                  desc: 'نقاط ذهبية مركزة وسريعة للمراجعة قبل الامتحان',
                  prompt: 'لخصلي أهم النقاط الذهبية للامتحان في هذا الموضوع بشكل مرتب وواضح',
                },
                {
                  icon: FileText,
                  title: 'إنشاء ملف دراسة (PDF / Word)',
                  desc: 'أعد لي ملفاً منظماً شاملاً جاهزاً للتحميل بصيغة PDF و Word',
                  prompt:
                    selectedLanguage === 'en'
                      ? 'Create a comprehensive, well-structured study guide document on this topic (or the uploaded lecture) inside [DOCUMENT title="..."] ready to download as PDF and Word.'
                      : 'اعمل لي ملف دراسة منظم وشامل عن هذا الموضوع (أو المحاضرة المرفقة) جاهز للتحميل بصيغة PDF و Word',
                },
              ].map((tool) => {
                const Icon = tool.icon;
                return (
                  <button
                    key={tool.title}
                    type="button"
                    onClick={() => {
                      onQuickPrompt(tool.prompt);
                      onCloseMobile();
                    }}
                    className="w-full text-start rounded-xl border border-slate-200 dark:border-slate-800 p-3 hover:border-teal-500 dark:hover:border-teal-500 hover:bg-teal-50/40 dark:hover:bg-teal-950/20 transition-colors flex items-start gap-2.5"
                  >
                    <Icon className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {tool.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                        {tool.desc}
                      </div>
                    </div>
                  </button>
                );
              })}

              {hasMessages && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2.5 bg-slate-50/60 dark:bg-slate-900/50">
                  <div className="flex items-start gap-2.5">
                    <Download className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        تصدير الجلسة كاملة كملف
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                        حمّل شروحات ورسومات هذه المحادثة فوراً بالصيغة التي تناسبك
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      disabled={exportingFormat !== null}
                      onClick={() => handleSessionExport('pdf')}
                      className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-[11px] font-semibold transition-colors"
                    >
                      {exportingFormat === 'pdf' && (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      )}
                      <span>PDF</span>
                    </button>
                    <button
                      type="button"
                      disabled={exportingFormat !== null}
                      onClick={() => handleSessionExport('docx')}
                      className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white text-[11px] font-semibold transition-colors"
                    >
                      {exportingFormat === 'docx' && (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      )}
                      <span>Word</span>
                    </button>
                    <button
                      type="button"
                      disabled={exportingFormat !== null}
                      onClick={() => handleSessionExport('txt')}
                      className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 text-[11px] font-semibold transition-colors"
                    >
                      {exportingFormat === 'txt' && (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      )}
                      <span>TXT</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Interactive MCQ Quiz Card */}
            <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <ClipboardList className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    اختبار تفاعلي سريع
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateQuiz}
                  disabled={quizLoading || (!hasMessages && !fileMeta)}
                  className="px-2.5 py-1 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-40 text-white text-[11px] font-medium transition-colors whitespace-nowrap inline-flex items-center gap-1"
                >
                  {quizLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
                  <span>{quizQuestions.length > 0 ? 'اختبار جديد' : 'ابدأ 4 أسئلة'}</span>
                </button>
              </div>

              {quizError && (
                <div className="text-[11px] text-rose-600 dark:text-rose-400">{quizError}</div>
              )}

              {quizQuestions.length === 0 && !quizLoading && !quizError && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  بعد شرح أي موضوع أو رفع ملف، اضغط على زر الاختبار لتوليد 4 أسئلة سريرية مع التصحيح الفوري.
                </p>
              )}

              {quizQuestions.length > 0 && (
                <div className="space-y-3">
                  {Object.keys(quizAnswers).length === quizQuestions.length && (
                    <div className="rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/30 px-3 py-2 text-xs font-semibold text-teal-900 dark:text-teal-200 font-mono-tabular">
                      النتيجة:{' '}
                      {
                        quizQuestions.filter(
                          (q, idx) => quizAnswers[idx] === q.correctIndex
                        ).length
                      }{' '}
                      / {quizQuestions.length}
                    </div>
                  )}

                  {quizQuestions.map((q, qIdx) => {
                    const chosen = quizAnswers[qIdx];
                    const answered = chosen !== undefined;
                    return (
                      <div
                        key={qIdx}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2"
                      >
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-relaxed">
                          {qIdx + 1}. {q.question}
                        </div>
                        <div className="space-y-1">
                          {q.options.map((opt, oIdx) => {
                            const isCorrectOpt = oIdx === q.correctIndex;
                            const isChosenOpt = chosen === oIdx;
                            let stateCls =
                              'border-slate-200 dark:border-slate-700 hover:border-teal-500 text-slate-700 dark:text-slate-200';
                            if (answered) {
                              if (isCorrectOpt) {
                                stateCls =
                                  'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-medium';
                              } else if (isChosenOpt) {
                                stateCls =
                                  'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200';
                              } else {
                                stateCls =
                                  'border-slate-200 dark:border-slate-800 opacity-60 text-slate-500';
                              }
                            }
                            return (
                              <button
                                key={oIdx}
                                type="button"
                                disabled={answered}
                                onClick={() =>
                                  setQuizAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))
                                }
                                className={`w-full text-start px-2.5 py-1.5 rounded-lg border text-[11px] transition-colors flex items-center justify-between gap-2 ${stateCls}`}
                              >
                                <span>{opt}</span>
                                {answered && isCorrectOpt && (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                )}
                                {answered && isChosenOpt && !isCorrectOpt && (
                                  <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                        {answered && (
                          <div className="pt-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800">
                            <div>{q.explanation}</div>
                            {q.reference && (
                              <div className="mt-1 text-[10px] text-teal-700 dark:text-teal-400">
                                المرجع: {q.reference}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
});

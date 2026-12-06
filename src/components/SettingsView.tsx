import React, { useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  FileText,
  GraduationCap,
  Headphones,
  ImagePlus,
  Languages,
  Layers,
  Lock,
  LogIn,
  LogOut,
  Moon,
  Save,
  Shield,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  LanguageMode,
  LevelId,
  LevelOption,
  SourceMode,
  SpecialtyId,
  SpecialtyOption,
} from '../data/medicalDefaults';
import type {
  ArabicRegister,
  FileAttachmentMeta,
  UserPreferences,
} from '../types/chat';

interface SettingsViewProps {
  displayName: string;
  email?: string;
  isGuest: boolean;
  specialties: SpecialtyOption[];
  levels: LevelOption[];
  preferences: UserPreferences;
  fileMeta: FileAttachmentMeta | null;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onSaveAllToAccount: () => Promise<void> | void;
  onUploadPdf: (file: File) => void;
  onRemovePdf: () => void;
  onOpenVoiceTutor: () => void;
  onOpenCameraInChat: () => void;
  onSignOut: () => void;
  onOpenAuthScreen: () => void;
  onOpenDeveloper: () => void;
}

export function SettingsView({
  displayName,
  email,
  isGuest,
  specialties,
  levels,
  preferences,
  fileMeta,
  onUpdatePreferences,
  onSaveAllToAccount,
  onUploadPdf,
  onRemovePdf,
  onOpenVoiceTutor,
  onOpenCameraInChat,
  onSignOut,
  onOpenAuthScreen,
  onOpenDeveloper,
}: SettingsViewProps) {
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    source: true,
    file: false,
    specialty: false,
    voice: true,
    level: false,
    language: false,
    toggles: false,
  });
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const allKeys = ['source', 'file', 'specialty', 'voice', 'level', 'language', 'toggles'];
  const allOpen = allKeys.every((k) => openSections[k]);

  const toggleAllSections = () => {
    const nextState = !allOpen;
    setOpenSections({
      source: nextState,
      file: nextState,
      specialty: nextState,
      voice: nextState,
      level: nextState,
      language: nextState,
      toggles: nextState,
    });
  };

  const toggleSection = (key: string) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveAllToAccount();
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 2600);
    } finally {
      setSaving(false);
    }
  };

  const renderToggleRow = (params: {
    label: string;
    desc: string;
    icon: typeof Bell;
    checked: boolean;
    onChange: (next: boolean) => void;
  }) => {
    const Icon = params.icon;
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
            <Icon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
              {params.label}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {params.desc}
            </div>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={params.checked}
          onClick={() => params.onChange(!params.checked)}
          className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
            params.checked ? 'bg-teal-600' : 'bg-slate-300 dark:bg-slate-700'
          }`}
        >
          <span
            className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
              params.checked ? 'left-0.5' : 'left-[22px]'
            }`}
          />
        </button>
      </div>
    );
  };

  const renderCollapsibleCard = (params: {
    id: string;
    title: string;
    subtitle: string;
    icon: typeof BookOpen;
    children: React.ReactNode;
  }) => {
    const Icon = params.icon;
    const isOpen = openSections[params.id] !== false;
    return (
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-slate-900/80 backdrop-blur-md overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection(params.id)}
          className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-start hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
              <Icon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                {params.title}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {params.subtitle}
              </p>
            </div>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {isOpen && (
          <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
            {params.children}
          </div>
        )}
      </section>
    );
  };

  return (
    <div
      dir="rtl"
      className="flex-1 min-w-0 min-h-0 overflow-y-auto custom-scrollbar bg-slate-50 dark:bg-[#070d19] px-3 sm:px-6 py-4 sm:py-6"
    >
      <div className="max-w-3xl mx-auto space-y-4 pb-6">
        {/* Account & Profile Card */}
        <section className="rounded-3xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-slate-900/85 backdrop-blur-md p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-teal-600 to-cyan-600 text-white font-bold text-lg flex items-center justify-center shrink-0">
              {(displayName || 'H').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="text-base font-bold text-slate-900 dark:text-white truncate">
                {displayName || 'Habib'}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {isGuest
                  ? 'حساب ضيف (التخزين محلي على هذا الجهاز فقط)'
                  : email || 'حساب مسجل ومتزامن عبر الأجهزة'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isGuest ? (
              <button
                type="button"
                onClick={onOpenAuthScreen}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-bold transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>سجل دخول / احفظ حسابك</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-300 text-xs font-bold transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>تسجيل خروج</span>
              </button>
            )}
          </div>
        </section>

        {/* Section Group 1 Header + Expand/Collapse All */}
        <div className="flex items-center justify-between gap-2 px-1 pt-1 border-b border-slate-200/80 dark:border-slate-800/80 pb-2">
          <div>
            <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
              إعدادات الدراسة الأساسية
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              اضغط على أي قسم لتعديل خياراته — يظهر اختيارك الحالي في العنوان
            </p>
          </div>
          <button
            type="button"
            onClick={toggleAllSections}
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-[11px] font-semibold text-teal-700 dark:text-teal-300 hover:border-teal-500 transition-colors shrink-0"
          >
            {allOpen ? 'طي الكل' : 'توسيع الكل'}
          </button>
        </div>

        {/* 1. مصدر الشرح */}
        {renderCollapsibleCard({
          id: 'source',
          title: '1. مصدر الشرح',
          subtitle:
            preferences.sourceMode === 'file_only'
              ? 'اشرحلي من ملفي'
              : 'اسأل من القاعدة الطبية (18 مرجعاً)',
          icon: BookOpen,
          children: (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(
                [
                  {
                    id: 'medical_base' as SourceMode,
                    title: 'اسأل من القاعدة الطبية',
                    desc: 'StatPearls, NICE, WHO, DrugBank, BNF, Harrison, Robbins وغيرها',
                  },
                  {
                    id: 'file_only' as SourceMode,
                    title: 'اشرحلي من ملفي',
                    desc: 'التزام تام بملف الـ PDF المرفوع مع ذكر رقم الصفحة',
                  },
                ] as const
              ).map((item) => {
                const active = preferences.sourceMode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onUpdatePreferences({ sourceMode: item.id })}
                    className={`text-start p-3.5 rounded-xl border transition-colors ${
                      active
                        ? 'border-teal-500 bg-teal-50/70 dark:bg-teal-950/40 text-teal-900 dark:text-teal-100'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-bold">{item.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      {item.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          ),
        })}

        {/* 2. ملف المحاضرة (PDF) + Camera */}
        {renderCollapsibleCard({
          id: 'file',
          title: '2. ملف المحاضرة (PDF) والكاميرا',
          subtitle: fileMeta ? `${fileMeta.name} (${fileMeta.totalPages || 1} ص)` : 'ارفع PDF أو صوّر بالكاميرا',
          icon: FileText,
          children: (
            <div className="space-y-3">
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
                <div className="flex items-center justify-between gap-3 rounded-xl border border-teal-500/40 bg-teal-50/40 dark:bg-teal-950/30 p-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {fileMeta.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                      {fileMeta.totalPages || 1} صفحة
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      تبديل
                    </button>
                    <button
                      type="button"
                      onClick={onRemovePdf}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                      title="إزالة الملف"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-teal-500 p-4 flex items-center justify-center gap-2 text-xs font-bold text-teal-700 dark:text-teal-300"
                >
                  <Upload className="w-4 h-4" />
                  <span>ارفع ملف المحاضرة (PDF)</span>
                </button>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onOpenCameraInChat}
                  className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 hover:border-teal-500 text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  <Camera className="w-4 h-4 text-teal-500" />
                  <span>التصوير من داخل التطبيق</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenCameraInChat}
                  className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 hover:border-teal-500 text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  <ImagePlus className="w-4 h-4 text-teal-500" />
                  <span>تحميل الصور من المعرض</span>
                </button>
              </div>
            </div>
          ),
        })}

        {/* 3. التخصص الجامعي — ALL 5 as cards */}
        {renderCollapsibleCard({
          id: 'specialty',
          title: '3. التخصص الجامعي',
          subtitle:
            specialties.find((s) => s.id === preferences.specialtyId)?.nameAr || 'الطب البشري',
          icon: GraduationCap,
          children: (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {specialties.map((spec) => {
                const active = spec.id === preferences.specialtyId;
                return (
                  <button
                    key={spec.id}
                    type="button"
                    onClick={() =>
                      onUpdatePreferences({ specialtyId: spec.id as SpecialtyId })
                    }
                    className={`text-start p-3 rounded-xl border transition-colors ${
                      active
                        ? 'border-teal-500 bg-teal-50/70 dark:bg-teal-950/40 text-teal-900 dark:text-teal-100'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-bold">{spec.nameAr}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {spec.nameEn}
                    </div>
                  </button>
                );
              })}
            </div>
          ),
        })}

        {/* 4. دكتورك الصوتي — Voice Tutor in SAME box style */}
        {renderCollapsibleCard({
          id: 'voice',
          title: '4. دكتورك الصوتي',
          subtitle: 'Voice Tutor — شرح صوتي بشري تفاعلي بلهجتك',
          icon: Headphones,
          children: (
            <button
              type="button"
              onClick={onOpenVoiceTutor}
              className="w-full text-start px-3.5 py-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-teal-500 bg-slate-50/70 dark:bg-slate-950/60 text-slate-800 dark:text-slate-100 transition-colors"
            >
              <div className="text-xs font-bold flex items-center justify-between">
                <span>دكتورك الصوتي</span>
                <span className="text-[11px] text-teal-600 dark:text-teal-400">فتح الآن ←</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                يشرح لك فصل الـ PDF بصوت بشري طبيعي ويتفاعل معك صوتياً في لهجتك مع حفظ تفضيلاتك
              </div>
            </button>
          ),
        })}

        {/* Section Group 2 Header */}
        <div className="flex items-center justify-between gap-2 px-1 pt-2 border-b border-slate-200/80 dark:border-slate-800/80 pb-2">
          <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
            المستوى العلمي، اللغة، وتفضيلات التطبيق
          </h2>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            متزامنة عبر أجهزتك
          </span>
        </div>

        {/* 5. المستوى العلمي — ALL 6 */}
        {renderCollapsibleCard({
          id: 'level',
          title: '5. المستوى العلمي',
          subtitle: levels.find((l) => l.id === preferences.levelId)?.nameAr || 'سنة ثانية',
          icon: Layers,
          children: (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {levels.map((lvl) => {
                const active = lvl.id === preferences.levelId;
                return (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => onUpdatePreferences({ levelId: lvl.id as LevelId })}
                    className={`p-2.5 rounded-xl border text-center transition-colors ${
                      active
                        ? 'border-teal-500 bg-teal-50/70 dark:bg-teal-950/40 text-teal-900 dark:text-teal-100 font-bold'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-semibold">{lvl.nameAr}</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      {lvl.nameEn}
                    </div>
                  </button>
                );
              })}
            </div>
          ),
        })}

        {/* 6. لغة الشرح واللهجة */}
        {renderCollapsibleCard({
          id: 'language',
          title: '6. لغة الشرح واللهجة',
          subtitle:
            preferences.languageMode === 'en'
              ? 'English Only'
              : preferences.languageMode === 'ar'
                ? 'عربي بحت'
                : 'مكس عربي + انجليزي',
          icon: Languages,
          children: (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    { id: 'ar' as LanguageMode, label: 'عربي بحت', sub: 'شرح عربي كامل' },
                    {
                      id: 'mixed' as LanguageMode,
                      label: 'مكس عربي + انجليزي',
                      sub: 'عربي مع المصطلحات الإنجليزية',
                    },
                    { id: 'en' as LanguageMode, label: 'انجليزي كامل', sub: 'Full English' },
                  ] as const
                ).map((lang) => {
                  const active = preferences.languageMode === lang.id;
                  return (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => onUpdatePreferences({ languageMode: lang.id })}
                      className={`text-start p-3 rounded-xl border transition-colors ${
                        active
                          ? 'border-teal-500 bg-teal-50/70 dark:bg-teal-950/40 text-teal-900 dark:text-teal-100'
                          : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <div className="text-xs font-bold">{lang.label}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {lang.sub}
                      </div>
                    </button>
                  );
                })}
              </div>

              {preferences.languageMode !== 'en' && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {(
                    [
                      { id: 'dialect' as ArabicRegister, label: 'بلهجتك العادية' },
                      { id: 'fusha' as ArabicRegister, label: 'عربي فصحى' },
                    ] as const
                  ).map((reg) => {
                    const active = preferences.arabicRegister === reg.id;
                    return (
                      <button
                        key={reg.id}
                        type="button"
                        onClick={() => onUpdatePreferences({ arabicRegister: reg.id })}
                        className={`py-2 px-3 rounded-xl border text-xs font-bold transition-colors ${
                          active
                            ? 'border-teal-500 bg-teal-50/70 dark:bg-teal-950/40 text-teal-900 dark:text-teal-100'
                            : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {reg.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ),
        })}

        {/* 7. تفضيلات التطبيق (Toggles) */}
        {renderCollapsibleCard({
          id: 'toggles',
          title: '7. تفضيلات التطبيق',
          subtitle: 'الإشعارات الذكية، الوضع الداكن، الخصوصية، والاقتراحات',
          icon: Sparkles,
          children: (
            <div className="space-y-2.5">
              {renderToggleRow({
                label: 'الإشعارات الذكية',
                desc: 'تذكير ذكي بمراجعة المحاضرات ونقاط الضعف قبل الامتحانات',
                icon: Bell,
                checked: preferences.smartNotifications,
                onChange: (v) => onUpdatePreferences({ smartNotifications: v }),
              })}
              {renderToggleRow({
                label: 'الوضع الداكن',
                desc: 'المظهر الليلي المريح للعين مع لمسة Teal الطبية',
                icon: Moon,
                checked: preferences.isDark,
                onChange: (v) => onUpdatePreferences({ isDark: v }),
              })}
              {renderToggleRow({
                label: 'خصوصية البيانات',
                desc: 'حصر بياناتك في حسابك الخاص فقط دون مشاركة عامة',
                icon: Shield,
                checked: preferences.dataPrivacy,
                onChange: (v) => onUpdatePreferences({ dataPrivacy: v }),
              })}
              {renderToggleRow({
                label: 'الاقتراحات الذكية',
                desc: 'إظهار أزرار المتابعة التفاعلية (فهمت، ما فهمت، رسمة، قصة، أسئلة)',
                icon: Sparkles,
                checked: preferences.smartSuggestions,
                onChange: (v) => onUpdatePreferences({ smartSuggestions: v }),
              })}
            </div>
          ),
        })}

        {/* Sticky Save Bar + Developer Portal Link */}
        <div className="sticky bottom-2 z-10 rounded-2xl border border-slate-200/90 dark:border-slate-800/90 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-3 shadow-lg flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-7 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white text-sm font-bold shadow-md shadow-teal-950/30 transition-colors"
          >
            {savedBanner ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            <span>{savedBanner ? 'تم الحفظ ✓' : 'حفظ الإعدادات'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenDeveloper}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>بوابة المطور</span>
          </button>
        </div>
      </div>
    </div>
  );
}

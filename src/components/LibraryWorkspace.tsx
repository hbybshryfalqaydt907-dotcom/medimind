import { useMemo, useState } from 'react';
import {
  ExternalLink,
  Library,
  MessageSquare,
  Search,
  Star,
} from 'lucide-react';
import type { LanguageMode, MedicalReference } from '../data/medicalDefaults';

interface LibraryWorkspaceProps {
  references: MedicalReference[];
  selectedLanguage: LanguageMode;
  favoriteReferences?: string[];
  onToggleFavorite?: (refId: string) => void;
  onAskReferenceInChat: (refName: string) => void;
}

const REF_CATEGORIES = [
  'All',
  'Favorites',
  'Guidelines',
  'Pathology & Medicine',
  'Pharmacology',
  'Anatomy & Physiology',
  'Diagnostics & Specialty',
  'Research',
] as const;

export function LibraryWorkspace({
  references,
  selectedLanguage,
  favoriteReferences = [],
  onToggleFavorite,
  onAskReferenceInChat,
}: LibraryWorkspaceProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('All');
  const isArabic = selectedLanguage !== 'en';
  const favSet = useMemo(() => new Set(favoriteReferences), [favoriteReferences]);

  const filteredRefs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return references.filter((ref) => {
      if (category === 'Favorites' && !favSet.has(ref.id)) return false;
      const catOk =
        category === 'All' || category === 'Favorites' || ref.category === category;
      if (!catOk) return false;
      if (!q) return true;
      return (
        ref.name.toLowerCase().includes(q) ||
        ref.shortName.toLowerCase().includes(q) ||
        ref.descriptionAr.toLowerCase().includes(q) ||
        ref.descriptionEn.toLowerCase().includes(q)
      );
    });
  }, [references, search, category, favSet]);

  return (
    <div
      dir="rtl"
      className="flex-1 min-w-0 min-h-0 flex flex-col bg-slate-50 dark:bg-[#070d19] overflow-hidden"
    >
      <header className="h-11 shrink-0 px-3 sm:px-5 border-b border-slate-200 dark:border-slate-800/90 bg-white dark:bg-slate-900/90 flex items-center gap-2">
        <Library className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
        <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
          المكتبة الطبية العالمية ({references.length} مرجعاً معتمداً)
        </h2>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="max-w-5xl mx-auto space-y-5">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-slate-900/80 p-4 sm:p-5 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث في المكتبة الطبية (StatPearls, NICE, WHO, DrugBank...)"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 py-2.5 ps-4 pe-10 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {REF_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap inline-flex items-center gap-1 ${
                    category === cat
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {cat === 'Favorites' && <Star className="w-3 h-3 fill-current" />}
                  <span>
                    {cat === 'All'
                      ? 'كل المراجع'
                      : cat === 'Favorites'
                        ? `المفضلة (${favoriteReferences.length})`
                        : cat}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {filteredRefs.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              {category === 'Favorites'
                ? 'لم تضف أي مرجع للمفضلة بعد. اضغط على أيقونة النجمة في أي مرجع لحفظه ومزامنته عبر أجهزتك.'
                : 'لا توجد مراجع مطابقة للبحث.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredRefs.map((ref) => {
                const isFav = favSet.has(ref.id);
                return (
                  <div
                    key={ref.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-slate-900/80 p-4 flex flex-col justify-between gap-3 hover:border-teal-500 transition-colors"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            {ref.name}
                          </h3>
                          <div className="text-[11px] text-teal-700 dark:text-teal-400 font-medium">
                            {ref.category}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {onToggleFavorite && (
                            <button
                              type="button"
                              onClick={() => onToggleFavorite(ref.id)}
                              className={`p-1.5 rounded-lg border transition-colors ${
                                isFav
                                  ? 'border-amber-400/60 bg-amber-500/15 text-amber-500'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-400 hover:text-amber-500'
                              }`}
                              title={isFav ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}
                              aria-label="Toggle favorite reference"
                            >
                              <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} />
                            </button>
                          )}
                          <a
                            href={ref.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40 shrink-0"
                          >
                            <span>فتح</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {isArabic ? ref.descriptionAr : ref.descriptionEn}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onAskReferenceInChat(ref.shortName)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-teal-50 dark:hover:bg-teal-950/40 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:text-teal-800 dark:hover:text-teal-300 transition-colors"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>اشرح لي موضوعاً حسب {ref.shortName}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

import {
  Check,
  Cloud,
  CloudOff,
  Loader2,
  LogIn,
  PanelRight,
  Sparkles,
} from 'lucide-react';
import type { SpecialtyOption } from '../data/medicalDefaults';

export type SyncState = 'saved' | 'saving' | 'offline' | 'guest' | 'error';

interface ProfileHeaderBarProps {
  displayName: string;
  email?: string;
  isGuest: boolean;
  syncState: SyncState;
  specialty: SpecialtyOption | undefined;
  showRightDrawerBtn?: boolean;
  onOpenRightMobile: () => void;
  onOpenProfileSettings: () => void;
  onOpenAuthPrompt: () => void;
}

export function ProfileHeaderBar({
  displayName,
  email,
  isGuest,
  syncState,
  specialty,
  showRightDrawerBtn = false,
  onOpenRightMobile,
  onOpenProfileSettings,
  onOpenAuthPrompt,
}: ProfileHeaderBarProps) {
  const cleanName = (displayName || 'Habib').trim();
  const initial = cleanName.charAt(0).toUpperCase() || 'H';

  return (
    <header
      dir="rtl"
      className="shrink-0 h-11 px-2.5 sm:px-4 border-b border-slate-200 dark:border-slate-800/90 bg-white/95 dark:bg-slate-900/90 backdrop-blur-md flex items-center justify-between gap-2"
    >
      {/* Left group in RTL: Profile Card */}
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={onOpenProfileSettings}
          className="flex items-center gap-2.5 min-w-0 rounded-2xl px-1.5 py-1 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors text-start"
          title={email || cleanName}
        >
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-teal-600 to-cyan-600 text-white font-bold text-xs flex items-center justify-center shadow-xs shrink-0">
            {initial}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate max-w-[130px] sm:max-w-[200px]">
                {cleanName}
              </span>
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-teal-500/15 border border-teal-500/30 text-[10px] font-bold text-teal-700 dark:text-teal-300 shrink-0">
                <Sparkles className="w-2.5 h-2.5" />
                <span>{isGuest ? 'ضيف' : 'Pro Free'}</span>
              </span>
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-[180px] sm:max-w-[280px]">
              {specialty?.nameAr || 'الطب البشري'}
              {email ? ` · ${email}` : ''}
            </div>
          </div>
        </button>
      </div>

      {/* Right group in RTL: Auto-save status + Study Drawer button (only inside Chat/File) */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {isGuest ? (
          <button
            type="button"
            onClick={onOpenAuthPrompt}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-teal-600/15 border border-teal-500/35 text-[11px] font-semibold text-teal-700 dark:text-teal-300 hover:bg-teal-600/25 transition-colors whitespace-nowrap"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">حفظ الحساب عبر الأجهزة</span>
            <span className="sm:hidden">سجل دخول</span>
          </button>
        ) : (
          <div
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-semibold whitespace-nowrap ${
              syncState === 'saving'
                ? 'bg-teal-500/10 text-teal-600 dark:text-teal-300'
                : syncState === 'offline'
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : syncState === 'error'
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
            }`}
            title="المزامنة التلقائية مع حسابك"
          >
            {syncState === 'saving' ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" />
                <span className="hidden sm:inline">جاري الحفظ...</span>
              </>
            ) : syncState === 'offline' ? (
              <>
                <CloudOff className="w-3 h-3" />
                <span>محفوظ محلياً</span>
              </>
            ) : syncState === 'error' ? (
              <>
                <Cloud className="w-3 h-3" />
                <span>محفوظ محلياً</span>
              </>
            ) : (
              <>
                <Check className="w-3 h-3" />
                <span>تم الحفظ ✓</span>
              </>
            )}
          </div>
        )}

        {showRightDrawerBtn && (
          <button
            type="button"
            onClick={onOpenRightMobile}
            className="lg:hidden min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            aria-label="Open study setup"
          >
            <PanelRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </header>
  );
}


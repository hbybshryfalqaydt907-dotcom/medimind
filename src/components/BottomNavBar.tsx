import {
  BarChart3,
  Headphones,
  Home,
  MessageSquare,
  Settings,
  Sparkles,
} from 'lucide-react';
import type { BottomNavId } from '../types/chat';

interface BottomNavBarProps {
  activeNav: BottomNavId;
  onSelectNav: (nav: BottomNavId) => void;
  isArabic?: boolean;
}

export function BottomNavBar({
  activeNav,
  onSelectNav,
  isArabic = true,
}: BottomNavBarProps) {
  const leftItems: Array<{
    id: BottomNavId;
    label: string;
    icon: typeof Home;
  }> = [
    { id: 'home', label: isArabic ? 'الرئيسية' : 'Home', icon: Home },
    { id: 'chats', label: isArabic ? 'المحادثات' : 'Chats', icon: MessageSquare },
    { id: 'projects', label: isArabic ? 'مساعد الابحاث و المشاريع' : 'Projects', icon: MessageSquare },
  ];

  const rightItems: Array<{
    id: BottomNavId;
    label: string;
    icon: typeof Home;
  }> = [
    { id: 'voice', label: isArabic ? 'الصوتي' : 'Voice', icon: Headphones },
    { id: 'reports', label: isArabic ? 'التقارير' : 'Reports', icon: BarChart3 },
    { id: 'settings', label: isArabic ? 'الإعدادات' : 'Settings', icon: Settings },
  ];

  const renderBtn = (item: { id: BottomNavId; label: string; icon: typeof Home }) => {
    const Icon = item.icon;
    const active = activeNav === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelectNav(item.id)}
        className={`flex-1 min-w-0 min-h-[40px] flex flex-col items-center justify-center gap-0.5 px-1 py-1 rounded-xl transition-colors ${
          active
            ? 'text-teal-700 dark:text-teal-300 bg-teal-50/90 dark:bg-teal-950/50'
            : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
        }`}
      >
        <Icon className={`w-4 h-4 shrink-0 ${active ? 'scale-105' : ''}`} />
        <span className="text-[10px] font-semibold truncate max-w-full leading-tight">
          {item.label}
        </span>
      </button>
    );
  };

  return (
    <nav
      dir="rtl"
      aria-label="Bottom Navigation"
      className="shrink-0 z-20 border-t border-slate-200/90 dark:border-slate-800/90 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-2 sm:px-4 pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))]"
    >
      <div className="max-w-3xl mx-auto flex items-center justify-between gap-1">
        {leftItems.map(renderBtn)}

        {/* Center Sparkle AI Button */}
        <button
          type="button"
          onClick={() => onSelectNav('ai')}
          aria-label={isArabic ? 'اسأل MediMind AI' : 'Open AI Chat'}
          className={`shrink-0 mx-1 min-h-[40px] px-3.5 sm:px-4 py-1 rounded-2xl flex items-center justify-center gap-1.5 font-bold text-xs shadow-md transition-all ${
            activeNav === 'ai'
              ? 'bg-gradient-to-r from-teal-600 to-cyan-600 text-white ring-2 ring-teal-400/40'
              : 'bg-teal-700 hover:bg-teal-600 text-white'
          }`}
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>{isArabic ? 'AI' : 'AI'}</span>
        </button>

        {rightItems.map(renderBtn)}
      </div>
    </nav>
  );
}

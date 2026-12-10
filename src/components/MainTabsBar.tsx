import {
  MessageSquare,
  FileText,
  Mic,
  Library,
  HelpCircle,
} from 'lucide-react';
import type { MainTabId } from '../types/lecture';

interface MainTabsBarProps {
  activeTab: MainTabId;
  onSelectTab: (tab: MainTabId) => void;
  lectureCount: number;
  isArabic: boolean;
}

export function MainTabsBar({
  activeTab,
  onSelectTab,
  lectureCount,
  isArabic,
}: MainTabsBarProps) {
  const tabs: Array<{
    id: MainTabId;
    label: string;
    icon: typeof MessageSquare;
    badge?: number;
  }> = [
    {
      id: 'chat',
      label: isArabic ? 'شات' : 'Chat',
      icon: MessageSquare,
    },
    {
      id: 'file',
      label: isArabic ? 'اشرحلي من ملفي' : 'Explain My File',
      icon: FileText,
    },
    {
      id: 'recorder',
      label: isArabic ? 'مسجل المحاضرات' : 'Lecture Recorder',
      icon: Mic,
      badge: lectureCount > 0 ? lectureCount : undefined,
    },
    {
      id: 'library',
      label: isArabic ? 'المكتبة' : 'Library',
      icon: Library,
    },
    {
      id: 'tools',
      label: isArabic ? 'أسئلة' : 'Questions',
      icon: HelpCircle,
    },
    {
    id: 'projects',
    label: isArabic ? 'مساعد الابحاث و المشاريع' : 'Projects',
    icon: HelpCircle,
  },
  ];

  return (
    <nav
      dir="rtl"
      aria-label="MediMind Main Sections"
      className="shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 sm:px-4 py-1"
    >
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? tab.id === 'recorder'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'bg-teal-700 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={`px-1.5 py-0.2 rounded-md text-[10px] font-mono-tabular ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

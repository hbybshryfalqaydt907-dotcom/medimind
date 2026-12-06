import { memo, useMemo, useState } from 'react';
import {
  MessageSquarePlus,
  Search,
  Trash2,
  Sun,
  Moon,
  Lock,
  FileText,
  X,
  Pencil,
  Check,
} from 'lucide-react';
import type { ChatSession } from '../types/chat';
import type { SpecialtyOption } from '../data/medicalDefaults';

interface LeftSidebarProps {
  chats: ChatSession[];
  activeChatId: string;
  specialties: SpecialtyOption[];
  isDark: boolean;
  isOpen: boolean;
  onCloseMobile: () => void;
  onNewChat: () => void;
  onSelectChat: (id: string) => void;
  onRenameChat: (id: string, title: string) => void;
  onDeleteChat: (id: string) => void;
  onToggleTheme: () => void;
  onOpenDeveloper: () => void;
}

function getDateBucket(timestamp: number): 'today' | 'yesterday' | 'earlier' {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  if (timestamp >= startOfToday) return 'today';
  if (timestamp >= startOfYesterday) return 'yesterday';
  return 'earlier';
}

export const LeftSidebar = memo(function LeftSidebar({
  chats,
  activeChatId,
  specialties,
  isDark,
  isOpen,
  onCloseMobile,
  onNewChat,
  onSelectChat,
  onRenameChat,
  onDeleteChat,
  onToggleTheme,
  onOpenDeveloper,
}: LeftSidebarProps) {
  const [search, setSearch] = useState('');
  const [imgError, setImgError] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = [...chats].sort((a, b) => b.updatedAt - a.updatedAt);
    if (!q) return sorted;
    return sorted.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [chats, search]);

  const grouped = useMemo(() => {
    const groups: Record<'today' | 'yesterday' | 'earlier', ChatSession[]> = {
      today: [],
      yesterday: [],
      earlier: [],
    };
    for (const chat of filtered) {
      groups[getDateBucket(chat.updatedAt)].push(chat);
    }
    return groups;
  }, [filtered]);

  const getSpecialtyLabel = (id: string) =>
    specialties.find((s) => s.id === id)?.nameAr || id;

  const renderGroup = (label: string, items: ChatSession[]) => {
    if (items.length === 0) return null;
    return (
      <div className="mb-4">
        <div className="px-2.5 pb-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
          {label}
        </div>
        <div className="space-y-0.5">
          {items.map((chat) => {
            const isActive = chat.id === activeChatId;
            const isEditing = editingId === chat.id;
            return (
              <div
                key={chat.id}
                className={`group relative flex items-center justify-between rounded-lg px-2.5 py-2 transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-teal-50 dark:bg-teal-950/40 text-teal-900 dark:text-teal-100'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
                onClick={() => {
                  if (!isEditing) {
                    onSelectChat(chat.id);
                    onCloseMobile();
                  }
                }}
              >
                <div className="min-w-0 flex-1 pe-2">
                  {isEditing ? (
                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="text"
                        value={editingTitle}
                        autoFocus
                        onChange={(e) => setEditingTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            if (editingTitle.trim()) onRenameChat(chat.id, editingTitle.trim());
                            setEditingId(null);
                          } else if (e.key === 'Escape') {
                            setEditingId(null);
                          }
                        }}
                        className="w-full rounded-md border border-teal-500 bg-white dark:bg-slate-900 px-2 py-0.5 text-xs text-slate-900 dark:text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (editingTitle.trim()) onRenameChat(chat.id, editingTitle.trim());
                          setEditingId(null);
                        }}
                        className="p-1 text-teal-700 dark:text-teal-400"
                        aria-label="Save title"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-1.5">
                        {chat.fileMeta && (
                          <FileText className="w-3.5 h-3.5 shrink-0 text-teal-600 dark:text-teal-400" />
                        )}
                        <span className="truncate text-[13px] font-medium block">
                          {chat.title || 'محادثة طبية جديدة'}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500 font-mono-tabular">
                        <span className="truncate">{getSpecialtyLabel(chat.specialtyId)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{chat.messages.length}</span>
                      </div>
                    </>
                  )}
                </div>
                {!isEditing && (
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingId(chat.id);
                        setEditingTitle(chat.title || '');
                      }}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded-md text-slate-400 hover:text-teal-700 dark:hover:text-teal-300 hover:bg-white dark:hover:bg-slate-800 transition-all"
                      aria-label="Rename chat"
                      title="تعديل الاسم"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    {chats.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteChat(chat.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-white dark:hover:bg-slate-800 transition-all"
                        aria-label="Delete chat"
                        title="حذف المحادثة"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <aside
      dir="rtl"
      className={`fixed lg:static inset-y-0 left-0 z-40 w-72 shrink-0 flex flex-col border-r border-slate-200 dark:border-slate-800/90 bg-white dark:bg-slate-900/95 backdrop-blur-md transition-transform duration-200 ${
        isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
      }`}
    >
      {/* Brand + New Chat */}
      <div className="p-3.5 border-b border-slate-200/80 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg overflow-hidden border border-teal-500/35 bg-slate-900 shrink-0 flex items-center justify-center">
              {!imgError ? (
                <img
                  src="/src/assets/images/medimind_logo_dark_1796574486582.jpg"
                  alt="MediMind"
                  onError={() => setImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-xs font-bold text-teal-400">MM</span>
              )}
            </div>
            <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              MediMind
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close chats sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-medium transition-colors whitespace-nowrap"
        >
          <MessageSquarePlus className="w-4 h-4 shrink-0" />
          <span>محادثة جديدة</span>
        </button>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث في محادثاتك..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 py-1.5 ps-8 pe-3 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
          />
        </div>
      </div>

      {/* Saved Chats List */}
      <div className="flex-1 overflow-y-auto custom-scrollbar p-2.5">
        {filtered.length === 0 ? (
          <div className="py-10 px-4 text-center text-xs text-slate-400 dark:text-slate-500">
            لا توجد محادثات مطابقة
          </div>
        ) : (
          <>
            {renderGroup('اليوم', grouped.today)}
            {renderGroup('أمس', grouped.yesterday)}
            {renderGroup('محادثات سابقة', grouped.earlier)}
          </>
        )}
      </div>

      {/* Subtle Footer Controls */}
      <div className="p-3 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onToggleTheme}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          <span>{isDark ? 'الوضع الفاتح' : 'الوضع الداكن'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenDeveloper}
          className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          title="بوابة المطور"
        >
          <Lock className="w-3 h-3" />
          <span>المطور</span>
        </button>
      </div>
    </aside>
  );
});

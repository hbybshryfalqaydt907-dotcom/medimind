import { useMemo, useState } from 'react';
import {
  Check,
  FileText,
  MessageSquare,
  MessageSquarePlus,
  Pencil,
  Search,
  Trash2,
} from 'lucide-react';
import type { LevelOption, SpecialtyOption } from '../data/medicalDefaults';
import type { ChatSession } from '../types/chat';

interface SavedChatsViewProps {
  chats: ChatSession[];
  activeChatId: string;
  specialties: SpecialtyOption[];
  levels: LevelOption[];
  isArabic: boolean;
  onSelectChat: (id: string) => void;
  onNewChat: () => void;
  onRenameChat: (id: string, title: string) => void;
  onDeleteChat: (id: string) => void;
}

export function SavedChatsView({
  chats,
  activeChatId,
  specialties,
  levels,
  isArabic,
  onSelectChat,
  onNewChat,
  onRenameChat,
  onDeleteChat,
}: SavedChatsViewProps) {
  const [search, setSearch] = useState('');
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

  return (
    <div
      dir={isArabic ? 'rtl' : 'ltr'}
      className="flex-1 min-w-0 min-h-0 overflow-y-auto custom-scrollbar bg-slate-50 dark:bg-[#070d19] px-3 sm:px-6 py-4 sm:py-6"
    >
      <div className="max-w-4xl mx-auto space-y-4">
        {/* Top Header + New Chat */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-slate-900/80 backdrop-blur-md p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <span>{isArabic ? `المحادثات المحفوظة (${chats.length})` : `Saved Chats (${chats.length})`}</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isArabic
                  ? 'جميع محادثاتك وملفاتك محفوظة ومرتبطة بحسابك، يمكنك الرجوع لأي محادثة في أي وقت'
                  : 'All your conversations remain saved — tap any card to continue'}
              </p>
            </div>
            <button
              type="button"
              onClick={onNewChat}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-bold transition-colors shrink-0"
            >
              <MessageSquarePlus className="w-4 h-4" />
              <span>{isArabic ? 'محادثة جديدة' : 'New Chat'}</span>
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isArabic ? 'ابحث في عناوين ومحتوى المحادثات...' : 'Search conversations...'}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-950/70 py-2.5 ps-4 pe-10 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-teal-500"
            />
          </div>
        </div>

        {/* Chats Grid */}
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-10 text-center text-xs text-slate-500 dark:text-slate-400">
            {isArabic ? 'لا توجد محادثات مطابقة للبحث' : 'No matching conversations'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filtered.map((chat) => {
              const spec = specialties.find((s) => s.id === chat.specialtyId)?.nameAr || chat.specialtyId;
              const lvl = levels.find((l) => l.id === chat.levelId)?.nameAr || chat.levelId;
              const lastMsg = [...chat.messages]
                .reverse()
                .find((m) => Boolean(m.content?.trim()));
              const previewText = lastMsg
                ? lastMsg.content
                    .replace(/\[SVG_DIAGRAM[\s\S]*?\[\/SVG_DIAGRAM\]/g, '[رسم توضيحي]')
                    .replace(/\[DOCUMENT[^\]]*\]|\[\/DOCUMENT\]/gi, '')
                    .replace(/\*\*/g, '')
                    .slice(0, 120)
                : isArabic
                  ? 'محادثة جاهزة للبدء'
                  : 'Ready to start';
              const isActive = chat.id === activeChatId;
              const isEditing = editingId === chat.id;

              return (
                <div
                  key={chat.id}
                  onClick={() => {
                    if (!isEditing) onSelectChat(chat.id);
                  }}
                  className={`group rounded-2xl border p-4 cursor-pointer transition-all flex flex-col justify-between gap-3 ${
                    isActive
                      ? 'border-teal-500/80 bg-teal-50/40 dark:bg-teal-950/30'
                      : 'border-slate-200 dark:border-slate-800/90 bg-white dark:bg-slate-900/75 hover:border-teal-500/50'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      {isEditing ? (
                        <div
                          className="flex items-center gap-1.5 flex-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="text"
                            value={editingTitle}
                            autoFocus
                            onChange={(e) => setEditingTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && editingTitle.trim()) {
                                onRenameChat(chat.id, editingTitle.trim());
                                setEditingId(null);
                              } else if (e.key === 'Escape') {
                                setEditingId(null);
                              }
                            }}
                            className="flex-1 rounded-lg border border-teal-500 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs text-slate-900 dark:text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (editingTitle.trim()) onRenameChat(chat.id, editingTitle.trim());
                              setEditingId(null);
                            }}
                            className="p-1.5 rounded-lg bg-teal-600 text-white"
                            aria-label="Save chat title"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-1">
                          {chat.title || 'محادثة طبية جديدة'}
                        </h3>
                      )}

                      {!isEditing && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingId(chat.id);
                              setEditingTitle(chat.title || '');
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-teal-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="تعديل العنوان"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {chats.length > 1 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteChat(chat.id);
                              }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="حذف المحادثة"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                      {previewText}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="truncate">{spec}</span>
                      <span>·</span>
                      <span className="truncate">{lvl}</span>
                      {chat.fileMeta && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 text-teal-600 dark:text-teal-400 truncate max-w-[110px]">
                            <FileText className="w-3 h-3 shrink-0" />
                            <span className="truncate">{chat.fileMeta.name}</span>
                          </span>
                        </>
                      )}
                    </div>
                    <span className="font-mono-tabular shrink-0">
                      {chat.messages.length} رسالة · {new Date(chat.updatedAt).toLocaleDateString('ar-EG')}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

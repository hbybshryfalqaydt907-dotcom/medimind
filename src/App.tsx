import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ProjectAssistant from './components/ProjectAssistant';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { Loader2, Sparkles } from 'lucide-react';
import { auth } from './firebase';
import {
  DEFAULT_LEVELS,
  DEFAULT_REFERENCES,
  DEFAULT_SPECIALTIES,
  type LanguageMode,
  type LevelId,
  type SourceMode,
  type SpecialtyId,
} from './data/medicalDefaults';
import type {
  ArabicRegister,
  BottomNavId,
  ChatMessage,
  ChatSession,
  ExamResultItem,
  FileAttachmentFull,
  GroundingLink,
  PublicConfig,
  UserPreferences,
  VisionMode,
} from './types/chat';
import type { LectureItem, MainTabId } from './types/lecture';
import type { VoiceTutorPreferences } from './types/voiceTutor';
import { deleteChatFile, getChatFile, saveChatFile } from './utils/fileStore';
import { loadSavedLectures, saveLecturesToStorage } from './utils/lectureStore';
import {
  DEFAULT_USER_PREFERENCES,
  deleteChatFromCloud,
  deleteLectureFromCloud,
  ensureCloudUserProfile,
  fetchCloudChats,
  fetchCloudExamResults,
  fetchCloudLectures,
  fetchCloudPdf,
  saveExamResultToCloud,
  syncChatToCloud,
  syncLectureToCloud,
  syncPdfToCloud,
  updateCloudUserProfile,
} from './utils/cloudSync';
import { AuthScreen, type SignupInitialPrefs } from './components/AuthScreen';
import { ProfileHeaderBar, type SyncState } from './components/ProfileHeaderBar';
import { BottomNavBar } from './components/BottomNavBar';
import { HomeView } from './components/HomeView';
import { SavedChatsView } from './components/SavedChatsView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { LeftSidebar } from './components/LeftSidebar';
import { RightSidebar, type RightTabId } from './components/RightSidebar';
import { ChatWorkspace } from './components/ChatWorkspace';
import { MainTabsBar } from './components/MainTabsBar';
import { LectureRecorderView } from './components/LectureRecorderView';
import { LibraryWorkspace } from './components/LibraryWorkspace';
import { QuestionsWorkspace } from './components/QuestionsWorkspace';
import { VoiceTutorView } from './components/VoiceTutorView';
import { loadVoicePrefs, saveVoicePrefs } from './components/VoiceTutorViewHelper';
import { DeveloperModal } from './components/DeveloperModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import type { CapturedImagePayload } from './components/CameraCaptureModal';

const CHATS_STORAGE_KEY = 'medimind_chats_v1';
const PREFS_STORAGE_KEY = 'medimind_prefs_v1';
const EXAMS_STORAGE_KEY = 'medimind_exams_v1';
const GUEST_MODE_KEY = 'medimind_guest_mode_v1';
const MAX_PDF_BYTES = 20 * 1024 * 1024;
const ERROR_PLACEHOLDER = 'عذراً، حدث انقطاع مؤقت أثناء الاتصال. يرجى المحاولة مرة أخرى.';

function loadStoredPrefs(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserPreferences>;
      return {
        ...DEFAULT_USER_PREFERENCES,
        ...parsed,
        favoriteReferences: Array.isArray(parsed.favoriteReferences)
          ? parsed.favoriteReferences
          : [],
      };
    }
  } catch {
    // Fallback to dark default preferences
  }
  return { ...DEFAULT_USER_PREFERENCES };
}

function loadStoredExamResults(): ExamResultItem[] {
  try {
    const raw = localStorage.getItem(EXAMS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ExamResultItem[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore
  }
  return [];
}

function createEmptyChat(defaults?: {
  specialtyId?: SpecialtyId;
  levelId?: LevelId;
  languageMode?: LanguageMode;
  arabicRegister?: ArabicRegister;
  sourceMode?: SourceMode;
}): ChatSession {
  const now = Date.now();
  return {
    id: `chat_${now}_${Math.random().toString(36).slice(2, 7)}`,
    title: 'محادثة طبية جديدة',
    createdAt: now,
    updatedAt: now,
    specialtyId: defaults?.specialtyId || 'medicine',
    levelId: defaults?.levelId || 'year2',
    languageMode: defaults?.languageMode || 'mixed',
    arabicRegister: defaults?.arabicRegister || 'dialect',
    sourceMode: defaults?.sourceMode || 'medical_base',
    fileMeta: null,
    messages: [],
  };
}

function loadSavedChats(prefs: UserPreferences): ChatSession[] {
  try {
    const raw = localStorage.getItem(CHATS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ChatSession[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((chat) => ({
          ...chat,
          arabicRegister: chat.arabicRegister || prefs.arabicRegister || 'dialect',
          messages: Array.isArray(chat.messages)
            ? chat.messages.map((m) =>
                m.role === 'assistant' && !m.content
                  ? { ...m, content: ERROR_PLACEHOLDER }
                  : m
              )
            : [],
        }));
      }
    }
  } catch {
    // Fallback to fresh chat
  }
  return [
    createEmptyChat({
      specialtyId: prefs.specialtyId,
      levelId: prefs.levelId,
      languageMode: prefs.languageMode,
      arabicRegister: prefs.arabicRegister,
      sourceMode: prefs.sourceMode,
    }),
  ];
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export default function App() {
  const [config, setConfig] = useState<PublicConfig>({
    specialties: DEFAULT_SPECIALTIES,
    levels: DEFAULT_LEVELS,
    references: DEFAULT_REFERENCES,
  });

  // Auth & Sync State
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [isGuest, setIsGuest] = useState<boolean>(() => {
    try {
      return localStorage.getItem(GUEST_MODE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [forceAuthModal, setForceAuthModal] = useState(false);
  const [syncState, setSyncState] = useState<SyncState>('saved');
  const [cloudProfileName, setCloudProfileName] = useState<string>('');
  const pendingSignupPrefsRef = useRef<SignupInitialPrefs | null>(null);

  const [initialPrefs] = useState<UserPreferences>(() => loadStoredPrefs());
  const [userPrefs, setUserPrefs] = useState<UserPreferences>(initialPrefs);
  const [voicePrefs, setVoicePrefs] = useState<VoiceTutorPreferences>(() =>
    loadVoicePrefs()
  );

  const [initialChats] = useState<ChatSession[]>(() => loadSavedChats(initialPrefs));
  const [chats, setChats] = useState<ChatSession[]>(initialChats);
  const [activeChatId, setActiveChatId] = useState<string>(initialChats[0].id);
  const [lectures, setLectures] = useState<LectureItem[]>(() => loadSavedLectures());
  const [examResults, setExamResults] = useState<ExamResultItem[]>(() =>
    loadStoredExamResults()
  );

  // Navigation
  const [bottomNav, setBottomNav] = useState<BottomNavId>('home');
  const [mainTab, setMainTab] = useState<MainTabId>('chat');
  const [rightTab, setRightTab] = useState<RightTabId>('setup');
  const [leftOpenMobile, setLeftOpenMobile] = useState(false);
  const [rightOpenMobile, setRightOpenMobile] = useState(false);
  const [developerOpen, setDeveloperOpen] = useState(false);
  const [openCameraTrigger, setOpenCameraTrigger] = useState(0);

  const [isStreaming, setIsStreaming] = useState(false);
  const [isPreparingPdf, setIsPreparingPdf] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const syncedPdfIdsRef = useRef<Set<string>>(new Set());
  const hydratedRef = useRef<string | null>(null);

  const activeChat = chats.find((c) => c.id === activeChatId) || chats[0];

  // Dark / Light root class sync (Default Dark)
  useEffect(() => {
    const root = document.documentElement;
    if (userPrefs.isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(userPrefs));
    } catch {
      // Ignore storage error
    }
  }, [userPrefs]);

  useEffect(() => {
    saveLecturesToStorage(lectures);
  }, [lectures]);

  useEffect(() => {
    try {
      localStorage.setItem(EXAMS_STORAGE_KEY, JSON.stringify(examResults.slice(0, 80)));
    } catch {
      // Ignore
    }
  }, [examResults]);

  const fetchPublicConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/config');
      if (res.ok) {
        const data = (await res.json()) as PublicConfig;
        if (data.specialties && data.levels && data.references) {
          setConfig(data);
        }
      }
    } catch {
      // Offline fallback uses defaults
    }
  }, []);

  useEffect(() => {
    fetchPublicConfig();
  }, [fetchPublicConfig]);

  // Listen to Firebase Auth state and load synced data across devices
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setAuthUser(user);
      setAuthChecked(true);

      if (!user) {
        hydratedRef.current = null;
        setSyncState('guest');
        return;
      }

      setIsGuest(false);
      setForceAuthModal(false);
      try {
        localStorage.removeItem(GUEST_MODE_KEY);
      } catch {
        // Ignore
      }

      if (hydratedRef.current === user.uid) return;
      hydratedRef.current = user.uid;
      setSyncState(navigator.onLine ? 'saving' : 'offline');

      try {
        const signupInit = pendingSignupPrefsRef.current;
        pendingSignupPrefsRef.current = null;

        const profile = await ensureCloudUserProfile({
          uid: user.uid,
          displayName: signupInit?.displayName || user.displayName || 'Habib',
          email: user.email || '',
          initialPrefs: {
            ...userPrefs,
            ...(signupInit?.specialtyId ? { specialtyId: signupInit.specialtyId } : {}),
            ...(signupInit?.levelId ? { levelId: signupInit.levelId } : {}),
          },
        });

        setCloudProfileName(profile.displayName || user.displayName || 'Habib');
        const nextPrefs: UserPreferences = {
          specialtyId: profile.specialtyId || userPrefs.specialtyId,
          levelId: profile.levelId || userPrefs.levelId,
          languageMode: profile.languageMode || userPrefs.languageMode,
          arabicRegister: profile.arabicRegister || userPrefs.arabicRegister,
          sourceMode: profile.sourceMode || userPrefs.sourceMode,
          isDark: profile.isDark ?? userPrefs.isDark,
          smartNotifications:
            profile.smartNotifications ?? userPrefs.smartNotifications,
          dataPrivacy: profile.dataPrivacy ?? userPrefs.dataPrivacy,
          smartSuggestions: profile.smartSuggestions ?? userPrefs.smartSuggestions,
          favoriteReferences: Array.isArray(profile.favoriteReferences)
            ? profile.favoriteReferences
            : [],
        };
        setUserPrefs(nextPrefs);
        if (profile.voiceTutorPrefs) {
          setVoicePrefs(profile.voiceTutorPrefs);
          saveVoicePrefs(profile.voiceTutorPrefs);
        }

        const [cloudChats, cloudLectures, cloudExams] = await Promise.all([
          fetchCloudChats(user.uid),
          fetchCloudLectures(user.uid),
          fetchCloudExamResults(user.uid),
        ]);

        if (cloudChats.length > 0) {
          setChats(cloudChats);
          setActiveChatId(cloudChats[0].id);

          // Silently restore any cloud-synced PDFs into local IndexedDB so "اشرحلي من ملفي" works across devices
          for (const c of cloudChats.slice(0, 8)) {
            if (c.fileMeta?.pdfId) {
              const localFile = await getChatFile(c.id);
              if (!localFile) {
                const cloudPdf = await fetchCloudPdf(user.uid, c.fileMeta.pdfId).catch(
                  () => null
                );
                if (cloudPdf) {
                  await saveChatFile(c.id, cloudPdf);
                }
              }
            }
          }
        } else {
          // First-time sign-in with local chats -> upload existing meaningful local chats to account
          const meaningful = chats.filter((c) => c.messages.length > 0 || c.fileMeta);
          for (const localChat of meaningful.slice(0, 10)) {
            await syncChatToCloud(user.uid, localChat).catch(() => {});
          }
        }

        if (cloudLectures.length > 0) {
          setLectures(cloudLectures);
        } else if (lectures.length > 0) {
          for (const lec of lectures.slice(0, 10)) {
            await syncLectureToCloud(user.uid, lec).catch(() => {});
          }
        }

        if (cloudExams.length > 0) {
          setExamResults(cloudExams);
        }

        setSyncState(navigator.onLine ? 'saved' : 'offline');
      } catch {
        setSyncState(navigator.onLine ? 'error' : 'offline');
      }
    });

    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Save chats locally + sync active chat to Firestore
  useEffect(() => {
    const delay = isStreaming ? 1100 : 120;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(CHATS_STORAGE_KEY, JSON.stringify(chats));
      } catch {
        try {
          const textOnly = chats.map((c) => ({
            ...c,
            messages: c.messages.map((m) =>
              m.imageDataUrl ? { ...m, imageDataUrl: undefined } : m
            ),
          }));
          localStorage.setItem(CHATS_STORAGE_KEY, JSON.stringify(textOnly));
        } catch {
          // Ignore storage quota error
        }
      }
    }, delay);
    return () => clearTimeout(timer);
  }, [chats, isStreaming]);

  const syncTargetChatCloud = useCallback(
    async (chatObj: ChatSession) => {
      if (!authUser) return;
      if (!navigator.onLine) {
        setSyncState('offline');
        return;
      }
      setSyncState('saving');
      try {
        await syncChatToCloud(authUser.uid, chatObj);
        setSyncState('saved');
      } catch {
        setSyncState(navigator.onLine ? 'error' : 'offline');
      }
    },
    [authUser]
  );

  // Auto-sync user preferences to Firestore whenever changed while signed in
  const prefsSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleUpdatePreferences = useCallback(
    (patch: Partial<UserPreferences>) => {
      setUserPrefs((prev) => {
        const next = { ...prev, ...patch };
        if (authUser) {
          if (prefsSyncTimerRef.current) clearTimeout(prefsSyncTimerRef.current);
          prefsSyncTimerRef.current = setTimeout(async () => {
            if (!navigator.onLine) {
              setSyncState('offline');
              return;
            }
            setSyncState('saving');
            try {
              await updateCloudUserProfile(authUser.uid, next);
              setSyncState('saved');
            } catch {
              setSyncState('error');
            }
          }, 500);
        }
        return next;
      });
    },
    [authUser]
  );

  // Re-sync on reconnect
  useEffect(() => {
    const onOnline = () => {
      if (!authUser) return;
      setSyncState('saving');
      Promise.all([
        updateCloudUserProfile(authUser.uid, { ...userPrefs, voiceTutorPrefs: voicePrefs }),
        activeChat ? syncChatToCloud(authUser.uid, activeChat) : Promise.resolve(),
      ])
        .then(() => setSyncState('saved'))
        .catch(() => setSyncState('error'));
    };
    const onOffline = () => {
      if (authUser) setSyncState('offline');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [authUser, userPrefs, voicePrefs, activeChat]);

  const updateChat = useCallback(
    (chatId: string, updater: (prev: ChatSession) => ChatSession) => {
      setChats((prev) => prev.map((c) => (c.id === chatId ? updater(c) : c)));
    },
    []
  );

  const handleNewChat = () => {
    if (isStreaming) return;
    const fresh = createEmptyChat({
      specialtyId: userPrefs.specialtyId,
      levelId: userPrefs.levelId,
      languageMode: userPrefs.languageMode,
      arabicRegister: userPrefs.arabicRegister,
      sourceMode: 'medical_base',
    });
    setChats((prev) => [fresh, ...prev]);
    setActiveChatId(fresh.id);
    setBottomNav('ai');
    setMainTab('chat');
    setErrorBanner(null);
  };

  const handleRenameChat = (id: string, title: string) => {
    const clean = title.trim();
    if (!clean) return;
    let updated: ChatSession | undefined;
    setChats((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        updated = { ...c, title: clean, updatedAt: Date.now() };
        return updated;
      })
    );
    if (updated) syncTargetChatCloud(updated);
  };

  const handleDeleteChat = async (id: string) => {
    if (chats.length <= 1) return;
    await deleteChatFile(id);
    setChats((prev) => {
      const next = prev.filter((c) => c.id !== id);
      if (activeChatId === id && next.length > 0) {
        setActiveChatId(next[0].id);
      }
      return next;
    });
    if (authUser) {
      deleteChatFromCloud(authUser.uid, id).catch(() => {});
    }
  };

  const preparePdfBinaryOnServer = async (file: File) => {
    const res = await fetch(
      `/api/pdf/prepare-binary?name=${encodeURIComponent(file.name)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/pdf' },
        body: file,
        signal: AbortSignal.timeout(45000),
      }
    );
    if (!res.ok) {
      throw new Error('تعذر تجهيز ملف PDF');
    }
    return (await res.json()) as {
      pdfId: string;
      totalPages: number;
      mode: 'text' | 'file_uri' | 'inline';
      extractedText?: string;
      fileUri?: string;
    };
  };

  const handleUploadPdf = async (file: File) => {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setErrorBanner('يرجى رفع ملف بصيغة PDF فقط.');
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      setErrorBanner('حجم الملف كبير جداً. الحد الأقصى المسموح هو 20 ميجابايت.');
      return;
    }

    setIsPreparingPdf(true);
    setErrorBanner(null);
    try {
      let prepared: Awaited<ReturnType<typeof preparePdfBinaryOnServer>> | null = null;
      try {
        prepared = await preparePdfBinaryOnServer(file);
        if (prepared?.pdfId) {
          syncedPdfIdsRef.current.add(prepared.pdfId);
        }
      } catch {
        prepared = null;
      }

      const dataBase64 = prepared?.mode === 'text' ? undefined : await fileToBase64(file);

      const attachment: FileAttachmentFull = {
        name: file.name,
        size: file.size,
        mimeType: 'application/pdf',
        pdfId: prepared?.pdfId,
        totalPages: prepared?.totalPages,
        mode: prepared?.mode,
        extractedText: prepared?.extractedText,
        fileUri: prepared?.fileUri,
        ...(dataBase64 ? { dataBase64 } : {}),
      };
      await saveChatFile(activeChat.id, attachment);

      if (authUser && attachment.pdfId) {
        syncPdfToCloud(authUser.uid, attachment).catch(() => {});
      }

      const nextChat: ChatSession = {
        ...activeChat,
        fileMeta: {
          name: file.name,
          size: file.size,
          mimeType: 'application/pdf',
          pdfId: prepared?.pdfId,
          totalPages: prepared?.totalPages,
        },
        sourceMode: 'file_only',
        updatedAt: Date.now(),
      };

      updateChat(activeChat.id, () => nextChat);
      syncTargetChatCloud(nextChat);
      setBottomNav('ai');
      setMainTab('file');
      setErrorBanner(null);
    } catch {
      setErrorBanner('تعذر قراءة ملف PDF. يرجى المحاولة مرة أخرى.');
    } finally {
      setIsPreparingPdf(false);
    }
  };

  const handleRemovePdf = async () => {
    await deleteChatFile(activeChat.id);
    const nextChat: ChatSession = {
      ...activeChat,
      fileMeta: null,
      sourceMode: 'medical_base',
      updatedAt: Date.now(),
    };
    updateChat(activeChat.id, () => nextChat);
    syncTargetChatCloud(nextChat);
  };

  const handleStopStreaming = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsStreaming(false);
  };

  type ApiHistoryItem = {
    role: 'user' | 'assistant';
    content: string;
    imageDataUrl?: string;
    imageMimeType?: string;
    visionMode?: VisionMode;
  };

  const buildHistoryPayload = (msgs: ChatMessage[]): ApiHistoryItem[] => {
    const valid = msgs.filter((m) => m.content && m.content !== ERROR_PLACEHOLDER);
    const imageIndices = valid
      .map((m, idx) => (m.imageDataUrl ? idx : -1))
      .filter((idx) => idx >= 0);
    const keepImageSet = new Set(imageIndices.slice(-2));
    return valid.map((m, idx) => ({
      role: m.role,
      content: m.content,
      ...(m.imageDataUrl && keepImageSet.has(idx)
        ? {
            imageDataUrl: m.imageDataUrl,
            imageMimeType: m.imageMimeType || 'image/jpeg',
            visionMode: m.visionMode,
          }
        : {}),
    }));
  };

  const runChatStream = async ({
    targetChatId,
    assistantMsgId,
    historyPayload,
    chatSnapshot,
  }: {
    targetChatId: string;
    assistantMsgId: string;
    historyPayload: ApiHistoryItem[];
    chatSnapshot: ChatSession;
  }) => {
    setIsStreaming(true);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    let activePdfId: string | undefined;

    try {
      let storedFile = chatSnapshot.fileMeta
        ? await getChatFile(targetChatId)
        : null;

      if (!storedFile && chatSnapshot.fileMeta?.pdfId && authUser) {
        storedFile = await fetchCloudPdf(authUser.uid, chatSnapshot.fileMeta.pdfId).catch(
          () => null
        );
        if (storedFile) {
          await saveChatFile(targetChatId, storedFile);
        }
      }

      if (
        storedFile &&
        !storedFile.extractedText &&
        !storedFile.fileUri &&
        storedFile.dataBase64
      ) {
        try {
          const binaryStr = atob(storedFile.dataBase64);
          const bytes = new Uint8Array(binaryStr.length);
          for (let i = 0; i < binaryStr.length; i++) {
            bytes[i] = binaryStr.charCodeAt(i);
          }
          const pdfBlob = new File([bytes], storedFile.name, { type: 'application/pdf' });
          const prepared = await preparePdfBinaryOnServer(pdfBlob);
          if (prepared?.pdfId) {
            syncedPdfIdsRef.current.add(prepared.pdfId);
          }
          storedFile = {
            ...storedFile,
            pdfId: prepared.pdfId,
            totalPages: prepared.totalPages,
            mode: prepared.mode,
            extractedText: prepared.extractedText,
            fileUri: prepared.fileUri,
            ...(prepared.mode === 'text' ? { dataBase64: undefined } : {}),
          };
          await saveChatFile(targetChatId, storedFile);
          updateChat(targetChatId, (prev) => ({
            ...prev,
            fileMeta: prev.fileMeta
              ? { ...prev.fileMeta, pdfId: prepared.pdfId, totalPages: prepared.totalPages }
              : null,
          }));
        } catch {
          throw new Error('تعذر رفع الملف إلى الخادم بسبب بطء الشبكة.');
        }
      }

      activePdfId = storedFile?.pdfId;
      const isAlreadySynced = Boolean(activePdfId && syncedPdfIdsRef.current.has(activePdfId));

      const lightweightAttachment = storedFile
        ? isAlreadySynced
          ? {
              name: storedFile.name,
              mimeType: storedFile.mimeType,
              pdfId: storedFile.pdfId,
              totalPages: storedFile.totalPages,
            }
          : {
              name: storedFile.name,
              mimeType: storedFile.mimeType,
              pdfId: storedFile.pdfId,
              totalPages: storedFile.totalPages,
              extractedText: storedFile.extractedText,
              fileUri: storedFile.fileUri,
            }
        : null;

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          messages: historyPayload,
          specialtyId: chatSnapshot.specialtyId,
          levelId: chatSnapshot.levelId,
          languageMode: chatSnapshot.languageMode,
          arabicRegister: chatSnapshot.arabicRegister || userPrefs.arabicRegister,
          sourceMode: chatSnapshot.sourceMode,
          fileAttachment: lightweightAttachment,
        }),
      });

      if (!response.ok || !response.body) {
        throw new Error(`HTTP ${response.status}`);
      }

      if (activePdfId) {
        syncedPdfIdsRef.current.add(activePdfId);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';
      let groundingLinks: GroundingLink[] = [];
      let flushTimer: ReturnType<typeof setTimeout> | null = null;
      let dirtyText = false;

      const flushDelta = () => {
        if (flushTimer) {
          clearTimeout(flushTimer);
          flushTimer = null;
        }
        if (!dirtyText) return;
        dirtyText = false;
        const snapshotText = accumulated;
        updateChat(targetChatId, (prev) => ({
          ...prev,
          messages: prev.messages.map((m) =>
            m.id === assistantMsgId ? { ...m, content: snapshotText } : m
          ),
        }));
      };

      const scheduleFlush = () => {
        dirtyText = true;
        if (!flushTimer) {
          flushTimer = setTimeout(flushDelta, 90);
        }
      };

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            const trimmedLine = line.trim();
            if (!trimmedLine.startsWith('data:')) continue;
            const jsonStr = trimmedLine.slice(5).trim();
            if (!jsonStr) continue;

            try {
              const evt = JSON.parse(jsonStr) as {
                type: 'delta' | 'done' | 'error';
                text?: string;
                groundingLinks?: GroundingLink[];
                error?: string;
              };

              if (evt.type === 'delta' && evt.text) {
                accumulated += evt.text;
                scheduleFlush();
              } else if (evt.type === 'done') {
                flushDelta();
                groundingLinks = evt.groundingLinks || [];
                const completedChat: ChatSession = {
                  ...chatSnapshot,
                  updatedAt: Date.now(),
                  messages: chatSnapshot.messages.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          content: accumulated,
                          ...(groundingLinks.length > 0 ? { groundingLinks } : {}),
                        }
                      : m
                  ),
                };
                updateChat(targetChatId, () => completedChat);
                // Auto-save completed turn to cloud account
                syncTargetChatCloud(completedChat);
              } else if (evt.type === 'error') {
                flushDelta();
                throw new Error(evt.error || 'حدث خطأ أثناء توليد الإجابة');
              }
            } catch (parseErr) {
              if (
                parseErr instanceof Error &&
                parseErr.message !== 'Unexpected end of JSON input' &&
                !parseErr.message.includes('JSON')
              ) {
                throw parseErr;
              }
            }
          }
        }
      } finally {
        flushDelta();
      }
    } catch (err: unknown) {
      if (activePdfId) {
        syncedPdfIdsRef.current.delete(activePdfId);
      }
      if (!(err instanceof Error && err.name === 'AbortError')) {
        const msg = err instanceof Error ? err.message : 'تعذر الاتصال بالخادم';
        setErrorBanner(msg);
        updateChat(targetChatId, (prev) => ({
          ...prev,
          messages: prev.messages.map((m) =>
            m.id === assistantMsgId && !m.content
              ? { ...m, content: ERROR_PLACEHOLDER }
              : m
          ),
        }));
      }
    } finally {
      setIsStreaming(false);
      abortControllerRef.current = null;
    }
  };

  const handleSendMessage = async (
    text: string,
    imagePayload?: CapturedImagePayload,
    overrideChat?: ChatSession
  ) => {
    const targetChat = overrideChat || activeChat;
    const trimmed = text.trim();
    if ((!trimmed && !imagePayload) || isStreaming) return;
    setErrorBanner(null);

    const targetChatId = targetChat.id;
    const now = Date.now();
    const userMsg: ChatMessage = {
      id: `msg_u_${now}`,
      role: 'user',
      content: trimmed || 'حلّل هذه الصورة بدقة متناهية.',
      createdAt: now,
      fileName: targetChat.fileMeta?.name,
      ...(imagePayload
        ? {
            imageDataUrl: imagePayload.dataUrl,
            imageMimeType: imagePayload.mimeType,
            visionMode: imagePayload.visionMode,
          }
        : {}),
    };

    const assistantMsgId = `msg_a_${now + 1}`;
    const placeholderAssistant: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      createdAt: now + 1,
      sourceModeUsed: targetChat.sourceMode,
    };

    const isFirstUserMessage = targetChat.messages.length === 0;
    const isGenericFilePrompt =
      Boolean(targetChat.fileMeta?.name) &&
      (/^(اشرح(لي)?|explain)$/i.test(userMsg.content) || userMsg.content.length < 14);
    const nextTitle = isFirstUserMessage
      ? imagePayload
        ? 'تحليل صورة طبية'
        : isGenericFilePrompt && targetChat.fileMeta
          ? `شرح: ${targetChat.fileMeta.name}`
          : userMsg.content.slice(0, 48) + (userMsg.content.length > 48 ? '...' : '')
      : targetChat.title;

    const historyPayload = buildHistoryPayload([...targetChat.messages, userMsg]);

    const snapshot: ChatSession = {
      ...targetChat,
      title: nextTitle,
      updatedAt: now,
      messages: [...targetChat.messages, userMsg, placeholderAssistant],
    };

    updateChat(targetChatId, () => snapshot);
    // Immediately auto-save user message to Firestore
    syncTargetChatCloud({
      ...snapshot,
      messages: [...targetChat.messages, userMsg],
    });

    await runChatStream({
      targetChatId,
      assistantMsgId,
      historyPayload,
      chatSnapshot: snapshot,
    });
  };

  const handleRetryLastFailed = async () => {
    if (isStreaming) return;
    const msgs = activeChat.messages;
    const lastMsg = msgs[msgs.length - 1];
    if (
      !lastMsg ||
      lastMsg.role !== 'assistant' ||
      (lastMsg.content && lastMsg.content !== ERROR_PLACEHOLDER)
    ) {
      return;
    }

    setErrorBanner(null);
    const targetChatId = activeChat.id;
    const resetAssistantId = lastMsg.id;
    const historyPayload = buildHistoryPayload(msgs.slice(0, -1));
    if (historyPayload.length === 0) return;

    const snapshot: ChatSession = {
      ...activeChat,
      updatedAt: Date.now(),
      messages: msgs.map((m) =>
        m.id === resetAssistantId ? { ...m, content: '', groundingLinks: undefined } : m
      ),
    };

    updateChat(targetChatId, () => snapshot);
    await runChatStream({
      targetChatId,
      assistantMsgId: resetAssistantId,
      historyPayload,
      chatSnapshot: snapshot,
    });
  };

  const currentSpecialty = config.specialties.find(
    (s) => s.id === activeChat.specialtyId
  );
  const currentLevel = config.levels.find((l) => l.id === activeChat.levelId);

  const handleExportNotes = async (format: 'pdf' | 'docx' | 'txt' = 'pdf') => {
    const validMsgs = activeChat.messages.filter(
      (m) => m.content && m.content !== ERROR_PLACEHOLDER
    );
    if (validMsgs.length === 0) return;

    const subtitle = `${currentSpecialty?.nameAr || activeChat.specialtyId} · ${currentLevel?.nameAr || activeChat.levelId}${activeChat.fileMeta ? ` · ${activeChat.fileMeta.name}` : ''} · ${new Date().toLocaleDateString('ar-EG')}`;

    if (format === 'pdf' || format === 'docx') {
      try {
        const {
          buildSessionExportMarkdown,
          exportToPdf,
          exportToWordDocx,
        } = await import('./utils/docExporter');
        const mdBody = buildSessionExportMarkdown({
          title: activeChat.title,
          messages: validMsgs,
          errorPlaceholder: ERROR_PLACEHOLDER,
        });
        const payload = {
          title: activeChat.title || 'ملخص الجلسة الدراسية',
          subtitle,
          content: mdBody,
          isArabic: activeChat.languageMode !== 'en',
          fileName: activeChat.title || 'medimind-notes',
        };
        if (format === 'pdf') {
          await exportToPdf(payload);
        } else {
          await exportToWordDocx(payload);
        }
      } catch {
        setErrorBanner('تعذر تصدير الملف حالياً. يرجى المحاولة مرة أخرى.');
      }
      return;
    }

    const header = [
      `MediMind - ملخص الجلسة الدراسية`,
      `العنوان: ${activeChat.title}`,
      `التخصص: ${currentSpecialty?.nameAr || activeChat.specialtyId} | المستوى: ${currentLevel?.nameAr || activeChat.levelId}`,
      activeChat.fileMeta ? `الملف المرفق: ${activeChat.fileMeta.name}` : null,
      `التاريخ: ${new Date().toLocaleDateString('ar-EG')}`,
      `========================================\n`,
    ]
      .filter(Boolean)
      .join('\n');

    const body = validMsgs
      .map((m) => {
        const cleanText = m.content
          .replace(/\[SVG_DIAGRAM[^\]]*\][\s\S]*?\[\/SVG_DIAGRAM\]/g, '[رسم توضيحي]')
          .replace(/\[DOCUMENT[^\]]*\]|\[\/DOCUMENT\]|<\/DOCUMENT>/gi, '')
          .replace(/\*\*/g, '')
          .trim();
        const speaker = m.role === 'user' ? 'الطالب' : 'MediMind';
        return `[${speaker}]\n${cleanText}\n`;
      })
      .join('\n----------------------------------------\n\n');

    const blob = new Blob([`\uFEFF${header}\n${body}`], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeTitle = (activeChat.title || 'medimind-notes')
      .replace(/[\\/:*?"<>|]/g, '-')
      .slice(0, 50);
    a.href = url;
    a.download = `${safeTitle}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const hasMessages = activeChat.messages.some(
    (m) => Boolean(m.content && m.content !== ERROR_PLACEHOLDER)
  );
  const topicSummary = useMemo(() => {
    if (isStreaming) return '';
    return activeChat.messages
      .filter((m) => m.content && m.content !== ERROR_PLACEHOLDER)
      .slice(-3)
      .map((m) =>
        m.content
          .replace(/\[SVG_DIAGRAM[^\]]*\][\s\S]*?\[\/SVG_DIAGRAM\]/g, '')
          .replace(/\[DOCUMENT[^\]]*\]|\[\/DOCUMENT\]|<\/DOCUMENT>/gi, '')
          .slice(0, 300)
      )
      .join('\n');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStreaming, activeChat.id, activeChat.messages.length]);

  const examsAvgPercent = useMemo(() => {
    if (examResults.length === 0) return null;
    return Math.round(
      examResults.reduce((acc, e) => acc + e.scorePercent, 0) / examResults.length
    );
  }, [examResults]);

  const handleSaveExamResult = useCallback(
    (res: ExamResultItem) => {
      setExamResults((prev) => [res, ...prev].slice(0, 80));
      if (authUser) {
        saveExamResultToCloud(authUser.uid, res).catch(() => {});
      }
    },
    [authUser]
  );

  const handleToggleFavoriteRef = useCallback(
    (refId: string) => {
      const exists = userPrefs.favoriteReferences.includes(refId);
      const next = exists
        ? userPrefs.favoriteReferences.filter((id) => id !== refId)
        : [...userPrefs.favoriteReferences, refId];
      handleUpdatePreferences({ favoriteReferences: next });
    },
    [userPrefs.favoriteReferences, handleUpdatePreferences]
  );

  const handleSelectMainTab = (tab: MainTabId) => {
    setBottomNav('ai');
    setMainTab(tab);
    if (tab === 'chat') {
      updateChat(activeChat.id, (prev) => ({ ...prev, sourceMode: 'medical_base' }));
    } else if (tab === 'file') {
      updateChat(activeChat.id, (prev) => ({ ...prev, sourceMode: 'file_only' }));
      setRightTab('setup');
    } else if (tab === 'library') {
      setRightTab('library');
    } else if (tab === 'tools') {
      setRightTab('tools');
    }
  };

  const handleSelectBottomNav = (nav: BottomNavId) => {
    setBottomNav(nav);
    if (nav === 'ai') {
      if (mainTab !== 'chat' && mainTab !== 'file') {
        setMainTab(activeChat.sourceMode === 'file_only' ? 'file' : 'chat');
      }
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setIsGuest(false);
      setForceAuthModal(true);
      localStorage.removeItem(GUEST_MODE_KEY);
    } catch {
      setErrorBanner('تعذر تسجيل الخروج حالياً.');
    }
  };

  if (!authChecked) {
    return (
      <div className="min-h-[100dvh] w-full bg-[#070d19] text-white flex flex-col items-center justify-center gap-3">
        <div className="w-12 h-12 rounded-2xl bg-teal-600/20 border border-teal-500/40 flex items-center justify-center">
          <Sparkles className="w-6 h-6 text-teal-400 animate-pulse" />
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-teal-400" />
          <span>جاري تحميل حسابك في MediMind...</span>
        </div>
      </div>
    );
  }

  if ((!authUser && !isGuest) || forceAuthModal) {
    return (
      <AuthScreen
        onContinueAsGuest={() => {
          setIsGuest(true);
          setForceAuthModal(false);
          setSyncState('guest');
          try {
            localStorage.setItem(GUEST_MODE_KEY, 'true');
          } catch {
            // Ignore
          }
        }}
        onBeforeSignup={(signupPrefs) => {
          pendingSignupPrefsRef.current = signupPrefs;
          setUserPrefs((prev) => ({
            ...prev,
            ...(signupPrefs.specialtyId ? { specialtyId: signupPrefs.specialtyId } : {}),
            ...(signupPrefs.levelId ? { levelId: signupPrefs.levelId } : {}),
          }));
        }}
        onAuthCompleted={(signupPrefs) => {
          if (signupPrefs) {
            pendingSignupPrefsRef.current = signupPrefs;
            setUserPrefs((prev) => ({
              ...prev,
              ...(signupPrefs.specialtyId ? { specialtyId: signupPrefs.specialtyId } : {}),
              ...(signupPrefs.levelId ? { levelId: signupPrefs.levelId } : {}),
            }));
          }
          setIsGuest(false);
          setForceAuthModal(false);
        }}
      />
    );
  }

  const displayName = authUser
    ? cloudProfileName || authUser.displayName || authUser.email?.split('@')[0] || 'Habib'
    : 'Habib';
  const isArabicUi = activeChat.languageMode !== 'en';

  return (
    <div
      dir="ltr"
      className="relative flex h-[100dvh] w-full overflow-hidden bg-slate-50 dark:bg-[#070d19] text-slate-900 dark:text-slate-100"
    >
      {/* Mobile Backdrop */}
      {(leftOpenMobile || rightOpenMobile) && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/60 backdrop-blur-xs lg:hidden"
          onClick={() => {
            setLeftOpenMobile(false);
            setRightOpenMobile(false);
          }}
        />
      )}

      {/* Left Sidebar: Saved Chats */}
      <LeftSidebar
        chats={chats}
        activeChatId={activeChat.id}
        specialties={config.specialties}
        isDark={userPrefs.isDark}
        isOpen={leftOpenMobile}
        onCloseMobile={() => setLeftOpenMobile(false)}
        onNewChat={handleNewChat}
        onSelectChat={(id) => {
          if (!isStreaming) {
            setActiveChatId(id);
            const target = chats.find((c) => c.id === id);
            setBottomNav('ai');
            setMainTab(target?.sourceMode === 'file_only' ? 'file' : 'chat');
          }
        }}
        onRenameChat={handleRenameChat}
        onDeleteChat={handleDeleteChat}
        onToggleTheme={() => handleUpdatePreferences({ isDark: !userPrefs.isDark })}
        onOpenDeveloper={() => setDeveloperOpen(true)}
      />

      {/* Center Column: Profile Bar + Main 5-Tabs + Active Workspace + Bottom Navigation */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        <ProfileHeaderBar
          displayName={displayName}
          email={authUser?.email || undefined}
          isGuest={!authUser}
          syncState={!authUser ? 'guest' : syncState}
          specialty={currentSpecialty}
          showRightDrawerBtn={bottomNav === 'ai' && (mainTab === 'chat' || mainTab === 'file')}
          onOpenRightMobile={() => setRightOpenMobile(true)}
          onOpenProfileSettings={() => setBottomNav('settings')}
          onOpenAuthPrompt={() => setForceAuthModal(true)}
        />

        {bottomNav === 'ai' && (
          <MainTabsBar
            activeTab={mainTab}
            onSelectTab={handleSelectMainTab}
            lectureCount={lectures.length}
            isArabic={isArabicUi}
          />
        )}

        {bottomNav === 'home' ? (
          <HomeView
            displayName={displayName}
            specialty={currentSpecialty}
            level={currentLevel}
            chatsCount={chats.length}
            lecturesCount={lectures.length}
            examsAvgPercent={examsAvgPercent}
            isArabic={isArabicUi}
            onSearchInAi={(q) => {
              const target =
                activeChat.messages.length === 0
                  ? activeChat
                  : createEmptyChat({
                      specialtyId: userPrefs.specialtyId,
                      levelId: userPrefs.levelId,
                      languageMode: userPrefs.languageMode,
                      arabicRegister: userPrefs.arabicRegister,
                      sourceMode: 'medical_base',
                    });
              if (target.id !== activeChat.id) {
                setChats((prev) => [target, ...prev]);
                setActiveChatId(target.id);
              }
              setBottomNav('ai');
              setMainTab('chat');
              handleSendMessage(q, undefined, target);
            }}
            onOpenAiChat={() => {
              setBottomNav('ai');
              setMainTab('chat');
            }}
            onOpenExplainFile={() => {
              setBottomNav('ai');
              setMainTab('file');
              updateChat(activeChat.id, (prev) => ({ ...prev, sourceMode: 'file_only' }));
            }}
            onOpenCameraInChat={() => {
              setBottomNav('ai');
              setMainTab('chat');
              setOpenCameraTrigger((t) => t + 1);
            }}
            onOpenVoiceTutor={() => setBottomNav('voice')}
            onOpenLectureRecorder={() => {
              setBottomNav('ai');
              setMainTab('recorder');
            }}
            onOpenQuestions={() => {
              setBottomNav('ai');
              setMainTab('tools');
            }}
            onOpenLibrary={() => {
              setBottomNav('ai');
              setMainTab('library');
            }}
            onOpenReports={() => setBottomNav('reports')}
          />
        ) : bottomNav === 'chats' ? (
          <SavedChatsView
            chats={chats}
            activeChatId={activeChat.id}
            specialties={config.specialties}
            levels={config.levels}
            isArabic={isArabicUi}
            onNewChat={handleNewChat}
            onRenameChat={handleRenameChat}
            onDeleteChat={handleDeleteChat}
            onSelectChat={(id) => {
              setActiveChatId(id);
              const target = chats.find((c) => c.id === id);
              setBottomNav('ai');
              setMainTab(target?.sourceMode === 'file_only' ? 'file' : 'chat');
            }}
          />
        ) : bottomNav === 'voice' ? (
          <VoiceTutorView
            specialty={currentSpecialty}
            level={currentLevel}
            activeChatPdfMeta={activeChat.fileMeta}
            activeChatId={activeChat.id}
            initialPrefs={voicePrefs}
            onPrefsSynced={(nextVp) => {
              setVoicePrefs(nextVp);
              saveVoicePrefs(nextVp);
              if (authUser) {
                updateCloudUserProfile(authUser.uid, { voiceTutorPrefs: nextVp }).catch(
                  () => {}
                );
              }
            }}
            onBack={() => setBottomNav('ai')}
          />
        ) : bottomNav === 'reports' ? (
          <ReportsView
            chats={chats}
            lectures={lectures}
            examResults={examResults}
            specialties={config.specialties}
            isArabic={isArabicUi}
            onOpenChat={(chatId) => {
              setActiveChatId(chatId);
              setBottomNav('ai');
              setMainTab('chat');
            }}
            onOpenQuestions={() => {
              setBottomNav('ai');
              setMainTab('tools');
            }}
            onOpenLectureRecorder={() => {
              setBottomNav('ai');
              setMainTab('recorder');
            }}
          />
      ) : bottomNav === 'projects' ? (
  <ProjectAssistant />
        ) : bottomNav === 'settings' ? (
          <SettingsView
            displayName={displayName}
            email={authUser?.email || undefined}
            isGuest={!authUser}
            specialties={config.specialties}
            levels={config.levels}
            preferences={userPrefs}
            fileMeta={activeChat.fileMeta}
            onUpdatePreferences={(patch) => {
              handleUpdatePreferences(patch);
              updateChat(activeChat.id, (prev) => ({
                ...prev,
                ...(patch.specialtyId ? { specialtyId: patch.specialtyId } : {}),
                ...(patch.levelId ? { levelId: patch.levelId } : {}),
                ...(patch.languageMode ? { languageMode: patch.languageMode } : {}),
                ...(patch.arabicRegister ? { arabicRegister: patch.arabicRegister } : {}),
                ...(patch.sourceMode ? { sourceMode: patch.sourceMode } : {}),
              }));
            }}
            onSaveAllToAccount={async () => {
              if (!authUser) {
                setForceAuthModal(true);
                return;
              }
              setSyncState('saving');
              await updateCloudUserProfile(authUser.uid, {
                ...userPrefs,
                voiceTutorPrefs: voicePrefs,
              });
              await syncChatToCloud(authUser.uid, activeChat);
              setSyncState('saved');
            }}
            onUploadPdf={handleUploadPdf}
            onRemovePdf={handleRemovePdf}
            onOpenVoiceTutor={() => setBottomNav('voice')}
            onOpenCameraInChat={() => {
              setBottomNav('ai');
              setMainTab('chat');
              setOpenCameraTrigger((t) => t + 1);
            }}
            onSignOut={handleSignOut}
            onOpenAuthScreen={() => setForceAuthModal(true)}
            onOpenDeveloper={() => setDeveloperOpen(true)}
          />
        ) : mainTab === 'recorder' ? (
          <LectureRecorderView
            lectures={lectures}
            onAddLecture={(lec) => {
              setLectures((prev) => [lec, ...prev]);
              if (authUser) {
                syncLectureToCloud(authUser.uid, lec).catch(() => {});
              }
            }}
            onUpdateLecture={(id, updater) => {
              let nextLec: LectureItem | undefined;
              setLectures((prev) =>
                prev.map((l) => {
                  if (l.id !== id) return l;
                  nextLec = updater(l);
                  return nextLec;
                })
              );
              if (authUser && nextLec) {
                syncLectureToCloud(authUser.uid, nextLec).catch(() => {});
              }
            }}
            onDeleteLecture={(id) => {
              setLectures((prev) => prev.filter((l) => l.id !== id));
              if (authUser) {
                deleteLectureFromCloud(authUser.uid, id).catch(() => {});
              }
            }}
            specialty={currentSpecialty}
            level={currentLevel}
            languageMode={activeChat.languageMode}
          />
        ) : mainTab === 'library' ? (
          <LibraryWorkspace
            references={config.references}
            selectedLanguage={activeChat.languageMode}
            favoriteReferences={userPrefs.favoriteReferences}
            onToggleFavorite={handleToggleFavoriteRef}
            onAskReferenceInChat={(refName) => {
              setBottomNav('ai');
              setMainTab('chat');
              updateChat(activeChat.id, (prev) => ({
                ...prev,
                sourceMode: 'medical_base',
              }));
              handleSendMessage(`اشرح لي موضوعاً طبياً مهماً موثقاً حسب مرجع ${refName}`);
            }}
          />
        ) : mainTab === 'tools' ? (
          <QuestionsWorkspace
            specialty={currentSpecialty}
            level={currentLevel}
            languageMode={activeChat.languageMode}
            fileMeta={activeChat.fileMeta}
            topicSummary={topicSummary}
            hasMessages={hasMessages}
            hasLectures={lectures.length > 0}
            examResults={examResults}
            onSaveExamResult={handleSaveExamResult}
            onOpenLectureRecorder={() => {
              setBottomNav('ai');
              setMainTab('recorder');
            }}
            onAskQuestionPromptInChat={(prompt) => {
              setBottomNav('ai');
              setMainTab(activeChat.sourceMode === 'file_only' ? 'file' : 'chat');
              handleSendMessage(prompt);
            }}
          />
      ) : mainTab === 'projects' ? (
        <ProjectAssistant />
        ) : (
          <ChatWorkspace
            chat={activeChat}
            specialty={currentSpecialty}
            level={currentLevel}
            isStreaming={isStreaming}
            isPreparingPdf={isPreparingPdf}
            smartSuggestions={userPrefs.smartSuggestions}
            openCameraTrigger={openCameraTrigger}
            errorBanner={errorBanner}
            onDismissError={() => setErrorBanner(null)}
            onSendMessage={handleSendMessage}
            onStopStreaming={handleStopStreaming}
            onChangeSourceMode={(mode: SourceMode) => {
              updateChat(activeChat.id, (prev) => ({ ...prev, sourceMode: mode }));
              handleUpdatePreferences({ sourceMode: mode });
              setMainTab(mode === 'file_only' ? 'file' : 'chat');
            }}
            onUploadPdf={handleUploadPdf}
            onRemovePdf={handleRemovePdf}
            onOpenLibraryTab={() => {
              setRightTab('library');
              setMainTab('library');
            }}
            onRetryLastFailed={handleRetryLastFailed}
          />
        )}

        <BottomNavBar
          activeNav={bottomNav}
          onSelectNav={handleSelectBottomNav}
          isArabic={isArabicUi}
        />
      </div>

      {/* Right Sidebar: Study Setup, Voice Tutor Option, Library (18), Review Tools */}
      <RightSidebar
        activeTab={rightTab}
        onChangeTab={setRightTab}
        specialties={config.specialties}
        levels={config.levels}
        references={config.references}
        selectedSpecialty={activeChat.specialtyId}
        selectedLevel={activeChat.levelId}
        selectedLanguage={activeChat.languageMode}
        selectedArabicRegister={activeChat.arabicRegister || userPrefs.arabicRegister}
        sourceMode={activeChat.sourceMode}
        fileMeta={activeChat.fileMeta}
        isOpen={rightOpenMobile}
        onCloseMobile={() => setRightOpenMobile(false)}
        onChangeSpecialty={(specialtyId) => {
          updateChat(activeChat.id, (prev) => ({ ...prev, specialtyId }));
          handleUpdatePreferences({ specialtyId });
        }}
        onChangeLevel={(levelId) => {
          updateChat(activeChat.id, (prev) => ({ ...prev, levelId }));
          handleUpdatePreferences({ levelId });
        }}
        onChangeLanguage={(languageMode) => {
          updateChat(activeChat.id, (prev) => ({ ...prev, languageMode }));
          handleUpdatePreferences({ languageMode });
        }}
        onChangeArabicRegister={(arabicRegister) => {
          updateChat(activeChat.id, (prev) => ({ ...prev, arabicRegister }));
          handleUpdatePreferences({ arabicRegister });
        }}
        onChangeSourceMode={(sourceMode) => {
          updateChat(activeChat.id, (prev) => ({ ...prev, sourceMode }));
          handleUpdatePreferences({ sourceMode });
          if (mainTab === 'chat' || mainTab === 'file') {
            setMainTab(sourceMode === 'file_only' ? 'file' : 'chat');
          }
        }}
        onUploadPdf={handleUploadPdf}
        onRemovePdf={handleRemovePdf}
        onQuickPrompt={(prompt) => {
          setBottomNav('ai');
          setMainTab(activeChat.sourceMode === 'file_only' ? 'file' : 'chat');
          handleSendMessage(prompt);
        }}
        onExportNotes={handleExportNotes}
        topicSummary={topicSummary}
        hasMessages={hasMessages}
        isVoiceTutorActive={bottomNav === 'voice'}
        onOpenVoiceTutor={() => setBottomNav('voice')}
      />

      {/* Hidden Developer Portal (PIN 1234) */}
      <DeveloperModal
        isOpen={developerOpen}
        onClose={() => setDeveloperOpen(false)}
        onConfigUpdated={fetchPublicConfig}
      />

      <OfflineIndicator />
    </div>
  );
}

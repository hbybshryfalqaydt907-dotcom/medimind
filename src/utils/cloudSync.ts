import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  ChatMessage,
  ChatSession,
  ExamResultItem,
  FileAttachmentFull,
  UserPreferences,
} from '../types/chat';
import type { LectureItem } from '../types/lecture';
import type { VoiceTutorPreferences } from '../types/voiceTutor';
import {
  DEFAULT_VOICE_PREFS,
  loadVoicePrefs,
  saveVoicePrefs,
} from '../components/VoiceTutorViewHelper';

export interface CloudUserProfileDoc {
  uid: string;
  displayName: string;
  email: string;
  specialtyId: UserPreferences['specialtyId'];
  levelId: UserPreferences['levelId'];
  languageMode: UserPreferences['languageMode'];
  arabicRegister: UserPreferences['arabicRegister'];
  sourceMode: UserPreferences['sourceMode'];
  isDark: boolean;
  smartNotifications: boolean;
  dataPrivacy: boolean;
  smartSuggestions: boolean;
  voiceTutorPrefs: VoiceTutorPreferences;
  favoriteReferences: string[];
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  specialtyId: 'medicine',
  levelId: 'year2',
  languageMode: 'mixed',
  arabicRegister: 'dialect',
  sourceMode: 'medical_base',
  isDark: true,
  smartNotifications: true,
  dataPrivacy: true,
  smartSuggestions: true,
  favoriteReferences: [],
};

function sanitizeFirestoreId(raw: string): string {
  const clean = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return clean || `id_${Date.now()}`;
}

function sanitizeMessagesForCloud(messages: ChatMessage[]): Array<Record<string, unknown>> {
  return messages.slice(-280).map((m) => {
    // Strip large inline image data URLs > 18KB so chat document stays safely under 1MB Firestore limit
    const compactImage =
      m.imageDataUrl && m.imageDataUrl.length <= 18000 ? m.imageDataUrl : undefined;
    return {
      id: String(m.id || '').slice(0, 120),
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: String(m.content || '').slice(0, 35000),
      createdAt: Number(m.createdAt || Date.now()),
      ...(m.fileName ? { fileName: String(m.fileName).slice(0, 200) } : {}),
      ...(m.sourceModeUsed ? { sourceModeUsed: m.sourceModeUsed } : {}),
      ...(compactImage ? { imageDataUrl: compactImage } : {}),
      ...(m.imageMimeType ? { imageMimeType: m.imageMimeType } : {}),
      ...(m.visionMode ? { visionMode: m.visionMode } : {}),
      ...(Array.isArray(m.groundingLinks) && m.groundingLinks.length > 0
        ? {
            groundingLinks: m.groundingLinks.slice(0, 6).map((g) => ({
              title: String(g.title || '').slice(0, 160),
              uri: String(g.uri || '').slice(0, 320),
            })),
          }
        : {}),
    };
  });
}

export async function ensureCloudUserProfile(params: {
  uid: string;
  displayName: string;
  email: string;
  initialPrefs?: Partial<UserPreferences>;
}): Promise<CloudUserProfileDoc> {
  const safeUid = sanitizeFirestoreId(params.uid);
  const userRef = doc(db, 'users', safeUid);
  const path = `users/${safeUid}`;

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const data = snap.data() as CloudUserProfileDoc;
      if (data.voiceTutorPrefs) {
        saveVoicePrefs(data.voiceTutorPrefs);
      }
      return data;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  const localVoice = loadVoicePrefs();
  const merged: CloudUserProfileDoc = {
    uid: safeUid,
    displayName: (params.displayName || 'طالب MediMind').trim().slice(0, 115),
    email: (params.email || '').trim().slice(0, 155),
    specialtyId: params.initialPrefs?.specialtyId || DEFAULT_USER_PREFERENCES.specialtyId,
    levelId: params.initialPrefs?.levelId || DEFAULT_USER_PREFERENCES.levelId,
    languageMode: params.initialPrefs?.languageMode || DEFAULT_USER_PREFERENCES.languageMode,
    arabicRegister:
      params.initialPrefs?.arabicRegister || DEFAULT_USER_PREFERENCES.arabicRegister,
    sourceMode: params.initialPrefs?.sourceMode || DEFAULT_USER_PREFERENCES.sourceMode,
    isDark: params.initialPrefs?.isDark ?? DEFAULT_USER_PREFERENCES.isDark,
    smartNotifications:
      params.initialPrefs?.smartNotifications ?? DEFAULT_USER_PREFERENCES.smartNotifications,
    dataPrivacy: params.initialPrefs?.dataPrivacy ?? DEFAULT_USER_PREFERENCES.dataPrivacy,
    smartSuggestions:
      params.initialPrefs?.smartSuggestions ?? DEFAULT_USER_PREFERENCES.smartSuggestions,
    voiceTutorPrefs: localVoice || DEFAULT_VOICE_PREFS,
    favoriteReferences: (params.initialPrefs?.favoriteReferences || []).slice(0, 50),
  };

  try {
    await setDoc(userRef, {
      ...merged,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  return merged;
}

export async function updateCloudUserProfile(
  uid: string,
  patch: Partial<Omit<CloudUserProfileDoc, 'uid'>>
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const path = `users/${safeUid}`;
  const allowed: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (patch.displayName !== undefined) {
    allowed.displayName = (patch.displayName.trim() || 'طالب MediMind').slice(0, 115);
  }
  if (patch.email !== undefined) allowed.email = patch.email.trim().slice(0, 155);
  if (patch.specialtyId !== undefined) allowed.specialtyId = patch.specialtyId;
  if (patch.levelId !== undefined) allowed.levelId = patch.levelId;
  if (patch.languageMode !== undefined) allowed.languageMode = patch.languageMode;
  if (patch.arabicRegister !== undefined) allowed.arabicRegister = patch.arabicRegister;
  if (patch.sourceMode !== undefined) allowed.sourceMode = patch.sourceMode;
  if (patch.isDark !== undefined) allowed.isDark = Boolean(patch.isDark);
  if (patch.smartNotifications !== undefined) {
    allowed.smartNotifications = Boolean(patch.smartNotifications);
  }
  if (patch.dataPrivacy !== undefined) allowed.dataPrivacy = Boolean(patch.dataPrivacy);
  if (patch.smartSuggestions !== undefined) {
    allowed.smartSuggestions = Boolean(patch.smartSuggestions);
  }
  if (patch.voiceTutorPrefs !== undefined) {
    allowed.voiceTutorPrefs = {
      configured: Boolean(patch.voiceTutorPrefs.configured),
      languageMode: patch.voiceTutorPrefs.languageMode,
      register: patch.voiceTutorPrefs.register,
      detectedDialect: String(patch.voiceTutorPrefs.detectedDialect || '').slice(0, 80),
    };
  }
  if (patch.favoriteReferences !== undefined) {
    allowed.favoriteReferences = patch.favoriteReferences
      .map((r) => String(r).slice(0, 115))
      .slice(0, 50);
  }

  try {
    await updateDoc(doc(db, 'users', safeUid), allowed);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function syncChatToCloud(uid: string, chat: ChatSession): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const safeChatId = sanitizeFirestoreId(chat.id);
  const path = `users/${safeUid}/chats/${safeChatId}`;
  const ref = doc(db, 'users', safeUid, 'chats', safeChatId);

  const basePayload: Record<string, unknown> = {
    id: safeChatId,
    ownerUid: safeUid,
    title: (chat.title || 'محادثة طبية جديدة').slice(0, 195),
    specialtyId: chat.specialtyId,
    levelId: chat.levelId,
    languageMode: chat.languageMode,
    arabicRegister: chat.arabicRegister || 'dialect',
    sourceMode: chat.sourceMode,
    messages: sanitizeMessagesForCloud(chat.messages),
    createdAtMs: Number(chat.createdAt || Date.now()),
    updatedAtMs: Number(chat.updatedAt || Date.now()),
  };

  if (chat.fileMeta?.name) {
    basePayload.fileName = String(chat.fileMeta.name).slice(0, 235);
    basePayload.fileSize = Number(chat.fileMeta.size || 0);
    if (chat.fileMeta.pdfId) {
      basePayload.filePdfId = sanitizeFirestoreId(chat.fileMeta.pdfId);
    }
    if (chat.fileMeta.totalPages) {
      basePayload.fileTotalPages = Number(chat.fileMeta.totalPages);
    }
  }

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        title: basePayload.title,
        specialtyId: basePayload.specialtyId,
        levelId: basePayload.levelId,
        languageMode: basePayload.languageMode,
        arabicRegister: basePayload.arabicRegister,
        sourceMode: basePayload.sourceMode,
        ...(basePayload.fileName ? { fileName: basePayload.fileName } : {}),
        ...(basePayload.fileSize !== undefined ? { fileSize: basePayload.fileSize } : {}),
        ...(basePayload.filePdfId ? { filePdfId: basePayload.filePdfId } : {}),
        ...(basePayload.fileTotalPages !== undefined
          ? { fileTotalPages: basePayload.fileTotalPages }
          : {}),
        messages: basePayload.messages,
        updatedAtMs: basePayload.updatedAtMs,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...basePayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteChatFromCloud(uid: string, chatId: string): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const safeChatId = sanitizeFirestoreId(chatId);
  const path = `users/${safeUid}/chats/${safeChatId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'chats', safeChatId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchCloudChats(uid: string): Promise<ChatSession[]> {
  const safeUid = sanitizeFirestoreId(uid);
  const path = `users/${safeUid}/chats`;
  try {
    const q = query(
      collection(db, 'users', safeUid, 'chats'),
      where('ownerUid', '==', safeUid),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          title: String(data.title || 'محادثة طبية جديدة'),
          createdAt: Number(data.createdAtMs || Date.now()),
          updatedAt: Number(data.updatedAtMs || Date.now()),
          specialtyId: data.specialtyId,
          levelId: data.levelId,
          languageMode: data.languageMode,
          arabicRegister: data.arabicRegister || 'dialect',
          sourceMode: data.sourceMode || 'medical_base',
          fileMeta: data.fileName
            ? {
                name: String(data.fileName),
                size: Number(data.fileSize || 0),
                mimeType: 'application/pdf',
                pdfId: data.filePdfId ? String(data.filePdfId) : undefined,
                totalPages: data.fileTotalPages ? Number(data.fileTotalPages) : undefined,
              }
            : null,
          messages: Array.isArray(data.messages) ? (data.messages as ChatMessage[]) : [],
        };
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function syncPdfToCloud(
  uid: string,
  attachment: FileAttachmentFull
): Promise<void> {
  if (!attachment.pdfId) return;
  const safeUid = sanitizeFirestoreId(uid);
  const safePdfId = sanitizeFirestoreId(attachment.pdfId);
  const path = `users/${safeUid}/pdfs/${safePdfId}`;
  const ref = doc(db, 'users', safeUid, 'pdfs', safePdfId);

  const payload = {
    pdfId: safePdfId,
    ownerUid: safeUid,
    name: (attachment.name || 'document.pdf').slice(0, 235),
    size: Number(attachment.size || 0),
    totalPages: Number(attachment.totalPages || 1),
    mode: String(attachment.mode || 'text').slice(0, 24),
    extractedText: String(attachment.extractedText || '').slice(0, 640000),
    ...(attachment.fileUri ? { fileUri: String(attachment.fileUri).slice(0, 500) } : {}),
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        name: payload.name,
        size: payload.size,
        totalPages: payload.totalPages,
        mode: payload.mode,
        extractedText: payload.extractedText,
        ...(payload.fileUri ? { fileUri: payload.fileUri } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchCloudPdf(
  uid: string,
  pdfId: string
): Promise<FileAttachmentFull | null> {
  const safeUid = sanitizeFirestoreId(uid);
  const safePdfId = sanitizeFirestoreId(pdfId);
  const path = `users/${safeUid}/pdfs/${safePdfId}`;
  try {
    const snap = await getDoc(doc(db, 'users', safeUid, 'pdfs', safePdfId));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      pdfId: String(d.pdfId),
      name: String(d.name),
      size: Number(d.size || 0),
      mimeType: 'application/pdf',
      totalPages: Number(d.totalPages || 1),
      mode: d.mode as FileAttachmentFull['mode'],
      extractedText: String(d.extractedText || ''),
      ...(d.fileUri ? { fileUri: String(d.fileUri) } : {}),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function syncLectureToCloud(
  uid: string,
  lec: LectureItem
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const safeLecId = sanitizeFirestoreId(lec.id);
  const path = `users/${safeUid}/lectures/${safeLecId}`;
  const ref = doc(db, 'users', safeUid, 'lectures', safeLecId);

  const payload: Record<string, unknown> = {
    id: safeLecId,
    ownerUid: safeUid,
    title: (lec.title || 'محاضرة طبية').slice(0, 235),
    createdAtMs: Number(lec.createdAt || Date.now()),
    durationSec: Number(lec.durationSec || 0),
    sourceType: lec.sourceType === 'upload' ? 'upload' : 'mic',
    segments: (lec.segments || []).slice(0, 580),
    qaMessages: (lec.qaMessages || []).slice(0, 180),
    ...(lec.doctorName ? { doctorName: lec.doctorName.slice(0, 155) } : {}),
    ...(lec.audioUrl ? { audioUrl: lec.audioUrl.slice(0, 500) } : {}),
    ...(lec.languageDetected ? { languageDetected: lec.languageDetected } : {}),
    ...(lec.summary ? { summary: lec.summary.slice(0, 115000) } : {}),
    ...(lec.professorExplanation
      ? { professorExplanation: lec.professorExplanation.slice(0, 115000) }
      : {}),
    ...(lec.focusPoints ? { focusPoints: lec.focusPoints.slice(0, 95) } : {}),
    ...(lec.quiz?.mcqs ? { quizMcqs: lec.quiz.mcqs.slice(0, 45) } : {}),
    ...(lec.quiz?.written ? { quizWritten: lec.quiz.written.slice(0, 25) } : {}),
    ...(lec.flashCards ? { flashCards: lec.flashCards.slice(0, 95) } : {}),
    ...(lec.mindMap ? { mindMap: lec.mindMap.slice(0, 58000) } : {}),
    ...(lec.revisionPlan ? { revisionPlan: lec.revisionPlan.slice(0, 58000) } : {}),
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const updatePayload = { ...payload };
      delete updatePayload.id;
      delete updatePayload.ownerUid;
      delete updatePayload.createdAtMs;
      await updateDoc(ref, {
        ...updatePayload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteLectureFromCloud(
  uid: string,
  lectureId: string
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const safeLecId = sanitizeFirestoreId(lectureId);
  const path = `users/${safeUid}/lectures/${safeLecId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'lectures', safeLecId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchCloudLectures(uid: string): Promise<LectureItem[]> {
  const safeUid = sanitizeFirestoreId(uid);
  const path = `users/${safeUid}/lectures`;
  try {
    const q = query(
      collection(db, 'users', safeUid, 'lectures'),
      where('ownerUid', '==', safeUid),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          title: String(data.title || 'محاضرة طبية'),
          doctorName: data.doctorName ? String(data.doctorName) : undefined,
          createdAt: Number(data.createdAtMs || Date.now()),
          durationSec: Number(data.durationSec || 0),
          sourceType: (data.sourceType === 'upload' ? 'upload' : 'mic') as LectureItem['sourceType'],
          audioUrl: data.audioUrl ? String(data.audioUrl) : undefined,
          languageDetected: data.languageDetected,
          segments: Array.isArray(data.segments) ? data.segments : [],
          summary: data.summary ? String(data.summary) : undefined,
          professorExplanation: data.professorExplanation
            ? String(data.professorExplanation)
            : undefined,
          focusPoints: Array.isArray(data.focusPoints) ? data.focusPoints : undefined,
          quiz:
            data.quizMcqs || data.quizWritten
              ? {
                  mcqs: Array.isArray(data.quizMcqs) ? data.quizMcqs : [],
                  written: Array.isArray(data.quizWritten) ? data.quizWritten : [],
                }
              : undefined,
          flashCards: Array.isArray(data.flashCards) ? data.flashCards : undefined,
          mindMap: data.mindMap ? String(data.mindMap) : undefined,
          revisionPlan: data.revisionPlan ? String(data.revisionPlan) : undefined,
          qaMessages: Array.isArray(data.qaMessages) ? data.qaMessages : [],
        };
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveExamResultToCloud(
  uid: string,
  item: ExamResultItem
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const safeExamId = sanitizeFirestoreId(item.id);
  const path = `users/${safeUid}/exams/${safeExamId}`;
  try {
    await setDoc(doc(db, 'users', safeUid, 'exams', safeExamId), {
      id: safeExamId,
      ownerUid: safeUid,
      examType: item.examType,
      topic: (item.topic || 'اختبار طبي').slice(0, 195),
      specialtyId: item.specialtyId,
      scorePercent: Math.max(0, Math.min(100, Math.round(item.scorePercent))),
      totalQuestions: Math.max(1, Math.min(200, Math.round(item.totalQuestions))),
      correctCount: Math.max(0, Math.min(200, Math.round(item.correctCount))),
      createdAtMs: Number(item.createdAtMs || Date.now()),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchCloudExamResults(uid: string): Promise<ExamResultItem[]> {
  const safeUid = sanitizeFirestoreId(uid);
  const path = `users/${safeUid}/exams`;
  try {
    const q = query(
      collection(db, 'users', safeUid, 'exams'),
      where('ownerUid', '==', safeUid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          examType: data.examType,
          topic: String(data.topic || 'اختبار طبي'),
          specialtyId: data.specialtyId,
          scorePercent: Number(data.scorePercent || 0),
          totalQuestions: Number(data.totalQuestions || 1),
          correctCount: Number(data.correctCount || 0),
          createdAtMs: Number(data.createdAtMs || Date.now()),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

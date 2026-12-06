import type { FileAttachmentFull } from '../types/chat';

const DB_NAME = 'medimind_files_db';
const STORE_NAME = 'pdf_files';
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveChatFile(chatId: string, file: FileAttachmentFull): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(file, chatId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.error('IndexedDB saveChatFile error:', err);
  }
}

export async function getChatFile(chatId: string): Promise<FileAttachmentFull | null> {
  try {
    const db = await openDb();
    return await new Promise<FileAttachmentFull | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(chatId);
      req.onsuccess = () => resolve((req.result as FileAttachmentFull) || null);
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.error('IndexedDB getChatFile error:', err);
    return null;
  }
}

export async function deleteChatFile(chatId: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(chatId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.error('IndexedDB deleteChatFile error:', err);
  }
}

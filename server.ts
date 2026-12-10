import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type, type Content, type Part } from '@google/genai';
import { extractText } from 'unpdf';
import {
  DEFAULT_APP_CONFIG,
  type AppConfig,
  type LanguageMode,
  type LevelId,
  type SourceMode,
  type SpecialtyId,
} from './src/data/medicalDefaults.ts';
import { registerLectureRoutes } from './src/server/lectureRoutes.ts';
import { registerVoiceTutorRoutes } from './src/server/voiceTutorRoutes.ts';
import { attachVoiceTutorLiveWs } from './src/server/voiceTutorLive.ts';
import { registerExamRoutes } from './src/server/examRoutes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DEVELOPER_PIN = process.env.DEVELOPER_PIN || '1234';
const CONFIG_DIR = process.env.VERCEL ? path.join('/tmp', 'medimind-data') : path.join(__dirname, 'data');
const CONFIG_PATH = path.join(CONFIG_DIR, 'medimind-config.json');

interface CachedPdfEntry {
  pdfId: string;
  name: string;
  totalPages: number;
  mode: 'text' | 'file_uri' | 'inline';
  extractedText?: string;
  fileUri?: string;
  dataBase64?: string;
  mimeType: string;
}

const pdfCache = new Map<string, CachedPdfEntry>();
const PDF_CACHE_DIR = path.join(CONFIG_DIR, 'pdf-cache');

function savePdfToCache(entry: CachedPdfEntry): void {
  if (pdfCache.size > 30) {
    const oldestKey = pdfCache.keys().next().value;
    if (oldestKey) pdfCache.delete(oldestKey);
  }
  pdfCache.set(entry.pdfId, entry);
  if (entry.mode === 'text' || entry.mode === 'file_uri') {
    try {
      if (!fs.existsSync(PDF_CACHE_DIR)) {
        fs.mkdirSync(PDF_CACHE_DIR, { recursive: true });
      }
      const safeId = entry.pdfId.replace(/[^a-zA-Z0-9_-]/g, '');
      fs.writeFileSync(path.join(PDF_CACHE_DIR, `${safeId}.json`), JSON.stringify(entry), 'utf-8');
    } catch {
      // Non-fatal disk cache write failure
    }
  }
}

function getPdfFromCache(pdfId?: string): CachedPdfEntry | undefined {
  if (!pdfId) return undefined;
  const mem = pdfCache.get(pdfId);
  if (mem) return mem;
  const safeId = pdfId.replace(/[^a-zA-Z0-9_-]/g, '');
  const filePath = path.join(PDF_CACHE_DIR, `${safeId}.json`);
  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as CachedPdfEntry;
      pdfCache.set(pdfId, parsed);
      return parsed;
    }
  } catch {
    // Ignore corrupt cache
  }
  return undefined;
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

function loadConfig(): AppConfig {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const raw = fs.readFileSync(CONFIG_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<AppConfig>;
      return {
        masterPrompt:
          typeof parsed.masterPrompt === 'string' && parsed.masterPrompt.trim()
            ? parsed.masterPrompt
            : DEFAULT_APP_CONFIG.masterPrompt,
        specialties:
          Array.isArray(parsed.specialties) && parsed.specialties.length > 0
            ? parsed.specialties
            : DEFAULT_APP_CONFIG.specialties,
        levels:
          Array.isArray(parsed.levels) && parsed.levels.length > 0
            ? parsed.levels
            : DEFAULT_APP_CONFIG.levels,
        references:
          Array.isArray(parsed.references) && parsed.references.length > 0
            ? parsed.references
            : DEFAULT_APP_CONFIG.references,
      };
    }
  } catch (err) {
    console.error('Failed to read persisted config, using defaults:', err);
  }
  return structuredClone(DEFAULT_APP_CONFIG);
}

function saveConfig(config: AppConfig): void {
  try {
    if (!fs.existsSync(CONFIG_DIR)) {
      fs.mkdirSync(CONFIG_DIR, { recursive: true });
    }
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to save config:', err);
  }
}

function isReexplainRequest(text: string): boolean {
  const lower = text.toLowerCase();
  const triggers = [
    'ما فهمت',
    'مش فاهم',
    'مو فاهم',
    'لم أفهم',
    'عيدها',
    'أعدها',
    'بطريقة ثانية',
    'شرح ثاني',
    'أبسط',
    "didn't understand",
    'dont understand',
    "don't understand",
    'explain again',
    'simpler',
  ];
  return triggers.some((t) => lower.includes(t));
}

function buildSystemInstruction(params: {
  config: AppConfig;
  specialtyId: SpecialtyId;
  levelId: LevelId;
  languageMode: LanguageMode;
  arabicRegister?: 'dialect' | 'fusha';
  sourceMode: SourceMode;
  hasFile: boolean;
  fileName?: string;
  reexplaining: boolean;
  hasImage?: boolean;
  visionMode?: string;
}): string {
  const {
    config,
    specialtyId,
    levelId,
    languageMode,
    arabicRegister = 'dialect',
    sourceMode,
    hasFile,
    fileName,
    reexplaining,
    hasImage,
    visionMode,
  } = params;

  const specialty =
    config.specialties.find((s) => s.id === specialtyId) || config.specialties[0];
  const level = config.levels.find((l) => l.id === levelId) || config.levels[0];
  const activeRefs = config.references.filter((r) => r.enabled);

  const registerNote =
    languageMode === 'en'
      ? ''
      : arabicRegister === 'fusha'
        ? ' ARABIC STYLE: Use clear, eloquent Modern Standard Arabic (العربية الفصحى المبسطة) throughout.'
        : ' ARABIC STYLE: Speak naturally and warmly in everyday friendly Arabic dialect (بلهجة الطالب القريبة والمريحة، مثل الأردنية/الشامية أو مطابقة لهجة كلام الطالب تلقائياً) while keeping scientific precision.';

  const languageRule =
    languageMode === 'ar'
      ? `LANGUAGE MODE: Arabic Only. Write your entire explanation and headings in clear, natural Arabic. Translate or explain medical concepts in Arabic without English jargon unless strictly necessary.${registerNote}`
      : languageMode === 'en'
        ? 'LANGUAGE MODE: English Only. Write your entire explanation, headings, comprehension checks ("Did that make sense, or should I explain it another way?"), and closing prompt ("Would you like an illustrative diagram, a patient case story, or practice questions?") in clear, inspiring English.'
        : `LANGUAGE MODE: Arabic + English Mixed. Explain warmly and naturally in Arabic while keeping accurate English medical terms in parentheses or inline where clinically helpful (e.g., غشاء المايلين (Myelin Sheath)). Keep comprehension check ("فهمت؟ ولا أعيدها بطريقة ثانية؟") and closing prompt ("بدك رسمة توضيحية؟ بدك قصة مريض؟ بدك أسئلة تدرب عليها؟") in Arabic.${registerNote}`;

  let sourceRule = '';
  if (hasImage && (!hasFile || sourceMode !== 'file_only')) {
    sourceRule = `SOURCE MODE: MULTIMODAL MEDICAL CAMERA / PHOTO ANALYSIS + STRONG MEDICAL BASE.
Analyze the attached photograph/image with extreme precision using verified medical knowledge from the active library below${hasFile ? ` (and cross-reference the attached PDF "${fileName}" if relevant)` : ''}.
Active Authoritative Medical Library:
${activeRefs.map((r) => `- ${r.name}: ${r.url}`).join('\n')}`;
  } else if (sourceMode === 'file_only') {
    if (reexplaining && hasFile) {
      sourceRule = `SOURCE MODE: Re-explaining from ZERO using BOTH the uploaded PDF ("${fileName || 'student file'}") AND the strong Medical Base. Cite page numbers from the PDF wherever applicable (e.g. صفحة 4) AND cite authoritative medical references at the end. Use a completely NEW teaching method (story, visual mental picture/diagram, patient case, or analogy).`;
    } else if (hasFile) {
      sourceRule = `SOURCE MODE: STRICT FILE ONLY ("اشرحلي من ملفي").
You MUST explain ONLY from the attached PDF document ("${fileName || 'student file'}").
- The uploaded file comes FIRST.
- Always cite the exact page number(s) from the PDF for every section or fact you explain (e.g. "(صفحة 3)" or "(Page 3)").
- Do NOT bring in outside facts unless the student explicitly asks to re-explain because they didn't understand.
- If the student asks about something not present in the attached PDF, honestly say it is not covered in the uploaded file ("هذا الموضوع غير مذكور في الملف المرفق") and offer to switch to the Medical Base if they want.`;
    } else {
      sourceRule = `SOURCE MODE: FILE ONLY SELECTED, BUT NO PDF ATTACHED YET.
If the student sends a casual greeting, reply naturally. If they ask a medical question or to explain their file, warmly ask them to upload their PDF file using the paperclip/PDF button (or switch to "اسأل من القاعدة الطبية").`;
    }
  } else {
    sourceRule = `SOURCE MODE: STRONG MEDICAL BASE ("اسأل من القاعدة الطبية").
Answer using the verified authoritative medical references listed below${hasFile ? ` (and you may also align with the attached file "${fileName}" if relevant to the student's question)` : ''}.
Active Authoritative Medical Library:
${activeRefs.map((r) => `- ${r.name}: ${r.url}`).join('\n')}`;
  }

  const visionHintMap: Record<string, string> = {
    explain_text:
      'CAMERA FOCUS: Read every visible line/formula/table in the image accurately and explain it thoroughly.',
    solve_questions:
      'CAMERA FOCUS: Solve every question visible in the photo step-by-step, state the final answer clearly, and explain why each distractor is incorrect.',
    identify_equipment:
      'CAMERA FOCUS: Identify the exact medical tool, device, supply, or medication shown (Arabic + English names), its purpose, components, usage, and safety precautions.',
    clinical_symptom:
      'CAMERA FOCUS: Carefully describe the objective visual clinical findings/symptoms/test values, provide prioritized differentials, highlight urgent Red Flags, and include a clear clinical safety reminder.',
    auto:
      'CAMERA FOCUS: Automatically detect whether the image contains text/notes, exam questions, medical equipment/medications, or clinical symptoms/results, and deliver an ultra-accurate, complete response.',
  };

  const visionDirective = hasImage
    ? `\n\n${visionHintMap[visionMode || 'auto'] || visionHintMap.auto}\nIf any critical detail in the photo is blurry or cut off, explicitly state what is unclear rather than guessing.`
    : '';

  return `${config.masterPrompt}

CURRENT STUDENT PROFILE:
- Specialty: ${specialty ? `${specialty.nameEn} (${specialty.nameAr})` : specialtyId}
  Specialty Focus: ${specialty?.focusInstruction || ''}
- Academic Level: ${level ? `${level.nameEn} (${level.nameAr})` : levelId}
  Pedagogical Depth: ${level?.pedagogyInstruction || ''}
- ${languageRule}

${sourceRule}${visionDirective}

TECHNICAL OUTPUT RULES:
- Never output ** (double asterisks) anywhere. Keep formatting clean, structured, and easy to scan.
- For illustrative diagrams: output strictly [SVG_DIAGRAM title="..."]<svg viewBox="0 0 720 420" xmlns="http://www.w3.org/2000/svg">...</svg>[/SVG_DIAGRAM] with NO markdown code fences, NO XML comments (<!-- -->), NO unescaped "&" characters, and ALWAYS close both </svg> and [/SVG_DIAGRAM].
- For PDF or Word file creation requests: output the full structured document inside [DOCUMENT title="..." subtitle="..."]...[/DOCUMENT] so the student gets direct Download PDF and Download Word buttons.`;
}

function stripStars(text: string): string {
  return text.replace(/\*\*/g, '');
}

function prepareTextForSpeech(rawText: string): string {
  let cleaned = rawText
    .replace(/\[SVG_DIAGRAM[\s\S]*?(?:\[\/SVG_DIAGRAM\]|<\/SVG_DIAGRAM>|<\/svg>)/gi, '')
    .replace(/\[DOCUMENT[^\]]*\]|\[\/DOCUMENT\]|<\/DOCUMENT>/gi, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*/g, '')
    .replace(/[*_`~]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (cleaned.length > 2400) {
    const cut = cleaned.slice(0, 2400);
    const lastPeriod = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('؟'), cut.lastIndexOf('!'));
    cleaned = lastPeriod > 1200 ? cut.slice(0, lastPeriod + 1) : cut;
  }
  return cleaned;
}

function selectRelevantPdfContext(
  extractedText: string,
  userQuery: string,
  totalPages?: number
): string {
  const MAX_CHARS = 36000;
  const pageBlocks = extractedText.split(/(?====\s*الصفحة\s+\d+\s+\(Page\s+\d+\)\s*===)/);

  // If the student asks for specific page numbers (e.g. "صفحة 5" or "page 12" or "ص 3-6")
  const rangeMatch = userQuery.match(/(?:صفح[ةه]|ص|pages?|p\.?)\s*(\d+)\s*(?:-|إلى|to)\s*(\d+)/i);
  const singleMatches = [...userQuery.matchAll(/(?:صفح[ةه]|ص|pages?|p\.?)\s*(\d+)/gi)].map((m) =>
    Number(m[1])
  );

  const requestedPages = new Set<number>();
  if (rangeMatch) {
    const start = Math.max(1, Number(rangeMatch[1]));
    const end = Math.min(start + 12, Number(rangeMatch[2]));
    for (let p = start; p <= end; p++) requestedPages.add(p);
  }
  for (const p of singleMatches) {
    if (p >= 1) {
      if (p > 1) requestedPages.add(p - 1);
      requestedPages.add(p);
      requestedPages.add(p + 1);
    }
  }

  if (requestedPages.size > 0 && pageBlocks.length > 1) {
    const picked = pageBlocks.filter((block) => {
      const m = block.match(/===\s*الصفحة\s+(\d+)/);
      return m ? requestedPages.has(Number(m[1])) : false;
    });
    if (picked.length > 0) {
      const joined = picked.join('\n\n');
      if (joined.length <= MAX_CHARS) {
        return joined;
      }
      return joined.slice(0, MAX_CHARS);
    }
  }

  if (extractedText.length <= MAX_CHARS) {
    return extractedText;
  }

  if (pageBlocks.length > 1) {
    let acc = '';
    let includedCount = 0;
    for (const block of pageBlocks) {
      if (!block.trim()) continue;
      if (acc.length + block.length > MAX_CHARS && includedCount > 0) break;
      acc += (acc ? '\n\n' : '') + block;
      includedCount++;
    }
    return `${acc}\n\n[ملاحظة للنظام: الملف يحتوي على ${totalPages || pageBlocks.length} صفحة، وتم تمرير أول ${includedCount} صفحة للسرعة الفائقة؛ أخبر الطالب في النهاية أنه يمكنه طلب شرح أي رقم صفحة تالية مباشرة مثل "اشرح صفحة ${includedCount + 1}".]`;
  }

  return `${extractedText.slice(0, MAX_CHARS)}\n\n[... تم الاكتفاء بالجزء الأول لسرعة الشرح؛ اطلب رقم الصفحة التالية للاستمرار ...]`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '35mb' }));
  registerLectureRoutes(app, { ai, loadConfig, dataDir: CONFIG_DIR });
  registerVoiceTutorRoutes(app, { ai, ttsAi, loadConfig, getPdfFromCache });
  registerExamRoutes(app, { ai, loadConfig, getPdfFromCache });

  app.get('/api/config', (_req, res) => {
    const cfg = loadConfig();
    res.json({
      specialties: cfg.specialties.filter((s) => s.enabled),
      levels: cfg.levels,
      references: cfg.references.filter((r) => r.enabled),
    });
  });

  app.post('/api/developer/auth', (req, res) => {
    const { pin } = req.body as { pin?: string };
    if (!pin || pin !== DEVELOPER_PIN) {
      res.status(401).json({ error: 'Invalid developer PIN.' });
      return;
    }
    const cfg = loadConfig();
    res.json({ ok: true, config: cfg });
  });

  app.post('/api/developer/config', (req, res) => {
    const { pin, config } = req.body as { pin?: string; config?: AppConfig };
    if (!pin || pin !== DEVELOPER_PIN) {
      res.status(401).json({ error: 'Unauthorized: invalid developer PIN.' });
      return;
    }
    if (
      !config ||
      typeof config.masterPrompt !== 'string' ||
      !Array.isArray(config.specialties) ||
      !Array.isArray(config.levels) ||
      !Array.isArray(config.references)
    ) {
      res.status(400).json({ error: 'Invalid configuration payload.' });
      return;
    }
    saveConfig(config);
    res.json({ ok: true, config });
  });

  app.post('/api/developer/reset', (req, res) => {
    const { pin } = req.body as { pin?: string };
    if (!pin || pin !== DEVELOPER_PIN) {
      res.status(401).json({ error: 'Unauthorized: invalid developer PIN.' });
      return;
    }
    const fresh = structuredClone(DEFAULT_APP_CONFIG);
    saveConfig(fresh);
    res.json({ ok: true, config: fresh });
  });

  app.post('/api/pdf/register-text', (req, res) => {
    const { name, totalPages, extractedText } = req.body as {
      name?: string;
      totalPages?: number;
      extractedText?: string;
    };
    if (!extractedText || typeof extractedText !== 'string') {
      res.status(400).json({ error: 'Extracted PDF text is required.' });
      return;
    }

    const safeName = name || 'document.pdf';
    const pdfId = `pdf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const trimmedText =
      extractedText.length > 180000
        ? `${extractedText.slice(0, 180000)}\n\n[... تم اختصار بقية الصفحات لطول الملف ...]`
        : extractedText;

    const entry: CachedPdfEntry = {
      pdfId,
      name: safeName,
      totalPages: typeof totalPages === 'number' && totalPages > 0 ? totalPages : 1,
      mode: 'text',
      extractedText: trimmedText,
      mimeType: 'application/pdf',
    };
    savePdfToCache(entry);

    res.json({
      pdfId,
      totalPages: entry.totalPages,
      mode: 'text',
    });
  });

  async function processPdfBuffer(
    safeName: string,
    buffer: Buffer,
    dataBase64Fallback?: string
  ): Promise<{
    pdfId: string;
    totalPages: number;
    mode: 'text' | 'file_uri' | 'inline';
    extractedText?: string;
    fileUri?: string;
  }> {
    const pdfId = `pdf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const uint8 = new Uint8Array(buffer);
    const parsed = await extractText(uint8, { mergePages: false });
    const pages = Array.isArray(parsed.text) ? parsed.text : [];
    const totalPages = parsed.totalPages || pages.length || 1;

    const formattedPages = pages
      .map((pageText, idx) => {
        const clean = String(pageText || '').replace(/\s+/g, ' ').trim();
        return clean ? `=== الصفحة ${idx + 1} (Page ${idx + 1}) ===\n${clean}` : '';
      })
      .filter(Boolean);

    const combinedText = formattedPages.join('\n\n');
    const nonSpaceChars = combinedText.replace(/\s+/g, '').length;

    if (nonSpaceChars >= 80) {
      const trimmedText =
        combinedText.length > 180000
          ? `${combinedText.slice(0, 180000)}\n\n[... تم اختصار بقية الصفحات لطول الملف ...]`
          : combinedText;

      const entry: CachedPdfEntry = {
        pdfId,
        name: safeName,
        totalPages,
        mode: 'text',
        extractedText: trimmedText,
        mimeType: 'application/pdf',
      };
      savePdfToCache(entry);

      return {
        pdfId,
        totalPages,
        mode: 'text',
        extractedText: trimmedText,
      };
    }

    if (process.env.GEMINI_API_KEY) {
      try {
        let uploaded = await ai.files.upload({
          file: new Blob([new Uint8Array(buffer)], { type: 'application/pdf' }),
          config: {
            mimeType: 'application/pdf',
            displayName: safeName,
          },
        });
        if (uploaded.name && uploaded.state === 'PROCESSING') {
          const uploadedName = uploaded.name;
          for (let poll = 0; poll < 6; poll++) {
            await new Promise((r) => setTimeout(r, 800));
            uploaded = await ai.files.get({ name: uploadedName });
            if (uploaded.state !== 'PROCESSING') break;
          }
        }
        if (uploaded.uri) {
          const entry: CachedPdfEntry = {
            pdfId,
            name: safeName,
            totalPages,
            mode: 'file_uri',
            fileUri: uploaded.uri,
            mimeType: 'application/pdf',
          };
          savePdfToCache(entry);
          return {
            pdfId,
            totalPages,
            mode: 'file_uri',
            fileUri: uploaded.uri,
          };
        }
      } catch (uploadErr) {
        console.warn('Gemini Files API upload failed, caching inline PDF:', uploadErr);
      }
    }

    const base64Data = dataBase64Fallback || buffer.toString('base64');
    const entry: CachedPdfEntry = {
      pdfId,
      name: safeName,
      totalPages,
      mode: 'inline',
      dataBase64: base64Data,
      mimeType: 'application/pdf',
    };
    savePdfToCache(entry);
    return { pdfId, totalPages, mode: 'inline' };
  }

  app.post(
    '/api/pdf/prepare-binary',
    express.raw({ type: ['application/pdf', 'application/octet-stream'], limit: '25mb' }),
    async (req, res) => {
      const bodyBuffer = Buffer.isBuffer(req.body) ? req.body : null;
      if (!bodyBuffer || bodyBuffer.length === 0) {
        res.status(400).json({ error: 'PDF binary data is required.' });
        return;
      }
      const rawName = typeof req.query.name === 'string' ? req.query.name : 'document.pdf';
      try {
        const result = await processPdfBuffer(rawName, bodyBuffer);
        res.json(result);
      } catch (err) {
        console.error('PDF binary prepare error:', err);
        res.status(500).json({ error: 'تعذر تجهيز ملف PDF. يرجى المحاولة مرة أخرى.' });
      }
    }
  );

  app.post('/api/pdf/prepare', async (req, res) => {
    const { name, dataBase64 } = req.body as { name?: string; dataBase64?: string };
    if (!dataBase64 || typeof dataBase64 !== 'string') {
      res.status(400).json({ error: 'PDF data is required.' });
      return;
    }

    try {
      const buffer = Buffer.from(dataBase64, 'base64');
      const result = await processPdfBuffer(name || 'document.pdf', buffer, dataBase64);
      res.json(result);
    } catch (err) {
      console.error('PDF prepare error:', err);
      res.status(500).json({ error: 'تعذر تجهيز ملف PDF. يرجى المحاولة مرة أخرى.' });
    }
  });

  app.post('/api/chat', async (req, res) => {
    const body = req.body as {
      messages?: Array<{
        role: 'user' | 'assistant';
        content: string;
        imageDataUrl?: string;
        imageMimeType?: string;
        visionMode?: string;
      }>;
      specialtyId?: SpecialtyId;
      levelId?: LevelId;
      languageMode?: LanguageMode;
      arabicRegister?: 'dialect' | 'fusha';
      sourceMode?: SourceMode;
      fileAttachment?: {
        name: string;
        mimeType?: string;
        pdfId?: string;
        totalPages?: number;
        extractedText?: string;
        fileUri?: string;
        dataBase64?: string;
      } | null;
    };

    const messages = Array.isArray(body.messages) ? body.messages : [];
    if (messages.length === 0) {
      res.status(400).json({ error: 'No messages provided.' });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const cfg = loadConfig();
    const specialtyId: SpecialtyId = body.specialtyId || 'medicine';
    const levelId: LevelId = body.levelId || 'year2';
    const languageMode: LanguageMode = body.languageMode || 'mixed';
    const arabicRegister: 'dialect' | 'fusha' =
      body.arabicRegister === 'fusha' ? 'fusha' : 'dialect';
    const sourceMode: SourceMode = body.sourceMode || 'medical_base';
    const rawAttachment = body.fileAttachment || null;
    const cachedPdf = getPdfFromCache(rawAttachment?.pdfId);

    const resolvedExtractedText = rawAttachment?.extractedText || cachedPdf?.extractedText;
    const resolvedFileUri = rawAttachment?.fileUri || cachedPdf?.fileUri;
    const resolvedBase64 = rawAttachment?.dataBase64 || cachedPdf?.dataBase64;
    const resolvedFileName = rawAttachment?.name || cachedPdf?.name;
    const resolvedPages = rawAttachment?.totalPages || cachedPdf?.totalPages;
    const hasFile = Boolean(resolvedExtractedText || resolvedFileUri || resolvedBase64);

    const lastUserObj = [...messages].reverse().find((m) => m.role === 'user');
    const lastUserMessage = lastUserObj?.content || '';
    const reexplaining = isReexplainRequest(lastUserMessage);
    const hasImage = messages.some((m) => Boolean(m.imageDataUrl));
    const activeVisionMode = lastUserObj?.visionMode;

    const systemInstruction = buildSystemInstruction({
      config: cfg,
      specialtyId,
      levelId,
      languageMode,
      arabicRegister,
      sourceMode,
      hasFile,
      fileName: resolvedFileName,
      reexplaining,
      hasImage,
      visionMode: activeVisionMode,
    });

    const ALLOWED_IMAGE_MIMES = new Set([
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
    ]);

    const lastUserIdx = messages.map((m) => m.role).lastIndexOf('user');
    const contents: Content[] = messages.map((msg, idx) => {
      const parts: Part[] = [{ text: msg.content }];

      if (msg.role === 'user' && msg.imageDataUrl) {
        const dataUrlMatch = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/.exec(
          msg.imageDataUrl
        );
        const rawMime =
          dataUrlMatch?.[1]?.toLowerCase() ||
          msg.imageMimeType?.toLowerCase() ||
          'image/jpeg';
        const safeMime = ALLOWED_IMAGE_MIMES.has(rawMime) ? rawMime : 'image/jpeg';
        const base64Data = dataUrlMatch ? dataUrlMatch[2] : msg.imageDataUrl;
        if (base64Data && base64Data.length > 16) {
          parts.unshift({
            inlineData: {
              mimeType: safeMime,
              data: base64Data,
            },
          });
        }
      }

      if (idx === lastUserIdx && msg.role === 'user' && hasFile) {
        if (resolvedExtractedText) {
          const focusedPdfText = selectRelevantPdfContext(
            resolvedExtractedText,
            lastUserMessage,
            resolvedPages
          );
          parts.unshift({
            text: `[محتوى الملف المرفق: "${resolvedFileName || 'document.pdf'}"${resolvedPages ? ` — ${resolvedPages} صفحات` : ''}]\n\n${focusedPdfText}\n\n[نهاية محتوى الملف المرفق]`,
          });
        } else if (resolvedFileUri) {
          parts.unshift({
            fileData: {
              fileUri: resolvedFileUri,
              mimeType: 'application/pdf',
            },
          });
        } else if (resolvedBase64) {
          parts.unshift({
            inlineData: {
              mimeType: rawAttachment?.mimeType || 'application/pdf',
              data: resolvedBase64,
            },
          });
        }
      }
      return {
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts,
      };
    });

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(': connected\n\n');

    let clientClosed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
      }
    });

    const keepaliveTimer = setInterval(() => {
      if (!clientClosed && !res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 3000);

    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    const extractErrorText = (err: unknown): string => {
      if (!err || typeof err !== 'object') return String(err || '');
      const e = err as { status?: number; code?: number; message?: string; name?: string };
      return `${e.name || ''} ${e.status || ''} ${e.code || ''} ${e.message || ''}`.toUpperCase();
    };

    const isQuotaError = (err: unknown): boolean => {
      const text = extractErrorText(err);
      return text.includes('429') || text.includes('RESOURCE_EXHAUSTED') || text.includes('QUOTA');
    };

    const isUnavailableError = (err: unknown): boolean => {
      const text = extractErrorText(err);
      return (
        text.includes('503') ||
        text.includes('502') ||
        text.includes('504') ||
        text.includes('500') ||
        text.includes('UNAVAILABLE') ||
        text.includes('HIGH DEMAND') ||
        text.includes('OVERLOADED') ||
        text.includes('TIMEOUT') ||
        text.includes('ABORT') ||
        text.includes('ECONNRESET')
      );
    };

    const isRetryableError = (err: unknown): boolean =>
      isQuotaError(err) || isUnavailableError(err);

    const formatFriendlyError = (err: unknown): string => {
      if (isQuotaError(err)) {
        return 'تم تجاوز حد الطلبات المؤقت لخدمة الذكاء الاصطناعي. يرجى الانتظار قليلاً والمحاولة مرة أخرى، أو التحقق من Settings > Secrets.';
      }
      if (isUnavailableError(err)) {
        return 'تشهد خوادم الذكاء الاصطناعي ضغطاً مؤقتاً حالياً أو استغرق الطلب وقتاً طويلاً. يرجى المحاولة مرة أخرى بعد لحظات.';
      }
      const text = extractErrorText(err);
      if (text.includes('API_KEY_INVALID') || text.includes('PERMISSION_DENIED') || text.includes('403')) {
        return 'يرجى التحقق من صلاحية مفتاح API في لوحة Settings > Secrets.';
      }
      return 'تعذر توليد الإجابة حالياً، يرجى المحاولة مرة أخرى.';
    };

    const attempts: Array<{ model: string; delayMs: number; firstChunkTimeoutMs: number }> = [
      { model: 'gemini-4-hydrogen', delayMs: 0, firstChunkTimeoutMs: 6500 },
      { model: 'gemini-3.1-flash-lite', delayMs: 0, firstChunkTimeoutMs: 16000 },
      { model: 'gemini-3.1-flash-lite', delayMs: 400, firstChunkTimeoutMs: 18000 },
    ];

    let lastErr: unknown = null;
    let streamedAnyChunk = false;

    try {
      for (let i = 0; i < attempts.length; i++) {
        if (clientClosed) break;
        const attempt = attempts[i];
        if (attempt.delayMs > 0) {
          await sleep(attempt.delayMs);
        }

        const attemptAbort = new AbortController();
        const firstTokenTimer = setTimeout(() => {
          attemptAbort.abort(new Error('FIRST_TOKEN_TIMEOUT'));
        }, attempt.firstChunkTimeoutMs);

        try {
          const stream = await ai.models.generateContentStream({
            model: attempt.model,
            contents,
            config: {
              systemInstruction,
              ...(attempt.model === 'gemini-4-hydrogen'
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : {}),
              abortSignal: attemptAbort.signal,
            },
          });

          const groundingLinks: Array<{ title: string; uri: string }> = [];

          for await (const chunk of stream) {
            if (clientClosed) break;
            const chunkText = chunk.text ? stripStars(chunk.text) : '';
            if (chunkText) {
              if (!streamedAnyChunk) {
                clearTimeout(firstTokenTimer);
                streamedAnyChunk = true;
              }
              res.write(`data: ${JSON.stringify({ type: 'delta', text: chunkText })}\n\n`);
            }
            const chunks = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks;
            if (Array.isArray(chunks)) {
              for (const g of chunks) {
                if (g.web?.uri && !groundingLinks.some((l) => l.uri === g.web?.uri)) {
                  groundingLinks.push({
                    title: g.web.title || g.web.uri,
                    uri: g.web.uri,
                  });
                }
              }
            }
          }

          clearTimeout(firstTokenTimer);
          if (!clientClosed && !res.writableEnded) {
            res.write(
              `data: ${JSON.stringify({ type: 'done', groundingLinks: groundingLinks.slice(0, 5) })}\n\n`
            );
            res.end();
          }
          return;
        } catch (err: unknown) {
          clearTimeout(firstTokenTimer);
          lastErr = err;
          const isLast = i === attempts.length - 1;
          if (clientClosed || isLast || streamedAnyChunk || !isRetryableError(err)) {
            console.error(`Gemini chat stream error (model=${attempt.model}):`, err);
            break;
          } else {
            console.warn(
              `Gemini transient fallback triggered (model=${attempt.model}); trying next option.`
            );
          }
        }
      }

      if (!clientClosed && !res.writableEnded) {
        res.write(`data: ${JSON.stringify({ type: 'error', error: formatFriendlyError(lastErr) })}\n\n`);
        res.end();
      }
    } finally {
      clearInterval(keepaliveTimer);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  app.post('/api/tts', async (req, res) => {
    const { text, languageMode } = req.body as { text?: string; languageMode?: LanguageMode };
    if (!text || !text.trim()) {
      res.status(400).json({ error: 'Text is required for speech generation.' });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const spokenText = prepareTextForSpeech(text);
    if (!spokenText) {
      res.status(400).json({ error: 'No speakable text found.' });
      return;
    }

    const voiceName = languageMode === 'en' ? 'Charon' : 'Kore';
    const style =
      languageMode === 'en'
        ? 'Warm, articulate, inspiring medical professor explaining clearly to a student'
        : 'أستاذ طب دافئ، واضح النبرة، يشرح بحماس وبساطة للطالب';

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        if (attempt > 0) {
          await new Promise((r) => setTimeout(r, 1000));
        }
        const response = await ttsAi.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: spokenText,
                  speechMetadata: { style },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        });

        const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (!base64Audio) {
          res.status(502).json({ error: 'No audio returned by TTS model.' });
          return;
        }

        res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
        return;
      } catch (err: unknown) {
        console.error(`Gemini TTS error (attempt ${attempt + 1}):`, err);
        if (attempt === 1) {
          const message = err instanceof Error ? err.message : 'Speech synthesis failed.';
          res.status(500).json({ error: message });
          return;
        }
      }
    }
  });

  app.post('/api/quiz', async (req, res) => {
    const body = req.body as {
      topicSummary?: string;
      specialtyId?: SpecialtyId;
      levelId?: LevelId;
      languageMode?: LanguageMode;
      pdfId?: string;
    };

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      return;
    }

    const cfg = loadConfig();
    const specialty = cfg.specialties.find((s) => s.id === body.specialtyId) || cfg.specialties[0];
    const level = cfg.levels.find((l) => l.id === body.levelId) || cfg.levels[0];
    const cachedPdf = getPdfFromCache(body.pdfId);
    const topicContext = (body.topicSummary || '').trim();
    const pdfSnippet = cachedPdf?.extractedText ? cachedPdf.extractedText.slice(0, 14000) : '';

    if (!topicContext && !pdfSnippet) {
      res.status(400).json({ error: 'ابدأ محادثة أو ارفع ملفاً أولاً لتوليد أسئلة مخصصة له.' });
      return;
    }

    const langRule =
      body.languageMode === 'en'
        ? 'Write questions, options, and explanations in clear clinical English.'
        : body.languageMode === 'ar'
          ? 'اكتب الأسئلة والخيارات والشرح باللغة العربية الواضحة.'
          : 'اكتب الأسئلة والشرح بالعربية الواضحة مع إبقاء المصطلحات الطبية بالإنجليزية عند الحاجة.';

    const prompt = `Generate 4 high-yield clinical/academic multiple-choice questions for a ${specialty?.nameEn} student at level "${level?.nameEn}".
${langRule}
Never use ** stars anywhere.
${pdfSnippet ? `Base the questions on this lecture content:\n${pdfSnippet}\n` : ''}
${topicContext ? `Recent study topic context:\n${topicContext}` : ''}`;

    const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
    let lastError: unknown = null;

    for (const model of models) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            ...(model === 'gemini-4-hydrogen'
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  options: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  correctIndex: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                  reference: { type: Type.STRING },
                },
                required: ['question', 'options', 'correctIndex', 'explanation', 'reference'],
              },
            },
          },
        });

        const parsed = JSON.parse((response.text || '[]').trim());
        res.json({ questions: Array.isArray(parsed) ? parsed : [] });
        return;
      } catch (err) {
        lastError = err;
        console.warn(`Quiz generation fallback (${model}):`, err);
      }
    }

    console.error('Quiz generation failed:', lastError);
    res.status(500).json({ error: 'تعذر توليد الاختبار حالياً، يرجى المحاولة مرة أخرى.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  httpServer.requestTimeout = 0;
  httpServer.headersTimeout = 0;
  httpServer.keepAliveTimeout = 65000;
  attachVoiceTutorLiveWs(httpServer, {
    liveAi: ttsAi,
    loadConfig,
    getPdfFromCache,
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`MediMind server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();

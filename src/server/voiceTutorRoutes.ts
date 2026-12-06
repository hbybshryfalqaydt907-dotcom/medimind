import type { Express } from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AppConfig,
  LevelId,
  SpecialtyId,
} from '../data/medicalDefaults.ts';

interface CachedPdfLike {
  pdfId: string;
  name: string;
  totalPages: number;
  mode: 'text' | 'file_uri' | 'inline';
  extractedText?: string;
  fileUri?: string;
  dataBase64?: string;
  mimeType: string;
}

interface VoiceTutorDeps {
  ai: GoogleGenAI;
  ttsAi: GoogleGenAI;
  loadConfig: () => AppConfig;
  getPdfFromCache: (pdfId?: string) => CachedPdfLike | undefined;
}

export interface VoiceTutorPrefsPayload {
  configured: boolean;
  languageMode: 'en' | 'mixed' | 'ar';
  register: 'dialect' | 'fusha';
  detectedDialect: string;
}

function stripMarkdownForVoice(raw: string): string {
  return (raw || '')
    .replace(/\[SVG_DIAGRAM[\s\S]*?(?:\[\/SVG_DIAGRAM\]|<\/SVG_DIAGRAM>|<\/svg>)/gi, '')
    .replace(/\[DOCUMENT[^\]]*\]|\[\/DOCUMENT\]|<\/DOCUMENT>/gi, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*/g, '')
    .replace(/[*_`~]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function splitPdfIntoStudyParts(
  extractedText?: string,
  totalPages?: number
): Array<{ partNumber: number; pageRangeLabel: string; text: string }> {
  if (!extractedText || !extractedText.trim()) return [];
  const pageBlocks = extractedText
    .split(/(?====\s*الصفحة\s+\d+\s+\(Page\s+\d+\)\s*===)/)
    .map((b) => b.trim())
    .filter(Boolean);

  if (pageBlocks.length === 0) {
    const chunkLen = 4000;
    const parts: Array<{ partNumber: number; pageRangeLabel: string; text: string }> = [];
    for (let i = 0; i < extractedText.length; i += chunkLen) {
      parts.push({
        partNumber: parts.length + 1,
        pageRangeLabel: `الجزء ${parts.length + 1}`,
        text: extractedText.slice(i, i + chunkLen),
      });
    }
    return parts;
  }

  // Group 1-2 pages per bite-sized tutoring part so explanations are conversational & easy to grasp
  const parts: Array<{ partNumber: number; pageRangeLabel: string; text: string }> = [];
  for (let i = 0; i < pageBlocks.length; i += 2) {
    const slice = pageBlocks.slice(i, i + 2);
    const startPage = i + 1;
    const endPage = Math.min(totalPages || pageBlocks.length, i + slice.length);
    const pageRangeLabel =
      startPage === endPage ? `صفحة ${startPage}` : `صفحات ${startPage}-${endPage}`;
    parts.push({
      partNumber: parts.length + 1,
      pageRangeLabel,
      text: slice.join('\n\n').slice(0, 12000),
    });
  }
  return parts;
}

async function synthesizeNaturalVoice(
  ttsAi: GoogleGenAI,
  text: string,
  prefs: VoiceTutorPrefsPayload,
  styleHint?: string
): Promise<{ audioBase64: string; mimeType: string }> {
  const cleanSpoken = stripMarkdownForVoice(text).slice(0, 2200);
  if (!cleanSpoken) {
    throw new Error('لا يوجد نص قابل للنطق.');
  }

  const isEn = prefs.languageMode === 'en';
  const voiceName = isEn ? 'Charon' : 'Kore';
  const defaultStyle = isEn
    ? 'Warm, engaging, natural human private medical tutor speaking with gentle pauses, excitement on breakthroughs, and clear clinical pronunciation — never robotic.'
    : `أستاذ طب خصوصي دافئ وطبيعي جداً يتكلم ${
        prefs.register === 'fusha'
          ? 'بعربية فصحى سليمة وواضحة'
          : prefs.detectedDialect
            ? `باللهجة ${prefs.detectedDialect} الطبيعية الدافئة`
            : 'بلهجة عربية طبيعية قريبة للطالب'
      } مع وقفات تنفس طبيعية، نبرة حماس عند القصص السريرية وهدوء مشجع عند الأسئلة، غير آلي نهائياً.`;

  const style = (styleHint || '').trim() || defaultStyle;

  // Prefer expressive flagship gemini-3.8-flash-tts first, then fallback to gemini-3.8-flash-lite-tts
  const ttsModels = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'];
  let lastErr: unknown = null;

  for (const model of ttsModels) {
    try {
      const response = await ttsAi.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanSpoken,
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

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (base64Audio) {
        return { audioBase64: base64Audio, mimeType: 'audio/wav' };
      }
    } catch (err) {
      lastErr = err;
      console.warn(`Voice Tutor TTS fallback (${model}):`, err);
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('تعذر توليد الصوت الطبيعي.');
}

export function registerVoiceTutorRoutes(
  app: Express,
  deps: VoiceTutorDeps
): void {
  const { ai, ttsAi, loadConfig, getPdfFromCache } = deps;

  app.post('/api/voice-tutor/speak', async (req, res) => {
    const body = req.body as {
      text?: string;
      preferences?: Partial<VoiceTutorPrefsPayload>;
      styleHint?: string;
    };

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    if (!body.text || !body.text.trim()) {
      res.status(400).json({ error: 'Text is required for Voice Tutor speech.' });
      return;
    }

    const prefs: VoiceTutorPrefsPayload = {
      configured: Boolean(body.preferences?.configured),
      languageMode: body.preferences?.languageMode || 'mixed',
      register: body.preferences?.register || 'dialect',
      detectedDialect: body.preferences?.detectedDialect || '',
    };

    try {
      const audio = await synthesizeNaturalVoice(
        ttsAi,
        body.text,
        prefs,
        body.styleHint
      );
      res.json(audio);
    } catch (err) {
      console.error('Voice Tutor speak error:', err);
      res.status(500).json({
        error: 'تعذر تشغيل الصوت الطبيعي حالياً. يرجى المحاولة مرة أخرى.',
      });
    }
  });

  app.post('/api/voice-tutor/turn', async (req, res) => {
    const body = req.body as {
      audioBase64?: string;
      audioMimeType?: string;
      userText?: string;
      pdfId?: string;
      extractedText?: string;
      fileUri?: string;
      fileName?: string;
      totalPages?: number;
      currentPartIndex?: number;
      specialtyId?: SpecialtyId;
      levelId?: LevelId;
      preferences?: Partial<VoiceTutorPrefsPayload>;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    };

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    try {
      let studentUtterance = (body.userText || '').trim();

      // 1. Transcribe spoken voice input verbatim preserving Arabic dialect words
      if (body.audioBase64 && body.audioBase64.length > 20) {
        const mimeType = (body.audioMimeType || 'audio/webm').split(';')[0].trim();
        const transcribeResp = await ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: body.audioBase64,
                },
              },
              {
                text: 'Transcribe the speaker audio verbatim in its exact spoken Arabic dialect or English words (for example keep dialect words like بدي، عايز، شلون، هسا، مش فاهم، وقف، كمل، عيدها، اسألني، غير اللغة exactly as spoken). Do not translate or convert dialect into formal Modern Standard Arabic. Output only the exact spoken words.',
              },
            ],
          },
        });
        const spokenText = (transcribeResp.text || '').trim();
        if (spokenText) {
          studentUtterance = spokenText;
        }
      }

      if (!studentUtterance) {
        res.status(400).json({
          error: 'لم أتمكن من سماع صوت واضح، يرجى التحدث مرة أخرى قرب الميكروفون.',
        });
        return;
      }

      const prefs: VoiceTutorPrefsPayload = {
        configured: Boolean(body.preferences?.configured),
        languageMode: body.preferences?.languageMode || 'mixed',
        register: body.preferences?.register || 'dialect',
        detectedDialect: body.preferences?.detectedDialect || '',
      };

      const cfg = loadConfig();
      const specialty =
        cfg.specialties.find((s) => s.id === body.specialtyId) || cfg.specialties[0];
      const level =
        cfg.levels.find((l) => l.id === body.levelId) || cfg.levels[0];

      const cachedPdf = getPdfFromCache(body.pdfId);
      const resolvedText = body.extractedText || cachedPdf?.extractedText;
      const resolvedFileUri = body.fileUri || cachedPdf?.fileUri;
      const resolvedName = body.fileName || cachedPdf?.name;
      const resolvedTotalPages = body.totalPages || cachedPdf?.totalPages || 0;

      const partsList = splitPdfIntoStudyParts(resolvedText, resolvedTotalPages);
      const currentPartIndex = Math.max(
        0,
        Math.min(Math.max(0, partsList.length - 1), body.currentPartIndex || 0)
      );
      const currentPart = partsList[currentPartIndex] || null;
      const nextPreviewPart = partsList[currentPartIndex + 1] || null;

      const recentHistory = (Array.isArray(body.history) ? body.history : [])
        .slice(-8)
        .map((m) => `${m.role === 'user' ? 'Student' : 'Voice Tutor'}: ${m.content}`)
        .join('\n');

      const prompt = `You are "دكتورك الصوتي" (MediMind Voice Tutor), a warm, inspiring, human private medical professor teaching a ${specialty?.nameEn} student (${level?.nameEn}).

CURRENT SAVED STUDENT PREFERENCES:
- configured: ${prefs.configured}
- languageMode: ${prefs.languageMode} ("en" = Full English, "mixed" = Arabic + English medical terms, "ar" = Pure Arabic)
- register: ${prefs.register} ("dialect" = student's natural everyday dialect, "fusha" = eloquent Modern Standard Arabic)
- detectedDialect: "${prefs.detectedDialect || 'detect automatically from student phrasing'}"

CHAPTER PDF STATUS:
- Attached PDF: ${resolvedName ? `"${resolvedName}" (${resolvedTotalPages || partsList.length} pages, ${partsList.length || 1} study parts)` : 'NO PDF ATTACHED YET'}
- Current part index: ${currentPartIndex} of ${Math.max(1, partsList.length)}
${currentPart ? `\n[CURRENT PART CONTENT — ${currentPart.pageRangeLabel}]:\n${currentPart.text}\n` : ''}
${nextPreviewPart ? `\n[NEXT PART PREVIEW — ${nextPreviewPart.pageRangeLabel}]:\n${nextPreviewPart.text.slice(0, 3500)}\n` : ''}

RECENT VOICE DIALOGUE:
${recentHistory || '(Start of session)'}

LATEST STUDENT MESSAGE (verbatim voice/text):
"${studentUtterance}"

STRICT VOICE TUTOR BEHAVIOR RULES:
1. AUTOMATIC DIALECT DETECTION:
   Look carefully at the student's words (e.g., "بدي / هسا / شو / كيفك" -> الأردنية/الفلسطينية/الشامية, "عايز / أوي / إزاي" -> المصرية, "أبي / شلون / وايد" -> الخليجية, "أريد / شبيك" -> العراقية, English -> English). Update "detectedDialect" naturally if you detect clearer clues; otherwise preserve the saved "detectedDialect". Never ask the student to pick a dialect from a list!
2. FIRST SESSION ONBOARDING & "غير اللغة" COMMAND:
   - If the student says "غير اللغة" / "أغير اللغة" / "change language":
     - If they explicitly specify their new choice right in the same sentence (e.g. "غير اللغة لإنجليزي كامل"), update "updatedPreferences" accordingly, set "configured": true, and confirm warmly!
     - Otherwise, set "updatedPreferences.configured": false and ask these exact two questions warmly in the student's dialect:
       "قبل ما نبلش، بدي أسألك سؤالين:
1. بدك أشرحلك بالانجليزي كامل، ولا مكس عربي وانجليزي، ولا عربي بحت؟
2. بدك بلهجتك العادية، ولا عربي فصحى؟"
   - If "configured" was false BEFORE this turn:
     - Check if the student's message answers Question 1 (languageMode: "en" | "mixed" | "ar") and/or Question 2 (register: "dialect" | "fusha"). Note: if they chose "en" (English only), automatically set configured=true and proceed! If they clearly chose both (e.g. "مكس وبلهجتي" or "عربي فصحى"), set configured=true, warmly confirm you saved their preferences forever (remind them they can say "غير اللغة" anytime), and either immediately start explaining Part 1 (if a PDF is attached) or invite them warmly to upload the chapter PDF!
     - If they haven't answered the 2 questions yet (e.g. they said "مرحبا" or uploaded a file first), warmly greet them and ask the exact 2 questions in their dialect!
3. VOICE COMMANDS (handle naturally):
   - "وقف" (stop/pause): set command="pause", keep nextPartIndex=${currentPartIndex}, reply briefly & warmly pausing ("تمام، وقفت. خذ وقتك، وقولي 'كمل' بس تكون جاهز.").
   - "ما فهمت" (didn't understand): set command="reexplain", keep nextPartIndex=${currentPartIndex}, and re-explain the SAME current part from scratch using a totally fresh analogy and a relatable patient story!
   - "عيدها" (repeat): set command="repeat", keep nextPartIndex=${currentPartIndex}, repeat/clarify the previous explanation calmly.
   - "اسألني" / "اختبرني" (quiz me): set command="quiz_me", keep nextPartIndex=${currentPartIndex}, ask 1 sharp spoken question about the current part and wait for their voice answer!
   - "كمل" / "فهمت" / "أيوه" / "تمام" / "نعم" / "next": set command="next_part", advance nextPartIndex=${partsList.length > 0 ? Math.min(partsList.length - 1, currentPartIndex + 1) : 0}, and explain that next part smoothly!
   - Otherwise ("normal_chat" or answering your question): evaluate their answer warmly if you just asked them a question, or explain the current part / answer their medical question accurately.
4. NATURAL HUMAN SPOKEN STYLE (CRITICAL FOR HUMAN VOICE):
   - Write strictly for SPOKEN listening — no markdown headings (#), no asterisks (**), no bullet dashes (- ), no URLs.
   - Use natural conversational pacing, commas, "..." brief thoughtful pauses, and genuine professor energy (warm, encouraging, excited on key clinical pearls).
   - Explain ONE focused part per response (~110–170 words) citing the PDF page naturally (e.g. "في صفحة ٢ من ملفك..."), weave in a short patient story where helpful, and cite StatPearls, NICE, or WHO naturally when relevant.
   - After explaining a part, ALWAYS finish by asking "فهمت؟" (or "Did that make sense?" if languageMode is "en").
   - In "ttsStyle", provide a short expressive vocal direction matching the emotion of this reply (e.g. warm excited professor telling a clinical story, or calm gentle reassuring explanation).`;

      const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
      let structured: {
        replyText: string;
        command: string;
        nextPartIndex: number;
        updatedPreferences: VoiceTutorPrefsPayload;
        ttsStyle: string;
      } | null = null;
      let lastModelErr: unknown = null;

      for (const model of models) {
        try {
          const requestParts: Array<
            { text: string } | { fileData: { fileUri: string; mimeType: string } }
          > = [];
          if (!resolvedText && resolvedFileUri) {
            requestParts.push({
              fileData: { fileUri: resolvedFileUri, mimeType: 'application/pdf' },
            });
          }
          requestParts.push({ text: prompt });

          const resp = await ai.models.generateContent({
            model,
            contents: { parts: requestParts },
            config: {
              ...(model === 'gemini-4-hydrogen'
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : {}),
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  replyText: { type: Type.STRING },
                  command: {
                    type: Type.STRING,
                    description:
                      'One of: onboarding, language_change, pause, next_part, reexplain, repeat, quiz_me, answer',
                  },
                  nextPartIndex: { type: Type.INTEGER },
                  updatedPreferences: {
                    type: Type.OBJECT,
                    properties: {
                      configured: { type: Type.BOOLEAN },
                      languageMode: { type: Type.STRING },
                      register: { type: Type.STRING },
                      detectedDialect: { type: Type.STRING },
                    },
                    required: ['configured', 'languageMode', 'register', 'detectedDialect'],
                  },
                  ttsStyle: { type: Type.STRING },
                },
                required: [
                  'replyText',
                  'command',
                  'nextPartIndex',
                  'updatedPreferences',
                  'ttsStyle',
                ],
              },
            },
          });

          const parsed = JSON.parse((resp.text || '{}').trim()) as {
            replyText?: string;
            command?: string;
            nextPartIndex?: number;
            updatedPreferences?: Partial<VoiceTutorPrefsPayload>;
            ttsStyle?: string;
          };

          if (parsed.replyText) {
            const rawLang = parsed.updatedPreferences?.languageMode;
            const safeLang: 'en' | 'mixed' | 'ar' =
              rawLang === 'en' || rawLang === 'ar' || rawLang === 'mixed'
                ? rawLang
                : prefs.languageMode;
            const rawReg = parsed.updatedPreferences?.register;
            const safeReg: 'dialect' | 'fusha' =
              rawReg === 'dialect' || rawReg === 'fusha' ? rawReg : prefs.register;

            structured = {
              replyText: stripMarkdownForVoice(parsed.replyText),
              command: parsed.command || 'answer',
              nextPartIndex: Math.max(
                0,
                Math.min(
                  Math.max(0, partsList.length - 1),
                  typeof parsed.nextPartIndex === 'number'
                    ? parsed.nextPartIndex
                    : currentPartIndex
                )
              ),
              updatedPreferences: {
                configured: Boolean(parsed.updatedPreferences?.configured),
                languageMode: safeLang,
                register: safeReg,
                detectedDialect:
                  parsed.updatedPreferences?.detectedDialect || prefs.detectedDialect,
              },
              ttsStyle: parsed.ttsStyle || '',
            };
            break;
          }
        } catch (err) {
          lastModelErr = err;
          console.warn(`Voice Tutor dialogue fallback (${model}):`, err);
        }
      }

      if (!structured) {
        throw lastModelErr instanceof Error
          ? lastModelErr
          : new Error('تعذر توليد الرد الصوتي.');
      }

      let audioBase64 = '';
      let mimeType = 'audio/wav';
      let ttsWarning = '';

      try {
        const audioResult = await synthesizeNaturalVoice(
          ttsAi,
          structured.replyText,
          structured.updatedPreferences,
          structured.ttsStyle
        );
        audioBase64 = audioResult.audioBase64;
        mimeType = audioResult.mimeType;
      } catch (ttsErr) {
        console.warn('Voice Tutor audio synthesis failed for turn:', ttsErr);
        ttsWarning = 'تعذر توليد الملف الصوتي لهذا الرد، يمكنك قراءته أو إعادة التشغيل.';
      }

      res.json({
        transcript: studentUtterance,
        replyText: structured.replyText,
        command: structured.command,
        nextPartIndex: structured.nextPartIndex,
        totalParts: partsList.length,
        partLabel: partsList[structured.nextPartIndex]?.pageRangeLabel || '',
        updatedPreferences: structured.updatedPreferences,
        audioBase64,
        mimeType,
        ...(ttsWarning ? { ttsWarning } : {}),
      });
    } catch (err) {
      console.error('Voice Tutor turn error:', err);
      res.status(500).json({
        error: 'تعذر معالجة المحادثة الصوتية حالياً، يرجى المحاولة مرة أخرى.',
      });
    }
  });
}

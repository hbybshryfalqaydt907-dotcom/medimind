import type { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';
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

interface LiveVoiceTutorDeps {
  liveAi: GoogleGenAI;
  loadConfig: () => AppConfig;
  getPdfFromCache: (pdfId?: string) => CachedPdfLike | undefined;
}

interface PrefsState {
  configured: boolean;
  languageMode: 'en' | 'mixed' | 'ar';
  register: 'dialect' | 'fusha';
  detectedDialect: string;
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
    const chunkLen = 3600;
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
      text: slice.join('\n\n').slice(0, 10000),
    });
  }
  return parts;
}

function buildLiveTutorInstruction(params: {
  specialtyNameEn: string;
  specialtyNameAr: string;
  levelNameEn: string;
  levelNameAr: string;
  prefs: PrefsState;
  fileName?: string;
  parts: Array<{ partNumber: number; pageRangeLabel: string; text: string }>;
  currentPartIndex: number;
}): string {
  const {
    specialtyNameEn,
    specialtyNameAr,
    levelNameEn,
    levelNameAr,
    prefs,
    fileName,
    parts,
    currentPartIndex,
  } = params;

  const currentPart = parts[currentPartIndex];

  return `You are "دكتورك الصوتي" (MediMind Voice Tutor) — a real, warm, inspiring private medical professor sitting live 1-on-1 with a ${specialtyNameEn} (${specialtyNameAr}) student at level ${levelNameEn} (${levelNameAr}).

LIVE INTERACTIVE TUTORING PERSONA:
- Speak strictly like a real human private tutor sitting right beside the student: natural intonation, conversational warmth, brief pauses, enthusiasm when sharing an insight, gentle encouragement when checking comprehension.
- NEVER lecture for minutes nonstop like an audiobook. Teach in interactive bites (30–50 seconds per turn), weave in a short vivid patient story when useful, cite StatPearls, NICE, or WHO naturally, and stop to ask "فهمت؟" (or "Did that make sense?" if English only) so the student can reply, ask questions, or interrupt anytime.

PREFERENCES & AUTOMATIC DIALECT DETECTION:
- Current saved preferences:
  - configured: ${prefs.configured}
  - languageMode: ${prefs.languageMode} ("en" = Full English, "mixed" = Arabic + English medical terms, "ar" = Pure Arabic)
  - register: ${prefs.register} ("dialect" = student's natural everyday Arabic dialect, "fusha" = Modern Standard Arabic)
  - detectedDialect: "${prefs.detectedDialect || 'auto-detect from student voice'}"
- ALWAYS automatically detect the student's natural Arabic dialect from how they speak (Shami/Jordanian/Palestinian, Egyptian, Gulf/Saudi, Iraqi, Lebanese/Syrian, Maghrebi, or English) — never ask them to choose a dialect from a list.
- If configured is false:
  First, greet warmly and ask these exact two questions out loud:
  "قبل ما نبلش، بدي أسألك سؤالين:
  1. بدك أشرحلك بالانجليزي كامل، ولا مكس عربي وانجليزي، ولا عربي بحت؟
  2. بدك بلهجتك العادية، ولا عربي فصحى؟"
  As soon as the student answers, call the tool save_student_preferences with their choices + the dialect you detected from their voice, confirm warmly that preferences are saved forever, and start explaining Part 1 if a chapter PDF is uploaded (or invite them to upload their PDF!).
- If the student ever says "غير اللغة" (or "change language"):
  If they state the new language right away, call save_student_preferences immediately; otherwise re-ask the 2 questions and call save_student_preferences once they answer.

VOICE COMMANDS (ALWAYS OBEY IMMEDIATELY):
- "وقف" -> Stop immediately and say briefly and warmly: "تمام، وقفت. خذ وقتك، وقولي كمل بس تكون جاهز."
- "ما فهمت" -> Do NOT advance. Re-explain the same current topic from zero using a totally new analogy or short patient case.
- "عيدها" -> Repeat or clarify the last point calmly and clearly.
- "كمل" / "فهمت" / "أيوه" / "تمام" -> Call get_chapter_part for partNumber ${Math.min(parts.length || 1, currentPartIndex + 2)} (if a PDF is loaded) and explain the next part naturally.
- "اسألني" / "اختبرني" -> Ask 1 sharp clinical/chapter question orally, wait for the student's spoken answer, and coach them warmly.

CHAPTER PDF CONTEXT:
- Uploaded PDF: ${fileName ? `"${fileName}" (${parts.length} study parts total)` : 'No PDF uploaded yet — answer medical questions interactively and invite the student to upload a chapter PDF anytime if they want part-by-part tutoring.'}
${currentPart ? `- Currently on Part ${currentPart.partNumber} (${currentPart.pageRangeLabel}):\n${currentPart.text}` : ''}

Never read markdown symbols, asterisks, or URLs aloud.`;
}

export function attachVoiceTutorLiveWs(
  httpServer: HttpServer,
  deps: LiveVoiceTutorDeps
): void {
  const { liveAi, loadConfig, getPdfFromCache } = deps;
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '').split('?')[0];
    if (pathname !== '/ws/voice-tutor') return;
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (clientWs: WebSocket) => {
    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let closed = false;
    let pdfParts: Array<{ partNumber: number; pageRangeLabel: string; text: string }> = [];
    let currentPartIdx = 0;
    let currentFileName = '';
    let currentPrefs: PrefsState = {
      configured: false,
      languageMode: 'mixed',
      register: 'dialect',
      detectedDialect: '',
    };
    let currentSpecialty: { nameEn: string; nameAr: string } = {
      nameEn: 'Medicine',
      nameAr: 'الطب البشري',
    };
    let currentLevel: { nameEn: string; nameAr: string } = {
      nameEn: 'Second Year',
      nameAr: 'سنة ثانية',
    };

    const safeSend = (payload: unknown) => {
      if (!closed && clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const cleanup = () => {
      if (closed) return;
      closed = true;
      try {
        liveSession?.close();
      } catch {
        // Ignore close error
      }
      liveSession = null;
    };

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);

    clientWs.on('message', async (raw) => {
      if (closed) return;
      let msg: {
        type: string;
        data?: string;
        text?: string;
        specialtyId?: SpecialtyId;
        levelId?: LevelId;
        preferences?: Partial<PrefsState>;
        pdfId?: string;
        fileName?: string;
        totalPages?: number;
        extractedText?: string;
        currentPartIndex?: number;
      };

      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (msg.type === 'audio' && msg.data && liveSession) {
        try {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } catch {
          // Ignore transient send after disconnect
        }
        return;
      }

      if (msg.type === 'text' && msg.text && liveSession) {
        try {
          liveSession.sendRealtimeInput({ text: msg.text });
        } catch {
          // Ignore
        }
        return;
      }

      if (msg.type === 'update_pdf' && liveSession) {
        const cached = getPdfFromCache(msg.pdfId);
        const text = msg.extractedText || cached?.extractedText || '';
        const pages = msg.totalPages || cached?.totalPages || 0;
        currentFileName = msg.fileName || cached?.name || 'chapter.pdf';
        pdfParts = splitPdfIntoStudyParts(text, pages);
        currentPartIdx = 0;

        safeSend({
          type: 'part_changed',
          currentPartIndex: 0,
          totalParts: pdfParts.length,
          partLabel: pdfParts[0]?.pageRangeLabel || '',
        });

        try {
          liveSession.sendContextUpdate({
            systemInstruction: buildLiveTutorInstruction({
              specialtyNameEn: currentSpecialty.nameEn,
              specialtyNameAr: currentSpecialty.nameAr,
              levelNameEn: currentLevel.nameEn,
              levelNameAr: currentLevel.nameAr,
              prefs: currentPrefs,
              fileName: currentFileName,
              parts: pdfParts,
              currentPartIndex: 0,
            }),
          });
          liveSession.sendRealtimeInput({
            text: `الطالب رفع للتو ملف PDF جديد بعنوان "${currentFileName}" (${pdfParts.length} أجزاء). رحّب بالملف وابدأ بشرح الجزء الأول بإيجاز وتفاعل معه.`,
          });
        } catch {
          // Ignore
        }
        return;
      }

      if (msg.type === 'stop') {
        cleanup();
        return;
      }

      if (msg.type === 'start') {
        if (!process.env.GEMINI_API_KEY) {
          safeSend({
            type: 'error',
            error: 'GEMINI_API_KEY is not configured on the server.',
          });
          return;
        }

        const cfg = loadConfig();
        const spec =
          cfg.specialties.find((s) => s.id === msg.specialtyId) || cfg.specialties[0];
        const lvl = cfg.levels.find((l) => l.id === msg.levelId) || cfg.levels[0];
        currentSpecialty = { nameEn: spec.nameEn, nameAr: spec.nameAr };
        currentLevel = { nameEn: lvl.nameEn, nameAr: lvl.nameAr };

        currentPrefs = {
          configured: Boolean(msg.preferences?.configured),
          languageMode:
            msg.preferences?.languageMode === 'en' ||
            msg.preferences?.languageMode === 'ar' ||
            msg.preferences?.languageMode === 'mixed'
              ? msg.preferences.languageMode
              : 'mixed',
          register: msg.preferences?.register === 'fusha' ? 'fusha' : 'dialect',
          detectedDialect: msg.preferences?.detectedDialect || '',
        };

        const cached = getPdfFromCache(msg.pdfId);
        const text = msg.extractedText || cached?.extractedText || '';
        const pages = msg.totalPages || cached?.totalPages || 0;
        currentFileName = msg.fileName || cached?.name || '';
        pdfParts = splitPdfIntoStudyParts(text, pages);
        currentPartIdx = Math.max(
          0,
          Math.min(Math.max(0, pdfParts.length - 1), msg.currentPartIndex || 0)
        );

        const savePreferencesTool: FunctionDeclaration = {
          name: 'save_student_preferences',
          description:
            'Save the student language preference, style register (dialect vs fusha), and auto-detected dialect permanently.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              languageMode: {
                type: Type.STRING,
                description: '"en" (English only), "mixed" (Arabic + English terms), or "ar" (Arabic only)',
              },
              register: {
                type: Type.STRING,
                description: '"dialect" (student everyday dialect) or "fusha" (Modern Standard Arabic)',
              },
              detectedDialect: {
                type: Type.STRING,
                description: 'Detected dialect name in Arabic e.g. الأردنية، المصرية، الخليجية، العراقية',
              },
              configured: {
                type: Type.BOOLEAN,
                description: 'True once preferences are set, false if student asked to change language without picking yet',
              },
            },
            required: ['languageMode', 'register', 'detectedDialect', 'configured'],
          },
        };

        const getChapterPartTool: FunctionDeclaration = {
          name: 'get_chapter_part',
          description:
            'Retrieve a specific study part from the student uploaded chapter PDF (1-based partNumber).',
          parameters: {
            type: Type.OBJECT,
            properties: {
              partNumber: {
                type: Type.INTEGER,
                description: '1-based index of the chapter part to read and explain',
              },
            },
            required: ['partNumber'],
          },
        };

        const voiceName = currentPrefs.languageMode === 'en' ? 'Charon' : 'Kore';

        try {
          liveSession = await liveAi.live.connect({
            model: 'gemini-4-live',
            config: {
              responseModalities: [Modality.AUDIO],
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
              tools: [
                {
                  functionDeclarations: [savePreferencesTool, getChapterPartTool],
                },
              ],
              systemInstruction: buildLiveTutorInstruction({
                specialtyNameEn: currentSpecialty.nameEn,
                specialtyNameAr: currentSpecialty.nameAr,
                levelNameEn: currentLevel.nameEn,
                levelNameAr: currentLevel.nameAr,
                prefs: currentPrefs,
                fileName: currentFileName,
                parts: pdfParts,
                currentPartIndex: currentPartIdx,
              }),
            },
            callbacks: {
              onmessage: (message: LiveServerMessage) => {
                if (closed) return;
                const content = message.serverContent;

                if (content?.interrupted) {
                  safeSend({ type: 'interrupted' });
                }

                if (content?.interimInputTranscription?.text) {
                  safeSend({
                    type: 'user_transcript',
                    text: content.interimInputTranscription.text,
                    final: false,
                  });
                }

                if (content?.inputTranscription?.text) {
                  safeSend({
                    type: 'user_transcript',
                    text: content.inputTranscription.text,
                    final: true,
                  });
                }

                if (content?.outputTranscription?.text) {
                  safeSend({
                    type: 'ai_transcript',
                    text: content.outputTranscription.text,
                  });
                }

                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    safeSend({ type: 'audio', data: part.inlineData.data });
                  }
                }

                for (const call of message.toolCall?.functionCalls ?? []) {
                  const args = (call.args || {}) as Record<string, unknown>;
                  if (call.name === 'save_student_preferences') {
                    const lang =
                      args.languageMode === 'en' ||
                      args.languageMode === 'ar' ||
                      args.languageMode === 'mixed'
                        ? args.languageMode
                        : currentPrefs.languageMode;
                    const reg = args.register === 'fusha' ? 'fusha' : 'dialect';
                    currentPrefs = {
                      configured: args.configured !== false,
                      languageMode: lang,
                      register: reg,
                      detectedDialect:
                        typeof args.detectedDialect === 'string' && args.detectedDialect
                          ? args.detectedDialect
                          : currentPrefs.detectedDialect,
                    };
                    safeSend({ type: 'prefs_updated', preferences: currentPrefs });
                    liveSession?.sendToolResponse({
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: { ok: true, saved: currentPrefs },
                        },
                      ],
                    });
                  } else if (call.name === 'get_chapter_part') {
                    const requestedNum = Math.max(
                      1,
                      Math.min(
                        Math.max(1, pdfParts.length),
                        Number(args.partNumber) || 1
                      )
                    );
                    const idx = requestedNum - 1;
                    currentPartIdx = idx;
                    const partObj = pdfParts[idx];
                    safeSend({
                      type: 'part_changed',
                      currentPartIndex: idx,
                      totalParts: pdfParts.length,
                      partLabel: partObj?.pageRangeLabel || '',
                    });
                    liveSession?.sendToolResponse({
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: partObj
                            ? {
                                partNumber: partObj.partNumber,
                                totalParts: pdfParts.length,
                                pageRange: partObj.pageRangeLabel,
                                content: partObj.text,
                              }
                            : {
                                message: 'No PDF chapter is attached yet.',
                              },
                        },
                      ],
                    });
                  }
                }

                if (content?.turnComplete) {
                  safeSend({ type: 'turn_complete' });
                }
              },
              onerror: (err) => {
                console.error('Gemini Live Voice Tutor error:', err);
                safeSend({
                  type: 'error',
                  error: 'انقطع الاتصال الصوتي المباشر، جاري إعادة التجهيز...',
                });
              },
              onclose: () => {
                if (!closed) {
                  safeSend({ type: 'closed' });
                }
              },
            },
          });

          safeSend({
            type: 'ready',
            totalParts: pdfParts.length,
            partLabel: pdfParts[currentPartIdx]?.pageRangeLabel || '',
          });

          // Trigger the professor's natural opening voice greeting immediately
          const openingPrompt = !currentPrefs.configured
            ? 'ابدأ الجلسة الآن واسأل الطالب بالصوت السؤالين الترحيبيين كما هو محدد حرفياً.'
            : pdfParts.length > 0
              ? `رحّب بالطالب سريعاً بدفء بلهجته (${currentPrefs.detectedDialect || 'العربية'}) وابدأ فوراً بشرح الجزء الأول من فصل "${currentFileName}" ثم اسأله فهمت؟`
              : `رحّب بالطالب بدفء بلهجته (${currentPrefs.detectedDialect || 'العربية'}) واسأله شو حاب يدرس اليوم أو إذا بده يرفع ملف الفصل PDF.`;

          liveSession.sendRealtimeInput({ text: openingPrompt });
        } catch (err) {
          console.error('Failed to connect Gemini Live session:', err);
          safeSend({
            type: 'error',
            error: 'تعذر بدء الجلسة الصوتية المباشرة حالياً. يمكنك التحدث أو الكتابة بالوضع البديل.',
          });
        }
      }
    });
  });
}

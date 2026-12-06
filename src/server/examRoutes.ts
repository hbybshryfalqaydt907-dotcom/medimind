import type { Express } from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AppConfig,
  LanguageMode,
  LevelId,
  SpecialtyId,
} from '../data/medicalDefaults.ts';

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

interface ExamRouteDeps {
  ai: GoogleGenAI;
  loadConfig: () => AppConfig;
  getPdfFromCache: (pdfId?: string) => CachedPdfEntry | undefined;
}

function stripStars(text: string): string {
  return text.replace(/\*\*/g, '');
}

function getLangInstruction(languageMode: LanguageMode = 'mixed'): string {
  if (languageMode === 'en') {
    return 'Write all questions, patient scenarios, options, explanations, and checklists in clear clinical English.';
  }
  if (languageMode === 'ar') {
    return 'اكتب جميع الأسئلة والسيناريوهات والخيارات والشرح بالعربية الفصيحة الواضحة.';
  }
  return 'اكتب الأسئلة والسيناريوهات والشرح بالعربية السلسة الواضحة مع إبقاء المصطلحات الطبية الدقيقة بالإنجليزية عند الحاجة.';
}

export function registerExamRoutes(app: Express, deps: ExamRouteDeps): void {
  const { ai, loadConfig, getPdfFromCache } = deps;

  // 1. Generate Mixed MCQ + Written, OSCE Station, or Viva Oral Exam
  app.post('/api/exam/generate', async (req, res) => {
    const body = req.body as {
      mode?: 'mcq_written' | 'osce' | 'viva';
      topicSummary?: string;
      specialtyId?: SpecialtyId;
      levelId?: LevelId;
      languageMode?: LanguageMode;
      pdfId?: string;
      mcqCount?: number;
      writtenCount?: number;
    };

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      return;
    }

    const mode = body.mode || 'mcq_written';
    const cfg = loadConfig();
    const specialty =
      cfg.specialties.find((s) => s.id === body.specialtyId) || cfg.specialties[0];
    const level = cfg.levels.find((l) => l.id === body.levelId) || cfg.levels[0];
    const cachedPdf = getPdfFromCache(body.pdfId);
    const pdfSnippet = cachedPdf?.extractedText ? cachedPdf.extractedText.slice(0, 16000) : '';
    const topicContext = (body.topicSummary || '').trim();
    const effectiveTopic =
      topicContext ||
      (pdfSnippet
        ? `Attached lecture file: ${cachedPdf?.name || 'PDF'}`
        : `${specialty?.nameEn || 'Medicine'} core high-yield clinical topics`);

    const langRule = getLangInstruction(body.languageMode);
    const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];

    try {
      if (mode === 'osce') {
        const prompt = `Create ONE realistic, structured OSCE clinical exam station for a ${specialty?.nameEn} student at level "${level?.nameEn}".
${langRule}
NEVER use ** stars anywhere. Cite a real medical reference with URL in "reference".
Topic / Context: ${effectiveTopic}
${pdfSnippet ? `\nReference lecture text:\n${pdfSnippet}` : ''}`;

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
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    setting: { type: Type.STRING },
                    durationMinutes: { type: Type.INTEGER },
                    patientVignette: { type: Type.STRING },
                    vitals: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    candidateTask: { type: Type.STRING },
                    checklistItems: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    keyQuestionsToAsk: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    modelManagement: { type: Type.STRING },
                    redFlags: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    reference: { type: Type.STRING },
                  },
                  required: [
                    'title',
                    'setting',
                    'durationMinutes',
                    'patientVignette',
                    'vitals',
                    'candidateTask',
                    'checklistItems',
                    'keyQuestionsToAsk',
                    'modelManagement',
                    'redFlags',
                    'reference',
                  ],
                },
              },
            });
            const parsed = JSON.parse((response.text || '{}').trim());
            res.json({ mode: 'osce', station: parsed });
            return;
          } catch (err) {
            console.warn(`OSCE generation fallback (${model}):`, err);
          }
        }
        throw new Error('OSCE generation failed');
      }

      if (mode === 'viva') {
        const prompt = `You are a senior, fair, encouraging medical school Viva (oral exam) professor examining a ${specialty?.nameEn} student at level "${level?.nameEn}".
${langRule}
NEVER use ** stars anywhere.
Generate an opening Viva oral exam station: a concise opening clinical prompt/vignette, the first oral question to ask the student, expected core points, and a reference.
Topic / Context: ${effectiveTopic}
${pdfSnippet ? `\nReference lecture text:\n${pdfSnippet}` : ''}`;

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
                  type: Type.OBJECT,
                  properties: {
                    topicTitle: { type: Type.STRING },
                    examinerOpening: { type: Type.STRING },
                    firstQuestion: { type: Type.STRING },
                    expectedKeyPoints: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    reference: { type: Type.STRING },
                  },
                  required: [
                    'topicTitle',
                    'examinerOpening',
                    'firstQuestion',
                    'expectedKeyPoints',
                    'reference',
                  ],
                },
              },
            });
            const parsed = JSON.parse((response.text || '{}').trim());
            res.json({ mode: 'viva', viva: parsed });
            return;
          } catch (err) {
            console.warn(`Viva generation fallback (${model}):`, err);
          }
        }
        throw new Error('Viva generation failed');
      }

      // Default: mcq_written
      const mcqCount = Math.max(2, Math.min(10, Number(body.mcqCount) || 5));
      const writtenCount = Math.max(1, Math.min(5, Number(body.writtenCount) || 2));

      const prompt = `Generate a clinical university-style exam for a ${specialty?.nameEn} student at level "${level?.nameEn}".
Include ${mcqCount} high-yield clinical MCQs (4 options each, 0-based correctIndex) AND ${writtenCount} short written clinical reasoning questions with modelAnswer and grading keyPoints.
${langRule}
NEVER use ** stars anywhere. Include real authoritative medical reference + URL for each question.
Topic / Context: ${effectiveTopic}
${pdfSnippet ? `\nLecture content:\n${pdfSnippet}` : ''}`;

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
                type: Type.OBJECT,
                properties: {
                  mcqs: {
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
                      required: [
                        'question',
                        'options',
                        'correctIndex',
                        'explanation',
                        'reference',
                      ],
                    },
                  },
                  written: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        question: { type: Type.STRING },
                        modelAnswer: { type: Type.STRING },
                        keyPoints: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                        reference: { type: Type.STRING },
                      },
                      required: ['question', 'modelAnswer', 'keyPoints', 'reference'],
                    },
                  },
                },
                required: ['mcqs', 'written'],
              },
            },
          });

          const parsed = JSON.parse((response.text || '{}').trim()) as {
            mcqs?: unknown[];
            written?: unknown[];
          };
          res.json({
            mode: 'mcq_written',
            mcqs: Array.isArray(parsed.mcqs) ? parsed.mcqs : [],
            written: Array.isArray(parsed.written) ? parsed.written : [],
          });
          return;
        } catch (err) {
          console.warn(`Exam generation fallback (${model}):`, err);
        }
      }
      throw new Error('Exam generation failed');
    } catch (err) {
      console.error('POST /api/exam/generate error:', err);
      res.status(500).json({ error: 'تعذر توليد الامتحان حالياً، يرجى المحاولة مرة أخرى.' });
    }
  });

  // 2. Evaluate Written Answer, OSCE Plan, or Viva Oral Response
  app.post('/api/exam/evaluate', async (req, res) => {
    const body = req.body as {
      mode?: 'written' | 'osce' | 'viva';
      questionOrPrompt?: string;
      studentAnswer?: string;
      expectedGuidance?: string;
      history?: Array<{ role: 'examiner' | 'student'; text: string }>;
      turnNumber?: number;
      specialtyId?: SpecialtyId;
      levelId?: LevelId;
      languageMode?: LanguageMode;
    };

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      return;
    }

    const answer = (body.studentAnswer || '').trim();
    if (!answer) {
      res.status(400).json({ error: 'يرجى كتابة إجابتك أولاً للتقييم.' });
      return;
    }

    const cfg = loadConfig();
    const specialty =
      cfg.specialties.find((s) => s.id === body.specialtyId) || cfg.specialties[0];
    const level = cfg.levels.find((l) => l.id === body.levelId) || cfg.levels[0];
    const langRule = getLangInstruction(body.languageMode);

    const isViva = body.mode === 'viva';
    const turnNumber = Number(body.turnNumber || 1);
    const shouldFinishViva = isViva && turnNumber >= 4;

    const prompt = isViva
      ? `You are a clinical Viva oral examiner grading a ${specialty?.nameEn} (${level?.nameEn}) student.
${langRule}
NEVER use ** stars anywhere.
Conversation so far:
${(body.history || []).map((h) => `${h.role === 'examiner' ? 'Examiner' : 'Student'}: ${h.text}`).join('\n')}
Latest Question/Topic: ${body.questionOrPrompt || ''}
Student's Latest Answer: ${answer}
Guidance/Expected points: ${body.expectedGuidance || ''}

Evaluate the student's answer fairly from 0 to 100, give crisp clinical feedback, list any missed pearls, and ${
          shouldFinishViva
            ? 'mark isCompleted=true with a warm concluding summary (set nextQuestion to empty string).'
            : 'ask ONE sharp, progressive follow-up Viva question in nextQuestion (set isCompleted=false).'
        }`
      : `You are grading a ${body.mode === 'osce' ? 'clinical OSCE station response' : 'written exam answer'} for a ${specialty?.nameEn} (${level?.nameEn}) student.
${langRule}
NEVER use ** stars anywhere.
Question / Station Task: ${body.questionOrPrompt || ''}
Expected Checklist / Model Guidance: ${body.expectedGuidance || ''}
Student Response: ${answer}

Score honestly from 0 to 100, summarize strengths and missing points cleanly, and list specific missedPoints and a real medical reference.`;

    const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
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
              type: Type.OBJECT,
              properties: {
                scorePercent: { type: Type.INTEGER },
                feedback: { type: Type.STRING },
                missedPoints: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                nextQuestion: { type: Type.STRING },
                isCompleted: { type: Type.BOOLEAN },
                reference: { type: Type.STRING },
              },
              required: ['scorePercent', 'feedback', 'missedPoints'],
            },
          },
        });
        const parsed = JSON.parse((response.text || '{}').trim());
        res.json(parsed);
        return;
      } catch (err) {
        console.warn(`Exam evaluate fallback (${model}):`, err);
      }
    }

    res.status(500).json({ error: 'تعذر تقييم الإجابة حالياً، يرجى المحاولة مرة أخرى.' });
  });

  // 3. Re-explain "ما فهمت هاي النقطة" via Story, SVG Diagram, or Patient Case
  app.post('/api/exam/reexplain-point', async (req, res) => {
    const body = req.body as {
      question?: string;
      explanation?: string;
      method?: 'story' | 'diagram' | 'patient_case';
      specialtyId?: SpecialtyId;
      levelId?: LevelId;
      languageMode?: LanguageMode;
    };

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      return;
    }

    const method = body.method || 'story';
    const cfg = loadConfig();
    const specialty =
      cfg.specialties.find((s) => s.id === body.specialtyId) || cfg.specialties[0];
    const level = cfg.levels.find((l) => l.id === body.levelId) || cfg.levels[0];
    const langRule = getLangInstruction(body.languageMode);

    const methodDirective =
      method === 'diagram'
        ? `Explain from ZERO using a crystal-clear visual teaching approach PLUS one medically accurate SVG schematic wrapped strictly as:
[SVG_DIAGRAM title="Short Title"]
<svg viewBox="0 0 720 420" xmlns="http://www.w3.org/2000/svg">...</svg>
[/SVG_DIAGRAM]
Never use markdown code fences, XML comments, or raw "&" inside the SVG. Always close </svg> and [/SVG_DIAGRAM].`
        : method === 'patient_case'
          ? 'Explain from ZERO using a vivid, memorable real patient case story (from triage/history to diagnosis and why the correct exam answer fits this patient).'
          : 'Explain from ZERO using a completely fresh, intuitive everyday analogy or short memorable story so the core mechanism clicks immediately.';

    const prompt = `A ${specialty?.nameEn} student (level: ${level?.nameEn}) clicked "ما فهمت هاي النقطة" on this exam question.
${langRule}
NEVER use ** stars anywhere.
Question: ${body.question || ''}
Original Explanation: ${body.explanation || ''}

${methodDirective}

End cleanly with "المصادر: [Source], رابط: https://..." using an authoritative medical reference.`;

    const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
    for (const model of models) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config:
            model === 'gemini-4-hydrogen'
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : undefined,
        });
        const text = stripStars((response.text || '').trim());
        if (text) {
          res.json({ explanation: text });
          return;
        }
      } catch (err) {
        console.warn(`Reexplain fallback (${model}):`, err);
      }
    }

    res.status(500).json({ error: 'تعذر إعادة الشرح حالياً، يرجى المحاولة مرة أخرى.' });
  });
}

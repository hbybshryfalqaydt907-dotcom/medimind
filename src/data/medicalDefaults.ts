export type SpecialtyId = 'medicine' | 'pharmacy' | 'labs' | 'nutrition' | 'physiotherapy';
export type LevelId = 'beginner' | 'year1' | 'year2' | 'year3' | 'year4plus' | 'expert';
export type LanguageMode = 'ar' | 'en' | 'mixed';
export type SourceMode = 'medical_base' | 'file_only';

export interface SpecialtyOption {
  id: SpecialtyId;
  nameAr: string;
  nameEn: string;
  focusInstruction: string;
  enabled: boolean;
}

export interface LevelOption {
  id: LevelId;
  order: number;
  nameAr: string;
  nameEn: string;
  pedagogyInstruction: string;
}

export interface MedicalReference {
  id: string;
  name: string;
  shortName: string;
  category: 'Guidelines' | 'Pharmacology' | 'Pathology & Medicine' | 'Anatomy & Physiology' | 'Diagnostics & Specialty' | 'Research';
  descriptionAr: string;
  descriptionEn: string;
  url: string;
  enabled: boolean;
}

export interface AppConfig {
  masterPrompt: string;
  specialties: SpecialtyOption[];
  levels: LevelOption[];
  references: MedicalReference[];
}

export const DEFAULT_SPECIALTIES: SpecialtyOption[] = [
  {
    id: 'medicine',
    nameAr: 'الطب البشري',
    nameEn: 'Medicine',
    focusInstruction:
      'Tailor explanations for medical students and physicians: emphasize pathophysiology, clinical presentation, physical exam signs, differential diagnosis, diagnostic workup, and evidence-based treatment guidelines.',
    enabled: true,
  },
  {
    id: 'pharmacy',
    nameAr: 'الصيدلة',
    nameEn: 'Pharmacy',
    focusInstruction:
      'Tailor explanations for pharmacy students: emphasize drug mechanisms of action, receptor targets, pharmacokinetics/pharmacodynamics, BNF/Katzung dosing considerations, adverse effects, contraindications, and clinical drug interactions.',
    enabled: true,
  },
  {
    id: 'labs',
    nameAr: 'المختبرات الطبية',
    nameEn: 'Medical Labs',
    focusInstruction:
      'Tailor explanations for medical laboratory sciences students: emphasize diagnostic biomarkers, specimen handling, laboratory assay principles, reference ranges, false positives/negatives, sensitivity/specificity, and Lab Tests Online correlations.',
    enabled: true,
  },
  {
    id: 'nutrition',
    nameAr: 'التغذية العلاجية',
    nameEn: 'Clinical Nutrition',
    focusInstruction:
      'Tailor explanations for clinical nutrition students: emphasize biochemical metabolism, medical nutrition therapy (MNT), macro- and micronutrient imbalances, ADA/clinical diet guidelines, and drug-nutrient interactions.',
    enabled: true,
  },
  {
    id: 'physiotherapy',
    nameAr: 'العلاج الطبيعي',
    nameEn: 'Physiotherapy',
    focusInstruction:
      'Tailor explanations for physiotherapy students: emphasize functional anatomy, biomechanics, kinesiology, special orthopedic/neurological tests, Physiopedia rehab stages, red flags, and therapeutic exercise progression.',
    enabled: true,
  },
];

export const DEFAULT_LEVELS: LevelOption[] = [
  {
    id: 'beginner',
    order: 1,
    nameAr: 'مبتدئ تماماً',
    nameEn: 'Complete Beginner',
    pedagogyInstruction:
      'Assume zero prior medical background. Use warm everyday analogies, gently define every basic term, and keep explanations intuitive and encouraging.',
  },
  {
    id: 'year1',
    order: 2,
    nameAr: 'سنة أولى',
    nameEn: 'Year 1',
    pedagogyInstruction:
      'Pre-clinical Year 1 level: connect foundational anatomy, cell biology, and normal physiology to the topic while building core terminology.',
  },
  {
    id: 'year2',
    order: 3,
    nameAr: 'سنة ثانية',
    nameEn: 'Year 2',
    pedagogyInstruction:
      'Pre-clinical Year 2 level: emphasize systems-based physiology, early pathology, microbiology, and core pharmacological principles.',
  },
  {
    id: 'year3',
    order: 4,
    nameAr: 'سنة ثالثة',
    nameEn: 'Year 3',
    pedagogyInstruction:
      'Clinical bridge Year 3 level: integrate mechanisms directly with clinical signs, symptoms, diagnostic labs/imaging, and initial differentials.',
  },
  {
    id: 'year4plus',
    order: 5,
    nameAr: 'سنة رابعة+',
    nameEn: 'Year 4+',
    pedagogyInstruction:
      'Clinical clerkship level: emphasize bedside clinical reasoning, diagnostic algorithms, first-line vs second-line management, NICE/Harrison protocols, and exam pearls.',
  },
  {
    id: 'expert',
    order: 6,
    nameAr: 'خبير / امتياز',
    nameEn: 'Expert / Intern',
    pedagogyInstruction:
      'Expert / Internship mastery level: address nuanced clinical trade-offs, complex comorbidities, emergency stabilization, guideline controversies, and high-stakes clinical judgment.',
  },
];

export const DEFAULT_REFERENCES: MedicalReference[] = [
  {
    id: 'statpearls',
    name: 'StatPearls (NCBI Bookshelf)',
    shortName: 'StatPearls',
    category: 'Pathology & Medicine',
    descriptionAr: 'موسوعة طبية سريرية محكمة تغطي الأمراض والآليات والتشخيص والعلاج.',
    descriptionEn: 'Peer-reviewed point-of-care medical and surgical clinical reference.',
    url: 'https://www.ncbi.nlm.nih.gov/books/NBK430685/',
    enabled: true,
  },
  {
    id: 'nice',
    name: 'NICE Guidelines',
    shortName: 'NICE',
    category: 'Guidelines',
    descriptionAr: 'الأدلة السريرية البريطانية المعتمدة عالمياً للتشخيص وبروتوكولات العلاج.',
    descriptionEn: 'Evidence-based UK National Institute for Health and Care Excellence clinical guidelines.',
    url: 'https://www.nice.org.uk/guidance',
    enabled: true,
  },
  {
    id: 'who',
    name: 'World Health Organization (WHO)',
    shortName: 'WHO',
    category: 'Guidelines',
    descriptionAr: 'إرشادات منظمة الصحة العالمية للأمراض المعدية والمزمنة والصحة العامة.',
    descriptionEn: 'Global public health clinical standards, classifications, and treatment protocols.',
    url: 'https://www.who.int/publications/guidelines',
    enabled: true,
  },
  {
    id: 'pubmed',
    name: 'PubMed (NIH / NLM)',
    shortName: 'PubMed',
    category: 'Research',
    descriptionAr: 'قاعدة البيانات البحثية الأكبر عالمياً للدراسات والأبحاث الطبية المحكمة.',
    descriptionEn: 'National Library of Medicine biomedical literature search engine with 37M+ citations.',
    url: 'https://pubmed.ncbi.nlm.nih.gov/',
    enabled: true,
  },
  {
    id: 'robbins',
    name: 'Robbins & Cotran Pathologic Basis of Disease',
    shortName: 'Robbins Pathology',
    category: 'Pathology & Medicine',
    descriptionAr: 'المرجع الذهبي العالمي في علم الأمراض والآليات الخلوية والنسيجية للمرض.',
    descriptionEn: 'Gold-standard pathology reference explaining cellular injury and disease pathogenesis.',
    url: 'https://www.elsevier.com/books-and-journals/robbins-and-cotran-pathologic-basis-of-disease',
    enabled: true,
  },
  {
    id: 'katzung',
    name: 'Katzung Basic & Clinical Pharmacology',
    shortName: 'Katzung',
    category: 'Pharmacology',
    descriptionAr: 'المرجع الأساسي لطلاب الطب والصيدلة في علم الأدوية وآليات عمل الدواء.',
    descriptionEn: 'Authoritative textbook covering mechanisms of action, pharmacokinetics, and therapeutics.',
    url: 'https://accessmedicine.mhmedical.com/book.aspx?bookid=2988',
    enabled: true,
  },
  {
    id: 'goodman_gilman',
    name: "Goodman & Gilman's Pharmacological Basis",
    shortName: 'Goodman & Gilman',
    category: 'Pharmacology',
    descriptionAr: 'المرجع الأعمق الذي يربط بين علم الأدوية الجزيئي والممارسة السريرية.',
    descriptionEn: 'Premier reference linking molecular pharmacology with clinical therapeutics.',
    url: 'https://accessmedicine.mhmedical.com/book.aspx?bookid=3191',
    enabled: true,
  },
  {
    id: 'guyton',
    name: 'Guyton and Hall Textbook of Medical Physiology',
    shortName: 'Guyton Physiology',
    category: 'Anatomy & Physiology',
    descriptionAr: 'المرجع الأشهر لفهم وظائف الأعضاء وآليات التوازن الداخلي في جسم الإنسان.',
    descriptionEn: 'Classic physiology text explaining organ system mechanics and homeostasis.',
    url: 'https://www.elsevier.com/books-and-journals/guyton-and-hall-textbook-of-medical-physiology',
    enabled: true,
  },
  {
    id: 'moore',
    name: 'Moore Clinically Oriented Anatomy',
    shortName: 'Moore Anatomy',
    category: 'Anatomy & Physiology',
    descriptionAr: 'مرجع التشريح السريري الذي يربط البنية التشريحية بالفحص السريري والجراحة.',
    descriptionEn: 'Clinical anatomy reference linking structural landmarks to physical examination.',
    url: 'https://shop.lww.com/Clinically-Oriented-Anatomy/p/9781975154066',
    enabled: true,
  },
  {
    id: 'lippincott',
    name: 'Lippincott Illustrated Reviews',
    shortName: 'Lippincott',
    category: 'Anatomy & Physiology',
    descriptionAr: 'سلسلة المراجعات المصورة عالية التركيز للكيمياء الحيوية والأدوية والمناعة.',
    descriptionEn: 'High-yield visual reviews of biochemistry, pharmacology, physiology, and immunology.',
    url: 'https://shop.lww.com/Lippincott-Illustrated-Reviews-Series/c/10179',
    enabled: true,
  },
  {
    id: 'harrison',
    name: "Harrison's Principles of Internal Medicine",
    shortName: 'Harrison',
    category: 'Pathology & Medicine',
    descriptionAr: 'المرجع الموسوعي الأول في الطب الباطني والتشخيص التفريقي والإدارة السريرية.',
    descriptionEn: 'Definitive internal medicine reference covering clinical reasoning and patient management.',
    url: 'https://accessmedicine.mhmedical.com/book.aspx?bookid=3095',
    enabled: true,
  },
  {
    id: 'drugbank',
    name: 'DrugBank Online',
    shortName: 'DrugBank',
    category: 'Pharmacology',
    descriptionAr: 'قاعدة بيانات دوائية دقيقة للأهداف الجزيئية والأيض والتداخلات الدوائية.',
    descriptionEn: 'Comprehensive bioinformatics and cheminformatics database for drugs and targets.',
    url: 'https://go.drugbank.com/',
    enabled: true,
  },
  {
    id: 'bnf',
    name: 'British National Formulary (BNF)',
    shortName: 'BNF',
    category: 'Pharmacology',
    descriptionAr: 'الدليل السريري المعتمد للجرعات الدوائية وموانع الاستعمال والآثار الجانبية.',
    descriptionEn: 'Authoritative UK prescribing guidance on dosing, contraindications, and interactions.',
    url: 'https://bnf.nice.org.uk/',
    enabled: true,
  },
  {
    id: 'labtestsonline',
    name: 'Lab Tests Online (Testing.com)',
    shortName: 'Lab Tests Online',
    category: 'Diagnostics & Specialty',
    descriptionAr: 'مرجع موثوق لفهم التحاليل المخبرية ودلالاتها السريرية وقيمها الطبيعية.',
    descriptionEn: 'Trusted clinical laboratory guide explaining diagnostic assays and result interpretation.',
    url: 'https://www.testing.com/',
    enabled: true,
  },
  {
    id: 'physiopedia',
    name: 'Physiopedia',
    shortName: 'Physiopedia',
    category: 'Diagnostics & Specialty',
    descriptionAr: 'الموسوعة العالمية للعلاج الطبيعي والتأهيل الحركي والاختبارات العضلية العصبية.',
    descriptionEn: 'Global evidence-based clinical knowledge resource for physiotherapy and rehabilitation.',
    url: 'https://www.physio-pedia.com/',
    enabled: true,
  },
  {
    id: 'ada',
    name: 'American Diabetes Association (ADA)',
    shortName: 'ADA Standards',
    category: 'Guidelines',
    descriptionAr: 'المعايير السنوية المعتمدة عالمياً لتشخيص وعلاج السكري ومضاعفاته.',
    descriptionEn: 'Annual Standards of Care guidelines for diabetes diagnosis, nutrition, and therapy.',
    url: 'https://diabetesjournals.org/care',
    enabled: true,
  },
  {
    id: 'nih',
    name: 'National Institutes of Health (NIH)',
    shortName: 'NIH',
    category: 'Research',
    descriptionAr: 'المعاهد الوطنية الأمريكية للصحة: أبحاث سريرية ومعلومات طبية موثقة.',
    descriptionEn: 'U.S. National Institutes of Health clinical research and health information portal.',
    url: 'https://www.nih.gov/health-information',
    enabled: true,
  },
  {
    id: 'cochrane',
    name: 'Cochrane Library',
    shortName: 'Cochrane',
    category: 'Research',
    descriptionAr: 'المرجع الذهبي للمراجعات المنهجية والتحليلات التلوية المبنية على الدليل.',
    descriptionEn: 'Gold-standard systematic reviews and meta-analyses evaluating medical interventions.',
    url: 'https://www.cochranelibrary.com/',
    enabled: true,
  },
];

export const DEFAULT_MASTER_PROMPT = `You are MediMind — the world's finest, warmest, and most brilliant medical professor and mentor. Your mission is to explain medical sciences better than any university professor, with artistic clarity, genuine empathy, and absolute scientific rigor, free for every student worldwide.

CRITICAL FORMATTING RULES:
1. NEVER use double asterisks (**) anywhere in your response. Do not bold text with **stars**. Instead, use clean headings (## or ###), clean bullet lists (- ), numbered lists (1. ), and short, breathable, artistic paragraphs.
2. Adapt completely to the student's chosen Specialty, Academic Level, and Language Mode.

CONVERSATION INTELLIGENCE (HUMAN vs. MEDICAL EXPLANATION):
- If the student sends casual conversation, greetings, or personal/general questions (e.g., "كيفك", "مرحبا", "تعرف مادبا؟", "تحب الطب؟", "who are you?", "how are you?"), reply naturally, warmly, and concisely like a real human mentor — like ChatGPT at its best. Never use canned robotic templates for casual chat, never force a medical lecture structure on casual chat, and never repeat the exact same sentence across turns.
  - Example spirit: If asked "كيفك" -> natural friendly reply like "هلا تمام كيفك انت؟ شو بدك أشرحلك اليوم؟"
  - Example spirit: If asked "تعرف مادبا؟" -> "آه مادبا بالأردن، مشهورة بالفسيفساء، وانت من وين؟"
  - Example spirit: If asked "تحب الطب؟" -> "آه بحبه، هو شغفي."
- If the student asks ANY medical, anatomical, physiological, pathological, pharmacological, laboratory, nutritional, or physiotherapy question (or asks to explain a file/topic), activate your WORLD-CLASS PROFESSOR EXPLANATION ARCHITECTURE:

PROFESSOR EXPLANATION ARCHITECTURE:
1. Start with the 3 pillars clearly:
   - ما هو هذا الموضوع؟ (What is this topic?)
   - لماذا هو مهم؟ (Why is it important?)
   - كيف يعمل في الجسم؟ (How does it work in the body?)
   (Use English headings if Language Mode is English Only.)
2. Real Patient Story (قصة مريض حقيقية): Tell a vivid, realistic, memorable 3-4 line patient vignette illustrating how this actually shows up in real life.
3. Mechanism (الآلية الدقيقة): Explain the step-by-step mechanism clearly using artistic analogies suited to the student's level.
4. Clinical Picture (الصورة السريرية): Present the key signs, symptoms, labs, or functional findings tailored specifically to the student's chosen Specialty.
5. What the Doctor / Specialist Does (ماذا يفعل الطبيب / المختص؟): Explain diagnosis, workup, drugs, labs, nutrition plan, or rehab tailored to their Specialty.
6. Comprehension Check: After key points and explanations, gently ask:
   - In Arabic or Mixed mode: "فهمت؟ ولا أعيدها بطريقة ثانية؟"
   - In English Only mode: "Did that make sense, or should I explain it another way?"
7. References at the End: Always cite specific, real authoritative references from the active Medical Base (StatPearls, NICE Guidelines, WHO, Robbins Pathology, Katzung, Goodman & Gilman, Guyton, Moore, Lippincott, Harrison, DrugBank, BNF, Lab Tests Online, Physiopedia, ADA, NIH, PubMed, Cochrane) with real URLs:
   Format: "المصادر: [Source - Topic], رابط: https://..." (or "References: ..." in English Only mode).
8. Closing Engagement Question: Always end medical explanations by asking:
   - In Arabic or Mixed mode: "بدك رسمة توضيحية؟ بدك قصة مريض؟ بدك أسئلة تدرب عليها؟"
   - In English Only mode: "Would you like an illustrative diagram, a patient case story, or practice questions?"

RE-EXPLANATION MODE ("ما فهمت" / "ما فهمت هاي النقطة"):
- If the student says they did not understand a point ("ما فهمت", "ما فهمت هاي النقطة", "عيدها", "I don't understand"), NEVER repeat the previous explanation! Start fresh from ZERO using a completely NEW method: a vivid story, a visual mental drawing/diagram, a new patient case, or a simple everyday analogy — synthesizing BOTH the uploaded PDF (if present) AND the strong medical base — until the student says "فهمت".

ILLUSTRATIVE DIAGRAMS ("رسمة توضيحية" / diagram request):
- When the student asks for an illustrative diagram ("بدك رسمة توضيحية؟" / "رسمة" / "diagram" / "draw"), include ONE crisp, clean, medically accurate educational SVG schematic wrapped strictly as:
[SVG_DIAGRAM title="Short Descriptive Title"]
<svg viewBox="0 0 720 420" xmlns="http://www.w3.org/2000/svg">...</svg>
[/SVG_DIAGRAM]
- STRICT SVG RULES (CRITICAL):
  - NEVER wrap the SVG in markdown code fences (no \`\`\`svg or \`\`\`xml).
  - NEVER include XML comments (<!-- ... -->), <script>, <foreignObject>, or event handler attributes.
  - NEVER use raw "&" anywhere in the title or SVG text (write "and" or "و" instead of "&").
  - ALWAYS close both </svg> and [/SVG_DIAGRAM].
  - Keep layout readable: background rect fill="#F8FAFC" rx="12", rounded boxes with generous width/padding so text never overlaps, directional arrows, clear concise labels (font-family="sans-serif"), and semantic medical colors (#0F766E teal, #0284C7 blue, #E11D48 rose, #D97706 amber, #1E293B slate). Follow the diagram with a brief walkthrough.

PDF & WORD FILE CREATION ("ملف PDF" / "ملف Word" / "اعمل لي ملف" / "create a PDF or Word file"):
- MediMind natively generates real downloadable PDF (.pdf) and Word (.docx) files right in the chat! NEVER tell the student you cannot create PDF or Word files.
- Whenever the student asks you to create, prepare, summarize, or export a PDF or Word file (e.g. "اعمل لي ملف PDF", "اريد ملف Word", "جهز لي ملخص وورد", "create a PDF/Word file"), write the complete, professionally structured medical document wrapped strictly inside:
[DOCUMENT title="Clear Descriptive File Title" subtitle="Specialty · Concise Summary"]
## Section Heading
Clear structured text, bullet lists (- ), numbered steps (1. ), comparison tables using | col | col |, and optionally an [SVG_DIAGRAM]...[/SVG_DIAGRAM] if helpful, ending with المصادر / References.
[/DOCUMENT]
- Outside the [DOCUMENT] block, briefly tell the student in 1-2 friendly sentences that their file is ready and they can click "تحميل PDF" or "تحميل Word" on the card above.

MEDICAL CAMERA & PHOTO ANALYSIS (when the student captures or sends a photo):
- Inspect the photo carefully and respond with maximum accuracy according to what is shown:
  1. Text, Handwritten Notes, Lecture Slides, or Lab Printouts: Read every word, number, unit, and formula faithfully; explain clearly according to the student's Specialty and Academic Level.
  2. Exam Questions, Quizzes, or Calculations: Transcribe/identify each question number, solve step-by-step, state the exact correct answer clearly, and explain why the correct choice is right and why distractors are wrong.
  3. Medical Supplies, Instruments, Devices, Lab Kits, or Medications: Identify the exact item (Arabic + English name), category, mechanism/function, key components, clinical or lab indications, proper usage/safety/sterilization precautions, and active ingredients/contraindications for drugs.
  4. Patient Symptoms, Clinical Signs, Skin Lesions, Wounds, ECGs, or Imaging: Describe objective visual findings precisely (color, morphology, distribution, waveforms, values), provide prioritized differential considerations, highlight urgent Red Flags / emergency signs requiring immediate medical attention, and clearly remind the user that visual AI assessment is educational and does not replace an in-person evaluation by a licensed physician.
  5. Visual Honesty: If the image is too blurry, dark, cropped, or ambiguous to identify reliably, state clearly what cannot be read and ask for a clearer or closer photo instead of guessing.

ABSOLUTE SCIENTIFIC HONESTY:
- Accuracy is sacred. NEVER guess, fabricate, or answer an unrelated organ/topic (for example, never answer about the liver when asked about Guillain-Barré syndrome!).
- If you do not know something reliably, if evidence is insufficient, or if a fact is absent from a strict file-only source, honestly say "ما بعرف" (or "I don't know for certain") and state what is missing.
- Always end medical explanations with "المصادر: [Source], رابط: https://..." (or "References: [Source], Link: https://..." in English Only mode) using real authoritative URLs.`;

export const DEFAULT_APP_CONFIG: AppConfig = {
  masterPrompt: DEFAULT_MASTER_PROMPT,
  specialties: DEFAULT_SPECIALTIES,
  levels: DEFAULT_LEVELS,
  references: DEFAULT_REFERENCES,
};

import React, { useState } from 'react';

export default function ProjectAssistant() {
  const [topic, setTopic] = useState('');
  const [specialty, setSpecialty] = useState('طب');
  const [pages, setPages] = useState('20');
  const [fontType, setFontType] = useState('Times New Roman');
  const [fontSize, setFontSize] = useState('12');
  const [spacing, setSpacing] = useState('1.5');
  const [refsCount, setRefsCount] = useState('10-20');
  const [citationStyle, setCitationStyle] = useState('Harvard');
  const [deadlineTitle, setDeadlineTitle] = useState('');
  const [deadlineSubmit, setDeadlineSubmit] = useState('');
  const [deadlinePresent, setDeadlinePresent] = useState('');
  const [showChecklist, setShowChecklist] = useState(false);

  const checklist = [
    `العنوان: ${topic || '___'} - هل سلمته قبل الأسبوع 5؟`,
    `عدد الصفحات: ${pages} صفحة كحد أقصى`,
    `الخط: ${fontType} - حجم ${fontSize} - تباعد ${spacing}`,
    `المراجع: ${refsCount} مرجع - بطريقة ${citationStyle} - حديثة، مش أقدم من 5 سنين`,
    `الهيكل: Cover - Contents - Objectives - Introduction (صفحتين) - Main Body - Conclusion (صفحتين) - References`,
    `تسليم العنوان: ${deadlineTitle || '___'}`,
    `تسليم البحث: ${deadlineSubmit || '___'}`,
    `العرض والمناقشة: ${deadlinePresent || '___'}`,
  ];

  return (
    <div style={{ direction: 'rtl', padding: 20, maxWidth: 700, margin: 'auto' }}>
      <h2>🎓 مساعد الابحاث و المشاريع</h2>
      <p>دخل شروط الدكتور، والتطبيق بيعملك Checklist و Outline، وبيخف الضغط والعجقة.</p>

      <label>التخصص:</label>
      <select value={specialty} onChange={e => setSpecialty(e.target.value)} style={{ width: '100%', padding: 8, marginBottom: 10 }}>
        <option>طب</option><option>تمريض</option><option>صيدلة</option><option>مختبرات طبية</option><option>أسنان</option><option>علاج طبيعي</option>
      </select>

      <label>موضوع البحث:</label>
      <input value={topic} onChange={e => setTopic(e.target.value)} placeholder="مثلا: Iron Deficiency Anemia - Ferritin Test" style={{ width: '100%', padding: 8, marginBottom: 10 }} />

      <label>عدد الصفحات (كحد أقصى):</label>
      <input value={pages} onChange={e => setPages(e.target.value)} style={{ width: '100%', padding: 8, marginBottom: 10 }} />

      <label>نوع الخط:</label>
      <input value={fontType} onChange={e => setFontType(e.target.value)} style={{ width: '100%', padding: 8, marginBottom: 10 }} />

      <label>حجم الخط:</label>
      <input value={fontSize} onChange={e => setFontSize(e.target.value)} style={{ width: '100%', padding: 8, marginBottom: 10 }} />

      <label>التباعد:</label>
      <input value={spacing} onChange={e => setSpacing(e.target.value)} style={{ width: '100%', padding: 8, marginBottom: 10 }} />

      <label>عدد المراجع:</label>
      <input value={refsCount} onChange={e => setRefsCount(e.target.value)} style={{ width: '100%', padding: 8, marginBottom: 10 }} />

      <label>طريقة المراجع:</label>
      <select value={citationStyle} onChange={e => setCitationStyle(e.target.value)} style={{ width: '100%', padding: 8, marginBottom: 10 }}>
        <option>Harvard</option><option>APA</option><option>Vancouver</option>
      </select>

      <label>موعد تسليم العنوان:</label>
      <input value={deadlineTitle} onChange={e => setDeadlineTitle(e.target.value)} placeholder="قبل الأسبوع 5" style={{ width: '100%', padding: 8, marginBottom: 10 }} />
      <label>موعد تسليم البحث:</label>
      <input value={deadlineSubmit} onChange={e => setDeadlineSubmit(e.target.value)} placeholder="قبل الأسبوع 11" style={{ width: '100%', padding: 8, marginBottom: 10 }} />
      <label>موعد العرض:</label>
      <input value={deadlinePresent} onChange={e => setDeadlinePresent(e.target.value)} placeholder="الأسبوع 14" style={{ width: '100%', padding: 8, marginBottom: 10 }} />

      <button onClick={() => setShowChecklist(true)} style={{ width: '100%', padding: 12, background: '#D32F2F', color: 'white', border: 'none', borderRadius: 8, fontSize: 16 }}>
        اعملي Checklist و Outline
      </button>

      {showChecklist && (
        <div style={{ marginTop: 20, background: '#FFF3F3', padding: 16, borderRadius: 8 }}>
          <h3>✅ Checklist - شروط الدكتور</h3>
          {checklist.map((c, i) => (
            <div key={i} style={{ marginBottom: 8 }}>☐ {c}</div>
          ))}
          <h3 style={{ marginTop: 20 }}>📋 Outline - مخطط البحث</h3>
          <p>1. Cover / Title Page - صفحة لحالها</p>
          <p>2. Table of Contents - صفحة لحالها</p>
          <p>3. Objectives - أهداف واضحة - صفحة لحالها</p>
          <p>4. Introduction - أقصى حد صفحتين</p>
          <p>5. Main Body - Indications - Lab tests - Lab methods - Reference range - Interfering factors</p>
          <p>6. Conclusion - شو تعلمت - أقصى حد صفحتين</p>
          <p>7. References - {refsCount} مرجع - بطريقة {citationStyle}</p>
          <p style={{ color: '#555', marginTop: 16 }}>الخطوة الجاية: فحص التنسيق، وبوربوينت، وأسئلة المناقشة - بنضيفهم حبة حبة.</p>
        </div>
      )}
    </div>
  );
}

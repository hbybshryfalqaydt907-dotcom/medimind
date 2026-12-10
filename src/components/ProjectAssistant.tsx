import React, { useState } from 'react';

const inputStyle = {
  width: '100%',
  padding: 12,
  marginBottom: 12,
  background: '#FFFFFF',
  color: '#000000',
  border: '2px solid #D32F2F',
  borderRadius: 10,
  fontSize: 16,
  outline: 'none',
  boxSizing: 'border-box' as const,
};

const labelStyle = {
  display: 'block' as const,
  fontWeight: 'bold' as const,
  marginBottom: 6,
  color: '#000000',
  fontSize: 16,
};

export default function ProjectAssistant() {
  const [topic, setTopic] = useState('');
  const [specialty, setSpecialty] = useState('طب');
  const [pages, setPages] = useState('20');
  const [fontType, setFontType] = useState('Times New Roman');
  const [fontSize, setFontSize] = useState('12');
  const [spacing, setSpacing] = useState('1.5');
  const [refsCount, setRefsCount] = useState('10-20');
  const [citationStyle, setCitationStyle] = useState('【entity-Harvard¦canonical_name=Harvard】');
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
    <div style={{ direction: 'rtl', padding: 16, paddingBottom: 140, maxWidth: 700, margin: 'auto', background: '#FFFFFF', color: '#000000', minHeight: '100%', overflowY: 'auto' }}>
      <h2 style={{ color: '#000000' }}>🎓 مساعد الابحاث و المشاريع</h2>
      <p style={{ color: '#333333' }}>دخل شروط الدكتور، والتطبيق بيعملك Checklist و Outline، وبيخف الضغط والعجقة.</p>

      <label style={labelStyle}>التخصص:</label>
      <select value={specialty} onChange={e => setSpecialty(e.target.value)} style={inputStyle}>
        <option value="طب">طب</option><option value="تمريض">تمريض</option><option value="صيدلة">صيدلة</option><option value="مختبرات طبية">مختبرات طبية</option><option value="أسنان">أسنان</option><option value="علاج طبيعي">علاج طبيعي</option>
      </select>

      <label style={labelStyle}>موضوع البحث:</label>
      <input value={topic} onChange={e => setTopic(e.target.value)} placeholder="مثلا: Iron Deficiency Anemia - Ferritin Test" style={inputStyle} />

      <label style={labelStyle}>عدد الصفحات (كحد أقصى):</label>
      <input value={pages} onChange={e => setPages(e.target.value)} style={inputStyle} />

      <label style={labelStyle}>نوع الخط:</label>
      <input value={fontType} onChange={e => setFontType(e.target.value)} style={inputStyle} />

      <label style={labelStyle}>حجم الخط:</label>
      <input value={fontSize} onChange={e => setFontSize(e.target.value)} style={inputStyle} />

      <label style={labelStyle}>التباعد:</label>
      <input value={spacing} onChange={e => setSpacing(e.target.value)} style={inputStyle} />

      <label style={labelStyle}>عدد المراجع:</label>
      <input value={refsCount} onChange={e => setRefsCount(e.target.value)} style={inputStyle} />

      <label style={labelStyle}>طريقة المراجع:</label>
      <select value={citationStyle} onChange={e => setCitationStyle(e.target.value)} style={inputStyle}>
        <option value="Harvard">Harvard</option><option value="APA">APA</option><option value="Vancouver">Vancouver</option>
      </select>

      <label style={labelStyle}>موعد تسليم العنوان:</label>
      <input value={deadlineTitle} onChange={e => setDeadlineTitle(e.target.value)} placeholder="قبل الأسبوع 5" style={inputStyle} />
      <label style={labelStyle}>موعد تسليم البحث:</label>
      <input value={deadlineSubmit} onChange={e => setDeadlineSubmit(e.target.value)} placeholder="قبل الأسبوع 11" style={inputStyle} />
      <label style={labelStyle}>موعد العرض:</label>
      <input value={deadlinePresent} onChange={e => setDeadlinePresent(e.target.value)} placeholder="الأسبوع 14" style={inputStyle} />

      <button onClick={() => setShowChecklist(true)} style={{ width: '100%', padding: 14, background: '#D32F2F', color: 'white', border: 'none', borderRadius: 10, fontSize: 18, fontWeight: 'bold' }}>
        اعملي Checklist و Outline
      </button>

      {showChecklist && (
        <div style={{ marginTop: 20, background: '#FFF3F3', padding: 16, borderRadius: 10, color: '#000000', border: '2px solid #D32F2F' }}>
          <h3>✅ Checklist - شروط الدكتور</h3>
          {checklist.map((c, i) => (
            <div key={i} style={{ marginBottom: 10, background: '#FFFFFF', padding: 10, borderRadius: 8, border: '1px solid #DDD' }}>☐ {c}</div>
          ))}
          <h3 style={{ marginTop: 20 }}>📋 Outline - مخطط البحث</h3>
          <p>1. Cover / Title Page - صفحة لحالها</p>
          <p>2. Table of Contents - صفحة لحالها</p>
          <p>3. Objectives - أهداف واضحة - صفحة لحالها</p>
          <p>4. Introduction - أقصى حد صفحتين</p>
          <p>5. Main Body - Indications - Lab tests - Lab methods - Reference range - Interfering factors</p>
          <p>6. Conclusion - شو تعلمت - أقصى حد صفحتين</p>
          <p>7. References - {refsCount} مرجع - بطريقة {citationStyle}</p>
        </div>
      )}
    </div>
  );
}

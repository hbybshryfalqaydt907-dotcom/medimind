import React, { useState } from 'react';
import {
  X,
  Lock,
  Save,
  RotateCcw,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import type { AppConfig, MedicalReference } from '../data/medicalDefaults';

interface DeveloperModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfigUpdated: () => void;
}

export function DeveloperModal({
  isOpen,
  onClose,
  onConfigUpdated,
}: DeveloperModalProps) {
  const [pin, setPin] = useState('');
  const [verifiedPin, setVerifiedPin] = useState<string | null>(null);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [tab, setTab] = useState<'prompt' | 'library' | 'specialties'>('prompt');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [newRef, setNewRef] = useState<Omit<MedicalReference, 'id' | 'enabled'>>({
    name: '',
    shortName: '',
    category: 'Guidelines',
    descriptionAr: '',
    descriptionEn: '',
    url: '',
  });

  if (!isOpen) return null;

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setStatus(null);
    try {
      const res = await fetch('/api/developer/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pin.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatus({ type: 'err', text: 'رمز الدخول غير صحيح' });
      } else {
        setVerifiedPin(pin.trim());
        setConfig(data.config);
        setStatus(null);
      }
    } catch {
      setStatus({ type: 'err', text: 'تعذر الاتصال بالخادم' });
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!config || !verifiedPin) return;
    setLoading(true);
    setStatus(null);
    try {
      const res = await fetch('/api/developer/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: verifiedPin, config }),
      });
      if (!res.ok) {
        setStatus({ type: 'err', text: 'فشل حفظ الإعدادات' });
      } else {
        setStatus({ type: 'ok', text: 'تم حفظ إعدادات النظام وتطبيقها لجميع الطلاب' });
        onConfigUpdated();
      }
    } catch {
      setStatus({ type: 'err', text: 'تعذر الحفظ على الخادم' });
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async () => {
    if (!verifiedPin) return;
    setLoading(true);
    setStatus(null);
    try {
      const res = await fetch('/api/developer/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: verifiedPin }),
      });
      const data = await res.json();
      if (res.ok && data.config) {
        setConfig(data.config);
        setStatus({ type: 'ok', text: 'تمت استعادة الإعدادات الافتراضية' });
        onConfigUpdated();
      }
    } catch {
      setStatus({ type: 'err', text: 'تعذر استعادة الإعدادات' });
    } finally {
      setLoading(false);
    }
  };

  const handleAddReference = () => {
    if (!config || !newRef.name.trim() || !newRef.url.trim()) return;
    const item: MedicalReference = {
      id: `ref_${Date.now()}`,
      name: newRef.name.trim(),
      shortName: newRef.shortName.trim() || newRef.name.trim(),
      category: newRef.category,
      descriptionAr: newRef.descriptionAr.trim() || newRef.name.trim(),
      descriptionEn: newRef.descriptionEn.trim() || newRef.name.trim(),
      url: newRef.url.trim(),
      enabled: true,
    };
    setConfig({ ...config, references: [...config.references, item] });
    setNewRef({
      name: '',
      shortName: '',
      category: 'Guidelines',
      descriptionAr: '',
      descriptionEn: '',
      url: '',
    });
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88dvh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Lock className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              بوابة تحكم المطور — MediMind Control
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close developer panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {!config ? (
          <form onSubmit={handleAuth} className="p-8 max-w-sm mx-auto w-full space-y-4">
            <div className="text-center space-y-1">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                أدخل رمز المطور (PIN)
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                هذا القسم مخصص لمالك المنصة للتحكم في البرومبت والمكتبة الطبية والتخصصات.
              </p>
            </div>

            <input
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="••••"
              autoFocus
              className="w-full text-center tracking-[0.5em] text-lg font-mono-tabular rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2.5 text-slate-900 dark:text-white focus:outline-none focus:border-teal-600"
            />

            {status?.type === 'err' && (
              <div className="flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400 justify-center">
                <AlertCircle className="w-3.5 h-3.5" />
                <span>{status.text}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !pin.trim()}
              className="w-full py-2.5 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-sm font-medium transition-colors"
            >
              {loading ? 'جاري التحقق...' : 'فتح لوحة التحكم'}
            </button>
          </form>
        ) : (
          <>
            {/* Sub-nav */}
            <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-950/40">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
                {[
                  { id: 'prompt' as const, label: 'البرومبت الرئيسي' },
                  { id: 'library' as const, label: `المكتبة (${config.references.length})` },
                  { id: 'specialties' as const, label: 'التخصصات والمستويات' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      tab === t.id
                        ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleReset}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>استعادة الافتراضي</span>
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{loading ? 'جاري الحفظ...' : 'حفظ التغييرات'}</span>
                </button>
              </div>
            </div>

            {status && (
              <div
                className={`px-5 py-2 text-xs flex items-center gap-2 border-b ${
                  status.type === 'ok'
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900'
                    : 'bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-900'
                }`}
              >
                {status.type === 'ok' ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5" />
                )}
                <span>{status.text}</span>
              </div>
            )}

            <div className="flex-1 overflow-y-auto custom-scrollbar p-5 space-y-5">
              {tab === 'prompt' && (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                    التعليمات العليا للذكاء الاصطناعي (Master System Prompt)
                  </label>
                  <textarea
                    dir="ltr"
                    rows={16}
                    value={config.masterPrompt}
                    onChange={(e) => setConfig({ ...config, masterPrompt: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3.5 text-xs font-mono leading-relaxed text-slate-800 dark:text-slate-100 focus:outline-none focus:border-teal-600"
                  />
                </div>
              )}

              {tab === 'library' && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5 bg-slate-50/70 dark:bg-slate-950/30">
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      إضافة مرجع طبي جديد
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                      <input
                        type="text"
                        placeholder="اسم المرجع (مثال: UpToDate)"
                        value={newRef.name}
                        onChange={(e) => setNewRef({ ...newRef, name: e.target.value })}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                      />
                      <input
                        type="url"
                        placeholder="الرابط (https://...)"
                        value={newRef.url}
                        onChange={(e) => setNewRef({ ...newRef, url: e.target.value })}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                        dir="ltr"
                      />
                      <select
                        value={newRef.category}
                        onChange={(e) =>
                          setNewRef({
                            ...newRef,
                            category: e.target.value as MedicalReference['category'],
                          })
                        }
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                      >
                        <option value="Guidelines">Guidelines</option>
                        <option value="Pathology & Medicine">Pathology & Medicine</option>
                        <option value="Pharmacology">Pharmacology</option>
                        <option value="Anatomy & Physiology">Anatomy & Physiology</option>
                        <option value="Diagnostics & Specialty">Diagnostics & Specialty</option>
                        <option value="Research">Research</option>
                      </select>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="وصف مختصر بالعربية"
                        value={newRef.descriptionAr}
                        onChange={(e) =>
                          setNewRef({ ...newRef, descriptionAr: e.target.value })
                        }
                        className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={handleAddReference}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>إضافة</span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {config.references.map((ref, idx) => (
                      <div
                        key={ref.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex flex-col md:flex-row md:items-center justify-between gap-2.5"
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={ref.enabled}
                            onChange={(e) => {
                              const next = [...config.references];
                              next[idx] = { ...ref, enabled: e.target.checked };
                              setConfig({ ...config, references: next });
                            }}
                            className="mt-1 accent-teal-700"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {ref.name}
                            </div>
                            <input
                              type="url"
                              dir="ltr"
                              value={ref.url}
                              onChange={(e) => {
                                const next = [...config.references];
                                next[idx] = { ...ref, url: e.target.value };
                                setConfig({ ...config, references: next });
                              }}
                              className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1 text-[11px] font-mono text-slate-600 dark:text-slate-300"
                            />
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            const next = config.references.filter((r) => r.id !== ref.id);
                            setConfig({ ...config, references: next });
                          }}
                          className="self-end md:self-center p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                          title="حذف المرجع"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tab === 'specialties' && (
                <div className="space-y-4">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    التخصصات الطبية (5 تخصصات)
                  </div>
                  <div className="space-y-2.5">
                    {config.specialties.map((spec, idx) => (
                      <div
                        key={spec.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <label className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                            <input
                              type="checkbox"
                              checked={spec.enabled}
                              onChange={(e) => {
                                const next = [...config.specialties];
                                next[idx] = { ...spec, enabled: e.target.checked };
                                setConfig({ ...config, specialties: next });
                              }}
                              className="accent-teal-700"
                            />
                            <span>
                              {spec.nameAr} · {spec.nameEn}
                            </span>
                          </label>
                        </div>
                        <textarea
                          dir="ltr"
                          rows={2}
                          value={spec.focusInstruction}
                          onChange={(e) => {
                            const next = [...config.specialties];
                            next[idx] = { ...spec, focusInstruction: e.target.value };
                            setConfig({ ...config, specialties: next });
                          }}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2 text-xs font-mono text-slate-700 dark:text-slate-200"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

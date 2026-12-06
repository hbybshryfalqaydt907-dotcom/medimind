import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogIn,
  Mail,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import {
  DEFAULT_LEVELS,
  DEFAULT_SPECIALTIES,
  type LevelId,
  type SpecialtyId,
} from '../data/medicalDefaults';

export interface SignupInitialPrefs {
  displayName?: string;
  specialtyId?: SpecialtyId;
  levelId?: LevelId;
}

interface AuthScreenProps {
  onContinueAsGuest: () => void;
  onBeforeSignup?: (initialPrefs: SignupInitialPrefs) => void;
  onAuthCompleted: (initialPrefs?: SignupInitialPrefs) => void;
}

function withAuthTimeout<T>(promise: Promise<T>, ms = 12000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject({ code: 'auth/timeout' });
    }, ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function mapAuthError(err: unknown): { message: string; needsEmailEnable?: boolean } {
  const code =
    typeof err === 'object' && err && 'code' in err
      ? String((err as { code?: string }).code || '')
      : '';
  if (code.includes('operation-not-allowed')) {
    return {
      needsEmailEnable: true,
      message:
        'إنشاء الحساب بالإيميل غير مفعّل بعد في Firebase Console (Authentication -> Sign-in method -> Email/Password). يمكنك تفعيله من لوحة Firebase أو المتابعة فوراً بحساب Google أو كضيف.',
    };
  }
  if (code.includes('timeout')) {
    return {
      message:
        'انتهت مهلة الاتصال بخادم التسجيل. تأكد من الإنترنت أو جرّب المتابعة بحساب Google أو تابع كضيف.',
    };
  }
  if (code.includes('unauthorized-domain')) {
    return {
      message:
        'نطاق المعاينة الحالي غير مضاف في Authorized domains داخل Firebase Authentication. يمكنك المتابعة كضيف أو إضافة النطاق من Firebase Console.',
    };
  }
  if (code.includes('popup-blocked')) {
    return {
      message:
        'المتصفح منع نافذة تسجيل الدخول عبر Google. يرجى السماح بالنوافذ المنبثقة لهذا الموقع ثم المحاولة مجدداً.',
    };
  }
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found')) {
    return { message: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' };
  }
  if (code.includes('email-already-in-use')) {
    return { message: 'هذا البريد الإلكتروني مسجل مسبقاً. اضغط على "سجل دخول" للمتابعة.' };
  }
  if (code.includes('weak-password')) {
    return { message: 'كلمة المرور ضعيفة جداً. يجب أن تكون 6 أحرف أو أرقام على الأقل.' };
  }
  if (code.includes('invalid-email')) {
    return { message: 'صيغة البريد الإلكتروني غير صحيحة.' };
  }
  if (code.includes('popup-closed-by-user') || code.includes('cancelled-popup-request')) {
    return { message: 'تم إغلاق نافذة تسجيل الدخول عبر Google قبل إتمام العملية.' };
  }
  if (code.includes('too-many-requests')) {
    return { message: 'تم إرسال محاولات كثيرة مؤقتاً. يرجى الانتظار قليلاً ثم المحاولة مرة أخرى.' };
  }
  if (code.includes('network-request-failed')) {
    return { message: 'تعذر الاتصال بالإنترنت. يمكنك المتابعة كضيف أو التحقق من الشبكة.' };
  }
  return {
    message: code
      ? `تعذر إتمام العملية حالياً (${code}). يرجى المحاولة مرة أخرى أو المتابعة بحساب Google.`
      : 'تعذر إتمام العملية حالياً. يرجى المحاولة مرة أخرى أو المتابعة بحساب Google.',
  };
}

export function AuthScreen({
  onContinueAsGuest,
  onBeforeSignup,
  onAuthCompleted,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [specialtyId, setSpecialtyId] = useState<SpecialtyId>('medicine');
  const [levelId, setLevelId] = useState<LevelId>('year2');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsEmailEnable, setNeedsEmailEnable] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [logoError, setLogoError] = useState(false);
  const errorBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (errorMsg && errorBoxRef.current) {
      errorBoxRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [errorMsg]);

  const clearStatus = () => {
    setErrorMsg(null);
    setNeedsEmailEnable(false);
    setSuccessMsg(null);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearStatus();
    if (!email.trim() || !password) {
      setErrorMsg('يرجى إدخال البريد الإلكتروني وكلمة المرور.');
      return;
    }
    setLoading(true);
    try {
      await withAuthTimeout(signInWithEmailAndPassword(auth, email.trim(), password));
      onAuthCompleted();
    } catch (err) {
      const mapped = mapAuthError(err);
      setErrorMsg(mapped.message);
      setNeedsEmailEnable(Boolean(mapped.needsEmailEnable));
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    clearStatus();
    const cleanName = name.trim();
    if (!cleanName) {
      setErrorMsg('يرجى إدخال الاسم الكامل في الحقل الأول أولاً.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setErrorMsg('يرجى إدخال بريد إلكتروني صحيح.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('يرجى إدخال كلمة مرور من 6 أحرف أو أرقام على الأقل.');
      return;
    }
    const initPrefs: SignupInitialPrefs = {
      displayName: cleanName,
      specialtyId,
      levelId,
    };
    onBeforeSignup?.(initPrefs);
    setLoading(true);
    try {
      const cred = await withAuthTimeout(
        createUserWithEmailAndPassword(auth, email.trim(), password)
      );
      await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
      sendEmailVerification(cred.user).catch(() => {});
      onAuthCompleted(initPrefs);
    } catch (err) {
      const mapped = mapAuthError(err);
      setErrorMsg(mapped.message);
      setNeedsEmailEnable(Boolean(mapped.needsEmailEnable));
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    clearStatus();
    if (!email.trim()) {
      setErrorMsg('يرجى إدخال بريدك الإلكتروني لإرسال رابط إعادة التعيين.');
      return;
    }
    setLoading(true);
    try {
      await withAuthTimeout(sendPasswordResetEmail(auth, email.trim()));
      setSuccessMsg(
        'تم إرسال رابط إعادة تعيين كلمة السر إلى بريدك الإلكتروني. تحقق من البريد الوارد أو الرسائل غير المرغوب فيها.'
      );
    } catch (err) {
      const mapped = mapAuthError(err);
      setErrorMsg(mapped.message);
      setNeedsEmailEnable(Boolean(mapped.needsEmailEnable));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    clearStatus();
    setGoogleLoading(true);
    try {
      await withAuthTimeout(signInWithPopup(auth, googleProvider), 25000);
      onAuthCompleted();
    } catch (err) {
      const mapped = mapAuthError(err);
      setErrorMsg(mapped.message);
      setNeedsEmailEnable(false);
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="min-h-[100dvh] w-full overflow-y-auto custom-scrollbar bg-[#070d19] text-slate-100 flex flex-col items-center justify-center px-4 py-6 sm:py-10 relative"
    >
      {/* Subtle Ambient Teal Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute -top-28 right-1/4 w-96 h-96 rounded-full bg-teal-500/10 blur-3xl" />
        <div className="absolute -bottom-32 left-1/4 w-96 h-96 rounded-full bg-cyan-500/10 blur-3xl" />
      </div>

      <div className="relative z-10 w-full max-w-lg space-y-5">
        {/* MediMind Header Brand (Strictly MediMind) */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-16 h-16 rounded-2xl overflow-hidden border border-teal-500/35 bg-slate-900 shadow-lg shadow-teal-950/60 flex items-center justify-center">
            {!logoError ? (
              <img
                src="/src/assets/images/medimind_logo_dark_1796574486582.jpg"
                alt="MediMind"
                onError={() => setLogoError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <Sparkles className="w-8 h-8 text-teal-400" />
            )}
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              MediMind · ميديمايند
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              معلمك الطبي الذكي — متزامن تلقائياً عبر جميع أجهزتك ومجاني لكل الطلاب
            </p>
          </div>
        </div>

        {/* Main Glass Auth Card */}
        <div className="rounded-3xl border border-slate-800/90 bg-slate-900/80 backdrop-blur-xl p-5 sm:p-6 shadow-2xl space-y-5">
          {/* Mode Switcher */}
          {mode !== 'reset' ? (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-950/80 border border-slate-800/80">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  clearStatus();
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                  mode === 'login'
                    ? 'bg-teal-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <LogIn className="w-4 h-4" />
                <span>سجل دخول</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  clearStatus();
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                  mode === 'signup'
                    ? 'bg-teal-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <UserPlus className="w-4 h-4" />
                <span>اعمل حساب جديد</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <KeyRound className="w-4 h-4 text-teal-400" />
                <span>استعادة كلمة السر</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  clearStatus();
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-400 hover:text-teal-300"
              >
                <span>العودة لتسجيل الدخول</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {successMsg && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-200 flex items-start gap-2 leading-relaxed">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Login Form */}
          {mode === 'login' && (
            <form noValidate onSubmit={handleLogin} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  البريد الإلكتروني
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@university.edu"
                    className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 py-2.5 ps-3 pe-10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-teal-500"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-300">
                    كلمة المرور
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setErrorMsg(null);
                      setSuccessMsg(null);
                    }}
                    className="text-xs font-medium text-teal-400 hover:text-teal-300"
                  >
                    نسيت كلمة السر؟
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 py-2.5 ps-10 pe-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-teal-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                    aria-label="Toggle password visibility"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || googleLoading}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white text-sm font-bold shadow-lg shadow-teal-950/40 transition-colors"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
                <span>سجل دخول</span>
              </button>
            </form>
          )}

          {/* Signup Form */}
          {mode === 'signup' && (
            <form noValidate onSubmit={handleSignup} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    الاسم الكامل
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="مثال: حبيب / سارة"
                    className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 py-2.5 px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-teal-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    البريد الإلكتروني
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@university.edu"
                    className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 py-2.5 px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-teal-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  كلمة المرور (6 أحرف على الأقل)
                </label>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 py-2.5 ps-10 pe-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-teal-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                    aria-label="Toggle password visibility"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Specialty Cards (All 5) */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  التخصص الجامعي (5 تخصصات)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {DEFAULT_SPECIALTIES.map((spec) => {
                    const active = specialtyId === spec.id;
                    return (
                      <button
                        key={spec.id}
                        type="button"
                        onClick={() => setSpecialtyId(spec.id)}
                        className={`px-2.5 py-2 rounded-xl border text-xs font-semibold transition-all text-center ${
                          active
                            ? 'border-teal-400 bg-teal-500/20 text-teal-200'
                            : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:text-white hover:border-slate-700'
                        }`}
                      >
                        {spec.nameAr}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Academic Level Cards (All 6) */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  المستوى العلمي (6 مستويات)
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {DEFAULT_LEVELS.map((lvl) => {
                    const active = levelId === lvl.id;
                    return (
                      <button
                        key={lvl.id}
                        type="button"
                        onClick={() => setLevelId(lvl.id)}
                        className={`px-2 py-2 rounded-xl border text-[11px] font-semibold transition-all text-center ${
                          active
                            ? 'border-teal-400 bg-teal-500/20 text-teal-200'
                            : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:text-white hover:border-slate-700'
                        }`}
                      >
                        {lvl.nameAr}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || googleLoading}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white text-sm font-bold shadow-lg shadow-teal-950/40 transition-colors"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
                <span>اعمل حساب جديد وابدأ</span>
              </button>
            </form>
          )}

          {/* Reset Password Form */}
          {mode === 'reset' && (
            <form noValidate onSubmit={handleResetPassword} className="space-y-3.5">
              <p className="text-xs text-slate-400 leading-relaxed">
                أدخل بريدك الإلكتروني وسنرسل لك رابطاً آمناً لإعادة تعيين كلمة المرور فوراً.
              </p>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@university.edu"
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 py-2.5 ps-3 pe-10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-teal-500"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white text-sm font-bold transition-colors"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                <span>إرسال رابط استعادة كلمة السر</span>
              </button>
            </form>
          )}

          {/* Inline Error Alert (Always visible right beside action buttons on mobile) */}
          {errorMsg && (
            <div
              ref={errorBoxRef}
              role="alert"
              className="rounded-2xl border border-rose-500/50 bg-rose-950/60 px-3.5 py-3 text-xs text-rose-100 leading-relaxed space-y-2.5"
            >
              <p>{errorMsg}</p>
              {needsEmailEnable && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={googleLoading}
                    onClick={handleGoogleSignIn}
                    className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-bold transition-colors"
                  >
                    الدخول بحساب Google الآن
                  </button>
                  <button
                    type="button"
                    onClick={onContinueAsGuest}
                    className="px-3 py-1.5 rounded-lg border border-slate-600 bg-slate-900/90 hover:bg-slate-800 text-slate-200 text-[11px] font-semibold transition-colors"
                  >
                    تابع كضيف
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Divider + Google Sign In */}
          {mode !== 'reset' && (
            <>
              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-800" />
                <span className="shrink mx-3 text-[11px] text-slate-500">أو</span>
                <div className="flex-grow border-t border-slate-800" />
              </div>

              <button
                type="button"
                disabled={loading || googleLoading}
                onClick={handleGoogleSignIn}
                className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl border border-slate-700 bg-slate-950/60 hover:bg-slate-800 text-sm font-semibold text-white transition-colors"
              >
                {googleLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-teal-400" />
                ) : (
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 5c1.6 0 3 .6 4.1 1.6l3.1-3.1C17.3 1.7 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.8C6.2 7.2 8.9 5 12 5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6l3.7 2.9c2.2-2 3.7-5 3.7-8.7z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.3 14.8c-.2-.8-.4-1.6-.4-2.5s.2-1.7.4-2.5L1.6 7C.6 9 0 11.2 0 13.5s.6 4.5 1.6 6.5l3.7-2.9z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5l-3.7 2.9C3.5 21 7.4 24 12 24z"
                    />
                  </svg>
                )}
                <span>المتابعة بحساب Google</span>
              </button>
            </>
          )}

          {/* Guest Option with Explicit Warning */}
          <div className="rounded-2xl border border-amber-500/35 bg-amber-950/25 p-3.5 space-y-2.5">
            <div className="flex items-start gap-2 text-xs text-amber-200 leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>حساب الضيف ما بينحفظ اذا غيرت جهازك</span>
            </div>
            <button
              type="button"
              onClick={onContinueAsGuest}
              className="w-full py-2.5 px-4 rounded-xl border border-slate-700/90 bg-slate-900/90 hover:bg-slate-800 text-xs sm:text-sm font-semibold text-slate-200 transition-colors"
            >
              تابع كضيف
            </button>
          </div>
        </div>

        <div className="flex items-center justify-center gap-2 text-[11px] text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5 text-teal-500" />
          <span>بياناتك الدراسية محفوظة ومشفرة وخاصة بحسابك فقط</span>
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  isArabicLayout?: boolean;
}

export function PWAInstallButton({ isArabicLayout = true }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-700 text-white text-xs font-medium transition-colors whitespace-nowrap shadow-xs"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{isArabicLayout ? 'تثبيت التطبيق' : 'Install App'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-700 text-white text-xs font-medium transition-colors whitespace-nowrap shadow-xs"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>{isArabicLayout ? 'تثبيت التطبيق' : 'Install App'}</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              dir={isArabicLayout ? 'rtl' : 'ltr'}
              className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {isArabicLayout
                    ? 'تثبيت MediMind على الآيفون / الآيباد'
                    : 'Install MediMind on iPhone / iPad'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {isArabicLayout ? (
                  <>
                    <p className="flex items-center gap-2">
                      <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-teal-100 dark:bg-teal-900/50 text-teal-800 dark:text-teal-300 text-xs font-semibold shrink-0">
                        1
                      </span>
                      <span>
                        اضغط على زر المشاركة (<Share className="inline w-3.5 h-3.5 mx-0.5" />) في شريط Safari.
                      </span>
                    </p>
                    <p className="flex items-center gap-2">
                      <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-teal-100 dark:bg-teal-900/50 text-teal-800 dark:text-teal-300 text-xs font-semibold shrink-0">
                        2
                      </span>
                      <span>اختر إضافة إلى الشاشة الرئيسية (Add to Home Screen).</span>
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      1. Tap the Share (<Share className="inline w-3.5 h-3.5 mx-0.5" />) button in Safari.
                    </p>
                    <p>2. Scroll down and tap Add to Home Screen.</p>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-medium text-slate-800 dark:text-slate-200 transition-colors"
              >
                {isArabicLayout ? 'حسناً' : 'Close'}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  MonitorDown,
  Share,
  X,
  CheckCircle2,
  ExternalLink,
  Copy,
  Check,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isInIframe, promptInstall } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  const isStandaloneFile =
    typeof window !== 'undefined' && window.location.protocol === 'file:';
  const isElectronDesktop =
    typeof navigator !== 'undefined' && /Electron/i.test(navigator.userAgent);

  if (isStandaloneFile || isElectronDesktop) {
    return null;
  }

  if (isInstalled) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-teal-700 dark:text-teal-400 whitespace-nowrap shrink-0">
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Installed</span>
      </span>
    );
  }

  const appUrl =
    typeof window !== 'undefined' ? window.location.href : '/';

  const handleClick = async () => {
    if (isInstallable) {
      const outcome = await promptInstall();
      if (outcome === 'unavailable') {
        setShowGuide(true);
      }
    } else {
      setShowGuide(true);
    }
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in restricted frame
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Install WellCraft as a standalone Desktop / Mobile App"
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Install App</span>
      </button>

      {showGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto"
            onClick={() => setShowGuide(false)}
          >
            <div
              className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-xl bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 shadow-2xl p-5 text-slate-800 dark:text-slate-100 my-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 mb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-teal-700 dark:text-teal-400 shrink-0">
                    <MonitorDown className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Install WellCraft App · تثبيت البرنامج
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Run offline on Windows, Mac, Android, or iOS
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close install guide"
                  className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isInIframe && (
                <div
                  className="mb-3 rounded-lg border border-amber-200 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/35 p-3.5 text-right"
                  dir="rtl"
                >
                  <p className="text-xs font-semibold text-amber-900 dark:text-amber-300 mb-1">
                    لماذا لم يبدأ التثبيت هنا مباشرة؟
                  </p>
                  <p className="text-[11.5px] leading-relaxed text-amber-800 dark:text-amber-200/90">
                    المتصفح (Chrome / Edge) يمنع تثبيت البرامج من داخل نافذة المعاينة المدمجة (Preview). افتح البرنامج في تبويب مستقل بالزر بالأسفل واضغط{' '}
                    <strong>Install App</strong> وسيتم التثبيت فوراً!
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2" dir="ltr">
                    <a
                      href={appUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-slate-900 dark:bg-slate-100 px-3 py-2 text-xs font-semibold text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Full App to Install · فتح للتثبيت</span>
                    </a>
                    <button
                      type="button"
                      onClick={handleCopyUrl}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition-colors"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Link</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {isIOS ? (
                <div
                  className="space-y-2 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/70 rounded-lg p-3.5 border border-slate-200 dark:border-slate-800 text-right"
                  dir="rtl"
                >
                  <p className="font-semibold text-slate-800 dark:text-white">
                    التثبيت على iPhone / iPad (Safari):
                  </p>
                  <p>
                    1. اضغط على زر{' '}
                    <Share className="w-3.5 h-3.5 inline text-teal-600 dark:text-teal-400 mx-0.5" />{' '}
                    <strong>مشاركة (Share)</strong> في متصفح Safari.
                  </p>
                  <p>
                    2. اختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.
                  </p>
                  <p>
                    3. اضغط <strong>Add</strong> لتثبيت <strong>WellCraft</strong>.
                  </p>
                </div>
              ) : (
                <div
                  className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/70 rounded-lg p-3.5 border border-slate-200 dark:border-slate-800 text-right leading-relaxed"
                  dir="rtl"
                >
                  <p className="font-semibold text-slate-800 dark:text-white">
                    تثبيت البرنامج على الويندوز (Windows 10 / 11):
                  </p>
                  <p>
                    1. افتح رابط البرنامج في تبويب مستقل عبر <strong>Google Chrome</strong> أو <strong>Microsoft Edge</strong>.
                  </p>
                  <p>
                    2. في <strong>Chrome</strong>: اضغط زر <strong>Install App</strong> بالأعلى، أو من القائمة:{' '}
                    <span
                      dir="ltr"
                      className="inline-block font-mono text-[10.5px] bg-slate-200/80 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-1.5 py-0.5 rounded"
                    >
                      ⋮ → Save and share → Install WellCraft
                    </span>
                  </p>
                  <p>
                    3. في <strong>Edge</strong>: اضغط أيقونة التثبيت في شريط العنوان، أو من القائمة:{' '}
                    <span
                      dir="ltr"
                      className="inline-block font-mono text-[10.5px] bg-slate-200/80 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-1.5 py-0.5 rounded"
                    >
                      ⋯ → Apps → Install this site as an app
                    </span>
                  </p>
                  <p>
                    4. سيظهر البرنامج كأيقونة مستقلة على <strong>سطح المكتب (Desktop)</strong> وقائمة <strong>Start</strong> ويعمل كبرنامج ويندوز مستقل.
                  </p>
                  <div className="pt-2 border-t border-slate-200/80 dark:border-slate-700/80 space-y-1">
                    <p className="text-[11px] text-slate-700 dark:text-slate-300 font-medium">
                      يعمل أوفلاين وأونلاين: بعد فتحه مرة واحدة بالإنترنت يعمل أوفلاين بالكامل (الرسومات + الكتالوج + الحفظ المحلي)، وتتم المزامنة تلقائياً عند عودة الإنترنت.
                    </p>
                    <p className="text-[11px] text-teal-700 dark:text-teal-400 font-medium">
                      أو حمل نسخة ملف واحد جاهزة للأوفلاين من:{' '}
                      <span
                        dir="ltr"
                        className="inline-block font-mono text-[10.5px] bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-300 px-1.5 py-0.5 rounded border border-teal-200 dark:border-teal-800"
                      >
                        Export → Offline Editable HTML
                      </span>
                    </p>
                  </div>
                </div>
              )}

              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="px-3.5 py-1.5 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:bg-slate-800 dark:hover:bg-white cursor-pointer transition-colors"
                >
                  حسناً · Close
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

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

  if (isInstalled) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
        <CheckCircle2 className="w-3.5 h-3.5" />
        Installed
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
        title="Install WBS Design as a standalone Desktop / Mobile App"
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 shadow-sm transition-colors cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 text-sky-400" />
        <span>Install WBS Design</span>
        {isInstallable && (
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
        )}
      </button>

      {showGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto"
            onClick={() => setShowGuide(false)}
          >
            <div
              className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-2xl p-5 text-slate-800 my-auto"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-slate-900 flex items-center justify-center text-sky-400 shrink-0">
                  <MonitorDown className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Install WBS Design App · تثبيت البرنامج
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Run offline on Windows, Mac, Android, or iOS
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInIframe && (
              <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-right" dir="rtl">
                <p className="text-xs font-bold text-amber-900 mb-1">
                  لماذا لم يبدأ التثبيت هنا مباشرة؟
                </p>
                <p className="text-[11.5px] leading-relaxed text-amber-800">
                  المتصفح (Chrome / Edge) يمنع تثبيت البرامج من داخل نافذة المعاينة المدمجة (Preview). افتح البرنامج في تبويب مستقل بالزر بالأسفل واضغط{' '}
                  <strong>Install WBS Design</strong> وسيتم التثبيت فوراً!
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2" dir="ltr">
                  <a
                    href={appUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-sky-400" />
                    <span>Open Full App to Install · فتح للتثبيت</span>
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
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
                className="space-y-2 text-xs text-slate-600 bg-slate-50 rounded-xl p-3.5 border border-slate-200 text-right"
                dir="rtl"
              >
                <p className="font-bold text-slate-800">
                  التثبيت على iPhone / iPad (Safari):
                </p>
                <p>
                  1. اضغط على زر{' '}
                  <Share className="w-3.5 h-3.5 inline text-sky-600 mx-0.5" />{' '}
                  <strong>مشاركة (Share)</strong> في متصفح Safari.
                </p>
                <p>
                  2. اختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.
                </p>
                <p>
                  3. اضغط <strong>Add</strong> لتثبيت <strong>WBS Design</strong>.
                </p>
              </div>
            ) : (
              <div
                className="space-y-2.5 text-xs text-slate-600 bg-slate-50 rounded-xl p-3.5 border border-slate-200 text-right leading-relaxed"
                dir="rtl"
              >
                <p className="font-bold text-slate-800">
                  تثبيت البرنامج على الويندوز (Windows 10 / 11):
                </p>
                <p>
                  1. افتح رابط البرنامج في تبويب مستقل عبر <strong>Google Chrome</strong> أو <strong>Microsoft Edge</strong>.
                </p>
                <p>
                  2. في <strong>Chrome</strong>: اضغط زر <strong>Install WBS Design</strong> بالأعلى، أو من القائمة:{' '}
                  <span dir="ltr" className="inline-block font-mono text-[10.5px] bg-slate-200/80 text-slate-900 px-1.5 py-0.5 rounded">
                    ⋮ → Save and share → Install WBS Design
                  </span>
                </p>
                <p>
                  3. في <strong>Edge</strong>: اضغط أيقونة التثبيت في شريط العنوان، أو من القائمة:{' '}
                  <span dir="ltr" className="inline-block font-mono text-[10.5px] bg-slate-200/80 text-slate-900 px-1.5 py-0.5 rounded">
                    ⋯ → Apps → Install this site as an app
                  </span>
                </p>
                <p>
                  4. سيظهر البرنامج كأيقونة مستقلة على <strong>سطح المكتب (Desktop)</strong> وقائمة <strong>Start</strong> ويعمل كبرنامج ويندوز مستقل.
                </p>
                <div className="pt-2 border-t border-slate-200/80 space-y-1">
                  <p className="text-[11px] text-blue-700 font-semibold">
                    يعمل أوفلاين وأونلاين: بعد فتحه مرة واحدة بالإنترنت يعمل أوفلاين بالكامل (الرسومات + الكتالوج + الحفظ المحلي)، وتتم المزامنة تلقائياً عند عودة الإنترنت.
                  </p>
                  <p className="text-[11px] text-emerald-700 font-semibold">
                    أو حمل نسخة ملف واحد جاهزة للأوفلاين من:{' '}
                    <span dir="ltr" className="inline-block font-mono text-[10.5px] bg-emerald-100 text-emerald-900 px-1.5 py-0.5 rounded">
                      Export → Editable HTML
                    </span>
                  </p>
                </div>
              </div>
            )}

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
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

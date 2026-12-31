import { useCallback, useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { ProposedWellboreSketch } from './components/ProposedWellboreSketch';
import { EditorTab } from './components/CompletionLiveEditor';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

export interface WorkflowStepCounts {
  survey: string;
  well: string;
  equipment: string;
  pump_specs: string;
}

const WORKFLOW_NAV: { tab: EditorTab; stepNo: number; label: string }[] = [
  { tab: 'survey', stepNo: 1, label: 'Deviation Survey' },
  { tab: 'well', stepNo: 2, label: 'Well & Casing' },
  { tab: 'equipment', stepNo: 3, label: 'String & Tools' },
  { tab: 'pump_specs', stepNo: 4, label: 'Pump Specs' },
];

const THEME_STORAGE_KEY = 'wbs-design-theme';

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
    } catch {
      // Ignore storage restrictions
    }
    return false;
  });

  const [activeStep, setActiveStep] = useState<EditorTab>('survey');
  const [requestedStep, setRequestedStep] = useState<{
    tab: EditorTab;
    nonce: number;
  } | null>(null);
  const [stepCounts, setStepCounts] = useState<WorkflowStepCounts>({
    survey: '',
    well: '',
    equipment: '',
    pump_specs: '',
  });

  // Sync dark mode class on <html> and persist preference in localStorage
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage restrictions
    }
  }, [isDark]);

  const handleJumpToStep = (tab: EditorTab) => {
    setActiveStep(tab);
    setRequestedStep({ tab, nonce: Date.now() });
  };

  const handleStepCountsChange = useCallback((counts: WorkflowStepCounts) => {
    setStepCounts((prev) =>
      prev.survey === counts.survey &&
      prev.well === counts.well &&
      prev.equipment === counts.equipment &&
      prev.pump_specs === counts.pump_specs
        ? prev
        : counts
    );
  }, []);

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B0E14] text-slate-900 dark:text-slate-100">
      {/* Unified 56px Enterprise Sticky Header (Hidden when printing) */}
      <header className="print:hidden sticky top-0 z-30 bg-white/95 dark:bg-[#0F131D]/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Clean WellCraft brand emblem + two-tone wordmark */}
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="inline-flex items-center gap-2.5 font-display whitespace-nowrap shrink-0 cursor-pointer"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 512 512"
              fill="none"
              aria-hidden="true"
              className="w-8 h-8 rounded-lg shrink-0"
            >
              <defs>
                <linearGradient id="wc-hdr-bg" x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#0B1324" />
                  <stop offset="55%" stopColor="#0F172A" />
                  <stop offset="100%" stopColor="#0C2233" />
                </linearGradient>
                <linearGradient id="wc-hdr-rim" x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.38" />
                  <stop offset="50%" stopColor="#1E293B" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#14B8A6" stopOpacity="0.35" />
                </linearGradient>
                <linearGradient id="wc-hdr-outer" x1="128" y1="92" x2="384" y2="310" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#F8FAFC" />
                  <stop offset="100%" stopColor="#94A3B8" />
                </linearGradient>
                <linearGradient id="wc-hdr-inner" x1="176" y1="112" x2="336" y2="372" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#2DD4BF" />
                  <stop offset="100%" stopColor="#0D9488" />
                </linearGradient>
                <linearGradient id="wc-hdr-core" x1="256" y1="96" x2="256" y2="420" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#7DD3FC" />
                  <stop offset="48%" stopColor="#2DD4BF" />
                  <stop offset="100%" stopColor="#0EA5E9" />
                </linearGradient>
                <radialGradient id="wc-hdr-glow" cx="256" cy="256" r="210" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#14B8A6" stopOpacity="0.20" />
                  <stop offset="100%" stopColor="#0F172A" stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect width="512" height="512" rx="112" fill="url(#wc-hdr-bg)" />
              <rect width="512" height="512" rx="112" fill="url(#wc-hdr-glow)" />
              <rect x="8" y="8" width="496" height="496" rx="104" stroke="url(#wc-hdr-rim)" strokeWidth="6" />
              <rect x="116" y="102" width="280" height="24" rx="12" fill="#334155" />
              <rect x="176" y="96" width="160" height="32" rx="12" fill="#E2E8F0" />
              <path d="M132 146 H166 V278 L132 308 Z" fill="url(#wc-hdr-outer)" />
              <path d="M380 146 H346 V278 L380 308 Z" fill="url(#wc-hdr-outer)" />
              <path d="M188 146 H220 V356 L188 386 Z" fill="url(#wc-hdr-inner)" />
              <path d="M324 146 H292 V356 L324 386 Z" fill="url(#wc-hdr-inner)" />
              <rect x="238" y="138" width="36" height="222" rx="12" fill="url(#wc-hdr-core)" />
              <rect x="224" y="252" width="64" height="24" rx="8" fill="#F8FAFC" />
              <path d="M256 376 L290 404 L256 432 L222 404 Z" fill="#38BDF8" />
            </svg>
            <span className="flex flex-col text-left">
              <span className="text-[15px] font-bold tracking-tight leading-none">
                <span className="text-slate-900 dark:text-white">Well</span>
                <span className="text-teal-600 dark:text-teal-400">Craft</span>
              </span>
              <span className="text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400 leading-none mt-0.5 hidden sm:block">
                Completion Suite
              </span>
            </span>
          </button>

          {/* Zone 2: Single source of truth for the 4 workflow steps (scrollable on mobile) */}
          <nav
            aria-label="Wellbore design workflow steps"
            role="tablist"
            className="flex-1 min-w-0 h-14 flex items-stretch md:justify-center gap-1 sm:gap-5 overflow-x-auto"
          >
            {WORKFLOW_NAV.map((item) => {
              const isCurrent = activeStep === item.tab;
              const counter = stepCounts[item.tab];
              return (
                <button
                  key={item.tab}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  onClick={() => handleJumpToStep(item.tab)}
                  className={`inline-flex items-center gap-1.5 px-2.5 sm:px-1 border-b-2 text-xs sm:text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isCurrent
                      ? 'border-teal-700 dark:border-teal-400 text-slate-950 dark:text-white font-semibold'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      isCurrent
                        ? 'text-teal-700 dark:text-teal-400 font-bold'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {item.stepNo}.
                  </span>
                  <span>{item.label}</span>
                  {counter && (
                    <span className="hidden lg:inline font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                      {counter}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Subtle utility actions (Install ghost + Theme toggle) */}
          <div className="shrink-0 flex items-center gap-1">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="inline-flex items-center justify-center w-8 h-8 rounded-md text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      <main
        id="overview"
        className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-4 space-y-4 print:p-0 print:max-w-none"
      >
        <ProposedWellboreSketch
          logoVariant="heritage"
          requestedStep={requestedStep}
          onActiveStepChange={setActiveStep}
          onStepCountsChange={handleStepCountsChange}
        />
      </main>

      <footer className="print:hidden max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-4 mt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
        <span>WellCraft · Wellbore &amp; Completion Engineering Suite</span>
        <span className="font-mono tabular-nums">
          Excel · PDF · Word · Offline HTML
        </span>
      </footer>

      <OfflineIndicator />
    </div>
  );
}

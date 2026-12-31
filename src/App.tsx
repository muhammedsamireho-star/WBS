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
          {/* Zone 1: Clean single-line brand wordmark */}
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="inline-flex items-center gap-2 font-display text-sm sm:text-base font-bold tracking-tight text-slate-950 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <img
              src="/icon.svg"
              alt="WBS Design"
              className="w-6 h-6 rounded"
            />
            <span>WBS Design</span>
          </button>

          {/* Zone 2: Single source of truth for the 4 workflow steps (scrollable on mobile) */}
          <nav
            aria-label="Wellbore design workflow steps"
            role="tablist"
            className="flex-1 min-w-0 flex items-center md:justify-center gap-1 sm:gap-5 overflow-x-auto py-1"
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
                  className={`relative inline-flex items-center gap-1.5 px-2.5 sm:px-1 py-1.5 text-xs sm:text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isCurrent
                      ? 'text-slate-950 dark:text-white font-semibold'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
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
                  {isCurrent && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-1 -bottom-[11px] h-0.5 bg-teal-700 dark:bg-teal-400 rounded-full"
                    />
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
        <span>WBS Design · Wellbore Schematic &amp; Completion Engineering Suite</span>
        <span className="font-mono tabular-nums">
          Excel · PDF · Word · Offline HTML
        </span>
      </footer>

      <OfflineIndicator />
    </div>
  );
}

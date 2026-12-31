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
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 512 512"
              aria-hidden="true"
              className="w-6 h-6 rounded shrink-0"
            >
              <defs>
                <linearGradient id="wbs-hdr-bg" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#0F172A" />
                  <stop offset="100%" stopColor="#1E293B" />
                </linearGradient>
                <linearGradient id="wbs-hdr-accent" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#38BDF8" />
                  <stop offset="100%" stopColor="#10B981" />
                </linearGradient>
              </defs>
              <rect width="512" height="512" rx="96" fill="url(#wbs-hdr-bg)" />
              <rect x="28" y="28" width="456" height="456" rx="74" fill="none" stroke="#334155" strokeWidth="6" />
              <g transform="translate(256, 72)">
                <rect x="-44" y="18" width="88" height="20" rx="4" fill="#94A3B8" />
                <rect x="-26" y="4" width="52" height="16" rx="3" fill="#CBD5E1" />
                <rect x="-8" y="-12" width="16" height="18" rx="3" fill="#E2E8F0" />
                <line x1="-42" y1="-2" x2="42" y2="-2" stroke="#38BDF8" strokeWidth="6" strokeLinecap="round" />
                <rect x="-86" y="42" width="12" height="164" fill="#475569" rx="2" />
                <rect x="74" y="42" width="12" height="164" fill="#475569" rx="2" />
                <polygon points="-86,206 -102,206 -86,184" fill="#38BDF8" />
                <polygon points="86,206 102,206 86,184" fill="#38BDF8" />
                <rect x="-56" y="42" width="10" height="252" fill="#0E7490" rx="2" />
                <rect x="46" y="42" width="10" height="252" fill="#0E7490" rx="2" />
                <polygon points="-56,294 -70,294 -56,274" fill="#06B6D4" />
                <polygon points="56,294 70,294 56,274" fill="#06B6D4" />
                <rect x="-14" y="42" width="28" height="194" fill="url(#wbs-hdr-accent)" rx="4" />
                <rect x="-22" y="152" width="44" height="18" rx="4" fill="#F59E0B" stroke="#FEF3C7" strokeWidth="2.5" />
                <rect x="-26" y="190" width="52" height="58" rx="7" fill="#2563EB" stroke="#93C5FD" strokeWidth="3" />
                <line x1="-16" y1="208" x2="16" y2="208" stroke="#DBEAFE" strokeWidth="3" />
                <line x1="-16" y1="224" x2="16" y2="224" stroke="#DBEAFE" strokeWidth="3" />
                <polygon points="-56,262 -78,254 -78,270" fill="#10B981" />
                <polygon points="56,262 78,254 78,270" fill="#10B981" />
                <polygon points="-56,282 -78,274 -78,290" fill="#10B981" />
                <polygon points="56,282 78,274 78,290" fill="#10B981" />
              </g>
              <text x="256" y="438" textAnchor="middle" fontFamily="system-ui, -apple-system, sans-serif" fontWeight="800" fontSize="64" letterSpacing="6" fill="#F8FAFC">WBS</text>
              <text x="256" y="468" textAnchor="middle" fontFamily="system-ui, -apple-system, sans-serif" fontWeight="600" fontSize="22" letterSpacing="8" fill="#38BDF8">DESIGN</text>
            </svg>
            <span>WBS Design</span>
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
        <span>WBS Design · Wellbore Schematic &amp; Completion Engineering Suite</span>
        <span className="font-mono tabular-nums">
          Excel · PDF · Word · Offline HTML
        </span>
      </footer>

      <OfflineIndicator />
    </div>
  );
}

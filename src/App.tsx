import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { ProposedWellboreSketch } from './components/ProposedWellboreSketch';
import { EditorTab } from './components/CompletionLiveEditor';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

const WORKFLOW_NAV: { tab: EditorTab; label: string }[] = [
  { tab: 'survey', label: '1. Deviation Survey' },
  { tab: 'well', label: '2. Well & Casing' },
  { tab: 'equipment', label: '3. String & Tools' },
  { tab: 'pump_specs', label: '4. Pump Specs' },
];

export default function App() {
  const [isDark, setIsDark] = useState(false);
  const [activeStep, setActiveStep] = useState<EditorTab>('survey');
  const [requestedStep, setRequestedStep] = useState<{
    tab: EditorTab;
    nonce: number;
  } | null>(null);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDark]);

  const handleJumpToStep = (tab: EditorTab) => {
    setActiveStep(tab);
    setRequestedStep({ tab, nonce: Date.now() });
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B0E14] text-slate-900 dark:text-slate-100">
      {/* Strict 3-Zone Top Bar Contract (Hidden when printing) */}
      <header className="print:hidden sticky top-0 z-30 bg-white/95 dark:bg-[#0F131D]/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand title */}
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="inline-flex items-center gap-2 font-display text-base font-bold tracking-tight text-slate-950 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <img
              src="/icon.svg"
              alt="WBS Design"
              className="w-7 h-7 rounded-md shadow-xs"
            />
            <span>WBS Design</span>
          </button>

          {/* Zone 2: 4 sequential engineering workflow links */}
          <nav
            aria-label="Wellbore design steps"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-400"
          >
            {WORKFLOW_NAV.map((item) => {
              const isCurrent = activeStep === item.tab;
              return (
                <button
                  key={item.tab}
                  type="button"
                  onClick={() => handleJumpToStep(item.tab)}
                  className={`hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isCurrent
                      ? 'text-slate-950 dark:text-white underline underline-offset-8 decoration-emerald-700 dark:decoration-emerald-400 decoration-2'
                      : ''
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0 flex items-center gap-2">
            <PWAInstallButton />
          </div>
        </div>

        {/* Mobile (<768px) scrollable workflow step strip */}
        <nav
          aria-label="Mobile wellbore design steps"
          className="md:hidden border-t border-slate-200 dark:border-slate-800 px-4 py-1.5 flex items-center gap-2 overflow-x-auto"
        >
          {WORKFLOW_NAV.map((item) => {
            const isCurrent = activeStep === item.tab;
            return (
              <button
                key={`mob-${item.tab}`}
                type="button"
                onClick={() => handleJumpToStep(item.tab)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isCurrent
                    ? 'bg-emerald-700 dark:bg-emerald-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main
        id="overview"
        className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 print:p-0 print:max-w-none"
      >
        {/* Clean Workspace Title Strip (Hidden when printing) */}
        <div className="print:hidden flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                WBS Design
              </span>
              <span aria-hidden="true">·</span>
              <span>Wellbore Completion &amp; Trajectory Studio</span>
              <span aria-hidden="true">·</span>
              <span>API / Premium Standard Catalogs</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white mt-1 text-balance">
              Interactive Wellbore Sketch
            </h1>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{isDark ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </div>

        <ProposedWellboreSketch
          logoVariant="heritage"
          requestedStep={requestedStep}
          onActiveStepChange={setActiveStep}
        />
      </main>

      <footer className="print:hidden max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 mt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
        <span>WBS Design · Wellbore Schematic &amp; Completion Engineering Suite</span>
        <span className="font-mono tabular-nums">
          Excel / PDF / Word / Offline Editable HTML Export
        </span>
      </footer>

      <OfflineIndicator />
    </div>
  );
}

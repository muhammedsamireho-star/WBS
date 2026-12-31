import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { ApiEngineeringReport, IntegrityVerdict } from '../utils/apiEngineeringEngine';

interface EngineeringIntegrityPanelProps {
  report: ApiEngineeringReport;
}

function verdictStyle(verdict: IntegrityVerdict): {
  glyph: string;
  label: string;
  textClass: string;
} {
  if (verdict === 'FAIL') {
    return {
      glyph: '✕',
      label: 'FAIL',
      textClass: 'text-rose-700 dark:text-rose-400',
    };
  }
  if (verdict === 'WARN') {
    return {
      glyph: '▲',
      label: 'WARN',
      textClass: 'text-amber-700 dark:text-amber-400',
    };
  }
  return {
    glyph: '✓',
    label: 'PASS',
    textClass: 'text-emerald-700 dark:text-emerald-400',
  };
}

export const EngineeringIntegrityPanel: React.FC<EngineeringIntegrityPanelProps> = ({
  report,
}) => {
  const [expanded, setExpanded] = useState(true);
  const overall = verdictStyle(report.overallVerdict);

  return (
    <section
      aria-label="Live API 5CT and 5C3 Engineering Verification"
      className="print:hidden bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden max-w-[1260px] mx-auto"
    >
      <div className="px-4 py-2 bg-slate-50/70 dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
          <span className="font-semibold text-slate-900 dark:text-white">
            API 5CT/5C3 Integrity
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
            ·
          </span>
          <span className={`font-mono font-bold tabular-nums ${overall.textClass}`}>
            OVERALL: {overall.glyph} {overall.label}
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
            ·
          </span>
          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {report.fluidDensityPpg} ppg (BF {report.buoyancyFactor.toFixed(3)})
          </span>
          <span className="hidden md:inline text-slate-300 dark:text-slate-700" aria-hidden="true">
            ·
          </span>
          <span className="hidden md:inline font-mono tabular-nums text-slate-500 dark:text-slate-400">
            String Wt: {report.stringAirWeightKips} kips air / {report.buoyedWeightKips} kips buoyed
          </span>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <span>{expanded ? 'Hide details' : `Details (${report.checks.length})`}</span>
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {expanded && (
        <div
          className="border-t border-slate-200 dark:border-slate-800 grid gap-px bg-slate-200 dark:bg-slate-800"
          style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}
        >
          {report.checks.map((chk) => {
            const st = verdictStyle(chk.verdict);
            return (
              <div
                key={chk.id}
                title={chk.detail}
                className="bg-white dark:bg-[#111622] px-3.5 py-2.5 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                    {chk.title}
                  </span>
                  <span
                    className={`text-[11px] font-mono font-bold tabular-nums shrink-0 ${st.textClass}`}
                  >
                    {st.glyph} {st.label}
                  </span>
                </div>
                <div className="text-xs font-mono font-semibold tabular-nums text-slate-950 dark:text-white">
                  {chk.valueText}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {chk.thresholdText}
                </div>
                {chk.detail && (
                  <div className="text-[10.5px] leading-snug text-slate-500 dark:text-slate-400 line-clamp-2 pt-1 border-t border-slate-100 dark:border-slate-800/80">
                    {chk.detail}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

import React from 'react';
import { ApiEngineeringReport, IntegrityVerdict } from '../utils/apiEngineeringEngine';

interface EngineeringIntegrityPanelProps {
  report: ApiEngineeringReport;
}

function verdictStyle(verdict: IntegrityVerdict): { glyph: string; textClass: string } {
  if (verdict === 'FAIL') {
    return {
      glyph: '✕ FAIL',
      textClass: 'text-rose-700 dark:text-rose-400',
    };
  }
  if (verdict === 'WARN') {
    return {
      glyph: '▲ WARN',
      textClass: 'text-amber-700 dark:text-amber-400',
    };
  }
  return {
    glyph: '✓ PASS',
    textClass: 'text-emerald-700 dark:text-emerald-400',
  };
}

export const EngineeringIntegrityPanel: React.FC<EngineeringIntegrityPanelProps> = ({
  report,
}) => {
  const overall = verdictStyle(report.overallVerdict);

  return (
    <section
      aria-label="Live API 5CT and 5C3 Engineering Verification"
      className="print:hidden bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden max-w-[1260px] mx-auto"
    >
      <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
          <span className="font-semibold text-slate-900 dark:text-white">
            API 5CT / 5C3 Live Mechanical Integrity
          </span>
          <span className="text-slate-400" aria-hidden="true">
            ·
          </span>
          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
            String Wt: {report.stringAirWeightKips} kips air / {report.buoyedWeightKips} kips buoyed ({report.fluidDensityPpg} ppg · BF {report.buoyancyFactor.toFixed(3)})
          </span>
        </div>
        <div className={`text-xs font-mono font-bold tabular-nums ${overall.textClass}`}>
          OVERALL DESIGN: {overall.glyph}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        {report.checks.map((chk) => {
          const st = verdictStyle(chk.verdict);
          return (
            <div key={chk.id} title={chk.detail} className="p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                  {chk.title}
                </span>
                <span className={`text-[11px] font-mono font-bold shrink-0 ${st.textClass}`}>
                  {st.glyph}
                </span>
              </div>
              <div className="text-xs font-mono font-semibold tabular-nums text-slate-950 dark:text-white">
                {chk.valueText}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {chk.thresholdText}
              </div>
              {chk.detail && (
                <div className="text-[10px] leading-snug text-slate-500 dark:text-slate-400 line-clamp-2 pt-0.5 border-t border-slate-100 dark:border-slate-800/80">
                  {chk.detail}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};

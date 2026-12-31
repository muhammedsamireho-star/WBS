import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Droplets } from 'lucide-react';
import { ComputedCompletionModel } from '../types/completionState';
import { ApiEngineeringReport, IntegrityVerdict } from '../utils/apiEngineeringEngine';
import {
  WellboreTargetMode,
  computeWellboreVolumes,
} from '../utils/wellboreVolumeEngine';

interface EngineeringIntegrityPanelProps {
  report: ApiEngineeringReport;
  computed: ComputedCompletionModel;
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

function fmtBbl(v: number, digits = 1): string {
  return v.toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function fmtStk(bbl: number, bblPerStk: number): string {
  if (!Number.isFinite(bblPerStk) || bblPerStk <= 0) return '—';
  return Math.round(bbl / bblPerStk).toLocaleString();
}

export const EngineeringIntegrityPanel: React.FC<EngineeringIntegrityPanelProps> = ({
  report,
  computed,
}) => {
  const [expanded, setExpanded] = useState(true);
  const [volExpanded, setVolExpanded] = useState(false);
  const [targetMode, setTargetMode] = useState<WellboreTargetMode>('pbtd');
  const [pumpOutputStr, setPumpOutputStr] = useState('0.10');

  const overall = verdictStyle(report.overallVerdict);

  const volumes = useMemo(
    () => computeWellboreVolumes(computed, targetMode),
    [computed, targetMode]
  );

  const pumpOutput = useMemo(() => {
    const parsed = parseFloat(pumpOutputStr);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }, [pumpOutputStr]);

  const bottomShortLabel =
    targetMode === 'td'
      ? `TD ${Math.round(volumes.bottomMdFt).toLocaleString()}'`
      : volumes.pbtdSource === 'PBTD'
      ? `PBTD ${Math.round(volumes.bottomMdFt).toLocaleString()}'`
      : `${volumes.pbtdSource} ${Math.round(volumes.bottomMdFt).toLocaleString()}'`;

  return (
    <section
      aria-label="Live API 5CT and 5C3 Engineering Verification and Wellbore Capacity"
      className="print:hidden bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden max-w-[1260px] mx-auto"
    >
      {/* 1. API 5CT / 5C3 Integrity Strip */}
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

      {/* 2. Collapsible Wellbore Capacity & Annular Volumes (Halliburton 1029.4) */}
      <div className="border-t border-slate-200 dark:border-slate-800">
        <div className="px-4 py-2 bg-slate-50/50 dark:bg-slate-900/40 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
              <Droplets className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              <span>Wellbore Capacity &amp; Volumes</span>
            </span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              ·
            </span>
            {volumes.bottomMdFt > 0 ? (
              <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                Tubing:{' '}
                <strong className="text-slate-950 dark:text-white">
                  {fmtBbl(volumes.tubingCapacityBbl)} bbl
                </strong>
                <span className="text-slate-300 dark:text-slate-700 mx-1.5">·</span>
                Annulus:{' '}
                <strong className="text-slate-950 dark:text-white">
                  {fmtBbl(volumes.annulusTotalBbl)} bbl
                </strong>
                <span className="text-slate-300 dark:text-slate-700 mx-1.5">·</span>
                Below EOT:{' '}
                <strong className="text-slate-950 dark:text-white">
                  {fmtBbl(volumes.belowEotCapacityBbl)} bbl
                </strong>
                <span className="text-slate-300 dark:text-slate-700 mx-1.5">·</span>
                Total Active (0&apos;–{targetMode === 'td' ? 'TD' : 'PBTD'}):{' '}
                <strong className="text-teal-800 dark:text-teal-300">
                  {fmtBbl(volumes.totalActiveCapacityBbl)} bbl
                </strong>{' '}
                <span className="text-slate-500 dark:text-slate-400">
                  ({fmtBbl(volumes.totalActiveCapacityM3)} m³)
                </span>
              </span>
            ) : (
              <span className="font-mono text-slate-500 dark:text-slate-400">
                Enter PBTD / TD &amp; casing strings to compute Halliburton 1029.4 capacities
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* PBTD vs TD Target Toggle */}
            <div
              className="inline-flex items-center p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700"
              role="group"
              aria-label="Capacity Bottom Target"
            >
              <button
                type="button"
                onClick={() => setTargetMode('pbtd')}
                className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                  targetMode === 'pbtd'
                    ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                To PBTD
              </button>
              <button
                type="button"
                onClick={() => setTargetMode('td')}
                className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                  targetMode === 'td'
                    ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                To TD
              </button>
            </div>

            <button
              type="button"
              onClick={() => setVolExpanded((v) => !v)}
              aria-expanded={volExpanded}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 rounded transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>
                {volExpanded
                  ? 'Hide breakdown'
                  : `Breakdown (${volumes.intervals.length})`}
              </span>
              {volExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {volExpanded && (
          <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111622] p-4 space-y-4">
            {volumes.bottomMdFt <= 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No wellbore depth defined yet. Add casing strings and a PBTD or TD depth in Step 2 (Well &amp; Casing) to compute exact surface-to-bottom fluid capacities.
              </p>
            ) : (
              <>
                {/* Source & Barrier Reference Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>
                      Basis: <strong className="text-slate-800 dark:text-slate-200">0&apos; → {bottomShortLabel}</strong>
                    </span>
                    <span>·</span>
                    <span>
                      Halliburton Red Book Constant: <strong className="text-slate-800 dark:text-slate-200">1029.4</strong> (D² / 1029.4 bbl/ft)
                    </span>
                    {volumes.effectiveBarrierTopFt !== null && (
                      <>
                        <span>·</span>
                        <span className="text-amber-700 dark:text-amber-400 font-semibold">
                          Shallowest Permanent Barrier @ {Math.round(volumes.effectiveBarrierTopFt).toLocaleString()}&apos; MD
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* 4 Crisp KPI Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 px-3.5 py-2.5 space-y-1">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Tubing Capacity
                    </div>
                    <div className="text-base font-mono font-bold tabular-nums text-slate-950 dark:text-white">
                      {fmtBbl(volumes.tubingCapacityBbl, 2)}{' '}
                      <span className="text-xs font-semibold text-slate-500">bbl</span>
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {fmtBbl(volumes.tubingCapacityM3, 2)} m³ · {fmtBbl(volumes.tubingCapacityGal, 0)} gal
                    </div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                      Surface → EOT {Math.round(volumes.eotFt).toLocaleString()}&apos; MD
                    </div>
                  </div>

                  <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 px-3.5 py-2.5 space-y-1">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Annular Volume
                    </div>
                    <div className="text-base font-mono font-bold tabular-nums text-slate-950 dark:text-white">
                      {fmtBbl(volumes.annulusTotalBbl, 2)}{' '}
                      <span className="text-xs font-semibold text-slate-500">bbl</span>
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {fmtBbl(volumes.annulusTotalM3, 2)} m³ · {fmtBbl(volumes.annulusTotalGal, 0)} gal
                    </div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                      {volumes.packerDepthFt !== null ? (
                        <>
                          Above Pkr ({Math.round(volumes.packerDepthFt).toLocaleString()}&apos;):{' '}
                          <strong className="font-mono text-slate-700 dark:text-slate-200">
                            {fmtBbl(volumes.annulusAbovePackerBbl, 1)}
                          </strong>{' '}
                          · Below:{' '}
                          <strong className="font-mono text-slate-700 dark:text-slate-200">
                            {fmtBbl(volumes.annulusBelowPackerBbl, 1)}
                          </strong>{' '}
                          bbl
                        </>
                      ) : (
                        'Open Casing–Tubing Annulus (No Packer)'
                      )}
                    </div>
                  </div>

                  <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 px-3.5 py-2.5 space-y-1">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Below EOT → {targetMode === 'td' ? 'TD' : 'PBTD'}
                    </div>
                    <div className="text-base font-mono font-bold tabular-nums text-slate-950 dark:text-white">
                      {fmtBbl(volumes.belowEotCapacityBbl, 2)}{' '}
                      <span className="text-xs font-semibold text-slate-500">bbl</span>
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {fmtBbl(volumes.belowEotCapacityM3, 2)} m³ · {fmtBbl(volumes.belowEotCapacityGal, 0)} gal
                    </div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                      {Math.round(volumes.eotFt).toLocaleString()}&apos; → {Math.round(volumes.bottomMdFt).toLocaleString()}&apos; MD (Full Bore)
                    </div>
                  </div>

                  <div className="rounded-md border border-teal-200 dark:border-teal-900/60 bg-teal-50/50 dark:bg-teal-950/25 px-3.5 py-2.5 space-y-1">
                    <div className="text-[11px] font-semibold text-teal-800 dark:text-teal-300">
                      Total Well Capacity (Active)
                    </div>
                    <div className="text-base font-mono font-bold tabular-nums text-teal-950 dark:text-teal-200">
                      {fmtBbl(volumes.totalActiveCapacityBbl, 2)}{' '}
                      <span className="text-xs font-semibold text-teal-700 dark:text-teal-400">bbl</span>
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-teal-800/80 dark:text-teal-300/80">
                      {fmtBbl(volumes.totalActiveCapacityM3, 2)} m³ · {fmtBbl(volumes.totalActiveCapacityGal, 0)} gal
                    </div>
                    <div className="text-[10.5px] text-slate-600 dark:text-slate-400 pt-1 border-t border-teal-200/70 dark:border-teal-900/60">
                      Empty Hole:{' '}
                      <strong className="font-mono text-slate-800 dark:text-slate-200">
                        {fmtBbl(volumes.totalEmptyCapacityBbl, 1)}
                      </strong>{' '}
                      · Steel:{' '}
                      <strong className="font-mono text-slate-800 dark:text-slate-200">
                        {fmtBbl(volumes.steelDisplacementBbl, 1)}
                      </strong>{' '}
                      bbl
                    </div>
                  </div>
                </div>

                {/* Compact Pump Strokes Calculator Strip */}
                <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-xs">
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="wellcraft-pump-output"
                      className="font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
                    >
                      Pump Strokes Calculator
                    </label>
                    <span className="text-slate-400 text-[11px]">Pump Output:</span>
                    <input
                      id="wellcraft-pump-output"
                      type="number"
                      step="0.01"
                      min="0.001"
                      value={pumpOutputStr}
                      onChange={(e) => setPumpOutputStr(e.target.value)}
                      className="w-20 px-2 py-0.5 text-xs font-mono tabular-nums text-right bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600"
                    />
                    <span className="text-[11px] font-mono text-slate-500">bbl/stk</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums text-[11.5px] text-slate-600 dark:text-slate-300">
                    <span>
                      Tubing:{' '}
                      <strong className="text-slate-950 dark:text-white">
                        {fmtStk(volumes.tubingCapacityBbl, pumpOutput)} stk
                      </strong>
                    </span>
                    <span>
                      Annulus:{' '}
                      <strong className="text-slate-950 dark:text-white">
                        {fmtStk(volumes.annulusTotalBbl, pumpOutput)} stk
                      </strong>
                    </span>
                    <span>
                      Total Active:{' '}
                      <strong className="text-teal-800 dark:text-teal-300">
                        {fmtStk(volumes.totalActiveCapacityBbl, pumpOutput)} stk
                      </strong>
                    </span>
                    <span>
                      Steel Disp:{' '}
                      <strong className="text-slate-900 dark:text-slate-100">
                        {fmtStk(volumes.steelDisplacementBbl, pumpOutput)} stk
                      </strong>
                    </span>
                  </div>
                </div>

                {/* Interval-by-Interval Capacity Breakdown Table */}
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                        <th className="px-3 py-2 whitespace-nowrap">From–To MD (ft)</th>
                        <th className="px-3 py-2 whitespace-nowrap">Conduit &amp; ID (in)</th>
                        <th className="px-3 py-2 whitespace-nowrap">String OD / ID (in)</th>
                        <th className="px-3 py-2 text-right whitespace-nowrap">Length (ft)</th>
                        <th className="px-3 py-2 text-right whitespace-nowrap">Tbg (bbl)</th>
                        <th className="px-3 py-2 text-right whitespace-nowrap">Annulus / Below EOT (bbl)</th>
                        <th className="px-3 py-2 text-right whitespace-nowrap">Total (bbl)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {volumes.intervals.map((seg, idx) => (
                        <tr
                          key={`${seg.fromMdFt}-${seg.toMdFt}-${idx}`}
                          className={
                            idx % 2 === 0
                              ? 'bg-white dark:bg-[#111622]'
                              : 'bg-slate-50/50 dark:bg-slate-900/30'
                          }
                        >
                          <td className="px-3 py-1.5 font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                            {Math.round(seg.fromMdFt).toLocaleString()}&apos; – {Math.round(seg.toMdFt).toLocaleString()}&apos;
                          </td>
                          <td className="px-3 py-1.5 text-slate-800 dark:text-slate-200 whitespace-nowrap">
                            <span>{seg.conduitLabel}</span>{' '}
                            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              ({seg.wellIdIn.toFixed(3)}&quot;)
                            </span>
                          </td>
                          <td className="px-3 py-1.5 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {seg.hasString ? (
                              <>
                                <span>{seg.stringLabel}</span>{' '}
                                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                  ({seg.pipeOdIn.toFixed(3)}&quot; / {seg.pipeIdIn.toFixed(3)}&quot;)
                                </span>
                              </>
                            ) : (
                              <span className="italic text-slate-500 dark:text-slate-400">
                                {seg.stringLabel}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {seg.lengthFt.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                            {seg.tubingVolBbl > 0 ? fmtBbl(seg.tubingVolBbl, 2) : '—'}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                            {seg.belowEotVolBbl > 0
                              ? `${fmtBbl(seg.belowEotVolBbl, 2)}`
                              : seg.annulusVolBbl > 0
                              ? fmtBbl(seg.annulusVolBbl, 2)
                              : '—'}
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono font-semibold tabular-nums text-slate-950 dark:text-white">
                            {fmtBbl(seg.totalActiveVolBbl, 2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100/90 dark:bg-slate-900 font-semibold border-t border-slate-300 dark:border-slate-700 text-slate-950 dark:text-white">
                        <td colSpan={3} className="px-3 py-2 text-[11.5px]">
                          Total Active Wellbore Volume (0&apos; → {Math.round(volumes.bottomMdFt).toLocaleString()}&apos; MD)
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {Math.round(volumes.bottomMdFt).toLocaleString()}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {fmtBbl(volumes.tubingCapacityBbl, 2)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {fmtBbl(volumes.annulusTotalBbl + volumes.belowEotCapacityBbl, 2)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-teal-800 dark:text-teal-300">
                          {fmtBbl(volumes.totalActiveCapacityBbl, 2)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
};

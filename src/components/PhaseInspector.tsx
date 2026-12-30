import React from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react';
import {
  CATEGORY_LABELS,
  EventSeverity,
  SEVERITY_TEXT,
  WELL_PHASES,
  WELLBORE_EVENTS,
  WellPhase,
  WellboreEvent,
} from '../data/wellData';

interface PhaseInspectorProps {
  selectedPhaseId: string;
  selectedEvent: WellboreEvent | null;
  replayDay: number | null;
  isPlaying: boolean;
  onSelectPhase: (phaseId: string) => void;
  onSelectEvent: (event: WellboreEvent | null) => void;
  onToggleReplay: () => void;
  onResetReplay: () => void;
}

const toneTextClass: Record<EventSeverity, string> = {
  nominal: 'text-slate-900 dark:text-slate-100',
  verified: 'text-emerald-700 dark:text-emerald-400',
  caution: 'text-amber-700 dark:text-amber-400',
  critical: 'text-red-700 dark:text-red-400',
};

const severityGlyph: Record<EventSeverity, string> = {
  nominal: '●',
  verified: '✓',
  caution: '▲',
  critical: '✖',
};

export const PhaseInspector: React.FC<PhaseInspectorProps> = ({
  selectedPhaseId,
  selectedEvent,
  replayDay,
  isPlaying,
  onSelectPhase,
  onSelectEvent,
  onToggleReplay,
  onResetReplay,
}) => {
  const activePhase: WellPhase =
    WELL_PHASES.find((p) => p.id === selectedPhaseId) ?? WELL_PHASES[0];
  const phaseEvents = WELLBORE_EVENTS.filter((e) => e.phaseId === activePhase.id);
  const activeIdx = WELL_PHASES.findIndex((p) => p.id === activePhase.id);

  const handlePrev = () => {
    const prevIdx = activeIdx > 0 ? activeIdx - 1 : WELL_PHASES.length - 1;
    onSelectPhase(WELL_PHASES[prevIdx].id);
    onSelectEvent(null);
  };

  const handleNext = () => {
    const nextIdx = activeIdx < WELL_PHASES.length - 1 ? activeIdx + 1 : 0;
    onSelectPhase(WELL_PHASES[nextIdx].id);
    onSelectEvent(null);
  };

  return (
    <div className="bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-lg flex flex-col">
      {/* Phase Selector & Campaign Playback Header */}
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Operational Phase Inspector
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
            {replayDay !== null
              ? `Replay: Day ${replayDay} of 32`
              : `Phase ${activePhase.index} of ${WELL_PHASES.length} · ${activePhase.dateRange}`}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleReplay}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlaying ? 'Pause' : replayDay !== null ? 'Resume' : 'Replay'}</span>
          </button>
          {replayDay !== null && (
            <button
              type="button"
              onClick={onResetReplay}
              aria-label="Reset campaign replay"
              className="inline-flex items-center justify-center w-8 h-8 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Segmented 5-Phase Switcher */}
      <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40">
        <div className="grid grid-cols-5 gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-md">
          {WELL_PHASES.map((phase) => {
            const isActive = phase.id === activePhase.id;
            return (
              <button
                key={phase.id}
                type="button"
                onClick={() => {
                  onSelectPhase(phase.id);
                  onSelectEvent(null);
                }}
                className={`py-1.5 px-2 text-xs font-mono font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                0{phase.index}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Phase Content */}
      <div className="p-5 flex-1 flex flex-col gap-5">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono tabular-nums">
              {activePhase.dateRange} · Days {activePhase.dayStart}–{activePhase.dayEnd}
            </span>
            <span className={`font-medium ${toneTextClass[activePhase.severity]}`}>
              {severityGlyph[activePhase.severity]} {activePhase.statusLabel}
            </span>
          </div>

          <h3 className="text-xl font-semibold text-slate-900 dark:text-slate-100 mt-1.5 tracking-tight">
            0{activePhase.index}. {activePhase.title}
          </h3>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono">
            <span>{activePhase.holeSize}</span>
            <span aria-hidden="true">·</span>
            <span>{activePhase.casingOrBha}</span>
          </div>

          <p className="mt-3.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            {activePhase.summary}
          </p>
        </div>

        {/* 2x2 Key Technical Parameters (Flat Hairline Grid, No Nested Cards) */}
        <div className="grid grid-cols-2 border-t border-l border-slate-200 dark:border-slate-800">
          {activePhase.highlights.map((item) => (
            <div
              key={item.label}
              className="p-3.5 border-r border-b border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/30"
            >
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {item.label}
              </div>
              <div className="mt-1 flex items-baseline gap-1.5 flex-wrap">
                <span
                  className={`text-lg font-mono font-semibold tabular-nums ${
                    toneTextClass[item.tone ?? 'nominal']
                  }`}
                >
                  {item.value}
                </span>
                {item.unit && (
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {item.unit}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Engineering Remediation & Outcome */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Engineering Action &amp; Resolution
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {activePhase.remediation}
          </p>
        </div>

        {/* Focused Borehole Event Detail (when user clicks a specific callout or event) */}
        {selectedEvent && (
          <div className="p-4 rounded-md border border-blue-200 dark:border-blue-900/70 bg-blue-50/50 dark:bg-blue-950/25">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-mono font-medium text-blue-800 dark:text-blue-300">
                Focused Depth: {selectedEvent.depthLabel} · {CATEGORY_LABELS[selectedEvent.category]}
              </span>
              <button
                type="button"
                onClick={() => onSelectEvent(null)}
                className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 font-medium cursor-pointer whitespace-nowrap shrink-0"
              >
                Clear
              </button>
            </div>
            <div className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {selectedEvent.title}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              {selectedEvent.description}
            </p>
            <div className="mt-2 pt-2 border-t border-blue-200/70 dark:border-blue-900/50 flex items-center justify-between gap-2 text-xs font-mono">
              <span className="text-slate-700 dark:text-slate-300">{selectedEvent.metricValue}</span>
              <span className={toneTextClass[selectedEvent.severity]}>
                {severityGlyph[selectedEvent.severity]} {SEVERITY_TEXT[selectedEvent.severity]}
              </span>
            </div>
          </div>
        )}

        {/* Phase Milestones List */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
            Logged Milestones in Phase 0{activePhase.index}
          </div>
          <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
            {phaseEvents.map((evt) => {
              const isSelected = selectedEvent?.id === evt.id;
              return (
                <button
                  key={evt.id}
                  type="button"
                  onClick={() => onSelectEvent(isSelected ? null : evt)}
                  className={`w-full text-left py-2.5 px-2 -mx-2 rounded transition-colors flex items-start justify-between gap-3 cursor-pointer ${
                    isSelected
                      ? 'bg-blue-50/70 dark:bg-blue-950/40'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {evt.title}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                      {evt.depthLabel} · {evt.outcome}
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-mono font-medium shrink-0 ${
                      toneTextClass[evt.severity]
                    }`}
                  >
                    {severityGlyph[evt.severity]} {SEVERITY_TEXT[evt.severity]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Sequential Step Footer */}
      <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/60 dark:bg-slate-900/30">
        <button
          type="button"
          onClick={handlePrev}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <span>Previous Phase</span>
        </button>
        <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
          0{activePhase.index} / 0{WELL_PHASES.length}
        </span>
        <button
          type="button"
          onClick={handleNext}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>Next Phase</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

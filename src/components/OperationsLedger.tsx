import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import {
  CATEGORY_LABELS,
  EventCategory,
  EventSeverity,
  SEVERITY_TEXT,
  WELLBORE_EVENTS,
  WellboreEvent,
} from '../data/wellData';

interface OperationsLedgerProps {
  selectedEventId: string | null;
  onSelectEvent: (event: WellboreEvent) => void;
  onSelectPhase: (phaseId: string) => void;
}

const severityStyle: Record<EventSeverity, string> = {
  nominal: 'text-slate-700 dark:text-slate-300',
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

const FILTER_OPTIONS: { id: 'all' | EventCategory; label: string }[] = [
  { id: 'all', label: 'All Events' },
  { id: 'drilling-casing', label: 'Drilling & Casing' },
  { id: 'mud-losses', label: 'Mud Losses' },
  { id: 'hole-instability', label: 'Hole Instability' },
  { id: 'tests-logging', label: 'Tests & Logging' },
];

export const OperationsLedger: React.FC<OperationsLedgerProps> = ({
  selectedEventId,
  onSelectEvent,
  onSelectPhase,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'all' | EventCategory>('all');
  const [query, setQuery] = useState('');

  const filteredEvents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return WELLBORE_EVENTS.filter((evt) => {
      if (categoryFilter !== 'all' && evt.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        evt.title.toLowerCase().includes(q) ||
        evt.description.toLowerCase().includes(q) ||
        evt.depthLabel.toLowerCase().includes(q) ||
        evt.metricValue.toLowerCase().includes(q) ||
        evt.dateWindow.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, query]);

  return (
    <section
      id="operations"
      className="bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
    >
      {/* Header & Filter Bar */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Operations &amp; Remediation Ledger
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
            Showing {filteredEvents.length} of {WELLBORE_EVENTS.length} logged operational events · Click a row to focus on wellbore
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Segmented Category Filter */}
          <div
            className="inline-flex flex-wrap items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800/80 rounded-md border border-slate-200 dark:border-slate-700"
            role="group"
            aria-label="Filter operations by category"
          >
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCategoryFilter(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  categoryFilter === opt.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search depth, BHA, mud..."
              aria-label="Search operations ledger"
              className="pl-8 pr-7 py-1.5 w-52 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Data Table */}
      {filteredEvents.length === 0 ? (
        <div className="py-12 px-6 text-center">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            No logged events match the current filter
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Adjust your search query or reset the category filter to view all Well AL-54 milestones.
          </p>
          <button
            type="button"
            onClick={() => {
              setCategoryFilter('all');
              setQuery('');
            }}
            className="mt-4 px-4 py-2 text-xs font-medium rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 transition-opacity cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4 whitespace-nowrap">Date Window</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Depth (MD)</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Category</th>
                <th className="py-2.5 px-4">Operational Event &amp; Action</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Measured Value</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 text-xs">
              {filteredEvents.map((evt) => {
                const isSelected = selectedEventId === evt.id;
                return (
                  <tr
                    key={evt.id}
                    onClick={() => {
                      onSelectEvent(evt);
                      onSelectPhase(evt.phaseId);
                    }}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-blue-50/70 dark:bg-blue-950/35'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/45'
                    }`}
                  >
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap align-top">
                      <div>{evt.dateWindow}</div>
                      <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                        {evt.phaseLabel}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap align-top">
                      {evt.depthLabel}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap align-top">
                      {CATEGORY_LABELS[evt.category]}
                    </td>
                    <td className="py-3 px-4 align-top max-w-md">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {evt.title}
                      </div>
                      <p className="text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                        {evt.description}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap align-top">
                      <div>{evt.metricValue}</div>
                      <div className="text-[11px] font-sans text-slate-500 dark:text-slate-400 mt-0.5">
                        {evt.outcome}
                      </div>
                    </td>
                    <td
                      className={`py-3 px-4 font-mono font-medium whitespace-nowrap text-right align-top ${
                        severityStyle[evt.severity]
                      }`}
                    >
                      {severityGlyph[evt.severity]} {SEVERITY_TEXT[evt.severity]}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

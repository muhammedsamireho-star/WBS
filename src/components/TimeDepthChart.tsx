import React, { useState } from 'react';
import {
  TIME_DEPTH_SERIES,
  TimeDepthPoint,
  WELL_PHASES,
  WELLBORE_EVENTS,
  WellboreEvent,
} from '../data/wellData';

interface TimeDepthChartProps {
  selectedPhaseId: string;
  replayDay: number | null;
  onSelectPhase: (phaseId: string) => void;
  onSelectEvent: (event: WellboreEvent) => void;
}

const WIDTH = 960;
const HEIGHT = 330;
const PAD_LEFT = 68;
const PAD_RIGHT = 28;
const PAD_TOP = 32;
const PAD_BOTTOM = 44;
const PLOT_W = WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_H = HEIGHT - PAD_TOP - PAD_BOTTOM;

const MAX_DAY = 32;
const MAX_DEPTH = 9000;

function dayToX(day: number): number {
  return PAD_LEFT + ((day - 1) / (MAX_DAY - 1)) * PLOT_W;
}

function depthToY(depth: number): number {
  return PAD_TOP + (depth / MAX_DEPTH) * PLOT_H;
}

export const TimeDepthChart: React.FC<TimeDepthChartProps> = ({
  selectedPhaseId,
  replayDay,
  onSelectPhase,
  onSelectEvent,
}) => {
  const [hoveredPoint, setHoveredPoint] = useState<TimeDepthPoint | null>(null);
  const [showPhaseBands, setShowPhaseBands] = useState(true);

  const visiblePoints =
    replayDay === null
      ? TIME_DEPTH_SERIES
      : TIME_DEPTH_SERIES.filter((pt) => pt.day <= replayDay);

  const linePath = visiblePoints
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${dayToX(pt.day).toFixed(1)} ${depthToY(pt.depthMd).toFixed(1)}`)
    .join(' ');

  const depthTicks = [0, 2000, 4000, 6000, 8000];
  const dayTicks = [
    { day: 1, label: 'Nov 21' },
    { day: 7, label: 'Nov 27' },
    { day: 13, label: 'Dec 3' },
    { day: 20, label: 'Dec 10' },
    { day: 27, label: 'Dec 17' },
    { day: 32, label: 'Dec 22' },
  ];

  const handlePointClick = (pt: TimeDepthPoint) => {
    onSelectPhase(pt.phaseId);
    if (pt.markerEventId) {
      const evt = WELLBORE_EVENTS.find((e) => e.id === pt.markerEventId);
      if (evt) onSelectEvent(evt);
    }
  };

  return (
    <section
      id="time-depth"
      className="bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Days vs. Depth Drilling Curve
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Nov 21 – Dec 22 (32 days) · Inverted measured depth scale · Click phase bands or nodes to synchronize
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowPhaseBands((v) => !v)}
          className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            showPhaseBands
              ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
              : 'bg-transparent text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-slate-400'
          }`}
        >
          Phase Bands
        </button>
      </div>

      <div className="p-4 bg-slate-50/40 dark:bg-[#0D111A]">
        {/* Compact Hover Telemetry Readout */}
        <div className="mb-2 min-h-[22px] flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
          {hoveredPoint ? (
            <div className="flex flex-wrap items-center gap-x-2.5 text-slate-900 dark:text-slate-100">
              <span className="font-semibold text-blue-700 dark:text-blue-400">
                Day {hoveredPoint.day} ({hoveredPoint.dateLabel})
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
              <span>{hoveredPoint.depthMd.toLocaleString()}' MD</span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
              <span className="font-sans text-slate-700 dark:text-slate-300">
                {hoveredPoint.activity}
              </span>
            </div>
          ) : (
            <span>Hover any point on the drilling trajectory to inspect daily operational state</span>
          )}
          <span className="shrink-0">TD: 8,412' MD on Day 20 (Dec 10)</span>
        </div>

        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="w-full h-auto select-none"
          role="img"
          aria-label="Days versus Measured Depth drilling progression curve for Well AL-54"
        >
          {/* Phase Background Bands */}
          {showPhaseBands &&
            WELL_PHASES.map((phase) => {
              const x1 = dayToX(phase.dayStart);
              const x2 = dayToX(phase.dayEnd);
              const isSelected = phase.id === selectedPhaseId;
              return (
                <g
                  key={phase.id}
                  className="cursor-pointer"
                  onClick={() => onSelectPhase(phase.id)}
                >
                  <rect
                    x={x1}
                    y={PAD_TOP}
                    width={Math.max(8, x2 - x1)}
                    height={PLOT_H}
                    className={
                      isSelected
                        ? 'fill-blue-600/9 dark:fill-blue-500/14'
                        : phase.index % 2 === 0
                        ? 'fill-slate-200/30 dark:fill-slate-800/30 hover:fill-slate-200/55 dark:hover:fill-slate-800/55'
                        : 'fill-transparent hover:fill-slate-200/35 dark:hover:fill-slate-800/35'
                    }
                  />
                  <text
                    x={(x1 + x2) / 2}
                    y={PAD_TOP - 10}
                    textAnchor="middle"
                    className={`font-mono text-[10px] ${
                      isSelected
                        ? 'fill-blue-700 dark:fill-blue-400 font-semibold'
                        : 'fill-slate-500 dark:fill-slate-400'
                    }`}
                  >
                    P0{phase.index} · {phase.shortTitle}
                  </text>
                </g>
              );
            })}

          {/* Horizontal Depth Gridlines */}
          {depthTicks.map((d) => {
            const y = depthToY(d);
            return (
              <g key={d}>
                <line
                  x1={PAD_LEFT}
                  y1={y}
                  x2={WIDTH - PAD_RIGHT}
                  y2={y}
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeWidth="1"
                  strokeDasharray={d === 0 ? undefined : '2 3'}
                />
                <text
                  x={PAD_LEFT - 10}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-slate-500 dark:fill-slate-400 font-mono text-[10.5px]"
                >
                  {d.toLocaleString()}'
                </text>
              </g>
            );
          })}

          {/* Vertical Date Gridlines */}
          {dayTicks.map((t) => {
            const x = dayToX(t.day);
            return (
              <g key={t.day}>
                <line
                  x1={x}
                  y1={PAD_TOP}
                  x2={x}
                  y2={HEIGHT - PAD_BOTTOM}
                  className="stroke-slate-200/80 dark:stroke-slate-800/80"
                  strokeWidth="1"
                />
                <text
                  x={x}
                  y={HEIGHT - PAD_BOTTOM + 18}
                  textAnchor="middle"
                  className="fill-slate-600 dark:fill-slate-400 font-mono text-[10.5px]"
                >
                  {t.label}
                </text>
                <text
                  x={x}
                  y={HEIGHT - PAD_BOTTOM + 31}
                  textAnchor="middle"
                  className="fill-slate-400 dark:fill-slate-500 font-mono text-[9.5px]"
                >
                  D{t.day}
                </text>
              </g>
            );
          })}

          {/* Reference Lines for Surface Shoe (3,598') and TD (8,412') */}
          <line
            x1={PAD_LEFT}
            y1={depthToY(3598)}
            x2={WIDTH - PAD_RIGHT}
            y2={depthToY(3598)}
            className="stroke-slate-400/60 dark:stroke-slate-600/70"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          <line
            x1={PAD_LEFT}
            y1={depthToY(8412)}
            x2={WIDTH - PAD_RIGHT}
            y2={depthToY(8412)}
            className="stroke-emerald-600/50 dark:stroke-emerald-400/50"
            strokeWidth="1"
            strokeDasharray="4 4"
          />

          {/* Drilling Curve Path */}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              className="stroke-blue-700 dark:stroke-blue-400"
              strokeWidth="2.4"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {/* Hover Crosshair */}
          {hoveredPoint && (
            <line
              x1={dayToX(hoveredPoint.day)}
              y1={PAD_TOP}
              x2={dayToX(hoveredPoint.day)}
              y2={HEIGHT - PAD_BOTTOM}
              className="stroke-blue-600/45 dark:stroke-blue-400/45 pointer-events-none"
              strokeWidth="1"
              strokeDasharray="3 2"
            />
          )}

          {/* Key Operational Nodes */}
          {visiblePoints.map((pt) => {
            const x = dayToX(pt.day);
            const y = depthToY(pt.depthMd);
            const isCritical =
              pt.markerEventId === 'evt-total-losses' || pt.markerEventId === 'evt-stuck-pipe';
            const isCaution =
              pt.markerEventId === 'evt-wiper-trip' || pt.markerEventId === 'evt-csg-holdup';
            const isVerified =
              pt.markerEventId === 'evt-td' ||
              pt.markerEventId === 'evt-csg-set' ||
              pt.markerEventId === 'evt-surf-casing';
            const isHovered = hoveredPoint?.day === pt.day;

            const fillClass = isCritical
              ? 'fill-red-600 dark:fill-red-500'
              : isCaution
              ? 'fill-amber-600 dark:fill-amber-500'
              : isVerified
              ? 'fill-emerald-600 dark:fill-emerald-500'
              : 'fill-blue-700 dark:fill-blue-400';

            return (
              <g
                key={`${pt.day}-${pt.depthMd}`}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredPoint(pt)}
                onMouseLeave={() => setHoveredPoint(null)}
                onClick={() => handlePointClick(pt)}
              >
                {/* Generous invisible hit area */}
                <circle cx={x} cy={y} r={12} fill="transparent" />
                <circle
                  cx={x}
                  cy={y}
                  r={isHovered ? 5.5 : pt.markerEventId ? 4 : 2.8}
                  className={`${fillClass} stroke-white dark:stroke-slate-900`}
                  strokeWidth="1.5"
                />
              </g>
            );
          })}

          {/* Direct Inline Callouts on Key Inflections */}
          <text
            x={dayToX(9) + 6}
            y={depthToY(3753) + 16}
            className="fill-red-700 dark:fill-red-400 font-mono text-[9.5px] font-medium pointer-events-none"
          >
            3,753' Total Losses
          </text>
          <text
            x={dayToX(17) - 8}
            y={depthToY(6610) + 14}
            textAnchor="end"
            className="fill-amber-700 dark:fill-amber-400 font-mono text-[9.5px] font-medium pointer-events-none"
          >
            6,610' Wiper (30 klb)
          </text>
          <text
            x={dayToX(20)}
            y={depthToY(8412) - 10}
            textAnchor="middle"
            className="fill-emerald-700 dark:fill-emerald-400 font-mono text-[9.5px] font-semibold pointer-events-none"
          >
            TD 8,412' (Dolomite)
          </text>
          <text
            x={dayToX(26.5)}
            y={depthToY(8412) - 10}
            textAnchor="middle"
            className="fill-slate-600 dark:fill-slate-400 font-mono text-[9.5px] pointer-events-none"
          >
            Reaming · Logging · 7" Casing (6,750')
          </text>
        </svg>
      </div>
    </section>
  );
};

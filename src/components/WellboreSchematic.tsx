import React, { useMemo, useRef, useState } from 'react';
import {
  WELL_META,
  WELL_PHASES,
  WELLBORE_EVENTS,
  WellboreEvent,
  mdToTvdApprox,
} from '../data/wellData';

interface WellboreSchematicProps {
  selectedPhaseId: string | null;
  selectedEventId: string | null;
  replayDay: number | null;
  onSelectEvent: (event: WellboreEvent) => void;
  onSelectPhase: (phaseId: string) => void;
}

interface CalloutConfig {
  eventId: string;
  depthMd: number;
  labelY: number; // Explicit collision-free Y coordinate in SVG units
  title: string;
  sublabel: string;
  tone: 'nominal' | 'verified' | 'caution' | 'critical';
}

const SVG_WIDTH = 720;
const SVG_HEIGHT = 650;
const TOP_PAD = 56;
const BOTTOM_PAD = 36;
const MAX_DEPTH = 8700;
const PLOT_HEIGHT = SVG_HEIGHT - TOP_PAD - BOTTOM_PAD;
const WELL_CENTER_X = 246;

function depthToY(depthMd: number): number {
  return TOP_PAD + (Math.min(Math.max(depthMd, 0), MAX_DEPTH) / MAX_DEPTH) * PLOT_HEIGHT;
}

function yToDepth(y: number): number {
  const clamped = Math.min(Math.max(y - TOP_PAD, 0), PLOT_HEIGHT);
  return Math.round((clamped / PLOT_HEIGHT) * MAX_DEPTH);
}

// Compute slight directional drift below 3,598' shoe (subtle visual representation of directional section)
function wellOffsetX(depthMd: number): number {
  if (depthMd <= 3598) return 0;
  const frac = Math.min((depthMd - 3598) / (8412 - 3598), 1);
  return frac * frac * 22;
}

export const WellboreSchematic: React.FC<WellboreSchematicProps> = ({
  selectedPhaseId,
  selectedEventId,
  replayDay,
  onSelectEvent,
  onSelectPhase,
}) => {
  const [depthMode, setDepthMode] = useState<'MD' | 'TVD'>('MD');
  const [showLithology, setShowLithology] = useState(true);
  const [showPlug, setShowPlug] = useState(true);
  const [showIncidents, setShowIncidents] = useState(true);
  const [probeDepth, setProbeDepth] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Determine how far the borehole and casing have progressed during campaign replay
  const progressState = useMemo(() => {
    if (replayDay === null) {
      return {
        currentDrilledMd: WELL_META.tdMdFt,
        hasSurfaceCasing: true,
        hasLcPlug: true,
        hasProdCasing: true,
        prodCasingDepth: WELL_META.prodShoeFt,
        activeBitDepth: null as number | null,
      };
    }

    let drilled = 0;
    let activeBit: number | null = 0;
    if (replayDay <= 5) {
      drilled = Math.round(((replayDay - 1) / 4) * 3598);
      activeBit = drilled;
    } else if (replayDay <= 8) {
      drilled = 3598;
      activeBit = 3598;
    } else if (replayDay <= 13) {
      drilled = 3753;
      activeBit = replayDay >= 11 ? 3753 : 3753;
    } else if (replayDay <= 20) {
      const t = (replayDay - 13) / 7;
      drilled = Math.round(3753 + t * (8412 - 3753));
      activeBit = drilled;
    } else {
      drilled = 8412;
      activeBit = replayDay <= 27 ? 6544 : 6750;
    }

    const prodCasingDepth =
      replayDay >= 32
        ? 6750
        : replayDay >= 28 && replayDay < 30
        ? 6351
        : replayDay >= 30
        ? Math.round(6351 + ((replayDay - 30) / 2) * (6750 - 6351))
        : 0;

    return {
      currentDrilledMd: drilled,
      hasSurfaceCasing: replayDay >= 6,
      hasLcPlug: replayDay >= 11,
      hasProdCasing: replayDay >= 28,
      prodCasingDepth,
      activeBitDepth: activeBit,
    };
  }, [replayDay]);

  const callouts: CalloutConfig[] = useMemo(() => {
    // True depth Y values:
    // 3,400-4,000 plug (~292), 3,598 shoe (~287), 3,753 total losses (~297)
    // 6,351 hold-up (~463), 6,544 stuck pipe (~475), 6,610 wiper (~480), 6,750 7" shoe (~489)
    // 8,412 TD (~595)
    // Assign non-overlapping Y slots with clean orthogonal elbow leader lines
    return [
      {
        eventId: 'evt-surf-casing',
        depthMd: 3598,
        labelY: 222,
        title: '9 5/8" Surface Casing Shoe & BOPs',
        sublabel: "3,598' MD · FIT 12.5 ppg EMW",
        tone: 'verified',
      },
      {
        eventId: 'evt-lc-plug',
        depthMd: 3680,
        labelY: 274,
        title: 'L.C. Cement Plug & LCM Pills',
        sublabel: "4,000' – 3,400' · Slick BHA · Cured",
        tone: 'verified',
      },
      {
        eventId: 'evt-total-losses',
        depthMd: 3753,
        labelY: 326,
        title: 'Total Mud Losses · MWD Plugged',
        sublabel: "3,753' MD · 8 1/2\" Directional Hole",
        tone: 'critical',
      },
      {
        eventId: 'evt-csg-holdup',
        depthMd: 6351,
        labelY: 392,
        title: '1st 7" Casing Run Hold-Up',
        sublabel: "6,351' MD · POOH for Conditioning",
        tone: 'caution',
      },
      {
        eventId: 'evt-stuck-pipe',
        depthMd: 6544,
        labelY: 444,
        title: 'Stuck Pipe POOH · Caved Shale',
        sublabel: "6,544' MD · 2.0 hrs NPT · 400 bbl Losses",
        tone: 'critical',
      },
      {
        eventId: 'evt-wiper-trip',
        depthMd: 6610,
        labelY: 496,
        title: 'Wiper Trip — 30 klb Overpull',
        sublabel: "6,610' MD · MW Raised to 10.1 ppg",
        tone: 'caution',
      },
      {
        eventId: 'evt-csg-set',
        depthMd: 6750,
        labelY: 548,
        title: '7" Prod. Casing Shoe (Reamer + RCT)',
        sublabel: "6,750' MD · 290 bbl RIH · Cemented",
        tone: 'verified',
      },
      {
        eventId: 'evt-td',
        depthMd: 8412,
        labelY: 604,
        title: 'Total Depth — Dolomite Formation',
        sublabel: "8,412' MD (8,256' TVD) · MWD/LWD Logged",
        tone: 'verified',
      },
    ];
  }, []);

  const selectedPhase = useMemo(
    () => WELL_PHASES.find((p) => p.id === selectedPhaseId) ?? null,
    [selectedPhaseId]
  );

  // Build SVG polygon paths for the 8 1/2" directional hole and 7" production casing
  const hole85Path = useMemo(() => {
    const startMd = 3598;
    const endMd = Math.max(startMd, progressState.currentDrilledMd);
    if (endMd <= startMd) return '';
    const steps = 16;
    const halfW = 16;
    const leftPts: string[] = [];
    const rightPts: string[] = [];
    for (let i = 0; i <= steps; i++) {
      const md = startMd + (i / steps) * (endMd - startMd);
      const y = depthToY(md);
      const cx = WELL_CENTER_X + wellOffsetX(md);
      leftPts.push(`${(cx - halfW).toFixed(1)},${y.toFixed(1)}`);
      rightPts.unshift(`${(cx + halfW).toFixed(1)},${y.toFixed(1)}`);
    }
    return `M ${leftPts.join(' L ')} L ${rightPts.join(' L ')} Z`;
  }, [progressState.currentDrilledMd]);

  const prodCasingLines = useMemo(() => {
    if (!progressState.hasProdCasing || progressState.prodCasingDepth <= 0) {
      return null;
    }
    const endMd = progressState.prodCasingDepth;
    const steps = 20;
    const halfW = 11.5;
    const leftWall: string[] = [];
    const rightWall: string[] = [];
    const cementLeft: string[] = [];
    const cementRight: string[] = [];

    for (let i = 0; i <= steps; i++) {
      const md = (i / steps) * endMd;
      const y = depthToY(md);
      const cx = WELL_CENTER_X + wellOffsetX(md);
      leftWall.push(`${(cx - halfW).toFixed(1)},${y.toFixed(1)}`);
      rightWall.push(`${(cx + halfW).toFixed(1)},${y.toFixed(1)}`);
      if (md >= 3598) {
        cementLeft.push(`${(cx - 16).toFixed(1)},${y.toFixed(1)}`);
        cementRight.unshift(`${(cx - halfW).toFixed(1)},${y.toFixed(1)}`);
      }
    }
    const shoeY = depthToY(endMd);
    const shoeCx = WELL_CENTER_X + wellOffsetX(endMd);

    // Right annulus cement below 3598'
    const rightAnnOuter: string[] = [];
    const rightAnnInner: string[] = [];
    for (let i = 0; i <= 12; i++) {
      const md = 3598 + (i / 12) * Math.max(0, endMd - 3598);
      const y = depthToY(md);
      const cx = WELL_CENTER_X + wellOffsetX(md);
      rightAnnOuter.push(`${(cx + 16).toFixed(1)},${y.toFixed(1)}`);
      rightAnnInner.unshift(`${(cx + halfW).toFixed(1)},${y.toFixed(1)}`);
    }

    return {
      leftD: `M ${leftWall.join(' L ')}`,
      rightD: `M ${rightWall.join(' L ')}`,
      leftCementD:
        cementLeft.length > 1
          ? `M ${cementLeft.join(' L ')} L ${cementRight.join(' L ')} Z`
          : '',
      rightCementD:
        endMd > 3598
          ? `M ${rightAnnOuter.join(' L ')} L ${rightAnnInner.join(' L ')} Z`
          : '',
      shoeY,
      shoeCx,
      halfW,
    };
  }, [progressState.hasProdCasing, progressState.prodCasingDepth]);

  const handlePointerMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const scaleY = SVG_HEIGHT / rect.height;
    const y = (e.clientY - rect.top) * scaleY;
    if (y >= TOP_PAD && y <= depthToY(WELL_META.tdMdFt)) {
      setProbeDepth(yToDepth(y));
    } else {
      setProbeDepth(null);
    }
  };

  const probeContext = useMemo(() => {
    if (probeDepth === null) return null;
    const hole = probeDepth <= 3598 ? '12 1/4" Hole' : '8 1/2" Hole';
    const casing =
      probeDepth <= 3598
        ? '9 5/8" & 7" Cased'
        : probeDepth <= 6750
        ? '7" Production Casing'
        : '8 1/2" Open Hole (Logged)';
    return {
      md: probeDepth,
      tvd: mdToTvdApprox(probeDepth),
      hole,
      casing,
    };
  }, [probeDepth]);

  const depthTicks = [0, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000];

  const toneColors = {
    nominal: {
      stroke: '#334155',
      text: 'fill-slate-800 dark:fill-slate-200',
      dot: '#475569',
    },
    verified: {
      stroke: '#059669',
      text: 'fill-emerald-700 dark:fill-emerald-400',
      dot: '#059669',
    },
    caution: {
      stroke: '#D97706',
      text: 'fill-amber-700 dark:fill-amber-400',
      dot: '#D97706',
    },
    critical: {
      stroke: '#DC2626',
      text: 'fill-red-700 dark:fill-red-400',
      dot: '#DC2626',
    },
  };

  return (
    <div className="bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden flex flex-col">
      {/* Toolbar header */}
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Wellbore Architecture &amp; Depth Profile
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            True vertical scale · Click any depth callout to inspect operational details
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* MD / TVD toggle */}
          <div
            className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800/80 rounded-md border border-slate-200 dark:border-slate-700"
            role="group"
            aria-label="Depth Scale Reference"
          >
            {(['MD', 'TVD'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setDepthMode(mode)}
                className={`px-2.5 py-1 text-xs font-mono font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  depthMode === mode
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          {/* Layer toggles */}
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowLithology((v) => !v)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showLithology
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                  : 'bg-transparent text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-slate-400'
              }`}
            >
              Strata
            </button>
            <button
              type="button"
              onClick={() => setShowPlug((v) => !v)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showPlug
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                  : 'bg-transparent text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-slate-400'
              }`}
            >
              L.C. Plug
            </button>
            <button
              type="button"
              onClick={() => setShowIncidents((v) => !v)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showIncidents
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                  : 'bg-transparent text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-slate-400'
              }`}
            >
              Callouts
            </button>
          </div>
        </div>
      </div>

      {/* Interactive SVG Viewport */}
      <div className="relative flex-1 bg-slate-50/40 dark:bg-[#0D111A] p-3 sm:p-4">
        {/* Live Crosshair Telemetry HUD */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-1 border-b border-slate-200/70 dark:border-slate-800/70 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
          {probeContext ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-800 dark:text-slate-200">
              <span>
                Probe: <strong className="font-semibold">{probeContext.md.toLocaleString()}' MD</strong>
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">/</span>
              <span>~{probeContext.tvd.toLocaleString()}' TVD</span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
              <span>{probeContext.hole}</span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
              <span className="text-blue-700 dark:text-blue-400">{probeContext.casing}</span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span>Hover borehole to probe depth</span>
              <span aria-hidden="true">·</span>
              <span>Datum: Rig NDC-8 Surface</span>
            </div>
          )}
          <div className="text-slate-500 dark:text-slate-400">
            TD: {WELL_META.tdMdFt.toLocaleString()}' MD / {WELL_META.tdTvdFt.toLocaleString()}' TVD
          </div>
        </div>

        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          className="w-full h-auto max-h-[650px] select-none cursor-crosshair"
          onMouseMove={handlePointerMove}
          onMouseLeave={() => setProbeDepth(null)}
          role="img"
          aria-label="Interactive Well AL-54 Wellbore Schematic from surface to 8,412 feet MD"
        >
          <defs>
            {/* Cement diagonal hatch */}
            <pattern
              id="cement-hatch"
              width="6"
              height="6"
              patternTransform="rotate(45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <line x1="0" y1="0" x2="0" y2="6" stroke="#64748B" strokeWidth="1.5" strokeOpacity="0.65" />
            </pattern>

            {/* Lost circulation cement plug cross-hatch */}
            <pattern
              id="lc-plug-hatch"
              width="8"
              height="8"
              patternTransform="rotate(-45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <line x1="0" y1="0" x2="0" y2="8" stroke="#D97706" strokeWidth="1.5" strokeOpacity="0.65" />
            </pattern>

            {/* Shale horizontal dashed pattern */}
            <pattern id="shale-pattern" width="24" height="10" patternUnits="userSpaceOnUse">
              <line x1="2" y1="4" x2="10" y2="4" stroke="#94A3B8" strokeWidth="1" strokeOpacity="0.32" />
              <line x1="14" y1="9" x2="22" y2="9" stroke="#94A3B8" strokeWidth="1" strokeOpacity="0.32" />
            </pattern>

            {/* Dolomite diagonal brick pattern */}
            <pattern id="dolomite-pattern" width="20" height="12" patternUnits="userSpaceOnUse">
              <path
                d="M 0 6 L 20 6 M 6 0 L 3 6 M 16 6 L 13 12"
                stroke="#2563EB"
                strokeWidth="0.9"
                strokeOpacity="0.28"
                fill="none"
              />
            </pattern>
          </defs>

          {/* Depth ruler axis & subtle horizontal gridlines */}
          <line
            x1={76}
            y1={TOP_PAD}
            x2={76}
            y2={depthToY(WELL_META.tdMdFt)}
            className="stroke-slate-300 dark:stroke-slate-700"
            strokeWidth="1"
          />

          <text
            x={72}
            y={TOP_PAD - 16}
            textAnchor="end"
            className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px] font-medium"
          >
            {depthMode} (ft)
          </text>

          {depthTicks.map((md) => {
            const y = depthToY(md);
            const displayVal = depthMode === 'MD' ? md : mdToTvdApprox(md);
            return (
              <g key={md}>
                <line
                  x1={71}
                  y1={y}
                  x2={76}
                  y2={y}
                  className="stroke-slate-400 dark:stroke-slate-600"
                  strokeWidth="1"
                />
                <line
                  x1={76}
                  y1={y}
                  x2={360}
                  y2={y}
                  className="stroke-slate-200/80 dark:stroke-slate-800/80"
                  strokeWidth="1"
                  strokeDasharray="2 3"
                />
                <text
                  x={66}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px]"
                >
                  {displayVal.toLocaleString()}'
                </text>
              </g>
            );
          })}

          {/* Lithology / Subsurface Strata Zones */}
          {showLithology && (
            <g>
              {/* Fractured loss zone near 3,753' */}
              <rect
                x={82}
                y={depthToY(3620)}
                width={266}
                height={depthToY(3950) - depthToY(3620)}
                className="fill-red-500/7 dark:fill-red-500/12"
              />
              <text
                x={88}
                y={depthToY(3800)}
                className="fill-red-700/80 dark:fill-red-400/80 font-mono text-[9.5px]"
              >
                Loss Zone (~3,753')
              </text>

              {/* Caved Shale / Instability interval around 6,351'–6,650' */}
              <rect
                x={82}
                y={depthToY(6250)}
                width={266}
                height={depthToY(6720) - depthToY(6250)}
                fill="url(#shale-pattern)"
              />
              <rect
                x={82}
                y={depthToY(6250)}
                width={266}
                height={depthToY(6720) - depthToY(6250)}
                className="fill-amber-500/7 dark:fill-amber-500/10"
              />
              <text
                x={88}
                y={depthToY(6470)}
                className="fill-amber-800/80 dark:fill-amber-400/85 font-mono text-[9.5px]"
              >
                Caved Shale &amp; Tight Spots
              </text>

              {/* Dolomite Target Formation at TD */}
              <rect
                x={82}
                y={depthToY(7950)}
                width={266}
                height={depthToY(8550) - depthToY(7950)}
                fill="url(#dolomite-pattern)"
              />
              <rect
                x={82}
                y={depthToY(7950)}
                width={266}
                height={depthToY(8550) - depthToY(7950)}
                className="fill-blue-600/6 dark:fill-blue-500/10"
              />
              <text
                x={88}
                y={depthToY(8340)}
                className="fill-blue-800/85 dark:fill-blue-400 font-mono text-[9.5px] font-medium"
              >
                Dolomite Formation
              </text>
            </g>
          )}

          {/* Active Phase Depth Highlight Band */}
          {selectedPhase && (
            <rect
              x={82}
              y={depthToY(selectedPhase.depthStartFt)}
              width={266}
              height={Math.max(
                10,
                depthToY(selectedPhase.depthEndFt) - depthToY(selectedPhase.depthStartFt)
              )}
              className="fill-blue-600/8 dark:fill-blue-400/10 stroke-blue-500/35"
              strokeWidth="1"
              strokeDasharray="4 3"
            />
          )}

          {/* Surface Rig & BOP Stack Iconography at Datum (0') */}
          <g transform={`translate(${WELL_CENTER_X}, ${TOP_PAD})`}>
            {/* Ground line */}
            <line
              x1={-160}
              y1={0}
              x2={108}
              y2={0}
              className="stroke-slate-400 dark:stroke-slate-600"
              strokeWidth="1.5"
            />
            {/* Minimalist Rig NDC-8 Derrick */}
            <path
              d="M -16 0 L -5 -34 L 5 -34 L 16 0 M -12 -11 L 12 -11 M -8 -23 L 8 -23"
              fill="none"
              className="stroke-slate-700 dark:stroke-slate-300"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            {/* Tested BOP Stack box */}
            <rect
              x={-8}
              y={-9}
              width={16}
              height={9}
              className="fill-emerald-600/15 stroke-emerald-700 dark:stroke-emerald-400"
              strokeWidth="1.2"
            />
            <text
              x={24}
              y={-18}
              className="fill-slate-900 dark:fill-slate-100 text-[11px] font-semibold"
            >
              Rig NDC-8 · Well AL-54
            </text>
            <text
              x={24}
              y={-5}
              className="fill-emerald-700 dark:fill-emerald-400 font-mono text-[9.5px]"
            >
              BOP Stack Tested
            </text>
          </g>

          {/* 12 1/4" Surface Borehole (0' to 3,598') */}
          <rect
            x={WELL_CENTER_X - 28}
            y={TOP_PAD}
            width={56}
            height={Math.max(
              0,
              depthToY(Math.min(progressState.currentDrilledMd, 3598)) - TOP_PAD
            )}
            className="fill-slate-200/75 dark:fill-slate-800/70 stroke-slate-400 dark:stroke-slate-600"
            strokeWidth="1"
          />

          {/* 9 5/8" Surface Casing & Cement Sheath (0' to 3,598') */}
          {progressState.hasSurfaceCasing && (
            <g>
              {/* Left & Right Cement Sheath */}
              <rect
                x={WELL_CENTER_X - 28}
                y={TOP_PAD}
                width={7}
                height={depthToY(3598) - TOP_PAD}
                fill="url(#cement-hatch)"
              />
              <rect
                x={WELL_CENTER_X + 21}
                y={TOP_PAD}
                width={7}
                height={depthToY(3598) - TOP_PAD}
                fill="url(#cement-hatch)"
              />
              {/* 9 5/8" Casing Walls */}
              <line
                x1={WELL_CENTER_X - 21}
                y1={TOP_PAD}
                x2={WELL_CENTER_X - 21}
                y2={depthToY(3598)}
                className="stroke-slate-800 dark:stroke-slate-200"
                strokeWidth="2.5"
              />
              <line
                x1={WELL_CENTER_X + 21}
                y1={TOP_PAD}
                x2={WELL_CENTER_X + 21}
                y2={depthToY(3598)}
                className="stroke-slate-800 dark:stroke-slate-200"
                strokeWidth="2.5"
              />
              {/* Inner wellbore background */}
              <rect
                x={WELL_CENTER_X - 19.7}
                y={TOP_PAD}
                width={39.4}
                height={depthToY(3598) - TOP_PAD}
                className="fill-white dark:fill-[#111622]"
              />
              {/* 9 5/8" Casing Shoe Triangles */}
              <polygon
                points={`${WELL_CENTER_X - 21},${depthToY(3598) - 8} ${WELL_CENTER_X - 21},${depthToY(3598)} ${WELL_CENTER_X - 28},${depthToY(3598)}`}
                className="fill-slate-800 dark:fill-slate-200"
              />
              <polygon
                points={`${WELL_CENTER_X + 21},${depthToY(3598) - 8} ${WELL_CENTER_X + 21},${depthToY(3598)} ${WELL_CENTER_X + 28},${depthToY(3598)}`}
                className="fill-slate-800 dark:fill-slate-200"
              />
              {/* Surface section label on left */}
              <text
                x={WELL_CENTER_X - 36}
                y={depthToY(1750)}
                textAnchor="end"
                className="fill-slate-700 dark:fill-slate-300 font-mono text-[10px] font-medium"
              >
                12 1/4" Hole
              </text>
              <text
                x={WELL_CENTER_X - 36}
                y={depthToY(1750) + 13}
                textAnchor="end"
                className="fill-slate-500 dark:fill-slate-400 font-mono text-[9.5px]"
              >
                9 5/8" Casing
              </text>
            </g>
          )}

          {/* 8 1/2" Directional Borehole (3,598' to TD 8,412') */}
          {hole85Path && (
            <g>
              <path
                d={hole85Path}
                className="fill-white dark:fill-[#111622] stroke-slate-500 dark:stroke-slate-500"
                strokeWidth="1.2"
              />
              <text
                x={WELL_CENTER_X - 26}
                y={depthToY(5200)}
                textAnchor="end"
                className="fill-slate-700 dark:fill-slate-300 font-mono text-[10px] font-medium"
              >
                8 1/2" Hole
              </text>
              <text
                x={WELL_CENTER_X - 26}
                y={depthToY(5200) + 13}
                textAnchor="end"
                className="fill-slate-500 dark:fill-slate-400 font-mono text-[9.5px]"
              >
                Directional
              </text>
            </g>
          )}

          {/* L.C. Cement Plug Interval (4,000' – 3,400') */}
          {showPlug && progressState.hasLcPlug && (
            <g
              className="cursor-pointer"
              onClick={() => {
                const evt = WELLBORE_EVENTS.find((e) => e.id === 'evt-lc-plug');
                if (evt) onSelectEvent(evt);
              }}
            >
              <rect
                x={WELL_CENTER_X - 18}
                y={depthToY(3400)}
                width={36}
                height={depthToY(4000) - depthToY(3400)}
                fill="url(#lc-plug-hatch)"
                className="stroke-amber-600/80 dark:stroke-amber-400/80"
                strokeWidth="1"
                strokeDasharray="3 2"
              />
            </g>
          )}

          {/* 7" Production Casing String (0' to 6,750' MD, 2nd run w/ Reamer Shoe & RCT) */}
          {prodCasingLines && (
            <g>
              {/* Annular Cement for 7" Casing */}
              {prodCasingLines.leftCementD && (
                <path d={prodCasingLines.leftCementD} fill="url(#cement-hatch)" />
              )}
              {prodCasingLines.rightCementD && (
                <path d={prodCasingLines.rightCementD} fill="url(#cement-hatch)" />
              )}
              {/* 7" Casing Walls */}
              <path
                d={prodCasingLines.leftD}
                fill="none"
                className="stroke-blue-700 dark:stroke-blue-400"
                strokeWidth="2.2"
              />
              <path
                d={prodCasingLines.rightD}
                fill="none"
                className="stroke-blue-700 dark:stroke-blue-400"
                strokeWidth="2.2"
              />
              {/* Reamer Shoe & RCT Shoe Triangles at 6,750' */}
              <polygon
                points={`${prodCasingLines.shoeCx - prodCasingLines.halfW},${prodCasingLines.shoeY - 7} ${prodCasingLines.shoeCx - prodCasingLines.halfW},${prodCasingLines.shoeY} ${prodCasingLines.shoeCx - prodCasingLines.halfW - 6},${prodCasingLines.shoeY}`}
                className="fill-blue-700 dark:fill-blue-400"
              />
              <polygon
                points={`${prodCasingLines.shoeCx + prodCasingLines.halfW},${prodCasingLines.shoeY - 7} ${prodCasingLines.shoeCx + prodCasingLines.halfW},${prodCasingLines.shoeY} ${prodCasingLines.shoeCx + prodCasingLines.halfW + 6},${prodCasingLines.shoeY}`}
                className="fill-blue-700 dark:fill-blue-400"
              />
              <text
                x={WELL_CENTER_X - 24}
                y={depthToY(7520)}
                textAnchor="end"
                className="fill-slate-500 dark:fill-slate-400 font-mono text-[9.5px]"
              >
                Open Hole
              </text>
              <text
                x={WELL_CENTER_X - 24}
                y={depthToY(7520) + 12}
                textAnchor="end"
                className="fill-slate-500 dark:fill-slate-400 font-mono text-[9px]"
              >
                MWD/LWD Logged
              </text>
            </g>
          )}

          {/* Active Replay Bit / Shoe Indicator */}
          {replayDay !== null && progressState.activeBitDepth !== null && (
            <g>
              <line
                x1={82}
                y1={depthToY(progressState.activeBitDepth)}
                x2={346}
                y2={depthToY(progressState.activeBitDepth)}
                className="stroke-blue-600 dark:stroke-blue-400"
                strokeWidth="1.5"
                strokeDasharray="4 2"
              />
              <circle
                cx={WELL_CENTER_X + wellOffsetX(progressState.activeBitDepth)}
                cy={depthToY(progressState.activeBitDepth)}
                r={5}
                className="fill-blue-600 dark:fill-blue-400 stroke-white dark:stroke-slate-900"
                strokeWidth="1.5"
              />
            </g>
          )}

          {/* Depth Callout Markers & Orthogonal Leader Lines */}
          {showIncidents &&
            callouts.map((c) => {
              const event = WELLBORE_EVENTS.find((e) => e.id === c.eventId);
              if (!event) return null;
              const trueY = depthToY(c.depthMd);
              const wellX = WELL_CENTER_X + wellOffsetX(c.depthMd) + (c.depthMd <= 3598 ? 28 : 18);
              const elbowX = 342;
              const labelX = 382;
              const isSelected =
                selectedEventId === c.eventId ||
                (selectedPhaseId !== null && event.phaseId === selectedPhaseId && selectedEventId === null);
              const isExactSelected = selectedEventId === c.eventId;
              const colors = toneColors[c.tone];

              return (
                <g
                  key={c.eventId}
                  className="cursor-pointer group"
                  onClick={() => {
                    onSelectEvent(event);
                    onSelectPhase(event.phaseId);
                  }}
                >
                  {/* Elbow leader line */}
                  <polyline
                    points={`${wellX},${trueY} ${elbowX},${trueY} ${labelX - 10},${c.labelY} ${labelX - 2},${c.labelY}`}
                    fill="none"
                    stroke={isExactSelected ? '#1D4ED8' : colors.stroke}
                    strokeWidth={isExactSelected ? 1.8 : isSelected ? 1.3 : 1}
                    strokeOpacity={isSelected ? 0.95 : 0.45}
                  />

                  {/* Depth Anchor Node on Borehole */}
                  <circle
                    cx={wellX}
                    cy={trueY}
                    r={isExactSelected ? 4.5 : 3.2}
                    fill={isExactSelected ? '#1D4ED8' : colors.dot}
                    className="stroke-white dark:stroke-slate-900"
                    strokeWidth="1.2"
                  />

                  {/* Interactive Callout Hitbox & Text */}
                  <rect
                    x={labelX - 4}
                    y={c.labelY - 16}
                    width={334}
                    height={34}
                    rx={4}
                    className={
                      isExactSelected
                        ? 'fill-blue-50/90 dark:fill-blue-950/50 stroke-blue-600/60 dark:stroke-blue-400/60'
                        : 'fill-transparent group-hover:fill-slate-100/80 dark:group-hover:fill-slate-800/60 stroke-transparent'
                    }
                    strokeWidth="1"
                  />
                  <text
                    x={labelX + 4}
                    y={c.labelY - 2}
                    className={`text-[11.5px] font-medium ${
                      isExactSelected
                        ? 'fill-blue-800 dark:fill-blue-300 font-semibold'
                        : 'fill-slate-900 dark:fill-slate-100'
                    }`}
                  >
                    {c.title}
                  </text>
                  <text
                    x={labelX + 4}
                    y={c.labelY + 11.5}
                    className={`font-mono text-[10px] ${colors.text}`}
                  >
                    {c.sublabel}
                  </text>
                </g>
              );
            })}

          {/* Interactive Crosshair Probe Line */}
          {probeDepth !== null && (
            <g className="pointer-events-none">
              <line
                x1={76}
                y1={depthToY(probeDepth)}
                x2={360}
                y2={depthToY(probeDepth)}
                className="stroke-blue-600/75 dark:stroke-blue-400/75"
                strokeWidth="1"
                strokeDasharray="3 2"
              />
              <rect
                x={8}
                y={depthToY(probeDepth) - 9}
                width={64}
                height={18}
                rx={3}
                className="fill-blue-700 dark:fill-blue-500"
              />
              <text
                x={40}
                y={depthToY(probeDepth) + 3.5}
                textAnchor="middle"
                className="fill-white font-mono text-[9.5px] font-medium"
              >
                {(depthMode === 'MD' ? probeDepth : mdToTvdApprox(probeDepth)).toLocaleString()}'
              </text>
            </g>
          )}
        </svg>

        {/* Compact Technical Legend */}
        <div className="mt-2 pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <span className="inline-block w-4 h-0.5 bg-slate-800 dark:bg-slate-200" />
            <span>9 5/8" Surface Casing (3,598')</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-block w-4 h-0.5 bg-blue-700 dark:bg-blue-400" />
            <span>7" Prod. Casing (6,750')</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-block w-3.5 h-2.5 border border-amber-600/80 bg-amber-500/15" />
            <span>L.C. Plug (4,000'–3,400')</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-block w-3.5 h-2.5 border border-slate-400/80 bg-slate-200/80 dark:bg-slate-700/60" />
            <span>Cement Sheath</span>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useMemo, useRef, useState } from 'react';
import { Compass, Download, Maximize2, Ruler } from 'lucide-react';
import {
  ComputedCompletionModel,
  getPerfStatusPalette,
  isCompletionOnSidetrack,
  isItemOnSidetrack,
} from '../types/completionState';
import {
  ComputedTrajectory,
  TrajectorySample,
  classifyWellProfile,
  sampleTrajectoryAtMd,
  sampleTrajectoryRange,
} from '../utils/directionalSurvey';
import {
  computeOpenHoleHalfWidth,
  computeStandaloneBoreHalfWidthSvg,
  getCasingRunInfo,
  getComponentOdInches,
  getWellboreHalfWidthAtDepth,
  parseFractionInches,
  pipeHalfWidthSvg,
  toolHalfWidthSvg,
} from '../utils/wellboreGeometry';

interface DeviatedWellboreCanvasProps {
  computed: ComputedCompletionModel;
  trajectory: ComputedTrajectory;
  sidetrackTrajectory?: ComputedTrajectory | null;
  externalSvgRef?: React.RefObject<SVGSVGElement | null>;
}

interface ScreenPt {
  mdFt: number;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  nx: number;
  ny: number;
  angleDeg: number; // Rotation angle where local +Y points downhole along borehole
  sample: TrajectorySample;
}

function niceStep(span: number, targetTicks = 6): number {
  if (span <= 0) return 500;
  const raw = span / targetTicks;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / pow;
  if (norm <= 1) return pow;
  if (norm <= 2) return 2 * pow;
  if (norm <= 2.5) return 2.5 * pow;
  if (norm <= 5) return 5 * pow;
  return 10 * pow;
}

function buildOffsetPath(pts: ScreenPt[], offsetPx: number): string {
  if (pts.length === 0) return '';
  return pts
    .map((p, idx) => {
      const x = p.sx + p.nx * offsetPx;
      const y = p.sy + p.ny * offsetPx;
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join(' ');
}

function buildRibbonPolygon(pts: ScreenPt[], offA: number, offB: number): string {
  if (pts.length < 2) return '';
  const sideA = pts.map((p) => `${(p.sx + p.nx * offA).toFixed(2)},${(p.sy + p.ny * offA).toFixed(2)}`);
  const sideB = [...pts]
    .reverse()
    .map((p) => `${(p.sx + p.nx * offB).toFixed(2)},${(p.sy + p.ny * offB).toFixed(2)}`);
  return [...sideA, ...sideB].join(' ');
}

function buildVariableRibbonPolygon(
  pts: ScreenPt[],
  offAFn: (p: ScreenPt) => number,
  offBFn: (p: ScreenPt) => number
): string {
  if (pts.length < 2) return '';
  const sideA = pts.map((p) => {
    const o = offAFn(p);
    return `${(p.sx + p.nx * o).toFixed(2)},${(p.sy + p.ny * o).toFixed(2)}`;
  });
  const sideB = [...pts].reverse().map((p) => {
    const o = offBFn(p);
    return `${(p.sx + p.nx * o).toFixed(2)},${(p.sy + p.ny * o).toFixed(2)}`;
  });
  return [...sideA, ...sideB].join(' ');
}

function dlsColor(dls: number): string {
  if (dls >= 5) return '#DC2626';
  if (dls >= 2.5) return '#D97706';
  return '#0284C7';
}

export const DeviatedWellboreCanvas: React.FC<DeviatedWellboreCanvasProps> = React.memo(({
  computed,
  trajectory,
  sidetrackTrajectory,
  externalSvgRef,
}) => {
  const [scaleMode, setScaleMode] = useState<'fit' | 'equal'>('fit');
  const [showDlsHeat, setShowDlsHeat] = useState(false);
  const [stationTableTab, setStationTableTab] = useState<'parent' | 'sidetrack'>('parent');
  const internalSvgRef = useRef<SVGSVGElement | null>(null);
  const svgRef = externalSvgRef ?? internalSvgRef;
  const hoverGroupRef = useRef<SVGGElement | null>(null);
  const hoverHLineRef = useRef<SVGLineElement | null>(null);
  const hoverVLineRef = useRef<SVGLineElement | null>(null);
  const hoverDotRef = useRef<SVGCircleElement | null>(null);
  const hoverHudRef = useRef<HTMLDivElement | null>(null);
  const hoverMdRef = useRef<HTMLSpanElement | null>(null);
  const hoverTvdRef = useRef<HTMLSpanElement | null>(null);
  const hoverIncRef = useRef<HTMLSpanElement | null>(null);
  const hoverAziRef = useRef<HTMLSpanElement | null>(null);
  const hoverVsRef = useRef<HTMLSpanElement | null>(null);
  const hoverDlsRef = useRef<HTMLSpanElement | null>(null);

  const detectedProfile = useMemo(() => classifyWellProfile(trajectory), [trajectory]);
  const sidetrack = computed.sidetrack?.enabled ? computed.sidetrack : null;
  const activeStTraj = sidetrack && sidetrackTrajectory ? sidetrackTrajectory : null;

  // Vertical Section SVG geometry
  const W = 860;
  const H = 788;
  const PAD_L = 78;
  const PAD_R = 232;
  const PAD_T = 96;
  const PAD_B = 56;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const maxMd = Math.max(computed.header.tdMdFt, trajectory.tdMdFt, 500);
  const stMaxMd = activeStTraj
    ? Math.max(
        sidetrack?.tdMdFt ?? 0,
        activeStTraj.tdMdFt,
        ...(sidetrack?.casings ?? []).map((c) => c.shoeDepthFt)
      )
    : 0;
  const maxTvd = Math.max(
    trajectory.tdTvdFt,
    trajectory.maxTvdFt,
    sampleTrajectoryAtMd(trajectory, maxMd).tvdFt,
    activeStTraj ? activeStTraj.tdTvdFt : 0,
    activeStTraj ? activeStTraj.maxTvdFt : 0,
    activeStTraj ? sampleTrajectoryAtMd(activeStTraj, stMaxMd).tvdFt : 0,
    500
  );

  // Determine plotting bounds for VS (X) and TVD (Y)
  const { vsMin, vsMax, tvdMax, toSx, toSy } = useMemo(() => {
    const rawMinVs = Math.min(
      0,
      trajectory.minVsFt,
      sampleTrajectoryAtMd(trajectory, maxMd).vsFt,
      activeStTraj ? activeStTraj.minVsFt : 0,
      activeStTraj ? sampleTrajectoryAtMd(activeStTraj, stMaxMd).vsFt : 0
    );
    const rawMaxVs = Math.max(
      0,
      trajectory.maxVsFt,
      sampleTrajectoryAtMd(trajectory, maxMd).vsFt,
      activeStTraj ? activeStTraj.maxVsFt : 0,
      activeStTraj ? sampleTrajectoryAtMd(activeStTraj, stMaxMd).vsFt : 0
    );
    const vsSpanRaw = Math.max(rawMaxVs - rawMinVs, 400);

    const tvdPadMax = Math.ceil((maxTvd * 1.06) / 500) * 500;

    if (scaleMode === 'equal') {
      // Exact 1:1 physical aspect ratio: 1 ft TVD === 1 ft VS
      const pxPerFt = Math.min(plotH / tvdPadMax, plotW / Math.max(vsSpanRaw * 1.25, 1000));
      const usedW = plotW / pxPerFt;
      const centerVs = (rawMinVs + rawMaxVs) / 2;
      const vMin = Math.min(rawMinVs - usedW * 0.14, centerVs - usedW / 2);
      const vMax = vMin + usedW;
      return {
        vsMin: vMin,
        vsMax: vMax,
        tvdMax: plotH / pxPerFt,
        toSx: (vs: number) => PAD_L + (vs - vMin) * pxPerFt,
        toSy: (tvd: number) => PAD_T + tvd * pxPerFt,
      };
    }

    // Fit Viewport: crisp readability even for slightly deviated wells
    const marginLeft = Math.max(vsSpanRaw * 0.18, 220);
    const marginRight = Math.max(vsSpanRaw * 0.22, 260);
    const vMin = rawMinVs - marginLeft;
    const vMax = rawMaxVs + marginRight;
    return {
      vsMin: vMin,
      vsMax: vMax,
      tvdMax: tvdPadMax,
      toSx: (vs: number) => PAD_L + ((vs - vMin) / (vMax - vMin)) * plotW,
      toSy: (tvd: number) => PAD_T + (tvd / tvdPadMax) * plotH,
    };
  }, [trajectory, activeStTraj, maxMd, stMaxMd, maxTvd, scaleMode, plotW, plotH]);

  // Helper: map a list of TrajectorySamples into ScreenPts with true screen-space normals!
  const toScreenPts = useMemo(() => {
    return (samples: TrajectorySample[]): ScreenPt[] => {
      const coords = samples.map((s) => ({
        sample: s,
        sx: toSx(s.vsFt),
        sy: toSy(s.tvdFt),
      }));

      return coords.map((c, idx) => {
        const prev = coords[Math.max(0, idx - 1)];
        const next = coords[Math.min(coords.length - 1, idx + 1)];
        let dx = next.sx - prev.sx;
        let dy = next.sy - prev.sy;
        const mag = Math.hypot(dx, dy);
        if (mag < 1e-4) {
          dx = 0;
          dy = 1;
        } else {
          dx /= mag;
          dy /= mag;
        }
        // Right-hand normal in screen coordinates (Y down): (dy, -dx)
        const nx = dy;
        const ny = -dx;
        // Rotation angle so local +Y (down) aligns with (dx, dy)
        const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI - 90;
        return {
          mdFt: c.sample.mdFt,
          sx: c.sx,
          sy: c.sy,
          tx: dx,
          ty: dy,
          nx,
          ny,
          angleDeg,
          sample: c.sample,
        };
      });
    };
  }, [toSx, toSy]);

  // Dense full wellbore path for probe & centerline
  const fullPathPts = useMemo(() => {
    const samples = sampleTrajectoryRange(trajectory, 0, maxMd, 80);
    return toScreenPts(samples);
  }, [trajectory, maxMd, toScreenPts]);

  const sampleScreenOnTraj = (traj: ComputedTrajectory, md: number, ceilingMd: number): ScreenPt => {
    const d = 15;
    const s0 = sampleTrajectoryAtMd(traj, Math.max(0, md - d));
    const s = sampleTrajectoryAtMd(traj, md);
    const s1 = sampleTrajectoryAtMd(traj, Math.min(ceilingMd + 50, md + d));
    let dx = toSx(s1.vsFt) - toSx(s0.vsFt);
    let dy = toSy(s1.tvdFt) - toSy(s0.tvdFt);
    const mag = Math.hypot(dx, dy);
    if (mag < 1e-4) {
      dx = 0;
      dy = 1;
    } else {
      dx /= mag;
      dy /= mag;
    }
    return {
      mdFt: s.mdFt,
      sx: toSx(s.vsFt),
      sy: toSy(s.tvdFt),
      tx: dx,
      ty: dy,
      nx: dy,
      ny: -dx,
      angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI - 90,
      sample: s,
    };
  };

  // Sample a single MD with accurate screen tangent/normal
  const sampleScreenAtMd = (md: number): ScreenPt =>
    sampleScreenOnTraj(trajectory, md, maxMd);

  // Grid ticks
  const tvdStep = niceStep(tvdMax, 7);
  const tvdTicks: number[] = [];
  for (let v = 0; v <= tvdMax + 1; v += tvdStep) tvdTicks.push(Math.round(v));

  const vsStep = niceStep(vsMax - vsMin, 5);
  const vsTicks: number[] = [];
  const vsFirst = Math.ceil(vsMin / vsStep) * vsStep;
  for (let v = vsFirst; v <= vsMax; v += vsStep) vsTicks.push(Math.round(v));

  // Sort casings outermost -> innermost by shoe depth so shallower strings are never overpainted
  const sortedCasings = useMemo(
    () => [...computed.casings].sort((a, b) => a.shoeDepthFt - b.shoeDepthFt),
    [computed.casings]
  );

  // Casing half-widths (px) outermost -> innermost
  const casingCount = sortedCasings.length;
  const casingHalfWidths = sortedCasings.map((csg, idx) => {
    if (casingCount <= 1) {
      const odIn = parseFractionInches(csg.size);
      if (odIn > 0) {
        const svgHw = Math.max(20, Math.min(50, computeStandaloneBoreHalfWidthSvg(odIn)));
        return Number((svgHw * 0.5).toFixed(1));
      }
      return 15;
    }
    const maxW = 28;
    const minW = 14;
    return maxW - (idx / (casingCount - 1)) * (maxW - minW);
  });
  const prodHalfW = casingHalfWidths[casingHalfWidths.length - 1] ?? 14;

  // Resolves the exact enclosing casing, liner, or open-hole half-width at any MD along the deviated well
  const getDevBoreHwAtMd = (mdFt: number): number =>
    getWellboreHalfWidthAtDepth(
      mdFt,
      sortedCasings,
      casingHalfWidths,
      computed.openHoles,
      prodHalfW
    ).halfWidth;

  const hasEsp = Boolean(computed.espRow);
  const hasSrp = Boolean(computed.srpRow || computed.pumpSpecsSrp);
  const hasPcp = Boolean(computed.pcpRow);
  const sssvRow = computed.tubing.find((t) => t.kind === 'sssv') ?? null;
  const hangerRow = computed.tubing.find((t) => t.kind === 'hanger') ?? null;
  const tubingTopMd = hangerRow ? hangerRow.bottomDepthFt : computed.header.rkbFt;

  // Shared deviated Sidetrack geometry model (proportional diameters, sorted casings, whipstock base clearance)
  const devStGeom = useMemo(() => {
    if (!sidetrack || !activeStTraj) return null;
    const winTopMd = sidetrack.topOfWindowMdFt;
    const winBotMd = Math.max(
      winTopMd + 14,
      sidetrack.bottomOfWindowMdFt ?? winTopMd + 20
    );
    const whipMd = Math.max(winBotMd, sidetrack.whipstockDepthFt ?? winBotMd + 8);
    // Screen-scale-aware minimum MD clearance so whipstock + anchor foot (or KOP cement plug)
    // and any parent isolation BP strictly below it NEVER overlap on shallow or deep deviated wells
    const pxPerFt = plotH / Math.max(500, tvdMax);
    const whipVisualClearMd = Math.ceil(28 / Math.max(0.025, pxPerFt));
    const bpVisualGapMd = Math.ceil(20 / Math.max(0.025, pxPerFt));
    const minVisualKickSpanMd = Math.max(38, whipVisualClearMd, (maxMd - winTopMd) * 0.038);
    const whipBaseMd = Math.min(maxMd - 10, Math.max(whipMd + 12, winTopMd + minVisualKickSpanMd));
    const minParentBarrierMd = Math.min(
      maxMd - 5,
      whipBaseMd + Math.max(24, bpVisualGapMd, (maxMd - winTopMd) * 0.028)
    );

    const coveringParent = sortedCasings
      .map((c) => ({
        csg: c,
        run: getCasingRunInfo(c),
        odIn: parseFractionInches(c.size),
      }))
      .filter((x) => winTopMd >= x.run.topDepthFt - 0.5 && winTopMd <= x.csg.shoeDepthFt + 0.5)
      .sort((a, b) => (a.odIn || 99) - (b.odIn || 99))[0];
    const fallbackParent = sortedCasings[sortedCasings.length - 1];
    const parentCsgOdIn =
      (coveringParent?.odIn && coveringParent.odIn > 0
        ? coveringParent.odIn
        : parseFractionInches(fallbackParent?.size)) || 7;

    const winHw = getDevBoreHwAtMd(winTopMd);
    const stOhDiaIn =
      parseFractionInches(sidetrack.openHoleSizeIn) || Math.max(3.75, parentCsgOdIn * 0.84);
    const stOpenHw = Math.max(
      5.8,
      Math.min(winHw - 2.0, winHw * (stOhDiaIn / parentCsgOdIn))
    );

    // Sort ST casings by largest OD first, then shallower shoe first so concentric strings never invert
    const stSortedCasings = [...sidetrack.casings].sort((a, b) => {
      const odA = parseFractionInches(a.size) || 0;
      const odB = parseFractionInches(b.size) || 0;
      if (Math.abs(odB - odA) > 0.01) return odB - odA;
      return a.shoeDepthFt - b.shoeDepthFt;
    });

    const stCasingHws: number[] = [];
    stSortedCasings.forEach((csg, idx) => {
      const odIn = parseFractionInches(csg.size) || Math.max(3.5, stOhDiaIn * 0.78);
      const rawHw = winHw * (odIn / parentCsgOdIn);
      const maxAllow =
        idx === 0
          ? Math.min(stOpenHw - 1.0, winHw - 2.4)
          : Math.max(4.2, stCasingHws[idx - 1] - 1.8);
      stCasingHws.push(Math.max(4.2, Math.min(maxAllow, rawHw)));
    });

    const getStBoreHwAtMd = (md: number): number => {
      for (let i = stSortedCasings.length - 1; i >= 0; i--) {
        const c = stSortedCasings[i];
        const cTop = c.isLiner ? c.topDepthFt ?? winTopMd : 0;
        if (md >= cTop - 1 && md <= c.shoeDepthFt + 1) {
          return stCasingHws[i];
        }
      }
      return stOpenHw;
    };

    return {
      winTopMd,
      winBotMd,
      whipMd,
      whipBaseMd,
      minParentBarrierMd,
      winHw,
      parentCsgOdIn,
      stOhDiaIn,
      stOpenHw,
      stSortedCasings,
      stCasingHws,
      getStBoreHwAtMd,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sidetrack, activeStTraj, sortedCasings, casingHalfWidths, computed.openHoles, maxMd, prodHalfW]);

  const routeCompletionToSt = Boolean(
    devStGeom && sidetrack && activeStTraj && isCompletionOnSidetrack(sidetrack)
  );

  // Seamless path sampler that stitches parent trajectory [startMd..winTopMd] with ST trajectory [winTopMd..endMd]
  const sampleBranchRange = (
    startMd: number,
    endMd: number,
    steps: number,
    useSt: boolean
  ): ScreenPt[] => {
    if (!useSt || !activeStTraj || !devStGeom || endMd <= devStGeom.winTopMd + 0.5) {
      return toScreenPts(sampleTrajectoryRange(trajectory, startMd, endMd, steps));
    }
    const winMd = devStGeom.winTopMd;
    if (startMd >= winMd - 0.5) {
      return toScreenPts(sampleTrajectoryRange(activeStTraj, startMd, endMd, steps));
    }
    const totalSpan = Math.max(1, endMd - startMd);
    const upSteps = Math.max(6, Math.round(steps * ((winMd - startMd) / totalSpan)));
    const dnSteps = Math.max(8, steps - upSteps);
    const upSamples = sampleTrajectoryRange(trajectory, startMd, winMd, upSteps);
    const dnSamples = sampleTrajectoryRange(activeStTraj, winMd, endMd, dnSteps);
    return toScreenPts([...upSamples, ...dnSamples.slice(1)]);
  };

  const sampleCompletionAtMd = (md: number): ScreenPt => {
    if (routeCompletionToSt && activeStTraj && devStGeom && md >= devStGeom.winTopMd) {
      return sampleScreenOnTraj(activeStTraj, md, stMaxMd);
    }
    return sampleScreenAtMd(md);
  };

  const getCompletionBoreHwAtMd = (md: number): number => {
    if (routeCompletionToSt && devStGeom && md >= devStGeom.winTopMd) {
      return devStGeom.getStBoreHwAtMd(md);
    }
    return getDevBoreHwAtMd(md);
  };

  // Enforces physical order: any parent barrier at/below window renders strictly BELOW whipstock base
  const resolveParentBarrierMd = (topDepthFt: number, cementCapFt = 0): number => {
    if (!devStGeom || topDepthFt < devStGeom.winTopMd - 1) return topDepthFt;
    const capPad = cementCapFt > 0 ? Math.max(cementCapFt, 35) : 0;
    return Math.min(maxMd - 4, Math.max(topDepthFt, devStGeom.minParentBarrierMd + capPad));
  };

  const applyHoverOverlay = (best: ScreenPt | null) => {
    const grp = hoverGroupRef.current;
    const hud = hoverHudRef.current;
    if (!best) {
      if (grp) grp.style.display = 'none';
      if (hud) hud.style.display = 'none';
      return;
    }
    const sxStr = best.sx.toFixed(1);
    const syStr = best.sy.toFixed(1);
    if (hoverHLineRef.current) {
      hoverHLineRef.current.setAttribute('y1', syStr);
      hoverHLineRef.current.setAttribute('y2', syStr);
    }
    if (hoverVLineRef.current) {
      hoverVLineRef.current.setAttribute('x1', sxStr);
      hoverVLineRef.current.setAttribute('x2', sxStr);
    }
    if (hoverDotRef.current) {
      hoverDotRef.current.setAttribute('cx', sxStr);
      hoverDotRef.current.setAttribute('cy', syStr);
    }
    if (grp) grp.style.display = '';
    if (hoverMdRef.current) hoverMdRef.current.textContent = `MD: ${Math.round(best.sample.mdFt).toLocaleString()}'`;
    if (hoverTvdRef.current) hoverTvdRef.current.textContent = `TVD: ${Math.round(best.sample.tvdFt).toLocaleString()}'`;
    if (hoverIncRef.current) hoverIncRef.current.textContent = `INC: ${best.sample.incDeg.toFixed(1)}°`;
    if (hoverAziRef.current) hoverAziRef.current.textContent = `AZI: ${best.sample.aziDeg.toFixed(1)}°`;
    if (hoverVsRef.current) hoverVsRef.current.textContent = `VS: ${Math.round(best.sample.vsFt).toLocaleString()}'`;
    if (hoverDlsRef.current) hoverDlsRef.current.textContent = `DLS: ${best.sample.dlsDegPer100Ft.toFixed(2)}°/100'`;
    if (hud) hud.style.display = 'flex';
  };

  // Interactive hover probe along the curved borehole (zero React re-renders for 60fps smoothness)
  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg || fullPathPts.length === 0) return;
    const rect = svg.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * W;
    const my = ((e.clientY - rect.top) / rect.height) * H;
    let best: ScreenPt | null = null;
    let bestDist = 48;
    for (const pt of fullPathPts) {
      const dist = Math.hypot(pt.sx - mx, pt.sy - my);
      if (dist < bestDist) {
        bestDist = dist;
        best = pt;
      }
    }
    applyHoverOverlay(best);
  };

  // Build right-column callouts (smart non-overlapping Y placement)
  const rawCallouts = useMemo(() => {
    const list: {
      id: string;
      pt: ScreenPt;
      extraPts?: { pt: ScreenPt; color: string }[];
      title: string;
      sub: string;
      subLines?: string[];
      color: string;
    }[] = [];

    // Casings & Liners (Liners get both TOL Hanger & Liner Shoe callouts)
    computed.casings.forEach((csg) => {
      const runInfo = getCasingRunInfo(csg);
      if (runInfo.isLiner) {
        const tolPt = sampleScreenAtMd(runInfo.topDepthFt);
        list.push({
          id: `csg-tol-${csg.id}`,
          pt: tolPt,
          title: `${csg.size} Liner TOL @ ${runInfo.topDepthFt.toLocaleString()}' MD`,
          sub: `TVD ${Math.round(tolPt.sample.tvdFt).toLocaleString()}' · Liner Hanger`,
          color: `#${csg.colorHex}`,
        });
      }
      const pt = sampleScreenAtMd(csg.shoeDepthFt);
      list.push({
        id: `csg-${csg.id}`,
        pt,
        title: `${csg.size} ${runInfo.isLiner ? 'Liner ' : ''}Shoe @ ${csg.shoeDepthFt.toLocaleString()}' MD`,
        sub: `TVD ${Math.round(pt.sample.tvdFt).toLocaleString()}' · ${csg.weightPpf}# ${csg.grade} · ${runInfo.displayTop}`,
        color: `#${csg.colorHex}`,
      });
    });

    // Key equipment, Tubing Hanger & distinct Tubing OD runs
    let lastLabeledTubingKey: string | null = null;
    computed.tubing.forEach((row) => {
      if (row.kind === 'datum') return;
      if (row.kind === 'hanger') {
        const pt = sampleScreenAtMd(row.topDepthFt);
        list.push({
          id: `eq-${row.id}`,
          pt,
          title: `${row.description.slice(0, 26)} @ ${row.topDepthFt.toLocaleString()}'`,
          sub: `RKB ${computed.header.rkbFt}' · KB ${computed.header.kbFt}' / GL ${computed.header.glFt}'`,
          color: `#${row.colorHex}`,
        });
        return;
      }
      if (row.kind === 'tubing') {
        const odKey = `${getComponentOdInches(row).toFixed(2)}|${row.description.trim().toLowerCase()}`;
        if (lastLabeledTubingKey === odKey) return;
        lastLabeledTubingKey = odKey;
        const midMd = (row.topDepthFt + row.bottomDepthFt) / 2;
        const pt = sampleCompletionAtMd(midMd);
        list.push({
          id: `eq-${row.id}`,
          pt,
          title: row.description.slice(0, 28),
          sub: `${row.joints} jts · ${row.topDepthFt.toLocaleString()}'–${row.bottomDepthFt.toLocaleString()}' (${row.lengthFt.toLocaleString()}')`,
          color: `#${row.colorHex}`,
        });
        return;
      }
      const midMd = (row.topDepthFt + row.bottomDepthFt) / 2;
      const pt = sampleCompletionAtMd(midMd);
      const stateTag =
        row.kind === 'ssd'
          ? ` (${row.valveState === 'open' ? 'OPEN' : 'CLOSED'})`
          : '';
      list.push({
        id: `eq-${row.id}`,
        pt,
        title: `${row.description.slice(0, 26)}${stateTag}`,
        sub: `${row.topDepthFt.toLocaleString()}' MD · TVD ${Math.round(pt.sample.tvdFt).toLocaleString()}'`,
        color: `#${row.colorHex}`,
      });
    });

    // End of Tubing (EOT)
    if (computed.eotFt > 0) {
      const eotPt = sampleCompletionAtMd(computed.eotFt);
      list.push({
        id: 'eq-eot',
        pt: eotPt,
        title: `EOT @ ${computed.eotFt.toLocaleString()}' MD`,
        sub: `TVD ${Math.round(eotPt.sample.tvdFt).toLocaleString()}' · ${
          routeCompletionToSt && sidetrack && computed.eotFt >= sidetrack.topOfWindowMdFt
            ? `${sidetrack.label || 'ST-1'} Completion`
            : computed.activeLiftType
        }`,
        color: '#1D4ED8',
      });
    }

    // Perforations — group intervals sharing the same zone name into one clean callout
    const perfGroups = new Map<string, typeof computed.perforations>();
    computed.perforations.forEach((p) => {
      const rawZone = (p.zone || '').trim();
      const key = rawZone
        ? rawZone.toLowerCase().replace(/\s+/g, ' ')
        : `__code_${(p.code || p.id).toLowerCase()}`;
      const bucket = perfGroups.get(key);
      if (bucket) bucket.push(p);
      else perfGroups.set(key, [p]);
    });

    perfGroups.forEach((group, groupKey) => {
      const sortedGroup = [...group].sort((a, b) => a.fromFt - b.fromFt);
      const primary = sortedGroup[0];
      const pal = getPerfStatusPalette(primary.status);

      const isStPerf = isItemOnSidetrack(primary.branch, sidetrack) && Boolean(activeStTraj);
      const samplePerfPt = (mdVal: number) =>
        isStPerf && activeStTraj
          ? sampleScreenOnTraj(activeStTraj, mdVal, stMaxMd)
          : sampleScreenAtMd(mdVal);
      const stPrefix = isStPerf ? `[${sidetrack?.label || 'ST-1'}] ` : '';

      if (sortedGroup.length === 1) {
        const midMd = (primary.fromFt + primary.toFt) / 2;
        const pt = samplePerfPt(midMd);
        list.push({
          id: `pf-${primary.id}`,
          pt,
          title: `${stPrefix}Zone ${primary.code}: ${primary.zone} (${pal.badgeText})`,
          sub: `${primary.fromFt.toLocaleString()}'–${primary.toFt.toLocaleString()}' MD (${primary.intervalFt}')`,
          color: `#${pal.primaryHex}`,
        });
        return;
      }

      const allSameStatus = sortedGroup.every((p) => p.status === primary.status);
      const zoneName = (primary.zone || primary.code).trim();
      const totalFt = sortedGroup.reduce((acc, p) => acc + (Number(p.intervalFt) || 0), 0);
      const extraPts = sortedGroup.map((p) => ({
        pt:
          isItemOnSidetrack(p.branch, sidetrack) && activeStTraj
            ? sampleScreenOnTraj(activeStTraj, (p.fromFt + p.toFt) / 2, stMaxMd)
            : sampleScreenAtMd((p.fromFt + p.toFt) / 2),
        color: `#${getPerfStatusPalette(p.status).primaryHex}`,
      }));
      const avgMd =
        sortedGroup.reduce((acc, p) => acc + (p.fromFt + p.toFt) / 2, 0) /
        sortedGroup.length;
      const tokens = sortedGroup.map((p) => {
        const stTag = allSameStatus ? '' : ` [${getPerfStatusPalette(p.status).badgeText}]`;
        return `${p.fromFt.toLocaleString()}'–${p.toFt.toLocaleString()}'${stTag}`;
      });
      const subLines: string[] = [];
      if (sortedGroup.length <= 2) {
        sortedGroup.forEach((p, i) => {
          subLines.push(`${tokens[i]} (${p.intervalFt}')`);
        });
      } else {
        for (let i = 0; i < tokens.length; i += 2) {
          const pair = tokens.slice(i, i + 2).join(', ');
          const isLast = i + 2 >= tokens.length;
          subLines.push(isLast ? `${pair} · Σ${totalFt}'` : pair);
        }
      }

      list.push({
        id: `pfgrp-${groupKey.replace(/[^a-z0-9_-]/g, '_')}`,
        pt: samplePerfPt(avgMd),
        extraPts,
        title: allSameStatus ? `${stPrefix}${zoneName} (${pal.badgeText})` : `${stPrefix}${zoneName}`,
        sub: subLines.join(' · '),
        subLines,
        color: `#${pal.primaryHex}`,
      });
    });

    // Barriers / Plugs (route to Sidetrack when branch === 'sidetrack'; enforce whipstock clearance on parent)
    computed.barriers.forEach((b) => {
      const isStBar = isItemOnSidetrack(b.branch, sidetrack) && Boolean(activeStTraj);
      const effTopMd = isStBar
        ? b.topDepthFt
        : resolveParentBarrierMd(b.topDepthFt, b.cementCapFt ?? 0);
      const midMd =
        b.kind === 'cement_plug' && b.bottomDepthFt > effTopMd
          ? (effTopMd + b.bottomDepthFt) / 2
          : effTopMd;
      const pt =
        isStBar && activeStTraj
          ? sampleScreenOnTraj(activeStTraj, midMd, stMaxMd)
          : sampleScreenAtMd(midMd);
      list.push({
        id: `br-${b.id}`,
        pt,
        title: `${isStBar ? `[${sidetrack?.label || 'ST-1'}] ` : ''}${b.label.slice(0, 28)}`,
        sub:
          b.kind === 'cement_plug'
            ? `${b.topDepthFt.toLocaleString()}'–${b.bottomDepthFt.toLocaleString()}' MD`
            : `@ ${b.topDepthFt.toLocaleString()}' MD`,
        color: `#${b.colorHex}`,
      });
    });

    // Sidetrack (ST) Callouts
    if (sidetrack && activeStTraj && devStGeom) {
      const winPt = sampleScreenAtMd(sidetrack.topOfWindowMdFt);
      list.push({
        id: 'st-window',
        pt: winPt,
        title: `T.O.W @ ${sidetrack.topOfWindowMdFt.toLocaleString()}' MD (${sidetrack.label || 'ST-1'})`,
        sub:
          sidetrack.method === 'open_hole_sidetrack'
            ? 'Open-Hole Kick-Off Cement Plug'
            : sidetrack.method === 'section_mill'
            ? `Section Mill Window + KOP Plug`
            : `Whipstock @ ${Math.round(devStGeom.whipMd).toLocaleString()}' MD`,
        color: '#0F766E',
      });
      devStGeom.stSortedCasings.forEach((csg) => {
        const cTopMd = csg.isLiner ? csg.topDepthFt ?? devStGeom.winTopMd : 0;
        if (csg.isLiner && cTopMd < devStGeom.winTopMd) {
          const tolPt = sampleScreenAtMd(cTopMd);
          list.push({
            id: `st-csg-tol-${csg.id}`,
            pt: tolPt,
            title: `[${sidetrack.label || 'ST-1'}] ${csg.size} Liner TOL @ ${Math.round(cTopMd).toLocaleString()}'`,
            sub: `${Math.round(devStGeom.winTopMd - cTopMd).toLocaleString()}' lap · TVD ${Math.round(tolPt.sample.tvdFt).toLocaleString()}'`,
            color: `#${csg.colorHex}`,
          });
        }
        const pt = sampleScreenOnTraj(activeStTraj, csg.shoeDepthFt, stMaxMd);
        list.push({
          id: `st-csg-${csg.id}`,
          pt,
          title: `[${sidetrack.label || 'ST-1'}] ${csg.size} ${csg.isLiner ? 'Liner ' : ''}Shoe @ ${csg.shoeDepthFt.toLocaleString()}'`,
          sub: `${csg.weightPpf}# ${csg.grade} · TVD ${Math.round(pt.sample.tvdFt).toLocaleString()}'`,
          color: `#${csg.colorHex}`,
        });
      });
      const stTdPt = sampleScreenOnTraj(activeStTraj, stMaxMd, stMaxMd);
      list.push({
        id: 'st-td',
        pt: stTdPt,
        title: `${sidetrack.label || 'ST-1'} TD @ ${Math.round(stMaxMd).toLocaleString()}' MD`,
        sub: `TVD ${Math.round(stTdPt.sample.tvdFt).toLocaleString()}' · VS ${Math.round(stTdPt.sample.vsFt).toLocaleString()}'`,
        color: '#0F766E',
      });
    }

    // TD
    const tdPt = sampleScreenAtMd(maxMd);
    list.push({
      id: 'td',
      pt: tdPt,
      title: `${sidetrack?.abandonParentBelowWindow ? 'Parent TD (Abnd) ' : 'TD '}@ ${Math.round(maxMd).toLocaleString()}' MD`,
      sub: `TVD ${Math.round(tdPt.sample.tvdFt).toLocaleString()}' · VS ${Math.round(tdPt.sample.vsFt).toLocaleString()}'`,
      color: sidetrack?.abandonParentBelowWindow ? '#64748B' : '#0F172A',
    });

    // Resolve vertical overlaps (with extra padding under multi-line grouped perforation callouts)
    const sorted = [...list].sort((a, b) => a.pt.sy - b.pt.sy);
    const minY = PAD_T + 14;
    const maxY = H - PAD_B - 10;
    const gap = Math.min(34, Math.max(22, (maxY - minY) / Math.max(1, sorted.length)));
    const extraH = sorted.map((c) =>
      c.subLines && c.subLines.length > 1 ? (c.subLines.length - 1) * 9 : 0
    );
    const ys = sorted.map((c) => Math.min(Math.max(c.pt.sy, minY), maxY));
    for (let i = 1; i < ys.length; i++) {
      const needed = gap + extraH[i - 1];
      if (ys[i] < ys[i - 1] + needed) ys[i] = ys[i - 1] + needed;
    }
    if (ys.length > 0 && ys[ys.length - 1] + extraH[extraH.length - 1] > maxY) {
      ys[ys.length - 1] = maxY - extraH[extraH.length - 1];
      for (let i = ys.length - 2; i >= 0; i--) {
        const needed = gap + extraH[i];
        if (ys[i] > ys[i + 1] - needed) ys[i] = ys[i + 1] - needed;
      }
    }
    return sorted.map((item, idx) => ({ ...item, labelY: ys[idx] }));
  }, [computed, trajectory, sidetrack, activeStTraj, devStGeom, routeCompletionToSt, maxMd, stMaxMd, toSx, toSy]);

  // Horizontal Plan View (N/S vs E/W)
  const PLAN_SIZE = 320;
  const PLAN_PAD = 42;
  const planPlot = PLAN_SIZE - PLAN_PAD * 2;
  const planBounds = useMemo(() => {
    const maxExtent = Math.max(
      Math.abs(trajectory.minNorthFt),
      Math.abs(trajectory.maxNorthFt),
      Math.abs(trajectory.minEastFt),
      Math.abs(trajectory.maxEastFt),
      activeStTraj ? Math.abs(activeStTraj.minNorthFt) : 0,
      activeStTraj ? Math.abs(activeStTraj.maxNorthFt) : 0,
      activeStTraj ? Math.abs(activeStTraj.minEastFt) : 0,
      activeStTraj ? Math.abs(activeStTraj.maxEastFt) : 0,
      250
    );
    const radius = Math.ceil((maxExtent * 1.18) / 250) * 250;
    const cx = PLAN_SIZE / 2;
    const cy = PLAN_SIZE / 2;
    const scale = (planPlot / 2) / radius;
    return {
      radius,
      cx,
      cy,
      scale,
      toX: (east: number) => cx + east * scale,
      toY: (north: number) => cy - north * scale,
    };
  }, [trajectory, activeStTraj, planPlot]);

  const handleDownloadSvg = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const serialized = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Well_${computed.header.well}_Deviated_Trajectory.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  const surfacePt = sampleScreenAtMd(0);
  const prodShoeMd = computed.prodCasing?.shoeDepthFt ?? 0;

  return (
    <div className="space-y-4">
      {/* Directional Telemetry Summary Ribbon */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
        <div className="p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            TD (MD / TVD)
          </div>
          <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-950 dark:text-white">
            {Math.round(trajectory.tdMdFt).toLocaleString()}&apos; /{' '}
            {Math.round(trajectory.tdTvdFt).toLocaleString()}&apos;
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Max Inclination
          </div>
          <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-blue-700 dark:text-blue-400">
            {trajectory.maxIncDeg.toFixed(1)}°{' '}
            <span className="text-[11px] font-normal text-slate-500">
              @ {Math.round(trajectory.maxIncMdFt).toLocaleString()}&apos;
            </span>
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Kick-Off Point (KOP)
          </div>
          <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-950 dark:text-white">
            {trajectory.kopMdFt !== null
              ? `${Math.round(trajectory.kopMdFt).toLocaleString()}' MD`
              : 'Vertical (<2°)'}
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Closure Dist / Azi
          </div>
          <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-950 dark:text-white">
            {Math.round(trajectory.closureDistFt).toLocaleString()}&apos; @{' '}
            {trajectory.closureAziDeg.toFixed(1)}°
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Vertical Section (VS)
          </div>
          <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-950 dark:text-white">
            {Math.round(trajectory.bottomVsFt).toLocaleString()}&apos;{' '}
            <span className="text-[11px] font-normal text-slate-500">
              ({trajectory.vsAzimuthDeg.toFixed(0)}°)
            </span>
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Max Dogleg (DLS)
          </div>
          <div
            className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
              trajectory.maxDlsDegPer100Ft >= 5
                ? 'text-red-600 dark:text-red-400'
                : trajectory.maxDlsDegPer100Ft >= 3
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {trajectory.maxDlsDegPer100Ft.toFixed(2)}°/100&apos;
          </div>
        </div>
      </div>

      {/* Main Split: Vertical Section Curved Wellbore (8 cols) + Plan View & Probe (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Vertical Section Curved Wellbore Schematic */}
        <div className="xl:col-span-8 bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-900/40">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-2">
                <span>Deviated Wellbore Schematic — Vertical Section ({trajectory.vsAzimuthDeg.toFixed(1)}° Azimuth)</span>
                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                  {detectedProfile.typeLabel}
                </span>
                {sidetrack && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300">
                    + {sidetrack.label || 'ST-1'}
                  </span>
                )}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {detectedProfile.summary} · Minimum Curvature trajectory
                {(computed.header.latitude || computed.header.longitude) && (
                  <span className="font-mono text-slate-700 dark:text-slate-300">
                    {' '}· Lat {computed.header.latitude || '—'} / Long {computed.header.longitude || '—'}
                  </span>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setScaleMode('fit')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                    scaleMode === 'fit'
                      ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Maximize2 className="w-3 h-3" />
                  <span>Fit View</span>
                </button>
                <button
                  type="button"
                  onClick={() => setScaleMode('equal')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                    scaleMode === 'equal'
                      ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Ruler className="w-3 h-3" />
                  <span>1:1 True Aspect</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowDlsHeat((v) => !v)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                  showDlsHeat
                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                {showDlsHeat ? 'DLS Overlay: ON' : 'DLS Overlay'}
              </button>

              <button
                type="button"
                onClick={handleDownloadSvg}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>SVG</span>
              </button>
            </div>
          </div>

          <div className="p-3 bg-white flex-1 relative">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${W} ${H}`}
              className="w-full h-auto block cursor-crosshair select-none"
              onMouseMove={handleMouseMove}
              onMouseLeave={() => applyHoverOverlay(null)}
              xmlns="http://www.w3.org/2000/svg"
            >
              <defs>
                <pattern
                  id="dev-cement-hatch"
                  width="6"
                  height="6"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(45)"
                >
                  <rect width="6" height="6" fill="#F8FAFC" />
                  <line x1="0" y1="0" x2="0" y2="6" stroke="#64748B" strokeWidth="1.5" />
                </pattern>
                <pattern
                  id="dev-plug-hatch"
                  width="7"
                  height="7"
                  patternUnits="userSpaceOnUse"
                >
                  <rect width="7" height="7" fill="#F1F5F9" />
                  <path d="M0,0 L7,7 M7,0 L0,7" stroke="#475569" strokeWidth="1.15" />
                </pattern>
                <pattern
                  id="dev-perf-cement-hatch"
                  width="7"
                  height="7"
                  patternUnits="userSpaceOnUse"
                >
                  <rect width="7" height="7" fill="#E2E8F0" />
                  <path d="M0,7 L7,0 M0,0 L7,7" stroke="#334155" strokeWidth="1.1" strokeOpacity="0.72" />
                </pattern>
                <linearGradient id="dev-bp-metal" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#64748B" />
                  <stop offset="32%" stopColor="#E2E8F0" />
                  <stop offset="68%" stopColor="#94A3B8" />
                  <stop offset="100%" stopColor="#334155" />
                </linearGradient>
                <linearGradient id="dev-whip-metal" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#334155" />
                  <stop offset="50%" stopColor="#94A3B8" />
                  <stop offset="100%" stopColor="#1E293B" />
                </linearGradient>
                <clipPath id="dev-plot-clip">
                  <rect x={PAD_L - 10} y={PAD_T - 52} width={plotW + 24} height={plotH + 66} />
                </clipPath>
              </defs>

              <rect x="0" y="0" width={W} height={H} fill="#FFFFFF" />

              {/* Title & Scale Header inside SVG */}
              <text
                x={PAD_L}
                y="24"
                fontSize="12"
                fontWeight="700"
                fill="#0F172A"
                fontFamily="system-ui, sans-serif"
              >
                WELL {computed.header.well} ({computed.header.field.toUpperCase()}) — VERTICAL SECTION PROFILE
              </text>
              <text
                x={PAD_L}
                y="40"
                fontSize="9.5"
                fill="#64748B"
                fontFamily="monospace"
              >
                Lift: {computed.activeLiftType} · VS Plane: {trajectory.vsAzimuthDeg.toFixed(1)}° · Max Inc: {trajectory.maxIncDeg.toFixed(1)}° · {scaleMode === 'equal' ? '1:1 Equal Scale' : 'Fit-to-Frame'}
              </text>

              {/* Grid Background */}
              <rect
                x={PAD_L}
                y={PAD_T}
                width={plotW}
                height={plotH}
                fill="#FAFCFF"
                stroke="#CBD5E1"
                strokeWidth="1"
              />

              {/* Horizontal TVD Gridlines & Labels */}
              {tvdTicks.map((tvd) => {
                const y = toSy(tvd);
                if (y < PAD_T - 1 || y > PAD_T + plotH + 1) return null;
                return (
                  <g key={`tvd-${tvd}`}>
                    <line
                      x1={PAD_L}
                      y1={y}
                      x2={PAD_L + plotW}
                      y2={y}
                      stroke={tvd === 0 ? '#334155' : '#E2E8F0'}
                      strokeWidth={tvd === 0 ? 1.2 : 0.8}
                      strokeDasharray={tvd === 0 ? undefined : '3,3'}
                    />
                    <text
                      x={PAD_L - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fontSize="9"
                      fill="#475569"
                      fontFamily="monospace"
                    >
                      {tvd.toLocaleString()}&apos;
                    </text>
                  </g>
                );
              })}

              {/* Vertical VS Gridlines & Labels */}
              {vsTicks.map((vs) => {
                const x = toSx(vs);
                if (x < PAD_L - 1 || x > PAD_L + plotW + 1) return null;
                return (
                  <g key={`vs-${vs}`}>
                    <line
                      x1={x}
                      y1={PAD_T}
                      x2={x}
                      y2={PAD_T + plotH}
                      stroke={vs === 0 ? '#94A3B8' : '#E2E8F0'}
                      strokeWidth={vs === 0 ? 1 : 0.8}
                      strokeDasharray={vs === 0 ? '4,3' : '3,3'}
                    />
                    <text
                      x={x}
                      y={PAD_T + plotH + 16}
                      textAnchor="middle"
                      fontSize="9"
                      fill="#475569"
                      fontFamily="monospace"
                    >
                      {vs.toLocaleString()}&apos;
                    </text>
                  </g>
                );
              })}

              {/* Axis Titles */}
              <text
                x="18"
                y={PAD_T + plotH / 2}
                transform={`rotate(-90 18 ${PAD_T + plotH / 2})`}
                textAnchor="middle"
                fontSize="10"
                fontWeight="700"
                fill="#334155"
                fontFamily="monospace"
              >
                TRUE VERTICAL DEPTH — TVD (ft)
              </text>
              <text
                x={PAD_L + plotW / 2}
                y={H - 14}
                textAnchor="middle"
                fontSize="10"
                fontWeight="700"
                fill="#334155"
                fontFamily="monospace"
              >
                VERTICAL SECTION ALONG {trajectory.vsAzimuthDeg.toFixed(1)}° AZIMUTH (ft)
              </text>

              {/* Clipped Curved Wellbore Architecture */}
              <g clipPath="url(#dev-plot-clip)">
                {/* 1. Perforation zones render cleanly as casing-wall darts without shaded backdrop ribbons */}

                {/* 2. CONCENTRIC CURVED CASINGS & LINERS + CEMENT + SHOES + LINER HANGERS */}
                {sortedCasings.map((csg, idx) => {
                  const hw = casingHalfWidths[idx] ?? 14;
                  const prevHw = idx > 0 ? casingHalfWidths[idx - 1] ?? hw + 5 : hw + 5;
                  const runInfo = getCasingRunInfo(csg);
                  const topMd = runInfo.isLiner ? Math.min(csg.shoeDepthFt - 20, runInfo.topDepthFt) : 0;
                  const cementW = runInfo.isLiner
                    ? Math.max(2.6, Math.min(4.5, prevHw - hw - 0.8))
                    : idx === 0
                    ? 5.5
                    : 4.5;
                  const pts = toScreenPts(
                    sampleTrajectoryRange(trajectory, topMd, csg.shoeDepthFt, 90)
                  );
                  if (pts.length < 2) return null;
                  const prevShoe = idx > 0 ? sortedCasings[idx - 1].shoeDepthFt : 0;
                  const cementTopMd = runInfo.isLiner
                    ? topMd
                    : idx === casingCount - 1 && casingCount > 1
                    ? prevShoe
                    : 0;
                  const cementPts = toScreenPts(
                    sampleTrajectoryRange(trajectory, cementTopMd, csg.shoeDepthFt, 90)
                  );
                  const topPt = pts[0];
                  const shoePt = pts[pts.length - 1];

                  return (
                    <g key={`dev-csg-${csg.id}`}>
                      {/* Outer Cement Annulus Ribbons */}
                      {cementPts.length >= 2 && (
                        <>
                          <polygon
                            points={buildRibbonPolygon(cementPts, -(hw + cementW), -hw)}
                            fill="url(#dev-cement-hatch)"
                            stroke="#94A3B8"
                            strokeWidth="0.45"
                          />
                          <polygon
                            points={buildRibbonPolygon(cementPts, hw, hw + cementW)}
                            fill="url(#dev-cement-hatch)"
                            stroke="#94A3B8"
                            strokeWidth="0.45"
                          />
                        </>
                      )}

                      {/* White borehole interior fill to cleanly mask outer strings */}
                      <polygon
                        points={buildRibbonPolygon(pts, -hw, hw)}
                        fill="#FFFFFF"
                      />

                      {/* Solid Steel Casing / Liner Walls */}
                      <path
                        d={buildOffsetPath(pts, -hw)}
                        fill="none"
                        stroke={`#${csg.colorHex}`}
                        strokeWidth="2.4"
                        strokeLinecap="round"
                      />
                      <path
                        d={buildOffsetPath(pts, hw)}
                        fill="none"
                        stroke={`#${csg.colorHex}`}
                        strokeWidth="2.4"
                        strokeLinecap="round"
                      />

                      {/* Rotated API Liner Hanger Double-Wedge Slips at TOL */}
                      {runInfo.isLiner && (
                        <g
                          transform={`translate(${topPt.sx.toFixed(2)}, ${topPt.sy.toFixed(
                            2
                          )}) rotate(${topPt.angleDeg.toFixed(2)})`}
                        >
                          <polygon
                            points={`${-hw},0 ${-prevHw + 0.8},4 ${-hw},10`}
                            fill={`#${csg.colorHex}`}
                            stroke="#0F172A"
                            strokeWidth="0.6"
                          />
                          <polygon
                            points={`${hw},0 ${prevHw - 0.8},4 ${hw},10`}
                            fill={`#${csg.colorHex}`}
                            stroke="#0F172A"
                            strokeWidth="0.6"
                          />
                        </g>
                      )}

                      {/* Angled Solid Casing / Liner Shoes at shoeDepthFt */}
                      <g
                        transform={`translate(${shoePt.sx.toFixed(2)}, ${shoePt.sy.toFixed(
                          2
                        )}) rotate(${shoePt.angleDeg.toFixed(2)})`}
                      >
                        <polygon
                          points={`${-hw},0 ${-hw - 7},0 ${-hw},-9`}
                          fill={`#${csg.colorHex}`}
                        />
                        <polygon
                          points={`${hw},0 ${hw + 7},0 ${hw},-9`}
                          fill={`#${csg.colorHex}`}
                        />
                      </g>
                    </g>
                  );
                })}

                {/* 3. CURVED OPEN HOLE SECTION(S) BELOW PRODUCTION SHOE (or full wellbore if 0 casings) */}
                {(() => {
                  const exposedOpenHoles = computed.openHoles
                    .filter((oh) => oh.bottomDepthFt > oh.topDepthFt)
                    .sort((a, b) => a.topDepthFt - b.topDepthFt)
                    .map((oh) => {
                      const effTop = sortedCasings.length > 0 ? Math.max(oh.topDepthFt, prodShoeMd) : oh.topDepthFt;
                      return {
                        oh,
                        effTop,
                        effBot: oh.bottomDepthFt,
                        ohW: computeOpenHoleHalfWidth(
                          oh.size,
                          sortedCasings,
                          casingHalfWidths,
                          oh.topDepthFt,
                          oh.bottomDepthFt,
                          prodHalfW
                        ),
                      };
                    })
                    .filter((s) => s.effBot > s.effTop + 5);

                  if (exposedOpenHoles.length > 0) {
                    return (
                      <g>
                        {exposedOpenHoles.map((sec, idx) => {
                          const ohPts = toScreenPts(
                            sampleTrajectoryRange(trajectory, sec.effTop, sec.effBot, 80)
                          );
                          if (ohPts.length < 2) return null;
                          const prevSec = idx > 0 ? exposedOpenHoles[idx - 1] : null;
                          const topPt = ohPts[0];
                          const botPt = ohPts[ohPts.length - 1];
                          const isDeepest = idx === exposedOpenHoles.length - 1;
                          return (
                            <g key={`dev-oh-${sec.oh.id}`}>
                              {prevSec &&
                                Math.abs(prevSec.ohW - sec.ohW) > 0.8 &&
                                Math.abs(sec.effTop - prevSec.effBot) < 12 && (
                                  <g
                                    transform={`translate(${topPt.sx.toFixed(2)}, ${topPt.sy.toFixed(
                                      2
                                    )}) rotate(${topPt.angleDeg.toFixed(2)})`}
                                  >
                                    <line
                                      x1={-Math.max(prevSec.ohW, sec.ohW)}
                                      y1="0"
                                      x2={-Math.min(prevSec.ohW, sec.ohW)}
                                      y2="0"
                                      stroke="#334155"
                                      strokeWidth="1.8"
                                    />
                                    <line
                                      x1={Math.min(prevSec.ohW, sec.ohW)}
                                      y1="0"
                                      x2={Math.max(prevSec.ohW, sec.ohW)}
                                      y2="0"
                                      stroke="#334155"
                                      strokeWidth="1.8"
                                    />
                                  </g>
                                )}
                              <path
                                d={buildOffsetPath(ohPts, -sec.ohW)}
                                fill="none"
                                stroke="#475569"
                                strokeWidth="1.5"
                                strokeDasharray="5,4"
                              />
                              <path
                                d={buildOffsetPath(ohPts, sec.ohW)}
                                fill="none"
                                stroke="#475569"
                                strokeWidth="1.5"
                                strokeDasharray="5,4"
                              />
                              {isDeepest && (
                                <g
                                  transform={`translate(${botPt.sx.toFixed(2)}, ${botPt.sy.toFixed(
                                    2
                                  )}) rotate(${botPt.angleDeg.toFixed(2)})`}
                                >
                                  <line
                                    x1={-(sec.ohW + 5)}
                                    y1="0"
                                    x2={sec.ohW + 5}
                                    y2="0"
                                    stroke="#0F172A"
                                    strokeWidth="2.6"
                                  />
                                </g>
                              )}
                            </g>
                          );
                        })}
                      </g>
                    );
                  }

                  if (maxMd <= prodShoeMd + 20) return null;
                  const ohPts = toScreenPts(
                    sampleTrajectoryRange(trajectory, prodShoeMd, maxMd, 90)
                  );
                  if (ohPts.length < 2) return null;
                  const ohW = computeOpenHoleHalfWidth(
                    computed.header.openHoleSizeIn ?? '8 1/2"',
                    sortedCasings,
                    casingHalfWidths,
                    prodShoeMd,
                    maxMd,
                    prodHalfW
                  );
                  const tdPt = ohPts[ohPts.length - 1];
                  return (
                    <g>
                      <path
                        d={buildOffsetPath(ohPts, -ohW)}
                        fill="none"
                        stroke="#475569"
                        strokeWidth="1.5"
                        strokeDasharray="5,4"
                      />
                      <path
                        d={buildOffsetPath(ohPts, ohW)}
                        fill="none"
                        stroke="#475569"
                        strokeWidth="1.5"
                        strokeDasharray="5,4"
                      />
                      {/* Perpendicular TD Datum Bar */}
                      <g
                        transform={`translate(${tdPt.sx.toFixed(2)}, ${tdPt.sy.toFixed(
                          2
                        )}) rotate(${tdPt.angleDeg.toFixed(2)})`}
                      >
                        <line
                          x1={-(ohW + 5)}
                          y1="0"
                          x2={ohW + 5}
                          y2="0"
                          stroke="#0F172A"
                          strokeWidth="2.6"
                        />
                      </g>
                    </g>
                  );
                })()}

                {/* 4. CURVED BARRIERS & PLUGS (Parent Hole — strictly below Whipstock base when below window!) */}
                {computed.barriers
                  .filter((bar) => !(isItemOnSidetrack(bar.branch, sidetrack) && activeStTraj))
                  .map((bar) => {
                  const effTopMd = resolveParentBarrierMd(bar.topDepthFt, bar.cementCapFt ?? 0);
                  const barBoreHw = getDevBoreHwAtMd(effTopMd);
                  const plugHw = Math.max(6, barBoreHw - 1.2);
                  if (bar.kind === 'cement_plug') {
                    const effBotMd = Math.max(effTopMd + 30, bar.bottomDepthFt);
                    const bPts = toScreenPts(
                      sampleTrajectoryRange(trajectory, effTopMd, effBotMd, 40)
                    );
                    if (bPts.length < 2) return null;
                    return (
                      <polygon
                        key={`dev-bar-${bar.id}`}
                        points={buildVariableRibbonPolygon(
                          bPts,
                          (p) => -Math.max(6, getDevBoreHwAtMd(p.mdFt) - 1.2),
                          (p) => Math.max(6, getDevBoreHwAtMd(p.mdFt) - 1.2)
                        )}
                        fill="url(#dev-plug-hatch)"
                        stroke="#0F172A"
                        strokeWidth="1.2"
                      />
                    );
                  }

                  const bpPt = sampleScreenAtMd(effTopMd);
                  const capFt = bar.cementCapFt ?? 0;
                  const tbgAtPlug =
                    bar.kind === 'tubing_plug'
                      ? computed.tubing.find(
                          (t) =>
                            t.kind !== 'datum' &&
                            t.kind !== 'hanger' &&
                            bar.topDepthFt >= t.topDepthFt - 0.5 &&
                            bar.topDepthFt <= t.bottomDepthFt + 0.5
                        )
                      : undefined;
                  const tPlugHw = tbgAtPlug
                    ? Math.max(
                        2.6,
                        Math.min(
                          barBoreHw - 2.5,
                          pipeHalfWidthSvg(getComponentOdInches(tbgAtPlug), 30) * 0.54
                        )
                      )
                    : Math.min(4, Math.max(2.6, barBoreHw - 2.5));
                  return (
                    <g key={`dev-bar-${bar.id}`}>
                      {/* Optional dump-bailed cement cap above Bridge Plug (stays strictly below whipstock base!) */}
                      {bar.kind === 'bridge_plug' && capFt > 0 && (
                        (() => {
                          const capFloorMd =
                            devStGeom && bar.topDepthFt >= devStGeom.winTopMd - 1
                              ? devStGeom.whipBaseMd + 6
                              : 0;
                          const capStartMd = Math.max(capFloorMd, effTopMd - Math.max(capFt, 50));
                          const capPts = toScreenPts(
                            sampleTrajectoryRange(trajectory, capStartMd, effTopMd, 25)
                          );
                          if (capPts.length < 2) return null;
                          return (
                            <polygon
                              points={buildVariableRibbonPolygon(
                                capPts,
                                (p) => -Math.max(6, getDevBoreHwAtMd(p.mdFt) - 1.2),
                                (p) => Math.max(6, getDevBoreHwAtMd(p.mdFt) - 1.2)
                              )}
                              fill="url(#dev-plug-hatch)"
                              stroke="#475569"
                              strokeWidth="0.9"
                            />
                          );
                        })()
                      )}

                      <g
                        transform={`translate(${bpPt.sx.toFixed(2)}, ${bpPt.sy.toFixed(
                          2
                        )}) rotate(${bpPt.angleDeg.toFixed(2)})`}
                      >
                        {bar.kind === 'bridge_plug' && (
                          <>
                            <rect
                              x={-plugHw}
                              y="-5"
                              width={plugHw * 2}
                              height="10"
                              fill="#1E293B"
                              stroke="#0F172A"
                              strokeWidth="1"
                            />
                            {/* Dual elastomer packing elements + X bridge lines */}
                            <line x1={-plugHw} y1="-5" x2={plugHw} y2="5" stroke="#94A3B8" strokeWidth="1" />
                            <line x1={plugHw} y1="-5" x2={-plugHw} y2="5" stroke="#94A3B8" strokeWidth="1" />
                            <rect x={-barBoreHw - 0.5} y="-4" width="3" height="8" fill="#0F172A" />
                            <rect x={barBoreHw - 2.5} y="-4" width="3" height="8" fill="#0F172A" />
                          </>
                        )}
                        {bar.kind === 'cement_retainer' && (
                          <>
                            <rect
                              x={-plugHw}
                              y="-4.5"
                              width={plugHw * 2}
                              height="9"
                              fill="#475569"
                              stroke="#0F172A"
                              strokeWidth="1"
                            />
                            <circle cx="0" cy="0" r="2.5" fill="#F8FAFC" stroke="#0F172A" strokeWidth="0.8" />
                          </>
                        )}
                        {bar.kind === 'tubing_plug' && (
                          <rect
                            x={-tPlugHw}
                            y="-4"
                            width={tPlugHw * 2}
                            height="8"
                            rx="1"
                            fill="#334155"
                            stroke="#0F172A"
                            strokeWidth="0.9"
                          />
                        )}
                      </g>
                    </g>
                  );
                })}

                {/* 5. CURVED PERFORATION TRIANGLES (Parent Hole — ST perfs render on Sidetrack branch below) */}
                {computed.perforations
                  .filter((perf) => !(isItemOnSidetrack(perf.branch, sidetrack) && activeStTraj))
                  .map((perf) => {
                  const pal = getPerfStatusPalette(perf.status);
                  const count = 4;
                  const mds = Array.from({ length: count }, (_, i) =>
                    perf.fromFt + ((perf.toFt - perf.fromFt) * (i + 0.5)) / count
                  );
                  return (
                    <g key={`dev-pjets-${perf.id}`}>
                      {mds.map((m, idx) => {
                        const pt = sampleScreenAtMd(m);
                        const pfHw = getDevBoreHwAtMd(m);
                        const jetLen = Math.max(6.5, Math.min(10.5, pfHw * 0.42));
                        return (
                          <g
                            key={`${perf.id}-j-${idx}`}
                            transform={`translate(${pt.sx.toFixed(2)}, ${pt.sy.toFixed(
                              2
                            )}) rotate(${pt.angleDeg.toFixed(2)})`}
                          >
                            {/* Left jet */}
                            <polygon
                              points={`${-pfHw},-2.6 ${-pfHw - jetLen},0 ${-pfHw},2.6`}
                              fill={
                                pal.isCemented
                                  ? 'url(#dev-perf-cement-hatch)'
                                  : pal.isProposed
                                  ? '#FEF3C7'
                                  : `#${pal.primaryHex}`
                              }
                              stroke={`#${pal.darkTextHex}`}
                              strokeWidth="0.65"
                              strokeDasharray={pal.isProposed ? '2,1' : undefined}
                            />
                            {/* Right jet */}
                            <polygon
                              points={`${pfHw},-2.6 ${pfHw + jetLen},0 ${pfHw},2.6`}
                              fill={
                                pal.isCemented
                                  ? 'url(#dev-perf-cement-hatch)'
                                  : pal.isProposed
                                  ? '#FEF3C7'
                                  : `#${pal.primaryHex}`
                              }
                              stroke={`#${pal.darkTextHex}`}
                              strokeWidth="0.65"
                              strokeDasharray={pal.isProposed ? '2,1' : undefined}
                            />
                          </g>
                        );
                      })}
                    </g>
                  );
                })}

                {/* 5.5 SIDETRACK (ST) BRANCH: Rendered BEFORE tubing/tools so ST completion renders cleanly in foreground inside ST casings! */}
                {sidetrack && activeStTraj && devStGeom && (() => {
                  const {
                    winTopMd,
                    winBotMd,
                    whipBaseMd,
                    winHw,
                    stOpenHw,
                    stSortedCasings,
                    stCasingHws,
                    getStBoreHwAtMd,
                  } = devStGeom;
                  const winPt = sampleScreenAtMd(winTopMd);
                  const abndPts =
                    sidetrack.abandonParentBelowWindow && maxMd > whipBaseMd + 10
                      ? toScreenPts(sampleTrajectoryRange(trajectory, whipBaseMd, maxMd, 80))
                      : [];
                  const stOpenPts = toScreenPts(
                    sampleTrajectoryRange(activeStTraj, winTopMd, stMaxMd, 100)
                  );
                  const stTdPt = stOpenPts[stOpenPts.length - 1];

                  const stMidSample = stOpenPts[Math.min(stOpenPts.length - 1, Math.max(1, Math.round(stOpenPts.length * 0.45)))];
                  const exitDot = stMidSample
                    ? (stMidSample.sx - winPt.sx) * winPt.nx + (stMidSample.sy - winPt.sy) * winPt.ny
                    : 1;
                  const exitSign = exitDot >= 0 ? 1 : -1;

                  const winSpanMd = Math.max(winBotMd - winTopMd, Math.max(35, (maxMd - winTopMd) * 0.035));
                  const winCutPts = toScreenPts(
                    sampleTrajectoryRange(trajectory, winTopMd, Math.min(maxMd, winTopMd + winSpanMd), 14)
                  );

                  const parentPlugsBelow = computed.barriers
                    .filter((b) => !isItemOnSidetrack(b.branch, sidetrack) && b.topDepthFt >= winTopMd - 1)
                    .sort((a, b) => a.topDepthFt - b.topDepthFt);
                  const firstParentPlugMd = parentPlugsBelow[0]
                    ? resolveParentBarrierMd(parentPlugsBelow[0].topDepthFt, parentPlugsBelow[0].cementCapFt ?? 0)
                    : undefined;
                  const breakMd =
                    sidetrack.abandonParentBelowWindow && maxMd > whipBaseMd + 45
                      ? firstParentPlugMd && firstParentPlugMd > whipBaseMd + 40
                        ? (whipBaseMd + firstParentPlugMd) * 0.5
                        : !firstParentPlugMd
                        ? Math.min(maxMd - 30, whipBaseMd + Math.max(70, (maxMd - whipBaseMd) * 0.25))
                        : null
                      : null;
                  const breakPt = breakMd !== null ? sampleScreenAtMd(breakMd) : null;
                  const breakHw = breakMd !== null ? getDevBoreHwAtMd(breakMd) : winHw;

                  const stPerfs = computed.perforations.filter((p) =>
                    isItemOnSidetrack(p.branch, sidetrack)
                  );
                  const stBarriers = computed.barriers.filter((b) =>
                    isItemOnSidetrack(b.branch, sidetrack)
                  );

                  const whipPt = sampleScreenAtMd(Math.min(maxMd, (winTopMd + whipBaseMd) * 0.52));
                  const kickPlugPts = toScreenPts(
                    sampleTrajectoryRange(
                      trajectory,
                      sidetrack.method === 'section_mill'
                        ? Math.min(maxMd, winTopMd + winSpanMd * 0.78)
                        : winTopMd + 4,
                      Math.min(maxMd, whipBaseMd),
                      22
                    )
                  );

                  return (
                    <g>
                      {/* Subtle dimmed mask on abandoned parent hole below whipstock/kick-off base */}
                      {abndPts.length >= 2 && (
                        <polygon
                          points={buildVariableRibbonPolygon(
                            abndPts,
                            (p) => -(getDevBoreHwAtMd(p.mdFt) + 7),
                            (p) => getDevBoreHwAtMd(p.mdFt) + 7
                          )}
                          fill="#F1F5F9"
                          fillOpacity="0.48"
                        />
                      )}

                      {/* Method-Specific Milled Cutout on Parent Casing Wall(s) */}
                      {winCutPts.length >= 2 && sidetrack.method === 'whipstock_window' && (
                        <polygon
                          points={buildRibbonPolygon(
                            winCutPts,
                            exitSign > 0 ? winHw - 1.4 : -(winHw + 6.5),
                            exitSign > 0 ? winHw + 6.5 : -(winHw - 1.4)
                          )}
                          fill="#FFFFFF"
                        />
                      )}
                      {winCutPts.length >= 2 && sidetrack.method === 'section_mill' && (
                        <g>
                          <polygon
                            points={buildRibbonPolygon(winCutPts, -(winHw + 6.5), winHw + 6.5)}
                            fill="#FFFFFF"
                          />
                          {[winCutPts[0], winCutPts[winCutPts.length - 1]].map((edgePt, eIdx) => (
                            <g
                              key={`sm-stub-${eIdx}`}
                              transform={`translate(${edgePt.sx.toFixed(2)}, ${edgePt.sy.toFixed(2)}) rotate(${edgePt.angleDeg.toFixed(2)})`}
                            >
                              <line x1={-(winHw + 4)} y1="0" x2={-(winHw - 3)} y2="0" stroke="#0F172A" strokeWidth="1.5" />
                              <line x1={winHw - 3} y1="0" x2={winHw + 4} y2="0" stroke="#0F172A" strokeWidth="1.5" />
                            </g>
                          ))}
                        </g>
                      )}

                      {/* Double-Line Architectural Break (//) on abandoned parent casing strictly below whipstock base */}
                      {breakPt && (
                        <g
                          transform={`translate(${breakPt.sx.toFixed(2)}, ${breakPt.sy.toFixed(
                            2
                          )}) rotate(${breakPt.angleDeg.toFixed(2)})`}
                        >
                          <polygon
                            points={`${-(breakHw + 8)},-3.5 ${breakHw + 8},-1.0 ${breakHw + 8},3.5 ${-(breakHw + 8)},1.0`}
                            fill="#FFFFFF"
                          />
                          <line x1={-(breakHw + 8)} y1="-3.5" x2={breakHw + 8} y2="-1.0" stroke="#0F172A" strokeWidth="1.2" />
                          <line x1={-(breakHw + 8)} y1="1.0" x2={breakHw + 8} y2="3.5" stroke="#0F172A" strokeWidth="1.2" />
                        </g>
                      )}

                      {/* Sidetrack Open Hole (Proportional Borehole along exact Minimum Curvature Survey) */}
                      {stOpenPts.length >= 2 && (
                        <g>
                          <polygon points={buildRibbonPolygon(stOpenPts, -stOpenHw, stOpenHw)} fill="#FFFFFF" />
                          <polygon points={buildRibbonPolygon(stOpenPts, -stOpenHw, stOpenHw)} fill="#ECFEFF" fillOpacity="0.45" />
                          <path d={buildOffsetPath(stOpenPts, -stOpenHw)} fill="none" stroke="#0F766E" strokeWidth="1.5" strokeDasharray="4,3" />
                          <path d={buildOffsetPath(stOpenPts, stOpenHw)} fill="none" stroke="#0F766E" strokeWidth="1.5" strokeDasharray="4,3" />
                        </g>
                      )}

                      {/* Method-Specific Kick-Off Geometry: Whipstock Ramp + Anchor Foot OR Kick-Off Cement Plug */}
                      {sidetrack.method === 'whipstock_window' && (
                        <g
                          transform={`translate(${whipPt.sx.toFixed(2)}, ${whipPt.sy.toFixed(
                            2
                          )}) rotate(${whipPt.angleDeg.toFixed(2)})`}
                        >
                          <path
                            d={
                              exitSign > 0
                                ? `M ${(-winHw + 1.6).toFixed(1)} -12 Q ${(-winHw * 0.15).toFixed(1)} 1 ${(winHw - 1.6).toFixed(1)} 7 L ${(winHw - 1.6).toFixed(1)} 12 L ${(-winHw + 1.6).toFixed(1)} 12 Z`
                                : `M ${(winHw - 1.6).toFixed(1)} -12 Q ${(winHw * 0.15).toFixed(1)} 1 ${(-winHw + 1.6).toFixed(1)} 7 L ${(-winHw + 1.6).toFixed(1)} 12 L ${(winHw - 1.6).toFixed(1)} 12 Z`
                            }
                            fill="url(#dev-whip-metal)"
                            stroke="#0F172A"
                            strokeWidth="1.0"
                            strokeLinejoin="round"
                          />
                          <rect
                            x={-winHw + 1.2}
                            y="12"
                            width={(winHw - 1.2) * 2}
                            height="5"
                            rx="0.7"
                            fill="#1E293B"
                            stroke="#0F172A"
                            strokeWidth="0.9"
                          />
                        </g>
                      )}

                      {(sidetrack.method === 'section_mill' ||
                        sidetrack.method === 'open_hole_sidetrack') &&
                        kickPlugPts.length >= 2 && (
                          <polygon
                            points={buildVariableRibbonPolygon(
                              kickPlugPts,
                              (p) => -Math.max(5.5, getDevBoreHwAtMd(p.mdFt) - 1.2),
                              (p) => Math.max(5.5, getDevBoreHwAtMd(p.mdFt) - 1.2)
                            )}
                            fill="url(#dev-plug-hatch)"
                            stroke="#0F172A"
                            strokeWidth="1.1"
                          />
                        )}

                      {/* Sidetrack Casing & Liner Strings: Proportional widths, true Liner Lap + Hanger, Full Tie-Back from Surface */}
                      {stSortedCasings.map((csg, idx) => {
                        const hw = stCasingHws[idx];
                        const cTopMd = csg.isLiner ? csg.topDepthFt ?? winTopMd : 0;
                        const cShoeMd = Math.max(winBotMd + 20, csg.shoeDepthFt);
                        const cPts = sampleBranchRange(cTopMd, cShoeMd, 110, true);
                        if (cPts.length < 2) return null;
                        const cShoePt = cPts[cPts.length - 1];
                        const cmtThk = Math.min(3.2, Math.max(1.6, (stOpenHw - hw) * 0.72 + 1.3));
                        const hasParentLap = csg.isLiner && cTopMd < winTopMd;
                        const tolPt = hasParentLap ? sampleScreenAtMd(cTopMd) : null;
                        const lapParentHw = hasParentLap ? getDevBoreHwAtMd(cTopMd) : winHw;

                        return (
                          <g key={`dev-st-csg-${csg.id}`}>
                            <polygon points={buildRibbonPolygon(cPts, -(hw + cmtThk), -hw)} fill="url(#dev-cement-hatch)" stroke="#94A3B8" strokeWidth="0.35" />
                            <polygon points={buildRibbonPolygon(cPts, hw, hw + cmtThk)} fill="url(#dev-cement-hatch)" stroke="#94A3B8" strokeWidth="0.35" />
                            <polygon points={buildRibbonPolygon(cPts, -hw, hw)} fill="#FFFFFF" />
                            <path d={buildOffsetPath(cPts, -hw)} fill="none" stroke={`#${csg.colorHex}`} strokeWidth="2.3" strokeLinecap="round" />
                            <path d={buildOffsetPath(cPts, hw)} fill="none" stroke={`#${csg.colorHex}`} strokeWidth="2.3" strokeLinecap="round" />
                            {hasParentLap && tolPt && (
                              <g
                                transform={`translate(${tolPt.sx.toFixed(2)}, ${tolPt.sy.toFixed(
                                  2
                                )}) rotate(${tolPt.angleDeg.toFixed(2)})`}
                              >
                                <polygon
                                  points={`${-hw - 0.4},-1 ${-Math.min(lapParentHw - 0.8, hw + 5.2)},3 ${-hw - 0.4},7`}
                                  fill={`#${csg.colorHex}`}
                                  stroke="#0F172A"
                                  strokeWidth="0.65"
                                />
                                <polygon
                                  points={`${hw + 0.4},-1 ${Math.min(lapParentHw - 0.8, hw + 5.2)},3 ${hw + 0.4},7`}
                                  fill={`#${csg.colorHex}`}
                                  stroke="#0F172A"
                                  strokeWidth="0.65"
                                />
                                <line x1={-hw - 1.8} y1="0" x2={hw + 1.8} y2="0" stroke={`#${csg.colorHex}`} strokeWidth="1.6" />
                              </g>
                            )}
                            <g
                              transform={`translate(${cShoePt.sx.toFixed(2)}, ${cShoePt.sy.toFixed(
                                2
                              )}) rotate(${cShoePt.angleDeg.toFixed(2)})`}
                            >
                              <polygon points={`${-hw},-7.5 ${-hw},0 ${-hw - 6},0`} fill={`#${csg.colorHex}`} />
                              <polygon points={`${hw},-7.5 ${hw},0 ${hw + 6},0`} fill={`#${csg.colorHex}`} />
                            </g>
                          </g>
                        );
                      })}

                      {/* Sidetrack Curved Perforations */}
                      {stPerfs.map((perf) => {
                        const pal = getPerfStatusPalette(perf.status);
                        const shotCount = 4;
                        const mds = Array.from({ length: shotCount }, (_, i) =>
                          perf.fromFt + ((perf.toFt - perf.fromFt) * (i + 0.5)) / shotCount
                        );
                        const midPt = sampleScreenOnTraj(
                          activeStTraj,
                          (perf.fromFt + perf.toFt) / 2,
                          stMaxMd
                        );
                        const midHw = getStBoreHwAtMd((perf.fromFt + perf.toFt) / 2);
                        const badgeOff = midHw + 16;
                        return (
                          <g key={`dev-st-perf-${perf.id}`}>
                            {mds.map((m, idx) => {
                              const pt = sampleScreenOnTraj(activeStTraj, m, stMaxMd);
                              const pfHw = getStBoreHwAtMd(m);
                              const jetLen = Math.max(7.5, Math.min(11.5, pfHw * 0.95));
                              return (
                                <g
                                  key={`${perf.id}-stj-${idx}`}
                                  transform={`translate(${pt.sx.toFixed(2)}, ${pt.sy.toFixed(
                                    2
                                  )}) rotate(${pt.angleDeg.toFixed(2)})`}
                                >
                                  <polygon
                                    points={`${-pfHw},-2.8 ${-pfHw - jetLen},0 ${-pfHw},2.8`}
                                    fill={
                                      pal.isCemented
                                        ? 'url(#dev-perf-cement-hatch)'
                                        : pal.isProposed
                                        ? '#FEF3C7'
                                        : `#${pal.primaryHex}`
                                    }
                                    stroke={`#${pal.darkTextHex}`}
                                    strokeWidth="0.7"
                                    strokeDasharray={pal.isProposed ? '2,1' : undefined}
                                  />
                                  <polygon
                                    points={`${pfHw},-2.8 ${pfHw + jetLen},0 ${pfHw},2.8`}
                                    fill={
                                      pal.isCemented
                                        ? 'url(#dev-perf-cement-hatch)'
                                        : pal.isProposed
                                        ? '#FEF3C7'
                                        : `#${pal.primaryHex}`
                                    }
                                    stroke={`#${pal.darkTextHex}`}
                                    strokeWidth="0.7"
                                    strokeDasharray={pal.isProposed ? '2,1' : undefined}
                                  />
                                </g>
                              );
                            })}
                            <text
                              x={(midPt.sx + midPt.nx * badgeOff).toFixed(1)}
                              y={(midPt.sy + midPt.ny * badgeOff + 3).toFixed(1)}
                              textAnchor="middle"
                              fontSize="9.5"
                              fontWeight="800"
                              fill={`#${pal.darkTextHex}`}
                              fontFamily="monospace"
                            >
                              {perf.code}
                            </text>
                          </g>
                        );
                      })}

                      {/* Sidetrack Tangent-Aligned Barriers / Plugs */}
                      {stBarriers.map((bar) => {
                        const barHw = getStBoreHwAtMd(bar.topDepthFt);
                        const plugHw = Math.max(4.5, barHw - 1.0);
                        if (bar.kind === 'cement_plug') {
                          const bPts = toScreenPts(
                            sampleTrajectoryRange(
                              activeStTraj,
                              bar.topDepthFt,
                              Math.max(bar.topDepthFt + 30, bar.bottomDepthFt),
                              40
                            )
                          );
                          if (bPts.length < 2) return null;
                          return (
                            <polygon
                              key={`dev-st-bar-${bar.id}`}
                              points={buildVariableRibbonPolygon(
                                bPts,
                                (p) => -Math.max(4.5, getStBoreHwAtMd(p.mdFt) - 1.0),
                                (p) => Math.max(4.5, getStBoreHwAtMd(p.mdFt) - 1.0)
                              )}
                              fill="url(#dev-plug-hatch)"
                              stroke="#0F172A"
                              strokeWidth="1.2"
                            />
                          );
                        }
                        const bpPt = sampleScreenOnTraj(activeStTraj, bar.topDepthFt, stMaxMd);
                        const capFt = bar.cementCapFt ?? 0;
                        return (
                          <g key={`dev-st-bar-${bar.id}`}>
                            {bar.kind === 'bridge_plug' && capFt > 0 && (() => {
                              const capPts = toScreenPts(
                                sampleTrajectoryRange(
                                  activeStTraj,
                                  Math.max(winTopMd, bar.topDepthFt - Math.max(capFt, 45)),
                                  bar.topDepthFt,
                                  20
                                )
                              );
                              if (capPts.length < 2) return null;
                              return (
                                <polygon
                                  points={buildVariableRibbonPolygon(
                                    capPts,
                                    (p) => -Math.max(4.5, getStBoreHwAtMd(p.mdFt) - 1.0),
                                    (p) => Math.max(4.5, getStBoreHwAtMd(p.mdFt) - 1.0)
                                  )}
                                  fill="url(#dev-plug-hatch)"
                                  stroke="#475569"
                                  strokeWidth="0.9"
                                />
                              );
                            })()}
                            <g
                              transform={`translate(${bpPt.sx.toFixed(2)}, ${bpPt.sy.toFixed(
                                2
                              )}) rotate(${bpPt.angleDeg.toFixed(2)})`}
                            >
                              {bar.kind === 'bridge_plug' ? (
                                <>
                                  <rect x={-plugHw} y="-7" width={plugHw * 2} height="14" rx="1.2" fill="url(#dev-bp-metal)" stroke="#0F172A" strokeWidth="1.15" />
                                  <rect x={-plugHw - 0.4} y="-7" width={plugHw * 2 + 0.8} height="4.2" rx="0.8" fill="#0F172A" />
                                </>
                              ) : (
                                <rect x={-plugHw} y="-4.5" width={plugHw * 2} height="9" rx="1" fill="#475569" stroke="#0F172A" strokeWidth="1" />
                              )}
                            </g>
                          </g>
                        );
                      })}

                      {/* Inline T.O.W Label right beside Window Cutout */}
                      <text
                        x={(winPt.sx + winPt.nx * exitSign * (winHw + 14)).toFixed(1)}
                        y={(winPt.sy + winPt.ny * exitSign * (winHw + 14) - 4).toFixed(1)}
                        textAnchor={exitSign > 0 ? 'start' : 'end'}
                        fontSize="8.2"
                        fontWeight="800"
                        fill="#0F172A"
                        fontFamily="monospace"
                      >
                        T.O.W @{Math.round(winTopMd).toLocaleString()}&apos;
                      </text>

                      {/* ST TD Bar (±(boreHw + 5)) */}
                      {stTdPt && (() => {
                        const stTdHw = getStBoreHwAtMd(stMaxMd);
                        return (
                          <g
                            transform={`translate(${stTdPt.sx.toFixed(2)}, ${stTdPt.sy.toFixed(
                              2
                            )}) rotate(${stTdPt.angleDeg.toFixed(2)})`}
                          >
                            <line x1={-(stTdHw + 5)} y1={0} x2={stTdHw + 5} y2={0} stroke="#0F766E" strokeWidth="2.4" />
                          </g>
                        );
                      })()}
                    </g>
                  );
                })()}

                {/* 6. CURVED PROPORTIONAL-OD TUBING SEGMENTS + CONDUITS (Routes into ST-1 when completionBranch='sidetrack') */}
                {computed.eotFt > tubingTopMd &&
                  (() => {
                    const devPipeHw = (odIn: number, boreHw: number) =>
                      Math.min(Math.max(2.2, boreHw - 2.2), Math.max(2.1, pipeHalfWidthSvg(odIn, 30) * 0.56));
                    const tubingRows = computed.tubing.filter((r) => r.kind === 'tubing');
                    const tbgEndMd =
                      computed.espRow
                        ? computed.espRow.topDepthFt
                        : computed.eotFt;
                    const cablePts = sampleBranchRange(tubingTopMd, tbgEndMd, 75, routeCompletionToSt);
                    const mainPipeHw =
                      tubingRows.length > 0
                        ? devPipeHw(
                            getComponentOdInches(tubingRows[0]),
                            getCompletionBoreHwAtMd((tubingRows[0].topDepthFt + tubingRows[0].bottomDepthFt) / 2)
                          )
                        : 4.2;

                    return (
                      <g>
                        {tubingRows.map((tr) => {
                          const segHw = devPipeHw(
                            getComponentOdInches(tr),
                            getCompletionBoreHwAtMd((tr.topDepthFt + tr.bottomDepthFt) / 2)
                          );
                          const segPts = sampleBranchRange(
                            tr.topDepthFt,
                            Math.max(tr.topDepthFt + 15, tr.bottomDepthFt),
                            Math.max(12, Math.round((tr.lengthFt / Math.max(1, maxMd)) * 75)),
                            routeCompletionToSt
                          );
                          if (segPts.length < 2) return null;
                          return (
                            <g key={`dev-tbg-${tr.id}`}>
                              <polygon
                                points={buildRibbonPolygon(segPts, -segHw, segHw)}
                                fill="#E0F2FE"
                              />
                              <path
                                d={buildOffsetPath(segPts, -segHw)}
                                fill="none"
                                stroke={`#${tr.colorHex}`}
                                strokeWidth="1.25"
                              />
                              <path
                                d={buildOffsetPath(segPts, segHw)}
                                fill="none"
                                stroke={`#${tr.colorHex}`}
                                strokeWidth="1.25"
                              />
                            </g>
                          );
                        })}

                        {/* Armored ESP Power Cable */}
                        {hasEsp && cablePts.length >= 2 && (
                          <path
                            d={buildOffsetPath(cablePts, mainPipeHw + 2.4)}
                            fill="none"
                            stroke="#C2410C"
                            strokeWidth="1.6"
                          />
                        )}

                        {/* Sucker Rod / PCP Drive Rod String down center of curved tubing */}
                        {(hasSrp || hasPcp) &&
                          (() => {
                            const rodEnd = computed.srpRow
                              ? computed.srpRow.topDepthFt
                              : computed.pumpSpecsSrp
                              ? computed.pumpSpecsSrp.targetPsn.topDepthFt
                              : computed.pcpRow
                              ? computed.pcpRow.topDepthFt
                              : tbgEndMd;
                            const rodPts = sampleBranchRange(0, rodEnd, 75, routeCompletionToSt);
                            return (
                              <path
                                d={buildOffsetPath(rodPts, 0)}
                                fill="none"
                                stroke={hasSrp ? '#5B21B6' : '#0F766E'}
                                strokeWidth="1.9"
                              />
                            );
                          })()}

                        {/* SSSV Hydraulic Control Line */}
                        {sssvRow &&
                          (() => {
                            const clPts = sampleBranchRange(0, sssvRow.topDepthFt, 60, routeCompletionToSt);
                            return (
                              <path
                                d={buildOffsetPath(clPts, -(mainPipeHw + 2.4))}
                                fill="none"
                                stroke="#DC2626"
                                strokeWidth="1.2"
                                strokeDasharray="3,2"
                              />
                            );
                          })()}
                      </g>
                    );
                  })()}

                {/* 7. ROTATED PROPORTIONAL-OD DOWNHOLE TOOLS & PUMPS ALONG CURVED BOREHOLE (Routes into ST-1 when enabled) */}
                {computed.tubing.map((row, rowIdx) => {
                  if (row.kind === 'datum' || row.kind === 'hanger' || row.kind === 'tubing') {
                    return null;
                  }
                  const midMd = (row.topDepthFt + row.bottomDepthFt) / 2;
                  const pt = sampleCompletionAtMd(midMd);
                  const localBoreHw = getCompletionBoreHwAtMd(midMd);
                  const odIn = getComponentOdInches(row);
                  const tHw = Math.min(
                    Math.max(4.0, localBoreHw - 1.3),
                    Math.max(4.0, toolHalfWidthSvg(odIn, row.kind, 30) * 0.65)
                  );
                  const pHw = Math.min(
                    Math.max(2.3, localBoreHw - 2.2),
                    Math.max(2.3, pipeHalfWidthSvg(odIn, 30) * 0.56)
                  );
                  // Adjacent pipe widths for tapered crossover rendering
                  const prevPipe = [...computed.tubing.slice(0, rowIdx)]
                    .reverse()
                    .find((r) => r.kind === 'tubing' || r.kind === 'pup_joint');
                  const nextPipe = computed.tubing
                    .slice(rowIdx + 1)
                    .find((r) => r.kind === 'tubing' || r.kind === 'pup_joint');
                  const upHw = prevPipe
                    ? Math.min(Math.max(3.2, localBoreHw - 2.2), Math.max(3.2, pipeHalfWidthSvg(getComponentOdInches(prevPipe), 30) * 0.62))
                    : tHw;
                  const dnHw = nextPipe
                    ? Math.min(Math.max(3.2, localBoreHw - 2.2), Math.max(3.2, pipeHalfWidthSvg(getComponentOdInches(nextPipe), 30) * 0.62))
                    : Math.max(3.5, tHw * 0.72);

                  return (
                    <g
                      key={`dev-tool-${row.id}`}
                      transform={`translate(${pt.sx.toFixed(2)}, ${pt.sy.toFixed(
                        2
                      )}) rotate(${pt.angleDeg.toFixed(2)})`}
                    >
                      {row.kind === 'esp' && (
                        <>
                          <rect x={-tHw} y="-20" width={tHw * 2} height="16" rx="1.5" fill="#2563EB" stroke="#0F172A" strokeWidth="0.9" />
                          <rect x={-tHw} y="-4" width={tHw * 2} height="6" fill="#E2E8F0" stroke="#0F172A" strokeWidth="0.8" />
                          <rect x={-tHw} y="2" width={tHw * 2} height="6" fill="#334155" stroke="#0F172A" strokeWidth="0.8" />
                          <rect x={-tHw} y="8" width={tHw * 2} height="13" rx="3" fill="#1E3A8A" stroke="#0F172A" strokeWidth="0.9" />
                          <text x="0" y="-9.5" textAnchor="middle" fontSize="6" fontWeight="700" fill="#FFFFFF" fontFamily="sans-serif">
                            ESP
                          </text>
                        </>
                      )}

                      {row.kind === 'srp' && (
                        <>
                          <rect x={-tHw} y="-14" width={tHw * 2} height="28" rx="2" fill="#7C3AED" stroke="#0F172A" strokeWidth="0.9" />
                          {row.seatedPsnId && (row.srpSeatMode ?? 'bottom_hold_down') === 'bottom_hold_down' && (
                            <polygon
                              points={`${-tHw + 1},11 ${tHw - 1},11 ${tHw * 0.72},16.5 ${-tHw * 0.72},16.5`}
                              fill="#F59E0B"
                              stroke="#78350F"
                              strokeWidth="0.8"
                            />
                          )}
                          {row.seatedPsnId && row.srpSeatMode === 'top_hold_down' && (
                            <polygon
                              points={`${-tHw * 0.72},-16.5 ${tHw * 0.72},-16.5 ${tHw - 1},-11 ${-tHw + 1},-11`}
                              fill="#F59E0B"
                              stroke="#78350F"
                              strokeWidth="0.8"
                            />
                          )}
                          <circle cx="0" cy="-6" r="2.2" fill="#FDE68A" />
                          <circle cx="0" cy="7" r="2.2" fill="#FDE68A" />
                          <text x="0" y="2.5" textAnchor="middle" fontSize="5.2" fontWeight="700" fill="#FFFFFF" fontFamily="sans-serif">
                            SRP
                          </text>
                        </>
                      )}

                      {row.kind === 'pcp' && (
                        <>
                          <rect x={-tHw} y="-14" width={tHw * 2} height="28" rx="2" fill="#0D9488" stroke="#0F172A" strokeWidth="0.9" />
                          <path d="M-3,-10 Q3,-6 -3,-2 Q3,2 -3,6 Q3,10 -3,12" fill="none" stroke="#CCFBF1" strokeWidth="1.2" />
                        </>
                      )}

                      {row.kind === 'psn' && (() => {
                        const psnSrpHere =
                          !computed.srpRow &&
                          computed.pumpSpecsSrp &&
                          computed.pumpSpecsSrp.targetPsn.id === row.id
                            ? computed.pumpSpecsSrp
                            : null;
                        // Slim scaled insert-pump proportions fitting cleanly inside tubing/PSN bore
                        const srpW = Math.max(3.4, Math.min(pHw - 0.3, tHw * 0.54));
                        const srpLenPx = psnSrpHere
                          ? Math.max(13, Math.min(22, psnSrpHere.pumpLengthFt * 0.72))
                          : 17;
                        const cupW = Math.min(tHw - 1, srpW + 1.4);
                        return (
                          <>
                            <rect x={-(tHw + 1.5)} y="-7.5" width={(tHw + 1.5) * 2} height="15" rx="2.5" fill="#FFFFFF" fillOpacity="0.95" />
                            <rect x={-tHw} y="-6.5" width={tHw * 2} height="13" rx="2" fill="#FDE68A" stroke="#B45309" strokeWidth="1.4" />
                            <text x="0" y="2.2" textAnchor="middle" fontSize="6" fontWeight="800" fill="#78350F" fontFamily="sans-serif">
                              PSN
                            </text>
                            {psnSrpHere && psnSrpHere.seatMode === 'bottom_hold_down' && (
                              <>
                                <rect x={-srpW} y={-(6.5 + srpLenPx)} width={srpW * 2} height={srpLenPx} rx="1.6" fill="#6D28D9" stroke="#1E1B4B" strokeWidth="0.85" />
                                <polygon
                                  points={`${-srpW},-9.2 ${srpW},-9.2 ${cupW},-5.8 ${-cupW},-5.8`}
                                  fill="#F59E0B"
                                  stroke="#78350F"
                                  strokeWidth="0.7"
                                />
                                <circle cx="0" cy={-(6.5 + srpLenPx * 0.74)} r="1.25" fill="#FDE68A" />
                                <circle cx="0" cy={-(6.5 + srpLenPx * 0.28)} r="1.25" fill="#FDE68A" />
                                <text x={-(Math.max(pHw, srpW) + 3)} y={-(6.5 + srpLenPx * 0.42)} textAnchor="end" fontSize="5.2" fontWeight="800" fill="#5B21B6" fontFamily="monospace">
                                  SRP
                                </text>
                              </>
                            )}
                            {psnSrpHere && psnSrpHere.seatMode === 'top_hold_down' && (
                              <>
                                <rect x={-srpW} y="6.5" width={srpW * 2} height={srpLenPx} rx="1.6" fill="#6D28D9" stroke="#1E1B4B" strokeWidth="0.85" />
                                <polygon
                                  points={`${-cupW},5.8 ${cupW},5.8 ${srpW},9.2 ${-srpW},9.2`}
                                  fill="#F59E0B"
                                  stroke="#78350F"
                                  strokeWidth="0.7"
                                />
                                <circle cx="0" cy={6.5 + srpLenPx * 0.28} r="1.25" fill="#FDE68A" />
                                <circle cx="0" cy={6.5 + srpLenPx * 0.76} r="1.25" fill="#FDE68A" />
                                <text x={-(Math.max(pHw, srpW) + 3)} y={6.5 + srpLenPx * 0.58} textAnchor="end" fontSize="5.2" fontWeight="800" fill="#5B21B6" fontFamily="monospace">
                                  SRP
                                </text>
                              </>
                            )}
                          </>
                        );
                      })()}

                      {row.kind === 'sssv' && (
                        <>
                          <rect x={-tHw} y="-7" width={tHw * 2} height="14" rx="1.5" fill="#FEE2E2" stroke="#DC2626" strokeWidth="1.1" />
                          <line x1={-tHw * 0.65} y1="4" x2={tHw * 0.65} y2="-4" stroke="#DC2626" strokeWidth="1.4" />
                          <circle cx={-tHw * 0.5} cy="4" r="1.4" fill="#DC2626" />
                        </>
                      )}

                      {row.kind === 'ssd' && (
                        <>
                          <rect
                            x={-tHw}
                            y="-7.5"
                            width={tHw * 2}
                            height="15"
                            rx="1"
                            fill={row.valveState === 'open' ? '#FFEDD5' : '#FED7AA'}
                            stroke="#EA580C"
                            strokeWidth="1.1"
                          />
                          {row.valveState === 'open' ? (
                            <>
                              <rect x={-tHw - 0.5} y="-3" width="3" height="6" fill="#FFFFFF" stroke="#EA580C" strokeWidth="0.6" />
                              <rect x={tHw - 2.5} y="-3" width="3" height="6" fill="#FFFFFF" stroke="#EA580C" strokeWidth="0.6" />
                            </>
                          ) : (
                            <line x1={-tHw * 0.65} y1="-5" x2={tHw * 0.65} y2="5" stroke="#9A3412" strokeWidth="1.2" />
                          )}
                        </>
                      )}

                      {row.kind === 'packer' && (() => {
                        const pkBoreHw = Math.min(localBoreHw - 3.5, Math.max(3.2, upHw));
                        const pkSideW = Math.max(2.8, localBoreHw - pkBoreHw - 0.5);
                        return (
                          <>
                            <rect x={-localBoreHw + 0.5} y="-6" width={pkSideW} height="12" fill="#1E293B" stroke="#0F172A" strokeWidth="0.9" />
                            <rect x={pkBoreHw} y="-6" width={pkSideW} height="12" fill="#1E293B" stroke="#0F172A" strokeWidth="0.9" />
                            <line x1={-localBoreHw + 0.5} y1="-6" x2={-pkBoreHw} y2="6" stroke="#94A3B8" strokeWidth="0.8" />
                            <line x1={pkBoreHw} y1="-6" x2={localBoreHw - 0.5} y2="6" stroke="#94A3B8" strokeWidth="0.8" />
                          </>
                        );
                      })()}

                      {row.kind === 'tac' && (() => {
                        const tacBoreHw = Math.min(localBoreHw - 3.5, Math.max(3.2, upHw));
                        return (
                          <>
                            <polygon points={`${-localBoreHw + 1},-4 ${-tacBoreHw},0 ${-localBoreHw + 1},4`} fill="#4F46E5" stroke="#0F172A" strokeWidth="0.7" />
                            <polygon points={`${localBoreHw - 1},-4 ${tacBoreHw},0 ${localBoreHw - 1},4`} fill="#4F46E5" stroke="#0F172A" strokeWidth="0.7" />
                          </>
                        );
                      })()}

                      {row.kind === 'glv' && (
                        <>
                          <rect x={-tHw * 0.8} y="-6" width={tHw * 1.9} height="12" rx="1.5" fill="#CFFAFE" stroke="#0891B2" strokeWidth="1" />
                          <path d={`M${Math.max(tHw * 1.1 + 3, localBoreHw - 1)},0 L${tHw * 1.1},0 M${tHw * 1.1 + 2.5},-2.5 L${tHw * 1.1},0 L${tHw * 1.1 + 2.5},2.5`} fill="none" stroke="#0891B2" strokeWidth="1.2" />
                        </>
                      )}

                      {row.kind === 'nipple' && (
                        <rect x={-tHw} y="-4.5" width={tHw * 2} height="9" rx="1" fill="#FEF3C7" stroke="#B45309" strokeWidth="1.1" />
                      )}

                      {row.kind === 'blast_joint' && (
                        <rect x={-tHw} y="-12" width={tHw * 2} height="24" fill="#334155" stroke="#0F172A" strokeWidth="0.9" />
                      )}

                      {row.kind === 'perf_sub' && (
                        <>
                          <rect x={-pHw} y="-10" width={pHw * 2} height="20" fill="#E0F2FE" stroke="#0369A1" strokeWidth="1" />
                          <circle cx="0" cy="-5" r="1.2" fill="#0369A1" />
                          <circle cx="0" cy="0" r="1.2" fill="#0369A1" />
                          <circle cx="0" cy="5" r="1.2" fill="#0369A1" />
                        </>
                      )}

                      {row.kind === 'wleg' && (
                        <polygon points={`${-pHw},-4 ${pHw},-4 ${pHw},2 ${-pHw},6`} fill="#475569" stroke="#0F172A" strokeWidth="0.9" />
                      )}

                      {row.kind === 'bull_plug' && (
                        <path d={`M ${-pHw},-4 L ${pHw},-4 L ${pHw},2 A ${pHw} 4 0 0 1 ${-pHw},2 Z`} fill="#334155" stroke="#0F172A" strokeWidth="0.9" />
                      )}

                      {row.kind === 'crossover' && (
                        <polygon
                          points={`${-(upHw + 1.2)},-5.5 ${upHw + 1.2},-5.5 ${dnHw + 1.2},5.5 ${-(dnHw + 1.2)},5.5`}
                          fill="#EDE9FE"
                          stroke="#6D28D9"
                          strokeWidth="1.2"
                        />
                      )}

                      {(row.kind === 'pup_joint' || row.kind === 'flow_coupling' || row.kind === 'mud_anchor' || row.kind === 'expansion_joint') && (
                        <rect
                          x={row.kind === 'flow_coupling' || row.kind === 'expansion_joint' ? -tHw : -pHw}
                          y="-8"
                          width={(row.kind === 'flow_coupling' || row.kind === 'expansion_joint' ? tHw : pHw) * 2}
                          height="16"
                          rx="1"
                          fill={
                            row.kind === 'flow_coupling'
                              ? '#1E40AF'
                              : row.kind === 'mud_anchor'
                              ? '#FEF3C7'
                              : row.kind === 'expansion_joint'
                              ? '#C7D2FE'
                              : '#DBEAFE'
                          }
                          stroke={
                            row.kind === 'mud_anchor'
                              ? '#78350F'
                              : row.kind === 'expansion_joint'
                              ? '#4338CA'
                              : '#0369A1'
                          }
                          strokeWidth="1"
                        />
                      )}

                      {(row.kind === 'check_valve' || row.kind === 'drain_sub' || row.kind === 'chem_inj') && (
                        <>
                          <rect
                            x={-tHw}
                            y="-5.5"
                            width={tHw * 2}
                            height="11"
                            rx="1.5"
                            fill={row.kind === 'chem_inj' ? '#D1FAE5' : row.kind === 'check_valve' ? '#CCFBF1' : '#E0F2FE'}
                            stroke={row.kind === 'chem_inj' ? '#059669' : row.kind === 'check_valve' ? '#0F766E' : '#0284C7'}
                            strokeWidth="1"
                          />
                          <circle cx="0" cy="0" r="2" fill={row.kind === 'chem_inj' ? '#059669' : '#0F766E'} />
                        </>
                      )}

                      {(row.kind === 'seal_assembly' || row.kind === 'on_off_tool' || row.kind === 'shear_sub' || row.kind === 'pdg' || row.kind === 'y_tool') && (
                        <rect
                          x={-tHw}
                          y="-6"
                          width={tHw * 2}
                          height="12"
                          rx="1.5"
                          fill={
                            row.kind === 'shear_sub'
                              ? '#FEE2E2'
                              : row.kind === 'y_tool'
                              ? '#DBEAFE'
                              : row.kind === 'pdg'
                              ? '#E0F2FE'
                              : '#E2E8F0'
                          }
                          stroke={
                            row.kind === 'shear_sub'
                              ? '#991B1B'
                              : row.kind === 'y_tool'
                              ? '#1D4ED8'
                              : row.kind === 'pdg'
                              ? '#0E7490'
                              : '#334155'
                          }
                          strokeWidth="1"
                        />
                      )}

                      {row.kind === 'catcher_sub' && (
                        <>
                          <rect
                            x={-tHw}
                            y="-6.5"
                            width={tHw * 2}
                            height="13"
                            rx="1.5"
                            fill="#FEF3C7"
                            stroke="#B45309"
                            strokeWidth="1.15"
                          />
                          <polyline
                            points={`${-tHw + 1.5},-4 -2,2 2,2 ${tHw - 1.5},-4`}
                            fill="none"
                            stroke="#78350F"
                            strokeWidth="1"
                          />
                          <circle cx="0" cy="-0.5" r="2.2" fill="#B45309" stroke="#451A03" strokeWidth="0.7" />
                        </>
                      )}
                    </g>
                  );
                })}

                {/* 8. OPTIONAL DLS SEVERITY OVERLAY CENTERLINE */}
                {showDlsHeat &&
                  fullPathPts.slice(1).map((pt, i) => {
                    const prev = fullPathPts[i];
                    return (
                      <line
                        key={`dls-seg-${i}`}
                        x1={prev.sx}
                        y1={prev.sy}
                        x2={pt.sx}
                        y2={pt.sy}
                        stroke={dlsColor(pt.sample.dlsDegPer100Ft)}
                        strokeWidth="3.2"
                        strokeOpacity="0.85"
                      />
                    );
                  })}

                {/* 9. SURFACE WELLHEAD / CHRISTMAS TREE (or SRP Beam Accent) */}
                <g transform={`translate(${surfacePt.sx.toFixed(2)}, ${surfacePt.sy.toFixed(2)})`}>
                  <line x1="-38" y1="0" x2="38" y2="0" stroke="#0F172A" strokeWidth="1.6" />
                  <rect x="-18" y="-10" width="36" height="10" fill="#64748B" stroke="#0F172A" strokeWidth="0.9" />
                  <polygon points="-13,-10 13,-10 9,-19 -9,-19" fill="#475569" stroke="#0F172A" strokeWidth="0.9" />
                  <rect x="-5" y="-29" width="10" height="10" fill="#64748B" stroke="#0F172A" strokeWidth="0.9" />
                  <rect x="-18" y="-33" width="36" height="4" fill="#334155" stroke="#0F172A" strokeWidth="0.8" />
                  <rect x="-4" y="-40" width="8" height="7" rx="1.5" fill="#475569" stroke="#0F172A" strokeWidth="0.8" />
                  {hasSrp && (
                    <g>
                      <line x1="0" y1="-40" x2="0" y2="-48" stroke="#5B21B6" strokeWidth="1.8" />
                      <path d="M-20,-48 L14,-44" stroke="#5B21B6" strokeWidth="2.4" strokeLinecap="round" />
                    </g>
                  )}
                </g>

                {/* KOP Marker if deviated */}
                {trajectory.kopMdFt !== null &&
                  (() => {
                    const kopPt = sampleScreenAtMd(trajectory.kopMdFt);
                    const kopHw = getDevBoreHwAtMd(trajectory.kopMdFt);
                    return (
                      <g>
                        <circle cx={kopPt.sx} cy={kopPt.sy} r="4" fill="#F59E0B" stroke="#0F172A" strokeWidth="1" />
                        <text
                          x={kopPt.sx - kopHw - 14}
                          y={kopPt.sy + 3}
                          textAnchor="end"
                          fontSize="8.5"
                          fontWeight="700"
                          fill="#B45309"
                          fontFamily="monospace"
                        >
                          KOP {Math.round(trajectory.kopMdFt).toLocaleString()}&apos;
                        </text>
                      </g>
                    );
                  })()}

                {/* Interactive Crosshair Probe Marker (DOM-driven for 60fps zero-rerender tracking) */}
                <g ref={hoverGroupRef} style={{ display: 'none' }}>
                  <line
                    ref={hoverHLineRef}
                    x1={PAD_L}
                    y1={PAD_T}
                    x2={PAD_L + plotW}
                    y2={PAD_T}
                    stroke="#2563EB"
                    strokeWidth="0.8"
                    strokeDasharray="3,3"
                  />
                  <line
                    ref={hoverVLineRef}
                    x1={PAD_L}
                    y1={PAD_T}
                    x2={PAD_L}
                    y2={PAD_T + plotH}
                    stroke="#2563EB"
                    strokeWidth="0.8"
                    strokeDasharray="3,3"
                  />
                  <circle
                    ref={hoverDotRef}
                    cx={PAD_L}
                    cy={PAD_T}
                    r="5"
                    fill="#2563EB"
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />
                </g>
              </g>

              {/* 10. RIGHT-SIDE NON-OVERLAPPING ENGINEERING CALLOUTS */}
              {rawCallouts.map((c) => {
                const textX = PAD_L + plotW + 14;
                const kneeX = PAD_L + plotW + 6;
                const anchors =
                  c.extraPts && c.extraPts.length > 0
                    ? c.extraPts
                    : [{ pt: c.pt, color: c.color }];
                const subLines = c.subLines && c.subLines.length > 0 ? c.subLines : [c.sub];
                return (
                  <g key={`dev-call-${c.id}`}>
                    {anchors.map((an, aIdx) => (
                      <g key={aIdx}>
                        <polyline
                          points={`${an.pt.sx.toFixed(1)},${an.pt.sy.toFixed(1)} ${kneeX},${c.labelY.toFixed(
                            1
                          )} ${textX - 3},${c.labelY.toFixed(1)}`}
                          fill="none"
                          stroke={an.color}
                          strokeWidth="0.95"
                          strokeOpacity="0.85"
                        />
                        <circle cx={an.pt.sx} cy={an.pt.sy} r="2.2" fill={an.color} />
                      </g>
                    ))}
                    <text
                      x={textX}
                      y={c.labelY - 1}
                      fontSize="8.5"
                      fontWeight="700"
                      fill={c.color}
                      fontFamily="system-ui, sans-serif"
                    >
                      {c.title}
                    </text>
                    {subLines.map((line, lIdx) => (
                      <text
                        key={lIdx}
                        x={textX}
                        y={c.labelY + 9 + lIdx * 9}
                        fontSize="7.5"
                        fill="#64748B"
                        fontFamily="monospace"
                      >
                        {line}
                      </text>
                    ))}
                  </g>
                );
              })}
            </svg>

            {/* Live Hover Probe Monospace HUD (DOM-driven for 60fps smoothness) */}
            <div
              ref={hoverHudRef}
              style={{ display: 'none' }}
              className="absolute bottom-5 left-5 bg-slate-950/92 text-white px-3.5 py-2 rounded-md text-xs font-mono tabular-nums pointer-events-none flex-wrap items-center gap-x-4 gap-y-1"
            >
              <span ref={hoverMdRef} />
              <span ref={hoverTvdRef} />
              <span ref={hoverIncRef} />
              <span ref={hoverAziRef} />
              <span ref={hoverVsRef} />
              <span ref={hoverDlsRef} />
            </div>
          </div>
        </div>

        {/* Right Companion Column: Plan View (N/S vs E/W) + Survey Table */}
        <div className="xl:col-span-4 flex flex-col gap-5">
          {/* Plan View (Horizontal Map) */}
          <div className="bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Compass className="w-4 h-4 text-slate-600 dark:text-slate-400" />
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Horizontal Plan View (N/S vs. E/W)
                </h3>
              </div>
              <span className="text-[11px] font-mono text-slate-500">
                ±{planBounds.radius.toLocaleString()}&apos;
              </span>
            </div>

            <div className="p-3 bg-white flex justify-center">
              <svg
                viewBox={`0 0 ${PLAN_SIZE} ${PLAN_SIZE}`}
                className="w-full max-w-[310px] h-auto block"
              >
                <rect x="0" y="0" width={PLAN_SIZE} height={PLAN_SIZE} fill="#FFFFFF" />
                {/* Concentric Distance Rings */}
                {[0.33, 0.66, 1].map((frac) => (
                  <circle
                    key={frac}
                    cx={planBounds.cx}
                    cy={planBounds.cy}
                    r={(planPlot / 2) * frac}
                    fill="none"
                    stroke="#E2E8F0"
                    strokeWidth="0.85"
                    strokeDasharray={frac < 1 ? '3,3' : undefined}
                  />
                ))}

                {/* N-S & E-W Axes */}
                <line
                  x1={planBounds.cx}
                  y1={PLAN_PAD - 8}
                  x2={planBounds.cx}
                  y2={PLAN_SIZE - PLAN_PAD + 8}
                  stroke="#94A3B8"
                  strokeWidth="1"
                />
                <line
                  x1={PLAN_PAD - 8}
                  y1={planBounds.cy}
                  x2={PLAN_SIZE - PLAN_PAD + 8}
                  y2={planBounds.cy}
                  stroke="#94A3B8"
                  strokeWidth="1"
                />

                {/* Compass Labels */}
                <text x={planBounds.cx} y="16" textAnchor="middle" fontSize="10" fontWeight="700" fill="#0F172A" fontFamily="monospace">
                  N (+{planBounds.radius}&apos;)
                </text>
                <text x={planBounds.cx} y={PLAN_SIZE - 8} textAnchor="middle" fontSize="9.5" fontWeight="600" fill="#64748B" fontFamily="monospace">
                  S
                </text>
                <text x={PLAN_SIZE - 12} y={planBounds.cy + 3.5} textAnchor="end" fontSize="9.5" fontWeight="600" fill="#64748B" fontFamily="monospace">
                  E
                </text>
                <text x="12" y={planBounds.cy + 3.5} textAnchor="start" fontSize="9.5" fontWeight="600" fill="#64748B" fontFamily="monospace">
                  W
                </text>

                {/* Target Vertical Section Plane Vector */}
                {(() => {
                  const rad = (trajectory.vsAzimuthDeg * Math.PI) / 180;
                  const len = planPlot / 2;
                  return (
                    <line
                      x1={planBounds.cx}
                      y1={planBounds.cy}
                      x2={planBounds.cx + Math.sin(rad) * len}
                      y2={planBounds.cy - Math.cos(rad) * len}
                      stroke="#CBD5E1"
                      strokeWidth="1.2"
                      strokeDasharray="4,3"
                    />
                  );
                })()}

                {/* Wellbore Plan Trajectory Colored by DLS */}
                {trajectory.stations.slice(1).map((st, idx) => {
                  const prev = trajectory.stations[idx];
                  return (
                    <line
                      key={`plan-seg-${st.id}`}
                      x1={planBounds.toX(prev.eastFt)}
                      y1={planBounds.toY(prev.northFt)}
                      x2={planBounds.toX(st.eastFt)}
                      y2={planBounds.toY(st.northFt)}
                      stroke={dlsColor(st.dlsDegPer100Ft)}
                      strokeWidth="2.6"
                      strokeLinecap="round"
                    />
                  );
                })}

                {/* Sidetrack Branch in Plan View */}
                {sidetrack && activeStTraj && (
                  <g>
                    {activeStTraj.stations.slice(1).map((st, idx) => {
                      const prev = activeStTraj.stations[idx];
                      return (
                        <line
                          key={`plan-st-seg-${st.id}`}
                          x1={planBounds.toX(prev.eastFt)}
                          y1={planBounds.toY(prev.northFt)}
                          x2={planBounds.toX(st.eastFt)}
                          y2={planBounds.toY(st.northFt)}
                          stroke="#0F766E"
                          strokeWidth="2.4"
                          strokeDasharray="5,2.5"
                          strokeLinecap="round"
                        />
                      );
                    })}
                    <circle
                      cx={planBounds.toX(activeStTraj.bottomEastFt)}
                      cy={planBounds.toY(activeStTraj.bottomNorthFt)}
                      r="4.5"
                      fill="#0F766E"
                      stroke="#FFFFFF"
                      strokeWidth="1.4"
                    />
                    <text
                      x={planBounds.toX(activeStTraj.bottomEastFt) + 7}
                      y={planBounds.toY(activeStTraj.bottomNorthFt) + 3}
                      fontSize="8.5"
                      fontWeight="700"
                      fill="#0F766E"
                      fontFamily="monospace"
                    >
                      {sidetrack.label || 'ST-1'}
                    </text>
                  </g>
                )}

                {/* Surface Origin & Bottomhole Target */}
                <circle cx={planBounds.cx} cy={planBounds.cy} r="4" fill="#0F172A" />
                <circle
                  cx={planBounds.toX(trajectory.bottomEastFt)}
                  cy={planBounds.toY(trajectory.bottomNorthFt)}
                  r="5"
                  fill="#15803D"
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                />
                <text
                  x={planBounds.toX(trajectory.bottomEastFt) + 7}
                  y={planBounds.toY(trajectory.bottomNorthFt) + 3}
                  fontSize="8.5"
                  fontWeight="700"
                  fill="#15803D"
                  fontFamily="monospace"
                >
                  TD
                </text>
              </svg>
            </div>

            <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] font-mono text-slate-600 dark:text-slate-400">
              <span>N: {trajectory.bottomNorthFt >= 0 ? '+' : ''}{Math.round(trajectory.bottomNorthFt)}&apos;</span>
              <span>E: {trajectory.bottomEastFt >= 0 ? '+' : ''}{Math.round(trajectory.bottomEastFt)}&apos;</span>
              <span>DLS: &lt;2.5° blue · &gt;5° red</span>
            </div>
          </div>

          {/* Compact Computed Survey Stations Table */}
          <div className="bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden flex-1 flex flex-col">
            <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Computed Survey Stations
              </h3>
              <div className="flex items-center gap-1.5">
                {activeStTraj && (
                  <div className="inline-flex items-center p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded text-[10px]">
                    <button
                      type="button"
                      onClick={() => setStationTableTab('parent')}
                      className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                        stationTableTab === 'parent'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Parent
                    </button>
                    <button
                      type="button"
                      onClick={() => setStationTableTab('sidetrack')}
                      className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                        stationTableTab === 'sidetrack'
                          ? 'bg-teal-700 text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {sidetrack?.label || 'ST-1'}
                    </button>
                  </div>
                )}
                <span className="text-[11px] font-mono text-slate-500">
                  {(stationTableTab === 'sidetrack' && activeStTraj
                    ? activeStTraj.stations
                    : trajectory.stations
                  ).length}{' '}
                  pts
                </span>
              </div>
            </div>
            <div className="overflow-auto max-h-[340px]">
              <table className="w-full text-right border-collapse text-[11px] font-mono tabular-nums">
                <thead className="sticky top-0 bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-1.5 px-2">MD</th>
                    <th className="py-1.5 px-2">INC</th>
                    <th className="py-1.5 px-2">AZI</th>
                    <th className="py-1.5 px-2">TVD</th>
                    <th className="py-1.5 px-2">VS</th>
                    <th className="py-1.5 px-2">DLS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                  {(stationTableTab === 'sidetrack' && activeStTraj
                    ? activeStTraj.stations
                    : trajectory.stations
                  ).map((st) => (
                    <tr
                      key={st.id}
                      className="hover:bg-blue-50/50 dark:hover:bg-blue-950/20"
                    >
                      <td className="py-1 px-2 font-semibold text-slate-900 dark:text-slate-100">
                        {Math.round(st.mdFt).toLocaleString()}
                      </td>
                      <td className="py-1 px-2 text-slate-700 dark:text-slate-300">
                        {st.incDeg.toFixed(1)}°
                      </td>
                      <td className="py-1 px-2 text-slate-600 dark:text-slate-400">
                        {st.aziDeg.toFixed(0)}°
                      </td>
                      <td className="py-1 px-2 text-slate-800 dark:text-slate-200">
                        {Math.round(st.tvdFt).toLocaleString()}
                      </td>
                      <td className="py-1 px-2 text-slate-700 dark:text-slate-300">
                        {Math.round(st.vsFt).toLocaleString()}
                      </td>
                      <td
                        className={`py-1 px-2 font-semibold ${
                          st.dlsDegPer100Ft >= 5
                            ? 'text-red-600 dark:text-red-400'
                            : st.dlsDegPer100Ft >= 2.5
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-500'
                        }`}
                      >
                        {st.dlsDegPer100Ft.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

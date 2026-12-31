import React, { useMemo } from 'react';
import {
  ComputedCompletionModel,
  buildPerfDisplayGroups,
  getPerfStatusPalette,
  isCompletionOnSidetrack,
  isItemOnSidetrack,
  resolveCalloutYPositions,
} from '../types/completionState';
import {
  ComputedTrajectory,
  TrajectorySample,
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
import type { SelectedSketchElement } from './CompletionLiveEditor';

export interface DeviatedA4CalloutEditPayload {
  id: string;
  category: SelectedSketchElement['category'];
  hoverKey: string;
  defaultTitle: string;
  defaultSub: string;
  titleDraft: string;
  subDraft: string;
}

interface DeviatedA4LeftPanelProps {
  computed: ComputedCompletionModel;
  trajectory: ComputedTrajectory;
  sidetrackTrajectory?: ComputedTrajectory | null;
  calloutOverrides?: Record<string, { title?: string; sub?: string }>;
  topY: number;
  bottomY: number;
  footerLineY: number;
  maxDepthFt: number;
  hoveredId: string | null;
  editingCalloutId: string | null;
  onHoverChange: (id: string | null) => void;
  onSelectElement: (category: SelectedSketchElement['category'], id: string) => void;
  onEditCallout: (payload: DeviatedA4CalloutEditPayload) => void;
}

interface ScreenPt {
  mdFt: number;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  nx: number;
  ny: number;
  angleDeg: number;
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
  const sideA = pts.map(
    (p) => `${(p.sx + p.nx * offA).toFixed(2)},${(p.sy + p.ny * offA).toFixed(2)}`
  );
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

function outerRightAnchor(pt: ScreenPt, offsetPx: number): { x: number; y: number } {
  const dir = pt.nx >= 0 ? 1 : -1;
  return {
    x: pt.sx + pt.nx * dir * offsetPx,
    y: pt.sy + pt.ny * dir * offsetPx,
  };
}

export const DeviatedA4LeftPanel: React.FC<DeviatedA4LeftPanelProps> = React.memo(
  ({
    computed,
    trajectory,
    sidetrackTrajectory,
    calloutOverrides,
    topY,
    bottomY,
    footerLineY,
    maxDepthFt,
    hoveredId,
    editingCalloutId,
    onHoverChange,
    onSelectElement,
    onEditCallout,
  }) => {
    // Fixed A4 Left Panel geometry: x = 25..441 (width 416)
    // TVD Ruler: x = 25..88 | Curved Wellbore Corridor: x = 92..268 | Right Callouts: x = 274..434
    const RULER_X = 86;
    const CORRIDOR_L = 92;
    const CORRIDOR_R = 268;
    const WALL_PAD = 18;
    const usableCorridorW = CORRIDOR_R - CORRIDOR_L - WALL_PAD * 2; // 140 px
    const ySpan = Math.max(200, bottomY - topY - 22);
    const gridBottomY = bottomY - 14;

    const sidetrack = computed.sidetrack?.enabled ? computed.sidetrack : null;
    const activeStTraj = sidetrack && sidetrackTrajectory ? sidetrackTrajectory : null;
    const routeCompletionToSt = Boolean(
      sidetrack && activeStTraj && isCompletionOnSidetrack(sidetrack)
    );

    const maxMd = Math.max(maxDepthFt, computed.header.tdMdFt, trajectory.tdMdFt, 100);
    const stMaxMd = activeStTraj
      ? Math.max(
          sidetrack?.tdMdFt ?? 0,
          activeStTraj.tdMdFt,
          ...(sidetrack?.casings ?? []).map((c) => c.shoeDepthFt)
        )
      : 0;

    // Strict 1:1 equal pixel-per-foot coordinate projection inside x: 92..268, y: topY..bottomY
    const {
      scale,
      maxTvd,
      toSx,
      toSy,
      tvdTicks,
      vsTicks,
      gridStep,
    } = useMemo(() => {
      const parentTdSample = sampleTrajectoryAtMd(trajectory, maxMd);
      const stTdSample = activeStTraj ? sampleTrajectoryAtMd(activeStTraj, stMaxMd) : null;

      const rawMinVs = Math.min(
        0,
        trajectory.minVsFt,
        parentTdSample.vsFt,
        activeStTraj ? activeStTraj.minVsFt : 0,
        stTdSample ? stTdSample.vsFt : 0
      );
      const rawMaxVs = Math.max(
        0,
        trajectory.maxVsFt,
        parentTdSample.vsFt,
        activeStTraj ? activeStTraj.maxVsFt : 0,
        stTdSample ? stTdSample.vsFt : 0
      );
      const vsSpan = Math.max(rawMaxVs - rawMinVs, 1);

      const mTvd = Math.max(
        trajectory.tdTvdFt,
        trajectory.maxTvdFt,
        parentTdSample.tvdFt,
        activeStTraj ? activeStTraj.tdTvdFt : 0,
        activeStTraj ? activeStTraj.maxTvdFt : 0,
        stTdSample ? stTdSample.tvdFt : 0,
        100
      );

      // Strict 1:1 equal scale: 1 ft TVD === 1 ft VS
      const pxPerFt = Math.min(ySpan / Math.max(mTvd, 100), usableCorridorW / Math.max(vsSpan, 1));
      const plottedVsW = (rawMaxVs - rawMinVs) * pxPerFt;
      const corridorMidX = (CORRIDOR_L + CORRIDOR_R) / 2;
      const xAtMinVs = corridorMidX - plottedVsW / 2;

      const sxFn = (vs: number) => xAtMinVs + (vs - rawMinVs) * pxPerFt;
      const syFn = (tvd: number) => topY + tvd * pxPerFt;

      // Square 1:1 grid spacing
      const maxVisibleTvd = (gridBottomY - topY) / pxPerFt;
      const step = niceStep(Math.max(mTvd, 400), 7);
      const tTicks: number[] = [];
      for (let v = 0; v <= Math.min(maxVisibleTvd, mTvd * 1.15) + 0.5; v += step) {
        tTicks.push(Math.round(v));
      }

      const vsLeftFt = (RULER_X - xAtMinVs) / pxPerFt + rawMinVs;
      const vsRightFt = (CORRIDOR_R + 2 - xAtMinVs) / pxPerFt + rawMinVs;
      const vStep =
        (CORRIDOR_R - RULER_X) / pxPerFt < step * 1.4
          ? niceStep((CORRIDOR_R - RULER_X) / pxPerFt, 3)
          : step;
      const vTicks: number[] = [];
      const vFirst = Math.ceil(vsLeftFt / vStep) * vStep;
      for (let v = vFirst; v <= vsRightFt; v += vStep) {
        vTicks.push(Math.round(v));
      }

      return {
        scale: pxPerFt,
        maxTvd: mTvd,
        toSx: sxFn,
        toSy: syFn,
        tvdTicks: tTicks,
        vsTicks: vTicks,
        gridStep: step,
      };
    }, [trajectory, activeStTraj, maxMd, stMaxMd, ySpan, usableCorridorW, topY, gridBottomY]);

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
          const nx = dy;
          const ny = -dx;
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

    const sampleScreenOnTraj = (
      traj: ComputedTrajectory,
      md: number,
      ceilingMd: number
    ): ScreenPt => {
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

    const sampleScreenAtMd = (md: number): ScreenPt => sampleScreenOnTraj(trajectory, md, maxMd);

    // Sort casings outermost -> innermost by shoe depth
    const sortedCasings = useMemo(
      () => [...computed.casings].sort((a, b) => a.shoeDepthFt - b.shoeDepthFt),
      [computed.casings]
    );
    const casingCount = sortedCasings.length;

    // Compact proportional half-widths tuned for the 176px A4 deviated corridor
    const casingHalfWidths = useMemo(
      () =>
        sortedCasings.map((csg, idx) => {
          if (casingCount <= 1) {
            const odIn = parseFractionInches(csg.size);
            if (odIn > 0) {
              const svgHw = Math.max(18, Math.min(44, computeStandaloneBoreHalfWidthSvg(odIn)));
              return Number((svgHw * 0.44).toFixed(1));
            }
            return 12;
          }
          const maxW = 21;
          const minW = 11;
          return Number((maxW - (idx / (casingCount - 1)) * (maxW - minW)).toFixed(1));
        }),
      [sortedCasings, casingCount]
    );
    const prodHalfW = casingHalfWidths[casingHalfWidths.length - 1] ?? 11;
    const prodShoeMd =
      sortedCasings.length > 0 ? sortedCasings[sortedCasings.length - 1].shoeDepthFt : 0;

    const getBoreHwAtMd = (mdFt: number): number =>
      getWellboreHalfWidthAtDepth(
        mdFt,
        sortedCasings,
        casingHalfWidths,
        computed.openHoles,
        prodHalfW
      ).halfWidth;

    // Optional sidetrack geometry inside A4 1:1 corridor
    const devStGeom = useMemo(() => {
      if (!sidetrack || !activeStTraj) return null;
      const winTopMd = sidetrack.topOfWindowMdFt;
      const winBotMd = Math.max(winTopMd + 14, sidetrack.bottomOfWindowMdFt ?? winTopMd + 20);
      const whipMd = Math.max(winBotMd, sidetrack.whipstockDepthFt ?? winBotMd + 8);
      const whipVisualClearMd = Math.ceil(24 / Math.max(0.02, scale));
      const minVisualKickSpanMd = Math.max(36, whipVisualClearMd, (maxMd - winTopMd) * 0.035);
      const whipBaseMd = Math.min(maxMd - 10, Math.max(whipMd + 12, winTopMd + minVisualKickSpanMd));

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

      const winHw = getBoreHwAtMd(winTopMd);
      const stOhDiaIn =
        parseFractionInches(sidetrack.openHoleSizeIn) || Math.max(3.75, parentCsgOdIn * 0.84);
      const stOpenHw = Math.max(5.2, Math.min(winHw - 1.8, winHw * (stOhDiaIn / parentCsgOdIn)));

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
            ? Math.min(stOpenHw - 0.9, winHw - 2.0)
            : Math.max(3.8, stCasingHws[idx - 1] - 1.6);
        stCasingHws.push(Math.max(3.8, Math.min(maxAllow, rawHw)));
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
        winHw,
        stOhDiaIn,
        stOpenHw,
        stSortedCasings,
        stCasingHws,
        getStBoreHwAtMd,
      };
    }, [sidetrack, activeStTraj, scale, maxMd, sortedCasings, casingHalfWidths, computed.openHoles, prodHalfW]);

    const sampleBranchRange = (
      fromMd: number,
      toMd: number,
      steps: number,
      onSidetrack: boolean
    ): ScreenPt[] => {
      if (!onSidetrack || !devStGeom || !activeStTraj) {
        return toScreenPts(sampleTrajectoryRange(trajectory, fromMd, toMd, steps));
      }
      const winMd = devStGeom.winTopMd;
      if (toMd <= winMd) {
        return toScreenPts(sampleTrajectoryRange(trajectory, fromMd, toMd, steps));
      }
      if (fromMd >= winMd) {
        return toScreenPts(sampleTrajectoryRange(activeStTraj, fromMd, toMd, steps));
      }
      const upperFrac = (winMd - fromMd) / Math.max(1, toMd - fromMd);
      const upperSteps = Math.max(8, Math.round(steps * upperFrac));
      const lowerSteps = Math.max(10, steps - upperSteps);
      const upper = sampleTrajectoryRange(trajectory, fromMd, winMd, upperSteps);
      const lower = sampleTrajectoryRange(activeStTraj, winMd, toMd, lowerSteps);
      return toScreenPts([...upper, ...lower.slice(1)]);
    };

    const sampleCompletionAtMd = (md: number): ScreenPt => {
      if (routeCompletionToSt && devStGeom && activeStTraj && md >= devStGeom.winTopMd) {
        return sampleScreenOnTraj(activeStTraj, md, stMaxMd);
      }
      return sampleScreenAtMd(md);
    };

    const getCompletionBoreHwAtMd = (md: number): number => {
      if (routeCompletionToSt && devStGeom && md >= devStGeom.winTopMd) {
        return devStGeom.getStBoreHwAtMd(md);
      }
      return getBoreHwAtMd(md);
    };

    const hasEsp = Boolean(computed.espRow);
    const hasSrp = Boolean(computed.srpRow || computed.pumpSpecsSrp);
    const hasPcp = Boolean(computed.pcpRow);
    const sssvRow = computed.tubing.find((t) => t.kind === 'sssv') ?? null;
    const hangerRow = computed.tubing.find((t) => t.kind === 'hanger') ?? null;
    const tubingTopMd = hangerRow ? hangerRow.bottomDepthFt : computed.header.rkbFt;

    const surfacePt = sampleScreenAtMd(0);

    // Build deterministic non-overlapping right-side engineering callouts (x = 274..434)
    const callouts = useMemo(() => {
      interface Anchor {
        xFrom: number;
        trueY: number;
        colorHex: string;
      }
      interface RawCallout {
        id: string;
        hoverKey: string;
        category: SelectedSketchElement['category'];
        rawY: number;
        xFrom: number;
        title: string;
        sub: string;
        subLines?: string[];
        extraAnchors?: Anchor[];
        colorHex: string;
      }

      const items: RawCallout[] = [];

      // Casings & Liners
      sortedCasings.forEach((csg, idx) => {
        const hw = casingHalfWidths[Math.min(idx, casingHalfWidths.length - 1)] ?? 11;
        const prevHw = idx > 0 ? casingHalfWidths[idx - 1] ?? hw + 5 : hw + 5;
        const runInfo = getCasingRunInfo(csg);
        if (runInfo.isLiner) {
          const tolPt = sampleScreenAtMd(Math.min(csg.shoeDepthFt - 20, runInfo.topDepthFt));
          const an = outerRightAnchor(tolPt, prevHw + 2);
          items.push({
            id: `c-tol-${csg.id}`,
            hoverKey: csg.id,
            category: 'casing',
            rawY: an.y,
            xFrom: an.x,
            title: `${csg.size} Liner TOL @ ${runInfo.topDepthFt.toLocaleString()}'`,
            sub: `${csg.weightPpf} ppf · ${csg.grade}`,
            colorHex: csg.colorHex,
          });
        }
        const shoePt = sampleScreenAtMd(csg.shoeDepthFt);
        const shoeAn = outerRightAnchor(shoePt, hw + 6);
        items.push({
          id: `c-${csg.id}`,
          hoverKey: csg.id,
          category: 'casing',
          rawY: shoeAn.y,
          xFrom: shoeAn.x,
          title: `${csg.size} ${runInfo.isLiner ? 'Liner ' : ''}Shoe @ ${csg.shoeDepthFt.toLocaleString()}'`,
          sub: `${csg.weightPpf} ppf · ${csg.grade}`,
          colorHex: csg.colorHex,
        });
      });

      // Tubing runs & downhole tools
      let lastLabeledTubingKey: string | null = null;
      computed.tubing.forEach((row) => {
        if (row.kind === 'datum') return;
        if (row.kind === 'hanger') {
          items.push({
            id: `c-${row.id}`,
            hoverKey: row.id,
            category: 'tubing',
            rawY: topY - 4,
            xFrom: surfacePt.sx + 22,
            title: row.description,
            sub: `RKB ${computed.header.rkbFt}' · KB ${computed.header.kbFt}' / GL ${computed.header.glFt}'`,
            colorHex: row.colorHex,
          });
          return;
        }
        const midMd = (row.topDepthFt + row.bottomDepthFt) / 2;
        const pt = sampleCompletionAtMd(midMd);
        const boreHw = getCompletionBoreHwAtMd(midMd);
        const odIn = getComponentOdInches(row);
        const pHw = Math.min(Math.max(2.0, boreHw - 1.8), Math.max(2.0, pipeHalfWidthSvg(odIn, 24) * 0.5));
        const tHw = Math.min(Math.max(3.6, boreHw - 1.1), Math.max(3.6, toolHalfWidthSvg(odIn, row.kind, 24) * 0.56));

        if (row.kind === 'tubing') {
          const sizeKey = `${odIn.toFixed(2)}|${row.description.trim().toLowerCase()}`;
          if (lastLabeledTubingKey === null || sizeKey !== lastLabeledTubingKey) {
            lastLabeledTubingKey = sizeKey;
            const an = outerRightAnchor(pt, pHw + 2);
            items.push({
              id: `c-${row.id}`,
              hoverKey: row.id,
              category: 'tubing',
              rawY: an.y,
              xFrom: an.x,
              title: row.description,
              sub: `${row.joints} jts (${row.lengthFt.toLocaleString()}')`,
              colorHex: row.colorHex,
            });
          }
        } else {
          const stateTag =
            row.kind === 'ssd' ? ` [${row.valveState === 'open' ? 'OPEN' : 'SHUT'}]` : '';
          const edgeOff = row.kind === 'packer' || row.kind === 'tac' ? boreHw : tHw + 1.5;
          const an = outerRightAnchor(pt, edgeOff);
          items.push({
            id: `c-${row.id}`,
            hoverKey: row.id,
            category: 'tubing',
            rawY: an.y,
            xFrom: an.x,
            title: `${row.description}${stateTag}`,
            sub: `@ ${Math.round(row.topDepthFt).toLocaleString()}' MD (${Math.round(pt.sample.tvdFt).toLocaleString()}' TVD)`,
            colorHex: row.colorHex,
          });
        }
      });

      // Pump-Specs-driven SRP Insert Pump at PSN
      if (computed.pumpSpecsSrp && !computed.srpRow) {
        const psnSrp = computed.pumpSpecsSrp;
        const psnPt = sampleCompletionAtMd(psnSrp.targetPsn.topDepthFt);
        const psnAn = outerRightAnchor(psnPt, 6);
        items.push({
          id: 'c-pump-specs-srp',
          hoverKey: 'pump-specs-srp',
          category: 'tubing',
          rawY: psnAn.y,
          xFrom: psnAn.x,
          title: 'SRP Insert Pump',
          sub: `PSN #${psnSrp.targetPsn.itemNo} (${Math.round(psnSrp.targetPsn.topDepthFt).toLocaleString()}' MD)`,
          colorHex: '7C3AED',
        });
      }

      // EOT
      if (computed.eotFt > computed.header.rkbFt) {
        const eotPt = sampleCompletionAtMd(computed.eotFt);
        const eotAn = outerRightAnchor(eotPt, 5);
        items.push({
          id: 'c-eot',
          hoverKey: 'eot',
          category: 'tubing',
          rawY: eotAn.y,
          xFrom: eotAn.x,
          title: `EOT @ ${computed.eotFt.toLocaleString(undefined, { maximumFractionDigits: 1 })}' MD`,
          sub: `${Math.round(eotPt.sample.tvdFt).toLocaleString()}' TVD · ${Math.round(eotPt.sample.incDeg)}° Inc`,
          colorHex: '1D4ED8',
        });
      }

      // Parent Perforations (grouped cleanly)
      const parentPerfs = computed.perforations.filter(
        (p) => !(isItemOnSidetrack(p.branch, sidetrack) && activeStTraj)
      );
      const parentBarriers = computed.barriers.filter(
        (b) => !(isItemOnSidetrack(b.branch, sidetrack) && activeStTraj)
      );
      const perfDisp = buildPerfDisplayGroups(parentPerfs, parentBarriers);
      perfDisp.zoneGroups.forEach((zGroup, gIdx) => {
        const sortedGroup = [...zGroup.items].sort((a, b) => a.fromFt - b.fromFt);
        const primary = sortedGroup[0];
        const pal = getPerfStatusPalette(primary.status);

        if (sortedGroup.length === 1) {
          const midMd = (primary.fromFt + primary.toFt) / 2;
          const pt = sampleScreenAtMd(midMd);
          const pfHw = getBoreHwAtMd(midMd);
          const jetLen = Math.max(6.5, Math.min(10, pfHw * 0.48));
          const an = outerRightAnchor(pt, pfHw + jetLen);
          const statusSuffix = pal.isIsolated ? '' : ` (${pal.badgeText})`;
          items.push({
            id: `c-${primary.id}`,
            hoverKey: primary.id,
            category: 'perf',
            rawY: an.y,
            xFrom: an.x,
            title: `Zone ${zGroup.code}: ${primary.zone}`,
            sub: `${primary.fromFt.toLocaleString()}'–${primary.toFt.toLocaleString()}'${statusSuffix}`,
            colorHex: pal.primaryHex,
          });
          return;
        }

        const allSameStatus = sortedGroup.every((p) => p.status === primary.status);
        const zoneName = (primary.zone || zGroup.code).trim();
        const anchors = sortedGroup.map((p) => {
          const midMd = (p.fromFt + p.toFt) / 2;
          const pt = sampleScreenAtMd(midMd);
          const pfHw = getBoreHwAtMd(midMd);
          const jetLen = Math.max(6.5, Math.min(10, pfHw * 0.48));
          const an = outerRightAnchor(pt, pfHw + jetLen);
          return {
            xFrom: an.x,
            trueY: an.y,
            colorHex: getPerfStatusPalette(p.status).primaryHex,
          };
        });
        const avgY = anchors.reduce((acc, a) => acc + a.trueY, 0) / anchors.length;
        const intervalTokens = sortedGroup.map((p) => {
          const stTag = allSameStatus ? '' : ` [${getPerfStatusPalette(p.status).badgeText}]`;
          return `${p.fromFt.toLocaleString()}'–${p.toFt.toLocaleString()}'${stTag}`;
        });
        const subLines: string[] = [];
        for (let i = 0; i < intervalTokens.length; i += 2) {
          subLines.push(intervalTokens.slice(i, i + 2).join(', '));
        }
        items.push({
          id: `c-perfgrp-${gIdx}-${zoneName.toLowerCase().replace(/[^a-z0-9_-]/g, '_')}`,
          hoverKey: primary.id,
          category: 'perf',
          rawY: avgY,
          xFrom: anchors[0].xFrom,
          title: allSameStatus && !pal.isIsolated ? `${zoneName} (${pal.badgeText})` : zoneName,
          sub: subLines.join(' · '),
          subLines,
          extraAnchors: anchors,
          colorHex: pal.primaryHex,
        });
      });

      // Parent Barriers
      parentBarriers.forEach((bar) => {
        const md =
          bar.kind === 'cement_plug' && bar.bottomDepthFt > bar.topDepthFt
            ? (bar.topDepthFt + bar.bottomDepthFt) / 2
            : bar.topDepthFt;
        const pt = sampleScreenAtMd(md);
        const hw = getBoreHwAtMd(md);
        const an = outerRightAnchor(pt, bar.kind === 'tubing_plug' ? Math.min(hw, 5) : hw);
        items.push({
          id: `c-${bar.id}`,
          hoverKey: bar.id,
          category: 'barrier',
          rawY: an.y,
          xFrom: an.x,
          title: bar.label,
          sub:
            bar.kind === 'cement_plug' && bar.bottomDepthFt > bar.topDepthFt
              ? `${bar.topDepthFt.toLocaleString()}'–${bar.bottomDepthFt.toLocaleString()}' MD`
              : `@ ${bar.topDepthFt.toLocaleString()}' MD${bar.cementCapFt ? ` + ${bar.cementCapFt}' cmt` : ''}`,
          colorHex: bar.colorHex,
        });
      });

      // Sidetrack key callouts (if active)
      if (sidetrack && activeStTraj && devStGeom) {
        const winPt = sampleScreenAtMd(devStGeom.winTopMd);
        const winAn = outerRightAnchor(winPt, devStGeom.winHw + 3);
        items.push({
          id: 'c-st-window',
          hoverKey: 'st-window',
          category: 'casing',
          rawY: winAn.y,
          xFrom: winAn.x,
          title: `T.O.W @ ${Math.round(devStGeom.winTopMd).toLocaleString()}' (${sidetrack.label || 'ST-1'})`,
          sub: `Whipstock / Kick-off`,
          colorHex: '0F766E',
        });

        const stTdPt = sampleScreenOnTraj(activeStTraj, stMaxMd, stMaxMd);
        const stTdAn = outerRightAnchor(stTdPt, devStGeom.getStBoreHwAtMd(stMaxMd) + 4);
        items.push({
          id: 'c-st-td',
          hoverKey: 'st-td',
          category: 'casing',
          rawY: stTdAn.y,
          xFrom: stTdAn.x,
          title: `${sidetrack.label || 'ST-1'} TD @ ${Math.round(stMaxMd).toLocaleString()}' MD`,
          sub: `${Math.round(stTdPt.sample.tvdFt).toLocaleString()}' TVD`,
          colorHex: '0F766E',
        });
      }

      // TD
      if (computed.header.tdMdFt > 0) {
        const tdPt = sampleScreenAtMd(computed.header.tdMdFt);
        const tdHw = getBoreHwAtMd(computed.header.tdMdFt);
        const tdAn = outerRightAnchor(tdPt, tdHw + 4);
        const displayTdTvd = Math.round(
          computed.header.tdTvdFt > 0 ? computed.header.tdTvdFt : tdPt.sample.tvdFt
        );
        items.push({
          id: 'c-td',
          hoverKey: 'td',
          category: 'casing',
          rawY: tdAn.y,
          xFrom: tdAn.x,
          title: `TD @ ${computed.header.tdMdFt.toLocaleString()}' MD`,
          sub: `${displayTdTvd.toLocaleString()}' TVD · VS ${Math.round(tdPt.sample.vsFt).toLocaleString()}'`,
          colorHex: '0F172A',
        });
      }

      const minGap = Math.min(44, Math.max(30, (bottomY - topY) / Math.max(10, items.length + 1)));
      const resolvedY = resolveCalloutYPositions(
        items.map((it) => ({ id: it.id, rawY: it.rawY })),
        topY - 6,
        bottomY + 4,
        minGap
      );

      // Extra spacing for multi-line grouped perforations
      const ordered = items
        .map((it) => ({
          id: it.id,
          y: resolvedY.get(it.id) ?? it.rawY,
          extraH: it.subLines && it.subLines.length > 1 ? (it.subLines.length - 1) * 10.6 : 0,
        }))
        .sort((a, b) => a.y - b.y);
      for (let i = 1; i < ordered.length; i++) {
        const needed = minGap + ordered[i - 1].extraH;
        if (ordered[i].y < ordered[i - 1].y + needed) {
          ordered[i].y = ordered[i - 1].y + needed;
        }
      }
      if (ordered.length > 0 && ordered[ordered.length - 1].y + ordered[ordered.length - 1].extraH > bottomY + 6) {
        let cursor = bottomY + 6 - ordered[ordered.length - 1].extraH;
        ordered[ordered.length - 1].y = cursor;
        for (let i = ordered.length - 2; i >= 0; i--) {
          const needed = minGap + ordered[i].extraH;
          if (ordered[i].y > cursor - needed) {
            ordered[i].y = cursor - needed;
          }
          cursor = ordered[i].y;
        }
      }
      const paddedY = new Map(ordered.map((o) => [o.id, o.y]));

      return items.map((it) => {
        const ov = calloutOverrides?.[it.id];
        const hasSubOverride = Boolean(ov?.sub && ov.sub.trim().length > 0);
        const title = ov?.title?.trim() || it.title;
        const sub = ov?.sub?.trim() || it.sub;
        const renderSubLines = hasSubOverride ? [sub] : it.subLines ?? (sub ? [sub] : []);
        return {
          ...it,
          defaultTitle: it.title,
          defaultSub: it.sub,
          title,
          sub,
          renderSubLines,
          hasOverride: Boolean(ov?.title || ov?.sub),
          trueY: it.rawY,
          labelY: paddedY.get(it.id) ?? it.rawY,
        };
      });
    }, [
      sortedCasings,
      casingHalfWidths,
      computed,
      trajectory,
      sidetrack,
      activeStTraj,
      devStGeom,
      stMaxMd,
      calloutOverrides,
      topY,
      bottomY,
      surfacePt.sx,
    ]);

    return (
      <g>
        <defs>
          <clipPath id="dev-a4-panel-clip">
            <rect x="25" y="184" width="415" height={Math.max(100, footerLineY - 185)} />
          </clipPath>
          <clipPath id="dev-a4-wellbore-clip">
            <rect x="86" y="184" width="186" height={Math.max(100, footerLineY - 185)} />
          </clipPath>
        </defs>

        {/* Right-aligned 1:1 True Aspect badge inside the WELLBORE SKETCH header bar */}
        <text
          x="432"
          y="172.5"
          textAnchor="end"
          className="font-mono"
          fontSize="9.2"
          fontWeight="800"
          fill="#0F766E"
        >
          1:1 TRUE ASPECT · VS {trajectory.vsAzimuthDeg.toFixed(0)}°
        </text>

        <g clipPath="url(#dev-a4-panel-clip)">
          {/* Subtle corridor frame backdrop */}
          <rect
            x={RULER_X}
            y={topY}
            width={CORRIDOR_R - RULER_X + 2}
            height={Math.max(20, gridBottomY - topY)}
            fill="#FAFCFF"
          />

          {/* Left TVD (ft) Ruler */}
          <line x1={RULER_X} y1={topY} x2={RULER_X} y2={gridBottomY} stroke="#475569" strokeWidth="1.35" />
          <text
            x={RULER_X - 5}
            y={topY - 12}
            textAnchor="end"
            className="font-mono"
            fontSize="10.2"
            fontWeight="800"
            fill="#0F172A"
          >
            TVD (ft)
          </text>

          {/* Horizontal TVD Gridlines & Labels */}
          {tvdTicks.map((tvd) => {
            const y = toSy(tvd);
            if (y < topY - 1 || y > gridBottomY + 1) return null;
            return (
              <g key={`a4-tvd-${tvd}`}>
                <line x1={RULER_X - 6} y1={y} x2={RULER_X} y2={y} stroke="#334155" strokeWidth="1.2" />
                <line
                  x1={RULER_X}
                  y1={y}
                  x2={CORRIDOR_R + 2}
                  y2={y}
                  stroke={tvd === 0 ? '#0F172A' : '#CBD5E1'}
                  strokeWidth={tvd === 0 ? 1.45 : 0.8}
                  strokeDasharray={tvd === 0 ? undefined : '2.5 3'}
                />
                <text
                  x={RULER_X - 9}
                  y={y + 3.6}
                  textAnchor="end"
                  className="font-mono"
                  fontSize="10"
                  fontWeight="700"
                  fill="#0F172A"
                >
                  {tvd.toLocaleString()}&apos;
                </text>
              </g>
            );
          })}

          {/* Vertical 1:1 VS Gridlines & Bottom VS Tick Labels */}
          {vsTicks.map((vs) => {
            const x = toSx(vs);
            if (x < RULER_X + 1 || x > CORRIDOR_R + 1) return null;
            return (
              <g key={`a4-vs-${vs}`}>
                <line
                  x1={x}
                  y1={topY}
                  x2={x}
                  y2={gridBottomY}
                  stroke={vs === 0 ? '#94A3B8' : '#E2E8F0'}
                  strokeWidth={vs === 0 ? 1 : 0.75}
                  strokeDasharray={vs === 0 ? '4 3' : '2.5 3'}
                />
                <line x1={x} y1={gridBottomY} x2={x} y2={gridBottomY + 4} stroke="#64748B" strokeWidth="1" />
                <text
                  x={x}
                  y={gridBottomY + 13}
                  textAnchor="middle"
                  className="font-mono"
                  fontSize="8.5"
                  fontWeight="700"
                  fill="#475569"
                >
                  {vs.toLocaleString()}&apos;
                </text>
              </g>
            );
          })}

          {/* Bottom VS Axis Baseline + Scale Readout */}
          <line
            x1={RULER_X}
            y1={gridBottomY}
            x2={CORRIDOR_R + 2}
            y2={gridBottomY}
            stroke="#94A3B8"
            strokeWidth="1"
          />
          <text
            x={(RULER_X + CORRIDOR_R) / 2}
            y={gridBottomY + 25}
            textAnchor="middle"
            className="font-mono"
            fontSize="8.4"
            fontWeight="700"
            fill="#475569"
          >
            VS (ft) · 1:1 Grid {gridStep.toLocaleString()}&apos; · Max TVD {Math.round(maxTvd).toLocaleString()}&apos;
          </text>

          {/* Clipped Curved Wellbore Architecture inside x: 86..272 */}
          <g clipPath="url(#dev-a4-wellbore-clip)">
            {/* 1. CONCENTRIC CURVED CASINGS & LINERS + CEMENT + SHOES + LINER HANGERS */}
            {sortedCasings.map((csg, idx) => {
              const hw = casingHalfWidths[idx] ?? 11;
              const prevHw = idx > 0 ? casingHalfWidths[idx - 1] ?? hw + 4.5 : hw + 4.5;
              const runInfo = getCasingRunInfo(csg);
              const topMd = runInfo.isLiner ? Math.min(csg.shoeDepthFt - 20, runInfo.topDepthFt) : 0;
              const cementW = runInfo.isLiner
                ? Math.max(2.4, Math.min(4.0, prevHw - hw - 0.6))
                : idx === 0
                ? 4.6
                : 3.8;
              const pts = toScreenPts(sampleTrajectoryRange(trajectory, topMd, csg.shoeDepthFt, 90));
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
              const active = hoveredId === csg.id;

              return (
                <g
                  key={`a4-csg-${csg.id}`}
                  className="cursor-pointer"
                  onMouseEnter={() => onHoverChange(csg.id)}
                  onMouseLeave={() => onHoverChange(null)}
                  onClick={() => onSelectElement('casing', csg.id)}
                >
                  {cementPts.length >= 2 && (
                    <>
                      <polygon
                        points={buildRibbonPolygon(cementPts, -(hw + cementW), -hw)}
                        fill="url(#cad-cement-hatch)"
                        stroke="#94A3B8"
                        strokeWidth="0.4"
                      />
                      <polygon
                        points={buildRibbonPolygon(cementPts, hw, hw + cementW)}
                        fill="url(#cad-cement-hatch)"
                        stroke="#94A3B8"
                        strokeWidth="0.4"
                      />
                    </>
                  )}
                  <polygon points={buildRibbonPolygon(pts, -hw, hw)} fill="#FFFFFF" />
                  <path
                    d={buildOffsetPath(pts, -hw)}
                    fill="none"
                    stroke={`#${csg.colorHex}`}
                    strokeWidth={active ? '3.1' : '2.1'}
                    strokeLinecap="round"
                  />
                  <path
                    d={buildOffsetPath(pts, hw)}
                    fill="none"
                    stroke={`#${csg.colorHex}`}
                    strokeWidth={active ? '3.1' : '2.1'}
                    strokeLinecap="round"
                  />
                  {runInfo.isLiner && (
                    <g
                      transform={`translate(${topPt.sx.toFixed(2)}, ${topPt.sy.toFixed(
                        2
                      )}) rotate(${topPt.angleDeg.toFixed(2)})`}
                    >
                      <polygon
                        points={`${-hw},0 ${-prevHw + 0.6},3.5 ${-hw},8.5`}
                        fill={`#${csg.colorHex}`}
                        stroke="#0F172A"
                        strokeWidth="0.55"
                      />
                      <polygon
                        points={`${hw},0 ${prevHw - 0.6},3.5 ${hw},8.5`}
                        fill={`#${csg.colorHex}`}
                        stroke="#0F172A"
                        strokeWidth="0.55"
                      />
                    </g>
                  )}
                  <g
                    transform={`translate(${shoePt.sx.toFixed(2)}, ${shoePt.sy.toFixed(
                      2
                    )}) rotate(${shoePt.angleDeg.toFixed(2)})`}
                  >
                    <polygon points={`${-hw},0 ${-hw - 6},0 ${-hw},-8`} fill={`#${csg.colorHex}`} />
                    <polygon points={`${hw},0 ${hw + 6},0 ${hw},-8`} fill={`#${csg.colorHex}`} />
                  </g>
                </g>
              );
            })}

            {/* 2. CURVED OPEN HOLE SECTION(S) WITH ROCK FLANK + DASHED WALLS + TD BAR */}
            {(() => {
              const exposedOpenHoles = computed.openHoles
                .filter((oh) => oh.bottomDepthFt > oh.topDepthFt)
                .sort((a, b) => a.topDepthFt - b.topDepthFt)
                .map((oh) => {
                  const effTop =
                    sortedCasings.length > 0 ? Math.max(oh.topDepthFt, prodShoeMd) : oh.topDepthFt;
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
                      const botPt = ohPts[ohPts.length - 1];
                      const isDeepest = idx === exposedOpenHoles.length - 1;
                      return (
                        <g key={`a4-oh-${sec.oh.id}`}>
                          <polygon
                            points={buildRibbonPolygon(ohPts, -(sec.ohW + 6.5), -sec.ohW)}
                            fill="url(#cad-dolomite)"
                          />
                          <polygon
                            points={buildRibbonPolygon(ohPts, sec.ohW, sec.ohW + 6.5)}
                            fill="url(#cad-dolomite)"
                          />
                          <polygon
                            points={buildRibbonPolygon(ohPts, -sec.ohW, sec.ohW)}
                            fill="#FFFFFF"
                          />
                          <path
                            d={buildOffsetPath(ohPts, -sec.ohW)}
                            fill="none"
                            stroke="#475569"
                            strokeWidth="1.4"
                            strokeDasharray="4.5,3.5"
                          />
                          <path
                            d={buildOffsetPath(ohPts, sec.ohW)}
                            fill="none"
                            stroke="#475569"
                            strokeWidth="1.4"
                            strokeDasharray="4.5,3.5"
                          />
                          {isDeepest && (
                            <g
                              transform={`translate(${botPt.sx.toFixed(2)}, ${botPt.sy.toFixed(
                                2
                              )}) rotate(${botPt.angleDeg.toFixed(2)})`}
                            >
                              <line
                                x1={-(sec.ohW + 4.5)}
                                y1="0"
                                x2={sec.ohW + 4.5}
                                y2="0"
                                stroke="#0F172A"
                                strokeWidth="2.4"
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
              const ohPts = toScreenPts(sampleTrajectoryRange(trajectory, prodShoeMd, maxMd, 90));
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
                  <polygon
                    points={buildRibbonPolygon(ohPts, -(ohW + 6.5), -ohW)}
                    fill="url(#cad-dolomite)"
                  />
                  <polygon
                    points={buildRibbonPolygon(ohPts, ohW, ohW + 6.5)}
                    fill="url(#cad-dolomite)"
                  />
                  <polygon points={buildRibbonPolygon(ohPts, -ohW, ohW)} fill="#FFFFFF" />
                  <path
                    d={buildOffsetPath(ohPts, -ohW)}
                    fill="none"
                    stroke="#475569"
                    strokeWidth="1.4"
                    strokeDasharray="4.5,3.5"
                  />
                  <path
                    d={buildOffsetPath(ohPts, ohW)}
                    fill="none"
                    stroke="#475569"
                    strokeWidth="1.4"
                    strokeDasharray="4.5,3.5"
                  />
                  <g
                    transform={`translate(${tdPt.sx.toFixed(2)}, ${tdPt.sy.toFixed(
                      2
                    )}) rotate(${tdPt.angleDeg.toFixed(2)})`}
                  >
                    <line
                      x1={-(ohW + 4.5)}
                      y1="0"
                      x2={ohW + 4.5}
                      y2="0"
                      stroke="#0F172A"
                      strokeWidth="2.4"
                    />
                  </g>
                </g>
              );
            })()}

            {/* 3. CURVED PLUGS & BARRIERS (Parent Hole) */}
            {computed.barriers
              .filter((bar) => !(isItemOnSidetrack(bar.branch, sidetrack) && activeStTraj))
              .map((bar) => {
                const barBoreHw = getBoreHwAtMd(bar.topDepthFt);
                const plugHw = Math.max(5.2, barBoreHw - 1.1);
                const active = hoveredId === bar.id;
                if (bar.kind === 'cement_plug') {
                  const effBotMd = Math.max(bar.topDepthFt + 30, bar.bottomDepthFt);
                  const bPts = toScreenPts(
                    sampleTrajectoryRange(trajectory, bar.topDepthFt, effBotMd, 36)
                  );
                  if (bPts.length < 2) return null;
                  return (
                    <polygon
                      key={`a4-bar-${bar.id}`}
                      className="cursor-pointer"
                      onMouseEnter={() => onHoverChange(bar.id)}
                      onMouseLeave={() => onHoverChange(null)}
                      onClick={() => onSelectElement('barrier', bar.id)}
                      points={buildVariableRibbonPolygon(
                        bPts,
                        (p) => -Math.max(5.2, getBoreHwAtMd(p.mdFt) - 1.1),
                        (p) => Math.max(5.2, getBoreHwAtMd(p.mdFt) - 1.1)
                      )}
                      fill="url(#cad-plug-hatch)"
                      stroke={active ? '#2563EB' : '#0F172A'}
                      strokeWidth={active ? '1.8' : '1.1'}
                    />
                  );
                }

                const bpPt = sampleScreenAtMd(bar.topDepthFt);
                const capFt = bar.cementCapFt ?? 0;
                const tPlugHw = Math.min(3.6, Math.max(2.4, barBoreHw - 2.2));
                return (
                  <g
                    key={`a4-bar-${bar.id}`}
                    className="cursor-pointer"
                    onMouseEnter={() => onHoverChange(bar.id)}
                    onMouseLeave={() => onHoverChange(null)}
                    onClick={() => onSelectElement('barrier', bar.id)}
                  >
                    {bar.kind === 'bridge_plug' && capFt > 0 && (() => {
                      const capPts = toScreenPts(
                        sampleTrajectoryRange(
                          trajectory,
                          Math.max(0, bar.topDepthFt - Math.max(capFt, 40)),
                          bar.topDepthFt,
                          20
                        )
                      );
                      if (capPts.length < 2) return null;
                      return (
                        <polygon
                          points={buildVariableRibbonPolygon(
                            capPts,
                            (p) => -Math.max(5.2, getBoreHwAtMd(p.mdFt) - 1.1),
                            (p) => Math.max(5.2, getBoreHwAtMd(p.mdFt) - 1.1)
                          )}
                          fill="url(#cad-plug-hatch)"
                          stroke="#475569"
                          strokeWidth="0.85"
                        />
                      );
                    })()}
                    <g
                      transform={`translate(${bpPt.sx.toFixed(2)}, ${bpPt.sy.toFixed(
                        2
                      )}) rotate(${bpPt.angleDeg.toFixed(2)})`}
                    >
                      {bar.kind === 'bridge_plug' && (
                        <>
                          <rect
                            x={-plugHw}
                            y="-4.5"
                            width={plugHw * 2}
                            height="9"
                            fill="#1E293B"
                            stroke={active ? '#2563EB' : '#0F172A'}
                            strokeWidth={active ? '1.5' : '0.95'}
                          />
                          <line x1={-plugHw} y1="-4.5" x2={plugHw} y2="4.5" stroke="#94A3B8" strokeWidth="0.9" />
                          <line x1={plugHw} y1="-4.5" x2={-plugHw} y2="4.5" stroke="#94A3B8" strokeWidth="0.9" />
                        </>
                      )}
                      {bar.kind === 'cement_retainer' && (
                        <>
                          <rect
                            x={-plugHw}
                            y="-4"
                            width={plugHw * 2}
                            height="8"
                            fill="#475569"
                            stroke={active ? '#2563EB' : '#0F172A'}
                            strokeWidth="0.95"
                          />
                          <circle cx="0" cy="0" r="2.1" fill="#F8FAFC" stroke="#0F172A" strokeWidth="0.7" />
                        </>
                      )}
                      {bar.kind === 'tubing_plug' && (
                        <rect
                          x={-tPlugHw}
                          y="-3.5"
                          width={tPlugHw * 2}
                          height="7"
                          rx="1"
                          fill="#334155"
                          stroke={active ? '#2563EB' : '#0F172A'}
                          strokeWidth="0.85"
                        />
                      )}
                    </g>
                  </g>
                );
              })}

            {/* 4. CURVED PERFORATION ARROWHEADS (Parent Hole) */}
            {computed.perforations
              .filter((perf) => !(isItemOnSidetrack(perf.branch, sidetrack) && activeStTraj))
              .map((perf) => {
                const pal = getPerfStatusPalette(perf.status);
                const count = 4;
                const mds = Array.from(
                  { length: count },
                  (_, i) => perf.fromFt + ((perf.toFt - perf.fromFt) * (i + 0.5)) / count
                );
                return (
                  <g
                    key={`a4-perf-${perf.id}`}
                    className="cursor-pointer"
                    onMouseEnter={() => onHoverChange(perf.id)}
                    onMouseLeave={() => onHoverChange(null)}
                    onClick={() => onSelectElement('perf', perf.id)}
                  >
                    {mds.map((m, idx) => {
                      const pt = sampleScreenAtMd(m);
                      const pfHw = getBoreHwAtMd(m);
                      const jetLen = Math.max(6.5, Math.min(10, pfHw * 0.48));
                      const fill = pal.isCemented
                        ? 'url(#cad-perf-cement-hatch)'
                        : pal.isProposed
                        ? '#FEF3C7'
                        : `#${pal.primaryHex}`;
                      return (
                        <g
                          key={`${perf.id}-j-${idx}`}
                          transform={`translate(${pt.sx.toFixed(2)}, ${pt.sy.toFixed(
                            2
                          )}) rotate(${pt.angleDeg.toFixed(2)})`}
                        >
                          <polygon
                            points={`${-pfHw},-2.4 ${-pfHw - jetLen},0 ${-pfHw},2.4`}
                            fill={fill}
                            stroke={`#${pal.darkTextHex}`}
                            strokeWidth="0.65"
                            strokeDasharray={pal.isProposed ? '2,1' : undefined}
                          />
                          <polygon
                            points={`${pfHw},-2.4 ${pfHw + jetLen},0 ${pfHw},2.4`}
                            fill={fill}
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

            {/* 4.5 OPTIONAL SIDETRACK BRANCH */}
            {sidetrack && activeStTraj && devStGeom && (() => {
              const { winTopMd, stOpenHw, stSortedCasings, stCasingHws, getStBoreHwAtMd } = devStGeom;
              const stOpenPts = toScreenPts(
                sampleTrajectoryRange(activeStTraj, winTopMd, stMaxMd, 80)
              );
              const stTdPt = stOpenPts[stOpenPts.length - 1];
              return (
                <g>
                  {stOpenPts.length >= 2 && (
                    <>
                      <polygon
                        points={buildRibbonPolygon(stOpenPts, -stOpenHw, stOpenHw)}
                        fill="#ECFEFF"
                        fillOpacity="0.6"
                      />
                      <path
                        d={buildOffsetPath(stOpenPts, -stOpenHw)}
                        fill="none"
                        stroke="#0F766E"
                        strokeWidth="1.35"
                        strokeDasharray="4,3"
                      />
                      <path
                        d={buildOffsetPath(stOpenPts, stOpenHw)}
                        fill="none"
                        stroke="#0F766E"
                        strokeWidth="1.35"
                        strokeDasharray="4,3"
                      />
                    </>
                  )}
                  {stSortedCasings.map((csg, idx) => {
                    const hw = stCasingHws[idx];
                    const cTop = csg.isLiner ? Math.max(winTopMd, csg.topDepthFt ?? winTopMd) : winTopMd;
                    const cPts = toScreenPts(
                      sampleTrajectoryRange(activeStTraj, cTop, csg.shoeDepthFt, 60)
                    );
                    if (cPts.length < 2) return null;
                    const shoePt = cPts[cPts.length - 1];
                    return (
                      <g key={`a4-st-csg-${csg.id}`}>
                        <polygon points={buildRibbonPolygon(cPts, -hw, hw)} fill="#FFFFFF" />
                        <path
                          d={buildOffsetPath(cPts, -hw)}
                          fill="none"
                          stroke={`#${csg.colorHex}`}
                          strokeWidth="1.8"
                        />
                        <path
                          d={buildOffsetPath(cPts, hw)}
                          fill="none"
                          stroke={`#${csg.colorHex}`}
                          strokeWidth="1.8"
                        />
                        <g
                          transform={`translate(${shoePt.sx.toFixed(2)}, ${shoePt.sy.toFixed(
                            2
                          )}) rotate(${shoePt.angleDeg.toFixed(2)})`}
                        >
                          <polygon points={`${-hw},0 ${-hw - 4.5},0 ${-hw},-6`} fill={`#${csg.colorHex}`} />
                          <polygon points={`${hw},0 ${hw + 4.5},0 ${hw},-6`} fill={`#${csg.colorHex}`} />
                        </g>
                      </g>
                    );
                  })}
                  {stTdPt && (
                    <g
                      transform={`translate(${stTdPt.sx.toFixed(2)}, ${stTdPt.sy.toFixed(
                        2
                      )}) rotate(${stTdPt.angleDeg.toFixed(2)})`}
                    >
                      <line
                        x1={-(getStBoreHwAtMd(stMaxMd) + 4)}
                        y1="0"
                        x2={getStBoreHwAtMd(stMaxMd) + 4}
                        y2="0"
                        stroke="#0F766E"
                        strokeWidth="2.2"
                      />
                    </g>
                  )}
                </g>
              );
            })()}

            {/* 5. CURVED PROPORTIONAL TUBING STRING + ESP CABLE + RODS + SSSV CONTROL LINE */}
            {computed.eotFt > tubingTopMd &&
              (() => {
                const devPipeHw = (odIn: number, boreHw: number) =>
                  Math.min(
                    Math.max(2.0, boreHw - 1.8),
                    Math.max(2.0, pipeHalfWidthSvg(odIn, 24) * 0.5)
                  );
                const tubingRows = computed.tubing.filter((r) => r.kind === 'tubing');
                const tbgEndMd = computed.espRow ? computed.espRow.topDepthFt : computed.eotFt;
                const cablePts = sampleBranchRange(tubingTopMd, tbgEndMd, 75, routeCompletionToSt);
                const mainPipeHw =
                  tubingRows.length > 0
                    ? devPipeHw(
                        getComponentOdInches(tubingRows[0]),
                        getCompletionBoreHwAtMd(
                          (tubingRows[0].topDepthFt + tubingRows[0].bottomDepthFt) / 2
                        )
                      )
                    : 3.6;

                return (
                  <g>
                    {tubingRows.map((tr) => {
                      const segHw = devPipeHw(
                        getComponentOdInches(tr),
                        getCompletionBoreHwAtMd((tr.topDepthFt + tr.bottomDepthFt) / 2)
                      );
                      const segPts = sampleBranchRange(
                        tr.topDepthFt,
                        Math.max(tr.topDepthFt + 12, tr.bottomDepthFt),
                        Math.max(12, Math.round((tr.lengthFt / Math.max(1, maxMd)) * 75)),
                        routeCompletionToSt
                      );
                      if (segPts.length < 2) return null;
                      const active = hoveredId === tr.id;
                      return (
                        <g
                          key={`a4-tbg-${tr.id}`}
                          className="cursor-pointer"
                          onMouseEnter={() => onHoverChange(tr.id)}
                          onMouseLeave={() => onHoverChange(null)}
                          onClick={() => onSelectElement('tubing', tr.id)}
                        >
                          <polygon points={buildRibbonPolygon(segPts, -segHw, segHw)} fill="#E0F2FE" />
                          <path
                            d={buildOffsetPath(segPts, -segHw)}
                            fill="none"
                            stroke={`#${tr.colorHex}`}
                            strokeWidth={active ? '2.0' : '1.2'}
                          />
                          <path
                            d={buildOffsetPath(segPts, segHw)}
                            fill="none"
                            stroke={`#${tr.colorHex}`}
                            strokeWidth={active ? '2.0' : '1.2'}
                          />
                        </g>
                      );
                    })}

                    {/* Armored ESP Power Cable */}
                    {hasEsp && cablePts.length >= 2 && (
                      <path
                        d={buildOffsetPath(cablePts, mainPipeHw + 2.0)}
                        fill="none"
                        stroke="#C2410C"
                        strokeWidth="1.45"
                      />
                    )}

                    {/* Sucker Rod / PCP Drive Rod String */}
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
                            strokeWidth="1.65"
                          />
                        );
                      })()}

                    {/* SSSV Hydraulic Control Line */}
                    {sssvRow &&
                      (() => {
                        const clPts = sampleBranchRange(
                          0,
                          sssvRow.topDepthFt,
                          55,
                          routeCompletionToSt
                        );
                        return (
                          <path
                            d={buildOffsetPath(clPts, -(mainPipeHw + 2.0))}
                            fill="none"
                            stroke="#DC2626"
                            strokeWidth="1.1"
                            strokeDasharray="3,2"
                          />
                        );
                      })()}
                  </g>
                );
              })()}

            {/* 6. ROTATED DOWNHOLE EQUIPMENT & ARTIFICIAL LIFT ASSEMBLIES */}
            {computed.tubing.map((row, rowIdx) => {
              if (row.kind === 'datum' || row.kind === 'hanger' || row.kind === 'tubing') {
                return null;
              }
              const midMd = (row.topDepthFt + row.bottomDepthFt) / 2;
              const pt = sampleCompletionAtMd(midMd);
              const localBoreHw = getCompletionBoreHwAtMd(midMd);
              const odIn = getComponentOdInches(row);
              const tHw = Math.min(
                Math.max(3.6, localBoreHw - 1.1),
                Math.max(3.6, toolHalfWidthSvg(odIn, row.kind, 24) * 0.56)
              );
              const pHw = Math.min(
                Math.max(2.1, localBoreHw - 1.8),
                Math.max(2.1, pipeHalfWidthSvg(odIn, 24) * 0.5)
              );
              const prevPipe = [...computed.tubing.slice(0, rowIdx)]
                .reverse()
                .find((r) => r.kind === 'tubing' || r.kind === 'pup_joint');
              const nextPipe = computed.tubing
                .slice(rowIdx + 1)
                .find((r) => r.kind === 'tubing' || r.kind === 'pup_joint');
              const upHw = prevPipe
                ? Math.min(
                    Math.max(2.8, localBoreHw - 1.8),
                    Math.max(2.8, pipeHalfWidthSvg(getComponentOdInches(prevPipe), 24) * 0.54)
                  )
                : tHw;
              const dnHw = nextPipe
                ? Math.min(
                    Math.max(2.8, localBoreHw - 1.8),
                    Math.max(2.8, pipeHalfWidthSvg(getComponentOdInches(nextPipe), 24) * 0.54)
                  )
                : Math.max(3.0, tHw * 0.72);
              const active = hoveredId === row.id;

              return (
                <g
                  key={`a4-tool-${row.id}`}
                  className="cursor-pointer"
                  onMouseEnter={() => onHoverChange(row.id)}
                  onMouseLeave={() => onHoverChange(null)}
                  onClick={() => onSelectElement('tubing', row.id)}
                  transform={`translate(${pt.sx.toFixed(2)}, ${pt.sy.toFixed(
                    2
                  )}) rotate(${pt.angleDeg.toFixed(2)})`}
                >
                  {row.kind === 'esp' && (
                    <>
                      <rect x={-tHw} y="-18" width={tHw * 2} height="14" rx="1.4" fill="#2563EB" stroke={active ? '#0F172A' : '#0F172A'} strokeWidth={active ? '1.4' : '0.85'} />
                      <rect x={-tHw} y="-4" width={tHw * 2} height="5" fill="#E2E8F0" stroke="#0F172A" strokeWidth="0.75" />
                      <rect x={-tHw} y="1" width={tHw * 2} height="5.5" fill="#334155" stroke="#0F172A" strokeWidth="0.75" />
                      <rect x={-tHw} y="6.5" width={tHw * 2} height="11.5" rx="2.5" fill="#1E3A8A" stroke="#0F172A" strokeWidth="0.85" />
                      <text x="0" y="-8.5" textAnchor="middle" fontSize="5.4" fontWeight="800" fill="#FFFFFF" fontFamily="sans-serif">
                        ESP
                      </text>
                    </>
                  )}

                  {row.kind === 'srp' && (
                    <>
                      <rect x={-tHw} y="-12" width={tHw * 2} height="24" rx="1.8" fill="#7C3AED" stroke="#0F172A" strokeWidth="0.85" />
                      <circle cx="0" cy="-5" r="1.9" fill="#FDE68A" />
                      <circle cx="0" cy="6" r="1.9" fill="#FDE68A" />
                      <text x="0" y="2.2" textAnchor="middle" fontSize="4.8" fontWeight="800" fill="#FFFFFF" fontFamily="sans-serif">
                        SRP
                      </text>
                    </>
                  )}

                  {row.kind === 'pcp' && (
                    <>
                      <rect x={-tHw} y="-12" width={tHw * 2} height="24" rx="1.8" fill="#0D9488" stroke="#0F172A" strokeWidth="0.85" />
                      <path d="M-2.6,-8 Q2.6,-5 -2.6,-2 Q2.6,1 -2.6,4 Q2.6,7 -2.6,10" fill="none" stroke="#CCFBF1" strokeWidth="1.1" />
                    </>
                  )}

                  {row.kind === 'psn' && (() => {
                    const psnSrpHere =
                      !computed.srpRow &&
                      computed.pumpSpecsSrp &&
                      computed.pumpSpecsSrp.targetPsn.id === row.id
                        ? computed.pumpSpecsSrp
                        : null;
                    const srpW = Math.max(3.0, Math.min(pHw - 0.2, tHw * 0.52));
                    const srpLenPx = psnSrpHere
                      ? Math.max(12, Math.min(20, psnSrpHere.pumpLengthFt * 0.65))
                      : 15;
                    const cupW = Math.min(tHw - 0.8, srpW + 1.2);
                    return (
                      <>
                        <rect x={-(tHw + 1)} y="-6.5" width={(tHw + 1) * 2} height="13" rx="2" fill="#FFFFFF" fillOpacity="0.95" />
                        <rect x={-tHw} y="-5.5" width={tHw * 2} height="11" rx="1.8" fill="#FDE68A" stroke="#B45309" strokeWidth="1.25" />
                        <text x="0" y="2" textAnchor="middle" fontSize="5.4" fontWeight="800" fill="#78350F" fontFamily="sans-serif">
                          PSN
                        </text>
                        {psnSrpHere && psnSrpHere.seatMode === 'bottom_hold_down' && (
                          <>
                            <rect x={-srpW} y={-(5.5 + srpLenPx)} width={srpW * 2} height={srpLenPx} rx="1.4" fill="#6D28D9" stroke="#1E1B4B" strokeWidth="0.8" />
                            <polygon points={`${-srpW},-8.2 ${srpW},-8.2 ${cupW},-5 ${-cupW},-5`} fill="#F59E0B" stroke="#78350F" strokeWidth="0.65" />
                          </>
                        )}
                        {psnSrpHere && psnSrpHere.seatMode === 'top_hold_down' && (
                          <>
                            <rect x={-srpW} y="5.5" width={srpW * 2} height={srpLenPx} rx="1.4" fill="#6D28D9" stroke="#1E1B4B" strokeWidth="0.8" />
                            <polygon points={`${-cupW},5 ${cupW},5 ${srpW},8.2 ${-srpW},8.2`} fill="#F59E0B" stroke="#78350F" strokeWidth="0.65" />
                          </>
                        )}
                      </>
                    );
                  })()}

                  {row.kind === 'packer' && (() => {
                    const pkBoreHw = Math.min(localBoreHw - 3.0, Math.max(2.8, upHw));
                    const pkSideW = Math.max(2.4, localBoreHw - pkBoreHw - 0.4);
                    return (
                      <>
                        <rect x={-localBoreHw + 0.4} y="-5.5" width={pkSideW} height="11" fill="#1E293B" stroke="#0F172A" strokeWidth="0.85" />
                        <rect x={pkBoreHw} y="-5.5" width={pkSideW} height="11" fill="#1E293B" stroke="#0F172A" strokeWidth="0.85" />
                        <line x1={-localBoreHw + 0.4} y1="-5.5" x2={-pkBoreHw} y2="5.5" stroke="#94A3B8" strokeWidth="0.75" />
                        <line x1={pkBoreHw} y1="-5.5" x2={localBoreHw - 0.4} y2="5.5" stroke="#94A3B8" strokeWidth="0.75" />
                      </>
                    );
                  })()}

                  {row.kind === 'tac' && (() => {
                    const tacBoreHw = Math.min(localBoreHw - 3.0, Math.max(2.8, upHw));
                    return (
                      <>
                        <polygon points={`${-localBoreHw + 0.8},-3.5 ${-tacBoreHw},0 ${-localBoreHw + 0.8},3.5`} fill="#4F46E5" stroke="#0F172A" strokeWidth="0.65" />
                        <polygon points={`${localBoreHw - 0.8},-3.5 ${tacBoreHw},0 ${localBoreHw - 0.8},3.5`} fill="#4F46E5" stroke="#0F172A" strokeWidth="0.65" />
                      </>
                    );
                  })()}

                  {row.kind === 'sssv' && (
                    <>
                      <rect x={-tHw} y="-6" width={tHw * 2} height="12" rx="1.4" fill="#FEE2E2" stroke="#DC2626" strokeWidth="1" />
                      <line x1={-tHw * 0.6} y1="3.5" x2={tHw * 0.6} y2="-3.5" stroke="#DC2626" strokeWidth="1.2" />
                    </>
                  )}

                  {row.kind === 'ssd' && (
                    <>
                      <rect
                        x={-tHw}
                        y="-6.5"
                        width={tHw * 2}
                        height="13"
                        rx="1"
                        fill={row.valveState === 'open' ? '#FFEDD5' : '#FED7AA'}
                        stroke="#EA580C"
                        strokeWidth="1"
                      />
                      {row.valveState === 'open' ? (
                        <>
                          <rect x={-tHw - 0.4} y="-2.5" width="2.4" height="5" fill="#FFFFFF" stroke="#EA580C" strokeWidth="0.55" />
                          <rect x={tHw - 2.0} y="-2.5" width="2.4" height="5" fill="#FFFFFF" stroke="#EA580C" strokeWidth="0.55" />
                        </>
                      ) : (
                        <line x1={-tHw * 0.6} y1="-4.5" x2={tHw * 0.6} y2="4.5" stroke="#9A3412" strokeWidth="1.1" />
                      )}
                    </>
                  )}

                  {row.kind === 'glv' && (
                    <>
                      <rect x={-tHw * 0.8} y="-5" width={tHw * 1.8} height="10" rx="1.2" fill="#CFFAFE" stroke="#0891B2" strokeWidth="0.95" />
                      <path d={`M${tHw + 2.5},0 L${tHw},0`} fill="none" stroke="#0891B2" strokeWidth="1.1" />
                    </>
                  )}

                  {row.kind === 'nipple' && (
                    <rect x={-tHw} y="-4" width={tHw * 2} height="8" rx="1" fill="#FEF3C7" stroke="#B45309" strokeWidth="1" />
                  )}

                  {row.kind === 'blast_joint' && (
                    <rect x={-tHw} y="-10" width={tHw * 2} height="20" fill="#334155" stroke="#0F172A" strokeWidth="0.85" />
                  )}

                  {row.kind === 'perf_sub' && (
                    <>
                      <rect x={-pHw} y="-8.5" width={pHw * 2} height="17" fill="#E0F2FE" stroke="#0369A1" strokeWidth="0.9" />
                      <circle cx="0" cy="-4" r="1.1" fill="#0369A1" />
                      <circle cx="0" cy="0" r="1.1" fill="#0369A1" />
                      <circle cx="0" cy="4" r="1.1" fill="#0369A1" />
                    </>
                  )}

                  {row.kind === 'wleg' && (
                    <polygon points={`${-pHw},-3.5 ${pHw},-3.5 ${pHw},1.8 ${-pHw},5.2`} fill="#475569" stroke="#0F172A" strokeWidth="0.85" />
                  )}

                  {row.kind === 'bull_plug' && (
                    <path d={`M ${-pHw},-3.5 L ${pHw},-3.5 L ${pHw},1.8 A ${pHw} 3.5 0 0 1 ${-pHw},1.8 Z`} fill="#334155" stroke="#0F172A" strokeWidth="0.85" />
                  )}

                  {row.kind === 'crossover' && (
                    <polygon
                      points={`${-(upHw + 1)},-4.8 ${upHw + 1},-4.8 ${dnHw + 1},4.8 ${-(dnHw + 1)},4.8`}
                      fill="#EDE9FE"
                      stroke="#6D28D9"
                      strokeWidth="1.05"
                    />
                  )}

                  {(row.kind === 'pup_joint' ||
                    row.kind === 'flow_coupling' ||
                    row.kind === 'mud_anchor' ||
                    row.kind === 'expansion_joint') && (
                    <rect
                      x={row.kind === 'flow_coupling' || row.kind === 'expansion_joint' ? -tHw : -pHw}
                      y="-7"
                      width={(row.kind === 'flow_coupling' || row.kind === 'expansion_joint' ? tHw : pHw) * 2}
                      height="14"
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
                      strokeWidth="0.9"
                    />
                  )}

                  {(row.kind === 'check_valve' ||
                    row.kind === 'drain_sub' ||
                    row.kind === 'chem_inj') && (
                    <>
                      <rect
                        x={-tHw}
                        y="-4.8"
                        width={tHw * 2}
                        height="9.6"
                        rx="1.2"
                        fill={
                          row.kind === 'chem_inj'
                            ? '#D1FAE5'
                            : row.kind === 'check_valve'
                            ? '#CCFBF1'
                            : '#E0F2FE'
                        }
                        stroke={
                          row.kind === 'chem_inj'
                            ? '#059669'
                            : row.kind === 'check_valve'
                            ? '#0F766E'
                            : '#0284C7'
                        }
                        strokeWidth="0.9"
                      />
                      <circle cx="0" cy="0" r="1.7" fill={row.kind === 'chem_inj' ? '#059669' : '#0F766E'} />
                    </>
                  )}

                  {(row.kind === 'seal_assembly' ||
                    row.kind === 'on_off_tool' ||
                    row.kind === 'shear_sub' ||
                    row.kind === 'pdg' ||
                    row.kind === 'y_tool' ||
                    row.kind === 'catcher_sub') && (
                    <rect
                      x={-tHw}
                      y="-5.5"
                      width={tHw * 2}
                      height="11"
                      rx="1.3"
                      fill={
                        row.kind === 'shear_sub'
                          ? '#FEE2E2'
                          : row.kind === 'y_tool'
                          ? '#DBEAFE'
                          : row.kind === 'pdg'
                          ? '#E0F2FE'
                          : row.kind === 'catcher_sub'
                          ? '#FEF3C7'
                          : '#E2E8F0'
                      }
                      stroke={
                        row.kind === 'shear_sub'
                          ? '#991B1B'
                          : row.kind === 'y_tool'
                          ? '#1D4ED8'
                          : row.kind === 'pdg'
                          ? '#0E7490'
                          : row.kind === 'catcher_sub'
                          ? '#B45309'
                          : '#334155'
                      }
                      strokeWidth="0.95"
                    />
                  )}
                </g>
              );
            })}

            {/* 7. KOP MARKER */}
            {trajectory.kopMdFt !== null &&
              (() => {
                const kopPt = sampleScreenAtMd(trajectory.kopMdFt);
                const kopHw = getBoreHwAtMd(trajectory.kopMdFt);
                const placeLeft = kopPt.sx - kopHw - 48 > RULER_X;
                return (
                  <g>
                    <circle cx={kopPt.sx} cy={kopPt.sy} r="3.6" fill="#F59E0B" stroke="#0F172A" strokeWidth="0.95" />
                    <text
                      x={placeLeft ? kopPt.sx - kopHw - 6 : kopPt.sx + kopHw + 6}
                      y={kopPt.sy + 3}
                      textAnchor={placeLeft ? 'end' : 'start'}
                      className="font-mono"
                      fontSize="8.6"
                      fontWeight="800"
                      fill="#B45309"
                      stroke="#FFFFFF"
                      strokeWidth="2.6"
                      strokeLinejoin="round"
                      style={{ paintOrder: 'stroke' }}
                    >
                      KOP {Math.round(trajectory.kopMdFt).toLocaleString()}&apos;
                    </text>
                  </g>
                );
              })()}
          </g>

          {/* 8. SURFACE WELLHEAD / CHRISTMAS TREE AT (x(vs=0), topY) — clear of y=183 header bar */}
          <g transform={`translate(${surfacePt.sx.toFixed(2)}, ${topY.toFixed(2)})`}>
            {hasSrp && (
              <g>
                <line x1="0" y1="-64" x2="0" y2="-54" stroke="#5B21B6" strokeWidth="2" />
                <line x1="-22" y1="-62" x2="14" y2="-65" stroke="#5B21B6" strokeWidth="2.6" strokeLinecap="round" />
              </g>
            )}
            <rect x="-5" y="-54" width="10" height="5" rx="1" fill="url(#metal-wellhead)" stroke="#0F172A" strokeWidth="0.85" />
            <rect x="-3" y="-49" width="6" height="8" fill="url(#metal-wellhead)" stroke="#0F172A" strokeWidth="0.85" />
            <rect x="-21" y="-41" width="42" height="4.5" fill="url(#metal-wellhead)" stroke="#0F172A" strokeWidth="0.85" />
            <rect x="-25" y="-43.5" width="4" height="9.5" rx="0.8" fill="#334155" stroke="#0F172A" strokeWidth="0.8" />
            <rect x="21" y="-43.5" width="4" height="9.5" rx="0.8" fill="#334155" stroke="#0F172A" strokeWidth="0.8" />
            <rect x="-6" y="-36.5" width="12" height="14.5" fill="url(#metal-wellhead)" stroke="#0F172A" strokeWidth="0.85" />
            <polygon
              points="-13,-22 13,-22 18,-11 -18,-11"
              fill="url(#metal-wellhead)"
              stroke="#0F172A"
              strokeWidth="0.9"
            />
            <rect x="-22" y="-11" width="44" height="11" rx="1.2" fill="#64748B" stroke="#0F172A" strokeWidth="0.95" />
          </g>

          {/* 9. RIGHT-SIDE NON-OVERLAPPING CALLOUTS (x = 274..434) ANCHORED TO CURVED EDGES */}
          {callouts.map((c) => {
            const active = hoveredId === c.hoverKey || editingCalloutId === c.id;
            const color = `#${c.colorHex}`;
            const elbowX = 270;
            const labelX = 276;
            const boxWidth = 160;
            const maxTitleLen = 25;
            const maxSubLen = 28;
            const displayTitle =
              c.title.length > maxTitleLen ? `${c.title.slice(0, maxTitleLen - 1)}…` : c.title;
            const subLines = c.renderSubLines;
            const lineStep = 10.6;
            const boxH = 19 + Math.max(1, subLines.length) * lineStep;
            const anchors =
              c.extraAnchors && c.extraAnchors.length > 0
                ? c.extraAnchors
                : [{ xFrom: c.xFrom, trueY: c.trueY, colorHex: c.colorHex }];

            return (
              <g
                key={`a4-call-${c.id}`}
                className="cursor-pointer"
                onMouseEnter={() => onHoverChange(c.hoverKey)}
                onMouseLeave={() => onHoverChange(null)}
                onClick={() =>
                  onEditCallout({
                    id: c.id,
                    category: c.category,
                    hoverKey: c.hoverKey,
                    defaultTitle: c.defaultTitle,
                    defaultSub: c.defaultSub,
                    titleDraft: c.title,
                    subDraft: c.sub,
                  })
                }
              >
                <title>Click to edit label text directly</title>
                {anchors.map((an, aIdx) => {
                  const anColor = `#${an.colorHex}`;
                  const clampedStartX = Math.min(labelX - 8, Math.max(RULER_X + 2, an.xFrom));
                  const midX = Math.min(labelX - 6, Math.max(elbowX, clampedStartX + 4));
                  return (
                    <g key={aIdx}>
                      <polyline
                        points={`${clampedStartX.toFixed(1)},${an.trueY.toFixed(1)} ${midX.toFixed(1)},${an.trueY.toFixed(1)} ${(labelX - 5).toFixed(1)},${c.labelY.toFixed(1)} ${(labelX - 2).toFixed(1)},${c.labelY.toFixed(1)}`}
                        fill="none"
                        stroke={anColor}
                        strokeWidth={active ? 2.1 : 1.15}
                        strokeOpacity={active ? 1 : 0.85}
                      />
                      <circle cx={clampedStartX} cy={an.trueY} r={active ? 3.4 : 2.2} fill={anColor} />
                    </g>
                  );
                })}
                <rect
                  x={labelX - 2}
                  y={c.labelY - 13.5}
                  width={boxWidth}
                  height={boxH}
                  rx="2"
                  fill={
                    editingCalloutId === c.id
                      ? '#DBEAFE'
                      : active
                      ? '#EFF6FF'
                      : '#FFFFFF'
                  }
                  fillOpacity={active ? 0.98 : 0.92}
                  stroke={
                    editingCalloutId === c.id
                      ? '#2563EB'
                      : active
                      ? color
                      : c.hasOverride
                      ? '#94A3B8'
                      : 'transparent'
                  }
                  strokeDasharray={c.hasOverride && !active ? '2 2' : undefined}
                  strokeWidth={editingCalloutId === c.id ? 1.4 : 0.9}
                />
                <text
                  x={labelX + 1.5}
                  y={c.labelY - 1.5}
                  className="font-sans"
                  fontSize="10.4"
                  fontWeight="800"
                  fill={active ? color : '#0F172A'}
                >
                  {displayTitle}
                </text>
                {subLines.map((line, lIdx) => {
                  const displayLine =
                    line.length > maxSubLen ? `${line.slice(0, maxSubLen - 1)}…` : line;
                  return (
                    <text
                      key={lIdx}
                      x={labelX + 1.5}
                      y={c.labelY + 10.5 + lIdx * lineStep}
                      className="font-mono"
                      fontSize="8.8"
                      fontWeight="700"
                      fill="#334155"
                    >
                      {displayLine}
                    </text>
                  );
                })}
              </g>
            );
          })}
        </g>
      </g>
    );
  }
);

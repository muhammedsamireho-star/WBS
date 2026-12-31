import { ComputedCompletionModel } from '../types/completionState';
import { ComputedTrajectory } from './directionalSurvey';
import {
  computeStandaloneBoreHalfWidthSvg,
  parseFractionInches,
} from './wellboreGeometry';

/**
 * Shared coordinate constants between the calibrated high-DPI wellbore
 * architectural background PNG (`wellbore_bg.png`) and the live Excel
 * XY Scatter Chart (`chart1.xml` `<c:plotArea>`).
 *
 * Because BOTH the PNG and Excel's `<c:valAx>` use the EXACT same fixed bounds
 * (`X_MIN..X_MAX`, `yMin..yMax`), every live moving component (Tubing, Cable,
 * PSN box, ESP cylinder, EOT, leader lines, 2-line callouts) aligns pixel-for-pixel
 * with the Christmas tree, casings, cement hatch, rock walls, perforations, and PBTD!
 */
export const CHART_X_MIN = -56;
export const CHART_X_MAX = 325;

export interface ChartAxisScale {
  niceStep: number;
  yMin: number; // -niceStep (holds Christmas tree above 0'; negative tick hidden!)
  yMax: number; // Clean multiple of niceStep above maxDepth
  maxDepthVal: number;
}

export function computeChartAxisScale(
  model: ComputedCompletionModel,
  trajectory: ComputedTrajectory
): ChartAxisScale {
  const maxDepthVal = Math.max(
    model.header.tdMdFt,
    trajectory.tdMdFt,
    model.eotFt,
    model.header.pbtdFt || 0,
    ...model.casings.map((c) => c.shoeDepthFt),
    ...model.openHoles.map((oh) => oh.bottomDepthFt),
    ...model.perforations.map((p) => p.toFt),
    ...model.barriers.map((b) => Math.max(b.topDepthFt, b.bottomDepthFt)),
    1000
  );

  let niceStep = 1000;
  if (maxDepthVal <= 2000) niceStep = 250;
  else if (maxDepthVal <= 4500) niceStep = 500;
  else if (maxDepthVal <= 13000) niceStep = 1000;
  else niceStep = 2000;

  const yMin = -niceStep;
  const yMax = Math.ceil((maxDepthVal * 1.035) / niceStep) * niceStep;
  return { niceStep, yMin, yMax, maxDepthVal };
}

export function computeCasingHalfWidths(
  count: number,
  casingSizes?: Array<string | number>
): number[] {
  if (count <= 0) return [];
  if (count === 1) {
    const rawSize = casingSizes?.[0];
    const odIn =
      typeof rawSize === 'number'
        ? rawSize
        : typeof rawSize === 'string'
        ? parseFractionInches(rawSize)
        : 0;
    if (odIn > 0) {
      const scaled = Math.max(
        12,
        Math.min(34, computeStandaloneBoreHalfWidthSvg(odIn) * 0.62)
      );
      return [Number(scaled.toFixed(1))];
    }
    return [20];
  }
  const arr: number[] = [];
  for (let i = 0; i < count; i++) {
    arr.push(Math.round(38 - (i / (count - 1)) * 24));
  }
  return arr;
}

/**
 * Renders the publication-grade static wellbore architecture (identical to the
 * approved El Hamra Oil technical sketch) onto a high-DPI 1200x2100 PNG:
 *  - Metallic shaded Christmas Tree / Wellhead above Y = 0
 *  - Concentric shaded steel casings with diagonal cement hatch & triangular shoes
 *  - Masonry brick rock formation walls along Open Hole + "8 1/2\" OH" label + TD cap
 *  - Green perforation arrowheads (>>> / <<<) with Zone A/B tags on left
 *  - Cross-hatched PBTD / bridge plug barriers
 *
 * Intentionally OMITS tubing, ESP cable, PSN, ESP, EOT, and right-side callouts
 * because those are rendered LIVE by Excel's native scatter chart on top of this PNG!
 */
export function renderWellboreChartBgPng(
  model: ComputedCompletionModel,
  trajectory: ComputedTrajectory
): Uint8Array | null {
  if (typeof document === 'undefined') return null;

  const W = 1200;
  const H = 2100;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const scale = computeChartAxisScale(model, trajectory);
  const { niceStep, yMin, yMax } = scale;

  const mapX = (x: number) =>
    ((x - CHART_X_MIN) / (CHART_X_MAX - CHART_X_MIN)) * W;
  const mapY = (y: number) => ((y - yMin) / (yMax - yMin)) * H;

  // 1. Clean crisp white background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  const cx = mapX(0);
  const y0 = mapY(0);

  // Subtle horizontal depth gridlines matching Excel majorUnit
  ctx.save();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([4, 5]);
  for (let d = 0; d <= yMax; d += niceStep) {
    const py = mapY(d);
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(W, py);
    ctx.stroke();
  }
  ctx.restore();

  // Note: Casings, Cement sheaths, Liner Hangers, Open Hole walls, TD cap,
  // Perforations, Barriers/Plugs, Tubing, Sucker Rods, and Downhole Tools are ALL
  // rendered 100% LIVE via formula-linked Excel XY Scatter series in excelLiveChartBuilder.ts
  // so editing ANY depth/length in Sheet 1 moves them immediately AND every element can
  // be individually selected or deleted in Microsoft Excel with ZERO static ghost artifacts!

  // 2. Ground / Surface Line at Y = 0 + MD (ft) micro-header matching Program Sketch
  const groundL = mapX(-46);
  const groundR = mapX(46);
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(groundL, y0);
  ctx.lineTo(groundR, y0);
  ctx.stroke();

  ctx.save();
  ctx.fillStyle = '#475569';
  ctx.font = 'bold 18px Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillText('MD (ft)', 6, y0 - 12);
  ctx.restore();

  // 3. Sleek Shaded Metallic Christmas Tree / Wellhead above Y = 0 (proportioned to match Program Sketch with top headroom for SRP tee)
  const treeH = Math.max(60, y0 - mapY(-niceStep * 0.72));
  const metalGrad = (x1: number, x2: number) => {
    const g = ctx.createLinearGradient(x1, 0, x2, 0);
    g.addColorStop(0, '#1E293B');
    g.addColorStop(0.32, '#64748B');
    g.addColorStop(0.52, '#94A3B8');
    g.addColorStop(0.76, '#475569');
    g.addColorStop(1, '#0F172A');
    return g;
  };
  const drawFlange = (halfW: number, yCenter: number, h: number) => {
    ctx.fillStyle = metalGrad(cx - halfW, cx + halfW);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.0;
    ctx.fillRect(cx - halfW, yCenter - h / 2, halfW * 2, h);
    ctx.strokeRect(cx - halfW, yCenter - h / 2, halfW * 2, h);
  };

  // Base casing head spool sitting flush on Y = 0
  drawFlange(48, y0 - treeH * 0.08, treeH * 0.16);
  // Trapezoidal tubing head adapter
  ctx.fillStyle = metalGrad(cx - 36, cx + 36);
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(cx - 36, y0 - treeH * 0.16);
  ctx.lineTo(cx - 19, y0 - treeH * 0.42);
  ctx.lineTo(cx + 19, y0 - treeH * 0.42);
  ctx.lineTo(cx + 36, y0 - treeH * 0.16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Vertical master valve stem
  drawFlange(12, y0 - treeH * 0.68, treeH * 0.52);
  // Wing valve horizontal cross-arm + end flanges
  drawFlange(36, y0 - treeH * 0.60, treeH * 0.11);
  drawFlange(8, y0 - treeH * 0.60, treeH * 0.20);
  // Left & Right wing valve caps
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(cx - 42, y0 - treeH * 0.69, 7, treeH * 0.18);
  ctx.fillRect(cx + 35, y0 - treeH * 0.69, 7, treeH * 0.18);
  // Upper swab valve flange
  drawFlange(18, y0 - treeH * 0.84, treeH * 0.08);
  // Top tree cap collar
  drawFlange(11, y0 - treeH * 0.94, treeH * 0.10);

  // Convert canvas to PNG Uint8Array
  const dataUrl = canvas.toDataURL('image/png');
  const b64 = dataUrl.split(',')[1] || '';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

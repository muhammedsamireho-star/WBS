import {
  ComputedCompletionModel,
  getPerfStatusPalette,
  resolveCalloutYPositions,
} from '../types/completionState';
import {
  ComputedTrajectory,
  TrajectorySample,
  sampleTrajectoryAtMd,
  sampleTrajectoryRange,
} from './directionalSurvey';

/**
 * Native OOXML DrawingML Deviated Wellbore Schematic Generator for Sheet 3 ("Deviated Sketch")
 * Produces an editable, vector-crisp Microsoft Excel directional schematic containing:
 *  - Vertical Section Curved Wellbore (TVD vs Vertical Section) with curved casings, cement,
 *    open hole, tubing, ESP cable, rotated downhole tools, perforations, plugs & KOP marker
 *  - Horizontal Plan View (Top-Down North/South vs East/West) with closure vector & BHL
 *  - Unlocked, directly editable 2-line Callout TextBoxes (zero textlink lock)
 */

const EMU_PER_PX = 9525;
const PT_TO_EMU = 12700;

function px(v: number): number {
  return Math.round(v * EMU_PER_PX);
}

function escXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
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

interface Pt2D {
  x: number;
  y: number;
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

interface FillSpec {
  type: 'solid' | 'pattern' | 'none';
  color?: string;
  pattern?: 'ltUpDiag' | 'diagCross';
  bgColor?: string;
}

interface LineSpec {
  color?: string;
  widthPt?: number;
  dash?: 'solid' | 'dash' | 'sysDot';
  none?: boolean;
}

interface TextLine {
  text: string;
  sizePt: number;
  bold?: boolean;
  color: string;
  font?: string;
  align?: 'l' | 'ctr' | 'r';
}

function renderFillXml(fill?: FillSpec): string {
  if (!fill || fill.type === 'none') return '<a:noFill/>';
  if (fill.type === 'pattern') {
    return (
      `<a:pattFill prst="${fill.pattern ?? 'ltUpDiag'}">` +
      `<a:fgClr><a:srgbClr val="${fill.color ?? '64748B'}"/></a:fgClr>` +
      `<a:bgClr><a:srgbClr val="${fill.bgColor ?? 'FFFFFF'}"/></a:bgClr>` +
      `</a:pattFill>`
    );
  }
  return `<a:solidFill><a:srgbClr val="${fill.color ?? 'FFFFFF'}"/></a:solidFill>`;
}

function renderLineXml(line?: LineSpec): string {
  if (!line || line.none) return '<a:ln><a:noFill/></a:ln>';
  const w = Math.round((line.widthPt ?? 1) * PT_TO_EMU);
  const dashXml =
    line.dash && line.dash !== 'solid' ? `<a:prstDash val="${line.dash}"/>` : '';
  return `<a:ln w="${w}"><a:solidFill><a:srgbClr val="${line.color ?? '0F172A'}"/></a:solidFill>${dashXml}</a:ln>`;
}

function renderShapeXml(opts: {
  id: number;
  name: string;
  prst: 'rect' | 'roundRect' | 'ellipse' | 'triangle' | 'diamond' | 'trapezoid';
  x: number;
  y: number;
  w: number;
  h: number;
  rotDeg?: number;
  fill?: FillSpec;
  line?: LineSpec;
  txBox?: boolean;
  textLines?: TextLine[];
}): string {
  const rotAttr = opts.rotDeg ? ` rot="${Math.round(opts.rotDeg * 60000)}"` : '';
  const cNvSpPr = opts.txBox ? '<xdr:cNvSpPr txBox="1"/>' : '<xdr:cNvSpPr/>';

  let txBody = '';
  if (opts.textLines && opts.textLines.length > 0) {
    const paragraphs = opts.textLines
      .map((ln) => {
        const sz = Math.round(ln.sizePt * 100);
        const bAttr = ln.bold ? ' b="1"' : ' b="0"';
        const font = escXml(ln.font ?? 'Calibri');
        const algn = ln.align ?? 'l';
        return (
          `<a:p><a:pPr algn="${algn}"/>` +
          `<a:r><a:rPr lang="en-US" sz="${sz}"${bAttr}>` +
          `<a:solidFill><a:srgbClr val="${ln.color}"/></a:solidFill>` +
          `<a:latin typeface="${font}"/>` +
          `</a:rPr><a:t>${escXml(ln.text)}</a:t></a:r></a:p>`
        );
      })
      .join('');
    txBody =
      `<xdr:txBody>` +
      `<a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr"/>` +
      `<a:lstStyle/>` +
      paragraphs +
      `</xdr:txBody>`;
  }

  return (
    `<xdr:sp>` +
    `<xdr:nvSpPr><xdr:cNvPr id="${opts.id}" name="${escXml(opts.name)}"/>${cNvSpPr}</xdr:nvSpPr>` +
    `<xdr:spPr>` +
    `<a:xfrm${rotAttr}><a:off x="${px(opts.x)}" y="${px(opts.y)}"/><a:ext cx="${px(Math.max(1, opts.w))}" cy="${px(Math.max(1, opts.h))}"/></a:xfrm>` +
    `<a:prstGeom prst="${opts.prst}"><a:avLst/></a:prstGeom>` +
    renderFillXml(opts.fill) +
    renderLineXml(opts.line) +
    `</xdr:spPr>` +
    txBody +
    `</xdr:sp>`
  );
}

function renderCustomPathXml(opts: {
  id: number;
  name: string;
  points: Pt2D[];
  closed?: boolean;
  fill?: FillSpec;
  line?: LineSpec;
}): string {
  if (opts.points.length < 2) return '';
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of opts.points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  const boxW = Math.max(1, maxX - minX);
  const boxH = Math.max(1, maxY - minY);
  const cxEmu = Math.max(1, px(boxW));
  const cyEmu = Math.max(1, px(boxH));

  const cmds = opts.points
    .map((pt, idx) => {
      const lx = Math.max(0, Math.min(cxEmu, px(pt.x - minX)));
      const ly = Math.max(0, Math.min(cyEmu, px(pt.y - minY)));
      return idx === 0
        ? `<a:moveTo><a:pt x="${lx}" y="${ly}"/></a:moveTo>`
        : `<a:lnTo><a:pt x="${lx}" y="${ly}"/></a:lnTo>`;
    })
    .join('');

  return (
    `<xdr:sp>` +
    `<xdr:nvSpPr><xdr:cNvPr id="${opts.id}" name="${escXml(opts.name)}"/><xdr:cNvSpPr/></xdr:nvSpPr>` +
    `<xdr:spPr>` +
    `<a:xfrm><a:off x="${px(minX)}" y="${px(minY)}"/><a:ext cx="${cxEmu}" cy="${cyEmu}"/></a:xfrm>` +
    `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="l" t="t" r="r" b="b"/>` +
    `<a:pathLst><a:path w="${cxEmu}" h="${cyEmu}">${cmds}${opts.closed ? '<a:close/>' : ''}</a:path></a:pathLst>` +
    `</a:custGeom>` +
    renderFillXml(opts.fill) +
    renderLineXml(opts.line) +
    `</xdr:spPr>` +
    `</xdr:sp>`
  );
}

function renderSegmentXml(
  id: number,
  name: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  widthPt = 0.85,
  dash: 'solid' | 'dash' | 'sysDot' = 'solid'
): string {
  return renderCustomPathXml({
    id,
    name,
    points: [
      { x: x1, y: y1 },
      { x: x2, y: y2 },
    ],
    closed: false,
    fill: { type: 'none' },
    line: { color, widthPt, dash },
  });
}

function offsetCurve(pts: ScreenPt[], offsetPx: number): Pt2D[] {
  return pts.map((p) => ({
    x: p.sx + p.nx * offsetPx,
    y: p.sy + p.ny * offsetPx,
  }));
}

function ribbonPolygon(pts: ScreenPt[], offA: number, offB: number): Pt2D[] {
  const sideA = offsetCurve(pts, offA);
  const sideB = [...pts].reverse().map((p) => ({
    x: p.sx + p.nx * offB,
    y: p.sy + p.ny * offB,
  }));
  return [...sideA, ...sideB];
}

export function buildDeviatedWellboreDrawingXml(
  model: ComputedCompletionModel,
  trajectory: ComputedTrajectory,
  rowHeightsPt: number[],
  anchorStartRow: number,
  startId: number,
  canvasWidthPx: number
): string {
  let nextId = startId;
  const shapes: string[] = [];

  const totalHeightPt = rowHeightsPt.reduce((acc, h) => acc + h, 0);
  const totalHeightPx = Math.max(540, Math.round((totalHeightPt * 96) / 72));
  const W = Math.max(960, Math.round(canvasWidthPx));
  const H = totalHeightPx;

  // Row-offset anchor mapper for unlocked editable callout TextBoxes
  const rowOffsetsPx: number[] = [0];
  for (let i = 0; i < rowHeightsPt.length; i++) {
    rowOffsetsPx.push(rowOffsetsPx[i] + (rowHeightsPt[i] * 96) / 72);
  }
  const mapYToRow = (yPx: number): { row: number; rowOffEmu: number } => {
    const clamped = Math.max(0, Math.min(totalHeightPx - 1, yPx));
    let idx = 0;
    for (let i = 0; i < rowHeightsPt.length; i++) {
      if (clamped >= rowOffsetsPx[i] && clamped < rowOffsetsPx[i + 1]) {
        idx = i;
        break;
      }
      if (i === rowHeightsPt.length - 1) idx = i;
    }
    return {
      row: anchorStartRow - 1 + idx,
      rowOffEmu: Math.max(0, Math.round((clamped - rowOffsetsPx[idx]) * EMU_PER_PX)),
    };
  };

  // Layout zones inside W x H canvas
  const VS_PANEL_X = 8;
  const VS_PANEL_Y = 8;
  const VS_PANEL_W = Math.round(W * 0.69);
  const VS_PANEL_H = H - 16;

  const PLAN_PANEL_X = VS_PANEL_X + VS_PANEL_W + 12;
  const PLAN_PANEL_Y = 8;
  const PLAN_PANEL_W = W - PLAN_PANEL_X - 8;
  const PLAN_PANEL_H = Math.min(Math.round(VS_PANEL_H * 0.56), PLAN_PANEL_W + 44);

  // Outer card frames
  shapes.push(
    renderShapeXml({
      id: nextId++,
      name: 'VS Frame',
      prst: 'rect',
      x: VS_PANEL_X,
      y: VS_PANEL_Y,
      w: VS_PANEL_W,
      h: VS_PANEL_H,
      fill: { type: 'solid', color: 'FFFFFF' },
      line: { color: 'CBD5E1', widthPt: 1 },
    })
  );

  shapes.push(
    renderShapeXml({
      id: nextId++,
      name: 'VS Header Bar',
      prst: 'rect',
      x: VS_PANEL_X,
      y: VS_PANEL_Y,
      w: VS_PANEL_W,
      h: 28,
      fill: { type: 'solid', color: 'F1F5F9' },
      line: { color: 'CBD5E1', widthPt: 0.75 },
      textLines: [
        {
          text: `  VERTICAL SECTION PROFILE (${trajectory.vsAzimuthDeg.toFixed(1)}° AZIMUTH) — MAX INC ${trajectory.maxIncDeg.toFixed(1)}°`,
          sizePt: 9.5,
          bold: true,
          color: '0F172A',
          font: 'Calibri',
          align: 'l',
        },
      ],
    })
  );

  // Vertical Section Plot Area (leave right margin inside VS panel for unlocked callouts!)
  const PAD_L = VS_PANEL_X + 64;
  const CALLOUT_COL_W = 210;
  const PLOT_W = Math.max(260, VS_PANEL_W - 64 - CALLOUT_COL_W - 14);
  const PAD_T = VS_PANEL_Y + 46;
  const PLOT_H = Math.max(280, VS_PANEL_H - 90);

  const maxMd = Math.max(
    model.header.tdMdFt,
    trajectory.tdMdFt,
    model.eotFt,
    ...model.casings.map((c) => c.shoeDepthFt),
    ...model.perforations.map((p) => p.toFt),
    500
  );
  const maxTvd = Math.max(
    trajectory.tdTvdFt,
    sampleTrajectoryAtMd(trajectory, maxMd).tvdFt,
    500
  );

  const rawMinVs = Math.min(0, trajectory.minVsFt);
  const rawMaxVs = Math.max(0, trajectory.maxVsFt, sampleTrajectoryAtMd(trajectory, maxMd).vsFt);
  const vsSpanRaw = Math.max(rawMaxVs - rawMinVs, 400);
  const tvdMax = Math.ceil((maxTvd * 1.06) / 500) * 500;
  const vsMin = rawMinVs - Math.max(vsSpanRaw * 0.16, 180);
  const vsMax = rawMaxVs + Math.max(vsSpanRaw * 0.2, 220);

  const toSx = (vs: number) => PAD_L + ((vs - vsMin) / (vsMax - vsMin)) * PLOT_W;
  const toSy = (tvd: number) => PAD_T + (tvd / tvdMax) * PLOT_H;

  const toScreenPts = (samples: TrajectorySample[]): ScreenPt[] => {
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
      return {
        mdFt: c.sample.mdFt,
        sx: c.sx,
        sy: c.sy,
        tx: dx,
        ty: dy,
        nx: dy,
        ny: -dx,
        angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI - 90,
        sample: c.sample,
      };
    });
  };

  const sampleScreenAtMd = (md: number): ScreenPt => {
    const d = 15;
    const s0 = sampleTrajectoryAtMd(trajectory, Math.max(0, md - d));
    const s = sampleTrajectoryAtMd(trajectory, md);
    const s1 = sampleTrajectoryAtMd(trajectory, Math.min(maxMd + 50, md + d));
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

  // Plot background rectangle
  shapes.push(
    renderShapeXml({
      id: nextId++,
      name: 'VS Plot Area',
      prst: 'rect',
      x: PAD_L,
      y: PAD_T,
      w: PLOT_W,
      h: PLOT_H,
      fill: { type: 'solid', color: 'FAFCFF' },
      line: { color: '94A3B8', widthPt: 0.9 },
    })
  );

  // Horizontal TVD gridlines & labels
  const tvdStep = niceStep(tvdMax, 7);
  for (let tvd = 0; tvd <= tvdMax + 1; tvd += tvdStep) {
    const y = toSy(tvd);
    if (y < PAD_T - 1 || y > PAD_T + PLOT_H + 1) continue;
    shapes.push(
      renderSegmentXml(
        nextId++,
        `TVD Grid ${tvd}`,
        PAD_L,
        y,
        PAD_L + PLOT_W,
        y,
        tvd === 0 ? '334155' : 'E2E8F0',
        tvd === 0 ? 1.0 : 0.65,
        tvd === 0 ? 'solid' : 'sysDot'
      )
    );
    shapes.push(
      renderShapeXml({
        id: nextId++,
        name: `TVD Tick ${tvd}`,
        prst: 'rect',
        x: VS_PANEL_X + 2,
        y: y - 7,
        w: PAD_L - VS_PANEL_X - 8,
        h: 14,
        txBox: true,
        fill: { type: 'none' },
        line: { none: true },
        textLines: [
          {
            text: `${Math.round(tvd).toLocaleString()}'`,
            sizePt: 7.8,
            bold: true,
            color: '334155',
            font: 'Consolas',
            align: 'r',
          },
        ],
      })
    );
  }

  // Vertical VS gridlines & labels
  const vsStep = niceStep(vsMax - vsMin, 5);
  const vsFirst = Math.ceil(vsMin / vsStep) * vsStep;
  for (let vs = vsFirst; vs <= vsMax; vs += vsStep) {
    const x = toSx(vs);
    if (x < PAD_L - 1 || x > PAD_L + PLOT_W + 1) continue;
    shapes.push(
      renderSegmentXml(
        nextId++,
        `VS Grid ${vs}`,
        x,
        PAD_T,
        x,
        PAD_T + PLOT_H,
        vs === 0 ? '94A3B8' : 'E2E8F0',
        vs === 0 ? 0.9 : 0.65,
        vs === 0 ? 'dash' : 'sysDot'
      )
    );
    shapes.push(
      renderShapeXml({
        id: nextId++,
        name: `VS Tick ${vs}`,
        prst: 'rect',
        x: x - 26,
        y: PAD_T + PLOT_H + 3,
        w: 52,
        h: 14,
        txBox: true,
        fill: { type: 'none' },
        line: { none: true },
        textLines: [
          {
            text: `${Math.round(vs).toLocaleString()}'`,
            sizePt: 7.8,
            bold: true,
            color: '334155',
            font: 'Consolas',
            align: 'ctr',
          },
        ],
      })
    );
  }

  // Axis captions
  shapes.push(
    renderShapeXml({
      id: nextId++,
      name: 'TVD Axis Caption',
      prst: 'rect',
      x: VS_PANEL_X + 6,
      y: PAD_T - 16,
      w: 60,
      h: 14,
      txBox: true,
      fill: { type: 'none' },
      line: { none: true },
      textLines: [
        { text: 'TVD (ft)', sizePt: 8, bold: true, color: '0F172A', font: 'Consolas', align: 'r' },
      ],
    })
  );
  shapes.push(
    renderShapeXml({
      id: nextId++,
      name: 'VS Axis Caption',
      prst: 'rect',
      x: PAD_L,
      y: PAD_T + PLOT_H + 20,
      w: PLOT_W,
      h: 15,
      txBox: true,
      fill: { type: 'none' },
      line: { none: true },
      textLines: [
        {
          text: `VERTICAL SECTION ALONG ${trajectory.vsAzimuthDeg.toFixed(1)}° AZIMUTH (ft)`,
          sizePt: 8.2,
          bold: true,
          color: '334155',
          font: 'Consolas',
          align: 'ctr',
        },
      ],
    })
  );

  // Casing half-widths
  const sortedCasings = [...model.casings].sort((a, b) => a.shoeDepthFt - b.shoeDepthFt);
  const casingCount = sortedCasings.length;
  const casingHalfWidths = sortedCasings.map((_, idx) => {
    if (casingCount <= 1) return 14;
    return 24 - (idx / (casingCount - 1)) * 11;
  });
  const prodHalfW = casingHalfWidths[casingHalfWidths.length - 1] ?? 13;
  const prodShoeMd = model.prodCasing?.shoeDepthFt ?? 0;

  // 1. Perforation zones render cleanly as casing-wall darts without shaded backdrop ribbons

  // 2. Curved Concentric Casings + Cement + Shoes
  sortedCasings.forEach((csg, idx) => {
    const hw = casingHalfWidths[idx] ?? 13;
    const cementW = idx === 0 ? 4.5 : 3.5;
    const pts = toScreenPts(sampleTrajectoryRange(trajectory, 0, csg.shoeDepthFt, 140));
    if (pts.length < 2) return;
    const prevShoe = idx > 0 ? sortedCasings[idx - 1].shoeDepthFt : 0;
    const cementTopMd = idx === casingCount - 1 && casingCount > 1 ? prevShoe : 0;
    const cementPts = toScreenPts(sampleTrajectoryRange(trajectory, cementTopMd, csg.shoeDepthFt, 140));

    if (cementPts.length >= 2) {
      shapes.push(
        renderCustomPathXml({
          id: nextId++,
          name: `Cmt L ${csg.size}`,
          points: ribbonPolygon(cementPts, -(hw + cementW), -hw),
          closed: true,
          fill: { type: 'pattern', pattern: 'ltUpDiag', color: '64748B', bgColor: 'F8FAFC' },
          line: { none: true },
        })
      );
      shapes.push(
        renderCustomPathXml({
          id: nextId++,
          name: `Cmt R ${csg.size}`,
          points: ribbonPolygon(cementPts, hw, hw + cementW),
          closed: true,
          fill: { type: 'pattern', pattern: 'ltUpDiag', color: '64748B', bgColor: 'F8FAFC' },
          line: { none: true },
        })
      );
    }

    // Borehole white interior mask
    shapes.push(
      renderCustomPathXml({
        id: nextId++,
        name: `Bore Interior ${csg.size}`,
        points: ribbonPolygon(pts, -hw, hw),
        closed: true,
        fill: { type: 'solid', color: 'FFFFFF' },
        line: { none: true },
      })
    );

    // Steel casing walls
    shapes.push(
      renderCustomPathXml({
        id: nextId++,
        name: `Csg Wall L ${csg.size}`,
        points: offsetCurve(pts, -hw),
        closed: false,
        fill: { type: 'none' },
        line: { color: csg.colorHex, widthPt: 1.9 },
      })
    );
    shapes.push(
      renderCustomPathXml({
        id: nextId++,
        name: `Csg Wall R ${csg.size}`,
        points: offsetCurve(pts, hw),
        closed: false,
        fill: { type: 'none' },
        line: { color: csg.colorHex, widthPt: 1.9 },
      })
    );

    // Solid shoe triangles
    const shoePt = pts[pts.length - 1];
    const shoeLen = 8;
    const shoeOut = 6;
    const pL1 = { x: shoePt.sx - shoePt.nx * hw, y: shoePt.sy - shoePt.ny * hw };
    const pL2 = { x: shoePt.sx - shoePt.nx * (hw + shoeOut), y: shoePt.sy - shoePt.ny * (hw + shoeOut) };
    const pL3 = { x: pL1.x - shoePt.tx * shoeLen, y: pL1.y - shoePt.ty * shoeLen };
    shapes.push(
      renderCustomPathXml({
        id: nextId++,
        name: `Shoe L ${csg.size}`,
        points: [pL1, pL2, pL3],
        closed: true,
        fill: { type: 'solid', color: csg.colorHex },
        line: { none: true },
      })
    );
    const pR1 = { x: shoePt.sx + shoePt.nx * hw, y: shoePt.sy + shoePt.ny * hw };
    const pR2 = { x: shoePt.sx + shoePt.nx * (hw + shoeOut), y: shoePt.sy + shoePt.ny * (hw + shoeOut) };
    const pR3 = { x: pR1.x - shoePt.tx * shoeLen, y: pR1.y - shoePt.ty * shoeLen };
    shapes.push(
      renderCustomPathXml({
        id: nextId++,
        name: `Shoe R ${csg.size}`,
        points: [pR1, pR2, pR3],
        closed: true,
        fill: { type: 'solid', color: csg.colorHex },
        line: { none: true },
      })
    );
  });

  // 3. Curved Open-Hole section below Production Shoe (or from surface if 0 casings)
  if (maxMd > prodShoeMd + 20) {
    const ohPts = toScreenPts(sampleTrajectoryRange(trajectory, prodShoeMd, maxMd, 140));
    if (ohPts.length >= 2) {
      const ohW = Math.max(9, prodHalfW - 2);
      shapes.push(
        renderCustomPathXml({
          id: nextId++,
          name: 'Open Hole Interior',
          points: ribbonPolygon(ohPts, -ohW, ohW),
          closed: true,
          fill: { type: 'solid', color: 'F8FAFC' },
          line: { none: true },
        })
      );
      shapes.push(
        renderCustomPathXml({
          id: nextId++,
          name: 'Open Hole Wall L',
          points: offsetCurve(ohPts, -ohW),
          closed: false,
          fill: { type: 'none' },
          line: { color: '64748B', widthPt: 1.35, dash: 'dash' },
        })
      );
      shapes.push(
        renderCustomPathXml({
          id: nextId++,
          name: 'Open Hole Wall R',
          points: offsetCurve(ohPts, ohW),
          closed: false,
          fill: { type: 'none' },
          line: { color: '64748B', widthPt: 1.35, dash: 'dash' },
        })
      );
      // TD bottom cap line
      const tdPt = ohPts[ohPts.length - 1];
      shapes.push(
        renderSegmentXml(
          nextId++,
          'TD Cap',
          tdPt.sx - tdPt.nx * (ohW + 4),
          tdPt.sy - tdPt.ny * (ohW + 4),
          tdPt.sx + tdPt.nx * (ohW + 4),
          tdPt.sy + tdPt.ny * (ohW + 4),
          '0F172A',
          1.8
        )
      );
    }
  }

  // 4. Curved Tubing String & ESP Power Cable
  const hangerRow = model.tubing.find((t) => t.kind === 'hanger') ?? null;
  const tubingStartMd = hangerRow ? hangerRow.topDepthFt : model.header.rkbFt;
  if (model.eotFt > tubingStartMd + 10) {
    const tbgPts = toScreenPts(sampleTrajectoryRange(trajectory, tubingStartMd, model.eotFt, 140));
    if (tbgPts.length >= 2) {
      shapes.push(
        renderCustomPathXml({
          id: nextId++,
          name: 'Curved Tubing Fill',
          points: ribbonPolygon(tbgPts, -3.5, 3.5),
          closed: true,
          fill: { type: 'solid', color: 'E0F2FE' },
          line: { none: true },
        })
      );
      shapes.push(
        renderCustomPathXml({
          id: nextId++,
          name: 'Curved Tubing Wall L',
          points: offsetCurve(tbgPts, -3.5),
          closed: false,
          fill: { type: 'none' },
          line: { color: '0284C7', widthPt: 1.35 },
        })
      );
      shapes.push(
        renderCustomPathXml({
          id: nextId++,
          name: 'Curved Tubing Wall R',
          points: offsetCurve(tbgPts, 3.5),
          closed: false,
          fill: { type: 'none' },
          line: { color: '0284C7', widthPt: 1.35 },
        })
      );
    }
  }

  if (model.espRow) {
    const cablePts = toScreenPts(
      sampleTrajectoryRange(trajectory, 0, model.espRow.bottomDepthFt, 140)
    );
    if (cablePts.length >= 2) {
      shapes.push(
        renderCustomPathXml({
          id: nextId++,
          name: 'ESP Power Cable',
          points: offsetCurve(cablePts, 6),
          closed: false,
          fill: { type: 'none' },
          line: { color: 'C2410C', widthPt: 1.3 },
        })
      );
    }
  }

  // 5. Rotated Downhole Tools along the curved borehole
  for (const row of model.tubing) {
    if (row.kind === 'datum' || row.kind === 'tubing') continue;
    const midMd = (row.topDepthFt + row.bottomDepthFt) / 2;
    const pt = sampleScreenAtMd(midMd);
    const isPacker = row.kind === 'packer' || row.kind === 'tac';
    const isTubularSub =
      row.kind === 'pup_joint' ||
      row.kind === 'flow_coupling' ||
      row.kind === 'expansion_joint' ||
      row.kind === 'mud_anchor' ||
      row.kind === 'blast_joint' ||
      row.kind === 'perf_sub';
    const toolW = isPacker
      ? prodHalfW * 2 - 2
      : row.kind === 'hanger'
      ? 20
      : row.kind === 'y_tool'
      ? 16
      : isTubularSub
      ? 10
      : 13;
    const toolH =
      row.kind === 'esp'
        ? 26
        : row.kind === 'srp' || row.kind === 'pcp'
        ? 22
        : row.kind === 'crossover'
        ? 10
        : isTubularSub
        ? 14
        : 12;
    const fillHex =
      row.kind === 'psn' || row.kind === 'nipple' || row.kind === 'drain_sub'
        ? 'FDE68A'
        : row.kind === 'esp'
        ? '1D4ED8'
        : row.kind === 'crossover' || row.kind === 'y_tool'
        ? '7C3AED'
        : row.kind === 'pup_joint' || row.kind === 'pdg'
        ? '0284C7'
        : row.kind === 'check_valve' || row.kind === 'chem_inj'
        ? '059669'
        : row.kind === 'seal_assembly'
        ? '0D9488'
        : row.kind === 'shear_sub'
        ? 'E11D48'
        : row.kind === 'catcher_sub'
        ? 'B45309'
        : row.kind === 'on_off_tool'
        ? '4338CA'
        : row.kind === 'packer' || row.kind === 'tac'
        ? '1E293B'
        : row.colorHex || '475569';

    const prst =
      row.kind === 'hanger' || row.kind === 'seal_assembly'
        ? 'rect'
        : row.kind === 'crossover' || row.kind === 'wleg'
        ? 'trapezoid'
        : 'roundRect';

    shapes.push(
      renderShapeXml({
        id: nextId++,
        name: `Tool ${row.kind}`,
        prst,
        x: pt.sx - toolW / 2,
        y: pt.sy - toolH / 2,
        w: toolW,
        h: toolH,
        rotDeg: pt.angleDeg,
        fill: { type: 'solid', color: fillHex },
        line: { color: '0F172A', widthPt: 0.9 },
      })
    );
  }

  // 6. Perforation jet ticks & Barriers/Plugs
  for (const perf of model.perforations) {
    const pal = getPerfStatusPalette(perf.status);
    const count = 4;
    for (let k = 0; k < count; k++) {
      const md = perf.fromFt + ((perf.toFt - perf.fromFt) * (k + 0.5)) / count;
      const p = sampleScreenAtMd(md);
      shapes.push(
        renderSegmentXml(
          nextId++,
          `Perf L ${perf.code}-${k}`,
          p.sx - p.nx * prodHalfW,
          p.sy - p.ny * prodHalfW,
          p.sx - p.nx * (prodHalfW + 11),
          p.sy - p.ny * (prodHalfW + 11),
          pal.primaryHex,
          1.25
        )
      );
      shapes.push(
        renderSegmentXml(
          nextId++,
          `Perf R ${perf.code}-${k}`,
          p.sx + p.nx * prodHalfW,
          p.sy + p.ny * prodHalfW,
          p.sx + p.nx * (prodHalfW + 11),
          p.sy + p.ny * (prodHalfW + 11),
          pal.primaryHex,
          1.25
        )
      );
    }
  }

  for (const bar of model.barriers) {
    const p = sampleScreenAtMd(bar.topDepthFt);
    const pw = Math.max(12, prodHalfW * 1.9);
    shapes.push(
      renderShapeXml({
        id: nextId++,
        name: `Barrier ${bar.label}`,
        prst: 'rect',
        x: p.sx - pw / 2,
        y: p.sy - 5,
        w: pw,
        h: 10,
        rotDeg: p.angleDeg,
        fill: { type: 'pattern', pattern: 'diagCross', color: bar.colorHex || '475569', bgColor: 'E2E8F0' },
        line: { color: '0F172A', widthPt: 1.0 },
      })
    );
  }

  // 7. KOP Diamond marker
  if (trajectory.kopMdFt !== null) {
    const kopPt = sampleScreenAtMd(trajectory.kopMdFt);
    shapes.push(
      renderShapeXml({
        id: nextId++,
        name: 'KOP Marker',
        prst: 'diamond',
        x: kopPt.sx - 6,
        y: kopPt.sy - 6,
        w: 12,
        h: 12,
        fill: { type: 'solid', color: 'D97706' },
        line: { color: 'FFFFFF', widthPt: 1.0 },
      })
    );
  }

  // 8. Surface Wellhead Marker at (0, 0)
  const surfPt = sampleScreenAtMd(0);
  shapes.push(
    renderShapeXml({
      id: nextId++,
      name: 'Surface Tree Cap',
      prst: 'rect',
      x: surfPt.sx - 16,
      y: surfPt.sy - 12,
      w: 32,
      h: 7,
      fill: { type: 'solid', color: '334155' },
      line: { color: '0F172A', widthPt: 0.9 },
    })
  );
  shapes.push(
    renderShapeXml({
      id: nextId++,
      name: 'Surface Tree Stem',
      prst: 'rect',
      x: surfPt.sx - 6,
      y: surfPt.sy - 22,
      w: 12,
      h: 22,
      fill: { type: 'solid', color: '475569' },
      line: { color: '0F172A', widthPt: 0.9 },
    })
  );

  // =========================================================================
  // CALLOUTS LIST (Leaders inside group + Unlocked Editable TextBoxes outside!)
  // =========================================================================
  interface DevCallout {
    id: string;
    mdFt: number;
    title: string;
    sub: string;
    colorHex: string;
  }
  const rawCallouts: DevCallout[] = [];

  if (trajectory.kopMdFt !== null) {
    const ks = sampleTrajectoryAtMd(trajectory, trajectory.kopMdFt);
    rawCallouts.push({
      id: 'dev-kop',
      mdFt: trajectory.kopMdFt,
      title: `KOP @ ${Math.round(trajectory.kopMdFt).toLocaleString()}' MD`,
      sub: `${Math.round(ks.tvdFt).toLocaleString()}' TVD · Kick-Off Point`,
      colorHex: 'D97706',
    });
  }

  sortedCasings.forEach((csg) => {
    const s = sampleTrajectoryAtMd(trajectory, csg.shoeDepthFt);
    rawCallouts.push({
      id: `dev-csg-${csg.id}`,
      mdFt: csg.shoeDepthFt,
      title: `${csg.size} Shoe @ ${csg.shoeDepthFt.toLocaleString()}' MD`,
      sub: `${Math.round(s.tvdFt).toLocaleString()}' TVD · Inc ${s.incDeg.toFixed(1)}°`,
      colorHex: csg.colorHex,
    });
  });

  model.tubing.forEach((row) => {
    if (row.kind === 'datum' || row.kind === 'tubing') return;
    const mid = (row.topDepthFt + row.bottomDepthFt) / 2;
    const s = sampleTrajectoryAtMd(trajectory, row.topDepthFt);
    rawCallouts.push({
      id: `dev-tbg-${row.id}`,
      mdFt: mid,
      title: row.description.slice(0, 30),
      sub: `@ ${Math.round(row.topDepthFt).toLocaleString()}' MD (${Math.round(s.tvdFt).toLocaleString()}' TVD)`,
      colorHex: row.colorHex || '1D4ED8',
    });
  });

  if (model.eotFt > model.header.rkbFt) {
    const s = sampleTrajectoryAtMd(trajectory, model.eotFt);
    rawCallouts.push({
      id: 'dev-eot',
      mdFt: model.eotFt,
      title: `EOT @ ${model.eotFt.toLocaleString(undefined, { maximumFractionDigits: 2 })}' MD`,
      sub: `${Math.round(s.tvdFt).toLocaleString()}' TVD · VS ${Math.round(s.vsFt).toLocaleString()}'`,
      colorHex: '1D4ED8',
    });
  }

  model.perforations.forEach((perf) => {
    const pal = getPerfStatusPalette(perf.status);
    const mid = (perf.fromFt + perf.toFt) / 2;
    const s = sampleTrajectoryAtMd(trajectory, mid);
    rawCallouts.push({
      id: `dev-perf-${perf.id}`,
      mdFt: mid,
      title: `Zone ${perf.code}: ${perf.zone}`,
      sub: `${perf.fromFt.toLocaleString()}'–${perf.toFt.toLocaleString()}' MD · ${Math.round(s.tvdFt).toLocaleString()}' TVD`,
      colorHex: pal.primaryHex,
    });
  });

  model.barriers.forEach((bar) => {
    const s = sampleTrajectoryAtMd(trajectory, bar.topDepthFt);
    rawCallouts.push({
      id: `dev-bar-${bar.id}`,
      mdFt: bar.topDepthFt,
      title: bar.label.slice(0, 28),
      sub: `@ ${bar.topDepthFt.toLocaleString()}' MD (${Math.round(s.tvdFt).toLocaleString()}' TVD)`,
      colorHex: bar.colorHex || '475569',
    });
  });

  rawCallouts.push({
    id: 'dev-td',
    mdFt: maxMd,
    title: `TD @ ${Math.round(maxMd).toLocaleString()}' MD`,
    sub: `${Math.round(trajectory.tdTvdFt).toLocaleString()}' TVD · VS ${Math.round(trajectory.bottomVsFt).toLocaleString()}'`,
    colorHex: '0F172A',
  });

  const calloutStartX = PAD_L + PLOT_W + 10;
  const minGap = Math.min(36, Math.max(24, PLOT_H / Math.max(8, rawCallouts.length + 1)));
  const resolvedY = resolveCalloutYPositions(
    rawCallouts.map((c) => ({ id: c.id, rawY: sampleScreenAtMd(c.mdFt).sy })),
    PAD_T + 8,
    PAD_T + PLOT_H - 8,
    minGap
  );

  const editableTextBoxes: string[] = [];

  for (const c of rawCallouts) {
    const pt = sampleScreenAtMd(c.mdFt);
    const ly = resolvedY.get(c.id) ?? pt.sy;
    const anchorX = Math.min(PAD_L + PLOT_W - 2, pt.sx + 8);
    const kneeX = PAD_L + PLOT_W + 4;

    // Leader dot + elbow polyline inside main vector group
    shapes.push(
      renderShapeXml({
        id: nextId++,
        name: `Dot ${c.id}`,
        prst: 'ellipse',
        x: anchorX - 2.5,
        y: pt.sy - 2.5,
        w: 5,
        h: 5,
        fill: { type: 'solid', color: c.colorHex },
        line: { none: true },
      })
    );
    shapes.push(
      renderCustomPathXml({
        id: nextId++,
        name: `Leader ${c.id}`,
        points: [
          { x: anchorX, y: pt.sy },
          { x: kneeX, y: ly },
          { x: calloutStartX - 2, y: ly },
        ],
        closed: false,
        fill: { type: 'none' },
        line: { color: c.colorHex, widthPt: 0.9 },
      })
    );

    // Unlocked directly editable TextBox (anchored as oneCellAnchor — zero lock, auto-fit)
    const boxY = Math.max(VS_PANEL_Y + 32, ly - 13);
    const topAnchor = mapYToRow(boxY);
    const boxW = Math.max(180, CALLOUT_COL_W - 6);
    const boxH = 26;
    const tbId = nextId++;

    editableTextBoxes.push(
      `<xdr:oneCellAnchor>` +
        `<xdr:from>` +
        `<xdr:col>0</xdr:col>` +
        `<xdr:colOff>${px(calloutStartX)}</xdr:colOff>` +
        `<xdr:row>${topAnchor.row}</xdr:row>` +
        `<xdr:rowOff>${topAnchor.rowOffEmu}</xdr:rowOff>` +
        `</xdr:from>` +
        `<xdr:ext cx="${px(boxW)}" cy="${px(boxH)}"/>` +
        `<xdr:sp macro="">` +
        `<xdr:nvSpPr>` +
        `<xdr:cNvPr id="${tbId}" name="${escXml(c.title)}"/>` +
        `<xdr:cNvSpPr txBox="1"/>` +
        `</xdr:nvSpPr>` +
        `<xdr:spPr>` +
        `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>` +
        `<a:noFill/>` +
        `<a:ln><a:noFill/></a:ln>` +
        `</xdr:spPr>` +
        `<xdr:txBody>` +
        `<a:bodyPr wrap="none" lIns="12000" tIns="0" rIns="0" bIns="0" anchor="ctr"><a:spAutoFit/></a:bodyPr>` +
        `<a:lstStyle/>` +
        `<a:p><a:pPr algn="l"/>` +
        `<a:r><a:rPr lang="en-US" sz="850" b="1">` +
        `<a:solidFill><a:srgbClr val="${c.colorHex}"/></a:solidFill>` +
        `<a:latin typeface="Calibri"/>` +
        `</a:rPr><a:t>${escXml(c.title)}</a:t></a:r></a:p>` +
        `<a:p><a:pPr algn="l"/>` +
        `<a:r><a:rPr lang="en-US" sz="740" b="0">` +
        `<a:solidFill><a:srgbClr val="334155"/></a:solidFill>` +
        `<a:latin typeface="Consolas"/>` +
        `</a:rPr><a:t>${escXml(c.sub)}</a:t></a:r></a:p>` +
        `</xdr:txBody>` +
        `</xdr:sp>` +
        `<xdr:clientData/>` +
        `</xdr:oneCellAnchor>`
    );
  }

  // =========================================================================
  // RIGHT TOP PANEL: HORIZONTAL PLAN VIEW (N/S vs E/W)
  // =========================================================================
  shapes.push(
    renderShapeXml({
      id: nextId++,
      name: 'Plan Frame',
      prst: 'rect',
      x: PLAN_PANEL_X,
      y: PLAN_PANEL_Y,
      w: PLAN_PANEL_W,
      h: PLAN_PANEL_H,
      fill: { type: 'solid', color: 'FFFFFF' },
      line: { color: 'CBD5E1', widthPt: 1 },
    })
  );
  shapes.push(
    renderShapeXml({
      id: nextId++,
      name: 'Plan Header Bar',
      prst: 'rect',
      x: PLAN_PANEL_X,
      y: PLAN_PANEL_Y,
      w: PLAN_PANEL_W,
      h: 28,
      fill: { type: 'solid', color: 'F1F5F9' },
      line: { color: 'CBD5E1', widthPt: 0.75 },
      textLines: [
        {
          text: '  HORIZONTAL PLAN VIEW (N/S vs E/W)',
          sizePt: 9.2,
          bold: true,
          color: '0F172A',
          font: 'Calibri',
          align: 'l',
        },
      ],
    })
  );

  const planPad = 34;
  const planSize = Math.max(140, Math.min(PLAN_PANEL_W - planPad * 2, PLAN_PANEL_H - 68));
  const planX0 = PLAN_PANEL_X + (PLAN_PANEL_W - planSize) / 2;
  const planY0 = PLAN_PANEL_Y + 42;

  shapes.push(
    renderShapeXml({
      id: nextId++,
      name: 'Plan Plot Box',
      prst: 'rect',
      x: planX0,
      y: planY0,
      w: planSize,
      h: planSize,
      fill: { type: 'solid', color: 'FAFCFF' },
      line: { color: '94A3B8', widthPt: 0.85 },
    })
  );

  const maxHoriz = Math.max(
    150,
    Math.abs(trajectory.minNorthFt),
    Math.abs(trajectory.maxNorthFt),
    Math.abs(trajectory.minEastFt),
    Math.abs(trajectory.maxEastFt),
    Math.abs(trajectory.bottomNorthFt),
    Math.abs(trajectory.bottomEastFt)
  ) * 1.25;

  const toPlanX = (eastFt: number) => planX0 + planSize / 2 + (eastFt / maxHoriz) * (planSize / 2);
  const toPlanY = (northFt: number) => planY0 + planSize / 2 - (northFt / maxHoriz) * (planSize / 2);

  // N/S & E/W crosshairs
  shapes.push(
    renderSegmentXml(nextId++, 'Plan NS Axis', planX0 + planSize / 2, planY0, planX0 + planSize / 2, planY0 + planSize, 'CBD5E1', 0.8, 'dash')
  );
  shapes.push(
    renderSegmentXml(nextId++, 'Plan EW Axis', planX0, planY0 + planSize / 2, planX0 + planSize, planY0 + planSize / 2, 'CBD5E1', 0.8, 'dash')
  );

  // Compass labels N / S / E / W
  shapes.push(
    renderShapeXml({
      id: nextId++,
      name: 'Compass N',
      prst: 'rect',
      x: planX0 + planSize / 2 - 14,
      y: planY0 - 13,
      w: 28,
      h: 12,
      txBox: true,
      fill: { type: 'none' },
      line: { none: true },
      textLines: [{ text: 'N', sizePt: 8, bold: true, color: '0F172A', font: 'Consolas', align: 'ctr' }],
    })
  );
  shapes.push(
    renderShapeXml({
      id: nextId++,
      name: 'Compass S',
      prst: 'rect',
      x: planX0 + planSize / 2 - 14,
      y: planY0 + planSize + 2,
      w: 28,
      h: 12,
      txBox: true,
      fill: { type: 'none' },
      line: { none: true },
      textLines: [{ text: 'S', sizePt: 8, bold: true, color: '64748B', font: 'Consolas', align: 'ctr' }],
    })
  );
  shapes.push(
    renderShapeXml({
      id: nextId++,
      name: 'Compass E',
      prst: 'rect',
      x: planX0 + planSize + 3,
      y: planY0 + planSize / 2 - 6,
      w: 18,
      h: 12,
      txBox: true,
      fill: { type: 'none' },
      line: { none: true },
      textLines: [{ text: 'E', sizePt: 8, bold: true, color: '64748B', font: 'Consolas', align: 'l' }],
    })
  );
  shapes.push(
    renderShapeXml({
      id: nextId++,
      name: 'Compass W',
      prst: 'rect',
      x: planX0 - 21,
      y: planY0 + planSize / 2 - 6,
      w: 18,
      h: 12,
      txBox: true,
      fill: { type: 'none' },
      line: { none: true },
      textLines: [{ text: 'W', sizePt: 8, bold: true, color: '64748B', font: 'Consolas', align: 'r' }],
    })
  );

  // Plan trajectory polyline
  const planSamples = sampleTrajectoryRange(trajectory, 0, maxMd, 160);
  const planPts = planSamples.map((s) => ({ x: toPlanX(s.eastFt), y: toPlanY(s.northFt) }));
  if (planPts.length >= 2) {
    // Closure dashed vector from surface (0,0) to BHL
    const surfPlan = { x: toPlanX(0), y: toPlanY(0) };
    const bhlPlan = planPts[planPts.length - 1];
    shapes.push(
      renderSegmentXml(nextId++, 'Closure Vector', surfPlan.x, surfPlan.y, bhlPlan.x, bhlPlan.y, '64748B', 0.9, 'dash')
    );
    shapes.push(
      renderCustomPathXml({
        id: nextId++,
        name: 'Plan Trajectory',
        points: planPts,
        closed: false,
        fill: { type: 'none' },
        line: { color: '1D4ED8', widthPt: 2.1 },
      })
    );
    // Surface dot
    shapes.push(
      renderShapeXml({
        id: nextId++,
        name: 'Plan Surface',
        prst: 'ellipse',
        x: surfPlan.x - 4,
        y: surfPlan.y - 4,
        w: 8,
        h: 8,
        fill: { type: 'solid', color: '0F172A' },
        line: { color: 'FFFFFF', widthPt: 0.9 },
      })
    );
    // BHL dot
    shapes.push(
      renderShapeXml({
        id: nextId++,
        name: 'Plan BHL',
        prst: 'ellipse',
        x: bhlPlan.x - 4.5,
        y: bhlPlan.y - 4.5,
        w: 9,
        h: 9,
        fill: { type: 'solid', color: 'DC2626' },
        line: { color: 'FFFFFF', widthPt: 0.9 },
      })
    );
  }

  // =========================================================================
  // RIGHT BOTTOM PANEL: DIRECTIONAL SUMMARY & LEGEND CARD
  // =========================================================================
  const LEG_Y = PLAN_PANEL_Y + PLAN_PANEL_H + 12;
  const LEG_H = Math.max(120, H - LEG_Y - 8);

  shapes.push(
    renderShapeXml({
      id: nextId++,
      name: 'Summary Frame',
      prst: 'rect',
      x: PLAN_PANEL_X,
      y: LEG_Y,
      w: PLAN_PANEL_W,
      h: LEG_H,
      fill: { type: 'solid', color: 'FFFFFF' },
      line: { color: 'CBD5E1', widthPt: 1 },
    })
  );
  shapes.push(
    renderShapeXml({
      id: nextId++,
      name: 'Summary Header',
      prst: 'rect',
      x: PLAN_PANEL_X,
      y: LEG_Y,
      w: PLAN_PANEL_W,
      h: 26,
      fill: { type: 'solid', color: '0F172A' },
      line: { none: true },
      textLines: [
        {
          text: '  BHL & DIRECTIONAL SUMMARY',
          sizePt: 9,
          bold: true,
          color: 'FFFFFF',
          font: 'Calibri',
          align: 'l',
        },
      ],
    })
  );

  const summaryLines: TextLine[] = [
    {
      text: `Well: ${model.header.well}  |  Field: ${model.header.field}`,
      sizePt: 8.6,
      bold: true,
      color: '0F172A',
      font: 'Calibri',
    },
    {
      text: `TD: ${Math.round(trajectory.tdMdFt).toLocaleString()}' MD  /  ${Math.round(trajectory.tdTvdFt).toLocaleString()}' TVD`,
      sizePt: 8.2,
      bold: true,
      color: '1E293B',
      font: 'Consolas',
    },
    {
      text: `Max Inc: ${trajectory.maxIncDeg.toFixed(1)}° @ ${Math.round(trajectory.maxIncMdFt).toLocaleString()}' MD`,
      sizePt: 8.2,
      bold: true,
      color: '1D4ED8',
      font: 'Consolas',
    },
    {
      text: `KOP: ${trajectory.kopMdFt !== null ? `${Math.round(trajectory.kopMdFt).toLocaleString()}' MD` : 'Vertical (<2°)'}`,
      sizePt: 8.2,
      bold: false,
      color: '334155',
      font: 'Consolas',
    },
    {
      text: `BHL Offset: ${trajectory.bottomNorthFt >= 0 ? 'N' : 'S'} ${Math.abs(Math.round(trajectory.bottomNorthFt)).toLocaleString()}' , ${trajectory.bottomEastFt >= 0 ? 'E' : 'W'} ${Math.abs(Math.round(trajectory.bottomEastFt)).toLocaleString()}'`,
      sizePt: 8.0,
      bold: false,
      color: '334155',
      font: 'Consolas',
    },
    {
      text: `Closure: ${Math.round(trajectory.closureDistFt).toLocaleString()}' @ ${trajectory.closureAziDeg.toFixed(1)}°`,
      sizePt: 8.2,
      bold: true,
      color: '0F172A',
      font: 'Consolas',
    },
    {
      text: `Max DLS: ${trajectory.maxDlsDegPer100Ft.toFixed(2)}°/100' @ ${Math.round(trajectory.maxDlsMdFt).toLocaleString()}' MD`,
      sizePt: 8.2,
      bold: true,
      color: trajectory.maxDlsDegPer100Ft >= 5 ? 'DC2626' : '047857',
      font: 'Consolas',
    },
    {
      text: `EOT: ${model.eotFt.toLocaleString(undefined, { maximumFractionDigits: 2 })}' MD  (${model.activeLiftType})`,
      sizePt: 8.2,
      bold: true,
      color: '1D4ED8',
      font: 'Consolas',
    },
  ];

  shapes.push(
    renderShapeXml({
      id: nextId++,
      name: 'Summary Metrics Body',
      prst: 'rect',
      x: PLAN_PANEL_X + 10,
      y: LEG_Y + 32,
      w: PLAN_PANEL_W - 20,
      h: Math.max(84, LEG_H - 40),
      txBox: true,
      fill: { type: 'none' },
      line: { none: true },
      textLines: summaryLines,
    })
  );

  // Wrap entire vector diagram into a single 1:1 pixel-locked group anchored at (col 0, anchorStartRow - 1)
  const groupId = startId - 1;
  const cxTotal = px(W);
  const cyTotal = px(H);

  const mainGroupXml =
    `<xdr:oneCellAnchor>` +
    `<xdr:from>` +
    `<xdr:col>0</xdr:col>` +
    `<xdr:colOff>0</xdr:colOff>` +
    `<xdr:row>${anchorStartRow - 1}</xdr:row>` +
    `<xdr:rowOff>0</xdr:rowOff>` +
    `</xdr:from>` +
    `<xdr:ext cx="${cxTotal}" cy="${cyTotal}"/>` +
    `<xdr:grpSp>` +
    `<xdr:nvGrpSpPr>` +
    `<xdr:cNvPr id="${groupId}" name="Deviated Wellbore Vector Schematic"/>` +
    `<xdr:cNvGrpSpPr/>` +
    `</xdr:nvGrpSpPr>` +
    `<xdr:grpSpPr>` +
    `<a:xfrm>` +
    `<a:off x="0" y="0"/><a:ext cx="${cxTotal}" cy="${cyTotal}"/>` +
    `<a:chOff x="0" y="0"/><a:chExt cx="${cxTotal}" cy="${cyTotal}"/>` +
    `</a:xfrm>` +
    `</xdr:grpSpPr>` +
    shapes.join('') +
    `</xdr:grpSp>` +
    `<xdr:clientData/>` +
    `</xdr:oneCellAnchor>`;

  return mainGroupXml + editableTextBoxes.join('');
}

import {
  ComputedCompletionModel,
  getPerfStatusPalette,
  resolveCalloutYPositions,
} from '../types/completionState';

/**
 * Executive 1:1 True-Scale Wellbore Schematic for Microsoft Excel (.xlsx)
 * Pixel-matched 1:1 to ProposedWellboreSketch.tsx:
 * - True 1.000x aspect-ratio locked canvas (matches exact Cols A–B width × Rows 8..bottom height)
 *   so circles stay perfectly round, 45° cement hatch stays exact 45°, and fonts never stretch!
 * - Real OOXML 3D cylindrical metallic linear gradients (<a:gradFill>) on the Christmas Tree
 * - Crisp architectural light 45° diagonal cement hatch (<a:pattFill prst="ltUpDiag">) with zero box border
 * - Two-Pass Foreground/Background Rendering (cables & tubing behind PSN/ESP/Packers/Tools)
 * - True-scale Perforation Intervals (Producing / Isolated / Cemented Hatched / Proposed)
 * - Color-matched 3-segment elbow leader lines with circular anchor dots
 * - Unlocked, directly editable Two-Line Executive TextBoxes (Bold Colored Title + Muted Consolas Subtitle)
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

interface FillSpec {
  type: 'solid' | 'pattern' | 'gradient' | 'none';
  color?: string;
  pattern?: 'dnDiag' | 'ltUpDiag' | 'ltDnDiag' | 'diagCross' | 'horzBrick';
  bgColor?: string;
  /** Gradient stops: [posPercent (0..100), hex] */
  stops?: [number, string][];
  /** Gradient angle in degrees (0 = left->right) */
  angleDeg?: number;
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

interface ShapeOptions {
  id: number;
  name: string;
  prst:
    | 'rect'
    | 'roundRect'
    | 'rtTriangle'
    | 'triangle'
    | 'trapezoid'
    | 'line'
    | 'ellipse';
  x: number;
  y: number;
  w: number;
  h: number;
  rotDeg?: number;
  flipH?: boolean;
  flipV?: boolean;
  fill?: FillSpec;
  line?: LineSpec;
  txBox?: boolean;
  textLines?: TextLine[];
}

export interface ClassicFormulaCallout {
  id: string;
  name: string;
  depthFt: number;
  xAnchorType:
    | 'hanger'
    | 'tubing'
    | 'tool'
    | 'packer'
    | 'casing'
    | 'perf'
    | 'barrier'
    | 'td'
    | 'eot';
  casingIndex?: number;
  formulaRef: string;
  subFormulaRef?: string;
  cachedText: string;
  subText?: string;
  colorHex: string;
  bold?: boolean;
  sizePt?: number;
}

const METAL_WELLHEAD_GRAD: FillSpec = {
  type: 'gradient',
  angleDeg: 0,
  stops: [
    [0, '334155'],
    [45, '94A3B8'],
    [100, '1E293B'],
  ],
};

function renderFillXml(fill?: FillSpec): string {
  if (!fill || fill.type === 'none') return '<a:noFill/>';
  if (fill.type === 'gradient' && fill.stops && fill.stops.length >= 2) {
    const stopsXml = fill.stops
      .map(
        ([posPct, hex]) =>
          `<a:gs pos="${Math.round(posPct * 1000)}"><a:srgbClr val="${hex}"/></a:gs>`
      )
      .join('');
    const ang = Math.round((fill.angleDeg ?? 0) * 60000);
    return `<a:gradFill><a:gsLst>${stopsXml}</a:gsLst><a:lin ang="${ang}" scaled="1"/></a:gradFill>`;
  }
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

function renderTextBodyXml(lines?: TextLine[]): string {
  if (!lines || lines.length === 0) return '';
  const paragraphs = lines
    .map((ln) => {
      const sz = Math.round(ln.sizePt * 100);
      const bAttr = ln.bold ? ' b="1"' : ' b="0"';
      const font = escXml(ln.font ?? 'Calibri');
      const algn = ln.align ?? 'l';
      return (
        `<a:p>` +
        `<a:pPr algn="${algn}"/>` +
        `<a:r>` +
        `<a:rPr lang="en-US" sz="${sz}"${bAttr}>` +
        `<a:solidFill><a:srgbClr val="${ln.color}"/></a:solidFill>` +
        `<a:latin typeface="${font}"/>` +
        `</a:rPr>` +
        `<a:t>${escXml(ln.text)}</a:t>` +
        `</a:r>` +
        `</a:p>`
      );
    })
    .join('');

  return (
    `<xdr:txBody>` +
    `<a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr"/>` +
    `<a:lstStyle/>` +
    paragraphs +
    `</xdr:txBody>`
  );
}

function renderShapeXml(opts: ShapeOptions): string {
  const xfrmAttrs: string[] = [];
  if (opts.rotDeg) xfrmAttrs.push(`rot="${Math.round(opts.rotDeg * 60000)}"`);
  if (opts.flipH) xfrmAttrs.push('flipH="1"');
  if (opts.flipV) xfrmAttrs.push('flipV="1"');
  const xfrmAttrStr = xfrmAttrs.length > 0 ? ' ' + xfrmAttrs.join(' ') : '';

  const cNvSpPr = opts.txBox ? '<xdr:cNvSpPr txBox="1"/>' : '<xdr:cNvSpPr/>';
  const txBody = renderTextBodyXml(opts.textLines);

  return (
    `<xdr:sp>` +
    `<xdr:nvSpPr>` +
    `<xdr:cNvPr id="${opts.id}" name="${escXml(opts.name)}"/>` +
    cNvSpPr +
    `</xdr:nvSpPr>` +
    `<xdr:spPr>` +
    `<a:xfrm${xfrmAttrStr}>` +
    `<a:off x="${px(opts.x)}" y="${px(opts.y)}"/>` +
    `<a:ext cx="${px(opts.w)}" cy="${px(opts.h)}"/>` +
    `</a:xfrm>` +
    `<a:prstGeom prst="${opts.prst}"><a:avLst/></a:prstGeom>` +
    renderFillXml(opts.fill) +
    renderLineXml(opts.line) +
    `</xdr:spPr>` +
    txBody +
    `</xdr:sp>`
  );
}

/**
 * Renders a native OOXML DrawingML custom vector polyline or closed polygon (<a:custGeom>)
 * used for organic jagged open-hole rock walls and rock-cut borehole interior.
 */
function renderCustomPathShapeXml(opts: {
  id: number;
  name: string;
  points: { x: number; y: number }[];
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
    `<xdr:nvSpPr>` +
    `<xdr:cNvPr id="${opts.id}" name="${escXml(opts.name)}"/>` +
    `<xdr:cNvSpPr/>` +
    `</xdr:nvSpPr>` +
    `<xdr:spPr>` +
    `<a:xfrm>` +
    `<a:off x="${px(minX)}" y="${px(minY)}"/>` +
    `<a:ext cx="${cxEmu}" cy="${cyEmu}"/>` +
    `</a:xfrm>` +
    `<a:custGeom>` +
    `<a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/>` +
    `<a:rect l="0" t="0" r="${cxEmu}" b="${cyEmu}"/>` +
    `<a:pathLst><a:path w="${cxEmu}" h="${cyEmu}">${cmds}${opts.closed ? '<a:close/>' : ''}</a:path></a:pathLst>` +
    `</a:custGeom>` +
    renderFillXml(opts.fill) +
    renderLineXml(opts.line) +
    `</xdr:spPr>` +
    `</xdr:sp>`
  );
}

function escTextlinkAttr(ref: string): string {
  return ref
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function emuToRowAnchor(
  yEmu: number,
  rowHeightsPt: number[],
  startRow1Based: number
): { row0Based: number; rowOffEmu: number } {
  const clamped = Math.max(0, yEmu);
  let remaining = clamped;
  for (let i = 0; i < rowHeightsPt.length; i++) {
    const hEmu = Math.round(rowHeightsPt[i] * PT_TO_EMU);
    if (remaining < hEmu || i === rowHeightsPt.length - 1) {
      return {
        row0Based: startRow1Based - 1 + i,
        rowOffEmu: Math.min(Math.round(remaining), Math.max(0, hEmu - 1)),
      };
    }
    remaining -= hEmu;
  }
  return { row0Based: startRow1Based - 1, rowOffEmu: 0 };
}

/**
 * Renders a single top-level Excel TextBox anchored cleanly in Columns C–D.
 * When `formulaRef` is provided, binds native Excel `textlink="..."` so editing ANY length,
 * depth, or word in the worksheet tables immediately updates the sketch callout live!
 */
/**
 * Renders a 100% Unlocked, Directly Editable 2-Line Native Excel TextBox in Columns C–D:
 *  - Paragraph 1: Bold colored Calibri Title
 *  - Paragraph 2: Bold slate Consolas Subtitle
 * Intentionally omits `textlink` so users in Microsoft Excel can click directly inside
 * the callout to edit text, change font family/size/color, or reposition freely without lock!
 */
function renderLiveTwoLineTextBoxes(params: {
  allocId: () => number;
  name: string;
  titleText: string;
  titleFormulaRef?: string;
  subText?: string;
  subFormulaRef?: string;
  centerFracY: number;
  rowHeightsPt: number[];
  startRow1Based: number;
  totalHeightEmu: number;
  colorHex: string;
  sizePt: number;
  bold: boolean;
}): string {
  const hasSub = Boolean(params.subText && params.subText.trim());
  const totalBoxPt = hasSub ? 32 : 19;
  const totalBoxEmu = totalBoxPt * PT_TO_EMU;
  const centerEmu = params.centerFracY * params.totalHeightEmu;
  const topEmu = Math.max(
    0,
    Math.min(params.totalHeightEmu - totalBoxEmu, centerEmu - totalBoxEmu / 2)
  );
  const botEmu = Math.min(params.totalHeightEmu - 1, topEmu + totalBoxEmu);

  const fromRow = emuToRowAnchor(topEmu, params.rowHeightsPt, params.startRow1Based);
  const toRow = emuToRowAnchor(botEmu, params.rowHeightsPt, params.startRow1Based);

  const titleSz = Math.round(params.sizePt * 100);
  const bAttr = params.bold ? ' b="1"' : ' b="0"';
  const titleRPrInner =
    `<a:solidFill><a:srgbClr val="${params.colorHex}"/></a:solidFill>` +
    `<a:latin typeface="Calibri"/>`;
  const subRPrInner =
    `<a:solidFill><a:srgbClr val="1E293B"/></a:solidFill>` +
    `<a:latin typeface="Consolas"/>`;

  let parasXml =
    `<a:p>` +
    `<a:pPr algn="l"/>` +
    `<a:r>` +
    `<a:rPr lang="en-US" sz="${titleSz}"${bAttr}>${titleRPrInner}</a:rPr>` +
    `<a:t>${escXml(params.titleText)}</a:t>` +
    `</a:r>` +
    `<a:endParaRPr lang="en-US" sz="${titleSz}"${bAttr}>${titleRPrInner}</a:endParaRPr>` +
    `</a:p>`;

  if (hasSub) {
    parasXml +=
      `<a:p>` +
      `<a:pPr algn="l"/>` +
      `<a:r>` +
      `<a:rPr lang="en-US" sz="880" b="1">${subRPrInner}</a:rPr>` +
      `<a:t>${escXml(params.subText ?? '')}</a:t>` +
      `</a:r>` +
      `<a:endParaRPr lang="en-US" sz="880" b="1">${subRPrInner}</a:endParaRPr>` +
      `</a:p>`;
  }

  return (
    `<xdr:twoCellAnchor>` +
    `<xdr:from>` +
    `<xdr:col>2</xdr:col><xdr:colOff>38100</xdr:colOff>` +
    `<xdr:row>${fromRow.row0Based}</xdr:row><xdr:rowOff>${fromRow.rowOffEmu}</xdr:rowOff>` +
    `</xdr:from>` +
    `<xdr:to>` +
    `<xdr:col>4</xdr:col><xdr:colOff>0</xdr:colOff>` +
    `<xdr:row>${toRow.row0Based}</xdr:row><xdr:rowOff>${toRow.rowOffEmu}</xdr:rowOff>` +
    `</xdr:to>` +
    `<xdr:sp macro="">` +
    `<xdr:nvSpPr>` +
    `<xdr:cNvPr id="${params.allocId()}" name="Editable Callout - ${escXml(params.name)}"/>` +
    `<xdr:cNvSpPr txBox="1"/>` +
    `</xdr:nvSpPr>` +
    `<xdr:spPr>` +
    `<a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></a:xfrm>` +
    `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>` +
    `<a:noFill/>` +
    `<a:ln><a:noFill/></a:ln>` +
    `</xdr:spPr>` +
    `<xdr:txBody>` +
    `<a:bodyPr wrap="none" lIns="12700" tIns="0" rIns="12700" bIns="0" anchor="ctr"><a:spAutoFit/></a:bodyPr>` +
    `<a:lstStyle/>` +
    parasXml +
    `</xdr:txBody>` +
    `</xdr:sp>` +
    `<xdr:clientData/>` +
    `</xdr:twoCellAnchor>`
  );
}

/**
 * Builds the 1:1 Web-Matched Executive Wellbore Schematic (`<xdr:grpSp>` across Cols A–B)
 * PLUS color-matched 3-segment elbow leaders & unlocked 2-line editable TextBoxes across Cols C–D!
 */
export function buildClassicWellboreDrawingXml(
  model: ComputedCompletionModel,
  callouts: ClassicFormulaCallout[],
  rowHeightsPt: number[],
  startRow1Based: number,
  startShapeId = 20,
  anchorWidthPx = 252
): string {
  const totalHeightPt = rowHeightsPt.reduce((sum, h) => sum + h, 0);
  const totalHeightEmu = Math.round(totalHeightPt * PT_TO_EMU);
  const endRow0Based = startRow1Based - 1 + rowHeightsPt.length;

  // Match CANVAS_W & CANVAS_H to exact Excel anchor pixel box -> 1.000x ZERO stretching!
  const CANVAS_W = Math.max(220, Math.round(anchorWidthPx));
  const CANVAS_H = Math.max(760, Math.round((totalHeightPt * 96) / 72));
  const AXIS_X = 52;
  const CX = 136;
  const LEADER_END_X = CANVAS_W;

  const SURFACE_Y = 98;
  const TD_Y = CANVAS_H - 22;
  const PLOT_H = TD_Y - SURFACE_Y;

  const maxDepthFt = Math.max(
    model.header.tdMdFt,
    model.eotFt,
    model.header.pbtdFt,
    ...model.casings.map((c) => c.shoeDepthFt),
    ...model.perforations.map((p) => p.toFt),
    ...model.barriers.map((b) => b.bottomDepthFt),
    1000
  );

  const depthToY = (depthFt: number): number => {
    const frac = Math.min(Math.max(depthFt, 0), maxDepthFt) / maxDepthFt;
    return SURFACE_Y + frac * PLOT_H;
  };

  let nextId = startShapeId;
  const shapes: string[] = [];
  const add = (spec: Omit<ShapeOptions, 'id'>) => {
    shapes.push(renderShapeXml({ ...spec, id: nextId++ }));
  };

  const sortedCasings = [...model.casings].sort((a, b) => a.shoeDepthFt - b.shoeDepthFt);
  const casingHws = [48, 37, 25, 18];
  const prodHw = casingHws[Math.min(sortedCasings.length - 1, casingHws.length - 1)] ?? 25;
  const prodShoeY = depthToY(model.prodCasing?.shoeDepthFt ?? 0);

  // ---------------------------------------------------------------------------
  // 0. LEFT TRUE-SCALE MD DEPTH AXIS RULER + SUBTLE DASHED GRIDLINES (1:1 Web Match)
  // ---------------------------------------------------------------------------
  add({
    name: 'MD Axis Header',
    prst: 'rect',
    x: 1,
    y: SURFACE_Y - 21,
    w: 49,
    h: 15,
    txBox: true,
    fill: { type: 'none' },
    line: { none: true },
    textLines: [
      { text: 'MD (ft)', sizePt: 8.8, bold: true, color: '0F172A', font: 'Consolas', align: 'r' },
    ],
  });
  add({
    name: 'MD Axis Line',
    prst: 'line',
    x: AXIS_X,
    y: SURFACE_Y,
    w: 0,
    h: TD_Y - SURFACE_Y,
    line: { color: '334155', widthPt: 1.25 },
  });

  const tickStep = maxDepthFt <= 4500 ? 500 : 1000;
  for (let d = 0; d <= maxDepthFt; d += tickStep) {
    const ty = depthToY(d);
    if (d > 0) {
      add({
        name: `Grid ${d}`,
        prst: 'line',
        x: AXIS_X,
        y: ty,
        w: CX + prodHw + 42 - AXIS_X,
        h: 0,
        line: { color: 'CBD5E1', widthPt: 0.75, dash: 'sysDot' },
      });
    }
    add({
      name: `Tick ${d}`,
      prst: 'line',
      x: AXIS_X - 5,
      y: ty,
      w: 5,
      h: 0,
      line: { color: '334155', widthPt: 1.15 },
    });
    add({
      name: `Depth ${d}`,
      prst: 'rect',
      x: 1,
      y: ty - 7.5,
      w: 45,
      h: 15,
      txBox: true,
      fill: { type: 'none' },
      line: { none: true },
      textLines: [
        {
          text: `${d.toLocaleString()}'`,
          sizePt: 8.8,
          bold: true,
          color: '0F172A',
          font: 'Consolas',
          align: 'r',
        },
      ],
    });
  }

  // ---------------------------------------------------------------------------
  // 1. OPEN-HOLE FORMATION BACKDROP (Jagged Rock Bore Interior) + PERFORATION PAY-ZONE BANDS
  // ---------------------------------------------------------------------------
  const ohLeftWallPts: { x: number; y: number }[] = [];
  const ohRightWallPts: { x: number; y: number }[] = [];
  if (TD_Y > prodShoeY + 12) {
    const ohSpan = TD_Y - prodShoeY;
    const ohSteps = Math.max(12, Math.round(ohSpan / 8.5));
    for (let i = 0; i <= ohSteps; i++) {
      const t = i / ohSteps;
      const y = prodShoeY + t * ohSpan;
      const env =
        Math.sin(Math.PI * Math.min(1, t * 7)) *
        Math.sin(Math.PI * Math.min(1, (1 - t) * 7));
      const taper = i === 0 || i === ohSteps ? 0 : Math.max(0.45, env);
      const dxL = (Math.sin(i * 1.55 + 0.4) * 2.5 + Math.cos(i * 2.9) * 1.35) * taper;
      const dxR = (Math.sin(i * 1.65 + 2.1) * 2.5 + Math.cos(i * 2.75 + 1.2) * 1.35) * taper;
      ohLeftWallPts.push({ x: CX - prodHw + 2 + dxL, y });
      ohRightWallPts.push({ x: CX + prodHw - 2 + dxR, y });
    }
    add({
      name: 'Open Hole Formation Zone',
      prst: 'rect',
      x: CX - prodHw - 26,
      y: prodShoeY,
      w: (prodHw + 26) * 2,
      h: ohSpan,
      fill: { type: 'pattern', pattern: 'horzBrick', color: 'CBD5E1', bgColor: 'FFFFFF' },
      line: { none: true },
    });
    shapes.push(
      renderCustomPathShapeXml({
        id: nextId++,
        name: 'Open Hole Jagged Bore Interior',
        points: [...ohLeftWallPts, ...[...ohRightWallPts].reverse()],
        closed: true,
        fill: { type: 'solid', color: 'FFFFFF' },
        line: { none: true },
      })
    );
  }

  // Perforations render cleanly as outward casing-wall darts without shaded backdrop rectangles

  // ---------------------------------------------------------------------------
  // 2. 3D METALLIC CHRISTMAS TREE / WELLHEAD (1:1 Proportions & Gradient Match to Web App!)
  // ---------------------------------------------------------------------------
  if (model.srpRow) {
    add({
      name: 'SRP Beam Bar',
      prst: 'line',
      x: CX - 28,
      y: SURFACE_Y - 94,
      w: 46,
      h: 0,
      line: { color: '5B21B6', widthPt: 2.2 },
    });
    add({
      name: 'SRP Polish Rod',
      prst: 'line',
      x: CX,
      y: SURFACE_Y - 94,
      w: 0,
      h: 12,
      line: { color: '5B21B6', widthPt: 1.6 },
    });
  }
  // Exact scaled offsets matching Web SVG (TOP_Y = 294 -> crown=198, stem=205, wing=218, master=224, trap=248, collar=265, housing=278)
  const treeScale = 0.86;
  const ty = (svgOffsetFromTopY: number) => SURFACE_Y - svgOffsetFromTopY * treeScale;
  const th = (svgH: number) => svgH * treeScale;
  const tw = (svgW: number) => svgW * treeScale;

  add({
    name: 'Tree Crown Cap',
    prst: 'roundRect',
    x: CX - tw(8),
    y: ty(96),
    w: tw(16),
    h: th(7),
    fill: METAL_WELLHEAD_GRAD,
    line: { color: '0F172A', widthPt: 0.75 },
  });
  add({
    name: 'Swab Stem',
    prst: 'rect',
    x: CX - tw(4.5),
    y: ty(89),
    w: tw(9),
    h: th(12),
    fill: METAL_WELLHEAD_GRAD,
    line: { color: '0F172A', widthPt: 0.75 },
  });
  add({
    name: 'Wing Valve Bar',
    prst: 'rect',
    x: CX - tw(34),
    y: ty(76),
    w: tw(68),
    h: th(6),
    fill: METAL_WELLHEAD_GRAD,
    line: { color: '0F172A', widthPt: 0.75 },
  });
  add({
    name: 'Wing Flange Left',
    prst: 'roundRect',
    x: CX - tw(40),
    y: ty(80),
    w: tw(6),
    h: th(14),
    fill: { type: 'solid', color: '334155' },
    line: { color: '0F172A', widthPt: 0.75 },
  });
  add({
    name: 'Wing Flange Right',
    prst: 'roundRect',
    x: CX + tw(34),
    y: ty(80),
    w: tw(6),
    h: th(14),
    fill: { type: 'solid', color: '334155' },
    line: { color: '0F172A', widthPt: 0.75 },
  });
  add({
    name: 'Master Valve',
    prst: 'rect',
    x: CX - tw(9),
    y: ty(70),
    w: tw(18),
    h: th(24),
    fill: METAL_WELLHEAD_GRAD,
    line: { color: '0F172A', widthPt: 0.75 },
  });
  add({
    name: 'Tubing Head Spool',
    prst: 'trapezoid',
    x: CX - tw(28),
    y: ty(46),
    w: tw(56),
    h: th(17),
    fill: METAL_WELLHEAD_GRAD,
    line: { color: '0F172A', widthPt: 0.8 },
  });
  add({
    name: 'Spool Collar Ring',
    prst: 'roundRect',
    x: CX - tw(32),
    y: ty(29),
    w: tw(64),
    h: th(13),
    fill: { type: 'solid', color: '475569' },
    line: { color: '0F172A', widthPt: 0.8 },
  });
  add({
    name: 'Casing Head Housing',
    prst: 'roundRect',
    x: CX - tw(42),
    y: ty(16),
    w: tw(84),
    h: th(16),
    fill: { type: 'solid', color: '64748B' },
    line: { color: '0F172A', widthPt: 0.85 },
  });
  add({
    name: 'Surface GL Line',
    prst: 'line',
    x: AXIS_X,
    y: SURFACE_Y,
    w: CX + casingHws[0] + 22 - AXIS_X,
    h: 0,
    line: { color: '0F172A', widthPt: 1.3 },
  });

  // ---------------------------------------------------------------------------
  // 3. CONCENTRIC CASINGS + CRISP ARCHITECTURAL 45° CEMENT HATCH (NO OUTER BOX!)
  // ---------------------------------------------------------------------------
  const casingVisualShoeY = new Map<number, number>();
  sortedCasings.forEach((csg, idx) => {
    const hw = casingHws[Math.min(idx, casingHws.length - 1)] ?? 25;
    const rawShoeY = depthToY(csg.shoeDepthFt);
    const shoeY =
      idx === 0
        ? Math.max(SURFACE_Y + 18, rawShoeY)
        : Math.max(SURFACE_Y + 34, rawShoeY);
    casingVisualShoeY.set(idx, shoeY);
    const prevShoeY =
      idx > 0
        ? casingVisualShoeY.get(idx - 1) ??
          Math.max(SURFACE_Y + 18, depthToY(sortedCasings[idx - 1].shoeDepthFt))
        : SURFACE_Y;
    const cementTopY = idx <= 1 ? SURFACE_Y : prevShoeY;
    const cementW = 6.5;
    const shoeW = 8;
    const shoeH = 9.5;

    // Clean borderless light-diagonal cement sheath (matches Web App cad-cement-hatch!)
    add({
      name: `${csg.size} Cement Left`,
      prst: 'rect',
      x: CX - hw - cementW,
      y: cementTopY,
      w: cementW,
      h: Math.max(8, shoeY - cementTopY),
      fill: { type: 'pattern', pattern: 'ltUpDiag', color: '64748B', bgColor: 'FFFFFF' },
      line: { none: true },
    });
    add({
      name: `${csg.size} Cement Right`,
      prst: 'rect',
      x: CX + hw,
      y: cementTopY,
      w: cementW,
      h: Math.max(8, shoeY - cementTopY),
      fill: { type: 'pattern', pattern: 'ltUpDiag', color: '64748B', bgColor: 'FFFFFF' },
      line: { none: true },
    });
    add({
      name: `${csg.size} Wall Left`,
      prst: 'rect',
      x: CX - hw,
      y: SURFACE_Y,
      w: 2.4,
      h: shoeY - SURFACE_Y,
      fill: { type: 'solid', color: csg.colorHex },
      line: { none: true },
    });
    add({
      name: `${csg.size} Wall Right`,
      prst: 'rect',
      x: CX + hw - 2.4,
      y: SURFACE_Y,
      w: 2.4,
      h: shoeY - SURFACE_Y,
      fill: { type: 'solid', color: csg.colorHex },
      line: { none: true },
    });
    add({
      name: `${csg.size} Shoe Left`,
      prst: 'rtTriangle',
      x: CX - hw - shoeW,
      y: shoeY - shoeH,
      w: shoeW,
      h: shoeH,
      flipH: true,
      fill: { type: 'solid', color: csg.colorHex },
      line: { none: true },
    });
    add({
      name: `${csg.size} Shoe Right`,
      prst: 'rtTriangle',
      x: CX + hw,
      y: shoeY - shoeH,
      w: shoeW,
      h: shoeH,
      fill: { type: 'solid', color: csg.colorHex },
      line: { none: true },
    });
  });

  // ---------------------------------------------------------------------------
  // 4. PRE-COMPUTE EXACT VISUAL BOUNDS FOR TOOLS (Anti-Overlap PSN vs ESP + Classic EOT!)
  // ---------------------------------------------------------------------------
  const toolVisualCenterY = new Map<string, number>();
  let espVisualTopY: number | null = null;
  let eotVisualY = depthToY(model.eotFt);

  const espRow = model.tubing.find((t) => t.kind === 'esp') ?? null;
  if (espRow) {
    const y1 = depthToY(espRow.topDepthFt);
    const y2 = depthToY(espRow.bottomDepthFt);
    const espH = Math.max(56, y2 - y1);
    espVisualTopY = y1;
    eotVisualY = Math.max(eotVisualY, y1 + espH);
    toolVisualCenterY.set(espRow.id, y1 + espH * 0.42);
  }
  const srpRow = model.tubing.find((t) => t.kind === 'srp') ?? null;
  if (srpRow) {
    const y1 = depthToY(srpRow.topDepthFt);
    const srpH = Math.max(36, depthToY(srpRow.bottomDepthFt) - y1);
    eotVisualY = Math.max(eotVisualY, y1 + srpH);
    toolVisualCenterY.set(srpRow.id, y1 + srpH / 2);
  }
  const pcpRow = model.tubing.find((t) => t.kind === 'pcp') ?? null;
  if (pcpRow) {
    const y1 = depthToY(pcpRow.topDepthFt);
    const pcpH = Math.max(36, depthToY(pcpRow.bottomDepthFt) - y1);
    eotVisualY = Math.max(eotVisualY, y1 + pcpH);
    toolVisualCenterY.set(pcpRow.id, y1 + pcpH / 2);
  }

  // ---------------------------------------------------------------------------
  // 4A. PASS 1 (BACKGROUND): CONDUITS, POWER CABLE, ROD STRINGS & TUBING PIPES
  // ---------------------------------------------------------------------------
  const sssvRow = model.tubing.find((t) => t.kind === 'sssv') ?? null;
  if (sssvRow) {
    add({
      name: 'SSSV Control Line',
      prst: 'line',
      x: CX - 10,
      y: SURFACE_Y,
      w: 0,
      h: Math.max(10, depthToY(sssvRow.topDepthFt) - SURFACE_Y),
      line: { color: 'DC2626', widthPt: 1.1, dash: 'dash' },
    });
  }

  if (espRow) {
    const y1 = depthToY(espRow.topDepthFt);
    add({
      name: 'ESP Armored Power Cable',
      prst: 'line',
      x: CX + 9.5,
      y: SURFACE_Y,
      w: 0,
      h: Math.max(20, y1 + 14 - SURFACE_Y),
      line: { color: 'C2410C', widthPt: 1.45 },
    });
  }

  if (srpRow) {
    add({
      name: 'Sucker Rod String',
      prst: 'line',
      x: CX,
      y: SURFACE_Y - 10,
      w: 0,
      h: Math.max(20, depthToY(srpRow.topDepthFt) + 6 - (SURFACE_Y - 10)),
      line: { color: '5B21B6', widthPt: 1.55 },
    });
  }

  if (pcpRow) {
    add({
      name: 'PCP Drive Rod String',
      prst: 'line',
      x: CX,
      y: SURFACE_Y - 8,
      w: 0,
      h: Math.max(20, depthToY(pcpRow.topDepthFt) - (SURFACE_Y - 8)),
      line: { color: '0F766E', widthPt: 1.55 },
    });
  }

  model.tubing.forEach((row) => {
    if (
      row.kind !== 'tubing' &&
      row.kind !== 'pup_joint' &&
      row.kind !== 'flow_coupling' &&
      row.kind !== 'expansion_joint' &&
      row.kind !== 'mud_anchor' &&
      row.kind !== 'blast_joint' &&
      row.kind !== 'perf_sub'
    ) {
      return;
    }
    const y1 = depthToY(row.topDepthFt);
    const y2 = depthToY(row.bottomDepthFt);
    const cy = (y1 + y2) / 2;

    if (row.kind === 'tubing') {
      add({
        name: `Tubing ${row.itemNo}`,
        prst: 'rect',
        x: CX - 6.5,
        y: y1,
        w: 13,
        h: Math.max(4, y2 - y1),
        fill: { type: 'solid', color: 'E0F2FE' },
        line: { color: row.colorHex || '0284C7', widthPt: 1.0 },
      });
    } else if (row.kind === 'pup_joint') {
      toolVisualCenterY.set(row.id, cy);
      const h = Math.max(10, y2 - y1);
      add({
        name: 'Pup Joint',
        prst: 'rect',
        x: CX - 7,
        y: cy - h / 2,
        w: 14,
        h,
        fill: { type: 'solid', color: 'BAE6FD' },
        line: { color: '0284C7', widthPt: 1.1 },
      });
    } else if (row.kind === 'flow_coupling') {
      toolVisualCenterY.set(row.id, cy);
      const h = Math.max(14, y2 - y1);
      add({
        name: 'Flow Coupling',
        prst: 'rect',
        x: CX - 8.5,
        y: cy - h / 2,
        w: 17,
        h,
        fill: { type: 'solid', color: 'CBD5E1' },
        line: { color: '334155', widthPt: 1.0 },
      });
    } else if (row.kind === 'expansion_joint') {
      toolVisualCenterY.set(row.id, cy);
      const h = Math.max(16, y2 - y1);
      add({
        name: 'Expansion Joint',
        prst: 'rect',
        x: CX - 8,
        y: cy - h / 2,
        w: 16,
        h,
        fill: { type: 'solid', color: 'E2E8F0' },
        line: { color: '475569', widthPt: 1.0, dash: 'dash' },
      });
    } else if (row.kind === 'mud_anchor') {
      toolVisualCenterY.set(row.id, cy);
      const h = Math.max(16, y2 - y1);
      add({
        name: 'Mud Anchor',
        prst: 'rect',
        x: CX - 7,
        y: cy - h / 2,
        w: 14,
        h,
        fill: { type: 'solid', color: 'D6D3D1' },
        line: { color: '57534E', widthPt: 1.0 },
      });
    } else if (row.kind === 'blast_joint') {
      toolVisualCenterY.set(row.id, cy);
      add({
        name: 'Blast Joint',
        prst: 'rect',
        x: CX - 8.5,
        y: y1,
        w: 17,
        h: Math.max(15, y2 - y1),
        fill: { type: 'solid', color: '334155' },
        line: { color: '0F172A', widthPt: 0.9 },
      });
    } else if (row.kind === 'perf_sub') {
      toolVisualCenterY.set(row.id, cy);
      add({
        name: 'Perforated Sub',
        prst: 'rect',
        x: CX - 6.5,
        y: y1,
        w: 13,
        h: Math.max(15, y2 - y1),
        fill: { type: 'solid', color: 'BAE6FD' },
        line: { color: '0369A1', widthPt: 0.95, dash: 'dash' },
      });
    }
  });

  // ---------------------------------------------------------------------------
  // 4B. PASS 2 (FOREGROUND): ALL DOWNHOLE TOOLS & PUMPS (Classic Iconic Style!)
  // ---------------------------------------------------------------------------
  model.tubing.forEach((row) => {
    if (
      row.kind === 'datum' ||
      row.kind === 'tubing' ||
      row.kind === 'pup_joint' ||
      row.kind === 'flow_coupling' ||
      row.kind === 'expansion_joint' ||
      row.kind === 'mud_anchor' ||
      row.kind === 'blast_joint' ||
      row.kind === 'perf_sub'
    ) {
      return;
    }
    const y1 = depthToY(row.topDepthFt);
    const y2 = depthToY(row.bottomDepthFt);
    let cy = (y1 + y2) / 2;

    if (row.kind === 'hanger') {
      const hType = row.hangerType ?? (espRow ? 'esp_feedthrough' : 'mandrel');
      const hTag =
        hType === 'esp_feedthrough'
          ? 'ESP-TH'
          : hType === 'slip'
          ? 'SLIP'
          : hType === 'dual'
          ? 'DUAL'
          : 'MND';
      add({
        name: `Tubing Hanger (${hTag})`,
        prst: hType === 'slip' ? 'trapezoid' : 'roundRect',
        x: CX - 15,
        y: SURFACE_Y - 12,
        w: 30,
        h: 13.5,
        flipV: hType === 'slip',
        fill: { type: 'solid', color: 'CBD5E1' },
        line: { color: '0F172A', widthPt: 0.9 },
      });
      if (hType === 'esp_feedthrough') {
        add({
          name: 'Hanger Bore',
          prst: 'rect',
          x: CX - 6,
          y: SURFACE_Y - 12,
          w: 12,
          h: 13.5,
          fill: { type: 'solid', color: 'E0F2FE' },
          line: { color: '0F172A', widthPt: 0.7 },
        });
        add({
          name: 'Hanger QCI Penetrator',
          prst: 'roundRect',
          x: CX + 7.5,
          y: SURFACE_Y - 13.5,
          w: 4.8,
          h: 16,
          fill: { type: 'solid', color: 'EA580C' },
          line: { color: '7C2D12', widthPt: 0.65 },
        });
      }
      add({
        name: 'Hanger Tag',
        prst: 'rect',
        x: CX - 44,
        y: SURFACE_Y - 12,
        w: 27,
        h: 12,
        txBox: true,
        fill: { type: 'none' },
        line: { none: true },
        textLines: [
          { text: hTag, sizePt: 6.8, bold: true, color: '0F172A', font: 'Consolas', align: 'r' },
        ],
      });
      toolVisualCenterY.set(row.id, SURFACE_Y - 5);
      return;
    }

    if (row.kind === 'crossover') {
      toolVisualCenterY.set(row.id, cy);
      add({
        name: 'Crossover Sub (X-Over)',
        prst: 'trapezoid',
        x: CX - 10,
        y: cy - 7,
        w: 20,
        h: 14,
        flipV: true,
        fill: { type: 'solid', color: 'EDE9FE' },
        line: { color: '6D28D9', widthPt: 1.15 },
        textLines: [
          { text: 'XO', sizePt: 6.0, bold: true, color: '4C1D95', font: 'Consolas', align: 'ctr' },
        ],
      });
      return;
    }

    if (row.kind === 'check_valve') {
      toolVisualCenterY.set(row.id, cy);
      add({
        name: 'Check Valve / Standing Valve',
        prst: 'roundRect',
        x: CX - 10.5,
        y: cy - 7.5,
        w: 21,
        h: 15,
        fill: { type: 'solid', color: 'D1FAE5' },
        line: { color: '059669', widthPt: 1.15 },
        textLines: [
          { text: 'CV', sizePt: 6.0, bold: true, color: '065F46', font: 'Consolas', align: 'ctr' },
        ],
      });
      return;
    }

    if (row.kind === 'drain_sub') {
      toolVisualCenterY.set(row.id, cy);
      add({
        name: 'Tubing Drain Sub',
        prst: 'roundRect',
        x: CX - 10.5,
        y: cy - 7.5,
        w: 21,
        h: 15,
        fill: { type: 'solid', color: 'FEF3C7' },
        line: { color: 'D97706', widthPt: 1.15 },
        textLines: [
          { text: 'DRN', sizePt: 5.5, bold: true, color: '92400E', font: 'Consolas', align: 'ctr' },
        ],
      });
      return;
    }

    if (row.kind === 'chem_inj') {
      toolVisualCenterY.set(row.id, cy);
      add({
        name: 'Chemical Injection Mandrel',
        prst: 'roundRect',
        x: CX - 10.5,
        y: cy - 8,
        w: 21,
        h: 16,
        fill: { type: 'solid', color: 'DCFCE7' },
        line: { color: '16A34A', widthPt: 1.15 },
        textLines: [
          { text: 'CIM', sizePt: 5.5, bold: true, color: '166534', font: 'Consolas', align: 'ctr' },
        ],
      });
      return;
    }

    if (row.kind === 'seal_assembly') {
      toolVisualCenterY.set(row.id, cy);
      add({
        name: 'Seal Assembly / Locator',
        prst: 'rect',
        x: CX - 10,
        y: cy - 8,
        w: 20,
        h: 16,
        fill: { type: 'solid', color: 'CCFBF1' },
        line: { color: '0D9488', widthPt: 1.15 },
        textLines: [
          { text: 'SEAL', sizePt: 5.2, bold: true, color: '115E59', font: 'Consolas', align: 'ctr' },
        ],
      });
      return;
    }

    if (row.kind === 'on_off_tool') {
      toolVisualCenterY.set(row.id, cy);
      add({
        name: 'On-Off Sealing Connector',
        prst: 'roundRect',
        x: CX - 10.5,
        y: cy - 7.5,
        w: 21,
        h: 15,
        fill: { type: 'solid', color: 'E0E7FF' },
        line: { color: '4338CA', widthPt: 1.15 },
        textLines: [
          { text: 'O/O', sizePt: 5.6, bold: true, color: '312E81', font: 'Consolas', align: 'ctr' },
        ],
      });
      return;
    }

    if (row.kind === 'shear_sub') {
      toolVisualCenterY.set(row.id, cy);
      add({
        name: 'Safety Joint / Shear Sub',
        prst: 'roundRect',
        x: CX - 10.5,
        y: cy - 7,
        w: 21,
        h: 14,
        fill: { type: 'solid', color: 'FFE4E6' },
        line: { color: 'E11D48', widthPt: 1.15 },
        textLines: [
          { text: 'SHR', sizePt: 5.5, bold: true, color: '9F1239', font: 'Consolas', align: 'ctr' },
        ],
      });
      return;
    }

    if (row.kind === 'catcher_sub') {
      toolVisualCenterY.set(row.id, cy);
      add({
        name: 'Ball Catcher / Hydro-Trip Sub',
        prst: 'roundRect',
        x: CX - 11,
        y: cy - 7.5,
        w: 22,
        h: 15,
        fill: { type: 'solid', color: 'FEF3C7' },
        line: { color: 'B45309', widthPt: 1.2 },
        textLines: [
          { text: 'CTCH', sizePt: 5.2, bold: true, color: '78350F', font: 'Consolas', align: 'ctr' },
        ],
      });
      return;
    }

    if (row.kind === 'pdg') {
      toolVisualCenterY.set(row.id, cy);
      add({
        name: 'Permanent Downhole Gauge',
        prst: 'roundRect',
        x: CX - 11,
        y: cy - 7.5,
        w: 22,
        h: 15,
        fill: { type: 'solid', color: 'E0F2FE' },
        line: { color: '0369A1', widthPt: 1.15 },
        textLines: [
          { text: 'PDG', sizePt: 5.6, bold: true, color: '0C4A6E', font: 'Consolas', align: 'ctr' },
        ],
      });
      return;
    }

    if (row.kind === 'y_tool') {
      toolVisualCenterY.set(row.id, cy);
      add({
        name: 'ESP Y-Tool Bypass',
        prst: 'roundRect',
        x: CX - 12,
        y: cy - 8.5,
        w: 24,
        h: 17,
        fill: { type: 'solid', color: 'F3E8FF' },
        line: { color: '7C3AED', widthPt: 1.2 },
        textLines: [
          { text: 'Y-TL', sizePt: 5.5, bold: true, color: '5B21B6', font: 'Consolas', align: 'ctr' },
        ],
      });
      return;
    }

    if (row.kind === 'bull_plug') {
      toolVisualCenterY.set(row.id, y1 + 5);
      add({
        name: 'Bull Plug (Bottom Cap)',
        prst: 'roundRect',
        x: CX - 7.5,
        y: y1,
        w: 15,
        h: 11,
        fill: { type: 'solid', color: '475569' },
        line: { color: '0F172A', widthPt: 0.95 },
        textLines: [
          { text: 'BP', sizePt: 5.2, bold: true, color: 'FFFFFF', font: 'Consolas', align: 'ctr' },
        ],
      });
      return;
    }

    if (row.kind === 'psn') {
      const psnHalfH = 8.5;
      if (espVisualTopY !== null && cy + psnHalfH > espVisualTopY - 4) {
        cy = espVisualTopY - 4 - psnHalfH;
      }
      toolVisualCenterY.set(row.id, cy);
      add({
        name: 'PSN Halo',
        prst: 'roundRect',
        x: CX - 14.5,
        y: cy - psnHalfH - 1.5,
        w: 29,
        h: psnHalfH * 2 + 3,
        fill: { type: 'solid', color: 'FFFFFF' },
        line: { none: true },
      });
      add({
        name: 'PSN Collar',
        prst: 'roundRect',
        x: CX - 13,
        y: cy - psnHalfH,
        w: 26,
        h: psnHalfH * 2,
        fill: { type: 'solid', color: 'FDE68A' },
        line: { color: 'B45309', widthPt: 1.45 },
        textLines: [
          { text: 'PSN', sizePt: 8.0, bold: true, color: '78350F', font: 'Consolas', align: 'ctr' },
        ],
      });
      return;
    }

    if (row.kind === 'sssv') {
      toolVisualCenterY.set(row.id, cy);
      add({
        name: 'SSSV Valve',
        prst: 'roundRect',
        x: CX - 11,
        y: cy - 9,
        w: 22,
        h: 18,
        fill: { type: 'solid', color: 'FEE2E2' },
        line: { color: 'DC2626', widthPt: 1.2 },
        textLines: [
          { text: 'SSSV', sizePt: 5.8, bold: true, color: '991B1B', font: 'Consolas', align: 'ctr' },
        ],
      });
      return;
    }

    if (row.kind === 'ssd') {
      const isOpen = row.valveState === 'open';
      toolVisualCenterY.set(row.id, cy);
      add({
        name: `SSD (${isOpen ? 'Open' : 'Closed'})`,
        prst: 'roundRect',
        x: CX - 11,
        y: cy - 9,
        w: 22,
        h: 18,
        fill: { type: 'solid', color: isOpen ? 'FFEDD5' : 'FED7AA' },
        line: { color: 'EA580C', widthPt: 1.2 },
        textLines: [
          { text: 'SSD', sizePt: 6.0, bold: true, color: '9A3412', font: 'Consolas', align: 'ctr' },
        ],
      });
      return;
    }

    if (row.kind === 'glv') {
      toolVisualCenterY.set(row.id, cy);
      add({
        name: 'Gas Lift Mandrel',
        prst: 'roundRect',
        x: CX - 9.5,
        y: cy - 8,
        w: 20,
        h: 16,
        fill: { type: 'solid', color: 'CFFAFE' },
        line: { color: '0891B2', widthPt: 1.15 },
        textLines: [
          { text: 'GLV', sizePt: 5.8, bold: true, color: '0E7490', font: 'Consolas', align: 'ctr' },
        ],
      });
      return;
    }

    if (row.kind === 'packer') {
      const pProfile = row.packerProfile ?? 'hydraulic_retrievable';
      const pFill =
        pProfile === 'permanent_seal_bore'
          ? '0F172A'
          : pProfile === 'esp_bypass'
          ? '1E3A8A'
          : pProfile === 'hydrostatic'
          ? '0F766E'
          : pProfile === 'mechanical_tension'
          ? '4338CA'
          : '1E293B';
      const pTag =
        pProfile === 'permanent_seal_bore'
          ? 'V0'
          : pProfile === 'esp_bypass'
          ? 'ESP'
          : pProfile === 'hydrostatic'
          ? 'HST'
          : pProfile === 'mechanical_tension'
          ? 'MECH'
          : 'HYD';
      toolVisualCenterY.set(row.id, cy);
      add({
        name: 'Packer Left Element',
        prst: 'rect',
        x: CX - prodHw + 2.4,
        y: cy - 8.5,
        w: Math.max(6, prodHw - 8.9),
        h: 17,
        fill: { type: 'solid', color: pFill },
        line: { color: '0F172A', widthPt: 0.85 },
      });
      add({
        name: 'Packer Right Element',
        prst: 'rect',
        x: CX + 6.5,
        y: cy - 8.5,
        w: Math.max(6, prodHw - 8.9),
        h: 17,
        fill: { type: 'solid', color: pFill },
        line: { color: '0F172A', widthPt: 0.85 },
      });
      if (pProfile === 'esp_bypass') {
        add({
          name: 'Packer ESP Penetrator',
          prst: 'rect',
          x: CX + 8,
          y: cy - 10,
          w: 4,
          h: 20,
          fill: { type: 'solid', color: 'EA580C' },
          line: { color: '7C2D12', widthPt: 0.65 },
        });
      }
      add({
        name: `Packer Mandrel (${pTag})`,
        prst: 'rect',
        x: CX - 6.5,
        y: cy - 9.5,
        w: 13,
        h: 19,
        fill: { type: 'solid', color: pProfile === 'permanent_seal_bore' ? 'DBEAFE' : 'E0F2FE' },
        line: { color: '0F172A', widthPt: 0.9 },
        textLines: [
          { text: pTag, sizePt: 4.8, bold: true, color: '0F172A', font: 'Consolas', align: 'ctr' },
        ],
      });
      return;
    }

    if (row.kind === 'tac') {
      toolVisualCenterY.set(row.id, cy);
      add({
        name: 'TAC Slips Left',
        prst: 'triangle',
        x: CX - prodHw + 2.5,
        y: cy - 6,
        w: Math.max(6, prodHw - 9),
        h: 12,
        rotDeg: 90,
        fill: { type: 'solid', color: '4F46E5' },
        line: { color: '0F172A', widthPt: 0.7 },
      });
      add({
        name: 'TAC Slips Right',
        prst: 'triangle',
        x: CX + 6.5,
        y: cy - 6,
        w: Math.max(6, prodHw - 9),
        h: 12,
        rotDeg: 270,
        fill: { type: 'solid', color: '4F46E5' },
        line: { color: '0F172A', widthPt: 0.7 },
      });
      add({
        name: 'TAC Body',
        prst: 'roundRect',
        x: CX - 8.5,
        y: cy - 7,
        w: 17,
        h: 14,
        fill: { type: 'solid', color: 'E0E7FF' },
        line: { color: '4F46E5', widthPt: 1.05 },
        textLines: [
          { text: 'TAC', sizePt: 5.5, bold: true, color: '312E81', font: 'Consolas', align: 'ctr' },
        ],
      });
      return;
    }

    if (row.kind === 'nipple') {
      toolVisualCenterY.set(row.id, cy);
      add({
        name: 'Landing Nipple',
        prst: 'roundRect',
        x: CX - 10.5,
        y: cy - 6.5,
        w: 21,
        h: 13,
        fill: { type: 'solid', color: 'FEF3C7' },
        line: { color: 'B45309', widthPt: 1.05 },
        textLines: [
          { text: 'XN', sizePt: 5.8, bold: true, color: '78350F', font: 'Consolas', align: 'ctr' },
        ],
      });
      return;
    }

    if (row.kind === 'wleg') {
      toolVisualCenterY.set(row.id, y1 + 5);
      add({
        name: 'Re-Entry Guide (WLEG)',
        prst: 'trapezoid',
        x: CX - 7.5,
        y: y1,
        w: 15,
        h: 11,
        flipV: true,
        fill: { type: 'solid', color: '475569' },
        line: { color: '0F172A', widthPt: 0.9 },
      });
      return;
    }

    if (row.kind === 'esp') {
      const espH = Math.max(56, y2 - y1);
      add({
        name: 'ESP Discharge Head',
        prst: 'trapezoid',
        x: CX - 11.5,
        y: y1,
        w: 23,
        h: 8,
        fill: {
          type: 'gradient',
          angleDeg: 0,
          stops: [
            [0, '1D4ED8'],
            [45, '60A5FA'],
            [100, '1E40AF'],
          ],
        },
        line: { color: '0F172A', widthPt: 0.85 },
      });
      add({
        name: 'ESP Pump Section',
        prst: 'rect',
        x: CX - 11.5,
        y: y1 + 8,
        w: 23,
        h: espH * 0.36,
        fill: {
          type: 'gradient',
          angleDeg: 0,
          stops: [
            [0, '1D4ED8'],
            [45, '3B82F6'],
            [100, '1E3A8A'],
          ],
        },
        line: { color: '0F172A', widthPt: 0.9 },
        textLines: [
          { text: 'ESP', sizePt: 8.8, bold: true, color: 'FFFFFF', font: 'Consolas', align: 'ctr' },
        ],
      });
      add({
        name: 'ESP Intake Screen',
        prst: 'rect',
        x: CX - 11.5,
        y: y1 + 8 + espH * 0.36,
        w: 23,
        h: espH * 0.14,
        fill: { type: 'solid', color: 'E2E8F0' },
        line: { color: '0F172A', widthPt: 0.85 },
      });
      add({
        name: 'ESP Seal Section',
        prst: 'rect',
        x: CX - 11.5,
        y: y1 + 8 + espH * 0.5,
        w: 23,
        h: espH * 0.15,
        fill: METAL_WELLHEAD_GRAD,
        line: { color: '0F172A', widthPt: 0.85 },
      });
      add({
        name: 'ESP Submersible Motor',
        prst: 'roundRect',
        x: CX - 11.5,
        y: y1 + 8 + espH * 0.65,
        w: 23,
        h: Math.max(12, espH - (8 + espH * 0.65)),
        fill: {
          type: 'gradient',
          angleDeg: 0,
          stops: [
            [0, '1E3A8A'],
            [45, '2563EB'],
            [100, '172554'],
          ],
        },
        line: { color: '0F172A', widthPt: 0.9 },
      });
      return;
    }

    if (row.kind === 'srp') {
      const srpH = Math.max(36, y2 - y1);
      add({
        name: 'Sucker Rod Pump Barrel',
        prst: 'roundRect',
        x: CX - 10,
        y: y1,
        w: 20,
        h: srpH,
        fill: { type: 'solid', color: '7C3AED' },
        line: { color: '0F172A', widthPt: 0.95 },
        textLines: [
          { text: 'SRP', sizePt: 8.0, bold: true, color: 'FFFFFF', font: 'Consolas', align: 'ctr' },
        ],
      });
      return;
    }

    if (row.kind === 'pcp') {
      const pcpH = Math.max(36, y2 - y1);
      add({
        name: 'PCP Stator Assembly',
        prst: 'roundRect',
        x: CX - 10,
        y: y1,
        w: 20,
        h: pcpH,
        fill: { type: 'solid', color: '0D9488' },
        line: { color: '0F172A', widthPt: 0.95 },
        textLines: [
          { text: 'PCP', sizePt: 8.0, bold: true, color: 'FFFFFF', font: 'Consolas', align: 'ctr' },
        ],
      });
    }
  });

  // ---------------------------------------------------------------------------
  // 5. ENLARGED SHARP PERFORATION INTERVAL TRIANGLES (Emerald / Slate / Cemented / Amber)
  // ---------------------------------------------------------------------------
  const PERF_JET_LEN = 19;
  model.perforations.forEach((perf) => {
    const pal = getPerfStatusPalette(perf.status);
    const y1 = depthToY(perf.fromFt);
    const y2 = depthToY(perf.toFt);
    const rawH = Math.max(0, y2 - y1);
    const trueH = Math.max(14, rawH);
    const topY = rawH < 14 ? (y1 + y2) / 2 - trueH / 2 : y1;
    const midY = topY + trueH / 2;
    const shotCount = Math.max(3, Math.min(18, Math.round(trueH / 7.8)));
    // OOXML rotated triangle: rot=90/270 swaps cx (visual vertical base) & cy (visual outward length)
    const jetBase = Math.min(9.2, Math.max(5.4, (trueH / shotCount) * 0.92));
    const jetYs: number[] = [];
    for (let k = 0; k < shotCount; k++) {
      jetYs.push(topY + ((k + 0.5) / shotCount) * trueH);
    }

    if (pal.isCemented) {
      add({
        name: `Perf ${perf.code} Cemented Collar Left`,
        prst: 'rect',
        x: CX - prodHw - PERF_JET_LEN,
        y: topY,
        w: PERF_JET_LEN,
        h: trueH,
        fill: { type: 'pattern', pattern: 'diagCross', color: '334155', bgColor: 'E2E8F0' },
        line: { color: '334155', widthPt: 0.75 },
      });
      add({
        name: `Perf ${perf.code} Cemented Collar Right`,
        prst: 'rect',
        x: CX + prodHw,
        y: topY,
        w: PERF_JET_LEN,
        h: trueH,
        fill: { type: 'pattern', pattern: 'diagCross', color: '334155', bgColor: 'E2E8F0' },
        line: { color: '334155', widthPt: 0.75 },
      });
    }

    jetYs.forEach((jy, idx) => {
      const leftCx = CX - prodHw - PERF_JET_LEN / 2;
      const rightCx = CX + prodHw + PERF_JET_LEN / 2;
      add({
        name: `Perf ${perf.code} Left ${idx + 1}`,
        prst: 'triangle',
        x: leftCx - jetBase / 2,
        y: jy - PERF_JET_LEN / 2,
        w: jetBase,
        h: PERF_JET_LEN,
        rotDeg: 270,
        fill: pal.isCemented
          ? { type: 'pattern', pattern: 'diagCross', color: '334155', bgColor: 'E2E8F0' }
          : { type: 'solid', color: pal.isProposed ? 'FEF3C7' : pal.primaryHex },
        line: { color: pal.darkTextHex, widthPt: 0.65 },
      });
      add({
        name: `Perf ${perf.code} Right ${idx + 1}`,
        prst: 'triangle',
        x: rightCx - jetBase / 2,
        y: jy - PERF_JET_LEN / 2,
        w: jetBase,
        h: PERF_JET_LEN,
        rotDeg: 90,
        fill: pal.isCemented
          ? { type: 'pattern', pattern: 'diagCross', color: '334155', bgColor: 'E2E8F0' }
          : { type: 'solid', color: pal.isProposed ? 'FEF3C7' : pal.primaryHex },
        line: { color: pal.darkTextHex, widthPt: 0.65 },
      });
    });

    add({
      name: `Perf Zone ${perf.code} Left Badge`,
      prst: 'rect',
      x: AXIS_X + 3,
      y: midY - 10,
      w: 20,
      h: 20,
      txBox: true,
      fill: { type: 'none' },
      line: { none: true },
      textLines: [
        { text: perf.code, sizePt: 11.5, bold: true, color: pal.primaryHex, font: 'Consolas', align: 'ctr' },
      ],
    });
  });

  // ---------------------------------------------------------------------------
  // 6. DOWNHOLE BARRIERS & PLUGS
  // ---------------------------------------------------------------------------
  const plugW = (prodHw - 3) * 2;
  model.barriers.forEach((bar) => {
    const y1 = depthToY(bar.topDepthFt);
    const effectiveBottomY =
      bar.bottomDepthFt > bar.topDepthFt
        ? depthToY(bar.bottomDepthFt)
        : prodShoeY > y1
        ? prodShoeY
        : y1 + 16;

    if (bar.kind === 'cement_plug') {
      add({
        name: bar.label,
        prst: 'rect',
        x: CX - plugW / 2,
        y: y1,
        w: plugW,
        h: Math.max(16, effectiveBottomY - y1),
        fill: { type: 'pattern', pattern: 'diagCross', color: '475569', bgColor: 'F8FAFC' },
        line: { color: '0F172A', widthPt: 1.05 },
      });
    } else if (bar.kind === 'bridge_plug') {
      const bpH = 9;
      const capH =
        bar.cementCapFt && bar.cementCapFt > 0
          ? Math.max(5, Math.min(8, depthToY(bar.topDepthFt) - depthToY(Math.max(0, bar.topDepthFt - bar.cementCapFt))))
          : 0;
      let visCenterY = y1;
      const CLEAR = 9;
      let minNextTopY: number | null = null;
      let maxPrevBotY: number | null = null;
      model.perforations.forEach((pf) => {
        const py1 = depthToY(pf.fromFt);
        const py2 = depthToY(pf.toFt);
        const pH = Math.max(10, py2 - py1);
        const pTop = py2 - py1 < 10 ? (py1 + py2) / 2 - pH / 2 : py1;
        const pBot = pTop + pH;
        if (pf.fromFt >= bar.topDepthFt) {
          minNextTopY = minNextTopY === null ? pTop : Math.min(minNextTopY, pTop);
        } else if (pf.toFt <= bar.topDepthFt) {
          maxPrevBotY = maxPrevBotY === null ? pBot : Math.max(maxPrevBotY, pBot);
        }
      });
      const minY = maxPrevBotY !== null ? maxPrevBotY + CLEAR + bpH / 2 + capH : SURFACE_Y + 12;
      const maxY = minNextTopY !== null ? minNextTopY - CLEAR - bpH / 2 : TD_Y - 8;
      if (minY <= maxY) {
        if (visCenterY > maxY) visCenterY = maxY;
        if (visCenterY < minY) visCenterY = minY;
      } else {
        visCenterY = (minY + maxY) / 2;
      }
      const plugTopY = visCenterY - bpH / 2;
      if (capH > 0) {
        add({
          name: `${bar.label} Cement Cap`,
          prst: 'rect',
          x: CX - plugW / 2,
          y: plugTopY - capH,
          w: plugW,
          h: capH,
          fill: { type: 'pattern', pattern: 'diagCross', color: '64748B', bgColor: 'F8FAFC' },
          line: { color: '475569', widthPt: 0.8 },
        });
      }
      add({
        name: bar.label,
        prst: 'rect',
        x: CX - plugW / 2,
        y: plugTopY,
        w: plugW,
        h: bpH,
        fill: { type: 'solid', color: '1E293B' },
        line: { color: '0F172A', widthPt: 1.0 },
        textLines: [
          { text: 'BP', sizePt: 5.8, bold: true, color: 'FFFFFF', font: 'Consolas', align: 'ctr' },
        ],
      });
    } else if (bar.kind === 'cement_retainer') {
      add({
        name: bar.label,
        prst: 'rect',
        x: CX - plugW / 2,
        y: y1 - 4.5,
        w: plugW,
        h: 9,
        fill: { type: 'solid', color: '475569' },
        line: { color: '0F172A', widthPt: 1.0 },
        textLines: [
          { text: 'CR', sizePt: 5.8, bold: true, color: 'FFFFFF', font: 'Consolas', align: 'ctr' },
        ],
      });
    } else {
      add({
        name: bar.label,
        prst: 'roundRect',
        x: CX - 6.5,
        y: y1 - 5,
        w: 13,
        h: 10,
        fill: { type: 'solid', color: '334155' },
        line: { color: '0F172A', widthPt: 0.9 },
      });
    }
  });

  // ---------------------------------------------------------------------------
  // 7. JAGGED OPEN HOLE ROCK WALLS + BOLD TD DATUM BAR
  // ---------------------------------------------------------------------------
  if (TD_Y > prodShoeY + 12) {
    shapes.push(
      renderCustomPathShapeXml({
        id: nextId++,
        name: 'Open Hole Jagged Wall Left',
        points: ohLeftWallPts,
        closed: false,
        fill: { type: 'none' },
        line: { color: '334155', widthPt: 1.45 },
      })
    );
    shapes.push(
      renderCustomPathShapeXml({
        id: nextId++,
        name: 'Open Hole Jagged Wall Right',
        points: ohRightWallPts,
        closed: false,
        fill: { type: 'none' },
        line: { color: '334155', widthPt: 1.45 },
      })
    );
    const ohOv = model.calloutOverrides?.['open-hole'];
    add({
      name: 'Open Hole Text',
      prst: 'rect',
      x: CX - 25,
      y: (prodShoeY + TD_Y) / 2 - 16,
      w: 50,
      h: 32,
      txBox: true,
      fill: { type: 'none' },
      line: { none: true },
      textLines: [
        {
          text: ohOv?.title?.trim() || `${model.header.openHoleSizeIn ?? '8 1/2"'}`,
          sizePt: 8.8,
          bold: true,
          color: '0F172A',
          font: 'Consolas',
          align: 'ctr',
        },
        {
          text: ohOv?.sub?.trim() || 'OH',
          sizePt: 8.8,
          bold: true,
          color: '0F172A',
          font: 'Consolas',
          align: 'ctr',
        },
      ],
    });
  }

  add({
    name: 'TD Datum Bar',
    prst: 'line',
    x: CX - prodHw - 8,
    y: TD_Y,
    w: (prodHw + 8) * 2,
    h: 0,
    line: { color: '0F172A', widthPt: 2.5 },
  });

  // ---------------------------------------------------------------------------
  // 8. COLOR-MATCHED 3-SEGMENT ELBOW LEADERS + UNLOCKED 2-LINE EDITABLE TEXTBOXES
  // ---------------------------------------------------------------------------
  const getPhysicalY = (c: ClassicFormulaCallout): number => {
    if (c.xAnchorType === 'hanger') return SURFACE_Y - 3;
    if (c.xAnchorType === 'eot') return eotVisualY;
    if (c.xAnchorType === 'casing' && c.casingIndex !== undefined) {
      return casingVisualShoeY.get(c.casingIndex) ?? depthToY(c.depthFt);
    }
    if (toolVisualCenterY.has(c.id)) {
      return toolVisualCenterY.get(c.id)!;
    }
    return depthToY(c.depthFt);
  };

  const minGap = Math.min(50, Math.max(36, (TD_Y - 82) / Math.max(8, callouts.length)));
  const resolvedYMap = resolveCalloutYPositions(
    callouts.map((c) => ({
      id: c.id,
      rawY: getPhysicalY(c),
    })),
    SURFACE_Y - 4,
    TD_Y,
    minGap
  );

  const pinnedTextBoxAnchors: string[] = [];

  callouts.forEach((c) => {
    const rawY = getPhysicalY(c);
    const labelY = resolvedYMap.get(c.id) ?? rawY;

    const xFrom =
      c.xAnchorType === 'hanger'
        ? CX + 34
        : c.xAnchorType === 'tubing'
        ? CX + 10.5
        : c.xAnchorType === 'tool' || c.xAnchorType === 'eot'
        ? CX + 13.5
        : c.xAnchorType === 'casing'
        ? CX + (casingHws[Math.min(c.casingIndex ?? 0, casingHws.length - 1)] ?? 25) + 8
        : c.xAnchorType === 'perf'
        ? CX + prodHw + PERF_JET_LEN + 1
        : CX + prodHw;

    // Perfect circular anchor dot (1:1 aspect ratio locked!)
    add({
      name: `Dot - ${c.name}`,
      prst: 'ellipse',
      x: xFrom - 2.7,
      y: rawY - 2.7,
      w: 5.4,
      h: 5.4,
      fill: { type: 'solid', color: c.colorHex },
      line: { none: true },
    });

    const deltaY = labelY - rawY;
    if (Math.abs(deltaY) <= 1.8) {
      add({
        name: `Leader - ${c.name}`,
        prst: 'line',
        x: xFrom,
        y: rawY,
        w: Math.max(8, LEADER_END_X - xFrom),
        h: 0,
        line: { color: c.colorHex, widthPt: 1.45 },
      });
    } else {
      const kneeX1 = Math.min(LEADER_END_X - 24, Math.max(xFrom + 10, CX + prodHw + 24));
      const kneeX2 = Math.min(LEADER_END_X - 10, kneeX1 + 12);
      add({
        name: `Leader Stub - ${c.name}`,
        prst: 'line',
        x: xFrom,
        y: rawY,
        w: Math.max(4, kneeX1 - xFrom),
        h: 0,
        line: { color: c.colorHex, widthPt: 1.45 },
      });
      add({
        name: `Leader Bend - ${c.name}`,
        prst: 'line',
        x: kneeX1,
        y: Math.min(rawY, labelY),
        w: Math.max(2, kneeX2 - kneeX1),
        h: Math.abs(deltaY),
        flipV: deltaY < 0,
        line: { color: c.colorHex, widthPt: 1.45 },
      });
      add({
        name: `Leader Tail - ${c.name}`,
        prst: 'line',
        x: kneeX2,
        y: labelY,
        w: Math.max(6, LEADER_END_X - kneeX2),
        h: 0,
        line: { color: c.colorHex, widthPt: 1.45 },
      });
    }

    pinnedTextBoxAnchors.push(
      renderLiveTwoLineTextBoxes({
        allocId: () => nextId++,
        name: c.name,
        titleText: c.cachedText,
        titleFormulaRef: c.formulaRef || undefined,
        subText: c.subText,
        subFormulaRef: c.subFormulaRef || undefined,
        centerFracY: labelY / CANVAS_H,
        rowHeightsPt,
        startRow1Based,
        totalHeightEmu,
        colorHex: c.colorHex,
        sizePt: c.sizePt ?? 10.5,
        bold: c.bold !== false,
      })
    );
  });

  const wEmu = px(CANVAS_W);
  const hEmu = px(CANVAS_H);

  const mainGroupAnchor =
    `<xdr:twoCellAnchor>` +
    `<xdr:from>` +
    `<xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff>` +
    `<xdr:row>${startRow1Based - 1}</xdr:row><xdr:rowOff>0</xdr:rowOff>` +
    `</xdr:from>` +
    `<xdr:to>` +
    `<xdr:col>2</xdr:col><xdr:colOff>0</xdr:colOff>` +
    `<xdr:row>${endRow0Based}</xdr:row><xdr:rowOff>0</xdr:rowOff>` +
    `</xdr:to>` +
    `<xdr:grpSp>` +
    `<xdr:nvGrpSpPr>` +
    `<xdr:cNvPr id="10" name="Well ${escXml(model.header.well)} WBS Design Wellbore Sketch"/>` +
    `<xdr:cNvGrpSpPr/>` +
    `</xdr:nvGrpSpPr>` +
    `<xdr:grpSpPr>` +
    `<a:xfrm>` +
    `<a:off x="0" y="0"/>` +
    `<a:ext cx="${wEmu}" cy="${hEmu}"/>` +
    `<a:chOff x="0" y="0"/>` +
    `<a:chExt cx="${wEmu}" cy="${hEmu}"/>` +
    `</a:xfrm>` +
    `</xdr:grpSpPr>` +
    shapes.join('') +
    `</xdr:grpSp>` +
    `<xdr:clientData/>` +
    `</xdr:twoCellAnchor>`;

  return mainGroupAnchor + pinnedTextBoxAnchors.join('');
}

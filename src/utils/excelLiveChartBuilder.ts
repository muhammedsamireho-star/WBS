import ExcelJS from 'exceljs';
import {
  ComputedCompletionModel,
  buildPerfDisplayGroups,
  getPerfStatusPalette,
} from '../types/completionState';
import { ComputedTrajectory } from './directionalSurvey';
import {
  CHART_X_MAX,
  CHART_X_MIN,
  computeCasingHalfWidths,
  computeChartAxisScale,
} from './wellboreChartBgCanvas';
import {
  computeOpenHoleHalfWidth,
  getCasingRunInfo,
  getComponentOdInches,
} from './wellboreGeometry';

/**
 * Native ECMA-376 OOXML Hybrid Live XY Scatter Chart Builder for Microsoft Excel.
 *
 * Combines:
 *  1. High-DPI calibrated architectural background (`wellbore_bg.png` via `<c:plotArea><c:spPr><a:blipFill>`):
 *     exact metallic Christmas Tree, diagonal cement hatch, shaded casings with triangular shoes,
 *     masonry rock Open Hole walls + "8 1/2\" OH", green perforation arrowheads + Zone A/B tags,
 *     and cross-hatched PBTD cement plug.
 *  2. 100% LIVE formula-driven moving completion string overlay (`xl/charts/chart1.xml`):
 *     3D shaded double-walled Tubing, orange ESP Power Cable, amber-framed yellow "PSN" box,
 *     navy-framed royal-blue "ESP" cylinder, Hanger, Packers, and EOT — all moving & stretching
 *     LIVE when you edit Tubing Joints, Pump Specs lengths, or RKB!
 *  3. Executive 2-line callout labels (`Line 1 & CHAR(10) & Line 2`) driven by a LIVE Excel
 *     anti-collision solver (`RANK` / `SMALL` / `MAX` / `MIN` / `INDEX`) + 4-point CAD elbow leaders!
 *  4. Clean round Y-axis ticks (`0', 1,000', 2,000', ...` via fixed `min = -niceStep`, `majorUnit = niceStep`
 *     and negative-hiding format `#,##0"'";"";0"'"`).
 */

const PT_TO_EMU = 12700;

function escXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escExcelStr(str: string): string {
  return String(str ?? '').replace(/"/g, '""');
}

function sanitizeHex6(hex?: string | null, fallback = '0F172A'): string {
  const cleaned = String(hex ?? '')
    .trim()
    .replace(/^#/, '')
    .toUpperCase();
  return /^[0-9A-F]{6}$/.test(cleaned) ? cleaned : fallback;
}

export interface Sheet1TableRowMap {
  sheet1Name: string;
  rkbCell: string; // e.g. 'I8'
  kbCell?: string; // e.g. 'F8'
  glCell?: string; // e.g. 'H8'
  eotRow: number;
  hasBgImage?: boolean;
  tubingRows: {
    id?: string;
    row: number;
    kind: string;
    description: string;
    joints: string;
    lengthFt: number;
    topDepthFt: number;
    bottomDepthFt: number;
    colorHex: string;
    maxOd: string;
    seatedPsnId?: string;
    srpSeatMode?: 'bottom_hold_down' | 'top_hold_down';
    packerProfile?: string;
  }[];
  casingRows: {
    row: number;
    size: string;
    weightPpf: number;
    grade: string;
    shoeDepthFt: number;
    top: string;
    isLiner?: boolean;
    topDepthFt?: number;
    colorHex: string;
  }[];
  perfRows: {
    row: number;
    code: string;
    zone: string;
    fromFt: number;
    toFt: number;
    intervalFt: number;
    status: 'Producing' | 'Isolated' | 'Cemented' | 'Proposed';
  }[];
  barrierRows: {
    row: number;
    kind: string;
    label: string;
    topDepthFt: number;
    bottomDepthFt: number;
    colorHex: string;
  }[];
  surveySheetName: string;
  surveyStartRow: number;
  surveyFormulaEndRow: number;
  rodQtyTotalCell?: string;
  rodLenTotalCell?: string;
  srpPumpLenCell?: string;
}

interface ScatterSeriesSpec {
  nameFormula?: string;
  nameCached: string;
  xFormula: string;
  yFormula: string;
  xCache: (number | null)[];
  yCache: (number | null)[];
  lineColorHex?: string;
  lineAlphaPct?: number;
  lineWidthPt?: number;
  lineDash?: 'solid' | 'dash' | 'sysDot';
  noLine?: boolean;
  markerSymbol?: 'none' | 'circle' | 'square' | 'diamond' | 'triangle';
  markerSize?: number;
  markerColorHex?: string;
  markerNoBorder?: boolean;
  showSerNameLabel?: boolean;
  editableRichLabel?: boolean;
  labelColorHex?: string;
  labelSizePt?: number;
  subLabelColorHex?: string;
  subLabelSizePt?: number;
  labelPos?: 'r' | 'l' | 't' | 'b' | 'ctr';
  labelTransparentBg?: boolean;
}

function buildNumCacheXml(vals: (number | null)[]): string {
  const pts = vals
    .map((v, i) =>
      v !== null && Number.isFinite(v) ? `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>` : ''
    )
    .join('');
  return `<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${vals.length}"/>${pts}</c:numCache>`;
}

function buildScatterSeriesXml(ser: ScatterSeriesSpec, idx: number): string {
  const txXml = ser.nameFormula
    ? `<c:tx><c:strRef><c:f>${escXml(ser.nameFormula)}</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>${escXml(ser.nameCached)}</c:v></c:pt></c:strCache></c:strRef></c:tx>`
    : `<c:tx><c:v>${escXml(ser.nameCached)}</c:v></c:tx>`;

  // ECMA-376 CT_ScatterSer strict order: idx -> order -> tx -> spPr -> marker -> dLbls -> xVal -> yVal -> smooth
  const alphaXml =
    ser.lineAlphaPct !== undefined
      ? `<a:alpha val="${Math.max(5000, Math.min(100000, Math.round(ser.lineAlphaPct * 1000)))}"/>`
      : '';
  const safeLineHex = sanitizeHex6(ser.lineColorHex, '0F172A');
  const safeMarkerHex = sanitizeHex6(ser.markerColorHex ?? ser.lineColorHex, '0F172A');
  const spPrXml = ser.noLine
    ? `<c:spPr><a:ln><a:noFill/></a:ln></c:spPr>`
    : `<c:spPr><a:ln w="${Math.round((ser.lineWidthPt ?? 1.5) * PT_TO_EMU)}" cap="flat"><a:solidFill><a:srgbClr val="${safeLineHex}">${alphaXml}</a:srgbClr></a:solidFill>${
        ser.lineDash && ser.lineDash !== 'solid'
          ? `<a:prstDash val="${ser.lineDash}"/>`
          : ''
      }<a:round/></a:ln></c:spPr>`;

  const sym = ser.markerSymbol ?? 'none';
  const safeMarkerSize = Math.max(2, Math.min(72, Math.round(ser.markerSize ?? 5)));
  const markerBorderXml = ser.markerNoBorder
    ? `<a:ln><a:noFill/></a:ln>`
    : `<a:ln w="6350"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln>`;
  const markerXml =
    sym === 'none'
      ? `<c:marker><c:symbol val="none"/></c:marker>`
      : `<c:marker><c:symbol val="${sym}"/><c:size val="${safeMarkerSize}"/><c:spPr><a:solidFill><a:srgbClr val="${safeMarkerHex}"/></a:solidFill>${markerBorderXml}</c:spPr></c:marker>`;

  let dLblsXml = '';
  if (ser.showSerNameLabel) {
    const lblHex = sanitizeHex6(ser.labelColorHex, '0F172A');
    const sz = Math.round((ser.labelSizePt ?? 9) * 100);
    const hasSubStyle = ser.subLabelSizePt !== undefined || ser.subLabelColorHex !== undefined;
    const subHex = sanitizeHex6(ser.subLabelColorHex, '475569');
    const subSz = Math.round((ser.subLabelSizePt ?? 7.1) * 100);
    const pos = ser.labelPos ?? 'r';
    const algn = pos === 'ctr' ? 'ctr' : 'l';
    const bgFill = ser.labelTransparentBg
      ? `<a:noFill/>`
      : `<a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>`;
    const ins = ser.labelTransparentBg
      ? `lIns="0" tIns="0" rIns="0" bIns="0"`
      : `lIns="25400" tIns="6350" rIns="25400" bIns="6350"`;
    const txPrXml =
      `<c:txPr><a:bodyPr wrap="none" ${ins}/><a:lstStyle/>` +
      `<a:p><a:pPr algn="${algn}"><a:defRPr sz="${sz}" b="1"><a:solidFill><a:srgbClr val="${lblHex}"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p>` +
      `</c:txPr>`;
    const dLblsSharedBody =
      `<c:spPr>${bgFill}<a:ln><a:noFill/></a:ln></c:spPr>` +
      txPrXml +
      `<c:dLblPos val="${pos}"/>` +
      `<c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/><c:showSerName val="1"/><c:showPercent val="0"/><c:showBubbleSize val="0"/>`;

    // Pure DrawingML rich text (<c:dLbl><c:tx><c:rich>) lets the user click directly into any word
    // on the chart with the mouse and delete/edit/add characters freely (no locked gray field)!
    let singleDLblXml = '';
    if (ser.editableRichLabel !== false) {
      const lines = (ser.nameCached || '').split(/\r?\n/);
      const richParagraphs = lines
        .map((line, lineIdx) => {
          const isSub = lineIdx > 0 && hasSubStyle;
          const lineSz = isSub ? subSz : sz;
          const lineBold = isSub ? '0' : '1';
          const lineHex = isSub ? subHex : lblHex;
          return (
            `<a:p>` +
            `<a:pPr algn="${algn}"><a:defRPr sz="${lineSz}" b="${lineBold}"><a:solidFill><a:srgbClr val="${lineHex}"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr>` +
            (line.length > 0
              ? `<a:r><a:rPr lang="en-US" sz="${lineSz}" b="${lineBold}"><a:solidFill><a:srgbClr val="${lineHex}"/></a:solidFill><a:latin typeface="Calibri"/></a:rPr><a:t>${escXml(line)}</a:t></a:r>`
              : `<a:endParaRPr lang="en-US" sz="${lineSz}" b="${lineBold}"><a:solidFill><a:srgbClr val="${lineHex}"/></a:solidFill><a:latin typeface="Calibri"/></a:endParaRPr>`) +
            `</a:p>`
          );
        })
        .join('');
      singleDLblXml =
        `<c:dLbl>` +
        `<c:idx val="0"/>` +
        `<c:tx><c:rich>` +
        `<a:bodyPr rot="0" spcFirstLastPara="1" vertOverflow="ellipsis" vert="horz" wrap="none" ${ins} anchor="ctr" anchorCtr="1"/>` +
        `<a:lstStyle/>` +
        richParagraphs +
        `</c:rich></c:tx>` +
        `<c:spPr>${bgFill}<a:ln><a:noFill/></a:ln></c:spPr>` +
        `<c:dLblPos val="${pos}"/>` +
        `<c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/><c:showSerName val="1"/><c:showPercent val="0"/><c:showBubbleSize val="0"/>` +
        `</c:dLbl>`;
    }
    dLblsXml = `<c:dLbls>${singleDLblXml}${dLblsSharedBody}<c:showLeaderLines val="0"/></c:dLbls>`;
  }

  return (
    `<c:ser>` +
    `<c:idx val="${idx}"/>` +
    `<c:order val="${idx}"/>` +
    txXml +
    spPrXml +
    markerXml +
    dLblsXml +
    `<c:xVal><c:numRef><c:f>${escXml(ser.xFormula)}</c:f>${buildNumCacheXml(ser.xCache)}</c:numRef></c:xVal>` +
    `<c:yVal><c:numRef><c:f>${escXml(ser.yFormula)}</c:f>${buildNumCacheXml(ser.yCache)}</c:numRef></c:yVal>` +
    `<c:smooth val="0"/>` +
    `</c:ser>`
  );
}

/**
 * Populates hidden worksheet `'SketchData'` with 100% live formulas pointing to
 * `'Proposed Wellbore Sketch'` and `'Deviation Survey'`, and returns the complete
 * OOXML chart XML files for:
 *  - `verticalChartXml` (Sheet 1 Hybrid Live Vertical Wellbore Sketch)
 *  - `deviatedVsChartXml` (Sheet 3 Live Vertical Section VS vs TVD)
 *  - `deviatedPlanChartXml` (Sheet 3 Live Horizontal Plan View E/W vs N/S)
 */
export function buildLiveExcelChartsAndDataSheet(
  workbook: ExcelJS.Workbook,
  model: ComputedCompletionModel,
  trajectory: ComputedTrajectory,
  map: Sheet1TableRowMap
): {
  verticalChartXml: string;
  deviatedVsChartXml: string;
  deviatedPlanChartXml: string;
} {
  const wsData = workbook.addWorksheet('SketchData', {
    state: 'hidden',
    views: [{ showGridLines: true }],
  });

  const S1 = `'${map.sheet1Name}'`;
  const S2 = `'${map.surveySheetName}'`;
  const SD = `'SketchData'`;
  const kbCell = map.kbCell ?? 'F8';
  const glCell = map.glCell ?? 'H8';
  const hasBg = Boolean(map.hasBgImage);

  const scale = computeChartAxisScale(model, trajectory);
  const { niceStep, yMin, yMax, maxDepthVal } = scale;

  // Header & live scalar anchors in A1:C7
  wsData.getCell('A1').value = 'Param';
  wsData.getCell('B1').value = 'Value';
  wsData.getCell('C1').value = 'Label / Notes';

  const maxDepthTerms: string[] = [
    String(Math.max(500, Math.round(model.header.tdMdFt))),
    `${S1}!L${map.eotRow}`,
    `MAX(${S2}!A${map.surveyStartRow}:A${map.surveyFormulaEndRow})`,
  ];
  if (map.casingRows.length > 0) {
    maxDepthTerms.push(
      `MAX(${S1}!J${map.casingRows[0].row}:J${map.casingRows[map.casingRows.length - 1].row})`
    );
  }
  if (map.perfRows.length > 0) {
    maxDepthTerms.push(
      `MAX(${S1}!J${map.perfRows[0].row}:J${map.perfRows[map.perfRows.length - 1].row})`
    );
  }
  if (map.barrierRows.length > 0) {
    maxDepthTerms.push(
      `MAX(${S1}!I${map.barrierRows[0].row}:J${map.barrierRows[map.barrierRows.length - 1].row})`
    );
  }

  wsData.getCell('A2').value = 'MaxDepth';
  wsData.getCell('B2').value = {
    formula: `MAX(${maxDepthTerms.join(',')})`,
    result: maxDepthVal,
  };

  wsData.getCell('A3').value = 'TD_MD';
  wsData.getCell('B3').value = {
    formula: `MAX(${Math.round(model.header.tdMdFt)},MAX(${S2}!A${map.surveyStartRow}:A${map.surveyFormulaEndRow}))`,
    result: Math.max(model.header.tdMdFt, trajectory.tdMdFt),
  };

  wsData.getCell('A4').value = 'RKB';
  wsData.getCell('B4').value = {
    formula: `${S1}!${map.rkbCell}`,
    result: model.header.rkbFt,
  };

  wsData.getCell('A5').value = 'EOT';
  wsData.getCell('B5').value = {
    formula: `${S1}!L${map.eotRow}`,
    result: model.eotFt,
  };

  const sortedCsgIdx = map.casingRows
    .map((c, idx) => ({ ...c, origIdx: idx }))
    .sort((a, b) => a.shoeDepthFt - b.shoeDepthFt);
  const prodCsg = sortedCsgIdx[sortedCsgIdx.length - 1] ?? null;

  wsData.getCell('A6').value = 'ProdShoe';
  wsData.getCell('B6').value = prodCsg
    ? { formula: `${S1}!J${prodCsg.row}`, result: prodCsg.shoeDepthFt }
    : 0;

  wsData.getCell('A7').value = 'TD_TVD';
  wsData.getCell('B7').value = {
    formula: `MAX(${Math.round(model.header.tdTvdFt)},MAX(${S2}!D${map.surveyStartRow}:D${map.surveyFormulaEndRow}))`,
    result: Math.round(Math.max(model.header.tdTvdFt, trajectory.tdTvdFt)),
  };

  let curRow = 9;
  const series: ScatterSeriesSpec[] = [];

  type CoordPoint =
    | {
        x: number | { formula: string; result: number };
        y: number | { formula: string; result: number };
      }
    | { x: null; y: null };

  const pushSeries = (
    pts: CoordPoint[],
    spec: Omit<ScatterSeriesSpec, 'xFormula' | 'yFormula' | 'xCache' | 'yCache' | 'nameFormula'> & {
      labelFormula?: string;
    }
  ) => {
    const startR = curRow;
    const xCache: (number | null)[] = [];
    const yCache: (number | null)[] = [];

    pts.forEach((pt, idx) => {
      const r = startR + idx;
      if (pt.x === null || pt.y === null) {
        // Leave cells truly blank so Excel's dispBlanksAs="gap" lifts the pen cleanly!
        xCache.push(null);
        yCache.push(null);
        return;
      }
      if (typeof pt.x === 'number') {
        wsData.getCell(r, 1).value = pt.x;
        xCache.push(pt.x);
      } else {
        wsData.getCell(r, 1).value = pt.x;
        xCache.push(pt.x.result);
      }
      if (typeof pt.y === 'number') {
        wsData.getCell(r, 2).value = pt.y;
        yCache.push(pt.y);
      } else {
        wsData.getCell(r, 2).value = pt.y;
        yCache.push(pt.y.result);
      }
    });

    let nameFormula: string | undefined;
    if (spec.labelFormula) {
      wsData.getCell(startR, 3).value = {
        formula: spec.labelFormula,
        result: spec.nameCached,
      };
      nameFormula = `${SD}!$C$${startR}`;
    } else {
      wsData.getCell(startR, 3).value = spec.nameCached;
    }

    const endR = startR + pts.length - 1;
    series.push({
      ...spec,
      nameFormula,
      xFormula: `${SD}!$A$${startR}:$A$${endR}`,
      yFormula: `${SD}!$B$${startR}:$B$${endR}`,
      xCache,
      yCache,
    });
    curRow = endR + 2;
  };

  const csgHws = computeCasingHalfWidths(
    sortedCsgIdx.length,
    sortedCsgIdx.map((c) => c.size)
  );
  const prodHw = csgHws[csgHws.length - 1] ?? 17;
  const prodShoeVal = prodCsg ? prodCsg.shoeDepthFt : 0;
  const ohSections = model.openHoles
    .filter((oh) => oh.bottomDepthFt > oh.topDepthFt)
    .map((oh) => ({
      oh,
      hw: computeOpenHoleHalfWidth(
        oh.size,
        sortedCsgIdx,
        csgHws,
        oh.topDepthFt,
        oh.bottomDepthFt,
        prodHw
      ),
    }));
  const ohHw =
    ohSections.length > 0
      ? ohSections[ohSections.length - 1].hw
      : computeOpenHoleHalfWidth(
          model.header.openHoleSizeIn ?? '8 1/2"',
          sortedCsgIdx,
          csgHws,
          prodShoeVal,
          maxDepthVal,
          prodHw
        );

  // Fallback vector wellhead ONLY when running headless without Canvas background
  if (!hasBg) {
    pushSeries(
      [
        { x: -30, y: 0 },
        { x: 30, y: 0 },
      ],
      { nameCached: 'Surface Flange', lineColorHex: '1E293B', lineWidthPt: 3.5 }
    );
    pushSeries(
      [
        { x: 0, y: -niceStep * 0.72 },
        { x: 0, y: 0 },
      ],
      { nameCached: 'Tree Stem', lineColorHex: '334155', lineWidthPt: 7.5 }
    );
    pushSeries(
      [
        { x: -16, y: -niceStep * 0.45 },
        { x: 16, y: -niceStep * 0.45 },
      ],
      { nameCached: 'Wing Valves', lineColorHex: '475569', lineWidthPt: 3.0 }
    );
  }

  // ALWAYS render Open Hole, Casings, Cement Sheaths, Shoes, Liner Hangers & TD Cap LIVE
  // via Excel formulas so editing ANY Casing Shoe Depth or clearing/deleting a string in
  // Sheet 1 updates the drawing DIRECTLY with zero static ghost artifacts!
  if (ohSections.length > 0) {
    if (ohSections.length === 1) {
      const topPt =
        ohSections[0].oh.topDepthFt !== prodShoeVal
          ? ohSections[0].oh.topDepthFt
          : { formula: 'B6', result: prodShoeVal };
      const botPt =
        ohSections[0].oh.bottomDepthFt !== maxDepthVal
          ? ohSections[0].oh.bottomDepthFt
          : { formula: 'B2', result: maxDepthVal };
      [-1, 1].forEach((side) => {
        pushSeries(
          [
            { x: side * (ohHw + 3.2), y: topPt },
            { x: side * (ohHw + 3.2), y: botPt },
          ],
          { nameCached: `Open Hole Formation ${side < 0 ? 'L' : 'R'}`, lineColorHex: 'E2E8F0', lineAlphaPct: 65, lineWidthPt: 5.5 }
        );
        pushSeries(
          [
            { x: side * ohHw, y: topPt },
            { x: side * ohHw, y: botPt },
          ],
          { nameCached: `Open Hole ${side < 0 ? 'L' : 'R'}`, lineColorHex: '475569', lineWidthPt: 1.8, lineDash: 'dash' }
        );
      });
    } else {
      ohSections.forEach((sec, idx) => {
        const prevSec = idx > 0 ? ohSections[idx - 1] : null;
        [-1, 1].forEach((side) => {
          pushSeries(
            [
              { x: side * (sec.hw + 3.0), y: sec.oh.topDepthFt },
              { x: side * (sec.hw + 3.0), y: sec.oh.bottomDepthFt },
            ],
            { nameCached: `OH ${idx + 1} Formation ${side < 0 ? 'L' : 'R'}`, lineColorHex: 'E2E8F0', lineAlphaPct: 65, lineWidthPt: 5.0 }
          );
          pushSeries(
            [
              { x: side * sec.hw, y: sec.oh.topDepthFt },
              { x: side * sec.hw, y: sec.oh.bottomDepthFt },
            ],
            { nameCached: `OH ${idx + 1} (${sec.oh.size}) ${side < 0 ? 'L' : 'R'}`, lineColorHex: '475569', lineWidthPt: 1.8, lineDash: 'dash' }
          );
          if (
            prevSec &&
            Math.abs(prevSec.hw - sec.hw) > 0.8 &&
            Math.abs(sec.oh.topDepthFt - prevSec.oh.bottomDepthFt) < 5
          ) {
            pushSeries(
              [
                { x: side * Math.min(prevSec.hw, sec.hw), y: sec.oh.topDepthFt },
                { x: side * Math.max(prevSec.hw, sec.hw), y: sec.oh.topDepthFt },
              ],
              { nameCached: `OH Step ${idx + 1} ${side < 0 ? 'L' : 'R'}`, lineColorHex: '334155', lineWidthPt: 1.8 }
            );
          }
        });
      });
    }
  }

  // LIVE Concentric Casings & Liners (Cement sheaths + Steel walls + Sharp Triangular Shoes + TOL Slips!)
  const shoeTriangleH = Math.max(40, Math.round(maxDepthVal * 0.011));
  sortedCsgIdx.forEach((csg, idx) => {
    const hw = csgHws[idx] ?? 17;
    const prevHw = idx > 0 ? csgHws[idx - 1] ?? hw + 5 : hw + 5;
    const runInfo = getCasingRunInfo(csg);
    const topYVal = runInfo.isLiner ? runInfo.topDepthFt : 0;
    const prevShoeExpr = idx > 0 ? `${S1}!J${sortedCsgIdx[idx - 1].row}` : '0';
    const prevShoeVal = idx > 0 ? sortedCsgIdx[idx - 1].shoeDepthFt : 0;
    const shoeExpr = `${S1}!J${csg.row}`;
    const csgHidden = `OR(${shoeExpr}="",${shoeExpr}<=0)`;
    const liveCsgY = (expr: string) => `IF(${csgHidden},NA(),${expr})`;
    const wallHex = (csg.colorHex || '0F172A').replace(/^#/, '');
    const cmtTopExpr = runInfo.isLiner
      ? String(topYVal)
      : idx === sortedCsgIdx.length - 1
      ? prevShoeExpr
      : '0';
    const cmtTopVal = runInfo.isLiner
      ? topYVal
      : idx === sortedCsgIdx.length - 1
      ? prevShoeVal
      : 0;
    const shoeW = Math.min(4.8, Math.max(3.4, hw * 0.24));
    const shoeTopExpr = `MAX(${topYVal},${shoeExpr}-${shoeTriangleH})`;
    const shoeTopVal = Math.max(topYVal, csg.shoeDepthFt - shoeTriangleH);
    const cmtSpanVal = Math.max(1, csg.shoeDepthFt - cmtTopVal);
    const hatchCount = Math.max(3, Math.min(52, Math.round((cmtSpanVal / Math.max(1, maxDepthVal)) * 78)));
    const hatchDy = Math.max(25, Math.round(maxDepthVal * 0.0085));
    const cmtBandW = idx === 0 ? 4.8 : Math.min(4.8, Math.max(2.8, (prevHw - hw) * 0.68));
    const hatchOuter = hw + cmtBandW;
    const cmtMidX = Number((hw + cmtBandW * 0.52).toFixed(2));
    const cmtBandPt = Number(Math.max(5.5, Math.min(9.2, cmtBandW * 1.85)).toFixed(1));

    // Soft semi-transparent CAD cement band fill behind diagonal hatch strokes
    [-1, 1].forEach((side) => {
      pushSeries(
        [
          { x: side * cmtMidX, y: { formula: liveCsgY(cmtTopExpr), result: cmtTopVal } },
          { x: side * cmtMidX, y: { formula: liveCsgY(shoeExpr), result: csg.shoeDepthFt } },
        ],
        {
          nameCached: `${csg.size} Cement Band ${side < 0 ? 'L' : 'R'}`,
          lineColorHex: 'E2E8F0',
          lineAlphaPct: 55,
          lineWidthPt: cmtBandPt,
        }
      );
    });

    // Crisp 45-degree LIVE diagonal cement hatching (////) outside casing walls (matches Program Sketch!)
    [-1, 1].forEach((side) => {
      const hatchPts: CoordPoint[] = [];
      for (let hIdx = 0; hIdx < hatchCount; hIdx++) {
        const frac = Number((hIdx / hatchCount).toFixed(4));
        const y0Expr = `(${cmtTopExpr})+(${shoeExpr}-(${cmtTopExpr}))*${frac}`;
        const y1Expr = `MIN(${shoeExpr},(${y0Expr})+${hatchDy})`;
        const y0Val = cmtTopVal + cmtSpanVal * frac;
        const y1Val = Math.min(csg.shoeDepthFt, y0Val + hatchDy);
        if (side < 0) {
          hatchPts.push({ x: -hatchOuter, y: { formula: liveCsgY(y1Expr), result: y1Val } });
          hatchPts.push({ x: -(hw + 0.4), y: { formula: liveCsgY(y0Expr), result: y0Val } });
        } else {
          hatchPts.push({ x: hw + 0.4, y: { formula: liveCsgY(y1Expr), result: y1Val } });
          hatchPts.push({ x: hatchOuter, y: { formula: liveCsgY(y0Expr), result: y0Val } });
        }
        if (hIdx < hatchCount - 1) hatchPts.push({ x: null, y: null });
      }
      if (hatchPts.length > 0) {
        pushSeries(hatchPts, {
          nameCached: `${csg.size} Cement Hatch ${side < 0 ? 'L' : 'R'}`,
          lineColorHex: '94A3B8',
          lineWidthPt: 0.7,
        });
      }
    });

    // Steel casing walls + SOLID FILLED outward triangular shoe wedges (live-linked to Sheet 1 J{row})
    [-1, 1].forEach((side) => {
      pushSeries(
        [
          { x: side * hw, y: { formula: liveCsgY(String(topYVal)), result: topYVal } },
          { x: side * hw, y: { formula: liveCsgY(shoeExpr), result: csg.shoeDepthFt } },
        ],
        {
          nameCached: `${csg.size} Casing ${side < 0 ? 'L' : 'R'}`,
          lineColorHex: wallHex,
          lineWidthPt: idx === sortedCsgIdx.length - 1 ? 2.2 : 1.9,
        }
      );
      // Solid filled triangular casing shoe wedge (multi-stroke fill + crisp outer wedge)
      const shoePts: CoordPoint[] = [
        { x: side * hw, y: { formula: liveCsgY(shoeTopExpr), result: shoeTopVal } },
        { x: side * (hw + shoeW), y: { formula: liveCsgY(shoeExpr), result: csg.shoeDepthFt } },
        { x: side * hw, y: { formula: liveCsgY(shoeExpr), result: csg.shoeDepthFt } },
        { x: side * hw, y: { formula: liveCsgY(shoeTopExpr), result: shoeTopVal } },
      ];
      [0.2, 0.42, 0.64, 0.84].forEach((f) => {
        const yFillExpr = `MAX(${topYVal},${shoeExpr}-${Math.round(shoeTriangleH * f)})`;
        const yFillVal = Math.max(topYVal, csg.shoeDepthFt - Math.round(shoeTriangleH * f));
        const xFill = side * (hw + shoeW * (1 - f));
        shoePts.push({ x: null, y: null });
        shoePts.push({ x: side * hw, y: { formula: liveCsgY(yFillExpr), result: yFillVal } });
        shoePts.push({ x: xFill, y: { formula: liveCsgY(yFillExpr), result: yFillVal } });
      });
      pushSeries(shoePts, {
        nameCached: `${csg.size} Shoe ${side < 0 ? 'L' : 'R'}`,
        lineColorHex: wallHex,
        lineWidthPt: 2.0,
      });
    });

    // Liner Hanger Slips & TOL tag when hung as Liner
    if (runInfo.isLiner) {
      const hangerH = Math.max(45, Math.round(maxDepthVal * 0.014));
      [-1, 1].forEach((side) => {
        pushSeries(
          [
            { x: side * hw, y: { formula: liveCsgY(String(topYVal)), result: topYVal } },
            { x: side * Math.max(hw + 2.2, prevHw - 0.6), y: { formula: liveCsgY(String(topYVal + hangerH * 0.45)), result: topYVal + hangerH * 0.45 } },
            { x: side * hw, y: { formula: liveCsgY(String(topYVal + hangerH)), result: topYVal + hangerH } },
            { x: side * hw, y: { formula: liveCsgY(String(topYVal)), result: topYVal } },
          ],
          { nameCached: `${csg.size} Liner Hanger ${side < 0 ? 'L' : 'R'}`, lineColorHex: wallHex, lineWidthPt: 1.8 }
        );
      });
      pushSeries(
        [{ x: -(prevHw + 2.5), y: { formula: liveCsgY(String(topYVal + hangerH * 0.4)), result: topYVal + hangerH * 0.4 } }],
        {
          nameCached: 'TOL',
          noLine: true,
          markerSymbol: 'none',
          showSerNameLabel: true,
          labelPos: 'l',
          labelColorHex: wallHex,
          labelSizePt: 6.8,
          labelTransparentBg: true,
        }
      );
    }
  });

  // Live TD Bottom Cap (follows live MaxDepth B2; never overlaps casing/liner shoe wedges when TD <= deepest shoe)
  const deepestShoeVal = sortedCsgIdx.reduce((m, c) => Math.max(m, c.shoeDepthFt), 0);
  const deepestCapHw = ohSections.length > 0 ? ohSections[ohSections.length - 1].hw : prodHw;
  const tdBelowDeepestShoe = maxDepthVal > deepestShoeVal + 15;
  const tdCapHalfX = tdBelowDeepestShoe ? deepestCapHw + 6.5 : Math.max(6, prodHw - 1.5);
  pushSeries(
    [
      { x: -tdCapHalfX, y: { formula: 'B2', result: maxDepthVal } },
      { x: tdCapHalfX, y: { formula: 'B2', result: maxDepthVal } },
    ],
    { nameCached: 'TD Bottom Cap', lineColorHex: '0F172A', lineWidthPt: tdBelowDeepestShoe ? 2.6 : 2.1 }
  );

  // Helper: Resolve actual enclosing casing half-width at any MD (matches app ProposedWellboreSketch!)
  const getEnclosingCasingHwLive = (depthFt: number): number => {
    let bestIdx = -1;
    let bestHw = Infinity;
    for (let i = 0; i < sortedCsgIdx.length; i++) {
      const c = sortedCsgIdx[i];
      const runInfo = getCasingRunInfo(c);
      const topMd = runInfo.isLiner ? runInfo.topDepthFt : 0;
      if (depthFt >= topMd - 0.5 && depthFt <= c.shoeDepthFt + 0.5) {
        const hw = csgHws[i] ?? prodHw;
        if (hw < bestHw) {
          bestHw = hw;
          bestIdx = i;
        }
      }
    }
    return bestIdx >= 0 ? bestHw : prodHw;
  };

  // ALWAYS render Perforations & Barriers LIVE via Excel formulas (sharp 3-pronged darts, no backdrop rectangle!)
  const dartHalfH = Math.max(8, Math.round(maxDepthVal * 0.0012));
  const dartStep = Math.max(18, Math.round(maxDepthVal * 0.0026));
  map.perfRows.forEach((pf) => {
    const pal = getPerfStatusPalette(pf.status);
    const pfHidden = `OR(${S1}!I${pf.row}="",${S1}!J${pf.row}<=0)`;
    const livePfY = (expr: string) => `IF(${pfHidden},NA(),${expr})`;
    const midExpr = `(${S1}!I${pf.row}+${S1}!J${pf.row})/2`;
    const midV = (pf.fromFt + pf.toFt) / 2;
    const pfHw = getEnclosingCasingHwLive(midV);
    const tipOut = Math.max(7.5, Math.min(10.8, pfHw * 0.48));
    // Crisp 3-pronged sharp outward perforation triangles on BOTH casing walls (no shaded backdrop box)
    [-dartStep, 0, dartStep].forEach((offFt, jIdx) => {
      const yMidExpr = offFt === 0 ? midExpr : `${midExpr}+(${offFt})`;
      const yTopExpr = `${yMidExpr}-${dartHalfH}`;
      const yBotExpr = `${yMidExpr}+${dartHalfH}`;
      const yMidV = midV + offFt;
      [-1, 1].forEach((side) => {
        pushSeries(
          [
            { x: side * pfHw, y: { formula: livePfY(yTopExpr), result: yMidV - dartHalfH } },
            { x: side * (pfHw + tipOut), y: { formula: livePfY(yMidExpr), result: yMidV } },
            { x: side * pfHw, y: { formula: livePfY(yBotExpr), result: yMidV + dartHalfH } },
            { x: side * pfHw, y: { formula: livePfY(yTopExpr), result: yMidV - dartHalfH } },
          ],
          { nameCached: `Perf ${pf.code} ${side < 0 ? 'L' : 'R'}${jIdx + 1}`, lineColorHex: pal.primaryHex, lineWidthPt: 1.8 }
        );
      });
    });
    // Perforation triangles drawn per interval; left-side zone badge drawn ONCE per contiguous zone group below
  });

  // ONE clean sequential Zone Badge (A, B, C, D, E) per contiguous zone group on the left
  const excelLeftPerfGroups = buildPerfDisplayGroups(map.perfRows, map.barrierRows);
  excelLeftPerfGroups.zoneGroups.forEach((zg) => {
    const primary = zg.items[0];
    const pal = getPerfStatusPalette(primary.status);
    const allHidden = `AND(${zg.items
      .map((p) => `OR(${S1}!I${p.row}="",${S1}!J${p.row}<=0)`)
      .join(',')})`;
    const midExpr = `(${zg.items
      .map((p) => `(${S1}!I${p.row}+${S1}!J${p.row})/2`)
      .join('+')})/${zg.items.length}`;
    const midV =
      zg.items.reduce((acc, p) => acc + (p.fromFt + p.toFt) / 2, 0) / zg.items.length;
    const pfHw = getEnclosingCasingHwLive(midV);
    const tipOut = Math.max(5.5, Math.min(8.5, pfHw * 0.45));
    pushSeries(
      [{ x: -(pfHw + tipOut + 7.5), y: { formula: `IF(${allHidden},NA(),${midExpr})`, result: midV } }],
      {
        nameCached: zg.code,
        noLine: true,
        markerSymbol: 'none',
        showSerNameLabel: true,
        editableRichLabel: true,
        labelPos: 'l',
        labelColorHex: pal.primaryHex,
        labelSizePt: 8.5,
        labelTransparentBg: true,
      }
    );
  });

  const barrierVisAnchorByRow = new Map<number, { expr: string; val: number }>();
  // Proportional visual plug heights for deep 15,000–25,000 ft wells (no hard 82 ft cap!)
  const cementPlugMinH = Math.max(90, Math.round(maxDepthVal * 0.015));
  const bridgePlugH = Math.max(60, Math.round(maxDepthVal * 0.008));
  const bridgePlugHalf = Math.round(bridgePlugH / 2);
  const plugPerfClearFt = bridgePlugHalf + dartStep + dartHalfH + Math.max(70, Math.round(maxDepthVal * 0.01));

  map.barrierRows.forEach((br) => {
    const topExpr = `${S1}!I${br.row}`;
    const botCellExpr = `${S1}!J${br.row}`;
    const brHidden = `OR(${topExpr}="",${topExpr}<=0)`;
    const liveBrY = (expr: string) => `IF(${brHidden},NA(),${expr})`;
    const brHw = getEnclosingCasingHwLive(br.topDepthFt);
    const barHalf = brHw - 1.2;

    if (br.kind === 'cement_plug') {
      const hasBot = br.bottomDepthFt > br.topDepthFt;
      const botExpr = `IF(AND(ISNUMBER(${botCellExpr}),${botCellExpr}>${topExpr}),MAX(${botCellExpr},${topExpr}+${cementPlugMinH}),${topExpr}+${cementPlugMinH})`;
      const botVal = hasBot
        ? Math.max(br.bottomDepthFt, br.topDepthFt + cementPlugMinH)
        : br.topDepthFt + cementPlugMinH;
      const midExpr = `(${topExpr}+${botExpr})/2`;
      const midVal = (br.topDepthFt + botVal) / 2;
      barrierVisAnchorByRow.set(br.row, { expr: midExpr, val: midVal });

      // Shaded cement plug body fill (3 horizontal bands for clean CAD coverage across any plug height)
      const fillPts: CoordPoint[] = [];
      [0.24, 0.5, 0.76].forEach((frac, fIdx) => {
        const yExpr = `(${topExpr})+(${botExpr}-(${topExpr}))*${frac}`;
        const yVal = br.topDepthFt + (botVal - br.topDepthFt) * frac;
        if (fIdx > 0) fillPts.push({ x: null, y: null });
        fillPts.push({ x: -barHalf + 0.6, y: { formula: liveBrY(yExpr), result: yVal } });
        fillPts.push({ x: barHalf - 0.6, y: { formula: liveBrY(yExpr), result: yVal } });
      });
      pushSeries(fillPts, {
        nameCached: `Plug Fill ${br.label}`,
        lineColorHex: 'CBD5E1',
        lineAlphaPct: 72,
        lineWidthPt: 5.2,
      });
      pushSeries(
        [
          { x: -barHalf, y: { formula: liveBrY(topExpr), result: br.topDepthFt } },
          { x: barHalf, y: { formula: liveBrY(topExpr), result: br.topDepthFt } },
          { x: barHalf, y: { formula: liveBrY(botExpr), result: botVal } },
          { x: -barHalf, y: { formula: liveBrY(botExpr), result: botVal } },
          { x: -barHalf, y: { formula: liveBrY(topExpr), result: br.topDepthFt } },
        ],
        { nameCached: `Plug Box ${br.label}`, lineColorHex: br.colorHex || '334155', lineWidthPt: 1.6 }
      );
      pushSeries(
        [
          { x: -barHalf, y: { formula: liveBrY(topExpr), result: br.topDepthFt } },
          { x: barHalf, y: { formula: liveBrY(botExpr), result: botVal } },
        ],
        { nameCached: `Plug X1 ${br.label}`, lineColorHex: br.colorHex || '334155', lineWidthPt: 1.0 }
      );
      pushSeries(
        [
          { x: barHalf, y: { formula: liveBrY(topExpr), result: br.topDepthFt } },
          { x: -barHalf, y: { formula: liveBrY(botExpr), result: botVal } },
        ],
        { nameCached: `Plug X2 ${br.label}`, lineColorHex: br.colorHex || '334155', lineWidthPt: 1.0 }
      );
      return;
    }

    // Bridge Plug / Retainer: proportional visual height + LIVE automatic clearance from nearby perforations
    let nextPf: (typeof map.perfRows)[number] | null = null;
    let prevPf: (typeof map.perfRows)[number] | null = null;
    map.perfRows.forEach((pf) => {
      if (pf.fromFt >= br.topDepthFt) {
        if (!nextPf || pf.fromFt < nextPf.fromFt) nextPf = pf;
      } else if (pf.toFt <= br.topDepthFt) {
        if (!prevPf || pf.toFt > prevPf.toFt) prevPf = pf;
      }
    });

    let centerExpr = topExpr;
    let centerVal = br.topDepthFt;

    if (nextPf) {
      const nPf = nextPf as (typeof map.perfRows)[number];
      const nextMidExpr = `(${S1}!I${nPf.row}+${S1}!J${nPf.row})/2`;
      const nextMidVal = (nPf.fromFt + nPf.toFt) / 2;
      centerExpr = `IF(AND(ISNUMBER(${S1}!I${nPf.row}),${S1}!J${nPf.row}>0,${topExpr}<=${nextMidExpr}),MIN(${centerExpr},${nextMidExpr}-${plugPerfClearFt}),${centerExpr})`;
      if (br.topDepthFt <= nextMidVal) {
        centerVal = Math.min(centerVal, nextMidVal - plugPerfClearFt);
      }
    }
    if (prevPf) {
      const pPf = prevPf as (typeof map.perfRows)[number];
      const prevMidExpr = `(${S1}!I${pPf.row}+${S1}!J${pPf.row})/2`;
      const prevMidVal = (pPf.fromFt + pPf.toFt) / 2;
      centerExpr = `IF(AND(ISNUMBER(${S1}!I${pPf.row}),${S1}!J${pPf.row}>0,${topExpr}>=${prevMidExpr}),MAX(${centerExpr},${prevMidExpr}+${plugPerfClearFt}),${centerExpr})`;
      if (br.topDepthFt >= prevMidVal) {
        centerVal = Math.max(centerVal, prevMidVal + plugPerfClearFt);
      }
    }

    barrierVisAnchorByRow.set(br.row, { expr: centerExpr, val: centerVal });

    const pTopExpr = `${centerExpr}-${bridgePlugHalf}`;
    const pBotExpr = `${centerExpr}+${bridgePlugHalf}`;
    const pTopVal = centerVal - bridgePlugHalf;
    const pBotVal = centerVal + bridgePlugHalf;

    // Shaded translucent steel body fill + outer plug box + crisp cross-hatch X inside bridge plug
    pushSeries(
      [
        { x: -barHalf + 0.6, y: { formula: liveBrY(centerExpr), result: centerVal } },
        { x: barHalf - 0.6, y: { formula: liveBrY(centerExpr), result: centerVal } },
      ],
      { nameCached: `Plug Fill ${br.label}`, lineColorHex: 'CBD5E1', lineAlphaPct: 80, lineWidthPt: 5.5 }
    );
    pushSeries(
      [
        { x: -barHalf, y: { formula: liveBrY(pTopExpr), result: pTopVal } },
        { x: barHalf, y: { formula: liveBrY(pTopExpr), result: pTopVal } },
        { x: barHalf, y: { formula: liveBrY(pBotExpr), result: pBotVal } },
        { x: -barHalf, y: { formula: liveBrY(pBotExpr), result: pBotVal } },
        { x: -barHalf, y: { formula: liveBrY(pTopExpr), result: pTopVal } },
      ],
      { nameCached: `Plug Box ${br.label}`, lineColorHex: br.colorHex || '334155', lineWidthPt: 1.5 }
    );
    pushSeries(
      [
        { x: -barHalf, y: { formula: liveBrY(pTopExpr), result: pTopVal } },
        { x: barHalf, y: { formula: liveBrY(pBotExpr), result: pBotVal } },
      ],
      { nameCached: `Plug X1 ${br.label}`, lineColorHex: br.colorHex || '334155', lineWidthPt: 1.0 }
    );
    pushSeries(
      [
        { x: barHalf, y: { formula: liveBrY(pTopExpr), result: pTopVal } },
        { x: -barHalf, y: { formula: liveBrY(pBotExpr), result: pBotVal } },
      ],
      { nameCached: `Plug X2 ${br.label}`, lineColorHex: br.colorHex || '334155', lineWidthPt: 1.0 }
    );
  });

  // =========================================================================
  // LIVE NON-OVERLAPPING VISUAL DEPTH SOLVER (Cols P = VisTop, Q = VisBot)
  // Mirrors ProposedWellboreSketch's computeVisualStringBoxes 100% LIVE in Excel!
  // Guarantees PSN, spacer tubing neck, ESP cylinder, and EOT NEVER collide.
  // =========================================================================
  wsData.getCell(9, 16).value = 'VisTop';
  wsData.getCell(9, 17).value = 'VisBot';

  const tubularKinds = new Set([
    'tubing',
    'pup_joint',
    'flow_coupling',
    'blast_joint',
    'expansion_joint',
    'mud_anchor',
    'perf_sub',
  ]);

  // Helper: Resolve actual enclosing casing half-width at any MD (matches app ProposedWellboreSketch!)
  const getEnclosingCasingHw = (depthFt: number): number => {
    let bestIdx = -1;
    let bestHw = Infinity;
    for (let i = 0; i < sortedCsgIdx.length; i++) {
      const c = sortedCsgIdx[i];
      const runInfo = getCasingRunInfo(c);
      const topMd = runInfo.isLiner ? runInfo.topDepthFt : 0;
      if (depthFt >= topMd - 0.5 && depthFt <= c.shoeDepthFt + 0.5) {
        const hw = csgHws[i] ?? prodHw;
        if (hw < bestHw) {
          bestHw = hw;
          bestIdx = i;
        }
      }
    }
    return bestIdx >= 0 ? bestHw : prodHw;
  };

  const getVisualMinFrac = (kind: string, lengthFt: number): number => {
    if (kind === 'datum' || kind === 'hanger') return 0;
    if (kind === 'esp' || kind === 'srp' || kind === 'pcp') return 0.044;
    if (kind === 'psn') return 0.015;
    if (kind === 'packer' || kind === 'tac') return 0.016;
    if (kind === 'sssv' || kind === 'ssd' || kind === 'glv') return 0.014;
    if (kind === 'pup_joint') return 0.011;
    if (kind === 'tubing') return lengthFt <= 150 ? 0.008 : 0.005;
    if (tubularKinds.has(kind)) return 0.010;
    if (kind === 'wleg' || kind === 'bull_plug') return 0.011;
    return 0.013;
  };

  interface VisRowInfo {
    visR: number;
    row: number;
    topRef: string;
    botRef: string;
    visTopVal: number;
    visBotVal: number;
    isLongTubing: boolean;
    rawBotVal: number;
  }
  const visMap = new Map<number, VisRowInfo>();
  const placedBody: VisRowInfo[] = [];

  map.tubingRows.forEach((tr, idx) => {
    const visR = 10 + idx;
    const isSurface = tr.kind === 'datum' || tr.kind === 'hanger';

    if (isSurface) {
      const topFormula = `${S1}!L${tr.row}`;
      const botFormula = `${S1}!L${tr.row}+${S1}!K${tr.row}`;
      wsData.getCell(visR, 16).value = { formula: topFormula, result: Number(tr.topDepthFt.toFixed(2)) };
      wsData.getCell(visR, 17).value = { formula: botFormula, result: Number(tr.bottomDepthFt.toFixed(2)) };
      visMap.set(tr.row, {
        visR,
        row: tr.row,
        topRef: `P${visR}`,
        botRef: `Q${visR}`,
        visTopVal: tr.topDepthFt,
        visBotVal: tr.bottomDepthFt,
        isLongTubing: false,
        rawBotVal: tr.bottomDepthFt,
      });
      return;
    }

    const minFrac = getVisualMinFrac(tr.kind, tr.lengthFt);
    const minSpan = maxDepthVal * minFrac;
    const trueSpan = Math.max(0, tr.bottomDepthFt - tr.topDepthFt);
    const isLongTubing = tr.kind === 'tubing' && trueSpan > maxDepthVal * 0.04;
    const prevBody = placedBody.length > 0 ? placedBody[placedBody.length - 1] : null;

    let visTopVal = prevBody === null ? 0 : Math.max(tr.topDepthFt, prevBody.visBotVal);
    let visBotVal = Math.max(tr.bottomDepthFt, visTopVal + minSpan);

    // Mirror ProposedWellboreSketch's upward cluster shift:
    // Borrow height from preceding long tubing run(s) so stacked tools (e.g. Packer,
    // Catcher Sub, WLEG) stay anchored at true EOT MD and NEVER spill into perforations below!
    let overflow = visBotVal - tr.bottomDepthFt;
    if (placedBody.length > 0 && overflow > 0.5) {
      const minLongSpan = maxDepthVal * 0.025;
      for (let k = placedBody.length - 1; k >= 0 && overflow > 0.5; k--) {
        if (!placedBody[k].isLongTubing) continue;
        const slack = Math.max(0, placedBody[k].visBotVal - placedBody[k].visTopVal - minLongSpan);
        const take = Math.min(slack, overflow);
        if (take <= 0.1) continue;
        placedBody[k].visBotVal -= take;
        for (let j = k + 1; j < placedBody.length; j++) {
          placedBody[j].visTopVal -= take;
          placedBody[j].visBotVal -= take;
        }
        visTopVal -= take;
        visBotVal -= take;
        overflow -= take;
      }
    }

    const info: VisRowInfo = {
      visR,
      row: tr.row,
      topRef: `P${visR}`,
      botRef: `Q${visR}`,
      visTopVal,
      visBotVal,
      isLongTubing,
      rawBotVal: tr.bottomDepthFt,
    };
    placedBody.push(info);
    visMap.set(tr.row, info);
  });

  // Clamp bottom if total visual stack exceeds maxDepthVal
  if (placedBody.length > 0 && placedBody[placedBody.length - 1].visBotVal > maxDepthVal) {
    let overflow = placedBody[placedBody.length - 1].visBotVal - maxDepthVal;
    const minLongSpan = maxDepthVal * 0.02;
    for (let k = placedBody.length - 1; k >= 0 && overflow > 0; k--) {
      if (!placedBody[k].isLongTubing) continue;
      const slack = Math.max(0, placedBody[k].visBotVal - placedBody[k].visTopVal - minLongSpan);
      const take = Math.min(slack, overflow);
      if (take > 0) {
        placedBody[k].visBotVal -= take;
        for (let j = k + 1; j < placedBody.length; j++) {
          placedBody[j].visTopVal -= take;
          placedBody[j].visBotVal -= take;
        }
        overflow -= take;
      }
    }
  }

  // Write final anchored visual depths into SketchData Cols P & Q as TRUE LIVE Excel formulas
  // so editing ANY tubing length (K) or depth (L) in Sheet 1 moves the entire string LIVE!
  placedBody.forEach((info, i) => {
    const tVal = Number(info.visTopVal.toFixed(2));
    const bVal = Number(info.visBotVal.toFixed(2));
    const prev = i > 0 ? placedBody[i - 1] : null;
    const topShift = Number((info.visTopVal - (prev ? prev.visBotVal : 0)).toFixed(2));
    const span = Number((info.visBotVal - info.visTopVal).toFixed(2));
    const borrowedFt = Math.max(0, Number((info.rawBotVal - info.visBotVal).toFixed(2)));
    wsData.getCell(info.visR, 16).value =
      prev === null
        ? tVal
        : topShift <= 0.1
        ? { formula: `Q${prev.visR}`, result: tVal }
        : { formula: `MAX(${S1}!L${info.row},Q${prev.visR})`, result: tVal };
    wsData.getCell(info.visR, 17).value = info.isLongTubing
      ? borrowedFt > 0.1
        ? {
            formula: `IF(OR(${S1}!K${info.row}="",${S1}!K${info.row}<=0),P${info.visR},MAX(P${info.visR}+$B$2*0.025,${S1}!L${info.row}+${S1}!K${info.row}-${borrowedFt}))`,
            result: bVal,
          }
        : {
            formula: `IF(OR(${S1}!K${info.row}="",${S1}!K${info.row}<=0),P${info.visR},MAX(P${info.visR}+$B$2*0.025,${S1}!L${info.row}+${S1}!K${info.row}))`,
            result: bVal,
          }
      : {
          formula: `IF(OR(${S1}!K${info.row}="",${S1}!K${info.row}<=0),P${info.visR},P${info.visR}+${span})`,
          result: bVal,
        };
  });

  const lastBodyVisInfo = placedBody.length > 0 ? placedBody[placedBody.length - 1] : null;
  const guardTbgY = (rowNum: number, expr: string) =>
    `IF(OR(${S1}!K${rowNum}="",${S1}!K${rowNum}<=0),NA(),${expr})`;

  // =========================================================================
  // LIVE MOVING COMPLETION STRING (Proportional OD Tubing, Cable, Tools & Pumps!)
  // =========================================================================
  const excelPipeHalfX = (odIn: number): number => {
    const clamped = Math.min(5.5, Math.max(1.9, odIn));
    return Number(Math.min(prodHw - 3.5, Math.max(2.3, 2.3 + ((clamped - 1.9) / 2.6) * 4.1)).toFixed(2));
  };
  const excelToolWidthPt = (odIn: number, kind: string): number => {
    const clamped = Math.min(7.5, Math.max(2.3, odIn));
    const base = 9.5 + ((clamped - 2.3) / 4.2) * 9.5;
    if (kind === 'esp') return Number(Math.min(22.5, Math.max(16.0, base + 2.4)).toFixed(1));
    if (kind === 'psn') return Number(Math.min(19.5, Math.max(13.5, base + 1.4)).toFixed(1));
    return Number(Math.min(18.5, Math.max(10.0, base)).toFixed(1));
  };

  map.tubingRows.forEach((tr) => {
    if (!tubularKinds.has(tr.kind)) return;
    const vis = visMap.get(tr.row);
    if (!vis) return;
    const odIn = getComponentOdInches(tr);
    const pipeX = excelPipeHalfX(odIn);
    const coreWidthPt = Number(Math.max(4.0, pipeX * 1.62).toFixed(1));
    const topF = guardTbgY(tr.row, vis.topRef);
    const botF = guardTbgY(tr.row, vis.botRef);
    const topVal = vis.visTopVal;
    const botVal = vis.visBotVal;
    const colHex = tr.colorHex || '0284C7';
    const boreColor =
      tr.kind === 'blast_joint' ? '475569' : tr.kind === 'flow_coupling' ? '1E40AF' : 'E0F2FE';
    // Gap-free light sky-blue tubing bore core spanning edge-to-edge between -pipeX and +pipeX!
    const boreCols = [-pipeX * 0.52, 0, pipeX * 0.52];
    const borePts: CoordPoint[] = [];
    boreCols.forEach((bx, bi) => {
      const rx = Number(bx.toFixed(2));
      borePts.push({ x: rx, y: { formula: topF, result: topVal } });
      borePts.push({ x: rx, y: { formula: botF, result: botVal } });
      if (bi < boreCols.length - 1) borePts.push({ x: null, y: null });
    });
    pushSeries(borePts, {
      nameCached: `Tubing Core ${tr.row}`,
      lineColorHex: boreColor,
      lineWidthPt: Math.max(5.5, coreWidthPt * 0.9),
    });
    // Crisp double steel tubing walls at proportional X offset (-pipeX / +pipeX)
    pushSeries(
      [
        { x: -pipeX, y: { formula: topF, result: topVal } },
        { x: -pipeX, y: { formula: botF, result: botVal } },
      ],
      {
        nameCached: `Tubing L ${tr.row}`,
        lineColorHex: colHex,
        lineWidthPt: 1.35,
      }
    );
    pushSeries(
      [
        { x: pipeX, y: { formula: topF, result: topVal } },
        { x: pipeX, y: { formula: botF, result: botVal } },
      ],
      {
        nameCached: `Tubing R ${tr.row}`,
        lineColorHex: colHex,
        lineWidthPt: 1.35,
      }
    );
    // Upset coupling ticks on pup joints so small pipes visibly stand out on scale
    if (tr.kind === 'pup_joint') {
      pushSeries(
        [
          { x: -(pipeX + 1.4), y: { formula: topF, result: topVal } },
          { x: pipeX + 1.4, y: { formula: topF, result: topVal } },
        ],
        { nameCached: `Pup Coupling T ${tr.row}`, lineColorHex: '0369A1', lineWidthPt: 2.2 }
      );
      pushSeries(
        [
          { x: -(pipeX + 1.4), y: { formula: botF, result: botVal } },
          { x: pipeX + 1.4, y: { formula: botF, result: botVal } },
        ],
        { nameCached: `Pup Coupling B ${tr.row}`, lineColorHex: '0369A1', lineWidthPt: 2.2 }
      );
    }
  });

  // LIVE ESP Power Cable (Starts cleanly at Hanger feed-through port -> contours down -> enters ESP visual head!)
  const espRow = map.tubingRows.find((t) => t.kind === 'esp');
  let espCableTopX = 7.6;
  if (espRow) {
    const espVis = visMap.get(espRow.row);
    const cablePts: CoordPoint[] = [];
    let lastCableX = 7.6;
    for (const tr of map.tubingRows) {
      if (tr.kind === 'datum' || tr.kind === 'hanger') continue;
      if (tr.row === espRow.row) break;
      if (tr.kind === 'tubing' || tr.kind === 'pup_joint') {
        const cxOff = Number(Math.min(prodHw - 1.8, excelPipeHalfX(getComponentOdInches(tr)) + 2.7).toFixed(2));
        const trVis = visMap.get(tr.row);
        if (cablePts.length === 0) {
          espCableTopX = cxOff;
          cablePts.push({ x: cxOff, y: 0 });
        } else if (Math.abs(cxOff - lastCableX) > 0.15 && trVis) {
          cablePts.push({ x: lastCableX, y: { formula: trVis.topRef, result: trVis.visTopVal } });
          cablePts.push({ x: cxOff, y: { formula: trVis.topRef, result: trVis.visTopVal } });
        }
        lastCableX = cxOff;
      }
    }
    if (cablePts.length === 0) cablePts.push({ x: lastCableX, y: 0 });
    const espTopF = espVis ? espVis.topRef : `${S1}!L${espRow.row}`;
    const espTopV = espVis ? espVis.visTopVal : espRow.topDepthFt;
    cablePts.push({ x: lastCableX, y: { formula: espTopF, result: espTopV } });
    cablePts.push({ x: 3.2, y: { formula: espTopF, result: espTopV } });
    pushSeries(cablePts, {
      nameCached: 'ESP Power Cable',
      lineColorHex: 'EA580C',
      lineWidthPt: 1.75,
    });
  }
  const rodPumpRows = map.tubingRows.filter((t) => t.kind === 'srp' || t.kind === 'pcp');
  const rodPumpRow = rodPumpRows[rodPumpRows.length - 1];
  const psnSrp = !rodPumpRow && model.pumpSpecsSrp ? model.pumpSpecsSrp : null;
  const psnSrpChartRow = psnSrp
    ? map.tubingRows.find((t) => t.id === psnSrp.targetPsn.id) ??
      map.tubingRows.find((t) => t.kind === 'psn')
    : undefined;
  const psnSrpVis = psnSrpChartRow ? visMap.get(psnSrpChartRow.row) : undefined;
  const psnSrpSpanVal = Math.max(
    30,
    Math.min(
      Math.round(scale.yMax * 0.032),
      Math.round((psnSrp?.pumpLengthFt ?? 24) * 3.5)
    )
  );

  const pushRodCouplings = (endFormula: string, endVal: number, colorHex: string) => {
    const teeY = Math.round(scale.yMin * 0.85);
    const treeCapY = Math.round(scale.yMin * 0.71);
    // Purple SRP pumping-unit beam tee sitting cleanly ABOVE the tree cap with full headroom!
    pushSeries(
      [
        { x: -13, y: teeY + Math.round(scale.niceStep * 0.03) },
        { x: 13, y: teeY - Math.round(scale.niceStep * 0.03) },
      ],
      { nameCached: 'SRP Beam Tee', lineColorHex: colorHex, lineWidthPt: 2.5 }
    );
    pushSeries(
      [
        { x: 0, y: teeY },
        { x: 0, y: treeCapY },
      ],
      { nameCached: 'SRP Polished Rod Stub', lineColorHex: colorHex, lineWidthPt: 1.9 }
    );
    // Solid crisp purple square sucker rod coupling markers evenly spaced along the live string
    const dotCount = Math.max(5, Math.min(11, Math.round((endVal / Math.max(1, maxDepthVal)) * 16)));
    const couplingPts: CoordPoint[] = [];
    for (let k = 1; k < dotCount; k++) {
      const frac = Number((k / dotCount).toFixed(4));
      couplingPts.push({
        x: 0,
        y: { formula: `(${endFormula})*${frac}`, result: Number((endVal * frac).toFixed(1)) },
      });
    }
    if (couplingPts.length > 0) {
      pushSeries(couplingPts, {
        nameCached: 'Rod Couplings',
        noLine: true,
        markerSymbol: 'square',
        markerSize: 4,
        markerColorHex: colorHex,
        markerNoBorder: true,
      });
    }
  };

  if (rodPumpRow) {
    const rodVis = visMap.get(rodPumpRow.row);
    const rodEndF = rodVis ? rodVis.topRef : `${S1}!L${rodPumpRow.row}`;
    const rodEndV = rodVis ? rodVis.visTopVal : rodPumpRow.topDepthFt;
    pushSeries(
      [
        { x: 0, y: 0 },
        { x: 0, y: { formula: rodEndF, result: rodEndV } },
      ],
      {
        nameCached: 'Rod String',
        lineColorHex: '6D28D9',
        lineWidthPt: 1.7,
      }
    );
    pushRodCouplings(rodEndF, rodEndV, '6D28D9');
  } else if (psnSrp && psnSrpVis) {
    const isTopHd = psnSrp.seatMode === 'top_hold_down';
    const rodEndF = isTopHd
      ? psnSrpVis.botRef
      : `MAX(0,${psnSrpVis.topRef}-${psnSrpSpanVal})`;
    const rodEndV = isTopHd
      ? psnSrpVis.visBotVal
      : Math.max(0, psnSrpVis.visTopVal - psnSrpSpanVal);
    pushSeries(
      [
        { x: 0, y: 0 },
        { x: 0, y: { formula: rodEndF, result: rodEndV } },
      ],
      {
        nameCached: 'Sucker Rod String',
        lineColorHex: '6D28D9',
        lineWidthPt: 2.0,
      }
    );
    pushRodCouplings(rodEndF, rodEndV, '6D28D9');
  }

  // LIVE Downhole Tools & Lift Pumps (Multi-Section Shaded ESP, Crisp PSN, Enhanced Hanger, Tapered Crossovers!)
  map.tubingRows.forEach((tr, rowIdx) => {
    if (tr.kind === 'datum' || tubularKinds.has(tr.kind)) return;
    const vis = visMap.get(tr.row);
    if (!vis) return;
    const isLift = tr.kind === 'esp' || tr.kind === 'srp' || tr.kind === 'pcp';
    const isPsn = tr.kind === 'psn';
    const isHanger = tr.kind === 'hanger';
    const isPacker = tr.kind === 'packer' || tr.kind === 'tac';
    const isCrossover = tr.kind === 'crossover';

    const odIn = getComponentOdInches(tr);
    const toolPt = excelToolWidthPt(odIn, tr.kind);

    const rawTopF = vis.topRef;
    const rawBotF = vis.botRef;
    const topF = isHanger ? rawTopF : guardTbgY(tr.row, rawTopF);
    const botF = isHanger ? rawBotF : guardTbgY(tr.row, rawBotF);
    const topVal = vis.visTopVal;
    const botVal = vis.visBotVal;
    const midF = isHanger ? `(${rawTopF}+${rawBotF})/2` : guardTbgY(tr.row, `(${rawTopF}+${rawBotF})/2`);
    const midVal = (topVal + botVal) / 2;
    const spanVal = Math.max(1, botVal - topVal);
    const lerpF = (frac: number) =>
      isHanger
        ? `${rawTopF}+(${rawBotF}-${rawTopF})*${frac}`
        : guardTbgY(tr.row, `${rawTopF}+(${rawBotF}-${rawTopF})*${frac}`);
    const lerpV = (frac: number) => topVal + spanVal * frac;

    if (isPsn) {
      pushSeries(
        [
          { x: 0, y: { formula: topF, result: topVal } },
          { x: 0, y: { formula: botF, result: botVal } },
        ],
        { nameCached: 'PSN Border', lineColorHex: 'B45309', lineWidthPt: toolPt + 2.4 }
      );
      pushSeries(
        [
          { x: 0, y: { formula: lerpF(0.08), result: lerpV(0.08) } },
          { x: 0, y: { formula: lerpF(0.92), result: lerpV(0.92) } },
        ],
        { nameCached: 'PSN Body', lineColorHex: 'FEF08A', lineWidthPt: Math.max(10.5, toolPt - 0.8) }
      );
      pushSeries(
        [{ x: 0, y: { formula: midF, result: midVal } }],
        {
          nameCached: 'PSN',
          noLine: true,
          markerSymbol: 'none',
          showSerNameLabel: true,
          labelPos: 'ctr',
          labelColorHex: '78350F',
          labelSizePt: 7.5,
          labelTransparentBg: true,
        }
      );

      // Pump-Specs-driven SRP Insert Pump seated directly on this target PSN
      if (psnSrp && psnSrpChartRow && psnSrpChartRow.row === tr.row) {
        const isTopHd = psnSrp.seatMode === 'top_hold_down';
        const pRawTopF = isTopHd ? rawBotF : `MAX(0,${rawTopF}-${psnSrpSpanVal})`;
        const pRawBotF = isTopHd ? `${rawBotF}+${psnSrpSpanVal}` : rawTopF;
        const pTopF = guardTbgY(tr.row, pRawTopF);
        const pBotF = guardTbgY(tr.row, pRawBotF);
        const pTopV = isTopHd ? botVal : Math.max(0, topVal - psnSrpSpanVal);
        const pBotV = isTopHd ? botVal + psnSrpSpanVal : topVal;
        const pSpanV = Math.max(1, pBotV - pTopV);
        const pLerpF = (frac: number) =>
          guardTbgY(tr.row, `${pRawTopF}+(${pRawBotF}-${pRawTopF})*${frac}`);
        const pLerpV = (frac: number) => pTopV + pSpanV * frac;
        const srpPt = Math.max(6.4, Math.min(9.0, toolPt * 0.56));

        pushSeries(
          [
            { x: 0, y: { formula: pTopF, result: pTopV } },
            { x: 0, y: { formula: pBotF, result: pBotV } },
          ],
          { nameCached: 'SRP Frame', lineColorHex: '1E1B4B', lineWidthPt: srpPt + 1.8 }
        );
        const srpBands = isTopHd
          ? [
              { f0: 0.02, f1: 0.16, hex: 'F59E0B', tag: 'Top Hold-Down' },
              { f0: 0.18, f1: 0.34, hex: '5B21B6', tag: 'Plunger' },
              { f0: 0.36, f1: 0.80, hex: '6D28D9', tag: 'Barrel' },
              { f0: 0.82, f1: 0.97, hex: '3B0764', tag: 'Valve' },
            ]
          : [
              { f0: 0.03, f1: 0.18, hex: '5B21B6', tag: 'Plunger' },
              { f0: 0.20, f1: 0.68, hex: '6D28D9', tag: 'Barrel' },
              { f0: 0.70, f1: 0.82, hex: '3B0764', tag: 'Valve' },
              { f0: 0.84, f1: 0.98, hex: 'F59E0B', tag: 'Bottom Hold-Down' },
            ];
        srpBands.forEach((b) => {
          pushSeries(
            [
              { x: 0, y: { formula: pLerpF(b.f0), result: pLerpV(b.f0) } },
              { x: 0, y: { formula: pLerpF(b.f1), result: pLerpV(b.f1) } },
            ],
            { nameCached: `SRP ${b.tag}`, lineColorHex: b.hex, lineWidthPt: Math.max(5.2, srpPt - 0.5) }
          );
        });
        pushSeries(
          [{ x: -6.5, y: { formula: pLerpF(0.50), result: pLerpV(0.50) } }],
          {
            nameCached: 'SRP',
            noLine: true,
            markerSymbol: 'none',
            showSerNameLabel: true,
            labelPos: 'l',
            labelColorHex: '5B21B6',
            labelSizePt: 6.8,
            labelTransparentBg: true,
          }
        );
      }
    } else if (isLift) {
      const badgeTxt = tr.kind === 'esp' ? 'ESP' : tr.kind === 'srp' ? 'SRP' : 'PCP';
      const innerPt = Math.max(12.5, toolPt - 0.6);
      // Dark outer steel casing frame
      pushSeries(
        [
          { x: 0, y: { formula: topF, result: topVal } },
          { x: 0, y: { formula: botF, result: botVal } },
        ],
        { nameCached: `${badgeTxt} Frame`, lineColorHex: '0F172A', lineWidthPt: toolPt + 3.0 }
      );

      // Authentic multi-section pump cylinder bands (exact match to Program Sketch — NO vertical highlight line!)
      const bands: { f0: number; f1: number; hex: string; tag: string }[] =
        tr.kind === 'esp'
          ? [
              { f0: 0.03, f1: 0.13, hex: '1E3A8A', tag: 'Head' },
              { f0: 0.15, f1: 0.54, hex: '1D4ED8', tag: 'Pump' },
              { f0: 0.56, f1: 0.67, hex: 'CBD5E1', tag: 'Intake' },
              { f0: 0.69, f1: 0.81, hex: '3B82F6', tag: 'Seal' },
              { f0: 0.83, f1: 0.97, hex: '1E293B', tag: 'Motor' },
            ]
          : tr.kind === 'srp'
          ? tr.srpSeatMode === 'top_hold_down'
            ? [
                { f0: 0.03, f1: 0.16, hex: 'F59E0B', tag: 'Top Hold-Down' },
                { f0: 0.18, f1: 0.30, hex: '5B21B6', tag: 'Plunger' },
                { f0: 0.32, f1: 0.80, hex: '6D28D9', tag: 'Barrel' },
                { f0: 0.82, f1: 0.97, hex: '3B0764', tag: 'Valve' },
              ]
            : [
                { f0: 0.03, f1: 0.18, hex: '5B21B6', tag: 'Plunger' },
                { f0: 0.20, f1: 0.70, hex: '6D28D9', tag: 'Barrel' },
                { f0: 0.72, f1: 0.82, hex: '3B0764', tag: 'Valve' },
                { f0: 0.84, f1: 0.97, hex: tr.seatedPsnId ? 'F59E0B' : 'CBD5E1', tag: 'Bottom Hold-Down' },
              ]
          : [
              { f0: 0.03, f1: 0.18, hex: '115E59', tag: 'Collar' },
              { f0: 0.20, f1: 0.74, hex: '0F766E', tag: 'Stator' },
              { f0: 0.76, f1: 0.84, hex: 'CBD5E1', tag: 'Tag' },
              { f0: 0.86, f1: 0.97, hex: '134E4A', tag: 'Pin' },
            ];

      bands.forEach((b) => {
        pushSeries(
          [
            { x: 0, y: { formula: lerpF(b.f0), result: lerpV(b.f0) } },
            { x: 0, y: { formula: lerpF(b.f1), result: lerpV(b.f1) } },
          ],
          { nameCached: `${badgeTxt} ${b.tag}`, lineColorHex: b.hex, lineWidthPt: innerPt }
        );
      });

      const lblFrac = tr.kind === 'esp' ? 0.345 : 0.47;
      pushSeries(
        [{ x: 0, y: { formula: lerpF(lblFrac), result: lerpV(lblFrac) } }],
        {
          nameCached: badgeTxt,
          noLine: true,
          markerSymbol: 'none',
          showSerNameLabel: true,
          labelPos: 'ctr',
          labelColorHex: 'FFFFFF',
          labelSizePt: 7.8,
          labelTransparentBg: true,
        }
      );
    } else if (isHanger) {
      // Crisp Tubing Hanger sitting flush under the wellhead spool at 0' with white bore & orange ESP feed-through port
      pushSeries(
        [
          { x: -11.5, y: 0 },
          { x: 11.5, y: 0 },
        ],
        { nameCached: 'Tubing Hanger Outer', lineColorHex: '334155', lineWidthPt: 8.5 }
      );
      pushSeries(
        [
          { x: -10.5, y: 0 },
          { x: 10.5, y: 0 },
        ],
        { nameCached: 'Tubing Hanger Body', lineColorHex: '64748B', lineWidthPt: 5.5 }
      );
      pushSeries(
        [
          { x: -3.6, y: 0 },
          { x: 3.6, y: 0 },
        ],
        { nameCached: 'Tubing Hanger Bore', lineColorHex: 'F8FAFC', lineWidthPt: 4.8 }
      );
      if (espRow) {
        pushSeries(
          [
            { x: espCableTopX - 1.1, y: 0 },
            { x: espCableTopX + 1.1, y: 0 },
          ],
          { nameCached: 'ESP Feed-Through Port', lineColorHex: 'EA580C', lineWidthPt: 5.2 }
        );
      }
    } else if (isCrossover) {
      // Tapered 2-tier Crossover connecting upper tubing OD to lower tubing OD + "XO" tag
      const prevPipe = [...map.tubingRows.slice(0, rowIdx)]
        .reverse()
        .find((r) => r.kind === 'tubing' || r.kind === 'pup_joint');
      const nextPipe = map.tubingRows
        .slice(rowIdx + 1)
        .find((r) => r.kind === 'tubing' || r.kind === 'pup_joint');
      const upX = prevPipe ? excelPipeHalfX(getComponentOdInches(prevPipe)) + 1.2 : 5.8;
      const dnX = nextPipe ? excelPipeHalfX(getComponentOdInches(nextPipe)) + 1.2 : 4.2;
      pushSeries(
        [
          { x: -upX, y: { formula: topF, result: topVal } },
          { x: upX, y: { formula: topF, result: topVal } },
          { x: dnX, y: { formula: botF, result: botVal } },
          { x: -dnX, y: { formula: botF, result: botVal } },
          { x: -upX, y: { formula: topF, result: topVal } },
        ],
        { nameCached: `Crossover ${tr.row}`, lineColorHex: '6D28D9', lineWidthPt: 2.2 }
      );
      pushSeries(
        [{ x: 0, y: { formula: midF, result: midVal } }],
        {
          nameCached: 'XO',
          noLine: true,
          markerSymbol: 'none',
          showSerNameLabel: true,
          labelPos: 'ctr',
          labelColorHex: '4C1D95',
          labelSizePt: 6.8,
          labelTransparentBg: true,
        }
      );
    } else {
      const shortTagMap: Record<string, string> = {
        sssv: 'SSSV',
        ssd: 'SSD',
        glv: 'GLV',
        nipple: 'XN',
        check_valve: 'CV',
        drain_sub: 'DRN',
        chem_inj: 'CIM',
        seal_assembly: 'SEAL',
        on_off_tool: 'O/O',
        shear_sub: 'SHR',
        catcher_sub: 'CTCH',
        pdg: 'PDG',
        y_tool: 'Y-TL',
        tac: 'TAC',
      };
      if (isPacker) {
        const pkHw = getEnclosingCasingHwLive((tr.topDepthFt + tr.bottomDepthFt) / 2);
        const pkSide = Math.max(3.5, pkHw - 0.6);
        const boreX = Math.max(2.6, Math.min(4.8, excelPipeHalfX(getComponentOdInches(tr))));
        const pkColor = tr.kind === 'tac' ? '4F46E5' : '1E293B';
        // Gap-free solid dark slate packer elastomer body on left & right of central mandrel
        [-1, 1].forEach((side) => {
          const xIn = side * boreX;
          const xOut = side * pkSide;
          const fillPts: CoordPoint[] = [];
          [0.18, 0.5, 0.82].forEach((f, fi) => {
            const xf = Number((xIn + (xOut - xIn) * f).toFixed(2));
            fillPts.push({ x: xf, y: { formula: topF, result: topVal } });
            fillPts.push({ x: xf, y: { formula: botF, result: botVal } });
            if (fi < 2) fillPts.push({ x: null, y: null });
          });
          pushSeries(fillPts, {
            nameCached: `PKR Body ${side < 0 ? 'L' : 'R'}`,
            lineColorHex: pkColor,
            lineWidthPt: 7.5,
          });
          // Crisp X-brace diagonal cross-lines ON TOP of solid body
          pushSeries(
            [
              { x: xIn, y: { formula: topF, result: topVal } },
              { x: xOut, y: { formula: botF, result: botVal } },
              { x: null, y: null },
              { x: xOut, y: { formula: topF, result: topVal } },
              { x: xIn, y: { formula: botF, result: botVal } },
            ],
            { nameCached: `PKR X-Brace ${side < 0 ? 'L' : 'R'}`, lineColorHex: '94A3B8', lineWidthPt: 0.95 }
          );
        });
        // Gap-free light-blue central mandrel bore + steel mandrel walls passing cleanly through packer
        const mPts: CoordPoint[] = [];
        [-boreX * 0.5, 0, boreX * 0.5].forEach((mx, mi) => {
          const rmx = Number(mx.toFixed(2));
          mPts.push({ x: rmx, y: { formula: topF, result: topVal } });
          mPts.push({ x: rmx, y: { formula: botF, result: botVal } });
          if (mi < 2) mPts.push({ x: null, y: null });
        });
        pushSeries(mPts, {
          nameCached: 'PKR Mandrel Bore',
          lineColorHex: 'E0F2FE',
          lineWidthPt: 5.5,
        });
        pushSeries(
          [
            { x: -boreX, y: { formula: topF, result: topVal } },
            { x: -boreX, y: { formula: botF, result: botVal } },
            { x: null, y: null },
            { x: boreX, y: { formula: topF, result: topVal } },
            { x: boreX, y: { formula: botF, result: botVal } },
          ],
          { nameCached: 'PKR Mandrel Walls', lineColorHex: '0F172A', lineWidthPt: 1.3 }
        );
        // Crisp outer dark rectangular frame ON TOP
        pushSeries(
          [
            { x: -pkSide, y: { formula: topF, result: topVal } },
            { x: pkSide, y: { formula: topF, result: topVal } },
            { x: pkSide, y: { formula: botF, result: botVal } },
            { x: -pkSide, y: { formula: botF, result: botVal } },
            { x: -pkSide, y: { formula: topF, result: topVal } },
          ],
          { nameCached: `${tr.description} Frame`, lineColorHex: '0F172A', lineWidthPt: 1.4 }
        );
        // Crisp left-side HYD / MECH / TAC tag matching app screenshot
        pushSeries(
          [{ x: -(pkSide + 2.4), y: { formula: midF, result: midVal } }],
          {
            nameCached: tr.kind === 'tac' ? 'TAC' : (tr.packerProfile === 'mechanical_tension' ? 'MECH' : 'HYD'),
            noLine: true,
            markerSymbol: 'none',
            showSerNameLabel: true,
            labelPos: 'l',
            labelColorHex: '334155',
            labelSizePt: 6.4,
            labelTransparentBg: true,
          }
        );
      } else if (tr.kind === 'catcher_sub') {
        const cxW = 7.4;
        // Outer amber ball-catcher housing
        pushSeries(
          [
            { x: 0, y: { formula: topF, result: topVal } },
            { x: 0, y: { formula: botF, result: botVal } },
          ],
          { nameCached: 'CTCH Body', lineColorHex: 'FEF3C7', lineWidthPt: Math.max(12, toolPt) }
        );
        pushSeries(
          [
            { x: -cxW, y: { formula: topF, result: topVal } },
            { x: cxW, y: { formula: topF, result: topVal } },
            { x: cxW, y: { formula: botF, result: botVal } },
            { x: -cxW, y: { formula: botF, result: botVal } },
            { x: -cxW, y: { formula: topF, result: topVal } },
          ],
          { nameCached: 'CTCH Frame', lineColorHex: 'B45309', lineWidthPt: 1.5 }
        );
        // Tapered ball seat + shear-pin dashed line + steel setting ball
        pushSeries(
          [
            { x: -cxW + 0.8, y: { formula: lerpF(0.22), result: lerpV(0.22) } },
            { x: -2.0, y: { formula: lerpF(0.84), result: lerpV(0.84) } },
          ],
          { nameCached: 'CTCH Seat L', lineColorHex: '92400E', lineWidthPt: 1.3 }
        );
        pushSeries(
          [
            { x: cxW - 0.8, y: { formula: lerpF(0.22), result: lerpV(0.22) } },
            { x: 2.0, y: { formula: lerpF(0.84), result: lerpV(0.84) } },
          ],
          { nameCached: 'CTCH Seat R', lineColorHex: '92400E', lineWidthPt: 1.3 }
        );
        pushSeries(
          [
            { x: -cxW + 0.6, y: { formula: lerpF(0.66), result: lerpV(0.66) } },
            { x: cxW - 0.6, y: { formula: lerpF(0.66), result: lerpV(0.66) } },
          ],
          { nameCached: 'CTCH Shear Pin', lineColorHex: '78350F', lineWidthPt: 1.0, lineDash: 'dash' }
        );
        pushSeries(
          [{ x: 0, y: { formula: lerpF(0.46), result: lerpV(0.46) } }],
          {
            nameCached: 'Setting Ball',
            noLine: true,
            markerSymbol: 'circle',
            markerSize: 5,
            markerColorHex: '334155',
          }
        );
        pushSeries(
          [{ x: -(cxW + 2.0), y: { formula: midF, result: midVal } }],
          {
            nameCached: 'CTCH',
            noLine: true,
            markerSymbol: 'none',
            showSerNameLabel: true,
            labelPos: 'l',
            labelColorHex: '92400E',
            labelSizePt: 6.2,
            labelTransparentBg: true,
          }
        );
      } else if (tr.kind === 'wleg') {
        // Beveled 45-degree Wireline Re-Entry Guide matching app screenshot
        const wx = 5.4;
        pushSeries(
          [
            { x: -wx, y: { formula: topF, result: topVal } },
            { x: wx, y: { formula: topF, result: topVal } },
            { x: wx, y: { formula: lerpF(0.62), result: lerpV(0.62) } },
            { x: -wx, y: { formula: botF, result: botVal } },
            { x: -wx, y: { formula: topF, result: topVal } },
          ],
          { nameCached: 'WLEG Shoe', lineColorHex: '1E293B', lineWidthPt: 2.2 }
        );
        pushSeries(
          [
            { x: 0, y: { formula: topF, result: topVal } },
            { x: 0, y: { formula: lerpF(0.76), result: lerpV(0.76) } },
          ],
          { nameCached: 'WLEG Fill', lineColorHex: '475569', lineWidthPt: 9.0 }
        );
      } else {
        pushSeries(
          [
            { x: 0, y: { formula: topF, result: topVal } },
            { x: 0, y: { formula: botF, result: botVal } },
          ],
          {
            nameCached: tr.description,
            lineColorHex: tr.colorHex || '1E293B',
            lineWidthPt: toolPt,
          }
        );
        if (shortTagMap[tr.kind]) {
          pushSeries(
            [{ x: 0, y: { formula: midF, result: midVal } }],
            {
              nameCached: shortTagMap[tr.kind],
              noLine: true,
              markerSymbol: 'none',
              showSerNameLabel: true,
              labelPos: 'ctr',
              labelColorHex: 'FFFFFF',
              labelSizePt: 6.5,
              labelTransparentBg: true,
            }
          );
        }
      }
    }
  });

  // Live EOT Crisp Blue End-of-Tubing Cap Tick (Hidden when no downhole tubing/components exist beyond RKB datum!)
  const hasDownholeString = map.tubingRows.some((t) => t.kind !== 'datum');
  const eotVisFormula = lastBodyVisInfo ? lastBodyVisInfo.botRef : 'B5';
  const eotVisVal = lastBodyVisInfo ? lastBodyVisInfo.visBotVal : model.eotFt;
  if (hasDownholeString && model.eotFt > 0) {
    pushSeries(
      [
        { x: -7.5, y: { formula: eotVisFormula, result: eotVisVal } },
        { x: 7.5, y: { formula: eotVisFormula, result: eotVisVal } },
      ],
      {
        nameCached: 'EOT Cap',
        lineColorHex: '1D4ED8',
        lineWidthPt: 2.6,
      }
    );
  }

  // =========================================================================
  // LIVE EXECUTIVE 2-LINE CALLOUTS + EXCEL ANTI-COLLISION SOLVER (Cols I..N)
  // Uses Line1 & CHAR(10) & Line2 matching the exact approved El Hamra design!
  // =========================================================================
  interface LiveCalloutDef {
    elementTag: string;
    anchorX: number;
    anchorYFormula: string;
    anchorYVal: number;
    line1Formula?: string;
    line1Cached: string;
    line2Formula?: string;
    line2Cached?: string;
    textFormula: string;
    textCached: string;
    colorHex: string;
    hiddenFormula?: string;
  }
  const liveCallouts: LiveCalloutDef[] = [];

  // Helpers: Strip "[Drift ...]" cleanly in live Excel formulas & format lengths without stray trailing dot ("1'" not "1.'")
  const stripDriftF = (cellRef: string) =>
    `IF(ISNUMBER(FIND("[",${cellRef})),TRIM(LEFT(${cellRef},FIND("[",${cellRef})-1)),${cellRef})`;
  const stripDriftJs = (txt: string) => txt.replace(/\s*\[Drift[^\]]*\]/gi, '').trim();
  const cleanNumF = (cellRef: string, force2Dec = false) =>
    force2Dec
      ? `TEXT(${cellRef},"#,##0.00")`
      : `IF(MOD(${cellRef},1)=0,TEXT(${cellRef},"#,##0"),TEXT(${cellRef},"#,##0.##"))`;

  // 1. Tubing Hanger (2-line, anchored cleanly at 0' right edge of Hanger)
  const hangerRow = map.tubingRows.find((t) => t.kind === 'hanger');
  if (hangerRow) {
    const l1F = stripDriftF(`${S1}!H${hangerRow.row}`);
    const l1C = stripDriftJs(hangerRow.description);
    const l2F = `"RKB "&${S1}!${map.rkbCell}&"' · KB "&${S1}!${kbCell}&"' / GL "&${S1}!${glCell}&"'"`;
    const l2C = `RKB ${model.header.rkbFt}' · KB ${model.header.kbFt}' / GL ${model.header.glFt}'`;
    liveCallouts.push({
      elementTag: 'Tubing Hanger',
      anchorX: 11.5,
      anchorYFormula: '0',
      anchorYVal: 0,
      line1Formula: l1F,
      line1Cached: l1C,
      line2Formula: l2F,
      line2Cached: l2C,
      textFormula: `${l1F}&CHAR(10)&${l2F}`,
      textCached: `${l1C}\n${l2C}`,
      colorHex: '334155',
    });
  }

  // 2. Casing Shoes & Liner TOL Hangers (2-line, auto-hidden if Shoe Depth cleared/zeroed!)
  sortedCsgIdx.forEach((csg, idx) => {
    const hw = csgHws[idx] ?? 17;
    const prevHw = idx > 0 ? csgHws[idx - 1] ?? hw + 5 : hw + 5;
    const runInfo = getCasingRunInfo(csg);
    const csgHidden = `OR(${S1}!J${csg.row}="",${S1}!J${csg.row}<=0)`;
    if (runInfo.isLiner) {
      const l1F = `${S1}!F${csg.row}&" Liner Hanger (TOL) @ ${runInfo.topDepthFt.toLocaleString()}' MD"`;
      const l1C = `${csg.size} Liner Hanger (TOL) @ ${runInfo.topDepthFt.toLocaleString()}' MD`;
      const l2F = `${S1}!G${csg.row}&" ppf · "&${S1}!I${csg.row}`;
      const l2C = `${csg.weightPpf} ppf · ${csg.grade}`;
      liveCallouts.push({
        elementTag: `${csg.size} Liner TOL`,
        anchorX: prevHw + 1.5,
        anchorYFormula: String(runInfo.topDepthFt),
        anchorYVal: runInfo.topDepthFt,
        line1Formula: l1F,
        line1Cached: l1C,
        line2Formula: l2F,
        line2Cached: l2C,
        textFormula: `${l1F}&CHAR(10)&${l2F}`,
        textCached: `${l1C}\n${l2C}`,
        colorHex: csg.colorHex || '1E293B',
        hiddenFormula: csgHidden,
      });
    }
    const shortTag = runInfo.isLiner
      ? 'Liner Shoe'
      : idx === sortedCsgIdx.length - 1
      ? 'Prod. Shoe'
      : idx === 0
      ? 'Shoe'
      : 'CSG Shoe';
    const l1F = `${S1}!F${csg.row}&" ${shortTag} @ "&TEXT(${S1}!J${csg.row},"#,##0")&"' MD"`;
    const l1C = `${csg.size} ${shortTag} @ ${csg.shoeDepthFt.toLocaleString()}' MD`;
    const cleanTopF = runInfo.isLiner
      ? `TRIM(SUBSTITUTE(${S1}!K${csg.row},"(Liner)",""))`
      : `${S1}!K${csg.row}`;
    const cleanTopC = runInfo.isLiner
      ? runInfo.displayTop.replace(/\s*\(Liner\)/gi, '').trim()
      : runInfo.displayTop;
    const l2F = `${S1}!G${csg.row}&" ppf · "&${S1}!I${csg.row}&" · "&${cleanTopF}`;
    const l2C = `${csg.weightPpf} ppf · ${csg.grade} · ${cleanTopC}`;
    liveCallouts.push({
      elementTag: `${csg.size} ${shortTag}`,
      anchorX: Math.min(42.5, hw + 3.8),
      anchorYFormula: `IF(${csgHidden},0,${S1}!J${csg.row})`,
      anchorYVal: csg.shoeDepthFt,
      line1Formula: l1F,
      line1Cached: l1C,
      line2Formula: l2F,
      line2Cached: l2C,
      textFormula: `${l1F}&CHAR(10)&${l2F}`,
      textCached: `${l1C}\n${l2C}`,
      colorHex: csg.colorHex || '1E293B',
      hiddenFormula: csgHidden,
    });
  });

  // 3. Tubing Runs (Call out first run AND any subsequent tubing run with a different OD/description!)
  let lastTbgKey: string | null = null;
  let tbgCalloutIdx = 0;
  map.tubingRows.forEach((tr) => {
    if (tr.kind !== 'tubing') return;
    const key = `${getComponentOdInches(tr).toFixed(2)}|${tr.description.trim().toLowerCase()}`;
    if (lastTbgKey === key) return;
    lastTbgKey = key;
    tbgCalloutIdx += 1;
    const vis = visMap.get(tr.row);
    const midF = vis ? `(${vis.topRef}+${vis.botRef})/2` : `${S1}!L${tr.row}+${S1}!K${tr.row}/2`;
    const midV = vis ? (vis.visTopVal + vis.visBotVal) / 2 : (tr.topDepthFt + tr.bottomDepthFt) / 2;
    const anchorX = Number(excelPipeHalfX(getComponentOdInches(tr)).toFixed(1));
    const l1F = stripDriftF(`${S1}!H${tr.row}`);
    const l1C = stripDriftJs(tr.description);
    const l2F = `${S1}!G${tr.row}&" jts ("&TEXT(${S1}!K${tr.row},"#,##0")&"')"`;
    const l2C = `${tr.joints} jts (${tr.lengthFt.toLocaleString()}')`;
    liveCallouts.push({
      elementTag: tbgCalloutIdx === 1 ? 'Tubing String' : `Tubing Run #${tbgCalloutIdx}`,
      anchorX,
      anchorYFormula: midF,
      anchorYVal: midV,
      line1Formula: l1F,
      line1Cached: l1C,
      line2Formula: l2F,
      line2Cached: l2C,
      textFormula: `${l1F}&CHAR(10)&${l2F}`,
      textCached: `${l1C}\n${l2C}`,
      colorHex: tr.colorHex || '0284C7',
      hiddenFormula: `OR(${S1}!K${tr.row}="",${S1}!K${tr.row}<=0)`,
    });
  });

  // 4. Downhole Tools & Lift Pumps (concise 2-line, anchored flush to visual edge!)
  const toolRows = map.tubingRows.filter(
    (t) => t.kind !== 'datum' && t.kind !== 'hanger' && t.kind !== 'tubing'
  );
  const kindTagNames: Record<string, string> = {
    psn: 'PSN',
    packer: 'Packer',
    tac: 'Tubing Anchor',
    catcher_sub: 'Catcher Sub',
    wleg: 'WLEG',
    esp: 'ESP Assembly',
    srp: 'SRP Pump',
    pcp: 'PCP Pump',
    sssv: 'SSSV',
    ssd: 'SSD',
    nipple: 'Landing Nipple',
    crossover: 'Crossover',
  };
  toolRows.forEach((tr) => {
    const isLift = tr.kind === 'esp' || tr.kind === 'srp' || tr.kind === 'pcp';
    const vis = visMap.get(tr.row);
    const anchorYFormula = vis
      ? `(${vis.topRef}+${vis.botRef})/2`
      : isLift
      ? `${S1}!L${tr.row}+${S1}!K${tr.row}/2`
      : `${S1}!L${tr.row}`;
    const anchorYVal = vis
      ? (vis.visTopVal + vis.visBotVal) / 2
      : isLift
      ? (tr.topDepthFt + tr.bottomDepthFt) / 2
      : tr.topDepthFt;
    const localHw = getEnclosingCasingHw((tr.topDepthFt + tr.bottomDepthFt) / 2);
    const ax =
      tr.kind === 'packer' || tr.kind === 'tac'
        ? Math.max(4, localHw - 0.6)
        : tr.kind === 'psn'
        ? 5.6
        : tr.kind === 'catcher_sub'
        ? 7.4
        : tr.kind === 'wleg'
        ? 5.4
        : isLift
        ? 7.2
        : 6.2;
    const l1F = stripDriftF(`${S1}!H${tr.row}`);
    const l1C = stripDriftJs(tr.description);
    const l2F = `"@ "&TEXT(${S1}!L${tr.row},"#,##0")&"' MD"`;
    const l2C = `@ ${Math.round(tr.topDepthFt).toLocaleString()}' MD`;
    liveCallouts.push({
      elementTag: kindTagNames[tr.kind] || stripDriftJs(tr.description).slice(0, 18),
      anchorX: ax,
      anchorYFormula,
      anchorYVal,
      line1Formula: l1F,
      line1Cached: l1C,
      line2Formula: l2F,
      line2Cached: l2C,
      textFormula: `${l1F}&CHAR(10)&${l2F}`,
      textCached: `${l1C}\n${l2C}`,
      colorHex: tr.colorHex || '1D4ED8',
      hiddenFormula: `OR(${S1}!K${tr.row}="",${S1}!K${tr.row}<=0)`,
    });
  });

  // 4b. Pump-Specs-driven Sucker Rod String & Seated SRP Insert Pump Callouts (concise executive format!)
  if (psnSrp && psnSrpChartRow && psnSrpVis) {
    const isTopHd = psnSrp.seatMode === 'top_hold_down';
    const pTopF = isTopHd ? psnSrpVis.botRef : `MAX(0,${psnSrpVis.topRef}-${psnSrpSpanVal})`;
    const pBotF = isTopHd ? `${psnSrpVis.botRef}+${psnSrpSpanVal}` : psnSrpVis.topRef;
    const pTopV = isTopHd ? psnSrpVis.visBotVal : Math.max(0, psnSrpVis.visTopVal - psnSrpSpanVal);
    const pBotV = isTopHd ? psnSrpVis.visBotVal + psnSrpSpanVal : psnSrpVis.visTopVal;
    const rodMidF = `(${pTopF})*0.42`;
    const rodMidV = pTopV * 0.42;
    const psnItemTag = psnSrp.targetPsn.itemNo ? `PSN #${psnSrp.targetPsn.itemNo}` : 'PSN';

    const rodSummaryClean = psnSrp.rodSummary || `Surface → ${Math.round(psnSrp.targetPsn.topDepthFt).toLocaleString()}' MD`;
    const liveRodFormula =
      map.rodQtyTotalCell && map.rodLenTotalCell
        ? `TEXT(${S1}!${map.rodQtyTotalCell},"#,##0")&" rods · "&TEXT(${S1}!${map.rodLenTotalCell},"#,##0")&"'"`
        : map.rodLenTotalCell
        ? `TEXT(${S1}!${map.rodLenTotalCell},"#,##0")&"'"`
        : `"${escExcelStr(rodSummaryClean)}"`;
    const psnHidden = `OR(${S1}!K${psnSrpChartRow.row}="",${S1}!K${psnSrpChartRow.row}<=0)`;

    const rodL1 = 'Sucker Rod String (API 11B)';
    liveCallouts.push({
      elementTag: 'Sucker Rod String',
      anchorX: 0,
      anchorYFormula: rodMidF,
      anchorYVal: rodMidV,
      line1Cached: rodL1,
      line2Formula: liveRodFormula,
      line2Cached: rodSummaryClean,
      textFormula: `"${escExcelStr(rodL1)}"&CHAR(10)&${liveRodFormula}`,
      textCached: `${rodL1}\n${rodSummaryClean}`,
      colorHex: '5B21B6',
      hiddenFormula: psnHidden,
    });

    const srpL1 = 'SRP Insert Pump';
    const srpL2F = `"Seated @ ${escExcelStr(psnItemTag)} ("&TEXT(${S1}!L${psnSrpChartRow.row},"#,##0")&"' MD)"`;
    const srpL2C = `Seated @ ${psnItemTag} (${Math.round(psnSrp.targetPsn.topDepthFt).toLocaleString()}' MD)`;
    liveCallouts.push({
      elementTag: 'SRP Insert Pump',
      anchorX: 3.6,
      anchorYFormula: `(${pTopF}+${pBotF})/2`,
      anchorYVal: (pTopV + pBotV) / 2,
      line1Cached: srpL1,
      line2Formula: srpL2F,
      line2Cached: srpL2C,
      textFormula: `"${srpL1}"&CHAR(10)&${srpL2F}`,
      textCached: `${srpL1}\n${srpL2C}`,
      colorHex: '7C3AED',
      hiddenFormula: psnHidden,
    });
  }

  // 5. Live EOT (Hidden completely when well has no tubing/downhole components beyond RKB datum!)
  if (hasDownholeString && model.eotFt > 0) {
    const eotL1F = `"EOT @ "&${cleanNumF(`${S1}!L${map.eotRow}`)}&"' MD"`;
    const eotL1C = `EOT @ ${model.eotFt.toLocaleString(undefined, { maximumFractionDigits: 2 })}' MD`;
    liveCallouts.push({
      elementTag: 'End of Tubing (EOT)',
      anchorX: 7.5,
      anchorYFormula: eotVisFormula,
      anchorYVal: eotVisVal,
      line1Formula: eotL1F,
      line1Cached: eotL1C,
      line2Cached: '',
      textFormula: eotL1F,
      textCached: eotL1C,
      colorHex: '1D4ED8',
    });
  }

  // 6. Live Perforations — contiguous zone grouping with clean sequential A/B/C/D/E IDs
  excelLeftPerfGroups.zoneGroups.forEach((zg) => {
    const sorted = [...zg.items].sort((a, b) => a.fromFt - b.fromFt);
    const primary = sorted[0];
    const pal = getPerfStatusPalette(primary.status);
    const midDepth = sorted.reduce((s, p) => s + (p.fromFt + p.toFt) / 2, 0) / sorted.length;
    const pfHw = getEnclosingCasingHw(midDepth);

    if (sorted.length === 1) {
      const pfHidden = `OR(${S1}!I${primary.row}="",${S1}!J${primary.row}<=0)`;
      const midF = `IF(${pfHidden},0,(${S1}!I${primary.row}+${S1}!J${primary.row})/2)`;
      const statusSuffix = pal.isIsolated ? '' : ` (${pal.badgeText})`;
      const l1F = `"Zone ${escExcelStr(zg.code)}: "&${S1}!H${primary.row}`;
      const l1C = `Zone ${zg.code}: ${primary.zone}`;
      const l2F = `TEXT(${S1}!I${primary.row},"#,##0")&"'-"&TEXT(${S1}!J${primary.row},"#,##0")&"' · "&TEXT(${S1}!K${primary.row},"#,##0")&"'${escExcelStr(statusSuffix)}"`;
      const l2C = `${primary.fromFt.toLocaleString()}'-${primary.toFt.toLocaleString()}' · ${primary.intervalFt}'${statusSuffix}`;
      liveCallouts.push({
        elementTag: `Zone ${zg.code} Perf`,
        anchorX: Math.min(42.5, pfHw + 7),
        anchorYFormula: midF,
        anchorYVal: (primary.fromFt + primary.toFt) / 2,
        line1Formula: l1F,
        line1Cached: l1C,
        line2Formula: l2F,
        line2Cached: l2C,
        textFormula: `${l1F}&CHAR(10)&${l2F}`,
        textCached: `${l1C}\n${l2C}`,
        colorHex: pal.primaryHex,
        hiddenFormula: pfHidden,
      });
      return;
    }

    const allSameStatus = sorted.every((p) => p.status === primary.status);
    const zoneName = (primary.zone || zg.code).trim();
    const intervalTokens = sorted.map((p) => {
      const stTag = allSameStatus ? '' : ` [${getPerfStatusPalette(p.status).badgeText}]`;
      return `${p.fromFt.toLocaleString()}'-${p.toFt.toLocaleString()}'${stTag}`;
    });
    const subLines: string[] = [];
    for (let i = 0; i < intervalTokens.length; i += 2) {
      subLines.push(intervalTokens.slice(i, i + 2).join(', '));
    }
    const headerTitle =
      allSameStatus && !pal.isIsolated ? `${zoneName} (${pal.badgeText})` : zoneName;
    const subCached = subLines.join('\n');
    const cachedText = `${headerTitle}\n${subCached}`;

    const allHiddenExpr = `AND(${sorted
      .map((p) => `OR(${S1}!I${p.row}="",${S1}!J${p.row}<=0)`)
      .join(',')})`;
    const liveMidExpr = `IF(${allHiddenExpr},0,(${sorted
      .map((p) => `(${S1}!I${p.row}+${S1}!J${p.row})/2`)
      .join('+')})/${sorted.length})`;
    const liveHeaderExpr =
      allSameStatus && !pal.isIsolated
        ? `${S1}!H${primary.row}&" ("&${S1}!L${primary.row}&")"`
        : `${S1}!H${primary.row}`;
    const liveTokenExprs = sorted.map((p) => {
      const base = `TEXT(${S1}!I${p.row},"#,##0")&"'-"&TEXT(${S1}!J${p.row},"#,##0")&"'"`;
      return allSameStatus ? base : `${base}&" ["&${S1}!L${p.row}&"]"`;
    });
    const liveLineExprs: string[] = [];
    for (let i = 0; i < liveTokenExprs.length; i += 2) {
      const pairExpr =
        i + 1 < liveTokenExprs.length
          ? `${liveTokenExprs[i]}&", "&${liveTokenExprs[i + 1]}`
          : liveTokenExprs[i];
      liveLineExprs.push(pairExpr);
    }
    const liveSubFormula = liveLineExprs.join('&CHAR(10)&');
    const liveGroupFormula = `${liveHeaderExpr}&CHAR(10)&${liveSubFormula}`;

    liveCallouts.push({
      elementTag: `${zoneName.slice(0, 14)} Perfs`,
      anchorX: Math.min(42.5, pfHw + 7),
      anchorYFormula: liveMidExpr,
      anchorYVal: midDepth,
      line1Formula: liveHeaderExpr,
      line1Cached: headerTitle,
      line2Formula: liveSubFormula,
      line2Cached: subCached,
      textFormula: liveGroupFormula,
      textCached: cachedText,
      colorHex: pal.primaryHex,
      hiddenFormula: allHiddenExpr,
    });
  });

  // 7. Live Barriers / PBTD (2-line, depth-aware anchor synced to visual plug center, auto-hidden if cleared/zeroed!)
  map.barrierRows.forEach((br) => {
    const topF = `${S1}!I${br.row}`;
    const brHidden = `OR(${topF}="",${topF}<=0)`;
    const brHw = getEnclosingCasingHw(br.topDepthFt);
    const visAnchor = barrierVisAnchorByRow.get(br.row);
    const anchorExpr = visAnchor ? visAnchor.expr : topF;
    const anchorVal = visAnchor ? visAnchor.val : br.topDepthFt;
    const l1F = `${S1}!H${br.row}`;
    const l2F = `"@ "&TEXT(${S1}!I${br.row},"#,##0")&"' MD"`;
    const l2C = `@ ${br.topDepthFt.toLocaleString()}' MD`;
    liveCallouts.push({
      elementTag: br.label.slice(0, 18),
      anchorX: brHw,
      anchorYFormula: `IF(${brHidden},0,${anchorExpr})`,
      anchorYVal: anchorVal,
      line1Formula: l1F,
      line1Cached: br.label,
      line2Formula: l2F,
      line2Cached: l2C,
      textFormula: `${l1F}&CHAR(10)&${l2F}`,
      textCached: `${br.label}\n${l2C}`,
      colorHex: br.colorHex || '475569',
      hiddenFormula: brHidden,
    });
  });

  // 8. Live TD (2-line)
  const tdL1F = `"TD @ "&TEXT(${SD}!B3,"#,##0")&"' MD"`;
  const tdL1C = `TD @ ${Math.round(Math.max(model.header.tdMdFt, trajectory.tdMdFt)).toLocaleString()}' MD`;
  const tdL2F = `TEXT(${SD}!B7,"#,##0")&"' TVD"`;
  const tdL2C = `${Math.round(Math.max(model.header.tdTvdFt, trajectory.tdTvdFt)).toLocaleString()}' TVD`;
  liveCallouts.push({
    elementTag: 'Total Depth (TD)',
    anchorX: ohHw + 4,
    anchorYFormula: 'B2',
    anchorYVal: maxDepthVal,
    line1Formula: tdL1F,
    line1Cached: tdL1C,
    line2Formula: tdL2F,
    line2Cached: tdL2C,
    textFormula: `${tdL1F}&CHAR(10)&${tdL2F}`,
    textCached: `${tdL1C}\n${tdL2C}`,
    colorHex: '0F172A',
  });

  // Compute cached 2-line anti-collision solver in TypeScript (1:1 match to Excel formulas!)
  const coCount = liveCallouts.length;
  const coStartR = 10;
  const coEndR = coStartR + coCount - 1;
  // Tight, crisp 2-line callout spacing (~5.6% of depth) matching the Program Sketch cadence
  const gapFrac = Math.min(0.056, Number((0.94 / Math.max(1, coCount)).toFixed(4)));
  const minGapVal = maxDepthVal * gapFrac;

  const rawVals = liveCallouts.map((co, i) => co.anchorYVal + i * 0.001);
  const sortedVals = [...rawVals].sort((a, b) => a - b);
  const rankVals = rawVals.map((v) => sortedVals.indexOf(v) + 1);

  const forwardY: number[] = [];
  for (let i = 0; i < coCount; i++) {
    forwardY.push(
      i === 0
        ? Math.max(0, sortedVals[0])
        : Math.max(sortedVals[i], forwardY[i - 1] + minGapVal)
    );
  }
  const reverseY: number[] = new Array(coCount).fill(0);
  for (let i = coCount - 1; i >= 0; i--) {
    reverseY[i] =
      i === coCount - 1
        ? Math.min(forwardY[i], yMax - niceStep * 0.25)
        : Math.min(forwardY[i], reverseY[i + 1] - minGapVal);
  }
  const finalLabelYs = rankVals.map((rk) => reverseY[rk - 1]);

  // Write LIVE anti-collision solver table into SketchData Columns I..N
  wsData.getCell(9, 9).value = 'RawY';
  wsData.getCell(9, 10).value = 'Rank';
  wsData.getCell(9, 11).value = 'SortedY';
  wsData.getCell(9, 12).value = 'PushDownY';
  wsData.getCell(9, 13).value = 'ClampedY';
  wsData.getCell(9, 14).value = 'FinalLabelY';

  const maxClampExpr = String(Math.round(yMax - niceStep * 0.25));
  for (let i = 0; i < coCount; i++) {
    const r = coStartR + i;
    const co = liveCallouts[i];
    wsData.getCell(r, 9).value = {
      formula: `(${co.anchorYFormula})+${(i * 0.001).toFixed(3)}`,
      result: rawVals[i],
    };
    wsData.getCell(r, 10).value = {
      formula: `RANK(I${r},$I$${coStartR}:$I$${coEndR},1)`,
      result: rankVals[i],
    };
    wsData.getCell(r, 11).value = {
      formula: `SMALL($I$${coStartR}:$I$${coEndR},${i + 1})`,
      result: sortedVals[i],
    };
    wsData.getCell(r, 12).value = {
      formula:
        i === 0
          ? `MAX(0,K${r})`
          : `MAX(K${r},L${r - 1}+$B$2*${gapFrac})`,
      result: forwardY[i],
    };
    wsData.getCell(r, 13).value = {
      formula:
        i === coCount - 1
          ? `MIN(L${r},${maxClampExpr})`
          : `MIN(L${r},M${r + 1}-$B$2*${gapFrac})`,
      result: reverseY[i],
    };
    wsData.getCell(r, 14).value = {
      formula: `INDEX($M$${coStartR}:$M$${coEndR},J${r})`,
      result: finalLabelYs[i],
    };
  }

  // Push crisp 4-point CAD elbow leaders + micro anchor dots + executive 2-tier mouse-editable rich-text labels!
  liveCallouts.forEach((co, idx) => {
    const r = coStartR + idx;
    const finalY = finalLabelYs[idx];
    const startYExpr = co.hiddenFormula ? `IF(${co.hiddenFormula},NA(),I${r})` : `I${r}`;
    const endYExpr = co.hiddenFormula ? `IF(${co.hiddenFormula},NA(),N${r})` : `N${r}`;
    const safeAnchorX = Math.min(42.5, co.anchorX);
    pushSeries(
      [
        { x: safeAnchorX, y: { formula: startYExpr, result: rawVals[idx] } },
        { x: 44, y: { formula: startYExpr, result: rawVals[idx] } },
        { x: 52, y: { formula: endYExpr, result: finalY } },
        { x: 58, y: { formula: endYExpr, result: finalY } },
      ],
      {
        nameCached: `Leader ${idx}`,
        lineColorHex: co.colorHex,
        lineWidthPt: 0.75,
      }
    );
    // Crisp CAD micro anchor dot right on the tool/pipe/casing edge (OOXML ST_MarkerSize requires integer >= 2)
    pushSeries(
      [{ x: safeAnchorX, y: { formula: startYExpr, result: rawVals[idx] } }],
      {
        nameCached: `Dot ${idx}`,
        noLine: true,
        markerSymbol: 'circle',
        markerSize: 3,
        markerColorHex: co.colorHex,
        markerNoBorder: true,
      }
    );
    pushSeries(
      [{ x: 59, y: { formula: endYExpr, result: finalY } }],
      {
        nameCached: co.textCached,
        noLine: true,
        markerSymbol: 'none',
        showSerNameLabel: true,
        editableRichLabel: true,
        labelColorHex: co.colorHex,
        labelSizePt: 8.2,
        subLabelColorHex: '475569',
        subLabelSizePt: 7.1,
        labelPos: 'r',
        labelTransparentBg: true,
      }
    );
  });

  // Build Chart 1 XML (Hybrid Live Wellbore Sketch with Calibrated Canvas Background + Round 1,000' Ticks!)
  const xAxId1 = 100101;
  const yAxId1 = 100102;
  const plotAreaSpPr = hasBg
    ? `<c:spPr><a:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></a:blipFill><a:ln><a:noFill/></a:ln></c:spPr>`
    : `<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>`;

  const verticalChartXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<c:date1904 val="0"/><c:lang val="en-US"/><c:roundedCorners val="0"/>` +
    `<c:chart>` +
    `<c:autoTitleDeleted val="1"/>` +
    `<c:plotArea>` +
    `<c:layout><c:manualLayout><c:layoutTarget val="inner"/><c:xMode val="edge"/><c:yMode val="edge"/><c:x val="0.175"/><c:y val="0.015"/><c:w val="0.805"/><c:h val="0.965"/></c:manualLayout></c:layout>` +
    `<c:scatterChart>` +
    `<c:scatterStyle val="lineMarker"/>` +
    `<c:varyColors val="0"/>` +
    series.map((s, i) => buildScatterSeriesXml(s, i)).join('') +
    `<c:axId val="${xAxId1}"/><c:axId val="${yAxId1}"/>` +
    `</c:scatterChart>` +
    `<c:valAx>` +
    `<c:axId val="${xAxId1}"/>` +
    `<c:scaling><c:orientation val="minMax"/><c:max val="${CHART_X_MAX}"/><c:min val="${CHART_X_MIN}"/></c:scaling>` +
    `<c:delete val="1"/>` +
    `<c:axPos val="b"/>` +
    `<c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="none"/>` +
    `<c:crossAx val="${yAxId1}"/><c:crosses val="autoZero"/><c:crossBetween val="midCat"/>` +
    `</c:valAx>` +
    `<c:valAx>` +
    `<c:axId val="${yAxId1}"/>` +
    `<c:scaling><c:orientation val="maxMin"/><c:max val="${yMax}"/><c:min val="${yMin}"/></c:scaling>` +
    `<c:delete val="0"/>` +
    `<c:axPos val="l"/>` +
    `<c:numFmt formatCode="#,##0&quot;'&quot;;&quot;&quot;;0&quot;'&quot;" sourceLinked="0"/>` +
    `<c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>` +
    `<c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="94A3B8"/></a:solidFill></a:ln></c:spPr>` +
    `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="750" b="1"><a:solidFill><a:srgbClr val="334155"/></a:solidFill><a:latin typeface="Consolas"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>` +
    `<c:crossAx val="${xAxId1}"/><c:crosses val="min"/><c:crossBetween val="midCat"/>` +
    `<c:majorUnit val="${niceStep}"/>` +
    `</c:valAx>` +
    plotAreaSpPr +
    `</c:plotArea>` +
    `<c:plotVisOnly val="0"/>` +
    `<c:dispBlanksAs val="gap"/>` +
    `</c:chart>` +
    `<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="6350"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln></c:spPr>` +
    `</c:chartSpace>`;

  // =========================================================================
  // DEVIATED TRAJECTORY HELPER COLUMNS ON 'SketchData' (Cols E..H, Rows 2..N+1)
  // =========================================================================
  wsData.getCell('E1').value = 'Dev_VS';
  wsData.getCell('F1').value = 'Dev_TVD';
  wsData.getCell('G1').value = 'Dev_East';
  wsData.getCell('H1').value = 'Dev_North';

  const totalDevSlots = map.surveyFormulaEndRow - map.surveyStartRow + 1;
  const vsCache: number[] = [];
  const tvdCache: number[] = [];
  const eastCache: number[] = [];
  const northCache: number[] = [];

  for (let i = 0; i < totalDevSlots; i++) {
    const srcR = map.surveyStartRow + i;
    const dstR = 2 + i;
    const st = trajectory.stations[i];
    if (st) {
      wsData.getCell(dstR, 5).value = {
        formula: `IF(${S2}!A${srcR}="",NA(),${S2}!G${srcR})`,
        result: Number(st.vsFt.toFixed(2)),
      };
      wsData.getCell(dstR, 6).value = {
        formula: `IF(${S2}!A${srcR}="",NA(),${S2}!D${srcR})`,
        result: Number(st.tvdFt.toFixed(2)),
      };
      wsData.getCell(dstR, 7).value = {
        formula: `IF(${S2}!A${srcR}="",NA(),${S2}!F${srcR})`,
        result: Number(st.eastFt.toFixed(2)),
      };
      wsData.getCell(dstR, 8).value = {
        formula: `IF(${S2}!A${srcR}="",NA(),${S2}!E${srcR})`,
        result: Number(st.northFt.toFixed(2)),
      };
      vsCache.push(Number(st.vsFt.toFixed(2)));
      tvdCache.push(Number(st.tvdFt.toFixed(2)));
      eastCache.push(Number(st.eastFt.toFixed(2)));
      northCache.push(Number(st.northFt.toFixed(2)));
    } else {
      wsData.getCell(dstR, 5).value = {
        formula: `IF(${S2}!A${srcR}="",NA(),${S2}!G${srcR})`,
      };
      wsData.getCell(dstR, 6).value = {
        formula: `IF(${S2}!A${srcR}="",NA(),${S2}!D${srcR})`,
      };
      wsData.getCell(dstR, 7).value = {
        formula: `IF(${S2}!A${srcR}="",NA(),${S2}!F${srcR})`,
      };
      wsData.getCell(dstR, 8).value = {
        formula: `IF(${S2}!A${srcR}="",NA(),${S2}!E${srcR})`,
      };
    }
  }
  const devDataEndRow = 1 + totalDevSlots;

  // Chart 2: Live Vertical Section Profile (VS vs TVD inverted)
  const vsSeriesXml = buildScatterSeriesXml(
    {
      nameCached: `Well ${model.header.well} Trajectory`,
      xFormula: `${SD}!$E$2:$E$${devDataEndRow}`,
      yFormula: `${SD}!$F$2:$F$${devDataEndRow}`,
      xCache: vsCache,
      yCache: tvdCache,
      lineColorHex: '1D4ED8',
      lineWidthPt: 2.75,
      markerSymbol: 'circle',
      markerSize: 4,
      markerColorHex: '1D4ED8',
    },
    0
  );

  const deviatedVsChartXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<c:date1904 val="0"/><c:lang val="en-US"/><c:roundedCorners val="0"/>` +
    `<c:chart>` +
    `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr algn="l"><a:defRPr sz="1100" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:r><a:rPr lang="en-US" sz="1100" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill><a:latin typeface="Calibri"/></a:rPr><a:t>VERTICAL SECTION PROFILE (TVD vs VS — LIVE FROM DEVIATION SURVEY)</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>` +
    `<c:autoTitleDeleted val="0"/>` +
    `<c:plotArea>` +
    `<c:layout/>` +
    `<c:scatterChart>` +
    `<c:scatterStyle val="lineMarker"/>` +
    `<c:varyColors val="0"/>` +
    vsSeriesXml +
    `<c:axId val="200101"/><c:axId val="200102"/>` +
    `</c:scatterChart>` +
    `<c:valAx>` +
    `<c:axId val="200101"/>` +
    `<c:scaling><c:orientation val="minMax"/></c:scaling>` +
    `<c:delete val="0"/>` +
    `<c:axPos val="b"/>` +
    `<c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>` +
    `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="900" b="1"><a:solidFill><a:srgbClr val="334155"/></a:solidFill><a:latin typeface="Calibri"/></a:rPr><a:t>Vertical Section (ft)</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>` +
    `<c:numFmt formatCode="#,##0&quot;'&quot;" sourceLinked="0"/>` +
    `<c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="high"/>` +
    `<c:crossAx val="200102"/><c:crosses val="max"/><c:crossBetween val="midCat"/>` +
    `</c:valAx>` +
    `<c:valAx>` +
    `<c:axId val="200102"/>` +
    `<c:scaling><c:orientation val="maxMin"/><c:min val="0"/></c:scaling>` +
    `<c:delete val="0"/>` +
    `<c:axPos val="l"/>` +
    `<c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>` +
    `<c:title><c:tx><c:rich><a:bodyPr rot="-5400000"/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="900" b="1"><a:solidFill><a:srgbClr val="334155"/></a:solidFill><a:latin typeface="Calibri"/></a:rPr><a:t>True Vertical Depth — TVD (ft)</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>` +
    `<c:numFmt formatCode="#,##0&quot;'&quot;" sourceLinked="0"/>` +
    `<c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>` +
    `<c:crossAx val="200101"/><c:crosses val="autoZero"/><c:crossBetween val="midCat"/>` +
    `</c:valAx>` +
    `<c:spPr><a:solidFill><a:srgbClr val="FAFCFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="94A3B8"/></a:solidFill></a:ln></c:spPr>` +
    `</c:plotArea>` +
    `<c:plotVisOnly val="0"/>` +
    `<c:dispBlanksAs val="gap"/>` +
    `</c:chart>` +
    `<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln></c:spPr>` +
    `</c:chartSpace>`;

  // Chart 3: Live Horizontal Plan View (East vs North)
  const planSeriesXml = buildScatterSeriesXml(
    {
      nameCached: 'Horizontal Plan Path',
      xFormula: `${SD}!$G$2:$G$${devDataEndRow}`,
      yFormula: `${SD}!$H$2:$H$${devDataEndRow}`,
      xCache: eastCache,
      yCache: northCache,
      lineColorHex: '0F766E',
      lineWidthPt: 2.5,
      markerSymbol: 'circle',
      markerSize: 4,
      markerColorHex: '0F766E',
    },
    0
  );

  const deviatedPlanChartXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<c:date1904 val="0"/><c:lang val="en-US"/><c:roundedCorners val="0"/>` +
    `<c:chart>` +
    `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr algn="l"><a:defRPr sz="1050" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:r><a:rPr lang="en-US" sz="1050" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill><a:latin typeface="Calibri"/></a:rPr><a:t>HORIZONTAL PLAN VIEW (E/W vs N/S)</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>` +
    `<c:autoTitleDeleted val="0"/>` +
    `<c:plotArea>` +
    `<c:layout/>` +
    `<c:scatterChart>` +
    `<c:scatterStyle val="lineMarker"/>` +
    `<c:varyColors val="0"/>` +
    planSeriesXml +
    `<c:axId val="300101"/><c:axId val="300102"/>` +
    `</c:scatterChart>` +
    `<c:valAx>` +
    `<c:axId val="300101"/>` +
    `<c:scaling><c:orientation val="minMax"/></c:scaling>` +
    `<c:delete val="0"/>` +
    `<c:axPos val="b"/>` +
    `<c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>` +
    `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="850" b="1"><a:solidFill><a:srgbClr val="334155"/></a:solidFill><a:latin typeface="Calibri"/></a:rPr><a:t>East (+E / -W, ft)</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>` +
    `<c:numFmt formatCode="#,##0&quot;'&quot;" sourceLinked="0"/>` +
    `<c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/>` +
    `<c:crossAx val="300102"/><c:crosses val="autoZero"/><c:crossBetween val="midCat"/>` +
    `</c:valAx>` +
    `<c:valAx>` +
    `<c:axId val="300102"/>` +
    `<c:scaling><c:orientation val="minMax"/></c:scaling>` +
    `<c:delete val="0"/>` +
    `<c:axPos val="l"/>` +
    `<c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>` +
    `<c:title><c:tx><c:rich><a:bodyPr rot="-5400000"/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="850" b="1"><a:solidFill><a:srgbClr val="334155"/></a:solidFill><a:latin typeface="Calibri"/></a:rPr><a:t>North (+N / -S, ft)</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>` +
    `<c:numFmt formatCode="#,##0&quot;'&quot;" sourceLinked="0"/>` +
    `<c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/>` +
    `<c:crossAx val="300101"/><c:crosses val="autoZero"/><c:crossBetween val="midCat"/>` +
    `</c:valAx>` +
    `<c:spPr><a:solidFill><a:srgbClr val="FAFCFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="94A3B8"/></a:solidFill></a:ln></c:spPr>` +
    `</c:plotArea>` +
    `<c:plotVisOnly val="0"/>` +
    `<c:dispBlanksAs val="gap"/>` +
    `</c:chart>` +
    `<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln></c:spPr>` +
    `</c:chartSpace>`;

  return {
    verticalChartXml,
    deviatedVsChartXml,
    deviatedPlanChartXml,
  };
}

/**
 * Generates an OOXML `<xdr:twoCellAnchor>` hosting a `<xdr:graphicFrame>` for a live Excel Chart.
 */
export function buildChartAnchorXml(opts: {
  rId: string;
  frameId: number;
  name: string;
  fromCol: number;
  fromRow: number;
  toCol: number;
  toRow: number;
}): string {
  return (
    `<xdr:twoCellAnchor>` +
    `<xdr:from><xdr:col>${opts.fromCol}</xdr:col><xdr:colOff>19050</xdr:colOff><xdr:row>${opts.fromRow}</xdr:row><xdr:rowOff>19050</xdr:rowOff></xdr:from>` +
    `<xdr:to><xdr:col>${opts.toCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${opts.toRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>` +
    `<xdr:graphicFrame macro="">` +
    `<xdr:nvGraphicFramePr>` +
    `<xdr:cNvPr id="${opts.frameId}" name="${escXml(opts.name)}"/>` +
    `<xdr:cNvGraphicFramePr/>` +
    `</xdr:nvGraphicFramePr>` +
    `<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>` +
    `<a:graphic>` +
    `<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">` +
    `<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="${opts.rId}"/>` +
    `</a:graphicData>` +
    `</a:graphic>` +
    `</xdr:graphicFrame>` +
    `<xdr:clientData/>` +
    `</xdr:twoCellAnchor>`
  );
}

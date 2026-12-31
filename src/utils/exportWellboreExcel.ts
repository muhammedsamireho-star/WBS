import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import {
  ComputedCompletionModel,
  buildPerfDisplayGroups,
  getPerfStatusPalette,
  inferStandardRodLengthFt,
  isItemOnSidetrack,
  isRodCountablePumpRow,
} from '../types/completionState';
import {
  resolvePackerOperationalInfo,
  resolveToolDriftIdIn,
} from '../data/oilfieldCatalog';
import {
  ComputedTrajectory,
  computeMinimumCurvatureTrajectory,
} from './directionalSurvey';
import { ClassicFormulaCallout } from './excelWellboreClassic';
import {
  Sheet1TableRowMap,
  buildChartAnchorXml,
  buildLiveExcelChartsAndDataSheet,
} from './excelLiveChartBuilder';
import { renderWellboreChartBgPng } from './wellboreChartBgCanvas';
import { getCasingRunInfo } from './wellboreGeometry';
import { computeWellboreVolumes } from './wellboreVolumeEngine';

const FALLBACK_SPACER_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const THIN_BORDER_COLOR = { argb: 'FFCBD5E1' };
const DARK_BORDER_COLOR = { argb: 'FF0F172A' };
const SHEET1_NAME = 'Proposed Wellbore Sketch';

const thinBorder: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: THIN_BORDER_COLOR },
  left: { style: 'thin', color: THIN_BORDER_COLOR },
  bottom: { style: 'thin', color: THIN_BORDER_COLOR },
  right: { style: 'thin', color: THIN_BORDER_COLOR },
};

const mediumBottomBorder: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: DARK_BORDER_COLOR },
  left: { style: 'thin', color: THIN_BORDER_COLOR },
  bottom: { style: 'medium', color: DARK_BORDER_COLOR },
  right: { style: 'thin', color: THIN_BORDER_COLOR },
};

function escExcelFormulaStr(s: string): string {
  return s.replace(/"/g, '""');
}

function sanitizeHex6(hex?: string | null, fallback = '1E293B'): string {
  const cleaned = String(hex ?? '')
    .trim()
    .replace(/^#/, '')
    .toUpperCase();
  return /^[0-9A-F]{6}$/.test(cleaned) ? cleaned : fallback;
}

export interface ExcelExactSketchPng {
  bytes: Uint8Array;
  width: number;
  height: number;
}

export interface ExcelExportSketchOptions {
  /** Exact high-DPI PNG captured from the app's vertical wellbore SVG panel */
  exactVerticalSketchPng?: ExcelExactSketchPng | null;
  /** Exact high-DPI PNG captured from the app's deviated wellbore SVG */
  exactDeviatedSketchPng?: ExcelExactSketchPng | null;
}

function uint8ToBase64Png(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:image/png;base64,${btoa(binary)}`;
}

async function resolveWorksheetDrawingPaths(
  zip: JSZip,
  sheetIndex1Based: number
): Promise<{ drawingPath: string; relsPath: string } | null> {
  if (sheetIndex1Based < 1) return null;
  const sheetRelsFile = zip.file(`xl/worksheets/_rels/sheet${sheetIndex1Based}.xml.rels`);
  if (!sheetRelsFile) return null;
  const xml = await sheetRelsFile.async('string');
  const match = xml.match(/Target="\.\.\/drawings\/(drawing\d+\.xml)"/);
  if (!match) return null;
  const fileName = match[1];
  return {
    drawingPath: `xl/drawings/${fileName}`,
    relsPath: `xl/drawings/_rels/${fileName}.rels`,
  };
}

export async function buildWellboreWorkbookBuffer(
  model: ComputedCompletionModel,
  logoDataUrl: string | null,
  providedTrajectory?: ComputedTrajectory,
  sketchOptions?: ExcelExportSketchOptions
): Promise<ArrayBuffer> {
  const trajectory =
    providedTrajectory ??
    computeMinimumCurvatureTrajectory(
      model.survey,
      model.vsAzimuthMode,
      model.vsAzimuthDeg,
      model.header.tdMdFt
    );

  const ExcelModule =
    (ExcelJS as unknown as { default?: typeof ExcelJS }).default ?? ExcelJS;
  const workbook = new ExcelModule.Workbook();
  workbook.creator = `${model.header.company} — Petroleum Engineering`;
  workbook.created = new Date();
  workbook.modified = new Date();
  workbook.calcProperties.fullCalcOnLoad = true;

  // ============================================================================
  // SHEET 1: PROPOSED WELLBORE SKETCH (Classic Editable Schematic + Live Links)
  // ============================================================================
  const ws = workbook.addWorksheet(SHEET1_NAME, {
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      horizontalCentered: true,
      verticalCentered: true,
      margins: {
        left: 0.15,
        right: 0.15,
        top: 0.15,
        bottom: 0.15,
        header: 0.05,
        footer: 0.05,
      },
    },
  });

  const colAWidth = 18.0;
  const colBWidth = 20.0;
  ws.columns = [
    { key: 'a', width: colAWidth },
    { key: 'b', width: colBWidth },
    { key: 'c', width: 30.0 },
    { key: 'd', width: 44.0 },
    { key: 'e', width: 2.5 },
    { key: 'f', width: 12.5 },
    { key: 'g', width: 12.5 },
    { key: 'h', width: 46.0 },
    { key: 'i', width: 14.5 },
    { key: 'j', width: 15.0 },
    { key: 'k', width: 16.5 },
    { key: 'l', width: 18.5 },
    { key: 'm', width: 2.0, hidden: true },
    { key: 'n', width: 2.0, hidden: true },
    { key: 'o', width: 2.0, hidden: true },
  ];

  // --- CORPORATE HEADER BANNER (Rows 1–5 — 1:1 Match to Web App Sketch Header!) ---
  ws.getRow(1).height = 6.0; // Solid dark-green top corporate accent bar
  ws.getRow(2).height = 32;  // Title row ("PROPOSED WELLBORE SKETCH")
  ws.getRow(3).height = 17;  // Uppercase metadata labels (FIELD | WELL | RIG | DATE)
  ws.getRow(4).height = 24;  // Bold metadata values (Alamein | AL-54 | NDC-8 | Dec 26)
  ws.getRow(5).height = 24;  // Coordinates & Max Inc strip (LAT | LONG | MAX INC)
  ws.getRow(6).height = 8;   // Clean gutter below header

  // Row 1: Solid dark-green accent bar across A1:L1
  for (let c = 1; c <= 12; c++) {
    const topBarCell = ws.getCell(1, c);
    topBarCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF14532D' },
    };
    topBarCell.border = {
      top: { style: 'thin', color: DARK_BORDER_COLOR },
      left: c === 1 ? { style: 'medium', color: DARK_BORDER_COLOR } : undefined,
      right: c === 12 ? { style: 'medium', color: DARK_BORDER_COLOR } : undefined,
    };
  }

  // Rows 2–5: Crisp light-slate corporate header frame with 3-zone vertical dividers (A:C | D:J | K:L)
  for (let r = 2; r <= 5; r++) {
    for (let c = 1; c <= 12; c++) {
      const cell = ws.getCell(r, c);
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF8FAFC' },
      };
      cell.border = {
        bottom:
          r === 5
            ? { style: 'medium', color: DARK_BORDER_COLOR }
            : r === 2 && c >= 4 && c <= 10
            ? { style: 'thin', color: THIN_BORDER_COLOR }
            : r === 4 && c >= 4 && c <= 10
            ? { style: 'thin', color: { argb: 'FFE2E8F0' } }
            : undefined,
        left: c === 1 ? { style: 'medium', color: DARK_BORDER_COLOR } : undefined,
        right:
          c === 12
            ? { style: 'medium', color: DARK_BORDER_COLOR }
            : c === 3 || c === 10
            ? { style: 'thin', color: THIN_BORDER_COLOR }
            : undefined,
      };
    }
  }

  const devFormulaEndRow = Math.max(254, 4 + trajectory.stations.length + 100);
  const devEndRow = devFormulaEndRow;

  // LEFT ZONE (A2:C5): Brand, Department Subtitle, Field & Region Subtitle
  ws.mergeCells('A2:C3');
  const brandCell = ws.getCell('A2');
  brandCell.value = (model.header.company?.trim() || 'El Hamra Oil Company').toUpperCase().replace(' COMPANY', '');
  brandCell.font = { name: 'Calibri', size: 22, bold: true, color: { argb: 'FF14532D' } };
  brandCell.alignment = { vertical: 'bottom', horizontal: 'left', indent: 1 };

  ws.mergeCells('A4:C4');
  ws.getCell('A4').value = model.labels.departmentSubtitle;
  ws.getCell('A4').font = { name: 'Calibri', size: 11.5, bold: true, color: { argb: 'FF1E293B' } };
  ws.getCell('A4').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  ws.mergeCells('A5:C5');
  const regionSub = escExcelFormulaStr(model.labels.regionSubtitle);
  ws.getCell('A5').value = {
    formula: `UPPER(D4)&" FIELD · ${regionSub}"`,
    result: `${model.header.field.toUpperCase()} FIELD · ${model.labels.regionSubtitle}`,
  };
  ws.getCell('A5').font = { name: 'Consolas', size: 10, bold: true, color: { argb: 'FF334155' } };
  ws.getCell('A5').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  // CENTER ZONE (D2:J5): Title + 4 Stacked Columns (FIELD | WELL | RIG | DATE) + LAT/LONG/MAX INC Strip
  ws.mergeCells('D2:J2');
  const titleCell = ws.getCell('D2');
  titleCell.value = model.header.title.toUpperCase();
  titleCell.font = { name: 'Calibri', size: 19, bold: true, color: { argb: 'FF0F172A' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };

  ws.mergeCells('D3:E3');
  ws.mergeCells('D4:E4');
  ws.mergeCells('F3:G3');
  ws.mergeCells('F4:G4');
  ws.mergeCells('I3:J3');
  ws.mergeCells('I4:J4');

  const stackedMetaCols: {
    lblAddr: string;
    valAddr: string;
    label: string;
    value: string;
    indent: number;
  }[] = [
    { lblAddr: 'D3', valAddr: 'D4', label: 'FIELD', value: model.header.field, indent: 1 },
    { lblAddr: 'F3', valAddr: 'F4', label: 'WELL', value: model.header.well, indent: 1 },
    { lblAddr: 'H3', valAddr: 'H4', label: 'RIG', value: model.header.rig, indent: 4 },
    { lblAddr: 'I3', valAddr: 'I4', label: 'DATE', value: model.header.date, indent: 1 },
  ];

  for (const col of stackedMetaCols) {
    const lc = ws.getCell(col.lblAddr);
    lc.value = col.label;
    lc.font = { name: 'Consolas', size: 9.8, bold: true, color: { argb: 'FF334155' } };
    lc.alignment = { vertical: 'bottom', horizontal: 'left', indent: col.indent };

    const vc = ws.getCell(col.valAddr);
    vc.value = col.value;
    vc.font = { name: 'Consolas', size: 14, bold: true, color: { argb: 'FF0F172A' } };
    vc.alignment = { vertical: 'top', horizontal: 'left', indent: col.indent };
  }

  // Row 5: LAT | LONG | Live MAX INC (Matches Web App Header 1:1!)
  ws.mergeCells('D5:G5');
  const latCell = ws.getCell('D5');
  latCell.value = {
    richText: [
      { text: 'LAT: ', font: { name: 'Consolas', size: 10, bold: true, color: { argb: 'FF334155' } } },
      { text: model.header.latitude || '—', font: { name: 'Consolas', size: 11, bold: true, color: { argb: 'FF0F172A' } } },
    ],
  };
  latCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1, shrinkToFit: true };

  const longCell = ws.getCell('H5');
  longCell.value = {
    richText: [
      { text: 'LONG: ', font: { name: 'Consolas', size: 10, bold: true, color: { argb: 'FF334155' } } },
      { text: model.header.longitude || '—', font: { name: 'Consolas', size: 11, bold: true, color: { argb: 'FF0F172A' } } },
    ],
  };
  longCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 2, shrinkToFit: true };

  const maxIncKeyCell = ws.getCell('I5');
  maxIncKeyCell.value = 'MAX INC:';
  maxIncKeyCell.font = { name: 'Consolas', size: 10, bold: true, color: { argb: 'FF334155' } };
  maxIncKeyCell.alignment = { vertical: 'middle', horizontal: 'right' };

  const maxIncValCell = ws.getCell('J5');
  const maxIncCachedStr = `${trajectory.maxIncDeg.toFixed(1)}° @ ${Math.round(trajectory.maxIncMdFt).toLocaleString()}'`;
  maxIncValCell.value = {
    formula: `IFERROR(TEXT(MAX('Deviation Survey'!B5:B${devEndRow}),"0.0")&"° @ "&TEXT(INDEX('Deviation Survey'!A5:A${devEndRow},MATCH(MAX('Deviation Survey'!B5:B${devEndRow}),'Deviation Survey'!B5:B${devEndRow},0)),"#,##0")&"'","0.0° @ 0'")`,
    result: maxIncCachedStr,
  };
  maxIncValCell.font = { name: 'Consolas', size: 11.2, bold: true, color: { argb: 'FF1D4ED8' } };
  maxIncValCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  // RIGHT LOGO ZONE (K2:L5) — Seamless light-slate header background with centered Official Crest Logo
  ws.mergeCells('K2:L5');
  const logoImgId = workbook.addImage({
    base64: logoDataUrl ?? FALLBACK_SPACER_PNG,
    extension: 'png',
  });
  ws.addImage(logoImgId, {
    tl: { col: logoDataUrl ? 10.52 : 11.9, row: logoDataUrl ? 1.2 : 1.1 },
    ext: { width: logoDataUrl ? 88 : 1, height: logoDataUrl ? 94 : 1 },
  });

  const tbgStartRow = 12;
  const hasTubingRows = model.tubing.length > 0;
  const tbgEndRow = hasTubingRows ? tbgStartRow + model.tubing.length - 1 : tbgStartRow;
  const eotRow = hasTubingRows ? tbgEndRow + 1 : tbgStartRow;

  // --- DATUM BAR (Rows 7–8) ---
  ws.getRow(7).height = 19;
  ws.getRow(8).height = 27;
  ws.getRow(9).height = 10;

  ws.mergeCells('F7:G7');
  ws.mergeCells('F8:G8');
  ws.mergeCells('I7:J7');
  ws.mergeCells('I8:J8');
  ws.mergeCells('K7:L7');
  ws.mergeCells('K8:L8');

  const hasDecimalEot = !Number.isInteger(model.eotFt) || model.espLengthAutoLinked;

  const datumCards: {
    labelAddr: string;
    valAddr: string;
    label: string;
    value: ExcelJS.CellValue;
    numFmt: string;
    accent?: string;
  }[] = [
    { labelAddr: 'F7', valAddr: 'F8', label: 'KELLY BUSHING (KB)', value: model.header.kbFt, numFmt: '#,##0" ft"' },
    { labelAddr: 'H7', valAddr: 'H8', label: 'GROUND LEVEL (GL)', value: model.header.glFt, numFmt: '#,##0" ft"' },
    {
      labelAddr: 'I7',
      valAddr: 'I8',
      label: 'RKB (KB − GL)',
      value: {
        formula: 'MAX(0,F8-H8)',
        result: Number(Math.max(0, model.header.kbFt - model.header.glFt).toFixed(2)),
      },
      numFmt: 'General" ft"',
    },
    {
      labelAddr: 'K7',
      valAddr: 'K8',
      label: 'END OF STRING',
      value: { formula: `L${eotRow}`, result: model.eotFt },
      numFmt: hasDecimalEot ? '#,##0.00" ft MD"' : '#,##0" ft MD"',
      accent: 'FF1D4ED8',
    },
  ];

  for (const card of datumCards) {
    const lc = ws.getCell(card.labelAddr);
    lc.value = card.label;
    lc.font = { name: 'Calibri', size: 9.8, bold: true, color: { argb: 'FF334155' } };
    lc.alignment = { vertical: 'middle', horizontal: 'center', shrinkToFit: true };
    lc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };

    const vc = ws.getCell(card.valAddr);
    vc.value = card.value;
    vc.numFmt = card.numFmt;
    vc.font = {
      name: 'Consolas',
      size: 13.5,
      bold: true,
      color: { argb: card.accent ?? 'FF0F172A' },
    };
    vc.alignment = { vertical: 'middle', horizontal: 'center', shrinkToFit: true };
    vc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };
  }
  for (let r = 7; r <= 8; r++) {
    for (let c = 6; c <= 12; c++) ws.getCell(r, c).border = thinBorder;
  }

  // --- TRUE-SCALE WELLBORE HEADER BAR (Row 7, Cols A–D, Exact Match to Web Sketch!) ---
  const maxWellDepthFt = Math.max(
    model.header.tdMdFt,
    model.eotFt,
    model.header.pbtdFt,
    ...model.casings.map((c) => c.shoeDepthFt),
    ...model.perforations.map((p) => p.toFt),
    ...model.barriers.map((b) => b.bottomDepthFt),
    1000
  );
  ws.mergeCells('A7:D7');
  const wbBarLeft = ws.getCell('A7');
  wbBarLeft.value = model.labels.leftPanelTitle.toUpperCase();
  wbBarLeft.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
  wbBarLeft.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  for (let c = 1; c <= 4; c++) {
    ws.getCell(7, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    ws.getCell(7, c).border = thinBorder;
  }

  // --- TABLE 1: TUBING & COMPLETION STRING ---
  ws.getRow(10).height = 23;
  ws.mergeCells('F10:L10');
  const t1Title = ws.getCell('F10');
  t1Title.value = `${model.labels.tubingTableTitle} (${model.activeLiftType})`;
  t1Title.font = { name: 'Calibri', size: 12.5, bold: true, color: { argb: 'FF0F172A' } };
  t1Title.alignment = { vertical: 'middle', horizontal: 'left' };

  ws.getRow(11).height = 28;
  ['Item', 'Joints', 'Description', 'Min I.D.\n(in)', 'Max O.D.\n(in)', 'Length\n(ft)', 'Depth to Top\n(ft MD)'].forEach(
    (h, i) => {
      const cell = ws.getCell(11, 6 + i);
      cell.value = h;
      cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = thinBorder;
    }
  );

  const classicCallouts: ClassicFormulaCallout[] = [];
  let liveLabelRowCursor = 10;

  /**
   * Registers live Excel formula cells in hidden Columns N (Title) & O (Subtitle)
   * and returns the exact OOXML textlink sheet references so any change in Lengths,
   * Depths, Descriptions, Casings, Perforations, Barriers, or TD updates the sketch LIVE!
   */
  const registerLiveCalloutRefs = (opts: {
    titleFormula: string | null;
    titleCached: string;
    subFormula?: string | null;
    subCached?: string;
  }): { formulaRef: string; subFormulaRef?: string } => {
    const hr = liveLabelRowCursor++;
    return {
      formulaRef: `'${SHEET1_NAME}'!$O$${hr}`,
      subFormulaRef: opts.subCached !== undefined ? `'${SHEET1_NAME}'!$P$${hr}` : undefined,
    };
  };

  const fmtExcelNum = (cellRef: string) =>
    `IF(MOD(${cellRef},1)=0,TEXT(${cellRef},"#,##0"),TEXT(${cellRef},"#,##0.00"))`;

  let primaryToolRowNum: number | null = null;
  let upperTbgRowNum: number | null = null;
  const espRowNums: number[] = [];
  const altPumpRowNums: number[] = [];
  const chartTubingRows: Sheet1TableRowMap['tubingRows'] = [];
  const chartCasingRows: Sheet1TableRowMap['casingRows'] = [];
  const chartPerfRows: Sheet1TableRowMap['perfRows'] = [];
  const chartBarrierRows: Sheet1TableRowMap['barrierRows'] = [];

  model.tubing.forEach((item, idx) => {
    const r = tbgStartRow + idx;
    ws.getRow(r).height = model.tubing.length > 9 ? 21.5 : 24;
    const isAccentRow = item.kind !== 'datum' && item.kind !== 'hanger' && item.kind !== 'tubing';
    if (item.kind === 'esp') espRowNums.push(r);
    if (item.kind === 'srp' || item.kind === 'pcp') altPumpRowNums.push(r);
    chartTubingRows.push({
      id: item.id,
      row: r,
      kind: item.kind,
      description: item.description,
      joints: item.joints,
      lengthFt: item.lengthFt,
      topDepthFt: item.topDepthFt,
      bottomDepthFt: item.bottomDepthFt,
      colorHex: item.colorHex,
      maxOd: item.maxOd,
      seatedPsnId: item.seatedPsnId,
      srpSeatMode: item.srpSeatMode,
      packerProfile: item.packerProfile,
    });
    const rowFill =
      item.kind === 'psn' || item.kind === 'nipple'
        ? 'FFFEF9C3'
        : item.kind === 'esp' || item.kind === 'srp' || item.kind === 'pcp'
        ? 'FFDBEAFE'
        : item.kind === 'sssv'
        ? 'FFFEE2E2'
        : item.kind === 'ssd'
        ? 'FFFFEDD5'
        : idx % 2 === 0
        ? 'FFFFFFFF'
        : 'FFF8FAFC';

    if (
      primaryToolRowNum === null &&
      (item.kind === 'esp' || item.kind === 'srp' || item.kind === 'pcp' || item.kind === 'packer')
    ) {
      primaryToolRowNum = r;
    }
    if (item.kind === 'tubing' && upperTbgRowNum === null) upperTbgRowNum = r;

    const itemNoVal = item.itemNo === '—' ? '—' : Number(item.itemNo);
    const parsedJts = parseFloat(item.joints);
    const hasNumericJoints = Number.isFinite(parsedJts) && parsedJts > 0;
    const jointsVal = item.joints === '—' ? '—' : hasNumericJoints ? parsedJts : item.joints;
    const minIdVal = item.minId === '—' ? '—' : Number(item.minId);
    const maxOdVal = item.maxOd === '—' ? '—' : Number(item.maxOd);

    // Tubing rows auto-calculate Length (ft) from Joints via live Excel formula!
    let lengthVal: ExcelJS.CellValue;
    if (idx === 0 && item.kind === 'datum') {
      lengthVal = { formula: 'I8', result: item.lengthFt };
    } else if (item.kind === 'tubing' && hasNumericJoints) {
      const ratio = item.lengthFt / parsedJts;
      const avgJtLen = ratio >= 20 && ratio <= 45 ? Number(ratio.toFixed(4)) : 31;
      lengthVal = { formula: `ROUND(G${r}*${avgJtLen},2)`, result: item.lengthFt };
    } else {
      lengthVal = item.lengthFt;
    }
    const topDepthVal: ExcelJS.CellValue =
      idx === 0 ? 0 : { formula: `L${r - 1}+K${r - 1}`, result: item.topDepthFt };

    const driftStr = resolveToolDriftIdIn(item);
    let descText =
      item.kind === 'ssd'
        ? `${item.description} (${item.valveState === 'open' ? 'OPEN' : 'CLOSED'})`
        : item.description;
    // Keep [Drift ...] concise: only on PSN / Landing Nipple where drift restriction is critical
    if (
      (item.kind === 'psn' || item.kind === 'nipple') &&
      driftStr &&
      driftStr !== '—' &&
      !/\[drift/i.test(descText)
    ) {
      descText += ` [Drift ${driftStr}"]`;
    }

    const rowValues: ExcelJS.CellValue[] = [
      itemNoVal,
      jointsVal,
      descText,
      minIdVal,
      maxOdVal,
      lengthVal,
      topDepthVal,
    ];

    rowValues.forEach((val, colIdx) => {
      const cell = ws.getCell(r, 6 + colIdx);
      cell.value = val;
      if (colIdx === 0) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${sanitizeHex6(item.colorHex, '0284C7')}` } };
        cell.font = { name: 'Consolas', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
      } else {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowFill } };
        cell.font = {
          name: colIdx === 2 ? 'Calibri' : 'Consolas',
          size: 11,
          bold: true,
          color: { argb: 'FF0F172A' },
        };
      }
      cell.border = thinBorder;
      cell.alignment = {
        vertical: 'middle',
        horizontal: 'center',
        indent: 0,
        shrinkToFit: colIdx === 2,
      };
      if (colIdx === 3 && typeof val === 'number') cell.numFmt = '0.000';
      if (colIdx === 4 && typeof val === 'number') {
        cell.numFmt = Number.isInteger(Number((val * 10).toFixed(4))) ? '0.0' : '0.0#';
      }
      if (colIdx === 5) {
        cell.numFmt =
          item.kind === 'esp' || !Number.isInteger(item.lengthFt) ? '#,##0.00' : '#,##0';
      }
      if (colIdx === 6) {
        cell.numFmt = !Number.isInteger(item.topDepthFt) ? '#,##0.00' : '#,##0';
      }
    });

    // Live formula-linked 2-line executive callout (auto-updates whenever table Lengths or Words change!)
    const ov = model.calloutOverrides?.[`c-${item.id}`];
    const customTitle = ov?.title?.trim();
    const customSub = ov?.sub?.trim();

    if (item.kind === 'hanger') {
      const autoTitle = descText;
      const autoSub = `RKB ${model.header.rkbFt}' · KB ${model.header.kbFt}' / GL ${model.header.glFt}'`;
      const finalTitle = customTitle || autoTitle;
      const finalSub = customSub || autoSub;
      const refs = registerLiveCalloutRefs({
        titleFormula: customTitle ? null : `H${r}`,
        titleCached: finalTitle,
        subFormula: customSub
          ? null
          : `"RKB "&TEXT(I8,"#,##0")&"' · KB "&TEXT(F8,"#,##0")&"' / GL "&TEXT(H8,"#,##0")&"'"`,
        subCached: finalSub,
      });
      classicCallouts.push({
        id: item.id,
        name: 'Tubing Hanger',
        depthFt: item.topDepthFt,
        xAnchorType: 'hanger',
        formulaRef: refs.formulaRef,
        subFormulaRef: refs.subFormulaRef,
        cachedText: finalTitle,
        subText: finalSub,
        colorHex: item.colorHex || '334155',
      });
    } else if (r === upperTbgRowNum) {
      const autoSub = `${item.joints} jts · ${item.topDepthFt.toLocaleString()}'–${item.bottomDepthFt.toLocaleString()}' (${item.lengthFt.toLocaleString()}')`;
      const finalTitle = customTitle || descText;
      const finalSub = customSub || autoSub;
      const refs = registerLiveCalloutRefs({
        titleFormula: customTitle ? null : `H${r}`,
        titleCached: finalTitle,
        subFormula: customSub
          ? null
          : `IF(ISNUMBER(G${r}),G${r}&" jts · ","")&${fmtExcelNum(`L${r}`)}&"'–"&${fmtExcelNum(`L${r}+K${r}`)}&"' ("&${fmtExcelNum(`K${r}`)}&"')"`,
        subCached: finalSub,
      });
      classicCallouts.push({
        id: item.id,
        name: 'Upper Tubing',
        depthFt: Math.round((item.topDepthFt + item.bottomDepthFt) / 2),
        xAnchorType: 'tubing',
        formulaRef: refs.formulaRef,
        subFormulaRef: refs.subFormulaRef,
        cachedText: finalTitle,
        subText: finalSub,
        colorHex: item.colorHex || '0284C7',
      });
    } else if (isAccentRow) {
      const autoSub = `@ ${item.topDepthFt.toLocaleString(undefined, { maximumFractionDigits: 2 })}' MD · OD ${item.maxOd}" · Len ${item.lengthFt.toLocaleString(undefined, { maximumFractionDigits: 2 })}'`;
      const finalTitle = customTitle || descText;
      const finalSub = customSub || autoSub;
      const refs = registerLiveCalloutRefs({
        titleFormula: customTitle ? null : `H${r}`,
        titleCached: finalTitle,
        subFormula: customSub
          ? null
          : `"@ "&${fmtExcelNum(`L${r}`)}&"' MD · OD "&IF(ISNUMBER(J${r}),TEXT(J${r},"0.000"),J${r})&CHAR(34)&" · Len "&${fmtExcelNum(`K${r}`)}&"'"`,
        subCached: finalSub,
      });
      classicCallouts.push({
        id: item.id,
        name: descText.slice(0, 26),
        depthFt: Math.round((item.topDepthFt + item.bottomDepthFt) / 2),
        xAnchorType: item.kind === 'packer' || item.kind === 'tac' ? 'packer' : 'tool',
        formulaRef: refs.formulaRef,
        subFormulaRef: refs.subFormulaRef,
        cachedText: finalTitle,
        subText: finalSub,
        colorHex: item.colorHex,
      });
    }
  });

  // EOT Summary Row
  ws.getRow(eotRow).height = 26;
  ws.mergeCells(`F${eotRow}:J${eotRow}`);
  const eotLabel = ws.getCell(`F${eotRow}`);
  eotLabel.value = model.labels.eotFooterLabel;
  eotLabel.font = { name: 'Calibri', size: 11.5, bold: true, color: { argb: 'FF0F172A' } };
  eotLabel.alignment = { vertical: 'middle', horizontal: 'center', indent: 0 };

  const eotLen = ws.getCell(`K${eotRow}`);
  eotLen.value = hasTubingRows
    ? { formula: `SUM(K${tbgStartRow}:K${tbgEndRow})`, result: model.eotFt }
    : 0;
  eotLen.numFmt = hasDecimalEot ? '#,##0.00' : '#,##0';
  eotLen.font = { name: 'Consolas', size: 11.5, bold: true, color: { argb: 'FF1E293B' } };
  eotLen.alignment = { vertical: 'middle', horizontal: 'center', shrinkToFit: true };

  const eotDepth = ws.getCell(`L${eotRow}`);
  eotDepth.value = hasTubingRows
    ? { formula: `L${tbgEndRow}+K${tbgEndRow}`, result: model.eotFt }
    : 0;
  eotDepth.numFmt = hasDecimalEot ? '#,##0.00' : '#,##0';
  eotDepth.font = { name: 'Consolas', size: 12, bold: true, color: { argb: 'FF1D4ED8' } };
  eotDepth.alignment = { vertical: 'middle', horizontal: 'center', shrinkToFit: true };

  for (let c = 6; c <= 12; c++) {
    ws.getCell(eotRow, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    ws.getCell(eotRow, c).border = mediumBottomBorder;
  }

  const eotTxt = `EOT @ ${model.eotFt.toLocaleString(undefined, { maximumFractionDigits: 2 })}' MD`;
  const eotRefs = registerLiveCalloutRefs({
    titleFormula: `"EOT @ "&${fmtExcelNum(`L${eotRow}`)}&"' MD"`,
    titleCached: eotTxt,
  });
  classicCallouts.push({
    id: 'eot',
    name: 'EOT',
    depthFt: model.eotFt,
    xAnchorType: 'eot',
    formulaRef: eotRefs.formulaRef,
    cachedText: eotTxt,
    colorHex: '1D4ED8',
  });

  // --- TABLE 2: CASING ARCHITECTURE ---
  const csgTitleRow = eotRow + 2;
  const csgHeaderRow = csgTitleRow + 1;
  const csgStartRow = csgHeaderRow + 1;
  const csgEndRow = csgStartRow + Math.max(1, model.casings.length) - 1;

  ws.getRow(eotRow + 1).height = 10;
  ws.getRow(csgTitleRow).height = 22;
  ws.mergeCells(`F${csgTitleRow}:L${csgTitleRow}`);
  const t2Title = ws.getCell(`F${csgTitleRow}`);
  t2Title.value = model.labels.casingTableTitle;
  t2Title.font = { name: 'Calibri', size: 12.5, bold: true, color: { argb: 'FF0F172A' } };
  t2Title.alignment = { vertical: 'middle', horizontal: 'left' };

  ws.getRow(csgHeaderRow).height = 25;
  const csgHeaderLabels: [number, number, string][] = [
    [6, 6, 'Size (in)'],
    [7, 7, 'Wt (ppf)'],
    [8, 8, 'Casing Section'],
    [9, 9, 'Grade'],
    [10, 10, 'Shoe Depth (MD)'],
    [11, 11, 'Top'],
    [12, 12, 'Drift ID'],
  ];
  csgHeaderLabels.forEach(([c1, c2, label]) => {
    if (c2 > c1) ws.mergeCells(csgHeaderRow, c1, csgHeaderRow, c2);
    const cell = ws.getCell(csgHeaderRow, c1);
    cell.value = label;
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    for (let c = c1; c <= c2; c++) ws.getCell(csgHeaderRow, c).border = thinBorder;
  });

  if (model.casings.length === 0) {
    ws.getRow(csgStartRow).height = 24;
    ws.mergeCells(csgStartRow, 6, csgStartRow, 12);
    const emptyCsg = ws.getCell(csgStartRow, 6);
    emptyCsg.value = 'No casing strings added yet';
    emptyCsg.font = { name: 'Calibri', size: 10.5, italic: true, color: { argb: 'FF64748B' } };
    emptyCsg.alignment = { vertical: 'middle', horizontal: 'center' };
    for (let c = 6; c <= 12; c++) {
      ws.getCell(csgStartRow, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      ws.getCell(csgStartRow, c).border = thinBorder;
    }
  }
  model.casings.forEach((csg, idx) => {
    const r = csgStartRow + idx;
    const runInfo = getCasingRunInfo(csg);
    chartCasingRows.push({
      row: r,
      size: csg.size,
      weightPpf: csg.weightPpf,
      grade: csg.grade,
      shoeDepthFt: csg.shoeDepthFt,
      top: runInfo.displayTop,
      isLiner: runInfo.isLiner,
      topDepthFt: runInfo.topDepthFt,
      colorHex: csg.colorHex,
    });
    ws.getRow(r).height = 24;
    const fillHex = idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';

    for (let c = 6; c <= 12; c++) {
      ws.getCell(r, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillHex } };
      ws.getCell(r, c).border = thinBorder;
    }

    const sizeCell = ws.getCell(r, 6);
    sizeCell.value = csg.size;
    sizeCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${sanitizeHex6(csg.colorHex, '1E293B')}` } };
    sizeCell.font = { name: 'Consolas', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    sizeCell.alignment = { vertical: 'middle', horizontal: 'center' };

    ws.getCell(r, 7).value = csg.weightPpf;
    ws.getCell(r, 7).numFmt = Number.isInteger(csg.weightPpf) ? '#,##0' : '#,##0.#';
    ws.getCell(r, 7).font = { name: 'Consolas', size: 11, bold: true, color: { argb: 'FF0F172A' } };
    ws.getCell(r, 7).alignment = { vertical: 'middle', horizontal: 'center' };

    ws.getCell(r, 8).value = csg.sectionLabel;
    ws.getCell(r, 8).font = { name: 'Calibri', size: 10.8, bold: true, color: { argb: 'FF0F172A' } };
    ws.getCell(r, 8).alignment = { vertical: 'middle', horizontal: 'center', indent: 0 };

    ws.getCell(r, 9).value = csg.grade;
    ws.getCell(r, 9).font = { name: 'Consolas', size: 11, bold: true, color: { argb: 'FF0F172A' } };
    ws.getCell(r, 9).alignment = { vertical: 'middle', horizontal: 'center' };

    ws.getCell(r, 10).value = csg.shoeDepthFt;
    ws.getCell(r, 10).numFmt = '#,##0"\'"';
    ws.getCell(r, 10).font = { name: 'Consolas', size: 11.2, bold: true, color: { argb: 'FF0F172A' } };
    ws.getCell(r, 10).alignment = { vertical: 'middle', horizontal: 'center' };

    ws.getCell(r, 11).value = runInfo.displayTop;
    ws.getCell(r, 11).font = {
      name: 'Calibri',
      size: 11,
      bold: true,
      color: { argb: runInfo.isLiner ? 'FF1D4ED8' : 'FF1E293B' },
    };
    ws.getCell(r, 11).alignment = { vertical: 'middle', horizontal: 'center' };

    ws.getCell(r, 12).value = csg.driftIdIn && csg.driftIdIn !== '—' ? `${csg.driftIdIn}"` : '—';
    ws.getCell(r, 12).font = { name: 'Consolas', size: 11, bold: true, color: { argb: 'FF1E293B' } };
    ws.getCell(r, 12).alignment = { vertical: 'middle', horizontal: 'center' };

    const suffix = runInfo.isLiner
      ? 'Liner Shoe'
      : idx === 0
      ? 'Shoe'
      : idx === model.casings.length - 1
      ? 'Prod. Shoe'
      : 'CSG Shoe';
    const autoCsgTitle = `${csg.size} ${suffix} @ ${csg.shoeDepthFt.toLocaleString()}' MD`;
    const autoCsgSub = `${csg.weightPpf} ppf · ${csg.grade} · ${runInfo.displayTop}`;
    const csgOv = model.calloutOverrides?.[`c-${csg.id}`];
    const finalCsgTitle = csgOv?.title?.trim() || autoCsgTitle;
    const finalCsgSub = csgOv?.sub?.trim() || autoCsgSub;
    const csgRefs = registerLiveCalloutRefs({
      titleFormula: csgOv?.title?.trim()
        ? null
        : `F${r}&" ${suffix} @ "&TEXT(J${r},"#,##0")&"' MD"`,
      titleCached: finalCsgTitle,
      subFormula: csgOv?.sub?.trim()
        ? null
        : `G${r}&" ppf · "&I${r}&" · "&K${r}`,
      subCached: finalCsgSub,
    });

    classicCallouts.push({
      id: csg.id,
      name: `${csg.size} ${suffix}`,
      depthFt: csg.shoeDepthFt,
      xAnchorType: 'casing',
      casingIndex: idx,
      formulaRef: csgRefs.formulaRef,
      subFormulaRef: csgRefs.subFormulaRef,
      cachedText: finalCsgTitle,
      subText: finalCsgSub,
      colorHex: csg.colorHex,
    });
  });

  // --- TABLE 3: PERFORATION INTERVALS (Green = Producing, Gray = Isolated, Amber = Proposed) ---
  const perfTitleRow = csgEndRow + 2;
  const perfHeaderRow = perfTitleRow + 1;
  const perfStartRow = perfHeaderRow + 1;
  const perfEndRow = perfStartRow + Math.max(1, model.perforations.length) - 1;

  ws.getRow(csgEndRow + 1).height = 10;
  ws.getRow(perfTitleRow).height = 22;
  ws.mergeCells(`F${perfTitleRow}:L${perfTitleRow}`);
  const t3Title = ws.getCell(`F${perfTitleRow}`);
  t3Title.value = model.labels.perfTableTitle;
  t3Title.font = { name: 'Calibri', size: 12.5, bold: true, color: { argb: 'FF14532D' } };
  t3Title.alignment = { vertical: 'middle', horizontal: 'left' };

  ws.getRow(perfHeaderRow).height = 25;
  const perfHeaders: [number, number, string][] = [
    [6, 7, 'Zone ID'],
    [8, 8, 'Formation / Zone'],
    [9, 9, 'From (ft MD)'],
    [10, 10, 'To (ft MD)'],
    [11, 11, 'Interval (ft)'],
    [12, 12, 'Status'],
  ];
  perfHeaders.forEach(([c1, c2, label]) => {
    if (c2 > c1) ws.mergeCells(perfHeaderRow, c1, perfHeaderRow, c2);
    const cell = ws.getCell(perfHeaderRow, c1);
    cell.value = label;
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14532D' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    for (let c = c1; c <= c2; c++) ws.getCell(perfHeaderRow, c).border = thinBorder;
  });

  if (model.perforations.length === 0) {
    ws.getRow(perfStartRow).height = 24;
    ws.mergeCells(perfStartRow, 6, perfStartRow, 12);
    const emptyPerf = ws.getCell(perfStartRow, 6);
    emptyPerf.value = 'No perforation intervals added yet';
    emptyPerf.font = { name: 'Calibri', size: 10.5, italic: true, color: { argb: 'FF64748B' } };
    emptyPerf.alignment = { vertical: 'middle', horizontal: 'center' };
    for (let c = 6; c <= 12; c++) {
      ws.getCell(perfStartRow, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      ws.getCell(perfStartRow, c).border = thinBorder;
    }
  }
  const excelPerfDisp = buildPerfDisplayGroups(model.perforations, model.barriers);
  model.perforations.forEach((perf, idx) => {
    const pal = getPerfStatusPalette(perf.status);
    const meta = excelPerfDisp.rowMeta[idx];
    const r = perfStartRow + idx;
    chartPerfRows.push({
      row: r,
      code: meta?.displayCode ?? perf.code,
      zone: perf.zone,
      fromFt: perf.fromFt,
      toFt: perf.toFt,
      intervalFt: perf.intervalFt,
      status: perf.status,
    });
    ws.getRow(r).height = 25;

    for (let c = 6; c <= 12; c++) {
      ws.getCell(r, c).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: pal.excelRowFillArgb },
      };
      ws.getCell(r, c).border = {
        top: { style: 'thin', color: { argb: `FF${pal.primaryHex}` } },
        bottom: { style: 'thin', color: { argb: `FF${pal.primaryHex}` } },
        left: { style: 'thin', color: { argb: `FF${pal.bandStrokeHex}` } },
        right: { style: 'thin', color: { argb: `FF${pal.bandStrokeHex}` } },
      };
    }

    // Vertically merge Zone ID (Cols F:G) across contiguous same-zone rows (e.g., B for all 3 Dahab Sand rows!)
    if (!meta || meta.zoneGroupStart) {
      const span = meta ? meta.zoneGroupSpan : 1;
      const endR = r + span - 1;
      ws.mergeCells(r, 6, endR, 7);
      const codeCell = ws.getCell(r, 6);
      codeCell.value = meta?.displayCode ?? perf.code;
      codeCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${pal.primaryHex}` } };
      codeCell.font = { name: 'Consolas', size: 11.5, bold: true, color: { argb: 'FFFFFFFF' } };
      codeCell.alignment = { vertical: 'middle', horizontal: 'center' };
    }

    const stTag = isItemOnSidetrack(perf.branch, model.sidetrack)
      ? `[${model.sidetrack?.label || 'ST-1'}] `
      : '';
    ws.getCell(r, 8).value = `${stTag}${perf.zone}`;
    ws.getCell(r, 8).font = {
      name: 'Calibri',
      size: 11.2,
      bold: true,
      color: { argb: `FF${pal.darkTextHex}` },
    };
    ws.getCell(r, 8).alignment = { vertical: 'middle', horizontal: 'center', indent: 0, shrinkToFit: true };

    ws.getCell(r, 9).value = perf.fromFt;
    ws.getCell(r, 9).numFmt = '#,##0';
    ws.getCell(r, 9).font = { name: 'Consolas', size: 11, bold: true, color: { argb: `FF${pal.darkTextHex}` } };
    ws.getCell(r, 9).alignment = { vertical: 'middle', horizontal: 'center' };

    ws.getCell(r, 10).value = perf.toFt;
    ws.getCell(r, 10).numFmt = '#,##0';
    ws.getCell(r, 10).font = { name: 'Consolas', size: 11, bold: true, color: { argb: `FF${pal.darkTextHex}` } };
    ws.getCell(r, 10).alignment = { vertical: 'middle', horizontal: 'center' };

    ws.getCell(r, 11).value = { formula: `J${r}-I${r}`, result: perf.intervalFt };
    ws.getCell(r, 11).numFmt = '#,##0" ft"';
    ws.getCell(r, 11).font = { name: 'Consolas', size: 11, bold: true, color: { argb: `FF${pal.primaryHex}` } };
    ws.getCell(r, 11).alignment = { vertical: 'middle', horizontal: 'center' };

    // Vertically merge Status (Col L) across contiguous rows sharing same status (e.g., Isolated by BP)
    if (!meta || meta.statusGroupStart) {
      const sSpan = meta ? meta.statusGroupSpan : 1;
      const sEndR = r + sSpan - 1;
      if (sSpan > 1) ws.mergeCells(r, 12, sEndR, 12);
      const stCell = ws.getCell(r, 12);
      stCell.value = meta?.displayStatus ?? (pal.isCemented ? `⊞ ${pal.badgeText}` : pal.badgeText);
      stCell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: `FF${pal.primaryHex}` } };
      stCell.alignment = { vertical: 'middle', horizontal: 'center', shrinkToFit: true };
    }

    const autoPerfTitle = `Zone ${meta?.displayCode ?? perf.code}: ${stTag}${perf.zone}`;
    const autoPerfSub = `${perf.fromFt.toLocaleString()}'–${perf.toFt.toLocaleString()}' · ${perf.intervalFt}' (${pal.badgeText})`;
    const perfOv = model.calloutOverrides?.[`c-${perf.id}`];
    const finalPerfTitle = perfOv?.title?.trim() || autoPerfTitle;
    const finalPerfSub = perfOv?.sub?.trim() || autoPerfSub;
    const perfRefs = registerLiveCalloutRefs({
      titleFormula: perfOv?.title?.trim() ? null : `"Zone "&F${r}&": "&H${r}`,
      titleCached: finalPerfTitle,
      subFormula: perfOv?.sub?.trim()
        ? null
        : `TEXT(I${r},"#,##0")&"'–"&TEXT(J${r},"#,##0")&"' · "&TEXT(K${r},"#,##0")&"' ("&L${r}&")"`,
      subCached: finalPerfSub,
    });

    classicCallouts.push({
      id: perf.id,
      name: `Zone ${meta?.displayCode ?? perf.code}`,
      depthFt: Math.round((perf.fromFt + perf.toFt) / 2),
      xAnchorType: 'perf',
      formulaRef: perfRefs.formulaRef,
      subFormulaRef: perfRefs.subFormulaRef,
      cachedText: finalPerfTitle,
      subText: finalPerfSub,
      colorHex: pal.primaryHex,
    });
  });

  // --- TABLE 4: DOWNHOLE BARRIERS & PLUGS (When present) ---
  let cursorRow = perfEndRow;
  if (model.barriers.length > 0) {
    const barTitleRow = cursorRow + 2;
    const barHeaderRow = barTitleRow + 1;
    const barStartRow = barHeaderRow + 1;
    ws.getRow(cursorRow + 1).height = 10;
    ws.getRow(barTitleRow).height = 22;
    ws.mergeCells(`F${barTitleRow}:L${barTitleRow}`);
    const tBarTitle = ws.getCell(`F${barTitleRow}`);
    tBarTitle.value = model.labels.barrierTableTitle;
    tBarTitle.font = { name: 'Calibri', size: 12.5, bold: true, color: { argb: 'FF0F172A' } };
    tBarTitle.alignment = { vertical: 'middle', horizontal: 'left' };

    ws.getRow(barHeaderRow).height = 24;
    const barHeaders: [number, number, string][] = [
      [6, 7, 'Type'],
      [8, 8, 'Barrier / Plug Description'],
      [9, 9, 'Top (MD)'],
      [10, 10, 'Bottom (MD)'],
      [11, 12, 'Engineering Notes'],
    ];
    barHeaders.forEach(([c1, c2, label]) => {
      if (c2 > c1) ws.mergeCells(barHeaderRow, c1, barHeaderRow, c2);
      const cell = ws.getCell(barHeaderRow, c1);
      cell.value = label;
      cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF334155' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      for (let c = c1; c <= c2; c++) ws.getCell(barHeaderRow, c).border = thinBorder;
    });

    model.barriers.forEach((bar, idx) => {
      const r = barStartRow + idx;
      chartBarrierRows.push({
        row: r,
        kind: bar.kind,
        label: bar.label,
        topDepthFt: bar.topDepthFt,
        bottomDepthFt: bar.bottomDepthFt,
        colorHex: bar.colorHex,
      });
      ws.getRow(r).height = 23;
      ws.mergeCells(r, 6, r, 7);
      ws.mergeCells(r, 11, r, 12);
      const fillHex = idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';
      for (let c = 6; c <= 12; c++) {
        ws.getCell(r, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillHex } };
        ws.getCell(r, c).border = thinBorder;
      }

      const typeCode =
        bar.kind === 'cement_plug'
          ? 'CMT PLUG'
          : bar.kind === 'bridge_plug'
          ? 'BRIDGE PLUG'
          : bar.kind === 'cement_retainer'
          ? 'RETAINER'
          : 'TBG PLUG';
      ws.getCell(r, 6).value = typeCode;
      ws.getCell(r, 6).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${sanitizeHex6(bar.colorHex, '475569')}` } };
      ws.getCell(r, 6).font = { name: 'Consolas', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      ws.getCell(r, 6).alignment = { vertical: 'middle', horizontal: 'center' };

      const barStTag = isItemOnSidetrack(bar.branch, model.sidetrack)
        ? `[${model.sidetrack?.label || 'ST-1'}] `
        : '';
      ws.getCell(r, 8).value = `${barStTag}${bar.label}`;
      ws.getCell(r, 8).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
      ws.getCell(r, 8).alignment = { vertical: 'middle', horizontal: 'center', indent: 0 };

      ws.getCell(r, 9).value = bar.topDepthFt;
      ws.getCell(r, 9).numFmt = '#,##0';
      ws.getCell(r, 9).font = { name: 'Consolas', size: 11, bold: true, color: { argb: 'FF0F172A' } };
      ws.getCell(r, 9).alignment = { vertical: 'middle', horizontal: 'center' };

      const hasBottomDepth = bar.bottomDepthFt > bar.topDepthFt;
      ws.getCell(r, 10).value = hasBottomDepth ? bar.bottomDepthFt : '';
      if (hasBottomDepth) ws.getCell(r, 10).numFmt = '#,##0';
      ws.getCell(r, 10).font = { name: 'Consolas', size: 11, bold: true, color: { argb: 'FF1E293B' } };
      ws.getCell(r, 10).alignment = { vertical: 'middle', horizontal: 'center' };

      ws.getCell(r, 11).value = bar.notes;
      ws.getCell(r, 11).font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF334155' } };
      ws.getCell(r, 11).alignment = { vertical: 'middle', horizontal: 'center', indent: 0, shrinkToFit: true };

      const autoBarSub =
        bar.kind === 'cement_plug' && hasBottomDepth
          ? `${bar.topDepthFt.toLocaleString()}'–${bar.bottomDepthFt.toLocaleString()}' MD (${bar.lengthFt}')`
          : `@ ${bar.topDepthFt.toLocaleString()}' MD${bar.cementCapFt ? ` + ${bar.cementCapFt}' cmt` : ''}`;
      const barOv = model.calloutOverrides?.[`c-${bar.id}`];
      const finalBarTitle = barOv?.title?.trim() || `${barStTag}${bar.label}`;
      const finalBarSub = barOv?.sub?.trim() || autoBarSub;
      const barSubFormula =
        bar.kind === 'cement_plug' && hasBottomDepth
          ? `TEXT(I${r},"#,##0")&"'–"&TEXT(J${r},"#,##0")&"' MD ("&TEXT(J${r}-I${r},"#,##0")&"')"`
          : `"@ "&TEXT(I${r},"#,##0")&"' MD${bar.cementCapFt ? ` + ${bar.cementCapFt}' cmt` : ''}"`;
      const barRefs = registerLiveCalloutRefs({
        titleFormula: barOv?.title?.trim() ? null : `H${r}`,
        titleCached: finalBarTitle,
        subFormula: barOv?.sub?.trim() ? null : barSubFormula,
        subCached: finalBarSub,
      });
      classicCallouts.push({
        id: bar.id,
        name: bar.label.slice(0, 24),
        depthFt: bar.topDepthFt,
        xAnchorType: 'barrier',
        formulaRef: barRefs.formulaRef,
        subFormulaRef: barRefs.subFormulaRef,
        cachedText: finalBarTitle,
        subText: finalBarSub,
        colorHex: bar.colorHex,
      });
    });

    cursorRow = barStartRow + model.barriers.length - 1;
  }

  // --- PUMP SPECIFICATIONS BOX (Matches Classic Yellow Header + Green Highlight + Live SUM) ---
  let rodQtyTotalCell: string | undefined;
  let rodLenTotalCell: string | undefined;
  let srpPumpLenCell: string | undefined;

  const hasPumpSpecs = Boolean(
    model.pumpSpecs && model.pumpSpecs.enabled && model.pumpSpecs.rows.length > 0
  );
  if (hasPumpSpecs) {
    const blackThin: Partial<ExcelJS.Borders> = {
      top: { style: 'thin', color: { argb: 'FF000000' } },
      left: { style: 'thin', color: { argb: 'FF000000' } },
      bottom: { style: 'thin', color: { argb: 'FF000000' } },
      right: { style: 'thin', color: { argb: 'FF000000' } },
    };
    const slateThin: Partial<ExcelJS.Borders> = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
    const darkMed: Partial<ExcelJS.Borders> = {
      top: { style: 'medium', color: { argb: 'FF0F172A' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };

    const psTitleRow = cursorRow + 2;
    const psColHeaderRow = psTitleRow + 1;
    const psStartRow = psColHeaderRow + 1;
    ws.getRow(cursorRow + 1).height = 10;
    ws.getRow(psTitleRow).height = 28;
    ws.mergeCells(psTitleRow, 6, psTitleRow, 10);
    ws.mergeCells(psTitleRow, 11, psTitleRow, 12);

    const psBg = (model.pumpSpecs.headerBgHex || '0F172A').replace('#', '').toUpperCase();
    const isLightHdr =
      psBg === 'FEF08A' || psBg === 'FFFF00' || psBg === 'FDE047' || psBg === 'E2E8F0';
    const hdrFontArgb = isLightHdr ? 'FF0F172A' : 'FFFFFFFF';

    for (let c = 6; c <= 12; c++) {
      ws.getCell(psTitleRow, c).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: `FF${psBg}` },
      };
    }
    const psHeaderCell = ws.getCell(psTitleRow, 6);
    psHeaderCell.value = model.pumpSpecs.title;
    psHeaderCell.font = { name: 'Calibri', size: 12.5, bold: true, color: { argb: hdrFontArgb } };
    psHeaderCell.alignment = { vertical: 'middle', horizontal: 'center', indent: 0 };

    if (model.pumpSpecs.sideNote) {
      const sideCell = ws.getCell(psTitleRow, 11);
      sideCell.value = model.pumpSpecs.sideNote;
      sideCell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: isLightHdr ? 'FFFDE68A' : 'FF064E3B' },
      };
      sideCell.font = {
        name: 'Consolas',
        size: 11,
        bold: true,
        color: { argb: isLightHdr ? 'FF0F172A' : 'FFA7F3D0' },
      };
      sideCell.alignment = { vertical: 'middle', horizontal: 'center' };
    }

    // Column Header Row:
    // ESP: # (F) | Component Specification (G:J) | Length, ft (K) | Status (L)
    // SRP/PCP (or Qty rows): # (F) | Component Specification (G:H) | Qty (I) | Std Len (J) | Length =I*J (K) | Status (L)
    const showRodQtyCols =
      model.pumpSpecsLiftMode === 'srp' ||
      model.pumpSpecsLiftMode === 'pcp' ||
      model.pumpSpecs.rows.some((r) => (r.qty !== undefined && r.qty > 1) || r.unitLengthFt !== undefined);

    ws.getRow(psColHeaderRow).height = 24;
    ws.mergeCells(psColHeaderRow, 7, psColHeaderRow, showRodQtyCols ? 8 : 10);
    for (let c = 6; c <= 12; c++) {
      ws.getCell(psColHeaderRow, c).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF1E293B' },
      };
      ws.getCell(psColHeaderRow, c).border = slateThin;
    }
    ws.getCell(psColHeaderRow, 6).value = 'Item';
    ws.getCell(psColHeaderRow, 6).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFE2E8F0' } };
    ws.getCell(psColHeaderRow, 6).alignment = { vertical: 'middle', horizontal: 'center' };

    ws.getCell(psColHeaderRow, 7).value = 'Component Specification (Top to Bottom)';
    ws.getCell(psColHeaderRow, 7).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getCell(psColHeaderRow, 7).alignment = { vertical: 'middle', horizontal: 'center', indent: 0 };

    if (showRodQtyCols) {
      ws.getCell(psColHeaderRow, 9).value = 'Qty (# Rods)';
      ws.getCell(psColHeaderRow, 9).font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFDDD6FE' } };
      ws.getCell(psColHeaderRow, 9).alignment = { vertical: 'middle', horizontal: 'center' };

      ws.getCell(psColHeaderRow, 10).value = 'Std Len (ft)';
      ws.getCell(psColHeaderRow, 10).font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFE2E8F0' } };
      ws.getCell(psColHeaderRow, 10).alignment = { vertical: 'middle', horizontal: 'center' };
    }

    ws.getCell(psColHeaderRow, 11).value = 'Length (ft)';
    ws.getCell(psColHeaderRow, 11).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getCell(psColHeaderRow, 11).alignment = { vertical: 'middle', horizontal: 'center' };

    ws.getCell(psColHeaderRow, 12).value = 'Status';
    ws.getCell(psColHeaderRow, 12).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFE2E8F0' } };
    ws.getCell(psColHeaderRow, 12).alignment = { vertical: 'middle', horizontal: 'center' };

    // Spec Rows
    const countableRodExcelRows: number[] = [];
    let countableRodExcelTotal = 0;

    model.pumpSpecs.rows.forEach((psRow, idx) => {
      const r = psStartRow + idx;
      if (/insert pump|srp pump|tubing pump|subsurface pump|rod pump|th\s*pump|rh[abm]|rw[abm]/i.test(psRow.item)) {
        srpPumpLenCell = `K${r}`;
      }
      ws.getRow(r).height = 22.5;
      ws.mergeCells(r, 7, r, showRodQtyCols ? 8 : 10);
      const rawHl = (psRow.highlightHex || '').replace('#', '').toUpperCase();
      const isHl = Boolean(rawHl);
      const rowFill = isHl
        ? rawHl === '92D050'
          ? 'FFECFDF5'
          : `FF${rawHl}`
        : idx % 2 === 0
        ? 'FFFFFFFF'
        : 'FFF8FAFC';

      for (let c = 6; c <= 12; c++) {
        ws.getCell(r, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowFill } };
        ws.getCell(r, c).border = slateThin;
      }

      const numCell = ws.getCell(r, 6);
      numCell.value = idx + 1;
      numCell.font = {
        name: 'Consolas',
        size: 10.8,
        bold: true,
        color: { argb: isHl ? 'FF047857' : 'FF334155' },
      };
      numCell.alignment = { vertical: 'middle', horizontal: 'center' };

      const itemCell = ws.getCell(r, 7);
      itemCell.value = psRow.item;
      itemCell.font = {
        name: 'Calibri',
        size: 11,
        bold: true,
        color: { argb: isHl ? 'FF064E3B' : 'FF0F172A' },
      };
      itemCell.alignment = { vertical: 'middle', horizontal: 'center', indent: 0, shrinkToFit: true };

      if (showRodQtyCols) {
        const isRodRow = isRodCountablePumpRow(psRow);
        const stdLen =
          psRow.unitLengthFt && psRow.unitLengthFt > 0
            ? psRow.unitLengthFt
            : inferStandardRodLengthFt(psRow.item, psRow.lengthFt);
        const rowQty =
          psRow.qty && psRow.qty > 0
            ? psRow.qty
            : isRodRow && stdLen > 0 && psRow.lengthFt > 0
            ? Math.max(1, Math.round(psRow.lengthFt / stdLen))
            : 1;
        if (isRodRow) {
          countableRodExcelRows.push(r);
          countableRodExcelTotal += rowQty;
        }

        const qtyCell = ws.getCell(r, 9);
        qtyCell.value = rowQty;
        qtyCell.numFmt = '#,##0';
        qtyCell.font = {
          name: 'Consolas',
          size: 11,
          bold: true,
          color: { argb: isRodRow ? 'FF5B21B6' : 'FF475569' },
        };
        qtyCell.alignment = { vertical: 'middle', horizontal: 'center' };

        const stdCell = ws.getCell(r, 10);
        stdCell.value = stdLen;
        stdCell.numFmt = '0.##';
        stdCell.font = {
          name: 'Consolas',
          size: 10.8,
          bold: false,
          color: { argb: 'FF334155' },
        };
        stdCell.alignment = { vertical: 'middle', horizontal: 'center' };

        const lenCell = ws.getCell(r, 11);
        lenCell.value = {
          formula: `I${r}*J${r}`,
          result: Number((rowQty * stdLen).toFixed(2)),
        };
        lenCell.numFmt = '#,##0.00';
        lenCell.font = {
          name: 'Consolas',
          size: 11,
          bold: true,
          color: { argb: isHl ? 'FF047857' : 'FF0F172A' },
        };
        lenCell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else {
        const lenCell = ws.getCell(r, 11);
        lenCell.value = psRow.lengthFt;
        lenCell.numFmt = '0.00';
        lenCell.font = {
          name: 'Consolas',
          size: 11,
          bold: true,
          color: { argb: isHl ? 'FF047857' : 'FF0F172A' },
        };
        lenCell.alignment = { vertical: 'middle', horizontal: 'center' };
      }

      const tagCell = ws.getCell(r, 12);
      tagCell.value = psRow.tag || '—';
      if (psRow.tag) {
        tagCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } };
      }
      tagCell.font = {
        name: 'Calibri',
        size: 10.5,
        bold: true,
        color: { argb: psRow.tag ? 'FF065F46' : 'FF64748B' },
      };
      tagCell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    const psEndRow = psStartRow + model.pumpSpecs.rows.length - 1;
    const psTotalRow = psEndRow + 1;
    ws.getRow(psTotalRow).height = 25;
    ws.mergeCells(psTotalRow, 6, psTotalRow, showRodQtyCols ? 8 : 10);
    for (let c = 6; c <= 12; c++) {
      ws.getCell(psTotalRow, c).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE2E8F0' },
      };
      ws.getCell(psTotalRow, c).border = darkMed;
    }
    ws.getCell(psTotalRow, 6).value = 'Total Pump Assembly Length';
    ws.getCell(psTotalRow, 6).font = { name: 'Calibri', size: 11.5, bold: true, color: { argb: 'FF0F172A' } };
    ws.getCell(psTotalRow, 6).alignment = { vertical: 'middle', horizontal: 'center', indent: 0 };

    if (showRodQtyCols) {
      if (countableRodExcelRows.length > 0) {
        ws.getCell(psTotalRow, 9).value = {
          formula: countableRodExcelRows.map((rr) => `I${rr}`).join('+'),
          result: countableRodExcelTotal,
        };
        ws.getCell(psTotalRow, 9).numFmt = '#,##0" rods"';
      } else {
        ws.getCell(psTotalRow, 9).value = '—';
      }
      ws.getCell(psTotalRow, 9).font = { name: 'Consolas', size: 10.8, bold: true, color: { argb: 'FF5B21B6' } };
      ws.getCell(psTotalRow, 9).alignment = { vertical: 'middle', horizontal: 'center', shrinkToFit: true };

      ws.getCell(psTotalRow, 10).value = 'Qty × Std';
      ws.getCell(psTotalRow, 10).font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF64748B' } };
      ws.getCell(psTotalRow, 10).alignment = { vertical: 'middle', horizontal: 'center' };
    }

    ws.getCell(psTotalRow, 11).value = {
      formula: `SUM(K${psStartRow}:K${psEndRow})`,
      result: model.pumpSpecsTotalFt,
    };
    if (showRodQtyCols && countableRodExcelRows.length > 0) {
      rodQtyTotalCell = `I${psTotalRow}`;
    }
    rodLenTotalCell = `K${psTotalRow}`;
    ws.getCell(psTotalRow, 11).numFmt = '#,##0.00" ft"';
    ws.getCell(psTotalRow, 11).font = { name: 'Consolas', size: 12, bold: true, color: { argb: 'FF1D4ED8' } };
    ws.getCell(psTotalRow, 11).alignment = { vertical: 'middle', horizontal: 'center', shrinkToFit: true };

    ws.getCell(psTotalRow, 12).value = '';
    ws.getCell(psTotalRow, 12).font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF334155' } };
    ws.getCell(psTotalRow, 12).alignment = { vertical: 'middle', horizontal: 'center' };

    // LIVE EXCEL FORMULA LINK: Bind ESP Assembly Length in Table 1 directly to Pump Specs SUM (only when Pump Specs is ESP!)
    const linkedPumpRows =
      model.pumpSpecsLiftMode === 'esp'
        ? espRowNums
        : model.pumpSpecsLiftMode === 'pcp'
        ? altPumpRowNums
        : [];
    for (const pumpR of linkedPumpRows) {
      const pumpLenCell = ws.getCell(pumpR, 11);
      pumpLenCell.value = {
        formula: `K${psTotalRow}`,
        result: model.pumpSpecsTotalFt,
      };
      pumpLenCell.numFmt = '#,##0.00';
      pumpLenCell.font = { name: 'Consolas', size: 11, bold: true, color: { argb: 'FF1D4ED8' } };
    }

    cursorRow = psTotalRow;
  }

  // --- TABLE 6: PACKER & ANCHOR SET / RELEASE SPECIFICATIONS (Executive Dark-Slate Table matching Tables 1–5) ---
  const excelPackerRows = model.tubing
    .map((item) => ({ item, info: resolvePackerOperationalInfo(item) }))
    .filter(
      (x): x is { item: (typeof model.tubing)[number]; info: NonNullable<ReturnType<typeof resolvePackerOperationalInfo>> } =>
        x.info !== null
    );
  if (excelPackerRows.length > 0) {
    const pkSpacerRow = cursorRow + 1;
    const pkBannerRow = pkSpacerRow + 1;
    ws.getRow(pkSpacerRow).height = 10;
    ws.getRow(pkBannerRow).height = 26;
    ws.mergeCells(pkBannerRow, 6, pkBannerRow, 10);
    ws.mergeCells(pkBannerRow, 11, pkBannerRow, 12);
    for (let c = 6; c <= 12; c++) {
      ws.getCell(pkBannerRow, c).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: c >= 11 ? 'FF1E293B' : 'FF0F172A' },
      };
      ws.getCell(pkBannerRow, c).border = thinBorder;
    }
    const pkBanner = ws.getCell(pkBannerRow, 6);
    pkBanner.value = 'Packer & Anchor Set / Release Specifications';
    pkBanner.font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
    pkBanner.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    const pkApiBadge = ws.getCell(pkBannerRow, 11);
    pkApiBadge.value =
      excelPackerRows.length === 1
        ? `${excelPackerRows[0].info.apiSpec} · ${excelPackerRows[0].info.validationGrade}`
        : `${excelPackerRows.length} Packers · API 11D1`;
    pkApiBadge.font = { name: 'Consolas', size: 9.5, bold: true, color: { argb: 'FFA7F3D0' } };
    pkApiBadge.alignment = { vertical: 'middle', horizontal: 'center', shrinkToFit: true };

    let pkCursor = pkBannerRow;
    excelPackerRows.forEach(({ item, info }, pIdx) => {
      const tbgEntry = chartTubingRows.find((tr) => tr.id === item.id);
      const tbgRow = tbgEntry?.row;

      // Packer Identity Bar (#1E293B matching Table 5 sub-header)
      const titleR = pkCursor + 1;
      ws.getRow(titleR).height = 23;
      ws.mergeCells(titleR, 6, titleR, 9);
      ws.mergeCells(titleR, 10, titleR, 12);
      for (let c = 6; c <= 12; c++) {
        ws.getCell(titleR, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
        ws.getCell(titleR, c).border = thinBorder;
      }
      const titleCell = ws.getCell(titleR, 6);
      titleCell.value =
        tbgRow && info.specTitle === item.description
          ? { formula: `H${tbgRow}`, result: info.specTitle }
          : info.specTitle;
      titleCell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
      titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1, shrinkToFit: true };

      const depthMetaCell = ws.getCell(titleR, 10);
      const safeDriftDisplay = String(info.driftIdIn ?? '—').replace(/"/g, '');
      const cachedTopMeta = `Top ${item.topDepthFt.toLocaleString()}' MD · Drift ${safeDriftDisplay}"`;
      depthMetaCell.value = tbgRow
        ? {
            formula: `"Top "&TEXT(L${tbgRow},"#,##0.##")&"' MD · Drift ${escExcelFormulaStr(safeDriftDisplay)}"""`,
            result: cachedTopMeta,
          }
        : cachedTopMeta;
      depthMetaCell.font = { name: 'Consolas', size: 9.5, bold: true, color: { argb: 'FFCBD5E1' } };
      depthMetaCell.alignment = { vertical: 'middle', horizontal: 'right', indent: 1, shrinkToFit: true };

      // Subtle Vendor / Profile Metadata Strip (#F1F5F9)
      const metaR = titleR + 1;
      ws.getRow(metaR).height = 18;
      ws.mergeCells(metaR, 6, metaR, 10);
      ws.mergeCells(metaR, 11, metaR, 12);
      for (let c = 6; c <= 12; c++) {
        ws.getCell(metaR, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
        ws.getCell(metaR, c).border = thinBorder;
      }
      const metaCell = ws.getCell(metaR, 6);
      metaCell.value = `${info.vendor}  ·  ${info.code}  ·  ${info.profileLabel}`;
      metaCell.font = { name: 'Consolas', size: 9, bold: true, color: { argb: 'FF334155' } };
      metaCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1, shrinkToFit: true };

      const ratingParts = [
        info.diffPressurePsi ? `${info.diffPressurePsi.toLocaleString()} psi` : null,
        info.maxTempF ? `${info.maxTempF}°F` : null,
      ].filter(Boolean);
      const ratingCell = ws.getCell(metaR, 11);
      ratingCell.value = ratingParts.length > 0 ? ratingParts.join(' · ') : `Len ${info.totalLengthFt.toFixed(2)} ft`;
      ratingCell.font = { name: 'Consolas', size: 9, bold: true, color: { argb: 'FF475569' } };
      ratingCell.alignment = { vertical: 'middle', horizontal: 'center', shrinkToFit: true };

      // Column Sub-Header (#334155 matching Table 4 — 3 crisp columns: # | Dimensional Parameter | Dimension / Length)
      const colHdrR = metaR + 1;
      ws.getRow(colHdrR).height = 21;
      ws.mergeCells(colHdrR, 7, colHdrR, 10);
      ws.mergeCells(colHdrR, 11, colHdrR, 12);
      for (let c = 6; c <= 12; c++) {
        ws.getCell(colHdrR, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF334155' } };
        ws.getCell(colHdrR, c).border = thinBorder;
      }
      ws.getCell(colHdrR, 6).value = '#';
      ws.getCell(colHdrR, 6).font = { name: 'Consolas', size: 10, bold: true, color: { argb: 'FFE2E8F0' } };
      ws.getCell(colHdrR, 6).alignment = { vertical: 'middle', horizontal: 'center' };

      ws.getCell(colHdrR, 7).value = 'Dimensional Parameter';
      ws.getCell(colHdrR, 7).font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
      ws.getCell(colHdrR, 7).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

      ws.getCell(colHdrR, 11).value = 'Dimension / Length';
      ws.getCell(colHdrR, 11).font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
      ws.getCell(colHdrR, 11).alignment = { vertical: 'middle', horizontal: 'center' };

      // 4 Structured Dimensional Zebra Rows
      let rowPtr = colHdrR;
      info.dimensionRows.forEach((dim, dIdx) => {
        rowPtr += 1;
        ws.getRow(rowPtr).height = 20;
        ws.mergeCells(rowPtr, 7, rowPtr, 10);
        ws.mergeCells(rowPtr, 11, rowPtr, 12);
        const zebraArgb = dIdx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';
        for (let c = 6; c <= 12; c++) {
          ws.getCell(rowPtr, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebraArgb } };
          ws.getCell(rowPtr, c).border = thinBorder;
        }

        const idxCell = ws.getCell(rowPtr, 6);
        idxCell.value = dIdx + 1;
        idxCell.font = { name: 'Consolas', size: 10, bold: true, color: { argb: 'FF475569' } };
        idxCell.alignment = { vertical: 'middle', horizontal: 'center' };

        const lblCell = ws.getCell(rowPtr, 7);
        lblCell.value = dim.label.replace(/:$/, '').trim();
        lblCell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF0F172A' } };
        lblCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

        const valCell = ws.getCell(rowPtr, 11);
        if (dIdx === 0 && tbgRow) {
          valCell.value = { formula: `K${tbgRow}`, result: dim.valueFt };
          valCell.numFmt = '0.##" Ft"';
        } else if (dim.isRangeNote) {
          valCell.value = dim.displayText;
        } else {
          valCell.value = dim.valueFt;
          valCell.numFmt = '0.##" Ft"';
        }
        valCell.font = { name: 'Consolas', size: 10.5, bold: true, color: { argb: 'FF0F172A' } };
        valCell.alignment = { vertical: 'middle', horizontal: 'center', shrinkToFit: true };
      });

      // Structured 2-Row Operational SETTING & RELEASE Matrix
      const opRows: { tag: string; text: string; tagBg: string; tagFg: string; rowBg: string }[] = [
        {
          tag: 'SETTING',
          text: info.formattedSetLine,
          tagBg: 'FFD1FAE5',
          tagFg: 'FF065F46',
          rowBg: 'FFECFDF5',
        },
        {
          tag: 'RELEASE',
          text: info.formattedReleaseLine,
          tagBg: 'FFFEF3C7',
          tagFg: 'FF92400E',
          rowBg: 'FFFFFBEB',
        },
      ];
      opRows.forEach((op, lIdx) => {
        rowPtr += 1;
        ws.getRow(rowPtr).height = 22;
        ws.mergeCells(rowPtr, 6, rowPtr, 7);
        ws.mergeCells(rowPtr, 8, rowPtr, 12);
        const isLastBorder = lIdx === 1 && pIdx === excelPackerRows.length - 1;
        for (let c = 6; c <= 12; c++) {
          ws.getCell(rowPtr, c).fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: c <= 7 ? op.tagBg : op.rowBg },
          };
          ws.getCell(rowPtr, c).border = {
            top: { style: 'thin', color: THIN_BORDER_COLOR },
            left: { style: 'thin', color: THIN_BORDER_COLOR },
            right: { style: 'thin', color: THIN_BORDER_COLOR },
            bottom: isLastBorder
              ? { style: 'medium', color: DARK_BORDER_COLOR }
              : { style: 'thin', color: THIN_BORDER_COLOR },
          };
        }
        const tagCell = ws.getCell(rowPtr, 6);
        tagCell.value = op.tag;
        tagCell.font = { name: 'Consolas', size: 10, bold: true, color: { argb: op.tagFg } };
        tagCell.alignment = { vertical: 'middle', horizontal: 'center' };

        const specCell = ws.getCell(rowPtr, 8);
        specCell.value = op.text;
        specCell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF0F172A' } };
        specCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1, shrinkToFit: true };
      });
      pkCursor = rowPtr;
    });
    cursorRow = pkCursor;
  }

  const autoTdTitle = `TD @ ${model.header.tdMdFt.toLocaleString()}' MD`;
  const autoTdSub = model.header.targetFormation?.trim()
    ? `${Math.round(trajectory.tdTvdFt).toLocaleString()}' TVD · Target: ${model.header.targetFormation.trim()}`
    : `${Math.round(trajectory.tdTvdFt).toLocaleString()}' TVD`;
  const tdOv = model.calloutOverrides?.['c-td'];
  const finalTdTitle = tdOv?.title?.trim() || autoTdTitle;
  const finalTdSub = tdOv?.sub?.trim() || autoTdSub;
  const tdRefs = registerLiveCalloutRefs({
    titleFormula: null,
    titleCached: finalTdTitle,
    subFormula: null,
    subCached: finalTdSub,
  });
  classicCallouts.push({
    id: 'td',
    name: 'Total Depth (TD)',
    depthFt: model.header.tdMdFt,
    xAnchorType: 'td',
    formulaRef: tdRefs.formulaRef,
    subFormulaRef: tdRefs.subFormulaRef,
    cachedText: finalTdTitle,
    subText: finalTdSub,
    colorHex: '0F172A',
  });

  const frameBottomRow = Math.max(cursorRow + 1, 38);
  for (let r = cursorRow + 1; r <= frameBottomRow; r++) ws.getRow(r).height = 14;
  const hasSignOff = Boolean(
    model.header.preparedBy?.trim() ||
      model.header.reviewedBy?.trim() ||
      model.header.approvedBy?.trim() ||
      model.header.revision?.trim()
  );
  ws.getRow(frameBottomRow + 1).height = 8;
  let footerRow = frameBottomRow + 2;

  if (hasSignOff) {
    const signOffRow = frameBottomRow + 2;
    ws.getRow(signOffRow).height = 24;
    const signBlocks: [number, number, string, string][] = [
      [1, 3, 'PREPARED BY', model.header.preparedBy?.trim() || '—'],
      [4, 6, 'REVIEWED BY', model.header.reviewedBy?.trim() || '—'],
      [7, 10, 'APPROVED BY', model.header.approvedBy?.trim() || '—'],
      [11, 12, 'REV.', model.header.revision?.trim() || 'Rev. 0'],
    ];
    signBlocks.forEach(([c1, c2, lbl, val]) => {
      ws.mergeCells(signOffRow, c1, signOffRow, c2);
      const cell = ws.getCell(signOffRow, c1);
      cell.value = `${lbl}: ${val}`;
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1, shrinkToFit: true };
      for (let c = c1; c <= c2; c++) {
        ws.getCell(signOffRow, c).border = {
          top: { style: 'thin', color: DARK_BORDER_COLOR },
          bottom: { style: 'thin', color: THIN_BORDER_COLOR },
          left: { style: c === 1 ? 'medium' : 'thin', color: c === 1 ? DARK_BORDER_COLOR : THIN_BORDER_COLOR },
          right: { style: c === 12 ? 'medium' : 'thin', color: c === 12 ? DARK_BORDER_COLOR : THIN_BORDER_COLOR },
        };
      }
    });
    footerRow = signOffRow + 1;
  }

  ws.getRow(footerRow).height = 23;
  ws.mergeCells(`A${footerRow}:L${footerRow}`);
  const footCell = ws.getCell(`A${footerRow}`);
  const revSuffix = model.header.revision?.trim() ? ` · ${model.header.revision.trim().toUpperCase()}` : '';
  footCell.value = {
    formula: `UPPER(A2)&" · "&UPPER(D4)&" FIELD · WELL "&F4&" · RIG "&H4`,
    result: `${(model.header.company?.trim() || 'El Hamra Oil Company').toUpperCase().replace(' COMPANY', '')} · ${model.header.field.toUpperCase()} FIELD · WELL ${model.header.well} · RIG ${model.header.rig}${revSuffix}`,
  };
  footCell.font = { name: 'Consolas', size: 10, bold: true, color: { argb: 'FF0F172A' } };
  footCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
  footCell.alignment = { vertical: 'middle', horizontal: 'center' };
  for (let c = 1; c <= 12; c++) {
    ws.getCell(footerRow, c).border = {
      top: { style: 'thin', color: DARK_BORDER_COLOR },
      bottom: { style: 'medium', color: DARK_BORDER_COLOR },
      left: c === 1 ? { style: 'medium', color: DARK_BORDER_COLOR } : undefined,
      right: c === 12 ? { style: 'medium', color: DARK_BORDER_COLOR } : undefined,
    };
  }

  // Restrict print area cleanly to the executive A1:L{footerRow} frame (excludes hidden live-chart columns N:S)
  ws.pageSetup.printArea = `A1:L${footerRow}`;

  // Schematic spans Rows 8..frameBottomRow (directly below Row 7 True-Scale Wellbore Header Bar!)
  const rowHeightsPt: number[] = [];
  for (let r = 8; r <= frameBottomRow; r++) {
    const h = ws.getRow(r).height;
    const exactH = typeof h === 'number' && h > 0 ? h : 18;
    ws.getRow(r).height = exactH;
    rowHeightsPt.push(exactH);
    for (let c = 1; c <= 4; c++) {
      ws.getCell(r, c).border = {
        top: r === 8 ? { style: 'thin', color: THIN_BORDER_COLOR } : undefined,
        bottom: r === frameBottomRow ? { style: 'thin', color: THIN_BORDER_COLOR } : undefined,
        left: c === 1 ? { style: 'thin', color: THIN_BORDER_COLOR } : undefined,
        right: c === 4 ? { style: 'thin', color: THIN_BORDER_COLOR } : undefined,
      };
    }
  }

  const hasExactVerticalPng = Boolean(
    sketchOptions?.exactVerticalSketchPng &&
      sketchOptions.exactVerticalSketchPng.bytes.length > 0
  );

  // ============================================================================
  // SHEET 2 (when Sheet 1 uses exact app PNG): LIVE EDITABLE SKETCH (Formula-Linked!)
  // ============================================================================
  let wsLiveSketch: ExcelJS.Worksheet | null = null;
  if (hasExactVerticalPng) {
    wsLiveSketch = workbook.addWorksheet('Live Editable Sketch', {
      views: [{ showGridLines: false }],
      pageSetup: {
        paperSize: 9,
        orientation: 'portrait',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 1,
      },
    });
    wsLiveSketch.columns = [
      { width: 13 },
      { width: 13 },
      { width: 13 },
      { width: 13 },
      { width: 13 },
      { width: 13 },
      { width: 13 },
      { width: 13 },
    ];

    // Row 1: Top emerald accent rule
    wsLiveSketch.getRow(1).height = 6;
    wsLiveSketch.mergeCells('A1:H1');
    wsLiveSketch.getCell('A1').fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF14532D' },
    };

    // Rows 2-3: Title & live-link guidance banner
    wsLiveSketch.getRow(2).height = 24;
    wsLiveSketch.getRow(3).height = 19;
    wsLiveSketch.mergeCells('A2:G2');
    const liveTitle = wsLiveSketch.getCell('A2');
    liveTitle.value = `WELL ${model.header.well} — LIVE EDITABLE WELLBORE CHART (DEPTH-LINKED)`;
    liveTitle.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF0F172A' } };
    liveTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    wsLiveSketch.mergeCells('A3:G3');
    const liveSub = wsLiveSketch.getCell('A3');
    liveSub.value = `Auto-updates live when you edit Depths, Lengths, Perforations, Plugs, or Equipment on Sheet 1 ("${SHEET1_NAME}"). Sheet 1 keeps the exact visual snapshot.`;
    liveSub.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF334155' } };
    liveSub.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    for (let r = 2; r <= 3; r++) {
      for (let c = 1; c <= 8; c++) {
        wsLiveSketch.getCell(r, c).fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF8FAFC' },
        };
        wsLiveSketch.getCell(r, c).border = {
          bottom: r === 3 ? { style: 'thin', color: DARK_BORDER_COLOR } : undefined,
        };
      }
    }

    wsLiveSketch.mergeCells('H2:H3');
    wsLiveSketch.addImage(logoImgId, {
      tl: { col: logoDataUrl ? 7.15 : 7.9, row: 1.08 },
      ext: { width: logoDataUrl ? 40 : 1, height: logoDataUrl ? 42 : 1 },
    });

    wsLiveSketch.getRow(4).height = 8;
    for (let r = 5; r <= 48; r++) {
      wsLiveSketch.getRow(r).height = 18;
    }
    wsLiveSketch.pageSetup.printArea = 'A1:H48';
  }

  // ============================================================================
  // SHEET 3: DEVIATION SURVEY (API / SPE MINIMUM CURVATURE TRAJECTORY!)
  // ============================================================================
  const wsDev = workbook.addWorksheet('Deviation Survey', {
    views: [{ showGridLines: true }],
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1 },
  });

  wsDev.columns = [
    { width: 15 },
    { width: 14 },
    { width: 14 },
    { width: 15 },
    { width: 15 },
    { width: 15 },
    { width: 17 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
  ];

  wsDev.mergeCells('A1:J1');
  const devTitle = wsDev.getCell('A1');
  devTitle.value = `WELL ${model.header.well} (${model.header.field.toUpperCase()}) — DIRECTIONAL DEVIATION SURVEY (MINIMUM CURVATURE METHOD)`;
  devTitle.font = { name: 'Calibri', size: 14.5, bold: true, color: { argb: 'FFFFFFFF' } };
  devTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  devTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsDev.getRow(1).height = 30;

  wsDev.mergeCells('A2:J2');
  const devSub = wsDev.getCell('A2');
  devSub.value = `TD: ${Math.round(trajectory.tdMdFt).toLocaleString()}' MD / ${Math.round(trajectory.tdTvdFt).toLocaleString()}' TVD   |   Max Inclination: ${trajectory.maxIncDeg.toFixed(1)}° @ ${Math.round(trajectory.maxIncMdFt).toLocaleString()}' MD   |   KOP: ${trajectory.kopMdFt !== null ? `${Math.round(trajectory.kopMdFt).toLocaleString()}' MD` : 'Vertical'}   |   Closure: ${Math.round(trajectory.closureDistFt).toLocaleString()}' @ ${trajectory.closureAziDeg.toFixed(1)}°   |   Max DLS: ${trajectory.maxDlsDegPer100Ft.toFixed(2)}°/100'`;
  devSub.font = { name: 'Consolas', size: 11, bold: true, color: { argb: 'FF0F172A' } };
  devSub.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
  devSub.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsDev.getRow(2).height = 26;

  // Row 3: Live Control Bar (Editable VS Azimuth + Live Station Count, Max Inc & TD across ALL 250+ rows!)
  wsDev.getRow(3).height = 23;
  wsDev.getCell('A3').value = 'VS Azimuth (°):';
  wsDev.getCell('A3').font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF334155' } };
  wsDev.getCell('A3').alignment = { vertical: 'middle', horizontal: 'right' };
  wsDev.getCell('B3').value = Number(trajectory.vsAzimuthDeg.toFixed(2));
  wsDev.getCell('B3').numFmt = '0.0';
  wsDev.getCell('B3').font = { name: 'Consolas', size: 11, bold: true, color: { argb: 'FF1D4ED8' } };
  wsDev.getCell('B3').alignment = { vertical: 'middle', horizontal: 'center' };
  wsDev.getCell('B3').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
  wsDev.getCell('B3').border = thinBorder;

  wsDev.getCell('D3').value = 'Stations:';
  wsDev.getCell('D3').font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF334155' } };
  wsDev.getCell('D3').alignment = { vertical: 'middle', horizontal: 'right' };
  wsDev.getCell('E3').value = { formula: `COUNT(A5:A${devFormulaEndRow})`, result: trajectory.stations.length };
  wsDev.getCell('E3').numFmt = '#,##0';
  wsDev.getCell('E3').font = { name: 'Consolas', size: 11, bold: true, color: { argb: 'FF0F172A' } };
  wsDev.getCell('E3').alignment = { vertical: 'middle', horizontal: 'center' };

  wsDev.getCell('F3').value = 'Max Inc (°):';
  wsDev.getCell('F3').font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF334155' } };
  wsDev.getCell('F3').alignment = { vertical: 'middle', horizontal: 'right' };
  wsDev.getCell('G3').value = { formula: `MAX(B5:B${devFormulaEndRow})`, result: Number(trajectory.maxIncDeg.toFixed(2)) };
  wsDev.getCell('G3').numFmt = '0.00"°"';
  wsDev.getCell('G3').font = { name: 'Consolas', size: 11, bold: true, color: { argb: 'FF1D4ED8' } };
  wsDev.getCell('G3').alignment = { vertical: 'middle', horizontal: 'center' };

  wsDev.getCell('H3').value = 'TD (MD / TVD):';
  wsDev.getCell('H3').font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF334155' } };
  wsDev.getCell('H3').alignment = { vertical: 'middle', horizontal: 'right' };
  wsDev.getCell('I3').value = { formula: `MAX(A5:A${devFormulaEndRow})`, result: Math.round(trajectory.tdMdFt) };
  wsDev.getCell('I3').numFmt = '#,##0"\' MD"';
  wsDev.getCell('I3').font = { name: 'Consolas', size: 11, bold: true, color: { argb: 'FF0F172A' } };
  wsDev.getCell('I3').alignment = { vertical: 'middle', horizontal: 'center' };
  wsDev.getCell('J3').value = {
    formula: `IFERROR(LOOKUP(2,1/(D5:D${devFormulaEndRow}<>""),D5:D${devFormulaEndRow}),0)`,
    result: Math.round(trajectory.tdTvdFt),
  };
  wsDev.getCell('J3').numFmt = '#,##0"\' TVD"';
  wsDev.getCell('J3').font = { name: 'Consolas', size: 11, bold: true, color: { argb: 'FF047857' } };
  wsDev.getCell('J3').alignment = { vertical: 'middle', horizontal: 'center' };

  wsDev.getRow(4).height = 26;
  [
    'MD (ft)',
    'INC (°)',
    'AZI (°)',
    'TVD (ft)',
    'North (+N/-S)',
    'East (+E/-W)',
    'VS (ft)',
    'DLS (°/100\')',
    'Closure Dist',
    'Closure Azi (°)',
  ].forEach((h, i) => {
    const c = wsDev.getCell(4, i + 1);
    c.value = h;
    c.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    c.alignment = { vertical: 'middle', horizontal: 'center' };
    c.border = thinBorder;
  });

  // Write ALL stations + 200+ pre-wired Minimum Curvature Excel formula rows so pasting ANY number
  // of stations directly into Excel computes TVD, North, East, VS, DLS & redraws Deviated Sketch live!
  const devFmts = ['#,##0.0', '0.00', '0.00', '#,##0.0', '#,##0.0', '#,##0.0', '#,##0.0', '0.00', '#,##0.0', '0.0'];
  for (let r = 5; r <= devFormulaEndRow; r++) {
    const idx = r - 5;
    const st = trajectory.stations[idx];
    if (st) wsDev.getRow(r).height = 22;

    if (st) {
      wsDev.getCell(r, 1).value = st.mdFt;
      wsDev.getCell(r, 2).value = st.incDeg;
      wsDev.getCell(r, 3).value = st.aziDeg;
    }

    if (r === 5) {
      wsDev.getCell(r, 4).value = { formula: `IF(A5="","",A5*COS(RADIANS(B5)))`, result: st ? Number(st.tvdFt.toFixed(2)) : undefined };
      wsDev.getCell(r, 5).value = { formula: `IF(A5="","",0)`, result: st ? Number(st.northFt.toFixed(2)) : undefined };
      wsDev.getCell(r, 6).value = { formula: `IF(A5="","",0)`, result: st ? Number(st.eastFt.toFixed(2)) : undefined };
      wsDev.getCell(r, 7).value = { formula: `IF(A5="","",E5*COS(RADIANS($B$3))+F5*SIN(RADIANS($B$3)))`, result: st ? Number(st.vsFt.toFixed(2)) : undefined };
      wsDev.getCell(r, 8).value = { formula: `IF(A5="","",0)`, result: st ? Number(st.dlsDegPer100Ft.toFixed(2)) : undefined };
      wsDev.getCell(r, 9).value = { formula: `IF(A5="","",SQRT(E5^2+F5^2))`, result: st ? Number(st.closureDistFt.toFixed(2)) : undefined };
      wsDev.getCell(r, 10).value = { formula: `IF(A5="","",0)`, result: st ? Number(st.closureAziDeg.toFixed(1)) : undefined };
    } else {
      const p = r - 1;
      const dlRadExpr = `RADIANS(H${r}*(A${r}-A${p})/100)`;
      const rfExpr = `IF(OR(H${r}="",H${r}*(A${r}-A${p})/100<0.01,H${r}*(A${r}-A${p})/100>=179.9),1,(2/${dlRadExpr})*TAN(${dlRadExpr}/2))`;
      wsDev.getCell(r, 8).value = {
        formula: `IF(OR(A${r}="",A${r}<=A${p}),"",DEGREES(ACOS(MAX(-1,MIN(1,COS(RADIANS(B${r}-B${p}))-SIN(RADIANS(B${p}))*SIN(RADIANS(B${r}))*(1-COS(RADIANS(C${r}-C${p})))))))*100/(A${r}-A${p}))`,
        result: st ? Number(st.dlsDegPer100Ft.toFixed(2)) : undefined,
      };
      wsDev.getCell(r, 4).value = {
        formula: `IF(A${r}="","",IF(A${r}<=A${p},D${p},D${p}+((A${r}-A${p})/2)*(COS(RADIANS(B${p}))+COS(RADIANS(B${r})))*${rfExpr}))`,
        result: st ? Number(st.tvdFt.toFixed(2)) : undefined,
      };
      wsDev.getCell(r, 5).value = {
        formula: `IF(A${r}="","",IF(A${r}<=A${p},E${p},E${p}+((A${r}-A${p})/2)*(SIN(RADIANS(B${p}))*COS(RADIANS(C${p}))+SIN(RADIANS(B${r}))*COS(RADIANS(C${r})))*${rfExpr}))`,
        result: st ? Number(st.northFt.toFixed(2)) : undefined,
      };
      wsDev.getCell(r, 6).value = {
        formula: `IF(A${r}="","",IF(A${r}<=A${p},F${p},F${p}+((A${r}-A${p})/2)*(SIN(RADIANS(B${p}))*SIN(RADIANS(C${p}))+SIN(RADIANS(B${r}))*SIN(RADIANS(C${r})))*${rfExpr}))`,
        result: st ? Number(st.eastFt.toFixed(2)) : undefined,
      };
      wsDev.getCell(r, 7).value = {
        formula: `IF(A${r}="","",E${r}*COS(RADIANS($B$3))+F${r}*SIN(RADIANS($B$3)))`,
        result: st ? Number(st.vsFt.toFixed(2)) : undefined,
      };
      wsDev.getCell(r, 9).value = {
        formula: `IF(A${r}="","",SQRT(E${r}^2+F${r}^2))`,
        result: st ? Number(st.closureDistFt.toFixed(2)) : undefined,
      };
      wsDev.getCell(r, 10).value = {
        formula: `IF(A${r}="","",IF(I${r}<0.01,0,MOD(DEGREES(ATAN2(E${r},F${r})),360)))`,
        result: st ? Number(st.closureAziDeg.toFixed(1)) : undefined,
      };
    }

    for (let cIdx = 0; cIdx < 10; cIdx++) {
      const cell = wsDev.getCell(r, cIdx + 1);
      cell.numFmt = devFmts[cIdx];
      cell.font = {
        name: 'Consolas',
        size: 10.5,
        bold: Boolean(st),
        color: {
          argb:
            st && cIdx === 7 && st.dlsDegPer100Ft >= 5
              ? 'FFDC2626'
              : st && cIdx === 7 && st.dlsDegPer100Ft >= 3
              ? 'FFD97706'
              : 'FF0F172A',
        },
      };
      if (st) {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC' },
        };
      }
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      cell.border = thinBorder;
    }
  }

  // ============================================================================
  // SHEET 3: DEVIATED SKETCH (Curved Vertical Section + Horizontal Plan View)
  // ============================================================================
  const wsDevSketch = workbook.addWorksheet('Deviated Sketch', {
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      horizontalCentered: true,
      verticalCentered: false,
      margins: {
        left: 0.25,
        right: 0.25,
        top: 0.25,
        bottom: 0.25,
        header: 0.1,
        footer: 0.1,
      },
    },
  });

  const devColWidths = [13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13];
  wsDevSketch.columns = devColWidths.map((w) => ({ width: w }));
  const devCanvasWidthPx = Math.round(devColWidths.reduce((acc, w) => acc + (w * 7 + 5), 0));

  wsDevSketch.getRow(1).height = 6.0;
  wsDevSketch.getRow(2).height = 30;
  wsDevSketch.getRow(3).height = 17;
  wsDevSketch.getRow(4).height = 23;
  wsDevSketch.getRow(5).height = 22;
  wsDevSketch.getRow(6).height = 8;

  for (let c = 1; c <= 12; c++) {
    const c1 = wsDevSketch.getCell(1, c);
    c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14532D' } };
    c1.border = {
      top: { style: 'thin', color: DARK_BORDER_COLOR },
      left: c === 1 ? { style: 'medium', color: DARK_BORDER_COLOR } : undefined,
      right: c === 12 ? { style: 'medium', color: DARK_BORDER_COLOR } : undefined,
    };
  }
  for (let r = 2; r <= 5; r++) {
    for (let c = 1; c <= 12; c++) {
      const cell = wsDevSketch.getCell(r, c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      cell.border = {
        bottom: r === 5 ? { style: 'medium', color: DARK_BORDER_COLOR } : r === 2 && c >= 4 && c <= 10 ? { style: 'thin', color: THIN_BORDER_COLOR } : undefined,
        left: c === 1 ? { style: 'medium', color: DARK_BORDER_COLOR } : undefined,
        right: c === 12 ? { style: 'medium', color: DARK_BORDER_COLOR } : c === 3 || c === 10 ? { style: 'thin', color: THIN_BORDER_COLOR } : undefined,
      };
    }
  }

  wsDevSketch.mergeCells('A2:C3');
  wsDevSketch.getCell('A2').value = (model.header.company?.trim() || 'El Hamra Oil Company').toUpperCase().replace(' COMPANY', '');
  wsDevSketch.getCell('A2').font = { name: 'Calibri', size: 20, bold: true, color: { argb: 'FF14532D' } };
  wsDevSketch.getCell('A2').alignment = { vertical: 'bottom', horizontal: 'left', indent: 1 };

  wsDevSketch.mergeCells('A4:C4');
  wsDevSketch.getCell('A4').value = model.labels.departmentSubtitle;
  wsDevSketch.getCell('A4').font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF1E293B' } };
  wsDevSketch.getCell('A4').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  wsDevSketch.mergeCells('A5:C5');
  wsDevSketch.getCell('A5').value = `${model.header.field.toUpperCase()} FIELD · ${model.labels.regionSubtitle}`;
  wsDevSketch.getCell('A5').font = { name: 'Consolas', size: 9.5, bold: true, color: { argb: 'FF334155' } };
  wsDevSketch.getCell('A5').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  wsDevSketch.mergeCells('D2:J2');
  wsDevSketch.getCell('D2').value = 'DEVIATED WELLBORE TRAJECTORY SKETCH';
  wsDevSketch.getCell('D2').font = { name: 'Calibri', size: 18, bold: true, color: { argb: 'FF0F172A' } };
  wsDevSketch.getCell('D2').alignment = { vertical: 'middle', horizontal: 'center' };

  wsDevSketch.mergeCells('D3:E3');
  wsDevSketch.mergeCells('D4:E4');
  wsDevSketch.mergeCells('F3:G3');
  wsDevSketch.mergeCells('F4:G4');
  wsDevSketch.mergeCells('I3:J3');
  wsDevSketch.mergeCells('I4:J4');

  [
    { lbl: 'D3', val: 'D4', lTxt: 'FIELD', vTxt: model.header.field },
    { lbl: 'F3', val: 'F4', lTxt: 'WELL', vTxt: model.header.well },
    { lbl: 'H3', val: 'H4', lTxt: 'RIG', vTxt: model.header.rig },
    { lbl: 'I3', val: 'I4', lTxt: 'DATE', vTxt: model.header.date },
  ].forEach((m) => {
    wsDevSketch.getCell(m.lbl).value = m.lTxt;
    wsDevSketch.getCell(m.lbl).font = { name: 'Consolas', size: 9.5, bold: true, color: { argb: 'FF334155' } };
    wsDevSketch.getCell(m.lbl).alignment = { vertical: 'bottom', horizontal: 'left', indent: 1 };
    wsDevSketch.getCell(m.val).value = m.vTxt;
    wsDevSketch.getCell(m.val).font = { name: 'Consolas', size: 13.5, bold: true, color: { argb: 'FF0F172A' } };
    wsDevSketch.getCell(m.val).alignment = { vertical: 'top', horizontal: 'left', indent: 1 };
  });

  wsDevSketch.mergeCells('D5:J5');
  wsDevSketch.getCell('D5').value = `LAT: ${model.header.latitude || '—'}   |   LONG: ${model.header.longitude || '—'}   |   VS PLANE: ${trajectory.vsAzimuthDeg.toFixed(1)}° AZIMUTH`;
  wsDevSketch.getCell('D5').font = { name: 'Consolas', size: 10, bold: true, color: { argb: 'FF1E293B' } };
  wsDevSketch.getCell('D5').alignment = { vertical: 'middle', horizontal: 'center' };

  wsDevSketch.mergeCells('K2:L5');
  wsDevSketch.addImage(logoImgId, {
    tl: { col: logoDataUrl ? 10.45 : 11.9, row: logoDataUrl ? 1.18 : 1.1 },
    ext: { width: logoDataUrl ? 82 : 1, height: logoDataUrl ? 88 : 1 },
  });

  // Row 7-8: 6-Card Directional KPI Strip
  wsDevSketch.getRow(7).height = 18;
  wsDevSketch.getRow(8).height = 24;
  wsDevSketch.getRow(9).height = 8;

  const devKpis: { c1: number; c2: number; label: string; value: ExcelJS.CellValue; accent?: string }[] = [
    {
      c1: 1,
      c2: 2,
      label: 'TD (MD / TVD)',
      value: {
        formula: `TEXT(MAX('Deviation Survey'!A5:A${devFormulaEndRow}),"#,##0")&"' / "&TEXT(IFERROR(LOOKUP(2,1/('Deviation Survey'!D5:D${devFormulaEndRow}<>""),'Deviation Survey'!D5:D${devFormulaEndRow}),0),"#,##0")&"'"`,
        result: `${Math.round(trajectory.tdMdFt).toLocaleString()}' / ${Math.round(trajectory.tdTvdFt).toLocaleString()}'`,
      },
    },
    {
      c1: 3,
      c2: 4,
      label: 'MAX INCLINATION',
      value: {
        formula: `IFERROR(TEXT(MAX('Deviation Survey'!B5:B${devFormulaEndRow}),"0.0")&"° @ "&TEXT(INDEX('Deviation Survey'!A5:A${devFormulaEndRow},MATCH(MAX('Deviation Survey'!B5:B${devFormulaEndRow}),'Deviation Survey'!B5:B${devFormulaEndRow},0)),"#,##0")&"'","0.0° @ 0'")`,
        result: `${trajectory.maxIncDeg.toFixed(1)}° @ ${Math.round(trajectory.maxIncMdFt).toLocaleString()}'`,
      },
      accent: 'FF1D4ED8',
    },
    {
      c1: 5,
      c2: 6,
      label: 'SURVEY STATIONS',
      value: {
        formula: `COUNT('Deviation Survey'!A5:A${devFormulaEndRow})&" stations"`,
        result: `${trajectory.stations.length} stations`,
      },
    },
    {
      c1: 7,
      c2: 8,
      label: 'MAX CLOSURE DIST',
      value: {
        formula: `TEXT(MAX('Deviation Survey'!I5:I${devFormulaEndRow}),"#,##0")&"' ft"`,
        result: `${Math.round(trajectory.closureDistFt).toLocaleString()}' ft`,
      },
    },
    {
      c1: 9,
      c2: 10,
      label: 'MAX VERTICAL SECTION',
      value: {
        formula: `TEXT(MAX('Deviation Survey'!G5:G${devFormulaEndRow}),"#,##0")&"' ("&TEXT('Deviation Survey'!B3,"0.0")&"°)"`,
        result: `${Math.round(trajectory.bottomVsFt).toLocaleString()}' (${trajectory.vsAzimuthDeg.toFixed(1)}°)`,
      },
    },
    {
      c1: 11,
      c2: 12,
      label: 'MAX DOGLEG (DLS)',
      value: {
        formula: `TEXT(MAX('Deviation Survey'!H5:H${devFormulaEndRow}),"0.00")&"° / 100'"`,
        result: `${trajectory.maxDlsDegPer100Ft.toFixed(2)}° / 100'`,
      },
      accent: trajectory.maxDlsDegPer100Ft >= 5 ? 'FFDC2626' : 'FF047857',
    },
  ];
  devKpis.forEach((k) => {
    wsDevSketch.mergeCells(7, k.c1, 7, k.c2);
    wsDevSketch.mergeCells(8, k.c1, 8, k.c2);
    const lc = wsDevSketch.getCell(7, k.c1);
    lc.value = k.label;
    lc.font = { name: 'Calibri', size: 9.2, bold: true, color: { argb: 'FF334155' } };
    lc.alignment = { vertical: 'middle', horizontal: 'center' };
    const vc = wsDevSketch.getCell(8, k.c1);
    vc.value = k.value;
    vc.font = { name: 'Consolas', size: 11.5, bold: true, color: { argb: k.accent ?? 'FF0F172A' } };
    vc.alignment = { vertical: 'middle', horizontal: 'center' };
    for (let c = k.c1; c <= k.c2; c++) {
      wsDevSketch.getCell(7, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      wsDevSketch.getCell(7, c).border = thinBorder;
      wsDevSketch.getCell(8, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };
      wsDevSketch.getCell(8, c).border = thinBorder;
    }
  });

  // Rows 10..41: Live Native Excel Deviated Trajectory Charts Canvas
  for (let r = 10; r <= 41; r++) {
    wsDevSketch.getRow(r).height = 16.5;
  }
  wsDevSketch.getRow(42).height = 8;
  wsDevSketch.getRow(43).height = 22;
  wsDevSketch.mergeCells('A43:L43');
  const devFoot = wsDevSketch.getCell('A43');
  devFoot.value = `${(model.header.company?.trim() || 'El Hamra Oil Company').toUpperCase().replace(' COMPANY', '')} · ${model.header.field.toUpperCase()} FIELD · WELL ${model.header.well} · DEVIATED TRAJECTORY SKETCH`;
  devFoot.font = { name: 'Consolas', size: 9.8, bold: true, color: { argb: 'FF0F172A' } };
  devFoot.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
  devFoot.alignment = { vertical: 'middle', horizontal: 'center' };
  for (let c = 1; c <= 12; c++) {
    wsDevSketch.getCell(43, c).border = {
      top: { style: 'thin', color: DARK_BORDER_COLOR },
      bottom: { style: 'medium', color: DARK_BORDER_COLOR },
      left: c === 1 ? { style: 'medium', color: DARK_BORDER_COLOR } : undefined,
      right: c === 12 ? { style: 'medium', color: DARK_BORDER_COLOR } : undefined,
    };
  }
  wsDevSketch.pageSetup.printArea = 'A1:L43';

  // Embed exact app-rendered high-DPI wellbore sketch PNG inside Sheet 1 A8:D{frameBottomRow}
  if (hasExactVerticalPng && sketchOptions?.exactVerticalSketchPng) {
    const png = sketchOptions.exactVerticalSketchPng;
    const sketchImgId = workbook.addImage({
      base64: uint8ToBase64Png(png.bytes),
      extension: 'png',
    });
    // Exact column widths in px (Excel formula: widthChars * 7 + 5)
    const colWidthsPx = [1, 2, 3, 4].map((c) => {
      const w = ws.getColumn(c).width;
      return Math.floor((typeof w === 'number' && w > 0 ? w : 18) * 7 + 5);
    });
    const availW = colWidthsPx.reduce((s, w) => s + w, 0);
    const availH = rowHeightsPt.reduce((s, h) => s + h, 0) * (96 / 72);
    const pad = 6;
    const fitScale = Math.min(
      Math.max(40, availW - pad * 2) / Math.max(1, png.width),
      Math.max(40, availH - pad * 2) / Math.max(1, png.height)
    );
    const drawW = Math.round(png.width * fitScale);
    const drawH = Math.round(png.height * fitScale);

    // Center horizontally across Cols A:D and vertically inside Rows 8..frameBottomRow
    let remX = Math.max(0, (availW - drawW) / 2);
    let colIdx = 0;
    while (colIdx < colWidthsPx.length - 1 && remX >= colWidthsPx[colIdx]) {
      remX -= colWidthsPx[colIdx];
      colIdx += 1;
    }
    const colFrac = colIdx + remX / Math.max(1, colWidthsPx[colIdx]);

    let remY = Math.max(0, (availH - drawH) / 2);
    let rowIdx = 0;
    while (rowIdx < rowHeightsPt.length - 1 && remY >= rowHeightsPt[rowIdx] * (96 / 72)) {
      remY -= rowHeightsPt[rowIdx] * (96 / 72);
      rowIdx += 1;
    }
    const rowPx = Math.max(1, (rowHeightsPt[rowIdx] ?? 18) * (96 / 72));
    const rowFrac = 7 + rowIdx + remY / rowPx;

    // Clean white fill behind the embedded wellbore sketch panel
    for (let r = 8; r <= frameBottomRow; r++) {
      for (let c = 1; c <= 4; c++) {
        ws.getCell(r, c).fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFFFFFFF' },
        };
      }
    }

    ws.addImage(sketchImgId, {
      tl: { col: colFrac, row: rowFrac },
      ext: { width: drawW, height: drawH },
      editAs: 'oneCell',
    });
  }

  // Embed exact app-rendered high-DPI deviated sketch PNG inside Sheet 3 A10:L41 when provided
  const hasExactDeviatedPng = Boolean(
    sketchOptions?.exactDeviatedSketchPng &&
      sketchOptions.exactDeviatedSketchPng.bytes.length > 0
  );
  if (hasExactDeviatedPng && sketchOptions?.exactDeviatedSketchPng) {
    const devPng = sketchOptions.exactDeviatedSketchPng;
    const devImgId = workbook.addImage({
      base64: uint8ToBase64Png(devPng.bytes),
      extension: 'png',
    });
    let devAvailW = 0;
    for (let c = 1; c <= 12; c++) {
      const w = wsDevSketch.getColumn(c).width;
      devAvailW += Math.floor((typeof w === 'number' && w > 0 ? w : 14) * 7 + 5);
    }
    const devRowHPx = 16.5 * (96 / 72);
    const devAvailH = 32 * devRowHPx;
    const pad = 8;
    const fit = Math.min(
      Math.max(40, devAvailW - pad * 2) / Math.max(1, devPng.width),
      Math.max(40, devAvailH - pad * 2) / Math.max(1, devPng.height)
    );
    const dW = Math.round(devPng.width * fit);
    const dH = Math.round(devPng.height * fit);
    let rX = Math.max(0, (devAvailW - dW) / 2);
    let cI = 0;
    while (cI < 11) {
      const cw = Math.floor((wsDevSketch.getColumn(cI + 1).width ?? 14) * 7 + 5);
      if (rX < cw) {
        rX = cI + rX / Math.max(1, cw);
        break;
      }
      rX -= cw;
      cI += 1;
    }
    const rY = 9 + Math.max(0, (devAvailH - dH) / 2) / Math.max(1, devRowHPx);
    wsDevSketch.addImage(devImgId, {
      tl: { col: rX, row: rY },
      ext: { width: dW, height: dH },
      editAs: 'oneCell',
    });
  }

  // ============================================================================
  // HIDDEN SHEET: 'SketchData' + HYBRID LIVE NATIVE EXCEL XY SCATTER CHARTS
  // ============================================================================
  // Always render the calibrated architectural background + live vertical chart1.xml:
  //   - When Sheet 1 has the exact app PNG, chart1.xml powers Sheet 2 ("Live Editable Sketch")
  //   - Otherwise, chart1.xml mounts directly on Sheet 1 ("Wellbore Sketch")
  const bgPngBytes = renderWellboreChartBgPng(model, trajectory);
  const liveCharts = buildLiveExcelChartsAndDataSheet(workbook, model, trajectory, {
    sheet1Name: SHEET1_NAME,
    rkbCell: 'I8',
    kbCell: 'F8',
    glCell: 'H8',
    eotRow,
    hasBgImage: Boolean(bgPngBytes),
    tubingRows: chartTubingRows,
    casingRows: chartCasingRows,
    perfRows: chartPerfRows,
    barrierRows: chartBarrierRows,
    surveySheetName: 'Deviation Survey',
    surveyStartRow: 5,
    surveyFormulaEndRow: devFormulaEndRow,
    rodQtyTotalCell,
    rodLenTotalCell,
    srpPumpLenCell,
  });

  // ============================================================================
  // SECONDARY ENGINEERING DATA SHEET: WELLBORE VOLUMES (Halliburton 1029.4)
  // ============================================================================
  const volSummary = computeWellboreVolumes(model, 'pbtd');
  if (volSummary.bottomMdFt > 0) {
    const wsVol = workbook.addWorksheet('Wellbore Volumes', {
      views: [{ showGridLines: true }],
      pageSetup: {
        paperSize: 9,
        orientation: 'landscape',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 1,
      },
    });
    wsVol.columns = [
      { width: 20 },
      { width: 12 },
      { width: 24 },
      { width: 12 },
      { width: 26 },
      { width: 14 },
      { width: 14 },
      { width: 14 },
      { width: 16 },
    ];

    wsVol.getRow(1).height = 26;
    wsVol.mergeCells('A1:I1');
    const vTitle = wsVol.getCell('A1');
    vTitle.value = `WELLBORE CAPACITY & ANNULAR VOLUMES — WELL ${model.header.well || 'Untitled'} (0' → ${volSummary.bottomLabel} ${Math.round(volSummary.bottomMdFt).toLocaleString()}' MD · HALLIBURTON 1029.4)`;
    vTitle.font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
    vTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
    vTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    wsVol.getRow(2).height = 19;
    wsVol.mergeCells('A2:I2');
    const vSub = wsVol.getCell('A2');
    vSub.value = `Basis: Halliburton Red Book (bbl/ft = D² / 1029.4) · Target: ${volSummary.pbtdSource} (${Math.round(volSummary.bottomMdFt).toLocaleString()}' MD)${volSummary.effectiveBarrierTopFt !== null ? ` · Shallowest Barrier @ ${Math.round(volSummary.effectiveBarrierTopFt).toLocaleString()}' MD` : ''}`;
    vSub.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF334155' } };
    vSub.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    vSub.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    wsVol.getRow(4).height = 20;
    wsVol.mergeCells('A4:C4');
    wsVol.mergeCells('G4:I4');
    const sumHeaders: [number, number, string, ExcelJS.Alignment['horizontal']][] = [
      [1, 3, 'Fluid Region / Summary', 'left'],
      [4, 4, 'bbl', 'right'],
      [5, 5, 'm³', 'right'],
      [6, 6, 'gal', 'right'],
      [7, 9, 'Depth Interval / Engineering Notes', 'left'],
    ];
    sumHeaders.forEach(([c1, c2, lbl, align]) => {
      const cell = wsVol.getCell(4, c1);
      cell.value = lbl;
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
      cell.alignment = { vertical: 'middle', horizontal: align, indent: align === 'left' ? 1 : 0 };
      for (let c = c1; c <= c2; c++) wsVol.getCell(4, c).border = thinBorder;
    });

    const annNote =
      volSummary.packerDepthFt !== null
        ? `Above Packer @ ${Math.round(volSummary.packerDepthFt).toLocaleString()}': ${volSummary.annulusAbovePackerBbl.toFixed(2)} bbl · Below Packer: ${volSummary.annulusBelowPackerBbl.toFixed(2)} bbl`
        : 'Full Casing–Tubing Annulus (No Packer)';
    const summaryRows = [
      {
        label: 'Tubing Capacity',
        bbl: volSummary.tubingCapacityBbl,
        m3: volSummary.tubingCapacityM3,
        gal: volSummary.tubingCapacityGal,
        note: `0' → EOT ${Math.round(volSummary.eotFt).toLocaleString()}' MD`,
      },
      {
        label: 'Annular Volume',
        bbl: volSummary.annulusTotalBbl,
        m3: volSummary.annulusTotalM3,
        gal: volSummary.annulusTotalGal,
        note: annNote,
      },
      {
        label: `Below EOT → ${volSummary.bottomLabel}`,
        bbl: volSummary.belowEotCapacityBbl,
        m3: volSummary.belowEotCapacityM3,
        gal: volSummary.belowEotCapacityGal,
        note: `${Math.round(volSummary.eotFt).toLocaleString()}' → ${Math.round(volSummary.bottomMdFt).toLocaleString()}' MD`,
      },
      {
        label: 'Total Active Capacity (With String)',
        bbl: volSummary.totalActiveCapacityBbl,
        m3: volSummary.totalActiveCapacityM3,
        gal: volSummary.totalActiveCapacityGal,
        note: `0' → ${Math.round(volSummary.bottomMdFt).toLocaleString()}' MD`,
        highlight: true,
      },
      {
        label: 'Total Empty Hole Capacity (No String)',
        bbl: volSummary.totalEmptyCapacityBbl,
        m3: volSummary.totalEmptyCapacityM3,
        gal: volSummary.totalEmptyCapacityGal,
        note: `Steel Displacement: ${volSummary.steelDisplacementBbl.toFixed(2)} bbl (${volSummary.steelDisplacementM3.toFixed(2)} m³)`,
      },
    ];

    summaryRows.forEach((vr, idx) => {
      const r = 5 + idx;
      wsVol.getRow(r).height = vr.highlight ? 21 : 19;
      wsVol.mergeCells(r, 1, r, 3);
      wsVol.mergeCells(r, 7, r, 9);
      const fillArgb = vr.highlight ? 'FFF0FDFA' : idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';

      const lblCell = wsVol.getCell(r, 1);
      lblCell.value = vr.label;
      lblCell.font = {
        name: 'Calibri',
        size: 10,
        bold: Boolean(vr.highlight),
        color: { argb: vr.highlight ? 'FF0F766E' : 'FF0F172A' },
      };
      lblCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

      const bblCell = wsVol.getCell(r, 4);
      bblCell.value = Number(vr.bbl.toFixed(2));
      bblCell.numFmt = '#,##0.00';
      bblCell.font = {
        name: 'Consolas',
        size: 10,
        bold: Boolean(vr.highlight),
        color: { argb: vr.highlight ? 'FF0F766E' : 'FF0F172A' },
      };
      bblCell.alignment = { vertical: 'middle', horizontal: 'right' };

      const m3Cell = wsVol.getCell(r, 5);
      m3Cell.value = Number(vr.m3.toFixed(2));
      m3Cell.numFmt = '#,##0.00';
      m3Cell.font = { name: 'Consolas', size: 9.8, bold: Boolean(vr.highlight), color: { argb: 'FF334155' } };
      m3Cell.alignment = { vertical: 'middle', horizontal: 'right' };

      const galCell = wsVol.getCell(r, 6);
      galCell.value = Math.round(vr.gal);
      galCell.numFmt = '#,##0';
      galCell.font = { name: 'Consolas', size: 9.8, bold: Boolean(vr.highlight), color: { argb: 'FF334155' } };
      galCell.alignment = { vertical: 'middle', horizontal: 'right' };

      const noteCell = wsVol.getCell(r, 7);
      noteCell.value = vr.note;
      noteCell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF475569' } };
      noteCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

      for (let c = 1; c <= 9; c++) {
        const cell = wsVol.getCell(r, c);
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillArgb } };
        cell.border = idx === summaryRows.length - 1 ? mediumBottomBorder : thinBorder;
      }
    });

    if (volSummary.intervals.length > 0) {
      const ivHdrRow = 12;
      wsVol.getRow(ivHdrRow - 1).height = 20;
      wsVol.mergeCells(ivHdrRow - 1, 1, ivHdrRow - 1, 9);
      const ivTitle = wsVol.getCell(ivHdrRow - 1, 1);
      ivTitle.value = 'INTERVAL-BY-INTERVAL CAPACITY BREAKDOWN (SURFACE 0\' MD → TARGET BOTTOM)';
      ivTitle.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF0F172A' } };
      ivTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
      ivTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

      wsVol.getRow(ivHdrRow).height = 20;
      const ivCols: [string, ExcelJS.Alignment['horizontal']][] = [
        ['Depth Interval (ft MD)', 'left'],
        ['Length (ft)', 'right'],
        ['Outer Conduit', 'left'],
        ['Well ID (in)', 'right'],
        ['Inner String / Tool', 'left'],
        ['Pipe OD / ID (in)', 'center'],
        ['Tubing (bbl)', 'right'],
        ['Annulus (bbl)', 'right'],
        ['Below EOT / Active (bbl)', 'right'],
      ];
      ivCols.forEach(([lbl, align], idx) => {
        const cell = wsVol.getCell(ivHdrRow, idx + 1);
        cell.value = lbl;
        cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
        cell.alignment = { vertical: 'middle', horizontal: align, indent: align === 'left' ? 1 : 0 };
        cell.border = thinBorder;
      });

      volSummary.intervals.forEach((iv, idx) => {
        const r = ivHdrRow + 1 + idx;
        wsVol.getRow(r).height = 18;
        const fillArgb = idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';
        const vals: (string | number)[] = [
          `${Math.round(iv.fromMdFt).toLocaleString()}' – ${Math.round(iv.toMdFt).toLocaleString()}'`,
          Number(iv.lengthFt.toFixed(1)),
          iv.conduitLabel,
          Number(iv.wellIdIn.toFixed(3)),
          iv.hasString ? iv.stringLabel : 'Open / Below String',
          iv.hasString ? `${iv.pipeOdIn.toFixed(3)}" / ${iv.pipeIdIn.toFixed(3)}"` : '—',
          Number(iv.tubingVolBbl.toFixed(2)),
          Number(iv.annulusVolBbl.toFixed(2)),
          Number(iv.totalActiveVolBbl.toFixed(2)),
        ];
        vals.forEach((v, ci) => {
          const cell = wsVol.getCell(r, ci + 1);
          cell.value = v;
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillArgb } };
          cell.border = thinBorder;
          const isNum = typeof v === 'number';
          cell.font = { name: isNum || ci === 0 || ci === 5 ? 'Consolas' : 'Calibri', size: 9.5, color: { argb: 'FF0F172A' } };
          cell.alignment = {
            vertical: 'middle',
            horizontal: ci === 5 ? 'center' : isNum ? 'right' : 'left',
            indent: isNum || ci === 5 ? 0 : 1,
          };
          if (ci === 1) cell.numFmt = '#,##0.0';
          if (ci === 3) cell.numFmt = '0.000';
          if (ci >= 6) cell.numFmt = '#,##0.00';
        });
      });
    }
  }

  const sheet1Idx = workbook.worksheets.indexOf(ws) + 1;
  const liveSketchIdx = wsLiveSketch ? workbook.worksheets.indexOf(wsLiveSketch) + 1 : -1;
  const devSketchIdx = workbook.worksheets.indexOf(wsDevSketch) + 1;

  const rawBuffer = await workbook.xlsx.writeBuffer();

  // Inject Live Native Excel Scatter Charts into their exact resolved worksheet drawings
  const zip = await JSZip.loadAsync(rawBuffer);

  // Add chart XML parts + calibrated high-DPI wellbore architectural background PNG
  zip.file('xl/charts/chart1.xml', liveCharts.verticalChartXml);
  if (!hasExactDeviatedPng) {
    zip.file('xl/charts/chart2.xml', liveCharts.deviatedVsChartXml);
    zip.file('xl/charts/chart3.xml', liveCharts.deviatedPlanChartXml);
  }

  if (bgPngBytes) {
    zip.file('xl/media/wellbore_bg.png', bgPngBytes);
    zip.file(
      'xl/charts/_rels/chart1.xml.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/wellbore_bg.png"/>` +
        `</Relationships>`
    );
  }

  // Register chart content types in [Content_Types].xml
  const ctFile = zip.file('[Content_Types].xml');
  if (ctFile) {
    let ctXml = await ctFile.async('string');
    if (!ctXml.includes('Extension="png"')) {
      ctXml = ctXml.replace(
        '</Types>',
        '<Default Extension="png" ContentType="image/png"/></Types>'
      );
    }
    const overrides =
      `<Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>` +
      (!hasExactDeviatedPng
        ? `<Override PartName="/xl/charts/chart2.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>` +
          `<Override PartName="/xl/charts/chart3.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`
        : '');
    if (overrides) {
      zip.file('[Content_Types].xml', ctXml.replace('</Types>', `${overrides}</Types>`));
    }
  }

  // Inject Live Vertical Wellbore Chart (chart1.xml):
  //   - Into Sheet 2 ("Live Editable Sketch") when Sheet 1 displays the exact app PNG
  //   - Or into Sheet 1 ("Wellbore Sketch") fallback when no exact PNG was supplied
  const verticalChartTargetIdx = hasExactVerticalPng ? liveSketchIdx : sheet1Idx;
  const verticalDrawingInfo = await resolveWorksheetDrawingPaths(zip, verticalChartTargetIdx);
  if (verticalDrawingInfo) {
    const drawingFile = zip.file(verticalDrawingInfo.drawingPath);
    const drawingRelsFile = zip.file(verticalDrawingInfo.relsPath);
    if (drawingFile && drawingRelsFile) {
      const drawingXml = await drawingFile.async('string');
      const relsXml = await drawingRelsFile.async('string');
      const chart1Rid = 'rId10';
      const chart1Anchor = hasExactVerticalPng
        ? buildChartAnchorXml({
            rId: chart1Rid,
            frameId: 100,
            name: 'Live Depth-Linked Wellbore Chart',
            fromCol: 0,
            fromRow: 4,
            toCol: 8,
            toRow: 48,
          })
        : buildChartAnchorXml({
            rId: chart1Rid,
            frameId: 100,
            name: 'Live Wellbore Sketch Chart',
            fromCol: 0,
            fromRow: 7,
            toCol: 4,
            toRow: frameBottomRow,
          });
      zip.file(
        verticalDrawingInfo.drawingPath,
        drawingXml.replace('</xdr:wsDr>', `${chart1Anchor}</xdr:wsDr>`)
      );
      const chartRel = `<Relationship Id="${chart1Rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart1.xml"/>`;
      zip.file(
        verticalDrawingInfo.relsPath,
        relsXml.replace('</Relationships>', `${chartRel}</Relationships>`)
      );
    }
  }

  // Deviated Sketch Drawing: Live Deviated Charts when exact deviated PNG wasn't supplied
  if (!hasExactDeviatedPng) {
    const devDrawingInfo = await resolveWorksheetDrawingPaths(zip, devSketchIdx);
    if (devDrawingInfo) {
      const devDrawingFile = zip.file(devDrawingInfo.drawingPath);
      const drawing2RelsFile = zip.file(devDrawingInfo.relsPath);
      if (devDrawingFile && drawing2RelsFile) {
        const devDrawingXml = await devDrawingFile.async('string');
        const rels2Xml = await drawing2RelsFile.async('string');
        const chart2Anchor = buildChartAnchorXml({
          rId: 'rId10',
          frameId: 200,
          name: 'Live Vertical Section Profile',
          fromCol: 0,
          fromRow: 9,
          toCol: 8,
          toRow: 41,
        });
        const chart3Anchor = buildChartAnchorXml({
          rId: 'rId11',
          frameId: 201,
          name: 'Live Horizontal Plan View',
          fromCol: 8,
          fromRow: 9,
          toCol: 12,
          toRow: 41,
        });
        zip.file(
          devDrawingInfo.drawingPath,
          devDrawingXml.replace('</xdr:wsDr>', `${chart2Anchor}${chart3Anchor}</xdr:wsDr>`)
        );
        const devRels =
          `<Relationship Id="rId10" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart2.xml"/>` +
          `<Relationship Id="rId11" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart3.xml"/>`;
        zip.file(
          devDrawingInfo.relsPath,
          rels2Xml.replace('</Relationships>', `${devRels}</Relationships>`)
        );
      }
    }
  }

  return zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
}

export async function exportWellboreSketchExcel(
  model: ComputedCompletionModel,
  logoDataUrl: string | null,
  trajectory?: ComputedTrajectory,
  sketchOptions?: ExcelExportSketchOptions
): Promise<string> {
  const buffer = await buildWellboreWorkbookBuffer(
    model,
    logoDataUrl,
    trajectory,
    sketchOptions
  );
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const downloadUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = downloadUrl;
  const safeWell = (model.header.well || 'Well').replace(/[^A-Za-z0-9_-]+/g, '_');
  const isHdSketch = Boolean(
    sketchOptions?.exactVerticalSketchPng || sketchOptions?.exactDeviatedSketchPng
  );
  a.download = isHdSketch
    ? `Well_${safeWell}_HD_Presentation_Wellbore.xlsx`
    : `Well_${safeWell}_Classic_Editable_Wellbore.xlsx`;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return downloadUrl;
}

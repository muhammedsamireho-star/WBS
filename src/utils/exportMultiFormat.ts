import { jsPDF } from 'jspdf';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import {
  ComputedCompletionModel,
  getPerfStatusPalette,
  isItemOnSidetrack,
} from '../types/completionState';
import {
  resolvePackerOperationalInfo,
  resolveToolDriftIdIn,
} from '../data/oilfieldCatalog';
import { ComputedTrajectory } from './directionalSurvey';
import { computeWellboreVolumes } from './wellboreVolumeEngine';

export interface RasterizedImage {
  dataUrl: string;
  bytes: Uint8Array;
  width: number;
  height: number;
}

function triggerBlobDownload(blob: Blob, filename: string): string {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return url;
}

export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  const binStr = atob(base64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return bytes;
}

export function serializeSvgElement(
  svg: SVGSVGElement,
  fallbackW = 1120,
  fallbackH = 1560
): { svgText: string; width: number; height: number } {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const vb = svg.getAttribute('viewBox')?.trim().split(/\s+/).map(Number);
  const width =
    vb && vb.length === 4 && Number.isFinite(vb[2]) && vb[2] > 0
      ? vb[2]
      : Number(svg.getAttribute('width')) || fallbackW;
  const height =
    vb && vb.length === 4 && Number.isFinite(vb[3]) && vb[3] > 0
      ? vb[3]
      : Number(svg.getAttribute('height')) || fallbackH;

  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));

  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = `
    .font-display { font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    .font-sans { font-family: "DM Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    .font-mono { font-family: "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace; }
  `;
  clone.insertBefore(style, clone.firstChild);

  const svgText = new XMLSerializer().serializeToString(clone);
  return { svgText, width, height };
}

function clampCanvasScale(width: number, height: number, requestedScale: number): number {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const MAX_DIM = 16384;
  const MAX_PIXELS = 15_500_000; // Safe margin below iOS Safari's ~16.7M canvas pixel ceiling
  const maxByDim = Math.min(MAX_DIM / safeW, MAX_DIM / safeH);
  const maxByArea = Math.sqrt(MAX_PIXELS / (safeW * safeH));
  return Math.max(0.5, Math.min(requestedScale, maxByDim, maxByArea));
}

export async function renderSvgElementToImage(
  svg: SVGSVGElement,
  scale = 2.5,
  mimeType: 'image/png' | 'image/jpeg' = 'image/png',
  quality = 0.96
): Promise<RasterizedImage> {
  const { svgText, width, height } = serializeSvgElement(svg);
  const safeScale = clampCanvasScale(width, height, scale);
  const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  return new Promise<RasterizedImage>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width * safeScale));
        canvas.height = Math.max(1, Math.round(height * safeScale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Canvas 2D context unavailable'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(safeScale, safeScale);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL(mimeType, quality);
        const bytes = dataUrlToBytes(dataUrl);
        URL.revokeObjectURL(url);
        resolve({ dataUrl, bytes, width, height });
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

/**
 * Renders a cropped sub-region of an SVG element (e.g. the exact left wellbore
 * sketch panel) into a crisp high-DPI PNG byte array while keeping the exact
 * app typography, colors, icons, leader lines, and geometry intact.
 */
export async function renderSvgRegionToPngBytes(
  svg: SVGSVGElement,
  region: { x: number; y: number; width: number; height: number },
  scale = 3
): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const w = Math.max(1, Math.round(region.width));
  const h = Math.max(1, Math.round(region.height));

  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('viewBox', `${region.x} ${region.y} ${region.width} ${region.height}`);
  clone.setAttribute('width', String(w));
  clone.setAttribute('height', String(h));

  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = `
    .font-display { font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    .font-sans { font-family: "DM Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    .font-mono { font-family: "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace; }
  `;
  clone.insertBefore(style, clone.firstChild);

  const svgText = new XMLSerializer().serializeToString(clone);
  const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const safeScale = clampCanvasScale(w, h, scale);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * safeScale));
        canvas.height = Math.max(1, Math.round(h * safeScale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Canvas 2D context unavailable'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(safeScale, safeScale);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/png', 1.0);
        const bytes = dataUrlToBytes(dataUrl);
        URL.revokeObjectURL(url);
        resolve({ bytes, width: canvas.width, height: canvas.height });
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

/**
 * Export active Wellbore Schematic as HD PNG (300 DPI), JPG, or Vector SVG.
 */
export async function exportWellboreImage(
  svg: SVGSVGElement,
  wellName: string,
  viewLabel: string,
  format: 'png' | 'jpg' | 'svg'
): Promise<string> {
  const safeWell = wellName.replace(/[^A-Za-z0-9_-]+/g, '_');
  const safeView = viewLabel.replace(/[^A-Za-z0-9_-]+/g, '_');

  if (format === 'svg') {
    const { svgText } = serializeSvgElement(svg);
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    return triggerBlobDownload(blob, `Well_${safeWell}_${safeView}.svg`);
  }

  const mime = format === 'jpg' ? 'image/jpeg' : 'image/png';
  const raster = await renderSvgElementToImage(svg, 3, mime, 0.96);
  const blob = new Blob([new Uint8Array(raster.bytes)], { type: mime });
  return triggerBlobDownload(
    blob,
    `Well_${safeWell}_${safeView}_300DPI.${format}`
  );
}

// ============================================================================
// PDF EXPORTER (jsPDF — Page 1 HD Schematic Plate + Page 2 Vector Engineering Dossier)
// ============================================================================

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').padEnd(6, '0').slice(0, 6);
  return [
    parseInt(clean.slice(0, 2), 16) || 15,
    parseInt(clean.slice(2, 4), 16) || 23,
    parseInt(clean.slice(4, 6), 16) || 42,
  ];
}

export function buildWellborePdfDocument(
  model: ComputedCompletionModel,
  trajectory: ComputedTrajectory,
  sketchImage: RasterizedImage | null,
  logoDataUrl: string | null,
  viewMode: 'vertical' | 'deviated_a4' | 'deviated'
): jsPDF {
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = pdf.internal.pageSize.getWidth(); // 210mm
  const pageH = pdf.internal.pageSize.getHeight(); // 297mm

  // ---- PAGE 1: High-Resolution Wellbore Sketch Plate ----
  if (sketchImage) {
    if (viewMode === 'vertical' || viewMode === 'deviated_a4') {
      // A4 plate fits full page with crisp 6mm margin
      const margin = 6;
      const availW = pageW - margin * 2;
      const availH = pageH - margin * 2 - 4;
      const ratio = sketchImage.width / sketchImage.height;
      let drawW = availW;
      let drawH = drawW / ratio;
      if (drawH > availH) {
        drawH = availH;
        drawW = drawH * ratio;
      }
      const x = (pageW - drawW) / 2;
      const y = margin;
      pdf.addImage(sketchImage.dataUrl, 'PNG', x, y, drawW, drawH, undefined, 'FAST');
    } else {
      // Deviated view banner + fitted schematic
      pdf.setFillColor(15, 23, 42);
      pdf.rect(0, 0, pageW, 20, 'F');
      pdf.setTextColor(255, 255, 255);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(13);
      const companyUpper = (model.header.company?.trim() || 'EL HAMRA OIL COMPANY').toUpperCase();
      pdf.text(`${companyUpper}  |  WELL ${model.header.well} DEVIATED TRAJECTORY`, 10, 9.5);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.5);
      pdf.setTextColor(203, 213, 225);
      pdf.text(
        `Field: ${model.header.field}  ·  Rig: ${model.header.rig}  ·  TD: ${model.header.tdMdFt.toLocaleString()}' MD / ${Math.round(trajectory.tdTvdFt).toLocaleString()}' TVD  ·  Max Inc: ${trajectory.maxIncDeg.toFixed(1)}°  ·  Lift: ${model.activeLiftType}`,
        10,
        15.5
      );
      if (logoDataUrl) {
        try {
          pdf.addImage(logoDataUrl, 'PNG', pageW - 22, 2, 14, 16);
        } catch {
          // ignore logo failure
        }
      }

      const margin = 8;
      const availW = pageW - margin * 2;
      const availH = pageH - 36;
      const ratio = sketchImage.width / sketchImage.height;
      let drawW = availW;
      let drawH = drawW / ratio;
      if (drawH > availH) {
        drawH = availH;
        drawW = drawH * ratio;
      }
      pdf.addImage(
        sketchImage.dataUrl,
        'PNG',
        (pageW - drawW) / 2,
        24,
        drawW,
        drawH,
        undefined,
        'FAST'
      );
    }

    pdf.addPage();
  }

  // ---- PAGE 2: Structured Vector Completion, Plugs & Deviation Survey Report ----
  let y = 12;
  const marginX = 10;
  const contentW = pageW - marginX * 2;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - 14) {
      pdf.addPage();
      y = 14;
    }
  };

  // Top Header Strip
  pdf.setFillColor(12, 74, 46); // Brand Deep Header Strip
  pdf.rect(marginX, y, contentW, 14, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11.5);
  const wellDisplay = model.header.well?.trim() || 'UNTITLED';
  pdf.text(
    `WELL ${wellDisplay} — COMPLETION & DIRECTIONAL ENGINEERING REPORT`,
    marginX + 4,
    y + 6.2
  );
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(209, 250, 229);
  const coordPart =
    model.header.latitude || model.header.longitude
      ? ` · Lat ${model.header.latitude || '—'} / Long ${model.header.longitude || '—'}`
      : '';
  const companyDisplay = model.header.company?.trim() || 'El Hamra Oil Company';
  const headerSubParts = [
    companyDisplay,
    model.header.field?.trim() || null,
    model.header.rig?.trim() ? `Rig ${model.header.rig.trim()}` : null,
    `Lift: ${model.activeLiftType}`,
  ].filter(Boolean);
  pdf.text(
    `${headerSubParts.join(' · ')}${coordPart}`,
    marginX + 4,
    y + 11.2
  );
  if (logoDataUrl) {
    try {
      pdf.addImage(logoDataUrl, 'PNG', pageW - marginX - 13, y + 1, 10.5, 12);
    } catch {
      // ignore
    }
  }
  y += 18;

  // KPI Strip (4 boxes)
  const kpis = [
    ['TD (MD / TVD)', `${model.header.tdMdFt.toLocaleString()}' / ${model.header.tdTvdFt.toLocaleString()}'`],
    ['KB / GL / RKB', `${model.header.kbFt}' / ${model.header.glFt}' / ${model.header.rkbFt}'`],
    ['End of Tubing (EOT)', `${model.eotFt.toLocaleString()}' MD`],
    ['Max Inc / Max DLS', `${trajectory.maxIncDeg.toFixed(1)}° / ${trajectory.maxDlsDegPer100Ft.toFixed(2)}°/100'`],
  ];
  const boxW = contentW / 4;
  kpis.forEach(([label, val], idx) => {
    const bx = marginX + idx * boxW;
    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(203, 213, 225);
    pdf.rect(bx, y, boxW - 1.5, 12, 'FD');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.8);
    pdf.setTextColor(100, 116, 139);
    pdf.text(label.toUpperCase(), bx + 2.5, y + 4.3);
    pdf.setFont('courier', 'bold');
    pdf.setFontSize(8.8);
    pdf.setTextColor(15, 23, 42);
    pdf.text(val, bx + 2.5, y + 9.6);
  });
  y += 16;

  const drawSectionTitle = (title: string) => {
    ensureSpace(16);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text(title, marginX, y);
    pdf.setDrawColor(12, 74, 46);
    pdf.setLineWidth(0.4);
    pdf.line(marginX, y + 1.4, marginX + contentW, y + 1.4);
    y += 4;
  };

  const drawTable = (
    headers: string[],
    colWidths: number[],
    rows: {
      cells: string[];
      fillRgb?: [number, number, number];
      textRgb?: [number, number, number];
      accentHex?: string;
      bold?: boolean;
      strike?: boolean;
    }[]
  ) => {
    const rowH = 5.6;
    ensureSpace(rowH * 2);

    // Header Row
    pdf.setFillColor(15, 23, 42);
    pdf.rect(marginX, y, contentW, rowH, 'F');
    pdf.setTextColor(255, 255, 255);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.2);
    let cx = marginX;
    headers.forEach((h, i) => {
      pdf.text(h, cx + 1.8, y + 3.8);
      cx += colWidths[i];
    });
    y += rowH;

    // Data Rows
    rows.forEach((row, rIdx) => {
      ensureSpace(rowH + 1);
      const fill = row.fillRgb ?? (rIdx % 2 === 0 ? [255, 255, 255] : [248, 250, 252]);
      pdf.setFillColor(fill[0], fill[1], fill[2]);
      pdf.setDrawColor(226, 232, 240);
      pdf.setLineWidth(0.2);
      pdf.rect(marginX, y, contentW, rowH, 'FD');

      if (row.accentHex) {
        const [r, g, b] = hexToRgbTuple(row.accentHex);
        pdf.setFillColor(r, g, b);
        pdf.rect(marginX, y, 1.8, rowH, 'F');
      }

      const txt = row.textRgb ?? [15, 23, 42];
      pdf.setTextColor(txt[0], txt[1], txt[2]);
      pdf.setFont('helvetica', row.bold ? 'bold' : 'normal');
      pdf.setFontSize(7.2);

      let rx = marginX;
      row.cells.forEach((cellText, cIdx) => {
        const maxChars = Math.max(6, Math.floor(colWidths[cIdx] / 1.45));
        const clipped =
          cellText.length > maxChars ? `${cellText.slice(0, maxChars - 1)}…` : cellText;
        pdf.text(clipped, rx + (cIdx === 0 && row.accentHex ? 3 : 1.8), y + 3.8);
        if (row.strike && cIdx === 1) {
          const tw = Math.min(pdf.getTextWidth(clipped), colWidths[cIdx] - 3);
          pdf.setDrawColor(txt[0], txt[1], txt[2]);
          pdf.line(rx + 1.8, y + 3.1, rx + 1.8 + tw, y + 3.1);
        }
        rx += colWidths[cIdx];
      });
      y += rowH;
    });
    y += 4;
  };

  // Table 1: Tubing & Artificial Lift
  drawSectionTitle('1. Tubing, Artificial Lift & Downhole Completion String');
  drawTable(
    ['#', 'Component Description', 'Jts', 'ID (in)', 'Drift', 'OD (in)', 'Len (ft)', 'Top (MD)', 'Bot (MD)'],
    [9, 66, 11, 16, 16, 16, 18, 19, 19],
    [
      ...model.tubing.map((t) => {
        const pInfo = resolvePackerOperationalInfo(t);
        const baseDesc =
          t.kind === 'ssd'
            ? `${t.description} [${t.valveState === 'open' ? 'OPEN' : 'SHUT'}]`
            : t.description;
        return {
          cells: [
            t.itemNo,
            pInfo ? `${baseDesc} [${pInfo.profileLabel}]` : baseDesc,
            t.joints,
            t.minId,
            resolveToolDriftIdIn(t),
            t.maxOd,
            t.lengthFt.toLocaleString(),
            t.topDepthFt.toLocaleString(),
            t.bottomDepthFt.toLocaleString(),
          ],
          accentHex: t.colorHex,
        };
      }),
      {
        cells: [
          '',
          'End of Tubing (EOT) / Bottom of Completion String',
          '',
          '',
          '',
          '',
          model.eotFt.toLocaleString(),
          '',
          `${model.eotFt.toLocaleString()}'`,
        ],
        fillRgb: [239, 246, 255],
        textRgb: [29, 78, 216],
        bold: true,
      },
    ]
  );

  // Dedicated Packer & Anchor Set / Release Specifications (Structured Executive Table)
  const pdfPackerSpecs = model.tubing
    .map((t) => ({ row: t, info: resolvePackerOperationalInfo(t) }))
    .filter(
      (x): x is { row: (typeof model.tubing)[number]; info: NonNullable<ReturnType<typeof resolvePackerOperationalInfo>> } =>
        x.info !== null
    );
  if (pdfPackerSpecs.length > 0) {
    drawSectionTitle('Packer & Anchor Set / Release Specifications');
    pdfPackerSpecs.forEach(({ row, info }) => {
      const safe = (s: string) => s.replace(/[\u2013\u2014]/g, '-').replace(/·/g, '|');
      drawTable(
        [safe(info.specTitle), `Top ${row.topDepthFt.toLocaleString()}' MD · Drift ${info.driftIdIn}"`],
        [136, 54],
        [
          {
            cells: [
              safe(`${info.vendor} | ${info.code} | ${info.profileLabel}`),
              'Dimension / Length',
            ],
            fillRgb: [241, 245, 249],
            bold: true,
          },
          ...info.dimensionRows.map((dim, dIdx) => ({
            cells: [
              dim.label.replace(/:$/, '').trim(),
              dim.displayText,
            ],
            fillRgb: (dIdx % 2 === 0 ? [255, 255, 255] : [248, 250, 252]) as [number, number, number],
          })),
          {
            cells: [safe(info.formattedSetLine), `SETTING | ${info.apiSpec}`],
            fillRgb: [236, 253, 245],
            bold: true,
          },
          {
            cells: [safe(info.formattedReleaseLine), `RELEASE | ${info.validationGrade}`],
            fillRgb: [255, 251, 235],
            bold: true,
          },
        ]
      );
    });
  }

  // Table 2: Casing Architecture
  drawSectionTitle('2. Casing Architecture');
  drawTable(
    ['Size', 'Casing Section & Drift ID', 'Wt (ppf)', 'Grade', 'Shoe (ft MD)', 'Top'],
    [20, 86, 18, 18, 26, 22],
    model.casings.map((c) => ({
      cells: [
        c.size,
        c.driftIdIn && c.driftIdIn !== '—'
          ? `${c.sectionLabel} (Drift ${c.driftIdIn})`
          : c.sectionLabel,
        String(c.weightPpf),
        c.grade,
        `${c.shoeDepthFt.toLocaleString()}'`,
        c.top,
      ],
      accentHex: c.colorHex,
    }))
  );

  // Table 3: Perforations (Green / Slate Gray / Cemented / Amber)
  const pdfStLabel = model.sidetrack?.label || 'ST-1';
  drawSectionTitle('3. Perforation Intervals (Producing / Isolated / Cemented / Proposed)');
  drawTable(
    ['Zone', 'Formation / Interval', 'From (MD)', 'To (MD)', 'Len (ft)', 'Status'],
    [16, 74, 24, 24, 22, 30],
    model.perforations.map((p) => {
      const pal = getPerfStatusPalette(p.status);
      const stPrefix = isItemOnSidetrack(p.branch, model.sidetrack) ? `[${pdfStLabel}] ` : '';
      return {
        cells: [
          `Zone ${p.code}`,
          `${stPrefix}${p.zone}`,
          `${p.fromFt.toLocaleString()}'`,
          `${p.toFt.toLocaleString()}'`,
          `${p.intervalFt}'`,
          pal.badgeText,
        ],
        fillRgb: hexToRgbTuple(pal.bandFillHex),
        textRgb: hexToRgbTuple(pal.darkTextHex),
        accentHex: pal.primaryHex,
        bold: p.status === 'Producing',
      };
    })
  );

  // Table 4: Barriers & Plugs
  if (model.barriers.length > 0) {
    drawSectionTitle('4. Downhole Barriers & Plugs');
    drawTable(
      ['Type', 'Barrier / Plug Label', 'Top (MD)', 'Bottom (MD)', 'Len / Cap', 'Notes'],
      [30, 52, 22, 24, 22, 40],
      model.barriers.map((b) => {
        const stPrefix = isItemOnSidetrack(b.branch, model.sidetrack) ? `[${pdfStLabel}] ` : '';
        return {
          cells: [
            b.kind.replace('_', ' ').toUpperCase(),
            `${stPrefix}${b.label}`,
            `${b.topDepthFt.toLocaleString()}'`,
            `${b.bottomDepthFt.toLocaleString()}'`,
            b.cementCapFt ? `+${b.cementCapFt}' cmt` : `${b.lengthFt}'`,
            b.notes || '—',
          ],
          accentHex: b.colorHex,
        };
      })
    );
  }

  // WellCraft Executive Pump Specifications Table
  if (model.pumpSpecs && model.pumpSpecs.enabled && model.pumpSpecs.rows.length > 0) {
    ensureSpace(22);
    const hdrHex = (model.pumpSpecs.headerBgHex || '0F172A').replace('#', '').toUpperCase();
    const isLight = hdrHex === 'FEF08A' || hdrHex === 'FFFF00' || hdrHex === 'FDE047' || hdrHex === 'E2E8F0';
    const hdrRgb = hexToRgbTuple(hdrHex);
    pdf.setFillColor(hdrRgb[0], hdrRgb[1], hdrRgb[2]);
    pdf.rect(marginX, y, contentW, 7.5, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.8);
    if (isLight) {
      pdf.setTextColor(15, 23, 42);
    } else {
      pdf.setTextColor(255, 255, 255);
    }
    pdf.text(model.pumpSpecs.title, marginX + 3, y + 5);
    if (model.pumpSpecs.sideNote) {
      pdf.setFontSize(8);
      if (isLight) {
        pdf.setTextColor(15, 23, 42);
      } else {
        pdf.setTextColor(167, 243, 208);
      }
      pdf.text(model.pumpSpecs.sideNote, marginX + contentW - 3, y + 5, { align: 'right' });
    }
    y += 7.5;
    drawTable(
      ['#', 'Component Specification (Top to Bottom)', 'Length (ft)', 'Status'],
      [10, 128, 24, 28],
      [
        ...model.pumpSpecs.rows.map((pr, i) => {
          const hl = (pr.highlightHex || '').replace('#', '').toUpperCase();
          const normHl = hl === '92D050' ? 'ECFDF5' : hl;
          return {
            cells: [String(i + 1), pr.item, pr.lengthFt.toFixed(2), pr.tag || '—'],
            fillRgb: normHl ? hexToRgbTuple(normHl) : undefined,
            accentHex: normHl ? '059669' : undefined,
            bold: Boolean(normHl),
          };
        }),
        {
          cells: ['', 'Total Pump Assembly Length (Top to Bottom)', `${model.pumpSpecsTotalFt.toFixed(2)} ft`, `${model.pumpSpecs.rows.length} items`],
          fillRgb: [241, 245, 249] as [number, number, number],
          textRgb: [29, 78, 216] as [number, number, number],
          bold: true,
        },
      ]
    );
  }

  // Compact Halliburton 1029.4 Wellbore Capacity & Volumes Summary (Surface -> PBTD)
  const pdfVol = computeWellboreVolumes(model, 'pbtd');
  if (pdfVol.bottomMdFt > 0) {
    drawSectionTitle(
      `Wellbore Capacity & Volumes — 0' → ${pdfVol.bottomLabel} (${Math.round(pdfVol.bottomMdFt).toLocaleString()}' MD · Halliburton 1029.4)`
    );
    const annDetail =
      pdfVol.packerDepthFt !== null
        ? `Above Pkr (${Math.round(pdfVol.packerDepthFt).toLocaleString()}'): ${pdfVol.annulusAbovePackerBbl.toFixed(1)} · Below: ${pdfVol.annulusBelowPackerBbl.toFixed(1)} bbl`
        : 'Full Casing–Tubing Annulus';
    drawTable(
      ['Fluid Region / Basis', 'bbl', 'm³', 'gal', 'Depth / Notes'],
      [62, 24, 22, 26, 56],
      [
        {
          cells: [
            'Tubing Capacity',
            pdfVol.tubingCapacityBbl.toFixed(2),
            pdfVol.tubingCapacityM3.toFixed(2),
            Math.round(pdfVol.tubingCapacityGal).toLocaleString(),
            `0' → EOT ${Math.round(pdfVol.eotFt).toLocaleString()}' MD`,
          ],
        },
        {
          cells: [
            'Annular Volume',
            pdfVol.annulusTotalBbl.toFixed(2),
            pdfVol.annulusTotalM3.toFixed(2),
            Math.round(pdfVol.annulusTotalGal).toLocaleString(),
            annDetail,
          ],
        },
        {
          cells: [
            `Below EOT → ${pdfVol.bottomLabel}`,
            pdfVol.belowEotCapacityBbl.toFixed(2),
            pdfVol.belowEotCapacityM3.toFixed(2),
            Math.round(pdfVol.belowEotCapacityGal).toLocaleString(),
            `${Math.round(pdfVol.eotFt).toLocaleString()}' → ${Math.round(pdfVol.bottomMdFt).toLocaleString()}' MD`,
          ],
        },
        {
          cells: [
            'Total Active Capacity (With String)',
            pdfVol.totalActiveCapacityBbl.toFixed(2),
            pdfVol.totalActiveCapacityM3.toFixed(2),
            Math.round(pdfVol.totalActiveCapacityGal).toLocaleString(),
            pdfVol.effectiveBarrierTopFt !== null
              ? `Barrier @ ${Math.round(pdfVol.effectiveBarrierTopFt).toLocaleString()}' MD`
              : `0' → ${Math.round(pdfVol.bottomMdFt).toLocaleString()}' MD`,
          ],
          fillRgb: [240, 253, 250] as [number, number, number],
          textRgb: [15, 118, 110] as [number, number, number],
          accentHex: '0F766E',
          bold: true,
        },
        {
          cells: [
            'Total Empty Hole (Without String)',
            pdfVol.totalEmptyCapacityBbl.toFixed(2),
            pdfVol.totalEmptyCapacityM3.toFixed(2),
            Math.round(pdfVol.totalEmptyCapacityGal).toLocaleString(),
            `Steel Disp: ${pdfVol.steelDisplacementBbl.toFixed(2)} bbl (${pdfVol.steelDisplacementM3.toFixed(2)} m³)`,
          ],
          fillRgb: [248, 250, 252] as [number, number, number],
        },
      ]
    );
  }

  // Table 5: Deviation Survey (Minimum Curvature)
  if (trajectory.stations.length > 0) {
    drawSectionTitle(
      `5. Deviation Survey — Minimum Curvature (VS Azi ${trajectory.vsAzimuthDeg.toFixed(1)}° · KOP ${
        trajectory.kopMdFt !== null ? `${trajectory.kopMdFt.toLocaleString()}'` : 'Vertical'
      })`
    );
    drawTable(
      ['MD (ft)', 'INC (°)', 'AZI (°)', 'TVD (ft)', 'N/S (ft)', 'E/W (ft)', 'VS (ft)', 'DLS (°/100\')'],
      [24, 20, 20, 26, 25, 25, 25, 25],
      trajectory.stations.map((st) => ({
        cells: [
          st.mdFt.toLocaleString(undefined, { maximumFractionDigits: 1 }),
          st.incDeg.toFixed(2),
          st.aziDeg.toFixed(1),
          st.tvdFt.toLocaleString(undefined, { maximumFractionDigits: 1 }),
          st.northFt.toFixed(1),
          st.eastFt.toFixed(1),
          st.vsFt.toFixed(1),
          st.dlsDegPer100Ft.toFixed(2),
        ],
      }))
    );
  }

  // Engineering Approval & Revision Sign-Off Block (PDF)
  if (
    model.header.preparedBy?.trim() ||
    model.header.reviewedBy?.trim() ||
    model.header.approvedBy?.trim() ||
    model.header.revision?.trim()
  ) {
    drawSectionTitle('Engineering Approval & Document Control');
    drawTable(
      ['Prepared By', 'Reviewed By', 'Approved By', 'Revision'],
      [52, 52, 54, 32],
      [
        {
          cells: [
            model.header.preparedBy?.trim() || '—',
            model.header.reviewedBy?.trim() || '—',
            model.header.approvedBy?.trim() || '—',
            model.header.revision?.trim() || 'Rev. 0',
          ],
          fillRgb: [248, 250, 252],
          bold: true,
        },
      ]
    );
  }

  // Page numbers
  const pageCount = pdf.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    pdf.setPage(p);
    pdf.setFontSize(7.2);
    pdf.setTextColor(100, 116, 139);
    const footerParts = [
      companyDisplay,
      model.header.well?.trim() ? `Well ${model.header.well.trim()}` : null,
      companyDisplay !== 'WellCraft' ? 'WellCraft' : null,
      `Page ${p} of ${pageCount}`,
    ].filter(Boolean);
    pdf.text(
      footerParts.join(' · '),
      pageW / 2,
      pageH - 4,
      { align: 'center' }
    );
  }

  return pdf;
}

export async function exportWellborePdf(
  model: ComputedCompletionModel,
  trajectory: ComputedTrajectory,
  svg: SVGSVGElement | null,
  logoDataUrl: string | null,
  viewMode: 'vertical' | 'deviated_a4' | 'deviated'
): Promise<string> {
  const sketchImg = svg ? await renderSvgElementToImage(svg, 2.5, 'image/png') : null;
  const pdf = buildWellborePdfDocument(model, trajectory, sketchImg, logoDataUrl, viewMode);
  const blob = pdf.output('blob');
  const safeWell = model.header.well.replace(/[^A-Za-z0-9_-]+/g, '_');
  return triggerBlobDownload(blob, `Well_${safeWell}_Engineering_Report.pdf`);
}

// ============================================================================
// MICROSOFT WORD (.DOCX) EXPORTER — Native Editable OOXML Word Document
// ============================================================================

const THIN_WORD_BORDER = {
  style: BorderStyle.SINGLE,
  size: 4,
  color: 'CBD5E1',
};

const WORD_CELL_BORDERS = {
  top: THIN_WORD_BORDER,
  bottom: THIN_WORD_BORDER,
  left: THIN_WORD_BORDER,
  right: THIN_WORD_BORDER,
};

function makeWordCell(
  text: string,
  opts?: {
    bold?: boolean;
    color?: string;
    fill?: string;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    strike?: boolean;
    fontSize?: number;
    accentLeftHex?: string;
  }
): TableCell {
  return new TableCell({
    verticalAlign: VerticalAlign.CENTER,
    shading: opts?.fill
      ? { type: ShadingType.CLEAR, color: 'auto', fill: opts.fill.replace('#', '') }
      : undefined,
    borders: opts?.accentLeftHex
      ? {
          ...WORD_CELL_BORDERS,
          left: {
            style: BorderStyle.SINGLE,
            size: 18,
            color: opts.accentLeftHex.replace('#', ''),
          },
        }
      : WORD_CELL_BORDERS,
    margins: { top: 65, bottom: 65, left: 100, right: 100 },
    children: [
      new Paragraph({
        alignment: opts?.align ?? AlignmentType.LEFT,
        spacing: { before: 0, after: 0 },
        children: [
          new TextRun({
            text,
            bold: opts?.bold ?? false,
            strike: opts?.strike ?? false,
            color: (opts?.color ?? '0F172A').replace('#', ''),
            size: opts?.fontSize ?? 17, // 8.5pt
            font: 'Calibri',
          }),
        ],
      }),
    ],
  });
}

function makeWordHeaderRow(headers: string[]): TableRow {
  return new TableRow({
    tableHeader: true,
    children: headers.map((h) =>
      makeWordCell(h, {
        bold: true,
        color: 'FFFFFF',
        fill: '0F172A',
        fontSize: 17,
      })
    ),
  });
}

function makeSectionHeading(title: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 220, after: 90 },
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 8, color: '0C4A2E' },
    },
    children: [
      new TextRun({
        text: title,
        bold: true,
        color: '0C4A2E',
        size: 22, // 11pt
        font: 'Calibri',
      }),
    ],
  });
}

export function buildWellboreWordDocument(
  model: ComputedCompletionModel,
  trajectory: ComputedTrajectory,
  sketchImage: RasterizedImage | null,
  logoBytes: Uint8Array | null,
  viewMode: 'vertical' | 'deviated_a4' | 'deviated'
): Document {
  const children: (Paragraph | Table)[] = [];

  // Banner Header Table
  const bannerCells: TableCell[] = [
    new TableCell({
      verticalAlign: VerticalAlign.CENTER,
      shading: { type: ShadingType.CLEAR, color: 'auto', fill: '0C4A2E' },
      margins: { top: 140, bottom: 140, left: 180, right: 140 },
      borders: {
        top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      },
      children: [
        new Paragraph({
          spacing: { before: 0, after: 40 },
          children: [
            new TextRun({
              text: `${(model.header.company?.trim() || 'EL HAMRA OIL COMPANY').toUpperCase()}  —  ${(model.header.title?.trim() || 'PROPOSED WELLBORE SKETCH').toUpperCase()}`,
              bold: true,
              color: 'FFFFFF',
              size: 26,
              font: 'Calibri',
            }),
          ],
        }),
        new Paragraph({
          spacing: { before: 0, after: 0 },
          children: [
            new TextRun({
              text: `Well: ${model.header.well}  ·  Field: ${model.header.field}  ·  Rig: ${model.header.rig}  ·  Lift: ${model.activeLiftType}  ·  Date: ${model.header.date}`,
              color: 'D1FAE5',
              size: 18,
              font: 'Calibri',
            }),
          ],
        }),
      ],
    }),
  ];

  if (logoBytes) {
    bannerCells.push(
      new TableCell({
        width: { size: 1200, type: WidthType.DXA },
        verticalAlign: VerticalAlign.CENTER,
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'FFFFFF' },
        borders: WORD_CELL_BORDERS,
        margins: { top: 60, bottom: 60, left: 60, right: 60 },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new ImageRun({
                data: logoBytes,
                transformation: { width: 52, height: 60 },
                type: 'png',
              }),
            ],
          }),
        ],
      })
    );
  }

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [new TableRow({ children: bannerCells })],
    })
  );

  // Embedded High-Resolution Sketch Image (Page 1)
  if (sketchImage) {
    const maxW = 620;
    const maxH = 640;
    const ratio = sketchImage.width / sketchImage.height;
    let imgW = maxW;
    let imgH = Math.round(imgW / ratio);
    if (imgH > maxH) {
      imgH = maxH;
      imgW = Math.round(imgH * ratio);
    }

    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 140, after: 60 },
        children: [
          new ImageRun({
            data: sketchImage.bytes,
            transformation: { width: imgW, height: imgH },
            type: 'png',
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 120 },
        children: [
          new TextRun({
            text:
              viewMode === 'vertical'
                ? `Figure 1 — Well ${model.header.well} 1:1 Scaled Vertical Completion Schematic (TD ${model.header.tdMdFt.toLocaleString()}' MD / ${model.header.tdTvdFt.toLocaleString()}' TVD)`
                : viewMode === 'deviated_a4'
                ? `Figure 1 — Well ${model.header.well} 1:1 True-Aspect Deviated A4 Completion Schematic (Max Inc ${trajectory.maxIncDeg.toFixed(1)}° · TD ${model.header.tdMdFt.toLocaleString()}' MD / ${model.header.tdTvdFt.toLocaleString()}' TVD)`
                : `Figure 1 — Well ${model.header.well} Minimum Curvature Deviated Wellbore Trajectory (Max Inc ${trajectory.maxIncDeg.toFixed(1)}°)`,
            italics: true,
            color: '475569',
            size: 16,
            font: 'Calibri',
          }),
        ],
      }),
      new Paragraph({ children: [new PageBreak()] })
    );
  }

  // Well Reference Summary Table
  children.push(makeSectionHeading('Well Reference & Telemetry Summary'));
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeWordCell('Well Name', { bold: true, fill: 'F1F5F9' }),
            makeWordCell(
              model.header.wellAlt
                ? `${model.header.well} (${model.header.wellAlt})`
                : model.header.well,
              { bold: true }
            ),
            makeWordCell('Field / Rig', { bold: true, fill: 'F1F5F9' }),
            makeWordCell(`${model.header.field} · ${model.header.rig}`),
          ],
        }),
        new TableRow({
          children: [
            makeWordCell('TD (MD / TVD)', { bold: true, fill: 'F1F5F9' }),
            makeWordCell(
              `${model.header.tdMdFt.toLocaleString()}' MD / ${model.header.tdTvdFt.toLocaleString()}' TVD`
            ),
            makeWordCell('KB / GL / RKB', { bold: true, fill: 'F1F5F9' }),
            makeWordCell(
              `${model.header.kbFt}' / ${model.header.glFt}' / ${model.header.rkbFt}'`
            ),
          ],
        }),
        new TableRow({
          children: [
            makeWordCell('End of Tubing (EOT)', { bold: true, fill: 'F1F5F9' }),
            makeWordCell(`${model.eotFt.toLocaleString()}' MD`, { bold: true, color: '1D4ED8' }),
            makeWordCell('Active Lift / Target', { bold: true, fill: 'F1F5F9' }),
            makeWordCell(`${model.activeLiftType} · ${model.header.targetFormation}`),
          ],
        }),
        new TableRow({
          children: [
            makeWordCell('Latitude (Lat)', { bold: true, fill: 'F1F5F9' }),
            makeWordCell(model.header.latitude || '—', { bold: true }),
            makeWordCell('Longitude (Long)', { bold: true, fill: 'F1F5F9' }),
            makeWordCell(model.header.longitude || '—', { bold: true }),
          ],
        }),
      ],
    })
  );

  // Table 1: Tubing & Artificial Lift String
  children.push(makeSectionHeading('1. Tubing, Artificial Lift & Downhole Completion String'));
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        makeWordHeaderRow([
          'Item',
          'Description',
          'Joints',
          'Min ID (in)',
          'Drift ID (in)',
          'Max OD (in)',
          'Length (ft)',
          'Top (MD)',
          'Bottom (MD)',
        ]),
        ...model.tubing.map((t, idx) => {
          const fill = idx % 2 === 0 ? 'FFFFFF' : 'F8FAFC';
          const pInfo = resolvePackerOperationalInfo(t);
          const baseDesc =
            t.kind === 'ssd'
              ? `${t.description} [${t.valveState === 'open' ? 'OPEN' : 'SHUT'}]`
              : t.description;
          const desc = pInfo ? `${baseDesc} [${pInfo.profileLabel}]` : baseDesc;
          return new TableRow({
            children: [
              makeWordCell(t.itemNo, {
                fill,
                align: AlignmentType.CENTER,
                accentLeftHex: t.colorHex,
                bold: true,
              }),
              makeWordCell(desc, { fill }),
              makeWordCell(t.joints, { fill, align: AlignmentType.CENTER }),
              makeWordCell(t.minId, { fill, align: AlignmentType.RIGHT }),
              makeWordCell(resolveToolDriftIdIn(t), {
                fill,
                align: AlignmentType.RIGHT,
                bold: true,
                color: '92400E',
              }),
              makeWordCell(t.maxOd, { fill, align: AlignmentType.RIGHT }),
              makeWordCell(t.lengthFt.toLocaleString(), { fill, align: AlignmentType.RIGHT }),
              makeWordCell(t.topDepthFt.toLocaleString(), { fill, align: AlignmentType.RIGHT }),
              makeWordCell(t.bottomDepthFt.toLocaleString(), { fill, align: AlignmentType.RIGHT }),
            ],
          });
        }),
        new TableRow({
          children: [
            makeWordCell('', { fill: 'EFF6FF' }),
            makeWordCell('End of Tubing (EOT) / Bottom of Completion Assembly', {
              bold: true,
              fill: 'EFF6FF',
              color: '1D4ED8',
            }),
            makeWordCell('', { fill: 'EFF6FF' }),
            makeWordCell('', { fill: 'EFF6FF' }),
            makeWordCell('', { fill: 'EFF6FF' }),
            makeWordCell('', { fill: 'EFF6FF' }),
            makeWordCell(model.eotFt.toLocaleString(), {
              bold: true,
              fill: 'EFF6FF',
              color: '1D4ED8',
              align: AlignmentType.RIGHT,
            }),
            makeWordCell('', { fill: 'EFF6FF' }),
            makeWordCell(`${model.eotFt.toLocaleString()}'`, {
              bold: true,
              fill: 'EFF6FF',
              color: '1D4ED8',
              align: AlignmentType.RIGHT,
            }),
          ],
        }),
      ],
    })
  );

  // Dedicated Packer & Anchor Set / Release Specifications (Executive Structured Table)
  const wordPackerSpecs = model.tubing
    .map((t) => ({ row: t, info: resolvePackerOperationalInfo(t) }))
    .filter(
      (x): x is { row: (typeof model.tubing)[number]; info: NonNullable<ReturnType<typeof resolvePackerOperationalInfo>> } =>
        x.info !== null
    );
  if (wordPackerSpecs.length > 0) {
    children.push(makeSectionHeading('Packer & Anchor Set / Release Specifications'));
    wordPackerSpecs.forEach(({ row, info }) => {
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            makeWordHeaderRow([
              info.specTitle,
              `Top ${row.topDepthFt.toLocaleString()}' MD · Drift ${info.driftIdIn}"`,
            ]),
            new TableRow({
              children: [
                makeWordCell(`${info.vendor} · ${info.code} · ${info.profileLabel}`, {
                  fill: 'F1F5F9',
                  bold: true,
                  color: '334155',
                }),
                makeWordCell('Dimension / Length', { fill: 'F1F5F9', bold: true, align: AlignmentType.CENTER }),
              ],
            }),
            ...info.dimensionRows.map((dim, dIdx) => {
              const fill = dIdx % 2 === 0 ? 'FFFFFF' : 'F8FAFC';
              return new TableRow({
                children: [
                  makeWordCell(dim.label.replace(/:$/, '').trim(), { fill, bold: true }),
                  makeWordCell(dim.displayText, { fill, bold: true, align: AlignmentType.CENTER }),
                ],
              });
            }),
            new TableRow({
              children: [
                makeWordCell(info.formattedSetLine, { fill: 'ECFDF5', bold: true, color: '0F172A' }),
                makeWordCell(`SETTING · ${info.apiSpec}`, { fill: 'D1FAE5', bold: true, color: '065F46', align: AlignmentType.CENTER }),
              ],
            }),
            new TableRow({
              children: [
                makeWordCell(info.formattedReleaseLine, { fill: 'FFFBEB', bold: true, color: '0F172A' }),
                makeWordCell(`RELEASE · ${info.validationGrade}`, { fill: 'FEF3C7', bold: true, color: '92400E', align: AlignmentType.CENTER }),
              ],
            }),
          ],
        })
      );
    });
  }

  // Table 2: Casing Architecture
  children.push(makeSectionHeading('2. Casing Architecture'));
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        makeWordHeaderRow(['Size', 'Casing Section & Drift ID', 'Wt (ppf)', 'Grade', 'Shoe (ft MD)', 'Top']),
        ...model.casings.map((c, idx) => {
          const fill = idx % 2 === 0 ? 'FFFFFF' : 'F8FAFC';
          return new TableRow({
            children: [
              makeWordCell(c.size, { bold: true, fill, accentLeftHex: c.colorHex }),
              makeWordCell(
                c.driftIdIn && c.driftIdIn !== '—'
                  ? `${c.sectionLabel} (Drift ${c.driftIdIn})`
                  : c.sectionLabel,
                { fill }
              ),
              makeWordCell(String(c.weightPpf), { fill, align: AlignmentType.RIGHT }),
              makeWordCell(c.grade, { fill, align: AlignmentType.CENTER }),
              makeWordCell(`${c.shoeDepthFt.toLocaleString()}'`, {
                bold: true,
                fill,
                align: AlignmentType.RIGHT,
              }),
              makeWordCell(c.top, { fill, align: AlignmentType.CENTER }),
            ],
          });
        }),
      ],
    })
  );

  // Table 3: Perforation Intervals (Green / Slate Gray / Amber)
  const wordStLabel = model.sidetrack?.label || 'ST-1';
  children.push(makeSectionHeading('3. Perforation Intervals'));
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        makeWordHeaderRow(['Zone ID', 'Formation / Zone', 'From (ft MD)', 'To (ft MD)', 'Interval (ft)', 'Status']),
        ...model.perforations.map((p) => {
          const pal = getPerfStatusPalette(p.status);
          const stPrefix = isItemOnSidetrack(p.branch, model.sidetrack) ? `[${wordStLabel}] ` : '';
          return new TableRow({
            children: [
              makeWordCell(`Zone ${p.code}`, {
                bold: true,
                fill: pal.bandFillHex,
                color: pal.darkTextHex,
                accentLeftHex: pal.primaryHex,
              }),
              makeWordCell(`${stPrefix}${p.zone}`, {
                fill: pal.bandFillHex,
                color: pal.darkTextHex,
              }),
              makeWordCell(`${p.fromFt.toLocaleString()}'`, {
                fill: pal.bandFillHex,
                color: pal.darkTextHex,
                align: AlignmentType.RIGHT,
              }),
              makeWordCell(`${p.toFt.toLocaleString()}'`, {
                fill: pal.bandFillHex,
                color: pal.darkTextHex,
                align: AlignmentType.RIGHT,
              }),
              makeWordCell(`${p.intervalFt}'`, {
                fill: pal.bandFillHex,
                color: pal.darkTextHex,
                align: AlignmentType.RIGHT,
              }),
              makeWordCell(pal.badgeText, {
                bold: true,
                fill: pal.bandFillHex,
                color: pal.darkTextHex,
                align: AlignmentType.CENTER,
              }),
            ],
          });
        }),
      ],
    })
  );

  // Table 4: Barriers & Plugs
  if (model.barriers.length > 0) {
    children.push(makeSectionHeading('4. Downhole Barriers & Plugs'));
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          makeWordHeaderRow(['Type', 'Label', 'Top (MD)', 'Bottom (MD)', 'Length / Cap', 'Notes']),
          ...model.barriers.map((b, idx) => {
            const fill = idx % 2 === 0 ? 'FFFFFF' : 'F8FAFC';
            const stPrefix = isItemOnSidetrack(b.branch, model.sidetrack) ? `[${wordStLabel}] ` : '';
            return new TableRow({
              children: [
                makeWordCell(b.kind.replace('_', ' ').toUpperCase(), {
                  bold: true,
                  fill,
                  accentLeftHex: b.colorHex,
                }),
                makeWordCell(`${stPrefix}${b.label}`, { fill }),
                makeWordCell(`${b.topDepthFt.toLocaleString()}'`, { fill, align: AlignmentType.RIGHT }),
                makeWordCell(`${b.bottomDepthFt.toLocaleString()}'`, { fill, align: AlignmentType.RIGHT }),
                makeWordCell(b.cementCapFt ? `+${b.cementCapFt}' cmt` : `${b.lengthFt}'`, {
                  fill,
                  align: AlignmentType.CENTER,
                }),
                makeWordCell(b.notes || '—', { fill }),
              ],
            });
          }),
        ],
      })
    );
  }

  // WellCraft Executive Pump Specifications Table (Word .docx)
  if (model.pumpSpecs && model.pumpSpecs.enabled && model.pumpSpecs.rows.length > 0) {
    children.push(
      makeSectionHeading(
        `${model.pumpSpecs.title}${model.pumpSpecs.sideNote ? `  —  ${model.pumpSpecs.sideNote}` : ''}`
      )
    );
    const hdrFill = (model.pumpSpecs.headerBgHex || '0F172A').replace('#', '').toUpperCase();
    const isLight = hdrFill === 'FEF08A' || hdrFill === 'FFFF00' || hdrFill === 'FDE047' || hdrFill === 'E2E8F0';
    const hdrTextColor = isLight ? '0F172A' : 'FFFFFF';
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            tableHeader: true,
            children: [
              makeWordCell('#', {
                bold: true,
                fill: hdrFill,
                color: hdrTextColor,
                align: AlignmentType.CENTER,
              }),
              makeWordCell('Component Specification (Top to Bottom)', {
                bold: true,
                fill: hdrFill,
                color: hdrTextColor,
                align: AlignmentType.LEFT,
              }),
              makeWordCell('Length (ft)', {
                bold: true,
                fill: hdrFill,
                color: hdrTextColor,
                align: AlignmentType.RIGHT,
              }),
              makeWordCell('Status', {
                bold: true,
                fill: hdrFill,
                color: hdrTextColor,
                align: AlignmentType.CENTER,
              }),
            ],
          }),
          ...model.pumpSpecs.rows.map((pr, idx) => {
            const hl = (pr.highlightHex || '').replace('#', '').toUpperCase();
            const fill = hl
              ? hl === '92D050'
                ? 'ECFDF5'
                : hl
              : idx % 2 === 0
              ? 'FFFFFF'
              : 'F8FAFC';
            return new TableRow({
              children: [
                makeWordCell(String(idx + 1), {
                  fill,
                  color: '64748B',
                  align: AlignmentType.CENTER,
                }),
                makeWordCell(pr.item, {
                  bold: Boolean(hl),
                  fill,
                  color: hl ? '064E3B' : '0F172A',
                  align: AlignmentType.LEFT,
                }),
                makeWordCell(pr.lengthFt.toFixed(2), {
                  bold: true,
                  fill,
                  color: hl ? '047857' : '0F172A',
                  align: AlignmentType.RIGHT,
                }),
                makeWordCell(pr.tag || '—', {
                  bold: Boolean(pr.tag),
                  fill,
                  color: pr.tag ? '065F46' : '94A3B8',
                  align: AlignmentType.CENTER,
                }),
              ],
            });
          }),
          new TableRow({
            children: [
              makeWordCell('', { fill: 'F1F5F9' }),
              makeWordCell('Total Pump Assembly Length (Top to Bottom)', {
                bold: true,
                fill: 'F1F5F9',
                color: '0F172A',
                align: AlignmentType.LEFT,
              }),
              makeWordCell(`${model.pumpSpecsTotalFt.toFixed(2)} ft`, {
                bold: true,
                fill: 'F1F5F9',
                color: '1D4ED8',
                align: AlignmentType.RIGHT,
              }),
              makeWordCell(`${model.pumpSpecs.rows.length} items`, {
                bold: true,
                fill: 'F1F5F9',
                color: '475569',
                align: AlignmentType.CENTER,
              }),
            ],
          }),
        ],
      })
    );
  }

  // Compact Halliburton 1029.4 Wellbore Capacity & Volumes Summary (Word .docx)
  const wordVol = computeWellboreVolumes(model, 'pbtd');
  if (wordVol.bottomMdFt > 0) {
    const annNoteWord =
      wordVol.packerDepthFt !== null
        ? `Above Pkr (${Math.round(wordVol.packerDepthFt).toLocaleString()}'): ${wordVol.annulusAbovePackerBbl.toFixed(1)} · Below: ${wordVol.annulusBelowPackerBbl.toFixed(1)} bbl`
        : 'Full Casing–Tubing Annulus';
    children.push(
      makeSectionHeading(
        `Wellbore Capacity & Volumes — 0' → ${wordVol.bottomLabel} (${Math.round(wordVol.bottomMdFt).toLocaleString()}' MD · Halliburton 1029.4)`
      )
    );
    const wordVolRows: {
      label: string;
      bbl: string;
      m3: string;
      gal: string;
      note: string;
      highlight?: boolean;
    }[] = [
      {
        label: 'Tubing Capacity',
        bbl: wordVol.tubingCapacityBbl.toFixed(2),
        m3: wordVol.tubingCapacityM3.toFixed(2),
        gal: Math.round(wordVol.tubingCapacityGal).toLocaleString(),
        note: `0' → EOT ${Math.round(wordVol.eotFt).toLocaleString()}' MD`,
      },
      {
        label: 'Annular Volume',
        bbl: wordVol.annulusTotalBbl.toFixed(2),
        m3: wordVol.annulusTotalM3.toFixed(2),
        gal: Math.round(wordVol.annulusTotalGal).toLocaleString(),
        note: annNoteWord,
      },
      {
        label: `Below EOT → ${wordVol.bottomLabel}`,
        bbl: wordVol.belowEotCapacityBbl.toFixed(2),
        m3: wordVol.belowEotCapacityM3.toFixed(2),
        gal: Math.round(wordVol.belowEotCapacityGal).toLocaleString(),
        note: `${Math.round(wordVol.eotFt).toLocaleString()}' → ${Math.round(wordVol.bottomMdFt).toLocaleString()}' MD`,
      },
      {
        label: 'Total Active Capacity (With String)',
        bbl: wordVol.totalActiveCapacityBbl.toFixed(2),
        m3: wordVol.totalActiveCapacityM3.toFixed(2),
        gal: Math.round(wordVol.totalActiveCapacityGal).toLocaleString(),
        note:
          wordVol.effectiveBarrierTopFt !== null
            ? `Barrier @ ${Math.round(wordVol.effectiveBarrierTopFt).toLocaleString()}' MD`
            : `0' → ${Math.round(wordVol.bottomMdFt).toLocaleString()}' MD`,
        highlight: true,
      },
      {
        label: 'Total Empty Hole (Without String)',
        bbl: wordVol.totalEmptyCapacityBbl.toFixed(2),
        m3: wordVol.totalEmptyCapacityM3.toFixed(2),
        gal: Math.round(wordVol.totalEmptyCapacityGal).toLocaleString(),
        note: `Steel Disp: ${wordVol.steelDisplacementBbl.toFixed(2)} bbl (${wordVol.steelDisplacementM3.toFixed(2)} m³)`,
      },
    ];
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          makeWordHeaderRow(['Fluid Region / Basis', 'bbl', 'm³', 'gal', 'Depth / Notes']),
          ...wordVolRows.map((vr, idx) => {
            const fill = vr.highlight ? 'F0FDFA' : idx % 2 === 0 ? 'FFFFFF' : 'F8FAFC';
            const color = vr.highlight ? '0F766E' : '0F172A';
            return new TableRow({
              children: [
                makeWordCell(vr.label, {
                  fill,
                  color,
                  bold: Boolean(vr.highlight),
                  accentLeftHex: vr.highlight ? '0F766E' : undefined,
                }),
                makeWordCell(vr.bbl, {
                  fill,
                  color,
                  bold: Boolean(vr.highlight),
                  align: AlignmentType.RIGHT,
                }),
                makeWordCell(vr.m3, {
                  fill,
                  color: vr.highlight ? '0F766E' : '334155',
                  bold: Boolean(vr.highlight),
                  align: AlignmentType.RIGHT,
                }),
                makeWordCell(vr.gal, {
                  fill,
                  color: vr.highlight ? '0F766E' : '334155',
                  bold: Boolean(vr.highlight),
                  align: AlignmentType.RIGHT,
                }),
                makeWordCell(vr.note, {
                  fill,
                  color: '475569',
                }),
              ],
            });
          }),
        ],
      })
    );
  }

  // Table 5: Deviation Survey (Minimum Curvature)
  if (trajectory.stations.length > 0) {
    children.push(
      makeSectionHeading(
        `5. Directional Deviation Survey — Minimum Curvature (Max Inc ${trajectory.maxIncDeg.toFixed(
          1
        )}° · Max DLS ${trajectory.maxDlsDegPer100Ft.toFixed(2)}°/100')`
      )
    );
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          makeWordHeaderRow([
            'MD (ft)',
            'INC (°)',
            'AZI (°)',
            'TVD (ft)',
            'N/S (ft)',
            'E/W (ft)',
            'VS (ft)',
            "DLS (°/100')",
          ]),
          ...trajectory.stations.map((st, idx) => {
            const fill = idx % 2 === 0 ? 'FFFFFF' : 'F8FAFC';
            return new TableRow({
              children: [
                makeWordCell(st.mdFt.toLocaleString(), { fill, align: AlignmentType.RIGHT }),
                makeWordCell(st.incDeg.toFixed(2), { fill, align: AlignmentType.RIGHT }),
                makeWordCell(st.aziDeg.toFixed(1), { fill, align: AlignmentType.RIGHT }),
                makeWordCell(st.tvdFt.toFixed(1), { fill, align: AlignmentType.RIGHT }),
                makeWordCell(st.northFt.toFixed(1), { fill, align: AlignmentType.RIGHT }),
                makeWordCell(st.eastFt.toFixed(1), { fill, align: AlignmentType.RIGHT }),
                makeWordCell(st.vsFt.toFixed(1), { fill, align: AlignmentType.RIGHT }),
                makeWordCell(st.dlsDegPer100Ft.toFixed(2), { fill, align: AlignmentType.RIGHT }),
              ],
            });
          }),
        ],
      })
    );
  }

  // Engineering Approval & Document Control Sign-Off (Word .docx)
  if (
    model.header.preparedBy?.trim() ||
    model.header.reviewedBy?.trim() ||
    model.header.approvedBy?.trim() ||
    model.header.revision?.trim()
  ) {
    children.push(makeSectionHeading('Engineering Approval & Document Control'));
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          makeWordHeaderRow(['Prepared By', 'Reviewed By', 'Approved By', 'Revision']),
          new TableRow({
            children: [
              makeWordCell(model.header.preparedBy?.trim() || '—', { bold: true, fill: 'F8FAFC' }),
              makeWordCell(model.header.reviewedBy?.trim() || '—', { bold: true, fill: 'F8FAFC' }),
              makeWordCell(model.header.approvedBy?.trim() || '—', { bold: true, fill: 'F8FAFC' }),
              makeWordCell(model.header.revision?.trim() || 'Rev. 0', {
                bold: true,
                fill: 'F8FAFC',
                align: AlignmentType.CENTER,
              }),
            ],
          }),
        ],
      })
    );
  }

  const companyLabel = model.header.company?.trim() || 'El Hamra Oil Company';
  const wellLabel = model.header.well?.trim() || 'Untitled';
  const fieldSuffix = model.header.field?.trim() ? ` (${model.header.field.trim()})` : '';
  return new Document({
    creator: `${companyLabel} — WellCraft Wellbore & Completion Engineering Suite`,
    title: `Well ${wellLabel} Completion & Wellbore Report`,
    description: `Proposed wellbore schematic, completion string, barriers, perforations, and deviation survey for Well ${wellLabel}`,
    sections: [
      {
        properties: {
          page: {
            margin: { top: 680, right: 680, bottom: 680, left: 680 },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `${companyLabel}  ·  Well ${wellLabel}${fieldSuffix}`,
                    color: '64748B',
                    size: 15,
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: `Well ${model.header.well} Completion Engineering Report  ·  Page `,
                    color: '64748B',
                    size: 15,
                    font: 'Calibri',
                  }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    color: '64748B',
                    size: 15,
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });
}

export async function exportWellboreWordDocx(
  model: ComputedCompletionModel,
  trajectory: ComputedTrajectory,
  svg: SVGSVGElement | null,
  logoDataUrl: string | null,
  viewMode: 'vertical' | 'deviated_a4' | 'deviated'
): Promise<string> {
  const sketchImg = svg ? await renderSvgElementToImage(svg, 2.5, 'image/png') : null;
  const logoBytes = logoDataUrl ? dataUrlToBytes(logoDataUrl) : null;
  const doc = buildWellboreWordDocument(model, trajectory, sketchImg, logoBytes, viewMode);
  const blob = await Packer.toBlob(doc);
  const safeWell = model.header.well.replace(/[^A-Za-z0-9_-]+/g, '_');
  return triggerBlobDownload(blob, `Well_${safeWell}_Completion_Report.docx`);
}

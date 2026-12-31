import { ComputedTubingRow, EditableCasingRow, TubingComponentKind } from '../types/completionState';

/**
 * Shared engineering geometry & visual layout helpers for:
 *  1. Proportional OD rendering (so 3-1/2" vs 2-7/8" vs 2-3/8" tubing and tools
 *     of different maxODs have clearly visible width differences on the sketch!).
 *  2. Non-overlapping minimum-height string layout (so short pipes like 6 ft Pup Joints
 *     or 3 jts = 93 ft tubing, and compact tools like PSN, Crossovers, Nipples, Packers,
 *     never hide behind tubing or stack on top of each other on deep wells!).
 *  3. Casing vs Liner (Top of Liner / TOL) parsing & concentric wellbore sizing.
 */

export interface CasingRunInfo {
  isLiner: boolean;
  topDepthFt: number;
  displayTop: string;
}

/**
 * Parses a casing row into its Surface vs Liner run mode and Top of Liner (TOL) depth.
 * Backward compatible with legacy models that only stored text in `csg.top`
 * (e.g. "Surface", "3300", "3,300' (Liner)", "TOL 6,450'").
 */
export function getCasingRunInfo(csg: Pick<EditableCasingRow, 'top' | 'isLiner' | 'topDepthFt' | 'shoeDepthFt'>): CasingRunInfo {
  const shoe = Math.max(0, Number(csg.shoeDepthFt) || 0);
  if (csg.isLiner === false) {
    return { isLiner: false, topDepthFt: 0, displayTop: 'Surface' };
  }
  if (csg.isLiner === true) {
    const rawTol = Number(csg.topDepthFt);
    const parsedFromTop = parseDepthFromString(csg.top);
    const tol = Number.isFinite(rawTol) && rawTol > 0 ? rawTol : parsedFromTop > 0 ? parsedFromTop : Math.max(0, Math.round(shoe * 0.5));
    const clampedTol = shoe > 0 ? Math.min(tol, Math.max(0, shoe - 10)) : tol;
    return {
      isLiner: true,
      topDepthFt: clampedTol,
      displayTop: `TOL ${Math.round(clampedTol).toLocaleString()}' (Liner)`,
    };
  }
  const topStr = String(csg.top ?? 'Surface').trim();
  if (!topStr || /^surf/i.test(topStr) || topStr === '0' || topStr === "0'") {
    return { isLiner: false, topDepthFt: 0, displayTop: 'Surface' };
  }
  const parsed = parseDepthFromString(topStr);
  if (parsed > 0) {
    const clampedTol = shoe > 0 ? Math.min(parsed, Math.max(0, shoe - 10)) : parsed;
    return {
      isLiner: true,
      topDepthFt: clampedTol,
      displayTop: /liner|tol/i.test(topStr) ? topStr : `TOL ${Math.round(clampedTol).toLocaleString()}' (Liner)`,
    };
  }
  return { isLiner: false, topDepthFt: 0, displayTop: topStr };
}

export function parseDepthFromString(val: string | number | undefined): number {
  if (typeof val === 'number') return Number.isFinite(val) ? Math.max(0, val) : 0;
  if (!val) return 0;
  const cleaned = String(val).replace(/,/g, '');
  const m = cleaned.match(/(\d+(?:\.\d+)?)/);
  return m ? Math.max(0, parseFloat(m[1])) : 0;
}

/**
 * Checks whether a casing size is typically offered with Surface vs Liner choice (7", 5", 5-1/2", 4-1/2", 7-5/8").
 */
export function isLinerCapableSize(sizeStr: string): boolean {
  const od = parseFractionInches(sizeStr);
  return od > 0 && od <= 8.0;
}

/**
 * Parses imperial oilfield fractional inch notation such as:
 * "3-1/2\"", "2 7/8\"", "9 5/8\"", "4.500", "5\"", "5.43" -> decimal inches.
 */
export function parseFractionInches(text: string | undefined): number {
  if (!text) return 0;
  const s = String(text).trim();
  // Match mixed fraction like "3-1/2", "2 7/8", "9 5/8", "13-3/8"
  const mixed = s.match(/(\d+)\s*[-\s]\s*(\d+)\s*\/\s*(\d+)/);
  if (mixed) {
    const whole = parseInt(mixed[1], 10);
    const num = parseInt(mixed[2], 10);
    const den = parseInt(mixed[3], 10);
    if (den > 0) return whole + num / den;
  }
  // Match plain decimal or integer followed optionally by " or in
  const dec = s.match(/(\d+(?:\.\d+)?)/);
  if (dec) {
    const v = parseFloat(dec[1]);
    if (Number.isFinite(v) && v > 0 && v < 40) return v;
  }
  return 0;
}

/**
 * Extracts effective visual OD (in inches) for a tubing/tool row.
 * - For tubular pipe bodies (tubing, pup_joint, perf_sub, mud_anchor), uses nominal pipe OD
 *   from description first (so 3-1/2" = 3.5", 2-7/8" = 2.875", 2-3/8" = 2.375", 4-1/2" = 4.5")
 *   and falls back to maxOd (scaled from coupling OD to body OD).
 * - For tools & pumps (psn, esp, srp, pcp, nipple, sssv, ssd, glv, blast_joint, flow_coupling, etc.),
 *   prioritizes the explicit `maxOd` numeric value (e.g. 5.43", 4.50", 3.668", 3.063") so
 *   different tool sizes immediately render at distinct proportional widths!
 */
export function getComponentOdInches(
  row: { kind: string; description?: string; maxOd?: string }
): number {
  const isPipeBody =
    row.kind === 'tubing' ||
    row.kind === 'pup_joint' ||
    row.kind === 'perf_sub' ||
    row.kind === 'mud_anchor';

  const descOd = parseFractionInches(row.description);
  const rawMaxOd = parseFloat(String(row.maxOd ?? '').replace(/[^0-9.]/g, ''));
  const hasMaxOd = Number.isFinite(rawMaxOd) && rawMaxOd > 0.5 && rawMaxOd < 20;

  if (isPipeBody) {
    if (descOd >= 1.2 && descOd <= 7.5) return descOd;
    if (hasMaxOd) return Math.max(1.5, rawMaxOd * 0.78); // convert coupling OD -> approx pipe body OD
    return 3.5;
  }

  if (hasMaxOd) return rawMaxOd;
  if (descOd >= 1.2 && descOd <= 9.0) return descOd * 1.15;
  if (row.kind === 'esp') return 5.43;
  if (row.kind === 'srp') return 2.875;
  if (row.kind === 'pcp') return 4.5;
  return 4.5;
}

/**
 * Smooth, strictly monotonic standalone borehole half-width (SVG px) for a given diameter in inches,
 * anchored at ~30px for 8-1/2" so every standard oilfield hole/casing size has clearly visible width:
 *  - 36"    -> ~58.9 px
 *  - 26"    -> ~52.4 px
 *  - 17-1/2"-> ~44.4 px
 *  - 12-1/4"-> ~37.3 px
 *  - 8-1/2" -> ~30.0 px
 *  - 6-1/2" -> ~23.1 px
 *  - 6-1/8" -> ~21.8 px
 *  - 4-3/4" -> ~17.1 px
 *  - 3-7/8" -> ~14.0 px
 */
export function computeStandaloneBoreHalfWidthSvg(diaIn: number): number {
  const d = Math.max(2.0, Math.min(42, diaIn));
  const raw =
    d <= 8.5
      ? 30 * Math.pow(d / 8.5, 0.97)
      : 30 + 20.0 * Math.log(d / 8.5);
  return Math.max(10, Math.min(60, raw));
}

/**
 * Concentric casing half-widths in SVG pixels (outermost -> innermost),
 * smoothly supporting 1..5+ casing strings (e.g. 20" -> 13-3/8" -> 9-5/8" -> 7" -> 5" Liner)
 * while keeping enough inner bore width for proportional tubing & tools.
 * When `count === 1` and casing size is provided, scales proportionally to its true OD
 * (e.g. 20" wider than 13-3/8" wider than 7" wider than 4-1/2").
 */
export function computeSvgCasingHalfWidths(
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
      const scaled = Math.max(18, Math.min(54, computeStandaloneBoreHalfWidthSvg(odIn)));
      return [Number(scaled.toFixed(1))];
    }
    return [34];
  }
  if (count === 2) return [48, 32];
  if (count === 3) return [56, 43, 30];
  if (count === 4) return [60, 49, 38, 27];
  const arr: number[] = [];
  for (let i = 0; i < count; i++) {
    arr.push(Math.round(62 - (i / (count - 1)) * 37));
  }
  return arr;
}

/**
 * Computes physically faithful, diameter-proportional visual half-width for an Open Hole section
 * relative to the well's concentric casing strings (works identically for SVG pixels, Deviated canvas & Excel chart X-units).
 *
 * Physical guarantees:
 *  - When no casings exist (`sortedCasings` empty), scales smoothly by true bit diameter using
 *    `computeStandaloneBoreHalfWidthSvg(ohDia)` scaled to the caller's coordinate system (`refInnerHw / 28`).
 *  - If an open hole's diameter is LARGER than a casing OD (e.g. 8-1/2" OH vs 7" casing, or 12-1/4" OH vs 9-5/8" casing),
 *    the open hole ALWAYS renders strictly WIDER than that casing (interpolated between enclosing casings).
 *  - If an open hole's diameter is SMALLER than the innermost casing OD (e.g. 6-1/8" OH drilled below 7" shoe),
 *    it scales cleanly narrower in proportion to its true bit diameter.
 *  - Multiple open-hole sections (e.g. 12-1/4" -> 8-1/2" -> 6-1/8") visibly step down by exact diameter.
 *  - If an open-hole depth interval overlaps any casing string, it NEVER renders narrower than that casing!
 */
export function computeOpenHoleHalfWidth(
  ohSizeIn: string | number,
  sortedCasings: Array<
    Pick<EditableCasingRow, 'size' | 'shoeDepthFt' | 'top' | 'isLiner' | 'topDepthFt'>
  >,
  casingHws: number[],
  ohTopFt?: number,
  ohBotFt?: number,
  refInnerHw?: number
): number {
  const ohDia =
    typeof ohSizeIn === 'number'
      ? ohSizeIn
      : parseFractionInches(ohSizeIn);
  const innerHw = casingHws[casingHws.length - 1] ?? refInnerHw ?? 28;
  const pairs = sortedCasings
    .map((c, idx) => ({
      csg: c,
      od: parseFractionInches(c.size),
      hw: casingHws[idx] ?? innerHw,
    }))
    .filter((p) => p.od > 0)
    .sort((a, b) => b.od - a.od);

  if (ohDia <= 0) {
    return innerHw;
  }

  if (pairs.length === 0) {
    const scaleFactor = innerHw / 28;
    const hw = computeStandaloneBoreHalfWidthSvg(ohDia) * scaleFactor;
    return Number(Math.max(4, hw).toFixed(2));
  }

  const avgGap =
    pairs.length >= 2
      ? (pairs[0].hw - pairs[pairs.length - 1].hw) / (pairs.length - 1)
      : Math.max(4, innerHw * 0.25);
  const minStep = Math.max(2.2, avgGap * 0.26);
  const smallest = pairs[pairs.length - 1];
  const largest = pairs[0];

  let hw: number;
  if (ohDia >= largest.od) {
    const extra = Math.min(
      avgGap * 0.65,
      Math.max(minStep, ((ohDia - largest.od) / Math.max(2, largest.od)) * largest.hw)
    );
    hw = largest.hw + extra;
  } else if (ohDia >= smallest.od) {
    // Interpolate between the two bracketing casings so e.g. 8-1/2" OH sits cleanly between 9-5/8" and 7"
    hw = smallest.hw + minStep;
    for (let i = 0; i < pairs.length - 1; i++) {
      const upper = pairs[i];
      const lower = pairs[i + 1];
      if (ohDia <= upper.od && ohDia >= lower.od) {
        const frac = (ohDia - lower.od) / Math.max(0.01, upper.od - lower.od);
        const interp = lower.hw + frac * (upper.hw - lower.hw);
        hw = Math.max(lower.hw + minStep, Math.min(upper.hw - minStep * 0.55, interp));
        break;
      }
    }
  } else {
    // Open hole is genuinely smaller than the innermost casing (e.g. 6-1/2" vs 6-1/8" vs 4-3/4" below 7" shoe)
    const ratio = Math.max(0.25, Math.min(0.96, ohDia / smallest.od));
    hw = Math.max(innerHw * 0.36, smallest.hw * (0.38 + 0.58 * ratio));
    hw = Math.min(smallest.hw - Math.max(1.2, minStep * 0.45), hw);
  }

  // Physical overlap guard: an open hole enclosing a casing can NEVER be drawn narrower than that casing!
  if (ohTopFt !== undefined && ohBotFt !== undefined && ohBotFt > ohTopFt) {
    for (const p of pairs) {
      const runInfo = getCasingRunInfo(p.csg);
      const cTop = runInfo.isLiner ? runInfo.topDepthFt : 0;
      const cBot = p.csg.shoeDepthFt;
      if (ohTopFt < cBot - 0.5 && ohBotFt > cTop + 0.5) {
        hw = Math.max(hw, p.hw + minStep);
      }
    }
  }

  return Number(hw.toFixed(2));
}

export interface OpenHoleSpan {
  topDepthFt: number;
  bottomDepthFt: number;
  size: string;
}

export interface WellboreBoreAtDepth {
  halfWidth: number;
  kind: 'casing' | 'open_hole' | 'default';
  casingIndex?: number;
  casingId?: string;
}

/**
 * Resolves the exact enclosing borehole half-width at `depthFt`:
 *  1. Checks all casing/liner strings spanning `depthFt` (`cTop <= depthFt <= cBot`,
 *     with `cTop = isLiner ? topDepthFt : 0`) and returns the innermost (smallest half-width).
 *  2. If outside all casing/liner intervals, checks enclosing open-hole sections using
 *     `computeOpenHoleHalfWidth` (so e.g. 6-1/8" OH is narrower than 7" casing, while
 *     8-1/2" OH is wider than 7" casing).
 *  3. Falls back to `defaultHw` if no interval matches.
 */
export function getWellboreHalfWidthAtDepth(
  depthFt: number,
  casings: Array<
    Pick<EditableCasingRow, 'size' | 'shoeDepthFt' | 'top' | 'isLiner' | 'topDepthFt'> & {
      id?: string;
    }
  >,
  casingHws: number[],
  openHoles: OpenHoleSpan[],
  defaultHw: number
): WellboreBoreAtDepth {
  const d = Math.max(0, Number(depthFt) || 0);
  let bestCsgHw = Infinity;
  let bestIdx = -1;
  let bestId: string | undefined;

  for (let i = 0; i < casings.length; i++) {
    const c = casings[i];
    const runInfo = getCasingRunInfo(c);
    const cTop = runInfo.isLiner ? runInfo.topDepthFt : 0;
    const cBot = Math.max(cTop, Number(c.shoeDepthFt) || 0);
    if (d >= cTop - 0.5 && d <= cBot + 0.5) {
      const hw = casingHws[Math.min(i, casingHws.length - 1)] ?? defaultHw;
      if (hw < bestCsgHw) {
        bestCsgHw = hw;
        bestIdx = i;
        bestId = c.id;
      }
    }
  }

  if (bestIdx >= 0 && Number.isFinite(bestCsgHw)) {
    return {
      halfWidth: bestCsgHw,
      kind: 'casing',
      casingIndex: bestIdx,
      casingId: bestId,
    };
  }

  const matchingOh = openHoles.filter(
    (oh) =>
      oh.bottomDepthFt > oh.topDepthFt &&
      d >= oh.topDepthFt - 0.5 &&
      d <= oh.bottomDepthFt + 0.5
  );
  if (matchingOh.length > 0) {
    let bestOhHw = Infinity;
    for (const oh of matchingOh) {
      const hw = computeOpenHoleHalfWidth(
        oh.size,
        casings,
        casingHws,
        oh.topDepthFt,
        oh.bottomDepthFt,
        defaultHw
      );
      if (hw < bestOhHw) bestOhHw = hw;
    }
    if (Number.isFinite(bestOhHw)) {
      return { halfWidth: bestOhHw, kind: 'open_hole' };
    }
  }

  return { halfWidth: defaultHw, kind: 'default' };
}

/**
 * Maps nominal pipe body OD (inches) to clearly differentiated SVG half-width (pixels).
 * Accentuated perceptual curve so:
 *  - 2-3/8" (2.375") -> ~4.4 px (8.8 px wide)
 *  - 2-7/8" (2.875") -> ~5.8 px (11.6 px wide)
 *  - 3-1/2" (3.500") -> ~8.0 px (16.0 px wide — matches approved reference!)
 *  - 4-1/2" (4.500") -> ~10.8 px (21.6 px wide)
 *  - 5-1/2" (5.500") -> ~13.0 px (26.0 px wide)
 */
export function pipeHalfWidthSvg(odIn: number, boreHw: number): number {
  const clampedOd = Math.min(6.0, Math.max(1.6, odIn || 3.5));
  // Anchor 2.375 -> 4.4, 2.875 -> 5.8, 3.5 -> 8.0, 4.5 -> 10.8, 5.5 -> 13.0
  let hw: number;
  if (clampedOd <= 2.375) {
    hw = 3.4 + ((clampedOd - 1.6) / (2.375 - 1.6)) * 1.0;
  } else if (clampedOd <= 2.875) {
    hw = 4.4 + ((clampedOd - 2.375) / (2.875 - 2.375)) * 1.4;
  } else if (clampedOd <= 3.5) {
    hw = 5.8 + ((clampedOd - 2.875) / (3.5 - 2.875)) * 2.2;
  } else if (clampedOd <= 4.5) {
    hw = 8.0 + ((clampedOd - 3.5) / (4.5 - 3.5)) * 2.8;
  } else {
    hw = 10.8 + ((clampedOd - 4.5) / 1.5) * 2.6;
  }
  const maxAllowed = Math.min(Math.max(4, boreHw - 2.5), Math.max(6.5, boreHw - 7));
  return Number(Math.min(hw, maxAllowed).toFixed(2));
}

/**
 * Maps tool max OD (inches) to clearly differentiated SVG half-width (pixels).
 *  - 2-3/8" tool (OD ~3.06") -> ~8.8 px (17.6 px wide)
 *  - 2-7/8" tool (OD ~3.67") -> ~10.8 px (21.6 px wide)
 *  - 3-1/2" tool (OD ~4.50") -> ~13.2 px (26.4 px wide — matches PSN in reference!)
 *  - 540 ESP     (OD ~5.43") -> ~15.4 px (30.8 px wide)
 *  - 675 ESP     (OD ~6.75") -> ~18.5 px (37.0 px wide, clamped inside enclosing casing/OH ID!)
 */
export function toolHalfWidthSvg(
  odIn: number,
  kind: TubingComponentKind,
  boreHw: number
): number {
  if (kind === 'packer' || kind === 'tac') {
    return Math.max(8, boreHw - 1);
  }
  const clampedOd = Math.min(7.5, Math.max(2.0, odIn || 4.5));
  const raw = 6.2 + (clampedOd - 2.0) * 2.75;
  const maxAllowed = Math.max(6.5, boreHw - 2.5);
  const minAllowed = Math.min(
    maxAllowed,
    kind === 'esp' || kind === 'srp' || kind === 'pcp' ? 8.5 : 7.5
  );
  return Number(Math.min(maxAllowed, Math.max(minAllowed, raw)).toFixed(2));
}

export interface VisualStringItemLayout {
  row: ComputedTubingRow;
  rawTopY: number;
  rawBotY: number;
  visTopY: number;
  visBotY: number;
  visMidY: number;
  visH: number;
  odIn: number;
  boreHw?: number;
  pipeHw: number;
  toolHw: number;
  upperPipeHw: number;
  lowerPipeHw: number;
  isShortPipe: boolean;
}

/**
 * Guaranteed minimum visual pixel height per completion component kind so that
 * small pipes (Pup Joints, short 1–3 jt tubing sections) and compact tools
 * (PSN, Crossovers, Nipples, Valves, Packers, Pumps) are ALWAYS crisp, legible,
 * and NEVER hidden behind tubing or stacked on top of each other!
 */
export function getMinVisualHeightPx(row: ComputedTubingRow): number {
  switch (row.kind) {
    case 'datum':
      return 0;
    case 'hanger':
      return 15;
    case 'tubing':
      // Make short tubing sections (e.g. 1-4 jts = 30-125 ft between PSN & ESP) clearly visible on scale!
      return row.lengthFt <= 160 ? 18 : 14;
    case 'pup_joint':
      return 16;
    case 'flow_coupling':
      return 16;
    case 'blast_joint':
      return 22;
    case 'expansion_joint':
      return 22;
    case 'perf_sub':
      return 20;
    case 'mud_anchor':
      return 22;
    case 'crossover':
      return 17;
    case 'psn':
      return 19;
    case 'nipple':
      return 16;
    case 'sssv':
      return 22;
    case 'ssd':
      return 21;
    case 'glv':
      return 20;
    case 'check_valve':
      return 19;
    case 'drain_sub':
      return 16;
    case 'chem_inj':
      return 19;
    case 'packer':
      return 24;
    case 'seal_assembly':
      return 21;
    case 'on_off_tool':
    case 'shear_sub':
      return 17;
    case 'catcher_sub':
      return 19;
    case 'pdg':
      return 20;
    case 'y_tool':
      return 21;
    case 'tac':
      return 20;
    case 'wleg':
    case 'bull_plug':
      return 15;
    case 'esp':
      return 54;
    case 'srp':
    case 'pcp':
      return 42;
    default:
      return 16;
  }
}

/**
 * Computes non-overlapping, proportional-OD visual geometry for every item in the
 * completion string from top to bottom.
 *
 * Key properties:
 *  - Long tubing runs follow true depth closely, while borrowing a few pixels at
 *    their bottom end when compact tools stack underneath so tools remain anchored
 *    near their true MD on the ruler.
 *  - Short pipes (Pup Joints, 1–3 jt tubing spacers) ALWAYS get >= 16–18px visible height.
 *  - Every tool sits cleanly in exact sequential order (`visTopY[i] >= visBotY[i-1]`),
 *    so NO tool is ever hidden behind tubing or colliding with an adjacent tool.
 *  - Every Crossover receives the exact `upperPipeHw` and `lowerPipeHw` of its neighboring
 *    tubing sections so it draws an authentic tapered reducer/expander!
 */
export function computeVisualStringLayout(
  tubing: ComputedTubingRow[],
  depthToY: (depthFt: number) => number,
  topY: number,
  bottomY: number,
  prodHw: number,
  getBoreHwAtDepth?: (depthFt: number) => number
): Map<string, VisualStringItemLayout> {
  const result = new Map<string, VisualStringItemLayout>();
  const nonDatum = tubing.filter((r) => r.kind !== 'datum');
  if (nonDatum.length === 0) return result;

  // Precompute OD & depth-aware enclosing bore widths
  const baseItems = nonDatum.map((row) => {
    const midDepth = (row.topDepthFt + row.bottomDepthFt) / 2;
    const boreHw = getBoreHwAtDepth ? getBoreHwAtDepth(midDepth) : prodHw;
    const odIn = getComponentOdInches(row);
    const pipeHw = pipeHalfWidthSvg(odIn, boreHw);
    const toolHw = toolHalfWidthSvg(odIn, row.kind, boreHw);
    const rawTopY = depthToY(row.topDepthFt);
    const rawBotY = depthToY(row.bottomDepthFt);
    const minH = getMinVisualHeightPx(row);
    const isShortPipe =
      (row.kind === 'tubing' && row.lengthFt <= 160) || row.kind === 'pup_joint';
    return { row, odIn, boreHw, pipeHw, toolHw, rawTopY, rawBotY, minH, isShortPipe };
  });

  // Resolve neighboring pipe half-widths for Crossovers & transitions
  const findNearestPipeHw = (idx: number, dir: -1 | 1): number => {
    for (let k = idx + dir; k >= 0 && k < baseItems.length; k += dir) {
      const kd = baseItems[k].row.kind;
      if (kd === 'tubing' || kd === 'pup_joint' || kd === 'perf_sub' || kd === 'mud_anchor') {
        return baseItems[k].pipeHw;
      }
    }
    return baseItems[idx].pipeHw;
  };

  // Sequential placement for below-hanger items
  const seqIndices: number[] = [];
  baseItems.forEach((it, idx) => {
    if (it.row.kind === 'hanger') {
      result.set(it.row.id, {
        row: it.row,
        rawTopY: topY - 13,
        rawBotY: topY + 2,
        visTopY: topY - 13,
        visBotY: topY + 2,
        visMidY: topY - 5.5,
        visH: 15,
        odIn: it.odIn,
        boreHw: it.boreHw,
        pipeHw: it.pipeHw,
        toolHw: it.toolHw,
        upperPipeHw: it.pipeHw,
        lowerPipeHw: it.pipeHw,
        isShortPipe: false,
      });
    } else {
      seqIndices.push(idx);
    }
  });

  if (seqIndices.length === 0) return result;

  const placed: { visTopY: number; visBotY: number; minH: number; isLongTubing: boolean }[] = [];
  let cursorY = topY + 1;

  for (let s = 0; s < seqIndices.length; s++) {
    const it = baseItems[seqIndices[s]];
    const trueH = Math.max(0, it.rawBotY - it.rawTopY);
    const isLongTubing = it.row.kind === 'tubing' && trueH > 38;

    let vTop = s === 0 ? Math.max(topY + 1, it.rawTopY) : Math.max(it.rawTopY, cursorY);
    let vBot = Math.max(it.rawBotY, vTop + it.minH);

    // Anchor compact tool/spacer clusters UPWARD to their true MD by borrowing height
    // from preceding long tubing run(s). This prevents stacked bottom tools (e.g. Packer,
    // Nipple, Pup, Bull Plug, Wireline Re-Entry Guide) from spilling downward past EOT
    // and colliding with perforations or plugs below!
    let overflow = vBot - it.rawBotY;
    if (s > 0 && overflow > 0.5) {
      const minLongH = 26;
      for (let k = s - 1; k >= 0 && overflow > 0.5; k--) {
        if (!placed[k].isLongTubing) continue;
        const slack = Math.max(0, placed[k].visBotY - placed[k].visTopY - minLongH);
        const take = Math.min(slack, overflow);
        if (take <= 0.1) continue;
        placed[k].visBotY -= take;
        for (let j = k + 1; j < s; j++) {
          placed[j].visTopY -= take;
          placed[j].visBotY -= take;
        }
        vTop -= take;
        vBot -= take;
        overflow -= take;
      }
    }

    placed.push({ visTopY: vTop, visBotY: vBot, minH: it.minH, isLongTubing });
    cursorY = vBot;
  }

  // Backward clamp if the bottom stack still exceeded bottomY - 4
  const maxAllowedBot = bottomY - 4;
  if (placed.length > 0 && placed[placed.length - 1].visBotY > maxAllowedBot) {
    let overflow = placed[placed.length - 1].visBotY - maxAllowedBot;
    // First absorb overflow from any long tubing runs above
    for (let s = placed.length - 1; s >= 0 && overflow > 0; s--) {
      if (placed[s].isLongTubing) {
        const slack = Math.max(0, placed[s].visBotY - placed[s].visTopY - 24);
        const take = Math.min(slack, overflow);
        if (take > 0) {
          placed[s].visBotY -= take;
          for (let j = s + 1; j < placed.length; j++) {
            placed[j].visTopY -= take;
            placed[j].visBotY -= take;
          }
          overflow -= take;
        }
      }
    }
    // If still overflowing, gently scale down remaining overflow proportionally
    if (overflow > 0) {
      const totalSpan = Math.max(1, placed[placed.length - 1].visBotY - placed[0].visTopY);
      const targetSpan = Math.max(40, maxAllowedBot - placed[0].visTopY);
      const ratio = targetSpan / totalSpan;
      const originY = placed[0].visTopY;
      for (let s = 0; s < placed.length; s++) {
        placed[s].visTopY = originY + (placed[s].visTopY - originY) * ratio;
        placed[s].visBotY = originY + (placed[s].visBotY - originY) * ratio;
      }
    }
  }

  seqIndices.forEach((origIdx, s) => {
    const it = baseItems[origIdx];
    const p = placed[s];
    const upperHw = findNearestPipeHw(origIdx, -1);
    const lowerHw = findNearestPipeHw(origIdx, 1);
    result.set(it.row.id, {
      row: it.row,
      rawTopY: it.rawTopY,
      rawBotY: it.rawBotY,
      visTopY: p.visTopY,
      visBotY: p.visBotY,
      visMidY: (p.visTopY + p.visBotY) / 2,
      visH: Math.max(2, p.visBotY - p.visTopY),
      odIn: it.odIn,
      boreHw: it.boreHw,
      pipeHw: it.pipeHw,
      toolHw: it.toolHw,
      upperPipeHw: upperHw,
      lowerPipeHw: lowerHw,
      isShortPipe: it.isShortPipe,
    });
  });

  return result;
}

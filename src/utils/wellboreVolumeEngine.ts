import {
  ComputedCompletionModel,
  ComputedTubingRow,
  TubingComponentKind,
  isItemOnSidetrack,
} from '../types/completionState';
import {
  STANDARD_CASING_CATALOG,
  STANDARD_TUBING_CATALOG,
} from '../data/oilfieldCatalog';
import {
  computeApi5ctTubularRating,
  parseOilfieldSizeIn,
} from './apiEngineeringEngine';
import { getCasingRunInfo } from './wellboreGeometry';

/** Halliburton Red Book exact volumetric capacity constant: bbl/ft = D(in)² / 1029.4 */
export const HALLIBURTON_CAPACITY_CONST = 1029.4;
export const GAL_PER_BBL = 42;
export const M3_PER_BBL = 0.1589873;

export type WellboreTargetMode = 'pbtd' | 'td';
export type WellboreBottomSource = 'PBTD' | 'Barrier Top' | 'TD (PBTD not set)' | 'TD';

export interface WellboreVolumeInterval {
  fromMdFt: number;
  toMdFt: number;
  lengthFt: number;
  conduitLabel: string;
  wellIdIn: number;
  isOpenHole: boolean;
  hasString: boolean;
  stringLabel: string;
  pipeOdIn: number;
  pipeIdIn: number;
  emptyHoleCapBblPerFt: number;
  emptyHoleVolBbl: number;
  tubingCapBblPerFt: number;
  tubingVolBbl: number;
  annulusCapBblPerFt: number;
  annulusVolBbl: number;
  steelDispBbl: number;
  belowEotVolBbl: number;
  totalActiveVolBbl: number;
}

export interface WellboreVolumeSummary {
  targetMode: WellboreTargetMode;
  bottomMdFt: number;
  bottomLabel: string;
  pbtdSource: WellboreBottomSource;
  effectiveBarrierTopFt: number | null;
  eotFt: number;
  packerDepthFt: number | null;
  tubingCapacityBbl: number;
  annulusTotalBbl: number;
  annulusAbovePackerBbl: number;
  annulusBelowPackerBbl: number;
  belowEotCapacityBbl: number;
  totalActiveCapacityBbl: number;
  totalEmptyCapacityBbl: number;
  steelDisplacementBbl: number;
  // Unit conversions
  tubingCapacityGal: number;
  tubingCapacityM3: number;
  annulusTotalGal: number;
  annulusTotalM3: number;
  belowEotCapacityGal: number;
  belowEotCapacityM3: number;
  totalActiveCapacityGal: number;
  totalActiveCapacityM3: number;
  totalEmptyCapacityGal: number;
  totalEmptyCapacityM3: number;
  steelDisplacementGal: number;
  steelDisplacementM3: number;
  intervals: WellboreVolumeInterval[];
}

export function bblToGal(bbl: number): number {
  return bbl * GAL_PER_BBL;
}

export function bblToM3(bbl: number): number {
  return bbl * M3_PER_BBL;
}

/**
 * API 5CT Table C.28 / E.28 standard casing drift allowance (ID - Drift).
 */
function getApi5ctCasingDriftAllowanceIn(odIn: number): number {
  if (odIn >= 16) return 0.188;
  if (odIn > 8.625) return 0.156;
  return 0.125;
}

/**
 * Resolves exact API 5CT nominal casing ID (in) using STANDARD_CASING_CATALOG
 * (matching OD + weight) or API 5CT tubular wall/ID calculation.
 */
function resolveCasingIdIn(
  sizeStr: string,
  weightPpf: number,
  grade: string,
  rowDriftIdIn?: string
): { odIn: number; idIn: number } {
  const odIn = parseOilfieldSizeIn(sizeStr);
  if (!Number.isFinite(odIn) || odIn <= 0) {
    return { odIn: 7, idIn: 6.276 };
  }

  const allowance = getApi5ctCasingDriftAllowanceIn(odIn);
  const rating = computeApi5ctTubularRating({
    label: `${sizeStr} ${weightPpf}#`,
    odIn,
    weightPpf: weightPpf > 0 ? weightPpf : undefined,
    grade: grade || 'L-80',
  });

  // 1. Exact STANDARD_CASING_CATALOG match by OD & weight (API 5CT standard drift + drift allowance = exact API ID)
  const catalogMatch = STANDARD_CASING_CATALOG.find((c) => {
    const cOd = parseOilfieldSizeIn(c.size);
    return (
      Number.isFinite(cOd) &&
      Math.abs(cOd - odIn) < 0.02 &&
      weightPpf > 0 &&
      Math.abs(c.weightPpf - weightPpf) < 0.3
    );
  });

  if (catalogMatch) {
    const catDrift = parseFloat(catalogMatch.driftIdIn);
    if (Number.isFinite(catDrift) && catDrift > 0 && catDrift < odIn) {
      const idFromCatalog = Number((catDrift + allowance).toFixed(3));
      // Guard against special-drift entries deviating from standard API wall
      if (!rating || Math.abs(idFromCatalog - rating.idIn) <= 0.08) {
        return { odIn, idIn: idFromCatalog };
      }
    }
  }

  // 2. User-provided drift ID on casing row (if consistent with wall thickness)
  const parsedRowDrift = rowDriftIdIn ? parseFloat(rowDriftIdIn) : NaN;
  if (Number.isFinite(parsedRowDrift) && parsedRowDrift > 0 && parsedRowDrift < odIn) {
    const idFromRow = Number((parsedRowDrift + allowance).toFixed(3));
    if (!rating || Math.abs(idFromRow - rating.idIn) <= 0.08) {
      return { odIn, idIn: idFromRow };
    }
  }

  // 3. API 5CT formula fallback from OD & weight
  if (rating && Number.isFinite(rating.idIn) && rating.idIn > 0 && rating.idIn < odIn) {
    return { odIn, idIn: rating.idIn };
  }

  return { odIn, idIn: Number((odIn * 0.88).toFixed(3)) };
}

/**
 * Tubular body kinds that must ALWAYS use nominal pipe body OD (e.g. 3.500" for 3-1/2" EUE)
 * rather than upset coupling OD (4.500") when computing annular volume.
 */
const PIPE_BODY_KINDS = new Set<TubingComponentKind>([
  'tubing',
  'pup_joint',
  'blast_joint',
  'flow_coupling',
  'perf_sub',
  'wleg',
  'mud_anchor',
  'expansion_joint',
]);

/**
 * Solid / non-displaceable bore components whose internal fluid ID is treated as 0.
 */
const SOLID_BORE_KINDS = new Set<TubingComponentKind>(['bull_plug', 'esp']);

function parseNominalPipeSizeFromDescription(description: string): number {
  const txt = String(description || '');
  // Match fractional or decimal inch size like 2-3/8", 2 7/8", 3-1/2", 4-1/2", 5-1/2", 1.900"
  const m = txt.match(/(\d+(?:[-\s]\d+\/\d+|\.\d+)?)\s*(?:"|''|in\b)/i);
  if (m) {
    const val = parseOilfieldSizeIn(m[1]);
    if (Number.isFinite(val) && val >= 1.0 && val <= 10.0) return val;
  }
  // Fallback for strings without quote mark like "3-1/2 EUE Tubing"
  const mNoQuote = txt.match(/\b(\d+-\d+\/\d+)\b/);
  if (mNoQuote) {
    const val = parseOilfieldSizeIn(mNoQuote[1]);
    if (Number.isFinite(val) && val >= 1.0 && val <= 10.0) return val;
  }
  return NaN;
}

function parseWeightFromDescription(description: string): number {
  const m = String(description || '').match(/(\d+(?:\.\d+)?)\s*(?:#|ppf|lb)/i);
  if (m) {
    const val = parseFloat(m[1]);
    if (Number.isFinite(val) && val > 0) return val;
  }
  return NaN;
}

function resolveTubingDimensions(
  row: ComputedTubingRow,
  wellIdIn: number
): { pipeOdIn: number; pipeIdIn: number; label: string } {
  const isPipeBody = PIPE_BODY_KINDS.has(row.kind);
  const parsedMinId = parseOilfieldSizeIn(row.minId);
  const parsedMaxOd = parseOilfieldSizeIn(row.maxOd);
  const parsedNominalOd = parseNominalPipeSizeFromDescription(row.description);
  const parsedWt = parseWeightFromDescription(row.description);

  let pipeOdIn = NaN;
  let pipeIdIn = NaN;

  if (isPipeBody) {
    // 1. Prefer nominal pipe body OD from description or STANDARD_TUBING_CATALOG (NEVER EUE coupling maxOd)
    if (Number.isFinite(parsedNominalOd) && parsedNominalOd > 0) {
      pipeOdIn = parsedNominalOd;
    } else if (Number.isFinite(parsedMinId) && parsedMinId > 0) {
      // Infer nominal pipe body OD from STANDARD_TUBING_CATALOG by matching minId
      const catById = STANDARD_TUBING_CATALOG.find(
        (t) => Math.abs(parseFloat(t.minId) - parsedMinId) < 0.03
      );
      if (catById) {
        pipeOdIn = parseOilfieldSizeIn(catById.size);
      }
    }

    // Match catalog entry by nominal OD (+ weight if available) for exact API 5CT ID fallback
    const catMatch = Number.isFinite(pipeOdIn)
      ? STANDARD_TUBING_CATALOG.find((t) => {
          const tOd = parseOilfieldSizeIn(t.size);
          return (
            Number.isFinite(tOd) &&
            Math.abs(tOd - pipeOdIn) < 0.02 &&
            (!Number.isFinite(parsedWt) || Math.abs(t.weightPpf - parsedWt) < 0.5)
          );
        }) ??
        STANDARD_TUBING_CATALOG.find((t) => {
          const tOd = parseOilfieldSizeIn(t.size);
          return Number.isFinite(tOd) && Math.abs(tOd - pipeOdIn) < 0.02;
        })
      : undefined;

    if (!Number.isFinite(pipeOdIn)) {
      pipeOdIn = Number.isFinite(parsedMaxOd) && parsedMaxOd > 0 ? parsedMaxOd : 2.875;
    }

    // Resolve internal diameter
    if (Number.isFinite(parsedMinId) && parsedMinId > 0 && parsedMinId < pipeOdIn) {
      pipeIdIn = parsedMinId;
    } else if (catMatch) {
      pipeIdIn = parseFloat(catMatch.minId);
    } else {
      const rating = computeApi5ctTubularRating({
        label: row.description,
        odIn: pipeOdIn,
        weightPpf: Number.isFinite(parsedWt) ? parsedWt : undefined,
        grade: 'L-80',
      });
      pipeIdIn = rating ? rating.idIn : Number((pipeOdIn * 0.85).toFixed(3));
    }

    pipeOdIn = Math.min(pipeOdIn, wellIdIn * 0.98);
    pipeIdIn = Math.min(Math.max(0, pipeIdIn), Math.max(0, pipeOdIn - 0.05));
  } else {
    // Downhole tools (esp, packer, tac, sssv, glv, ssd, nipple, psn, srp, pcp, etc.)
    const rawToolOd =
      Number.isFinite(parsedMaxOd) && parsedMaxOd > 0
        ? parsedMaxOd
        : Number.isFinite(parsedNominalOd) && parsedNominalOd > 0
        ? parsedNominalOd
        : 3.5;
    pipeOdIn = Math.min(rawToolOd, wellIdIn * 0.98);

    const descLower = row.description.toLowerCase();
    const isSolidPlugOrMotor =
      SOLID_BORE_KINDS.has(row.kind) ||
      descLower.includes('bull plug') ||
      descLower.includes('solid plug') ||
      descLower.includes('blanking plug');

    if (isSolidPlugOrMotor) {
      pipeIdIn = 0;
    } else if (Number.isFinite(parsedMinId) && parsedMinId > 0 && parsedMinId < pipeOdIn) {
      pipeIdIn = parsedMinId;
    } else if (Number.isFinite(parsedNominalOd) && parsedNominalOd > 0) {
      const cat = STANDARD_TUBING_CATALOG.find((t) => {
        const tOd = parseOilfieldSizeIn(t.size);
        return Number.isFinite(tOd) && Math.abs(tOd - parsedNominalOd) < 0.02;
      });
      pipeIdIn = cat ? Math.min(parseFloat(cat.minId), pipeOdIn - 0.05) : Math.max(0, pipeOdIn * 0.72);
    } else {
      pipeIdIn = Math.max(0, Number((pipeOdIn * 0.72).toFixed(3)));
    }
  }

  const shortDesc =
    row.description.length > 32 ? `${row.description.slice(0, 31)}…` : row.description;
  return {
    pipeOdIn: Number(pipeOdIn.toFixed(3)),
    pipeIdIn: Number(Math.max(0, pipeIdIn).toFixed(3)),
    label: shortDesc,
  };
}

function isPermanentBarrierKind(kind: string): boolean {
  const k = String(kind || '').toLowerCase();
  return (
    k === 'bridge_plug' ||
    k === 'cibp' ||
    k === 'cement_plug' ||
    k === 'cement_retainer' ||
    k === 'retainer'
  );
}

/**
 * Computes exact Halliburton Red Book (1029.4) wellbore fluid capacities,
 * annular volumes (with above/below packer split), steel displacement, and
 * interval-by-interval breakdown from Surface (0' MD) to PBTD or TD.
 */
export function computeWellboreVolumes(
  computed: ComputedCompletionModel,
  targetMode: WellboreTargetMode = 'pbtd'
): WellboreVolumeSummary {
  const sidetrack = computed.sidetrack?.enabled ? computed.sidetrack : null;

  // Active-hole permanent barriers (excluding sidetrack-only barriers when parent is evaluated)
  const permanentBarrierTops = computed.barriers
    .filter(
      (b) =>
        !isItemOnSidetrack(b.branch, sidetrack) &&
        isPermanentBarrierKind(b.kind) &&
        Number.isFinite(b.topDepthFt) &&
        b.topDepthFt > 0
    )
    .map((b) => b.topDepthFt)
    .sort((a, b) => a - b);
  const shallowestBarrierTopFt =
    permanentBarrierTops.length > 0 ? permanentBarrierTops[0] : null;

  const deepestCasingShoeFt = computed.casings.reduce(
    (max, c) => Math.max(max, Number.isFinite(c.shoeDepthFt) ? c.shoeDepthFt : 0),
    0
  );
  const deepestOhFt = computed.openHoles.reduce(
    (max, oh) => Math.max(max, Number.isFinite(oh.bottomDepthFt) ? oh.bottomDepthFt : 0),
    0
  );
  const tdMdFt = Math.max(
    Number.isFinite(computed.header.tdMdFt) ? computed.header.tdMdFt : 0,
    deepestOhFt,
    deepestCasingShoeFt,
    0
  );
  const pbtdFt = Number.isFinite(computed.header.pbtdFt) ? computed.header.pbtdFt : 0;

  let bottomMdFt = 0;
  let bottomLabel = 'PBTD';
  let pbtdSource: WellboreBottomSource = 'PBTD';
  let effectiveBarrierTopFt: number | null = null;

  if (targetMode === 'td') {
    bottomMdFt = tdMdFt > 0 ? tdMdFt : pbtdFt > 0 ? pbtdFt : computed.eotFt || 0;
    bottomLabel = 'TD';
    pbtdSource = 'TD';
    if (shallowestBarrierTopFt !== null && shallowestBarrierTopFt < bottomMdFt) {
      effectiveBarrierTopFt = shallowestBarrierTopFt;
    }
  } else if (pbtdFt > 0) {
    bottomMdFt = pbtdFt;
    bottomLabel = 'PBTD';
    pbtdSource = 'PBTD';
    if (shallowestBarrierTopFt !== null && shallowestBarrierTopFt < pbtdFt) {
      effectiveBarrierTopFt = shallowestBarrierTopFt;
    }
  } else if (shallowestBarrierTopFt !== null && shallowestBarrierTopFt > 0) {
    bottomMdFt = shallowestBarrierTopFt;
    bottomLabel = 'Barrier Top';
    pbtdSource = 'Barrier Top';
    effectiveBarrierTopFt = shallowestBarrierTopFt;
  } else {
    bottomMdFt = deepestCasingShoeFt > 0 ? deepestCasingShoeFt : tdMdFt;
    bottomLabel = 'TD (PBTD not set)';
    pbtdSource = 'TD (PBTD not set)';
    effectiveBarrierTopFt = null;
  }

  const eotFt = Math.max(0, Number.isFinite(computed.eotFt) ? computed.eotFt : 0);

  // Shallowest packer depth inside [0, bottomMdFt]
  const packerRows = computed.tubing
    .filter((t) => t.kind === 'packer' && Number.isFinite(t.topDepthFt) && t.topDepthFt > 0)
    .sort((a, b) => a.topDepthFt - b.topDepthFt);
  const rawPackerDepthFt =
    packerRows.length > 0
      ? (packerRows[0].topDepthFt + packerRows[0].bottomDepthFt) / 2
      : null;
  const packerDepthFt =
    rawPackerDepthFt !== null && rawPackerDepthFt > 0 && rawPackerDepthFt < bottomMdFt
      ? rawPackerDepthFt
      : null;

  if (bottomMdFt <= 0.01) {
    return {
      targetMode,
      bottomMdFt: 0,
      bottomLabel,
      pbtdSource,
      effectiveBarrierTopFt,
      eotFt,
      packerDepthFt: null,
      tubingCapacityBbl: 0,
      annulusTotalBbl: 0,
      annulusAbovePackerBbl: 0,
      annulusBelowPackerBbl: 0,
      belowEotCapacityBbl: 0,
      totalActiveCapacityBbl: 0,
      totalEmptyCapacityBbl: 0,
      steelDisplacementBbl: 0,
      tubingCapacityGal: 0,
      tubingCapacityM3: 0,
      annulusTotalGal: 0,
      annulusTotalM3: 0,
      belowEotCapacityGal: 0,
      belowEotCapacityM3: 0,
      totalActiveCapacityGal: 0,
      totalActiveCapacityM3: 0,
      totalEmptyCapacityGal: 0,
      totalEmptyCapacityM3: 0,
      steelDisplacementGal: 0,
      steelDisplacementM3: 0,
      intervals: [],
    };
  }

  // Pre-resolve casing specs with exact API 5CT IDs
  const resolvedCasings = computed.casings
    .map((csg) => {
      const run = getCasingRunInfo(csg);
      const { odIn, idIn } = resolveCasingIdIn(
        csg.size,
        csg.weightPpf,
        csg.grade,
        csg.driftIdIn
      );
      return {
        csg,
        topDepthFt: Math.max(0, run.topDepthFt),
        shoeDepthFt: Math.max(0, csg.shoeDepthFt),
        odIn,
        idIn,
        label: `${csg.size} ${csg.weightPpf}# ${run.isLiner ? 'Liner' : 'Csg'}`,
      };
    })
    .filter((c) => c.shoeDepthFt > c.topDepthFt);

  const resolvedOpenHoles = computed.openHoles
    .map((oh) => {
      const dia = parseOilfieldSizeIn(oh.size);
      return {
        topDepthFt: Math.max(0, oh.topDepthFt),
        bottomDepthFt: Math.max(0, oh.bottomDepthFt),
        diaIn: Number.isFinite(dia) && dia > 0 ? dia : 8.5,
        label: `${oh.size || '8-1/2"'} Open Hole`,
      };
    })
    .filter((oh) => oh.bottomDepthFt > oh.topDepthFt);

  const fallbackOhDia = (() => {
    const parsed = parseOilfieldSizeIn(computed.header.openHoleSizeIn || '');
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
    if (resolvedCasings.length > 0) {
      const deepest = [...resolvedCasings].sort((a, b) => b.shoeDepthFt - a.shoeDepthFt)[0];
      return Number(Math.max(3.5, deepest.idIn - 0.25).toFixed(3));
    }
    return 8.5;
  })();

  const stringRows = computed.tubing.filter(
    (r) => r.kind !== 'datum' && r.kind !== 'hanger' && r.bottomDepthFt > r.topDepthFt
  );

  // Collect & deduplicate depth breakpoints in [0, bottomMdFt]
  const rawPoints: number[] = [0, bottomMdFt];
  const pushBp = (d: number) => {
    if (Number.isFinite(d) && d > 0.01 && d < bottomMdFt - 0.01) {
      rawPoints.push(d);
    }
  };

  resolvedCasings.forEach((c) => {
    pushBp(c.topDepthFt);
    pushBp(c.shoeDepthFt);
  });
  resolvedOpenHoles.forEach((oh) => {
    pushBp(oh.topDepthFt);
    pushBp(oh.bottomDepthFt);
  });
  stringRows.forEach((r) => {
    pushBp(r.topDepthFt);
    pushBp(r.bottomDepthFt);
  });
  pushBp(eotFt);
  if (packerDepthFt !== null) pushBp(packerDepthFt);

  rawPoints.sort((a, b) => a - b);
  const breakpoints: number[] = [];
  for (const pt of rawPoints) {
    if (breakpoints.length === 0 || pt - breakpoints[breakpoints.length - 1] > 0.01) {
      breakpoints.push(pt);
    }
  }
  if (breakpoints[breakpoints.length - 1] < bottomMdFt - 0.01) {
    breakpoints.push(bottomMdFt);
  } else {
    breakpoints[breakpoints.length - 1] = bottomMdFt;
  }

  // Evaluate each elementary sub-interval [zTop, zBot] at midpoint zMid
  let tubingCapacityBbl = 0;
  let annulusTotalBbl = 0;
  let annulusAbovePackerBbl = 0;
  let annulusBelowPackerBbl = 0;
  let belowEotCapacityBbl = 0;
  let totalEmptyCapacityBbl = 0;
  let steelDisplacementBbl = 0;

  const rawIntervals: WellboreVolumeInterval[] = [];

  for (let i = 0; i < breakpoints.length - 1; i++) {
    const zTop = breakpoints[i];
    const zBot = breakpoints[i + 1];
    const lenFt = zBot - zTop;
    if (lenFt <= 0.01) continue;
    const zMid = (zTop + zBot) / 2;

    // 1. Enclosing Wellbore Conduit (innermost covering casing/liner by smallest OD, else Open Hole)
    const coveringCasings = resolvedCasings
      .filter((c) => zMid >= c.topDepthFt - 0.01 && zMid <= c.shoeDepthFt + 0.01)
      .sort((a, b) => a.odIn - b.odIn);

    let wellIdIn: number;
    let conduitLabel: string;
    let isOpenHole = false;

    if (coveringCasings.length > 0) {
      const inner = coveringCasings[0];
      wellIdIn = inner.idIn;
      conduitLabel = inner.label;
    } else {
      isOpenHole = true;
      const coveringOh = resolvedOpenHoles.find(
        (oh) => zMid >= oh.topDepthFt - 0.01 && zMid <= oh.bottomDepthFt + 0.01
      );
      if (coveringOh) {
        wellIdIn = coveringOh.diaIn;
        conduitLabel = coveringOh.label;
      } else {
        wellIdIn = fallbackOhDia;
        conduitLabel = `${computed.header.openHoleSizeIn?.trim() || `${fallbackOhDia.toFixed(3)}"`} Open Hole`;
      }
    }

    // 2. Covering Tubing / Tool String (if zMid <= eotFt)
    const coveringRow =
      zMid <= eotFt + 0.01
        ? stringRows.find((r) => zMid >= r.topDepthFt - 0.01 && zMid <= r.bottomDepthFt + 0.01)
        : undefined;

    const hasString = Boolean(coveringRow);
    let pipeOdIn = 0;
    let pipeIdIn = 0;
    let stringLabel = 'Open Bore (Below EOT)';

    if (coveringRow) {
      const dims = resolveTubingDimensions(coveringRow, wellIdIn);
      pipeOdIn = dims.pipeOdIn;
      pipeIdIn = dims.pipeIdIn;
      stringLabel = dims.label;
    } else if (zMid < eotFt) {
      // Gap above topmost tubing joint (e.g. RKB / Hanger interval 0 -> RKB): treat as cased bore above string
      stringLabel = 'Wellhead / Above Tubing';
    }

    // 3. Exact Halliburton 1029.4 capacities & volumes
    const emptyHoleCapBblPerFt = (wellIdIn * wellIdIn) / HALLIBURTON_CAPACITY_CONST;
    const emptyHoleVolBbl = emptyHoleCapBblPerFt * lenFt;

    const tubingCapBblPerFt = hasString
      ? (pipeIdIn * pipeIdIn) / HALLIBURTON_CAPACITY_CONST
      : 0;
    const tubingVolBbl = tubingCapBblPerFt * lenFt;

    const isBelowEot = !hasString && zMid >= eotFt - 0.01;
    const annulusCapBblPerFt =
      hasString && wellIdIn > pipeOdIn
        ? (wellIdIn * wellIdIn - pipeOdIn * pipeOdIn) / HALLIBURTON_CAPACITY_CONST
        : !hasString && !isBelowEot
        ? emptyHoleCapBblPerFt
        : 0;
    const annulusVolBbl = annulusCapBblPerFt * lenFt;

    const steelDispBbl =
      hasString && pipeOdIn > pipeIdIn
        ? ((pipeOdIn * pipeOdIn - pipeIdIn * pipeIdIn) / HALLIBURTON_CAPACITY_CONST) * lenFt
        : 0;

    const belowEotVolBbl = isBelowEot ? emptyHoleVolBbl : 0;
    const totalActiveVolBbl = tubingVolBbl + annulusVolBbl + belowEotVolBbl;

    tubingCapacityBbl += tubingVolBbl;
    annulusTotalBbl += annulusVolBbl;
    if (annulusVolBbl > 0) {
      if (packerDepthFt === null || zMid < packerDepthFt) {
        annulusAbovePackerBbl += annulusVolBbl;
      } else {
        annulusBelowPackerBbl += annulusVolBbl;
      }
    }
    belowEotCapacityBbl += belowEotVolBbl;
    totalEmptyCapacityBbl += emptyHoleVolBbl;
    steelDisplacementBbl += steelDispBbl;

    rawIntervals.push({
      fromMdFt: zTop,
      toMdFt: zBot,
      lengthFt: lenFt,
      conduitLabel,
      wellIdIn,
      isOpenHole,
      hasString,
      stringLabel,
      pipeOdIn,
      pipeIdIn,
      emptyHoleCapBblPerFt,
      emptyHoleVolBbl,
      tubingCapBblPerFt,
      tubingVolBbl,
      annulusCapBblPerFt,
      annulusVolBbl,
      steelDispBbl,
      belowEotVolBbl,
      totalActiveVolBbl,
    });
  }

  // Merge contiguous intervals with identical conduit & string dimensions
  const intervals: WellboreVolumeInterval[] = [];
  for (const seg of rawIntervals) {
    const prev = intervals[intervals.length - 1];
    if (
      prev &&
      prev.conduitLabel === seg.conduitLabel &&
      Math.abs(prev.wellIdIn - seg.wellIdIn) < 0.001 &&
      prev.hasString === seg.hasString &&
      prev.stringLabel === seg.stringLabel &&
      Math.abs(prev.pipeOdIn - seg.pipeOdIn) < 0.001 &&
      Math.abs(prev.pipeIdIn - seg.pipeIdIn) < 0.001 &&
      Math.abs(prev.toMdFt - seg.fromMdFt) < 0.02
    ) {
      prev.toMdFt = seg.toMdFt;
      prev.lengthFt += seg.lengthFt;
      prev.emptyHoleVolBbl += seg.emptyHoleVolBbl;
      prev.tubingVolBbl += seg.tubingVolBbl;
      prev.annulusVolBbl += seg.annulusVolBbl;
      prev.steelDispBbl += seg.steelDispBbl;
      prev.belowEotVolBbl += seg.belowEotVolBbl;
      prev.totalActiveVolBbl += seg.totalActiveVolBbl;
    } else {
      intervals.push({ ...seg });
    }
  }

  const totalActiveCapacityBbl =
    tubingCapacityBbl + annulusTotalBbl + belowEotCapacityBbl;

  return {
    targetMode,
    bottomMdFt,
    bottomLabel,
    pbtdSource,
    effectiveBarrierTopFt,
    eotFt,
    packerDepthFt,
    tubingCapacityBbl,
    annulusTotalBbl,
    annulusAbovePackerBbl,
    annulusBelowPackerBbl,
    belowEotCapacityBbl,
    totalActiveCapacityBbl,
    totalEmptyCapacityBbl,
    steelDisplacementBbl,
    tubingCapacityGal: bblToGal(tubingCapacityBbl),
    tubingCapacityM3: bblToM3(tubingCapacityBbl),
    annulusTotalGal: bblToGal(annulusTotalBbl),
    annulusTotalM3: bblToM3(annulusTotalBbl),
    belowEotCapacityGal: bblToGal(belowEotCapacityBbl),
    belowEotCapacityM3: bblToM3(belowEotCapacityBbl),
    totalActiveCapacityGal: bblToGal(totalActiveCapacityBbl),
    totalActiveCapacityM3: bblToM3(totalActiveCapacityBbl),
    totalEmptyCapacityGal: bblToGal(totalEmptyCapacityBbl),
    totalEmptyCapacityM3: bblToM3(totalEmptyCapacityBbl),
    steelDisplacementGal: bblToGal(steelDisplacementBbl),
    steelDisplacementM3: bblToM3(steelDisplacementBbl),
    intervals,
  };
}

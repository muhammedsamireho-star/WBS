import {
  ComputedCompletionModel,
  getPerfStatusPalette,
  isItemOnSidetrack,
} from '../types/completionState';
import { resolveToolDriftIdIn } from '../data/oilfieldCatalog';
import { ComputedTrajectory, sampleTrajectoryAtMd } from './directionalSurvey';
import { getCasingRunInfo } from './wellboreGeometry';

export type IntegrityVerdict = 'PASS' | 'WARN' | 'FAIL';

export interface TubularMechanicalRating {
  label: string;
  odIn: number;
  idIn: number;
  wallIn: number;
  grade: string;
  yieldStrengthPsi: number;
  burstPsi: number;
  collapsePsi: number;
  collapseRegime: 'Yield' | 'Plastic' | 'Transition' | 'Elastic';
  bodyYieldKips: number;
}

export interface IntegrityCheckItem {
  id: string;
  title: string;
  valueText: string;
  thresholdText: string;
  verdict: IntegrityVerdict;
  detail: string;
}

export interface ApiEngineeringReport {
  overallVerdict: IntegrityVerdict;
  tubingRating: TubularMechanicalRating | null;
  prodCasingRating: TubularMechanicalRating | null;
  stringAirWeightKips: number;
  buoyedWeightKips: number;
  fluidDensityPpg: number;
  buoyancyFactor: number;
  driftClearanceIn: number | null;
  maxToolOdIn: number | null;
  prodCasingDriftIn: number | null;
  minStringDriftIn: number | null;
  minStringDriftTool: string | null;
  maxWellDls: number;
  maxWellDlsMdFt: number;
  liftZoneDls: number | null;
  liftZoneName: string | null;
  packerZoneDls: number | null;
  checks: IntegrityCheckItem[];
}

function worstVerdict(a: IntegrityVerdict, b: IntegrityVerdict): IntegrityVerdict {
  if (a === 'FAIL' || b === 'FAIL') return 'FAIL';
  if (a === 'WARN' || b === 'WARN') return 'WARN';
  return 'PASS';
}

/**
 * API 5CT Minimum Yield Strength (Yp, psi) by steel grade.
 */
export function getApiGradeYieldPsi(gradeRaw: string): number {
  const g = String(gradeRaw || '').toUpperCase().replace(/\s+/g, '');
  if (g.includes('Q125') || g.includes('Q-125')) return 125000;
  if (g.includes('P110') || g.includes('P-110') || g.includes('110')) return 110000;
  if (g.includes('T95') || g.includes('C95') || g.includes('95')) return 95000;
  if (g.includes('C90') || g.includes('90')) return 90000;
  if (g.includes('L80') || g.includes('N80') || g.includes('13CR') || g.includes('80')) return 80000;
  if (g.includes('C75') || g.includes('75')) return 75000;
  if (g.includes('X56')) return 56000;
  if (g.includes('J55') || g.includes('K55') || g.includes('55')) return 55000;
  if (g.includes('H40') || g.includes('40')) return 40000;
  if (g.includes('INCONEL')) return 120000;
  return 80000;
}

/**
 * Parses fractional oilfield sizes like `9 5/8"`, `3-1/2"`, `7"`, `2-7/8"`.
 */
export function parseOilfieldSizeIn(raw: string): number {
  const cleaned = String(raw || '')
    .replace(/["'”″]/g, '')
    .replace(/-/g, ' ')
    .trim();
  const match = cleaned.match(/(\d+)\s+(\d+)\/(\d+)/);
  if (match) {
    return parseFloat(match[1]) + parseFloat(match[2]) / parseFloat(match[3]);
  }
  const fracOnly = cleaned.match(/(\d+)\/(\d+)/);
  if (fracOnly) {
    return parseFloat(fracOnly[1]) / parseFloat(fracOnly[2]);
  }
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : NaN;
}

/**
 * Estimates nominal wall thickness (in) from OD and linear weight (ppf) when ID is not provided.
 * Uses steel cross-sectional area A = Weight / 3.40 lb/in2-ft.
 */
function estimateWallFromOdAndWeight(odIn: number, weightPpf: number): number {
  if (!Number.isFinite(odIn) || !Number.isFinite(weightPpf) || odIn <= 0 || weightPpf <= 0) {
    return 0.25;
  }
  const areaIn2 = weightPpf / 3.4;
  const innerSq = Math.max(0.01, odIn * odIn - (4 * areaIn2) / Math.PI);
  const idIn = Math.sqrt(innerSq);
  return Math.max(0.08, (odIn - idIn) / 2);
}

/**
 * Computes API 5CT / API TR 5C3 mechanical ratings:
 * - Internal Yield Pressure (Burst) via Barlow with 0.875 wall tolerance factor
 * - Four-Regime Collapse Resistance (Yield, Plastic, Transition, Elastic)
 * - Pipe Body Axial Yield Strength (kips)
 */
export function computeApi5ctTubularRating(params: {
  label: string;
  odIn: number;
  idIn?: number;
  weightPpf?: number;
  grade: string;
}): TubularMechanicalRating | null {
  const { label, odIn, grade } = params;
  if (!Number.isFinite(odIn) || odIn <= 0.5) return null;

  const Yp = getApiGradeYieldPsi(grade);
  let wallIn =
    params.idIn && Number.isFinite(params.idIn) && params.idIn > 0 && params.idIn < odIn
      ? (odIn - params.idIn) / 2
      : estimateWallFromOdAndWeight(odIn, params.weightPpf ?? 9.3);

  wallIn = Math.max(0.08, Math.min(odIn * 0.35, wallIn));
  const idIn = odIn - 2 * wallIn;
  const dt = odIn / wallIn;

  // 1. API 5CT Internal Yield Pressure (Burst) — Barlow with 12.5% API mill tolerance
  const burstPsi = Math.round((0.875 * 2 * Yp * wallIn) / odIn);

  // 2. API TR 5C3 Collapse Factors A, B, C, F, G
  const A =
    2.8762 +
    0.10679e-5 * Yp +
    0.21301e-10 * Yp * Yp -
    0.53132e-16 * Yp * Yp * Yp;
  const B = 0.026233 + 0.50609e-6 * Yp;
  const C = -465.93 + 0.030867 * Yp - 0.10483e-7 * Yp * Yp + 0.36989e-13 * Yp * Yp * Yp;
  const F =
    (46.95e6 * Math.pow((3 * B / A) / (2 + B / A), 3)) /
    (Yp * ((3 * B / A) / (2 + B / A) - B / A) * Math.pow(1 - (3 * B / A) / (2 + B / A), 2));
  const G = (F * B) / A;

  const dtYp = (Math.sqrt(Math.pow(A - 2, 2) + 8 * (B + C / Yp)) + (A - 2)) / (2 * (B + C / Yp));
  const dtPt = (Yp * (A - F)) / (C + Yp * (B - G));
  const dtTe = (2 + B / A) / (3 * B / A);

  let collapsePsi: number;
  let collapseRegime: TubularMechanicalRating['collapseRegime'];

  if (dt <= dtYp) {
    collapsePsi = 2 * Yp * ((dt - 1) / (dt * dt));
    collapseRegime = 'Yield';
  } else if (dt <= dtPt) {
    collapsePsi = Yp * (A / dt - B) - C;
    collapseRegime = 'Plastic';
  } else if (dt <= dtTe) {
    collapsePsi = Yp * (F / dt - G);
    collapseRegime = 'Transition';
  } else {
    collapsePsi = 46.95e6 / (dt * Math.pow(dt - 1, 2));
    collapseRegime = 'Elastic';
  }

  // 3. Pipe Body Yield Strength (kips)
  const areaIn2 = (Math.PI / 4) * (odIn * odIn - idIn * idIn);
  const bodyYieldKips = Math.round((areaIn2 * Yp) / 1000);

  return {
    label,
    odIn: Number(odIn.toFixed(3)),
    idIn: Number(idIn.toFixed(3)),
    wallIn: Number(wallIn.toFixed(3)),
    grade: grade || 'L-80',
    yieldStrengthPsi: Yp,
    burstPsi: Math.max(500, Math.round(burstPsi / 10) * 10),
    collapsePsi: Math.max(300, Math.round(collapsePsi / 10) * 10),
    collapseRegime,
    bodyYieldKips,
  };
}

function extractTubingSpecFromRow(description: string, minIdStr: string) {
  const sizeMatch = description.match(/(\d+(?:-\d+\/\d+|\s+\d+\/\d+)?)\s*"/);
  const odIn = sizeMatch ? parseOilfieldSizeIn(sizeMatch[1]) : 3.5;
  const wtMatch = description.match(/(\d+(?:\.\d+)?)\s*(?:#|ppf|lb)/i);
  const weightPpf = wtMatch ? parseFloat(wtMatch[1]) : 9.3;
  const gradeMatch = description.match(/(Q-?125|P-?110|T-?95|C-?95|C-?90|L-?80|N-?80|13Cr(?:-80)?|J-?55|K-?55|H-?40)/i);
  const grade = gradeMatch ? gradeMatch[1].toUpperCase() : 'L-80';
  const idIn = parseFloat(minIdStr);
  return {
    odIn: Number.isFinite(odIn) ? odIn : 3.5,
    idIn: Number.isFinite(idIn) ? idIn : undefined,
    weightPpf,
    grade,
  };
}

/**
 * Evaluates full live API 5CT/5C3 mechanical integrity, drift clearance, string weight,
 * and directional dogleg / ESP bending envelopes for the active wellbore design.
 */
export function evaluateWellboreIntegrity(
  computed: ComputedCompletionModel,
  trajectory: ComputedTrajectory
): ApiEngineeringReport {
  const checks: IntegrityCheckItem[] = [];

  // 1. Production Tubing API 5CT Ratings (evaluate topmost section for axial tension & weakest section for burst)
  const tubingSections = computed.tubing.filter((t) => t.kind === 'tubing');
  const ratedTubingSections = tubingSections
    .map((row) => {
      const parsed = extractTubingSpecFromRow(row.description, row.minId);
      const rating = computeApi5ctTubularRating({
        label: row.description,
        odIn: parsed.odIn,
        idIn: parsed.idIn,
        weightPpf: parsed.weightPpf,
        grade: parsed.grade,
      });
      return rating ? { row, rating } : null;
    })
    .filter((x): x is { row: (typeof tubingSections)[number]; rating: TubularMechanicalRating } => x !== null);

  const topmostTubing =
    [...ratedTubingSections].sort((a, b) => a.row.topDepthFt - b.row.topDepthFt)[0] ?? null;
  const weakestBurstTubing =
    [...ratedTubingSections].sort((a, b) => a.rating.burstPsi - b.rating.burstPsi)[0] ?? null;
  const tubingRating: TubularMechanicalRating | null =
    weakestBurstTubing?.rating ?? topmostTubing?.rating ?? null;

  // 2. Production Casing API 5CT Rating (API 5CT Table C.28/E.28 drift allowances)
  const getApi5ctCasingDriftAllowance = (odIn: number): number => {
    if (odIn >= 16) return 0.188;
    if (odIn > 8.625) return 0.156;
    return 0.125;
  };

  let prodCasingRating: TubularMechanicalRating | null = null;
  if (computed.prodCasing) {
    const odIn = parseOilfieldSizeIn(computed.prodCasing.size);
    const drift = parseFloat(computed.prodCasing.driftIdIn);
    const apiDriftAllowance = getApi5ctCasingDriftAllowance(odIn);
    const estId = Number.isFinite(drift) ? drift + apiDriftAllowance : undefined;
    prodCasingRating = computeApi5ctTubularRating({
      label: `${computed.prodCasing.size} ${computed.prodCasing.weightPpf}# ${computed.prodCasing.grade}`,
      odIn,
      idIn: estId,
      weightPpf: computed.prodCasing.weightPpf,
      grade: computed.prodCasing.grade,
    });
  }

  // 3. Tubing String Air & Buoyed Weight (configurable fluid density clamped to 6-22 ppg; steel = 65.45 ppg)
  const rawFluidPpg = Number(computed.header.fluidDensityPpg);
  const fluidDensityPpg =
    Number.isFinite(rawFluidPpg) && rawFluidPpg > 0
      ? Number(Math.min(22, Math.max(6, rawFluidPpg)).toFixed(2))
      : 9.5;
  const buoyancyFactor = Number(Math.max(0.5, 1 - fluidDensityPpg / 65.45).toFixed(3));

  const stringAirWeightLbs = computed.tubing.reduce((sum, row) => {
    if (row.kind === 'datum') return sum;
    if (row.kind === 'tubing') {
      const parsed = extractTubingSpecFromRow(row.description, row.minId);
      return sum + row.lengthFt * parsed.weightPpf;
    }
    if (row.kind === 'esp') {
      // Heavy multi-stage pump + seal + motor housing (~40 lb/ft typical 500-series ESP)
      return sum + row.lengthFt * 40;
    }
    if (row.kind === 'packer' || row.kind === 'tac') {
      return sum + row.lengthFt * 22;
    }
    return sum + row.lengthFt * 14;
  }, 0);
  const stringAirWeightKips = Number((stringAirWeightLbs / 1000).toFixed(1));
  const buoyedWeightKips = Number((stringAirWeightKips * buoyancyFactor).toFixed(1));

  // Compute hydrostatic design pressures using TRUE TVD (never MD!) from Minimum Curvature trajectory
  const prodShoeMdFt = computed.prodCasing?.shoeDepthFt ?? computed.header.tdMdFt;
  const prodShoeTvdFt =
    trajectory.stations.length > 0 && prodShoeMdFt > 0
      ? Math.round(sampleTrajectoryAtMd(trajectory, prodShoeMdFt).tvdFt)
      : Math.round(computed.header.tdTvdFt || prodShoeMdFt);
  const eotTvdFt =
    trajectory.stations.length > 0 && computed.eotFt > 0
      ? Math.round(sampleTrajectoryAtMd(trajectory, computed.eotFt).tvdFt)
      : Math.round(Math.min(computed.eotFt, prodShoeTvdFt || computed.eotFt));

  const hydrostaticAtCsgShoePsi = Math.round(0.052 * fluidDensityPpg * Math.max(0, prodShoeTvdFt));
  const hydrostaticAtEotPsi = Math.round(0.052 * fluidDensityPpg * Math.max(0, eotTvdFt));
  const designBurstLoadPsi = Math.round(
    Math.max(2500, Math.max(hydrostaticAtEotPsi, hydrostaticAtCsgShoePsi) * 0.85)
  );

  if (tubingRating && topmostTubing) {
    const burstRating = weakestBurstTubing?.rating ?? tubingRating;
    const tensileRating = topmostTubing.rating;
    const sfBurst = burstRating.burstPsi / Math.max(1, designBurstLoadPsi);
    const sfTensile = tensileRating.bodyYieldKips / Math.max(0.1, stringAirWeightKips);
    const burstVerdict: IntegrityVerdict = sfBurst >= 1.25 ? 'PASS' : sfBurst >= 1.05 ? 'WARN' : 'FAIL';
    const tensileVerdict: IntegrityVerdict =
      sfTensile >= 1.5 ? 'PASS' : sfTensile >= 1.15 ? 'WARN' : 'FAIL';
    const tbgVerdict = worstVerdict(burstVerdict, tensileVerdict);
    const isTaperedDiff =
      weakestBurstTubing && weakestBurstTubing.row.id !== topmostTubing.row.id;
    checks.push({
      id: 'tbg-burst-collapse',
      title: 'Tubing API 5CT Envelope',
      valueText: `Burst ${burstRating.burstPsi.toLocaleString()} · Collapse ${burstRating.collapsePsi.toLocaleString()} psi`,
      thresholdText: `Burst SF ${sfBurst.toFixed(2)}× · Axial ${sfTensile.toFixed(1)}× (${tensileRating.grade})`,
      verdict: tbgVerdict,
      detail: `${burstRating.odIn}" OD × ${burstRating.wallIn}" WT (${burstRating.collapseRegime}) · Top-joint yield ${tensileRating.bodyYieldKips}k${
        isTaperedDiff ? ` (${tensileRating.odIn}" ${tensileRating.grade})` : ''
      } vs ${stringAirWeightKips}k air (${buoyedWeightKips}k buoyed @ ${fluidDensityPpg} ppg)`,
    });
  }

  if (prodCasingRating) {
    const sfCollapse = prodCasingRating.collapsePsi / Math.max(1, hydrostaticAtCsgShoePsi);
    const csgVerdict: IntegrityVerdict =
      sfCollapse >= 1.125 ? 'PASS' : sfCollapse >= 1.0 ? 'WARN' : 'FAIL';
    checks.push({
      id: 'csg-burst-collapse',
      title: 'Prod. Casing API 5C3',
      valueText: `Burst ${prodCasingRating.burstPsi.toLocaleString()} · Collapse ${prodCasingRating.collapsePsi.toLocaleString()} psi`,
      thresholdText: `Collapse SF ${sfCollapse.toFixed(2)}× @ ${prodShoeTvdFt.toLocaleString()}' TVD`,
      verdict: csgVerdict,
      detail: `${prodCasingRating.label} · ${prodCasingRating.collapseRegime} (${prodCasingRating.wallIn}" WT) · ${hydrostaticAtCsgShoePsi.toLocaleString()} psi hyd @ ${prodShoeTvdFt.toLocaleString()}' TVD (${prodShoeMdFt.toLocaleString()}' MD, ${fluidDensityPpg} ppg)`,
    });
  }

  // 4. Radial Drift Clearance Check (Per-tool against tightest covering casing/liner it actually enters)
  const downholeTools = computed.tubing.filter(
    (t) => t.kind !== 'datum' && t.kind !== 'hanger'
  );
  const parsedToolOds = downholeTools
    .map((t) => ({ row: t, od: parseFloat(t.maxOd) }))
    .filter((x) => Number.isFinite(x.od) && x.od > 0);

  const casingDrifts = computed.casings
    .map((csg) => {
      const runInfo = getCasingRunInfo(csg);
      const topDepthFt = runInfo.isLiner ? runInfo.topDepthFt : 0;
      const explicitDrift = parseFloat(csg.driftIdIn);
      let driftIn = Number.isFinite(explicitDrift) && explicitDrift > 0 ? explicitDrift : NaN;
      if (!Number.isFinite(driftIn)) {
        const odIn = parseOilfieldSizeIn(csg.size);
        if (odIn > 0 && csg.weightPpf > 0) {
          const rated = computeApi5ctTubularRating({
            label: csg.size,
            odIn,
            weightPpf: csg.weightPpf,
            grade: csg.grade,
          });
          if (rated) {
            driftIn = Number((rated.idIn - getApi5ctCasingDriftAllowance(odIn)).toFixed(3));
          }
        }
      }
      return {
        casing: csg,
        isLiner: runInfo.isLiner,
        topDepthFt,
        shoeDepthFt: csg.shoeDepthFt,
        driftIn,
      };
    })
    .filter((c) => Number.isFinite(c.driftIn) && c.driftIn > 0);

  interface GoverningDriftMatch {
    row: (typeof downholeTools)[number];
    od: number;
    casing: (typeof computed.casings)[number];
    isLiner: boolean;
    casingDriftIn: number;
    clearanceIn: number;
    isPackerOrTac: boolean;
    passMinIn: number;
    warnMinIn: number;
    verdict: IntegrityVerdict;
  }

  const verdictRank = (v: IntegrityVerdict): number =>
    v === 'FAIL' ? 2 : v === 'WARN' ? 1 : 0;

  let governingDrift: GoverningDriftMatch | null = null;
  for (const item of parsedToolOds) {
    // A tool run from surface to bottomDepthFt must pass through every casing/liner whose top is above bottomDepthFt
    const covering = casingDrifts.filter((c) => c.topDepthFt < item.row.bottomDepthFt);
    if (covering.length === 0) continue;
    const tightestCasing = covering.reduce((best, cur) =>
      cur.driftIn < best.driftIn ? cur : best
    );
    const clearanceIn = Number((tightestCasing.driftIn - item.od).toFixed(3));
    const isPackerOrTac = item.row.kind === 'packer' || item.row.kind === 'tac';
    // OEM casing-sized packers/TACs are engineered for tight running clearance (>=0.06" PASS, >=0.02" WARN)
    // Pumps, couplings, and other downhole tools require standard annular running clearance (>=0.35" PASS, >=0.12" WARN)
    const passMinIn = isPackerOrTac ? 0.06 : 0.35;
    const warnMinIn = isPackerOrTac ? 0.02 : 0.12;
    const verdict: IntegrityVerdict =
      clearanceIn >= passMinIn ? 'PASS' : clearanceIn >= warnMinIn ? 'WARN' : 'FAIL';

    const candidate: GoverningDriftMatch = {
      row: item.row,
      od: item.od,
      casing: tightestCasing.casing,
      isLiner: tightestCasing.isLiner,
      casingDriftIn: tightestCasing.driftIn,
      clearanceIn,
      isPackerOrTac,
      passMinIn,
      warnMinIn,
      verdict,
    };

    if (!governingDrift) {
      governingDrift = candidate;
    } else {
      const candRank = verdictRank(candidate.verdict);
      const curRank = verdictRank(governingDrift.verdict);
      const candMargin = candidate.clearanceIn - candidate.passMinIn;
      const curMargin = governingDrift.clearanceIn - governingDrift.passMinIn;
      if (candRank > curRank || (candRank === curRank && candMargin < curMargin)) {
        governingDrift = candidate;
      }
    }
  }

  const largestTool = parsedToolOds.sort((a, b) => b.od - a.od)[0] ?? null;
  const prodCasingDriftRaw = computed.prodCasing ? parseFloat(computed.prodCasing.driftIdIn) : NaN;
  const prodCasingDriftIn = governingDrift
    ? governingDrift.casingDriftIn
    : Number.isFinite(prodCasingDriftRaw)
    ? prodCasingDriftRaw
    : NaN;
  const driftClearanceIn = governingDrift ? governingDrift.clearanceIn : null;

  if (governingDrift && driftClearanceIn !== null) {
    checks.push({
      id: 'drift-clearance',
      title: 'Radial Drift Clearance',
      valueText: `${driftClearanceIn.toFixed(3)}" (${driftClearanceIn >= 0 ? '+' : ''}${(driftClearanceIn / 2).toFixed(3)}"/side)`,
      thresholdText: `Tool OD ${governingDrift.od.toFixed(3)}" vs ${governingDrift.casing.size} Drift ${governingDrift.casingDriftIn.toFixed(3)}"${
        governingDrift.isPackerOrTac ? ' (Packer/TAC ≥0.06")' : ''
      }`,
      verdict: governingDrift.verdict,
      detail: `Governing: ${governingDrift.row.description} (@ ${governingDrift.row.topDepthFt.toLocaleString()}'–${governingDrift.row.bottomDepthFt.toLocaleString()}' MD) inside ${governingDrift.casing.size} ${governingDrift.isLiner ? 'liner' : 'casing'}`,
    });
  }

  // 4b. Minimum Internal String Drift ID (Tubing, PSN, X/XN Nipples, Packers, SSD, SSSV)
  const internalDriftCandidates = downholeTools
    .map((t) => {
      const resolved = resolveToolDriftIdIn(t);
      const val = parseFloat(resolved);
      return { row: t, driftIn: Number.isFinite(val) && val > 0 ? val : NaN };
    })
    .filter((x) => Number.isFinite(x.driftIn));
  const tightestDrift =
    internalDriftCandidates.sort((a, b) => a.driftIn - b.driftIn)[0] ?? null;
  const minStringDriftIn = tightestDrift ? Number(tightestDrift.driftIn.toFixed(3)) : null;
  const minStringDriftTool = tightestDrift ? tightestDrift.row.description : null;

  if (tightestDrift && minStringDriftIn !== null) {
    checks.push({
      id: 'string-drift-id',
      title: 'Min String Drift ID',
      valueText: `${minStringDriftIn.toFixed(3)}" pass-through`,
      thresholdText: `${tightestDrift.row.kind.toUpperCase()} @ ${tightestDrift.row.topDepthFt.toLocaleString()}' MD`,
      verdict: minStringDriftIn >= 1.75 ? 'PASS' : 'WARN',
      detail: `Tightest internal restriction: ${tightestDrift.row.description} (API 5CT / no-go bore)`,
    });
  }

  // 5. Dogleg Severity (DLS) & ESP / Packer Bending Check
  const liftRow = computed.espRow ?? computed.pcpRow ?? computed.srpRow ?? null;
  const packerRow = computed.tubing.find((t) => t.kind === 'packer') ?? null;
  const liftZoneDls = liftRow
    ? Number(sampleTrajectoryAtMd(trajectory, (liftRow.topDepthFt + liftRow.bottomDepthFt) / 2).dlsDegPer100Ft.toFixed(2))
    : null;
  const packerZoneDls = packerRow
    ? Number(sampleTrajectoryAtMd(trajectory, packerRow.topDepthFt).dlsDegPer100Ft.toFixed(2))
    : null;

  const espLimitDls = 3.0; // Industry standard ESP housing bending limit (°/100ft)
  const wellLimitDls = 5.0;
  const governingDls = liftRow && liftZoneDls !== null ? liftZoneDls : trajectory.maxDlsDegPer100Ft;
  const dlsLimit = liftRow?.kind === 'esp' ? espLimitDls : wellLimitDls;
  const dlsVerdict: IntegrityVerdict =
    governingDls <= dlsLimit * 0.85
      ? 'PASS'
      : governingDls <= dlsLimit
      ? 'WARN'
      : 'FAIL';

  checks.push({
    id: 'dogleg-check',
    title: liftRow?.kind === 'esp' ? 'ESP Housing Dogleg Check' : 'Trajectory Dogleg Check',
    valueText:
      liftRow && liftZoneDls !== null
        ? `${liftZoneDls.toFixed(2)}°/100' @ ${liftRow.kind.toUpperCase()} (Max ${trajectory.maxDlsDegPer100Ft.toFixed(2)}°)`
        : `Max ${trajectory.maxDlsDegPer100Ft.toFixed(2)}°/100' @ ${Math.round(trajectory.maxDlsMdFt).toLocaleString()}'`,
    thresholdText: `Limit ≤ ${dlsLimit.toFixed(1)}°/100' · Max Inc ${trajectory.maxIncDeg.toFixed(1)}°`,
    verdict: dlsVerdict,
    detail:
      packerZoneDls !== null
        ? `Packer setting zone DLS: ${packerZoneDls.toFixed(2)}°/100' @ ${packerRow?.topDepthFt.toLocaleString()}' MD`
        : `Minimum-curvature survey evaluated across ${trajectory.stations.length} stations`,
  });

  // 6. EOT Submergence & PBTD Barrier Clearance (exclude in-tubing plugs and sidetrack barriers)
  const hasDownholeString = computed.tubing.some((t) => t.kind !== 'datum');
  const casingBarriers = computed.barriers.filter(
    (b) => b.kind !== 'tubing_plug' && !isItemOnSidetrack(b.branch, computed.sidetrack)
  );
  const hasDownholeStop = casingBarriers.length > 0 || computed.header.pbtdFt > 0;
  if (!hasDownholeString || !hasDownholeStop) {
    checks.push({
      id: 'eot-barrier',
      title: 'EOT & Barrier Clearance',
      valueText: !hasDownholeString ? 'Pending tubing string' : 'Pending PBTD / casing plug',
      thresholdText: `EOT ${computed.eotFt.toLocaleString()}' MD · PBTD ${computed.header.pbtdFt.toLocaleString()}' MD`,
      verdict: 'PASS',
      detail: 'Add completion joints and PBTD / casing barriers to verify downhole EOT clearance',
    });
  } else {
    const effectiveBarrierTops = casingBarriers.map((b) => {
      const capFt = b.kind === 'bridge_plug' ? Math.max(0, Number(b.cementCapFt) || 0) : 0;
      return {
        barrier: b,
        capFt,
        effectiveTopFt: Math.max(0, b.topDepthFt - capFt),
      };
    });
    const shallowestBarrier =
      effectiveBarrierTops.length > 0
        ? effectiveBarrierTops.reduce((best, cur) =>
            cur.effectiveTopFt < best.effectiveTopFt ? cur : best
          )
        : null;
    const topBarrier = shallowestBarrier ? shallowestBarrier.effectiveTopFt : computed.header.pbtdFt;
    const eotAboveBarrier = Number((topBarrier - computed.eotFt).toFixed(2));
    const barrierVerdict: IntegrityVerdict =
      eotAboveBarrier >= 50 ? 'PASS' : eotAboveBarrier >= 0 ? 'WARN' : 'FAIL';

    const parentPerfs = computed.perforations.filter(
      (p) => !isItemOnSidetrack(p.branch, computed.sidetrack)
    );
    const hasActiveParentPerf = parentPerfs.some((p) => {
      const pal = getPerfStatusPalette(p.status);
      return !pal.isIsolated && !pal.isCemented;
    });
    const perfNoun = hasActiveParentPerf ? 'producing perf' : 'isolated perf';
    const standoffPrefix = computed.espRow
      ? 'ESP'
      : computed.pcpRow
      ? 'PCP'
      : computed.srpRow || computed.pumpSpecsSrp
      ? 'Pump'
      : 'EOT';

    checks.push({
      id: 'eot-barrier',
      title: 'EOT & Barrier Clearance',
      valueText: `${eotAboveBarrier.toLocaleString()}' above ${
        shallowestBarrier ? 'top casing plug' : 'PBTD'
      }`,
      thresholdText:
        computed.espSubmergenceFt !== null
          ? `${standoffPrefix} ${computed.espSubmergenceFt.toLocaleString()}' above ${perfNoun}`
          : `PBTD ${computed.header.pbtdFt.toLocaleString()}' MD`,
      verdict: barrierVerdict,
      detail: `EOT ${computed.eotFt.toLocaleString()}' MD (${eotTvdFt.toLocaleString()}' TVD) vs ${
        shallowestBarrier
          ? `${shallowestBarrier.barrier.label || 'Top Casing Barrier'} TOC ${topBarrier.toLocaleString()}' MD${
              shallowestBarrier.capFt > 0 ? ` (incl. ${shallowestBarrier.capFt}' cmt cap)` : ''
            }`
          : `PBTD ${topBarrier.toLocaleString()}' MD`
      }`,
    });
  }

  const overallVerdict: IntegrityVerdict = checks.some((c) => c.verdict === 'FAIL')
    ? 'FAIL'
    : checks.some((c) => c.verdict === 'WARN')
    ? 'WARN'
    : 'PASS';

  return {
    overallVerdict,
    tubingRating,
    prodCasingRating,
    stringAirWeightKips,
    buoyedWeightKips,
    fluidDensityPpg,
    buoyancyFactor,
    driftClearanceIn,
    maxToolOdIn: governingDrift ? governingDrift.od : largestTool ? largestTool.od : null,
    prodCasingDriftIn: Number.isFinite(prodCasingDriftIn) ? prodCasingDriftIn : null,
    minStringDriftIn,
    minStringDriftTool,
    maxWellDls: Number(trajectory.maxDlsDegPer100Ft.toFixed(2)),
    maxWellDlsMdFt: trajectory.maxDlsMdFt,
    liftZoneDls,
    liftZoneName: liftRow ? liftRow.kind.toUpperCase() : null,
    packerZoneDls,
    checks,
  };
}

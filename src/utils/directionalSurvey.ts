import { SidetrackSpec, SurveyStationInput } from '../types/completionState';

export interface WellProfileClassification {
  typeLabel: string;
  summary: string;
  maxIncDeg: number;
  finalIncDeg: number;
}

export interface ComputedSurveyStation {
  id: string;
  mdFt: number;
  incDeg: number;
  aziDeg: number;
  tvdFt: number;
  northFt: number;
  eastFt: number;
  vsFt: number;
  dlsDegPer100Ft: number;
  closureDistFt: number;
  closureAziDeg: number;
}

export interface ComputedTrajectory {
  stations: ComputedSurveyStation[];
  vsAzimuthDeg: number;
  tdMdFt: number;
  tdTvdFt: number;
  maxTvdFt: number;
  maxIncDeg: number;
  maxIncMdFt: number;
  maxDlsDegPer100Ft: number;
  maxDlsMdFt: number;
  kopMdFt: number | null;
  bottomNorthFt: number;
  bottomEastFt: number;
  bottomVsFt: number;
  closureDistFt: number;
  closureAziDeg: number;
  minVsFt: number;
  maxVsFt: number;
  minNorthFt: number;
  maxNorthFt: number;
  minEastFt: number;
  maxEastFt: number;
  isSignificantlyDeviated: boolean;
  /** Optional VS tie-in anchor so sidetracks project seamlessly from parent window VS */
  vsOriginVsFt?: number;
  vsOriginNorthFt?: number;
  vsOriginEastFt?: number;
}

export interface TrajectorySample {
  mdFt: number;
  tvdFt: number;
  vsFt: number;
  northFt: number;
  eastFt: number;
  incDeg: number;
  aziDeg: number;
  dlsDegPer100Ft: number;
  /** Unit tangent vector in (vs, tvd) plane pointing downhole */
  tVs: number;
  tTvd: number;
  /** Unit normal vector in (vs, tvd) plane pointing to the "right" of borehole */
  nVs: number;
  nTvd: number;
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function normalizeAzimuth(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function minCurvatureDelta(
  md1: number,
  inc1Deg: number,
  azi1Deg: number,
  md2: number,
  inc2Deg: number,
  azi2Deg: number
): { dTvd: number; dNorth: number; dEast: number; dls: number } {
  const dMd = md2 - md1;
  if (dMd <= 0) {
    return { dTvd: 0, dNorth: 0, dEast: 0, dls: 0 };
  }

  const i1 = inc1Deg * DEG2RAD;
  const i2 = inc2Deg * DEG2RAD;
  const a1 = azi1Deg * DEG2RAD;
  const a2 = azi2Deg * DEG2RAD;

  // Dogleg angle beta (radians)
  const cosBeta = clamp(
    Math.cos(i2 - i1) - Math.sin(i1) * Math.sin(i2) * (1 - Math.cos(a2 - a1)),
    -1,
    1
  );
  const beta = Math.acos(cosBeta);

  // Ratio factor RF = (2 / beta) * tan(beta / 2); guard near 0 and near PI to prevent NaN/Infinity
  const rf =
    beta > 1e-7 && beta < Math.PI - 1e-5
      ? (2 / beta) * Math.tan(beta / 2)
      : 1;

  const halfMdRf = (dMd / 2) * rf;
  const dTvd = halfMdRf * (Math.cos(i1) + Math.cos(i2));
  const dNorth =
    halfMdRf * (Math.sin(i1) * Math.cos(a1) + Math.sin(i2) * Math.cos(a2));
  const dEast =
    halfMdRf * (Math.sin(i1) * Math.sin(a1) + Math.sin(i2) * Math.sin(a2));
  const dls = ((beta * RAD2DEG) / dMd) * 100;

  return { dTvd, dNorth, dEast, dls };
}

/**
 * Computes full API / SPE Minimum Curvature directional survey trajectory.
 */
export function computeMinimumCurvatureTrajectory(
  rawStations: SurveyStationInput[],
  vsAzimuthMode: 'auto' | 'manual' = 'auto',
  manualVsAzimuthDeg = 0,
  fallbackTdMdFt = 8412
): ComputedTrajectory {
  const cleaned = [...rawStations]
    .filter(
      (s) =>
        Number.isFinite(s.mdFt) &&
        Number.isFinite(s.incDeg) &&
        Number.isFinite(s.aziDeg)
    )
    .sort((a, b) => a.mdFt - b.mdFt);

  // Deduplicate equal MDs keeping last entry
  const deduped: SurveyStationInput[] = [];
  for (const st of cleaned) {
    const prev = deduped[deduped.length - 1];
    if (prev && Math.abs(prev.mdFt - st.mdFt) < 0.01) {
      deduped[deduped.length - 1] = st;
    } else {
      deduped.push(st);
    }
  }

  // Ensure surface tie-in at MD = 0
  if (deduped.length === 0) {
    deduped.push(
      { id: 'sv-auto-0', mdFt: 0, incDeg: 0, aziDeg: 0 },
      { id: 'sv-auto-td', mdFt: Math.max(100, fallbackTdMdFt), incDeg: 0, aziDeg: 0 }
    );
  } else if (deduped[0].mdFt > 0.01) {
    deduped.unshift({
      id: 'sv-surface-tie',
      mdFt: 0,
      incDeg: 0,
      aziDeg: deduped[0].aziDeg,
    });
  }

  // First pass: accumulate TVD, North, East, DLS
  const temp: ComputedSurveyStation[] = [];
  let tvd = 0;
  let north = 0;
  let east = 0;

  for (let i = 0; i < deduped.length; i++) {
    const cur = deduped[i];
    let dls = 0;
    if (i > 0) {
      const prev = deduped[i - 1];
      const delta = minCurvatureDelta(
        prev.mdFt,
        prev.incDeg,
        prev.aziDeg,
        cur.mdFt,
        cur.incDeg,
        cur.aziDeg
      );
      tvd += delta.dTvd;
      north += delta.dNorth;
      east += delta.dEast;
      dls = delta.dls;
    }
    const closureDist = Math.hypot(north, east);
    const closureAzi =
      closureDist > 0.01 ? normalizeAzimuth(Math.atan2(east, north) * RAD2DEG) : 0;

    temp.push({
      id: cur.id,
      mdFt: cur.mdFt,
      incDeg: cur.incDeg,
      aziDeg: normalizeAzimuth(cur.aziDeg),
      tvdFt: tvd,
      northFt: north,
      eastFt: east,
      vsFt: 0,
      dlsDegPer100Ft: dls,
      closureDistFt: closureDist,
      closureAziDeg: closureAzi,
    });
  }

  const last = temp[temp.length - 1];
  const resolvedVsAzi =
    vsAzimuthMode === 'manual'
      ? normalizeAzimuth(manualVsAzimuthDeg)
      : last.closureDistFt > 0.5
      ? last.closureAziDeg
      : 0;
  const vsRad = resolvedVsAzi * DEG2RAD;

  let maxIncDeg = 0;
  let maxIncMdFt = 0;
  let maxDlsDegPer100Ft = 0;
  let maxDlsMdFt = 0;
  let kopMdFt: number | null = null;
  let maxTvdFt = 0;
  let minVsFt = 0;
  let maxVsFt = 0;
  let minNorthFt = 0;
  let maxNorthFt = 0;
  let minEastFt = 0;
  let maxEastFt = 0;

  const stations = temp.map((st, idx) => {
    const vsFt = st.northFt * Math.cos(vsRad) + st.eastFt * Math.sin(vsRad);
    if (st.incDeg > maxIncDeg) {
      maxIncDeg = st.incDeg;
      maxIncMdFt = st.mdFt;
    }
    if (st.dlsDegPer100Ft > maxDlsDegPer100Ft) {
      maxDlsDegPer100Ft = st.dlsDegPer100Ft;
      maxDlsMdFt = st.mdFt;
    }
    if (kopMdFt === null && st.incDeg >= 2.0 && idx > 0) {
      kopMdFt = temp[idx - 1].mdFt;
    }
    maxTvdFt = Math.max(maxTvdFt, st.tvdFt);
    minVsFt = Math.min(minVsFt, vsFt);
    maxVsFt = Math.max(maxVsFt, vsFt);
    minNorthFt = Math.min(minNorthFt, st.northFt);
    maxNorthFt = Math.max(maxNorthFt, st.northFt);
    minEastFt = Math.min(minEastFt, st.eastFt);
    maxEastFt = Math.max(maxEastFt, st.eastFt);
    return { ...st, vsFt };
  });

  const bottom = stations[stations.length - 1];

  return {
    stations,
    vsAzimuthDeg: resolvedVsAzi,
    tdMdFt: bottom.mdFt,
    tdTvdFt: bottom.tvdFt,
    maxTvdFt,
    maxIncDeg,
    maxIncMdFt,
    maxDlsDegPer100Ft,
    maxDlsMdFt,
    kopMdFt,
    bottomNorthFt: bottom.northFt,
    bottomEastFt: bottom.eastFt,
    bottomVsFt: bottom.vsFt,
    closureDistFt: bottom.closureDistFt,
    closureAziDeg: bottom.closureAziDeg,
    minVsFt,
    maxVsFt,
    minNorthFt,
    maxNorthFt,
    minEastFt,
    maxEastFt,
    isSignificantlyDeviated: maxIncDeg >= 2.5 || bottom.closureDistFt >= 80,
  };
}

/**
 * Automatically classifies the directional wellbore shape from the actual survey stations
 * (no fixed presets required).
 */
export function classifyWellProfile(traj: ComputedTrajectory): WellProfileClassification {
  const sts = traj.stations;
  const maxInc = traj.maxIncDeg;
  const finalInc = sts.length > 0 ? sts[sts.length - 1].incDeg : 0;

  if (maxInc < 3) {
    return {
      typeLabel: 'Vertical Well',
      summary: `Straight vertical hole (Max Inc ${maxInc.toFixed(1)}°)`,
      maxIncDeg: maxInc,
      finalIncDeg: finalInc,
    };
  }

  if (maxInc < 15) {
    return {
      typeLabel: 'Slight Drift',
      summary: `Mild drift profile (Max Inc ${maxInc.toFixed(1)}° · Final ${finalInc.toFixed(1)}°)`,
      maxIncDeg: maxInc,
      finalIncDeg: finalInc,
    };
  }

  if (maxInc >= 78) {
    return {
      typeLabel: 'Horizontal / High-Angle Lateral',
      summary: `Build to ${maxInc.toFixed(1)}° lateral · Final ${finalInc.toFixed(1)}°`,
      maxIncDeg: maxInc,
      finalIncDeg: finalInc,
    };
  }

  // Detect significant drop back toward vertical (S-Curve) vs build & hold (J-Type)
  const dropDeg = maxInc - finalInc;
  const maxIdx = sts.findIndex((s) => Math.abs(s.incDeg - maxInc) < 0.05);
  let signChanges = 0;
  let lastSlope = 0;
  for (let i = 1; i < sts.length; i++) {
    const dInc = sts[i].incDeg - sts[i - 1].incDeg;
    if (Math.abs(dInc) < 2.5) continue;
    const slope = dInc > 0 ? 1 : -1;
    if (lastSlope !== 0 && slope !== lastSlope) signChanges++;
    lastSlope = slope;
  }

  if (dropDeg >= 10 && maxIdx < sts.length - 1) {
    if (signChanges >= 2) {
      return {
        typeLabel: 'Multi-Curve / Complex Directional',
        summary: `Build → ${maxInc.toFixed(1)}° → Drop to ${finalInc.toFixed(1)}° (${signChanges} bends)`,
        maxIncDeg: maxInc,
        finalIncDeg: finalInc,
      };
    }
    return {
      typeLabel: 'S-Curve (Build & Drop)',
      summary: `Build to ${maxInc.toFixed(1)}° → Drop to ${finalInc.toFixed(1)}°`,
      maxIncDeg: maxInc,
      finalIncDeg: finalInc,
    };
  }

  if (signChanges >= 2) {
    return {
      typeLabel: 'Multi-Curve Directional',
      summary: `Variable inclination up to ${maxInc.toFixed(1)}° (Final ${finalInc.toFixed(1)}°)`,
      maxIncDeg: maxInc,
      finalIncDeg: finalInc,
    };
  }

  return {
    typeLabel: 'J-Type (Build & Hold)',
    summary: `Build to ${maxInc.toFixed(1)}° · Hold near ${finalInc.toFixed(1)}°`,
    maxIncDeg: maxInc,
    finalIncDeg: finalInc,
  };
}

/**
 * Computes a sidetrack (ST) Minimum Curvature trajectory tied exactly to the parent well
 * at `sidetrack.topOfWindowMdFt` in the parent well's Vertical Section plane.
 */
export function computeSidetrackTrajectory(
  parentTraj: ComputedTrajectory,
  sidetrack: SidetrackSpec,
  fallbackTdMdFt?: number
): ComputedTrajectory {
  const tieMd = Math.max(0, Number(sidetrack.topOfWindowMdFt) || 0);
  const tie = sampleTrajectoryAtMd(parentTraj, tieMd);

  const cleaned = [...(sidetrack.survey || [])]
    .filter(
      (s) =>
        Number.isFinite(s.mdFt) &&
        Number.isFinite(s.incDeg) &&
        Number.isFinite(s.aziDeg) &&
        s.mdFt >= tieMd - 0.01
    )
    .sort((a, b) => a.mdFt - b.mdFt);

  // Deduplicate keeping last entry
  const deduped: SurveyStationInput[] = [];
  for (const st of cleaned) {
    const prev = deduped[deduped.length - 1];
    if (prev && Math.abs(prev.mdFt - st.mdFt) < 0.01) {
      deduped[deduped.length - 1] = st;
    } else {
      deduped.push(st);
    }
  }

  // Ensure exact tie-in station at topOfWindowMdFt
  const tieStation: SurveyStationInput =
    deduped.length > 0 && Math.abs(deduped[0].mdFt - tieMd) < 0.01
      ? { ...deduped[0], mdFt: tieMd }
      : {
          id: 'st-tie-in',
          mdFt: tieMd,
          incDeg: tie.incDeg,
          aziDeg: tie.aziDeg,
        };

  const fullList: SurveyStationInput[] =
    deduped.length > 0 && Math.abs(deduped[0].mdFt - tieMd) < 0.01
      ? [tieStation, ...deduped.slice(1)]
      : [tieStation, ...deduped];

  // If parent well is essentially vertical (closure < 15 ft), align Vertical Section plane with the
  // sidetrack's actual kickoff azimuth so a sidetrack drilled e.g. due East (90°) projects at full true build!
  const firstKickStation = fullList.find((s) => s.incDeg >= 1.5);
  const vsAzi =
    parentTraj.closureDistFt >= 15
      ? parentTraj.vsAzimuthDeg
      : firstKickStation
      ? normalizeAzimuth(firstKickStation.aziDeg)
      : parentTraj.vsAzimuthDeg;
  const vsRad = vsAzi * DEG2RAD;

  const targetTd = Math.max(
    tieMd + 100,
    Number(sidetrack.tdMdFt) || 0,
    Number(fallbackTdMdFt) || 0
  );
  if (fullList.length === 1) {
    fullList.push({
      id: 'st-td-auto',
      mdFt: targetTd,
      incDeg: tieStation.incDeg,
      aziDeg: tieStation.aziDeg,
    });
  }

  let tvd = tie.tvdFt;
  let north = tie.northFt;
  let east = tie.eastFt;

  let maxIncDeg = tieStation.incDeg;
  let maxIncMdFt = tieMd;
  let maxDlsDegPer100Ft = 0;
  let maxDlsMdFt = tieMd;
  let kopMdFt: number | null = tieMd;

  let maxTvdFt = tie.tvdFt;
  const firstVs = tie.vsFt;
  let minVsFt = firstVs;
  let maxVsFt = firstVs;
  let minNorthFt = north;
  let maxNorthFt = north;
  let minEastFt = east;
  let maxEastFt = east;

  const stations: ComputedSurveyStation[] = [];
  for (let i = 0; i < fullList.length; i++) {
    const cur = fullList[i];
    let dls = 0;
    if (i > 0) {
      const prev = fullList[i - 1];
      const delta = minCurvatureDelta(
        prev.mdFt,
        prev.incDeg,
        prev.aziDeg,
        cur.mdFt,
        cur.incDeg,
        cur.aziDeg
      );
      tvd += delta.dTvd;
      north += delta.dNorth;
      east += delta.dEast;
      dls = delta.dls;
    }
    // Anchor sidetrack VS to the parent tie-in point so switching VS azimuth on near-vertical parents never detaches the window
    const vsFt =
      tie.vsFt +
      (north - tie.northFt) * Math.cos(vsRad) +
      (east - tie.eastFt) * Math.sin(vsRad);
    const closureDist = Math.hypot(north, east);
    const closureAzi =
      closureDist > 0.01 ? normalizeAzimuth(Math.atan2(east, north) * RAD2DEG) : 0;

    if (cur.incDeg > maxIncDeg) {
      maxIncDeg = cur.incDeg;
      maxIncMdFt = cur.mdFt;
    }
    if (dls > maxDlsDegPer100Ft) {
      maxDlsDegPer100Ft = dls;
      maxDlsMdFt = cur.mdFt;
    }
    maxTvdFt = Math.max(maxTvdFt, tvd);
    minVsFt = Math.min(minVsFt, vsFt);
    maxVsFt = Math.max(maxVsFt, vsFt);
    minNorthFt = Math.min(minNorthFt, north);
    maxNorthFt = Math.max(maxNorthFt, north);
    minEastFt = Math.min(minEastFt, east);
    maxEastFt = Math.max(maxEastFt, east);

    stations.push({
      id: cur.id,
      mdFt: cur.mdFt,
      incDeg: cur.incDeg,
      aziDeg: normalizeAzimuth(cur.aziDeg),
      tvdFt: tvd,
      northFt: north,
      eastFt: east,
      vsFt,
      dlsDegPer100Ft: dls,
      closureDistFt: closureDist,
      closureAziDeg: closureAzi,
    });
  }

  const bottom = stations[stations.length - 1];

  return {
    stations,
    vsAzimuthDeg: vsAzi,
    tdMdFt: bottom.mdFt,
    tdTvdFt: bottom.tvdFt,
    maxTvdFt,
    maxIncDeg,
    maxIncMdFt,
    maxDlsDegPer100Ft,
    maxDlsMdFt,
    kopMdFt,
    bottomNorthFt: bottom.northFt,
    bottomEastFt: bottom.eastFt,
    bottomVsFt: bottom.vsFt,
    closureDistFt: bottom.closureDistFt,
    closureAziDeg: bottom.closureAziDeg,
    minVsFt,
    maxVsFt,
    minNorthFt,
    maxNorthFt,
    minEastFt,
    maxEastFt,
    isSignificantlyDeviated: maxIncDeg >= 2.5 || bottom.closureDistFt >= 80,
    vsOriginVsFt: tie.vsFt,
    vsOriginNorthFt: tie.northFt,
    vsOriginEastFt: tie.eastFt,
  };
}

function interpAngleDeg(a1: number, a2: number, t: number): number {
  let diff = ((a2 - a1 + 540) % 360) - 180;
  return normalizeAzimuth(a1 + diff * t);
}

/**
 * Smoothly interpolates exact borehole position & unit tangent/normal vectors at any MD
 * using Minimum Curvature sub-station integration.
 */
export function sampleTrajectoryAtMd(
  traj: ComputedTrajectory,
  targetMdFt: number
): TrajectorySample {
  const sts = traj.stations;
  const vsRad = traj.vsAzimuthDeg * DEG2RAD;

  if (sts.length === 0) {
    return {
      mdFt: targetMdFt,
      tvdFt: targetMdFt,
      vsFt: 0,
      northFt: 0,
      eastFt: 0,
      incDeg: 0,
      aziDeg: 0,
      dlsDegPer100Ft: 0,
      tVs: 0,
      tTvd: 1,
      nVs: 1,
      nTvd: 0,
    };
  }

  const vsOriginVs = traj.vsOriginVsFt ?? 0;
  const vsOriginN = traj.vsOriginNorthFt ?? 0;
  const vsOriginE = traj.vsOriginEastFt ?? 0;
  const projectVs = (n: number, e: number) =>
    vsOriginVs + (n - vsOriginN) * Math.cos(vsRad) + (e - vsOriginE) * Math.sin(vsRad);

  const md = Math.max(0, targetMdFt);

  // Beyond last survey station: project straight along final inclination & azimuth
  const last = sts[sts.length - 1];
  if (md >= last.mdFt) {
    const extra = md - last.mdFt;
    const iRad = last.incDeg * DEG2RAD;
    const aRad = last.aziDeg * DEG2RAD;
    const tvd = last.tvdFt + extra * Math.cos(iRad);
    const north = last.northFt + extra * Math.sin(iRad) * Math.cos(aRad);
    const east = last.eastFt + extra * Math.sin(iRad) * Math.sin(aRad);
    const vs = projectVs(north, east);
    const tTvdRaw = Math.cos(iRad);
    const tVsRaw =
      Math.sin(iRad) * Math.cos(aRad) * Math.cos(vsRad) +
      Math.sin(iRad) * Math.sin(aRad) * Math.sin(vsRad);
    const mag = Math.hypot(tVsRaw, tTvdRaw) || 1;
    const tVs = tVsRaw / mag;
    const tTvd = tTvdRaw / mag;
    return {
      mdFt: md,
      tvdFt: tvd,
      vsFt: vs,
      northFt: north,
      eastFt: east,
      incDeg: last.incDeg,
      aziDeg: last.aziDeg,
      dlsDegPer100Ft: last.dlsDegPer100Ft,
      tVs,
      tTvd,
      nVs: tTvd,
      nTvd: -tVs,
    };
  }

  // Binary search enclosing interval [lo, lo + 1]
  let lo = 0;
  let hi = sts.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (sts[mid].mdFt <= md) lo = mid;
    else hi = mid;
  }

  const s1 = sts[lo];
  const s2 = sts[hi];
  const span = Math.max(1e-6, s2.mdFt - s1.mdFt);
  const t = clamp((md - s1.mdFt) / span, 0, 1);

  const incDeg = s1.incDeg + (s2.incDeg - s1.incDeg) * t;
  const aziDeg = interpAngleDeg(s1.aziDeg, s2.aziDeg, t);
  const delta = minCurvatureDelta(
    s1.mdFt,
    s1.incDeg,
    s1.aziDeg,
    md,
    incDeg,
    aziDeg
  );

  const tvdFt = s1.tvdFt + delta.dTvd;
  const northFt = s1.northFt + delta.dNorth;
  const eastFt = s1.eastFt + delta.dEast;
  const vsFt = projectVs(northFt, eastFt);

  const iRad = incDeg * DEG2RAD;
  const aRad = aziDeg * DEG2RAD;
  const tTvdRaw = Math.cos(iRad);
  const tVsRaw =
    Math.sin(iRad) * Math.cos(aRad) * Math.cos(vsRad) +
    Math.sin(iRad) * Math.sin(aRad) * Math.sin(vsRad);
  const mag = Math.hypot(tVsRaw, tTvdRaw) || 1;
  const tVs = tVsRaw / mag;
  const tTvd = tTvdRaw / mag;

  return {
    mdFt: md,
    tvdFt,
    vsFt,
    northFt,
    eastFt,
    incDeg,
    aziDeg,
    dlsDegPer100Ft: s2.dlsDegPer100Ft,
    tVs,
    tTvd,
    // Right-hand normal in screen coordinates (X = VS right, Y = TVD down):
    // When borehole goes straight down (tVs=0, tTvd=1), right normal is (1, 0).
    // When borehole goes right (tVs=1, tTvd=0), right/top normal is (0, -1).
    nVs: tTvd,
    nTvd: -tVs,
  };
}

/**
 * Generates dense polyline samples between `startMd` and `endMd` for silky-smooth SVG curves.
 */
export function sampleTrajectoryRange(
  traj: ComputedTrajectory,
  startMdFt: number,
  endMdFt: number,
  stepFt = 120
): TrajectorySample[] {
  const s = Math.max(0, startMdFt);
  const e = Math.max(s, endMdFt);
  if (e - s < 0.1) {
    return [sampleTrajectoryAtMd(traj, s)];
  }

  const mds = new Set<number>([s, e]);
  // Include actual survey station MDs inside range
  for (const st of traj.stations) {
    if (st.mdFt > s && st.mdFt < e) {
      mds.add(st.mdFt);
    }
  }
  const steps = Math.max(2, Math.min(90, Math.ceil((e - s) / stepFt)));
  for (let i = 1; i < steps; i++) {
    mds.add(s + ((e - s) * i) / steps);
  }

  return Array.from(mds)
    .sort((a, b) => a - b)
    .map((m) => sampleTrajectoryAtMd(traj, m));
}

/**
 * Parses pasted Excel / CSV / TXT deviation survey text (`MD  INC  AZI` or multi-column oilfield survey exports).
 * Auto-detects MD / INC / AZI column order from header lines when present, skips units/headers,
 * and handles thousands commas, tabs, semicolons, and spaces for unlimited station rows.
 */
export function parseDeviationSurveyText(rawText: string): {
  stations: SurveyStationInput[];
  skippedLines: number;
} {
  const lines = rawText.split(/\r?\n/);
  const stations: SurveyStationInput[] = [];
  let skippedLines = 0;

  // Optional header column auto-detection (e.g. "Station | MD | INC | AZI | TVD")
  let mdCol = 0;
  let incCol = 1;
  let aziCol = 2;
  let detectedHeader = false;

  const stripThousandsCommas = (s: string): string => {
    let out = s;
    while (/(\d),(\d{3})(?!\d)/.test(out)) {
      out = out.replace(/(\d),(\d{3})(?!\d)/g, '$1$2');
    }
    return out;
  };

  const parseCsvRow = (line: string): string[] => {
    const tokens: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        tokens.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    tokens.push(cur.trim());
    return tokens;
  };

  const splitLineTokens = (line: string): string[] => {
    const cleaned = line.trim();
    // 1. Tab or semicolon delimited (Excel copy-paste / European CSV): safe to strip thousands commas per token
    if (/[\t;]/.test(cleaned)) {
      return cleaned.split(/[\t;]+/).map((s) => stripThousandsCommas(s.trim()));
    }
    // 2. Comma present: distinguish true CSV ("4000,38.5,125" or "\"1,500\",38.5,125")
    //    from whitespace-delimited columns containing thousands commas ("1,500   38.5   125")
    if (cleaned.includes(',')) {
      const csvTokens = parseCsvRow(cleaned);
      const looksLikeWhitespaceWithThousands =
        !cleaned.includes('"') &&
        csvTokens.some((tok) => /^\d{3}\s+\d/.test(tok));
      if (!looksLikeWhitespaceWithThousands && csvTokens.length >= 2) {
        // Inside already-split CSV tokens, any remaining comma came from a quoted value like "1,500"
        return csvTokens.map((tok) => stripThousandsCommas(tok));
      }
      return stripThousandsCommas(cleaned).split(/\s+/).map((s) => s.trim());
    }
    // 3. Space-delimited
    return cleaned.split(/\s+/).map((s) => s.trim());
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) return;

    const rawTokens = splitLineTokens(trimmed);

    // Check if this is a text header row describing column positions
    if (!detectedHeader && /[a-zA-Z]/.test(trimmed)) {
      const lower = rawTokens.map((t) => t.toLowerCase());
      const foundMd = lower.findIndex((t) => /^(md|measured|depth|m\.d)/.test(t));
      const foundInc = lower.findIndex((t) => /^(inc|incl|dev|angle|drift)/.test(t));
      const foundAzi = lower.findIndex((t) => /^(azi|azim|dir|bearing|brg)/.test(t));
      if (foundMd >= 0 && foundInc >= 0) {
        mdCol = foundMd;
        incCol = foundInc;
        aziCol = foundAzi >= 0 ? foundAzi : -1;
        detectedHeader = true;
        skippedLines++;
        return;
      }
    }

    const numericCells = rawTokens.map((p) => {
      const cleanedNum = p.replace(/[^0-9.\-+]/g, '');
      if (!cleanedNum || cleanedNum === '-' || cleanedNum === '+' || cleanedNum === '.') {
        return NaN;
      }
      return parseFloat(cleanedNum);
    });

    let mdFt: number;
    let incDeg: number;
    let aziDeg: number;

    if (detectedHeader && numericCells.length > Math.max(mdCol, incCol)) {
      mdFt = numericCells[mdCol];
      incDeg = numericCells[incCol];
      aziDeg = aziCol >= 0 && Number.isFinite(numericCells[aziCol]) ? numericCells[aziCol] : 0;
    } else {
      const compactNums = numericCells.filter((n) => Number.isFinite(n));
      if (compactNums.length < 2) {
        skippedLines++;
        return;
      }
      mdFt = compactNums[0];
      incDeg = compactNums[1];
      aziDeg = compactNums.length >= 3 ? compactNums[2] : 0;
    }

    if (
      !Number.isFinite(mdFt) ||
      !Number.isFinite(incDeg) ||
      !Number.isFinite(aziDeg) ||
      mdFt < 0 ||
      incDeg < 0 ||
      incDeg > 180
    ) {
      skippedLines++;
      return;
    }

    stations.push({
      id: `sv-imp-${idx}-${Math.round(mdFt * 10)}`,
      mdFt,
      incDeg,
      aziDeg: normalizeAzimuth(aziDeg),
    });
  });

  stations.sort((a, b) => a.mdFt - b.mdFt);
  return { stations, skippedLines };
}

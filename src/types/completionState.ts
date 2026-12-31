export type TubingComponentKind =
  | 'datum'
  | 'hanger'
  | 'sssv'
  | 'tubing'
  | 'pup_joint'
  | 'crossover'
  | 'flow_coupling'
  | 'glv'
  | 'ssd'
  | 'check_valve'
  | 'drain_sub'
  | 'chem_inj'
  | 'packer'
  | 'seal_assembly'
  | 'on_off_tool'
  | 'expansion_joint'
  | 'shear_sub'
  | 'catcher_sub'
  | 'blast_joint'
  | 'nipple'
  | 'psn'
  | 'pdg'
  | 'y_tool'
  | 'tac'
  | 'esp'
  | 'srp'
  | 'pcp'
  | 'perf_sub'
  | 'mud_anchor'
  | 'wleg'
  | 'bull_plug';

export type BarrierKind =
  | 'cement_plug'
  | 'bridge_plug'
  | 'cement_retainer'
  | 'tubing_plug';

export type PerfStatus = 'Producing' | 'Isolated' | 'Cemented' | 'Proposed';

export type HangerType =
  | 'mandrel'
  | 'slip'
  | 'dual'
  | 'esp_feedthrough';

export type PackerProfile =
  | 'hydraulic_retrievable'
  | 'permanent_seal_bore'
  | 'hydrostatic'
  | 'mechanical_tension'
  | 'esp_bypass';

export type SrpSeatMode = 'bottom_hold_down' | 'top_hold_down';

export interface EditableHeader {
  company: string;
  title: string;
  field: string;
  well: string;
  wellAlt: string;
  date: string;
  rig: string;
  latitude: string;
  longitude: string;
  kbFt: number;
  glFt: number;
  rkbFt?: number;
  pbtdFt: number;
  tdMdFt: number;
  tdTvdFt: number;
  targetFormation: string;
  openHoleSizeIn?: string;
  preparedBy?: string;
  reviewedBy?: string;
  approvedBy?: string;
  revision?: string;
  fluidDensityPpg?: number;
}

export interface EditablePumpSpecRow {
  id: string;
  item: string;
  lengthFt: number;
  /** Optional number of rods / joints / units (auto-multiplies by unitLengthFt into lengthFt) */
  qty?: number;
  /** Optional standard length per rod / joint in ft (e.g. 25, 30, 37.5 for API 11B rods) */
  unitLengthFt?: number;
  /** Optional row highlight hex without # (e.g. '92D050' green for Motor row) */
  highlightHex?: string;
  /** Optional side tag printed beside L, ft (e.g. 'New', 'Rebuilt') */
  tag?: string;
}

export interface EditablePumpSpecs {
  enabled: boolean;
  title: string;
  /** Optional callout beside the header banner (e.g. 'QCI Penetrator' or Surface Pumping Unit) */
  sideNote: string;
  /** Header background hex without # (default '0F172A' executive dark slate) */
  headerBgHex: string;
  rows: EditablePumpSpecRow[];
  /** Target PSN row ID in tubing where the Pump Specs Sucker Rod Pump seats (used when Pump Specs is SRP) */
  srpTargetPsnId?: string;
  /** Hold-down orientation at the target PSN for Pump Specs SRP (default: bottom_hold_down) */
  srpSeatMode?: SrpSeatMode;
}

export interface ComputedPumpSpecsSrp {
  targetPsn: ComputedTubingRow;
  seatMode: SrpSeatMode;
  pumpTitle: string;
  pumpLengthFt: number;
  totalAssemblyFt: number;
  surfaceUnit: string;
  rodDesc: string;
  /** Total number of downhole rods / sinker bars / pony rods entered in Pump Specs */
  totalRodQty: number;
  /** Total summed length (ft) of downhole rods / sinker bars / pony rods */
  totalRodLengthFt: number;
  /** Compact summary string for sketch & Excel callouts (e.g. "151 rods · 3,775'") */
  rodSummary: string;
}

/**
 * Infers the standard API 11B / ISO 15136 unit length (ft per rod/joint) from a component description.
 * Steel sucker rods & sinker bars default to 25 ft (or 30 ft when stated), fiberglass rods to 37.5 ft.
 */
export function inferStandardRodLengthFt(item: string, fallbackLengthFt?: number): number {
  const txt = String(item || '');
  const explicitPerUnit = txt.match(/(\d+(?:\.\d+)?)\s*(?:'|ft)\s*\/\s*(?:rod|bar|jt|joint|ea|unit)/i);
  if (explicitPerUnit) {
    const val = parseFloat(explicitPerUnit[1]);
    if (Number.isFinite(val) && val > 0) return val;
  }
  const lower = txt.toLowerCase();
  if (/fiberglass|\bfrp\b/.test(lower)) return 37.5;
  if (/pony\s*rod/.test(lower)) {
    const ponyMatch = txt.match(/[×x]\s*(\d+(?:\.\d+)?)\s*(?:'|ft)/i);
    if (ponyMatch) {
      const val = parseFloat(ponyMatch[1]);
      if (Number.isFinite(val) && val > 0) return val;
    }
    return fallbackLengthFt && fallbackLengthFt > 0 ? fallbackLengthFt : 4;
  }
  if (/polished\s*rod/.test(lower)) {
    const polMatch = txt.match(/[×x]\s*(\d+(?:\.\d+)?)\s*(?:'|ft)/i);
    if (polMatch) {
      const val = parseFloat(polMatch[1]);
      if (Number.isFinite(val) && val > 0) return val;
    }
    return fallbackLengthFt && fallbackLengthFt > 0 ? fallbackLengthFt : 26;
  }
  if (/30'\s*rod|30\s*ft\s*rod/.test(lower)) return 30;
  if (/sucker\s*rod|sinker\s*bar|weight\s*bar|drive\s*rod|rod\s*string|api\s*11b/.test(lower)) {
    return 25;
  }
  return fallbackLengthFt && fallbackLengthFt > 0 ? Number(fallbackLengthFt.toFixed(2)) : 1;
}

/**
 * Identifies downhole rod-string rows (sucker rods, fiberglass rods, sinker bars, pony rods, PCP drive rods)
 * whose quantity counts toward the total rod tally and can auto-fit to PSN depth.
 */
export function isRodCountablePumpRow(row: { item?: string; tag?: string; qty?: number }): boolean {
  const itemLower = String(row.item || '').toLowerCase();
  const tagLower = String(row.tag || '').toLowerCase();
  if (/polished\s*rod|stuffing\s*box|insert\s*pump|tubing\s*pump|hold-down|seating\s*nipple|gas\s*separator|mud\s*anchor|stator|torque\s*anchor|tag\s*bar/.test(itemLower)) {
    return false;
  }
  if (/sucker\s*rod|fiberglass|sinker\s*bar|weight\s*bar|pony\s*rod|drive\s*rod|rod\s*string|continuous\s*rod|corod|api\s*11b/.test(itemLower)) {
    return true;
  }
  if (/^(rod|rods|sinker|pony|drive\s*rod)$/.test(tagLower.trim())) {
    return true;
  }
  return false;
}

export function detectPumpSpecsLiftMode(pumpSpecs?: Partial<EditablePumpSpecs> | null): 'esp' | 'srp' | 'pcp' {
  if (!pumpSpecs) return 'esp';
  const rowsText = (pumpSpecs.rows ?? []).map((r) => `${r.item ?? ''} ${r.tag ?? ''}`).join(' ');
  const combined = `${pumpSpecs.title ?? ''} ${pumpSpecs.sideNote ?? ''} ${rowsText}`.toLowerCase();
  if (
    combined.includes('sucker rod') ||
    combined.includes('(srp)') ||
    /\bsrp\b/.test(combined) ||
    combined.includes('api 11e') ||
    combined.includes('api 11ax') ||
    combined.includes('api 11b') ||
    combined.includes('polished rod') ||
    combined.includes('insert pump') ||
    combined.includes('rotaflex') ||
    combined.includes('mark ii') ||
    combined.includes('conventional')
  ) {
    return 'srp';
  }
  if (
    combined.includes('progressive cavity') ||
    combined.includes('(pcp)') ||
    /\bpcp\b/.test(combined) ||
    combined.includes('iso 15136') ||
    combined.includes('drivehead') ||
    combined.includes('espcp')
  ) {
    return 'pcp';
  }
  return 'esp';
}

export interface EditableSketchLabels {
  departmentSubtitle: string;
  regionSubtitle: string;
  leftPanelTitle: string;
  tubingTableTitle: string;
  eotFooterLabel: string;
  casingTableTitle: string;
  perfTableTitle: string;
  barrierTableTitle: string;
  verificationTitle: string;
  preparedByRole: string;
  preparedBySub: string;
  reviewedByRole: string;
  reviewedBySub: string;
  approvedByRole: string;
  approvedBySub: string;
  footerRightText: string;
}

export function createDefaultSketchLabels(): EditableSketchLabels {
  return {
    departmentSubtitle: 'Petroleum Engineering Department',
    regionSubtitle: 'WESTERN DESERT',
    leftPanelTitle: 'WELLBORE SKETCH',
    tubingTableTitle: '1. Tubing & Artificial Lift String',
    eotFooterLabel: 'End of String',
    casingTableTitle: '2. Casing Architecture',
    perfTableTitle: '3. Perforation Intervals',
    barrierTableTitle: '4. Plugs (Cement / Bridge Plugs)',
    verificationTitle: 'Bottomhole Reference & Engineering Verification',
    preparedByRole: 'PREPARED BY',
    preparedBySub: 'Completion Engineering',
    reviewedByRole: 'REVIEWED BY',
    reviewedBySub: 'Drilling & Operations',
    approvedByRole: 'APPROVED BY',
    approvedBySub: '',
    footerRightText: '',
  };
}

export interface EditableTubingRow {
  id: string;
  itemNo: string;
  joints: string;
  description: string;
  minId: string;
  /** API drift diameter / internal pass-through restriction in inches (for tubing, PSN, X/XN, packer, SSD, etc.) */
  driftId?: string;
  maxOd: string;
  lengthFt: number;
  kind: TubingComponentKind;
  colorHex: string; // Hex without # for shared SVG & Excel color linking
  /** Optional operating state for SSD ('open' | 'closed') or SSSV */
  valveState?: 'open' | 'closed';
  /** Optional API 6A tubing hanger profile subtype */
  hangerType?: HangerType;
  /** Optional API 11D1 / ISO 14310 packer profile subtype */
  packerProfile?: PackerProfile;
  /** Optional equipment vendor / manufacturer (e.g. 'Giant Oil Tools', 'Baker Hughes', 'Halliburton', 'SLB', 'Weatherford') */
  vendor?: string;
  /** Optional catalog model / part code (e.g. 'GIANT-HG-7-312') */
  toolCode?: string;
  /** Operational setting procedure summary (e.g. Hydraulic pressure or Mechanical turns/weight) */
  setMethod?: string;
  /** Setting pressure specification for hydraulic/hydrostatic packers (psi) */
  setPressurePsi?: string;
  /** Setting weight / rotation guidance for mechanical packers */
  setWeightNote?: string;
  /** Operational release procedure summary (e.g. Straight-pull shear release or 1/4-turn RH) */
  releaseMethod?: string;
  /** Release overpull / shear force specification (lbs) */
  releaseForceLbs?: string;
  /** Release / equalization pressure note (psi) */
  releasePressurePsi?: string;
  /** Field-adjustable shear pin / ring configuration note */
  shearPinInfo?: string;
  /** Optional dimensional offset: Top Sub to Top Slips (ft) */
  topSubToTopSlipsFt?: number;
  /** Optional dimensional offset: Top Sub to Mid Element (ft) */
  topSubToMidElementFt?: number;
  /** Optional dimensional offset: Top Sub to Lower Slips (ft) */
  topSubToLowerSlipsFt?: number;
  /** Differential pressure rating (psi) */
  diffPressurePsi?: number;
  /** Maximum operating temperature rating (°F) */
  maxTempF?: number;
  /** Linked PSN row ID when an SRP pump is seated in a specific Pump Seating Nipple */
  seatedPsnId?: string;
  /** Hold-down orientation relative to the seated PSN (default: bottom_hold_down = above/into PSN) */
  srpSeatMode?: SrpSeatMode;
}

export interface EditableCasingRow {
  id: string;
  size: string;
  weightPpf: number;
  grade: string;
  shoeDepthFt: number;
  top: string;
  /** True when hung as a Liner from topDepthFt (TOL) instead of tied back to Surface */
  isLiner?: boolean;
  /** Top of Liner (TOL) depth in ft MD (0 when run to Surface) */
  topDepthFt?: number;
  driftIdIn: string;
  sectionLabel: string;
  colorHex: string;
}

export type HoleBranch = 'parent' | 'sidetrack';

export interface EditablePerfRow {
  id: string;
  code: string;
  zone: string;
  fromFt: number;
  toFt: number;
  status: PerfStatus;
  colorHex: string;
  /** Optional hole branch assignment when a Sidetrack (ST) is enabled ('parent' | 'sidetrack') */
  branch?: HoleBranch;
}

export interface EditableBarrierRow {
  id: string;
  kind: BarrierKind;
  label: string;
  topDepthFt: number;
  bottomDepthFt: number;
  /** Optional dump-bailed cement cap thickness (ft) on top of a Bridge Plug */
  cementCapFt?: number;
  notes: string;
  colorHex: string;
  /** Optional hole branch assignment when a Sidetrack (ST) is enabled ('parent' | 'sidetrack') */
  branch?: HoleBranch;
}

export function isItemOnSidetrack(
  branch: HoleBranch | undefined,
  sidetrack?: SidetrackSpec | null
): boolean {
  return Boolean(sidetrack?.enabled && branch === 'sidetrack');
}

export function isCompletionOnSidetrack(
  sidetrack?: SidetrackSpec | null
): boolean {
  if (!sidetrack?.enabled) return false;
  return sidetrack.completionBranch
    ? sidetrack.completionBranch === 'sidetrack'
    : sidetrack.abandonParentBelowWindow;
}

export interface EditableOpenHoleRow {
  id: string;
  /** Hole / bit diameter string (e.g. '12 1/4"', '8 1/2"', '6 1/8"') */
  size: string;
  topDepthFt: number;
  bottomDepthFt: number;
  /** Optional formation or drilling note (e.g. 'Alamein Dolomite', 'Underreamed') */
  formation?: string;
}

export interface ComputedOpenHoleRow extends EditableOpenHoleRow {
  lengthFt: number;
  diameterIn: number;
}

export interface SurveyStationInput {
  id: string;
  mdFt: number;
  incDeg: number;
  aziDeg: number;
}

export type SidetrackMethod =
  | 'whipstock_window'
  | 'open_hole_sidetrack'
  | 'section_mill';

export interface SidetrackSpec {
  enabled: boolean;
  label: string;
  method: SidetrackMethod;
  topOfWindowMdFt: number;
  bottomOfWindowMdFt?: number;
  whipstockDepthFt?: number;
  abandonParentBelowWindow: boolean;
  /** Which borehole leg the tubing/completion string runs into below Top of Window */
  completionBranch?: HoleBranch;
  tdMdFt: number;
  pbtdFt?: number;
  openHoleSizeIn?: string;
  survey: SurveyStationInput[];
  casings: EditableCasingRow[];
}

export interface CalloutTextOverride {
  title?: string;
  sub?: string;
}

export interface CompletionModel {
  header: EditableHeader;
  labels?: EditableSketchLabels;
  calloutOverrides?: Record<string, CalloutTextOverride>;
  tubing: EditableTubingRow[];
  casings: EditableCasingRow[];
  /** Optional list of one or more Open Hole sections (defaults from last casing shoe to TD using header.openHoleSizeIn) */
  openHoles?: EditableOpenHoleRow[];
  perforations: EditablePerfRow[];
  barriers: EditableBarrierRow[];
  pumpSpecs: EditablePumpSpecs;
  survey: SurveyStationInput[];
  /** Target azimuth for Vertical Section projection ('auto' uses bottomhole closure azimuth) */
  vsAzimuthMode: 'auto' | 'manual';
  vsAzimuthDeg: number;
  /** Optional Sidetrack / Casing Exit (ST) configuration */
  sidetrack?: SidetrackSpec;
}

export interface ComputedTubingRow extends EditableTubingRow {
  topDepthFt: number;
  bottomDepthFt: number;
}

export interface ComputedPerfRow extends EditablePerfRow {
  intervalFt: number;
}

export interface ComputedBarrierRow extends EditableBarrierRow {
  lengthFt: number;
}

export interface ComputedCompletionModel {
  header: EditableHeader & { rkbFt: number };
  labels: EditableSketchLabels;
  calloutOverrides: Record<string, CalloutTextOverride>;
  tubing: ComputedTubingRow[];
  casings: EditableCasingRow[];
  openHoles: ComputedOpenHoleRow[];
  perforations: ComputedPerfRow[];
  barriers: ComputedBarrierRow[];
  pumpSpecs: EditablePumpSpecs;
  pumpSpecsTotalFt: number;
  pumpSpecsLiftMode: 'esp' | 'srp' | 'pcp';
  pumpSpecsSrp: ComputedPumpSpecsSrp | null;
  espLengthAutoLinked: boolean;
  survey: SurveyStationInput[];
  vsAzimuthMode: 'auto' | 'manual';
  vsAzimuthDeg: number;
  sidetrack?: SidetrackSpec;
  eotFt: number;
  prodCasing: EditableCasingRow | null;
  espRow: ComputedTubingRow | null;
  srpRow: ComputedTubingRow | null;
  pcpRow: ComputedTubingRow | null;
  activeLiftType: 'ESP' | 'SRP' | 'PCP' | 'Gas Lift' | 'Natural Flow';
  espClearanceIn: number | null;
  espSubmergenceFt: number | null;
}

export interface EquipmentTemplateMeta {
  kind: TubingComponentKind;
  shortLabel: string;
  category: 'tubular' | 'crossover' | 'valve' | 'packer' | 'bha' | 'pump';
  defaultDescription: string;
  defaultJoints: string;
  defaultMinId: string;
  defaultMaxOd: string;
  defaultLengthFt: number;
  defaultColorHex: string;
  defaultValveState?: 'open' | 'closed';
}

export const EQUIPMENT_LIBRARY: EquipmentTemplateMeta[] = [
  // ── 1. Tubulars, Hangers & Sub-Joints ─────────────────────────────────────
  {
    kind: 'hanger',
    shortLabel: 'Tubing Hanger',
    category: 'tubular',
    defaultDescription: 'ESP Feed-Through Tubing Hanger (API 6A)',
    defaultJoints: '1',
    defaultMinId: '2.992',
    defaultMaxOd: '7.000',
    defaultLengthFt: 1,
    defaultColorHex: '475569',
  },
  {
    kind: 'tubing',
    shortLabel: 'Production Tubing',
    category: 'tubular',
    defaultDescription: '3-1/2" EUE Tubing, 9.3#, L-80',
    defaultJoints: '10',
    defaultMinId: '2.992',
    defaultMaxOd: '4.500',
    defaultLengthFt: 310,
    defaultColorHex: '0284C7',
  },
  {
    kind: 'pup_joint',
    shortLabel: 'Pup Joint',
    category: 'tubular',
    defaultDescription: '3-1/2" EUE Pup Joint, 9.3#, L-80 (6 ft)',
    defaultJoints: '1',
    defaultMinId: '2.992',
    defaultMaxOd: '4.500',
    defaultLengthFt: 6,
    defaultColorHex: '0369A1',
  },
  {
    kind: 'flow_coupling',
    shortLabel: 'Flow Coupling',
    category: 'tubular',
    defaultDescription: '3-1/2" Heavy-Wall Flow Coupling, L-80 (6 ft)',
    defaultJoints: '1',
    defaultMinId: '2.992',
    defaultMaxOd: '4.625',
    defaultLengthFt: 6,
    defaultColorHex: '1E40AF',
  },
  {
    kind: 'blast_joint',
    shortLabel: 'Blast Joint',
    category: 'tubular',
    defaultDescription: '3-1/2" Heavy-Wall Blast Joint, L-80 (20 ft)',
    defaultJoints: '1',
    defaultMinId: '2.992',
    defaultMaxOd: '4.750',
    defaultLengthFt: 20,
    defaultColorHex: '334155',
  },

  // ── 2. Crossovers & Adapters ──────────────────────────────────────────────
  {
    kind: 'crossover',
    shortLabel: 'Crossover (X-Over)',
    category: 'crossover',
    defaultDescription: 'X-Over: 3-1/2" EUE Box × 2-7/8" EUE Pin, L-80',
    defaultJoints: '1',
    defaultMinId: '2.441',
    defaultMaxOd: '4.500',
    defaultLengthFt: 1,
    defaultColorHex: '6D28D9',
  },

  // ── 3. Flow Control, Safety & Injection Valves ────────────────────────────
  {
    kind: 'sssv',
    shortLabel: 'SSSV / TRSSSV',
    category: 'valve',
    defaultDescription: '3-1/2" TRSSSV (Tubing-Retrievable Safety Valve)',
    defaultJoints: '1',
    defaultMinId: '2.750',
    defaultMaxOd: '5.320',
    defaultLengthFt: 6,
    defaultColorHex: 'DC2626',
    defaultValveState: 'open',
  },
  {
    kind: 'ssd',
    shortLabel: 'Sliding Side Door (SSD)',
    category: 'valve',
    defaultDescription: '3-1/2" Sliding Side Door (SSD)',
    defaultJoints: '1',
    defaultMinId: '2.750',
    defaultMaxOd: '4.500',
    defaultLengthFt: 5,
    defaultColorHex: 'EA580C',
    defaultValveState: 'closed',
  },
  {
    kind: 'check_valve',
    shortLabel: 'Check / Standing Valve',
    category: 'valve',
    defaultDescription: '3-1/2" Tubing Check Valve (Ball & Seat)',
    defaultJoints: '1',
    defaultMinId: '2.500',
    defaultMaxOd: '4.500',
    defaultLengthFt: 2,
    defaultColorHex: '0F766E',
  },
  {
    kind: 'drain_sub',
    shortLabel: 'Drain Sub (ESP Drain)',
    category: 'valve',
    defaultDescription: '3-1/2" Shear-Pin Tubing Drain Sub (ESP)',
    defaultJoints: '1',
    defaultMinId: '2.992',
    defaultMaxOd: '4.500',
    defaultLengthFt: 1.5,
    defaultColorHex: '0284C7',
  },
  {
    kind: 'chem_inj',
    shortLabel: 'Chem. Injection Mandrel',
    category: 'valve',
    defaultDescription: '3-1/2" Chemical Injection Mandrel (CIM · 1/4" Line)',
    defaultJoints: '1',
    defaultMinId: '2.992',
    defaultMaxOd: '4.850',
    defaultLengthFt: 4,
    defaultColorHex: '059669',
  },
  {
    kind: 'glv',
    shortLabel: 'Gas Lift Mandrel (GLV)',
    category: 'valve',
    defaultDescription: '3-1/2" Side Pocket Mandrel w/ 1" GLV',
    defaultJoints: '1',
    defaultMinId: '2.750',
    defaultMaxOd: '4.850',
    defaultLengthFt: 10,
    defaultColorHex: '0891B2',
  },

  // ── 4. Packers, Seals, Anchors & Disconnects ──────────────────────────────
  {
    kind: 'packer',
    shortLabel: 'Production Packer',
    category: 'packer',
    defaultDescription: '7" Hydraulic Set Packer, 3 ½" EUE, 23-29 PPF, HNBR',
    defaultJoints: '1',
    defaultMinId: '2.890',
    defaultMaxOd: '5.980',
    defaultLengthFt: 5.58,
    defaultColorHex: '1E293B',
  },
  {
    kind: 'seal_assembly',
    shortLabel: 'Seal Assembly / Locator',
    category: 'packer',
    defaultDescription: '4.00" Locator Tubing Seal Assembly (Anchor Latch)',
    defaultJoints: '1',
    defaultMinId: '2.992',
    defaultMaxOd: '4.500',
    defaultLengthFt: 10,
    defaultColorHex: '334155',
  },
  {
    kind: 'on_off_tool',
    shortLabel: 'On-Off Tool',
    category: 'packer',
    defaultDescription: '3-1/2" On-Off Sealing Connector w/ 2.75" X-Profile',
    defaultJoints: '1',
    defaultMinId: '2.750',
    defaultMaxOd: '4.625',
    defaultLengthFt: 3,
    defaultColorHex: '475569',
  },
  {
    kind: 'expansion_joint',
    shortLabel: 'Expansion / Travel Joint',
    category: 'packer',
    defaultDescription: '3-1/2" Telescoping Expansion Joint (10 ft Stroke)',
    defaultJoints: '1',
    defaultMinId: '2.992',
    defaultMaxOd: '4.750',
    defaultLengthFt: 14,
    defaultColorHex: '4338CA',
  },
  {
    kind: 'tac',
    shortLabel: 'Tubing Anchor (TAC)',
    category: 'packer',
    defaultDescription: '7" x 2-7/8" Tubing Anchor Catcher (TAC)',
    defaultJoints: '1',
    defaultMinId: '2.441',
    defaultMaxOd: '5.750',
    defaultLengthFt: 6,
    defaultColorHex: '4F46E5',
  },
  {
    kind: 'shear_sub',
    shortLabel: 'Shear Sub / Safety Joint',
    category: 'packer',
    defaultDescription: '3-1/2" Mechanical Shear-Out Safety Joint',
    defaultJoints: '1',
    defaultMinId: '2.992',
    defaultMaxOd: '4.500',
    defaultLengthFt: 2,
    defaultColorHex: '991B1B',
  },
  {
    kind: 'catcher_sub',
    shortLabel: 'Catcher Sub (Hydro-Trip)',
    category: 'packer',
    defaultDescription: '3-1/2" Ball Catcher / Hydro-Trip Sub (Hydraulic Packer Set)',
    defaultJoints: '1',
    defaultMinId: '2.867',
    defaultMaxOd: '4.500',
    defaultLengthFt: 2.5,
    defaultColorHex: 'B45309',
  },

  // ── 5. Nipples, Gauges, Bypass & Bottomhole (EOT) ─────────────────────────
  {
    kind: 'psn',
    shortLabel: 'PSN (Seating Nipple)',
    category: 'bha',
    defaultDescription: '3-1/2" PSN (Pump Seating Nipple)',
    defaultJoints: '1',
    defaultMinId: '2.780',
    defaultMaxOd: '4.500',
    defaultLengthFt: 1,
    defaultColorHex: 'D97706',
  },
  {
    kind: 'nipple',
    shortLabel: 'Landing Nipple (X/XN)',
    category: 'bha',
    defaultDescription: '3-1/2" X-Profile Landing Nipple',
    defaultJoints: '1',
    defaultMinId: '2.750',
    defaultMaxOd: '4.500',
    defaultLengthFt: 2,
    defaultColorHex: 'B45309',
  },
  {
    kind: 'pdg',
    shortLabel: 'Downhole Gauge (PDG)',
    category: 'bha',
    defaultDescription: '3-1/2" Permanent Downhole Gauge (PDG) Carrier, 10K',
    defaultJoints: '1',
    defaultMinId: '2.992',
    defaultMaxOd: '5.125',
    defaultLengthFt: 5,
    defaultColorHex: '0E7490',
  },
  {
    kind: 'y_tool',
    shortLabel: 'Y-Tool (ESP Bypass)',
    category: 'bha',
    defaultDescription: '3-1/2" × 2-3/8" Y-Tool ESP Bypass Assembly',
    defaultJoints: '1',
    defaultMinId: '2.313',
    defaultMaxOd: '5.625',
    defaultLengthFt: 5,
    defaultColorHex: '1D4ED8',
  },
  {
    kind: 'perf_sub',
    shortLabel: 'Perf Sub / Gas Anchor',
    category: 'bha',
    defaultDescription: '3-1/2" Perforated Pup Joint / Gas Anchor',
    defaultJoints: '1',
    defaultMinId: '2.992',
    defaultMaxOd: '4.500',
    defaultLengthFt: 10,
    defaultColorHex: '0369A1',
  },
  {
    kind: 'mud_anchor',
    shortLabel: 'Mud Anchor / Sump Pipe',
    category: 'bha',
    defaultDescription: '2-7/8" Mud Anchor / Gas-Liquid Separator Tailpipe',
    defaultJoints: '1',
    defaultMinId: '2.441',
    defaultMaxOd: '3.668',
    defaultLengthFt: 30,
    defaultColorHex: '78350F',
  },
  {
    kind: 'wleg',
    shortLabel: 'Re-Entry Guide (WLEG)',
    category: 'bha',
    defaultDescription: '3-1/2" Wireline Re-Entry Guide (Mule Shoe)',
    defaultJoints: '1',
    defaultMinId: '2.992',
    defaultMaxOd: '4.500',
    defaultLengthFt: 1.5,
    defaultColorHex: '475569',
  },
  {
    kind: 'bull_plug',
    shortLabel: 'Bull Plug (Blind / Pump-Out)',
    category: 'bha',
    defaultDescription: '3-1/2" Blind Bull Plug (EOT Cap)',
    defaultJoints: '1',
    defaultMinId: '—',
    defaultMaxOd: '4.500',
    defaultLengthFt: 1,
    defaultColorHex: '334155',
  },

  // ── 6. Artificial Lift Pumps ──────────────────────────────────────────────
  {
    kind: 'esp',
    shortLabel: 'ESP Assembly',
    category: 'pump',
    defaultDescription: 'ESP Assembly',
    defaultJoints: '1',
    defaultMinId: '—',
    defaultMaxOd: '5.430',
    defaultLengthFt: 50.63,
    defaultColorHex: '1D4ED8',
  },
  {
    kind: 'srp',
    shortLabel: 'Sucker Rod Pump (SRP)',
    category: 'pump',
    defaultDescription: '2-1/2" x 2" Insert Sucker Rod Pump (RHAM)',
    defaultJoints: '1',
    defaultMinId: '2.000',
    defaultMaxOd: '2.875',
    defaultLengthFt: 24,
    defaultColorHex: '7C3AED',
  },
  {
    kind: 'pcp',
    shortLabel: 'PCP Stator/Rotor',
    category: 'pump',
    defaultDescription: 'PCP Assembly (Helical Stator & Rotor)',
    defaultJoints: '1',
    defaultMinId: '2.441',
    defaultMaxOd: '4.500',
    defaultLengthFt: 28,
    defaultColorHex: '0D9488',
  },
];

export interface BarrierTemplateMeta {
  kind: BarrierKind;
  shortLabel: string;
  defaultLabel: string;
  defaultThicknessFt: number;
  defaultColorHex: string;
  defaultNotes: string;
}

export const BARRIER_LIBRARY: BarrierTemplateMeta[] = [
  {
    kind: 'cement_plug',
    shortLabel: 'Cement Plug',
    defaultLabel: 'Balanced Cement Plug',
    defaultThicknessFt: 200,
    defaultColorHex: '475569',
    defaultNotes: 'Class G 15.8 ppg · Tagged & Pressure Tested',
  },
  {
    kind: 'bridge_plug',
    shortLabel: 'Bridge Plug (CIBP/RBP)',
    defaultLabel: '7" Cast Iron Bridge Plug (CIBP)',
    defaultThicknessFt: 6,
    defaultColorHex: '1E293B',
    defaultNotes: 'Permanent Zone Isolation · w/ 20 ft Cement Cap',
  },
  {
    kind: 'cement_retainer',
    shortLabel: 'Cement Retainer (CR)',
    defaultLabel: '7" EZSV Cement Retainer',
    defaultThicknessFt: 6,
    defaultColorHex: '334155',
    defaultNotes: 'Squeeze Cementing Isolation Barrier',
  },
  {
    kind: 'tubing_plug',
    shortLabel: 'Tubing / Nipple Plug',
    defaultLabel: 'PX Blanking Plug in Landing Nipple',
    defaultThicknessFt: 3,
    defaultColorHex: '64748B',
    defaultNotes: 'Slickline-set Mechanical Tubing Plug',
  },
];

/**
 * Unified visual palette for Perforation status across SVG, Deviated Canvas & Excel.
 * - Producing -> Emerald Green
 * - Isolated  -> Slate Gray (per user requirement!)
 * - Cemented  -> Stone/Slate with squeezed-cement diagonal cross-hatch
 * - Proposed  -> Amber Gold
 */
export function getPerfStatusPalette(status: PerfStatus | string): {
  primaryHex: string;
  darkTextHex: string;
  bandFillHex: string;
  bandStrokeHex: string;
  excelRowFillArgb: string;
  badgeText: string;
  isIsolated: boolean;
  isCemented: boolean;
  isProposed: boolean;
} {
  const norm = String(status).toLowerCase();
  if (norm.includes('cement') || norm.includes('squeez')) {
    return {
      primaryHex: '475569',
      darkTextHex: '1E293B',
      bandFillHex: 'E2E8F0',
      bandStrokeHex: '64748B',
      excelRowFillArgb: 'FFCBD5E1',
      badgeText: 'Cemented',
      isIsolated: false,
      isCemented: true,
      isProposed: false,
    };
  }
  if (
    norm.includes('isol') ||
    norm.includes('shut') ||
    norm.includes('plug') ||
    norm.includes('aband')
  ) {
    return {
      primaryHex: '64748B',
      darkTextHex: '334155',
      bandFillHex: 'F1F5F9',
      bandStrokeHex: '94A3B8',
      excelRowFillArgb: 'FFE2E8F0',
      badgeText: 'Isolated',
      isIsolated: true,
      isCemented: false,
      isProposed: false,
    };
  }
  if (norm.includes('prop') || norm.includes('plan') || norm.includes('fut')) {
    return {
      primaryHex: 'D97706',
      darkTextHex: '92400E',
      bandFillHex: 'FFFBEB',
      bandStrokeHex: 'FCD34D',
      excelRowFillArgb: 'FFFEF3C7',
      badgeText: 'Proposed',
      isIsolated: false,
      isCemented: false,
      isProposed: true,
    };
  }
  return {
    primaryHex: '15803D',
    darkTextHex: '052E16',
    bandFillHex: 'ECFDF5',
    bandStrokeHex: '86EFAC',
    excelRowFillArgb: 'FFDCFCE7',
    badgeText: 'Producing',
    isIsolated: false,
    isCemented: false,
    isProposed: false,
  };
}

export function createDefaultPumpSpecs(): EditablePumpSpecs {
  return {
    enabled: true,
    title: 'Proposed ESP Pump Specifications (From Top to Bottom)',
    sideNote: 'QCI Penetrator',
    headerBgHex: '0F172A',
    rows: [
      { id: 'ps-1', item: 'Discharge Sub', lengthFt: 1.3, tag: 'New' },
      { id: 'ps-2', item: 'Bolt On Head: 3 1/2" O.D. 8 rd. EUE', lengthFt: 0.8, tag: 'New' },
      { id: 'ps-3', item: 'SPECTRUM, PUMP, WE1500,, 76 STG', lengthFt: 16.1, tag: 'New' },
      { id: 'ps-4', item: 'SEAL, PS-LSBSB-HL, HSS, 560 ser, SSTH&B, AR, HSS, FER', lengthFt: 8.3, tag: 'New' },
      { id: 'ps-5', item: 'SEAL, PS-BPBSL-HL, HSS, 560 ser, SSTH&B, AR, HSS, FER', lengthFt: 8.3, tag: 'New' },
      {
        id: 'ps-6',
        item: 'MOTOR, 560 SERIES, FULLSTEELLAMINATION, XT1, S, 57 HP, 1873 V',
        lengthFt: 12.2,
        highlightHex: 'ECFDF5',
        tag: 'New',
      },
      { id: 'ps-7', item: 'Motor Adapter', lengthFt: 0.8, tag: 'New' },
      { id: 'ps-8', item: 'Complete Package Of Downhole Sensor 5K', lengthFt: 2.83, tag: 'New' },
    ],
  };
}

export function createDefaultSrpSpecs(): EditablePumpSpecs {
  return {
    enabled: true,
    title: 'Proposed Sucker Rod Pump (SRP) Specifications (API 11AX)',
    sideNote: 'C-456D-305-120 Conventional (API 11E)',
    headerBgHex: '0F172A',
    srpSeatMode: 'top_hold_down',
    rows: [
      { id: 'srp-1', item: 'Polished Rod: 1-1/4" × 26 ft Spray-Metal + Dual Stuffing Box', qty: 1, unitLengthFt: 26.0, lengthFt: 26.0, tag: 'Surface' },
      { id: 'srp-2', item: 'API 11B Sucker Rod String: 7/8" & 3/4" Grade KD (25\'/rod)', qty: 146, unitLengthFt: 25.0, lengthFt: 3650.0, tag: 'Rods' },
      { id: 'srp-3', item: '1-1/2" Sinker Bars (Guided Weight Bars · 25\'/bar)', qty: 5, unitLengthFt: 25.0, lengthFt: 125.0, tag: 'Sinker' },
      { id: 'srp-4', item: 'API 11AX Insert Pump: 25-175-RWAC-24-4 (1.75" Bore · Top Cup HD)', qty: 1, unitLengthFt: 24.0, lengthFt: 24.0, highlightHex: 'ECFDF5', tag: 'Pump' },
      { id: 'srp-5', item: 'API 11AX Top Cup Hold-Down Assembly + Seating Ring (Hung @ PSN)', qty: 1, unitLengthFt: 1.5, lengthFt: 1.5, tag: 'Hold-Down' },
    ],
  };
}

export function createDefaultPcpSpecs(): EditablePumpSpecs {
  return {
    enabled: true,
    title: 'Proposed PCP Pump Specifications (ISO 15136-1)',
    sideNote: 'Weatherford VH-100 Drivehead (100 HP)',
    headerBgHex: '0F172A',
    rows: [
      { id: 'pcp-1', item: 'PCP Stator + Chrome Rotor: 100-1200 (3-1/2" EUE × 4.25" OD · HNBR)', lengthFt: 22.0, highlightHex: 'ECFDF5', tag: 'Pump' },
      { id: 'pcp-2', item: 'Rotor Pony Rod (1" × 10 ft · Precision Tag-Bar Space-Out)', lengthFt: 10.0, tag: 'Space-Out' },
      { id: 'pcp-3', item: 'Tag Bar / Stop Pin Sub (3-1/2" EUE · Bottom Rotor Reference)', lengthFt: 1.5, tag: 'Stop Pin' },
      { id: 'pcp-4', item: 'Torque Anchor (7" × 3-1/2" Mechanical Anti-Rotation No-Turn Tool)', lengthFt: 5.5, tag: 'Anchor' },
      { id: 'pcp-5', item: 'PCP Slotted Intake Sub + Natural Gas Separator (10 ft)', lengthFt: 10.0, tag: 'Intake' },
    ],
  };
}

export function createDefaultCompletionModel(): CompletionModel {
  return {
    header: {
      company: 'El Hamra Oil Company',
      title: 'Proposed Wellbore Sketch',
      field: 'Alamein',
      well: 'AL-54',
      wellAlt: 'AL#54',
      date: 'Dec 26',
      rig: 'NDC-8',
      latitude: `30° 36' 42.5" N`,
      longitude: `28° 44' 18.2" E`,
      kbFt: 378,
      glFt: 348,
      pbtdFt: 6650,
      tdMdFt: 8412,
      tdTvdFt: 8294,
      targetFormation: '',
      openHoleSizeIn: '8 1/2"',
    },
    labels: createDefaultSketchLabels(),
    tubing: [
      {
        id: 'tbg-orkb',
        itemNo: '—',
        joints: '—',
        description: 'O.R.K.B. (Rotary Kelly Bushing)',
        minId: '—',
        maxOd: '—',
        lengthFt: 30,
        kind: 'datum',
        colorHex: '64748B',
      },
      {
        id: 'tbg-1',
        itemNo: '1',
        joints: '1',
        description: 'ESP Feed-Through Tubing Hanger (API 6A)',
        minId: '2.992',
        maxOd: '7.0',
        lengthFt: 1,
        kind: 'hanger',
        colorHex: '475569',
        hangerType: 'esp_feedthrough',
      },
      {
        id: 'tbg-2',
        itemNo: '2',
        joints: '122',
        description: '3-1/2" EUE Tubing, 9.3#, L-80',
        minId: '2.992',
        maxOd: '4.5',
        lengthFt: 3782,
        kind: 'tubing',
        colorHex: '0284C7',
      },
      {
        id: 'tbg-3',
        itemNo: '3',
        joints: '1',
        description: '3-1/2" PSN',
        minId: '2.780',
        maxOd: '4.5',
        lengthFt: 1,
        kind: 'psn',
        colorHex: 'D97706',
      },
      {
        id: 'tbg-4',
        itemNo: '4',
        joints: '3',
        description: '3-1/2" EUE Tubing, 9.3#, L-80',
        minId: '2.992',
        maxOd: '4.5',
        lengthFt: 93,
        kind: 'tubing',
        colorHex: '0284C7',
      },
      {
        id: 'tbg-5',
        itemNo: '5',
        joints: '1',
        description: 'ESP Assembly',
        minId: '—',
        maxOd: '5.43',
        lengthFt: 50.63,
        kind: 'esp',
        colorHex: '1D4ED8',
      },
    ],
    casings: [
      {
        id: 'csg-20',
        size: '20"',
        weightPpf: 106.5,
        grade: 'K-55',
        shoeDepthFt: 40,
        top: 'Surface',
        driftIdIn: '—',
        sectionLabel: 'Conductor Pipe',
        colorHex: '334155',
      },
      {
        id: 'csg-958',
        size: '9 5/8"',
        weightPpf: 47,
        grade: 'L-80',
        shoeDepthFt: 3598,
        top: 'Surface',
        driftIdIn: '—',
        sectionLabel: 'Surface Casing',
        colorHex: '0F172A',
      },
      {
        id: 'csg-7',
        size: '7"',
        weightPpf: 29,
        grade: 'N-80',
        shoeDepthFt: 6750,
        top: 'Surface',
        driftIdIn: '6.059',
        sectionLabel: 'Production Casing',
        colorHex: '0E7490',
      },
    ],
    perforations: [
      {
        id: 'perf-a',
        code: 'A',
        zone: 'Razzak Sand',
        fromFt: 6493,
        toFt: 6510,
        status: 'Producing',
        colorHex: '15803D',
      },
      {
        id: 'perf-b',
        code: 'B',
        zone: 'Razzak Sand',
        fromFt: 6527,
        toFt: 6530,
        status: 'Producing',
        colorHex: '15803D',
      },
    ],
    barriers: [
      {
        id: 'bar-pbtd',
        kind: 'cement_plug',
        label: 'PBTD',
        topDepthFt: 6650,
        bottomDepthFt: 0,
        notes: 'Tagged By SLB E/L',
        colorHex: '475569',
      },
    ],
    pumpSpecs: createDefaultPumpSpecs(),
    survey: [
      { id: 'sv-0', mdFt: 0, incDeg: 0.0, aziDeg: 0.0 },
      { id: 'sv-1', mdFt: 1000, incDeg: 0.8, aziDeg: 42.0 },
      { id: 'sv-2', mdFt: 2000, incDeg: 2.1, aziDeg: 45.0 },
      { id: 'sv-3', mdFt: 3598, incDeg: 5.8, aziDeg: 48.0 },
      { id: 'sv-4', mdFt: 5000, incDeg: 11.4, aziDeg: 51.0 },
      { id: 'sv-5', mdFt: 6500, incDeg: 14.8, aziDeg: 53.0 },
      { id: 'sv-6', mdFt: 6750, incDeg: 15.2, aziDeg: 54.0 },
      { id: 'sv-7', mdFt: 7600, incDeg: 14.0, aziDeg: 55.0 },
      { id: 'sv-8', mdFt: 8412, incDeg: 12.6, aziDeg: 55.0 },
    ],
    vsAzimuthMode: 'auto',
    vsAzimuthDeg: 52,
  };
}

export const DEFAULT_COMPANY_STORAGE_KEY = 'wellcraft_default_company';
export const DEFAULT_COMPANY_NAME = 'El Hamra Oil Company';

export function getSavedDefaultCompany(): string {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(DEFAULT_COMPANY_STORAGE_KEY)?.trim();
      if (saved) return saved;
    } catch {
      // ignore storage errors
    }
  }
  return DEFAULT_COMPANY_NAME;
}

export function createBlankCompletionModel(): CompletionModel {
  const todayStr = new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
  });
  return {
    header: {
      company: getSavedDefaultCompany(),
      title: 'Proposed Wellbore Sketch',
      field: '',
      well: '',
      wellAlt: '',
      date: todayStr,
      rig: '',
      latitude: '',
      longitude: '',
      kbFt: 0,
      glFt: 0,
      pbtdFt: 0,
      tdMdFt: 0,
      tdTvdFt: 0,
      targetFormation: '',
      openHoleSizeIn: '',
    },
    labels: createDefaultSketchLabels(),
    calloutOverrides: {},
    tubing: [
      {
        id: 'tbg-datum',
        itemNo: '—',
        joints: '—',
        description: 'O.R.K.B. (Rotary Kelly Bushing)',
        minId: '—',
        maxOd: '—',
        lengthFt: 0,
        kind: 'datum',
        colorHex: '475569',
      },
    ],
    casings: [],
    openHoles: [],
    perforations: [],
    barriers: [],
    pumpSpecs: {
      enabled: false,
      title: 'Proposed ESP Pump Specifications (From Top to Bottom)',
      sideNote: 'QCI Penetrator',
      headerBgHex: '0F172A',
      rows: [],
    },
    survey: [],
    vsAzimuthMode: 'auto',
    vsAzimuthDeg: 0,
  };
}

export function renumberTubingRows(rows: EditableTubingRow[]): EditableTubingRow[] {
  let idx = 1;
  return rows.map((r) =>
    r.kind === 'datum' ? { ...r, itemNo: '—' } : { ...r, itemNo: String(idx++) }
  );
}

/**
 * Inserts a new Sucker Rod Pump (SRP) directly adjacent to the target PSN
 * (`bottom_hold_down` = immediately above/into PSN; `top_hold_down` = immediately below PSN)
 * and binds `seatedPsnId` + `srpSeatMode`.
 */
export function insertSrpAtPsn(
  tubing: EditableTubingRow[],
  srpRow: EditableTubingRow,
  psnId: string,
  seatMode: SrpSeatMode = 'bottom_hold_down'
): EditableTubingRow[] {
  const psnIdx = tubing.findIndex((r) => r.id === psnId && r.kind === 'psn');
  const linkedSrp: EditableTubingRow = {
    ...srpRow,
    seatedPsnId: psnIdx >= 0 ? psnId : undefined,
    srpSeatMode: seatMode,
  };
  const next = [...tubing];
  if (psnIdx < 0) {
    next.push(linkedSrp);
  } else {
    const insertIdx = seatMode === 'bottom_hold_down' ? psnIdx : psnIdx + 1;
    next.splice(insertIdx, 0, linkedSrp);
  }
  return renumberTubingRows(next);
}

/**
 * Relocates an existing SRP row to sit directly above (bottom_hold_down) or
 * directly below (top_hold_down) its target PSN, keeping cumulative depths & EOT synced.
 */
export function relocateSrpToPsn(
  tubing: EditableTubingRow[],
  srpId: string,
  psnId: string,
  seatMode: SrpSeatMode
): EditableTubingRow[] {
  const existing = tubing.find((r) => r.id === srpId);
  if (!existing) return tubing;
  const withoutSrp = tubing.filter((r) => r.id !== srpId);
  return insertSrpAtPsn(withoutSrp, existing, psnId, seatMode);
}

export function computeCompletionModel(model: CompletionModel): ComputedCompletionModel {
  const rkbFt =
    model.header.rkbFt !== undefined && Number.isFinite(model.header.rkbFt)
      ? Math.max(0, Number(model.header.rkbFt))
      : Math.max(0, model.header.kbFt - model.header.glFt);

  const rawPumpSpecs = model.pumpSpecs ?? {
    enabled: false,
    title: 'ESP Pump Specifications (From Top to Bottom)',
    sideNote: '',
    headerBgHex: '0F172A',
    rows: [],
  };
  const pumpSpecs: EditablePumpSpecs = {
    enabled: Boolean(rawPumpSpecs.enabled),
    title: rawPumpSpecs.title || 'ESP Pump Specifications (From Top to Bottom)',
    sideNote: rawPumpSpecs.sideNote ?? '',
    headerBgHex: (rawPumpSpecs.headerBgHex || '0F172A').replace('#', ''),
    srpTargetPsnId: rawPumpSpecs.srpTargetPsnId,
    srpSeatMode: rawPumpSpecs.srpSeatMode,
    rows: (rawPumpSpecs.rows ?? []).map((r) => {
      const hasExplicitLen =
        r.lengthFt !== undefined && r.lengthFt !== null && Number.isFinite(Number(r.lengthFt));
      const rawLen = hasExplicitLen ? Math.max(0, Number(r.lengthFt)) : 0;
      const hasQtyField = r.qty !== undefined && r.qty !== null && Number.isFinite(Number(r.qty));
      const hasUnit = r.unitLengthFt !== undefined && r.unitLengthFt !== null && Number(r.unitLengthFt) > 0;
      if (hasQtyField) {
        const qty = Math.max(0, Math.round(Number(r.qty)));
        const unitLengthFt = hasUnit
          ? Number(Number(r.unitLengthFt).toFixed(2))
          : inferStandardRodLengthFt(r.item, rawLen);
        // Preserve explicit lengthFt (including 0) when present so editing Length never snaps back or mutates Std Len
        const finalLen = hasExplicitLen
          ? Number(rawLen.toFixed(2))
          : Number((qty * unitLengthFt).toFixed(2));
        return {
          ...r,
          qty,
          unitLengthFt,
          lengthFt: finalLen,
        };
      }
      if (hasUnit) {
        const unitLengthFt = Number(Number(r.unitLengthFt).toFixed(2));
        return {
          ...r,
          qty: hasExplicitLen && rawLen === 0 ? 0 : 1,
          unitLengthFt,
          lengthFt: hasExplicitLen ? Number(rawLen.toFixed(2)) : unitLengthFt,
        };
      }
      return {
        ...r,
        lengthFt: Number(rawLen.toFixed(2)),
      };
    }),
  };
  const pumpSpecsTotalFt = Number(
    pumpSpecs.rows.reduce((sum, r) => sum + (Number(r.lengthFt) || 0), 0).toFixed(2)
  );
  const pumpSpecsLiftMode = detectPumpSpecsLiftMode(pumpSpecs);
  const shouldAutoLinkEsp =
    pumpSpecs.enabled && pumpSpecs.rows.length > 0 && pumpSpecsLiftMode === 'esp';

  let cursor = 0;
  const tubing: ComputedTubingRow[] = model.tubing.map((row, idx) => {
    const rawLen =
      idx === 0 && row.kind === 'datum'
        ? rkbFt
        : row.kind === 'esp' && shouldAutoLinkEsp
        ? pumpSpecsTotalFt
        : Math.max(0, Number(row.lengthFt) || 0);
    const effectiveLen = Number(rawLen.toFixed(2));
    const topDepthFt = Number(cursor.toFixed(2));
    const bottomDepthFt = Number((cursor + effectiveLen).toFixed(2));
    cursor = bottomDepthFt;
    return {
      ...row,
      lengthFt: effectiveLen,
      topDepthFt,
      bottomDepthFt,
    };
  });

  const eotFt = Number(cursor.toFixed(2));
  const perforations: ComputedPerfRow[] = model.perforations.map((p) => {
    const palette = getPerfStatusPalette(p.status);
    return {
      ...p,
      colorHex: palette.primaryHex,
      intervalFt: Math.max(0, p.toFt - p.fromFt),
    };
  });

  const barriers: ComputedBarrierRow[] = (model.barriers ?? []).map((b) => ({
    ...b,
    lengthFt: b.bottomDepthFt > b.topDepthFt ? b.bottomDepthFt - b.topDepthFt : 0,
  }));

  const defaultLabels = createDefaultSketchLabels();
  const labels: EditableSketchLabels = {
    ...defaultLabels,
    ...(model.labels ?? {}),
    approvedBySub: model.labels?.approvedBySub || model.header.company || defaultLabels.approvedBySub,
  };

  const prodCasing =
    model.casings.length > 0
      ? [...model.casings].sort((a, b) => a.shoeDepthFt - b.shoeDepthFt)[model.casings.length - 1]
      : null;

  const parseOhSizeIn = (text: string): number => {
    const s = String(text || '').trim();
    const mixed = s.match(/(\d+)\s*[-\s]\s*(\d+)\s*\/\s*(\d+)/);
    if (mixed) {
      const den = parseInt(mixed[3], 10);
      if (den > 0) return parseInt(mixed[1], 10) + parseInt(mixed[2], 10) / den;
    }
    const dec = s.match(/(\d+(?:\.\d+)?)/);
    return dec ? parseFloat(dec[1]) || 0 : 0;
  };

  const deepestShoeFt = prodCasing ? prodCasing.shoeDepthFt : 0;
  const rawOpenHoles: EditableOpenHoleRow[] =
    model.openHoles !== undefined
      ? model.openHoles
      : model.header.tdMdFt > deepestShoeFt
      ? [
          {
            id: 'oh-primary',
            size: model.header.openHoleSizeIn || '8 1/2"',
            topDepthFt: deepestShoeFt,
            bottomDepthFt: model.header.tdMdFt,
            formation: model.header.targetFormation || '',
          },
        ]
      : [];

  const openHoles: ComputedOpenHoleRow[] = rawOpenHoles
    .map((oh) => {
      const topDepthFt = Math.max(0, Number(oh.topDepthFt) || 0);
      const bottomDepthFt = Math.max(topDepthFt, Number(oh.bottomDepthFt) || 0);
      const size = (oh.size || '8 1/2"').trim();
      return {
        ...oh,
        size,
        topDepthFt,
        bottomDepthFt,
        lengthFt: Number(Math.max(0, bottomDepthFt - topDepthFt).toFixed(2)),
        diameterIn: Number(parseOhSizeIn(size).toFixed(3)),
      };
    })
    .sort((a, b) => a.topDepthFt - b.topDepthFt || a.bottomDepthFt - b.bottomDepthFt);

  const espRow = tubing.find((t) => t.kind === 'esp') ?? null;
  const srpRow = tubing.find((t) => t.kind === 'srp') ?? null;
  const pcpRow = tubing.find((t) => t.kind === 'pcp') ?? null;
  const hasGlv = tubing.some((t) => t.kind === 'glv');

  // Resolve Pump-Specs-driven Sucker Rod Pump seated directly at a Tubing PSN
  let pumpSpecsSrp: ComputedPumpSpecsSrp | null = null;
  if (pumpSpecs.enabled && pumpSpecs.rows.length > 0 && pumpSpecsLiftMode === 'srp') {
    const psnRows = tubing.filter((t) => t.kind === 'psn');
    const targetPsn =
      (pumpSpecs.srpTargetPsnId
        ? psnRows.find((p) => p.id === pumpSpecs.srpTargetPsnId)
        : undefined) ??
      (psnRows.length === 1 ? psnRows[0] : psnRows[psnRows.length - 1]) ??
      null;
    if (targetPsn) {
      const pumpItem =
        pumpSpecs.rows.find(
          (r) =>
            String(r.tag ?? '').toLowerCase() === 'pump' ||
            /insert pump|tubing pump|rod pump|traveling pump|rwac|rhac|rwam|rham|rwbc|rhbc|rwbm|rhbm|rwt|rht|thm|\bth-/i.test(r.item)
        ) ?? pumpSpecs.rows[0];
      const rodItems = pumpSpecs.rows.filter((r) =>
        /rod|sinker|polished/i.test(`${r.item} ${r.tag ?? ''}`)
      );
      const inferredBottomHd =
        !pumpSpecs.rows.some((r) => /top hold-down|top cup|top mech|\brwa|\brha/i.test(`${r.item} ${r.tag ?? ''}`)) &&
        pumpSpecs.rows.some((r) => /bottom hold-down|bot cup|bot mech|\brwb|\brhb|\brwt|\brht/i.test(`${r.item} ${r.tag ?? ''}`));
      const seatMode: SrpSeatMode =
        pumpSpecs.srpSeatMode ?? (inferredBottomHd ? 'bottom_hold_down' : 'top_hold_down');
      const countableRods = pumpSpecs.rows.filter((r) => isRodCountablePumpRow(r));
      let totalRodQty = 0;
      let totalRodLengthFt = 0;
      for (const rr of countableRods) {
        const stdLen =
          rr.unitLengthFt && rr.unitLengthFt > 0
            ? rr.unitLengthFt
            : inferStandardRodLengthFt(rr.item, rr.lengthFt);
        const rowQty =
          rr.qty && rr.qty > 0
            ? rr.qty
            : stdLen > 0 && rr.lengthFt > 0
            ? Math.max(1, Math.round(rr.lengthFt / stdLen))
            : 1;
        totalRodQty += rowQty;
        totalRodLengthFt += Number(rr.lengthFt) || 0;
      }
      totalRodLengthFt = Number(totalRodLengthFt.toFixed(2));
      const rodSummary =
        totalRodQty > 0
          ? `${totalRodQty.toLocaleString()} rod${totalRodQty === 1 ? '' : 's'} · ${totalRodLengthFt.toLocaleString()}'`
          : '';
      pumpSpecsSrp = {
        targetPsn,
        seatMode,
        pumpTitle: pumpItem?.item || 'API 11AX Insert Rod Pump',
        pumpLengthFt: Number(pumpItem?.lengthFt) || 24,
        totalAssemblyFt: pumpSpecsTotalFt,
        surfaceUnit: pumpSpecs.sideNote || 'Surface Pumping Unit',
        rodDesc:
          rodItems.length > 0
            ? rodItems.map((r) => r.item.split(':')[0].trim()).slice(0, 2).join(' + ')
            : 'API 11B Sucker Rod String',
        totalRodQty,
        totalRodLengthFt,
        rodSummary,
      };
    }
  }

  const activeLiftType: ComputedCompletionModel['activeLiftType'] = espRow
    ? 'ESP'
    : srpRow || pumpSpecsSrp
    ? 'SRP'
    : pcpRow
    ? 'PCP'
    : hasGlv
    ? 'Gas Lift'
    : 'Natural Flow';

  const primaryToolRow = espRow ?? srpRow ?? pcpRow ?? tubing.find((t) => t.kind === 'packer') ?? null;
  const driftNum = prodCasing ? parseFloat(prodCasing.driftIdIn) : NaN;
  const toolOdNum = primaryToolRow ? parseFloat(primaryToolRow.maxOd) : NaN;
  const espClearanceIn =
    !Number.isNaN(driftNum) && !Number.isNaN(toolOdNum)
      ? Number((driftNum - toolOdNum).toFixed(3))
      : null;

  const parentPerfs = perforations.filter(
    (p) => !isItemOnSidetrack(p.branch, model.sidetrack)
  );
  const activePerfs = parentPerfs.filter((p) => {
    const pal = getPerfStatusPalette(p.status);
    return !pal.isIsolated && !pal.isCemented;
  });
  const perfPool = activePerfs.length > 0 ? activePerfs : parentPerfs;
  const topPerfFt =
    perfPool.length > 0 ? Math.min(...perfPool.map((p) => p.fromFt)) : null;
  // Use pump intake depth (top of ESP/PCP/SRP or PSN for Pump-Specs SRP) when an artificial lift pump is present, else EOT
  const standoffRefDepthFt =
    espRow?.topDepthFt ??
    pcpRow?.topDepthFt ??
    srpRow?.topDepthFt ??
    pumpSpecsSrp?.targetPsn.topDepthFt ??
    eotFt;
  const espSubmergenceFt =
    topPerfFt !== null ? Number((topPerfFt - standoffRefDepthFt).toFixed(2)) : null;

  const isAeb6Well = /^aeb\s*#?\s*6$/i.test((model.header.well || '').trim());
  const resolvedLatitude =
    (model.header.latitude ?? '').trim() || (isAeb6Well ? `30° 36' 59.156" N` : '');
  const resolvedLongitude =
    (model.header.longitude ?? '').trim() || (isAeb6Well ? `28° 44' 0.734" E` : '');

  return {
    header: {
      ...model.header,
      latitude: resolvedLatitude,
      longitude: resolvedLongitude,
      rkbFt,
    },
    labels,
    calloutOverrides: model.calloutOverrides ?? {},
    tubing,
    casings: model.casings,
    openHoles,
    perforations,
    barriers,
    pumpSpecs,
    pumpSpecsTotalFt,
    pumpSpecsLiftMode,
    pumpSpecsSrp,
    espLengthAutoLinked: shouldAutoLinkEsp && Boolean(espRow),
    survey: model.survey ?? [],
    vsAzimuthMode: model.vsAzimuthMode ?? 'auto',
    vsAzimuthDeg: model.vsAzimuthDeg ?? 0,
    sidetrack: model.sidetrack,
    eotFt,
    prodCasing,
    espRow,
    srpRow,
    pcpRow,
    activeLiftType,
    espClearanceIn,
    espSubmergenceFt,
  };
}

/**
 * Safely merges a persisted or imported CompletionModel with current blank defaults
 * so older local/cloud/JSON records never crash on newly added schema fields.
 */
export function sanitizeCompletionModel(raw: unknown): CompletionModel | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsed = raw as Partial<CompletionModel> & Record<string, unknown>;
  if (
    !parsed.header ||
    typeof parsed.header !== 'object' ||
    !Array.isArray(parsed.tubing) ||
    !Array.isArray(parsed.casings)
  ) {
    return null;
  }
  const blank = createBlankCompletionModel();
  const sanitizedPumpSpecs: EditablePumpSpecs =
    parsed.pumpSpecs && typeof parsed.pumpSpecs === 'object'
      ? {
          ...blank.pumpSpecs,
          ...parsed.pumpSpecs,
          rows: Array.isArray(parsed.pumpSpecs.rows) ? parsed.pumpSpecs.rows : [],
        }
      : blank.pumpSpecs;

  return {
    header: {
      ...blank.header,
      ...parsed.header,
    },
    labels: {
      ...blank.labels!,
      ...(parsed.labels && typeof parsed.labels === 'object' ? parsed.labels : {}),
    },
    tubing: parsed.tubing,
    casings: parsed.casings,
    openHoles: Array.isArray(parsed.openHoles) ? parsed.openHoles : blank.openHoles,
    perforations: Array.isArray(parsed.perforations) ? parsed.perforations : [],
    barriers: Array.isArray(parsed.barriers) ? parsed.barriers : [],
    survey: Array.isArray(parsed.survey) ? parsed.survey : blank.survey,
    vsAzimuthMode: parsed.vsAzimuthMode === 'manual' ? 'manual' : 'auto',
    vsAzimuthDeg: Number.isFinite(Number(parsed.vsAzimuthDeg))
      ? Number(parsed.vsAzimuthDeg)
      : blank.vsAzimuthDeg,
    pumpSpecs: sanitizedPumpSpecs,
    calloutOverrides:
      parsed.calloutOverrides && typeof parsed.calloutOverrides === 'object'
        ? parsed.calloutOverrides
        : undefined,
    sidetrack:
      parsed.sidetrack && typeof parsed.sidetrack === 'object'
        ? {
            ...parsed.sidetrack,
            survey: Array.isArray(parsed.sidetrack.survey) ? parsed.sidetrack.survey : [],
            casings: Array.isArray(parsed.sidetrack.casings) ? parsed.sidetrack.casings : [],
          }
        : undefined,
  };
}

/**
 * Deterministic vertical collision solver for callout labels on a true-scale wellbore diagram.
 */
export function resolveCalloutYPositions(
  targets: { id: string; rawY: number }[],
  minY: number,
  maxY: number,
  minGap: number
): Map<string, number> {
  const sorted = [...targets].sort((a, b) => a.rawY - b.rawY);
  const ys = sorted.map((t) => Math.min(Math.max(t.rawY, minY), maxY));

  for (let i = 1; i < ys.length; i++) {
    if (ys[i] < ys[i - 1] + minGap) {
      ys[i] = ys[i - 1] + minGap;
    }
  }

  if (ys.length > 0 && ys[ys.length - 1] > maxY) {
    ys[ys.length - 1] = maxY;
    for (let i = ys.length - 2; i >= 0; i--) {
      if (ys[i] > ys[i + 1] - minGap) {
        ys[i] = ys[i + 1] - minGap;
      }
    }
  }

  const out = new Map<string, number>();
  sorted.forEach((t, i) => out.set(t.id, ys[i]));
  return out;
}

export interface PerfDisplayRowMeta {
  displayCode: string;
  zoneGroupIndex: number;
  zoneGroupStart: boolean;
  zoneGroupSpan: number;
  displayStatus: string;
  statusGroupStart: boolean;
  statusGroupSpan: number;
}

export interface PerfDisplayZoneGroup<T> {
  code: string;
  zone: string;
  status: PerfStatus;
  displayStatus: string;
  startIndex: number;
  span: number;
  items: T[];
}

/**
 * Groups contiguous perforation intervals sharing the same Formation/Zone name
 * into a single sequential Zone ID (A, B, C, D, E...) and detects bridge-plug
 * isolation ("Isolated by BP") with vertical merge spans for both SVG and Excel tables.
 */
export function buildPerfDisplayGroups<
  T extends {
    code: string;
    zone: string;
    fromFt: number;
    toFt: number;
    status: PerfStatus;
  }
>(
  perforations: T[],
  barriers: { kind: string; topDepthFt: number }[] = []
): {
  rowMeta: PerfDisplayRowMeta[];
  zoneGroups: PerfDisplayZoneGroup<T>[];
} {
  if (perforations.length === 0) return { rowMeta: [], zoneGroups: [] };

  const bpDepths = barriers
    .filter((b) => b.kind === 'bridge_plug' && Number.isFinite(b.topDepthFt) && b.topDepthFt > 0)
    .map((b) => b.topDepthFt);

  const normZone = (z: string) => z.trim().toLowerCase().replace(/\s+/g, ' ');
  const hasGroupedZones = perforations.some(
    (p, i) => i > 0 && normZone(p.zone) !== '' && normZone(p.zone) === normZone(perforations[i - 1].zone)
  );

  const letterForIndex = (idx: number): string => {
    let n = idx;
    let out = '';
    do {
      out = String.fromCharCode(65 + (n % 26)) + out;
      n = Math.floor(n / 26) - 1;
    } while (n >= 0);
    return out;
  };

  // Build contiguous zone groups
  const zoneGroups: PerfDisplayZoneGroup<T>[] = [];
  const rowMeta: PerfDisplayRowMeta[] = new Array(perforations.length);

  let i = 0;
  while (i < perforations.length) {
    const first = perforations[i];
    const zKey = normZone(first.zone);
    let end = i + 1;
    while (
      end < perforations.length &&
      zKey !== '' &&
      normZone(perforations[end].zone) === zKey
    ) {
      end += 1;
    }
    const span = end - i;
    const gIdx = zoneGroups.length;
    const displayCode = hasGroupedZones
      ? letterForIndex(gIdx)
      : (first.code || letterForIndex(gIdx)).trim();

    const firstPal = getPerfStatusPalette(first.status);
    const firstIsolatedByBp =
      firstPal.isIsolated && bpDepths.some((bpTop) => bpTop < first.fromFt);
    const firstDisplayStatus = firstIsolatedByBp
      ? 'Isolated by BP'
      : firstPal.isCemented
      ? `⊞ ${firstPal.badgeText}`
      : firstPal.badgeText;

    zoneGroups.push({
      code: displayCode,
      zone: first.zone,
      status: first.status,
      displayStatus: firstDisplayStatus,
      startIndex: i,
      span,
      items: perforations.slice(i, end),
    });

    for (let k = i; k < end; k++) {
      const p = perforations[k];
      const pal = getPerfStatusPalette(p.status);
      const isIsolatedByBp = pal.isIsolated && bpDepths.some((bpTop) => bpTop < p.fromFt);
      const displayStatus = isIsolatedByBp
        ? 'Isolated by BP'
        : pal.isCemented
        ? `⊞ ${pal.badgeText}`
        : pal.badgeText;
      rowMeta[k] = {
        displayCode,
        zoneGroupIndex: gIdx,
        zoneGroupStart: k === i,
        zoneGroupSpan: k === i ? span : 0,
        displayStatus,
        statusGroupStart: true,
        statusGroupSpan: 1,
      };
    }
    i = end;
  }

  // Merge contiguous rows sharing identical status + displayStatus (e.g. all Isolated by BP rows!)
  let s = 0;
  while (s < perforations.length) {
    let sEnd = s + 1;
    while (
      sEnd < perforations.length &&
      perforations[sEnd].status === perforations[s].status &&
      rowMeta[sEnd].displayStatus === rowMeta[s].displayStatus
    ) {
      sEnd += 1;
    }
    const sSpan = sEnd - s;
    for (let k = s; k < sEnd; k++) {
      rowMeta[k].statusGroupStart = k === s;
      rowMeta[k].statusGroupSpan = k === s ? sSpan : 0;
    }
    s = sEnd;
  }

  return { rowMeta, zoneGroups };
}

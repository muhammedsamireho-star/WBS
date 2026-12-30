export interface TubingItem {
  id: string;
  itemNo: string;
  joints: string;
  description: string;
  minId: string;
  maxOd: string;
  lengthFt: number;
  topDepthFt: number;
  highlight?: boolean;
  sketchZone: 'datum' | 'hanger' | 'tubing-upper' | 'psn' | 'tubing-lower' | 'esp';
}

export interface CasingRecord {
  id: string;
  size: string;
  weightPpf: number;
  grade: string;
  shoeDepthFt: number;
  top: string;
  nominalIdIn?: string;
  driftIdIn?: string;
  sketchZone: 'csg-20' | 'csg-958' | 'csg-7';
}

export interface PerforationRecord {
  id: string;
  code: string;
  zone: string;
  fromFt: number;
  toFt: number;
  intervalFt: number;
  status: string;
  sketchZone: 'perf-a';
}

export interface SketchQaFix {
  area: string;
  original: string;
  corrected: string;
}

export const SKETCH_HEADER = {
  company: 'El Hamra Oil Company',
  title: 'Proposed Wellbore Sketch',
  field: 'Alamein',
  well: 'AL-54',
  wellAlt: 'AL#54',
  date: 'Dec 26',
  rig: 'NDC-8',
  kbFt: 378,
  glFt: 348,
  rkbFt: 30,
  pbtdFt: 6700,
  prodShoeFt: 6750,
  tdMdFt: 8412,
  tdTvdFt: 8256,
  targetFormation: 'Dolomite',
  eotFt: 3970,
} as const;

export const TUBING_STRING: TubingItem[] = [
  {
    id: 'tbg-orkb',
    itemNo: '—',
    joints: '—',
    description: 'O.R.K.B. (Rotary Kelly Bushing Elevation)',
    minId: '—',
    maxOd: '—',
    lengthFt: 30,
    topDepthFt: 0,
    sketchZone: 'datum',
  },
  {
    id: 'tbg-1',
    itemNo: '1',
    joints: '1',
    description: 'Tubing Hanger',
    minId: '2.992',
    maxOd: '7.000',
    lengthFt: 1,
    topDepthFt: 30,
    sketchZone: 'hanger',
  },
  {
    id: 'tbg-2',
    itemNo: '2',
    joints: '122',
    description: '3-1/2" EUE Tubing, 9.3 ppf, L-80, CS',
    minId: '2.992',
    maxOd: '4.500',
    lengthFt: 3782,
    topDepthFt: 31,
    sketchZone: 'tubing-upper',
  },
  {
    id: 'tbg-3',
    itemNo: '3',
    joints: '1',
    description: '3-1/2" PSN (Pump Seating Nipple)',
    minId: '2.780',
    maxOd: '4.500',
    lengthFt: 1,
    topDepthFt: 3813,
    highlight: true,
    sketchZone: 'psn',
  },
  {
    id: 'tbg-4',
    itemNo: '4',
    joints: '3',
    description: '3-1/2" EUE Tubing, 9.3 ppf, L-80, CS',
    minId: '2.992',
    maxOd: '4.500',
    lengthFt: 93,
    topDepthFt: 3814,
    sketchZone: 'tubing-lower',
  },
  {
    id: 'tbg-5',
    itemNo: '5',
    joints: '1',
    description: 'ESP Assembly (Electric Submersible Pump)',
    minId: '—',
    maxOd: '5.430',
    lengthFt: 63,
    topDepthFt: 3907,
    highlight: true,
    sketchZone: 'esp',
  },
];

export const CASING_DATA: CasingRecord[] = [
  {
    id: 'csg-20',
    size: '20"',
    weightPpf: 106,
    grade: 'K-55',
    shoeDepthFt: 40,
    top: 'Surface',
    sketchZone: 'csg-20',
  },
  {
    id: 'csg-958',
    size: '9 5/8"',
    weightPpf: 47,
    grade: 'L-80',
    shoeDepthFt: 3598,
    top: 'Surface',
    sketchZone: 'csg-958',
  },
  {
    id: 'csg-7',
    size: '7"',
    weightPpf: 29,
    grade: 'N-80',
    shoeDepthFt: 6750,
    top: 'Surface',
    nominalIdIn: '6.184',
    driftIdIn: '6.059',
    sketchZone: 'csg-7',
  },
];

export const PERFORATION_DATA: PerforationRecord[] = [
  {
    id: 'perf-a',
    code: 'A',
    zone: 'Razzak Sand',
    fromFt: 6492,
    toFt: 6512,
    intervalFt: 20,
    status: 'Producing',
    sketchZone: 'perf-a',
  },
];

export const SKETCH_QA_FIXES: SketchQaFix[] = [
  {
    area: 'Watermark & Layout',
    original: 'Excel "Page 1" print-preview watermark overlapping Perforation Interval header',
    corrected: 'Clean print-ready A4 technical engineering plate with zero watermarks or overlaps',
  },
  {
    area: 'Field Spelling & Title',
    original: '"Alamien" and "Proposed Well bore Sketch"',
    corrected: 'Standardized to "Alamein" and "Proposed Wellbore Sketch"',
  },
  {
    area: 'Depth & Dimensional Formatting',
    original: 'Mixed O.D. decimals (7 / 4.50 / 4.5 / 5.43) and missing foot mark on "@ +/-6750"',
    corrected: 'Uniform 3-decimal inches (7.000 / 4.500 / 5.430) and explicit MD depth units throughout',
  },
  {
    area: 'Schematic Geometry & Labels',
    original: 'Unlabeled 20" & 9 5/8" shoes, detached shoe triangles, unlabeled PSN/ESP, crude open-hole lines',
    corrected: 'Precision CAD-style casing strings, cement sheaths, ESP cable & stages, leader-line callouts, and PBTD plug',
  },
  {
    area: 'Engineering Math Verification',
    original: 'Unverified cumulative depths and ESP drift clearance',
    corrected: 'Verified: 30 + 1 + 3,782 + 1 + 93 + 63 = 3,970\' EOT; 5.430" ESP OD clears 7" 29# drift ID (6.059")',
  },
];

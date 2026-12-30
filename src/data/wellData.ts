export type EventCategory =
  | 'drilling-casing'
  | 'mud-losses'
  | 'hole-instability'
  | 'tests-logging';

export type EventSeverity = 'nominal' | 'caution' | 'critical' | 'verified';

export interface WellPhase {
  id: string;
  index: number;
  title: string;
  shortTitle: string;
  dateRange: string;
  dayStart: number;
  dayEnd: number;
  depthStartFt: number;
  depthEndFt: number;
  holeSize: string;
  casingOrBha: string;
  statusLabel: string;
  severity: EventSeverity;
  summary: string;
  highlights: {
    label: string;
    value: string;
    unit?: string;
    tone?: EventSeverity;
  }[];
  remediation: string;
}

export interface WellboreEvent {
  id: string;
  phaseId: string;
  phaseLabel: string;
  dateWindow: string;
  dayAnchor: number;
  depthMd: number;
  depthEndMd?: number;
  depthLabel: string;
  title: string;
  shortLabel: string;
  category: EventCategory;
  severity: EventSeverity;
  description: string;
  metricValue: string;
  outcome: string;
}

export interface TimeDepthPoint {
  day: number;
  dateLabel: string;
  depthMd: number;
  phaseId: string;
  activity: string;
  markerEventId?: string;
  isFlatTime?: boolean;
  lossVolumeBbl?: number;
}

export const WELL_META = {
  wellName: 'Well AL-54',
  rigName: 'Rig NDC-8',
  campaignWindow: 'Nov 21 – Dec 22',
  totalDays: 32,
  tdMdFt: 8412,
  tdTvdFt: 8256,
  surfaceHoleSize: '12 1/4"',
  surfaceCasingSize: '9 5/8"',
  surfaceShoeFt: 3598,
  prodHoleSize: '8 1/2"',
  prodCasingSize: '7"',
  prodShoeFt: 6750,
  targetFormation: 'Dolomite',
  fitEmwPpg: 12.5,
  maxMudWeightPpg: 10.1,
  stuckPipeNptHrs: 2.0,
  quantifiedLossesBbl: 690, // 400 bbl instability + 290 bbl RIH (+ total losses at 3,753')
} as const;

export const WELL_PHASES: WellPhase[] = [
  {
    id: 'phase-1',
    index: 1,
    title: 'Spud & Surface Section',
    shortTitle: 'Surface Section',
    dateRange: 'Nov 21 – Nov 27',
    dayStart: 1,
    dayEnd: 7,
    depthStartFt: 0,
    depthEndFt: 3598,
    holeSize: '12 1/4" Surface Hole',
    casingOrBha: '9 5/8" Surface Casing · BOP Stack',
    statusLabel: 'Cased & Tested',
    severity: 'verified',
    summary:
      'Rig NDC-8 spudded Well AL-54, drilled the 12 1/4" surface hole cleanly to 3,598\' MD, and successfully ran and cemented the 9 5/8" surface casing with full BOP pressure testing.',
    highlights: [
      { label: 'Section TD', value: '3,598', unit: 'ft MD', tone: 'nominal' },
      { label: 'Hole / Casing', value: '12 1/4" / 9 5/8"', tone: 'nominal' },
      { label: 'Well Control', value: 'BOPs Tested', tone: 'verified' },
      { label: 'Duration', value: '7', unit: 'days', tone: 'nominal' },
    ],
    remediation:
      'Section executed without reported losses or NPT; primary cement job and BOP pressure tests verified prior to drill-out.',
  },
  {
    id: 'phase-2',
    index: 2,
    title: 'FIT & Severe Mud Losses',
    shortTitle: 'FIT & Mud Losses',
    dateRange: 'Nov 28 – Dec 3',
    dayStart: 8,
    dayEnd: 13,
    depthStartFt: 3598,
    depthEndFt: 3753,
    holeSize: '8 1/2" Directional Hole',
    casingOrBha: 'Directional BHA → Slick BHA (LCM & Cement Plug)',
    statusLabel: 'Losses Cured',
    severity: 'critical',
    summary:
      'Following a 12.5 ppg EMW Formation Integrity Test, directional drilling in the 8 1/2" hole encountered total mud losses at 3,753\' MD, plugging the MWD tool and halting drilling.',
    highlights: [
      { label: 'Shoe FIT', value: '12.5', unit: 'ppg EMW', tone: 'verified' },
      { label: 'Loss Depth', value: '3,753', unit: 'ft MD', tone: 'critical' },
      { label: 'L.C. Plug Interval', value: '4,000\' – 3,400\'', unit: '600 ft', tone: 'caution' },
      { label: 'BHA Change', value: 'Slick BHA', tone: 'caution' },
    ],
    remediation:
      'Switched to a Slick BHA to spot LCM pills and set a 600\' Lost Circulation cement plug from 4,000\' to 3,400\', curing total losses completely.',
  },
  {
    id: 'phase-3',
    index: 3,
    title: 'Reaching Total Depth',
    shortTitle: 'Drilling to TD',
    dateRange: 'Dec 4 – Dec 10',
    dayStart: 14,
    dayEnd: 20,
    depthStartFt: 3753,
    depthEndFt: 8412,
    holeSize: '8 1/2" Directional Hole',
    casingOrBha: 'Directional BHA · Dolomite Target',
    statusLabel: 'TD Reached',
    severity: 'verified',
    summary:
      'Directional drilling resumed smoothly after curing losses—performing one wiper trip at 6,610\' MD due to 30 klb overpull—and reached Total Depth at 8,412\' MD (8,256\' TVD) in the Dolomite formation.',
    highlights: [
      { label: 'Total Depth', value: '8,412', unit: 'ft MD', tone: 'verified' },
      { label: 'True Vertical Depth', value: '8,256', unit: 'ft TVD', tone: 'nominal' },
      { label: 'Wiper Trip Overpull', value: '30', unit: 'klb @ 6,610\'', tone: 'caution' },
      { label: 'Target Formation', value: 'Dolomite', tone: 'verified' },
    ],
    remediation:
      'Proactive wiper trip at 6,610\' mitigated 30 klb overpull and preserved hole condition to reach 8,412\' MD smoothly.',
  },
  {
    id: 'phase-4',
    index: 4,
    title: 'Hole Instability & Logging',
    shortTitle: 'Instability & Logging',
    dateRange: 'Dec 11 – Dec 17',
    dayStart: 21,
    dayEnd: 27,
    depthStartFt: 6544,
    depthEndFt: 8412,
    holeSize: '8 1/2" Open Hole',
    casingOrBha: 'Reaming BHA · MWD/LWD Logging Suite',
    statusLabel: 'Logged to TD',
    severity: 'critical',
    summary:
      'Pipe became stuck at 6,544\' MD while POOH (freed in 2.0 hrs NPT) amid caved shale, tight spots, and 400 bbl mud losses. Heavy reaming and raising mud weight stabilized the wellbore for logging.',
    highlights: [
      { label: 'Stuck Pipe Depth', value: '6,544', unit: 'ft MD', tone: 'critical' },
      { label: 'Stuck-Pipe NPT', value: '2.0', unit: 'hrs', tone: 'critical' },
      { label: 'Mud Losses', value: '400', unit: 'bbl', tone: 'caution' },
      { label: 'Stabilized MW', value: '10.1', unit: 'ppg', tone: 'verified' },
    ],
    remediation:
      'Executed heavy reaming across tight/caved shale intervals and raised mud weight to 10.1 ppg, enabling successful MWD/LWD logging to TD (8,412\' MD).',
  },
  {
    id: 'phase-5',
    index: 5,
    title: '7" Production Casing',
    shortTitle: '7" Prod. Casing',
    dateRange: 'Dec 17 – Dec 22',
    dayStart: 27,
    dayEnd: 32,
    depthStartFt: 0,
    depthEndFt: 6750,
    holeSize: '8 1/2" Hole · 7" Casing',
    casingOrBha: '7" Casing w/ Reamer Shoe & RCT',
    statusLabel: 'Cemented & Tested',
    severity: 'verified',
    summary:
      'The first 7" casing run held up at 6,351\' MD and was pulled out for a reaming/conditioning trip. The second run with a reamer shoe and RCT smoothly reached 6,750\' MD and was cemented and pressure-tested.',
    highlights: [
      { label: '1st Run Hold-Up', value: '6,351', unit: 'ft MD', tone: 'caution' },
      { label: '2nd Run Setting Depth', value: '6,750', unit: 'ft MD', tone: 'verified' },
      { label: 'RIH Mud Losses', value: '290', unit: 'bbl', tone: 'caution' },
      { label: 'Shoe Equipment', value: 'Reamer Shoe + RCT', tone: 'nominal' },
    ],
    remediation:
      'Conditioned wellbore after 6,351\' hold-up and equipped the second 7" string with a reamer shoe and RCT, achieving 6,750\' MD setting depth with verified cement and pressure test.',
  },
];

export const WELLBORE_EVENTS: WellboreEvent[] = [
  {
    id: 'evt-spud',
    phaseId: 'phase-1',
    phaseLabel: 'Phase 1 · Surface',
    dateWindow: 'Nov 21 – Nov 27',
    dayAnchor: 1,
    depthMd: 0,
    depthEndMd: 3598,
    depthLabel: "0' – 3,598'",
    title: 'Spud & 12 1/4" Surface Hole Drilling',
    shortLabel: 'Spud & 12 1/4" Hole',
    category: 'drilling-casing',
    severity: 'nominal',
    description: 'Rig NDC-8 spudded Well AL-54 and drilled the 12 1/4" surface section to 3,598\' MD.',
    metricValue: '12 1/4" to 3,598\' MD',
    outcome: 'Section TD achieved cleanly',
  },
  {
    id: 'evt-surf-casing',
    phaseId: 'phase-1',
    phaseLabel: 'Phase 1 · Surface',
    dateWindow: 'Nov 21 – Nov 27',
    dayAnchor: 6,
    depthMd: 3598,
    depthLabel: "3,598' MD",
    title: '9 5/8" Surface Casing & BOP Testing',
    shortLabel: '9 5/8" Shoe & BOPs',
    category: 'tests-logging',
    severity: 'verified',
    description: 'Ran and cemented 9 5/8" surface casing at 3,598\' MD and completed BOP pressure tests.',
    metricValue: '9 5/8" @ 3,598\'',
    outcome: 'Cemented & BOPs tested',
  },
  {
    id: 'evt-fit',
    phaseId: 'phase-2',
    phaseLabel: 'Phase 2 · FIT & Losses',
    dateWindow: 'Nov 28 – Dec 3',
    dayAnchor: 8,
    depthMd: 3598,
    depthLabel: "3,598' Shoe",
    title: 'Formation Integrity Test (FIT)',
    shortLabel: 'FIT 12.5 ppg EMW',
    category: 'tests-logging',
    severity: 'verified',
    description: 'Performed Formation Integrity Test below 9 5/8" surface casing shoe prior to 8 1/2" directional drilling.',
    metricValue: '12.5 ppg EMW',
    outcome: 'Shoe integrity confirmed',
  },
  {
    id: 'evt-total-losses',
    phaseId: 'phase-2',
    phaseLabel: 'Phase 2 · FIT & Losses',
    dateWindow: 'Nov 28 – Dec 3',
    dayAnchor: 9,
    depthMd: 3753,
    depthLabel: "3,753' MD",
    title: 'Total Mud Losses & Plugged MWD',
    shortLabel: 'Total Losses / MWD Plugged',
    category: 'mud-losses',
    severity: 'critical',
    description: 'Directional drilling in 8 1/2" hole encountered total mud losses at 3,753\' MD, plugging the MWD tool.',
    metricValue: 'Total Losses · MWD Plugged',
    outcome: 'POOH & switched to Slick BHA',
  },
  {
    id: 'evt-lc-plug',
    phaseId: 'phase-2',
    phaseLabel: 'Phase 2 · FIT & Losses',
    dateWindow: 'Nov 28 – Dec 3',
    dayAnchor: 11,
    depthMd: 3400,
    depthEndMd: 4000,
    depthLabel: "3,400' – 4,000'",
    title: 'Slick BHA LCM Pills & L.C. Cement Plug',
    shortLabel: 'L.C. Cement Plug',
    category: 'mud-losses',
    severity: 'verified',
    description: 'Switched to Slick BHA, pumped LCM pills, and set Lost Circulation cement plug from 4,000\' to 3,400\' MD.',
    metricValue: '600\' Plug (4,000\'–3,400\')',
    outcome: 'Losses cured completely',
  },
  {
    id: 'evt-wiper-trip',
    phaseId: 'phase-3',
    phaseLabel: 'Phase 3 · Drilling to TD',
    dateWindow: 'Dec 4 – Dec 10',
    dayAnchor: 17,
    depthMd: 6610,
    depthLabel: "6,610' MD",
    title: 'Wiper Trip for 30 klb Overpull',
    shortLabel: 'Wiper Trip (30 klb)',
    category: 'hole-instability',
    severity: 'caution',
    description: 'Executed a wiper trip at 6,610\' MD after observing 30 klb overpull during 8 1/2" directional drilling.',
    metricValue: '30 klb Overpull',
    outcome: 'Hole conditioned; drilling resumed',
  },
  {
    id: 'evt-td',
    phaseId: 'phase-3',
    phaseLabel: 'Phase 3 · Drilling to TD',
    dateWindow: 'Dec 4 – Dec 10',
    dayAnchor: 20,
    depthMd: 8412,
    depthLabel: "8,412' MD / 8,256' TVD",
    title: 'Total Depth Reached in Dolomite',
    shortLabel: 'TD 8,412\' (Dolomite)',
    category: 'drilling-casing',
    severity: 'verified',
    description: '8 1/2" directional drilling reached final Total Depth at 8,412\' MD (8,256\' TVD) within the Dolomite formation.',
    metricValue: "8,412' MD · 8,256' TVD",
    outcome: 'Target formation reached',
  },
  {
    id: 'evt-stuck-pipe',
    phaseId: 'phase-4',
    phaseLabel: 'Phase 4 · Instability',
    dateWindow: 'Dec 11 – Dec 17',
    dayAnchor: 21,
    depthMd: 6544,
    depthLabel: "6,544' MD",
    title: 'Stuck Pipe While POOH (Caved Shale)',
    shortLabel: 'Stuck Pipe (2.0 hrs NPT)',
    category: 'hole-instability',
    severity: 'critical',
    description: 'Experienced stuck pipe at 6,544\' MD while pulling out of hole alongside caved shale, tight spots, and 400 bbl losses.',
    metricValue: '2.0 hrs NPT · 400 bbl Losses',
    outcome: 'Pipe freed; heavy reaming initiated',
  },
  {
    id: 'evt-mw-logging',
    phaseId: 'phase-4',
    phaseLabel: 'Phase 4 · Instability',
    dateWindow: 'Dec 11 – Dec 17',
    dayAnchor: 25,
    depthMd: 8412,
    depthLabel: "To 8,412' TD",
    title: 'Mud Weight Raised to 10.1 ppg & MWD/LWD Logging',
    shortLabel: 'MW 10.1 ppg & Logging',
    category: 'tests-logging',
    severity: 'verified',
    description: 'Resolved shale instability via heavy reaming and raising mud weight to 10.1 ppg, followed by MWD/LWD logging to TD.',
    metricValue: '10.1 ppg MW · Logged to TD',
    outcome: 'Wellbore stabilized & logged',
  },
  {
    id: 'evt-csg-holdup',
    phaseId: 'phase-5',
    phaseLabel: 'Phase 5 · 7" Casing',
    dateWindow: 'Dec 17 – Dec 22',
    dayAnchor: 28,
    depthMd: 6351,
    depthLabel: "6,351' MD",
    title: '1st 7" Casing Run Hold-Up',
    shortLabel: '1st Casing Hold-Up',
    category: 'hole-instability',
    severity: 'caution',
    description: 'First 7" production casing run held up at 6,351\' MD; string pulled out for dedicated reaming and hole conditioning trip.',
    metricValue: "Held up @ 6,351' MD",
    outcome: 'POOH for conditioning trip',
  },
  {
    id: 'evt-csg-set',
    phaseId: 'phase-5',
    phaseLabel: 'Phase 5 · 7" Casing',
    dateWindow: 'Dec 17 – Dec 22',
    dayAnchor: 32,
    depthMd: 6750,
    depthLabel: "6,750' MD",
    title: '2nd 7" Casing Run (Reamer Shoe & RCT) Cemented',
    shortLabel: '7" Casing @ 6,750\'',
    category: 'drilling-casing',
    severity: 'verified',
    description: 'Second 7" production casing run with reamer shoe and RCT reached 6,750\' MD (290 bbl losses while RIH); cemented and pressure-tested.',
    metricValue: "6,750' MD · 290 bbl RIH Losses",
    outcome: 'Cemented & pressure-tested',
  },
];

// Anchored directly to reported operational dates and depths (Nov 21 = Day 1, Dec 22 = Day 32)
export const TIME_DEPTH_SERIES: TimeDepthPoint[] = [
  { day: 1, dateLabel: 'Nov 21', depthMd: 0, phaseId: 'phase-1', activity: 'Rig NDC-8 spuds Well AL-54 (12 1/4" surface hole)', markerEventId: 'evt-spud' },
  { day: 3, dateLabel: 'Nov 23', depthMd: 1650, phaseId: 'phase-1', activity: 'Drilling 12 1/4" surface hole' },
  { day: 5, dateLabel: 'Nov 25', depthMd: 3598, phaseId: 'phase-1', activity: 'Reached 12 1/4" surface section TD at 3,598\' MD' },
  { day: 7, dateLabel: 'Nov 27', depthMd: 3598, phaseId: 'phase-1', activity: 'Ran & cemented 9 5/8" surface casing; tested BOPs', markerEventId: 'evt-surf-casing', isFlatTime: true },
  { day: 8, dateLabel: 'Nov 28', depthMd: 3598, phaseId: 'phase-2', activity: 'Performed 12.5 ppg EMW FIT at 9 5/8" shoe', markerEventId: 'evt-fit', isFlatTime: true },
  { day: 9, dateLabel: 'Nov 29', depthMd: 3753, phaseId: 'phase-2', activity: 'Hit total mud losses at 3,753\' MD; plugged MWD', markerEventId: 'evt-total-losses' },
  { day: 11, dateLabel: 'Dec 1', depthMd: 3753, phaseId: 'phase-2', activity: 'Switched to Slick BHA; pumped LCM pills', isFlatTime: true },
  { day: 13, dateLabel: 'Dec 3', depthMd: 3753, phaseId: 'phase-2', activity: 'Set L.C. cement plug (4,000\'–3,400\'); losses cured', markerEventId: 'evt-lc-plug', isFlatTime: true },
  { day: 14, dateLabel: 'Dec 4', depthMd: 4000, phaseId: 'phase-3', activity: 'Drilled out cement plug & resumed 8 1/2" directional drilling' },
  { day: 17, dateLabel: 'Dec 7', depthMd: 6610, phaseId: 'phase-3', activity: 'Wiper trip at 6,610\' MD due to 30 klb overpull', markerEventId: 'evt-wiper-trip' },
  { day: 18, dateLabel: 'Dec 8', depthMd: 6610, phaseId: 'phase-3', activity: 'Resumed directional drilling toward Dolomite target', isFlatTime: true },
  { day: 20, dateLabel: 'Dec 10', depthMd: 8412, phaseId: 'phase-3', activity: 'Reached TD at 8,412\' MD (8,256\' TVD) in Dolomite', markerEventId: 'evt-td' },
  { day: 21, dateLabel: 'Dec 11', depthMd: 8412, phaseId: 'phase-4', activity: 'Stuck pipe at 6,544\' while POOH (2.0 hrs NPT); caved shale & 400 bbl losses', markerEventId: 'evt-stuck-pipe', isFlatTime: true, lossVolumeBbl: 400 },
  { day: 24, dateLabel: 'Dec 14', depthMd: 8412, phaseId: 'phase-4', activity: 'Heavy reaming across tight spots; raised mud weight to 10.1 ppg', isFlatTime: true },
  { day: 27, dateLabel: 'Dec 17', depthMd: 8412, phaseId: 'phase-4', activity: 'Completed MWD/LWD logging to TD (8,412\' MD)', markerEventId: 'evt-mw-logging', isFlatTime: true },
  { day: 28, dateLabel: 'Dec 18', depthMd: 8412, phaseId: 'phase-5', activity: '1st 7" casing run held up at 6,351\' MD; POOH', markerEventId: 'evt-csg-holdup', isFlatTime: true },
  { day: 30, dateLabel: 'Dec 20', depthMd: 8412, phaseId: 'phase-5', activity: 'Reaming & hole conditioning trip prior to 2nd casing run', isFlatTime: true },
  { day: 32, dateLabel: 'Dec 22', depthMd: 8412, phaseId: 'phase-5', activity: '2nd 7" run (reamer shoe + RCT) to 6,750\' (290 bbl RIH losses); cemented & tested', markerEventId: 'evt-csg-set', isFlatTime: true, lossVolumeBbl: 290 },
];

export const CATEGORY_LABELS: Record<EventCategory, string> = {
  'drilling-casing': 'Drilling & Casing',
  'mud-losses': 'Mud Losses',
  'hole-instability': 'Hole Instability',
  'tests-logging': 'Tests & Logging',
};

export const SEVERITY_TEXT: Record<EventSeverity, string> = {
  nominal: 'Nominal',
  verified: 'Verified',
  caution: 'Caution',
  critical: 'Critical',
};

// Approximated TVD mapping anchored to vertical surface section (0-3598') and final TD (8412' MD = 8256' TVD)
export function mdToTvdApprox(md: number): number {
  if (md <= 3598) return md;
  const ratio = (8256 - 3598) / (8412 - 3598);
  return Math.round(3598 + (md - 3598) * ratio);
}

export function buildCsvReport(): string {
  const headers = [
    'Well',
    'Rig',
    'Date Window',
    'Phase',
    'Depth',
    'Category',
    'Event',
    'Measured Metric',
    'Outcome',
    'Details',
  ];
  const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const rows = WELLBORE_EVENTS.map((e) =>
    [
      WELL_META.wellName,
      WELL_META.rigName,
      e.dateWindow,
      e.phaseLabel,
      e.depthLabel,
      CATEGORY_LABELS[e.category],
      e.title,
      e.metricValue,
      e.outcome,
      e.description,
    ]
      .map(escape)
      .join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}

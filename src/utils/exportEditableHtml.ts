import { CompletionModel } from '../types/completionState';
import {
  PUMP_PART_CATALOG,
  PUMP_SURFACE_EQUIPMENT_CATALOG,
  STANDARD_BARRIER_CATALOG,
  STANDARD_CASING_CATALOG,
  STANDARD_COMPLETION_TOOL_CATALOG,
  STANDARD_HANGER_CATALOG,
  STANDARD_OPEN_HOLE_SIZES,
  STANDARD_PACKER_CATALOG,
  STANDARD_TUBING_CATALOG,
} from '../data/oilfieldCatalog';

function escapeJsonForHtmlScript(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Generates a 100% self-contained, offline-capable, live-editable HTML5 Wellbore Platform.
 * Opening the downloaded .html file in any browser gives:
 *  - Live 4-step engineering workflow (1. Deviation Survey -> 2. Well & Casing -> 3. String & Tools -> 4. Pump Specs)
 *  - Start from scratch (+ New Blank Well), API 5CT/6A/11D1/14A catalogs (incl. Crossovers & Pup Joints), and instant Vertical & Deviated SVG rendering
 *  - Built-in Export buttons right inside the HTML: 3-sheet Excel (.xlsx w/ Vertical + Survey + Deviated Sketch),
 *    Word (.doc w/ HD image), PDF (A4 print), HD PNG (300 DPI), Vector SVG, and Save Updated HTML!
 */
export function buildStandaloneEditableHtml(
  model: CompletionModel,
  logoDataUrl: string | null
): string {
  const safeStateJson = escapeJsonForHtmlScript(model);
  const safeLogoJson = escapeJsonForHtmlScript(logoDataUrl ?? '');
  const safeTubingCatalogJson = escapeJsonForHtmlScript(STANDARD_TUBING_CATALOG);
  const safeHangerCatalogJson = escapeJsonForHtmlScript(STANDARD_HANGER_CATALOG);
  const safeCasingCatalogJson = escapeJsonForHtmlScript(STANDARD_CASING_CATALOG);
  const safeToolCatalogJson = escapeJsonForHtmlScript(STANDARD_COMPLETION_TOOL_CATALOG);
  const safePackerCatalogJson = escapeJsonForHtmlScript(STANDARD_PACKER_CATALOG);
  const safePumpSurfaceCatalogJson = escapeJsonForHtmlScript(PUMP_SURFACE_EQUIPMENT_CATALOG);
  const safePumpPartCatalogJson = escapeJsonForHtmlScript(PUMP_PART_CATALOG);
  const safeBarrierCatalogJson = escapeJsonForHtmlScript(STANDARD_BARRIER_CATALOG);
  const safeOpenHoleSizesJson = escapeJsonForHtmlScript(STANDARD_OPEN_HOLE_SIZES);
  const titleWell = model.header.well.replace(/[<>&"]/g, '');

  const scriptBody = String.raw`(function() {
  const TOOL_PRESETS = {
    hanger: { label: 'Tubing Hanger', desc: 'ESP Feed-Through Tubing Hanger (API 6A)', joints: '1', minId: '2.992', maxOd: '7.000', len: 1, color: '475569', hangerType: 'esp_feedthrough' },
    tubing: { label: 'Tubing', desc: '3-1/2" EUE Tubing, 9.3 ppf, L-80', joints: '30', minId: '2.992', maxOd: '4.500', len: 930, color: '0284C7' },
    pup_joint: { label: 'Pup Joint', desc: '3-1/2" EUE Pup Joint, 9.3#, L-80 (6 ft)', joints: '1', minId: '2.992', maxOd: '4.500', len: 6, color: '0284C7' },
    flow_coupling: { label: 'Flow Coupling', desc: '3-1/2" Heavy-Wall Flow Coupling (3 ft)', joints: '1', minId: '2.992', maxOd: '4.750', len: 3, color: '475569' },
    blast_joint: { label: 'Blast Joint', desc: '3-1/2" Heavy-Wall Blast Joint (20 ft)', joints: '1', minId: '2.992', maxOd: '4.750', len: 20, color: '334155' },
    crossover: { label: 'Crossover', desc: 'X-Over: 3-1/2" EUE Box × 2-7/8" EUE Pin', joints: '1', minId: '2.441', maxOd: '4.500', len: 1.5, color: '6D28D9' },
    sssv: { label: 'SSSV', desc: '3-1/2" TRSSSV Subsurface Safety Valve (API 14A)', joints: '1', minId: '2.750', maxOd: '5.500', len: 5, color: 'DC2626' },
    ssd: { label: 'SSD', desc: '3-1/2" Sliding Side Door (SSD)', joints: '1', minId: '2.750', maxOd: '4.625', len: 4, color: 'EA580C', valveState: 'open' },
    glv: { label: 'Gas Lift', desc: '3-1/2" Side Pocket Gas Lift Mandrel (SPM)', joints: '1', minId: '2.992', maxOd: '5.125', len: 10, color: '0891B2' },
    check_valve: { label: 'Check Valve', desc: '3-1/2" ESP / Tubing Check Valve (Back-Pressure)', joints: '1', minId: '2.750', maxOd: '4.500', len: 2.5, color: '059669' },
    drain_sub: { label: 'Drain Sub', desc: '3-1/2" Shear-Out Tubing Drain Sub (Drop-Bar)', joints: '1', minId: '2.875', maxOd: '4.500', len: 2, color: 'D97706' },
    chem_inj: { label: 'Chem Inj', desc: '3-1/2" Chemical Injection Mandrel (CIM)', joints: '1', minId: '2.992', maxOd: '5.000', len: 4, color: '16A34A' },
    packer: { label: 'Packer', desc: '7" × 3-1/2" Hydraulic Production Packer (ISO 14310)', joints: '1', minId: '2.875', maxOd: '5.950', len: 8, color: '1E293B', packerProfile: 'hydraulic_retrievable' },
    seal_assembly: { label: 'Seal Assy', desc: '3-1/2" Locator Tubing Seal Assembly (Viton)', joints: '1', minId: '2.875', maxOd: '4.750', len: 8, color: '0D9488' },
    on_off_tool: { label: 'On-Off Tool', desc: '3-1/2" On-Off Sealing Connector (Profile X)', joints: '1', minId: '2.750', maxOd: '4.625', len: 3.5, color: '4338CA' },
    expansion_joint: { label: 'Exp Joint', desc: '3-1/2" Travel / Expansion Joint (10 ft Stroke)', joints: '1', minId: '2.875', maxOd: '4.750', len: 14, color: '475569' },
    tac: { label: 'TAC', desc: '7" × 3-1/2" Tubing Anchor Catcher (TAC)', joints: '1', minId: '2.992', maxOd: '5.750', len: 6, color: '4F46E5' },
    shear_sub: { label: 'Shear Sub', desc: '3-1/2" Safety Joint / Shear-Out Sub (60 klbs)', joints: '1', minId: '2.875', maxOd: '4.500', len: 2, color: 'E11D48' },
    psn: { label: 'PSN', desc: '3-1/2" PSN (Pump Seating Nipple)', joints: '1', minId: '2.780', maxOd: '4.500', len: 1, color: 'D97706' },
    nipple: { label: 'Nipple', desc: '3-1/2" X / XN Landing Nipple', joints: '1', minId: '2.750', maxOd: '4.500', len: 2, color: 'B45309' },
    pdg: { label: 'PDG Gauge', desc: '3-1/2" Permanent Downhole Gauge Mandrel (PDG)', joints: '1', minId: '2.992', maxOd: '5.125', len: 5, color: '0369A1' },
    y_tool: { label: 'Y-Tool', desc: '7" × 3-1/2" ESP Y-Tool Bypass Assembly', joints: '1', minId: '2.441', maxOd: '5.875', len: 8, color: '7C3AED' },
    perf_sub: { label: 'Perf Sub', desc: '3-1/2" Perforated Sub / Gas Anchor (12 ft)', joints: '1', minId: '2.992', maxOd: '4.500', len: 12, color: '0369A1' },
    mud_anchor: { label: 'Mud Anchor', desc: '3-1/2" Mud Anchor / Gas Separator Tailpipe (30 ft)', joints: '1', minId: '2.992', maxOd: '4.500', len: 30, color: '57534E' },
    wleg: { label: 'WLEG', desc: '3-1/2" Wireline Re-Entry Guide (WLEG)', joints: '1', minId: '2.992', maxOd: '4.250', len: 2, color: '334155' },
    bull_plug: { label: 'Bull Plug', desc: '3-1/2" EUE Bull Plug (Bottom Cap)', joints: '1', minId: '0.000', maxOd: '4.500', len: 1, color: '475569' },
    esp: { label: 'ESP', desc: 'ESP Assembly (Electric Submersible Pump)', joints: '1', minId: '—', maxOd: '5.430', len: 50.63, color: '1D4ED8' },
    srp: { label: 'SRP', desc: 'Sucker Rod Pump (2-1/2" RWAC)', joints: '1', minId: '2.250', maxOd: '3.250', len: 24, color: '6D28D9' },
    pcp: { label: 'PCP', desc: 'Progressive Cavity Pump (PCP)', joints: '1', minId: '—', maxOd: '4.500', len: 32, color: '0F766E' }
  };

  const TOOL_CATEGORIES = [
    { name: 'Tubulars & Pup Joints', kinds: ['hanger', 'tubing', 'pup_joint', 'flow_coupling', 'blast_joint'] },
    { name: 'Crossovers (All Types)', kinds: ['crossover'] },
    { name: 'Valves & Flow Control', kinds: ['sssv', 'ssd', 'glv', 'check_valve', 'drain_sub', 'chem_inj'] },
    { name: 'Packers, Seals & Anchors', kinds: ['packer', 'seal_assembly', 'on_off_tool', 'expansion_joint', 'tac', 'shear_sub'] },
    { name: 'Nipples, Gauges & BHA', kinds: ['psn', 'nipple', 'pdg', 'y_tool', 'perf_sub', 'mud_anchor', 'wleg', 'bull_plug'] },
    { name: 'Artificial Lift Pumps', kinds: ['esp', 'srp', 'pcp'] }
  ];

  const PUMP_SPEC_TEMPLATES = {
    esp: {
      title: 'Proposed ESP Pump Specifications (From Top to Bottom)',
      sideNote: 'QCI Penetrator',
      rows: [
        { item: 'Discharge Sub', lengthFt: 1.3, tag: 'New' },
        { item: 'Bolt On Head: 3-1/2" O.D. 8 rd. EUE', lengthFt: 0.8, tag: 'New' },
        { item: 'PUMP, 560 SERIES, 76 STG', lengthFt: 16.1, tag: 'New' },
        { item: 'SEAL, UPPER (HSS, 560 Series)', lengthFt: 8.3, tag: 'New' },
        { item: 'SEAL, LOWER (HSS, 560 Series)', lengthFt: 8.3, tag: 'New' },
        { item: 'MOTOR, 560 SERIES, 57 HP, 1873 V', lengthFt: 12.2, tag: 'New' },
        { item: 'Motor Adapter', lengthFt: 0.8, tag: 'New' },
        { item: 'Downhole Sensor Package (5K)', lengthFt: 2.83, tag: 'New' }
      ]
    },
    srp: {
      title: 'Proposed Sucker Rod Pump (SRP) Specifications (API 11AX)',
      sideNote: 'C-456D-305-120 Conventional (API 11E)',
      rows: [
        { item: 'Polished Rod: 1-1/4" × 26 ft Spray-Metal + Dual Stuffing Box', qty: 1, unitLengthFt: 26.0, lengthFt: 26.0, tag: 'Surface' },
        { item: 'API 11B Sucker Rod String: 7/8" & 3/4" Grade KD (25\'/rod)', qty: 146, unitLengthFt: 25.0, lengthFt: 3650.0, tag: 'Rods' },
        { item: '1-1/2" Sinker Bars (Guided Weight Bars · 25\'/bar)', qty: 5, unitLengthFt: 25.0, lengthFt: 125.0, tag: 'Sinker' },
        { item: 'API 11AX Insert Pump: 25-175-RWAC-24-4 (1.75" Bore · Top Cup HD)', qty: 1, unitLengthFt: 24.0, lengthFt: 24.0, tag: 'Pump', highlightHex: 'ECFDF5' },
        { item: 'API 11AX Top Cup Hold-Down Assembly + Seating Ring (Hung @ PSN)', qty: 1, unitLengthFt: 1.5, lengthFt: 1.5, tag: 'Hold-Down' }
      ]
    },
    pcp: {
      title: 'Proposed PCP Pump Specifications (ISO 15136-1)',
      sideNote: 'Weatherford VH-100 Drivehead (100 HP)',
      rows: [
        { item: 'PCP Stator + Chrome Rotor: 100-1200 (3-1/2" EUE × 4.25" OD · HNBR)', lengthFt: 22.0, tag: 'Pump', highlightHex: 'ECFDF5' },
        { item: 'Rotor Pony Rod (1" × 10 ft · Precision Tag-Bar Space-Out)', lengthFt: 10.0, tag: 'Space-Out' },
        { item: 'Tag Bar / Stop Pin Sub (3-1/2" EUE · Bottom Rotor Reference)', lengthFt: 1.5, tag: 'Stop Pin' },
        { item: 'Torque Anchor (7" × 3-1/2" Mechanical Anti-Rotation No-Turn Tool)', lengthFt: 5.5, tag: 'Anchor' },
        { item: 'PCP Slotted Intake Sub + Natural Gas Separator (10 ft)', lengthFt: 10.0, tag: 'Intake' }
      ]
    }
  };

  const SAMPLE_SURVEY_PROFILES = {
    vertical: {
      name: 'Vertical',
      stations: [
        { id: 'sv-v0', mdFt: 0, incDeg: 0, aziDeg: 0 },
        { id: 'sv-v1', mdFt: 8000, incDeg: 0, aziDeg: 0 }
      ]
    },
    jtype: {
      name: 'J-Type (38°)',
      stations: [
        { id: 'sv-j0', mdFt: 0, incDeg: 0, aziDeg: 0 },
        { id: 'sv-j1', mdFt: 1800, incDeg: 0.5, aziDeg: 118 },
        { id: 'sv-j2', mdFt: 2500, incDeg: 10.0, aziDeg: 120 },
        { id: 'sv-j3', mdFt: 3500, incDeg: 26.0, aziDeg: 122 },
        { id: 'sv-j4', mdFt: 4500, incDeg: 38.0, aziDeg: 124 },
        { id: 'sv-j5', mdFt: 6500, incDeg: 38.0, aziDeg: 124 },
        { id: 'sv-j6', mdFt: 8200, incDeg: 37.5, aziDeg: 125 }
      ]
    },
    scurve: {
      name: 'S-Curve (26°)',
      stations: [
        { id: 'sv-s0', mdFt: 0, incDeg: 0, aziDeg: 0 },
        { id: 'sv-s1', mdFt: 1500, incDeg: 1.0, aziDeg: 65 },
        { id: 'sv-s2', mdFt: 2800, incDeg: 22.0, aziDeg: 68 },
        { id: 'sv-s3', mdFt: 4200, incDeg: 26.0, aziDeg: 70 },
        { id: 'sv-s4', mdFt: 5800, incDeg: 10.0, aziDeg: 70 },
        { id: 'sv-s5', mdFt: 7200, incDeg: 1.5, aziDeg: 72 },
        { id: 'sv-s6', mdFt: 8500, incDeg: 0.5, aziDeg: 72 }
      ]
    },
    horiz: {
      name: 'Horizontal (89°)',
      stations: [
        { id: 'sv-h0', mdFt: 0, incDeg: 0, aziDeg: 0 },
        { id: 'sv-h1', mdFt: 2500, incDeg: 1.0, aziDeg: 210 },
        { id: 'sv-h2', mdFt: 4000, incDeg: 24.0, aziDeg: 215 },
        { id: 'sv-h3', mdFt: 5500, incDeg: 58.0, aziDeg: 218 },
        { id: 'sv-h4', mdFt: 6800, incDeg: 89.0, aziDeg: 220 },
        { id: 'sv-h5', mdFt: 9500, incDeg: 89.2, aziDeg: 220 }
      ]
    }
  };

  const BARRIER_PRESETS = {
    cement_plug: { label: 'Cement Plug', top: 6650, bot: 6750, cap: 0, color: '475569', notes: 'Balanced Class G cement plug' },
    bridge_plug: { label: 'CIBP (Bridge Plug)', top: 6550, bot: 6560, cap: 35, color: '1E293B', notes: 'Cast iron bridge plug + cement cap' },
    cement_retainer: { label: 'Cement Retainer', top: 6450, bot: 6460, cap: 20, color: '7C2D12', notes: 'Squeeze retainer' },
    tubing_plug: { label: 'PX Nipple Plug', top: 3810, bot: 3815, cap: 0, color: 'B91C1C', notes: 'Wireline blanking plug' }
  };

  let state = JSON.parse(document.getElementById('wellbore-state-json').textContent);
  const LOGO_DATA_URL = JSON.parse(document.getElementById('wellbore-logo-json').textContent || '""');
  const TUBING_CATALOG = JSON.parse((document.getElementById('wellbore-tubing-catalog-json') || {}).textContent || '[]');
  const HANGER_CATALOG = JSON.parse((document.getElementById('wellbore-hanger-catalog-json') || {}).textContent || '[]');
  const CASING_CATALOG = JSON.parse((document.getElementById('wellbore-casing-catalog-json') || {}).textContent || '[]');
  const TOOL_CATALOG = JSON.parse((document.getElementById('wellbore-tool-catalog-json') || {}).textContent || '[]');
  const PACKER_CATALOG = JSON.parse((document.getElementById('wellbore-packer-catalog-json') || {}).textContent || '[]');
  const PUMP_SURFACE_CATALOG = JSON.parse((document.getElementById('wellbore-pump-surface-catalog-json') || {}).textContent || '[]');
  const PUMP_PART_CATALOG = JSON.parse((document.getElementById('wellbore-pump-part-catalog-json') || {}).textContent || '[]');
  const BARRIER_CATALOG = JSON.parse((document.getElementById('wellbore-barrier-catalog-json') || {}).textContent || '[]');
  const OPEN_HOLE_SIZES = JSON.parse((document.getElementById('wellbore-open-hole-sizes-json') || {}).textContent || '[]');
  let activeTab = 'survey';
  let viewMode = 'vertical';
  let showTubingPicker = false;
  let newTubingSpecId = (TUBING_CATALOG.find(s => s.id === 'tbg-312-eue-93-l80') || TUBING_CATALOG[0] || {}).id || '';
  let newTubingJoints = 30;
  let newTubingJtLen = 31;
  let pendingCasingLiner = null;
  let pendingSrpSeating = null;

  if (LOGO_DATA_URL) {
    const img = document.getElementById('brandLogoImg');
    img.src = LOGO_DATA_URL;
    img.style.display = 'block';
  }

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    const el = document.getElementById('toastBox');
    el.textContent = msg;
    el.style.display = 'block';
    clearTimeout(window.__toastTimer);
    window.__toastTimer = setTimeout(() => { el.style.display = 'none'; }, 2400);
  }

  function perfPalette(status) {
    if (status === 'Cemented') {
      return { primary: '#334155', light: '#E2E8F0', border: '#475569', text: '#1E293B', badge: 'Cemented (Squeezed)', isCemented: true };
    }
    if (status === 'Isolated') {
      return { primary: '#64748B', light: '#F1F5F9', border: '#94A3B8', text: '#475569', badge: 'Isolated (Shut-Off)', isCemented: false };
    }
    if (status === 'Proposed') {
      return { primary: '#D97706', light: '#FFFBEB', border: '#F59E0B', text: '#92400E', badge: 'Proposed', isCemented: false };
    }
    return { primary: '#15803D', light: '#DCFCE7', border: '#16A34A', text: '#166534', badge: 'Producing', isCemented: false };
  }

  function fmtLen(v) {
    return Number(v || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
  }

  function parseFracInJs(raw) {
    if (!raw) return 0;
    const cleaned = String(raw).replace(/"/g, '').replace(/in\.?/gi, '').trim();
    const mixed = cleaned.match(/^(\d+)\s*[-\s]\s*(\d+)\s*\/\s*(\d+)/);
    if (mixed) {
      const whole = parseInt(mixed[1], 10), num = parseInt(mixed[2], 10), den = parseInt(mixed[3], 10);
      if (den > 0) return whole + num / den;
    }
    const frac = cleaned.match(/^(\d+)\s*\/\s*(\d+)/);
    if (frac) {
      const num = parseInt(frac[1], 10), den = parseInt(frac[2], 10);
      if (den > 0) return num / den;
    }
    const dec = cleaned.match(/(\d+(?:\.\d+)?)/);
    return dec ? parseFloat(dec[1]) : 0;
  }

  function computeOhHwJs(ohSizeStr, sortedCasings, csgHws, ohTopFt, ohBotFt) {
    const ohDia = parseFracInJs(ohSizeStr);
    const minHw = csgHws.length > 0 && csgHws[0] > 35 ? 16 : 9;
    const maxHw = csgHws.length > 0 && csgHws[0] > 35 ? 64 : 33;
    const minStep = csgHws.length > 0 && csgHws[0] > 35 ? 4 : 2.2;
    const prodHw = csgHws.length > 0 ? csgHws[csgHws.length - 1] : minHw + 8;
    const csgPts = sortedCasings
      .map((c, idx) => ({
        od: parseFracInJs(c.size),
        hw: csgHws[Math.min(idx, csgHws.length - 1)] || prodHw,
        topFt: (c.isLiner || (c.topDepthFt && c.topDepthFt > 0)) ? (Number(c.topDepthFt) || 0) : 0,
        botFt: Number(c.shoeDepthFt) || 0
      }))
      .filter(p => p.od > 0);
    if (ohDia <= 0 || csgPts.length === 0) return Math.max(minHw, prodHw - minStep);
    const byOd = csgPts.slice().sort((a, b) => b.od - a.od);
    let hw;
    const largest = byOd[0], smallest = byOd[byOd.length - 1];
    if (ohDia >= largest.od) {
      hw = largest.hw + Math.min(10, ((ohDia - largest.od) / Math.max(largest.od, 1)) * largest.hw * 0.8);
    } else if (ohDia <= smallest.od) {
      const ratio = ohDia / Math.max(smallest.od, 1);
      hw = smallest.hw * (0.45 + 0.55 * ratio);
    } else {
      hw = smallest.hw;
      for (let i = 0; i < byOd.length - 1; i++) {
        const hi = byOd[i], lo = byOd[i + 1];
        if (ohDia <= hi.od && ohDia >= lo.od) {
          const span = Math.max(0.001, hi.od - lo.od);
          hw = lo.hw + ((ohDia - lo.od) / span) * (hi.hw - lo.hw);
          break;
        }
      }
    }
    if (ohTopFt !== undefined && ohBotFt !== undefined) {
      csgPts.forEach(p => {
        if (ohTopFt < p.botFt && ohBotFt > p.topFt) {
          if (hw < p.hw + minStep) hw = p.hw + minStep;
        }
      });
    }
    return Number(Math.max(minHw, Math.min(maxHw, hw)).toFixed(2));
  }

  function computeModel() {
    const h = state.header;
    const rkbFt = (h.rkbFt !== undefined && h.rkbFt !== null && isFinite(Number(h.rkbFt)))
      ? Math.max(0, Number(h.rkbFt))
      : Math.max(0, Number(h.kbFt) - Number(h.glFt));
    function inferStdRodLenJs(item, fallbackLen) {
      const txt = String(item || '');
      const exp = txt.match(/(\d+(?:\.\d+)?)\s*(?:'|ft)\s*\/\s*(?:rod|bar|jt|joint|ea|unit)/i);
      if (exp) { const v = parseFloat(exp[1]); if (isFinite(v) && v > 0) return v; }
      const lo = txt.toLowerCase();
      if (/fiberglass|\bfrp\b/.test(lo)) return 37.5;
      if (/pony\s*rod/.test(lo)) {
        const pm = txt.match(/[×x]\s*(\d+(?:\.\d+)?)\s*(?:'|ft)/i);
        if (pm) { const v = parseFloat(pm[1]); if (isFinite(v) && v > 0) return v; }
        return (fallbackLen && fallbackLen > 0) ? fallbackLen : 4;
      }
      if (/polished\s*rod/.test(lo)) {
        const pm = txt.match(/[×x]\s*(\d+(?:\.\d+)?)\s*(?:'|ft)/i);
        if (pm) { const v = parseFloat(pm[1]); if (isFinite(v) && v > 0) return v; }
        return (fallbackLen && fallbackLen > 0) ? fallbackLen : 26;
      }
      if (/30'\s*rod|30\s*ft\s*rod/.test(lo)) return 30;
      if (/sucker\s*rod|sinker\s*bar|weight\s*bar|drive\s*rod|rod\s*string|api\s*11b/.test(lo)) return 25;
      return (fallbackLen && fallbackLen > 0) ? Number(Number(fallbackLen).toFixed(2)) : 1;
    }
    function isRodCountableJs(row) {
      const il = String((row && row.item) || '').toLowerCase();
      const tl = String((row && row.tag) || '').toLowerCase().trim();
      if (/polished\s*rod|stuffing\s*box|insert\s*pump|tubing\s*pump|hold-down|seating\s*nipple|gas\s*separator|mud\s*anchor|stator|torque\s*anchor|tag\s*bar/.test(il)) return false;
      if (/sucker\s*rod|fiberglass|sinker\s*bar|weight\s*bar|pony\s*rod|drive\s*rod|rod\s*string|continuous\s*rod|corod|api\s*11b/.test(il)) return true;
      return /^(rod|rods|sinker|pony|drive\s*rod)$/.test(tl);
    }
    const rawPs = state.pumpSpecs || { enabled: false, title: 'ESP Pump Specifications (From Top to Bottom)', sideNote: 'QCI Penetrator', headerBgHex: '0F172A', rows: [] };
    const pumpSpecs = {
      enabled: Boolean(rawPs.enabled),
      title: rawPs.title || 'ESP Pump Specifications (From Top to Bottom)',
      sideNote: rawPs.sideNote || '',
      headerBgHex: String(rawPs.headerBgHex || '0F172A').replace('#', ''),
      srpTargetPsnId: rawPs.srpTargetPsnId || undefined,
      srpSeatMode: rawPs.srpSeatMode || undefined,
      rows: (rawPs.rows || []).map(r => {
        const rawLen = Math.max(0, Number(r.lengthFt) || 0);
        const hasQty = r.qty !== undefined && r.qty !== null && Number(r.qty) > 0;
        const hasUnit = r.unitLengthFt !== undefined && r.unitLengthFt !== null && Number(r.unitLengthFt) > 0;
        if (hasQty) {
          const qty = Math.max(1, Math.round(Number(r.qty)));
          const unitLengthFt = hasUnit ? Number(Number(r.unitLengthFt).toFixed(2)) : inferStdRodLenJs(r.item, rawLen);
          return Object.assign({}, r, { qty, unitLengthFt, lengthFt: Number((qty * unitLengthFt).toFixed(2)) });
        }
        if (hasUnit) {
          const unitLengthFt = Number(Number(r.unitLengthFt).toFixed(2));
          return Object.assign({}, r, { qty: 1, unitLengthFt, lengthFt: rawLen > 0 ? rawLen : unitLengthFt });
        }
        return Object.assign({}, r, { lengthFt: rawLen });
      })
    };
    const pumpSpecsTotalFt = Number(pumpSpecs.rows.reduce((sum, r) => sum + (Number(r.lengthFt) || 0), 0).toFixed(2));
    const psCombinedText = (String(pumpSpecs.title || '') + ' ' + String(pumpSpecs.sideNote || '') + ' ' + pumpSpecs.rows.map(r => (r.item || '') + ' ' + (r.tag || '')).join(' ')).toLowerCase();
    const pumpSpecsLiftMode =
      (psCombinedText.includes('sucker rod') || psCombinedText.includes('(srp)') || /\bsrp\b/.test(psCombinedText) || psCombinedText.includes('api 11e') || psCombinedText.includes('api 11ax') || psCombinedText.includes('api 11b') || psCombinedText.includes('polished rod') || psCombinedText.includes('insert pump') || psCombinedText.includes('rotaflex') || psCombinedText.includes('mark ii') || psCombinedText.includes('conventional'))
        ? 'srp'
        : (psCombinedText.includes('progressive cavity') || psCombinedText.includes('(pcp)') || /\bpcp\b/.test(psCombinedText) || psCombinedText.includes('iso 15136') || psCombinedText.includes('drivehead') || psCombinedText.includes('espcp'))
        ? 'pcp'
        : 'esp';
    const hasActivePumpSpecs = Boolean(pumpSpecs.enabled && pumpSpecs.rows.length > 0);
    let espLengthAutoLinked = false;
    let cur = 0;
    let itemCounter = 0;
    const tubing = (state.tubing || []).map((t, idx) => {
      const isLinkedEsp = t.kind === 'esp' && hasActivePumpSpecs && pumpSpecsLiftMode === 'esp';
      if (isLinkedEsp) espLengthAutoLinked = true;
      const rawLen = (idx === 0 && t.kind === 'datum')
        ? rkbFt
        : isLinkedEsp
        ? pumpSpecsTotalFt
        : (Number(t.lengthFt) || 0);
      const len = Number(Math.max(0, rawLen).toFixed(2));
      const top = Number(cur.toFixed(2));
      const bot = Number((cur + len).toFixed(2));
      cur = bot;
      const itemNo = t.kind === 'datum' ? '—' : String(++itemCounter);
      return Object.assign({}, t, { lengthFt: len, topDepthFt: top, bottomDepthFt: bot, itemNo });
    });
    const eotFt = Number(cur.toFixed(2));
    const casings = (state.casings || []).map((c) => Object.assign({}, c, {
      shoeDepthFt: Number(c.shoeDepthFt) || 0,
      sectionLabel: c.sectionLabel || c.section || ''
    }));
    const sortedCasings = [...casings].sort((a, b) => a.shoeDepthFt - b.shoeDepthFt);
    const prodCasing = sortedCasings[sortedCasings.length - 1] || null;
    const tdMdVal = Number(h.tdMdFt) || 0;
    let rawOhs;
    if (Array.isArray(state.openHoles)) {
      rawOhs = state.openHoles;
    } else {
      const shoeD = prodCasing ? prodCasing.shoeDepthFt : 0;
      rawOhs = tdMdVal > shoeD + 1
        ? [{ id: 'oh-default', size: h.openHoleSizeIn || '8 1/2"', topDepthFt: shoeD, bottomDepthFt: tdMdVal, formation: h.targetFormation || '' }]
        : [];
    }
    const openHoles = rawOhs
      .map((oh, idx) => {
        const topDepthFt = Math.max(0, Number(oh.topDepthFt) || 0);
        const bottomDepthFt = Math.max(topDepthFt, Number(oh.bottomDepthFt) || topDepthFt);
        const size = String(oh.size || h.openHoleSizeIn || '8 1/2"').trim();
        return {
          id: oh.id || ('oh-' + idx),
          size,
          topDepthFt,
          bottomDepthFt,
          formation: oh.formation || '',
          lengthFt: Math.max(0, bottomDepthFt - topDepthFt),
          diameterIn: parseFracInJs(size)
        };
      })
      .sort((a, b) => a.topDepthFt - b.topDepthFt);
    const perforations = (state.perforations || []).map((p) => {
      const fromFt = Number(p.fromFt) || 0;
      const toFt = Number(p.toFt) || fromFt;
      return Object.assign({}, p, { fromFt, toFt, intervalFt: Math.max(0, toFt - fromFt) });
    });
    const barriers = (state.barriers || []).map((b) => {
      const topDepthFt = Number(b.topDepthFt) || 0;
      const rawBot = Number(b.bottomDepthFt) || 0;
      const bottomDepthFt = rawBot > topDepthFt ? rawBot : 0;
      return Object.assign({}, b, {
        topDepthFt,
        bottomDepthFt,
        lengthFt: bottomDepthFt > topDepthFt ? bottomDepthFt - topDepthFt : 0,
        cementCapFt: Number(b.cementCapFt) || 0
      });
    });

    let pumpSpecsSrp = null;
    if (hasActivePumpSpecs && pumpSpecsLiftMode === 'srp') {
      const psnRows = tubing.filter(t => t.kind === 'psn');
      const targetPsn = (pumpSpecs.srpTargetPsnId ? psnRows.find(p => p.id === pumpSpecs.srpTargetPsnId) : null)
        || (psnRows.length === 1 ? psnRows[0] : psnRows[psnRows.length - 1])
        || null;
      if (targetPsn) {
        const pumpItem = pumpSpecs.rows.find(r => String(r.tag || '').toLowerCase() === 'pump' || /insert pump|tubing pump|rod pump|traveling pump|rwac|rhac|rwam|rham|rwbc|rhbc|rwbm|rhbm|rwt|rht|thm|\bth-/i.test(r.item || '')) || pumpSpecs.rows[0];
        const inferredBot = !pumpSpecs.rows.some(r => /top hold-down|top cup|top mech|\brwa|\brha/i.test((r.item || '') + ' ' + (r.tag || '')))
          && pumpSpecs.rows.some(r => /bottom hold-down|bot cup|bot mech|\brwb|\brhb|\brwt|\brht/i.test((r.item || '') + ' ' + (r.tag || '')));
        let totalRodQty = 0;
        let totalRodLengthFt = 0;
        pumpSpecs.rows.forEach(rr => {
          if (!isRodCountableJs(rr)) return;
          const sLen = (rr.unitLengthFt && rr.unitLengthFt > 0) ? rr.unitLengthFt : inferStdRodLenJs(rr.item, rr.lengthFt);
          const q = (rr.qty && rr.qty > 0) ? rr.qty : (sLen > 0 && rr.lengthFt > 0 ? Math.max(1, Math.round(rr.lengthFt / sLen)) : 1);
          totalRodQty += q;
          totalRodLengthFt += Number(rr.lengthFt) || 0;
        });
        totalRodLengthFt = Number(totalRodLengthFt.toFixed(2));
        const rodSummary = totalRodQty > 0 ? (totalRodQty.toLocaleString() + ' rod' + (totalRodQty === 1 ? '' : 's') + ' · ' + totalRodLengthFt.toLocaleString() + '\'') : '';
        pumpSpecsSrp = {
          targetPsn,
          seatMode: pumpSpecs.srpSeatMode || (inferredBot ? 'bottom_hold_down' : 'top_hold_down'),
          pumpTitle: (pumpItem && pumpItem.item) || 'API 11AX Insert Rod Pump',
          pumpLengthFt: Number((pumpItem && pumpItem.lengthFt) || 24),
          totalAssemblyFt: pumpSpecsTotalFt,
          surfaceUnit: pumpSpecs.sideNote || 'Surface Pumping Unit',
          totalRodQty,
          totalRodLengthFt,
          rodSummary
        };
      }
    }

    let activeLiftType = 'Natural Flow';
    if (tubing.some(t => t.kind === 'esp')) activeLiftType = 'ESP';
    else if (tubing.some(t => t.kind === 'srp') || pumpSpecsSrp) activeLiftType = 'Sucker Rod Pump';
    else if (tubing.some(t => t.kind === 'pcp')) activeLiftType = 'PCP';
    else if (tubing.some(t => t.kind === 'glv')) activeLiftType = 'Gas Lift';

    const driftVal = prodCasing ? parseFloat(String(prodCasing.driftIdIn || '')) : NaN;
    const toolOds = tubing
      .filter(t => t.kind !== 'datum' && t.kind !== 'hanger')
      .map(t => parseFloat(String(t.maxOd || '')))
      .filter(v => isFinite(v) && v > 0);
    const maxToolOd = toolOds.length ? Math.max(...toolOds) : NaN;
    const espClearanceIn = (isFinite(driftVal) && isFinite(maxToolOd)) ? Number((driftVal - maxToolOd).toFixed(3)) : null;

    const prodPerfs = perforations.filter(p => p.status === 'Producing');
    const refPerfs = prodPerfs.length ? prodPerfs : perforations;
    const topPerfFt = refPerfs.length ? Math.min(...refPerfs.map(p => p.fromFt)) : null;
    const espSubmergenceFt = topPerfFt !== null ? Number((topPerfFt - eotFt).toFixed(2)) : null;

    const labels = Object.assign({
      departmentSubtitle: 'Petroleum Engineering Department',
      regionSubtitle: 'WESTERN DESERT',
      leftPanelTitle: 'WELLBORE SKETCH',
      kpiKbLabel: 'KELLY BUSHING (KB)',
      kpiGlLabel: 'GROUND LEVEL (GL)',
      kpiRkbLabel: 'RKB (KB − GL)',
      kpiEotLabel: 'END OF STRING',
      tubingTableTitle: '1. Tubing & Artificial Lift String',
      tubingEotRowLabel: 'End of String',
      eotFooterLabel: 'End of String',
      casingTableTitle: '2. Casing Architecture',
      perfTableTitle: '3. Perforation Intervals',
      barrierTableTitle: '4. Plugs (Cement / Bridge Plugs)',
      bottomholeTableTitle: '6. Bottomhole Reference & Engineering Verification',
      preparedByTitle: 'PREPARED BY',
      preparedBySub: 'Completion Engineering',
      reviewedByTitle: 'REVIEWED BY',
      reviewedBySub: 'Drilling & Operations',
      approvedByTitle: 'APPROVED BY',
      approvedBySub: 'El Hamra Oil Company'
    }, state.labels || {});

    return {
      header: Object.assign({ latitude: '', longitude: '' }, h, { rkbFt }),
      labels,
      calloutOverrides: state.calloutOverrides || {},
      tubing,
      eotFt,
      casings,
      sortedCasings,
      prodCasing,
      openHoles,
      perforations,
      barriers,
      pumpSpecs,
      pumpSpecsTotalFt,
      pumpSpecsLiftMode,
      pumpSpecsSrp,
      espLengthAutoLinked,
      activeLiftType,
      espClearanceIn,
      espSubmergenceFt
    };
  }

  function computeTrajectory(tdMdFallback) {
    const raw = [...(state.survey || [])]
      .map(s => ({ id: s.id, mdFt: Number(s.mdFt) || 0, incDeg: Math.max(0, Math.min(120, Number(s.incDeg) || 0)), aziDeg: ((Number(s.aziDeg) || 0) % 360 + 360) % 360 }))
      .sort((a, b) => a.mdFt - b.mdFt);
    if (raw.length === 0) {
      raw.push({ id: 's0', mdFt: 0, incDeg: 0, aziDeg: 0 }, { id: 's1', mdFt: tdMdFallback || 8000, incDeg: 0, aziDeg: 0 });
    } else if (raw[0].mdFt > 0) {
      raw.unshift({ id: 's-surf', mdFt: 0, incDeg: 0, aziDeg: raw[0].aziDeg });
    }
    const DEG = Math.PI / 180;
    const pts = [];
    let tvd = 0, north = 0, east = 0, maxInc = 0, maxIncMd = 0, maxDls = 0, kop = null;
    for (let i = 0; i < raw.length; i++) {
      const st = raw[i];
      let dls = 0;
      if (i > 0) {
        const p = raw[i - 1];
        const dMd = st.mdFt - p.mdFt;
        const I1 = p.incDeg * DEG, I2 = st.incDeg * DEG;
        const A1 = p.aziDeg * DEG, A2 = st.aziDeg * DEG;
        const cosDL = Math.max(-1, Math.min(1, Math.cos(I2 - I1) - Math.sin(I1) * Math.sin(I2) * (1 - Math.cos(A2 - A1))));
        const dl = Math.acos(cosDL);
        const rf = dl < 1e-6 ? 1 : (2 / dl) * Math.tan(dl / 2);
        tvd += (dMd / 2) * (Math.cos(I1) + Math.cos(I2)) * rf;
        north += (dMd / 2) * (Math.sin(I1) * Math.cos(A1) + Math.sin(I2) * Math.cos(A2)) * rf;
        east += (dMd / 2) * (Math.sin(I1) * Math.sin(A1) + Math.sin(I2) * Math.sin(A2)) * rf;
        dls = dMd > 0 ? (dl / DEG) * (100 / dMd) : 0;
      }
      if (st.incDeg > maxInc) { maxInc = st.incDeg; maxIncMd = st.mdFt; }
      if (dls > maxDls) maxDls = dls;
      if (kop === null && st.incDeg >= 1.0 && i > 0) kop = raw[i - 1].mdFt;
      pts.push({ mdFt: st.mdFt, incDeg: st.incDeg, aziDeg: st.aziDeg, tvdFt: tvd, northFt: north, eastFt: east, dls });
    }
    const last = pts[pts.length - 1];
    const closureDist = Math.hypot(last.northFt, last.eastFt);
    const closureAzi = closureDist > 1e-3 ? ((Math.atan2(last.eastFt, last.northFt) / DEG) + 360) % 360 : 0;
    const vsAzi = state.vsAzimuthMode === 'manual' ? Number(state.vsAzimuthDeg || 0) : closureAzi;
    const vsRad = vsAzi * DEG;
    pts.forEach(p => { p.vsFt = p.northFt * Math.cos(vsRad) + p.eastFt * Math.sin(vsRad); });
    return {
      stations: pts, vsAzimuthDeg: vsAzi, tdMdFt: last.mdFt, tdTvdFt: last.tvdFt,
      maxIncDeg: maxInc, maxIncMdFt: maxIncMd, maxDls, kopMdFt: kop, bottomVsFt: last.vsFt, closureDist, closureAzi
    };
  }

  function sampleTraj(traj, md) {
    const s = traj.stations;
    if (md <= s[0].mdFt) return s[0];
    if (md >= s[s.length - 1].mdFt) return s[s.length - 1];
    for (let i = 1; i < s.length; i++) {
      if (md <= s[i].mdFt) {
        const a = s[i - 1], b = s[i];
        const t = (md - a.mdFt) / Math.max(1e-6, b.mdFt - a.mdFt);
        return {
          mdFt: md,
          tvdFt: a.tvdFt + (b.tvdFt - a.tvdFt) * t,
          vsFt: a.vsFt + (b.vsFt - a.vsFt) * t,
          incDeg: a.incDeg + (b.incDeg - a.incDeg) * t,
          dls: b.dls
        };
      }
    }
    return s[s.length - 1];
  }

  function resolveY(items, minY, maxY, gap) {
    const arr = items.map(it => ({ id: it.id, y: Math.max(minY, Math.min(maxY, it.rawY)) })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < arr.length; i++) {
      if (arr[i].y < arr[i - 1].y + gap) arr[i].y = arr[i - 1].y + gap;
    }
    if (arr.length && arr[arr.length - 1].y > maxY) {
      arr[arr.length - 1].y = maxY;
      for (let i = arr.length - 2; i >= 0; i--) {
        if (arr[i].y > arr[i + 1].y - gap) arr[i].y = arr[i + 1].y - gap;
      }
    }
    const map = {};
    arr.forEach(a => { map[a.id] = a.y; });
    return map;
  }

  function parseFracIn(raw) {
    if (raw === null || raw === undefined) return NaN;
    const s = String(raw).trim();
    if (!s || s === '—' || s === '-') return NaN;
    const mixed = s.match(/(\d+)\s*[-\s]\s*(\d+)\s*\/\s*(\d+)/);
    if (mixed) {
      const w = parseFloat(mixed[1]), n = parseFloat(mixed[2]), d = parseFloat(mixed[3]);
      if (d > 0) return w + n / d;
    }
    const frac = s.match(/(\d+)\s*\/\s*(\d+)/);
    if (frac) {
      const n = parseFloat(frac[1]), d = parseFloat(frac[2]);
      if (d > 0) return n / d;
    }
    const num = s.match(/(\d+(?:\.\d+)?)/);
    return num ? parseFloat(num[1]) : NaN;
  }

  function getCompOdIn(row) {
    if (!row) return 3.5;
    if (row.kind === 'tubing' || row.kind === 'pup_joint') {
      const d = String(row.description || '');
      const descSz = parseFracIn(d);
      if (isFinite(descSz) && descSz >= 1.5 && descSz <= 9.0) return descSz;
      const mOd = parseFracIn(row.maxOd);
      if (isFinite(mOd) && mOd >= 1.5 && mOd <= 9.0) {
        if (Math.abs(mOd - 4.5) < 0.08) return 3.5;
        if (Math.abs(mOd - 3.668) < 0.08) return 2.875;
        if (Math.abs(mOd - 3.063) < 0.08) return 2.375;
        if (Math.abs(mOd - 5.563) < 0.1) return 4.5;
        return mOd;
      }
      return 3.5;
    }
    const mOd = parseFracIn(row.maxOd);
    if (isFinite(mOd) && mOd >= 1.5 && mOd <= 12.0) return mOd;
    const descSz = parseFracIn(row.description);
    if (isFinite(descSz) && descSz >= 1.5 && descSz <= 12.0) return descSz;
    return row.kind === 'esp' ? 5.4 : 4.5;
  }

  function parseDepthStr(raw) {
    if (!raw) return 0;
    const s = String(raw).trim();
    if (!s || /^surface$/i.test(s) || /^gl$/i.test(s) || /^rkb$/i.test(s)) return 0;
    const cleaned = s.replace(/,/g, '');
    const m = cleaned.match(/(\d+(?:\.\d+)?)/);
    return m ? Math.max(0, parseFloat(m[1])) : 0;
  }

  function getCsgRunInfo(csg) {
    const rawTop = String((csg && csg.top) || 'Surface').trim();
    const explicitTop = csg && typeof csg.topDepthFt === 'number' && isFinite(csg.topDepthFt) ? Math.max(0, csg.topDepthFt) : null;
    const parsedTop = parseDepthStr(rawTop);
    const hasLinerWord = /liner|tol/i.test(rawTop) || /liner/i.test(String((csg && csg.sectionLabel) || ''));
    const topDepthFt = explicitTop !== null ? explicitTop : parsedTop;
    const isLiner = (csg && csg.isLiner === true) || (csg && csg.isLiner !== false && (topDepthFt > 0 || hasLinerWord));
    if (isLiner && topDepthFt > 0) {
      return { isLiner: true, topDepthFt: Math.round(topDepthFt), displayTop: 'Liner @ ' + Math.round(topDepthFt).toLocaleString() + "' MD" };
    }
    return { isLiner: false, topDepthFt: 0, displayTop: 'Surface' };
  }

  function isLinerCapable(sizeText) {
    const od = parseFracIn(sizeText);
    return isFinite(od) && od > 0 && od <= 8.0;
  }

  function computeSvgCsgHws(count) {
    if (count <= 0) return [30];
    if (count === 1) return [32];
    if (count === 2) return [46, 30];
    if (count === 3) return [54, 41, 29];
    if (count === 4) return [58, 46, 35, 26];
    const out = [];
    for (let i = 0; i < count; i++) {
      out.push(Math.round(58 - (i / (count - 1)) * 34));
    }
    return out;
  }

  function pipeHwSvg(odIn, prodHw) {
    const clampedOd = Math.max(1.9, Math.min(5.5, odIn || 3.5));
    const maxAllowed = Math.max(8, prodHw - 6);
    const hw = 3.2 + (clampedOd - 2.0) * 3.0;
    return Number(Math.max(3.6, Math.min(maxAllowed, hw)).toFixed(2));
  }

  function toolHwSvg(odIn, kind, prodHw) {
    if (kind === 'packer' || kind === 'tac') return Math.max(14, prodHw - 2);
    if (kind === 'hanger') return Math.min(18, prodHw - 4);
    const maxAllowed = Math.max(10, prodHw - 3.5);
    const clampedOd = Math.max(2.3, Math.min(7.5, odIn || 4.5));
    let base = 6.2 + (clampedOd - 2.3) * 2.55;
    if (kind === 'esp') base = Math.max(base, 11.5);
    if (kind === 'psn') base = Math.max(base, 10.5);
    if (kind === 'y_tool') base = Math.max(base, 12.0);
    return Number(Math.max(7.2, Math.min(maxAllowed, base)).toFixed(2));
  }

  function getMinVisH(row) {
    switch (row.kind) {
      case 'datum': return 0;
      case 'hanger': return 9;
      case 'tubing': return row.lengthFt <= 150 ? 18 : 6;
      case 'pup_joint': return 16;
      case 'flow_coupling':
      case 'blast_joint':
      case 'expansion_joint':
      case 'mud_anchor':
      case 'perf_sub': return 16;
      case 'esp': return 42;
      case 'srp':
      case 'pcp': return 28;
      case 'psn':
      case 'crossover':
      case 'packer':
      case 'tac':
      case 'ssd':
      case 'sssv':
      case 'glv':
      case 'check_valve':
      case 'drain_sub':
      case 'chem_inj':
      case 'seal_assembly':
      case 'on_off_tool':
      case 'shear_sub':
      case 'pdg':
      case 'y_tool':
      case 'nipple': return 19;
      case 'bull_plug': return 13;
      default: return 17;
    }
  }

  function computeVisStringLayout(tubing, d2y, topY, botY, prodHw) {
    const items = [];
    const byId = {};
    const valid = tubing.filter(t => t.kind !== 'datum');
    if (valid.length === 0) return { rows: items, byId, visualEotY: topY };

    const pipes = valid.map(t => (t.kind === 'tubing' || t.kind === 'pup_joint' || t.kind === 'flow_coupling' || t.kind === 'blast_joint' || t.kind === 'expansion_joint' || t.kind === 'mud_anchor' || t.kind === 'perf_sub'));
    const pipeOds = valid.map(t => getCompOdIn(t));

    const segs = valid.map((t, i) => {
      const trueTopY = d2y(t.topDepthFt);
      const trueBotY = d2y(t.bottomDepthFt);
      const trueH = Math.max(0, trueBotY - trueTopY);
      const minH = getMinVisH(t);
      let upperOd = pipeOds[i];
      for (let u = i - 1; u >= 0; u--) { if (pipes[u]) { upperOd = pipeOds[u]; break; } }
      let lowerOd = upperOd;
      for (let l = i + 1; l < valid.length; l++) { if (pipes[l]) { lowerOd = pipeOds[l]; break; } }
      const odIn = pipeOds[i];
      const halfW = pipes[i] ? pipeHwSvg(odIn, prodHw) : toolHwSvg(odIn, t.kind, prodHw);
      return {
        row: t,
        trueTopY,
        trueBotY,
        visTopY: trueTopY,
        visBotY: Math.max(trueBotY, trueTopY + minH),
        minH,
        isLongTubing: t.kind === 'tubing' && trueH > minH + 24,
        odIn,
        halfW,
        upperPipeHw: pipeHwSvg(upperOd, prodHw),
        lowerPipeHw: pipeHwSvg(lowerOd, prodHw)
      };
    });

    if (segs[0].row.kind === 'hanger') {
      segs[0].visTopY = topY - 4;
      segs[0].visBotY = topY + 5;
    }

    for (let i = 1; i < segs.length; i++) {
      const prev = segs[i - 1];
      const cur = segs[i];
      const gap = (cur.row.kind !== 'tubing' && prev.row.kind !== 'tubing' && prev.row.kind !== 'hanger') ? 1.5 : 0;
      const reqTop = prev.visBotY + gap;
      if (cur.visTopY < reqTop) {
        const deficit = reqTop - cur.visTopY;
        if (cur.isLongTubing && (cur.visBotY - reqTop) >= cur.minH + 14) {
          cur.visTopY = reqTop;
        } else {
          cur.visTopY = reqTop;
          cur.visBotY = Math.max(cur.visBotY, cur.visTopY + cur.minH);
          if (cur.row.kind !== 'tubing') {
            cur.visBotY = Math.max(cur.visTopY + cur.minH, cur.trueBotY + deficit * 0.35);
          }
        }
      }
      if (prev.row.kind === 'tubing' && cur.visTopY > prev.visBotY) {
        prev.visBotY = cur.visTopY;
      }
    }

    const maxVisY = botY - 8;
    const lastSeg = segs[segs.length - 1];
    if (lastSeg.visBotY > maxVisY) {
      let overflow = lastSeg.visBotY - maxVisY;
      for (let i = segs.length - 1; i >= 0 && overflow > 0.5; i--) {
        const s = segs[i];
        const curH = s.visBotY - s.visTopY;
        const shrinkable = s.row.kind === 'tubing' ? Math.max(0, curH - Math.max(s.minH, 14)) : Math.max(0, curH - s.minH);
        const take = Math.min(shrinkable, overflow);
        if (take > 0) {
          s.visBotY -= take;
          for (let j = i + 1; j < segs.length; j++) {
            segs[j].visTopY -= take;
            segs[j].visBotY -= take;
          }
          overflow -= take;
        }
      }
    }

    segs.forEach(s => {
      const obj = {
        row: s.row,
        visTopY: Number(s.visTopY.toFixed(1)),
        visBotY: Number(s.visBotY.toFixed(1)),
        visMidY: Number(((s.visTopY + s.visBotY) / 2).toFixed(1)),
        visH: Number(Math.max(1, s.visBotY - s.visTopY).toFixed(1)),
        odIn: s.odIn,
        halfW: s.halfW,
        upperPipeHw: s.upperPipeHw,
        lowerPipeHw: s.lowerPipeHw
      };
      items.push(obj);
      byId[s.row.id] = obj;
    });
    return { rows: items, byId, visualEotY: items[items.length - 1].visBotY };
  }

  function shortOdLabel(odIn) {
    if (Math.abs(odIn - 2.375) < 0.08) return '2-3/8"';
    if (Math.abs(odIn - 2.875) < 0.08) return '2-7/8"';
    if (Math.abs(odIn - 3.5) < 0.08) return '3-1/2"';
    if (Math.abs(odIn - 4.5) < 0.08) return '4-1/2"';
    return odIn.toFixed(2) + '"';
  }

  function buildWellboreDefs() {
    let d = '<defs>';
    d += '<linearGradient id="metalWellhead" x1="0" y1="0" x2="1" y2="0">';
    d += '<stop offset="0%" stop-color="#334155"/><stop offset="28%" stop-color="#64748B"/>';
    d += '<stop offset="52%" stop-color="#94A3B8"/><stop offset="78%" stop-color="#475569"/><stop offset="100%" stop-color="#1E293B"/>';
    d += '</linearGradient>';
    d += '<linearGradient id="espGrad" x1="0" y1="0" x2="1" y2="0">';
    d += '<stop offset="0%" stop-color="#1E3A8A"/><stop offset="45%" stop-color="#2563EB"/><stop offset="100%" stop-color="#1E40AF"/>';
    d += '</linearGradient>';
    d += '<pattern id="cmtHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">';
    d += '<line x1="0" y1="0" x2="0" y2="8" stroke="#64748B" stroke-width="1.25" opacity="0.62"/></pattern>';
    d += '<pattern id="plugCross" width="7" height="7" patternUnits="userSpaceOnUse">';
    d += '<rect width="7" height="7" fill="#F1F5F9"/><path d="M0 0 L7 7 M7 0 L0 7" stroke="#475569" stroke-width="1.15"/></pattern>';
    d += '<pattern id="perfCmtHatch" width="7" height="7" patternUnits="userSpaceOnUse">';
    d += '<rect width="7" height="7" fill="#E2E8F0"/><path d="M0 7 L7 0 M0 0 L7 7" stroke="#334155" stroke-width="1.1" opacity="0.72"/></pattern>';
    d += '<pattern id="dolomitePat" width="14" height="10" patternUnits="userSpaceOnUse">';
    d += '<path d="M0 5 H14 M0 10 H14 M7 0 V5 M0 5 V10 M14 5 V10" stroke="#94A3B8" stroke-width="0.9" fill="none"/></pattern>';
    d += '</defs>';
    return d;
  }

  function buildWellboreLeftPanelInner(c, traj, H, opts) {
    const omitCalloutText = Boolean(opts && opts.omitCalloutText);
    const CX = 166, TOP = 294, BOT = H - 102, PH = BOT - TOP;
    const maxD = Math.max(c.header.tdMdFt, c.eotFt, c.header.pbtdFt || 0, ...c.casings.map(x => x.shoeDepthFt), ...(c.openHoles || []).map(x => x.bottomDepthFt), ...c.perforations.map(x => x.toFt), ...c.barriers.map(x => x.bottomDepthFt), 1000);
    const d2y = d => TOP + (Math.max(0, Math.min(d, maxD)) / maxD) * PH;
    const hws = computeSvgCsgHws(c.sortedCasings.length);
    const prodHw = c.sortedCasings.length > 0 ? hws[Math.min(c.sortedCasings.length - 1, hws.length - 1)] : 29;
    const prodShoeD = c.prodCasing ? c.prodCasing.shoeDepthFt : 0;
    const prodShoeY = d2y(prodShoeD);
    const tdY = d2y(c.header.tdMdFt);
    const visLayout = computeVisStringLayout(c.tubing, d2y, TOP, BOT, prodHw);

    const rawC = [];
    const hangerRow = c.tubing.find(t => t.kind === 'hanger');
    if (hangerRow) {
      rawC.push({
        id: 'c-' + hangerRow.id,
        anchorY: TOP,
        x: CX + 17,
        title: hangerRow.description || 'ESP Feed-Through Tubing Hanger',
        sub: 'RKB ' + c.header.rkbFt + "' · KB " + c.header.kbFt + "' / GL " + c.header.glFt + "'",
        color: '#334155'
      });
    }
    c.sortedCasings.forEach((csg, idx) => {
      const hw = hws[Math.min(idx, hws.length - 1)];
      const run = getCsgRunInfo(csg);
      if (run.isLiner) {
        rawC.push({
          id: 'c-tol-' + csg.id,
          anchorY: d2y(run.topDepthFt),
          x: CX + hw + 9,
          title: csg.size + ' Liner Hanger (TOL @ ' + run.topDepthFt.toLocaleString() + "' MD)",
          sub: csg.weightPpf + ' ppf · ' + csg.grade + ' · Liner Lap',
          color: '#' + csg.colorHex
        });
      }
      const shoeTag = run.isLiner ? 'Liner Shoe' : idx === c.sortedCasings.length - 1 ? 'Prod. Shoe' : idx === 0 ? 'Shoe' : 'CSG Shoe';
      rawC.push({
        id: 'c-' + csg.id,
        anchorY: d2y(csg.shoeDepthFt),
        x: CX + hw + 8,
        title: csg.size + ' ' + shoeTag + ' @ ' + csg.shoeDepthFt.toLocaleString() + "' MD",
        sub: csg.weightPpf + ' ppf · ' + csg.grade + ' · ' + run.displayTop,
        color: '#' + csg.colorHex
      });
    });

    const labeledTbgKeys = {};
    c.tubing.forEach(t => {
      if (t.kind === 'datum' || t.kind === 'hanger') return;
      const v = visLayout.byId[t.id];
      const ay = v ? v.visMidY : d2y((t.topDepthFt + t.bottomDepthFt) / 2);
      if (t.kind === 'tubing') {
        const odKey = (v ? v.odIn : getCompOdIn(t)).toFixed(2);
        if (!labeledTbgKeys[odKey]) {
          labeledTbgKeys[odKey] = true;
          rawC.push({
            id: 'c-' + t.id,
            anchorY: ay,
            x: CX + (v ? v.halfW + 2 : 9),
            title: t.description,
            sub: t.joints + ' jts · ' + t.topDepthFt.toLocaleString() + "'–" + t.bottomDepthFt.toLocaleString() + "' (" + t.lengthFt.toLocaleString() + "')",
            color: '#' + t.colorHex
          });
        }
      } else {
        const st = t.kind === 'ssd' ? (t.valveState === 'open' ? ' [OPEN]' : ' [SHUT]') : '';
        const seatedPsn = (t.kind === 'srp' && t.seatedPsnId)
          ? c.tubing.find(x => x.id === t.seatedPsnId && x.kind === 'psn')
          : null;
        const srpSeatTag = seatedPsn
          ? (t.srpSeatMode === 'top_hold_down' ? ' · Top HD (PSN)' : ' · Bottom HD (PSN)')
          : '';
        rawC.push({
          id: 'c-' + t.id,
          anchorY: ay,
          x: (t.kind === 'packer' || t.kind === 'tac') ? CX + prodHw : CX + (v ? v.halfW + 2 : 13),
          title: t.description + st,
          sub: '@ ' + t.topDepthFt.toLocaleString() + "' MD · OD " + (t.maxOd || '—') + '" · Len ' + t.lengthFt + "'" + srpSeatTag,
          color: '#' + t.colorHex
        });
      }
    });
    if (c.pumpSpecsSrp && !c.tubing.some(t => t.kind === 'srp')) {
      const pSrp = c.pumpSpecsSrp;
      const psnV = visLayout.byId[pSrp.targetPsn.id];
      if (psnV) {
        const isTop = pSrp.seatMode === 'top_hold_down';
        const rawScaledH = Math.abs(d2y(pSrp.targetPsn.bottomDepthFt + pSrp.pumpLengthFt) - d2y(pSrp.targetPsn.bottomDepthFt));
        const pH = Math.max(15, Math.min(28, rawScaledH * 2.2 + 12));
        const pTopY = isTop ? (psnV.visBotY + 0.5) : Math.max(TOP + 18, psnV.visTopY - pH);
        const pBotY = isTop ? Math.min(BOT - 8, psnV.visBotY + pH) : (psnV.visTopY - 0.5);
        const srpW = Math.max(4.4, Math.min((psnV.upperPipeHw || 6.5) - 0.5, (psnV.halfW || 11) * 0.52));
        const rodMidY = TOP + Math.max(22, (psnV.visTopY - TOP) * 0.42);
        rawC.push({
          id: 'c-pump-specs-rods',
          anchorY: rodMidY,
          x: CX + 2,
          title: 'Sucker Rod String (API 11B)',
          sub: (pSrp.rodSummary ? (pSrp.rodSummary + ' · ') : '') + 'Surface → ' + pSrp.targetPsn.topDepthFt.toLocaleString() + "' MD (PSN #" + pSrp.targetPsn.itemNo + ')',
          color: '#5B21B6'
        });
        rawC.push({
          id: 'c-pump-specs-srp',
          anchorY: (pTopY + pBotY) / 2,
          x: CX + srpW + 2,
          title: 'SRP Insert Pump (' + (isTop ? 'Top HD · Hung Below PSN' : 'Bottom HD · Above PSN') + ')',
          sub: 'Seated @ PSN #' + pSrp.targetPsn.itemNo + ' (' + pSrp.targetPsn.topDepthFt.toLocaleString() + "' MD) · Len " + pSrp.pumpLengthFt + "'",
          color: '#7C3AED'
        });
      }
    }
    if (c.eotFt > 0) {
      rawC.push({
        id: 'c-eot',
        anchorY: visLayout.visualEotY,
        x: CX + 11,
        title: 'EOT @ ' + fmtLen(c.eotFt) + "' MD",
        sub: c.activeLiftType + ' · Bottom of Completion String',
        color: '#1D4ED8'
      });
    }
    c.perforations.forEach(p => {
      const pal = perfPalette(p.status);
      rawC.push({
        id: 'c-' + p.id,
        anchorY: d2y((p.fromFt + p.toFt) / 2),
        x: CX + prodHw + 16,
        title: 'Zone ' + p.code + ': ' + p.zone,
        sub: p.fromFt.toLocaleString() + "'–" + p.toFt.toLocaleString() + "' · " + p.intervalFt + "' (" + pal.badge + ')',
        color: pal.primary
      });
    });
    c.barriers.forEach(b => {
      rawC.push({
        id: 'c-' + b.id,
        anchorY: d2y(b.topDepthFt),
        x: CX + prodHw,
        title: b.label,
        sub: b.bottomDepthFt > b.topDepthFt
          ? b.topDepthFt.toLocaleString() + "'–" + b.bottomDepthFt.toLocaleString() + "' MD (" + b.lengthFt + "')"
          : '@ ' + b.topDepthFt.toLocaleString() + "' MD",
        color: '#' + b.colorHex
      });
    });
    const tdTargetTxt = String(c.header.targetFormation || '').trim();
    rawC.push({
      id: 'c-td',
      anchorY: tdY,
      x: CX + prodHw + 6,
      title: 'TD @ ' + c.header.tdMdFt.toLocaleString() + "' MD",
      sub: Math.round(traj.tdTvdFt || c.header.tdTvdFt).toLocaleString() + "' TVD" + (tdTargetTxt ? ' · ' + tdTargetTxt : ''),
      color: '#0F172A'
    });
    const ovMap = c.calloutOverrides || {};
    rawC.forEach(rc => {
      rc.defaultTitle = rc.title;
      rc.defaultSub = rc.sub;
      const ov = ovMap[rc.id];
      if (ov && ov.title && String(ov.title).trim()) rc.title = String(ov.title).trim();
      if (ov && ov.sub && String(ov.sub).trim()) rc.sub = String(ov.sub).trim();
    });
    window.__lastCalloutIndex = {};
    rawC.forEach(rc => { window.__lastCalloutIndex[rc.id] = { defaultTitle: rc.defaultTitle, defaultSub: rc.defaultSub, title: rc.title, sub: rc.sub }; });
    const yMap = resolveY(rawC.map(r => ({ id: r.id, rawY: r.anchorY })), TOP - 10, BOT + 8, Math.min(46, Math.max(29, PH / Math.max(10, rawC.length + 1))));

    let s = '';
    // MD Ruler (Bold Print-Ready)
    s += '<text x="76" y="' + (TOP - 16) + '" text-anchor="end" font-size="10.5" font-weight="800" fill="#0F172A" class="mono">MD (ft)</text>';
    s += '<line x1="80" y1="' + TOP + '" x2="80" y2="' + BOT + '" stroke="#64748B" stroke-width="1.35"/>';
    const step = maxD <= 4500 ? 500 : 1000;
    for (let d = 0; d <= maxD; d += step) {
      const y = d2y(d);
      s += '<line x1="74" y1="' + y + '" x2="80" y2="' + y + '" stroke="#334155" stroke-width="1.35"/>';
      s += '<line x1="80" y1="' + y + '" x2="232" y2="' + y + '" stroke="#E2E8F0" stroke-width="0.9"/>';
      s += '<text x="71" y="' + (y + 3.6) + '" text-anchor="end" font-size="10.2" font-weight="700" fill="#0F172A" class="mono">' + d.toLocaleString() + '\'</text>';
    }

    // Open-Hole Jagged Rock Sections (Multi-section, diameter-true; drawn before casings so enclosing holes wrap cleanly!)
    const ohList = (c.openHoles || []).filter(oh => oh.bottomDepthFt > oh.topDepthFt);
    let lastOhHwSvg = prodHw;
    let prevOhTopBot = null;
    ohList.forEach((oh, ohIdx) => {
      const yT = d2y(oh.topDepthFt), yB = d2y(oh.bottomDepthFt), ohH = Math.max(0, yB - yT);
      if (ohH <= 4) return;
      const ohHw = computeOhHwJs(oh.size, c.sortedCasings, hws, oh.topDepthFt, oh.bottomDepthFt);
      lastOhHwSvg = ohHw;
      const segs = Math.max(8, Math.round(ohH / 12));
      const leftPts = [], rightPts = [];
      for (let i = 0; i <= segs; i++) {
        const yy = yT + (i / segs) * ohH;
        const jL = (i === 0 || i === segs) ? 0 : (((i * 7 + ohIdx * 3) % 5) - 2) * 1.8;
        const jR = (i === 0 || i === segs) ? 0 : ((((i * 11 + 3 + ohIdx * 5) % 5) - 2) * 1.8);
        leftPts.push((CX - ohHw + jL).toFixed(1) + ',' + yy.toFixed(1));
        rightPts.push((CX + ohHw + jR).toFixed(1) + ',' + yy.toFixed(1));
      }
      const outerEdge = Math.max(prodHw, ohHw) + 28;
      const leftFill = (CX - outerEdge) + ',' + yT + ' ' + leftPts.join(' ') + ' ' + (CX - outerEdge) + ',' + yB;
      const rightFill = (CX + outerEdge) + ',' + yT + ' ' + rightPts.join(' ') + ' ' + (CX + outerEdge) + ',' + yB;
      const holeFill = leftPts.join(' ') + ' ' + rightPts.slice().reverse().join(' ');
      s += '<polygon points="' + leftFill + '" fill="url(#dolomitePat)"/>';
      s += '<polygon points="' + rightFill + '" fill="url(#dolomitePat)"/>';
      s += '<polygon points="' + holeFill + '" fill="#FFFFFF" opacity="0.92"/>';
      if (prevOhTopBot && Math.abs(prevOhTopBot.hw - ohHw) > 1.5 && Math.abs(yT - prevOhTopBot.yB) < 6) {
        const maxX = Math.max(prevOhTopBot.hw, ohHw), minX = Math.min(prevOhTopBot.hw, ohHw);
        s += '<line x1="' + (CX - maxX) + '" y1="' + yT + '" x2="' + (CX - minX) + '" y2="' + yT + '" stroke="#334155" stroke-width="2"/>';
        s += '<line x1="' + (CX + minX) + '" y1="' + yT + '" x2="' + (CX + maxX) + '" y2="' + yT + '" stroke="#334155" stroke-width="2"/>';
      }
      s += '<polyline points="' + leftPts.join(' ') + '" fill="none" stroke="#334155" stroke-width="1.9" stroke-linejoin="round"/>';
      s += '<polyline points="' + rightPts.join(' ') + '" fill="none" stroke="#334155" stroke-width="1.9" stroke-linejoin="round"/>';
      if (ohH > 32) {
        const midOh = yT + ohH * 0.52;
        const cleanSz = oh.size.trim().endsWith('"') ? oh.size.trim() : (oh.size.trim() + '"');
        s += '<text x="' + CX + '" y="' + (midOh + 2) + '" text-anchor="middle" font-size="' + (ohHw < 24 ? '8.6' : '9.6') + '" font-weight="800" fill="#0F172A" class="mono">' + esc(cleanSz) + ' OH</text>';
      }
      prevOhTopBot = { hw: ohHw, yB };
    });

    // Surface Ground Line & Metallic Christmas Tree
    s += '<line x1="84" y1="' + TOP + '" x2="232" y2="' + TOP + '" stroke="#0F172A" stroke-width="1.8"/>';
    s += '<rect x="' + (CX - 33) + '" y="' + (TOP - 15) + '" width="66" height="15" rx="1" fill="url(#metalWellhead)" stroke="#0F172A" stroke-width="1.2"/>';
    s += '<polygon points="' + (CX - 24) + ',' + (TOP - 15) + ' ' + (CX + 24) + ',' + (TOP - 15) + ' ' + (CX + 14) + ',' + (TOP - 31) + ' ' + (CX - 14) + ',' + (TOP - 31) + '" fill="url(#metalWellhead)" stroke="#0F172A" stroke-width="1.2"/>';
    s += '<rect x="' + (CX - 9) + '" y="' + (TOP - 62) + '" width="18" height="31" fill="url(#metalWellhead)" stroke="#0F172A" stroke-width="1.2"/>';
    s += '<rect x="' + (CX - 28) + '" y="' + (TOP - 53) + '" width="56" height="8" rx="1" fill="#334155" stroke="#0F172A" stroke-width="1.1"/>';
    s += '<rect x="' + (CX - 32) + '" y="' + (TOP - 56) + '" width="5" height="14" rx="1" fill="#1E293B"/>';
    s += '<rect x="' + (CX + 27) + '" y="' + (TOP - 56) + '" width="5" height="14" rx="1" fill="#1E293B"/>';
    s += '<rect x="' + (CX - 6.5) + '" y="' + (TOP - 72) + '" width="13" height="10" rx="1" fill="#1E293B" stroke="#0F172A"/>';
    if (c.tubing.some(t => t.kind === 'srp')) {
      s += '<line x1="' + CX + '" y1="' + (TOP - 90) + '" x2="' + CX + '" y2="' + (TOP - 72) + '" stroke="#B45309" stroke-width="2.4"/>';
      s += '<path d="M' + (CX - 22) + ' ' + (TOP - 92) + ' L' + (CX + 34) + ' ' + (TOP - 82) + '" stroke="#B45309" stroke-width="3"/>';
    }

    // Bottom TD line
    s += '<line x1="' + (CX - lastOhHwSvg - 6) + '" y1="' + tdY + '" x2="' + (CX + lastOhHwSvg + 6) + '" y2="' + tdY + '" stroke="#0F172A" stroke-width="2.8"/>';

    // Casings & Liners (Liners start at TOL with API Liner Hanger double-wedges!)
    c.sortedCasings.forEach((csg, idx) => {
      const hw = hws[Math.min(idx, hws.length - 1)];
      const run = getCsgRunInfo(csg);
      const csgTopY = run.isLiner ? d2y(run.topDepthFt) : TOP;
      const sy = d2y(csg.shoeDepthFt);
      const col = '#' + csg.colorHex;
      const cw = 7;
      const cmtH = Math.max(0, sy - csgTopY);
      s += '<rect x="' + (CX - hw - cw) + '" y="' + csgTopY + '" width="' + cw + '" height="' + cmtH + '" fill="url(#cmtHatch)"/>';
      s += '<rect x="' + (CX + hw) + '" y="' + csgTopY + '" width="' + cw + '" height="' + cmtH + '" fill="url(#cmtHatch)"/>';
      s += '<line x1="' + (CX - hw) + '" y1="' + csgTopY + '" x2="' + (CX - hw) + '" y2="' + sy + '" stroke="' + col + '" stroke-width="2.8"/>';
      s += '<line x1="' + (CX + hw) + '" y1="' + csgTopY + '" x2="' + (CX + hw) + '" y2="' + sy + '" stroke="' + col + '" stroke-width="2.8"/>';
      if (run.isLiner) {
        // API Liner Hanger Double-Wedge Slips at TOL
        s += '<polygon points="' + (CX - hw - 1) + ',' + (csgTopY - 2) + ' ' + (CX - hw - 9) + ',' + (csgTopY + 7) + ' ' + (CX - hw - 1) + ',' + (csgTopY + 14) + '" fill="' + col + '" stroke="#0F172A" stroke-width="0.9"/>';
        s += '<polygon points="' + (CX + hw + 1) + ',' + (csgTopY - 2) + ' ' + (CX + hw + 9) + ',' + (csgTopY + 7) + ' ' + (CX + hw + 1) + ',' + (csgTopY + 14) + '" fill="' + col + '" stroke="#0F172A" stroke-width="0.9"/>';
        s += '<line x1="' + (CX - hw - 9) + '" y1="' + csgTopY + '" x2="' + (CX - hw + 2) + '" y2="' + csgTopY + '" stroke="#0F172A" stroke-width="1.5"/>';
        s += '<line x1="' + (CX + hw - 2) + '" y1="' + csgTopY + '" x2="' + (CX + hw + 9) + '" y2="' + csgTopY + '" stroke="#0F172A" stroke-width="1.5"/>';
        s += '<text x="' + (CX - hw - 12) + '" y="' + (csgTopY + 9) + '" text-anchor="end" font-size="7.5" font-weight="800" fill="' + col + '" class="mono">TOL</text>';
      }
      // Casing / Liner Shoe
      s += '<polygon points="' + (CX - hw) + ',' + (sy - 10) + ' ' + (CX - hw - 8) + ',' + sy + ' ' + (CX - hw) + ',' + sy + '" fill="' + col + '"/>';
      s += '<polygon points="' + (CX + hw) + ',' + (sy - 10) + ' ' + (CX + hw + 8) + ',' + sy + ' ' + (CX + hw) + ',' + sy + '" fill="' + col + '"/>';
    });

    // Perforations (True-Scaled to From–To MD · Producing / Isolated / Cemented / Proposed)
    c.perforations.forEach(p => {
      const pal = perfPalette(p.status);
      const y1Raw = d2y(p.fromFt);
      const y2Raw = d2y(p.toFt);
      const rawH = Math.max(0, y2Raw - y1Raw);
      const trueH = Math.max(4, rawH);
      const y1 = rawH < 4 ? (y1Raw + y2Raw) / 2 - trueH / 2 : y1Raw;
      const y2 = y1 + trueH;
      const isIso = p.status === 'Isolated';
      const isCmt = p.status === 'Cemented';
      const shots = Math.max(3, Math.min(28, Math.round(trueH / 5.5)));
      const jetHalf = Math.min(4.2, Math.max(2.0, (trueH / shots) * 0.45));
      for (let k = 0; k < shots; k++) {
        const sy = y1 + ((k + 0.5) / shots) * trueH;
        const jetFill = isCmt ? 'url(#perfCmtHatch)' : pal.primary;
        s += '<polygon points="' + (CX - prodHw) + ',' + (sy - jetHalf) + ' ' + (CX - prodHw - 21) + ',' + sy + ' ' + (CX - prodHw) + ',' + (sy + jetHalf) + '" fill="' + jetFill + '" stroke="' + pal.text + '" stroke-width="0.6"/>';
        s += '<polygon points="' + (CX + prodHw) + ',' + (sy - jetHalf) + ' ' + (CX + prodHw + 21) + ',' + sy + ' ' + (CX + prodHw) + ',' + (sy + jetHalf) + '" fill="' + jetFill + '" stroke="' + pal.text + '" stroke-width="0.6"/>';
      }
      s += '<text x="' + (CX - prodHw - 30) + '" y="' + ((y1 + y2) / 2 + 4) + '" text-anchor="end" font-size="11.5" font-weight="800" fill="' + pal.text + '">' + esc(p.code) + '</text>';
    });

    // Barriers & Plugs
    c.barriers.forEach(b => {
      const y1 = d2y(b.topDepthFt);
      const y2 = b.bottomDepthFt > b.topDepthFt ? Math.max(y1 + 12, d2y(b.bottomDepthFt)) : Math.max(y1 + 16, prodShoeY);
      const bw = prodHw * 2 - 4;
      const bx = CX - bw / 2;
      if (b.kind === 'cement_plug') {
        s += '<rect x="' + bx + '" y="' + y1 + '" width="' + bw + '" height="' + (y2 - y1) + '" fill="url(#plugCross)" stroke="#334155" stroke-width="1.4"/>';
      } else if (b.kind === 'bridge_plug' || b.kind === 'cement_retainer') {
        const bpH = 9;
        const capH = b.cementCapFt > 0 ? Math.max(4.5, Math.min(8, d2y(b.topDepthFt) - d2y(Math.max(0, b.topDepthFt - b.cementCapFt)))) : 0;
        let visY = y1;
        let minNextY = null, maxPrevY = null;
        c.perforations.forEach(p => {
          const py1 = d2y(p.fromFt), py2 = d2y(p.toFt);
          const pH = Math.max(10, py2 - py1);
          const pTop = (py2 - py1) < 10 ? (py1 + py2) / 2 - pH / 2 : py1;
          const pBot = pTop + pH;
          if (p.fromFt >= b.topDepthFt) minNextY = minNextY === null ? pTop : Math.min(minNextY, pTop);
          else if (p.toFt <= b.topDepthFt) maxPrevY = maxPrevY === null ? pBot : Math.max(maxPrevY, pBot);
        });
        const minY = maxPrevY !== null ? maxPrevY + 9 + bpH / 2 + capH : TOP + 12;
        const maxY = minNextY !== null ? minNextY - 9 - bpH / 2 : tdY - 8;
        if (minY <= maxY) visY = Math.max(minY, Math.min(maxY, visY));
        else visY = (minY + maxY) / 2;
        const plugTopY = visY - bpH / 2;
        if (capH > 0) {
          s += '<rect x="' + bx + '" y="' + (plugTopY - capH) + '" width="' + bw + '" height="' + capH + '" fill="url(#plugCross)" stroke="#475569" stroke-width="0.9"/>';
        }
        s += '<rect x="' + bx + '" y="' + plugTopY + '" width="' + bw + '" height="' + bpH + '" fill="#1E293B" stroke="#0F172A" stroke-width="1.1"/>';
        s += '<text x="' + CX + '" y="' + (visY + 2.5) + '" text-anchor="middle" font-size="6.5" font-weight="800" fill="#FFF">' + (b.kind === 'bridge_plug' ? 'BP' : 'CR') + '</text>';
      } else {
        s += '<rect x="' + (CX - 9) + '" y="' + (y1 - 4.5) + '" width="18" height="9" fill="#B91C1C" stroke="#7F1D1D"/>';
      }
    });

    // Contoured ESP Power Cable & SSSV Control Line (follows tapered tubing ODs cleanly!)
    const espRow = c.tubing.find(t => t.kind === 'esp');
    if (espRow && visLayout.byId[espRow.id]) {
      const espTopY = visLayout.byId[espRow.id].visTopY;
      const cablePts = [];
      let curX = CX + (visLayout.rows[0] ? Math.min(prodHw - 2.5, visLayout.rows[0].upperPipeHw + 3.2) : 11);
      cablePts.push(curX.toFixed(1) + ',' + TOP);
      visLayout.rows.forEach(v => {
        if (v.row.id === espRow.id || v.visTopY >= espTopY) return;
        if (v.row.kind === 'tubing' || v.row.kind === 'pup_joint') {
          const cxRun = CX + Math.min(prodHw - 2.5, v.halfW + 3.2);
          cablePts.push(cxRun.toFixed(1) + ',' + v.visTopY);
          cablePts.push(cxRun.toFixed(1) + ',' + Math.min(espTopY, v.visBotY));
          curX = cxRun;
        }
      });
      cablePts.push(curX.toFixed(1) + ',' + espTopY);
      cablePts.push((CX + 5).toFixed(1) + ',' + (espTopY + 2));
      s += '<polyline points="' + cablePts.join(' ') + '" fill="none" stroke="#EA580C" stroke-width="1.75" stroke-linejoin="round"/>';
    }
    const sssvRow = c.tubing.find(t => t.kind === 'sssv');
    if (sssvRow && visLayout.byId[sssvRow.id]) {
      const sssvY = visLayout.byId[sssvRow.id].visMidY;
      const ctrlX = CX - Math.min(prodHw - 2.5, (visLayout.byId[sssvRow.id].upperPipeHw || 7.5) + 3.2);
      s += '<line x1="' + ctrlX.toFixed(1) + '" y1="' + TOP + '" x2="' + ctrlX.toFixed(1) + '" y2="' + sssvY + '" stroke="#DC2626" stroke-width="1.35" stroke-dasharray="4 2"/>';
    }
    // (Sucker Rod / PCP Drive Rod Strings render between Pass 1 pipes and Pass 2 tools so tools stay in foreground!)

    // PASS 1 (BACKGROUND): Pipe Bodies with PROPORTIONAL OD Widths & Guaranteed Visible Small Pipes
    visLayout.rows.forEach(v => {
      const t = v.row;
      if (t.kind !== 'tubing' && t.kind !== 'pup_joint' && t.kind !== 'flow_coupling' && t.kind !== 'expansion_joint' && t.kind !== 'mud_anchor' && t.kind !== 'blast_joint' && t.kind !== 'perf_sub') return;
      const y1 = v.visTopY, h = Math.max(4, v.visH), hw = v.halfW;
      const col = '#' + t.colorHex;
      if (t.kind === 'tubing') {
        s += '<rect x="' + (CX - hw) + '" y="' + y1 + '" width="' + (hw * 2) + '" height="' + h + '" fill="#E0F2FE" stroke="' + col + '" stroke-width="1.5"/>';
        s += '<line x1="' + (CX - hw * 0.45) + '" y1="' + y1 + '" x2="' + (CX - hw * 0.45) + '" y2="' + (y1 + h) + '" stroke="#FFFFFF" stroke-width="1" opacity="0.65"/>';
        if (t.lengthFt <= 150) {
          // Crisp coupling ticks on short tubing spacers so they stand out clearly
          s += '<line x1="' + (CX - hw - 1.8) + '" y1="' + (y1 + 2) + '" x2="' + (CX + hw + 1.8) + '" y2="' + (y1 + 2) + '" stroke="#0369A1" stroke-width="1.4"/>';
          s += '<line x1="' + (CX - hw - 1.8) + '" y1="' + (y1 + h - 2) + '" x2="' + (CX + hw + 1.8) + '" y2="' + (y1 + h - 2) + '" stroke="#0369A1" stroke-width="1.4"/>';
        }
      } else if (t.kind === 'pup_joint') {
        s += '<rect x="' + (CX - hw - 0.8) + '" y="' + y1 + '" width="' + (hw * 2 + 1.6) + '" height="' + h + '" fill="#BAE6FD" stroke="#0284C7" stroke-width="1.6"/>';
        s += '<line x1="' + (CX - hw - 2.6) + '" y1="' + y1 + '" x2="' + (CX + hw + 2.6) + '" y2="' + y1 + '" stroke="#0369A1" stroke-width="1.9"/>';
        s += '<line x1="' + (CX - hw - 2.6) + '" y1="' + (y1 + h) + '" x2="' + (CX + hw + 2.6) + '" y2="' + (y1 + h) + '" stroke="#0369A1" stroke-width="1.9"/>';
        if (h >= 14) {
          s += '<text x="' + CX + '" y="' + (y1 + h / 2 + 2.8) + '" text-anchor="middle" font-size="6.8" font-weight="800" fill="#0C4A6E">PUP</text>';
        }
      } else if (t.kind === 'flow_coupling') {
        const fcW = Math.min(prodHw - 3, hw + 1.8);
        s += '<rect x="' + (CX - fcW) + '" y="' + y1 + '" width="' + (fcW * 2) + '" height="' + h + '" fill="#CBD5E1" stroke="#334155" stroke-width="1.5"/>';
        s += '<text x="' + CX + '" y="' + (y1 + h / 2 + 2.8) + '" text-anchor="middle" font-size="6.8" font-weight="800" fill="#1E293B">FC</text>';
      } else if (t.kind === 'expansion_joint') {
        const exW = Math.min(prodHw - 3, hw + 1.4);
        s += '<rect x="' + (CX - exW) + '" y="' + y1 + '" width="' + (exW * 2) + '" height="' + h + '" fill="#E2E8F0" stroke="#475569" stroke-width="1.4" stroke-dasharray="3 2"/>';
        s += '<text x="' + CX + '" y="' + (y1 + h / 2 + 2.8) + '" text-anchor="middle" font-size="6.6" font-weight="800" fill="#334155">EXP</text>';
      } else if (t.kind === 'mud_anchor') {
        s += '<rect x="' + (CX - hw - 0.8) + '" y="' + y1 + '" width="' + (hw * 2 + 1.6) + '" height="' + h + '" fill="#D6D3D1" stroke="#57534E" stroke-width="1.4"/>';
        s += '<text x="' + CX + '" y="' + (y1 + h / 2 + 2.8) + '" text-anchor="middle" font-size="6.6" font-weight="800" fill="#44403C">MUD</text>';
      } else if (t.kind === 'blast_joint') {
        const bjW = Math.min(prodHw - 3, hw + 2.0);
        s += '<rect x="' + (CX - bjW) + '" y="' + y1 + '" width="' + (bjW * 2) + '" height="' + h + '" fill="#334155" stroke="#0F172A" stroke-width="1.3"/>';
        s += '<text x="' + CX + '" y="' + (y1 + h / 2 + 2.8) + '" text-anchor="middle" font-size="6.8" font-weight="800" fill="#F8FAFC">BJ</text>';
      } else {
        s += '<rect x="' + (CX - hw) + '" y="' + y1 + '" width="' + (hw * 2) + '" height="' + h + '" fill="#E0F2FE" stroke="#0369A1" stroke-width="1.4" stroke-dasharray="2 2"/>';
        s += '<text x="' + CX + '" y="' + (y1 + h / 2 + 2.8) + '" text-anchor="middle" font-size="6.2" font-weight="800" fill="#0369A1">PERF</text>';
      }
    });

    // PASS 1.5 (INSIDE TUBING BORE, BEHIND ALL DOWNHOLE TOOLS!): Sucker Rod & PCP Drive Rod Strings
    const rodRows = c.tubing.filter(t => t.kind === 'srp' || t.kind === 'pcp');
    const rodEnd = rodRows.length ? rodRows[rodRows.length - 1] : null;
    if (rodEnd && visLayout.byId[rodEnd.id]) {
      const rodCol = rodEnd.kind === 'srp' ? '#4C1D95' : '#0F766E';
      s += '<line x1="' + CX + '" y1="' + (TOP - 11) + '" x2="' + CX + '" y2="' + (visLayout.byId[rodEnd.id].visTopY + 6) + '" stroke="' + rodCol + '" stroke-width="2.2"/>';
    }
    if (c.pumpSpecsSrp && !c.tubing.some(t => t.kind === 'srp')) {
      const pSrp = c.pumpSpecsSrp;
      const psnV = visLayout.byId[pSrp.targetPsn.id];
      if (psnV) {
        const isTop = pSrp.seatMode === 'top_hold_down';
        const rawScaledH = Math.abs(d2y(pSrp.targetPsn.bottomDepthFt + pSrp.pumpLengthFt) - d2y(pSrp.targetPsn.bottomDepthFt));
        const pH = Math.max(15, Math.min(28, rawScaledH * 2.2 + 12));
        const rodEndY = isTop ? (psnV.visBotY + 2) : Math.max(TOP + 18, psnV.visTopY - pH + 2);
        s += '<line x1="' + CX + '" y1="' + (TOP - 11) + '" x2="' + CX + '" y2="' + rodEndY + '" stroke="#4C1D95" stroke-width="2.2"/>';
        s += '<line x1="' + (CX - 0.4) + '" y1="' + (TOP - 11) + '" x2="' + (CX - 0.4) + '" y2="' + rodEndY + '" stroke="#DDD6FE" stroke-width="0.7" opacity="0.75"/>';
        for (let ty = TOP + 34; ty < rodEndY - 16; ty += 46) {
          s += '<rect x="' + (CX - 1.9) + '" y="' + (ty - 1.2) + '" width="3.8" height="2.4" rx="0.5" fill="#5B21B6" stroke="#1E1B4B" stroke-width="0.45"/>';
        }
      }
    }

    // PASS 2 (FOREGROUND): Non-Overlapping OD-Proportional Downhole Tools, Tapered Crossovers & Lift Pumps
    visLayout.rows.forEach(v => {
      const t = v.row;
      if (t.kind === 'datum' || t.kind === 'tubing' || t.kind === 'pup_joint' || t.kind === 'flow_coupling' || t.kind === 'expansion_joint' || t.kind === 'mud_anchor' || t.kind === 'blast_joint' || t.kind === 'perf_sub') return;
      const y1 = v.visTopY, y2 = v.visBotY, ym = v.visMidY, h = Math.max(9, v.visH), hw = v.halfW;
      const col = '#' + t.colorHex;
      if (t.kind === 'hanger') {
        s += '<rect x="' + (CX - hw) + '" y="' + (TOP - 4) + '" width="' + (hw * 2) + '" height="9" rx="1.5" fill="#CBD5E1" stroke="#334155" stroke-width="1.3"/>';
        if (t.hangerType === 'esp_feedthrough' || espRow) {
          s += '<circle cx="' + (CX + hw - 4.5) + '" cy="' + (TOP + 0.5) + '" r="2.2" fill="#EA580C" stroke="#7C2D12" stroke-width="0.7"/>';
        }
      } else if (t.kind === 'crossover') {
        const topW = Math.min(prodHw - 3, Math.max(v.upperPipeHw + 2.6, 8.2));
        const botW = Math.min(prodHw - 3, Math.max(v.lowerPipeHw + 2.6, 7.2));
        s += '<polygon points="' + (CX - topW - 1) + ',' + (y1 - 0.5) + ' ' + (CX + topW + 1) + ',' + (y1 - 0.5) + ' ' + (CX + botW + 1) + ',' + (y2 + 0.5) + ' ' + (CX - botW - 1) + ',' + (y2 + 0.5) + '" fill="#FFFFFF" fill-opacity="0.92"/>';
        s += '<polygon points="' + (CX - topW) + ',' + y1 + ' ' + (CX + topW) + ',' + y1 + ' ' + (CX + botW) + ',' + y2 + ' ' + (CX - botW) + ',' + y2 + '" fill="#EDE9FE" stroke="#6D28D9" stroke-width="1.6"/>';
        s += '<text x="' + CX + '" y="' + (ym + 3) + '" text-anchor="middle" font-size="7.6" font-weight="800" fill="#4C1D95">XO</text>';
      } else if (t.kind === 'packer' || t.kind === 'tac') {
        const pkW = Math.max(14, prodHw - 2);
        const mHw = Math.max(4.5, Math.min(pkW - 5, v.upperPipeHw));
        s += '<rect x="' + (CX - pkW) + '" y="' + y1 + '" width="' + (pkW * 2) + '" height="' + h + '" fill="#EDE9FE" stroke="' + col + '" stroke-width="1.5"/>';
        s += '<line x1="' + (CX - pkW) + '" y1="' + y1 + '" x2="' + (CX - mHw) + '" y2="' + y2 + '" stroke="' + col + '" stroke-width="1.3"/>';
        s += '<line x1="' + (CX - pkW) + '" y1="' + y2 + '" x2="' + (CX - mHw) + '" y2="' + y1 + '" stroke="' + col + '" stroke-width="1.3"/>';
        s += '<line x1="' + (CX + pkW) + '" y1="' + y1 + '" x2="' + (CX + mHw) + '" y2="' + y2 + '" stroke="' + col + '" stroke-width="1.3"/>';
        s += '<line x1="' + (CX + pkW) + '" y1="' + y2 + '" x2="' + (CX + mHw) + '" y2="' + y1 + '" stroke="' + col + '" stroke-width="1.3"/>';
        s += '<rect x="' + (CX - mHw) + '" y="' + y1 + '" width="' + (mHw * 2) + '" height="' + h + '" fill="#E0F2FE" stroke="#0284C7" stroke-width="1.2"/>';
      } else if (t.kind === 'esp') {
        s += '<rect x="' + (CX - hw - 1) + '" y="' + (y1 - 1) + '" width="' + (hw * 2 + 2) + '" height="' + (h + 2) + '" rx="4" fill="#FFFFFF" fill-opacity="0.95"/>';
        s += '<rect x="' + (CX - hw) + '" y="' + y1 + '" width="' + (hw * 2) + '" height="' + h + '" rx="3.5" fill="url(#espGrad)" stroke="#0F172A" stroke-width="1.6"/>';
        s += '<line x1="' + (CX - hw + 3) + '" y1="' + (y1 + 3) + '" x2="' + (CX - hw + 3) + '" y2="' + (y2 - 3) + '" stroke="#93C5FD" stroke-width="1.4" opacity="0.65"/>';
        s += '<line x1="' + (CX - hw) + '" y1="' + (y1 + h * 0.34) + '" x2="' + (CX + hw) + '" y2="' + (y1 + h * 0.34) + '" stroke="#BFDBFE" stroke-width="1"/>';
        s += '<line x1="' + (CX - hw) + '" y1="' + (y1 + h * 0.68) + '" x2="' + (CX + hw) + '" y2="' + (y1 + h * 0.68) + '" stroke="#BFDBFE" stroke-width="1"/>';
        s += '<text x="' + CX + '" y="' + (y1 + h * 0.56) + '" text-anchor="middle" font-size="9.4" font-weight="800" fill="#FFFFFF">ESP</text>';
      } else if (t.kind === 'srp') {
        const seatMode = t.srpSeatMode || 'bottom_hold_down';
        const hasLinkedPsn = Boolean(t.seatedPsnId && c.tubing.some(x => x.id === t.seatedPsnId && x.kind === 'psn'));
        const cupW = Math.max(5.5, hw * 0.76);
        s += '<rect x="' + (CX - hw - 1) + '" y="' + (y1 - 1) + '" width="' + (hw * 2 + 2) + '" height="' + (h + 2) + '" rx="3" fill="#FFFFFF" fill-opacity="0.95"/>';
        s += '<rect x="' + (CX - hw) + '" y="' + y1 + '" width="' + (hw * 2) + '" height="' + h + '" rx="2.5" fill="' + col + '" stroke="#0F172A" stroke-width="1.4"/>';
        if (hasLinkedPsn && seatMode === 'bottom_hold_down') {
          s += '<polygon points="' + (CX - hw + 1) + ',' + (y1 + h - 4) + ' ' + (CX + hw - 1) + ',' + (y1 + h - 4) + ' ' + (CX + cupW) + ',' + (y1 + h + 3) + ' ' + (CX - cupW) + ',' + (y1 + h + 3) + '" fill="#F59E0B" stroke="#78350F" stroke-width="0.9"/>';
        } else if (hasLinkedPsn && seatMode === 'top_hold_down') {
          s += '<polygon points="' + (CX - cupW) + ',' + (y1 - 3) + ' ' + (CX + cupW) + ',' + (y1 - 3) + ' ' + (CX + hw - 1) + ',' + (y1 + 4) + ' ' + (CX - hw + 1) + ',' + (y1 + 4) + '" fill="#F59E0B" stroke="#78350F" stroke-width="0.9"/>';
        }
        s += '<circle cx="' + CX + '" cy="' + (y1 + (hasLinkedPsn && seatMode === 'top_hold_down' ? 10 : 8)) + '" r="2.3" fill="#FDE68A" stroke="#0F172A" stroke-width="0.6"/>';
        s += '<circle cx="' + CX + '" cy="' + (y1 + h - (hasLinkedPsn && seatMode === 'bottom_hold_down' ? 10 : 8)) + '" r="2.3" fill="#FDE68A" stroke="#0F172A" stroke-width="0.6"/>';
        s += '<text x="' + CX + '" y="' + (ym + 3.2) + '" text-anchor="middle" font-size="8.0" font-weight="800" fill="#FFFFFF">SRP</text>';
      } else if (t.kind === 'pcp') {
        s += '<rect x="' + (CX - hw - 1) + '" y="' + (y1 - 1) + '" width="' + (hw * 2 + 2) + '" height="' + (h + 2) + '" rx="3" fill="#FFFFFF" fill-opacity="0.95"/>';
        s += '<rect x="' + (CX - hw) + '" y="' + y1 + '" width="' + (hw * 2) + '" height="' + h + '" rx="2.5" fill="' + col + '" stroke="#0F172A" stroke-width="1.4"/>';
        s += '<text x="' + CX + '" y="' + (ym + 3.2) + '" text-anchor="middle" font-size="8.4" font-weight="800" fill="#FFFFFF">PCP</text>';
      } else if (t.kind === 'bull_plug') {
        const bpW = Math.max(5.5, v.upperPipeHw + 0.5);
        s += '<path d="M' + (CX - bpW) + ' ' + y1 + ' H' + (CX + bpW) + ' V' + (y1 + h * 0.45) + ' Q' + CX + ' ' + (y2 + 2) + ' ' + (CX - bpW) + ' ' + (y1 + h * 0.45) + ' Z" fill="#475569" stroke="#0F172A" stroke-width="1.3"/>';
      } else {
        const toolTheme = {
          psn: { bg: '#FEF08A', bd: '#B45309', tx: '#78350F', lbl: 'PSN' },
          check_valve: { bg: '#D1FAE5', bd: '#059669', tx: '#065F46', lbl: 'CV' },
          drain_sub: { bg: '#FEF3C7', bd: '#D97706', tx: '#92400E', lbl: 'DRN' },
          chem_inj: { bg: '#DCFCE7', bd: '#16A34A', tx: '#166534', lbl: 'CIM' },
          seal_assembly: { bg: '#CCFBF1', bd: '#0D9488', tx: '#115E59', lbl: 'SEAL' },
          on_off_tool: { bg: '#E0E7FF', bd: '#4338CA', tx: '#312E81', lbl: 'O/O' },
          shear_sub: { bg: '#FFE4E6', bd: '#E11D48', tx: '#9F1239', lbl: 'SHR' },
          pdg: { bg: '#E0F2FE', bd: '#0369A1', tx: '#0C4A6E', lbl: 'PDG' },
          y_tool: { bg: '#F3E8FF', bd: '#7C3AED', tx: '#5B21B6', lbl: 'Y-TL' },
          ssd: { bg: t.valveState !== 'closed' ? '#CCFBF1' : '#FED7AA', bd: col, tx: '#0F172A', lbl: 'SSD' },
          sssv: { bg: '#FEE2E2', bd: '#DC2626', tx: '#991B1B', lbl: 'SSSV' },
          glv: { bg: '#DBEAFE', bd: '#2563EB', tx: '#1E3A8A', lbl: 'GLV' },
          nipple: { bg: '#FDE68A', bd: col, tx: '#78350F', lbl: 'XN' }
        }[t.kind] || { bg: '#FDE68A', bd: col, tx: '#78350F', lbl: t.kind.slice(0, 4).toUpperCase() };
        s += '<rect x="' + (CX - hw - 1) + '" y="' + (y1 - 1) + '" width="' + (hw * 2 + 2) + '" height="' + (h + 2) + '" rx="3" fill="#FFFFFF" fill-opacity="0.95"/>';
        s += '<rect x="' + (CX - hw) + '" y="' + y1 + '" width="' + (hw * 2) + '" height="' + h + '" rx="2.5" fill="' + toolTheme.bg + '" stroke="' + toolTheme.bd + '" stroke-width="1.55"/>';
        if (t.kind === 'psn') {
          const hasBotSrp = c.tubing.some(x => x.kind === 'srp' && x.seatedPsnId === t.id && (x.srpSeatMode || 'bottom_hold_down') === 'bottom_hold_down');
          const hasTopSrp = c.tubing.some(x => x.kind === 'srp' && x.seatedPsnId === t.id && x.srpSeatMode === 'top_hold_down');
          if (hasBotSrp) {
            s += '<polygon points="' + (CX - Math.max(5.5, hw * 0.65)) + ',' + (y1 - 0.5) + ' ' + (CX + Math.max(5.5, hw * 0.65)) + ',' + (y1 - 0.5) + ' ' + (CX + Math.max(4, hw * 0.45)) + ',' + (y1 + 3.2) + ' ' + (CX - Math.max(4, hw * 0.45)) + ',' + (y1 + 3.2) + '" fill="#D97706" stroke="#78350F" stroke-width="0.7"/>';
          }
          if (hasTopSrp) {
            s += '<line x1="' + CX + '" y1="' + y1 + '" x2="' + CX + '" y2="' + (y1 + 3.2) + '" stroke="#5B21B6" stroke-width="2"/>';
            s += '<line x1="' + CX + '" y1="' + (y1 + h - 3.2) + '" x2="' + CX + '" y2="' + (y1 + h) + '" stroke="#5B21B6" stroke-width="2"/>';
          }
        }
        s += '<text x="' + CX + '" y="' + (ym + 3.1) + '" text-anchor="middle" font-size="' + (toolTheme.lbl.length >= 4 ? '7.2' : '8.1') + '" font-weight="800" fill="' + toolTheme.tx + '">' + esc(toolTheme.lbl) + '</text>';
      }
    });

    // PUMP-SPECS-DRIVEN SCALED SRP INSERT PUMP HUNG/SEATED AT TARGET PSN (Rod String sits behind Pass 2 tools!)
    if (c.pumpSpecsSrp && !c.tubing.some(t => t.kind === 'srp')) {
      const pSrp = c.pumpSpecsSrp;
      const psnV = visLayout.byId[pSrp.targetPsn.id];
      if (psnV) {
        const isTop = pSrp.seatMode === 'top_hold_down';
        const rawScaledH = Math.abs(d2y(pSrp.targetPsn.bottomDepthFt + pSrp.pumpLengthFt) - d2y(pSrp.targetPsn.bottomDepthFt));
        const pH = Math.max(15, Math.min(28, rawScaledH * 2.2 + 12));
        const pTopY = isTop ? (psnV.visBotY + 0.5) : Math.max(TOP + 18, psnV.visTopY - pH);
        const pBotY = isTop ? Math.min(BOT - 8, psnV.visBotY + pH) : (psnV.visTopY - 0.5);
        const actualH = Math.max(14, pBotY - pTopY);
        const pMidY = (pTopY + pBotY) / 2;
        const srpW = Math.max(4.4, Math.min((psnV.upperPipeHw || 6.5) - 0.5, (psnV.halfW || 11) * 0.52));
        const cupW = Math.min((psnV.halfW || 11) - 1.5, srpW + 1.6);
        // Surface Stuffing Box Cap above Wellhead
        s += '<rect x="' + (CX - 3.6) + '" y="' + (TOP - 16) + '" width="7.2" height="4.5" rx="1" fill="#5B21B6" stroke="#0F172A" stroke-width="0.8"/>';
        // Slim scaled Insert Pump Barrel + Sheen
        s += '<rect x="' + (CX - srpW) + '" y="' + pTopY + '" width="' + (srpW * 2) + '" height="' + actualH + '" rx="1.8" fill="#6D28D9" stroke="#1E1B4B" stroke-width="1.05"/>';
        s += '<line x1="' + (CX - srpW * 0.45) + '" y1="' + (pTopY + 2) + '" x2="' + (CX - srpW * 0.45) + '" y2="' + (pBotY - 2) + '" stroke="#DDD6FE" stroke-width="0.9" opacity="0.55"/>';
        // Amber Hold-Down Collar interlocked at PSN shoulder
        if (isTop) {
          s += '<polygon points="' + (CX - cupW) + ',' + (psnV.visBotY - 1.2) + ' ' + (CX + cupW) + ',' + (psnV.visBotY - 1.2) + ' ' + (CX + srpW) + ',' + (psnV.visBotY + 3.2) + ' ' + (CX - srpW) + ',' + (psnV.visBotY + 3.2) + '" fill="#F59E0B" stroke="#78350F" stroke-width="0.85"/>';
        } else {
          s += '<polygon points="' + (CX - srpW) + ',' + (psnV.visTopY - 3.2) + ' ' + (CX + srpW) + ',' + (psnV.visTopY - 3.2) + ' ' + (CX + cupW) + ',' + (psnV.visTopY + 1.2) + ' ' + (CX - cupW) + ',' + (psnV.visTopY + 1.2) + '" fill="#F59E0B" stroke="#78350F" stroke-width="0.85"/>';
        }
        s += '<circle cx="' + CX + '" cy="' + (pTopY + (isTop ? Math.min(7, actualH * 0.35) : Math.min(5, actualH * 0.25))) + '" r="1.35" fill="#FDE68A" stroke="#1E1B4B" stroke-width="0.45"/>';
        s += '<circle cx="' + CX + '" cy="' + (pBotY - (!isTop ? Math.min(7, actualH * 0.35) : Math.min(4.5, actualH * 0.22))) + '" r="1.35" fill="#FDE68A" stroke="#1E1B4B" stroke-width="0.45"/>';
        s += '<text x="' + (CX - Math.max(psnV.upperPipeHw || 6.5, srpW) - 4) + '" y="' + (pMidY + 2.4) + '" text-anchor="end" font-size="6.6" font-weight="800" fill="#5B21B6">SRP</text>';
      }
    }

    // Crisp Bold Print-Ready Right Callouts (Click ANY label to edit text directly!)
    rawC.forEach(rc => {
      const ty = rc.anchorY;
      const ly = yMap[rc.id];
      const elbowX = 224;
      const labelX = 236;
      if (omitCalloutText) {
        s += '<polyline points="' + rc.x + ',' + ty + ' ' + elbowX + ',' + ty + ' ' + (elbowX + 10) + ',' + ly + ' 246,' + ly + '" fill="none" stroke="' + rc.color + '" stroke-width="1.6"/>';
        s += '<circle cx="' + rc.x + '" cy="' + ty + '" r="2.8" fill="' + rc.color + '"/>';
        return;
      }
      const safeId = esc(rc.id).replace(/'/g, '');
      s += '<g style="cursor:pointer" onclick="openCalloutEditor(\'' + safeId + '\')">';
      s += '<title>Click to edit label text</title>';
      s += '<polyline points="' + rc.x + ',' + ty + ' ' + elbowX + ',' + ty + ' ' + (elbowX + 7) + ',' + ly + ' ' + (labelX - 2) + ',' + ly + '" fill="none" stroke="' + rc.color + '" stroke-width="1.5"/>';
      s += '<circle cx="' + rc.x + '" cy="' + ty + '" r="2.7" fill="' + rc.color + '"/>';
      s += '<rect x="' + (labelX - 2) + '" y="' + (ly - 14) + '" width="203" height="29" rx="2.5" fill="#FFFFFF" fill-opacity="0.92"/>';
      const tStr = String(rc.title || '');
      const sStr = String(rc.sub || '');
      s += '<text x="' + (labelX + 2) + '" y="' + (ly - 1.5) + '" font-size="10.5" font-weight="800" fill="' + rc.color + '">' + esc(tStr.length > 31 ? tStr.slice(0, 30) + '…' : tStr) + '</text>';
      s += '<text x="' + (labelX + 2) + '" y="' + (ly + 11) + '" font-size="8.5" font-weight="700" fill="#1E293B" class="mono">' + esc(sStr.length > 39 ? sStr.slice(0, 38) + '…' : sStr) + '</text>';
      s += '</g>';
    });

    const calloutItems = rawC.map(rc => ({
      id: rc.id,
      title: String(rc.title || ''),
      sub: String(rc.sub || ''),
      color: String(rc.color || '#0F172A'),
      ly: yMap[rc.id]
    }));

    return { inner: s, maxD, callouts: calloutItems };
  }

  function computeVerticalHeight(c) {
    const hasPs = Boolean(c.pumpSpecs && c.pumpSpecs.enabled && c.pumpSpecs.rows.length > 0);
    const estRightH =
      250 +
      (c.tubing.length + 1) * 28 + 68 +
      c.casings.length * 28 + 62 +
      Math.max(1, c.perforations.length) * 29 + 62 +
      (c.barriers.length > 0 ? c.barriers.length * 28 + 58 : 0) +
      (hasPs ? 84 + c.pumpSpecs.rows.length * 24 + 34 : 0) +
      88;
    return Math.max(1420, estRightH);
  }

  function buildLeftPanelOnlySvg(c, traj, opts) {
    const diagramOnly = Boolean(opts && opts.diagramOnly);
    const H = computeVerticalHeight(c);
    const bodyTop = 184;
    const bodyH = H - 248;
    const panelW = diagramOnly ? 222 : 416;
    const leftRes = buildWellboreLeftPanelInner(c, traj, H, { omitCalloutText: diagramOnly });
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="25 ' + bodyTop + ' ' + panelW + ' ' + bodyH + '" width="' + panelW + '" height="' + bodyH + '">' +
      buildWellboreDefs() +
      '<rect x="25" y="' + bodyTop + '" width="' + panelW + '" height="' + bodyH + '" fill="#FFFFFF"/>' +
      leftRes.inner +
      '</svg>';
    if (diagramOnly) {
      return { svg, callouts: leftRes.callouts, bodyTop, bodyH, width: panelW };
    }
    return svg;
  }

  function buildVerticalSvg(c, traj) {
    const hasPs = Boolean(c.pumpSpecs && c.pumpSpecs.enabled && c.pumpSpecs.rows.length > 0);
    const W = 1120;
    const H = computeVerticalHeight(c);
    const leftRes = buildWellboreLeftPanelInner(c, traj, H);
    const maxD = leftRes.maxD;
    const lbl = c.labels || {};

    let s = '';
    s += '<svg id="activeWellboreSvg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '">';
    s += buildWellboreDefs();
    s += '<rect width="' + W + '" height="' + H + '" fill="#FFFFFF"/>';

    // Outer Engineering Drawing Frame
    s += '<rect x="24" y="24" width="1072" height="' + (H - 48) + '" fill="#FFFFFF" stroke="#0F172A" stroke-width="1.5"/>';
    s += '<rect x="24" y="24" width="1072" height="6" fill="#14532D"/>';

    // 3-Zone Corporate Header (Matches ProposedWellboreSketch.tsx 1:1)
    s += '<rect x="25" y="30" width="1070" height="122" fill="#F8FAFC"/>';
    s += '<line x1="24" y1="152" x2="1096" y2="152" stroke="#0F172A" stroke-width="1.2"/>';
    s += '<line x1="330" y1="30" x2="330" y2="152" stroke="#CBD5E1" stroke-width="1"/>';
    s += '<line x1="944" y1="30" x2="944" y2="152" stroke="#CBD5E1" stroke-width="1"/>';

    // Zone 1: Company Identity (Bold Print-Ready)
    const compName = String(c.header.company || 'EL HAMRA OIL').replace(/\s+COMPANY$/i, '').toUpperCase();
    s += '<text x="44" y="69" font-size="25" font-weight="800" fill="#14532D" letter-spacing="0.4">' + esc(compName) + '</text>';
    s += '<text x="44" y="95" font-size="12.8" font-weight="700" fill="#1E293B">' + esc(lbl.departmentSubtitle || 'Petroleum Engineering Department') + '</text>';
    s += '<text x="44" y="117" font-size="10.4" font-weight="700" fill="#334155" letter-spacing="0.5" class="mono">' + esc(String(c.header.field || 'ALAMEIN').toUpperCase()) + ' FIELD · ' + esc(lbl.regionSubtitle || 'WESTERN DESERT') + '</text>';

    // Zone 2: Title + Metadata Columns + Coordinates & Max Inc
    s += '<text x="637" y="59" text-anchor="middle" font-size="22" font-weight="800" fill="#0F172A" letter-spacing="0.5">' + esc((c.header.title || 'PROPOSED WELLBORE SKETCH').toUpperCase()) + '</text>';
    s += '<line x1="350" y1="73" x2="924" y2="73" stroke="#94A3B8" stroke-width="1"/>';
    [
      { x: 354, k: 'FIELD', v: c.header.field || '—' },
      { x: 500, k: 'WELL', v: c.header.well || '—' },
      { x: 678, k: 'RIG', v: c.header.rig || '—' },
      { x: 806, k: 'DATE', v: c.header.date || '—' }
    ].forEach(m => {
      s += '<text x="' + m.x + '" y="88" font-size="9.5" font-weight="800" fill="#334155" class="mono">' + m.k + '</text>';
      s += '<text x="' + m.x + '" y="108" font-size="14.5" font-weight="800" fill="#0F172A">' + esc(m.v) + '</text>';
    });
    s += '<line x1="350" y1="120" x2="924" y2="120" stroke="#CBD5E1" stroke-width="0.9"/>';
    s += '<text x="354" y="139" font-size="10.2" font-weight="800" fill="#334155" class="mono">LAT: <tspan fill="#0F172A">' + esc(c.header.latitude || '—') + '</tspan></text>';
    s += '<text x="546" y="139" font-size="10.2" font-weight="800" fill="#334155" class="mono">LONG: <tspan fill="#0F172A">' + esc(c.header.longitude || '—') + '</tspan></text>';
    s += '<text x="744" y="139" font-size="10.2" font-weight="800" fill="#334155" class="mono">MAX INC: <tspan fill="#1D4ED8">' + traj.maxIncDeg.toFixed(1) + '° @ ' + Math.round(traj.maxIncMdFt || 0).toLocaleString() + '\'</tspan></text>';

    // Zone 3: Official Logo Card
    s += '<rect x="962" y="39" width="114" height="104" rx="4" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1"/>';
    if (LOGO_DATA_URL) {
      s += '<image href="' + LOGO_DATA_URL + '" x="972" y="44" width="94" height="94" preserveAspectRatio="xMidYMid meet"/>';
    }

    // Left Panel Divider & Title Strip
    s += '<line x1="441" y1="152" x2="441" y2="' + (H - 64) + '" stroke="#94A3B8" stroke-width="1.2"/>';
    s += '<rect x="25" y="153" width="416" height="32" fill="#F1F5F9"/>';
    s += '<line x1="25" y1="185" x2="441" y2="185" stroke="#94A3B8" stroke-width="1"/>';
    s += '<text x="39" y="173" font-size="11.4" font-weight="800" fill="#0F172A" letter-spacing="0.4">' + esc(lbl.leftPanelTitle || 'WELLBORE SKETCH') + '</text>';
    s += leftRes.inner;

    // Right Panel (x = 456, width = 620)
    const TX = 456, TW = 620;
    let cy = 168;

    // 4 Datum KPI Cards (Bold Print-Ready)
    const kpiCards = [
      { x: 456, w: 146, l: lbl.kpiKbLabel || 'KELLY BUSHING (KB)', v: c.header.kbFt + ' ft', c: '#0F172A' },
      { x: 612, w: 146, l: lbl.kpiGlLabel || 'GROUND LEVEL (GL)', v: c.header.glFt + ' ft', c: '#0F172A' },
      { x: 768, w: 146, l: lbl.kpiRkbLabel || 'RKB (KB − GL)', v: c.header.rkbFt + ' ft', c: '#0F172A' },
      { x: 924, w: 152, l: lbl.kpiEotLabel || 'END OF STRING', v: fmtLen(c.eotFt) + ' ft MD', c: '#1D4ED8' }
    ];
    kpiCards.forEach(k => {
      s += '<rect x="' + k.x + '" y="' + cy + '" width="' + k.w + '" height="58" rx="4" fill="#F8FAFC" stroke="#94A3B8" stroke-width="1.15"/>';
      s += '<text x="' + (k.x + 11) + '" y="' + (cy + 19) + '" font-size="9.4" font-weight="800" fill="#334155" class="mono">' + esc(k.l) + '</text>';
      s += '<text x="' + (k.x + 11) + '" y="' + (cy + 44) + '" font-size="16" font-weight="800" fill="' + k.c + '" class="mono">' + esc(k.v) + '</text>';
    });
    cy += 76;

    // 1. Tubing & Artificial Lift String
    s += '<text x="' + TX + '" y="' + cy + '" font-size="13" font-weight="800" fill="#0F172A">' + esc(lbl.tubingTableTitle || '1. Tubing & Artificial Lift String') + ' (' + esc(c.activeLiftType) + ')</text>';
    cy += 9;
    const tCols = [
      { h: 'Item', w: 46, a: 'middle' },
      { h: 'Jts', w: 40, a: 'middle' },
      { h: 'Component Description', w: 244, a: 'start' },
      { h: 'Min ID', w: 62, a: 'end' },
      { h: 'Max OD', w: 62, a: 'end' },
      { h: 'Len (ft)', w: 76, a: 'end' },
      { h: 'Top (MD)', w: 90, a: 'end' }
    ];
    s += '<rect x="' + TX + '" y="' + cy + '" width="' + TW + '" height="27" rx="2" fill="#0F172A"/>';
    let hx = TX;
    tCols.forEach(col => {
      const tx = col.a === 'middle' ? hx + col.w / 2 : col.a === 'end' ? hx + col.w - 8 : hx + 8;
      s += '<text x="' + tx + '" y="' + (cy + 17.5) + '" text-anchor="' + col.a + '" font-size="10.2" font-weight="800" fill="#FFFFFF">' + col.h + '</text>';
      hx += col.w;
    });
    cy += 27;
    c.tubing.forEach((t, idx) => {
      const rh = 28;
      const isPsn = t.kind === 'psn';
      const isLift = t.kind === 'esp' || t.kind === 'srp' || t.kind === 'pcp';
      const rbg = isPsn ? '#FEF9C3' : isLift ? '#EFF6FF' : (idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC');
      s += '<rect x="' + TX + '" y="' + cy + '" width="' + TW + '" height="' + rh + '" fill="' + rbg + '" stroke="#CBD5E1" stroke-width="0.9"/>';
      const badgeCol = t.kind === 'datum' ? '#334155' : ('#' + (t.colorHex || '0284C7'));
      s += '<rect x="' + (TX + 7) + '" y="' + (cy + 4.5) + '" width="32" height="19" rx="2.5" fill="' + badgeCol + '"/>';
      s += '<text x="' + (TX + 23) + '" y="' + (cy + 17.5) + '" text-anchor="middle" font-size="10" font-weight="800" fill="#FFFFFF" class="mono">' + esc(t.itemNo) + '</text>';
      const desc = t.kind === 'ssd' ? t.description + ' [' + (t.valveState === 'open' ? 'OPEN' : 'SHUT') + ']' : t.description;
      const dClip = desc.length > 36 ? desc.slice(0, 35) + '…' : desc;
      s += '<text x="' + (TX + 66) + '" y="' + (cy + 18) + '" text-anchor="middle" font-size="10.4" font-weight="700" fill="#1E293B" class="mono">' + esc(t.joints) + '</text>';
      s += '<text x="' + (TX + 94) + '" y="' + (cy + 18) + '" font-size="10.6" font-weight="' + (isPsn || isLift || t.kind === 'hanger' ? '800' : '700') + '" fill="' + (isLift ? '#1E3A8A' : '#0F172A') + '">' + esc(dClip) + '</text>';
      s += '<text x="' + (TX + 384) + '" y="' + (cy + 18) + '" text-anchor="end" font-size="10.2" font-weight="700" fill="#1E293B" class="mono">' + esc(t.minId) + '</text>';
      s += '<text x="' + (TX + 446) + '" y="' + (cy + 18) + '" text-anchor="end" font-size="10.2" font-weight="700" fill="#1E293B" class="mono">' + esc(t.maxOd) + '</text>';
      s += '<text x="' + (TX + 522) + '" y="' + (cy + 18) + '" text-anchor="end" font-size="10.5" font-weight="800" fill="' + (t.kind === 'esp' && c.espLengthAutoLinked ? '#1D4ED8' : '#0F172A') + '" class="mono">' + fmtLen(t.lengthFt) + '</text>';
      s += '<text x="' + (TX + 612) + '" y="' + (cy + 18) + '" text-anchor="end" font-size="10.5" font-weight="800" fill="#0F172A" class="mono">' + fmtLen(t.topDepthFt) + '</text>';
      cy += rh;
    });
    s += '<rect x="' + TX + '" y="' + cy + '" width="' + TW + '" height="28" fill="#F1F5F9" stroke="#0F172A" stroke-width="1.2"/>';
    s += '<text x="' + (TX + 94) + '" y="' + (cy + 18) + '" font-size="10.8" font-weight="800" fill="#0F172A">' + esc(lbl.eotFooterLabel || lbl.tubingEotRowLabel || 'End of String') + '</text>';
    s += '<text x="' + (TX + 612) + '" y="' + (cy + 18.2) + '" text-anchor="end" font-size="11.6" font-weight="800" fill="#1D4ED8" class="mono">' + fmtLen(c.eotFt) + '\' MD</text>';
    cy += 46;

    // 2. Casing Architecture (with Colored Size Badges + Drift ID)
    s += '<text x="' + TX + '" y="' + cy + '" font-size="13" font-weight="800" fill="#0F172A">' + esc(lbl.casingTableTitle || '2. Casing Architecture') + '</text>';
    cy += 9;
    const cCols = [
      { h: 'Size (in)', w: 88, a: 'middle' },
      { h: 'Wt (ppf)', w: 74, a: 'middle' },
      { h: 'Grade', w: 78, a: 'middle' },
      { h: 'Shoe Depth (MD)', w: 132, a: 'end' },
      { h: 'Top', w: 120, a: 'middle' },
      { h: 'Drift ID', w: 128, a: 'end' }
    ];
    s += '<rect x="' + TX + '" y="' + cy + '" width="' + TW + '" height="27" rx="2" fill="#1E293B"/>';
    hx = TX;
    cCols.forEach(col => {
      const tx = col.a === 'middle' ? hx + col.w / 2 : col.a === 'end' ? hx + col.w - 10 : hx + 8;
      s += '<text x="' + tx + '" y="' + (cy + 17.5) + '" text-anchor="' + col.a + '" font-size="10.2" font-weight="800" fill="#FFFFFF">' + col.h + '</text>';
      hx += col.w;
    });
    cy += 27;
    if (c.casings.length === 0) {
      s += '<rect x="' + TX + '" y="' + cy + '" width="' + TW + '" height="28" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="0.9"/>';
      s += '<text x="' + (TX + TW / 2) + '" y="' + (cy + 18) + '" text-anchor="middle" font-size="10.2" font-weight="600" fill="#64748B">No casing strings added yet — add casings from the Well tab</text>';
      cy += 28;
    } else {
      c.casings.forEach((csg, idx) => {
        const rh = 28;
        const run = getCsgRunInfo(csg);
        s += '<rect x="' + TX + '" y="' + cy + '" width="' + TW + '" height="' + rh + '" fill="' + (idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC') + '" stroke="#CBD5E1" stroke-width="0.9"/>';
        s += '<rect x="' + (TX + 12) + '" y="' + (cy + 4.5) + '" width="64" height="19" rx="2.5" fill="#' + csg.colorHex + '"/>';
        s += '<text x="' + (TX + 44) + '" y="' + (cy + 17.5) + '" text-anchor="middle" font-size="10" font-weight="800" fill="#FFFFFF" class="mono">' + esc(csg.size) + '</text>';
        s += '<text x="' + (TX + 125) + '" y="' + (cy + 18) + '" text-anchor="middle" font-size="10.4" font-weight="700" fill="#0F172A" class="mono">' + esc(csg.weightPpf) + '</text>';
        s += '<text x="' + (TX + 201) + '" y="' + (cy + 18) + '" text-anchor="middle" font-size="10.4" font-weight="700" fill="#0F172A">' + esc(csg.grade) + '</text>';
        s += '<text x="' + (TX + 362) + '" y="' + (cy + 18) + '" text-anchor="end" font-size="10.6" font-weight="800" fill="#0F172A" class="mono">' + csg.shoeDepthFt.toLocaleString() + '\'</text>';
        s += '<text x="' + (TX + 432) + '" y="' + (cy + 18) + '" text-anchor="middle" font-size="9.8" font-weight="' + (run.isLiner ? '800' : '700') + '" fill="' + (run.isLiner ? '#1D4ED8' : '#1E293B') + '">' + esc(run.displayTop) + '</text>';
        s += '<text x="' + (TX + 610) + '" y="' + (cy + 18) + '" text-anchor="end" font-size="10.4" font-weight="700" fill="#1E293B" class="mono">' + esc(csg.driftIdIn || '—') + '</text>';
        cy += rh;
      });
    }
    cy += 24;

    // 3. Perforation Intervals (Dark Green Header #14532D)
    s += '<text x="' + TX + '" y="' + cy + '" font-size="13" font-weight="800" fill="#0F172A">' + esc(lbl.perfTableTitle || '3. Perforation Intervals') + '</text>';
    cy += 9;
    const pCols = [
      { h: 'ID', w: 54, a: 'middle' },
      { h: 'Formation / Zone', w: 204, a: 'start' },
      { h: 'From (MD)', w: 92, a: 'end' },
      { h: 'To (MD)', w: 92, a: 'end' },
      { h: 'Net (ft)', w: 76, a: 'end' },
      { h: 'Status', w: 102, a: 'end' }
    ];
    s += '<rect x="' + TX + '" y="' + cy + '" width="' + TW + '" height="27" rx="2" fill="#14532D"/>';
    hx = TX;
    pCols.forEach(col => {
      const tx = col.a === 'middle' ? hx + col.w / 2 : col.a === 'end' ? hx + col.w - 10 : hx + 8;
      s += '<text x="' + tx + '" y="' + (cy + 17.5) + '" text-anchor="' + col.a + '" font-size="10.2" font-weight="800" fill="#FFFFFF">' + col.h + '</text>';
      hx += col.w;
    });
    cy += 27;
    if (c.perforations.length === 0) {
      s += '<rect x="' + TX + '" y="' + cy + '" width="' + TW + '" height="28" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="0.9"/>';
      s += '<text x="' + (TX + TW / 2) + '" y="' + (cy + 18) + '" text-anchor="middle" font-size="10.2" font-weight="600" fill="#64748B">No perforation intervals added yet — add zones from the Plugs tab</text>';
      cy += 28;
    } else {
      c.perforations.forEach(p => {
        const rh = 29;
        const pal = perfPalette(p.status);
        const glyph = p.status === 'Producing' ? '✓ Producing' : p.status === 'Isolated' ? '✕ Isolated' : p.status === 'Cemented' ? '⊞ Cemented' : '○ Proposed';
        s += '<rect x="' + TX + '" y="' + cy + '" width="' + TW + '" height="' + rh + '" fill="' + pal.light + '" stroke="' + pal.border + '" stroke-width="0.9"/>';
        s += '<rect x="' + (TX + 12) + '" y="' + (cy + 5) + '" width="30" height="19" rx="2.5" fill="' + pal.primary + '"/>';
        s += '<text x="' + (TX + 27) + '" y="' + (cy + 18) + '" text-anchor="middle" font-size="10.2" font-weight="800" fill="#FFFFFF" class="mono">' + esc(p.code) + '</text>';
        s += '<text x="' + (TX + 62) + '" y="' + (cy + 18.5) + '" font-size="10.8" font-weight="800" fill="' + pal.text + '">' + esc(p.zone) + '</text>';
        s += '<text x="' + (TX + 340) + '" y="' + (cy + 18.5) + '" text-anchor="end" font-size="10.6" font-weight="800" fill="' + pal.text + '" class="mono">' + p.fromFt.toLocaleString() + '\'</text>';
        s += '<text x="' + (TX + 432) + '" y="' + (cy + 18.5) + '" text-anchor="end" font-size="10.6" font-weight="800" fill="' + pal.text + '" class="mono">' + p.toFt.toLocaleString() + '\'</text>';
        s += '<text x="' + (TX + 508) + '" y="' + (cy + 18.5) + '" text-anchor="end" font-size="10.6" font-weight="800" fill="' + pal.text + '" class="mono">' + p.intervalFt + ' ft</text>';
        s += '<text x="' + (TX + 610) + '" y="' + (cy + 18.5) + '" text-anchor="end" font-size="10.4" font-weight="800" fill="' + pal.text + '">' + glyph + '</text>';
        cy += rh;
      });
    }
    cy += 24;

    // 4. Wellbore Barriers & Plugs (Slate Header #334155)
    if (c.barriers.length > 0) {
      s += '<text x="' + TX + '" y="' + cy + '" font-size="13" font-weight="800" fill="#0F172A">' + esc(lbl.barrierTableTitle || '4. Plugs (Cement / Bridge Plugs)') + '</text>';
      cy += 9;
      s += '<rect x="' + TX + '" y="' + cy + '" width="' + TW + '" height="27" rx="2" fill="#334155"/>';
      s += '<text x="' + (TX + 10) + '" y="' + (cy + 17.5) + '" font-size="10.2" font-weight="800" fill="#FFFFFF">Barrier / Plug</text>';
      s += '<text x="' + (TX + 332) + '" y="' + (cy + 17.5) + '" text-anchor="end" font-size="10.2" font-weight="800" fill="#FFFFFF">Top (MD)</text>';
      s += '<text x="' + (TX + 426) + '" y="' + (cy + 17.5) + '" text-anchor="end" font-size="10.2" font-weight="800" fill="#FFFFFF">Bottom (MD)</text>';
      s += '<text x="' + (TX + 444) + '" y="' + (cy + 17.5) + '" font-size="10.2" font-weight="800" fill="#FFFFFF">Notes</text>';
      cy += 27;
      c.barriers.forEach((b, idx) => {
        const rh = 28;
        s += '<rect x="' + TX + '" y="' + cy + '" width="' + TW + '" height="' + rh + '" fill="' + (idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC') + '" stroke="#CBD5E1" stroke-width="0.9"/>';
        s += '<text x="' + (TX + 10) + '" y="' + (cy + 18) + '" font-size="10.6" font-weight="800" fill="#0F172A">' + esc(String(b.label || '').slice(0, 36)) + '</text>';
        s += '<text x="' + (TX + 332) + '" y="' + (cy + 18) + '" text-anchor="end" font-size="10.5" font-weight="800" fill="#0F172A" class="mono">' + b.topDepthFt.toLocaleString() + '\'</text>';
        s += '<text x="' + (TX + 426) + '" y="' + (cy + 18) + '" text-anchor="end" font-size="10.5" font-weight="700" fill="#1E293B" class="mono">' + (b.bottomDepthFt > b.topDepthFt ? b.bottomDepthFt.toLocaleString() + '\'' : '') + '</text>';
        s += '<text x="' + (TX + 444) + '" y="' + (cy + 18) + '" font-size="9.8" font-weight="700" fill="#1E293B">' + esc(String(b.notes || '—').slice(0, 28)) + '</text>';
        cy += rh;
      });
      cy += 24;
    }

    // 5. ESP Pump Specifications Executive Table (Linked to ESP Assembly Length)
    if (hasPs) {
      const psBgHex = String(c.pumpSpecs.headerBgHex || '0F172A').replace('#', '').toUpperCase();
      const isLight = psBgHex === 'FEF08A' || psBgHex === 'FFFF00' || psBgHex === 'FDE047' || psBgHex === 'E2E8F0';
      const hdrFill = '#' + psBgHex;
      const hdrText = isLight ? '#0F172A' : '#FFFFFF';
      s += '<rect x="' + TX + '" y="' + cy + '" width="' + TW + '" height="32" rx="3" fill="' + hdrFill + '"/>';
      s += '<text x="' + (TX + 12) + '" y="' + (cy + 20.5) + '" font-size="12" font-weight="800" fill="' + hdrText + '">' + esc(c.pumpSpecs.title.slice(0, 52)) + '</text>';
      if (c.pumpSpecs.sideNote) {
        s += '<rect x="' + (TX + TW - 130) + '" y="' + (cy + 6) + '" width="120" height="20" rx="10" fill="' + (isLight ? '#0F172A' : '#10B981') + '" fill-opacity="' + (isLight ? '0.92' : '0.28') + '" stroke="' + (isLight ? '#0F172A' : '#34D399') + '" stroke-width="1"/>';
        s += '<text x="' + (TX + TW - 70) + '" y="' + (cy + 19.2) + '" text-anchor="middle" font-size="9.6" font-weight="800" fill="' + (isLight ? '#FFFFFF' : '#ECFDF5') + '" class="mono">' + esc(c.pumpSpecs.sideNote.slice(0, 18)) + '</text>';
      }
      cy += 32;
      const showPsQty = c.pumpSpecsLiftMode === 'srp' || c.pumpSpecsLiftMode === 'pcp' || c.pumpSpecs.rows.some(r => (r.qty && r.qty > 1) || r.unitLengthFt);
      const psMaxChars = showPsQty ? 46 : 60;
      s += '<rect x="' + TX + '" y="' + cy + '" width="' + TW + '" height="25" fill="#1E293B"/>';
      s += '<text x="' + (TX + 18) + '" y="' + (cy + 16.5) + '" text-anchor="middle" font-size="9.8" font-weight="800" fill="#E2E8F0" class="mono">Item</text>';
      s += '<text x="' + (TX + 38) + '" y="' + (cy + 16.5) + '" font-size="10.2" font-weight="800" fill="#FFFFFF">Component Specification (Top to Bottom)</text>';
      if (showPsQty) s += '<text x="' + (TX + TW - 148) + '" y="' + (cy + 16.5) + '" text-anchor="end" font-size="9.8" font-weight="800" fill="#DDD6FE" class="mono">Qty × Std</text>';
      s += '<text x="' + (TX + TW - 76) + '" y="' + (cy + 16.5) + '" text-anchor="end" font-size="10.2" font-weight="800" fill="#FFFFFF" class="mono">Length (ft)</text>';
      s += '<text x="' + (TX + TW - 10) + '" y="' + (cy + 16.5) + '" text-anchor="end" font-size="10.2" font-weight="800" fill="#E2E8F0">Status</text>';
      cy += 25;
      c.pumpSpecs.rows.forEach((pr, idx) => {
        const hl = String(pr.highlightHex || '').replace('#', '').toUpperCase();
        const isHl = Boolean(hl);
        const rbg = isHl ? (hl === '92D050' ? '#ECFDF5' : '#' + hl) : (idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC');
        s += '<rect x="' + TX + '" y="' + cy + '" width="' + TW + '" height="24" fill="' + rbg + '" stroke="#CBD5E1" stroke-width="0.8"/>';
        if (isHl) s += '<rect x="' + TX + '" y="' + cy + '" width="4" height="24" fill="#059669"/>';
        const txt = String(pr.item || '');
        s += '<text x="' + (TX + 18) + '" y="' + (cy + 16) + '" text-anchor="middle" font-size="9.8" font-weight="800" fill="#334155" class="mono">' + (idx + 1) + '</text>';
        s += '<text x="' + (TX + 38) + '" y="' + (cy + 16) + '" font-size="10.2" font-weight="' + (isHl ? '800' : '700') + '" fill="' + (isHl ? '#064E3B' : '#0F172A') + '">' + esc(txt.length > psMaxChars ? txt.slice(0, psMaxChars - 1) + '…' : txt) + '</text>';
        if (showPsQty) {
          const rQty = (pr.qty && pr.qty > 0) ? pr.qty : 1;
          const rStd = (pr.unitLengthFt && pr.unitLengthFt > 0) ? pr.unitLengthFt : Number(pr.lengthFt || 0);
          const qLbl = rQty > 1 ? (rQty + ' × ' + rStd + '\'') : (pr.unitLengthFt ? ('1 × ' + rStd + '\'') : '1');
          s += '<text x="' + (TX + TW - 148) + '" y="' + (cy + 16) + '" text-anchor="end" font-size="9.6" font-weight="' + (rQty > 1 ? '800' : '700') + '" fill="' + (rQty > 1 ? '#5B21B6' : '#64748B') + '" class="mono">' + esc(qLbl) + '</text>';
        }
        s += '<text x="' + (TX + TW - 76) + '" y="' + (cy + 16) + '" text-anchor="end" font-size="10.4" font-weight="800" fill="' + (isHl ? '#047857' : '#0F172A') + '" class="mono">' + Number(pr.lengthFt || 0).toFixed(2) + '</text>';
        if (pr.tag) {
          s += '<rect x="' + (TX + TW - 64) + '" y="' + (cy + 4) + '" width="54" height="16" rx="8" fill="#D1FAE5" stroke="#059669" stroke-width="0.9"/>';
          s += '<text x="' + (TX + TW - 37) + '" y="' + (cy + 15) + '" text-anchor="middle" font-size="8.8" font-weight="800" fill="#065F46" class="mono">' + esc(String(pr.tag).slice(0, 9)) + '</text>';
        } else {
          s += '<text x="' + (TX + TW - 10) + '" y="' + (cy + 16) + '" text-anchor="end" font-size="9.5" font-weight="700" fill="#64748B">—</text>';
        }
        cy += 24;
      });
      s += '<rect x="' + TX + '" y="' + cy + '" width="' + TW + '" height="28" fill="#EFF6FF" stroke="#0F172A" stroke-width="1.2"/>';
      s += '<text x="' + (TX + 38) + '" y="' + (cy + 18) + '" font-size="10.6" font-weight="800" fill="#0F172A">Total Pump Assembly Length</text>';
      if (showPsQty && c.pumpSpecsSrp && c.pumpSpecsSrp.totalRodQty > 0) {
        s += '<text x="' + (TX + TW - 148) + '" y="' + (cy + 18) + '" text-anchor="end" font-size="10.2" font-weight="800" fill="#5B21B6" class="mono">' + c.pumpSpecsSrp.totalRodQty.toLocaleString() + ' rods</text>';
      }
      s += '<text x="' + (TX + TW - 76) + '" y="' + (cy + 18) + '" text-anchor="end" font-size="11.6" font-weight="800" fill="#1D4ED8" class="mono">' + c.pumpSpecsTotalFt.toFixed(2) + ' ft</text>';
      cy += 44;
    }

    // Full-Width Corporate Footer Bar
    const fy = H - 64;
    s += '<rect x="25" y="' + fy + '" width="1070" height="39" fill="#F1F5F9"/>';
    s += '<line x1="24" y1="' + fy + '" x2="1096" y2="' + fy + '" stroke="#0F172A" stroke-width="1.2"/>';
    s += '<text x="40" y="' + (fy + 24) + '" font-size="10.2" font-weight="800" fill="#1E293B" class="mono">' + esc((c.header.company || 'EL HAMRA OIL COMPANY').toUpperCase()) + ' · ' + esc((c.header.field || '').toUpperCase()) + ' FIELD · WELL ' + esc(c.header.well) + ' · RIG ' + esc(c.header.rig) + '</text>';
    s += '</svg>';
    return s;
  }

  function buildDeviatedSvg(c, traj) {
    const W = 1140, H = 820;
    const PL = 76, PR = 556, PT = 82, PB = 762;
    const PW = PR - PL, PH = PB - PT;
    const maxTvd = Math.max(traj.tdTvdFt, 1000);
    const minVs = Math.min(0, ...traj.stations.map(s => s.vsFt));
    const maxVs = Math.max(400, ...traj.stations.map(s => s.vsFt));
    const vsSpan = Math.max(maxVs - minVs, maxTvd * 0.28);
    const padVs = vsSpan * 0.16;
    const vMin = minVs - padVs, vMax = minVs + vsSpan + padVs;
    const mapX = vs => PL + ((vs - vMin) / (vMax - vMin)) * PW;
    const mapY = tvd => PT + (tvd / maxTvd) * PH;

    function buildTubePoly(mdStart, mdEnd, hw) {
      const steps = 64;
      const pts = [];
      for (let i = 0; i <= steps; i++) {
        const md = mdStart + (mdEnd - mdStart) * (i / steps);
        const p = sampleTraj(traj, md);
        pts.push({ x: mapX(p.vsFt), y: mapY(p.tvdFt) });
      }
      const left = [], right = [];
      for (let i = 0; i < pts.length; i++) {
        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(pts.length - 1, i + 1)];
        const dx = next.x - prev.x, dy = next.y - prev.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len, ny = dx / len;
        left.push((pts[i].x + nx * hw).toFixed(1) + ',' + (pts[i].y + ny * hw).toFixed(1));
        right.unshift((pts[i].x - nx * hw).toFixed(1) + ',' + (pts[i].y - ny * hw).toFixed(1));
      }
      return left.concat(right).join(' ');
    }

    let s = '<svg id="activeWellboreSvg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '">';
    s += '<defs>';
    s += '<pattern id="devCmt" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#64748B" stroke-width="1.2" opacity="0.6"/></pattern>';
    s += '<pattern id="devPlug" width="7" height="7" patternUnits="userSpaceOnUse"><path d="M0 0 L7 7 M7 0 L0 7" stroke="#334155" stroke-width="1.1"/></pattern>';
    s += '<pattern id="devPerfCmt" width="7" height="7" patternUnits="userSpaceOnUse"><rect width="7" height="7" fill="#E2E8F0"/><path d="M0 7 L7 0 M0 0 L7 7" stroke="#334155" stroke-width="1.1" opacity="0.72"/></pattern>';
    s += '</defs>';
    s += '<rect width="' + W + '" height="' + H + '" fill="#FFFFFF"/>';
    s += '<rect x="0" y="0" width="' + W + '" height="54" fill="#0F172A"/>';
    s += '<text x="20" y="24" font-size="14.5" font-weight="800" fill="#FFFFFF">WELL ' + esc(c.header.well) + ' — DEVIATED WELLBORE SCHEMATIC (MINIMUM CURVATURE)</text>';
    s += '<text x="20" y="42" font-size="10.5" fill="#CBD5E1" class="mono">Lift: ' + esc(c.activeLiftType) + ' · VS Azi: ' + traj.vsAzimuthDeg.toFixed(1) + '° · Max Inc: ' + traj.maxIncDeg.toFixed(1) + '° · Max DLS: ' + traj.maxDls.toFixed(2) + '°/100\' · TD: ' + traj.tdMdFt.toLocaleString() + '\' MD / ' + traj.tdTvdFt.toFixed(0) + '\' TVD</text>';

    s += '<rect x="' + PL + '" y="' + PT + '" width="' + PW + '" height="' + PH + '" fill="#FAFCFF" stroke="#94A3B8"/>';

    for (let g = 0; g <= 6; g++) {
      const tvd = (maxTvd * g) / 6;
      const y = mapY(tvd);
      s += '<line x1="' + PL + '" y1="' + y + '" x2="' + PR + '" y2="' + y + '" stroke="#E2E8F0" stroke-dasharray="4 4"/>';
      s += '<text x="' + (PL - 8) + '" y="' + (y + 3.5) + '" text-anchor="end" font-size="9.5" fill="#64748B" class="mono">' + Math.round(tvd).toLocaleString() + '\'</text>';
    }
    for (let g = 0; g <= 4; g++) {
      const vs = vMin + ((vMax - vMin) * g) / 4;
      const x = mapX(vs);
      s += '<line x1="' + x + '" y1="' + PT + '" x2="' + x + '" y2="' + PB + '" stroke="#E2E8F0" stroke-dasharray="4 4"/>';
      s += '<text x="' + x + '" y="' + (PB + 16) + '" text-anchor="middle" font-size="9.5" fill="#64748B" class="mono">' + Math.round(vs).toLocaleString() + '\'</text>';
    }
    s += '<text x="' + (PL + PW / 2) + '" y="' + (PB + 34) + '" text-anchor="middle" font-size="10" font-weight="700" fill="#475569">Vertical Section (ft @ ' + traj.vsAzimuthDeg.toFixed(1) + '° Azimuth)</text>';
    s += '<text x="16" y="' + (PT + PH / 2) + '" text-anchor="middle" font-size="10" font-weight="700" fill="#475569" transform="rotate(-90 16 ' + (PT + PH / 2) + ')">True Vertical Depth — TVD (ft)</text>';

    // Open hole centerline
    let centerPts = '';
    for (let i = 0; i <= 96; i++) {
      const p = sampleTraj(traj, (traj.tdMdFt * i) / 96);
      centerPts += mapX(p.vsFt).toFixed(1) + ',' + mapY(p.tvdFt).toFixed(1) + ' ';
    }
    s += '<polyline points="' + centerPts + '" fill="none" stroke="#94A3B8" stroke-width="10" stroke-dasharray="6 5" opacity="0.45"/>';

    // Curved Casings & Liners (Liners start at TOL with rotated API Liner Hanger wedges!)
    const devCsgCnt = c.sortedCasings.length;
    const hws = devCsgCnt <= 1 ? [14] : devCsgCnt === 2 ? [22, 13] : devCsgCnt === 3 ? [25, 18, 12] : c.sortedCasings.map((_, i) => Math.round(26 - (i / Math.max(1, devCsgCnt - 1)) * 16));
    const prodHw = hws[Math.min(Math.max(0, devCsgCnt - 1), hws.length - 1)] || 12;
    c.sortedCasings.forEach((csg, idx) => {
      const hw = hws[Math.min(idx, hws.length - 1)];
      const run = getCsgRunInfo(csg);
      const startMd = run.isLiner ? Math.min(run.topDepthFt, csg.shoeDepthFt) : 0;
      s += '<polygon points="' + buildTubePoly(startMd, csg.shoeDepthFt, hw + 4) + '" fill="url(#devCmt)" stroke="none"/>';
      s += '<polygon points="' + buildTubePoly(startMd, csg.shoeDepthFt, hw) + '" fill="#FFFFFF" stroke="#' + csg.colorHex + '" stroke-width="2.1"/>';
      if (run.isLiner) {
        const pt1 = sampleTraj(traj, startMd);
        const pt2 = sampleTraj(traj, Math.min(traj.tdMdFt, startMd + 40));
        const hx = mapX(pt1.vsFt), hy = mapY(pt1.tvdFt);
        const hang = Math.atan2(mapY(pt2.tvdFt) - hy, mapX(pt2.vsFt) - hx) * (180 / Math.PI) - 90;
        s += '<g transform="translate(' + hx.toFixed(1) + ',' + hy.toFixed(1) + ') rotate(' + hang.toFixed(1) + ')">';
        s += '<polygon points="' + (-hw) + ',-2 ' + (-hw - 6) + ',4 ' + (-hw) + ',9" fill="#' + csg.colorHex + '" stroke="#0F172A" stroke-width="0.8"/>';
        s += '<polygon points="' + hw + ',-2 ' + (hw + 6) + ',4 ' + hw + ',9" fill="#' + csg.colorHex + '" stroke="#0F172A" stroke-width="0.8"/>';
        s += '</g>';
      }
    });

    // Curved Perforations (True-Scaled · Green / Gray / Cemented Hatch / Amber)
    c.perforations.forEach(p => {
      const pal = perfPalette(p.status);
      s += '<polygon points="' + buildTubePoly(p.fromFt, Math.max(p.fromFt + 8, p.toFt), prodHw + 9) + '" fill="' + (p.status === 'Cemented' ? 'url(#devPerfCmt)' : pal.light) + '" stroke="' + pal.primary + '" stroke-width="2" ' + (p.status === 'Proposed' ? 'stroke-dasharray="4 3"' : '') + '/>';
    });

    // Curved Barriers & Plugs
    c.barriers.forEach(b => {
      s += '<polygon points="' + buildTubePoly(b.topDepthFt, Math.max(b.topDepthFt + 55, b.bottomDepthFt), prodHw - 1) + '" fill="url(#devPlug)" stroke="#0F172A" stroke-width="1.6"/>';
    });

    // Per-Segment Proportional-OD Curved Tubing & Pup Joints (3-1/2" visibly wider than 2-7/8"!)
    const devPipeHw = (odIn) => Math.max(2.6, Math.min(prodHw - 2.5, 2.0 + (Math.max(1.9, Math.min(5.0, odIn || 3.5)) - 1.9) * 1.95));
    const devPipeSet = { tubing: 1, pup_joint: 1, flow_coupling: 1, blast_joint: 1, expansion_joint: 1, mud_anchor: 1, perf_sub: 1 };
    const devPipeRows = c.tubing.filter(t => devPipeSet[t.kind]);
    devPipeRows.forEach(t => {
      const segHw = devPipeHw(getCompOdIn(t));
      const minSpan = t.kind === 'pup_joint' ? 65 : (t.lengthFt <= 150 ? 60 : 8);
      const mdEnd = Math.max(t.bottomDepthFt, t.topDepthFt + minSpan);
      const fill = t.kind === 'pup_joint' ? '#BAE6FD' : t.kind === 'blast_joint' ? '#334155' : '#E0F2FE';
      s += '<polygon points="' + buildTubePoly(t.topDepthFt, mdEnd, segHw) + '" fill="' + fill + '" stroke="#' + (t.colorHex || '0284C7') + '" stroke-width="1.45"/>';
    });

    // Surface Wellhead
    const surf = sampleTraj(traj, 0);
    const sx0 = mapX(surf.vsFt), sy0 = mapY(surf.tvdFt);
    s += '<g transform="translate(' + sx0.toFixed(1) + ',' + sy0.toFixed(1) + ')">';
    s += '<line x1="-26" y1="0" x2="26" y2="0" stroke="#0F172A" stroke-width="1.8"/>';
    s += '<rect x="-14" y="-9" width="28" height="9" fill="#475569" stroke="#0F172A"/>';
    s += '<rect x="-5" y="-22" width="10" height="13" fill="#64748B" stroke="#0F172A"/>';
    s += '<rect x="-14" y="-19" width="28" height="4" fill="#334155"/>';
    s += '</g>';

    // Rotated OD-proportional tools & tapered crossovers along trajectory
    const DEV_BADGE = {
      packer: 'PKR', crossover: 'XO', pup_joint: 'PUP', flow_coupling: 'FC', check_valve: 'CV',
      drain_sub: 'DRN', chem_inj: 'CIM', seal_assembly: 'SEAL', on_off_tool: 'O/O',
      expansion_joint: 'EXP', shear_sub: 'SHR', pdg: 'PDG', y_tool: 'Y-TL', mud_anchor: 'MUD',
      bull_plug: 'BP', blast_joint: 'BJ', perf_sub: 'PERF', nipple: 'XN'
    };
    const devTools = c.tubing.filter(t => t.kind !== 'datum' && t.kind !== 'tubing' && t.kind !== 'hanger');
    devTools.forEach((t, tIdx) => {
      const midMd = (t.topDepthFt + t.bottomDepthFt) / 2;
      const p1 = sampleTraj(traj, midMd);
      const p2 = sampleTraj(traj, Math.min(traj.tdMdFt, midMd + 40));
      const x = mapX(p1.vsFt), y = mapY(p1.tvdFt);
      const ang = Math.atan2(mapY(p2.tvdFt) - y, mapX(p2.vsFt) - x) * (180 / Math.PI) - 90;
      const badge = DEV_BADGE[t.kind] || t.kind.slice(0, 4).toUpperCase();
      const odIn = getCompOdIn(t);
      const odScaleW = Math.max(12, Math.min(prodHw * 2 - 2, 8.5 + (Math.max(2.3, Math.min(7.0, odIn)) - 2.3) * 3.1));
      const boxW = (t.kind === 'packer' || t.kind === 'tac') ? prodHw * 2 : odScaleW;
      const boxH = (t.kind === 'esp' || t.kind === 'srp' || t.kind === 'pcp') ? 26 : 13;
      s += '<g transform="translate(' + x.toFixed(1) + ',' + y.toFixed(1) + ') rotate(' + ang.toFixed(1) + ')">';
      if (t.kind === 'crossover') {
        const upPipe = c.tubing.slice(0, c.tubing.indexOf(t)).reverse().find(r => devPipeSet[r.kind]);
        const dnPipe = c.tubing.slice(c.tubing.indexOf(t) + 1).find(r => devPipeSet[r.kind]);
        const wTop = Math.max(6, devPipeHw(upPipe ? getCompOdIn(upPipe) : odIn) + 2);
        const wBot = Math.max(5, devPipeHw(dnPipe ? getCompOdIn(dnPipe) : Math.max(2.375, odIn - 0.7)) + 2);
        s += '<polygon points="' + (-wTop) + ',-7 ' + wTop + ',-7 ' + wBot + ',7 ' + (-wBot) + ',7" fill="#EDE9FE" stroke="#6D28D9" stroke-width="1.2"/>';
        s += '<text x="0" y="2.5" text-anchor="middle" font-size="6" font-weight="800" fill="#4C1D95">XO</text>';
      } else {
        s += '<rect x="' + (-boxW / 2) + '" y="' + (-boxH / 2) + '" width="' + boxW + '" height="' + boxH + '" rx="2" fill="#' + t.colorHex + '" stroke="#0F172A" stroke-width="1"/>';
        s += '<text x="0" y="2.5" text-anchor="middle" font-size="6" font-weight="800" fill="#FFFFFF">' + esc(badge) + '</text>';
      }
      s += '</g>';
    });

    // KOP Marker
    if (traj.kopMdFt !== null) {
      const kp = sampleTraj(traj, traj.kopMdFt);
      const kx = mapX(kp.vsFt), ky = mapY(kp.tvdFt);
      s += '<circle cx="' + kx.toFixed(1) + '" cy="' + ky.toFixed(1) + '" r="4.5" fill="#F59E0B" stroke="#0F172A" stroke-width="1.2"/>';
      s += '<text x="' + (kx - 14).toFixed(1) + '" y="' + (ky + 3).toFixed(1) + '" text-anchor="end" font-size="8.5" font-weight="800" fill="#B45309" class="mono">KOP ' + Math.round(traj.kopMdFt).toLocaleString() + '\'</text>';
    }

    // ---- COLLISION-FREE COMPONENT CALLOUTS & LEADER LINES (x = 570 .. 830) ----
    const devCalls = [];
    c.sortedCasings.forEach(csg => {
      const run = getCsgRunInfo(csg);
      if (run.isLiner) {
        const ptTol = sampleTraj(traj, run.topDepthFt);
        devCalls.push({ id: 'dctol-' + csg.id, x: mapX(ptTol.vsFt), y: mapY(ptTol.tvdFt), title: csg.size + ' Liner TOL @ ' + run.topDepthFt.toLocaleString() + '\' MD', sub: 'TVD ' + Math.round(ptTol.tvdFt).toLocaleString() + '\' · Liner Hanger', color: '#' + csg.colorHex, strike: false });
      }
      const pt = sampleTraj(traj, csg.shoeDepthFt);
      devCalls.push({ id: 'dc-' + csg.id, x: mapX(pt.vsFt), y: mapY(pt.tvdFt), title: csg.size + (run.isLiner ? ' Liner Shoe @ ' : ' Shoe @ ') + csg.shoeDepthFt.toLocaleString() + '\' MD', sub: 'TVD ' + Math.round(pt.tvdFt).toLocaleString() + '\' · ' + csg.weightPpf + '# ' + csg.grade, color: '#' + csg.colorHex, strike: false });
    });
    const devLabeledOds = {};
    c.tubing.forEach(t => {
      if (t.kind === 'datum') return;
      if (t.kind === 'hanger') {
        const pt = sampleTraj(traj, t.topDepthFt);
        devCalls.push({ id: 'dt-' + t.id, x: mapX(pt.vsFt), y: mapY(pt.tvdFt), title: t.description.slice(0, 26) + ' @ ' + t.topDepthFt + '\'', sub: 'RKB ' + c.header.rkbFt + '\' · KB ' + c.header.kbFt + '\'', color: '#' + t.colorHex, strike: false });
      } else if (t.kind === 'tubing') {
        const odK = getCompOdIn(t).toFixed(2);
        if (devLabeledOds[odK]) return;
        devLabeledOds[odK] = true;
        const pt = sampleTraj(traj, (t.topDepthFt + t.bottomDepthFt) / 2);
        devCalls.push({ id: 'dt-' + t.id, x: mapX(pt.vsFt), y: mapY(pt.tvdFt), title: t.description.slice(0, 28), sub: t.joints + ' jts · ' + t.lengthFt.toLocaleString() + '\' (' + t.topDepthFt.toLocaleString() + '\'–' + t.bottomDepthFt.toLocaleString() + '\')', color: '#' + t.colorHex, strike: false });
      } else {
        const midMd = (t.topDepthFt + t.bottomDepthFt) / 2;
        const pt = sampleTraj(traj, midMd);
        const st = t.kind === 'ssd' ? (t.valveState === 'open' ? ' [OPEN]' : ' [SHUT]') : '';
        devCalls.push({ id: 'dt-' + t.id, x: mapX(pt.vsFt), y: mapY(pt.tvdFt), title: t.description.slice(0, 25) + st, sub: t.topDepthFt.toLocaleString() + '\' MD · TVD ' + Math.round(pt.tvdFt).toLocaleString() + '\' · Inc ' + pt.incDeg.toFixed(1) + '°', color: '#' + t.colorHex, strike: false });
      }
    });
    if (c.eotFt > 0) {
      const pt = sampleTraj(traj, c.eotFt);
      devCalls.push({ id: 'd-eot', x: mapX(pt.vsFt), y: mapY(pt.tvdFt), title: 'EOT @ ' + c.eotFt.toLocaleString() + '\' MD', sub: 'TVD ' + Math.round(pt.tvdFt).toLocaleString() + '\' · ' + c.activeLiftType, color: '#1D4ED8', strike: false });
    }
    c.perforations.forEach(p => {
      const pal = perfPalette(p.status);
      const pt = sampleTraj(traj, (p.fromFt + p.toFt) / 2);
      devCalls.push({ id: 'dp-' + p.id, x: mapX(pt.vsFt), y: mapY(pt.tvdFt), title: 'Zone ' + p.code + ': ' + p.zone.slice(0, 18) + ' (' + p.status + ')', sub: p.fromFt.toLocaleString() + '\'–' + p.toFt.toLocaleString() + '\' MD · TVD ' + Math.round(pt.tvdFt).toLocaleString() + '\'', color: pal.primary, strike: false });
    });
    c.barriers.forEach(b => {
      const pt = sampleTraj(traj, (b.topDepthFt + b.bottomDepthFt) / 2);
      devCalls.push({ id: 'db-' + b.id, x: mapX(pt.vsFt), y: mapY(pt.tvdFt), title: b.label.slice(0, 28), sub: b.topDepthFt.toLocaleString() + '\' MD · TVD ' + Math.round(pt.tvdFt).toLocaleString() + '\'', color: '#' + b.colorHex, strike: false });
    });
    const tdPt = sampleTraj(traj, traj.tdMdFt);
    devCalls.push({ id: 'd-td', x: mapX(tdPt.vsFt), y: mapY(tdPt.tvdFt), title: 'TD @ ' + Math.round(traj.tdMdFt).toLocaleString() + '\' MD', sub: 'TVD ' + Math.round(tdPt.tvdFt).toLocaleString() + '\' · VS ' + Math.round(tdPt.vsFt).toLocaleString() + '\'', color: '#0F172A', strike: false });

    const devYMap = resolveY(
      devCalls.map(item => ({ id: item.id, rawY: item.y })),
      PT + 10,
      PB - 8,
      Math.min(34, Math.max(22, (PB - PT - 18) / Math.max(1, devCalls.length)))
    );

    s += '<rect x="568" y="' + PT + '" width="268" height="' + PH + '" rx="4" fill="#FFFFFF" stroke="#E2E8F0"/>';
    s += '<text x="578" y="' + (PT - 8) + '" font-size="10" font-weight="800" fill="#0F172A">COMPLETION &amp; WELLBORE COMPONENTS</text>';
    devCalls.forEach(dc => {
      const ly = devYMap[dc.id];
      const kneeX = PR + 6;
      const textX = 576;
      s += '<polyline points="' + dc.x.toFixed(1) + ',' + dc.y.toFixed(1) + ' ' + kneeX + ',' + ly.toFixed(1) + ' ' + (textX - 4) + ',' + ly.toFixed(1) + '" fill="none" stroke="' + dc.color + '" stroke-width="1.15" opacity="0.9"/>';
      s += '<circle cx="' + dc.x.toFixed(1) + '" cy="' + dc.y.toFixed(1) + '" r="2.6" fill="' + dc.color + '"/>';
      s += '<text x="' + textX + '" y="' + (ly - 1).toFixed(1) + '" font-size="9.2" font-weight="700" fill="' + dc.color + '"' + (dc.strike ? ' text-decoration="line-through"' : '') + '>' + esc(dc.title) + '</text>';
      s += '<text x="' + textX + '" y="' + (ly + 9.5).toFixed(1) + '" font-size="7.8" fill="#64748B" class="mono">' + esc(dc.sub) + '</text>';
    });

    // Right Column: Plan View + Key Directional Stations
    const PX = 848, PY = PT, PW2 = 274, PH2 = 274;
    s += '<rect x="' + PX + '" y="' + PY + '" width="' + PW2 + '" height="' + PH2 + '" rx="4" fill="#F8FAFC" stroke="#CBD5E1"/>';
    s += '<text x="' + (PX + 10) + '" y="' + (PY + 18) + '" font-size="10.5" font-weight="800" fill="#0F172A">HORIZONTAL PLAN VIEW (N/S vs E/W)</text>';
    const maxR = Math.max(200, ...traj.stations.map(st => Math.max(Math.abs(st.northFt), Math.abs(st.eastFt)))) * 1.25;
    const pcx = PX + PW2 / 2, pcy = PY + PH2 / 2 + 10, pr = 98;
    s += '<line x1="' + (pcx - pr) + '" y1="' + pcy + '" x2="' + (pcx + pr) + '" y2="' + pcy + '" stroke="#CBD5E1"/>';
    s += '<line x1="' + pcx + '" y1="' + (pcy - pr) + '" x2="' + pcx + '" y2="' + (pcy + pr) + '" stroke="#CBD5E1"/>';
    s += '<text x="' + pcx + '" y="' + (pcy - pr - 5) + '" text-anchor="middle" font-size="9" font-weight="700" fill="#475569">N</text>';
    s += '<text x="' + (pcx + pr + 8) + '" y="' + (pcy + 3) + '" font-size="9" font-weight="700" fill="#475569">E</text>';
    let planPts = '';
    traj.stations.forEach(st => {
      planPts += (pcx + (st.eastFt / maxR) * pr).toFixed(1) + ',' + (pcy - (st.northFt / maxR) * pr).toFixed(1) + ' ';
    });
    s += '<polyline points="' + planPts + '" fill="none" stroke="#1D4ED8" stroke-width="2.4"/>';
    s += '<circle cx="' + pcx + '" cy="' + pcy + '" r="3.5" fill="#0C4A2E"/>';

    const stTop = PY + PH2 + 14;
    const stH = PB - stTop;
    s += '<rect x="' + PX + '" y="' + stTop + '" width="' + PW2 + '" height="' + stH + '" rx="4" fill="#FFFFFF" stroke="#CBD5E1"/>';
    s += '<text x="' + (PX + 10) + '" y="' + (stTop + 18) + '" font-size="10.5" font-weight="800" fill="#0F172A">SURVEY SUMMARY (' + traj.stations.length + ' STATIONS)</text>';
    s += '<text x="' + (PX + 10) + '" y="' + (stTop + 34) + '" font-size="8.8" font-weight="700" fill="#64748B" class="mono">MD      INC   AZI   TVD     VS    DLS</text>';
    const sampleStep = Math.max(1, Math.ceil(traj.stations.length / 18));
    const shown = traj.stations.filter((_, idx) => idx === 0 || idx === traj.stations.length - 1 || idx % sampleStep === 0).slice(0, 19);
    shown.forEach((st, idx) => {
      const ry = stTop + 51 + idx * 17.5;
      const line = String(Math.round(st.mdFt)).padEnd(7) + st.incDeg.toFixed(1).padStart(5) + st.aziDeg.toFixed(0).padStart(6) + Math.round(st.tvdFt).toString().padStart(7) + Math.round(st.vsFt).toString().padStart(7) + st.dls.toFixed(1).padStart(6);
      s += '<text x="' + (PX + 10) + '" y="' + ry.toFixed(1) + '" font-size="8.8" fill="#0F172A" class="mono">' + esc(line) + '</text>';
    });
    s += '</svg>';
    return s;
  }

  function renderPreview() {
    const c = computeModel();
    const traj = computeTrajectory(c.header.tdMdFt);
    document.getElementById('topSubline').textContent =
      'Well ' + c.header.well + ' · ' + c.header.field + ' · ' + c.activeLiftType + ' · EOT ' + c.eotFt.toLocaleString() + "' MD · Max Inc " + traj.maxIncDeg.toFixed(1) + '°';

    document.getElementById('kpiRibbon').innerHTML = [
      ['Well / Lift', c.header.well + ' · ' + c.activeLiftType],
      ['TD (MD / TVD)', c.header.tdMdFt.toLocaleString() + "' / " + Math.round(traj.tdTvdFt).toLocaleString() + "'"],
      ['End of Tubing', c.eotFt.toLocaleString() + "' MD"],
      ['Max Inclination', traj.maxIncDeg.toFixed(1) + '°'],
      ['Max DLS', traj.maxDls.toFixed(2) + "°/100'"],
      ['Perfs / Plugs', c.perforations.length + ' zones · ' + c.barriers.length + ' plugs']
    ].map(k => '<div class="kpi-card"><div class="kpi-lbl">' + esc(k[0]) + '</div><div class="kpi-val mono">' + esc(k[1]) + '</div></div>').join('');

    document.getElementById('svgHost').innerHTML =
      viewMode === 'vertical' ? buildVerticalSvg(c, traj) : buildDeviatedSvg(c, traj);
  }

  function renderEditor() {
    const body = document.getElementById('editorBody');
    const c = computeModel();
    const traj = computeTrajectory(c.header.tdMdFt);
    let h = '';

    if (activeTab === 'survey') {
      h += '<div class="step-banner"><b>Step 1 · Deviation Survey</b><span>Enter MD, Inclination &amp; Azimuth to compute the well path, KOP, TVD &amp; TD.</span></div>';
      h += '<div class="section-head" style="margin-top:0;"><span>Quick Directional Profile</span><button type="button" class="btn-sm" style="background:#eff6ff;color:#1d4ed8;border-color:#93c5fd;" onclick="newBlankWell()">+ New Blank Well</button></div><div class="palette">';
      Object.keys(SAMPLE_SURVEY_PROFILES).forEach(pk => {
        h += '<button type="button" class="chip-btn" onclick="loadSampleSurvey(\'' + pk + '\')">' + SAMPLE_SURVEY_PROFILES[pk].name + '</button>';
      });
      h += '</div>';
      h += '<div class="section-head"><span>Paste Deviation Survey (MD  INC  AZI)</span><button type="button" class="btn-sm primary" onclick="parseSurveyBox()">Apply &amp; Redraw</button></div>';
      h += '<textarea id="surveyPasteBox" rows="4" class="mono" placeholder="Paste from Excel (handles 1,500 commas, tabs, CSV):\n0     0.0    0.0\n2,000  2.5  115\n4,000 28.0  122\n7,500 36.5  124"></textarea>';
      h += '<div class="section-head"><span>Stations (' + traj.stations.length + ' · TD ' + Math.round(traj.tdMdFt).toLocaleString() + '\' · Max Inc ' + traj.maxIncDeg.toFixed(1) + '°)</span><button type="button" class="btn-sm primary" onclick="addStation()">+ Station</button></div>';
      state.survey.forEach((st, i) => {
        const comp = traj.stations.find(x => Math.abs(x.mdFt - Number(st.mdFt)) < 0.5);
        h += '<div class="item-row mono" style="margin-bottom:4px">' +
          '<span style="width:24px;font-size:10px;color:#94a3b8;text-align:center">' + (i + 1) + '</span>' +
          '<input type="number" style="width:66px" value="' + esc(st.mdFt) + '" oninput="updSv(' + i + ',\'mdFt\',Number(this.value))" placeholder="MD"/>' +
          '<input type="number" step="0.1" style="width:52px" value="' + esc(st.incDeg) + '" oninput="updSv(' + i + ',\'incDeg\',Number(this.value))" placeholder="INC"/>' +
          '<input type="number" step="0.1" style="width:54px" value="' + esc(st.aziDeg) + '" oninput="updSv(' + i + ',\'aziDeg\',Number(this.value))" placeholder="AZI"/>' +
          '<span style="font-size:10.5px;color:#475569;flex:1">TVD ' + (comp ? Math.round(comp.tvdFt) : '—') + ' · VS ' + (comp ? Math.round(comp.vsFt) : '—') + '</span>' +
          '<button type="button" class="btn-sm danger" onclick="delSv(' + i + ')">✕</button></div>';
      });
      h += '<div class="step-nav"><span style="font-size:11px;color:#64748b;">Step 1 of 4</span><button type="button" class="btn-sm primary" onclick="setTab(\'well\')">Next: 2. Well &amp; Casing →</button></div>';
    } else if (activeTab === 'well') {
      h += '<div class="step-banner"><b>Step 2 · Well Datum, Casing, Perfs &amp; Plugs</b><span>Set KB, GL, editable RKB, PBTD, TD, Open Hole, Casing strings, Perforations &amp; Plugs.</span></div>';
      h += '<div class="section-head" style="margin-top:0;"><span>Well Identity &amp; Datums</span><span id="rkbBadgeLive" class="mono" style="font-size:11px;color:#0c4a2e;background:#ecfdf5;border:1px solid #a7f3d0;padding:2px 7px;border-radius:4px;">RKB = ' + c.header.rkbFt + ' ft</span></div>';
      h += '<div class="field-grid">';
      [
        ['well', 'Well Name', 'text'], ['field', 'Field', 'text'],
        ['rig', 'Rig', 'text'], ['date', 'Date', 'text'],
        ['kbFt', 'KB (ft)', 'number'], ['glFt', 'GL (ft)', 'number'],
        ['rkbFt', 'RKB (ft)', 'number'], ['pbtdFt', 'PBTD (ft MD)', 'number'],
        ['openHoleSizeIn', 'Open Hole Size', 'text'], ['tdMdFt', 'TD MD (ft)', 'number'],
        ['tdTvdFt', 'TD TVD (ft)', 'number'], ['latitude', 'Latitude', 'text'],
        ['longitude', 'Longitude', 'text']
      ].forEach(f => {
        const val = f[0] === 'openHoleSizeIn'
          ? (state.header.openHoleSizeIn || '8 1/2"')
          : f[0] === 'rkbFt'
          ? c.header.rkbFt
          : state.header[f[0]];
        h += '<div class="field"><label>' + f[1] + '</label><input data-hdr-field="' + f[0] + '" type="' + f[2] + '"' + (f[0] === 'rkbFt' ? ' step="0.1" min="0" style="border-color:#10b981;color:#047857;font-weight:700;"' : '') + ' value="' + esc(val) + '" oninput="updHeader(\'' + f[0] + '\', this.value, \'' + f[2] + '\')"/></div>';
      });
      h += '</div>';

      h += '<div class="section-head"><span>Casing &amp; Liner Architecture (' + state.casings.length + ')</span><button type="button" class="btn-sm primary" onclick="addCasing()">+ Add Casing / Liner</button></div>';
      if (pendingCasingLiner && state.casings[pendingCasingLiner.rowIndex]) {
        const pCsg = state.casings[pendingCasingLiner.rowIndex];
        h += '<div class="item-card" style="background:#EFF6FF;border:1.5px solid #2563EB;margin-bottom:8px;">' +
          '<div style="font-size:11.5px;font-weight:800;color:#1E3A8A;margin-bottom:5px;">' + esc(pCsg.size) + ' Run Configuration — Full Casing to Surface or Liner?</div>' +
          '<div class="item-row mono" style="font-size:11px;margin-bottom:6px;">' +
          'TOL Depth (ft MD):<input id="pendingTolInput" type="number" min="100" step="50" style="width:80px;font-weight:700" value="' + esc(pendingCasingLiner.suggestedTolFt) + '"/>' +
          '<span style="font-size:10px;color:#475569;">(Auto ~300\' liner lap)</span></div>' +
          '<div class="item-row" style="gap:6px;">' +
          '<button type="button" class="btn-sm primary" style="flex:1;background:#0F172A;border-color:#0F172A;" onclick="confirmPendingCsgMode(false)">Run to Surface (Full String)</button>' +
          '<button type="button" class="btn-sm primary" style="flex:1;background:#2563EB;border-color:#2563EB;" onclick="confirmPendingCsgMode(true)">Hang as Liner (TOL)</button>' +
          '<button type="button" class="btn-sm" onclick="dismissPendingCsgMode()">✕</button>' +
          '</div></div>';
      }
      if (state.casings.length === 0) {
        h += '<div class="item-card" style="text-align:center;color:#64748b;font-size:11.5px;padding:10px;">No casings yet — click <b>+ Add Casing / Liner</b> to add conductor, surface, intermediate, or 7" / 5" production casing or liner.</div>';
      }
      state.casings.forEach((csg, i) => {
        const matchedCsg = CASING_CATALOG.find(sp => sp.size === csg.size && sp.weightPpf === Number(csg.weightPpf) && sp.grade === csg.grade);
        const run = getCsgRunInfo(csg);
        let csgOpts = '<option value="">— Quick API 5CT Casing / Liner Spec (incl. 7" &amp; 5") —</option>';
        CASING_CATALOG.forEach(sp => {
          csgOpts += '<option value="' + esc(sp.id) + '"' + (matchedCsg && matchedCsg.id === sp.id ? ' selected' : '') + '>' + esc(sp.size + ' ' + sp.weightPpf + '# ' + sp.grade + ' (Drift ' + sp.driftIdIn + '")') + '</option>';
        });
        h += '<div class="item-card"><div class="item-row">' +
          '<input style="width:66px;font-weight:700" value="' + esc(csg.size) + '" oninput="updCsg(' + i + ',\'size\',this.value)" placeholder="Size"/>' +
          '<input style="flex:1" value="' + esc(csg.sectionLabel || '') + '" oninput="updCsg(' + i + ',\'sectionLabel\',this.value)" placeholder="Section"/>' +
          '<button type="button" class="btn-sm danger" onclick="delCsg(' + i + ')">✕</button></div>' +
          (CASING_CATALOG.length ? '<div class="item-row"><select style="width:100%;font-size:10.8px;background:#f8fafc;color:#1e293b;" onchange="applyCasingSpec(' + i + ',this.value)">' + csgOpts + '</select></div>' : '') +
          '<div class="item-row" style="gap:4px;align-items:center;margin-top:2px;">' +
          '<span style="font-size:10.5px;font-weight:700;color:#475569;">Run:</span>' +
          '<button type="button" class="btn-sm" style="' + (!run.isLiner ? 'background:#0F172A;color:#FFF;border-color:#0F172A;' : '') + '" onclick="setCsgRunMode(' + i + ',false)">Surface</button>' +
          '<button type="button" class="btn-sm" style="' + (run.isLiner ? 'background:#1D4ED8;color:#FFF;border-color:#1D4ED8;' : '') + '" onclick="setCsgRunMode(' + i + ',true)">Liner (TOL)</button>' +
          (run.isLiner
            ? '<span class="mono" style="font-size:10.5px;font-weight:700;color:#1D4ED8;margin-left:4px;">TOL:</span><input type="number" min="0" step="50" style="width:74px;font-weight:700;border-color:#3B82F6;color:#1D4ED8;" value="' + esc(run.topDepthFt) + '" oninput="setCsgTol(' + i + ',Number(this.value))"/>'
            : '<span class="mono" style="font-size:10.5px;color:#64748b;margin-left:auto;">Top: Surface (0\')</span>') +
          '</div>' +
          '<div class="item-row mono" style="font-size:11px">' +
          'Shoe:<input type="number" style="width:76px" value="' + esc(csg.shoeDepthFt) + '" oninput="updCsg(' + i + ',\'shoeDepthFt\',Number(this.value))" placeholder="Shoe MD"/>' +
          'Wt:<input type="number" style="width:54px" value="' + esc(csg.weightPpf) + '" oninput="updCsg(' + i + ',\'weightPpf\',Number(this.value))" placeholder="ppf"/>' +
          'Grd:<input style="width:58px" value="' + esc(csg.grade) + '" oninput="updCsg(' + i + ',\'grade\',this.value)" placeholder="Grade"/>' +
          '</div></div>';
      });

      h += '<div class="section-head"><span>Open Hole Sections (' + (c.openHoles || []).length + ')</span><button type="button" class="btn-sm primary" title="Add Open Hole Section" onclick="addOpenHole()">+ Hole Size</button></div>';
      (c.openHoles || []).forEach((oh, i) => {
        const ohDia = parseFracInJs(oh.size);
        let ohOpts = '<option value="">Custom size...</option>';
        OPEN_HOLE_SIZES.forEach(s => {
          ohOpts += '<option value="' + esc(s.size) + '"' + (Math.abs(s.diameterIn - ohDia) < 0.05 ? ' selected' : '') + '>' + esc(s.size + ' · ' + s.typicalCasingInside) + '</option>';
        });
        const maxOvCsg = (c.casings || []).reduce((best, csg) => {
          const run = getCsgRunInfo(csg);
          const cTop = run.isLiner ? run.topDepthFt : 0;
          if (oh.topDepthFt < csg.shoeDepthFt && oh.bottomDepthFt > cTop) {
            const od = parseFracInJs(csg.size);
            if (!best || od > best.od) return { size: csg.size, od };
          }
          return best;
        }, null);
        const hasConflict = maxOvCsg && ohDia > 0 && ohDia <= maxOvCsg.od;
        const fixSz = maxOvCsg ? ((OPEN_HOLE_SIZES.slice().reverse().find(s => s.diameterIn >= maxOvCsg.od + 0.75) || { size: '12 1/4"' }).size) : null;
        h += '<div class="item-card" style="' + (hasConflict ? 'background:#fffbeb;border-color:#f59e0b;' : '') + '"><div class="item-row">' +
          '<select style="width:128px;font-size:11px;font-weight:700;background:#f0f9ff;border:1px solid #bae6fd;border-radius:4px;padding:3px 4px;color:#0c4a6e;" onchange="if(this.value)updOpenHole(' + i + ',\'size\',this.value)">' + ohOpts + '</select>' +
          '<input style="width:66px;font-weight:700" class="mono" value="' + esc(oh.size) + '" oninput="updOpenHole(' + i + ',\'size\',this.value)"/>' +
          '<input style="flex:1" value="' + esc(oh.formation || '') + '" oninput="updOpenHole(' + i + ',\'formation\',this.value)" placeholder="Formation"/>' +
          '<button type="button" class="btn-sm danger" onclick="delOpenHole(' + i + ')">✕</button></div>' +
          (hasConflict && fixSz ? '<div class="item-row" style="font-size:10.5px;color:#92400e;margin-top:2px;">⚠ Hole (' + esc(oh.size) + ') ≤ overlapping ' + esc(maxOvCsg.size) + ' csg <button type="button" class="btn-sm" style="margin-left:auto;background:#d97706;color:#fff;border-color:#d97706;" onclick="updOpenHole(' + i + ',\'size\',\'' + esc(fixSz) + '\')">Fix → ' + esc(fixSz) + '</button></div>' : '') +
          '<div class="item-row mono" style="font-size:11px">' +
          'Top:<input type="number" style="width:74px" value="' + esc(oh.topDepthFt) + '" oninput="updOpenHole(' + i + ',\'topDepthFt\',Number(this.value))"/>' +
          'Bot:<input type="number" style="width:74px" value="' + esc(oh.bottomDepthFt) + '" oninput="updOpenHole(' + i + ',\'bottomDepthFt\',Number(this.value))"/>' +
          '<span style="margin-left:auto;color:#64748b;font-weight:700;">' + fmtLen(oh.lengthFt) + '\'</span></div></div>';
      });

      h += '<div class="section-head"><span>Perforation Intervals (' + state.perforations.length + ')</span><button type="button" class="btn-sm primary" onclick="addPerf()">+ Add Perf</button></div>';
      state.perforations.forEach((p, i) => {
        h += '<div class="item-card"><div class="item-row">' +
          '<input style="width:36px;text-align:center;font-weight:700" value="' + esc(p.code) + '" oninput="updPerf(' + i + ',\'code\',this.value)"/>' +
          '<input style="flex:1" value="' + esc(p.zone) + '" oninput="updPerf(' + i + ',\'zone\',this.value)"/>' +
          '<button type="button" class="btn-sm danger" onclick="delPerf(' + i + ')">✕</button></div>' +
          '<div class="item-row">' +
          'From:<input type="number" style="width:68px" value="' + esc(p.fromFt) + '" oninput="updPerf(' + i + ',\'fromFt\',Number(this.value))"/>' +
          'To:<input type="number" style="width:68px" value="' + esc(p.toFt) + '" oninput="updPerf(' + i + ',\'toFt\',Number(this.value))"/>' +
          '<div class="status-group" style="margin-left:auto">' +
          ['Producing', 'Isolated', 'Cemented', 'Proposed'].map(st => '<button type="button" class="status-btn ' + (p.status === st ? 's-' + st : '') + '" onclick="updPerf(' + i + ',\'status\',\'' + st + '\')">' + st + '</button>').join('') +
          '</div></div></div>';
      });

      h += '<div class="section-head"><span>Downhole Plugs &amp; Barriers (' + (state.barriers || []).length + ')</span><button type="button" class="btn-sm primary" title="Add Plug / Barrier" onclick="addBarrier(\'bridge_plug\')">+ Plug Type</button></div>';
      (state.barriers || []).forEach((b, i) => {
        const specs = BARRIER_CATALOG.filter(sp => sp.kind === b.kind);
        const grps = {};
        specs.forEach(sp => { (grps[sp.group] = grps[sp.group] || []).push(sp); });
        const matchedSp = specs.find(sp => sp.defaultLabel.toLowerCase() === String(b.label || '').trim().toLowerCase());
        let spOpts = '<option value="">— Select Type &amp; Size (' + specs.length + ') —</option>';
        Object.keys(grps).forEach(g => {
          spOpts += '<optgroup label="' + esc(g) + '">';
          grps[g].forEach(sp => {
            spOpts += '<option value="' + esc(sp.id) + '"' + (matchedSp && matchedSp.id === sp.id ? ' selected' : '') + '>' + esc(sp.label) + '</option>';
          });
          spOpts += '</optgroup>';
        });
        let kindOpts = '';
        Object.keys(BARRIER_PRESETS).forEach(k => {
          kindOpts += '<option value="' + k + '"' + (b.kind === k ? ' selected' : '') + '>' + esc(BARRIER_PRESETS[k].label) + '</option>';
        });
        h += '<div class="item-card"><div class="item-row">' +
          '<select style="width:138px;font-size:11px;font-weight:700;padding:3px 4px;border:1px solid #cbd5e1;border-radius:4px;" onchange="chgBarKind(' + i + ',this.value)">' + kindOpts + '</select>' +
          '<input style="flex:1;font-weight:600" value="' + esc(b.label) + '" oninput="updBar(' + i + ',\'label\',this.value)"/>' +
          '<button type="button" class="btn-sm danger" onclick="delBar(' + i + ')">✕</button></div>' +
          '<div class="item-row" style="margin-top:2px;"><select style="width:100%;font-size:11px;font-weight:600;padding:4px 6px;border:1px solid #bae6fd;border-radius:4px;background:#f0f9ff;color:#0c4a6e;" onchange="if(this.value)applyBarSpec(' + i + ',this.value)">' + spOpts + '</select></div>' +
          '<div class="item-row">' +
          'Top:<input type="number" style="width:70px" value="' + esc(b.topDepthFt) + '" oninput="updBar(' + i + ',\'topDepthFt\',Number(this.value))"/>' +
          'Bot:<input type="number" style="width:70px" value="' + esc(b.bottomDepthFt) + '" oninput="updBar(' + i + ',\'bottomDepthFt\',Number(this.value))"/>' +
          'Cmt Cap:<input type="number" style="width:56px" value="' + esc(b.cementCapFt || 0) + '" oninput="updBar(' + i + ',\'cementCapFt\',Number(this.value))"/>' +
          '</div></div>';
      });

      h += '<div class="step-nav"><button type="button" class="btn-sm" onclick="setTab(\'survey\')">← 1. Survey</button><button type="button" class="btn-sm primary" onclick="setTab(\'tubing\')">Next: 3. String &amp; Tools →</button></div>';
    } else if (activeTab === 'tubing') {
      const buildTubingSpecOptions = (selectedId) => {
        const groups = {};
        TUBING_CATALOG.forEach(sp => {
          const k = sp.size || 'Other';
          if (!groups[k]) groups[k] = [];
          groups[k].push(sp);
        });
        let opts = '<option value="">— Select Tubing Size / Type (API 5CT) —</option>';
        Object.keys(groups).forEach(sz => {
          opts += '<optgroup label="' + esc(sz) + ' Tubing">';
          groups[sz].forEach(sp => {
            opts += '<option value="' + esc(sp.id) + '"' + (sp.id === selectedId ? ' selected' : '') + '>' +
              esc(sp.label) + ' (ID ' + esc(sp.minId) + '" · OD ' + esc(sp.maxOd) + '")</option>';
          });
          opts += '</optgroup>';
        });
        return opts;
      };
      const getAvgJtLen = (t) => {
        if (t.avgJtLenFt && Number(t.avgJtLenFt) > 0) return Number(t.avgJtLenFt);
        const jn = parseFloat(t.joints);
        if (isFinite(jn) && jn > 0 && t.lengthFt > 0) {
          const r = t.lengthFt / jn;
          if (r >= 20 && r <= 45) return Number(r.toFixed(2));
        }
        return 31;
      };

      h += '<div class="step-banner"><b>Step 3 · Completion String &amp; Downhole Tools</b><span>Click + Tool Type to add a row, choose the Tool Type, then select its exact API/OEM size &amp; model.</span></div>';

      const psnRows = c.tubing.filter(t => t.kind === 'psn');
      if (pendingSrpSeating && psnRows.length >= 2) {
        const chosenPsnId = psnRows.some(p => p.id === pendingSrpSeating.psnId) ? pendingSrpSeating.psnId : psnRows[psnRows.length - 1].id;
        const chosenMode = pendingSrpSeating.seatMode || 'bottom_hold_down';
        h += '<div class="item-card" style="background:#f5f3ff;border-color:#8b5cf6;margin-top:6px;">' +
          '<div class="item-row" style="justify-content:space-between;margin-bottom:4px;">' +
          '<strong style="font-size:11.5px;color:#5b21b6;">Select Pump Seating Nipple (PSN) for Sucker Rod Pump</strong>' +
          '<button type="button" class="btn-sm" onclick="cancelPendingSrp()">✕</button></div>' +
          '<div style="display:flex;flex-direction:column;gap:4px;margin-bottom:6px;">';
        psnRows.forEach(p => {
          const isPicked = p.id === chosenPsnId;
          h += '<button type="button" onclick="selectPendingSrpPsn(\'' + esc(p.id) + '\')" style="text-align:left;padding:5px 8px;border-radius:5px;border:1.5px solid ' + (isPicked ? '#7c3aed' : '#ddd6fe') + ';background:' + (isPicked ? '#ede9fe' : '#ffffff') + ';cursor:pointer;display:flex;justify-content:space-between;align-items:center;font-size:11px;">' +
            '<span style="font-weight:700;color:#4c1d95;">#' + esc(p.itemNo) + ' ' + esc(p.description) + '</span>' +
            '<span class="mono" style="font-weight:700;color:#6d28d9;">@ ' + fmtLen(p.topDepthFt) + '\' MD · OD ' + esc(p.maxOd || '—') + '"</span></button>';
        });
        h += '</div><div class="item-row" style="gap:4px;align-items:center;flex-wrap:wrap;">' +
          '<button type="button" class="btn-sm" style="' + (chosenMode === 'bottom_hold_down' ? 'background:#7c3aed;color:#fff;border-color:#7c3aed;' : '') + '" onclick="setPendingSrpMode(\'bottom_hold_down\')">↑ Bottom Hold-Down (Above PSN)</button>' +
          '<button type="button" class="btn-sm" style="' + (chosenMode === 'top_hold_down' ? 'background:#7c3aed;color:#fff;border-color:#7c3aed;' : '') + '" onclick="setPendingSrpMode(\'top_hold_down\')">↓ Top Hold-Down (Below PSN)</button>' +
          '<button type="button" class="btn-sm primary" style="margin-left:auto;background:#6d28d9;border-color:#6d28d9;" onclick="confirmPendingSrp()">Seat SRP Here</button>' +
          '</div></div>';
      }

      h += '<div class="section-head"><span id="tbgStringEotHeader">Completion String (EOT: ' + fmtLen(c.eotFt) + '\' MD)</span><button type="button" class="btn-sm primary" title="Add Next Component" onclick="addTool(\'tubing\')">+ Tool Type</button></div>';
      c.tubing.forEach((t, i) => {
        const isLinkedEsp = t.kind === 'esp' && c.espLengthAutoLinked;
        const isTubing = t.kind === 'tubing';
        const matchedSpec = isTubing
          ? TUBING_CATALOG.find(sp => sp.description === t.description || (sp.minId === t.minId && sp.maxOd === t.maxOd))
          : null;
        const avgJt = isTubing ? getAvgJtLen(t) : 31;
        const kindToolSpecs = TOOL_CATALOG.filter(sp => sp.kind === t.kind);
        let typeOpts = '';
        TOOL_CATEGORIES.forEach(cat => {
          typeOpts += '<optgroup label="' + esc(cat.name) + '">';
          cat.kinds.forEach(k => {
            const pr = TOOL_PRESETS[k];
            if (pr) typeOpts += '<option value="' + k + '"' + (t.kind === k ? ' selected' : '') + '>' + esc(k === 'srp' ? 'SRP (Pump Specs)' : pr.label) + '</option>';
          });
          typeOpts += '</optgroup>';
        });
        h += '<div class="item-card"><div class="item-row">' +
          '<span style="width:10px;height:18px;border-radius:2px;background:#' + esc(t.colorHex) + ';flex-shrink:0"></span>' +
          (t.kind === 'datum'
            ? '<span class="mono" style="font-size:10.5px;font-weight:700;color:#64748b;padding:0 4px;">DATUM</span>'
            : '<select style="width:116px;font-size:11px;font-weight:700;padding:3px 4px;border:1px solid #cbd5e1;border-radius:4px;" onchange="chgToolKind(' + i + ',this.value)">' + typeOpts + '</select>') +
          '<input data-tbg-desc="' + i + '" style="flex:1;font-weight:600" value="' + esc(t.description) + '" oninput="updTbg(' + i + ',\'description\',this.value)"/>' +
          (t.kind === 'ssd' ? '<button type="button" class="btn-sm" onclick="toggleSsd(' + i + ')">' + (t.valveState === 'open' ? 'OPEN' : 'SHUT') + '</button>' : '') +
          '<button type="button" class="btn-sm" onclick="moveTbg(' + i + ',-1)">↑</button>' +
          '<button type="button" class="btn-sm" onclick="moveTbg(' + i + ',1)">↓</button>' +
          (t.kind !== 'datum' ? '<button type="button" class="btn-sm danger" onclick="delTbg(' + i + ')">✕</button>' : '') +
          '</div>';
        if (isTubing) {
          h += '<div class="item-row" style="margin-top:2px;">' +
            '<select style="width:100%;padding:4px 6px;border:1px solid #bae6fd;border-radius:4px;font-size:11px;font-weight:600;background:#f0f9ff;color:#0c4a6e;" onchange="applyTubingSpec(' + i + ',this.value)">' +
            buildTubingSpecOptions(matchedSpec ? matchedSpec.id : '') + '</select></div>';
        } else if (t.kind === 'hanger' && HANGER_CATALOG.length) {
          const matchedHng = HANGER_CATALOG.find(sp => sp.description === t.description) || HANGER_CATALOG.find(sp => sp.hangerType === t.hangerType && sp.minId === t.minId) || HANGER_CATALOG.find(sp => sp.hangerType === t.hangerType);
          const hGroups = Array.from(new Set(HANGER_CATALOG.map(sp => sp.group || 'API 6A Tubing Hangers')));
          let hngOpts = '<option value="">— Select API 6A Tubing Hanger (Size &amp; Thread) —</option>';
          hGroups.forEach(grp => {
            hngOpts += '<optgroup label="' + esc(grp) + '">';
            HANGER_CATALOG.filter(sp => (sp.group || 'API 6A Tubing Hangers') === grp).forEach(sp => {
              hngOpts += '<option value="' + esc(sp.id) + '"' + (matchedHng && matchedHng.id === sp.id ? ' selected' : '') + '>' + esc(sp.label) + '</option>';
            });
            hngOpts += '</optgroup>';
          });
          h += '<div class="item-row" style="margin-top:2px;">' +
            '<select style="width:100%;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;font-size:11px;font-weight:600;background:#f8fafc;color:#1e293b;" onchange="applyHangerSpec(' + i + ',this.value)">' +
            hngOpts + '</select></div>';
        } else if (t.kind === 'packer' && PACKER_CATALOG.length) {
          const matchedPkr = PACKER_CATALOG.find(sp => (t.toolCode && sp.code === t.toolCode) || sp.description === t.description || sp.packerProfile === t.packerProfile);
          let pkrOpts = '<option value="">— Select Packer Model (ISO 14310) —</option>';
          PACKER_CATALOG.forEach(sp => {
            pkrOpts += '<option value="' + esc(sp.id) + '"' + (matchedPkr && matchedPkr.id === sp.id ? ' selected' : '') + '>' + esc(sp.code + ' — ' + sp.description + ' (OD ' + sp.maxOd + '")') + '</option>';
          });
          h += '<div class="item-row" style="margin-top:2px;">' +
            '<select style="width:100%;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;font-size:11px;font-weight:600;background:#f8fafc;color:#1e293b;" onchange="applyPackerSpec(' + i + ',this.value)">' +
            pkrOpts + '</select></div>';
        } else if (kindToolSpecs.length > 0) {
          const matchedTool = kindToolSpecs.find(sp => sp.description === t.description);
          let toolOpts = '<option value="">— Choose Standard ' + esc((TOOL_PRESETS[t.kind] && TOOL_PRESETS[t.kind].label) || 'Tool') + ' Spec —</option>';
          kindToolSpecs.forEach(sp => {
            toolOpts += '<option value="' + esc(sp.id) + '"' + (matchedTool && matchedTool.id === sp.id ? ' selected' : '') + '>' +
              esc(sp.description + ' (Len ' + sp.lengthFt + '\' · OD ' + sp.maxOd + '")') + '</option>';
          });
          h += '<div class="item-row" style="margin-top:2px;">' +
            '<select style="width:100%;padding:4px 6px;border:1px solid #ddd6fe;border-radius:4px;font-size:11px;font-weight:600;background:#faf5ff;color:#4c1d95;" onchange="applyToolCatalogSpec(' + i + ',this.value)">' +
            toolOpts + '</select></div>';
        }
        if (t.kind === 'srp') {
          const curMode = t.srpSeatMode || 'bottom_hold_down';
          const linkedPsn = t.seatedPsnId ? psnRows.find(p => p.id === t.seatedPsnId) : null;
          let psnOpts = '<option value="">— Unseated (Free in String) —</option>';
          psnRows.forEach(p => {
            psnOpts += '<option value="' + esc(p.id) + '"' + (linkedPsn && linkedPsn.id === p.id ? ' selected' : '') + '>PSN #' + esc(p.itemNo) + ': ' + esc(p.description) + ' @ ' + fmtLen(p.topDepthFt) + '\' MD</option>';
          });
          psnOpts += '<option value="__CREATE_PSN__">+ Auto-Create New PSN &amp; Seat Here</option>';
          h += '<div class="item-row" style="margin-top:3px;gap:4px;flex-wrap:wrap;background:#f5f3ff;border:1px solid #ddd6fe;border-radius:4px;padding:4px 5px;">' +
            '<span style="font-size:10.5px;font-weight:700;color:#5b21b6;">PSN:</span>' +
            '<select style="flex:1;min-width:130px;padding:3px 5px;border:1px solid #c4b5fd;border-radius:4px;font-size:10.8px;font-weight:600;background:#fff;color:#4c1d95;" onchange="seatSrpAtPsn(\'' + esc(t.id) + '\',this.value)">' +
            psnOpts + '</select>' +
            '<button type="button" class="btn-sm" style="background:#ede9fe;border-color:#a78bfa;color:#4c1d95;font-weight:700;" onclick="toggleSrpSeatMode(\'' + esc(t.id) + '\')">' +
            (curMode === 'top_hold_down' ? '↓ Top HD (Below PSN)' : '↑ Bottom HD (Above PSN)') + '</button></div>';
        }
        h += '<div class="item-row mono" style="font-size:11px;color:#475569;flex-wrap:wrap;gap:4px;">' +
          (isLinkedEsp
            ? 'Len:<button type="button" class="btn-sm" style="background:#EFF6FF;color:#1D4ED8;border-color:#93C5FD;font-weight:800" title="Auto-linked to Pump Specs sum" onclick="setTab(\'pump\')">' + fmtLen(t.lengthFt) + ' ↗</button>'
            : 'Len:<input data-tbg-len="' + i + '" type="number" step="0.01" style="width:68px" value="' + esc(t.lengthFt) + '" oninput="updTbg(' + i + ',\'lengthFt\',Number(this.value))"/>') +
          (isTubing
            ? 'Jts:<input type="number" min="0" step="1" style="width:52px" value="' + esc(t.joints) + '" oninput="updTbgJoints(' + i + ',this.value)"/>' +
              'ft/jt:<input type="number" min="1" step="0.1" style="width:46px" value="' + esc(avgJt) + '" oninput="updTbgAvgJt(' + i + ',this.value)"/>'
            : 'Jts:<input style="width:44px" value="' + esc(t.joints) + '" oninput="updTbg(' + i + ',\'joints\',this.value)"/>') +
          'ID:<input data-tbg-id="' + i + '" style="width:48px" value="' + esc(t.minId) + '" oninput="updTbg(' + i + ',\'minId\',this.value)"/>' +
          'OD:<input data-tbg-od="' + i + '" style="width:48px" value="' + esc(t.maxOd) + '" oninput="updTbg(' + i + ',\'maxOd\',this.value)"/>' +
          '<span data-tbg-depth="' + i + '" style="margin-left:auto;font-weight:700;color:#0f172a;">' + fmtLen(t.topDepthFt) + '\'–' + fmtLen(t.bottomDepthFt) + '\'</span></div></div>';
      });
      h += '<div class="step-nav"><button type="button" class="btn-sm" onclick="setTab(\'well\')">← 2. Well &amp; Casing</button><button type="button" class="btn-sm primary" onclick="setTab(\'pump\')">Next: 4. Pump Specs →</button></div>';
    } else if (activeTab === 'pump') {
      const ps = c.pumpSpecs;
      const detectPumpLift = (title, liftStr, sideNote) => {
        const comb = (String(title || '') + ' ' + String(sideNote || '')).toLowerCase();
        if (comb.includes('sucker rod') || comb.includes('(srp)') || /\bsrp\b/.test(comb) || comb.includes('api 11e') || comb.includes('api 11ax') || comb.includes('rotaflex') || comb.includes('mark ii') || comb.includes('conventional')) return 'srp';
        if (comb.includes('progressive cavity') || comb.includes('(pcp)') || /\bpcp\b/.test(comb) || comb.includes('iso 15136') || comb.includes('drivehead') || comb.includes('espcp')) return 'pcp';
        if (comb.includes('esp') || comb.includes('penetrator')) return 'esp';
        const l = String(liftStr || '').toLowerCase();
        if (l.includes('sucker') || l.includes('srp')) return 'srp';
        if (l.includes('pcp') || l.includes('progressive')) return 'pcp';
        return 'esp';
      };
      const liftMode = detectPumpLift(ps.title, c.activeLiftType, ps.sideNote);
      const liftMeta = liftMode === 'srp'
        ? {
            fieldLabel: 'Surface Pumping Unit (API Spec 11E)',
            selectPh: '— Select Surface Pumping Unit (API 11E) —',
            inputPh: 'e.g., C-456D-305-120 Conventional (API 11E)',
            quickAddPh: '+ Quick-Add SRP Pump / Rod Part (API 11AX/11B)...'
          }
        : liftMode === 'pcp'
        ? {
            fieldLabel: 'Surface Drivehead (ISO 15136-2)',
            selectPh: '— Select PCP Surface Drivehead (ISO 15136-2) —',
            inputPh: 'e.g., Weatherford VH-100 Drivehead (100 HP)',
            quickAddPh: '+ Quick-Add PCP Pump / Drive Part (ISO 15136)...'
          }
        : {
            fieldLabel: 'Wellhead Penetrator Type (API 6A / RP 11S)',
            selectPh: '— Select Wellhead Penetrator Type (API 6A) —',
            inputPh: 'e.g., QCI Penetrator',
            quickAddPh: '+ Quick-Add ESP Pump Part (API RP 11S)...'
          };

      const surfOpts = PUMP_SURFACE_CATALOG.filter(o => o.liftType === liftMode);
      const surfGroups = [];
      surfOpts.forEach(o => { if (surfGroups.indexOf(o.group) === -1) surfGroups.push(o.group); });
      const matchedSurf = surfOpts.find(o => o.value.toLowerCase() === String(ps.sideNote || '').trim().toLowerCase());
      let surfSelectHtml = '<option value="">' + esc(liftMeta.selectPh) + '</option>';
      surfGroups.forEach(g => {
        surfSelectHtml += '<optgroup label="' + esc(g) + '">';
        surfOpts.filter(o => o.group === g).forEach(o => {
          surfSelectHtml += '<option value="' + esc(o.id) + '"' + (matchedSurf && matchedSurf.id === o.id ? ' selected' : '') + '>' + esc(o.label) + '</option>';
        });
        surfSelectHtml += '</optgroup>';
      });

      const partOpts = PUMP_PART_CATALOG.filter(p => p.liftType === liftMode);
      const partGroups = [];
      partOpts.forEach(p => { if (partGroups.indexOf(p.group) === -1) partGroups.push(p.group); });
      let quickAddHtml = '<option value="">' + esc(liftMeta.quickAddPh) + '</option>';
      partGroups.forEach(g => {
        quickAddHtml += '<optgroup label="' + esc(g) + '">';
        partOpts.filter(p => p.group === g).forEach(p => {
          quickAddHtml += '<option value="' + esc(p.id) + '">' + esc(p.label + ' (' + p.lengthFt + ' ft)') + '</option>';
        });
        quickAddHtml += '</optgroup>';
      });

      h += '<div class="step-banner"><b>Step 4 · Pump &amp; Artificial Lift Specs</b><span>Select ESP, SRP, or PCP mode for API/OEM surface units, penetrators, driveheads &amp; pump parts.</span></div>';
      h += '<div class="item-card" style="background:#f8fafc;border-color:#cbd5e1"><label style="display:flex;align-items:center;gap:8px;font-size:12px;font-weight:700;cursor:pointer"><input type="checkbox" ' + (ps.enabled ? 'checked' : '') + ' onchange="updPsMeta(\'enabled\',this.checked)"/> Include Pump Specifications Table on Sketch &amp; Excel</label></div>';
      h += '<div class="section-head" style="margin-top:6px;"><span>Lift System Template</span></div><div class="palette">' +
        '<button type="button" class="chip-btn" style="' + (liftMode === 'esp' ? 'background:#0f172a;color:#fff;border-color:#0f172a;' : '') + '" onclick="loadPumpTemplate(\'esp\')">ESP Template</button>' +
        '<button type="button" class="chip-btn" style="' + (liftMode === 'srp' ? 'background:#0f172a;color:#fff;border-color:#0f172a;' : '') + '" onclick="loadPumpTemplate(\'srp\')">SRP Template</button>' +
        '<button type="button" class="chip-btn" style="' + (liftMode === 'pcp' ? 'background:#0f172a;color:#fff;border-color:#0f172a;' : '') + '" onclick="loadPumpTemplate(\'pcp\')">PCP Template</button>' +
        '</div>';
      if (liftMode === 'srp') {
        const psnList = c.tubing.filter(t => t.kind === 'psn');
        const activePsnId = (c.pumpSpecsSrp && c.pumpSpecsSrp.targetPsn.id) || (psnList.length ? psnList[psnList.length - 1].id : '');
        const activeMode = ps.srpSeatMode || (c.pumpSpecsSrp && c.pumpSpecsSrp.seatMode) || 'top_hold_down';
        if (psnList.length === 0) {
          h += '<div class="item-card" style="background:#fffbeb;border-color:#f59e0b;margin-top:6px;">' +
            '<div style="font-size:11.5px;font-weight:700;color:#92400e;margin-bottom:4px;">No PSN in Tubing String</div>' +
            '<div style="font-size:10.8px;color:#78350f;margin-bottom:6px;">Sucker Rod String &amp; SRP Insert Pump draw from Surface down to a PSN.</div>' +
            '<button type="button" class="btn-sm primary" style="background:#d97706;border-color:#d97706;" onclick="addPsnAndSeatPumpSpecsSrp()">+ Add PSN to Tubing &amp; Seat SRP</button></div>';
        } else {
          h += '<div class="item-card" style="background:#f5f3ff;border-color:#8b5cf6;margin-top:6px;">' +
            '<div style="font-size:11.5px;font-weight:700;color:#4c1d95;margin-bottom:4px;">' +
            (psnList.length === 1
              ? 'SRP Auto-Seated at PSN #' + esc(psnList[0].itemNo) + ' (' + esc(psnList[0].description) + ' @ ' + fmtLen(psnList[0].topDepthFt) + '\' MD)'
              : 'Select Target PSN for Sucker Rod String &amp; SRP Pump (' + psnList.length + ' PSNs)') +
            '</div>';
          if (psnList.length >= 2) {
            h += '<div style="display:flex;flex-direction:column;gap:4px;margin-bottom:6px;">';
            psnList.forEach(p => {
              const isPicked = p.id === activePsnId;
              h += '<button type="button" onclick="setPumpSpecsSrpPsn(\'' + esc(p.id) + '\')" style="text-align:left;padding:5px 7px;border-radius:5px;border:1.5px solid ' + (isPicked ? '#7c3aed' : '#ddd6fe') + ';background:' + (isPicked ? '#ede9fe' : '#ffffff') + ';cursor:pointer;display:flex;justify-content:space-between;align-items:center;font-size:11px;">' +
                '<span style="font-weight:700;color:#4c1d95;">PSN #' + esc(p.itemNo) + ': ' + esc(p.description) + '</span>' +
                '<span class="mono" style="font-weight:700;color:#6d28d9;">@ ' + fmtLen(p.topDepthFt) + '\' MD</span></button>';
            });
            h += '</div>';
          }
          h += '<div class="item-row" style="gap:4px;flex-wrap:wrap;">' +
            '<button type="button" class="btn-sm" style="' + (activeMode === 'top_hold_down' ? 'background:#7c3aed;color:#fff;border-color:#7c3aed;' : '') + '" onclick="setPumpSpecsSrpMode(\'top_hold_down\')">↓ Top HD (Hung Below PSN · RWAC/RHAC)</button>' +
            '<button type="button" class="btn-sm" style="' + (activeMode === 'bottom_hold_down' ? 'background:#7c3aed;color:#fff;border-color:#7c3aed;' : '') + '" onclick="setPumpSpecsSrpMode(\'bottom_hold_down\')">↑ Bottom HD (Seated Above PSN · RWBC/RWBM)</button>' +
            '</div></div>';
        }
      }
      h += '<div class="field-grid" style="grid-template-columns:1fr;">';
      h += '<div class="field"><label>Pump Specification Heading</label><input value="' + esc(ps.title) + '" oninput="updPsMeta(\'title\',this.value)"/></div>';
      h += '<div class="field"><label>' + esc(liftMeta.fieldLabel) + '</label>' +
        '<select style="width:100%;padding:5px 6px;border:1px solid #7dd3fc;border-radius:5px;font-size:11px;font-weight:600;background:#f0f9ff;color:#0c4a6e;margin-bottom:4px;" onchange="applyPumpSurfaceSpec(this.value)">' + surfSelectHtml + '</select>' +
        '<input id="pumpSideNoteInput" value="' + esc(ps.sideNote) + '" placeholder="' + esc(liftMeta.inputPh) + '" oninput="updPsMeta(\'sideNote\',this.value)"/></div>';
      h += '</div>';
      h += '<div class="item-card" style="background:#f8fafc;border-color:#cbd5e1;margin-top:6px;">' +
        '<label style="display:block;font-size:11px;font-weight:700;color:#334155;margin-bottom:4px;">Quick-Add API / OEM Pump Part (' + liftMode.toUpperCase() + ')</label>' +
        '<select style="width:100%;padding:5px 6px;border:1px solid #cbd5e1;border-radius:5px;font-size:11px;font-weight:600;background:#fff;color:#0f172a;" onchange="quickAddPumpPart(this.value);this.value=\'\';">' + quickAddHtml + '</select>' +
        '</div>';
      const showRodQtyEditor = liftMode === 'srp' || liftMode === 'pcp' || ps.rows.some(r => (r.qty && r.qty > 1) || r.unitLengthFt);
      const rodTallyBadge = (c.pumpSpecsSrp && c.pumpSpecsSrp.rodSummary) ? (' · ' + c.pumpSpecsSrp.rodSummary) : '';
      h += '<div class="section-head"><span>Pump Parts (Sum: ' + c.pumpSpecsTotalFt.toFixed(2) + ' ft' + esc(rodTallyBadge) + ')</span><button type="button" class="btn-sm primary" onclick="addPsRow()">+ Add Custom Part</button></div>';
      ps.rows.forEach((pr, i) => {
        const effStd = (pr.unitLengthFt && pr.unitLengthFt > 0) ? pr.unitLengthFt : inferStdLenQuick(pr.item, pr.lengthFt);
        const isRodRow = isRodRowQuick(pr);
        const effQty = (pr.qty && pr.qty > 0) ? pr.qty : (isRodRow && effStd > 0 && pr.lengthFt > 0 ? Math.max(1, Math.round(pr.lengthFt / effStd)) : 1);
        h += '<div class="item-card"' + (pr.highlightHex ? ' style="background:#' + esc(pr.highlightHex) + ';"' : '') + '><div class="item-row">' +
          '<input style="flex:1;font-weight:600" value="' + esc(pr.item) + '" oninput="updPsRow(' + i + ',\'item\',this.value)" placeholder="Pump Component"/>' +
          '<button type="button" class="btn-sm" onclick="movePsRow(' + i + ',-1)">↑</button>' +
          '<button type="button" class="btn-sm" onclick="movePsRow(' + i + ',1)">↓</button>' +
          '<button type="button" class="btn-sm danger" onclick="delPsRow(' + i + ')">✕</button></div>' +
          '<div class="item-row mono" style="font-size:11px;flex-wrap:wrap;">' +
          (showRodQtyEditor
            ? ('# Rods:<input type="number" min="1" step="1" style="width:54px;font-weight:700;' + (isRodRow ? 'border-color:#a78bfa;background:#f5f3ff;color:#5b21b6;' : '') + '" value="' + esc(effQty) + '" oninput="updPsQty(' + i + ',this.value)"/>' +
               (isRodRow && c.pumpSpecsSrp ? '<button type="button" class="btn-sm" style="padding:2px 5px;font-size:10px;background:#ede9fe;color:#5b21b6;border-color:#c4b5fd;" onclick="fitPsRodToPsn(' + i + ')" title="Auto-fit # rods to PSN depth">Fit</button>' : '') +
               'Std:<input type="number" min="0.1" step="0.5" style="width:52px" value="' + esc(effStd) + '" oninput="updPsUnitLen(' + i + ',this.value)"/>')
            : '') +
          'Len:<input type="number" step="0.01" style="width:68px;font-weight:700" value="' + esc(pr.lengthFt) + '" oninput="updPsLen(' + i + ',this.value)"/>' +
          'Status:<input style="width:68px" value="' + esc(pr.tag || '') + '" oninput="updPsRow(' + i + ',\'tag\',this.value)" placeholder="New"/>' +
          '</div></div>';
      });
      h += '<div class="step-nav"><button type="button" class="btn-sm" onclick="setTab(\'tubing\')">← 3. String &amp; Tools</button><button type="button" class="btn-sm primary" style="background:#047857;border-color:#059669;" onclick="applyAndViewSketch()">Finish &amp; View Sketch ✓</button></div>';
    }
    body.innerHTML = h;
  }

  function inferStdLenQuick(item, fallbackLen) {
    const txt = String(item || '');
    const exp = txt.match(/(\d+(?:\.\d+)?)\s*(?:'|ft)\s*\/\s*(?:rod|bar|jt|joint|ea|unit)/i);
    if (exp) { const v = parseFloat(exp[1]); if (isFinite(v) && v > 0) return v; }
    const lo = txt.toLowerCase();
    if (/fiberglass|\bfrp\b/.test(lo)) return 37.5;
    if (/pony\s*rod/.test(lo)) { const pm = txt.match(/[×x]\s*(\d+(?:\.\d+)?)\s*(?:'|ft)/i); if (pm) return parseFloat(pm[1]) || 4; return fallbackLen || 4; }
    if (/polished\s*rod/.test(lo)) { const pm = txt.match(/[×x]\s*(\d+(?:\.\d+)?)\s*(?:'|ft)/i); if (pm) return parseFloat(pm[1]) || 26; return fallbackLen || 26; }
    if (/30'\s*rod|30\s*ft\s*rod/.test(lo)) return 30;
    if (/sucker\s*rod|sinker\s*bar|weight\s*bar|drive\s*rod|rod\s*string|api\s*11b/.test(lo)) return 25;
    return (fallbackLen && fallbackLen > 0) ? Number(Number(fallbackLen).toFixed(2)) : 1;
  }
  function isRodRowQuick(row) {
    const il = String((row && row.item) || '').toLowerCase();
    const tl = String((row && row.tag) || '').toLowerCase().trim();
    if (/polished\s*rod|stuffing\s*box|insert\s*pump|tubing\s*pump|hold-down|seating\s*nipple|gas\s*separator|mud\s*anchor|stator|torque\s*anchor|tag\s*bar/.test(il)) return false;
    if (/sucker\s*rod|fiberglass|sinker\s*bar|weight\s*bar|pony\s*rod|drive\s*rod|rod\s*string|continuous\s*rod|corod|api\s*11b/.test(il)) return true;
    return /^(rod|rods|sinker|pony|drive\s*rod)$/.test(tl);
  }

  function refreshAll() { renderPreview(); renderEditor(); }

  window.setTab = function(t) {
    activeTab = t;
    ['survey', 'well', 'tubing', 'pump'].forEach(k => { const el = document.getElementById('tab-' + k); if (el) el.classList.toggle('active', k === t); });
    renderEditor();
  };
  function ensurePs() {
    if (!state.pumpSpecs) state.pumpSpecs = { enabled: true, title: 'ESP Pump Specifications (From Top to Bottom)', sideNote: 'QCI Penetrator', headerBgHex: '0F172A', rows: [] };
    if (!Array.isArray(state.pumpSpecs.rows)) state.pumpSpecs.rows = [];
  }
  function syncEspRowsFromPumpSpecs() {
    if (!state.pumpSpecs || !state.pumpSpecs.enabled || !state.pumpSpecs.rows || !state.pumpSpecs.rows.length) return;
    const total = Number(state.pumpSpecs.rows.reduce((s, r) => s + (Number(r.lengthFt) || 0), 0).toFixed(2));
    state.tubing.forEach(t => { if (t.kind === 'esp') t.lengthFt = total; });
  }
  window.updPsMeta = function(k, v) { ensurePs(); state.pumpSpecs[k] = v; syncEspRowsFromPumpSpecs(); renderPreview(); };
  window.applyPumpSurfaceSpec = function(specId) {
    const sp = PUMP_SURFACE_CATALOG.find(o => o.id === specId);
    if (!sp) return;
    ensurePs();
    state.pumpSpecs.sideNote = sp.value;
    syncEspRowsFromPumpSpecs();
    refreshAll();
    showToast('Selected: ' + sp.value);
  };
  window.quickAddPumpPart = function(partId) {
    const p = PUMP_PART_CATALOG.find(x => x.id === partId);
    if (!p) return;
    ensurePs();
    state.pumpSpecs.enabled = true;
    if (p.liftType === 'srp') {
      const txt = (p.label || '') + ' ' + (p.item || '');
      if (/top cup|top mech|top hold-down|\brwa|\brha/i.test(txt)) state.pumpSpecs.srpSeatMode = 'top_hold_down';
      else if (/bot cup|bot mech|bottom hold-down|\brwb|\brhb|\brwt|\brht/i.test(txt)) state.pumpSpecs.srpSeatMode = 'bottom_hold_down';
    }
    const useQty = p.liftType === 'srp' || p.liftType === 'pcp';
    const stdLen = useQty ? inferStdLenQuick(p.item, Number(p.lengthFt) || 0) : undefined;
    const isRod = isRodRowQuick({ item: p.item, tag: p.tag });
    state.pumpSpecs.rows.push(Object.assign({
      id: 'ps-' + Date.now(),
      item: p.item,
      lengthFt: (useQty && isRod) ? stdLen : (Number(p.lengthFt) || 0),
      highlightHex: p.highlightHex || '',
      tag: p.tag || 'New'
    }, useQty ? { qty: 1, unitLengthFt: stdLen } : {}));
    syncEspRowsFromPumpSpecs();
    refreshAll();
    showToast('Added: ' + p.label);
  };
  window.updPsRow = function(i, k, v) { ensurePs(); state.pumpSpecs.rows[i][k] = v; syncEspRowsFromPumpSpecs(); renderPreview(); };
  window.updPsQty = function(i, rawVal) {
    ensurePs();
    const row = state.pumpSpecs.rows[i];
    if (!row) return;
    const q = Math.max(1, Math.round(Number(rawVal) || 1));
    const std = (row.unitLengthFt && row.unitLengthFt > 0) ? row.unitLengthFt : inferStdLenQuick(row.item, row.lengthFt);
    row.qty = q;
    row.unitLengthFt = std;
    row.lengthFt = Number((q * std).toFixed(2));
    syncEspRowsFromPumpSpecs();
    refreshAll();
  };
  window.updPsUnitLen = function(i, rawVal) {
    ensurePs();
    const row = state.pumpSpecs.rows[i];
    if (!row) return;
    const std = Math.max(0.1, Number(rawVal) || 0.1);
    const q = (row.qty && row.qty > 0) ? row.qty : 1;
    row.qty = q;
    row.unitLengthFt = std;
    row.lengthFt = Number((q * std).toFixed(2));
    syncEspRowsFromPumpSpecs();
    refreshAll();
  };
  window.updPsLen = function(i, rawVal) {
    ensurePs();
    const row = state.pumpSpecs.rows[i];
    if (!row) return;
    const nextLen = Math.max(0, Number(rawVal) || 0);
    row.lengthFt = nextLen;
    if (row.qty && row.qty > 1) {
      row.unitLengthFt = Number((nextLen / row.qty).toFixed(2)) || row.unitLengthFt;
    } else if (row.unitLengthFt !== undefined) {
      row.unitLengthFt = nextLen;
    }
    syncEspRowsFromPumpSpecs();
    renderPreview();
  };
  window.fitPsRodToPsn = function(i) {
    ensurePs();
    const c = computeModel();
    const row = state.pumpSpecs.rows[i];
    if (!row || !c.pumpSpecsSrp) return;
    const targetDepth = c.pumpSpecsSrp.targetPsn.topDepthFt;
    const std = (row.unitLengthFt && row.unitLengthFt > 0) ? row.unitLengthFt : inferStdLenQuick(row.item, row.lengthFt);
    if (!(std > 0)) return;
    const otherFt = state.pumpSpecs.rows.reduce((s, r, idx) => (idx !== i && isRodRowQuick(r)) ? (s + (Number(r.lengthFt) || 0)) : s, 0);
    const remFt = Math.max(std, targetDepth - otherFt);
    const fitQ = Math.max(1, Math.floor(remFt / std));
    row.qty = fitQ;
    row.unitLengthFt = std;
    row.lengthFt = Number((fitQ * std).toFixed(2));
    refreshAll();
    showToast('Fitted ' + fitQ + ' rods × ' + std + '\' = ' + row.lengthFt + '\'');
  };
  window.addPsRow = function() { ensurePs(); state.pumpSpecs.enabled = true; state.pumpSpecs.rows.push({ id: 'ps-' + Date.now(), item: 'New Pump / Sensor Item', lengthFt: 1.0, highlightHex: '', tag: 'New' }); syncEspRowsFromPumpSpecs(); refreshAll(); };
  window.delPsRow = function(i) { ensurePs(); state.pumpSpecs.rows.splice(i, 1); syncEspRowsFromPumpSpecs(); refreshAll(); };
  window.movePsRow = function(i, d) { ensurePs(); const j = i + d; if (j < 0 || j >= state.pumpSpecs.rows.length) return; const tmp = state.pumpSpecs.rows[i]; state.pumpSpecs.rows[i] = state.pumpSpecs.rows[j]; state.pumpSpecs.rows[j] = tmp; refreshAll(); };
  window.setPumpSpecsSrpPsn = function(psnId) {
    ensurePs();
    state.pumpSpecs.enabled = true;
    state.pumpSpecs.srpTargetPsnId = psnId;
    refreshAll();
    showToast('SRP seated at selected PSN');
  };
  window.setPumpSpecsSrpMode = function(mode) {
    ensurePs();
    state.pumpSpecs.srpSeatMode = mode === 'top_hold_down' ? 'top_hold_down' : 'bottom_hold_down';
    refreshAll();
    showToast(mode === 'top_hold_down' ? 'SRP Top Hold-Down (Hung Below PSN)' : 'SRP Bottom Hold-Down (Seated Above PSN)');
  };
  window.addPsnAndSeatPumpSpecsSrp = function() {
    ensurePs();
    const newPsn = buildAutoPsnJs();
    state.tubing.push(newPsn);
    state.pumpSpecs.enabled = true;
    state.pumpSpecs.srpTargetPsnId = newPsn.id;
    state.pumpSpecs.srpSeatMode = state.pumpSpecs.srpSeatMode || 'top_hold_down';
    refreshAll();
    showToast('Added PSN to tubing & seated SRP');
  };
  window.loadPumpTemplate = function(kind) {
    const tpl = PUMP_SPEC_TEMPLATES[kind];
    if (!tpl) return;
    ensurePs();
    state.pumpSpecs.enabled = true;
    state.pumpSpecs.title = tpl.title;
    state.pumpSpecs.sideNote = tpl.sideNote;
    state.pumpSpecs.rows = tpl.rows.map((r, idx) => Object.assign({ id: 'ps-' + kind + '-' + idx + '-' + Date.now(), item: r.item, lengthFt: r.lengthFt, tag: r.tag || 'New', highlightHex: r.highlightHex || '' }, r.qty ? { qty: r.qty, unitLengthFt: r.unitLengthFt } : {}));
    if (kind === 'srp') {
      const psns = state.tubing.filter(t => t.kind === 'psn');
      if (!state.pumpSpecs.srpTargetPsnId || !psns.some(p => p.id === state.pumpSpecs.srpTargetPsnId)) {
        state.pumpSpecs.srpTargetPsnId = psns.length ? psns[psns.length - 1].id : undefined;
      }
      state.pumpSpecs.srpSeatMode = state.pumpSpecs.srpSeatMode || 'top_hold_down';
    } else {
      syncEspRowsFromPumpSpecs();
    }
    refreshAll();
    showToast('Loaded ' + kind.toUpperCase() + ' pump template');
  };
  window.applyToolCatalogSpec = function(i, specId) {
    const sp = TOOL_CATALOG.find(x => x.id === specId);
    if (!sp || !state.tubing[i]) return;
    state.tubing[i].description = sp.description;
    state.tubing[i].minId = sp.minId;
    state.tubing[i].maxOd = sp.maxOd;
    state.tubing[i].lengthFt = Number(sp.lengthFt) || state.tubing[i].lengthFt;
    if (sp.valveState) state.tubing[i].valveState = sp.valveState;
    refreshAll();
    showToast('Updated to ' + sp.description);
  };
  window.applyPackerSpec = function(i, specId) {
    const sp = PACKER_CATALOG.find(x => x.id === specId);
    if (!sp || !state.tubing[i]) return;
    const row = state.tubing[i];
    row.description = sp.description;
    row.minId = sp.minId;
    row.driftId = sp.driftIdIn || '';
    row.maxOd = sp.maxOd;
    row.lengthFt = Number(sp.lengthFt) || 8;
    row.packerProfile = sp.packerProfile || 'hydraulic_retrievable';
    row.vendor = sp.vendor || '';
    row.toolCode = sp.code || '';
    row.setMethod = sp.settingMethod || '';
    row.setPressurePsi = sp.setPressurePsi || '';
    row.setWeightNote = sp.setWeightNote || '';
    row.releaseMethod = sp.releaseMethod || '';
    row.releaseForceLbs = sp.releaseForceLbs || '';
    row.releasePressurePsi = sp.releasePressurePsi || '';
    row.shearPinInfo = sp.shearPinInfo || '';
    row.topSubToTopSlipsFt = sp.topSubToTopSlipsFt;
    row.topSubToMidElementFt = sp.topSubToMidElementFt;
    row.topSubToLowerSlipsFt = sp.topSubToLowerSlipsFt;
    row.diffPressurePsi = sp.diffPressurePsi;
    row.maxTempF = sp.maxTempF;
    refreshAll();
    showToast('Packer set to ' + sp.code);
  };
  window.syncPsToPump = function() {
    syncEspRowsFromPumpSpecs();
    const c = computeModel();
    refreshAll();
    showToast('ESP length linked: ' + c.pumpSpecsTotalFt.toFixed(2) + ' ft');
  };
  window.setViewMode = function(m) {
    viewMode = m;
    document.getElementById('btnModeVertical').classList.toggle('active', m === 'vertical');
    document.getElementById('btnModeDeviated').classList.toggle('active', m === 'deviated');
    renderPreview();
  };
  window.toggleEditor = function() {
    const ws = document.getElementById('workspaceRoot');
    ws.classList.toggle('editor-hidden');
    document.getElementById('btnToggleEditor').textContent = ws.classList.contains('editor-hidden') ? 'Show Editor' : 'Hide Editor';
  };
  window.newBlankWell = function() {
    state = {
      header: {
        company: state.header.company || 'EL HAMRA OIL COMPANY',
        title: 'PROPOSED WELLBORE SKETCH',
        field: 'New Field',
        well: 'NEW-1',
        rig: 'RIG-1',
        date: new Date().toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
        latitude: '',
        longitude: '',
        kbFt: 330,
        glFt: 300,
        tdMdFt: 8000,
        tdTvdFt: 8000,
        pbtdFt: 0,
        openHoleSizeIn: '8 1/2"',
        targetFormation: ''
      },
      labels: state.labels || {},
      calloutOverrides: {},
      tubing: [
        { id: 'tbg-datum', itemNo: '—', joints: '—', description: 'O.R.K.B. (Rotary Kelly Bushing)', minId: '—', maxOd: '—', lengthFt: 30, kind: 'datum', colorHex: '475569' }
      ],
      casings: [],
      perforations: [],
      barriers: [],
      pumpSpecs: {
        enabled: false,
        title: 'Proposed ESP Pump Specifications (From Top to Bottom)',
        sideNote: 'QCI Penetrator',
        headerBgHex: '0F172A',
        rows: []
      },
      survey: [
        { id: 'sv-0', mdFt: 0, incDeg: 0, aziDeg: 0 },
        { id: 'sv-1', mdFt: 8000, incDeg: 0, aziDeg: 0 }
      ],
      vsAzimuthMode: 'auto',
      vsAzimuthDeg: 0
    };
    setViewMode('vertical');
    setTab('survey');
    refreshAll();
    showToast('Started blank well — follow Steps 1 → 4 to build your wellbore!');
  };
  window.updHeader = function(k, v, type) {
    const val = type === 'number' ? Number(v) || 0 : v;
    state.header[k] = val;
    if (k === 'rkbFt') {
      const nextRkb = Math.max(0, Number(val) || 0);
      state.header.rkbFt = nextRkb;
      state.header.kbFt = Number(((Number(state.header.glFt) || 0) + nextRkb).toFixed(2));
      const datum = state.tubing.find(t => t.kind === 'datum');
      if (datum) datum.lengthFt = nextRkb;
      const kbEl = document.querySelector('[data-hdr-field="kbFt"]');
      if (kbEl) kbEl.value = String(state.header.kbFt);
      const badge = document.getElementById('rkbBadgeLive');
      if (badge) badge.textContent = 'RKB = ' + nextRkb + ' ft';
    } else if (k === 'kbFt' || k === 'glFt') {
      const rkb = Math.max(0, Number(((Number(state.header.kbFt) || 0) - (Number(state.header.glFt) || 0)).toFixed(2)));
      state.header.rkbFt = rkb;
      const datum = state.tubing.find(t => t.kind === 'datum');
      if (datum) datum.lengthFt = rkb;
      const rkbEl = document.querySelector('[data-hdr-field="rkbFt"]');
      if (rkbEl) rkbEl.value = String(rkb);
      const badge = document.getElementById('rkbBadgeLive');
      if (badge) badge.textContent = 'RKB = ' + rkb + ' ft';
    }
    renderPreview();
  };
  function suggestLinerTolFt(rowIndex) {
    const targetShoe = Number((state.casings[rowIndex] && state.casings[rowIndex].shoeDepthFt) || 6800);
    const shallower = state.casings
      .filter((_, idx) => idx !== rowIndex)
      .map(c => Number(c.shoeDepthFt) || 0)
      .filter(d => d > 300 && d < targetShoe)
      .sort((a, b) => b - a);
    if (shallower.length > 0) return Math.max(200, Math.round(shallower[0] - 300));
    return Math.max(500, Math.round(targetShoe * 0.5));
  }
  window.updCsg = function(i, k, v) { state.casings[i][k] = v; renderPreview(); };
  window.setCsgRunMode = function(i, asLiner) {
    const csg = state.casings[i];
    if (!csg) return;
    if (asLiner) {
      const tol = (csg.topDepthFt && Number(csg.topDepthFt) > 0) ? Math.round(Number(csg.topDepthFt)) : suggestLinerTolFt(i);
      csg.isLiner = true;
      csg.topDepthFt = tol;
      csg.top = 'Liner @ ' + tol.toLocaleString() + "' MD";
      if (!/liner/i.test(csg.sectionLabel || '')) csg.sectionLabel = (csg.size || '') + ' Production Liner';
    } else {
      csg.isLiner = false;
      csg.topDepthFt = 0;
      csg.top = 'Surface';
      if (/liner/i.test(csg.sectionLabel || '')) csg.sectionLabel = 'Production Casing';
    }
    if (pendingCasingLiner && pendingCasingLiner.rowIndex === i) pendingCasingLiner = null;
    refreshAll();
  };
  window.setCsgTol = function(i, tolVal) {
    const csg = state.casings[i];
    if (!csg) return;
    const tol = Math.max(0, Math.round(Number(tolVal) || 0));
    csg.isLiner = tol > 0;
    csg.topDepthFt = tol;
    csg.top = tol > 0 ? ('Liner @ ' + tol.toLocaleString() + "' MD") : 'Surface';
    renderPreview();
  };
  window.confirmPendingCsgMode = function(asLiner) {
    if (!pendingCasingLiner) return;
    const idx = pendingCasingLiner.rowIndex;
    const tolInput = document.getElementById('pendingTolInput');
    const tolVal = tolInput ? Number(tolInput.value) : pendingCasingLiner.suggestedTolFt;
    if (asLiner && state.casings[idx]) {
      const tol = Math.max(100, Math.round(tolVal || pendingCasingLiner.suggestedTolFt));
      state.casings[idx].isLiner = true;
      state.casings[idx].topDepthFt = tol;
      state.casings[idx].top = 'Liner @ ' + tol.toLocaleString() + "' MD";
      state.casings[idx].sectionLabel = (state.casings[idx].size || '') + ' Production Liner';
      showToast(state.casings[idx].size + ' configured as Liner (TOL @ ' + tol.toLocaleString() + '\' MD)');
    } else if (state.casings[idx]) {
      state.casings[idx].isLiner = false;
      state.casings[idx].topDepthFt = 0;
      state.casings[idx].top = 'Surface';
      if (/liner/i.test(state.casings[idx].sectionLabel || '')) state.casings[idx].sectionLabel = 'Production Casing';
      showToast(state.casings[idx].size + ' configured as Full Casing to Surface');
    }
    pendingCasingLiner = null;
    refreshAll();
  };
  window.dismissPendingCsgMode = function() { pendingCasingLiner = null; renderEditor(); };
  window.applyCasingSpec = function(i, specId) {
    const sp = CASING_CATALOG.find(x => x.id === specId);
    if (!sp || !state.casings[i]) return;
    state.casings[i].size = sp.size;
    state.casings[i].weightPpf = sp.weightPpf;
    state.casings[i].grade = sp.grade;
    state.casings[i].driftIdIn = sp.driftIdIn + '"';
    state.casings[i].sectionLabel = sp.defaultSectionLabel || state.casings[i].sectionLabel;
    state.casings[i].colorHex = sp.defaultColorHex || state.casings[i].colorHex;
    if (isLinerCapable(sp.size)) {
      pendingCasingLiner = { rowIndex: i, suggestedTolFt: suggestLinerTolFt(i) };
    } else {
      state.casings[i].isLiner = false;
      state.casings[i].topDepthFt = 0;
      state.casings[i].top = 'Surface';
      pendingCasingLiner = null;
    }
    refreshAll();
    showToast('Casing set to ' + sp.size + ' ' + sp.weightPpf + '# ' + sp.grade + (isLinerCapable(sp.size) ? ' — choose Surface or Liner!' : ''));
  };
  window.addCasing = function() {
    const nextIdx = state.casings.length;
    const defaults = [
      { size: '20"', sectionLabel: 'Conductor Pipe', weightPpf: 94, grade: 'K-55', shoeDepthFt: 100, top: 'Surface', isLiner: false, topDepthFt: 0, driftIdIn: '18.936"', colorHex: '334155' },
      { size: '9 5/8"', sectionLabel: 'Surface Casing', weightPpf: 47, grade: 'L-80', shoeDepthFt: 3500, top: 'Surface', isLiner: false, topDepthFt: 0, driftIdIn: '8.525"', colorHex: '1E293B' },
      { size: '7"', sectionLabel: 'Production Casing', weightPpf: 29, grade: 'N-80', shoeDepthFt: Math.max(4000, Number(state.header.tdMdFt) || 6800), top: 'Surface', isLiner: false, topDepthFt: 0, driftIdIn: '6.059"', colorHex: '0F766E' }
    ];
    const d = defaults[nextIdx] || { size: '5"', sectionLabel: '5" Production Liner', weightPpf: 18, grade: 'L-80', shoeDepthFt: state.header.tdMdFt || 8000, top: 'Surface', isLiner: false, topDepthFt: 0, driftIdIn: '4.151"', colorHex: '0369A1' };
    state.casings.push(Object.assign({ id: 'csg-' + Date.now() }, d));
    const newRowIdx = state.casings.length - 1;
    if (isLinerCapable(d.size)) {
      pendingCasingLiner = { rowIndex: newRowIdx, suggestedTolFt: suggestLinerTolFt(newRowIdx) };
    }
    refreshAll();
  };
  window.delCsg = function(i) {
    state.casings.splice(i, 1);
    pendingCasingLiner = null;
    refreshAll();
  };
  function syncTbgDepthReadouts() {
    const c = computeModel();
    const hdr = document.getElementById('tbgStringEotHeader');
    if (hdr) hdr.textContent = 'Completion String (EOT: ' + fmtLen(c.eotFt) + '\' MD)';
    c.tubing.forEach((t, idx) => {
      const sp = document.querySelector('[data-tbg-depth="' + idx + '"]');
      if (sp) sp.textContent = fmtLen(t.topDepthFt) + '\'–' + fmtLen(t.bottomDepthFt) + '\'';
    });
  }
  window.toggleTubingPicker = function() {
    showTubingPicker = !showTubingPicker;
    renderEditor();
  };
  window.setNewTubingSpec = function(specId) {
    newTubingSpecId = specId;
  };
  window.setNewTubingCalc = function(jtsVal, jtLenVal) {
    if (jtsVal !== null) newTubingJoints = Math.max(0, Number(jtsVal) || 0);
    if (jtLenVal !== null) newTubingJtLen = Math.max(1, Number(jtLenVal) || 31);
    const tot = Number((newTubingJoints * newTubingJtLen).toFixed(2));
    const el = document.getElementById('newTbgCalcTotal');
    if (el) el.textContent = '= ' + fmtLen(tot) + '\'';
  };
  window.confirmAddTubing = function() {
    const spec = TUBING_CATALOG.find(s => s.id === newTubingSpecId) || TUBING_CATALOG[0];
    const jts = Math.max(1, Number(newTubingJoints) || 30);
    const jtLen = Math.max(1, Number(newTubingJtLen) || 31);
    const len = Number((jts * jtLen).toFixed(2));
    state.tubing.push({
      id: 't-' + Date.now(),
      itemNo: '',
      kind: 'tubing',
      description: spec ? spec.description : TOOL_PRESETS.tubing.desc,
      joints: String(jts),
      minId: spec ? spec.minId : TOOL_PRESETS.tubing.minId,
      maxOd: spec ? spec.maxOd : TOOL_PRESETS.tubing.maxOd,
      lengthFt: len,
      avgJtLenFt: jtLen,
      colorHex: '0284C7'
    });
    showTubingPicker = false;
    refreshAll();
    showToast('Added ' + jts + ' jts (' + fmtLen(len) + '\') ' + (spec ? spec.size : 'Tubing'));
  };
  window.applyTubingSpec = function(i, specId) {
    const spec = TUBING_CATALOG.find(s => s.id === specId);
    if (!spec || !state.tubing[i]) return;
    state.tubing[i].description = spec.description;
    state.tubing[i].minId = spec.minId;
    state.tubing[i].maxOd = spec.maxOd;
    const dIn = document.querySelector('[data-tbg-desc="' + i + '"]');
    if (dIn) dIn.value = spec.description;
    const idIn = document.querySelector('[data-tbg-id="' + i + '"]');
    if (idIn) idIn.value = spec.minId;
    const odIn = document.querySelector('[data-tbg-od="' + i + '"]');
    if (odIn) odIn.value = spec.maxOd;
    renderPreview();
    showToast('Updated tubing to ' + spec.label);
  };
  window.updTbgJoints = function(i, rawVal) {
    const row = state.tubing[i];
    if (!row) return;
    row.joints = String(rawVal);
    const jtsNum = parseFloat(rawVal);
    if (isFinite(jtsNum) && jtsNum > 0) {
      const avgJt = Number(row.avgJtLenFt) > 0 ? Number(row.avgJtLenFt) : 31;
      row.avgJtLenFt = avgJt;
      row.lengthFt = Number((jtsNum * avgJt).toFixed(2));
      const lenEl = document.querySelector('[data-tbg-len="' + i + '"]');
      if (lenEl) lenEl.value = String(row.lengthFt);
    }
    renderPreview();
    syncTbgDepthReadouts();
  };
  window.updTbgAvgJt = function(i, rawVal) {
    const row = state.tubing[i];
    if (!row) return;
    const avgJt = parseFloat(rawVal);
    if (isFinite(avgJt) && avgJt > 0) {
      row.avgJtLenFt = avgJt;
      const jtsNum = parseFloat(row.joints);
      if (isFinite(jtsNum) && jtsNum > 0) {
        row.lengthFt = Number((jtsNum * avgJt).toFixed(2));
        const lenEl = document.querySelector('[data-tbg-len="' + i + '"]');
        if (lenEl) lenEl.value = String(row.lengthFt);
      }
      renderPreview();
      syncTbgDepthReadouts();
    }
  };
  window.updTbg = function(i, k, v) {
    state.tubing[i][k] = v;
    if (state.tubing[i].kind === 'datum' && k === 'lengthFt') {
      const nextRkb = Math.max(0, Number(v) || 0);
      state.header.rkbFt = nextRkb;
      state.header.kbFt = Number(((Number(state.header.glFt) || 0) + nextRkb).toFixed(2));
    }
    renderPreview();
    syncTbgDepthReadouts();
  };
  window.toggleSsd = function(i) { state.tubing[i].valveState = state.tubing[i].valveState === 'open' ? 'closed' : 'open'; refreshAll(); };
  window.moveTbg = function(i, d) {
    const j = i + d;
    if (j <= 0 || j >= state.tubing.length || i === 0) return;
    const tmp = state.tubing[i]; state.tubing[i] = state.tubing[j]; state.tubing[j] = tmp;
    refreshAll();
  };
  function buildAutoPsnJs() {
    const psnP = TOOL_PRESETS.psn || { desc: '2-7/8" Pump Seating Nipple (PSN)', joints: '1', minId: '2.280', maxOd: '3.668', len: 1.0, color: 'D97706' };
    const lastTbg = state.tubing.slice().reverse().find(t => t.kind === 'tubing');
    const is35 = lastTbg && (String(lastTbg.description || '').includes('3-1/2') || parseFloat(lastTbg.maxOd || '0') >= 4.0);
    return {
      id: 't-psn-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      itemNo: '',
      kind: 'psn',
      description: is35 ? '3-1/2" PSN (2.750" ID)' : psnP.desc,
      joints: psnP.joints || '1',
      minId: is35 ? '2.750' : (psnP.minId || '2.280'),
      maxOd: is35 ? '4.500' : (psnP.maxOd || '3.668'),
      lengthFt: psnP.len || 1.0,
      colorHex: psnP.color || 'D97706'
    };
  }
  function insertSrpAtPsnJs(srpRow, psnId, seatMode) {
    const mode = seatMode === 'top_hold_down' ? 'top_hold_down' : 'bottom_hold_down';
    const tagged = Object.assign({}, srpRow, { seatedPsnId: psnId, srpSeatMode: mode });
    const psnIdx = state.tubing.findIndex(t => t.id === psnId && t.kind === 'psn');
    if (psnIdx === -1) {
      state.tubing.push(tagged);
    } else {
      const insertIdx = mode === 'bottom_hold_down' ? Math.max(1, psnIdx) : psnIdx + 1;
      state.tubing.splice(insertIdx, 0, tagged);
    }
  }
  function relocateSrpToPsnJs(srpId, psnId, seatMode) {
    const curIdx = state.tubing.findIndex(t => t.id === srpId);
    if (curIdx === -1) return;
    const mode = seatMode === 'top_hold_down' ? 'top_hold_down' : 'bottom_hold_down';
    const srpRow = Object.assign({}, state.tubing[curIdx], { seatedPsnId: psnId || undefined, srpSeatMode: mode });
    if (!psnId) {
      state.tubing[curIdx] = srpRow;
      return;
    }
    state.tubing.splice(curIdx, 1);
    const psnIdx = state.tubing.findIndex(t => t.id === psnId && t.kind === 'psn');
    if (psnIdx === -1) {
      state.tubing.push(srpRow);
    } else {
      const insertIdx = mode === 'bottom_hold_down' ? Math.max(1, psnIdx) : psnIdx + 1;
      state.tubing.splice(insertIdx, 0, srpRow);
    }
  }
  window.delTbg = function(i) {
    const rem = state.tubing[i];
    state.tubing.splice(i, 1);
    if (rem && rem.kind === 'psn') {
      state.tubing.forEach(t => {
        if (t.kind === 'srp' && t.seatedPsnId === rem.id) delete t.seatedPsnId;
      });
      if (pendingSrpSeating && pendingSrpSeating.psnId === rem.id) pendingSrpSeating = null;
    }
    refreshAll();
  };
  window.applyHangerSpec = function(i, specId) {
    const sp = HANGER_CATALOG.find(x => x.id === specId);
    if (!sp || !state.tubing[i]) return;
    state.tubing[i].description = sp.description;
    state.tubing[i].minId = sp.minId;
    state.tubing[i].maxOd = sp.maxOd;
    state.tubing[i].hangerType = sp.hangerType;
    refreshAll();
    showToast('Hanger set to ' + sp.code);
  };
  window.selectPendingSrpPsn = function(psnId) {
    if (!pendingSrpSeating) return;
    pendingSrpSeating.psnId = psnId;
    renderEditor();
  };
  window.setPendingSrpMode = function(mode) {
    if (!pendingSrpSeating) return;
    pendingSrpSeating.seatMode = mode === 'top_hold_down' ? 'top_hold_down' : 'bottom_hold_down';
    renderEditor();
  };
  window.cancelPendingSrp = function() {
    pendingSrpSeating = null;
    renderEditor();
  };
  window.confirmPendingSrp = function() {
    if (!pendingSrpSeating) return;
    const p = TOOL_PRESETS.srp;
    if (!p) { pendingSrpSeating = null; renderEditor(); return; }
    const item = { id: 't-' + Date.now(), itemNo: '', kind: 'srp', description: p.desc, joints: p.joints, minId: p.minId, maxOd: p.maxOd, lengthFt: p.len, colorHex: p.color };
    insertSrpAtPsnJs(item, pendingSrpSeating.psnId, pendingSrpSeating.seatMode);
    pendingSrpSeating = null;
    refreshAll();
    showToast('Seated Sucker Rod Pump at selected PSN');
  };
  window.seatSrpAtPsn = function(srpId, psnId) {
    const srp = state.tubing.find(t => t.id === srpId);
    if (!srp) return;
    const mode = srp.srpSeatMode || 'bottom_hold_down';
    if (psnId === '__CREATE_PSN__') {
      const newPsn = buildAutoPsnJs();
      state.tubing.push(newPsn);
      relocateSrpToPsnJs(srpId, newPsn.id, mode);
      refreshAll();
      showToast('Auto-created PSN and seated SRP');
      return;
    }
    relocateSrpToPsnJs(srpId, psnId || null, mode);
    refreshAll();
    showToast(psnId ? 'Moved SRP to selected PSN' : 'Unseated SRP from PSN');
  };
  window.toggleSrpSeatMode = function(srpId) {
    const srp = state.tubing.find(t => t.id === srpId);
    if (!srp) return;
    const nextMode = (srp.srpSeatMode || 'bottom_hold_down') === 'bottom_hold_down' ? 'top_hold_down' : 'bottom_hold_down';
    if (srp.seatedPsnId && state.tubing.some(t => t.id === srp.seatedPsnId && t.kind === 'psn')) {
      relocateSrpToPsnJs(srpId, srp.seatedPsnId, nextMode);
    } else {
      srp.srpSeatMode = nextMode;
    }
    refreshAll();
    showToast(nextMode === 'top_hold_down' ? 'Switched to Top Hold-Down (Below PSN)' : 'Switched to Bottom Hold-Down (Above PSN)');
  };
  window.addTool = function(kind) {
    const p = TOOL_PRESETS[kind];
    if (!p) return;
    if (kind === 'srp') {
      loadPumpTemplate('srp');
      setTab('pump');
      showToast('Configure Sucker Rod Pump & PSN in Step 4 Pump Specs');
      return;
    }
    const item = { id: 't-' + Date.now(), itemNo: '', kind, description: p.desc, joints: p.joints, minId: p.minId, maxOd: p.maxOd, lengthFt: p.len, colorHex: p.color, valveState: p.valveState, hangerType: p.hangerType };
    if (kind === 'hanger' && state.tubing.length > 0 && state.tubing[0].kind === 'datum') {
      state.tubing.splice(1, 0, item);
    } else {
      state.tubing.push(item);
    }
    refreshAll();
    showToast('Added ' + p.label);
  };
  window.chgToolKind = function(i, kind) {
    if (kind === 'srp') {
      loadPumpTemplate('srp');
      setTab('pump');
      showToast('Configure Sucker Rod Pump & PSN in Step 4 Pump Specs');
      return;
    }
    const p = TOOL_PRESETS[kind];
    if (!p || !state.tubing[i]) return;
    Object.assign(state.tubing[i], {
      kind,
      description: p.desc,
      joints: p.joints,
      minId: p.minId,
      maxOd: p.maxOd,
      lengthFt: p.len,
      colorHex: p.color,
      valveState: p.valveState,
      hangerType: p.hangerType
    });
    refreshAll();
  };
  window.updPerf = function(i, k, v) { state.perforations[i][k] = v; refreshAll(); };
  window.addPerf = function() { state.perforations.push({ id: 'p-' + Date.now(), code: String.fromCharCode(65 + state.perforations.length), zone: 'New Zone', fromFt: 6200, toFt: 6230, status: 'Producing', colorHex: '15803D' }); refreshAll(); };
  window.delPerf = function(i) { state.perforations.splice(i, 1); refreshAll(); };
  function ensureOpenHolesArr() {
    if (!Array.isArray(state.openHoles)) {
      const c = computeModel();
      state.openHoles = (c.openHoles || []).map(oh => ({ id: oh.id, size: oh.size, topDepthFt: oh.topDepthFt, bottomDepthFt: oh.bottomDepthFt, formation: oh.formation || '' }));
    }
    return state.openHoles;
  }
  window.addOpenHole = function() {
    const arr = ensureOpenHolesArr();
    const sorted = arr.slice().sort((a, b) => a.topDepthFt - b.topDepthFt);
    const last = sorted[sorted.length - 1];
    const c = computeModel();
    const prodShoe = c.prodCasing ? c.prodCasing.shoeDepthFt : 0;
    const topDepthFt = last ? last.bottomDepthFt : prodShoe;
    const bottomDepthFt = last ? last.bottomDepthFt + 800 : Math.max(prodShoe + 800, Number(state.header.tdMdFt) || 8000);
    const prevDia = last ? parseFracInJs(last.size) : (c.prodCasing ? parseFracInJs(c.prodCasing.size) : 8.5);
    const nextSz = (OPEN_HOLE_SIZES.find(s => s.diameterIn < prevDia - 0.25) || { size: '6 1/8"' }).size;
    arr.push({ id: 'oh-' + Date.now(), size: nextSz, topDepthFt, bottomDepthFt, formation: '' });
    if (bottomDepthFt > (Number(state.header.tdMdFt) || 0)) state.header.tdMdFt = bottomDepthFt;
    state.header.openHoleSizeIn = nextSz;
    refreshAll();
  };
  window.updOpenHole = function(i, k, v) {
    const arr = ensureOpenHolesArr();
    if (!arr[i]) return;
    arr[i][k] = v;
    const deepest = arr.slice().sort((a, b) => a.topDepthFt - b.topDepthFt)[arr.length - 1];
    if (deepest) {
      state.header.openHoleSizeIn = deepest.size;
      if (Number(deepest.bottomDepthFt) > (Number(state.header.tdMdFt) || 0)) state.header.tdMdFt = Number(deepest.bottomDepthFt);
    }
    refreshAll();
  };
  window.delOpenHole = function(i) {
    const arr = ensureOpenHolesArr();
    arr.splice(i, 1);
    refreshAll();
  };
  window.updBar = function(i, k, v) { state.barriers[i][k] = v; renderPreview(); };
  window.chgBarKind = function(i, kind) {
    const b = state.barriers[i];
    if (!b) return;
    const p = BARRIER_PRESETS[kind] || BARRIER_PRESETS.bridge_plug;
    const sp = BARRIER_CATALOG.find(x => x.kind === kind);
    b.kind = kind;
    b.label = sp ? sp.defaultLabel : p.label;
    b.bottomDepthFt = Number(b.topDepthFt || 0) + (sp ? sp.defaultThicknessFt : Math.max(4, p.bot - p.top));
    b.cementCapFt = sp && sp.defaultCementCapFt !== undefined ? sp.defaultCementCapFt : (kind === 'bridge_plug' ? 20 : 0);
    b.colorHex = p.color;
    b.notes = sp ? sp.defaultNotes : p.notes;
    refreshAll();
  };
  window.applyBarSpec = function(i, specId) {
    const b = state.barriers[i];
    const sp = BARRIER_CATALOG.find(x => x.id === specId);
    if (!b || !sp) return;
    const p = BARRIER_PRESETS[sp.kind] || BARRIER_PRESETS.bridge_plug;
    b.kind = sp.kind;
    b.label = sp.defaultLabel;
    b.bottomDepthFt = Number(b.topDepthFt || 0) + sp.defaultThicknessFt;
    b.cementCapFt = sp.defaultCementCapFt !== undefined ? sp.defaultCementCapFt : (sp.kind === 'bridge_plug' ? (b.cementCapFt || 20) : 0);
    b.colorHex = p.color;
    b.notes = sp.defaultNotes;
    refreshAll();
  };
  window.addBarrier = function(kind) {
    const p = BARRIER_PRESETS[kind] || BARRIER_PRESETS.bridge_plug;
    const sp = BARRIER_CATALOG.find(x => x.kind === kind);
    state.barriers = state.barriers || [];
    const topD = Number(state.header.pbtdFt) > 0 ? Number(state.header.pbtdFt) : p.top;
    const thk = sp ? sp.defaultThicknessFt : Math.max(4, p.bot - p.top);
    state.barriers.push({ id: 'b-' + Date.now(), kind, label: sp ? sp.defaultLabel : p.label, topDepthFt: topD, bottomDepthFt: topD + thk, cementCapFt: sp && sp.defaultCementCapFt !== undefined ? sp.defaultCementCapFt : p.cap, colorHex: p.color, notes: sp ? sp.defaultNotes : p.notes });
    refreshAll();
  };
  window.delBar = function(i) { state.barriers.splice(i, 1); refreshAll(); };
  function syncHeaderFromCurrentSurvey(autoSwitch) {
    const traj = computeTrajectory(state.header.tdMdFt);
    state.header.tdMdFt = Math.round(traj.tdMdFt);
    state.header.tdTvdFt = Math.round(traj.tdTvdFt);
    if (autoSwitch && traj.maxIncDeg >= 1) {
      setViewMode('deviated');
    }
    return traj;
  }
  window.loadSampleSurvey = function(profileKey) {
    const prof = SAMPLE_SURVEY_PROFILES[profileKey];
    if (!prof) return;
    state.survey = prof.stations.map((s, idx) => Object.assign({}, s, { id: 'sv-' + profileKey + '-' + idx }));
    const traj = syncHeaderFromCurrentSurvey(true);
    refreshAll();
    showToast('Loaded ' + prof.name + ' · TD ' + Math.round(traj.tdMdFt).toLocaleString() + '\' · Max Inc ' + traj.maxIncDeg.toFixed(1) + '°');
  };
  window.updSv = function(i, k, v) {
    state.survey[i][k] = v;
    syncHeaderFromCurrentSurvey(false);
    renderPreview();
  };
  window.addStation = function() {
    const last = state.survey[state.survey.length - 1] || { mdFt: 0, incDeg: 0, aziDeg: 0 };
    state.survey.push({ id: 'sv-' + Date.now(), mdFt: Number(last.mdFt) + 500, incDeg: last.incDeg, aziDeg: last.aziDeg });
    syncHeaderFromCurrentSurvey(false);
    refreshAll();
  };
  window.delSv = function(i) {
    if (state.survey.length > 2) {
      state.survey.splice(i, 1);
      syncHeaderFromCurrentSurvey(false);
      refreshAll();
    }
  };
  window.parseSurveyBox = function() {
    const txt = (document.getElementById('surveyPasteBox').value || '').trim();
    if (!txt) return;
    const rows = [];
    let mdCol = 0, incCol = 1, aziCol = 2, detectedHeader = false;
    txt.split(/\r?\n/).forEach((rawLine, idx) => {
      let line = rawLine.trim();
      if (!line) return;
      while (/(\d),(\d{3})(?!\d)/.test(line)) line = line.replace(/(\d),(\d{3})(?!\d)/g, '$1$2');
      const tokens = (/[\t;]/.test(line) ? line.split(/[\t;]+/) : (line.includes(',') ? line.split(',') : line.split(/\s+/))).map(s => s.trim());
      if (!detectedHeader && /[a-zA-Z]/.test(line)) {
        const lower = tokens.map(t => t.toLowerCase());
        const fMd = lower.findIndex(t => /^(md|measured|depth|m\.d)/.test(t));
        const fInc = lower.findIndex(t => /^(inc|incl|dev|angle|drift)/.test(t));
        const fAzi = lower.findIndex(t => /^(azi|azim|dir|bearing|brg)/.test(t));
        if (fMd >= 0 && fInc >= 0) {
          mdCol = fMd; incCol = fInc; aziCol = fAzi >= 0 ? fAzi : -1;
          detectedHeader = true;
          return;
        }
      }
      const numCells = tokens.map(t => {
        const cl = t.replace(/[^0-9.\-+]/g, '');
        return (!cl || cl === '-' || cl === '+' || cl === '.') ? NaN : parseFloat(cl);
      });
      let mdFt, incDeg, aziDeg;
      if (detectedHeader && numCells.length > Math.max(mdCol, incCol)) {
        mdFt = numCells[mdCol];
        incDeg = numCells[incCol];
        aziDeg = (aziCol >= 0 && isFinite(numCells[aziCol])) ? numCells[aziCol] : 0;
      } else {
        const compact = numCells.filter(n => isFinite(n));
        if (compact.length < 2) return;
        mdFt = compact[0]; incDeg = compact[1]; aziDeg = compact[2] || 0;
      }
      if (isFinite(mdFt) && isFinite(incDeg) && isFinite(aziDeg) && mdFt >= 0 && incDeg >= 0 && incDeg <= 180) {
        rows.push({ id: 'sv-' + idx + '-' + Math.round(mdFt * 10), mdFt, incDeg, aziDeg: ((aziDeg % 360) + 360) % 360 });
      }
    });
    if (rows.length >= 2) {
      rows.sort((a, b) => a.mdFt - b.mdFt);
      state.survey = rows;
      const traj = syncHeaderFromCurrentSurvey(true);
      refreshAll();
      showToast('Applied ALL ' + rows.length + ' stations · TD ' + Math.round(traj.tdMdFt).toLocaleString() + '\' · Max Inc ' + traj.maxIncDeg.toFixed(1) + '°');
    } else {
      showToast('Need at least 2 valid rows (MD, INC, AZI)');
    }
  };

  let editingCalloutId = null;
  window.openCalloutEditor = function(id) {
    const info = (window.__lastCalloutIndex || {})[id];
    if (!info) return;
    editingCalloutId = id;
    const bar = document.getElementById('calloutEditBar');
    if (!bar) return;
    document.getElementById('coTitleInput').value = info.title || '';
    document.getElementById('coTitleInput').placeholder = info.defaultTitle || '';
    document.getElementById('coSubInput').value = info.sub || '';
    document.getElementById('coSubInput').placeholder = info.defaultSub || '';
    bar.style.display = 'block';
    document.getElementById('coTitleInput').focus();
  };
  window.saveCalloutEdit = function() {
    if (!editingCalloutId) return;
    const info = (window.__lastCalloutIndex || {})[editingCalloutId] || {};
    const tVal = (document.getElementById('coTitleInput').value || '').trim();
    const sVal = (document.getElementById('coSubInput').value || '').trim();
    if (!state.calloutOverrides) state.calloutOverrides = {};
    if ((!tVal || tVal === info.defaultTitle) && (!sVal || sVal === info.defaultSub)) {
      delete state.calloutOverrides[editingCalloutId];
    } else {
      state.calloutOverrides[editingCalloutId] = {
        title: tVal && tVal !== info.defaultTitle ? tVal : undefined,
        sub: sVal && sVal !== info.defaultSub ? sVal : undefined
      };
    }
    editingCalloutId = null;
    document.getElementById('calloutEditBar').style.display = 'none';
    renderPreview();
    showToast('Sketch label updated!');
  };
  window.resetCalloutEdit = function() {
    if (!editingCalloutId) return;
    if (state.calloutOverrides) delete state.calloutOverrides[editingCalloutId];
    editingCalloutId = null;
    document.getElementById('calloutEditBar').style.display = 'none';
    renderPreview();
    showToast('Label reset to auto');
  };
  window.closeCalloutEdit = function() {
    editingCalloutId = null;
    const bar = document.getElementById('calloutEditBar');
    if (bar) bar.style.display = 'none';
  };
  window.applyAndViewSketch = function() {
    refreshAll();
    const host = document.getElementById('svgHost');
    if (host && host.scrollIntoView) host.scrollIntoView({ behavior: 'smooth', block: 'start' });
    showToast('Saved & updated Well ' + state.header.well + ' sketch!');
  };

  function dlBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function rasterizeSvgString(svgText, w, h, scale) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }));
      const img = new Image();
      img.onload = () => {
        const cv = document.createElement('canvas');
        cv.width = Math.round(w * scale);
        cv.height = Math.round(h * scale);
        const ctx = cv.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        resolve(cv.toDataURL('image/png'));
      };
      img.onerror = reject;
      img.src = url;
    });
  }

  function rasterizeActiveSvg(scale) {
    const svg = document.getElementById('activeWellboreSvg');
    const vb = svg.getAttribute('viewBox').split(' ').map(Number);
    const text = new XMLSerializer().serializeToString(svg);
    return rasterizeSvgString(text, vb[2], vb[3], scale);
  }

  window.exportSvg = function() {
    const svg = document.getElementById('activeWellboreSvg');
    const text = new XMLSerializer().serializeToString(svg);
    dlBlob(new Blob([text], { type: 'image/svg+xml;charset=utf-8' }), 'Well_' + state.header.well + '_' + viewMode + '.svg');
    showToast('SVG downloaded');
  };

  window.exportPng = async function() {
    const pngUrl = await rasterizeActiveSvg(3);
    const res = await fetch(pngUrl);
    dlBlob(await res.blob(), 'Well_' + state.header.well + '_' + viewMode + '_300DPI.png');
    showToast('HD PNG (300 DPI) downloaded');
  };

  window.exportWordDoc = async function() {
    const c = computeModel();
    const traj = computeTrajectory(c.header.tdMdFt);
    const pngUrl = await rasterizeActiveSvg(2);
    const htmlDoc = '<!DOCTYPE html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><style>' +
      'body{font-family:Calibri,Arial,sans-serif;font-size:10pt;color:#0f172a}h1{color:#0c4a2e;font-size:15pt}h2{color:#0c4a2e;font-size:11.5pt;border-bottom:1.5pt solid #0c4a2e;padding-bottom:2pt}' +
      'table{border-collapse:collapse;width:100%;margin-bottom:12pt}th{background:#0f172a;color:#fff;padding:5pt;border:1px solid #cbd5e1;text-align:left}td{padding:4pt 6pt;border:1px solid #cbd5e1}' +
      '</style></head><body>' +
      '<h1>EL HAMRA OIL COMPANY — WELL ' + esc(c.header.well) + ' COMPLETION REPORT</h1>' +
      '<p><b>Field:</b> ' + esc(c.header.field) + ' &nbsp;|&nbsp; <b>Rig:</b> ' + esc(c.header.rig) + ' &nbsp;|&nbsp; <b>Lift:</b> ' + esc(c.activeLiftType) + ' &nbsp;|&nbsp; <b>TD:</b> ' + c.header.tdMdFt.toLocaleString() + '\' MD / ' + c.header.tdTvdFt.toLocaleString() + '\' TVD</p>' +
      '<p style="text-align:center"><img src="' + pngUrl + '" width="620"/></p>' +
      '<h2>1. Tubing &amp; Artificial Lift String (EOT ' + c.eotFt.toLocaleString() + '\' MD)</h2><table><tr><th>#</th><th>Description</th><th>Jts</th><th>OD</th><th>Len</th><th>Top MD</th></tr>' +
      c.tubing.map(t => '<tr><td>' + esc(t.itemNo) + '</td><td>' + esc(t.description) + '</td><td>' + esc(t.joints) + '</td><td>' + esc(t.maxOd) + '</td><td>' + t.lengthFt + '</td><td>' + t.topDepthFt + '</td></tr>').join('') +
      '</table><h2>2. Casing Architecture</h2><table><tr><th>Size</th><th>Section</th><th>Wt</th><th>Grade</th><th>Shoe MD</th></tr>' +
      c.casings.map(x => '<tr><td>' + esc(x.size) + '</td><td>' + esc(x.sectionLabel) + '</td><td>' + x.weightPpf + '</td><td>' + esc(x.grade) + '</td><td>' + x.shoeDepthFt + '</td></tr>').join('') +
      '</table><h2>3. Perforations</h2><table><tr><th>Zone</th><th>Formation</th><th>From</th><th>To</th><th>Status</th></tr>' +
      c.perforations.map(p => { const pal = perfPalette(p.status); return '<tr style="background:' + pal.light + ';color:' + pal.text + '"><td>' + esc(p.code) + '</td><td>' + esc(p.zone) + '</td><td>' + p.fromFt + '</td><td>' + p.toFt + '</td><td><b>' + esc(pal.badge) + '</b></td></tr>'; }).join('') +
      '</table><h2>4. Deviation Survey (Minimum Curvature)</h2><table><tr><th>MD</th><th>INC</th><th>AZI</th><th>TVD</th><th>N/S</th><th>E/W</th><th>VS</th><th>DLS</th></tr>' +
      traj.stations.map(st => '<tr><td>' + st.mdFt + '</td><td>' + st.incDeg.toFixed(2) + '</td><td>' + st.aziDeg.toFixed(1) + '</td><td>' + st.tvdFt.toFixed(1) + '</td><td>' + st.northFt.toFixed(1) + '</td><td>' + st.eastFt.toFixed(1) + '</td><td>' + st.vsFt.toFixed(1) + '</td><td>' + st.dls.toFixed(2) + '</td></tr>').join('') +
      '</table></body></html>';
    dlBlob(new Blob(['\ufeff', htmlDoc], { type: 'application/msword;charset=utf-8' }), 'Well_' + c.header.well + '_Report.doc');
    showToast('Word (.doc) downloaded');
  };

  // ---- PURE-JS ZERO-DEPENDENCY ZIP BUILDER (CRC32 + STORE) FOR GENUINE .XLSX ----
  const CRC_TABLE = (function() {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function strToUtf8(str) {
    return new TextEncoder().encode(str);
  }

  function dataUrlToUint8(dataUrl) {
    const b64 = dataUrl.split(',')[1];
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function buildZip(entries) {
    const locals = [];
    const centrals = [];
    let offset = 0;
    entries.forEach(ent => {
      const nameBytes = strToUtf8(ent.name);
      const data = typeof ent.data === 'string' ? strToUtf8(ent.data) : ent.data;
      const crc = crc32(data);
      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lh.set(nameBytes, 30);
      locals.push(lh, data);

      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);
      centrals.push(ch);
      offset += lh.length + data.length;
    });
    const cdSize = centrals.reduce((a, b) => a + b.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    const total = offset + cdSize + 22;
    const out = new Uint8Array(total);
    let pos = 0;
    locals.forEach(b => { out.set(b, pos); pos += b.length; });
    centrals.forEach(b => { out.set(b, pos); pos += b.length; });
    out.set(eocd, pos);
    return out;
  }

  function xmlEsc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function colLetter(idx) {
    let s = '', n = idx;
    while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
    return s;
  }

  function xlCellStr(col, row, val, style) {
    return '<c r="' + colLetter(col) + row + '" t="inlineStr" s="' + (style || 0) + '"><is><t>' + xmlEsc(val) + '</t></is></c>';
  }
  function xlCellNum(col, row, val, style) {
    const n = Number(val);
    if (!isFinite(n)) return xlCellStr(col, row, val, style);
    return '<c r="' + colLetter(col) + row + '" s="' + (style || 0) + '"><v>' + n + '</v></c>';
  }
  function xlCellFormula(col, row, formula, cachedVal, style) {
    return '<c r="' + colLetter(col) + row + '" s="' + (style || 0) + '"><f>' + xmlEsc(formula) + '</f><v>' + Number(cachedVal || 0) + '</v></c>';
  }

  function xlCellStrFormula(col, row, formula, cachedStr, style) {
    return '<c r="' + colLetter(col) + row + '" t="str" s="' + (style || 0) + '"><f>' + xmlEsc(formula) + '</f><v>' + xmlEsc(cachedStr || '') + '</v></c>';
  }
  function xlCellFormulaRaw(col, row, formula, cachedVal, style) {
    if (cachedVal === undefined || cachedVal === null || cachedVal === '') {
      return '<c r="' + colLetter(col) + row + '" s="' + (style || 0) + '"><f>' + xmlEsc(formula) + '</f></c>';
    }
    return '<c r="' + colLetter(col) + row + '" s="' + (style || 0) + '"><f>' + xmlEsc(formula) + '</f><v>' + Number(cachedVal) + '</v></c>';
  }

  function buildScatterSerXmlJs(ser, idx) {
    const PT_EMU = 12700;
    const txXml = ser.nameFormula
      ? '<c:tx><c:strRef><c:f>' + xmlEsc(ser.nameFormula) + '</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>' + xmlEsc(ser.nameCached) + '</c:v></c:pt></c:strCache></c:strRef></c:tx>'
      : '<c:tx><c:v>' + xmlEsc(ser.nameCached) + '</c:v></c:tx>';
    const spPrXml = ser.noLine
      ? '<c:spPr><a:ln><a:noFill/></a:ln></c:spPr>'
      : '<c:spPr><a:ln w="' + Math.round((ser.lineWidthPt || 1.5) * PT_EMU) + '" cap="flat"><a:solidFill><a:srgbClr val="' + (ser.lineColorHex || '0F172A') + '"/></a:solidFill>' +
        (ser.lineDash && ser.lineDash !== 'solid' ? '<a:prstDash val="' + ser.lineDash + '"/>' : '') +
        '<a:round/></a:ln></c:spPr>';
    const sym = ser.markerSymbol || 'none';
    const markerXml = sym === 'none'
      ? '<c:marker><c:symbol val="none"/></c:marker>'
      : '<c:marker><c:symbol val="' + sym + '"/><c:size val="' + (ser.markerSize || 5) + '"/><c:spPr><a:solidFill><a:srgbClr val="' + (ser.markerColorHex || ser.lineColorHex || '0F172A') + '"/></a:solidFill><a:ln w="6350"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr></c:marker>';
    let dLblsXml = '';
    if (ser.showSerNameLabel) {
      const sz = Math.round((ser.labelSizePt || 9) * 100);
      const pos = ser.labelPos || 'r';
      const algn = pos === 'ctr' ? 'ctr' : 'l';
      const bgFill = ser.labelTransparentBg ? '<a:noFill/>' : '<a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>';
      const ins = ser.labelTransparentBg ? 'lIns="0" tIns="0" rIns="0" bIns="0"' : 'lIns="25400" tIns="6350" rIns="25400" bIns="6350"';
      dLblsXml = '<c:dLbls><c:spPr>' + bgFill + '<a:ln><a:noFill/></a:ln></c:spPr>' +
        '<c:txPr><a:bodyPr wrap="none" ' + ins + '/><a:lstStyle/>' +
        '<a:p><a:pPr algn="' + algn + '"><a:defRPr sz="' + sz + '" b="1"><a:solidFill><a:srgbClr val="' + (ser.labelColorHex || '0F172A') + '"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>' +
        '<c:dLblPos val="' + pos + '"/>' +
        '<c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/><c:showSerName val="1"/><c:showPercent val="0"/><c:showBubbleSize val="0"/><c:showLeaderLines val="0"/></c:dLbls>';
    }
    const buildCache = (arr) => '<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="' + arr.length + '"/>' +
      arr.map((v, i) => isFinite(v) ? '<c:pt idx="' + i + '"><c:v>' + v + '</c:v></c:pt>' : '').join('') + '</c:numCache>';
    return '<c:ser><c:idx val="' + idx + '"/><c:order val="' + idx + '"/>' + txXml + spPrXml + markerXml + dLblsXml +
      '<c:xVal><c:numRef><c:f>' + xmlEsc(ser.xFormula) + '</c:f>' + buildCache(ser.xCache) + '</c:numRef></c:xVal>' +
      '<c:yVal><c:numRef><c:f>' + xmlEsc(ser.yFormula) + '</c:f>' + buildCache(ser.yCache) + '</c:numRef></c:yVal>' +
      '<c:smooth val="0"/></c:ser>';
  }

  function buildChartAnchorJs(rId, frameId, name, fromCol, fromRow, toCol, toRow) {
    return '<xdr:twoCellAnchor>' +
      '<xdr:from><xdr:col>' + fromCol + '</xdr:col><xdr:colOff>19050</xdr:colOff><xdr:row>' + fromRow + '</xdr:row><xdr:rowOff>19050</xdr:rowOff></xdr:from>' +
      '<xdr:to><xdr:col>' + toCol + '</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>' + toRow + '</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>' +
      '<xdr:graphicFrame macro="">' +
      '<xdr:nvGraphicFramePr><xdr:cNvPr id="' + frameId + '" name="' + xmlEsc(name) + '"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>' +
      '<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>' +
      '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">' +
      '<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="' + rId + '"/>' +
      '</a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>';
  }

  window.exportExcelXlsx = async function() {
    const c = computeModel();
    const traj = computeTrajectory(c.header.tdMdFt);
    const lbl = c.labels || {};
    const maxD = Math.max(c.header.tdMdFt, traj.tdMdFt, c.eotFt, c.header.pbtdFt || 0, ...c.casings.map(x => x.shoeDepthFt), ...(c.openHoles || []).map(x => x.bottomDepthFt), ...c.perforations.map(x => x.toFt), ...c.barriers.map(x => Math.max(x.topDepthFt, x.bottomDepthFt)), 1000);

    const hasLogo = Boolean(LOGO_DATA_URL && LOGO_DATA_URL.indexOf('data:image/') === 0);
    let logoBytes = null;
    if (hasLogo) {
      try { logoBytes = dataUrlToUint8(LOGO_DATA_URL); } catch (e) { logoBytes = null; }
    }

    const rowMap = {};
    const merges = [];
    const setRow = (r, cells, ht) => {
      if (!rowMap[r]) rowMap[r] = { cells: [], ht: ht || 19 };
      if (ht) rowMap[r].ht = Math.max(rowMap[r].ht, ht);
      rowMap[r].cells.push(...cells);
    };
    const fillRowStyle = (r, c1, c2, sIdx) => {
      const arr = [];
      for (let k = c1; k <= c2; k++) arr.push(xlCellStr(k, r, '', sIdx));
      return arr;
    };

    const svStartRow = 4;
    const svFormulaEndRow = Math.max(253, svStartRow + traj.stations.length + 100);
    const compName = String(c.header.company || 'EL HAMRA OIL').replace(/\s+COMPANY$/i, '').toUpperCase();

    // Row 1: Top Dark-Green Bar (A1:L1)
    setRow(1, fillRowStyle(1, 1, 12, 1), 7);
    merges.push('A1:L1');

    // Rows 2-5: 3-Zone Corporate Header
    setRow(2, [
      xlCellStr(1, 2, compName, 2), xlCellStr(2, 2, '', 2), xlCellStr(3, 2, '', 2),
      xlCellStr(4, 2, (c.header.title || 'PROPOSED WELLBORE SKETCH').toUpperCase(), 3),
      ...fillRowStyle(2, 5, 10, 3),
      xlCellStr(11, 2, '', 9), xlCellStr(12, 2, '', 9)
    ], 26);
    merges.push('A2:C3');
    merges.push('D2:J2');
    merges.push('K2:L5');

    setRow(3, [
      xlCellStr(1, 3, '', 2), xlCellStr(2, 3, '', 2), xlCellStr(3, 3, '', 2),
      xlCellStr(4, 3, 'FIELD:', 4), xlCellStr(5, 3, c.header.field || '—', 5), xlCellStr(6, 3, '', 5),
      xlCellStr(7, 3, 'WELL:', 4), xlCellStr(8, 3, c.header.well || '—', 5),
      xlCellStr(9, 3, 'RIG:', 4), xlCellStr(10, 3, c.header.rig || '—', 5),
      xlCellStr(11, 3, '', 9), xlCellStr(12, 3, '', 9)
    ], 18);
    merges.push('E3:F3');

    setRow(4, [
      xlCellStr(1, 4, lbl.departmentSubtitle || 'Petroleum Engineering Department', 6),
      xlCellStr(2, 4, '', 6), xlCellStr(3, 4, '', 6),
      xlCellStr(4, 4, 'DATE:', 4), xlCellStr(5, 4, c.header.date || '—', 5), xlCellStr(6, 4, '', 5),
      xlCellStr(7, 4, 'TD:', 4), xlCellStr(8, 4, c.header.tdMdFt.toLocaleString() + "' / " + Math.round(traj.tdTvdFt || c.header.tdTvdFt).toLocaleString() + "' TVD", 5),
      xlCellStr(9, 4, 'TARGET:', 4), xlCellStr(10, 4, c.header.targetFormation || '—', 5),
      xlCellStr(11, 4, '', 9), xlCellStr(12, 4, '', 9)
    ], 18);
    merges.push('A4:C4');
    merges.push('E4:F4');

    setRow(5, [
      xlCellStr(1, 5, (c.header.field || 'ALAMEIN').toUpperCase() + ' FIELD · ' + (lbl.regionSubtitle || 'WESTERN DESERT'), 7),
      xlCellStr(2, 5, '', 7), xlCellStr(3, 5, '', 7),
      xlCellStr(4, 5, 'LAT: ' + (c.header.latitude || '—') + '   |   LONG: ' + (c.header.longitude || '—'), 7),
      ...fillRowStyle(5, 5, 8, 7),
      xlCellStr(9, 5, 'MAX INC:', 7),
      xlCellFormula(10, 5, "MAX('Deviation Survey'!B" + svStartRow + ':B' + svFormulaEndRow + ')', Number(traj.maxIncDeg.toFixed(1)), 8),
      xlCellStr(11, 5, '', 9), xlCellStr(12, 5, '', 9)
    ], 19);
    merges.push('A5:C5');
    merges.push('D5:H5');

    setRow(6, [], 8);

    const tbgTitleRow = 10;
    const tbgStartRow = 12;
    const tbgEndRow = tbgStartRow + c.tubing.length - 1;
    const eotRow = tbgEndRow + 1;

    setRow(7, [
      xlCellStr(1, 7, lbl.leftPanelTitle || 'WELLBORE SKETCH', 10), xlCellStr(2, 7, '', 10),
      xlCellStr(3, 7, '', 10), xlCellStr(4, 7, '', 10),
      xlCellStr(6, 7, lbl.kpiKbLabel || 'KELLY BUSHING (KB)', 12), xlCellStr(7, 7, '', 12),
      xlCellStr(8, 7, lbl.kpiGlLabel || 'GROUND LEVEL (GL)', 12),
      xlCellStr(9, 7, 'RKB (KB − GL)', 12), xlCellStr(10, 7, '', 12),
      xlCellStr(11, 7, lbl.kpiEotLabel || 'END OF STRING', 12), xlCellStr(12, 7, '', 12)
    ], 19);
    merges.push('A7:D7', 'F7:G7', 'I7:J7', 'K7:L7');

    // Live RKB formula I8 = MAX(0,F8-H8) (KB - GL) -> auto-updates O.R.K.B., Depths, EOT & live chart!
    const rkbCalcVal = Number(Math.max(0, (Number(c.header.kbFt) || 0) - (Number(c.header.glFt) || 0)).toFixed(2));
    setRow(8, [
      xlCellNum(6, 8, c.header.kbFt, 13), xlCellStr(7, 8, '', 13),
      xlCellNum(8, 8, c.header.glFt, 13),
      xlCellFormula(9, 8, 'MAX(0,F8-H8)', rkbCalcVal, 13), xlCellStr(10, 8, '', 13),
      xlCellFormula(11, 8, 'L' + eotRow, c.eotFt, 14), xlCellStr(12, 8, '', 14)
    ], 24);
    merges.push('F8:G8', 'I8:J8', 'K8:L8');

    setRow(9, [], 8);

    // 1. Tubing & Artificial Lift String (Columns F..L)
    let r = tbgTitleRow;
    setRow(r, [xlCellStr(6, r, (lbl.tubingTableTitle || '1. Tubing & Artificial Lift String') + ' (' + c.activeLiftType + ')', 15)], 20);
    merges.push('F' + r + ':L' + r);
    r++;
    setRow(r, [
      xlCellStr(6, r, 'Item', 16), xlCellStr(7, r, 'Jts', 16), xlCellStr(8, r, 'Component Description', 16),
      xlCellStr(9, r, 'Min ID', 16), xlCellStr(10, r, 'Max OD', 16), xlCellStr(11, r, 'Len (ft)', 16),
      xlCellStr(12, r, 'Top (MD)', 16)
    ], 21);
    r++;
    const espExcelRows = [];
    const altPumpExcelRows = [];
    const chartTbgRows = [];
    c.tubing.forEach((t, idx) => {
      const isPsn = t.kind === 'psn';
      const isLift = t.kind === 'esp' || t.kind === 'srp' || t.kind === 'pcp';
      const badgeS = t.kind === 'datum' || t.kind === 'hanger' ? 25 : isPsn ? 27 : isLift ? 28 : 26;
      const txtS = isPsn ? 29 : isLift ? 31 : 20;
      const numS = isPsn ? 30 : isLift ? 32 : 22;
      const desc = t.kind === 'ssd' ? t.description + ' [' + (t.valveState === 'open' ? 'OPEN' : 'SHUT') + ']' : t.description;
      const jtsNum = parseFloat(t.joints);
      const hasNumJts = isFinite(jtsNum) && jtsNum > 0;
      const jtsCell = (t.joints === '—' || !hasNumJts)
        ? xlCellStr(7, r, t.joints, isPsn ? 52 : isLift ? 53 : 21)
        : xlCellNum(7, r, jtsNum, isPsn ? 52 : isLift ? 53 : 21);
      let lenCell;
      if (idx === 0 && t.kind === 'datum') {
        lenCell = xlCellFormula(11, r, 'I8', t.lengthFt, numS);
      } else if (t.kind === 'tubing' && hasNumJts) {
        const ratio = t.lengthFt / jtsNum;
        const avgJt = (t.avgJtLenFt && Number(t.avgJtLenFt) > 0) ? Number(t.avgJtLenFt) : (ratio >= 20 && ratio <= 45 ? Number(ratio.toFixed(4)) : 31);
        lenCell = xlCellFormula(11, r, 'ROUND(G' + r + '*' + avgJt + ',2)', t.lengthFt, numS);
      } else {
        lenCell = xlCellNum(11, r, t.lengthFt, numS);
      }
      const topCell = idx === 0 ? xlCellNum(12, r, 0, numS) : xlCellFormula(12, r, 'L' + (r - 1) + '+K' + (r - 1), t.topDepthFt, numS);
      if (t.kind === 'esp') espExcelRows.push({ row: r, style: numS });
      if (t.kind === 'srp' || t.kind === 'pcp') altPumpExcelRows.push({ row: r, style: numS });
      chartTbgRows.push({ id: t.id, row: r, kind: t.kind, description: desc, joints: t.joints, maxOd: t.maxOd || '—', lengthFt: t.lengthFt, topDepthFt: t.topDepthFt, bottomDepthFt: t.bottomDepthFt, colorHex: t.colorHex || '0284C7', seatedPsnId: t.seatedPsnId, srpSeatMode: t.srpSeatMode });
      setRow(r, [
        xlCellStr(6, r, t.itemNo, badgeS),
        jtsCell,
        xlCellStr(8, r, desc, txtS),
        xlCellStr(9, r, t.minId, numS),
        xlCellStr(10, r, t.maxOd, numS),
        lenCell,
        topCell
      ], 22);
      r++;
    });
    setRow(r, [
      xlCellStr(6, r, '', 33), xlCellStr(7, r, '', 33),
      xlCellStr(8, r, lbl.eotFooterLabel || lbl.tubingEotRowLabel || 'End of String', 33),
      xlCellStr(9, r, '', 33), xlCellStr(10, r, '', 33),
      xlCellFormula(11, r, 'SUM(K' + tbgStartRow + ':K' + tbgEndRow + ')', c.eotFt, 33),
      xlCellFormula(12, r, 'K' + r, c.eotFt, 34)
    ], 21);
    merges.push('H' + r + ':J' + r);
    r += 2;

    // 2. Casing Architecture
    const chartCsgRows = [];
    setRow(r, [xlCellStr(6, r, lbl.casingTableTitle || '2. Casing Architecture', 15)], 20);
    merges.push('F' + r + ':L' + r);
    r++;
    setRow(r, [
      xlCellStr(6, r, 'Size (in)', 17), xlCellStr(7, r, 'Wt (ppf)', 17), xlCellStr(8, r, 'Casing Section', 17),
      xlCellStr(9, r, 'Grade', 17), xlCellStr(10, r, 'Shoe (MD)', 17), xlCellStr(11, r, 'Top', 17),
      xlCellStr(12, r, 'Drift ID', 17)
    ], 21);
    r++;
    c.casings.forEach((csg, idx) => {
      const szBadge = idx === c.casings.length - 1 ? 26 : 25;
      const run = getCsgRunInfo(csg);
      chartCsgRows.push({ row: r, size: csg.size, weightPpf: csg.weightPpf, grade: csg.grade, top: run.displayTop, isLiner: run.isLiner, topDepthFt: run.topDepthFt, shoeDepthFt: csg.shoeDepthFt, colorHex: csg.colorHex || '1E293B' });
      setRow(r, [
        xlCellStr(6, r, csg.size, szBadge),
        xlCellNum(7, r, csg.weightPpf, 21),
        xlCellStr(8, r, csg.sectionLabel, 20),
        xlCellStr(9, r, csg.grade, 21),
        xlCellNum(10, r, csg.shoeDepthFt, 22),
        xlCellStr(11, r, run.displayTop, 21),
        xlCellStr(12, r, csg.driftIdIn || '—', 22)
      ], 19);
      r++;
    });
    r += 1;

    // 3. Perforation Intervals
    const chartPerfRows = [];
    setRow(r, [xlCellStr(6, r, lbl.perfTableTitle || '3. Perforation Intervals', 15)], 20);
    merges.push('F' + r + ':L' + r);
    r++;
    setRow(r, [
      xlCellStr(6, r, 'ID', 18), xlCellStr(7, r, 'Zone', 18), xlCellStr(8, r, 'Formation / Interval', 18),
      xlCellStr(9, r, 'From (MD)', 18), xlCellStr(10, r, 'To (MD)', 18), xlCellStr(11, r, 'Net (ft)', 18),
      xlCellStr(12, r, 'Status', 18)
    ], 21);
    r++;
    c.perforations.forEach(p => {
      const isGray = p.status === 'Isolated' || p.status === 'Cemented';
      const isAmb = p.status === 'Proposed';
      const ls = isGray ? 38 : isAmb ? 40 : 36;
      const rs = isGray ? 39 : isAmb ? 41 : 37;
      const glyph = p.status === 'Producing' ? 'Producing' : p.status === 'Isolated' ? 'Isolated' : p.status === 'Cemented' ? 'Cemented' : 'Proposed';
      const pHex = isGray ? '64748B' : isAmb ? 'D97706' : '15803D';
      chartPerfRows.push({ row: r, code: p.code, zone: p.zone, fromFt: p.fromFt, toFt: p.toFt, status: p.status, colorHex: pHex });
      setRow(r, [
        xlCellStr(6, r, p.code, isGray ? 25 : isAmb ? 27 : 18),
        xlCellStr(7, r, 'Zone ' + p.code, ls),
        xlCellStr(8, r, p.zone, ls),
        xlCellNum(9, r, p.fromFt, rs),
        xlCellNum(10, r, p.toFt, rs),
        xlCellFormula(11, r, 'J' + r + '-I' + r, p.intervalFt, rs),
        xlCellStr(12, r, glyph, ls)
      ], 20);
      r++;
    });
    r += 1;

    // 4. Plugs (Cement / Bridge Plugs)
    const chartBarRows = [];
    if (c.barriers.length > 0) {
      setRow(r, [xlCellStr(6, r, lbl.barrierTableTitle || '4. Plugs (Cement / Bridge Plugs)', 15)], 20);
      merges.push('F' + r + ':L' + r);
      r++;
      setRow(r, [
        xlCellStr(6, r, 'Type', 19), xlCellStr(7, r, '', 19), xlCellStr(8, r, 'Barrier / Plug Description', 19),
        xlCellStr(9, r, 'Top (MD)', 19), xlCellStr(10, r, 'Bottom (MD)', 19),
        xlCellStr(11, r, 'Engineering Notes', 19), xlCellStr(12, r, '', 19)
      ], 21);
      merges.push('F' + r + ':G' + r, 'K' + r + ':L' + r);
      r++;
      c.barriers.forEach(b => {
        const hasBot = b.bottomDepthFt > b.topDepthFt;
        chartBarRows.push({ row: r, label: b.label, topDepthFt: b.topDepthFt, bottomDepthFt: hasBot ? b.bottomDepthFt : 0, colorHex: b.colorHex || '475569' });
        setRow(r, [
          xlCellStr(6, r, b.kind === 'cement_plug' ? 'CMT PLUG' : b.kind.replace('_', ' ').toUpperCase(), 25),
          xlCellStr(7, r, '', 25),
          xlCellStr(8, r, b.label, 23),
          xlCellNum(9, r, b.topDepthFt, 22),
          hasBot ? xlCellNum(10, r, b.bottomDepthFt, 22) : xlCellStr(10, r, '', 21),
          xlCellStr(11, r, b.notes || '—', 20), xlCellStr(12, r, '', 20)
        ], 19);
        merges.push('F' + r + ':G' + r, 'K' + r + ':L' + r);
        r++;
      });
      r += 1;
    }

    // 5. Pump Specifications Executive Table (Linked live to Table 1 Pump Row!)
    if (c.pumpSpecs && c.pumpSpecs.enabled && c.pumpSpecs.rows.length > 0) {
      const showXlRodQty = c.pumpSpecsLiftMode === 'srp' || c.pumpSpecsLiftMode === 'pcp' || c.pumpSpecs.rows.some(pr => (pr.qty && pr.qty > 1) || pr.unitLengthFt);
      setRow(r, [
        xlCellStr(6, r, c.pumpSpecs.title, 16), ...fillRowStyle(r, 7, 10, 16),
        xlCellStr(11, r, c.pumpSpecs.sideNote || 'QCI Penetrator', 42), xlCellStr(12, r, '', 42)
      ], 23);
      merges.push('F' + r + ':J' + r, 'K' + r + ':L' + r);
      r++;
      if (showXlRodQty) {
        setRow(r, [
          xlCellStr(6, r, 'Item', 17),
          xlCellStr(7, r, 'Component Specification (Top to Bottom)', 17), xlCellStr(8, r, '', 17),
          xlCellStr(9, r, 'Qty (# Rods)', 17), xlCellStr(10, r, 'Std Len (ft)', 17),
          xlCellStr(11, r, 'Length (ft)', 17), xlCellStr(12, r, 'Status', 17)
        ], 20);
        merges.push('G' + r + ':H' + r);
      } else {
        setRow(r, [
          xlCellStr(6, r, 'Item', 17),
          xlCellStr(7, r, 'Component Specification (Top to Bottom)', 17), ...fillRowStyle(r, 8, 10, 17),
          xlCellStr(11, r, 'Length (ft)', 17), xlCellStr(12, r, 'Status', 17)
        ], 20);
        merges.push('G' + r + ':J' + r);
      }
      r++;
      const psStart = r;
      const xlRodRows = [];
      let xlRodSum = 0;
      c.pumpSpecs.rows.forEach((pr, idx) => {
        const isHl = Boolean(pr.highlightHex);
        const ts = isHl ? 43 : 20;
        const ns = isHl ? 44 : 24;
        if (showXlRodQty) {
          const isRod = isRodRowQuick(pr);
          const sLen = (pr.unitLengthFt && pr.unitLengthFt > 0) ? pr.unitLengthFt : inferStdLenQuick(pr.item, pr.lengthFt);
          const q = (pr.qty && pr.qty > 0) ? pr.qty : (isRod && sLen > 0 && pr.lengthFt > 0 ? Math.max(1, Math.round(pr.lengthFt / sLen)) : 1);
          if (isRod) { xlRodRows.push(r); xlRodSum += q; }
          setRow(r, [
            xlCellNum(6, r, idx + 1, isHl ? 43 : 21),
            xlCellStr(7, r, pr.item, ts), xlCellStr(8, r, '', ts),
            xlCellNum(9, r, q, isHl ? 44 : 21),
            xlCellNum(10, r, sLen, isHl ? 44 : 21),
            xlCellFormula(11, r, 'I' + r + '*J' + r, Number((q * sLen).toFixed(2)), ns),
            xlCellStr(12, r, pr.tag || '—', isHl ? 43 : 21)
          ], 18.5);
          merges.push('G' + r + ':H' + r);
        } else {
          setRow(r, [
            xlCellNum(6, r, idx + 1, isHl ? 43 : 21),
            xlCellStr(7, r, pr.item, ts), ...fillRowStyle(r, 8, 10, ts),
            xlCellNum(11, r, Number(pr.lengthFt || 0), ns),
            xlCellStr(12, r, pr.tag || '—', isHl ? 43 : 21)
          ], 18.5);
          merges.push('G' + r + ':J' + r);
        }
        r++;
      });
      const psEnd = r - 1;
      const psTotalRowNum = r;
      if (showXlRodQty) {
        setRow(r, [
          xlCellStr(6, r, '', 33),
          xlCellStr(7, r, 'Total Pump Assembly Length', 33), xlCellStr(8, r, '', 33),
          xlRodRows.length > 0 ? xlCellFormula(9, r, xlRodRows.map(rr => 'I' + rr).join('+'), xlRodSum, 35) : xlCellStr(9, r, '—', 33),
          xlCellStr(10, r, 'Qty × Std', 33),
          xlCellFormula(11, r, 'SUM(K' + psStart + ':K' + psEnd + ')', c.pumpSpecsTotalFt, 35),
          xlCellStr(12, r, '', 33)
        ], 24);
        merges.push('G' + r + ':H' + r);
      } else {
        setRow(r, [
          xlCellStr(6, r, '', 33),
          xlCellStr(7, r, 'Total Pump Assembly Length', 33), ...fillRowStyle(r, 8, 10, 33),
          xlCellFormula(11, r, 'SUM(K' + psStart + ':K' + psEnd + ')', c.pumpSpecsTotalFt, 35),
          xlCellStr(12, r, '', 33)
        ], 24);
        merges.push('G' + r + ':J' + r);
      }
      const targetPumpRows = c.pumpSpecsLiftMode === 'esp' ? espExcelRows : c.pumpSpecsLiftMode === 'pcp' ? altPumpExcelRows : [];
      targetPumpRows.forEach(er => {
        if (rowMap[er.row] && rowMap[er.row].cells && rowMap[er.row].cells.length >= 6) {
          rowMap[er.row].cells[5] = xlCellFormula(11, er.row, 'K' + psTotalRowNum, c.pumpSpecsTotalFt, 24);
        }
      });
      r += 2;
    }

    const frameBottomRow = Math.max(r, 40);
    for (let rr = 8; rr <= frameBottomRow; rr++) {
      if (!rowMap[rr]) rowMap[rr] = { cells: [], ht: 19 };
    }
    const footerRow = frameBottomRow + 2;
    setRow(footerRow, [
      xlCellStr(1, footerRow, (c.header.company || 'EL HAMRA OIL COMPANY').toUpperCase() + ' · ' + (c.header.field || '').toUpperCase() + ' FIELD · WELL ' + c.header.well + ' · RIG ' + c.header.rig, 50),
      ...fillRowStyle(footerRow, 2, 12, 50)
    ], 20);
    merges.push('A' + footerRow + ':L' + footerRow);

    const sortedRowNums = Object.keys(rowMap).map(Number).sort((a, b) => a - b);
    const rowsXml = sortedRowNums.map(rn => {
      const rm = rowMap[rn];
      return '<row r="' + rn + '" ht="' + rm.ht + '" customHeight="1">' + rm.cells.join('') + '</row>';
    });

    const sheet1Xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
      '<sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="19"/>' +
      '<cols>' +
      '<col min="1" max="1" width="18" customWidth="1"/>' +
      '<col min="2" max="2" width="20" customWidth="1"/>' +
      '<col min="3" max="3" width="27" customWidth="1"/>' +
      '<col min="4" max="4" width="30" customWidth="1"/>' +
      '<col min="5" max="5" width="2.5" customWidth="1"/>' +
      '<col min="6" max="6" width="12.5" customWidth="1"/>' +
      '<col min="7" max="7" width="12.5" customWidth="1"/>' +
      '<col min="8" max="8" width="46" customWidth="1"/>' +
      '<col min="9" max="9" width="14.5" customWidth="1"/>' +
      '<col min="10" max="10" width="15" customWidth="1"/>' +
      '<col min="11" max="11" width="16.5" customWidth="1"/>' +
      '<col min="12" max="12" width="18.5" customWidth="1"/>' +
      '</cols>' +
      '<sheetData>' + rowsXml.join('') + '</sheetData>' +
      '<mergeCells count="' + merges.length + '">' + merges.map(m => '<mergeCell ref="' + m + '"/>').join('') + '</mergeCells>' +
      '<pageMargins left="0.25" right="0.25" top="0.25" bottom="0.25" header="0.1" footer="0.1"/>' +
      '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="1"/>' +
      '<drawing r:id="rId1"/>' +
      '</worksheet>';

    // =========================================================================
    // SHEET 2: FULL UNLIMITED DEVIATION SURVEY (250+ LIVE MINIMUM CURVATURE ROWS!)
    // =========================================================================
    const svRows = [];
    svRows.push('<row r="1" ht="26" customHeight="1">' + xlCellStr(1, 1, 'WELL ' + c.header.well + ' — DIRECTIONAL DEVIATION SURVEY (MINIMUM CURVATURE · PASTE UNLIMITED STATIONS BELOW)', 18) + '</row>');
    svRows.push('<row r="2" ht="21" customHeight="1">' + [
      xlCellStr(1, 2, 'VS Azimuth (°):', 4),
      xlCellNum(2, 2, Number(traj.vsAzimuthDeg.toFixed(2)), 24),
      xlCellStr(4, 2, 'Stations:', 4),
      xlCellFormula(5, 2, 'COUNT(A' + svStartRow + ':A' + svFormulaEndRow + ')', traj.stations.length, 22),
      xlCellStr(6, 2, 'Max Inc:', 4),
      xlCellFormula(7, 2, 'MAX(B' + svStartRow + ':B' + svFormulaEndRow + ')', Number(traj.maxIncDeg.toFixed(2)), 8),
      xlCellStr(8, 2, 'TD MD:', 4),
      xlCellFormula(9, 2, 'MAX(A' + svStartRow + ':A' + svFormulaEndRow + ')', Math.round(traj.tdMdFt), 22)
    ].join('') + '</row>');
    svRows.push('<row r="3" ht="21" customHeight="1">' + [
      xlCellStr(1, 3, 'MD (ft)', 16), xlCellStr(2, 3, 'INC (deg)', 16), xlCellStr(3, 3, 'AZI (deg)', 16),
      xlCellStr(4, 3, 'TVD (ft)', 16), xlCellStr(5, 3, 'North (ft)', 16), xlCellStr(6, 3, 'East (ft)', 16),
      xlCellStr(7, 3, 'VS (ft)', 16), xlCellStr(8, 3, 'DLS (°/100\')', 16),
      xlCellStr(9, 3, 'Closure Dist', 16), xlCellStr(10, 3, 'Closure Azi', 16)
    ].join('') + '</row>');
    for (let rr = svStartRow; rr <= svFormulaEndRow; rr++) {
      const idx = rr - svStartRow;
      const st = traj.stations[idx];
      const cells = [];
      if (st) {
        cells.push(
          xlCellNum(1, rr, st.mdFt, 22),
          xlCellNum(2, rr, Number(st.incDeg.toFixed(2)), 24),
          xlCellNum(3, rr, Number(st.aziDeg.toFixed(2)), 24)
        );
      }
      if (rr === svStartRow) {
        cells.push(
          xlCellFormulaRaw(4, rr, 'IF(A' + rr + '="","",A' + rr + '*COS(RADIANS(B' + rr + ')))', st ? Number(st.tvdFt.toFixed(2)) : undefined, 24),
          xlCellFormulaRaw(5, rr, 'IF(A' + rr + '="","",0)', st ? Number(st.northFt.toFixed(2)) : undefined, 24),
          xlCellFormulaRaw(6, rr, 'IF(A' + rr + '="","",0)', st ? Number(st.eastFt.toFixed(2)) : undefined, 24),
          xlCellFormulaRaw(7, rr, 'IF(A' + rr + '="","",E' + rr + '*COS(RADIANS($B$2))+F' + rr + '*SIN(RADIANS($B$2)))', st ? Number(st.vsFt.toFixed(2)) : undefined, 24),
          xlCellFormulaRaw(8, rr, 'IF(A' + rr + '="","",0)', st ? Number(st.dls.toFixed(2)) : undefined, 24),
          xlCellFormulaRaw(9, rr, 'IF(A' + rr + '="","",SQRT(E' + rr + '^2+F' + rr + '^2))', st ? Number(Math.hypot(st.northFt, st.eastFt).toFixed(2)) : undefined, 24),
          xlCellFormulaRaw(10, rr, 'IF(A' + rr + '="","",0)', st ? 0 : undefined, 24)
        );
      } else {
        const p = rr - 1;
        const dlRad = 'RADIANS(H' + rr + '*(A' + rr + '-A' + p + ')/100)';
        const rf = 'IF(H' + rr + '*(A' + rr + '-A' + p + ')/100<0.01,1,(2/' + dlRad + ')*TAN(' + dlRad + '/2))';
        const dlsF = 'IF(OR(A' + rr + '="",A' + rr + '<=A' + p + '),"",DEGREES(ACOS(MAX(-1,MIN(1,COS(RADIANS(B' + rr + '-B' + p + '))-SIN(RADIANS(B' + p + '))*SIN(RADIANS(B' + rr + '))*(1-COS(RADIANS(C' + rr + '-C' + p + ')))))))*100/(A' + rr + '-A' + p + '))';
        const clD = st ? Number(Math.hypot(st.northFt, st.eastFt).toFixed(2)) : undefined;
        const clA = st && clD > 0.01 ? Number((((Math.atan2(st.eastFt, st.northFt) * 180 / Math.PI) + 360) % 360).toFixed(1)) : (st ? 0 : undefined);
        cells.push(
          xlCellFormulaRaw(4, rr, 'IF(A' + rr + '="","",D' + p + '+((A' + rr + '-A' + p + ')/2)*(COS(RADIANS(B' + p + '))+COS(RADIANS(B' + rr + ')))*' + rf + ')', st ? Number(st.tvdFt.toFixed(2)) : undefined, 24),
          xlCellFormulaRaw(5, rr, 'IF(A' + rr + '="","",E' + p + '+((A' + rr + '-A' + p + ')/2)*(SIN(RADIANS(B' + p + '))*COS(RADIANS(C' + p + '))+SIN(RADIANS(B' + rr + '))*COS(RADIANS(C' + rr + ')))*' + rf + ')', st ? Number(st.northFt.toFixed(2)) : undefined, 24),
          xlCellFormulaRaw(6, rr, 'IF(A' + rr + '="","",F' + p + '+((A' + rr + '-A' + p + ')/2)*(SIN(RADIANS(B' + p + '))*SIN(RADIANS(C' + p + '))+SIN(RADIANS(B' + rr + '))*SIN(RADIANS(C' + rr + ')))*' + rf + ')', st ? Number(st.eastFt.toFixed(2)) : undefined, 24),
          xlCellFormulaRaw(7, rr, 'IF(A' + rr + '="","",E' + rr + '*COS(RADIANS($B$2))+F' + rr + '*SIN(RADIANS($B$2)))', st ? Number(st.vsFt.toFixed(2)) : undefined, 24),
          xlCellFormulaRaw(8, rr, dlsF, st ? Number(st.dls.toFixed(2)) : undefined, 24),
          xlCellFormulaRaw(9, rr, 'IF(A' + rr + '="","",SQRT(E' + rr + '^2+F' + rr + '^2))', clD, 24),
          xlCellFormulaRaw(10, rr, 'IF(A' + rr + '="","",IF(I' + rr + '<0.01,0,MOD(DEGREES(ATAN2(E' + rr + ',F' + rr + ')),360)))', clA, 24)
        );
      }
      svRows.push('<row r="' + rr + '" ht="18.5" customHeight="1">' + cells.join('') + '</row>');
    }
    const sheet2Xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetFormatPr defaultRowHeight="18.5"/>' +
      '<cols><col min="1" max="10" width="13.5" customWidth="1"/></cols>' +
      '<sheetData>' + svRows.join('') + '</sheetData>' +
      '<mergeCells count="1"><mergeCell ref="A1:J1"/></mergeCells>' +
      '</worksheet>';

    // =========================================================================
    // SHEET 4 (HIDDEN): 'SketchData' + LIVE NATIVE EXCEL CHARTS (1, 2, 3)
    // =========================================================================
    const S1 = "'Proposed Wellbore Sketch'";
    const S2 = "'Deviation Survey'";
    const SD = "'SketchData'";
    const sdRowMap = {};
    const sdSet = (rn, col, cellXml) => {
      if (!sdRowMap[rn]) sdRowMap[rn] = {};
      sdRowMap[rn][col] = cellXml;
    };
    const maxTerms = [String(Math.max(500, Math.round(c.header.tdMdFt))), S1 + '!L' + eotRow, 'MAX(' + S2 + '!A' + svStartRow + ':A' + svFormulaEndRow + ')'];
    if (chartCsgRows.length) maxTerms.push('MAX(' + S1 + '!J' + chartCsgRows[0].row + ':J' + chartCsgRows[chartCsgRows.length - 1].row + ')');
    if (chartPerfRows.length) maxTerms.push('MAX(' + S1 + '!J' + chartPerfRows[0].row + ':J' + chartPerfRows[chartPerfRows.length - 1].row + ')');
    if (chartBarRows.length) maxTerms.push('MAX(' + S1 + '!I' + chartBarRows[0].row + ':J' + chartBarRows[chartBarRows.length - 1].row + ')');

    sdSet(1, 1, xlCellStr(1, 1, 'Param', 0));
    sdSet(1, 2, xlCellStr(2, 1, 'Value', 0));
    sdSet(1, 3, xlCellStr(3, 1, 'Label', 0));
    sdSet(1, 5, xlCellStr(5, 1, 'Dev_VS', 0));
    sdSet(1, 6, xlCellStr(6, 1, 'Dev_TVD', 0));
    sdSet(1, 7, xlCellStr(7, 1, 'Dev_East', 0));
    sdSet(1, 8, xlCellStr(8, 1, 'Dev_North', 0));

    sdSet(2, 1, xlCellStr(1, 2, 'MaxDepth', 0));
    sdSet(2, 2, xlCellFormula(2, 2, 'MAX(' + maxTerms.join(',') + ')', maxD, 0));
    sdSet(3, 1, xlCellStr(1, 3, 'TD_MD', 0));
    sdSet(3, 2, xlCellFormula(2, 3, 'MAX(' + Math.round(c.header.tdMdFt) + ',MAX(' + S2 + '!A' + svStartRow + ':A' + svFormulaEndRow + '))', Math.max(c.header.tdMdFt, traj.tdMdFt), 0));
    sdSet(4, 1, xlCellStr(1, 4, 'RKB', 0));
    sdSet(4, 2, xlCellFormula(2, 4, S1 + '!I8', c.header.rkbFt, 0));
    sdSet(5, 1, xlCellStr(1, 5, 'EOT', 0));
    sdSet(5, 2, xlCellFormula(2, 5, S1 + '!L' + eotRow, c.eotFt, 0));

    const sortedCsgMap = [...chartCsgRows].sort((a, b) => a.shoeDepthFt - b.shoeDepthFt);
    const prodCsgRef = sortedCsgMap[sortedCsgMap.length - 1] || null;
    sdSet(6, 1, xlCellStr(1, 6, 'ProdShoe', 0));
    sdSet(6, 2, prodCsgRef ? xlCellFormula(2, 6, S1 + '!J' + prodCsgRef.row, prodCsgRef.shoeDepthFt, 0) : xlCellNum(2, 6, 0, 0));
    sdSet(7, 1, xlCellStr(1, 7, 'TD_TVD', 0));
    sdSet(7, 2, xlCellFormula(2, 7, 'MAX(' + Math.round(c.header.tdTvdFt) + ',MAX(' + S2 + '!D' + svStartRow + ':D' + svFormulaEndRow + '))', Math.round(Math.max(c.header.tdTvdFt, traj.tdTvdFt)), 0));

    // Exact round axis bounds shared by BOTH the calibrated 1200x2100 Canvas background PNG and Excel Chart 1!
    const X_MIN = -42, X_MAX = 265;
    let niceStep = 1000;
    if (maxD <= 2000) niceStep = 250;
    else if (maxD <= 4500) niceStep = 500;
    else if (maxD <= 13000) niceStep = 1000;
    else niceStep = 2000;
    const yMinFixed = -niceStep;
    const yMaxFixed = Math.ceil((maxD * 1.035) / niceStep) * niceStep;

    const csgCnt = sortedCsgMap.length;
    const csgHws = sortedCsgMap.map((_, idx) => csgCnt <= 1 ? 18 : Math.round(28 - (idx / (csgCnt - 1)) * 11));
    const prodHw = csgHws[csgHws.length - 1] || 17;
    const prodShoeV = prodCsgRef ? prodCsgRef.shoeDepthFt : 0;
    const excelOhSections = (c.openHoles || [])
      .filter(oh => oh.bottomDepthFt > oh.topDepthFt)
      .map(oh => ({ oh, hw: computeOhHwJs(oh.size, sortedCsgMap, csgHws, oh.topDepthFt, oh.bottomDepthFt) }));
    const ohHw = excelOhSections.length > 0
      ? excelOhSections[excelOhSections.length - 1].hw
      : computeOhHwJs(c.header.openHoleSizeIn || '8 1/2"', sortedCsgMap, csgHws, prodShoeV, maxD);

    // Render publication-grade static wellbore background (Christmas Tree, cement hatch, shaded casings + shoes,
    // masonry brick Open Hole(s) scaled to true diameter, green perf arrowheads + Zone A/B tags, cross-hatched PBTD plug)
    let bgPngBytes = null;
    try {
      const bgCanvas = document.createElement('canvas');
      bgCanvas.width = 1200; bgCanvas.height = 2100;
      const ctx = bgCanvas.getContext('2d');
      if (ctx) {
        const BW = 1200, BH = 2100;
        const mapX = (x) => ((x - X_MIN) / (X_MAX - X_MIN)) * BW;
        const mapY = (y) => ((y - yMinFixed) / (yMaxFixed - yMinFixed)) * BH;
        const cx = mapX(0), y0 = mapY(0);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, BW, BH);

        // Subtle horizontal depth gridlines matching Excel majorUnit
        ctx.save();
        ctx.strokeStyle = '#E2E8F0'; ctx.lineWidth = 1.2; ctx.setLineDash([4, 5]);
        for (let d = 0; d <= yMaxFixed; d += niceStep) {
          const py = mapY(d); ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(BW, py); ctx.stroke();
        }
        ctx.restore();

        const drawCementStrip = (xL, w, yT, yB) => {
          if (yB <= yT + 1 || w <= 1) return;
          ctx.save(); ctx.beginPath(); ctx.rect(xL, yT, w, yB - yT); ctx.clip();
          ctx.fillStyle = '#F1F5F9'; ctx.fillRect(xL, yT, w, yB - yT);
          ctx.strokeStyle = '#94A3B8'; ctx.lineWidth = 1.25;
          for (let yy = yT - w * 2; yy < yB + w * 2; yy += 10) {
            ctx.beginPath(); ctx.moveTo(xL - 2, yy); ctx.lineTo(xL + w + 2, yy + w * 1.15); ctx.stroke();
          }
          ctx.restore();
          ctx.strokeStyle = '#CBD5E1'; ctx.lineWidth = 1; ctx.strokeRect(xL, yT, w, yB - yT);
        };
        const drawBrickFormation = (xL, w, yT, yB) => {
          if (yB <= yT + 2) return;
          ctx.save(); ctx.beginPath(); ctx.rect(xL, yT, w, yB - yT); ctx.clip();
          ctx.fillStyle = '#F8FAFC'; ctx.fillRect(xL, yT, w, yB - yT);
          ctx.strokeStyle = '#94A3B8'; ctx.lineWidth = 1.1;
          let ri = 0;
          for (let yy = yT; yy <= yB; yy += 14) {
            ctx.beginPath(); ctx.moveTo(xL, yy); ctx.lineTo(xL + w, yy); ctx.stroke();
            const off = ri % 2 === 0 ? w * 0.45 : w * 0.22;
            ctx.beginPath(); ctx.moveTo(xL + off, yy); ctx.lineTo(xL + off, yy + 14); ctx.stroke();
            if (ri % 2 === 1) { ctx.beginPath(); ctx.moveTo(xL + w * 0.72, yy); ctx.lineTo(xL + w * 0.72, yy + 14); ctx.stroke(); }
            ri++;
          }
          ctx.restore();
        };

        excelOhSections.forEach((sec, secIdx) => {
          const yT = mapY(sec.oh.topDepthFt), yB = mapY(sec.oh.bottomDepthFt);
          if (yB <= yT + 4) return;
          const ohXL = mapX(-sec.hw), ohXR = mapX(sec.hw), rockW = mapX(sec.hw + 10.5) - ohXR;
          drawBrickFormation(ohXL - rockW, rockW, yT, yB);
          drawBrickFormation(ohXR, rockW, yT, yB);
          ctx.fillStyle = '#FFFFFF'; ctx.fillRect(ohXL, yT, ohXR - ohXL, yB - yT);
          ctx.strokeStyle = '#475569'; ctx.lineWidth = 2.6;
          [[-1, ohXL], [1, ohXR]].forEach(([dir, xB]) => {
            ctx.beginPath(); ctx.moveTo(xB, yT);
            const segs = Math.max(8, Math.round((yB - yT) / 22));
            for (let si = 1; si <= segs; si++) {
              const yy = yT + ((yB - yT) * si) / segs;
              ctx.lineTo(xB + (si === segs ? 0 : Math.sin(si * 2.1 + dir + secIdx) * 2.4), yy);
            }
            ctx.stroke();
          });
          if (secIdx > 0) {
            const prev = excelOhSections[secIdx - 1];
            const prevYB = mapY(prev.oh.bottomDepthFt);
            if (Math.abs(prev.hw - sec.hw) > 0.6 && Math.abs(yT - prevYB) < 12) {
              const maxX = Math.max(prev.hw, sec.hw), minX = Math.min(prev.hw, sec.hw);
              ctx.beginPath();
              ctx.moveTo(mapX(-maxX), yT); ctx.lineTo(mapX(-minX), yT);
              ctx.moveTo(mapX(minX), yT); ctx.lineTo(mapX(maxX), yT);
              ctx.stroke();
            }
          }
          if (yB - yT > 65) {
            const cleanSz = sec.oh.size.trim().endsWith('"') ? sec.oh.size.trim() : (sec.oh.size.trim() + '"');
            const midOh = (yT + yB) / 2;
            ctx.save(); ctx.fillStyle = '#334155'; ctx.font = (sec.hw < 14 ? 'bold 17px Consolas, monospace' : 'bold 21px Consolas, monospace'); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(cleanSz, cx, midOh - 12); ctx.fillText('OH', cx, midOh + 12); ctx.restore();
          }
        });

        sortedCsgMap.forEach((csg, idx) => {
          const hw = csgHws[idx] || 17;
          const xL = mapX(-hw), xR = mapX(hw), shoeY = mapY(csg.shoeDepthFt);
          const topY = csg.isLiner && csg.topDepthFt > 0 ? mapY(csg.topDepthFt) : y0;
          const prevSY = idx > 0 ? mapY(sortedCsgMap[idx - 1].shoeDepthFt) : y0;
          const cmtTop = csg.isLiner && csg.topDepthFt > 0 ? topY : (idx === sortedCsgMap.length - 1 ? prevSY : y0);
          const cmtW = Math.max(10, mapX(hw + 4.4) - xR);
          drawCementStrip(xL - cmtW, cmtW, cmtTop, shoeY);
          drawCementStrip(xR, cmtW, cmtTop, shoeY);
          ctx.fillStyle = idx === sortedCsgMap.length - 1 ? '#FAFCFF' : '#FFFFFF';
          ctx.fillRect(xL, topY, xR - xL, Math.max(0, shoeY - topY));
          const wc = '#' + String(csg.colorHex || '1E293B').replace(/^#/, '');
          ctx.strokeStyle = wc; ctx.lineWidth = idx === sortedCsgMap.length - 1 ? 4.4 : 4.0;
          ctx.beginPath(); ctx.moveTo(xL, topY); ctx.lineTo(xL, shoeY); ctx.moveTo(xR, topY); ctx.lineTo(xR, shoeY); ctx.stroke();
          if (csg.isLiner && csg.topDepthFt > 0) {
            // API Liner Hanger double-wedges + TOL tag
            ctx.fillStyle = wc; ctx.strokeStyle = '#0F172A'; ctx.lineWidth = 1.8;
            ctx.beginPath(); ctx.moveTo(xL - 2, topY - 4); ctx.lineTo(xL - 18, topY + 12); ctx.lineTo(xL - 2, topY + 26); ctx.closePath(); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(xR + 2, topY - 4); ctx.lineTo(xR + 18, topY + 12); ctx.lineTo(xR + 2, topY + 26); ctx.closePath(); ctx.fill(); ctx.stroke();
            ctx.save(); ctx.fillStyle = wc; ctx.font = 'bold 18px Consolas, monospace'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
            ctx.fillText('TOL', xL - 24, topY + 12); ctx.restore();
          }
          const shoeH = Math.min(18, Math.max(5, shoeY - topY));
          const shoeW = Math.min(14, Math.max(7, shoeH * 0.85));
          ctx.fillStyle = wc;
          ctx.beginPath(); ctx.moveTo(xL, shoeY); ctx.lineTo(xL - shoeW, shoeY); ctx.lineTo(xL, shoeY - shoeH); ctx.closePath(); ctx.fill();
          ctx.beginPath(); ctx.moveTo(xR, shoeY); ctx.lineTo(xR + shoeW, shoeY); ctx.lineTo(xR, shoeY - shoeH); ctx.closePath(); ctx.fill();
        });

        // TD Bottom Cap
        const tdY = mapY(maxD);
        const capXL = mapX(-ohHw), capXR = mapX(ohHw), capRockW = mapX(ohHw + 10.5) - capXR;
        ctx.strokeStyle = '#0F172A'; ctx.lineWidth = 4.5;
        ctx.beginPath(); ctx.moveTo(capXL - capRockW * 0.8, tdY); ctx.lineTo(capXR + capRockW * 0.8, tdY); ctx.stroke();

        // Perforation Arrowheads + Zone A/B Badges
        const prodXL = mapX(-prodHw), prodXR = mapX(prodHw);
        c.perforations.forEach(pf => {
          const col = pf.status === 'Isolated' || pf.status === 'Cemented' ? '#64748B' : pf.status === 'Proposed' ? '#D97706' : '#15803D';
          const yT = mapY(pf.fromFt), yB = mapY(pf.toFt), cnt = Math.max(3, Math.min(7, Math.round(Math.max(14, yB - yT) / 10)));
          ctx.save(); ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = 2;
          for (let k = 0; k < cnt; k++) {
            const yy = yT + (cnt === 1 ? 0.5 : k / (cnt - 1)) * Math.max(12, yB - yT);
            ctx.beginPath(); ctx.moveTo(prodXL - 1, yy - 4.5); ctx.lineTo(prodXL - 26, yy); ctx.lineTo(prodXL - 1, yy + 4.5); ctx.closePath();
            if (pf.status === 'Proposed') ctx.stroke(); else ctx.fill();
            ctx.beginPath(); ctx.moveTo(prodXR + 1, yy - 4.5); ctx.lineTo(prodXR + 26, yy); ctx.lineTo(prodXR + 1, yy + 4.5); ctx.closePath();
            if (pf.status === 'Proposed') ctx.stroke(); else ctx.fill();
          }
          ctx.font = 'bold 22px Calibri, sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
          ctx.fillText(pf.code, prodXL - 34, (yT + yB) / 2);
          ctx.restore();
        });

        // Cross-Hatched PBTD / Plug Barriers
        c.barriers.forEach(br => {
          const yT = mapY(br.topDepthFt), hasB = br.bottomDepthFt > br.topDepthFt;
          const yB = hasB ? Math.max(mapY(br.bottomDepthFt), yT + 26) : yT + 26;
          const pXL = prodXL + 3, pXR = prodXR - 3, pW = pXR - pXL, pH = yB - yT;
          ctx.save(); ctx.beginPath(); ctx.rect(pXL, yT, pW, pH); ctx.clip();
          ctx.fillStyle = '#E2E8F0'; ctx.fillRect(pXL, yT, pW, pH);
          ctx.strokeStyle = '#' + String(br.colorHex || '475569').replace(/^#/, ''); ctx.lineWidth = 2.1;
          for (let xx = pXL - pH; xx < pXR + pH; xx += 12) {
            ctx.beginPath(); ctx.moveTo(xx, yT); ctx.lineTo(xx + pH, yB); ctx.moveTo(xx + pH, yT); ctx.lineTo(xx, yB); ctx.stroke();
          }
          ctx.restore();
          ctx.strokeStyle = '#1E293B'; ctx.lineWidth = 3; ctx.strokeRect(pXL, yT, pW, pH);
        });

        // Ground line + MD (ft) header + Metallic Shaded Christmas Tree above Y = 0
        ctx.strokeStyle = '#0F172A'; ctx.lineWidth = 3.2;
        ctx.beginPath(); ctx.moveTo(mapX(-36), y0); ctx.lineTo(mapX(36), y0); ctx.stroke();
        ctx.save(); ctx.fillStyle = '#475569'; ctx.font = 'bold 18px Consolas, monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
        ctx.fillText('MD (ft)', 6, y0 - 12); ctx.restore();
        const treeH = Math.max(70, y0 - mapY(-niceStep * 0.86));
        const mGrad = (x1, x2) => {
          const g = ctx.createLinearGradient(x1, 0, x2, 0);
          g.addColorStop(0, '#1E293B'); g.addColorStop(0.28, '#64748B'); g.addColorStop(0.5, '#94A3B8'); g.addColorStop(0.75, '#475569'); g.addColorStop(1, '#0F172A');
          return g;
        };
        const dFlange = (hw, yc, h) => {
          ctx.fillStyle = mGrad(cx - hw, cx + hw); ctx.strokeStyle = '#0F172A'; ctx.lineWidth = 2.2;
          ctx.fillRect(cx - hw, yc - h / 2, hw * 2, h); ctx.strokeRect(cx - hw, yc - h / 2, hw * 2, h);
        };
        dFlange(58, y0 - treeH * 0.08, treeH * 0.16);
        ctx.fillStyle = mGrad(cx - 46, cx + 46); ctx.strokeStyle = '#0F172A'; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.moveTo(cx - 46, y0 - treeH * 0.16); ctx.lineTo(cx - 24, y0 - treeH * 0.42); ctx.lineTo(cx + 24, y0 - treeH * 0.42); ctx.lineTo(cx + 46, y0 - treeH * 0.16); ctx.closePath(); ctx.fill(); ctx.stroke();
        dFlange(16, y0 - treeH * 0.68, treeH * 0.54);
        dFlange(44, y0 - treeH * 0.58, treeH * 0.12);
        dFlange(9, y0 - treeH * 0.58, treeH * 0.22);
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(cx - 50, y0 - treeH * 0.68, 8, treeH * 0.20);
        ctx.fillRect(cx + 42, y0 - treeH * 0.68, 8, treeH * 0.20);
        dFlange(28, y0 - treeH * 0.80, treeH * 0.09);
        dFlange(38, y0 - treeH * 0.94, treeH * 0.11);

        bgPngBytes = dataUrlToUint8(bgCanvas.toDataURL('image/png'));
      }
    } catch (e) { bgPngBytes = null; }

    let sdCur = 9;
    const vSeries = [];
    const pushVSer = (pts, spec) => {
      const startR = sdCur;
      const xCache = [], yCache = [];
      pts.forEach((pt, idx) => {
        const rn = startR + idx;
        if (typeof pt.x === 'number') { sdSet(rn, 1, xlCellNum(1, rn, pt.x, 0)); xCache.push(pt.x); }
        else { sdSet(rn, 1, xlCellFormula(1, rn, pt.x.f, pt.x.v, 0)); xCache.push(pt.x.v); }
        if (typeof pt.y === 'number') { sdSet(rn, 2, xlCellNum(2, rn, pt.y, 0)); yCache.push(pt.y); }
        else { sdSet(rn, 2, xlCellFormula(2, rn, pt.y.f, pt.y.v, 0)); yCache.push(pt.y.v); }
      });
      let nameFormula;
      if (spec.labelFormula) {
        sdSet(startR, 3, xlCellStrFormula(3, startR, spec.labelFormula, spec.nameCached, 0));
        nameFormula = SD + '!$C$' + startR;
      } else {
        sdSet(startR, 3, xlCellStr(3, startR, spec.nameCached, 0));
      }
      const endR = startR + pts.length - 1;
      vSeries.push(Object.assign({}, spec, {
        nameFormula,
        xFormula: SD + '!$A$' + startR + ':$A$' + endR,
        yFormula: SD + '!$B$' + startR + ':$B$' + endR,
        xCache, yCache
      }));
      sdCur = endR + 2;
    };

    // Fallback static architecture only if Canvas unavailable
    if (!bgPngBytes) {
      pushVSer([{ x: -30, y: 0 }, { x: 30, y: 0 }], { nameCached: 'Surface Flange', lineColorHex: '1E293B', lineWidthPt: 3.5 });
      sortedCsgMap.forEach((csg, idx) => {
        const hw = csgHws[idx] || 17, shoeF = S1 + '!J' + csg.row;
        const startY = csg.isLiner && csg.topDepthFt > 0 ? csg.topDepthFt : 0;
        pushVSer([{ x: -hw, y: startY }, { x: -hw, y: { f: shoeF, v: csg.shoeDepthFt } }], { nameCached: csg.size + ' L', lineColorHex: csg.colorHex, lineWidthPt: 2.3 });
        pushVSer([{ x: hw, y: startY }, { x: hw, y: { f: shoeF, v: csg.shoeDepthFt } }], { nameCached: csg.size + ' R', lineColorHex: csg.colorHex, lineWidthPt: 2.3 });
      });
    }

    // LIVE NON-OVERLAPPING VISUAL DEPTH SOLVER (Cols P = VisTop, Q = VisBot)
    sdSet(9, 16, xlCellStr(16, 9, 'VisTop', 0));
    sdSet(9, 17, xlCellStr(17, 9, 'VisBot', 0));
    const tubularSet = { tubing: 1, pup_joint: 1, flow_coupling: 1, blast_joint: 1, expansion_joint: 1, mud_anchor: 1, perf_sub: 1 };
    const getXlVisMinFrac = (kind, lenFt) => {
      if (kind === 'datum' || kind === 'hanger') return 0;
      if (kind === 'esp' || kind === 'srp' || kind === 'pcp') return 0.052;
      if (kind === 'psn') return 0.020;
      if (kind === 'packer' || kind === 'tac' || kind === 'sssv' || kind === 'ssd' || kind === 'glv') return 0.021;
      if (kind === 'pup_joint') return 0.015;
      if (kind === 'tubing') return lenFt <= 150 ? 0.009 : 0.006;
      if (tubularSet[kind]) return 0.014;
      return 0.018;
    };
    const visByRow = {};
    let prevBodyVisR = null;
    let prevBodyBotV = 0;
    let lastBodyVis = null;
    chartTbgRows.forEach((tr, idx) => {
      const visR = 10 + idx;
      const isSurface = tr.kind === 'datum' || tr.kind === 'hanger';
      let topF, botF, visTopV, visBotV;
      if (isSurface) {
        topF = S1 + '!L' + tr.row;
        botF = S1 + '!L' + tr.row + '+' + S1 + '!K' + tr.row;
        visTopV = tr.topDepthFt;
        visBotV = tr.bottomDepthFt;
      } else {
        const minFrac = getXlVisMinFrac(tr.kind, tr.lengthFt);
        if (prevBodyVisR === null) {
          topF = '0';
          visTopV = 0;
        } else {
          topF = 'MAX(' + S1 + '!L' + tr.row + ',Q' + prevBodyVisR + ')';
          visTopV = Math.max(tr.topDepthFt, prevBodyBotV);
        }
        botF = 'MAX(' + S1 + '!L' + tr.row + '+' + S1 + '!K' + tr.row + ',P' + visR + '+$B$2*' + minFrac + ')';
        visBotV = Math.max(tr.bottomDepthFt, visTopV + maxD * minFrac);
        prevBodyVisR = visR;
        prevBodyBotV = visBotV;
        lastBodyVis = { visR, topRef: 'P' + visR, botRef: 'Q' + visR, visTopV, visBotV };
      }
      sdSet(visR, 16, xlCellFormula(16, visR, topF, Number(visTopV.toFixed(2)), 0));
      sdSet(visR, 17, xlCellFormula(17, visR, botF, Number(visBotV.toFixed(2)), 0));
      visByRow[tr.row] = { visR, topRef: 'P' + visR, botRef: 'Q' + visR, visTopV, visBotV };
    });

    // OD-Proportional Helpers for Live Excel Chart 1
    const xlPipeHalfX = (odIn) => {
      const clamped = Math.max(1.9, Math.min(5.5, odIn || 3.5));
      return Number(Math.max(2.3, Math.min(prodHw - 3.5, 2.3 + ((clamped - 1.9) / 2.6) * 4.1)).toFixed(2));
    };
    const xlToolW = (odIn, kind) => {
      if (kind === 'packer' || kind === 'tac') return Math.min(24, prodHw * 1.15);
      const clamped = Math.max(2.3, Math.min(7.5, odIn || 4.5));
      const base = 9.5 + ((clamped - 2.3) / 4.2) * 9.5;
      if (kind === 'esp') return Number(Math.min(22.5, Math.max(16.0, base + 2.4)).toFixed(1));
      if (kind === 'psn') return Number(Math.min(19.5, Math.max(13.5, base + 1.4)).toFixed(1));
      return Number(Math.min(18.5, Math.max(10.0, base)).toFixed(1));
    };

    // LIVE 3D Shaded Proportional-OD Tubing + Visible Pup Joints & Short Spacers
    let maxCablePipeX = 4.8;
    chartTbgRows.forEach(tr => {
      if (!tubularSet[tr.kind]) return;
      const vis = visByRow[tr.row];
      if (!vis) return;
      const odIn = getCompOdIn(tr);
      const px = xlPipeHalfX(odIn);
      if (px > maxCablePipeX) maxCablePipeX = px;
      const corePt = Number(Math.max(4.0, px * 1.62).toFixed(1));
      const topF = vis.topRef, botF = vis.botRef, topV = vis.visTopV, botV = vis.visBotV;
      const coreCol = tr.kind === 'blast_joint' ? '475569' : tr.kind === 'flow_coupling' ? '1E40AF' : 'E0F2FE';
      pushVSer([{ x: 0, y: { f: topF, v: topV } }, { x: 0, y: { f: botF, v: botV } }], { nameCached: 'Tbg Core ' + tr.row, lineColorHex: coreCol, lineWidthPt: corePt });
      pushVSer([{ x: -px, y: { f: topF, v: topV } }, { x: -px, y: { f: botF, v: botV } }], { nameCached: 'Tbg L ' + tr.row, lineColorHex: tr.colorHex, lineWidthPt: 1.9 });
      pushVSer([{ x: px, y: { f: topF, v: topV } }, { x: px, y: { f: botF, v: botV } }], { nameCached: 'Tbg R ' + tr.row, lineColorHex: tr.colorHex, lineWidthPt: 1.9 });
      if (tr.kind === 'pup_joint') {
        pushVSer([{ x: -(px + 1.4), y: { f: topF, v: topV } }, { x: px + 1.4, y: { f: topF, v: topV } }], { nameCached: 'Pup Top ' + tr.row, lineColorHex: '0369A1', lineWidthPt: 2.2 });
        pushVSer([{ x: -(px + 1.4), y: { f: botF, v: botV } }, { x: px + 1.4, y: { f: botF, v: botV } }], { nameCached: 'Pup Bot ' + tr.row, lineColorHex: '0369A1', lineWidthPt: 2.2 });
      }
    });

    // LIVE Contoured ESP Power Cable / Rod String (Starts at Hanger port -> enters ESP visual top)
    const espChartRow = chartTbgRows.find(t => t.kind === 'esp');
    let espCableTopX = 7.6;
    if (espChartRow) {
      const espVis = visByRow[espChartRow.row];
      const cablePts = [];
      let lastCx = 7.6;
      for (let ci = 0; ci < chartTbgRows.length; ci++) {
        const tr = chartTbgRows[ci];
        if (tr.kind === 'datum' || tr.kind === 'hanger') continue;
        if (tr.row === espChartRow.row) break;
        if (tr.kind === 'tubing' || tr.kind === 'pup_joint') {
          const cxOff = Number(Math.min(prodHw - 1.8, xlPipeHalfX(getCompOdIn(tr)) + 2.7).toFixed(2));
          const trVis = visByRow[tr.row];
          if (cablePts.length === 0) { espCableTopX = cxOff; cablePts.push({ x: cxOff, y: 0 }); }
          else if (Math.abs(cxOff - lastCx) > 0.15 && trVis) {
            cablePts.push({ x: lastCx, y: { f: trVis.topRef, v: trVis.visTopV } });
            cablePts.push({ x: cxOff, y: { f: trVis.topRef, v: trVis.visTopV } });
          }
          lastCx = cxOff;
        }
      }
      if (cablePts.length === 0) cablePts.push({ x: lastCx, y: 0 });
      const espTopF = espVis ? espVis.topRef : S1 + '!L' + espChartRow.row;
      const espTopV = espVis ? espVis.visTopV : espChartRow.topDepthFt;
      cablePts.push({ x: lastCx, y: { f: espTopF, v: espTopV } });
      cablePts.push({ x: 3.2, y: { f: espTopF, v: espTopV } });
      pushVSer(cablePts, { nameCached: 'ESP Cable', lineColorHex: 'EA580C', lineWidthPt: 1.75 });
    }
    const rodChartRows = chartTbgRows.filter(t => t.kind === 'srp' || t.kind === 'pcp');
    const rodChartRow = rodChartRows.length ? rodChartRows[rodChartRows.length - 1] : null;
    const psnSrpXl = (!rodChartRow && c.pumpSpecsSrp) ? c.pumpSpecsSrp : null;
    const psnSrpXlRow = psnSrpXl ? (chartTbgRows.find(t => t.id === psnSrpXl.targetPsn.id) || chartTbgRows.find(t => t.kind === 'psn')) : null;
    const psnSrpXlVis = psnSrpXlRow ? visByRow[psnSrpXlRow.row] : null;
    const psnSrpXlSpan = Math.max(30, Math.min(Math.round(yMaxFixed * 0.032), Math.round(((psnSrpXl && psnSrpXl.pumpLengthFt) || 24) * 3.5)));
    if (rodChartRow) {
      const rodVis = visByRow[rodChartRow.row];
      pushVSer([{ x: 0, y: 0 }, { x: 0, y: { f: rodVis ? rodVis.topRef : S1 + '!L' + rodChartRow.row, v: rodVis ? rodVis.visTopV : rodChartRow.topDepthFt } }], { nameCached: 'Rod String', lineColorHex: '6D28D9', lineWidthPt: 1.7 });
    } else if (psnSrpXl && psnSrpXlVis) {
      const isTopXl = psnSrpXl.seatMode === 'top_hold_down';
      const rEndF = isTopXl ? psnSrpXlVis.botRef : ('MAX(0,' + psnSrpXlVis.topRef + '-' + psnSrpXlSpan + ')');
      const rEndV = isTopXl ? psnSrpXlVis.visBotV : Math.max(0, psnSrpXlVis.visTopV - psnSrpXlSpan);
      pushVSer([{ x: 0, y: 0 }, { x: 0, y: { f: rEndF, v: rEndV } }], { nameCached: 'Sucker Rod String', lineColorHex: '5B21B6', lineWidthPt: 2.0 });
    }

    // LIVE OD-Proportional Downhole Tools, Tapered Crossovers, PSN & Multi-Section Lift Pumps
    const XL_TOOL_BADGE = {
      check_valve: 'CV', drain_sub: 'DRN', chem_inj: 'CIM', seal_assembly: 'SEAL',
      on_off_tool: 'O/O', shear_sub: 'SHR', pdg: 'PDG', y_tool: 'Y-TL',
      ssd: 'SSD', sssv: 'SSSV', glv: 'GLV', nipple: 'XN', bull_plug: 'BP'
    };
    chartTbgRows.forEach((tr, tIdx) => {
      if (tr.kind === 'datum' || tubularSet[tr.kind]) return;
      const vis = visByRow[tr.row];
      if (!vis) return;
      const isLift = tr.kind === 'esp' || tr.kind === 'srp' || tr.kind === 'pcp';
      const isPsn = tr.kind === 'psn';
      const isHanger = tr.kind === 'hanger';
      const odIn = getCompOdIn(tr);
      const tWidthPt = xlToolW(odIn, tr.kind);
      const topF = vis.topRef, botF = vis.botRef, topV = vis.visTopV, botV = vis.visBotV;
      const midF = '(' + topF + '+' + botF + ')/2';
      const midV = (topV + botV) / 2;
      const spanV = Math.max(1, botV - topV);
      const lerpF = (fr) => topF + '+(' + botF + '-' + topF + ')*' + fr;
      const lerpV = (fr) => topV + spanV * fr;

      if (isPsn) {
        pushVSer([{ x: 0, y: { f: topF, v: topV } }, { x: 0, y: { f: botF, v: botV } }], { nameCached: 'PSN Border', lineColorHex: 'B45309', lineWidthPt: tWidthPt + 2.4 });
        pushVSer([{ x: 0, y: { f: lerpF(0.08), v: lerpV(0.08) } }, { x: 0, y: { f: lerpF(0.92), v: lerpV(0.92) } }], { nameCached: 'PSN Body', lineColorHex: 'FEF08A', lineWidthPt: Math.max(10.5, tWidthPt - 0.8) });
        pushVSer([{ x: 0, y: { f: midF, v: midV } }], { nameCached: 'PSN', noLine: true, markerSymbol: 'none', showSerNameLabel: true, labelPos: 'ctr', labelColorHex: '78350F', labelSizePt: 7.5, labelTransparentBg: true });
        if (psnSrpXl && psnSrpXlRow && psnSrpXlRow.row === tr.row) {
          const isTopXl = psnSrpXl.seatMode === 'top_hold_down';
          const pTF = isTopXl ? botF : ('MAX(0,' + topF + '-' + psnSrpXlSpan + ')');
          const pBF = isTopXl ? (botF + '+' + psnSrpXlSpan) : topF;
          const pTV = isTopXl ? botV : Math.max(0, topV - psnSrpXlSpan);
          const pBV = isTopXl ? (botV + psnSrpXlSpan) : topV;
          const pSV = Math.max(1, pBV - pTV);
          const pLF = (fr) => pTF + '+(' + pBF + '-' + pTF + ')*' + fr;
          const pLV = (fr) => pTV + pSV * fr;
          const srpPt = Math.max(6.4, Math.min(9.0, tWidthPt * 0.56));
          pushVSer([{ x: 0, y: { f: pTF, v: pTV } }, { x: 0, y: { f: pBF, v: pBV } }], { nameCached: 'SRP Frame', lineColorHex: '1E1B4B', lineWidthPt: srpPt + 1.8 });
          const sBands = isTopXl
            ? [{ f0: 0.02, f1: 0.16, hex: 'F59E0B', t: 'Top Hold-Down' }, { f0: 0.18, f1: 0.34, hex: '5B21B6', t: 'Plunger' }, { f0: 0.36, f1: 0.80, hex: '6D28D9', t: 'Barrel' }, { f0: 0.82, f1: 0.97, hex: '3B0764', t: 'Valve' }]
            : [{ f0: 0.03, f1: 0.18, hex: '5B21B6', t: 'Plunger' }, { f0: 0.20, f1: 0.68, hex: '6D28D9', t: 'Barrel' }, { f0: 0.70, f1: 0.82, hex: '3B0764', t: 'Valve' }, { f0: 0.84, f1: 0.98, hex: 'F59E0B', t: 'Bottom Hold-Down' }];
          sBands.forEach(b => {
            pushVSer([{ x: 0, y: { f: pLF(b.f0), v: pLV(b.f0) } }, { x: 0, y: { f: pLF(b.f1), v: pLV(b.f1) } }], { nameCached: 'SRP ' + b.t, lineColorHex: b.hex, lineWidthPt: Math.max(5.2, srpPt - 0.5) });
          });
          pushVSer([{ x: -6.5, y: { f: pLF(0.50), v: pLV(0.50) } }], { nameCached: 'SRP', noLine: true, markerSymbol: 'none', showSerNameLabel: true, labelPos: 'l', labelColorHex: '5B21B6', labelSizePt: 6.8, labelTransparentBg: true });
        }
      } else if (isLift) {
        const tag = tr.kind === 'esp' ? 'ESP' : tr.kind === 'srp' ? 'SRP' : 'PCP';
        const innerPt = Math.max(12.5, tWidthPt - 0.6);
        pushVSer([{ x: 0, y: { f: topF, v: topV } }, { x: 0, y: { f: botF, v: botV } }], { nameCached: tag + ' Frame', lineColorHex: '0F172A', lineWidthPt: tWidthPt + 3.0 });
        const bands = tr.kind === 'esp'
          ? [
              { f0: 0.03, f1: 0.13, hex: '1E3A8A', t: 'Head' },
              { f0: 0.15, f1: 0.54, hex: '1D4ED8', t: 'Pump' },
              { f0: 0.56, f1: 0.67, hex: 'CBD5E1', t: 'Intake' },
              { f0: 0.69, f1: 0.81, hex: '3B82F6', t: 'Seal' },
              { f0: 0.83, f1: 0.97, hex: '1E293B', t: 'Motor' }
            ]
          : tr.kind === 'srp'
          ? (tr.srpSeatMode === 'top_hold_down'
            ? [
                { f0: 0.03, f1: 0.16, hex: 'F59E0B', t: 'Top Hold-Down' },
                { f0: 0.18, f1: 0.30, hex: '5B21B6', t: 'Plunger' },
                { f0: 0.32, f1: 0.80, hex: '6D28D9', t: 'Barrel' },
                { f0: 0.82, f1: 0.97, hex: '3B0764', t: 'Valve' }
              ]
            : [
                { f0: 0.03, f1: 0.18, hex: '5B21B6', t: 'Plunger' },
                { f0: 0.20, f1: 0.70, hex: '6D28D9', t: 'Barrel' },
                { f0: 0.72, f1: 0.82, hex: '3B0764', t: 'Valve' },
                { f0: 0.84, f1: 0.97, hex: tr.seatedPsnId ? 'F59E0B' : 'CBD5E1', t: 'Bottom Hold-Down' }
              ])
          : [
              { f0: 0.03, f1: 0.18, hex: '115E59', t: 'Collar' },
              { f0: 0.20, f1: 0.74, hex: '0F766E', t: 'Stator' },
              { f0: 0.76, f1: 0.84, hex: 'CBD5E1', t: 'Tag' },
              { f0: 0.86, f1: 0.97, hex: '134E4A', t: 'Pin' }
            ];
        bands.forEach(b => {
          pushVSer([{ x: 0, y: { f: lerpF(b.f0), v: lerpV(b.f0) } }, { x: 0, y: { f: lerpF(b.f1), v: lerpV(b.f1) } }], { nameCached: tag + ' ' + b.t, lineColorHex: b.hex, lineWidthPt: innerPt });
        });
        const lblFr = tr.kind === 'esp' ? 0.345 : 0.47;
        pushVSer([{ x: 0, y: { f: lerpF(lblFr), v: lerpV(lblFr) } }], { nameCached: tag, noLine: true, markerSymbol: 'none', showSerNameLabel: true, labelPos: 'ctr', labelColorHex: 'FFFFFF', labelSizePt: 7.8, labelTransparentBg: true });
      } else if (isHanger) {
        pushVSer([{ x: -11.5, y: 0 }, { x: 11.5, y: 0 }], { nameCached: 'Hanger Outer', lineColorHex: '334155', lineWidthPt: 8.5 });
        pushVSer([{ x: -10.5, y: 0 }, { x: 10.5, y: 0 }], { nameCached: 'Hanger Body', lineColorHex: '64748B', lineWidthPt: 5.5 });
        pushVSer([{ x: -3.6, y: 0 }, { x: 3.6, y: 0 }], { nameCached: 'Hanger Bore', lineColorHex: 'F8FAFC', lineWidthPt: 4.8 });
        if (espChartRow) {
          pushVSer([{ x: espCableTopX - 1.1, y: 0 }, { x: espCableTopX + 1.1, y: 0 }], { nameCached: 'ESP Feed Port', lineColorHex: 'EA580C', lineWidthPt: 5.2 });
        }
      } else if (tr.kind === 'crossover') {
        const upPipe = chartTbgRows.slice(0, tIdx).reverse().find(r => tubularSet[r.kind]);
        const dnPipe = chartTbgRows.slice(tIdx + 1).find(r => tubularSet[r.kind]);
        const upPt = Number(Math.max(9.5, xlPipeHalfX(upPipe ? getCompOdIn(upPipe) : odIn) * 2.4).toFixed(1));
        const dnPt = Number(Math.max(8.0, xlPipeHalfX(dnPipe ? getCompOdIn(dnPipe) : Math.max(2.375, odIn - 0.6)) * 2.4).toFixed(1));
        pushVSer([{ x: 0, y: { f: topF, v: topV } }, { x: 0, y: { f: midF, v: midV } }], { nameCached: 'XO Top ' + tr.row, lineColorHex: '6D28D9', lineWidthPt: upPt });
        pushVSer([{ x: 0, y: { f: midF, v: midV } }, { x: 0, y: { f: botF, v: botV } }], { nameCached: 'XO Bot ' + tr.row, lineColorHex: '7C3AED', lineWidthPt: dnPt });
        pushVSer([{ x: 0, y: { f: midF, v: midV } }], { nameCached: 'XO', noLine: true, markerSymbol: 'none', showSerNameLabel: true, labelPos: 'ctr', labelColorHex: 'FFFFFF', labelSizePt: 7, labelTransparentBg: true });
      } else {
        pushVSer([{ x: 0, y: { f: topF, v: topV } }, { x: 0, y: { f: botF, v: botV } }], { nameCached: tr.description, lineColorHex: tr.colorHex || '1E293B', lineWidthPt: tWidthPt });
        if (tr.kind === 'packer' || tr.kind === 'tac') {
          pushVSer([{ x: -(prodHw - 1), y: { f: midF, v: midV } }, { x: prodHw - 1, y: { f: midF, v: midV } }], { nameCached: tr.description + ' Seal', lineColorHex: '1E293B', lineWidthPt: 7.5 });
        } else {
          const bdg = XL_TOOL_BADGE[tr.kind];
          if (bdg) {
            pushVSer([{ x: 0, y: { f: midF, v: midV } }], { nameCached: bdg, noLine: true, markerSymbol: 'none', showSerNameLabel: true, labelPos: 'ctr', labelColorHex: 'FFFFFF', labelSizePt: 6.8, labelTransparentBg: true });
          }
        }
      }
    });
    const eotVisF = lastBodyVis ? lastBodyVis.botRef : 'B5';
    const eotVisV = lastBodyVis ? lastBodyVis.visBotV : c.eotFt;
    if (c.eotFt > 0) {
      pushVSer([{ x: -7.5, y: { f: eotVisF, v: eotVisV } }, { x: 7.5, y: { f: eotVisF, v: eotVisV } }], { nameCached: 'EOT Cap', lineColorHex: '1D4ED8', lineWidthPt: 2.6 });
    }

    // LIVE EXECUTIVE 2-LINE CALLOUTS (Line1 & CHAR(10) & Line2) + ANTI-COLLISION SOLVER (Cols I..N)
    const liveCos = [];
    const hngRow = chartTbgRows.find(t => t.kind === 'hanger');
    if (hngRow) {
      liveCos.push({
        ax: 11.5, ayF: '0', ayV: 0,
        tF: 'LEFT(' + S1 + '!H' + hngRow.row + ',30)&CHAR(10)&"RKB "&' + S1 + '!I8&"\' · KB "&' + S1 + '!F8&"\' / GL "&' + S1 + '!H8&"\'"',
        tV: hngRow.description.slice(0, 30) + '\nRKB ' + rkbCalcVal + '\' · KB ' + c.header.kbFt + '\' / GL ' + c.header.glFt + '\'',
        col: '334155'
      });
    }
    sortedCsgMap.forEach((csg, idx) => {
      const hw = csgHws[idx] || 17;
      if (csg.isLiner && csg.topDepthFt > 0) {
        liveCos.push({
          ax: hw + 4, ayF: String(csg.topDepthFt), ayV: csg.topDepthFt,
          tF: S1 + '!F' + csg.row + '&" Liner TOL @ ' + csg.topDepthFt.toLocaleString() + '\' MD"&CHAR(10)&' + S1 + '!G' + csg.row + '&" ppf · "&' + S1 + '!I' + csg.row + '&" · Liner Hanger"',
          tV: csg.size + ' Liner TOL @ ' + csg.topDepthFt.toLocaleString() + '\' MD\n' + csg.weightPpf + ' ppf · ' + csg.grade + ' · Liner Hanger',
          col: csg.colorHex
        });
      }
      const stag = csg.isLiner ? 'Liner Shoe' : idx === sortedCsgMap.length - 1 ? 'Prod. Shoe' : idx === 0 ? 'Shoe' : 'CSG Shoe';
      liveCos.push({
        ax: hw + 4, ayF: S1 + '!J' + csg.row, ayV: csg.shoeDepthFt,
        tF: S1 + '!F' + csg.row + '&" ' + stag + ' @ "&TEXT(' + S1 + '!J' + csg.row + ',"#,##0")&"\' MD"&CHAR(10)&' + S1 + '!G' + csg.row + '&" ppf · "&' + S1 + '!I' + csg.row + '&" · "&' + S1 + '!K' + csg.row,
        tV: csg.size + ' ' + stag + ' @ ' + csg.shoeDepthFt.toLocaleString() + '\' MD\n' + csg.weightPpf + ' ppf · ' + csg.grade + ' · ' + csg.top,
        col: csg.colorHex
      });
    });
    const xlLabeledTbgOds = {};
    chartTbgRows.filter(t => t.kind === 'tubing').forEach(tr => {
      const odK = getCompOdIn(tr).toFixed(2);
      if (xlLabeledTbgOds[odK]) return;
      xlLabeledTbgOds[odK] = true;
      const vis = visByRow[tr.row];
      const midF = vis ? '(' + vis.topRef + '+' + vis.botRef + ')/2' : S1 + '!L' + tr.row + '+' + S1 + '!K' + tr.row + '/2';
      const midV = vis ? (vis.visTopV + vis.visBotV) / 2 : (tr.topDepthFt + tr.bottomDepthFt) / 2;
      liveCos.push({
        ax: xlPipeHalfX(getCompOdIn(tr)) + 1.0, ayF: midF, ayV: midV,
        tF: S1 + '!H' + tr.row + '&CHAR(10)&' + S1 + '!G' + tr.row + '&" jts · "&TEXT(' + S1 + '!L' + tr.row + ',"#,##0")&"\'-"&TEXT(' + S1 + '!L' + tr.row + '+' + S1 + '!K' + tr.row + ',"#,##0")&"\' ("&TEXT(' + S1 + '!K' + tr.row + ',"#,##0")&"\')"',
        tV: tr.description + '\n' + tr.joints + ' jts · ' + Math.round(tr.topDepthFt) + '\'-' + Math.round(tr.bottomDepthFt) + '\' (' + tr.lengthFt.toLocaleString() + '\')',
        col: tr.colorHex
      });
    });
    const toolList = chartTbgRows.filter(t => t.kind !== 'datum' && t.kind !== 'hanger' && t.kind !== 'tubing');
    toolList.forEach(tr => {
      const isLift = tr.kind === 'esp' || tr.kind === 'srp' || tr.kind === 'pcp';
      const vis = visByRow[tr.row];
      const ayF = vis ? '(' + vis.topRef + '+' + vis.botRef + ')/2' : (isLift ? S1 + '!L' + tr.row + '+' + S1 + '!K' + tr.row + '/2' : S1 + '!L' + tr.row);
      const ayV = vis ? (vis.visTopV + vis.visBotV) / 2 : (isLift ? (tr.topDepthFt + tr.bottomDepthFt) / 2 : tr.topDepthFt);
      const lenFmt = isLift ? '0.00' : '#,##0.#';
      const ax = (tr.kind === 'packer' || tr.kind === 'tac') ? prodHw : isLift ? 9.5 : 8.5;
      const srpSeatTag = (tr.kind === 'srp' && tr.seatedPsnId)
        ? (tr.srpSeatMode === 'top_hold_down' ? ' · Top HD (PSN)' : ' · Bottom HD (PSN)')
        : '';
      liveCos.push({
        ax, ayF, ayV,
        tF: S1 + '!H' + tr.row + '&CHAR(10)&"@ "&TEXT(' + S1 + '!L' + tr.row + ',"#,##0")&"\' MD · OD "&' + S1 + '!J' + tr.row + '&""" · Len "&TEXT(' + S1 + '!K' + tr.row + ',"' + lenFmt + '")&"\'' + srpSeatTag + '"',
        tV: tr.description + '\n@ ' + Math.round(tr.topDepthFt).toLocaleString() + '\' MD · OD ' + tr.maxOd + '" · Len ' + tr.lengthFt + '\'' + srpSeatTag,
        col: tr.colorHex
      });
    });
    if (psnSrpXl && psnSrpXlRow && psnSrpXlVis) {
      const isTopXl = psnSrpXl.seatMode === 'top_hold_down';
      const hdTag = isTopXl ? 'Top HD' : 'Bottom HD';
      const pTF = isTopXl ? psnSrpXlVis.botRef : ('MAX(0,' + psnSrpXlVis.topRef + '-' + psnSrpXlSpan + ')');
      const pBF = isTopXl ? (psnSrpXlVis.botRef + '+' + psnSrpXlSpan) : psnSrpXlVis.topRef;
      const pTV = isTopXl ? psnSrpXlVis.visBotV : Math.max(0, psnSrpXlVis.visTopV - psnSrpXlSpan);
      const pBV = isTopXl ? (psnSrpXlVis.visBotV + psnSrpXlSpan) : psnSrpXlVis.visTopV;
      const pTag = psnSrpXl.targetPsn.itemNo ? ('PSN #' + psnSrpXl.targetPsn.itemNo) : 'PSN';
      const rodPfxXl = psnSrpXl.rodSummary ? (psnSrpXl.rodSummary + ' · ') : '';
      liveCos.push({
        ax: 3.0, ayF: '(' + pTF + ')*0.42', ayV: pTV * 0.42,
        tF: '"Sucker Rod String (API 11B)"&CHAR(10)&"' + rodPfxXl + 'Surface → "&TEXT(' + S1 + '!L' + psnSrpXlRow.row + ',"#,##0")&"\' MD (' + pTag + ')"',
        tV: 'Sucker Rod String (API 11B)\n' + rodPfxXl + 'Surface → ' + Math.round(psnSrpXl.targetPsn.topDepthFt).toLocaleString() + '\' MD (' + pTag + ')',
        col: '5B21B6'
      });
      liveCos.push({
        ax: 9.0, ayF: '(' + pTF + '+' + pBF + ')/2', ayV: (pTV + pBV) / 2,
        tF: '"SRP Insert Pump (' + hdTag + ')"&CHAR(10)&"Seated @ ' + pTag + ' ("&TEXT(' + S1 + '!L' + psnSrpXlRow.row + ',"#,##0")&"\' MD) · Len ' + psnSrpXl.pumpLengthFt + '\'"',
        tV: 'SRP Insert Pump (' + hdTag + ')\nSeated @ ' + pTag + ' (' + Math.round(psnSrpXl.targetPsn.topDepthFt).toLocaleString() + '\' MD) · Len ' + psnSrpXl.pumpLengthFt + '\'',
        col: '7C3AED'
      });
    }
    if (c.eotFt > 0) {
      liveCos.push({ ax: 7.5, ayF: eotVisF, ayV: eotVisV, tF: '"EOT @ "&TEXT(B5,"#,##0.00")&"\' MD"', tV: 'EOT @ ' + c.eotFt.toLocaleString() + '\' MD', col: '1D4ED8' });
    }
    chartPerfRows.forEach(pf => {
      const midF = '(' + S1 + '!I' + pf.row + '+' + S1 + '!J' + pf.row + ')/2';
      const midV = (pf.fromFt + pf.toFt) / 2;
      liveCos.push({
        ax: prodHw + 7, ayF: midF, ayV: midV,
        tF: '"Zone "&' + S1 + '!F' + pf.row + '&": "&' + S1 + '!H' + pf.row + '&CHAR(10)&TEXT(' + S1 + '!I' + pf.row + ',"#,##0")&"\'-"&TEXT(' + S1 + '!J' + pf.row + ',"#,##0")&"\' · "&TEXT(' + S1 + '!K' + pf.row + ',"#,##0")&"\' ("&' + S1 + '!L' + pf.row + '&")"',
        tV: 'Zone ' + pf.code + ': ' + pf.zone + '\n' + pf.fromFt + '\'-' + pf.toFt + '\' (' + pf.status + ')',
        col: pf.colorHex
      });
    });
    chartBarRows.forEach(br => {
      const topF = S1 + '!I' + br.row;
      liveCos.push({
        ax: prodHw, ayF: topF, ayV: br.topDepthFt,
        tF: S1 + '!H' + br.row + '&CHAR(10)&"@ "&TEXT(' + S1 + '!I' + br.row + ',"#,##0")&"\' MD"',
        tV: br.label + '\n@ ' + br.topDepthFt + '\' MD',
        col: br.colorHex
      });
    });
    liveCos.push({
      ax: ohHw + 4, ayF: 'B2', ayV: maxD,
      tF: '"TD @ "&TEXT(B3,"#,##0")&"\' MD"&CHAR(10)&TEXT(B7,"#,##0")&"\' TVD"',
      tV: 'TD @ ' + Math.round(Math.max(c.header.tdMdFt, traj.tdMdFt)).toLocaleString() + '\' MD\n' + Math.round(Math.max(c.header.tdTvdFt, traj.tdTvdFt)).toLocaleString() + '\' TVD',
      col: '0F172A'
    });

    const coCount = liveCos.length;
    const coStartR = 10;
    const coEndR = coStartR + coCount - 1;
    const gapFrac = Math.min(0.056, Number((0.94 / Math.max(1, coCount)).toFixed(4)));
    const minGapV = maxD * gapFrac;
    const maxClampVal = Math.round(yMaxFixed - niceStep * 0.25);
    const rawVals = liveCos.map((co, i) => co.ayV + i * 0.001);
    const sortedVals = [...rawVals].sort((a, b) => a - b);
    const rankVals = rawVals.map(v => sortedVals.indexOf(v) + 1);
    const fwdY = [];
    for (let i = 0; i < coCount; i++) {
      fwdY.push(i === 0 ? Math.max(0, sortedVals[0]) : Math.max(sortedVals[i], fwdY[i - 1] + minGapV));
    }
    const revY = new Array(coCount).fill(0);
    for (let i = coCount - 1; i >= 0; i--) {
      revY[i] = i === coCount - 1 ? Math.min(fwdY[i], maxClampVal) : Math.min(fwdY[i], revY[i + 1] - minGapV);
    }
    const finalYs = rankVals.map(rk => revY[rk - 1]);

    sdSet(9, 9, xlCellStr(9, 9, 'RawY', 0));
    sdSet(9, 10, xlCellStr(10, 9, 'Rank', 0));
    sdSet(9, 11, xlCellStr(11, 9, 'SortedY', 0));
    sdSet(9, 12, xlCellStr(12, 9, 'PushDownY', 0));
    sdSet(9, 13, xlCellStr(13, 9, 'ClampedY', 0));
    sdSet(9, 14, xlCellStr(14, 9, 'FinalLabelY', 0));
    for (let i = 0; i < coCount; i++) {
      const rn = coStartR + i;
      const co = liveCos[i];
      sdSet(rn, 9, xlCellFormula(9, rn, '(' + co.ayF + ')+' + (i * 0.001).toFixed(3), rawVals[i], 0));
      sdSet(rn, 10, xlCellFormula(10, rn, 'RANK(I' + rn + ',$I$' + coStartR + ':$I$' + coEndR + ',1)', rankVals[i], 0));
      sdSet(rn, 11, xlCellFormula(11, rn, 'SMALL($I$' + coStartR + ':$I$' + coEndR + ',' + (i + 1) + ')', sortedVals[i], 0));
      sdSet(rn, 12, xlCellFormula(12, rn, i === 0 ? 'MAX(0,K' + rn + ')' : 'MAX(K' + rn + ',L' + (rn - 1) + '+$B$2*' + gapFrac + ')', fwdY[i], 0));
      sdSet(rn, 13, xlCellFormula(13, rn, i === coCount - 1 ? 'MIN(L' + rn + ',' + maxClampVal + ')' : 'MIN(L' + rn + ',M' + (rn + 1) + '-$B$2*' + gapFrac + ')', revY[i], 0));
      sdSet(rn, 14, xlCellFormula(14, rn, 'INDEX($M$' + coStartR + ':$M$' + coEndR + ',J' + rn + ')', finalYs[i], 0));
    }

    liveCos.forEach((co, ci) => {
      const rn = coStartR + ci;
      const fy = finalYs[ci];
      pushVSer([
        { x: co.ax, y: { f: 'I' + rn, v: rawVals[ci] } },
        { x: 31, y: { f: 'I' + rn, v: rawVals[ci] } },
        { x: 40, y: { f: 'N' + rn, v: fy } },
        { x: 47.5, y: { f: 'N' + rn, v: fy } }
      ], { nameCached: 'Leader ' + ci, lineColorHex: co.col, lineWidthPt: 0.95 });
      pushVSer([{ x: 48, y: { f: 'N' + rn, v: fy } }], { nameCached: co.tV, labelFormula: co.tF, noLine: true, markerSymbol: 'none', showSerNameLabel: true, labelColorHex: co.col, labelSizePt: 8.6, labelPos: 'r' });
    });

    // Deviated chart NA()-guarded helper columns E..H on SketchData (ALL 250+ rows!)
    const totalDevSlots = svFormulaEndRow - svStartRow + 1;
    const vsC = [], tvdC = [], eastC = [], northC = [];
    for (let i = 0; i < totalDevSlots; i++) {
      const srcR = svStartRow + i;
      const dstR = 2 + i;
      const st = traj.stations[i];
      sdSet(dstR, 5, xlCellFormulaRaw(5, dstR, 'IF(' + S2 + '!A' + srcR + '="",NA(),' + S2 + '!G' + srcR + ')', st ? Number(st.vsFt.toFixed(2)) : undefined, 0));
      sdSet(dstR, 6, xlCellFormulaRaw(6, dstR, 'IF(' + S2 + '!A' + srcR + '="",NA(),' + S2 + '!D' + srcR + ')', st ? Number(st.tvdFt.toFixed(2)) : undefined, 0));
      sdSet(dstR, 7, xlCellFormulaRaw(7, dstR, 'IF(' + S2 + '!A' + srcR + '="",NA(),' + S2 + '!F' + srcR + ')', st ? Number(st.eastFt.toFixed(2)) : undefined, 0));
      sdSet(dstR, 8, xlCellFormulaRaw(8, dstR, 'IF(' + S2 + '!A' + srcR + '="",NA(),' + S2 + '!E' + srcR + ')', st ? Number(st.northFt.toFixed(2)) : undefined, 0));
      if (st) { vsC.push(Number(st.vsFt.toFixed(2))); tvdC.push(Number(st.tvdFt.toFixed(2))); eastC.push(Number(st.eastFt.toFixed(2))); northC.push(Number(st.northFt.toFixed(2))); }
    }
    const devDataEnd = 1 + totalDevSlots;

    const sdSortedRows = Object.keys(sdRowMap).map(Number).sort((a, b) => a - b);
    const sdRowsXml = sdSortedRows.map(rn => {
      const colObj = sdRowMap[rn];
      const cols = Object.keys(colObj).map(Number).sort((a, b) => a - b).map(cn => colObj[cn]).join('');
      return '<row r="' + rn + '">' + cols + '</row>';
    }).join('');
    const sheet4Xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + sdRowsXml + '</sheetData></worksheet>';

    // Chart 1: Hybrid Live Vertical Wellbore Sketch (Calibrated Canvas Background + Exact Round 0', 1,000' Ticks!)
    const plotAreaSpPrJs = bgPngBytes
      ? '<c:spPr><a:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></a:blipFill><a:ln><a:noFill/></a:ln></c:spPr>'
      : '<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>';
    const chart1Xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<c:date1904 val="0"/><c:lang val="en-US"/><c:roundedCorners val="0"/>' +
      '<c:chart><c:autoTitleDeleted val="1"/><c:plotArea>' +
      '<c:layout><c:manualLayout><c:layoutTarget val="inner"/><c:xMode val="edge"/><c:yMode val="edge"/><c:x val="0.115"/><c:y val="0.015"/><c:w val="0.875"/><c:h val="0.965"/></c:manualLayout></c:layout>' +
      '<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>' +
      vSeries.map((s, i) => buildScatterSerXmlJs(s, i)).join('') +
      '<c:axId val="100101"/><c:axId val="100102"/></c:scatterChart>' +
      '<c:valAx><c:axId val="100101"/><c:scaling><c:orientation val="minMax"/><c:max val="' + X_MAX + '"/><c:min val="' + X_MIN + '"/></c:scaling><c:delete val="1"/><c:axPos val="b"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="none"/><c:crossAx val="100102"/><c:crosses val="autoZero"/><c:crossBetween val="midCat"/></c:valAx>' +
      '<c:valAx><c:axId val="100102"/><c:scaling><c:orientation val="maxMin"/><c:max val="' + yMaxFixed + '"/><c:min val="' + yMinFixed + '"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:numFmt formatCode="#,##0&quot;\'&quot;;&quot;&quot;;0&quot;\'&quot;" sourceLinked="0"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="94A3B8"/></a:solidFill></a:ln></c:spPr><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="850" b="1"><a:solidFill><a:srgbClr val="334155"/></a:solidFill><a:latin typeface="Consolas"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr><c:crossAx val="100101"/><c:crosses val="min"/><c:crossBetween val="midCat"/><c:majorUnit val="' + niceStep + '"/></c:valAx>' +
      plotAreaSpPrJs + '</c:plotArea><c:plotVisOnly val="0"/><c:dispBlanksAs val="gap"/></c:chart>' +
      '<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="6350"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln></c:spPr></c:chartSpace>';

    // Chart 2: Live Deviated Vertical Section (VS vs TVD inverted)
    const chart2Xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<c:date1904 val="0"/><c:lang val="en-US"/><c:roundedCorners val="0"/>' +
      '<c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="1100" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill><a:latin typeface="Calibri"/></a:rPr><a:t>VERTICAL SECTION PROFILE (TVD vs VS — LIVE FROM DEVIATION SURVEY)</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>' +
      '<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>' +
      buildScatterSerXmlJs({ nameCached: 'Well ' + c.header.well + ' Path', xFormula: SD + '!$E$2:$E$' + devDataEnd, yFormula: SD + '!$F$2:$F$' + devDataEnd, xCache: vsC, yCache: tvdC, lineColorHex: '1D4ED8', lineWidthPt: 2.75, markerSymbol: 'circle', markerSize: 4, markerColorHex: '1D4ED8' }, 0) +
      '<c:axId val="200101"/><c:axId val="200102"/></c:scatterChart>' +
      '<c:valAx><c:axId val="200101"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="#,##0&quot;\'&quot;" sourceLinked="0"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="high"/><c:crossAx val="200102"/><c:crosses val="max"/><c:crossBetween val="midCat"/></c:valAx>' +
      '<c:valAx><c:axId val="200102"/><c:scaling><c:orientation val="maxMin"/><c:min val="0"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="#,##0&quot;\'&quot;" sourceLinked="0"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="200101"/><c:crosses val="autoZero"/><c:crossBetween val="midCat"/></c:valAx>' +
      '<c:spPr><a:solidFill><a:srgbClr val="FAFCFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="94A3B8"/></a:solidFill></a:ln></c:spPr></c:plotArea><c:plotVisOnly val="0"/><c:dispBlanksAs val="gap"/></c:chart>' +
      '<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln></c:spPr></c:chartSpace>';

    // Chart 3: Live Horizontal Plan View (East vs North)
    const chart3Xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<c:date1904 val="0"/><c:lang val="en-US"/><c:roundedCorners val="0"/>' +
      '<c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="1050" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill><a:latin typeface="Calibri"/></a:rPr><a:t>HORIZONTAL PLAN VIEW (E/W vs N/S)</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>' +
      '<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>' +
      buildScatterSerXmlJs({ nameCached: 'Horizontal Plan', xFormula: SD + '!$G$2:$G$' + devDataEnd, yFormula: SD + '!$H$2:$H$' + devDataEnd, xCache: eastC, yCache: northC, lineColorHex: '0F766E', lineWidthPt: 2.5, markerSymbol: 'circle', markerSize: 4, markerColorHex: '0F766E' }, 0) +
      '<c:axId val="300101"/><c:axId val="300102"/></c:scatterChart>' +
      '<c:valAx><c:axId val="300101"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="#,##0&quot;\'&quot;" sourceLinked="0"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:crossAx val="300102"/><c:crosses val="autoZero"/><c:crossBetween val="midCat"/></c:valAx>' +
      '<c:valAx><c:axId val="300102"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="#,##0&quot;\'&quot;" sourceLinked="0"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:crossAx val="300101"/><c:crosses val="autoZero"/><c:crossBetween val="midCat"/></c:valAx>' +
      '<c:spPr><a:solidFill><a:srgbClr val="FAFCFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="94A3B8"/></a:solidFill></a:ln></c:spPr></c:plotArea><c:plotVisOnly val="0"/><c:dispBlanksAs val="gap"/></c:chart>' +
      '<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln></c:spPr></c:chartSpace>';

    const stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<numFmts count="5">' +
      '<numFmt numFmtId="164" formatCode="General&quot; ft&quot;"/>' +
      '<numFmt numFmtId="165" formatCode="#,##0.00&quot;\' MD&quot;"/>' +
      '<numFmt numFmtId="166" formatCode="0.0&quot;°&quot;"/>' +
      '<numFmt numFmtId="167" formatCode="#,##0.00&quot; ft&quot;"/>' +
      '<numFmt numFmtId="168" formatCode="#,##0.00"/>' +
      '</numFmts>' +
      '<fonts count="16">' +
      '<font><sz val="10.5"/><color rgb="FF0F172A"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="18"/><color rgb="FF14532D"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="16"/><color rgb="FF0F172A"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="9.5"/><color rgb="FF334155"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="10.5"/><color rgb="FF0F172A"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="9.5"/><color rgb="FF1E293B"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="10.5"/><color rgb="FF1D4ED8"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="10"/><color rgb="FF15803D"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="13.5"/><color rgb="FF0F172A"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="13.5"/><color rgb="FF1D4ED8"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="11.5"/><color rgb="FF0F172A"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="10.5"/><color rgb="FF166534"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="10.5"/><color rgb="FF334155"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="10.5"/><color rgb="FF92400E"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="9.5"/><color rgb="FF1E293B"/><name val="Calibri"/></font>' +
      '</fonts>' +
      '<fills count="18">' +
      '<fill><patternFill patternType="none"/></fill>' +
      '<fill><patternFill patternType="gray125"/></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FF14532D"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FF0F172A"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FF1E293B"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FF334155"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FF475569"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FF0284C7"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFD97706"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FF1D4ED8"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFFEF9C3"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFEFF6FF"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFDCFCE7"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFFFFBEB"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FF065F46"/></patternFill></fill>' +
      '</fills>' +
      '<borders count="5">' +
      '<border><left/><right/><top/><bottom/><diagonal/></border>' +
      '<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>' +
      '<border><left/><right/><top/><bottom style="medium"><color rgb="FF0F172A"/></bottom><diagonal/></border>' +
      '<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FF0F172A"/></top><bottom style="medium"><color rgb="FF0F172A"/></bottom><diagonal/></border>' +
      '<border><left/><right/><top style="medium"><color rgb="FF0F172A"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>' +
      '</borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="54">' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="0" fontId="0" fillId="2" borderId="0" xfId="0" applyFill="1"/>' +
      '<xf numFmtId="0" fontId="1" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="3" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="4" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="5" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="5" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
      '<xf numFmtId="166" fontId="6" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFill="1" applyBorder="1"/>' +
      '<xf numFmtId="0" fontId="4" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="7" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="164" fontId="8" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="165" fontId="9" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="0" fontId="10" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="11" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="0" fontId="11" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="0" fontId="11" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="0" fontId="11" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="3" fontId="0" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="0" fontId="4" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="168" fontId="0" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="0" fontId="11" fillId="9" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="11" fillId="10" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="11" fillId="11" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="11" fillId="12" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="4" fillId="13" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="3" fontId="4" fillId="13" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="0" fontId="6" fillId="14" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="3" fontId="6" fillId="14" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="168" fontId="4" fillId="5" borderId="3" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="165" fontId="6" fillId="5" borderId="3" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="167" fontId="6" fillId="5" borderId="3" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="0" fontId="12" fillId="15" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="3" fontId="12" fillId="15" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="0" fontId="13" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="3" fontId="13" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="0" fontId="14" fillId="16" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="3" fontId="14" fillId="16" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="0" fontId="11" fillId="17" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="12" fillId="15" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="168" fontId="12" fillId="15" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" shrinkToFit="1"/></xf>' +
      '<xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="12" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="3" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1"/>' +
      '<xf numFmtId="0" fontId="5" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="15" fillId="5" borderId="4" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="15" fillId="5" borderId="4" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="4" fillId="13" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="6" fillId="14" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '</cellXfs>' +
      '</styleSheet>';

    // Sheet 1 Drawing: Official Logo (clean square proportion centered in K2:L5) + LIVE Native Excel Chart in A8:D{frameBottomRow}
    let anchorsXml = '';
    const drRels = [];
    const mediaEntries = [];
    let nextRid = 1;
    let nextPicId = 2;

    if (logoBytes) {
      const rid = 'rId' + nextRid++;
      drRels.push('<Relationship Id="' + rid + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/>');
      mediaEntries.push({ name: 'xl/media/image1.png', data: logoBytes });
      anchorsXml += '<xdr:oneCellAnchor>' +
        '<xdr:from><xdr:col>10</xdr:col><xdr:colOff>620000</xdr:colOff><xdr:row>1</xdr:row><xdr:rowOff>55000</xdr:rowOff></xdr:from>' +
        '<xdr:ext cx="880000" cy="920000"/>' +
        '<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="' + (nextPicId++) + '" name="El Hamra Logo"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>' +
        '<xdr:blipFill><a:blip r:embed="' + rid + '"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>' +
        '<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="880000" cy="920000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>' +
        '<xdr:clientData/></xdr:oneCellAnchor>';
    }

    const chart1Rid = 'rId' + nextRid++;
    drRels.push('<Relationship Id="' + chart1Rid + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart1.xml"/>');
    anchorsXml += buildChartAnchorJs(chart1Rid, nextPicId++, 'Live Wellbore Sketch Chart', 0, 7, 4, frameBottomRow);

    const drawingXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      anchorsXml + '</xdr:wsDr>';

    // Sheet 3: Deviated Sketch with LIVE Formula KPI Bar + TWO Live Native Excel Charts (VS & Plan)
    const devRowsXml = [];
    devRowsXml.push('<row r="1" ht="28" customHeight="1">' + xlCellStr(1, 1, 'WELL ' + c.header.well + ' (' + (c.header.field || '').toUpperCase() + ') — DEVIATED WELLBORE TRAJECTORY SKETCH (LIVE)', 18) + '</row>');
    devRowsXml.push('<row r="2" ht="22" customHeight="1">' + [
      xlCellStr(1, 2, 'TD MD:', 4),
      xlCellFormula(2, 2, 'MAX(' + S2 + '!A' + svStartRow + ':A' + svFormulaEndRow + ')', Math.round(traj.tdMdFt), 13),
      xlCellStr(3, 2, 'TD TVD:', 4),
      xlCellFormula(4, 2, 'MAX(' + S2 + '!D' + svStartRow + ':D' + svFormulaEndRow + ')', Math.round(traj.tdTvdFt), 13),
      xlCellStr(5, 2, 'MAX INC:', 4),
      xlCellFormula(6, 2, 'MAX(' + S2 + '!B' + svStartRow + ':B' + svFormulaEndRow + ')', Number(traj.maxIncDeg.toFixed(1)), 8),
      xlCellStr(7, 2, 'STATIONS:', 4),
      xlCellFormula(8, 2, 'COUNT(' + S2 + '!A' + svStartRow + ':A' + svFormulaEndRow + ')', traj.stations.length, 22),
      xlCellStr(9, 2, 'MAX VS:', 4),
      xlCellFormula(10, 2, 'MAX(' + S2 + '!G' + svStartRow + ':G' + svFormulaEndRow + ')', Math.round(traj.bottomVsFt), 13),
      xlCellStr(11, 2, 'MAX DLS:', 4),
      xlCellFormula(12, 2, 'MAX(' + S2 + '!H' + svStartRow + ':H' + svFormulaEndRow + ')', Number(traj.maxDls.toFixed(2)), 24)
    ].join('') + '</row>');
    for (let dr = 3; dr <= 42; dr++) {
      devRowsXml.push('<row r="' + dr + '" ht="16.5" customHeight="1"/>');
    }
    const sheet3Xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
      '<sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="16.5"/>' +
      '<cols><col min="1" max="12" width="13.5" customWidth="1"/></cols>' +
      '<sheetData>' + devRowsXml.join('') + '</sheetData>' +
      '<mergeCells count="1"><mergeCell ref="A1:L1"/></mergeCells>' +
      '<pageMargins left="0.25" right="0.25" top="0.25" bottom="0.25" header="0.1" footer="0.1"/>' +
      '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="1"/>' +
      '<drawing r:id="rId1"/>' +
      '</worksheet>';

    const drawing2Xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      buildChartAnchorJs('rId1', 200, 'Live Vertical Section Profile', 0, 2, 8, 41) +
      buildChartAnchorJs('rId2', 201, 'Live Horizontal Plan View', 8, 2, 12, 41) +
      '</xdr:wsDr>';

    const zipBytes = buildZip([
      {
        name: '[Content_Types].xml',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Default Extension="png" ContentType="image/png"/>' +
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
          '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
          '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
          '<Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
          '<Override PartName="/xl/worksheets/sheet4.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
          '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
          '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>' +
          '<Override PartName="/xl/drawings/drawing2.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>' +
          '<Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>' +
          '<Override PartName="/xl/charts/chart2.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>' +
          '<Override PartName="/xl/charts/chart3.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>' +
          '</Types>'
      },
      {
        name: '_rels/.rels',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
          '</Relationships>'
      },
      {
        name: 'xl/workbook.xml',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
          '<sheets>' +
          '<sheet name="Proposed Wellbore Sketch" sheetId="1" r:id="rId1"/>' +
          '<sheet name="Deviation Survey" sheetId="2" r:id="rId2"/>' +
          '<sheet name="Deviated Sketch" sheetId="3" r:id="rId3"/>' +
          '<sheet name="SketchData" sheetId="4" state="hidden" r:id="rId5"/>' +
          '</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>'
      },
      {
        name: 'xl/_rels/workbook.xml.rels',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
          '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>' +
          '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>' +
          '<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
          '<Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet4.xml"/>' +
          '</Relationships>'
      },
      { name: 'xl/styles.xml', data: stylesXml },
      { name: 'xl/worksheets/sheet1.xml', data: sheet1Xml },
      {
        name: 'xl/worksheets/_rels/sheet1.xml.rels',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>' +
          '</Relationships>'
      },
      { name: 'xl/worksheets/sheet2.xml', data: sheet2Xml },
      { name: 'xl/worksheets/sheet3.xml', data: sheet3Xml },
      { name: 'xl/worksheets/sheet4.xml', data: sheet4Xml },
      {
        name: 'xl/worksheets/_rels/sheet3.xml.rels',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing2.xml"/>' +
          '</Relationships>'
      },
      { name: 'xl/drawings/drawing1.xml', data: drawingXml },
      {
        name: 'xl/drawings/_rels/drawing1.xml.rels',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          drRels.join('') +
          '</Relationships>'
      },
      { name: 'xl/drawings/drawing2.xml', data: drawing2Xml },
      {
        name: 'xl/drawings/_rels/drawing2.xml.rels',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart2.xml"/>' +
          '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart3.xml"/>' +
          '</Relationships>'
      },
      { name: 'xl/charts/chart1.xml', data: chart1Xml },
      ...(bgPngBytes ? [
        { name: 'xl/media/wellbore_bg.png', data: bgPngBytes },
        {
          name: 'xl/charts/_rels/chart1.xml.rels',
          data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/wellbore_bg.png"/>' +
            '</Relationships>'
        }
      ] : []),
      { name: 'xl/charts/chart2.xml', data: chart2Xml },
      { name: 'xl/charts/chart3.xml', data: chart3Xml },
      ...mediaEntries
    ]);

    const safeWellFile = String(c.header.well || 'Well').replace(/[^A-Za-z0-9_-]+/g, '_');
    dlBlob(
      new Blob([zipBytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      'Well_' + safeWellFile + '_Live_Wellbore_Workbook.xlsx'
    );
    showToast('Live Dynamic Excel (.xlsx) downloaded — edit Joints, Pump Specs, RKB or Survey to update charts LIVE!');
  };

  window.saveUpdatedHtml = function() {
    document.getElementById('wellbore-state-json').textContent = JSON.stringify(state)
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
    const serialized = '<!DOCTYPE html>\n' + document.documentElement.outerHTML;
    const safeWellFile = String(state.header.well || 'Well').replace(/[^A-Za-z0-9_-]+/g, '_');
    dlBlob(new Blob([serialized], { type: 'text/html;charset=utf-8' }), 'Well_' + safeWellFile + '_Editable_Platform.html');
    showToast('Updated Editable HTML saved!');
  };

  refreshAll();
})();`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>WBS Design — Well ${titleWell} Editable Wellbore Platform</title>
<style>
  :root {
    --bg: #f1f5f9;
    --panel: #ffffff;
    --ink: #0f172a;
    --muted: #64748b;
    --border: #cbd5e1;
    --brand: #0c4a2e;
    --brand-hover: #065f46;
    --accent: #1d4ed8;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif;
    background: var(--bg);
    color: var(--ink);
    font-size: 13px;
  }
  .mono { font-family: "Consolas", "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
  .topbar {
    position: sticky; top: 0; z-index: 40;
    background: #0f172a; color: #fff;
    padding: 10px 16px;
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
    border-bottom: 2px solid var(--brand);
  }
  .brand-block { display: flex; align-items: center; gap: 10px; }
  .brand-block img { width: 32px; height: 36px; object-fit: contain; background: #fff; border-radius: 4px; padding: 2px; }
  .brand-title { font-weight: 800; font-size: 14px; letter-spacing: 0.02em; }
  .brand-sub { font-size: 11px; color: #94a3b8; }
  .toolbar-group { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .btn {
    display: inline-flex; align-items: center; gap: 5px;
    padding: 6px 11px; border-radius: 6px; border: 1px solid #334155;
    background: #1e293b; color: #f8fafc; font-size: 12px; font-weight: 600;
    cursor: pointer; transition: background 0.15s; white-space: nowrap;
  }
  .btn:hover { background: #334155; }
  .btn.active { background: #2563eb; border-color: #3b82f6; color: #fff; }
  .btn.excel { background: #047857; border-color: #059669; }
  .btn.excel:hover { background: #065f46; }
  .btn.word { background: #1d4ed8; border-color: #2563eb; }
  .btn.word:hover { background: #1e40af; }
  .btn.pdf { background: #b91c1c; border-color: #dc2626; }
  .btn.pdf:hover { background: #991b1b; }
  .btn.savehtml { background: #0c4a2e; border-color: #15803d; }
  .btn.savehtml:hover { background: #14532d; }
  .btn-sm {
    padding: 4px 8px; border-radius: 5px; border: 1px solid var(--border);
    background: #fff; color: var(--ink); font-size: 11px; font-weight: 600;
    cursor: pointer;
  }
  .btn-sm:hover { background: #f8fafc; }
  .btn-sm.danger { color: #b91c1c; border-color: #fecaca; }
  .btn-sm.danger:hover { background: #fef2f2; }
  .btn-sm.primary { background: #0f172a; color: #fff; border-color: #0f172a; }
  .workspace {
    display: grid; grid-template-columns: 440px 1fr; gap: 16px;
    max-width: 1680px; margin: 16px auto; padding: 0 16px 32px;
    align-items: start;
  }
  .workspace.editor-hidden { grid-template-columns: 1fr; }
  .workspace.editor-hidden .editor-pane { display: none; }
  @media (max-width: 1120px) {
    .workspace { grid-template-columns: 1fr; }
  }
  .editor-pane {
    background: var(--panel); border: 1px solid var(--border); border-radius: 10px;
    overflow: hidden; box-shadow: 0 1px 3px rgba(15,23,42,0.06);
  }
  .tabs {
    display: grid; grid-template-columns: repeat(4, 1fr);
    background: #f8fafc; border-bottom: 1px solid var(--border);
  }
  .tab-btn {
    padding: 9px 4px; border: none; background: transparent;
    font-size: 11px; font-weight: 700; color: var(--muted);
    cursor: pointer; border-bottom: 2px solid transparent; white-space: nowrap;
  }
  .tab-btn.active { color: var(--brand); border-bottom-color: var(--brand); background: #fff; }
  .step-banner {
    background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 7px; padding: 8px 10px;
    margin-bottom: 10px; display: flex; flex-direction: column; gap: 2px;
  }
  .step-banner b { font-size: 12px; color: #0f172a; }
  .step-banner span { font-size: 10.8px; color: #475569; }
  .cat-label {
    font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em;
    color: #475569; margin: 7px 0 3px;
  }
  .step-nav {
    display: flex; align-items: center; justify-content: space-between;
    margin-top: 12px; padding-top: 10px; border-top: 1px solid #e2e8f0;
  }
  .editor-body { padding: 12px; max-height: calc(100vh - 150px); overflow-y: auto; }
  .field-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 12px; }
  .field label { display: block; font-size: 10.5px; font-weight: 700; color: var(--muted); margin-bottom: 2px; text-transform: uppercase; }
  .field input, .field select, textarea {
    width: 100%; padding: 5px 7px; border: 1px solid var(--border); border-radius: 5px;
    font-size: 12px; color: var(--ink); background: #fff;
  }
  .section-head {
    display: flex; align-items: center; justify-content: space-between;
    margin: 12px 0 6px; padding-bottom: 4px; border-bottom: 1px solid #e2e8f0;
    font-weight: 800; font-size: 12px; color: var(--ink);
  }
  .palette { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 8px; }
  .chip-btn {
    padding: 3px 7px; font-size: 11px; font-weight: 600; border-radius: 5px;
    border: 1px solid #cbd5e1; background: #f8fafc; color: #0f172a; cursor: pointer;
  }
  .chip-btn:hover { background: #e2e8f0; }
  .item-card {
    border: 1px solid #e2e8f0; border-radius: 7px; padding: 7px; margin-bottom: 6px;
    background: #fcfdff;
  }
  .item-row { display: flex; align-items: center; gap: 5px; margin-bottom: 4px; }
  .item-row input, .item-row select {
    padding: 3px 5px; border: 1px solid #cbd5e1; border-radius: 4px; font-size: 11.5px;
  }
  .status-group { display: inline-flex; border: 1px solid #cbd5e1; border-radius: 5px; overflow: hidden; }
  .status-btn {
    border: none; padding: 3px 7px; font-size: 10.5px; font-weight: 700; cursor: pointer; background: #fff; color: #475569;
  }
  .status-btn.s-Producing { background: #15803d; color: #fff; }
  .status-btn.s-Isolated { background: #64748b; color: #fff; }
  .status-btn.s-Cemented { background: #334155; color: #fff; }
  .status-btn.s-Proposed { background: #d97706; color: #fff; }
  .preview-pane {
    background: var(--panel); border: 1px solid var(--border); border-radius: 10px;
    padding: 14px; box-shadow: 0 2px 8px rgba(15,23,42,0.06);
  }
  .preview-pane svg { width: 100%; height: auto; display: block; background: #fff; }
  .kpi-ribbon {
    display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; margin-bottom: 12px;
  }
  @media (max-width: 820px) { .kpi-ribbon { grid-template-columns: repeat(3, 1fr); } }
  .kpi-card {
    border: 1px solid #e2e8f0; border-radius: 7px; padding: 7px 9px; background: #f8fafc;
  }
  .kpi-lbl { font-size: 10px; font-weight: 700; color: var(--muted); text-transform: uppercase; }
  .kpi-val { font-size: 14px; font-weight: 800; color: var(--ink); margin-top: 2px; }
  .toast {
    position: fixed; bottom: 18px; right: 18px; z-index: 60;
    background: #0f172a; color: #fff; padding: 9px 14px; border-radius: 7px;
    font-size: 12px; font-weight: 600; box-shadow: 0 6px 20px rgba(0,0,0,0.22);
    display: none;
  }
  @media print {
    @page { size: A4 portrait; margin: 6mm; }
    body { background: #fff; }
    .topbar, .editor-pane, .no-print, .toast { display: none !important; }
    .workspace { display: block; margin: 0; padding: 0; max-width: none; }
    .preview-pane { border: none; box-shadow: none; padding: 0; }
  }
</style>
</head>
<body>
<header class="topbar">
  <div class="brand-block">
    <img id="brandLogoImg" alt="El Hamra Oil" style="display:none" />
    <div>
      <div class="brand-title">WBS DESIGN — EDITABLE WELLBORE PLATFORM</div>
      <div class="brand-sub" id="topSubline">Offline Interactive HTML · Live SVG · Export Excel / PDF / Word / Images</div>
    </div>
  </div>
  <div class="toolbar-group">
    <button type="button" class="btn" style="background:#0369a1;border-color:#0284c7;" onclick="newBlankWell()">+ New Blank Well</button>
    <button type="button" class="btn active" id="btnModeVertical" onclick="setViewMode('vertical')">Vertical A4 Sketch</button>
    <button type="button" class="btn" id="btnModeDeviated" onclick="setViewMode('deviated')">Deviated Trajectory</button>
    <button type="button" class="btn" id="btnToggleEditor" onclick="toggleEditor()">Hide Editor</button>
    <span style="width:1px;height:20px;background:#334155;margin:0 2px;"></span>
    <button type="button" class="btn excel" onclick="exportExcelXlsx()">Excel (.xlsx)</button>
    <button type="button" class="btn word" onclick="exportWordDoc()">Word (.doc)</button>
    <button type="button" class="btn pdf" onclick="window.print()">PDF / Print</button>
    <button type="button" class="btn" onclick="exportPng()">PNG 300 DPI</button>
    <button type="button" class="btn" onclick="exportSvg()">SVG</button>
    <button type="button" class="btn savehtml" onclick="saveUpdatedHtml()">Save HTML</button>
  </div>
</header>

<main class="workspace" id="workspaceRoot">
  <aside class="editor-pane">
    <div class="tabs">
      <button type="button" class="tab-btn active" id="tab-survey" onclick="setTab('survey')">1. Survey</button>
      <button type="button" class="tab-btn" id="tab-well" onclick="setTab('well')">2. Well &amp; Csg</button>
      <button type="button" class="tab-btn" id="tab-tubing" onclick="setTab('tubing')">3. String</button>
      <button type="button" class="tab-btn" id="tab-pump" onclick="setTab('pump')">4. Pump</button>
    </div>
    <div class="editor-body" id="editorBody"></div>
    <div style="padding:10px 12px;border-top:1px solid #e2e8f0;background:#f8fafc;display:flex;justify-content:space-between;align-items:center;gap:8px;">
      <span style="font-size:11px;color:#475569;font-weight:600;">Click any label on sketch to edit text</span>
      <button type="button" class="btn excel" style="padding:7px 14px;" onclick="applyAndViewSketch()">Save &amp; Apply Sketch</button>
    </div>
  </aside>

  <section class="preview-pane">
    <div class="kpi-ribbon no-print" id="kpiRibbon"></div>
    <div id="calloutEditBar" class="no-print" style="display:none;margin-bottom:10px;padding:10px 12px;background:#eff6ff;border:2px solid #2563eb;border-radius:8px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <strong style="font-size:12px;color:#1e3a8a;">Edit Text on Wellbore Sketch</strong>
        <div style="display:flex;gap:5px;">
          <button type="button" class="btn-sm" onclick="resetCalloutEdit()">Reset Auto</button>
          <button type="button" class="btn-sm" onclick="closeCalloutEdit()">Cancel</button>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:6px;align-items:center;">
        <input id="coTitleInput" type="text" placeholder="Main Label" style="padding:6px 8px;border:1px solid #93c5fd;border-radius:5px;font-size:12px;font-weight:700;" onkeydown="if(event.key==='Enter')saveCalloutEdit();if(event.key==='Escape')closeCalloutEdit();"/>
        <input id="coSubInput" type="text" placeholder="Sub-Label / Depth" style="padding:6px 8px;border:1px solid #93c5fd;border-radius:5px;font-size:12px;font-family:monospace;" onkeydown="if(event.key==='Enter')saveCalloutEdit();if(event.key==='Escape')closeCalloutEdit();"/>
        <button type="button" class="btn excel" onclick="saveCalloutEdit()">Save Text</button>
      </div>
    </div>
    <div id="svgHost"></div>
  </section>
</main>

<div class="toast" id="toastBox"></div>

<script id="wellbore-state-json" type="application/json">${safeStateJson}</script>
<script id="wellbore-logo-json" type="application/json">${safeLogoJson}</script>
<script id="wellbore-tubing-catalog-json" type="application/json">${safeTubingCatalogJson}</script>
<script id="wellbore-hanger-catalog-json" type="application/json">${safeHangerCatalogJson}</script>
<script id="wellbore-casing-catalog-json" type="application/json">${safeCasingCatalogJson}</script>
<script id="wellbore-tool-catalog-json" type="application/json">${safeToolCatalogJson}</script>
<script id="wellbore-packer-catalog-json" type="application/json">${safePackerCatalogJson}</script>
<script id="wellbore-pump-surface-catalog-json" type="application/json">${safePumpSurfaceCatalogJson}</script>
<script id="wellbore-pump-part-catalog-json" type="application/json">${safePumpPartCatalogJson}</script>
<script id="wellbore-barrier-catalog-json" type="application/json">${safeBarrierCatalogJson}</script>
<script id="wellbore-open-hole-sizes-json" type="application/json">${safeOpenHoleSizesJson}</script>
<script>
${scriptBody}
</script>
</body>
</html>`;
}

export function exportStandaloneEditableHtml(
  model: CompletionModel,
  logoDataUrl: string | null
): string {
  const html = buildStandaloneEditableHtml(model, logoDataUrl);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const safeWell = model.header.well.replace(/[^A-Za-z0-9_-]+/g, '_');
  const link = document.createElement('a');
  link.href = url;
  link.download = `Well_${safeWell}_Editable_Platform.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return url;
}

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  BARRIER_LIBRARY,
  BarrierKind,
  CompletionModel,
  ComputedCompletionModel,
  EQUIPMENT_LIBRARY,
  EditableBarrierRow,
  EditableCasingRow,
  EditableOpenHoleRow,
  EditablePerfRow,
  EditablePumpSpecRow,
  EditablePumpSpecs,
  EditableTubingRow,
  HoleBranch,
  PerfStatus,
  SrpSeatMode,
  TubingComponentKind,
  createDefaultPcpSpecs,
  createDefaultPumpSpecs,
  createDefaultSrpSpecs,
  detectPumpSpecsLiftMode,
  getPerfStatusPalette,
  inferStandardRodLengthFt,
  insertSrpAtPsn,
  isRodCountablePumpRow,
  relocateSrpToPsn,
} from '../types/completionState';
import {
  COMPLETION_MATERIAL_GRADES,
  PUMP_PART_CATALOG,
  PUMP_SURFACE_EQUIPMENT_CATALOG,
  PumpLiftSystem,
  STANDARD_BARRIER_CATALOG,
  STANDARD_CASING_CATALOG,
  STANDARD_COMPLETION_TOOL_CATALOG,
  STANDARD_HANGER_CATALOG,
  STANDARD_OPEN_HOLE_SIZES,
  STANDARD_PACKER_CATALOG,
  STANDARD_TOOL_SIZES,
  STANDARD_TUBING_CATALOG,
  buildSizedEquipmentFromCatalog,
  detectPumpLiftSystem,
  getApiTubingDriftId,
  getBarrierCatalogForKind,
  getGoverningApiSpecLabel,
  getLiftSurfaceEquipmentMeta,
  getStandardSpecsForKind,
  resolvePackerOperationalInfo,
  resolveToolDriftIdIn,
  suggestBitSizeBelowCasing,
  suggestHoleSizeForCasingInside,
} from '../data/oilfieldCatalog';
import { ComputedTrajectory } from '../utils/directionalSurvey';
import {
  getCasingRunInfo,
  isLinerCapableSize,
  parseFractionInches,
} from '../utils/wellboreGeometry';
import { DeviationSurveyEditor } from './DeviationSurveyEditor';

export type EditorTab = 'survey' | 'well' | 'equipment' | 'pump_specs';

// Precomputed static catalog buckets hoisted outside React render loops for smooth typing performance
const PACKER_VENDOR_ORDER = [
  'SLB',
  'Halliburton',
  'Baker Hughes',
  'Weatherford',
  'D&L Oil Tools',
  'NOV',
  'TAQA',
  'Oilserv',
  'Forum',
];

const PACKER_OPTGROUPS_PRECOMPUTED: { label: string; items: typeof STANDARD_PACKER_CATALOG }[] = (() => {
  const groups: { label: string; items: typeof STANDARD_PACKER_CATALOG }[] = [];
  const giantPackers = STANDARD_PACKER_CATALOG.filter((p) =>
    (p.vendor ?? '').toLowerCase().includes('giant')
  );
  if (giantPackers.length > 0) {
    groups.push({ label: 'Giant Oil Tools', items: giantPackers });
  }
  const espBypassPackers = STANDARD_PACKER_CATALOG.filter(
    (p) => p.packerProfile === 'esp_bypass'
  );
  if (espBypassPackers.length > 0) {
    groups.push({ label: 'ESP Feed-Through / Bypass Packers', items: espBypassPackers });
  }

  const remainingByVendor = new Map<string, typeof STANDARD_PACKER_CATALOG>();
  for (const p of STANDARD_PACKER_CATALOG) {
    const v = p.vendor ?? 'API 11D1 Standard';
    if (v.toLowerCase().includes('giant') || p.packerProfile === 'esp_bypass') continue;
    const bucket = remainingByVendor.get(v) ?? [];
    bucket.push(p);
    remainingByVendor.set(v, bucket);
  }

  const orderedVendors = Array.from(remainingByVendor.keys()).sort((a, b) => {
    if (a === 'API 11D1 Standard') return 1;
    if (b === 'API 11D1 Standard') return -1;
    const ia = PACKER_VENDOR_ORDER.indexOf(a);
    const ib = PACKER_VENDOR_ORDER.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });

  for (const v of orderedVendors) {
    const items = remainingByVendor.get(v);
    if (items && items.length > 0) {
      groups.push({
        label: v === 'SLB' ? 'SLB (Schlumberger)' : v === 'API 11D1 Standard' ? 'API 11D1 Standard Packers' : v,
        items,
      });
    }
  }
  return groups;
})();

const TOOL_VENDOR_ORDER = [
  'Giant Oil Tools',
  'SLB',
  'Halliburton',
  'Baker Hughes',
  'Weatherford',
  'D&L Oil Tools',
  'NOV',
  'TAQA',
  'Oilserv',
  'Forum',
  'Alkhorayef',
  'Summit ESP',
  'Borets',
  'Novomet',
  'Lufkin',
  'Kudu',
  'PCM',
];
const HANGER_GROUPS_PRECOMPUTED = Array.from(
  new Set(STANDARD_HANGER_CATALOG.map((h) => h.group ?? 'API 6A Tubing Hangers'))
).map((grp) => ({
  group: grp,
  items: STANDARD_HANGER_CATALOG.filter(
    (h) => (h.group ?? 'API 6A Tubing Hangers') === grp
  ),
}));

export interface SelectedSketchElement {
  category: 'tubing' | 'casing' | 'perf' | 'barrier';
  id: string;
  nonce: number;
}

export interface DiagramCalloutSummary {
  id: string;
  defaultTitle: string;
  defaultSub: string;
  colorHex: string;
}

interface CompletionLiveEditorProps {
  model: CompletionModel;
  computed: ComputedCompletionModel;
  trajectory: ComputedTrajectory;
  onChange: (next: CompletionModel) => void;
  onReset?: () => void;
  onSaveAndViewSketch?: () => void;
  onSurveyApplied?: (maxIncDeg: number) => void;
  onTabChange?: (tab: EditorTab) => void;
  saveFeedback?: string | null;
  initialTab?: EditorTab;
  requestedTab?: { tab: EditorTab; nonce: number } | null;
  selectedElement?: SelectedSketchElement | null;
  customLogoUrl?: string | null;
  onUploadLogo?: (file: File) => void;
  onResetLogo?: () => void;
  onSaveDefaultCompany?: (companyName: string) => void;
}

interface ParsedDmsState {
  deg: string;
  min: string;
  sec: string;
  hemi: 'N' | 'S' | 'E' | 'W';
}

function parseDmsOrDecimalString(raw: string, axis: 'lat' | 'lon'): ParsedDmsState {
  const defaultHemi: 'N' | 'S' | 'E' | 'W' = axis === 'lat' ? 'N' : 'E';
  const negHemi: 'N' | 'S' | 'E' | 'W' = axis === 'lat' ? 'S' : 'W';
  const maxDeg = axis === 'lat' ? 90 : 180;
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { deg: '', min: '', sec: '', hemi: defaultHemi };
  }

  const hemiMatch =
    axis === 'lat' ? trimmed.match(/[NS]/i) : trimmed.match(/[EW]/i);
  const isNegative = /^\s*-/.test(trimmed);
  const hemi = (
    hemiMatch
      ? hemiMatch[0].toUpperCase()
      : isNegative
      ? negHemi
      : defaultHemi
  ) as 'N' | 'S' | 'E' | 'W';

  const nums = trimmed.match(/\d+(?:\.\d+)?/g);
  if (!nums || nums.length === 0) {
    return { deg: '', min: '', sec: '', hemi };
  }

  if (nums.length === 1 && nums[0].includes('.')) {
    const absDec = Math.min(maxDeg, Math.abs(Number(nums[0]) || 0));
    let d = Math.floor(absDec);
    const remMin = (absDec - d) * 60;
    let m = Math.floor(remMin);
    let s = Number(((remMin - m) * 60).toFixed(3));
    if (s >= 60) {
      s = 0;
      m += 1;
    }
    if (m >= 60) {
      m = 0;
      d = Math.min(maxDeg, d + 1);
    }
    return {
      deg: String(d),
      min: String(m),
      sec: String(Number(s.toFixed(3))),
      hemi,
    };
  }

  if (nums.length === 2 && nums[1].includes('.')) {
    let d = Math.min(maxDeg, Math.max(0, Math.floor(Number(nums[0]) || 0)));
    const absMin = Math.min(59.999999, Math.max(0, Number(nums[1]) || 0));
    let m = Math.floor(absMin);
    let s = Number(((absMin - m) * 60).toFixed(3));
    if (s >= 60) {
      s = 0;
      m += 1;
    }
    if (m >= 60) {
      m = 0;
      d = Math.min(maxDeg, d + 1);
    }
    return {
      deg: String(d),
      min: String(m),
      sec: String(Number(s.toFixed(3))),
      hemi,
    };
  }

  const rawD = Math.min(maxDeg, Math.max(0, Math.floor(Number(nums[0]) || 0)));
  const rawM =
    nums[1] !== undefined
      ? Math.min(59, Math.max(0, Math.floor(Number(nums[1]) || 0)))
      : '';
  const rawS =
    nums[2] !== undefined
      ? String(Math.min(59.999, Math.max(0, Number(Number(nums[2]).toFixed(3)) || 0)))
      : '';

  return {
    deg: String(rawD),
    min: rawM === '' ? '' : String(rawM),
    sec: rawS,
    hemi,
  };
}

function formatDmsParts(parts: ParsedDmsState): string {
  const d = parts.deg.trim();
  const m = parts.min.trim();
  const s = parts.sec.trim();
  if (!d && !m && !s) return '';
  return `${d || '0'}° ${m || '0'}' ${s || '0'}" ${parts.hemi}`;
}

interface DmsCoordinateInputProps {
  axis: 'lat' | 'lon';
  label: string;
  value: string;
  onChange: (formatted: string) => void;
}

const DmsCoordinateInput: React.FC<DmsCoordinateInputProps> = ({
  axis,
  label,
  value,
  onChange,
}) => {
  const maxDeg = axis === 'lat' ? 90 : 180;
  const hemiOptions: ('N' | 'S' | 'E' | 'W')[] = axis === 'lat' ? ['N', 'S'] : ['E', 'W'];
  const [parts, setParts] = useState<ParsedDmsState>(() =>
    parseDmsOrDecimalString(value, axis)
  );
  const lastEmittedRef = useRef<string>(value);

  useEffect(() => {
    if (value !== lastEmittedRef.current) {
      lastEmittedRef.current = value;
      setParts(parseDmsOrDecimalString(value, axis));
    }
  }, [value, axis]);

  const commit = (next: ParsedDmsState) => {
    setParts(next);
    const formatted = formatDmsParts(next);
    lastEmittedRef.current = formatted;
    onChange(formatted);
  };

  const handleSmartPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').trim();
    if (!pasted) return;
    const nums = pasted.match(/\d+(?:\.\d+)?/g) ?? [];
    const looksCompositeOrDecimal =
      nums.length >= 2 ||
      /[°'"′″NSEWnsew]/.test(pasted) ||
      (nums.length === 1 && (pasted.includes('.') || pasted.startsWith('-')));
    if (looksCompositeOrDecimal) {
      e.preventDefault();
      commit(parseDmsOrDecimalString(pasted, axis));
    }
  };

  const clampDeg = (raw: string): string => {
    const cleaned = raw.replace(/[^0-9]/g, '');
    if (!cleaned) return '';
    const num = Math.min(maxDeg, Math.max(0, parseInt(cleaned, 10)));
    return String(num);
  };

  const clampMin = (raw: string): string => {
    const cleaned = raw.replace(/[^0-9]/g, '');
    if (!cleaned) return '';
    const num = Math.min(59, Math.max(0, parseInt(cleaned, 10)));
    return String(num);
  };

  const clampSec = (raw: string): string => {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    const dotIdx = cleaned.indexOf('.');
    const normalized =
      dotIdx === -1
        ? cleaned
        : `${cleaned.slice(0, dotIdx + 1)}${cleaned.slice(dotIdx + 1).replace(/\./g, '').slice(0, 3)}`;
    if (!normalized) return '';
    if (normalized === '.' || normalized.endsWith('.')) {
      const whole = parseFloat(normalized);
      if (Number.isFinite(whole) && whole > 59) return '59.';
      return normalized;
    }
    const num = parseFloat(normalized);
    if (!Number.isFinite(num)) return '';
    if (num > 59.999) return '59.999';
    return normalized;
  };

  const segInputClass =
    'w-full px-1.5 py-1 text-xs font-mono tabular-nums text-right bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none';

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1">
        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
          {label}
        </label>
        <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500">
          {value ? value : axis === 'lat' ? `30° 36' 59.156" N` : `28° 44' 0.734" E`}
        </span>
      </div>
      <div className="flex items-center gap-1 px-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md focus-within:border-teal-600 dark:focus-within:border-teal-400 focus-within:ring-2 focus-within:ring-teal-600/20">
        <div className="flex items-center flex-1 min-w-[44px]">
          <input
            type="text"
            inputMode="numeric"
            aria-label={`${label} Degrees`}
            value={parts.deg}
            onChange={(e) => commit({ ...parts, deg: clampDeg(e.target.value) })}
            onPaste={handleSmartPaste}
            placeholder={axis === 'lat' ? '30' : '28'}
            title="Degrees (paste decimal degrees or full DMS string to auto-fill)"
            className={segInputClass}
          />
          <span className="text-xs font-mono font-semibold text-slate-400 select-none">°</span>
        </div>
        <div className="flex items-center flex-1 min-w-[42px] border-l border-slate-200/80 dark:border-slate-800 pl-1">
          <input
            type="text"
            inputMode="numeric"
            aria-label={`${label} Minutes`}
            value={parts.min}
            onChange={(e) => commit({ ...parts, min: clampMin(e.target.value) })}
            onPaste={handleSmartPaste}
            placeholder={axis === 'lat' ? '36' : '44'}
            title="Minutes (0–59)"
            className={segInputClass}
          />
          <span className="text-xs font-mono font-semibold text-slate-400 select-none">&apos;</span>
        </div>
        <div className="flex items-center flex-[1.45] min-w-[66px] border-l border-slate-200/80 dark:border-slate-800 pl-1">
          <input
            type="text"
            inputMode="decimal"
            aria-label={`${label} Seconds`}
            value={parts.sec}
            onChange={(e) => commit({ ...parts, sec: clampSec(e.target.value) })}
            onPaste={handleSmartPaste}
            placeholder={axis === 'lat' ? '59.156' : '0.734'}
            title="Seconds (0–59.999)"
            className={segInputClass}
          />
          <span className="text-xs font-mono font-semibold text-slate-400 select-none">&quot;</span>
        </div>
        <div className="border-l border-slate-200/80 dark:border-slate-800 pl-1 shrink-0">
          <select
            aria-label={`${label} Hemisphere`}
            value={parts.hemi}
            onChange={(e) =>
              commit({ ...parts, hemi: e.target.value as 'N' | 'S' | 'E' | 'W' })
            }
            className="py-1 pl-1 pr-1 text-xs font-mono font-bold bg-transparent text-teal-700 dark:text-teal-400 focus:outline-none cursor-pointer"
          >
            {hemiOptions.map((h) => (
              <option key={h} value={h} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                {h}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
};

const TOOL_CATEGORY_GROUPS: {
  key: 'tubular' | 'crossover' | 'valve' | 'packer' | 'bha' | 'pump';
  label: string;
}[] = [
  { key: 'tubular', label: 'Tubulars, Hangers & Pup Joints' },
  { key: 'crossover', label: 'Crossovers (X-Overs)' },
  { key: 'valve', label: 'Flow Control, Safety & Drain Valves' },
  { key: 'packer', label: 'Packers, Seals, Anchors & Safety Joints' },
  { key: 'bha', label: 'Nipples, Gauges, Bypass & Bottomhole (EOT)' },
  { key: 'pump', label: 'Artificial Lift Pumps' },
];

export const CompletionLiveEditor: React.FC<CompletionLiveEditorProps> = ({
  model,
  computed,
  trajectory,
  onChange,
  onSaveAndViewSketch,
  onSurveyApplied,
  onTabChange,
  saveFeedback = null,
  initialTab = 'survey',
  requestedTab = null,
  selectedElement = null,
  customLogoUrl = null,
  onUploadLogo,
  onResetLogo,
  onSaveDefaultCompany,
}) => {
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<EditorTab>(initialTab);
  const [showDocControl, setShowDocControl] = useState<boolean>(false);
  const [selectedToolSize, setSelectedToolSize] = useState<string>('3-1/2"');
  const [selectedToolGrade, setSelectedToolGrade] = useState<string>('L-80');
  const [pendingCasingSpecId, setPendingCasingSpecId] = useState<string | null>(null);
  const [pendingLinerTolFt, setPendingLinerTolFt] = useState<number>(3300);
  const [pendingCasingShoeFt, setPendingCasingShoeFt] = useState<number>(6750);
  const [pendingSrpSeating, setPendingSrpSeating] = useState<{
    psnId: string;
    seatMode: SrpSeatMode;
  } | null>(null);

  const selectTab = (tab: EditorTab) => {
    setActiveTab(tab);
    onTabChange?.(tab);
  };

  // External step jump from Top Navigation or Blank Well button
  useEffect(() => {
    if (!requestedTab) return;
    setActiveTab(requestedTab.tab);
    onTabChange?.(requestedTab.tab);
  }, [requestedTab]);

  // Click-to-edit synchronization from the parametric vector diagram
  useEffect(() => {
    if (!selectedElement) return;
    const targetTab: EditorTab =
      selectedElement.category === 'tubing' ? 'equipment' : 'well';
    setActiveTab(targetTab);
    onTabChange?.(targetTab);
    window.requestAnimationFrame(() => {
      const el = document.getElementById(`editor-row-${selectedElement.id}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  }, [selectedElement]);

  const updateHeader = <K extends keyof CompletionModel['header']>(
    key: K,
    value: CompletionModel['header'][K]
  ) => {
    const nextHeader = { ...model.header, [key]: value };
    let nextTubing = model.tubing;
    if (key === 'rkbFt') {
      const nextRkb = Math.max(0, Number(value) || 0);
      nextHeader.rkbFt = nextRkb;
      nextHeader.kbFt = Number(((Number(nextHeader.glFt) || 0) + nextRkb).toFixed(2));
      nextTubing = model.tubing.map((row) =>
        row.kind === 'datum' ? { ...row, lengthFt: nextRkb } : row
      );
    } else if (key === 'kbFt' || key === 'glFt') {
      const nextRkb = Math.max(
        0,
        Number(((Number(nextHeader.kbFt) || 0) - (Number(nextHeader.glFt) || 0)).toFixed(2))
      );
      nextHeader.rkbFt = nextRkb;
      nextTubing = model.tubing.map((row) =>
        row.kind === 'datum' ? { ...row, lengthFt: nextRkb } : row
      );
    }
    onChange({
      ...model,
      header: nextHeader,
      tubing: nextTubing,
    });
  };

  const renumberTubing = (rows: EditableTubingRow[]): EditableTubingRow[] => {
    let idx = 1;
    return rows.map((r) =>
      r.kind === 'datum' ? { ...r, itemNo: '—' } : { ...r, itemNo: String(idx++) }
    );
  };

  const updateTubingRow = (id: string, patch: Partial<EditableTubingRow>) => {
    const targetRow = model.tubing.find((r) => r.id === id);
    let nextHeader = model.header;
    if (targetRow?.kind === 'datum' && patch.lengthFt !== undefined) {
      const nextRkb = Math.max(0, Number(patch.lengthFt) || 0);
      nextHeader = {
        ...model.header,
        rkbFt: nextRkb,
        kbFt: Number(((Number(model.header.glFt) || 0) + nextRkb).toFixed(2)),
      };
    }
    onChange({
      ...model,
      header: nextHeader,
      tubing: model.tubing.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    });
  };

  const buildSrpRowFromCatalog = (seatMode: SrpSeatMode = 'bottom_hold_down'): EditableTubingRow => {
    const sized = buildSizedEquipmentFromCatalog('srp', selectedToolSize, selectedToolGrade);
    return {
      id: `tbg-srp-${Date.now()}`,
      itemNo: '0',
      joints: sized.joints,
      description: sized.description,
      minId: sized.minId,
      maxOd: sized.maxOd,
      lengthFt: sized.lengthFt,
      kind: 'srp',
      colorHex: sized.colorHex,
      valveState: sized.valveState,
      srpSeatMode: seatMode,
    };
  };

  const confirmAddSrpAtPsn = (psnId: string, seatMode: SrpSeatMode) => {
    const srpRow = buildSrpRowFromCatalog(seatMode);
    onChange({
      ...model,
      tubing: insertSrpAtPsn(model.tubing, srpRow, psnId, seatMode),
    });
    setPendingSrpSeating(null);
  };

  const autoCreatePsnAndSeatSrp = (existingSrpId?: string, seatMode: SrpSeatMode = 'bottom_hold_down') => {
    const sizedPsn = buildSizedEquipmentFromCatalog('psn', selectedToolSize, selectedToolGrade);
    const newPsn: EditableTubingRow = {
      id: `tbg-psn-${Date.now()}`,
      itemNo: '0',
      joints: sizedPsn.joints,
      description: sizedPsn.description,
      minId: sizedPsn.minId,
      maxOd: sizedPsn.maxOd,
      lengthFt: sizedPsn.lengthFt,
      kind: 'psn',
      colorHex: sizedPsn.colorHex,
    };
    if (existingSrpId) {
      const withPsn = [...model.tubing, newPsn];
      onChange({
        ...model,
        tubing: relocateSrpToPsn(withPsn, existingSrpId, newPsn.id, seatMode),
      });
    } else {
      const srpRow = buildSrpRowFromCatalog(seatMode);
      const withPsn = [...model.tubing, newPsn];
      onChange({
        ...model,
        tubing: insertSrpAtPsn(withPsn, srpRow, newPsn.id, seatMode),
      });
    }
    setPendingSrpSeating(null);
  };

  const seatExistingSrpAtPsn = (srpId: string, psnId: string, seatMode: SrpSeatMode) => {
    if (psnId === '__create_psn__') {
      autoCreatePsnAndSeatSrp(srpId, seatMode);
      return;
    }
    if (!psnId) {
      updateTubingRow(srpId, { seatedPsnId: undefined, srpSeatMode: seatMode });
      return;
    }
    onChange({
      ...model,
      tubing: relocateSrpToPsn(model.tubing, srpId, psnId, seatMode),
    });
  };

  const addEquipmentFromTemplate = (kind: TubingComponentKind) => {
    // Sucker Rod Pump (SRP) + Sucker Rod String run INSIDE the tubing from Pump Specs (Step 4)
    // and seat at a PSN — never added as a tubing tally row!
    if (kind === 'srp') {
      activateSrpTemplate();
      selectTab('pump_specs');
      return;
    }

    const sized = buildSizedEquipmentFromCatalog(kind, selectedToolSize, selectedToolGrade);
    const newRow: EditableTubingRow = {
      id: `tbg-${kind}-${Date.now()}`,
      itemNo: '0',
      joints: sized.joints,
      description: sized.description,
      minId: sized.minId,
      driftId: sized.driftId,
      maxOd: sized.maxOd,
      lengthFt: sized.lengthFt,
      kind,
      colorHex: sized.colorHex,
      valveState: sized.valveState,
      ...(kind === 'hanger' ? { hangerType: 'esp_feedthrough' as const } : {}),
    };
    const nextRows =
      kind === 'hanger' && model.tubing.length >= 1 && model.tubing[0].kind === 'datum'
        ? [model.tubing[0], newRow, ...model.tubing.slice(1)]
        : [...model.tubing, newRow];
    onChange({
      ...model,
      tubing: renumberTubing(nextRows),
    });
  };

  const applyStandardTubingSpec = (rowId: string, specId: string) => {
    const spec = STANDARD_TUBING_CATALOG.find((s) => s.id === specId);
    if (!spec) return;
    updateTubingRow(rowId, {
      description: spec.description,
      minId: spec.minId,
      driftId: spec.driftIdIn ?? getApiTubingDriftId(spec.size, spec.minId),
      maxOd: spec.maxOd,
    });
  };

  const applyStandardHangerSpec = (rowId: string, specId: string) => {
    const spec = STANDARD_HANGER_CATALOG.find((h) => h.id === specId);
    if (!spec) return;
    updateTubingRow(rowId, {
      description: spec.description,
      minId: spec.minId,
      driftId: getApiTubingDriftId(spec.tubingSize || spec.description, spec.minId),
      maxOd: spec.maxOd,
      hangerType: spec.hangerType,
    });
  };

  const applyStandardPackerSpec = (rowId: string, specId: string) => {
    const spec = STANDARD_PACKER_CATALOG.find((p) => p.id === specId);
    if (!spec) return;
    updateTubingRow(rowId, {
      description: spec.description,
      minId: spec.minId,
      driftId: spec.driftIdIn,
      maxOd: spec.maxOd,
      lengthFt: spec.lengthFt,
      packerProfile: spec.packerProfile,
      vendor: spec.vendor,
      toolCode: spec.code,
      setMethod: spec.settingMethod,
      setPressurePsi: spec.setPressurePsi,
      setWeightNote: spec.setWeightNote,
      releaseMethod: spec.releaseMethod,
      releaseForceLbs: spec.releaseForceLbs,
      releasePressurePsi: spec.releasePressurePsi,
      shearPinInfo: spec.shearPinInfo,
      topSubToTopSlipsFt: undefined,
      topSubToMidElementFt: undefined,
      topSubToLowerSlipsFt: undefined,
      diffPressurePsi: spec.diffPressurePsi,
      maxTempF: spec.maxTempF,
    });
  };

  const applyStandardToolSpec = (rowId: string, specId: string) => {
    const spec = STANDARD_COMPLETION_TOOL_CATALOG.find((s) => s.id === specId);
    if (!spec) return;
    const computedDrift =
      spec.driftIdIn ??
      resolveToolDriftIdIn({
        kind: spec.kind,
        description: spec.description,
        minId: spec.minId,
        maxOd: spec.maxOd,
      });
    updateTubingRow(rowId, {
      description: spec.description,
      minId: spec.minId,
      driftId: computedDrift,
      maxOd: spec.maxOd,
      lengthFt: spec.lengthFt,
      vendor: spec.vendor,
      toolCode: spec.id.toUpperCase(),
      setMethod: spec.setMethod,
      releaseMethod: spec.releaseMethod,
      ...(spec.valveState ? { valveState: spec.valveState } : {}),
    });
  };

  const applyStandardCasingSpec = (csgId: string, specId: string) => {
    const spec = STANDARD_CASING_CATALOG.find((s) => s.id === specId);
    if (!spec) return;
    updateCasingRow(csgId, {
      size: spec.size,
      weightPpf: spec.weightPpf,
      grade: spec.grade,
      driftIdIn: spec.driftIdIn,
      sectionLabel: spec.defaultSectionLabel,
      colorHex: spec.defaultColorHex,
    });
  };

  const moveTubingRow = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (index <= 0 || target <= 0 || target >= model.tubing.length) return;
    const next = [...model.tubing];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onChange({ ...model, tubing: renumberTubing(next) });
  };

  const removeTubingRow = (id: string) => {
    const remaining = model.tubing
      .filter((r) => r.id !== id)
      .map((r) => (r.seatedPsnId === id ? { ...r, seatedPsnId: undefined } : r));
    if (pendingSrpSeating?.psnId === id) {
      setPendingSrpSeating(null);
    }
    onChange({
      ...model,
      tubing: renumberTubing(remaining),
    });
  };

  const updateCasingRow = (id: string, patch: Partial<EditableCasingRow>) => {
    onChange({
      ...model,
      casings: model.casings.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    });
  };

  const setCasingRunMode = (csg: EditableCasingRow, mode: 'surface' | 'liner') => {
    const sortedOthers = model.casings
      .filter((c) => c.id !== csg.id && c.shoeDepthFt < csg.shoeDepthFt)
      .sort((a, b) => b.shoeDepthFt - a.shoeDepthFt);
    const outerCsg = sortedOthers[0];
    if (mode === 'surface') {
      const nextSection = csg.sectionLabel.replace(/\bLiner\b/gi, 'Casing');
      updateCasingRow(csg.id, {
        isLiner: false,
        topDepthFt: 0,
        top: 'Surface',
        sectionLabel: nextSection,
      });
    } else {
      const existing = getCasingRunInfo(csg);
      const suggestedTol =
        existing.topDepthFt > 0
          ? existing.topDepthFt
          : outerCsg
          ? Math.max(0, outerCsg.shoeDepthFt - 300)
          : Math.max(0, Math.round(csg.shoeDepthFt * 0.5));
      const clampedTol = Math.min(suggestedTol, Math.max(0, csg.shoeDepthFt - 50));
      const nextSection = /liner/i.test(csg.sectionLabel)
        ? csg.sectionLabel
        : csg.sectionLabel.replace(/\bCasing\b/gi, 'Liner');
      updateCasingRow(csg.id, {
        isLiner: true,
        topDepthFt: clampedTol,
        top: `TOL ${Math.round(clampedTol).toLocaleString()}' (Liner)`,
        sectionLabel: nextSection,
      });
    }
  };

  const addCasingFromSpec = (specId: string, runMode: 'surface' | 'liner', tolFt: number, shoeFt: number) => {
    const spec = STANDARD_CASING_CATALOG.find((s) => s.id === specId);
    if (!spec) return;
    const isLiner = runMode === 'liner';
    const clampedTol = isLiner ? Math.min(Math.max(0, Math.round(tolFt)), Math.max(0, shoeFt - 50)) : 0;
    const sectionLabel = isLiner
      ? spec.defaultSectionLabel.replace(/Casing\s*\/\s*Liner/i, 'Liner').replace(/\bCasing\b/i, 'Liner')
      : spec.defaultSectionLabel.replace(/Casing\s*\/\s*Liner/i, 'Casing').replace(/\bLiner\b/i, 'Casing');
    onChange({
      ...model,
      casings: [
        ...model.casings,
        {
          id: `csg-${Date.now()}`,
          size: spec.size,
          weightPpf: spec.weightPpf,
          grade: spec.grade,
          shoeDepthFt: Math.max(50, Math.round(shoeFt)),
          top: isLiner ? `TOL ${clampedTol.toLocaleString()}' (Liner)` : 'Surface',
          isLiner,
          topDepthFt: clampedTol,
          driftIdIn: spec.driftIdIn,
          sectionLabel,
          colorHex: spec.defaultColorHex,
        },
      ],
    });
    setPendingCasingSpecId(null);
  };

  const addCasingRow = () => {
    const last = model.casings[model.casings.length - 1];
    const newCsg: EditableCasingRow = {
      id: `csg-${Date.now()}`,
      size: '7"',
      weightPpf: 29,
      grade: 'N-80',
      shoeDepthFt: last ? last.shoeDepthFt + 1200 : 6750,
      top: 'Surface',
      isLiner: false,
      topDepthFt: 0,
      driftIdIn: '6.059',
      sectionLabel: 'Production Casing',
      colorHex: '0E7490',
    };
    onChange({ ...model, casings: [...model.casings, newCsg] });
  };

  const removeCasingRow = (id: string) => {
    onChange({ ...model, casings: model.casings.filter((c) => c.id !== id) });
  };

  const updatePerfRow = (id: string, patch: Partial<EditablePerfRow>) => {
    onChange({
      ...model,
      perforations: model.perforations.map((p) => {
        if (p.id !== id) return p;
        const merged = { ...p, ...patch };
        if (patch.status) {
          merged.colorHex = getPerfStatusPalette(patch.status).primaryHex;
        }
        return merged;
      }),
    });
  };

  const addPerfRow = () => {
    const nextCode = String.fromCharCode(65 + model.perforations.length);
    const baseDepth = computed.prodCasing
      ? Math.max(1000, computed.prodCasing.shoeDepthFt - 450)
      : Math.max(1000, Math.round(model.header.tdMdFt * 0.8));
    const newPerf: EditablePerfRow = {
      id: `perf-${Date.now()}`,
      code: nextCode,
      zone: `Sand Zone ${nextCode}`,
      fromFt: baseDepth,
      toFt: baseDepth + 30,
      status: 'Producing',
      colorHex: '15803D',
    };
    onChange({ ...model, perforations: [...model.perforations, newPerf] });
  };

  const removePerfRow = (id: string) => {
    onChange({
      ...model,
      perforations: model.perforations.filter((p) => p.id !== id),
    });
  };

  const pickDefaultBarrierSpec = (kind: BarrierKind) => {
    const specs = getBarrierCatalogForKind(kind);
    if (specs.length === 0) return undefined;
    if (kind === 'tubing_plug') {
      const tbgSize = selectedToolSize.replace(/"/g, '').trim();
      return (
        specs.find(
          (s) =>
            s.size.replace(/"/g, '').includes(tbgSize) ||
            s.label.replace(/"/g, '').includes(tbgSize)
        ) ?? specs[0]
      );
    }
    const prodSize = computed.prodCasing?.size?.replace(/"/g, '').trim() ?? '';
    return (
      specs.find(
        (s) => prodSize && s.size.replace(/"/g, '').trim() === prodSize
      ) ?? specs[0]
    );
  };

  const addBarrierFromTemplate = (kind: BarrierKind) => {
    const tmpl = BARRIER_LIBRARY.find((b) => b.kind === kind);
    if (!tmpl) return;
    const spec = pickDefaultBarrierSpec(kind);
    const refDepth =
      model.header.pbtdFt > 0
        ? model.header.pbtdFt
        : computed.prodCasing
        ? Math.max(500, computed.prodCasing.shoeDepthFt - 200)
        : 6000;
    const thickness = spec?.defaultThicknessFt ?? tmpl.defaultThicknessFt;
    const newBar: EditableBarrierRow = {
      id: `bar-${kind}-${Date.now()}`,
      kind: tmpl.kind,
      label: spec?.defaultLabel ?? tmpl.defaultLabel,
      topDepthFt: refDepth,
      bottomDepthFt: refDepth + thickness,
      cementCapFt:
        spec?.defaultCementCapFt ?? (kind === 'bridge_plug' ? 20 : undefined),
      notes: spec?.defaultNotes ?? tmpl.defaultNotes,
      colorHex: tmpl.defaultColorHex,
    };
    onChange({ ...model, barriers: [...(model.barriers ?? []), newBar] });
  };

  const changeBarrierKind = (id: string, nextKind: BarrierKind) => {
    const tmpl = BARRIER_LIBRARY.find((b) => b.kind === nextKind);
    const spec = pickDefaultBarrierSpec(nextKind);
    onChange({
      ...model,
      barriers: (model.barriers ?? []).map((b) => {
        if (b.id !== id) return b;
        const thickness = spec?.defaultThicknessFt ?? tmpl?.defaultThicknessFt ?? 6;
        return {
          ...b,
          kind: nextKind,
          label: spec?.defaultLabel ?? tmpl?.defaultLabel ?? b.label,
          bottomDepthFt: b.topDepthFt + thickness,
          cementCapFt:
            spec?.defaultCementCapFt ??
            (nextKind === 'bridge_plug' ? 20 : undefined),
          notes: spec?.defaultNotes ?? tmpl?.defaultNotes ?? b.notes,
          colorHex: tmpl?.defaultColorHex ?? b.colorHex,
        };
      }),
    });
  };

  const applyBarrierCatalogSpec = (id: string, specId: string) => {
    const spec = STANDARD_BARRIER_CATALOG.find((s) => s.id === specId);
    if (!spec) return;
    const tmpl = BARRIER_LIBRARY.find((b) => b.kind === spec.kind);
    onChange({
      ...model,
      barriers: (model.barriers ?? []).map((b) => {
        if (b.id !== id) return b;
        return {
          ...b,
          kind: spec.kind,
          label: spec.defaultLabel,
          bottomDepthFt: b.topDepthFt + spec.defaultThicknessFt,
          cementCapFt:
            spec.defaultCementCapFt ??
            (spec.kind === 'bridge_plug' ? b.cementCapFt ?? 20 : undefined),
          notes: spec.defaultNotes,
          colorHex: tmpl?.defaultColorHex ?? b.colorHex,
        };
      }),
    });
  };

  const updateBarrierRow = (id: string, patch: Partial<EditableBarrierRow>) => {
    onChange({
      ...model,
      barriers: (model.barriers ?? []).map((b) =>
        b.id === id ? { ...b, ...patch } : b
      ),
    });
  };

  const removeBarrierRow = (id: string) => {
    onChange({
      ...model,
      barriers: (model.barriers ?? []).filter((b) => b.id !== id),
    });
  };

  // Multi-Open-Hole CRUD (syncs deepest section size to header.openHoleSizeIn & TD when extended)
  const getEditableOpenHoles = (): EditableOpenHoleRow[] => {
    if (model.openHoles !== undefined) return model.openHoles;
    return computed.openHoles.map((oh) => ({
      id: oh.id,
      size: oh.size,
      topDepthFt: oh.topDepthFt,
      bottomDepthFt: oh.bottomDepthFt,
      formation: oh.formation,
    }));
  };

  const commitOpenHoles = (nextList: EditableOpenHoleRow[]) => {
    const sorted = [...nextList].sort((a, b) => a.topDepthFt - b.topDepthFt);
    const deepest = sorted[sorted.length - 1];
    const maxBot = sorted.reduce(
      (m, oh) => Math.max(m, oh.bottomDepthFt),
      model.header.tdMdFt
    );
    onChange({
      ...model,
      openHoles: nextList,
      header: {
        ...model.header,
        openHoleSizeIn: deepest?.size ?? model.header.openHoleSizeIn,
        tdMdFt: maxBot > model.header.tdMdFt ? maxBot : model.header.tdMdFt,
      },
    });
  };

  const addOpenHoleRow = () => {
    const current = getEditableOpenHoles();
    const sorted = [...current].sort((a, b) => a.topDepthFt - b.topDepthFt);
    const lastOh = sorted[sorted.length - 1];
    const prodCsg = computed.prodCasing;
    const prodOd = prodCsg ? parseFractionInches(prodCsg.size) : 7;

    let nextTop: number;
    let nextBot: number;
    let nextSize: string;

    if (lastOh) {
      nextTop = lastOh.bottomDepthFt;
      nextBot = lastOh.bottomDepthFt + 800;
      // Suggest next standard smaller bit size below previous open hole
      const prevDia = parseFractionInches(lastOh.size) || 8.5;
      const nextSmaller =
        STANDARD_OPEN_HOLE_SIZES.find((s) => s.diameterIn < prevDia - 0.25) ??
        STANDARD_OPEN_HOLE_SIZES[STANDARD_OPEN_HOLE_SIZES.length - 1];
      nextSize = nextSmaller.size;
    } else {
      nextTop = prodCsg ? prodCsg.shoeDepthFt : 0;
      nextBot = Math.max(nextTop + 800, model.header.tdMdFt);
      const prodDrift = prodCsg ? parseFloat(prodCsg.driftIdIn) : NaN;
      nextSize = suggestBitSizeBelowCasing(
        prodOd > 0 ? prodOd : 7,
        Number.isFinite(prodDrift) && prodDrift > 0 ? prodDrift : undefined
      );
    }

    const newRow: EditableOpenHoleRow = {
      id: `oh-${Date.now()}`,
      size: nextSize,
      topDepthFt: nextTop,
      bottomDepthFt: nextBot,
      formation: current.length === 0 ? model.header.targetFormation : '',
    };
    commitOpenHoles([...current, newRow]);
  };

  const updateOpenHoleRow = (
    id: string,
    patch: Partial<EditableOpenHoleRow>
  ) => {
    const current = getEditableOpenHoles();
    commitOpenHoles(
      current.map((oh) => (oh.id === id ? { ...oh, ...patch } : oh))
    );
  };

  const removeOpenHoleRow = (id: string) => {
    const current = getEditableOpenHoles();
    commitOpenHoles(current.filter((oh) => oh.id !== id));
  };

  const currentPumpSpecs: EditablePumpSpecs = model.pumpSpecs ?? {
    enabled: false,
    title: 'Proposed ESP Pump Specifications (From Top to Bottom)',
    sideNote: 'QCI Penetrator',
    headerBgHex: '0F172A',
    rows: [],
  };

  const updatePumpSpecs = (patch: Partial<EditablePumpSpecs>) => {
    const nextPumpSpecs: EditablePumpSpecs = { ...currentPumpSpecs, ...patch };
    const nextLift = detectPumpSpecsLiftMode(nextPumpSpecs);
    const shouldSyncEsp =
      nextPumpSpecs.enabled && nextPumpSpecs.rows.length > 0 && nextLift === 'esp';
    const nextTotal = Number(
      nextPumpSpecs.rows.reduce((sum, r) => sum + (Number(r.lengthFt) || 0), 0).toFixed(2)
    );
    const nextTubing = shouldSyncEsp
      ? model.tubing.map((t) => (t.kind === 'esp' ? { ...t, lengthFt: nextTotal } : t))
      : model.tubing;
    onChange({
      ...model,
      pumpSpecs: nextPumpSpecs,
      tubing: nextTubing,
    });
  };

  const activateSrpTemplate = () => {
    const psnRows = model.tubing.filter((r) => r.kind === 'psn');
    const existingValidPsn =
      currentPumpSpecs.srpTargetPsnId &&
      psnRows.some((p) => p.id === currentPumpSpecs.srpTargetPsnId)
        ? currentPumpSpecs.srpTargetPsnId
        : undefined;
    const targetPsnId =
      existingValidPsn ??
      (psnRows.length === 1
        ? psnRows[0].id
        : psnRows.length > 1
        ? psnRows[psnRows.length - 1].id
        : undefined);
    const baseSrp = createDefaultSrpSpecs();
    updatePumpSpecs({
      ...baseSrp,
      srpTargetPsnId: targetPsnId,
      srpSeatMode: currentPumpSpecs.srpSeatMode ?? 'top_hold_down',
    });
  };

  const addPsnAndSeatPumpSpecsSrp = () => {
    const sizedPsn = buildSizedEquipmentFromCatalog('psn', selectedToolSize, selectedToolGrade);
    const newPsn: EditableTubingRow = {
      id: `tbg-psn-${Date.now()}`,
      itemNo: '0',
      joints: sizedPsn.joints,
      description: sizedPsn.description,
      minId: sizedPsn.minId,
      maxOd: sizedPsn.maxOd,
      lengthFt: sizedPsn.lengthFt,
      kind: 'psn',
      colorHex: sizedPsn.colorHex,
    };
    const nextTubing = renumberTubing([...model.tubing, newPsn]);
    onChange({
      ...model,
      tubing: nextTubing,
      pumpSpecs: {
        ...currentPumpSpecs,
        enabled: true,
        srpTargetPsnId: newPsn.id,
        srpSeatMode: currentPumpSpecs.srpSeatMode ?? 'top_hold_down',
      },
    });
  };

  const updatePumpSpecRow = (id: string, patch: Partial<EditablePumpSpecRow>) => {
    updatePumpSpecs({
      rows: currentPumpSpecs.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  const addPumpSpecRow = () => {
    const nextRow: EditablePumpSpecRow = {
      id: `ps-${Date.now()}`,
      item: 'New Pump / Sensor Component',
      lengthFt: 1.0,
      highlightHex: '',
      tag: 'New',
    };
    updatePumpSpecs({
      enabled: true,
      rows: [...currentPumpSpecs.rows, nextRow],
    });
  };

  const movePumpSpecRow = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= currentPumpSpecs.rows.length) return;
    const next = [...currentPumpSpecs.rows];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    updatePumpSpecs({ rows: next });
  };

  const removePumpSpecRow = (id: string) => {
    updatePumpSpecs({
      rows: currentPumpSpecs.rows.filter((r) => r.id !== id),
    });
  };

  const syncPumpSpecTotalToTubing = () => {
    const pumpIdx = model.tubing.findIndex(
      (t) => t.kind === 'esp' || t.kind === 'srp' || t.kind === 'pcp'
    );
    if (pumpIdx === -1) return;
    const nextTubing = model.tubing.map((t, idx) =>
      idx === pumpIdx ? { ...t, lengthFt: Number(computed.pumpSpecsTotalFt.toFixed(2)) } : t
    );
    onChange({ ...model, tubing: nextTubing });
  };

  const inputBase =
    'w-full px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20';

  const selectBase =
    'w-full appearance-none pl-2 pr-7 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20 cursor-pointer';

  const steps: { id: EditorTab; stepNo: number; label: string }[] = [
    { id: 'survey', stepNo: 1, label: 'Deviation Survey' },
    { id: 'well', stepNo: 2, label: 'Well & Casing' },
    { id: 'equipment', stepNo: 3, label: 'String & Tools' },
    { id: 'pump_specs', stepNo: 4, label: 'Pump Specs' },
  ];

  const currentStepIdx = steps.findIndex((s) => s.id === activeTab);
  const docControlSummary = [
    model.header.revision?.trim(),
    model.header.preparedBy?.trim() ? `Prep: ${model.header.preparedBy.trim()}` : '',
    model.header.reviewedBy?.trim() ? `Rev: ${model.header.reviewedBy.trim()}` : '',
    model.header.approvedBy?.trim() ? `App: ${model.header.approvedBy.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      id="wellbore-editor"
      className="print:hidden bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden max-w-[1260px] mx-auto"
    >
      <div className="p-5">
        {/* ================================================================ */}
        {/* STEP 1: DEVIATION SURVEY                                         */}
        {/* ================================================================ */}
        {activeTab === 'survey' && (
          <DeviationSurveyEditor
            model={model}
            trajectory={trajectory}
            onChange={onChange}
            onSurveyApplied={onSurveyApplied}
          />
        )}

        {/* ================================================================ */}
        {/* STEP 2: WELL DATUM (KB/GL/RKB/PBTD/TD), CASINGS, PERFS & PLUGS   */}
        {/* ================================================================ */}
        {activeTab === 'well' && (
          <div className="space-y-6">
            {/* 2A. Well Identification, Elevation Datum & Hole Depths */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Well Identification, Elevation Datum (KB / GL / RKB) &amp; Hole Depths
                </h4>
                <span className="text-[11px] font-mono tabular-nums text-teal-700 dark:text-teal-400 font-semibold">
                  Auto RKB = {computed.header.rkbFt} ft (KB − GL)
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Well Name *
                  </label>
                  <input
                    type="text"
                    value={model.header.well}
                    onChange={(e) => updateHeader('well', e.target.value)}
                    placeholder="AL-54"
                    className={`${inputBase} font-mono font-semibold`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Field
                  </label>
                  <input
                    type="text"
                    value={model.header.field}
                    onChange={(e) => updateHeader('field', e.target.value)}
                    placeholder="Alamein"
                    className={inputBase}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Rig
                  </label>
                  <input
                    type="text"
                    value={model.header.rig}
                    onChange={(e) => updateHeader('rig', e.target.value)}
                    placeholder="NDC-8"
                    className={`${inputBase} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Date
                  </label>
                  <input
                    type="text"
                    value={model.header.date}
                    onChange={(e) => updateHeader('date', e.target.value)}
                    placeholder="Dec 26"
                    className={`${inputBase} font-mono`}
                  />
                </div>
              </div>

              {/* Precision DMS Surface Coordinates (supports typing DMS or pasting decimal° / DMS) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <DmsCoordinateInput
                  axis="lat"
                  label={`Latitude (Deg° Min' Sec" N/S)`}
                  value={model.header.latitude ?? ''}
                  onChange={(formatted) => updateHeader('latitude', formatted)}
                />
                <DmsCoordinateInput
                  axis="lon"
                  label={`Longitude (Deg° Min' Sec" E/W)`}
                  value={model.header.longitude ?? ''}
                  onChange={(formatted) => updateHeader('longitude', formatted)}
                />
              </div>

              {/* Company, Document Title & Target Formation */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                <div className="lg:col-span-6">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Company / Operator
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      type="text"
                      value={model.header.company ?? ''}
                      onChange={(e) => updateHeader('company', e.target.value)}
                      placeholder="e.g. El Hamra Oil Company"
                      className={`${inputBase} flex-1 min-w-[160px]`}
                    />
                    {onSaveDefaultCompany && (
                      <button
                        type="button"
                        onClick={() => onSaveDefaultCompany(model.header.company ?? '')}
                        title="Save this company name as the default for new wells"
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Save className="w-3 h-3 text-slate-500 dark:text-slate-400" />
                        <span>Save Default</span>
                      </button>
                    )}
                    {onUploadLogo && (
                      <>
                        <input
                          ref={logoFileInputRef}
                          type="file"
                          accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) onUploadLogo(file);
                            e.target.value = '';
                          }}
                          className="hidden"
                        />
                        {customLogoUrl && (
                          <img
                            src={customLogoUrl}
                            alt="Company Logo"
                            className="w-6 h-6 rounded border border-slate-200 dark:border-slate-700 object-contain bg-white p-0.5 shrink-0"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => logoFileInputRef.current?.click()}
                          title="Upload operator logo (PNG, JPG, or SVG) for Live Sketch, Excel, PDF & Word"
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Upload className="w-3 h-3 text-teal-700 dark:text-teal-400" />
                          <span>Upload Logo</span>
                        </button>
                        {onResetLogo && (
                          <button
                            type="button"
                            onClick={onResetLogo}
                            title="1-click restore to official El Hamra Oil Company crest & name"
                            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              customLogoUrl || model.header.company?.trim() !== 'El Hamra Oil Company'
                                ? 'text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                                : 'text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>El Hamra Crest</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
                <div className="lg:col-span-3">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Sketch / Document Title
                  </label>
                  <input
                    type="text"
                    value={model.header.title ?? ''}
                    onChange={(e) => updateHeader('title', e.target.value)}
                    placeholder="Proposed Wellbore Sketch"
                    className={inputBase}
                  />
                </div>
                <div className="lg:col-span-3">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Target Formation
                  </label>
                  <input
                    type="text"
                    value={model.header.targetFormation ?? ''}
                    onChange={(e) => updateHeader('targetFormation', e.target.value)}
                    placeholder="e.g. Target Reservoir / Formation"
                    className={inputBase}
                  />
                </div>
              </div>

              {/* Essential Datum, Hole Depths & Fluid Density */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    KB (ft) *
                  </label>
                  <input
                    type="number"
                    value={model.header.kbFt || ''}
                    onChange={(e) => updateHeader('kbFt', Number(e.target.value) || 0)}
                    placeholder="e.g. 378"
                    className={`${inputBase} font-mono tabular-nums font-semibold`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    GL (ft) *
                  </label>
                  <input
                    type="number"
                    value={model.header.glFt || ''}
                    onChange={(e) => updateHeader('glFt', Number(e.target.value) || 0)}
                    placeholder="e.g. 348"
                    className={`${inputBase} font-mono tabular-nums font-semibold`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-teal-700 dark:text-teal-400 mb-1">
                    RKB (ft) *
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={computed.header.rkbFt || ''}
                    onChange={(e) =>
                      updateHeader('rkbFt', Math.max(0, Number(e.target.value) || 0))
                    }
                    placeholder="Auto"
                    className={`${inputBase} font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400 border-teal-300 dark:border-teal-800`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    PBTD (ft MD)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={model.header.pbtdFt || ''}
                    onChange={(e) => updateHeader('pbtdFt', Math.max(0, Number(e.target.value) || 0))}
                    placeholder="e.g. 7500"
                    className={`${inputBase} font-mono tabular-nums font-semibold`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    TD (ft MD) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={model.header.tdMdFt || ''}
                    onChange={(e) => updateHeader('tdMdFt', Math.max(0, Number(e.target.value) || 0))}
                    placeholder="e.g. 8000"
                    className={`${inputBase} font-mono tabular-nums font-semibold`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    TD (TVD) / OH Size
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="number"
                      min="0"
                      value={model.header.tdTvdFt || ''}
                      onChange={(e) => updateHeader('tdTvdFt', Math.max(0, Number(e.target.value) || 0))}
                      placeholder="TVD ft"
                      title="Total Vertical Depth (ft TVD)"
                      className={`${inputBase} font-mono tabular-nums`}
                    />
                    <input
                      type="text"
                      value={model.header.openHoleSizeIn ?? ''}
                      onChange={(e) => updateHeader('openHoleSizeIn', e.target.value)}
                      placeholder='e.g. 8 1/2"'
                      title="Open Hole Diameter (in)"
                      className={`${inputBase} font-mono`}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Fluid Wt (ppg)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="6"
                    max="22"
                    value={model.header.fluidDensityPpg ?? 9.5}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updateHeader('fluidDensityPpg', Number.isFinite(val) ? val : 9.5);
                    }}
                    onBlur={(e) => {
                      const val = Number(e.target.value);
                      const clamped = Number.isFinite(val) && val > 0
                        ? Number(Math.min(22, Math.max(6, val)).toFixed(2))
                        : 9.5;
                      updateHeader('fluidDensityPpg', clamped);
                    }}
                    title="Completion / Kill Fluid Density (6–22 ppg) used for TVD hydrostatic pressure and buoyancy factor"
                    className={`${inputBase} font-mono tabular-nums`}
                  />
                </div>
              </div>

              {(() => {
                const headerWarnings: string[] = [];
                if (model.header.tdTvdFt > model.header.tdMdFt && model.header.tdMdFt > 0) {
                  headerWarnings.push(
                    `TD TVD (${model.header.tdTvdFt.toLocaleString()}') cannot exceed TD MD (${model.header.tdMdFt.toLocaleString()}').`
                  );
                }
                if (model.header.pbtdFt > model.header.tdMdFt && model.header.tdMdFt > 0) {
                  headerWarnings.push(
                    `PBTD (${model.header.pbtdFt.toLocaleString()}') exceeds TD MD (${model.header.tdMdFt.toLocaleString()}').`
                  );
                }
                if (model.header.kbFt < model.header.glFt) {
                  headerWarnings.push(
                    `KB (${model.header.kbFt}') is below GL (${model.header.glFt}'). Verify rig elevation.`
                  );
                }
                const fw = model.header.fluidDensityPpg ?? 9.5;
                if (fw < 6 || fw > 22) {
                  headerWarnings.push(
                    `Fluid Wt (${fw} ppg) is outside standard 6–22 ppg range and will be clamped to ${Math.min(22, Math.max(6, fw))} ppg on blur.`
                  );
                }
                if (headerWarnings.length === 0) return null;
                return (
                  <div className="flex items-start gap-2 px-3 py-2 rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 text-[11px] text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      {headerWarnings.map((w, i) => (
                        <div key={i}>{w}</div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Collapsible Document Control / Sign-Off Accordion (Collapsed by default) */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowDocControl((v) => !v)}
                  aria-expanded={showDocControl}
                  className="w-full px-3 py-2 bg-slate-50/70 dark:bg-slate-900/40 hover:bg-slate-100/70 dark:hover:bg-slate-800/60 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Document Control &amp; Sign-Off
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {docControlSummary || 'Optional Prepared By, Reviewed By, Approved By & Revision'}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0">
                    <span>{showDocControl ? 'Hide' : 'Edit'}</span>
                    {showDocControl ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </span>
                </button>

                {showDocControl && (
                  <div className="p-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-white dark:bg-[#111622]">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Prepared By
                      </label>
                      <input
                        type="text"
                        value={model.header.preparedBy ?? ''}
                        onChange={(e) => updateHeader('preparedBy', e.target.value)}
                        placeholder="e.g. Eng. M. Samir"
                        className={inputBase}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Reviewed By
                      </label>
                      <input
                        type="text"
                        value={model.header.reviewedBy ?? ''}
                        onChange={(e) => updateHeader('reviewedBy', e.target.value)}
                        placeholder="e.g. Sr. Prod. Eng."
                        className={inputBase}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Approved By
                      </label>
                      <input
                        type="text"
                        value={model.header.approvedBy ?? ''}
                        onChange={(e) => updateHeader('approvedBy', e.target.value)}
                        placeholder="e.g. Ops. Manager"
                        className={inputBase}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Revision / Doc No.
                      </label>
                      <input
                        type="text"
                        value={model.header.revision ?? ''}
                        onChange={(e) => updateHeader('revision', e.target.value)}
                        placeholder="e.g. Rev. 0"
                        className={`${inputBase} font-mono`}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 2B. Casing Architecture */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Casing Architecture (Conductor · Surface · Intermediate · 7&quot; / 5&quot; Casing or Liner)
                </h4>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <select
                      value={pendingCasingSpecId ?? ''}
                      onChange={(e) => {
                        const specId = e.target.value;
                        const spec = STANDARD_CASING_CATALOG.find((s) => s.id === specId);
                        if (!spec) return;
                        const last = model.casings[model.casings.length - 1];
                        const nextShoe = last ? Math.min(Math.max(last.shoeDepthFt + 1200, model.header.tdMdFt), last.shoeDepthFt + 2000) : 3500;
                        if (isLinerCapableSize(spec.size)) {
                          const suggestedTol = last ? Math.max(0, last.shoeDepthFt - 300) : Math.max(0, nextShoe - 1500);
                          setPendingCasingSpecId(spec.id);
                          setPendingCasingShoeFt(nextShoe);
                          setPendingLinerTolFt(suggestedTol);
                        } else {
                          addCasingFromSpec(spec.id, 'surface', 0, nextShoe);
                        }
                      }}
                      className={`${selectBase} w-64 text-slate-700 dark:text-slate-200`}
                    >
                      <option value="">+ Add Standard API 5CT Casing / Liner...</option>
                      {STANDARD_CASING_CATALOG.map((spec) => (
                        <option key={spec.id} value={spec.id}>
                          {spec.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                  </div>
                  <button
                    type="button"
                    onClick={addCasingRow}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                    <span>Custom Row</span>
                  </button>
                </div>
              </div>

              {/* Instant Surface vs Liner Prompt whenever 7", 5", 5-1/2", 4-1/2" casing is chosen */}
              {pendingCasingSpecId && (() => {
                const spec = STANDARD_CASING_CATALOG.find((s) => s.id === pendingCasingSpecId);
                if (!spec) return null;
                return (
                  <div className="mb-3 p-3 rounded-md border border-teal-300 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/30 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Configure {spec.size} ({spec.weightPpf} ppf · {spec.grade}) — Full String to Surface or Liner?
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">
                        Choose whether this {spec.size} string ties back to Surface (0&apos;) or hangs as a Liner with a Liner Hanger at TOL.
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                        <span>Shoe (ft):</span>
                        <input
                          type="number"
                          min="0"
                          value={pendingCasingShoeFt}
                          onChange={(e) => setPendingCasingShoeFt(Math.max(0, Number(e.target.value) || 0))}
                          onBlur={() => {
                            if (pendingCasingShoeFt < 50) setPendingCasingShoeFt(50);
                          }}
                          className="w-20 px-2 py-1 text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => addCasingFromSpec(spec.id, 'surface', 0, Math.max(50, pendingCasingShoeFt))}
                        className="px-3 py-1.5 text-xs font-semibold rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 cursor-pointer whitespace-nowrap"
                      >
                        Run to Surface (Full Casing)
                      </button>
                      <div className="inline-flex items-center gap-1.5 pl-2 border-l border-teal-300 dark:border-teal-700">
                        <label className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-900 dark:text-teal-200">
                          <span>TOL (ft):</span>
                          <input
                            type="number"
                            min="0"
                            value={pendingLinerTolFt}
                            onChange={(e) => setPendingLinerTolFt(Math.max(0, Number(e.target.value) || 0))}
                            className="w-20 px-2 py-1 text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border border-teal-400 dark:border-teal-700 rounded"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => addCasingFromSpec(spec.id, 'liner', pendingLinerTolFt, Math.max(50, pendingCasingShoeFt))}
                          className="px-3 py-1.5 text-xs font-semibold rounded bg-teal-700 hover:bg-teal-800 text-white cursor-pointer whitespace-nowrap"
                        >
                          Hang as Liner (TOL)
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPendingCasingSpecId(null)}
                        className="px-2 py-1 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                );
              })()}

              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                      <th className="py-2 px-2 w-36">API 5CT Preset</th>
                      <th className="py-2 px-2 w-24">Size</th>
                      <th className="py-2 px-2">Section Label</th>
                      <th className="py-2 px-2 w-20">Wt (ppf)</th>
                      <th className="py-2 px-2 w-20">Grade</th>
                      <th className="py-2 px-2 w-48">Run Mode (Surface / Liner TOL)</th>
                      <th className="py-2 px-2 w-28">Shoe (ft MD)</th>
                      <th className="py-2 px-2 w-20">Drift ID</th>
                      <th className="py-2 px-2 w-10" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                    {model.casings.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-4 text-center text-slate-400 text-xs">
                          No casings added yet. Select an API 5CT casing above to start building the borehole.
                        </td>
                      </tr>
                    ) : (
                      model.casings.map((csg) => {
                        const runInfo = getCasingRunInfo(csg);
                        return (
                          <tr
                            key={csg.id}
                            id={`editor-row-${csg.id}`}
                            className={
                              selectedElement?.id === csg.id
                                ? 'bg-teal-50/70 dark:bg-teal-950/30 ring-1 ring-inset ring-teal-600/60'
                                : undefined
                            }
                          >
                            <td className="py-1.5 px-2">
                              <div className="relative">
                                <select
                                  value=""
                                  onChange={(e) => applyStandardCasingSpec(csg.id, e.target.value)}
                                  className="w-full appearance-none pl-2 pr-7 py-1 text-[11px] bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-300 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
                                >
                                  <option value="">Switch API...</option>
                                  {STANDARD_CASING_CATALOG.map((spec) => (
                                    <option key={spec.id} value={spec.id}>
                                      {spec.label}
                                    </option>
                                  ))}
                                </select>
                                <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                              </div>
                            </td>
                            <td className="py-1.5 px-2">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className="w-2.5 h-6 rounded-xs shrink-0"
                                  style={{ backgroundColor: `#${csg.colorHex}` }}
                                />
                                <input
                                  type="text"
                                  value={csg.size}
                                  onChange={(e) => updateCasingRow(csg.id, { size: e.target.value })}
                                  className={`${inputBase} font-mono font-semibold`}
                                />
                              </div>
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={csg.sectionLabel}
                                onChange={(e) =>
                                  updateCasingRow(csg.id, { sectionLabel: e.target.value })
                                }
                                className={inputBase}
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="number"
                                min="0"
                                step="0.5"
                                value={csg.weightPpf}
                                onChange={(e) =>
                                  updateCasingRow(csg.id, {
                                    weightPpf: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className={`${inputBase} font-mono text-right`}
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={csg.grade}
                                onChange={(e) => updateCasingRow(csg.id, { grade: e.target.value })}
                                className={`${inputBase} font-mono`}
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <div className="flex items-center gap-1.5">
                                <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => setCasingRunMode(csg, 'surface')}
                                    className={`px-2 py-0.5 text-[10.5px] font-semibold rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                                      !runInfo.isLiner
                                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                                    }`}
                                  >
                                    Surface
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setCasingRunMode(csg, 'liner')}
                                    className={`px-2 py-0.5 text-[10.5px] font-semibold rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                                      runInfo.isLiner
                                        ? 'bg-teal-700 text-white'
                                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                                    }`}
                                  >
                                    Liner
                                  </button>
                                </div>
                                {runInfo.isLiner && (
                                  <input
                                    type="number"
                                    min={0}
                                    value={runInfo.topDepthFt}
                                    onChange={(e) => {
                                      const v = Math.max(0, Number(e.target.value) || 0);
                                      updateCasingRow(csg.id, {
                                        isLiner: true,
                                        topDepthFt: v,
                                        top: `TOL ${Math.round(v).toLocaleString()}' (Liner)`,
                                      });
                                    }}
                                    title="Top of Liner (TOL) depth in ft MD"
                                    placeholder="TOL ft"
                                    className={`${inputBase} font-mono text-right tabular-nums w-20 ${
                                      runInfo.topDepthFt >= csg.shoeDepthFt
                                        ? 'border-rose-500 dark:border-rose-500 bg-rose-50/60 dark:bg-rose-950/30'
                                        : 'border-teal-400 dark:border-teal-700'
                                    }`}
                                  />
                                )}
                              </div>
                              {runInfo.isLiner && runInfo.topDepthFt >= csg.shoeDepthFt && (
                                <div className="mt-1 text-[10px] font-medium text-rose-700 dark:text-rose-400">
                                  TOL must be shallower than Shoe MD
                                </div>
                              )}
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="number"
                                min="0"
                                value={csg.shoeDepthFt}
                                onChange={(e) =>
                                  updateCasingRow(csg.id, {
                                    shoeDepthFt: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className={`${inputBase} font-mono text-right tabular-nums font-semibold`}
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={csg.driftIdIn}
                                onChange={(e) =>
                                  updateCasingRow(csg.id, { driftIdIn: e.target.value })
                                }
                                className={`${inputBase} font-mono text-right`}
                              />
                            </td>
                            <td className="py-1.5 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => removeCasingRow(csg.id)}
                                className="text-slate-400 hover:text-red-600 cursor-pointer"
                                aria-label="Remove casing"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 2B-2. Open Hole Sections (Multi-Section Diameter-True Borehole) */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Open Hole Sections (Multi-Section Borehole · Scaled to True Diameter)
                  </h4>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    · {computed.openHoles.length} section{computed.openHoles.length === 1 ? '' : 's'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={addOpenHoleRow}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-700 dark:text-teal-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Open Hole</span>
                </button>
              </div>

              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                      <th className="py-2 px-2 w-64">Hole Size (in)</th>
                      <th className="py-2 px-2 w-28">Top (ft MD)</th>
                      <th className="py-2 px-2 w-28">Bottom (ft MD)</th>
                      <th className="py-2 px-2 w-20 text-right">Length</th>
                      <th className="py-2 px-2">Formation / Notes</th>
                      <th className="py-2 px-2 w-10" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                    {computed.openHoles.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-4 text-center text-slate-400 dark:text-slate-500 text-xs">
                          No open hole sections defined. Click &ldquo;Add Open Hole&rdquo; above to add an open hole interval.
                        </td>
                      </tr>
                    ) : (
                      computed.openHoles.map((oh) => {
                        const rawOh =
                          (model.openHoles ?? []).find((r) => r.id === oh.id) ?? oh;
                        const ohTopRaw = rawOh.topDepthFt;
                        const ohBotRaw = rawOh.bottomDepthFt;
                        const hasInvalidOhInterval = ohTopRaw >= ohBotRaw;
                        const ohDia = parseFractionInches(oh.size);
                        // Check if this open hole overlaps any casing whose OD >= open hole diameter (physically impossible!)
                        const overlappingCasings = computed.casings.filter((csg) => {
                          const runInfo = getCasingRunInfo(csg);
                          const cTop = runInfo.isLiner ? runInfo.topDepthFt : 0;
                          const cBot = csg.shoeDepthFt;
                          return oh.topDepthFt < cBot && oh.bottomDepthFt > cTop;
                        });
                        const maxOverlappingCsg = overlappingCasings.reduce<
                          { size: string; od: number } | null
                        >((best, csg) => {
                          const od = parseFractionInches(csg.size);
                          if (!best || od > best.od) return { size: csg.size, od };
                          return best;
                        }, null);
                        const hasOverlapConflict =
                          maxOverlappingCsg !== null &&
                          ohDia > 0 &&
                          ohDia <= maxOverlappingCsg.od;
                        const suggestedFixSize = maxOverlappingCsg
                          ? suggestHoleSizeForCasingInside(maxOverlappingCsg.od)
                          : null;
                        const matchedPreset = STANDARD_OPEN_HOLE_SIZES.find(
                          (s) => Math.abs(s.diameterIn - ohDia) < 0.05
                        );

                        return (
                          <tr
                            key={oh.id}
                            className={
                              hasOverlapConflict || hasInvalidOhInterval
                                ? 'bg-amber-50/80 dark:bg-amber-950/30'
                                : undefined
                            }
                          >
                            <td className="py-1.5 px-2">
                              <div className="flex items-center gap-1.5">
                                <div className="relative w-40 shrink-0">
                                  <select
                                    value={matchedPreset?.size ?? ''}
                                    onChange={(e) => {
                                      if (e.target.value) {
                                        updateOpenHoleRow(oh.id, { size: e.target.value });
                                      }
                                    }}
                                    className="w-full appearance-none pl-2 pr-7 py-1 text-[11px] font-mono font-semibold bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
                                  >
                                    <option value="">Custom size...</option>
                                    {STANDARD_OPEN_HOLE_SIZES.map((s) => (
                                      <option key={s.size} value={s.size}>
                                        {s.size} · {s.typicalCasingInside}
                                      </option>
                                    ))}
                                  </select>
                                  <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                                </div>
                                <input
                                  type="text"
                                  value={oh.size}
                                  onChange={(e) =>
                                    updateOpenHoleRow(oh.id, { size: e.target.value })
                                  }
                                  placeholder='8 1/2"'
                                  className={`${inputBase} w-20 font-mono font-semibold`}
                                />
                              </div>
                              {hasOverlapConflict && maxOverlappingCsg && suggestedFixSize && (
                                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-amber-800 dark:text-amber-200">
                                  <AlertTriangle className="w-3 h-3 shrink-0 text-amber-600" />
                                  <span>
                                    Hole ({oh.size}) must be larger than overlapping {maxOverlappingCsg.size} casing
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateOpenHoleRow(oh.id, { size: suggestedFixSize })
                                    }
                                    className="px-1.5 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white font-mono font-bold cursor-pointer"
                                  >
                                    Fix → {suggestedFixSize}
                                  </button>
                                </div>
                              )}
                              {hasInvalidOhInterval && (
                                <div className="mt-1 flex items-center gap-1 text-[10px] font-medium text-rose-700 dark:text-rose-400">
                                  <AlertTriangle className="w-3 h-3 shrink-0" />
                                  <span>Open Hole Bottom must be deeper than Top</span>
                                </div>
                              )}
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="number"
                                min="0"
                                value={ohTopRaw}
                                onChange={(e) =>
                                  updateOpenHoleRow(oh.id, {
                                    topDepthFt: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className={`${inputBase} font-mono text-right tabular-nums`}
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="number"
                                min="0"
                                value={ohBotRaw}
                                onChange={(e) =>
                                  updateOpenHoleRow(oh.id, {
                                    bottomDepthFt: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className={`${inputBase} font-mono text-right tabular-nums font-semibold ${
                                  hasInvalidOhInterval ? 'border-rose-500 dark:border-rose-500' : ''
                                }`}
                              />
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {oh.lengthFt.toLocaleString()}&apos;
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={oh.formation ?? ''}
                                onChange={(e) =>
                                  updateOpenHoleRow(oh.id, { formation: e.target.value })
                                }
                                placeholder="e.g. Bahariya / Open Hole"
                                className={inputBase}
                              />
                            </td>
                            <td className="py-1.5 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => removeOpenHoleRow(oh.id)}
                                className="text-slate-400 hover:text-red-600 cursor-pointer"
                                aria-label="Remove open hole section"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 2C. Perforation Intervals */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Perforation Intervals (Producing · Isolated · Cemented · Proposed)
                </h4>
                <button
                  type="button"
                  onClick={addPerfRow}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-700 dark:text-teal-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Perforation Zone</span>
                </button>
              </div>

              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                      <th className="py-2 px-2 w-12">ID</th>
                      <th className="py-2 px-2">Formation / Zone</th>
                      <th className="py-2 px-2 w-24">From (ft)</th>
                      <th className="py-2 px-2 w-24">To (ft)</th>
                      <th className="py-2 px-2 w-16 text-right">Net</th>
                      {model.sidetrack?.enabled && (
                        <th className="py-2 px-2 w-24">Hole</th>
                      )}
                      <th className="py-2 px-2 w-72">Zone Status</th>
                      <th className="py-2 px-2 w-8" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                    {computed.perforations.length === 0 ? (
                      <tr>
                        <td colSpan={model.sidetrack?.enabled ? 8 : 7} className="py-4 text-center text-slate-400 text-xs">
                          No perforation intervals defined. Click &ldquo;Add Perforation Zone&rdquo; above if the well is perforated.
                        </td>
                      </tr>
                    ) : (
                      computed.perforations.map((perf) => {
                        const pal = getPerfStatusPalette(perf.status);
                        return (
                          <tr
                            key={perf.id}
                            id={`editor-row-${perf.id}`}
                            className={
                              selectedElement?.id === perf.id
                                ? 'bg-teal-50/70 dark:bg-teal-950/30 ring-1 ring-inset ring-teal-600/60'
                                : undefined
                            }
                          >
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={perf.code}
                                onChange={(e) => updatePerfRow(perf.id, { code: e.target.value })}
                                className={`${inputBase} font-mono font-bold text-center`}
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={perf.zone}
                                onChange={(e) => updatePerfRow(perf.id, { zone: e.target.value })}
                                className={inputBase}
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="number"
                                min="0"
                                value={perf.fromFt}
                                onChange={(e) =>
                                  updatePerfRow(perf.id, {
                                    fromFt: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className={`${inputBase} font-mono text-right tabular-nums ${
                                  perf.fromFt >= perf.toFt ? 'border-rose-500 dark:border-rose-500' : ''
                                }`}
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="number"
                                min="0"
                                value={perf.toFt}
                                onChange={(e) =>
                                  updatePerfRow(perf.id, {
                                    toFt: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className={`${inputBase} font-mono text-right tabular-nums ${
                                  perf.fromFt >= perf.toFt ? 'border-rose-500 dark:border-rose-500' : ''
                                }`}
                              />
                              {perf.fromFt >= perf.toFt && (
                                <div className="mt-0.5 text-[10px] font-medium text-rose-700 dark:text-rose-400">
                                  To &gt; From
                                </div>
                              )}
                            </td>
                            <td
                              className="py-1.5 px-2 text-right font-mono font-semibold"
                              style={{ color: `#${pal.primaryHex}` }}
                            >
                              {perf.intervalFt}&apos;
                            </td>
                            {model.sidetrack?.enabled && (
                              <td className="py-1.5 px-2">
                                <div className="relative">
                                  <select
                                    value={perf.branch === 'sidetrack' ? 'sidetrack' : 'parent'}
                                    onChange={(e) =>
                                      updatePerfRow(perf.id, {
                                        branch: e.target.value as HoleBranch,
                                      })
                                    }
                                    className={`w-full appearance-none pl-2 pr-7 py-1 text-[11px] font-semibold rounded-md border focus:outline-none focus:border-teal-600 cursor-pointer ${
                                      perf.branch === 'sidetrack'
                                        ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-400 text-teal-800 dark:text-teal-300'
                                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                                    }`}
                                  >
                                    <option value="parent">Parent</option>
                                    <option value="sidetrack">{model.sidetrack.label || 'ST-1'}</option>
                                  </select>
                                  <ChevronDown className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                                </div>
                              </td>
                            )}
                            <td className="py-1.5 px-2">
                              <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700">
                                {(['Producing', 'Isolated', 'Cemented', 'Proposed'] as PerfStatus[]).map(
                                  (st) => {
                                    const active = perf.status === st;
                                    const activeStyle =
                                      st === 'Producing'
                                        ? 'bg-emerald-700 text-white'
                                        : st === 'Isolated'
                                        ? 'bg-slate-600 text-white'
                                        : st === 'Cemented'
                                        ? 'bg-slate-800 text-white'
                                        : 'bg-amber-600 text-white';
                                    return (
                                      <button
                                        key={st}
                                        type="button"
                                        onClick={() => updatePerfRow(perf.id, { status: st })}
                                        className={`px-2 py-1 text-[11px] font-medium rounded-xs transition-colors cursor-pointer whitespace-nowrap ${
                                          active
                                            ? activeStyle
                                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                                        }`}
                                      >
                                        {st}
                                      </button>
                                    );
                                  }
                                )}
                              </div>
                            </td>
                            <td className="py-1.5 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => removePerfRow(perf.id)}
                                aria-label={`Remove zone ${perf.zone}`}
                                className="text-slate-400 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 2D. Downhole Plugs & Barriers (PBTD / CIBP / Cement Plugs / Tubing Plugs) */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Downhole Plugs &amp; Isolation Barriers (PBTD · Bridge Plug · Tubing Plug · Retainer · Cement Plug)
                </h4>
                <button
                  type="button"
                  onClick={() => addBarrierFromTemplate('bridge_plug')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-700 dark:text-teal-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Barrier</span>
                </button>
              </div>

              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                      <th className="py-2 px-2 w-48">Plug Type</th>
                      <th className="py-2 px-2 min-w-[300px]">Model / Size &amp; Label</th>
                      <th className="py-2 px-2 w-24">Top (ft MD)</th>
                      <th className="py-2 px-2 w-24">Bottom (ft)</th>
                      <th className="py-2 px-2 w-24">Cmt Cap (ft)</th>
                      {model.sidetrack?.enabled && (
                        <th className="py-2 px-2 w-24">Hole</th>
                      )}
                      <th className="py-2 px-2">Notes</th>
                      <th className="py-2 px-2 w-10" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                    {computed.barriers.length === 0 ? (
                      <tr>
                        <td colSpan={model.sidetrack?.enabled ? 8 : 7} className="py-4 text-center text-slate-400 text-xs">
                          No downhole plugs added. Click &ldquo;Add Barrier&rdquo; above to add a Bridge Plug, Tubing Plug, Cement Retainer, or Cement Plug.
                        </td>
                      </tr>
                    ) : (
                      computed.barriers.map((bar) => {
                        const catalogSpecs = getBarrierCatalogForKind(bar.kind);
                        const groupedSpecs = catalogSpecs.reduce<
                          Record<string, typeof catalogSpecs>
                        >((acc, sp) => {
                          (acc[sp.group] ||= []).push(sp);
                          return acc;
                        }, {});
                        const matchedSpec = catalogSpecs.find(
                          (sp) =>
                            sp.defaultLabel.toLowerCase() ===
                            bar.label.trim().toLowerCase()
                        );

                        return (
                          <tr
                            key={bar.id}
                            id={`editor-row-${bar.id}`}
                            className={
                              selectedElement?.id === bar.id
                                ? 'bg-teal-50/70 dark:bg-teal-950/30 ring-1 ring-inset ring-teal-600/60'
                                : undefined
                            }
                          >
                            <td className="py-1.5 px-2">
                              <div className="relative">
                                <select
                                  value={bar.kind}
                                  onChange={(e) =>
                                    changeBarrierKind(
                                      bar.id,
                                      e.target.value as BarrierKind
                                    )
                                  }
                                  className="w-full appearance-none pl-2 pr-7 py-1 text-[11px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
                                >
                                  {BARRIER_LIBRARY.map((bl) => (
                                    <option key={bl.kind} value={bl.kind}>
                                      {bl.shortLabel}
                                    </option>
                                  ))}
                                </select>
                                <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                              </div>
                            </td>
                            <td className="py-1.5 px-2">
                              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5">
                                <div className="relative sm:w-56 shrink-0">
                                  <select
                                    value={matchedSpec?.id ?? ''}
                                    onChange={(e) => {
                                      if (e.target.value) {
                                        applyBarrierCatalogSpec(bar.id, e.target.value);
                                      }
                                    }}
                                    title="Select standard API/OEM Plug Type & Size"
                                    className="w-full appearance-none pl-2 pr-7 py-1 text-[11px] font-medium bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
                                  >
                                    <option value="">
                                      Select Type &amp; Size ({catalogSpecs.length})...
                                    </option>
                                    {Object.entries(groupedSpecs).map(([grp, specs]) => (
                                      <optgroup key={grp} label={grp}>
                                        {specs.map((sp) => (
                                          <option key={sp.id} value={sp.id}>
                                            {sp.label}
                                          </option>
                                        ))}
                                      </optgroup>
                                    ))}
                                  </select>
                                  <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                                </div>
                                <input
                                  type="text"
                                  value={bar.label}
                                  onChange={(e) =>
                                    updateBarrierRow(bar.id, { label: e.target.value })
                                  }
                                  placeholder="Custom plug label..."
                                  className={inputBase}
                                />
                              </div>
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="number"
                                min="0"
                                value={bar.topDepthFt}
                                onChange={(e) =>
                                  updateBarrierRow(bar.id, {
                                    topDepthFt: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className={`${inputBase} font-mono text-right tabular-nums ${
                                  bar.bottomDepthFt > 0 && bar.topDepthFt >= bar.bottomDepthFt
                                    ? 'border-rose-500 dark:border-rose-500'
                                    : ''
                                }`}
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="number"
                                min="0"
                                value={bar.bottomDepthFt}
                                onChange={(e) =>
                                  updateBarrierRow(bar.id, {
                                    bottomDepthFt: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className={`${inputBase} font-mono text-right tabular-nums ${
                                  bar.bottomDepthFt > 0 && bar.topDepthFt >= bar.bottomDepthFt
                                    ? 'border-rose-500 dark:border-rose-500'
                                    : ''
                                }`}
                              />
                              {bar.bottomDepthFt > 0 && bar.topDepthFt >= bar.bottomDepthFt && (
                                <div className="mt-0.5 text-[10px] font-medium text-rose-700 dark:text-rose-400">
                                  Bottom &gt; Top
                                </div>
                              )}
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="number"
                                disabled={bar.kind !== 'bridge_plug'}
                                value={bar.cementCapFt ?? 0}
                                onChange={(e) =>
                                  updateBarrierRow(bar.id, {
                                    cementCapFt: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className={`${inputBase} font-mono text-right tabular-nums disabled:opacity-40`}
                              />
                            </td>
                            {model.sidetrack?.enabled && (
                              <td className="py-1.5 px-2">
                                <div className="relative">
                                  <select
                                    value={bar.branch === 'sidetrack' ? 'sidetrack' : 'parent'}
                                    onChange={(e) =>
                                      updateBarrierRow(bar.id, {
                                        branch: e.target.value as HoleBranch,
                                      })
                                    }
                                    className={`w-full appearance-none pl-2 pr-7 py-1 text-[11px] font-semibold rounded-md border focus:outline-none focus:border-teal-600 cursor-pointer ${
                                      bar.branch === 'sidetrack'
                                        ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-400 text-teal-800 dark:text-teal-300'
                                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                                    }`}
                                  >
                                    <option value="parent">Parent</option>
                                    <option value="sidetrack">{model.sidetrack.label || 'ST-1'}</option>
                                  </select>
                                  <ChevronDown className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                                </div>
                              </td>
                            )}
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={bar.notes}
                                onChange={(e) =>
                                  updateBarrierRow(bar.id, { notes: e.target.value })
                                }
                                className={inputBase}
                              />
                            </td>
                            <td className="py-1.5 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => removeBarrierRow(bar.id)}
                                className="text-slate-400 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* STEP 3: COMPLETION STRING & FULL DOWNHOLE TOOLS CATALOG          */}
        {/* ================================================================ */}
        {activeTab === 'equipment' && (
          <div className="space-y-3">
            {/* Compact Default Size / Grade & Live String Summary Bar */}
            <div className="px-3 py-2 bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 rounded-md flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Completion String (Top to Bottom)
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                  Lift: <strong className="text-slate-900 dark:text-slate-200">{computed.activeLiftType}</strong> · EOT: <strong className="text-slate-900 dark:text-slate-200">{computed.eotFt.toLocaleString()}&apos; MD</strong>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="inline-flex items-center gap-1.5 text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">Default Size:</span>
                  <div className="relative">
                    <select
                      value={selectedToolSize}
                      onChange={(e) => setSelectedToolSize(e.target.value)}
                      className="appearance-none pl-2 pr-6 py-1 text-[11px] font-mono font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
                    >
                      {STANDARD_TOOL_SIZES.map((s) => (
                        <option key={s.size} value={s.size}>
                          {s.size}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5 text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">Grade:</span>
                  <div className="relative">
                    <select
                      value={selectedToolGrade}
                      onChange={(e) => setSelectedToolGrade(e.target.value)}
                      className="appearance-none pl-2 pr-6 py-1 text-[11px] font-mono font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
                    >
                      {COMPLETION_MATERIAL_GRADES.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => addEquipmentFromTemplate('tubing')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Component</span>
                </button>
              </div>
            </div>

            {/* Inline Multi-PSN Seating Picker when adding a Sucker Rod Pump (SRP) */}
            {pendingSrpSeating && (() => {
              const availablePsns = computed.tubing.filter((r) => r.kind === 'psn');
              if (availablePsns.length === 0) return null;
              const activePsnId = availablePsns.some((p) => p.id === pendingSrpSeating.psnId)
                ? pendingSrpSeating.psnId
                : availablePsns[availablePsns.length - 1].id;
              return (
                <div className="p-3.5 rounded-md border-2 border-violet-400 dark:border-violet-600 bg-violet-50/90 dark:bg-violet-950/40 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-violet-950 dark:text-violet-100">
                        Select Pump Seating Nipple (PSN) for Sucker Rod Pump (SRP)
                      </div>
                      <p className="text-[11px] text-violet-800/90 dark:text-violet-300 mt-0.5">
                        Multiple PSNs detected in string — pick which PSN to seat the SRP pump in and choose hold-down orientation.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingSrpSeating(null)}
                      className="px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {availablePsns.map((psn, pIdx) => {
                      const isPicked = psn.id === activePsnId;
                      return (
                        <button
                          key={psn.id}
                          type="button"
                          onClick={() =>
                            setPendingSrpSeating({ ...pendingSrpSeating, psnId: psn.id })
                          }
                          className={`text-left p-2.5 rounded border transition-all cursor-pointer ${
                            isPicked
                              ? 'bg-amber-100/90 dark:bg-amber-950/60 border-amber-500 ring-2 ring-violet-500/70'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-amber-400'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-bold text-amber-900 dark:text-amber-200">
                              PSN #{pIdx + 1} (Item {psn.itemNo})
                            </span>
                            <span className="text-[11px] font-mono font-bold text-slate-900 dark:text-slate-100">
                              @ {psn.topDepthFt.toLocaleString()}&apos; MD
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-700 dark:text-slate-300 truncate mt-0.5">
                            {psn.description} · OD {psn.maxOd}&quot;
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-violet-200/80 dark:border-violet-800">
                    <div className="inline-flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11px] font-semibold text-violet-900 dark:text-violet-200">
                        Hold-Down:
                      </span>
                      <div className="inline-flex p-0.5 rounded bg-white dark:bg-slate-900 border border-violet-300 dark:border-violet-700">
                        <button
                          type="button"
                          onClick={() =>
                            setPendingSrpSeating({
                              ...pendingSrpSeating,
                              psnId: activePsnId,
                              seatMode: 'bottom_hold_down',
                            })
                          }
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded-xs cursor-pointer transition-colors ${
                            pendingSrpSeating.seatMode === 'bottom_hold_down'
                              ? 'bg-violet-700 text-white'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                          }`}
                        >
                          ↑ Bottom Hold-Down (Above PSN · RWB/RHB)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingSrpSeating({
                              ...pendingSrpSeating,
                              psnId: activePsnId,
                              seatMode: 'top_hold_down',
                            })
                          }
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded-xs cursor-pointer transition-colors ${
                            pendingSrpSeating.seatMode === 'top_hold_down'
                              ? 'bg-violet-700 text-white'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                          }`}
                        >
                          ↓ Top Hold-Down (Below PSN · RWA/RHA)
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        confirmAddSrpAtPsn(activePsnId, pendingSrpSeating.seatMode)
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-violet-700 hover:bg-violet-800 rounded cursor-pointer shadow-xs"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Seat SRP Pump at Selected PSN</span>
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* Minimum String Drift ID Summary Strip */}
            {(() => {
              const driftCandidates = computed.tubing
                .filter((r) => r.kind !== 'datum' && r.kind !== 'esp' && r.kind !== 'bull_plug')
                .map((r) => {
                  const dStr = resolveToolDriftIdIn(r);
                  const dNum = parseFloat(dStr);
                  return { row: r, dStr, dNum };
                })
                .filter((x) => Number.isFinite(x.dNum) && x.dNum > 0)
                .sort((a, b) => a.dNum - b.dNum);
              const tightest = driftCandidates[0];
              if (!tightest) return null;
              return (
                <div className="mb-2 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-2 text-slate-700 dark:text-slate-300">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      Tightest String Drift ID:
                    </span>
                    <span className="font-mono font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                      {tightest.dNum.toFixed(3)}&quot;
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      @ Item {tightest.row.itemNo} — {tightest.row.description} ({tightest.row.topDepthFt.toLocaleString()}&apos; MD)
                    </span>
                  </div>
                  <span className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                    Max pass-through tool OD &lt; {tightest.dNum.toFixed(3)}&quot;
                  </span>
                </div>
              );
            })()}

            {/* Editable Completion String Table (Top to Bottom) */}
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                    <th className="py-2 px-2 w-16">Order</th>
                    <th className="py-2 px-2 w-44">Tool Type</th>
                    <th className="py-2 px-2 w-14">Jts</th>
                    <th className="py-2 px-2">Description &amp; API / Giant / Global Picker</th>
                    <th className="py-2 px-2 w-18 text-right">Min ID</th>
                    <th className="py-2 px-2 w-20 text-right text-slate-700 dark:text-slate-300">Drift ID</th>
                    <th className="py-2 px-2 w-18 text-right">Max OD</th>
                    <th className="py-2 px-2 w-22">Length (ft)</th>
                    <th className="py-2 px-2 w-22 text-right">Top (ft MD)</th>
                    <th className="py-2 px-2 w-9" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                  {computed.tubing.map((row, idx) => (
                    <tr
                      key={row.id}
                      id={`editor-row-${row.id}`}
                      className={
                        selectedElement?.id === row.id
                          ? 'bg-teal-50/70 dark:bg-teal-950/30 ring-1 ring-inset ring-teal-600/60'
                          : undefined
                      }
                    >
                      <td className="py-1.5 px-2">
                        <div className="flex items-center gap-1">
                          <span
                            className="inline-flex items-center justify-center w-6 h-6 rounded font-mono text-[10px] font-bold text-white shrink-0"
                            style={{ backgroundColor: `#${row.colorHex}` }}
                          >
                            {row.itemNo}
                          </span>
                          {row.kind !== 'datum' && (
                            <div className="flex flex-col">
                              <button
                                type="button"
                                disabled={idx <= 1}
                                onClick={() => moveTubingRow(idx, -1)}
                                className="text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                                aria-label="Move up"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx >= computed.tubing.length - 1}
                                onClick={() => moveTubingRow(idx, 1)}
                                className="text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                                aria-label="Move down"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="py-1.5 px-2">
                        {row.kind === 'datum' ? (
                          <span className="font-mono text-[11px] text-slate-500 uppercase">
                            DATUM
                          </span>
                        ) : (
                          <div className="flex items-center gap-1">
                            <div className="relative flex-1 min-w-0">
                              <select
                                value={row.kind}
                                onChange={(e) => {
                                  const nextKind = e.target.value as TubingComponentKind;
                                  if (nextKind === 'srp') {
                                    activateSrpTemplate();
                                    selectTab('pump_specs');
                                    return;
                                  }
                                  const sized = buildSizedEquipmentFromCatalog(
                                    nextKind,
                                    selectedToolSize,
                                    selectedToolGrade
                                  );
                                  const matchingSpecs = getStandardSpecsForKind(nextKind);
                                  const matchedTool =
                                    matchingSpecs.find((s) => s.size === selectedToolSize) ??
                                    matchingSpecs[0];
                                  const defaultPacker =
                                    nextKind === 'packer' ? STANDARD_PACKER_CATALOG[0] : undefined;
                                  updateTubingRow(row.id, {
                                    kind: nextKind,
                                    colorHex: sized.colorHex,
                                    description:
                                      defaultPacker?.description ??
                                      matchedTool?.description ??
                                      sized.description,
                                    minId: defaultPacker?.minId ?? matchedTool?.minId ?? sized.minId,
                                    driftId:
                                      defaultPacker?.driftIdIn ??
                                      matchedTool?.driftIdIn ??
                                      resolveToolDriftIdIn({
                                        kind: nextKind,
                                        description: matchedTool?.description ?? sized.description,
                                        minId: matchedTool?.minId ?? sized.minId,
                                        maxOd: matchedTool?.maxOd ?? sized.maxOd,
                                      }),
                                    maxOd: defaultPacker?.maxOd ?? matchedTool?.maxOd ?? sized.maxOd,
                                    lengthFt:
                                      defaultPacker?.lengthFt ??
                                      matchedTool?.lengthFt ??
                                      sized.lengthFt,
                                    valveState: matchedTool?.valveState ?? sized.valveState,
                                    packerProfile: defaultPacker?.packerProfile,
                                    vendor: defaultPacker?.vendor ?? matchedTool?.vendor,
                                    toolCode: defaultPacker?.code,
                                    setMethod: defaultPacker?.settingMethod ?? matchedTool?.setMethod,
                                    setPressurePsi: defaultPacker?.setPressurePsi,
                                    setWeightNote: defaultPacker?.setWeightNote,
                                    releaseMethod: defaultPacker?.releaseMethod ?? matchedTool?.releaseMethod,
                                    releaseForceLbs: defaultPacker?.releaseForceLbs,
                                    releasePressurePsi: defaultPacker?.releasePressurePsi,
                                    shearPinInfo: defaultPacker?.shearPinInfo,
                                    diffPressurePsi: defaultPacker?.diffPressurePsi,
                                    maxTempF: defaultPacker?.maxTempF,
                                    ...(nextKind === 'hanger'
                                      ? { hangerType: 'esp_feedthrough' as const }
                                      : {}),
                                  });
                                }}
                                className="w-full appearance-none pl-2 pr-6 py-1 text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
                              >
                                {TOOL_CATEGORY_GROUPS.map((grp) => {
                                  const grpItems = EQUIPMENT_LIBRARY.filter(
                                    (e) => e.category === grp.key
                                  );
                                  if (grpItems.length === 0) return null;
                                  return (
                                    <optgroup key={grp.key} label={grp.label}>
                                      {grpItems.map((eq) => (
                                        <option key={eq.kind} value={eq.kind}>
                                          {eq.kind === 'srp'
                                            ? 'SRP (Configure in Pump Specs)'
                                            : eq.shortLabel}
                                        </option>
                                      ))}
                                    </optgroup>
                                  );
                                })}
                              </select>
                              <ChevronDown className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                            </div>
                            {row.kind === 'ssd' && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateTubingRow(row.id, {
                                    valveState: row.valveState === 'open' ? 'closed' : 'open',
                                  })
                                }
                                className={`px-1.5 py-1 text-[10px] font-mono font-bold rounded border cursor-pointer shrink-0 ${
                                  row.valveState === 'open'
                                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300'
                                    : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300'
                                }`}
                                title="Toggle SSD Open / Closed"
                              >
                                {row.valveState === 'open' ? 'OPEN' : 'SHUT'}
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="text"
                          value={row.joints}
                          disabled={row.kind === 'datum'}
                          onChange={(e) => {
                            const nextJoints = e.target.value;
                            if (row.kind === 'tubing') {
                              const jtsNum = parseFloat(nextJoints);
                              if (Number.isFinite(jtsNum) && jtsNum > 0) {
                                const prevJts = parseFloat(row.joints);
                                const prevAvg =
                                  Number.isFinite(prevJts) && prevJts > 0 && row.lengthFt > 0
                                    ? row.lengthFt / prevJts
                                    : 31;
                                const avgJtFt = prevAvg >= 25 && prevAvg <= 45 ? prevAvg : 31;
                                updateTubingRow(row.id, {
                                  joints: nextJoints,
                                  lengthFt: Number((jtsNum * avgJtFt).toFixed(2)),
                                });
                                return;
                              }
                            }
                            updateTubingRow(row.id, { joints: nextJoints });
                          }}
                          title={
                            row.kind === 'tubing'
                              ? 'Enter joints — auto-calculates total length (×31 ft/jt) & depths'
                              : undefined
                          }
                          className={`${inputBase} font-mono text-center disabled:opacity-60`}
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        {(() => {
                          const toolSpecs = getStandardSpecsForKind(row.kind);
                          const matchedToolSpec = toolSpecs.find(
                            (s) =>
                              s.description === row.description ||
                              (s.minId === row.minId &&
                                s.maxOd === row.maxOd &&
                                s.lengthFt === row.lengthFt)
                          );
                          const matchedTubingSpec =
                            row.kind === 'tubing'
                              ? STANDARD_TUBING_CATALOG.find(
                                  (s) =>
                                    s.description === row.description ||
                                    (s.minId === row.minId && s.maxOd === row.maxOd)
                                )
                              : undefined;
                          const matchedHangerSpec =
                            row.kind === 'hanger'
                              ? STANDARD_HANGER_CATALOG.find(
                                  (h) => h.description === row.description
                                ) ??
                                STANDARD_HANGER_CATALOG.find(
                                  (h) =>
                                    h.hangerType === row.hangerType &&
                                    h.minId === row.minId
                                ) ??
                                STANDARD_HANGER_CATALOG.find(
                                  (h) => h.hangerType === row.hangerType
                                )
                              : undefined;
                          const matchedPackerSpec =
                            row.kind === 'packer'
                              ? (row.toolCode
                                  ? STANDARD_PACKER_CATALOG.find((p) => p.code === row.toolCode)
                                  : undefined) ??
                                STANDARD_PACKER_CATALOG.find(
                                  (p) => p.description === row.description
                                ) ??
                                STANDARD_PACKER_CATALOG.find(
                                  (p) => p.packerProfile === row.packerProfile
                                )
                              : undefined;
                          const apiCode =
                            matchedToolSpec?.apiSpec ??
                            matchedHangerSpec?.apiSpec ??
                            matchedPackerSpec?.apiSpec ??
                            getGoverningApiSpecLabel(row.kind);
                          const toolGroups = (() => {
                            if (toolSpecs.length === 0) return [];
                            const map = new Map<string, typeof toolSpecs>();
                            for (const spec of toolSpecs) {
                              const grp =
                                !spec.vendor || spec.vendor === 'API Standard'
                                  ? `${apiCode} Standard`
                                  : spec.vendor;
                              const arr = map.get(grp) ?? [];
                              arr.push(spec);
                              map.set(grp, arr);
                            }
                            const stdLabel = `${apiCode} Standard`;
                            return Array.from(map.entries())
                              .sort(([a], [b]) => {
                                if (a === stdLabel) return 1;
                                if (b === stdLabel) return -1;
                                const ia = TOOL_VENDOR_ORDER.indexOf(a);
                                const ib = TOOL_VENDOR_ORDER.indexOf(b);
                                if (ia !== -1 && ib !== -1) return ia - ib;
                                if (ia !== -1) return -1;
                                if (ib !== -1) return 1;
                                return a.localeCompare(b);
                              })
                              .map(([label, items]) => ({ label, items }));
                          })();

                          return (
                            <div className="flex flex-col sm:flex-row gap-1">
                              <input
                                type="text"
                                value={row.description}
                                onChange={(e) =>
                                  updateTubingRow(row.id, { description: e.target.value })
                                }
                                className={`${inputBase} flex-1`}
                              />
                              {row.kind === 'tubing' && (
                                <div className="relative sm:w-52 shrink-0">
                                  <select
                                    value={matchedTubingSpec?.id ?? ''}
                                    onChange={(e) => applyStandardTubingSpec(row.id, e.target.value)}
                                    className="w-full appearance-none pl-2 pr-7 py-1 text-[11px] bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100 font-medium focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
                                  >
                                    <option value="">API 5CT Tubing Spec...</option>
                                    {STANDARD_TUBING_CATALOG.map((spec) => (
                                      <option key={spec.id} value={spec.id}>
                                        {spec.label}
                                      </option>
                                    ))}
                                  </select>
                                  <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                                </div>
                              )}
                              {row.kind === 'hanger' && (
                                <div className="relative sm:w-64 shrink-0">
                                  <select
                                    value={matchedHangerSpec?.id ?? ''}
                                    onChange={(e) => applyStandardHangerSpec(row.id, e.target.value)}
                                    className="w-full appearance-none pl-2 pr-7 py-1 text-[11px] bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100 font-medium focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
                                  >
                                    <option value="">API 6A Hanger (Size &amp; Thread)...</option>
                                    {HANGER_GROUPS_PRECOMPUTED.map(({ group, items }) => (
                                      <optgroup key={group} label={group}>
                                        {items.map((h) => (
                                          <option key={h.id} value={h.id}>
                                            {h.label}
                                          </option>
                                        ))}
                                      </optgroup>
                                    ))}
                                  </select>
                                  <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                                </div>
                              )}
                              {row.kind === 'packer' && (
                                <div className="relative sm:w-72 shrink-0">
                                  <select
                                    value={matchedPackerSpec?.id ?? ''}
                                    onChange={(e) => applyStandardPackerSpec(row.id, e.target.value)}
                                    className="w-full appearance-none pl-2 pr-7 py-1 text-[11px] bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 font-medium focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
                                  >
                                    <option value="">Select Packer (Giant · OEMs · ESP)...</option>
                                    {PACKER_OPTGROUPS_PRECOMPUTED.map((grp) => (
                                      <optgroup key={grp.label} label={grp.label}>
                                        {grp.items.map((p) => (
                                          <option key={p.id} value={p.id}>
                                            {p.label} · Drift {p.driftIdIn}&quot;
                                          </option>
                                        ))}
                                      </optgroup>
                                    ))}
                                  </select>
                                  <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                                </div>
                              )}
                              {toolSpecs.length > 0 && (
                                <div className="relative sm:w-64 shrink-0">
                                  <select
                                    value={matchedToolSpec?.id ?? ''}
                                    onChange={(e) => applyStandardToolSpec(row.id, e.target.value)}
                                    className="w-full appearance-none pl-2 pr-7 py-1 text-[11px] bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100 font-medium focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
                                  >
                                    <option value="">{apiCode} / OEM Spec...</option>
                                    {toolGroups.length > 1
                                      ? toolGroups.map((grp) => (
                                          <optgroup key={grp.label} label={grp.label}>
                                            {grp.items.map((spec) => (
                                              <option key={spec.id} value={spec.id}>
                                                {spec.label}
                                              </option>
                                            ))}
                                          </optgroup>
                                        ))
                                      : toolSpecs.map((spec) => (
                                          <option key={spec.id} value={spec.id}>
                                            {spec.label}
                                          </option>
                                        ))}
                                  </select>
                                  <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                                </div>
                              )}
                            </div>
                          );
                        })()}
                        {(row.kind === 'packer' || row.kind === 'tac') && (() => {
                          const pInfo = resolvePackerOperationalInfo(row);
                          if (!pInfo) return null;
                          const isGiant = pInfo.vendor.toLowerCase().includes('giant');
                          const isEsp = row.packerProfile === 'esp_bypass';
                          return (
                            <div className="mt-1.5 p-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/70 space-y-1.5 text-[10.5px]">
                              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800 pb-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`px-1.5 py-0.5 text-[9.5px] font-mono font-bold rounded border uppercase ${
                                      isGiant
                                        ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                                        : 'bg-slate-200/80 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-600'
                                    }`}
                                  >
                                    {pInfo.vendor}
                                  </span>
                                  {isEsp && (
                                    <span className="px-1.5 py-0.5 text-[9.5px] font-mono font-bold rounded bg-sky-100 dark:bg-sky-950/60 text-sky-900 dark:text-sky-300 border border-sky-300 dark:border-sky-700">
                                      ESP BYPASS
                                    </span>
                                  )}
                                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                                    {pInfo.code}
                                  </span>
                                  <span className="text-slate-500">·</span>
                                  <span className="font-mono text-slate-600 dark:text-slate-300">
                                    {pInfo.validationGrade}
                                    {pInfo.diffPressurePsi ? ` · ${pInfo.diffPressurePsi.toLocaleString()} psi` : ''}
                                    {pInfo.maxTempF ? ` · ${pInfo.maxTempF}°F` : ''}
                                  </span>
                                </div>
                                <span className="font-mono font-bold text-amber-800 dark:text-amber-300">
                                  Drift ID: {pInfo.driftIdIn}&quot;
                                </span>
                              </div>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                <div className="space-y-0.5">
                                  <div className="text-[9.5px] font-bold uppercase tracking-wide text-sky-800 dark:text-sky-300">
                                    SET Procedure (Pressure / Weight / Turns)
                                  </div>
                                  <input
                                    type="text"
                                    value={row.setMethod ?? pInfo.setMethod}
                                    onChange={(e) => updateTubingRow(row.id, { setMethod: e.target.value })}
                                    className="w-full px-1.5 py-0.5 text-[10.5px] bg-white dark:bg-slate-950 border border-sky-200 dark:border-sky-800/70 rounded text-slate-900 dark:text-slate-100 font-medium"
                                    title="Setting method (editable)"
                                  />
                                  <input
                                    type="text"
                                    value={row.setPressurePsi ?? pInfo.setPressurePsi}
                                    onChange={(e) => updateTubingRow(row.id, { setPressurePsi: e.target.value })}
                                    placeholder="Set pressure (psi) or N/A"
                                    className="w-full px-1.5 py-0.5 text-[10px] font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-300"
                                    title="Set pressure in psi"
                                  />
                                  <div className="text-[9.5px] text-slate-500 dark:text-slate-400 leading-snug">
                                    {pInfo.setWeightNote}
                                  </div>
                                </div>
                                <div className="space-y-0.5">
                                  <div className="text-[9.5px] font-bold uppercase tracking-wide text-rose-800 dark:text-rose-300">
                                    RELEASE Procedure (Overpull lbs / Shear / Turns)
                                  </div>
                                  <input
                                    type="text"
                                    value={row.releaseMethod ?? pInfo.releaseMethod}
                                    onChange={(e) => updateTubingRow(row.id, { releaseMethod: e.target.value })}
                                    className="w-full px-1.5 py-0.5 text-[10.5px] bg-white dark:bg-slate-950 border border-rose-200 dark:border-rose-800/70 rounded text-slate-900 dark:text-slate-100 font-medium"
                                    title="Release method (editable)"
                                  />
                                  <input
                                    type="text"
                                    value={row.releaseForceLbs ?? pInfo.releaseForceLbs}
                                    onChange={(e) => updateTubingRow(row.id, { releaseForceLbs: e.target.value })}
                                    placeholder="Release overpull (lbs) / shear pins"
                                    className="w-full px-1.5 py-0.5 text-[10px] font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-300"
                                    title="Release force (lbs) / shear rating"
                                  />
                                  <div className="text-[9.5px] text-slate-500 dark:text-slate-400 leading-snug">
                                    {pInfo.shearPinInfo}
                                  </div>
                                </div>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-1 border-t border-slate-200/80 dark:border-slate-800">
                                <label className="space-y-0.5">
                                  <span className="block text-[9px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                    Top Sub → Top Slips (Ft)
                                  </span>
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={row.topSubToTopSlipsFt ?? ''}
                                    onChange={(e) =>
                                      updateTubingRow(row.id, {
                                        topSubToTopSlipsFt: e.target.value
                                          ? Math.max(0, Number(e.target.value) || 0)
                                          : undefined,
                                      })
                                    }
                                    placeholder={`${pInfo.topSubToTopSlipsFt}`}
                                    className="w-full px-1.5 py-0.5 text-[10px] font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200"
                                  />
                                </label>
                                {row.kind === 'packer' && (
                                  <label className="space-y-0.5">
                                    <span className="block text-[9px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                      Top Sub → Mid Elem (Ft)
                                    </span>
                                    <input
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      value={row.topSubToMidElementFt ?? ''}
                                      onChange={(e) =>
                                        updateTubingRow(row.id, {
                                          topSubToMidElementFt: e.target.value
                                            ? Math.max(0, Number(e.target.value) || 0)
                                            : undefined,
                                        })
                                      }
                                      placeholder={`${pInfo.topSubToMidElementFt ?? ''}`}
                                      className="w-full px-1.5 py-0.5 text-[10px] font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200"
                                    />
                                  </label>
                                )}
                                <label className="space-y-0.5">
                                  <span className="block text-[9px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                    Top Sub → Lower Slips (Ft)
                                  </span>
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={row.topSubToLowerSlipsFt ?? ''}
                                    onChange={(e) =>
                                      updateTubingRow(row.id, {
                                        topSubToLowerSlipsFt: e.target.value
                                          ? Math.max(0, Number(e.target.value) || 0)
                                          : undefined,
                                      })
                                    }
                                    placeholder={`${pInfo.topSubToLowerSlipsFt}`}
                                    className="w-full px-1.5 py-0.5 text-[10px] font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200"
                                  />
                                </label>
                              </div>
                              <div className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-2.5 py-2 space-y-1 text-[10px]">
                                <div className="font-bold text-slate-900 dark:text-white text-center">
                                  {row.description}
                                </div>
                                <div className="grid grid-cols-[auto_1fr_auto_auto] gap-x-2 gap-y-0.5 max-w-[260px] mx-auto items-center font-semibold text-slate-800 dark:text-slate-200">
                                  {pInfo.dimensionRows.map((dim) => (
                                    <React.Fragment key={dim.label}>
                                      <span className="inline-block w-2 h-2 border border-slate-600 dark:border-slate-300 rounded-[1px]" />
                                      <span>{dim.label}</span>
                                      <span className="font-mono tabular-nums text-right">{dim.formatted}</span>
                                      <span>Ft</span>
                                    </React.Fragment>
                                  ))}
                                </div>
                                <div className="pt-0.5 space-y-0.5 font-bold text-slate-900 dark:text-white text-center leading-snug">
                                  <div>□ {pInfo.formattedSetLine}</div>
                                  <div>□ {pInfo.formattedReleaseLine}</div>
                                </div>
                              </div>
                            </div>
                          );
                        })()}
                        {row.kind === 'srp' && (() => {
                          const psnList = computed.tubing.filter((t) => t.kind === 'psn');
                          const seatMode: SrpSeatMode = row.srpSeatMode ?? 'bottom_hold_down';
                          const linkedPsn = psnList.find((p) => p.id === row.seatedPsnId);
                          return (
                            <div className="flex flex-wrap items-center gap-1.5 mt-1.5 pt-1 border-t border-slate-200 dark:border-slate-800">
                              <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wide">
                                Seated PSN:
                              </span>
                              <div className="relative">
                                <select
                                  value={linkedPsn?.id ?? ''}
                                  onChange={(e) =>
                                    seatExistingSrpAtPsn(row.id, e.target.value, seatMode)
                                  }
                                  className="appearance-none pl-2 pr-7 py-0.5 text-[11px] font-medium bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
                                >
                                  <option value="">
                                    {psnList.length === 0 ? 'No PSN in string...' : '— Select PSN to seat —'}
                                  </option>
                                  {psnList.map((p, pIdx) => (
                                    <option key={p.id} value={p.id}>
                                      PSN #{pIdx + 1} (Item {p.itemNo}) · {p.description} @ {p.topDepthFt.toLocaleString()}&apos; MD
                                    </option>
                                  ))}
                                  <option value="__create_psn__">+ Auto-Create New PSN &amp; Seat Here</option>
                                </select>
                                <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextMode: SrpSeatMode =
                                    seatMode === 'bottom_hold_down'
                                      ? 'top_hold_down'
                                      : 'bottom_hold_down';
                                  if (linkedPsn) {
                                    seatExistingSrpAtPsn(row.id, linkedPsn.id, nextMode);
                                  } else {
                                    updateTubingRow(row.id, { srpSeatMode: nextMode });
                                  }
                                }}
                                title="Switch between Bottom Hold-Down (pump seated above/into PSN) and Top Hold-Down (pump hanging below PSN)"
                                className="px-2 py-0.5 text-[10.5px] font-mono font-semibold rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                              >
                                {seatMode === 'bottom_hold_down'
                                  ? '↑ Bottom HD (Above PSN)'
                                  : '↓ Top HD (Below PSN)'}
                              </button>
                            </div>
                          );
                        })()}
                      </td>
                      {(() => {
                        const idNum = parseFloat(row.minId);
                        const driftNum = parseFloat(row.driftId || resolveToolDriftIdIn(row));
                        const odNum = parseFloat(row.maxOd);
                        const badDrift =
                          row.kind !== 'datum' &&
                          Number.isFinite(idNum) &&
                          idNum > 0 &&
                          Number.isFinite(driftNum) &&
                          driftNum > idNum + 0.001;
                        const badOd =
                          row.kind !== 'datum' &&
                          Number.isFinite(idNum) &&
                          idNum > 0 &&
                          Number.isFinite(odNum) &&
                          odNum > 0 &&
                          idNum >= odNum;
                        const jtsNum = row.kind === 'tubing' ? parseFloat(row.joints) : NaN;
                        const avgJtFt =
                          row.kind === 'tubing' &&
                          Number.isFinite(jtsNum) &&
                          jtsNum > 0 &&
                          row.lengthFt > 0
                            ? row.lengthFt / jtsNum
                            : null;
                        const oddJointLen =
                          avgJtFt !== null && (avgJtFt < 20 || avgJtFt > 45);
                        return (
                          <>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={row.minId}
                                disabled={row.kind === 'datum'}
                                onChange={(e) => updateTubingRow(row.id, { minId: e.target.value })}
                                className={`${inputBase} font-mono text-right disabled:opacity-60 ${
                                  badOd ? 'border-rose-500 dark:border-rose-500' : ''
                                }`}
                              />
                              {badOd && (
                                <div className="mt-0.5 text-[9.5px] font-medium text-rose-700 dark:text-rose-400 text-right">
                                  ID ≥ OD
                                </div>
                              )}
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={row.driftId ?? ''}
                                placeholder={resolveToolDriftIdIn(row)}
                                disabled={row.kind === 'datum' || row.kind === 'esp' || row.kind === 'bull_plug'}
                                onChange={(e) => updateTubingRow(row.id, { driftId: e.target.value })}
                                title={
                                  row.kind === 'psn'
                                    ? 'PSN seating bore / drift pass-through ID (in)'
                                    : row.kind === 'nipple'
                                    ? 'Landing nipple seal-bore / no-go drift ID (in)'
                                    : 'API 5CT / tool drift diameter (in) — leave blank to auto-calculate'
                                }
                                className={`${inputBase} font-mono font-bold text-right text-amber-900 dark:text-amber-300 bg-amber-50/40 dark:bg-amber-950/20 ${
                                  badDrift
                                    ? 'border-rose-500 dark:border-rose-500'
                                    : 'border-amber-200 dark:border-amber-800/60'
                                } placeholder:text-amber-700/75 dark:placeholder:text-amber-400/70 disabled:opacity-50 disabled:bg-transparent`}
                              />
                              {badDrift && (
                                <div className="mt-0.5 text-[9.5px] font-medium text-rose-700 dark:text-rose-400 text-right">
                                  Drift &gt; ID
                                </div>
                              )}
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={row.maxOd}
                                disabled={row.kind === 'datum'}
                                onChange={(e) => updateTubingRow(row.id, { maxOd: e.target.value })}
                                className={`${inputBase} font-mono text-right disabled:opacity-60 ${
                                  badOd ? 'border-rose-500 dark:border-rose-500' : ''
                                }`}
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              {row.kind === 'esp' && computed.espLengthAutoLinked ? (
                                <button
                                  type="button"
                                  onClick={() => selectTab('pump_specs')}
                                  title="Auto-linked to Step 4 Pump Specs total — click to edit components"
                                  className="w-full px-2 py-1 text-xs font-mono text-right tabular-nums font-bold bg-blue-50 dark:bg-blue-950/50 border border-blue-300 dark:border-blue-700 rounded text-blue-800 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-900/50 cursor-pointer"
                                >
                                  {row.lengthFt.toFixed(2)} ↗
                                </button>
                              ) : (
                                <>
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={row.lengthFt}
                                    onChange={(e) =>
                                      updateTubingRow(row.id, {
                                        lengthFt: Math.max(0, Number(e.target.value) || 0),
                                      })
                                    }
                                    title={
                                      row.kind === 'datum'
                                        ? 'RKB height above ground — editable to any value (syncs KB & all depths)'
                                        : undefined
                                    }
                                    className={`${inputBase} font-mono text-right tabular-nums`}
                                  />
                                  {oddJointLen && avgJtFt !== null && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateTubingRow(row.id, {
                                          joints: String(Math.max(1, Math.round(row.lengthFt / 31))),
                                        })
                                      }
                                      title="Implied ft/jt is outside 20–45 ft. Click to recalculate joints @ 31 ft/jt"
                                      className="mt-0.5 w-full text-right text-[9.5px] font-mono text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                                    >
                                      {avgJtFt.toFixed(1)} ft/jt · Sync jts
                                    </button>
                                  )}
                                </>
                              )}
                            </td>
                          </>
                        );
                      })()}
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                        {row.topDepthFt.toLocaleString()}&apos;
                      </td>
                      <td className="py-1.5 px-2 text-center">
                        {row.kind !== 'datum' && (
                          <button
                            type="button"
                            onClick={() => removeTubingRow(row.id)}
                            aria-label={`Remove ${row.description}`}
                            className="text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50/60 dark:bg-slate-900/30">
                    <td className="py-1.5 px-2 text-center font-mono text-[10px] text-slate-400">
                      +
                    </td>
                    <td colSpan={9} className="py-1.5 px-2">
                      <button
                        type="button"
                        onClick={() => addEquipmentFromTemplate('tubing')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-teal-700 dark:text-teal-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md cursor-pointer transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Next Component to String</span>
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* STEP 4: ARTIFICIAL LIFT / PUMP SPECIFICATIONS (TOP TO BOTTOM)    */}
        {/* ================================================================ */}
        {activeTab === 'pump_specs' && (() => {
          const activePumpLift: PumpLiftSystem = detectPumpLiftSystem(
            currentPumpSpecs.title,
            computed.activeLiftType,
            currentPumpSpecs.sideNote
          );
          const liftMeta = getLiftSurfaceEquipmentMeta(activePumpLift);
          const liftSurfaceOptions = PUMP_SURFACE_EQUIPMENT_CATALOG.filter(
            (o) => o.liftType === activePumpLift
          );
          const liftSurfaceGroups = Array.from(
            new Set(liftSurfaceOptions.map((o) => o.group))
          );
          const matchedSurfaceSpec = liftSurfaceOptions.find(
            (o) =>
              o.value.toLowerCase() === (currentPumpSpecs.sideNote || '').trim().toLowerCase()
          );
          const liftPartOptions = PUMP_PART_CATALOG.filter(
            (p) => p.liftType === activePumpLift
          );
          const liftPartGroups = Array.from(new Set(liftPartOptions.map((p) => p.group)));

          return (
          <div className="space-y-4">
            {/* Row 1: Enable Toggle & Artificial Lift Template Selector */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 rounded-md">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={currentPumpSpecs.enabled}
                  onChange={(e) => updatePumpSpecs({ enabled: e.target.checked })}
                  className="w-4 h-4 accent-teal-700 rounded cursor-pointer"
                />
                <span>Include Pump Specification Table on Sketch &amp; Exports</span>
              </label>

              <div
                className="inline-flex items-center p-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                role="group"
                aria-label="Artificial Lift Template"
              >
                <button
                  type="button"
                  onClick={() => updatePumpSpecs(createDefaultPumpSpecs())}
                  className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                    activePumpLift === 'esp'
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  ESP
                </button>
                <button
                  type="button"
                  onClick={activateSrpTemplate}
                  className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                    activePumpLift === 'srp'
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  SRP
                </button>
                <button
                  type="button"
                  onClick={() => updatePumpSpecs(createDefaultPcpSpecs())}
                  className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                    activePumpLift === 'pcp'
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  PCP
                </button>
              </div>
            </div>

            {!currentPumpSpecs.enabled ? (
              <div className="py-10 px-6 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-md bg-slate-50/40 dark:bg-slate-900/20 space-y-3">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Pump Specification Table is Optional &amp; Currently Disabled
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    Enable this section to include a detailed ESP assembly, Sucker Rod string &amp; SRP insert pump, or PCP equipment breakdown on the wellbore sketch and exports.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => updatePumpSpecs({ enabled: true })}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Enable Pump Specification Table</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => updatePumpSpecs(createDefaultPumpSpecs())}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Load ESP Template
                  </button>
                  <button
                    type="button"
                    onClick={activateSrpTemplate}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Load SRP Template
                  </button>
                  <button
                    type="button"
                    onClick={() => updatePumpSpecs(createDefaultPcpSpecs())}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Load PCP Template
                  </button>
                </div>
              </div>
            ) : (
            <>
            {/* Row 2: Quick-Add Component & String Sync Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-72 sm:w-80">
                  <select
                    value=""
                    aria-label="Quick-Add Pump Component"
                    onChange={(e) => {
                      const preset = liftPartOptions.find((p) => p.id === e.target.value);
                      if (!preset) return;
                      const inferredSeatMode: SrpSeatMode | undefined =
                        activePumpLift === 'srp'
                          ? /top cup|top mech|top hold-down|\brwa|\brha/i.test(`${preset.label} ${preset.item}`)
                            ? 'top_hold_down'
                            : /bot cup|bot mech|bottom hold-down|\brwb|\brhb|\brwt|\brht/i.test(`${preset.label} ${preset.item}`)
                            ? 'bottom_hold_down'
                            : undefined
                          : undefined;
                      const inferredStdLen =
                        activePumpLift === 'srp' || activePumpLift === 'pcp'
                          ? inferStandardRodLengthFt(preset.item, preset.lengthFt)
                          : undefined;
                      const rowIsRod = isRodCountablePumpRow({ item: preset.item, tag: preset.tag });
                      updatePumpSpecs({
                        enabled: true,
                        ...(inferredSeatMode ? { srpSeatMode: inferredSeatMode } : {}),
                        rows: [
                          ...currentPumpSpecs.rows,
                          {
                            id: `ps-${Date.now()}`,
                            item: preset.item,
                            ...(inferredStdLen !== undefined
                              ? {
                                  qty: 1,
                                  unitLengthFt: inferredStdLen,
                                  lengthFt: rowIsRod ? inferredStdLen : preset.lengthFt,
                                }
                              : { lengthFt: preset.lengthFt }),
                            highlightHex: preset.highlightHex ?? '',
                            tag: preset.tag ?? 'New',
                          },
                        ],
                      });
                    }}
                    className={`${selectBase} font-medium`}
                  >
                    <option value="">{liftMeta.quickAddPlaceholder}</option>
                    {liftPartGroups.map((group) => (
                      <optgroup key={group} label={group}>
                        {liftPartOptions
                          .filter((p) => p.group === group)
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.label} ({p.lengthFt} ft)
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                </div>

                <button
                  type="button"
                  onClick={addPumpSpecRow}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Custom Part</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {computed.espLengthAutoLinked && activePumpLift === 'esp' ? (
                  <span className="text-[11px] font-mono font-semibold text-teal-700 dark:text-teal-400 whitespace-nowrap">
                    Auto-Synced → ESP: {computed.pumpSpecsTotalFt.toFixed(2)} ft
                  </span>
                ) : activePumpLift === 'srp' && computed.pumpSpecsSrp ? (
                  <span className="text-[11px] font-mono font-semibold text-teal-700 dark:text-teal-400 whitespace-nowrap">
                    {computed.pumpSpecsSrp.rodSummary
                      ? `${computed.pumpSpecsSrp.rodSummary} → PSN #${computed.pumpSpecsSrp.targetPsn.itemNo} (${computed.pumpSpecsSrp.targetPsn.topDepthFt.toLocaleString()}' MD)`
                      : `Rod String + SRP → Seated @ PSN #${computed.pumpSpecsSrp.targetPsn.itemNo} (${computed.pumpSpecsSrp.targetPsn.topDepthFt.toLocaleString()}' MD)`}
                  </span>
                ) : activePumpLift !== 'srp' && (computed.pcpRow || computed.espRow) ? (
                  <button
                    type="button"
                    onClick={syncPumpSpecTotalToTubing}
                    className="px-2.5 py-1 text-xs font-semibold rounded-md bg-teal-700 hover:bg-teal-800 text-white cursor-pointer whitespace-nowrap transition-colors"
                  >
                    Sync ({computed.pumpSpecsTotalFt.toFixed(2)} ft) → Pump Row
                  </button>
                ) : null}
              </div>
            </div>

            {/* Sucker Rod String & SRP Pump Seating at PSN (Driven directly from Pump Specs!) */}
            {activePumpLift === 'srp' && (() => {
              const psnRows = computed.tubing.filter((r) => r.kind === 'psn');
              const activePsnId =
                computed.pumpSpecsSrp?.targetPsn.id ??
                (psnRows.length > 0 ? psnRows[psnRows.length - 1].id : '');
              const activeSeatMode: SrpSeatMode =
                currentPumpSpecs.srpSeatMode ??
                computed.pumpSpecsSrp?.seatMode ??
                'top_hold_down';

              if (psnRows.length === 0) {
                return (
                  <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/25">
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        No Pump Seating Nipple (PSN) in Tubing String
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                        The Sucker Rod String &amp; SRP Insert Pump draw from Surface down to a PSN inside the tubing. Add a PSN to seat the pump automatically.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={addPsnAndSeatPumpSpecsSrp}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white dark:text-slate-900 rounded-md cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add PSN to Tubing &amp; Seat SRP</span>
                    </button>
                  </div>
                );
              }

              return (
                <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {psnRows.length === 1
                          ? `SRP Auto-Seated at PSN #${psnRows[0].itemNo} (${psnRows[0].description} @ ${psnRows[0].topDepthFt.toLocaleString()}' MD)`
                          : `Select Target PSN for Sucker Rod String & SRP Pump (${psnRows.length} PSNs in String)`}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {psnRows.length === 1
                          ? 'Rod string runs inside tubing (behind tools) from Surface to this PSN and hangs the scaled SRP pump cleanly (tubing EOT unchanged).'
                          : 'Choose which PSN the Sucker Rod String runs to and where the scaled SRP pump hangs on the sketch & exports.'}
                      </p>
                    </div>

                    <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updatePumpSpecs({ srpSeatMode: 'top_hold_down' })}
                        className={`px-2 py-1 text-[11px] font-semibold rounded-xs cursor-pointer transition-colors ${
                          activeSeatMode === 'top_hold_down'
                            ? 'bg-teal-700 text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        ↓ Top HD (Hung Below PSN · RWAC/RHAC)
                      </button>
                      <button
                        type="button"
                        onClick={() => updatePumpSpecs({ srpSeatMode: 'bottom_hold_down' })}
                        className={`px-2 py-1 text-[11px] font-semibold rounded-xs cursor-pointer transition-colors ${
                          activeSeatMode === 'bottom_hold_down'
                            ? 'bg-teal-700 text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        ↑ Bottom HD (Seated Above PSN · RWBC/RWBM)
                      </button>
                    </div>
                  </div>

                  {psnRows.length >= 2 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {psnRows.map((psn) => {
                        const isPicked = psn.id === activePsnId;
                        return (
                          <button
                            key={psn.id}
                            type="button"
                            onClick={() =>
                              updatePumpSpecs({
                                enabled: true,
                                srpTargetPsnId: psn.id,
                                srpSeatMode: activeSeatMode,
                              })
                            }
                            className={`text-left p-2 rounded-md border transition-all cursor-pointer ${
                              isPicked
                                ? 'border-teal-600 bg-white dark:bg-slate-900 ring-1 ring-teal-600/35'
                                : 'border-slate-200 dark:border-slate-700 bg-white/75 dark:bg-slate-900/60 hover:border-slate-300 dark:hover:border-slate-600'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                                <span className="font-mono text-[10px] text-teal-700 dark:text-teal-400">
                                  PSN #{psn.itemNo}
                                </span>
                                <span className="truncate max-w-[155px]">{psn.description}</span>
                              </span>
                              {isPicked && (
                                <Check className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                              )}
                            </div>
                            <div className="mt-1 flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400">
                              <span>Depth: {psn.topDepthFt.toLocaleString()}&apos; MD</span>
                              <span>OD {psn.maxOd}&quot;</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
              <div className="lg:col-span-6">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Pump Specification Heading
                </label>
                <input
                  type="text"
                  value={currentPumpSpecs.title}
                  onChange={(e) => updatePumpSpecs({ title: e.target.value })}
                  className={`${inputBase} font-semibold`}
                />
              </div>
              <div className="lg:col-span-6">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    {liftMeta.fieldLabel}
                  </label>
                  <span className="text-[10px] font-mono font-semibold text-slate-500 dark:text-slate-400">
                    {liftMeta.specBadge}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <div className="relative">
                    <select
                      value={matchedSurfaceSpec?.id ?? ''}
                      aria-label={liftMeta.fieldLabel}
                      onChange={(e) => {
                        const picked = liftSurfaceOptions.find((o) => o.id === e.target.value);
                        if (picked) {
                          updatePumpSpecs({ sideNote: picked.value });
                        }
                      }}
                      className={`${selectBase} font-medium`}
                    >
                      <option value="">{liftMeta.selectPlaceholder}</option>
                      {liftSurfaceGroups.map((group) => (
                        <optgroup key={group} label={group}>
                          {liftSurfaceOptions
                            .filter((o) => o.group === group)
                            .map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.label}
                              </option>
                            ))}
                        </optgroup>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                  </div>
                  <input
                    type="text"
                    value={currentPumpSpecs.sideNote}
                    onChange={(e) => updatePumpSpecs({ sideNote: e.target.value })}
                    placeholder={liftMeta.inputPlaceholder}
                    className={`${inputBase} font-semibold`}
                  />
                </div>
              </div>
            </div>

            {(() => {
              const showRodQtyCols =
                activePumpLift === 'srp' ||
                activePumpLift === 'pcp' ||
                currentPumpSpecs.rows.some(
                  (r) => (r.qty !== undefined && r.qty > 1) || r.unitLengthFt !== undefined
                );
              const totalColSpan = showRodQtyCols ? 7 : 5;
              const targetPsnDepth = computed.pumpSpecsSrp?.targetPsn.topDepthFt ?? null;
              const totalCountableRodQty = currentPumpSpecs.rows.reduce((sum, r) => {
                if (!isRodCountablePumpRow(r)) return sum;
                const sLen =
                  r.unitLengthFt && r.unitLengthFt > 0
                    ? r.unitLengthFt
                    : inferStandardRodLengthFt(r.item, r.lengthFt);
                const q =
                  r.qty && r.qty > 0
                    ? r.qty
                    : sLen > 0 && r.lengthFt > 0
                    ? Math.max(1, Math.round(r.lengthFt / sLen))
                    : 1;
                return sum + q;
              }, 0);

              return (
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
                  {showRodQtyCols && (
                    <datalist id="std-rod-length-presets">
                      <option value="25">25 ft (API 11B Steel Sucker Rod / Sinker Bar)</option>
                      <option value="30">30 ft (API 11B Long Steel Sucker Rod)</option>
                      <option value="37.5">37.5 ft (API 11B Fiberglass FRP Rod)</option>
                      <option value="26">26 ft (Polished Rod)</option>
                      <option value="10">10 ft (Pony Rod)</option>
                      <option value="8">8 ft (Pony Rod)</option>
                      <option value="6">6 ft (Pony Rod)</option>
                      <option value="4">4 ft (Pony Rod)</option>
                    </datalist>
                  )}
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                        <th className="py-2 px-2 w-10 text-center">#</th>
                        <th className="py-2 px-2">Pump Component Specification (Top to Bottom)</th>
                        {showRodQtyCols && (
                          <>
                            <th className="py-2 px-2 w-28 text-center">Qty (# Rods)</th>
                            <th className="py-2 px-2 w-24 text-right">Std Len (ft)</th>
                          </>
                        )}
                        <th className="py-2 px-2 w-28 text-right">Length (ft)</th>
                        <th className="py-2 px-2 w-24">Status</th>
                        <th className="py-2 px-2 w-20 text-center">Order / Del</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                      {currentPumpSpecs.rows.length === 0 ? (
                        <tr>
                          <td colSpan={totalColSpan} className="py-5 text-center text-slate-400 text-xs">
                            No pump components added. Click &ldquo;ESP Template&rdquo;, &ldquo;SRP Template&rdquo;, &ldquo;PCP Template&rdquo;, or &ldquo;+ Add Part&rdquo; above.
                          </td>
                        </tr>
                      ) : (
                        currentPumpSpecs.rows.map((row, idx) => {
                          const isRodRow = isRodCountablePumpRow(row);
                          const effectiveStdLen =
                            row.unitLengthFt !== undefined && row.unitLengthFt > 0
                              ? row.unitLengthFt
                              : inferStandardRodLengthFt(row.item, row.lengthFt);
                          const effectiveQty =
                            row.qty !== undefined && Number.isFinite(Number(row.qty))
                              ? Math.max(0, Math.round(Number(row.qty)))
                              : isRodRow && effectiveStdLen > 0 && row.lengthFt > 0
                              ? Math.max(1, Math.round(row.lengthFt / effectiveStdLen))
                              : row.lengthFt === 0
                              ? 0
                              : 1;

                          return (
                            <tr
                              key={row.id}
                              style={
                                row.highlightHex
                                  ? { backgroundColor: `#${row.highlightHex}` }
                                  : undefined
                              }
                            >
                              <td className="py-1.5 px-2 text-center font-mono text-slate-500">
                                {idx + 1}
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  value={row.item}
                                  onChange={(e) => updatePumpSpecRow(row.id, { item: e.target.value })}
                                  className={`${inputBase} font-medium`}
                                />
                              </td>
                              {showRodQtyCols && (
                                <>
                                  <td className="py-1.5 px-2">
                                    <div className="flex items-center gap-1">
                                      <input
                                        type="number"
                                        min="0"
                                        step="1"
                                        aria-label="Quantity or Number of Rods"
                                        value={effectiveQty}
                                        onChange={(e) => {
                                          const nextQty = Math.max(0, Math.round(Number(e.target.value) || 0));
                                          updatePumpSpecRow(row.id, {
                                            qty: nextQty,
                                            unitLengthFt: effectiveStdLen,
                                            lengthFt: Number((nextQty * effectiveStdLen).toFixed(2)),
                                          });
                                        }}
                                        className={`${inputBase} font-mono text-center tabular-nums font-bold ${
                                          isRodRow
                                            ? 'border-violet-300 dark:border-violet-700 bg-violet-50/50 dark:bg-violet-950/30 text-violet-900 dark:text-violet-100'
                                            : ''
                                        }`}
                                      />
                                      {isRodRow && targetPsnDepth !== null && effectiveStdLen > 0 && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const otherRodFt = currentPumpSpecs.rows.reduce(
                                              (s, other) =>
                                                other.id !== row.id && isRodCountablePumpRow(other)
                                                  ? s + (Number(other.lengthFt) || 0)
                                                  : s,
                                              0
                                            );
                                            const remainingFt = Math.max(effectiveStdLen, targetPsnDepth - otherRodFt);
                                            const fitQty = Math.max(1, Math.floor(remainingFt / effectiveStdLen));
                                            updatePumpSpecRow(row.id, {
                                              qty: fitQty,
                                              unitLengthFt: effectiveStdLen,
                                              lengthFt: Number((fitQty * effectiveStdLen).toFixed(2)),
                                            });
                                          }}
                                          title={`Auto-calculate # rods to reach PSN @ ${targetPsnDepth.toLocaleString()}' MD`}
                                          className="px-1.5 py-1 text-[10px] font-bold rounded bg-violet-100 hover:bg-violet-200 dark:bg-violet-900/60 dark:hover:bg-violet-800 text-violet-800 dark:text-violet-200 cursor-pointer whitespace-nowrap"
                                        >
                                          Fit
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                  <td className="py-1.5 px-2">
                                    <input
                                      type="number"
                                      min="0.1"
                                      step="0.5"
                                      list="std-rod-length-presets"
                                      aria-label="Standard Length per Rod (ft)"
                                      value={effectiveStdLen}
                                      onChange={(e) => {
                                        const nextUnit = Math.max(0.1, Number(e.target.value) || 0);
                                        updatePumpSpecRow(row.id, {
                                          qty: effectiveQty,
                                          unitLengthFt: nextUnit,
                                          lengthFt: Number((effectiveQty * nextUnit).toFixed(2)),
                                        });
                                      }}
                                      className={`${inputBase} font-mono text-right tabular-nums`}
                                    />
                                  </td>
                                </>
                              )}
                              <td className="py-1.5 px-2">
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={row.lengthFt}
                                  onChange={(e) => {
                                    const nextLen = Math.max(0, Number(e.target.value) || 0);
                                    // Never overwrite Std Len (unitLengthFt) when editing total Length directly
                                    updatePumpSpecRow(row.id, {
                                      lengthFt: nextLen,
                                      ...(showRodQtyCols && nextLen === 0 ? { qty: 0 } : {}),
                                    });
                                  }}
                                  onBlur={(e) => {
                                    if (!showRodQtyCols || !isRodRow || effectiveStdLen <= 0) return;
                                    const nextLen = Math.max(0, Number(e.target.value) || 0);
                                    const syncedQty =
                                      nextLen > 0 ? Math.max(1, Math.round(nextLen / effectiveStdLen)) : 0;
                                    updatePumpSpecRow(row.id, {
                                      qty: syncedQty,
                                      unitLengthFt: effectiveStdLen,
                                      lengthFt: nextLen,
                                    });
                                  }}
                                  className={`${inputBase} font-mono text-right tabular-nums font-semibold`}
                                />
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  value={row.tag || ''}
                                  onChange={(e) => updatePumpSpecRow(row.id, { tag: e.target.value })}
                                  placeholder="New"
                                  className={`${inputBase} font-semibold`}
                                />
                              </td>
                              <td className="py-1.5 px-2">
                                <div className="flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => movePumpSpecRow(idx, -1)}
                                    disabled={idx === 0}
                                    className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                                    title="Move Up"
                                  >
                                    <ArrowUp className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => movePumpSpecRow(idx, 1)}
                                    disabled={idx === currentPumpSpecs.rows.length - 1}
                                    className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                                    title="Move Down"
                                  >
                                    <ArrowDown className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removePumpSpecRow(row.id)}
                                    className="p-0.5 text-slate-400 hover:text-red-600 cursor-pointer"
                                    title="Delete Row"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                      <tr className="bg-slate-100/80 dark:bg-slate-800/70 font-semibold">
                        <td className="py-2 px-2 text-center font-mono text-slate-600 dark:text-slate-300">
                          Σ
                        </td>
                        <td className="py-2 px-2 text-slate-900 dark:text-slate-100">
                          Total Pump Assembly Length (Top to Bottom)
                        </td>
                        {showRodQtyCols && (
                          <>
                            <td className="py-2 px-2 text-center font-mono text-teal-700 dark:text-teal-400 tabular-nums">
                              {totalCountableRodQty > 0 ? `${totalCountableRodQty.toLocaleString()} rods` : '—'}
                            </td>
                            <td className="py-2 px-2 text-right text-[10px] font-normal text-slate-500">
                              Qty × Std
                            </td>
                          </>
                        )}
                        <td className="py-2 px-2 text-right font-mono text-teal-700 dark:text-teal-400 tabular-nums">
                          {computed.pumpSpecsTotalFt.toFixed(2)} ft
                        </td>
                        <td colSpan={2} className="py-2 px-2 text-[11px] font-normal text-slate-500">
                          Auto-summed &amp; linked to sketch &amp; Excel
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              );
            })()}
            </>
            )}
          </div>
          );
        })()}
      </div>

      {/* Persistent Step Navigation & Apply Bar */}
      <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <span className="font-mono font-semibold text-slate-900 dark:text-white">
            Well {computed.header.well}
          </span>
          <span aria-hidden="true" className="text-slate-400">·</span>
          <span className="font-mono tabular-nums">
            TD {computed.header.tdMdFt.toLocaleString()}&apos; MD
          </span>
          <span aria-hidden="true" className="text-slate-400">·</span>
          <span className="font-mono tabular-nums">
            EOT {computed.eotFt.toLocaleString()}&apos; MD
          </span>
          {saveFeedback && (
            <span className="inline-flex items-center gap-1 font-semibold text-teal-700 dark:text-teal-400 ml-1">
              <Check className="w-3.5 h-3.5" />
              {saveFeedback}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {currentStepIdx > 0 && (
            <button
              type="button"
              onClick={() => selectTab(steps[currentStepIdx - 1].id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back: {steps[currentStepIdx - 1].label}</span>
            </button>
          )}
          {currentStepIdx < steps.length - 1 ? (
            <button
              type="button"
              onClick={() => selectTab(steps[currentStepIdx + 1].id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Next: {steps[currentStepIdx + 1].label}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            onSaveAndViewSketch && (
              <button
                type="button"
                onClick={onSaveAndViewSketch}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-md bg-teal-700 hover:bg-teal-800 text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save &amp; View Sketch</span>
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
};

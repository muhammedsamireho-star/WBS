import React, { useMemo, useState } from 'react';
import { Cloud, Database, Plus, Search, Trash2, X } from 'lucide-react';
import {
  STANDARD_CASING_CATALOG,
  STANDARD_COMPLETION_TOOL_CATALOG,
  STANDARD_HANGER_CATALOG,
  STANDARD_PACKER_CATALOG,
  STANDARD_TUBING_CATALOG,
  StandardCasingSpec,
  StandardCompletionToolSpec,
  StandardHangerSpec,
  StandardPackerSpec,
  StandardTubingSpec,
  getApiTubingDriftId,
  resolveToolDriftIdIn,
} from '../data/oilfieldCatalog';
import {
  CloudApiStandardRecord,
  CustomStandardCategory,
} from '../services/cloudWellStore';
import { isLocalOnlyMode } from '../services/firebase';
import {
  computeApi5ctTubularRating,
  parseOilfieldSizeIn,
} from '../utils/apiEngineeringEngine';
import { EQUIPMENT_LIBRARY, TubingComponentKind } from '../types/completionState';

interface ApiStandardsBrowserProps {
  customStandards: CloudApiStandardRecord[];
  isSignedIn: boolean;
  onApplyTubing: (spec: StandardTubingSpec) => void;
  onApplyCasing: (spec: StandardCasingSpec) => void;
  onApplyHanger: (spec: StandardHangerSpec) => void;
  onApplyPacker: (spec: StandardPackerSpec) => void;
  onApplyToolSpec: (spec: StandardCompletionToolSpec) => void;
  onApplyLiftKind: (kind: TubingComponentKind) => void;
  onSaveCustomStandard: (input: {
    category: CustomStandardCategory;
    code: string;
    label: string;
    spec: Record<string, string | number | boolean>;
  }) => Promise<void>;
  onDeleteCustomStandard: (id: string) => Promise<void>;
  onClose: () => void;
}

export const ApiStandardsBrowser: React.FC<ApiStandardsBrowserProps> = ({
  customStandards,
  isSignedIn,
  onApplyTubing,
  onApplyCasing,
  onApplyHanger,
  onApplyPacker,
  onApplyToolSpec,
  onApplyLiftKind,
  onSaveCustomStandard,
  onDeleteCustomStandard,
  onClose,
}) => {
  const [category, setCategory] = useState<CustomStandardCategory>('packer');
  const [vendorFilter, setVendorFilter] = useState<'all' | 'giant' | 'global' | 'esp' | 'api'>('all');
  const [search, setSearch] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [saving, setSaving] = useState(false);

  // Custom standard builder form state
  const [newCode, setNewCode] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newSize, setNewSize] = useState('3-1/2"');
  const [newWeight, setNewWeight] = useState('9.3');
  const [newGrade, setNewGrade] = useState('L-80');
  const [newIdIn, setNewIdIn] = useState('2.992');
  const [newOdIn, setNewOdIn] = useState('4.500');
  const [newRatingPsi, setNewRatingPsi] = useState('7500');
  const [formMsg, setFormMsg] = useState<string | null>(null);

  const q = search.trim().toLowerCase();

  const filteredTubing = useMemo(
    () =>
      STANDARD_TUBING_CATALOG.filter(
        (s) =>
          !q ||
          s.label.toLowerCase().includes(q) ||
          s.connection.toLowerCase().includes(q) ||
          s.grade.toLowerCase().includes(q)
      ),
    [q]
  );

  const filteredCasing = useMemo(
    () =>
      STANDARD_CASING_CATALOG.filter(
        (s) =>
          !q ||
          s.label.toLowerCase().includes(q) ||
          s.grade.toLowerCase().includes(q) ||
          s.size.toLowerCase().includes(q)
      ),
    [q]
  );

  const getVendorBadgeClass = (vendor?: string) => {
    const v = (vendor ?? '').toLowerCase();
    if (v.includes('giant')) {
      return 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-700';
    }
    if (v.includes('baker')) {
      return 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700';
    }
    if (v.includes('halliburton') || v.includes('summit')) {
      return 'bg-rose-100 dark:bg-rose-950/60 text-rose-900 dark:text-rose-300 border-rose-300 dark:border-rose-700';
    }
    if (v === 'slb' || v.includes('cameron') || v.includes('schlumberger')) {
      return 'bg-blue-100 dark:bg-blue-950/60 text-blue-900 dark:text-blue-300 border-blue-300 dark:border-blue-700';
    }
    if (v.includes('weatherford') || v.includes('kudu')) {
      return 'bg-purple-100 dark:bg-purple-950/60 text-purple-900 dark:text-purple-300 border-purple-300 dark:border-purple-700';
    }
    if (v.includes('technip') || v.includes('fmc') || v.includes('nov') || v.includes('vetco')) {
      return 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700';
    }
    if (v.includes('alkhorayef') || v.includes('borets') || v.includes('novomet') || v.includes('pcm')) {
      return 'bg-cyan-100 dark:bg-cyan-950/60 text-cyan-900 dark:text-cyan-300 border-cyan-300 dark:border-cyan-700';
    }
    if (
      v.includes('d&l') ||
      v.includes('taqa') ||
      v.includes('oilserv') ||
      v.includes('forum') ||
      v.includes('wood') ||
      v.includes('cactus') ||
      v.includes('lufkin')
    ) {
      return 'bg-teal-100 dark:bg-teal-950/60 text-teal-900 dark:text-teal-300 border-teal-300 dark:border-teal-700';
    }
    return 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-600';
  };

  const filteredHangers = useMemo(
    () =>
      STANDARD_HANGER_CATALOG.filter(
        (s) =>
          !q ||
          s.label.toLowerCase().includes(q) ||
          s.code.toLowerCase().includes(q) ||
          s.apiSpec.toLowerCase().includes(q) ||
          (s.vendor ?? '').toLowerCase().includes(q) ||
          (s.tubingSize ?? '').toLowerCase().includes(q) ||
          (s.threadConnection ?? '').toLowerCase().includes(q) ||
          (s.bowlSize ?? '').toLowerCase().includes(q) ||
          s.notes.toLowerCase().includes(q)
      ),
    [q]
  );

  const filteredPackers = useMemo(
    () =>
      STANDARD_PACKER_CATALOG.filter((s) => {
        const v = (s.vendor ?? '').toLowerCase();
        const isGiant = v.includes('giant');
        const isGlobal = Boolean(v) && !isGiant && !v.includes('api');
        const isEsp = s.packerProfile === 'esp_bypass';
        if (vendorFilter === 'giant' && !isGiant) return false;
        if (vendorFilter === 'global' && !isGlobal) return false;
        if (vendorFilter === 'esp' && !isEsp) return false;
        if (vendorFilter === 'api' && (isGiant || isGlobal)) return false;
        return (
          !q ||
          s.label.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q) ||
          s.code.toLowerCase().includes(q) ||
          (s.vendor ?? '').toLowerCase().includes(q) ||
          s.validationGrade.toLowerCase().includes(q) ||
          s.settingMethod.toLowerCase().includes(q) ||
          s.releaseMethod.toLowerCase().includes(q) ||
          s.driftIdIn.toLowerCase().includes(q) ||
          s.notes.toLowerCase().includes(q)
        );
      }),
    [q, vendorFilter]
  );

  const filteredTools = useMemo(
    () =>
      STANDARD_COMPLETION_TOOL_CATALOG.filter((t) => {
        const v = (t.vendor ?? '').toLowerCase();
        const isGiant = v.includes('giant');
        const isGlobal = Boolean(v) && !isGiant && !v.includes('api');
        if (vendorFilter === 'giant' && !isGiant) return false;
        if (vendorFilter === 'global' && !isGlobal) return false;
        if (vendorFilter === 'api' && (isGiant || isGlobal)) return false;
        if (vendorFilter === 'esp' && t.kind !== 'esp' && t.kind !== 'y_tool') return false;
        return (
          !q ||
          t.label.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          (t.code ?? '').toLowerCase().includes(q) ||
          (t.vendor ?? '').toLowerCase().includes(q) ||
          t.kind.toLowerCase().includes(q) ||
          t.apiSpec.toLowerCase().includes(q) ||
          t.size.toLowerCase().includes(q) ||
          t.notes.toLowerCase().includes(q) ||
          (t.driftIdIn ?? '').toLowerCase().includes(q)
        );
      }),
    [q, vendorFilter]
  );

  const filteredCustom = useMemo(
    () =>
      customStandards.filter(
        (s) =>
          s.category === category &&
          (!q ||
            s.label.toLowerCase().includes(q) ||
            s.code.toLowerCase().includes(q))
      ),
    [customStandards, category, q]
  );

  const handleCreateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCode.trim() || !newLabel.trim()) {
      setFormMsg('Enter a standard code and label.');
      return;
    }
    const wtNum = Number(newWeight);
    const ratingNum = Number(newRatingPsi);
    const idNum = parseFloat(newIdIn);
    const odNum = parseFloat(newOdIn);
    if (Number.isFinite(wtNum) && wtNum < 0) {
      setFormMsg('Weight (ppf) cannot be negative.');
      return;
    }
    if (Number.isFinite(ratingNum) && ratingNum < 0) {
      setFormMsg('Rating (psi) cannot be negative.');
      return;
    }
    if (
      (newIdIn.trim() && Number.isFinite(idNum) && idNum < 0) ||
      (newOdIn.trim() && Number.isFinite(odNum) && odNum < 0)
    ) {
      setFormMsg('ID and OD cannot be negative.');
      return;
    }
    if (Number.isFinite(idNum) && idNum > 0 && Number.isFinite(odNum) && odNum > 0 && idNum >= odNum) {
      setFormMsg('Min ID / Drift must be smaller than Max OD.');
      return;
    }
    setSaving(true);
    setFormMsg(null);
    try {
      await onSaveCustomStandard({
        category,
        code: newCode.trim(),
        label: newLabel.trim(),
        spec: {
          size: newSize.trim(),
          weightPpf: Number.isFinite(wtNum) && wtNum >= 0 ? wtNum : 0,
          grade: newGrade.trim(),
          minId: newIdIn.trim(),
          maxOd: newOdIn.trim(),
          ratingPsi: Number.isFinite(ratingNum) && ratingNum > 0 ? ratingNum : 5000,
        },
      });
      setNewCode('');
      setNewLabel('');
      setShowAddForm(false);
    } catch (err) {
      setFormMsg(err instanceof Error ? err.message : 'Unable to save standard.');
    } finally {
      setSaving(false);
    }
  };

  const tabs: { id: CustomStandardCategory; label: string }[] = [
    { id: 'tubing', label: `API 5CT Tubing (${STANDARD_TUBING_CATALOG.length})` },
    { id: 'casing', label: `API 5CT Casing (${STANDARD_CASING_CATALOG.length})` },
    { id: 'hanger', label: `API 6A Hangers (${STANDARD_HANGER_CATALOG.length})` },
    { id: 'packer', label: `API 11D1 Packers (${STANDARD_PACKER_CATALOG.length})` },
    { id: 'lift', label: `Tools, Lift & Valves (${STANDARD_COMPLETION_TOOL_CATALOG.length})` },
  ];

  return (
    <section
      aria-label="Dynamic API Standards Catalog"
      className="print:hidden bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden max-w-[1260px] mx-auto"
    >
      <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/80 dark:bg-slate-900/50">
        <div className="flex items-center gap-2.5">
          <Database className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
          <div>
            <h3 className="text-sm font-bold text-slate-950 dark:text-white leading-tight">
              Dynamic API Standards Database
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Giant Oil Tools · Cameron · TechnipFMC · SLB · Halliburton · Baker Hughes · Weatherford · D&amp;L · NOV · TAQA · Oilserv · Borets · Novomet · Alkhorayef
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isLocalOnlyMode && (
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-slate-900 dark:bg-blue-600 text-white hover:opacity-90 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Custom Standard</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close API Standards Database"
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex flex-wrap items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md"
          role="tablist"
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={category === t.id}
              onClick={() => {
                setCategory(t.id);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                category === t.id
                  ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {(category === 'packer' || category === 'lift') && (
            <div className="inline-flex flex-wrap items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setVendorFilter('all')}
                className={`px-2 py-1 rounded cursor-pointer whitespace-nowrap ${
                  vendorFilter === 'all'
                    ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-xs font-semibold'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setVendorFilter('giant')}
                className={`px-2 py-1 rounded cursor-pointer whitespace-nowrap ${
                  vendorFilter === 'giant'
                    ? 'bg-amber-600 text-white shadow-xs font-semibold'
                    : 'text-amber-800 dark:text-amber-300'
                }`}
              >
                Giant Oil Tools
              </button>
              <button
                type="button"
                onClick={() => setVendorFilter('global')}
                className={`px-2 py-1 rounded cursor-pointer whitespace-nowrap ${
                  vendorFilter === 'global'
                    ? 'bg-indigo-600 text-white shadow-xs font-semibold'
                    : 'text-indigo-700 dark:text-indigo-300'
                }`}
              >
                Global / OEMs
              </button>
              <button
                type="button"
                onClick={() => setVendorFilter('esp')}
                className={`px-2 py-1 rounded cursor-pointer whitespace-nowrap ${
                  vendorFilter === 'esp'
                    ? 'bg-sky-600 text-white shadow-xs font-semibold'
                    : 'text-sky-700 dark:text-sky-300'
                }`}
              >
                ESP
              </button>
              <button
                type="button"
                onClick={() => setVendorFilter('api')}
                className={`px-2 py-1 rounded cursor-pointer whitespace-nowrap ${
                  vendorFilter === 'api'
                    ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-xs font-semibold'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                API Std
              </button>
            </div>
          )}

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search OEM (Cameron, SLB, Giant, Borets)..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/35"
            />
          </div>
        </div>
      </div>

      {/* Add Custom Cloud Standard Form */}
      {!isLocalOnlyMode && showAddForm && (
        <form
          onSubmit={handleCreateCustom}
          className="px-5 py-4 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900 dark:text-white">
              Save Custom Company Standard ({category.toUpperCase()}) to Cloud Database
            </span>
            {!isSignedIn && (
              <span className="text-xs text-amber-700 dark:text-amber-400">
                Sign in with Google above to persist custom standards across devices.
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
            <input
              type="text"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder="Code (e.g. VAM-13CR)"
              className="px-2 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
            />
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder='Label (e.g. 3-1/2" 10.2# 13Cr)'
              className="col-span-2 px-2 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
            />
            <input
              type="text"
              value={newSize}
              onChange={(e) => setNewSize(e.target.value)}
              placeholder='Size (3-1/2")'
              className="px-2 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
            />
            <input
              type="text"
              value={newGrade}
              onChange={(e) => setNewGrade(e.target.value)}
              placeholder="Grade (L-80)"
              className="px-2 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
            />
            <input
              type="text"
              value={newIdIn}
              onChange={(e) => setNewIdIn(e.target.value)}
              placeholder="Min ID / Drift"
              className="px-2 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
            />
            <input
              type="text"
              value={newOdIn}
              onChange={(e) => setNewOdIn(e.target.value)}
              placeholder="Max OD (in)"
              className="px-2 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <label className="inline-flex items-center gap-1.5">
                <span>Wt (ppf):</span>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={newWeight}
                  onChange={(e) => setNewWeight(e.target.value)}
                  className="w-20 px-2 py-1 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                />
              </label>
              <label className="inline-flex items-center gap-1.5">
                <span>Rating (psi):</span>
                <input
                  type="number"
                  min="0"
                  value={newRatingPsi}
                  onChange={(e) => setNewRatingPsi(e.target.value)}
                  className="w-24 px-2 py-1 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                />
              </label>
              {formMsg && <span className="text-rose-600 dark:text-rose-400 font-medium">{formMsg}</span>}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !isSignedIn}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-emerald-800 text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : 'Save to Cloud DB'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Custom Cloud-Synced Entries for Current Category */}
      {!isLocalOnlyMode && filteredCustom.length > 0 && (
        <div className="px-5 py-3 bg-emerald-50/40 dark:bg-emerald-950/15 border-b border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-400 mb-2">
            Your Cloud-Synced Custom Standards ({filteredCustom.length})
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
            {filteredCustom.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 px-3 py-2 bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/60 rounded text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-white truncate">
                    {item.label}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {item.code} · {String(item.spec.size ?? '')} · {String(item.spec.grade ?? '')}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (item.category === 'tubing') {
                        onApplyTubing({
                          id: item.id,
                          label: item.label,
                          size: String(item.spec.size || '3-1/2"'),
                          connection: item.code,
                          weightPpf: Number(item.spec.weightPpf) || 9.3,
                          grade: String(item.spec.grade || 'L-80'),
                          minId: String(item.spec.minId || '2.992'),
                          maxOd: String(item.spec.maxOd || '4.500'),
                          description: item.label,
                        });
                      } else if (item.category === 'casing') {
                        onApplyCasing({
                          id: item.id,
                          label: item.label,
                          size: String(item.spec.size || '7"'),
                          weightPpf: Number(item.spec.weightPpf) || 29,
                          grade: String(item.spec.grade || 'L-80'),
                          driftIdIn: String(item.spec.minId || '6.059'),
                          defaultSectionLabel: `${item.label} (Custom API)`,
                          defaultColorHex: '0E7490',
                        });
                      } else if (item.category === 'hanger') {
                        onApplyHanger({
                          id: item.id,
                          hangerType: 'mandrel',
                          code: item.code,
                          label: item.label,
                          apiSpec: 'Custom API 6A',
                          pressureRatingPsi: Number(item.spec.ratingPsi) || 5000,
                          tempClass: 'P–U',
                          minId: String(item.spec.minId || '2.992'),
                          maxOd: String(item.spec.maxOd || '7.000'),
                          description: item.label,
                          notes: 'Cloud custom hanger',
                        });
                      } else if (item.category === 'packer') {
                        const rawId = String(item.spec.minId || '2.813');
                        onApplyPacker({
                          id: item.id,
                          vendor: 'API 11D1 Standard',
                          packerProfile: 'hydraulic_retrievable',
                          code: item.code,
                          label: item.label,
                          apiSpec: 'Custom API 11D1',
                          validationGrade: 'V3',
                          settingMethod: 'Hydraulic Set (verify vendor chart)',
                          releaseMethod: 'Straight-pull shear release (verify shear pins)',
                          diffPressurePsi: Number(item.spec.ratingPsi) || 7500,
                          maxTempF: 300,
                          minId: rawId,
                          driftIdIn: getApiTubingDriftId(String(item.spec.size || '3-1/2"'), rawId),
                          maxOd: String(item.spec.maxOd || '5.875'),
                          lengthFt: 8,
                          description: item.label,
                          notes: 'Cloud custom packer',
                        });
                      } else if (item.category === 'lift') {
                        const txt = `${item.code} ${item.label}`.toLowerCase();
                        const inferredKind: TubingComponentKind =
                          txt.includes('esp')
                            ? 'esp'
                            : txt.includes('pcp')
                            ? 'pcp'
                            : txt.includes('srp') || txt.includes('rod pump')
                            ? 'srp'
                            : txt.includes('psn') || txt.includes('seating nipple')
                            ? 'psn'
                            : txt.includes('sssv') || txt.includes('safety valve')
                            ? 'sssv'
                            : txt.includes('ssd') || txt.includes('sliding')
                            ? 'ssd'
                            : txt.includes('glv') || txt.includes('gas lift')
                            ? 'glv'
                            : txt.includes('nipple') || txt.includes('xn')
                            ? 'nipple'
                            : txt.includes('check')
                            ? 'check_valve'
                            : 'pup_joint';
                        const rawId = String(item.spec.minId || '2.750');
                        const szStr = String(item.spec.size || '3-1/2"');
                        onApplyToolSpec({
                          id: item.id,
                          vendor: 'API Standard',
                          kind: inferredKind,
                          size: szStr,
                          apiSpec: item.code || 'Custom API',
                          label: item.label,
                          description: item.label,
                          minId: rawId,
                          driftIdIn: getApiTubingDriftId(szStr, rawId),
                          maxOd: String(item.spec.maxOd || '4.500'),
                          lengthFt: inferredKind === 'esp' ? 50 : 6,
                          notes: 'Cloud custom completion tool',
                        });
                      }
                    }}
                    className="px-2 py-1 text-[11px] font-semibold bg-emerald-700 text-white rounded hover:bg-emerald-800 cursor-pointer"
                  >
                    Insert
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteCustomStandard(item.id)}
                    aria-label={`Delete ${item.label}`}
                    className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Catalog Table */}
      <div className="max-h-72 overflow-y-auto overflow-x-auto">
        {category === 'tubing' && (
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
              <tr>
                <th className="py-2 px-3">Standard Tubing Specification</th>
                <th className="py-2 px-3">Conn.</th>
                <th className="py-2 px-3">Grade</th>
                <th className="py-2 px-3 text-right">ID / Max Cplg OD</th>
                <th className="py-2 px-3 text-right">Drift ID (in)</th>
                <th className="py-2 px-3 text-right">API Burst (psi)</th>
                <th className="py-2 px-3 text-right">API Collapse (psi)</th>
                <th className="py-2 px-3 text-right">Yield (kips)</th>
                <th className="py-2 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {filteredTubing.map((spec) => {
                const rating = computeApi5ctTubularRating({
                  label: spec.label,
                  odIn: parseOilfieldSizeIn(spec.size),
                  idIn: parseFloat(spec.minId),
                  weightPpf: spec.weightPpf,
                  grade: spec.grade,
                });
                const driftId = spec.driftIdIn ?? getApiTubingDriftId(spec.size, spec.minId);
                return (
                  <tr key={spec.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-900/40">
                    <td className="py-2 px-3 font-medium text-slate-900 dark:text-white">
                      {spec.description}
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-300">
                      {spec.connection}
                    </td>
                    <td className="py-2 px-3 font-mono font-semibold text-slate-800 dark:text-slate-200">
                      {spec.grade}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-600 dark:text-slate-300">
                      {spec.minId}&quot; / {spec.maxOd}&quot;
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right font-bold text-amber-800 dark:text-amber-300">
                      {driftId}&quot;
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right font-semibold text-emerald-700 dark:text-emerald-400">
                      {rating ? rating.burstPsi.toLocaleString() : '—'}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300">
                      {rating ? rating.collapsePsi.toLocaleString() : '—'}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-600 dark:text-slate-400">
                      {rating ? rating.bodyYieldKips : '—'}
                    </td>
                    <td className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => onApplyTubing(spec)}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded bg-slate-900 dark:bg-blue-600 text-white hover:opacity-90 cursor-pointer whitespace-nowrap"
                      >
                        Apply to Tubing
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {category === 'casing' && (
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
              <tr>
                <th className="py-2 px-3">Size / Weight / Grade</th>
                <th className="py-2 px-3">Default Section</th>
                <th className="py-2 px-3 text-right">Drift ID (in)</th>
                <th className="py-2 px-3 text-right">API Burst (psi)</th>
                <th className="py-2 px-3 text-right">API Collapse (psi)</th>
                <th className="py-2 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {filteredCasing.map((spec) => {
                const odIn = parseOilfieldSizeIn(spec.size);
                const rating = computeApi5ctTubularRating({
                  label: spec.label,
                  odIn,
                  weightPpf: spec.weightPpf,
                  grade: spec.grade,
                });
                return (
                  <tr key={spec.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-900/40">
                    <td className="py-2 px-3 font-mono font-semibold text-slate-900 dark:text-white">
                      {spec.size} · {spec.weightPpf}# · {spec.grade}
                    </td>
                    <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                      {spec.defaultSectionLabel}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-800 dark:text-slate-200">
                      {spec.driftIdIn}&quot;
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right font-semibold text-emerald-700 dark:text-emerald-400">
                      {rating ? rating.burstPsi.toLocaleString() : '—'}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300">
                      {rating ? rating.collapsePsi.toLocaleString() : '—'}
                    </td>
                    <td className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => onApplyCasing(spec)}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded bg-slate-900 dark:bg-blue-600 text-white hover:opacity-90 cursor-pointer whitespace-nowrap"
                      >
                        Add Casing
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {category === 'hanger' && (
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
              <tr>
                <th className="py-2 px-3">Code &amp; Type</th>
                <th className="py-2 px-3">API 6A Specification</th>
                <th className="py-2 px-3 text-right">Pressure (psi)</th>
                <th className="py-2 px-3 text-right">ID / OD (in)</th>
                <th className="py-2 px-3">Engineering Notes</th>
                <th className="py-2 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {filteredHangers.map((h) => (
                <tr key={h.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-900/40">
                  <td className="py-2 px-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {h.vendor && (
                        <span
                          className={`inline-block px-1.5 py-0.5 text-[9.5px] font-mono font-bold rounded border uppercase ${getVendorBadgeClass(
                            h.vendor
                          )}`}
                        >
                          {h.vendor}
                        </span>
                      )}
                      <span className="font-semibold text-slate-900 dark:text-white">{h.label}</span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 mt-0.5">{h.code}</div>
                  </td>
                  <td className="py-2 px-3 font-mono text-slate-700 dark:text-slate-300">
                    {h.apiSpec}
                  </td>
                  <td className="py-2 px-3 font-mono tabular-nums text-right font-semibold text-emerald-700 dark:text-emerald-400">
                    {h.pressureRatingPsi.toLocaleString()}
                  </td>
                  <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-600 dark:text-slate-300">
                    {h.minId}&quot; / {h.maxOd}&quot;
                  </td>
                  <td className="py-2 px-3 text-slate-500 dark:text-slate-400">{h.notes}</td>
                  <td className="py-2 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => onApplyHanger(h)}
                      className="px-2.5 py-1 text-[11px] font-semibold rounded bg-slate-900 dark:bg-blue-600 text-white hover:opacity-90 cursor-pointer whitespace-nowrap"
                    >
                      Set Hanger
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {category === 'packer' && (
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
              <tr>
                <th className="py-2 px-3">Vendor / Packer Model</th>
                <th className="py-2 px-3">SET Mechanism (Weight / psi)</th>
                <th className="py-2 px-3">RELEASE Mechanism (Overpull / psi)</th>
                <th className="py-2 px-3 text-right">Rating</th>
                <th className="py-2 px-3 text-right">ID / Drift / OD</th>
                <th className="py-2 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {filteredPackers.map((p) => {
                const v = p.vendor ?? 'API 11D1 Standard';
                const isEsp = p.packerProfile === 'esp_bypass';
                const badgeClass = getVendorBadgeClass(v);
                return (
                  <tr key={p.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-900/40 align-top">
                    <td className="py-2 px-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`inline-block px-1.5 py-0.5 text-[9.5px] font-mono font-bold rounded border uppercase ${badgeClass}`}>
                          {v}
                        </span>
                        {isEsp && (
                          <span className="inline-block px-1.5 py-0.5 text-[9.5px] font-mono font-bold rounded bg-sky-100 dark:bg-sky-950/60 text-sky-900 dark:text-sky-300 border border-sky-300 dark:border-sky-700">
                            ESP BYPASS
                          </span>
                        )}
                        <span className="font-semibold text-slate-900 dark:text-white">{p.label}</span>
                      </div>
                      <div className="font-mono text-[10.5px] text-slate-500 mt-0.5">
                        {p.code} · {p.validationGrade} · {p.notes}
                      </div>
                    </td>
                    <td className="py-2 px-3 max-w-[230px]">
                      <div className="font-semibold text-sky-900 dark:text-sky-300">{p.settingMethod}</div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {p.setPressurePsi || p.setWeightNote}
                      </div>
                    </td>
                    <td className="py-2 px-3 max-w-[240px]">
                      <div className="font-semibold text-rose-900 dark:text-rose-300">{p.releaseMethod}</div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {p.releaseForceLbs || p.releasePressurePsi}
                      </div>
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                      <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                        {p.diffPressurePsi.toLocaleString()} psi
                      </div>
                      <div className="text-[10.5px] text-slate-500">{p.maxTempF}°F</div>
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                      <div className="text-slate-600 dark:text-slate-300">
                        {p.minId}&quot; / <strong className="text-amber-800 dark:text-amber-300">{p.driftIdIn}&quot;</strong>
                      </div>
                      <div className="text-[10.5px] text-slate-500">OD {p.maxOd}&quot;</div>
                    </td>
                    <td className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => onApplyPacker(p)}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded bg-slate-900 dark:bg-blue-600 text-white hover:opacity-90 cursor-pointer whitespace-nowrap"
                      >
                        Insert Packer
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {category === 'lift' && (
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
              <tr>
                <th className="py-2 px-3">Type</th>
                <th className="py-2 px-3">Completion Material / Artificial Lift Spec</th>
                <th className="py-2 px-3">API / Vendor</th>
                <th className="py-2 px-3 text-right">Min ID</th>
                <th className="py-2 px-3 text-right">Drift ID</th>
                <th className="py-2 px-3 text-right">Max OD</th>
                <th className="py-2 px-3 text-right">Len (ft)</th>
                <th className="py-2 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {filteredTools.map((tool) => {
                const eq = EQUIPMENT_LIBRARY.find((e) => e.kind === tool.kind);
                const toolVendor = tool.vendor ?? 'API Std';
                const driftId = resolveToolDriftIdIn({
                  kind: tool.kind,
                  description: tool.description,
                  minId: tool.minId,
                  driftId: tool.driftIdIn,
                  maxOd: tool.maxOd,
                });
                return (
                  <tr key={tool.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-900/40">
                    <td className="py-2 px-3">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        <span
                          className="w-2 h-2 rounded-xs shrink-0"
                          style={{ backgroundColor: `#${eq?.defaultColorHex ?? '475569'}` }}
                        />
                        {eq?.shortLabel ?? tool.kind.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-2 px-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-block px-1.5 py-0.5 text-[9px] font-mono font-bold rounded border uppercase ${getVendorBadgeClass(
                            toolVendor
                          )}`}
                        >
                          {toolVendor === 'Giant Oil Tools' ? 'GIANT' : toolVendor}
                        </span>
                        <span className="font-medium text-slate-900 dark:text-white">{tool.label}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {tool.notes}
                      </div>
                    </td>
                    <td className="py-2 px-3 font-mono font-semibold text-sky-700 dark:text-sky-400 whitespace-nowrap">
                      {tool.apiSpec}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300">
                      {tool.minId === '—' ? '—' : `${tool.minId}"`}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right font-bold text-amber-800 dark:text-amber-300">
                      {driftId === '—' ? '—' : `${driftId}"`}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300">
                      {tool.maxOd}&quot;
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-right font-semibold text-slate-900 dark:text-white">
                      {tool.lengthFt}&apos;
                    </td>
                    <td className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => onApplyToolSpec(tool)}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded bg-slate-900 dark:bg-blue-600 text-white hover:opacity-90 cursor-pointer whitespace-nowrap"
                      >
                        + Insert
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filteredTools.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-xs text-slate-400">
                    No completion tools match &ldquo;{search}&rdquo;.{' '}
                    <button
                      type="button"
                      onClick={() => onApplyLiftKind('psn')}
                      className="underline text-sky-600 cursor-pointer"
                    >
                      Insert default PSN
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
};

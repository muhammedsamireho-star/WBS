import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  ChevronDown,
  Clipboard,
  ClipboardPaste,
  GitBranch,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CompletionModel,
  EditableCasingRow,
  SidetrackMethod,
  SidetrackSpec,
  SurveyStationInput,
  isCompletionOnSidetrack,
} from '../types/completionState';
import {
  STANDARD_CASING_CATALOG,
  STANDARD_OPEN_HOLE_SIZES,
  suggestBitSizeBelowCasing,
} from '../data/oilfieldCatalog';
import {
  ComputedTrajectory,
  classifyWellProfile,
  computeMinimumCurvatureTrajectory,
  computeSidetrackTrajectory,
  parseDeviationSurveyText,
  sampleTrajectoryAtMd,
} from '../utils/directionalSurvey';
import { getCasingRunInfo, parseFractionInches } from '../utils/wellboreGeometry';

interface DeviationSurveyEditorProps {
  model: CompletionModel;
  trajectory: ComputedTrajectory;
  onChange: (next: CompletionModel) => void;
  onSurveyApplied?: (maxIncDeg: number) => void;
}

export const DeviationSurveyEditor: React.FC<DeviationSurveyEditorProps> = ({
  model,
  trajectory,
  onChange,
  onSurveyApplied,
}) => {
  const [pasteText, setPasteText] = useState('');
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [stPasteText, setStPasteText] = useState('');
  const [stFeedback, setStFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stFileInputRef = useRef<HTMLInputElement | null>(null);

  const detectedProfile = useMemo(() => classifyWellProfile(trajectory), [trajectory]);

  const sidetrack = model.sidetrack;
  const stTrajectory = useMemo(() => {
    if (!sidetrack?.enabled) return null;
    return computeSidetrackTrajectory(trajectory, sidetrack, sidetrack.tdMdFt);
  }, [trajectory, sidetrack]);

  const stTiePoint = useMemo(() => {
    if (!sidetrack?.enabled) return null;
    return sampleTrajectoryAtMd(trajectory, sidetrack.topOfWindowMdFt);
  }, [trajectory, sidetrack]);

  const stProfile = useMemo(
    () => (stTrajectory ? classifyWellProfile(stTrajectory) : null),
    [stTrajectory]
  );

  const inputBase =
    'w-full px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20 font-mono tabular-nums transition-colors';

  const cellInputBase =
    'w-full px-1.5 py-0.5 text-xs font-mono tabular-nums text-right bg-transparent border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-teal-600 dark:focus:border-teal-400 focus:bg-white dark:focus:bg-slate-900 rounded text-slate-900 dark:text-slate-100 focus:outline-none transition-colors';

  const selectBase =
    'w-full appearance-none pl-2.5 pr-7 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20 cursor-pointer transition-colors';

  const commitSurvey = (
    nextStations: SurveyStationInput[],
    notifySwitch: boolean,
    sortStations = true
  ): ComputedTrajectory => {
    const sorted = [...nextStations].sort((a, b) => a.mdFt - b.mdFt);
    const storedStations = sortStations ? sorted : nextStations;
    const nextTraj = computeMinimumCurvatureTrajectory(
      sorted,
      model.vsAzimuthMode,
      model.vsAzimuthDeg,
      sorted[sorted.length - 1]?.mdFt || model.header.tdMdFt
    );
    onChange({
      ...model,
      survey: storedStations,
      header: {
        ...model.header,
        tdMdFt: Math.round(nextTraj.tdMdFt),
        tdTvdFt: Math.round(nextTraj.tdTvdFt),
      },
    });
    if (notifySwitch) {
      onSurveyApplied?.(nextTraj.maxIncDeg);
    }
    return nextTraj;
  };

  const sortSurveyByMd = () => {
    const needsSort = model.survey.some(
      (s, i) => i > 0 && s.mdFt < model.survey[i - 1].mdFt
    );
    if (needsSort) {
      commitSurvey(model.survey, false, true);
    }
  };

  const applyParsedText = (raw: string) => {
    const { stations, skippedLines } = parseDeviationSurveyText(raw);
    if (stations.length < 2) {
      setImportFeedback(
        'Could not find at least 2 valid rows (MD, INC, AZI). Paste columns separated by tab, comma, or spaces.'
      );
      return;
    }
    const nextTraj = commitSurvey(stations, true, true);
    setImportFeedback(
      `Applied ${stations.length} stations · TD ${Math.round(nextTraj.tdMdFt).toLocaleString()}' MD / ${Math.round(nextTraj.tdTvdFt).toLocaleString()}' TVD · Max Inc ${nextTraj.maxIncDeg.toFixed(1)}°${
        skippedLines > 0 ? ` (${skippedLines} header/blank skipped)` : ''
      }.`
    );
    setPasteText('');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        applyParsedText(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleClipboardPaste = async () => {
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
      setImportFeedback(
        'Clipboard access unavailable — click inside the box below and press Ctrl+V (or right-click → Paste).'
      );
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      if (!text || !text.trim()) {
        setImportFeedback('Clipboard is empty. Copy MD, INC, AZI columns from Excel first.');
        return;
      }
      setPasteText(text);
      setImportFeedback('Pasted clipboard data — click "Apply Survey & Redraw" to plot.');
    } catch {
      setImportFeedback(
        'Clipboard permission blocked — click inside the box below and press Ctrl+V (or right-click → Paste).'
      );
    }
  };

  const updateStation = (id: string, patch: Partial<SurveyStationInput>) => {
    const nextStations = model.survey.map((s) =>
      s.id === id ? { ...s, ...patch } : s
    );
    // Do NOT re-sort while typing so editing MD never jumps rows or steals input focus
    commitSurvey(nextStations, false, false);
  };

  const addStation = () => {
    const last = model.survey[model.survey.length - 1];
    const nextMd = last ? last.mdFt + 500 : 0;
    const nextInc = last ? last.incDeg : 0;
    const nextAzi = last ? last.aziDeg : 0;
    const nextStations = [
      ...model.survey,
      {
        id: `sv-${Date.now()}`,
        mdFt: nextMd,
        incDeg: nextInc,
        aziDeg: nextAzi,
      },
    ];
    commitSurvey(nextStations, false);
  };

  const removeStation = (id: string) => {
    if (model.survey.length <= 2) return;
    const nextStations = model.survey.filter((s) => s.id !== id);
    commitSurvey(nextStations, false);
  };

  const syncHeaderFromSurvey = () => {
    onChange({
      ...model,
      header: {
        ...model.header,
        tdMdFt: Math.round(trajectory.tdMdFt),
        tdTvdFt: Math.round(trajectory.tdTvdFt),
      },
    });
    setImportFeedback(
      `Synced Well Header TD to ${Math.round(trajectory.tdMdFt).toLocaleString()}' MD / ${Math.round(
        trajectory.tdTvdFt
      ).toLocaleString()}' TVD.`
    );
  };

  const buildDefaultSidetrackSurvey = (
    tieMd: number,
    tdMd: number,
    tieInc: number,
    tieAzi: number
  ): SurveyStationInput[] => {
    const span = Math.max(400, tdMd - tieMd);
    const kickAzi = tieInc >= 2 ? tieAzi : 95;
    const targetInc = Math.min(72, Math.max(tieInc + 36, 48));
    const fracs = [0.05, 0.28, 0.55, 0.8, 1.0];
    const incFracs = [0.16, 0.45, 0.74, 0.94, 1.0];
    const ts = Date.now();
    return fracs.map((f, idx) => ({
      id: `st-sv-${ts}-${idx}`,
      mdFt: Math.round(tieMd + span * f),
      incDeg: Number((tieInc + (targetInc - tieInc) * incFracs[idx]).toFixed(1)),
      aziDeg: Number(((kickAzi + idx * 1.5) % 360).toFixed(1)),
    }));
  };

  const getEnclosingParentCasingAtMd = (mdFt: number) => {
    const covering = model.casings
      .map((c) => {
        const run = getCasingRunInfo(c);
        const odIn = parseFractionInches(c.size);
        const driftNum = parseFloat(c.driftIdIn);
        return {
          csg: c,
          topDepthFt: run.topDepthFt,
          shoeDepthFt: c.shoeDepthFt,
          odIn: odIn > 0 ? odIn : 7,
          driftIn: Number.isFinite(driftNum) && driftNum > 0 ? driftNum : undefined,
        };
      })
      .filter((x) => mdFt >= x.topDepthFt - 0.5 && mdFt <= x.shoeDepthFt + 0.5)
      .sort((a, b) => a.odIn - b.odIn);

    if (covering.length > 0) return covering[0];
    // Fallback for open-hole sidetrack: use deepest parent casing above window
    const above = model.casings
      .map((c) => ({
        csg: c,
        shoeDepthFt: c.shoeDepthFt,
        odIn: parseFractionInches(c.size) || 7,
        driftIn: Number.isFinite(parseFloat(c.driftIdIn)) && parseFloat(c.driftIdIn) > 0 ? parseFloat(c.driftIdIn) : undefined,
      }))
      .sort((a, b) => b.shoeDepthFt - a.shoeDepthFt);
    return above[0] ?? null;
  };

  const suggestStCasingForHole = (openHoleSizeIn: string | undefined, enclosingDriftIn?: number) => {
    const ohDia = parseFractionInches(openHoleSizeIn);
    const maxAllowedOdByHole = ohDia > 0 ? ohDia - (ohDia <= 5.2 ? 0.35 : 0.65) : 5.5;
    const maxAllowedOdByParent =
      enclosingDriftIn && enclosingDriftIn > 0 ? enclosingDriftIn - 0.2 : Number.POSITIVE_INFINITY;
    const maxOd = Math.min(maxAllowedOdByHole, maxAllowedOdByParent);

    const fitting = STANDARD_CASING_CATALOG.map((spec) => ({
      spec,
      odIn: parseFractionInches(spec.size),
    }))
      .filter((x) => x.odIn > 0 && x.odIn <= maxOd + 0.01)
      .sort((a, b) => {
        if (Math.abs(b.odIn - a.odIn) > 0.01) return b.odIn - a.odIn;
        // Prefer common production grades L-80 / P-110 / N-80
        const gradeScore = (g: string) => (g === 'L-80' ? 3 : g === 'P-110' ? 2 : g === 'N-80' ? 1 : 0);
        return gradeScore(b.spec.grade) - gradeScore(a.spec.grade);
      });

    return (
      fitting[0]?.spec ??
      STANDARD_CASING_CATALOG[STANDARD_CASING_CATALOG.length - 1]
    );
  };

  const ensureSidetrackSpec = (): SidetrackSpec => {
    if (model.sidetrack) return model.sidetrack;
    const parentTd = Math.max(1000, Math.round(trajectory.tdMdFt || model.header.tdMdFt || 8000));
    const defaultTop = Math.round((parentTd * 0.65) / 50) * 50;
    const defaultTd = parentTd + 700;
    const tie = sampleTrajectoryAtMd(trajectory, defaultTop);
    const enclosing = getEnclosingParentCasingAtMd(defaultTop);
    const suggestedOh = enclosing
      ? suggestBitSizeBelowCasing(enclosing.odIn, enclosing.driftIn)
      : '6 1/8"';
    return {
      enabled: true,
      label: 'ST-1',
      method: 'whipstock_window',
      topOfWindowMdFt: defaultTop,
      bottomOfWindowMdFt: defaultTop + 12,
      whipstockDepthFt: defaultTop + 15,
      abandonParentBelowWindow: true,
      completionBranch: 'sidetrack',
      tdMdFt: defaultTd,
      openHoleSizeIn: suggestedOh,
      survey: buildDefaultSidetrackSurvey(defaultTop, defaultTd, tie.incDeg, tie.aziDeg),
      casings: [],
    };
  };

  const updateSidetrack = (patch: Partial<SidetrackSpec>) => {
    const base = ensureSidetrackSpec();
    onChange({
      ...model,
      sidetrack: { ...base, ...patch },
    });
  };

  const toggleSidetrackEnabled = () => {
    if (model.sidetrack?.enabled) {
      updateSidetrack({ enabled: false });
      return;
    }
    const base = ensureSidetrackSpec();
    const tie = sampleTrajectoryAtMd(trajectory, base.topOfWindowMdFt);
    const nextSurvey =
      base.survey.length > 0
        ? base.survey
        : buildDefaultSidetrackSurvey(base.topOfWindowMdFt, base.tdMdFt, tie.incDeg, tie.aziDeg);
    onChange({
      ...model,
      sidetrack: { ...base, enabled: true, survey: nextSurvey },
    });
  };

  const regenerateStBuildSurvey = () => {
    const base = ensureSidetrackSpec();
    const tie = sampleTrajectoryAtMd(trajectory, base.topOfWindowMdFt);
    const nextSurvey = buildDefaultSidetrackSurvey(
      base.topOfWindowMdFt,
      base.tdMdFt,
      tie.incDeg,
      tie.aziDeg
    );
    updateSidetrack({ enabled: true, survey: nextSurvey });
    setStFeedback(
      `Generated ${nextSurvey.length}-station Minimum Curvature build survey from ${base.topOfWindowMdFt.toLocaleString()}' to ${base.tdMdFt.toLocaleString()}' MD.`
    );
  };

  const addStPerforationQuick = () => {
    const base = ensureSidetrackSpec();
    const span = Math.max(200, base.tdMdFt - base.topOfWindowMdFt);
    const fromFt = Math.round(base.topOfWindowMdFt + span * 0.56);
    const toFt = Math.min(base.tdMdFt - 40, fromFt + Math.max(30, Math.round(span * 0.1)));
    const nextCode = String.fromCharCode(65 + (model.perforations.length % 26));
    onChange({
      ...model,
      perforations: [
        ...model.perforations,
        {
          id: `st-perf-${Date.now()}`,
          code: nextCode,
          zone: `${base.label || 'ST-1'} Target Zone`,
          fromFt,
          toFt: Math.max(fromFt + 10, toFt),
          status: 'Producing',
          colorHex: '15803D',
          branch: 'sidetrack',
        },
      ],
    });
    setStFeedback(`Added ${base.label || 'ST-1'} Producing Perforation (${nextCode}) @ ${fromFt.toLocaleString()}'–${Math.max(fromFt + 10, toFt).toLocaleString()}' MD.`);
  };

  const addStBridgePlugQuick = () => {
    const base = ensureSidetrackSpec();
    const plugDepth = Math.round(base.tdMdFt - Math.max(50, (base.tdMdFt - base.topOfWindowMdFt) * 0.12));
    const deepestStCsg = [...base.casings].sort((a, b) => b.shoeDepthFt - a.shoeDepthFt)[0];
    const stSizeLabel = deepestStCsg?.size || base.openHoleSizeIn || 'ST';
    onChange({
      ...model,
      barriers: [
        ...model.barriers,
        {
          id: `st-bp-${Date.now()}`,
          kind: 'bridge_plug',
          label: `${stSizeLabel} BP`,
          topDepthFt: plugDepth,
          bottomDepthFt: plugDepth + 5,
          cementCapFt: 0,
          notes: `${base.label || 'ST-1'} Isolation Bridge Plug`,
          colorHex: '475569',
          branch: 'sidetrack',
        },
      ],
    });
    setStFeedback(`Added ${stSizeLabel} Bridge Plug on ${base.label || 'ST-1'} @ ${plugDepth.toLocaleString()}' MD.`);
  };

  const addParentIsolationBpQuick = () => {
    const base = ensureSidetrackSpec();
    const whipBase = Math.max(
      base.whipstockDepthFt ?? base.topOfWindowMdFt + 15,
      base.bottomOfWindowMdFt ?? base.topOfWindowMdFt + 12
    );
    const bpDepth = Math.round(whipBase + 25);
    const enclosing = getEnclosingParentCasingAtMd(bpDepth);
    const bpLabel = enclosing ? `${enclosing.csg.size} BP` : 'BP';
    onChange({
      ...model,
      barriers: [
        ...model.barriers,
        {
          id: `parent-bp-${Date.now()}`,
          kind: 'bridge_plug',
          label: bpLabel,
          topDepthFt: bpDepth,
          bottomDepthFt: bpDepth + 5,
          cementCapFt: 0,
          notes: 'Parent Hole Isolation Below Whipstock',
          colorHex: '475569',
          branch: 'parent',
        },
      ],
    });
    setStFeedback(`Added Parent Hole Isolation ${bpLabel} @ ${bpDepth.toLocaleString()}' MD (25' below whipstock anchor).`);
  };

  const applyStParsedText = (raw: string) => {
    const { stations, skippedLines } = parseDeviationSurveyText(raw);
    if (stations.length < 1) {
      setStFeedback(
        'Could not find valid rows (MD, INC, AZI). Paste columns separated by tab, comma, or spaces.'
      );
      return;
    }
    const base = ensureSidetrackSpec();
    const maxStMd = stations[stations.length - 1].mdFt;
    const filtered = stations.filter((s) => s.mdFt >= base.topOfWindowMdFt - 0.01);
    const nextSurvey = filtered.length > 0 ? filtered : stations;
    const nextTd = Math.max(base.tdMdFt, Math.round(maxStMd));
    updateSidetrack({
      enabled: true,
      survey: nextSurvey,
      tdMdFt: nextTd,
    });
    const belowWindowSkipped = stations.length - nextSurvey.length;
    setStFeedback(
      `Applied ${nextSurvey.length} ST stations tied @ ${base.topOfWindowMdFt.toLocaleString()}' MD · ST TD ${nextTd.toLocaleString()}' MD${
        skippedLines > 0 ? ` (${skippedLines} header/blank skipped)` : ''
      }${belowWindowSkipped > 0 ? ` (${belowWindowSkipped} shallower than Window Top omitted)` : ''}.`
    );
    setStPasteText('');
  };

  const handleStFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        applyStParsedText(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleStClipboardPaste = async () => {
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
      setStFeedback(
        'Clipboard access unavailable — click inside the box below and press Ctrl+V (or right-click → Paste).'
      );
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      if (!text || !text.trim()) {
        setStFeedback('Clipboard is empty. Copy MD, INC, AZI columns from Excel first.');
        return;
      }
      setStPasteText(text);
      setStFeedback('Pasted clipboard data — click "Apply Survey" to plot.');
    } catch {
      setStFeedback(
        'Clipboard permission blocked — click inside the box below and press Ctrl+V (or right-click → Paste).'
      );
    }
  };

  const addStStation = () => {
    const base = ensureSidetrackSpec();
    const last = base.survey[base.survey.length - 1];
    const tie = sampleTrajectoryAtMd(trajectory, base.topOfWindowMdFt);
    const nextMd = last ? last.mdFt + 300 : base.topOfWindowMdFt + 150;
    const nextInc = last ? last.incDeg : Math.min(85, Number((tie.incDeg + 10).toFixed(1)));
    const nextAzi = last ? last.aziDeg : Number(tie.aziDeg.toFixed(1));
    updateSidetrack({
      survey: [
        ...base.survey,
        {
          id: `st-sv-${Date.now()}`,
          mdFt: nextMd,
          incDeg: nextInc,
          aziDeg: nextAzi,
        },
      ],
      tdMdFt: Math.max(base.tdMdFt, Math.round(nextMd)),
    });
  };

  const updateStStation = (
    id: string,
    patch: Partial<SurveyStationInput>,
    sortOnCommit = false
  ) => {
    const base = ensureSidetrackSpec();
    const mapped = base.survey.map((s) => (s.id === id ? { ...s, ...patch } : s));
    const nextSurvey = sortOnCommit
      ? [...mapped].sort((a, b) => a.mdFt - b.mdFt)
      : mapped;
    const maxStationMd = nextSurvey.reduce((m, s) => Math.max(m, s.mdFt), 0);
    updateSidetrack({
      survey: nextSurvey,
      tdMdFt: maxStationMd > base.tdMdFt ? Math.round(maxStationMd) : base.tdMdFt,
    });
  };

  const sortStSurveyByMd = () => {
    const base = ensureSidetrackSpec();
    const needsSort = base.survey.some(
      (s, i) => i > 0 && s.mdFt < base.survey[i - 1].mdFt
    );
    if (needsSort) {
      updateSidetrack({
        survey: [...base.survey].sort((a, b) => a.mdFt - b.mdFt),
      });
    }
  };

  const removeStStation = (id: string) => {
    const base = ensureSidetrackSpec();
    updateSidetrack({
      survey: base.survey.filter((s) => s.id !== id),
    });
  };

  const addStCasing = (isLiner: boolean) => {
    const base = ensureSidetrackSpec();
    const enclosing = getEnclosingParentCasingAtMd(base.topOfWindowMdFt);
    const suggested = suggestStCasingForHole(base.openHoleSizeIn, enclosing?.driftIn);
    const defaultTolMd = Math.max(0, Math.round(base.topOfWindowMdFt - 300));
    const newRow: EditableCasingRow = {
      id: `st-csg-${Date.now()}`,
      size: suggested.size,
      weightPpf: suggested.weightPpf,
      grade: suggested.grade,
      shoeDepthFt: Math.max(base.topOfWindowMdFt + 200, base.tdMdFt - 100),
      top: isLiner ? `TOL ${defaultTolMd.toLocaleString()}'` : 'Surface',
      isLiner,
      topDepthFt: isLiner ? defaultTolMd : 0,
      driftIdIn: suggested.driftIdIn,
      sectionLabel: isLiner ? `${base.label || 'ST-1'} Liner` : `${base.label || 'ST-1'} Tie-Back Casing`,
      colorHex: isLiner ? '0F766E' : 'B45309',
    };
    updateSidetrack({ casings: [...base.casings, newRow] });
  };

  const updateStCasing = (id: string, patch: Partial<EditableCasingRow>) => {
    const base = ensureSidetrackSpec();
    updateSidetrack({
      casings: base.casings.map((c) => {
        if (c.id !== id) return c;
        const next = { ...c, ...patch };
        if (patch.isLiner !== undefined) {
          next.top = patch.isLiner
            ? `TOL ${(next.topDepthFt ?? base.topOfWindowMdFt).toLocaleString()}'`
            : 'Surface';
        } else if (patch.topDepthFt !== undefined && next.isLiner) {
          next.top = `TOL ${patch.topDepthFt.toLocaleString()}'`;
        }
        return next;
      }),
    });
  };

  const removeStCasing = (id: string) => {
    const base = ensureSidetrackSpec();
    updateSidetrack({
      casings: base.casings.filter((c) => c.id !== id),
    });
  };

  return (
    <div className="space-y-5">
      {/* Auto-Detected Trajectory Profile + VS Azimuth Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
          <span className="font-semibold text-teal-700 dark:text-teal-400">
            {detectedProfile.typeLabel}
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
          <span className="text-slate-800 dark:text-slate-200 font-medium font-mono tabular-nums">
            {detectedProfile.summary}
          </span>
          <span className="hidden xl:inline text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
          <span className="hidden xl:inline text-[11px] text-slate-500 dark:text-slate-400">
            Minimum Curvature (MD · INC · AZI)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
              VS Azimuth:
            </span>
            <div className="relative">
              <select
                value={model.vsAzimuthMode}
                onChange={(e) =>
                  onChange({
                    ...model,
                    vsAzimuthMode: e.target.value as 'auto' | 'manual',
                  })
                }
                className={selectBase}
              >
                <option value="auto">Auto ({trajectory.closureAziDeg.toFixed(1)}°)</option>
                <option value="manual">Manual (°)</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
            </div>
            {model.vsAzimuthMode === 'manual' && (
              <input
                type="number"
                value={model.vsAzimuthDeg}
                onChange={(e) =>
                  onChange({
                    ...model,
                    vsAzimuthDeg: Number(e.target.value) || 0,
                  })
                }
                className="w-16 px-2 py-1 text-xs font-mono tabular-nums rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
              />
            )}
          </div>

          <button
            type="button"
            onClick={syncHeaderFromSurvey}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3 h-3 text-teal-700 dark:text-teal-400" />
            <span>Sync TD/TVD</span>
          </button>
        </div>
      </div>

      {/* Paste from Excel / Upload CSV Box + Frameless Spreadsheet Station Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Import Survey (MD · INC · AZI)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt,.tsv"
              onChange={handleFileUpload}
              className="hidden"
            />
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleClipboardPaste()}
                title="Paste survey data from clipboard"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Clipboard className="w-3 h-3 text-teal-700 dark:text-teal-400" />
                <span>Paste</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3 h-3" />
                <span>Upload CSV / TXT</span>
              </button>
            </div>
          </div>
          <textarea
            rows={7}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={`Paste 3 columns directly from Excel:\nMD(ft)   INC(deg)   AZI(deg)\n0        0.0        0.0\n2000     1.2        115.0\n3500     24.5       120.0\n6750     38.0       124.0`}
            className="w-full p-2.5 text-xs font-mono bg-slate-50/70 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20 transition-colors"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={!pasteText.trim()}
              onClick={() => applyParsedText(pasteText)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>Apply Survey &amp; Redraw</span>
            </button>
            {importFeedback && (
              <span className="text-[11px] text-teal-700 dark:text-teal-400 font-medium">
                {importFeedback}
              </span>
            )}
          </div>
        </div>

        {/* Editable Station Table with Frameless Spreadsheet Cells */}
        <div className="lg:col-span-7 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Survey Stations
              </span>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                {model.survey.length} pts (TVD · VS · DLS)
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {model.survey.some((s, i) => i > 0 && s.mdFt < model.survey[i - 1].mdFt) && (
                <button
                  type="button"
                  onClick={sortSurveyByMd}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ArrowUpDown className="w-3 h-3" />
                  <span>Sort by MD</span>
                </button>
              )}
              <button
                type="button"
                onClick={addStation}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-700 dark:text-teal-400 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Station</span>
              </button>
            </div>
          </div>

          <div className="overflow-auto max-h-[420px] border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#111622]">
            <table className="w-full text-right border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2 px-1.5 text-center w-9 font-medium">#</th>
                  <th className="py-2 px-2 font-medium">MD (ft)</th>
                  <th className="py-2 px-2 font-medium">INC (°)</th>
                  <th className="py-2 px-2 font-medium">AZI (°)</th>
                  <th className="py-2 px-2 font-medium">TVD (ft)</th>
                  <th className="py-2 px-2 font-medium">VS (ft)</th>
                  <th className="py-2 px-2 font-medium">DLS</th>
                  <th className="py-2 px-1.5 w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono tabular-nums">
                {model.survey.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="py-8 px-4 text-center font-sans text-xs text-slate-400 dark:text-slate-500"
                    >
                      No deviation survey stations yet. Paste MD / INC / AZI data on the left, upload a survey file, or click &ldquo;Add Station&rdquo; above.
                    </td>
                  </tr>
                ) : (
                  model.survey.map((st, idx) => {
                  const comp = trajectory.stations.find((c) => c.id === st.id) ?? trajectory.stations[idx];
                  return (
                    <tr
                      key={st.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/35 transition-colors"
                    >
                      <td className="py-0.5 px-1.5 text-center text-[10px] text-slate-400 dark:text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="py-0.5 px-1 w-24">
                        <input
                          type="number"
                          min="0"
                          value={st.mdFt}
                          onChange={(e) =>
                            updateStation(st.id, { mdFt: Math.max(0, Number(e.target.value) || 0) })
                          }
                          onBlur={sortSurveyByMd}
                          className={cellInputBase}
                        />
                      </td>
                      <td className="py-0.5 px-1 w-20">
                        <input
                          type="number"
                          min="0"
                          max="180"
                          step="0.1"
                          value={st.incDeg}
                          onChange={(e) =>
                            updateStation(st.id, {
                              incDeg: Math.max(0, Math.min(180, Number(e.target.value) || 0)),
                            })
                          }
                          className={cellInputBase}
                        />
                      </td>
                      <td className="py-0.5 px-1 w-20">
                        <input
                          type="number"
                          step="0.5"
                          value={st.aziDeg}
                          onChange={(e) =>
                            updateStation(st.id, { aziDeg: Number(e.target.value) || 0 })
                          }
                          className={cellInputBase}
                        />
                      </td>
                      <td className="py-1 px-2 text-slate-600 dark:text-slate-300">
                        {comp ? Math.round(comp.tvdFt).toLocaleString() : '—'}
                      </td>
                      <td className="py-1 px-2 text-slate-600 dark:text-slate-300">
                        {comp ? Math.round(comp.vsFt).toLocaleString() : '—'}
                      </td>
                      <td
                        className={`py-1 px-2 font-semibold ${
                          comp && comp.dlsDegPer100Ft >= 5
                            ? 'text-rose-700 dark:text-rose-400'
                            : comp && comp.dlsDegPer100Ft >= 2.5
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {comp ? comp.dlsDegPer100Ft.toFixed(2) : '—'}
                      </td>
                      <td className="py-0.5 px-1.5 text-center">
                        {model.survey.length > 2 && (
                          <button
                            type="button"
                            onClick={() => removeStation(st.id)}
                            aria-label="Remove station"
                            className="p-0.5 text-slate-300 dark:text-slate-600 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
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

      {/* ================================================================= */}
      {/* SIDETRACK / CASING EXIT (ST) CONFIGURATION                        */}
      {/* ================================================================= */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden bg-white dark:bg-[#111622]">
        <div className="px-4 py-3 bg-slate-50/70 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <GitBranch className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Sidetrack / Casing Exit (ST) Window
                </h4>
                {sidetrack?.enabled && stProfile && (
                  <>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                    <span className="text-xs font-mono font-medium text-teal-700 dark:text-teal-400">
                      {sidetrack.label || 'ST-1'}: {stProfile.typeLabel}
                    </span>
                  </>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Whipstock window, section mill, or open-hole sidetrack auto-tied to parent coordinates.
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer select-none transition-colors">
            <input
              type="checkbox"
              checked={Boolean(sidetrack?.enabled)}
              onChange={toggleSidetrackEnabled}
              className="accent-teal-700 dark:accent-teal-500"
            />
            <span>Enable Sidetrack</span>
          </label>
        </div>

        {sidetrack?.enabled && (
          <div className="p-4 space-y-5">
            {/* Window / Whipstock Parameters */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  ST Label
                </label>
                <input
                  type="text"
                  value={sidetrack.label}
                  onChange={(e) => updateSidetrack({ label: e.target.value })}
                  placeholder="ST-1"
                  className={inputBase}
                />
              </div>

              <div className="col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Sidetrack Method
                </label>
                <div className="relative">
                  <select
                    value={sidetrack.method}
                    onChange={(e) =>
                      updateSidetrack({ method: e.target.value as SidetrackMethod })
                    }
                    className={selectBase}
                  >
                    <option value="whipstock_window">Casing Exit / Whipstock Window</option>
                    <option value="section_mill">Section Mill / Cement Plug</option>
                    <option value="open_hole_sidetrack">Open-Hole Sidetrack</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Top of Window MD (ft)
                </label>
                <input
                  type="number"
                  min="0"
                  value={sidetrack.topOfWindowMdFt}
                  onChange={(e) => {
                    const top = Math.max(0, Number(e.target.value) || 0);
                    updateSidetrack({ topOfWindowMdFt: top });
                  }}
                  className={`${inputBase} text-right`}
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Bottom of Window (ft)
                </label>
                <input
                  type="number"
                  min="0"
                  value={sidetrack.bottomOfWindowMdFt ?? sidetrack.topOfWindowMdFt + 12}
                  onChange={(e) =>
                    updateSidetrack({
                      bottomOfWindowMdFt: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className={`${inputBase} text-right`}
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Whipstock / Plug MD
                </label>
                <input
                  type="number"
                  min="0"
                  value={sidetrack.whipstockDepthFt ?? sidetrack.topOfWindowMdFt + 15}
                  onChange={(e) =>
                    updateSidetrack({
                      whipstockDepthFt: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className={`${inputBase} text-right`}
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  ST TD (ft MD)
                </label>
                <input
                  type="number"
                  min="0"
                  value={sidetrack.tdMdFt}
                  onChange={(e) =>
                    updateSidetrack({
                      tdMdFt: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className={`${inputBase} text-right`}
                />
              </div>
            </div>

            {(() => {
              const parentTd = Math.max(trajectory.tdMdFt, model.header.tdMdFt);
              const stWarnings: string[] = [];
              if (parentTd > 0 && sidetrack.topOfWindowMdFt > parentTd) {
                stWarnings.push(
                  `Top of Window (${sidetrack.topOfWindowMdFt.toLocaleString()}') exceeds parent TD (${Math.round(parentTd).toLocaleString()}' MD).`
                );
              }
              if (
                sidetrack.bottomOfWindowMdFt !== undefined &&
                sidetrack.bottomOfWindowMdFt < sidetrack.topOfWindowMdFt
              ) {
                stWarnings.push(
                  `Bottom of Window (${sidetrack.bottomOfWindowMdFt.toLocaleString()}') is shallower than Top of Window (${sidetrack.topOfWindowMdFt.toLocaleString()}').`
                );
              }
              if (
                sidetrack.whipstockDepthFt !== undefined &&
                sidetrack.whipstockDepthFt < sidetrack.topOfWindowMdFt
              ) {
                stWarnings.push(
                  `Whipstock / Plug MD (${sidetrack.whipstockDepthFt.toLocaleString()}') is shallower than Top of Window (${sidetrack.topOfWindowMdFt.toLocaleString()}').`
                );
              }
              if (sidetrack.tdMdFt <= sidetrack.topOfWindowMdFt) {
                stWarnings.push(
                  `Sidetrack TD (${sidetrack.tdMdFt.toLocaleString()}') must be deeper than Top of Window (${sidetrack.topOfWindowMdFt.toLocaleString()}').`
                );
              }
              const badStLiner = sidetrack.casings.find(
                (c) => c.isLiner && (c.topDepthFt ?? sidetrack.topOfWindowMdFt) >= c.shoeDepthFt
              );
              if (badStLiner) {
                stWarnings.push(
                  `ST liner ${badStLiner.size} has TOL ≥ Shoe MD (${badStLiner.shoeDepthFt.toLocaleString()}').`
                );
              }
              if (stWarnings.length === 0) return null;
              return (
                <div className="flex items-start gap-2 px-3 py-2 rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 text-[11px] text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    {stWarnings.map((w, i) => (
                      <div key={i}>{w}</div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {(() => {
              const enclosing = getEnclosingParentCasingAtMd(sidetrack.topOfWindowMdFt);
              const suggestedOh = enclosing
                ? suggestBitSizeBelowCasing(enclosing.odIn, enclosing.driftIn)
                : '6 1/8"';
              const curOh = (sidetrack.openHoleSizeIn ?? '').trim();
              const isStandardOh = STANDARD_OPEN_HOLE_SIZES.some((s) => s.size === curOh);
              const curOhDia = parseFractionInches(curOh);
              const exceedsParentDrift =
                enclosing?.driftIn !== undefined && curOhDia > enclosing.driftIn + 0.01;
              const completionOnSt = isCompletionOnSidetrack(sidetrack);

              return (
                <div className="space-y-2.5 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sidetrack.abandonParentBelowWindow}
                          onChange={(e) =>
                            updateSidetrack({ abandonParentBelowWindow: e.target.checked })
                          }
                          className="accent-teal-700 dark:accent-teal-500"
                        />
                        <span>Dim / Mark Parent Hole Abandoned Below Window</span>
                      </label>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">ST Open Hole:</span>
                        <select
                          value={isStandardOh ? curOh : '__custom__'}
                          onChange={(e) => {
                            if (e.target.value !== '__custom__') {
                              updateSidetrack({ openHoleSizeIn: e.target.value });
                            }
                          }}
                          className="px-2 py-1 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
                        >
                          {enclosing?.driftIn ? (
                            <>
                              <optgroup label={`Passes ${enclosing.csg.size} Drift (${enclosing.driftIn.toFixed(3)}")`}>
                                {STANDARD_OPEN_HOLE_SIZES.filter((s) => s.diameterIn <= enclosing.driftIn! + 0.01).map(
                                  (oh) => (
                                    <option key={oh.size} value={oh.size}>
                                      {oh.size} ({oh.diameterIn.toFixed(3)}&quot;)
                                    </option>
                                  )
                                )}
                              </optgroup>
                              <optgroup label="Larger / Underreamed Sizes">
                                {STANDARD_OPEN_HOLE_SIZES.filter((s) => s.diameterIn > enclosing.driftIn! + 0.01).map(
                                  (oh) => (
                                    <option key={oh.size} value={oh.size}>
                                      {oh.size} ({oh.diameterIn.toFixed(3)}&quot;)
                                    </option>
                                  )
                                )}
                              </optgroup>
                            </>
                          ) : (
                            STANDARD_OPEN_HOLE_SIZES.map((oh) => (
                              <option key={oh.size} value={oh.size}>
                                {oh.size} ({oh.diameterIn.toFixed(3)}&quot;)
                              </option>
                            ))
                          )}
                          <option value="__custom__">Custom...</option>
                        </select>
                        {!isStandardOh && (
                          <input
                            type="text"
                            value={sidetrack.openHoleSizeIn ?? ''}
                            onChange={(e) => updateSidetrack({ openHoleSizeIn: e.target.value })}
                            placeholder={suggestedOh}
                            className="w-20 px-2 py-1 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
                          />
                        )}
                        {curOh !== suggestedOh && (
                          <button
                            type="button"
                            onClick={() => updateSidetrack({ openHoleSizeIn: suggestedOh })}
                            title={
                              enclosing
                                ? `Auto-suggested max API bit passing through ${enclosing.csg.size} parent casing drift`
                                : 'Apply suggested API bit size'
                            }
                            className={`px-1.5 py-0.5 text-[10px] font-mono rounded border transition-colors cursor-pointer ${
                              exceedsParentDrift
                                ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                                : 'border-slate-200 bg-slate-50 text-slate-600 hover:text-teal-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                            }`}
                          >
                            Use {suggestedOh}
                          </button>
                        )}
                      </div>
                    </div>

                    {stTiePoint && (
                      <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        Tie-In @ {Math.round(stTiePoint.mdFt).toLocaleString()}&apos; MD · TVD{' '}
                        {Math.round(stTiePoint.tvdFt).toLocaleString()}&apos; · INC{' '}
                        {stTiePoint.incDeg.toFixed(1)}° · AZI {stTiePoint.aziDeg.toFixed(1)}°
                      </div>
                    )}
                  </div>

                  {/* Completion String Path Selector */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800/80">
                    <div className="flex items-center gap-2.5">
                      <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        Completion String Path:
                      </span>
                      <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => updateSidetrack({ completionBranch: 'sidetrack' })}
                          className={`px-2.5 py-1 rounded font-medium transition-colors cursor-pointer ${
                            completionOnSt
                              ? 'bg-teal-700 text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                          }`}
                        >
                          {sidetrack.label || 'ST-1'} Sidetrack
                        </button>
                        <button
                          type="button"
                          onClick={() => updateSidetrack({ completionBranch: 'parent' })}
                          className={`px-2.5 py-1 rounded font-medium transition-colors cursor-pointer ${
                            !completionOnSt
                              ? 'bg-slate-800 dark:bg-slate-700 text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                          }`}
                        >
                          Parent Hole
                        </button>
                      </div>
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {completionOnSt
                        ? `Tubing & pumps route through the window into ${sidetrack.label || 'ST-1'} below ${sidetrack.topOfWindowMdFt.toLocaleString()}' MD.`
                        : 'Tubing & pumps remain inside the original parent wellbore.'}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Sidetrack Deviation Survey Input */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-3 border-t border-slate-200 dark:border-slate-800">
              <div className="lg:col-span-5 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {sidetrack.label || 'ST-1'} Survey (from Window Top MD)
                  </label>
                  <input
                    ref={stFileInputRef}
                    type="file"
                    accept=".csv,.txt,.tsv"
                    onChange={handleStFileUpload}
                    className="hidden"
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleStClipboardPaste()}
                      title="Paste sidetrack survey data from clipboard"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                    >
                      <Clipboard className="w-3 h-3 text-teal-700 dark:text-teal-400" />
                      <span>Paste</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => stFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                    >
                      <Upload className="w-3 h-3" />
                      <span>Upload CSV / TXT</span>
                    </button>
                  </div>
                </div>
                <textarea
                  rows={5}
                  value={stPasteText}
                  onChange={(e) => setStPasteText(e.target.value)}
                  placeholder={`Paste ${sidetrack.label || 'ST-1'} survey from Top of Window (${sidetrack.topOfWindowMdFt}' MD):\nMD(ft)   INC(deg)   AZI(deg)\n${sidetrack.topOfWindowMdFt}     ${stTiePoint ? stTiePoint.incDeg.toFixed(1) : '0.0'}        ${stTiePoint ? stTiePoint.aziDeg.toFixed(1) : '0.0'}\n${sidetrack.topOfWindowMdFt + 300}     18.0       115.0\n${sidetrack.topOfWindowMdFt + 900}     34.0       120.0`}
                  className="w-full p-2.5 text-xs font-mono bg-slate-50/70 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20"
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!stPasteText.trim()}
                    onClick={() => applyStParsedText(stPasteText)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white disabled:opacity-45 transition-colors cursor-pointer"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    <span>Apply Survey</span>
                  </button>
                  <button
                    type="button"
                    onClick={regenerateStBuildSurvey}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Auto Build Curve</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSurveyApplied?.(Math.max(trajectory.maxIncDeg, stTrajectory?.maxIncDeg ?? 0))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <span>View ST on Sketch</span>
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
                    Quick Add:
                  </span>
                  <button
                    type="button"
                    onClick={addStPerforationQuick}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>ST Perf</span>
                  </button>
                  <button
                    type="button"
                    onClick={addStBridgePlugQuick}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>ST Bridge Plug</span>
                  </button>
                  <button
                    type="button"
                    onClick={addParentIsolationBpQuick}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Parent BP Below Window</span>
                  </button>
                </div>
                {stFeedback && (
                  <span className="text-[11px] text-teal-700 dark:text-teal-400 font-medium">
                    {stFeedback}
                  </span>
                )}
              </div>

              <div className="lg:col-span-7 flex flex-col">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {sidetrack.label || 'ST-1'} Stations
                    </span>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                      {sidetrack.survey.length} pts tied @ {sidetrack.topOfWindowMdFt.toLocaleString()}&apos; MD
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={addStStation}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-700 dark:text-teal-400 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add ST Station</span>
                  </button>
                </div>

                <div className="overflow-auto max-h-[260px] border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#111622]">
                  <table className="w-full text-right border-collapse text-xs">
                    <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="py-1.5 px-1.5 text-center w-9 font-medium">#</th>
                        <th className="py-1.5 px-2 font-medium">MD (ft)</th>
                        <th className="py-1.5 px-2 font-medium">INC (°)</th>
                        <th className="py-1.5 px-2 font-medium">AZI (°)</th>
                        <th className="py-1.5 px-2 font-medium">TVD (ft)</th>
                        <th className="py-1.5 px-2 font-medium">VS (ft)</th>
                        <th className="py-1.5 px-2 font-medium">DLS</th>
                        <th className="py-1.5 px-1.5 w-8" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono tabular-nums">
                      {sidetrack.survey.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="py-4 px-3 text-center font-sans text-[11px] text-slate-500 dark:text-slate-400"
                          >
                            No sidetrack stations entered yet. Paste Excel/CSV rows or click &quot;Add ST Station&quot;.
                          </td>
                        </tr>
                      ) : (
                        sidetrack.survey.map((st, idx) => {
                          const comp = stTrajectory?.stations.find((c) => c.id === st.id);
                          return (
                            <tr
                              key={st.id}
                              className="hover:bg-slate-50/80 dark:hover:bg-slate-800/35 transition-colors"
                            >
                              <td className="py-0.5 px-1.5 text-center text-[10px] text-slate-400 dark:text-slate-500">
                                {idx + 1}
                              </td>
                              <td className="py-0.5 px-1 w-24">
                                <input
                                  type="number"
                                  min="0"
                                  value={st.mdFt}
                                  onChange={(e) =>
                                    updateStStation(st.id, {
                                      mdFt: Math.max(0, Number(e.target.value) || 0),
                                    })
                                  }
                                  onBlur={sortStSurveyByMd}
                                  className={cellInputBase}
                                />
                              </td>
                              <td className="py-0.5 px-1 w-20">
                                <input
                                  type="number"
                                  step="0.1"
                                  value={st.incDeg}
                                  onChange={(e) =>
                                    updateStStation(st.id, {
                                      incDeg: Math.max(0, Math.min(180, Number(e.target.value) || 0)),
                                    })
                                  }
                                  className={cellInputBase}
                                />
                              </td>
                              <td className="py-0.5 px-1 w-20">
                                <input
                                  type="number"
                                  step="0.5"
                                  value={st.aziDeg}
                                  onChange={(e) =>
                                    updateStStation(st.id, { aziDeg: Number(e.target.value) || 0 })
                                  }
                                  className={cellInputBase}
                                />
                              </td>
                              <td className="py-1 px-2 text-slate-600 dark:text-slate-300">
                                {comp ? Math.round(comp.tvdFt).toLocaleString() : '—'}
                              </td>
                              <td className="py-1 px-2 text-slate-600 dark:text-slate-300">
                                {comp ? Math.round(comp.vsFt).toLocaleString() : '—'}
                              </td>
                              <td
                                className={`py-1 px-2 font-semibold ${
                                  comp && comp.dlsDegPer100Ft >= 5
                                    ? 'text-rose-700 dark:text-rose-400'
                                    : comp && comp.dlsDegPer100Ft >= 2.5
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {comp ? comp.dlsDegPer100Ft.toFixed(2) : '—'}
                              </td>
                              <td className="py-0.5 px-1.5 text-center">
                                <button
                                  type="button"
                                  onClick={() => removeStStation(st.id)}
                                  aria-label="Remove sidetrack station"
                                  className="p-0.5 text-slate-300 dark:text-slate-600 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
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

            {/* Sidetrack Casing / Liner Strings */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h5 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {sidetrack.label || 'ST-1'} Casing &amp; Liner Strings
                  </h5>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Drawn on the branched wellbore and tagged [{sidetrack.label || 'ST-1'}] in Table 2.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => addStCasing(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add ST Liner</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => addStCasing(false)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add ST Casing</span>
                  </button>
                </div>
              </div>

              <div className="overflow-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                {(() => {
                  const stOhDia = parseFractionInches(sidetrack.openHoleSizeIn);
                  const enclosing = getEnclosingParentCasingAtMd(sidetrack.topOfWindowMdFt);
                  const maxFitOd = Math.min(
                    stOhDia > 0 ? stOhDia - 0.2 : Number.POSITIVE_INFINITY,
                    enclosing?.driftIn ? enclosing.driftIn - 0.15 : Number.POSITIVE_INFINITY
                  );
                  const fittingPresets = STANDARD_CASING_CATALOG.filter(
                    (s) => parseFractionInches(s.size) <= maxFitOd + 0.01
                  );
                  const otherPresets = STANDARD_CASING_CATALOG.filter(
                    (s) => parseFractionInches(s.size) > maxFitOd + 0.01
                  );

                  return (
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="py-1.5 px-2 min-w-[155px]">API 5CT Preset</th>
                          <th className="py-1.5 px-2">Size</th>
                          <th className="py-1.5 px-2">Wt (ppf)</th>
                          <th className="py-1.5 px-2">Grade</th>
                          <th className="py-1.5 px-2 text-center">Liner?</th>
                          <th className="py-1.5 px-2">Top / TOL MD</th>
                          <th className="py-1.5 px-2">Shoe MD</th>
                          <th className="py-1.5 px-2">Drift ID</th>
                          <th className="py-1.5 px-2">Section Name</th>
                          <th className="py-1.5 px-2 text-center">Color</th>
                          <th className="py-1.5 px-2 w-8" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                        {sidetrack.casings.length === 0 ? (
                          <tr>
                            <td
                              colSpan={11}
                              className="py-3 px-3 text-center text-[11px] text-slate-500 dark:text-slate-400"
                            >
                              No sidetrack casing or liner strings yet — the sidetrack renders as open hole unless you add a liner/casing above.
                            </td>
                          </tr>
                        ) : (
                          sidetrack.casings.map((csg) => {
                            const matchedPreset = STANDARD_CASING_CATALOG.find(
                              (p) =>
                                p.size === csg.size &&
                                Math.abs(p.weightPpf - csg.weightPpf) < 0.05 &&
                                p.grade === csg.grade
                            );
                            const lapFt =
                              csg.isLiner && csg.topDepthFt !== undefined
                                ? Math.round(sidetrack.topOfWindowMdFt - csg.topDepthFt)
                                : 0;

                            return (
                              <tr key={csg.id}>
                                <td className="py-1 px-1.5 min-w-[155px]">
                                  <select
                                    value={matchedPreset?.id ?? ''}
                                    onChange={(e) => {
                                      const spec = STANDARD_CASING_CATALOG.find(
                                        (p) => p.id === e.target.value
                                      );
                                      if (!spec) return;
                                      updateStCasing(csg.id, {
                                        size: spec.size,
                                        weightPpf: spec.weightPpf,
                                        grade: spec.grade,
                                        driftIdIn: spec.driftIdIn,
                                      });
                                    }}
                                    className="w-full px-1.5 py-1 text-[11px] font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 focus:outline-none focus:border-teal-600"
                                  >
                                    <option value="">Custom API 5CT…</option>
                                    {fittingPresets.length > 0 && (
                                      <optgroup label={`Fits ${sidetrack.openHoleSizeIn || 'ST'} Hole`}>
                                        {fittingPresets.map((spec) => (
                                          <option key={spec.id} value={spec.id}>
                                            {spec.size} · {spec.weightPpf}# · {spec.grade}
                                          </option>
                                        ))}
                                      </optgroup>
                                    )}
                                    {otherPresets.length > 0 && (
                                      <optgroup label="Other API 5CT Sizes">
                                        {otherPresets.map((spec) => (
                                          <option key={spec.id} value={spec.id}>
                                            {spec.size} · {spec.weightPpf}# · {spec.grade}
                                          </option>
                                        ))}
                                      </optgroup>
                                    )}
                                  </select>
                                </td>
                                <td className="py-1 px-1.5 w-20">
                                  <input
                                    type="text"
                                    value={csg.size}
                                    onChange={(e) => updateStCasing(csg.id, { size: e.target.value })}
                                    className={inputBase}
                                  />
                                </td>
                                <td className="py-1 px-1.5 w-20">
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.1"
                                    value={csg.weightPpf}
                                    onChange={(e) =>
                                      updateStCasing(csg.id, {
                                        weightPpf: Math.max(0, Number(e.target.value) || 0),
                                      })
                                    }
                                    className={`${inputBase} text-right`}
                                  />
                                </td>
                                <td className="py-1 px-1.5 w-20">
                                  <input
                                    type="text"
                                    value={csg.grade}
                                    onChange={(e) => updateStCasing(csg.id, { grade: e.target.value })}
                                    className={inputBase}
                                  />
                                </td>
                                <td className="py-1 px-1.5 text-center">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(csg.isLiner)}
                                    onChange={(e) => {
                                      const nextIsLiner = e.target.checked;
                                      const nextTop = nextIsLiner
                                        ? csg.topDepthFt && csg.topDepthFt > 0
                                          ? csg.topDepthFt
                                          : Math.max(0, Math.round(sidetrack.topOfWindowMdFt - 300))
                                        : 0;
                                      updateStCasing(csg.id, {
                                        isLiner: nextIsLiner,
                                        topDepthFt: nextTop,
                                        top: nextIsLiner ? `TOL ${nextTop.toLocaleString()}'` : 'Surface',
                                      });
                                    }}
                                    className="accent-teal-700"
                                  />
                                </td>
                                <td className="py-1 px-1.5 w-24">
                                  <input
                                    type="number"
                                    disabled={!csg.isLiner}
                                    value={csg.isLiner ? csg.topDepthFt ?? sidetrack.topOfWindowMdFt : 0}
                                    onChange={(e) => {
                                      const v = Math.max(0, Number(e.target.value) || 0);
                                      updateStCasing(csg.id, {
                                        topDepthFt: v,
                                        top: `TOL ${v.toLocaleString()}'`,
                                      });
                                    }}
                                    className={`${inputBase} text-right disabled:opacity-45`}
                                  />
                                  {csg.isLiner && lapFt > 0 && (
                                    <div className="text-[9.5px] font-mono text-teal-700 dark:text-teal-400 text-right mt-0.5">
                                      {lapFt.toLocaleString()}&apos; lap
                                    </div>
                                  )}
                                </td>
                                <td className="py-1 px-1.5 w-24">
                                  <input
                                    type="number"
                                    value={csg.shoeDepthFt}
                                    onChange={(e) =>
                                      updateStCasing(csg.id, {
                                        shoeDepthFt: Math.max(0, Number(e.target.value) || 0),
                                      })
                                    }
                                    className={`${inputBase} text-right`}
                                  />
                                </td>
                                <td className="py-1 px-1.5 w-20">
                                  <input
                                    type="text"
                                    value={csg.driftIdIn}
                                    onChange={(e) =>
                                      updateStCasing(csg.id, { driftIdIn: e.target.value })
                                    }
                                    className={`${inputBase} text-right`}
                                  />
                                </td>
                                <td className="py-1 px-1.5 min-w-[120px]">
                                  <input
                                    type="text"
                                    value={csg.sectionLabel}
                                    onChange={(e) =>
                                      updateStCasing(csg.id, { sectionLabel: e.target.value })
                                    }
                                    className="w-full px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                                  />
                                </td>
                                <td className="py-1 px-1.5 text-center">
                                  <input
                                    type="color"
                                    value={`#${csg.colorHex.replace('#', '')}`}
                                    onChange={(e) =>
                                      updateStCasing(csg.id, {
                                        colorHex: e.target.value.replace('#', '').toUpperCase(),
                                      })
                                    }
                                    className="w-7 h-6 rounded border border-slate-300 cursor-pointer bg-transparent"
                                  />
                                </td>
                                <td className="py-1 px-1.5 text-center">
                                  <button
                                    type="button"
                                    onClick={() => removeStCasing(csg.id)}
                                    aria-label="Remove sidetrack casing"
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
                  );
                })()}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  Cloud,
  CloudOff,
  Compass,
  Database,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Layers,
  LogIn,
  LogOut,
  Maximize2,
  PencilLine,
  Plus,
  Printer,
  Redo2,
  RotateCcw,
  Ruler,
  Save,
  Share2,
  Trash2,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { onAuthStateChanged, User } from 'firebase/auth';
import type { WorkflowStepCounts } from '../App';
import {
  CompletionModel,
  DEFAULT_COMPANY_NAME,
  DEFAULT_COMPANY_STORAGE_KEY,
  EQUIPMENT_LIBRARY,
  TubingComponentKind,
  buildPerfDisplayGroups,
  computeCompletionModel,
  createBlankCompletionModel,
  inferStandardRodLengthFt,
  isCompletionOnSidetrack,
  isItemOnSidetrack,
  getPerfStatusPalette,
  renumberTubingRows,
  resolveCalloutYPositions,
  sanitizeCompletionModel,
} from '../types/completionState';
import {
  StandardCasingSpec,
  StandardCompletionToolSpec,
  StandardHangerSpec,
  StandardPackerSpec,
  StandardTubingSpec,
  buildSizedEquipmentFromCatalog,
  getApiTubingDriftId,
  resolvePackerOperationalInfo,
  resolveToolDriftIdIn,
} from '../data/oilfieldCatalog';
import { evaluateWellboreIntegrity } from '../utils/apiEngineeringEngine';
import {
  auth,
  isLocalOnlyMode,
  signInWithGoogle,
  signOutUser,
} from '../services/firebase';
import {
  CloudApiStandardRecord,
  CloudWellRecord,
  deleteApiStandardFromCloud,
  deleteWellFromCloud,
  ensureUserWorkspaceProfile,
  saveApiStandardToCloud,
  saveWellToCloud,
  subscribeUserApiStandards,
  subscribeUserWells,
} from '../services/cloudWellStore';
import {
  computeMinimumCurvatureTrajectory,
  computeSidetrackTrajectory,
  sampleTrajectoryAtMd,
  sampleTrajectoryRange,
} from '../utils/directionalSurvey';
import {
  SavedWellRecord,
  deleteSavedWell,
  loadSavedWells,
  saveWellToStorage,
} from '../data/wellPresets';
import { exportWellboreSketchExcel } from '../utils/exportWellboreExcel';
import {
  exportWellboreImage,
  exportWellborePdf,
  exportWellboreWordDocx,
  renderSvgElementToImage,
  renderSvgRegionToPngBytes,
} from '../utils/exportMultiFormat';
import {
  EMBEDDED_MODEL_SCRIPT_ID,
  exportStandaloneEditableHtml,
  StandaloneExportUnavailableError,
} from '../utils/exportEditableHtml';
import {
  ElHamraLogoSvg,
  LogoThemeVariant,
  renderLogoToPngDataUrl,
} from './ElHamraLogoSvg';
import { CompletionLiveEditor, EditorTab, SelectedSketchElement } from './CompletionLiveEditor';
import { CompletionManualCatalog } from './CompletionManualCatalog';
import { DeviatedA4LeftPanel } from './DeviatedA4LeftPanel';
import { DeviatedWellboreCanvas } from './DeviatedWellboreCanvas';
import { ApiStandardsBrowser } from './ApiStandardsBrowser';
import { EngineeringIntegrityPanel } from './EngineeringIntegrityPanel';
import {
  computeOpenHoleHalfWidth,
  computeSvgCasingHalfWidths,
  computeVisualStringLayout,
  getCasingRunInfo,
  getComponentOdInches,
  getWellboreHalfWidthAtDepth,
  parseFractionInches,
  pipeHalfWidthSvg,
  toolHalfWidthSvg,
} from '../utils/wellboreGeometry';

const SVG_W = 1120;
const BASE_SVG_H = 1560;
const BASE_CX = 166;
const TOP_Y = 294;
const CUSTOM_LOGO_STORAGE_KEY = 'wellcraft_custom_company_logo';
const MAX_DROPPED_FILE_BYTES = 20 * 1024 * 1024;

interface WellCraftProjectEnvelope {
  format: 'wellcraft-project';
  schemaVersion: 1;
  app: 'WellCraft';
  savedAt: string;
  wellName: string;
  model: CompletionModel;
}

function serializeWellCraftProject(model: CompletionModel): string {
  const envelope: WellCraftProjectEnvelope = {
    format: 'wellcraft-project',
    schemaVersion: 1,
    app: 'WellCraft',
    savedAt: new Date().toISOString(),
    wellName: model.header.well?.trim() || 'Untitled',
    model,
  };
  return JSON.stringify(envelope, null, 2);
}

function normalizeLoadedModel(raw: unknown): CompletionModel | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  if (
    record.format === 'wellcraft-project' &&
    record.model &&
    typeof record.model === 'object'
  ) {
    return sanitizeCompletionModel(record.model);
  }
  return sanitizeCompletionModel(raw);
}

function buildDefaultProjectFileName(model: CompletionModel): string {
  const rawName = (model.header.well?.trim() || 'Untitled').replace(/[^A-Za-z0-9_-]+/g, '_');
  const safeName = rawName.replace(/^_+|_+$/g, '') || 'Untitled';
  return `${safeName}.wellcraft`;
}

async function rasterizeUploadedLogoToPng(file: File, maxSize = 512): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Unable to read logo file'));
    };
    reader.onerror = () => reject(new Error('Unable to read logo file'));
    reader.readAsDataURL(file);
  });

  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const natW = img.naturalWidth || maxSize;
      const natH = img.naturalHeight || maxSize;
      const scale = Math.min(1, maxSize / Math.max(natW, natH));
      const targetW = Math.max(1, Math.round(natW * scale));
      const targetH = Math.max(1, Math.round(natH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.clearRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
      try {
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => reject(new Error('Invalid image file — upload a PNG, JPG, or SVG logo'));
    img.src = rawDataUrl;
  });
}

interface ProposedWellboreSketchProps {
  logoVariant?: LogoThemeVariant;
  requestedStep?: { tab: EditorTab; nonce: number } | null;
  onActiveStepChange?: (tab: EditorTab) => void;
  onStepCountsChange?: (counts: WorkflowStepCounts) => void;
}

export const ProposedWellboreSketch: React.FC<ProposedWellboreSketchProps> = ({
  logoVariant = 'heritage',
  requestedStep = null,
  onActiveStepChange,
  onStepCountsChange,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const deviatedSvgRef = useRef<SVGSVGElement | null>(null);
  const logoSourceRef = useRef<SVGSVGElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const sketchStageRef = useRef<HTMLDivElement | null>(null);
  const wellMenuRef = useRef<HTMLDivElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  const [model, setModelRaw] = useState<CompletionModel>(() => {
    if (typeof document !== 'undefined') {
      const embeddedEl = document.getElementById(EMBEDDED_MODEL_SCRIPT_ID);
      const rawJson = embeddedEl?.textContent?.trim();
      if (rawJson) {
        try {
          const parsed: unknown = JSON.parse(rawJson);
          const sanitized = sanitizeCompletionModel(parsed);
          if (sanitized) return sanitized;
        } catch (err) {
          console.warn('Failed to parse embedded WBS model:', err);
        }
      }
    }
    return createBlankCompletionModel();
  });
  const modelRef = useRef<CompletionModel>(model);
  modelRef.current = model;
  const historyPastRef = useRef<CompletionModel[]>([]);
  const historyFutureRef = useRef<CompletionModel[]>([]);
  const lastHistoryPushRef = useRef<number>(0);
  const toastTimerRef = useRef<number | null>(null);
  const lastExportUrlRef = useRef<string | null>(null);
  const [historyMeta, setHistoryMeta] = useState<{ canUndo: boolean; canRedo: boolean }>({
    canUndo: false,
    canRedo: false,
  });

  const syncHistoryMeta = useCallback(() => {
    setHistoryMeta({
      canUndo: historyPastRef.current.length > 0,
      canRedo: historyFutureRef.current.length > 0,
    });
  }, []);

  const showToast = useCallback((msg: string, durationMs = 2400) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setSaveToast(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setSaveToast(null);
      toastTimerRef.current = null;
    }, durationMs);
  }, []);

  // Clean up pending toast timer & active export Blob URL on unmount
  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      if (lastExportUrlRef.current) {
        URL.revokeObjectURL(lastExportUrlRef.current);
        lastExportUrlRef.current = null;
      }
    };
  }, []);

  const setModel = useCallback<React.Dispatch<React.SetStateAction<CompletionModel>>>(
    (action) => {
      const prev = modelRef.current;
      const next =
        typeof action === 'function'
          ? (action as (p: CompletionModel) => CompletionModel)(prev)
          : action;
      if (next === prev) return;

      const now = Date.now();
      const structuralChange =
        prev.tubing.length !== next.tubing.length ||
        prev.casings.length !== next.casings.length ||
        prev.perforations.length !== next.perforations.length ||
        prev.barriers.length !== next.barriers.length ||
        prev.survey.length !== next.survey.length ||
        Boolean(prev.sidetrack?.enabled) !== Boolean(next.sidetrack?.enabled) ||
        prev.header.well !== next.header.well;

      if (
        historyPastRef.current.length === 0 ||
        structuralChange ||
        now - lastHistoryPushRef.current > 450
      ) {
        historyPastRef.current = [...historyPastRef.current.slice(-44), prev];
        lastHistoryPushRef.current = now;
      }
      historyFutureRef.current = [];
      modelRef.current = next;
      setModelRaw(next);
      syncHistoryMeta();
    },
    [syncHistoryMeta]
  );

  const handleUndo = useCallback(() => {
    if (historyPastRef.current.length === 0) return;
    const prevSnapshot = historyPastRef.current[historyPastRef.current.length - 1];
    historyPastRef.current = historyPastRef.current.slice(0, -1);
    historyFutureRef.current = [modelRef.current, ...historyFutureRef.current.slice(0, 44)];
    lastHistoryPushRef.current = 0;
    modelRef.current = prevSnapshot;
    setModelRaw(prevSnapshot);
    syncHistoryMeta();
    showToast('Undid last change', 1500);
  }, [syncHistoryMeta, showToast]);

  const handleRedo = useCallback(() => {
    if (historyFutureRef.current.length === 0) return;
    const nextSnapshot = historyFutureRef.current[0];
    historyFutureRef.current = historyFutureRef.current.slice(1);
    historyPastRef.current = [...historyPastRef.current.slice(-44), modelRef.current];
    lastHistoryPushRef.current = 0;
    modelRef.current = nextSnapshot;
    setModelRaw(nextSnapshot);
    syncHistoryMeta();
    showToast('Redid change', 1500);
  }, [syncHistoryMeta, showToast]);

  const [currentFilePath, setCurrentFilePath] = useState<string | null>(null);
  const [currentFileName, setCurrentFileName] = useState<string | null>(null);
  const currentFilePathRef = useRef<string | null>(null);
  currentFilePathRef.current = currentFilePath;
  const [isDraggingProjectFile, setIsDraggingProjectFile] = useState(false);
  const dragDepthRef = useRef(0);

  const loadProjectFileContent = useCallback(
    (content: string, source: { filePath?: string | null; fileName: string }) => {
      try {
        const parsed = JSON.parse(content);
        const loadedModel = normalizeLoadedModel(parsed);
        if (!loadedModel) {
          showToast(`"${source.fileName}" is not a valid WellCraft project file`, 3200);
          return false;
        }
        setModel(loadedModel);
        setLastExport(null);
        setCurrentFilePath(source.filePath ?? null);
        setCurrentFileName(source.fileName);
        if (loadedModel.survey.length < 2) {
          setSketchMode('vertical');
        }
        window.wellcraftDesktop?.setWindowTitle(`WellCraft — ${source.fileName}`);
        const wellLabel = loadedModel.header.well?.trim();
        showToast(
          wellLabel ? `Opened ${source.fileName} (${wellLabel})` : `Opened ${source.fileName}`,
          2800
        );
        return true;
      } catch {
        showToast(`Could not parse "${source.fileName}" — invalid project file`, 3200);
        return false;
      }
    },
    [setModel, showToast]
  );

  const handleSaveProjectFile = useCallback(
    async (forceSaveAs = false) => {
      const activeModel = modelRef.current;
      const defaultFileName = buildDefaultProjectFileName(activeModel);
      const content = serializeWellCraftProject(activeModel);
      const desktop = window.wellcraftDesktop;

      if (desktop) {
        try {
          const result = await desktop.saveProjectFile({
            defaultFileName,
            content,
            currentFilePath: currentFilePathRef.current,
            forceSaveAs,
          });
          if (result.canceled) {
            if (result.error) {
              showToast(result.error, 3200);
            }
            return;
          }
          const savedName = result.fileName || defaultFileName;
          setCurrentFilePath(result.filePath ?? null);
          setCurrentFileName(savedName);
          desktop.setWindowTitle(`WellCraft — ${savedName}`);
          setSavedWells(saveWellToStorage(activeModel));
          showToast(`Saved ${savedName}`, 2600);
        } catch (err) {
          console.error('Desktop save failed:', err);
          showToast('Unable to save .wellcraft project file', 3000);
        }
        return;
      }

      // Browser fallback: download .wellcraft file directly
      const blob = new Blob([content], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = defaultFileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
      setCurrentFileName(defaultFileName);
      setSavedWells(saveWellToStorage(activeModel));
      showToast(`Saved ${defaultFileName}`, 2600);
    },
    [showToast]
  );

  const handleOpenProjectFile = useCallback(async () => {
    const desktop = window.wellcraftDesktop;
    if (desktop) {
      try {
        const result = await desktop.openProjectFileDialog();
        if (result.canceled) {
          if (result.error) {
            showToast(result.error, 3200);
          }
          return;
        }
        if (typeof result.content === 'string') {
          loadProjectFileContent(result.content, {
            filePath: result.filePath ?? null,
            fileName: result.fileName || 'Project.wellcraft',
          });
        }
      } catch (err) {
        console.error('Desktop open failed:', err);
        showToast('Unable to open project file', 3000);
      }
      return;
    }
    jsonInputRef.current?.click();
  }, [loadProjectFileContent, showToast]);

  // Sync Electron desktop / browser title with currently open .wellcraft file
  useEffect(() => {
    const wellLabel = model.header.well?.trim();
    const nextTitle = currentFileName
      ? `WellCraft — ${currentFileName}`
      : wellLabel
      ? `WellCraft — ${wellLabel}`
      : 'WellCraft — Wellbore & Completion Engineering Suite';
    document.title = nextTitle;
    window.wellcraftDesktop?.setWindowTitle(nextTitle);
  }, [currentFileName, model.header.well]);

  // Consume any double-clicked .wellcraft file on cold start or second-instance launch
  useEffect(() => {
    const desktop = window.wellcraftDesktop;
    if (!desktop) return;
    let active = true;

    desktop
      .consumePendingProjectFile()
      .then((payload) => {
        if (active && payload && typeof payload.content === 'string') {
          loadProjectFileContent(payload.content, {
            filePath: payload.filePath,
            fileName: payload.fileName,
          });
        }
      })
      .catch((err) => {
        console.error('Failed to load pending .wellcraft file:', err);
      });

    const unsubscribe = desktop.onOpenProjectFile((payload) => {
      if (payload && typeof payload.content === 'string') {
        loadProjectFileContent(payload.content, {
          filePath: payload.filePath,
          fileName: payload.fileName,
        });
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadProjectFileContent]);

  // Global drag-and-drop support for .wellcraft and .json project files
  useEffect(() => {
    const hasFiles = (dt: DataTransfer | null) =>
      Boolean(dt && Array.from(dt.types || []).includes('Files'));

    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      dragDepthRef.current += 1;
      setIsDraggingProjectFile(true);
    };

    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
    };

    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) {
        setIsDraggingProjectFile(false);
      }
    };

    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDraggingProjectFile(false);

      const files = Array.from(e.dataTransfer?.files || []);
      const projectFile = files.find((f) => /\.(wellcraft|json)$/i.test(f.name));
      if (!projectFile) {
        showToast('Drop a .wellcraft or .json project file to open', 2800);
        return;
      }
      if (projectFile.size > MAX_DROPPED_FILE_BYTES) {
        showToast('File exceeds the 20 MB limit', 3000);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        loadProjectFileContent(String(reader.result ?? ''), {
          filePath: null,
          fileName: projectFile.name,
        });
      };
      reader.onerror = () => {
        showToast(`Failed to read "${projectFile.name}"`, 3000);
      };
      reader.readAsText(projectFile);
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [loadProjectFileContent, showToast]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 's') {
          e.preventDefault();
          void handleSaveProjectFile(e.shiftKey);
          return;
        }
        if (key === 'o' && !e.shiftKey) {
          e.preventDefault();
          void handleOpenProjectFile();
          return;
        }
      }

      const target = e.target as HTMLElement | null;
      const isTextField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (isTextField) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'z' && !e.shiftKey) {
          if (historyPastRef.current.length > 0) {
            e.preventDefault();
            handleUndo();
          }
        } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
          if (historyFutureRef.current.length > 0) {
            e.preventDefault();
            handleRedo();
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, handleSaveProjectFile, handleOpenProjectFile]);

  const [savedWells, setSavedWells] = useState<SavedWellRecord[]>(() => loadSavedWells());
  const [sketchMode, setSketchMode] = useState<'vertical' | 'deviated_a4' | 'deviated'>('vertical');

  const computed = useMemo(() => computeCompletionModel(model), [model]);
  const trajectory = useMemo(
    () =>
      computeMinimumCurvatureTrajectory(
        model.survey,
        model.vsAzimuthMode,
        model.vsAzimuthDeg,
        model.header.tdMdFt
      ),
    [model.survey, model.vsAzimuthMode, model.vsAzimuthDeg, model.header.tdMdFt]
  );

  const canShowDeviatedA4 = trajectory.maxIncDeg >= 0.5;
  useEffect(() => {
    if (sketchMode === 'deviated_a4' && !canShowDeviatedA4) {
      setSketchMode('vertical');
    }
  }, [sketchMode, canShowDeviatedA4]);

  const sidetrackTrajectory = useMemo(() => {
    if (!model.sidetrack?.enabled) return null;
    return computeSidetrackTrajectory(
      trajectory,
      model.sidetrack,
      model.sidetrack.tdMdFt
    );
  }, [trajectory, model.sidetrack]);

  const [showEditor, setShowEditor] = useState(true);
  const [showSketch, setShowSketch] = useState(true);
  const [internalRequestedStep, setInternalRequestedStep] = useState<{
    tab: EditorTab;
    nonce: number;
  } | null>(null);
  const [showManual, setShowManual] = useState(false);
  const [showApiCatalog, setShowApiCatalog] = useState(false);
  const [showSavedMenu, setShowSavedMenu] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selectedElement, setSelectedElement] = useState<SelectedSketchElement | null>(null);

  // Publish compact workflow step counters to the single top navigation bar
  useEffect(() => {
    if (!onStepCountsChange) return;
    const itemCount = Math.max(0, model.tubing.length - 1);
    onStepCountsChange({
      survey: `${model.survey.length} pts`,
      well: `${model.casings.length} csg`,
      equipment: `${itemCount} items`,
      pump_specs:
        model.pumpSpecs?.enabled && model.pumpSpecs.rows.length > 0
          ? `${model.pumpSpecs.rows.length} parts`
          : 'Optional',
    });
  }, [
    onStepCountsChange,
    model.survey.length,
    model.casings.length,
    model.tubing.length,
    model.pumpSpecs?.enabled,
    model.pumpSpecs?.rows.length,
  ]);

  // Close workspace dropdown popovers on outside click or Escape
  useEffect(() => {
    if (!showSavedMenu && !showExportMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (showSavedMenu && wellMenuRef.current && target && !wellMenuRef.current.contains(target)) {
        setShowSavedMenu(false);
      }
      if (showExportMenu && exportMenuRef.current && target && !exportMenuRef.current.contains(target)) {
        setShowExportMenu(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowSavedMenu(false);
        setShowExportMenu(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showSavedMenu, showExportMenu]);

  // Sync top-bar workflow step clicks
  useEffect(() => {
    if (!requestedStep) return;
    setShowEditor(true);
    setInternalRequestedStep(requestedStep);
    window.requestAnimationFrame(() => {
      document.getElementById('wellbore-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, [requestedStep]);
  const [editingCallout, setEditingCallout] = useState<{
    id: string;
    category?: SelectedSketchElement['category'];
    hoverKey?: string;
    defaultTitle: string;
    defaultSub: string;
    titleDraft: string;
    subDraft: string;
  } | null>(null);
  const [customLogoUrl, setCustomLogoUrl] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(CUSTOM_LOGO_STORAGE_KEY) || null;
    } catch {
      return null;
    }
  });
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [busyExport, setBusyExport] = useState<
    null | 'excel' | 'pdf' | 'word' | 'html' | 'image'
  >(null);
  const [lastExport, setLastExport] = useState<{
    label: string;
    filename: string;
    url: string;
  } | null>(null);

  // Firebase Cloud Auth & Realtime Sync state (with offline cache support)
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudWells, setCloudWells] = useState<CloudWellRecord[]>([]);
  const [customStandards, setCustomStandards] = useState<CloudApiStandardRecord[]>([]);
  const [syncBusy, setSyncBusy] = useState(false);

  // Interactive Zoom, Pan & Depth Crosshair state for Parametric Vector Stage
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panOriginRef = useRef<{ x: number; y: number; startX: number; startY: number } | null>(null);
  const probeBadgeRef = useRef<HTMLSpanElement | null>(null);
  const probeTextRef = useRef<HTMLSpanElement | null>(null);
  const setCursorProbeMd = (md: number | null) => {
    const badge = probeBadgeRef.current;
    const label = probeTextRef.current;
    if (!badge || !label) return;
    if (md === null) {
      badge.style.display = 'none';
    } else {
      label.textContent = `Cursor Depth: ${md.toLocaleString()}' MD`;
      badge.style.display = 'inline-flex';
    }
  };

  const integrityReport = useMemo(
    () => evaluateWellboreIntegrity(computed, trajectory),
    [computed, trajectory]
  );

  useEffect(() => {
    if (isLocalOnlyMode || !auth) {
      setAuthReady(true);
      setCloudUser(null);
      return;
    }
    const unsub = onAuthStateChanged(auth, (user) => {
      setCloudUser(user);
      setAuthReady(true);
      if (user) {
        void ensureUserWorkspaceProfile().catch((err) => {
          console.error('Profile sync check failed:', err);
        });
      } else {
        setCloudWells([]);
        setCustomStandards([]);
      }
    });
    return unsub;
  }, []);

  const cloudUid = cloudUser?.uid ?? null;
  useEffect(() => {
    if (!authReady || !cloudUid) return;
    const unsubWells = subscribeUserWells(
      cloudUid,
      (wells) => setCloudWells(wells),
      (err) => console.error('Wells subscription error:', err)
    );
    const unsubStandards = subscribeUserApiStandards(
      cloudUid,
      (stds) => setCustomStandards(stds),
      (err) => console.error('Standards subscription error:', err)
    );
    return () => {
      unsubWells();
      unsubStandards();
    };
  }, [authReady, cloudUid]);

  const handleSelectSketchElement = (
    category: SelectedSketchElement['category'],
    id: string
  ) => {
    setShowEditor(true);
    setSelectedElement({ category, id, nonce: Date.now() });
  };

  const handleZoomStep = (delta: number) => {
    setZoom((prev) => {
      const next = Math.min(3, Math.max(0.5, Number((prev + delta).toFixed(2))));
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const handleResetViewport = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1) return;
    if ((e.target as HTMLElement).closest('button, a, input, select')) return;
    setIsPanning(true);
    panOriginRef.current = {
      x: pan.x,
      y: pan.y,
      startX: e.clientX,
      startY: e.clientY,
    };
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isPanning && panOriginRef.current) {
      const dx = e.clientX - panOriginRef.current.startX;
      const dy = e.clientY - panOriginRef.current.startY;
      setPan({
        x: panOriginRef.current.x + dx,
        y: panOriginRef.current.y + dy,
      });
    }
  };

  const handleViewportPointerUp = () => {
    setIsPanning(false);
    panOriginRef.current = null;
  };

  const handleSaveDefaultCompany = useCallback(
    (companyName: string) => {
      const trimmed = companyName.trim();
      try {
        if (trimmed) {
          window.localStorage.setItem(DEFAULT_COMPANY_STORAGE_KEY, trimmed);
          showToast(`Saved "${trimmed}" as default company`, 2600);
        } else {
          window.localStorage.removeItem(DEFAULT_COMPANY_STORAGE_KEY);
          showToast(`Restored "${DEFAULT_COMPANY_NAME}" as default company`, 2600);
        }
      } catch {
        showToast('Unable to save default company in browser storage', 2800);
      }
    },
    [showToast]
  );

  const handleUploadCompanyLogo = useCallback(
    async (file: File) => {
      if (file.size > 5 * 1024 * 1024) {
        showToast('Logo file too large (max 5 MB)', 3000);
        return;
      }
      try {
        const pngDataUrl = await rasterizeUploadedLogoToPng(file, 512);
        try {
          window.localStorage.setItem(CUSTOM_LOGO_STORAGE_KEY, pngDataUrl);
          const curCompany = modelRef.current.header.company?.trim();
          if (curCompany) {
            window.localStorage.setItem(DEFAULT_COMPANY_STORAGE_KEY, curCompany);
          }
        } catch {
          // Ignore localStorage quota overflow; still apply in current session
        }
        setCustomLogoUrl(pngDataUrl);
        setLogoDataUrl(pngDataUrl);
        showToast('Company logo saved for Live Sketch, Excel, PDF & Word', 2800);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Unable to load logo — use PNG, JPG, or SVG',
          3200
        );
      }
    },
    [showToast]
  );

  const handleResetCompanyLogo = useCallback(() => {
    try {
      window.localStorage.removeItem(CUSTOM_LOGO_STORAGE_KEY);
      window.localStorage.setItem(DEFAULT_COMPANY_STORAGE_KEY, DEFAULT_COMPANY_NAME);
    } catch {
      // ignore
    }
    setCustomLogoUrl(null);
    setModel((prev) => ({
      ...prev,
      header: {
        ...prev.header,
        company: DEFAULT_COMPANY_NAME,
      },
    }));
    showToast('Restored official El Hamra Oil Company crest & branding', 2600);
  }, [setModel, showToast]);

  useEffect(() => {
    if (customLogoUrl) {
      setLogoDataUrl(customLogoUrl);
      return;
    }
    let cancelled = false;
    const generateLogoPng = async () => {
      if (!logoSourceRef.current) return;
      try {
        if (document.fonts && document.fonts.ready) {
          await document.fonts.ready;
        }
        const dataUrl = await renderLogoToPngDataUrl(logoSourceRef.current, 512, '#FFFFFF');
        if (!cancelled) setLogoDataUrl(dataUrl);
      } catch {
        // Fallback silently
      }
    };
    const timer = window.setTimeout(generateLogoPng, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [customLogoUrl, logoVariant]);

  const activeSidetrack = computed.sidetrack?.enabled ? computed.sidetrack : null;
  const sidetrackCasings = activeSidetrack?.casings ?? [];
  // International petroleum schematic convention: when parent hole is abandoned below T.O.W,
  // render the ACTIVE ST-1 wellbore 100% straight down the shifted centerline (CX + 22)
  // and peel the ABANDONED Original Hole off to the left as a smooth muted stub!
  const isActiveStraightSt = Boolean(
    activeSidetrack && activeSidetrack.abandonParentBelowWindow
  );
  const CX = isActiveStraightSt ? BASE_CX + 22 : BASE_CX;

  const maxDepthFt = useMemo(() => {
    const stDepths = activeSidetrack
      ? [
          activeSidetrack.topOfWindowMdFt,
          activeSidetrack.bottomOfWindowMdFt ?? activeSidetrack.topOfWindowMdFt,
          activeSidetrack.whipstockDepthFt ?? activeSidetrack.topOfWindowMdFt,
          activeSidetrack.tdMdFt,
          sidetrackTrajectory?.tdMdFt ?? 0,
          ...activeSidetrack.casings.map((c) => c.shoeDepthFt),
        ]
      : [];
    return Math.max(
      computed.header.tdMdFt,
      computed.eotFt,
      computed.header.pbtdFt,
      ...computed.casings.map((c) => c.shoeDepthFt),
      ...computed.openHoles.map((oh) => oh.bottomDepthFt),
      ...computed.perforations.map((p) => p.toFt),
      ...computed.barriers.map((b) => b.bottomDepthFt),
      ...stDepths,
      1000
    );
  }, [computed, activeSidetrack, sidetrackTrajectory?.tdMdFt]);

  // Dynamic table & plate height layout so Pump Specs + larger print-ready fonts NEVER overlap
  const tbgTableTop = 274;
  const tbgRowH = computed.tubing.length > 9 ? 27 : computed.tubing.length > 6 ? 31 : 35;
  const eotFooterY = tbgTableTop + 36 + computed.tubing.length * tbgRowH;
  const csgTitleY = eotFooterY + 48;
  const csgHeaderY = csgTitleY + 10;
  const csgRowH = 31;
  const totalCasingRows = computed.casings.length + sidetrackCasings.length;
  const perfTitleY = csgHeaderY + 32 + Math.max(1, totalCasingRows) * csgRowH + 22;
  const perfHeaderY = perfTitleY + 10;
  const perfRowH = computed.perforations.length > 2 ? 30 : 34;
  const barTitleY = perfHeaderY + 32 + Math.max(1, computed.perforations.length) * perfRowH + 22;
  const barHeaderY = barTitleY + 10;
  const barRowH = 29;
  const hasBarriers = computed.barriers.length > 0;
  const afterBarY = hasBarriers
    ? barHeaderY + 30 + computed.barriers.length * barRowH + 24
    : barTitleY;

  const hasPumpSpecs = Boolean(
    computed.pumpSpecs.enabled && computed.pumpSpecs.rows.length > 0
  );
  const psBoxY = afterBarY - 2;
  const psHeaderH = 32;
  const psColH = 25;
  const psRowH = 24;
  const psFooterH = 30;
  const psBoxH = hasPumpSpecs
    ? psHeaderH + psColH + computed.pumpSpecs.rows.length * psRowH + psFooterH
    : 0;

  const packerSpecRows = useMemo(
    () =>
      computed.tubing
        .map((row) => ({ row, info: resolvePackerOperationalInfo(row) }))
        .filter(
          (
            x
          ): x is {
            row: (typeof computed.tubing)[number];
            info: NonNullable<ReturnType<typeof resolvePackerOperationalInfo>>;
          } => x.info !== null
        ),
    [computed.tubing]
  );

  const hasPackerSpecsInSvg = packerSpecRows.length > 0;
  const pkBoxY = (hasPumpSpecs ? psBoxY + psBoxH + 18 : afterBarY) - 2;
  const pkHeaderH = 30;
  const pkCardHeights = packerSpecRows.map(
    ({ info }) => 24 + 20 + 22 + info.dimensionRows.length * 21 + 46
  );
  const pkTotalCardsH = pkCardHeights.reduce((sum, h) => sum + h, 0);
  const pkBoxH = hasPackerSpecsInSvg ? pkHeaderH + pkTotalCardsH : 0;

  const afterRightContentY = hasPackerSpecsInSvg
    ? pkBoxY + pkBoxH + 22
    : hasPumpSpecs
    ? psBoxY + psBoxH + 24
    : afterBarY;
  const hasSignOff = Boolean(
    computed.header.preparedBy?.trim() ||
      computed.header.reviewedBy?.trim() ||
      computed.header.approvedBy?.trim() ||
      computed.header.revision?.trim()
  );
  const signOffH = hasSignOff ? 36 : 0;
  const footerLineY = Math.max(1340, afterRightContentY + 14);
  const bottomFooterY = footerLineY + signOffH;
  const svgH = Math.max(BASE_SVG_H - 120, bottomFooterY + 53);
  const bottomY = footerLineY - 62;
  const plotH = bottomY - TOP_Y;

  const depthToY = (depthFt: number) =>
    TOP_Y + (Math.min(Math.max(depthFt, 0), maxDepthFt) / maxDepthFt) * plotH;

  const sortedCasings = useMemo(
    () => [...computed.casings].sort((a, b) => a.shoeDepthFt - b.shoeDepthFt),
    [computed.casings]
  );

  const casingHalfWidths = useMemo(
    () =>
      computeSvgCasingHalfWidths(
        sortedCasings.length,
        sortedCasings.map((c) => c.size)
      ),
    [sortedCasings]
  );
  const prodHw =
    sortedCasings.length > 0
      ? casingHalfWidths[Math.min(sortedCasings.length - 1, casingHalfWidths.length - 1)]
      : 28;

  // Resolves enclosing parent-hole casing, liner, or open-hole half-width at any MD
  const getParentBoreHwAtDepth = (depthFt: number): number =>
    getWellboreHalfWidthAtDepth(
      depthFt,
      sortedCasings,
      casingHalfWidths,
      computed.openHoles,
      prodHw
    ).halfWidth;

  // Shared vertical Sidetrack (ST) geometry model:
  //  - Standard Sidetrack (`isActiveStraightSt`): ACTIVE ST-1 runs 100% straight down `CX = 188`,
  //    while the ABANDONED Original Hole peels off cleanly to the left along a single smooth cubic Bézier stub!
  //  - Dual-Branch (`!isActiveStraightSt`): Parent stays straight down `CX = 166` and ST-1 curves smoothly right.
  interface VertStPt {
    mdFt: number;
    sx: number;
    sy: number;
    tx: number;
    ty: number;
    nx: number;
    ny: number;
    angleDeg: number;
  }

  const stGeom = useMemo(() => {
    if (!activeSidetrack) return null;
    const stLabel = activeSidetrack.label || 'ST-1';
    const winTopMd = activeSidetrack.topOfWindowMdFt;
    const winBotMd = Math.max(
      winTopMd + 10,
      activeSidetrack.bottomOfWindowMdFt ?? winTopMd + 18
    );
    const whipMd = Math.max(winBotMd, activeSidetrack.whipstockDepthFt ?? winBotMd + 6);
    const stTdMd = Math.max(
      winBotMd + 50,
      activeSidetrack.tdMdFt,
      sidetrackTrajectory?.tdMdFt ?? 0,
      ...activeSidetrack.casings.map((c) => c.shoeDepthFt)
    );

    const winTopY = Math.max(TOP_Y + 14, depthToY(winTopMd));
    const winBotY = Math.max(winTopY + 18, depthToY(winBotMd));
    // Physical base of whipstock + anchor foot (or kick-off cement plug) strictly below window
    const whipBaseY =
      activeSidetrack.method === 'whipstock_window'
        ? Math.max(winBotY + 14, depthToY(whipMd) + 10)
        : Math.max(winBotY + 18, depthToY(whipMd) + 8);
    const whipBaseMdFt = Math.max(
      whipMd,
      ((whipBaseY - TOP_Y) / Math.max(1, plotH)) * maxDepthFt
    );
    const parentBottomY = Math.max(whipBaseY + 26, depthToY(computed.header.tdMdFt));

    // Resolve enclosing parent casing OD & half-width at Top of Window
    const coveringParent = sortedCasings
      .map((c) => ({
        csg: c,
        run: getCasingRunInfo(c),
        odIn: parseFractionInches(c.size),
      }))
      .filter((x) => winTopMd >= x.run.topDepthFt - 0.5 && winTopMd <= x.csg.shoeDepthFt + 0.5)
      .sort((a, b) => (a.odIn || 99) - (b.odIn || 99))[0];
    const fallbackParent = sortedCasings[sortedCasings.length - 1];
    const parentCsgOdIn =
      (coveringParent?.odIn && coveringParent.odIn > 0
        ? coveringParent.odIn
        : parseFractionInches(fallbackParent?.size)) || 7;
    const parentCsgAtWinSize =
      coveringParent?.csg.size || fallbackParent?.size || '';

    const stWinHw = getParentBoreHwAtDepth(winTopMd);
    const exitWallX = CX + stWinHw;

    // Proportional ST Open Hole half-width from true inch diameter
    const stOhDiaIn =
      parseFractionInches(activeSidetrack.openHoleSizeIn) || Math.max(3.75, parentCsgOdIn * 0.84);
    const openHw = isActiveStraightSt
      ? Math.max(
          Math.min(11, stWinHw - 2.5),
          Math.min(
            stWinHw - 2.2,
            computeOpenHoleHalfWidth(
              stOhDiaIn,
              sortedCasings,
              casingHalfWidths,
              undefined,
              undefined,
              prodHw
            )
          )
        )
      : Math.max(
          6.5,
          Math.min(stWinHw - 2.2, stWinHw * (stOhDiaIn / parentCsgOdIn))
        );

    // Sort ST casings/liners by LARGEST OD first, then shallower shoe first so concentric strings never invert
    const stSortedCasings = [...activeSidetrack.casings].sort((a, b) => {
      const odA = parseFractionInches(a.size) || 0;
      const odB = parseFractionInches(b.size) || 0;
      if (Math.abs(odB - odA) > 0.01) return odB - odA;
      return a.shoeDepthFt - b.shoeDepthFt;
    });

    // Compute strictly monotonic proportional half-widths for each ST casing/liner
    const stCasingHws: number[] = [];
    stSortedCasings.forEach((csg, idx) => {
      const odIn = parseFractionInches(csg.size) || Math.max(3.5, stOhDiaIn * 0.78);
      const rawHw = stWinHw * (odIn / parentCsgOdIn);
      if (isActiveStraightSt) {
        const maxAllow =
          idx === 0
            ? Math.min(openHw - 2.6, stWinHw - 3.6)
            : Math.max(8, stCasingHws[idx - 1] - 3.8);
        const hw = Math.max(8, Math.min(maxAllow, rawHw));
        stCasingHws.push(Number(hw.toFixed(2)));
      } else {
        const maxAllow =
          idx === 0
            ? Math.min(openHw - 1.2, stWinHw - 3.0)
            : Math.max(4.6, stCasingHws[idx - 1] - 2.2);
        const hw = Math.max(4.6, Math.min(maxAllow, rawHw));
        stCasingHws.push(Number(hw.toFixed(2)));
      }
    });

    const getStHwAtMd = (md: number): number => {
      for (let i = stSortedCasings.length - 1; i >= 0; i--) {
        const c = stSortedCasings[i];
        const cTop = c.isLiner ? c.topDepthFt ?? winTopMd : 0;
        if (md >= cTop - 1 && md <= c.shoeDepthFt + 1) {
          return stCasingHws[i];
        }
      }
      return openHw;
    };

    const stTdY = Math.min(bottomY - 6, Math.max(winBotY + 24, depthToY(stTdMd)));
    const stTdCapHw = getStHwAtMd(stTdMd);

    // Jagged straight vertical rock-wall geometry for ST-1 open hole when in Active-Straight mode
    const stOhSpan = Math.max(0, stTdY - winTopY);
    const stOhSteps = Math.max(8, Math.round(stOhSpan / 7.5));
    const stLeftPts: string[] = [];
    const stRightPts: string[] = [];
    const stLeftSegs: string[] = [];
    const stRightSegs: string[] = [];
    for (let i = 0; i <= stOhSteps; i++) {
      const t = i / stOhSteps;
      const y = winTopY + t * stOhSpan;
      const env =
        Math.sin(Math.PI * Math.min(1, t * 7)) *
        Math.sin(Math.PI * Math.min(1, (1 - t) * 7));
      const taper = i === 0 || i === stOhSteps ? 0 : Math.max(0.45, env);
      const dxL = (Math.sin(i * 1.55 + 0.7) * 2.1 + Math.cos(i * 2.85 + 0.4) * 1.1) * taper;
      const dxR = (Math.sin(i * 1.65 + 2.3) * 2.1 + Math.cos(i * 2.75 + 1.5) * 1.1) * taper;
      const lx = (CX - openHw + dxL).toFixed(1);
      const rx = (CX + openHw + dxR).toFixed(1);
      const yStr = y.toFixed(1);
      const cmd = i === 0 ? 'M' : 'L';
      stLeftPts.push(`${lx},${yStr}`);
      stRightPts.push(`${rx},${yStr}`);
      stLeftSegs.push(`${cmd} ${lx} ${yStr}`);
      stRightSegs.push(`${cmd} ${rx} ${yStr}`);
    }
    const stOhBorePoly = [...stLeftPts, ...[...stRightPts].reverse()].join(' ');
    const stOhLeftPath = stLeftSegs.join(' ');
    const stOhRightPath = stRightSegs.join(' ');

    // Single Smooth Cubic Bézier Abandoned Original-Hole Left Stub (strictly clear of MD ruler at x=82 & active ST-1!)
    const stubHw = 8.5;
    const leftParentWallX = CX - stWinHw;
    const stubStartX = CX - Math.max(openHw * 0.45, stWinHw - stubHw - 1.5);
    const stubStartY = winTopY + 2;
    const stubEndX = Math.max(106, Math.min(leftParentWallX - 22, 120));
    const parentTdY = depthToY(computed.header.tdMdFt);
    const stubMinEndY = Math.min(bottomY - 28, whipBaseY + 76);
    const stubMaxEndY = Math.min(bottomY - 28, winTopY + Math.max(145, (bottomY - winTopY) * 0.52));
    const stubEndY = Math.max(stubMinEndY, Math.min(stubMaxEndY, Math.max(stubMinEndY, parentTdY)));
    const stubSpanY = Math.max(50, stubEndY - stubStartY);
    const stubP0 = { x: stubStartX, y: stubStartY };
    const stubP1 = { x: stubStartX, y: stubStartY + stubSpanY * 0.34 };
    const stubP2 = { x: stubEndX, y: stubStartY + stubSpanY * 0.48 };
    const stubP3 = { x: stubEndX, y: stubEndY };

    const sampleLeftStub = (uRaw: number): VertStPt => {
      const u = Math.max(0, Math.min(1, uRaw));
      const omt = 1 - u;
      const sx =
        omt * omt * omt * stubP0.x +
        3 * omt * omt * u * stubP1.x +
        3 * omt * u * u * stubP2.x +
        u * u * u * stubP3.x;
      const sy =
        omt * omt * omt * stubP0.y +
        3 * omt * omt * u * stubP1.y +
        3 * omt * u * u * stubP2.y +
        u * u * u * stubP3.y;
      let dx =
        3 * omt * omt * (stubP1.x - stubP0.x) +
        6 * omt * u * (stubP2.x - stubP1.x) +
        3 * u * u * (stubP3.x - stubP2.x);
      let dy =
        3 * omt * omt * (stubP1.y - stubP0.y) +
        6 * omt * u * (stubP2.y - stubP1.y) +
        3 * u * u * (stubP3.y - stubP2.y);
      const mag = Math.hypot(dx, dy);
      if (mag < 1e-4) {
        dx = 0;
        dy = 1;
      } else {
        dx /= mag;
        dy /= mag;
      }
      return {
        mdFt: winTopMd + u * Math.max(10, computed.header.tdMdFt - winTopMd),
        sx,
        sy,
        tx: dx,
        ty: dy,
        nx: dy,
        ny: -dx,
        angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI - 90,
      };
    };

    const findStubTForY = (targetY: number): number => {
      let lo = 0;
      let hi = 1;
      const clamped = Math.max(stubStartY, Math.min(stubEndY, targetY));
      for (let iter = 0; iter < 18; iter++) {
        const mid = (lo + hi) * 0.5;
        if (sampleLeftStub(mid).sy < clamped) lo = mid;
        else hi = mid;
      }
      return (lo + hi) * 0.5;
    };

    const stubPts: VertStPt[] = Array.from({ length: 49 }, (_, i) => sampleLeftStub(i / 48));

    // Curved right branch (used ONLY in non-abandoned dual-branch mode when !isActiveStraightSt)
    const stStartX = CX + Math.max(0, stWinHw - openHw);
    const maxStCenterX = Math.max(exitWallX + openHw + 26, 256);
    const maxLateralShift = Math.max(34, maxStCenterX - stStartX);
    const availH = Math.max(70, bottomY - 18 - winTopY);

    const stSamples = sidetrackTrajectory
      ? sampleTrajectoryRange(sidetrackTrajectory, winTopMd, stTdMd, 96)
      : [];
    const tieSample = sidetrackTrajectory
      ? sampleTrajectoryAtMd(sidetrackTrajectory, winTopMd)
      : null;
    const maxAbsDVs =
      tieSample && stSamples.length >= 2
        ? Math.max(...stSamples.map((s) => Math.abs(s.vsFt - tieSample.vsFt)))
        : 0;
    const maxDTvd =
      tieSample && stSamples.length >= 2
        ? Math.max(1, ...stSamples.map((s) => Math.max(0, s.tvdFt - tieSample.tvdFt)))
        : Math.max(1, stTdMd - winTopMd);

    const rawYScale = Math.max(
      0.02,
      (Math.max(whipBaseY + 42, depthToY(stTdMd)) - winTopY) / Math.max(1, stTdMd - winTopMd)
    );
    const tvdScale = Math.min(rawYScale, availH / maxDTvd);
    const hasRealCurve = maxAbsDVs >= 5 && stSamples.length >= 2 && tieSample !== null;

    const mapStMdToXY = (md: number): { sx: number; sy: number } => {
      if (isActiveStraightSt) {
        return { sx: CX, sy: Math.min(bottomY - 6, Math.max(TOP_Y, depthToY(md))) };
      }
      const clampedMd = Math.max(winTopMd, Math.min(stTdMd, md));
      const t = (clampedMd - winTopMd) / Math.max(1, stTdMd - winTopMd);
      const kickU = Math.min(1, t / 0.24);
      const smoothKick = kickU * kickU * (3 - 2 * kickU);
      if (hasRealCurve && sidetrackTrajectory && tieSample) {
        const s = sampleTrajectoryAtMd(sidetrackTrajectory, clampedMd);
        const dVs = Math.abs(s.vsFt - tieSample.vsFt);
        const dTvd = Math.max(0, s.tvdFt - tieSample.tvdFt);
        const vsFrac = Math.min(1, dVs / Math.max(1, maxAbsDVs));
        const lateralFrac = Math.min(1, Math.max(smoothKick * 0.42, vsFrac));
        const easedX = smoothKick * lateralFrac * maxLateralShift;
        return {
          sx: Math.min(maxStCenterX, stStartX + easedX),
          sy: Math.min(bottomY - 14, winTopY + dTvd * tvdScale),
        };
      }
      const ease = Math.sin(t * Math.PI * 0.5);
      const easedX = smoothKick * Math.max(ease, smoothKick * 0.45) * maxLateralShift;
      return {
        sx: Math.min(maxStCenterX, stStartX + easedX),
        sy: Math.min(
          bottomY - 14,
          winTopY + Math.min(availH * 0.88, (stTdMd - winTopMd) * rawYScale) * t
        ),
      };
    };

    const decoratePts = (raw: { mdFt: number; sx: number; sy: number }[]): VertStPt[] =>
      raw.map((c, idx) => {
        const prev = raw[Math.max(0, idx - 1)];
        const next = raw[Math.min(raw.length - 1, idx + 1)];
        let dx = next.sx - prev.sx;
        let dy = next.sy - prev.sy;
        const mag = Math.hypot(dx, dy);
        if (mag < 1e-4) {
          dx = 0;
          dy = 1;
        } else {
          dx /= mag;
          dy /= mag;
        }
        return {
          mdFt: c.mdFt,
          sx: c.sx,
          sy: c.sy,
          tx: dx,
          ty: dy,
          nx: dy,
          ny: -dx,
          angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI - 90,
        };
      });

    const buildStPts = (mdStart: number, mdEnd: number, steps = 80): VertStPt[] => {
      const m0 = Math.max(winTopMd, mdStart);
      const m1 = Math.max(m0 + 1, Math.min(stTdMd, mdEnd));
      const raw: { mdFt: number; sx: number; sy: number }[] = [];
      for (let i = 0; i <= steps; i++) {
        const md = m0 + ((m1 - m0) * i) / steps;
        const xy = mapStMdToXY(md);
        raw.push({ mdFt: md, sx: xy.sx, sy: xy.sy });
      }
      return decoratePts(raw);
    };

    const buildContinuousStPts = (mdStart: number, mdEnd: number, steps = 88): VertStPt[] => {
      if (isActiveStraightSt || mdStart >= winTopMd - 0.5) {
        return buildStPts(mdStart, mdEnd, steps);
      }
      const raw: { mdFt: number; sx: number; sy: number }[] = [];
      const topY = Math.max(TOP_Y, depthToY(mdStart));
      const transitionTopY = Math.max(topY, winTopY - 12);
      const vertSteps = Math.max(4, Math.min(24, Math.round((transitionTopY - topY) / 16)));
      for (let i = 0; i <= vertSteps; i++) {
        const frac = i / vertSteps;
        const md = mdStart + (winTopMd - mdStart) * frac * 0.96;
        raw.push({ mdFt: md, sx: CX, sy: topY + (transitionTopY - topY) * frac });
      }
      const throatSpanMd = Math.max(20, (stTdMd - winTopMd) * 0.06);
      const throatEndMd = Math.min(mdEnd, winTopMd + throatSpanMd);
      const throatEndXY = mapStMdToXY(throatEndMd);
      const transSteps = 12;
      for (let i = 1; i <= transSteps; i++) {
        const u = i / transSteps;
        const s = u * u * (3 - 2 * u);
        const sx = CX + (throatEndXY.sx - CX) * s;
        const sy = transitionTopY + (throatEndXY.sy - transitionTopY) * u;
        const md = winTopMd + (throatEndMd - winTopMd) * u;
        raw.push({ mdFt: md, sx, sy });
      }
      if (mdEnd > throatEndMd + 0.5) {
        const branchSteps = Math.max(24, steps - vertSteps - transSteps);
        for (let i = 1; i <= branchSteps; i++) {
          const md = throatEndMd + ((mdEnd - throatEndMd) * i) / branchSteps;
          const xy = mapStMdToXY(md);
          raw.push({ mdFt: md, sx: xy.sx, sy: xy.sy });
        }
      }
      return decoratePts(raw);
    };

    const sampleStPtAtMd = (md: number): VertStPt => {
      if (isActiveStraightSt || md < winTopMd) {
        return {
          mdFt: md,
          sx: CX,
          sy: Math.min(bottomY - 6, Math.max(TOP_Y, depthToY(md))),
          tx: 0,
          ty: 1,
          nx: 1,
          ny: 0,
          angleDeg: 0,
        };
      }
      const d = Math.max(4, (stTdMd - winTopMd) * 0.008);
      const p0 = mapStMdToXY(Math.max(winTopMd, md - d));
      const p = mapStMdToXY(md);
      const p1 = mapStMdToXY(Math.min(stTdMd, md + d));
      let dx = p1.sx - p0.sx;
      let dy = p1.sy - p0.sy;
      const mag = Math.hypot(dx, dy);
      if (mag < 1e-4) {
        dx = 0;
        dy = 1;
      } else {
        dx /= mag;
        dy /= mag;
      }
      return {
        mdFt: md,
        sx: p.sx,
        sy: p.sy,
        tx: dx,
        ty: dy,
        nx: dy,
        ny: -dx,
        angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI - 90,
      };
    };

    const offsetPath = (pts: VertStPt[], off: number): string =>
      pts
        .map(
          (p, idx) =>
            `${idx === 0 ? 'M' : 'L'} ${(p.sx + p.nx * off).toFixed(1)} ${(p.sy + p.ny * off).toFixed(1)}`
        )
        .join(' ');

    const ribbonPoly = (pts: VertStPt[], offA: number, offB: number): string => {
      const a = pts.map((p) => `${(p.sx + p.nx * offA).toFixed(1)},${(p.sy + p.ny * offA).toFixed(1)}`);
      const b = [...pts]
        .reverse()
        .map((p) => `${(p.sx + p.nx * offB).toFixed(1)},${(p.sy + p.ny * offB).toFixed(1)}`);
      return [...a, ...b].join(' ');
    };

    const stOpenPts = buildStPts(winTopMd, stTdMd, 90);
    const stTdPt = stOpenPts[stOpenPts.length - 1];

    return {
      stLabel,
      winTopMd,
      winBotMd,
      whipMd,
      stTdMd,
      winTopY,
      winBotY,
      whipBaseY,
      whipBaseMdFt,
      parentBottomY,
      stWinHw,
      exitWallX,
      parentCsgOdIn,
      parentCsgAtWinSize,
      stOhDiaIn,
      openHw,
      stTdY,
      stTdCapHw,
      stOhBorePoly,
      stOhLeftPath,
      stOhRightPath,
      stubHw,
      stubEndX,
      stubEndY,
      stubPts,
      sampleLeftStub,
      findStubTForY,
      stSortedCasings,
      stCasingHws,
      getStHwAtMd,
      buildStPts,
      buildContinuousStPts,
      sampleStPtAtMd,
      offsetPath,
      ribbonPoly,
      stOpenPts,
      stTdPt,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSidetrack, isActiveStraightSt, CX, sidetrackTrajectory, sortedCasings, casingHalfWidths, computed.openHoles, computed.header.tdMdFt, maxDepthFt, prodHw, plotH, bottomY]);

  // Resolves the exact enclosing active borehole half-width at any MD on the vertical centerline.
  // In Active-Straight ST mode, seamlessly transitions into ST-1 casing/liner/open-hole widths below T.O.W
  // (and respects ST liner laps / full tie-backs above T.O.W)!
  const getBoreHwAtDepth = (depthFt: number): number => {
    if (isActiveStraightSt && stGeom) {
      if (depthFt >= stGeom.winTopMd - 0.5) {
        return stGeom.getStHwAtMd(depthFt);
      }
      let bestHw = getParentBoreHwAtDepth(depthFt);
      stGeom.stSortedCasings.forEach((c, idx) => {
        const cTop = c.isLiner ? c.topDepthFt ?? stGeom.winTopMd : 0;
        if (depthFt >= cTop - 0.5 && depthFt <= c.shoeDepthFt + 0.5) {
          bestHw = Math.min(bestHw, stGeom.stCasingHws[idx]);
        }
      });
      return bestHw;
    }
    return getParentBoreHwAtDepth(depthFt);
  };

  // Curved right-branch completion routing is ONLY used in dual-branch mode (!isActiveStraightSt).
  // In Active-Straight ST mode, completion naturally runs 100% straight down CX = 188 into ST-1!
  const routeCompletionToSt = Boolean(
    !isActiveStraightSt && stGeom && isCompletionOnSidetrack(activeSidetrack)
  );

  // Visual vertical bounds of each perforation interval (parent hole only — used to prevent bridge plugs from crowding perfs)
  const perfVisualRanges = computed.perforations
    .filter((perf) => !isItemOnSidetrack(perf.branch, activeSidetrack))
    .map((perf) => {
      const y1 = depthToY(perf.fromFt);
      const y2 = depthToY(perf.toFt);
      const rawH = Math.max(0, y2 - y1);
      const trueH = Math.max(10, rawH);
      const topY = rawH < 10 ? (y1 + y2) / 2 - trueH / 2 : y1;
      return { fromFt: perf.fromFt, toFt: perf.toFt, topY, botY: topY + trueH };
    });

  // Compact, well-proportioned barrier layout with automatic visual clearance from nearby perforations
  // AND strict physical ordering guaranteeing any parent barrier at/below window sits strictly BELOW whipstock base.
  const getBarrierVisualLayout = (bar: {
    kind: string;
    topDepthFt: number;
    cementCapFt?: number;
    branch?: 'parent' | 'sidetrack';
  }) => {
    const rawY = depthToY(bar.topDepthFt);
    const isParentBelowWindow = Boolean(
      stGeom &&
        !isItemOnSidetrack(bar.branch, activeSidetrack) &&
        bar.topDepthFt >= stGeom.winTopMd - 1
    );
    if (bar.kind === 'cement_plug') {
      const minY = isParentBelowWindow && stGeom ? stGeom.whipBaseY + 6 : rawY;
      return { visY: Math.max(rawY, minY), bpHalfH: 6, capH: 0 };
    }
    const bpHalfH = bar.kind === 'bridge_plug' ? 4.5 : bar.kind === 'cement_retainer' ? 4.5 : 4;
    const capFt = bar.kind === 'bridge_plug' && bar.cementCapFt && bar.cementCapFt > 0 ? bar.cementCapFt : 0;
    const capH =
      capFt > 0
        ? Math.max(4.5, Math.min(8, rawY - depthToY(Math.max(0, bar.topDepthFt - capFt))))
        : 0;
    const CLEAR_GAP = 10;

    let minNextPerfTopY: number | null = null;
    let maxPrevPerfBotY: number | null = null;
    perfVisualRanges.forEach((pr) => {
      if (pr.fromFt >= bar.topDepthFt) {
        minNextPerfTopY = minNextPerfTopY === null ? pr.topY : Math.min(minNextPerfTopY, pr.topY);
      } else if (pr.toFt <= bar.topDepthFt) {
        maxPrevPerfBotY = maxPrevPerfBotY === null ? pr.botY : Math.max(maxPrevPerfBotY, pr.botY);
      }
    });

    const whipClearMinY =
      isParentBelowWindow && stGeom ? stGeom.whipBaseY + bpHalfH + capH + 6 : TOP_Y + 14;
    const minAllowedY = Math.max(
      whipClearMinY,
      maxPrevPerfBotY !== null ? maxPrevPerfBotY + CLEAR_GAP + bpHalfH + capH : TOP_Y + 14
    );
    const maxAllowedY =
      minNextPerfTopY !== null ? minNextPerfTopY - CLEAR_GAP - bpHalfH : bottomY - 10;

    let visY = rawY;
    if (minAllowedY <= maxAllowedY) {
      if (visY > maxAllowedY) visY = maxAllowedY;
      if (visY < minAllowedY) visY = minAllowedY;
    } else {
      visY = Math.max(whipClearMinY, (minAllowedY + maxAllowedY) / 2);
    }
    return { visY, bpHalfH, capH };
  };

  // Builds a stepped SVG polygon that conforms to every casing/liner/open-hole wall
  // transition spanned between `topFt` and `botFt` (e.g. a cement plug crossing a liner top or shoe).
  const buildSteppedPlugPolygon = (topFt: number, botFt: number, insetPx: number): string => {
    const t = Math.max(0, Math.min(topFt, botFt));
    const b = Math.max(t + 1, Math.max(topFt, botFt));
    const transitions = new Set<number>([t, b]);
    sortedCasings.forEach((c) => {
      const info = getCasingRunInfo(c);
      if (info.isLiner && info.topDepthFt > t && info.topDepthFt < b) {
        transitions.add(info.topDepthFt);
      }
      if (c.shoeDepthFt > t && c.shoeDepthFt < b) {
        transitions.add(c.shoeDepthFt);
      }
    });
    computed.openHoles.forEach((oh) => {
      if (oh.topDepthFt > t && oh.topDepthFt < b) transitions.add(oh.topDepthFt);
      if (oh.bottomDepthFt > t && oh.bottomDepthFt < b) transitions.add(oh.bottomDepthFt);
    });
    const stops = [...transitions].sort((a, z) => a - z);
    const leftPts: string[] = [];
    const rightPts: string[] = [];
    for (let i = 0; i < stops.length - 1; i++) {
      const d0 = stops[i];
      const d1 = stops[i + 1];
      if (d1 <= d0 + 0.05) continue;
      const hw = Math.max(5, getBoreHwAtDepth((d0 + d1) / 2) - insetPx);
      const y0 = depthToY(d0);
      const y1s = depthToY(d1);
      leftPts.push(`${(CX - hw).toFixed(1)},${y0.toFixed(1)}`);
      leftPts.push(`${(CX - hw).toFixed(1)},${y1s.toFixed(1)}`);
      rightPts.unshift(`${(CX + hw).toFixed(1)},${y0.toFixed(1)}`);
      rightPts.unshift(`${(CX + hw).toFixed(1)},${y1s.toFixed(1)}`);
    }
    if (leftPts.length < 2) {
      const hw = Math.max(5, getBoreHwAtDepth((t + b) / 2) - insetPx);
      const y0 = depthToY(t);
      const y1s = depthToY(b);
      return `${(CX - hw).toFixed(1)},${y0.toFixed(1)} ${(CX + hw).toFixed(1)},${y0.toFixed(1)} ${(CX + hw).toFixed(1)},${y1s.toFixed(1)} ${(CX - hw).toFixed(1)},${y1s.toFixed(1)}`;
    }
    return [...leftPts, ...rightPts].join(' ');
  };

  // Diameter-true geometry for every Open Hole section (guaranteed >= any overlapping casing!)
  const openHoleGeoms = useMemo(() => {
    return computed.openHoles
      .filter((oh) => oh.bottomDepthFt > oh.topDepthFt)
      .map((oh, idx) => {
        const topY = depthToY(oh.topDepthFt);
        const botY = depthToY(oh.bottomDepthFt);
        const span = Math.max(0, botY - topY);
        const ohHw = computeOpenHoleHalfWidth(
          oh.size,
          sortedCasings,
          casingHalfWidths,
          oh.topDepthFt,
          oh.bottomDepthFt,
          prodHw
        );
        const steps = Math.max(8, Math.round(span / 7.5));
        const leftPts: string[] = [];
        const rightPts: string[] = [];
        const leftSegs: string[] = [];
        const rightSegs: string[] = [];
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const y = topY + t * span;
          const env =
            Math.sin(Math.PI * Math.min(1, t * 7)) *
            Math.sin(Math.PI * Math.min(1, (1 - t) * 7));
          const taper = i === 0 || i === steps ? 0 : Math.max(0.45, env);
          const seed = idx * 1.9;
          const dxL =
            (Math.sin(i * 1.55 + 0.4 + seed) * 2.3 +
              Math.cos(i * 2.9 + seed) * 1.2) *
            taper;
          const dxR =
            (Math.sin(i * 1.65 + 2.1 + seed) * 2.3 +
              Math.cos(i * 2.75 + 1.2 + seed) * 1.2) *
            taper;
          const lx = (CX - ohHw + dxL).toFixed(1);
          const rx = (CX + ohHw + dxR).toFixed(1);
          const yStr = y.toFixed(1);
          const cmd = i === 0 ? 'M' : 'L';
          leftPts.push(`${lx},${yStr}`);
          rightPts.push(`${rx},${yStr}`);
          leftSegs.push(`${cmd} ${lx} ${yStr}`);
          rightSegs.push(`${cmd} ${rx} ${yStr}`);
        }
        return {
          oh,
          idx,
          topY,
          botY,
          span,
          ohHw,
          borePoly: [...leftPts, ...[...rightPts].reverse()].join(' '),
          leftPath: leftSegs.join(' '),
          rightPath: rightSegs.join(' '),
        };
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [computed.openHoles, sortedCasings, casingHalfWidths, maxDepthFt, bottomY, CX]);

  // Non-overlapping, OD-proportional, depth-aware layout for all tubing runs, pup joints, tools & pumps
  const stringLayout = useMemo(
    () =>
      computeVisualStringLayout(
        computed.tubing,
        depthToY,
        TOP_Y,
        bottomY,
        prodHw,
        getBoreHwAtDepth
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [computed.tubing, computed.openHoles, sortedCasings, casingHalfWidths, maxDepthFt, bottomY, prodHw]
  );

  // Build dynamic collision-free callouts for ALL casings/liners, distinct tubing runs, tools, pumps, EOT, barriers & perforations
  const liveCallouts = useMemo(() => {
    interface CalloutAnchor {
      xFrom: number;
      trueY: number;
      colorHex: string;
    }
    interface RawCallout {
      id: string;
      hoverKey: string;
      category: SelectedSketchElement['category'];
      rawY: number;
      xFrom: number;
      title: string;
      sub: string;
      subLines?: string[];
      extraAnchors?: CalloutAnchor[];
      colorHex: string;
    }

    const items: RawCallout[] = [];

    // Casings & Liners (Liners get BOTH TOL Hanger callout AND Liner Shoe callout!)
    // In Active-Straight ST mode, only shared upper parent casings (above T.O.W) appear on the right callouts;
    // abandoned below-window casing shoes are represented on the muted Left Stub.
    sortedCasings.forEach((csg, idx) => {
      const hw = casingHalfWidths[Math.min(idx, casingHalfWidths.length - 1)];
      const prevHw = idx > 0 ? casingHalfWidths[idx - 1] : hw + 10;
      const runInfo = getCasingRunInfo(csg);
      const shoeY = Math.max(TOP_Y + 18, depthToY(csg.shoeDepthFt));

      if (isActiveStraightSt && stGeom) {
        if (runInfo.isLiner && runInfo.topDepthFt >= stGeom.winTopMd - 0.5) return;
        if (runInfo.isLiner && runInfo.topDepthFt < stGeom.winTopMd - 0.5) {
          const tolY = Math.min(shoeY - 14, Math.max(TOP_Y + 8, depthToY(runInfo.topDepthFt)));
          items.push({
            id: `c-tol-${csg.id}`,
            hoverKey: csg.id,
            category: 'casing',
            rawY: tolY,
            xFrom: CX + prevHw + 2,
            title: `${csg.size} Liner Hanger (TOL) @ ${runInfo.topDepthFt.toLocaleString()}' MD`,
            sub: `${csg.weightPpf} ppf · ${csg.grade}`,
            colorHex: csg.colorHex,
          });
        }
        if (csg.shoeDepthFt <= stGeom.winTopMd + 0.5) {
          items.push({
            id: `c-${csg.id}`,
            hoverKey: csg.id,
            category: 'casing',
            rawY: shoeY,
            xFrom: CX + hw + 8,
            title: `${csg.size} ${runInfo.isLiner ? 'Liner ' : ''}Shoe @ ${csg.shoeDepthFt.toLocaleString()}' MD`,
            sub: `${csg.weightPpf} ppf · ${csg.grade} · ${runInfo.displayTop}`,
            colorHex: csg.colorHex,
          });
        }
        return;
      }

      if (runInfo.isLiner) {
        const tolY = Math.min(shoeY - 14, Math.max(TOP_Y + 8, depthToY(runInfo.topDepthFt)));
        items.push({
          id: `c-tol-${csg.id}`,
          hoverKey: csg.id,
          category: 'casing',
          rawY: tolY,
          xFrom: CX + prevHw + 2,
          title: `${csg.size} Liner Hanger (TOL) @ ${runInfo.topDepthFt.toLocaleString()}' MD`,
          sub: `${csg.weightPpf} ppf · ${csg.grade}`,
          colorHex: csg.colorHex,
        });
      }

      items.push({
        id: `c-${csg.id}`,
        hoverKey: csg.id,
        category: 'casing',
        rawY: shoeY,
        xFrom: CX + hw + 8,
        title: `${csg.size} ${runInfo.isLiner ? 'Liner ' : ''}Shoe @ ${csg.shoeDepthFt.toLocaleString()}' MD`,
        sub: `${csg.weightPpf} ppf · ${csg.grade} · ${runInfo.displayTop}`,
        colorHex: csg.colorHex,
      });
    });

    // Tubing runs (call out first run AND any subsequent tubing run with a different OD/size) & ALL downhole tools
    let lastLabeledTubingKey: string | null = null;
    let lastPlacedBotY: number | null = null;
    let lastPlacedHw = 8;

    computed.tubing.forEach((row) => {
      if (row.kind === 'datum') return;
      const layout = stringLayout.get(row.id);

      if (row.kind === 'hanger') {
        items.push({
          id: `c-${row.id}`,
          hoverKey: row.id,
          category: 'tubing',
          rawY: TOP_Y - 2,
          xFrom: CX + 40,
          title: row.description,
          sub: `RKB ${computed.header.rkbFt}' · KB ${computed.header.kbFt}' / GL ${computed.header.glFt}'`,
          colorHex: row.colorHex,
        });
        return;
      }

      if (layout) {
        lastPlacedBotY = layout.visBotY;
        lastPlacedHw = Math.max(layout.pipeHw, layout.toolHw);
      }

      if (row.kind === 'tubing') {
        const sizeKey = `${layout ? layout.odIn.toFixed(2) : row.maxOd}|${row.description.trim().toLowerCase()}`;
        if (lastLabeledTubingKey === null || sizeKey !== lastLabeledTubingKey) {
          lastLabeledTubingKey = sizeKey;
          const midMd = (row.topDepthFt + row.bottomDepthFt) / 2;
          const onSt = routeCompletionToSt && stGeom && midMd >= stGeom.winTopMd;
          const stAnchor = onSt && stGeom ? stGeom.sampleStPtAtMd(midMd) : null;
          const midY = stAnchor
            ? stAnchor.sy
            : layout
            ? layout.visMidY
            : depthToY(midMd);
          const xAnchor = stAnchor
            ? stAnchor.sx + Math.min(stGeom!.getStHwAtMd(midMd) - 1, (layout ? layout.pipeHw : 6) + 2)
            : CX + (layout ? layout.pipeHw : 7.5) + 3;
          items.push({
            id: `c-${row.id}`,
            hoverKey: row.id,
            category: 'tubing',
            rawY: midY,
            xFrom: xAnchor,
            title: row.description,
            sub: `${row.joints} jts (${row.lengthFt.toLocaleString()}')`,
            colorHex: row.colorHex,
          });
        }
      } else {
        const stateTag =
          row.kind === 'ssd'
            ? ` [${row.valveState === 'open' ? 'OPEN' : 'SHUT'}]`
            : '';
        const midMd = (row.topDepthFt + row.bottomDepthFt) / 2;
        const onSt = routeCompletionToSt && stGeom && midMd >= stGeom.winTopMd;
        const stAnchor = onSt && stGeom ? stGeom.sampleStPtAtMd(midMd) : null;
        const midY = stAnchor ? stAnchor.sy : layout ? layout.visMidY : depthToY(row.topDepthFt);
        const itemBoreHw = onSt && stGeom
          ? stGeom.getStHwAtMd(midMd)
          : layout?.boreHw ?? getBoreHwAtDepth(midMd);
        const toolAnchorHw =
          row.kind === 'packer' || row.kind === 'tac'
            ? itemBoreHw
            : layout
            ? Math.min(itemBoreHw, Math.max(layout.toolHw, layout.pipeHw) + 2)
            : Math.min(itemBoreHw, 14);
        items.push({
          id: `c-${row.id}`,
          hoverKey: row.id,
          category: 'tubing',
          rawY: midY,
          xFrom: (stAnchor ? stAnchor.sx : CX) + toolAnchorHw,
          title: `${row.description}${stateTag}`,
          sub: `@ ${Math.round(row.topDepthFt).toLocaleString()}' MD`,
          colorHex: row.colorHex,
        });
      }
    });

    // Pump-Specs-driven Sucker Rod String & Seated SRP Insert Pump callouts (drawn directly from Pump Specs at target PSN!)
    if (computed.pumpSpecsSrp && !computed.srpRow) {
      const psnSrp = computed.pumpSpecsSrp;
      const psnL = stringLayout.get(psnSrp.targetPsn.id);
      if (psnL) {
        const rawScaledH = Math.abs(
          depthToY(psnSrp.targetPsn.bottomDepthFt + psnSrp.pumpLengthFt) -
            depthToY(psnSrp.targetPsn.bottomDepthFt)
        );
        const scaledPumpH = Math.max(15, Math.min(28, rawScaledH * 2.2 + 12));
        const isTopHd = psnSrp.seatMode === 'top_hold_down';
        const pumpTopY = isTopHd
          ? psnL.visBotY + 0.5
          : Math.max(TOP_Y + 18, psnL.visTopY - scaledPumpH);
        const pumpBotY = isTopHd
          ? Math.min(bottomY - 8, psnL.visBotY + scaledPumpH)
          : psnL.visTopY - 0.5;
        const rodMidY = TOP_Y + Math.max(24, (psnL.visTopY - TOP_Y) * 0.42);
        const srpHw = Math.max(4.4, Math.min(psnL.pipeHw - 0.5, psnL.toolHw * 0.52));
        const psnOnSt =
          routeCompletionToSt && stGeom && psnSrp.targetPsn.topDepthFt >= stGeom.winTopMd;
        const stPsnPt =
          psnOnSt && stGeom ? stGeom.sampleStPtAtMd(psnSrp.targetPsn.topDepthFt) : null;
        items.push({
          id: 'c-pump-specs-rods',
          hoverKey: 'pump-specs-rods',
          category: 'tubing',
          rawY: rodMidY,
          xFrom: CX + 2,
          title: 'Sucker Rod String (API 11B)',
          sub: psnSrp.rodSummary
            ? psnSrp.rodSummary
            : `Surface → ${Math.round(psnSrp.targetPsn.topDepthFt).toLocaleString()}' MD`,
          colorHex: '5B21B6',
        });
        items.push({
          id: 'c-pump-specs-srp',
          hoverKey: 'pump-specs-srp',
          category: 'tubing',
          rawY: stPsnPt ? stPsnPt.sy : (pumpTopY + pumpBotY) / 2,
          xFrom: (stPsnPt ? stPsnPt.sx : CX) + srpHw + 2,
          title: 'SRP Insert Pump',
          sub: `Seated @ PSN #${psnSrp.targetPsn.itemNo} (${Math.round(psnSrp.targetPsn.topDepthFt).toLocaleString()}' MD)`,
          colorHex: '7C3AED',
        });
      }
    }

    // End of Tubing (EOT) callout matching executive concise layout
    if (computed.eotFt > computed.header.rkbFt && lastPlacedBotY !== null) {
      const eotOnSt = routeCompletionToSt && stGeom && computed.eotFt >= stGeom.winTopMd;
      const stEotPt = eotOnSt && stGeom ? stGeom.sampleStPtAtMd(computed.eotFt) : null;
      const eotBoreHw = eotOnSt && stGeom ? stGeom.getStHwAtMd(computed.eotFt) : getBoreHwAtDepth(computed.eotFt);
      items.push({
        id: 'c-eot',
        hoverKey: 'eot',
        category: 'tubing',
        rawY: stEotPt ? stEotPt.sy : lastPlacedBotY,
        xFrom: (stEotPt ? stEotPt.sx : CX) + Math.min(eotBoreHw - 1.5, lastPlacedHw + 2),
        title: `EOT @ ${computed.eotFt.toLocaleString(undefined, { maximumFractionDigits: 2 })}' MD`,
        sub: eotOnSt && stGeom ? `${stGeom.stLabel} Completion` : '',
        colorHex: '1D4ED8',
      });
    }

    // Perforations (parent hole only; in Active-Straight ST mode omit abandoned parent perfs at/below T.O.W)
    const parentPerfs = computed.perforations.filter(
      (p) =>
        !isItemOnSidetrack(p.branch, activeSidetrack) &&
        !(isActiveStraightSt && stGeom && p.fromFt >= stGeom.winTopMd - 0.5)
    );
    const parentBarriers = computed.barriers.filter(
      (b) =>
        !isItemOnSidetrack(b.branch, activeSidetrack) &&
        !(isActiveStraightSt && stGeom && b.topDepthFt >= stGeom.winTopMd - 1)
    );
    const perfDisp = buildPerfDisplayGroups(parentPerfs, parentBarriers);
    perfDisp.zoneGroups.forEach((zGroup, gIdx) => {
      const sortedGroup = [...zGroup.items].sort((a, b) => a.fromFt - b.fromFt);
      const primary = sortedGroup[0];
      const pal = getPerfStatusPalette(primary.status);

      if (sortedGroup.length === 1) {
        const perfHw = getBoreHwAtDepth((primary.fromFt + primary.toFt) / 2);
        const perfJetLen = Math.max(15, Math.min(26, perfHw * 0.78));
        const statusSuffix = pal.isIsolated ? '' : ` (${pal.badgeText})`;
        items.push({
          id: `c-${primary.id}`,
          hoverKey: primary.id,
          category: 'perf',
          rawY: depthToY((primary.fromFt + primary.toFt) / 2),
          xFrom: CX + perfHw + perfJetLen,
          title: `Zone ${zGroup.code}: ${primary.zone}`,
          sub: `${primary.fromFt.toLocaleString()}'–${primary.toFt.toLocaleString()}' · ${primary.intervalFt}'${statusSuffix}`,
          colorHex: pal.primaryHex,
        });
        return;
      }

      const allSameStatus = sortedGroup.every((p) => p.status === primary.status);
      const zoneName = (primary.zone || zGroup.code).trim();
      const anchors = sortedGroup.map((p) => {
        const pHw = getBoreHwAtDepth((p.fromFt + p.toFt) / 2);
        const pJetLen = Math.max(15, Math.min(26, pHw * 0.78));
        return {
          xFrom: CX + pHw + pJetLen,
          trueY: depthToY((p.fromFt + p.toFt) / 2),
          colorHex: getPerfStatusPalette(p.status).primaryHex,
        };
      });
      const avgY = anchors.reduce((acc, a) => acc + a.trueY, 0) / anchors.length;

      // Build compact wrapped interval lines underneath the single zone name (2 intervals per line, no Σ clutter)
      const intervalTokens = sortedGroup.map((p) => {
        const stTag = allSameStatus ? '' : ` [${getPerfStatusPalette(p.status).badgeText}]`;
        return `${p.fromFt.toLocaleString()}'–${p.toFt.toLocaleString()}'${stTag}`;
      });
      const subLines: string[] = [];
      for (let i = 0; i < intervalTokens.length; i += 2) {
        subLines.push(intervalTokens.slice(i, i + 2).join(', '));
      }

      items.push({
        id: `c-perfgrp-${gIdx}-${zoneName.toLowerCase().replace(/[^a-z0-9_-]/g, '_')}`,
        hoverKey: primary.id,
        category: 'perf',
        rawY: avgY,
        xFrom: anchors[0].xFrom,
        title: allSameStatus && !pal.isIsolated ? `${zoneName} (${pal.badgeText})` : zoneName,
        sub: subLines.join(' · '),
        subLines,
        extraAnchors: anchors,
        colorHex: pal.primaryHex,
      });
    });

    // Downhole Barriers & Plugs (parent hole only — ST-1 plugs render directly on the curved sidetrack leg)
    parentBarriers.forEach((bar) => {
      const barAnchorDepth =
        bar.kind === 'cement_plug' && bar.bottomDepthFt > bar.topDepthFt
          ? (bar.topDepthFt + bar.bottomDepthFt) / 2
          : bar.topDepthFt;
      const barHw = getBoreHwAtDepth(barAnchorDepth);
      const barVis = getBarrierVisualLayout(bar);
      items.push({
        id: `c-${bar.id}`,
        hoverKey: bar.id,
        category: 'barrier',
        rawY: barVis.visY,
        xFrom: CX + (bar.kind === 'tubing_plug' ? Math.min(barHw, 8) : barHw),
        title: bar.label,
        sub:
          bar.kind === 'cement_plug' && bar.bottomDepthFt > bar.topDepthFt
            ? `${bar.topDepthFt.toLocaleString()}'–${bar.bottomDepthFt.toLocaleString()}' MD (${bar.lengthFt}')`
            : `@ ${bar.topDepthFt.toLocaleString()}' MD${bar.cementCapFt ? ` + ${bar.cementCapFt}' cmt` : ''}`,
        colorHex: bar.colorHex,
      });
    });

    // Sidetrack (ST) Callouts — unified inside deterministic anti-collision solver so T.O.W, Whipstock,
    // ST Casings/Liners (with TOL), ST Perfs, ST Barriers & ST TD NEVER collide!
    if (activeSidetrack && stGeom) {
      const csgTag = stGeom.parentCsgAtWinSize ? `${stGeom.parentCsgAtWinSize} · ` : '';
      const kickSub =
        activeSidetrack.method === 'open_hole_sidetrack'
          ? `${csgTag}Open-Hole Kick-Off Cement Plug`
          : activeSidetrack.method === 'section_mill'
          ? `${csgTag}Section Mill ${Math.round(stGeom.winTopMd).toLocaleString()}'–${Math.round(stGeom.winBotMd).toLocaleString()}' + KOP Plug`
          : `${csgTag}Whipstock @ ${Math.round(stGeom.whipMd).toLocaleString()}' MD`;
      items.push({
        id: 'c-st-window',
        hoverKey: 'st-window',
        category: 'casing',
        rawY: stGeom.winTopY,
        xFrom: CX + stGeom.stWinHw + 4,
        title: `T.O.W @ ${Math.round(stGeom.winTopMd).toLocaleString()}' MD (${stGeom.stLabel})`,
        sub: kickSub,
        colorHex: '0F766E',
      });

      stGeom.stSortedCasings.forEach((csg, idx) => {
        const hw = stGeom.stCasingHws[idx];
        const cTopMd = csg.isLiner ? csg.topDepthFt ?? stGeom.winTopMd : 0;
        if (csg.isLiner && cTopMd < stGeom.winTopMd) {
          const lapParentHw = getParentBoreHwAtDepth(cTopMd);
          items.push({
            id: `c-st-tol-${csg.id}`,
            hoverKey: csg.id,
            category: 'casing',
            rawY: Math.max(TOP_Y + 6, depthToY(cTopMd)),
            xFrom: CX + (isActiveStraightSt ? lapParentHw + 2 : hw + 3),
            title: `[${stGeom.stLabel}] ${csg.size} Liner TOL @ ${Math.round(cTopMd).toLocaleString()}'`,
            sub: `${Math.round(stGeom.winTopMd - cTopMd).toLocaleString()}' lap · Liner Hanger`,
            colorHex: csg.colorHex,
          });
        }
        const shoePt = stGeom.sampleStPtAtMd(csg.shoeDepthFt);
        items.push({
          id: `c-st-csg-${csg.id}`,
          hoverKey: csg.id,
          category: 'casing',
          rawY: isActiveStraightSt ? Math.max(TOP_Y + 18, depthToY(csg.shoeDepthFt)) : shoePt.sy,
          xFrom: (isActiveStraightSt ? CX : shoePt.sx) + hw + (isActiveStraightSt ? 8 : 4),
          title: `[${stGeom.stLabel}] ${csg.size} ${csg.isLiner ? 'Liner ' : ''}Shoe @ ${Math.round(csg.shoeDepthFt).toLocaleString()}'`,
          sub: `${csg.weightPpf}# ${csg.grade}${csg.driftIdIn ? ` · Drift ${csg.driftIdIn}"` : ''}`,
          colorHex: csg.colorHex,
        });
      });

      // ST Perforations anchored cleanly to active ST-1 centerline (or curved ST branch)
      const stPerfsForCallout = computed.perforations.filter((p) =>
        isItemOnSidetrack(p.branch, activeSidetrack)
      );
      stPerfsForCallout.forEach((perf) => {
        const midMd = (perf.fromFt + perf.toFt) / 2;
        const pt = stGeom.sampleStPtAtMd(midMd);
        const pfHw = stGeom.getStHwAtMd(midMd);
        const jetLen = isActiveStraightSt
          ? Math.max(15, Math.min(26, pfHw * 0.78))
          : Math.max(9, Math.min(13, pfHw * 0.95));
        const pal = getPerfStatusPalette(perf.status);
        items.push({
          id: `c-${perf.id}`,
          hoverKey: perf.id,
          category: 'perf',
          rawY: isActiveStraightSt ? depthToY(midMd) : pt.sy,
          xFrom: (isActiveStraightSt ? CX : pt.sx) + pfHw + jetLen + 2,
          title: `[${stGeom.stLabel}] Zone ${perf.code}: ${perf.zone}`,
          sub: `${perf.fromFt.toLocaleString()}'–${perf.toFt.toLocaleString()}' · ${perf.intervalFt}' (${pal.badgeText})`,
          colorHex: pal.primaryHex,
        });
      });

      // ST Barriers anchored cleanly to active ST-1 centerline (or curved ST branch)
      const stBarsForCallout = computed.barriers.filter((b) =>
        isItemOnSidetrack(b.branch, activeSidetrack)
      );
      stBarsForCallout.forEach((bar) => {
        const midMd =
          bar.kind === 'cement_plug' && bar.bottomDepthFt > bar.topDepthFt
            ? (bar.topDepthFt + bar.bottomDepthFt) / 2
            : bar.topDepthFt;
        const pt = stGeom.sampleStPtAtMd(midMd);
        const bHw = stGeom.getStHwAtMd(midMd);
        items.push({
          id: `c-${bar.id}`,
          hoverKey: bar.id,
          category: 'barrier',
          rawY: isActiveStraightSt ? depthToY(midMd) : pt.sy,
          xFrom: (isActiveStraightSt ? CX : pt.sx) + bHw + 2,
          title: `[${stGeom.stLabel}] ${bar.label}`,
          sub:
            bar.kind === 'cement_plug' && bar.bottomDepthFt > bar.topDepthFt
              ? `${bar.topDepthFt.toLocaleString()}'–${bar.bottomDepthFt.toLocaleString()}' MD`
              : `@ ${bar.topDepthFt.toLocaleString()}' MD${bar.cementCapFt ? ` + ${bar.cementCapFt}' cmt` : ''}`,
          colorHex: bar.colorHex,
        });
      });

      if (isActiveStraightSt || stGeom.stTdPt) {
        items.push({
          id: 'c-st-td',
          hoverKey: 'st-td',
          category: 'casing',
          rawY: isActiveStraightSt ? stGeom.stTdY : stGeom.stTdPt!.sy,
          xFrom: isActiveStraightSt
            ? CX + stGeom.stTdCapHw + 6
            : stGeom.stTdPt!.sx + stGeom.openHw + 4,
          title: `${stGeom.stLabel} TD @ ${Math.round(stGeom.stTdMd).toLocaleString()}' MD`,
          sub: `${activeSidetrack.openHoleSizeIn || `${stGeom.stOhDiaIn.toFixed(2)}"`} OH`,
          colorHex: '0F766E',
        });
      }
    }

    // TD (Parent Hole — omitted from right-side callouts in Active-Straight ST mode since it lives on the Left Stub!)
    if (!isActiveStraightSt) {
      const deepestOhHw =
        openHoleGeoms.length > 0
          ? openHoleGeoms[openHoleGeoms.length - 1].ohHw
          : prodHw;
      const displayTdTvdFt = Math.round(
        computed.header.tdTvdFt > 0 ? computed.header.tdTvdFt : trajectory.tdTvdFt
      );
      items.push({
        id: 'c-td',
        hoverKey: 'td',
        category: 'casing',
        rawY: depthToY(computed.header.tdMdFt),
        xFrom: CX + Math.max(prodHw, deepestOhHw) + 6,
        title: `TD @ ${computed.header.tdMdFt.toLocaleString()}' MD`,
        sub: computed.header.targetFormation?.trim()
          ? `${displayTdTvdFt.toLocaleString()}' TVD · ${computed.header.targetFormation.trim()}`
          : `${displayTdTvdFt.toLocaleString()}' TVD`,
        colorHex: '0F172A',
      });
    }

    const minGap = Math.min(54, Math.max(36, plotH / Math.max(10, items.length + 1)));
    const resolvedY = resolveCalloutYPositions(
      items.map((it) => ({ id: it.id, rawY: it.rawY })),
      TOP_Y - 6,
      bottomY + 6,
      minGap
    );

    // Give extra breathing room below any multi-line grouped perforation callout
    const orderedForPad = items
      .map((it) => ({
        id: it.id,
        y: resolvedY.get(it.id) ?? it.rawY,
        extraH: it.subLines && it.subLines.length > 1 ? (it.subLines.length - 1) * 12.2 : 0,
      }))
      .sort((a, b) => a.y - b.y);
    for (let i = 1; i < orderedForPad.length; i++) {
      const neededGap = minGap + orderedForPad[i - 1].extraH;
      if (orderedForPad[i].y < orderedForPad[i - 1].y + neededGap) {
        orderedForPad[i].y = orderedForPad[i - 1].y + neededGap;
      }
    }
    if (
      orderedForPad.length > 0 &&
      orderedForPad[orderedForPad.length - 1].y + orderedForPad[orderedForPad.length - 1].extraH > bottomY + 6
    ) {
      orderedForPad[orderedForPad.length - 1].y =
        bottomY + 6 - orderedForPad[orderedForPad.length - 1].extraH;
      for (let i = orderedForPad.length - 2; i >= 0; i--) {
        const neededGap = minGap + orderedForPad[i].extraH;
        if (orderedForPad[i].y > orderedForPad[i + 1].y - neededGap) {
          orderedForPad[i].y = orderedForPad[i + 1].y - neededGap;
        }
      }
    }
    const finalYMap = new Map(orderedForPad.map((o) => [o.id, o.y]));

    const overrides = computed.calloutOverrides ?? {};
    return items.map((it) => {
      const ov = overrides[it.id];
      const customTitle = ov?.title?.trim();
      const customSub = ov?.sub?.trim();
      const lines = customSub
        ? customSub.split(/\n| · (?=\d)/).map((s) => s.trim()).filter(Boolean)
        : it.subLines && it.subLines.length > 0
        ? it.subLines
        : [it.sub];
      return {
        ...it,
        defaultTitle: it.title,
        defaultSub: it.sub,
        title: customTitle || it.title,
        sub: customSub || it.sub,
        renderSubLines: lines,
        hasOverride: Boolean(customTitle || customSub),
        trueY: it.rawY,
        labelY: finalYMap.get(it.id) ?? resolvedY.get(it.id) ?? it.rawY,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [computed, activeSidetrack, isActiveStraightSt, CX, stGeom, routeCompletionToSt, sortedCasings, casingHalfWidths, stringLayout, maxDepthFt, prodHw, plotH, bottomY, trajectory.tdTvdFt]);

  const depthTicks = useMemo(() => {
    const step = maxDepthFt <= 4500 ? 500 : 1000;
    const ticks: number[] = [];
    for (let d = 0; d <= maxDepthFt; d += step) ticks.push(d);
    return ticks;
  }, [maxDepthFt]);

  const handleStartNewWell = () => {
    setModel(createBlankCompletionModel());
    setCurrentFilePath(null);
    setCurrentFileName(null);
    setLastExport(null);
    setSketchMode('vertical');
    setShowEditor(true);
    setInternalRequestedStep({ tab: 'survey', nonce: Date.now() });
    onActiveStepChange?.('survey');
    setSaveToast('Started a new blank well — follow Steps 1 to 4 (Survey → Casing → String → Pump)');
    window.setTimeout(() => setSaveToast(null), 3500);
  };

  const handleSaveCurrentWell = async () => {
    const wellLabel = model.header.well?.trim() || 'Untitled Well';
    const next = saveWellToStorage(model);
    setSavedWells(next);
    if (!isLocalOnlyMode && cloudUser) {
      setSyncBusy(true);
      try {
        await saveWellToCloud(model, computed);
        setSaveToast(`Synced ${wellLabel} to Cloud`);
      } catch (err) {
        console.error('Cloud well save failed:', err);
        setSaveToast(`Saved ${wellLabel} locally (cloud offline)`);
      } finally {
        setSyncBusy(false);
      }
    } else {
      setSaveToast(`Saved ${wellLabel} locally`);
    }
    window.setTimeout(() => setSaveToast(null), 2800);
  };

  const handleSaveAndViewSketch = async () => {
    await handleSaveCurrentWell();
    window.requestAnimationFrame(() => {
      sketchStageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const handleSaveCalloutOverride = () => {
    if (!editingCallout) return;
    const nextTitle = editingCallout.titleDraft.trim();
    const nextSub = editingCallout.subDraft.trim();
    const isDefault =
      (!nextTitle || nextTitle === editingCallout.defaultTitle) &&
      (!nextSub || nextSub === editingCallout.defaultSub);
    setModel((prev) => {
      const nextMap = { ...(prev.calloutOverrides ?? {}) };
      if (isDefault) {
        delete nextMap[editingCallout.id];
      } else {
        nextMap[editingCallout.id] = {
          title: nextTitle && nextTitle !== editingCallout.defaultTitle ? nextTitle : undefined,
          sub: nextSub && nextSub !== editingCallout.defaultSub ? nextSub : undefined,
        };
      }
      return { ...prev, calloutOverrides: nextMap };
    });
    setEditingCallout(null);
    setSaveToast('Sketch label updated');
    window.setTimeout(() => setSaveToast(null), 2200);
  };

  const handleResetCalloutOverride = (id: string) => {
    setModel((prev) => {
      const nextMap = { ...(prev.calloutOverrides ?? {}) };
      delete nextMap[id];
      return { ...prev, calloutOverrides: nextMap };
    });
    setEditingCallout(null);
    setSaveToast('Label reset to auto');
    window.setTimeout(() => setSaveToast(null), 2000);
  };

  const handleGoogleSignIn = async () => {
    try {
      await signInWithGoogle();
      setSaveToast('Cloud Sync connected');
      window.setTimeout(() => setSaveToast(null), 2400);
    } catch (err) {
      console.error('Google Sign-In failed:', err);
      setSaveToast('Sign-in cancelled');
      window.setTimeout(() => setSaveToast(null), 2400);
    }
  };

  const handleGoogleSignOut = async () => {
    await signOutUser();
    setSaveToast('Signed out · Local offline mode');
    window.setTimeout(() => setSaveToast(null), 2400);
  };

  const handleApplyCatalogTubing = (spec: StandardTubingSpec) => {
    const computedDrift = spec.driftIdIn ?? getApiTubingDriftId(spec.size, spec.minId);
    setModel((prev) => ({
      ...prev,
      tubing: prev.tubing.map((row) =>
        row.kind === 'tubing'
          ? {
              ...row,
              description: spec.description,
              minId: spec.minId,
              maxOd: spec.maxOd,
              driftId: computedDrift,
            }
          : row
      ),
    }));
    setSaveToast(`Applied ${spec.label} · Drift ID ${computedDrift}"`);
    window.setTimeout(() => setSaveToast(null), 2800);
  };

  const handleApplyCatalogCasing = (spec: StandardCasingSpec) => {
    setModel((prev) => {
      const last = prev.casings[prev.casings.length - 1];
      return {
        ...prev,
        casings: [
          ...prev.casings,
          {
            id: `csg-${Date.now()}`,
            size: spec.size,
            weightPpf: spec.weightPpf,
            grade: spec.grade,
            shoeDepthFt: last ? last.shoeDepthFt + 800 : 5000,
            top: 'Surface',
            isLiner: false,
            topDepthFt: 0,
            driftIdIn: spec.driftIdIn,
            sectionLabel: spec.defaultSectionLabel,
            colorHex: spec.defaultColorHex,
          },
        ],
      };
    });
    setSaveToast(`Added ${spec.size} ${spec.weightPpf}# ${spec.grade} casing`);
    window.setTimeout(() => setSaveToast(null), 2400);
  };

  const handleApplyCatalogHanger = (spec: StandardHangerSpec) => {
    const computedDrift = getApiTubingDriftId(spec.tubingSize ?? spec.description, spec.minId);
    setModel((prev) => {
      const hasHanger = prev.tubing.some((t) => t.kind === 'hanger');
      if (hasHanger) {
        return {
          ...prev,
          tubing: prev.tubing.map((row) =>
            row.kind === 'hanger'
              ? {
                  ...row,
                  description: spec.description,
                  minId: spec.minId,
                  maxOd: spec.maxOd,
                  driftId: computedDrift,
                  hangerType: spec.hangerType,
                }
              : row
          ),
        };
      }
      const newHanger = {
        id: `tbg-hanger-${Date.now()}`,
        itemNo: '1',
        joints: '1',
        description: spec.description,
        minId: spec.minId,
        maxOd: spec.maxOd,
        driftId: computedDrift,
        lengthFt: 1,
        kind: 'hanger' as const,
        colorHex: '475569',
        hangerType: spec.hangerType,
      };
      if (prev.tubing.length === 0) {
        return { ...prev, tubing: renumberTubingRows([newHanger]) };
      }
      if (prev.tubing[0].kind === 'datum') {
        return {
          ...prev,
          tubing: renumberTubingRows([prev.tubing[0], newHanger, ...prev.tubing.slice(1)]),
        };
      }
      return {
        ...prev,
        tubing: renumberTubingRows([newHanger, ...prev.tubing]),
      };
    });
    setSaveToast(`Updated Hanger → ${spec.code}`);
    window.setTimeout(() => setSaveToast(null), 2400);
  };

  const handleApplyCatalogPacker = (spec: StandardPackerSpec) => {
    setModel((prev) => {
      const nextRows = [
        ...prev.tubing,
        {
          id: `tbg-packer-${Date.now()}`,
          itemNo: String(prev.tubing.length),
          joints: '1',
          description: spec.description,
          minId: spec.minId,
          driftId: spec.driftIdIn,
          maxOd: spec.maxOd,
          lengthFt: spec.lengthFt,
          kind: 'packer' as const,
          colorHex:
            spec.packerProfile === 'esp_bypass'
              ? '0369A1'
              : spec.vendor === 'Giant Oil Tools'
              ? '0F766E'
              : '1E293B',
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
          diffPressurePsi: spec.diffPressurePsi,
          maxTempF: spec.maxTempF,
        },
      ];
      let num = 1;
      return {
        ...prev,
        tubing: nextRows.map((r) =>
          r.kind === 'datum' ? { ...r, itemNo: '—' } : { ...r, itemNo: String(num++) }
        ),
      };
    });
    const vendorTag = spec.vendor && spec.vendor !== 'API 11D1 Standard' ? `${spec.vendor} · ` : '';
    setSaveToast(`Inserted ${vendorTag}${spec.code} · Drift ${spec.driftIdIn}"`);
    window.setTimeout(() => setSaveToast(null), 3200);
  };

  const handleApplyCatalogToolSpec = (spec: StandardCompletionToolSpec) => {
    const eq = EQUIPMENT_LIBRARY.find((e) => e.kind === spec.kind);
    const driftId =
      spec.driftIdIn ??
      resolveToolDriftIdIn({
        kind: spec.kind,
        description: spec.description,
        minId: spec.minId,
        maxOd: spec.maxOd,
        toolCode: spec.id.toUpperCase(),
      });
    setModel((prev) => {
      const nextRows = [
        ...prev.tubing,
        {
          id: `tbg-${spec.kind}-${Date.now()}`,
          itemNo: String(prev.tubing.length),
          joints: '1',
          description: spec.description,
          minId: spec.minId,
          driftId,
          maxOd: spec.maxOd,
          lengthFt: spec.lengthFt,
          kind: spec.kind,
          colorHex: spec.vendor === 'Giant Oil Tools' ? '0F766E' : eq?.defaultColorHex ?? '475569',
          valveState: spec.valveState ?? eq?.defaultValveState,
          vendor: spec.vendor,
          toolCode: spec.id.toUpperCase(),
          setMethod: spec.setMethod,
          releaseMethod: spec.releaseMethod,
        },
      ];
      let num = 1;
      return {
        ...prev,
        tubing: nextRows.map((r) =>
          r.kind === 'datum' ? { ...r, itemNo: '—' } : { ...r, itemNo: String(num++) }
        ),
      };
    });
    const driftLabel = driftId && driftId !== '—' ? ` · Drift ${driftId}"` : '';
    setSaveToast(`Inserted ${spec.apiSpec} · ${spec.description.slice(0, 26)}${driftLabel}`);
    window.setTimeout(() => setSaveToast(null), 2800);
  };

  const handleApplyCatalogLiftKind = (kind: TubingComponentKind) => {
    const sized = buildSizedEquipmentFromCatalog(kind, '3-1/2"', 'L-80');
    const driftId = resolveToolDriftIdIn({
      kind,
      description: sized.description,
      minId: sized.minId,
      maxOd: sized.maxOd,
    });
    setModel((prev) => {
      const nextRows = [
        ...prev.tubing,
        {
          id: `tbg-${kind}-${Date.now()}`,
          itemNo: String(prev.tubing.length),
          joints: sized.joints,
          description: sized.description,
          minId: sized.minId,
          driftId,
          maxOd: sized.maxOd,
          lengthFt: sized.lengthFt,
          kind,
          colorHex: sized.colorHex,
          valveState: sized.valveState,
        },
      ];
      let num = 1;
      return {
        ...prev,
        tubing: nextRows.map((r) =>
          r.kind === 'datum' ? { ...r, itemNo: '—' } : { ...r, itemNo: String(num++) }
        ),
      };
    });
    const driftLabel = driftId && driftId !== '—' ? ` · Drift ${driftId}"` : '';
    setSaveToast(`Inserted ${sized.description.slice(0, 28)}${driftLabel}`);
    window.setTimeout(() => setSaveToast(null), 2600);
  };

  const handleExportJson = () => {
    const safeWell = (model.header.well || 'Well').replace(/[^A-Za-z0-9_-]/g, '_');
    const payload = {
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      ...model,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Well_${safeWell}.wbs.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    showToast(`Exported Well_${safeWell}.wbs.json to share`, 2600);
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_DROPPED_FILE_BYTES) {
      showToast('File exceeds the 20 MB limit', 3000);
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      loadProjectFileContent(String(reader.result ?? ''), {
        filePath: null,
        fileName: file.name,
      });
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const getActiveSvg = (): SVGSVGElement | null =>
    sketchMode === 'deviated' ? deviatedSvgRef.current : svgRef.current;

  const notifyExport = (label: string, filename: string, url: string) => {
    if (lastExportUrlRef.current && lastExportUrlRef.current !== url) {
      URL.revokeObjectURL(lastExportUrlRef.current);
    }
    lastExportUrlRef.current = url;
    setLastExport({ label, filename, url });
    showToast(`${label} ready`, 2800);
  };

  const handleDownloadEditableHtml = async () => {
    setBusyExport('html');
    try {
      const url = await exportStandaloneEditableHtml(model);
      const rawWell = (computed.header.well || '').trim() || 'Untitled';
      const safeWell = rawWell.replace(/[^A-Za-z0-9_-]+/g, '_') || 'Well';
      notifyExport(
        'Offline Editable HTML',
        `Well_${safeWell}_WellCraft_Offline.html`,
        url
      );
    } catch (err) {
      if (!(err instanceof StandaloneExportUnavailableError)) {
        console.error('Editable HTML export failed:', err);
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Offline Editable HTML export failed';
      showToast(message, 5200);
    } finally {
      window.setTimeout(() => setBusyExport(null), 500);
    }
  };

  const handleDownloadExcel = async () => {
    setShowExportMenu(false);
    setBusyExport('excel');
    try {
      const url = await exportWellboreSketchExcel(computed, logoDataUrl, trajectory);
      const safeWell =
        (computed.header.well?.trim() || 'Untitled').replace(/[^A-Za-z0-9_-]+/g, '_') || 'Well';
      notifyExport('Excel Live Editable (.xlsx)', `Well_${safeWell}_Classic_Editable_Wellbore.xlsx`, url);
    } catch (err) {
      console.error('Excel export failed:', err);
      showToast('Excel export failed — retry', 3000);
    } finally {
      setBusyExport(null);
    }
  };

  const handleDownloadExcelHd = async () => {
    setShowExportMenu(false);
    setBusyExport('excel');
    try {
      let exactVerticalSketchPng: { bytes: Uint8Array; width: number; height: number } | undefined;
      let exactDeviatedSketchPng: { bytes: Uint8Array; width: number; height: number } | undefined;

      if (svgRef.current) {
        exactVerticalSketchPng = await renderSvgRegionToPngBytes(
          svgRef.current,
          {
            x: 25,
            y: 184,
            width: 415,
            height: Math.max(400, footerLineY - 184),
          },
          4
        );
      }
      if (deviatedSvgRef.current) {
        const devImg = await renderSvgElementToImage(deviatedSvgRef.current, 3, 'image/png');
        exactDeviatedSketchPng = {
          bytes: devImg.bytes,
          width: devImg.width,
          height: devImg.height,
        };
      }

      const url = await exportWellboreSketchExcel(computed, logoDataUrl, trajectory, {
        exactVerticalSketchPng,
        exactDeviatedSketchPng,
      });
      const safeWell =
        (computed.header.well?.trim() || 'Untitled').replace(/[^A-Za-z0-9_-]+/g, '_') || 'Well';
      const modeTag = sketchMode === 'deviated_a4' ? 'Deviated_1to1' : 'Exact_1to1';
      notifyExport(
        'Excel — Exact 1:1 Sketch (.xlsx)',
        `Well_${safeWell}_${modeTag}_Wellbore.xlsx`,
        url
      );
    } catch (err) {
      console.error('Excel HD export failed:', err);
      showToast('Excel HD export failed — retry', 3000);
    } finally {
      setBusyExport(null);
    }
  };

  const handleDownloadPdf = async () => {
    setShowExportMenu(false);
    setBusyExport('pdf');
    try {
      const url = await exportWellborePdf(
        computed,
        trajectory,
        getActiveSvg(),
        logoDataUrl,
        sketchMode
      );
      const safeWell =
        (computed.header.well?.trim() || 'Untitled').replace(/[^A-Za-z0-9_-]+/g, '_') || 'Well';
      notifyExport('PDF Report (.pdf)', `Well_${safeWell}_Engineering_Report.pdf`, url);
    } catch (err) {
      console.error('PDF export failed:', err);
      setSaveToast('PDF export failed — retry');
      window.setTimeout(() => setSaveToast(null), 3000);
    } finally {
      setBusyExport(null);
    }
  };

  const handleDownloadWord = async () => {
    setShowExportMenu(false);
    setBusyExport('word');
    try {
      const url = await exportWellboreWordDocx(
        computed,
        trajectory,
        getActiveSvg(),
        logoDataUrl,
        sketchMode
      );
      const safeWell =
        (computed.header.well?.trim() || 'Untitled').replace(/[^A-Za-z0-9_-]+/g, '_') || 'Well';
      notifyExport('Word Report (.docx)', `Well_${safeWell}_Completion_Report.docx`, url);
    } catch (err) {
      console.error('Word export failed:', err);
      setSaveToast('Word export failed — retry');
      window.setTimeout(() => setSaveToast(null), 3000);
    } finally {
      setBusyExport(null);
    }
  };

  const handleDownloadImageFormat = async (format: 'png' | 'jpg' | 'svg') => {
    const svg = getActiveSvg();
    if (!svg) return;
    setShowExportMenu(false);
    setBusyExport('image');
    try {
      const viewLabel =
        sketchMode === 'deviated'
          ? 'Deviated_Full_Profile'
          : sketchMode === 'deviated_a4'
          ? 'Deviated_A4_1to1'
          : 'Vertical_Sketch';
      const safeWell =
        (computed.header.well?.trim() || 'Untitled').replace(/[^A-Za-z0-9_-]+/g, '_') || 'Well';
      const url = await exportWellboreImage(svg, safeWell, viewLabel, format);
      const ext = format === 'svg' ? 'svg' : `300DPI.${format}`;
      notifyExport(
        format === 'svg' ? 'Vector SVG' : `${format.toUpperCase()} 300 DPI`,
        `Well_${safeWell}_${viewLabel}_${ext}`,
        url
      );
    } catch (err) {
      console.error('Image export failed:', err);
    } finally {
      setBusyExport(null);
    }
  };

  const prodShoeY = depthToY(computed.prodCasing?.shoeDepthFt ?? 0);
  const tdY = depthToY(computed.header.tdMdFt);
  const hasSrp = Boolean(computed.srpRow || computed.pumpSpecsSrp);
  const hasPcp = Boolean(computed.pcpRow);
  const sssvRow = computed.tubing.find((t) => t.kind === 'sssv') ?? null;

  return (
    <div className="space-y-5 relative">
      {/* Subtle Drag-and-Drop Overlay for .wellcraft / .json Project Files */}
      {isDraggingProjectFile && (
        <div className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center bg-slate-950/45 backdrop-blur-[2px]">
          <div className="bg-white dark:bg-[#111622] border-2 border-dashed border-teal-500 rounded-xl shadow-2xl px-8 py-6 text-center max-w-sm">
            <FolderOpen className="w-9 h-9 text-teal-600 dark:text-teal-400 mx-auto mb-2.5" />
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Drop WellCraft Project to Open
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Supports <span className="font-mono font-semibold text-teal-700 dark:text-teal-300">.wellcraft</span> and legacy <span className="font-mono">.json</span> files
            </div>
          </div>
        </div>
      )}

      {/* Offscreen crisp official El Hamra Oil crest for default PNG/Excel/PDF/Word embedding */}
      <div className="sr-only" aria-hidden="true">
        <ElHamraLogoSvg
          variant={logoVariant}
          svgRef={logoSourceRef}
          idPrefix="eho-sketch-src"
          className="w-[400px] h-[460px]"
        />
      </div>

      {/* Consolidated Single-Row Workspace Action Bar */}
      <div className="print:hidden bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 max-w-[1260px] mx-auto">
        <input
          ref={jsonInputRef}
          type="file"
          accept=".wellcraft,.json,.wbs.json"
          onChange={handleImportJson}
          className="hidden"
        />

        {/* Left: Active Well Switcher + Undo/Redo + Subtle Tool Toggles */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Active Well Switcher Dropdown */}
          <div ref={wellMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setShowExportMenu(false);
                setShowSavedMenu((v) => !v);
              }}
              aria-expanded={showSavedMenu}
              aria-haspopup="menu"
              className="inline-flex items-center gap-2 px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              {!isLocalOnlyMode &&
                (cloudUser ? (
                  <Cloud className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                ) : (
                  <CloudOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                ))}
              <span className="font-mono font-semibold max-w-[140px] truncate">
                {model.header.well?.trim() || 'Untitled Well'}
              </span>
              <span className="hidden md:inline text-[11px] text-slate-400 dark:text-slate-500">
                · {computed.activeLiftType}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>

            {showSavedMenu && (
              <div className="absolute left-0 top-10 z-40 w-80 bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl p-2 space-y-2 max-h-[26rem] overflow-y-auto">
                {/* Quick Well File Actions */}
                <div className="space-y-1.5 pb-2 border-b border-slate-200 dark:border-slate-800">
                  <div className="grid grid-cols-3 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        handleStartNewWell();
                        setShowSavedMenu(false);
                      }}
                      className="inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded-md bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3 h-3" />
                      <span>New Well</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowSavedMenu(false);
                        void handleOpenProjectFile();
                      }}
                      title="Open .wellcraft or .json file (Ctrl+O)"
                      className="inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                    >
                      <FolderOpen className="w-3 h-3 text-teal-700 dark:text-teal-400" />
                      <span>Open File</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowSavedMenu(false);
                        void handleSaveProjectFile(false);
                      }}
                      title="Save .wellcraft project file (Ctrl+S)"
                      className="inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                    >
                      <Save className="w-3 h-3 text-teal-700 dark:text-teal-400" />
                      <span>Save File</span>
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => void handleSaveCurrentWell()}
                      disabled={syncBusy}
                      className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 text-[10.5px] font-medium rounded border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap disabled:opacity-60"
                    >
                      <Save className="w-3 h-3" />
                      <span>{syncBusy ? 'Saving...' : 'Quick Save to Library'}</span>
                    </button>
                    {currentFileName && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowSavedMenu(false);
                          void handleSaveProjectFile(true);
                        }}
                        title="Save a copy to a new .wellcraft file (Ctrl+Shift+S)"
                        className="inline-flex items-center justify-center gap-1 px-2 py-1 text-[10.5px] font-medium rounded border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                      >
                        <span>Save As...</span>
                      </button>
                    )}
                  </div>
                  {currentFileName && (
                    <div
                      title={currentFilePath || currentFileName}
                      className="px-2 py-1 rounded bg-teal-50/70 dark:bg-teal-950/40 text-[10.5px] font-mono text-teal-800 dark:text-teal-300 truncate"
                    >
                      File: {currentFileName}
                    </div>
                  )}
                </div>

                {/* Cloud Sync Status & Cloud Wells (Hidden in Electron Desktop / Offline Standalone Mode) */}
                {!isLocalOnlyMode && (
                  <div>
                    <div className="px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 truncate">
                        {cloudUser ? (
                          <Cloud className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                        ) : (
                          <CloudOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        )}
                        <span className="truncate">
                          {cloudUser ? `Cloud Wells (${cloudWells.length})` : 'Cloud Sync'}
                        </span>
                      </span>
                      {cloudUser ? (
                        <button
                          type="button"
                          onClick={() => void handleGoogleSignOut()}
                          className="inline-flex items-center gap-1 text-[10.5px] font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer shrink-0"
                          title={`Signed in as ${cloudUser.email ?? cloudUser.displayName ?? 'Engineer'}`}
                        >
                          <span>Sign Out</span>
                          <LogOut className="w-3 h-3" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleGoogleSignIn()}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-semibold rounded bg-teal-700 hover:bg-teal-800 text-white cursor-pointer shrink-0"
                        >
                          <LogIn className="w-3 h-3" />
                          <span>Sign In</span>
                        </button>
                      )}
                    </div>
                    {!cloudUser ? (
                      <div className="px-2 py-2 text-[11px] text-slate-500 dark:text-slate-400">
                        Sign in with Google to sync saved wells &amp; custom API standards across devices.
                      </div>
                    ) : cloudWells.length === 0 ? (
                      <div className="px-2 py-2 text-[11px] text-slate-400">
                        No cloud wells saved yet. Click &ldquo;Save&rdquo; above.
                      </div>
                    ) : (
                      <div className="mt-1 space-y-0.5">
                        {cloudWells.map((rec) => (
                          <div
                            key={rec.id}
                            className="flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setModel({
                                  ...createBlankCompletionModel(),
                                  ...rec.model,
                                });
                                setCurrentFilePath(null);
                                setCurrentFileName(null);
                                setShowSavedMenu(false);
                              }}
                              className="text-left text-xs font-medium text-slate-800 dark:text-slate-200 truncate cursor-pointer flex-1"
                            >
                              {rec.name}
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteWellFromCloud(rec.id)}
                              className="text-slate-400 hover:text-red-600 cursor-pointer"
                              aria-label="Delete cloud well"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Local Saved Wells */}
                <div>
                  <div className="px-2 py-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                    Local Saved Wells ({savedWells.length})
                  </div>
                  {savedWells.length === 0 ? (
                    <div className="px-2 py-2 text-[11px] text-slate-400 text-center">
                      No local wells saved yet.
                    </div>
                  ) : (
                    <div className="mt-1 space-y-0.5">
                      {savedWells.map((rec) => (
                        <div
                          key={rec.id}
                          className="flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setModel(sanitizeCompletionModel(rec.model) ?? rec.model);
                              setCurrentFilePath(null);
                              setCurrentFileName(null);
                              setShowSavedMenu(false);
                            }}
                            className="text-left text-xs font-medium text-slate-800 dark:text-slate-200 truncate cursor-pointer flex-1"
                          >
                            {rec.name}
                          </button>
                          <button
                            type="button"
                            onClick={() => setSavedWells(deleteSavedWell(rec.id))}
                            className="text-slate-400 hover:text-red-600 cursor-pointer"
                            aria-label="Delete saved well"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <span aria-hidden="true" className="hidden sm:inline-block w-px h-5 bg-slate-200 dark:bg-slate-800 mx-0.5" />

          {/* Subtle Undo / Redo Icon Cluster */}
          <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <button
              type="button"
              onClick={handleUndo}
              disabled={!historyMeta.canUndo}
              title="Undo last change (Ctrl+Z)"
              aria-label="Undo"
              className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-l-md disabled:opacity-35 disabled:pointer-events-none cursor-pointer transition-colors"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={!historyMeta.canRedo}
              title="Redo change (Ctrl+Y)"
              aria-label="Redo"
              className="p-1.5 border-l border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-r-md disabled:opacity-35 disabled:pointer-events-none cursor-pointer transition-colors"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Native .wellcraft Project File Open & Save Controls */}
          <button
            type="button"
            onClick={() => void handleOpenProjectFile()}
            title="Open .wellcraft project file (Ctrl+O)"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <span className="hidden sm:inline">Open</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSaveProjectFile(false)}
            title={
              currentFileName
                ? `Save ${currentFileName} (Ctrl+S)`
                : 'Save .wellcraft project file (Ctrl+S)'
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
            <span className="hidden sm:inline">Save File</span>
          </button>

          {currentFileName && (
            <button
              type="button"
              onClick={() => void handleSaveProjectFile(true)}
              title="Save As a new .wellcraft file (Ctrl+Shift+S)"
              className="hidden lg:inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Save As...</span>
            </button>
          )}

          {/* Subtle Utility Panel Toggles */}
          <button
            type="button"
            onClick={() => setShowApiCatalog((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showApiCatalog
                ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 ring-1 ring-inset ring-teal-600/30'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            <span>API Catalog</span>
          </button>

          <button
            type="button"
            onClick={() => setShowManual((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showManual
                ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 ring-1 ring-inset ring-teal-600/30'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Manual</span>
          </button>

          <button
            type="button"
            onClick={() => setShowEditor((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showEditor
                ? 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
            }`}
          >
            <PencilLine className="w-3.5 h-3.5" />
            <span>{showEditor ? 'Hide Editor' : 'Show Editor'}</span>
          </button>
        </div>

        {/* Right: Status Toast / Last Export Link + Single Crisp Export Dropdown */}
        <div className="flex items-center gap-2.5">
          {saveToast && (
            <span
              title={saveToast}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 truncate max-w-[380px]"
            >
              {saveToast}
            </span>
          )}
          {lastExport && !saveToast && (
            <a
              href={lastExport.url}
              download={lastExport.filename}
              className="text-xs text-teal-700 dark:text-teal-400 hover:underline font-medium truncate max-w-[220px]"
            >
              Download {lastExport.filename}
            </a>
          )}

          {/* Unified Primary Export Dropdown */}
          <div ref={exportMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setShowSavedMenu(false);
                setShowExportMenu((v) => !v);
              }}
              disabled={busyExport !== null}
              aria-expanded={showExportMenu}
              aria-haspopup="menu"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {busyExport ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>
                {busyExport === 'excel'
                  ? 'Building Excel...'
                  : busyExport === 'pdf'
                  ? 'Building PDF...'
                  : busyExport === 'word'
                  ? 'Building Word...'
                  : busyExport === 'html'
                  ? 'Saving HTML...'
                  : busyExport === 'image'
                  ? 'Rendering...'
                  : 'Export'}
              </span>
              <ChevronDown className="w-3.5 h-3.5 opacity-80" />
            </button>

            {showExportMenu && (
              <div className="absolute right-0 top-10 z-40 w-72 bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl p-1.5 space-y-1">
                {/* Group 1: Excel */}
                <div className="px-2.5 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Excel Workbooks
                </div>
                <button
                  type="button"
                  onClick={handleDownloadExcelHd}
                  className="w-full text-left flex items-start gap-2.5 px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4 text-teal-700 dark:text-teal-400 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Excel — Exact 1:1 Sketch (Recommended)
                    </div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                      Identical to app sketch (400-DPI) + editable tables
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadExcel}
                  className="w-full text-left flex items-start gap-2.5 px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 text-teal-700 dark:text-teal-400 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Excel (Live Editable Chart)
                    </div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                      Formula-linked chart &amp; mouse-editable labels
                    </div>
                  </div>
                </button>

                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                {/* Group 2: Engineering Reports & Offline */}
                <div className="px-2.5 pt-0.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Reports &amp; Offline Platform
                </div>
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  className="w-full text-left flex items-center gap-2.5 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                  <span>PDF Report (.pdf)</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadWord}
                  className="w-full text-left flex items-center gap-2.5 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                  <span>Word (.docx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowExportMenu(false);
                    void handleDownloadEditableHtml();
                  }}
                  className="w-full text-left flex items-center gap-2.5 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                  <span>Offline Editable HTML</span>
                </button>

                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                {/* Group 3: Image & Print */}
                <div className="px-2.5 pt-0.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Image / Print
                </div>
                <div className="grid grid-cols-2 gap-1 px-1">
                  <button
                    type="button"
                    onClick={() => handleDownloadImageFormat('png')}
                    className="flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>PNG 300 DPI</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadImageFormat('jpg')}
                    className="flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>JPG 300 DPI</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadImageFormat('svg')}
                    className="flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                  >
                    <FileCode2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>Vector SVG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      window.print();
                    }}
                    className="flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>Print A4</span>
                  </button>
                </div>

                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                {/* Group 4: Project Files & Share */}
                <div className="px-2.5 pt-0.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  WellCraft Project File
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowExportMenu(false);
                    void handleSaveProjectFile(false);
                  }}
                  className="w-full text-left flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Save className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                    <span>Save File (.wellcraft)</span>
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">Ctrl+S</span>
                </button>
                {currentFileName && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      void handleSaveProjectFile(true);
                    }}
                    className="w-full text-left flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Save className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                      <span>Save As (.wellcraft)...</span>
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">Ctrl+⇧+S</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowExportMenu(false);
                    void handleOpenProjectFile();
                  }}
                  className="w-full text-left flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <FolderOpen className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span>Open (.wellcraft)</span>
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">Ctrl+O</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowExportMenu(false);
                    handleExportJson();
                  }}
                  className="w-full text-left flex items-center gap-2.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>Export Legacy JSON (.json)</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Dynamic API Standards Database Browser */}
      {showApiCatalog && (
        <ApiStandardsBrowser
          customStandards={customStandards}
          isSignedIn={Boolean(cloudUser)}
          onApplyTubing={handleApplyCatalogTubing}
          onApplyCasing={handleApplyCatalogCasing}
          onApplyHanger={handleApplyCatalogHanger}
          onApplyPacker={handleApplyCatalogPacker}
          onApplyToolSpec={handleApplyCatalogToolSpec}
          onApplyLiftKind={handleApplyCatalogLiftKind}
          onSaveCustomStandard={async (input) => {
            await saveApiStandardToCloud(input);
            setSaveToast(`Saved ${input.code} to Cloud API DB`);
            window.setTimeout(() => setSaveToast(null), 2600);
          }}
          onDeleteCustomStandard={async (id) => {
            await deleteApiStandardFromCloud(id);
            setSaveToast('Removed custom standard');
            window.setTimeout(() => setSaveToast(null), 2200);
          }}
          onClose={() => setShowApiCatalog(false)}
        />
      )}

      {/* Bilingual Engineering Manual & Symbol Catalog */}
      {showManual && <CompletionManualCatalog />}

      {/* Live API 5CT / 5C3 Mechanical Integrity Verification Ribbon */}
      <EngineeringIntegrityPanel report={integrityReport} computed={computed} />

      {/* 4-Step Live Completion, Survey, Casing & Pump Editor */}
      {showEditor && (
        <CompletionLiveEditor
          model={model}
          computed={computed}
          trajectory={trajectory}
          onChange={setModel}
          onReset={handleStartNewWell}
          onSaveAndViewSketch={() => {
            setShowSketch(true);
            void handleSaveAndViewSketch();
          }}
          onSurveyApplied={(maxIncDeg) => {
            setShowSketch(true);
            if (maxIncDeg >= 1) {
              setSketchMode('deviated_a4');
              setSaveToast(`Deviation survey applied (${maxIncDeg.toFixed(1)}°) — Switched to Deviated A4 (1:1) view`);
            } else {
              setSketchMode('vertical');
              setSaveToast('Vertical survey applied & redrawn');
            }
            window.setTimeout(() => setSaveToast(null), 3400);
          }}
          onTabChange={onActiveStepChange}
          requestedTab={internalRequestedStep}
          saveFeedback={saveToast}
          selectedElement={selectedElement}
          customLogoUrl={customLogoUrl}
          onUploadLogo={(file) => void handleUploadCompanyLogo(file)}
          onResetLogo={handleResetCompanyLogo}
          onSaveDefaultCompany={handleSaveDefaultCompany}
        />
      )}

      {/* UNIFIED SKETCH CANVAS HEADER + ACTIVE VIEW */}
      <div ref={sketchStageRef} className="scroll-mt-4 max-w-[1260px] mx-auto space-y-2">
        {/* Unified Sketch Canvas Header Bar (Vertical A4 / Deviated A4 1:1 / Full Profile + Zoom + Show/Hide Sketch) */}
        <div className="print:hidden flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-lg text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* 3-Way Segmented View Toggle: Vertical A4 · Deviated A4 (1:1) · Full Profile */}
            <div
              className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200 dark:border-slate-700"
              role="tablist"
              aria-label="Schematic View Mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={sketchMode === 'vertical'}
                onClick={() => {
                  setSketchMode('vertical');
                  setShowSketch(true);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  sketchMode === 'vertical'
                    ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Vertical A4</span>
              </button>
              <button
                type="button"
                role="tab"
                disabled={!canShowDeviatedA4}
                aria-selected={sketchMode === 'deviated_a4'}
                title={
                  canShowDeviatedA4
                    ? 'Official A4 corporate sheet with 1:1 true-aspect deviated wellbore'
                    : 'Enter a deviation survey (Max Inc ≥ 0.5°) to enable Deviated A4 (1:1)'
                }
                onClick={() => {
                  if (!canShowDeviatedA4) return;
                  setSketchMode('deviated_a4');
                  setShowSketch(true);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  !canShowDeviatedA4
                    ? 'text-slate-400 dark:text-slate-600 cursor-not-allowed opacity-60'
                    : sketchMode === 'deviated_a4'
                    ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs cursor-pointer'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer'
                }`}
              >
                <Ruler className="w-3.5 h-3.5" />
                <span>Deviated A4 (1:1)</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sketchMode === 'deviated'}
                onClick={() => {
                  setSketchMode('deviated');
                  setShowSketch(true);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  sketchMode === 'deviated'
                    ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Full Profile{canShowDeviatedA4 ? ` (${trajectory.maxIncDeg.toFixed(1)}°)` : ''}</span>
              </button>
            </div>

            {showSketch && sketchMode !== 'deviated' && (
              <div className="hidden md:flex items-center gap-2 text-slate-500 dark:text-slate-400">
                <span>Click labels to edit · Click symbols to jump to row</span>
                <span
                  ref={probeBadgeRef}
                  style={{ display: 'none' }}
                  className="items-center gap-2"
                >
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                    ·
                  </span>
                  <span
                    ref={probeTextRef}
                    className="font-mono font-semibold tabular-nums text-teal-700 dark:text-teal-400"
                  />
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {showSketch && sketchMode !== 'deviated' && (
              <div className="flex items-center gap-1 mr-1">
                <button
                  type="button"
                  onClick={() => handleZoomStep(-0.25)}
                  disabled={zoom <= 0.5}
                  aria-label="Zoom out"
                  className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="w-11 text-center font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => handleZoomStep(0.25)}
                  disabled={zoom >= 3}
                  aria-label="Zoom in"
                  className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1.5)}
                  aria-label="Inspect 150 percent"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  <Maximize2 className="w-3 h-3" />
                  <span>150%</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetViewport}
                  disabled={zoom === 1 && pan.x === 0 && pan.y === 0}
                  aria-label="Reset zoom and pan"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Fit</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowSketch((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showSketch ? (
                <>
                  <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                  <span>Hide Sketch</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  <span>Show Sketch</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Active Sketch Canvas Stage (Kept mounted via CSS when collapsed so 300-DPI exports always work) */}
        <div className={showSketch ? '' : 'hidden print:block'}>
        {sketchMode === 'deviated' ? (
          <DeviatedWellboreCanvas
            computed={computed}
            trajectory={trajectory}
            sidetrackTrajectory={sidetrackTrajectory}
            externalSvgRef={deviatedSvgRef}
          />
        ) : (
          <div className="max-w-[1160px] mx-auto space-y-2">
            {/* Inline Direct Sketch Label Editor Bar (Appears when user clicks any callout text on the sketch!) */}
            {editingCallout && (
              <div className="print:hidden bg-white dark:bg-[#111622] border border-teal-600 dark:border-teal-500 ring-2 ring-teal-600/20 rounded-lg px-4 py-3 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <PencilLine className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                    <span>Edit Text Written on Wellbore Sketch</span>
                    <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                      (Updates SVG, Excel, PDF, Word &amp; Editable HTML)
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                  {editingCallout.category &&
                    editingCallout.hoverKey &&
                    editingCallout.hoverKey !== 'td' && (
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectSketchElement(editingCallout.category!, editingCallout.hoverKey!);
                          setEditingCallout(null);
                        }}
                        className="px-2 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        Edit Data Row
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => handleResetCalloutOverride(editingCallout.id)}
                    className="px-2 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    Reset Auto
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingCallout(null)}
                    className="px-2 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">
                    Main Label (Line 1)
                  </label>
                  <input
                    type="text"
                    value={editingCallout.titleDraft}
                    onChange={(e) =>
                      setEditingCallout((prev) =>
                        prev ? { ...prev, titleDraft: e.target.value } : null
                      )
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveCalloutOverride();
                      if (e.key === 'Escape') setEditingCallout(null);
                    }}
                    placeholder={editingCallout.defaultTitle}
                    autoFocus
                    className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-slate-950 border border-blue-300 dark:border-slate-700 rounded text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">
                    Sub-Label / Depth Details (Line 2)
                  </label>
                  <input
                    type="text"
                    value={editingCallout.subDraft}
                    onChange={(e) =>
                      setEditingCallout((prev) =>
                        prev ? { ...prev, subDraft: e.target.value } : null
                      )
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveCalloutOverride();
                      if (e.key === 'Escape') setEditingCallout(null);
                    }}
                    placeholder={editingCallout.defaultSub}
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 border border-blue-300 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="button"
                    onClick={handleSaveCalloutOverride}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Save Text</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          <div
            onPointerDown={handleViewportPointerDown}
            onPointerMove={handleViewportPointerMove}
            onPointerUp={handleViewportPointerUp}
            onPointerLeave={() => {
              handleViewportPointerUp();
              setCursorProbeMd(null);
            }}
            onWheel={(e) => {
              if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                handleZoomStep(e.deltaY < 0 ? 0.15 : -0.15);
              }
            }}
            className={`sketch-print-sheet bg-white border border-slate-300 dark:border-slate-700 rounded-lg shadow-xs overflow-hidden ${
              zoom > 1 ? (isPanning ? 'cursor-grabbing' : 'cursor-grab') : ''
            }`}
          >
            <div
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                transformOrigin: 'top center',
                transition: isPanning ? 'none' : 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              <svg
                ref={svgRef}
                viewBox={`0 0 ${SVG_W} ${svgH}`}
                className="w-full h-auto block select-none bg-white"
                role="img"
                aria-label={`True-scale Proposed Wellbore Sketch for Well ${computed.header.well}`}
                onMouseMove={(e) => {
                  if (sketchMode === 'deviated_a4') {
                    setCursorProbeMd(null);
                    return;
                  }
                  const svg = svgRef.current;
                  if (!svg) return;
                  const rect = svg.getBoundingClientRect();
                  const svgY = ((e.clientY - rect.top) / rect.height) * svgH;
                  if (svgY >= TOP_Y && svgY <= bottomY) {
                    const md = Math.round(((svgY - TOP_Y) / plotH) * maxDepthFt);
                    setCursorProbeMd(md);
                  } else {
                    setCursorProbeMd(null);
                  }
                }}
              >
            <defs>
              <pattern
                id="cad-cement-hatch"
                width="7"
                height="7"
                patternTransform="rotate(45 0 0)"
                patternUnits="userSpaceOnUse"
              >
                <line x1="0" y1="0" x2="0" y2="7" stroke="#64748B" strokeWidth="1.15" strokeOpacity="0.65" />
              </pattern>
              <pattern id="cad-plug-hatch" width="8" height="8" patternUnits="userSpaceOnUse">
                <path
                  d="M 0 8 L 8 0 M -2 2 L 2 -2 M 6 10 L 10 6 M 0 0 L 8 8"
                  stroke="#475569"
                  strokeWidth="1"
                  strokeOpacity="0.6"
                />
              </pattern>
              <pattern
                id="cad-perf-cement-hatch"
                width="7"
                height="7"
                patternUnits="userSpaceOnUse"
              >
                <rect width="7" height="7" fill="#E2E8F0" />
                <path
                  d="M 0 7 L 7 0 M -1 1 L 1 -1 M 6 8 L 8 6 M 0 0 L 7 7"
                  stroke="#475569"
                  strokeWidth="1.1"
                  strokeOpacity="0.72"
                />
              </pattern>
              <pattern id="cad-dolomite" width="16" height="10" patternUnits="userSpaceOnUse">
                <path
                  d="M 0 5 H 16 M 0 10 H 16 M 4 0 V 5 M 12 5 V 10"
                  stroke="#94A3B8"
                  strokeWidth="0.85"
                  strokeOpacity="0.65"
                  fill="none"
                />
              </pattern>
              <linearGradient id="cad-bp-metal" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#64748B" />
                <stop offset="32%" stopColor="#E2E8F0" />
                <stop offset="68%" stopColor="#94A3B8" />
                <stop offset="100%" stopColor="#334155" />
              </linearGradient>
              <linearGradient id="cad-whip-metal" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#334155" />
                <stop offset="50%" stopColor="#94A3B8" />
                <stop offset="100%" stopColor="#1E293B" />
              </linearGradient>
              <linearGradient id="metal-wellhead" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#334155" />
                <stop offset="45%" stopColor="#94A3B8" />
                <stop offset="100%" stopColor="#1E293B" />
              </linearGradient>
            </defs>

            <rect x="0" y="0" width={SVG_W} height={svgH} fill="#FFFFFF" />
            <rect
              x="24"
              y="24"
              width={SVG_W - 48}
              height={svgH - 48}
              fill="none"
              stroke="#0F172A"
              strokeWidth="1.5"
            />

            {/* TOP CORPORATE TITLE BLOCK */}
            <rect x="24" y="24" width={SVG_W - 48} height="6" fill="#14532D" />
            <rect x="25" y="30" width={SVG_W - 50} height="122" fill="#F8FAFC" />
            <line x1="24" y1="152" x2={SVG_W - 24} y2="152" stroke="#0F172A" strokeWidth="1.5" />
            <line x1="330" y1="30" x2="330" y2="152" stroke="#CBD5E1" strokeWidth="1" />
            <line x1="944" y1="30" x2="944" y2="152" stroke="#CBD5E1" strokeWidth="1" />

            <text
              x="44"
              y="76"
              className="font-display"
              fontSize="26"
              fontWeight="800"
              fill="#0F172A"
              letterSpacing="-0.02em"
            >
              {computed.header.company?.trim()
                ? computed.header.company.trim().toUpperCase().replace(' COMPANY', '')
                : 'EL HAMRA OIL'}
            </text>
            <text x="44" y="102" className="font-sans" fontSize="13.5" fontWeight="700" fill="#1E293B">
              {computed.labels.departmentSubtitle}
            </text>
            <text x="44" y="125" className="font-mono" fontSize="11.5" fontWeight="700" fill="#334155">
              {[
                computed.header.field?.trim() ? `${computed.header.field.trim().toUpperCase()} FIELD` : null,
                computed.labels.regionSubtitle?.trim() || null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </text>

            <text
              x="637"
              y="60"
              textAnchor="middle"
              className="font-display"
              fontSize="22"
              fontWeight="800"
              fill="#0F172A"
            >
              {computed.header.title.toUpperCase()}
            </text>
            <line x1="350" y1="73" x2="924" y2="73" stroke="#94A3B8" strokeWidth="1.2" />

            {[
              { label: 'FIELD', value: computed.header.field?.trim() || '—', x: 354 },
              { label: 'WELL', value: computed.header.well?.trim() || '—', x: 500 },
              { label: 'RIG', value: computed.header.rig?.trim() || '—', x: 678 },
              { label: 'DATE', value: computed.header.date?.trim() || '—', x: 806 },
            ].map((meta) => (
              <g key={meta.label}>
                <text x={meta.x} y="90" className="font-mono" fontSize="10.5" fontWeight="700" fill="#334155">
                  {meta.label}
                </text>
                <text x={meta.x} y="111" className="font-mono" fontSize="15.5" fontWeight="800" fill="#0F172A">
                  {meta.value}
                </text>
              </g>
            ))}

            {/* Surface Coordinates & Max Inclination Strip */}
            <line x1="350" y1="120" x2="924" y2="120" stroke="#CBD5E1" strokeWidth="1" />
            <text x="354" y="140" className="font-mono" fontSize="10.2" fontWeight="800" fill="#334155">
              LAT:
            </text>
            <text x="385" y="140" className="font-mono" fontSize="11.2" fontWeight="700" fill="#0F172A">
              {computed.header.latitude || '—'}
            </text>
            <text x="546" y="140" className="font-mono" fontSize="10.2" fontWeight="800" fill="#334155">
              LONG:
            </text>
            <text x="584" y="140" className="font-mono" fontSize="11.2" fontWeight="700" fill="#0F172A">
              {computed.header.longitude || '—'}
            </text>
            <text x="742" y="140" className="font-mono" fontSize="10.2" fontWeight="800" fill="#334155">
              MAX INC:
            </text>
            <text x="802" y="140" className="font-mono" fontSize="11.5" fontWeight="800" fill="#1D4ED8">
              {trajectory.maxIncDeg.toFixed(1)}° @ {Math.round(trajectory.maxIncMdFt).toLocaleString()}&apos;
            </text>

            {/* Company Logo / Official El Hamra Oil Crest */}
            <rect x="962" y="39" width="114" height="104" rx="4" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.2" />
            {logoDataUrl ? (
              <image
                href={logoDataUrl}
                x="972"
                y="44"
                width="94"
                height="94"
                preserveAspectRatio="xMidYMid meet"
              />
            ) : (
              <text
                x="1019"
                y="96"
                textAnchor="middle"
                className="font-display"
                fontSize="14"
                fontWeight="800"
                fill="#14532D"
              >
                EHO
              </text>
            )}

            {/* LEFT PANEL: TRUE-SCALE WELLBORE */}
            <rect x="25" y="153" width="416" height={footerLineY - 153} fill="#FFFFFF" />
            <line x1="441" y1="152" x2="441" y2={footerLineY} stroke="#94A3B8" strokeWidth="1.2" />

            <rect x="25" y="153" width="416" height="30" fill="#F1F5F9" />
            <line x1="25" y1="183" x2="441" y2="183" stroke="#94A3B8" strokeWidth="1.2" />
            <text x="36" y="173" className="font-display" fontSize="12.5" fontWeight="800" fill="#0F172A">
              {computed.labels.leftPanelTitle}
            </text>

            {sketchMode === 'deviated_a4' ? (
              <DeviatedA4LeftPanel
                computed={computed}
                trajectory={trajectory}
                sidetrackTrajectory={sidetrackTrajectory}
                calloutOverrides={model.calloutOverrides}
                topY={TOP_Y}
                bottomY={bottomY}
                footerLineY={footerLineY}
                maxDepthFt={maxDepthFt}
                hoveredId={hoveredId}
                editingCalloutId={editingCallout?.id ?? null}
                onHoverChange={setHoveredId}
                onSelectElement={handleSelectSketchElement}
                onEditCallout={(payload) => setEditingCallout(payload)}
              />
            ) : (
            <>
            {/* Vertical MD Ruler */}
            <line x1="82" y1={TOP_Y} x2="82" y2={bottomY} stroke="#475569" strokeWidth="1.4" />
            <text x="78" y={TOP_Y - 12} textAnchor="end" className="font-mono" fontSize="10.5" fontWeight="800" fill="#0F172A">
              MD (ft)
            </text>

            {depthTicks.map((d) => {
              const y = depthToY(d);
              return (
                <g key={d}>
                  <line x1="75" y1={y} x2="82" y2={y} stroke="#334155" strokeWidth="1.3" />
                  <line x1="82" y1={y} x2={isActiveStraightSt ? 268 : 246} y2={y} stroke="#CBD5E1" strokeWidth="0.9" strokeDasharray="2 3" />
                  <text x="72" y={y + 4} textAnchor="end" className="font-mono" fontSize="11" fontWeight="700" fill="#0F172A">
                    {d.toLocaleString()}&apos;
                  </text>
                </g>
              );
            })}

            {/* Open-hole Formation Flanks (Multi-section, diameter-true; drawn behind casings so enclosing holes wrap cleanly!) */}
            {openHoleGeoms.map((ohg) => {
              if (ohg.span <= 4) return null;
              if (isActiveStraightSt && stGeom && ohg.oh.topDepthFt >= stGeom.winTopMd - 0.5) return null;
              const effBotY =
                isActiveStraightSt && stGeom && ohg.oh.bottomDepthFt > stGeom.winTopMd
                  ? Math.min(ohg.botY, stGeom.winTopY)
                  : ohg.botY;
              const effSpan = effBotY - ohg.topY;
              if (effSpan <= 4) return null;
              return (
                <g key={`oh-bg-${ohg.oh.id}`}>
                  <rect
                    x={isActiveStraightSt ? 110 : 88}
                    y={ohg.topY}
                    width="158"
                    height={effSpan}
                    fill="url(#cad-dolomite)"
                  />
                  <polygon points={ohg.borePoly} fill="#FFFFFF" />
                </g>
              );
            })}

            {/* Active-Straight ST-1 Open-Hole Formation Flank (behind ST-1 casings below T.O.W) */}
            {isActiveStraightSt && stGeom && stGeom.stTdY > stGeom.winTopY + 4 && (
              <g key="st-oh-bg">
                <rect
                  x={Math.max(138, CX - stGeom.openHw - 24)}
                  y={stGeom.winTopY}
                  width={Math.min(126, (stGeom.openHw + 24) * 2)}
                  height={stGeom.stTdY - stGeom.winTopY}
                  fill="url(#cad-dolomite)"
                />
                <polygon points={stGeom.stOhBorePoly} fill="#FFFFFF" />
              </g>
            )}

            {/* Perforation zones render cleanly as outward casing-wall darts without shaded backdrop rectangles */}

            {/* Christmas Tree & Wellhead Assembly (with optional SRP Beam/Polish Rod accent!) */}
            <g>
              {hasSrp && (
                <g>
                  <line x1={CX} y1="186" x2={CX} y2="198" stroke="#5B21B6" strokeWidth="2.2" />
                  <line x1={CX - 34} y1="189" x2={CX + 18} y2="185" stroke="#5B21B6" strokeWidth="3" strokeLinecap="round" />
                  <path d={`M ${CX - 6} 186 Q ${CX + 6} 186 ${CX + 4} 195`} fill="none" stroke="#5B21B6" strokeWidth="1.6" />
                </g>
              )}
              <rect x={CX - 8} y="198" width="16" height="7" rx="1.5" fill="url(#metal-wellhead)" stroke="#0F172A" strokeWidth="0.9" />
              <rect x={CX - 4.5} y="205" width="9" height="12" fill="url(#metal-wellhead)" stroke="#0F172A" strokeWidth="0.9" />
              <rect x={CX - 34} y="218" width="68" height="6" fill="url(#metal-wellhead)" stroke="#0F172A" strokeWidth="0.9" />
              <rect x={CX - 40} y="214" width="6" height="14" rx="1" fill="#334155" stroke="#0F172A" strokeWidth="0.9" />
              <rect x={CX + 34} y="214" width="6" height="14" rx="1" fill="#334155" stroke="#0F172A" strokeWidth="0.9" />
              <rect x={CX - 9} y="224" width="18" height="24" fill="url(#metal-wellhead)" stroke="#0F172A" strokeWidth="0.9" />
              <polygon
                points={`${CX - 20},248 ${CX + 20},248 ${CX + 28},265 ${CX - 28},265`}
                fill="url(#metal-wellhead)"
                stroke="#0F172A"
                strokeWidth="1"
              />
              <rect x={CX - 32} y="265" width="64" height="13" rx="1.5" fill="#475569" stroke="#0F172A" strokeWidth="1" />
              <rect x={CX - 42} y="278" width="84" height="16" rx="1.5" fill="#64748B" stroke="#0F172A" strokeWidth="1" />
              <line x1="82" y1={TOP_Y} x2={isActiveStraightSt ? 268 : 246} y2={TOP_Y} stroke="#0F172A" strokeWidth="1.5" />
            </g>

            {/* CONCENTRIC CASING STRINGS & LINERS (with API Liner Hangers at TOL) */}
            {sortedCasings.map((csg, idx) => {
              const hw = casingHalfWidths[Math.min(idx, casingHalfWidths.length - 1)];
              const prevHw = idx > 0 ? casingHalfWidths[idx - 1] : hw + 10;
              const runInfo = getCasingRunInfo(csg);
              // In Active-Straight ST mode, parent liners starting at/below T.O.W belong to the abandoned left stub;
              // parent strings extending below T.O.W clip cleanly at winTopY on the active centerline!
              if (isActiveStraightSt && stGeom && runInfo.isLiner && runInfo.topDepthFt >= stGeom.winTopMd - 0.5) {
                return null;
              }
              const clippedAtWin = Boolean(isActiveStraightSt && stGeom && csg.shoeDepthFt > stGeom.winTopMd + 0.5);
              const rawShoeY = Math.max(TOP_Y + 18, depthToY(csg.shoeDepthFt));
              const shoeY = clippedAtWin && stGeom ? stGeom.winTopY : rawShoeY;
              const csgTopY = runInfo.isLiner
                ? Math.min(shoeY - 10, Math.max(TOP_Y + 8, depthToY(runInfo.topDepthFt)))
                : TOP_Y;
              const prevShoeY =
                idx > 0
                  ? Math.min(
                      shoeY,
                      Math.max(TOP_Y + 18, depthToY(sortedCasings[idx - 1].shoeDepthFt))
                    )
                  : TOP_Y;
              const cementTopY = runInfo.isLiner ? csgTopY : idx <= 1 ? TOP_Y : prevShoeY;
              const active = hoveredId === csg.id;
              const strokeColor = `#${csg.colorHex}`;
              const lapAnnulusW = Math.max(3.5, Math.min(7, prevHw - hw - 1.2));
              const openCementW = 7;

              return (
                <g
                  key={csg.id}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredId(csg.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => handleSelectSketchElement('casing', csg.id)}
                >
                  {/* Cement sheath: split neatly between liner lap inside parent casing and below parent shoe */}
                  {runInfo.isLiner && prevShoeY > csgTopY ? (
                    <>
                      <rect
                        x={CX - hw - lapAnnulusW}
                        y={csgTopY}
                        width={lapAnnulusW}
                        height={Math.max(4, Math.min(shoeY, prevShoeY) - csgTopY)}
                        fill="url(#cad-cement-hatch)"
                      />
                      <rect
                        x={CX + hw}
                        y={csgTopY}
                        width={lapAnnulusW}
                        height={Math.max(4, Math.min(shoeY, prevShoeY) - csgTopY)}
                        fill="url(#cad-cement-hatch)"
                      />
                      {shoeY > prevShoeY && (
                        <>
                          <rect
                            x={CX - hw - openCementW}
                            y={prevShoeY}
                            width={openCementW}
                            height={Math.max(4, shoeY - prevShoeY)}
                            fill="url(#cad-cement-hatch)"
                          />
                          <rect
                            x={CX + hw}
                            y={prevShoeY}
                            width={openCementW}
                            height={Math.max(4, shoeY - prevShoeY)}
                            fill="url(#cad-cement-hatch)"
                          />
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      <rect x={CX - hw - openCementW} y={cementTopY} width={openCementW} height={Math.max(4, shoeY - cementTopY)} fill="url(#cad-cement-hatch)" />
                      <rect x={CX + hw} y={cementTopY} width={openCementW} height={Math.max(4, shoeY - cementTopY)} fill="url(#cad-cement-hatch)" />
                    </>
                  )}

                  {/* Casing / Liner Steel Walls (Liners start at TOL, NOT Surface!) */}
                  <line x1={CX - hw} y1={csgTopY} x2={CX - hw} y2={shoeY} stroke={strokeColor} strokeWidth={active ? 4.2 : 2.8} />
                  <line x1={CX + hw} y1={csgTopY} x2={CX + hw} y2={shoeY} stroke={strokeColor} strokeWidth={active ? 4.2 : 2.8} />

                  {/* API Liner Hanger Double-Wedge Slips & Tie-Back Receptacle at TOL */}
                  {runInfo.isLiner && (
                    <g>
                      <polygon
                        points={`${CX - hw},${csgTopY} ${CX - prevHw + 1},${csgTopY + 5} ${CX - hw},${csgTopY + 12}`}
                        fill={strokeColor}
                        stroke="#0F172A"
                        strokeWidth="0.7"
                      />
                      <polygon
                        points={`${CX + hw},${csgTopY} ${CX + prevHw - 1},${csgTopY + 5} ${CX + hw},${csgTopY + 12}`}
                        fill={strokeColor}
                        stroke="#0F172A"
                        strokeWidth="0.7"
                      />
                      <line x1={CX - hw - 3} y1={csgTopY} x2={CX - hw + 2.5} y2={csgTopY} stroke="#0F172A" strokeWidth="1.8" />
                      <line x1={CX + hw - 2.5} y1={csgTopY} x2={CX + hw + 3} y2={csgTopY} stroke="#0F172A" strokeWidth="1.8" />
                      <text
                        x={CX - prevHw - 5}
                        y={csgTopY + 8}
                        textAnchor="end"
                        className="font-mono"
                        fontSize="7"
                        fontWeight="800"
                        fill={strokeColor}
                      >
                        TOL
                      </text>
                    </g>
                  )}

                  {/* Solid Casing / Liner Shoe Triangles (omitted when clipped at T.O.W — shoe moves to Left Stub!) */}
                  {!clippedAtWin && (
                    <>
                      <polygon points={`${CX - hw},${shoeY - 10} ${CX - hw},${shoeY} ${CX - hw - 9},${shoeY}`} fill={strokeColor} />
                      <polygon points={`${CX + hw},${shoeY - 10} ${CX + hw},${shoeY} ${CX + hw + 9},${shoeY}`} fill={strokeColor} />
                    </>
                  )}
                </g>
              );
            })}

            {/* SIDETRACK (ST) RENDERER:
                - Standard Sidetrack (`isActiveStraightSt`): ACTIVE ST-1 runs 100% straight vertical down `CX = 188`,
                  while the ABANDONED Original Hole peels off cleanly to the left along a single smooth cubic Bézier stub!
                - Dual-Branch (`!isActiveStraightSt`): Parent stays straight down `CX = 166` and ST-1 curves smoothly right. */}
            {activeSidetrack && stGeom && isActiveStraightSt && (() => {
              const {
                winTopMd,
                winTopY,
                winBotY,
                whipBaseY,
                stWinHw,
                openHw,
                stTdY,
                stTdCapHw,
                stOhLeftPath,
                stOhRightPath,
                stubHw,
                stubEndX,
                stubEndY,
                stubPts,
                sampleLeftStub,
                findStubTForY,
                stSortedCasings,
                stCasingHws,
                offsetPath,
                ribbonPoly,
              } = stGeom;

              // Compact ~22px Whipstock envelope inside the upper throat of the abandoned left stub
              const stubWhipTopY = winTopY + 1.5;
              const stubWhipRampBotY = stubWhipTopY + 16.5;
              const stubWhipAnchorY = stubWhipRampBotY + 2.5;
              const stubWhipBaseY =
                activeSidetrack.method === 'whipstock_window'
                  ? stubWhipAnchorY + 2.5
                  : Math.min(stubEndY - 36, Math.max(winTopY + 22, whipBaseY));

              // Abandoned parent barriers at/below T.O.W — rendered on the muted Left Stub strictly below whipstock base!
              const parentPlugsBelow = computed.barriers
                .filter((b) => !isItemOnSidetrack(b.branch, activeSidetrack) && b.topDepthFt >= winTopMd - 1)
                .sort((a, b) => a.topDepthFt - b.topDepthFt);

              // Place parent plugs strictly below stubWhipBaseY with a clean gap AND leave >= 32px at stub bottom for //
              const maxStubPlugY = Math.max(stubWhipBaseY + 22, stubEndY - 32);
              const placedStubPlugs: Array<{
                bar: (typeof parentPlugsBelow)[number];
                yCenter: number;
                topEdge: number;
                botEdge: number;
                tCenter: number;
              }> = [];
              let stubPlugCursorY = stubWhipBaseY + 18;
              parentPlugsBelow.forEach((bar) => {
                const hasCap = bar.kind === 'bridge_plug' && (bar.cementCapFt ?? 0) > 0;
                const topPad = bar.kind === 'cement_plug' ? 7.5 : hasCap ? 10.5 : 5;
                const botPad = bar.kind === 'cement_plug' ? 7.5 : 5;
                const minAllowedY = Math.max(stubPlugCursorY, stubWhipBaseY + 11 + topPad);
                const rawTargetY = Math.min(depthToY(bar.topDepthFt), maxStubPlugY);
                const clampedY = Math.min(maxStubPlugY, Math.max(minAllowedY, rawTargetY));
                placedStubPlugs.push({
                  bar,
                  yCenter: clampedY,
                  topEdge: clampedY - topPad,
                  botEdge: clampedY + botPad,
                  tCenter: findStubTForY(clampedY),
                });
                stubPlugCursorY = clampedY + botPad + 15;
              });

              // Separate // architectural break cleanly from every Bridge Plug (>= 14px edge clearance)
              let stubBreakY: number;
              if (placedStubPlugs.length === 0) {
                stubBreakY = Math.min(
                  stubEndY - 14,
                  stubWhipBaseY + Math.max(22, (stubEndY - stubWhipBaseY) * 0.5)
                );
              } else {
                const deepestPlug = placedStubPlugs[placedStubPlugs.length - 1];
                const shallowestPlug = placedStubPlugs[0];
                const belowCandY = deepestPlug.botEdge + 16;
                const aboveGapTop = stubWhipBaseY + 14;
                const aboveGapBot = shallowestPlug.topEdge - 14;
                if (belowCandY <= stubEndY - 10) {
                  stubBreakY = Math.min(stubEndY - 11, Math.max(belowCandY, stubEndY - 15));
                } else if (aboveGapBot >= aboveGapTop) {
                  stubBreakY = (aboveGapTop + aboveGapBot) * 0.5;
                } else {
                  stubBreakY = Math.min(stubEndY - 9, deepestPlug.botEdge + 14);
                }
              }
              const stubBreakPt = sampleLeftStub(findStubTForY(stubBreakY));
              const stubEndPt = stubPts[stubPts.length - 1];

              // Compact muted left-stub summary aligned clear of BOTH MD ruler (x=82) and active ST-1 left rock wall
              const firstBp = parentPlugsBelow[0];
              const abndSummaryLine1 = firstBp
                ? `${firstBp.kind === 'cement_plug' ? 'Cmt' : 'BP'} @ ${Math.round(firstBp.topDepthFt).toLocaleString()}'`
                : null;
              const abndSummaryLine2 = `TD ${Math.round(computed.header.tdMdFt).toLocaleString()}' MD`;
              const stubCaptionX = Math.max(84, Math.min(stubEndX - 6, CX - openHw - 74));

              // Exposed ST-1 open hole below deepest ST casing shoe for clean inside/outside label
              const deepestStShoeMd = stSortedCasings.reduce(
                (max, c) => Math.max(max, c.shoeDepthFt),
                winTopMd
              );
              const stExposedTopY = Math.min(stTdY, Math.max(winTopY, depthToY(deepestStShoeMd)));
              const stExposedSpan = stTdY - stExposedTopY;
              const stExposedMidY = (stExposedTopY + stTdY) / 2;
              const stOhCleanSize = (activeSidetrack.openHoleSizeIn || `${stGeom.stOhDiaIn.toFixed(2)}"`).trim();
              const stOhLabel = `${stOhCleanSize.endsWith('"') ? stOhCleanSize : `${stOhCleanSize}"`} OH`;

              // Kick-off cement plug slice along top of left stub (for section_mill & open_hole_sidetrack)
              const kopTopT = findStubTForY(
                activeSidetrack.method === 'section_mill' ? winBotY - 2 : winTopY + 4
              );
              const kopBotT = findStubTForY(stubWhipBaseY);
              const kopStubPts: typeof stubPts = Array.from({ length: 14 }, (_, k) =>
                sampleLeftStub(kopTopT + ((kopBotT - kopTopT) * k) / 13)
              );

              return (
                <g>
                  {/* 1. ABANDONED ORIGINAL HOLE STUB (Left Side, Single Smooth Cubic Bézier, Muted & Self-Contained) */}
                  <g opacity="0.62">
                    {/* Muted cement flank + pale interior + slate walls */}
                    <polygon
                      points={ribbonPoly(stubPts, -(stubHw + 3.2), -stubHw)}
                      fill="url(#cad-cement-hatch)"
                      opacity="0.55"
                    />
                    <polygon
                      points={ribbonPoly(stubPts, stubHw, stubHw + 3.2)}
                      fill="url(#cad-cement-hatch)"
                      opacity="0.55"
                    />
                    <polygon points={ribbonPoly(stubPts, -stubHw, stubHw)} fill="#F8FAFC" />
                    <path
                      d={offsetPath(stubPts, -stubHw)}
                      fill="none"
                      stroke="#64748B"
                      strokeWidth="2.0"
                      strokeLinecap="round"
                    />
                    <path
                      d={offsetPath(stubPts, stubHw)}
                      fill="none"
                      stroke="#64748B"
                      strokeWidth="2.0"
                      strokeLinecap="round"
                    />
                    {/* Muted stub bottom termination cap / abandoned shoe ticks */}
                    <g
                      transform={`translate(${stubEndPt.sx.toFixed(1)}, ${stubEndPt.sy.toFixed(
                        1
                      )}) rotate(${stubEndPt.angleDeg.toFixed(1)})`}
                    >
                      <polygon points={`${-stubHw},-6 ${-stubHw},0 ${-stubHw - 4.5},0`} fill="#64748B" />
                      <polygon points={`${stubHw},-6 ${stubHw},0 ${stubHw + 4.5},0`} fill="#64748B" />
                      <line x1={-(stubHw + 4)} y1="0" x2={stubHw + 4} y2="0" stroke="#64748B" strokeWidth="1.4" />
                    </g>

                    {/* Kick-Off Cement Plug at top of abandoned stub (Section Mill or Open-Hole Sidetrack) */}
                    {(activeSidetrack.method === 'section_mill' ||
                      activeSidetrack.method === 'open_hole_sidetrack') &&
                      kopStubPts.length >= 2 && (
                        <polygon
                          points={ribbonPoly(kopStubPts, -(stubHw - 1.1), stubHw - 1.1)}
                          fill="url(#cad-plug-hatch)"
                          stroke="#334155"
                          strokeWidth="1.0"
                        />
                      )}

                    {/* Parent Isolation Bridge Plugs / PBTD Cement Plugs strictly BELOW Whipstock base */}
                    {placedStubPlugs.map(({ bar, yCenter, tCenter }) => {
                      const pt = sampleLeftStub(tCenter);
                      const pHw = Math.max(4.5, stubHw - 1.0);
                      if (bar.kind === 'cement_plug') {
                        const t0 = findStubTForY(Math.max(stubWhipBaseY + 10, yCenter - 7));
                        const t1 = findStubTForY(Math.min(stubEndY - 8, yCenter + 7.5));
                        const cPts = Array.from({ length: 10 }, (_, k) =>
                          sampleLeftStub(t0 + ((t1 - t0) * k) / 9)
                        );
                        return (
                          <polygon
                            key={`abnd-stub-bar-${bar.id}`}
                            points={ribbonPoly(cPts, -pHw, pHw)}
                            fill="url(#cad-plug-hatch)"
                            stroke="#334155"
                            strokeWidth="1.0"
                          />
                        );
                      }
                      return (
                        <g
                          key={`abnd-stub-bar-${bar.id}`}
                          transform={`translate(${pt.sx.toFixed(1)}, ${pt.sy.toFixed(
                            1
                          )}) rotate(${pt.angleDeg.toFixed(1)})`}
                        >
                          {bar.kind === 'bridge_plug' && (bar.cementCapFt ?? 0) > 0 && (
                            <rect
                              x={-pHw}
                              y="-10.5"
                              width={pHw * 2}
                              height="5.5"
                              fill="url(#cad-plug-hatch)"
                              stroke="#475569"
                              strokeWidth="0.7"
                            />
                          )}
                          <rect
                            x={-pHw}
                            y="-5"
                            width={pHw * 2}
                            height="10"
                            rx="1"
                            fill="#334155"
                            stroke="#0F172A"
                            strokeWidth="0.95"
                          />
                          <line x1={-pHw} y1="-5" x2={pHw} y2="5" stroke="#CBD5E1" strokeWidth="0.8" />
                          <line x1={pHw} y1="-5" x2={-pHw} y2="5" stroke="#CBD5E1" strokeWidth="0.8" />
                        </g>
                      );
                    })}

                    {/* Double-Line Architectural Break (//) on abandoned original-hole stub */}
                    <g
                      transform={`translate(${stubBreakPt.sx.toFixed(1)}, ${stubBreakPt.sy.toFixed(
                        1
                      )}) rotate(${stubBreakPt.angleDeg.toFixed(1)})`}
                    >
                      <polygon
                        points={`${-(stubHw + 5.5)},-3.0 ${stubHw + 5.5},-0.8 ${stubHw + 5.5},3.0 ${-(stubHw + 5.5)},0.8`}
                        fill="#FFFFFF"
                      />
                      <line x1={-(stubHw + 5.5)} y1="-3.0" x2={stubHw + 5.5} y2="-0.8" stroke="#334155" strokeWidth="1.2" />
                      <line x1={-(stubHw + 5.5)} y1="0.8" x2={stubHw + 5.5} y2="3.0" stroke="#334155" strokeWidth="1.2" />
                    </g>
                  </g>

                  {/* Compact Muted Caption Tucked Below Left Stub (strictly clear of MD ruler x=82 & active ST-1!) */}
                  <g>
                    <text
                      x={stubCaptionX}
                      y={stubEndY + 13.5}
                      textAnchor="start"
                      className="font-mono"
                      fontSize="8.6"
                      fontWeight="800"
                      fill="#475569"
                      stroke="#FFFFFF"
                      strokeWidth="3"
                      strokeLinejoin="round"
                      style={{ paintOrder: 'stroke' }}
                    >
                      Orig. Hole (Abnd)
                    </text>
                    {abndSummaryLine1 && (
                      <text
                        x={stubCaptionX}
                        y={stubEndY + 24}
                        textAnchor="start"
                        className="font-mono"
                        fontSize="8.6"
                        fontWeight="700"
                        fill="#475569"
                        stroke="#FFFFFF"
                        strokeWidth="3"
                        strokeLinejoin="round"
                        style={{ paintOrder: 'stroke' }}
                      >
                        {abndSummaryLine1}
                      </text>
                    )}
                    <text
                      x={stubCaptionX}
                      y={stubEndY + (abndSummaryLine1 ? 34.5 : 24)}
                      textAnchor="start"
                      className="font-mono"
                      fontSize="8.6"
                      fontWeight="700"
                      fill="#475569"
                      stroke="#FFFFFF"
                      strokeWidth="3"
                      strokeLinejoin="round"
                      style={{ paintOrder: 'stroke' }}
                    >
                      {abndSummaryLine2}
                    </text>
                  </g>

                  {/* 2. ACTIVE STRAIGHT ST-1 OPEN HOLE WALLS + RIGHT STEP-IN SHOULDER + HORIZONTAL TD CAP */}
                  <g>
                    {/* Crisp transition shoulder at T.O.W where right parent casing wall steps in to ST-1 open hole */}
                    {stWinHw > openHw + 1 && (
                      <line
                        x1={CX + openHw}
                        y1={winTopY}
                        x2={CX + stWinHw}
                        y2={winTopY}
                        stroke="#334155"
                        strokeWidth="1.8"
                      />
                    )}
                    <path
                      d={stOhLeftPath}
                      fill="none"
                      stroke="#0F766E"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                    <path
                      d={stOhRightPath}
                      fill="none"
                      stroke="#0F766E"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                    {/* Crisp Horizontal ST-1 TD Cap (±(hw + 6), NEVER an oversized diagonal line!) */}
                    <line
                      x1={CX - stTdCapHw - 6}
                      y1={stTdY}
                      x2={CX + stTdCapHw + 6}
                      y2={stTdY}
                      stroke="#0F766E"
                      strokeWidth="2.6"
                    />
                    {/* Exposed ST-1 Open Hole Label (only if open hole extends visibly below deepest ST shoe) */}
                    {stExposedSpan >= 26 && (() => {
                      const isNarrowStOh = openHw < 22;
                      const fs = openHw >= 30 ? 9.5 : openHw >= 24 ? 8.6 : 7.6;
                      if (isNarrowStOh) {
                        const wallR = CX + openHw + 3.5;
                        return (
                          <g>
                            <line x1={wallR} y1={stExposedMidY} x2={wallR + 6} y2={stExposedMidY} stroke="#0F766E" strokeWidth="1" />
                            <text
                              x={wallR + 8.5}
                              y={stExposedMidY + 3}
                              textAnchor="start"
                              className="font-mono"
                              fontSize={fs}
                              fontWeight="800"
                              fill="#0F766E"
                              stroke="#FFFFFF"
                              strokeWidth="3"
                              strokeLinejoin="round"
                              style={{ paintOrder: 'stroke' }}
                            >
                              {stOhLabel}
                            </text>
                          </g>
                        );
                      }
                      return (
                        <text
                          x={CX}
                          y={stExposedMidY + 3}
                          textAnchor="middle"
                          className="font-mono"
                          fontSize={fs}
                          fontWeight="800"
                          fill="#0F766E"
                          stroke="#FFFFFF"
                          strokeWidth="3"
                          strokeLinejoin="round"
                          style={{ paintOrder: 'stroke' }}
                        >
                          {stOhLabel}
                        </text>
                      );
                    })()}
                  </g>

                  {/* 3. CLEAN SIDETRACK JUNCTION AT T.O.W (Compact ~22px Whipstock Ramp / Section Mill Bevels) */}
                  {activeSidetrack.method === 'whipstock_window' && (() => {
                    const leftParentX = CX - stWinHw;
                    const wInner = Math.max(5.5, stubHw - 1.0);
                    const topPt = sampleLeftStub(findStubTForY(stubWhipTopY));
                    const midPt = sampleLeftStub(findStubTForY(stubWhipTopY + 8.5));
                    const footPt = sampleLeftStub(findStubTForY(stubWhipRampBotY));
                    const anchorPt = sampleLeftStub(findStubTForY(stubWhipAnchorY));
                    // Compact wedge sitting cleanly inside the upper stub throat, sloping rightward into active ST-1
                    const tipX = topPt.sx - topPt.nx * wInner;
                    const tipY = topPt.sy - topPt.ny * wInner;
                    const baseLx = footPt.sx - footPt.nx * wInner;
                    const baseLy = footPt.sy - footPt.ny * wInner;
                    const baseRx = footPt.sx + footPt.nx * wInner;
                    const baseRy = footPt.sy + footPt.ny * wInner;
                    const ctrlX = midPt.sx - midPt.nx * (wInner * 0.22);
                    const ctrlY = midPt.sy - midPt.ny * (wInner * 0.22);
                    return (
                      <g>
                        {/* Milled exit notch bevel on left parent casing wall at T.O.W */}
                        <line
                          x1={leftParentX - 4}
                          y1={winTopY - 1.5}
                          x2={leftParentX + 3.5}
                          y2={winTopY + 1}
                          stroke="#0F172A"
                          strokeWidth="1.5"
                        />
                        {/* Compact Metallic Concave Whipstock Ramp (~17px ramp + 5px anchor = ~22px total) */}
                        <path
                          d={`M ${tipX.toFixed(1)} ${tipY.toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${baseRx.toFixed(1)} ${baseRy.toFixed(1)} L ${baseLx.toFixed(1)} ${baseLy.toFixed(1)} Z`}
                          fill="url(#cad-whip-metal)"
                          stroke="#0F172A"
                          strokeWidth="1.1"
                          strokeLinejoin="round"
                        />
                        {/* Concave metallic face highlight */}
                        <path
                          d={`M ${(tipX + 1.2).toFixed(1)} ${(tipY + 1.4).toFixed(1)} Q ${(ctrlX + 0.9).toFixed(1)} ${ctrlY.toFixed(1)} ${(baseRx - 1.0).toFixed(1)} ${(baseRy - 0.5).toFixed(1)}`}
                          fill="none"
                          stroke="#F8FAFC"
                          strokeWidth="1.0"
                          strokeOpacity="0.9"
                        />
                        {/* Compact Solid Whipstock Anchor / Packer Foot seated cleanly in abandoned stub throat */}
                        <g
                          transform={`translate(${anchorPt.sx.toFixed(1)}, ${anchorPt.sy.toFixed(
                            1
                          )}) rotate(${anchorPt.angleDeg.toFixed(1)})`}
                        >
                          <rect
                            x={-wInner}
                            y="-2.5"
                            width={wInner * 2}
                            height="5"
                            rx="0.8"
                            fill="#1E293B"
                            stroke="#0F172A"
                            strokeWidth="0.9"
                          />
                        </g>
                      </g>
                    );
                  })()}

                  {activeSidetrack.method === 'section_mill' && (
                    <g>
                      {/* Clean milled bevel ticks on BOTH parent casing walls at top of section mill */}
                      <line x1={CX - stWinHw - 4.5} y1={winTopY} x2={CX - stWinHw + 4} y2={winTopY} stroke="#0F172A" strokeWidth="1.6" />
                      <line x1={CX + stWinHw - 4} y1={winTopY} x2={CX + stWinHw + 4.5} y2={winTopY} stroke="#0F172A" strokeWidth="1.6" />
                    </g>
                  )}

                  {/* 4. ACTIVE STRAIGHT VERTICAL ST-1 CASING & LINER STRINGS ALONG CX = 188 */}
                  {stSortedCasings.map((csg, idx) => {
                    const hw = stCasingHws[idx];
                    const cTopMd = csg.isLiner ? csg.topDepthFt ?? winTopMd : 0;
                    const cTopY = csg.isLiner
                      ? Math.max(TOP_Y + 8, depthToY(cTopMd))
                      : TOP_Y;
                    const cShoeY = Math.min(
                      bottomY - 6,
                      Math.max(cTopY + 14, depthToY(csg.shoeDepthFt))
                    );
                    const cColor = `#${csg.colorHex}`;
                    const hasParentLap = csg.isLiner && cTopMd < winTopMd;
                    const parentLapBoreHw = hasParentLap
                      ? getParentBoreHwAtDepth(cTopMd)
                      : stWinHw;
                    const lapCmtW = Math.max(2.6, Math.min(5.5, parentLapBoreHw - hw - 1.0));
                    const openCmtW = Math.max(3.2, Math.min(6.5, openHw - hw));
                    const active = hoveredId === csg.id;

                    return (
                      <g
                        key={`vert-straight-st-csg-${csg.id}`}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredId(csg.id)}
                        onMouseLeave={() => setHoveredId(null)}
                      >
                        {/* Cement sheath above T.O.W (liner lap or tie-back annulus) */}
                        {cTopY < winTopY && (
                          <>
                            <rect
                              x={CX - hw - lapCmtW}
                              y={cTopY}
                              width={lapCmtW}
                              height={Math.max(2, Math.min(cShoeY, winTopY) - cTopY)}
                              fill="url(#cad-cement-hatch)"
                            />
                            <rect
                              x={CX + hw}
                              y={cTopY}
                              width={lapCmtW}
                              height={Math.max(2, Math.min(cShoeY, winTopY) - cTopY)}
                              fill="url(#cad-cement-hatch)"
                            />
                          </>
                        )}
                        {/* Cement sheath below T.O.W inside ST-1 open hole */}
                        {cShoeY > winTopY && (
                          <>
                            <rect
                              x={CX - hw - openCmtW}
                              y={Math.max(cTopY, winTopY)}
                              width={openCmtW}
                              height={Math.max(2, cShoeY - Math.max(cTopY, winTopY))}
                              fill="url(#cad-cement-hatch)"
                            />
                            <rect
                              x={CX + hw}
                              y={Math.max(cTopY, winTopY)}
                              width={openCmtW}
                              height={Math.max(2, cShoeY - Math.max(cTopY, winTopY))}
                              fill="url(#cad-cement-hatch)"
                            />
                          </>
                        )}
                        {/* Clean White Interior */}
                        <rect
                          x={CX - hw}
                          y={cTopY}
                          width={hw * 2}
                          height={Math.max(4, cShoeY - cTopY)}
                          fill="#FFFFFF"
                        />
                        {/* Straight Vertical Steel Walls */}
                        <line
                          x1={CX - hw}
                          y1={cTopY}
                          x2={CX - hw}
                          y2={cShoeY}
                          stroke={cColor}
                          strokeWidth={active ? 4.0 : 2.8}
                        />
                        <line
                          x1={CX + hw}
                          y1={cTopY}
                          x2={CX + hw}
                          y2={cShoeY}
                          stroke={cColor}
                          strokeWidth={active ? 4.0 : 2.8}
                        />
                        {/* API Liner Hanger Double-Wedge Slips & TOL Tag inside Parent Casing */}
                        {csg.isLiner && (
                          <g>
                            <polygon
                              points={`${CX - hw},${cTopY} ${CX - Math.min(parentLapBoreHw - 1, hw + 6.5)},${cTopY + 5} ${CX - hw},${cTopY + 11}`}
                              fill={cColor}
                              stroke="#0F172A"
                              strokeWidth="0.7"
                            />
                            <polygon
                              points={`${CX + hw},${cTopY} ${CX + Math.min(parentLapBoreHw - 1, hw + 6.5)},${cTopY + 5} ${CX + hw},${cTopY + 11}`}
                              fill={cColor}
                              stroke="#0F172A"
                              strokeWidth="0.7"
                            />
                            <line x1={CX - hw - 3} y1={cTopY} x2={CX - hw + 2.5} y2={cTopY} stroke="#0F172A" strokeWidth="1.7" />
                            <line x1={CX + hw - 2.5} y1={cTopY} x2={CX + hw + 3} y2={cTopY} stroke="#0F172A" strokeWidth="1.7" />
                            <text
                              x={CX - parentLapBoreHw - 5}
                              y={cTopY + 8}
                              textAnchor="end"
                              className="font-mono"
                              fontSize="7"
                              fontWeight="800"
                              fill={cColor}
                            >
                              TOL
                            </text>
                          </g>
                        )}
                        {/* Solid Casing / Liner Shoe Triangles */}
                        <polygon points={`${CX - hw},${cShoeY - 9.5} ${CX - hw},${cShoeY} ${CX - hw - 8},${cShoeY}`} fill={cColor} />
                        <polygon points={`${CX + hw},${cShoeY - 9.5} ${CX + hw},${cShoeY} ${CX + hw + 8},${cShoeY}`} fill={cColor} />
                      </g>
                    );
                  })}
                </g>
              );
            })()}

            {/* DUAL-BRANCH SIDETRACK MODE (when parent hole is NOT abandoned below T.O.W) */}
            {activeSidetrack && stGeom && !isActiveStraightSt && (() => {
              const {
                winTopMd,
                winBotMd,
                winTopY,
                winBotY,
                whipBaseY,
                parentBottomY,
                stWinHw,
                exitWallX,
                openHw,
                stSortedCasings,
                stCasingHws,
                getStHwAtMd,
                buildStPts,
                buildContinuousStPts,
                sampleStPtAtMd,
                offsetPath,
                ribbonPoly,
                stOpenPts,
                stTdPt,
              } = stGeom;

              // Parent abandoned hole double-line break (//) strictly below whipstock base & above first parent plug
              const parentPlugsBelow = computed.barriers
                .filter((b) => !isItemOnSidetrack(b.branch, activeSidetrack) && b.topDepthFt >= winTopMd - 1)
                .sort((a, b) => a.topDepthFt - b.topDepthFt);
              const firstParentPlugVis = parentPlugsBelow[0]
                ? getBarrierVisualLayout(parentPlugsBelow[0])
                : null;
              const firstParentPlugTopY = firstParentPlugVis
                ? firstParentPlugVis.visY - firstParentPlugVis.bpHalfH - firstParentPlugVis.capH
                : null;
              const breakY =
                activeSidetrack.abandonParentBelowWindow && parentBottomY > whipBaseY + 34
                  ? firstParentPlugTopY !== null && firstParentPlugTopY > whipBaseY + 26
                    ? (whipBaseY + firstParentPlugTopY) * 0.5
                    : firstParentPlugTopY === null
                    ? Math.min(parentBottomY - 16, whipBaseY + Math.min(62, (parentBottomY - whipBaseY) * 0.4))
                    : null
                  : null;

              const stPerfs = computed.perforations.filter((p) =>
                isItemOnSidetrack(p.branch, activeSidetrack)
              );
              const stBarriers = computed.barriers.filter((b) =>
                isItemOnSidetrack(b.branch, activeSidetrack)
              );

              return (
                <g>
                  {/* Subtle dimmed mask on abandoned parent hole below whipstock/kick-off base */}
                  {activeSidetrack.abandonParentBelowWindow && parentBottomY > whipBaseY + 2 && (
                    <rect
                      x={CX - stWinHw - 8}
                      y={whipBaseY}
                      width={(stWinHw + 8) * 2}
                      height={Math.max(4, parentBottomY - whipBaseY)}
                      fill="#F1F5F9"
                      fillOpacity="0.48"
                    />
                  )}

                  {/* Method-Specific Milled Cutout on Parent Casing Wall(s) */}
                  {activeSidetrack.method === 'whipstock_window' && (
                    <g>
                      {/* Milled window cutout ONLY on right/exit wall */}
                      <rect
                        x={exitWallX - 2.4}
                        y={winTopY}
                        width="10"
                        height={Math.max(16, winBotY - winTopY)}
                        fill="#FFFFFF"
                      />
                      {/* Milled casing bevel lips at Top & Bottom of Window */}
                      <line
                        x1={exitWallX - 3.5}
                        y1={winTopY}
                        x2={exitWallX + 4.5}
                        y2={winTopY - 2}
                        stroke="#0F172A"
                        strokeWidth="1.4"
                      />
                      <line
                        x1={exitWallX - 3.5}
                        y1={winBotY}
                        x2={exitWallX + 4.5}
                        y2={winBotY + 2}
                        stroke="#0F172A"
                        strokeWidth="1.4"
                      />
                    </g>
                  )}

                  {activeSidetrack.method === 'section_mill' && (
                    <g>
                      {/* Full 360° milled casing section: remove BOTH left & right parent casing walls */}
                      <rect
                        x={CX - stWinHw - 5.5}
                        y={winTopY}
                        width={(stWinHw + 5.5) * 2}
                        height={Math.max(18, winBotY - winTopY)}
                        fill="#FFFFFF"
                      />
                      {/* Milled casing stub bevel ticks on BOTH walls at top & bottom of milled window */}
                      <line x1={CX - stWinHw - 4} y1={winTopY} x2={CX - stWinHw + 4} y2={winTopY} stroke="#0F172A" strokeWidth="1.6" />
                      <line x1={CX + stWinHw - 4} y1={winTopY} x2={CX + stWinHw + 4} y2={winTopY} stroke="#0F172A" strokeWidth="1.6" />
                      <line x1={CX - stWinHw - 4} y1={winBotY} x2={CX - stWinHw + 4} y2={winBotY} stroke="#0F172A" strokeWidth="1.6" />
                      <line x1={CX + stWinHw - 4} y1={winBotY} x2={CX + stWinHw + 4} y2={winBotY} stroke="#0F172A" strokeWidth="1.6" />
                    </g>
                  )}

                  {/* Double-Line Architectural Break (//) on abandoned parent casing strictly below whipstock base */}
                  {breakY !== null && (
                    <g>
                      <polygon
                        points={`${CX - stWinHw - 12},${breakY - 4} ${CX + stWinHw + 12},${breakY - 1.5} ${CX + stWinHw + 12},${breakY + 4} ${CX - stWinHw - 12},${breakY + 1.5}`}
                        fill="#FFFFFF"
                      />
                      <line
                        x1={CX - stWinHw - 12}
                        y1={breakY - 4}
                        x2={CX + stWinHw + 12}
                        y2={breakY - 1.5}
                        stroke="#0F172A"
                        strokeWidth="1.25"
                      />
                      <line
                        x1={CX - stWinHw - 12}
                        y1={breakY + 1.5}
                        x2={CX + stWinHw + 12}
                        y2={breakY + 4}
                        stroke="#0F172A"
                        strokeWidth="1.25"
                      />
                    </g>
                  )}

                  {/* Sidetrack Open Hole (Proportional borehole smoothly exiting window along Minimum Curvature curve) */}
                  {stOpenPts.length >= 2 && (
                    <g>
                      <polygon points={ribbonPoly(stOpenPts, -openHw, openHw)} fill="#FFFFFF" />
                      <polygon
                        points={ribbonPoly(stOpenPts, -openHw, openHw)}
                        fill="#ECFEFF"
                        fillOpacity="0.40"
                      />
                      <path
                        d={offsetPath(stOpenPts, -openHw)}
                        fill="none"
                        stroke="#0F766E"
                        strokeWidth="1.5"
                        strokeDasharray="4,3"
                      />
                      <path
                        d={offsetPath(stOpenPts, openHw)}
                        fill="none"
                        stroke="#0F766E"
                        strokeWidth="1.5"
                        strokeDasharray="4,3"
                      />
                    </g>
                  )}

                  {/* Method-Specific Kick-Off Hardware / Cement Plug (rendered BEFORE ST casing lap/tie-back so pipe flows cleanly past) */}
                  {activeSidetrack.method === 'whipstock_window' && (() => {
                    const leftWallX = CX - stWinHw + 2.0;
                    const rightWallX = CX + stWinHw - 2.0;
                    const footTopY = whipBaseY - 6;
                    const ctrlX = CX - stWinHw * 0.15;
                    const ctrlY = (winTopY + winBotY) * 0.56;
                    return (
                      <g>
                        {/* Tapered Concave Metallic Whipstock Ramp deflecting smoothly into milled window */}
                        <path
                          d={`M ${leftWallX.toFixed(1)} ${winTopY.toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${rightWallX.toFixed(1)} ${winBotY.toFixed(1)} L ${rightWallX.toFixed(1)} ${footTopY.toFixed(1)} L ${leftWallX.toFixed(1)} ${footTopY.toFixed(1)} Z`}
                          fill="url(#cad-whip-metal)"
                          stroke="#0F172A"
                          strokeWidth="1.15"
                          strokeLinejoin="round"
                        />
                        {/* Whipstock concave guide-channel highlight */}
                        <path
                          d={`M ${(leftWallX + 1.4).toFixed(1)} ${(winTopY + 2).toFixed(1)} Q ${(ctrlX + 1.2).toFixed(1)} ${ctrlY.toFixed(1)} ${(rightWallX - 0.8).toFixed(1)} ${winBotY.toFixed(1)}`}
                          fill="none"
                          stroke="#F8FAFC"
                          strokeWidth="1.1"
                          strokeOpacity="0.85"
                        />
                        {/* Whipstock Anchor / Packer Foot strictly at base */}
                        <rect
                          x={leftWallX - 0.8}
                          y={footTopY}
                          width={rightWallX - leftWallX + 1.6}
                          height="6"
                          rx="0.8"
                          fill="#1E293B"
                          stroke="#0F172A"
                          strokeWidth="1"
                        />
                        <polygon points={`${leftWallX - 1.5},${footTopY + 1} ${leftWallX + 2.5},${footTopY + 3} ${leftWallX - 1.5},${footTopY + 5}`} fill="#0F172A" />
                        <polygon points={`${rightWallX + 1.5},${footTopY + 1} ${rightWallX - 2.5},${footTopY + 3} ${rightWallX + 1.5},${footTopY + 5}`} fill="#0F172A" />
                      </g>
                    );
                  })()}

                  {activeSidetrack.method === 'section_mill' && (
                    <g>
                      {/* Hatched Kick-Off Cement Plug seated inside milled section & parent bore below kick-off */}
                      <rect
                        x={CX - stWinHw + 1.5}
                        y={winBotY - 3}
                        width={(stWinHw - 1.5) * 2}
                        height={Math.max(18, whipBaseY - (winBotY - 3))}
                        fill="url(#cad-plug-hatch)"
                        stroke="#0F172A"
                        strokeWidth="1.1"
                      />
                    </g>
                  )}

                  {activeSidetrack.method === 'open_hole_sidetrack' && (
                    <g>
                      {/* Hatched Kick-Off Cement Plug inside open hole below kick-off point (NO metallic whipstock!) */}
                      <polygon
                        points={`${CX - stWinHw + 1.5},${winTopY + 1} ${CX + stWinHw - 1.5},${winTopY + 7} ${CX + stWinHw - 1.5},${whipBaseY} ${CX - stWinHw + 1.5},${whipBaseY}`}
                        fill="url(#cad-plug-hatch)"
                        stroke="#0F172A"
                        strokeWidth="1.1"
                      />
                    </g>
                  )}

                  {/* Sidetrack Casing & Liner Strings: Proportional widths, true Liner Lap + Hanger Slips, Full Tie-Back from Surface */}
                  {stSortedCasings.map((csg, idx) => {
                    const hw = stCasingHws[idx];
                    const cTopMd = csg.isLiner ? csg.topDepthFt ?? winTopMd : 0;
                    const cShoeMd = Math.max(winBotMd + 20, csg.shoeDepthFt);
                    const cPts = buildContinuousStPts(cTopMd, cShoeMd, 92);
                    if (cPts.length < 2) return null;
                    const cShoePt = cPts[cPts.length - 1];
                    const cColor = `#${csg.colorHex}`;
                    const cmtThk = Math.min(3.4, Math.max(1.8, (openHw - hw) * 0.72 + 1.4));
                    const hasParentLap = csg.isLiner && cTopMd < winTopMd;
                    const tolY = Math.max(TOP_Y + 4, depthToY(cTopMd));
                    const parentLapBoreHw = hasParentLap ? getParentBoreHwAtDepth(cTopMd) : stWinHw;

                    return (
                      <g key={`vert-st-csg-${csg.id}`}>
                        {/* Cement Sheath (smoothly spans lap annulus and curved ST open-hole annulus) */}
                        <polygon
                          points={ribbonPoly(cPts, -(hw + cmtThk), -hw)}
                          fill="url(#cad-cement-hatch)"
                        />
                        <polygon
                          points={ribbonPoly(cPts, hw, hw + cmtThk)}
                          fill="url(#cad-cement-hatch)"
                        />
                        {/* Clean White Interior */}
                        <polygon points={ribbonPoly(cPts, -hw, hw)} fill="#FFFFFF" />
                        {/* Steel Casing / Liner Walls */}
                        <path
                          d={offsetPath(cPts, -hw)}
                          fill="none"
                          stroke={cColor}
                          strokeWidth="2.4"
                          strokeLinecap="round"
                        />
                        <path
                          d={offsetPath(cPts, hw)}
                          fill="none"
                          stroke={cColor}
                          strokeWidth="2.4"
                          strokeLinecap="round"
                        />
                        {/* Liner Hanger Double-Wedge Slips at TOL inside Parent Casing */}
                        {hasParentLap && (
                          <g>
                            <polygon
                              points={`${CX - hw - 0.5},${tolY - 1} ${CX - Math.min(parentLapBoreHw - 1, hw + 6)},${tolY + 3.5} ${CX - hw - 0.5},${tolY + 8}`}
                              fill={cColor}
                              stroke="#0F172A"
                              strokeWidth="0.7"
                            />
                            <polygon
                              points={`${CX + hw + 0.5},${tolY - 1} ${CX + Math.min(parentLapBoreHw - 1, hw + 6)},${tolY + 3.5} ${CX + hw + 0.5},${tolY + 8}`}
                              fill={cColor}
                              stroke="#0F172A"
                              strokeWidth="0.7"
                            />
                            <line
                              x1={CX - hw - 2}
                              y1={tolY}
                              x2={CX + hw + 2}
                              y2={tolY}
                              stroke={cColor}
                              strokeWidth="1.8"
                            />
                          </g>
                        )}
                        {/* Tangent-Aligned Solid Shoe Triangles */}
                        <g
                          transform={`translate(${cShoePt.sx.toFixed(1)}, ${cShoePt.sy.toFixed(
                            1
                          )}) rotate(${cShoePt.angleDeg.toFixed(1)})`}
                        >
                          <polygon points={`${-hw},-8.5 ${-hw},0 ${-hw - 6.5},0`} fill={cColor} />
                          <polygon points={`${hw},-8.5 ${hw},0 ${hw + 6.5},0`} fill={cColor} />
                        </g>
                      </g>
                    );
                  })}

                  {/* Sidetrack Curved Perforations (Perpendicular Cones on Both Curved Walls + Compact Zone Code) */}
                  {stPerfs.map((perf) => {
                    const pal = getPerfStatusPalette(perf.status);
                    const shotCount = Math.max(3, Math.min(8, Math.round(Math.max(15, perf.intervalFt) / 10)));
                    const mds = Array.from({ length: shotCount }, (_, k) =>
                      perf.fromFt + ((perf.toFt - perf.fromFt) * (k + 0.5)) / shotCount
                    );
                    const midMd = (perf.fromFt + perf.toFt) / 2;
                    const midPt = sampleStPtAtMd(midMd);
                    const midHw = getStHwAtMd(midMd);
                    const active = hoveredId === perf.id || selectedElement?.id === perf.id;
                    return (
                      <g
                        key={`vert-st-perf-${perf.id}`}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredId(perf.id)}
                        onMouseLeave={() => setHoveredId(null)}
                        onClick={() => handleSelectSketchElement('perf', perf.id)}
                      >
                        {mds.map((m, sIdx) => {
                          const pt = sampleStPtAtMd(m);
                          const pfHw = getStHwAtMd(m);
                          const jetLen = Math.max(9, Math.min(13.5, pfHw * 1.0));
                          return (
                            <g
                              key={`${perf.id}-vst-${sIdx}`}
                              transform={`translate(${pt.sx.toFixed(1)}, ${pt.sy.toFixed(
                                1
                              )}) rotate(${pt.angleDeg.toFixed(1)})`}
                            >
                              <polygon
                                points={`${-pfHw},-3.0 ${-pfHw - jetLen},0 ${-pfHw},3.0`}
                                fill={
                                  pal.isCemented
                                    ? 'url(#cad-perf-cement-hatch)'
                                    : pal.isProposed
                                    ? '#FEF3C7'
                                    : `#${pal.primaryHex}`
                                }
                                stroke={`#${pal.darkTextHex}`}
                                strokeWidth={active ? 1.2 : 0.8}
                                strokeDasharray={pal.isProposed ? '2 1' : undefined}
                              />
                              <polygon
                                points={`${pfHw},-3.0 ${pfHw + jetLen},0 ${pfHw},3.0`}
                                fill={
                                  pal.isCemented
                                    ? 'url(#cad-perf-cement-hatch)'
                                    : pal.isProposed
                                    ? '#FEF3C7'
                                    : `#${pal.primaryHex}`
                                }
                                stroke={`#${pal.darkTextHex}`}
                                strokeWidth={active ? 1.2 : 0.8}
                                strokeDasharray={pal.isProposed ? '2 1' : undefined}
                              />
                            </g>
                          );
                        })}
                        <text
                          x={(midPt.sx - midPt.nx * (midHw + 16)).toFixed(1)}
                          y={(midPt.sy - midPt.ny * (midHw + 16) + 3).toFixed(1)}
                          textAnchor="middle"
                          className="font-mono"
                          fontSize="9.5"
                          fontWeight="800"
                          fill={`#${pal.darkTextHex}`}
                        >
                          {perf.code}
                        </text>
                      </g>
                    );
                  })}

                  {/* Sidetrack Tangent-Aligned Barriers / Plugs (Callouts solved cleanly in liveCallouts) */}
                  {stBarriers.map((bar) => {
                    const barHw = getStHwAtMd(bar.topDepthFt);
                    const plugHw = Math.max(4.5, barHw - 1.0);
                    const isSel = hoveredId === bar.id || selectedElement?.id === bar.id;
                    if (bar.kind === 'cement_plug') {
                      const bPts = buildStPts(
                        bar.topDepthFt,
                        Math.max(bar.topDepthFt + 25, bar.bottomDepthFt),
                        32
                      );
                      if (bPts.length < 2) return null;
                      return (
                        <polygon
                          key={`vert-st-bar-${bar.id}`}
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredId(bar.id)}
                          onMouseLeave={() => setHoveredId(null)}
                          onClick={() => handleSelectSketchElement('barrier', bar.id)}
                          points={ribbonPoly(bPts, -plugHw, plugHw)}
                          fill="url(#cad-plug-hatch)"
                          stroke={isSel ? '#1D4ED8' : '#0F172A'}
                          strokeWidth={isSel ? 1.8 : 1.15}
                        />
                      );
                    }
                    const bpPt = sampleStPtAtMd(bar.topDepthFt);
                    const capFt = bar.cementCapFt ?? 0;
                    return (
                      <g
                        key={`vert-st-bar-${bar.id}`}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredId(bar.id)}
                        onMouseLeave={() => setHoveredId(null)}
                        onClick={() => handleSelectSketchElement('barrier', bar.id)}
                      >
                        {bar.kind === 'bridge_plug' && capFt > 0 && (() => {
                          const capPts = buildStPts(
                            Math.max(winTopMd, bar.topDepthFt - Math.max(capFt, 40)),
                            bar.topDepthFt,
                            18
                          );
                          if (capPts.length < 2) return null;
                          return (
                            <polygon
                              points={ribbonPoly(capPts, -plugHw, plugHw)}
                              fill="url(#cad-plug-hatch)"
                              stroke="#475569"
                              strokeWidth="0.9"
                            />
                          );
                        })()}
                        <g
                          transform={`translate(${bpPt.sx.toFixed(1)}, ${bpPt.sy.toFixed(
                            1
                          )}) rotate(${bpPt.angleDeg.toFixed(1)})`}
                        >
                          {bar.kind === 'bridge_plug' ? (
                            <>
                              <rect
                                x={-plugHw}
                                y="-7"
                                width={plugHw * 2}
                                height="14"
                                rx="1.2"
                                fill="url(#cad-bp-metal)"
                                stroke={isSel ? '#1D4ED8' : '#0F172A'}
                                strokeWidth={isSel ? 1.8 : 1.15}
                              />
                              <rect
                                x={-plugHw - 0.4}
                                y="-7"
                                width={plugHw * 2 + 0.8}
                                height="4.2"
                                rx="0.8"
                                fill="#0F172A"
                              />
                            </>
                          ) : (
                            <rect
                              x={-plugHw}
                              y="-4.5"
                              width={plugHw * 2}
                              height="9"
                              rx="1"
                              fill="#475569"
                              stroke={isSel ? '#1D4ED8' : '#0F172A'}
                              strokeWidth={isSel ? 1.6 : 1.0}
                            />
                          )}
                        </g>
                      </g>
                    );
                  })}

                  {/* ST TD Datum Bar (Full label cleanly resolved in anti-collision liveCallouts) */}
                  {stTdPt && (
                    <g
                      transform={`translate(${stTdPt.sx.toFixed(1)}, ${stTdPt.sy.toFixed(
                        1
                      )}) rotate(${stTdPt.angleDeg.toFixed(1)})`}
                    >
                      <line
                        x1={-(openHw + 5)}
                        y1="0"
                        x2={openHw + 5}
                        y2="0"
                        stroke="#0F766E"
                        strokeWidth="2.4"
                      />
                    </g>
                  )}
                </g>
              );
            })()}

            {/* ============================================================== */}
            {/* PASS 1 (BACKGROUND): CABLES, RODS & PROPORTIONAL PIPE BODIES   */}
            {/* Drawn BEFORE all tools so PSN, Crossovers, Nipples, SSD, SSSV, */}
            {/* Packers & Pumps ALWAYS sit crisply in the FOREGROUND!          */}
            {/* ============================================================== */}
            {/* SSSV HYDRAULIC CONTROL LINE (Contours cleanly along tubing OD; clips at window if routed to ST) */}
            {sssvRow && (() => {
              const sssvL = stringLayout.get(sssvRow.id);
              const rawEndY = sssvL ? sssvL.visMidY : depthToY(sssvRow.topDepthFt);
              const endY =
                routeCompletionToSt && stGeom && sssvRow.topDepthFt >= stGeom.winTopMd
                  ? Math.min(rawEndY, stGeom.winTopY)
                  : rawEndY;
              const pts: string[] = [];
              let lastX = CX - 11.5;
              for (const row of computed.tubing) {
                if (row.kind === 'datum' || row.kind === 'hanger') continue;
                const l = stringLayout.get(row.id);
                if (!l) continue;
                if (l.visTopY >= endY) break;
                const rowBoreHw = l.boreHw ?? getBoreHwAtDepth((row.topDepthFt + row.bottomDepthFt) / 2);
                const cxLine = CX - Math.min(rowBoreHw - 3, l.pipeHw + 3.5);
                if (pts.length === 0) pts.push(`${cxLine.toFixed(1)},${TOP_Y}`);
                else if (Math.abs(cxLine - lastX) > 0.2) pts.push(`${cxLine.toFixed(1)},${l.visTopY.toFixed(1)}`);
                pts.push(`${cxLine.toFixed(1)},${Math.min(endY, l.visBotY).toFixed(1)}`);
                lastX = cxLine;
                if (row.id === sssvRow.id) break;
              }
              if (pts.length < 2) pts.push(`${lastX.toFixed(1)},${TOP_Y}`, `${lastX.toFixed(1)},${endY.toFixed(1)}`);
              return (
                <polyline
                  points={pts.join(' ')}
                  fill="none"
                  stroke="#DC2626"
                  strokeWidth="1.4"
                  strokeDasharray="4 2"
                />
              );
            })()}

            {/* ESP ARMORED POWER CABLE (Contours smoothly along tapered 3-1/2" -> 2-7/8" strings; clips at window if routed to ST) */}
            {computed.espRow && (() => {
              const espL = stringLayout.get(computed.espRow.id);
              const espTopY = espL ? espL.visTopY : depthToY(computed.espRow.topDepthFt);
              const espH = espL ? espL.visH : Math.max(54, depthToY(computed.espRow.bottomDepthFt) - espTopY);
              const rawTargetY = espTopY + espH * 0.42;
              const espInSt = Boolean(routeCompletionToSt && stGeom && computed.espRow.topDepthFt >= stGeom.winTopMd);
              const targetY = espInSt && stGeom ? Math.min(rawTargetY, stGeom.winTopY) : rawTargetY;
              const pts: string[] = [];
              let lastX = CX + 11.5;
              for (const row of computed.tubing) {
                if (row.kind === 'datum' || row.kind === 'hanger') continue;
                const l = stringLayout.get(row.id);
                if (!l) continue;
                if (l.visTopY >= targetY) break;
                const rowBoreHw = l.boreHw ?? getBoreHwAtDepth((row.topDepthFt + row.bottomDepthFt) / 2);
                if (row.id === computed.espRow.id && !espInSt) {
                  const espCableX = CX + Math.min(rowBoreHw - 2.5, Math.max(l.toolHw + 1.5, lastX - CX));
                  pts.push(`${espCableX.toFixed(1)},${espTopY.toFixed(1)}`);
                  pts.push(`${espCableX.toFixed(1)},${targetY.toFixed(1)}`);
                  break;
                }
                const cxLine = CX + Math.min(rowBoreHw - 2.5, l.pipeHw + 3.5);
                if (pts.length === 0) {
                  pts.push(`${cxLine.toFixed(1)},${TOP_Y}`);
                } else if (Math.abs(cxLine - lastX) > 0.2) {
                  pts.push(`${lastX.toFixed(1)},${l.visTopY.toFixed(1)}`);
                  pts.push(`${cxLine.toFixed(1)},${l.visTopY.toFixed(1)}`);
                }
                pts.push(`${cxLine.toFixed(1)},${Math.min(targetY, l.visBotY).toFixed(1)}`);
                lastX = cxLine;
              }
              if (pts.length < 2) pts.push(`${lastX.toFixed(1)},${TOP_Y}`, `${lastX.toFixed(1)},${targetY.toFixed(1)}`);
              return (
                <polyline
                  points={pts.join(' ')}
                  fill="none"
                  stroke="#C2410C"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
              );
            })()}

            {/* (Sucker Rod / PCP Drive Rod Strings render right after Pass 1 pipe bodies & BEHIND Pass 2 tools!) */}

            {/* PIPE BODIES: PROPORTIONAL OD TUBING, VISIBLE PUP JOINTS, FLOW COUPLINGS, BLAST JOINTS, EXPANSION JOINTS, PERF SUBS & MUD ANCHORS */}
            {computed.tubing.map((row) => {
              if (
                row.kind !== 'tubing' &&
                row.kind !== 'pup_joint' &&
                row.kind !== 'flow_coupling' &&
                row.kind !== 'blast_joint' &&
                row.kind !== 'expansion_joint' &&
                row.kind !== 'perf_sub' &&
                row.kind !== 'mud_anchor'
              ) {
                return null;
              }
              // When completion routes into Sidetrack, any pipe strictly below Top of Window renders inside ST-1 below!
              if (routeCompletionToSt && stGeom && row.topDepthFt >= stGeom.winTopMd - 0.5) {
                return null;
              }
              const l = stringLayout.get(row.id);
              const y1 = l ? l.visTopY : depthToY(row.topDepthFt);
              const rawH = l ? l.visH : Math.max(12, depthToY(row.bottomDepthFt) - y1);
              const h =
                routeCompletionToSt && stGeom && row.bottomDepthFt > stGeom.winTopMd
                  ? Math.max(2, Math.min(y1 + rawH, stGeom.winTopY) - y1)
                  : rawH;
              const cy = y1 + h / 2;
              const pHw = l ? l.pipeHw : 7.5;
              const tHw = l ? l.toolHw : 9.5;
              const active = hoveredId === row.id;
              const isSel = active || selectedElement?.id === row.id;
              const color = `#${row.colorHex}`;

              if (row.kind === 'tubing') {
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <rect
                      x={CX - pHw}
                      y={y1}
                      width={pHw * 2}
                      height={h}
                      fill={isSel ? '#BAE6FD' : '#E0F2FE'}
                      stroke={selectedElement?.id === row.id ? '#1D4ED8' : color}
                      strokeWidth={isSel ? 2.3 : 1.35}
                    />
                    {/* Crisp collar ticks on short tubing spacers so small pipe runs clearly read on scale */}
                    {l?.isShortPipe && (
                      <>
                        <line x1={CX - pHw - 1.2} y1={y1 + 1.5} x2={CX + pHw + 1.2} y2={y1 + 1.5} stroke={color} strokeWidth="1.5" />
                        <line x1={CX - pHw - 1.2} y1={y1 + h - 1.5} x2={CX + pHw + 1.2} y2={y1 + h - 1.5} stroke={color} strokeWidth="1.5" />
                      </>
                    )}
                  </g>
                );
              }

              if (row.kind === 'pup_joint') {
                const localHw = l?.boreHw ?? getBoreHwAtDepth((row.topDepthFt + row.bottomDepthFt) / 2);
                const collarHw = Math.min(localHw - 2, pHw + 1.4);
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <rect
                      x={CX - pHw}
                      y={y1}
                      width={pHw * 2}
                      height={h}
                      fill={isSel ? '#BAE6FD' : '#DBEAFE'}
                      stroke={selectedElement?.id === row.id ? '#1D4ED8' : '#0369A1'}
                      strokeWidth={isSel ? 2 : 1.35}
                    />
                    {/* Upset EUE coupling rings top & bottom */}
                    <rect x={CX - collarHw} y={y1} width={collarHw * 2} height="2.6" fill="#0369A1" />
                    <rect x={CX - collarHw} y={y1 + h - 2.6} width={collarHw * 2} height="2.6" fill="#0369A1" />
                    <text
                      x={CX - collarHw - 4}
                      y={cy + 3}
                      textAnchor="end"
                      className="font-mono"
                      fontSize="8.6"
                      fontWeight="800"
                      fill="#0369A1"
                      stroke="#FFFFFF"
                      strokeWidth="2.6"
                      strokeLinejoin="round"
                      style={{ paintOrder: 'stroke' }}
                    >
                      PUP
                    </text>
                  </g>
                );
              }

              if (row.kind === 'flow_coupling') {
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <rect
                      x={CX - tHw}
                      y={y1}
                      width={tHw * 2}
                      height={h}
                      rx="1"
                      fill="#1E40AF"
                      fillOpacity="0.9"
                      stroke={selectedElement?.id === row.id ? '#2563EB' : '#0F172A'}
                      strokeWidth={isSel ? 2 : 1.2}
                    />
                    <text x={CX - tHw - 4} y={cy + 3} textAnchor="end" className="font-mono" fontSize="8.6" fontWeight="800" fill="#1E40AF" stroke="#FFFFFF" strokeWidth="2.6" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
                      FC
                    </text>
                  </g>
                );
              }

              if (row.kind === 'expansion_joint') {
                const localHw = l?.boreHw ?? getBoreHwAtDepth((row.topDepthFt + row.bottomDepthFt) / 2);
                const outerHw = Math.min(localHw - 2, Math.max(tHw, pHw + 2.5));
                const innerHw = Math.max(4, pHw);
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <rect x={CX - outerHw} y={y1} width={outerHw * 2} height={h * 0.58} fill="#E0E7FF" stroke="#4338CA" strokeWidth="1.3" />
                    <rect x={CX - innerHw} y={y1 + h * 0.45} width={innerHw * 2} height={h * 0.55} fill="#C7D2FE" stroke="#312E81" strokeWidth="1.2" />
                    <text x={CX - outerHw - 4} y={cy + 3} textAnchor="end" className="font-mono" fontSize="8.6" fontWeight="800" fill="#4338CA" stroke="#FFFFFF" strokeWidth="2.6" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
                      EXP
                    </text>
                  </g>
                );
              }

              if (row.kind === 'blast_joint') {
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <rect
                      x={CX - tHw}
                      y={y1}
                      width={tHw * 2}
                      height={h}
                      fill="#334155"
                      stroke={selectedElement?.id === row.id ? '#1D4ED8' : '#0F172A'}
                      strokeWidth={selectedElement?.id === row.id ? 2 : 1.2}
                    />
                    <text x={CX - tHw - 4} y={cy + 3} textAnchor="end" className="font-mono" fontSize="8.6" fontWeight="800" fill="#334155" stroke="#FFFFFF" strokeWidth="2.6" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
                      BJ
                    </text>
                  </g>
                );
              }

              if (row.kind === 'mud_anchor') {
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <rect x={CX - pHw} y={y1} width={pHw * 2} height={h} fill="#FEF3C7" stroke="#78350F" strokeWidth="1.3" />
                    <line x1={CX - pHw} y1={y1 + h} x2={CX + pHw} y2={y1 + h} stroke="#78350F" strokeWidth="2.4" />
                    <text x={CX - pHw - 4} y={cy + 3} textAnchor="end" className="font-mono" fontSize="8.6" fontWeight="800" fill="#78350F" stroke="#FFFFFF" strokeWidth="2.6" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
                      MA
                    </text>
                  </g>
                );
              }

              // Perforated sub
              return (
                <g
                  key={row.id}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredId(row.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => handleSelectSketchElement('tubing', row.id)}
                >
                  <rect x={CX - pHw} y={y1} width={pHw * 2} height={h} fill="#E0F2FE" stroke={selectedElement?.id === row.id ? '#1D4ED8' : '#0369A1'} strokeWidth={selectedElement?.id === row.id ? 2 : 1.2} />
                  {[0.25, 0.5, 0.75].map((f) => (
                    <circle key={f} cx={CX} cy={y1 + h * f} r="1.8" fill="#0369A1" />
                  ))}
                  <text x={CX - pHw - 4} y={cy + 3} textAnchor="end" className="font-mono" fontSize="8.6" fontWeight="800" fill="#0369A1" stroke="#FFFFFF" strokeWidth="2.6" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
                    PERF
                  </text>
                </g>
              );
            })}

            {/* ============================================================== */}
            {/* PASS 1.5 (INSIDE TUBING BORE, BEHIND ALL DOWNHOLE TOOLS!):     */}
            {/* Sucker Rod & PCP Drive Rod Strings — visible inside pipe bore  */}
            {/* while passing BEHIND hangers, SSSVs, SSDs, Packers & PSNs!     */}
            {/* ============================================================== */}
            {computed.srpRow && (() => {
              const srpRows = computed.tubing.filter((t) => t.kind === 'srp');
              const deepestSrp = srpRows[srpRows.length - 1] ?? computed.srpRow;
              const srpL = stringLayout.get(deepestSrp.id);
              const rawEndY = srpL ? srpL.visTopY + 6 : depthToY(deepestSrp.topDepthFt) + 6;
              const endY =
                routeCompletionToSt && stGeom && deepestSrp.topDepthFt >= stGeom.winTopMd
                  ? Math.min(rawEndY, stGeom.winTopY)
                  : rawEndY;
              return (
                <g>
                  <line x1={CX} y1={TOP_Y - 12} x2={CX} y2={endY} stroke="#4C1D95" strokeWidth="2.4" />
                  <line x1={CX - 0.4} y1={TOP_Y - 12} x2={CX - 0.4} y2={endY} stroke="#C4B5FD" strokeWidth="0.7" opacity="0.7" />
                </g>
              );
            })()}
            {computed.pcpRow && (() => {
              const pcpL = stringLayout.get(computed.pcpRow.id);
              const rawEndY = pcpL ? pcpL.visTopY : depthToY(computed.pcpRow.topDepthFt);
              const endY =
                routeCompletionToSt && stGeom && computed.pcpRow.topDepthFt >= stGeom.winTopMd
                  ? Math.min(rawEndY, stGeom.winTopY)
                  : rawEndY;
              return (
                <line
                  x1={CX}
                  y1={TOP_Y - 10}
                  x2={CX}
                  y2={endY}
                  stroke="#0F766E"
                  strokeWidth="2.4"
                />
              );
            })()}
            {computed.pumpSpecsSrp && !computed.srpRow && (() => {
              const psnSrp = computed.pumpSpecsSrp;
              const psnL = stringLayout.get(psnSrp.targetPsn.id);
              if (!psnL) return null;
              const rawScaledH = Math.abs(
                depthToY(psnSrp.targetPsn.bottomDepthFt + psnSrp.pumpLengthFt) -
                  depthToY(psnSrp.targetPsn.bottomDepthFt)
              );
              const scaledPumpH = Math.max(15, Math.min(28, rawScaledH * 2.2 + 12));
              const isTopHd = psnSrp.seatMode === 'top_hold_down';
              const rodStartY = TOP_Y - 12;
              const rawRodEndY = isTopHd
                ? psnL.visBotY + 2
                : Math.max(TOP_Y + 18, psnL.visTopY - scaledPumpH + 2);
              const rodEndY =
                routeCompletionToSt && stGeom && psnSrp.targetPsn.topDepthFt >= stGeom.winTopMd
                  ? Math.min(rawRodEndY, stGeom.winTopY)
                  : rawRodEndY;

              // Subtle API 11B sucker rod couplings along the interior tubing bore
              const couplingYs: number[] = [];
              for (let y = TOP_Y + 34; y < rodEndY - 16; y += 46) {
                couplingYs.push(y);
              }
              return (
                <g>
                  <line x1={CX} y1={rodStartY} x2={CX} y2={rodEndY} stroke="#4C1D95" strokeWidth="2.2" />
                  <line x1={CX - 0.4} y1={rodStartY} x2={CX - 0.4} y2={rodEndY} stroke="#DDD6FE" strokeWidth="0.7" opacity="0.75" />
                  {couplingYs.map((cyTick, tIdx) => (
                    <rect
                      key={`rc-${tIdx}`}
                      x={CX - 1.9}
                      y={cyTick - 1.2}
                      width="3.8"
                      height="2.4"
                      rx="0.5"
                      fill="#5B21B6"
                      stroke="#1E1B4B"
                      strokeWidth="0.45"
                    />
                  ))}
                </g>
              );
            })()}

            {/* ============================================================== */}
            {/* PASS 2 (FOREGROUND): ALL DOWNHOLE TOOLS, NIPPLES & PUMPS       */}
            {/* Proportional OD widths + guaranteed non-overlapping placement! */}
            {/* ============================================================== */}
            {computed.tubing.map((row) => {
              if (
                row.kind === 'datum' ||
                row.kind === 'tubing' ||
                row.kind === 'pup_joint' ||
                row.kind === 'flow_coupling' ||
                row.kind === 'expansion_joint' ||
                row.kind === 'blast_joint' ||
                row.kind === 'perf_sub' ||
                row.kind === 'mud_anchor'
              ) {
                return null;
              }
              // When completion routes into Sidetrack, any downhole tool below Top of Window renders inside ST-1 below!
              if (
                routeCompletionToSt &&
                stGeom &&
                row.kind !== 'hanger' &&
                (row.topDepthFt + row.bottomDepthFt) / 2 >= stGeom.winTopMd - 0.5
              ) {
                return null;
              }
              const l = stringLayout.get(row.id);
              const y1 = l ? l.visTopY : depthToY(row.topDepthFt);
              const h = l ? l.visH : Math.max(16, depthToY(row.bottomDepthFt) - y1);
              const cy = l ? l.visMidY : y1 + h / 2;
              const localHw = l?.boreHw ?? getBoreHwAtDepth((row.topDepthFt + row.bottomDepthFt) / 2);
              const hw = l ? l.toolHw : Math.min(localHw - 2, 11);
              const upHw = l ? l.upperPipeHw : 7.5;
              const dnHw = l ? l.lowerPipeHw : 7.5;
              const active = hoveredId === row.id;
              const isSel = active || selectedElement?.id === row.id;
              const color = `#${row.colorHex}`;

              if (row.kind === 'hanger') {
                const hType = row.hangerType ?? (computed.espRow ? 'esp_feedthrough' : 'mandrel');
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    {hType === 'slip' ? (
                      <>
                        <polygon
                          points={`${CX - 18},${TOP_Y - 13} ${CX + 18},${TOP_Y - 13} ${CX + 13},${TOP_Y + 2} ${CX - 13},${TOP_Y + 2}`}
                          fill={isSel ? '#FDE047' : '#CBD5E1'}
                          stroke={isSel ? '#1D4ED8' : '#0F172A'}
                          strokeWidth={isSel ? 2 : 1.2}
                        />
                        <line x1={CX - 13} y1={TOP_Y - 10} x2={CX - 9} y2={TOP_Y - 1} stroke="#334155" strokeWidth="1.2" strokeDasharray="2 1.5" />
                        <line x1={CX + 13} y1={TOP_Y - 10} x2={CX + 9} y2={TOP_Y - 1} stroke="#334155" strokeWidth="1.2" strokeDasharray="2 1.5" />
                      </>
                    ) : hType === 'dual' ? (
                      <>
                        <rect
                          x={CX - 19}
                          y={TOP_Y - 13}
                          width="38"
                          height="15"
                          rx="1.5"
                          fill={isSel ? '#FDE047' : '#CBD5E1'}
                          stroke={isSel ? '#1D4ED8' : '#0F172A'}
                          strokeWidth={isSel ? 2 : 1.2}
                        />
                        <rect x={CX - 11} y={TOP_Y - 13} width="7" height="15" fill="#E0F2FE" stroke="#0F172A" strokeWidth="0.9" />
                        <rect x={CX + 4} y={TOP_Y - 13} width="7" height="15" fill="#E0F2FE" stroke="#0F172A" strokeWidth="0.9" />
                      </>
                    ) : hType === 'esp_feedthrough' ? (
                      <>
                        <rect
                          x={CX - 17}
                          y={TOP_Y - 13}
                          width="34"
                          height="15"
                          rx="1.5"
                          fill={isSel ? '#FDE047' : '#CBD5E1'}
                          stroke={isSel ? '#1D4ED8' : '#0F172A'}
                          strokeWidth={isSel ? 2 : 1.2}
                        />
                        <rect x={CX - 7} y={TOP_Y - 13} width="14" height="15" fill="#E0F2FE" stroke="#0F172A" strokeWidth="0.9" />
                        <rect x={CX + 9} y={TOP_Y - 15} width="5.5" height="18" rx="1" fill="#EA580C" stroke="#7C2D12" strokeWidth="0.8" />
                      </>
                    ) : (
                      <>
                        <polygon
                          points={`${CX - 17},${TOP_Y - 13} ${CX + 17},${TOP_Y - 13} ${CX + 15},${TOP_Y + 2} ${CX - 15},${TOP_Y + 2}`}
                          fill={isSel ? '#FDE047' : '#CBD5E1'}
                          stroke={isSel ? '#1D4ED8' : color}
                          strokeWidth={isSel ? 2 : 1.2}
                        />
                        <line x1={CX - 16} y1={TOP_Y - 7} x2={CX + 16} y2={TOP_Y - 7} stroke="#475569" strokeWidth="1" />
                      </>
                    )}
                    <text
                      x={CX - 22}
                      y={TOP_Y - 3}
                      textAnchor="end"
                      className="font-mono"
                      fontSize="8.6"
                      fontWeight="800"
                      fill="#334155"
                      stroke="#FFFFFF"
                      strokeWidth="2.6"
                      strokeLinejoin="round"
                      style={{ paintOrder: 'stroke' }}
                    >
                      {hType === 'esp_feedthrough'
                        ? 'ESP-TH'
                        : hType === 'slip'
                        ? 'SLIP'
                        : hType === 'dual'
                        ? 'DUAL'
                        : 'MND'}
                    </text>
                  </g>
                );
              }

              if (row.kind === 'sssv') {
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <rect x={CX - hw - 1} y={y1 - 1} width={hw * 2 + 2} height={h + 2} rx="3" fill="#FFFFFF" fillOpacity="0.92" />
                    <rect
                      x={CX - hw}
                      y={y1}
                      width={hw * 2}
                      height={h}
                      rx="2.5"
                      fill="#FEE2E2"
                      stroke={selectedElement?.id === row.id ? '#1D4ED8' : '#DC2626'}
                      strokeWidth={isSel ? 2.2 : 1.5}
                    />
                    <line x1={CX - hw * 0.58} y1={cy + h * 0.28} x2={CX + hw * 0.58} y2={cy - h * 0.28} stroke="#DC2626" strokeWidth="1.8" />
                    <circle cx={CX - hw * 0.5} cy={cy + h * 0.22} r="2" fill="#DC2626" />
                    <text x={CX - hw - 4} y={cy + 3} textAnchor="end" className="font-mono" fontSize="8.8" fontWeight="800" fill="#DC2626" stroke="#FFFFFF" strokeWidth="2.6" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
                      SSSV
                    </text>
                  </g>
                );
              }

              if (row.kind === 'ssd') {
                const isOpen = row.valveState === 'open';
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <rect x={CX - hw - 1} y={y1 - 1} width={hw * 2 + 2} height={h + 2} rx="2.5" fill="#FFFFFF" fillOpacity="0.92" />
                    <rect
                      x={CX - hw}
                      y={y1}
                      width={hw * 2}
                      height={h}
                      rx="2"
                      fill={isOpen ? '#FFEDD5' : '#FED7AA'}
                      stroke={selectedElement?.id === row.id ? '#1D4ED8' : '#EA580C'}
                      strokeWidth={isSel ? 2.2 : 1.5}
                    />
                    {isOpen ? (
                      <>
                        <rect x={CX - hw - 1} y={cy - 4} width="3.8" height="8" fill="#FFFFFF" stroke="#EA580C" strokeWidth="0.9" />
                        <rect x={CX + hw - 2.8} y={cy - 4} width="3.8" height="8" fill="#FFFFFF" stroke="#EA580C" strokeWidth="0.9" />
                      </>
                    ) : (
                      <line x1={CX - hw * 0.6} y1={cy - h * 0.28} x2={CX + hw * 0.6} y2={cy + h * 0.28} stroke="#9A3412" strokeWidth="1.6" />
                    )}
                    <text x={CX - hw - 4} y={cy + 3} textAnchor="end" className="font-mono" fontSize="8.8" fontWeight="800" fill="#EA580C" stroke="#FFFFFF" strokeWidth="2.6" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
                      SSD
                    </text>
                  </g>
                );
              }

              if (row.kind === 'glv') {
                const bodyL = CX - Math.max(7, upHw + 1.5);
                const bodyW = Math.max(18, upHw + hw + 5);
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <rect
                      x={bodyL}
                      y={y1}
                      width={bodyW}
                      height={h}
                      rx="2"
                      fill="#CFFAFE"
                      stroke={selectedElement?.id === row.id ? '#1D4ED8' : '#0891B2'}
                      strokeWidth={isSel ? 2 : 1.4}
                    />
                    <rect x={bodyL + bodyW - 8} y={cy - 5.5} width="6" height="11" rx="1" fill="#0891B2" />
                    <path d={`M ${CX + localHw - 2} ${cy} L ${bodyL + bodyW + 1} ${cy} M ${bodyL + bodyW + 4.5} ${cy - 3.5} L ${bodyL + bodyW + 1} ${cy} L ${bodyL + bodyW + 4.5} ${cy + 3.5}`} fill="none" stroke="#0891B2" strokeWidth="1.5" />
                    <text x={bodyL - 4} y={cy + 3} textAnchor="end" className="font-mono" fontSize="8.8" fontWeight="800" fill="#0891B2" stroke="#FFFFFF" strokeWidth="2.6" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
                      GLV
                    </text>
                  </g>
                );
              }

              if (row.kind === 'packer') {
                const pProfile = row.packerProfile ?? 'hydraulic_retrievable';
                const pStroke = isSel ? '#1D4ED8' : '#0F172A';
                const pFill =
                  pProfile === 'permanent_seal_bore'
                    ? '#0F172A'
                    : pProfile === 'esp_bypass'
                    ? '#1E3A8A'
                    : pProfile === 'hydrostatic'
                    ? '#0F766E'
                    : pProfile === 'mechanical_tension'
                    ? '#4338CA'
                    : '#1E293B';
                const pTag =
                  pProfile === 'permanent_seal_bore'
                    ? 'PERM V0'
                    : pProfile === 'esp_bypass'
                    ? 'ESP-PKR'
                    : pProfile === 'hydrostatic'
                    ? 'HST'
                    : pProfile === 'mechanical_tension'
                    ? 'MECH'
                    : 'HYD';
                const boreHw = Math.min(localHw - 5, Math.max(4.5, upHw));
                const sideW = Math.max(3.5, localHw - boreHw - 1);

                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <rect x={CX - localHw + 1} y={y1} width={sideW} height={h} fill={pFill} stroke={pStroke} strokeWidth={isSel ? 1.8 : 1} />
                    <rect x={CX + boreHw} y={y1} width={sideW} height={h} fill={pFill} stroke={pStroke} strokeWidth={isSel ? 1.8 : 1} />
                    {pProfile === 'permanent_seal_bore' ? (
                      <>
                        <rect x={CX - localHw + 1} y={y1 - 3} width={sideW} height="3" fill="#475569" stroke="#0F172A" strokeWidth="0.7" />
                        <rect x={CX + boreHw} y={y1 - 3} width={sideW} height="3" fill="#475569" stroke="#0F172A" strokeWidth="0.7" />
                        <rect x={CX - localHw + 1} y={y1 + h} width={sideW} height="3" fill="#475569" stroke="#0F172A" strokeWidth="0.7" />
                        <rect x={CX + boreHw} y={y1 + h} width={sideW} height="3" fill="#475569" stroke="#0F172A" strokeWidth="0.7" />
                        <line x1={CX - localHw + 2} y1={y1 + 1} x2={CX - boreHw - 0.5} y2={y1 + h - 1} stroke="#F8FAFC" strokeWidth="1.2" />
                        <line x1={CX - boreHw - 0.5} y1={y1 + 1} x2={CX - localHw + 2} y2={y1 + h - 1} stroke="#F8FAFC" strokeWidth="1.2" />
                        <line x1={CX + boreHw + 0.5} y1={y1 + 1} x2={CX + localHw - 2} y2={y1 + h - 1} stroke="#F8FAFC" strokeWidth="1.2" />
                        <line x1={CX + localHw - 2} y1={y1 + 1} x2={CX + boreHw + 0.5} y2={y1 + h - 1} stroke="#F8FAFC" strokeWidth="1.2" />
                        <rect x={CX - boreHw} y={y1 - 2} width={boreHw * 2} height={h + 4} fill="#DBEAFE" stroke="#0F172A" strokeWidth="1.2" />
                      </>
                    ) : pProfile === 'esp_bypass' ? (
                      <>
                        <line x1={CX - localHw + 1} y1={y1 + 1} x2={CX - boreHw} y2={y1 + h - 1} stroke="#93C5FD" strokeWidth="1" />
                        <line x1={CX - boreHw} y1={y1 + 1} x2={CX - localHw + 1} y2={y1 + h - 1} stroke="#93C5FD" strokeWidth="1" />
                        <rect x={CX - boreHw} y={y1 - 1} width={boreHw * 2} height={h + 2} fill="#E0F2FE" stroke="#0F172A" strokeWidth="1.2" />
                        <rect x={CX + boreHw + 2} y={y1 - 2} width="4.5" height={h + 4} fill="#EA580C" stroke="#7C2D12" strokeWidth="0.8" />
                        <rect x={CX + boreHw + 8} y={y1} width="3.5" height={h} fill="#F8FAFC" stroke="#0F172A" strokeWidth="0.7" />
                      </>
                    ) : pProfile === 'hydrostatic' ? (
                      <>
                        <circle cx={CX - boreHw - sideW / 2} cy={cy} r={Math.min(4.2, Math.max(2.6, sideW * 0.38))} fill="#CCFBF1" stroke="#0F172A" strokeWidth="0.9" />
                        <circle cx={CX + boreHw + sideW / 2} cy={cy} r={Math.min(4.2, Math.max(2.6, sideW * 0.38))} fill="#CCFBF1" stroke="#0F172A" strokeWidth="0.9" />
                        <rect x={CX - boreHw} y={y1 - 1} width={boreHw * 2} height={h + 2} fill="#E0F2FE" stroke="#0F172A" strokeWidth="1.2" />
                      </>
                    ) : pProfile === 'mechanical_tension' ? (
                      <>
                        <polyline points={`${CX - localHw + 2},${y1 + 3} ${CX - boreHw - 1.5},${cy} ${CX - localHw + 2},${y1 + h - 3}`} fill="none" stroke="#C7D2FE" strokeWidth="1.4" />
                        <polyline points={`${CX + localHw - 2},${y1 + 3} ${CX + boreHw + 1.5},${cy} ${CX + localHw - 2},${y1 + h - 3}`} fill="none" stroke="#C7D2FE" strokeWidth="1.4" />
                        <rect x={CX - boreHw} y={y1 - 1} width={boreHw * 2} height={h + 2} fill="#E0F2FE" stroke="#0F172A" strokeWidth="1.2" />
                      </>
                    ) : (
                      <>
                        <line x1={CX - localHw + 1} y1={y1 + 1} x2={CX - boreHw} y2={y1 + h - 1} stroke="#94A3B8" strokeWidth="1" />
                        <line x1={CX - boreHw} y1={y1 + 1} x2={CX - localHw + 1} y2={y1 + h - 1} stroke="#94A3B8" strokeWidth="1" />
                        <line x1={CX + boreHw} y1={y1 + 1} x2={CX + localHw - 1} y2={y1 + h - 1} stroke="#94A3B8" strokeWidth="1" />
                        <line x1={CX + localHw - 1} y1={y1 + 1} x2={CX + boreHw} y2={y1 + h - 1} stroke="#94A3B8" strokeWidth="1" />
                        <rect x={CX - boreHw} y={y1 - 1} width={boreHw * 2} height={h + 2} fill="#E0F2FE" stroke="#0F172A" strokeWidth="1.2" />
                      </>
                    )}
                    <text x={CX - localHw - 5} y={cy + 3} textAnchor="end" className="font-mono" fontSize="8.6" fontWeight="800" fill={pFill} stroke="#FFFFFF" strokeWidth="2.6" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
                      {pTag}
                    </text>
                  </g>
                );
              }

              if (row.kind === 'tac') {
                const boreHw = Math.min(localHw - 5, Math.max(5.5, upHw + 1.5));
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <polygon points={`${CX - localHw + 1},${y1 + 2} ${CX - boreHw},${cy} ${CX - localHw + 1},${y1 + h - 2}`} fill="#4F46E5" stroke="#0F172A" strokeWidth="0.9" />
                    <polygon points={`${CX + localHw - 1},${y1 + 2} ${CX + boreHw},${cy} ${CX + localHw - 1},${y1 + h - 2}`} fill="#4F46E5" stroke="#0F172A" strokeWidth="0.9" />
                    <rect x={CX - boreHw} y={y1} width={boreHw * 2} height={h} rx="1.5" fill="#E0E7FF" stroke={selectedElement?.id === row.id ? '#1D4ED8' : '#4F46E5'} strokeWidth={isSel ? 2 : 1.3} />
                    <text x={CX} y={cy + 2.8} textAnchor="middle" className="font-mono" fontSize="8.6" fontWeight="800" fill="#312E81" stroke="#FFFFFF" strokeWidth="2.2" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
                      TAC
                    </text>
                  </g>
                );
              }

              if (row.kind === 'psn') {
                const psnHw = Math.max(9.5, hw);
                const hasTopHdSrpBelow = computed.tubing.some(
                  (t) => t.kind === 'srp' && t.seatedPsnId === row.id && t.srpSeatMode === 'top_hold_down'
                );
                const hasBottomHdSrpAbove = computed.tubing.some(
                  (t) => t.kind === 'srp' && t.seatedPsnId === row.id && (t.srpSeatMode ?? 'bottom_hold_down') === 'bottom_hold_down'
                );
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <rect
                      x={CX - psnHw - 1.2}
                      y={y1 - 1}
                      width={psnHw * 2 + 2.4}
                      height={h + 2}
                      rx="3"
                      fill="#FFFFFF"
                      fillOpacity="0.95"
                    />
                    <rect
                      x={CX - psnHw}
                      y={y1}
                      width={psnHw * 2}
                      height={h}
                      rx="2.5"
                      fill={isSel ? '#FDE047' : '#FDE68A'}
                      stroke={selectedElement?.id === row.id ? '#1D4ED8' : '#B45309'}
                      strokeWidth={isSel ? 2.2 : 1.6}
                    />
                    {hasBottomHdSrpAbove && (
                      <polygon
                        points={`${CX - Math.max(6, psnHw * 0.65)},${y1 - 1} ${CX + Math.max(6, psnHw * 0.65)},${y1 - 1} ${CX + Math.max(4.5, psnHw * 0.48)},${y1 + 3.4} ${CX - Math.max(4.5, psnHw * 0.48)},${y1 + 3.4}`}
                        fill="#D97706"
                        stroke="#78350F"
                        strokeWidth="0.8"
                      />
                    )}
                    {hasTopHdSrpBelow && (
                      <>
                        <line x1={CX} y1={y1} x2={CX} y2={y1 + 3.5} stroke="#5B21B6" strokeWidth="2.2" />
                        <line x1={CX} y1={y1 + h - 3.5} x2={CX} y2={y1 + h} stroke="#5B21B6" strokeWidth="2.2" />
                      </>
                    )}
                    <line x1={CX - psnHw} y1={y1 + 2.5} x2={CX + psnHw} y2={y1 + 2.5} stroke="#D97706" strokeWidth="0.8" />
                    <line x1={CX - psnHw} y1={y1 + h - 2.5} x2={CX + psnHw} y2={y1 + h - 2.5} stroke="#D97706" strokeWidth="0.8" />
                    <text x={CX} y={cy + 3.1} textAnchor="middle" className="font-mono" fontSize={psnHw >= 11.5 ? '8.6' : '7.4'} fontWeight="800" fill="#78350F">
                      PSN
                    </text>
                  </g>
                );
              }

              if (row.kind === 'nipple') {
                const nipHw = Math.max(8.5, hw);
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <rect x={CX - nipHw - 1} y={y1 - 1} width={nipHw * 2 + 2} height={h + 2} rx="2.5" fill="#FFFFFF" fillOpacity="0.94" />
                    <rect x={CX - nipHw} y={y1} width={nipHw * 2} height={h} rx="2" fill="#FEF3C7" stroke={selectedElement?.id === row.id ? '#1D4ED8' : '#B45309'} strokeWidth={isSel ? 2 : 1.4} />
                    <text x={CX} y={cy + 2.8} textAnchor="middle" className="font-mono" fontSize="8.6" fontWeight="800" fill="#78350F" stroke="#FFFFFF" strokeWidth="2.2" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
                      XN
                    </text>
                  </g>
                );
              }

              if (row.kind === 'crossover') {
                // True tapered trapezoid connecting upper pipe OD to lower pipe OD!
                const sameOd = Math.abs(upHw - dnHw) < 0.4;
                const topHw = Math.min(localHw - 2, sameOd ? Math.max(9.5, hw + 1.2) : Math.max(6.2, upHw + 1.8));
                const botHw = Math.min(localHw - 2, sameOd ? Math.max(6.8, hw - 2.0) : Math.max(6.2, dnHw + 1.8));
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <polygon
                      points={`${CX - topHw - 1},${y1 - 1} ${CX + topHw + 1},${y1 - 1} ${CX + botHw + 1},${y1 + h + 1} ${CX - botHw - 1},${y1 + h + 1}`}
                      fill="#FFFFFF"
                      fillOpacity="0.94"
                    />
                    <polygon
                      points={`${CX - topHw},${y1} ${CX + topHw},${y1} ${CX + botHw},${y1 + h} ${CX - botHw},${y1 + h}`}
                      fill="#EDE9FE"
                      stroke={selectedElement?.id === row.id ? '#1D4ED8' : '#6D28D9'}
                      strokeWidth={isSel ? 2.2 : 1.5}
                    />
                    <text x={CX} y={cy + 2.8} textAnchor="middle" className="font-mono" fontSize="8.6" fontWeight="800" fill="#4C1D95" stroke="#FFFFFF" strokeWidth="2.2" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
                      XO
                    </text>
                  </g>
                );
              }

              if (row.kind === 'check_valve') {
                const cvHw = Math.max(8.5, hw);
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <rect x={CX - cvHw} y={y1} width={cvHw * 2} height={h} rx="2" fill="#CCFBF1" stroke={selectedElement?.id === row.id ? '#1D4ED8' : '#0F766E'} strokeWidth={isSel ? 2 : 1.4} />
                    <circle cx={CX} cy={cy - 1.5} r="3.2" fill="#0F766E" />
                    <polyline points={`${CX - 5.5},${cy + 4} ${CX},${cy + 1} ${CX + 5.5},${cy + 4}`} fill="none" stroke="#134E4A" strokeWidth="1.4" />
                    <text x={CX - cvHw - 4} y={cy + 3} textAnchor="end" className="font-mono" fontSize="8.6" fontWeight="800" fill="#0F766E" stroke="#FFFFFF" strokeWidth="2.6" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
                      CV
                    </text>
                  </g>
                );
              }

              if (row.kind === 'drain_sub') {
                const dHw = Math.max(8, hw);
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <rect x={CX - dHw} y={y1} width={dHw * 2} height={h} rx="1.5" fill="#E0F2FE" stroke={selectedElement?.id === row.id ? '#1D4ED8' : '#0284C7'} strokeWidth={isSel ? 2 : 1.4} />
                    <line x1={CX - dHw - 1.5} y1={cy} x2={CX + dHw + 1.5} y2={cy} stroke="#0369A1" strokeWidth="1.6" strokeDasharray="3 2" />
                    <text x={CX - dHw - 4} y={cy + 3} textAnchor="end" className="font-mono" fontSize="8.6" fontWeight="800" fill="#0284C7" stroke="#FFFFFF" strokeWidth="2.6" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
                      DRN
                    </text>
                  </g>
                );
              }

              if (row.kind === 'chem_inj') {
                const cHw = Math.max(8, hw);
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <rect x={CX - cHw} y={y1} width={cHw * 2 + 2} height={h} rx="2" fill="#D1FAE5" stroke={selectedElement?.id === row.id ? '#1D4ED8' : '#059669'} strokeWidth={isSel ? 2 : 1.4} />
                    <rect x={CX + cHw - 5.5} y={cy - 5} width="5.5" height="10" rx="1" fill="#059669" />
                    <text x={CX - cHw - 4} y={cy + 3} textAnchor="end" className="font-mono" fontSize="8.6" fontWeight="800" fill="#059669" stroke="#FFFFFF" strokeWidth="2.6" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
                      CIM
                    </text>
                  </g>
                );
              }

              if (row.kind === 'seal_assembly') {
                const sHw = Math.max(8, hw);
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <rect x={CX - sHw} y={y1} width={sHw * 2} height={h} rx="1.5" fill="#E2E8F0" stroke={isSel ? '#1D4ED8' : '#334155'} strokeWidth={isSel ? 2 : 1.4} />
                    {[-0.3, -0.1, 0.1, 0.3].map((f) => (
                      <line key={f} x1={CX - sHw} y1={cy + h * f} x2={CX + sHw} y2={cy + h * f} stroke="#0F172A" strokeWidth="1.1" />
                    ))}
                    <text x={CX - sHw - 4} y={cy + 3} textAnchor="end" className="font-mono" fontSize="8.6" fontWeight="800" fill="#334155" stroke="#FFFFFF" strokeWidth="2.6" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
                      SEAL
                    </text>
                  </g>
                );
              }

              if (row.kind === 'on_off_tool' || row.kind === 'shear_sub') {
                const isShear = row.kind === 'shear_sub';
                const tHw = Math.max(8.5, hw);
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <rect
                      x={CX - tHw}
                      y={y1}
                      width={tHw * 2}
                      height={h}
                      rx="1.5"
                      fill={isShear ? '#FEE2E2' : '#F1F5F9'}
                      stroke={selectedElement?.id === row.id ? '#1D4ED8' : isShear ? '#991B1B' : '#475569'}
                      strokeWidth={isSel ? 2 : 1.4}
                    />
                    <text x={CX} y={cy + 2.8} textAnchor="middle" className="font-mono" fontSize="8.6" fontWeight="800" fill={isShear ? '#991B1B' : '#1E293B'} stroke="#FFFFFF" strokeWidth="2.2" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
                      {isShear ? 'SHR' : 'O/O'}
                    </text>
                  </g>
                );
              }

              if (row.kind === 'catcher_sub') {
                const cHw = Math.max(8.5, hw);
                const ballR = Math.min(3.1, Math.max(2.1, cHw * 0.25));
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <rect
                      x={CX - cHw}
                      y={y1}
                      width={cHw * 2}
                      height={h}
                      rx="1.8"
                      fill={isSel ? '#FDE68A' : '#FEF3C7'}
                      stroke={selectedElement?.id === row.id ? '#1D4ED8' : '#B45309'}
                      strokeWidth={isSel ? 2.1 : 1.5}
                    />
                    {/* Tapered internal ball seat + dashed shear pins + setting ball */}
                    <polyline
                      points={`${CX - cHw + 2},${y1 + 3} ${CX - ballR - 0.8},${cy + 2.5} ${CX + ballR + 0.8},${cy + 2.5} ${CX + cHw - 2},${y1 + 3}`}
                      fill="none"
                      stroke="#78350F"
                      strokeWidth="1.25"
                    />
                    <line
                      x1={CX - cHw - 1}
                      y1={cy + 2.8}
                      x2={CX + cHw + 1}
                      y2={cy + 2.8}
                      stroke="#92400E"
                      strokeWidth="1"
                      strokeDasharray="2 1.5"
                    />
                    <circle
                      cx={CX}
                      cy={cy - ballR * 0.2}
                      r={ballR}
                      fill="#B45309"
                      stroke="#451A03"
                      strokeWidth="0.9"
                    />
                    <text
                      x={CX - cHw - 4}
                      y={cy + 2.6}
                      textAnchor="end"
                      className="font-mono"
                      fontSize="8.6"
                      fontWeight="800"
                      fill="#B45309"
                      stroke="#FFFFFF"
                      strokeWidth="2.6"
                      strokeLinejoin="round"
                      style={{ paintOrder: 'stroke' }}
                    >
                      CTCH
                    </text>
                  </g>
                );
              }

              if (row.kind === 'pdg') {
                const pHw = Math.max(7.5, upHw + 1);
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <rect x={CX - pHw} y={y1} width={pHw * 2} height={h} rx="2" fill="#E0F2FE" stroke="#0E7490" strokeWidth="1.3" />
                    <rect x={CX + pHw} y={y1 + 2} width="6" height={Math.max(10, h - 4)} rx="1.5" fill="#0E7490" stroke="#0F172A" strokeWidth="0.9" />
                    <text x={CX - pHw - 4} y={cy + 3} textAnchor="end" className="font-mono" fontSize="8.6" fontWeight="800" fill="#0E7490" stroke="#FFFFFF" strokeWidth="2.6" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
                      PDG
                    </text>
                  </g>
                );
              }

              if (row.kind === 'y_tool') {
                const yTopHw = Math.max(8, upHw + 1.5);
                const yBotHw = Math.min(localHw - 2, Math.max(12, hw + 2.5));
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <polygon
                      points={`${CX - yTopHw},${y1} ${CX + yTopHw},${y1} ${CX + yBotHw},${y1 + h} ${CX - yBotHw},${y1 + h}`}
                      fill="#DBEAFE"
                      stroke={selectedElement?.id === row.id ? '#1D4ED8' : '#1E40AF'}
                      strokeWidth={isSel ? 2 : 1.4}
                    />
                    <text x={CX} y={cy + 2.8} textAnchor="middle" className="font-mono" fontSize="8.6" fontWeight="800" fill="#1E3A8A" stroke="#FFFFFF" strokeWidth="2.2" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
                      Y-TL
                    </text>
                  </g>
                );
              }

              if (row.kind === 'wleg') {
                const wHw = Math.max(5.5, upHw + 0.8);
                return (
                  <polygon
                    key={row.id}
                    points={`${CX - wHw},${y1} ${CX + wHw},${y1} ${CX + wHw},${y1 + h * 0.5} ${CX - wHw},${y1 + h}`}
                    fill="#475569"
                    stroke={selectedElement?.id === row.id ? '#1D4ED8' : '#0F172A'}
                    strokeWidth="1.2"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  />
                );
              }

              if (row.kind === 'bull_plug') {
                const bHw = Math.max(5.5, upHw + 0.8);
                return (
                  <path
                    key={row.id}
                    d={`M ${CX - bHw} ${y1} L ${CX + bHw} ${y1} L ${CX + bHw} ${y1 + h * 0.52} A ${bHw} ${h * 0.48} 0 0 1 ${CX - bHw} ${y1 + h * 0.52} Z`}
                    fill="#334155"
                    stroke={selectedElement?.id === row.id ? '#1D4ED8' : '#0F172A'}
                    strokeWidth="1.2"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  />
                );
              }

              if (row.kind === 'esp') {
                const espHw = Math.max(9.5, hw);
                const neckHw = Math.min(espHw - 1.5, Math.max(5, upHw));
                const espStroke = selectedElement?.id === row.id ? '#2563EB' : '#0F172A';
                const bodyH = Math.max(46, h - 7);
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <polygon points={`${CX - neckHw},${y1} ${CX + neckHw},${y1} ${CX + espHw},${y1 + 7} ${CX - espHw},${y1 + 7}`} fill="#1D4ED8" stroke={espStroke} strokeWidth="0.9" />
                    <rect x={CX - espHw} y={y1 + 7} width={espHw * 2} height={bodyH * 0.39} fill="#2563EB" stroke={espStroke} strokeWidth="1" />
                    <text x={CX} y={y1 + 7 + bodyH * 0.25} textAnchor="middle" className="font-mono" fontSize={espHw >= 11 ? '9.0' : '7.8'} fontWeight="800" fill="#FFFFFF">
                      ESP
                    </text>
                    <rect x={CX - espHw} y={y1 + 7 + bodyH * 0.39} width={espHw * 2} height={bodyH * 0.16} fill="#E2E8F0" stroke={espStroke} strokeWidth="0.9" />
                    <rect x={CX - espHw} y={y1 + 7 + bodyH * 0.55} width={espHw * 2} height={bodyH * 0.16} fill="#334155" stroke={espStroke} strokeWidth="0.9" />
                    <rect x={CX - espHw} y={y1 + 7 + bodyH * 0.71} width={espHw * 2} height={Math.max(10, bodyH * 0.29)} rx="4" fill="#1E3A8A" stroke={espStroke} strokeWidth="1" />
                  </g>
                );
              }

              if (row.kind === 'srp') {
                const srpHw = Math.max(8, hw);
                const seatMode = row.srpSeatMode ?? 'bottom_hold_down';
                const hasLinkedPsn = Boolean(
                  row.seatedPsnId && computed.tubing.some((t) => t.id === row.seatedPsnId && t.kind === 'psn')
                );
                const cupW = Math.max(5.5, srpHw * 0.78);
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <rect
                      x={CX - srpHw}
                      y={y1}
                      width={srpHw * 2}
                      height={h}
                      rx="2.5"
                      fill="#7C3AED"
                      stroke={selectedElement?.id === row.id ? '#2563EB' : '#0F172A'}
                      strokeWidth={isSel ? 2 : 1.2}
                    />
                    {/* Interlocked Hold-Down Seating Cup / Lock Collar engaging the linked PSN */}
                    {hasLinkedPsn && seatMode === 'bottom_hold_down' && (
                      <polygon
                        points={`${CX - srpHw + 1},${y1 + h - 4} ${CX + srpHw - 1},${y1 + h - 4} ${CX + cupW},${y1 + h + 3.5} ${CX - cupW},${y1 + h + 3.5}`}
                        fill="#F59E0B"
                        stroke="#78350F"
                        strokeWidth="1"
                      />
                    )}
                    {hasLinkedPsn && seatMode === 'top_hold_down' && (
                      <polygon
                        points={`${CX - cupW},${y1 - 3.5} ${CX + cupW},${y1 - 3.5} ${CX + srpHw - 1},${y1 + 4} ${CX - srpHw + 1},${y1 + 4}`}
                        fill="#F59E0B"
                        stroke="#78350F"
                        strokeWidth="1"
                      />
                    )}
                    <circle cx={CX} cy={y1 + (hasLinkedPsn && seatMode === 'top_hold_down' ? 11 : 9)} r="2.6" fill="#FDE68A" stroke="#0F172A" strokeWidth="0.7" />
                    <circle cx={CX} cy={y1 + h - (hasLinkedPsn && seatMode === 'bottom_hold_down' ? 11 : 8)} r="2.6" fill="#FDE68A" stroke="#0F172A" strokeWidth="0.7" />
                    <text x={CX} y={cy + 2.8} textAnchor="middle" className="font-mono" fontSize="8.6" fontWeight="800" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2.2" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
                      SRP
                    </text>
                  </g>
                );
              }

              if (row.kind === 'pcp') {
                const pcpHw = Math.max(8, hw);
                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <rect x={CX - pcpHw} y={y1} width={pcpHw * 2} height={h} rx="2.5" fill="#0D9488" stroke={selectedElement?.id === row.id ? '#2563EB' : '#0F172A'} strokeWidth={isSel ? 2 : 1.2} />
                    <path
                      d={`M ${CX - 4} ${y1 + 6} Q ${CX + 5} ${y1 + 12} ${CX - 4} ${y1 + 18} Q ${CX + 5} ${y1 + 24} ${CX - 4} ${y1 + 30}`}
                      fill="none"
                      stroke="#CCFBF1"
                      strokeWidth="1.6"
                    />
                    <text x={CX - pcpHw - 4} y={cy + 3} textAnchor="end" className="font-mono" fontSize="8.8" fontWeight="800" fill="#0D9488" stroke="#FFFFFF" strokeWidth="2.6" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
                      PCP
                    </text>
                  </g>
                );
              }
              return null;
            })}

            {/* PUMP-SPECS-DRIVEN SCALED SRP INSERT PUMP HUNG/SEATED AT TARGET PSN (Rod String sits behind Pass 2 tools!) */}
            {computed.pumpSpecsSrp && !computed.srpRow && (() => {
              const psnSrp = computed.pumpSpecsSrp;
              if (routeCompletionToSt && stGeom && psnSrp.targetPsn.topDepthFt >= stGeom.winTopMd) {
                return (
                  <rect
                    x={CX - 3.6}
                    y={TOP_Y - 17}
                    width="7.2"
                    height="4.5"
                    rx="1"
                    fill="#5B21B6"
                    stroke="#0F172A"
                    strokeWidth="0.8"
                  />
                );
              }
              const psnL = stringLayout.get(psnSrp.targetPsn.id);
              if (!psnL) return null;
              const rawScaledH = Math.abs(
                depthToY(psnSrp.targetPsn.bottomDepthFt + psnSrp.pumpLengthFt) -
                  depthToY(psnSrp.targetPsn.bottomDepthFt)
              );
              const scaledPumpH = Math.max(15, Math.min(28, rawScaledH * 2.2 + 12));
              const isTopHd = psnSrp.seatMode === 'top_hold_down';
              const pumpTopY = isTopHd
                ? psnL.visBotY + 0.5
                : Math.max(TOP_Y + 18, psnL.visTopY - scaledPumpH);
              const pumpBotY = isTopHd
                ? Math.min(bottomY - 8, psnL.visBotY + scaledPumpH)
                : psnL.visTopY - 0.5;
              const actualPumpH = Math.max(14, pumpBotY - pumpTopY);
              const pumpCy = (pumpTopY + pumpBotY) / 2;
              // Slim insert-pump OD that fits neatly INSIDE the tubing & PSN bore!
              const srpHw = Math.max(4.4, Math.min(psnL.pipeHw - 0.5, psnL.toolHw * 0.52));
              const cupW = Math.min(psnL.toolHw - 1.5, srpHw + 1.6);

              return (
                <g>
                  {/* Surface Stuffing Box Cap above Wellhead/Tubing Hanger */}
                  <rect
                    x={CX - 3.6}
                    y={TOP_Y - 17}
                    width="7.2"
                    height="4.5"
                    rx="1"
                    fill="#5B21B6"
                    stroke="#0F172A"
                    strokeWidth="0.8"
                  />

                  {/* Proportionally Scaled Insert Rod Pump Barrel + Hold-Down Seating Collar */}
                  <g
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId('pump-specs-srp')}
                    onMouseLeave={() => setHoveredId(null)}
                  >
                    {/* Slim metallic insert pump barrel */}
                    <rect
                      x={CX - srpHw}
                      y={pumpTopY}
                      width={srpHw * 2}
                      height={actualPumpH}
                      rx="1.8"
                      fill="#6D28D9"
                      stroke={hoveredId === 'pump-specs-srp' ? '#2563EB' : '#1E1B4B'}
                      strokeWidth={hoveredId === 'pump-specs-srp' ? 1.8 : 1.05}
                    />
                    {/* Subtle metallic barrel sheen */}
                    <line
                      x1={CX - srpHw * 0.45}
                      y1={pumpTopY + 2}
                      x2={CX - srpHw * 0.45}
                      y2={pumpBotY - 2}
                      stroke="#DDD6FE"
                      strokeWidth="0.9"
                      opacity="0.55"
                    />
                    {/* Amber API 11AX Hold-Down Seating Collar interlocked at PSN shoulder */}
                    {isTopHd ? (
                      <polygon
                        points={`${CX - cupW},${psnL.visBotY - 1.2} ${CX + cupW},${psnL.visBotY - 1.2} ${CX + srpHw},${psnL.visBotY + 3.2} ${CX - srpHw},${psnL.visBotY + 3.2}`}
                        fill="#F59E0B"
                        stroke="#78350F"
                        strokeWidth="0.85"
                      />
                    ) : (
                      <polygon
                        points={`${CX - srpHw},${psnL.visTopY - 3.2} ${CX + srpHw},${psnL.visTopY - 3.2} ${CX + cupW},${psnL.visTopY + 1.2} ${CX - cupW},${psnL.visTopY + 1.2}`}
                        fill="#F59E0B"
                        stroke="#78350F"
                        strokeWidth="0.85"
                      />
                    )}
                    {/* Traveling & Standing Valve Balls */}
                    <circle
                      cx={CX}
                      cy={pumpTopY + (isTopHd ? Math.min(7, actualPumpH * 0.35) : Math.min(5, actualPumpH * 0.25))}
                      r="1.35"
                      fill="#FDE68A"
                      stroke="#1E1B4B"
                      strokeWidth="0.45"
                    />
                    <circle
                      cx={CX}
                      cy={pumpBotY - (!isTopHd ? Math.min(7, actualPumpH * 0.35) : Math.min(4.5, actualPumpH * 0.22))}
                      r="1.35"
                      fill="#FDE68A"
                      stroke="#1E1B4B"
                      strokeWidth="0.45"
                    />
                    {/* Clean side-aligned engineering micro tag so narrow scaled barrel stays sleek */}
                    <text
                      x={CX - Math.max(psnL.pipeHw, srpHw) - 4}
                      y={pumpCy + 3}
                      textAnchor="end"
                      className="font-mono"
                      fontSize="8.6"
                      fontWeight="800"
                      fill="#5B21B6"
                      stroke="#FFFFFF"
                      strokeWidth="2.6"
                      strokeLinejoin="round"
                      style={{ paintOrder: 'stroke' }}
                    >
                      SRP
                    </text>
                  </g>
                </g>
              );
            })()}

            {/* ============================================================== */}
            {/* SIDETRACK COMPLETION ROUTING (VERTICAL VIEW)                   */}
            {/* Smoothly routes Tubing, Cables, Rods, Packers & Pumps through  */}
            {/* the milled window into ST-1 when completionBranch='sidetrack'  */}
            {/* ============================================================== */}
            {routeCompletionToSt && stGeom && computed.eotFt > stGeom.winTopMd && (() => {
              const {
                winTopMd,
                getStHwAtMd,
                buildContinuousStPts,
                buildStPts,
                sampleStPtAtMd,
                offsetPath,
                ribbonPoly,
              } = stGeom;
              const stPipeHw = (odIn: number, md: number) => {
                const boreHw = getStHwAtMd(md);
                return Math.min(Math.max(2.2, boreHw - 2.0), Math.max(2.1, pipeHalfWidthSvg(odIn, 30) * 0.54));
              };
              const stToolHw = (odIn: number, kind: TubingComponentKind, md: number) => {
                const boreHw = getStHwAtMd(md);
                return Math.min(Math.max(3.6, boreHw - 1.2), Math.max(3.6, toolHalfWidthSvg(odIn, kind, 30) * 0.58));
              };

              const pipeRowsInSt = computed.tubing.filter(
                (r) =>
                  (r.kind === 'tubing' ||
                    r.kind === 'pup_joint' ||
                    r.kind === 'flow_coupling' ||
                    r.kind === 'blast_joint' ||
                    r.kind === 'expansion_joint' ||
                    r.kind === 'perf_sub' ||
                    r.kind === 'mud_anchor') &&
                  r.bottomDepthFt > winTopMd + 0.5
              );

              const toolRowsInSt = computed.tubing.filter(
                (r) =>
                  r.kind !== 'datum' &&
                  r.kind !== 'hanger' &&
                  r.kind !== 'tubing' &&
                  r.kind !== 'pup_joint' &&
                  r.kind !== 'flow_coupling' &&
                  r.kind !== 'blast_joint' &&
                  r.kind !== 'expansion_joint' &&
                  r.kind !== 'perf_sub' &&
                  r.kind !== 'mud_anchor' &&
                  (r.topDepthFt + r.bottomDepthFt) / 2 >= winTopMd - 0.5
              );

              const rodEndMd = computed.srpRow
                ? computed.srpRow.topDepthFt
                : computed.pumpSpecsSrp
                ? computed.pumpSpecsSrp.targetPsn.topDepthFt
                : computed.pcpRow
                ? computed.pcpRow.topDepthFt
                : 0;

              return (
                <g>
                  {/* Curved ST Pipe Segments */}
                  {pipeRowsInSt.map((row) => {
                    const segStart = Math.max(row.topDepthFt, winTopMd - 35);
                    const segPts =
                      row.topDepthFt < winTopMd
                        ? buildContinuousStPts(segStart, row.bottomDepthFt, 56)
                        : buildStPts(row.topDepthFt, Math.max(row.topDepthFt + 12, row.bottomDepthFt), 40);
                    if (segPts.length < 2) return null;
                    const midMd = (Math.max(winTopMd, row.topDepthFt) + row.bottomDepthFt) / 2;
                    const pHw = stPipeHw(getComponentOdInches(row), midMd);
                    const isSel = hoveredId === row.id || selectedElement?.id === row.id;
                    const fillCol =
                      row.kind === 'mud_anchor'
                        ? '#FEF3C7'
                        : row.kind === 'blast_joint'
                        ? '#CBD5E1'
                        : isSel
                        ? '#BAE6FD'
                        : '#E0F2FE';
                    const strokeCol = isSel ? '#1D4ED8' : `#${row.colorHex}`;
                    return (
                      <g
                        key={`vert-st-tbg-${row.id}`}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredId(row.id)}
                        onMouseLeave={() => setHoveredId(null)}
                        onClick={() => handleSelectSketchElement('tubing', row.id)}
                      >
                        <polygon points={ribbonPoly(segPts, -pHw, pHw)} fill={fillCol} />
                        <path d={offsetPath(segPts, -pHw)} fill="none" stroke={strokeCol} strokeWidth={isSel ? 2 : 1.25} />
                        <path d={offsetPath(segPts, pHw)} fill="none" stroke={strokeCol} strokeWidth={isSel ? 2 : 1.25} />
                      </g>
                    );
                  })}

                  {/* Curved ESP Cable Continuation into ST-1 */}
                  {computed.espRow && computed.espRow.topDepthFt > winTopMd && (() => {
                    const cPts = buildContinuousStPts(Math.max(0, winTopMd - 30), computed.espRow.topDepthFt, 44);
                    if (cPts.length < 2) return null;
                    const cOff = Math.min(getStHwAtMd(computed.espRow.topDepthFt) - 1.5, 5.2);
                    return (
                      <path
                        d={offsetPath(cPts, cOff)}
                        fill="none"
                        stroke="#C2410C"
                        strokeWidth="1.5"
                      />
                    );
                  })()}

                  {/* Curved SSSV Control Line Continuation into ST-1 */}
                  {sssvRow && sssvRow.topDepthFt > winTopMd && (() => {
                    const clPts = buildContinuousStPts(Math.max(0, winTopMd - 30), sssvRow.topDepthFt, 40);
                    if (clPts.length < 2) return null;
                    const cOff = Math.min(getStHwAtMd(sssvRow.topDepthFt) - 1.5, 5.2);
                    return (
                      <path
                        d={offsetPath(clPts, -cOff)}
                        fill="none"
                        stroke="#DC2626"
                        strokeWidth="1.2"
                        strokeDasharray="3 2"
                      />
                    );
                  })()}

                  {/* Curved Sucker Rod / PCP Drive Rod Continuation into ST-1 */}
                  {rodEndMd > winTopMd && (() => {
                    const rPts = buildContinuousStPts(Math.max(0, winTopMd - 30), rodEndMd, 44);
                    if (rPts.length < 2) return null;
                    return (
                      <path
                        d={offsetPath(rPts, 0)}
                        fill="none"
                        stroke={computed.pcpRow ? '#0F766E' : '#4C1D95'}
                        strokeWidth="1.9"
                      />
                    );
                  })()}

                  {/* Curved Tangent-Aligned ST Downhole Tools, Packers & Pumps */}
                  {toolRowsInSt.map((row) => {
                    const midMd = (row.topDepthFt + row.bottomDepthFt) / 2;
                    const pt = sampleStPtAtMd(midMd);
                    const boreHw = getStHwAtMd(midMd);
                    const tHw = stToolHw(getComponentOdInches(row), row.kind, midMd);
                    const isSel = hoveredId === row.id || selectedElement?.id === row.id;
                    const color = `#${row.colorHex}`;
                    return (
                      <g
                        key={`vert-st-tool-${row.id}`}
                        className="cursor-pointer"
                        transform={`translate(${pt.sx.toFixed(1)}, ${pt.sy.toFixed(1)}) rotate(${pt.angleDeg.toFixed(1)})`}
                        onMouseEnter={() => setHoveredId(row.id)}
                        onMouseLeave={() => setHoveredId(null)}
                        onClick={() => handleSelectSketchElement('tubing', row.id)}
                      >
                        {row.kind === 'packer' || row.kind === 'tac' ? (
                          <>
                            <rect
                              x={-(boreHw - 0.8)}
                              y="-6.5"
                              width={(boreHw - 0.8) * 2}
                              height="13"
                              rx="1.2"
                              fill={color}
                              stroke={isSel ? '#1D4ED8' : '#0F172A'}
                              strokeWidth={isSel ? 1.6 : 1}
                            />
                            <line x1={-(boreHw - 0.8)} y1="-6.5" x2={boreHw - 0.8} y2="6.5" stroke="#FFFFFF" strokeWidth="0.9" />
                            <line x1={boreHw - 0.8} y1="-6.5" x2={-(boreHw - 0.8)} y2="6.5" stroke="#FFFFFF" strokeWidth="0.9" />
                          </>
                        ) : row.kind === 'esp' ? (
                          <>
                            <rect x={-tHw} y="-14" width={tHw * 2} height="28" rx="1.6" fill="#2563EB" stroke={isSel ? '#1D4ED8' : '#0F172A'} strokeWidth="1" />
                            <text x="0" y="2" textAnchor="middle" fontSize="5.2" fontWeight="800" fill="#FFFFFF">ESP</text>
                          </>
                        ) : row.kind === 'srp' || row.kind === 'pcp' ? (
                          <>
                            <rect
                              x={-tHw}
                              y="-11"
                              width={tHw * 2}
                              height="22"
                              rx="1.5"
                              fill={row.kind === 'srp' ? '#7C3AED' : '#0D9488'}
                              stroke={isSel ? '#1D4ED8' : '#0F172A'}
                              strokeWidth="1"
                            />
                            <text x="0" y="2" textAnchor="middle" fontSize="5" fontWeight="800" fill="#FFFFFF">
                              {row.kind.toUpperCase()}
                            </text>
                          </>
                        ) : row.kind === 'psn' ? (
                          <>
                            <rect x={-tHw} y="-5.5" width={tHw * 2} height="11" rx="1.4" fill="#FDE68A" stroke="#B45309" strokeWidth="1.2" />
                            <text x="0" y="2" textAnchor="middle" fontSize="5" fontWeight="800" fill="#78350F">PSN</text>
                          </>
                        ) : (
                          <rect
                            x={-tHw}
                            y="-5.5"
                            width={tHw * 2}
                            height="11"
                            rx="1.4"
                            fill={color}
                            stroke={isSel ? '#1D4ED8' : '#0F172A'}
                            strokeWidth="1"
                          />
                        )}
                      </g>
                    );
                  })}
                </g>
              );
            })()}

            {/* PERFORATION JETS (Active vertical centerline: includes ST-1 perfs in Active-Straight ST mode!) */}
            {computed.perforations
              .filter((perf) =>
                isActiveStraightSt && stGeom
                  ? isItemOnSidetrack(perf.branch, activeSidetrack) || perf.fromFt < stGeom.winTopMd - 0.5
                  : !isItemOnSidetrack(perf.branch, activeSidetrack)
              )
              .map((perf) => {
              const pal = getPerfStatusPalette(perf.status);
              const y1 = depthToY(perf.fromFt);
              const y2 = depthToY(perf.toFt);
              const rawH = Math.max(0, y2 - y1);
              const trueH = Math.max(10, rawH);
              const topY = rawH < 10 ? (y1 + y2) / 2 - trueH / 2 : y1;
              const botY = topY + trueH;
              const perfHw = getBoreHwAtDepth((perf.fromFt + perf.toFt) / 2);
              const shotCount = Math.max(3, Math.min(22, Math.round(trueH / 7.2)));
              const jetHalf = Math.min(4.8, Math.max(2.6, (trueH / shotCount) * 0.48));
              const jetLen = Math.max(15, Math.min(26, perfHw * 0.78));
              const shots = Array.from({ length: shotCount }, (_, k) => {
                const frac = (k + 0.5) / shotCount;
                const sy = topY + frac * trueH;
                const shotMd = perf.fromFt + frac * Math.max(0, perf.toFt - perf.fromFt);
                const shotHw = getBoreHwAtDepth(shotMd);
                const sJetLen = Math.max(15, Math.min(26, shotHw * 0.78));
                return { sy, shotHw, sJetLen };
              });
              const active = hoveredId === perf.id || selectedElement?.id === perf.id;
              return (
                <g
                  key={perf.id}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredId(perf.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => handleSelectSketchElement('perf', perf.id)}
                >
                  {pal.isCemented && (
                    <>
                      {/* Squeezed-Cement Hatched Collar Behind Casing Across Exact True-Scaled Perforated Interval */}
                      <rect
                        x={CX - perfHw - jetLen}
                        y={topY}
                        width={jetLen}
                        height={trueH}
                        fill="url(#cad-perf-cement-hatch)"
                        stroke="#334155"
                        strokeWidth="1"
                      />
                      <rect
                        x={CX + perfHw}
                        y={topY}
                        width={jetLen}
                        height={trueH}
                        fill="url(#cad-perf-cement-hatch)"
                        stroke="#334155"
                        strokeWidth="1"
                      />
                    </>
                  )}
                  {shots.map(({ sy, shotHw, sJetLen }, sIdx) => (
                    <g key={sIdx}>
                      <polygon
                        points={`${CX - shotHw},${sy - jetHalf} ${CX - shotHw},${sy + jetHalf} ${CX - shotHw - sJetLen},${sy}`}
                        fill={
                          pal.isCemented
                            ? 'url(#cad-perf-cement-hatch)'
                            : pal.isProposed
                            ? '#FEF3C7'
                            : `#${pal.primaryHex}`
                        }
                        stroke={`#${pal.darkTextHex}`}
                        strokeDasharray={pal.isProposed ? '2 1' : undefined}
                        strokeWidth={active ? 1.25 : 0.85}
                      />
                      <polygon
                        points={`${CX + shotHw},${sy - jetHalf} ${CX + shotHw},${sy + jetHalf} ${CX + shotHw + sJetLen},${sy}`}
                        fill={
                          pal.isCemented
                            ? 'url(#cad-perf-cement-hatch)'
                            : pal.isProposed
                            ? '#FEF3C7'
                            : `#${pal.primaryHex}`
                        }
                        stroke={`#${pal.darkTextHex}`}
                        strokeDasharray={pal.isProposed ? '2 1' : undefined}
                        strokeWidth={active ? 1.25 : 0.85}
                      />
                    </g>
                  ))}
                </g>
              );
            })}

            {/* ONE clean sequential Zone Badge (A, B, C, D, E) per contiguous active zone group on the left */}
            {buildPerfDisplayGroups(
              computed.perforations.filter((p) =>
                isActiveStraightSt && stGeom
                  ? isItemOnSidetrack(p.branch, activeSidetrack) || p.fromFt < stGeom.winTopMd - 0.5
                  : !isItemOnSidetrack(p.branch, activeSidetrack)
              ),
              computed.barriers
            ).zoneGroups.map((zg) => {
              const firstP = zg.items[0];
              const lastP = zg.items[zg.items.length - 1];
              const pal = getPerfStatusPalette(firstP.status);
              const groupMidMd = (firstP.fromFt + lastP.toFt) / 2;
              const groupMidY = depthToY(groupMidMd);
              const gHw = getBoreHwAtDepth(groupMidMd);
              const gJetLen = Math.max(15, Math.min(26, gHw * 0.78));
              return (
                <text
                  key={`zbadge-${zg.startIndex}-${zg.code}`}
                  x={CX - gHw - gJetLen - 10}
                  y={groupMidY + 4.5}
                  textAnchor="middle"
                  className="font-mono"
                  fontSize="13.5"
                  fontWeight="800"
                  fill={`#${pal.primaryHex}`}
                >
                  {zg.code}
                </text>
              );
            })}

            {/* DOWNHOLE BARRIERS & PLUGS (Active centerline: ST-1 barriers + above-window parent barriers in Active-Straight ST mode!) */}
            {computed.barriers
              .filter((bar) =>
                isActiveStraightSt && stGeom
                  ? isItemOnSidetrack(bar.branch, activeSidetrack) || bar.topDepthFt < stGeom.winTopMd - 1
                  : !isItemOnSidetrack(bar.branch, activeSidetrack)
              )
              .map((bar) => {
              const y1 = depthToY(bar.topDepthFt);
              const y2 = depthToY(bar.bottomDepthFt);
              const active = hoveredId === bar.id;
              const isSel = active || selectedElement?.id === bar.id;
              const barHw = getBoreHwAtDepth(bar.topDepthFt);

              if (bar.kind === 'cement_plug') {
                const effTopFt =
                  stGeom && bar.topDepthFt >= stGeom.winTopMd - 1
                    ? Math.max(bar.topDepthFt, stGeom.whipBaseMdFt)
                    : bar.topDepthFt;
                const effY1 = depthToY(effTopFt);
                const effBotFt =
                  bar.bottomDepthFt > effTopFt
                    ? bar.bottomDepthFt
                    : Math.max(effTopFt + 100, sortedCasings[sortedCasings.length - 1]?.shoeDepthFt ?? effTopFt + 100);
                const effY2 = Math.max(effY1 + 16, depthToY(effBotFt));
                const resolvedBotFt =
                  bar.bottomDepthFt > effTopFt
                    ? bar.bottomDepthFt
                    : effTopFt + ((effY2 - effY1) / Math.max(1, plotH)) * maxDepthFt;
                const polyPts = buildSteppedPlugPolygon(effTopFt, resolvedBotFt, 1.5);
                return (
                  <g
                    key={bar.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(bar.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('barrier', bar.id)}
                  >
                    <polygon
                      points={polyPts}
                      fill="url(#cad-plug-hatch)"
                      stroke={isSel ? '#1D4ED8' : '#0F172A'}
                      strokeWidth={isSel ? 2 : 1.2}
                    />
                    <line x1={CX - barHw} y1={y1} x2={CX + barHw} y2={y1} stroke="#0F172A" strokeWidth="2" />
                  </g>
                );
              }

              if (bar.kind === 'bridge_plug') {
                const { visY, bpHalfH, capH } = getBarrierVisualLayout(bar);
                const bpHalf = Math.max(6, barHw - 1);
                const plugTopY = visY - bpHalfH;
                const plugH = bpHalfH * 2;
                return (
                  <g
                    key={bar.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(bar.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('barrier', bar.id)}
                  >
                    {capH > 0 && (
                      <rect
                        x={CX - bpHalf}
                        y={plugTopY - capH}
                        width={bpHalf * 2}
                        height={capH}
                        fill="url(#cad-plug-hatch)"
                        stroke="#475569"
                        strokeWidth="0.9"
                      />
                    )}
                    <rect
                      x={CX - bpHalf}
                      y={plugTopY}
                      width={bpHalf * 2}
                      height={plugH}
                      fill="#1E293B"
                      stroke={isSel ? '#2563EB' : '#0F172A'}
                      strokeWidth={isSel ? 1.8 : 1.1}
                    />
                    <line x1={CX - bpHalf + 1} y1={plugTopY} x2={CX + bpHalf - 1} y2={plugTopY + plugH} stroke="#94A3B8" strokeWidth="1.05" />
                    <line x1={CX + bpHalf - 1} y1={plugTopY} x2={CX - bpHalf + 1} y2={plugTopY + plugH} stroke="#94A3B8" strokeWidth="1.05" />
                    <rect x={CX - barHw - 1} y={visY - 3.5} width="3" height="7" fill="#0F172A" />
                    <rect x={CX + barHw - 2} y={visY - 3.5} width="3" height="7" fill="#0F172A" />
                    <text x={CX - barHw - 6} y={visY + 3} textAnchor="end" className="font-mono" fontSize="8.8" fontWeight="800" fill="#1E293B" stroke="#FFFFFF" strokeWidth="2.6" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
                      BP
                    </text>
                  </g>
                );
              }

              if (bar.kind === 'cement_retainer') {
                const { visY, bpHalfH } = getBarrierVisualLayout(bar);
                const crHalf = Math.max(6, barHw - 1);
                return (
                  <g
                    key={bar.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(bar.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('barrier', bar.id)}
                  >
                    <rect
                      x={CX - crHalf}
                      y={visY - bpHalfH}
                      width={crHalf * 2}
                      height={bpHalfH * 2}
                      fill="#475569"
                      stroke={isSel ? '#1D4ED8' : '#0F172A'}
                      strokeWidth={isSel ? 2 : 1.1}
                    />
                    <circle cx={CX} cy={visY} r="2.8" fill="#F8FAFC" stroke="#0F172A" strokeWidth="0.9" />
                    <text x={CX - barHw - 6} y={visY + 3} textAnchor="end" className="font-mono" fontSize="8.8" fontWeight="800" fill="#334155" stroke="#FFFFFF" strokeWidth="2.6" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
                      CR
                    </text>
                  </g>
                );
              }

              // Tubing Plug (sized strictly to enclosing tubing ID at setting depth)
              const tbgAtPlug = computed.tubing.find(
                (t) =>
                  t.kind !== 'datum' &&
                  t.kind !== 'hanger' &&
                  bar.topDepthFt >= t.topDepthFt - 0.5 &&
                  bar.topDepthFt <= t.bottomDepthFt + 0.5
              );
              const tbgPlugLayout = tbgAtPlug ? stringLayout.get(tbgAtPlug.id) : undefined;
              const tPlugHw = tbgPlugLayout
                ? Math.max(3.8, Math.min(barHw - 2, tbgPlugLayout.pipeHw - 0.6))
                : Math.min(6, barHw - 2);
              return (
                <g
                  key={bar.id}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredId(bar.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => handleSelectSketchElement('barrier', bar.id)}
                >
                  <rect
                    x={CX - tPlugHw}
                    y={y1 - 5}
                    width={tPlugHw * 2}
                    height="10"
                    rx="1.5"
                    fill="#334155"
                    stroke={isSel ? '#1D4ED8' : '#0F172A'}
                    strokeWidth={isSel ? 2 : 1.1}
                  />
                </g>
              );
            })}

            {/* OPEN HOLE SECTIONS — Organic Jagged Rock Walls, Step-Down Shoulders, TD Cap & Clickable Labels */}
            {openHoleGeoms.map((ohg, ohIdx) => {
              if (ohg.span <= 4) return null;
              if (isActiveStraightSt && stGeom && ohg.oh.topDepthFt >= stGeom.winTopMd - 0.5) return null;
              const oh = ohg.oh;
              const isOnlyOh = openHoleGeoms.length === 1;
              const calloutId = isOnlyOh ? 'open-hole' : `open-hole-${oh.id}`;
              const cleanSize = oh.size.trim().endsWith('"') ? oh.size.trim() : `${oh.size.trim()}"`;
              const ohDefaultTitle = `${cleanSize} OH`;
              const ohDefaultSub =
                oh.formation?.trim() ||
                (isOnlyOh ? computed.header.targetFormation : `${oh.topDepthFt.toLocaleString()}'–${oh.bottomDepthFt.toLocaleString()}'`);
              const ohOv = computed.calloutOverrides?.[calloutId];
              const ohTitle = ohOv?.title?.trim() || ohDefaultTitle;
              const ohSub = ohOv?.sub?.trim() || ohDefaultSub;
              const prevOhg = ohIdx > 0 ? openHoleGeoms[ohIdx - 1] : null;
              const isDeepest = ohIdx === openHoleGeoms.length - 1;
              // Place label inside the unobstructed portion below deepest overlapping casing shoe if possible
              const deepestOverlapShoeY = sortedCasings.reduce((maxY, csg) => {
                const runInfo = getCasingRunInfo(csg);
                const cTop = runInfo.isLiner ? runInfo.topDepthFt : 0;
                if (oh.topDepthFt < csg.shoeDepthFt && oh.bottomDepthFt > cTop) {
                  return Math.max(maxY, depthToY(csg.shoeDepthFt));
                }
                return maxY;
              }, ohg.topY);
              const labelTopY = Math.min(ohg.botY, Math.max(ohg.topY, deepestOverlapShoeY));
              const labelSpan = ohg.botY - labelTopY;
              const labelMidY = (labelTopY + ohg.botY) / 2;

              return (
                <g
                  key={`oh-fg-${oh.id}`}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredId('td')}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() =>
                    setEditingCallout({
                      id: calloutId,
                      defaultTitle: ohDefaultTitle,
                      defaultSub: ohDefaultSub,
                      titleDraft: ohTitle,
                      subDraft: ohSub,
                    })
                  }
                >
                  <title>{`${ohTitle} (${oh.topDepthFt.toLocaleString()}'–${oh.bottomDepthFt.toLocaleString()}' MD) — click to edit label`}</title>
                  {/* Step-down rock shoulder where upper open hole meets a narrower/wider lower section */}
                  {prevOhg && Math.abs(prevOhg.ohHw - ohg.ohHw) > 1.5 && Math.abs(ohg.topY - prevOhg.botY) < 6 && (
                    <>
                      <line
                        x1={CX - Math.max(prevOhg.ohHw, ohg.ohHw)}
                        y1={ohg.topY}
                        x2={CX - Math.min(prevOhg.ohHw, ohg.ohHw)}
                        y2={ohg.topY}
                        stroke="#334155"
                        strokeWidth="2"
                      />
                      <line
                        x1={CX + Math.min(prevOhg.ohHw, ohg.ohHw)}
                        y1={ohg.topY}
                        x2={CX + Math.max(prevOhg.ohHw, ohg.ohHw)}
                        y2={ohg.topY}
                        stroke="#334155"
                        strokeWidth="2"
                      />
                    </>
                  )}
                  <path
                    d={ohg.leftPath}
                    fill="none"
                    stroke="#334155"
                    strokeWidth="1.9"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                  <path
                    d={ohg.rightPath}
                    fill="none"
                    stroke="#334155"
                    strokeWidth="1.9"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                  {isDeepest && (
                    <line
                      x1={CX - ohg.ohHw - 8}
                      y1={ohg.botY}
                      x2={CX + ohg.ohHw + 8}
                      y2={ohg.botY}
                      stroke="#0F172A"
                      strokeWidth="2.5"
                    />
                  )}
                  {labelSpan >= 24 && (() => {
                    const isNarrowOh = ohg.ohHw < 22;
                    const titleFontSize = ohg.ohHw >= 34 ? 10.5 : ohg.ohHw >= 26 ? 9 : 7.8;
                    const subFontSize = ohg.ohHw >= 34 ? 9.4 : ohg.ohHw >= 26 ? 8.2 : 7.2;
                    const showSub = Boolean(ohSub && labelSpan >= 40);
                    const haloStyle = { paintOrder: 'stroke' as const };
                    if (isNarrowOh) {
                      const wallRightX = CX + ohg.ohHw + 3.5;
                      const tickEndX = wallRightX + 6;
                      const textX = tickEndX + 2.5;
                      return (
                        <g>
                          <line
                            x1={wallRightX}
                            y1={labelMidY}
                            x2={tickEndX}
                            y2={labelMidY}
                            stroke="#475569"
                            strokeWidth="1"
                          />
                          <circle cx={wallRightX} cy={labelMidY} r="1.3" fill="#475569" />
                          <text
                            x={textX}
                            y={showSub ? labelMidY - 1.5 : labelMidY + 3}
                            textAnchor="start"
                            className="font-mono"
                            fontSize={titleFontSize}
                            fontWeight="800"
                            fill="#1E293B"
                            stroke="#FFFFFF"
                            strokeWidth="3"
                            strokeLinejoin="round"
                            style={haloStyle}
                          >
                            {ohTitle}
                          </text>
                          {showSub && (
                            <text
                              x={textX}
                              y={labelMidY + 9}
                              textAnchor="start"
                              className="font-mono"
                              fontSize={subFontSize}
                              fontWeight="700"
                              fill="#334155"
                              stroke="#FFFFFF"
                              strokeWidth="3"
                              strokeLinejoin="round"
                              style={haloStyle}
                            >
                              {ohSub}
                            </text>
                          )}
                        </g>
                      );
                    }
                    return (
                      <>
                        <text
                          x={CX}
                          y={showSub ? labelMidY - 2 : labelMidY + 3}
                          textAnchor="middle"
                          className="font-mono"
                          fontSize={titleFontSize}
                          fontWeight="800"
                          fill="#1E293B"
                          stroke="#FFFFFF"
                          strokeWidth="3"
                          strokeLinejoin="round"
                          style={haloStyle}
                        >
                          {ohTitle}
                        </text>
                        {showSub && (
                          <text
                            x={CX}
                            y={labelMidY + 11}
                            textAnchor="middle"
                            className="font-mono"
                            fontSize={subFontSize}
                            fontWeight="700"
                            fill="#334155"
                            stroke="#FFFFFF"
                            strokeWidth="3"
                            strokeLinejoin="round"
                            style={haloStyle}
                          >
                            {ohSub}
                          </text>
                        )}
                      </>
                    );
                  })()}
                </g>
              );
            })}

            {/* CALLOUT LEADER LINES (Click ANY label to edit its text directly on the sketch!) */}
            {liveCallouts.map((c) => {
              const active = hoveredId === c.hoverKey || editingCallout?.id === c.id;
              const color = `#${c.colorHex}`;
              // Active-Straight ST shifts centerline to CX = 188 -> callouts sit cleanly in x = 264..439!
              // Dual-Branch ST curves right -> callouts sit cleanly in x = 288..452!
              // Transparent non-active fill + crisp white text halo guarantees NO opaque box ever covers a wellbore wall!
              const hasSt = Boolean(activeSidetrack && stGeom);
              const elbowX = isActiveStraightSt ? 254 : hasSt ? 280 : 224;
              const labelX = isActiveStraightSt ? 262 : hasSt ? 288 : 236;
              const boxWidth = isActiveStraightSt ? 176 : hasSt ? 164 : 203;
              const maxTitleLen = isActiveStraightSt ? 26 : hasSt ? 24 : 29;
              const maxSubLen = isActiveStraightSt ? 31 : hasSt ? 28 : 35;
              const displayTitle =
                c.title.length > maxTitleLen ? `${c.title.slice(0, maxTitleLen - 1)}…` : c.title;
              const subLines = c.renderSubLines ?? [c.sub];
              const lineStep = 12.2;
              const boxH = 22 + subLines.length * lineStep;
              const anchors =
                c.extraAnchors && c.extraAnchors.length > 0
                  ? c.extraAnchors
                  : [{ xFrom: c.xFrom, trueY: c.trueY, colorHex: c.colorHex }];

              return (
                <g
                  key={c.id}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredId(c.hoverKey)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() =>
                    setEditingCallout({
                      id: c.id,
                      category: c.category,
                      hoverKey: c.hoverKey,
                      defaultTitle: c.defaultTitle,
                      defaultSub: c.defaultSub,
                      titleDraft: c.title,
                      subDraft: c.sub,
                    })
                  }
                >
                  <title>Click to edit label text directly</title>
                  {anchors.map((an, aIdx) => {
                    const anColor = `#${an.colorHex}`;
                    const midElbowX = Math.min(labelX - 7, Math.max(elbowX, an.xFrom + 4));
                    return (
                      <g key={aIdx}>
                        <polyline
                          points={`${an.xFrom},${an.trueY} ${midElbowX},${an.trueY} ${labelX - 6},${c.labelY} ${labelX - 2},${c.labelY}`}
                          fill="none"
                          stroke={anColor}
                          strokeWidth={active ? 2.3 : 1.35}
                          strokeOpacity={active ? 1 : 0.85}
                        />
                        <circle cx={an.xFrom} cy={an.trueY} r={active ? 3.8 : 2.5} fill={anColor} />
                      </g>
                    );
                  })}
                  <rect
                    x={labelX - 2}
                    y={c.labelY - 15.5}
                    width={boxWidth}
                    height={boxH}
                    rx="2"
                    fill={
                      editingCallout?.id === c.id
                        ? '#DBEAFE'
                        : active
                        ? '#EFF6FF'
                        : hasSt
                        ? 'transparent'
                        : '#FFFFFF'
                    }
                    fillOpacity={active ? 0.98 : hasSt ? 0 : 0.92}
                    stroke={editingCallout?.id === c.id ? '#2563EB' : active ? color : c.hasOverride ? '#94A3B8' : 'transparent'}
                    strokeDasharray={c.hasOverride && !active ? '2 2' : undefined}
                    strokeWidth={editingCallout?.id === c.id ? 1.5 : 1}
                  />
                  <text
                    x={labelX + 2}
                    y={c.labelY - 1.5}
                    className="font-sans"
                    fontSize={hasSt ? '11.2' : '11.6'}
                    fontWeight="800"
                    fill={active ? color : '#0F172A'}
                    stroke={hasSt && !active ? '#FFFFFF' : undefined}
                    strokeWidth={hasSt && !active ? '2.8' : undefined}
                    strokeLinejoin="round"
                    style={hasSt && !active ? { paintOrder: 'stroke' } : undefined}
                  >
                    {displayTitle}
                  </text>
                  {subLines.map((line, lIdx) => {
                    const displayLine =
                      line.length > maxSubLen ? `${line.slice(0, maxSubLen - 1)}…` : line;
                    return (
                      <text
                        key={lIdx}
                        x={labelX + 2}
                        y={c.labelY + 12.5 + lIdx * lineStep}
                        className="font-mono"
                        fontSize={hasSt ? '9.4' : '9.8'}
                        fontWeight="700"
                        fill="#334155"
                        stroke={hasSt && !active ? '#FFFFFF' : undefined}
                        strokeWidth={hasSt && !active ? '2.4' : undefined}
                        strokeLinejoin="round"
                        style={hasSt && !active ? { paintOrder: 'stroke' } : undefined}
                      >
                        {displayLine}
                      </text>
                    );
                  })}
                </g>
              );
            })}
            </>
            )}

            {/* RIGHT PANEL: DATUM KPI CARDS */}
            <g>
              {[
                { label: 'KELLY BUSHING (KB)', value: `${computed.header.kbFt} ft`, x: 456, w: 146, accent: '#0F172A' },
                { label: 'GROUND LEVEL (GL)', value: `${computed.header.glFt} ft`, x: 612, w: 146, accent: '#0F172A' },
                { label: 'RKB (KB − GL)', value: `${computed.header.rkbFt} ft`, x: 768, w: 146, accent: '#0F172A' },
                { label: 'END OF STRING', value: `${computed.eotFt.toLocaleString(undefined, { maximumFractionDigits: 2 })} ft MD`, x: 924, w: 152, accent: '#1D4ED8' },
              ].map((cell) => (
                <g key={cell.label}>
                  <rect x={cell.x} y="168" width={cell.w} height="58" rx="4" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="1.2" />
                  <text x={cell.x + 11} y="188" className="font-mono" fontSize="9.8" fontWeight="800" fill="#334155">
                    {cell.label}
                  </text>
                  <text x={cell.x + 11} y="214" className="font-mono" fontSize="15.5" fontWeight="800" fill={cell.accent}>
                    {cell.value}
                  </text>
                </g>
              ))}
            </g>

            {/* TABLE 1: TUBING & ARTIFICIAL LIFT STRING */}
            <g>
              <text x="456" y="262" className="font-display" fontSize="14.5" fontWeight="800" fill="#0F172A">
                {computed.labels.tubingTableTitle} ({computed.activeLiftType})
              </text>
              <rect x="456" y={tbgTableTop} width="620" height="36" fill="#0F172A" />
              {[
                { label: 'Item', x: 476, anchor: 'middle' as const },
                { label: 'Jts', x: 511, anchor: 'middle' as const },
                { label: 'Component Description', x: 534, anchor: 'start' as const },
                { label: 'Min ID', x: 806, anchor: 'end' as const },
                { label: 'Drift', x: 862, anchor: 'end' as const },
                { label: 'Max OD', x: 920, anchor: 'end' as const },
                { label: 'Len (ft)', x: 988, anchor: 'end' as const },
                { label: 'Top (MD)', x: 1066, anchor: 'end' as const },
              ].map((col) => (
                <text key={col.label} x={col.x} y={tbgTableTop + 23} textAnchor={col.anchor} className="font-sans" fontSize="10.8" fontWeight="800" fill="#FFFFFF">
                  {col.label}
                </text>
              ))}

              {computed.tubing.map((row, idx) => {
                const rowY = tbgTableTop + 36 + idx * tbgRowH;
                const active = hoveredId === row.id;
                const driftDisplay = resolveToolDriftIdIn(row);
                const fill = active
                  ? '#DBEAFE'
                  : row.kind === 'psn'
                  ? '#FEF9C3'
                  : row.kind === 'esp' || row.kind === 'srp' || row.kind === 'pcp'
                  ? '#EFF6FF'
                  : idx % 2 === 0
                  ? '#FFFFFF'
                  : '#F8FAFC';

                return (
                  <g
                    key={row.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredId(row.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleSelectSketchElement('tubing', row.id)}
                  >
                    <rect x="456" y={rowY} width="620" height={tbgRowH} fill={fill} stroke="#94A3B8" strokeWidth="0.85" />
                    <rect x="461" y={rowY + 4} width="30" height={tbgRowH - 8} rx="2.5" fill={`#${row.colorHex}`} />
                    <text x="476" y={rowY + tbgRowH * 0.65} textAnchor="middle" className="font-mono" fontSize="10.8" fontWeight="800" fill="#FFFFFF">
                      {row.itemNo}
                    </text>
                    <text x="511" y={rowY + tbgRowH * 0.65} textAnchor="middle" className="font-mono" fontSize="11" fontWeight="700" fill="#0F172A">
                      {row.joints}
                    </text>
                    {(() => {
                      const descFull =
                        row.description +
                        (row.kind === 'ssd' ? ` (${row.valveState === 'open' ? 'Open' : 'Closed'})` : '');
                      const descFontSize =
                        descFull.length > 48 ? 8.1 : descFull.length > 36 ? 9.3 : 11;
                      const descDisplay = descFull.length > 62 ? `${descFull.slice(0, 61)}…` : descFull;
                      return (
                        <text
                          x="534"
                          y={rowY + tbgRowH * 0.65}
                          className="font-sans"
                          fontSize={descFontSize}
                          fontWeight={row.kind !== 'tubing' && row.kind !== 'datum' ? '800' : '700'}
                          fill="#0F172A"
                        >
                          {descDisplay}
                        </text>
                      );
                    })()}
                    <text x="806" y={rowY + tbgRowH * 0.65} textAnchor="end" className="font-mono" fontSize="11" fontWeight="700" fill="#1E293B">
                      {row.minId}
                    </text>
                    <text x="862" y={rowY + tbgRowH * 0.65} textAnchor="end" className="font-mono" fontSize="11" fontWeight="800" fill={driftDisplay !== '—' ? '#92400E' : '#94A3B8'}>
                      {driftDisplay}
                    </text>
                    <text x="920" y={rowY + tbgRowH * 0.65} textAnchor="end" className="font-mono" fontSize="11" fontWeight="700" fill="#0F172A">
                      {row.maxOd}
                    </text>
                    <text x="988" y={rowY + tbgRowH * 0.65} textAnchor="end" className="font-mono" fontSize="11.2" fontWeight="800" fill={row.kind === 'esp' && computed.espLengthAutoLinked ? '#1D4ED8' : '#0F172A'}>
                      {row.lengthFt.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                    </text>
                    <text x="1066" y={rowY + tbgRowH * 0.65} textAnchor="end" className="font-mono" fontSize="11.2" fontWeight="800" fill="#0F172A">
                      {row.topDepthFt.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                    </text>
                  </g>
                );
              })}

              <rect x="456" y={eotFooterY} width="620" height="32" fill="#E2E8F0" stroke="#0F172A" strokeWidth="1.2" />
              <text x="548" y={eotFooterY + 21} className="font-display" fontSize="12.2" fontWeight="800" fill="#0F172A">
                {computed.labels.eotFooterLabel}
              </text>
              <text x="1066" y={eotFooterY + 21} textAnchor="end" className="font-mono" fontSize="13.5" fontWeight="800" fill="#1D4ED8">
                {computed.eotFt.toLocaleString(undefined, { maximumFractionDigits: 2 })}&apos; MD
              </text>
            </g>

            {/* TABLE 2: CASING ARCHITECTURE */}
            <g>
              <text x="456" y={csgTitleY} className="font-display" fontSize="14.5" fontWeight="800" fill="#0F172A">
                {computed.labels.casingTableTitle}
              </text>
              <rect x="456" y={csgHeaderY} width="620" height="32" fill="#1E293B" />
              {[
                { label: 'Size (in)', x: 506, anchor: 'middle' as const },
                { label: 'Wt (ppf)', x: 606, anchor: 'middle' as const },
                { label: 'Grade', x: 706, anchor: 'middle' as const },
                { label: 'Shoe Depth (MD)', x: 846, anchor: 'end' as const },
                { label: 'Top', x: 944, anchor: 'middle' as const },
                { label: 'Drift ID', x: 1064, anchor: 'end' as const },
              ].map((col) => (
                <text key={col.label} x={col.x} y={csgHeaderY + 21} textAnchor={col.anchor} className="font-sans" fontSize="11.2" fontWeight="800" fill="#FFFFFF">
                  {col.label}
                </text>
              ))}

              {totalCasingRows === 0 ? (
                <g>
                  <rect x="456" y={csgHeaderY + 32} width="620" height={csgRowH} fill="#F8FAFC" stroke="#94A3B8" strokeWidth="0.85" />
                  <text x="766" y={csgHeaderY + 32 + 20} textAnchor="middle" className="font-sans" fontSize="11.5" fontWeight="600" fill="#64748B">
                    No casing strings added yet — add casings from the Well &amp; Casing editor
                  </text>
                </g>
              ) : (
                <>
                  {computed.casings.map((csg, idx) => {
                    const rowY = csgHeaderY + 32 + idx * csgRowH;
                    const active = hoveredId === csg.id;
                    return (
                      <g
                        key={csg.id}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredId(csg.id)}
                        onMouseLeave={() => setHoveredId(null)}
                        onClick={() => handleSelectSketchElement('casing', csg.id)}
                      >
                        <rect x="456" y={rowY} width="620" height={csgRowH} fill={active ? '#DBEAFE' : idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC'} stroke="#94A3B8" strokeWidth="0.85" />
                        <rect x="468" y={rowY + 4} width="76" height={csgRowH - 8} rx="2.5" fill={`#${csg.colorHex}`} />
                        <text x="506" y={rowY + 20.5} textAnchor="middle" className="font-mono" fontSize="11.5" fontWeight="800" fill="#FFFFFF">
                          {csg.size}
                        </text>
                        <text x="606" y={rowY + 20.5} textAnchor="middle" className="font-mono" fontSize="12" fontWeight="700" fill="#0F172A">
                          {csg.weightPpf}
                        </text>
                        <text x="706" y={rowY + 20.5} textAnchor="middle" className="font-mono" fontSize="12" fontWeight="800" fill="#0F172A">
                          {csg.grade}
                        </text>
                        <text x="846" y={rowY + 20.5} textAnchor="end" className="font-mono" fontSize="12" fontWeight="800" fill="#0F172A">
                          {csg.shoeDepthFt.toLocaleString()}&apos;
                        </text>
                        <text x="944" y={rowY + 20.5} textAnchor="middle" className="font-sans" fontSize="11" fontWeight="700" fill={getCasingRunInfo(csg).isLiner ? '#1D4ED8' : '#1E293B'}>
                          {getCasingRunInfo(csg).displayTop}
                        </text>
                        <text x="1064" y={rowY + 20.5} textAnchor="end" className="font-mono" fontSize="11.5" fontWeight="700" fill="#1E293B">
                          {csg.driftIdIn || '—'}
                        </text>
                      </g>
                    );
                  })}
                  {sidetrackCasings.map((csg, stIdx) => {
                    const rowIdx = computed.casings.length + stIdx;
                    const rowY = csgHeaderY + 32 + rowIdx * csgRowH;
                    const stTag = activeSidetrack?.label || 'ST-1';
                    return (
                      <g key={`tbl-st-${csg.id}`}>
                        <rect x="456" y={rowY} width="620" height={csgRowH} fill="#F0FDFA" stroke="#5EEAD4" strokeWidth="0.9" />
                        <rect x="468" y={rowY + 3} width="76" height={csgRowH - 6} rx="2.5" fill={`#${csg.colorHex}`} />
                        <text x="506" y={rowY + 14.5} textAnchor="middle" className="font-mono" fontSize="9.8" fontWeight="800" fill="#FFFFFF">
                          {csg.size}
                        </text>
                        <text x="506" y={rowY + 24.5} textAnchor="middle" className="font-mono" fontSize="8.6" fontWeight="800" fill="#CCFBF1">
                          [{stTag}]
                        </text>
                        <text x="606" y={rowY + 20.5} textAnchor="middle" className="font-mono" fontSize="12" fontWeight="700" fill="#0F172A">
                          {csg.weightPpf}
                        </text>
                        <text x="706" y={rowY + 20.5} textAnchor="middle" className="font-mono" fontSize="12" fontWeight="800" fill="#0F172A">
                          {csg.grade}
                        </text>
                        <text x="846" y={rowY + 20.5} textAnchor="end" className="font-mono" fontSize="12" fontWeight="800" fill="#0F766E">
                          {csg.shoeDepthFt.toLocaleString()}&apos;
                        </text>
                        <text x="944" y={rowY + 20.5} textAnchor="middle" className="font-sans" fontSize="10.8" fontWeight="700" fill="#0F766E">
                          {getCasingRunInfo(csg).displayTop}
                        </text>
                        <text x="1064" y={rowY + 20.5} textAnchor="end" className="font-mono" fontSize="11.5" fontWeight="700" fill="#1E293B">
                          {csg.driftIdIn || '—'}
                        </text>
                      </g>
                    );
                  })}
                </>
              )}
            </g>

            {/* TABLE 3: PERFORATION INTERVALS (Green = Producing, Gray = Isolated, Amber = Proposed) */}
            <g>
              <text x="456" y={perfTitleY} className="font-display" fontSize="14.5" fontWeight="800" fill="#14532D">
                {computed.labels.perfTableTitle}
              </text>
              <rect x="456" y={perfHeaderY} width="620" height="32" fill="#14532D" />
              {[
                { label: 'ID', x: 486, anchor: 'middle' as const },
                { label: 'Formation / Zone', x: 524, anchor: 'start' as const },
                { label: 'From (MD)', x: 760, anchor: 'end' as const },
                { label: 'To (MD)', x: 856, anchor: 'end' as const },
                { label: 'Net (ft)', x: 952, anchor: 'end' as const },
                { label: 'Status', x: 1064, anchor: 'end' as const },
              ].map((col) => (
                <text key={col.label} x={col.x} y={perfHeaderY + 21} textAnchor={col.anchor} className="font-sans" fontSize="11.2" fontWeight="800" fill="#FFFFFF">
                  {col.label}
                </text>
              ))}

              {(() => {
                const perfTblDisp = buildPerfDisplayGroups(computed.perforations, computed.barriers);
                return (
                  <>
                    {computed.perforations.map((perf, idx) => {
                      const pal = getPerfStatusPalette(perf.status);
                      const rowY = perfHeaderY + 32 + idx * perfRowH;
                      const active = hoveredId === perf.id || selectedElement?.id === perf.id;
                      return (
                        <g
                          key={perf.id}
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredId(perf.id)}
                          onMouseLeave={() => setHoveredId(null)}
                          onClick={() => handleSelectSketchElement('perf', perf.id)}
                        >
                          <rect
                            x="512"
                            y={rowY}
                            width="454"
                            height={perfRowH}
                            fill={active ? '#DBEAFE' : `#${pal.bandFillHex}`}
                            stroke={`#${pal.primaryHex}`}
                            strokeWidth="0.9"
                          />
                          <text
                            x="524"
                            y={rowY + perfRowH * 0.65}
                            className="font-display"
                            fontSize="12.2"
                            fontWeight="800"
                            fill={`#${pal.darkTextHex}`}
                          >
                            {isItemOnSidetrack(perf.branch, activeSidetrack)
                              ? `[${activeSidetrack?.label || 'ST-1'}] ${perf.zone}`
                              : perf.zone}
                          </text>
                          <text x="760" y={rowY + perfRowH * 0.65} textAnchor="end" className="font-mono" fontSize="11.8" fontWeight="800" fill={`#${pal.darkTextHex}`}>
                            {perf.fromFt.toLocaleString()}&apos;
                          </text>
                          <text x="856" y={rowY + perfRowH * 0.65} textAnchor="end" className="font-mono" fontSize="11.8" fontWeight="800" fill={`#${pal.darkTextHex}`}>
                            {perf.toFt.toLocaleString()}&apos;
                          </text>
                          <text x="952" y={rowY + perfRowH * 0.65} textAnchor="end" className="font-mono" fontSize="11.8" fontWeight="800" fill={`#${pal.primaryHex}`}>
                            {perf.intervalFt} ft
                          </text>
                        </g>
                      );
                    })}
                    {/* Vertically merged Zone ID cells (A, B, C, D, E) */}
                    {perfTblDisp.rowMeta.map((rm, idx) => {
                      if (!rm.zoneGroupStart) return null;
                      const perf = computed.perforations[idx];
                      const pal = getPerfStatusPalette(perf.status);
                      const cellY = perfHeaderY + 32 + idx * perfRowH;
                      const cellH = rm.zoneGroupSpan * perfRowH;
                      return (
                        <g key={`tid-${idx}`}>
                          <rect
                            x="456"
                            y={cellY}
                            width="56"
                            height={cellH}
                            fill={`#${pal.primaryHex}`}
                            stroke="#FFFFFF"
                            strokeWidth="0.9"
                          />
                          <text
                            x="484"
                            y={cellY + cellH / 2 + 4.5}
                            textAnchor="middle"
                            className="font-mono"
                            fontSize="12.5"
                            fontWeight="800"
                            fill="#FFFFFF"
                          >
                            {rm.displayCode}
                          </text>
                        </g>
                      );
                    })}
                    {/* Vertically merged Status cells (e.g. Producing | Isolated by BP) */}
                    {perfTblDisp.rowMeta.map((rm, idx) => {
                      if (!rm.statusGroupStart) return null;
                      const perf = computed.perforations[idx];
                      const pal = getPerfStatusPalette(perf.status);
                      const cellY = perfHeaderY + 32 + idx * perfRowH;
                      const cellH = rm.statusGroupSpan * perfRowH;
                      return (
                        <g key={`tst-${idx}`}>
                          <rect
                            x="966"
                            y={cellY}
                            width="110"
                            height={cellH}
                            fill={`#${pal.bandFillHex}`}
                            stroke={`#${pal.primaryHex}`}
                            strokeWidth="0.9"
                          />
                          <text
                            x="1021"
                            y={cellY + cellH / 2 + 4}
                            textAnchor="middle"
                            className="font-sans"
                            fontSize="11.2"
                            fontWeight="800"
                            fill={`#${pal.primaryHex}`}
                          >
                            {rm.displayStatus}
                          </text>
                        </g>
                      );
                    })}
                  </>
                );
              })()}
            </g>

            {/* TABLE 4: DOWNHOLE BARRIERS & PLUGS (Rendered when plugs exist) */}
            {hasBarriers && (
              <g>
                <text x="456" y={barTitleY} className="font-display" fontSize="14.5" fontWeight="800" fill="#0F172A">
                  {computed.labels.barrierTableTitle}
                </text>
                <rect x="456" y={barHeaderY} width="620" height="30" fill="#334155" />
                {[
                  { label: 'Barrier / Plug', x: 468, anchor: 'start' as const },
                  { label: 'Top (MD)', x: 775, anchor: 'end' as const },
                  { label: 'Bottom (MD)', x: 865, anchor: 'end' as const },
                  { label: 'Notes', x: 882, anchor: 'start' as const },
                ].map((col) => (
                  <text key={col.label} x={col.x} y={barHeaderY + 20} textAnchor={col.anchor} className="font-sans" fontSize="11.2" fontWeight="800" fill="#FFFFFF">
                    {col.label}
                  </text>
                ))}

                {computed.barriers.map((bar, idx) => {
                  const rowY = barHeaderY + 30 + idx * barRowH;
                  return (
                    <g
                      key={bar.id}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredId(bar.id)}
                      onMouseLeave={() => setHoveredId(null)}
                      onClick={() => handleSelectSketchElement('barrier', bar.id)}
                    >
                      <rect x="456" y={rowY} width="620" height={barRowH} fill={idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC'} stroke="#94A3B8" strokeWidth="0.85" />
                      <text x="468" y={rowY + 19.5} className="font-sans" fontSize="11.6" fontWeight="800" fill="#0F172A">
                        {(isItemOnSidetrack(bar.branch, activeSidetrack)
                          ? `[${activeSidetrack?.label || 'ST-1'}] ${bar.label}`
                          : bar.label
                        ).slice(0, 34)}
                      </text>
                      <text x="775" y={rowY + 19.5} textAnchor="end" className="font-mono" fontSize="11.6" fontWeight="800" fill="#0F172A">
                        {bar.topDepthFt.toLocaleString()}&apos;
                      </text>
                      <text x="865" y={rowY + 19.5} textAnchor="end" className="font-mono" fontSize="11.6" fontWeight="700" fill="#1E293B">
                        {bar.bottomDepthFt > bar.topDepthFt ? `${bar.bottomDepthFt.toLocaleString()}'` : ''}
                      </text>
                      <text x="882" y={rowY + 19.5} className="font-sans" fontSize="10.6" fontWeight="700" fill="#334155">
                        {bar.notes.slice(0, 31)}
                      </text>
                    </g>
                  );
                })}
              </g>
            )}

            {/* WBS DESIGN EXECUTIVE ESP / PUMP SPECIFICATIONS TABLE */}
            {hasPumpSpecs && (() => {
              const hdrHex = (computed.pumpSpecs.headerBgHex || '0F172A').replace('#', '');
              const isLightHdr =
                hdrHex.toUpperCase() === 'FEF08A' ||
                hdrHex.toUpperCase() === 'FFFF00' ||
                hdrHex.toUpperCase() === 'FDE047' ||
                hdrHex.toUpperCase() === 'E2E8F0';
              const hdrTextFill = isLightHdr ? '#0F172A' : '#FFFFFF';
              const totY =
                psBoxY + psHeaderH + psColH + computed.pumpSpecs.rows.length * psRowH;

              return (
                <g>
                  {/* Full-width 620px Executive Header Bar matching Tables 1–4 */}
                  <rect
                    x="456"
                    y={psBoxY}
                    width="620"
                    height={psHeaderH}
                    rx="3"
                    fill={`#${hdrHex}`}
                  />
                  <rect
                    x="456"
                    y={psBoxY + psHeaderH - 4}
                    width="620"
                    height="4"
                    fill={`#${hdrHex}`}
                  />
                  <text
                    x="468"
                    y={psBoxY + 20.5}
                    className="font-display"
                    fontSize="11.6"
                    fontWeight="800"
                    fill={hdrTextFill}
                  >
                    {computed.pumpSpecs.title.length > 58
                      ? `${computed.pumpSpecs.title.slice(0, 57)}…`
                      : computed.pumpSpecs.title}
                  </text>

                  {/* Crisp Penetrator / Surface Equipment Badge Pill on Right */}
                  {computed.pumpSpecs.sideNote && (
                    <g>
                      <rect
                        x="882"
                        y={psBoxY + 5.5}
                        width="186"
                        height="21"
                        rx="10.5"
                        fill={isLightHdr ? '#0F172A' : '#10B981'}
                        fillOpacity={isLightHdr ? 0.92 : 0.25}
                        stroke={isLightHdr ? '#0F172A' : '#34D399'}
                        strokeWidth="1"
                      />
                      <text
                        x="975"
                        y={psBoxY + 19.2}
                        textAnchor="middle"
                        className="font-mono"
                        fontSize="9.2"
                        fontWeight="800"
                        fill={isLightHdr ? '#FFFFFF' : '#A7F3D0'}
                      >
                        {computed.pumpSpecs.sideNote.length > 28
                          ? `${computed.pumpSpecs.sideNote.slice(0, 27)}…`
                          : computed.pumpSpecs.sideNote}
                      </text>
                    </g>
                  )}

                  {/* Column Sub-Header Row: # | Component Specification | [Qty × Std] | L (ft) | Status */}
                  {(() => {
                    const showRodQtyCol =
                      computed.pumpSpecsLiftMode === 'srp' ||
                      computed.pumpSpecsLiftMode === 'pcp' ||
                      computed.pumpSpecs.rows.some(
                        (r) => (r.qty !== undefined && r.qty > 1) || r.unitLengthFt !== undefined
                      );
                    const maxItemChars = showRodQtyCol ? 47 : 60;
                    const rodTotalCount = computed.pumpSpecsSrp?.totalRodQty ?? 0;

                    return (
                      <>
                        <rect
                          x="456"
                          y={psBoxY + psHeaderH}
                          width="620"
                          height={psColH}
                          fill="#1E293B"
                        />
                        <text
                          x="474"
                          y={psBoxY + psHeaderH + 16.5}
                          textAnchor="middle"
                          className="font-mono"
                          fontSize="10.5"
                          fontWeight="800"
                          fill="#E2E8F0"
                        >
                          Item
                        </text>
                        <text
                          x="496"
                          y={psBoxY + psHeaderH + 16.5}
                          className="font-sans"
                          fontSize="10.8"
                          fontWeight="800"
                          fill="#FFFFFF"
                        >
                          Component Specification (Top to Bottom)
                        </text>
                        {showRodQtyCol && (
                          <text
                            x="912"
                            y={psBoxY + psHeaderH + 16.5}
                            textAnchor="end"
                            className="font-mono"
                            fontSize="10.4"
                            fontWeight="800"
                            fill="#DDD6FE"
                          >
                            Qty × Std
                          </text>
                        )}
                        <text
                          x="992"
                          y={psBoxY + psHeaderH + 16.5}
                          textAnchor="end"
                          className="font-mono"
                          fontSize="10.8"
                          fontWeight="800"
                          fill="#FFFFFF"
                        >
                          Length (ft)
                        </text>
                        <text
                          x="1064"
                          y={psBoxY + psHeaderH + 16.5}
                          textAnchor="end"
                          className="font-sans"
                          fontSize="10.8"
                          fontWeight="800"
                          fill="#E2E8F0"
                        >
                          Status
                        </text>

                        {/* Spec Rows */}
                        {computed.pumpSpecs.rows.map((row, idx) => {
                          const ry = psBoxY + psHeaderH + psColH + idx * psRowH;
                          const hl = (row.highlightHex || '').replace('#', '').toUpperCase();
                          const isHighlighted = Boolean(hl);
                          const rowBg = isHighlighted
                            ? hl === '92D050'
                              ? '#ECFDF5'
                              : `#${hl}`
                            : idx % 2 === 0
                            ? '#FFFFFF'
                            : '#F8FAFC';
                          const rowStd =
                            row.unitLengthFt && row.unitLengthFt > 0
                              ? row.unitLengthFt
                              : inferStandardRodLengthFt(row.item, row.lengthFt);
                          const rowQty = row.qty && row.qty > 0 ? row.qty : 1;
                          const qtyLabel =
                            rowQty > 1
                              ? `${rowQty} × ${rowStd}'`
                              : row.unitLengthFt
                              ? `1 × ${rowStd}'`
                              : '1';

                          return (
                            <g key={row.id}>
                              <rect
                                x="456"
                                y={ry}
                                width="620"
                                height={psRowH}
                                fill={rowBg}
                                stroke="#94A3B8"
                                strokeWidth="0.8"
                              />
                              {isHighlighted && (
                                <rect
                                  x="456"
                                  y={ry}
                                  width="4"
                                  height={psRowH}
                                  fill="#059669"
                                />
                              )}
                              <text
                                x="474"
                                y={ry + 16}
                                textAnchor="middle"
                                className="font-mono"
                                fontSize="10.5"
                                fontWeight="800"
                                fill="#334155"
                              >
                                {idx + 1}
                              </text>
                              <text
                                x="496"
                                y={ry + 16}
                                className="font-sans"
                                fontSize="10.8"
                                fontWeight={isHighlighted ? '800' : '700'}
                                fill={isHighlighted ? '#064E3B' : '#0F172A'}
                              >
                                {row.item.length > maxItemChars
                                  ? `${row.item.slice(0, maxItemChars - 1)}…`
                                  : row.item}
                              </text>
                              {showRodQtyCol && (
                                <text
                                  x="912"
                                  y={ry + 16}
                                  textAnchor="end"
                                  className="font-mono"
                                  fontSize="10.2"
                                  fontWeight={rowQty > 1 ? '800' : '700'}
                                  fill={rowQty > 1 ? '#5B21B6' : '#64748B'}
                                >
                                  {qtyLabel}
                                </text>
                              )}
                              <text
                                x="992"
                                y={ry + 16}
                                textAnchor="end"
                                className="font-mono"
                                fontSize="11"
                                fontWeight="800"
                                fill={isHighlighted ? '#047857' : '#0F172A'}
                              >
                                {row.lengthFt.toFixed(2)}
                              </text>
                              {row.tag ? (
                                <g>
                                  <rect
                                    x="1008"
                                    y={ry + 4}
                                    width="60"
                                    height="16"
                                    rx="8"
                                    fill="#D1FAE5"
                                    stroke="#059669"
                                    strokeWidth="0.9"
                                  />
                                  <text
                                    x="1038"
                                    y={ry + 15}
                                    textAnchor="middle"
                                    className="font-mono"
                                    fontSize="9.2"
                                    fontWeight="800"
                                    fill="#065F46"
                                  >
                                    {row.tag.slice(0, 9)}
                                  </text>
                                </g>
                              ) : (
                                <text
                                  x="1064"
                                  y={ry + 16}
                                  textAnchor="end"
                                  className="font-mono"
                                  fontSize="10"
                                  fontWeight="700"
                                  fill="#64748B"
                                >
                                  —
                                </text>
                              )}
                            </g>
                          );
                        })}

                        {/* Executive Total Footer Row */}
                        <rect
                          x="456"
                          y={totY}
                          width="620"
                          height={psFooterH}
                          fill="#E2E8F0"
                          stroke="#0F172A"
                          strokeWidth="1.2"
                        />
                        <text
                          x="496"
                          y={totY + 19.5}
                          className="font-display"
                          fontSize="12"
                          fontWeight="800"
                          fill="#0F172A"
                        >
                          Total Pump Assembly Length
                        </text>
                        {showRodQtyCol && rodTotalCount > 0 && (
                          <text
                            x="912"
                            y={totY + 19.5}
                            textAnchor="end"
                            className="font-mono"
                            fontSize="11"
                            fontWeight="800"
                            fill="#5B21B6"
                          >
                            {rodTotalCount.toLocaleString()} rods
                          </text>
                        )}
                        <text
                          x="992"
                          y={totY + 19.5}
                          textAnchor="end"
                          className="font-mono"
                          fontSize="12.8"
                          fontWeight="800"
                          fill="#1D4ED8"
                        >
                          {computed.pumpSpecsTotalFt.toFixed(2)} ft
                        </text>
                      </>
                    );
                  })()}
                </g>
              );
            })()}

            {/* PACKER & ANCHOR SET / RELEASE SPECIFICATIONS (Executive Dark-Slate Table matching Tables 1–5) */}
            {hasPackerSpecsInSvg && (
              <g>
                {/* Full-width 620px Executive Dark-Slate Header Bar */}
                <rect
                  x="456"
                  y={pkBoxY}
                  width="620"
                  height={pkHeaderH}
                  rx="3"
                  fill="#0F172A"
                />
                <rect
                  x="456"
                  y={pkBoxY + pkHeaderH - 4}
                  width="620"
                  height="4"
                  fill="#0F172A"
                />
                <text
                  x="468"
                  y={pkBoxY + 19.5}
                  className="font-display"
                  fontSize="11.5"
                  fontWeight="800"
                  fill="#FFFFFF"
                >
                  Packer &amp; Anchor Set / Release Specifications
                </text>
                <text
                  x="1064"
                  y={pkBoxY + 19.2}
                  textAnchor="end"
                  className="font-mono"
                  fontSize="9.4"
                  fontWeight="700"
                  fill="#A7F3D0"
                >
                  {packerSpecRows.length === 1
                    ? `${packerSpecRows[0].info.apiSpec} · ${packerSpecRows[0].info.validationGrade}`
                    : `${packerSpecRows.length} Packers · API 11D1`}
                </text>

                {(() => {
                  let cy = pkBoxY + pkHeaderH;
                  const trunc = (s: string, maxLen: number) =>
                    s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
                  return packerSpecRows.map(({ row, info }, pIdx) => {
                    const cardTop = cy;
                    const cardH = pkCardHeights[pIdx];
                    cy += cardH;
                    const isLast = pIdx === packerSpecRows.length - 1;
                    const metaTop = cardTop + 24;
                    const colHdrTop = metaTop + 20;
                    const rowsTop = colHdrTop + 22;
                    const setRowTop = rowsTop + info.dimensionRows.length * 21;
                    const relRowTop = setRowTop + 23;
                    const ratingMeta = [
                      info.diffPressurePsi ? `${info.diffPressurePsi.toLocaleString()} psi` : null,
                      info.maxTempF ? `${info.maxTempF}°F` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ');

                    return (
                      <g key={row.id}>
                        {/* Packer Identity Bar (#1E293B matching Table 5 sub-header) */}
                        <rect
                          x="456"
                          y={cardTop}
                          width="620"
                          height="24"
                          fill="#1E293B"
                          stroke="#0F172A"
                          strokeWidth="0.8"
                        />
                        <text
                          x="468"
                          y={cardTop + 15.8}
                          className="font-sans"
                          fontSize="10.4"
                          fontWeight="800"
                          fill="#FFFFFF"
                        >
                          {trunc(info.specTitle, 74)}
                        </text>
                        <text
                          x="1064"
                          y={cardTop + 15.5}
                          textAnchor="end"
                          className="font-mono"
                          fontSize="9.2"
                          fontWeight="700"
                          fill="#CBD5E1"
                        >
                          Top {row.topDepthFt.toLocaleString()}&apos; MD · Drift {info.driftIdIn}&quot;
                        </text>

                        {/* Vendor & Profile Metadata Strip */}
                        <rect
                          x="456"
                          y={metaTop}
                          width="620"
                          height="20"
                          fill="#F1F5F9"
                          stroke="#CBD5E1"
                          strokeWidth="0.8"
                        />
                        <text
                          x="468"
                          y={metaTop + 13.5}
                          className="font-mono"
                          fontSize="9.1"
                          fontWeight="700"
                          fill="#334155"
                        >
                          {trunc(`${info.vendor}  ·  ${info.code}  ·  ${info.profileLabel}`, 68)}
                        </text>
                        <text
                          x="1064"
                          y={metaTop + 13.5}
                          textAnchor="end"
                          className="font-mono"
                          fontSize="9.1"
                          fontWeight="700"
                          fill="#475569"
                        >
                          {ratingMeta || `Len ${info.totalLengthFt.toFixed(2)} ft`}
                        </text>

                        {/* Column Sub-Header (#334155) */}
                        <rect
                          x="456"
                          y={colHdrTop}
                          width="620"
                          height="22"
                          fill="#334155"
                          stroke="#1E293B"
                          strokeWidth="0.8"
                        />
                        <text
                          x="474"
                          y={colHdrTop + 14.8}
                          textAnchor="middle"
                          className="font-mono"
                          fontSize="10"
                          fontWeight="800"
                          fill="#E2E8F0"
                        >
                          #
                        </text>
                        <text
                          x="498"
                          y={colHdrTop + 14.8}
                          className="font-sans"
                          fontSize="10.2"
                          fontWeight="800"
                          fill="#FFFFFF"
                        >
                          Dimensional Parameter
                        </text>
                        <text
                          x="1064"
                          y={colHdrTop + 14.8}
                          textAnchor="end"
                          className="font-mono"
                          fontSize="10.2"
                          fontWeight="800"
                          fill="#FFFFFF"
                        >
                          Dimension / Length
                        </text>

                        {/* 4 Structured Dimensional Zebra Rows */}
                        {info.dimensionRows.map((dim, dIdx) => {
                          const ry = rowsTop + dIdx * 21;
                          const cleanLabel = dim.label.replace(/:$/, '').trim();
                          return (
                            <g key={dim.label}>
                              <rect
                                x="456"
                                y={ry}
                                width="620"
                                height="21"
                                fill={dIdx % 2 === 0 ? '#FFFFFF' : '#F8FAFC'}
                                stroke="#CBD5E1"
                                strokeWidth="0.8"
                              />
                              <line x1="490" y1={ry} x2="490" y2={ry + 21} stroke="#E2E8F0" strokeWidth="0.8" />
                              <line x1="900" y1={ry} x2="900" y2={ry + 21} stroke="#E2E8F0" strokeWidth="0.8" />
                              <text
                                x="474"
                                y={ry + 14.2}
                                textAnchor="middle"
                                className="font-mono"
                                fontSize="10"
                                fontWeight="800"
                                fill="#475569"
                              >
                                {dIdx + 1}
                              </text>
                              <text
                                x="498"
                                y={ry + 14.2}
                                className="font-sans"
                                fontSize="10.4"
                                fontWeight="700"
                                fill="#0F172A"
                              >
                                {cleanLabel}
                              </text>
                              <text
                                x="1064"
                                y={ry + 14.2}
                                textAnchor="end"
                                className="font-mono"
                                fontSize="10.4"
                                fontWeight="800"
                                fill="#0F172A"
                              >
                                {dim.displayText}
                              </text>
                            </g>
                          );
                        })}

                        {/* SETTING Procedure Row */}
                        <rect
                          x="456"
                          y={setRowTop}
                          width="620"
                          height="23"
                          fill="#ECFDF5"
                          stroke="#94A3B8"
                          strokeWidth="0.8"
                        />
                        <rect
                          x="456"
                          y={setRowTop}
                          width="92"
                          height="23"
                          fill="#D1FAE5"
                          stroke="#94A3B8"
                          strokeWidth="0.8"
                        />
                        <text
                          x="502"
                          y={setRowTop + 15}
                          textAnchor="middle"
                          className="font-mono"
                          fontSize="9.4"
                          fontWeight="800"
                          fill="#065F46"
                        >
                          SETTING
                        </text>
                        <text
                          x="558"
                          y={setRowTop + 15}
                          className="font-sans"
                          fontSize="9.8"
                          fontWeight="800"
                          fill="#0F172A"
                        >
                          {trunc(info.formattedSetLine, 84)}
                        </text>

                        {/* RELEASE Procedure Row */}
                        <rect
                          x="456"
                          y={relRowTop}
                          width="620"
                          height="23"
                          fill="#FFFBEB"
                          stroke="#94A3B8"
                          strokeWidth="0.8"
                        />
                        <rect
                          x="456"
                          y={relRowTop}
                          width="92"
                          height="23"
                          fill="#FEF3C7"
                          stroke="#94A3B8"
                          strokeWidth="0.8"
                        />
                        <text
                          x="502"
                          y={relRowTop + 15}
                          textAnchor="middle"
                          className="font-mono"
                          fontSize="9.4"
                          fontWeight="800"
                          fill="#92400E"
                        >
                          RELEASE
                        </text>
                        <text
                          x="558"
                          y={relRowTop + 15}
                          className="font-sans"
                          fontSize="9.8"
                          fontWeight="800"
                          fill="#0F172A"
                        >
                          {trunc(info.formattedReleaseLine, 84)}
                        </text>

                        {!isLast && (
                          <line
                            x1="456"
                            y1={cy}
                            x2="1076"
                            y2={cy}
                            stroke="#0F172A"
                            strokeWidth="1.2"
                          />
                        )}
                      </g>
                    );
                  });
                })()}

                {/* Crisp Executive Outer Frame */}
                <rect
                  x="456"
                  y={pkBoxY}
                  width="620"
                  height={pkBoxH}
                  fill="none"
                  stroke="#0F172A"
                  strokeWidth="1.2"
                  rx="2"
                />
              </g>
            )}

            {/* ENGINEERING SIGN-OFF & REVISION STRIP (Rendered when populated) */}
            {hasSignOff && (
              <g>
                <line x1="24" y1={footerLineY} x2={SVG_W - 24} y2={footerLineY} stroke="#0F172A" strokeWidth="1.4" />
                <rect x="25" y={footerLineY + 1} width={SVG_W - 50} height={signOffH - 1} fill="#F8FAFC" />
                {[
                  { x: 25, w: 300, label: 'PREPARED BY', value: computed.header.preparedBy?.trim() || '—' },
                  { x: 325, w: 300, label: 'REVIEWED BY', value: computed.header.reviewedBy?.trim() || '—' },
                  { x: 625, w: 310, label: 'APPROVED BY', value: computed.header.approvedBy?.trim() || '—' },
                  { x: 935, w: SVG_W - 25 - 935, label: 'REVISION', value: computed.header.revision?.trim() || 'Rev. 0' },
                ].map((col, cIdx) => (
                  <g key={col.label}>
                    {cIdx > 0 && (
                      <line
                        x1={col.x}
                        y1={footerLineY}
                        x2={col.x}
                        y2={bottomFooterY}
                        stroke="#94A3B8"
                        strokeWidth="1"
                      />
                    )}
                    <text
                      x={col.x + 12}
                      y={footerLineY + 13}
                      className="font-mono"
                      fontSize="8.2"
                      fontWeight="800"
                      fill="#64748B"
                    >
                      {col.label}
                    </text>
                    <text
                      x={col.x + 12}
                      y={footerLineY + 28}
                      className="font-sans"
                      fontSize="11"
                      fontWeight="800"
                      fill="#0F172A"
                    >
                      {col.value.slice(0, 34)}
                    </text>
                  </g>
                ))}
              </g>
            )}

            {/* FOOTER */}
            <line x1="24" y1={bottomFooterY} x2={SVG_W - 24} y2={bottomFooterY} stroke="#0F172A" strokeWidth="1.5" />
            <rect x="25" y={bottomFooterY + 1} width={SVG_W - 50} height="27" fill="#E2E8F0" />
            <text x="40" y={bottomFooterY + 19} className="font-mono" fontSize="11" fontWeight="700" fill="#0F172A">
              {[
                computed.header.company?.trim() ? computed.header.company.trim().toUpperCase() : 'EL HAMRA OIL',
                computed.header.field?.trim() ? `${computed.header.field.trim().toUpperCase()} FIELD` : null,
                computed.header.well?.trim() ? `WELL ${computed.header.well.trim()}` : null,
                computed.header.rig?.trim() ? `RIG ${computed.header.rig.trim()}` : null,
                computed.header.revision?.trim() ? computed.header.revision.trim().toUpperCase() : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </text>
              </svg>
            </div>
          </div>
        </div>
        )}
        </div>
      </div>
    </div>
  );
};

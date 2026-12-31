export interface WellCraftProjectFilePayload {
  filePath: string;
  fileName: string;
  content: string;
}

export interface WellCraftSaveFileOptions {
  defaultFileName: string;
  content: string;
  currentFilePath?: string | null;
  forceSaveAs?: boolean;
}

export interface WellCraftSaveFileResult {
  canceled: boolean;
  filePath?: string;
  fileName?: string;
  error?: string;
}

export interface WellCraftOpenFileResult {
  canceled: boolean;
  filePath?: string;
  fileName?: string;
  content?: string;
  error?: string;
}

export interface WellCraftDesktopBridge {
  isDesktop: boolean;
  consumePendingProjectFile: () => Promise<WellCraftProjectFilePayload | null>;
  onOpenProjectFile: (cb: (payload: WellCraftProjectFilePayload) => void) => () => void;
  saveProjectFile: (opts: WellCraftSaveFileOptions) => Promise<WellCraftSaveFileResult>;
  openProjectFileDialog: () => Promise<WellCraftOpenFileResult>;
  setWindowTitle: (title: string) => void;
}

declare global {
  interface Window {
    wellcraftDesktop?: WellCraftDesktopBridge;
  }
}

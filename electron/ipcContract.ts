/**
 * Canonical IPC contract shared between Electron (`electron/preload.ts`, `electron/main.ts`)
 * and Renderer (`src/types/sideflow.ts`). Keeping this file type-only guarantees
 * zero runtime cross-bundle imports while preventing preload/renderer type drift.
 */

export type TabId = 'drawers' | 'flowchart' | 'notes' | 'settings';

export type PanelEdge = 'left' | 'right';

export type ThemePreset = 'dark' | 'light' | 'high-contrast';

export type MonitorMode = 'primary' | 'single' | 'all' | 'custom';

export interface MonitorDisplayInfo {
  id: number;
  index: number;
  label: string;
  isPrimary: boolean;
  bounds: { x: number; y: number; width: number; height: number };
  workArea: { x: number; y: number; width: number; height: number };
  scaleFactor: number;
}

export interface MonitorSettings {
  mode: MonitorMode;
  /** Selected display ID when mode === 'single' */
  targetDisplayId?: number | null;
  /** Enabled display IDs when mode === 'custom' */
  enabledDisplayIds?: number[];
  /** Optional per-monitor edge overrides keyed by String(displayId) */
  edgeOverrides?: Record<string, PanelEdge>;
}

export interface DisplayStatePayload {
  displays: MonitorDisplayInfo[];
  activeDisplayId: number;
  effectiveEdge: PanelEdge;
  monitorSettings: MonitorSettings;
}

export interface SystemMetrics {
  cpuPercent: number;
  memPercent: number;
  memUsedGb: number;
  memTotalGb: number;
  uptimeHours: number;
}

export interface DirectoryEntryItem {
  name: string;
  path: string;
  isDirectory: boolean;
  iconDataUrl?: string;
}

export type SttEngineMode =
  | 'auto'
  | 'webgpu-whisper'
  | 'native-cuda'
  | 'native-cpu'
  | 'os-speech';

export type WhisperModelId =
  | 'moonshine-tiny'
  | 'moonshine-base'
  | 'tiny.en'
  | 'base.en'
  | 'distil-small.en'
  | 'distil-medium.en'
  | 'small.en'
  | 'tiny';

export interface LocalSttStatus {
  available: boolean;
  fasterWhisperAvailable: boolean;
  cudaAvailable: boolean;
  gpuName?: string;
  gpuVramMb?: number;
  cpuThreads?: number;
  windowsSapiAvailable: boolean;
  activeModel?: string;
}

export interface LocalTranscriptionResult {
  success: boolean;
  text?: string;
  engineUsed?: string;
  durationMs?: number;
  error?: string;
  cancelled?: boolean;
}

export interface PythonSttInstallProgress {
  step: number;
  totalSteps: number;
  percent: number;
  label: string;
}

export type AppUpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error';

export interface AppUpdateState {
  status: AppUpdateStatus;
  currentVersion: string;
  latestVersion?: string;
  releaseNotes?: string;
  releaseUrl?: string;
  downloadPercent?: number;
  error?: string;
  lastCheckedAt?: number;
  canQuitAndInstall?: boolean;
}

export interface StoreBackupSnapshot {
  fileName: string;
  filePath: string;
  createdAt: number;
  sizeBytes: number;
}

export interface WorkspaceDiagnosticsReport {
  shortcutRegistered: boolean;
  currentAccelerator: string;
  storeHealthy: boolean;
  storeSizeBytes: number;
  storePath: string;
  backupCount: number;
  latestBackupFile?: string;
  recoveredFromBackup?: string;
  strictOffline: boolean;
  sttReady: boolean;
}

export interface AutoLaunchState {
  enabled: boolean;
  isPackaged: boolean;
}

export interface AppGlobalHotkeyBinding {
  id: string;
  name: string;
  cmd: string;
  args?: string;
  hotkey: string;
}

export interface ClipboardHistoryEntry {
  id: string;
  type?: 'text' | 'image';
  text: string;
  imageDataUrl?: string;
  imageWidth?: number;
  imageHeight?: number;
  capturedAt: number;
  pinned?: boolean;
}

export interface ClipboardHistorySettings {
  enabled: boolean;
  paused: boolean;
  maxItems: number;
  retentionHours: number;
}

export interface SideFlowElectronBridge {
  isElectron: boolean;
  launchNativeApp: (
    command: string,
    args?: string[]
  ) => Promise<{ success: boolean; error?: string }>;
  updateGlobalShortcut: (accelerator: string) => Promise<boolean>;
  setPanelVisibility: (visible: boolean) => void;
  setPanelEdge?: (edge: PanelEdge) => void;
  setPanelWidthPercent?: (widthPercent: number) => void;
  setIgnoreMouseEvents?: (ignore: boolean) => void;
  getDisplayState?: () => Promise<DisplayStatePayload>;
  setMonitorSettings?: (settings: MonitorSettings) => Promise<DisplayStatePayload>;
  activateDisplay?: (
    displayId: number,
    openPanel?: boolean
  ) => Promise<DisplayStatePayload>;
  setEdgeHandleState?: (state: {
    showEdgeHandle: boolean;
    isDictating: boolean;
    shortcutLabel: string;
    theme?: ThemePreset;
  }) => void;
  onDisplayStateChanged?: (
    callback: (state: DisplayStatePayload) => void
  ) => () => void;
  clickEdgeTab?: (displayId: number) => void;
  prepareEdgeTabClick?: () => void;
  setCompanionIgnoreMouse?: (displayId: number, ignore: boolean) => void;
  onEdgeTabUpdate?: (
    callback: (payload: {
      displayId: number;
      edge: PanelEdge;
      isDictating: boolean;
      shortcutLabel: string;
      displayName?: string;
      isOpenElsewhere?: boolean;
      theme?: ThemePreset;
    }) => void
  ) => () => void;
  openFileDialog: () => Promise<string[]>;
  openDirectoryDialog?: () => Promise<string | null>;
  readDirectoryItems?: (dirPath: string) => Promise<DirectoryEntryItem[]>;
  setWatchedFolders?: (paths: string[]) => Promise<{ watchedCount: number }>;
  onFolderDrawerChanged?: (
    callback: (payload: { folderPath: string }) => void
  ) => () => void;
  extractFileIcon?: (filePath: string) => Promise<string | null>;
  resolveShortcutItem?: (rawPathOrName: string) => Promise<{
    name: string;
    cmd: string;
    args?: string;
    iconDataUrl: string | null;
  } | null>;
  getSystemMetrics?: () => Promise<SystemMetrics>;
  getRunningProcesses?: () => Promise<string[]>;
  getPathForFile: (file: File) => string;
  onSetPanelVisibility: (callback: (visible: boolean) => void) => () => void;
  onSwitchTab: (callback: (tab: TabId) => void) => () => void;
  onWindowBlur: (callback: () => void) => () => void;
  storeGetAll: () => Promise<Record<string, unknown>>;
  getInitialStoreSnapshot?: () => Record<string, unknown> | null;
  storeSet: (key: string, value: unknown) => void;
  listStoreBackups?: () => Promise<{
    backups: StoreBackupSnapshot[];
    storePath: string;
    backupsDir: string;
  }>;
  createStoreBackupNow?: () => Promise<{
    success: boolean;
    created?: StoreBackupSnapshot | null;
    backups: StoreBackupSnapshot[];
  }>;
  restoreStoreBackup?: (fileName: string) => Promise<{
    success: boolean;
    store?: Record<string, unknown>;
    error?: string;
  }>;
  openUserDataFolder?: () => Promise<{
    success: boolean;
    path?: string;
    error?: string;
  }>;
  runWorkspaceDiagnostics?: () => Promise<WorkspaceDiagnosticsReport>;
  getLocalSttStatus?: () => Promise<LocalSttStatus>;
  installLocalPythonStt?: () => Promise<{
    success: boolean;
    cancelled?: boolean;
    message?: string;
    error?: string;
    status?: LocalSttStatus;
  }>;
  cancelLocalPythonStt?: () => Promise<{ success: boolean; error?: string }>;
  onInstallPythonSttProgress?: (
    callback: (progress: PythonSttInstallProgress) => void
  ) => () => void;
  onOpenOnboardingWizard?: (callback: () => void) => () => void;
  onOpenCommandPalette?: (callback: () => void) => () => void;
  warmupLocalStt?: (payload?: {
    lang?: string;
    modelSize?: WhisperModelId;
    preferEngine?: SttEngineMode;
  }) => Promise<{
    success: boolean;
    engineUsed?: string;
    durationMs?: number;
    error?: string;
  }>;
  transcribeAudioLocal?: (payload: {
    pcm16Base64: string;
    sampleRate: number;
    lang: string;
    modelSize?: WhisperModelId;
    preferEngine?: SttEngineMode;
    promptContext?: string;
    vocabulary?: string[];
    lowLatency?: boolean;
    isPartial?: boolean;
    preTrimmed?: boolean;
    preNormalized?: boolean;
  }) => Promise<LocalTranscriptionResult>;
  getAutoLaunch?: () => Promise<AutoLaunchState>;
  setAutoLaunch?: (enabled: boolean) => Promise<AutoLaunchState>;
  getUpdateStatus?: () => Promise<AppUpdateState>;
  checkForUpdates?: () => Promise<AppUpdateState>;
  cancelUpdateDownload?: () => Promise<{ success: boolean; error?: string }>;
  installUpdateNow?: () => Promise<{ success: boolean; error?: string }>;
  onUpdateStatus?: (callback: (state: AppUpdateState) => void) => () => void;
  addWordToSpellCheckerDictionary?: (word: string) => Promise<boolean>;
  removeWordFromSpellCheckerDictionary?: (word: string) => Promise<boolean>;
  clearSpellCheckerDictionary?: () => Promise<boolean>;
  setSpellCheckerLanguages?: (languages: string[]) => Promise<boolean>;
  replaceMisspelling?: (replacement: string) => Promise<boolean>;
  writeClipboardImage?: (dataUrl: string) => Promise<boolean>;
  writeClipboardText?: (text: string) => Promise<boolean>;
  setClipboardMonitor?: (config: {
    enabled: boolean;
    paused: boolean;
  }) => Promise<{ active: boolean }>;
  onClipboardTextCaptured?: (
    callback: (payload: { text: string; capturedAt: number }) => void
  ) => () => void;
  onClipboardImageCaptured?: (
    callback: (payload: {
      dataUrl: string;
      width: number;
      height: number;
      capturedAt: number;
    }) => void
  ) => () => void;
  setAppHotkeys?: (
    bindings: AppGlobalHotkeyBinding[]
  ) => Promise<{ registeredCount: number; skippedConflicts?: string[] }>;
  onAppHotkeyTriggered?: (
    callback: (payload: { id: string; name: string; cmd: string }) => void
  ) => () => void;
  onnxModelCacheGet?: (url: string) => Promise<{
    bytes: Uint8Array;
    headers: Record<string, string>;
  } | null>;
  onnxModelCachePut?: (payload: {
    url: string;
    bytes: Uint8Array;
    headers?: Record<string, string>;
  }) => Promise<boolean>;
  onSpellCheckContextMenu?: (
    callback: (params: {
      x: number;
      y: number;
      misspelledWord: string;
      dictionarySuggestions: string[];
      selectionText: string;
      isEditable: boolean;
    }) => void
  ) => () => void;
}

/**
 * Concrete preload API contract implemented by `electron/preload.ts` for the
 * main SideFlow renderer window.
 */
export type SideFlowPreloadCoreAPI = Required<
  Omit<
    SideFlowElectronBridge,
    | 'setWatchedFolders'
    | 'onFolderDrawerChanged'
    | 'writeClipboardText'
    | 'setClipboardMonitor'
    | 'onClipboardTextCaptured'
  >
>;
export type SideFlowElectronAPI = Required<SideFlowElectronBridge>;

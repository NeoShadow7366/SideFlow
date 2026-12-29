import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type {
  DisplayStatePayload,
  MonitorDisplayInfo,
  MonitorMode,
  MonitorSettings,
  PanelEdge,
  PythonSttInstallProgress,
  SideFlowElectronAPI,
} from './ipcContract';

export type {
  DisplayStatePayload,
  MonitorDisplayInfo,
  MonitorMode,
  MonitorSettings,
  PanelEdge,
  SideFlowElectronAPI,
};

let cachedInitialStoreSnapshot: Record<string, unknown> | null | undefined =
  undefined;

const sideflowAPI: SideFlowElectronAPI = {
  isElectron: true,
  launchNativeApp: (command: string, args?: string[]) =>
    ipcRenderer.invoke('launch-native-app', command, args),
  updateGlobalShortcut: (accelerator: string) =>
    ipcRenderer.invoke('update-global-shortcut', accelerator),
  setPanelVisibility: (visible: boolean) => ipcRenderer.send('set-panel-visibility', visible),
  setPanelEdge: (edge: PanelEdge) => ipcRenderer.send('set-panel-edge', edge),
  setPanelWidthPercent: (widthPercent: number) =>
    ipcRenderer.send('set-panel-width-percent', widthPercent),
  setIgnoreMouseEvents: (ignore: boolean) => ipcRenderer.send('set-ignore-mouse-events', ignore),
  getDisplayState: () => ipcRenderer.invoke('get-display-state'),
  setMonitorSettings: (settings: MonitorSettings) =>
    ipcRenderer.invoke('set-monitor-settings', settings),
  activateDisplay: (displayId: number, openPanel = true) =>
    ipcRenderer.invoke('activate-display', { displayId, openPanel }),
  setEdgeHandleState: (state) => ipcRenderer.send('set-edge-handle-state', state),
  onDisplayStateChanged: (callback: (state: DisplayStatePayload) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: DisplayStatePayload) =>
      callback(state);
    ipcRenderer.on('display-state-changed', listener);
    return () => ipcRenderer.removeListener('display-state-changed', listener);
  },
  clickEdgeTab: (displayId: number) => ipcRenderer.send('edge-tab-clicked', displayId),
  prepareEdgeTabClick: () => ipcRenderer.send('prepare-edge-tab-click'),
  setCompanionIgnoreMouse: (displayId: number, ignore: boolean) =>
    ipcRenderer.send('set-companion-ignore-mouse', { displayId, ignore }),
  onEdgeTabUpdate: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: Parameters<typeof callback>[0]
    ) => callback(payload);
    ipcRenderer.on('edge-tab-update', listener);
    return () => ipcRenderer.removeListener('edge-tab-update', listener);
  },
  openFileDialog: () => ipcRenderer.invoke('open-file-dialog'),
  openDirectoryDialog: () => ipcRenderer.invoke('open-directory-dialog'),
  readDirectoryItems: (dirPath: string) => ipcRenderer.invoke('read-directory-items', dirPath),
  setWatchedFolders: (paths: string[]) =>
    ipcRenderer.invoke('set-watched-folders', paths),
  onFolderDrawerChanged: (callback: (payload: { folderPath: string }) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: { folderPath: string }
    ) => callback(payload);
    ipcRenderer.on('folder-drawer-changed', listener);
    return () => ipcRenderer.removeListener('folder-drawer-changed', listener);
  },
  extractFileIcon: (filePath: string) => ipcRenderer.invoke('extract-file-icon', filePath),
  resolveShortcutItem: (rawPathOrName: string) =>
    ipcRenderer.invoke('resolve-shortcut-item', rawPathOrName),
  getSystemMetrics: () => ipcRenderer.invoke('get-system-metrics'),
  getRunningProcesses: () => ipcRenderer.invoke('get-running-processes'),
  getPathForFile: (file: File) => {
    try {
      if (webUtils && typeof webUtils.getPathForFile === 'function') {
        return webUtils.getPathForFile(file);
      }
      return (file as File & { path?: string }).path || file.name;
    } catch {
      return (file as File & { path?: string }).path || file.name;
    }
  },
  onSetPanelVisibility: (callback: (visible: boolean) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, visible: boolean) => callback(visible);
    ipcRenderer.on('set-panel-visibility', listener);
    return () => ipcRenderer.removeListener('set-panel-visibility', listener);
  },
  onSwitchTab: (
    callback: (tab: 'drawers' | 'flowchart' | 'notes' | 'settings') => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      tab: 'drawers' | 'flowchart' | 'notes' | 'settings'
    ) => callback(tab);
    ipcRenderer.on('switch-tab', listener);
    return () => ipcRenderer.removeListener('switch-tab', listener);
  },
  onWindowBlur: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('window-blur', listener);
    return () => ipcRenderer.removeListener('window-blur', listener);
  },
  storeGetAll: () => ipcRenderer.invoke('store-get-all'),
  getInitialStoreSnapshot: () => {
    if (cachedInitialStoreSnapshot !== undefined) {
      return cachedInitialStoreSnapshot;
    }
    try {
      const res = ipcRenderer.sendSync('store-get-all-sync');
      cachedInitialStoreSnapshot =
        res && typeof res === 'object' && !Array.isArray(res)
          ? (res as Record<string, unknown>)
          : null;
    } catch {
      cachedInitialStoreSnapshot = null;
    }
    return cachedInitialStoreSnapshot;
  },
  storeSet: (key: string, value: unknown) => ipcRenderer.send('store-set', { key, value }),
  listStoreBackups: () => ipcRenderer.invoke('list-store-backups'),
  createStoreBackupNow: () => ipcRenderer.invoke('create-store-backup-now'),
  restoreStoreBackup: (fileName: string) =>
    ipcRenderer.invoke('restore-store-backup', fileName),
  openUserDataFolder: () => ipcRenderer.invoke('open-user-data-folder'),
  runWorkspaceDiagnostics: () => ipcRenderer.invoke('run-workspace-diagnostics'),
  getLocalSttStatus: () => ipcRenderer.invoke('get-local-stt-status'),
  installLocalPythonStt: () => ipcRenderer.invoke('install-local-python-stt'),
  cancelLocalPythonStt: () => ipcRenderer.invoke('cancel-local-python-stt'),
  onInstallPythonSttProgress: (
    callback: (progress: PythonSttInstallProgress) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      progress: PythonSttInstallProgress
    ) => callback(progress);
    ipcRenderer.on('python-stt-install-progress', listener);
    return () => ipcRenderer.removeListener('python-stt-install-progress', listener);
  },
  onOpenOnboardingWizard: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('open-onboarding-wizard', listener);
    return () => ipcRenderer.removeListener('open-onboarding-wizard', listener);
  },
  onOpenCommandPalette: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('open-command-palette', listener);
    return () => ipcRenderer.removeListener('open-command-palette', listener);
  },
  warmupLocalStt: (payload) => ipcRenderer.invoke('warmup-local-stt', payload),
  transcribeAudioLocal: (payload) => ipcRenderer.invoke('transcribe-audio-local', payload),
  getAutoLaunch: () => ipcRenderer.invoke('get-auto-launch'),
  setAutoLaunch: (enabled: boolean) => ipcRenderer.invoke('set-auto-launch', enabled),
  getUpdateStatus: () => ipcRenderer.invoke('get-update-status'),
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  cancelUpdateDownload: () => ipcRenderer.invoke('cancel-update-download'),
  installUpdateNow: () => ipcRenderer.invoke('install-update-now'),
  onUpdateStatus: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, state: Parameters<typeof callback>[0]) =>
      callback(state);
    ipcRenderer.on('update-status-changed', listener);
    return () => ipcRenderer.removeListener('update-status-changed', listener);
  },
  addWordToSpellCheckerDictionary: (word: string) =>
    ipcRenderer.invoke('spellcheck-add-word', word),
  removeWordFromSpellCheckerDictionary: (word: string) =>
    ipcRenderer.invoke('spellcheck-remove-word', word),
  clearSpellCheckerDictionary: () =>
    ipcRenderer.invoke('spellcheck-clear-dictionary'),
  setSpellCheckerLanguages: (languages: string[]) =>
    ipcRenderer.invoke('spellcheck-set-languages', languages),
  replaceMisspelling: (replacement: string) =>
    ipcRenderer.invoke('spellcheck-replace-misspelling', replacement),
  writeClipboardImage: (dataUrl: string) =>
    ipcRenderer.invoke('clipboard-write-png-data-url', dataUrl),
  writeClipboardText: (text: string) =>
    ipcRenderer.invoke('clipboard-write-text', text),
  setClipboardMonitor: (config) =>
    ipcRenderer.invoke('set-clipboard-monitor', config),
  onClipboardTextCaptured: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: Parameters<typeof callback>[0]
    ) => callback(payload);
    ipcRenderer.on('clipboard-text-captured', listener);
    return () => ipcRenderer.removeListener('clipboard-text-captured', listener);
  },
  onClipboardImageCaptured: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: Parameters<typeof callback>[0]
    ) => callback(payload);
    ipcRenderer.on('clipboard-image-captured', listener);
    return () => ipcRenderer.removeListener('clipboard-image-captured', listener);
  },
  setAppHotkeys: (bindings) => ipcRenderer.invoke('set-app-hotkeys', bindings),
  onAppHotkeyTriggered: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: Parameters<typeof callback>[0]
    ) => callback(payload);
    ipcRenderer.on('app-hotkey-triggered', listener);
    return () => ipcRenderer.removeListener('app-hotkey-triggered', listener);
  },
  onnxModelCacheGet: (url: string) =>
    ipcRenderer.invoke('onnx-model-cache-get', url),
  onnxModelCachePut: (payload) =>
    ipcRenderer.invoke('onnx-model-cache-put', payload),
  onSpellCheckContextMenu: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      params: Parameters<typeof callback>[0]
    ) => callback(params);
    ipcRenderer.on('spellcheck-context-menu', listener);
    return () => ipcRenderer.removeListener('spellcheck-context-menu', listener);
  },
};

const isCompanionEdgeTabWindow =
  typeof window !== 'undefined' &&
  typeof window.location?.pathname === 'string' &&
  /edge-tab\.html$/i.test(window.location.pathname);

if (isCompanionEdgeTabWindow) {
  contextBridge.exposeInMainWorld('sideflow', {
    isElectron: true,
    clickEdgeTab: sideflowAPI.clickEdgeTab,
    prepareEdgeTabClick: sideflowAPI.prepareEdgeTabClick,
    setCompanionIgnoreMouse: sideflowAPI.setCompanionIgnoreMouse,
    onEdgeTabUpdate: sideflowAPI.onEdgeTabUpdate,
  });
} else {
  contextBridge.exposeInMainWorld('sideflow', sideflowAPI);
}

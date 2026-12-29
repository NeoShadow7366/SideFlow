import {
  app,
  BrowserWindow,
  Tray,
  Menu,
  globalShortcut,
  ipcMain,
  shell,
  screen,
  dialog,
  nativeImage,
  clipboard,
  session,
  desktopCapturer,
  protocol,
} from 'electron';
import { autoUpdater } from 'electron-updater';

type UpdaterCancellationToken = NonNullable<
  Parameters<typeof autoUpdater.downloadUpdate>[0]
>;

function createUpdaterCancellationToken(): UpdaterCancellationToken {
  try {
    const updaterDir = path.dirname(require.resolve('electron-updater'));
    const runtimePath = require.resolve('builder-util-runtime', {
      paths: [updaterDir],
    });
    const mod = require(runtimePath) as {
      CancellationToken?: new () => UpdaterCancellationToken;
    };
    if (mod?.CancellationToken) {
      return new mod.CancellationToken();
    }
  } catch {
    // fallback below
  }
  const { CancellationToken } = require('builder-util-runtime') as {
    CancellationToken: new () => UpdaterCancellationToken;
  };
  return new CancellationToken();
}
import {
  execFile,
  spawn,
  ChildProcess,
  ChildProcessWithoutNullStreams,
} from 'child_process';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import * as https from 'https';
import * as crypto from 'crypto';
import * as readline from 'readline';
import {
  StoreEngine,
  StoreBackupInfo,
  FORBIDDEN_STORE_KEYS,
  renameWithWindowsBackoff,
} from './storeEngine';
import {
  ICON_PROTOCOL_SCHEME,
  cacheRasterIconDataUrl,
  getExtMimeType,
  migrateDrawerIconsInStore,
  resolveCachedIconFilePath,
} from './iconCache';
import {
  isAllowedShellUri,
  isUncPath,
  resolveWinSystem32Binary,
  splitCliArgs,
  verifyReleaseManifest,
} from './updateVerifier';
import {
  readPngFromClipboardIfChanged,
  writePngDataUrlToClipboard,
} from './clipboardImage';
import { FolderWatcherManager } from './folderWatcher';
import type { ThemePreset } from './ipcContract';

const isE2eHeadless =
  !app.isPackaged && process.env.SIDEFLOW_E2E_HEADLESS === '1';

if (!app.isPackaged && process.env.SIDEFLOW_USER_DATA_DIR?.trim()) {
  app.setPath(
    'userData',
    path.resolve(process.env.SIDEFLOW_USER_DATA_DIR.trim())
  );
}

function sanitizeThemePreset(raw: unknown): ThemePreset {
  if (raw === 'light' || raw === 'high-contrast' || raw === 'dark') {
    return raw;
  }
  return 'dark';
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: ICON_PROTOCOL_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

const folderWatcherManager = new FolderWatcherManager({
  onFolderChanged: (folderPath: string) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('folder-drawer-changed', { folderPath });
    }
  },
});

const GITHUB_OWNER = 'NeoShadow7366';
const GITHUB_REPO = 'SideFlow';
const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;

type MainMonitorMode = 'primary' | 'single' | 'all' | 'custom';

interface MainMonitorDisplayInfo {
  id: number;
  index: number;
  label: string;
  isPrimary: boolean;
  bounds: { x: number; y: number; width: number; height: number };
  workArea: { x: number; y: number; width: number; height: number };
  scaleFactor: number;
}

interface MainMonitorSettings {
  mode: MainMonitorMode;
  targetDisplayId?: number | null;
  enabledDisplayIds?: number[];
  edgeOverrides?: Record<string, 'left' | 'right'>;
}

interface MainDisplayStatePayload {
  displays: MainMonitorDisplayInfo[];
  activeDisplayId: number;
  effectiveEdge: 'left' | 'right';
  monitorSettings: MainMonitorSettings;
}

const EDGE_TAB_WIN_WIDTH = 40;
const EDGE_TAB_WIN_HEIGHT = 96;
const RETRACT_HIDE_DELAY_MS = 400;
const MAX_CLIPBOARD_CAPTURE_CHARS = 16_384;
const MAX_CLIPBOARD_IPC_WRITE_CHARS = 262_144;

let mainWindow: BrowserWindow | null = null;
const edgeTabWindows = new Map<number, BrowserWindow>();
let retractedHideTimer: ReturnType<typeof setTimeout> | null = null;
let clipboardMonitorEnabled = false;
let clipboardMonitorPaused = false;
let clipboardMonitorTimer: NodeJS.Timeout | null = null;
let lastCapturedClipboardText = '';
let lastCapturedClipboardImageKey: string | null = null;
let tray: Tray | null = null;

function stopClipboardMonitor(): void {
  if (clipboardMonitorTimer) {
    clearInterval(clipboardMonitorTimer);
    clipboardMonitorTimer = null;
  }
}

function syncClipboardMonitorState(enabled: boolean, paused: boolean): boolean {
  clipboardMonitorEnabled = enabled;
  clipboardMonitorPaused = paused;
  if (!enabled || paused) {
    stopClipboardMonitor();
    return false;
  }
  if (!clipboardMonitorTimer) {
    try {
      lastCapturedClipboardText = clipboard.readText() || '';
    } catch {
      lastCapturedClipboardText = '';
    }
    try {
      lastCapturedClipboardImageKey = readPngFromClipboardIfChanged(clipboard).key;
    } catch {
      lastCapturedClipboardImageKey = null;
    }
    clipboardMonitorTimer = setInterval(() => {
      if (
        !clipboardMonitorEnabled ||
        clipboardMonitorPaused ||
        !mainWindow ||
        mainWindow.isDestroyed()
      ) {
        return;
      }
      try {
        const currentText = clipboard.readText();
        if (
          currentText &&
          currentText.trim() &&
          currentText !== lastCapturedClipboardText &&
          currentText.length <= MAX_CLIPBOARD_CAPTURE_CHARS
        ) {
          lastCapturedClipboardText = currentText;
          mainWindow.webContents.send('clipboard-text-captured', {
            text: currentText,
            capturedAt: Date.now(),
          });
        }
      } catch {
        // ignore transient clipboard text read locks on Windows
      }
      try {
        const imgRes = readPngFromClipboardIfChanged(clipboard, {
          lastCapturedKey: lastCapturedClipboardImageKey,
        });
        lastCapturedClipboardImageKey = imgRes.key;
        if (imgRes.changed && imgRes.dataUrl) {
          mainWindow.webContents.send('clipboard-image-captured', {
            dataUrl: imgRes.dataUrl,
            width: imgRes.width ?? 0,
            height: imgRes.height ?? 0,
            capturedAt: Date.now(),
          });
        }
      } catch {
        // ignore transient clipboard image read locks on Windows
      }
    }, 1000);
  }
  return Boolean(clipboardMonitorTimer);
}
let isPanelVisible = true;
let currentAccelerator = 'Alt+Space';
let currentPanelEdge: 'left' | 'right' = 'right';
let currentPanelWidthPercent = 35;
let monitorSettings: MainMonitorSettings = {
  mode: 'primary',
  targetDisplayId: null,
  enabledDisplayIds: [],
  edgeOverrides: {},
};
let activeDisplayId: number | null = null;
let showEdgeHandleState = true;
let isDictatingState = false;
let shortcutLabelState = 'Alt + Space';
let themePresetState: ThemePreset = 'dark';
let suppressBlurUntil = 0;
let nativeDialogDepth = 0;
const hoveredCompanionDisplayIds = new Set<number>();
const registeredAppAccelerators = new Set<string>();
interface AppHotkeyBindingEntry {
  id: string;
  name: string;
  cmd: string;
  args?: string;
  hotkey: string;
}
let cachedAppHotkeyBindings: AppHotkeyBindingEntry[] = [];
let updateCheckInterval: NodeJS.Timeout | null = null;
let iconCachePruneTimer: NodeJS.Timeout | null = null;
let activeUpdateCancellationToken: UpdaterCancellationToken | null = null;
let updateDownloadCancelled = false;
let lastMainWindowDisplayId: number | null = null;
let lastCpuSample: { totalIdle: number; totalTick: number } | null = null;

interface MainUpdateState {
  status:
    | 'idle'
    | 'checking'
    | 'available'
    | 'not-available'
    | 'downloading'
    | 'downloaded'
    | 'error';
  currentVersion: string;
  latestVersion?: string;
  releaseNotes?: string;
  releaseUrl?: string;
  downloadPercent?: number;
  error?: string;
  lastCheckedAt?: number;
  canQuitAndInstall?: boolean;
}

let updateState: MainUpdateState = {
  status: 'idle',
  currentVersion: app.getVersion(),
  releaseUrl: GITHUB_RELEASES_URL,
};

// Persistent Local Speech-to-Text Python Worker & Windows SAPI MemoryStream Daemon state
let sttWorkerProcess: ChildProcessWithoutNullStreams | null = null;
let sttWorkerReady = false;
let sttWorkerInitPromise: Promise<boolean> | null = null;
let sttWorkerFailedAt = 0;
let sttPendingRequests = new Map<string, (resp: Record<string, unknown>) => void>();
let sttStatusCache: {
  available: boolean;
  fasterWhisperAvailable: boolean;
  cudaAvailable: boolean;
  gpuName?: string;
  gpuVramMb?: number;
  cpuThreads?: number;
  windowsSapiAvailable: boolean;
  activeModel?: string;
} | null = null;

let sapiWorkerProcess: ChildProcessWithoutNullStreams | null = null;
let sapiWorkerReady = false;
let sapiWorkerInitPromise: Promise<boolean> | null = null;
let sapiWorkerFailedAt = 0;
let sapiPendingRequests = new Map<string, (resp: Record<string, unknown>) => void>();


const ALLOWED_PROTOCOLS = new Set([
  'https:',
  'http:',
  'vscode:',
  'x-github-client:',
  'spotify:',
  'slack:',
  'figma:',
  'notion:',
  'obsidian:',
  'ms-calculator:',
  'mailto:',
  'app:',
  'shell:',
]);

let sttCommandChain: Promise<unknown> = Promise.resolve();
let sapiCommandChain: Promise<unknown> = Promise.resolve();
let sttInstallInFlight: Promise<Record<string, unknown>> | null = null;
let sttInstallProcess: ChildProcess | null = null;
let sttInstallCancelled = false;
let sttIdleTimer: NodeJS.Timeout | null = null;
let sapiIdleTimer: NodeJS.Timeout | null = null;
const STT_WORKER_IDLE_MS = 5 * 60 * 1000; // Reclaim native worker RAM after 5m idle

function emitSttInstallProgress(progress: {
  step: number;
  totalSteps: number;
  percent: number;
  label: string;
}): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('python-stt-install-progress', progress);
  }
}

function killSttInstallProcess(): void {
  const proc = sttInstallProcess;
  if (!proc) return;
  sttInstallProcess = null;
  try {
    if (process.platform === 'win32' && proc.pid) {
      const taskkillBin = resolveWinSystem32Binary('taskkill.exe');
      execFile(
        taskkillBin,
        ['/PID', String(proc.pid), '/T', '/F'],
        { windowsHide: true },
        () => {
          // ignore if already exited
        }
      );
    } else {
      proc.kill('SIGTERM');
    }
  } catch {
    try {
      proc.kill();
    } catch {
      // ignore
    }
  }
}

export { StoreBackupInfo };

let storeEngineInstance: StoreEngine | null = null;
let iconMigrationChecked = false;

function getStorePath(): string {
  return path.join(app.getPath('userData'), 'sideflow-config.json');
}

function getBackupsDir(): string {
  return path.join(app.getPath('userData'), 'backups');
}

function getIconCacheDir(): string {
  return path.join(app.getPath('userData'), 'icon-cache');
}

function getOnnxModelCacheDir(): string {
  return path.join(app.getPath('userData'), 'models', 'onnx-cache');
}

function getStoreEngine(): StoreEngine {
  if (!storeEngineInstance) {
    storeEngineInstance = new StoreEngine({
      storePath: getStorePath(),
      backupsDir: getBackupsDir(),
      isPackaged: app.isPackaged,
    });
  }
  if (!iconMigrationChecked) {
    iconMigrationChecked = true;
    try {
      const store = storeEngineInstance.read();
      if (migrateDrawerIconsInStore(store, getIconCacheDir())) {
        storeEngineInstance.write('sideflow_drawers', store.sideflow_drawers);
      }
    } catch {
      // ignore non-critical icon cache migration warning
    }
  }
  return storeEngineInstance;
}

function listStoreBackupsSync(): StoreBackupInfo[] {
  return getStoreEngine().listBackupsSync();
}

function writeBackupSnapshotSync(
  data: Record<string, unknown>,
  forceTimestampName = false
): StoreBackupInfo | null {
  return getStoreEngine().writeBackupSnapshotSync(
    data,
    forceTimestampName ? 'manual' : 'daily'
  );
}

function readLocalStore(): Record<string, unknown> {
  return getStoreEngine().read();
}

function flushLocalStoreSync(): void {
  if (storeEngineInstance) {
    storeEngineInstance.flushSync();
  }
}

function writeLocalStore(key: string, value: unknown): void {
  getStoreEngine().write(key, value);
}

function getAutoLaunchState(): { enabled: boolean; isPackaged: boolean } {
  const store = readLocalStore();
  if (typeof store.sideflow_open_at_login === 'boolean') {
    return {
      enabled: store.sideflow_open_at_login,
      isPackaged: app.isPackaged,
    };
  }
  if (app.isPackaged && (process.platform === 'win32' || process.platform === 'darwin')) {
    try {
      const settings = app.getLoginItemSettings();
      return {
        enabled: Boolean(settings.openAtLogin),
        isPackaged: true,
      };
    } catch {
      // ignore
    }
  }
  return {
    enabled: true,
    isPackaged: app.isPackaged,
  };
}

function setAutoLaunchState(enabled: boolean): { enabled: boolean; isPackaged: boolean } {
  const nextEnabled = Boolean(enabled);
  writeLocalStore('sideflow_open_at_login', nextEnabled);
  if (app.isPackaged && (process.platform === 'win32' || process.platform === 'darwin')) {
    try {
      const launchPath =
        process.env.PORTABLE_EXECUTABLE_FILE?.trim() || process.execPath;
      app.setLoginItemSettings({
        openAtLogin: nextEnabled,
        path: launchPath,
      });
    } catch (err) {
      console.error('[SideFlow] Failed to set login item settings:', err);
    }
  }
  updateTrayMenu();
  return {
    enabled: nextEnabled,
    isPackaged: app.isPackaged,
  };
}

function isNewerSemver(currentVer: string, candidateVer: string): boolean {
  const clean = (v: string) =>
    v
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const curr = clean(currentVer);
  const cand = clean(candidateVer);
  for (let i = 0; i < 3; i++) {
    const a = curr[i] || 0;
    const b = cand[i] || 0;
    if (b > a) return true;
    if (b < a) return false;
  }
  return false;
}

function isTrustedReleaseUrl(candidate: unknown): candidate is string {
  if (typeof candidate !== 'string' || !candidate.trim()) return false;
  try {
    const parsed = new URL(candidate.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      (host === 'github.com' &&
        parsed.pathname.toLowerCase().startsWith(
          `/${GITHUB_OWNER.toLowerCase()}/${GITHUB_REPO.toLowerCase()}/`
        )) ||
      host === 'objects.githubusercontent.com' ||
      host.endsWith('.githubusercontent.com')
    );
  } catch {
    return false;
  }
}

function broadcastUpdateState(patch: Partial<MainUpdateState>): MainUpdateState {
  updateState = {
    ...updateState,
    currentVersion: app.getVersion(),
    ...patch,
  };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('update-status-changed', updateState);
  }
  updateTrayMenu();
  return updateState;
}

function checkGitHubReleaseFallback(): Promise<MainUpdateState> {
  return new Promise((resolve) => {
    const options: https.RequestOptions = {
      hostname: 'api.github.com',
      path: `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`,
      method: 'GET',
      headers: {
        'User-Agent': `SideFlow-Desktop/${app.getVersion()}`,
        Accept: 'application/vnd.github+json',
      },
      timeout: 8000,
    };

    const req = https.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => {
        body += chunk;
      });
      res.on('end', () => {
        if (res.statusCode === 404) {
          // No GitHub release published yet; current build is up to date
          resolve(
            broadcastUpdateState({
              status: 'not-available',
              latestVersion: app.getVersion(),
              lastCheckedAt: Date.now(),
              error: undefined,
            })
          );
          return;
        }
        if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
          resolve(
            broadcastUpdateState({
              status: 'error',
              latestVersion: app.getVersion(),
              lastCheckedAt: Date.now(),
              error: `GitHub Releases returned HTTP ${res.statusCode || 'unknown'}`,
            })
          );
          return;
        }
        try {
          const parsed = JSON.parse(body) as {
            tag_name?: string;
            html_url?: string;
            body?: string;
            assets?: Array<{ name?: string; browser_download_url?: string }>;
          };
          const rawTag = (parsed.tag_name || '').replace(/^v/i, '').trim();
          const latestVersion = rawTag || app.getVersion();
          const assets = parsed.assets || [];
          const setupAsset =
            assets.find((a) => a.name && /setup.*\.exe$/i.test(a.name)) ||
            assets.find((a) => a.name && a.name.toLowerCase().endsWith('.exe'));
          const candidateUrl =
            setupAsset?.browser_download_url || parsed.html_url || GITHUB_RELEASES_URL;
          const releaseUrl = isTrustedReleaseUrl(candidateUrl)
            ? candidateUrl
            : GITHUB_RELEASES_URL;

          if (isNewerSemver(app.getVersion(), latestVersion)) {
            resolve(
              broadcastUpdateState({
                status: 'available',
                latestVersion,
                releaseNotes: typeof parsed.body === 'string' ? parsed.body : undefined,
                releaseUrl,
                lastCheckedAt: Date.now(),
                canQuitAndInstall: false,
                error: undefined,
              })
            );
          } else {
            resolve(
              broadcastUpdateState({
                status: 'not-available',
                latestVersion,
                releaseUrl,
                lastCheckedAt: Date.now(),
                canQuitAndInstall: false,
                error: undefined,
              })
            );
          }
        } catch {
          resolve(
            broadcastUpdateState({
              status: 'error',
              latestVersion: app.getVersion(),
              lastCheckedAt: Date.now(),
              error: 'Failed to parse GitHub Releases response',
            })
          );
        }
      });
    });

    req.on('error', (err) => {
      resolve(
        broadcastUpdateState({
          status: 'error',
          latestVersion: app.getVersion(),
          lastCheckedAt: Date.now(),
          error: err?.message || 'Unable to connect to GitHub Releases',
        })
      );
    });

    req.on('timeout', () => {
      req.destroy();
      resolve(
        broadcastUpdateState({
          status: 'error',
          latestVersion: app.getVersion(),
          lastCheckedAt: Date.now(),
          error: 'GitHub Releases check timed out',
        })
      );
    });

    req.end();
  });
}

async function performUpdateCheck(isManual = false): Promise<MainUpdateState> {
  const store = readLocalStore();
  if (store.sideflow_strict_offline === true) {
    if (isManual) {
      broadcastUpdateState({
        status: 'error',
        latestVersion: app.getVersion(),
        lastCheckedAt: Date.now(),
        canQuitAndInstall: false,
        error: 'Update checks paused (Strict Offline Mode)',
      });
    }
    return updateState;
  }
  if (updateState.status === 'checking' || updateState.status === 'downloading') {
    return updateState;
  }

  broadcastUpdateState({
    status: 'checking',
    error: undefined,
  });

  if (app.isPackaged && !process.env.PORTABLE_EXECUTABLE_DIR) {
    try {
      await autoUpdater.checkForUpdates();
      return updateState;
    } catch {
      return checkGitHubReleaseFallback();
    }
  }

  return checkGitHubReleaseFallback();
}

function fetchHttpsText(url: string, timeoutMs = 10000, maxRedirects = 4): Promise<string | null> {
  return new Promise((resolve) => {
    if (!url || !url.startsWith('https://') || maxRedirects < 0) {
      resolve(null);
      return;
    }
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': `SideFlow/${app.getVersion()}`,
          Accept: '*/*',
        },
        timeout: timeoutMs,
      },
      (res) => {
        const status = res.statusCode || 0;
        if (
          (status === 301 || status === 302 || status === 303 || status === 307 || status === 308) &&
          res.headers.location
        ) {
          res.resume();
          const redirectUrl = new URL(res.headers.location, url).toString();
          resolve(fetchHttpsText(redirectUrl, timeoutMs, maxRedirects - 1));
          return;
        }
        if (status < 200 || status >= 300) {
          res.resume();
          resolve(null);
          return;
        }
        let body = '';
        res.setEncoding('utf-8');
        res.on('data', (chunk: string) => {
          if (body.length < 512 * 1024) {
            body += chunk;
          }
        });
        res.on('end', () => resolve(body));
      }
    );
    req.on('error', () => resolve(null));
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
  });
}

async function verifyLatestReleaseManifestOnline(
  latestVersion?: string
): Promise<{ valid: boolean; error?: string }> {
  const tag = latestVersion ? `v${latestVersion.replace(/^v/i, '')}` : 'latest';
  const baseDownloadUrl =
    tag === 'latest'
      ? `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest/download`
      : `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/${tag}`;

  const ymlText = await fetchHttpsText(`${baseDownloadUrl}/latest.yml`);
  if (!ymlText) {
    return {
      valid: false,
      error: 'Could not retrieve latest.yml release manifest over HTTPS',
    };
  }
  const sigText = await fetchHttpsText(`${baseDownloadUrl}/latest.yml.sig`);
  const result = verifyReleaseManifest({
    ymlText,
    signatureBase64: sigText,
  });
  return { valid: result.valid, error: result.error };
}

function setupAutoUpdater(): void {
  // Opt-in updates: never download or execute unsigned binaries silently without explicit user consent
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  (
    autoUpdater as unknown as { verifyUpdateCodeSignature?: boolean }
  ).verifyUpdateCodeSignature = false;

  autoUpdater.on('checking-for-update', () => {
    broadcastUpdateState({
      status: 'checking',
      error: undefined,
    });
  });

  autoUpdater.on('update-available', (info) => {
    broadcastUpdateState({
      status: 'available',
      latestVersion: info.version,
      releaseNotes:
        typeof info.releaseNotes === 'string' ? info.releaseNotes : undefined,
      downloadPercent: undefined,
      lastCheckedAt: Date.now(),
      canQuitAndInstall: false,
      error: undefined,
    });
  });

  autoUpdater.on('download-progress', (progress) => {
    broadcastUpdateState({
      status: 'downloading',
      downloadPercent: Math.round(progress.percent || 0),
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    activeUpdateCancellationToken = null;
    updateDownloadCancelled = false;
    broadcastUpdateState({
      status: 'downloaded',
      latestVersion: info.version,
      downloadPercent: 100,
      lastCheckedAt: Date.now(),
      canQuitAndInstall: true,
      error: undefined,
    });
  });

  autoUpdater.on('update-not-available', (info) => {
    broadcastUpdateState({
      status: 'not-available',
      latestVersion: info?.version || app.getVersion(),
      lastCheckedAt: Date.now(),
      canQuitAndInstall: false,
      error: undefined,
    });
  });

  autoUpdater.on('update-cancelled', () => {
    activeUpdateCancellationToken = null;
    updateDownloadCancelled = false;
    if (updateState.status === 'downloading') {
      broadcastUpdateState({
        status:
          updateState.latestVersion &&
          isNewerSemver(app.getVersion(), updateState.latestVersion)
            ? 'available'
            : 'idle',
        downloadPercent: undefined,
        canQuitAndInstall: false,
        error: undefined,
      });
    }
  });

  autoUpdater.on('error', (err) => {
    activeUpdateCancellationToken = null;
    if (updateDownloadCancelled) {
      return;
    }
    const msg = err?.message || String(err || 'Update operation failed');
    if (updateState.status === 'checking') {
      console.warn(
        '[SideFlow] autoUpdater error during check, falling back to GitHub API:',
        msg
      );
      void checkGitHubReleaseFallback();
      return;
    }
    console.error('[SideFlow] autoUpdater error during', updateState.status, msg);
    broadcastUpdateState({
      status: 'error',
      downloadPercent: undefined,
      canQuitAndInstall: false,
      error: msg,
    });
  });
}

function createTrayIcon(): Electron.NativeImage {
  const candidates = [
    ...(app.isPackaged && process.resourcesPath
      ? [path.join(process.resourcesPath, 'electron/icon.png')]
      : []),
    path.join(__dirname, '../electron/icon.png'),
    path.join(__dirname, 'icon.png'),
    path.join(process.resourcesPath || '', 'electron/icon.png'),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      const img = nativeImage.createFromPath(candidate);
      if (!img.isEmpty()) {
        return img.resize({ width: 16, height: 16 });
      }
    }
  }

  // Fallback 16x16 indigo-cyan SideFlow icon data URL (bidirectional arrow between vertical waves)
  const fallbackBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAADKklEQVR4nE2TXWhcRRTH/2dm7tyP3ex3kjbVmq5GUxF8kD4I1eBDYoW+KGolVgXTN/vkUyHSu2rFR19ERbAPog+CIEWDEgQ/QPNgX9pCrVDaIDY1ZLebbHbv7r175x65extwYA7DOTNnzvn9Zwj/G/43N0v/XOnu7+y0CVoj3AtonRoUJypcf9i9/fZT5e29EMH3BTcafOzkqt/aHJwKgkFNe0LEAFgQWCiwsiFsFwN2E7dca1b2Oed/OTflUwNEaZZji6t+85bVEOoOSuMWrv21A+0pGE7AUkFoD312MDtbQivIIyzMoDbRfue3t8Z9ceajy+Wd1vB0L+iYkGFeW3qUp2eKHMbMpGhUQGiY64dsfv3EfRwiNr3+ptnum9NLv3NFrK/3p+JEFJUrZavNYuX7v2n+6TqFhkhol0i7NEgkLcxN0YVf27QVkFSukaGkwsaN7gFlpMWsLJCxMCQDN+8gYYHA2Ki4uRGDoMdIWMIbI0RWDHYk2CEIFyxSwmTZ2I0kHjsyjoX5g/jywr9YOjGL7cgZzVPP1/H5T9t45vEyjjziYBcEciQiACoVaAiFQlXh5Zfux3sf3sCbrzyI5+YnUZ8ugoXE4kINh9cK8L/ewvKLk2j82MfQytRVqU1buCsIYDkg7WZr2wNU6meQawFOti+xCUn2NKCyMiw0O4Qvvmtj+Y1pnP14C1c3BL5a20ViA9c7wLdXd/D+CzV8crGHNlkoO4xIAyJNEwuF3JiLi9cIq2s9LB6v4rOf+yju81Ca9PDpHwFePTqGlesDrDUJXkHAqKxIlUgilhYSKChXohcJCAW4RcJQAqwAZyzzdRNA5gQSzaM2QhskJu4tbkhXdyLyTKVMyfGjHn64NGArL2E0w2hA5yRW1kN+9iGN8XxsBo420qHOzD35WyNyc8ubja3uhG9xE+XaEH82FeximgAjBnAJXWFwuBZjU1joHahif9x598qTxbMEnwU3gLlznUYzkEsBh1WdY2E0E6e0bWTEXeKeEoldcFo1Lz5/6Ym8n95+V7tsnLnM5fWb0dRuP6LIymTKvjNGxAslzQ9U+7c/OFi6s3foP3gzPVo6j3ULAAAAAElFTkSuQmCC';
  return nativeImage.createFromDataURL(`data:image/png;base64,${fallbackBase64}`);
}

function buildTrayMonitorSubmenu(): Electron.MenuItemConstructorOptions[] {
  let displays: MainMonitorDisplayInfo[] = [];
  try {
    displays = getAllMonitorDisplayInfos();
  } catch {
    displays = [];
  }

  const items: Electron.MenuItemConstructorOptions[] = [
    {
      label: 'Primary Monitor Only',
      type: 'radio',
      checked: monitorSettings.mode === 'primary',
      click: () => {
        applyMonitorSettingsFromMain({
          ...monitorSettings,
          mode: 'primary',
        });
      },
    },
    {
      label: 'All Monitors (Open at Mouse Cursor)',
      type: 'radio',
      checked: monitorSettings.mode === 'all',
      click: () => {
        applyMonitorSettingsFromMain({
          ...monitorSettings,
          mode: 'all',
        });
      },
    },
  ];

  if (displays.length > 0) {
    items.push({ type: 'separator' });
    for (const d of displays) {
      const resLabel = `${d.bounds.width}×${d.bounds.height}`;
      const primarySuffix = d.isPrimary ? ' [Primary]' : '';
      items.push({
        label: `Monitor ${d.index}: ${d.label} (${resLabel})${primarySuffix}`,
        type: 'radio',
        checked:
          monitorSettings.mode === 'single' &&
          monitorSettings.targetDisplayId === d.id,
        click: () => {
          applyMonitorSettingsFromMain({
            ...monitorSettings,
            mode: 'single',
            targetDisplayId: d.id,
          });
        },
      });
    }
  }

  if (monitorSettings.mode === 'custom') {
    items.push({ type: 'separator' });
    items.push({
      label: `Custom Multi-Monitor Subset (${
        getEnabledMonitorDisplays(displays).length
      } active)`,
      type: 'radio',
      checked: true,
      click: () => navigateToTabFromMain('settings'),
    });
  }

  return items;
}

function updateTrayMenu(): void {
  if (!tray) return;

  const autoLaunch = getAutoLaunchState();
  const updateLabel =
    updateState.status === 'downloaded'
      ? `Restart to Apply Update (v${updateState.latestVersion || ''})`
      : updateState.status === 'downloading'
      ? `Downloading Update (${updateState.downloadPercent ?? 0}%)...`
      : updateState.status === 'available'
      ? `Download Update (v${updateState.latestVersion || ''})`
      : 'Check for Updates...';

  const contextMenu = Menu.buildFromTemplate([
    {
      label: `Toggle SideFlow Panel (${currentAccelerator})`,
      click: () => togglePanelFromMain(),
    },
    { type: 'separator' },
    {
      label: 'Open App Drawers (Dock)',
      click: () => navigateToTabFromMain('drawers'),
    },
    {
      label: 'Quick Flowchart',
      click: () => navigateToTabFromMain('flowchart'),
    },
    {
      label: 'Voice Dictation Notes',
      click: () => navigateToTabFromMain('notes'),
    },
    {
      label: 'Configure Hotkey & Settings',
      click: () => navigateToTabFromMain('settings'),
    },
    {
      label:
        process.platform === 'darwin'
          ? 'Command Palette (Cmd+K)'
          : 'Command Palette (Ctrl+K)',
      click: () => triggerMainOverlayFromTray('open-command-palette'),
    },
    {
      label: 'Setup Wizard & Help',
      click: () => triggerMainOverlayFromTray('open-onboarding-wizard'),
    },
    {
      label: 'Monitor Display',
      submenu: buildTrayMonitorSubmenu(),
    },
    { type: 'separator' },
    {
      label: 'Start SideFlow at Login',
      type: 'checkbox',
      checked: autoLaunch.enabled,
      click: (menuItem) => {
        setAutoLaunchState(menuItem.checked);
      },
    },
    {
      label: updateLabel,
      click: () => {
        if (updateState.status === 'downloaded' && updateState.canQuitAndInstall) {
          flushLocalStoreSync();
          setImmediate(() => autoUpdater.quitAndInstall(false, true));
          return;
        }
        navigateToTabFromMain('settings');
        if (updateState.status !== 'available') {
          void performUpdateCheck(true);
        }
      },
    },
    { type: 'separator' },
    {
      label: `Quit SideFlow (v${app.getVersion()})`,
      click: () => app.quit(),
    },
  ]);

  tray.setToolTip(`SideFlow v${app.getVersion()} (${currentAccelerator})`);
  tray.setContextMenu(contextMenu);
}

function clearRetractedHideTimer(): void {
  if (retractedHideTimer !== null) {
    clearTimeout(retractedHideTimer);
    retractedHideTimer = null;
  }
}

function syncClosedMainWindowMouseForwarding(): void {
  if (!mainWindow || mainWindow.isDestroyed() || isPanelVisible) return;
  clearRetractedHideTimer();
  // Companion 40x96 edgeTabWindow handles edge hover/click while retracted, avoiding 60-120Hz Win32 cursor polling on mainWindow
  mainWindow.setIgnoreMouseEvents(true);
  if (!isDictatingState) {
    retractedHideTimer = setTimeout(() => {
      retractedHideTimer = null;
      if (
        !isPanelVisible &&
        !isDictatingState &&
        mainWindow &&
        !mainWindow.isDestroyed() &&
        mainWindow.isVisible()
      ) {
        mainWindow.hide();
      }
    }, RETRACT_HIDE_DELAY_MS);
  }
}

function openPanelOnDisplay(
  targetDisplayId: number,
  switchToTab?: 'drawers' | 'flowchart' | 'notes' | 'settings'
): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  clearRetractedHideTimer();
  hoveredCompanionDisplayIds.clear();
  suppressBlurUntil = Date.now() + 500;

  const allDisplays = getAllMonitorDisplayInfos();
  const enabledDisplays = getEnabledMonitorDisplays(allDisplays);
  const targetDisplay =
    enabledDisplays.find((d) => d.id === targetDisplayId) ??
    ensureValidActiveDisplay(allDisplays);

  activeDisplayId = targetDisplay.id;
  const effectiveEdge = getEffectiveEdgeForDisplay(targetDisplay.id);
  const nextBounds = computePanelBoundsForDisplay(
    targetDisplay,
    effectiveEdge,
    currentPanelWidthPercent
  );
  setWindowBoundsCrossDpiSafe(mainWindow, nextBounds, {
    displayId: targetDisplay.id,
  });

  isPanelVisible = true;
  mainWindow.setIgnoreMouseEvents(false);
  if (!isE2eHeadless) {
    mainWindow.show();
    mainWindow.focus();
  }

  broadcastDisplayState();
  mainWindow.webContents.send('set-panel-visibility', true);
  if (switchToTab) {
    mainWindow.webContents.send('switch-tab', switchToTab);
  }
  syncEdgeTabWindows();
}

function closePanelFromMain(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  isPanelVisible = false;
  syncClosedMainWindowMouseForwarding();
  mainWindow.webContents.send('set-panel-visibility', false);
  syncEdgeTabWindows();
}

function resolveCursorOrConfiguredDisplay(
  allDisplays: MainMonitorDisplayInfo[]
): MainMonitorDisplayInfo | undefined {
  const enabled = getEnabledMonitorDisplays(allDisplays);
  if (enabled.length === 0) return undefined;

  if (monitorSettings.mode === 'primary' || monitorSettings.mode === 'single') {
    return enabled[0];
  }

  try {
    const cursorPt = screen.getCursorScreenPoint();
    const cursorDisp = screen.getDisplayNearestPoint(cursorPt);
    const cursorMatch = enabled.find((d) => d.id === cursorDisp.id);
    if (cursorMatch) {
      return cursorMatch;
    }
  } catch {
    // fallback below
  }
  return undefined;
}

function togglePanelFromMain(forceState?: boolean): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  const allDisplays = getAllMonitorDisplayInfos();
  const enabled = getEnabledMonitorDisplays(allDisplays);
  const currentActive = ensureValidActiveDisplay(allDisplays);

  if (typeof forceState === 'boolean') {
    if (!forceState) {
      closePanelFromMain();
      return;
    }
    const preferred =
      resolveCursorOrConfiguredDisplay(allDisplays) ?? currentActive;
    openPanelOnDisplay(preferred.id);
    return;
  }

  // Single-screen modes ('primary' | 'single')
  if (monitorSettings.mode === 'primary' || monitorSettings.mode === 'single') {
    const target = enabled[0] ?? currentActive;
    if (!isPanelVisible || activeDisplayId !== target.id) {
      openPanelOnDisplay(target.id);
    } else {
      closePanelFromMain();
    }
    return;
  }

  // Multi-monitor modes ('all' | 'custom'): check cursor display
  const cursorMatch = resolveCursorOrConfiguredDisplay(allDisplays);
  if (cursorMatch) {
    if (!isPanelVisible) {
      openPanelOnDisplay(cursorMatch.id);
    } else if (activeDisplayId !== cursorMatch.id) {
      // Immediately move open panel onto the monitor where the mouse is
      openPanelOnDisplay(cursorMatch.id);
    } else {
      closePanelFromMain();
    }
    return;
  }

  // Cursor is on an excluded monitor in 'custom' mode
  if (isPanelVisible) {
    closePanelFromMain();
  } else {
    const fallback =
      enabled.find((d) => d.id === activeDisplayId) ??
      enabled[0] ??
      currentActive;
    openPanelOnDisplay(fallback.id);
  }
}

function navigateToTabFromMain(tab: 'drawers' | 'flowchart' | 'notes' | 'settings'): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const allDisplays = getAllMonitorDisplayInfos();
  const currentActive = ensureValidActiveDisplay(allDisplays);
  const preferred =
    resolveCursorOrConfiguredDisplay(allDisplays) ?? currentActive;
  openPanelOnDisplay(preferred.id, tab);
}

function triggerMainOverlayFromTray(
  channel: 'open-command-palette' | 'open-onboarding-wizard'
): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const allDisplays = getAllMonitorDisplayInfos();
  const currentActive = ensureValidActiveDisplay(allDisplays);
  const preferred =
    resolveCursorOrConfiguredDisplay(allDisplays) ?? currentActive;
  openPanelOnDisplay(preferred.id);
  mainWindow.webContents.send(channel);
}

const ACCELERATOR_KEY_TOKENS =
  '(?:[A-Za-z0-9]|Space|Tab|Enter|Backspace|Delete|Up|Down|Left|Right|F[1-9]|F1[0-2]|Plus|Minus|Equal|Comma|Period|Slash|Backslash|BracketLeft|BracketRight|Semicolon|Quote|Backquote)';

const VALID_ACCELERATOR_RE = new RegExp(
  `^(?:(?:CommandOrControl|Ctrl|Alt|Shift|Super)\\+)+${ACCELERATOR_KEY_TOKENS}$`,
  'i'
);

const VALID_APP_ACCELERATOR_RE = new RegExp(
  `^(?:(?:(?:CommandOrControl|Ctrl|Alt|Shift|Super)\\+)+${ACCELERATOR_KEY_TOKENS}|F(?:[1-9]|1[0-2]))$`,
  'i'
);

function applyRegisteredAppHotkeys(
  bindings: AppHotkeyBindingEntry[]
): { registeredCount: number; skippedConflicts: string[] } {
  for (const acc of registeredAppAccelerators) {
    try {
      globalShortcut.unregister(acc);
    } catch {
      // ignore
    }
  }
  registeredAppAccelerators.clear();
  cachedAppHotkeyBindings = bindings;

  const panelAccLower = currentAccelerator.replace(/\s+/g, '').toLowerCase();
  const seenLower = new Set<string>();
  const skippedConflicts: string[] = [];

  for (const binding of bindings) {
    if (!binding || typeof binding.hotkey !== 'string' || !binding.cmd) continue;
    const normalized = binding.hotkey.replace(/\s+/g, '');
    const conflictLabel = binding.name
      ? `${binding.name} (${normalized})`
      : normalized;
    if (!VALID_APP_ACCELERATOR_RE.test(normalized)) {
      skippedConflicts.push(conflictLabel);
      continue;
    }
    const lower = normalized.toLowerCase();
    if (lower === panelAccLower || seenLower.has(lower)) {
      skippedConflicts.push(conflictLabel);
      continue;
    }

    if (isE2eHeadless) {
      seenLower.add(lower);
      continue;
    }

    try {
      const ok = globalShortcut.register(normalized, () => {
        const parsedArgs = binding.args ? splitCliArgs(binding.args) : [];
        void launchNativeCommand(binding.cmd, parsedArgs).then((res) => {
          if (res.success && mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('app-hotkey-triggered', {
              id: binding.id,
              name: binding.name || 'Application',
              cmd: binding.cmd,
            });
          }
        });
      });
      if (ok) {
        registeredAppAccelerators.add(normalized);
        seenLower.add(lower);
      } else {
        skippedConflicts.push(conflictLabel);
      }
    } catch {
      skippedConflicts.push(conflictLabel);
    }
  }

  return {
    registeredCount: registeredAppAccelerators.size,
    skippedConflicts,
  };
}

function registerGlobalHotkey(accelerator: string): boolean {
  if (typeof accelerator !== 'string') return false;
  const normalized = accelerator.replace(/\s+/g, '');
  if (!VALID_ACCELERATOR_RE.test(normalized)) {
    return false;
  }

  const previousAccelerator = currentAccelerator;
  const normalizedLower = normalized.toLowerCase();
  if (isE2eHeadless) {
    currentAccelerator = normalized;
    updateTrayMenu();
    return true;
  }
  try {
    if (previousAccelerator) {
      globalShortcut.unregister(previousAccelerator);
    }
    for (const acc of Array.from(registeredAppAccelerators)) {
      if (acc.toLowerCase() === normalizedLower) {
        globalShortcut.unregister(acc);
        registeredAppAccelerators.delete(acc);
      }
    }
    const registered = globalShortcut.register(normalized, () => {
      togglePanelFromMain();
    });
    if (registered) {
      currentAccelerator = normalized;
      applyRegisteredAppHotkeys(cachedAppHotkeyBindings);
      updateTrayMenu();
      return true;
    }
    // Restore previous accelerator if registration failed
    if (previousAccelerator) {
      globalShortcut.register(previousAccelerator, () => {
        togglePanelFromMain();
      });
    }
    applyRegisteredAppHotkeys(cachedAppHotkeyBindings);
  } catch (err) {
    console.error('[SideFlow] Failed to register global shortcut:', accelerator, err);
    if (previousAccelerator) {
      try {
        globalShortcut.register(previousAccelerator, () => {
          togglePanelFromMain();
        });
      } catch {
        // ignore
      }
    }
    applyRegisteredAppHotkeys(cachedAppHotkeyBindings);
  }
  return false;
}

function launchNativeCommand(
  command: string,
  args?: string[]
): Promise<{ success: boolean; error?: string }> {
  return new Promise((resolve) => {
    const trimmed = (command || '').trim().replace(/^["']|["']$/g, '').trim();
    if (!trimmed) {
      resolve({ success: false, error: 'Empty command' });
      return;
    }

    const safeArgs = Array.isArray(args)
      ? args.filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
      : [];

    if (isUncPath(trimmed) || safeArgs.some((a) => isUncPath(a))) {
      resolve({
        success: false,
        error: 'Blocked unsafe UNC network path',
      });
      return;
    }

    // Check if URL or custom URI protocol (e.g. vscode://, spotify://, mailto:, ms-calculator:)
    // Excludes single-letter Windows drive paths like C:\...
    const isUriOrUrl = /^[a-zA-Z][a-zA-Z0-9+.-]+:/.test(trimmed);
    if (isUriOrUrl) {
      try {
        const parsed = new URL(trimmed);
        if (!ALLOWED_PROTOCOLS.has(parsed.protocol.toLowerCase())) {
          resolve({
            success: false,
            error: `Blocked disallowed URI protocol: ${parsed.protocol}`,
          });
          return;
        }
      } catch {
        resolve({ success: false, error: 'Invalid URI format' });
        return;
      }

      if (trimmed.toLowerCase().startsWith('app:')) {
        resolve({ success: true });
        return;
      }

      if (trimmed.toLowerCase().startsWith('shell:')) {
        if (!isAllowedShellUri(trimmed)) {
          resolve({
            success: false,
            error: 'Blocked unrestricted shell: URI',
          });
          return;
        }
        if (process.platform === 'win32') {
          try {
            const explorerBin = resolveWinSystem32Binary('explorer.exe');
            const child = spawn(explorerBin, [trimmed], {
              detached: true,
              stdio: 'ignore',
              shell: false,
            });
            child.on('spawn', () => {
              child.unref();
              resolve({ success: true });
            });
            child.on('error', (err) =>
              resolve({ success: false, error: err.message })
            );
          } catch (err) {
            resolve({
              success: false,
              error: err instanceof Error ? err.message : 'Failed to open shell folder',
            });
          }
          return;
        }
        resolve({ success: true });
        return;
      }

      shell
        .openExternal(trimmed)
        .then(() => resolve({ success: true }))
        .catch((err: Error) => resolve({ success: false, error: err.message }));
      return;
    }

    // Local file path, executable, shortcut, script, or bare system binary
    const hasPathSeparator = /[\\/]/.test(trimmed);
    const resolvedPath = hasPathSeparator ? path.resolve(trimmed) : trimmed;

    const fallbackExec = () => {
      let settled = false;
      const done = (result: { success: boolean; error?: string }) => {
        if (!settled) {
          settled = true;
          resolve(result);
        }
      };
      try {
        const isBatchScript =
          process.platform === 'win32' && /\.(bat|cmd)$/i.test(resolvedPath);
        const spawnBin =
          isBatchScript && safeArgs.length > 0
            ? resolveWinSystem32Binary('cmd.exe')
            : resolvedPath;
        const spawnArgs =
          isBatchScript && safeArgs.length > 0
            ? ['/c', resolvedPath, ...safeArgs]
            : safeArgs;
        const child = spawn(spawnBin, spawnArgs, {
          shell: false,
          windowsVerbatimArguments: false,
          detached: true,
          stdio: 'ignore',
        });
        child.on('error', (execErr: Error) => {
          done({ success: false, error: execErr.message });
        });
        child.on('spawn', () => {
          child.unref();
          done({ success: true });
        });
      } catch (err) {
        done({
          success: false,
          error: err instanceof Error ? err.message : 'Failed to launch executable',
        });
      }
    };

    if (safeArgs.length > 0) {
      fallbackExec();
      return;
    }

    shell
      .openPath(resolvedPath)
      .then((errMessage) => {
        if (!errMessage) {
          resolve({ success: true });
        } else {
          fallbackExec();
        }
      })
      .catch(() => {
        fallbackExec();
      });
  });
}

function getSttWorkerScriptPath(): string | null {
  const candidates = [
    ...(app.isPackaged && process.resourcesPath
      ? [path.join(process.resourcesPath, 'electron/stt_worker.py')]
      : []),
    path.join(__dirname, '../electron/stt_worker.py'),
    path.join(__dirname, 'stt_worker.py'),
    path.join(process.resourcesPath || '', 'electron/stt_worker.py'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function getManagedSttVenvPythonPath(): string {
  const venvDir = path.join(app.getPath('userData'), 'python-stt-venv');
  return process.platform === 'win32'
    ? path.join(venvDir, 'Scripts', 'python.exe')
    : path.join(venvDir, 'bin', 'python');
}

function resolvePythonCandidates(): Array<{ bin: string; prefixArgs: string[] }> {
  const candidates: Array<{ bin: string; prefixArgs: string[] }> = [];
  if (process.env.SIDEFLOW_PYTHON_PATH && fs.existsSync(process.env.SIDEFLOW_PYTHON_PATH)) {
    candidates.push({ bin: process.env.SIDEFLOW_PYTHON_PATH, prefixArgs: [] });
  }
  const managedVenvPython = getManagedSttVenvPythonPath();
  if (fs.existsSync(managedVenvPython)) {
    candidates.push({ bin: managedVenvPython, prefixArgs: [] });
  }
  const venvWin = path.join(__dirname, '../.venv/Scripts/python.exe');
  if (fs.existsSync(venvWin)) {
    candidates.push({ bin: venvWin, prefixArgs: [] });
  }
  candidates.push({ bin: 'python', prefixArgs: [] });
  if (process.platform === 'win32') {
    candidates.push({ bin: 'py', prefixArgs: ['-3'] });
  } else {
    candidates.push({ bin: 'python3', prefixArgs: [] });
  }
  return candidates;
}

function ensureSttWorker(): Promise<boolean> {
  if (sttWorkerProcess && sttWorkerReady) {
    return Promise.resolve(true);
  }
  if (sttWorkerInitPromise) {
    return sttWorkerInitPromise;
  }
  // Avoid re-spawning missing python on every audio chunk on standard work laptops (retry at most once per 60s)
  if (sttWorkerFailedAt > 0 && Date.now() - sttWorkerFailedAt < 60000) {
    return Promise.resolve(false);
  }

  const scriptPath = getSttWorkerScriptPath();
  if (!scriptPath) {
    sttWorkerFailedAt = Date.now();
    return Promise.resolve(false);
  }

  const pyCandidates = resolvePythonCandidates();

  sttWorkerInitPromise = new Promise<boolean>((resolve) => {
    let settled = false;
    let initTimer: NodeJS.Timeout | null = null;
    const finish = (ok: boolean) => {
      if (!settled) {
        settled = true;
        if (initTimer) {
          clearTimeout(initTimer);
          initTimer = null;
        }
        sttWorkerInitPromise = null;
        if (!ok) {
          sttWorkerFailedAt = Date.now();
        } else {
          sttWorkerFailedAt = 0;
        }
        resolve(ok);
      }
    };

    const trySpawnCandidate = (candIndex: number) => {
      if (settled) return;
      if (candIndex >= pyCandidates.length) {
        if (!sttStatusCache) {
          sttStatusCache = {
            available: process.platform === 'win32',
            fasterWhisperAvailable: false,
            cudaAvailable: false,
            windowsSapiAvailable: process.platform === 'win32',
          };
        }
        finish(false);
        return;
      }

      const { bin, prefixArgs } = pyCandidates[candIndex];
      try {
        const proc = spawn(bin, [...prefixArgs, '-u', scriptPath], {
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
        });
        sttWorkerProcess = proc;
        let stderrRing = '';
        proc.stderr.on('data', (chunk: Buffer) => {
          stderrRing = (stderrRing + chunk.toString('utf-8')).slice(-2048);
        });

        let gotInit = false;
        const rl = readline.createInterface({ input: proc.stdout });
        rl.on('line', (line) => {
          try {
            const parsed = JSON.parse(line.replace(/^\uFEFF/, '')) as Record<string, unknown>;
            if (parsed.id === 'init') {
              gotInit = true;
              const hasFasterWhisper = Boolean(parsed.fasterWhisperAvailable);
              if (sttWorkerProcess === proc) {
                sttWorkerReady = hasFasterWhisper;
              }
              sttStatusCache = {
                available: hasFasterWhisper || process.platform === 'win32',
                fasterWhisperAvailable: hasFasterWhisper,
                cudaAvailable: Boolean(parsed.cudaAvailable),
                gpuName: typeof parsed.gpuName === 'string' ? parsed.gpuName : undefined,
                gpuVramMb: typeof parsed.gpuVramMb === 'number' ? parsed.gpuVramMb : undefined,
                cpuThreads: typeof parsed.cpuThreads === 'number' ? parsed.cpuThreads : undefined,
                windowsSapiAvailable: process.platform === 'win32',
                activeModel: Boolean(parsed.cudaAvailable) ? 'distil-small.en' : 'base.en',
              };
              // If Python started but faster-whisper isn't installed, shut down idle python process immediately
              if (!hasFasterWhisper) {
                if (sttWorkerProcess === proc) {
                  sttWorkerReady = false;
                  sttWorkerProcess = null;
                }
                try {
                  rl.close();
                  proc.stdin.end();
                  proc.kill();
                } catch {
                  // ignore
                }
              }
              finish(hasFasterWhisper);
              return;
            }
            const reqId = String(parsed.id || '');
            const cb = sttPendingRequests.get(reqId);
            if (cb) {
              sttPendingRequests.delete(reqId);
              cb(parsed);
            }
          } catch {
            // ignore non-json stdout lines
          }
        });

        proc.on('error', () => {
          try {
            rl.close();
          } catch {
            // ignore
          }
          if (sttWorkerProcess === proc) {
            sttWorkerReady = false;
            sttWorkerProcess = null;
          }
          if (!gotInit && !settled) {
            trySpawnCandidate(candIndex + 1);
          } else {
            finish(false);
          }
        });

        proc.on('exit', (code) => {
          try {
            rl.close();
          } catch {
            // ignore
          }
          if (sttWorkerProcess === proc) {
            sttWorkerReady = false;
            sttWorkerProcess = null;
            for (const [, cb] of sttPendingRequests) {
              cb({
                success: false,
                error: stderrRing.trim()
                  ? `STT worker exited (${code ?? 'signal'}): ${stderrRing.trim().slice(-240)}`
                  : 'STT worker exited',
              });
            }
            sttPendingRequests.clear();
          }
          if (!gotInit && !settled) {
            trySpawnCandidate(candIndex + 1);
          } else {
            finish(false);
          }
        });
      } catch {
        trySpawnCandidate(candIndex + 1);
      }
    };

    initTimer = setTimeout(() => {
      if (!settled) {
        const proc = sttWorkerProcess;
        sttWorkerReady = false;
        sttWorkerProcess = null;
        try {
          proc?.stdin.end();
          proc?.kill();
        } catch {
          // ignore
        }
        finish(false);
      }
    }, 8000);

    trySpawnCandidate(0);
  });

  return sttWorkerInitPromise;
}

function resetSttWorkerIdleTimer(): void {
  if (sttIdleTimer) {
    clearTimeout(sttIdleTimer);
  }
  sttIdleTimer = setTimeout(() => {
    sttIdleTimer = null;
    if (sttPendingRequests.size === 0 && sttWorkerProcess) {
      const proc = sttWorkerProcess;
      sttWorkerReady = false;
      sttWorkerProcess = null;
      try {
        proc.stdin.end();
        proc.kill();
      } catch {
        // ignore
      }
    }
  }, STT_WORKER_IDLE_MS);
  sttIdleTimer.unref?.();
}

function sendSttWorkerCommand(
  payload: Record<string, unknown>,
  timeoutMs = 30000
): Promise<Record<string, unknown>> {
  const runTask = (): Promise<Record<string, unknown>> =>
    new Promise(async (resolve) => {
      const ok = await ensureSttWorker();
      const proc = sttWorkerProcess;
      if (!ok || !proc) {
        resolve({ success: false, error: 'Python faster-whisper worker unavailable' });
        return;
      }

      resetSttWorkerIdleTimer();
      const reqId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const timer = setTimeout(() => {
        sttPendingRequests.delete(reqId);
        if (sttWorkerProcess === proc) {
          sttWorkerReady = false;
          sttWorkerProcess = null;
          try {
            proc.kill();
          } catch {
            // ignore
          }
        }
        resolve({ success: false, error: 'STT worker timed out' });
      }, timeoutMs);

      sttPendingRequests.set(reqId, (resp) => {
        clearTimeout(timer);
        resetSttWorkerIdleTimer();
        resolve(resp);
      });

      try {
        proc.stdin.write(JSON.stringify({ ...payload, id: reqId }) + '\n');
      } catch (err) {
        clearTimeout(timer);
        sttPendingRequests.delete(reqId);
        resolve({
          success: false,
          error: err instanceof Error ? err.message : 'Failed to write to STT worker',
        });
      }
    });

  const queued = sttCommandChain.then(runTask, runTask);
  sttCommandChain = queued.catch(() => ({}));
  return queued;
}

const SAPI_DAEMON_PS_SCRIPT = `
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Speech
$engines = @{}

function Get-SapiEngine([string]$langCode) {
  $safeLang = if ($langCode) { ($langCode -replace '[^a-zA-Z-]', '') } else { 'en-US' }
  if (-not $safeLang) { $safeLang = 'en-US' }
  if ($engines.ContainsKey($safeLang)) {
    return $engines[$safeLang]
  }
  $rec = $null
  try {
    $culture = New-Object System.Globalization.CultureInfo($safeLang)
    $rec = New-Object System.Speech.Recognition.SpeechRecognitionEngine($culture)
  } catch {
    $rec = New-Object System.Speech.Recognition.SpeechRecognitionEngine
  }
  $rec.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
  $engines[$safeLang] = $rec
  return $rec
}

[Console]::Out.WriteLine('{"id":"init","ready":true}')
[Console]::Out.Flush()

while ($null -ne ($line = [Console]::In.ReadLine())) {
  $trimmed = $line.Trim()
  if (-not $trimmed) { continue }
  $reqId = ''
  try {
    $req = $trimmed | ConvertFrom-Json
    $reqId = [string]$req.id
    $cmd = [string]$req.cmd
    $lang = if ($req.lang) { [string]$req.lang } else { 'en-US' }
    if ($cmd -eq 'warmup') {
      $null = Get-SapiEngine $lang
      $out = @{ id = $reqId; success = $true; engineUsed = 'Windows Offline Speech (SAPI)' } | ConvertTo-Json -Compress
      [Console]::Out.WriteLine($out)
      [Console]::Out.Flush()
      continue
    }
    $b64 = [string]$req.pcm16Base64
    $sr = if ($req.sampleRate) { [int]$req.sampleRate } else { 16000 }
    $bytes = [Convert]::FromBase64String($b64)
    if ($bytes.Length -lt 1600) {
      $out = @{ id = $reqId; success = $true; text = ''; engineUsed = 'Windows Offline Speech (SAPI)' } | ConvertTo-Json -Compress
      [Console]::Out.WriteLine($out)
      [Console]::Out.Flush()
      continue
    }
    $rec = Get-SapiEngine $lang
    $ms = New-Object System.IO.MemoryStream(,$bytes)
    $sb = New-Object System.Text.StringBuilder
    try {
      $fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo($sr, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
      $rec.SetInputToAudioStream($ms, $fmt)
      while ($true) {
        $r = $rec.Recognize()
        if ($null -eq $r) { break }
        if ($r.Text) { [void]$sb.Append($r.Text + ' ') }
      }
    } finally {
      try { $rec.SetInputToNull() } catch {}
      $ms.Dispose()
    }
    $out = @{ id = $reqId; success = $true; text = $sb.ToString().Trim(); engineUsed = 'Windows Offline Speech (SAPI)' } | ConvertTo-Json -Compress
    [Console]::Out.WriteLine($out)
    [Console]::Out.Flush()
  } catch {
    $errResp = @{ id = $reqId; success = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress
    [Console]::Out.WriteLine($errResp)
    [Console]::Out.Flush()
  }
}
`;

function ensureSapiWorker(): Promise<boolean> {
  if (process.platform !== 'win32') return Promise.resolve(false);
  if (sapiWorkerProcess && sapiWorkerReady) return Promise.resolve(true);
  if (sapiWorkerInitPromise) return sapiWorkerInitPromise;
  if (sapiWorkerFailedAt > 0 && Date.now() - sapiWorkerFailedAt < 30000) {
    return Promise.resolve(false);
  }

  sapiWorkerInitPromise = new Promise<boolean>((resolve) => {
    let settled = false;
    let initTimer: NodeJS.Timeout | null = null;
    const finish = (ok: boolean) => {
      if (!settled) {
        settled = true;
        if (initTimer) {
          clearTimeout(initTimer);
          initTimer = null;
        }
        sapiWorkerInitPromise = null;
        sapiWorkerFailedAt = ok ? 0 : Date.now();
        resolve(ok);
      }
    };

    try {
      const encodedCmd = Buffer.from(SAPI_DAEMON_PS_SCRIPT, 'utf16le').toString('base64');
      const psBin = resolveWinSystem32Binary(
        'WindowsPowerShell\\v1.0\\powershell.exe'
      );
      const proc = spawn(
        psBin,
        [
          '-NoLogo',
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-EncodedCommand',
          encodedCmd,
        ],
        {
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
        }
      );
      sapiWorkerProcess = proc;
      // Drain stderr continuously so PowerShell CLIXML / progress messages never block pipe buffer
      proc.stderr.resume();

      const rl = readline.createInterface({ input: proc.stdout });
      rl.on('line', (line) => {
        try {
          const parsed = JSON.parse(line.replace(/^\uFEFF/, '')) as Record<string, unknown>;
          if (parsed.id === 'init') {
            if (sapiWorkerProcess === proc) {
              sapiWorkerReady = true;
            }
            finish(true);
            return;
          }
          const reqId = String(parsed.id || '');
          const cb = sapiPendingRequests.get(reqId);
          if (cb) {
            sapiPendingRequests.delete(reqId);
            cb(parsed);
          }
        } catch {
          // ignore non-json stdout lines
        }
      });

      proc.on('error', () => {
        try {
          rl.close();
        } catch {
          // ignore
        }
        if (sapiWorkerProcess === proc) {
          sapiWorkerReady = false;
          sapiWorkerProcess = null;
        }
        finish(false);
      });

      proc.on('exit', () => {
        try {
          rl.close();
        } catch {
          // ignore
        }
        if (sapiWorkerProcess === proc) {
          sapiWorkerReady = false;
          sapiWorkerProcess = null;
          for (const [, cb] of sapiPendingRequests) {
            cb({ success: false, error: 'SAPI worker exited' });
          }
          sapiPendingRequests.clear();
        }
        finish(false);
      });

      initTimer = setTimeout(() => {
        if (!settled) {
          if (sapiWorkerProcess === proc) {
            sapiWorkerReady = false;
            sapiWorkerProcess = null;
          }
          try {
            rl.close();
            proc.kill();
          } catch {
            // ignore
          }
          finish(false);
        }
      }, 15000);
    } catch {
      finish(false);
    }
  });

  return sapiWorkerInitPromise;
}

function resetSapiWorkerIdleTimer(): void {
  if (sapiIdleTimer) {
    clearTimeout(sapiIdleTimer);
  }
  sapiIdleTimer = setTimeout(() => {
    sapiIdleTimer = null;
    if (sapiPendingRequests.size === 0 && sapiWorkerProcess) {
      const proc = sapiWorkerProcess;
      sapiWorkerReady = false;
      sapiWorkerProcess = null;
      try {
        proc.stdin.end();
        proc.kill();
      } catch {
        // ignore
      }
    }
  }, STT_WORKER_IDLE_MS);
  sapiIdleTimer.unref?.();
}

function sendSapiWorkerCommand(
  payload: Record<string, unknown>,
  timeoutMs = 15000
): Promise<Record<string, unknown>> {
  const runTask = (): Promise<Record<string, unknown>> =>
    new Promise(async (resolve) => {
      const ok = await ensureSapiWorker();
      const proc = sapiWorkerProcess;
      if (!ok || !proc) {
        resolve({ success: false, error: 'Persistent Windows SAPI worker unavailable' });
        return;
      }

      resetSapiWorkerIdleTimer();
      const reqId = `sapi-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const timer = setTimeout(() => {
        sapiPendingRequests.delete(reqId);
        if (sapiWorkerProcess === proc) {
          sapiWorkerReady = false;
          sapiWorkerProcess = null;
          try {
            proc.kill();
          } catch {
            // ignore
          }
        }
        resolve({ success: false, error: 'Windows SAPI worker timed out' });
      }, timeoutMs);

      sapiPendingRequests.set(reqId, (resp) => {
        clearTimeout(timer);
        resetSapiWorkerIdleTimer();
        resolve(resp);
      });

      try {
        proc.stdin.write(JSON.stringify({ ...payload, id: reqId }) + '\n');
      } catch (err) {
        clearTimeout(timer);
        sapiPendingRequests.delete(reqId);
        resolve({
          success: false,
          error: err instanceof Error ? err.message : 'Failed to write to SAPI worker',
        });
      }
    });

  const queued = sapiCommandChain.then(runTask, runTask);
  sapiCommandChain = queued.catch(() => ({}));
  return queued;
}

async function transcribeWithWindowsSapi(
  pcm16Base64: string,
  sampleRate = 16000,
  lang = 'en-US'
): Promise<{
  success: boolean;
  text?: string;
  engineUsed?: string;
  durationMs?: number;
  error?: string;
}> {
  if (process.platform !== 'win32') {
    return { success: false, error: 'Windows SAPI is only supported on Windows' };
  }

  const t0 = Date.now();
  const rawPcm = Buffer.from(pcm16Base64, 'base64');
  if (rawPcm.length < 1600) {
    return {
      success: true,
      text: '',
      engineUsed: 'Windows Offline Speech (SAPI)',
      durationMs: 0,
    };
  }

  // Zero-disk persistent MemoryStream SAPI recognition (~65-140ms vs 2500ms cold spawn)
  const daemonResp = await sendSapiWorkerCommand({
    cmd: 'transcribe',
    pcm16Base64,
    sampleRate,
    lang,
  });

  if (daemonResp.success) {
    return {
      success: true,
      text: typeof daemonResp.text === 'string' ? daemonResp.text : '',
      engineUsed: 'Windows Offline Speech (SAPI)',
      durationMs: Date.now() - t0,
    };
  }

  return {
    success: false,
    error:
      typeof daemonResp.error === 'string'
        ? daemonResp.error
        : 'Windows SAPI recognition failed',
  };
}

function clampPanelWidthPercent(value: unknown): number {
  if (typeof value !== 'number' && (typeof value !== 'string' || value.trim() === '')) {
    return 35;
  }
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 35;
  return Math.max(15, Math.min(90, Math.round(num)));
}

const VALID_MONITOR_MODES = new Set<MainMonitorMode>([
  'primary',
  'single',
  'all',
  'custom',
]);

function sanitizeMainMonitorSettings(raw: unknown): MainMonitorSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      mode: 'primary',
      targetDisplayId: null,
      enabledDisplayIds: [],
      edgeOverrides: {},
    };
  }
  const obj = raw as Record<string, unknown>;
  const mode: MainMonitorMode = VALID_MONITOR_MODES.has(
    obj.mode as MainMonitorMode
  )
    ? (obj.mode as MainMonitorMode)
    : 'primary';

  const targetDisplayId =
    typeof obj.targetDisplayId === 'number' &&
    Number.isFinite(obj.targetDisplayId)
      ? obj.targetDisplayId
      : null;

  const enabledDisplayIds = Array.isArray(obj.enabledDisplayIds)
    ? Array.from(
        new Set(
          obj.enabledDisplayIds.filter(
            (id): id is number => typeof id === 'number' && Number.isFinite(id)
          )
        )
      )
    : [];

  const edgeOverrides: Record<string, 'left' | 'right'> = {};
  if (
    obj.edgeOverrides &&
    typeof obj.edgeOverrides === 'object' &&
    !Array.isArray(obj.edgeOverrides)
  ) {
    let count = 0;
    for (const [key, val] of Object.entries(
      obj.edgeOverrides as Record<string, unknown>
    )) {
      if (count >= 32) break;
      if (
        !FORBIDDEN_STORE_KEYS.has(key) &&
        /^-?\d+$/.test(key) &&
        (val === 'left' || val === 'right')
      ) {
        edgeOverrides[key] = val;
        count++;
      }
    }
  }

  return {
    mode,
    targetDisplayId,
    enabledDisplayIds,
    edgeOverrides,
  };
}

function getAllMonitorDisplayInfos(): MainMonitorDisplayInfo[] {
  let rawDisplays: Electron.Display[] = [];
  let primaryId: number | null = null;
  try {
    rawDisplays = screen.getAllDisplays();
    primaryId = screen.getPrimaryDisplay()?.id ?? null;
  } catch {
    rawDisplays = [];
  }

  // Safe synthetic fallback during transient zero-display OS transitions (DisplayPort sleep / KVM / RDP)
  if (!Array.isArray(rawDisplays) || rawDisplays.length === 0) {
    return [
      {
        id: activeDisplayId ?? 1,
        index: 1,
        label: 'Primary Display',
        isPrimary: true,
        bounds: { x: 0, y: 0, width: 1920, height: 1080 },
        workArea: { x: 0, y: 0, width: 1920, height: 1040 },
        scaleFactor: 1,
      },
    ];
  }

  const sorted = [...rawDisplays].sort(
    (a, b) =>
      a.bounds.x - b.bounds.x ||
      a.bounds.y - b.bounds.y ||
      a.id - b.id
  );
  return sorted.map((d, idx) => ({
    id: d.id,
    index: idx + 1,
    label: (d.label && d.label.trim()) || `Display ${idx + 1}`,
    isPrimary: primaryId != null ? d.id === primaryId : idx === 0,
    bounds: { ...d.bounds },
    workArea: { ...d.workArea },
    scaleFactor: d.scaleFactor || 1,
  }));
}

function getEnabledMonitorDisplays(
  allDisplays = getAllMonitorDisplayInfos()
): MainMonitorDisplayInfo[] {
  if (allDisplays.length === 0) return [];
  const primary = allDisplays.find((d) => d.isPrimary) ?? allDisplays[0];
  switch (monitorSettings.mode) {
    case 'primary':
      return [primary];
    case 'single': {
      const target =
        monitorSettings.targetDisplayId != null
          ? allDisplays.find((d) => d.id === monitorSettings.targetDisplayId)
          : undefined;
      return [target ?? primary];
    }
    case 'all':
      return [...allDisplays];
    case 'custom': {
      const enabledSet = new Set(monitorSettings.enabledDisplayIds ?? []);
      const matched = allDisplays.filter((d) => enabledSet.has(d.id));
      return matched.length > 0 ? matched : [primary];
    }
    default:
      return [primary];
  }
}

function getEffectiveEdgeForDisplay(
  displayId: number | null | undefined
): 'left' | 'right' {
  if (displayId != null && monitorSettings.edgeOverrides) {
    const override = monitorSettings.edgeOverrides[String(displayId)];
    if (override === 'left' || override === 'right') {
      return override;
    }
  }
  return currentPanelEdge === 'left' ? 'left' : 'right';
}

function ensureValidActiveDisplay(
  allDisplays = getAllMonitorDisplayInfos()
): MainMonitorDisplayInfo {
  const enabled = getEnabledMonitorDisplays(allDisplays);
  const primary = allDisplays.find((d) => d.isPrimary) ?? allDisplays[0];
  if (activeDisplayId != null) {
    const existing = enabled.find((d) => d.id === activeDisplayId);
    if (existing) return existing;
  }

  if (monitorSettings.mode === 'all' || monitorSettings.mode === 'custom') {
    try {
      const cursorPt = screen.getCursorScreenPoint();
      const cursorDisp = screen.getDisplayNearestPoint(cursorPt);
      const cursorMatch = enabled.find((d) => d.id === cursorDisp.id);
      if (cursorMatch) {
        activeDisplayId = cursorMatch.id;
        return cursorMatch;
      }
    } catch {
      // ignore
    }
  }

  const next = enabled[0] ?? primary;
  activeDisplayId = next.id;
  return next;
}

function computePanelBoundsForDisplay(
  display: MainMonitorDisplayInfo,
  edge: 'left' | 'right',
  widthPercent: number
): { x: number; y: number; width: number; height: number } {
  const { x: workAreaX, y: workAreaY, width, height } = display.workArea;
  const clampedPct = clampPanelWidthPercent(widthPercent);
  const panelWidth = Math.max(
    320,
    Math.min(width, Math.round((width * clampedPct) / 100))
  );
  const nextX = edge === 'left' ? workAreaX : workAreaX + width - panelWidth;
  return {
    x: nextX,
    y: workAreaY,
    width: panelWidth,
    height,
  };
}

function setWindowBoundsCrossDpiSafe(
  win: BrowserWindow,
  bounds: { x: number; y: number; width: number; height: number },
  options?: { displayId?: number; sameDisplayOnly?: boolean }
): void {
  if (win.isDestroyed()) return;
  try {
    if (
      options?.sameDisplayOnly &&
      options.displayId != null &&
      lastMainWindowDisplayId === options.displayId
    ) {
      win.setBounds(bounds);
      return;
    }
    win.setResizable(true);
    win.setBounds(bounds);
    win.setBounds(bounds);
    win.setResizable(false);
    if (options?.displayId != null) {
      lastMainWindowDisplayId = options.displayId;
    }
  } catch {
    try {
      win.setBounds(bounds);
    } catch {
      // ignore
    }
  }
}

function setEdgeTabBoundsSafe(
  win: BrowserWindow,
  bounds: { x: number; y: number; width: number; height: number }
): void {
  if (win.isDestroyed()) return;
  try {
    // Keep resizable: false on tiny 40px companion windows to avoid Win32 WS_THICKFRAME (SM_CXMINTRACK ~136px) width clamping
    win.setMinimumSize(bounds.width, bounds.height);
    win.setMaximumSize(bounds.width, bounds.height);
    win.setBounds(bounds);
    win.setBounds(bounds);
  } catch {
    // ignore
  }
}

function getDisplayStatePayload(): MainDisplayStatePayload {
  const allDisplays = getAllMonitorDisplayInfos();
  const activeDisplay = ensureValidActiveDisplay(allDisplays);
  return {
    displays: allDisplays,
    activeDisplayId: activeDisplay.id,
    effectiveEdge: getEffectiveEdgeForDisplay(activeDisplay.id),
    monitorSettings,
  };
}

function broadcastDisplayState(): MainDisplayStatePayload {
  const payload = getDisplayStatePayload();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('display-state-changed', payload);
  }
  return payload;
}

function getEdgeTabHtmlPath(): string | null {
  const candidates = [
    ...(app.isPackaged && process.resourcesPath
      ? [path.join(process.resourcesPath, 'electron/edge-tab.html')]
      : []),
    path.join(__dirname, '../electron/edge-tab.html'),
    path.join(__dirname, 'edge-tab.html'),
    path.join(process.resourcesPath || '', 'electron/edge-tab.html'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function computeEdgeTabBounds(
  display: MainMonitorDisplayInfo,
  edge: 'left' | 'right'
): { x: number; y: number; width: number; height: number } {
  const { x: workX, y: workY, width: workW, height: workH } = display.workArea;
  const x = edge === 'left' ? workX : workX + workW - EDGE_TAB_WIN_WIDTH;
  const rawY = Math.round(workY + workH * 0.28 - EDGE_TAB_WIN_HEIGHT / 2);
  const y = Math.max(
    workY,
    Math.min(workY + Math.max(0, workH - EDGE_TAB_WIN_HEIGHT), rawY)
  );
  return {
    x,
    y,
    width: EDGE_TAB_WIN_WIDTH,
    height: EDGE_TAB_WIN_HEIGHT,
  };
}

function destroyAllEdgeTabWindows(): void {
  hoveredCompanionDisplayIds.clear();
  for (const [, win] of edgeTabWindows) {
    try {
      if (!win.isDestroyed()) {
        win.destroy();
      }
    } catch {
      // ignore
    }
  }
  edgeTabWindows.clear();
}

function createEdgeTabWindow(
  display: MainMonitorDisplayInfo,
  edge: 'left' | 'right',
  bounds: { x: number; y: number; width: number; height: number }
): BrowserWindow | null {
  const htmlPath = getEdgeTabHtmlPath();
  if (!htmlPath) return null;

  const tabWin = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    minWidth: EDGE_TAB_WIN_WIDTH,
    minHeight: EDGE_TAB_WIN_HEIGHT,
    maxWidth: EDGE_TAB_WIN_WIDTH,
    maxHeight: EDGE_TAB_WIN_HEIGHT,
    x: bounds.x,
    y: bounds.y,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    focusable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  setEdgeTabBoundsSafe(tabWin, bounds);
  tabWin.setIgnoreMouseEvents(true, { forward: true });

  tabWin.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });
  tabWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  tabWin.webContents.on('did-finish-load', () => {
    if (tabWin.isDestroyed()) return;
    syncEdgeTabWindows();
  });

  tabWin.on('closed', () => {
    if (edgeTabWindows.get(display.id) === tabWin) {
      edgeTabWindows.delete(display.id);
    }
  });

  void tabWin
    .loadFile(htmlPath, {
      query: {
        displayId: String(display.id),
        edge,
        dictating: isDictatingState ? '1' : '0',
        shortcut: shortcutLabelState,
        displayName: `Monitor ${display.index}`,
        openElsewhere: isPanelVisible ? '1' : '0',
        theme: themePresetState,
      },
    })
    .catch(() => {});

  edgeTabWindows.set(display.id, tabWin);
  return tabWin;
}

function syncEdgeTabWindows(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    destroyAllEdgeTabWindows();
    return;
  }

  const allDisplays = getAllMonitorDisplayInfos();
  const allIds = new Set(allDisplays.map((d) => d.id));
  const activeDisplay = ensureValidActiveDisplay(allDisplays);
  const enabledDisplays = getEnabledMonitorDisplays(allDisplays);
  const shouldShowTabs = showEdgeHandleState || isDictatingState;

  if (enabledDisplays.length === 0) {
    hoveredCompanionDisplayIds.clear();
    destroyAllEdgeTabWindows();
    return;
  }

  // Destroy companion windows for disconnected displays
  for (const [id, win] of edgeTabWindows) {
    if (!allIds.has(id) || win.isDestroyed()) {
      hoveredCompanionDisplayIds.delete(id);
      try {
        if (!win.isDestroyed()) win.destroy();
      } catch {
        // ignore
      }
      edgeTabWindows.delete(id);
    }
  }

  // Show lightweight 40x96 companion tab on activeDisplay too whenever mainWindow is retracted
  const companionTargetIds = new Set(
    shouldShowTabs
      ? enabledDisplays
          .filter((d) => !isPanelVisible || d.id !== activeDisplay.id)
          .map((d) => d.id)
      : []
  );

  // Hide companion windows that should not currently be visible (e.g. activeDisplayId while panel is open)
  for (const [id, win] of edgeTabWindows) {
    if (!companionTargetIds.has(id) && !win.isDestroyed()) {
      if (win.isVisible()) {
        hoveredCompanionDisplayIds.delete(id);
        win.hide();
      }
    }
  }

  // Show and position companion windows for target monitors
  for (const display of enabledDisplays) {
    if (!companionTargetIds.has(display.id)) continue;
    const edge = getEffectiveEdgeForDisplay(display.id);
    const bounds = computeEdgeTabBounds(display, edge);
    const existing = edgeTabWindows.get(display.id);
    if (!existing || existing.isDestroyed()) {
      createEdgeTabWindow(display, edge, bounds);
    } else {
      setEdgeTabBoundsSafe(existing, bounds);
      if (!existing.webContents.isLoading()) {
        existing.webContents.send('edge-tab-update', {
          displayId: display.id,
          edge,
          isDictating: isDictatingState,
          shortcutLabel: shortcutLabelState,
          displayName: `Monitor ${display.index}`,
          isOpenElsewhere: isPanelVisible && display.id !== activeDisplay.id,
          theme: themePresetState,
        });
        if (!isE2eHeadless && !existing.isVisible()) {
          existing.setIgnoreMouseEvents(true, { forward: true });
          existing.showInactive();
        }
      }
    }
  }
}

function applyMainWindowBounds(
  edge?: 'left' | 'right',
  widthPercent?: number,
  options?: { skipCompanionSync?: boolean; sameDisplayResize?: boolean }
): void {
  if (edge === 'left' || edge === 'right') {
    currentPanelEdge = edge;
  }
  if (widthPercent !== undefined) {
    currentPanelWidthPercent = clampPanelWidthPercent(widthPercent);
  }
  if (isPanelVisible) {
    suppressBlurUntil = Math.max(suppressBlurUntil, Date.now() + 300);
  }
  const allDisplays = getAllMonitorDisplayInfos();
  const activeDisplay = ensureValidActiveDisplay(allDisplays);
  const effectiveEdge = getEffectiveEdgeForDisplay(activeDisplay.id);

  if (mainWindow && !mainWindow.isDestroyed()) {
    setWindowBoundsCrossDpiSafe(
      mainWindow,
      computePanelBoundsForDisplay(
        activeDisplay,
        effectiveEdge,
        currentPanelWidthPercent
      ),
      {
        displayId: activeDisplay.id,
        sameDisplayOnly: options?.sameDisplayResize,
      }
    );
  }
  if (!options?.skipCompanionSync) {
    broadcastDisplayState();
    syncEdgeTabWindows();
  }
}

function applyMonitorSettingsFromMain(
  nextRaw: unknown
): MainDisplayStatePayload {
  monitorSettings = sanitizeMainMonitorSettings(nextRaw);
  writeLocalStore('sideflow_monitor_settings', monitorSettings);
  applyMainWindowBounds();
  updateTrayMenu();
  return getDisplayStatePayload();
}

function createWindow(): void {
  const store = readLocalStore();
  if (store.sideflow_panel_edge === 'left' || store.sideflow_panel_edge === 'right') {
    currentPanelEdge = store.sideflow_panel_edge;
  }
  if (store.sideflow_panel_width_percent !== undefined) {
    currentPanelWidthPercent = clampPanelWidthPercent(
      store.sideflow_panel_width_percent
    );
  }
  if (store.sideflow_monitor_settings !== undefined) {
    monitorSettings = sanitizeMainMonitorSettings(
      store.sideflow_monitor_settings
    );
  }
  if (typeof store.sideflow_edge_handle === 'boolean') {
    showEdgeHandleState = store.sideflow_edge_handle;
  }
  themePresetState = sanitizeThemePreset(store.sideflow_theme_preset);
  const savedShortcut = store.sideflow_shortcut as { label?: string } | undefined;
  if (typeof savedShortcut?.label === 'string' && savedShortcut.label.trim()) {
    shortcutLabelState = savedShortcut.label.trim();
  }

  const allDisplays = getAllMonitorDisplayInfos();
  const initialDisplay = ensureValidActiveDisplay(allDisplays);
  const initialEdge = getEffectiveEdgeForDisplay(initialDisplay.id);
  const initialBounds = computePanelBoundsForDisplay(
    initialDisplay,
    initialEdge,
    currentPanelWidthPercent
  );

  mainWindow = new BrowserWindow({
    width: initialBounds.width,
    height: initialBounds.height,
    x: initialBounds.x,
    y: initialBounds.y,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    show: !isE2eHeadless,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });

  // Configure Chromium Hunspell spellchecker languages & persisted custom dictionary words
  try {
    const sttCfg = store.sideflow_stt_settings as { lang?: string } | undefined;
    const rawLang =
      typeof sttCfg?.lang === 'string' && sttCfg.lang.trim()
        ? sttCfg.lang.trim()
        : 'en-US';
    const availableLangs = session.defaultSession.availableSpellCheckerLanguages || [];
    const targetLang = availableLangs.includes(rawLang)
      ? rawLang
      : availableLangs.find((l) => l.startsWith(rawLang.split('-')[0])) || 'en-US';
    if (availableLangs.length === 0 || availableLangs.includes(targetLang)) {
      session.defaultSession.setSpellCheckerLanguages([targetLang]);
    }
  } catch {
    // Ignore if platform uses OS native spellchecker (e.g. macOS)
  }

  try {
    const customWords = store.sideflow_custom_dictionary;
    if (Array.isArray(customWords)) {
      for (const word of customWords) {
        if (typeof word === 'string' && word.trim()) {
          session.defaultSession.addWordToSpellCheckerDictionary(word.trim());
        }
      }
    }
  } catch {
    // Ignore custom dictionary init errors
  }

  // Forward native Chromium spellchecker context-menu params to the renderer
  mainWindow.webContents.on('context-menu', (_event, params) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.webContents.send('spellcheck-context-menu', {
      x: params.x,
      y: params.y,
      misspelledWord: params.misspelledWord || '',
      dictionarySuggestions: Array.isArray(params.dictionarySuggestions)
        ? params.dictionarySuggestions.slice(0, 8)
        : [],
      selectionText: params.selectionText || '',
      isEditable: Boolean(params.isEditable),
    });
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  let trustedDevOrigin: string | null = null;
  if (devServerUrl) {
    try {
      trustedDevOrigin = new URL(devServerUrl).origin;
    } catch {
      trustedDevOrigin = null;
    }
  }

  const isTrustedAppUrl = (rawUrl?: string | null): boolean => {
    if (!rawUrl) return false;
    try {
      const parsed = new URL(rawUrl);
      if (trustedDevOrigin) {
        return parsed.origin === trustedDevOrigin;
      }
      return parsed.protocol === 'file:';
    } catch {
      return false;
    }
  };

  // Automatically grant local microphone & display-audio loopback access for Voice Dictation inside mainWindow mainFrame only
  session.defaultSession.setPermissionRequestHandler(
    (webContents, permission, callback, details) => {
      const isMainFrame =
        (details as { isMainFrame?: boolean } | undefined)?.isMainFrame !==
        false;
      const reqUrl = (details as { requestingUrl?: string } | undefined)
        ?.requestingUrl;
      const originOk = !reqUrl || isTrustedAppUrl(reqUrl);
      if (
        (permission === 'media' ||
          permission === 'display-capture' ||
          permission === 'clipboard-sanitized-write') &&
        isMainFrame &&
        originOk &&
        mainWindow &&
        !mainWindow.isDestroyed() &&
        webContents === mainWindow.webContents
      ) {
        callback(true);
        return;
      }
      callback(false);
    }
  );

  // Enable zero-config Windows PC System Audio Loopback (Teams / Zoom / Browser calls) for Dialogue Mode inside mainWindow only
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    let responded = false;
    const safeRespond = (streams: Electron.Streams) => {
      if (responded) return;
      responded = true;
      try {
        callback(streams);
      } catch {
        // Ignore if requesting frame closed or OS stream option unsupported
      }
    };

    const win = mainWindow;
    const frameUrl = request.frame?.url || request.securityOrigin;
    const isTrustedMainFrame =
      Boolean(win) &&
      !win!.isDestroyed() &&
      Boolean(request.frame) &&
      request.frame?.routingId === win!.webContents.mainFrame.routingId &&
      request.frame?.processId === win!.webContents.mainFrame.processId &&
      isTrustedAppUrl(frameUrl);

    if (!isTrustedMainFrame) {
      safeRespond({});
      return;
    }

    desktopCapturer
      .getSources({
        types: ['screen'],
        thumbnailSize: { width: 1, height: 1 },
      })
      .then(
        (sources) => {
          if (
            !win ||
            win.isDestroyed() ||
            !sources ||
            sources.length === 0
          ) {
            safeRespond({});
            return;
          }
          safeRespond({
            video: sources[0],
            ...(request.audioRequested && process.platform === 'win32'
              ? { audio: 'loopback' }
              : {}),
          });
        },
        () => {
          safeRespond({});
        }
      );
  });

  // Enable SharedArrayBuffer / multi-threaded ONNX WASM SIMD inside trusted app frames via COOP + credentialless COEP
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    if (isTrustedAppUrl(details.url)) {
      const responseHeaders = {
        ...(details.responseHeaders || {}),
        'Cross-Origin-Opener-Policy': ['same-origin'],
        'Cross-Origin-Embedder-Policy': ['credentialless'],
      };
      callback({ responseHeaders });
      return;
    }
    callback({ responseHeaders: details.responseHeaders });
  });

  if (devServerUrl) {
    mainWindow.loadURL(devServerUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  // Prevent untrusted navigation inside the Electron shell and subframes
  mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    if (trustedDevOrigin && isTrustedAppUrl(navigationUrl)) return;
    event.preventDefault();
  });

  mainWindow.webContents.on('will-frame-navigate', (event) => {
    if (trustedDevOrigin && isTrustedAppUrl(event.url)) return;
    if (!event.isMainFrame || !isTrustedAppUrl(event.url)) {
      event.preventDefault();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        shell.openExternal(url);
      }
    } catch {
      // ignore invalid URLs
    }
    return { action: 'deny' };
  });

  mainWindow.on('blur', () => {
    if (nativeDialogDepth > 0 || Date.now() < suppressBlurUntil) return;
    if (hoveredCompanionDisplayIds.size > 0) {
      // Prune stale companion hover entries in case OS dropped a rapid mouseleave event
      try {
        const pt = screen.getCursorScreenPoint();
        for (const dispId of Array.from(hoveredCompanionDisplayIds)) {
          const tabWin = edgeTabWindows.get(dispId);
          if (!tabWin || tabWin.isDestroyed() || !tabWin.isVisible()) {
            hoveredCompanionDisplayIds.delete(dispId);
            continue;
          }
          const b = tabWin.getBounds();
          const inside =
            pt.x >= b.x - 4 &&
            pt.x <= b.x + b.width + 4 &&
            pt.y >= b.y - 4 &&
            pt.y <= b.y + b.height + 4;
          if (!inside) {
            hoveredCompanionDisplayIds.delete(dispId);
            tabWin.setIgnoreMouseEvents(true, { forward: true });
          }
        }
      } catch {
        hoveredCompanionDisplayIds.clear();
      }
      if (hoveredCompanionDisplayIds.size > 0) return;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window-blur');
    }
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      closePanelFromMain();
    }
  });

  mainWindow.on('closed', () => {
    clearRetractedHideTimer();
    mainWindow = null;
    destroyAllEdgeTabWindows();
  });
}

let isQuitting = false;
app.on('before-quit', () => {
  isQuitting = true;
});

const hasSingleInstanceLock = isE2eHeadless
  ? true
  : app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else if (!isE2eHeadless) {
  app.on('second-instance', () => {
    togglePanelFromMain(true);
  });
}

app.whenReady().then(() => {
  if (!hasSingleInstanceLock) return;

  // Serve content-addressed native icons from userData/icon-cache/<sha1>.<ext>
  protocol.handle(ICON_PROTOCOL_SCHEME, async (request) => {
    const filePath = resolveCachedIconFilePath(getIconCacheDir(), request.url);
    if (!filePath) {
      return new Response('Not Found', { status: 404 });
    }
    try {
      const bytes = await fs.promises.readFile(filePath);
      return new Response(bytes, {
        status: 200,
        headers: {
          'Content-Type': getExtMimeType(path.extname(filePath)),
          'Cache-Control': 'public, max-age=31536000, immutable',
          'Cross-Origin-Resource-Policy': 'cross-origin',
        },
      });
    } catch {
      return new Response('Not Found', { status: 404 });
    }
  });

  createWindow();
  syncEdgeTabWindows();

  const handleDisplayTopologyChanged = () => {
    applyMainWindowBounds();
    updateTrayMenu();
  };

  screen.on('display-added', handleDisplayTopologyChanged);
  screen.on('display-removed', handleDisplayTopologyChanged);
  screen.on('display-metrics-changed', handleDisplayTopologyChanged);

  // Register persisted or default global shortcut & auto-launch on login
  const store = readLocalStore();
  if (app.isPackaged && typeof store.sideflow_open_at_login !== 'boolean') {
    setAutoLaunchState(true);
  } else if (typeof store.sideflow_open_at_login === 'boolean') {
    setAutoLaunchState(store.sideflow_open_at_login);
  }

  // Create System Tray & Auto-Updater (skipped in E2E headless isolation mode)
  if (!isE2eHeadless) {
    const icon = createTrayIcon();
    tray = new Tray(icon);
    updateTrayMenu();
    tray.on('click', () => {
      togglePanelFromMain();
    });
  }

  const savedShortcut = store.sideflow_shortcut as { label?: string } | undefined;
  const initialAccel = savedShortcut?.label
    ? savedShortcut.label.replace(/\s+/g, '')
    : 'Alt+Space';
  if (!registerGlobalHotkey(initialAccel)) {
    registerGlobalHotkey('Alt+Space');
  }

  if (!isE2eHeadless) {
    // Initialize Auto-Updater and schedule background release checks
    setupAutoUpdater();
    setTimeout(() => {
      void performUpdateCheck();
    }, 8000);
    updateCheckInterval = setInterval(() => {
      void performUpdateCheck();
    }, 4 * 60 * 60 * 1000);
  }

  const pruneOrphanedIconCacheFiles = async (): Promise<void> => {
    try {
      const iconDir = getIconCacheDir();
      if (!fs.existsSync(iconDir)) return;
      const storeSnapshot = readLocalStore();
      const referenced = new Set<string>();
      const drawers = storeSnapshot.sideflow_drawers;
      if (Array.isArray(drawers)) {
        for (const drawer of drawers) {
          if (!drawer || typeof drawer !== 'object') continue;
          const apps = (drawer as { apps?: unknown }).apps;
          if (!Array.isArray(apps)) continue;
          for (const item of apps) {
            if (!item || typeof item !== 'object') continue;
            const customIconUrl = (item as { customIconUrl?: unknown }).customIconUrl;
            if (typeof customIconUrl === 'string') {
              const m = customIconUrl.match(
                /^sideflow-icon:\/\/cache\/([a-f0-9]{40}\.(?:png|jpg|webp|bmp|ico))$/i
              );
              if (m?.[1]) referenced.add(m[1].toLowerCase());
            }
          }
        }
      }

      const entries = await fs.promises.readdir(iconDir, { withFileTypes: true });
      const now = Date.now();
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const lowerName = entry.name.toLowerCase();
        const isHashedIcon = /^[a-f0-9]{40}\.(png|jpg|webp|bmp|ico)$/i.test(lowerName);
        const isTempIcon = /\.tmp$/i.test(lowerName);
        if (!isHashedIcon && !isTempIcon) continue;
        if (isHashedIcon && referenced.has(lowerName)) continue;

        const fullPath = path.join(iconDir, entry.name);
        try {
          const stat = await fs.promises.stat(fullPath);
          const ageMs = now - stat.mtimeMs;
          const minAgeMs = isTempIcon ? 60 * 60 * 1000 : 60 * 1000;
          if (ageMs >= minAgeMs) {
            await fs.promises.unlink(fullPath);
          }
        } catch {
          // ignore per-file prune errors
        }
      }
    } catch {
      // ignore non-critical icon-cache pruning error
    }
  };

  setTimeout(() => {
    void pruneOrphanedIconCacheFiles();
  }, 5000).unref?.();
  iconCachePruneTimer = setInterval(() => {
    void pruneOrphanedIconCacheFiles();
  }, 30 * 60 * 1000);
  iconCachePruneTimer.unref?.();

  const isMainSender = (
    event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent
  ): boolean =>
    Boolean(
      mainWindow &&
        !mainWindow.isDestroyed() &&
        event.sender === mainWindow.webContents &&
        (!event.senderFrame ||
          event.senderFrame === mainWindow.webContents.mainFrame)
    );

  const isCompanionSender = (
    event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent,
    expectedDisplayId?: number
  ): boolean => {
    if (typeof expectedDisplayId === 'number') {
      const win = edgeTabWindows.get(expectedDisplayId);
      return Boolean(win && !win.isDestroyed() && event.sender === win.webContents);
    }
    for (const [, win] of edgeTabWindows) {
      if (!win.isDestroyed() && event.sender === win.webContents) {
        return true;
      }
    }
    return false;
  };

  // IPC Handlers
  ipcMain.handle(
    'launch-native-app',
    async (event, command: string, args?: string[]) => {
      if (!isMainSender(event)) {
        return { success: false, error: 'Unauthorized IPC sender' };
      }
      return launchNativeCommand(command, args);
    }
  );

  ipcMain.handle('update-global-shortcut', async (event, accelerator: string) => {
    if (!isMainSender(event)) return false;
    return registerGlobalHotkey(accelerator);
  });

  ipcMain.on('set-panel-visibility', (event, visible: boolean) => {
    if (!isMainSender(event)) return;
    isPanelVisible = Boolean(visible);
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (isPanelVisible) {
      clearRetractedHideTimer();
      mainWindow.setIgnoreMouseEvents(false);
      if (!isE2eHeadless) {
        mainWindow.show();
        mainWindow.focus();
      }
    } else {
      syncClosedMainWindowMouseForwarding();
    }
    syncEdgeTabWindows();
  });

  ipcMain.on('set-panel-edge', (event, edge: 'left' | 'right') => {
    if (!isMainSender(event)) return;
    if (edge !== 'left' && edge !== 'right') return;
    applyMainWindowBounds(edge);
    writeLocalStore('sideflow_panel_edge', currentPanelEdge);
  });

  ipcMain.on('set-panel-width-percent', (event, widthPercent: number) => {
    if (!isMainSender(event)) return;
    const clamped = clampPanelWidthPercent(widthPercent);
    applyMainWindowBounds(undefined, clamped, {
      skipCompanionSync: true,
      sameDisplayResize: true,
    });
    if (readLocalStore().sideflow_panel_width_percent !== clamped) {
      writeLocalStore('sideflow_panel_width_percent', clamped);
    }
  });

  ipcMain.on('set-ignore-mouse-events', (event, ignore: boolean) => {
    if (!isMainSender(event)) return;
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (!isPanelVisible) {
      mainWindow.setIgnoreMouseEvents(true);
      return;
    }
    if (ignore) {
      mainWindow.setIgnoreMouseEvents(true, { forward: true });
    } else {
      mainWindow.setIgnoreMouseEvents(false);
    }
  });

  ipcMain.handle('get-display-state', async (event) => {
    if (!isMainSender(event)) return getDisplayStatePayload();
    return getDisplayStatePayload();
  });

  ipcMain.handle('set-monitor-settings', async (event, nextSettings: unknown) => {
    if (!isMainSender(event)) return getDisplayStatePayload();
    return applyMonitorSettingsFromMain(nextSettings);
  });

  ipcMain.handle(
    'activate-display',
    async (
      event,
      payload: { displayId?: number; openPanel?: boolean } | number
    ) => {
      if (!isMainSender(event)) return getDisplayStatePayload();
      const displayId =
        typeof payload === 'number' ? payload : payload?.displayId;
      const shouldOpen =
        typeof payload === 'object' && payload !== null && typeof payload.openPanel === 'boolean'
          ? payload.openPanel
          : true;

      if (typeof displayId === 'number' && Number.isFinite(displayId)) {
        if (shouldOpen) {
          openPanelOnDisplay(displayId);
        } else {
          const allDisplays = getAllMonitorDisplayInfos();
          const enabledDisplays = getEnabledMonitorDisplays(allDisplays);
          const target = enabledDisplays.find((d) => d.id === displayId);
          if (target) {
            activeDisplayId = target.id;
            applyMainWindowBounds();
          }
        }
      }
      return getDisplayStatePayload();
    }
  );

  ipcMain.on(
    'set-edge-handle-state',
    (
      event,
      state: {
        showEdgeHandle?: boolean;
        isDictating?: boolean;
        shortcutLabel?: string;
        theme?: ThemePreset;
      }
    ) => {
      if (!isMainSender(event)) return;
      if (!state || typeof state !== 'object') return;
      if (typeof state.showEdgeHandle === 'boolean') {
        showEdgeHandleState = state.showEdgeHandle;
      }
      if (typeof state.isDictating === 'boolean') {
        isDictatingState = state.isDictating;
      }
      if (typeof state.shortcutLabel === 'string' && state.shortcutLabel.trim()) {
        shortcutLabelState = state.shortcutLabel.trim().slice(0, 64);
      }
      if (state.theme !== undefined) {
        themePresetState = sanitizeThemePreset(state.theme);
      }
      syncClosedMainWindowMouseForwarding();
      syncEdgeTabWindows();
    }
  );

  ipcMain.on('prepare-edge-tab-click', (event) => {
    if (!isCompanionSender(event)) return;
    suppressBlurUntil = Date.now() + 600;
  });

  ipcMain.on('edge-tab-clicked', (event, displayId: unknown) => {
    if (
      typeof displayId === 'number' &&
      Number.isFinite(displayId) &&
      isCompanionSender(event, displayId)
    ) {
      hoveredCompanionDisplayIds.clear();
      openPanelOnDisplay(displayId);
    }
  });

  ipcMain.on(
    'set-companion-ignore-mouse',
    (event, payload: { displayId?: number; ignore?: boolean }) => {
      if (!payload || typeof payload.displayId !== 'number') return;
      if (!isCompanionSender(event, payload.displayId)) return;
      const tabWin = edgeTabWindows.get(payload.displayId);
      if (!tabWin || tabWin.isDestroyed()) return;
      if (payload.ignore) {
        hoveredCompanionDisplayIds.delete(payload.displayId);
        tabWin.setIgnoreMouseEvents(true, { forward: true });
      } else {
        hoveredCompanionDisplayIds.add(payload.displayId);
        suppressBlurUntil = Date.now() + 800;
        tabWin.setIgnoreMouseEvents(false);
      }
    }
  );

  ipcMain.handle('open-file-dialog', async (event) => {
    if (!isMainSender(event) || !mainWindow) return [];
    nativeDialogDepth += 1;
    try {
      const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Select Application, Shortcut, Script, or File',
        properties: ['openFile', 'multiSelections'],
      });
      if (result.canceled) return [];
      return result.filePaths;
    } finally {
      nativeDialogDepth = Math.max(0, nativeDialogDepth - 1);
      suppressBlurUntil = Date.now() + 350;
    }
  });

  ipcMain.handle('open-directory-dialog', async (event) => {
    if (!isMainSender(event) || !mainWindow) return null;
    nativeDialogDepth += 1;
    try {
      const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Select Folder for Live ObjectDock Drawer',
        properties: ['openDirectory'],
      });
      if (result.canceled || !result.filePaths.length) return null;
      return result.filePaths[0];
    } finally {
      nativeDialogDepth = Math.max(0, nativeDialogDepth - 1);
      suppressBlurUntil = Date.now() + 350;
    }
  });

  ipcMain.handle('read-directory-items', async (event, dirPath: string) => {
    if (!isMainSender(event)) {
      throw new Error('Unauthorized IPC sender');
    }
    if (!dirPath || typeof dirPath !== 'string' || !dirPath.trim()) {
      throw new Error('Invalid folder path');
    }
    if (isUncPath(dirPath)) {
      throw new Error('Blocked unsafe UNC network path');
    }
    const resolvedDir = path.resolve(dirPath.trim());
    if (isUncPath(resolvedDir)) {
      throw new Error('Blocked unsafe UNC network path');
    }
    const entries = await fs.promises.readdir(resolvedDir, {
      withFileTypes: true,
    });
    const visible = entries.filter((e) => !e.name.startsWith('.'));
    visible.sort((a, b) => {
      const aDir = a.isDirectory() ? 0 : 1;
      const bDir = b.isDirectory() ? 0 : 1;
      if (aDir !== bDir) return aDir - bDir;
      return (
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) ||
        a.name.localeCompare(b.name)
      );
    });
    return visible.slice(0, 48).map((e) => ({
      name: e.name,
      path: path.join(resolvedDir, e.name),
      isDirectory: e.isDirectory(),
    }));
  });

  ipcMain.handle('set-watched-folders', (event, rawPaths: unknown) => {
    if (!isMainSender(event) || !Array.isArray(rawPaths)) {
      return { watchedCount: folderWatcherManager.getWatchedCount() };
    }
    const cleanPaths = rawPaths.filter(
      (p): p is string => typeof p === 'string' && p.trim().length > 0
    );
    const watchedCount = folderWatcherManager.setWatchedPaths(cleanPaths);
    return { watchedCount };
  });

  const getWindowsShortcutSearchDirs = (): string[] => {
    const dirs: string[] = [];
    if (process.env.APPDATA) {
      dirs.push(
        path.join(
          process.env.APPDATA,
          'Microsoft',
          'Internet Explorer',
          'Quick Launch',
          'User Pinned',
          'TaskBar'
        ),
        path.join(
          process.env.APPDATA,
          'Microsoft',
          'Windows',
          'Start Menu',
          'Programs'
        )
      );
    }
    if (process.env.PROGRAMDATA) {
      dirs.push(
        path.join(
          process.env.PROGRAMDATA,
          'Microsoft',
          'Windows',
          'Start Menu',
          'Programs'
        )
      );
    }
    try {
      dirs.push(app.getPath('desktop'));
    } catch {
      // ignore
    }
    return dirs.filter((d) => {
      try {
        return fs.existsSync(d);
      } catch {
        return false;
      }
    });
  };

  const shortcutLookupCache = new Map<
    string,
    { path: string | null; expiresAt: number }
  >();

  const findShortcutInDirs = async (
    baseName: string,
    dirs: string[],
    maxDepth = 3
  ): Promise<string | null> => {
    const cleanTarget = baseName
      .replace(/\.(lnk|appref-ms|url|exe)$/i, '')
      .trim()
      .toLowerCase();
    if (!cleanTarget) return null;

    const cached = shortcutLookupCache.get(cleanTarget);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.path;
    }

    const searchDir = async (
      dir: string,
      depth: number
    ): Promise<string | null> => {
      if (depth > maxDepth) return null;
      let entries: fs.Dirent[] = [];
      try {
        entries = await fs.promises.readdir(dir, { withFileTypes: true });
      } catch {
        return null;
      }
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase();
          if (ext === '.lnk' || ext === '.appref-ms' || ext === '.url') {
            const stem = path
              .basename(entry.name, path.extname(entry.name))
              .trim()
              .toLowerCase();
            if (
              stem === cleanTarget ||
              entry.name.toLowerCase() === baseName.toLowerCase()
            ) {
              return fullPath;
            }
          }
        } else if (entry.isDirectory()) {
          const found = await searchDir(fullPath, depth + 1);
          if (found) return found;
        }
      }
      return null;
    };

    for (const dir of dirs) {
      const match = await searchDir(dir, 0);
      if (match) {
        shortcutLookupCache.set(cleanTarget, {
          path: match,
          expiresAt: Date.now() + 60000,
        });
        return match;
      }
    }
    shortcutLookupCache.set(cleanTarget, {
      path: null,
      expiresAt: Date.now() + 30000,
    });
    return null;
  };

  const expandWindowsEnvVars = (raw: string): string => {
    if (!raw || typeof raw !== 'string') return raw;
    return raw.replace(/%([^%\r\n]+)%/g, (match, varName: string) => {
      const key = varName.trim();
      if (!key) return match;
      if (process.env[key] !== undefined) {
        return process.env[key]!;
      }
      const upper = key.toUpperCase();
      for (const [envKey, envVal] of Object.entries(process.env)) {
        if (envKey.toUpperCase() === upper && envVal !== undefined) {
          return envVal;
        }
      }
      return match;
    });
  };

  const splitPathAndIconIndex = (
    raw: string
  ): { filePath: string; iconIndex: number | null } => {
    const match = raw.match(/^(.+?),\s*(-?\d+)$/);
    if (!match) {
      return { filePath: raw.trim(), iconIndex: null };
    }
    const idx = Number.parseInt(match[2], 10);
    return {
      filePath: match[1].trim(),
      iconIndex: Number.isFinite(idx) ? idx : null,
    };
  };

  const resolveShortcutAndIcon = async (
    rawInput: string
  ): Promise<{
    name: string;
    cmd: string;
    args?: string;
    iconDataUrl: string | null;
  }> => {
    const trimmed = (rawInput || '').trim().replace(/^["']|["']$/g, '');
    if (isUncPath(trimmed)) {
      return { name: 'Blocked UNC Path', cmd: '', iconDataUrl: null };
    }
    let candidatePath = expandWindowsEnvVars(trimmed);
    if (isUncPath(candidatePath)) {
      return { name: 'Blocked UNC Path', cmd: '', iconDataUrl: null };
    }
    if (candidatePath.toLowerCase().startsWith('file://')) {
      try {
        candidatePath = decodeURIComponent(new URL(candidatePath).pathname).replace(
          /^\/([A-Za-z]:)/,
          '$1'
        );
      } catch {
        // keep candidatePath
      }
    }

    let resolvedPath = /[\\/]/.test(candidatePath)
      ? path.resolve(candidatePath)
      : candidatePath;

    if (!fs.existsSync(resolvedPath)) {
      const baseName = path.basename(candidatePath);
      const located = await findShortcutInDirs(
        baseName,
        getWindowsShortcutSearchDirs()
      );
      if (located) {
        resolvedPath = located;
      }
    }

    let targetPath = resolvedPath;
    let shortcutArgs: string | undefined;
    let customIconFilePath: string | undefined;
    const lowerPath = resolvedPath.toLowerCase();

    if (lowerPath.endsWith('.lnk') && fs.existsSync(resolvedPath)) {
      try {
        const link = shell.readShortcutLink(resolvedPath);
        if (link.target) {
          const expandedTarget = expandWindowsEnvVars(link.target.trim());
          if (expandedTarget && !isUncPath(expandedTarget)) {
            targetPath = expandedTarget;
          }
        }
        if (link.args && !isUncPath(link.args)) {
          shortcutArgs = link.args;
        }
        if (link.icon) {
          const expandedIcon = expandWindowsEnvVars(link.icon.trim());
          if (expandedIcon && !isUncPath(expandedIcon)) {
            customIconFilePath = expandedIcon;
          }
        }
      } catch {
        // Fallback to .lnk path itself
      }
    } else if (lowerPath.endsWith('.url') && fs.existsSync(resolvedPath)) {
      try {
        const stat = await fs.promises.stat(resolvedPath);
        if (stat.size <= 65536) {
          const content = await fs.promises.readFile(resolvedPath, 'utf-8');
          const urlMatch = content.match(/^URL=(.+)$/im);
          const iconMatch = content.match(/^IconFile=(.+)$/im);
          if (urlMatch && urlMatch[1]) {
            const expandedUrl = expandWindowsEnvVars(urlMatch[1].trim());
            if (expandedUrl && !isUncPath(expandedUrl)) {
              targetPath = expandedUrl;
            }
          }
          if (iconMatch && iconMatch[1]) {
            const expandedIcon = expandWindowsEnvVars(iconMatch[1].trim());
            if (expandedIcon && !isUncPath(expandedIcon)) {
              customIconFilePath = expandedIcon;
            }
          }
        }
      } catch {
        // ignore
      }
    }

    let iconDataUrl: string | null = null;
    const rawIconCandidates = [
      customIconFilePath,
      targetPath,
      resolvedPath,
    ].filter(
      (p): p is string => Boolean(p && typeof p === 'string' && !isUncPath(p))
    );

    // If a .lnk specifies a non-zero resource icon index (e.g. shell32.dll,4), prefer
    // extracting from the .lnk itself first so Windows shell returns the indexed icon.
    const iconCandidatePaths: string[] = [];
    if (
      customIconFilePath &&
      splitPathAndIconIndex(customIconFilePath).iconIndex &&
      splitPathAndIconIndex(customIconFilePath).iconIndex !== 0 &&
      lowerPath.endsWith('.lnk') &&
      fs.existsSync(resolvedPath)
    ) {
      iconCandidatePaths.push(resolvedPath);
    }
    for (const candidate of rawIconCandidates) {
      if (!iconCandidatePaths.includes(candidate)) {
        iconCandidatePaths.push(candidate);
      }
    }

    for (const candidate of iconCandidatePaths) {
      if (iconDataUrl) break;
      const expandedCandidate = expandWindowsEnvVars(candidate);
      if (!expandedCandidate || isUncPath(expandedCandidate)) continue;
      const { filePath: cleanCandidate } = splitPathAndIconIndex(expandedCandidate);
      if (!cleanCandidate) continue;
      try {
        if (
          /\.(png|ico|jpg|jpeg|bmp|webp)$/i.test(cleanCandidate) &&
          fs.existsSync(cleanCandidate)
        ) {
          const directImg = nativeImage.createFromPath(cleanCandidate);
          if (directImg && !directImg.isEmpty()) {
            iconDataUrl = directImg.toDataURL();
            break;
          }
        }
      } catch {
        // continue to app.getFileIcon
      }
      try {
        const fileIcon = await app.getFileIcon(cleanCandidate, {
          size: 'large',
        });
        if (fileIcon && !fileIcon.isEmpty()) {
          iconDataUrl = fileIcon.toDataURL();
          break;
        }
      } catch {
        // ignore and try next candidate
      }
    }

    const cachedIconUrl = cacheRasterIconDataUrl(
      getIconCacheDir(),
      iconDataUrl
    );

    const baseDisplay = path
      .basename(resolvedPath)
      .replace(/\.(lnk|appref-ms|url|exe|app)$/i, '');

    return {
      name: baseDisplay || path.basename(targetPath) || 'Shortcut',
      cmd: targetPath || resolvedPath,
      ...(shortcutArgs ? { args: shortcutArgs } : {}),
      iconDataUrl: cachedIconUrl,
    };
  };

  ipcMain.handle('extract-file-icon', async (event, filePath: string) => {
    if (!isMainSender(event)) return null;
    if (!filePath || typeof filePath !== 'string') return null;
    try {
      const resolved = await resolveShortcutAndIcon(filePath);
      return resolved.iconDataUrl;
    } catch {
      return null;
    }
  });

  ipcMain.handle('resolve-shortcut-item', async (event, rawPathOrName: string) => {
    if (!isMainSender(event)) return null;
    if (!rawPathOrName || typeof rawPathOrName !== 'string') return null;
    try {
      return await resolveShortcutAndIcon(rawPathOrName);
    } catch {
      return null;
    }
  });

  ipcMain.handle('get-system-metrics', async (event) => {
    if (!isMainSender(event)) {
      return {
        cpuPercent: 0,
        memPercent: 0,
        memUsedGb: 0,
        memTotalGb: 0,
        uptimeHours: 0,
      };
    }
    const cpus = os.cpus();
    let totalIdle = 0;
    let totalTick = 0;
    for (const cpu of cpus) {
      for (const type of Object.keys(cpu.times) as Array<keyof typeof cpu.times>) {
        totalTick += cpu.times[type];
      }
      totalIdle += cpu.times.idle;
    }
    let cpuPercent = 12;
    if (lastCpuSample && totalTick > lastCpuSample.totalTick) {
      const deltaTick = totalTick - lastCpuSample.totalTick;
      const deltaIdle = Math.max(0, totalIdle - lastCpuSample.totalIdle);
      cpuPercent = Math.max(
        1,
        Math.min(99, Math.round((1 - deltaIdle / deltaTick) * 100))
      );
    } else if (totalTick > 0) {
      cpuPercent = Math.max(
        1,
        Math.min(99, Math.round((1 - totalIdle / totalTick) * 100))
      );
    }
    lastCpuSample = { totalIdle, totalTick };
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = Math.max(0, totalMem - freeMem);
    const memTotalGb = Math.round((totalMem / 1024 ** 3) * 10) / 10;
    const memUsedGb = Math.round((usedMem / 1024 ** 3) * 10) / 10;
    const memPercent =
      totalMem > 0 ? Math.round((usedMem / totalMem) * 100) : 45;
    const uptimeHours = Math.round((os.uptime() / 3600) * 10) / 10;

    return {
      cpuPercent,
      memPercent,
      memUsedGb,
      memTotalGb,
      uptimeHours,
    };
  });

  ipcMain.handle('get-running-processes', async (event) => {
    if (!isMainSender(event)) return [];
    return new Promise<string[]>((resolve) => {
      if (process.platform === 'win32') {
        const tasklistBin = resolveWinSystem32Binary('tasklist.exe');
        execFile(
          tasklistBin,
          ['/FO', 'CSV', '/NH'],
          { timeout: 4000, windowsHide: true },
          (err, stdout) => {
            if (err || !stdout) {
              resolve([]);
              return;
            }
            const names = new Set<string>();
            for (const line of stdout.split(/\r?\n/)) {
              const match = line.match(/^"([^"]+)"/);
              if (match && match[1]) {
                names.add(match[1].toLowerCase());
              }
            }
            resolve(Array.from(names));
          }
        );
      } else {
        execFile(
          'ps',
          ['-eo', 'comm='],
          { timeout: 4000 },
          (err, stdout) => {
            if (err || !stdout) {
              resolve([]);
              return;
            }
            const names = new Set<string>();
            for (const line of stdout.split(/\r?\n/)) {
              const clean = path.basename(line.trim()).toLowerCase();
              if (clean) names.add(clean);
            }
            resolve(Array.from(names));
          }
        );
      }
    });
  });

  ipcMain.on('store-get-all-sync', (event) => {
    if (!isMainSender(event)) {
      event.returnValue = null;
      return;
    }
    event.returnValue = readLocalStore();
  });

  ipcMain.handle('store-get-all', async (event) => {
    if (!isMainSender(event)) return {};
    return readLocalStore();
  });

  ipcMain.handle('list-store-backups', async (event) => {
    if (!isMainSender(event)) {
      return { backups: [], storePath: '', backupsDir: '' };
    }
    return {
      backups: listStoreBackupsSync(),
      storePath: getStorePath(),
      backupsDir: getBackupsDir(),
    };
  });

  ipcMain.handle('create-store-backup-now', async (event) => {
    if (!isMainSender(event)) {
      return { success: false, backups: [] };
    }
    const current = readLocalStore();
    const created = writeBackupSnapshotSync(current, true);
    return {
      success: Boolean(created),
      created,
      backups: listStoreBackupsSync(),
    };
  });

  ipcMain.handle(
    'restore-store-backup',
    async (event, fileName: string) => {
      if (!isMainSender(event)) {
        return { success: false, error: 'Unauthorized IPC sender' };
      }
      const res = getStoreEngine().restoreBackupSync(fileName);
      if (!res.success || !res.store) {
        return res;
      }

      // Synchronize main-process runtime globals immediately after snapshot restore
      const restored = res.store;
      showEdgeHandleState =
        typeof restored.sideflow_edge_handle === 'boolean'
          ? restored.sideflow_edge_handle
          : true;
      themePresetState = sanitizeThemePreset(restored.sideflow_theme_preset);
      currentPanelEdge =
        restored.sideflow_panel_edge === 'left' ||
        restored.sideflow_panel_edge === 'right'
          ? restored.sideflow_panel_edge
          : 'right';
      currentPanelWidthPercent =
        clampPanelWidthPercent(
          restored.sideflow_panel_width_percent
        );
      const restoredShortcutLabel =
        restored.sideflow_shortcut &&
        typeof restored.sideflow_shortcut === 'object' &&
        typeof (restored.sideflow_shortcut as { label?: unknown }).label ===
          'string'
          ? String((restored.sideflow_shortcut as { label: string }).label)
              .trim()
              .slice(0, 64)
          : '';
      const resolvedShortcutLabel = restoredShortcutLabel || 'Alt + Space';
      shortcutLabelState = resolvedShortcutLabel;
      registerGlobalHotkey(resolvedShortcutLabel.replace(/\s+/g, ''));

      monitorSettings = sanitizeMainMonitorSettings(
        restored.sideflow_monitor_settings
      );
      applyMainWindowBounds();
      syncClosedMainWindowMouseForwarding();
      syncEdgeTabWindows();
      updateTrayMenu();

      return res;
    }
  );

  ipcMain.handle('open-user-data-folder', async (event) => {
    if (!isMainSender(event)) return { success: false };
    try {
      const userDataDir = app.getPath('userData');
      const errMsg = await shell.openPath(userDataDir);
      return {
        success: !errMsg,
        path: userDataDir,
        error: errMsg || undefined,
      };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Could not open folder',
      };
    }
  });

  ipcMain.handle('run-workspace-diagnostics', async (event) => {
    if (!isMainSender(event)) {
      return {
        shortcutRegistered: false,
        currentAccelerator: '',
        storeHealthy: false,
        storeSizeBytes: 0,
        storePath: '',
        backupCount: 0,
        strictOffline: false,
        sttReady: false,
      };
    }
    const store = readLocalStore();
    const storePath = getStorePath();
    let storeSizeBytes = 0;
    let storeHealthy = true;
    try {
      if (fs.existsSync(storePath)) {
        storeSizeBytes = fs.statSync(storePath).size;
      } else {
        getStoreEngine().write('__diag_touch', null);
        getStoreEngine().flushSync();
        if (fs.existsSync(storePath)) {
          storeSizeBytes = fs.statSync(storePath).size;
        }
      }
    } catch {
      storeHealthy = false;
    }
    const backups = listStoreBackupsSync();
    let shortcutRegistered = false;
    try {
      shortcutRegistered = globalShortcut.isRegistered(currentAccelerator);
    } catch {
      shortcutRegistered = false;
    }
    const recoveredName = getStoreEngine().getLastRecoveredFromBackup();
    return {
      shortcutRegistered,
      currentAccelerator,
      storeHealthy,
      storeSizeBytes,
      storePath,
      backupCount: backups.length,
      latestBackupFile: backups[0]?.fileName,
      recoveredFromBackup: recoveredName || undefined,
      strictOffline: store.sideflow_strict_offline === true,
      sttReady:
        process.platform === 'win32' ||
        Boolean(sttStatusCache?.fasterWhisperAvailable),
    };
  });

  ipcMain.on('store-set', (event, payload: { key: string; value: unknown }) => {
    if (!isMainSender(event)) return;
    if (payload && typeof payload.key === 'string') {
      writeLocalStore(payload.key, payload.value);
      if (payload.key === 'sideflow_edge_handle' && typeof payload.value === 'boolean') {
        showEdgeHandleState = payload.value;
        syncClosedMainWindowMouseForwarding();
        syncEdgeTabWindows();
      } else if (payload.key === 'sideflow_theme_preset') {
        themePresetState = sanitizeThemePreset(payload.value);
        syncEdgeTabWindows();
      } else if (payload.key === 'sideflow_monitor_settings') {
        const incoming = sanitizeMainMonitorSettings(payload.value);
        if (JSON.stringify(incoming) !== JSON.stringify(monitorSettings)) {
          applyMonitorSettingsFromMain(incoming);
        }
      } else if (
        payload.key === 'sideflow_shortcut' &&
        payload.value &&
        typeof payload.value === 'object' &&
        typeof (payload.value as { label?: unknown }).label === 'string'
      ) {
        const trimmedLabel = String((payload.value as { label: string }).label)
          .trim()
          .slice(0, 64);
        if (trimmedLabel) {
          shortcutLabelState = trimmedLabel;
          syncEdgeTabWindows();
        }
      }
    }
  });

  // Non-spawning status check on cold boot so opening SideFlow never spawns Python until dictation is actually requested
  const probeManagedVenvFasterWhisper = (): boolean => {
    try {
      const venvDir = path.join(app.getPath('userData'), 'python-stt-venv');
      const winSitePkg = path.join(venvDir, 'Lib', 'site-packages', 'faster_whisper');
      if (fs.existsSync(winSitePkg)) return true;
      const libDir = path.join(venvDir, 'lib');
      if (fs.existsSync(libDir)) {
        for (const sub of fs.readdirSync(libDir)) {
          if (fs.existsSync(path.join(libDir, sub, 'site-packages', 'faster_whisper'))) {
            return true;
          }
        }
      }
    } catch {
      // ignore
    }
    return false;
  };

  ipcMain.handle('get-local-stt-status', async (event) => {
    if (!isMainSender(event)) {
      return {
        available: false,
        fasterWhisperAvailable: false,
        cudaAvailable: false,
        windowsSapiAvailable: false,
      };
    }
    if (sttStatusCache) return sttStatusCache;
    const hasManagedFasterWhisper = probeManagedVenvFasterWhisper();
    const cpuCount = os.cpus()?.length || 8;
    return {
      available: hasManagedFasterWhisper || process.platform === 'win32',
      fasterWhisperAvailable: hasManagedFasterWhisper,
      cudaAvailable: false,
      cpuThreads: Math.max(2, Math.min(6, Math.floor(cpuCount / 2))),
      windowsSapiAvailable: process.platform === 'win32',
      ...(hasManagedFasterWhisper ? { activeModel: 'base.en' } : {}),
    };
  });

  ipcMain.handle('cancel-local-python-stt', async (event) => {
    if (!isMainSender(event)) {
      return { success: false, error: 'Unauthorized IPC sender' };
    }
    if (!sttInstallInFlight) {
      return {
        success: false,
        error: 'No Python engine installation is currently running',
      };
    }
    sttInstallCancelled = true;
    killSttInstallProcess();
    return { success: true };
  });

  ipcMain.handle('install-local-python-stt', async (event) => {
    if (!isMainSender(event)) {
      return { success: false, error: 'Unauthorized IPC sender' };
    }
    if (readLocalStore().sideflow_strict_offline === true) {
      return {
        success: false,
        error:
          'Strict Offline Mode is active. Disable Strict Offline Mode before downloading Python packages from PyPI.',
      };
    }
    if (sttInstallInFlight) {
      return sttInstallInFlight;
    }

    sttInstallCancelled = false;
    sttInstallProcess = null;

    sttInstallInFlight = (async () => {
      try {
        const runCmd = (
          bin: string,
          args: string[],
          timeoutMs = 240000
        ): Promise<{ ok: boolean; stdout: string; stderr: string }> =>
          new Promise((resolve) => {
            if (sttInstallCancelled) {
              resolve({ ok: false, stdout: '', stderr: 'Cancelled' });
              return;
            }
            try {
              const proc = spawn(bin, args, {
                stdio: ['ignore', 'pipe', 'pipe'],
                windowsHide: true,
              });
              sttInstallProcess = proc;
              let stdout = '';
              let stderr = '';
              const timer = setTimeout(() => {
                if (sttInstallProcess === proc) {
                  sttInstallProcess = null;
                }
                try {
                  proc.kill();
                } catch {
                  // ignore
                }
                resolve({
                  ok: false,
                  stdout,
                  stderr: 'Timed out during Python setup',
                });
              }, timeoutMs);
              proc.stdout?.on('data', (chunk: Buffer) => {
                stdout += chunk.toString('utf-8');
              });
              proc.stderr?.on('data', (chunk: Buffer) => {
                stderr += chunk.toString('utf-8');
              });
              proc.on('error', (err) => {
                clearTimeout(timer);
                if (sttInstallProcess === proc) {
                  sttInstallProcess = null;
                }
                resolve({ ok: false, stdout, stderr: err.message });
              });
              proc.on('close', (code) => {
                clearTimeout(timer);
                if (sttInstallProcess === proc) {
                  sttInstallProcess = null;
                }
                resolve({ ok: code === 0, stdout, stderr });
              });
            } catch (err) {
              resolve({
                ok: false,
                stdout: '',
                stderr: err instanceof Error ? err.message : 'Spawn failed',
              });
            }
          });

        const cancelledResponse = () => ({
          success: false,
          cancelled: true,
          error: 'Python engine installation cancelled',
        });

        // 1. Locate system Python 3
        emitSttInstallProgress({
          step: 1,
          totalSteps: 4,
          percent: 15,
          label: 'Locating Python 3...',
        });
        const baseCandidates: Array<{ bin: string; prefixArgs: string[] }> =
          process.platform === 'win32'
            ? [
                { bin: 'python', prefixArgs: [] },
                { bin: 'py', prefixArgs: ['-3'] },
              ]
            : [
                { bin: 'python3', prefixArgs: [] },
                { bin: 'python', prefixArgs: [] },
              ];

        let foundPython: { bin: string; prefixArgs: string[] } | null = null;
        for (const cand of baseCandidates) {
          if (sttInstallCancelled) return cancelledResponse();
          const check = await runCmd(
            cand.bin,
            [...cand.prefixArgs, '--version'],
            10000
          );
          if (sttInstallCancelled) return cancelledResponse();
          if (
            check.ok &&
            /Python\s+3\./i.test(`${check.stdout} ${check.stderr}`)
          ) {
            foundPython = cand;
            break;
          }
        }

        if (!foundPython) {
          return {
            success: false,
            error:
              'Python 3 was not found on PATH. Install Python 3.10+ from python.org or winget install Python.Python.3.11 first.',
          };
        }

        // 2. Create managed venv in userData/python-stt-venv
        if (sttInstallCancelled) return cancelledResponse();
        emitSttInstallProgress({
          step: 2,
          totalSteps: 4,
          percent: 40,
          label: 'Creating managed Python virtual environment...',
        });
        const venvDir = path.join(app.getPath('userData'), 'python-stt-venv');
        const venvPy = getManagedSttVenvPythonPath();
        if (!fs.existsSync(venvPy)) {
          const createRes = await runCmd(
            foundPython.bin,
            [...foundPython.prefixArgs, '-m', 'venv', venvDir],
            60000
          );
          if (sttInstallCancelled) return cancelledResponse();
          if (!createRes.ok || !fs.existsSync(venvPy)) {
            return {
              success: false,
              error:
                createRes.stderr.trim() ||
                'Failed to create Python virtual environment.',
            };
          }
        }

        // 3. Install pinned faster-whisper & numpy into the managed venv
        if (sttInstallCancelled) return cancelledResponse();
        emitSttInstallProgress({
          step: 3,
          totalSteps: 4,
          percent: 75,
          label: 'Installing faster-whisper & numpy...',
        });
        const pipRes = await runCmd(
          venvPy,
          [
            '-m',
            'pip',
            'install',
            '--upgrade',
            'pip',
            'numpy>=1.24,<3',
            'faster-whisper>=1.0.3,<2',
          ],
          240000
        );
        if (sttInstallCancelled) return cancelledResponse();
        if (!pipRes.ok) {
          return {
            success: false,
            error:
              pipRes.stderr.trim().slice(-280) ||
              'pip install faster-whisper failed.',
          };
        }

        // 4. Restart STT worker with new venv
        if (sttInstallCancelled) return cancelledResponse();
        emitSttInstallProgress({
          step: 4,
          totalSteps: 4,
          percent: 100,
          label: 'Starting Python STT worker...',
        });
        if (sttWorkerProcess) {
          try {
            sttWorkerProcess.kill();
          } catch {
            // ignore
          }
          sttWorkerProcess = null;
          sttWorkerReady = false;
        }
        sttStatusCache = null;
        sttWorkerFailedAt = 0;
        await ensureSttWorker();
        if (sttInstallCancelled) return cancelledResponse();

        const finalStatus = sttStatusCache || {
          available: true,
          fasterWhisperAvailable: true,
          cudaAvailable: false,
          windowsSapiAvailable: process.platform === 'win32',
        };
        return {
          success: Boolean(finalStatus.fasterWhisperAvailable),
          message: finalStatus.fasterWhisperAvailable
            ? 'faster-whisper installed in SideFlow Python venv!'
            : 'Installed faster-whisper; restart SideFlow to activate.',
          status: finalStatus,
        };
      } finally {
        sttInstallInFlight = null;
        sttInstallProcess = null;
        sttInstallCancelled = false;
      }
    })();

    return sttInstallInFlight;
  });

  ipcMain.handle(
    'warmup-local-stt',
    async (
      event,
      payload?: {
        lang?: string;
        modelSize?: string;
        preferEngine?: string;
      }
    ) => {
      if (!isMainSender(event)) {
        return { success: false, error: 'Unauthorized IPC sender' };
      }
      const preferEngine =
        typeof payload?.preferEngine === 'string'
          ? payload.preferEngine.slice(0, 32)
          : 'auto';
      const lang =
        typeof payload?.lang === 'string'
          ? payload.lang.slice(0, 16)
          : 'en-US';
      const modelSize =
        typeof payload?.modelSize === 'string'
          ? payload.modelSize.slice(0, 32)
          : 'base.en';

      if (preferEngine === 'os-speech') {
        const t0 = Date.now();
        const resp = await sendSapiWorkerCommand({ cmd: 'warmup', lang }, 12000);
        return {
          success: Boolean(resp.success),
          engineUsed:
            typeof resp.engineUsed === 'string'
              ? resp.engineUsed
              : 'Windows Offline Speech (SAPI)',
          durationMs: Date.now() - t0,
        };
      }

      const workerOk = await ensureSttWorker();
      if (workerOk && sttStatusCache?.fasterWhisperAvailable) {
        const strictOffline = readLocalStore().sideflow_strict_offline === true;
        const resp = await sendSttWorkerCommand(
          {
            cmd: 'warmup',
            lang,
            modelSize,
            preferEngine,
            strictOffline,
          },
          45000
        );
        return {
          success: Boolean(resp.success),
          engineUsed:
            typeof resp.engineUsed === 'string' ? resp.engineUsed : undefined,
          durationMs:
            typeof resp.durationMs === 'number' ? resp.durationMs : undefined,
          error: typeof resp.error === 'string' ? resp.error : undefined,
        };
      }

      return {
        success: false,
        error: 'Native faster-whisper unavailable; renderer ONNX worker preferred',
      };
    }
  );

  ipcMain.handle(
    'transcribe-audio-local',
    async (
      event,
      payload: {
        pcm16Base64: string;
        sampleRate: number;
        lang: string;
        modelSize?: string;
        preferEngine?: string;
        promptContext?: string;
        vocabulary?: unknown;
        lowLatency?: boolean;
        isPartial?: boolean;
        preTrimmed?: boolean;
        preNormalized?: boolean;
      }
    ) => {
      if (!isMainSender(event)) {
        return { success: false, error: 'Unauthorized IPC sender' };
      }
      if (!payload || typeof payload.pcm16Base64 !== 'string' || !payload.pcm16Base64) {
        return { success: false, error: 'Missing audio payload' };
      }
      if (payload.pcm16Base64.length > 10 * 1024 * 1024) {
        return { success: false, error: 'Audio payload exceeds maximum allowed size' };
      }

      const preferEngine =
        typeof payload.preferEngine === 'string'
          ? payload.preferEngine.slice(0, 32)
          : 'auto';
      const safeSampleRate =
        typeof payload.sampleRate === 'number' &&
        Number.isFinite(payload.sampleRate)
          ? Math.max(8000, Math.min(96000, Math.round(payload.sampleRate)))
          : 16000;
      const safeLang =
        typeof payload.lang === 'string' && payload.lang.trim()
          ? payload.lang.trim().slice(0, 16)
          : 'en-US';
      const safeModelSize =
        typeof payload.modelSize === 'string' && payload.modelSize.trim()
          ? payload.modelSize.trim().slice(0, 32)
          : 'base.en';
      const safePromptContext =
        typeof payload.promptContext === 'string'
          ? payload.promptContext.slice(-600)
          : '';
      const safeVocabulary: string[] = Array.isArray(payload.vocabulary)
        ? Array.from(
            new Set(
              payload.vocabulary
                .filter((w): w is string => typeof w === 'string')
                .map((w) => w.trim().slice(0, 64))
                .filter((w) => w.length > 0)
            )
          ).slice(0, 64)
        : [];

      // Explicit Windows Offline Speech (SAPI) via persistent MemoryStream daemon
      if (preferEngine === 'os-speech') {
        return transcribeWithWindowsSapi(
          payload.pcm16Base64,
          safeSampleRate,
          safeLang
        );
      }

      let workerError: string | undefined;
      const workerOk = await ensureSttWorker();
      if (workerOk && sttStatusCache?.fasterWhisperAvailable) {
        const strictOffline = readLocalStore().sideflow_strict_offline === true;
        const workerResp = await sendSttWorkerCommand({
          cmd: 'transcribe',
          pcm16Base64: payload.pcm16Base64,
          sampleRate: safeSampleRate,
          lang: safeLang,
          modelSize: safeModelSize,
          preferEngine,
          promptContext: safePromptContext,
          vocabulary: safeVocabulary,
          lowLatency: payload.lowLatency ?? !sttStatusCache.cudaAvailable,
          isPartial: Boolean(payload.isPartial),
          preTrimmed: Boolean(payload.preTrimmed),
          preNormalized: Boolean(payload.preNormalized),
          strictOffline,
        });

        if (workerResp.success) {
          return workerResp;
        }
        if (typeof workerResp.error === 'string' && workerResp.error.trim()) {
          workerError = workerResp.error.trim();
        }
      }

      // Propagate specific worker errors when targeting native CUDA/CPU directly
      if (
        (preferEngine === 'native-cuda' || preferEngine === 'native-cpu') &&
        workerError
      ) {
        return {
          success: false,
          error: workerError,
        };
      }

      // In 'auto' mode when faster-whisper is absent or errored, return fast so renderer can handle or route
      if (preferEngine === 'auto') {
        return {
          success: false,
          error:
            workerError ||
            'faster-whisper unavailable; deferring to in-app ONNX worker',
        };
      }

      // Explicit native-cpu / native-cuda fallback to persistent Windows SAPI when worker is not installed
      const sapiRes = await transcribeWithWindowsSapi(
        payload.pcm16Base64,
        safeSampleRate,
        safeLang
      );
      if (!sapiRes.success && workerError) {
        return {
          success: false,
          error: workerError,
        };
      }
      return sapiRes;
    }
  );

  ipcMain.handle('get-auto-launch', async (event) => {
    if (!isMainSender(event)) return { enabled: false, isPackaged: app.isPackaged };
    return getAutoLaunchState();
  });

  ipcMain.handle('set-auto-launch', async (event, enabled: boolean) => {
    if (!isMainSender(event)) return getAutoLaunchState();
    return setAutoLaunchState(Boolean(enabled));
  });

  ipcMain.handle('get-update-status', async (event) => {
    if (!isMainSender(event)) {
      return {
        ...updateState,
        currentVersion: app.getVersion(),
      };
    }
    return {
      ...updateState,
      currentVersion: app.getVersion(),
    };
  });

  ipcMain.handle('check-for-updates', async (event) => {
    if (!isMainSender(event)) {
      return {
        ...updateState,
        currentVersion: app.getVersion(),
      };
    }
    return performUpdateCheck(true);
  });

  ipcMain.handle('cancel-update-download', async (event) => {
    if (!isMainSender(event)) {
      return { success: false, error: 'Unauthorized IPC sender' };
    }
    if (
      updateState.status !== 'downloading' &&
      !activeUpdateCancellationToken
    ) {
      return {
        success: false,
        error: 'No update download is currently in progress',
      };
    }
    updateDownloadCancelled = true;
    try {
      activeUpdateCancellationToken?.cancel();
    } catch {
      // ignore
    }
    activeUpdateCancellationToken = null;
    broadcastUpdateState({
      status:
        updateState.latestVersion &&
        isNewerSemver(app.getVersion(), updateState.latestVersion)
          ? 'available'
          : 'idle',
      downloadPercent: undefined,
      canQuitAndInstall: false,
      error: undefined,
    });
    return { success: true };
  });

  ipcMain.handle('install-update-now', async (event) => {
    if (!isMainSender(event)) {
      return { success: false, error: 'Unauthorized IPC sender' };
    }
    if (readLocalStore().sideflow_strict_offline === true) {
      return {
        success: false,
        error: 'Strict Offline Mode is active. Disable it to download updates.',
      };
    }
    updateDownloadCancelled = false;
    try {
      if (updateState.status === 'downloaded' && updateState.canQuitAndInstall) {
        flushLocalStoreSync();
        setImmediate(() => {
          autoUpdater.quitAndInstall(false, true);
        });
        return { success: true };
      }

      // Opt-in in-app verified download for packaged NSIS builds
      if (
        updateState.status === 'available' &&
        app.isPackaged &&
        !process.env.PORTABLE_EXECUTABLE_DIR
      ) {
        const manifestCheck = await verifyLatestReleaseManifestOnline(
          updateState.latestVersion
        );
        if (!manifestCheck.valid) {
          broadcastUpdateState({
            status: 'error',
            error:
              manifestCheck.error ||
              'Release manifest verification failed. Refusing update download.',
          });
          return {
            success: false,
            error: manifestCheck.error || 'Release manifest verification failed',
          };
        }

        const cancellationToken = createUpdaterCancellationToken();
        activeUpdateCancellationToken = cancellationToken;
        broadcastUpdateState({
          status: 'downloading',
          downloadPercent: 0,
          canQuitAndInstall: false,
          error: undefined,
        });
        try {
          await autoUpdater.downloadUpdate(cancellationToken);
        } finally {
          if (activeUpdateCancellationToken === cancellationToken) {
            activeUpdateCancellationToken = null;
          }
        }
        return { success: true };
      }

      if (updateState.releaseUrl && isTrustedReleaseUrl(updateState.releaseUrl)) {
        await shell.openExternal(updateState.releaseUrl);
        return { success: true };
      }
      await shell.openExternal(GITHUB_RELEASES_URL);
      return { success: true };
    } catch (err) {
      const isCancelled =
        updateDownloadCancelled ||
        (err instanceof Error && err.name === 'CancellationError');
      if (isCancelled) {
        updateDownloadCancelled = false;
        return { success: false, error: 'Update download cancelled' };
      }
      const msg =
        (updateState.status === 'error' && updateState.error) ||
        (err instanceof Error ? err.message : 'Failed to launch update installer');
      if (updateState.status !== 'error' || updateState.error !== msg) {
        broadcastUpdateState({
          status: 'error',
          error: msg,
        });
      }
      return {
        success: false,
        error: msg,
      };
    }
  });

  ipcMain.handle('spellcheck-add-word', async (event, word: string) => {
    if (!isMainSender(event) || typeof word !== 'string') return false;
    const clean = word.trim();
    if (!clean) return false;
    try {
      return session.defaultSession.addWordToSpellCheckerDictionary(clean);
    } catch {
      return false;
    }
  });

  ipcMain.handle('spellcheck-remove-word', async (event, word: string) => {
    if (!isMainSender(event) || typeof word !== 'string') return false;
    const clean = word.trim();
    if (!clean) return false;
    try {
      return session.defaultSession.removeWordFromSpellCheckerDictionary(clean);
    } catch {
      return false;
    }
  });

  ipcMain.handle('spellcheck-set-languages', async (event, languages: string[]) => {
    if (!isMainSender(event) || !Array.isArray(languages)) return false;
    try {
      const available = session.defaultSession.availableSpellCheckerLanguages || [];
      const valid = languages
        .filter((l): l is string => typeof l === 'string' && Boolean(l.trim()))
        .map((l) => {
          const clean = l.trim();
          if (available.includes(clean)) return clean;
          return available.find((a) => a.startsWith(clean.split('-')[0])) || clean;
        })
        .filter((l) => available.length === 0 || available.includes(l));
      if (valid.length > 0) {
        session.defaultSession.setSpellCheckerLanguages(valid);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  });

  ipcMain.handle('spellcheck-replace-misspelling', async (event, replacement: string) => {
    if (!isMainSender(event) || typeof replacement !== 'string') return false;
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    try {
      mainWindow.webContents.replaceMisspelling(replacement);
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('spellcheck-clear-dictionary', async (event) => {
    if (!isMainSender(event)) return false;
    try {
      const words = await session.defaultSession.listWordsInSpellCheckerDictionary();
      for (const word of words) {
        session.defaultSession.removeWordFromSpellCheckerDictionary(word);
      }
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle(
    'clipboard-write-png-data-url',
    async (event, dataUrl: unknown) => {
      if (!isMainSender(event)) {
        return false;
      }
      return writePngDataUrlToClipboard(dataUrl, {
        nativeImage,
        clipboard,
      });
    }
  );

  ipcMain.handle('clipboard-write-text', async (event, rawText: unknown) => {
    if (
      !isMainSender(event) ||
      typeof rawText !== 'string' ||
      rawText.length > MAX_CLIPBOARD_IPC_WRITE_CHARS
    ) {
      return false;
    }
    try {
      // Pre-seed lastCapturedClipboardText to prevent self-capture loops in monitor
      lastCapturedClipboardText = rawText;
      lastCapturedClipboardImageKey = null;
      clipboard.writeText(rawText);
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle(
    'set-clipboard-monitor',
    async (event, rawConfig: unknown) => {
      if (!isMainSender(event) || !rawConfig || typeof rawConfig !== 'object') {
        return { active: Boolean(clipboardMonitorTimer) };
      }
      const cfg = rawConfig as { enabled?: unknown; paused?: unknown };
      const enabled = cfg.enabled === true;
      const paused = cfg.paused === true;
      const active = syncClipboardMonitorState(enabled, paused);
      return { active };
    }
  );

  ipcMain.handle('set-app-hotkeys', async (event, rawBindings: unknown) => {
    if (!isMainSender(event) || !Array.isArray(rawBindings)) {
      return { registeredCount: 0, skippedConflicts: [] };
    }
    const sanitized: AppHotkeyBindingEntry[] = [];
    for (const item of rawBindings.slice(0, 64)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      if (
        typeof rec.id === 'string' &&
        typeof rec.cmd === 'string' &&
        typeof rec.hotkey === 'string' &&
        rec.cmd.trim() &&
        rec.hotkey.trim() &&
        !isUncPath(rec.cmd)
      ) {
        sanitized.push({
          id: rec.id.slice(0, 128),
          name: typeof rec.name === 'string' ? rec.name.slice(0, 128) : 'App',
          cmd: rec.cmd.trim().slice(0, 1024),
          args:
            typeof rec.args === 'string' && rec.args.trim()
              ? rec.args.trim().slice(0, 1024)
              : undefined,
          hotkey: rec.hotkey.trim().slice(0, 64),
        });
      }
    }
    return applyRegisteredAppHotkeys(sanitized);
  });

  // Persistent disk cache for HuggingFace ONNX Whisper/Moonshine weights when running on packaged `file://` origin
  ipcMain.handle('onnx-model-cache-get', async (event, cacheKeyUrl: string) => {
    if (!isMainSender(event) || typeof cacheKeyUrl !== 'string' || !cacheKeyUrl) {
      return null;
    }
    try {
      const digest = crypto.createHash('sha256').update(cacheKeyUrl).digest('hex');
      const cacheDir = getOnnxModelCacheDir();
      const binPath = path.join(cacheDir, `${digest}.bin`);
      const metaPath = path.join(cacheDir, `${digest}.meta.json`);
      if (!fs.existsSync(binPath)) return null;
      const bytes = await fs.promises.readFile(binPath);
      let headers: Record<string, string> = {
        'content-type': 'application/octet-stream',
      };
      if (fs.existsSync(metaPath)) {
        try {
          const metaRaw = await fs.promises.readFile(metaPath, 'utf-8');
          const parsed = JSON.parse(metaRaw);
          if (parsed && typeof parsed.headers === 'object') {
            headers = parsed.headers as Record<string, string>;
          }
        } catch {
          // ignore corrupt metadata sidecar
        }
      }
      return {
        bytes: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength),
        headers,
      };
    } catch {
      return null;
    }
  });

  ipcMain.handle(
    'onnx-model-cache-put',
    async (
      event,
      payload: {
        url: string;
        bytes: Uint8Array;
        headers?: Record<string, string>;
      }
    ) => {
      if (
        !isMainSender(event) ||
        !payload ||
        typeof payload.url !== 'string' ||
        !(payload.bytes instanceof Uint8Array) ||
        payload.bytes.byteLength === 0 ||
        payload.bytes.byteLength > 300 * 1024 * 1024
      ) {
        return false;
      }
      let tmpBinPath = '';
      try {
        const digest = crypto.createHash('sha256').update(payload.url).digest('hex');
        const cacheDir = getOnnxModelCacheDir();
        await fs.promises.mkdir(cacheDir, { recursive: true });
        const binPath = path.join(cacheDir, `${digest}.bin`);
        tmpBinPath = `${binPath}.${process.pid}.${Date.now()}.tmp`;
        const metaPath = path.join(cacheDir, `${digest}.meta.json`);
        await fs.promises.writeFile(tmpBinPath, Buffer.from(payload.bytes));
        await renameWithWindowsBackoff(tmpBinPath, binPath);
        await fs.promises.writeFile(
          metaPath,
          JSON.stringify({ url: payload.url, headers: payload.headers || {} }),
          'utf-8'
        );
        return true;
      } catch {
        if (tmpBinPath) {
          try {
            if (fs.existsSync(tmpBinPath)) await fs.promises.unlink(tmpBinPath);
          } catch {
            // ignore temp cleanup failure
          }
        }
        return false;
      }
    }
  );
});

app.on('will-quit', () => {
  clearRetractedHideTimer();
  stopClipboardMonitor();
  folderWatcherManager.dispose();
  flushLocalStoreSync();
  globalShortcut.unregisterAll();
  destroyAllEdgeTabWindows();
  if (updateCheckInterval) {
    clearInterval(updateCheckInterval);
    updateCheckInterval = null;
  }
  if (iconCachePruneTimer) {
    clearInterval(iconCachePruneTimer);
    iconCachePruneTimer = null;
  }
  sttInstallCancelled = true;
  killSttInstallProcess();
  if (sttWorkerProcess) {
    try {
      sttWorkerProcess.stdin.end();
      sttWorkerProcess.kill();
    } catch {
      // ignore
    }
    sttWorkerProcess = null;
  }
  if (sapiWorkerProcess) {
    try {
      sapiWorkerProcess.stdin.end();
      sapiWorkerProcess.kill();
    } catch {
      // ignore
    }
    sapiWorkerProcess = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});



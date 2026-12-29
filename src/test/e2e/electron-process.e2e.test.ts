// @vitest-environment node
import {
  ChildProcess,
  execFileSync,
  spawn,
  spawnSync,
} from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
} from 'vitest';
import type { SideFlowElectronAPI, ThemePreset } from '../../../electron/ipcContract';
import {
  clampPanelWidthPercent,
  MAX_PANEL_WIDTH_PERCENT,
  MIN_PANEL_WIDTH_PERCENT,
} from '../../utils/defaults';
import { splitCliArgs as splitRendererCliArgs } from '../../utils/fileMeta';
import { normalizeWorkspaceBackupPayload } from '../../utils/workspaceBackup';

const requireFromHere = createRequire(import.meta.url);
const REPO_ROOT = path.resolve(__dirname, '../../..');

// Valid 2x2 PNG bytes (8-byte PNG header + IHDR + IDAT + IEND)
const VALID_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGP4z8AARAwQCgAf7gP9i18U1AAAAABJRU5ErkJggg==';
const VALID_PNG_DATA_URL = `data:image/png;base64,${VALID_PNG_BASE64}`;

function resolveElectronBinary(): string {
  const resolved = requireFromHere('electron') as unknown;
  if (typeof resolved !== 'string' || !resolved.trim()) {
    throw new Error('Failed to resolve Electron binary path via require("electron")');
  }
  if (/\.cmd$/i.test(resolved)) {
    throw new Error(`Expected real electron executable, got wrapper: ${resolved}`);
  }
  if (!fs.existsSync(resolved)) {
    throw new Error(`Resolved Electron binary does not exist: ${resolved}`);
  }
  return resolved;
}

function buildSanitizedElectronEnv(
  overrides: Record<string, string>
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  for (const [k, v] of Object.entries(overrides)) {
    env[k] = v;
  }
  return env;
}

const spawnedElectronChildren = new Set<ChildProcess>();

function terminateElectronProcess(child: ChildProcess): void {
  try {
    if (child.exitCode !== null || child.killed) return;
    if (process.platform === 'win32' && child.pid) {
      spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
        shell: false,
        windowsHide: true,
        stdio: 'ignore',
      });
    } else {
      child.kill('SIGTERM');
    }
  } catch {
    // ignore cleanup errors
  }
}

async function waitForCondition(
  predicate: () => boolean,
  timeoutMs: number,
  description: string
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for: ${description}`);
}

describe('Electron Main, Preload, Edge-Tab & Backend Modules E2E', () => {
  let tmpBuildRoot: string;
  let tmpDistElectron: string;
  let tmpElectronAssetsDir: string;
  let electronBinary: string;
  let hasRealDist = false;
  const tempDirsToClean: string[] = [];

  beforeAll(() => {
    electronBinary = resolveElectronBinary();
    tmpBuildRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'sideflow-electron-e2e-build-')
    );
    tempDirsToClean.push(tmpBuildRoot);

    tmpDistElectron = path.join(tmpBuildRoot, 'dist-electron');
    tmpElectronAssetsDir = path.join(tmpBuildRoot, 'electron');
    fs.mkdirSync(tmpElectronAssetsDir, { recursive: true });

    // Compile tsconfig.electron.json into an isolated temp outDir so repo dist-electron/ is untouched
    const tscCli = path.join(REPO_ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
    execFileSync(
      process.execPath,
      [
        tscCli,
        '-p',
        path.join(REPO_ROOT, 'tsconfig.electron.json'),
        '--outDir',
        tmpDistElectron,
      ],
      {
        cwd: REPO_ROOT,
        stdio: 'pipe',
        windowsHide: true,
      }
    );

    for (const assetName of ['edge-tab.html', 'edge-tab.js', 'icon.png', 'stt_worker.py']) {
      const srcAsset = path.join(REPO_ROOT, 'electron', assetName);
      if (fs.existsSync(srcAsset)) {
        fs.copyFileSync(srcAsset, path.join(tmpElectronAssetsDir, assetName));
      }
    }

    // Link repo node_modules so require('electron-updater') resolves from temp outDir
    const realNodeModules = path.join(REPO_ROOT, 'node_modules');
    const tmpNodeModules = path.join(tmpBuildRoot, 'node_modules');
    if (fs.existsSync(realNodeModules)) {
      fs.symlinkSync(
        realNodeModules,
        tmpNodeModules,
        process.platform === 'win32' ? 'junction' : 'dir'
      );
    }

    const realDistDir = path.join(REPO_ROOT, 'dist');
    const tmpDistDir = path.join(tmpBuildRoot, 'dist');
    if (fs.existsSync(path.join(realDistDir, 'index.html'))) {
      hasRealDist = true;
      try {
        fs.symlinkSync(
          realDistDir,
          tmpDistDir,
          process.platform === 'win32' ? 'junction' : 'dir'
        );
      } catch {
        fs.mkdirSync(tmpDistDir, { recursive: true });
        fs.copyFileSync(
          path.join(realDistDir, 'index.html'),
          path.join(tmpDistDir, 'index.html')
        );
      }
    } else {
      fs.mkdirSync(tmpDistDir, { recursive: true });
      fs.writeFileSync(
        path.join(tmpDistDir, 'index.html'),
        '<!doctype html><html><body><div id="root">SideFlow E2E</div></body></html>',
        'utf-8'
      );
    }
  }, 60_000);

  afterEach(() => {
    for (const child of Array.from(spawnedElectronChildren)) {
      terminateElectronProcess(child);
      spawnedElectronChildren.delete(child);
    }
  });

  afterAll(() => {
    for (const child of Array.from(spawnedElectronChildren)) {
      terminateElectronProcess(child);
      spawnedElectronChildren.delete(child);
    }
    // Unlink junctions first so rmSync never follows or stalls on Windows junctions
    for (const linkName of ['node_modules', 'dist']) {
      const linkPath = path.join(tmpBuildRoot, linkName);
      try {
        if (fs.existsSync(linkPath) && fs.lstatSync(linkPath).isSymbolicLink()) {
          fs.unlinkSync(linkPath);
        }
      } catch {
        // ignore
      }
    }
    for (const dir of tempDirsToClean) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // ignore temp cleanup errors on Windows file lock release
      }
    }
  });

  it('boots real electron.exe running compiled main.js in headless mode with isolated SIDEFLOW_USER_DATA_DIR and shuts down cleanly', async () => {
    const tmpUserData = fs.mkdtempSync(
      path.join(os.tmpdir(), 'sideflow-electron-userdata-')
    );
    tempDirsToClean.push(tmpUserData);

    // Seed a theme preset + width percent in sideflow-config.json so main.ts loads and preserves it
    const storeFilePath = path.join(tmpUserData, 'sideflow-config.json');
    fs.writeFileSync(
      storeFilePath,
      JSON.stringify(
        {
          sideflow_theme_preset: 'light',
          sideflow_panel_width_percent: 42,
          sideflow_onboarded_v1: true,
        },
        null,
        2
      ),
      'utf-8'
    );

    const mainJsPath = path.join(tmpDistElectron, 'main.js');
    expect(fs.existsSync(mainJsPath)).toBe(true);

    const child = spawn(electronBinary, [mainJsPath], {
      cwd: tmpBuildRoot,
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: buildSanitizedElectronEnv({
        SIDEFLOW_USER_DATA_DIR: tmpUserData,
        SIDEFLOW_E2E_HEADLESS: '1',
      }),
    });
    spawnedElectronChildren.add(child);

    let stderr = '';
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf-8');
    });

    try {
      // Wait for Chromium userData initialization inside tmpUserData (never touching real %APPDATA%)
      await waitForCondition(() => {
        if (child.exitCode !== null) {
          throw new Error(
            `Electron main.js exited early (code=${child.exitCode}); stderr=${stderr}`
          );
        }
        const entries = fs.readdirSync(tmpUserData);
        const hasChromiumArtifacts = entries.some(
          (name) => name !== 'sideflow-config.json'
        );
        if (!hasRealDist) return hasChromiumArtifacts;
        try {
          const parsed = JSON.parse(
            fs.readFileSync(storeFilePath, 'utf-8')
          ) as Record<string, unknown>;
          return (
            hasChromiumArtifacts &&
            parsed.__sideflow_store_v2_migrated === true
          );
        } catch {
          return false;
        }
      }, 20_000, 'Electron headless main.js userData initialization');

      expect(child.exitCode).toBeNull();
      expect(stderr).not.toMatch(/UnhandledPromiseRejection|SyntaxError|TypeError:/);

      const finalStore = JSON.parse(
        fs.readFileSync(storeFilePath, 'utf-8')
      ) as Record<string, unknown>;
      expect(finalStore.sideflow_theme_preset).toBe('light');
      expect(finalStore.sideflow_panel_width_percent).toBe(42);
      if (hasRealDist) {
        expect(finalStore.__sideflow_store_v2_migrated).toBe(true);
      }

      // Clean termination
      terminateElectronProcess(child);
      await waitForCondition(
        () => child.exitCode !== null,
        5000,
        'Electron main.js clean termination'
      );
      expect(child.exitCode).not.toBeNull();
    } finally {
      terminateElectronProcess(child);
      spawnedElectronChildren.delete(child);
    }
  }, 45_000);

  it('verifies contextBridge API isolation on edge-tab.html vs main renderer and live edge-tab-update theme/edge/dictation DOM + computed CSS in real Chromium', async () => {
    const tmpHarnessUserData = fs.mkdtempSync(
      path.join(os.tmpdir(), 'sideflow-electron-harness-')
    );
    tempDirsToClean.push(tmpHarnessUserData);

    const rendererHtmlPath = path.join(tmpHarnessUserData, 'renderer.html');
    fs.writeFileSync(
      rendererHtmlPath,
      '<!doctype html><html><body><main id="main-app">Renderer</main></body></html>',
      'utf-8'
    );

    const harnessScriptPath = path.join(
      tmpHarnessUserData,
      'preload-edge-harness.cjs'
    );
    const preloadJsPath = path.join(tmpDistElectron, 'preload.js');
    const edgeTabHtmlPath = path.join(tmpElectronAssetsDir, 'edge-tab.html');

    const harnessSource = `
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

const USER_DATA_DIR = ${JSON.stringify(tmpHarnessUserData)};
const PRELOAD_PATH = ${JSON.stringify(preloadJsPath)};
const EDGE_TAB_HTML = ${JSON.stringify(edgeTabHtmlPath)};
const RENDERER_HTML = ${JSON.stringify(rendererHtmlPath)};

app.setPath('userData', USER_DATA_DIR);

app.whenReady().then(async () => {
  try {
    const clickedDisplayIds = [];
    ipcMain.on('store-get-all-sync', (event) => {
      event.returnValue = {
        sideflow_theme_preset: 'high-contrast',
        sideflow_panel_width_percent: 45,
      };
    });
    ipcMain.on('edge-tab-clicked', (_event, displayId) => {
      clickedDisplayIds.push(displayId);
    });

    const mainWin = new BrowserWindow({
      width: 400,
      height: 300,
      show: false,
      webPreferences: {
        preload: PRELOAD_PATH,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    const edgeWin = new BrowserWindow({
      width: 40,
      height: 96,
      show: false,
      webPreferences: {
        preload: PRELOAD_PATH,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    await mainWin.loadFile(RENDERER_HTML);
    await edgeWin.loadFile(EDGE_TAB_HTML, {
      query: {
        displayId: '1',
        edge: 'right',
        dictating: '0',
        shortcut: 'Alt + Space',
        displayName: 'Monitor 1',
        openElsewhere: '0',
        theme: 'dark',
      },
    });

    const mainBridgeCheck = await mainWin.webContents.executeJavaScript(\`
      (() => {
        const api = window.sideflow || {};
        const keys = Object.keys(api).sort();
        const snap = typeof api.getInitialStoreSnapshot === 'function' ? api.getInitialStoreSnapshot() : null;
        return {
          keys,
          isElectron: api.isElectron === true,
          hasStoreSet: typeof api.storeSet === 'function',
          hasLaunchNativeApp: typeof api.launchNativeApp === 'function',
          hasSetEdgeHandleState: typeof api.setEdgeHandleState === 'function',
          hasTranscribeAudioLocal: typeof api.transcribeAudioLocal === 'function',
          snapshotTheme: snap ? snap.sideflow_theme_preset : null,
          snapshotWidth: snap ? snap.sideflow_panel_width_percent : null,
        };
      })()
    \`);

    const edgeBridgeKeys = await edgeWin.webContents.executeJavaScript(\`
      Object.keys(window.sideflow || {}).sort()
    \`);

    const readEdgeDom = async () => edgeWin.webContents.executeJavaScript(\`
      (() => {
        const btn = document.getElementById('companion-edge-tab');
        const wrap = document.getElementById('wrap');
        const chevronPath = document.getElementById('chevron-path');
        const style = btn ? getComputedStyle(btn) : null;
        return {
          dataTheme: document.documentElement.getAttribute('data-theme'),
          wrapClass: wrap ? wrap.className : '',
          btnClass: btn ? btn.className : '',
          ariaLabel: btn ? btn.getAttribute('aria-label') : '',
          title: btn ? btn.getAttribute('title') : '',
          chevronD: chevronPath ? chevronPath.getAttribute('d') : '',
          bg: style ? style.backgroundColor : '',
          color: style ? style.color : '',
          borderTopColor: style ? style.borderTopColor : '',
          borderTopWidth: style ? style.borderTopWidth : '',
        };
      })()
    \`);

    const initialDark = await readEdgeDom();

    const sendEdgeUpdate = async (payload) => {
      edgeWin.webContents.send('edge-tab-update', payload);
      await new Promise((r) => setTimeout(r, 60));
      return readEdgeDom();
    };

    const lightDictatingLeft = await sendEdgeUpdate({
      displayId: 1,
      edge: 'left',
      isDictating: true,
      shortcutLabel: 'Ctrl + Shift + Space',
      displayName: 'Monitor 2',
      isOpenElsewhere: true,
      theme: 'light',
    });

    const lightIdle = await sendEdgeUpdate({
      isDictating: false,
      theme: 'light',
    });

    const highContrastIdle = await sendEdgeUpdate({
      isDictating: false,
      theme: 'high-contrast',
    });

    const darkIdle = await sendEdgeUpdate({
      isDictating: false,
      theme: 'dark',
    });

    await edgeWin.webContents.executeJavaScript(\`
      document.getElementById('companion-edge-tab').click();
    \`);
    await new Promise((r) => setTimeout(r, 60));

    process.stdout.write(
      'E2E_HARNESS_RESULT:' +
        JSON.stringify({
          mainBridgeCheck,
          edgeBridgeKeys,
          initialDark,
          lightDictatingLeft,
          lightIdle,
          highContrastIdle,
          darkIdle,
          clickedDisplayIds,
        }) +
        '\\n'
    );
    app.quit();
  } catch (err) {
    process.stderr.write('HARNESS_ERROR:' + (err && err.stack ? err.stack : String(err)) + '\\n');
    app.exit(1);
  }
});
`;
    fs.writeFileSync(harnessScriptPath, harnessSource, 'utf-8');

    const child = spawn(electronBinary, [harnessScriptPath], {
      cwd: tmpBuildRoot,
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: buildSanitizedElectronEnv({
        SIDEFLOW_USER_DATA_DIR: tmpHarnessUserData,
      }),
    });
    spawnedElectronChildren.add(child);

    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf-8');
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf-8');
    });

    const exitCode = await new Promise<number | null>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(
          new Error(
            `Timed out waiting for preload/edge-tab Electron harness; stdout=${stdout}; stderr=${stderr}`
          )
        );
      }, 25_000);
      child.once('exit', (code) => {
        clearTimeout(timer);
        resolve(code);
      });
    });

    expect(exitCode, `stderr=${stderr}`).toBe(0);
    const resultLine = stdout
      .split(/\r?\n/)
      .find((line) => line.startsWith('E2E_HARNESS_RESULT:'));
    expect(resultLine, `stdout=${stdout}; stderr=${stderr}`).toBeDefined();

    const result = JSON.parse(
      resultLine!.slice('E2E_HARNESS_RESULT:'.length)
    ) as {
      mainBridgeCheck: {
        keys: string[];
        isElectron: boolean;
        hasStoreSet: boolean;
        hasLaunchNativeApp: boolean;
        hasSetEdgeHandleState: boolean;
        hasTranscribeAudioLocal: boolean;
        snapshotTheme: string | null;
        snapshotWidth: number | null;
      };
      edgeBridgeKeys: string[];
      initialDark: Record<string, string>;
      lightDictatingLeft: Record<string, string>;
      lightIdle: Record<string, string>;
      highContrastIdle: Record<string, string>;
      darkIdle: Record<string, string>;
      clickedDisplayIds: number[];
    };

    // Companion edge-tab.html receives ONLY the restricted 5-key bridge
    expect(result.edgeBridgeKeys).toEqual([
      'clickEdgeTab',
      'isElectron',
      'onEdgeTabUpdate',
      'prepareEdgeTabClick',
      'setCompanionIgnoreMouse',
    ]);

    // Main renderer receives full SideFlowElectronAPI
    expect(result.mainBridgeCheck).toMatchObject({
      isElectron: true,
      hasStoreSet: true,
      hasLaunchNativeApp: true,
      hasSetEdgeHandleState: true,
      hasTranscribeAudioLocal: true,
      snapshotTheme: 'high-contrast',
      snapshotWidth: 45,
    });
    expect(result.mainBridgeCheck.keys).toContain('cancelUpdateDownload');
    expect(result.mainBridgeCheck.keys).toContain('onClipboardImageCaptured');
    expect(result.mainBridgeCheck.keys.length).toBeGreaterThan(25);

    // Initial dark right-edge state
    expect(result.initialDark).toMatchObject({
      dataTheme: 'dark',
      wrapClass: 'edge-wrap edge-right',
      btnClass: 'edge-btn',
      ariaLabel: 'Open SideFlow Panel — Monitor 1 (Alt + Space)',
      chevronD: 'm15 18-6-6 6-6',
      color: 'rgb(248, 250, 252)',
      borderTopColor: 'rgb(129, 140, 248)',
    });

    // Live edge-tab-update -> Light + Left + Dictating + openElsewhere
    expect(result.lightDictatingLeft).toMatchObject({
      dataTheme: 'light',
      wrapClass: 'edge-wrap edge-left',
      btnClass: 'edge-btn dictating',
      chevronD: 'm9 18 6-6-6-6',
      ariaLabel:
        'Voice Dictation Active — Move SideFlow Here — Monitor 2 (Ctrl + Shift + Space)',
      bg: 'rgb(190, 18, 60)',
      color: 'rgb(255, 255, 255)',
    });

    // Light resting colors
    expect(result.lightIdle).toMatchObject({
      dataTheme: 'light',
      btnClass: 'edge-btn',
      color: 'rgb(30, 41, 59)',
      borderTopColor: 'rgb(67, 56, 202)',
    });

    // High-Contrast resting colors & 2px border
    expect(result.highContrastIdle).toMatchObject({
      dataTheme: 'high-contrast',
      btnClass: 'edge-btn',
      bg: 'rgb(10, 10, 15)',
      color: 'rgb(248, 250, 252)',
      borderTopColor: 'rgb(248, 250, 252)',
      borderTopWidth: '2px',
    });

    // Dark resting colors restored
    expect(result.darkIdle).toMatchObject({
      dataTheme: 'dark',
      btnClass: 'edge-btn',
      color: 'rgb(248, 250, 252)',
      borderTopColor: 'rgb(129, 140, 248)',
    });

    // Real DOM click routed over IPC
    expect(result.clickedDisplayIds).toEqual([1]);

    // Verify edge-tab.html @media (forced-colors: active) covers :active and .dictating:active with :root[data-theme] specificity
    const edgeHtmlSource = fs
      .readFileSync(path.join(REPO_ROOT, 'electron', 'edge-tab.html'), 'utf-8')
      .replace(/\r\n/g, '\n');
    const forcedColorsMatch = edgeHtmlSource.match(
      /@media\s*\(forced-colors:\s*active\)\s*\{([\s\S]*)\}\s*<\/style>/
    );
    expect(forcedColorsMatch).not.toBeNull();
    const forcedColorsBlock = forcedColorsMatch![1];
    expect(forcedColorsBlock).toContain(':root[data-theme] .edge-btn:active');
    expect(forcedColorsBlock).toContain(
      ':root[data-theme] .edge-btn.dictating:active'
    );
    expect(forcedColorsBlock).toContain(':root[data-theme] .edge-btn:hover');
    expect(forcedColorsBlock).toContain(
      ':root[data-theme] .edge-btn.dictating:hover'
    );
    expect(edgeHtmlSource).toMatch(
      /@media\s*\(pointer:\s*coarse\)\s*\{[\s\S]*?\.edge-btn\s*\{[\s\S]*?min-width:\s*44px;[\s\S]*?min-height:\s*44px;/
    );
  }, 40_000);

  it('exercises compiled Electron StoreEngine (atomic write, corrupt recovery, theme/width snapshot restore), live FS FolderWatcherManager, iconCache, clipboardImage, updateVerifier & ipcContract normalization', async () => {
    const modDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'sideflow-electron-mods-')
    );
    tempDirsToClean.push(modDir);

    const { StoreEngine } = requireFromHere(
      path.join(tmpDistElectron, 'storeEngine.js')
    ) as typeof import('../../../electron/storeEngine');
    const { FolderWatcherManager } = requireFromHere(
      path.join(tmpDistElectron, 'folderWatcher.js')
    ) as typeof import('../../../electron/folderWatcher');
    const {
      cacheRasterIconDataUrl,
      resolveCachedIconFilePath,
      migrateDrawerIconsInStore,
    } = requireFromHere(
      path.join(tmpDistElectron, 'iconCache.js')
    ) as typeof import('../../../electron/iconCache');
    const {
      decodePngDataUrl,
      computeBitmapSampleSignature,
      writePngDataUrlToClipboard,
    } = requireFromHere(
      path.join(tmpDistElectron, 'clipboardImage.js')
    ) as typeof import('../../../electron/clipboardImage');
    const {
      computeSha512Base64,
      splitCliArgs: splitElectronCliArgs,
      verifyReleaseManifest,
    } = requireFromHere(
      path.join(tmpDistElectron, 'updateVerifier.js')
    ) as typeof import('../../../electron/updateVerifier');

    // 1. StoreEngine: atomic write, corrupt recovery, snapshot create/restore + theme & 15%-90% width bounds
    const storePath = path.join(modDir, 'sideflow-config.json');
    const backupsDir = path.join(modDir, 'backups');
    const engine = new StoreEngine({
      storePath,
      backupsDir,
      isPackaged: false,
      debounceMs: 25,
      backupIntervalMs: 0,
    });

    engine.write('sideflow_theme_preset', 'high-contrast');
    engine.write('sideflow_panel_width_percent', 60);
    await engine.persistAsync();

    const snap = engine.writeBackupSnapshotSync(engine.read(), 'manual');
    expect(snap).not.toBeNull();

    // Corrupt primary store file on disk -> fresh StoreEngine recovers from backup
    fs.writeFileSync(storePath, '{corrupted-json!!!', 'utf-8');
    const recoveredEngine = new StoreEngine({
      storePath,
      backupsDir,
      isPackaged: false,
    });
    const recoveredData = recoveredEngine.read();
    expect(recoveredData.sideflow_theme_preset).toBe('high-contrast');
    expect(recoveredEngine.getLastRecoveredFromBackup()).toBe(snap!.fileName);

    // Mutate and restore snapshot
    recoveredEngine.write('sideflow_theme_preset', 'light');
    recoveredEngine.flushSync();
    const restoreRes = recoveredEngine.restoreBackupSync(snap!.fileName);
    expect(restoreRes.success).toBe(true);
    expect(restoreRes.store?.sideflow_theme_preset).toBe('high-contrast');

    // Snapshot omitting optional runtime-global keys clears them from restored store & main.ts resets globals to defaults
    const minimalSnap = recoveredEngine.writeBackupSnapshotSync(
      { sideflow_notes: [{ id: 'n-min', title: 'Minimal', body: 'Clean' }] },
      'manual'
    );
    expect(minimalSnap).not.toBeNull();
    recoveredEngine.write('sideflow_theme_preset', 'light');
    recoveredEngine.write('sideflow_panel_width_percent', 72);
    recoveredEngine.write('sideflow_panel_edge', 'left');
    recoveredEngine.write('sideflow_edge_handle', false);
    recoveredEngine.write('sideflow_monitor_settings', { mode: 'all' });
    recoveredEngine.flushSync();

    const minimalRestore = recoveredEngine.restoreBackupSync(
      minimalSnap!.fileName
    );
    expect(minimalRestore.success).toBe(true);
    expect(minimalRestore.store?.sideflow_theme_preset).toBeUndefined();
    expect(minimalRestore.store?.sideflow_panel_width_percent).toBeUndefined();
    expect(minimalRestore.store?.sideflow_panel_edge).toBeUndefined();
    expect(minimalRestore.store?.sideflow_edge_handle).toBeUndefined();
    expect(minimalRestore.store?.sideflow_monitor_settings).toBeUndefined();

    const mainTsSource = fs
      .readFileSync(path.join(REPO_ROOT, 'electron', 'main.ts'), 'utf-8')
      .replace(/\r\n/g, '\n');
    const restoreHandlerMatch = mainTsSource.match(
      /ipcMain\.handle\(\s*'restore-store-backup'[\s\S]*?return res;\s*\}\s*\);/
    );
    expect(restoreHandlerMatch).not.toBeNull();
    const restoreHandlerBody = restoreHandlerMatch![0];
    expect(restoreHandlerBody).toMatch(
      /showEdgeHandleState\s*=\s*typeof restored\.sideflow_edge_handle === 'boolean'\s*\?\s*restored\.sideflow_edge_handle\s*:\s*true;/
    );
    expect(restoreHandlerBody).toMatch(
      /themePresetState\s*=\s*sanitizeThemePreset\(restored\.sideflow_theme_preset\);/
    );
    expect(restoreHandlerBody).toMatch(
      /currentPanelEdge\s*=\s*restored\.sideflow_panel_edge === 'left' \|\|\s*restored\.sideflow_panel_edge === 'right'\s*\?\s*restored\.sideflow_panel_edge\s*:\s*'right';/
    );
    expect(restoreHandlerBody).toMatch(
      /currentPanelWidthPercent\s*=\s*clampPanelWidthPercent\(\s*restored\.sideflow_panel_width_percent\s*\);/
    );
    expect(restoreHandlerBody).toMatch(
      /monitorSettings\s*=\s*sanitizeMainMonitorSettings\(\s*restored\.sideflow_monitor_settings\s*\);/
    );

    // Width clamping boundaries (15% - 90%) & backup normalization
    expect(clampPanelWidthPercent(5)).toBe(MIN_PANEL_WIDTH_PERCENT);
    expect(clampPanelWidthPercent(15)).toBe(15);
    expect(clampPanelWidthPercent(90)).toBe(90);
    expect(clampPanelWidthPercent(140)).toBe(MAX_PANEL_WIDTH_PERCENT);

    const normalizedBackup = normalizeWorkspaceBackupPayload({
      sideflow_theme_preset: 'high-contrast',
      sideflow_panel_width_percent: 140,
    });
    expect(normalizedBackup.themePreset).toBe('high-contrast');
    expect(normalizedBackup.panelWidthPercent).toBe(90);

    // 2. FolderWatcherManager: real filesystem create/rename debounce & UNC rejection
    const watchDir = path.join(modDir, 'watched-folder');
    fs.mkdirSync(watchDir, { recursive: true });
    const changedPaths: string[] = [];
    const watcherMgr = new FolderWatcherManager({
      debounceMs: 120,
      onFolderChanged: (folderPath) => {
        changedPaths.push(folderPath);
      },
    });
    try {
      expect(
        watcherMgr.setWatchedPaths(['\\\\evil-server\\share', '//10.0.0.1/c$'])
      ).toBe(0);
      expect(watcherMgr.setWatchedPaths([watchDir])).toBe(1);

      const fileA = path.join(watchDir, 'tool-a.txt');
      const fileB = path.join(watchDir, 'tool-b.txt');
      fs.writeFileSync(fileA, 'hello', 'utf-8');
      fs.renameSync(fileA, fileB);

      await waitForCondition(
        () => changedPaths.length >= 1,
        5000,
        'live fs.watch debounced FolderWatcherManager notification'
      );
      expect(changedPaths.length).toBeGreaterThanOrEqual(1);
      expect(path.resolve(changedPaths[0]).toLowerCase()).toBe(
        path.resolve(watchDir).toLowerCase()
      );
    } finally {
      watcherMgr.dispose();
    }
    expect(watcherMgr.getWatchedCount()).toBe(0);

    // 3. iconCache: disk caching + protocol resolution + drawer migration
    const iconCacheDir = path.join(modDir, 'icon-cache');
    const iconUrl = cacheRasterIconDataUrl(iconCacheDir, VALID_PNG_DATA_URL);
    expect(iconUrl).toMatch(/^sideflow-icon:\/\/cache\/[a-f0-9]{40}\.png$/);
    expect(resolveCachedIconFilePath(iconCacheDir, iconUrl!)).not.toBeNull();
    expect(
      resolveCachedIconFilePath(
        iconCacheDir,
        'sideflow-icon://cache/../../sideflow-config.json'
      )
    ).toBeNull();

    const drawerStore: Record<string, unknown> = {
      sideflow_drawers: [
        {
          id: 'd1',
          title: 'Work',
          collapsed: false,
          apps: [
            {
              id: 'a1',
              name: 'App',
              cmd: 'C:\\Tools\\app.exe',
              icon: 'terminal',
              color: 'indigo',
              customIconUrl: VALID_PNG_DATA_URL,
            },
          ],
        },
      ],
    };
    expect(migrateDrawerIconsInStore(drawerStore, iconCacheDir)).toBe(true);

    // 4. clipboardImage: PNG magic bytes & dimensions signature verification
    const decodedPng = decodePngDataUrl(VALID_PNG_DATA_URL);
    expect(decodedPng).not.toBeNull();
    expect(decodedPng!.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    );
    expect(decodePngDataUrl('data:image/png;base64,bm90LXBuZw==')).toBeNull();

    const fakeImg = {
      isEmpty: () => false,
      getSize: () => ({ width: 2, height: 2 }),
      toBitmap: () => Buffer.alloc(2 * 2 * 4, 42),
    };
    let storedImg: typeof fakeImg | null = null;
    const clipSig = computeBitmapSampleSignature(fakeImg);
    expect(clipSig).toMatchObject({ width: 2, height: 2 });
    const wrotePng = await writePngDataUrlToClipboard(VALID_PNG_DATA_URL, {
      nativeImage: {
        createFromBuffer: () => fakeImg,
        createFromDataURL: () => fakeImg,
      },
      clipboard: {
        writeImage: (img) => {
          storedImg = img as typeof fakeImg;
        },
        readImage: () =>
          storedImg ?? {
            isEmpty: () => true,
            getSize: () => ({ width: 0, height: 0 }),
            toBitmap: () => Buffer.alloc(0),
          },
      },
      platform: 'linux',
    });
    expect(wrotePng).toBe(true);

    // 5. updateVerifier: Ed25519 manifest signature verification
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const fakeExeDigest = computeSha512Base64(Buffer.from('SideFlow-Setup-binary'));
    const ymlText = [
      'version: 1.10.0',
      'files:',
      '  - url: SideFlow-Setup-1.10.0.exe',
      `    sha512: ${fakeExeDigest}`,
      '    size: 123456',
    ].join('\n');
    const validSig = crypto
      .sign(null, Buffer.from(ymlText, 'utf-8'), privateKey)
      .toString('base64');

    const verified = verifyReleaseManifest({
      ymlText,
      expectedFileName: 'SideFlow-Setup-1.10.0.exe',
      signatureBase64: validSig,
      publicKeyPem: pubPem,
      requireSignature: true,
    });
    expect(verified).toMatchObject({
      valid: true,
      version: '1.10.0',
      fileName: 'SideFlow-Setup-1.10.0.exe',
      sha512Base64: fakeExeDigest,
      signatureVerified: true,
    });

    const tampered = verifyReleaseManifest({
      ymlText: ymlText.replace('1.10.0', '9.9.9'),
      signatureBase64: validSig,
      publicKeyPem: pubPem,
      requireSignature: true,
    });
    expect(tampered.valid).toBe(false);
    expect(tampered.signatureVerified).toBe(false);

    // 6. Compile-time & runtime contract sanity check for ThemePreset & SideFlowElectronAPI
    const presets: ThemePreset[] = ['dark', 'light', 'high-contrast'];
    expect(presets).toHaveLength(3);
    const contractApiShape: Pick<
      SideFlowElectronAPI,
      | 'isElectron'
      | 'setEdgeHandleState'
      | 'onEdgeTabUpdate'
      | 'cancelUpdateDownload'
      | 'onClipboardImageCaptured'
    > | null = null;
    expect(contractApiShape).toBeNull();

    // 7. Unified splitCliArgs parity ("" / \" / '...' / \')
    const cliSamples = [
      '--processStart "Discord.exe" --flag',
      '--msg "hello ""world"" and \\"quoted\\""',
      "--single 'C:\\Program Files\\My App' --escaped 'it\\'s ok'",
      '  --plain   value\r\n\0  ',
    ];
    for (const sample of cliSamples) {
      expect(splitElectronCliArgs(sample)).toEqual(splitRendererCliArgs(sample));
    }

    // 8. Milestone 1 main.ts backend contracts (retract delay, read-directory-items error, app hotkeys, updater cancel/offline, .bat cmd.exe, vocabulary, PNG clipboard)
    expect(mainTsSource).toContain('RETRACT_HIDE_DELAY_MS = 400');
    expect(mainTsSource).toContain('PORTABLE_EXECUTABLE_FILE');
    expect(mainTsSource).toContain('VALID_APP_ACCELERATOR_RE');
    expect(mainTsSource).toContain('skippedConflicts');
    expect(mainTsSource).toContain("ipcMain.handle('cancel-update-download'");
    expect(mainTsSource).toContain('updateDownloadCancelled = true');
    expect(mainTsSource).toContain('updateDownloadCancelled = false');
    expect(mainTsSource).toContain('Update checks paused (Strict Offline Mode)');
    expect(mainTsSource).toContain("if (updateState.status === 'checking')");
    const installUpdateHandlerMatch = mainTsSource.match(
      /ipcMain\.handle\('install-update-now'[\s\S]*?ipcMain\.handle\('spellcheck-add-word'/
    );
    expect(installUpdateHandlerMatch).not.toBeNull();
    const installUpdateBody = installUpdateHandlerMatch![0];
    expect(installUpdateBody).toContain('updateDownloadCancelled ||');
    expect(installUpdateBody).toContain("err.name === 'CancellationError'");
    expect(installUpdateBody).toContain(
      "(updateState.status === 'error' && updateState.error)"
    );
    expect(installUpdateBody).not.toMatch(
      /isCancelled\s*=[\s\S]*?updateState\.status\s*!==\s*'downloading'/
    );
    expect(mainTsSource).toContain("resolveWinSystem32Binary('cmd.exe')");
    expect(mainTsSource).toContain("'/c', resolvedPath, ...safeArgs");
    expect(mainTsSource).toContain('expandWindowsEnvVars');
    expect(mainTsSource).toContain('vocabulary: safeVocabulary');
    expect(mainTsSource).toContain("mainWindow.webContents.send('clipboard-image-captured'");
    expect(mainTsSource).toMatch(
      /ipcMain\.handle\('read-directory-items'[\s\S]*?throw new Error\('Blocked unsafe UNC network path'\)/
    );
  });
});

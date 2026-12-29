import React, { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Cpu,
  Code,
  Download,
  Upload,
  RotateCcw,
  Maximize2,
  Monitor,
  RefreshCw,
  CheckCircle2,
  Sparkles,
  AlertTriangle,
  ShieldCheck,
  Activity,
  FolderOpen,
  History,
  Mic,
  WifiOff,
  Clipboard,
  Trash2,
  X,
  Copy,
} from 'lucide-react';
import {
  AppUpdateState,
  ClipboardHistorySettings,
  DockHoverEffect,
  DockIconSize,
  MonitorDisplayInfo,
  MonitorMode,
  MonitorSettings,
  PanelEdge,
  ShortcutConfig,
  StoreBackupSnapshot,
  ThemePreset,
  WorkspaceDiagnosticsReport,
} from '../../types/sideflow';
import {
  APP_VERSION,
  defaultMonitorSettings,
  defaultShortcut,
  DEFAULT_PANEL_WIDTH_PERCENT,
  MIN_PANEL_WIDTH_PERCENT,
  MAX_PANEL_WIDTH_PERCENT,
  PANEL_WIDTH_PRESETS,
  clampPanelWidthPercent,
  resolveEffectiveEdge,
  resolveEnabledDisplays,
  sanitizeMonitorSettings,
  simulatedDisplays,
} from '../../utils/defaults';
import { replaceSharedStoreSnapshot } from '../../hooks/useLocalStorage';
import { MAX_BACKUP_FILE_BYTES } from '../../utils/workspaceBackup';
import {
  DEFAULT_THEME_PRESET,
  THEME_PRESETS,
  sanitizeThemePreset,
} from '../../utils/themeTokens';
import { DEFAULT_CLIPBOARD_HISTORY_SETTINGS } from '../../utils/clipboardHistory';
import { getPrimaryModLabel } from '../../utils/lazyWithPreload';
import { Modal } from '../Modal';

type SettingsCategory = 'all' | 'shortcuts' | 'monitors' | 'dock' | 'system';

const MONITOR_MODE_OPTIONS = [
  { id: 'primary', label: 'Primary Only' },
  { id: 'single', label: 'Single Monitor' },
  { id: 'all', label: 'All Monitors' },
  { id: 'custom', label: 'Selected Monitors' },
] as const;

const PILL_SWITCH_TRACK_CLASS =
  "sf-pill-switch-track relative inline-flex h-5 w-9 shrink-0 items-center rounded-full bg-slate-800 border border-slate-500/80 transition-colors peer-checked:bg-indigo-600 peer-checked:border-indigo-500 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:[outline-color:var(--sf-focus-ring)] peer-disabled:opacity-45 after:content-[''] after:h-3.5 after:w-3.5 after:translate-x-0.5 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4";

interface SettingsViewProps {
  shortcut: ShortcutConfig;
  isRecordingHotkey: boolean;
  onStartRecordingHotkey: () => void;
  onCancelRecordingHotkey?: () => void;
  onResetHotkey: () => void;
  isPinned: boolean;
  onTogglePin: (forcePin?: boolean) => void;
  showEdgeHandle: boolean;
  onToggleEdgeHandle: (show: boolean) => void;
  openAtLogin?: boolean;
  onToggleOpenAtLogin?: (enabled: boolean) => void;
  updateState?: AppUpdateState;
  onCheckForUpdates?: () => void;
  onCancelUpdateDownload?: () => void;
  onInstallUpdate?: () => void;
  panelEdge?: PanelEdge;
  onChangePanelEdge?: (edge: PanelEdge) => void;
  panelWidthPercent?: number;
  onChangePanelWidthPercent?: (percent: number) => void;
  displays?: MonitorDisplayInfo[];
  activeDisplayId?: number;
  monitorSettings?: MonitorSettings;
  onChangeMonitorSettings?: (
    next: MonitorSettings,
    toastTitle?: string,
    toastSub?: string
  ) => void;
  onActivateDisplay?: (displayId: number) => void;
  onRefreshDisplays?: () => void;
  dockEffect?: DockHoverEffect;
  onChangeDockEffect?: (effect: DockHoverEffect) => void;
  dockIconSize?: DockIconSize;
  onChangeDockIconSize?: (size: DockIconSize) => void;
  isDockLocked?: boolean;
  onToggleDockLock?: (locked: boolean) => void;
  themePreset?: ThemePreset;
  onChangeThemePreset?: (preset: ThemePreset) => void;
  isElectron?: boolean;
  countsSummary?: {
    drawers: number;
    apps: number;
    diagrams: number;
    notes: number;
  };
  onOpenElectronModal: () => void;
  onOpenOnboardingWizard?: () => void;
  strictOfflineMode?: boolean;
  onToggleStrictOfflineMode?: (enabled: boolean) => void;
  isDictating?: boolean;
  onRepairShortcutConflict?: (fallbackShortcut: ShortcutConfig) => void;
  onExportBackup?: () => void;
  onImportBackup?: (
    rawJson: string
  ) =>
    | void
    | {
        success: boolean;
        error?: string;
        skippedUnsafeCommands?: number;
      };
  onResetAllData?: () => void;
  onApplyRestoredStoreSnapshot?: (store: Record<string, unknown>) => void;
  clipboardSettings?: ClipboardHistorySettings;
  clipboardEntryCount?: number;
  clipboardUnpinnedCount?: number;
  onChangeClipboardSettings?: (next: ClipboardHistorySettings) => void;
  onClearUnpinnedClipboardHistory?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  shortcut,
  isRecordingHotkey,
  onStartRecordingHotkey,
  onCancelRecordingHotkey,
  onResetHotkey,
  isPinned,
  onTogglePin,
  showEdgeHandle,
  onToggleEdgeHandle,
  openAtLogin = true,
  onToggleOpenAtLogin,
  updateState,
  onCheckForUpdates,
  onCancelUpdateDownload,
  onInstallUpdate,
  panelEdge = 'right',
  onChangePanelEdge,
  panelWidthPercent = DEFAULT_PANEL_WIDTH_PERCENT,
  onChangePanelWidthPercent,
  displays = simulatedDisplays,
  activeDisplayId,
  monitorSettings = defaultMonitorSettings,
  onChangeMonitorSettings,
  onActivateDisplay,
  onRefreshDisplays,
  dockEffect = 'zoom',
  onChangeDockEffect,
  dockIconSize = 'normal',
  onChangeDockIconSize,
  isDockLocked = false,
  onToggleDockLock,
  themePreset = DEFAULT_THEME_PRESET,
  onChangeThemePreset,
  isElectron,
  countsSummary,
  onOpenElectronModal,
  onOpenOnboardingWizard,
  strictOfflineMode = false,
  onToggleStrictOfflineMode,
  isDictating = false,
  onRepairShortcutConflict,
  onExportBackup,
  onImportBackup,
  onResetAllData,
  onApplyRestoredStoreSnapshot,
  clipboardSettings = DEFAULT_CLIPBOARD_HISTORY_SETTINGS,
  clipboardEntryCount = 0,
  clipboardUnpinnedCount,
  onChangeClipboardSettings,
  onClearUnpinnedClipboardHistory,
}) => {
  const backupFileInputRef = useRef<HTMLInputElement>(null);
  const monitorRadioRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const themeRadioRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const cancelResetBtnRef = useRef<HTMLButtonElement>(null);
  const cancelRestoreSnapshotBtnRef = useRef<HTMLButtonElement>(null);
  const [activeCategory, setActiveCategory] = useState<SettingsCategory>('all');
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [pendingRestoreSnapshot, setPendingRestoreSnapshot] =
    useState<StoreBackupSnapshot | null>(null);
  const [copiedPsInstall, setCopiedPsInstall] = useState(false);
  const [copiedDiagnostics, setCopiedDiagnostics] = useState(false);
  const [widthDraft, setWidthDraft] = useState<string>(String(panelWidthPercent));
  const [snapshots, setSnapshots] = useState<StoreBackupSnapshot[]>([]);
  const [diagnostics, setDiagnostics] =
    useState<WorkspaceDiagnosticsReport | null>(null);
  const [isRunningDiagnostics, setIsRunningDiagnostics] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [backupImportError, setBackupImportError] = useState<string | null>(
    null
  );
  const psInstallCmd =
    'irm https://raw.githubusercontent.com/NeoShadow7366/SideFlow/master/install.ps1 | iex';

  useEffect(() => {
    setWidthDraft(String(panelWidthPercent));
  }, [panelWidthPercent]);

  useEffect(() => {
    let cancelled = false;
    if (window.sideflow?.listStoreBackups) {
      void window.sideflow
        .listStoreBackups()
        .then((res) => {
          if (!cancelled && Array.isArray(res?.backups)) {
            setSnapshots(res.backups);
          }
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, []);

  const handleRunDiagnostics = async () => {
    setIsRunningDiagnostics(true);
    try {
      if (window.sideflow?.runWorkspaceDiagnostics) {
        const report = await window.sideflow.runWorkspaceDiagnostics();
        setDiagnostics(report);
        if (window.sideflow?.listStoreBackups) {
          const b = await window.sideflow.listStoreBackups();
          if (Array.isArray(b?.backups)) {
            setSnapshots(b.backups);
          }
        }
      } else {
        let localBytes = 2048;
        try {
          localBytes = JSON.stringify(window.localStorage).length;
        } catch {
          // ignore
        }
        setDiagnostics({
          shortcutRegistered: true,
          currentAccelerator: (shortcut.label || defaultShortcut.label).replace(
            /\s+/g,
            ''
          ),
          storeHealthy: true,
          storeSizeBytes: localBytes,
          storePath: 'browser://localStorage/sideflow_*',
          backupCount: snapshots.length,
          strictOffline: strictOfflineMode,
          sttReady: true,
        });
      }
    } finally {
      setIsRunningDiagnostics(false);
    }
  };

  const handleCreateSnapshotNow = async () => {
    if (window.sideflow?.createStoreBackupNow) {
      const res = await window.sideflow.createStoreBackupNow();
      if (Array.isArray(res?.backups)) {
        setSnapshots(res.backups);
      }
      if (res?.created) {
        setStatusFeedback(`Saved snapshot: ${res.created.fileName}`);
      }
      return;
    }
    const now = new Date();
    const fallbackName = `sideflow-backup-${now.getFullYear()}-${String(
      now.getMonth() + 1
    ).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}.json`;
    const simulatedSnap: StoreBackupSnapshot = {
      fileName: fallbackName,
      filePath: `web-preview://${fallbackName}`,
      createdAt: Date.now(),
      sizeBytes: 4096,
    };
    setSnapshots((prev) => [
      simulatedSnap,
      ...prev.filter((s) => s.fileName !== fallbackName),
    ]);
    setStatusFeedback(
      `Web Preview only (rolling disk snapshots require Desktop App): ${fallbackName}`
    );
  };

  const handleRestoreSnapshot = async (fileName: string) => {
    if (window.sideflow?.restoreStoreBackup) {
      const res = await window.sideflow.restoreStoreBackup(fileName);
      if (res?.success && res.store) {
        replaceSharedStoreSnapshot(res.store);
        if (onApplyRestoredStoreSnapshot) {
          onApplyRestoredStoreSnapshot(res.store);
        } else if (onImportBackup) {
          onImportBackup(JSON.stringify(res.store));
        }
        setStatusFeedback(`Restored workspace from ${fileName}`);
      } else if (res?.success) {
        setStatusFeedback(`Restored ${fileName} (reload to apply)`);
      } else {
        setStatusFeedback(res?.error || 'Could not restore snapshot');
      }
    } else {
      setStatusFeedback(
        `Web Preview only — disk snapshot restore requires the Desktop App (${fileName})`
      );
    }
  };

  const handleCopyTextWithFallback = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
      const temp = document.createElement('textarea');
      temp.value = text;
      temp.setAttribute('readonly', '');
      temp.style.position = 'fixed';
      temp.style.opacity = '0';
      document.body.appendChild(temp);
      temp.select();
      const copied = document.execCommand('copy');
      temp.remove();
      return copied;
    } catch {
      return false;
    }
  };

  const handleConfirmRestoreSnapshot = async (fileName: string) => {
    setPendingRestoreSnapshot(null);
    if (window.sideflow?.createStoreBackupNow) {
      try {
        const preBackup = await window.sideflow.createStoreBackupNow();
        if (Array.isArray(preBackup?.backups)) {
          setSnapshots(preBackup.backups);
        }
      } catch {
        // Proceed with restore even if pre-restore backup fails
      }
    }
    await handleRestoreSnapshot(fileName);
  };

  const handleOpenDataFolder = async () => {
    if (window.sideflow?.openUserDataFolder) {
      const res = await window.sideflow.openUserDataFolder();
      if (res?.path) {
        setStatusFeedback(`Opened ${res.path}`);
      }
    } else {
      setStatusFeedback('Local data folder is available in the Desktop App');
    }
  };

  const runningInElectron = isElectron ?? Boolean(window.sideflow?.isElectron);
  const showSection = (cat: Exclude<SettingsCategory, 'all'>) =>
    activeCategory === 'all' || activeCategory === cat;
  const safeMonitorSettings = sanitizeMonitorSettings(monitorSettings);
  const safeDisplays = displays.length > 0 ? displays : simulatedDisplays;
  const enabledDisplays = resolveEnabledDisplays(
    safeDisplays,
    safeMonitorSettings
  );
  const enabledDisplayIds = new Set(enabledDisplays.map((d) => d.id));
  const resolvedActiveDisplayId =
    activeDisplayId ?? enabledDisplays[0]?.id ?? safeDisplays[0]?.id;
  const hasEdgeOverrides =
    Object.keys(safeMonitorSettings.edgeOverrides ?? {}).length > 0;

  const activeModeBadgeText = (() => {
    switch (safeMonitorSettings.mode) {
      case 'primary':
        return 'Primary Only';
      case 'single': {
        const chosen = safeDisplays.find(
          (d) => d.id === safeMonitorSettings.targetDisplayId
        );
        return chosen ? `Monitor ${chosen.index}` : 'Single Monitor';
      }
      case 'all':
        return `All Monitors (${safeDisplays.length})`;
      case 'custom':
        return `${enabledDisplays.length} of ${safeDisplays.length} Active`;
      default:
        return 'Primary Only';
    }
  })();

  const handleSelectMonitorMode = (nextMode: MonitorMode) => {
    if (!onChangeMonitorSettings) return;
    if (nextMode === 'primary') {
      onChangeMonitorSettings(
        { ...safeMonitorSettings, mode: 'primary' },
        'Monitor Routing: Primary Only',
        'SideFlow stays on your primary OS display'
      );
      return;
    }
    if (nextMode === 'single') {
      const targetId =
        safeMonitorSettings.targetDisplayId ??
        resolvedActiveDisplayId ??
        (safeDisplays.find((d) => d.isPrimary) ?? safeDisplays[0]).id;
      const chosen = safeDisplays.find((d) => d.id === targetId);
      onChangeMonitorSettings(
        {
          ...safeMonitorSettings,
          mode: 'single',
          targetDisplayId: targetId,
        },
        `Pinned to Monitor ${chosen?.index ?? 1}`,
        chosen ? `${chosen.label} (${chosen.bounds.width}×${chosen.bounds.height})` : 'Dedicated single-screen mode'
      );
      return;
    }
    if (nextMode === 'all') {
      onChangeMonitorSettings(
        { ...safeMonitorSettings, mode: 'all' },
        `Enabled on All ${safeDisplays.length} Monitors`,
        'Opens on the screen under your mouse via shortcut or edge tab'
      );
      return;
    }
    // 'custom'
    const currentEnabled = safeMonitorSettings.enabledDisplayIds ?? [];
    const validIds = currentEnabled.filter((id) =>
      safeDisplays.some((d) => d.id === id)
    );
    const nextEnabledIds =
      validIds.length > 0 ? validIds : safeDisplays.map((d) => d.id);
    onChangeMonitorSettings(
      {
        ...safeMonitorSettings,
        mode: 'custom',
        enabledDisplayIds: nextEnabledIds,
      },
      'Custom Multi-Monitor Selection',
      `${nextEnabledIds.length} monitors enabled • Opens at mouse cursor`
    );
  };

  const handleSetDisplayEdgeOverride = (
    display: MonitorDisplayInfo,
    choice: 'default' | PanelEdge
  ) => {
    if (!onChangeMonitorSettings) return;
    const nextOverrides = { ...(safeMonitorSettings.edgeOverrides ?? {}) };
    if (choice === 'default') {
      delete nextOverrides[String(display.id)];
      onChangeMonitorSettings(
        { ...safeMonitorSettings, edgeOverrides: nextOverrides },
        `Monitor ${display.index}: Default Edge`,
        `Following global ${panelEdge === 'left' ? 'Left' : 'Right'} Edge setting`
      );
    } else {
      nextOverrides[String(display.id)] = choice;
      onChangeMonitorSettings(
        { ...safeMonitorSettings, edgeOverrides: nextOverrides },
        `Monitor ${display.index}: ${choice === 'left' ? 'Left' : 'Right'} Edge`,
        'Saved per-monitor bezel edge override'
      );
    }
  };

  const handleUseOuterBezels = () => {
    if (!onChangeMonitorSettings || safeDisplays.length < 2) return;
    const bezelPool =
      enabledDisplays.length >= 2 ? enabledDisplays : safeDisplays;
    const leftmost = bezelPool[0];
    const rightmost = bezelPool[bezelPool.length - 1];
    const nextOverrides: Record<string, PanelEdge> = {
      ...(safeMonitorSettings.edgeOverrides ?? {}),
      [String(leftmost.id)]: 'left',
      [String(rightmost.id)]: 'right',
    };
    onChangeMonitorSettings(
      { ...safeMonitorSettings, edgeOverrides: nextOverrides },
      'Applied Outer-Bezel Layout',
      `Monitor ${leftmost.index} → Left Edge • Monitor ${rightmost.index} → Right Edge`
    );
  };

  const handleImportFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || !onImportBackup) return;
    if (typeof file.size === 'number' && file.size > MAX_BACKUP_FILE_BYTES) {
      const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
      setBackupImportError(
        `Backup file is ${sizeMb} MB — maximum supported size is 25 MB`
      );
      return;
    }
    const applyImportedText = (text: string) => {
      const res = onImportBackup(text);
      if (res && res.success === false) {
        setBackupImportError(
          res.error || 'Could not parse SideFlow JSON configuration'
        );
      } else {
        setBackupImportError(null);
      }
    };
    try {
      if (typeof file.text === 'function') {
        const text = await file.text();
        applyImportedText(text);
      } else {
        const reader = new FileReader();
        reader.onload = () => {
          applyImportedText(String(reader.result || ''));
        };
        reader.onerror = () => {
          setBackupImportError('Could not read selected backup file');
        };
        reader.readAsText(file);
      }
    } catch {
      setBackupImportError('Could not read selected backup file');
    }
  };

  const unpinnedClipboardCount = clipboardUnpinnedCount ?? clipboardEntryCount;
  const parsedWidthDraft = Number(widthDraft);
  const isWidthDraftOutOfRange =
    widthDraft.trim() === '' ||
    !Number.isFinite(parsedWidthDraft) ||
    parsedWidthDraft < MIN_PANEL_WIDTH_PERCENT ||
    parsedWidthDraft > MAX_PANEL_WIDTH_PERCENT;

  const commitWidthDraft = () => {
    if (widthDraft.trim() === '' || !Number.isFinite(Number(widthDraft))) {
      setWidthDraft(String(panelWidthPercent));
      return;
    }
    const clamped = clampPanelWidthPercent(Number(widthDraft));
    setWidthDraft(String(clamped));
    if (clamped !== panelWidthPercent) {
      onChangePanelWidthPercent?.(clamped);
    }
  };

  return (
    <section
      id="tab-settings"
      aria-label="Shortcut & Tray Settings"
      style={{ scrollPaddingTop: '6rem' }}
      className="tab-content flex-1 overflow-y-auto p-4 space-y-4"
    >
      {/* Sticky Settings Category Filter Pills (De-bloats 1,600px vertical scroll while showing All by default) */}
      <div
        role="group"
        aria-label="Settings Categories"
        data-testid="settings-category-bar"
        className="sticky -top-4 -mx-4 px-4 py-2.5 z-20 bg-slate-900/95 backdrop-blur-md border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2"
      >
        <div className="flex-1 min-w-[120px] flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'shortcuts', label: 'Shortcuts & Tray' },
              { id: 'monitors', label: 'Monitors & Size' },
              { id: 'dock', label: 'Dock Style' },
              { id: 'system', label: 'Updates & Backup' },
            ] as const
          ).map((cat) => {
            const isActive = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                data-testid={`settings-cat-${cat.id}`}
                aria-pressed={isActive}
                onClick={() => setActiveCategory(cat.id)}
                className={`min-h-[28px] px-2.5 py-1 rounded-xl text-xs font-medium whitespace-nowrap transition border ${
                  isActive
                    ? 'bg-indigo-600 text-white border-indigo-400/60 shadow-sm'
                    : 'bg-slate-950/80 hover:bg-slate-800 text-slate-300 border-slate-500/80'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {activeCategory !== 'all' &&
          activeCategory !== 'shortcuts' &&
          onOpenOnboardingWizard && (
            <button
              type="button"
              data-testid="settings-persistent-setup-link"
              onClick={onOpenOnboardingWizard}
              className="min-h-[28px] px-2.5 py-1 rounded-xl bg-indigo-950/70 hover:bg-indigo-900/70 border border-indigo-500/40 text-xs font-medium text-indigo-200 hover:text-white flex items-center gap-1.5 transition shrink-0 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-indigo-400" aria-hidden="true" />
              <span>Setup Wizard</span>
            </button>
          )}
      </div>

      <h2 className="text-sm font-semibold text-white leading-tight">
        Workspace Settings
      </h2>

      {/* 60-Second Quick Setup Wizard Banner */}
      {showSection('shortcuts') && onOpenOnboardingWizard && (
        <div
          data-testid="onboarding-wizard-banner"
          className="p-3.5 rounded-2xl bg-gradient-to-r from-indigo-950/60 via-slate-950/80 to-cyan-950/40 border border-indigo-500/30 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-indigo-400" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-white">
                60-Second Setup Wizard
              </div>
              <div className="text-xs text-slate-400 truncate">
                Guided setup for your hotkey, screen edge, and multi-monitor routing
              </div>
            </div>
          </div>
          <button
            type="button"
            data-testid="open-onboarding-wizard-btn"
            onClick={onOpenOnboardingWizard}
            className="min-h-[32px] px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition shrink-0 flex items-center gap-1.5 shadow-sm shadow-indigo-950/50"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            Launch Wizard
          </button>
        </div>
      )}

      {/* Global Toggle Shortcut */}
      {showSection('shortcuts') && (
        <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-white">
                Global Toggle Shortcut
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Slide the panel open or closed at any time
              </p>
            </div>
            <span
              id="current-shortcut-pill"
              data-testid="current-shortcut-pill"
              className="px-3 py-1 rounded-lg bg-indigo-500/20 border border-indigo-500/40 font-mono text-xs text-indigo-300 font-semibold shrink-0"
            >
              {shortcut.label || defaultShortcut.label}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              id="record-hotkey-btn"
              aria-pressed={isRecordingHotkey}
              onClick={onStartRecordingHotkey}
              className={`flex-1 min-w-0 py-2.5 px-4 rounded-xl text-xs font-medium text-white transition flex items-center justify-center gap-2 ${
                isRecordingHotkey
                  ? 'bg-rose-700 hover:bg-rose-800'
                  : 'bg-indigo-600 hover:bg-indigo-500'
              }`}
            >
              <Keyboard className="w-4 h-4" aria-hidden="true" />
              <span id="record-hotkey-label" aria-live="polite">
                {isRecordingHotkey
                  ? 'Press any key combo now (e.g. Ctrl + Space, Alt + Q) or Esc to cancel...'
                  : 'Click & Press New Shortcut Combo'}
              </span>
            </button>
            {isRecordingHotkey && (
              <button
                type="button"
                data-testid="cancel-record-hotkey-btn"
                onClick={() => {
                  if (onCancelRecordingHotkey) {
                    onCancelRecordingHotkey();
                  } else {
                    window.dispatchEvent(
                      new KeyboardEvent('keydown', {
                        key: 'Escape',
                        code: 'Escape',
                        bubbles: true,
                      })
                    );
                  }
                }}
                className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-500/80 text-xs text-slate-200 transition"
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              onClick={onResetHotkey}
              className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 transition"
            >
              Reset
            </button>
          </div>
        </div>
      )}

      {/* Panel Behavior Settings */}
      {showSection('shortcuts') && (
        <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3">
          <h3 className="text-sm font-semibold text-white">
            Side Panel &amp; Tray Preferences
          </h3>

          <label className="flex items-center justify-between gap-3 py-1.5 cursor-pointer">
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-slate-200">
                Auto-Hide When Clicking Outside
              </div>
              <div className="text-xs text-slate-400">
                Smoothly retract panel when you focus another desktop window
              </div>
            </div>
            <input
              type="checkbox"
              role="switch"
              aria-checked={!isPinned}
              id="setting-autohide"
              checked={!isPinned}
              onChange={(e) => onTogglePin(!e.target.checked)}
              className="sr-only peer"
            />
            <span aria-hidden="true" className={PILL_SWITCH_TRACK_CLASS} />
          </label>

          <label className="flex items-center justify-between gap-3 py-1.5 cursor-pointer border-t border-slate-800/80 pt-3">
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-slate-200">
                Show Screen-Edge Peek Handle
              </div>
              <div className="text-xs text-slate-400">
                Keep a subtle tab on enabled monitor edges when minimized to tray
              </div>
            </div>
            <input
              type="checkbox"
              role="switch"
              aria-checked={showEdgeHandle}
              id="setting-edge-handle"
              checked={showEdgeHandle}
              onChange={(e) => onToggleEdgeHandle(e.target.checked)}
              className="sr-only peer"
            />
            <span aria-hidden="true" className={PILL_SWITCH_TRACK_CLASS} />
          </label>

          <label className="flex items-center justify-between gap-3 py-1.5 cursor-pointer border-t border-slate-800/80 pt-3">
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-slate-200">
                Start SideFlow Automatically at Login
              </div>
              <div className="text-xs text-slate-400">
                Launch quietly into the System Tray when you sign in to your work laptop (no admin needed)
              </div>
            </div>
            <input
              type="checkbox"
              role="switch"
              aria-checked={openAtLogin}
              id="setting-open-at-login"
              data-testid="setting-open-at-login"
              checked={openAtLogin}
              onChange={(e) => onToggleOpenAtLogin?.(e.target.checked)}
              className="sr-only peer"
            />
            <span aria-hidden="true" className={PILL_SWITCH_TRACK_CLASS} />
          </label>
        </div>
      )}

      {/* Multi-Monitor Display & Screen Routing */}
      {showSection('monitors') && (
        <div
          data-testid="multi-monitor-settings-card"
          className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
                <Monitor
                  className="w-4 h-4 text-indigo-400 shrink-0"
                  aria-hidden="true"
                />
                <span>Multi-Monitor Display &amp; Screen Routing</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Choose which screen SideFlow uses, or enable multiple monitors so it only opens on the monitor under your mouse via shortcut or edge tab
              </p>
            </div>
            <div className="shrink-0 flex items-center gap-1.5">
              <span
                data-testid="active-monitor-mode-badge"
                className="px-2.5 py-1 rounded-lg bg-indigo-500/20 border border-indigo-500/40 font-mono text-xs text-indigo-300 font-semibold whitespace-nowrap"
              >
                {activeModeBadgeText}
              </span>
              {onRefreshDisplays && (
                <button
                  type="button"
                  data-testid="refresh-displays-btn"
                  aria-label="Refresh connected displays"
                  title="Refresh connected displays"
                  onClick={onRefreshDisplays}
                  className="min-w-[28px] min-h-[28px] w-7 h-7 flex items-center justify-center rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-500/80 text-slate-300 transition"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* 4-Mode Selector Grid with WAI-ARIA Radio Group Roving Tabindex & Arrow Keys */}
          <div
            role="radiogroup"
            aria-label="Monitor Routing Mode"
            className="grid grid-cols-[repeat(auto-fit,minmax(112px,1fr))] gap-1.5"
          >
            {MONITOR_MODE_OPTIONS.map((opt, idx) => {
              const isSelected = safeMonitorSettings.mode === opt.id;
              return (
                <button
                  key={opt.id}
                  ref={(el) => {
                    monitorRadioRefs.current[idx] = el;
                  }}
                  type="button"
                  role="radio"
                  tabIndex={isSelected ? 0 : -1}
                  data-testid={`monitor-mode-${opt.id}`}
                  aria-checked={isSelected}
                  onClick={() => handleSelectMonitorMode(opt.id)}
                  onKeyDown={(e) => {
                    const count = MONITOR_MODE_OPTIONS.length;
                    let nextIdx: number | null = null;
                    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                      nextIdx = (idx + 1) % count;
                    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                      nextIdx = (idx - 1 + count) % count;
                    } else if (e.key === 'Home') {
                      nextIdx = 0;
                    } else if (e.key === 'End') {
                      nextIdx = count - 1;
                    }
                    if (nextIdx !== null) {
                      e.preventDefault();
                      handleSelectMonitorMode(MONITOR_MODE_OPTIONS[nextIdx].id);
                      monitorRadioRefs.current[nextIdx]?.focus();
                    }
                  }}
                  className={`min-h-[32px] px-2.5 py-1.5 rounded-xl text-xs font-medium transition border text-center ${
                    isSelected
                      ? 'bg-indigo-600 text-white border-indigo-400/60 shadow-sm'
                      : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-500/80'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Quick Bezel Helpers for 2+ Monitors */}
          {(safeDisplays.length >= 2 || hasEdgeOverrides) && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <span className="text-xs text-slate-400">
                {safeDisplays.length} displays detected
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {safeDisplays.length >= 2 && (
                  <button
                    type="button"
                    data-testid="use-outer-bezels-btn"
                    onClick={handleUseOuterBezels}
                    className="min-h-[28px] px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-500/80 text-xs text-indigo-300 font-medium transition"
                  >
                    Use Outer Bezels
                  </button>
                )}
                {hasEdgeOverrides && (
                  <button
                    type="button"
                    data-testid="clear-edge-overrides-btn"
                    onClick={() =>
                      onChangeMonitorSettings?.(
                        { ...safeMonitorSettings, edgeOverrides: {} },
                        'Cleared Edge Overrides',
                        `All monitors now follow ${
                          panelEdge === 'left' ? 'Left' : 'Right'
                        } Edge`
                      )
                    }
                    className="min-h-[28px] px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-500/80 text-xs text-slate-300 transition"
                  >
                    Use Default Edges
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Connected Monitors Grid */}
          <div
            data-testid="monitor-display-list"
            className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-2.5"
          >
            {safeDisplays.map((display) => {
              const isEnabled = enabledDisplayIds.has(display.id);
              const isOpenHere = display.id === resolvedActiveDisplayId;
              const effectiveEdge = resolveEffectiveEdge(
                display.id,
                safeMonitorSettings,
                panelEdge
              );
              const overrideVal =
                safeMonitorSettings.edgeOverrides?.[String(display.id)];
              const isLastEnabledInCustom =
                safeMonitorSettings.mode === 'custom' &&
                isEnabled &&
                enabledDisplays.length <= 1;

              return (
                <div
                  key={display.id}
                  data-testid={`monitor-card-${display.id}`}
                  className={`p-3 rounded-xl border space-y-2.5 transition ${
                    isOpenHere
                      ? 'bg-slate-900/95 border-indigo-500/50 ring-1 ring-indigo-500/20'
                      : isEnabled
                      ? 'bg-slate-900/80 border-slate-700/80 hover:border-slate-600'
                      : 'bg-slate-950/60 border-slate-800/80 opacity-80'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {/* 16:10 Mini-Monitor Visual Bezel Thumbnail */}
                      <div
                        aria-hidden="true"
                        className="w-11 h-7 rounded-md bg-slate-950 border border-slate-700 relative overflow-hidden shrink-0 flex items-center justify-center"
                      >
                        <span className="text-xs font-mono text-slate-300">
                          {display.index}
                        </span>
                        <span
                          data-testid={`monitor-bezel-indicator-${display.id}`}
                          data-edge={effectiveEdge}
                          className={`absolute inset-y-1 w-1 rounded-full ${
                            effectiveEdge === 'left' ? 'left-0.5' : 'right-0.5'
                          } ${
                            isOpenHere
                              ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]'
                              : isEnabled
                              ? 'bg-indigo-400 shadow-[0_0_6px_rgba(129,140,248,0.85)]'
                              : 'bg-slate-700'
                          }`}
                        />
                      </div>

                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-white truncate">
                          Monitor {display.index}
                        </div>
                        <div
                          className="text-xs text-slate-300 truncate"
                          title={display.label}
                        >
                          {display.label}
                        </div>
                      </div>
                    </div>

                    {/* Selection / Move Controls */}
                    <div className="shrink-0 flex items-center gap-1.5">
                      {safeMonitorSettings.mode === 'custom' ? (
                        <label
                          className={`min-w-[40px] min-h-[28px] inline-flex items-center justify-center cursor-pointer ${
                            isLastEnabledInCustom ? 'cursor-not-allowed' : ''
                          }`}
                          title={
                            isLastEnabledInCustom
                              ? 'At least one monitor must remain enabled'
                              : `Toggle SideFlow on Monitor ${display.index}`
                          }
                        >
                          <input
                            type="checkbox"
                            role="switch"
                            aria-checked={isEnabled}
                            data-testid={`monitor-toggle-${display.id}`}
                            aria-label={`Enable SideFlow on Monitor ${display.index}`}
                            checked={isEnabled}
                            disabled={isLastEnabledInCustom}
                            onChange={(e) => {
                              if (!onChangeMonitorSettings) return;
                              const curr = new Set(
                                enabledDisplays.map((d) => d.id)
                              );
                              if (e.target.checked) {
                                curr.add(display.id);
                              } else if (curr.size > 1) {
                                curr.delete(display.id);
                              }
                              const nextIds = Array.from(curr);
                              onChangeMonitorSettings(
                                {
                                  ...safeMonitorSettings,
                                  mode: 'custom',
                                  enabledDisplayIds: nextIds,
                                },
                                e.target.checked
                                  ? `Enabled Monitor ${display.index}`
                                  : `Excluded Monitor ${display.index}`,
                                `${nextIds.length} of ${safeDisplays.length} monitors active`
                              );
                            }}
                            className="sr-only peer"
                          />
                          <span
                            aria-hidden="true"
                            className={PILL_SWITCH_TRACK_CLASS}
                          />
                        </label>
                      ) : safeMonitorSettings.mode === 'single' ||
                        safeMonitorSettings.mode === 'primary' ? (
                        <button
                          type="button"
                          data-testid={`monitor-select-${display.id}`}
                          aria-label={`Select Monitor ${display.index}`}
                          aria-pressed={isEnabled}
                          onClick={() => {
                            onChangeMonitorSettings?.(
                              {
                                ...safeMonitorSettings,
                                mode: 'single',
                                targetDisplayId: display.id,
                              },
                              `Moved SideFlow to Monitor ${display.index}`,
                              `${display.label} (${display.bounds.width}×${display.bounds.height})`
                            );
                            onActivateDisplay?.(display.id);
                          }}
                          className={`min-h-[28px] px-2 py-1 rounded-lg text-xs font-medium border transition ${
                            isEnabled
                              ? 'bg-indigo-600/25 border-indigo-400/60 text-indigo-200'
                              : 'bg-slate-950 hover:bg-slate-800 border-slate-500/80 text-slate-300'
                          }`}
                        >
                          {isEnabled ? 'Selected' : 'Use Screen'}
                        </button>
                      ) : null}

                      {isEnabled && !isOpenHere && onActivateDisplay && (
                        <button
                          type="button"
                          data-testid={`monitor-move-here-${display.id}`}
                          aria-label={`Move SideFlow to Monitor ${display.index}`}
                          onClick={() => onActivateDisplay(display.id)}
                          className="min-h-[28px] px-2 py-1 rounded-lg bg-slate-950 hover:bg-indigo-600 border border-slate-500/80 hover:border-indigo-400/60 text-xs text-slate-200 hover:text-white transition"
                        >
                          Move Here
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Badges & Resolution Row */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isOpenHere && (
                      <span
                        data-testid={`monitor-active-badge-${display.id}`}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-xs font-semibold text-emerald-300"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        Open Here
                      </span>
                    )}
                    {display.isPrimary && (
                      <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-xs font-medium text-amber-300">
                        Primary
                      </span>
                    )}
                    <span className="text-xs font-mono text-slate-300">
                      {display.bounds.width}×{display.bounds.height}
                      {display.scaleFactor && display.scaleFactor !== 1
                        ? ` • ${Math.round(display.scaleFactor * 100)}%`
                        : ''}
                    </span>
                  </div>

                  {/* Per-Monitor Left / Right Bezel Edge Override */}
                  <div
                    className={`pt-2 border-t border-slate-800/80 space-y-1 ${
                      !isEnabled ? 'opacity-60 pointer-events-none' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>Bezel Edge</span>
                      <span className="font-mono text-slate-400">
                        {overrideVal
                          ? `Custom (${overrideVal === 'left' ? 'Left' : 'Right'})`
                          : `Default (${panelEdge === 'left' ? 'Left' : 'Right'})`}
                      </span>
                    </div>
                    <div
                      role="group"
                      aria-label={`Bezel edge override for Monitor ${display.index}`}
                      className="grid grid-cols-3 gap-1.5 p-0.5 rounded-lg bg-slate-950 border border-slate-500/80"
                    >
                      {(
                        [
                          { id: 'default', label: 'Default' },
                          { id: 'left', label: 'Left' },
                          { id: 'right', label: 'Right' },
                        ] as const
                      ).map((seg) => {
                        const isSegActive = (overrideVal ?? 'default') === seg.id;
                        return (
                          <button
                            key={seg.id}
                            type="button"
                            data-testid={`monitor-edge-${seg.id}-${display.id}`}
                            aria-pressed={isSegActive}
                            disabled={!isEnabled}
                            onClick={() =>
                              handleSetDisplayEdgeOverride(display, seg.id)
                            }
                            className={`min-h-[28px] py-1 px-1.5 rounded-md text-xs font-medium transition text-center ${
                              isSegActive
                                ? 'bg-indigo-600 text-white shadow-sm'
                                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                            }`}
                          >
                            {seg.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {(safeMonitorSettings.mode === 'all' ||
            safeMonitorSettings.mode === 'custom') && (
            <div
              data-testid="multi-monitor-behavior-hint"
              className="px-3 py-2 rounded-xl bg-indigo-950/35 border border-indigo-500/25 text-xs text-slate-300 leading-relaxed"
            >
              <strong className="text-indigo-300 font-semibold">
                Follow-Mouse Multi-Monitor Active:
              </strong>{' '}
              Subtle edge tabs appear on each enabled screen. Pressing{' '}
              <code className="font-mono text-indigo-300">
                {shortcut.label || defaultShortcut.label}
              </code>{' '}
              or clicking a monitor&apos;s edge tab opens SideFlow only on that
              monitor.
            </div>
          )}
        </div>
      )}

      {/* Screen Presence & Extended Panel Size */}
      {showSection('monitors') && (
        <div
          data-testid="screen-presence-settings-card"
          className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
                <Maximize2 className="w-4 h-4 text-indigo-400 shrink-0" aria-hidden="true" />
                <span>Screen Presence (Extended Panel Size)</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Set the percentage of screen width used when extended, or drag the inner panel border to resize on the fly
              </p>
            </div>
            <span
              id="panel-width-percent-badge"
              data-testid="panel-width-percent-badge"
              className="px-2.5 py-1 rounded-lg bg-indigo-500/20 border border-indigo-500/40 font-mono text-xs text-indigo-300 font-semibold whitespace-nowrap"
            >
              {panelWidthPercent}%
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <input
              type="range"
              id="setting-panel-width-slider"
              data-testid="setting-panel-width-slider"
              aria-label="Extended Panel Screen Percentage"
              min={MIN_PANEL_WIDTH_PERCENT}
              max={MAX_PANEL_WIDTH_PERCENT}
              step={1}
              value={panelWidthPercent}
              onChange={(e) =>
                onChangePanelWidthPercent?.(clampPanelWidthPercent(e.target.value))
              }
              className="flex-1 min-w-[140px] min-h-[28px] py-2 h-2 bg-slate-700 border border-slate-500 rounded-lg appearance-none cursor-pointer accent-indigo-500"
            />
            <div className="flex flex-col items-end gap-1">
              <div className="flex items-center gap-1 bg-slate-900 border border-slate-500/80 rounded-xl px-2 py-1 min-w-0">
                <input
                  type="number"
                  id="setting-panel-width-number"
                  data-testid="setting-panel-width-number"
                  aria-label="Extended Panel Width Percentage Input"
                  aria-describedby="panel-width-range-hint"
                  aria-invalid={isWidthDraftOutOfRange ? 'true' : undefined}
                  min={MIN_PANEL_WIDTH_PERCENT}
                  max={MAX_PANEL_WIDTH_PERCENT}
                  value={widthDraft}
                  onChange={(e) => setWidthDraft(e.target.value)}
                  onBlur={commitWidthDraft}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitWidthDraft();
                    } else if (e.key === 'Escape') {
                      setWidthDraft(String(panelWidthPercent));
                    }
                  }}
                  className="w-11 min-w-0 bg-transparent text-xs font-mono text-white text-right focus:outline-none"
                />
                <span className="text-xs font-mono text-slate-400">%</span>
              </div>
              <span
                id="panel-width-range-hint"
                data-testid="panel-width-range-hint"
                className={`text-[11px] font-mono ${
                  isWidthDraftOutOfRange ? 'text-amber-300' : 'text-slate-400'
                }`}
              >
                {MIN_PANEL_WIDTH_PERCENT}–{MAX_PANEL_WIDTH_PERCENT}%
              </span>
            </div>
          </div>

          <div
            role="group"
            aria-label="Screen Presence Presets"
            className="flex flex-wrap items-center justify-between gap-1.5 pt-1"
          >
            <span className="text-xs text-slate-400">Quick Presets:</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {PANEL_WIDTH_PRESETS.map((preset) => {
                const isSelected = panelWidthPercent === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    data-testid={`panel-width-preset-${preset}`}
                    aria-pressed={isSelected}
                    onClick={() => onChangePanelWidthPercent?.(preset)}
                    className={`min-h-[28px] px-2.5 py-1 rounded-lg text-xs font-mono font-medium transition border ${
                      isSelected
                        ? 'bg-indigo-600 text-white border-indigo-400/60 shadow-sm'
                        : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-500/80'
                    }`}
                  >
                    {preset}%
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Appearance Color Theme (Dark / Light / High-Contrast) */}
      {showSection('dock') && (
        <div
          data-testid="theme-settings-card"
          className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-white">
                Appearance Theme
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Choose the workspace surface theme for the panel and companion edge tabs
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-indigo-500/20 border border-indigo-500/40 font-mono text-xs text-indigo-300 font-semibold whitespace-nowrap">
              {
                THEME_PRESETS.find(
                  (p) => p.id === sanitizeThemePreset(themePreset)
                )?.shortLabel
              }
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Color Theme Preset"
            data-testid="theme-selector-group"
            className="grid grid-cols-1 sm:grid-cols-3 gap-2"
          >
            {THEME_PRESETS.map((preset, idx) => {
              const activePreset = sanitizeThemePreset(themePreset);
              const isSelected = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  ref={(el) => {
                    themeRadioRefs.current[idx] = el;
                  }}
                  type="button"
                  role="radio"
                  tabIndex={isSelected ? 0 : -1}
                  data-testid={`theme-preset-${preset.id}`}
                  aria-checked={isSelected}
                  onClick={() => onChangeThemePreset?.(preset.id)}
                  onKeyDown={(e) => {
                    const count = THEME_PRESETS.length;
                    let nextIdx: number | null = null;
                    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                      nextIdx = (idx + 1) % count;
                    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                      nextIdx = (idx - 1 + count) % count;
                    } else if (e.key === 'Home') {
                      nextIdx = 0;
                    } else if (e.key === 'End') {
                      nextIdx = count - 1;
                    }
                    if (nextIdx !== null) {
                      e.preventDefault();
                      onChangeThemePreset?.(THEME_PRESETS[nextIdx].id);
                      themeRadioRefs.current[nextIdx]?.focus();
                    }
                  }}
                  className={`min-h-[36px] px-3 py-2 rounded-xl text-left transition border flex flex-col gap-0.5 ${
                    isSelected
                      ? 'bg-indigo-600 text-white border-indigo-400/60 shadow-sm'
                      : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-500/80'
                  }`}
                >
                  <span className="text-xs font-semibold">{preset.label}</span>
                  <span
                    className={`text-xs leading-snug ${
                      isSelected ? 'text-indigo-100' : 'text-slate-400'
                    }`}
                  >
                    {preset.description}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ObjectDock Appearance & Placement */}
      {showSection('dock') && (
        <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3">
          <h3 className="text-sm font-semibold text-white">
            ObjectDock Appearance &amp; Placement
          </h3>

          <div className="cq-settings-3col">
            <div>
              <label
                htmlFor="setting-panel-edge"
                className="text-xs text-slate-300 flex items-center justify-between gap-1 mb-1"
              >
                <span>Screen Edge Placement</span>
                {hasEdgeOverrides && (
                  <span className="text-xs text-indigo-300 font-mono">
                    Overrides active
                  </span>
                )}
              </label>
              <select
                id="setting-panel-edge"
                aria-label="Screen Edge Placement"
                value={panelEdge}
                onChange={(e) =>
                  onChangePanelEdge?.(e.target.value as PanelEdge)
                }
                className="w-full bg-slate-900 border border-slate-500/80 rounded-xl px-2.5 py-2 text-xs text-white"
              >
                <option value="right">Right Edge</option>
                <option value="left">Left Edge</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="setting-dock-effect"
                className="text-xs text-slate-300 block mb-1"
              >
                Dock Hover Effect
              </label>
              <select
                id="setting-dock-effect"
                aria-label="Dock Hover Effect"
                value={dockEffect}
                onChange={(e) =>
                  onChangeDockEffect?.(e.target.value as DockHoverEffect)
                }
                className="w-full bg-slate-900 border border-slate-500/80 rounded-xl px-2.5 py-2 text-xs text-white"
              >
                <option value="zoom">Zoom Magnification</option>
                <option value="swing">Pendulum Swing</option>
                <option value="glow">Plateau Glow</option>
                <option value="none">None (Static)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="setting-dock-size"
                className="text-xs text-slate-300 block mb-1"
              >
                Dock Tile Size
              </label>
              <select
                id="setting-dock-size"
                aria-label="Dock Tile Size"
                value={dockIconSize}
                onChange={(e) =>
                  onChangeDockIconSize?.(e.target.value as DockIconSize)
                }
                className="w-full bg-slate-900 border border-slate-500/80 rounded-xl px-2.5 py-2 text-xs text-white"
              >
                <option value="compact">Compact</option>
                <option value="normal">Normal</option>
                <option value="large">Large</option>
              </select>
            </div>
          </div>

          <label className="flex items-center justify-between gap-3 py-1.5 cursor-pointer border-t border-slate-800/80 pt-3">
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-slate-200">
                Lock Dock Icons (Prevent Drag Reordering)
              </div>
              <div className="text-xs text-slate-400">
                Prevent accidental rearrangement or deletion of app tiles and drawers
              </div>
            </div>
            <input
              type="checkbox"
              role="switch"
              aria-checked={isDockLocked}
              id="setting-lock-icons"
              checked={isDockLocked}
              onChange={(e) => onToggleDockLock?.(e.target.checked)}
              className="sr-only peer"
            />
            <span aria-hidden="true" className={PILL_SWITCH_TRACK_CLASS} />
          </label>
        </div>
      )}

      {/* Work Laptop Install & Seamless Auto-Updates */}
      {showSection('system') && (
        <div
          data-testid="app-updates-settings-card"
          className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                <span>Work Laptop Install &amp; Auto-Updates</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5 break-words">
                Per-user install (<code className="font-mono text-slate-300 break-all">%LOCALAPPDATA%\Programs\SideFlow</code>) • Zero Admin / UAC prompts • Delta updates via{' '}
                <code className="font-mono text-indigo-300 break-all">NeoShadow7366/SideFlow</code>
              </p>
            </div>
            <span
              data-testid="app-version-badge"
              className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 font-mono text-xs text-emerald-300 font-semibold whitespace-nowrap shrink-0"
            >
              v{updateState?.currentVersion || APP_VERSION}
            </span>
          </div>

          {/* Status Banner */}
          <div
            data-testid="update-status-banner"
            role={updateState?.status === 'error' ? 'alert' : undefined}
            className="px-3 py-2 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-slate-300 min-w-0">
                {updateState?.status === 'checking' ? (
                  <>
                    <RefreshCw
                      className="w-3.5 h-3.5 text-indigo-400 animate-spin shrink-0"
                      aria-hidden="true"
                    />
                    <span>Checking GitHub Releases for updates...</span>
                  </>
                ) : updateState?.status === 'downloading' ? (
                  <>
                    <RefreshCw
                      className="w-3.5 h-3.5 text-amber-400 animate-spin shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      Downloading update v{updateState.latestVersion || ''} (
                      {Math.round(updateState.downloadPercent ?? 0)}%)...
                    </span>
                  </>
                ) : updateState?.status === 'downloaded' ? (
                  <>
                    <Sparkles
                      className="w-3.5 h-3.5 text-emerald-400 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-emerald-300 font-medium">
                      Update v{updateState.latestVersion} downloaded and ready to apply!
                    </span>
                  </>
                ) : updateState?.status === 'available' ? (
                  <>
                    <Sparkles
                      className="w-3.5 h-3.5 text-amber-400 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-amber-300 font-medium">
                      New release v{updateState.latestVersion} is available on GitHub!
                    </span>
                  </>
                ) : updateState?.status === 'error' ? (
                  <>
                    <AlertTriangle
                      className="w-3.5 h-3.5 text-rose-400 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-rose-300 font-medium break-words">
                      {updateState.error || 'Unable to check for updates'}
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2
                      className="w-3.5 h-3.5 text-emerald-400 shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      SideFlow is up to date (v{updateState?.currentVersion || APP_VERSION})
                    </span>
                  </>
                )}
              </div>
              {updateState?.lastCheckedAt && (
                <span className="text-xs font-mono text-slate-400 whitespace-nowrap">
                  Checked{' '}
                  {new Date(updateState.lastCheckedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              )}
            </div>

            {updateState?.status === 'downloading' && (
              <div className="space-y-1.5">
                <div
                  role="progressbar"
                  data-testid="update-download-progressbar"
                  aria-label="Update download progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(updateState.downloadPercent ?? 0)}
                  className="w-full h-2 rounded-full bg-slate-800 overflow-hidden"
                >
                  <div
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(100, Math.round(updateState.downloadPercent ?? 0))
                      )}%`,
                    }}
                    className="h-full bg-amber-400 transition-all"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    data-testid="cancel-update-download-btn"
                    onClick={() => onCancelUpdateDownload?.()}
                    className="min-h-[28px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-rose-950/60 border border-slate-500/80 hover:border-rose-500/40 text-xs font-medium text-slate-200 hover:text-rose-200 transition"
                  >
                    Cancel Download
                  </button>
                  <a
                    href={
                      updateState.releaseUrl ||
                      'https://github.com/NeoShadow7366/SideFlow/releases'
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-medium text-indigo-300 hover:text-indigo-200 underline"
                  >
                    GitHub Releases
                  </a>
                </div>
              </div>
            )}

            {updateState?.status === 'error' && (
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  data-testid="retry-update-check-btn"
                  disabled={strictOfflineMode}
                  onClick={() => onCheckForUpdates?.()}
                  className="min-h-[28px] px-2.5 py-1 rounded-lg bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-1 transition"
                >
                  <RefreshCw className="w-3 h-3" aria-hidden="true" />
                  <span>Retry Check</span>
                </button>
                <a
                  href={
                    updateState.releaseUrl ||
                    'https://github.com/NeoShadow7366/SideFlow/releases'
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[28px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-500/80 text-xs text-indigo-300 hover:text-indigo-200 inline-flex items-center transition"
                >
                  Open Releases
                </a>
              </div>
            )}
          </div>

          {strictOfflineMode && (
            <p
              data-testid="updates-offline-notice"
              className="text-xs text-amber-300 bg-amber-950/30 border border-amber-500/30 rounded-xl px-3 py-1.5 flex items-center gap-1.5"
            >
              <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                Update checks paused — Strict Offline Mode is enabled in Trust
                Center
              </span>
            </p>
          )}

          {(updateState?.status === 'available' ||
            updateState?.status === 'downloaded') &&
            updateState.releaseNotes && (
              <div
                data-testid="update-release-notes"
                className="rounded-xl bg-slate-950/70 border border-slate-800/80 p-2.5 text-xs text-slate-300 max-h-28 overflow-y-auto whitespace-pre-wrap leading-relaxed"
              >
                {updateState.releaseNotes}
              </div>
            )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              id="check-updates-btn"
              data-testid="check-updates-btn"
              disabled={
                strictOfflineMode ||
                updateState?.status === 'checking' ||
                updateState?.status === 'downloading'
              }
              onClick={() => onCheckForUpdates?.()}
              className="flex-1 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-500/80 text-xs text-slate-200 flex items-center justify-center gap-1.5 transition"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-indigo-400 ${
                  updateState?.status === 'checking' ? 'animate-spin' : ''
                }`}
                aria-hidden="true"
              />
              <span>
                {updateState?.status === 'checking'
                  ? 'Checking...'
                  : 'Check for Updates'}
              </span>
            </button>

            {(updateState?.status === 'downloaded' ||
              updateState?.status === 'available') && (
              <button
                type="button"
                id="install-update-btn"
                data-testid="install-update-btn"
                onClick={() => onInstallUpdate?.()}
                className="flex-1 py-2 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-semibold text-slate-950 flex items-center justify-center gap-1.5 transition shadow-lg shadow-emerald-500/20"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {updateState.status === 'downloaded'
                    ? `Restart & Install v${updateState.latestVersion || ''}`
                    : `Get Update v${updateState.latestVersion || ''}`}
                </span>
              </button>
            )}
          </div>

          <div
            data-testid="warning-free-install-box"
            className="pt-2 border-t border-slate-800/80 space-y-1.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-300">
                Warning-Free 1-Line PowerShell Install / Upgrade
              </span>
              <span className="text-xs font-mono text-emerald-400">
                No SmartScreen / No UAC
              </span>
            </div>
            <div className="flex items-center gap-1.5 min-w-0">
              <code
                data-testid="ps-install-command"
                className="flex-1 min-w-0 truncate px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 font-mono text-xs text-indigo-200 select-all"
              >
                {psInstallCmd}
              </code>
              <button
                type="button"
                data-testid="copy-ps-install-btn"
                onClick={async () => {
                  const ok = await handleCopyTextWithFallback(psInstallCmd);
                  if (ok) {
                    setCopiedPsInstall(true);
                    window.setTimeout(() => setCopiedPsInstall(false), 2000);
                  } else {
                    setStatusFeedback(
                      'Unable to copy PowerShell command to clipboard'
                    );
                  }
                }}
                className="min-w-[28px] min-h-[28px] px-2.5 py-1 rounded-lg bg-indigo-600/30 hover:bg-indigo-600/50 border border-indigo-500/40 text-xs font-medium text-indigo-200 hover:text-white shrink-0 transition"
              >
                {copiedPsInstall ? 'Copied!' : 'Copy'}
              </button>
              <span
                role="status"
                aria-live="polite"
                data-testid="copy-ps-live-status"
                className="sr-only"
              >
                {copiedPsInstall ? 'PowerShell install command copied' : ''}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Privacy, Security & Local-First Trust Center */}
      {showSection('system') && (
        <div
          data-testid="privacy-trust-center-card"
          className="p-4 rounded-2xl bg-slate-950/70 border border-emerald-500/30 space-y-3"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center shrink-0">
                <ShieldCheck
                  className="w-4 h-4 text-emerald-400"
                  aria-hidden="true"
                />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Privacy &amp; Local-First Trust Center
                </h3>
                <p className="text-xs text-slate-400">
                  100% local workspace storage • Zero cloud telemetry or analytics
                </p>
              </div>
            </div>
            <span
              data-testid="trust-mic-status-badge"
              className={`px-2.5 py-1 rounded-lg border font-mono text-xs font-semibold flex items-center gap-1.5 ${
                isDictating
                  ? 'bg-rose-500/20 border-rose-500/40 text-rose-200'
                  : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
              }`}
            >
              <Mic className="w-3 h-3" aria-hidden="true" />
              <span>
                {isDictating
                  ? 'Mic Gate: ACTIVE (Local STT)'
                  : 'Mic Gate: CLOSED (0 bytes)'}
              </span>
            </span>
          </div>

          <div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-2 text-xs">
            <div className="p-2 rounded-xl bg-slate-900/80 border border-slate-800">
              <div className="font-semibold text-emerald-300">Zero Cloud Sync</div>
              <div className="text-slate-400 mt-0.5">
                Notes, diagrams &amp; app drawers stay strictly on your disk
              </div>
            </div>
            <div className="p-2 rounded-xl bg-slate-900/80 border border-slate-800">
              <div className="font-semibold text-cyan-300">Sandboxed UI</div>
              <div className="text-slate-400 mt-0.5">
                Strict CSP, allowlisted protocols &amp; isolated renderer
              </div>
            </div>
            <div className="p-2 rounded-xl bg-slate-900/80 border border-slate-800">
              <div className="font-semibold text-indigo-300">SHA-512 Verified</div>
              <div className="text-slate-400 mt-0.5">
                Cryptographic checksums on all updates &amp; installers
              </div>
            </div>
          </div>

          <label className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800/80 cursor-pointer">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <WifiOff
                className="w-3.5 h-3.5 text-amber-400 shrink-0"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-slate-200">
                  Strict Offline / Air-Gapped Mode
                </div>
                <div className="text-xs text-slate-400">
                  Block all outbound GitHub update checks for high-security corporate laptops
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              role="switch"
              aria-checked={strictOfflineMode}
              id="setting-strict-offline"
              data-testid="setting-strict-offline"
              checked={strictOfflineMode}
              onChange={(e) => onToggleStrictOfflineMode?.(e.target.checked)}
              className="sr-only peer"
            />
            <span aria-hidden="true" className={PILL_SWITCH_TRACK_CLASS} />
          </label>

          {/* Opt-in Local Clipboard History & Pinned Snippets */}
          <div className="pt-2 border-t border-slate-800/80 space-y-2.5">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <Clipboard
                  className="w-3.5 h-3.5 text-cyan-400 shrink-0"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-slate-200">
                    Local Clipboard History &amp; Pinned Snippets ({`${getPrimaryModLabel()}+K`})
                  </div>
                  <div className="text-xs text-slate-400">
                    Opt-in local text history ({clipboardEntryCount} saved • skips PEM keys &amp; API tokens)
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                role="switch"
                aria-checked={Boolean(clipboardSettings.enabled)}
                id="setting-clipboard-history-enabled"
                data-testid="setting-clipboard-history-enabled"
                checked={Boolean(clipboardSettings.enabled)}
                onChange={(e) =>
                  onChangeClipboardSettings?.({
                    ...clipboardSettings,
                    enabled: e.target.checked,
                    paused: e.target.checked ? false : clipboardSettings.paused,
                  })
                }
                className="sr-only peer"
              />
              <span aria-hidden="true" className={PILL_SWITCH_TRACK_CLASS} />
            </label>

            {clipboardSettings.enabled && (
              <div className="flex flex-wrap items-center justify-between gap-2 pl-5">
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    data-testid="clipboard-pause-toggle-btn"
                    aria-pressed={Boolean(clipboardSettings.paused)}
                    onClick={() =>
                      onChangeClipboardSettings?.({
                        ...clipboardSettings,
                        paused: !clipboardSettings.paused,
                      })
                    }
                    className={`min-h-[28px] px-2.5 py-1 rounded-lg border text-xs font-medium transition ${
                      clipboardSettings.paused
                        ? 'bg-amber-500/20 border-amber-500/40 text-amber-200'
                        : 'bg-slate-900 border-slate-500/80 text-slate-200 hover:border-cyan-500/40'
                    }`}
                  >
                    {clipboardSettings.paused ? 'Resume Capture' : 'Pause Capture'}
                  </button>

                  <label className="flex items-center gap-1.5 text-xs text-slate-300">
                    <span>Auto-expire:</span>
                    <select
                      aria-label="Clipboard History Retention"
                      data-testid="clipboard-retention-select"
                      value={String(clipboardSettings.retentionHours)}
                      onChange={(e) =>
                        onChangeClipboardSettings?.({
                          ...clipboardSettings,
                          retentionHours: Number(e.target.value),
                        })
                      }
                      className="bg-slate-900 border border-slate-500/80 rounded-lg px-2 py-1 text-xs text-white"
                    >
                      <option value="1">1 hour</option>
                      <option value="24">24 hours</option>
                      <option value="168">7 days</option>
                      <option value="0">Never</option>
                    </select>
                  </label>

                  <label className="flex items-center gap-1.5 text-xs text-slate-300">
                    <span>Max items:</span>
                    <select
                      aria-label="Clipboard History Max Items"
                      data-testid="clipboard-max-items-select"
                      value={String(clipboardSettings.maxItems || 50)}
                      onChange={(e) =>
                        onChangeClipboardSettings?.({
                          ...clipboardSettings,
                          maxItems: Number(e.target.value),
                        })
                      }
                      className="bg-slate-900 border border-slate-500/80 rounded-lg px-2 py-1 text-xs text-white"
                    >
                      <option value="20">20</option>
                      <option value="50">50</option>
                      <option value="100">100</option>
                      <option value="200">200</option>
                    </select>
                  </label>
                </div>

                {onClearUnpinnedClipboardHistory && (
                  <button
                    type="button"
                    data-testid="clipboard-clear-unpinned-btn"
                    disabled={unpinnedClipboardCount === 0}
                    onClick={onClearUnpinnedClipboardHistory}
                    className="min-h-[28px] px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-rose-950/60 disabled:opacity-45 disabled:cursor-not-allowed border border-slate-500/80 hover:border-rose-500/40 text-xs text-slate-300 hover:text-rose-200 inline-flex items-center gap-1 transition"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                    <span>Clear Unpinned</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Workspace Health Check & Automatic Rolling Snapshots */}
      {showSection('system') && (
        <div
          data-testid="workspace-health-card"
          className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Activity
                className="w-4 h-4 text-cyan-400 shrink-0"
                aria-hidden="true"
              />
              <div>
                <h3 className="text-sm font-semibold text-white">
                  System Health &amp; Rolling Auto-Backups
                </h3>
                <p className="text-xs text-slate-400">
                  Self-diagnostics &amp; automatic 7-day rolling recovery snapshots
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-testid="run-health-check-btn"
                disabled={isRunningDiagnostics}
                onClick={() => void handleRunDiagnostics()}
                className="min-h-[28px] px-2.5 py-1 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-semibold text-white transition flex items-center gap-1"
              >
                <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {isRunningDiagnostics ? 'Checking...' : 'Run Health Check'}
                </span>
              </button>
              <button
                type="button"
                data-testid="create-snapshot-btn"
                onClick={() => void handleCreateSnapshotNow()}
                className="min-h-[28px] px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-500/80 text-xs font-medium text-slate-200 transition flex items-center gap-1"
              >
                <History className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <span>Snapshot Now</span>
              </button>
              <button
                type="button"
                data-testid="open-data-folder-btn"
                onClick={() => void handleOpenDataFolder()}
                title="Open Local SideFlow Data & Backups Folder"
                className="min-h-[28px] px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-500/80 text-xs font-medium text-slate-200 transition flex items-center gap-1"
              >
                <FolderOpen className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                <span>Data Folder</span>
              </button>
            </div>
          </div>

          {statusFeedback && (
            <div
              data-testid="health-status-feedback"
              role="status"
              aria-live="polite"
              className="px-3 py-1.5 rounded-xl bg-indigo-950/40 border border-indigo-500/30 text-xs text-indigo-200 flex items-center justify-between gap-2"
            >
              <span className="min-w-0 break-words">{statusFeedback}</span>
              <button
                type="button"
                data-testid="dismiss-health-feedback-btn"
                aria-label="Dismiss status message"
                onClick={() => setStatusFeedback(null)}
                className="w-6 h-6 min-w-[24px] min-h-[24px] rounded-lg flex items-center justify-center text-indigo-300 hover:text-white hover:bg-indigo-500/20 shrink-0 transition"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {diagnostics && (
            <>
              <div
                role="status"
                aria-live="polite"
                data-testid="diagnostics-live-summary"
                className="sr-only"
              >
                {`Health check complete: Global shortcut ${
                  diagnostics.shortcutRegistered ? 'registered' : 'conflict detected'
                }; config store ${
                  diagnostics.storeHealthy ? 'healthy' : 'write error'
                }.`}
              </div>
              <div
                data-testid="diagnostics-report-grid"
                className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-2 text-xs"
              >
                <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-slate-400 text-xs">Global Shortcut</div>
                    <div className="font-mono font-semibold text-white">
                      {diagnostics.currentAccelerator || shortcut.label}
                    </div>
                  </div>
                  {diagnostics.shortcutRegistered ? (
                    <span
                      data-testid="diag-shortcut-status"
                      className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-xs font-semibold"
                    >
                      Registered
                    </span>
                  ) : (
                    <button
                      type="button"
                      data-testid="repair-shortcut-btn"
                      onClick={() => {
                        const fallback: ShortcutConfig = {
                          ctrl: true,
                          alt: false,
                          shift: false,
                          code: 'Space',
                          key: ' ',
                          label: 'Ctrl + Space',
                        };
                        onRepairShortcutConflict?.(fallback);
                        setDiagnostics((prev) =>
                          prev
                            ? {
                                ...prev,
                                shortcutRegistered: true,
                                currentAccelerator: 'Ctrl+Space',
                              }
                            : prev
                        );
                      }}
                      className="min-w-[28px] min-h-[28px] px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition"
                    >
                      Conflict • Fix (Ctrl+Space)
                    </button>
                  )}
                </div>

                <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-slate-400 text-xs">Config Store</div>
                    <div className="font-mono font-semibold text-white">
                      {Math.max(1, Math.round(diagnostics.storeSizeBytes / 1024))} KB
                    </div>
                  </div>
                  <span
                    data-testid="diag-store-status"
                    className={`px-2 py-0.5 rounded text-xs font-semibold border ${
                      diagnostics.storeHealthy
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                    }`}
                  >
                    {diagnostics.storeHealthy ? 'Healthy (Atomic)' : 'Write Error'}
                  </span>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-slate-400 text-xs">Local STT</div>
                    <div className="font-mono font-semibold text-white">
                      {diagnostics.sttReady ? 'Ready' : 'Not Installed'}
                    </div>
                  </div>
                  <span
                    data-testid="diag-stt-status"
                    className={`px-2 py-0.5 rounded text-xs font-semibold border ${
                      diagnostics.sttReady
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    }`}
                  >
                    {diagnostics.sttReady ? 'Available' : 'Setup Needed'}
                  </span>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-slate-400 text-xs">Network Policy</div>
                    <div className="font-mono font-semibold text-white">
                      {diagnostics.strictOffline ? 'Strict Offline' : 'Standard'}
                    </div>
                  </div>
                  <span
                    data-testid="diag-offline-status"
                    className={`px-2 py-0.5 rounded text-xs font-semibold border ${
                      diagnostics.strictOffline
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                        : 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                    }`}
                  >
                    {diagnostics.strictOffline ? 'Air-Gapped' : 'Updates Allowed'}
                  </span>
                </div>

                <div className="col-span-full p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-400 text-xs">Store Path</span>
                    <button
                      type="button"
                      data-testid="copy-diagnostics-btn"
                      onClick={async () => {
                        const ok = await handleCopyTextWithFallback(
                          JSON.stringify(diagnostics, null, 2)
                        );
                        if (ok) {
                          setCopiedDiagnostics(true);
                          window.setTimeout(
                            () => setCopiedDiagnostics(false),
                            2000
                          );
                        } else {
                          setStatusFeedback(
                            'Unable to copy diagnostics JSON to clipboard'
                          );
                        }
                      }}
                      className="min-h-[28px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-500/80 text-xs font-medium text-indigo-200 hover:text-white inline-flex items-center gap-1 transition"
                    >
                      <Copy className="w-3 h-3" aria-hidden="true" />
                      <span>
                        {copiedDiagnostics
                          ? 'Copied!'
                          : 'Copy Diagnostics JSON'}
                      </span>
                    </button>
                  </div>
                  <div
                    data-testid="diag-store-path"
                    className="font-mono text-xs text-slate-200 break-all"
                  >
                    {diagnostics.storePath}
                  </div>
                  {diagnostics.latestBackupFile && (
                    <div
                      data-testid="diag-latest-backup"
                      className="text-xs text-slate-300 font-mono break-all"
                    >
                      Latest Backup: {diagnostics.latestBackupFile}
                    </div>
                  )}
                  {diagnostics.recoveredFromBackup && (
                    <div
                      data-testid="diag-recovered-backup"
                      className="px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-xs text-amber-200 font-mono break-all"
                    >
                      Recovered from backup: {diagnostics.recoveredFromBackup}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {snapshots.length > 0 && (
            <div
              data-testid="rolling-snapshots-list"
              className="pt-2 border-t border-slate-800/80 space-y-1.5"
            >
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Recent Auto-Snapshots ({snapshots.length} retained)
              </div>
              <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
                {snapshots.map((snap) => (
                  <div
                    key={snap.fileName}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-900/80 border border-slate-800/90 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 truncate">
                      <span className="font-mono text-slate-200">
                        {snap.fileName}
                      </span>
                      <span className="text-xs text-slate-400 ml-2">
                        ({Math.max(1, Math.round(snap.sizeBytes / 1024))} KB)
                      </span>
                    </div>
                    <button
                      type="button"
                      data-testid={`restore-snapshot-btn-${snap.fileName}`}
                      onClick={() => setPendingRestoreSnapshot(snap)}
                      className="min-w-[28px] min-h-[28px] px-2.5 py-1 rounded-lg bg-indigo-600/25 hover:bg-indigo-600/45 border border-indigo-500/40 text-xs font-medium text-indigo-200 hover:text-white shrink-0 transition"
                    >
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Data Backup & Reset */}
      {showSection('system') &&
        (onExportBackup || onImportBackup || onResetAllData) && (
          <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3">
            <h3 className="text-sm font-semibold text-white">
              Workspace Data &amp; Backup
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              {onExportBackup && (
                <button
                  type="button"
                  onClick={() => {
                    setBackupImportError(null);
                    onExportBackup();
                  }}
                  className="flex-1 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-500/80 text-xs text-slate-200 flex items-center justify-center gap-1.5 transition"
                >
                  <Download
                    className="w-3.5 h-3.5 text-indigo-400"
                    aria-hidden="true"
                  />
                  <span>Export Config JSON</span>
                </button>
              )}
              {onImportBackup && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (backupFileInputRef.current) {
                        backupFileInputRef.current.value = '';
                        backupFileInputRef.current.click();
                      }
                    }}
                    className="flex-1 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-500/80 text-xs text-slate-200 flex items-center justify-center gap-1.5 transition"
                  >
                    <Upload
                      className="w-3.5 h-3.5 text-emerald-400"
                      aria-hidden="true"
                    />
                    <span>Import Config JSON</span>
                  </button>
                  <input
                    ref={backupFileInputRef}
                    data-testid="import-backup-input"
                    type="file"
                    accept=".json,application/json"
                    tabIndex={-1}
                    aria-hidden="true"
                    className="hidden"
                    onChange={handleImportFileChange}
                  />
                </>
              )}
              {onResetAllData && (
                <button
                  type="button"
                  data-testid="reset-defaults-trigger-btn"
                  onClick={() => setIsResetModalOpen(true)}
                  className="py-2 px-3 rounded-xl bg-slate-800 hover:bg-rose-950/60 border border-slate-500/80 hover:border-rose-500/40 text-xs text-slate-300 hover:text-rose-300 flex items-center justify-center gap-1.5 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset Defaults</span>
                </button>
              )}
            </div>
            {backupImportError && (
              <p
                role="alert"
                data-testid="backup-import-error"
                className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-xl px-3 py-2 flex items-center gap-1.5"
              >
                <AlertTriangle
                  className="w-3.5 h-3.5 text-rose-400 shrink-0"
                  aria-hidden="true"
                />
                <span>{backupImportError}</span>
              </p>
            )}
          </div>
        )}

      {/* Native Desktop Packaging Guide Card — Shown ONLY in Web Browser Preview, hidden in Native Electron */}
      {!runningInElectron && showSection('system') && (
        <div
          data-testid="electron-web-promo-card"
          className="p-4 rounded-2xl bg-gradient-to-br from-indigo-950/70 to-slate-900 border border-indigo-500/30 space-y-2.5"
        >
          <div className="flex items-center gap-2 text-indigo-300 font-semibold text-sm min-w-0">
            <Cpu className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0">Want to run this natively in Windows / macOS System Tray?</span>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            Web browsers sandbox direct <code className="font-mono">.exe</code>{' '}
            launching and OS-level global hotkeys when minimized. Click below to
            copy the ready-to-run{' '}
            <strong>Electron Tray Wrapper (main.ts)</strong> that hosts this exact
            interface as an always-on background utility.
          </p>
          <button
            type="button"
            onClick={onOpenElectronModal}
            className="w-full py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white transition flex items-center justify-center gap-1.5"
          >
            <Code className="w-4 h-4" aria-hidden="true" />
            <span>View Electron System Tray &amp; App Launcher Script</span>
          </button>
        </div>
      )}

      {/* Factory Reset Confirmation AlertDialog Modal */}
      <Modal
        isOpen={isResetModalOpen}
        onClose={() => setIsResetModalOpen(false)}
        role="alertdialog"
        ariaLabel="Confirm Workspace Factory Reset"
        dataTestId="confirm-reset-defaults-modal"
        initialFocusRef={cancelResetBtnRef}
        maxWidthClass="max-w-md"
        panelClassName="border-rose-500/40 space-y-4"
      >
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
            <AlertTriangle
              className="w-4 h-4 text-rose-400"
              aria-hidden="true"
            />
          </div>
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-white">
              Reset Entire Workspace to Factory Defaults?
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              This will replace all custom drawers, app launchers, saved
              flowcharts, notes, hotkeys, and monitor routing preferences with
              SideFlow&apos;s factory defaults.
            </p>
            {countsSummary && (
              <p className="text-xs font-mono text-rose-300 pt-1">
                Current workspace: {countsSummary.drawers} drawers •{' '}
                {countsSummary.apps} apps • {countsSummary.diagrams} diagrams •{' '}
                {countsSummary.notes} notes
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
          {onExportBackup && (
            <button
              type="button"
              onClick={() => onExportBackup()}
              className="mr-auto px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-500/80 text-xs text-indigo-300 font-medium flex items-center gap-1.5 transition"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export Backup First</span>
            </button>
          )}
          <button
            ref={cancelResetBtnRef}
            type="button"
            onClick={() => setIsResetModalOpen(false)}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="confirm-reset-defaults-btn"
            onClick={() => {
              setIsResetModalOpen(false);
              onResetAllData?.();
            }}
            className="px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-xs font-semibold text-white transition"
          >
            Confirm Reset
          </button>
        </div>
      </Modal>

      {/* Restore Rolling Snapshot Confirmation AlertDialog Modal (P-207) */}
      <Modal
        isOpen={Boolean(pendingRestoreSnapshot)}
        onClose={() => setPendingRestoreSnapshot(null)}
        role="alertdialog"
        ariaLabel="Confirm Restore Workspace Snapshot"
        dataTestId="confirm-restore-snapshot-modal"
        initialFocusRef={cancelRestoreSnapshotBtnRef}
        maxWidthClass="max-w-md"
        panelClassName="border-amber-500/40 space-y-4"
      >
        {pendingRestoreSnapshot && (
          <>
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                <AlertTriangle
                  className="w-4 h-4 text-amber-400"
                  aria-hidden="true"
                />
              </div>
              <div className="space-y-1.5 min-w-0">
                <h2 className="text-sm font-bold text-white">
                  Restore Workspace Snapshot?
                </h2>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Restoring{' '}
                  <span className="font-mono font-semibold text-indigo-300 break-all">
                    {pendingRestoreSnapshot.fileName}
                  </span>{' '}
                  will overwrite your current drawers, notes, flowcharts, and
                  settings. SideFlow will automatically save a pre-restore
                  safety snapshot first.
                </p>
                <div className="text-xs font-mono text-slate-400">
                  Saved:{' '}
                  {new Date(pendingRestoreSnapshot.createdAt).toLocaleString()}{' '}
                  •{' '}
                  {Math.max(
                    1,
                    Math.round(pendingRestoreSnapshot.sizeBytes / 1024)
                  )}{' '}
                  KB
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                ref={cancelRestoreSnapshotBtnRef}
                type="button"
                data-testid="cancel-restore-snapshot-btn"
                onClick={() => setPendingRestoreSnapshot(null)}
                className="min-h-[32px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-500/80 text-xs font-medium text-slate-200 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-restore-snapshot-btn"
                onClick={() =>
                  void handleConfirmRestoreSnapshot(
                    pendingRestoreSnapshot.fileName
                  )
                }
                className="min-h-[32px] px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-slate-950 transition"
              >
                Save Safety Snapshot &amp; Restore
              </button>
            </div>
          </>
        )}
      </Modal>
    </section>
  );
};

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Search,
  FolderPlus,
  Plus,
  UploadCloud,
  AppWindow,
  X,
  FolderSearch,
  Lock,
  Unlock,
  Image as ImageIcon,
  Activity,
  Trash2,
  Clock,
  FolderDown,
  Sparkles,
  ChevronsDownUp,
  ChevronsUpDown,
  AlertTriangle,
  Keyboard,
  Star,
} from 'lucide-react';
import {
  AccentColor,
  AppDrawer,
  AppItem,
  DockHoverEffect,
  DockIconSize,
  DrawerSortMode,
  NotifyFn,
  ShortcutConfig,
  SystemMetrics,
} from '../../types/sideflow';
import { readSharedStorage, useLocalStorage } from '../../hooks/useLocalStorage';
import { defaultShortcut } from '../../utils/defaults';
import {
  DYNAMIC_ICON_CATALOG,
  DYNAMIC_ICON_KEYS,
  DynamicIcon,
} from '../DynamicIcon';
import { Modal, acquireModalOpenGuard } from '../Modal';
import { colorMap } from './AppTile';
import { DrawerCard } from './DrawerCard';
import {
  MAX_WATCHED_FOLDERS,
  buildFolderDrawerApps,
  executeAppCommand,
  extractFilenameFromPath,
  fetchNativeFileIcon,
  formatQuickHotkeyBadge,
  generateShortcutIconDataUrl,
  inferAppMetaFromFilename,
  isAllowedAppUriScheme,
  isAppProcessRunning,
  isSafeAppIconUrl,
  isUncFolderPath,
  resolveDroppedFilePath,
  resolveShortcutMetadata,
  sortDrawerApps,
  splitCliArgs,
} from '../../utils/fileMeta';

export const MAX_CUSTOM_ICON_BYTES = 512 * 1024; // 512 KB

const ACCENT_SWATCH_OPTIONS: readonly {
  value: AccentColor;
  label: string;
  dotClass: string;
}[] = [
  { value: 'indigo', label: 'Indigo', dotClass: 'bg-indigo-500' },
  { value: 'cyan', label: 'Cyan', dotClass: 'bg-cyan-500' },
  { value: 'emerald', label: 'Emerald', dotClass: 'bg-emerald-500' },
  { value: 'amber', label: 'Amber', dotClass: 'bg-amber-500' },
  { value: 'rose', label: 'Rose', dotClass: 'bg-rose-500' },
  { value: 'purple', label: 'Purple', dotClass: 'bg-purple-500' },
];

interface AppFormErrors {
  name?: string;
  cmd?: string;
  hotkey?: string;
  customIcon?: string;
}

function validateAppNameInput(rawName: string): string | undefined {
  if (!rawName.trim()) {
    return 'Application name is required (e.g., Visual Studio Code)';
  }
  return undefined;
}

function validateAppCommandInput(rawCmd: string): string | undefined {
  const trimmed = rawCmd.trim().replace(/^["']|["']$/g, '').trim();
  if (!trimmed) {
    return 'Enter an executable path (C:\\...\\app.exe), URL (https://...), or URI scheme (vscode://)';
  }
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('data:')
  ) {
    return 'Unsafe protocol blocked. Enter an executable path (C:\\...\\app.exe), URL (https://...), or URI scheme (vscode://)';
  }
  if (isUncFolderPath(trimmed)) {
    return 'UNC network paths (\\\\server\\...) are blocked. Enter an executable path (C:\\...\\app.exe), URL (https://...), or URI scheme (vscode://)';
  }
  if (lower.startsWith('http://') || lower.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.hostname) return undefined;
    } catch {
      // fall through to error
    }
    return 'Enter an executable path (C:\\...\\app.exe), URL (https://...), or URI scheme (vscode://)';
  }
  if (/^shell:\S+$/i.test(trimmed)) {
    return undefined;
  }
  if (
    /^[A-Za-z]:[\\/].+/.test(trimmed) ||
    /^\/[^/].*/.test(trimmed) ||
    /^(?:\.{1,2}[\\/]|[^\\/:*?"<>|]+[\\/]).+/.test(trimmed) ||
    /^[^\\/:*?"<>|]+\.[A-Za-z0-9-]{1,12}$/.test(trimmed)
  ) {
    return undefined;
  }
  if (
    /^[A-Za-z][A-Za-z0-9+.-]+:\/\/\S*$/.test(trimmed) ||
    /^mailto:\S+$/i.test(trimmed) ||
    /^ms-[A-Za-z0-9-]+:(?:\/\/\S*|\S*)$/i.test(trimmed) ||
    /^[A-Za-z][A-Za-z0-9+.-]+:\S+$/.test(trimmed)
  ) {
    if (!isAllowedAppUriScheme(trimmed)) {
      return 'Unsupported URI scheme. Enter an executable path (C:\\...\\app.exe), URL (https://...), or allowed URI scheme (vscode://, figma://, slack://, etc.)';
    }
    return undefined;
  }
  return 'Enter an executable path (C:\\...\\app.exe), URL (https://...), or URI scheme (vscode://)';
}

function validateCustomIconUrlInput(rawUrl: string): string | undefined {
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  if (!isSafeAppIconUrl(trimmed)) {
    return 'Enter a valid http(s)://, data:image/*, blob:, or cached icon URL';
  }
  return undefined;
}

function normalizeHotkeyCombo(raw: string): string | null {
  const parts = raw
    .split('+')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (parts.length === 0) return null;

  const mods = new Set<string>();
  let mainKey: string | null = null;
  for (const part of parts) {
    if (part === 'ctrl' || part === 'control') {
      mods.add('ctrl');
    } else if (part === 'alt' || part === 'option') {
      mods.add('alt');
    } else if (part === 'shift') {
      mods.add('shift');
    } else if (
      part === 'meta' ||
      part === 'cmd' ||
      part === 'command' ||
      part === 'super'
    ) {
      mods.add('meta');
    } else if (mainKey === null) {
      mainKey = part === 'spacebar' || part === ' ' ? 'space' : part;
    } else {
      return null;
    }
  }
  if (!mainKey) return null;
  const isFunctionKey = /^f([1-9]|1[0-2])$/i.test(mainKey);
  if (mods.size === 0 && !isFunctionKey) return null;
  const orderedMods = ['ctrl', 'alt', 'shift', 'meta'].filter((m) =>
    mods.has(m)
  );
  return orderedMods.length > 0
    ? `${orderedMods.join('+')}+${mainKey}`
    : mainKey;
}

function shortcutConfigToNormalizedCombo(
  cfg?: ShortcutConfig | null
): string | null {
  if (!cfg) return null;
  if (cfg.label) {
    const fromLabel = normalizeHotkeyCombo(cfg.label);
    if (fromLabel) return fromLabel;
  }
  const mods: string[] = [];
  if (cfg.ctrl) mods.push('ctrl');
  if (cfg.alt) mods.push('alt');
  if (cfg.shift) mods.push('shift');
  let keyPart = (cfg.key || '').trim().toLowerCase();
  if (keyPart === ' ' || keyPart === 'spacebar' || cfg.code === 'Space') {
    keyPart = 'space';
  } else if (cfg.code && /^(?:Digit|Numpad)([0-9])$/.test(cfg.code)) {
    keyPart = cfg.code.replace(/^(?:Digit|Numpad)/, '');
  } else if (cfg.code && /^Key([A-Z])$/i.test(cfg.code)) {
    keyPart = cfg.code.slice(3).toLowerCase();
  }
  if (!keyPart) return null;
  return mods.length > 0 ? `${mods.join('+')}+${keyPart}` : keyPart;
}

function validateAppHotkeyInput(
  rawHotkey: string,
  drawers: AppDrawer[],
  editingAppId?: string
): string | undefined {
  const trimmed = rawHotkey.trim();
  if (!trimmed) return undefined;
  const normalized = normalizeHotkeyCombo(trimmed);
  if (!normalized) {
    return 'Use a modifier + key (e.g. Ctrl+Shift+V, Alt+1) or F1–F12';
  }
  if (normalized === 'ctrl+k' || normalized === 'meta+k') {
    return 'Ctrl+K is reserved for the Command Palette';
  }
  if (
    normalized === 'ctrl+1' ||
    normalized === 'ctrl+2' ||
    normalized === 'ctrl+3' ||
    normalized === 'ctrl+4'
  ) {
    return 'Ctrl+1..4 is reserved for switching tabs';
  }
  if (normalized === 'alt+u') {
    return 'Alt+U is reserved for Toast Undo';
  }
  const panelShortcut = readSharedStorage<ShortcutConfig>(
    'sideflow_shortcut',
    defaultShortcut
  );
  const panelCombo = shortcutConfigToNormalizedCombo(panelShortcut);
  if (panelCombo && normalized === panelCombo) {
    return `Hotkey conflicts with global SideFlow toggle (${
      panelShortcut.label || trimmed
    })`;
  }
  for (const d of drawers) {
    for (const app of d.apps) {
      if (app.id === editingAppId || !app.hotkey) continue;
      if (normalizeHotkeyCombo(app.hotkey) === normalized) {
        return `Hotkey conflicts with "${app.name}"`;
      }
    }
  }
  return undefined;
}

interface DockViewProps {
  drawers: AppDrawer[];
  onChangeDrawers: (updater: AppDrawer[] | ((prev: AppDrawer[]) => AppDrawer[])) => void;
  onNotify: NotifyFn;
  isLocked?: boolean;
  onToggleLock?: () => void;
  dockEffect?: DockHoverEffect;
  dockIconSize?: DockIconSize;
  isPanelOpen?: boolean;
  onRecordingAppHotkeyChange?: (recording: boolean) => void;
}

export const DockView: React.FC<DockViewProps> = ({
  drawers,
  onChangeDrawers,
  onNotify,
  isLocked: controlledLocked,
  onToggleLock,
  dockEffect = 'zoom',
  dockIconSize = 'normal',
  isPanelOpen = true,
  onRecordingAppHotkeyChange,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const drawersRef = useRef<AppDrawer[]>(drawers);
  drawersRef.current = drawers;
  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [onlyRunningFilter, setOnlyRunningFilter] = useState<boolean>(false);
  const [internalLocked, setInternalLocked] = useState(false);
  const [showDocklets, setShowDocklets] = useLocalStorage<boolean>(
    'sideflow_show_docklets',
    true
  );
  const [isRecordingAppHotkey, setIsRecordingAppHotkey] = useState(false);
  useEffect(() => {
    onRecordingAppHotkeyChange?.(isRecordingAppHotkey);
    return () => {
      onRecordingAppHotkeyChange?.(false);
    };
  }, [isRecordingAppHotkey, onRecordingAppHotkeyChange]);
  const [isTrashDragOver, setIsTrashDragOver] = useState(false);
  const [pendingDeleteDrawerId, setPendingDeleteDrawerId] = useState<
    string | null
  >(null);
  const cancelDeleteDrawerBtnRef = useRef<HTMLButtonElement | null>(null);
  const [folderErrors, setFolderErrors] = useState<Record<string, string>>({});

  // Live ObjectDock System Metrics & Running Processes state
  const [systemMetrics, setSystemMetrics] = useState<SystemMetrics>({
    cpuPercent: 18,
    memPercent: 46,
    memUsedGb: 14.7,
    memTotalGb: 32,
    uptimeHours: 16.4,
  });
  const [runningProcesses, setRunningProcesses] = useState<string[]>([
    'code.exe',
    'docker desktop.exe',
    'spotify.exe',
  ]);
  const [launchedAppIds, setLaunchedAppIds] = useState<string[]>([]);
  const [dockletTime, setDockletTime] = useState<string>(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );

  const isLocked =
    typeof controlledLocked === 'boolean' ? controlledLocked : internalLocked;

  const handleToggleLock = () => {
    if (onToggleLock) {
      onToggleLock();
    } else {
      setInternalLocked((prev) => !prev);
    }
    onNotify(
      !isLocked ? 'Dock Icons Locked' : 'Dock Icons Unlocked',
      'check',
      !isLocked
        ? 'Drag-and-drop reordering disabled'
        : 'Drag-and-drop reordering enabled'
    );
  };

  // Add / Edit App Modal state
  const [isAppModalOpen, setIsAppModalOpen] = useState(false);
  const [editingAppInfo, setEditingAppInfo] = useState<{
    drawerId: string;
    appId: string;
  } | null>(null);
  const [appName, setAppName] = useState('');
  const [appDrawerId, setAppDrawerId] = useState('');
  const [appCmd, setAppCmd] = useState('');
  const [appArgs, setAppArgs] = useState('');
  const [appIcon, setAppIcon] = useState('terminal');
  const [appColor, setAppColor] = useState<AccentColor>('indigo');
  const [appCustomIconUrl, setAppCustomIconUrl] = useState('');
  const [appHotkey, setAppHotkey] = useState('');
  const [appFavorite, setAppFavorite] = useState(false);
  const [appFormErrors, setAppFormErrors] = useState<AppFormErrors>({});
  const [appHotkeyHint, setAppHotkeyHint] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  // New Drawer Modal state
  const [isDrawerModalOpen, setIsDrawerModalOpen] = useState(false);
  const [newDrawerTitle, setNewDrawerTitle] = useState('');
  const [newDrawerFolder, setNewDrawerFolder] = useState('');
  const [newDrawerError, setNewDrawerError] = useState<string | null>(null);
  const [isSavingNewDrawer, setIsSavingNewDrawer] = useState(false);

  // File input refs for browser fallback
  const drawerFileInputRef = useRef<HTMLInputElement>(null);
  const modalFileInputRef = useRef<HTMLInputElement>(null);
  const customIconInputRef = useRef<HTMLInputElement>(null);
  const [targetBrowseDrawerId, setTargetBrowseDrawerId] = useState<string | null>(
    null
  );
  const lastProcessSignatureRef = useRef<string>('');

  const refreshSystemTelemetry = useCallback(async () => {
    const nextTime = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
    setDockletTime((prev) => (prev === nextTime ? prev : nextTime));
    if (window.sideflow?.getSystemMetrics) {
      try {
        const m = await window.sideflow.getSystemMetrics();
        if (m && typeof m.cpuPercent === 'number') {
          setSystemMetrics((prev) =>
            prev &&
            prev.cpuPercent === m.cpuPercent &&
            prev.memPercent === m.memPercent
              ? prev
              : m
          );
        }
      } catch {
        // Ignore telemetry error
      }
    }
    if (window.sideflow?.getRunningProcesses) {
      try {
        const procs = await window.sideflow.getRunningProcesses();
        if (Array.isArray(procs) && procs.length > 0) {
          const normalized = Array.from(
            new Set(
              procs
                .map((p) => String(p).toLowerCase().trim())
                .filter(Boolean)
            )
          ).sort();
          const signature = normalized.join('\n');
          if (signature !== lastProcessSignatureRef.current) {
            lastProcessSignatureRef.current = signature;
            setRunningProcesses(procs);
          }
        }
      } catch {
        // Ignore process list error
      }
    }
  }, []);

  useEffect(() => {
    if (!isPanelOpen) return;
    refreshSystemTelemetry();
    const interval = window.setInterval(refreshSystemTelemetry, 10000);
    return () => window.clearInterval(interval);
  }, [isPanelOpen, refreshSystemTelemetry]);

  const [isCustomIconOpen, setIsCustomIconOpen] = useState(false);

  const filterText = searchQuery.toLowerCase().trim();

  const matchesAppFilter = useCallback(
    (app: AppItem) => {
      const matchesText =
        !filterText ||
        app.name.toLowerCase().includes(filterText) ||
        app.cmd.toLowerCase().includes(filterText);
      if (!matchesText) return false;
      if (onlyRunningFilter) {
        return isAppProcessRunning(app, runningProcesses, launchedAppIds);
      }
      return true;
    },
    [filterText, onlyRunningFilter, runningProcesses, launchedAppIds]
  );

  const favoriteApps: { app: AppItem; drawerId: string }[] = [];
  drawers.forEach((d) => {
    d.apps.forEach((a) => {
      if (a.favorite && matchesAppFilter(a)) {
        favoriteApps.push({ app: a, drawerId: d.id });
      }
    });
  });

  // Calculate visible drawers and total matching apps
  const isFiltering = Boolean(filterText || onlyRunningFilter);
  const visibleDrawers = drawers.filter(
    (d) => activeFilter === 'all' || activeFilter === d.id
  );
  const totalApps = visibleDrawers.reduce((sum, d) => {
    const matched = d.apps.filter(matchesAppFilter);
    return sum + matched.length;
  }, 0);

  // Build ordered visible apps and Alt+1..Alt+9 quick-launch hotkey map
  const orderedVisibleApps: AppItem[] = [];
  visibleDrawers.forEach((d) => {
    const matched = d.apps.filter(matchesAppFilter);
    const effectiveCollapsed =
      d.collapsed && !(isFiltering && matched.length > 0);
    if (effectiveCollapsed) return;
    const sorted = sortDrawerApps(matched, d.sortBy);
    orderedVisibleApps.push(...sorted);
  });

  const quickHotkeyMap: Record<string, string> = {};
  orderedVisibleApps.slice(0, 9).forEach((app, idx) => {
    const badge = formatQuickHotkeyBadge(idx, app.hotkey);
    if (badge) {
      quickHotkeyMap[app.id] = badge;
    }
  });

  const enrichAppsWithNativeIcons = (drawerId: string, appsToEnrich: AppItem[]) => {
    if (
      appsToEnrich.length === 0 ||
      (!window.sideflow?.resolveShortcutItem &&
        !window.sideflow?.extractFileIcon)
    ) {
      return;
    }

    void Promise.allSettled(
      appsToEnrich.map(async (item) => {
        if (window.sideflow?.resolveShortcutItem) {
          const resolved = await window.sideflow.resolveShortcutItem(item.cmd);
          if (!resolved) return null;
          return {
            id: item.id,
            cmd: resolved.cmd,
            args: resolved.args,
            customIconUrl: resolved.iconDataUrl || undefined,
          };
        }
        const iconUrl = await fetchNativeFileIcon(item.cmd);
        if (!iconUrl) return null;
        return {
          id: item.id,
          cmd: undefined,
          args: undefined,
          customIconUrl: iconUrl,
        };
      })
    ).then((results) => {
      const updatesById = new Map<
        string,
        { cmd?: string; args?: string; customIconUrl?: string }
      >();
      for (const result of results) {
        if (result.status === 'fulfilled' && result.value) {
          updatesById.set(result.value.id, result.value);
        }
      }
      if (updatesById.size === 0) return;

      onChangeDrawers((prev) =>
        prev.map((d) =>
          d.id === drawerId
            ? {
                ...d,
                apps: d.apps.map((a) => {
                  const patch = updatesById.get(a.id);
                  if (!patch) return a;
                  return {
                    ...a,
                    ...(patch.cmd ? { cmd: patch.cmd } : {}),
                    ...(patch.args ? { args: patch.args } : {}),
                    ...(patch.customIconUrl
                      ? { customIconUrl: patch.customIconUrl }
                      : {}),
                  };
                }),
              }
            : d
        )
      );
    });
  };

  const allDrawersCollapsed =
    visibleDrawers.length > 0 && visibleDrawers.every((d) => d.collapsed);

  const handleToggleCollapseAllDrawers = () => {
    const nextCollapsed = !allDrawersCollapsed;
    onChangeDrawers((prev) =>
      prev.map((d) =>
        activeFilter === 'all' || activeFilter === d.id
          ? { ...d, collapsed: nextCollapsed }
          : d
      )
    );
    onNotify(
      nextCollapsed ? 'Collapsed All Drawers' : 'Expanded All Drawers',
      'check',
      nextCollapsed
        ? `${visibleDrawers.length} drawers collapsed`
        : `${visibleDrawers.length} drawers expanded`
    );
  };

  const handleToggleCollapse = (drawerId: string) => {
    onChangeDrawers((prev) =>
      prev.map((d) => (d.id === drawerId ? { ...d, collapsed: !d.collapsed } : d))
    );
  };

  const handleRequestDeleteDrawer = (drawerId: string) => {
    if (drawers.length <= 1 || isLocked) return;
    setPendingDeleteDrawerId(drawerId);
  };

  const handleConfirmDeleteDrawer = () => {
    if (!pendingDeleteDrawerId || drawers.length <= 1 || isLocked) {
      setPendingDeleteDrawerId(null);
      return;
    }
    const target = drawers.find((d) => d.id === pendingDeleteDrawerId);
    const deleteId = pendingDeleteDrawerId;
    setPendingDeleteDrawerId(null);
    onChangeDrawers((prev) => prev.filter((d) => d.id !== deleteId));
    if (activeFilter === deleteId) {
      setActiveFilter('all');
    }
    if (target) {
      onNotify(`Removed Drawer "${target.title}"`, 'check', 'Workspace updated');
    }
  };

  const handleRenameDrawer = (drawerId: string, newTitle: string) => {
    onChangeDrawers((prev) =>
      prev.map((d) => (d.id === drawerId ? { ...d, title: newTitle } : d))
    );
    onNotify(`Renamed Drawer to "${newTitle}"`, 'check', 'Drawer updated');
  };

  const handleChangeSort = (drawerId: string, sortBy: DrawerSortMode) => {
    const target = drawers.find((d) => d.id === drawerId);
    onChangeDrawers((prev) =>
      prev.map((d) => (d.id === drawerId ? { ...d, sortBy } : d))
    );
    if (target) {
      onNotify(
        `Sorted "${target.title}"`,
        'check',
        `Order: ${sortBy.toUpperCase()}`
      );
    }
  };

  const handleSyncFolder = async (
    drawerId: string,
    options?: { silent?: boolean; overrideFolderPath?: string }
  ) => {
    const isSilent = Boolean(options?.silent);
    const target = drawersRef.current.find((d) => d.id === drawerId);
    const targetFolderPath = options?.overrideFolderPath ?? target?.folderPath;
    if (!target || !targetFolderPath) return;
    const previousApps = target.apps.map((a) => ({ ...a }));
    let folderApps: AppItem[];
    try {
      folderApps = await buildFolderDrawerApps(targetFolderPath);
    } catch (err) {
      const errMsg =
        err instanceof Error && err.message
          ? err.message
          : `Unable to read folder: ${targetFolderPath}`;
      setFolderErrors((prev) => ({ ...prev, [drawerId]: errMsg }));
      onNotify('Folder Sync Failed', 'zap', errMsg, { variant: 'error' });
      return;
    }

    setFolderErrors((prev) => {
      if (!prev[drawerId]) return prev;
      const next = { ...prev };
      delete next[drawerId];
      return next;
    });

    const existingByCmd = new Map<string, AppItem>();
    for (const existing of target.apps) {
      const normalizedCmd = existing.cmd.trim().toLowerCase();
      if (normalizedCmd && !existingByCmd.has(normalizedCmd)) {
        existingByCmd.set(normalizedCmd, existing);
      }
    }

    const scannedCmdSet = new Set<string>();
    const mergedApps: AppItem[] = folderApps.map((scanned) => {
      const normalizedCmd = scanned.cmd.trim().toLowerCase();
      scannedCmdSet.add(normalizedCmd);
      const existing = existingByCmd.get(normalizedCmd);
      if (!existing) return scanned;
      return {
        ...scanned,
        id: existing.id,
        name: existing.name || scanned.name,
        args: existing.args ?? scanned.args,
        icon: existing.icon || scanned.icon,
        color: existing.color || scanned.color,
        customIconUrl: existing.customIconUrl || scanned.customIconUrl,
        hotkey: existing.hotkey,
        favorite: existing.favorite,
      };
    });

    if (isSilent) {
      const prevSig = previousApps
        .map((a) => `${a.cmd.trim().toLowerCase()}|${a.name}`)
        .join('\n');
      const nextSig = mergedApps
        .map((a) => `${a.cmd.trim().toLowerCase()}|${a.name}`)
        .join('\n');
      if (prevSig === nextSig) {
        return;
      }
    }

    const prunedCount = previousApps.filter(
      (a) => !scannedCmdSet.has(a.cmd.trim().toLowerCase())
    ).length;

    onChangeDrawers((prev) =>
      prev.map((d) =>
        d.id === drawerId
          ? {
              ...d,
              ...(isSilent ? {} : { collapsed: false }),
              apps: mergedApps,
            }
          : d
      )
    );
    if (!isSilent) {
      onNotify(
        `Synced Folder "${target.title}"`,
        'folder-open',
        `${mergedApps.length} items from ${targetFolderPath}`,
        prunedCount > 0
          ? {
              durationMs: 6000,
              undoLabel: 'Undo',
              onUndo: () => {
                onChangeDrawers((prev) =>
                  prev.map((d) =>
                    d.id === drawerId ? { ...d, apps: previousApps } : d
                  )
                );
              },
            }
          : undefined
      );
    }
  };

  const handleRelinkFolder = async (drawerId: string) => {
    if (!window.sideflow?.openDirectoryDialog) {
      onNotify(
        'Folder Re-Link Unavailable',
        'info',
        'Use the SideFlow Desktop App to select a new local directory.',
        { variant: 'info' }
      );
      return;
    }
    const releaseBlurGuard = acquireModalOpenGuard();
    let pickedDir: string | null | undefined;
    try {
      pickedDir = await window.sideflow.openDirectoryDialog();
    } finally {
      releaseBlurGuard();
    }
    if (!pickedDir || !pickedDir.trim()) return;
    const trimmedDir = pickedDir.trim();
    if (isUncFolderPath(trimmedDir)) {
      const msg = 'UNC network paths (\\\\server\\...) are blocked for security';
      setFolderErrors((prev) => ({ ...prev, [drawerId]: msg }));
      onNotify('Folder Re-Link Blocked', 'zap', msg, { variant: 'error' });
      return;
    }
    onChangeDrawers((prev) =>
      prev.map((d) =>
        d.id === drawerId ? { ...d, folderPath: trimmedDir } : d
      )
    );
    await handleSyncFolder(drawerId, { overrideFolderPath: trimmedDir });
  };

  const handleSyncFolderRef = useRef(handleSyncFolder);
  handleSyncFolderRef.current = handleSyncFolder;

  const watchedFolderPaths = drawers
    .map((d) => d.folderPath?.trim() || '')
    .filter(Boolean);
  const watchedFoldersSignature = watchedFolderPaths.join('\n');

  useEffect(() => {
    if (!window.sideflow?.setWatchedFolders) return;
    const paths = watchedFoldersSignature
      ? watchedFoldersSignature.split('\n')
      : [];
    void Promise.resolve(window.sideflow.setWatchedFolders(paths)).catch(
      () => {}
    );
  }, [watchedFoldersSignature]);

  useEffect(() => {
    const unsub = window.sideflow?.onFolderDrawerChanged?.(({ folderPath }) => {
      const normalizedChanged = (folderPath || '')
        .trim()
        .replace(/[\\/]+$/, '')
        .toLowerCase();
      if (!normalizedChanged) return;
      for (const drawer of drawersRef.current) {
        const normalizedDrawerPath = (drawer.folderPath || '')
          .trim()
          .replace(/[\\/]+$/, '')
          .toLowerCase();
        if (normalizedDrawerPath === normalizedChanged) {
          void handleSyncFolderRef.current(drawer.id, { silent: true });
        }
      }
    });
    return () => unsub?.();
  }, []);

  const handleReorderDrawer = (sourceDrawerId: string, targetDrawerId: string) => {
    if (isLocked || sourceDrawerId === targetDrawerId) return;
    const sourceDrawer = drawers.find((d) => d.id === sourceDrawerId);
    onChangeDrawers((prev) => {
      const srcIdx = prev.findIndex((d) => d.id === sourceDrawerId);
      const tgtIdx = prev.findIndex((d) => d.id === targetDrawerId);
      if (srcIdx === -1 || tgtIdx === -1) return prev;
      const next = [...prev];
      const [moved] = next.splice(srcIdx, 1);
      next.splice(tgtIdx, 0, moved);
      return next;
    });
    if (sourceDrawer) {
      onNotify(
        `Reordered Drawer "${sourceDrawer.title}"`,
        'check',
        'Updated drawer tab order'
      );
    }
  };

  const handleMoveDrawer = (drawerId: string, direction: 'up' | 'down') => {
    if (isLocked) return;
    const targetDrawer = drawers.find((d) => d.id === drawerId);
    onChangeDrawers((prev) => {
      const idx = prev.findIndex((d) => d.id === drawerId);
      if (idx === -1) return prev;
      const nextIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(nextIdx, 0, moved);
      return next;
    });
    if (targetDrawer) {
      onNotify(
        `Moved "${targetDrawer.title}" ${direction === 'up' ? 'Up' : 'Down'}`,
        'check',
        'Updated drawer order'
      );
    }
  };

  const handleToggleFavoriteApp = (drawerId: string, appId: string) => {
    let targetAppName = 'App';
    let nextFav = false;
    onChangeDrawers((prev) =>
      prev.map((d) => {
        if (d.id !== drawerId) return d;
        return {
          ...d,
          apps: d.apps.map((a) => {
            if (a.id !== appId) return a;
            targetAppName = a.name;
            nextFav = !a.favorite;
            return { ...a, favorite: nextFav };
          }),
        };
      })
    );
    onNotify(
      nextFav
        ? `Pinned ${targetAppName} to Favorites`
        : `Removed ${targetAppName} from Favorites`,
      'star',
      nextFav ? 'Available in Quick Favorites bar' : 'Unstarred from top bar'
    );
  };

  const handleLaunchAllInDrawer = async (
    drawerId: string,
    appsToLaunch: AppItem[]
  ) => {
    if (appsToLaunch.length === 0) return;
    const targetDrawer = drawers.find((d) => d.id === drawerId);
    const idsToAdd = appsToLaunch.map((a) => a.id);
    setLaunchedAppIds((prev) => Array.from(new Set([...prev, ...idsToAdd])));
    onNotify(
      `Launched ${appsToLaunch.length} Apps from "${
        targetDrawer?.title || 'Drawer'
      }"`,
      'rocket',
      appsToLaunch.map((a) => a.name).join(', ')
    );
    for (const app of appsToLaunch) {
      await executeAppCommand(app.cmd, splitCliArgs(app.args));
    }
  };

  const handleReorderApp = (
    sourceDrawerId: string,
    draggedAppId: string,
    targetDrawerId: string,
    targetAppId?: string
  ) => {
    if (isLocked) return;
    const srcDrawer = drawers.find((d) => d.id === sourceDrawerId);
    const tgtDrawer = drawers.find((d) => d.id === targetDrawerId);
    const draggedApp = srcDrawer?.apps.find((a) => a.id === draggedAppId);
    if (!srcDrawer || !tgtDrawer || !draggedApp) return;

    if (sourceDrawerId === targetDrawerId && draggedAppId === targetAppId) {
      return;
    }

    onChangeDrawers((prev) => {
      if (sourceDrawerId === targetDrawerId) {
        return prev.map((d) => {
          if (d.id !== sourceDrawerId) return d;
          const remaining = d.apps.filter((a) => a.id !== draggedAppId);
          const targetIdx = targetAppId
            ? remaining.findIndex((a) => a.id === targetAppId)
            : -1;
          if (targetIdx === -1) {
            remaining.push(draggedApp);
          } else {
            remaining.splice(targetIdx, 0, draggedApp);
          }
          return { ...d, sortBy: 'manual', apps: remaining };
        });
      }

      return prev.map((d) => {
        if (d.id === sourceDrawerId) {
          return {
            ...d,
            apps: d.apps.filter((a) => a.id !== draggedAppId),
          };
        }
        if (d.id === targetDrawerId) {
          const nextApps = [...d.apps.filter((a) => a.id !== draggedAppId)];
          const targetIdx = targetAppId
            ? nextApps.findIndex((a) => a.id === targetAppId)
            : -1;
          if (targetIdx === -1) {
            nextApps.push(draggedApp);
          } else {
            nextApps.splice(targetIdx, 0, draggedApp);
          }
          return {
            ...d,
            collapsed: false,
            sortBy: 'manual',
            apps: nextApps,
          };
        }
        return d;
      });
    });

    if (sourceDrawerId !== targetDrawerId) {
      onNotify(
        `Moved ${draggedApp.name} to "${tgtDrawer.title}"`,
        'check',
        'Updated drawer assignment'
      );
    } else {
      onNotify(
        `Reordered ${draggedApp.name}`,
        'check',
        `In "${srcDrawer.title}"`
      );
    }
  };

  const handleMoveAppInDrawer = (
    drawerId: string,
    appId: string,
    direction: 'left' | 'right'
  ) => {
    if (isLocked) return;
    const targetDrawer = drawersRef.current.find((d) => d.id === drawerId);
    if (!targetDrawer) return;
    const baseApps =
      targetDrawer.sortBy && targetDrawer.sortBy !== 'manual'
        ? sortDrawerApps(targetDrawer.apps, targetDrawer.sortBy)
        : [...targetDrawer.apps];
    const visibleApps = baseApps.filter(matchesAppFilter);
    const visibleIdx = visibleApps.findIndex((a) => a.id === appId);
    if (visibleIdx === -1) return;
    const nextVisibleIdx = direction === 'left' ? visibleIdx - 1 : visibleIdx + 1;
    if (nextVisibleIdx < 0 || nextVisibleIdx >= visibleApps.length) return;

    const neighborId = visibleApps[nextVisibleIdx].id;
    const sourceBaseIdx = baseApps.findIndex((a) => a.id === appId);
    const targetBaseIdx = baseApps.findIndex((a) => a.id === neighborId);
    if (sourceBaseIdx === -1 || targetBaseIdx === -1) return;

    const nextApps = [...baseApps];
    const movedApp = nextApps[sourceBaseIdx];
    nextApps[sourceBaseIdx] = nextApps[targetBaseIdx];
    nextApps[targetBaseIdx] = movedApp;

    onChangeDrawers((prev) =>
      prev.map((d) =>
        d.id === drawerId ? { ...d, sortBy: 'manual', apps: nextApps } : d
      )
    );
    setLiveAnnouncement(
      `Moved ${movedApp.name} to position ${nextVisibleIdx + 1} of ${visibleApps.length}`
    );
  };

  const handleLaunchApp = useCallback(
    async (app: AppItem) => {
      setLaunchedAppIds((prev) =>
        prev.includes(app.id) ? prev : [...prev, app.id]
      );
      onNotify(`Launching ${app.name}...`, app.icon || 'rocket', app.cmd);
      const res = await executeAppCommand(app.cmd, splitCliArgs(app.args));
      if (res && !res.success && res.error) {
        onNotify(`Unable to Launch ${app.name}`, 'zap', res.error, {
          variant: 'error',
        });
      }
    },
    [onNotify]
  );

  // Alt + 1..9 Quick-Launch & Per-App Custom Hotkey Listener
  useEffect(() => {
    if (isAppModalOpen || isDrawerModalOpen) return;

    const handleQuickHotkey = (e: KeyboardEvent) => {
      if (document.body.hasAttribute('data-sideflow-modal-open')) return;
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditable) return;

      const pressedParts: string[] = [];
      if (e.ctrlKey) pressedParts.push('ctrl');
      if (e.altKey) pressedParts.push('alt');
      if (e.shiftKey) pressedParts.push('shift');
      if (e.metaKey) pressedParts.push('meta');
      const isFunctionKey = /^f([1-9]|1[0-2])$/i.test(e.key);
      if (pressedParts.length === 0 && !isFunctionKey) return;

      const digitMatch = e.code.match(/^(?:Digit|Numpad)([1-9])$/);
      const rawKey = digitMatch
        ? digitMatch[1]
        : e.key === ' ' || e.code === 'Space'
        ? 'space'
        : e.key.toLowerCase();
      if (['control', 'alt', 'shift', 'meta'].includes(rawKey)) return;
      const combo =
        pressedParts.length > 0 ? [...pressedParts, rawKey].join('+') : rawKey;

      // 1. Check custom per-app hotkeys across all drawers first
      for (const d of drawers) {
        const customMatch = d.apps.find(
          (a) => a.hotkey && normalizeHotkeyCombo(a.hotkey) === combo
        );
        if (customMatch) {
          e.preventDefault();
          handleLaunchApp(customMatch);
          return;
        }
      }

      // 2. Check Alt + 1..9 quick launch on visible apps
      if (e.altKey && !e.ctrlKey && !e.shiftKey && /^[1-9]$/.test(rawKey)) {
        const idx = parseInt(rawKey, 10) - 1;
        const targetApp = orderedVisibleApps[idx];
        if (targetApp) {
          e.preventDefault();
          handleLaunchApp(targetApp);
        }
      }
    };

    window.addEventListener('keydown', handleQuickHotkey);
    return () => window.removeEventListener('keydown', handleQuickHotkey);
  }, [
    isAppModalOpen,
    isDrawerModalOpen,
    drawers,
    orderedVisibleApps,
    handleLaunchApp,
  ]);

  const handleLaunchWithFile = async (
    app: AppItem,
    filePath: string,
    fileName: string
  ) => {
    setLaunchedAppIds((prev) =>
      prev.includes(app.id) ? prev : [...prev, app.id]
    );
    onNotify(
      `Opening ${fileName} with ${app.name}...`,
      app.icon || 'rocket',
      `${app.cmd} "${filePath}"`
    );
    const res = await executeAppCommand(app.cmd, [
      ...splitCliArgs(app.args),
      filePath,
    ]);
    if (res && !res.success && res.error) {
      onNotify(`Unable to Open ${fileName}`, 'zap', res.error, {
        variant: 'error',
      });
    }
  };

  const handleDeleteApp = (drawerId: string, appId: string) => {
    if (isLocked) return;
    const drawer = drawers.find((d) => d.id === drawerId);
    const appIndex = drawer?.apps.findIndex((a) => a.id === appId) ?? -1;
    const app = appIndex >= 0 ? drawer?.apps[appIndex] : undefined;
    onChangeDrawers((prev) =>
      prev.map((d) =>
        d.id === drawerId
          ? { ...d, apps: d.apps.filter((a) => a.id !== appId) }
          : d
      )
    );
    if (app) {
      const snapshot = { ...app };
      const restoreIdx = appIndex;
      onNotify(
        `Removed ${app.name}`,
        'check',
        `From ${drawer?.title || 'Drawer'}`,
        {
          variant: 'info',
          undoLabel: 'Undo',
          onUndo: () => {
            onChangeDrawers((prev) =>
              prev.map((d) => {
                if (d.id !== drawerId) return d;
                if (d.apps.some((a) => a.id === snapshot.id)) return d;
                const nextApps = [...d.apps];
                nextApps.splice(Math.min(restoreIdx, nextApps.length), 0, snapshot);
                return { ...d, apps: nextApps };
              })
            );
          },
        }
      );
    }
  };

  const handleTrashDrop = (e: React.DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsTrashDragOver(false);
    if (isLocked) {
      onNotify('Dock Icons Locked', 'zap', 'Unlock dock icons before removing', {
        variant: 'warning',
      });
      return;
    }
    const internalPayload = e.dataTransfer?.getData('application/x-sideflow-app');
    if (!internalPayload) return;
    try {
      const parsed = JSON.parse(internalPayload) as {
        appId?: string;
        sourceDrawerId?: string;
      };
      if (parsed.appId && parsed.sourceDrawerId) {
        const srcDrawerId = parsed.sourceDrawerId;
        const srcDrawer = drawers.find((d) => d.id === srcDrawerId);
        const appIndex =
          srcDrawer?.apps.findIndex((a) => a.id === parsed.appId) ?? -1;
        const app = appIndex >= 0 ? srcDrawer?.apps[appIndex] : undefined;
        onChangeDrawers((prev) =>
          prev.map((d) =>
            d.id === srcDrawerId
              ? { ...d, apps: d.apps.filter((a) => a.id !== parsed.appId) }
              : d
          )
        );
        if (app) {
          const snapshot = { ...app };
          const restoreIdx = appIndex;
          onNotify(
            `Moved "${app.name}" to Recycle Bin`,
            'check',
            `Removed from ${srcDrawer?.title || 'Dock'}`,
            {
              variant: 'info',
              undoLabel: 'Undo',
              onUndo: () => {
                onChangeDrawers((prev) =>
                  prev.map((d) => {
                    if (d.id !== srcDrawerId) return d;
                    if (d.apps.some((a) => a.id === snapshot.id)) return d;
                    const nextApps = [...d.apps];
                    nextApps.splice(
                      Math.min(restoreIdx, nextApps.length),
                      0,
                      snapshot
                    );
                    return { ...d, apps: nextApps };
                  })
                );
              },
            }
          );
        }
      }
    } catch {
      // ignore
    }
  };

  const handleDropItems = (drawerId: string, newApps: AppItem[]) => {
    const targetDrawer = drawers.find((d) => d.id === drawerId);
    if (!targetDrawer) return;

    onChangeDrawers((prev) =>
      prev.map((d) =>
        d.id === drawerId
          ? { ...d, collapsed: false, apps: [...d.apps, ...newApps] }
          : d
      )
    );

    enrichAppsWithNativeIcons(drawerId, newApps);

    onNotify(
      `Added ${newApps.length} item${newApps.length > 1 ? 's' : ''} to "${targetDrawer.title}"`,
      'check',
      'Ready for one-click launch'
    );
  };

  const handleBrowseFilesForDrawer = async (drawerId: string) => {
    if (window.sideflow?.openFileDialog) {
      const releaseBlurGuard = acquireModalOpenGuard();
      let filePaths: string[] | null | undefined;
      try {
        filePaths = await window.sideflow.openFileDialog();
      } finally {
        releaseBlurGuard();
      }
      if (!filePaths || filePaths.length === 0) return;

      const newApps: AppItem[] = filePaths.map((fp) => {
        const meta = inferAppMetaFromFilename(fp);
        return {
          id: `app-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: meta.name,
          cmd: fp,
          icon: meta.icon,
          color: meta.color,
          customIconUrl: generateShortcutIconDataUrl(meta.name, meta.color),
        };
      });
      handleDropItems(drawerId, newApps);
      return;
    }

    setTargetBrowseDrawerId(drawerId);
    if (drawerFileInputRef.current) {
      drawerFileInputRef.current.value = '';
      drawerFileInputRef.current.click();
    }
  };

  const handleDrawerFileInputChange = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !targetBrowseDrawerId) return;

    const newApps: AppItem[] = Array.from(files).map((file) => {
      const nativePath = resolveDroppedFilePath(file, 'C:\\Program Files');
      const meta = inferAppMetaFromFilename(file.name);
      return {
        id: `app-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: meta.name,
        cmd: nativePath,
        icon: meta.icon,
        color: meta.color,
        customIconUrl: generateShortcutIconDataUrl(meta.name, meta.color),
      };
    });

    const targetDrawer = drawers.find((d) => d.id === targetBrowseDrawerId);
    onChangeDrawers((prev) =>
      prev.map((d) =>
        d.id === targetBrowseDrawerId
          ? { ...d, collapsed: false, apps: [...d.apps, ...newApps] }
          : d
      )
    );

    enrichAppsWithNativeIcons(targetBrowseDrawerId, newApps);

    if (targetDrawer) {
      onNotify(
        `Added ${files.length} local file(s) to "${targetDrawer.title}"`,
        'folder-plus',
        'Saved to Dock Drawer'
      );
    }
  };

  const openAddAppModal = () => {
    setEditingAppInfo(null);
    setAppName('');
    const defaultDrawerId =
      activeFilter !== 'all' && drawers.some((d) => d.id === activeFilter)
        ? activeFilter
        : drawers[0]?.id || '';
    setAppDrawerId(defaultDrawerId);
    setAppCmd('');
    setAppArgs('');
    setAppIcon('terminal');
    setAppColor('indigo');
    setAppCustomIconUrl('');
    setAppHotkey('');
    setAppFavorite(false);
    setAppFormErrors({});
    setAppHotkeyHint(null);
    setIsCustomIconOpen(false);
    setIsRecordingAppHotkey(false);
    setIsAppModalOpen(true);
  };

  const openEditAppModal = (app: AppItem, drawerId: string) => {
    setEditingAppInfo({ drawerId, appId: app.id });
    setAppName(app.name);
    setAppDrawerId(drawerId);
    setAppCmd(app.cmd);
    setAppArgs(app.args || '');
    setAppIcon(app.icon || 'terminal');
    setAppColor(app.color || 'indigo');
    setAppCustomIconUrl(app.customIconUrl || '');
    setAppHotkey(app.hotkey || '');
    setAppFavorite(Boolean(app.favorite));
    setAppFormErrors({});
    setAppHotkeyHint(null);
    setIsCustomIconOpen(false);
    setIsRecordingAppHotkey(false);
    setIsAppModalOpen(true);
  };

  const handlePopulateModalIcon = async () => {
    const meta = inferAppMetaFromFilename(appName || appCmd || 'Application');
    const fallbackUrl = generateShortcutIconDataUrl(
      appName.trim() || meta.name,
      appColor || meta.color
    );
    setAppCustomIconUrl(fallbackUrl);
    setAppFormErrors((prev) => ({ ...prev, customIcon: undefined }));

    if (
      window.sideflow?.resolveShortcutItem ||
      window.sideflow?.extractFileIcon
    ) {
      const resolved = await resolveShortcutMetadata(
        appCmd || appName || 'Application',
        appName || undefined,
        appColor
      );
      if (!appName.trim() && resolved.name) {
        setAppName(resolved.name);
        setAppFormErrors((prev) => ({ ...prev, name: undefined }));
      }
      if (resolved.cmd && appCmd.trim().toLowerCase().endsWith('.lnk')) {
        setAppCmd(resolved.cmd);
        setAppFormErrors((prev) => ({ ...prev, cmd: undefined }));
        if (resolved.args) {
          setAppArgs(resolved.args);
        }
      }
      setAppCustomIconUrl(resolved.customIconUrl);
    }
  };

  const handleModalBrowseClick = async () => {
    if (window.sideflow?.openFileDialog) {
      const filePaths = await window.sideflow.openFileDialog();
      if (filePaths && filePaths.length > 0) {
        const pickedPath = filePaths[0];
        const filename = extractFilenameFromPath(pickedPath);
        const meta = inferAppMetaFromFilename(filename);
        if (!appName.trim()) {
          setAppName(meta.name);
        }
        setAppCmd(pickedPath);
        setAppArgs('');
        setAppIcon(meta.icon);
        setAppColor(meta.color);
        setAppFormErrors((prev) => ({
          ...prev,
          name: undefined,
          cmd: validateAppCommandInput(pickedPath),
          customIcon: undefined,
        }));
        const resolved = await resolveShortcutMetadata(
          pickedPath,
          appName.trim() || meta.name,
          meta.color
        );
        if (resolved.cmd) {
          setAppCmd(resolved.cmd);
          setAppFormErrors((prev) => ({
            ...prev,
            cmd: validateAppCommandInput(resolved.cmd),
          }));
        }
        if (resolved.args) {
          setAppArgs(resolved.args);
        }
        setAppCustomIconUrl(resolved.customIconUrl);
      }
      return;
    }

    if (modalFileInputRef.current) {
      modalFileInputRef.current.value = '';
      modalFileInputRef.current.click();
    }
  };

  const handleModalFileInputChange = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const nativePath = resolveDroppedFilePath(file, 'C:\\Program Files');
    const meta = inferAppMetaFromFilename(file.name);
    const nextName = appName.trim() || meta.name;
    if (!appName.trim()) {
      setAppName(meta.name);
    }
    setAppCmd(nativePath);
    setAppArgs('');
    setAppIcon(meta.icon);
    setAppColor(meta.color);
    setAppCustomIconUrl(generateShortcutIconDataUrl(nextName, meta.color));
    setAppFormErrors((prev) => ({
      ...prev,
      name: undefined,
      cmd: validateAppCommandInput(nativePath),
      customIcon: undefined,
    }));
    resolveShortcutMetadata(nativePath, nextName, meta.color).then((resolved) => {
      if (resolved.cmd) {
        setAppCmd(resolved.cmd);
        setAppFormErrors((prev) => ({
          ...prev,
          cmd: validateAppCommandInput(resolved.cmd),
        }));
      }
      if (resolved.args) {
        setAppArgs(resolved.args);
      }
      if (resolved.customIconUrl) {
        setAppCustomIconUrl(resolved.customIconUrl);
      }
    });
  };

  const handleCustomIconFileChange = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_CUSTOM_ICON_BYTES) {
      setAppFormErrors((prev) => ({
        ...prev,
        customIcon: 'Icon image must be under 512 KB',
      }));
      e.target.value = '';
      return;
    }
    setAppFormErrors((prev) => ({ ...prev, customIcon: undefined }));
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAppCustomIconUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveAppModal = () => {
    const nameErr = validateAppNameInput(appName);
    const cmdErr = validateAppCommandInput(appCmd);
    const hotkeyErr = validateAppHotkeyInput(
      appHotkey,
      drawers,
      editingAppInfo?.appId
    );
    const customIconErr = validateCustomIconUrlInput(appCustomIconUrl);
    if (nameErr || cmdErr || hotkeyErr || customIconErr) {
      setAppFormErrors((prev) => ({
        ...prev,
        name: nameErr,
        cmd: cmdErr,
        hotkey: hotkeyErr,
        customIcon: customIconErr ?? prev.customIcon,
      }));
      if (nameErr) {
        document.getElementById('new-app-name')?.focus();
      } else if (cmdErr) {
        document.getElementById('new-app-cmd')?.focus();
      } else if (customIconErr) {
        setIsCustomIconOpen(true);
        document.getElementById('new-app-custom-icon')?.focus();
      } else if (hotkeyErr) {
        document.getElementById('new-app-hotkey')?.focus();
      }
      return;
    }

    const trimmedName = appName.trim();
    const finalCmd = appCmd.trim();
    const finalArgs = appArgs.trim() || undefined;
    const finalCustomIcon = appCustomIconUrl.trim() || undefined;
    const finalHotkey = appHotkey.trim() || undefined;
    const targetDrawerId = appDrawerId || drawers[0]?.id;
    if (!targetDrawerId) return;

    if (editingAppInfo) {
      onChangeDrawers((prev) => {
        const updated = prev.map((d) => {
          if (d.id === editingAppInfo.drawerId && d.id !== targetDrawerId) {
            return {
              ...d,
              apps: d.apps.filter((a) => a.id !== editingAppInfo.appId),
            };
          }
          if (d.id === editingAppInfo.drawerId && d.id === targetDrawerId) {
            return {
              ...d,
              apps: d.apps.map((a) =>
                a.id === editingAppInfo.appId
                  ? {
                      ...a,
                      name: trimmedName,
                      cmd: finalCmd,
                      args: finalArgs,
                      icon: appIcon,
                      color: appColor,
                      customIconUrl: finalCustomIcon,
                      hotkey: finalHotkey,
                      favorite: appFavorite,
                    }
                  : a
              ),
            };
          }
          return d;
        });

        if (editingAppInfo.drawerId !== targetDrawerId) {
          return updated.map((d) =>
            d.id === targetDrawerId
              ? {
                  ...d,
                  apps: [
                    ...d.apps,
                    {
                      id: editingAppInfo.appId,
                      name: trimmedName,
                      cmd: finalCmd,
                      ...(finalArgs ? { args: finalArgs } : {}),
                      icon: appIcon,
                      color: appColor,
                      ...(finalCustomIcon ? { customIconUrl: finalCustomIcon } : {}),
                      ...(finalHotkey ? { hotkey: finalHotkey } : {}),
                      ...(appFavorite ? { favorite: true } : {}),
                    },
                  ],
                }
              : d
          );
        }
        return updated;
      });
      onNotify(`Updated ${trimmedName}`, 'check', finalCmd);
    } else {
      const newApp: AppItem = {
        id: `app-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: trimmedName,
        cmd: finalCmd,
        ...(finalArgs ? { args: finalArgs } : {}),
        icon: appIcon,
        color: appColor,
        ...(finalCustomIcon ? { customIconUrl: finalCustomIcon } : {}),
        ...(finalHotkey ? { hotkey: finalHotkey } : {}),
        ...(appFavorite ? { favorite: true } : {}),
      };
      onChangeDrawers((prev) =>
        prev.map((d) =>
          d.id === targetDrawerId
            ? { ...d, collapsed: false, apps: [...d.apps, newApp] }
            : d
        )
      );
      if (!finalCustomIcon) {
        enrichAppsWithNativeIcons(targetDrawerId, [newApp]);
      }
      onNotify(`Added ${trimmedName}`, 'check', finalCmd);
    }

    setIsAppModalOpen(false);
  };

  const handleBrowseNewDrawerFolder = async () => {
    setNewDrawerError(null);
    if (window.sideflow?.openDirectoryDialog) {
      const pickedDir = await window.sideflow.openDirectoryDialog();
      if (pickedDir) {
        setNewDrawerFolder(pickedDir);
        if (!newDrawerTitle.trim()) {
          setNewDrawerTitle(extractFilenameFromPath(pickedDir));
        }
      }
      return;
    }
    const fallbackDir = 'C:\\Users\\Local\\Projects';
    setNewDrawerFolder(fallbackDir);
    if (!newDrawerTitle.trim()) {
      setNewDrawerTitle('Projects');
    }
  };

  const handleSaveNewDrawer = async () => {
    const trimmedTitle = newDrawerTitle.trim();
    if (!trimmedTitle) return;
    const trimmedFolder = newDrawerFolder.trim();
    if (trimmedFolder && isUncFolderPath(trimmedFolder)) {
      setNewDrawerError(
        'UNC network paths (\\\\server\\...) are blocked for security'
      );
      return;
    }
    setNewDrawerError(null);
    let initialApps: AppItem[] = [];
    if (trimmedFolder) {
      setIsSavingNewDrawer(true);
      try {
        initialApps = await buildFolderDrawerApps(trimmedFolder);
      } catch (err) {
        setNewDrawerError(
          err instanceof Error && err.message
            ? err.message
            : `Unable to read folder: ${trimmedFolder}`
        );
        return;
      } finally {
        setIsSavingNewDrawer(false);
      }
    }

    const newDrawer: AppDrawer = {
      id: `drawer-${Date.now()}`,
      title: trimmedTitle,
      collapsed: false,
      apps: initialApps,
      ...(trimmedFolder ? { folderPath: trimmedFolder } : {}),
    };
    onChangeDrawers((prev) => [...prev, newDrawer]);
    setNewDrawerTitle('');
    setNewDrawerFolder('');
    setNewDrawerError(null);
    setIsDrawerModalOpen(false);
    onNotify(
      `Created Drawer "${trimmedTitle}"`,
      'folder-plus',
      trimmedFolder ? `Synced to ${trimmedFolder}` : 'Ready for apps'
    );
  };

  const handleSearchKeyDown = async (
    e: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (e.key === 'Escape' && searchQuery) {
      e.preventDefault();
      setSearchQuery('');
      return;
    }

    if (e.key === 'Enter' && filterText) {
      const rawQuery = searchQuery.trim();
      const isDirectUri =
        /^[a-zA-Z][a-zA-Z0-9+.-]+:/.test(rawQuery) &&
        (rawQuery.includes('://') ||
          rawQuery.startsWith('mailto:') ||
          rawQuery.startsWith('ms-calculator:'));

      // Check for exact match first when a URI is typed, otherwise substring match
      for (const drawer of visibleDrawers) {
        const match = drawer.apps.find((a) =>
          isDirectUri
            ? a.cmd.toLowerCase() === filterText
            : a.name.toLowerCase().includes(filterText) ||
              a.cmd.toLowerCase().includes(filterText)
        );
        if (match) {
          await handleLaunchApp(match);
          return;
        }
      }

      if (isDirectUri) {
        onNotify(`Launching ${rawQuery}...`, 'rocket', rawQuery);
        const res = await executeAppCommand(rawQuery);
        if (res && !res.success && res.error) {
          onNotify('Launch Failed', 'zap', res.error);
        }
      }
    }
  };

  return (
    <section
      id="tab-drawers"
      aria-label="ObjectDock App Drawers"
      className="tab-content flex-1 flex flex-col overflow-hidden p-4 gap-4"
    >
      <div
        role="status"
        aria-live="polite"
        data-testid="dock-live-announcement"
        className="sr-only"
      >
        {liveAnnouncement}
      </div>
      <h2 className="text-sm font-semibold text-white leading-tight">
        App Drawers
      </h2>
      {/* Search & Quick Add Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[110px]">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="app-search-input"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder="Filter apps or type to launch..."
            aria-label="Filter apps or type to launch"
            className="w-full bg-slate-950/70 border border-slate-500/80 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/40 rounded-xl pl-9 pr-8 py-2 text-xs text-white placeholder-slate-400 outline-none transition"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search query"
              title="Clear search (Esc)"
              className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[24px] min-h-[24px] sf-coarse-target flex items-center justify-center text-slate-400 hover:text-white rounded-full hover:bg-slate-800 transition"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
        <button
          type="button"
          aria-pressed={showDocklets}
          aria-label="Toggle ObjectDock Docklets"
          title={
            showDocklets
              ? 'Hide ObjectDock Docklets Bar'
              : 'Show ObjectDock Docklets Bar'
          }
          onClick={() => setShowDocklets((prev) => !prev)}
          className={`min-w-[28px] min-h-[28px] p-2 rounded-xl border text-xs font-medium flex items-center gap-1 transition shrink-0 ${
            showDocklets
              ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-300'
              : 'bg-slate-800 hover:bg-slate-700 border-slate-500/80 text-slate-300'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-pressed={isLocked}
          aria-label="Lock icon dragging"
          title={
            isLocked
              ? 'Dock icons locked (Click to unlock reordering)'
              : 'Lock icon dragging & deletion'
          }
          onClick={handleToggleLock}
          className={`min-w-[28px] min-h-[28px] p-2 rounded-xl border text-xs font-medium flex items-center gap-1 transition shrink-0 ${
            isLocked
              ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
              : 'bg-slate-800 hover:bg-slate-700 border-slate-500/80 text-slate-300'
          }`}
        >
          {isLocked ? (
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          aria-label="New Drawer"
          title="Create New App Drawer"
          onClick={() => {
            setNewDrawerTitle('');
            setNewDrawerFolder('');
            setNewDrawerError(null);
            setIsDrawerModalOpen(true);
          }}
          className="min-w-[28px] min-h-[28px] px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-500/80 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition shrink-0"
        >
          <FolderPlus className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
          <span className="cq-show-440">New Drawer</span>
        </button>
        <button
          type="button"
          aria-label="Add App"
          onClick={openAddAppModal}
          className="min-w-[28px] min-h-[28px] px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white flex items-center gap-1.5 transition shrink-0 shadow-lg shadow-indigo-600/20"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="cq-hide-360">Add App</span>
        </button>
      </div>

      {/* ObjectDock Built-In Docklets Bar (System Meter, Recycle Bin, Clock/Uptime, Downloads) */}
      {showDocklets && (
        <div
          id="objectdock-docklets-bar"
          data-testid="objectdock-docklets-bar"
          role="region"
          aria-label="ObjectDock Mini Docklets"
          className="cq-docklets-grid"
        >
          {/* 1. CPU & RAM System Meter Docklet */}
          <button
            type="button"
            data-testid="docklet-sys-meter"
            onClick={async () => {
              await refreshSystemTelemetry();
              onNotify(
                `System Load: CPU ${systemMetrics.cpuPercent}% • RAM ${systemMetrics.memPercent}%`,
                'cpu',
                `${systemMetrics.memUsedGb} GB / ${systemMetrics.memTotalGb} GB used`
              );
            }}
            title="ObjectDock System Meter Docklet (Click to refresh CPU & RAM telemetry)"
            className="p-2 rounded-xl bg-slate-950/75 hover:bg-slate-900 border border-slate-800/90 hover:border-indigo-500/40 flex items-center gap-2 text-left transition"
          >
            <div className="w-7 h-7 rounded-lg bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center text-indigo-300 shrink-0">
              <Activity className="w-3.5 h-3.5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-x-1 text-xs font-medium text-slate-200">
                <span>CPU {systemMetrics.cpuPercent}%</span>
                <span className="text-slate-400">RAM {systemMetrics.memPercent}%</span>
              </div>
              <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden mt-1 flex">
                <div
                  style={{ width: `${systemMetrics.cpuPercent}%` }}
                  className="bg-indigo-400 h-full transition-all"
                />
              </div>
            </div>
          </button>

          {/* 2. Recycle Bin Docklet (Supports Drag-and-Drop App Tile Deletion) */}
          <button
            type="button"
            data-testid="docklet-recycle-bin"
            onClick={async () => {
              const res = await executeAppCommand('shell:RecycleBinFolder');
              if (!res.success) {
                onNotify(
                  'Desktop App Required',
                  'info',
                  res.error ||
                    'Requires SideFlow Desktop App (.exe) to open OS shell folders',
                  { variant: 'warning' }
                );
                return;
              }
              onNotify(
                'Opening System Recycle Bin...',
                'folder-open',
                'shell:RecycleBinFolder'
              );
            }}
            onDragOver={(e) => {
              if (!isLocked) {
                e.preventDefault();
                setIsTrashDragOver(true);
              }
            }}
            onDragLeave={() => setIsTrashDragOver(false)}
            onDrop={handleTrashDrop}
            title="ObjectDock Recycle Bin Docklet (Click to open OS Recycle Bin, or drag & drop any app tile here to remove it)"
            className={`p-2 rounded-xl border flex items-center gap-2 text-left transition ${
              isTrashDragOver
                ? 'bg-rose-950/60 border-rose-400 ring-2 ring-rose-500/40'
                : 'bg-slate-950/75 hover:bg-slate-900 border-slate-800/90 hover:border-rose-500/40'
            }`}
          >
            <div className="w-7 h-7 rounded-lg bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-300 shrink-0">
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-slate-200 break-words leading-tight">
                Recycle Bin
              </div>
              <div className="text-xs text-slate-400 break-words leading-tight">
                {isTrashDragOver ? 'Drop tile to remove' : 'Open or drop tile'}
              </div>
            </div>
          </button>

          {/* 3. Clock & Uptime Docklet */}
          <button
            type="button"
            data-testid="docklet-clock"
            onClick={async () => {
              const stamp = new Date().toLocaleString();
              try {
                if (window.sideflow?.writeClipboardText) {
                  const ok = await window.sideflow.writeClipboardText(stamp);
                  if (!ok) {
                    throw new Error('Clipboard write failed');
                  }
                } else if (navigator.clipboard?.writeText) {
                  await navigator.clipboard.writeText(stamp);
                } else {
                  throw new Error(
                    'Clipboard access unavailable in this environment'
                  );
                }
                onNotify(
                  'Copied System Timestamp',
                  'check',
                  `${stamp} (Uptime: ${systemMetrics.uptimeHours}h)`
                );
              } catch (err) {
                onNotify(
                  'Clipboard Copy Failed',
                  'zap',
                  err instanceof Error && err.message
                    ? err.message
                    : 'Clipboard access unavailable in this environment',
                  { variant: 'error' }
                );
              }
            }}
            title="ObjectDock Clock & Uptime Docklet (Click to copy formatted timestamp)"
            className="p-2 rounded-xl bg-slate-950/75 hover:bg-slate-900 border border-slate-800/90 hover:border-cyan-500/40 flex items-center gap-2 text-left transition"
          >
            <div className="w-7 h-7 rounded-lg bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-300 shrink-0">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-mono font-semibold text-slate-200 break-words leading-tight">
                {dockletTime}
              </div>
              <div className="text-xs text-slate-400 break-words leading-tight">
                Up {systemMetrics.uptimeHours}h • Copy
              </div>
            </div>
          </button>

          {/* 4. Downloads Quick-Folder Docklet */}
          <button
            type="button"
            data-testid="docklet-downloads"
            onClick={async () => {
              const res = await executeAppCommand('shell:Downloads');
              if (!res.success) {
                onNotify(
                  'Desktop App Required',
                  'info',
                  res.error ||
                    'Requires SideFlow Desktop App (.exe) to open OS shell folders',
                  { variant: 'warning' }
                );
                return;
              }
              onNotify(
                'Opening Downloads Folder...',
                'folder-open',
                'shell:Downloads'
              );
            }}
            title="ObjectDock Downloads Folder Docklet (One-click open OS Downloads directory)"
            className="p-2 rounded-xl bg-slate-950/75 hover:bg-slate-900 border border-slate-800/90 hover:border-emerald-500/40 flex items-center gap-2 text-left transition"
          >
            <div className="w-7 h-7 rounded-lg bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-300 shrink-0">
              <FolderDown className="w-3.5 h-3.5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-slate-200 break-words leading-tight">
                Downloads
              </div>
              <div className="text-xs text-slate-400 break-words leading-tight">
                Quick OS Folder
              </div>
            </div>
          </button>
        </div>
      )}

      {/* ObjectDock Style Drawer Selector Pills (Supports Drag-and-Drop Reordering & Collapse All) */}
      <div
        id="drawer-tabs-bar"
        role="group"
        aria-label="Filter by drawer"
        className="flex flex-wrap items-center justify-between gap-2"
      >
        <div
          onWheel={(e) => {
            if (e.deltaY !== 0) {
              e.currentTarget.scrollLeft += e.deltaY;
            }
          }}
          className="flex-1 min-w-[160px] flex items-center gap-1.5 overflow-x-auto pb-1"
        >
          <button
            type="button"
            aria-pressed={activeFilter === 'all'}
            onClick={() => setActiveFilter('all')}
            className={`min-h-[28px] px-3 py-1 rounded-full text-xs font-medium transition shrink-0 ${
              activeFilter === 'all'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-800/80 text-slate-400 hover:text-white'
            }`}
          >
            All Drawers
          </button>
          {drawers.map((d) => (
            <button
              key={d.id}
              type="button"
              draggable={!isLocked}
              data-testid={`drawer-pill-${d.id}`}
              aria-pressed={activeFilter === d.id}
              onClick={() => setActiveFilter(d.id)}
              onDragStart={(e) => {
                if (isLocked) {
                  e.preventDefault();
                  return;
                }
                e.dataTransfer?.setData('application/x-sideflow-drawer', d.id);
              }}
              onDragOver={(e) => {
                if (!isLocked) {
                  e.preventDefault();
                }
              }}
              onDrop={(e) => {
                const srcDrawerId = e.dataTransfer?.getData(
                  'application/x-sideflow-drawer'
                );
                if (srcDrawerId) {
                  e.preventDefault();
                  e.stopPropagation();
                  handleReorderDrawer(srcDrawerId, d.id);
                }
              }}
              className={`min-h-[28px] px-3 py-1 rounded-full text-xs font-medium transition shrink-0 ${
                activeFilter === d.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-800/80 text-slate-400 hover:text-white'
              }`}
            >
              {d.title}
            </button>
          ))}
        </div>

        <div className="shrink-0 flex items-center gap-1.5">
          <button
            type="button"
            data-testid="filter-running-apps-btn"
            aria-pressed={onlyRunningFilter}
            onClick={() => setOnlyRunningFilter((prev) => !prev)}
            title="Filter drawers to show only currently running applications"
            className={`min-h-[28px] px-2.5 py-1 rounded-full text-xs font-medium flex items-center gap-1.5 transition shrink-0 ${
              onlyRunningFilter
                ? 'bg-emerald-600/30 border border-emerald-400/50 text-emerald-200'
                : 'bg-slate-800/80 text-slate-400 hover:text-white'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>Running</span>
          </button>

          <button
            type="button"
            data-testid="collapse-all-drawers-btn"
            aria-pressed={allDrawersCollapsed}
            aria-label={
              allDrawersCollapsed ? 'Expand all drawers' : 'Collapse all drawers'
            }
            title={
              allDrawersCollapsed
                ? 'Expand all drawers'
                : 'Collapse all drawers'
            }
            onClick={handleToggleCollapseAllDrawers}
            className="min-h-[28px] px-2.5 py-1 rounded-full bg-slate-800/90 hover:bg-slate-700 border border-slate-500/80 text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1 transition shrink-0"
          >
            {allDrawersCollapsed ? (
              <>
                <ChevronsUpDown className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                <span>Expand All</span>
              </>
            ) : (
              <>
                <ChevronsDownUp className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                <span>Collapse All</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Quick Favorites Strip (Shown when 1+ apps are starred) */}
      {favoriteApps.length > 0 && (
        <div
          data-testid="dock-favorites-bar"
          role="region"
          aria-label="Quick Favorites"
          className="px-3 py-2 rounded-2xl bg-amber-950/20 border border-amber-500/30 flex items-center gap-2 overflow-x-auto shrink-0"
        >
          <span className="text-xs font-semibold uppercase tracking-wider text-amber-300 flex items-center gap-1 shrink-0">
            <Star className="w-3 h-3 fill-current" aria-hidden="true" />
            <span>Favorites</span>
          </span>
          <div className="flex items-center gap-1.5">
            {favoriteApps.map(({ app }) => {
              const safeFavIcon = isSafeAppIconUrl(app.customIconUrl)
                ? app.customIconUrl
                : undefined;
              return (
                <button
                  key={`fav-chip-${app.id}`}
                  type="button"
                  data-testid={`favorite-chip-${app.id}`}
                  onClick={() => handleLaunchApp(app)}
                  title={`Quick Launch ${app.name} (${app.cmd})`}
                  className="min-h-[28px] sf-coarse-target px-2.5 py-1 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-500/80 hover:border-amber-400/50 text-xs text-slate-100 flex items-center gap-1.5 transition shrink-0"
                >
                  {safeFavIcon ? (
                    <img
                      src={safeFavIcon}
                      alt=""
                      className="w-3.5 h-3.5 object-contain shrink-0"
                    />
                  ) : (
                    <DynamicIcon
                      name={app.icon || 'app-window'}
                      className="w-3.5 h-3.5 text-amber-300"
                      aria-hidden="true"
                    />
                  )}
                  <span>{app.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Drawers Container */}
      <div
        id="drawers-list-container"
        className="flex-1 overflow-y-auto space-y-4 pr-1"
      >
        {(filterText || onlyRunningFilter) && totalApps === 0 && (
          <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 flex items-center justify-between gap-3">
            <div className="text-xs text-slate-300">
              {onlyRunningFilter && !filterText ? (
                'No running applications found.'
              ) : onlyRunningFilter && filterText ? (
                <>
                  No running applications match{' '}
                  <span className="font-mono text-indigo-300">
                    &quot;{searchQuery}&quot;
                  </span>
                  .
                </>
              ) : (
                <>
                  No applications match{' '}
                  <span className="font-mono text-indigo-300">
                    &quot;{searchQuery}&quot;
                  </span>
                  .
                </>
              )}
              {filterText &&
                /^[a-zA-Z][a-zA-Z0-9+.-]+:/.test(searchQuery.trim()) && (
                  <span className="block text-xs text-slate-400 mt-0.5">
                    Press{' '}
                    <kbd className="px-1 py-0.5 bg-slate-800 rounded text-[11px] text-indigo-300 font-mono">
                      Enter
                    </kbd>{' '}
                    to launch this URI directly.
                  </span>
                )}
            </div>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setOnlyRunningFilter(false);
              }}
              className="min-h-[28px] sf-coarse-target px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 shrink-0"
            >
              {onlyRunningFilter ? 'Clear Filters' : 'Clear Search'}
            </button>
          </div>
        )}

        {visibleDrawers.map((drawer) => {
          const matchedApps = drawer.apps.filter(matchesAppFilter);
          const sortedApps = sortDrawerApps(matchedApps, drawer.sortBy);
          const drawerIndex = drawers.findIndex((d) => d.id === drawer.id);
          const effectiveCollapsed =
            drawer.collapsed && !(isFiltering && matchedApps.length > 0);
          return (
            <DrawerCard
              key={drawer.id}
              drawer={drawer}
              filteredApps={sortedApps}
              isFiltering={isFiltering}
              effectiveCollapsed={effectiveCollapsed}
              otherDrawers={drawers
                .filter((d) => d.id !== drawer.id)
                .map((d) => ({ id: d.id, title: d.title }))}
              canDeleteDrawer={drawers.length > 1}
              isLocked={isLocked}
              dockEffect={dockEffect}
              dockIconSize={dockIconSize}
              runningProcesses={runningProcesses}
              launchedAppIds={launchedAppIds}
              quickHotkeyMap={quickHotkeyMap}
              onToggleCollapse={handleToggleCollapse}
              onDeleteDrawer={handleRequestDeleteDrawer}
              onRenameDrawer={handleRenameDrawer}
              onChangeSort={handleChangeSort}
              onSyncFolder={handleSyncFolder}
              onRelinkFolder={handleRelinkFolder}
              folderError={folderErrors[drawer.id]}
              onClearFolderError={(id) =>
                setFolderErrors((prev) => {
                  if (!prev[id]) return prev;
                  const next = { ...prev };
                  delete next[id];
                  return next;
                })
              }
              onBrowseFiles={handleBrowseFilesForDrawer}
              onDropItems={handleDropItems}
              onLaunchApp={handleLaunchApp}
              onLaunchWithFile={handleLaunchWithFile}
              onReorderApp={handleReorderApp}
              onMoveAppInDrawer={handleMoveAppInDrawer}
              onDeleteApp={handleDeleteApp}
              onEditApp={openEditAppModal}
              onLaunchAll={handleLaunchAllInDrawer}
              onToggleFavoriteApp={handleToggleFavoriteApp}
              canMoveUp={drawerIndex > 0}
              canMoveDown={drawerIndex !== -1 && drawerIndex < drawers.length - 1}
              onMoveDrawer={handleMoveDrawer}
            />
          );
        })}
      </div>

      {/* Bottom Dock Status Footer */}
      <div className="px-3.5 py-2.5 rounded-xl bg-slate-950/60 border border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
        <span className="flex items-center gap-1.5">
          <UploadCloud
            className="w-3.5 h-3.5 text-indigo-400 shrink-0"
            aria-hidden="true"
          />
          <span>
            Drag &amp; drop Taskbar / Start Menu icons, <code className="text-slate-300 font-mono">.exe</code>,{' '}
            <code className="text-slate-300 font-mono">.lnk</code> shortcuts, or files
            into any drawer (or drop onto an app tile to open with)
          </span>
        </span>
        <span
          id="drawer-count-summary"
          aria-live="polite"
          className="font-mono text-slate-300 shrink-0 ml-2"
        >
          {drawers.length} Drawers • {totalApps} Apps
        </span>
      </div>

      {/* Hidden File Input for Drawer Browse Fallback */}
      <input
        ref={drawerFileInputRef}
        type="file"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        className="hidden"
        onChange={handleDrawerFileInputChange}
      />

      {/* Modal: Add / Edit App */}
      <Modal
        isOpen={isAppModalOpen}
        onClose={() => {
          setIsRecordingAppHotkey(false);
          setIsCustomIconOpen(false);
          setAppFormErrors({});
          setAppHotkeyHint(null);
          setIsAppModalOpen(false);
        }}
        onEscapeIntercept={() => {
          if (isRecordingAppHotkey) {
            setIsRecordingAppHotkey(false);
            setAppHotkeyHint(null);
            return true;
          }
          return false;
        }}
        ariaLabel={
          editingAppInfo
            ? 'Edit Application in Dock Drawer'
            : 'Add Application to Dock Drawer'
        }
        maxWidthClass="max-w-md"
        panelClassName="border-slate-700 space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <AppWindow className="w-4 h-4 text-indigo-400" aria-hidden="true" />
            <span>
              {editingAppInfo
                ? 'Edit Application in Dock Drawer'
                : 'Add Application to Dock Drawer'}
            </span>
          </h3>
          <button
            type="button"
            aria-label="Close modal"
            onClick={() => {
              setIsRecordingAppHotkey(false);
              setIsCustomIconOpen(false);
              setAppFormErrors({});
              setAppHotkeyHint(null);
              setIsAppModalOpen(false);
            }}
            className="w-7 h-7 sf-coarse-target rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Live Tile Visual Preview Strip */}
        <div
          data-testid="modal-app-tile-preview"
          className="px-3 py-2.5 rounded-xl bg-slate-950/90 border border-slate-800 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl border ${
                colorMap[appColor] || colorMap.indigo
              } flex items-center justify-center shrink-0 overflow-hidden shadow-inner`}
            >
              {isSafeAppIconUrl(appCustomIconUrl) ? (
                <img
                  src={appCustomIconUrl}
                  alt="Preview icon"
                  className="w-5 h-5 object-contain"
                />
              ) : (
                <DynamicIcon
                  name={appIcon || 'terminal'}
                  className="w-5 h-5"
                  aria-hidden="true"
                />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">
                {appName.trim() || 'Application Preview'}
              </div>
              <div className="text-xs font-mono text-slate-400 truncate">
                {appCmd.trim() || 'Select path or URI below...'}
              </div>
            </div>
          </div>
          {appHotkey.trim() && (
            <span className="px-2 py-0.5 rounded bg-slate-900 border border-indigo-500/40 text-[11px] font-mono text-indigo-300 shrink-0">
              {appHotkey.trim()}
            </span>
          )}
        </div>

        <div className="space-y-3">
          <div>
            <label
              htmlFor="new-app-name"
              className="text-xs text-slate-300 block mb-1"
            >
              Application Name{' '}
              <span className="text-rose-400" aria-hidden="true">
                *
              </span>
            </label>
            <input
              id="new-app-name"
              type="text"
              required
              autoFocus
              aria-invalid={appFormErrors.name ? 'true' : undefined}
              aria-describedby={
                appFormErrors.name ? 'new-app-name-error' : undefined
              }
              value={appName}
              onChange={(e) => {
                const val = e.target.value;
                setAppName(val);
                if (appFormErrors.name && !validateAppNameInput(val)) {
                  setAppFormErrors((prev) => ({ ...prev, name: undefined }));
                }
              }}
              onBlur={() =>
                setAppFormErrors((prev) => ({
                  ...prev,
                  name: validateAppNameInput(appName),
                }))
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveAppModal();
              }}
              placeholder="e.g., Visual Studio Code, Spotify, Obsidian"
              className={`w-full bg-slate-950 border rounded-xl px-3 py-2 text-xs text-white ${
                appFormErrors.name
                  ? 'border-rose-500 focus:ring-2 focus:ring-rose-500/40'
                  : 'border-slate-500/80'
              }`}
            />
            {appFormErrors.name && (
              <p
                id="new-app-name-error"
                role="alert"
                className="mt-1 text-xs text-rose-300 flex items-center gap-1.5"
              >
                <AlertTriangle
                  className="w-3.5 h-3.5 text-rose-400 shrink-0"
                  aria-hidden="true"
                />
                <span>{appFormErrors.name}</span>
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="new-app-drawer"
              className="text-xs text-slate-300 block mb-1"
            >
              Target Drawer Category
            </label>
            <select
              id="new-app-drawer"
              value={appDrawerId}
              onChange={(e) => setAppDrawerId(e.target.value)}
              className="w-full bg-slate-950 border border-slate-500/80 rounded-xl px-3 py-2 text-xs text-white"
            >
              {drawers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="new-app-cmd"
              className="text-xs text-slate-300 block mb-1"
            >
              Executable Path / Custom URI Protocol / URL{' '}
              <span className="text-rose-400" aria-hidden="true">
                *
              </span>
            </label>
            <div className="flex gap-1.5 min-w-0">
              <input
                id="new-app-cmd"
                type="text"
                required
                aria-invalid={appFormErrors.cmd ? 'true' : undefined}
                aria-describedby={
                  appFormErrors.cmd ? 'new-app-cmd-error' : undefined
                }
                value={appCmd}
                onChange={(e) => {
                  const val = e.target.value;
                  setAppCmd(val);
                  if (appFormErrors.cmd && !validateAppCommandInput(val)) {
                    setAppFormErrors((prev) => ({ ...prev, cmd: undefined }));
                  }
                }}
                onBlur={() =>
                  setAppFormErrors((prev) => ({
                    ...prev,
                    cmd: validateAppCommandInput(appCmd),
                  }))
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveAppModal();
                }}
                placeholder="vscode:// or C:\Program Files\App\app.exe or https://..."
                className={`flex-1 min-w-0 bg-slate-950 border rounded-xl px-3 py-2 text-xs font-mono text-indigo-300 ${
                  appFormErrors.cmd
                    ? 'border-rose-500 focus:ring-2 focus:ring-rose-500/40'
                    : 'border-slate-500/80'
                }`}
              />
              <button
                type="button"
                onClick={handleModalBrowseClick}
                title="Browse Local File"
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-500/80 text-xs text-slate-200 flex items-center gap-1 shrink-0"
              >
                <FolderSearch className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                <span>Browse</span>
              </button>
            </div>
            {appFormErrors.cmd && (
              <p
                id="new-app-cmd-error"
                role="alert"
                className="mt-1 text-xs text-rose-300 flex items-center gap-1.5"
              >
                <AlertTriangle
                  className="w-3.5 h-3.5 text-rose-400 shrink-0"
                  aria-hidden="true"
                />
                <span>{appFormErrors.cmd}</span>
              </p>
            )}
            <input
              ref={modalFileInputRef}
              type="file"
              tabIndex={-1}
              aria-hidden="true"
              className="hidden"
              onChange={handleModalFileInputChange}
            />
          </div>

          <div>
            <label
              htmlFor="new-app-args"
              className="text-xs text-slate-300 block mb-1"
            >
              Arguments (CLI Flags)
            </label>
            <input
              id="new-app-args"
              type="text"
              value={appArgs}
              onChange={(e) => setAppArgs(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveAppModal();
              }}
              placeholder="e.g., --profile-directory=Default --new-window"
              className="w-full min-w-0 bg-slate-950 border border-slate-500/80 rounded-xl px-3 py-2 text-xs font-mono text-slate-200"
            />
          </div>

          <div className="space-y-3">
            <div className="min-w-0">
              <label
                htmlFor="new-app-icon"
                className="text-xs text-slate-300 block mb-1"
              >
                Icon Style
              </label>
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  aria-hidden="true"
                  className="w-8 h-8 rounded-xl bg-slate-950 border border-slate-500/80 flex items-center justify-center shrink-0 text-indigo-300"
                >
                  <DynamicIcon
                    name={appIcon || 'terminal'}
                    className="w-4 h-4 shrink-0"
                    aria-hidden="true"
                  />
                </span>
                <select
                  id="new-app-icon"
                  value={appIcon}
                  onChange={(e) => setAppIcon(e.target.value)}
                  className="flex-1 min-w-0 bg-slate-950 border border-slate-500/80 rounded-xl px-2.5 py-2 text-xs text-white"
                >
                  {appIcon.trim() &&
                    !(DYNAMIC_ICON_KEYS as readonly string[]).includes(appIcon) && (
                      <option value={appIcon}>Custom ({appIcon})</option>
                    )}
                  {DYNAMIC_ICON_CATALOG.map((entry) => (
                    <option key={entry.key} value={entry.key}>
                      {entry.label}
                    </option>
                  ))}
                </select>
              </div>
              <div
                role="radiogroup"
                aria-label="Icon Style Swatches"
                data-testid="app-icon-swatch-grid"
                className="mt-2 grid grid-cols-6 gap-1.5"
              >
                {DYNAMIC_ICON_CATALOG.map((entry) => {
                  const selected = appIcon === entry.key;
                  return (
                    <button
                      key={entry.key}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={entry.label}
                      title={entry.label}
                      data-testid={`icon-swatch-${entry.key}`}
                      onClick={() => setAppIcon(entry.key)}
                      className={`min-h-[32px] sf-coarse-target rounded-lg border flex items-center justify-center transition ${
                        selected
                          ? 'bg-indigo-600/30 border-indigo-400 text-white ring-1 ring-indigo-400'
                          : 'bg-slate-950/80 border-slate-700/80 text-slate-300 hover:border-slate-500 hover:text-white'
                      }`}
                    >
                      <DynamicIcon
                        name={entry.key}
                        className="w-4 h-4"
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="min-w-0">
              <label
                htmlFor="new-app-color"
                className="text-xs text-slate-300 block mb-1"
              >
                Tile Accent
              </label>
              <select
                id="new-app-color"
                value={appColor}
                onChange={(e) => setAppColor(e.target.value as AccentColor)}
                className="w-full bg-slate-950 border border-slate-500/80 rounded-xl px-3 py-2 text-xs text-white"
              >
                {ACCENT_SWATCH_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <div
                role="radiogroup"
                aria-label="Tile Accent Swatches"
                data-testid="app-color-swatch-grid"
                className="mt-2 grid grid-cols-6 gap-1.5"
              >
                {ACCENT_SWATCH_OPTIONS.map((opt) => {
                  const selected = appColor === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={opt.label}
                      title={opt.label}
                      data-testid={`color-swatch-${opt.value}`}
                      onClick={() => setAppColor(opt.value)}
                      className={`min-h-[32px] sf-coarse-target rounded-lg border flex items-center justify-center transition ${
                        selected
                          ? 'bg-slate-800 border-white ring-1 ring-indigo-400'
                          : 'bg-slate-950/80 border-slate-700/80 hover:border-slate-500'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded-full ${opt.dotClass} border border-white/30`}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Progressive Disclosure for Custom Icon Image / Auto-Detect */}
          <details
            open={
              isCustomIconOpen ||
              Boolean(
                appCustomIconUrl || editingAppInfo || appFormErrors.customIcon
              )
            }
            onToggle={(e) =>
              setIsCustomIconOpen((e.currentTarget as HTMLDetailsElement).open)
            }
            className="rounded-xl bg-slate-950/60 border border-slate-800 px-3 py-2"
          >
            <summary className="text-xs font-medium text-slate-300 cursor-pointer select-none flex items-center justify-between">
              <span>Custom Icon Image / Auto-Detect (Optional)</span>
              {appCustomIconUrl && (
                <span className="text-xs font-mono text-emerald-400">
                  Custom active
                </span>
              )}
            </summary>
            <div className="pt-2 space-y-1.5">
              <label
                htmlFor="new-app-custom-icon"
                className="sr-only"
              >
                Custom Icon URL or Data URI (Optional)
              </label>
              <div className="flex items-center gap-1.5 flex-wrap">
                <input
                  id="new-app-custom-icon"
                  type="text"
                  aria-invalid={appFormErrors.customIcon ? 'true' : undefined}
                  aria-describedby={
                    appFormErrors.customIcon
                      ? 'new-app-custom-icon-error'
                      : undefined
                  }
                  value={appCustomIconUrl}
                  onChange={(e) => {
                    const val = e.target.value;
                    setAppCustomIconUrl(val);
                    if (
                      appFormErrors.customIcon &&
                      !validateCustomIconUrlInput(val)
                    ) {
                      setAppFormErrors((prev) => ({
                        ...prev,
                        customIcon: undefined,
                      }));
                    }
                  }}
                  onBlur={() =>
                    setAppFormErrors((prev) => ({
                      ...prev,
                      customIcon: validateCustomIconUrlInput(appCustomIconUrl),
                    }))
                  }
                  placeholder="https://.../icon.png or data:image/..."
                  className="flex-1 min-w-[140px] bg-slate-950 border border-slate-500/80 rounded-xl px-3 py-1.5 text-xs font-mono text-slate-300"
                />
                <button
                  type="button"
                  data-testid="populate-app-icon-btn"
                  aria-label="Populate shortcut or application icon"
                  onClick={handlePopulateModalIcon}
                  title="Auto-populate shortcut or application icon image from path/name"
                  className="px-2.5 py-1.5 rounded-xl bg-indigo-950/70 hover:bg-indigo-900/70 border border-indigo-500/40 text-xs text-indigo-200 flex items-center gap-1 shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5 text-indigo-400" aria-hidden="true" />
                  <span>Auto Icon</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (customIconInputRef.current) {
                      customIconInputRef.current.value = '';
                      customIconInputRef.current.click();
                    }
                  }}
                  title="Upload Custom PNG/ICO/SVG Image"
                  className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-500/80 text-xs text-slate-200 flex items-center gap-1 shrink-0"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                  <span>Upload</span>
                </button>
                {appCustomIconUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setAppCustomIconUrl('');
                      setAppFormErrors((prev) => ({
                        ...prev,
                        customIcon: undefined,
                      }));
                    }}
                    aria-label="Clear custom icon"
                    className="min-h-[28px] sf-coarse-target px-2 py-1.5 rounded-xl bg-slate-800 hover:bg-rose-950/60 text-xs text-slate-300 hover:text-rose-300"
                  >
                    Clear
                  </button>
                )}
              </div>
              {appFormErrors.customIcon && (
                <p
                  id="new-app-custom-icon-error"
                  role="alert"
                  className="text-xs text-rose-300 flex items-center gap-1.5"
                >
                  <AlertTriangle
                    className="w-3.5 h-3.5 text-rose-400 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{appFormErrors.customIcon}</span>
                </p>
              )}
              <input
                ref={customIconInputRef}
                type="file"
                accept=".png,.ico,.svg,.jpg,.jpeg,.webp,image/*"
                tabIndex={-1}
                aria-hidden="true"
                className="hidden"
                onChange={handleCustomIconFileChange}
              />
            </div>
          </details>

          <div>
            <label
              htmlFor="new-app-hotkey"
              className="text-xs text-slate-300 block mb-1"
            >
              Quick-Launch Hotkey (Optional)
            </label>
            <div className="flex items-center gap-1.5 min-w-0">
              <input
                id="new-app-hotkey"
                type="text"
                aria-invalid={appFormErrors.hotkey ? 'true' : undefined}
                aria-describedby={
                  appFormErrors.hotkey ? 'new-app-hotkey-error' : undefined
                }
                value={appHotkey}
                onChange={(e) => {
                  const val = e.target.value;
                  setAppHotkey(val);
                  if (
                    appFormErrors.hotkey &&
                    !validateAppHotkeyInput(val, drawers, editingAppInfo?.appId)
                  ) {
                    setAppFormErrors((prev) => ({ ...prev, hotkey: undefined }));
                  }
                }}
                onBlur={() =>
                  setAppFormErrors((prev) => ({
                    ...prev,
                    hotkey: validateAppHotkeyInput(
                      appHotkey,
                      drawers,
                      editingAppInfo?.appId
                    ),
                  }))
                }
                onKeyDown={(e) => {
                  if (!isRecordingAppHotkey) return;
                  e.preventDefault();
                  e.stopPropagation();
                  if (e.key === 'Escape') {
                    setIsRecordingAppHotkey(false);
                    setAppHotkeyHint(null);
                    return;
                  }
                  if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) {
                    return;
                  }
                  const isFunctionKey = /^F([1-9]|1[0-2])$/i.test(e.key);
                  if (
                    !e.ctrlKey &&
                    !e.altKey &&
                    !e.shiftKey &&
                    !e.metaKey &&
                    !isFunctionKey
                  ) {
                    setAppHotkeyHint(
                      'Hold Ctrl, Alt, Shift, or Meta + key (or Esc to cancel)'
                    );
                    return;
                  }
                  const mods: string[] = [];
                  if (e.ctrlKey) mods.push('Ctrl');
                  if (e.altKey) mods.push('Alt');
                  if (e.shiftKey) mods.push('Shift');
                  if (e.metaKey) mods.push('Meta');
                  const digitMatch = e.code.match(/^(?:Digit|Numpad)([0-9])$/);
                  const keyPart = digitMatch
                    ? digitMatch[1]
                    : e.key === ' ' || e.code === 'Space'
                    ? 'Space'
                    : isFunctionKey
                    ? e.key.toUpperCase()
                    : e.key.toUpperCase();
                  const nextCombo =
                    mods.length > 0 ? [...mods, keyPart].join('+') : keyPart;
                  setAppHotkey(nextCombo);
                  setIsRecordingAppHotkey(false);
                  setAppHotkeyHint(null);
                  setAppFormErrors((prev) => ({
                    ...prev,
                    hotkey: validateAppHotkeyInput(
                      nextCombo,
                      drawers,
                      editingAppInfo?.appId
                    ),
                  }));
                }}
                placeholder="e.g., Alt+1 or Ctrl+Shift+V"
                className={`flex-1 min-w-0 bg-slate-950 border rounded-xl px-3 py-2 text-xs font-mono text-indigo-300 ${
                  appFormErrors.hotkey
                    ? 'border-rose-500 focus:ring-2 focus:ring-rose-500/40'
                    : 'border-slate-500/80'
                }`}
              />
              <button
                type="button"
                aria-pressed={isRecordingAppHotkey}
                onClick={() => {
                  setAppHotkeyHint(null);
                  setIsRecordingAppHotkey((prev) => !prev);
                  document.getElementById('new-app-hotkey')?.focus();
                }}
                title="Click then press a modifier + key combination"
                className={`px-2.5 py-2 rounded-xl border text-xs flex items-center gap-1 shrink-0 transition ${
                  isRecordingAppHotkey
                    ? 'bg-rose-700 hover:bg-rose-800 border-rose-400 text-white'
                    : 'bg-slate-800 hover:bg-slate-700 border-slate-500/80 text-slate-200'
                }`}
              >
                <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isRecordingAppHotkey ? 'Press Keys...' : 'Record'}</span>
              </button>
            </div>
            {appHotkeyHint && (
              <p
                role="status"
                aria-live="polite"
                data-testid="new-app-hotkey-hint"
                className="mt-1 text-xs text-amber-300"
              >
                {appHotkeyHint}
              </p>
            )}
            {appFormErrors.hotkey && (
              <p
                id="new-app-hotkey-error"
                role="alert"
                className="mt-1 text-xs text-rose-300 flex items-center gap-1.5"
              >
                <AlertTriangle
                  className="w-3.5 h-3.5 text-rose-400 shrink-0"
                  aria-hidden="true"
                />
                <span>{appFormErrors.hotkey}</span>
              </p>
            )}
          </div>

          <label
            htmlFor="new-app-favorite"
            className="flex items-center gap-2.5 min-h-[28px] py-1 cursor-pointer select-none"
          >
            <input
              id="new-app-favorite"
              data-testid="new-app-favorite"
              type="checkbox"
              checked={appFavorite}
              onChange={(e) => setAppFavorite(e.target.checked)}
              className="w-4 h-4 rounded border border-slate-500/80 bg-slate-950 text-amber-400 accent-amber-400"
            />
            <span className="text-xs text-slate-200 flex items-center gap-1.5">
              <Star className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              <span>Pin to Favorites</span>
            </span>
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => {
              setIsRecordingAppHotkey(false);
              setIsCustomIconOpen(false);
              setAppFormErrors({});
              setAppHotkeyHint(null);
              setIsAppModalOpen(false);
            }}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSaveAppModal}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white transition"
          >
            {editingAppInfo ? 'Save Changes' : 'Add to Drawer'}
          </button>
        </div>
      </Modal>

      {/* Modal: Create New Drawer */}
      <Modal
        isOpen={isDrawerModalOpen}
        onClose={() => {
          setNewDrawerError(null);
          setIsDrawerModalOpen(false);
        }}
        ariaLabel="Create New App Drawer"
        maxWidthClass="max-w-sm"
        panelClassName="border-slate-700 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <FolderPlus className="w-4 h-4 text-amber-400" aria-hidden="true" />
            <span>Create New App Drawer</span>
          </h3>
          <button
            type="button"
            aria-label="Close modal"
            onClick={() => {
              setNewDrawerError(null);
              setIsDrawerModalOpen(false);
            }}
            className="w-7 h-7 sf-coarse-target rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label
              htmlFor="new-drawer-title"
              className="text-xs text-slate-300 block mb-1"
            >
              Drawer Title
            </label>
            <input
              id="new-drawer-title"
              type="text"
              autoFocus
              value={newDrawerTitle}
              onChange={(e) => setNewDrawerTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSaveNewDrawer();
              }}
              placeholder="e.g., Daily Dev, Creative Suite, Gaming"
              className="w-full bg-slate-950 border border-slate-500/80 rounded-xl px-3 py-2 text-xs text-white"
            />
          </div>

          <div>
            <label
              htmlFor="new-drawer-folder"
              className="text-xs text-slate-300 block mb-1"
            >
              Live Folder Path (Optional — ObjectDock Folder-View)
            </label>
            <div className="flex gap-1.5 min-w-0">
              <input
                id="new-drawer-folder"
                type="text"
                value={newDrawerFolder}
                onChange={(e) => {
                  setNewDrawerFolder(e.target.value);
                  if (newDrawerError) setNewDrawerError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleSaveNewDrawer();
                }}
                placeholder="e.g., C:\Users\Dev\Projects"
                className="flex-1 min-w-0 bg-slate-950 border border-slate-500/80 rounded-xl px-3 py-2 text-xs font-mono text-emerald-300"
              />
              <button
                type="button"
                onClick={handleBrowseNewDrawerFolder}
                title="Browse Local Directory"
                className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-500/80 text-xs text-slate-200 flex items-center gap-1 shrink-0"
              >
                <FolderSearch className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <span>Folder</span>
              </button>
            </div>
            {isUncFolderPath(newDrawerFolder) && (
              <p
                role="alert"
                data-testid="new-drawer-unc-warning"
                className="mt-1.5 text-xs text-rose-300 flex items-center gap-1.5"
              >
                <AlertTriangle
                  className="w-3.5 h-3.5 text-rose-400 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  UNC network paths (\\server\...) are blocked for security
                </span>
              </p>
            )}
            {newDrawerFolder.trim() &&
              !isUncFolderPath(newDrawerFolder) &&
              watchedFolderPaths.length >= MAX_WATCHED_FOLDERS && (
                <p
                  role="status"
                  data-testid="new-drawer-watcher-limit-warning"
                  className="mt-1.5 text-xs text-amber-300 flex items-center gap-1.5"
                >
                  <AlertTriangle
                    className="w-3.5 h-3.5 text-amber-400 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    Live folder watcher limit ({MAX_WATCHED_FOLDERS}) reached;
                    manual Sync remains available
                  </span>
                </p>
              )}
            {newDrawerError && !isUncFolderPath(newDrawerFolder) && (
              <p
                role="alert"
                data-testid="new-drawer-error"
                className="mt-1.5 text-xs text-rose-300 flex items-center gap-1.5"
              >
                <AlertTriangle
                  className="w-3.5 h-3.5 text-rose-400 shrink-0"
                  aria-hidden="true"
                />
                <span>{newDrawerError}</span>
              </p>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setNewDrawerError(null);
              setIsDrawerModalOpen(false);
            }}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!newDrawerTitle.trim() || isSavingNewDrawer}
            onClick={() => void handleSaveNewDrawer()}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:pointer-events-none text-xs font-medium text-white transition"
          >
            {isSavingNewDrawer ? 'Syncing...' : 'Create Drawer'}
          </button>
        </div>
      </Modal>

      {/* Modal: Confirm Drawer Deletion */}
      {(() => {
        const pendingDrawer = pendingDeleteDrawerId
          ? drawers.find((d) => d.id === pendingDeleteDrawerId)
          : undefined;
        return (
          <Modal
            isOpen={Boolean(pendingDrawer)}
            onClose={() => setPendingDeleteDrawerId(null)}
            role="alertdialog"
            ariaLabel="Confirm Drawer Deletion"
            dataTestId="confirm-delete-drawer-modal"
            initialFocusRef={cancelDeleteDrawerBtnRef}
            maxWidthClass="max-w-sm"
            panelClassName="border-rose-500/40 space-y-4"
          >
            {pendingDrawer && (
              <>
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                    <AlertTriangle
                      className="w-4 h-4 text-rose-400"
                      aria-hidden="true"
                    />
                    <span>Delete Drawer?</span>
                  </h3>
                  <button
                    type="button"
                    aria-label="Close confirmation modal"
                    onClick={() => setPendingDeleteDrawerId(null)}
                    className="w-7 h-7 sf-coarse-target rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed">
                  Are you sure you want to delete the drawer{' '}
                  <span className="font-semibold text-white">
                    &quot;{pendingDrawer.title}&quot;
                  </span>{' '}
                  and remove its{' '}
                  <span className="font-mono text-rose-300">
                    {pendingDrawer.apps.length}
                  </span>{' '}
                  shortcut{pendingDrawer.apps.length === 1 ? '' : 's'} from your
                  dock?
                </p>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    ref={cancelDeleteDrawerBtnRef}
                    type="button"
                    data-testid="cancel-delete-drawer-btn"
                    onClick={() => setPendingDeleteDrawerId(null)}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    data-testid="confirm-delete-drawer-btn"
                    onClick={handleConfirmDeleteDrawer}
                    className="px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-xs font-medium text-white transition shadow-lg shadow-rose-700/20"
                  >
                    Delete Drawer
                  </button>
                </div>
              </>
            )}
          </Modal>
        );
      })()}
    </section>
  );
};

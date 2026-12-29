import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  PanelRightOpen,
  Terminal,
  Folder,
  FileCode,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  PanelRight,
  Grid,
  GitBranch,
  Mic,
  Settings,
  Monitor,
  Wifi,
  Volume2,
  RotateCcw,
  X,
  Search,
  HelpCircle,
  RefreshCw,
} from 'lucide-react';
import {
  AdfBlockNode,
  AdfDocNode,
  AppDrawer,
  AppGlobalHotkeyBinding,
  AppItem,
  AppUpdateState,
  ClipboardHistoryEntry,
  ClipboardHistorySettings,
  DockHoverEffect,
  DockIconSize,
  FlowchartState,
  FlowDiagramItem,
  FlowNode,
  MonitorDisplayInfo,
  MonitorSettings,
  NoteItem,
  NotifyFn,
  NotifyOptions,
  PanelEdge,
  ShortcutConfig,
  TabId,
  ThemePreset,
  ToastMessage,
  ToastVariant,
} from './types/sideflow';
import {
  adfToMarkdown,
  markdownToAdf,
  validateAndNormalizeAdfDoc,
} from './utils/adf';
import {
  useLocalStorage,
  readSharedStorage,
  writeSharedStorage,
  removeSharedStorage,
  STORAGE_WRITE_FAILED_EVENT,
} from './hooks/useLocalStorage';
import {
  APP_VERSION,
  defaultDrawers,
  defaultFlowData,
  defaultMonitorSettings,
  defaultNotes,
  defaultShortcut,
  DEFAULT_PANEL_WIDTH_PERCENT,
  MIN_PANEL_WIDTH_PERCENT,
  MAX_PANEL_WIDTH_PERCENT,
  clampPanelWidthPercent,
  resolveEffectiveEdge,
  resolveEnabledDisplays,
  resolveShortcutTargetDisplay,
  sanitizeMonitorSettings,
  simulatedDisplays,
} from './utils/defaults';
import { executeAppCommand, splitCliArgs } from './utils/fileMeta';
import {
  LazyPanelSkeleton,
  getPrimaryModLabel,
  lazyModule,
  lazyWithPreload,
  preloadAllLazyChunks,
} from './utils/lazyWithPreload';
import { normalizeWorkspaceBackupPayloadWithStats } from './utils/workspaceBackup';
import {
  DEFAULT_THEME_PRESET,
  THEME_PRESETS,
  sanitizeThemePreset,
} from './utils/themeTokens';
import {
  DEFAULT_CLIPBOARD_HISTORY_SETTINGS,
  clearUnpinnedClipboardEntries,
  normalizeClipboardHistoryEntries,
  pruneExpiredClipboardEntries,
  removeClipboardEntry,
  togglePinClipboardEntry,
  upsertClipboardEntry,
  upsertClipboardImageEntry,
} from './utils/clipboardHistory';
import { Header } from './components/Header';
import { DockView } from './components/DockDrawers/DockView';
import { DynamicIcon } from './components/DynamicIcon';
import { SideFlowIcon } from './components/SideFlowIcon';

const FlowCanvas = lazyWithPreload(
  () =>
    import('./components/Flowchart/FlowCanvas').then((m) => ({
      default: m.FlowCanvas,
    })),
  <LazyPanelSkeleton label="Loading Flowchart Studio..." variant="panel" />
);
const NotesView = lazyWithPreload(
  () =>
    import('./components/Notes/NotesView').then((m) => ({
      default: m.NotesView,
    })),
  <LazyPanelSkeleton label="Loading Notes & Voice..." variant="panel" />
);
const SettingsView = lazyWithPreload(
  () =>
    import('./components/Settings/SettingsView').then((m) => ({
      default: m.SettingsView,
    })),
  <LazyPanelSkeleton label="Loading Settings..." variant="panel" />
);
const CommandPalette = lazyWithPreload(
  () =>
    import('./components/CommandPalette').then((m) => ({
      default: m.CommandPalette,
    })),
  <LazyPanelSkeleton label="Loading Command Palette..." variant="modal" />
);
const ElectronModal = lazyWithPreload(
  () =>
    import('./components/ElectronModal').then((m) => ({
      default: m.ElectronModal,
    })),
  <LazyPanelSkeleton label="Loading Electron Guide..." variant="modal" />
);
const OnboardingModal = lazyWithPreload(
  () =>
    import('./components/OnboardingModal').then((m) => ({
      default: m.OnboardingModal,
    })),
  <LazyPanelSkeleton label="Loading Setup Wizard..." variant="modal" />
);
const mermaidModule = lazyModule(() => import('./utils/mermaid'));

function getSeededCiCdDiagramFlow(): FlowchartState {
  return (
    mermaidModule.current?.getMermaidTemplatePreset('ci-cd') ||
    (JSON.parse(JSON.stringify(defaultFlowData)) as FlowchartState)
  );
}

export const App: React.FC = () => {
  const [drawers, setDrawers] = useLocalStorage<AppDrawer[]>(
    'sideflow_drawers',
    defaultDrawers
  );
  const [flowData, setFlowData] = useLocalStorage<FlowchartState>(
    'sideflow_flow',
    defaultFlowData
  );
  const [savedFlowDiagrams] = useLocalStorage<FlowDiagramItem[] | null>(
    'sideflow_flow_diagrams_v1',
    null
  );
  const [notes, setNotes] = useLocalStorage<NoteItem[]>(
    'sideflow_notes',
    defaultNotes
  );
  const [activeNoteId, setActiveNoteId] = useLocalStorage<string>(
    'sideflow_active_note_id',
    defaultNotes[0]?.id || 'note-1'
  );
  const [workspaceResetEpoch, setWorkspaceResetEpoch] = useState<number>(0);
  const [flowDiagramSyncEpoch, setFlowDiagramSyncEpoch] = useState<number>(0);
  const [shortcut, setShortcut] = useLocalStorage<ShortcutConfig>(
    'sideflow_shortcut',
    defaultShortcut
  );
  const [isPinned, setIsPinned] = useLocalStorage<boolean>(
    'sideflow_pinned',
    true
  );
  const [showEdgeHandle, setShowEdgeHandle] = useLocalStorage<boolean>(
    'sideflow_edge_handle',
    true
  );
  const [openAtLogin, setOpenAtLogin] = useLocalStorage<boolean>(
    'sideflow_open_at_login',
    true
  );
  const [strictOfflineMode, setStrictOfflineMode] = useLocalStorage<boolean>(
    'sideflow_strict_offline',
    false
  );
  const [panelEdge, setPanelEdge] = useLocalStorage<PanelEdge>(
    'sideflow_panel_edge',
    'right'
  );
  const [panelWidthPercent, setPanelWidthPercent] = useLocalStorage<number>(
    'sideflow_panel_width_percent',
    DEFAULT_PANEL_WIDTH_PERCENT
  );
  const [dockEffect, setDockEffect] = useLocalStorage<DockHoverEffect>(
    'sideflow_dock_effect',
    'zoom'
  );
  const [dockIconSize, setDockIconSize] = useLocalStorage<DockIconSize>(
    'sideflow_dock_size',
    'normal'
  );
  const [isDockLocked, setIsDockLocked] = useLocalStorage<boolean>(
    'sideflow_lock_icons',
    false
  );
  const [rawThemePreset, setRawThemePreset] = useLocalStorage<ThemePreset>(
    'sideflow_theme_preset',
    DEFAULT_THEME_PRESET
  );
  const themePreset = sanitizeThemePreset(rawThemePreset);
  const prevSyncedThemeRef = useRef<ThemePreset>(themePreset);
  const [monitorSettings, setMonitorSettings] =
    useLocalStorage<MonitorSettings>(
      'sideflow_monitor_settings',
      defaultMonitorSettings
    );

  const [displays, setDisplays] =
    useState<MonitorDisplayInfo[]>(simulatedDisplays);
  const [activeDisplayId, setActiveDisplayId] = useState<number>(
    simulatedDisplays[0].id
  );
  const [simulatedCursorDisplayId, setSimulatedCursorDisplayId] =
    useState<number>(simulatedDisplays[0].id);

  const [updateState, setUpdateState] = useState<AppUpdateState>({
    status: 'idle',
    currentVersion: APP_VERSION,
  });
  const [isPanelOpen, setIsPanelOpen] = useState<boolean>(true);
  const [isResizingPanel, setIsResizingPanel] = useState<boolean>(false);
  const [dragPanelWidthPercent, setDragPanelWidthPercent] = useState<
    number | null
  >(null);
  const [activeTab, setActiveTab] = useState<TabId>('drawers');
  const [isDictating, setIsDictating] = useState<boolean>(false);
  const [isRecordingHotkey, setIsRecordingHotkey] = useState<boolean>(false);
  const [isTrayMenuOpen, setIsTrayMenuOpen] = useState<boolean>(false);
  const [isElectronModalOpen, setIsElectronModalOpen] = useState<boolean>(false);
  const [hasOnboarded, setHasOnboarded] = useLocalStorage<boolean>(
    'sideflow_onboarded_v1',
    false
  );
  const [autoOnboarding, setAutoOnboarding] = useLocalStorage<boolean>(
    'sideflow_auto_onboarding',
    false
  );
  const [isOnboardingModalOpen, setIsOnboardingModalOpen] =
    useState<boolean>(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false);
  const [isRecordingAppHotkey, setIsRecordingAppHotkey] = useState<boolean>(false);
  const [clipboardHistory, setClipboardHistory] = useLocalStorage<
    ClipboardHistoryEntry[]
  >('sideflow_clipboard_history', []);
  const [clipboardSettings, setClipboardSettings] =
    useLocalStorage<ClipboardHistorySettings>(
      'sideflow_clipboard_settings',
      DEFAULT_CLIPBOARD_HISTORY_SETTINGS
    );
  const clipboardSettingsRef = useRef<ClipboardHistorySettings>({
    ...DEFAULT_CLIPBOARD_HISTORY_SETTINGS,
    ...clipboardSettings,
  });
  clipboardSettingsRef.current = {
    ...DEFAULT_CLIPBOARD_HISTORY_SETTINGS,
    ...clipboardSettings,
  };
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastsRef = useRef<ToastMessage[]>(toasts);
  toastsRef.current = toasts;
  const modLabel = getPrimaryModLabel();
  const [clockTime, setClockTime] = useState<string>(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );

  const toastTimersRef = useRef<Map<string, number>>(new Map());
  const toastDurationsRef = useRef<Map<string, number>>(new Map());
  const toastSeqRef = useRef<number>(0);
  const userModifiedDisplayStateRef = useRef<boolean>(false);
  const isPinnedRef = useRef<boolean>(isPinned);
  isPinnedRef.current = isPinned;
  const isPanelOpenRef = useRef<boolean>(isPanelOpen);
  isPanelOpenRef.current = isPanelOpen;
  const activeTabRef = useRef<TabId>(activeTab);
  activeTabRef.current = activeTab;
  const showEdgeHandleRef = useRef<boolean>(showEdgeHandle);
  showEdgeHandleRef.current = showEdgeHandle;
  const isDictatingRef = useRef<boolean>(isDictating);
  isDictatingRef.current = isDictating;
  const isRecordingHotkeyRef = useRef<boolean>(
    isRecordingHotkey || isRecordingAppHotkey
  );
  isRecordingHotkeyRef.current = isRecordingHotkey || isRecordingAppHotkey;
  const isCommandPaletteOpenRef = useRef<boolean>(isCommandPaletteOpen);
  isCommandPaletteOpenRef.current = isCommandPaletteOpen;
  const commandPaletteOpenedFromClosedRef = useRef<boolean>(false);
  const commandPaletteDidNavigateRef = useRef<boolean>(false);
  const effectivePanelWidthPercent = clampPanelWidthPercent(
    dragPanelWidthPercent ?? panelWidthPercent
  );
  const panelWidthPercentRef = useRef<number>(effectivePanelWidthPercent);
  panelWidthPercentRef.current = effectivePanelWidthPercent;
  const resizeIpcRafRef = useRef<number | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const resizeDragStartRef = useRef<{
    startX: number;
    startScreenX: number;
    startPercent: number;
    hasChanged: boolean;
  } | null>(null);

  const handlePrefetchTab = useCallback((tab: TabId) => {
    if (tab === 'flowchart') {
      void FlowCanvas.preload();
      void mermaidModule.load();
    } else if (tab === 'notes') {
      void NotesView.preload();
    } else if (tab === 'settings') {
      void SettingsView.preload();
    }
  }, []);

  // Warm secondary tab, modal & nested editor chunks during browser idle time after initial Dock paint
  useEffect(() => {
    const warmChunks = () => {
      void preloadAllLazyChunks().catch(() => {});
    };
    const ric = (
      window as Window & {
        requestIdleCallback?: (
          cb: () => void,
          opts?: { timeout: number }
        ) => number;
        cancelIdleCallback?: (id: number) => void;
      }
    ).requestIdleCallback;
    if (typeof ric === 'function') {
      const idleId = ric(warmChunks, { timeout: 1500 });
      return () => {
        (
          window as Window & { cancelIdleCallback?: (id: number) => void }
        ).cancelIdleCallback?.(idleId);
      };
    }
    const timer = window.setTimeout(warmChunks, 800);
    return () => window.clearTimeout(timer);
  }, []);
  const stableNotesResetEpochRef = useRef<number>(workspaceResetEpoch);
  if (!isDictating) {
    stableNotesResetEpochRef.current = workspaceResetEpoch;
  }
  const isElectronWindow = Boolean(window.sideflow?.isElectron);
  const safeMonitorSettings = sanitizeMonitorSettings(monitorSettings);
  const enabledDisplays = resolveEnabledDisplays(displays, safeMonitorSettings);
  const activeDisplay =
    displays.find((d) => d.id === activeDisplayId) ??
    enabledDisplays[0] ??
    displays[0];
  const activeEffectiveEdge: PanelEdge = resolveEffectiveEdge(
    activeDisplay?.id,
    safeMonitorSettings,
    panelEdge
  );

  const toastHoverOrFocusRef = useRef<boolean>(false);

  const clearToastTimerById = useCallback((id: string) => {
    const existing = toastTimersRef.current.get(id);
    if (existing !== undefined) {
      window.clearTimeout(existing);
      toastTimersRef.current.delete(id);
    }
  }, []);

  const clearAllToastTimers = useCallback(() => {
    toastTimersRef.current.forEach((timerId) => {
      window.clearTimeout(timerId);
    });
    toastTimersRef.current.clear();
  }, []);

  const dismissToastById = useCallback(
    (id: string) => {
      clearToastTimerById(id);
      toastDurationsRef.current.delete(id);
      setToasts((prev) => prev.filter((item) => item.id !== id));
    },
    [clearToastTimerById]
  );

  const scheduleToastDismissById = useCallback(
    (id: string, ms: number) => {
      clearToastTimerById(id);
      if (ms <= 0 || !Number.isFinite(ms)) {
        return;
      }
      if (!toastHoverOrFocusRef.current) {
        const timerId = window.setTimeout(() => {
          dismissToastById(id);
        }, ms);
        toastTimersRef.current.set(id, timerId);
      }
    },
    [clearToastTimerById, dismissToastById]
  );

  const resumeAllToastTimers = useCallback(
    (items: ToastMessage[]) => {
      if (toastHoverOrFocusRef.current) return;
      for (const item of items) {
        const ms =
          toastDurationsRef.current.get(item.id) ??
          (item.onUndo ? 6000 : item.variant === 'error' ? 8000 : 3200);
        scheduleToastDismissById(item.id, ms);
      }
    },
    [scheduleToastDismissById]
  );

  const notify: NotifyFn = useCallback(
    (
      title: string,
      icon = 'rocket',
      subtitle = 'System Launch',
      options?: NotifyOptions
    ) => {
      const inferredVariant: ToastVariant =
        options?.variant ??
        (/failed|invalid|unable|blocked|error/i.test(title)
          ? 'error'
          : /required|locked/i.test(title)
          ? 'warning'
          : icon === 'check'
          ? 'success'
          : 'info');
      const durationMs =
        options?.durationMs ??
        (options?.onUndo ? 6000 : inferredVariant === 'error' ? 8000 : 3200);
      const id = `toast-${Date.now()}-${++toastSeqRef.current}`;
      const nextToast: ToastMessage = {
        id,
        title,
        subtitle,
        icon,
        variant: inferredVariant,
        undoLabel: options?.undoLabel,
        onUndo: options?.onUndo,
      };
      toastDurationsRef.current.set(id, durationMs);

      setToasts((prev) => {
        let working = [...prev];
        if (!nextToast.onUndo) {
          const dupIdx = working.findIndex(
            (t) =>
              !t.onUndo &&
              t.title === nextToast.title &&
              t.subtitle === nextToast.subtitle
          );
          if (dupIdx !== -1) {
            const [dup] = working.splice(dupIdx, 1);
            clearToastTimerById(dup.id);
            toastDurationsRef.current.delete(dup.id);
          }
        }
        while (working.length >= 3) {
          // Pin active Undo toasts so info/status notifications never evict recovery actions
          const nonUndoIdx = working.findIndex((t) => !t.onUndo);
          const evictIdx = nonUndoIdx !== -1 ? nonUndoIdx : 0;
          const [evicted] = working.splice(evictIdx, 1);
          if (evicted) {
            clearToastTimerById(evicted.id);
            toastDurationsRef.current.delete(evicted.id);
          }
        }
        return [...working, nextToast];
      });

      scheduleToastDismissById(id, durationMs);
    },
    [clearToastTimerById, scheduleToastDismissById]
  );

  // Sync initial visibility, edge, and screen presence with Electron and clean up toast timer
  useEffect(() => {
    let isMounted = true;
    window.sideflow?.setPanelVisibility?.(true);
    window.sideflow?.setPanelEdge?.(panelEdge);
    window.sideflow?.setPanelWidthPercent?.(
      clampPanelWidthPercent(panelWidthPercent)
    );
    const hasStoredMonitorSettings =
      readSharedStorage<MonitorSettings | null>(
        'sideflow_monitor_settings',
        null
      ) !== null;
    if (window.sideflow?.getDisplayState && !hasStoredMonitorSettings) {
      void window.sideflow
        .getDisplayState()
        .then((state) => {
          if (!isMounted || !state) return;
          if (Array.isArray(state.displays) && state.displays.length > 0) {
            setDisplays(state.displays);
            if (!state.displays.some((d) => d.id === 1)) {
              setSimulatedCursorDisplayId(
                typeof state.activeDisplayId === 'number'
                  ? state.activeDisplayId
                  : state.displays[0].id
              );
            }
          }
          if (
            !userModifiedDisplayStateRef.current &&
            readSharedStorage<MonitorSettings | null>(
              'sideflow_monitor_settings',
              null
            ) === null
          ) {
            if (typeof state.activeDisplayId === 'number') {
              setActiveDisplayId(state.activeDisplayId);
            }
            if (state.monitorSettings) {
              setMonitorSettings(sanitizeMonitorSettings(state.monitorSettings));
            }
          }
        })
        .catch(() => {});
    } else if (window.sideflow?.setMonitorSettings) {
      void window.sideflow
        .setMonitorSettings(safeMonitorSettings)
        .then((state) => {
          if (!isMounted || !state) return;
          if (Array.isArray(state.displays) && state.displays.length > 0) {
            setDisplays(state.displays);
            if (!state.displays.some((d) => d.id === 1)) {
              setSimulatedCursorDisplayId(
                typeof state.activeDisplayId === 'number'
                  ? state.activeDisplayId
                  : state.displays[0].id
              );
            }
          }
          if (
            !userModifiedDisplayStateRef.current &&
            typeof state.activeDisplayId === 'number'
          ) {
            setActiveDisplayId(state.activeDisplayId);
          }
        })
        .catch(() => {});
    } else if (window.sideflow?.getDisplayState) {
      void window.sideflow
        .getDisplayState()
        .then((state) => {
          if (!isMounted || !state) return;
          if (Array.isArray(state.displays) && state.displays.length > 0) {
            setDisplays(state.displays);
            if (!state.displays.some((d) => d.id === 1)) {
              setSimulatedCursorDisplayId(
                typeof state.activeDisplayId === 'number'
                  ? state.activeDisplayId
                  : state.displays[0].id
              );
            }
          }
          if (
            !userModifiedDisplayStateRef.current &&
            typeof state.activeDisplayId === 'number'
          ) {
            setActiveDisplayId(state.activeDisplayId);
          }
        })
        .catch(() => {});
    }
    window.sideflow
      ?.getAutoLaunch?.()
      .then((res) => {
        if (isMounted && res && typeof res.enabled === 'boolean') {
          setOpenAtLogin(res.enabled);
        }
      })
      .catch(() => {});
    window.sideflow
      ?.getUpdateStatus?.()
      .then((state) => {
        if (isMounted && state) {
          setUpdateState(state);
        }
      })
      .catch(() => {});
    return () => {
      isMounted = false;
      clearAllToastTimers();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync document.title to active tab (P-110)
  useEffect(() => {
    const titleByTab: Record<TabId, string> = {
      drawers: 'Dock — SideFlow',
      flowchart: 'Flowchart Studio — SideFlow',
      notes: 'Notes & Voice — SideFlow',
      settings: 'Config & Settings — SideFlow',
    };
    document.title = titleByTab[activeTab] || 'SideFlow';
  }, [activeTab]);

  // Automatically cancel hotkey recording if user leaves Settings tab or closes panel
  useEffect(() => {
    if (activeTab !== 'settings' || !isPanelOpen) {
      setIsRecordingHotkey(false);
    }
  }, [activeTab, isPanelOpen]);

  // Dismiss simulated System Tray menu on outside click or Escape & route initial focus
  useEffect(() => {
    if (!isTrayMenuOpen) return;
    const rafId = window.requestAnimationFrame(() => {
      const menu = document.getElementById('tray-context-menu');
      const firstItem = menu?.querySelector<HTMLElement>('[role="menuitem"]');
      firstItem?.focus();
    });
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        !target.closest('#tray-context-menu') &&
        !target.closest('#tray-toggle-btn')
      ) {
        setIsTrayMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsTrayMenuOpen(false);
        window.requestAnimationFrame(() => {
          document.getElementById('tray-toggle-btn')?.focus();
        });
      }
    };
    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isTrayMenuOpen]);

  // Deterministic focus restoration & portal dismissal when closing #side-panel
  const prevIsPanelOpenRef = useRef<boolean>(isPanelOpen);
  useEffect(() => {
    const wasOpen = prevIsPanelOpenRef.current;
    prevIsPanelOpenRef.current = isPanelOpen;
    if (wasOpen && !isPanelOpen) {
      window.dispatchEvent(new CustomEvent('sideflow:dismiss-portals'));
      if (!isElectronWindow) {
        const rafId = window.requestAnimationFrame(() => {
          if (document.body.hasAttribute('data-sideflow-modal-open')) return;
          const targetId =
            showEdgeHandleRef.current || isDictatingRef.current
              ? 'edge-peek-handle'
              : 'tray-toggle-btn';
          document.getElementById(targetId)?.focus();
        });
        return () => window.cancelAnimationFrame(rafId);
      }
    }
  }, [isPanelOpen, isElectronWindow]);

  const togglePanel = useCallback((forceState?: boolean) => {
    setIsPanelOpen((prev) => {
      const next = typeof forceState === 'boolean' ? forceState : !prev;
      if (!next) {
        setIsCommandPaletteOpen(false);
      }
      window.sideflow?.setPanelVisibility?.(next);
      return next;
    });
  }, []);

  const togglePin = useCallback(
    (forcePin?: boolean) => {
      setIsPinned((prev) => (typeof forcePin === 'boolean' ? forcePin : !prev));
    },
    [setIsPinned]
  );

  // Clock updater (only needed when rendering the simulated desktop environment in web preview)
  useEffect(() => {
    if (isElectronWindow) return;
    const interval = window.setInterval(() => {
      setClockTime(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      );
    }, 15000);
    return () => window.clearInterval(interval);
  }, [isElectronWindow]);

  const pruneClipboardBeforePaletteOpen = useCallback(() => {
    setClipboardHistory((prev) => {
      const pruned = pruneExpiredClipboardEntries(
        prev,
        clipboardSettingsRef.current.retentionHours
      );
      return pruned.length === prev.length ? prev : pruned;
    });
  }, [setClipboardHistory]);

  // Electron IPC listeners
  useEffect(() => {
    const unsubVisibility = window.sideflow?.onSetPanelVisibility?.((visible) => {
      setIsPanelOpen(visible);
      if (!visible) {
        setIsCommandPaletteOpen(false);
      }
    });
    const unsubSwitchTab = window.sideflow?.onSwitchTab?.((tab) => {
      setActiveTab(tab);
      setIsPanelOpen(true);
    });
    const unsubBlur = window.sideflow?.onWindowBlur?.(() => {
      if (
        isPinnedRef.current ||
        isDictatingRef.current ||
        isRecordingHotkeyRef.current ||
        isCommandPaletteOpenRef.current ||
        document.body.hasAttribute('data-sideflow-modal-open') ||
        (Boolean(document.querySelector('[data-sideflow-portal="true"]')) &&
          document.hasFocus())
      ) {
        return;
      }
      togglePanel(false);
    });
    const unsubAppHotkey = window.sideflow?.onAppHotkeyTriggered?.((payload) => {
      notify(`Launched ${payload.name}`, 'rocket', payload.cmd);
    });
    const unsubUpdate = window.sideflow?.onUpdateStatus?.((state) => {
      setUpdateState(state);
    });
    const unsubDisplay = window.sideflow?.onDisplayStateChanged?.((state) => {
      if (!state) return;
      if (Array.isArray(state.displays) && state.displays.length > 0) {
        setDisplays(state.displays);
      }
      if (typeof state.activeDisplayId === 'number') {
        setActiveDisplayId(state.activeDisplayId);
      }
      if (state.monitorSettings) {
        const sanitized = sanitizeMonitorSettings(state.monitorSettings);
        setMonitorSettings((prev) =>
          JSON.stringify(sanitizeMonitorSettings(prev)) ===
          JSON.stringify(sanitized)
            ? prev
            : sanitized
        );
      }
    });
    const unsubOpenOnboarding = window.sideflow?.onOpenOnboardingWizard?.(() => {
      setIsPanelOpen(true);
      setIsOnboardingModalOpen(true);
    });
    const unsubOpenCommandPalette = window.sideflow?.onOpenCommandPalette?.(
      () => {
        setIsRecordingHotkey(false);
        commandPaletteOpenedFromClosedRef.current = !isPanelOpenRef.current;
        commandPaletteDidNavigateRef.current = false;
        pruneClipboardBeforePaletteOpen();
        window.dispatchEvent(new CustomEvent('sideflow:dismiss-portals'));
        setIsPanelOpen(true);
        setIsCommandPaletteOpen(true);
      }
    );

    return () => {
      unsubVisibility?.();
      unsubSwitchTab?.();
      unsubBlur?.();
      unsubAppHotkey?.();
      unsubUpdate?.();
      unsubDisplay?.();
      unsubOpenOnboarding?.();
      unsubOpenCommandPalette?.();
    };
  }, [togglePanel, setMonitorSettings, notify, pruneClipboardBeforePaletteOpen]);

  // Keep OS-wide per-app global hotkeys synchronized with Electron (paused while recording a hotkey)
  useEffect(() => {
    if (!window.sideflow?.setAppHotkeys) return;
    if (isRecordingHotkey || isRecordingAppHotkey) {
      void Promise.resolve(window.sideflow.setAppHotkeys([])).catch(() => {});
      return;
    }
    const bindings: AppGlobalHotkeyBinding[] = [];
    for (const drawer of drawers) {
      for (const app of drawer.apps) {
        const hk = app.hotkey?.trim();
        const isStandaloneFKey = /^F(?:[1-9]|1[0-2])$/i.test(hk || '');
        if (hk && (hk.includes('+') || isStandaloneFKey)) {
          bindings.push({
            id: app.id,
            name: app.name,
            cmd: app.cmd,
            args: app.args,
            hotkey: hk,
          });
        }
      }
    }
    void Promise.resolve(window.sideflow.setAppHotkeys(bindings))
      .then((res) => {
        if (res?.skippedConflicts && res.skippedConflicts.length > 0) {
          notify(
            'App Hotkey Conflict',
            'zap',
            `Skipped conflicting shortcut(s): ${res.skippedConflicts.join(', ')}`,
            { variant: 'warning' }
          );
        }
      })
      .catch(() => {});
  }, [drawers, isRecordingHotkey, isRecordingAppHotkey, notify]);

  // Prune expired unpinned clipboard history on startup and subscribe to opt-in Electron capture
  useEffect(() => {
    setClipboardHistory((prev) => {
      const pruned = pruneExpiredClipboardEntries(
        prev,
        clipboardSettingsRef.current.retentionHours
      );
      return pruned.length === prev.length ? prev : pruned;
    });
  }, [setClipboardHistory]);

  useEffect(() => {
    if (!window.sideflow?.setClipboardMonitor) return;
    void Promise.resolve(
      window.sideflow.setClipboardMonitor({
        enabled: Boolean(clipboardSettings?.enabled),
        paused: Boolean(clipboardSettings?.paused),
      })
    ).catch(() => {});
  }, [clipboardSettings?.enabled, clipboardSettings?.paused]);

  useEffect(() => {
    const unsubClipboard = window.sideflow?.onClipboardTextCaptured?.(
      ({ text, capturedAt }) => {
        const cfg = clipboardSettingsRef.current;
        if (!cfg.enabled || cfg.paused) return;
        setClipboardHistory((prev) =>
          upsertClipboardEntry(prev, text, cfg, capturedAt)
        );
      }
    );
    const unsubClipboardImg = window.sideflow?.onClipboardImageCaptured?.(
      ({ dataUrl, width, height, capturedAt }) => {
        const cfg = clipboardSettingsRef.current;
        if (!cfg.enabled || cfg.paused) return;
        setClipboardHistory((prev) =>
          upsertClipboardImageEntry(
            prev,
            { dataUrl, width, height },
            cfg,
            capturedAt
          )
        );
      }
    );
    return () => {
      unsubClipboard?.();
      unsubClipboardImg?.();
    };
  }, [setClipboardHistory]);

  // Warn once (debounced) in Web mode when browser localStorage hits QuotaExceededError
  useEffect(() => {
    let lastQuotaToastAt = 0;
    const handleStorageWriteFailed = (e: Event) => {
      const now = Date.now();
      if (now - lastQuotaToastAt < 10_000) return;
      lastQuotaToastAt = now;
      const detail = (e as CustomEvent<{ key?: string }>).detail;
      notify(
        'Browser Storage Limit Reached',
        'zap',
        `Could not persist ${detail?.key || 'workspace data'} — Export Config JSON or switch to Desktop App`,
        { variant: 'warning', durationMs: 7000 }
      );
    };
    window.addEventListener(
      STORAGE_WRITE_FAILED_EVENT,
      handleStorageWriteFailed
    );
    return () => {
      window.removeEventListener(
        STORAGE_WRITE_FAILED_EVENT,
        handleStorageWriteFailed
      );
    };
  }, [notify]);

  // Sync active theme preset to document root (P-118)
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', themePreset);
    document.documentElement.classList.toggle('dark', themePreset !== 'light');
    document.documentElement.style.colorScheme =
      themePreset === 'light' ? 'light' : 'dark';
  }, [themePreset]);

  // Keep companion edge-tab windows synced with handle visibility, dictation state, shortcut label, and theme
  useEffect(() => {
    const prevTheme = prevSyncedThemeRef.current;
    prevSyncedThemeRef.current = themePreset;
    const includeTheme =
      themePreset !== DEFAULT_THEME_PRESET || prevTheme !== DEFAULT_THEME_PRESET;
    window.sideflow?.setEdgeHandleState?.({
      showEdgeHandle,
      isDictating,
      shortcutLabel: shortcut.label || defaultShortcut.label,
      ...(includeTheme ? { theme: themePreset } : {}),
    });
  }, [showEdgeHandle, isDictating, shortcut.label, themePreset]);

  const handleActivateDisplay = useCallback(
    (displayId: number, openPanel = true) => {
      userModifiedDisplayStateRef.current = true;
      setActiveDisplayId(displayId);
      setSimulatedCursorDisplayId(displayId);
      if (openPanel) {
        setIsPanelOpen(true);
      }
      if (window.sideflow?.activateDisplay) {
        void window.sideflow
          .activateDisplay(displayId, openPanel)
          .then((state) => {
            if (state) {
              if (Array.isArray(state.displays) && state.displays.length > 0) {
                setDisplays(state.displays);
              }
              if (typeof state.activeDisplayId === 'number') {
                setActiveDisplayId(state.activeDisplayId);
              }
            }
          })
          .catch(() => {});
      } else if (openPanel) {
        window.sideflow?.setPanelVisibility?.(true);
      }
    },
    []
  );

  const handleChangeMonitorSettings = useCallback(
    (
      nextRaw: MonitorSettings,
      toastTitle = 'Updated Multi-Monitor Routing',
      toastSubtitle = 'Applied display configuration'
    ) => {
      userModifiedDisplayStateRef.current = true;
      const sanitized = sanitizeMonitorSettings(nextRaw);
      setMonitorSettings(sanitized);

      const nextEnabled = resolveEnabledDisplays(displays, sanitized);
      if (
        nextEnabled.length > 0 &&
        !nextEnabled.some((d) => d.id === activeDisplayId)
      ) {
        setActiveDisplayId(nextEnabled[0].id);
      }

      if (window.sideflow?.setMonitorSettings) {
        void window.sideflow
          .setMonitorSettings(sanitized)
          .then((state) => {
            if (state) {
              if (Array.isArray(state.displays) && state.displays.length > 0) {
                setDisplays(state.displays);
              }
              if (typeof state.activeDisplayId === 'number') {
                setActiveDisplayId(state.activeDisplayId);
              }
            }
          })
          .catch(() => {});
      }
      notify(toastTitle, 'monitor', toastSubtitle);
    },
    [setMonitorSettings, displays, activeDisplayId, notify]
  );

  const handleRefreshDisplays = useCallback(() => {
    if (window.sideflow?.getDisplayState) {
      void window.sideflow
        .getDisplayState()
        .then((state) => {
          if (state && Array.isArray(state.displays) && state.displays.length > 0) {
            setDisplays(state.displays);
            if (typeof state.activeDisplayId === 'number') {
              setActiveDisplayId(state.activeDisplayId);
            }
            notify(
              'Refreshed Connected Displays',
              'monitor',
              `${state.displays.length} monitor${
                state.displays.length === 1 ? '' : 's'
              } detected`
            );
          }
        })
        .catch(() => {});
      return;
    }
    notify(
      'Refreshed Connected Displays',
      'monitor',
      `${displays.length} simulated monitor${displays.length === 1 ? '' : 's'} active`
    );
  }, [displays.length, notify]);

  const handleShortcutToggle = useCallback(() => {
    const decision = resolveShortcutTargetDisplay({
      displays,
      settings: safeMonitorSettings,
      cursorDisplayId: simulatedCursorDisplayId,
      activeDisplayId: activeDisplay?.id ?? 1,
      isPanelOpen,
    });
    if (decision.action === 'open' || decision.action === 'move') {
      setActiveDisplayId(decision.targetDisplayId);
      if (window.sideflow?.activateDisplay) {
        void window.sideflow.activateDisplay(decision.targetDisplayId, true);
      } else {
        window.sideflow?.setPanelVisibility?.(true);
      }
      setIsPanelOpen(true);
    } else {
      togglePanel(false);
    }
  }, [
    displays,
    safeMonitorSettings,
    simulatedCursorDisplayId,
    activeDisplay?.id,
    isPanelOpen,
    togglePanel,
  ]);

  // Global keyboard shortcut & recorder listener
  useEffect(() => {
    const handleKeyDown = async (e: KeyboardEvent) => {
      if (isRecordingHotkey) {
        if (e.key === 'Tab') {
          setIsRecordingHotkey(false);
          return;
        }
        e.preventDefault();
        if (e.key === 'Escape') {
          setIsRecordingHotkey(false);
          return;
        }
        if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return;

        // Reserve Ctrl+K / Cmd+K for the Command Palette so it cannot be shadowed
        if (
          (e.ctrlKey || e.metaKey) &&
          !e.altKey &&
          !e.shiftKey &&
          e.key.toLowerCase() === 'k'
        ) {
          notify(
            'Reserved Shortcut',
            'zap',
            'Ctrl + K is reserved for the Command Palette'
          );
          return;
        }

        // Require at least one modifier key so single character keys don't hijack typing
        if (!e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
          notify(
            'Modifier Key Required',
            'zap',
            'Hold Ctrl, Alt, Shift, or Meta + Key (or Esc to cancel)'
          );
          return;
        }

        const parts: string[] = [];
        if (e.ctrlKey) parts.push('Ctrl');
        if (e.altKey) parts.push('Alt');
        if (e.shiftKey) parts.push('Shift');
        if (e.metaKey) parts.push('Super');

        const PUNCTUATION_KEY_MAP: Record<string, string> = {
          '-': 'Minus',
          _: 'Minus',
          '+': 'Plus',
          '=': 'Equal',
          ',': 'Comma',
          '<': 'Comma',
          '.': 'Period',
          '>': 'Period',
          '/': 'Slash',
          '?': 'Slash',
          '\\': 'Backslash',
          '|': 'Backslash',
          '[': 'BracketLeft',
          '{': 'BracketLeft',
          ']': 'BracketRight',
          '}': 'BracketRight',
          ';': 'Semicolon',
          ':': 'Semicolon',
          "'": 'Quote',
          '"': 'Quote',
          '`': 'Backquote',
          '~': 'Backquote',
          ArrowLeft: 'Left',
          ArrowRight: 'Right',
          ArrowUp: 'Up',
          ArrowDown: 'Down',
        };
        const keyName =
          e.code === 'Space' || e.key === ' '
            ? 'Space'
            : PUNCTUATION_KEY_MAP[e.key] ||
              (e.key.length === 1 ? e.key.toUpperCase() : e.key);
        parts.push(keyName);

        const label = parts.join(' + ');
        const newShortcut: ShortcutConfig & { meta?: boolean } = {
          alt: e.altKey,
          ctrl: e.ctrlKey,
          shift: e.shiftKey,
          ...(e.metaKey ? { meta: true } : {}),
          code: e.code,
          key: e.key.toLowerCase(),
          label,
        };

        const previousShortcut = shortcut;
        setShortcut(newShortcut);
        setIsRecordingHotkey(false);

        if (window.sideflow?.updateGlobalShortcut) {
          try {
            const registered = await window.sideflow.updateGlobalShortcut(
              parts.join('+')
            );
            if (registered === false) {
              setShortcut(previousShortcut);
              notify(
                'Shortcut Registration Failed',
                'zap',
                `Could not bind ${label} in OS`
              );
              return;
            }
          } catch {
            // ignore
          }
        }

        notify('Updated Global Hotkey', 'check', `Shortcut set to ${label}`);
        return;
      }

      // Global Command Palette Shortcut (Ctrl+K / Cmd+K) — works from anywhere, including inputs
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        !e.shiftKey &&
        e.key.toLowerCase() === 'k'
      ) {
        if (
          document.body.hasAttribute('data-sideflow-modal-open') &&
          !isCommandPaletteOpen
        ) {
          return;
        }
        e.preventDefault();
        if (!isPanelOpen) {
          commandPaletteOpenedFromClosedRef.current = true;
          commandPaletteDidNavigateRef.current = false;
          pruneClipboardBeforePaletteOpen();
          window.dispatchEvent(new CustomEvent('sideflow:dismiss-portals'));
          togglePanel(true);
          setIsCommandPaletteOpen(true);
        } else if (!isCommandPaletteOpen) {
          commandPaletteOpenedFromClosedRef.current = false;
          commandPaletteDidNavigateRef.current = false;
          pruneClipboardBeforePaletteOpen();
          window.dispatchEvent(new CustomEvent('sideflow:dismiss-portals'));
          setIsCommandPaletteOpen(true);
        } else {
          setIsCommandPaletteOpen(false);
        }
        return;
      }

      // Guard against intercepting normal typing inside inputs/textareas when Alt/Ctrl/Meta are not held
      const target = e.target as HTMLElement | null;
      const isEditableTarget =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditableTarget && !e.altKey && !e.ctrlKey && !e.metaKey) {
        return;
      }

      // Quick-Undo Toast Shortcut (Alt+U) when an active Undo toast is mounted
      if (
        e.altKey &&
        !e.ctrlKey &&
        !e.shiftKey &&
        !e.metaKey &&
        e.key.toLowerCase() === 'u' &&
        !document.body.hasAttribute('data-sideflow-modal-open')
      ) {
        const currentToasts = toastsRef.current;
        for (let i = currentToasts.length - 1; i >= 0; i -= 1) {
          const candidate = currentToasts[i];
          if (typeof candidate.onUndo === 'function') {
            e.preventDefault();
            const undoHandler = candidate.onUndo;
            dismissToastById(candidate.id);
            undoHandler();
            return;
          }
        }
      }

      const matchAlt = Boolean(shortcut.alt) === e.altKey;
      const matchCtrl = Boolean(shortcut.ctrl) === e.ctrlKey;
      const matchShift = Boolean(shortcut.shift) === e.shiftKey;
      const matchMeta =
        Boolean((shortcut as ShortcutConfig & { meta?: boolean }).meta) ===
        e.metaKey;
      const normalizedKey = (shortcut.key || '').toLowerCase();
      const matchKey =
        (shortcut.code && e.code === shortcut.code) ||
        ((normalizedKey === 'space' || normalizedKey === ' ') &&
          (e.code === 'Space' || e.key === ' ')) ||
        e.key.toLowerCase() === normalizedKey;

      if (matchAlt && matchCtrl && matchShift && matchMeta && matchKey) {
        e.preventDefault();
        handleShortcutToggle();
        return;
      }

      // Panel navigation & contextual search shortcuts when panel is open and no modal is active
      if (
        isPanelOpen &&
        !document.body.hasAttribute('data-sideflow-modal-open') &&
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        !e.shiftKey
      ) {
        const tabMap: Record<string, TabId> = {
          '1': 'drawers',
          '2': 'flowchart',
          '3': 'notes',
          '4': 'settings',
        };
        if (tabMap[e.key]) {
          e.preventDefault();
          const nextTab = tabMap[e.key];
          handlePrefetchTab(nextTab);
          setActiveTab(nextTab);
          window.requestAnimationFrame(() => {
            const activeEl = document.activeElement;
            const sidePanel = document.getElementById('side-panel');
            if (
              !activeEl ||
              activeEl === document.body ||
              (sidePanel && !sidePanel.contains(activeEl))
            ) {
              document.getElementById(`tab-btn-${nextTab}`)?.focus();
            }
          });
          return;
        }
        if (e.key.toLowerCase() === 'f') {
          if (activeTab === 'drawers') {
            const dockSearch = document.getElementById(
              'app-search-input'
            ) as HTMLInputElement | null;
            if (dockSearch) {
              e.preventDefault();
              dockSearch.focus();
              dockSearch.select();
            }
          } else if (activeTab === 'notes') {
            const notesSearch = document.querySelector(
              '[aria-label="Search notes"]'
            ) as HTMLInputElement | null;
            if (notesSearch) {
              e.preventDefault();
              notesSearch.focus();
              notesSearch.select();
            }
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isRecordingHotkey,
    isCommandPaletteOpen,
    isPanelOpen,
    activeTab,
    shortcut,
    setShortcut,
    handleShortcutToggle,
    handlePrefetchTab,
    dismissToastById,
    togglePanel,
    notify,
    pruneClipboardBeforePaletteOpen,
  ]);

  const handleResetHotkey = () => {
    setShortcut(defaultShortcut);
    setIsRecordingHotkey(false);
    window.sideflow?.updateGlobalShortcut?.('Alt+Space');
    notify('Reset Global Hotkey', 'check', 'Restored default Alt + Space');
  };

  const handleChangePanelEdge = (nextEdge: PanelEdge) => {
    setPanelEdge(nextEdge);
    window.sideflow?.setPanelEdge?.(nextEdge);
    notify(
      `Docked to ${nextEdge === 'left' ? 'Left' : 'Right'} Screen Edge`,
      'check',
      'Updated panel anchor position'
    );
  };

  const handleChangePanelWidthPercent = useCallback(
    (nextPercent: number, showToast = false) => {
      const clamped = clampPanelWidthPercent(nextPercent);
      setDragPanelWidthPercent(null);
      setPanelWidthPercent(clamped);
      panelWidthPercentRef.current = clamped;
      window.sideflow?.setPanelWidthPercent?.(clamped);
      if (showToast) {
        notify(
          `Screen Presence: ${clamped}%`,
          'check',
          `Extended panel width saved at ${clamped}% of screen`
        );
      }
    },
    [setPanelWidthPercent, notify]
  );

  // On-the-fly interactive drag resizing of the panel inner edge (coalesced via rAF, persisted once on pointerup/mouseup)
  useEffect(() => {
    if (!isResizingPanel) return;

    const updateDragFromCoords = (clientX: number, screenX: number) => {
      const dragState = resizeDragStartRef.current;
      if (!dragState) return;

      let nextPercent = dragState.startPercent;

      if (
        isElectronWindow &&
        (screenX !== 0 || dragState.startScreenX !== 0)
      ) {
        const screenWidth = Math.max(
          320,
          activeDisplay?.workArea.width ||
            window.screen?.availWidth ||
            window.screen?.width ||
            window.innerWidth ||
            1920
        );
        const deltaX = screenX - dragState.startScreenX;
        const signedDelta = activeEffectiveEdge === 'left' ? deltaX : -deltaX;
        const deltaPct = (signedDelta / screenWidth) * 100;
        nextPercent = clampPanelWidthPercent(dragState.startPercent + deltaPct);
      } else {
        const viewportWidth = Math.max(320, window.innerWidth || 1024);
        if (dragState.startX > 0 && clientX > 0) {
          const deltaX = clientX - dragState.startX;
          const signedDelta = activeEffectiveEdge === 'left' ? deltaX : -deltaX;
          const deltaPct = (signedDelta / viewportWidth) * 100;
          nextPercent = clampPanelWidthPercent(
            dragState.startPercent + deltaPct
          );
        } else {
          const widthPx =
            activeEffectiveEdge === 'left' ? clientX : viewportWidth - clientX;
          nextPercent = clampPanelWidthPercent(
            (widthPx / viewportWidth) * 100
          );
        }
      }

      if (nextPercent !== panelWidthPercentRef.current) {
        dragState.hasChanged = true;
        panelWidthPercentRef.current = nextPercent;
        setDragPanelWidthPercent(nextPercent);
        if (resizeIpcRafRef.current === null) {
          resizeIpcRafRef.current = window.requestAnimationFrame(() => {
            resizeIpcRafRef.current = null;
            window.sideflow?.setPanelWidthPercent?.(
              panelWidthPercentRef.current
            );
          });
        }
      }
    };

    const finishDrag = () => {
      if (resizeIpcRafRef.current !== null) {
        window.cancelAnimationFrame(resizeIpcRafRef.current);
        resizeIpcRafRef.current = null;
      }
      const dragState = resizeDragStartRef.current;
      resizeDragStartRef.current = null;
      activePointerIdRef.current = null;
      setIsResizingPanel(false);
      if (dragState?.hasChanged) {
        const finalPct = panelWidthPercentRef.current;
        setDragPanelWidthPercent(null);
        setPanelWidthPercent(finalPct);
        window.sideflow?.setPanelWidthPercent?.(finalPct);
        notify(
          `Screen Presence: ${finalPct}%`,
          'check',
          `Extended panel width saved at ${finalPct}% of screen`
        );
      } else {
        setDragPanelWidthPercent(null);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (
        activePointerIdRef.current !== null &&
        e.pointerId !== undefined &&
        e.pointerId !== activePointerIdRef.current
      ) {
        return;
      }
      updateDragFromCoords(e.clientX, e.screenX);
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (
        activePointerIdRef.current !== null &&
        e.pointerId !== undefined &&
        e.pointerId !== activePointerIdRef.current
      ) {
        return;
      }
      finishDrag();
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (activePointerIdRef.current !== null) return;
      updateDragFromCoords(e.clientX, e.screenX);
    };

    const handleMouseUp = () => {
      if (activePointerIdRef.current !== null) return;
      finishDrag();
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      if (resizeIpcRafRef.current !== null) {
        window.cancelAnimationFrame(resizeIpcRafRef.current);
        resizeIpcRafRef.current = null;
      }
      activePointerIdRef.current = null;
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [
    isResizingPanel,
    isElectronWindow,
    activeDisplay?.workArea.width,
    activeEffectiveEdge,
    setPanelWidthPercent,
    notify,
  ]);

  const handleExportBackup = () => {
    let savedDiagrams: unknown = undefined;
    const parsedDiagrams = readSharedStorage<unknown>(
      'sideflow_flow_diagrams_v1',
      null
    );
    if (Array.isArray(parsedDiagrams)) {
      savedDiagrams = parsedDiagrams;
    }
    const activeDiagramId = readSharedStorage<string | undefined>(
      'sideflow_active_diagram_id',
      undefined
    );
    const notesViewMode = readSharedStorage<string | undefined>(
      'sideflow_notes_view_mode',
      undefined
    );
    const showDocklets = readSharedStorage<boolean | undefined>(
      'sideflow_show_docklets',
      undefined
    );
    const showMinimap = readSharedStorage<boolean | undefined>(
      'sideflow_flow_minimap',
      undefined
    );
    const spellcheckEnabled = readSharedStorage<boolean | undefined>(
      'sideflow_spellcheck_enabled',
      undefined
    );
    const customDictionary = readSharedStorage<string[] | undefined>(
      'sideflow_custom_dictionary',
      undefined
    );
    const sttSettings = readSharedStorage<Record<string, unknown> | undefined>(
      'sideflow_stt_settings',
      undefined
    );

    const backup = {
      version: APP_VERSION,
      exportedAt: new Date().toISOString(),
      drawers,
      flowData,
      savedDiagrams,
      activeDiagramId,
      notes,
      activeNoteId,
      notesViewMode,
      shortcut,
      isPinned,
      showEdgeHandle,
      openAtLogin,
      strictOfflineMode,
      panelEdge,
      panelWidthPercent,
      monitorSettings: safeMonitorSettings,
      dockEffect,
      dockIconSize,
      isDockLocked,
      themePreset,
      showDocklets,
      showMinimap,
      spellcheckEnabled,
      customDictionary,
      sttSettings,
      clipboardSettings: clipboardSettingsRef.current,
      clipboardHistory: normalizeClipboardHistoryEntries(clipboardHistory),
    };
    try {
      const blob = new Blob([JSON.stringify(backup, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'sideflow-backup.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify('Exported SideFlow Backup', 'check', 'Saved sideflow-backup.json');
    } catch {
      // ignore
    }
  };

  const handleImportBackup = (
    rawJson: string
  ): { success: boolean; error?: string; skippedUnsafeCommands?: number } => {
    try {
      const { normalized, skippedUnsafeCommands } =
        normalizeWorkspaceBackupPayloadWithStats(rawJson);

      const prevDrawers = JSON.parse(JSON.stringify(drawers)) as AppDrawer[];
      const prevFlowData = JSON.parse(JSON.stringify(flowData)) as FlowchartState;
      const prevSavedDiagrams = readSharedStorage<FlowDiagramItem[] | null>(
        'sideflow_flow_diagrams_v1',
        null
      );
      const prevActiveDiagramId = readSharedStorage<string | null>(
        'sideflow_active_diagram_id',
        null
      );
      const prevNotes = JSON.parse(JSON.stringify(notes)) as NoteItem[];
      const prevActiveNoteId = activeNoteId;
      const prevNotesViewMode = readSharedStorage<string | null>(
        'sideflow_notes_view_mode',
        null
      );
      const prevShortcut = { ...shortcut };
      const prevIsPinned = isPinned;
      const prevShowEdgeHandle = showEdgeHandle;
      const prevOpenAtLogin = openAtLogin;
      const prevStrictOfflineMode = strictOfflineMode;
      const prevPanelEdge = panelEdge;
      const prevPanelWidthPercent = panelWidthPercent;
      const prevMonitorSettings = JSON.parse(
        JSON.stringify(monitorSettings)
      ) as MonitorSettings;
      const prevDockEffect = dockEffect;
      const prevDockIconSize = dockIconSize;
      const prevIsDockLocked = isDockLocked;
      const prevThemePreset = themePreset;
      const prevShowDocklets = readSharedStorage<boolean | null>(
        'sideflow_show_docklets',
        null
      );
      const prevShowMinimap = readSharedStorage<boolean | null>(
        'sideflow_flow_minimap',
        null
      );
      const prevSpellcheckEnabled = readSharedStorage<boolean | null>(
        'sideflow_spellcheck_enabled',
        null
      );
      const prevCustomDictionary = readSharedStorage<string[] | null>(
        'sideflow_custom_dictionary',
        null
      );
      const prevSttSettings = readSharedStorage<unknown>(
        'sideflow_stt_settings',
        null
      );
      const prevClipboardSettings = { ...clipboardSettingsRef.current };
      const prevClipboardHistory = [...clipboardHistory];

      if (normalized.drawers !== undefined) {
        setDrawers(normalized.drawers);
      }
      if (normalized.flowData !== undefined) {
        setFlowData(normalized.flowData);
      }
      if (normalized.savedDiagrams !== undefined) {
        writeSharedStorage('sideflow_flow_diagrams_v1', normalized.savedDiagrams);
      }
      if (normalized.activeDiagramId !== undefined) {
        writeSharedStorage('sideflow_active_diagram_id', normalized.activeDiagramId);
      }
      if (normalized.notes !== undefined) {
        setNotes(normalized.notes);
      }
      if (normalized.activeNoteId !== undefined) {
        setActiveNoteId(normalized.activeNoteId);
      }
      if (normalized.notesViewMode !== undefined) {
        writeSharedStorage('sideflow_notes_view_mode', normalized.notesViewMode);
      }
      if (normalized.shortcut !== undefined) {
        setShortcut(normalized.shortcut);
        void window.sideflow?.updateGlobalShortcut?.(
          normalized.shortcut.label.replace(/\s+/g, '')
        );
      }
      if (normalized.isPinned !== undefined) {
        setIsPinned(normalized.isPinned);
      }
      if (normalized.showEdgeHandle !== undefined) {
        setShowEdgeHandle(normalized.showEdgeHandle);
      }
      if (normalized.openAtLogin !== undefined) {
        setOpenAtLogin(normalized.openAtLogin);
        void window.sideflow?.setAutoLaunch?.(normalized.openAtLogin);
      }
      if (normalized.strictOfflineMode !== undefined) {
        setStrictOfflineMode(normalized.strictOfflineMode);
      }
      if (normalized.panelEdge !== undefined) {
        setPanelEdge(normalized.panelEdge);
        window.sideflow?.setPanelEdge?.(normalized.panelEdge);
      }
      if (normalized.panelWidthPercent !== undefined) {
        const clampedPct = clampPanelWidthPercent(normalized.panelWidthPercent);
        setPanelWidthPercent(clampedPct);
        panelWidthPercentRef.current = clampedPct;
        window.sideflow?.setPanelWidthPercent?.(clampedPct);
      }
      if (normalized.monitorSettings !== undefined) {
        userModifiedDisplayStateRef.current = true;
        const restoredMonitors = sanitizeMonitorSettings(
          normalized.monitorSettings
        );
        setMonitorSettings(restoredMonitors);
        const restoredEnabled = resolveEnabledDisplays(
          displays,
          restoredMonitors
        );
        if (restoredEnabled.length > 0) {
          setActiveDisplayId(restoredEnabled[0].id);
        }
        void window.sideflow?.setMonitorSettings?.(restoredMonitors);
      }
      if (normalized.dockEffect !== undefined) {
        setDockEffect(normalized.dockEffect);
      }
      if (normalized.dockIconSize !== undefined) {
        setDockIconSize(normalized.dockIconSize);
      }
      if (normalized.isDockLocked !== undefined) {
        setIsDockLocked(normalized.isDockLocked);
      }
      if (normalized.themePreset !== undefined) {
        setRawThemePreset(sanitizeThemePreset(normalized.themePreset));
      }
      if (normalized.showDocklets !== undefined) {
        writeSharedStorage('sideflow_show_docklets', normalized.showDocklets);
      }
      if (normalized.showMinimap !== undefined) {
        writeSharedStorage('sideflow_flow_minimap', normalized.showMinimap);
      }
      if (normalized.spellcheckEnabled !== undefined) {
        writeSharedStorage(
          'sideflow_spellcheck_enabled',
          normalized.spellcheckEnabled
        );
      }
      if (normalized.customDictionary !== undefined) {
        writeSharedStorage(
          'sideflow_custom_dictionary',
          normalized.customDictionary
        );
      }
      if (normalized.sttSettings !== undefined) {
        writeSharedStorage('sideflow_stt_settings', normalized.sttSettings);
      }
      if (normalized.clipboardSettings !== undefined) {
        setClipboardSettings(normalized.clipboardSettings);
      }
      if (normalized.clipboardHistory !== undefined) {
        setClipboardHistory(normalized.clipboardHistory);
      }

      if (
        normalized.savedDiagrams !== undefined ||
        normalized.activeDiagramId !== undefined
      ) {
        setFlowDiagramSyncEpoch((prev) => prev + 1);
      }
      setWorkspaceResetEpoch((prev) => prev + 1);

      notify(
        'Restored SideFlow Backup',
        'check',
        skippedUnsafeCommands > 0
          ? `Workspace configuration imported (${skippedUnsafeCommands} unsafe command(s) skipped)`
          : 'Workspace configuration imported',
        {
          durationMs: 8000,
          undoLabel: 'Undo',
          onUndo: () => {
            setDrawers(prevDrawers);
            setFlowData(prevFlowData);
            if (prevSavedDiagrams !== null) {
              writeSharedStorage('sideflow_flow_diagrams_v1', prevSavedDiagrams);
            } else {
              removeSharedStorage('sideflow_flow_diagrams_v1');
            }
            if (prevActiveDiagramId !== null) {
              writeSharedStorage(
                'sideflow_active_diagram_id',
                prevActiveDiagramId
              );
            } else {
              removeSharedStorage('sideflow_active_diagram_id');
            }
            setNotes(prevNotes);
            setActiveNoteId(prevActiveNoteId);
            if (prevNotesViewMode !== null) {
              writeSharedStorage('sideflow_notes_view_mode', prevNotesViewMode);
            } else {
              removeSharedStorage('sideflow_notes_view_mode');
            }
            setShortcut(prevShortcut);
            void window.sideflow?.updateGlobalShortcut?.(
              prevShortcut.label.replace(/\s+/g, '')
            );
            setIsPinned(prevIsPinned);
            setShowEdgeHandle(prevShowEdgeHandle);
            setOpenAtLogin(prevOpenAtLogin);
            void window.sideflow?.setAutoLaunch?.(prevOpenAtLogin);
            setStrictOfflineMode(prevStrictOfflineMode);
            setPanelEdge(prevPanelEdge);
            window.sideflow?.setPanelEdge?.(prevPanelEdge);
            const clampedPrevPct = clampPanelWidthPercent(prevPanelWidthPercent);
            setPanelWidthPercent(clampedPrevPct);
            panelWidthPercentRef.current = clampedPrevPct;
            window.sideflow?.setPanelWidthPercent?.(clampedPrevPct);
            setMonitorSettings(prevMonitorSettings);
            void window.sideflow?.setMonitorSettings?.(prevMonitorSettings);
            setDockEffect(prevDockEffect);
            setDockIconSize(prevDockIconSize);
            setIsDockLocked(prevIsDockLocked);
            setRawThemePreset(prevThemePreset);
            if (prevShowDocklets !== null) {
              writeSharedStorage('sideflow_show_docklets', prevShowDocklets);
            } else {
              removeSharedStorage('sideflow_show_docklets');
            }
            if (prevShowMinimap !== null) {
              writeSharedStorage('sideflow_flow_minimap', prevShowMinimap);
            } else {
              removeSharedStorage('sideflow_flow_minimap');
            }
            if (prevSpellcheckEnabled !== null) {
              writeSharedStorage(
                'sideflow_spellcheck_enabled',
                prevSpellcheckEnabled
              );
            } else {
              removeSharedStorage('sideflow_spellcheck_enabled');
            }
            if (prevCustomDictionary !== null) {
              writeSharedStorage(
                'sideflow_custom_dictionary',
                prevCustomDictionary
              );
            } else {
              removeSharedStorage('sideflow_custom_dictionary');
            }
            if (prevSttSettings !== null) {
              writeSharedStorage('sideflow_stt_settings', prevSttSettings);
            } else {
              removeSharedStorage('sideflow_stt_settings');
            }
            setClipboardSettings(prevClipboardSettings);
            setClipboardHistory(prevClipboardHistory);
            setFlowDiagramSyncEpoch((prev) => prev + 1);
            setWorkspaceResetEpoch((prev) => prev + 1);
          },
        }
      );
      return { success: true, skippedUnsafeCommands };
    } catch (err) {
      const reason =
        err instanceof Error && err.message
          ? err.message
          : 'Could not parse SideFlow JSON configuration';
      notify('Invalid Backup File', 'zap', reason, { variant: 'error' });
      return { success: false, error: reason };
    }
  };

  const handleToggleOpenAtLogin = (enabled: boolean) => {
    setOpenAtLogin(enabled);
    void window.sideflow?.setAutoLaunch?.(enabled);
    notify(
      enabled ? 'Launch at Login Enabled' : 'Launch at Login Disabled',
      'check',
      enabled
        ? 'SideFlow will start in the System Tray on Windows sign-in'
        : 'Removed from automatic startup'
    );
  };

  const handleCheckForUpdates = async () => {
    if (strictOfflineMode) {
      notify(
        'Update checks paused (Strict Offline Mode)',
        'zap',
        'Disable Strict Offline Mode in Trust Center to check GitHub Releases',
        { variant: 'warning' }
      );
      return;
    }

    setUpdateState((prev) => ({
      ...prev,
      status: 'checking',
      error: undefined,
    }));
    if (window.sideflow?.checkForUpdates) {
      try {
        const nextState = await window.sideflow.checkForUpdates();
        setUpdateState(nextState);
        if (nextState.status === 'downloaded' || nextState.status === 'available') {
          notify(
            `Update v${nextState.latestVersion || ''} Available`,
            'rocket',
            'Ready to install from NeoShadow7366/SideFlow'
          );
        } else if (nextState.status === 'error') {
          notify(
            'Update Check Failed',
            'zap',
            nextState.error || 'Could not reach GitHub Releases',
            { variant: 'error' }
          );
        } else {
          notify(
            'SideFlow is Up to Date',
            'check',
            `Running latest version v${nextState.currentVersion || APP_VERSION}`
          );
        }
        return;
      } catch {
        // fallback below
      }
    }

    const now = Date.now();
    setUpdateState((prev) => ({
      ...prev,
      status: 'not-available',
      latestVersion: prev.currentVersion || APP_VERSION,
      lastCheckedAt: now,
    }));
    notify(
      'SideFlow is Up to Date',
      'check',
      'Checked github.com/NeoShadow7366/SideFlow/releases'
    );
  };

  const handleCancelUpdateDownload = async () => {
    if (window.sideflow?.cancelUpdateDownload) {
      try {
        const res = await window.sideflow.cancelUpdateDownload();
        if (res?.success) {
          setUpdateState((prev) => ({
            ...prev,
            status: prev.latestVersion ? 'available' : 'idle',
            downloadPercent: undefined,
          }));
          notify('Update Download Cancelled', 'info', 'Stopped update download');
          return;
        }
      } catch {
        // ignore
      }
    }
    setUpdateState((prev) => ({
      ...prev,
      status: prev.latestVersion ? 'available' : 'idle',
      downloadPercent: undefined,
    }));
  };

  const handleInstallUpdate = async () => {
    if (window.sideflow?.installUpdateNow) {
      try {
        const res = await window.sideflow.installUpdateNow();
        if (res?.success) {
          notify(
            'Applying SideFlow Update...',
            'rocket',
            'Restarting application to complete update'
          );
          return;
        }
      } catch {
        // fall through to browser release page
      }
    }
    window.open(
      updateState.releaseUrl || 'https://github.com/NeoShadow7366/SideFlow/releases',
      '_blank',
      'noopener,noreferrer'
    );
  };

  const handleResetAllData = () => {
    try {
      removeSharedStorage('sideflow_flow_diagrams_v1');
      removeSharedStorage('sideflow_active_diagram_id');
      removeSharedStorage('sideflow_flow_minimap');
      removeSharedStorage('sideflow_show_docklets');
      removeSharedStorage('sideflow_notes_view_mode');
      removeSharedStorage('sideflow_spellcheck_enabled');
      removeSharedStorage('sideflow_custom_dictionary');
      removeSharedStorage('sideflow_stt_settings');
      removeSharedStorage('sideflow_stt_drawer_open');
      removeSharedStorage('sideflow_notes_trash_v1');
    } catch {
      // ignore storage errors
    }
    void window.sideflow?.clearSpellCheckerDictionary?.();
    setDrawers(defaultDrawers);
    setFlowData(defaultFlowData);
    setNotes(defaultNotes);
    setActiveNoteId(defaultNotes[0]?.id || 'note-1');
    setWorkspaceResetEpoch((prev) => prev + 1);
    setShortcut(defaultShortcut);
    setIsPinned(true);
    setShowEdgeHandle(true);
    setPanelEdge('right');
    setPanelWidthPercent(DEFAULT_PANEL_WIDTH_PERCENT);
    panelWidthPercentRef.current = DEFAULT_PANEL_WIDTH_PERCENT;
    userModifiedDisplayStateRef.current = true;
    setMonitorSettings(defaultMonitorSettings);
    const primary = displays.find((d) => d.isPrimary) ?? displays[0];
    if (primary) {
      setActiveDisplayId(primary.id);
      setSimulatedCursorDisplayId(primary.id);
    }
    setDockEffect('zoom');
    setDockIconSize('normal');
    setIsDockLocked(false);
    setRawThemePreset(DEFAULT_THEME_PRESET);
    setIsRecordingHotkey(false);
    setClipboardHistory([]);
    setClipboardSettings(DEFAULT_CLIPBOARD_HISTORY_SETTINGS);
    window.sideflow?.setPanelEdge?.('right');
    window.sideflow?.setPanelWidthPercent?.(DEFAULT_PANEL_WIDTH_PERCENT);
    void window.sideflow?.setMonitorSettings?.(defaultMonitorSettings);
    window.sideflow?.updateGlobalShortcut?.('Alt+Space');
    notify('Restored Default Workspace', 'check', 'All drawers, flows & notes reset');
  };

  const savedDiagramCount = Array.isArray(savedFlowDiagrams)
    ? savedFlowDiagrams.length
    : 2;

  const handleCopyClipboardEntry = useCallback(
    async (entry: ClipboardHistoryEntry) => {
      if (entry.type === 'image' && entry.imageDataUrl) {
        let copied = false;
        if (window.sideflow?.writeClipboardImage) {
          try {
            copied = Boolean(
              await window.sideflow.writeClipboardImage(entry.imageDataUrl)
            );
          } catch {
            copied = false;
          }
        }
        if (
          !copied &&
          typeof navigator !== 'undefined' &&
          navigator.clipboard?.write &&
          typeof ClipboardItem !== 'undefined'
        ) {
          try {
            const res = await fetch(entry.imageDataUrl);
            const blob = await res.blob();
            await navigator.clipboard.write([
              new ClipboardItem({ [blob.type || 'image/png']: blob }),
            ]);
            copied = true;
          } catch {
            copied = false;
          }
        }
        setClipboardHistory((prev) =>
          upsertClipboardImageEntry(
            prev,
            {
              dataUrl: entry.imageDataUrl!,
              width: entry.imageWidth,
              height: entry.imageHeight,
            },
            clipboardSettingsRef.current
          )
        );
        if (copied) {
          notify(
            'Copied PNG Image',
            'check',
            entry.text || 'Image copied to clipboard'
          );
        } else {
          notify(
            'Clipboard Image Write Blocked',
            'zap',
            'Unable to copy PNG image to clipboard',
            { variant: 'warning' }
          );
        }
        return;
      }

      let copied = false;
      if (window.sideflow?.writeClipboardText) {
        try {
          copied = Boolean(await window.sideflow.writeClipboardText(entry.text));
        } catch {
          copied = false;
        }
      }
      if (!copied && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(entry.text);
          copied = true;
        } catch {
          copied = false;
        }
      }
      setClipboardHistory((prev) =>
        upsertClipboardEntry(prev, entry.text, clipboardSettingsRef.current)
      );
      if (copied || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
        const preview = entry.text.replace(/\s+/g, ' ').trim();
        notify(
          'Copied Snippet',
          'check',
          preview.length > 48 ? `${preview.slice(0, 48)}...` : preview
        );
      } else {
        notify('Clipboard Write Blocked', 'zap', 'Unable to write snippet to clipboard', {
          variant: 'warning',
        });
      }
    },
    [notify, setClipboardHistory]
  );

  const handleTogglePinClipboardEntry = useCallback(
    (id: string) => {
      let nextPinnedState = false;
      setClipboardHistory((prev) => {
        const target = prev.find((e) => e.id === id);
        nextPinnedState = !target?.pinned;
        return togglePinClipboardEntry(prev, id);
      });
      notify(
        nextPinnedState ? 'Pinned Snippet' : 'Unpinned Snippet',
        'check',
        nextPinnedState
          ? 'Protected from auto-expiry and item limit'
          : 'Returned to chronological clipboard queue'
      );
    },
    [notify, setClipboardHistory]
  );

  const handleRemoveClipboardEntry = useCallback(
    (id: string) => {
      const removed = clipboardHistory.find((e) => e.id === id);
      const snapshot = clipboardHistory;
      setClipboardHistory((prev) => removeClipboardEntry(prev, id));
      if (removed) {
        notify('Removed Clipboard Snippet', 'check', 'Deleted from local history', {
          variant: 'info',
          undoLabel: 'Undo',
          onUndo: () => setClipboardHistory(snapshot),
        });
      }
    },
    [clipboardHistory, notify, setClipboardHistory]
  );

  const handleClearUnpinnedClipboardHistory = useCallback(() => {
    const snapshot = clipboardHistory;
    const unpinnedCount = snapshot.filter((e) => !e.pinned).length;
    if (unpinnedCount === 0) return;
    setClipboardHistory((prev) => clearUnpinnedClipboardEntries(prev));
    notify(
      'Cleared Clipboard History',
      'check',
      `Removed ${unpinnedCount} unpinned snippet(s)`,
      {
        variant: 'info',
        undoLabel: 'Undo',
        onUndo: () => setClipboardHistory(snapshot),
      }
    );
  }, [clipboardHistory, notify, setClipboardHistory]);

  const handleSaveClipboardEntryAsNote = useCallback(
    (entry: ClipboardHistoryEntry) => {
      const firstLine =
        entry.text
          .split(/\r?\n/)
          .map((l) => l.trim())
          .find(Boolean) || 'Clipped Snippet';
      const title =
        firstLine.length > 48 ? `${firstLine.slice(0, 48)}...` : firstLine;
      const newNote: NoteItem = {
        id: `note-${Date.now()}`,
        title,
        body: entry.text,
        format: 'markdown',
        updatedAt: Date.now(),
      };
      setNotes((prev) => [newNote, ...prev]);
      setActiveNoteId(newNote.id);
      setActiveTab('notes');
      window.requestAnimationFrame(() => {
        document.getElementById('tab-btn-notes')?.focus();
      });
      notify('Saved Snippet as Note', 'check', title);
    },
    [notify, setActiveNoteId, setNotes]
  );

  const handleChangeThemePreset = useCallback(
    (nextRaw: ThemePreset) => {
      const nextPreset = sanitizeThemePreset(nextRaw);
      setRawThemePreset(nextPreset);
      const meta = THEME_PRESETS.find((p) => p.id === nextPreset);
      notify(
        `Theme: ${meta?.label || nextPreset}`,
        'check',
        'Applied workspace color theme'
      );
    },
    [setRawThemePreset, notify]
  );

  const totalAppCount = drawers.reduce((sum, d) => sum + d.apps.length, 0);

  return (
    <div
      className={`h-screen w-screen relative overflow-hidden ${
        isElectronWindow ? 'bg-transparent' : 'bg-slate-950 text-slate-100'
      }`}
    >
      {/* Desktop Simulation Environment (Shown in Web/Preview Mode) */}
      {!isElectronWindow && (
        <div
          id="desktop-environment"
          data-testid="desktop-environment"
          onMouseDown={(e) => {
            if (
              !isPinned &&
              isPanelOpen &&
              (e.target as HTMLElement).id === 'desktop-environment'
            ) {
              togglePanel(false);
            }
          }}
          className="absolute inset-0 bg-cover bg-center flex flex-col justify-between p-6"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 20%, rgba(56, 189, 248, 0.18), transparent 45%), radial-gradient(circle at 80% 70%, rgba(139, 92, 246, 0.22), transparent 50%), linear-gradient(135deg, #090d16 0%, #111827 50%, #0f172a 100%)',
          }}
        >
          {/* Top Desktop Helper Banner */}
          <div className="flex flex-wrap items-center justify-between gap-4 max-w-4xl bg-slate-900/80 backdrop-blur-md border border-slate-700/60 rounded-2xl px-5 py-3.5 shadow-2xl z-10">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 via-blue-500 to-cyan-400 border border-cyan-300/30 flex items-center justify-center text-white shadow-md shadow-indigo-500/20">
                <SideFlowIcon className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="font-semibold text-sm text-white">
                    SideFlow Desktop Background Utility
                  </h1>
                  <span className="text-[11px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full font-medium">
                    Running in Tray
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  Press{' '}
                  <kbd
                    id="banner-shortcut-display"
                    className="px-1.5 py-0.5 text-[11px] font-mono bg-slate-800 text-indigo-300 rounded border border-slate-600"
                  >
                    {shortcut.label}
                  </kbd>{' '}
                  or click the edge handle / system tray icon to toggle the side
                  panel.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleShortcutToggle()}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white transition flex items-center gap-1.5 shadow-lg shadow-indigo-600/30"
              >
                <PanelRightOpen className="w-4 h-4" aria-hidden="true" />
                <span>Toggle Panel</span>
              </button>
              <button
                type="button"
                onClick={() => setIsElectronModalOpen(true)}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/80 text-xs font-medium text-slate-200 transition flex items-center gap-1.5"
              >
                <Terminal className="w-4 h-4 text-amber-400" aria-hidden="true" />
                <span>Get Native .EXE / Tray Code</span>
              </button>
            </div>
          </div>

          {/* Multi-Monitor Simulation Bar & Companion Edge Tabs (Web Preview Mode) */}
          {displays.length > 1 && safeMonitorSettings.mode !== 'primary' && (
            <div
              data-testid="simulated-multimonitor-bar"
              className="flex flex-wrap items-center gap-3 max-w-4xl bg-slate-900/75 backdrop-blur-md border border-indigo-500/30 rounded-xl px-4 py-2 text-xs z-10"
            >
              <span className="flex items-center gap-1.5 text-indigo-300 font-medium">
                <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  Active Screen: Monitor {activeDisplay?.index ?? 1} (
                  {activeEffectiveEdge === 'left' ? 'Left' : 'Right'} Edge)
                </span>
              </span>
              <div
                role="group"
                aria-label="Simulated Mouse Monitor"
                className="flex flex-wrap items-center gap-1.5"
              >
                <span className="text-[11px] text-slate-400">
                  Mouse Cursor On:
                </span>
                {displays.map((d) => {
                  const isCursorHere = simulatedCursorDisplayId === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      data-testid={`sim-cursor-monitor-${d.id}`}
                      aria-pressed={isCursorHere}
                      onClick={() => setSimulatedCursorDisplayId(d.id)}
                      className={`min-h-[28px] px-2.5 py-1 rounded-lg text-[11px] font-mono border transition ${
                        isCursorHere
                          ? 'bg-indigo-600 text-white border-indigo-400/60'
                          : 'bg-slate-800/80 hover:bg-slate-700 text-slate-300 border-slate-700'
                      }`}
                    >
                      Monitor {d.index}
                    </button>
                  );
                })}
              </div>

              {(showEdgeHandle || isDictating) &&
                enabledDisplays
                  .filter((d) => d.id !== activeDisplay?.id)
                  .map((d) => {
                    const compEdge = resolveEffectiveEdge(
                      d.id,
                      safeMonitorSettings,
                      panelEdge
                    );
                    return (
                      <button
                        key={d.id}
                        type="button"
                        data-testid={`companion-edge-tab-${d.id}`}
                        aria-label={`Open SideFlow on Monitor ${d.index} (${shortcut.label})`}
                        onClick={() => handleActivateDisplay(d.id, true)}
                        className="min-h-[28px] px-2.5 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/35 border border-indigo-400/40 text-[11px] text-indigo-200 font-medium transition"
                      >
                        Click Monitor {d.index} {compEdge === 'left' ? 'Left' : 'Right'} Edge Tab
                      </button>
                    );
                  })}
            </div>
          )}

          {/* Desktop Mock Icons (Left side) */}
          <div className="grid grid-cols-1 gap-5 w-24 my-auto opacity-85">
            <div
              role="button"
              tabIndex={0}
              aria-label="Launch Projects Explorer"
              onClick={() =>
                notify('Launching Workspace Explorer...', 'folder-open', 'explorer.exe')
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  notify(
                    'Launching Workspace Explorer...',
                    'folder-open',
                    'explorer.exe'
                  );
                }
              }}
              className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-white/10 cursor-pointer transition group"
            >
              <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400/30 flex items-center justify-center text-amber-300 group-hover:scale-105 transition">
                <Folder className="w-6 h-6" aria-hidden="true" />
              </div>
              <span className="text-[11px] text-center font-medium text-slate-200 drop-shadow">
                Projects
              </span>
            </div>
            <div
              role="button"
              tabIndex={0}
              aria-label="Open Electron Native Wrapper Guide"
              onClick={() => setIsElectronModalOpen(true)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setIsElectronModalOpen(true);
                }
              }}
              className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-white/10 cursor-pointer transition group"
            >
              <div className="w-12 h-12 rounded-2xl bg-cyan-500/20 border border-cyan-400/30 flex items-center justify-center text-cyan-300 group-hover:scale-105 transition">
                <FileCode className="w-6 h-6" aria-hidden="true" />
              </div>
              <span className="text-[11px] text-center font-medium text-slate-200 drop-shadow">
                Electron Guide
              </span>
            </div>
          </div>

          {/* Simulated OS Taskbar & System Tray */}
          <div className="fixed bottom-0 inset-x-0 h-12 bg-slate-950/90 backdrop-blur-xl border-t border-slate-800/80 px-4 flex items-center justify-between z-40">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-slate-800/90 flex items-center justify-center text-sky-400">
                <LayoutGrid className="w-4 h-4" aria-hidden="true" />
              </div>
              <span className="text-xs text-slate-400 hidden sm:inline">
                Desktop Simulation Mode
              </span>
            </div>

            {/* System Tray Area (Bottom Right) */}
            <div className="flex items-center gap-2">
              {/* Tray Popup Menu */}
              {isTrayMenuOpen && (
                <div
                  id="tray-context-menu"
                  role="menu"
                  aria-label="SideFlow System Tray Menu"
                  onKeyDown={(e) => {
                    const items = Array.from(
                      e.currentTarget.querySelectorAll<HTMLElement>(
                        '[role="menuitem"]'
                      )
                    );
                    if (items.length === 0) return;
                    const currentIdx = items.indexOf(
                      document.activeElement as HTMLElement
                    );
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      const next = items[(currentIdx + 1) % items.length];
                      next?.focus();
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      const prev =
                        items[
                          (currentIdx - 1 + items.length) % items.length
                        ];
                      prev?.focus();
                    } else if (e.key === 'Home') {
                      e.preventDefault();
                      items[0]?.focus();
                    } else if (e.key === 'End') {
                      e.preventDefault();
                      items[items.length - 1]?.focus();
                    } else if (e.key === 'Tab') {
                      setIsTrayMenuOpen(false);
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsTrayMenuOpen(false);
                      window.requestAnimationFrame(() => {
                        document.getElementById('tray-toggle-btn')?.focus();
                      });
                    }
                  }}
                  className="absolute bottom-14 right-4 w-56 bg-slate-900/95 backdrop-blur-xl border border-slate-700 rounded-2xl p-2 shadow-2xl z-50"
                >
                  <div className="px-3 py-2 border-b border-slate-800 mb-1">
                    <p className="text-xs font-semibold text-white">
                      SideFlow Background Service
                    </p>
                    <p className="text-[11px] text-emerald-400 flex items-center gap-1 mt-0.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                      Active in System Tray
                    </p>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      const willOpen = !isPanelOpen;
                      togglePanel();
                      setIsTrayMenuOpen(false);
                      if (willOpen) {
                        window.requestAnimationFrame(() => {
                          document
                            .getElementById(`tab-btn-${activeTabRef.current}`)
                            ?.focus();
                        });
                      }
                    }}
                    className="w-full text-left px-3 py-2 text-xs rounded-xl hover:bg-slate-800 flex items-center justify-between text-slate-200"
                  >
                    <span className="flex items-center gap-2">
                      <PanelRight
                        className="w-3.5 h-3.5 text-indigo-400"
                        aria-hidden="true"
                      />
                      Toggle Side Panel
                    </span>
                    <span
                      id="tray-shortcut-label"
                      className="text-[11px] font-mono text-slate-400"
                    >
                      {shortcut.label.replace(/\s+/g, '')}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActiveTab('drawers');
                      togglePanel(true);
                      setIsTrayMenuOpen(false);
                      window.requestAnimationFrame(() => {
                        document.getElementById('tab-btn-drawers')?.focus();
                      });
                    }}
                    className="w-full text-left px-3 py-2 text-xs rounded-xl hover:bg-slate-800 flex items-center gap-2 text-slate-200"
                  >
                    <Grid className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />{' '}
                    Open App Drawers
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActiveTab('flowchart');
                      togglePanel(true);
                      setIsTrayMenuOpen(false);
                      window.requestAnimationFrame(() => {
                        document.getElementById('tab-btn-flowchart')?.focus();
                      });
                    }}
                    className="w-full text-left px-3 py-2 text-xs rounded-xl hover:bg-slate-800 flex items-center gap-2 text-slate-200"
                  >
                    <GitBranch
                      className="w-3.5 h-3.5 text-cyan-400"
                      aria-hidden="true"
                    />{' '}
                    Quick Flowchart
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActiveTab('notes');
                      togglePanel(true);
                      setIsTrayMenuOpen(false);
                      window.requestAnimationFrame(() => {
                        document.getElementById('tab-btn-notes')?.focus();
                      });
                    }}
                    className="w-full text-left px-3 py-2 text-xs rounded-xl hover:bg-slate-800 flex items-center gap-2 text-slate-200"
                  >
                    <Mic className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />{' '}
                    Voice Dictation Note
                  </button>
                  <div className="border-t border-slate-800 my-1" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsTrayMenuOpen(false);
                      setIsRecordingHotkey(false);
                      commandPaletteOpenedFromClosedRef.current = !isPanelOpen;
                      commandPaletteDidNavigateRef.current = false;
                      pruneClipboardBeforePaletteOpen();
                      window.dispatchEvent(
                        new CustomEvent('sideflow:dismiss-portals')
                      );
                      togglePanel(true);
                      setIsCommandPaletteOpen(true);
                    }}
                    className="w-full text-left px-3 py-2 text-xs rounded-xl hover:bg-slate-800 flex items-center justify-between text-slate-200"
                  >
                    <span className="flex items-center gap-2">
                      <Search
                        className="w-3.5 h-3.5 text-indigo-400"
                        aria-hidden="true"
                      />
                      Command Palette
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      ({modLabel}+K)
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsTrayMenuOpen(false);
                      togglePanel(true);
                      setIsOnboardingModalOpen(true);
                    }}
                    className="w-full text-left px-3 py-2 text-xs rounded-xl hover:bg-slate-800 flex items-center gap-2 text-slate-200"
                  >
                    <HelpCircle
                      className="w-3.5 h-3.5 text-cyan-400"
                      aria-hidden="true"
                    />{' '}
                    Setup Wizard &amp; Help
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      handlePrefetchTab('settings');
                      setActiveTab('settings');
                      togglePanel(true);
                      setIsTrayMenuOpen(false);
                      window.requestAnimationFrame(() => {
                        document
                          .querySelector(
                            '[data-testid="multi-monitor-settings-card"]'
                          )
                          ?.scrollIntoView?.({ block: 'nearest' });
                        document.getElementById('tab-btn-settings')?.focus();
                      });
                    }}
                    className="w-full text-left px-3 py-2 text-xs rounded-xl hover:bg-slate-800 flex items-center gap-2 text-slate-200"
                  >
                    <Monitor
                      className="w-3.5 h-3.5 text-sky-400"
                      aria-hidden="true"
                    />{' '}
                    Monitor Display
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      handlePrefetchTab('settings');
                      setActiveTab('settings');
                      togglePanel(true);
                      setIsTrayMenuOpen(false);
                      void handleCheckForUpdates();
                      window.requestAnimationFrame(() => {
                        document.getElementById('tab-btn-settings')?.focus();
                      });
                    }}
                    className="w-full text-left px-3 py-2 text-xs rounded-xl hover:bg-slate-800 flex items-center gap-2 text-slate-200"
                  >
                    <RefreshCw
                      className="w-3.5 h-3.5 text-emerald-400"
                      aria-hidden="true"
                    />{' '}
                    Check for Updates
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      handlePrefetchTab('settings');
                      setActiveTab('settings');
                      togglePanel(true);
                      setIsTrayMenuOpen(false);
                      window.requestAnimationFrame(() => {
                        document.getElementById('tab-btn-settings')?.focus();
                      });
                    }}
                    className="w-full text-left px-3 py-2 text-xs rounded-xl hover:bg-slate-800 flex items-center gap-2 text-slate-300"
                  >
                    <Settings
                      className="w-3.5 h-3.5 text-slate-400"
                      aria-hidden="true"
                    />{' '}
                    Configure Hotkey
                  </button>
                </div>
              )}

              {/* System Tray Button */}
              <button
                type="button"
                id="tray-toggle-btn"
                onClick={() => setIsTrayMenuOpen((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={isTrayMenuOpen}
                aria-controls="tray-context-menu"
                title="SideFlow System Tray Icon (Click for menu)"
                className="px-2.5 py-1.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/40 flex items-center gap-2 text-indigo-300 transition"
              >
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-400" />
                </span>
                <SideFlowIcon className="w-4 h-4" aria-hidden="true" />
                <span className="text-xs font-medium">SideFlow Tray</span>
              </button>

              <div className="flex items-center gap-2 text-slate-400 text-xs pl-2 border-l border-slate-800">
                <Wifi className="w-3.5 h-3.5" aria-hidden="true" />
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span
                  id="tray-clock"
                  className="font-mono text-[11px] text-slate-300"
                >
                  {clockTime}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Discrete Screen-Reader Background Dictation Status Announcer (Active across all tabs) */}
      <div className="sr-only" role="status" aria-live="polite">
        {isDictating ? 'Voice dictation active across SideFlow' : ''}
      </div>

      {/* Screen Edge Peek Handle (When Panel is Closed — Offset to 28% top to avoid OS scrollbar thumb collisions) */}
      <button
        type="button"
        id="edge-peek-handle"
        data-testid="edge-peek-handle"
        onMouseEnter={() => {
          if (!isPanelOpen) {
            window.sideflow?.setIgnoreMouseEvents?.(false);
          }
        }}
        onMouseLeave={() => {
          if (!isPanelOpen) {
            window.sideflow?.setIgnoreMouseEvents?.(true);
          }
        }}
        onClick={() => {
          togglePanel(true);
          window.requestAnimationFrame(() => {
            document.getElementById(`tab-btn-${activeTabRef.current}`)?.focus();
          });
        }}
        tabIndex={!isPanelOpen && (showEdgeHandle || isDictating) ? 0 : -1}
        aria-hidden={isPanelOpen || (!showEdgeHandle && !isDictating)}
        aria-label={
          isDictating
            ? `Voice Dictation Active — Click to Open SideFlow (${shortcut.label})`
            : `Open SideFlow Panel (${shortcut.label})`
        }
        title={
          isDictating
            ? `Voice Dictation Active — Click to Open SideFlow (${shortcut.label})`
            : `Open SideFlow Panel (${shortcut.label})`
        }
        className={`fixed ${
          activeEffectiveEdge === 'left'
            ? 'left-0 rounded-r-xl border-2 border-l-0'
            : 'right-0 rounded-l-xl border-2 border-r-0'
        } top-[28%] -translate-y-1/2 z-30 ${
          isDictating
            ? 'bg-rose-700 hover:bg-rose-800 border-rose-300 text-white'
            : 'bg-slate-800/95 hover:bg-slate-800 border-indigo-400 text-slate-50'
        } py-5 px-1 shadow-lg transition-all duration-300 motion-reduce:transition-none hover:px-2.5 focus-visible:![outline-offset:-3px] focus-visible:px-2.5 group flex flex-col items-center gap-2 ${
          !isPanelOpen && (showEdgeHandle || isDictating)
            ? 'opacity-100'
            : 'opacity-0 pointer-events-none invisible'
        }`}
      >
        {isDictating && (
          <span
            data-testid="collapsed-dictation-indicator"
            className="relative flex h-2.5 w-2.5"
          >
            <span className="animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
            <Mic className="relative w-2.5 h-2.5 text-white" aria-hidden="true" />
          </span>
        )}
        {activeEffectiveEdge === 'left' ? (
          <ChevronRight
            className="w-4 h-4 group-hover:translate-x-0.5 transition-transform motion-reduce:transition-none"
            aria-hidden="true"
          />
        ) : (
          <ChevronLeft
            className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform motion-reduce:transition-none"
            aria-hidden="true"
          />
        )}
      </button>

      {/* Main Slide-Out Side Panel */}
      <aside
        id="side-panel"
        data-testid="side-panel"
        data-width-percent={effectivePanelWidthPercent}
        data-active-display-id={activeDisplay?.id ?? 1}
        data-effective-edge={activeEffectiveEdge}
        aria-label="SideFlow Utility Panel"
        aria-hidden={!isPanelOpen}
        style={
          isElectronWindow
            ? undefined
            : {
                width: `${effectivePanelWidthPercent}%`,
                minWidth: '320px',
                maxWidth: '90vw',
              }
        }
        className={`fixed top-0 ${
          activeEffectiveEdge === 'left'
            ? 'left-0 border-r shadow-[20px_0_50px_rgba(0,0,0,0.65)]'
            : 'right-0 border-l shadow-[-20px_0_50px_rgba(0,0,0,0.65)]'
        } ${
          isElectronWindow ? 'bottom-0 w-full' : 'bottom-12'
        } bg-slate-900/90 backdrop-blur-2xl border-slate-700/70 z-30 flex flex-col side-panel-transition ${
          isPanelOpen
            ? 'translate-x-0'
            : activeEffectiveEdge === 'left'
            ? '-translate-x-full opacity-0 pointer-events-none invisible'
            : 'translate-x-full opacity-0 pointer-events-none invisible'
        }`}
      >
        {/* Skip Link for Keyboard Landmark Navigation */}
        <a
          href="#sideflow-main"
          data-testid="skip-to-workspace-link"
          onClick={(e) => {
            e.preventDefault();
            document.getElementById('sideflow-main')?.focus();
          }}
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-1.5 focus:rounded-lg focus:bg-indigo-600 focus:text-white focus:text-xs focus:font-semibold"
        >
          Skip to active workspace
        </a>

        {/* Interactive On-The-Fly Edge Resize Handle */}
        <div
          id="panel-resize-handle"
          data-testid="panel-resize-handle"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize SideFlow Panel Width"
          aria-valuemin={MIN_PANEL_WIDTH_PERCENT}
          aria-valuemax={MAX_PANEL_WIDTH_PERCENT}
          aria-valuenow={effectivePanelWidthPercent}
          tabIndex={isPanelOpen ? 0 : -1}
          title={`Drag to resize panel (${effectivePanelWidthPercent}% of screen) • Double-click to reset`}
          onPointerDown={(e) => {
            if (e.button !== undefined && e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            activePointerIdRef.current = e.pointerId ?? 1;
            try {
              (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
            } catch {
              // ignore when synthetic PointerEvent is used in jsdom
            }
            resizeDragStartRef.current = {
              startX: e.clientX,
              startScreenX: e.screenX,
              startPercent: panelWidthPercentRef.current,
              hasChanged: false,
            };
            setIsResizingPanel(true);
          }}
          onMouseDown={(e) => {
            if (
              activePointerIdRef.current !== null ||
              resizeDragStartRef.current !== null
            ) {
              return;
            }
            e.preventDefault();
            e.stopPropagation();
            resizeDragStartRef.current = {
              startX: e.clientX,
              startScreenX: e.screenX,
              startPercent: panelWidthPercentRef.current,
              hasChanged: false,
            };
            setIsResizingPanel(true);
          }}
          onDoubleClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            handleChangePanelWidthPercent(DEFAULT_PANEL_WIDTH_PERCENT, true);
          }}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 5 : 1;
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              const delta = activeEffectiveEdge === 'right' ? step : -step;
              handleChangePanelWidthPercent(panelWidthPercent + delta, true);
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              const delta = activeEffectiveEdge === 'left' ? step : -step;
              handleChangePanelWidthPercent(panelWidthPercent + delta, true);
            } else if (e.key === 'Home') {
              e.preventDefault();
              handleChangePanelWidthPercent(MIN_PANEL_WIDTH_PERCENT, true);
            } else if (e.key === 'End') {
              e.preventDefault();
              handleChangePanelWidthPercent(MAX_PANEL_WIDTH_PERCENT, true);
            }
          }}
          className={`absolute top-0 bottom-0 ${
            activeEffectiveEdge === 'left'
              ? isElectronWindow
                ? 'right-0'
                : 'right-0 translate-x-1/2'
              : isElectronWindow
              ? 'left-0'
              : 'left-0 -translate-x-1/2'
          } w-6 cursor-ew-resize z-40 group flex items-center justify-center select-none`}
        >
          <div
            className={`w-1 h-full transition-colors ${
              isResizingPanel
                ? 'bg-indigo-500/80 shadow-[0_0_12px_rgba(99,102,241,0.8)]'
                : 'bg-transparent group-hover:bg-indigo-500/50'
            }`}
          />
          <div
            className={`absolute top-1/2 -translate-y-1/2 w-2.5 h-12 rounded-full border flex flex-col items-center justify-center gap-0.5 transition-all ${
              isResizingPanel
                ? 'bg-indigo-600 border-indigo-300 scale-110 shadow-lg'
                : 'bg-slate-800/90 border-slate-400/90 group-hover:bg-indigo-600/90 group-hover:border-indigo-400'
            }`}
          >
            <span className="w-0.5 h-3 rounded-full bg-slate-300/80" />
          </div>
          {isResizingPanel && (
            <div
              data-testid="panel-resize-hud"
              className={`absolute top-1/2 -translate-y-1/2 ${
                activeEffectiveEdge === 'left' ? 'left-4' : 'right-4'
              } px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-mono text-xs font-semibold shadow-xl border border-indigo-300/60 whitespace-nowrap pointer-events-none`}
            >
              {effectivePanelWidthPercent}%
            </div>
          )}
        </div>

        <Header
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          onPrefetchTab={handlePrefetchTab}
          onPrefetchCommandPalette={() => {
            void CommandPalette.preload();
          }}
          isPinned={isPinned}
          onTogglePin={() => togglePin()}
          onClosePanel={() => togglePanel(false)}
          onOpenCommandPalette={() => {
            setIsRecordingHotkey(false);
            commandPaletteOpenedFromClosedRef.current = false;
            commandPaletteDidNavigateRef.current = false;
            pruneClipboardBeforePaletteOpen();
            window.dispatchEvent(new CustomEvent('sideflow:dismiss-portals'));
            setIsCommandPaletteOpen(true);
          }}
          onOpenOnboardingWizard={() => setIsOnboardingModalOpen(true)}
          shortcutLabel={shortcut.label}
          isDictating={isDictating}
          effectiveEdge={activeEffectiveEdge}
          isElectron={isElectronWindow}
          isWideStudio={effectivePanelWidthPercent >= 55}
          onToggleWideStudio={() => {
            const currentW = effectivePanelWidthPercent;
            const nextW = currentW >= 55 ? DEFAULT_PANEL_WIDTH_PERCENT : 65;
            handleChangePanelWidthPercent(nextW, true);
          }}
        />

        <main
          id="sideflow-main"
          tabIndex={-1}
          className="flex-1 flex flex-col overflow-hidden min-h-0"
        >
        {activeTab === 'drawers' && (
          <div
            role="tabpanel"
            id="tabpanel-drawers"
            aria-labelledby="tab-btn-drawers"
            className={`flex-1 flex flex-col overflow-hidden ${
              activeEffectiveEdge === 'left'
                ? isElectronWindow
                  ? 'pr-6'
                  : 'pr-3'
                : isElectronWindow
                ? 'pl-6'
                : ''
            }`}
          >
            <DockView
              drawers={drawers}
              onChangeDrawers={setDrawers}
              onNotify={notify}
              isLocked={isDockLocked}
              onToggleLock={() => setIsDockLocked((prev) => !prev)}
              dockEffect={dockEffect}
              dockIconSize={dockIconSize}
              isPanelOpen={isPanelOpen}
              onRecordingAppHotkeyChange={setIsRecordingAppHotkey}
            />
          </div>
        )}

        {activeTab === 'flowchart' && (
          <div
            role="tabpanel"
            id="tabpanel-flowchart"
            aria-labelledby="tab-btn-flowchart"
            className={`flex-1 flex flex-col overflow-hidden ${
              activeEffectiveEdge === 'left'
                ? isElectronWindow
                  ? 'pr-6'
                  : 'pr-3'
                : isElectronWindow
                ? 'pl-6'
                : ''
            }`}
          >
            <FlowCanvas
              key={`${workspaceResetEpoch}-${flowDiagramSyncEpoch}`}
              flowData={flowData}
              onChangeFlowData={setFlowData}
              onNotify={notify}
              panelWidthPercent={effectivePanelWidthPercent}
              onInsertMermaidToNote={(mermaidCode) => {
                const fenced = `\n\`\`\`mermaid\n${mermaidCode.trim()}\n\`\`\`\n`;
                if (notes.length === 0) {
                  const createdId = `note-${Date.now()}`;
                  const createdTitle = 'Architecture Diagram';
                  setActiveNoteId(createdId);
                  setNotes([
                    {
                      id: createdId,
                      title: createdTitle,
                      body: fenced.trimStart(),
                      updatedAt: Date.now(),
                    },
                  ]);
                  notify(
                    'Inserted Mermaid into Note',
                    'check',
                    `Appended \`\`\`mermaid block to "${createdTitle}"`
                  );
                  return;
                }
                const targetNote =
                  notes.find((n) => n.id === activeNoteId) ?? notes[0];
                const targetId = targetNote.id;
                const targetTitle = targetNote.title || 'Scratchpad Note';
                setNotes((prev) =>
                  prev.map((n) => {
                    if (n.id !== targetId) return n;
                    if (n.format === 'adf') {
                      const validated = n.adfDoc
                        ? validateAndNormalizeAdfDoc(n.adfDoc)
                        : null;
                      const baseDoc: AdfDocNode =
                        validated && validated.valid
                          ? validated.doc
                          : markdownToAdf(n.body);
                      const trimmedMermaid = mermaidCode.trim();
                      const mermaidBlock: AdfBlockNode = {
                        type: 'codeBlock',
                        attrs: { language: 'mermaid' },
                        content: trimmedMermaid
                          ? [{ type: 'text', text: trimmedMermaid }]
                          : [],
                      };
                      const nextDoc: AdfDocNode = {
                        version: 1,
                        type: 'doc',
                        content: [...baseDoc.content, mermaidBlock],
                      };
                      return {
                        ...n,
                        adfDoc: nextDoc,
                        body: adfToMarkdown(nextDoc),
                        updatedAt: Date.now(),
                      };
                    }
                    return {
                      ...n,
                      body: `${n.body.replace(/\s+$/, '')}${
                        n.body.trim() ? '\n' : ''
                      }${fenced}`,
                      updatedAt: Date.now(),
                    };
                  })
                );
                notify(
                  'Inserted Mermaid into Note',
                  'check',
                  `Appended \`\`\`mermaid block to "${targetTitle}"`
                );
              }}
            />
          </div>
        )}

        {(activeTab === 'notes' || isDictating) && (
          <div
            role="tabpanel"
            id="tabpanel-notes"
            aria-labelledby="tab-btn-notes"
            hidden={activeTab !== 'notes'}
            className={
              activeTab === 'notes'
                ? `flex-1 flex flex-col overflow-hidden ${
                    activeEffectiveEdge === 'left'
                      ? isElectronWindow
                        ? 'pr-6'
                        : 'pr-3'
                      : isElectronWindow
                      ? 'pl-6'
                      : ''
                  }`
                : 'hidden'
            }
          >
            <NotesView
              key={stableNotesResetEpochRef.current}
              notes={notes}
              onChangeNotes={setNotes}
              activeNoteId={activeNoteId}
              onChangeActiveNoteId={setActiveNoteId}
              isPanelOpen={isPanelOpen}
              isActiveTab={activeTab === 'notes'}
              onDictatingChange={setIsDictating}
              onNotify={notify}
              onOpenMermaidInFlow={(nextFlow) => {
                const previousFlow = JSON.parse(
                  JSON.stringify(flowData)
                ) as FlowchartState;
                const prevDiagrams = readSharedStorage<FlowDiagramItem[] | null>(
                  'sideflow_flow_diagrams_v1',
                  null
                );
                const prevActiveDiagramId = readSharedStorage<string | null>(
                  'sideflow_active_diagram_id',
                  null
                );
                try {
                  const activeDiagId = prevActiveDiagramId || 'flow-1';
                  if (Array.isArray(prevDiagrams)) {
                    const updatedDiags = prevDiagrams.map((d) =>
                      d.id === activeDiagId
                        ? { ...d, flowData: nextFlow, updatedAt: Date.now() }
                        : d
                    );
                    writeSharedStorage(
                      'sideflow_flow_diagrams_v1',
                      updatedDiags
                    );
                  } else {
                    const seeded: FlowDiagramItem[] = [
                      {
                        id: 'flow-1',
                        title: 'Hotkey Launch Flow',
                        flowData:
                          activeDiagId === 'flow-1'
                            ? nextFlow
                            : JSON.parse(JSON.stringify(flowData)),
                        updatedAt: Date.now(),
                      },
                      {
                        id: 'flow-2',
                        title: 'CI/CD Deployment Pipeline',
                        flowData:
                          activeDiagId === 'flow-2'
                            ? nextFlow
                            : getSeededCiCdDiagramFlow(),
                        updatedAt: Date.now() - 60000,
                      },
                    ];
                    writeSharedStorage('sideflow_flow_diagrams_v1', seeded);
                  }
                } catch {
                  // ignore
                }
                setFlowData(nextFlow);
                setActiveTab('flowchart');
                notify(
                  'Opened Mermaid in Flow Tab',
                  'check',
                  `${nextFlow.nodes.length} nodes loaded onto canvas`,
                  {
                    variant: 'info',
                    undoLabel: 'Undo',
                    onUndo: () => {
                      try {
                        if (prevDiagrams !== null) {
                          writeSharedStorage(
                            'sideflow_flow_diagrams_v1',
                            prevDiagrams
                          );
                        } else {
                          removeSharedStorage('sideflow_flow_diagrams_v1');
                        }
                        if (prevActiveDiagramId !== null) {
                          writeSharedStorage(
                            'sideflow_active_diagram_id',
                            prevActiveDiagramId
                          );
                        } else {
                          removeSharedStorage('sideflow_active_diagram_id');
                        }
                      } catch {
                        // ignore
                      }
                      setFlowData(previousFlow);
                      setWorkspaceResetEpoch((prev) => prev + 1);
                    },
                  }
                );
              }}
            />
          </div>
        )}

        {activeTab === 'settings' && (
          <div
            role="tabpanel"
            id="tabpanel-settings"
            aria-labelledby="tab-btn-settings"
            className={`flex-1 flex flex-col overflow-hidden ${
              activeEffectiveEdge === 'left'
                ? isElectronWindow
                  ? 'pr-6'
                  : 'pr-3'
                : isElectronWindow
                ? 'pl-6'
                : ''
            }`}
          >
            <SettingsView
              shortcut={shortcut}
              isRecordingHotkey={isRecordingHotkey}
              onStartRecordingHotkey={() => setIsRecordingHotkey((prev) => !prev)}
              onCancelRecordingHotkey={() => setIsRecordingHotkey(false)}
              onResetHotkey={handleResetHotkey}
              isPinned={isPinned}
              onTogglePin={togglePin}
              showEdgeHandle={showEdgeHandle}
              onToggleEdgeHandle={setShowEdgeHandle}
              openAtLogin={openAtLogin}
              onToggleOpenAtLogin={handleToggleOpenAtLogin}
              updateState={updateState}
              onCheckForUpdates={handleCheckForUpdates}
              onCancelUpdateDownload={handleCancelUpdateDownload}
              onInstallUpdate={handleInstallUpdate}
              panelEdge={panelEdge}
              onChangePanelEdge={handleChangePanelEdge}
              panelWidthPercent={effectivePanelWidthPercent}
              onChangePanelWidthPercent={(nextPct) =>
                handleChangePanelWidthPercent(nextPct, true)
              }
              displays={displays}
              activeDisplayId={activeDisplay?.id}
              monitorSettings={safeMonitorSettings}
              onChangeMonitorSettings={handleChangeMonitorSettings}
              onActivateDisplay={(id) => handleActivateDisplay(id, true)}
              onRefreshDisplays={handleRefreshDisplays}
              dockEffect={dockEffect}
              onChangeDockEffect={(effect) => {
                setDockEffect(effect);
                notify('Updated Dock Hover Effect', 'check', `Effect: ${effect.toUpperCase()}`);
              }}
              dockIconSize={dockIconSize}
              onChangeDockIconSize={(size) => {
                setDockIconSize(size);
                notify('Updated Dock Tile Size', 'check', `Size: ${size.toUpperCase()}`);
              }}
              isDockLocked={isDockLocked}
              onToggleDockLock={(locked) => {
                setIsDockLocked(locked);
                notify(
                  locked ? 'Dock Icons Locked' : 'Dock Icons Unlocked',
                  'check',
                  locked ? 'Reordering disabled' : 'Reordering enabled'
                );
              }}
              themePreset={themePreset}
              onChangeThemePreset={handleChangeThemePreset}
              isElectron={isElectronWindow}
              countsSummary={{
                drawers: drawers.length,
                apps: totalAppCount,
                diagrams: savedDiagramCount,
                notes: notes.length,
              }}
              onOpenElectronModal={() => setIsElectronModalOpen(true)}
              onOpenOnboardingWizard={() => setIsOnboardingModalOpen(true)}
              strictOfflineMode={strictOfflineMode}
              onToggleStrictOfflineMode={(enabled) => {
                setStrictOfflineMode(enabled);
                notify(
                  enabled
                    ? 'Strict Offline Mode Enabled'
                    : 'Strict Offline Mode Disabled',
                  'check',
                  enabled
                    ? 'Outbound GitHub update checks blocked'
                    : 'Outbound GitHub update checks allowed'
                );
              }}
              isDictating={isDictating}
              onRepairShortcutConflict={(fallbackShortcut) => {
                setShortcut(fallbackShortcut);
                void window.sideflow?.updateGlobalShortcut?.(
                  fallbackShortcut.label.replace(/\s+/g, '')
                );
                notify(
                  'Resolved Shortcut Conflict',
                  'check',
                  `Switched global toggle shortcut to ${fallbackShortcut.label}`
                );
              }}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
              onResetAllData={handleResetAllData}
              onApplyRestoredStoreSnapshot={(store) => {
                if (
                  store.sideflow_panel_edge === 'left' ||
                  store.sideflow_panel_edge === 'right'
                ) {
                  window.sideflow?.setPanelEdge?.(store.sideflow_panel_edge);
                }
                if (typeof store.sideflow_panel_width_percent === 'number') {
                  const clamped = clampPanelWidthPercent(
                    store.sideflow_panel_width_percent
                  );
                  panelWidthPercentRef.current = clamped;
                  window.sideflow?.setPanelWidthPercent?.(clamped);
                }
                if (
                  store.sideflow_monitor_settings &&
                  typeof store.sideflow_monitor_settings === 'object'
                ) {
                  void window.sideflow?.setMonitorSettings?.(
                    sanitizeMonitorSettings(
                      store.sideflow_monitor_settings as MonitorSettings
                    )
                  );
                }
                if (
                  store.sideflow_shortcut &&
                  typeof store.sideflow_shortcut === 'object' &&
                  typeof (store.sideflow_shortcut as ShortcutConfig).label ===
                    'string'
                ) {
                  void window.sideflow?.updateGlobalShortcut?.(
                    (store.sideflow_shortcut as ShortcutConfig).label.replace(
                      /\s+/g,
                      ''
                    )
                  );
                }
                if (typeof store.sideflow_open_at_login === 'boolean') {
                  void window.sideflow?.setAutoLaunch?.(
                    store.sideflow_open_at_login
                  );
                }
                setFlowDiagramSyncEpoch((prev) => prev + 1);
                setWorkspaceResetEpoch((prev) => prev + 1);
              }}
              clipboardSettings={clipboardSettingsRef.current}
              clipboardEntryCount={clipboardHistory.length}
              clipboardUnpinnedCount={
                clipboardHistory.filter((e) => !e.pinned).length
              }
              onChangeClipboardSettings={(next) => {
                setClipboardSettings(next);
                setClipboardHistory((prev) =>
                  pruneExpiredClipboardEntries(prev, next.retentionHours)
                );
              }}
              onClearUnpinnedClipboardHistory={
                handleClearUnpinnedClipboardHistory
              }
            />
          </div>
        )}
        </main>
      </aside>

      {/* Semantic 3-Slot Toast Queue (Placed after #side-panel in DOM order for 1-2 Tab reachability) */}
      <div
        id="app-launch-toast"
        data-variant={toasts[toasts.length - 1]?.variant || 'info'}
        aria-hidden={toasts.length === 0}
        onMouseEnter={() => {
          toastHoverOrFocusRef.current = true;
          clearAllToastTimers();
        }}
        onMouseLeave={() => {
          toastHoverOrFocusRef.current = false;
          if (toasts.length > 0) {
            resumeAllToastTimers(toasts);
          }
        }}
        onFocusCapture={() => {
          toastHoverOrFocusRef.current = true;
          clearAllToastTimers();
        }}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            toastHoverOrFocusRef.current = false;
            if (toasts.length > 0) {
              resumeAllToastTimers(toasts);
            }
          }
        }}
        className={`fixed ${
          isElectronWindow ? 'bottom-16 right-4' : 'bottom-16 left-6'
        } flex flex-col gap-2 transition-all duration-300 motion-reduce:transition-none z-50 max-w-[min(28rem,calc(100vw-2rem))] ${
          toasts.length > 0
            ? 'opacity-100 translate-y-0'
            : 'opacity-0 pointer-events-none translate-y-4'
        }`}
      >
        {toasts.length === 0 ? (
          <div className="hidden">
            <div id="toast-title">Launching Application...</div>
            <div id="toast-cmd" />
          </div>
        ) : (
          toasts.map((item, idx) => {
            const isPrimary = idx === toasts.length - 1;
            return (
              <div
                key={item.id}
                data-testid="toast-item"
                data-variant={item.variant || 'info'}
                role={item.variant === 'error' ? 'alert' : 'status'}
                aria-live={item.variant === 'error' ? 'assertive' : 'polite'}
                className={`bg-slate-900/95 border ${
                  item.variant === 'error'
                    ? 'border-rose-500/60'
                    : item.variant === 'warning'
                    ? 'border-amber-500/60'
                    : item.variant === 'success'
                    ? 'border-emerald-500/50'
                    : 'border-indigo-500/40'
                } text-white px-4 py-3 rounded-2xl shadow-2xl backdrop-blur-md flex items-center gap-3`}
              >
                <div
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                    item.variant === 'error'
                      ? 'bg-rose-500/20 border-rose-500/40 text-rose-400'
                      : item.variant === 'warning'
                      ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                      : item.variant === 'success'
                      ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                      : 'bg-indigo-500/20 border-indigo-500/40 text-indigo-400'
                  }`}
                >
                  <DynamicIcon
                    name={item.icon || 'rocket'}
                    className="w-5 h-5"
                    aria-hidden="true"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div
                    id={isPrimary ? 'toast-title' : undefined}
                    className="text-xs font-semibold text-white select-text cursor-text"
                  >
                    {item.title}
                  </div>
                  <div
                    id={isPrimary ? 'toast-cmd' : undefined}
                    className="text-[11px] font-mono text-slate-300 max-w-xs truncate select-text cursor-text"
                  >
                    {item.subtitle}
                  </div>
                </div>
                {item.onUndo && (
                  <button
                    type="button"
                    data-testid="toast-undo-btn"
                    title="Undo (Alt+U)"
                    onClick={() => {
                      const undoHandler = item.onUndo;
                      dismissToastById(item.id);
                      undoHandler?.();
                    }}
                    className="min-h-[28px] px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white flex items-center gap-1 shrink-0 transition"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>{item.undoLabel || 'Undo'}</span>
                    <span className="text-[11px] font-mono opacity-85 hidden sm:inline">
                      (Alt+U)
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() => dismissToastById(item.id)}
                  className="w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 shrink-0 transition"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Global Ctrl+K Command Palette */}
      {isCommandPaletteOpen && (
        <CommandPalette
          isOpen={isCommandPaletteOpen}
          onClose={() => {
            const openedFromClosed = commandPaletteOpenedFromClosedRef.current;
            commandPaletteOpenedFromClosedRef.current = false;
            setIsCommandPaletteOpen(false);
            if (openedFromClosed) {
              window.requestAnimationFrame(() => {
                if (
                  !isPanelOpenRef.current ||
                  commandPaletteDidNavigateRef.current ||
                  document.body.hasAttribute('data-sideflow-modal-open')
                ) {
                  commandPaletteDidNavigateRef.current = false;
                  return;
                }
                const activeEl = document.activeElement;
                const sidePanel = document.getElementById('side-panel');
                if (
                  !activeEl ||
                  activeEl === document.body ||
                  activeEl.id === 'edge-peek-handle' ||
                  (sidePanel && !sidePanel.contains(activeEl))
                ) {
                  document
                    .getElementById(`tab-btn-${activeTabRef.current}`)
                    ?.focus();
                }
              });
            }
          }}
          drawers={drawers}
          notes={notes}
          activeNoteId={activeNoteId}
          flowData={flowData}
          activeTab={activeTab}
          isPinned={isPinned}
          panelEdge={panelEdge}
          isDockLocked={isDockLocked}
          shortcutLabel={shortcut.label}
          onLaunchApp={(app: AppItem) => {
            notify(`Launching ${app.name}...`, app.icon || 'rocket', app.cmd);
            void executeAppCommand(app.cmd, splitCliArgs(app.args)).then((res) => {
              if (res && !res.success && res.error) {
                notify(`Unable to Launch ${app.name}`, 'zap', res.error, {
                  variant: 'error',
                });
              }
            });
          }}
          onSelectDiagram={(diagram: FlowDiagramItem) => {
            commandPaletteDidNavigateRef.current = true;
            try {
              const existingDiags = readSharedStorage<FlowDiagramItem[] | null>(
                'sideflow_flow_diagrams_v1',
                null
              );
              if (!Array.isArray(existingDiags)) {
                const seeded: FlowDiagramItem[] = [
                  {
                    id: 'flow-1',
                    title: 'Hotkey Launch Flow',
                    flowData: JSON.parse(JSON.stringify(flowData)),
                    updatedAt: Date.now(),
                  },
                  {
                    id: 'flow-2',
                    title: 'CI/CD Deployment Pipeline',
                    flowData: getSeededCiCdDiagramFlow(),
                    updatedAt: Date.now() - 60000,
                  },
                ];
                writeSharedStorage('sideflow_flow_diagrams_v1', seeded);
              }
              writeSharedStorage('sideflow_active_diagram_id', diagram.id);
            } catch {
              // ignore storage errors
            }
            setFlowData(JSON.parse(JSON.stringify(diagram.flowData)));
            setFlowDiagramSyncEpoch((prev) => prev + 1);
            setActiveTab('flowchart');
            window.requestAnimationFrame(() => {
              document.getElementById('tab-btn-flowchart')?.focus();
            });
            notify(
              `Switched to "${diagram.title}"`,
              'check',
              `${diagram.flowData.nodes.length} nodes loaded`
            );
          }}
          onCreateDiagram={() => {
            commandPaletteDidNavigateRef.current = true;
            let existing: FlowDiagramItem[] = [];
            const parsedDiags = readSharedStorage<unknown>(
              'sideflow_flow_diagrams_v1',
              null
            );
            if (Array.isArray(parsedDiags)) {
              existing = parsedDiags as FlowDiagramItem[];
            }
            if (existing.length === 0) {
              existing = [
                {
                  id: 'flow-1',
                  title: 'Hotkey Launch Flow',
                  flowData: JSON.parse(JSON.stringify(flowData)),
                  updatedAt: Date.now() - 1000,
                },
                {
                  id: 'flow-2',
                  title: 'CI/CD Deployment Pipeline',
                  flowData: getSeededCiCdDiagramFlow(),
                  updatedAt: Date.now() - 60000,
                },
              ];
            }
            const nextFlow: FlowchartState = {
              nodes: [
                {
                  id: 'n1',
                  type: 'start',
                  text: 'Start',
                  x: 180,
                  y: 80,
                },
              ],
              edges: [],
              direction: 'TD',
              diagramType: 'flowchart',
            };
            const newDiag: FlowDiagramItem = {
              id: `flow-${Date.now()}`,
              title: `Flowchart ${existing.length + 1}`,
              flowData: nextFlow,
              updatedAt: Date.now(),
            };
            try {
              writeSharedStorage('sideflow_flow_diagrams_v1', [
                ...existing,
                newDiag,
              ]);
              writeSharedStorage('sideflow_active_diagram_id', newDiag.id);
            } catch {
              // ignore
            }
            setFlowData(nextFlow);
            setFlowDiagramSyncEpoch((prev) => prev + 1);
            setActiveTab('flowchart');
            window.requestAnimationFrame(() => {
              document.getElementById('tab-btn-flowchart')?.focus();
            });
            notify('Created New Flowchart', 'check', newDiag.title);
          }}
          onAutoLayoutFlow={() => {
            commandPaletteDidNavigateRef.current = true;
            const applyDagLayout = (
              computeDagLayoutFn: (state: FlowchartState) => FlowNode[]
            ) => {
              const arrangedNodes = computeDagLayoutFn(flowData);
              const nextFlow: FlowchartState = {
                ...flowData,
                nodes: arrangedNodes,
              };
              try {
                const activeDiagId =
                  readSharedStorage<string | null>(
                    'sideflow_active_diagram_id',
                    null
                  ) || 'flow-1';
                const parsedDiags = readSharedStorage<unknown>(
                  'sideflow_flow_diagrams_v1',
                  null
                );
                if (Array.isArray(parsedDiags)) {
                  writeSharedStorage(
                    'sideflow_flow_diagrams_v1',
                    (parsedDiags as FlowDiagramItem[]).map(
                      (d: FlowDiagramItem) =>
                        d.id === activeDiagId
                          ? { ...d, flowData: nextFlow, updatedAt: Date.now() }
                          : d
                    )
                  );
                }
              } catch {
                // ignore
              }
              setFlowData(nextFlow);
              setActiveTab('flowchart');
              window.requestAnimationFrame(() => {
                document.getElementById('tab-btn-flowchart')?.focus();
              });
              notify(
                'Auto-Arranged Flowchart (DAG)',
                'check',
                `Tidied ${arrangedNodes.length} nodes`
              );
            };
            if (mermaidModule.current) {
              applyDagLayout(mermaidModule.current.computeDagLayout);
            } else {
              void mermaidModule
                .load()
                .then((mod) => applyDagLayout(mod.computeDagLayout));
            }
          }}
          onSelectNote={(noteId: string) => {
            commandPaletteDidNavigateRef.current = true;
            setActiveNoteId(noteId);
            setActiveTab('notes');
            window.requestAnimationFrame(() => {
              document.getElementById('tab-btn-notes')?.focus();
            });
          }}
          onCreateNote={() => {
            commandPaletteDidNavigateRef.current = true;
            const newNote: NoteItem = {
              id: `note-${Date.now()}`,
              title: `Quick Note ${notes.length + 1}`,
              body: '',
              updatedAt: Date.now(),
            };
            setNotes((prev) => [newNote, ...prev]);
            setActiveNoteId(newNote.id);
            setActiveTab('notes');
            window.requestAnimationFrame(() => {
              document.getElementById('tab-btn-notes')?.focus();
            });
            notify('Created New Scratchpad Note', 'check', newNote.title);
          }}
          onSelectTab={(tab: TabId) => {
            commandPaletteDidNavigateRef.current = true;
            setActiveTab(tab);
            window.requestAnimationFrame(() => {
              document.getElementById(`tab-btn-${tab}`)?.focus();
            });
          }}
          onTogglePin={() => togglePin()}
          onChangePanelEdge={handleChangePanelEdge}
          onToggleDockLock={() => {
            const nextLocked = !isDockLocked;
            setIsDockLocked(nextLocked);
            notify(
              nextLocked ? 'Dock Icons Locked' : 'Dock Icons Unlocked',
              'check',
              nextLocked ? 'Reordering disabled' : 'Reordering enabled'
            );
          }}
          onExportBackup={handleExportBackup}
          onCheckForUpdates={handleCheckForUpdates}
          strictOfflineMode={strictOfflineMode}
          onOpenOnboardingWizard={() => {
            commandPaletteDidNavigateRef.current = true;
            setIsOnboardingModalOpen(true);
          }}
          onClosePanel={() => {
            commandPaletteDidNavigateRef.current = true;
            togglePanel(false);
          }}
          clipboardEntries={clipboardHistory}
          clipboardSettings={clipboardSettingsRef.current}
          onCopyClipboardEntry={handleCopyClipboardEntry}
          onTogglePinClipboardEntry={handleTogglePinClipboardEntry}
          onRemoveClipboardEntry={handleRemoveClipboardEntry}
          onSaveClipboardEntryAsNote={handleSaveClipboardEntryAsNote}
          onToggleClipboardMonitorEnabled={() => {
            const nextEnabled = !clipboardSettingsRef.current.enabled;
            setClipboardSettings((prev) => ({
              ...DEFAULT_CLIPBOARD_HISTORY_SETTINGS,
              ...prev,
              enabled: nextEnabled,
              paused: false,
            }));
            notify(
              nextEnabled
                ? 'Clipboard History Enabled'
                : 'Clipboard History Disabled',
              'check',
              nextEnabled
                ? `Recent copied snippets appear in ${getPrimaryModLabel()}+K`
                : 'Monitoring stopped'
            );
          }}
          onToggleClipboardMonitorPaused={() => {
            const nextPaused = !clipboardSettingsRef.current.paused;
            setClipboardSettings((prev) => ({
              ...DEFAULT_CLIPBOARD_HISTORY_SETTINGS,
              ...prev,
              paused: nextPaused,
            }));
            notify(
              nextPaused
                ? 'Clipboard Capture Paused'
                : 'Clipboard Capture Resumed',
              'check',
              nextPaused
                ? 'Pinned & existing snippets remain searchable'
                : 'Monitoring resumed'
            );
          }}
          themePreset={themePreset}
          onChangeThemePreset={handleChangeThemePreset}
        />
      )}

      {/* Electron Wrapper Modal */}
      {isElectronModalOpen && (
        <ElectronModal
          isOpen={isElectronModalOpen}
          onClose={() => setIsElectronModalOpen(false)}
          onNotify={notify}
        />
      )}

      {/* 60-Second First-Run Onboarding Wizard */}
      {(isOnboardingModalOpen || (autoOnboarding && !hasOnboarded)) && (
        <OnboardingModal
          isOpen={isOnboardingModalOpen || (autoOnboarding && !hasOnboarded)}
          onClose={() => {
            setIsOnboardingModalOpen(false);
            setHasOnboarded(true);
            setAutoOnboarding(false);
            setIsRecordingHotkey(false);
          }}
          onComplete={() => {
            setIsOnboardingModalOpen(false);
            setHasOnboarded(true);
            setAutoOnboarding(false);
            setIsRecordingHotkey(false);
            notify(
              'SideFlow Setup Complete',
              'check',
              `Toggle anytime with ${shortcut.label}`
            );
          }}
          shortcut={shortcut}
          isRecordingHotkey={isRecordingHotkey}
          onStartRecordingHotkey={() => setIsRecordingHotkey((prev) => !prev)}
          onCancelRecordingHotkey={() => setIsRecordingHotkey(false)}
          onSelectShortcutPreset={(preset) => {
            setIsRecordingHotkey(false);
            setShortcut(preset);
            void window.sideflow?.updateGlobalShortcut?.(
              preset.label.replace(/\s+/g, '')
            );
            notify('Updated Toggle Shortcut', 'check', preset.label);
          }}
          isPinned={isPinned}
          onTogglePin={togglePin}
          openAtLogin={openAtLogin}
          onToggleOpenAtLogin={handleToggleOpenAtLogin}
          panelEdge={panelEdge}
          onChangePanelEdge={handleChangePanelEdge}
          panelWidthPercent={effectivePanelWidthPercent}
          onChangePanelWidthPercent={(nextPct) =>
            handleChangePanelWidthPercent(nextPct, true)
          }
          monitorSettings={safeMonitorSettings}
          onChangeMonitorSettings={(next) =>
            handleChangeMonitorSettings(
              next,
              'Updated Monitor Routing',
              next.mode === 'all'
                ? 'Follows your mouse across all monitors'
                : 'Pinned to Primary Monitor'
            )
          }
        />
      )}
    </div>
  );
};

export default App;

import React from 'react';
import fs from 'fs';
import path from 'path';
import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  vi,
} from 'vitest';
import {
  render,
  screen,
  fireEvent,
  within,
  waitFor,
  act,
} from '@testing-library/react';
import App from '../App';
import { Header } from '../components/Header';
import { Modal } from '../components/Modal';
import { FloatingPortal } from '../components/FloatingPortal';
import { CommandPalette } from '../components/CommandPalette';
import { DockView } from '../components/DockDrawers/DockView';
import { SettingsView } from '../components/Settings/SettingsView';
import { FlowCanvas } from '../components/Flowchart/FlowCanvas';
import { NotesView } from '../components/Notes/NotesView';
import { JiraAdfEditor } from '../components/Notes/JiraAdfEditor';
import { VoiceBar } from '../components/Notes/VoiceBar';
import {
  lazyWithPreload,
  LazyPanelSkeleton,
} from '../utils/lazyWithPreload';
import {
  generateMermaidCode,
  generateStandaloneSVG,
  parseMermaidCode,
} from '../utils/mermaid';
import { parseClipboardToAdfBlocks } from '../utils/adfDom';
import {
  AdfDocNode,
  AppDrawer,
  FlowchartState,
  MermaidDiagramType,
  NoteItem,
} from '../types/sideflow';
import {
  defaultDrawers,
  defaultFlowData,
  defaultShortcut,
} from '../utils/defaults';
import { DEFAULT_CLIPBOARD_HISTORY_SETTINGS } from '../utils/clipboardHistory';

const WORKSPACE_ROOT = path.resolve(__dirname, '../..');

function readWorkspaceFile(relPath: string): string {
  return fs
    .readFileSync(path.join(WORKSPACE_ROOT, relPath), 'utf8')
    .replace(/\r\n/g, '\n');
}

function StatefulNotesView({
  initialNotes,
  onNotify = vi.fn(),
}: {
  initialNotes?: NoteItem[];
  onNotify?: ReturnType<typeof vi.fn>;
}) {
  const [notes, setNotes] = React.useState<NoteItem[]>(
    initialNotes || [
      {
        id: 'w3-note-1',
        title: 'Sprint Review',
        format: 'markdown',
        body: 'Initial note body',
        updatedAt: Date.now(),
      },
    ]
  );
  const [activeId, setActiveId] = React.useState<string>(
    notes[0]?.id || 'w3-note-1'
  );
  return (
    <NotesView
      notes={notes}
      onChangeNotes={setNotes}
      activeNoteId={activeId}
      onChangeActiveNoteId={setActiveId}
      isPanelOpen={true}
      isActiveTab={true}
      onNotify={onNotify}
    />
  );
}

describe('SideFlow Wave 3 UI/UX Remediation Acceptance & Regression Suite', () => {
  const originalResizeObserver = window.ResizeObserver;
  const originalPlatformDescriptor = Object.getOwnPropertyDescriptor(
    Navigator.prototype,
    'platform'
  );
  const originalUserAgentDataDescriptor = Object.getOwnPropertyDescriptor(
    Navigator.prototype,
    'userAgentData'
  );

  beforeEach(() => {
    window.localStorage.clear();
    delete window.sideflow;
    document.body.removeAttribute('data-sideflow-modal-open');
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    delete window.sideflow;
    document.body.removeAttribute('data-sideflow-modal-open');
    window.ResizeObserver = originalResizeObserver;
    if (originalPlatformDescriptor) {
      Object.defineProperty(
        Navigator.prototype,
        'platform',
        originalPlatformDescriptor
      );
    }
    if (originalUserAgentDataDescriptor) {
      Object.defineProperty(
        Navigator.prototype,
        'userAgentData',
        originalUserAgentDataDescriptor
      );
    }
  });

  // =========================================================================
  // Group A — Shell, Modals, Portals, Tray & Electron (P-111 .. P-116)
  // =========================================================================
  describe('Group A — Shell, Modals, Portals & Electron (P-111..P-116)', () => {
    it('P-111: renders role="status" skeleton fallbacks instead of null during lazyWithPreload and prefetches on Ctrl+1..4', async () => {
      let resolveChunk!: (mod: { default: React.FC<{ label: string }> }) => void;
      const deferredPromise = new Promise<{
        default: React.FC<{ label: string }>;
      }>((resolve) => {
        resolveChunk = resolve;
      });

      const DeferredView = lazyWithPreload(
        () => deferredPromise,
        <LazyPanelSkeleton label="Loading Deferred View..." />
      );

      render(<DeferredView label="Loaded OK" />);

      const skeleton = screen.getByTestId('lazy-panel-skeleton');
      expect(skeleton).toHaveAttribute('role', 'status');
      expect(skeleton).toHaveAttribute('aria-live', 'polite');
      expect(skeleton).toHaveAttribute(
        'aria-label',
        'Loading Deferred View...'
      );

      // Modal skeleton variant also renders status landmark
      render(
        <LazyPanelSkeleton label="Loading Modal View..." variant="modal" />
      );
      const skeletons = screen.getAllByTestId('lazy-panel-skeleton');
      expect(skeletons).toHaveLength(2);
      expect(skeletons[1]).toHaveAttribute('role', 'status');

      await act(async () => {
        resolveChunk({
          default: ({ label }) => <div data-testid="resolved-chunk">{label}</div>,
        });
        await deferredPromise;
      });

      await waitFor(() => {
        expect(screen.getByTestId('resolved-chunk')).toHaveTextContent(
          'Loaded OK'
        );
      });

      // Verify App.tsx wires LazyPanelSkeleton on all 6 lazy chunks and prefetches on Ctrl+1..4
      const appSource = readWorkspaceFile('src/App.tsx');
      expect(appSource).not.toContain('fallback={null}');
      const skeletonHits = appSource.match(/<LazyPanelSkeleton\b/g) || [];
      expect(skeletonHits.length).toBeGreaterThanOrEqual(6);
      expect(appSource).toMatch(/if \(tabMap\[e\.key\]\)[\s\S]*handlePrefetchTab\(nextTab\)/);

      // Integration: Ctrl+2 / Ctrl+3 / Ctrl+4 switch workspace tabs cleanly
      render(<App />);
      fireEvent.keyDown(window, { key: '2', ctrlKey: true });
      await waitFor(() => {
        expect(document.getElementById('tab-flowchart')).toBeInTheDocument();
      });
      fireEvent.keyDown(window, { key: '3', ctrlKey: true });
      await waitFor(() => {
        expect(document.getElementById('tab-notes')).toBeInTheDocument();
      });
      fireEvent.keyDown(window, { key: '4', ctrlKey: true });
      await waitFor(() => {
        expect(document.getElementById('tab-settings')).toBeInTheDocument();
      });
    });

    it('P-112: mounts #app-launch-toast after #side-panel in DOM order and supports Alt+U quick-undo', async () => {
      render(<App />);

      fireEvent.click(document.getElementById('tab-btn-notes')!);
      await waitFor(() => {
        expect(document.getElementById('tab-notes')).toBeInTheDocument();
      });

      // Create a second note and delete it so the Undo toast is emitted
      fireEvent.click(screen.getByRole('button', { name: 'New Note' }));
      const titleInput = screen.getByLabelText('Note Title') as HTMLInputElement;
      fireEvent.change(titleInput, { target: { value: 'Alt-U Reversible Note' } });
      fireEvent.click(screen.getByRole('button', { name: 'Delete Note' }));

      const undoBtn = await screen.findByTestId('toast-undo-btn');
      expect(undoBtn).toBeInTheDocument();

      const sidePanel = document.getElementById('side-panel')!;
      const toastContainer = document.getElementById('app-launch-toast')!;
      expect(sidePanel).toBeInTheDocument();
      expect(toastContainer).toBeInTheDocument();
      expect(
        sidePanel.compareDocumentPosition(toastContainer) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();

      expect(screen.queryByText('Alt-U Reversible Note')).not.toBeInTheDocument();

      // Press Alt+U to trigger quick-undo and dismiss toast
      fireEvent.keyDown(window, { key: 'u', altKey: true });

      await waitFor(() => {
        expect(screen.queryByTestId('toast-undo-btn')).not.toBeInTheDocument();
      });
      expect(
        (screen.getByLabelText('Note Title') as HTMLInputElement).value
      ).toBe('Alt-U Reversible Note');
    });

    it('P-113: preserves CommandPalette filter focus on keyboard Enter, has padded scroll track, AT clipboard hints & dynamic Cmd+ labels on macOS', () => {
      const drawers: AppDrawer[] = defaultDrawers;
      const clipboardEntries = [
        {
          id: 'clip-w3-1',
          text: 'npm run build',
          capturedAt: Date.now(),
          pinned: false,
        },
      ];

      render(
        <CommandPalette
          isOpen={true}
          onClose={vi.fn()}
          drawers={drawers}
          flowData={defaultFlowData}
          notes={[
            {
              id: 'n1',
              title: 'Alpha Note',
              body: 'Body',
              updatedAt: Date.now(),
            },
          ]}
          activeNoteId="n1"
          activeTab="drawers"
          isPinned={false}
          panelEdge="right"
          isDockLocked={false}
          shortcutLabel={defaultShortcut.label}
          clipboardEntries={clipboardEntries}
          clipboardSettings={DEFAULT_CLIPBOARD_HISTORY_SETTINGS}
          onLaunchApp={vi.fn()}
          onSelectDiagram={vi.fn()}
          onCreateDiagram={vi.fn()}
          onAutoLayoutFlow={vi.fn()}
          onSelectNote={vi.fn()}
          onCreateNote={vi.fn()}
          onSelectTab={vi.fn()}
          onTogglePin={vi.fn()}
          onChangePanelEdge={vi.fn()}
          onToggleDockLock={vi.fn()}
          onExportBackup={vi.fn()}
          onCheckForUpdates={vi.fn()}
          onClosePanel={vi.fn()}
          onCopyClipboardEntry={vi.fn()}
          onTogglePinClipboardEntry={vi.fn()}
          onSaveClipboardEntryAsNote={vi.fn()}
        />
      );

      const appsFilter = screen.getByTestId('cmd-filter-apps');
      const filterGroup = screen.getByRole('group', {
        name: 'Filter command palette categories',
      });
      expect(filterGroup.className).toMatch(/py-2\.5/);

      // Keyboard Enter activation must keep focus on cmd-filter-apps
      appsFilter.focus();
      expect(document.activeElement).toBe(appsFilter);
      fireEvent.keyDown(appsFilter, { key: 'Enter' });
      fireEvent.click(appsFilter, { detail: 0 });
      expect(document.activeElement).toBe(appsFilter);

      // ArrowRight moves focus to next filter pill cleanly
      fireEvent.keyDown(appsFilter, { key: 'ArrowRight' });
      expect(document.activeElement).toBe(screen.getByTestId('cmd-filter-flows'));

      // Pointer click (mouseDown + click) returns focus to search input for fast mouse+type flow
      const allFilter = screen.getByTestId('cmd-filter-all');
      fireEvent.mouseDown(allFilter);
      fireEvent.click(allFilter, { detail: 1 });
      expect(document.activeElement).toBe(
        screen.getByTestId('command-palette-input')
      );

      // Clipboard option aria-label announces Ctrl+P and Ctrl+S shortcuts
      const clipOption = screen.getByTestId('cmd-option-clip-clip-w3-1');
      expect(clipOption.getAttribute('aria-label')).toContain(
        'Ctrl+P to pin, Ctrl+S to save as note'
      );

      // Mock macOS platform and verify Cmd+K / Cmd+P / Cmd+S labels render
      Object.defineProperty(Navigator.prototype, 'userAgentData', {
        configurable: true,
        get: () => undefined,
      });
      Object.defineProperty(Navigator.prototype, 'platform', {
        configurable: true,
        get: () => 'MacIntel',
      });

      render(
        <Header
          activeTab="drawers"
          onSelectTab={vi.fn()}
          isPinned={false}
          onTogglePin={vi.fn()}
          onClosePanel={vi.fn()}
          onOpenCommandPalette={vi.fn()}
          shortcutLabel={defaultShortcut.label}
        />
      );
      expect(
        screen.getByTestId('open-command-palette-btn')
      ).toHaveTextContent('Cmd+K');

      // SettingsView renders Cmd+K (not Ctrl+K) in Clipboard History label on macOS
      render(
        <SettingsView
          shortcut={defaultShortcut}
          isRecordingHotkey={false}
          onStartRecordingHotkey={vi.fn()}
          onCancelRecordingHotkey={vi.fn()}
          onResetHotkey={vi.fn()}
          panelEdge="right"
          onChangePanelEdge={vi.fn()}
          panelWidthPercent={35}
          onChangePanelWidthPercent={vi.fn()}
          isPinned={false}
          onTogglePin={vi.fn()}
          showEdgeHandle={true}
          onToggleEdgeHandle={vi.fn()}
          onOpenElectronModal={vi.fn()}
          onExportBackup={vi.fn()}
          onImportBackup={vi.fn()}
          onResetAllData={vi.fn()}
        />
      );
      expect(
        screen.getByText(/Local Clipboard History & Pinned Snippets \(Cmd\+K\)/)
      ).toBeInTheDocument();
      expect(
        screen.queryByText(/Local Clipboard History & Pinned Snippets \(Ctrl\+K\)/)
      ).not.toBeInTheDocument();
    });

    it('P-114: prevents Modal backdrop drag-out close and uses capture-phase Escape + panel-dismiss event on FloatingPortal', async () => {
      const onModalClose = vi.fn();
      const { unmount: unmountModal } = render(
        <Modal
          isOpen={true}
          onClose={onModalClose}
          ariaLabel="Drag Guard Modal"
          dataTestId="drag-guard-modal"
        >
          <div>
            <button type="button">Inside Modal Button</button>
          </div>
        </Modal>
      );

      const backdrop = screen.getByTestId('drag-guard-modal');
      const insideBtn = screen.getByRole('button', {
        name: 'Inside Modal Button',
      });

      // Pointer down inside modal, release/click on backdrop -> MUST NOT close
      fireEvent.pointerDown(insideBtn);
      fireEvent.mouseDown(insideBtn);
      fireEvent.click(backdrop);
      expect(onModalClose).not.toHaveBeenCalled();

      // Pointer down on backdrop -> drag into modal panel (pointerUp/mouseUp inside) -> click on backdrop -> MUST NOT close
      fireEvent.pointerDown(backdrop);
      fireEvent.mouseDown(backdrop);
      fireEvent.pointerUp(insideBtn);
      fireEvent.mouseUp(insideBtn);
      fireEvent.click(backdrop);
      expect(onModalClose).not.toHaveBeenCalled();

      // Pointer down directly on backdrop + click on backdrop -> closes
      fireEvent.pointerDown(backdrop);
      fireEvent.mouseDown(backdrop);
      fireEvent.click(backdrop);
      expect(onModalClose).toHaveBeenCalledTimes(1);
      unmountModal();

      // FloatingPortal capture-phase Escape beats child stopPropagation
      document.body.removeAttribute('data-sideflow-modal-open');
      const onPortalClose = vi.fn();
      const PortalHarness = () => {
        const anchorRef = React.useRef<HTMLButtonElement>(null);
        return (
          <div>
            <button ref={anchorRef} type="button">
              Anchor
            </button>
            <FloatingPortal
              isOpen={true}
              anchorRef={anchorRef}
              closeOnEscape={true}
              onClose={onPortalClose}
              dataTestId="capture-esc-portal"
            >
              <button
                type="button"
                onKeyDown={(e) => {
                  e.stopPropagation();
                }}
              >
                Swallow Bubble Escape
              </button>
            </FloatingPortal>
          </div>
        );
      };

      const { unmount: unmountPortal } = render(<PortalHarness />);
      const childBtn = screen.getByRole('button', {
        name: 'Swallow Bubble Escape',
      });
      childBtn.focus();
      fireEvent.keyDown(childBtn, { key: 'Escape', bubbles: true });
      expect(onPortalClose).toHaveBeenCalledTimes(1);

      // SideFlow panel dismissal event closes open FloatingPortals
      onPortalClose.mockClear();
      act(() => {
        window.dispatchEvent(new CustomEvent('sideflow:dismiss-portals'));
      });
      expect(onPortalClose).toHaveBeenCalledTimes(1);
      unmountPortal();

      // Opening CommandPalette via Ctrl+K dismisses any open FloatingPortal in <App />
      const { unmount: unmountApp } = render(<App />);
      const moreBtn = document.querySelector<HTMLElement>(
        '[data-testid^="app-more-btn-"]'
      )!;
      expect(moreBtn).not.toBeNull();
      fireEvent.click(moreBtn);
      expect(
        document.querySelector('[data-sideflow-portal="true"]')
      ).toBeInTheDocument();

      fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
      expect(
        document.querySelector('[data-sideflow-portal="true"]')
      ).not.toBeInTheDocument();
      expect(
        await screen.findByTestId('command-palette-modal')
      ).toBeInTheDocument();
      unmountApp();
    });

    it('P-115: aligns electron/main.ts restore-store-backup width clamp to clampPanelWidthPercent (15%–90%)', () => {
      const mainTs = readWorkspaceFile('electron/main.ts');
      const restoreMatch = mainTs.match(
        /ipcMain\.handle\(\s*'restore-store-backup'[\s\S]*?return res;\s*\}\s*\);/
      );
      expect(restoreMatch).not.toBeNull();
      const restoreBlock = restoreMatch![0];
      expect(restoreBlock).toContain(
        'clampPanelWidthPercent(\n          restored.sideflow_panel_width_percent\n        )'
      );
      expect(restoreBlock).not.toMatch(/Math\.max\(\s*20\s*,\s*Math\.min\(\s*85/);

      const clampFnMatch = mainTs.match(
        /function clampPanelWidthPercent\(value: unknown\): number \{[\s\S]*?\n\}/
      );
      expect(clampFnMatch).not.toBeNull();
      expect(clampFnMatch![0]).toContain('Math.max(15, Math.min(90');
    });

    it('P-116: opens simulated desktop icons on single click and keeps Web & native tray menus aligned', async () => {
      render(<App />);

      // Single click on Projects icon triggers notification toast
      fireEvent.click(
        screen.getByRole('button', { name: 'Launch Projects Explorer' })
      );
      expect(
        await screen.findByText('Launching Workspace Explorer...')
      ).toBeInTheDocument();

      // Single click on Electron Guide icon opens ElectronModal
      fireEvent.click(
        screen.getByRole('button', {
          name: 'Open Electron Native Wrapper Guide',
        })
      );
      expect(
        await screen.findByRole('dialog', {
          name: 'Run SideFlow as a Native OS Background Tray App',
        })
      ).toBeInTheDocument();
      fireEvent.keyDown(window, { key: 'Escape' });

      // Web #tray-context-menu includes Monitor Display & Check for Updates alongside Command Palette & Setup Wizard
      fireEvent.click(document.getElementById('tray-toggle-btn')!);
      const trayMenu = document.getElementById('tray-context-menu')!;
      expect(trayMenu).toBeInTheDocument();

      expect(
        within(trayMenu).getByRole('menuitem', { name: /Command Palette/i })
      ).toBeInTheDocument();
      expect(
        within(trayMenu).getByRole('menuitem', { name: /Setup Wizard & Help/i })
      ).toBeInTheDocument();
      const monitorItem = within(trayMenu).getByRole('menuitem', {
        name: /Monitor Display/i,
      });
      const updatesItem = within(trayMenu).getByRole('menuitem', {
        name: /Check for Updates/i,
      });
      expect(monitorItem).toBeInTheDocument();
      expect(updatesItem).toBeInTheDocument();

      fireEvent.click(monitorItem);
      await waitFor(() => {
        expect(document.getElementById('tab-settings')).toBeInTheDocument();
      });

      // Native electron/main.ts updateTrayMenu parity check
      const mainTs = readWorkspaceFile('electron/main.ts');
      const trayBlock =
        mainTs.match(/function updateTrayMenu\(\): void \{[\s\S]*?\n\}/)?.[0] ||
        '';
      expect(trayBlock).toContain('Command Palette');
      expect(trayBlock).toContain('Setup Wizard & Help');
      expect(trayBlock).toContain('Monitor Display');
      expect(trayBlock).toContain('Check for Updates...');
    });
  });

  // =========================================================================
  // Group B — Dock Drawers & Workspace Settings (P-215 .. P-216)
  // =========================================================================
  describe('Group B — Dock Drawers & Workspace Settings (P-215..P-216)', () => {
    it('P-215: adds semantic <h2> landmarks, keeps Setup Wizard persistent across Settings categories, and keeps Running/Collapse All outside horizontal scroll', () => {
      const onOpenWizard = vi.fn();

      const { unmount } = render(
        <DockView
          drawers={defaultDrawers}
          onChangeDrawers={vi.fn()}
          onNotify={vi.fn()}
        />
      );

      expect(
        screen.getByRole('heading', { level: 2, name: 'App Drawers' })
      ).toBeInTheDocument();

      const drawerTabsBar = document.getElementById('drawer-tabs-bar')!;
      const runningBtn = screen.getByTestId('filter-running-apps-btn');
      const collapseAllBtn = screen.getByTestId('collapse-all-drawers-btn');
      expect(drawerTabsBar.contains(runningBtn)).toBe(true);
      expect(drawerTabsBar.contains(collapseAllBtn)).toBe(true);
      // Both controls must NOT live inside the overflow-x-auto pill strip
      expect(runningBtn.closest('.overflow-x-auto')).toBeNull();
      expect(collapseAllBtn.closest('.overflow-x-auto')).toBeNull();

      unmount();

      render(
        <SettingsView
          shortcut={defaultShortcut}
          isRecordingHotkey={false}
          onStartRecordingHotkey={vi.fn()}
          onCancelRecordingHotkey={vi.fn()}
          onResetHotkey={vi.fn()}
          panelEdge="right"
          onChangePanelEdge={vi.fn()}
          panelWidthPercent={35}
          onChangePanelWidthPercent={vi.fn()}
          isPinned={false}
          onTogglePin={vi.fn()}
          showEdgeHandle={true}
          onToggleEdgeHandle={vi.fn()}
          onOpenElectronModal={vi.fn()}
          onOpenOnboardingWizard={onOpenWizard}
          onExportBackup={vi.fn()}
          onImportBackup={vi.fn()}
          onResetAllData={vi.fn()}
        />
      );

      expect(
        screen.getByRole('heading', { level: 2, name: 'Workspace Settings' })
      ).toBeInTheDocument();

      for (const catTestId of [
        'settings-cat-monitors',
        'settings-cat-dock',
        'settings-cat-system',
      ]) {
        fireEvent.click(screen.getByTestId(catTestId));
        const persistentLink = screen.getByTestId(
          'settings-persistent-setup-link'
        );
        expect(persistentLink).toBeVisible();
      }

      fireEvent.click(screen.getByTestId('settings-persistent-setup-link'));
      expect(onOpenWizard).toHaveBeenCalledTimes(1);
    });

    it('P-216: enforces >= 12px (text-xs) floor on Dock & Settings labels and helper copy while preserving compact hotkey keycaps', () => {
      const { container: dockContainer, unmount } = render(
        <DockView
          drawers={defaultDrawers}
          onChangeDrawers={vi.fn()}
          onNotify={vi.fn()}
        />
      );

      // Open Add App modal to inspect its form <label>s too
      fireEvent.click(screen.getByRole('button', { name: /^Add App$/i }));

      const dockLabels = Array.from(dockContainer.querySelectorAll('label'));
      for (const lbl of dockLabels) {
        expect(lbl.className).not.toMatch(/text-\[(8|9|10|11)px\]/);
      }

      // Hotkey keycaps may stay compact (10px)
      const badge = dockContainer.querySelector('[data-testid^="hotkey-badge-"]');
      expect(badge).not.toBeNull();
      expect(badge!.className).toMatch(/text-\[10px\]/);

      unmount();

      const { container: settingsContainer } = render(
        <SettingsView
          shortcut={defaultShortcut}
          isRecordingHotkey={false}
          onStartRecordingHotkey={vi.fn()}
          onCancelRecordingHotkey={vi.fn()}
          onResetHotkey={vi.fn()}
          panelEdge="right"
          onChangePanelEdge={vi.fn()}
          panelWidthPercent={35}
          onChangePanelWidthPercent={vi.fn()}
          isPinned={false}
          onTogglePin={vi.fn()}
          showEdgeHandle={true}
          onToggleEdgeHandle={vi.fn()}
          onOpenElectronModal={vi.fn()}
          onExportBackup={vi.fn()}
          onImportBackup={vi.fn()}
          onResetAllData={vi.fn()}
        />
      );

      const settingsLabels = Array.from(
        settingsContainer.querySelectorAll('label')
      );
      for (const lbl of settingsLabels) {
        expect(lbl.className).not.toMatch(/text-\[(8|9|10|11)px\]/);
      }

      // Static audit across all 4 Dock/Settings files: zero <label> or helper <p> tags below 12px
      for (const file of [
        'src/components/DockDrawers/DockView.tsx',
        'src/components/DockDrawers/DrawerCard.tsx',
        'src/components/DockDrawers/AppTile.tsx',
        'src/components/Settings/SettingsView.tsx',
      ]) {
        const src = readWorkspaceFile(file);
        expect(src).not.toMatch(/<label[^>]*className="[^"]*text-\[(8|9|10|11)px\]/);
        expect(src).not.toMatch(/<p[^>]*className="[^"]*text-\[(8|9|10|11)px\]/);
      }
    });
  });

  // =========================================================================
  // Group C — Flowchart & Mermaid Bridge (P-312 .. P-315)
  // =========================================================================
  describe('Group C — Flowchart & Mermaid Bridge (P-312..P-315)', () => {
    it.each<{
      diagramType: MermaidDiagramType;
      edgeStyle: 'dotted' | 'thick' | 'solid';
      expectSubgraphTitleDiff: boolean;
    }>([
      { diagramType: 'flowchart', edgeStyle: 'dotted', expectSubgraphTitleDiff: true },
      { diagramType: 'stateDiagram-v2', edgeStyle: 'dotted', expectSubgraphTitleDiff: true },
      { diagramType: 'stateDiagram-v2', edgeStyle: 'thick', expectSubgraphTitleDiff: false },
      { diagramType: 'sequenceDiagram', edgeStyle: 'dotted', expectSubgraphTitleDiff: true },
      { diagramType: 'classDiagram', edgeStyle: 'solid', expectSubgraphTitleDiff: true },
      { diagramType: 'erDiagram', edgeStyle: 'solid', expectSubgraphTitleDiff: true },
    ])(
      'P-312a: round-trips node colors, subgraphs, and edge styles for $diagramType ($edgeStyle)',
      ({ diagramType, edgeStyle, expectSubgraphTitleDiff }) => {
        const state: FlowchartState = {
          diagramType,
          direction: 'LR',
          nodes: [
            { id: 'n1', text: 'Gateway', type: 'process', x: 80, y: 80, color: 'emerald' },
            { id: 'n2', text: 'Worker', type: 'database', x: 320, y: 80, color: 'amber' },
          ],
          edges: [
            { from: 'n1', to: 'n2', label: 'Sync', style: edgeStyle, arrow: 'arrow' },
          ],
          subgraphs: [
            {
              id: 'core_svc',
              title: expectSubgraphTitleDiff ? 'Core Services' : 'core_svc',
              nodeIds: ['n1', 'n2'],
              color: 'cyan',
            },
          ],
        };

        const code = generateMermaidCode(state);
        if (diagramType === 'stateDiagram-v2') {
          if (edgeStyle === 'dotted') expect(code).toContain('-.->');
          if (edgeStyle === 'thick') expect(code).toContain('==>');
        }

        const parsed = parseMermaidCode(code);
        expect(parsed).not.toBeNull();
        expect(parsed!.diagramType || 'flowchart').toBe(diagramType);

        const n1 = parsed!.nodes.find((n) => n.id === 'n1');
        const n2 = parsed!.nodes.find((n) => n.id === 'n2');
        expect(n1?.color).toBe('emerald');
        expect(n2?.color).toBe('amber');
        expect(parsed!.subgraphs?.length).toBeGreaterThanOrEqual(1);
        expect(parsed!.subgraphs?.[0]?.nodeIds).toEqual(
          expect.arrayContaining(['n1', 'n2'])
        );
        if (expectSubgraphTitleDiff) {
          expect(parsed!.subgraphs?.[0]?.title).toBe('Core Services');
        }
        if (diagramType === 'stateDiagram-v2') {
          expect(parsed!.edges[0]?.style).toBe(edgeStyle);
        }
      }
    );

    it('P-312b: generateStandaloneSVG renders cylinder arc for database, double ring for circle, and #0f172a pill backdrops for edge labels', () => {
      const svg = generateStandaloneSVG({
        diagramType: 'flowchart',
        direction: 'LR',
        nodes: [
          { id: 'db', text: 'Postgres', type: 'database', x: 40, y: 80 },
          { id: 'evt', text: 'Event', type: 'circle', x: 280, y: 80 },
        ],
        edges: [{ from: 'db', to: 'evt', label: 'Emit Hook' }],
      });

      // Database cylinder top ellipse + curved bottom path
      expect(svg).toMatch(/<path d="M 0,8 V \d+ A \d+,8 0 0,0 \d+,\d+ V 8 Z"/);
      expect(svg).toContain('<ellipse cx="72" cy="8" rx="72" ry="8"');

      // Circle double-ring inner rect
      expect(svg).toContain('rx="26"');
      expect(svg).toContain('x="4" y="4" width="136" height="44" rx="22"');

      // Edge label dark pill backdrop immediately before <text>
      expect(svg).toMatch(
        /<rect[^>]*rx="6" fill="#0f172a" fill-opacity="0\.92" stroke="#64748b"[^>]*\/><text[^>]*>Emit Hook<\/text>/
      );
    });

    it('P-313: provides shape-search empty state, node-search clear button with 0-match status, and empty-canvas status copy', () => {
      const EmptyAndSearchHarness = () => {
        const [flow, setFlow] = React.useState<FlowchartState>(defaultFlowData);
        return (
          <FlowCanvas
            flowData={flow}
            onChangeFlowData={setFlow}
            onNotify={vi.fn()}
          />
        );
      };

      render(<EmptyAndSearchHarness />);

      // Shape search empty state
      fireEvent.click(screen.getByTestId('toggle-shape-palette-btn'));
      const shapeSearch = screen.getByTestId('shape-palette-search');
      fireEvent.change(shapeSearch, { target: { value: 'zzzz' } });

      const emptyShapeState = screen.getByTestId('shape-palette-empty-state');
      expect(emptyShapeState).toHaveTextContent('No shapes match "zzzz"');
      fireEvent.click(screen.getByTestId('clear-shape-search-btn'));
      expect((shapeSearch as HTMLInputElement).value).toBe('');
      expect(
        screen.queryByTestId('shape-palette-empty-state')
      ).not.toBeInTheDocument();

      // Node search 0 matches + clear button
      const nodeSearch = screen.getByTestId(
        'flow-search-nodes-input'
      ) as HTMLInputElement;
      fireEvent.change(nodeSearch, { target: { value: 'zzzz' } });
      const matchBadge = screen.getByTestId('flow-search-match-count');
      expect(matchBadge).toHaveAttribute('role', 'status');
      expect(matchBadge).toHaveAttribute('aria-label', '0 matching nodes');

      const clearNodeSearchBtn = screen.getByTestId(
        'flow-node-search-clear-btn'
      );
      fireEvent.click(clearNodeSearchBtn);
      expect(nodeSearch.value).toBe('');
      expect(document.activeElement).toBe(nodeSearch);

      // Empty canvas #flow-status-msg
      render(
        <FlowCanvas
          flowData={{
            diagramType: 'flowchart',
            direction: 'LR',
            nodes: [],
            edges: [],
          }}
          onChangeFlowData={vi.fn()}
          onNotify={vi.fn()}
        />
      );
      const statusEls = document.querySelectorAll('#flow-status-msg');
      const lastStatus = statusEls[statusEls.length - 1];
      expect(lastStatus).toHaveTextContent(
        'Canvas empty — add a shape from the toolbar or restore the demo.'
      );
    });

    it('P-314: syncs toggle-flow-minimap-btn below 190px height and dims minimap when shape palette is open at 320px width', async () => {
      let mockRect = {
        width: 320,
        height: 150,
        top: 0,
        left: 0,
        bottom: 150,
        right: 320,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      };

      const observers: Array<{ cb: ResizeObserverCallback; target: Element }> = [];
      window.ResizeObserver = class MockResizeObserver {
        private cb: ResizeObserverCallback;
        constructor(cb: ResizeObserverCallback) {
          this.cb = cb;
        }
        observe(target: Element) {
          observers.push({ cb: this.cb, target });
          this.cb(
            [
              {
                target,
                contentRect: mockRect as DOMRectReadOnly,
              } as ResizeObserverEntry,
            ],
            this as unknown as ResizeObserver
          );
        }
        unobserve() {}
        disconnect() {}
      } as unknown as typeof ResizeObserver;

      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
        () => mockRect as DOMRect
      );

      render(
        <FlowCanvas
          flowData={defaultFlowData}
          onChangeFlowData={vi.fn()}
          onNotify={vi.fn()}
        />
      );

      const minimapBtn = screen.getByTestId('toggle-flow-minimap-btn');
      await waitFor(() => {
        expect(minimapBtn).toBeDisabled();
      });
      expect(minimapBtn).toHaveAttribute('aria-pressed', 'false');
      expect(minimapBtn).toHaveAttribute('data-auto-hidden', 'true');
      expect(minimapBtn.getAttribute('title')).toContain('190px');
      expect(screen.queryByTestId('flow-minimap')).not.toBeInTheDocument();

      // Grow height to 420px at 320px width, then open Quick Shape Palette
      mockRect = { ...mockRect, width: 320, height: 420, bottom: 420 };
      act(() => {
        for (const o of observers) {
          o.cb(
            [
              {
                target: o.target,
                contentRect: mockRect as DOMRectReadOnly,
              } as ResizeObserverEntry,
            ],
            {} as ResizeObserver
          );
        }
      });

      await waitFor(() => {
        expect(minimapBtn).not.toBeDisabled();
      });
      const minimap = screen.getByTestId('flow-minimap');
      expect(minimap.className).toContain('opacity-100');

      fireEvent.click(screen.getByTestId('toggle-shape-palette-btn'));
      expect(screen.getByTestId('flow-minimap').className).toContain(
        'opacity-20 pointer-events-none'
      );
    });

    it('P-315: eliminates sub-10px flow hints, wraps UML node cards cleanly without truncate, and sets title tooltips', () => {
      const flowCanvasSrc = readWorkspaceFile(
        'src/components/Flowchart/FlowCanvas.tsx'
      );
      const flowMinimapSrc = readWorkspaceFile(
        'src/components/Flowchart/FlowMinimap.tsx'
      );
      expect(flowCanvasSrc).not.toMatch(/text-\[(8|9)px\]/);
      expect(flowMinimapSrc).not.toMatch(/text-\[(8|9)px\]/);

      const umlFlow: FlowchartState = {
        diagramType: 'classDiagram',
        direction: 'TD',
        nodes: [
          {
            id: 'cls-1',
            text: 'OrderProcessorService',
            type: 'process',
            x: 80,
            y: 80,
            stereotype: 'service',
            members: [
              '+processOrderWithExtremelyLongSignature(orderId: string): Promise<void>',
            ],
          },
        ],
        edges: [],
      };

      render(
        <FlowCanvas
          flowData={umlFlow}
          onChangeFlowData={vi.fn()}
          onNotify={vi.fn()}
        />
      );

      const nodeEl = screen.getByTestId('flow-node-cls-1');
      expect(nodeEl.className).toContain('min-w-[144px]');
      expect(nodeEl.className).toContain('max-w-[220px]');
      expect(nodeEl.className).not.toMatch(/\bw-36\b/);

      const membersEl = screen.getByTestId('flow-node-members-cls-1');
      expect(membersEl.firstElementChild?.className).toContain('break-words');
      expect(membersEl.firstElementChild?.className).not.toContain('truncate');

      const statusMsg = document.getElementById('flow-status-msg')!;
      expect(statusMsg).toHaveAttribute('title');

      // Diagram switcher card titles expose title tooltips
      fireEvent.click(screen.getByTestId('toggle-diagram-switcher-btn'));
      const diagramCard = document.querySelector<HTMLElement>(
        '[data-testid^="flow-diagram-card-"]'
      )!;
      expect(diagramCard).not.toBeNull();
      const titleDiv = diagramCard.querySelector('[title]');
      expect(titleDiv).not.toBeNull();
    });
  });

  // =========================================================================
  // Group D — Notes, Jira ADF & VoiceBar (P-417)
  // =========================================================================
  describe('Group D — Notes, Jira ADF & VoiceBar (P-417)', () => {
    it('P-417a: reconstructs multi-block HTML & Markdown clipboard pastes into separate AdfBlockNodes', () => {
      const htmlBlocks = parseClipboardToAdfBlocks(
        '<p>First paragraph</p><p>Second paragraph</p>',
        ''
      );
      expect(htmlBlocks).toHaveLength(2);
      expect(htmlBlocks[0].type).toBe('paragraph');
      expect(htmlBlocks[1].type).toBe('paragraph');

      const mdBlocks = parseClipboardToAdfBlocks(
        '',
        '# Heading One\n\n- Item A\n- Item B'
      );
      expect(mdBlocks).toHaveLength(2);
      expect(mdBlocks[0].type).toBe('heading');
      expect(mdBlocks[1].type).toBe('bulletList');

      // Integration inside JiraAdfEditor paste handler
      const initialDoc: AdfDocNode = {
        version: 1,
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Start' }],
          },
        ],
      };
      const onChangeDoc = vi.fn();
      const { container } = render(
        <JiraAdfEditor
          doc={initialDoc}
          onChangeDoc={onChangeDoc}
          onNotify={vi.fn()}
        />
      );
      const editable = container.querySelector('[contenteditable="true"]')!;
      fireEvent.paste(editable, {
        clipboardData: {
          getData: (mime: string) =>
            mime === 'text/html' ? '<p>Alpha</p><p>Beta</p>' : 'Alpha\n\nBeta',
        },
      });

      expect(onChangeDoc).toHaveBeenCalledTimes(1);
      const nextDoc = onChangeDoc.mock.calls[0][0] as AdfDocNode;
      expect(nextDoc.content.length).toBeGreaterThanOrEqual(2);
    });

    it('P-417b/c/d/e/f/g: covers JiraAdfEditor skeleton, invalid JSON ARIA + warning, codeBlock Ctrl+Z, ADF->MD loss toast, Trash recovery, and VoiceBar landmarks/props', async () => {
      // (b) NotesView passes non-null JiraAdfEditorSkeleton fallback
      const notesViewSrc = readWorkspaceFile('src/components/Notes/NotesView.tsx');
      expect(notesViewSrc).toContain('data-testid="jira-adf-loading-skeleton"');
      expect(notesViewSrc).toContain(
        'lazyWithPreload(\n  () => import(\'./JiraAdfEditor\').then((m) => ({ default: m.JiraAdfEditor })),\n  JiraAdfEditorSkeleton\n)'
      );

      // (g) VoiceBar <h2> landmark & pruned VoiceBarProps
      const voiceBarSrc = readWorkspaceFile('src/components/Notes/VoiceBar.tsx');
      expect(voiceBarSrc).not.toContain('onCopyNote');
      expect(voiceBarSrc).not.toContain('onExportNote');

      const { unmount: unmountVoice } = render(
        <VoiceBar
          onTranscript={vi.fn()}
          onInsertTimestamp={vi.fn()}
          onNotify={vi.fn()}
        />
      );
      expect(
        screen.getByRole('heading', { level: 2, name: /Voice Dictation/i })
      ).toBeInTheDocument();
      unmountVoice();

      // (d) Ctrl+Z inside codeBlock <textarea> calls onUndo
      const onCodeUndo = vi.fn();
      const codeDoc: AdfDocNode = {
        version: 1,
        type: 'doc',
        content: [
          {
            type: 'codeBlock',
            attrs: { language: 'typescript' },
            content: [{ type: 'text', text: 'const x = 1;' }],
          },
        ],
      };
      const { unmount: unmountAdf } = render(
        <JiraAdfEditor
          doc={codeDoc}
          onChangeDoc={vi.fn()}
          onUndo={onCodeUndo}
          canUndo={true}
          onNotify={vi.fn()}
        />
      );
      const codeTextarea = screen.getByLabelText('Code snippet (typescript)');
      fireEvent.keyDown(codeTextarea, { key: 'z', ctrlKey: true });
      expect(onCodeUndo).toHaveBeenCalledTimes(1);
      unmountAdf();

      // (c), (e), (f) StatefulNotesView integration
      const onNotify = vi.fn();
      const richAdfDoc: AdfDocNode = {
        version: 1,
        type: 'doc',
        content: [
          {
            type: 'layoutSection',
            content: [
              {
                type: 'layoutColumn',
                attrs: { width: 50 },
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'Left col' }],
                  },
                ],
              },
              {
                type: 'layoutColumn',
                attrs: { width: 50 },
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'Right col' }],
                  },
                ],
              },
            ],
          },
        ],
      };

      render(
        <StatefulNotesView
          initialNotes={[
            {
              id: 'adf-rich-1',
              title: 'Rich Jira Spec',
              format: 'adf',
              body: 'Left col Right col',
              adfDoc: richAdfDoc,
              updatedAt: Date.now(),
            },
            {
              id: 'md-second-2',
              title: 'Second Note',
              format: 'markdown',
              body: 'Second note body',
              updatedAt: Date.now() - 1000,
            },
          ]}
          onNotify={onNotify}
        />
      );

      // (g) NotesView <h2> landmark
      expect(
        screen.getByRole('heading', { level: 2, name: /Notes & Jira ADF/i })
      ).toBeInTheDocument();

      // Switch to Split view so adf-json-textarea mounts
      fireEvent.click(screen.getByRole('button', { name: /Split/i }));
      const jsonTextarea = await screen.findByTestId('adf-json-textarea');
      expect(jsonTextarea).toHaveAttribute('aria-invalid', 'false');

      // (c) Broken JSON binds aria-invalid + aria-describedby="adf-json-error-text"
      fireEvent.change(jsonTextarea, { target: { value: '{broken json' } });
      expect(jsonTextarea).toHaveAttribute('aria-invalid', 'true');
      expect(jsonTextarea).toHaveAttribute(
        'aria-describedby',
        'adf-json-error-text'
      );
      expect(document.getElementById('adf-json-error-text')).toBeInTheDocument();
      expect(screen.getAllByRole('alert')).toHaveLength(1);

      // (e) Switching ADF -> MD emits dirty invalid JSON warning + rich-feature loss warning toast with Undo
      onNotify.mockClear();
      fireEvent.click(screen.getByTestId('format-mode-markdown'));
      expect(onNotify).toHaveBeenCalledWith(
        'Discarded Invalid ADF JSON Draft',
        'zap',
        expect.any(String),
        expect.objectContaining({ variant: 'warning' })
      );
      expect(onNotify).toHaveBeenCalledWith(
        'Switched to Markdown (Rich ADF Styling Flattened)',
        'zap',
        expect.any(String),
        expect.objectContaining({
          variant: 'warning',
          undoLabel: 'Undo',
          onUndo: expect.any(Function),
        })
      );

      // (f) Delete note -> persists in Trash drawer and recovers via Restore
      fireEvent.click(screen.getByRole('button', { name: 'Delete Note' }));
      expect(screen.queryByText('Rich Jira Spec')).not.toBeInTheDocument();

      const trashBtn = screen.getByTestId('toggle-notes-trash-btn');
      expect(trashBtn).toHaveTextContent('Trash (1)');
      fireEvent.click(trashBtn);

      const trashDrawer = screen.getByTestId('notes-trash-drawer');
      expect(within(trashDrawer).getByText('Rich Jira Spec')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('restore-trashed-note-adf-rich-1'));
      expect(screen.queryByTestId('notes-trash-drawer')).not.toBeInTheDocument();
      expect(
        (screen.getByLabelText('Note Title') as HTMLInputElement).value
      ).toBe('Rich Jira Spec');
    });
  });
});

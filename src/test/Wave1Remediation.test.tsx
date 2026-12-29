import React from 'react';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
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
import { OnboardingModal } from '../components/OnboardingModal';
import { FlowCanvas } from '../components/Flowchart/FlowCanvas';
import { LucidModal } from '../components/Flowchart/LucidModal';
import { NotesView } from '../components/Notes/NotesView';
import { ColorPickerPopover } from '../components/Notes/JiraSlashMenu';
import { SpellcheckProofingPopover } from '../components/Notes/SpellcheckMenu';
import { FlowchartState, NoteItem } from '../types/sideflow';
import { defaultMonitorSettings } from '../utils/defaults';

const WORKSPACE_ROOT = path.resolve(__dirname, '../..');
const SOURCE_DOCS_DIR =
  'C:\\Users\\H6\\.gemini\\antigravity\\scratch\\teamwork\\3032f1f4-b626-4091-9ecf-72146c6c621e\\.agents\\teamwork\\teamwork_orchestrator_1';

function readWorkspaceFile(relPath: string): string {
  return fs
    .readFileSync(path.join(WORKSPACE_ROOT, relPath), 'utf8')
    .replace(/\r\n/g, '\n');
}

function sha256File(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

describe('SideFlow Wave 1 UI/UX Remediation Acceptance & Regression Suite', () => {
  const originalSpeechRecognition = (
    window as unknown as { SpeechRecognition?: unknown }
  ).SpeechRecognition;
  const originalWebkitSpeechRecognition = (
    window as unknown as { webkitSpeechRecognition?: unknown }
  ).webkitSpeechRecognition;
  const originalPointerEvent = window.PointerEvent;

  beforeEach(() => {
    window.localStorage.clear();
    delete window.sideflow;
    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
    delete (window as unknown as { webkitSpeechRecognition?: unknown })
      .webkitSpeechRecognition;
    document.body.removeAttribute('data-sideflow-modal-open');
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    delete window.sideflow;
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition =
      originalSpeechRecognition;
    (
      window as unknown as { webkitSpeechRecognition?: unknown }
    ).webkitSpeechRecognition = originalWebkitSpeechRecognition;
    window.PointerEvent = originalPointerEvent;
    document.body.removeAttribute('data-sideflow-modal-open');
  });

  describe('R1. Documentation Copy Verification', () => {
    it('copies only UI_UX_REVIEW.md and IMPROVEMENT_PLAN.md into docs/ with exact source contents', () => {
      const docsDir = path.join(WORKSPACE_ROOT, 'docs');
      expect(fs.existsSync(docsDir)).toBe(true);

      const entries = fs.readdirSync(docsDir).sort();
      expect(entries).toEqual(['IMPROVEMENT_PLAN.md', 'UI_UX_REVIEW.md']);

      for (const fileName of entries) {
        const destPath = path.join(docsDir, fileName);
        const srcPath = path.join(SOURCE_DOCS_DIR, fileName);
        if (fs.existsSync(srcPath)) {
          expect(sha256File(destPath)).toBe(sha256File(srcPath));
          expect(fs.statSync(destPath).size).toBe(fs.statSync(srcPath).size);
        } else {
          expect(fs.statSync(destPath).size).toBeGreaterThan(10000);
        }
      }
    });
  });

  describe('1. Shell, Edge-Tab, Header, Onboarding & Global Focus (P-101..P-107, P-502)', () => {
    it('P-101: applies container-query wide-studio collapse at <=380px and left-edge clearance in Web (pr-3) vs Electron (pr-6)', () => {
      const indexCss = readWorkspaceFile('src/index.css');
      expect(indexCss).toContain('@container sf-header (max-width: 380px)');
      expect(indexCss).toMatch(/\.cq-header-wide-studio\s*\{\s*display:\s*none;/);

      const { rerender } = render(
        <Header
          activeTab="drawers"
          onSelectTab={vi.fn()}
          isPinned={true}
          onTogglePin={vi.fn()}
          onClosePanel={vi.fn()}
          onOpenCommandPalette={vi.fn()}
          shortcutLabel="Alt + Space"
          effectiveEdge="left"
          isElectron={false}
          isWideStudio={false}
          onToggleWideStudio={vi.fn()}
        />
      );

      const webHeader = screen.getByRole('banner');
      expect(webHeader.className).toContain('pr-3');
      expect(screen.getByTestId('toggle-wide-studio-btn').className).toContain(
        'cq-header-wide-studio'
      );

      rerender(
        <Header
          activeTab="drawers"
          onSelectTab={vi.fn()}
          isPinned={true}
          onTogglePin={vi.fn()}
          onClosePanel={vi.fn()}
          onOpenCommandPalette={vi.fn()}
          shortcutLabel="Alt + Space"
          effectiveEdge="left"
          isElectron={true}
          isWideStudio={false}
          onToggleWideStudio={vi.fn()}
        />
      );

      expect(screen.getByRole('banner').className).toContain('pr-6');

      // Also verify App tabpanel applies matching left-edge clearance
      window.localStorage.setItem('sideflow_panel_edge', JSON.stringify('left'));
      const { unmount } = render(<App />);
      expect(document.getElementById('tabpanel-drawers')?.className).toContain(
        'pr-3'
      );
      unmount();
    });

    it('P-102 & P-502: enforces opaque edge-handle contrast, forced-colors rules, and extended :focus-visible selectors', () => {
      const edgeTabHtml = readWorkspaceFile('electron/edge-tab.html');
      expect(edgeTabHtml).not.toContain('opacity: 0.45');
      expect(edgeTabHtml).toContain('rgba(30, 41, 59, 0.94)');
      expect(edgeTabHtml).toContain('#818cf8');
      expect(edgeTabHtml).toContain('#f8fafc');
      expect(edgeTabHtml).toContain('outline: 2px solid #ffffff');
      expect(edgeTabHtml).toContain('@media (forced-colors: active)');

      const indexCss = readWorkspaceFile('src/index.css');
      expect(indexCss).toContain('[contenteditable="true"]');
      expect(indexCss).toContain('[role="menuitemcheckbox"]');
      expect(indexCss).toMatch(/,\s*a,\s*\[contenteditable="true"\]/);
      expect(indexCss).toContain('@media (forced-colors: active)');
      expect(indexCss).toContain('#edge-peek-handle');
      expect(indexCss).toContain('#panel-resize-handle');

      render(<App />);
      const peekHandle = screen.getByTestId('edge-peek-handle');
      expect(peekHandle.className).toContain('bg-slate-800/95');
      expect(peekHandle.className).toContain('border-indigo-400');
      expect(peekHandle.className).toContain('text-slate-50');
      expect(peekHandle.className).not.toContain('opacity-70');
    });

    it('P-103 & P-106: makes Modal/OnboardingModal scroll-safe & responsive, renders accurate Step 3 monitor labels, and intercepts Escape while recording hotkey', () => {
      const modalSrc = readWorkspaceFile('src/components/Modal.tsx');
      expect(modalSrc).toContain('max-h-[90vh] overflow-y-auto');
      expect(modalSrc).toContain('overflow-y-auto');

      const onClose = vi.fn();
      const onCancelRecording = vi.fn();
      const { rerender } = render(
        <OnboardingModal
          isOpen={true}
          onClose={onClose}
          onComplete={vi.fn()}
          shortcut={{
            ctrl: false,
            alt: true,
            shift: false,
            code: 'Space',
            key: ' ',
            label: 'Alt + Space',
          }}
          isRecordingHotkey={true}
          onStartRecordingHotkey={vi.fn()}
          onCancelRecordingHotkey={onCancelRecording}
          onSelectShortcutPreset={vi.fn()}
          isPinned={true}
          onTogglePin={vi.fn()}
          openAtLogin={false}
          onToggleOpenAtLogin={vi.fn()}
          panelEdge="right"
          onChangePanelEdge={vi.fn()}
          panelWidthPercent={35}
          onChangePanelWidthPercent={vi.fn()}
          monitorSettings={{ ...defaultMonitorSettings, mode: 'single' }}
          onChangeMonitorSettings={vi.fn()}
        />
      );

      // P-106: Escape cancels hotkey recording without closing wizard + announces polite status
      const wizard = screen.getByTestId('onboarding-wizard-modal');
      expect(within(wizard).getByRole('status')).toHaveTextContent(
        /Listening for shortcut; press Escape to cancel/i
      );
      const recordBtn = screen.getByTestId('onboarding-record-hotkey-btn');
      expect(recordBtn.className).toContain('hover:bg-rose-700');
      expect(recordBtn.className).not.toContain('hover:bg-rose-500');

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(onCancelRecording).toHaveBeenCalledTimes(1);
      expect(onClose).not.toHaveBeenCalled();

      // Step 2 responsive grid
      fireEvent.click(screen.getByTestId('onboarding-step-2'));
      expect(
        screen.getByTestId('onboarding-width-35').parentElement?.className
      ).toContain('grid-cols-3 sm:grid-cols-5');

      // Step 3 accurate monitor summary labels
      fireEvent.click(screen.getByTestId('onboarding-step-3'));
      expect(screen.getByTestId('onboarding-panel-step-3')).toHaveTextContent(
        /Target Monitor/i
      );

      rerender(
        <OnboardingModal
          isOpen={true}
          onClose={onClose}
          onComplete={vi.fn()}
          shortcut={{
            ctrl: false,
            alt: true,
            shift: false,
            code: 'Space',
            key: ' ',
            label: 'Alt + Space',
          }}
          isRecordingHotkey={false}
          onStartRecordingHotkey={vi.fn()}
          onCancelRecordingHotkey={onCancelRecording}
          onSelectShortcutPreset={vi.fn()}
          isPinned={true}
          onTogglePin={vi.fn()}
          openAtLogin={false}
          onToggleOpenAtLogin={vi.fn()}
          panelEdge="right"
          onChangePanelEdge={vi.fn()}
          panelWidthPercent={35}
          onChangePanelWidthPercent={vi.fn()}
          monitorSettings={{ ...defaultMonitorSettings, mode: 'custom' }}
          onChangeMonitorSettings={vi.fn()}
        />
      );
      expect(screen.getByTestId('onboarding-panel-step-3')).toHaveTextContent(
        /Custom Subset/i
      );
    });

    it('P-104: implements WAI-ARIA keyboard navigation on System Tray menu and restores focus on Escape', async () => {
      render(<App />);

      const trayBtn = document.getElementById('tray-toggle-btn')!;
      expect(trayBtn).toHaveAttribute('aria-haspopup', 'menu');
      expect(trayBtn).toHaveAttribute('aria-expanded', 'false');

      fireEvent.click(trayBtn);
      expect(trayBtn).toHaveAttribute('aria-expanded', 'true');

      const trayMenu = document.getElementById('tray-context-menu')!;
      expect(trayMenu).toHaveAttribute('role', 'menu');
      const items = within(trayMenu).getAllByRole('menuitem');
      expect(items.length).toBeGreaterThanOrEqual(4);

      await waitFor(() => {
        expect(document.activeElement).toBe(items[0]);
      });

      fireEvent.keyDown(trayMenu, { key: 'ArrowDown' });
      expect(document.activeElement).toBe(items[1]);

      fireEvent.keyDown(trayMenu, { key: 'ArrowUp' });
      expect(document.activeElement).toBe(items[0]);

      fireEvent.keyDown(trayMenu, { key: 'End' });
      expect(document.activeElement).toBe(items[items.length - 1]);

      fireEvent.keyDown(trayMenu, { key: 'Home' });
      expect(document.activeElement).toBe(items[0]);

      fireEvent.keyDown(trayMenu, { key: 'Escape' });
      expect(document.getElementById('tray-context-menu')).toBeNull();
      await waitFor(() => {
        expect(document.activeElement).toBe(trayBtn);
      });
    });

    it('P-105: preserves deterministic focus across edge-peek open, Ctrl+1..4, CommandPalette Esc from retracted state, and panel close', async () => {
      render(<App />);

      // Close panel -> focus lands on #edge-peek-handle
      const closeBtn = screen.getByRole('button', {
        name: /Hide to System Tray/i,
      });
      fireEvent.click(closeBtn);
      const peekHandle = screen.getByTestId('edge-peek-handle');
      await waitFor(() => {
        expect(document.activeElement).toBe(peekHandle);
      });

      // Open via #edge-peek-handle -> focus lands on active tab button
      fireEvent.click(peekHandle);
      await waitFor(() => {
        expect(document.activeElement).toBe(
          document.getElementById('tab-btn-drawers')
        );
      });

      // Ctrl+2 switches to Flow and keeps focus inside #side-panel; when activeElement is body, moves focus to #tab-btn-notes
      fireEvent.keyDown(window, { key: '2', ctrlKey: true });
      await waitFor(() => {
        expect(document.getElementById('side-panel')).toContainElement(
          document.activeElement as HTMLElement
        );
      });
      (document.activeElement as HTMLElement)?.blur();
      expect(document.activeElement).toBe(document.body);
      fireEvent.keyDown(window, { key: '3', ctrlKey: true });
      await waitFor(() => {
        expect(document.activeElement).toBe(
          document.getElementById('tab-btn-notes')
        );
      });

      // Hide panel via Alt+Space, summon Ctrl+K from retracted state, then Escape without navigating
      fireEvent.keyDown(window, { key: ' ', code: 'Space', altKey: true });
      fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
      expect(
        screen.getByRole('dialog', { name: /SideFlow Command Palette/i })
      ).toBeInTheDocument();

      fireEvent.keyDown(window, { key: 'Escape' });
      await waitFor(() => {
        expect(document.activeElement).not.toBe(document.body);
        expect(document.getElementById('side-panel')).toContainElement(
          document.activeElement as HTMLElement
        );
      });
    });

    it('P-107: renders 24px resize handle supporting both pointerDown and mouseDown plus >=28px simulator buttons', () => {
      if (typeof window.PointerEvent === 'undefined') {
        class JsdomPointerEvent extends MouseEvent {
          pointerId: number;
          constructor(type: string, params: PointerEventInit = {}) {
            super(type, params);
            this.pointerId = params.pointerId ?? 1;
          }
        }
        window.PointerEvent = JsdomPointerEvent as unknown as typeof PointerEvent;
      }

      window.localStorage.setItem(
        'sideflow_monitor_settings',
        JSON.stringify({
          ...defaultMonitorSettings,
          mode: 'all',
          displays: [
            { id: 1, index: 1, name: 'Primary', label: 'Primary Display', width: 1920, height: 1080, isPrimary: true, enabled: true },
            { id: 2, index: 2, name: 'Secondary', label: 'Secondary Display', width: 1920, height: 1080, isPrimary: false, enabled: true },
          ],
        })
      );

      render(<App />);
      const resizeHandle = screen.getByTestId('panel-resize-handle');
      expect(resizeHandle.className).toContain('w-6');

      const sidePanel = screen.getByTestId('side-panel');
      expect(sidePanel).toHaveAttribute('data-width-percent', '35');

      // Pointer drag resize
      fireEvent.pointerDown(resizeHandle, { button: 0, pointerId: 1, clientX: 800 });
      fireEvent.pointerMove(window, { pointerId: 1, clientX: 600 });
      fireEvent.pointerUp(window, { pointerId: 1, clientX: 600 });
      const afterPointer = Number(sidePanel.getAttribute('data-width-percent'));
      expect(afterPointer).toBeGreaterThan(35);

      // Mouse drag fallback resize
      fireEvent.mouseDown(resizeHandle, { button: 0, clientX: 600 });
      fireEvent.mouseMove(window, { clientX: 700 });
      fireEvent.mouseUp(window, { clientX: 700 });
      const afterMouse = Number(sidePanel.getAttribute('data-width-percent'));
      expect(afterMouse).not.toBe(afterPointer);

      // Simulator buttons >= 28px
      expect(screen.getByTestId('sim-cursor-monitor-1').className).toContain(
        'min-h-[28px]'
      );
      expect(screen.getByTestId('companion-edge-tab-2').className).toContain(
        'min-h-[28px]'
      );
    });
  });

  describe('2. ObjectDock Drawers & Workspace Settings (P-201..P-208)', () => {
    it('P-201 & P-206: upgrades Dock/Settings boundaries to border-slate-500/80 and enforces >=24px hit targets', () => {
      const dockViewSrc = readWorkspaceFile(
        'src/components/DockDrawers/DockView.tsx'
      );
      const settingsViewSrc = readWorkspaceFile(
        'src/components/Settings/SettingsView.tsx'
      );
      expect(dockViewSrc).toContain('border-slate-500/80');
      expect(settingsViewSrc).toContain('border-slate-500/80');

      window.localStorage.setItem(
        'sideflow_monitor_settings',
        JSON.stringify({
          ...defaultMonitorSettings,
          mode: 'custom',
          enabledDisplayIds: [1],
        })
      );

      render(<App />);
      // Dock icon buttons & drawer toggle >= 28px (P-206)
      expect(screen.getByTestId('drawer-toggle-drawer-dev').className).toContain(
        'min-h-[28px]'
      );
      expect(
        screen.getByTestId('drawer-launch-all-drawer-dev').className
      ).toContain('min-h-[28px]');
      expect(screen.getByTestId('app-favorite-btn-app-1').className).toContain(
        'min-w-[28px] min-h-[28px]'
      );

      // P-501: No hover:bg-rose-500 on DockView / SettingsView destructive buttons
      expect(dockViewSrc).not.toContain('hover:bg-rose-500');
      expect(settingsViewSrc).not.toContain('hover:bg-rose-500');
      fireEvent.click(
        within(screen.getByTestId('drawer-card-drawer-dev')).getByRole(
          'button',
          { name: /^Delete /i }
        )
      );
      const deleteDrawerBtn = screen.getByTestId('confirm-delete-drawer-btn');
      expect(deleteDrawerBtn.className).toContain('bg-rose-700');
      expect(deleteDrawerBtn.className).not.toContain('hover:bg-rose-500');
      fireEvent.keyDown(window, { key: 'Escape' });

      // Switch to Config tab
      fireEvent.click(screen.getByRole('tab', { name: /^Config/i }));
      const recordHotkeyBtn = document.getElementById('record-hotkey-btn')!;
      fireEvent.click(recordHotkeyBtn);
      expect(recordHotkeyBtn.className).toContain('bg-rose-700');
      expect(recordHotkeyBtn.className).not.toContain('hover:bg-rose-500');
      fireEvent.keyDown(window, { key: 'Escape' });

      fireEvent.click(screen.getByTestId('reset-defaults-trigger-btn'));
      const confirmResetBtn = screen.getByTestId('confirm-reset-defaults-btn');
      expect(confirmResetBtn.className).not.toContain('hover:bg-rose-500');
      fireEvent.keyDown(window, { key: 'Escape' });
      const slider = screen.getByTestId('setting-panel-width-slider');
      expect(slider.className).toContain('min-h-[28px]');
      expect(slider.className).toContain('border-slate-500');

      const monitorToggle = screen.getByTestId('monitor-toggle-1');
      expect(monitorToggle.tagName).toBe('INPUT');
      expect(monitorToggle.closest('label')?.className).toContain(
        'min-w-[40px] min-h-[28px]'
      );
    });

    it('P-202 & P-203: provides touch overflow menu, "f" & modal Pin-to-Favorites, Alt+Arrow tile reorder, and Menu Move Left/Right', () => {
      render(<App />);

      // 1. Add App modal includes Pin to Favorites checkbox
      fireEvent.click(screen.getByRole('button', { name: /Add App/i }));
      const addDialog = screen.getByRole('dialog', {
        name: /Add Application to Dock Drawer/i,
      });
      const favCheckbox = within(addDialog).getByTestId(
        'new-app-favorite'
      ) as HTMLInputElement;
      expect(favCheckbox.checked).toBe(false);
      fireEvent.change(within(addDialog).getByLabelText(/Application Name/i), {
        target: { value: 'Quick Fav Tool' },
      });
      fireEvent.change(within(addDialog).getByLabelText(/Executable Path/i), {
        target: { value: 'tool.exe' },
      });
      fireEvent.click(favCheckbox);
      expect(favCheckbox.checked).toBe(true);
      fireEvent.click(
        within(addDialog).getByRole('button', { name: /Add to Drawer/i })
      );
      expect(screen.getByTestId('dock-favorites-bar')).toHaveTextContent(
        'Quick Fav Tool'
      );

      // 2. Press 'f' on focused AppTile launch button to toggle favorite
      const firstTileLaunchBtn = screen.getByRole('button', {
        name: 'Launch VS Code',
      });
      firstTileLaunchBtn.focus();
      fireEvent.keyDown(firstTileLaunchBtn, { key: 'f' });
      expect(screen.getByTestId('favorite-chip-app-1')).toBeInTheDocument();

      // 3. Quick-action cluster uses .sf-hover-reveal (no bare opacity-0 pointer-events-auto tap trap)
      const favBtn = screen.getByTestId('app-favorite-btn-app-1');
      expect(favBtn.parentElement?.className).toContain('sf-hover-reveal');
      expect(favBtn.parentElement?.className).not.toContain('opacity-0');

      // 4. Alt+ArrowRight reorders tile within drawer and emits polite announcement
      const devDrawer = screen.getByTestId('drawer-card-drawer-dev');
      const getOrder = () =>
        within(devDrawer)
          .getAllByTestId(/^app-tile-/)
          .map((el) => el.getAttribute('data-testid'));
      const beforeOrder = getOrder();
      fireEvent.keyDown(firstTileLaunchBtn, { key: 'ArrowRight', altKey: true });
      const afterRightOrder = getOrder();
      expect(afterRightOrder[1]).toBe(beforeOrder[0]);
      expect(screen.getByTestId('dock-live-announcement')).toHaveTextContent(
        /Moved VS Code to position 2 of/i
      );

      // 5. Coarse-pointer '...' overflow menu Move Left restores original position
      fireEvent.click(screen.getByTestId('app-more-btn-app-1'));
      const moreMenu = screen.getByTestId('app-more-menu-app-1');
      fireEvent.click(within(moreMenu).getByRole('menuitem', { name: /Move Left/i }));
      expect(getOrder()[0]).toBe(beforeOrder[0]);
    });

    it('P-204 & P-205: uses container-query collapse/wrap classes, min-w-0 modal inputs, auto-fit Settings grids, and line-clamp-2 tile titles', async () => {
      const indexCss = readWorkspaceFile('src/index.css');
      expect(indexCss).toContain('.cq-hide-420');
      expect(indexCss).toContain('.cq-show-below-420');
      expect(indexCss).toContain('grid-template-columns: repeat(2, minmax(0, 1fr))');

      render(<App />);
      expect(screen.getByTestId('drawer-actions-menu-drawer-dev').className).toContain(
        'cq-show-below-420'
      );
      expect(
        screen.getByRole('button', { name: 'Launch VS Code' }).textContent
      ).toContain('VS Code');
      expect(
        screen
          .getByRole('button', { name: 'Launch VS Code' })
          .querySelector('.line-clamp-2.break-words')
      ).not.toBeNull();

      // Add App modal inputs have min-w-0
      fireEvent.click(screen.getByRole('button', { name: /Add App/i }));
      expect(document.getElementById('new-app-cmd')?.className).toContain('min-w-0');
      expect(document.getElementById('new-app-hotkey')?.className).toContain('min-w-0');
      fireEvent.keyDown(window, { key: 'Escape' });

      // New Drawer modal folder input has min-w-0
      fireEvent.click(screen.getByRole('button', { name: /New Drawer/i }));
      expect(document.getElementById('new-drawer-folder')?.className).toContain(
        'min-w-0'
      );
      fireEvent.keyDown(window, { key: 'Escape' });

      // Settings auto-fit grids
      fireEvent.click(screen.getByRole('tab', { name: /^Config/i }));
      const privacyCard = screen.getByTestId('privacy-trust-center-card');
      expect(privacyCard.innerHTML).toContain(
        'grid-cols-[repeat(auto-fit,minmax(160px,1fr))]'
      );
      fireEvent.click(screen.getByTestId('run-health-check-btn'));
      await waitFor(() => {
        expect(screen.getByTestId('diagnostics-report-grid')).toBeInTheDocument();
      });
      expect(screen.getByTestId('diagnostics-report-grid').className).toContain(
        'grid-cols-[repeat(auto-fit,minmax(160px,1fr))]'
      );
    });

    it('P-207 & P-208: guards snapshot restore with alertdialog + safety backup, adds ARIA live/pressed/alert states, and preserves exact AppTile aria-label', async () => {
      const createStoreBackupNow = vi.fn().mockResolvedValue({
        success: true,
        fileName: 'sideflow-backup-safety.json',
      });
      const restoreStoreBackup = vi.fn().mockResolvedValue({
        success: true,
        store: { sideflow_pinned: false },
      });

      window.sideflow = {
        isElectron: true,
        setPanelVisibility: vi.fn(),
        setPanelEdge: vi.fn(),
        setPanelWidthPercent: vi.fn(),
        setEdgeHandleState: vi.fn(),
        getAutoLaunch: vi.fn().mockResolvedValue({ enabled: true }),
        getUpdateStatus: vi.fn().mockResolvedValue({
          status: 'error',
          currentVersion: '1.10.0',
          error: 'Network unreachable',
        }),
        getHealthStatus: vi.fn().mockResolvedValue({
          shortcutRegistered: true,
          shortcutLabel: 'Alt + Space',
          storePath: 'C:\\sideflow.json',
          backupsDir: 'C:\\backups',
        }),
        listStoreBackups: vi.fn().mockResolvedValue({
          backups: [
            {
              fileName: 'sideflow-backup-2026-12-26.json',
              filePath: 'C:\\backups\\sideflow-backup-2026-12-26.json',
              createdAt: 1735200000000,
              sizeBytes: 2048,
            },
          ],
          storePath: 'C:\\sideflow.json',
          backupsDir: 'C:\\backups',
        }),
        createStoreBackupNow,
        restoreStoreBackup,
        getRunningAppIds: vi.fn().mockResolvedValue(['app-1']),
        onAppFocusChanged: vi.fn(() => () => {}),
      } as unknown as Window['sideflow'];

      window.localStorage.setItem(
        'sideflow_clipboard_settings',
        JSON.stringify({ enabled: true, paused: false, retentionHours: 24 })
      );

      await act(async () => {
        render(<App />);
      });

      // P-208: Running AppTile keeps exact `Launch VS Code` aria-label & exposes running status via aria-describedby
      await waitFor(() => {
        expect(screen.getByTestId('running-indicator-app-1')).toBeInTheDocument();
      });
      const vsCodeBtn = screen.getByRole('button', { name: 'Launch VS Code' });
      expect(vsCodeBtn).toHaveAttribute('aria-describedby', 'running-status-app-1');
      expect(document.getElementById('running-status-app-1')).toHaveTextContent(
        'Currently running'
      );
      expect(screen.getByTestId('running-indicator-app-1')).toHaveAttribute(
        'aria-hidden',
        'true'
      );

      // Navigate to Config
      fireEvent.click(screen.getByRole('tab', { name: /^Config/i }));

      // P-208: Update error banner has role="alert", clipboard pause has aria-pressed, health feedback has role="status"
      await waitFor(() => {
        expect(screen.getByTestId('update-status-banner')).toHaveAttribute(
          'role',
          'alert'
        );
      });
      expect(screen.getByTestId('clipboard-pause-toggle-btn')).toHaveAttribute(
        'aria-pressed'
      );

      const restoreBtn = await screen.findByTestId(
        'restore-snapshot-btn-sideflow-backup-2026-12-26.json'
      );
      fireEvent.click(restoreBtn);

      // P-207: alertdialog opens with Cancel initially focused
      const confirmModal = screen.getByTestId('confirm-restore-snapshot-modal');
      expect(confirmModal).toHaveAttribute('role', 'alertdialog');
      const cancelBtn = screen.getByTestId('cancel-restore-snapshot-btn');
      await waitFor(() => {
        expect(document.activeElement).toBe(cancelBtn);
      });

      fireEvent.click(cancelBtn);
      expect(
        screen.queryByTestId('confirm-restore-snapshot-modal')
      ).not.toBeInTheDocument();
      expect(restoreStoreBackup).not.toHaveBeenCalled();

      // Confirm triggers safety snapshot before restoreStoreBackup
      fireEvent.click(restoreBtn);
      await act(async () => {
        fireEvent.click(screen.getByTestId('confirm-restore-snapshot-btn'));
      });
      await waitFor(() => {
        expect(createStoreBackupNow).toHaveBeenCalledTimes(1);
        expect(restoreStoreBackup).toHaveBeenCalledWith(
          'sideflow-backup-2026-12-26.json'
        );
      });
      expect(screen.getByTestId('health-status-feedback')).toHaveAttribute(
        'role',
        'status'
      );
    });
  });

  describe('3. Flowchart Scratchpad & Lucidchart Bridge (P-301..P-302, P-305..P-310)', () => {
    it('P-301, P-305, P-306, P-308, P-309: enforces >=24px controls/waypoint hit ring, LucidModal wrapping, 6 WCAG 2.5.3 labels, AA contrast, and selected-node/touch visibility', () => {
      const flowSrc = readWorkspaceFile('src/components/Flowchart/FlowCanvas.tsx');
      const mermaidSrc = readWorkspaceFile('src/utils/mermaid.ts');
      expect(mermaidSrc).not.toContain('stroke="#475569"');
      expect(mermaidSrc).toContain('#64748b');
      expect(flowSrc).not.toContain('placeholder-indigo-300/50');

      const flow: FlowchartState = {
        nodes: [
          { id: 'n1', type: 'start', text: 'Start', x: 80, y: 60 },
          { id: 'n2', type: 'decision', text: 'Approve?', x: 80, y: 180 },
        ],
        edges: [{ from: 'n1', to: 'n2', waypoint: { x: 180, y: 120 } }],
      };

      render(
        <FlowCanvas
          flowData={flow}
          onChangeFlowData={vi.fn()}
          onInsertMermaidToNote={vi.fn()}
          onNotify={vi.fn()}
          panelWidthPercent={65}
        />
      );

      // P-306: All 6 WCAG 2.5.3 Label-in-Name assertions
      const switcher = screen.getByTestId('toggle-diagram-switcher-btn');
      expect(switcher.getAttribute('aria-label')).toMatch(/Switch Flowchart Diagrams/i);
      expect(
        screen.getByTestId('toggle-shape-palette-btn').getAttribute('aria-label')
      ).toMatch(/^Shapes —/);
      expect(
        screen.getByRole('button', { name: /^To Note — Insert Mermaid into Note$/i })
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('copy-png-btn').getAttribute('aria-label')
      ).toMatch(/^Copy PNG —/);

      // Select decision node n2 -> check Split Yes/No Label-in-Name & P-309 visible corner actions
      const node2 = screen.getByTestId('flow-node-n2');
      fireEvent.mouseDown(node2, { button: 0 });
      fireEvent.mouseUp(window);
      expect(
        screen.getByTestId('split-yes-no-btn-n2').getAttribute('aria-label')
      ).toMatch(/^Yes\/No —/);
      expect(screen.getByTestId('edit-compartment-btn-n2').className).toContain(
        'opacity-95'
      );
      expect(
        within(node2).getByRole('button', { name: 'Delete node Approve?' })
          .className
      ).toContain('opacity-95');

      // P-309: Unlabeled edge pill uses .sf-edge-pill-unlabeled (not opacity-0)
      const edgePill = screen.getByTestId('edge-label-pill-0');
      expect(edgePill.className).toContain('sf-edge-pill-unlabeled');
      expect(edgePill.className).not.toContain('opacity-0');

      // P-301 & P-306 & P-308: Clicking edgePill exposes waypoint handle (r="12"), Reset Bend Label-in-Name & border-slate-500/80 selects
      expect(screen.getByTestId('connector-curve-select').className).toContain(
        'border-slate-500/80'
      );
      expect(screen.getByTestId('node-shape-switcher-n2').className).toContain(
        'border-slate-500/80'
      );
      fireEvent.click(edgePill);
      expect(screen.getByTestId('edit-edge-curve-select').className).toContain(
        'border-slate-500/80'
      );
      const wpHandle = screen.getByTestId('edge-waypoint-handle-0');
      expect(wpHandle.querySelector('circle[r="12"]')).not.toBeNull();
      expect(
        screen.getByTestId('edge-reset-waypoint-btn').getAttribute('aria-label')
      ).toMatch(/^Reset Bend —/);

      // P-308: Interactive select/input/textarea controls in FlowCanvas avoid border-slate-700 / border-slate-800
      const flowContainer = document.getElementById('tab-flowchart')!;
      flowContainer
        .querySelectorAll('select, input, textarea')
        .forEach((ctrl) => {
          expect(ctrl.className).not.toMatch(/\bborder-slate-(700|800)\b/);
        });

      // Multi-select toolbar >= 24px controls
      fireEvent.keyDown(window, { key: 'a', ctrlKey: true });
      expect(screen.getByTestId('multi-align-left').className).toContain(
        'min-w-[24px] min-h-[24px]'
      );
      expect(screen.getByTestId('multi-shape-select').className).toContain(
        'min-h-[24px]'
      );

      // P-305: LucidModal URL flex-wrap & min-w-0
      const { unmount } = render(
        <LucidModal
          isOpen={true}
          onClose={vi.fn()}
          flowData={flow}
          onUpdateFlowData={vi.fn()}
          onNotify={vi.fn()}
        />
      );
      const lucidUrl = document.getElementById('lucid-url-input')!;
      expect(lucidUrl.className).toContain('min-w-0');
      expect(lucidUrl.parentElement?.className).toContain('flex-wrap');
      unmount();
    });

    it('P-302 & P-307: manages Flow overlay focus/Tab/Esc, edge toolbar commit-on-blur vs cancel-on-Esc, node ARIA, live #flow-status-msg, and non-clickable diagram card div', async () => {
      let currentFlow: FlowchartState = {
        nodes: [
          { id: 'n1', type: 'start', text: 'Entry', x: 80, y: 60 },
          { id: 'n2', type: 'process', text: 'Step', x: 80, y: 180 },
        ],
        edges: [{ from: 'n1', to: 'n2', label: 'Next' }],
      };

      const Wrapper = () => {
        const [flow, setFlow] = React.useState(currentFlow);
        return (
          <FlowCanvas
            flowData={flow}
            onChangeFlowData={(u) => {
              setFlow((prev) => {
                const next = typeof u === 'function' ? u(prev) : u;
                currentFlow = next;
                return next;
              });
            }}
            onNotify={vi.fn()}
            panelWidthPercent={65}
          />
        );
      };

      render(<Wrapper />);

      // P-307: Node ARIA attributes & live nudge status
      const node1 = screen.getByTestId('flow-node-n1');
      expect(node1).toHaveAttribute('role', 'group');
      expect(node1).toHaveAttribute('aria-roledescription', 'flowchart node');
      expect(node1).toHaveAttribute(
        'aria-describedby',
        'flow-node-shortcuts-hint'
      );
      fireEvent.mouseDown(node1, { button: 0 });
      fireEvent.mouseUp(window);
      expect(node1).toHaveAttribute('aria-current', 'true');
      expect(node1).toHaveAttribute('data-selected', 'true');

      // F6 moves focus to selected-node-toolbar-n1 (role="toolbar") and Escape restores to node1
      node1.focus();
      fireEvent.keyDown(node1, { key: 'F6' });
      const nodeToolbar = screen.getByTestId('selected-node-toolbar-n1');
      expect(nodeToolbar).toHaveAttribute('role', 'toolbar');
      await waitFor(() => {
        expect(nodeToolbar).toContainElement(
          document.activeElement as HTMLElement
        );
      });
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
      expect(document.activeElement).toBe(node1);

      // Arrow nudge announces coordinates in #flow-status-msg
      fireEvent.keyDown(node1, { key: 'ArrowRight' });
      expect(document.getElementById('flow-status-msg')).toHaveTextContent(
        /Moved Entry to \(\d+, \d+\)/i
      );

      // P-302: Quick Shape Palette focus entry, Tab/Shift+Tab focus trap, and Escape restore
      const paletteBtn = screen.getByTestId('toggle-shape-palette-btn');
      paletteBtn.focus();
      fireEvent.click(paletteBtn);
      const palettePopover = screen.getByTestId('quick-shape-palette-popover');
      await waitFor(() => {
        expect(palettePopover).toContainElement(
          document.activeElement as HTMLElement
        );
      });
      const paletteFocusables = Array.from(
        palettePopover.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      );
      expect(paletteFocusables.length).toBeGreaterThan(1);
      const firstPaletteEl = paletteFocusables[0];
      const lastPaletteEl = paletteFocusables[paletteFocusables.length - 1];
      lastPaletteEl.focus();
      fireEvent.keyDown(lastPaletteEl, { key: 'Tab', shiftKey: false });
      expect(document.activeElement).toBe(firstPaletteEl);
      fireEvent.keyDown(firstPaletteEl, { key: 'Tab', shiftKey: true });
      expect(document.activeElement).toBe(lastPaletteEl);

      fireEvent.keyDown(lastPaletteEl, { key: 'Escape' });
      expect(
        screen.queryByTestId('quick-shape-palette-popover')
      ).not.toBeInTheDocument();
      await waitFor(() => {
        expect(document.activeElement).toBe(paletteBtn);
      });

      // P-302: uml-edge-toolbar cancels on Escape (without committing & restoring focus) and commits on outside pointerdown
      const edgePill = screen.getByTestId('edge-label-pill-0');
      fireEvent.click(edgePill);
      const edgeInput = within(screen.getByTestId('uml-edge-toolbar')).getByRole(
        'textbox'
      );
      fireEvent.change(edgeInput, { target: { value: 'Discarded' } });
      fireEvent.keyDown(edgeInput, { key: 'Escape' });
      expect(
        screen.queryByTestId('uml-edge-toolbar')
      ).not.toBeInTheDocument();
      expect(currentFlow.edges[0].label).toBe('Next');
      expect(document.activeElement).toBe(
        screen.getByTestId('edge-label-pill-0')
      );

      fireEvent.click(screen.getByTestId('edge-label-pill-0'));
      const edgeInput2 = within(
        screen.getByTestId('uml-edge-toolbar')
      ).getByRole('textbox');
      fireEvent.change(edgeInput2, { target: { value: 'Committed' } });
      fireEvent.pointerDown(document.body);
      expect(currentFlow.edges[0].label).toBe('Committed');

      // P-307: flow-diagram-card-* is a semantic <button>, not a clickable outer <div>
      fireEvent.click(screen.getByTestId('toggle-diagram-switcher-btn'));
      const cardBtn = screen.getByTestId('flow-diagram-card-flow-1');
      expect(cardBtn.tagName).toBe('BUTTON');
    });

    it('P-310: protects non-empty diagram deletion with alertdialog, preserves per-diagram Undo stacks, provides Undo on Reset Demo, and keeps focus off body on node Delete', async () => {
      render(<App />);
      fireEvent.click(screen.getByRole('tab', { name: /^Flow$/i }));

      // 1. Deleting non-empty diagram opens confirm-delete-diagram-modal alertdialog
      fireEvent.click(screen.getByTestId('toggle-diagram-switcher-btn'));
      fireEvent.click(screen.getByTestId('delete-diagram-btn-flow-2'));
      const deleteModal = screen.getByTestId('confirm-delete-diagram-modal');
      expect(deleteModal).toHaveAttribute('role', 'alertdialog');
      fireEvent.click(
        within(deleteModal).getByRole('button', { name: /^Cancel$/i })
      );
      expect(
        screen.queryByTestId('confirm-delete-diagram-modal')
      ).not.toBeInTheDocument();
      expect(screen.getByTestId('flow-diagram-card-flow-2')).toBeInTheDocument();

      // 2. Per-diagram Undo survives switching to flow-2 and back to flow-1
      fireEvent.click(screen.getByTestId('toggle-diagram-switcher-btn'));
      const n1Before = screen.getByTestId('flow-node-n1');
      const beforeX = n1Before.style.left;
      n1Before.focus();
      fireEvent.keyDown(n1Before, { key: 'ArrowRight', shiftKey: true });
      expect(screen.getByTestId('flow-node-n1').style.left).not.toBe(beforeX);

      // Switch to flow-2 then back to flow-1 (switcher stays open on diagram select)
      fireEvent.click(screen.getByTestId('toggle-diagram-switcher-btn'));
      fireEvent.click(screen.getByTestId('flow-diagram-card-flow-2'));
      fireEvent.click(screen.getByTestId('flow-diagram-card-flow-1'));

      fireEvent.click(
        screen.getByRole('button', { name: /Undo Flowchart Edit/i })
      );
      expect(screen.getByTestId('flow-node-n1').style.left).toBe(beforeX);

      // 3. Reset Demo Flowchart shows [Undo] toast and restores prior diagram
      fireEvent.click(screen.getByTestId('flow-node-n1'));
      fireEvent.keyDown(screen.getByTestId('flow-node-n1'), {
        key: 'ArrowRight',
        shiftKey: true,
      });
      const modifiedLeft = screen.getByTestId('flow-node-n1').style.left;
      fireEvent.click(
        screen.getByRole('button', { name: /Reset Demo Flowchart/i })
      );
      expect(screen.getByTestId('toast-undo-btn')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('toast-undo-btn'));
      expect(screen.getByTestId('flow-node-n1').style.left).toBe(modifiedLeft);

      // 4. Delete key on node moves focus to remaining node rather than document.body
      const n1 = screen.getByTestId('flow-node-n1');
      n1.focus();
      fireEvent.keyDown(n1, { key: 'Delete' });
      expect(screen.queryByTestId('flow-node-n1')).not.toBeInTheDocument();
      await waitFor(() => {
        expect(document.activeElement).toBe(screen.getByTestId('flow-node-n2'));
      });
    });
  });

  describe('4. Notes, Jira ADF, Spellcheck & Voice (P-401..P-409, P-501)', () => {
    it('P-401, P-402, P-405, P-406, P-407, P-501: enforces AA contrast tokens, diagonal slash on None swatch, >=24px buttons, Notes bar wrap, and Split/More-blocks CSS', () => {
      const notesFiles = [
        'src/components/Notes/NotesView.tsx',
        'src/components/Notes/JiraAdfEditor.tsx',
        'src/components/Notes/JiraSlashMenu.tsx',
        'src/components/Notes/SpellcheckMenu.tsx',
        'src/components/Notes/VoiceBar.tsx',
      ];
      for (const rel of notesFiles) {
        const src = readWorkspaceFile(rel);
        expect(src).not.toMatch(/bg-sky-600\s+text-white/);
        expect(src).not.toMatch(/bg-rose-500\s+text-white/);
        expect(src).not.toContain('text-slate-500');
        expect(src).not.toContain('placeholder-slate-500');
      }

      const indexCss = readWorkspaceFile('src/index.css');
      expect(indexCss).toContain('.cq-split-editor');
      expect(indexCss).toContain('min-height: 240px');
      expect(indexCss).toContain('.cq-hide-380');
      expect(indexCss).toContain('.cq-show-below-380');

      // ColorPickerPopover "None" swatch has diagonal SVG line + aria-pressed + motion-reduce
      const { unmount } = render(
        <ColorPickerPopover
          activeHighlightColor=""
          onSelectTextColor={vi.fn()}
          onSelectHighlightColor={vi.fn()}
          onClose={vi.fn()}
        />
      );
      const noneBtn = screen.getByRole('button', { name: 'Highlight None' });
      expect(noneBtn).toHaveAttribute('aria-pressed', 'true');
      expect(noneBtn.className).toContain('motion-reduce:hover:scale-100');
      expect(noneBtn.querySelector('svg line')).not.toBeNull();
      unmount();

      render(<App />);
      fireEvent.click(screen.getByRole('tab', { name: /^Notes$/i }));

      // P-406: #notes-tabs-container wraps cleanly
      const tabsContainer = document.getElementById('notes-tabs-container')!;
      expect(tabsContainer.className).toContain('basis-full');
      expect(tabsContainer.parentElement?.className).toContain('flex-wrap');

      // P-501: spellcheck-issue-count-badge uses bg-rose-700 text-white
      fireEvent.change(screen.getByLabelText('Note Body'), {
        target: { value: 'Fix teh bug\n- [x] Done task' },
      });
      const badge = screen.getByTestId('spellcheck-issue-count-badge');
      expect(badge.className).toContain('bg-rose-700 text-white');

      // P-401: checked task renders line-through text-slate-400/90 in preview
      fireEvent.click(screen.getByRole('button', { name: /^Preview$/i }));
      const doneText = screen.getByText('Done task');
      const taskLabelSpan = doneText.parentElement!;
      expect(taskLabelSpan.className).toContain('line-through');
      expect(taskLabelSpan.className).toContain('text-slate-400/90');
    });

    it('P-403, P-407, P-408: provides keyboard-accessible ADF table cell tint (tabIndex=0 & toolbar Cell Tint select), >=24px task checkbox label, More blocks trigger, and slash combobox semantics', async () => {
      const initialNote: NoteItem = {
        id: 'note-adf-w1',
        title: 'ADF Wave 1',
        format: 'adf',
        body: 'Initial text',
        adfDoc: {
          version: 1,
          type: 'doc',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: '' }] },
            {
              type: 'taskList',
              attrs: { localId: 'tl-1' },
              content: [
                {
                  type: 'taskItem',
                  attrs: { localId: 'ti-1', state: 'TODO' },
                  content: [{ type: 'text', text: 'Verify checkbox hit area' }],
                },
              ],
            },
            {
              type: 'table',
              attrs: { isNumberColumnEnabled: false, layout: 'default' },
              content: [
                {
                  type: 'tableRow',
                  content: [
                    {
                      type: 'tableHeader',
                      content: [
                        {
                          type: 'paragraph',
                          content: [{ type: 'text', text: 'Col A' }],
                        },
                      ],
                    },
                    {
                      type: 'tableHeader',
                      content: [
                        {
                          type: 'paragraph',
                          content: [{ type: 'text', text: 'Col B' }],
                        },
                      ],
                    },
                  ],
                },
                {
                  type: 'tableRow',
                  content: [
                    {
                      type: 'tableCell',
                      content: [
                        {
                          type: 'paragraph',
                          content: [{ type: 'text', text: 'Cell R2C1' }],
                        },
                      ],
                    },
                    {
                      type: 'tableCell',
                      content: [
                        {
                          type: 'paragraph',
                          content: [{ type: 'text', text: 'Cell R2C2' }],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
        updatedAt: Date.now(),
      };

      const onNotesChange = vi.fn();
      const Harness = () => {
        const [notes, setNotes] = React.useState<NoteItem[]>([initialNote]);
        return (
          <NotesView
            notes={notes}
            onChangeNotes={(updater) => {
              setNotes((prev) => {
                const next = typeof updater === 'function' ? updater(prev) : updater;
                onNotesChange(next);
                return next;
              });
            }}
            activeNoteId="note-adf-w1"
            onChangeActiveNoteId={vi.fn()}
            isPanelOpen={true}
            isActiveTab={true}
            onNotify={vi.fn()}
          />
        );
      };

      render(<Harness />);

      // P-407: More blocks disclosure trigger present with cq-show-below-380
      expect(
        screen.getByRole('button', { name: /More blocks/i }).className
      ).toContain('cq-show-below-380');

      // P-403: taskList checkbox wrapped in >=24px label
      const checkbox = screen.getByRole('checkbox', {
        name: 'Jira Action Item 1',
      });
      expect(checkbox.closest('label')?.className).toContain(
        'min-w-[24px] min-h-[24px]'
      );

      // P-403: Focusing R1C1 then focusing Cycle cell R2C2 tint updates R2C2 (not R1C1) via adf-table-cell-tint-select
      const r1c1CycleBtn = screen.getByRole('button', {
        name: 'Cycle cell R1C1 tint',
      });
      expect(r1c1CycleBtn).toHaveAttribute('tabindex', '0');
      fireEvent.focus(r1c1CycleBtn);

      const r2c2CycleBtn = screen.getByRole('button', {
        name: 'Cycle cell R2C2 tint',
      });
      expect(r2c2CycleBtn).toHaveAttribute('tabindex', '0');
      fireEvent.focus(r2c2CycleBtn);

      const cellTintSelect = screen.getByTestId(
        'adf-table-cell-tint-select'
      ) as HTMLSelectElement;
      expect(cellTintSelect).toHaveAttribute('aria-label', 'Cell Tint');
      expect(
        within(cellTintSelect).getByRole('option', { name: 'Info Blue' })
      ).toBeInTheDocument();
      fireEvent.change(cellTintSelect, { target: { value: '#0b3326' } });
      expect(cellTintSelect.value).toBe('#0b3326');
      const r2c2Cell = r2c2CycleBtn.closest('td')!;
      const r1c1Cell = r1c1CycleBtn.closest('th')!;
      expect(r2c2Cell.style.backgroundColor).toBe('rgb(11, 51, 38)');
      expect(r1c1Cell.style.backgroundColor).toBe('');

      // P-408 & P-409: RichInlineEditable aria-multiline, aria-haspopup="listbox", data-slash-menu-open, aria-controls, aria-activedescendant
      const surface = screen.getByTestId('jira-adf-editor-surface');
      const editables = surface.querySelectorAll<HTMLElement>(
        '[contenteditable="true"]'
      );
      const firstEditable = editables[0];
      expect(firstEditable).toHaveAttribute('aria-multiline', 'true');
      expect(firstEditable).toHaveAttribute('aria-haspopup', 'listbox');
      expect(firstEditable).not.toHaveAttribute('aria-expanded');
      expect(firstEditable).toHaveAttribute('data-slash-menu-open', 'false');

      fireEvent.focus(firstEditable);
      firstEditable.textContent = '/';
      fireEvent.input(firstEditable);

      await waitFor(() => {
        expect(screen.getByTestId('jira-slash-menu')).toBeInTheDocument();
      });
      expect(firstEditable).toHaveAttribute('data-slash-menu-open', 'true');
      expect(firstEditable).toHaveAttribute(
        'aria-controls',
        'jira-slash-menu-listbox'
      );
      const initialActive = firstEditable.getAttribute('aria-activedescendant');
      expect(initialActive).toMatch(/^jira-slash-opt-/);

      fireEvent.keyDown(firstEditable, { key: 'ArrowDown' });
      const nextActive = firstEditable.getAttribute('aria-activedescendant');
      expect(nextActive).toMatch(/^jira-slash-opt-/);
      expect(nextActive).not.toBe(initialActive);
    });

    it('P-404 & P-409: pads note editors when note-live-interim-banner is visible and exposes polite status regions + proofing ARIA tabs', () => {
      let recognitionInstance: {
        onresult?: ((ev: unknown) => void) | null;
        start: ReturnType<typeof vi.fn>;
        stop: ReturnType<typeof vi.fn>;
        abort: ReturnType<typeof vi.fn>;
      } | null = null;

      class MockSpeechRecognition {
        continuous = false;
        interimResults = false;
        lang = 'en-US';
        onresult: ((ev: unknown) => void) | null = null;
        onerror: ((ev: unknown) => void) | null = null;
        onend: (() => void) | null = null;
        start = vi.fn();
        stop = vi.fn();
        abort = vi.fn();
        constructor() {
          recognitionInstance = this;
        }
      }

      (
        window as unknown as { SpeechRecognition: unknown }
      ).SpeechRecognition = MockSpeechRecognition;

      render(<App />);
      fireEvent.click(screen.getByRole('tab', { name: /^Notes$/i }));

      // P-409: #voice-status-subtitle has role="status" and Notes search updates "notes shown" status
      expect(document.getElementById('voice-status-subtitle')).toHaveAttribute(
        'role',
        'status'
      );

      // Start dictation & emit interim transcript so note-live-interim-banner mounts
      const dictateBtn = screen.getByRole('button', {
        name: /Start voice dictation/i,
      });
      fireEvent.click(dictateBtn);
      act(() => {
        recognitionInstance?.onresult?.({
          resultIndex: 0,
          results: [
            Object.assign(
              [{ transcript: 'interim words', confidence: 0.9 }],
              { isFinal: false }
            ),
          ],
        });
      });

      expect(screen.getByTestId('note-live-interim-banner')).toBeInTheDocument();
      const noteBody = document.getElementById('note-body-input')!;
      expect(noteBody.className).toContain('pb-14');
      expect(noteBody.style.scrollPaddingBottom).toBe('56px');

      fireEvent.change(screen.getByLabelText('Search notes'), {
        target: { value: 'Voice' },
      });
      expect(screen.getByText(/\d+ notes shown/i)).toHaveAttribute(
        'role',
        'status'
      );

      // P-409: SpellcheckProofingPopover tabs + Fix All live status
      const onFixAll = vi.fn();
      render(
        <SpellcheckProofingPopover
          spellCheckEnabled={true}
          onToggleSpellCheck={vi.fn()}
          misspellings={[
            {
              word: 'teh',
              normalizedWord: 'teh',
              start: 0,
              end: 3,
              suggestions: ['the'],
            },
          ]}
          customDictionary={[]}
          onApplyCorrection={vi.fn()}
          onChangeAllOccurrences={vi.fn()}
          onIgnoreWord={vi.fn()}
          onAddWordToDictionary={vi.fn()}
          onRemoveWordFromDictionary={vi.fn()}
          onFixAllMisspellings={onFixAll}
          onClose={vi.fn()}
        />
      );

      const issuesTab = screen.getByTestId('proofing-tab-issues');
      const dictTab = screen.getByTestId('proofing-tab-dictionary');
      expect(issuesTab).toHaveAttribute(
        'aria-controls',
        'proofing-tabpanel-issues'
      );
      expect(
        document.getElementById('proofing-tabpanel-issues')
      ).toHaveAttribute('role', 'tabpanel');

      fireEvent.click(screen.getByTestId('proofing-fix-all-btn'));
      expect(onFixAll).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('proofing-status-announcement')).toHaveTextContent(
        /Fix All applied for 1 issue/i
      );

      issuesTab.focus();
      fireEvent.keyDown(issuesTab, { key: 'ArrowRight' });
      expect(document.activeElement).toBe(dictTab);
      expect(
        document.getElementById('proofing-tabpanel-dictionary')
      ).toHaveAttribute('role', 'tabpanel');
    });
  });
});

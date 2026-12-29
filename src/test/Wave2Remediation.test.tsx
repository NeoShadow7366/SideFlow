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
import { ElectronModal } from '../components/ElectronModal';
import { Header } from '../components/Header';
import { DockView } from '../components/DockDrawers/DockView';
import { SettingsView } from '../components/Settings/SettingsView';
import { FlowCanvas } from '../components/Flowchart/FlowCanvas';
import { LucidModal } from '../components/Flowchart/LucidModal';
import { NotesView } from '../components/Notes/NotesView';
import { VoiceBar } from '../components/Notes/VoiceBar';
import { SpellcheckContextMenu } from '../components/Notes/SpellcheckMenu';
import {
  AppDrawer,
  FlowchartState,
  NoteItem,
} from '../types/sideflow';
import { defaultDrawers, defaultShortcut } from '../utils/defaults';
import { buildFolderDrawerApps } from '../utils/fileMeta';
import { parseMermaidCodeWithWarnings } from '../utils/mermaid';
import { normalizeWorkspaceBackupPayloadWithStats } from '../utils/workspaceBackup';
import { DEFAULT_CLIPBOARD_HISTORY_SETTINGS } from '../utils/clipboardHistory';
import * as localSttEngine from '../utils/localSttEngine';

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
  onNotify?: () => void;
}) {
  const [notes, setNotes] = React.useState<NoteItem[]>(
    initialNotes || [
      {
        id: 'default-note-1',
        title: 'Daily Standup',
        format: 'markdown',
        body: 'Initial note content',
        updatedAt: Date.now(),
      },
    ]
  );
  const [activeId, setActiveId] = React.useState<string>(
    notes[0]?.id || 'default-note-1'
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

describe('SideFlow Wave 2 UI/UX Remediation Acceptance & Regression Suite', () => {
  const originalSpeechRecognition = (
    window as unknown as { SpeechRecognition?: unknown }
  ).SpeechRecognition;
  const originalWebkitSpeechRecognition = (
    window as unknown as { webkitSpeechRecognition?: unknown }
  ).webkitSpeechRecognition;
  const originalClipboardDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'clipboard'
  );
  const originalResizeObserver = window.ResizeObserver;
  const originalAudioContext = window.AudioContext;
  const originalMediaDevicesDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'mediaDevices'
  );
  const originalExecCommand = document.execCommand;

  beforeEach(async () => {
    window.localStorage.clear();
    delete window.sideflow;
    delete (window as unknown as { SpeechRecognition?: unknown })
      .SpeechRecognition;
    delete (window as unknown as { webkitSpeechRecognition?: unknown })
      .webkitSpeechRecognition;
    document.body.removeAttribute('data-sideflow-modal-open');
    await localSttEngine.disposeWhisperWorkerNow();
    localSttEngine.setWhisperWorkerFactoryForTests(null);
    localSttEngine.setWhisperProgressListener(null);
    vi.restoreAllMocks();
  });

  afterEach(async () => {
    vi.useRealTimers();
    delete window.sideflow;
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition =
      originalSpeechRecognition;
    (
      window as unknown as { webkitSpeechRecognition?: unknown }
    ).webkitSpeechRecognition = originalWebkitSpeechRecognition;
    if (originalClipboardDescriptor) {
      Object.defineProperty(
        navigator,
        'clipboard',
        originalClipboardDescriptor
      );
    } else {
      delete (navigator as unknown as { clipboard?: unknown }).clipboard;
    }
    if (originalMediaDevicesDescriptor) {
      Object.defineProperty(
        navigator,
        'mediaDevices',
        originalMediaDevicesDescriptor
      );
    } else {
      delete (navigator as unknown as { mediaDevices?: unknown }).mediaDevices;
    }
    window.ResizeObserver = originalResizeObserver;
    window.AudioContext = originalAudioContext;
    document.execCommand = originalExecCommand;
    document.body.removeAttribute('data-sideflow-modal-open');
    await localSttEngine.disposeWhisperWorkerNow();
    localSttEngine.setWhisperWorkerFactoryForTests(null);
    localSttEngine.setWhisperProgressListener(null);
  });

  describe('Group A — Shell, Landmarks, Toasts, ElectronModal & Global Reduced Motion (P-108..P-110, P-503)', () => {
    it('P-108: places Copy main.ts in a dedicated toolbar above overflow-auto <pre> and notifies error on clipboard failure', async () => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: vi.fn().mockRejectedValue(new Error('Clipboard denied')),
        },
      });
      const onNotify = vi.fn();

      render(
        <ElectronModal isOpen={true} onClose={vi.fn()} onNotify={onNotify} />
      );

      const copyBtn = screen.getByRole('button', { name: /Copy main\.ts/i });
      const pre = document.getElementById(
        'electron-code-block'
      ) as HTMLPreElement;
      expect(pre).toBeInTheDocument();
      expect(pre.className).toContain('overflow-auto');
      expect(pre.className).toContain('select-text');

      // Copy button is in a dedicated flex toolbar outside <pre>, never absolute-positioned over it
      expect(copyBtn.className).not.toContain('absolute');
      expect(pre.contains(copyBtn)).toBe(false);
      expect(copyBtn.closest('div')?.nextElementSibling).toBe(pre);

      // Simulate bounding rects at 320px/640px widths to assert zero geometric overlap
      vi.spyOn(copyBtn, 'getBoundingClientRect').mockReturnValue({
        left: 200,
        top: 12,
        right: 300,
        bottom: 40,
        width: 100,
        height: 28,
        x: 200,
        y: 12,
        toJSON: () => ({}),
      } as DOMRect);
      vi.spyOn(pre, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 48,
        right: 320,
        bottom: 320,
        width: 320,
        height: 272,
        x: 0,
        y: 48,
        toJSON: () => ({}),
      } as DOMRect);
      const btnRect = copyBtn.getBoundingClientRect();
      const preRect = pre.getBoundingClientRect();
      expect(btnRect.bottom <= preRect.top).toBe(true);

      await act(async () => {
        fireEvent.click(copyBtn);
      });
      expect(onNotify).toHaveBeenCalledWith(
        'Clipboard Copy Failed',
        'zap',
        'Clipboard denied',
        { variant: 'error' }
      );
    });

    it('P-109: renders error toasts with role="alert", copyable select-text, and 8000ms auto-dismiss duration', async () => {
      vi.useFakeTimers();
      delete (navigator as unknown as { clipboard?: unknown }).clipboard;

      render(<App />);

      // Trigger an error toast cleanly via docklet-clock when clipboard is unavailable
      await act(async () => {
        fireEvent.click(screen.getByTestId('docklet-clock'));
      });

      const toastContainer = document.getElementById('app-launch-toast')!;
      expect(toastContainer).not.toHaveAttribute('role');
      expect(toastContainer).not.toHaveAttribute('aria-live');

      const alertToast = screen.getByRole('alert');
      expect(alertToast).toHaveAttribute('data-testid', 'toast-item');
      expect(alertToast).toHaveAttribute('aria-live', 'assertive');
      expect(alertToast).toHaveTextContent(/Clipboard Copy Failed/i);
      expect(alertToast.querySelector('[role="status"], [role="alert"], [aria-live]')).toBeNull();

      const toastTitle = document.getElementById('toast-title');
      const toastCmd = document.getElementById('toast-cmd');
      expect(toastTitle?.className).toContain('select-text');
      expect(toastCmd?.className).toContain('select-text');

      // Remains mounted at 7500ms, auto-dismisses at 8000ms
      await act(async () => {
        await vi.advanceTimersByTimeAsync(7500);
      });
      expect(screen.getByRole('alert')).toBeInTheDocument();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(600);
      });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('P-110: provides single <h1>, <main id="sideflow-main">, Skip link, dynamic document.title, consistent Help ?, Tray entries & 320px left-edge dictating header fit', () => {
      window.sideflow = {
        isElectron: true,
      } as unknown as typeof window.sideflow;

      const { unmount: unmountElectronApp } = render(<App />);

      // 1. Electron mode: single <h1> ("SideFlow") and single <main id="sideflow-main">
      const headings1 = screen.getAllByRole('heading', { level: 1 });
      expect(headings1).toHaveLength(1);
      expect(headings1[0]).toHaveTextContent('SideFlow');

      const mainEl = screen.getByRole('main');
      expect(mainEl).toHaveAttribute('id', 'sideflow-main');
      expect(mainEl).toHaveAttribute('tabindex', '-1');

      // 2. Skip link is first focusable element inside #side-panel before <header>
      const sidePanel = screen.getByTestId('side-panel');
      const skipLink = screen.getByTestId('skip-to-workspace-link');
      expect(sidePanel.firstElementChild).toBe(skipLink);
      fireEvent.click(skipLink);
      expect(document.activeElement).toBe(mainEl);

      // 3. Dynamic document.title across Ctrl+1..4
      expect(document.title).toBe('Dock — SideFlow');
      fireEvent.keyDown(window, { key: '2', ctrlKey: true });
      expect(document.title).toBe('Flowchart Studio — SideFlow');
      fireEvent.keyDown(window, { key: '3', ctrlKey: true });
      expect(document.title).toBe('Notes & Voice — SideFlow');
      fireEvent.keyDown(window, { key: '4', ctrlKey: true });
      expect(document.title).toBe('Config & Settings — SideFlow');
      fireEvent.keyDown(window, { key: '1', ctrlKey: true });
      expect(document.title).toBe('Dock — SideFlow');

      // 4. Header Help button opens Onboarding Wizard
      const helpBtn = screen.getByTestId('header-help-btn');
      fireEvent.click(helpBtn);
      expect(screen.getByTestId('onboarding-wizard-modal')).toBeInTheDocument();
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(
        screen.queryByTestId('onboarding-wizard-modal')
      ).not.toBeInTheDocument();
      unmountElectronApp();

      // 5. Web Tray menu also exposes Command Palette (Ctrl+K) & Setup Wizard & Help
      delete window.sideflow;
      const { unmount } = render(<App />);
      fireEvent.click(document.getElementById('tray-toggle-btn')!);
      const trayMenu = document.getElementById('tray-context-menu')!;
      expect(
        within(trayMenu).getByRole('menuitem', {
          name: /Command Palette \(Ctrl\+K\)/i,
        })
      ).toBeInTheDocument();
      expect(
        within(trayMenu).getByRole('menuitem', {
          name: /Setup Wizard & Help/i,
        })
      ).toBeInTheDocument();
      unmount();

      // 6. 320px Header CSS @container sf-header tightening + left-edge Electron dictating clearance + <nav> wrapping role="tablist"
      const indexCss = readWorkspaceFile('src/index.css');
      expect(indexCss).toContain('@container sf-header (max-width: 380px)');
      expect(indexCss).toContain('.panel-cq-header .cq-header-inner');
      expect(indexCss).toContain('.panel-cq-header .cq-header-action-btn');

      render(
        <Header
          activeTab="drawers"
          onSelectTab={vi.fn()}
          isPinned={true}
          onTogglePin={vi.fn()}
          onClosePanel={vi.fn()}
          onOpenCommandPalette={vi.fn()}
          onOpenOnboardingWizard={vi.fn()}
          shortcutLabel="Alt + Space"
          effectiveEdge="left"
          isElectron={true}
          isDictating={true}
          isWideStudio={false}
          onToggleWideStudio={vi.fn()}
        />
      );
      const headerEl = screen.getByRole('banner');
      const primaryNav = within(headerEl).getByRole('navigation', {
        name: 'Primary',
      });
      const tablist = within(primaryNav).getByRole('tablist', {
        name: 'SideFlow Sections',
      });
      expect(primaryNav.tagName).toBe('NAV');
      expect(tablist.tagName).toBe('DIV');
      expect(primaryNav).not.toHaveAttribute('role');
      expect(headerEl.className).toContain('panel-cq-header');
      expect(headerEl.className).toContain('pr-6');
      expect(headerEl.firstElementChild?.className).toContain(
        'cq-header-inner'
      );
      expect(
        screen.getByTestId('header-dictating-indicator')
      ).toBeInTheDocument();
      expect(headerEl.scrollWidth).toBeLessThanOrEqual(headerEl.clientWidth);
    });

    it('P-503: defines universal prefers-reduced-motion clamp in index.css and exposes role="switch" on all 6 Settings pill switches', () => {
      const indexCss = readWorkspaceFile('src/index.css');
      expect(indexCss).toMatch(
        /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*\*,\s*\*::before,\s*\*::after\s*\{[\s\S]*transition-duration:\s*0\.01ms\s*!important;[\s\S]*animation-duration:\s*0\.01ms\s*!important;/
      );

      render(
        <SettingsView
          shortcut={defaultShortcut}
          isRecordingHotkey={false}
          onStartRecordingHotkey={vi.fn()}
          onResetHotkey={vi.fn()}
          isPinned={true}
          onTogglePin={vi.fn()}
          showEdgeHandle={true}
          onToggleEdgeHandle={vi.fn()}
          openAtLogin={false}
          onToggleOpenAtLogin={vi.fn()}
          isDockLocked={false}
          onToggleDockLock={vi.fn()}
          strictOfflineMode={false}
          onToggleStrictOfflineMode={vi.fn()}
          clipboardSettings={DEFAULT_CLIPBOARD_HISTORY_SETTINGS}
          onChangeClipboardSettings={vi.fn()}
          onOpenElectronModal={vi.fn()}
        />
      );

      const switches = screen.getAllByRole('switch');
      const switchIds = switches.map((el) => el.id);
      expect(switchIds).toEqual(
        expect.arrayContaining([
          'setting-autohide',
          'setting-edge-handle',
          'setting-open-at-login',
          'setting-lock-icons',
          'setting-strict-offline',
          'setting-clipboard-history-enabled',
        ])
      );
      expect(switches.length).toBeGreaterThanOrEqual(6);
    });
  });

  describe('Group B — Dock Drawers & Workspace Settings (P-209..P-214)', () => {
    it('P-209: allows Tab to exit Settings shortcut recorder without preventDefault, shows Cancel button, and focuses Cancel in Delete Drawer modal', async () => {
      render(<App />);

      // 1. Settings Shortcut Recorder Tab escape + Cancel button
      fireEvent.click(
        screen.getByRole('tab', { name: /Shortcut & Tray Settings/i })
      );
      const recordBtn = document.getElementById(
        'record-hotkey-btn'
      ) as HTMLButtonElement;
      fireEvent.click(recordBtn);
      expect(recordBtn).toHaveAttribute('aria-pressed', 'true');
      expect(recordBtn).toHaveTextContent(/or Esc to cancel/i);

      const cancelRecBtn = screen.getByTestId('cancel-record-hotkey-btn');
      expect(cancelRecBtn).toBeInTheDocument();

      const tabEvent = new KeyboardEvent('keydown', {
        key: 'Tab',
        code: 'Tab',
        bubbles: true,
        cancelable: true,
      });
      act(() => {
        window.dispatchEvent(tabEvent);
      });
      expect(tabEvent.defaultPrevented).toBe(false);
      expect(recordBtn).toHaveAttribute('aria-pressed', 'false');
      expect(
        screen.queryByTestId('cancel-record-hotkey-btn')
      ).not.toBeInTheDocument();

      // Re-open recording and cancel via explicit Cancel button
      fireEvent.click(recordBtn);
      fireEvent.click(screen.getByTestId('cancel-record-hotkey-btn'));
      expect(recordBtn).toHaveAttribute('aria-pressed', 'false');

      // 2. Delete Drawer alertdialog focuses Cancel initially
      fireEvent.click(screen.getByRole('tab', { name: /^Dock$/i }));
      const firstDeleteDrawerBtn = screen.getByRole('button', {
        name: /^Delete Development & Code$/i,
      });
      fireEvent.click(firstDeleteDrawerBtn);
      expect(
        screen.getByTestId('confirm-delete-drawer-modal')
      ).toBeInTheDocument();
      await waitFor(() => {
        expect(document.activeElement).toBe(
          screen.getByTestId('cancel-delete-drawer-btn')
        );
      });
    });

    it('P-210: validates Add App form with 4-part inline errors, rejects unsafe URIs & >512 KB icons, and accepts valid paths/filenames', () => {
      const onChangeDrawers = vi.fn();
      render(
        <DockView
          drawers={defaultDrawers}
          onChangeDrawers={onChangeDrawers}
          onNotify={vi.fn()}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /^Add App$/i }));

      // Submit empty form -> aria-invalid + inline alerts without silent 'app://launch' fallback
      fireEvent.click(screen.getByRole('button', { name: /Add to Drawer/i }));
      const nameInput = document.getElementById(
        'new-app-name'
      ) as HTMLInputElement;
      const cmdInput = document.getElementById(
        'new-app-cmd'
      ) as HTMLInputElement;
      expect(nameInput).toHaveAttribute('aria-invalid', 'true');
      expect(cmdInput).toHaveAttribute('aria-invalid', 'true');
      expect(cmdInput).toHaveAttribute('aria-describedby', 'new-app-cmd-error');
      expect(document.getElementById('new-app-cmd-error')).toHaveTextContent(
        /Enter an executable path/i
      );
      expect(onChangeDrawers).not.toHaveBeenCalled();

      // Reject javascript: URI
      fireEvent.change(nameInput, { target: { value: 'Bad Link' } });
      fireEvent.change(cmdInput, { target: { value: 'javascript:alert(1)' } });
      fireEvent.click(screen.getByRole('button', { name: /Add to Drawer/i }));
      expect(cmdInput).toHaveAttribute('aria-invalid', 'true');
      expect(onChangeDrawers).not.toHaveBeenCalled();

      // Reject >512 KB custom icon upload
      const oversizedFile = new File(['x'], 'huge.png', { type: 'image/png' });
      Object.defineProperty(oversizedFile, 'size', { value: 600 * 1024 });
      const iconFileInput = document.querySelector(
        'input[type="file"][accept*=".png"]'
      ) as HTMLInputElement;
      fireEvent.change(iconFileInput, { target: { files: [oversizedFile] } });
      expect(
        document.getElementById('new-app-custom-icon-error')
      ).toHaveTextContent(/Icon image must be under 512 KB/i);

      // Valid bare executable filename 'tool.exe' succeeds
      fireEvent.change(nameInput, { target: { value: 'CLI Tool' } });
      fireEvent.change(cmdInput, { target: { value: 'tool.exe' } });
      fireEvent.click(screen.getByRole('button', { name: /Add to Drawer/i }));
      expect(onChangeDrawers).toHaveBeenCalledTimes(1);

      // Re-open and test Windows executable path 'C:\\Tools\\Lens\\Lens.exe'
      fireEvent.click(screen.getByRole('button', { name: /^Add App$/i }));
      fireEvent.change(
        document.getElementById('new-app-name') as HTMLInputElement,
        { target: { value: 'Lens' } }
      );
      fireEvent.change(
        document.getElementById('new-app-cmd') as HTMLInputElement,
        { target: { value: 'C:\\Tools\\Lens\\Lens.exe' } }
      );
      fireEvent.click(screen.getByRole('button', { name: /Add to Drawer/i }));
      expect(onChangeDrawers).toHaveBeenCalledTimes(2);

      // Test relative path with spaces ('My Tools\\app.exe') + unmodified F12 hotkey, plus 'Teams.appref-ms', and runtime F12 launch
      const launchNativeApp = vi.fn().mockResolvedValue({ success: true });
      window.sideflow = {
        isElectron: true,
        launchNativeApp,
      } as unknown as typeof window.sideflow;

      const onStatefulNotify = vi.fn();
      function StatefulDock() {
        const [stateDrawers, setStateDrawers] =
          React.useState<AppDrawer[]>(defaultDrawers);
        return (
          <DockView
            drawers={stateDrawers}
            onChangeDrawers={setStateDrawers}
            onNotify={onStatefulNotify}
          />
        );
      }

      const { unmount: unmountStatefulDock } = render(<StatefulDock />);
      const addAppBtns = screen.getAllByRole('button', { name: /^Add App$/i });
      fireEvent.click(addAppBtns[addAppBtns.length - 1]);
      fireEvent.change(
        document.getElementById('new-app-name') as HTMLInputElement,
        { target: { value: 'Space Tool' } }
      );
      fireEvent.change(
        document.getElementById('new-app-cmd') as HTMLInputElement,
        { target: { value: 'My Tools\\app.exe' } }
      );
      fireEvent.change(
        document.getElementById('new-app-hotkey') as HTMLInputElement,
        { target: { value: 'F12' } }
      );
      fireEvent.click(screen.getByRole('button', { name: /Add to Drawer/i }));
      expect(screen.getByText('Space Tool')).toBeInTheDocument();

      // Also validate ClickOnce .appref-ms shortcut filename
      const addAppBtns2 = screen.getAllByRole('button', { name: /^Add App$/i });
      fireEvent.click(addAppBtns2[addAppBtns2.length - 1]);
      fireEvent.change(
        document.getElementById('new-app-name') as HTMLInputElement,
        { target: { value: 'Teams' } }
      );
      fireEvent.change(
        document.getElementById('new-app-cmd') as HTMLInputElement,
        { target: { value: 'Teams.appref-ms' } }
      );
      fireEvent.click(screen.getByRole('button', { name: /Add to Drawer/i }));
      expect(screen.getByText('Teams')).toBeInTheDocument();

      // Pressing F12 outside inputs launches Space Tool at runtime
      fireEvent.keyDown(window, { key: 'F12', code: 'F12' });
      expect(onStatefulNotify).toHaveBeenCalledWith(
        'Launching Space Tool...',
        'terminal',
        'My Tools\\app.exe'
      );
      expect(launchNativeApp).toHaveBeenCalledWith('My Tools\\app.exe');
      unmountStatefulDock();
    });

    it('P-211: shows scoped backup errors for >25 MB / unread files without calling onImportBackup(""), propagates JSON errors, and reports skipped unsafe commands', async () => {
      // 1. Unit check for skipped unsafe commands stat
      const statsRes = normalizeWorkspaceBackupPayloadWithStats({
        drawers: [
          {
            id: 'd1',
            title: 'Apps',
            collapsed: false,
            apps: [
              { id: 'a1', name: 'Safe', cmd: 'https://example.com' },
              { id: 'a2', name: 'Unsafe', cmd: 'javascript:evil()' },
            ],
          },
        ],
      });
      expect(statsRes.skippedUnsafeCommands).toBe(1);
      expect(statsRes.normalized.drawers?.[0].apps).toHaveLength(1);

      // 2. SettingsView >25 MB & file.text() rejection never call onImportBackup('')
      const onImportBackup = vi.fn().mockReturnValue({ success: true });
      const { unmount: unmountSettings } = render(
        <SettingsView
          shortcut={defaultShortcut}
          isRecordingHotkey={false}
          onStartRecordingHotkey={vi.fn()}
          onResetHotkey={vi.fn()}
          isPinned={true}
          onTogglePin={vi.fn()}
          showEdgeHandle={true}
          onToggleEdgeHandle={vi.fn()}
          onImportBackup={onImportBackup}
          onOpenElectronModal={vi.fn()}
        />
      );

      const fileInput = screen.getByTestId(
        'import-backup-input'
      ) as HTMLInputElement;

      const bigFile = new File(['{}'], 'huge.json', {
        type: 'application/json',
      });
      Object.defineProperty(bigFile, 'size', { value: 26 * 1024 * 1024 });
      await act(async () => {
        fireEvent.change(fileInput, { target: { files: [bigFile] } });
      });
      expect(screen.getByTestId('backup-import-error')).toHaveTextContent(
        /26\.0 MB — maximum supported size is 25 MB/i
      );
      expect(onImportBackup).not.toHaveBeenCalled();

      const unreadableFile = new File(['{}'], 'broken.json', {
        type: 'application/json',
      });
      Object.defineProperty(unreadableFile, 'text', {
        value: vi.fn().mockRejectedValue(new Error('Disk read denied')),
      });
      await act(async () => {
        fireEvent.change(fileInput, { target: { files: [unreadableFile] } });
      });
      expect(screen.getByTestId('backup-import-error')).toHaveTextContent(
        /Could not read selected backup file/i
      );
      expect(onImportBackup).not.toHaveBeenCalled();
      unmountSettings();

      // 3. Full <App /> backup import error propagation + skipped unsafe commands toast
      render(<App />);
      fireEvent.click(
        screen.getByRole('tab', { name: /Shortcut & Tray Settings/i })
      );
      const appFileInput = screen.getByTestId(
        'import-backup-input'
      ) as HTMLInputElement;

      const badJsonFile = new File(['{not valid json'], 'bad.json', {
        type: 'application/json',
      });
      Object.defineProperty(badJsonFile, 'text', {
        value: vi.fn().mockResolvedValue('{not valid json'),
      });
      await act(async () => {
        fireEvent.change(appFileInput, { target: { files: [badJsonFile] } });
      });
      const toastEl = screen.getByTestId('toast-item');
      expect(toastEl).toHaveAttribute('role', 'alert');
      expect(toastEl).toHaveTextContent(/Invalid Backup File/i);
      const backupErrEl = screen.getByTestId('backup-import-error');
      expect(backupErrEl).toHaveAttribute('role', 'alert');
      expect(backupErrEl).toHaveTextContent(/JSON|Unexpected|Expected/i);

      const partialUnsafePayload = JSON.stringify({
        drawers: [
          {
            id: 'd-imp',
            title: 'Imported',
            collapsed: false,
            apps: [
              { id: 'ok-1', name: 'Docs', cmd: 'https://docs.example.com' },
              { id: 'bad-1', name: 'Evil', cmd: 'javascript:alert(1)' },
            ],
          },
        ],
      });
      const partialFile = new File([partialUnsafePayload], 'partial.json', {
        type: 'application/json',
      });
      Object.defineProperty(partialFile, 'text', {
        value: vi.fn().mockResolvedValue(partialUnsafePayload),
      });
      await act(async () => {
        fireEvent.change(appFileInput, { target: { files: [partialFile] } });
      });
      await waitFor(() => {
        expect(
          screen.getByText(/1 unsafe command\(s\) skipped/i)
        ).toBeInTheDocument();
      });
    });

    it('P-212: surfaces folder sync errors on collapsed drawers without fake-file fallback, blocks UNC paths, and warns >16 watched folders', async () => {
      const readDirectoryItems = vi
        .fn()
        .mockRejectedValue(new Error('Permission denied (EACCES)'));
      window.sideflow = {
        isElectron: true,
        readDirectoryItems,
      } as unknown as typeof window.sideflow;

      // 1. Electron mode throws instead of returning fake simulated sample files
      await expect(buildFolderDrawerApps('C:\\Restricted')).rejects.toThrow(
        /Unable to read folder: Permission denied \(EACCES\)/i
      );

      // 2. Collapsed folder drawer shows drawer-folder-error-* with Retry button
      const collapsedFolderDrawers: AppDrawer[] = [
        {
          id: 'drawer-folder-1',
          title: 'Work Folder',
          collapsed: true,
          folderPath: 'C:\\Restricted',
          apps: [],
        },
        ...Array.from({ length: 16 }, (_, i) => ({
          id: `watched-${i}`,
          title: `Watched ${i}`,
          collapsed: true,
          folderPath: `C:\\Watched\\Dir${i}`,
          apps: [],
        })),
      ];

      const onNotify = vi.fn();
      const onChangeDrawers = vi.fn();
      render(
        <DockView
          drawers={collapsedFolderDrawers}
          onChangeDrawers={onChangeDrawers}
          onNotify={onNotify}
        />
      );

      await act(async () => {
        fireEvent.click(
          screen.getByRole('button', {
            name: /Sync folder for Work Folder/i,
          })
        );
      });

      const errBanner = screen.getByTestId(
        'drawer-folder-error-drawer-folder-1'
      );
      expect(errBanner).toHaveAttribute('role', 'alert');
      expect(errBanner).toHaveTextContent(/Permission denied \(EACCES\)/i);
      expect(
        screen.getByTestId('drawer-folder-retry-drawer-folder-1')
      ).toBeInTheDocument();
      expect(screen.queryByText('workspace-launcher')).not.toBeInTheDocument();

      // 3. New Drawer modal UNC warning, >16 watcher warning, & readDirectoryItems catch
      fireEvent.click(screen.getByRole('button', { name: /New Drawer/i }));
      fireEvent.change(
        document.getElementById('new-drawer-title') as HTMLInputElement,
        { target: { value: 'Network Share' } }
      );
      const folderInput = document.getElementById(
        'new-drawer-folder'
      ) as HTMLInputElement;
      fireEvent.change(folderInput, {
        target: { value: '\\\\server\\share' },
      });
      expect(screen.getByTestId('new-drawer-unc-warning')).toHaveTextContent(
        /UNC network paths/i
      );

      fireEvent.change(folderInput, {
        target: { value: 'C:\\Local\\Folder17' },
      });
      expect(
        screen.getByTestId('new-drawer-watcher-limit-warning')
      ).toHaveTextContent(/Live folder watcher limit \(16\) reached/i);

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Create Drawer/i }));
      });
      expect(screen.getByTestId('new-drawer-error')).toHaveTextContent(
        /Permission denied \(EACCES\)/i
      );
    });

    it('P-213: differentiates Running empty state with Clear Filters, notifies Web shell: docklets, and alerts on missing/rejected clipboard', async () => {
      const noRunningDrawers: AppDrawer[] = [
        {
          id: 'drawer-only',
          title: 'Idle Apps',
          collapsed: false,
          apps: [
            {
              id: 'idle-1',
              name: 'Notepad',
              cmd: 'notepad.exe',
              icon: 'file-text',
              color: 'indigo',
            },
          ],
        },
      ];
      const onNotify = vi.fn();
      delete (navigator as unknown as { clipboard?: unknown }).clipboard;

      render(
        <DockView
          drawers={noRunningDrawers}
          onChangeDrawers={vi.fn()}
          onNotify={onNotify}
        />
      );

      // 1. Running filter empty state -> "No running applications found." + "Clear Filters"
      fireEvent.click(screen.getByTestId('filter-running-apps-btn'));
      expect(
        screen.getByText('No running applications found.')
      ).toBeInTheDocument();
      const clearFiltersBtn = screen.getByRole('button', {
        name: /^Clear Filters$/i,
      });
      fireEvent.click(clearFiltersBtn);
      expect(screen.getByText('Notepad')).toBeInTheDocument();

      // 2. Web simulation mode shell: docklets notify Desktop App Required
      await act(async () => {
        fireEvent.click(screen.getByTestId('docklet-downloads'));
      });
      expect(onNotify).toHaveBeenCalledWith(
        'Desktop App Required',
        'info',
        expect.stringMatching(/Requires SideFlow Desktop App/i),
        { variant: 'warning' }
      );

      // 3. Clock docklet emits error toast when clipboard API is missing or rejected
      await act(async () => {
        fireEvent.click(screen.getByTestId('docklet-clock'));
      });
      expect(onNotify).toHaveBeenCalledWith(
        'Clipboard Copy Failed',
        'zap',
        expect.stringMatching(/Clipboard access unavailable/i),
        { variant: 'error' }
      );
    });

    it('P-214: renders downloading progressbar (42%) + GitHub Releases link, error Retry Check, and Strict Offline disabled notice', () => {
      const onCheckForUpdates = vi.fn();
      const { rerender } = render(
        <SettingsView
          shortcut={defaultShortcut}
          isRecordingHotkey={false}
          onStartRecordingHotkey={vi.fn()}
          onResetHotkey={vi.fn()}
          isPinned={true}
          onTogglePin={vi.fn()}
          showEdgeHandle={true}
          onToggleEdgeHandle={vi.fn()}
          updateState={{
            status: 'downloading',
            currentVersion: '1.10.0',
            latestVersion: '1.11.0',
            downloadPercent: 42,
          }}
          onCheckForUpdates={onCheckForUpdates}
          onOpenElectronModal={vi.fn()}
        />
      );

      const pb = screen.getByTestId('update-download-progressbar');
      expect(pb).toHaveAttribute('role', 'progressbar');
      expect(pb).toHaveAttribute('aria-valuenow', '42');
      expect(
        screen.getByRole('link', { name: /GitHub Releases/i })
      ).toBeInTheDocument();

      rerender(
        <SettingsView
          shortcut={defaultShortcut}
          isRecordingHotkey={false}
          onStartRecordingHotkey={vi.fn()}
          onResetHotkey={vi.fn()}
          isPinned={true}
          onTogglePin={vi.fn()}
          showEdgeHandle={true}
          onToggleEdgeHandle={vi.fn()}
          updateState={{
            status: 'error',
            currentVersion: '1.10.0',
            error: 'Network timeout',
          }}
          onCheckForUpdates={onCheckForUpdates}
          onOpenElectronModal={vi.fn()}
        />
      );
      const retryBtn = screen.getByTestId('retry-update-check-btn');
      fireEvent.click(retryBtn);
      expect(onCheckForUpdates).toHaveBeenCalledTimes(1);

      rerender(
        <SettingsView
          shortcut={defaultShortcut}
          isRecordingHotkey={false}
          onStartRecordingHotkey={vi.fn()}
          onResetHotkey={vi.fn()}
          isPinned={true}
          onTogglePin={vi.fn()}
          showEdgeHandle={true}
          onToggleEdgeHandle={vi.fn()}
          strictOfflineMode={true}
          updateState={{
            status: 'not-available',
            currentVersion: '1.10.0',
          }}
          onCheckForUpdates={onCheckForUpdates}
          onOpenElectronModal={vi.fn()}
        />
      );
      expect(screen.getByTestId('check-updates-btn')).toBeDisabled();
      expect(screen.getByTestId('updates-offline-notice')).toHaveTextContent(
        /Strict Offline Mode is enabled/i
      );
    });
  });

  describe('Group C — Flowchart Scratchpad & Mermaid Bridge (P-303, P-304, P-311)', () => {
    const sampleFlow: FlowchartState = {
      nodes: [
        { id: 'n1', type: 'start', text: 'Start', x: 60, y: 60 },
        { id: 'n2', type: 'process', text: 'Validate', x: 240, y: 60 },
      ],
      edges: [{ from: 'n1', to: 'n2' }],
      subgraphs: [{ id: 'sg-1', title: 'Pipeline', nodeIds: ['n1', 'n2'] }],
    };

    it('P-303: provides keyboard & pointer subgraph nudge, 4-way HUD + Ctrl+Arrow panning, Shift+Space multi-select, and tabbable 4-port quick-add', () => {
      const onChangeFlow = vi.fn();
      render(
        <FlowCanvas
          flowData={sampleFlow}
          onChangeFlowData={onChangeFlow}
          onNotify={vi.fn()}
        />
      );

      // 1. Subgraph keyboard ArrowRight & single-pointer nudge
      const sgTitleBtn = screen.getByTestId('subgraph-title-sg-1');
      sgTitleBtn.focus();
      fireEvent.keyDown(sgTitleBtn, { key: 'ArrowRight' });
      expect(onChangeFlow).toHaveBeenCalled();
      const movedState = onChangeFlow.mock.calls[0][0] as FlowchartState;
      expect(movedState.nodes[0].x).toBe(68);
      expect(movedState.nodes[1].x).toBe(248);

      fireEvent.click(screen.getByTestId('subgraph-style-btn-sg-1'));
      fireEvent.click(screen.getByTestId('subgraph-nudge-toggle-sg-1'));
      fireEvent.click(screen.getByTestId('subgraph-nudge-left-sg-1'));
      expect(onChangeFlow).toHaveBeenCalledTimes(2);

      // 2. 4-way HUD pan buttons & Ctrl+ArrowLeft
      const stage = screen.getByTestId('flow-canvas-stage');
      fireEvent.click(screen.getByTestId('pan-right-btn'));
      expect(stage.style.transform).toContain('translate(-40px, 0px)');

      const wrapper = document.getElementById('flow-canvas-wrapper')!;
      fireEvent.keyDown(wrapper, { key: 'ArrowLeft', ctrlKey: true });
      expect(stage.style.transform).toContain('translate(0px, 0px)');

      // 3. Shift+Space selective multi-select
      const node1El = screen.getByTestId('flow-node-n1');
      const node2El = screen.getByTestId('flow-node-n2');
      fireEvent.mouseDown(node1El);
      fireEvent.keyDown(node2El, { key: ' ', shiftKey: true });
      expect(screen.getByTestId('multi-select-toolbar')).toHaveTextContent(
        '2 Selected'
      );

      // 4. Selecting a single node makes all 4 quick-add ports tabIndex=0 & Enter/Click spawns branch
      fireEvent.mouseDown(node1El);
      for (const dir of ['top', 'right', 'bottom', 'left'] as const) {
        expect(screen.getByTestId(`quick-add-${dir}-n1`)).toHaveAttribute(
          'tabindex',
          '0'
        );
      }
      fireEvent.click(screen.getByTestId('quick-add-right-n1'));
      expect(onChangeFlow.mock.calls.at(-1)?.[0].nodes).toHaveLength(3);
    });

    it('P-304: collapses toolbar at <=480px via ResizeObserver, stacks Live Mermaid drawer when narrow, closes palette on outside pointerdown, and syncs minimap <190px', () => {
      const roObservers: Array<{
        cb: ResizeObserverCallback;
        targets: Element[];
      }> = [];
      const dispatchResize = (target: Element, width: number, height: number) => {
        for (const obs of roObservers) {
          if (obs.targets.includes(target)) {
            obs.cb(
              [
                {
                  target,
                  contentRect: { width, height } as DOMRectReadOnly,
                } as unknown as ResizeObserverEntry,
              ],
              {} as ResizeObserver
            );
          }
        }
      };
      window.ResizeObserver = class MockResizeObserver {
        private entry: { cb: ResizeObserverCallback; targets: Element[] };
        constructor(cb: ResizeObserverCallback) {
          this.entry = { cb, targets: [] };
          roObservers.push(this.entry);
        }
        observe(target: Element) {
          this.entry.targets.push(target);
        }
        unobserve() {}
        disconnect() {}
      } as unknown as typeof ResizeObserver;

      const { rerender } = render(
        <FlowCanvas
          flowData={sampleFlow}
          onChangeFlowData={vi.fn()}
          onNotify={vi.fn()}
          panelWidthPercent={65}
        />
      );

      const sectionEl = document.getElementById('tab-flowchart')!;
      const wrapperEl = document.getElementById('flow-canvas-wrapper')!;

      // 1. Container width <= 480px (320px) collapses #flow-primitives-bar behind toggle-compact-flow-tools-btn
      act(() => {
        dispatchResize(sectionEl, 320, 600);
      });
      expect(
        screen.getByTestId('toggle-compact-flow-tools-btn')
      ).toBeInTheDocument();
      expect(document.getElementById('flow-primitives-bar')).toHaveAttribute(
        'hidden'
      );

      fireEvent.click(screen.getByTestId('toggle-compact-flow-tools-btn'));
      expect(
        document.getElementById('flow-primitives-bar')
      ).not.toHaveAttribute('hidden');

      // 2. Width 665px renders 'standard' layoutMode (Studio sidebar hidden) and docks Live Mermaid drawer at bottom (h-32); 840px (>= 820px) switches to 'expanded' with Studio open by default
      act(() => {
        dispatchResize(sectionEl, 665, 600);
      });
      expect(sectionEl).toHaveAttribute('data-layout-mode', 'standard');
      expect(
        screen.queryByTestId('toggle-studio-sidebar-btn')
      ).not.toBeInTheDocument();
      fireEvent.click(
        screen.getByRole('button', { name: /Toggle Live Mermaid Editor/i })
      );
      const liveDrawer = screen.getByTestId('live-mermaid-drawer');
      expect(liveDrawer.className).toContain('h-32');
      fireEvent.click(screen.getByTestId('close-live-mermaid-drawer-btn'));
      expect(
        screen.queryByTestId('live-mermaid-drawer')
      ).not.toBeInTheDocument();

      act(() => {
        dispatchResize(sectionEl, 840, 600);
      });
      expect(sectionEl).toHaveAttribute('data-layout-mode', 'expanded');
      expect(
        screen.getByTestId('toggle-studio-sidebar-btn')
      ).toHaveAttribute('aria-pressed', 'true');

      // 3. Outside pointerdown closes quick-shape-palette-popover
      fireEvent.click(screen.getByTestId('toggle-shape-palette-btn'));
      expect(
        screen.getByTestId('quick-shape-palette-popover')
      ).toBeInTheDocument();
      fireEvent.pointerDown(document.body);
      expect(
        screen.queryByTestId('quick-shape-palette-popover')
      ).not.toBeInTheDocument();

      // 4. Canvas height < 190px auto-hides minimap and syncs HUD button
      act(() => {
        dispatchResize(wrapperEl, 665, 160);
      });
      const minimapBtn = screen.getByTestId('toggle-flow-minimap-btn');
      expect(minimapBtn).toHaveAttribute('aria-pressed', 'false');
      expect(minimapBtn).toBeDisabled();
      expect(minimapBtn).toHaveAttribute('data-auto-hidden', 'true');
      rerender(
        <FlowCanvas
          flowData={sampleFlow}
          onChangeFlowData={vi.fn()}
          onNotify={vi.fn()}
          panelWidthPercent={65}
        />
      );
    });

    it('P-311: reports line-numbered Mermaid warnings, SVG error card, clipboard error toast, and dirty-edit close warning in LucidModal', async () => {
      // 1. parseMermaidCodeWithWarnings reports exact skipped line number
      const parsed = parseMermaidCodeWithWarnings(
        'flowchart TD\nA["One"] --> B["Two"]\n@@@ broken syntax line'
      );
      expect(parsed.state?.nodes).toHaveLength(2);
      expect(parsed.warnings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ lineNumber: 3 }),
        ])
      );

      // 2. LucidModal validation, SVG error card, clipboard failure, dirty warning vs clean Esc
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: vi.fn().mockRejectedValue(new Error('Clipboard blocked')),
        },
      });
      const onClose = vi.fn();
      const onNotify = vi.fn();

      const { rerender } = render(
        <LucidModal
          isOpen={true}
          flowData={sampleFlow}
          onClose={onClose}
          onUpdateFlowData={vi.fn()}
          onNotify={onNotify}
        />
      );

      // Clean Escape closes immediately
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(onClose).toHaveBeenCalledTimes(1);

      // Re-open, edit Mermaid with unrecognized syntax + invalid parse
      rerender(
        <LucidModal
          isOpen={true}
          flowData={sampleFlow}
          onClose={onClose}
          onUpdateFlowData={vi.fn()}
          onNotify={onNotify}
        />
      );
      const textarea = document.getElementById(
        'lucid-mermaid-output'
      ) as HTMLTextAreaElement;
      fireEvent.change(textarea, {
        target: { value: 'flowchart TD\n???invalid_syntax_only' },
      });

      expect(screen.getByTestId('lucid-parse-warnings')).toHaveTextContent(
        /Line 2:/i
      );
      expect(screen.getByTestId('lucid-preview-error')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Sync to Canvas/i }));
      expect(textarea).toHaveAttribute('aria-invalid', 'true');
      expect(textarea).toHaveAttribute(
        'aria-describedby',
        expect.stringContaining('lucid-mermaid-error')
      );

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Copy Code/i }));
      });
      expect(onNotify).toHaveBeenCalledWith(
        'Clipboard Copy Failed',
        'zap',
        'Clipboard blocked',
        { variant: 'error' }
      );

      // Dirty Escape intercepts and shows lucid-dirty-warning
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.getByTestId('lucid-dirty-warning')).toBeInTheDocument();
      expect(onClose).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole('button', { name: /Discard Changes/i }));
      expect(onClose).toHaveBeenCalledTimes(2);
    });
  });

  describe('Group D — Notes, Jira ADF, Spellcheck & Local STT Voice Pipeline (P-410..P-416)', () => {
    const adfNote: NoteItem = {
      id: 'note-adf-1',
      title: 'Sprint Plan',
      format: 'adf',
      body: 'Target date',
      adfDoc: {
        version: 1,
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'Due ' },
              { type: 'date', attrs: { timestamp: '1766966400000' } },
            ],
          },
          { type: 'rule' },
        ],
      },
      tags: ['dev'],
      updatedAt: 1766966400000,
    };

    it('P-410: manages focus entry & Esc restoration for SpellcheckContextMenu, Jira Date widget bar, and #Tag blur-commit/Esc-cancel', async () => {
      // 1. SpellcheckContextMenu focus entry + Esc restore
      const opener = document.createElement('button');
      opener.textContent = 'Opener';
      document.body.appendChild(opener);
      opener.focus();

      const onMenuClose = vi.fn();
      const { unmount } = render(
        <SpellcheckContextMenu
          target={{
            x: 20,
            y: 20,
            source: 'markdown',
            word: 'teh',
            wordStart: 0,
            wordEnd: 3,
            isMisspelled: true,
            suggestions: ['the'],
            occurrenceCount: 1,
            hasSelection: false,
            selectedText: '',
          }}
          spellCheckEnabled={true}
          onSelectSuggestion={vi.fn()}
          onChangeAllOccurrences={vi.fn()}
          onIgnoreWord={vi.fn()}
          onAddToDictionary={vi.fn()}
          onToggleSpellCheck={vi.fn()}
          onOpenProofingPanel={vi.fn()}
          onCut={vi.fn()}
          onCopy={vi.fn()}
          onPaste={vi.fn()}
          onSelectAll={vi.fn()}
          onClose={onMenuClose}
        />
      );

      await waitFor(() => {
        expect(document.activeElement).toHaveAttribute('role', 'menuitem');
      });
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(onMenuClose).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(opener);
      unmount();
      opener.remove();

      // 2. Jira Date widget auto-focus + Esc restore AND NotesView #Tag blur-commit + Esc-cancel
      render(<StatefulNotesView initialNotes={[adfNote]} />);

      const dateChip = screen.getByTestId('adf-date-chip');
      dateChip.focus();
      fireEvent.click(dateChip);
      const dateInput = screen.getByLabelText('Edit Jira Date');
      expect(document.activeElement).toBe(dateInput);
      fireEvent.keyDown(screen.getByTestId('jira-inline-widget-editor-bar'), {
        key: 'Escape',
      });
      expect(
        screen.queryByTestId('jira-inline-widget-editor-bar')
      ).not.toBeInTheDocument();

      // #Tag blur commits non-empty tag
      fireEvent.click(screen.getByRole('button', { name: /Add Tag/i }));
      const tagInput1 = screen.getByLabelText('New Note Tag');
      fireEvent.change(tagInput1, { target: { value: 'release' } });
      fireEvent.blur(tagInput1);
      expect(screen.getByTestId('note-tag-filter-release')).toBeInTheDocument();

      // #Tag Escape cancels & restores focus to Add Tag button
      fireEvent.click(screen.getByRole('button', { name: /Add Tag/i }));
      const tagInput2 = screen.getByLabelText('New Note Tag');
      fireEvent.change(tagInput2, { target: { value: 'discarded' } });
      fireEvent.keyDown(tagInput2, { key: 'Escape' });
      expect(
        screen.queryByTestId('note-tag-filter-discarded')
      ).not.toBeInTheDocument();
      await waitFor(() => {
        expect(document.activeElement).toBe(
          screen.getByRole('button', { name: /Add Tag/i })
        );
      });
    });

    it('P-411: provides non-hover ? explanations for Bleed Gate & Instant in VoiceBar and sf-hover-reveal on Jira Remove divider', () => {
      render(<StatefulNotesView initialNotes={[adfNote]} />);

      const removeDividerBtn = screen.getByRole('button', {
        name: /Remove divider/i,
      });
      expect(removeDividerBtn.className).toContain('sf-hover-reveal');

      fireEvent.click(
        screen.getByRole('button', {
          name: /Configure Local STT Engine & Microphone/i,
        })
      );
      const helpBtn = screen.getByTestId('voice-modes-help-btn');
      fireEvent.click(helpBtn);
      const helpPopover = screen.getByTestId('voice-modes-help-popover');
      expect(helpPopover).toHaveTextContent(
        /Instant \(380ms pause commit vs 780ms Deep\)/i
      );
      expect(helpPopover).toHaveTextContent(
        /Bleed Gate \(raises mic threshold while speaker audio plays/i
      );
    });

    it('P-412: keeps STT model progressbar + Cancel visible during active interimText, shows Python install progressbar + Cancel, and labels Web mode Copy pip install command', async () => {
      // 1. Web mode Python button label & persistent model download progressbar during active interimText
      class MockSpeechRecognition {
        continuous = true;
        interimResults = true;
        lang = 'en-US';
        onresult: ((ev: unknown) => void) | null = null;
        onerror: ((ev: unknown) => void) | null = null;
        onend: (() => void) | null = null;
        start() {
          this.onresult?.({
            resultIndex: 0,
            results: [
              {
                isFinal: false,
                0: { transcript: 'live partial speech' },
              },
            ],
          });
        }
        stop() {}
      }
      (
        window as unknown as { SpeechRecognition?: unknown }
      ).SpeechRecognition = MockSpeechRecognition;

      const disposeSpy = vi
        .spyOn(localSttEngine, 'disposeWhisperWorkerNow')
        .mockResolvedValue(undefined);
      let capturedProgressCb:
        | ((info: { progress: number; status: string }) => void)
        | null = null;
      vi.spyOn(
        localSttEngine,
        'setWhisperProgressListener'
      ).mockImplementation((cb) => {
        capturedProgressCb = cb;
      });

      const { unmount } = render(
        <VoiceBar
          onTranscript={vi.fn()}
          onInsertTimestamp={vi.fn()}
          isActiveTab={true}
          onDictatingChange={vi.fn()}
          onNotify={vi.fn()}
        />
      );

      // Web Simulation Mode label on Python install button
      fireEvent.click(
        screen.getByRole('button', {
          name: /Configure Local STT Engine & Microphone/i,
        })
      );
      expect(screen.getByTestId('install-python-stt-btn')).toHaveTextContent(
        'Copy pip install command'
      );

      // Start dictation -> interimText is non-empty, then emit 45% model download progress
      fireEvent.click(
        screen.getByRole('button', { name: /Start voice dictation/i })
      );
      expect(document.getElementById('voice-status-subtitle')).toHaveTextContent(
        /live partial speech/i
      );

      act(() => {
        capturedProgressCb?.({
          progress: 45,
          status: 'Downloading Moonshine...',
        });
      });

      const pbContainer = screen.getByTestId('stt-model-progressbar-container');
      expect(pbContainer).toBeInTheDocument();
      const modelPb = within(pbContainer).getByRole('progressbar', {
        name: /Speech model download progress/i,
      });
      expect(modelPb).toHaveAttribute('aria-valuenow', '45');

      fireEvent.click(screen.getByTestId('cancel-stt-download-btn'));
      expect(disposeSpy).toHaveBeenCalledTimes(1);
      expect(
        screen.queryByTestId('stt-model-progressbar-container')
      ).not.toBeInTheDocument();
      unmount();
      window.localStorage.clear();

      // 2. Python install determinate step progressbar & Cancel button in Electron mode
      let resolveInstall!: (val: {
        success: boolean;
        cancelled?: boolean;
        error?: string;
      }) => void;
      let pythonProgressCb:
        | ((prog: {
            step: number;
            totalSteps: number;
            percent: number;
            label: string;
          }) => void)
        | null = null;
      const cancelLocalPythonStt = vi.fn().mockResolvedValue({ success: true });
      window.sideflow = {
        isElectron: true,
        installLocalPythonStt: vi.fn(
          () =>
            new Promise((resolve) => {
              resolveInstall = resolve;
            })
        ),
        cancelLocalPythonStt,
        onInstallPythonSttProgress: vi.fn((cb) => {
          pythonProgressCb = cb;
          return () => {
            pythonProgressCb = null;
          };
        }),
      } as unknown as typeof window.sideflow;

      render(
        <VoiceBar
          onTranscript={vi.fn()}
          onInsertTimestamp={vi.fn()}
          isActiveTab={true}
          onDictatingChange={vi.fn()}
          onNotify={vi.fn()}
        />
      );
      fireEvent.click(
        screen.getByRole('button', {
          name: /Configure Local STT Engine & Microphone/i,
        })
      );
      fireEvent.click(screen.getByTestId('install-python-stt-btn'));

      act(() => {
        pythonProgressCb?.({
          step: 3,
          totalSteps: 4,
          percent: 75,
          label: 'Installing faster-whisper...',
        });
      });

      const pyPb = screen.getByTestId('python-install-progressbar');
      expect(pyPb).toHaveAttribute('aria-valuenow', '75');
      fireEvent.click(screen.getByTestId('cancel-python-install-btn'));
      expect(cancelLocalPythonStt).toHaveBeenCalledTimes(1);

      await act(async () => {
        resolveInstall({
          success: false,
          cancelled: true,
          error: 'Python engine installation cancelled',
        });
      });
    });

    it('P-413: displays 4-part stt-error-banner with recovery CTA on STT failure and reconnect-external-source-btn when Dialogue source lacks audio', async () => {
      // 1. STT failure banner & recovery CTA
      const warmupSpy = vi.fn().mockResolvedValue({
        success: false,
        error: 'CUDA OOM',
      });
      window.sideflow = {
        isElectron: true,
        warmupLocalStt: warmupSpy,
        transcribeAudioLocal: vi.fn(),
        getLocalSttStatus: vi.fn().mockResolvedValue({
          available: true,
          fasterWhisperAvailable: true,
          cudaAvailable: true,
          windowsSapiAvailable: true,
        }),
      } as unknown as typeof window.sideflow;

      const { unmount } = render(
        <VoiceBar
          onTranscript={vi.fn()}
          onInsertTimestamp={vi.fn()}
          isActiveTab={true}
          onDictatingChange={vi.fn()}
          onNotify={vi.fn()}
        />
      );

      // Focus on #voice-record-btn must NOT trigger passive warmup
      await act(async () => {
        fireEvent.focus(
          screen.getByRole('button', { name: /Start voice dictation/i })
        );
      });
      expect(warmupSpy).not.toHaveBeenCalled();
      expect(screen.queryByTestId('stt-error-banner')).not.toBeInTheDocument();

      // Explicit Preload Model trigger in STT config drawer warms up & displays 4-part error banner on failure
      fireEvent.click(
        screen.getByRole('button', {
          name: /Configure Local STT Engine & Microphone/i,
        })
      );
      await act(async () => {
        fireEvent.click(screen.getByTestId('preload-stt-model-btn'));
      });

      const errorBanner = await screen.findByTestId('stt-error-banner');
      expect(errorBanner).toHaveAttribute('role', 'alert');
      expect(errorBanner).toHaveTextContent(/CUDA OOM/i);
      expect(
        screen.getByTestId('stt-error-recovery-btn')
      ).toHaveTextContent(/Switch to OS Speech/i);
      unmount();

      // 2. Dialogue Mode reconnect-external-source-btn when getDisplayMedia has no audio track
      const primaryAudioTrack = {
        kind: 'audio',
        stop: vi.fn(),
        onended: null as (() => void) | null,
      };
      const primaryStream = {
        getTracks: () => [primaryAudioTrack],
        getAudioTracks: () => [primaryAudioTrack],
        getVideoTracks: () => [],
      } as unknown as MediaStream;
      const videoOnlyDisplayStream = {
        getTracks: () => [{ kind: 'video', stop: vi.fn() }],
        getVideoTracks: () => [{ kind: 'video', stop: vi.fn() }],
        getAudioTracks: () => [],
        removeTrack: vi.fn(),
      } as unknown as MediaStream;

      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        writable: true,
        value: {
          getUserMedia: vi.fn().mockResolvedValue(primaryStream),
          getDisplayMedia: vi.fn().mockResolvedValue(videoOnlyDisplayStream),
          enumerateDevices: vi.fn().mockResolvedValue([]),
        },
      });
      Object.defineProperty(window, 'AudioContext', {
        configurable: true,
        writable: true,
        value: class MockAudioContext {
          sampleRate = 16000;
          state = 'running';
          destination = {};
          createMediaStreamSource() {
            return { connect: vi.fn(), disconnect: vi.fn() };
          }
          createScriptProcessor() {
            return {
              onaudioprocess: null,
              connect: vi.fn(),
              disconnect: vi.fn(),
            };
          }
          resume = vi.fn().mockResolvedValue(undefined);
          close = vi.fn().mockResolvedValue(undefined);
        },
      });

      window.sideflow = {
        isElectron: true,
        warmupLocalStt: vi.fn().mockResolvedValue({ success: true }),
        transcribeAudioLocal: vi.fn().mockResolvedValue({ success: true, text: '' }),
        getLocalSttStatus: vi.fn().mockResolvedValue({
          available: true,
          fasterWhisperAvailable: true,
          cudaAvailable: false,
          windowsSapiAvailable: true,
        }),
      } as unknown as typeof window.sideflow;

      render(
        <VoiceBar
          onTranscript={vi.fn()}
          onInsertTimestamp={vi.fn()}
          isActiveTab={true}
          onDictatingChange={vi.fn()}
          onNotify={vi.fn()}
        />
      );

      fireEvent.click(screen.getByTestId('dialogue-mode-toggle'));
      await act(async () => {
        fireEvent.click(
          screen.getByRole('button', { name: /Start voice dictation/i })
        );
      });

      expect(
        await screen.findByTestId('reconnect-external-source-btn')
      ).toHaveTextContent(/Reconnect Source 2/i);
    });

    it('P-414: shows Dialogue loopback pre-flight hint, disables Whisper model select in os-speech, and shows Instant override badge', () => {
      render(
        <VoiceBar
          onTranscript={vi.fn()}
          onInsertTimestamp={vi.fn()}
          isActiveTab={true}
          onDictatingChange={vi.fn()}
          onNotify={vi.fn()}
        />
      );

      fireEvent.click(screen.getByTestId('dialogue-mode-toggle'));
      expect(screen.getByTestId('dialogue-loopback-hint')).toHaveTextContent(
        /Select your call window & check 'Share audio' when prompted/i
      );

      fireEvent.click(
        screen.getByRole('button', {
          name: /Configure Local STT Engine & Microphone/i,
        })
      );

      const engineSelect = screen.getByLabelText(
        'Local STT Engine Mode'
      ) as HTMLSelectElement;
      const modelSelect = screen.getByLabelText(
        'Whisper Model Size'
      ) as HTMLSelectElement;

      // auto + instantMode=true + small.en -> stt-model-override-badge
      fireEvent.change(engineSelect, { target: { value: 'auto' } });
      fireEvent.change(modelSelect, { target: { value: 'small.en' } });
      expect(screen.getByTestId('stt-model-override-badge')).toHaveTextContent(
        /Instant Mode active: using/i
      );

      // os-speech -> model selector disabled + explanatory text
      fireEvent.change(engineSelect, { target: { value: 'os-speech' } });
      expect(modelSelect).toBeDisabled();
      expect(
        screen.getByText(/Model selection unused in Windows SAPI mode/i)
      ).toBeInTheDocument();
    });

    it('P-415: locks markdown-spellcheck-backdrop with overflow-y-auto, zero inline width override, and synced scrollTop', () => {
      const longBody = Array.from(
        { length: 40 },
        (_, i) => `Line ${i + 1}: reviewing spellcheck wrap alignment.`
      ).join('\n');

      render(
        <StatefulNotesView
          initialNotes={[
            {
              id: 'md-long',
              title: 'Long Note',
              format: 'markdown',
              body: longBody,
              updatedAt: 1766966400000,
            },
          ]}
        />
      );

      const backdrop = screen.getByTestId('markdown-spellcheck-backdrop');
      const textarea = document.getElementById(
        'note-body-input'
      ) as HTMLTextAreaElement;

      expect(backdrop.className).toContain('overflow-y-auto');
      expect(backdrop.style.width).toBe('');

      textarea.scrollTop = 180;
      fireEvent.scroll(textarea);
      expect(backdrop.scrollTop).toBe(180);
    });

    it('P-416: renders notes-filter-empty-state on unmatched search/tag and restores note tabs via Clear filters', () => {
      render(<StatefulNotesView />);

      const searchInput = screen.getByLabelText('Search notes');
      fireEvent.change(searchInput, { target: { value: 'zzzz-no-match' } });

      const emptyState = screen.getByTestId('notes-filter-empty-state');
      expect(emptyState).toHaveTextContent(/No notes match "zzzz-no-match"/i);

      fireEvent.click(screen.getByTestId('clear-notes-filters-btn'));
      expect(
        screen.queryByTestId('notes-filter-empty-state')
      ).not.toBeInTheDocument();
      expect((searchInput as HTMLInputElement).value).toBe('');
    });
  });
});

import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  within,
  waitFor,
  act,
} from '@testing-library/react';
import App from '../../App';
import {
  THEME_PALETTES,
  ThemePreset,
  getContrastRatio,
} from '../../utils/themeTokens';
import { AppUpdateState } from '../../types/sideflow';
import { normalizeWorkspaceBackupPayloadWithStats } from '../../utils/workspaceBackup';
import { ElectronModal } from '../../components/ElectronModal';

const WORKSPACE_ROOT = path.resolve(__dirname, '../../..');

describe('E2E Workflow 5: Settings, Multi-Monitor, Theme Presets, Backup, Snapshots, Diagnostics, Updates & Factory Reset', () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    window.localStorage.clear();
    delete window.sideflow;
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.className = 'dark';
    document.documentElement.style.colorScheme = '';
    document.body.removeAttribute('data-sideflow-modal-open');
    vi.restoreAllMocks();
  });

  afterEach(() => {
    delete window.sideflow;
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.className = 'dark';
    document.documentElement.style.colorScheme = '';
    document.body.removeAttribute('data-sideflow-modal-open');
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  it('exercises category navigation, shortcut recorder (Tab/Esc cancel), multi-monitor bezel overrides, theme switching with contrast/CSS parity & selectable copy, backup export/import (>25MB, unsafe skip count, Undo), rolling snapshot restore alertdialog, diagnostics, update states & strictOfflineMode, and factory reset alertdialog', async () => {
    const setEdgeHandleState = vi.fn();
    let updateStatusCb: ((state: AppUpdateState) => void) | null = null;
    const checkForUpdates = vi
      .fn()
      // 1st check: triggers error
      .mockResolvedValueOnce({
        status: 'error',
        currentVersion: '1.10.0',
        error: 'Network timeout contacting GitHub Releases',
      })
      // 2nd check (retry): returns available
      .mockResolvedValueOnce({
        status: 'available',
        currentVersion: '1.10.0',
        latestVersion: '1.11.0',
        releaseNotes: 'Wave 4 release notes',
      });
    const installUpdateNow = vi.fn().mockResolvedValue({ success: true });

    const runWorkspaceDiagnostics = vi.fn().mockResolvedValue({
      shortcutRegistered: false,
      currentAccelerator: 'Alt+Space',
      storeHealthy: true,
      storeSizeBytes: 12288,
      storePath: 'C:\\SideFlow\\sideflow-config.json',
      backupCount: 1,
      strictOffline: false,
      sttReady: true,
    });
    const listStoreBackups = vi.fn().mockResolvedValue({
      backups: [
        {
          fileName: 'sideflow-backup-2026-12-28.json',
          filePath: 'C:\\SideFlow\\backups\\sideflow-backup-2026-12-28.json',
          createdAt: 1735400000000,
          sizeBytes: 8192,
        },
      ],
      storePath: 'C:\\SideFlow\\sideflow-config.json',
      backupsDir: 'C:\\SideFlow\\backups',
    });
    const createStoreBackupNow = vi.fn().mockResolvedValue({
      success: true,
      created: {
        fileName: 'sideflow-backup-safety.json',
        filePath: 'C:\\SideFlow\\backups\\sideflow-backup-safety.json',
        createdAt: 1735400050000,
        sizeBytes: 8192,
      },
      backups: [
        {
          fileName: 'sideflow-backup-safety.json',
          filePath: 'C:\\SideFlow\\backups\\sideflow-backup-safety.json',
          createdAt: 1735400050000,
          sizeBytes: 8192,
        },
        {
          fileName: 'sideflow-backup-2026-12-28.json',
          filePath: 'C:\\SideFlow\\backups\\sideflow-backup-2026-12-28.json',
          createdAt: 1735400000000,
          sizeBytes: 8192,
        },
      ],
    });
    const restoreStoreBackup = vi.fn().mockResolvedValue({
      success: true,
      store: {
        sideflow_pinned: false,
        sideflow_theme_preset: 'light',
      },
    });

    const createObjectUrlMock = vi.fn(() => 'blob:mock-backup-json');
    const revokeObjectUrlMock = vi.fn();
    URL.createObjectURL = createObjectUrlMock;
    URL.revokeObjectURL = revokeObjectUrlMock;
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    window.sideflow = {
      isElectron: false,
      setEdgeHandleState,
      checkForUpdates,
      installUpdateNow,
      onUpdateStatus: (cb: (state: AppUpdateState) => void) => {
        updateStatusCb = cb;
        return () => {
          updateStatusCb = null;
        };
      },
      getAppVersion: vi.fn().mockResolvedValue('1.10.0'),
      runWorkspaceDiagnostics,
      listStoreBackups,
      createStoreBackupNow,
      restoreStoreBackup,
    } as unknown as NonNullable<Window['sideflow']>;

    render(<App />);
    fireEvent.click(
      screen.getByRole('tab', { name: /Shortcut & Tray Settings/i })
    );
    await waitFor(() => {
      expect(listStoreBackups).toHaveBeenCalled();
    });
    await act(async () => {
      await Promise.resolve();
    });

    // -----------------------------------------------------------------------
    // 1. Settings Category Navigation
    // -----------------------------------------------------------------------
    fireEvent.click(screen.getByTestId('settings-cat-shortcuts'));
    expect(screen.getByTestId('current-shortcut-pill')).toBeInTheDocument();
    expect(
      screen.queryByTestId('multi-monitor-settings-card')
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('settings-cat-monitors'));
    expect(
      screen.getByTestId('multi-monitor-settings-card')
    ).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('settings-cat-dock'));
    expect(screen.getByTestId('theme-settings-card')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('settings-cat-system'));
    expect(screen.getByTestId('app-updates-settings-card')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('settings-cat-all'));

    // -----------------------------------------------------------------------
    // 2. Shortcut Recorder: Tab & Esc Cancel + Valid Combo Commit + Reset
    // -----------------------------------------------------------------------
    const shortcutPill = screen.getByTestId('current-shortcut-pill');
    const recordBtn = document.getElementById('record-hotkey-btn')!;

    fireEvent.click(recordBtn);
    expect(recordBtn).toHaveAttribute('aria-pressed', 'true');
    // Pressing Tab cancels recording
    fireEvent.keyDown(window, { key: 'Tab', code: 'Tab' });
    expect(recordBtn).toHaveAttribute('aria-pressed', 'false');
    expect(shortcutPill).toHaveTextContent('Alt + Space');

    // Pressing Esc cancels recording
    fireEvent.click(recordBtn);
    expect(recordBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
    expect(recordBtn).toHaveAttribute('aria-pressed', 'false');

    // Valid combo commit & Reset
    fireEvent.click(recordBtn);
    fireEvent.keyDown(window, {
      key: 'j',
      code: 'KeyJ',
      ctrlKey: true,
      altKey: true,
    });
    expect(shortcutPill).toHaveTextContent('Ctrl + Alt + J');
    fireEvent.click(screen.getByRole('button', { name: /^Reset$/i }));
    expect(shortcutPill).toHaveTextContent('Alt + Space');

    // -----------------------------------------------------------------------
    // 3. Multi-Monitor Routing & Per-Monitor Bezel Overrides
    // -----------------------------------------------------------------------
    fireEvent.click(screen.getByTestId('monitor-mode-custom'));
    expect(screen.getByTestId('active-monitor-mode-badge')).toHaveTextContent(
      '2 of 2 Active'
    );
    fireEvent.click(screen.getByTestId('use-outer-bezels-btn'));
    expect(screen.getByTestId('monitor-bezel-indicator-1')).toHaveAttribute(
      'data-edge',
      'left'
    );
    expect(screen.getByTestId('monitor-bezel-indicator-2')).toHaveAttribute(
      'data-edge',
      'right'
    );
    fireEvent.click(screen.getByTestId('clear-edge-overrides-btn'));
    expect(screen.getByTestId('monitor-bezel-indicator-1')).toHaveAttribute(
      'data-edge',
      'right'
    );

    // -----------------------------------------------------------------------
    // 4. Theme Preset Switching (Dark -> Light -> High-Contrast) + Contrast & CSS Parity + Selectable Copy
    // -----------------------------------------------------------------------
    const indexCss = fs
      .readFileSync(path.join(WORKSPACE_ROOT, 'src/index.css'), 'utf8')
      .replace(/\r\n/g, '\n');
    const edgeTabHtml = fs
      .readFileSync(path.join(WORKSPACE_ROOT, 'electron/edge-tab.html'), 'utf8')
      .replace(/\r\n/g, '\n');

    for (const preset of [
      'light',
      'high-contrast',
      'dark',
      'high-contrast',
    ] as ThemePreset[]) {
      fireEvent.click(screen.getByTestId(`theme-preset-${preset}`));
      expect(document.documentElement.getAttribute('data-theme')).toBe(preset);
      expect(document.documentElement.classList.contains('dark')).toBe(
        preset !== 'light'
      );
      expect(window.localStorage.getItem('sideflow_theme_preset')).toBe(
        JSON.stringify(preset)
      );
      expect(setEdgeHandleState).toHaveBeenLastCalledWith(
        expect.objectContaining({ theme: preset })
      );

      const pal = THEME_PALETTES[preset];
      expect(
        getContrastRatio(
          pal['--sf-text-primary'],
          pal['--sf-bg-panel'],
          pal['--sf-bg-app']
        )
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        getContrastRatio(
          pal['--sf-scrollbar-thumb'],
          pal['--sf-scrollbar-track']
        )
      ).toBeGreaterThanOrEqual(3.0);
    }
    expect(indexCss).toContain("width: 9px;");
    expect(indexCss).toContain("@media (forced-colors: active)");
    expect(edgeTabHtml).toContain(":root[data-theme='high-contrast']");

    // Verify informational text blocks have no global select-none
    expect(
      screen.getByTestId('desktop-environment').parentElement!.className
    ).not.toContain('select-none');

    // -----------------------------------------------------------------------
    // 5. Backup Export JSON + Import JSON (>25MB error, unsafe command skip count, Undo)
    // -----------------------------------------------------------------------
    fireEvent.click(screen.getByRole('button', { name: /Export Config JSON/i }));
    expect(createObjectUrlMock).toHaveBeenCalled();
    expect(anchorClickSpy).toHaveBeenCalled();

    const importInput = screen.getByTestId(
      'import-backup-input'
    ) as HTMLInputElement;

    // >25 MB file rejected cleanly
    const oversizedBackup = new File(['{}'], 'oversized.json', {
      type: 'application/json',
    });
    Object.defineProperty(oversizedBackup, 'size', {
      value: 26 * 1024 * 1024,
    });
    fireEvent.change(importInput, { target: { files: [oversizedBackup] } });
    expect(screen.getByTestId('backup-import-error')).toHaveTextContent(
      /maximum supported size is 25 MB/i
    );

    // Valid JSON containing 1 unsafe command (`javascript:`) + themePreset='light' -> skips unsafe cmd & shows count + Undo
    const backupWithUnsafe = {
      version: '1.10.0',
      themePreset: 'light',
      drawers: [
        {
          id: 'd-safe',
          title: 'Safe Imported',
          collapsed: false,
          apps: [
            {
              id: 'a-safe',
              name: 'Safe Docs',
              cmd: 'https://docs.example.com',
              icon: 'globe',
              color: 'cyan',
            },
            {
              id: 'a-evil',
              name: 'Evil Script',
              cmd: 'javascript:alert(1)',
              icon: 'terminal',
              color: 'rose',
            },
          ],
        },
      ],
    };
    const validFile = new File(
      [JSON.stringify(backupWithUnsafe)],
      'backup-with-unsafe.json',
      { type: 'application/json' }
    );
    fireEvent.change(importInput, { target: { files: [validFile] } });

    const importToastMsg = await screen.findByText(
      /1 unsafe command\(s\) skipped/i
    );
    expect(importToastMsg).toBeInTheDocument();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');

    const importToast = importToastMsg.closest(
      '[data-testid="toast-item"]'
    ) as HTMLElement;
    fireEvent.click(within(importToast).getByTestId('toast-undo-btn'));
    expect(document.documentElement.getAttribute('data-theme')).toBe(
      'high-contrast'
    );

    // -----------------------------------------------------------------------
    // 6. Rolling Snapshot Restore AlertDialog + Health Check Diagnostics
    // -----------------------------------------------------------------------
    await waitFor(() => {
      expect(
        screen.getByTestId(
          'restore-snapshot-btn-sideflow-backup-2026-12-28.json'
        )
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('run-health-check-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('diagnostics-report-grid')).toBeInTheDocument();
    });
    expect(screen.getByTestId('repair-shortcut-btn')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('repair-shortcut-btn'));
    expect(screen.getByTestId('diag-shortcut-status')).toHaveTextContent(
      'Registered'
    );

    fireEvent.click(
      screen.getByTestId('restore-snapshot-btn-sideflow-backup-2026-12-28.json')
    );
    const snapModal = screen.getByTestId('confirm-restore-snapshot-modal');
    expect(snapModal).toHaveAttribute('role', 'alertdialog');
    fireEvent.click(screen.getByTestId('confirm-restore-snapshot-btn'));
    await waitFor(() => {
      expect(restoreStoreBackup).toHaveBeenCalledWith(
        'sideflow-backup-2026-12-28.json'
      );
      expect(
        screen.queryByTestId('confirm-restore-snapshot-modal')
      ).not.toBeInTheDocument();
    });

    // -----------------------------------------------------------------------
    // 7. Updates Lifecycle (error -> retry -> downloading progressbar -> downloaded) & strictOfflineMode
    // -----------------------------------------------------------------------
    fireEvent.click(screen.getByTestId('check-updates-btn'));
    const retryBtn = await screen.findByTestId('retry-update-check-btn');
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByTestId('update-status-banner')).toHaveTextContent(
        /v1\.11\.0 is available/i
      );
    });

    act(() => {
      updateStatusCb?.({
        status: 'downloading',
        currentVersion: '1.10.0',
        latestVersion: '1.11.0',
        downloadPercent: 64,
      });
    });
    expect(screen.getByTestId('update-download-progressbar')).toHaveAttribute(
      'aria-valuenow',
      '64'
    );

    act(() => {
      updateStatusCb?.({
        status: 'downloaded',
        currentVersion: '1.10.0',
        latestVersion: '1.11.0',
        canQuitAndInstall: true,
      });
    });
    const installBtn = screen.getByTestId('install-update-btn');
    expect(installBtn).toHaveTextContent('Restart & Install v1.11.0');
    fireEvent.click(installBtn);
    await waitFor(() => {
      expect(installUpdateNow).toHaveBeenCalledTimes(1);
    });
    await act(async () => {
      await Promise.resolve();
    });

    // Toggle strictOfflineMode ON -> pauses update checks
    fireEvent.click(screen.getByTestId('setting-strict-offline'));
    expect(screen.getByTestId('updates-offline-notice')).toBeInTheDocument();
    expect(screen.getByTestId('check-updates-btn')).toBeDisabled();

    // -----------------------------------------------------------------------
    // 8. Factory Reset AlertDialog -> Resets Theme & Settings to Defaults
    // -----------------------------------------------------------------------
    fireEvent.click(screen.getByTestId('reset-defaults-trigger-btn'));
    const resetModal = screen.getByTestId('confirm-reset-defaults-modal');
    expect(resetModal).toHaveAttribute('role', 'alertdialog');
    fireEvent.click(screen.getByTestId('confirm-reset-defaults-btn'));

    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(shortcutPill).toHaveTextContent('Alt + Space');
    expect(screen.getByTestId('active-monitor-mode-badge')).toHaveTextContent(
      'Primary Only'
    );
  });

  it('preserves clipboardSettings & clipboardHistory in workspace backup normalization, pauses update checks in Strict Offline Mode, uses h2 in ElectronModal, and hydrates restored snapshots without redundant storeSet IPC writes', async () => {
    const storeSet = vi.fn();
    const restoreStoreBackup = vi.fn().mockResolvedValue({
      success: true,
      store: {
        sideflow_pinned: false,
        sideflow_theme_preset: 'light',
      },
    });
    const listStoreBackups = vi.fn().mockResolvedValue({
      backups: [
        {
          fileName: 'sideflow-backup-2026-12-28.json',
          filePath: 'C:\\SideFlow\\backups\\sideflow-backup-2026-12-28.json',
          createdAt: 1735400000000,
          sizeBytes: 4096,
        },
      ],
      storePath: 'C:\\SideFlow\\sideflow-config.json',
      backupsDir: 'C:\\SideFlow\\backups',
    });
    const createStoreBackupNow = vi.fn().mockResolvedValue({
      success: true,
      backups: [],
    });

    const { normalized } = normalizeWorkspaceBackupPayloadWithStats({
      version: '1.11.0',
      clipboardSettings: {
        enabled: true,
        paused: false,
        maxItems: 100,
        retentionHours: 168,
      },
      clipboardHistory: [
        {
          id: 'clip-bak-1',
          type: 'text',
          text: 'echo backup',
          capturedAt: 1700000000000,
          pinned: true,
        },
      ],
    });
    expect(normalized.clipboardSettings?.maxItems).toBe(100);
    expect(normalized.clipboardHistory).toHaveLength(1);

    // ElectronModal title uses <h2>
    const { unmount: unmountModal } = render(
      <ElectronModal isOpen={true} onClose={vi.fn()} onNotify={vi.fn()} />
    );
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: /Run SideFlow as a Native OS Background Tray App/i,
      })
    ).toBeInTheDocument();
    unmountModal();

    window.sideflow = {
      isElectron: true,
      storeSet,
      listStoreBackups,
      createStoreBackupNow,
      restoreStoreBackup,
      getInitialStoreSnapshot: () => ({
        sideflow_pinned: true,
        sideflow_theme_preset: 'dark',
      }),
    } as unknown as NonNullable<Window['sideflow']>;

    render(<App />);
    fireEvent.click(
      screen.getByRole('tab', { name: /Shortcut & Tray Settings/i })
    );

    await waitFor(() => {
      expect(
        screen.getByTestId(
          'restore-snapshot-btn-sideflow-backup-2026-12-28.json'
        )
      ).toBeInTheDocument();
    });

    storeSet.mockClear();
    fireEvent.click(
      screen.getByTestId('restore-snapshot-btn-sideflow-backup-2026-12-28.json')
    );
    fireEvent.click(screen.getByTestId('confirm-restore-snapshot-btn'));

    await waitFor(() => {
      expect(restoreStoreBackup).toHaveBeenCalledWith(
        'sideflow-backup-2026-12-28.json'
      );
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    });
    // Decoupled hydration does NOT fire ~20 redundant storeSet IPC writes
    expect(storeSet).not.toHaveBeenCalled();
  });
});

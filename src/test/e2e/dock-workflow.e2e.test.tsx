import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  within,
  waitFor,
} from '@testing-library/react';
import App from '../../App';
import { DYNAMIC_ICON_CATALOG } from '../../components/DynamicIcon';

describe('E2E Workflow 2: Dock Drawers, Apps, Folder Sync, Docklets & Filters', () => {
  const originalClipboardDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'clipboard'
  );

  beforeEach(() => {
    window.localStorage.clear();
    delete window.sideflow;
    document.body.removeAttribute('data-sideflow-modal-open');
    vi.restoreAllMocks();
  });

  afterEach(() => {
    delete window.sideflow;
    document.body.removeAttribute('data-sideflow-modal-open');
    if (originalClipboardDescriptor) {
      Object.defineProperty(navigator, 'clipboard', originalClipboardDescriptor);
    } else {
      delete (navigator as unknown as { clipboard?: unknown }).clipboard;
    }
  });

  it('creates a drawer, validates & adds an app with all 22 DynamicIcon options, edits & reorders tiles, launches from favorites, syncs a folder with error/retry, uses docklets, filters running apps, and deletes with confirmation & Undo', async () => {
    const launchNativeApp = vi.fn().mockResolvedValue({ success: true });
    const readDirectoryItems = vi
      .fn()
      // 1st call: initial create drawer succeeds
      .mockResolvedValueOnce([
        {
          name: 'deploy.ps1',
          path: 'C:\\Tools\\Scripts\\deploy.ps1',
          isDirectory: false,
        },
        {
          name: 'lint.cmd',
          path: 'C:\\Tools\\Scripts\\lint.cmd',
          isDirectory: false,
        },
      ])
      // 2nd call: manual sync fails (permissions / missing dir)
      .mockRejectedValueOnce(new Error('EACCES: permission denied'))
      // 3rd call: Retry succeeds with updated file list
      .mockResolvedValueOnce([
        {
          name: 'deploy.ps1',
          path: 'C:\\Tools\\Scripts\\deploy.ps1',
          isDirectory: false,
        },
      ]);

    const writeClipboardText = vi.fn().mockResolvedValue(true);

    window.sideflow = {
      isElectron: true,
      launchNativeApp,
      readDirectoryItems,
      writeClipboardText,
      extractFileIcon: vi.fn().mockResolvedValue(null),
      setWatchedFolders: vi.fn().mockResolvedValue({ count: 0 }),
      getRunningProcesses: vi.fn().mockResolvedValue(['Code.exe']),
      getSystemMetrics: vi.fn().mockResolvedValue({
        cpuPercent: 22,
        memPercent: 48,
        memUsedGb: '7.7',
        memTotalGb: '16.0',
        uptimeHours: '4.5',
      }),
    } as unknown as NonNullable<Window['sideflow']>;

    render(<App />);

    // -----------------------------------------------------------------------
    // 1. Create a new blank Drawer
    // -----------------------------------------------------------------------
    fireEvent.click(screen.getByRole('button', { name: /New Drawer/i }));
    fireEvent.change(screen.getByLabelText(/Drawer Title/i), {
      target: { value: 'Platform Tools' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Create Drawer/i }));
    expect(screen.getByText(/4 Drawers • 10 Apps/i)).toBeInTheDocument();

    // -----------------------------------------------------------------------
    // 2. Add App: 4-part inline validation errors -> all 22 icons -> hotkey -> favorite
    // -----------------------------------------------------------------------
    fireEvent.click(screen.getByRole('button', { name: /Add App/i }));

    // Trigger empty name & cmd validation on submit
    fireEvent.click(screen.getByRole('button', { name: /Add to Drawer/i }));
    expect(document.getElementById('new-app-name-error')).toBeInTheDocument();
    expect(document.getElementById('new-app-cmd-error')).toBeInTheDocument();

    // Verify invalid hotkey ('Ctrl+K' reserved) & oversized custom icon (>512 KB)
    const nameInput = document.getElementById('new-app-name') as HTMLInputElement;
    const cmdInput = document.getElementById('new-app-cmd') as HTMLInputElement;
    const hotkeyInput = document.getElementById('new-app-hotkey') as HTMLInputElement;
    const customIconFileInput = document.querySelector(
      'input[type="file"][accept*=".png"]'
    ) as HTMLInputElement;

    fireEvent.change(nameInput, { target: { value: 'Grafana Local' } });
    fireEvent.change(cmdInput, { target: { value: 'javascript:alert(1)' } });
    fireEvent.change(hotkeyInput, { target: { value: 'Ctrl+K' } });
    const oversizedIcon = new File([new Uint8Array(600 * 1024)], 'huge.png', {
      type: 'image/png',
    });
    fireEvent.change(customIconFileInput, {
      target: { files: [oversizedIcon] },
    });
    fireEvent.click(screen.getByRole('button', { name: /Add to Drawer/i }));

    expect(document.getElementById('new-app-cmd-error')).toBeInTheDocument();
    expect(document.getElementById('new-app-hotkey-error')).toBeInTheDocument();
    expect(
      document.getElementById('new-app-custom-icon-error')
    ).toBeInTheDocument();

    // Verify all 22 DynamicIcon catalog options in #new-app-icon
    const iconSelect = document.getElementById(
      'new-app-icon'
    ) as HTMLSelectElement;
    expect(iconSelect.options).toHaveLength(22);
    expect(Array.from(iconSelect.options).map((o) => o.value)).toEqual(
      DYNAMIC_ICON_CATALOG.map((c) => c.key)
    );

    // Fix fields with valid values, select 'layers' icon, Alt+9 hotkey, Favorite checked
    fireEvent.change(cmdInput, {
      target: { value: 'http://localhost:3001/dashboards' },
    });
    fireEvent.change(iconSelect, { target: { value: 'layers' } });
    fireEvent.change(hotkeyInput, { target: { value: 'Alt+9' } });
    fireEvent.click(screen.getByTestId('new-app-favorite'));

    const drawerSelect = document.getElementById(
      'new-app-drawer'
    ) as HTMLSelectElement;
    const platformOption = Array.from(drawerSelect.options).find(
      (o) => o.text === 'Platform Tools'
    )!;
    fireEvent.change(drawerSelect, { target: { value: platformOption.value } });
    fireEvent.click(screen.getByRole('button', { name: /Add to Drawer/i }));

    // Verify new app rendered in Platform Tools drawer + Favorites bar
    const favBar = screen.getByTestId('dock-favorites-bar');
    expect(within(favBar).getByText('Grafana Local')).toBeInTheDocument();

    // Launch from Favorites bar chip
    fireEvent.click(within(favBar).getByRole('button', { name: /Grafana Local/i }));
    expect(launchNativeApp).toHaveBeenCalledWith(
      'http://localhost:3001/dashboards'
    );

    // -----------------------------------------------------------------------
    // 3. Edit App
    // -----------------------------------------------------------------------
    const platformDrawerId = platformOption.value;
    const platformCard = screen.getByTestId(`drawer-card-${platformDrawerId}`);
    const addedTile = within(platformCard).getByTestId(/^app-tile-/);
    const addedAppId = addedTile
      .getAttribute('data-testid')!
      .replace('app-tile-', '');

    fireEvent.click(screen.getByTestId(`edit-app-btn-${addedAppId}`));
    fireEvent.change(document.getElementById('new-app-name')!, {
      target: { value: 'Grafana Ops' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
    expect(within(platformCard).getByText('Grafana Ops')).toBeInTheDocument();

    // -----------------------------------------------------------------------
    // 4. Move Left/Right (Alt+ArrowRight / Alt+ArrowLeft) & Drag-Drop Reorder
    // -----------------------------------------------------------------------
    const devCard = screen.getByTestId('drawer-card-drawer-dev');
    const getDevOrder = () =>
      within(devCard)
        .getAllByTestId(/^app-tile-/)
        .map((el) => el.getAttribute('data-testid'));

    expect(getDevOrder()[0]).toBe('app-tile-app-1');
    const vsCodeLaunchBtn = within(devCard).getByRole('button', {
      name: /Launch VS Code/i,
    });
    fireEvent.keyDown(vsCodeLaunchBtn, { key: 'ArrowRight', altKey: true });
    expect(getDevOrder()[1]).toBe('app-tile-app-1');

    fireEvent.keyDown(vsCodeLaunchBtn, { key: 'ArrowLeft', altKey: true });
    expect(getDevOrder()[0]).toBe('app-tile-app-1');

    // Drag-drop 'app-4' onto 'app-1'
    fireEvent.drop(screen.getByTestId('app-tile-app-1'), {
      dataTransfer: {
        files: [],
        getData: (type: string) =>
          type === 'application/x-sideflow-app'
            ? JSON.stringify({
                sourceDrawerId: 'drawer-dev',
                appId: 'app-4',
              })
            : '',
      },
    });
    expect(getDevOrder()[0]).toBe('app-tile-app-4');

    // -----------------------------------------------------------------------
    // 5. Folder Sync (Initial Success -> Error Alert -> Retry -> Undo Pruned)
    // -----------------------------------------------------------------------
    fireEvent.click(screen.getByRole('button', { name: /New Drawer/i }));
    fireEvent.change(screen.getByLabelText(/Drawer Title/i), {
      target: { value: 'Synced Scripts' },
    });
    fireEvent.change(screen.getByLabelText(/Live Folder Path/i), {
      target: { value: 'C:\\Tools\\Scripts' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Create Drawer/i }));

    const syncBtn = await screen.findByRole('button', {
      name: /Sync folder for Synced Scripts/i,
    });
    const syncedDrawerId = syncBtn
      .closest('[data-drawer-id]')!
      .getAttribute('data-drawer-id')!;

    // Trigger manual sync -> fails -> shows error alert with Retry
    fireEvent.click(syncBtn);
    const folderErr = await screen.findByTestId(
      `drawer-folder-error-${syncedDrawerId}`
    );
    expect(folderErr).toHaveAttribute('role', 'alert');
    expect(folderErr).toHaveTextContent(/EACCES: permission denied/i);

    // Click Retry -> succeeds and prunes lint.cmd
    fireEvent.click(
      screen.getByTestId(`drawer-folder-retry-${syncedDrawerId}`)
    );
    await waitFor(() => {
      expect(
        screen.queryByTestId(`drawer-folder-error-${syncedDrawerId}`)
      ).not.toBeInTheDocument();
    });
    expect(screen.getByText(/Synced Folder "Synced Scripts"/i)).toBeInTheDocument();

    // -----------------------------------------------------------------------
    // 6. Docklets: Clock, Downloads, Recycle Bin drop + Undo
    // -----------------------------------------------------------------------
    fireEvent.click(screen.getByTestId('docklet-clock'));
    await waitFor(() => {
      expect(writeClipboardText).toHaveBeenCalledTimes(1);
    });

    fireEvent.click(screen.getByTestId('docklet-downloads'));
    expect(launchNativeApp).toHaveBeenCalledWith('shell:Downloads');

    fireEvent.drop(screen.getByTestId('docklet-recycle-bin'), {
      dataTransfer: {
        getData: (type: string) =>
          type === 'application/x-sideflow-app'
            ? JSON.stringify({
                sourceDrawerId: 'drawer-dev',
                appId: 'app-3',
              })
            : '',
      },
    });
    expect(screen.queryByTestId('app-tile-app-3')).not.toBeInTheDocument();

    // Undo Recycle Bin removal
    const recycleToast = (
      await screen.findByText(/Moved "Localhost:3000" to Recycle Bin/i)
    ).closest('[data-testid="toast-item"]') as HTMLElement;
    fireEvent.click(within(recycleToast).getByTestId('toast-undo-btn'));
    expect(screen.getByTestId('app-tile-app-3')).toBeInTheDocument();

    // -----------------------------------------------------------------------
    // 7. Running Filter + Search Empty State + Clear Filters
    // -----------------------------------------------------------------------
    const runningBtn = screen.getByTestId('filter-running-apps-btn');
    fireEvent.click(runningBtn);
    expect(runningBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('VS Code')).toBeInTheDocument();

    const searchInput = document.getElementById(
      'app-search-input'
    ) as HTMLInputElement;
    fireEvent.change(searchInput, { target: { value: 'nonexistent-app-xyz' } });
    expect(
      screen.getByText(/No running applications match/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Clear Filters/i }));
    expect(runningBtn).toHaveAttribute('aria-pressed', 'false');
    expect(searchInput.value).toBe('');

    // -----------------------------------------------------------------------
    // 8. Delete Drawer AlertDialog
    // -----------------------------------------------------------------------
    const deletePlatformBtn = screen.getByRole('button', {
      name: /Delete Platform Tools/i,
    });
    fireEvent.click(deletePlatformBtn);
    const deleteModal = screen.getByTestId('confirm-delete-drawer-modal');
    expect(deleteModal).toHaveAttribute('role', 'alertdialog');

    fireEvent.click(screen.getByTestId('confirm-delete-drawer-btn'));
    await waitFor(() => {
      expect(
        screen.queryByTestId(`drawer-card-${platformDrawerId}`)
      ).not.toBeInTheDocument();
    });
  });
});

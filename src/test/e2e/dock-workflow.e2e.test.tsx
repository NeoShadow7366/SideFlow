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

  it('supports CLI args editing, bidirectional icon/color swatch sync, filtered Move Left/Right & auto-expand, folder relink, Shift+F10/MoreVertical Open File With & Move to Drawer, and global shortcut/URI/icon validation', async () => {
    window.localStorage.setItem(
      'sideflow_shortcut',
      JSON.stringify({
        alt: false,
        ctrl: true,
        shift: true,
        code: 'KeyS',
        key: 'S',
        label: 'Ctrl + Shift + S',
      })
    );

    const launchNativeApp = vi.fn().mockResolvedValue({ success: true });
    const openDirectoryDialog = vi
      .fn()
      .mockResolvedValueOnce('C:\\Tools\\RelinkedScripts');
    const openFileDialog = vi
      .fn()
      .mockResolvedValueOnce(['C:\\Work\\diagram.drawio']);
    const readDirectoryItems = vi
      .fn()
      .mockResolvedValueOnce([
        {
          name: 'old.ps1',
          path: 'C:\\Tools\\Broken\\old.ps1',
          isDirectory: false,
        },
      ])
      .mockRejectedValueOnce(new Error('ENOENT: missing directory'))
      .mockResolvedValueOnce([
        {
          name: 'relinked.ps1',
          path: 'C:\\Tools\\RelinkedScripts\\relinked.ps1',
          isDirectory: false,
        },
      ]);

    window.sideflow = {
      isElectron: true,
      launchNativeApp,
      openDirectoryDialog,
      openFileDialog,
      readDirectoryItems,
      extractFileIcon: vi.fn().mockResolvedValue(null),
      setWatchedFolders: vi.fn().mockResolvedValue({ count: 0 }),
    } as unknown as NonNullable<Window['sideflow']>;

    render(<App />);

    // 1. R1.7 touch collision & target classes + aria-keyshortcuts
    const favBtn = screen.getByTestId('app-favorite-btn-app-1');
    expect(favBtn.parentElement?.className).toContain('sf-coarse-hide');
    const vscodeLaunchBtn = screen.getByRole('button', {
      name: 'Launch VS Code',
    });
    expect(vscodeLaunchBtn).toHaveAttribute(
      'aria-keyshortcuts',
      'Shift+F10 Delete f Alt+ArrowLeft Alt+ArrowRight'
    );

    // 2. Add App Modal: bidirectional icon/color swatches, CLI args, URI scheme, custom icon & global shortcut conflict
    fireEvent.click(screen.getByRole('button', { name: /Add App/i }));
    const nameInput = document.getElementById('new-app-name') as HTMLInputElement;
    const cmdInput = document.getElementById('new-app-cmd') as HTMLInputElement;
    const argsInput = document.getElementById('new-app-args') as HTMLInputElement;
    const iconSelect = document.getElementById(
      'new-app-icon'
    ) as HTMLSelectElement;
    const colorSelect = document.getElementById(
      'new-app-color'
    ) as HTMLSelectElement;
    const customIconInput = document.getElementById(
      'new-app-custom-icon'
    ) as HTMLInputElement;
    const hotkeyInput = document.getElementById(
      'new-app-hotkey'
    ) as HTMLInputElement;

    // Bidirectional icon swatch sync
    const iconSwatches = screen.getByTestId('app-icon-swatch-grid');
    expect(within(iconSwatches).getAllByRole('radio')).toHaveLength(22);
    fireEvent.click(screen.getByTestId('icon-swatch-rocket'));
    expect(iconSelect.value).toBe('rocket');
    expect(screen.getByTestId('icon-swatch-rocket')).toHaveAttribute(
      'aria-checked',
      'true'
    );
    fireEvent.change(iconSelect, { target: { value: 'code' } });
    expect(screen.getByTestId('icon-swatch-code')).toHaveAttribute(
      'aria-checked',
      'true'
    );

    // Bidirectional color swatch sync
    const colorSwatches = screen.getByTestId('app-color-swatch-grid');
    expect(within(colorSwatches).getAllByRole('radio')).toHaveLength(6);
    fireEvent.click(screen.getByTestId('color-swatch-emerald'));
    expect(colorSelect.value).toBe('emerald');
    expect(screen.getByTestId('color-swatch-emerald')).toHaveAttribute(
      'aria-checked',
      'true'
    );
    fireEvent.change(colorSelect, { target: { value: 'rose' } });
    expect(screen.getByTestId('color-swatch-rose')).toHaveAttribute(
      'aria-checked',
      'true'
    );

    // Disallowed URI scheme, unsafe custom icon URL, global panel shortcut conflict & reserved shortcuts
    fireEvent.change(nameInput, { target: { value: 'Browser CLI' } });
    fireEvent.change(cmdInput, { target: { value: 'steam://run/123' } });
    fireEvent.blur(cmdInput);
    expect(document.getElementById('new-app-cmd-error')).toHaveTextContent(
      /Unsupported URI scheme/i
    );
    fireEvent.change(cmdInput, {
      target: { value: 'C:\\Program Files\\Browser\\browser.exe' },
    });
    expect(document.getElementById('new-app-cmd-error')).toBeNull();

    fireEvent.change(customIconInput, {
      target: { value: 'javascript:alert(1)' },
    });
    fireEvent.blur(customIconInput);
    expect(
      document.getElementById('new-app-custom-icon-error')
    ).toHaveTextContent(/Enter a valid/i);
    fireEvent.change(customIconInput, {
      target: { value: 'https://example.com/browser.png' },
    });
    expect(document.getElementById('new-app-custom-icon-error')).toBeNull();

    // Global shortcut conflict (Ctrl+Shift+S), Ctrl+2, Alt+U
    fireEvent.change(hotkeyInput, { target: { value: 'Ctrl+Shift+S' } });
    fireEvent.blur(hotkeyInput);
    expect(document.getElementById('new-app-hotkey-error')).toHaveTextContent(
      /global SideFlow toggle/i
    );

    fireEvent.change(hotkeyInput, { target: { value: 'Ctrl+2' } });
    fireEvent.blur(hotkeyInput);
    expect(document.getElementById('new-app-hotkey-error')).toHaveTextContent(
      /reserved for switching tabs/i
    );

    fireEvent.change(hotkeyInput, { target: { value: 'Alt+U' } });
    fireEvent.blur(hotkeyInput);
    expect(document.getElementById('new-app-hotkey-error')).toHaveTextContent(
      /reserved for Toast Undo/i
    );

    // Fix hotkey -> error clears immediately on onChange
    fireEvent.change(hotkeyInput, { target: { value: 'Ctrl+Shift+Y' } });
    expect(document.getElementById('new-app-hotkey-error')).toBeNull();

    // Set CLI args & favorite, then save
    fireEvent.change(argsInput, {
      target: { value: '--profile="Work Profile" --new-window' },
    });
    fireEvent.click(screen.getByTestId('new-app-favorite'));
    fireEvent.click(screen.getByRole('button', { name: /Add to Drawer/i }));

    // Verify favorite chip renders customIconUrl <img> & launching passes split CLI args
    const favBar = screen.getByTestId('dock-favorites-bar');
    const favImg = within(favBar).getByRole('button', {
      name: /Browser CLI/i,
    }).querySelector('img');
    expect(favImg).toHaveAttribute('src', 'https://example.com/browser.png');

    fireEvent.click(within(favBar).getByRole('button', { name: /Browser CLI/i }));
    expect(launchNativeApp).toHaveBeenCalledWith(
      'C:\\Program Files\\Browser\\browser.exe',
      ['--profile=Work Profile', '--new-window']
    );

    // Edit CLI args to clear them
    const browserTile = within(
      screen.getByTestId('drawer-card-drawer-dev')
    ).getByText('Browser CLI').closest('[data-testid^="app-tile-"]')!;
    const browserId = browserTile
      .getAttribute('data-testid')!
      .replace('app-tile-', '');
    fireEvent.click(screen.getByTestId(`edit-app-btn-${browserId}`));
    fireEvent.change(document.getElementById('new-app-args')!, {
      target: { value: '--incognito' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Launch Browser CLI' }));
    expect(launchNativeApp).toHaveBeenLastCalledWith(
      'C:\\Program Files\\Browser\\browser.exe',
      ['--incognito']
    );

    // 3. Shift+F10 opens context menu -> Open File With... -> Move to Drawer
    const browserLaunchBtn = screen.getByRole('button', {
      name: 'Launch Browser CLI',
    });
    fireEvent.keyDown(browserLaunchBtn, { key: 'F10', shiftKey: true });
    const contextMenu = screen.getByTestId(`app-more-menu-${browserId}`);
    expect(contextMenu).toBeInTheDocument();

    fireEvent.click(
      within(contextMenu).getByTestId(`app-open-with-btn-${browserId}`)
    );
    await waitFor(() => {
      expect(openFileDialog).toHaveBeenCalledTimes(1);
      expect(launchNativeApp).toHaveBeenLastCalledWith(
        'C:\\Program Files\\Browser\\browser.exe',
        ['--incognito', 'C:\\Work\\diagram.drawio']
      );
    });

    // Re-open via MoreVertical -> Move to Drawer -> Diagramming & Creative (drawer-design)
    fireEvent.click(screen.getByTestId(`app-more-btn-${browserId}`));
    const moreMenu = screen.getByTestId(`app-more-menu-${browserId}`);
    fireEvent.click(
      within(moreMenu).getByTestId(`app-move-drawer-btn-${browserId}`)
    );
    fireEvent.click(
      within(moreMenu).getByTestId(`app-move-to-drawer-${browserId}-drawer-design`)
    );
    expect(
      within(screen.getByTestId('drawer-card-drawer-design')).getByText(
        'Browser CLI'
      )
    ).toBeInTheDocument();

    // 4. Auto-expand collapsed drawer when filtering + Favorites filter + Filtered Move Left/Right
    fireEvent.click(screen.getByTestId('drawer-toggle-drawer-design'));
    expect(screen.getByTestId('drawer-toggle-drawer-design')).toHaveAttribute(
      'aria-expanded',
      'false'
    );

    // Star VS Code (app-1) too so we have 2 favorites, then filter by "o" (matches VS Code & Browser CLI)
    fireEvent.click(screen.getByTestId('app-favorite-btn-app-1'));
    const searchInput = document.getElementById(
      'app-search-input'
    ) as HTMLInputElement;
    fireEvent.change(searchInput, { target: { value: 'Browser' } });

    // Collapsed drawer-design auto-expands because Browser CLI matches; Favorites hides VS Code
    expect(screen.getByTestId('drawer-toggle-drawer-design')).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    expect(
      within(screen.getByTestId('dock-favorites-bar')).queryByText('VS Code')
    ).not.toBeInTheDocument();

    // Search "g" inside drawer-dev matches non-adjacent app-2 (GitHub Desktop) and app-4 (Docker Engine), hiding app-3
    // Filtered Alt+ArrowRight swaps app-2 directly with its adjacent visible neighbor app-4
    fireEvent.change(searchInput, { target: { value: 'g' } });
    const devCard = screen.getByTestId('drawer-card-drawer-dev');
    const getVisibleDevIds = () =>
      within(devCard)
        .getAllByTestId(/^app-tile-/)
        .map((el) => el.getAttribute('data-testid'));
    expect(getVisibleDevIds()).toEqual(['app-tile-app-2', 'app-tile-app-4']);
    const githubLaunchBtn = within(devCard).getByRole('button', {
      name: 'Launch GitHub Desktop',
    });
    fireEvent.keyDown(githubLaunchBtn, {
      key: 'ArrowRight',
      altKey: true,
    });
    expect(getVisibleDevIds()).toEqual(['app-tile-app-4', 'app-tile-app-2']);

    // Clear search
    fireEvent.click(screen.getByRole('button', { name: /Clear search query/i }));

    // 5. Folder Re-Link via Browse button in folder error alert
    fireEvent.click(screen.getByRole('button', { name: /New Drawer/i }));
    fireEvent.change(screen.getByLabelText(/Drawer Title/i), {
      target: { value: 'Broken Folder' },
    });
    fireEvent.change(screen.getByLabelText(/Live Folder Path/i), {
      target: { value: 'C:\\Tools\\Broken' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Create Drawer/i }));

    const syncBrokenBtn = await screen.findByRole('button', {
      name: /Sync folder for Broken Folder/i,
    });
    const brokenDrawerId = syncBrokenBtn
      .closest('[data-drawer-id]')!
      .getAttribute('data-drawer-id')!;

    fireEvent.click(syncBrokenBtn);
    await screen.findByTestId(`drawer-folder-error-${brokenDrawerId}`);

    const browseRelinkBtn = screen.getByTestId(
      `drawer-folder-browse-${brokenDrawerId}`
    );
    expect(browseRelinkBtn.className).toContain('sf-coarse-target');
    fireEvent.click(browseRelinkBtn);

    await waitFor(() => {
      expect(openDirectoryDialog).toHaveBeenCalledTimes(1);
      expect(
        screen.queryByTestId(`drawer-folder-error-${brokenDrawerId}`)
      ).not.toBeInTheDocument();
      expect(
        within(screen.getByTestId(`drawer-card-${brokenDrawerId}`)).getByText(
          'Relinked'
        )
      ).toBeInTheDocument();
    });
  });
});

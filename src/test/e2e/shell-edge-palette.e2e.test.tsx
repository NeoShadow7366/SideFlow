import React from 'react';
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

describe('E2E Workflow 1: Shell, Edge Tab, Tray, Resize, Multi-Monitor & Command Palette', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete window.sideflow;
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.className = 'dark';
    document.body.removeAttribute('data-sideflow-modal-open');
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 1200,
    });
    vi.restoreAllMocks();
  });

  afterEach(() => {
    delete window.sideflow;
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.className = 'dark';
    document.body.removeAttribute('data-sideflow-modal-open');
  });

  it('completes 3-step onboarding wizard, navigates tray menu with keyboard, cycles edge peek & header hide focus restoration, resizes panel, switches simulated monitors, drives Ctrl+K command palette + clipboard pin/save-as-note/theme, and switches Ctrl+1..4 tabs', async () => {
    const clipboardEntries = [
      {
        id: 'clip-1',
        text: 'docker compose up -d --build',
        capturedAt: Date.now() - 30_000,
        pinned: false,
      },
    ];
    window.localStorage.setItem(
      'sideflow_clipboard_settings',
      JSON.stringify({ enabled: true, paused: false, retentionHours: 24, maxItems: 50 })
    );
    window.localStorage.setItem(
      'sideflow_clipboard_history',
      JSON.stringify(clipboardEntries)
    );

    render(<App />);

    // -----------------------------------------------------------------------
    // 1. Onboarding 3-Step Setup Wizard (launched from Header Help button)
    // -----------------------------------------------------------------------
    const helpBtn = screen.getByTestId('header-help-btn');
    fireEvent.click(helpBtn);

    const wizard = await screen.findByTestId('onboarding-wizard-modal');
    expect(screen.getByTestId('onboarding-panel-step-1')).toBeInTheDocument();

    // Step 1: Select Ctrl + Space preset & toggle Auto-Hide
    fireEvent.click(
      within(wizard).getByTestId('onboarding-shortcut-preset-ctrl-space')
    );
    expect(
      within(wizard).getByTestId('onboarding-active-shortcut')
    ).toHaveTextContent('Ctrl + Space');
    fireEvent.click(within(wizard).getByTestId('onboarding-next-btn'));

    // Step 2: Select Right Edge, All Monitors (Follow Mouse), and 50% width
    expect(screen.getByTestId('onboarding-panel-step-2')).toBeInTheDocument();
    fireEvent.click(within(wizard).getByTestId('onboarding-monitor-all'));
    fireEvent.click(within(wizard).getByTestId('onboarding-width-50'));
    fireEvent.click(within(wizard).getByTestId('onboarding-next-btn'));

    // Step 3: Verify summary & Complete Setup
    const step3 = screen.getByTestId('onboarding-panel-step-3');
    expect(step3).toHaveTextContent('Ctrl + Space');
    expect(step3).toHaveTextContent('Follow Mouse');
    fireEvent.click(within(wizard).getByTestId('onboarding-finish-btn'));

    await waitFor(() => {
      expect(
        screen.queryByTestId('onboarding-wizard-modal')
      ).not.toBeInTheDocument();
    });
    expect(window.localStorage.getItem('sideflow_onboarded_v1')).toBe('true');

    // Reset shortcut back to Alt + Space via Settings or test Ctrl + Space toggle
    const sidePanel = screen.getByTestId('side-panel');
    expect(sidePanel).toHaveAttribute('data-width-percent', '50');
    expect(sidePanel.className).toContain('translate-x-0');

    // -----------------------------------------------------------------------
    // 2. Tray Menu Keyboard Navigation (Open -> ArrowDown/ArrowUp/Home/End -> Esc)
    // -----------------------------------------------------------------------
    const trayBtn = document.getElementById('tray-toggle-btn') as HTMLButtonElement;
    fireEvent.click(trayBtn);

    const trayMenu = screen.getByRole('menu', {
      name: /SideFlow System Tray Menu/i,
    });
    const menuItems = within(trayMenu).getAllByRole('menuitem');
    expect(menuItems.length).toBeGreaterThanOrEqual(5);

    menuItems[0].focus();
    expect(document.activeElement).toBe(menuItems[0]);

    fireEvent.keyDown(trayMenu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(menuItems[1]);

    fireEvent.keyDown(trayMenu, { key: 'End' });
    expect(document.activeElement).toBe(menuItems[menuItems.length - 1]);

    fireEvent.keyDown(trayMenu, { key: 'Home' });
    expect(document.activeElement).toBe(menuItems[0]);

    fireEvent.keyDown(trayMenu, { key: 'Escape' });
    expect(
      screen.queryByRole('menu', { name: /SideFlow System Tray Menu/i })
    ).not.toBeInTheDocument();
    await waitFor(() => {
      expect(document.activeElement).toBe(trayBtn);
    });

    // -----------------------------------------------------------------------
    // 3. Edge Peek Open & Header Hide Focus Restoration
    // -----------------------------------------------------------------------
    const hideBtn = screen.getByRole('button', { name: /Hide to System Tray/i });
    fireEvent.click(hideBtn);
    expect(sidePanel.className).toContain('translate-x-full');

    const edgePeek = screen.getByTestId('edge-peek-handle');
    expect(edgePeek).toHaveAttribute('aria-hidden', 'false');
    fireEvent.click(edgePeek);

    expect(sidePanel.className).toContain('translate-x-0');
    await waitFor(() => {
      expect(document.activeElement).toBe(
        document.getElementById('tab-btn-drawers')
      );
    });

    // -----------------------------------------------------------------------
    // 4. Resize Separator Pointer & Keyboard + DoubleClick Reset
    // -----------------------------------------------------------------------
    const resizeHandle = screen.getByTestId('panel-resize-handle');
    expect(resizeHandle).toHaveAttribute('role', 'separator');

    // Pointer/mouse drag left on right-edge panel (1200px viewport: -120px => +10% => 60%)
    fireEvent.mouseDown(resizeHandle, { clientX: 600 });
    expect(screen.getByTestId('panel-resize-hud')).toHaveTextContent('50%');
    fireEvent.mouseMove(window, { clientX: 480 });
    expect(sidePanel).toHaveAttribute('data-width-percent', '60');
    fireEvent.mouseUp(window);
    expect(screen.queryByTestId('panel-resize-hud')).not.toBeInTheDocument();

    // Keyboard resize: Shift+ArrowLeft increases width by 5% -> 65%
    resizeHandle.focus();
    fireEvent.keyDown(resizeHandle, { key: 'ArrowLeft', shiftKey: true });
    expect(sidePanel).toHaveAttribute('data-width-percent', '65');

    // Home -> MIN (15%), End -> MAX (90%), DoubleClick -> DEFAULT (35%)
    fireEvent.keyDown(resizeHandle, { key: 'Home' });
    expect(sidePanel).toHaveAttribute('data-width-percent', '15');
    fireEvent.keyDown(resizeHandle, { key: 'End' });
    expect(sidePanel).toHaveAttribute('data-width-percent', '90');
    fireEvent.doubleClick(resizeHandle);
    expect(sidePanel).toHaveAttribute('data-width-percent', '35');

    // -----------------------------------------------------------------------
    // 5. Multi-Monitor Simulation Switching
    // -----------------------------------------------------------------------
    const multiMonitorBar = screen.getByTestId('simulated-multimonitor-bar');
    expect(multiMonitorBar).toBeInTheDocument();
    fireEvent.click(within(multiMonitorBar).getByTestId('sim-cursor-monitor-2'));
    expect(
      within(multiMonitorBar).getByTestId('sim-cursor-monitor-2')
    ).toHaveAttribute('aria-pressed', 'true');

    // Hide panel and click Monitor 2 companion edge tab to activate Monitor 2 and re-open panel
    fireEvent.click(hideBtn);
    const companionTab2 = screen.getByTestId('companion-edge-tab-2');
    fireEvent.click(companionTab2);
    expect(sidePanel.className).toContain('translate-x-0');
    expect(sidePanel).toHaveAttribute('data-active-display-id', '2');

    // -----------------------------------------------------------------------
    // 6. Ctrl+K Command Palette: Search, Filter Pills, Clipboard Pin & Save-as-Note, Theme Action
    // -----------------------------------------------------------------------
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const paletteInput = await screen.findByTestId('command-palette-input');
    expect(paletteInput).toBeInTheDocument();

    // Filter to Apps and search for Docker
    fireEvent.click(screen.getByTestId('cmd-filter-apps'));
    fireEvent.change(paletteInput, { target: { value: 'Docker' } });
    expect(
      within(screen.getByTestId('command-palette-listbox')).getByText(
        'Docker Engine'
      )
    ).toBeInTheDocument();

    // Clear search and switch to Clipboard filter -> Pin snippet via Ctrl+P, then Save as Note via Ctrl+S
    fireEvent.click(screen.getByTestId('command-palette-clear-btn'));
    fireEvent.click(screen.getByTestId('cmd-filter-clipboard'));
    expect(
      screen.getByText('docker compose up -d --build')
    ).toBeInTheDocument();

    fireEvent.keyDown(paletteInput, { key: 'p', ctrlKey: true });
    expect(
      within(screen.getByTestId('command-palette-modal')).getByText('Pinned')
    ).toBeInTheDocument();

    fireEvent.keyDown(paletteInput, { key: 's', ctrlKey: true });
    await waitFor(() => {
      expect(
        screen.queryByTestId('command-palette-modal')
      ).not.toBeInTheDocument();
      expect(screen.getByLabelText(/Note Title/i)).toHaveValue(
        'docker compose up -d --build'
      );
    });

    // Re-open Ctrl+K -> trigger Theme: Light action
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const paletteInput2 = await screen.findByTestId('command-palette-input');
    fireEvent.change(paletteInput2, { target: { value: 'Theme: Light' } });
    fireEvent.keyDown(paletteInput2, { key: 'Enter' });

    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    });

    // -----------------------------------------------------------------------
    // 7. Ctrl+1..4 Tab Switching Across All 4 Workspaces
    // -----------------------------------------------------------------------
    await act(async () => {
      fireEvent.keyDown(window, { key: '1', ctrlKey: true });
    });
    expect(
      screen.getByRole('region', { name: /ObjectDock App Drawers/i })
    ).toBeInTheDocument();

    await act(async () => {
      fireEvent.keyDown(window, { key: '2', ctrlKey: true });
    });
    expect(
      screen.getByRole('region', { name: /Flowchart Scratchpad/i })
    ).toBeInTheDocument();

    await act(async () => {
      fireEvent.keyDown(window, { key: '3', ctrlKey: true });
    });
    expect(
      screen.getByRole('region', { name: /Voice-Dictated & Quick Notes/i })
    ).toBeInTheDocument();

    await act(async () => {
      fireEvent.keyDown(window, { key: '4', ctrlKey: true });
    });
    expect(
      screen.getByRole('region', { name: /Shortcut & Tray Settings/i })
    ).toBeInTheDocument();
  });

  it('verifies nav > tablist landmark, right-edge Electron pl-6 clearance, edge handle focus offset, un-nested toast alerts with (Alt+U) hint, Meta/punctuation hotkey recording, standalone F1-F12 app hotkeys & conflict toast, and storage quota warning', async () => {
    const setAppHotkeys = vi
      .fn()
      .mockResolvedValue({ registeredCount: 1, skippedConflicts: ['ConflictApp (F9)'] });
    const updateGlobalShortcut = vi.fn().mockResolvedValue(true);

    window.localStorage.setItem(
      'sideflow_drawers',
      JSON.stringify([
        {
          id: 'd-hk',
          title: 'Hotkeys',
          collapsed: false,
          apps: [
            {
              id: 'a-f8',
              name: 'F8 Tool',
              cmd: 'https://example.com',
              icon: 'globe',
              color: 'indigo',
              hotkey: 'F8',
            },
          ],
        },
      ])
    );

    window.sideflow = {
      isElectron: true,
      setAppHotkeys,
      updateGlobalShortcut,
      setPanelWidthPercent: vi.fn(),
      setPanelVisibility: vi.fn(),
      setPanelEdge: vi.fn(),
    } as unknown as NonNullable<Window['sideflow']>;

    const { unmount } = render(<App />);

    // 1. Landmark: <nav> wraps <div role="tablist">
    const navTablist = document.querySelector('nav [role="tablist"]');
    expect(navTablist).not.toBeNull();
    expect(navTablist!.closest('nav')).toHaveAttribute('aria-label', 'Primary');

    // 2. Right-edge Electron pl-6 clearance on <header> and #tabpanel-*
    const banner = screen.getByRole('banner');
    expect(banner.className).toContain('pl-6');
    expect(banner.firstElementChild?.className).toContain('pl-0');
    expect(document.getElementById('tabpanel-drawers')?.className).toContain(
      'pl-6'
    );

    // 3. #edge-peek-handle focus offset & no focus-visible:ring-white
    const edgePeek = screen.getByTestId('edge-peek-handle');
    expect(edgePeek.className).not.toContain('focus-visible:ring-white');
    expect(edgePeek.className).toContain('focus-visible:![outline-offset:-3px]');

    // 4. Standalone F8 passed to setAppHotkeys and skippedConflicts surfaced as toast
    await waitFor(() => {
      expect(setAppHotkeys).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ id: 'a-f8', hotkey: 'F8' }),
        ])
      );
      expect(screen.getByText('App Hotkey Conflict')).toBeInTheDocument();
    });

    // 5. Un-nested toast wrapper (no role="status" on #app-launch-toast)
    const toastWrapper = document.getElementById('app-launch-toast')!;
    expect(toastWrapper).not.toHaveAttribute('role');
    expect(toastWrapper).not.toHaveAttribute('aria-live');

    // 6. Meta + Minus hotkey recording
    fireEvent.click(document.getElementById('tab-btn-settings')!);
    const recordBtn = await waitFor(() => {
      const btn = document.getElementById('record-hotkey-btn');
      expect(btn).not.toBeNull();
      return btn!;
    });
    fireEvent.click(recordBtn);
    fireEvent.keyDown(window, { key: '-', code: 'Minus', metaKey: true });
    await waitFor(() => {
      expect(updateGlobalShortcut).toHaveBeenCalledWith('Super+Minus');
    });

    unmount();

    // 7. Web-mode QuotaExceededError event shows warning toast
    delete window.sideflow;
    render(<App />);
    act(() => {
      window.dispatchEvent(
        new CustomEvent('sideflow:storage-write-failed', {
          detail: { key: 'sideflow_notes' },
        })
      );
    });
    expect(
      await screen.findByText(/Browser Storage Limit Reached/i)
    ).toBeInTheDocument();
  });
});

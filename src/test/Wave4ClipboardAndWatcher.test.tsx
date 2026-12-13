import React from 'react';
import * as fs from 'node:fs';
import { EventEmitter } from 'node:events';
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
import { FolderWatcherManager } from '../../electron/folderWatcher';
import {
  DEFAULT_CLIPBOARD_HISTORY_SETTINGS,
  clearUnpinnedClipboardEntries,
  isLikelySensitiveClipboardText,
  pruneExpiredClipboardEntries,
  upsertClipboardEntry,
} from '../utils/clipboardHistory';
import { AppDrawer, ClipboardHistoryEntry } from '../types/sideflow';

class MockFSWatcher extends EventEmitter {
  closed = false;
  close = vi.fn(() => {
    this.closed = true;
  });
}

describe('Wave 4A: IPC Contract, Live fs.watch Folder Drawers & Opt-In Clipboard History in Ctrl+K', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete window.sideflow;
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    delete window.sideflow;
  });

  describe('1. FolderWatcherManager (electron/folderWatcher.ts)', () => {
    it('debounces rapid fs events, rejects UNC paths, enforces the max watcher cap, and cleans up removed/errored/disposed watchers', () => {
      vi.useFakeTimers();
      const onFolderChanged = vi.fn();
      const watchersByPath = new Map<
        string,
        { watcher: MockFSWatcher; trigger: () => void }
      >();

      const watchFn = vi.fn((folderPath: string, listener: () => void) => {
        const w = new MockFSWatcher();
        watchersByPath.set(folderPath, { watcher: w, trigger: listener });
        return w as unknown as fs.FSWatcher;
      });

      const manager = new FolderWatcherManager({
        watchFn,
        debounceMs: 400,
        maxWatchers: 3,
        platform: 'win32',
        onFolderChanged,
      });

      // UNC paths & blanks must be rejected, and maxWatchers=3 caps the remaining valid dirs
      const count = manager.setWatchedPaths([
        '',
        '\\\\evil-nas\\share\\Tools',
        '//10.0.0.2/c$/Windows',
        'C:\\Tools',
        'c:\\tools\\', // duplicate on win32
        'C:\\Projects',
        'C:\\Scripts',
        'C:\\Overflow',
      ]);
      expect(count).toBe(3);
      expect(manager.getWatchedCount()).toBe(3);
      expect(watchFn).toHaveBeenCalledTimes(3);

      // Burst of 5 events on C:\Tools debounces into 1 callback at 400ms
      const toolsEntry = watchersByPath.get('C:\\Tools')!;
      toolsEntry.trigger();
      vi.advanceTimersByTime(150);
      toolsEntry.trigger();
      toolsEntry.trigger();
      expect(onFolderChanged).not.toHaveBeenCalled();
      vi.advanceTimersByTime(400);
      expect(onFolderChanged).toHaveBeenCalledTimes(1);
      expect(onFolderChanged).toHaveBeenCalledWith('C:\\Tools');

      // Watcher error closes cleanly without throwing
      expect(() => {
        watchersByPath
          .get('C:\\Scripts')!
          .watcher.emit('error', new Error('ENOENT'));
      }).not.toThrow();
      expect(watchersByPath.get('C:\\Scripts')!.watcher.close).toHaveBeenCalled();
      expect(manager.getWatchedCount()).toBe(2);

      // Removing a path closes its watcher
      manager.setWatchedPaths(['C:\\Projects']);
      expect(toolsEntry.watcher.close).toHaveBeenCalled();
      expect(manager.getWatchedCount()).toBe(1);

      manager.dispose();
      expect(watchersByPath.get('C:\\Projects')!.watcher.close).toHaveBeenCalled();
      expect(manager.getWatchedCount()).toBe(0);
    });
  });

  describe('2. Clipboard History Utilities (src/utils/clipboardHistory.ts)', () => {
    it('blocks private keys and high-entropy API tokens, deduplicates entries, caps unpinned items at maxItems, and preserves pinned snippets across expiry', () => {
      expect(
        isLikelySensitiveClipboardText(
          '-----BEGIN RSA PRIVATE KEY-----\nMIIE...\n-----END RSA PRIVATE KEY-----'
        )
      ).toBe(true);
      expect(
        isLikelySensitiveClipboardText(
          'ghp_1234567890abcdefghijklmnopqrstuvwxyz'
        )
      ).toBe(true);
      expect(
        isLikelySensitiveClipboardText(
          'github_pat_11ABCDEF0123456789_abcdefghijklmnop'
        )
      ).toBe(true);
      expect(
        isLikelySensitiveClipboardText('sk-proj-abcdefghijklmnopqrstuvwxyz1234')
      ).toBe(true);
      expect(
        isLikelySensitiveClipboardText('AKIAIOSFODNN7EXAMPLE')
      ).toBe(true);
      expect(
        isLikelySensitiveClipboardText('kubectl get pods -n sideflow')
      ).toBe(false);

      const settings = {
        ...DEFAULT_CLIPBOARD_HISTORY_SETTINGS,
        enabled: true,
        maxItems: 3,
        retentionHours: 1,
      };

      let list: ClipboardHistoryEntry[] = [];
      // Sensitive token is silently ignored
      list = upsertClipboardEntry(
        list,
        'ghp_1234567890abcdefghijklmnopqrstuvwxyz',
        settings,
        1000
      );
      expect(list).toHaveLength(0);

      // Add 4 normal snippets with maxItems=3 -> keeps 3 unpinned newest
      list = upsertClipboardEntry(list, 'first command', settings, 1000);
      list = upsertClipboardEntry(list, 'second command', settings, 2000);
      list = upsertClipboardEntry(list, 'third command', settings, 3000);
      list = upsertClipboardEntry(list, 'fourth command', settings, 4000);
      expect(list.map((e) => e.text)).toEqual([
        'fourth command',
        'third command',
        'second command',
      ]);

      // Pin 'second command' -> exempt from cap and expiry!
      list = list.map((e) =>
        e.text === 'second command' ? { ...e, pinned: true } : e
      );
      list = upsertClipboardEntry(list, 'fifth command', settings, 5000);
      expect(list.map((e) => e.text)).toEqual([
        'second command',
        'fifth command',
        'fourth command',
        'third command',
      ]);

      // Dedup keeps pinned=true on 'second command' and refreshes capturedAt
      list = upsertClipboardEntry(list, 'second command', settings, 6000);
      const pinnedItem = list.find((e) => e.text === 'second command');
      expect(pinnedItem?.pinned).toBe(true);
      expect(pinnedItem?.capturedAt).toBe(6000);

      // Prune after 2 hours (retentionHours=1) -> drops unpinned but preserves pinned
      const afterExpiry = pruneExpiredClipboardEntries(
        list,
        1,
        6000 + 2 * 3_600_000
      );
      expect(afterExpiry.map((e) => e.text)).toEqual(['second command']);

      // Clear unpinned preserves pinned
      expect(clearUnpinnedClipboardEntries(list).map((e) => e.text)).toEqual([
        'second command',
      ]);
    });
  });

  describe('3. Live Folder Drawer Auto-Sync & Ctrl+K Clipboard Integration', () => {
    it('silently merges new folder files on folder-drawer-changed while preserving custom metadata and collapsed state without toast spam', async () => {
      let folderChangedCb: ((p: { folderPath: string }) => void) | null = null;
      const setWatchedFoldersMock = vi
        .fn()
        .mockResolvedValue({ watchedCount: 1 });
      const readDirMock = vi.fn().mockResolvedValue([
        {
          name: 'code.exe',
          path: 'C:\\Tools\\code.exe',
          isDirectory: false,
        },
        {
          name: 'fd.exe',
          path: 'C:\\Tools\\fd.exe',
          isDirectory: false,
        },
      ]);

      const customDrawers: AppDrawer[] = [
        {
          id: 'drawer-watch-1',
          title: 'Watched Tools',
          collapsed: true,
          folderPath: 'C:\\Tools',
          apps: [
            {
              id: 'app-custom-code',
              name: 'My Custom Code',
              cmd: 'C:\\Tools\\code.exe',
              icon: 'terminal',
              color: 'emerald',
              customIconUrl: 'data:image/png;base64,CUSTOM',
              hotkey: 'Ctrl + Alt + C',
              favorite: true,
            },
          ],
        },
      ];
      window.localStorage.setItem(
        'sideflow_drawers',
        JSON.stringify(customDrawers)
      );

      window.sideflow = {
        isElectron: true,
        setWatchedFolders: setWatchedFoldersMock,
        onFolderDrawerChanged: (cb: (p: { folderPath: string }) => void) => {
          folderChangedCb = cb;
          return () => {
            folderChangedCb = null;
          };
        },
        readDirectoryItems: readDirMock,
        extractFileIcon: vi.fn().mockResolvedValue(null),
      } as unknown as typeof window.sideflow;

      render(<App />);

      await waitFor(() => {
        expect(setWatchedFoldersMock).toHaveBeenCalledWith(['C:\\Tools']);
        expect(folderChangedCb).toBeTypeOf('function');
      });

      await act(async () => {
        folderChangedCb?.({ folderPath: 'C:\\Tools' });
      });

      await waitFor(() => {
        const saved = JSON.parse(
          window.localStorage.getItem('sideflow_drawers') || '[]'
        ) as AppDrawer[];
        expect(saved[0].apps).toHaveLength(2);
        expect(saved[0].collapsed).toBe(true);
        expect(saved[0].apps[0]).toMatchObject({
          id: 'app-custom-code',
          name: 'My Custom Code',
          hotkey: 'Ctrl + Alt + C',
          favorite: true,
          customIconUrl: 'data:image/png;base64,CUSTOM',
        });
        expect(saved[0].apps.some((a) => a.cmd === 'C:\\Tools\\fd.exe')).toBe(
          true
        );
      });

      // Silent background sync must not spam Synced Folder toasts
      expect(screen.queryByText(/Synced Folder/i)).not.toBeInTheDocument();
    });

    it('enables opt-in clipboard history in Settings, captures snippets via IPC, and supports Copy, Pin, Save as Note & Clear Unpinned Undo in Ctrl+K', async () => {
      let clipboardCapturedCb:
        | ((p: { text: string; capturedAt: number }) => void)
        | null = null;
      const setClipboardMonitorMock = vi
        .fn()
        .mockResolvedValue({ active: true });
      const writeClipboardTextMock = vi.fn().mockResolvedValue(true);

      window.sideflow = {
        isElectron: true,
        setClipboardMonitor: setClipboardMonitorMock,
        writeClipboardText: writeClipboardTextMock,
        onClipboardTextCaptured: (
          cb: (p: { text: string; capturedAt: number }) => void
        ) => {
          clipboardCapturedCb = cb;
          return () => {
            clipboardCapturedCb = null;
          };
        },
      } as unknown as typeof window.sideflow;

      render(<App />);

      // Open Settings tab and toggle Local Clipboard History ON
      fireEvent.click(document.getElementById('tab-btn-settings')!);
      const toggle = await screen.findByTestId(
        'setting-clipboard-history-enabled'
      );
      expect(toggle).not.toBeChecked();
      fireEvent.click(toggle);

      await waitFor(() => {
        expect(setClipboardMonitorMock).toHaveBeenLastCalledWith({
          enabled: true,
          paused: false,
        });
      });

      // Emit captured clipboard snippet via IPC event
      act(() => {
        clipboardCapturedCb?.({
          text: 'kubectl logs deploy/sideflow -f',
          capturedAt: Date.now(),
        });
        clipboardCapturedCb?.({
          text: 'ghp_1234567890abcdefghijklmnopqrstuvwxyz',
          capturedAt: Date.now(),
        });
      });

      // Open Ctrl+K Command Palette and switch to Clipboard filter tab
      fireEvent.click(screen.getByTestId('open-command-palette-btn'));
      const clipboardTab = await screen.findByTestId('cmd-filter-clipboard');
      expect(clipboardTab).toHaveTextContent('Clipboard1');
      fireEvent.click(clipboardTab);

      expect(
        screen.getByText('kubectl logs deploy/sideflow -f')
      ).toBeInTheDocument();

      // Pin the snippet from the palette footer controls
      fireEvent.click(screen.getByTestId('cmd-clipboard-pin-btn'));
      expect(
        within(screen.getByTestId('command-palette-modal')).getByText('Pinned')
      ).toBeInTheDocument();

      // Unpin, then re-open Ctrl+K -> Copy Snippet via Enter writes to Electron clipboard
      fireEvent.click(screen.getByTestId('cmd-clipboard-pin-btn'));
      const paletteInput = screen.getByTestId('command-palette-input');
      fireEvent.keyDown(paletteInput, { key: 'Enter' });

      await waitFor(() => {
        expect(writeClipboardTextMock).toHaveBeenCalledWith(
          'kubectl logs deploy/sideflow -f'
        );
      });

      // Clear Unpinned in Settings emits an Undo toast that restores it
      const clearBtn = await screen.findByTestId('clipboard-clear-unpinned-btn');
      fireEvent.click(clearBtn);
      const undoBtn = await screen.findByTestId('toast-undo-btn');
      fireEvent.click(undoBtn);

      // Re-open Ctrl+K and Save as Note
      fireEvent.click(screen.getByTestId('open-command-palette-btn'));
      fireEvent.click(await screen.findByTestId('cmd-filter-clipboard'));
      fireEvent.click(screen.getByTestId('cmd-clipboard-save-note-btn'));

      await waitFor(() => {
        expect(
          screen.getByLabelText(/Note Title/i)
        ).toHaveValue('kubectl logs deploy/sideflow -f');
      });
    });
  });
});

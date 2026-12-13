import * as fs from 'node:fs';
import * as path from 'node:path';
import { isUncPath } from './updateVerifier';

export const MAX_WATCHED_FOLDERS = 16;
export const DEFAULT_WATCH_DEBOUNCE_MS = 400;

export type FolderWatchFn = (
  folderPath: string,
  listener: () => void
) => fs.FSWatcher;

export interface FolderWatcherManagerOptions {
  watchFn?: FolderWatchFn;
  debounceMs?: number;
  maxWatchers?: number;
  platform?: NodeJS.Platform;
  onFolderChanged: (folderPath: string) => void;
}

interface ActiveWatcherEntry {
  key: string;
  displayPath: string;
  watcher: fs.FSWatcher;
  timer: ReturnType<typeof setTimeout> | null;
}

/**
 * Normalizes a directory path into a canonical lookup key and safe resolved path,
 * returning null for empty strings or SMB/UNC targets.
 */
function normalizeWatchTarget(
  rawPath: unknown,
  platform: NodeJS.Platform
): { key: string; displayPath: string } | null {
  if (typeof rawPath !== 'string') return null;
  const trimmed = rawPath.trim().replace(/[\\/]+$/, '');
  if (!trimmed || isUncPath(trimmed)) return null;

  const resolved =
    platform === 'win32'
      ? path.win32.resolve(trimmed).replace(/[\\/]+$/, '')
      : path.resolve(trimmed).replace(/\/+$/, '') || '/';

  if (!resolved || isUncPath(resolved)) return null;
  const key = platform === 'win32' ? resolved.toLowerCase() : resolved;
  return { key, displayPath: resolved };
}

/**
 * Manages debounced `fs.watch` subscriptions for Live Folder-View Dock drawers,
 * enforcing UNC rejection, capped watcher counts, safe error cleanup, and disposal.
 */
export class FolderWatcherManager {
  private readonly watchFn: FolderWatchFn;
  private readonly debounceMs: number;
  private readonly maxWatchers: number;
  private readonly platform: NodeJS.Platform;
  private readonly onFolderChanged: (folderPath: string) => void;
  private readonly entries = new Map<string, ActiveWatcherEntry>();
  private disposed = false;

  constructor(options: FolderWatcherManagerOptions) {
    this.watchFn =
      options.watchFn ??
      ((folderPath, listener) =>
        fs.watch(folderPath, { persistent: false }, listener));
    this.debounceMs = Math.max(
      0,
      options.debounceMs ?? DEFAULT_WATCH_DEBOUNCE_MS
    );
    this.maxWatchers = Math.max(
      1,
      Math.min(MAX_WATCHED_FOLDERS, options.maxWatchers ?? MAX_WATCHED_FOLDERS)
    );
    this.platform = options.platform ?? process.platform;
    this.onFolderChanged = options.onFolderChanged;
  }

  private closeEntry(key: string): void {
    const existing = this.entries.get(key);
    if (!existing) return;
    this.entries.delete(key);
    if (existing.timer !== null) {
      clearTimeout(existing.timer);
      existing.timer = null;
    }
    try {
      existing.watcher.close();
    } catch {
      // ignore watcher close errors on deleted/unmounted directories
    }
  }

  private scheduleNotify(key: string): void {
    const entry = this.entries.get(key);
    if (!entry || this.disposed) return;
    if (entry.timer !== null) {
      clearTimeout(entry.timer);
    }
    entry.timer = setTimeout(() => {
      entry.timer = null;
      if (this.disposed || !this.entries.has(key)) return;
      this.onFolderChanged(entry.displayPath);
    }, this.debounceMs);
  }

  setWatchedPaths(paths: string[]): number {
    if (this.disposed || !Array.isArray(paths)) {
      return this.entries.size;
    }

    const desired = new Map<string, string>();
    for (const raw of paths) {
      const target = normalizeWatchTarget(raw, this.platform);
      if (!target) continue;
      if (!desired.has(target.key)) {
        desired.set(target.key, target.displayPath);
        if (desired.size >= this.maxWatchers) break;
      }
    }

    // Close removed watchers first so slots are freed immediately
    for (const activeKey of Array.from(this.entries.keys())) {
      if (!desired.has(activeKey)) {
        this.closeEntry(activeKey);
      }
    }

    // Open watchers for newly registered paths
    for (const [key, displayPath] of desired.entries()) {
      if (this.entries.size >= this.maxWatchers) break;
      if (this.entries.has(key)) continue;

      try {
        const watcher = this.watchFn(displayPath, () => {
          this.scheduleNotify(key);
        });
        if (!watcher) continue;

        const entry: ActiveWatcherEntry = {
          key,
          displayPath,
          watcher,
          timer: null,
        };
        this.entries.set(key, entry);

        if (typeof watcher.on === 'function') {
          watcher.on('error', () => {
            this.closeEntry(key);
          });
        }
      } catch {
        // Ignore inaccessible or deleted directory without throwing
      }
    }

    return this.entries.size;
  }

  getWatchedCount(): number {
    return this.entries.size;
  }

  dispose(): void {
    this.disposed = true;
    for (const key of Array.from(this.entries.keys())) {
      this.closeEntry(key);
    }
  }
}

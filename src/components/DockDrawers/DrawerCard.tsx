import React, { useRef, useState } from 'react';
import {
  Folder,
  FolderOpen,
  FolderSync,
  ArrowUpDown,
  Plus,
  Trash2,
  Pencil,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Play,
  UploadCloud,
  SearchX,
  MoreHorizontal,
  AlertTriangle,
} from 'lucide-react';
import {
  AppDrawer,
  AppItem,
  DockHoverEffect,
  DockIconSize,
  DrawerSortMode,
} from '../../types/sideflow';
import { FloatingPortal } from '../FloatingPortal';
import { AppTile } from './AppTile';
import {
  isAppProcessRunning,
  parseDroppedShortcutItems,
} from '../../utils/fileMeta';

interface DrawerCardProps {
  drawer: AppDrawer;
  filteredApps: AppItem[];
  isFiltering?: boolean;
  effectiveCollapsed?: boolean;
  otherDrawers?: { id: string; title: string }[];
  canDeleteDrawer?: boolean;
  isLocked?: boolean;
  dockEffect?: DockHoverEffect;
  dockIconSize?: DockIconSize;
  runningProcesses?: string[];
  launchedAppIds?: string[];
  quickHotkeyMap?: Record<string, string>;
  onToggleCollapse: (drawerId: string) => void;
  onDeleteDrawer: (drawerId: string) => void;
  onRenameDrawer: (drawerId: string, newTitle: string) => void;
  onChangeSort?: (drawerId: string, sortBy: DrawerSortMode) => void;
  onSyncFolder?: (drawerId: string) => void;
  onRelinkFolder?: (drawerId: string) => void;
  folderError?: string;
  onClearFolderError?: (drawerId: string) => void;
  onBrowseFiles: (drawerId: string) => void;
  onDropItems: (drawerId: string, newApps: AppItem[]) => void;
  onLaunchApp: (app: AppItem, drawerId: string) => void;
  onLaunchWithFile?: (
    app: AppItem,
    filePath: string,
    fileName: string
  ) => void;
  onReorderApp?: (
    sourceDrawerId: string,
    draggedAppId: string,
    targetDrawerId: string,
    targetAppId?: string
  ) => void;
  onMoveAppInDrawer?: (
    drawerId: string,
    appId: string,
    direction: 'left' | 'right'
  ) => void;
  onDeleteApp: (drawerId: string, appId: string) => void;
  onEditApp: (app: AppItem, drawerId: string) => void;
  onLaunchAll?: (drawerId: string, apps: AppItem[]) => void;
  onToggleFavoriteApp?: (drawerId: string, appId: string) => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onMoveDrawer?: (drawerId: string, direction: 'up' | 'down') => void;
}

export const DrawerCard: React.FC<DrawerCardProps> = React.memo(({
  drawer,
  filteredApps,
  isFiltering = false,
  effectiveCollapsed,
  otherDrawers = [],
  canDeleteDrawer = true,
  isLocked = false,
  dockEffect = 'zoom',
  dockIconSize = 'normal',
  runningProcesses = [],
  launchedAppIds = [],
  quickHotkeyMap = {},
  onToggleCollapse,
  onDeleteDrawer,
  onRenameDrawer,
  onChangeSort,
  onSyncFolder,
  onRelinkFolder,
  folderError,
  onClearFolderError,
  onBrowseFiles,
  onDropItems,
  onLaunchApp,
  onLaunchWithFile,
  onReorderApp,
  onMoveAppInDrawer,
  onDeleteApp,
  onEditApp,
  onLaunchAll,
  onToggleFavoriteApp,
  canMoveUp = false,
  canMoveDown = false,
  onMoveDrawer,
}) => {
  const [isDragOver, setIsDragOver] = useState(false);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(drawer.title);
  const [isActionsMenuOpen, setIsActionsMenuOpen] = useState(false);
  const actionsMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const isCollapsed =
    typeof effectiveCollapsed === 'boolean'
      ? effectiveCollapsed
      : drawer.collapsed;

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) {
      const hasInternal = e.dataTransfer.types?.includes(
        'application/x-sideflow-app'
      );
      e.dataTransfer.dropEffect = hasInternal ? 'move' : 'copy';
    }
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const related = e.relatedTarget as Node | null;
    if (!related || !e.currentTarget.contains(related)) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    // 1. Check for internal AppTile drag-and-drop across drawers
    const internalPayload = e.dataTransfer?.getData('application/x-sideflow-app');
    if (internalPayload) {
      if (isLocked || !onReorderApp) return;
      try {
        const parsed = JSON.parse(internalPayload) as {
          appId?: string;
          sourceDrawerId?: string;
        };
        if (parsed.appId && parsed.sourceDrawerId) {
          onReorderApp(parsed.sourceDrawerId, parsed.appId, drawer.id);
        }
      } catch {
        // Ignore malformed drag payload
      }
      return;
    }

    // 2. Parse Taskbar, Start Menu, Desktop shortcut, or file drops and populate shortcut/application image
    const newApps = parseDroppedShortcutItems(e.dataTransfer);
    if (newApps.length > 0) {
      onDropItems(drawer.id, newApps);
    }
  };

  const commitTitleRename = () => {
    setIsEditingTitle(false);
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== drawer.title) {
      onRenameDrawer(drawer.id, trimmed);
    } else {
      setTitleDraft(drawer.title);
    }
  };

  const currentSort: DrawerSortMode = drawer.sortBy || 'manual';
  const cycleSortMode = () => {
    if (!onChangeSort) return;
    const nextSort: DrawerSortMode =
      currentSort === 'manual'
        ? 'name'
        : currentSort === 'name'
        ? 'type'
        : 'manual';
    onChangeSort(drawer.id, nextSort);
  };

  const gridColsClass =
    dockIconSize === 'compact'
      ? 'cq-drawer-compact'
      : dockIconSize === 'large'
      ? 'cq-drawer-large'
      : 'cq-drawer-normal';

  return (
    <div
      data-testid={`drawer-card-${drawer.id}`}
      data-drawer-id={drawer.id}
      onDragOver={handleDragOver}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`rounded-2xl bg-panel-card border border-slate-800/90 overflow-hidden transition relative ${
        isDragOver ? 'drawer-drop-active' : ''
      }`}
    >
      {/* Un-nested Drawer Header Row (WCAG 4.1.2) */}
      <div className="px-3.5 py-2 bg-slate-900/60 border-b border-slate-800/60 flex flex-wrap items-center justify-between gap-2">
        {isEditingTitle ? (
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {isCollapsed ? (
              <Folder className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            ) : (
              <FolderOpen className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            )}
            <input
              type="text"
              aria-label="Edit drawer title"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={commitTitleRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitTitleRename();
                  window.requestAnimationFrame(() => {
                    document
                      .querySelector<HTMLElement>(
                        `[data-testid="drawer-toggle-${drawer.id}"]`
                      )
                      ?.focus();
                  });
                }
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setTitleDraft(drawer.title);
                  setIsEditingTitle(false);
                  window.requestAnimationFrame(() => {
                    document
                      .querySelector<HTMLElement>(
                        `[data-testid="drawer-toggle-${drawer.id}"]`
                      )
                      ?.focus();
                  });
                }
              }}
              autoFocus
              className="flex-1 min-w-0 bg-slate-950 text-xs font-semibold text-white px-2 py-1 rounded-lg border border-indigo-500"
            />
          </div>
        ) : (
          <button
            type="button"
            data-testid={`drawer-toggle-${drawer.id}`}
            aria-expanded={!isCollapsed}
            aria-label={`${drawer.title} drawer (${filteredApps.length} apps)`}
            onClick={() => onToggleCollapse(drawer.id)}
            onDoubleClick={(e) => {
              e.stopPropagation();
              setTitleDraft(drawer.title);
              setIsEditingTitle(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'F2') {
                e.preventDefault();
                setTitleDraft(drawer.title);
                setIsEditingTitle(true);
              }
            }}
            title="Click to expand/collapse • Double-click or F2 to rename"
            className="flex items-center gap-2 min-w-0 flex-1 text-left min-h-[28px] py-1 rounded-lg hover:text-white transition cursor-pointer"
          >
            {isCollapsed ? (
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            )}
            {isCollapsed ? (
              <Folder className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            ) : (
              <FolderOpen className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            )}
            <span className="text-xs font-semibold text-white truncate">
              {drawer.title}
            </span>
            <span className="text-xs px-1.5 py-0.5 rounded-full bg-slate-800 text-slate-300 font-mono shrink-0">
              {filteredApps.length}
            </span>
            {drawer.folderPath && (
              <span
                title={`ObjectDock Folder-View synced to: ${drawer.folderPath}`}
                className="cq-show-440 text-xs px-1.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono max-w-[140px]"
              >
                <span className="truncate">Folder: {drawer.folderPath}</span>
              </span>
            )}
          </button>
        )}

        <div className="flex items-center gap-1.5 shrink-0">
          {onLaunchAll && filteredApps.length > 0 && (
            <button
              type="button"
              data-testid={`drawer-launch-all-${drawer.id}`}
              onClick={() => onLaunchAll(drawer.id, filteredApps)}
              aria-label={`Launch all apps in ${drawer.title}`}
              title={`Launch all ${filteredApps.length} apps in "${drawer.title}"`}
              className="min-w-[28px] min-h-[28px] sf-coarse-target px-2 py-0.5 rounded-lg bg-indigo-600/25 hover:bg-indigo-600/40 border border-indigo-500/40 text-xs text-indigo-200 hover:text-white flex items-center justify-center gap-1 transition"
            >
              <Play className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
              <span className="cq-show-440">Launch All</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onBrowseFiles(drawer.id)}
            aria-label={`Add files to ${drawer.title}`}
            title="Browse & Add Local Files or Shortcuts to this Drawer"
            className="min-w-[28px] min-h-[28px] sf-coarse-target px-2 py-0.5 rounded-lg bg-slate-800/90 hover:bg-indigo-600/30 border border-slate-500/80 hover:border-indigo-500/40 text-xs text-slate-200 hover:text-indigo-200 flex items-center justify-center gap-1 transition"
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
            <span className="cq-show-440">Add</span>
          </button>

          {/* Desktop-first secondary actions (hidden below 420px via .cq-hide-420; always visible in jsdom) */}
          <div className="cq-hide-420 flex items-center gap-1.5">
            {drawer.folderPath && onSyncFolder && (
              <button
                type="button"
                onClick={() => onSyncFolder(drawer.id)}
                aria-label={`Sync folder for ${drawer.title}`}
                title={`Refresh Live Folder (${drawer.folderPath})`}
                className="min-w-[28px] min-h-[28px] sf-coarse-target px-2 py-0.5 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-500/30 text-xs text-emerald-300 flex items-center justify-center gap-1 transition"
              >
                <FolderSync className="w-3 h-3" aria-hidden="true" />
                <span className="cq-show-440">Sync</span>
              </button>
            )}
            {onChangeSort && (
              <button
                type="button"
                onClick={cycleSortMode}
                aria-label={`Sort ${drawer.title} drawer`}
                title={`Sort order: ${currentSort.toUpperCase()} (Click to cycle Manual / Name / Type)`}
                className={`min-w-[28px] min-h-[28px] sf-coarse-target px-2 py-0.5 rounded-lg border text-xs flex items-center justify-center gap-1 transition ${
                  currentSort !== 'manual'
                    ? 'bg-indigo-600/25 border-indigo-500/40 text-indigo-200'
                    : 'bg-slate-800/90 border-slate-500/80 text-slate-300 hover:text-indigo-200'
                }`}
              >
                <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                <span className="cq-show-440 capitalize">{currentSort}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setTitleDraft(drawer.title);
                setIsEditingTitle(true);
              }}
              aria-label={`Rename ${drawer.title} drawer`}
              title="Rename Drawer (F2)"
              className="min-w-[28px] min-h-[28px] sf-coarse-target rounded-lg flex items-center justify-center text-slate-400 hover:text-indigo-300 hover:bg-slate-800 border border-transparent hover:border-slate-500/80 transition"
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            {onMoveDrawer && !isLocked && (canMoveUp || canMoveDown) && (
              <>
                <button
                  type="button"
                  data-testid={`drawer-move-up-${drawer.id}`}
                  disabled={!canMoveUp}
                  onClick={() => onMoveDrawer(drawer.id, 'up')}
                  aria-label={`Move ${drawer.title} drawer up`}
                  title="Move Drawer Up"
                  className="min-w-[28px] min-h-[28px] sf-coarse-target rounded-lg flex items-center justify-center text-slate-400 hover:text-indigo-300 hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition"
                >
                  <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  data-testid={`drawer-move-down-${drawer.id}`}
                  disabled={!canMoveDown}
                  onClick={() => onMoveDrawer(drawer.id, 'down')}
                  aria-label={`Move ${drawer.title} drawer down`}
                  title="Move Drawer Down"
                  className="min-w-[28px] min-h-[28px] sf-coarse-target rounded-lg flex items-center justify-center text-slate-400 hover:text-indigo-300 hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition"
                >
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </>
            )}
            <button
              type="button"
              disabled={!canDeleteDrawer || isLocked}
              onClick={() => onDeleteDrawer(drawer.id)}
              aria-label={`Delete ${drawer.title}`}
              title={
                isLocked
                  ? 'Unlock dock icons to delete drawers'
                  : canDeleteDrawer
                  ? 'Delete Drawer'
                  : 'Cannot delete the last remaining drawer'
              }
              className="min-w-[28px] min-h-[28px] sf-coarse-target rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-400 hover:bg-rose-950/40 disabled:opacity-30 disabled:pointer-events-none transition"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Narrow-Panel Drawer Overflow Menu Trigger (< 420px via .cq-show-below-420) */}
          <button
            ref={actionsMenuBtnRef}
            type="button"
            data-testid={`drawer-actions-menu-${drawer.id}`}
            aria-label={`More actions for ${drawer.title} drawer`}
            aria-haspopup="menu"
            aria-expanded={isActionsMenuOpen}
            onClick={() => setIsActionsMenuOpen((prev) => !prev)}
            className="cq-show-below-420 min-w-[28px] min-h-[28px] sf-coarse-target rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-500/80 text-slate-200 hover:text-white items-center justify-center transition"
          >
            <MoreHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <FloatingPortal
            isOpen={isActionsMenuOpen}
            anchorRef={actionsMenuBtnRef}
            returnFocusRef={actionsMenuBtnRef}
            placement="bottom-end"
            onClose={() => setIsActionsMenuOpen(false)}
            autoFocusFirst
            trapFocus
            closeOnOutsidePointerDown
            role="menu"
            ariaLabel={`${drawer.title} drawer actions`}
            dataTestId={`drawer-actions-popover-${drawer.id}`}
            className="min-w-[172px] rounded-xl bg-slate-900 border border-slate-500/80 shadow-2xl p-1.5 space-y-0.5 text-xs"
          >
            {drawer.folderPath && onSyncFolder && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsActionsMenuOpen(false);
                  onSyncFolder(drawer.id);
                }}
                className="w-full min-h-[32px] px-2.5 py-1.5 rounded-lg text-left text-emerald-300 hover:bg-emerald-950/60 flex items-center gap-2 transition"
              >
                <FolderSync className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Sync Folder</span>
              </button>
            )}
            {onChangeSort && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsActionsMenuOpen(false);
                  cycleSortMode();
                }}
                className="w-full min-h-[32px] px-2.5 py-1.5 rounded-lg text-left text-slate-100 hover:bg-slate-800 flex items-center gap-2 transition"
              >
                <ArrowUpDown className="w-3.5 h-3.5 text-indigo-300 shrink-0" aria-hidden="true" />
                <span>Sort ({currentSort})</span>
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsActionsMenuOpen(false);
                setTitleDraft(drawer.title);
                setIsEditingTitle(true);
              }}
              className="w-full min-h-[32px] px-2.5 py-1.5 rounded-lg text-left text-slate-100 hover:bg-slate-800 flex items-center gap-2 transition"
            >
              <Pencil className="w-3.5 h-3.5 text-indigo-300 shrink-0" aria-hidden="true" />
              <span>Rename Drawer</span>
            </button>
            {onMoveDrawer && !isLocked && (canMoveUp || canMoveDown) && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!canMoveUp}
                  onClick={() => {
                    setIsActionsMenuOpen(false);
                    onMoveDrawer(drawer.id, 'up');
                  }}
                  className="w-full min-h-[32px] px-2.5 py-1.5 rounded-lg text-left text-slate-100 hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-2 transition"
                >
                  <ChevronUp className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
                  <span>Move Up</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!canMoveDown}
                  onClick={() => {
                    setIsActionsMenuOpen(false);
                    onMoveDrawer(drawer.id, 'down');
                  }}
                  className="w-full min-h-[32px] px-2.5 py-1.5 rounded-lg text-left text-slate-100 hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-2 transition"
                >
                  <ChevronDown className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
                  <span>Move Down</span>
                </button>
              </>
            )}
            <button
              type="button"
              role="menuitem"
              disabled={!canDeleteDrawer || isLocked}
              onClick={() => {
                setIsActionsMenuOpen(false);
                onDeleteDrawer(drawer.id);
              }}
              className="w-full min-h-[32px] px-2.5 py-1.5 rounded-lg text-left text-rose-300 hover:bg-rose-950/60 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-2 transition"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-400 shrink-0" aria-hidden="true" />
              <span>Delete Drawer</span>
            </button>
          </FloatingPortal>
        </div>
      </div>

      {folderError && (
        <div
          role="alert"
          data-testid={`drawer-folder-error-${drawer.id}`}
          className="px-3.5 py-2 bg-rose-950/50 border-b border-rose-500/30 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-200"
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <AlertTriangle
              className="w-3.5 h-3.5 text-rose-400 shrink-0"
              aria-hidden="true"
            />
            <span className="break-words">{folderError}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onSyncFolder && (
              <button
                type="button"
                data-testid={`drawer-folder-retry-${drawer.id}`}
                onClick={() => onSyncFolder(drawer.id)}
                className="min-h-[24px] sf-coarse-target px-2 py-0.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-xs font-medium text-white transition"
              >
                Retry
              </button>
            )}
            <button
              type="button"
              data-testid={`drawer-folder-browse-${drawer.id}`}
              onClick={() =>
                onRelinkFolder
                  ? onRelinkFolder(drawer.id)
                  : onBrowseFiles(drawer.id)
              }
              className="min-h-[24px] sf-coarse-target px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-500/80 text-xs text-slate-200 transition"
            >
              Browse
            </button>
            {onClearFolderError && (
              <button
                type="button"
                data-testid={`drawer-folder-dismiss-${drawer.id}`}
                aria-label={`Dismiss folder error for ${drawer.title}`}
                onClick={() => onClearFolderError(drawer.id)}
                className="min-h-[24px] sf-coarse-target px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 hover:text-white transition"
              >
                Dismiss
              </button>
            )}
          </div>
        </div>
      )}

      {!isCollapsed && (
        <div className={`px-3 pt-4 pb-3 grid ${gridColsClass}`}>
          {filteredApps.length > 0 ? (
            filteredApps.map((app, idx) => (
              <AppTile
                key={app.id}
                app={app}
                drawerId={drawer.id}
                isLocked={isLocked}
                isRunning={isAppProcessRunning(
                  app,
                  runningProcesses,
                  launchedAppIds
                )}
                hotkeyBadge={app.hotkey || quickHotkeyMap[app.id]}
                dockEffect={dockEffect}
                dockIconSize={dockIconSize}
                canMoveLeft={idx > 0}
                canMoveRight={idx < filteredApps.length - 1}
                otherDrawers={otherDrawers}
                onLaunch={onLaunchApp}
                onLaunchWithFile={onLaunchWithFile}
                onReorderApp={onReorderApp}
                onMoveAppInDrawer={onMoveAppInDrawer}
                onDelete={onDeleteApp}
                onEdit={onEditApp}
                onToggleFavorite={onToggleFavoriteApp}
              />
            ))
          ) : isFiltering && drawer.apps.length > 0 ? (
            <div className="col-span-full rounded-xl py-4 px-3 text-center bg-slate-900/20 border border-slate-800/60">
              <SearchX
                className="w-4 h-4 text-slate-400 mx-auto mb-1"
                aria-hidden="true"
              />
              <p className="text-xs text-slate-400">
                No apps in <span className="text-slate-300">{drawer.title}</span> match
                your filter
              </p>
            </div>
          ) : (
            <button
              type="button"
              aria-label={`Browse files to add to ${drawer.title}`}
              onClick={() => onBrowseFiles(drawer.id)}
              className="w-full col-span-full border border-dashed border-slate-700/80 hover:border-indigo-500/60 rounded-xl py-5 px-3 text-center cursor-pointer transition bg-slate-900/30 hover:bg-indigo-950/20"
            >
              <UploadCloud
                className="w-5 h-5 text-indigo-400 mx-auto mb-1"
                aria-hidden="true"
              />
              <p className="text-xs font-medium text-slate-300">
                Drag &amp; drop local apps, shortcuts, or files here
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                Or click to browse your computer
              </p>
            </button>
          )}
        </div>
      )}
    </div>
  );
});

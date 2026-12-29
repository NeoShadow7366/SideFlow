import React, { useRef, useState } from 'react';
import {
  X,
  Pencil,
  Star,
  MoreVertical,
  Play,
  ArrowLeft,
  ArrowRight,
  FolderOpen,
  Folder,
  ChevronRight,
} from 'lucide-react';
import {
  AccentColor,
  AppItem,
  DockHoverEffect,
  DockIconSize,
} from '../../types/sideflow';
import { DynamicIcon } from '../DynamicIcon';
import { FloatingPortal } from '../FloatingPortal';
import { acquireModalOpenGuard } from '../Modal';
import {
  extractFilenameFromPath,
  isSafeAppIconUrl,
  resolveDroppedFilePath,
} from '../../utils/fileMeta';

export const colorMap: Record<AccentColor, string> = {
  indigo: 'bg-indigo-500/20 border-indigo-500/40 text-indigo-300',
  cyan: 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300',
  emerald: 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300',
  amber: 'bg-amber-500/20 border-amber-500/40 text-amber-300',
  rose: 'bg-rose-500/20 border-rose-500/40 text-rose-300',
  purple: 'bg-purple-500/20 border-purple-500/40 text-purple-300',
};

interface AppTileProps {
  app: AppItem;
  drawerId: string;
  isLocked?: boolean;
  isRunning?: boolean;
  hotkeyBadge?: string;
  dockEffect?: DockHoverEffect;
  dockIconSize?: DockIconSize;
  canMoveLeft?: boolean;
  canMoveRight?: boolean;
  otherDrawers?: { id: string; title: string }[];
  onLaunch: (app: AppItem, drawerId: string) => void;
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
  onDelete: (drawerId: string, appId: string) => void;
  onEdit?: (app: AppItem, drawerId: string) => void;
  onToggleFavorite?: (drawerId: string, appId: string) => void;
}

export const AppTile: React.FC<AppTileProps> = React.memo(({
  app,
  drawerId,
  isLocked = false,
  isRunning = false,
  hotkeyBadge,
  dockEffect = 'zoom',
  dockIconSize = 'normal',
  canMoveLeft = false,
  canMoveRight = false,
  otherDrawers = [],
  onLaunch,
  onLaunchWithFile,
  onReorderApp,
  onMoveAppInDrawer,
  onDelete,
  onEdit,
  onToggleFavorite,
}) => {
  const [isDragOverTile, setIsDragOverTile] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [isMoveToDrawerOpen, setIsMoveToDrawerOpen] = useState(false);
  const [menuAnchorPoint, setMenuAnchorPoint] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [menuReturnFocus, setMenuReturnFocus] = useState<'launch' | 'more'>(
    'more'
  );
  const moreBtnRef = useRef<HTMLButtonElement | null>(null);
  const launchBtnRef = useRef<HTMLButtonElement | null>(null);
  const openWithFileInputRef = useRef<HTMLInputElement | null>(null);
  const styleClass = colorMap[app.color] || colorMap.indigo;
  const safeCustomIconUrl = isSafeAppIconUrl(app.customIconUrl)
    ? app.customIconUrl
    : undefined;

  const effectClass =
    dockEffect === 'swing'
      ? 'dock-effect-swing'
      : dockEffect === 'glow'
      ? 'dock-effect-glow'
      : dockEffect === 'none'
      ? 'dock-effect-none'
      : '';

  const boxSizeClass =
    dockIconSize === 'compact'
      ? 'w-9 h-9 rounded-xl'
      : dockIconSize === 'large'
      ? 'w-14 h-14 rounded-2xl'
      : 'w-11 h-11 rounded-2xl';

  const iconSizeClass =
    dockIconSize === 'compact'
      ? 'w-4 h-4'
      : dockIconSize === 'large'
      ? 'w-7 h-7'
      : 'w-5 h-5';

  const handleDragStart = (e: React.DragEvent<HTMLDivElement>) => {
    const targetEl = e.target as HTMLElement | null;
    if (
      isLocked ||
      targetEl?.closest?.('[data-tile-actions="true"]')
    ) {
      e.preventDefault();
      return;
    }
    e.stopPropagation();
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData(
        'application/x-sideflow-app',
        JSON.stringify({ appId: app.id, sourceDrawerId: drawerId })
      );
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragOverTile) {
      setIsDragOverTile(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const related = e.relatedTarget as Node | null;
    if (!related || !e.currentTarget.contains(related)) {
      setIsDragOverTile(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    const internalPayload = e.dataTransfer?.getData('application/x-sideflow-app');
    if (internalPayload) {
      e.preventDefault();
      e.stopPropagation();
      setIsDragOverTile(false);
      if (isLocked || !onReorderApp) return;
      try {
        const parsed = JSON.parse(internalPayload) as {
          appId?: string;
          sourceDrawerId?: string;
        };
        if (
          parsed.appId &&
          parsed.sourceDrawerId &&
          (parsed.appId !== app.id || parsed.sourceDrawerId !== drawerId)
        ) {
          onReorderApp(parsed.sourceDrawerId, parsed.appId, drawerId, app.id);
        }
      } catch {
        // Ignore malformed drag payload
      }
      return;
    }

    const files = e.dataTransfer?.files;
    if (files && files.length > 0 && onLaunchWithFile) {
      e.preventDefault();
      e.stopPropagation();
      setIsDragOverTile(false);
      const firstFile = files[0];
      const filePath = resolveDroppedFilePath(firstFile);
      onLaunchWithFile(app, filePath, firstFile.name);
      return;
    }

    setIsDragOverTile(false);
  };

  const handleOpenFileWithClick = async () => {
    setIsMoreMenuOpen(false);
    setIsMoveToDrawerOpen(false);
    if (!onLaunchWithFile) return;
    if (window.sideflow?.openFileDialog) {
      const releaseBlurGuard = acquireModalOpenGuard();
      let picked: string[] | null | undefined;
      try {
        picked = await window.sideflow.openFileDialog();
      } finally {
        releaseBlurGuard();
      }
      if (!picked || picked.length === 0) return;
      const filePath = picked[0];
      const fileName = extractFilenameFromPath(filePath);
      onLaunchWithFile(app, filePath, fileName);
      return;
    }
    if (openWithFileInputRef.current) {
      openWithFileInputRef.current.value = '';
      openWithFileInputRef.current.click();
    }
  };

  return (
    <div
      draggable={!isLocked}
      data-testid={`app-tile-${app.id}`}
      data-app-cmd={app.cmd}
      title={`${app.name} — ${app.cmd}`}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setMenuAnchorPoint({ x: e.clientX, y: e.clientY });
        setMenuReturnFocus('launch');
        setIsMoveToDrawerOpen(false);
        setIsMoreMenuOpen(true);
      }}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`dock-item ${effectClass} group relative rounded-2xl bg-slate-900/90 hover:bg-slate-800/90 border transition ${
        isDragOverTile
          ? 'border-indigo-400 ring-2 ring-indigo-500/40 bg-indigo-950/30'
          : 'border-slate-800 hover:border-slate-600'
      }`}
    >
      {/* Primary Un-Nested Launch Button (WCAG 4.1.2 — Shift+F10/ContextMenu for Actions, Delete to Remove) */}
      <button
        ref={launchBtnRef}
        type="button"
        aria-label={`Launch ${app.name}`}
        aria-describedby={isRunning ? `running-status-${app.id}` : undefined}
        aria-keyshortcuts="Shift+F10 Delete f Alt+ArrowLeft Alt+ArrowRight"
        title={`${app.name} — ${app.cmd}`}
        onClick={() => onLaunch(app, drawerId)}
        onKeyDown={(e) => {
          if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
            e.preventDefault();
            e.stopPropagation();
            const rect = launchBtnRef.current?.getBoundingClientRect();
            setMenuAnchorPoint(
              rect
                ? { x: rect.left + rect.width / 2, y: rect.bottom }
                : null
            );
            setMenuReturnFocus('launch');
            setIsMoveToDrawerOpen(false);
            setIsMoreMenuOpen(true);
          } else if (e.key === 'Delete' && !isLocked) {
            e.preventDefault();
            e.stopPropagation();
            onDelete(drawerId, app.id);
          } else if (
            (e.key === 'f' || e.key === 'F') &&
            !e.ctrlKey &&
            !e.altKey &&
            !e.metaKey &&
            onToggleFavorite
          ) {
            e.preventDefault();
            e.stopPropagation();
            onToggleFavorite(drawerId, app.id);
          } else if (
            e.altKey &&
            !e.ctrlKey &&
            !e.shiftKey &&
            !e.metaKey &&
            (e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
            onMoveAppInDrawer &&
            !isLocked
          ) {
            e.preventDefault();
            e.stopPropagation();
            onMoveAppInDrawer(
              drawerId,
              app.id,
              e.key === 'ArrowLeft' ? 'left' : 'right'
            );
          }
        }}
        className="w-full flex flex-col items-center p-3 rounded-2xl text-center cursor-pointer focus:outline-none"
      >
        {hotkeyBadge && (
          <span
            data-testid={`hotkey-badge-${app.id}`}
            title={`Quick Launch Shortcut: ${hotkeyBadge}`}
            className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-950/90 border border-slate-700/80 text-[10px] font-mono text-indigo-300 leading-none pointer-events-none"
          >
            {hotkeyBadge}
          </span>
        )}

        <div
          className={`relative ${boxSizeClass} border ${styleClass} flex items-center justify-center mb-2 shadow-inner overflow-hidden`}
        >
          {safeCustomIconUrl ? (
            <img
              src={safeCustomIconUrl}
              alt={`${app.name} icon`}
              data-testid={`custom-icon-${app.id}`}
              className={`${iconSizeClass} object-contain`}
            />
          ) : (
            <DynamicIcon
              name={app.icon || 'app-window'}
              className={iconSizeClass}
              aria-hidden="true"
            />
          )}
        </div>

        <div className="flex items-center justify-center gap-1 max-w-full">
          {isRunning && (
            <>
              <span
                data-testid={`running-indicator-${app.id}`}
                aria-hidden="true"
                title={`${app.name} is currently running`}
                className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)] shrink-0"
              />
              <span id={`running-status-${app.id}`} className="sr-only">
                Currently running
              </span>
            </>
          )}
          <span className="text-xs font-medium text-slate-100 line-clamp-2 break-words">
            {app.name}
          </span>
        </div>
      </button>

      {/* Sibling Quick-Action Overlay Buttons (Desktop-only via .sf-coarse-hide; >= 28x28px hit targets) */}
      <div
        data-tile-actions="true"
        draggable={false}
        onMouseDown={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        onDragStart={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className="sf-hover-reveal sf-coarse-hide absolute top-1 right-1 flex items-center gap-1.5 z-30"
      >
        {onToggleFavorite && (
          <button
            type="button"
            draggable={false}
            data-testid={`app-favorite-btn-${app.id}`}
            aria-pressed={Boolean(app.favorite)}
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggleFavorite(drawerId, app.id);
            }}
            aria-label={`${app.favorite ? 'Unstar' : 'Star'} ${app.name}`}
            title={`${app.favorite ? 'Remove from' : 'Pin to'} Quick Favorites`}
            className={`min-w-[28px] min-h-[28px] sf-coarse-target rounded-full bg-slate-950/95 border flex items-center justify-center shadow-md transition cursor-pointer ${
              app.favorite
                ? 'border-amber-400 text-amber-300 bg-amber-950/90'
                : 'border-slate-500/80 hover:border-amber-400 text-slate-300 hover:text-amber-300 hover:bg-amber-950/90'
            }`}
          >
            <Star
              className={`w-3 h-3 pointer-events-none ${
                app.favorite ? 'fill-current' : ''
              }`}
              aria-hidden="true"
            />
          </button>
        )}
        {onEdit && (
          <button
            type="button"
            draggable={false}
            data-testid={`edit-app-btn-${app.id}`}
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onEdit(app, drawerId);
            }}
            aria-label={`Edit ${app.name}`}
            title={`Edit ${app.name} (or Shift+F10 -> Edit)`}
            className="min-w-[28px] min-h-[28px] sf-coarse-target rounded-full bg-slate-950/95 border border-slate-500/80 hover:border-indigo-400 text-slate-300 hover:text-indigo-300 hover:bg-indigo-950/90 flex items-center justify-center shadow-md transition cursor-pointer"
          >
            <Pencil className="w-3 h-3 pointer-events-none" aria-hidden="true" />
          </button>
        )}
        {!isLocked && (
          <button
            type="button"
            draggable={false}
            data-testid={`remove-app-btn-${app.id}`}
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onDelete(drawerId, app.id);
            }}
            aria-label={`Remove ${app.name}`}
            title={`Remove ${app.name} (or press Delete)`}
            className="min-w-[28px] min-h-[28px] sf-coarse-target rounded-full bg-slate-950/95 border border-slate-500/80 hover:border-rose-400 text-slate-300 hover:text-rose-300 hover:bg-rose-950/90 flex items-center justify-center shadow-md transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5 pointer-events-none" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Hidden File Input for "Open File With..." Browser Fallback */}
      {onLaunchWithFile && (
        <input
          ref={openWithFileInputRef}
          type="file"
          tabIndex={-1}
          aria-hidden="true"
          data-testid={`app-open-with-input-${app.id}`}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const filePath = resolveDroppedFilePath(file);
            onLaunchWithFile(app, filePath, file.name);
            e.target.value = '';
          }}
        />
      )}

      {/* Touch / Coarse-Pointer Overflow Actions Button + FloatingPortal Menu (P-202, P-203, R1.7) */}
      <button
        ref={moreBtnRef}
        type="button"
        draggable={false}
        data-testid={`app-more-btn-${app.id}`}
        aria-label={`More actions for ${app.name}`}
        aria-haspopup="menu"
        aria-expanded={isMoreMenuOpen}
        onMouseDown={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setMenuAnchorPoint(null);
          setMenuReturnFocus('more');
          setIsMoveToDrawerOpen(false);
          setIsMoreMenuOpen((prev) => !prev);
        }}
        className="sf-coarse-only sf-coarse-target min-w-[28px] min-h-[28px] absolute bottom-1 right-1 rounded-full bg-slate-950/95 border border-slate-500/80 hover:border-indigo-400 text-slate-200 hover:text-white items-center justify-center shadow-md transition z-30 cursor-pointer"
      >
        <MoreVertical className="w-3.5 h-3.5 pointer-events-none" aria-hidden="true" />
      </button>

      <FloatingPortal
        isOpen={isMoreMenuOpen}
        anchorRef={moreBtnRef}
        anchorPoint={menuAnchorPoint}
        returnFocusRef={menuReturnFocus === 'launch' ? launchBtnRef : moreBtnRef}
        placement="bottom-end"
        onClose={() => {
          setIsMoreMenuOpen(false);
          setIsMoveToDrawerOpen(false);
        }}
        autoFocusFirst
        trapFocus
        closeOnOutsidePointerDown
        role="menu"
        ariaLabel={`${app.name} actions`}
        dataTestId={`app-more-menu-${app.id}`}
        className="min-w-[180px] rounded-xl bg-slate-900 border border-slate-500/80 shadow-2xl p-1.5 space-y-0.5 text-xs"
      >
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setIsMoreMenuOpen(false);
            onLaunch(app, drawerId);
          }}
          className="w-full min-h-[32px] sf-coarse-target px-2.5 py-1.5 rounded-lg text-left text-slate-100 hover:bg-indigo-600/30 flex items-center gap-2 transition"
        >
          <Play className="w-3.5 h-3.5 text-indigo-400 shrink-0" aria-hidden="true" />
          <span>Launch</span>
        </button>
        {onLaunchWithFile && (
          <button
            type="button"
            role="menuitem"
            data-testid={`app-open-with-btn-${app.id}`}
            onClick={() => void handleOpenFileWithClick()}
            className="w-full min-h-[32px] sf-coarse-target px-2.5 py-1.5 rounded-lg text-left text-slate-100 hover:bg-indigo-600/30 flex items-center gap-2 transition"
          >
            <FolderOpen className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
            <span>Open File With...</span>
          </button>
        )}
        {onToggleFavorite && (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setIsMoreMenuOpen(false);
              onToggleFavorite(drawerId, app.id);
            }}
            className="w-full min-h-[32px] sf-coarse-target px-2.5 py-1.5 rounded-lg text-left text-slate-100 hover:bg-amber-600/20 flex items-center gap-2 transition"
          >
            <Star
              className={`w-3.5 h-3.5 text-amber-400 shrink-0 ${
                app.favorite ? 'fill-current' : ''
              }`}
              aria-hidden="true"
            />
            <span>{app.favorite ? 'Unstar' : 'Star'}</span>
          </button>
        )}
        {onEdit && (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setIsMoreMenuOpen(false);
              onEdit(app, drawerId);
            }}
            className="w-full min-h-[32px] sf-coarse-target px-2.5 py-1.5 rounded-lg text-left text-slate-100 hover:bg-slate-800 flex items-center gap-2 transition"
          >
            <Pencil className="w-3.5 h-3.5 text-indigo-300 shrink-0" aria-hidden="true" />
            <span>Edit</span>
          </button>
        )}
        {onMoveAppInDrawer && !isLocked && (
          <>
            <button
              type="button"
              role="menuitem"
              disabled={!canMoveLeft}
              onClick={() => {
                setIsMoreMenuOpen(false);
                onMoveAppInDrawer(drawerId, app.id, 'left');
              }}
              className="w-full min-h-[32px] sf-coarse-target px-2.5 py-1.5 rounded-lg text-left text-slate-100 hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-2 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
              <span>Move Left</span>
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={!canMoveRight}
              onClick={() => {
                setIsMoreMenuOpen(false);
                onMoveAppInDrawer(drawerId, app.id, 'right');
              }}
              className="w-full min-h-[32px] sf-coarse-target px-2.5 py-1.5 rounded-lg text-left text-slate-100 hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-2 transition"
            >
              <ArrowRight className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
              <span>Move Right</span>
            </button>
          </>
        )}
        {onReorderApp && !isLocked && otherDrawers.length > 0 && (
          <div>
            <button
              type="button"
              role="menuitem"
              aria-expanded={isMoveToDrawerOpen}
              data-testid={`app-move-drawer-btn-${app.id}`}
              onClick={() => setIsMoveToDrawerOpen((prev) => !prev)}
              className="w-full min-h-[32px] sf-coarse-target px-2.5 py-1.5 rounded-lg text-left text-slate-100 hover:bg-slate-800 flex items-center justify-between gap-2 transition"
            >
              <span className="flex items-center gap-2">
                <Folder className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                <span>Move to Drawer</span>
              </span>
              <ChevronRight
                className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
                  isMoveToDrawerOpen ? 'rotate-90' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            {isMoveToDrawerOpen && (
              <div
                role="group"
                aria-label="Target drawers"
                className="pl-4 pr-1 py-0.5 space-y-0.5"
              >
                {otherDrawers.map((targetDrawer) => (
                  <button
                    key={targetDrawer.id}
                    type="button"
                    role="menuitem"
                    data-testid={`app-move-to-drawer-${app.id}-${targetDrawer.id}`}
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      setIsMoveToDrawerOpen(false);
                      onReorderApp(drawerId, app.id, targetDrawer.id);
                    }}
                    className="w-full min-h-[28px] sf-coarse-target px-2 py-1 rounded-lg text-left text-slate-200 hover:bg-indigo-600/30 hover:text-white truncate transition"
                  >
                    {targetDrawer.title}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {!isLocked && (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setIsMoreMenuOpen(false);
              onDelete(drawerId, app.id);
            }}
            className="w-full min-h-[32px] sf-coarse-target px-2.5 py-1.5 rounded-lg text-left text-rose-300 hover:bg-rose-950/60 flex items-center gap-2 transition"
          >
            <X className="w-3.5 h-3.5 text-rose-400 shrink-0" aria-hidden="true" />
            <span>Remove</span>
          </button>
        )}
      </FloatingPortal>
    </div>
  );
});

import React from 'react';
import {
  Grid,
  GitBranch,
  Mic,
  Sliders,
  Pin,
  Search,
  PanelLeftClose,
  PanelRightClose,
  Maximize2,
  Minimize2,
  HelpCircle,
} from 'lucide-react';
import { PanelEdge, TabId } from '../types/sideflow';
import { getPrimaryModLabel, isMacOsPlatform } from '../utils/lazyWithPreload';
import { SideFlowIcon } from './SideFlowIcon';

interface HeaderProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  onPrefetchTab?: (tab: TabId) => void;
  onPrefetchCommandPalette?: () => void;
  isPinned: boolean;
  onTogglePin: () => void;
  onClosePanel: () => void;
  onOpenCommandPalette?: () => void;
  onOpenOnboardingWizard?: () => void;
  shortcutLabel: string;
  isDictating?: boolean;
  effectiveEdge?: PanelEdge;
  isElectron?: boolean;
  isWideStudio?: boolean;
  onToggleWideStudio?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onSelectTab,
  onPrefetchTab,
  onPrefetchCommandPalette,
  isPinned,
  onTogglePin,
  onClosePanel,
  onOpenCommandPalette,
  onOpenOnboardingWizard,
  shortcutLabel,
  isDictating = false,
  effectiveEdge = 'right',
  isElectron = false,
  isWideStudio = false,
  onToggleWideStudio,
}) => {
  const modLabel = getPrimaryModLabel();
  const isMac = isMacOsPlatform();

  const navTabs: {
    id: TabId;
    label: string;
    title: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'drawers',
      label: 'Dock',
      title: `App Drawers (${modLabel}+1)`,
      icon: <Grid className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
    },
    {
      id: 'flowchart',
      label: 'Flow',
      title: `Flowchart Scratchpad (${modLabel}+2)`,
      icon: <GitBranch className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
    },
    {
      id: 'notes',
      label: 'Notes',
      title: `Voice & Quick Notes (${modLabel}+3)`,
      icon: <Mic className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
    },
    {
      id: 'settings',
      label: 'Config',
      title: `Shortcut & Tray Settings (${modLabel}+4)`,
      icon: <Sliders className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
    },
  ];

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    let nextIndex: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const dir = e.key === 'ArrowRight' ? 1 : -1;
      nextIndex = (index + dir + navTabs.length) % navTabs.length;
    } else if (e.key === 'Home') {
      nextIndex = 0;
    } else if (e.key === 'End') {
      nextIndex = navTabs.length - 1;
    }

    if (nextIndex !== null) {
      e.preventDefault();
      const nextTab = navTabs[nextIndex];
      onSelectTab(nextTab.id);
      document.getElementById(`tab-btn-${nextTab.id}`)?.focus();
    }
  };

  return (
    <header
      className={`panel-cq-header bg-slate-950/50 border-b border-slate-800/80 min-w-0 ${
        effectiveEdge === 'left'
          ? isElectron
            ? 'pr-6'
            : 'pr-3'
          : isElectron
          ? 'pl-6'
          : ''
      }`}
      style={
        effectiveEdge === 'left'
          ? { paddingRight: isElectron ? '1.5rem' : '0.75rem' }
          : isElectron
          ? { paddingLeft: '1.5rem' }
          : undefined
      }
    >
      <div
        className={`cq-header-inner px-2 sm:px-3.5 py-2.5 flex items-center justify-between gap-1 sm:gap-2 min-w-0 w-full ${
          effectiveEdge === 'left'
            ? 'pr-0 sm:pr-0'
            : isElectron
            ? 'pl-0 sm:pl-0'
            : ''
        }`}
        style={
          effectiveEdge === 'left'
            ? { paddingRight: 0 }
            : isElectron
            ? { paddingLeft: 0 }
            : undefined
        }
      >
      <div className="cq-brand-row flex items-center gap-1 sm:gap-2 min-w-0 flex-1">
        <div className="cq-brand-logo w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-gradient-to-br from-indigo-600 via-blue-500 to-cyan-400 border border-cyan-300/30 flex items-center justify-center text-white shadow-md shadow-indigo-500/25 shrink-0">
          <SideFlowIcon className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            {isElectron ? (
              <h1 className="cq-brand-title text-sm font-bold tracking-tight text-white truncate">
                SideFlow
              </h1>
            ) : (
              <h2 className="cq-brand-title text-sm font-bold tracking-tight text-white truncate">
                SideFlow
              </h2>
            )}
            <button
              type="button"
              data-testid="pin-badge"
              onClick={onTogglePin}
              aria-pressed={isPinned}
              aria-label={
                isPinned
                  ? 'Pinned — Click to Auto-Hide when clicking outside'
                  : 'Auto-Hide — Click to Pin panel open'
              }
              title={
                isPinned
                  ? 'Panel is Pinned Open (Click to switch to Auto-Hide)'
                  : 'Auto-Hide Enabled (Click to Pin panel open)'
              }
              className={`min-h-[24px] min-w-[24px] text-[11px] px-1.5 sm:px-2 py-0.5 rounded-md font-medium border inline-flex items-center justify-center gap-1 transition cursor-pointer shrink-0 ${
                isPinned
                  ? 'bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border-indigo-400/40'
                  : 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border-amber-400/40'
              }`}
            >
              <Pin
                className={`w-2.5 h-2.5 ${isPinned ? 'fill-current' : ''}`}
                aria-hidden="true"
              />
              <span className="cq-pin-label">{isPinned ? 'Pinned' : 'Auto-Hide'}</span>
            </button>
          </div>
          <p className="cq-hotkey-subtitle text-[11px] text-slate-400 truncate">
            Hotkey:{' '}
            <span className="font-mono text-slate-300">{shortcutLabel}</span>
          </p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <nav aria-label="Primary" className="shrink-0">
        <div
          role="tablist"
          aria-label="SideFlow Sections"
          className="cq-header-nav flex items-center bg-slate-950/85 p-0.5 sm:p-1 rounded-xl border border-slate-800 shrink-0"
        >
          {navTabs.map((tab, idx) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`tab-btn-${tab.id}`}
                type="button"
                role="tab"
                tabIndex={isActive ? 0 : -1}
                aria-selected={isActive}
                aria-controls={`tabpanel-${tab.id}`}
                aria-label={
                  tab.id === 'settings'
                    ? 'Config — Shortcut & Tray Settings'
                    : tab.id === 'notes' && isDictating
                    ? `${tab.label} (Voice Dictation Active)`
                    : tab.label
                }
                title={tab.title}
                onPointerEnter={() => onPrefetchTab?.(tab.id)}
                onFocus={() => onPrefetchTab?.(tab.id)}
                onClick={() => onSelectTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`tab-btn min-h-[28px] px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg text-xs font-medium transition flex items-center gap-1 ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.icon}
                <span className={isActive ? '' : 'cq-inactive-tab-label'}>
                  {tab.label}
                </span>
                {tab.id === 'notes' && isDictating && (
                  <span
                    data-testid="header-dictating-indicator"
                    title="Voice Dictation Active in Background"
                    className="relative flex h-2 w-2 ml-0.5"
                  >
                    <span className="animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Command Palette Trigger, Setup Help & Collapse Control (Direction-Aware Left vs Right Bezel) */}
      <div className="cq-header-actions flex items-center gap-1 shrink-0">
        {onOpenCommandPalette && (
          <button
            type="button"
            data-testid="open-command-palette-btn"
            onPointerEnter={() => onPrefetchCommandPalette?.()}
            onFocus={() => onPrefetchCommandPalette?.()}
            onClick={onOpenCommandPalette}
            aria-label={`Open Command Palette (${modLabel}+K)`}
            aria-haspopup="dialog"
            aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}
            title={`Search Apps, Flows, Notes & Commands (${modLabel}+K)`}
            className="cq-header-action-btn min-h-[28px] min-w-[28px] sm:min-h-[32px] sm:min-w-[32px] px-1.5 sm:px-2 rounded-xl flex items-center justify-center gap-1.5 bg-slate-900/80 hover:bg-slate-800 border border-slate-800 hover:border-indigo-500/40 text-slate-300 hover:text-white transition"
          >
            <Search className="w-3.5 h-3.5 text-indigo-400 shrink-0" aria-hidden="true" />
            <kbd className="cq-header-cmdk font-mono text-[11px] text-slate-300 bg-slate-950/90 border border-slate-700/80 px-1.5 py-0.5 rounded-md">
              {modLabel}+K
            </kbd>
          </button>
        )}
        {onOpenOnboardingWizard && (
          <button
            type="button"
            data-testid="header-help-btn"
            onClick={onOpenOnboardingWizard}
            aria-label="Open Setup Wizard & Help"
            title="Open Setup Wizard & Help"
            className="cq-header-action-btn min-h-[28px] min-w-[28px] sm:min-h-[32px] sm:min-w-[32px] rounded-xl flex items-center justify-center bg-slate-900/80 hover:bg-slate-800 border border-slate-800 hover:border-indigo-500/40 text-slate-300 hover:text-white transition"
          >
            <HelpCircle className="w-3.5 h-3.5 text-slate-300 shrink-0" aria-hidden="true" />
          </button>
        )}
        {onToggleWideStudio && (
          <button
            type="button"
            data-testid="toggle-wide-studio-btn"
            aria-pressed={isWideStudio}
            onClick={onToggleWideStudio}
            aria-label={
              isWideStudio
                ? 'Compact Panel Width (35%)'
                : 'Expand Wide Studio Width (65%)'
            }
            title={
              isWideStudio
                ? 'Switch to Compact Dock Width (35%)'
                : 'Expand to Wide Studio Width (65%)'
            }
            className={`cq-header-wide-studio w-7 h-7 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center border transition ${
              isWideStudio
                ? 'bg-indigo-600/25 border-indigo-500/50 text-indigo-200 hover:text-white'
                : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            {isWideStudio ? (
              <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        )}
        <button
          type="button"
          onClick={onClosePanel}
          aria-label="Hide to System Tray"
          title={`Hide to ${
            effectiveEdge === 'left' ? 'Left' : 'Right'
          } Edge / System Tray (${shortcutLabel})`}
          className="cq-header-action-btn w-7 h-7 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition"
        >
          {effectiveEdge === 'left' ? (
            <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
          ) : (
            <PanelRightClose className="w-4 h-4" aria-hidden="true" />
          )}
        </button>
      </div>
      </div>
    </header>
  );
};

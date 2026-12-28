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
} from '@testing-library/react';
import App from '../App';
import {
  DynamicIcon,
  DYNAMIC_ICON_CATALOG,
  DYNAMIC_ICON_KEYS,
  DYNAMIC_ICON_LABELS,
} from '../components/DynamicIcon';
import { DockView } from '../components/DockDrawers/DockView';
import { Header } from '../components/Header';
import { OnboardingModal } from '../components/OnboardingModal';
import { CommandPalette } from '../components/CommandPalette';
import { NotesView } from '../components/Notes/NotesView';
import { VoiceBar } from '../components/Notes/VoiceBar';
import { FlowCanvas } from '../components/Flowchart/FlowCanvas';
import { FlowMinimap } from '../components/Flowchart/FlowMinimap';
import { LucidModal } from '../components/Flowchart/LucidModal';
import { JiraAdfEditor } from '../components/Notes/JiraAdfEditor';
import { adfInlineToEditorHtml } from '../utils/adfDom';
import { generateStandaloneSVG } from '../utils/mermaid';
import {
  DEFAULT_THEME_PRESET,
  THEME_PALETTES,
  THEME_PRESETS,
  ThemeCssTokenName,
  ThemePreset,
  getContrastRatio,
  getRelativeLuminance,
  sanitizeThemePreset,
} from '../utils/themeTokens';
import {
  defaultDrawers,
  defaultFlowData,
  defaultMonitorSettings,
  defaultShortcut,
} from '../utils/defaults';
import { AdfDocNode, AppDrawer, NoteItem } from '../types/sideflow';

const WORKSPACE_ROOT = path.resolve(__dirname, '../..');

function readWorkspaceFile(relPath: string): string {
  return fs
    .readFileSync(path.join(WORKSPACE_ROOT, relPath), 'utf8')
    .replace(/\r\n/g, '\n');
}

function extractCssRuleBody(css: string, selectorRegex: RegExp): string {
  const match = css.match(selectorRegex);
  expect(match).not.toBeNull();
  return match?.[1] ?? '';
}

describe('SideFlow Wave 4 UI/UX Remediation Acceptance Suite (P-217, P-117, P-118)', () => {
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
  });

  // =========================================================================
  // P-217 — DynamicIcon Catalog Sync
  // =========================================================================
  describe('P-217: DynamicIcon Catalog Sync & #new-app-icon Select', () => {
    it('exports all 22 built-in DYNAMIC_ICON_KEYS and matching DYNAMIC_ICON_CATALOG labels with fallback rendering', () => {
      expect(DYNAMIC_ICON_KEYS).toHaveLength(22);
      expect(DYNAMIC_ICON_CATALOG).toHaveLength(22);
      expect(Object.keys(DYNAMIC_ICON_LABELS)).toHaveLength(22);

      const expectedKeys = [
        'sideflow',
        'terminal',
        'globe',
        'music',
        'message-square',
        'figma',
        'database',
        'cpu',
        'git-branch',
        'share-2',
        'file-text',
        'app-window',
        'folder',
        'folder-open',
        'rocket',
        'check',
        'folder-plus',
        'mic',
        'code',
        'layers',
        'monitor',
        'zap',
      ];
      expect([...DYNAMIC_ICON_KEYS]).toEqual(expectedKeys);

      for (const entry of DYNAMIC_ICON_CATALOG) {
        expect(entry.label.trim().length).toBeGreaterThan(0);
        expect(DYNAMIC_ICON_LABELS[entry.key]).toBe(entry.label);

        const { container, unmount } = render(
          <DynamicIcon name={entry.key} data-testid={`dyn-${entry.key}`} />
        );
        const svg = container.querySelector('svg');
        expect(svg).not.toBeNull();
        unmount();
      }

      // Fallback for unknown legacy key renders AppWindow SVG without throwing
      const { container: fallbackContainer } = render(
        <DynamicIcon name="legacy-custom-unknown-icon" />
      );
      expect(fallbackContainer.querySelector('svg')).not.toBeNull();
    });

    it('renders all 22 built-in options dynamically inside #new-app-icon and preserves legacy unknown icon strings on edit', () => {
      const legacyDrawers: AppDrawer[] = [
        {
          id: 'd-legacy',
          title: 'Legacy Drawer',
          collapsed: false,
          apps: [
            {
              id: 'app-legacy-1',
              name: 'Legacy Utility',
              cmd: 'C:\\Tools\\legacy.exe',
              icon: 'custom-legacy-key',
              color: 'indigo',
            },
          ],
        },
      ];

      render(
        <DockView
          drawers={legacyDrawers}
          onChangeDrawers={vi.fn()}
          onNotify={vi.fn()}
        />
      );

      // 1. Add App modal renders exactly the 22 catalog options
      fireEvent.click(screen.getByRole('button', { name: /^Add App$/i }));
      const addSelect = document.getElementById(
        'new-app-icon'
      ) as HTMLSelectElement;
      expect(addSelect).toBeInTheDocument();

      const addOptions = Array.from(addSelect.options).map((o) => ({
        value: o.value,
        text: o.text,
      }));
      expect(addOptions).toHaveLength(22);
      expect(addOptions).toEqual(
        DYNAMIC_ICON_CATALOG.map((e) => ({ value: e.key, text: e.label }))
      );

      // Selecting another catalog icon updates select value cleanly
      fireEvent.change(addSelect, { target: { value: 'layers' } });
      expect(addSelect.value).toBe('layers');

      // Close Add modal
      fireEvent.click(screen.getByRole('button', { name: /Close modal/i }));

      // 2. Edit legacy app with unknown icon string -> keeps Custom fallback option + all 22 built-in options
      fireEvent.click(screen.getByTestId('edit-app-btn-app-legacy-1'));
      const editSelect = document.getElementById(
        'new-app-icon'
      ) as HTMLSelectElement;
      expect(editSelect.value).toBe('custom-legacy-key');
      expect(editSelect.options).toHaveLength(23);
      expect(editSelect.options[0].value).toBe('custom-legacy-key');
      expect(editSelect.options[0].text).toBe('Custom (custom-legacy-key)');
    });
  });

  // =========================================================================
  // P-117 — Scrollbar Width/Contrast & Micro-Text Floor Lift
  // =========================================================================
  describe('P-117: Scrollbar Width (9px, >=3:1) & Micro-Text Floor (>=11px)', () => {
    it('widens ::-webkit-scrollbar to 9px (8-10px) with >= 3.0:1 thumb contrast against track across presets', () => {
      const indexCss = readWorkspaceFile('src/index.css');

      const scrollbarRule = extractCssRuleBody(
        indexCss,
        /::-webkit-scrollbar\s*\{([^}]+)\}/
      );
      const widthMatch = scrollbarRule.match(/width:\s*(\d+)px/);
      const heightMatch = scrollbarRule.match(/height:\s*(\d+)px/);
      expect(widthMatch).not.toBeNull();
      expect(heightMatch).not.toBeNull();
      const widthPx = Number(widthMatch![1]);
      const heightPx = Number(heightMatch![1]);
      expect(widthPx).toBeGreaterThanOrEqual(8);
      expect(widthPx).toBeLessThanOrEqual(10);
      expect(widthPx).toBe(9);
      expect(heightPx).toBe(9);

      expect(indexCss).toMatch(
        /::-webkit-scrollbar-track\s*\{[^}]*background:\s*var\(--sf-scrollbar-track,\s*#0f172a\)/
      );
      expect(indexCss).toMatch(
        /::-webkit-scrollbar-thumb\s*\{[^}]*background:\s*var\(--sf-scrollbar-thumb,\s*#64748b\)/
      );

      // Mathematical contrast checks (>= 3.0:1 for non-text UI components)
      expect(getContrastRatio('#64748b', '#0f172a')).toBeGreaterThanOrEqual(3.0);
      for (const preset of ['dark', 'light', 'high-contrast'] as ThemePreset[]) {
        const pal = THEME_PALETTES[preset];
        expect(
          getContrastRatio(pal['--sf-scrollbar-thumb'], pal['--sf-scrollbar-track'])
        ).toBeGreaterThanOrEqual(3.0);
        expect(
          getContrastRatio(
            pal['--sf-scrollbar-thumb-hover'],
            pal['--sf-scrollbar-track']
          )
        ).toBeGreaterThanOrEqual(4.5);
      }
    });

    it('lifts persistent micro-text across Header, Onboarding, CommandPalette, Notes, VoiceBar, Flowchart, and Dock while keeping AppTile hotkey-badge-* intact', () => {
      // Static source check: no sub-11px classes anywhere in App or components except AppTile hotkey-badge-*
      const componentFiles = [
        'src/App.tsx',
        'src/components/Header.tsx',
        'src/components/OnboardingModal.tsx',
        'src/components/CommandPalette.tsx',
        'src/components/DockDrawers/DockView.tsx',
        'src/components/DockDrawers/DrawerCard.tsx',
        'src/components/Notes/NotesView.tsx',
        'src/components/Notes/VoiceBar.tsx',
        'src/components/Notes/SpellcheckMenu.tsx',
        'src/components/Notes/JiraAdfEditor.tsx',
        'src/components/Notes/JiraSlashMenu.tsx',
        'src/components/Flowchart/FlowCanvas.tsx',
        'src/components/Flowchart/FlowMinimap.tsx',
        'src/components/Flowchart/LucidModal.tsx',
      ];
      for (const file of componentFiles) {
        const src = readWorkspaceFile(file);
        expect(src, `${file} should not contain text-[8|9|10px]`).not.toMatch(
          /text-\[(8|9|10)px\]/
        );
      }

      // AppTile keeps hotkey-badge-* compact (10px) per P-216 keycap exemption
      const { container: dockContainer, unmount: unmountDock } = render(
        <DockView
          drawers={defaultDrawers}
          onChangeDrawers={vi.fn()}
          onNotify={vi.fn()}
        />
      );
      const hotkeyBadge = dockContainer.querySelector(
        '[data-testid^="hotkey-badge-"]'
      );
      expect(hotkeyBadge).not.toBeNull();
      expect(hotkeyBadge!.className).toContain('text-[10px]');
      unmountDock();

      // Header pin-badge & cmd+k hint >= 11px
      const { unmount: unmountHeader } = render(
        <Header
          activeTab="drawers"
          onSelectTab={vi.fn()}
          isPinned={true}
          onTogglePin={vi.fn()}
          onClosePanel={vi.fn()}
          onOpenCommandPalette={vi.fn()}
          shortcutLabel="Alt + Space"
        />
      );
      expect(screen.getByTestId('pin-badge').className).toContain('text-[11px]');
      expect(
        document.querySelector('.cq-header-cmdk')?.className
      ).toContain('text-[11px]');
      unmountHeader();

      // OnboardingModal step badge & card subtitles >= 11px
      const { unmount: unmountOnboarding } = render(
        <OnboardingModal
          isOpen={true}
          onClose={vi.fn()}
          onComplete={vi.fn()}
          shortcut={defaultShortcut}
          isRecordingHotkey={false}
          onStartRecordingHotkey={vi.fn()}
          onSelectShortcutPreset={vi.fn()}
          isPinned={true}
          onTogglePin={vi.fn()}
          openAtLogin={false}
          onToggleOpenAtLogin={vi.fn()}
          panelEdge="right"
          onChangePanelEdge={vi.fn()}
          panelWidthPercent={35}
          onChangePanelWidthPercent={vi.fn()}
          monitorSettings={defaultMonitorSettings}
          onChangeMonitorSettings={vi.fn()}
        />
      );
      const wizard = screen.getByTestId('onboarding-wizard-modal');
      expect(within(wizard).getByText(/Step 1 of 3/i).className).toContain(
        'text-[11px]'
      );
      unmountOnboarding();

      // CommandPalette group heading & footer legend >= 11px
      const { unmount: unmountPalette } = render(
        <CommandPalette
          isOpen={true}
          onClose={vi.fn()}
          drawers={defaultDrawers}
          notes={[]}
          activeNoteId=""
          flowData={defaultFlowData}
          activeTab="drawers"
          isPinned={true}
          panelEdge="right"
          isDockLocked={false}
          shortcutLabel="Alt + Space"
          onLaunchApp={vi.fn()}
          onSelectDiagram={vi.fn()}
          onCreateDiagram={vi.fn()}
          onAutoLayoutFlow={vi.fn()}
          onSelectNote={vi.fn()}
          onCreateNote={vi.fn()}
          onSelectTab={vi.fn()}
          onTogglePin={vi.fn()}
          onChangePanelEdge={vi.fn()}
          onToggleDockLock={vi.fn()}
          onExportBackup={vi.fn()}
          onCheckForUpdates={vi.fn()}
          onClosePanel={vi.fn()}
        />
      );
      const palette = screen.getByTestId('command-palette-modal');
      expect(palette.innerHTML).not.toMatch(/text-\[(8|9|10)px\]/);
      unmountPalette();

      // NotesView ADF badge & spellcheck badge >= 11px
      const notes: NoteItem[] = [
        {
          id: 'n-adf-spell',
          title: 'ADF Typo Note',
          format: 'adf',
          body: 'Fix teh typo',
          adfDoc: {
            version: 1,
            type: 'doc',
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: 'Fix teh typo' }],
              },
            ],
          },
          updatedAt: Date.now(),
        },
      ];
      const { container: notesContainer, unmount: unmountNotes } = render(
        <NotesView
          notes={notes}
          onChangeNotes={vi.fn()}
          activeNoteId="n-adf-spell"
          onChangeActiveNoteId={vi.fn()}
          isPanelOpen={true}
          isActiveTab={true}
          onNotify={vi.fn()}
        />
      );
      expect(
        screen.getByTestId('spellcheck-issue-count-badge').className
      ).toContain('text-[11px]');
      const adfTabBadge = within(
        document.getElementById('notes-tabs-container')!
      ).getByText('ADF');
      expect(adfTabBadge.className).toContain('text-[11px]');
      expect(notesContainer.innerHTML).not.toMatch(/text-\[(8|9|10)px\]/);
      unmountNotes();

      // VoiceBar >= 11px
      const { container: voiceContainer, unmount: unmountVoice } = render(
        <VoiceBar
          onTranscript={vi.fn()}
          onInsertTimestamp={vi.fn()}
          onNotify={vi.fn()}
        />
      );
      expect(voiceContainer.innerHTML).not.toMatch(/text-\[(8|9|10)px\]/);
      unmountVoice();

      // FlowCanvas, FlowMinimap & LucidModal >= 11px
      const { container: flowContainer, unmount: unmountFlow } = render(
        <FlowCanvas
          flowData={defaultFlowData}
          onChangeFlowData={vi.fn()}
          onNotify={vi.fn()}
        />
      );
      expect(flowContainer.innerHTML).not.toMatch(/text-\[(8|9|10)px\]/);
      unmountFlow();

      const { container: minimapContainer, unmount: unmountMinimap } = render(
        <FlowMinimap
          nodes={defaultFlowData.nodes}
          edges={defaultFlowData.edges}
          subgraphs={[]}
          selectedNodeIds={[]}
          selectedNodeId={null}
          panOffset={{ x: 0, y: 0 }}
          zoomLevel={1}
          viewportWidth={600}
          viewportHeight={400}
          onPanToOffset={vi.fn()}
          onClose={vi.fn()}
        />
      );
      expect(minimapContainer.innerHTML).not.toMatch(/text-\[(8|9|10)px\]/);
      unmountMinimap();

      const { container: lucidContainer, unmount: unmountLucid } = render(
        <LucidModal
          isOpen={true}
          flowData={defaultFlowData}
          onClose={vi.fn()}
          onNotify={vi.fn()}
        />
      );
      expect(lucidContainer.innerHTML).not.toMatch(/text-\[(8|9|10)px\]/);
      unmountLucid();
    });
  });

  // =========================================================================
  // P-118 — Semantic Theme Layer & Selectable Copy
  // =========================================================================
  describe('P-118: Semantic Theme Presets (Dark / Light / High-Contrast) & Selectable Copy', () => {
    it('satisfies >= 4.5:1 text contrast and >= 3.0:1 UI/border/focus/scrollbar contrast across all 3 presets and avoids halation in High-Contrast', () => {
      expect(DEFAULT_THEME_PRESET).toBe('dark');
      expect(THEME_PRESETS.map((p) => p.id)).toEqual([
        'dark',
        'light',
        'high-contrast',
      ]);
      expect(sanitizeThemePreset('unknown')).toBe('dark');
      expect(sanitizeThemePreset('light')).toBe('light');
      expect(sanitizeThemePreset('high-contrast')).toBe('high-contrast');

      for (const preset of ['dark', 'light', 'high-contrast'] as ThemePreset[]) {
        const pal = THEME_PALETTES[preset];
        const backdrop = pal['--sf-bg-app'];
        const surfaces = [
          pal['--sf-bg-app'],
          pal['--sf-bg-panel'],
          pal['--sf-bg-elevated'],
          pal['--sf-bg-card'],
          pal['--sf-bg-inset'],
        ];

        for (const bg of surfaces) {
          expect(
            getContrastRatio(pal['--sf-text-primary'], bg, backdrop),
            `${preset} --sf-text-primary on ${bg}`
          ).toBeGreaterThanOrEqual(4.5);
          expect(
            getContrastRatio(pal['--sf-text-secondary'], bg, backdrop),
            `${preset} --sf-text-secondary on ${bg}`
          ).toBeGreaterThanOrEqual(4.5);
          expect(
            getContrastRatio(pal['--sf-text-muted'], bg, backdrop),
            `${preset} --sf-text-muted on ${bg}`
          ).toBeGreaterThanOrEqual(4.5);
        }

        // Accent text and solid accent button text
        expect(
          getContrastRatio(
            pal['--sf-accent-text'],
            pal['--sf-bg-panel'],
            backdrop
          )
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          getContrastRatio('#ffffff', pal['--sf-accent-bg'])
        ).toBeGreaterThanOrEqual(4.5);

        // Focus ring & default/strong borders >= 3.0:1
        expect(
          getContrastRatio(
            pal['--sf-focus-ring'],
            pal['--sf-bg-panel'],
            backdrop
          )
        ).toBeGreaterThanOrEqual(3.0);
        expect(
          getContrastRatio(
            pal['--sf-border-default'],
            pal['--sf-bg-card'],
            backdrop
          )
        ).toBeGreaterThanOrEqual(3.0);
        expect(
          getContrastRatio(
            pal['--sf-border-strong'],
            pal['--sf-bg-card'],
            backdrop
          )
        ).toBeGreaterThanOrEqual(3.0);
        expect(
          getContrastRatio(
            pal['--sf-scrollbar-thumb'],
            pal['--sf-scrollbar-track']
          )
        ).toBeGreaterThanOrEqual(3.0);
      }

      // High-Contrast avoids pure #ffffff / #000000 halation
      const hc = THEME_PALETTES['high-contrast'];
      expect(Object.values(hc)).not.toContain('#ffffff');
      expect(Object.values(hc)).not.toContain('#000000');
      expect(getRelativeLuminance(hc['--sf-text-primary'])).toBeLessThan(1.0);
      expect(getRelativeLuminance(hc['--sf-bg-app'])).toBeGreaterThan(0.0);
    });

    it('keeps src/index.css tokens in exact parity with THEME_PALETTES, remaps light bg-*-950/* containers, and places @media (forced-colors: active) last', () => {
      const indexCss = readWorkspaceFile('src/index.css');

      const blockPatterns: Record<ThemePreset, RegExp> = {
        dark: /:root,\s*\n\[data-theme='dark'\]\s*\{([\s\S]*?)\n\}/,
        light: /\[data-theme='light'\]\s*\{([\s\S]*?)\n\}/,
        'high-contrast': /\[data-theme='high-contrast'\]\s*\{([\s\S]*?)\n\}/,
      };

      for (const preset of ['dark', 'light', 'high-contrast'] as ThemePreset[]) {
        const block = extractCssRuleBody(indexCss, blockPatterns[preset]);
        const palette = THEME_PALETTES[preset];
        for (const [token, expectedVal] of Object.entries(palette) as Array<
          [ThemeCssTokenName, string]
        >) {
          const tokenMatch = block.match(
            new RegExp(`${token}:\\s*([^;]+);`)
          );
          expect(
            tokenMatch?.[1]?.trim(),
            `${preset} ${token}`
          ).toBe(expectedVal);
        }
      }

      // Light mode remaps dark tinted bg-*-950/* containers and preserves solid button carve-outs
      for (const hue of [
        'indigo',
        'sky',
        'cyan',
        'emerald',
        'amber',
        'rose',
        'purple',
      ]) {
        expect(indexCss).toContain(`[data-theme='light'] .bg-${hue}-950`);
        expect(indexCss).toContain(`[data-theme='light'] .text-${hue}-300`);
      }
      expect(indexCss).toContain(`[data-theme='light'] .bg-indigo-600`);
      expect(indexCss).toContain(`[data-theme='light'] .bg-rose-700`);
      expect(indexCss).toContain(
        `[data-theme='light'] .hover\\:bg-indigo-600:hover.hover\\:text-white`
      );

      // Focus ring uses var(--sf-focus-ring, #818cf8)
      expect(indexCss).toContain(
        'outline: 2px solid var(--sf-focus-ring, #818cf8) !important;'
      );

      // @media (forced-colors: active) appears LAST after light and high-contrast rules with [data-theme] specificity
      const lastLightIdx = indexCss.lastIndexOf("[data-theme='light']");
      const lastHcIdx = indexCss.lastIndexOf("[data-theme='high-contrast']");
      const forcedColorsIdx = indexCss.lastIndexOf(
        '@media (forced-colors: active)'
      );
      expect(forcedColorsIdx).toBeGreaterThan(lastLightIdx);
      expect(forcedColorsIdx).toBeGreaterThan(lastHcIdx);
      expect(indexCss.slice(forcedColorsIdx)).toContain(
        '[data-theme] #side-panel'
      );

      // Companion edge-tab.html supports light + high-contrast and places @media (forced-colors: active) last while preserving dark defaults
      const edgeTabHtml = readWorkspaceFile('electron/edge-tab.html');
      expect(edgeTabHtml).toContain('rgba(30, 41, 59, 0.94)');
      expect(edgeTabHtml).toContain(":root[data-theme='light'] .edge-btn");
      expect(edgeTabHtml).toContain(
        ":root[data-theme='high-contrast'] .edge-btn"
      );
      const edgeHcIdx = edgeTabHtml.lastIndexOf(
        ":root[data-theme='high-contrast']"
      );
      const edgeForcedIdx = edgeTabHtml.lastIndexOf(
        '@media (forced-colors: active)'
      );
      expect(edgeForcedIdx).toBeGreaterThan(edgeHcIdx);
      expect(edgeTabHtml.slice(edgeForcedIdx)).toContain(
        ':root[data-theme] .edge-btn'
      );
    });

    it('removes global select-none / user-select: none from index.html, body, and App root while preserving select-none on #panel-resize-handle', () => {
      const indexHtml = readWorkspaceFile('index.html');
      expect(indexHtml).toMatch(/<body[^>]*>/);
      const bodyTag = indexHtml.match(/<body[^>]*>/)![0];
      expect(bodyTag).not.toContain('select-none');

      const indexCss = readWorkspaceFile('src/index.css');
      const bodyRule = extractCssRuleBody(indexCss, /body\s*\{([^}]+)\}/);
      expect(bodyRule).not.toMatch(/user-select:\s*none/i);

      render(<App />);
      const desktopEnv = screen.getByTestId('desktop-environment');
      const appRoot = desktopEnv.parentElement!;
      expect(appRoot.className).not.toContain('select-none');
      expect(desktopEnv.className).not.toContain('select-none');

      const resizeHandle = screen.getByTestId('panel-resize-handle');
      expect(resizeHandle.className).toContain('select-none');
    });

    it('switches theme presets in Settings and Command Palette, syncing data-theme, .dark class, localStorage, and Electron edge-tab IPC', async () => {
      const setEdgeHandleState = vi.fn();
      window.sideflow = {
        isElectron: false,
        setEdgeHandleState,
      } as unknown as typeof window.sideflow;

      render(<App />);

      // Defaults to dark
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
      expect(document.documentElement.classList.contains('dark')).toBe(true);

      // Navigate to Config -> Appearance category (dock)
      fireEvent.click(
        screen.getByRole('tab', { name: /Shortcut & Tray Settings/i })
      );
      fireEvent.click(screen.getByTestId('settings-cat-dock'));

      const radioGroup = screen.getByTestId('theme-selector-group');
      expect(radioGroup).toHaveAttribute('role', 'radiogroup');

      // Switch to Light via radio button
      const lightRadio = screen.getByTestId('theme-preset-light');
      fireEvent.click(lightRadio);
      expect(lightRadio).toHaveAttribute('aria-checked', 'true');
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');
      expect(document.documentElement.classList.contains('dark')).toBe(false);
      expect(window.localStorage.getItem('sideflow_theme_preset')).toBe(
        '"light"'
      );
      expect(setEdgeHandleState).toHaveBeenLastCalledWith(
        expect.objectContaining({ theme: 'light' })
      );

      // ArrowRight keyboard navigation on radiogroup -> High-Contrast
      lightRadio.focus();
      fireEvent.keyDown(lightRadio, { key: 'ArrowRight' });
      const hcRadio = screen.getByTestId('theme-preset-high-contrast');
      expect(hcRadio).toHaveAttribute('aria-checked', 'true');
      expect(document.activeElement).toBe(hcRadio);
      expect(document.documentElement.getAttribute('data-theme')).toBe(
        'high-contrast'
      );
      expect(document.documentElement.classList.contains('dark')).toBe(true);
      expect(setEdgeHandleState).toHaveBeenLastCalledWith(
        expect.objectContaining({ theme: 'high-contrast' })
      );

      // Switch back to Dark via Ctrl+K Command Palette
      fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
      const paletteInput = await screen.findByTestId('command-palette-input');
      fireEvent.change(paletteInput, { target: { value: 'Theme: Dark' } });
      fireEvent.keyDown(paletteInput, { key: 'Enter' });

      await waitFor(() => {
        expect(document.documentElement.getAttribute('data-theme')).toBe(
          'dark'
        );
      });
      expect(window.localStorage.getItem('sideflow_theme_preset')).toBe(
        '"dark"'
      );
    });
  });

  // =========================================================================
  // Gate 2 Regression Tests — Light CSS Overrides, FlowMinimap, UML SVG, ADF & Dark Border
  // =========================================================================
  describe('Wave 4 Gate 2 Bug-Fix Regressions', () => {
    it('1. preserves high-contrast nested pills, chromatic/opacity text remaps, translucent surfaces, hover carve-outs, and >= 3.0:1 borders in Light mode (src/index.css)', () => {
      const indexCss = readWorkspaceFile('src/index.css');

      // Nested dark pills inside selected indigo/emerald controls keep #ffffff on #312e81 / #064e3b (>= 4.5:1)
      expect(indexCss).toMatch(
        /\[data-theme='light'\] \.bg-indigo-600 \.bg-indigo-950\\\/60[\s\S]*?background-color:\s*#312e81;\s*\n\s*color:\s*#ffffff;/
      );
      expect(indexCss).toMatch(
        /\[data-theme='light'\] \.bg-emerald-500 \.bg-black\\\/25[\s\S]*?background-color:\s*#064e3b;\s*\n\s*color:\s*#ffffff;/
      );
      expect(getContrastRatio('#ffffff', '#312e81')).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio('#ffffff', '#064e3b')).toBeGreaterThanOrEqual(4.5);

      // Additional chromatic text remaps (orange, teal, yellow, blue, violet, pink)
      for (const hue of ['orange', 'teal', 'yellow', 'blue', 'violet', 'pink']) {
        expect(indexCss).toContain(`[data-theme='light'] .text-${hue}-300`);
        expect(indexCss).toContain(`[data-theme='light'] .text-${hue}-400`);
      }

      // Opacity-suffixed text & translucent -950/* containers & surface tokens
      expect(indexCss).toContain(`[data-theme='light'] [class*='text-slate-200/']`);
      expect(indexCss).toContain(`[data-theme='light'] [class*='text-amber-300/']`);
      expect(indexCss).toContain(`[data-theme='light'] [class*='text-indigo-300/']`);
      expect(indexCss).toContain(`[data-theme='light'] .bg-slate-900\\/98`);
      expect(indexCss).toContain(`[data-theme='light'] .bg-panel-card`);
      for (const hue of [
        'indigo',
        'sky',
        'cyan',
        'emerald',
        'amber',
        'rose',
        'purple',
      ]) {
        expect(indexCss).toContain(`[data-theme='light'] [class*='bg-${hue}-950']`);
      }

      // Hover specificity/color carve-outs
      expect(indexCss).toContain(`[data-theme='light'] .hover\\:bg-indigo-600:hover`);
      expect(indexCss).toContain(`[data-theme='light'] .hover\\:bg-emerald-900\\/60:hover`);
      expect(indexCss).toContain(`[data-theme='light'] .hover\\:text-white:hover`);

      // Light mode borders .border-slate-600/700/800 use #64748b (>= 3.0:1 against #f1f5f9 / #f8fafc / #ffffff)
      expect(indexCss).toMatch(
        /\[data-theme='light'\] \.border-slate-800[\s\S]*?\[data-theme='light'\] \.border-slate-700[\s\S]*?\[data-theme='light'\] \.border-slate-600[\s\S]*?border-color:\s*#64748b;/
      );
      expect(getContrastRatio('#64748b', '#f1f5f9')).toBeGreaterThanOrEqual(3.0);
      expect(getContrastRatio('#64748b', '#ffffff')).toBeGreaterThanOrEqual(3.0);
    });

    it('2. uses CSS variables (--sf-text-primary / --sf-border-strong) on FlowMinimap <rect> silhouettes without hardcoded #ffffff stroke', () => {
      const minimapSrc = readWorkspaceFile(
        'src/components/Flowchart/FlowMinimap.tsx'
      );
      expect(minimapSrc).not.toMatch(/stroke=\{isSelected\s*\?\s*['"]#ffffff['"]/);
      expect(minimapSrc).toContain('var(--sf-text-primary');
      expect(minimapSrc).toContain('var(--sf-border-strong');

      render(
        <FlowMinimap
          nodes={[
            { id: 'n1', text: 'Service', type: 'process', x: 20, y: 20 },
            { id: 'n2', text: 'Store', type: 'database', x: 200, y: 20 },
          ]}
          edges={[]}
          subgraphs={[]}
          selectedNodeIds={['n1']}
          selectedNodeId="n1"
          panOffset={{ x: 0, y: 0 }}
          zoomLevel={1}
          viewportWidth={600}
          viewportHeight={400}
          onPanToOffset={vi.fn()}
          onClose={vi.fn()}
        />
      );

      const selectedRect = screen.getByTestId('mini-node-n1');
      const unselectedRect = screen.getByTestId('mini-node-n2');
      expect(selectedRect.getAttribute('stroke')).toContain(
        'var(--sf-text-primary'
      );
      expect(unselectedRect.getAttribute('stroke')).toContain(
        'var(--sf-border-strong'
      );
    });

    it('3. renders UML stereotype & compartment members at font-size="11" in generateStandaloneSVG', () => {
      const svg = generateStandaloneSVG({
        diagramType: 'classDiagram',
        direction: 'TD',
        nodes: [
          {
            id: 'AuthService',
            text: 'AuthService',
            type: 'process',
            x: 60,
            y: 60,
            stereotype: 'service',
            members: ['+login(user: string) Token', '-secretKey: string'],
          },
        ],
        edges: [],
      });

      expect(svg).toContain('&lt;&lt;service&gt;&gt;');
      expect(svg).toMatch(
        /<text[^>]*font-size="11"[^>]*>&lt;&lt;service&gt;&gt;<\/text>/
      );
      expect(svg).toMatch(
        /<text[^>]*font-size="11"[^>]*>\+login\(user: string\)…<\/text>/
      );
      expect(svg).toMatch(
        /<text[^>]*font-size="11"[^>]*>-secretKey: string<\/text>/
      );
      expect(svg).not.toMatch(/font-size="(8|9|10)"/);
    });

    it('4. renders Jira ADF status lozenge at text-[11px] (no text-[10px]) and sets light text (#f8fafc/#f1f5f9) on dark ADF highlight & table cell tints', () => {
      const adfDoc: AdfDocNode = {
        version: 1,
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'status',
                attrs: { text: 'IN REVIEW', color: 'blue', localId: 'st-1' },
              },
              {
                type: 'text',
                text: 'Dark highlight',
                marks: [
                  { type: 'backgroundColor', attrs: { color: '#0747A6' } },
                ],
              },
            ],
          },
          {
            type: 'table',
            content: [
              {
                type: 'tableRow',
                content: [
                  {
                    type: 'tableCell',
                    attrs: { background: '#0c2748' },
                    content: [
                      {
                        type: 'paragraph',
                        content: [{ type: 'text', text: 'Dark Cell' }],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      };

      const inlineHtml = adfInlineToEditorHtml([
        {
          type: 'text',
          text: 'Blue Highlight',
          marks: [{ type: 'backgroundColor', attrs: { color: '#0747A6' } }],
        },
      ]);
      expect(inlineHtml).toContain('background-color: #0747A6; color: #f8fafc');

      render(
        <JiraAdfEditor doc={adfDoc} onChangeDoc={vi.fn()} onNotify={vi.fn()} />
      );

      const statusLozenge = screen.getByTestId('adf-status-lozenge');
      expect(statusLozenge.className).toContain('text-[11px]');
      expect(statusLozenge.className).not.toContain('text-[10px]');

      const bgSpan = screen.getByText('Dark highlight');
      expect((bgSpan as HTMLElement).style.color).toBe('rgb(248, 250, 252)');

      const darkCell = screen
        .getByTestId('adf-table-block')
        .querySelector('td[style*="0c2748"], td[style*="12, 39, 72"]');
      expect(darkCell).not.toBeNull();
      expect((darkCell as HTMLElement).style.color).toBe('rgb(241, 245, 249)');
    });

    it('5. ensures Dark --sf-border-default (rgba(116, 132, 154, 0.88)) measures >= 3.0:1 against both --sf-bg-panel and --sf-bg-app', () => {
      const dark = THEME_PALETTES.dark;
      expect(dark['--sf-border-default']).toBe('rgba(116, 132, 154, 0.88)');
      expect(
        getContrastRatio(
          dark['--sf-border-default'],
          dark['--sf-bg-panel'],
          dark['--sf-bg-app']
        )
      ).toBeGreaterThanOrEqual(3.0);
      expect(
        getContrastRatio(dark['--sf-border-default'], dark['--sf-bg-app'])
      ).toBeGreaterThanOrEqual(3.0);
    });
  });
});

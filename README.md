# SideFlow — Background Slide-Out Desktop Utility Panel

**SideFlow (v1.12.0)** is an always-available desktop background utility built with **Electron 33**, **React 18**, **TypeScript**, **Tailwind CSS**, and **Lucide Icons** (**Windows 10/11 primary**; macOS `.dmg` & Linux builds are experimental/unverified). Designed for developers, architects, and power users, SideFlow lives quietly in the OS system tray (`skipTaskbar: true`) and slides out smoothly from the left or right edge of your primary or multi-monitor setup via a configurable global keyboard shortcut (default: `Alt + Space`), system tray menu, or subtle screen-edge peek handles.

It unifies three high-frequency daily workflows—plus a global `Ctrl+K` Command Palette & Clipboard History—into a single zero-context-switching panel with **Dark**, **Light**, and **High-Contrast** semantic themes, and includes an interactive **Desktop Simulation Mode** when run in a standard web browser.

---

## Table of Contents

1. [Executive Summary & Core Workflows](#1-executive-summary--core-workflows)
   - [ObjectDock-Style Categorized App Drawers](#11-objectdock-style-categorized-app-drawers)
   - [On-The-Fly Flowchart Scratchpad with Lucidchart Mermaid Bridge](#12-on-the-fly-flowchart-scratchpad-with-lucidchart-mermaid-bridge)
   - [Markdown (MD) & Jira ADF Voice-Dictated Scratchpad](#13-markdown-md--jira-adf-voice-dictated-scratchpad)
   - [Configurable Global Hotkey Recorder & Window Management](#14-configurable-global-hotkey-recorder--window-management)
2. [Architecture & Tech Stack](#2-architecture--tech-stack)
3. [Project Directory Structure](#3-project-directory-structure)
4. [Getting Started](#4-getting-started)
   - [Prerequisites & Installation](#41-prerequisites--installation)
   - [Development Web Mode](#42-development-web-mode)
   - [Native Electron Tray Mode](#43-native-electron-tray-mode)
   - [Production Build & Packaging](#44-production-build--packaging)
   - [Running Automated Tests](#45-running-automated-tests)
5. [IPC Channels & Data Models Reference](#5-ipc-channels--data-models-reference)
   - [Electron IPC Channels](#51-electron-ipc-channels)
   - [Preload ContextBridge API (`window.sideflow`)](#52-preload-contextbridge-api-windowsideflow)
   - [Core TypeScript Data Models (`src/types/sideflow.ts`)](#53-core-typescript-data-models-srctypessideflowts)
   - [Workspace Persistence Keys](#54-workspace-persistence-keys)

---

## 1. Executive Summary & Core Workflows

### 1.1 ObjectDock-Style Categorized App Drawers
Organize and launch local executables, scripts, folders, web URLs, and custom application URI protocols from categorized, collapsible drawers:
- **ObjectDock Hover Physics & Themes:** App tiles animate with spring elevation (`translateY(-3px) scale(1.04)` via `cubic-bezier(0.34, 1.4, 0.64, 1)`) and support selectable dock hover effects (`zoom`, `swing`, `glow`, `none`), tile densities (`compact`, `normal`, `large`), and **Lock Icons** protection against accidental edits or drags.
- **Categorized & Live Folder-Backed Drawers:** Create, double-click to rename, reorder, collapse/expand, filter via horizontal category pills, or link any drawer to a local OS folder (`folderPath`). `FolderWatcherManager` (`electron/folderWatcher.ts`) watches up to 16 local folders with 400ms debounced sync, manual/name/type sorting, UNC path rejection, and inline Retry/Relink recovery when directories move or deny access.
- **ObjectDock Mini Docklets Bar & Quick Favorites:** Toggleable docklets bar (`sideflow_show_docklets`) featuring live **CPU & RAM System Meter**, **Recycle Bin** (click to open or drag-and-drop any app tile to remove it), **Clock & Uptime** (one-click timestamp copy), and **Downloads** quick launcher—plus a pinned **Quick Favorites** bar and live **Running** process filter.
- **Direct OS Drag-and-Drop & Native Icon Cache:** Drag `.exe`, `.lnk`, `.appref-ms`, `.app`, `.bat`, `.cmd`, `.sh`, `.ps1`, `.py`, media files, design assets, or URLs directly from Windows Explorer, Taskbar/Start Menu, or Finder onto any Drawer Card. Native `.lnk`/executable icons are extracted and cached on disk under `sideflow-icon://cache/<sha1>.<ext>` (`electron/iconCache.ts`), with custom icon URL validation via shared `isSafeAppIconUrl`.
- **Per-App Hotkeys & `Ctrl+K` Clipboard Text + PNG History:** Bind quick `Alt+1..9` indices or custom global/local per-app hotkeys (`setAppHotkeys` with conflict reporting) alongside `Ctrl+K` **Command Palette** unified search across apps, flowcharts, notes, commands, and persistent **Clipboard Text + PNG History** (`type: 'text' | 'image'`, pin, save as note, delete, configurable `maxItems` and `retentionHours`).
- **Hardened Native Launcher (`shell: false`):** Clicking any tile dispatches `launch-native-app` over IPC. Allowlisted URI schemes (`https:`, `http:`, `vscode:`, `figma:`, `spotify:`, `slack:`, `notion:`, `obsidian:`, `ms-calculator:`, `mailto:`, `shell:`) execute safely, local executables launch via `spawn(..., { shell: false })` / `execFile` / `shell.openPath()` (and `.bat`/`.cmd` via `%SystemRoot%\System32\cmd.exe /c` with `shell: false`), and UNC network paths (`\\server\share`, `//...`) are blocked.

### 1.2 On-The-Fly Flowchart Scratchpad with Lucidchart Mermaid Bridge
Rapidly sketch system architectures, state machines, sequence flows, UML classes, and ER schemas without leaving your active workspace:
- **14 Vector SVG Node Shapes:** Choose from **Process**, **Decision**, **Terminal (Start/End)**, **Circle**, **Subroutine**, **Hexagon**, **Manual Operation**, **Priority Trapezoid**, **Delay / Wait Gate**, **Signal / Flag**, **Database Cylinder**, **Input / Output**, **Document Wave**, and **Callout / Note** via the searchable **Shapes (14)** Quick Shape Palette (with drag-and-drop canvas creation and 1-click shape morphing).
- **5 Mermaid Diagram Types & Starter Templates:** Author and round-trip **`flowchart`** (`TD`/`BT`/`LR`/`RL`), **`stateDiagram-v2`** (`[*]` pseudo-states, `<<choice>>`/`<<fork>>`/`<<join>>`, composite states), **`sequenceDiagram`** (actors, lifelines, self-messages, sync/async/cross operators), **`classDiagram`** (namespaces, stereotypes, members, multiplicities), and **`erDiagram`** (PK/FK/UK attributes, Crow-Foot cardinality)—backed by starter templates (`default`, `ci-cd`, `state-machine`, `microservice`, `uml-class`, `er-schema`).
- **Subgraphs, Swimlanes, Connectors & Minimap:** Group nodes into collapsible, color-coded **Subgraphs** or 1-click **Swimlanes** (with Style/Move popover & auto-fit), connect via **Curved Bezier**, **Orthogonal** (with obstacle avoidance), or **Straight** lines, adjust draggable/keyboard-nudgeable bend waypoints, trace dependencies with the **Critical-Path Highlighter**, inspect issues with the **Diagram Health Linter** (1-click orphan/decision fixes), and navigate large graphs via the interactive **Flow Minimap** (`FlowMinimap.tsx`).
- **Multi-Diagram Workspace & Exports:** Manage multiple named diagrams with per-diagram Undo/Redo (`sideflow_flow_diagrams_v1`), `Clear Canvas` confirmation `alertdialog` + 6-second `[Undo]` recovery, live **Mermaid Code Drawer** (`%% @sideflow-layout` metadata preservation), **PNG** clipboard/download export, standalone `.svg` export (`generateStandaloneSVG`), `.mmd` export, and **Lucidchart Sync** (`LucidModal.tsx`).

### 1.3 Markdown (MD) & Jira ADF Voice-Dictated Scratchpad
Author rich technical specs, Jira tickets, meeting notes, and multi-speaker voice transcripts in a dual-mode multi-note workspace:
- **Multi-Note Workspace & Recently Deleted Notes Trash:** Create, switch between, search (`Ctrl+F`), pin, color-code, `#tag`, duplicate, import (`.md` / `.adf.json`), and delete multiple persistent notes—protected by both 6-second `[Undo]` recovery (`Alt+U`) and a **Recently Deleted Notes Trash** drawer (`sideflow_notes_trash_v1`).
- **Per-Note `Markdown (MD)` ↔ `Jira ADF` Toggle & Bidirectional Conversion (`src/utils/adf.ts`):**
  - Switch any note between **`Markdown (MD)`** and **`Jira ADF`** (Atlassian Document Format Schema v1: `version: 1`, `type: 'doc'`) with unified Undo/Redo across format transitions and extended Markdown preview (GFM tables, `<details>`, callouts, `==highlight==`, `[STATUS: ...]`, `[DATE: ...]`).
  - **WYSIWYG Jira Cloud Description Editor (`JiraAdfEditor.tsx`, `JiraSlashMenu.tsx`):** Sticky roving-tabindex formatting toolbar, categorized `/` slash commands, inline tables/panels/expands/multi-column layouts/status lozenges/mentions/dates/emojis/smart cards, live Mermaid previews with **Flow** round-tripping, and **Copy for Jira** ProseMirror HTML clipboard serialization.
- **Spellcheck & Custom Dictionary (`F7`):** Inline wavy-red misspelling detection (`src/utils/spellcheck.ts`), portaled viewport-clamped right-click `SpellcheckContextMenu`, and `F7` **Proofing & Custom Dictionary** popover (`SpellcheckProofingPopover`) with Fix All, Ignore, `en-US`/`en-GB` variants, language sync (`setSpellCheckerLanguages`), and native Electron Hunspell dictionary persistence (`sideflow_custom_dictionary`).
- **Two-Source Dialogue Mode & 1-Click Python Faster-Whisper Installer (`VoiceBar.tsx`, `localSttEngine.ts`, `whisperWorker.ts`):**
  - **Two-Source Dialogue Mode:** Simultaneously capture Primary Microphone + PC System Audio Loopback (`getDisplayMedia`) or a secondary input device with configurable speaker labels, timestamps, and adaptive **Bleed Gate** suppression.
  - **1-Click Python Faster-Whisper Provisioner & Offline Engines:** Auto-provision an isolated Python `faster-whisper` (`CUDA` / `CPU int8`) venv with live step progress & cancellation, run in-app quantized WebGPU/WASM Whisper & Moonshine (`@huggingface/transformers` with `strictOfflineMode` enforcement and explicit `"Preload Model"` warmup), or use the zero-disk Windows SAPI `MemoryStream` daemon—plus custom dictionary `vocabulary` biasing, constructive `role="alert"` STT error banners (no silent prose corruption on mic/recognition failure), and an explicit `"Insert Sample Transcript"` demo trigger.

### 1.4 Configurable Global Hotkey Recorder & Window Management
Customize how SideFlow integrates with your desktop and multi-monitor environment:
- **Interactive Keybinding Recorder:** In **Config (Settings)**, record any modifier + key combination (e.g., `Alt + Space`, `Ctrl + Shift + Space`, `Alt + Q`), updating Electron's `globalShortcut.register()` and System Tray menu in real time.
- **Pin vs. Auto-Hide Mode:** Keep the panel pinned open alongside desktop windows or enable **Auto-Hide** to retract automatically on outside click / `window-blur`.
- **Multi-Monitor Routing & Companion Edge Tabs:** Route SideFlow across **Primary Only**, **Single Monitor**, **All Monitors** (follow-mouse), or **Selected Monitors** (`custom`) with per-monitor Left/Right bezel overrides, `#edge-peek-handle`, and lightweight frameless **Companion Edge-Tab** windows (`40×96px`, `electron/edge-tab.html`) on secondary displays.
- **Edge Docking, Drag-Resize & Semantic Themes:** Dock Left or Right (`sideflow_panel_edge`), resize from **15% to 90%** (`sideflow_panel_width_percent`, default `35%`), switch **Dark / Light / High-Contrast** themes (`sideflow_theme_preset`), enforce **Strict Offline Mode** (`sideflow_strict_offline`), run **Workspace Diagnostics**, inspect/restore **7-day rolling StoreEngine snapshots**, and verify GitHub Releases updates with **Ed25519** signature checks (`electron/updateVerifier.ts`).

---

## 2. Architecture & Tech Stack

SideFlow uses a strict process-isolated Electron architecture paired with a dual-mode React 18 frontend that runs seamlessly as both a native OS tray application and a standalone web application.

```mermaid
flowchart TB
    subgraph OS["Operating System Layer (Windows 10/11 Primary; Experimental macOS/Linux)"]
        Tray["System Tray Icon & Monitor Submenu"]
        Hotkey["Global Hotkeys (Panel + Per-App Shortcuts)"]
        Shell["Hardened Launcher (spawn shell:false / openExternal / openPath)"]
        FS["Rolling StoreEngine (sideflow-config.json + 7-Day Snapshots)"]
        Watch["FolderWatcherManager & Clipboard Text/PNG Watcher"]
    end

    subgraph Main["Electron Main Process (electron/*.ts)"]
        WinMgr["Frameless BrowserWindow & Companion Edge Tabs (edge-tab.html)"]
        IPCMain["ipcMain Handlers & Sender-Validated Emitters (ipcContract.ts)"]
        Icons["Icon Cache Protocol (sideflow-icon://cache/*)"]
        Updater["GitHub Auto-Updater + Ed25519 Manifest Verifier"]
        STTWorker["Python faster-whisper / Windows SAPI Daemon"]
    end

    subgraph Preload["Isolated Preload Bridge (electron/preload.ts)"]
        Bridge["contextBridge.exposeInMainWorld('sideflow')"]
        WebUtils["webUtils.getPathForFile(file)"]
    end

    subgraph Renderer["React 18 + TypeScript Renderer (src/)"]
        App["App.tsx (Slide-Out Shell, Toast Queue, Hotkey & Theme Sync)"]
        Palette["CommandPalette (Ctrl+K Unified Search + Clipboard Text/PNG History)"]
        Dock["DockView / DrawerCard / AppTile (Docklets & Live Folders)"]
        Flow["FlowCanvas / FlowMinimap / LucidModal (14 Shapes & 5 Mermaid Types)"]
        Notes["NotesView / JiraAdfEditor / SpellcheckMenu / VoiceBar"]
        Settings["SettingsView / OnboardingModal / ElectronModal"]
        Storage["useLocalStorage Hook (localStorage + StoreEngine Sync)"]
    end

    Hotkey -->|"Triggers Display/App Action"| WinMgr
    Tray -->|"Menu Navigation & Monitor Routing"| WinMgr
    WinMgr <-->|"IPC Invoke & Send"| Bridge
    IPCMain -->|"launch-native-app"| Shell
    IPCMain <-->|"store-get-all / restore-store-backup"| FS
    IPCMain <-->|"set-watched-folders / clipboard-image-captured"| Watch
    IPCMain <-->|"extract-file-icon / sideflow-icon://"| Icons
    IPCMain <-->|"check-for-updates / cancel-update-download"| Updater
    IPCMain <-->|"transcribe-audio-local / install-local-python-stt"| STTWorker
    Bridge <-->|"window.sideflow"| App
    App --> Palette
    App --> Dock
    App --> Flow
    App --> Notes
    App --> Settings
    App <--> Storage
```

### Technology Stack Summary

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Desktop Shell** | **Electron 33** (`electron`, `electron-builder`, `electron-updater`) | Sandboxed frameless overlay, multi-monitor companion edge tabs, System Tray, `globalShortcut`, Ed25519-verified GitHub auto-updates, hardened `shell: false` native execution |
| **Frontend UI** | **React 18.3** + **TypeScript 5.7** | Component architecture, strongly typed contracts, portaled modals/popovers |
| **Build Tooling** | **Vite 6** + `concurrently` + `wait-on` | Instant HMR for web and synchronized Electron development (`__APP_VERSION__` injection) |
| **Styling & Themes** | **Tailwind CSS 3.4** + CSS Container Queries & Custom Properties | Dark glassmorphism, Light, and High-Contrast themes (`themeTokens.ts`), forced-colors & reduced-motion support |
| **Icons** | **Lucide React** (`lucide-react`) | Dynamic 22-icon catalog (`DynamicIcon.tsx`) plus cached OS icons (`sideflow-icon://`) |
| **Persistence** | `localStorage` + Electron `StoreEngine` | Synchronous renderer updates mirrored to atomic `sideflow-config.json` with 7-day rolling snapshots |
| **Automated Testing** | **Vitest 2** + **React Testing Library** + **Playwright** + **`@axe-core/playwright`** | Unit, JSDOM integration, Electron/Python E2E, and real-browser WCAG 2.2 AA accessibility smoke tests |

---

## 3. Project Directory Structure

```text
SideFlow/
├── electron/
│   ├── main.ts                         # Electron Main Process: BrowserWindow, companion edge tabs, Tray, globalShortcut, updater, IPC
│   ├── preload.ts                      # ContextBridge exposing typed window.sideflow API & webUtils.getPathForFile
│   ├── ipcContract.ts                  # Type-only canonical IPC & SideFlowElectronBridge contract shared across Electron/Renderer
│   ├── storeEngine.ts                  # Atomic JSON store with Windows retry backoff & 7-day rolling backup snapshots
│   ├── iconCache.ts                    # Disk-backed SHA-1 icon cache & sideflow-icon:// custom protocol resolver
│   ├── updateVerifier.ts               # Ed25519 release manifest verifier, UNC/shell URI guards, Win32 path & CLI arg helpers
│   ├── clipboardImage.ts               # PNG clipboard watcher, deduplication & safe clipboard image read/write helpers
│   ├── folderWatcher.ts                # Debounced fs.watch manager (16-folder cap, UNC rejection) for live folder drawers
│   ├── edge-tab.html                   # Lightweight frameless companion edge-tab window shell for secondary monitors
│   ├── edge-tab.js                     # Companion edge-tab renderer logic (theme sync, hover click-through, dictation badge)
│   ├── installer.nsh                   # Windows NSIS per-user installer customization script
│   ├── stt_worker.py                   # Optional local Python faster-whisper (CUDA/CPU int8) speech-to-text worker
│   └── icon.png                        # System tray & application icon asset
├── src/
│   ├── components/
│   │   ├── DockDrawers/
│   │   │   ├── AppTile.tsx             # ObjectDock app tile with hover actions, touch overflow menu, hotkeys & file drop
│   │   │   ├── DockView.tsx            # Search, favorites, ObjectDock mini docklets, category filters, Add/Edit modals
│   │   │   └── DrawerCard.tsx          # Collapsible category/folder-backed drawer with OS file/URL drag-and-drop
│   │   ├── Flowchart/
│   │   │   ├── FlowCanvas.tsx          # 14-shape SVG node canvas, 5 Mermaid modes, subgraphs, linter, critical path & PNG/SVG export
│   │   │   ├── FlowMinimap.tsx         # Collapsible interactive SVG bird's-eye minimap radar & camera panner
│   │   │   └── LucidModal.tsx          # Bi-directional Mermaid.js generator/parser, live SVG preview & Lucidchart launcher
│   │   ├── Notes/
│   │   │   ├── JiraAdfEditor.tsx       # WYSIWYG Jira Cloud Description Editor (ADF v1 toolbar, tables, panels, layouts & pills)
│   │   │   ├── JiraSlashMenu.tsx       # Categorized '/' slash-command popover & validated link editor
│   │   │   ├── NotesView.tsx           # Multi-note tabs, Trash recovery, MD <-> Jira ADF switcher, Spellcheck & import/export
│   │   │   ├── SpellcheckMenu.tsx      # Portaled right-click spellcheck menu & F7 Proofing/Custom Dictionary popover
│   │   │   └── VoiceBar.tsx            # Hybrid local/WebGPU/Python STT + Two-Source Dialogue Mode dictation controller
│   │   ├── Settings/
│   │   │   └── SettingsView.tsx        # Hotkeys, multi-monitor routing, panel width, themes, updates, diagnostics & backups
│   │   ├── CommandPalette.tsx          # Global Ctrl+K WAI-ARIA combobox across apps, flows, notes, commands & Clipboard History
│   │   ├── DynamicIcon.tsx             # 22-icon Lucide React catalog resolver
│   │   ├── ElectronModal.tsx           # Reference modal displaying hardened Electron wrapper setup & code
│   │   ├── FloatingPortal.tsx          # Viewport-clamped floating popover portal (z-90, capture Escape, outside dismiss)
│   │   ├── Header.tsx                  # Panel header with <nav> + <div role="tablist">, Pin toggle, Ctrl+K & Wide Studio triggers
│   │   ├── Modal.tsx                   # Portaled WCAG 2.2 AA dialog/alertdialog wrapper (z-70, focus trap, portal dismissal)
│   │   ├── OnboardingModal.tsx         # 3-step first-run setup wizard (shortcuts, docking/width, multi-monitor routing)
│   │   └── SideFlowIcon.tsx            # Branded SVG application emblem component
│   ├── hooks/
│   │   └── useLocalStorage.ts          # Persistent state hook synced with localStorage, cross-tab events & StoreEngine
│   ├── test/
│   │   ├── e2e/                        # Electron process, Python STT, workflow integration & Playwright + axe-core smoke suites
│   │   └── *.test.{ts,tsx}             # Vitest + RTL unit, accessibility, security & UI/UX remediation suites
│   ├── types/
│   │   └── sideflow.ts                 # Core TypeScript interfaces (AppDrawer, FlowNode, NoteItem, AdfDocNode, ClipboardHistoryEntry, etc.)
│   ├── utils/
│   │   ├── adf.ts                      # Atlassian Document Format (ADF v1) AST validator, Markdown <-> ADF & Jira HTML serializer
│   │   ├── adfDom.ts                   # Jira ADF WYSIWYG DOM serializer/parser, clipboard paste sanitizer & cursor/mark helpers
│   │   ├── clipboardHistory.ts         # Text + PNG clipboard history normalization, pinning, retention & deduplication
│   │   ├── defaults.ts                 # APP_VERSION, default drawers, starter flowcharts, notes, shortcut & monitor helpers
│   │   ├── fileMeta.ts                 # File path extraction, icon URL validation, CLI arg splitting, sorting & native execution
│   │   ├── lazyWithPreload.tsx         # Suspense lazy wrapper with preloading, status skeletons & platform shortcut labels
│   │   ├── localSttEngine.ts           # Hybrid local/WebGPU/native speech-to-text audio capture, VAD & bleed-gate engine
│   │   ├── mermaid.ts                  # 5-diagram Mermaid compiler/parser, DAG layout, linter, SVG & PNG exporters
│   │   ├── spellcheck.ts               # Client-side dictionary, suggestions, en-GB/contraction support & ADF/MD scanner
│   │   ├── themeTokens.ts              # Contrast-verified Dark, Light & High-Contrast CSS token palettes
│   │   ├── whisperWorker.ts            # WebGPU / WASM Transformers.js Whisper & Moonshine worker with LRU cache
│   │   └── workspaceBackup.ts          # Portable backup schema validator, sanitizer & import stats
│   ├── App.tsx                         # Root slide-out container, resize handle, toast queue, global shortcuts & Web simulator
│   ├── index.css                       # Tailwind directives, container queries, theme overrides, forced-colors & dock animations
│   └── main.tsx                        # React 18 DOM entry point
├── CHANGELOG.md                        # Versioned release notes (Keep a Changelog)
├── index.html                          # HTML shell
├── package.json                        # Scripts, dependencies, and electron-builder packaging configuration
├── postcss.config.js                   # PostCSS configuration for Tailwind CSS
├── tailwind.config.js                  # Tailwind CSS theme and content scanning setup
├── tsconfig.json                       # TypeScript configuration for React renderer
├── tsconfig.electron.json              # TypeScript configuration for compiling electron/ to dist-electron/
└── vite.config.ts                      # Vite bundler, __APP_VERSION__ injection, and Vitest configuration
```

---

## 4. Getting Started

### 4.1 Prerequisites & Installation

#### ⚡ Option A: Warning-Free 1-Line Windows Install (Recommended for End Users)
Run the following one-liner in **PowerShell** on **Windows 10/11** to download the latest release from GitHub, verify its SHA-512 checksum against `latest.yml`, strip the browser Mark-of-the-Web (`Zone.Identifier`) stream (preventing Microsoft Defender SmartScreen popups), and install silently per-user with **zero UAC elevation prompts**:

```powershell
irm https://raw.githubusercontent.com/NeoShadow7366/SideFlow/master/install.ps1 | iex
```

#### 🛠️ Option B: Build & Install from Source (Developers)

- **Node.js:** `v24+` (LTS; CI runs on **Node.js 24**, `v20+` compatible)
- **npm:** `v9.0.0` or higher
- **Supported Platforms:** **Windows 10/11** is the primary supported & CI-verified platform (NSIS & Portable `.exe`). **macOS** (`.dmg`) and **Linux** builds are **experimental / unverified**.

Install project dependencies from the repository root:

```bash
npm install

# Optional: Build and silently install the local Windows NSIS package with zero warnings
npm run install:local
```

### 4.2 Development Web Mode

Run SideFlow in a standard web browser with Vite's Hot Module Replacement (HMR). When opened outside Electron, SideFlow automatically enables **Desktop Simulation Mode**, providing an interactive desktop background, multi-monitor cursor/edge-tab simulator, and simulated OS taskbar/system tray menu:

```bash
# Start Vite dev server at http://localhost:5173
npm run dev

# Preview the production web bundle locally
npm run preview
```

### 4.3 Native Electron Tray Mode

Launch SideFlow as a frameless, edge-docked native desktop overlay with live HMR, OS-level `Alt + Space` shortcut registration, System Tray icon, multi-monitor companion edge tabs, and hardened native launching:

```bash
# Run Vite dev server + compile Electron TypeScript + launch Electron concurrently
npm run electron:dev

# Or build both renderer and Electron main process and start Electron in production mode
npm run electron:start
```

### 4.4 Production Build & Packaging

Compile TypeScript, bundle the React frontend into `dist/`, compile the Electron main and preload scripts into `dist-electron/`, and package native desktop binaries via `electron-builder`:

```bash
# Typecheck, build web bundle (dist/), and compile Electron main/preload (dist-electron/)
npm run build

# Package an unpacked native application directory into release/
npm run electron:pack

# Build Windows NSIS & Portable .exe installers (experimental .dmg on macOS) into release/
npm run electron:dist

# Build Windows NSIS installer and publish update artifacts to GitHub Releases
npm run electron:publish
```

### 4.5 Running Automated Tests

SideFlow uses **Vitest**, **React Testing Library**, **Playwright**, and **`@axe-core/playwright`** for automated verification:

```bash
# Execute the full unit, JSDOM, Node E2E & browser smoke test suite
npm test

# Run Electron process & Python STT E2E tests
npm run test:e2e

# Build dist/ and run the real-browser Playwright + axe-core WCAG 2.2 AA smoke suite
npm run test:browser

# Run Vitest in interactive watch mode during development
npm run test:watch
```

---

## 5. IPC Channels & Data Models Reference

### 5.1 Electron IPC Channels

Implemented in [`electron/main.ts`](electron/main.ts) (with `isMainSender` and `isCompanionSender` origin verification on IPC handlers), contracted in [`electron/ipcContract.ts`](electron/ipcContract.ts), and bridged in [`electron/preload.ts`](electron/preload.ts):

| IPC Channel | Direction | Transport | Payload | Behavior |
| :--- | :--- | :--- | :--- | :--- |
| `launch-native-app` | Renderer → Main | `invoke` | `command: string, args?: string[]` | Rejects UNC paths; launches allowlisted URIs via `shell.openExternal()`, local files via `shell.openPath()`, and executables/scripts via `spawn(..., { shell: false })` (`.bat`/`.cmd` via `System32\cmd.exe /c`). Returns `{ success: boolean; error?: string }`. |
| `update-global-shortcut` | Renderer → Main | `invoke` | `accelerator: string` | Unregisters previous panel shortcut, validates & registers the new Electron accelerator, and refreshes the System Tray menu and tooltip. Returns `boolean`. |
| `set-app-hotkeys` | Renderer → Main | `invoke` | `bindings: AppGlobalHotkeyBinding[]` | Registers per-app global shortcuts (`Alt+1..9`, `Ctrl+Shift+...`, `F1–F12`), returning `{ registeredCount: number; skippedConflicts?: string[] }`. |
| `app-hotkey-triggered` | Main → Renderer | `webContents.send` | `{ id, name, cmd }` | Emitted when a registered global per-app shortcut is pressed. |
| `set-panel-visibility` | Bidirectional | `send` | `visible: boolean` | Updates `isPanelVisible`, toggles `mainWindow` click-through forwarding, focuses `mainWindow` on open, and syncs companion edge-tab windows. |
| `set-panel-edge` / `set-panel-width-percent` | Renderer → Main | `send` | `'left' \| 'right'` / `number` | Sets global screen edge or clamps extended panel width (`15`–`90`%, min `320px`), updates `mainWindow` bounds, and persists to `StoreEngine`. |
| `set-ignore-mouse-events` | Renderer → Main | `send` | `ignore: boolean` | Enables/disables OS click-through forwarding (`{ forward: true }`) when retracted. |
| `get-display-state` / `set-monitor-settings` / `activate-display` | Renderer → Main | `invoke` | `void` / `MonitorSettings` / `{ displayId, openPanel? }` | Enumerates connected displays, persists multi-monitor routing, moves `mainWindow` cross-DPI safely, and returns `Promise<DisplayStatePayload>`. |
| `display-state-changed` | Main → Renderer | `webContents.send` | `DisplayStatePayload` | Broadcast on monitor hotplug/rescale or Tray monitor routing changes. |
| `set-edge-handle-state` | Renderer → Main | `send` | `{ showEdgeHandle, isDictating, shortcutLabel, theme? }` | Syncs peek handle visibility, dictation indicator, shortcut tooltip, and theme preset to companion edge-tab windows. |
| `prepare-edge-tab-click` / `edge-tab-clicked` / `set-companion-ignore-mouse` / `edge-tab-update` | Companion ↔ Main | `send` | Display ID & edge state | Coordinates hover click-through and cross-monitor panel summoning on `electron/edge-tab.html`. |
| `open-file-dialog` / `open-directory-dialog` | Renderer → Main | `invoke` | `void` | Opens native OS file (`multiSelections`) or directory picker dialogs. |
| `read-directory-items` / `set-watched-folders` / `folder-drawer-changed` | Renderer ↔ Main | `invoke` / `send` | `dirPath: string` / `paths: string[]` | Reads local directories (throwing on `ENOENT`/`EACCES` or UNC paths) and manages debounced `FolderWatcherManager` watches (`max 16`). |
| `extract-file-icon` / `resolve-shortcut-item` | Renderer → Main | `invoke` | `filePath: string` | Resolves `.lnk`/executable targets + `%ENVVAR%` icon paths and caches raster icons under `sideflow-icon://cache/<sha1>.<ext>`. |
| `get-system-metrics` / `get-running-processes` | Renderer → Main | `invoke` | `void` | Returns CPU, RAM, uptime (`SystemMetrics`) and active process names for Docklets & Running filters. |
| `clipboard-write-text` / `clipboard-write-png-data-url` / `set-clipboard-monitor` | Renderer → Main | `invoke` | `string` / `{ enabled, paused }` | Safely writes text or validated PNG data URLs to the OS clipboard and manages background text + PNG clipboard polling. |
| `clipboard-text-captured` / `clipboard-image-captured` | Main → Renderer | `webContents.send` | `{ text, capturedAt }` / `{ dataUrl, width, height, capturedAt }` | Streams newly captured text snippets and bounded PNG screenshots to `CommandPalette` Clipboard History. |
| `get-local-stt-status` / `install-local-python-stt` / `cancel-local-python-stt` / `python-stt-install-progress` | Renderer ↔ Main | `invoke` / `send` | `void` / `PythonSttInstallProgress` | Detects `faster-whisper` (CUDA/CPU) and Windows SAPI, runs or cancels 1-click isolated Python venv provisioning, and streams step progress. |
| `warmup-local-stt` / `transcribe-audio-local` | Renderer → Main | `invoke` | Warmup config / PCM16 + `vocabulary?` + `promptContext?` | Pre-warms native Python/SAPI workers and transcribes audio buffers offline with preserved custom dictionary vocabulary. |
| `onnx-model-cache-get` / `onnx-model-cache-put` | Renderer → Main | `invoke` | `url: string` / `{ url, bytes, headers? }` | Disk-backed local cache for WebGPU/WASM Whisper & Moonshine model weights. |
| `spellcheck-add-word` / `spellcheck-remove-word` / `spellcheck-clear-dictionary` / `spellcheck-set-languages` / `spellcheck-replace-misspelling` / `spellcheck-context-menu` | Renderer ↔ Main | `invoke` / `send` | Word / language tags / context params | Syncs custom dictionary and active languages with Electron's Hunspell spellchecker and forwards right-click context menu events. |
| `get-auto-launch` / `set-auto-launch` | Renderer → Main | `invoke` | `void` / `boolean` | Queries or updates OS login startup (`PORTABLE_EXECUTABLE_FILE` / `execPath`) and `sideflow_open_at_login`. |
| `get-update-status` / `check-for-updates` / `cancel-update-download` / `install-update-now` / `update-status-changed` | Renderer ↔ Main | `invoke` / `send` | `void` / `AppUpdateState` | Checks GitHub Releases (respecting `strictOfflineMode`, verifying Ed25519 manifest signatures), cancels active downloads, or quits and installs. |
| `store-get-all` / `store-get-all-sync` / `store-set` | Renderer → Main | `invoke` / `send` | `{ key, value }` | Reads and atomically persists workspace keys to `sideflow-config.json` via `StoreEngine`. |
| `list-store-backups` / `create-store-backup-now` / `restore-store-backup` / `open-user-data-folder` / `run-workspace-diagnostics` | Renderer → Main | `invoke` | `void` / `fileName: string` | Lists/creates/restores rolling `StoreEngine` snapshots, opens `userData`, and returns `WorkspaceDiagnosticsReport`. |
| `switch-tab` / `window-blur` / `onOpenOnboardingWizard` / `onOpenCommandPalette` | Main → Renderer | `webContents.send` | `TabId` / `void` | Dispatches System Tray tab navigation, Auto-Hide blur retraction, and Tray wizard/palette actions. |

---

### 5.2 Preload ContextBridge API (`window.sideflow`)

[`electron/ipcContract.ts`](electron/ipcContract.ts) defines the canonical type-only `SideFlowElectronBridge` and `SideFlowElectronAPI` contracts implemented by [`electron/preload.ts`](electron/preload.ts) via `contextBridge.exposeInMainWorld('sideflow', ...)` with `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`:

```typescript
export interface SideFlowElectronBridge {
  isElectron: boolean;
  launchNativeApp: (command: string, args?: string[]) => Promise<{ success: boolean; error?: string }>;
  updateGlobalShortcut: (accelerator: string) => Promise<boolean>;
  setAppHotkeys?: (
    bindings: AppGlobalHotkeyBinding[]
  ) => Promise<{ registeredCount: number; skippedConflicts?: string[] }>;
  onAppHotkeyTriggered?: (
    callback: (payload: { id: string; name: string; cmd: string }) => void
  ) => () => void;
  setPanelVisibility: (visible: boolean) => void;
  setPanelEdge?: (edge: PanelEdge) => void;
  setPanelWidthPercent?: (widthPercent: number) => void;
  setIgnoreMouseEvents?: (ignore: boolean) => void;
  getDisplayState?: () => Promise<DisplayStatePayload>;
  setMonitorSettings?: (settings: MonitorSettings) => Promise<DisplayStatePayload>;
  activateDisplay?: (displayId: number, openPanel?: boolean) => Promise<DisplayStatePayload>;
  setEdgeHandleState?: (state: {
    showEdgeHandle: boolean;
    isDictating: boolean;
    shortcutLabel: string;
    theme?: ThemePreset;
  }) => void;
  onDisplayStateChanged?: (callback: (state: DisplayStatePayload) => void) => () => void;
  clickEdgeTab?: (displayId: number) => void;
  prepareEdgeTabClick?: () => void;
  setCompanionIgnoreMouse?: (displayId: number, ignore: boolean) => void;
  onEdgeTabUpdate?: (
    callback: (payload: {
      displayId: number;
      edge: PanelEdge;
      isDictating: boolean;
      shortcutLabel: string;
      displayName?: string;
      isOpenElsewhere?: boolean;
      theme?: ThemePreset;
    }) => void
  ) => () => void;
  openFileDialog: () => Promise<string[]>;
  openDirectoryDialog?: () => Promise<string | null>;
  readDirectoryItems?: (dirPath: string) => Promise<DirectoryEntryItem[]>;
  setWatchedFolders?: (paths: string[]) => Promise<{ watchedCount: number }>;
  onFolderDrawerChanged?: (callback: (payload: { folderPath: string }) => void) => () => void;
  extractFileIcon?: (filePath: string) => Promise<string | null>;
  resolveShortcutItem?: (rawPathOrName: string) => Promise<{
    name: string;
    cmd: string;
    args?: string;
    iconDataUrl: string | null;
  } | null>;
  getSystemMetrics?: () => Promise<SystemMetrics>;
  getRunningProcesses?: () => Promise<string[]>;
  getPathForFile: (file: File) => string;
  onSetPanelVisibility: (callback: (visible: boolean) => void) => () => void;
  onSwitchTab: (callback: (tab: TabId) => void) => () => void;
  onWindowBlur: (callback: () => void) => () => void;
  onOpenOnboardingWizard?: (callback: () => void) => () => void;
  onOpenCommandPalette?: (callback: () => void) => () => void;
  storeGetAll: () => Promise<Record<string, unknown>>;
  getInitialStoreSnapshot?: () => Record<string, unknown> | null;
  storeSet: (key: string, value: unknown) => void;
  listStoreBackups?: () => Promise<{
    backups: StoreBackupSnapshot[];
    storePath: string;
    backupsDir: string;
  }>;
  createStoreBackupNow?: () => Promise<{
    success: boolean;
    created?: StoreBackupSnapshot | null;
    backups: StoreBackupSnapshot[];
  }>;
  restoreStoreBackup?: (fileName: string) => Promise<{
    success: boolean;
    store?: Record<string, unknown>;
    error?: string;
  }>;
  openUserDataFolder?: () => Promise<{ success: boolean; path?: string; error?: string }>;
  runWorkspaceDiagnostics?: () => Promise<WorkspaceDiagnosticsReport>;
  getLocalSttStatus?: () => Promise<LocalSttStatus>;
  installLocalPythonStt?: () => Promise<{
    success: boolean;
    cancelled?: boolean;
    message?: string;
    error?: string;
    status?: LocalSttStatus;
  }>;
  cancelLocalPythonStt?: () => Promise<{ success: boolean; error?: string }>;
  onInstallPythonSttProgress?: (
    callback: (progress: PythonSttInstallProgress) => void
  ) => () => void;
  warmupLocalStt?: (payload?: {
    lang?: string;
    modelSize?: WhisperModelId;
    preferEngine?: SttEngineMode;
  }) => Promise<{ success: boolean; engineUsed?: string; durationMs?: number; error?: string }>;
  transcribeAudioLocal?: (payload: {
    pcm16Base64: string;
    sampleRate: number;
    lang: string;
    modelSize?: WhisperModelId;
    preferEngine?: SttEngineMode;
    promptContext?: string;
    vocabulary?: string[];
    lowLatency?: boolean;
    isPartial?: boolean;
    preTrimmed?: boolean;
    preNormalized?: boolean;
  }) => Promise<LocalTranscriptionResult>;
  onnxModelCacheGet?: (
    url: string
  ) => Promise<{ bytes: Uint8Array; headers: Record<string, string> } | null>;
  onnxModelCachePut?: (payload: {
    url: string;
    bytes: Uint8Array;
    headers?: Record<string, string>;
  }) => Promise<boolean>;
  addWordToSpellCheckerDictionary?: (word: string) => Promise<boolean>;
  removeWordFromSpellCheckerDictionary?: (word: string) => Promise<boolean>;
  clearSpellCheckerDictionary?: () => Promise<boolean>;
  setSpellCheckerLanguages?: (languages: string[]) => Promise<boolean>;
  replaceMisspelling?: (replacement: string) => Promise<boolean>;
  onSpellCheckContextMenu?: (
    callback: (params: {
      x: number;
      y: number;
      misspelledWord: string;
      dictionarySuggestions: string[];
      selectionText: string;
      isEditable: boolean;
    }) => void
  ) => () => void;
  writeClipboardImage?: (dataUrl: string) => Promise<boolean>;
  writeClipboardText?: (text: string) => Promise<boolean>;
  setClipboardMonitor?: (config: { enabled: boolean; paused: boolean }) => Promise<{ active: boolean }>;
  onClipboardTextCaptured?: (callback: (payload: { text: string; capturedAt: number }) => void) => () => void;
  onClipboardImageCaptured?: (
    callback: (payload: { dataUrl: string; width: number; height: number; capturedAt: number }) => void
  ) => () => void;
  getAutoLaunch?: () => Promise<AutoLaunchState>;
  setAutoLaunch?: (enabled: boolean) => Promise<AutoLaunchState>;
  getUpdateStatus?: () => Promise<AppUpdateState>;
  checkForUpdates?: () => Promise<AppUpdateState>;
  cancelUpdateDownload?: () => Promise<{ success: boolean; error?: string }>;
  installUpdateNow?: () => Promise<{ success: boolean; error?: string }>;
  onUpdateStatus?: (callback: (state: AppUpdateState) => void) => () => void;
}
```

---

### 5.3 Core TypeScript Data Models (`src/types/sideflow.ts`)

Defined in [`src/types/sideflow.ts`](src/types/sideflow.ts) (re-exporting shared IPC types from [`electron/ipcContract.ts`](electron/ipcContract.ts)):

```typescript
export type AccentColor = 'indigo' | 'cyan' | 'emerald' | 'amber' | 'rose' | 'purple';

export type TabId = 'drawers' | 'flowchart' | 'notes' | 'settings';

export type PanelEdge = 'left' | 'right';

export type ThemePreset = 'dark' | 'light' | 'high-contrast';

export type MonitorMode = 'primary' | 'single' | 'all' | 'custom';

export interface AppItem {
  id: string;
  name: string;
  cmd: string;               // Full OS file path (C:\...\app.exe) or URI (vscode://)
  args?: string;             // Optional CLI arguments (e.g. from .lnk shortcuts)
  icon: string;              // Lucide icon identifier
  color: AccentColor;
  customIconUrl?: string;    // Validated data:image/*, blob:, https://, or sideflow-icon://cache/*
  hotkey?: string;           // Optional per-app shortcut (e.g., "Alt+1", "F12")
  favorite?: boolean;
}

export interface AppDrawer {
  id: string;
  title: string;
  collapsed: boolean;
  apps: AppItem[];
  folderPath?: string;       // Optional synced local folder path (watched via FolderWatcherManager)
  sortBy?: 'manual' | 'name' | 'type';
}

export type FlowNodeType =
  | 'process'
  | 'decision'
  | 'start'
  | 'database'
  | 'subroutine'
  | 'io'
  | 'circle'
  | 'hexagon'
  | 'asymmetric'
  | 'document'
  | 'manual'
  | 'trapezoid'
  | 'delay'
  | 'note';

export interface FlowNode {
  id: string;
  type: FlowNodeType;
  text: string;
  x: number;
  y: number;
  color?: AccentColor;
  stereotype?: string;
  members?: string[];
}

export interface FlowEdge {
  from: string;
  to: string;
  label?: string;
  style?: 'solid' | 'dotted' | 'thick';
  arrow?: 'arrow' | 'none' | 'bidirectional' | 'circle' | 'cross';
  cardinality?: string;
  curve?: 'bezier' | 'orthogonal' | 'straight';
  waypoint?: { x: number; y: number };
}

export interface FlowSubgraph {
  id: string;
  title: string;
  nodeIds: string[];
  collapsed?: boolean;
  color?: AccentColor;
}

export interface FlowchartState {
  nodes: FlowNode[];
  edges: FlowEdge[];
  direction?: 'TD' | 'BT' | 'LR' | 'RL';
  subgraphs?: FlowSubgraph[];
  diagramType?: 'flowchart' | 'stateDiagram-v2' | 'sequenceDiagram' | 'classDiagram' | 'erDiagram';
  edgeCurve?: 'bezier' | 'orthogonal' | 'straight';
}

export type NoteFormatMode = 'markdown' | 'adf';

export interface AdfDocNode {
  version: 1;
  type: 'doc';
  content: AdfBlockNode[];
}

export interface NoteItem {
  id: string;
  title: string;
  body: string;
  format?: NoteFormatMode;   // 'markdown' (default) | 'adf' (Jira Cloud ADF v1)
  adfDoc?: AdfDocNode;       // Canonical ADF v1 document AST when format === 'adf'
  updatedAt?: number;
  pinned?: boolean;
  color?: AccentColor;
  tags?: string[];
}

export interface ClipboardHistoryEntry {
  id: string;
  type?: 'text' | 'image';   // Default/omitted treated as 'text' for backwards compatibility
  text: string;              // Descriptive label for images (e.g., "[PNG Image 640x480]")
  imageDataUrl?: string;
  imageWidth?: number;
  imageHeight?: number;
  capturedAt: number;
  pinned?: boolean;
}

export interface ClipboardHistorySettings {
  enabled: boolean;
  paused: boolean;
  maxItems: number;
  retentionHours: number;
}
```

---

### 5.4 Workspace Persistence Keys

Managed via [`useLocalStorage`](src/hooks/useLocalStorage.ts) in `localStorage` and atomically mirrored to `sideflow-config.json` (with rolling backups in `userData/backups/`) via `StoreEngine`:

| Key | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `sideflow_drawers` | `AppDrawer[]` | `defaultDrawers` (3 categories, 10 apps) | Categorized ObjectDock drawers, live folder links, favorites, hotkeys & tiles |
| `sideflow_show_docklets` | `boolean` | `true` | Toggles the ObjectDock Mini Docklets bar (System Meter, Recycle Bin, Clock, Downloads) |
| `sideflow_dock_effect` | `DockHoverEffect` | `'zoom'` | App tile hover physics (`'zoom'`, `'swing'`, `'glow'`, `'none'`) |
| `sideflow_dock_size` | `DockIconSize` | `'normal'` | App tile icon density (`'compact'`, `'normal'`, `'large'`) |
| `sideflow_lock_icons` | `boolean` | `false` | Locks app tiles against accidental drag, edit, or removal |
| `sideflow_flow` | `FlowchartState` | `defaultFlowData` (4 nodes, 3 edges) | Active Flowchart Studio nodes, coordinates, subgraphs, and connectors |
| `sideflow_flow_diagrams_v1` | `FlowDiagramItem[]` | Seeded 2 starter diagrams | Multi-diagram workspace list with independent diagram states |
| `sideflow_active_diagram_id` | `string` | `'flow-1'` | Active diagram ID in Flowchart Studio |
| `sideflow_flow_minimap` | `boolean` | `true` | Whether the interactive Flowchart Minimap radar is expanded on the canvas |
| `sideflow_notes` | `NoteItem[]` | `defaultNotes` (2 starter notes) | Multi-note scratchpad titles, Markdown bodies, Jira ADF v1 ASTs, pins, colors & tags |
| `sideflow_active_note_id` | `string` | `'note-1'` | Currently selected note ID |
| `sideflow_notes_trash_v1` | `NoteItem[]` | `[]` | Recently Deleted Notes Trash store for one-click note recovery |
| `sideflow_notes_view_mode` | `'edit' \| 'split' \| 'preview'` | `'edit'` | Active editor layout mode in Notes & Jira ADF |
| `sideflow_spellcheck_enabled` | `boolean` | `true` | Enables inline spellcheck underlining & proofing popover |
| `sideflow_custom_dictionary` | `string[]` | `[]` | User-added custom spellcheck dictionary words (also fed to STT `vocabulary`) |
| `sideflow_stt_settings` | `SttSettings` | `{ lang: 'en-US', engineMode: 'auto', ... }` | Local STT engine, model size, mic selection, Instant Mode, Dialogue Mode & Bleed Gate |
| `sideflow_stt_drawer_open` | `boolean` | `false` | Expanded/collapsed state of the VoiceBar STT configuration drawer |
| `sideflow_shortcut` | `ShortcutConfig` | `Alt + Space` | Active global panel toggle keyboard shortcut |
| `sideflow_pinned` | `boolean` | `true` | Whether the panel stays pinned (`true`) or auto-hides on outside click/blur (`false`) |
| `sideflow_edge_handle` | `boolean` | `true` | Whether screen-edge peek handles and companion edge tabs are visible when retracted |
| `sideflow_panel_edge` | `PanelEdge` | `'right'` | Global default screen edge (`'left'` or `'right'`) where SideFlow docks |
| `sideflow_panel_width_percent` | `number` | `35` | Extended panel width percentage (`15`–`90`%) of the active monitor's work area |
| `sideflow_monitor_settings` | `MonitorSettings` | `{ mode: 'primary', ... }` | Multi-monitor routing (`primary`, `single`, `all`, `custom`) and per-monitor bezel overrides |
| `sideflow_theme_preset` | `ThemePreset` | `'dark'` | Active semantic surface theme (`'dark'`, `'light'`, `'high-contrast'`) |
| `sideflow_open_at_login` | `boolean` | `true` | Whether SideFlow launches automatically in the OS system tray at login |
| `sideflow_strict_offline` | `boolean` | `false` | Blocks outbound update checks & remote STT model downloads when enabled |
| `sideflow_clipboard_settings` | `ClipboardHistorySettings` | `{ enabled: true, paused: false, maxItems: 50, retentionHours: 24 }` | Clipboard Text + PNG capture toggle, pause state, capacity & retention policy |
| `sideflow_clipboard_history` | `ClipboardHistoryEntry[]` | `[]` | Persisted clipboard text snippets and PNG thumbnail entries searchable in `Ctrl+K` |
| `sideflow_onboarded_v1` | `boolean` | `false` | Tracks whether the 3-step first-run Onboarding Wizard has been dismissed/completed |
| `sideflow_auto_onboarding` | `boolean` | `false` | Opt-in flag to auto-launch Onboarding Wizard on first startup |

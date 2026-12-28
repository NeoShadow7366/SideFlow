# Changelog

All notable changes to **SideFlow** (`sideflow-desktop`) will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.11.0] - 2026-12-28

### Added
- **Opt-In Local Clipboard History & Pinned Snippets (`src/utils/clipboardHistory.ts`, `src/components/CommandPalette.tsx`, `src/components/Settings/SettingsView.tsx`):** Added privacy-first local clipboard history with secret redaction, pause/retention controls, and pin/save-as-note actions in `Ctrl+K`.
- **Live Folder Drawer Auto-Sync (`electron/folderWatcher.ts`, `electron/main.ts`, `src/components/DockDrawers/DockView.tsx`):** Added debounced `fs.watch` live synchronization for folder-backed Dock drawers with explicit error/UNC/watcher-cap surfacing.
- **Semantic Theme Presets — Dark, Light & High-Contrast (`src/utils/themeTokens.ts`, `src/index.css`, `src/components/Settings/SettingsView.tsx`, `src/components/CommandPalette.tsx`, `electron/edge-tab.html`, `electron/edge-tab.js`):** Added CSS custom-property theme presets (keeping Dark glassmorphism as the default) with Settings radiogroup, `Ctrl+K` theme commands, workspace backup sync, OS `forced-colors: active` support, and synchronized Electron companion edge tabs.
- **Full `DynamicIcon` Catalog & End-to-End Process Test Suite (`src/components/DynamicIcon.tsx`, `src/test/e2e/`, `package.json`, `docs/UI_UX_REVIEW.md`, `docs/IMPROVEMENT_PLAN.md`):** Exposed all 22 `DynamicIcon` options in Add/Edit App with live preview, documented the full UI/UX audit & 4-wave remediation plan in `docs/`, and added 7 E2E suites (`npm run test:e2e`) covering renderer workflows, headless Electron main/preload/edge-tab, and live Python `stt_worker.py`.

### Changed & Fixed
- **WCAG 2.2 AA & Full-App UI/UX Remediation — Waves 1–4 (`src/App.tsx`, `src/components/Header.tsx`, `src/components/Modal.tsx`, `src/components/FloatingPortal.tsx`, `src/components/OnboardingModal.tsx`, `src/components/DockDrawers/*`, `src/components/Flowchart/*`, `src/components/Notes/*`, `src/components/Settings/SettingsView.tsx`, `src/index.css`, `electron/edge-tab.html`):** Resolved all 6 Hard-Fail Gates and 78 grounded findings (`53/100` → `92/100` re-score): `320px` container-query reflow across all screens/modals, AA contrast & opaque edge handles, `>= 24×24px` (`44×44px` coarse-pointer) targets, global `:focus-visible` (including `[contenteditable="true"]`), deterministic focus routing & `Alt+U` quick-undo, global `prefers-reduced-motion`, semantic landmarks (`<main>`, `<h1>`, `<h2>`, Skip link, `?` Help), keyboard/touch parity for Dock & Flowchart, 4-part inline validation, determinate `>10s` STT/Python/update progress bars with Cancel, constructive error banners, `alertdialog` Snapshot Restore & Diagram Delete guards, per-diagram Undo stacks, persistent Notes Trash, multi-block Jira ADF paste, and Mermaid/SVG round-trip fidelity.
- **Unified IPC Contract & Hardened PNG Clipboard (`electron/ipcContract.ts`, `electron/preload.ts`, `electron/main.ts`, `electron/storeEngine.ts`, `electron/stt_worker.py`):** Unified preload/renderer IPC types, hardened PNG clipboard writes with read-back retries/PowerShell fallback/Blob SVG rasterization, aligned `restore-store-backup` width clamping (`15%–90%`), fixed same-ms snapshot sort determinism, and hardened `stt_worker.py` against non-UTF8 stdin.

## [1.10.0] - 2026-11-13

### Added
- **320px Narrow-Panel `FloatingPortal` & Compact Flowchart Tools (`src/components/FloatingPortal.tsx`, `src/components/Flowchart/FlowCanvas.tsx`, `src/components/Notes/JiraSlashMenu.tsx`, `src/components/Notes/JiraAdfEditor.tsx`, `src/components/Notes/NotesView.tsx`):** Added viewport-clamped portal positioning (`max-w-[calc(100vw-16px)]`, vertical auto-flipping, synchronous `Escape` focus return), collapsed `#flow-primitives-bar` behind a responsive `"Tools"` toggle below `30%` panel width, and moved keyboard focus into portaled Jira menus on open.
- **3-Slot Undo-Pinning Toast Stack, Backup/Sync Undo & Native Dialog Blur Guards (`src/App.tsx`, `src/components/Modal.tsx`, `src/components/DockDrawers/DockView.tsx`):** Replaced single-slot toast eviction with a 3-slot queue that pins active Undo actions, added full pre-import workspace snapshot `Undo`, made OS folder drawer sync non-destructive with prune `Undo`, and suppressed unpinned blur auto-hide during active modals, dictation, hotkey recording, and OS file pickers (`acquireModalOpenGuard`).
- **OS-Wide Per-App Global Hotkeys, Jira ADF `List -> Flow` & Custom Dictionary Whisper Biasing (`electron/main.ts`, `electron/preload.ts`, `src/components/Notes/NotesView.tsx`, `src/components/Notes/VoiceBar.tsx`):** Added `set-app-hotkeys` + `app-hotkey-triggered` IPC for launching Dock apps from any window, enabled `List -> Flow` conversion in Jira ADF mode, and injected custom dictionary terms into local Whisper `promptContext`.

### Changed & Fixed
- **WCAG 2.2 AA Roving `tabIndex` & Modal Focus Exclusion (`src/components/Flowchart/FlowCanvas.tsx`, `src/components/DockDrawers/AppTile.tsx`, `src/components/Header.tsx`, `src/components/Modal.tsx`):** Consolidated `FlowCanvas` nodes and Dock tiles to single keyboard tab stops (`Alt+Arrow` / `Home` / `End`), excluded `[hidden]`/`.hidden`/`[aria-hidden="true"]`/closed `<details>` controls from `Modal` focus wrapping, and upgraded header badge contrast and target sizing.
- **Lossless Standalone SVG, `@sideflow-layout` Mermaid Round-Trip & Hardened ADF Fidelity (`src/utils/mermaid.ts`, `src/utils/adf.ts`, `src/utils/adfDom.ts`, `electron/main.ts`):** Preserved custom waypoints, negative-quadrant `viewBox` origins, and collapsed subgraphs in standalone SVG and `%% @sideflow-layout` exports; added native binary PNG clipboard copy; hardened SVG data-URL and Markdown fence/HTML escaping; and replaced the `/image` placeholder with an inline offline SVG diagram.

## [1.9.1] - 2026-11-13

### Added
- **CI Gate, Atomic Draft Releases & Ed25519 Update Verification (`.github/workflows/ci.yml`, `.github/workflows/release.yml`, `electron/updateVerifier.ts`, `scripts/generate-update-keys.mjs`):** Added push/PR CI validation (`tsc`, Vitest, `npm run build`), refactored release packaging to scan with Windows Defender (`$LASTEXITCODE` checked) and generate provenance before publishing draft releases atomically, and introduced Ed25519 manifest verification + UNC/System32/`shell:` URI security guards.
- **Authoritative `StoreEngine` & Disk Icon Cache (`electron/storeEngine.ts`, `electron/iconCache.ts`, `src/utils/workspaceBackup.ts`, `src/hooks/useLocalStorage.ts`):** Eliminated the `5 MB` `localStorage` quota bottleneck with atomic `writeSeq`-fenced persistence, `EPERM` rename retry backoff, `sideflow-icon://` disk icon caching, and live zero-reload backup/snapshot restore.
- **Bundled Offline ONNX SIMD WASM & Lazy Tab Splitting (`src/utils/whisperWorker.ts`, `src/utils/localSttEngine.ts`, `src/utils/lazyWithPreload.tsx`):** Bundled `ort-wasm-simd-threaded.asyncify` WASM locally with `file://` model caching, 5-minute idle worker reapers, and preloadable code-splitting cutting the entry JS bundle by `-75%`.

### Changed & Fixed
- **Zero-Idle Retraction & Hot-Path Performance (`electron/main.ts`, `electron/edge-tab.html`, `electron/installer.nsh`, `install.ps1`, `src/utils/spellcheck.ts`, `src/components/Flowchart/FlowCanvas.tsx`, `src/components/Notes/JiraAdfEditor.tsx`):** Hid `mainWindow` when retracted with a `40x96` `edgeTabWindow` handoff, removed `/T` child-tree termination from NSIS/PowerShell upgrades, preserved `.lnk` `args`, switched `damerauLevenshtein` to reusable `Int32Array` row buffers, coalesced waypoint/panel resize drags via `requestAnimationFrame`, guarded IME composition in `JiraAdfEditor`, and parallelized Vitest (`4.8x` faster).

## [1.9.0] - 2026-11-07

### Added
- Cross-module enhancements across Dock drawers, Notes, Flowchart Studio, and Header.

## [1.8.0] - 2026-11-07

### Added
- **Flowchart Studio Intelligence (`src/components/Flowchart/FlowCanvas.tsx`, `src/utils/mermaid.ts`):** Added 1-click Yes/No decision branch splitting, draggable connector bend waypoints, collapsible/auto-fit subgraphs, and a real-time Diagram Health Linter popover.

## [1.7.1] - 2026-11-07

### Added
- **Flowchart Studio Precision Tools (`src/components/Flowchart/FlowCanvas.tsx`):** Added 6-axis precision alignment, batch shape morphing/cloning, node spotlight search, connector direction reversal, and swimlane containers.

## [1.7.0] - 2026-11-07

### Added
- **Automatic 7-Day Rolling Backups, Corrupt-Store Recovery & 1-Click Snapshot Restore (`electron/main.ts`, `electron/preload.ts`, `src/components/Settings/SettingsView.tsx`):** Added automatic daily rolling backups (`%AppData%\sideflow-desktop\backups\sideflow-backup-YYYY-MM-DD.json`, retaining up to 7 snapshots), automatic fallback recovery in `readLocalStore()` if `sideflow-config.json` is ever corrupted by a power loss, and in-app **Snapshot Now** (`create-snapshot-btn`), **Restore** (`restore-snapshot-btn-*`), and **Data Folder** (`open-data-folder-btn`) controls.
- **Privacy & Local-First Trust Center + Strict Offline Mode (`src/components/Settings/SettingsView.tsx`, `src/App.tsx`, `electron/main.ts`):** Added the **Privacy & Local-First Trust Center** card (`privacy-trust-center-card`) featuring a real-time **Microphone Hardware Gate** indicator (`trust-mic-status-badge`: `Mic Gate: CLOSED (0 bytes)` vs. `Mic Gate: ACTIVE (Local STT)`), zero-telemetry architecture badges, and a **Strict Offline / Air-Gapped Mode** toggle (`setting-strict-offline` / `sideflow_strict_offline`) that blocks all outbound GitHub update requests on high-security corporate laptops.
- **Built-In System Health Check & Shortcut Conflict Self-Repair (`electron/main.ts`, `src/components/Settings/SettingsView.tsx`):** Added `run-workspace-diagnostics` IPC (`run-health-check-btn`) to verify OS global shortcut registration (`globalShortcut.isRegistered`), atomic config store health, and backup snapshot status, with a 1-click **Conflict • Fix (`Ctrl+Space`)** self-repair button (`repair-shortcut-btn`) when another desktop utility hijacks `Alt+Space`.
- **Supply-Chain Provenance Attestations, Windows Defender CI Scan & `SHA256SUMS.txt` (`.github/workflows/release.yml`, `install.ps1`):** Added a Windows Defender Antivirus scan (`MpCmdRun.exe -Scan`), `SHA256SUMS.txt` checksum asset generation, and GitHub SLSA build provenance attestations (`actions/attest-build-provenance@v2`) to `.github/workflows/release.yml`, plus live SHA-256 hash verification output in `install.ps1`.

## [1.6.1] - 2026-11-07

### Added
- **1-Click Local Python Faster-Whisper Provisioner (`electron/main.ts`, `electron/preload.ts`, `src/components/Notes/VoiceBar.tsx`, `src/test/SettingsUpdates.test.tsx`):** Added `install-local-python-stt` IPC (`window.sideflow.installLocalPythonStt`) and the **Native Python Faster-Whisper (CTranslate2)** status card (`native-python-stt-card` / `install-python-stt-btn`) in `VoiceBar` to automatically create an isolated Python virtual environment in `%AppData%\sideflow-desktop\python-stt-venv`, install `faster-whisper`, and activate the persistent native CTranslate2 worker with one click.
- **Command Palette Setup Wizard Action (`src/components/CommandPalette.tsx`, `src/App.tsx`):** Added **Launch 60-Second Setup Wizard** (`action-open-onboarding-wizard`) to the global `Ctrl+K` / `Cmd+K` Command Palette.

### Changed
- **Vendor Bundle Splitting (`vite.config.ts`):** Configured Rollup `manualChunks` to split `react`/`react-dom` (`vendor-react`) and `lucide-react` (`vendor-icons`) into dedicated cached vendor chunks, reducing the primary application bundle size and eliminating Vite's chunk size warning.

## [1.6.0] - 2026-11-07

### Added
- **Lucidchart-Style Quick Shape Palette & 14 Vector SVG Flowchart Shapes (`src/types/sideflow.ts`, `src/components/Flowchart/FlowCanvas.tsx`, `src/components/Flowchart/FlowMinimap.tsx`, `src/utils/mermaid.ts`):** Expanded `FlowNodeType` from 9 to 14 shapes (`process`, `decision`, `start`, `database`, `subroutine`, `io`, `circle`, `hexagon`, `asymmetric`, `document`, `manual`, `trapezoid`, `delay`, `note`), replaced CSS border/skew approximations with true vector SVG `<NodeShapeSvg />` and `<MiniShapeIcon />` silhouettes, added a searchable/categorized floating **Quick Shape Palette** (`toggle-shape-palette-btn`, `quick-shape-palette-popover`) with HTML5 drag-and-drop onto canvas or onto existing connectors to auto-splice nodes, enriched the floating `selected-node-toolbar` with 1-click quick-morph shape icons and accent color dots, and added full Mermaid code round-trip parsing/export and standalone SVG export for all 14 shapes.
- **Smart Connector Routing, Parallel Edge Separation & Rounded Orthogonal Elbows (`src/utils/mermaid.ts`, `src/components/Flowchart/FlowCanvas.tsx`):** Added `computeParallelEdgeOffsets` (`±12px` perpendicular separation for bidirectional/parallel edges between the same node pair), rounded orthogonal `Q` quadratic Bezier 8px corners in `computeEdgeGeometry`, sleek open-chevron `<marker>` arrowheads with `-hover` and `-selected` variants, endpoint `<circle>` port anchor dots, and deduplicated edge label rendering (`FlowEdgeLabelItem` pills only).
- **Warning-Free 1-Line PowerShell Installer & Local Silent Installer (`install.ps1`, `install-local.bat`, `electron/installer.nsh`, `src/components/Settings/SettingsView.tsx`):** Added a zero-warning PowerShell installer (`irm https://raw.githubusercontent.com/NeoShadow7366/SideFlow/master/install.ps1 | iex`) that verifies the SHA-512 hash against `latest.yml`, runs `Unblock-File` to strip the Windows Mark-of-the-Web (`Zone.Identifier`) stream before execution so Windows Defender SmartScreen never prompts, closes any running `SideFlow.exe` process via custom NSIS `customInit`/`customUnInit` hooks, installs silently (`/S`) into `%LOCALAPPDATA%\Programs\sideflow-desktop` (`asInvoker`, zero UAC elevation), and added a copyable 1-line install command bar in Settings (`warning-free-install-box`).
- **60-Second First-Run Setup Wizard (`src/components/OnboardingModal.tsx`, `src/App.tsx`, `src/components/Settings/SettingsView.tsx`, `electron/main.ts`):** Added an interactive 3-step setup modal wizard (`onboarding-wizard-modal`) that auto-opens on first packaged run (`sideflow_auto_onboarding`) or anytime from Settings (`open-onboarding-wizard-btn`) to configure global toggle shortcut presets/recording, Auto-Hide & Start at Login, Left/Right screen edge, Primary vs. Follow-Mouse multi-monitor routing, and panel width presets in under 60 seconds.

### Changed
- **Seamless In-App Auto-Updater Signature Handling (`electron/main.ts`, `package.json`, `.github/workflows/release.yml`):** Configured `verifyUpdateCodeSignature: false` in `electron-updater` and `package.json` (`win`) so SHA-512-verified GitHub Release updates install directly in-app without falling back to browser downloads that re-attach Mark-of-the-Web warnings, and added optional `CSC_LINK` / `CSC_KEY_PASSWORD` Authenticode signing support in `.github/workflows/release.yml`.

## [1.5.0] - 2026-11-05

### Added
- **Chrome & Word-Style Spellcheck Engine, Context Menu & Proofing Suite (`src/utils/spellcheck.ts`, `src/components/Notes/SpellcheckMenu.tsx`, `src/test/SpellcheckNotes.test.tsx`):** Added real-time spellchecking across Markdown and Jira ADF notes with Damerau-Levenshtein + 256-entry LRU suggestion caching (`getSpellingSuggestions`), right-click context menu replacements, **Change All**, **Ignore All**, and **Add to Dictionary** (synced with Electron Hunspell IPC), and a Word-style Proofing & Custom Dictionary popover (`F7` shortcut).
- **Two-Source Dialogue Transcription (`src/components/Notes/VoiceBar.tsx`, `src/utils/localSttEngine.ts`, `src/test/DialogueDictation.test.tsx`):** Added dual-channel dialogue dictation (`#voice-dialogue-mode-toggle`) supporting Host (Primary Mic) + Client/Guest (Secondary Input / Loopback) speaker attribution, acoustic bleed suppression gating, optional turn timestamps, Markdown bold speaker prefixes (`**Host:**` / `**Client:**`), and Jira ADF colored `status` speaker lozenges.
- **Cross-Component Shared Storage Sync (`src/hooks/useLocalStorage.ts`):** Added `writeSharedStorage` and `removeSharedStorage` helpers with `sideflow:local-storage-sync` custom event broadcasting so writes and factory resets stay synchronized across `window.localStorage`, the Electron `storeGetAll` hydration cache, `window.sideflow.storeSet`, and mounted hooks even when target views are unmounted.

### Changed
- **Debounced & Atomic Electron Config Persistence (`electron/main.ts`):** Updated `writeLocalStore` to delete `null`/`undefined` keys, coalesce disk writes via a `250ms` debounce timer, write atomically via `.tmp` + rename (`sideflow-config.json.tmp` → `sideflow-config.json`), and flush synchronously on `will-quit` (`flushLocalStoreSync`).
- **Multi-Keystroke Undo Coalescing & Mermaid Preview Memoization (`src/components/Notes/NotesView.tsx`, `src/utils/mermaid.ts`, `src/components/Notes/JiraAdfEditor.tsx`):** Coalesced rapid single-character typing bursts (`< 500ms`) in `NotesView` into single undo snapshots, added a 32-entry LRU cache for Mermaid SVG previews (`renderCachedMermaidPreview`), memoized `renderedHtml` in `RichInlineEditable`, and wrapped `DrawerCard` and `AppTile` in `React.memo`.
- **Real-Time Delta CPU Telemetry, Async Shortcut Resolution & Idle Polling (`electron/main.ts`, `src/components/DockDrawers/DockView.tsx`):** Updated `get-system-metrics` to compute real-time delta CPU usage between samples instead of cumulative boot average, converted Start Menu `.lnk`/`.url` shortcut resolution to async `fs.promises` with a 60s TTL lookup cache, gated Dock telemetry polling on `isPanelOpen`, and disabled `{ forward: true }` mouse-move hit-test forwarding when the panel and edge handle are hidden.
- **WCAG 2.2 AA Accessibility & Menu Keyboard Navigation (`electron/edge-tab.html`, `src/components/Flowchart/FlowCanvas.tsx`, `src/components/Notes/SpellcheckMenu.tsx`, `src/components/Notes/JiraSlashMenu.tsx`, `src/components/Modal.tsx`):** Upgraded sub-24×24px interactive targets to `>= 24×24px`, added `ArrowUp`/`ArrowDown`/`Home`/`End` keyboard navigation to `role="menu"` popovers, aligned companion edge-tab vertical positioning (`28vh`), and reference-counted `data-sideflow-modal-open` for nested modals.

### Fixed
- **Auto-Updater & GitHub Release Fallback Error Reporting (`electron/main.ts`, `src/App.tsx`, `src/components/Settings/SettingsView.tsx`):** Fixed swallowed HTTP 4xx/5xx, timeout, and network errors in `checkGitHubReleaseFallback` and `autoUpdater` so manual update checks surface `status: 'error'` banners and toasts instead of reporting `not-available`.

### Security
- **Content-Security-Policy, Shell URI Filtering & Scoped Preload (`index.html`, `electron/main.ts`, `electron/preload.ts`, `src/App.tsx`, `scripts/release.mjs`):** Added a strict Content-Security-Policy `<meta>` policy in `index.html`, restricted `shell:` URIs to `shell:AppsFolder\`, validated `releaseUrl` via `isTrustedReleaseUrl` before `shell.openExternal`, sanitized imported backup `AppItem.cmd` protocols, scoped `window.sideflow` on companion `edge-tab.html` windows to their 4 required methods, and hardened `scripts/release.mjs` and `.github/workflows/release.yml`.

## [1.4.0] - 2026-10-28

### Added
- **Per-Note `Markdown (MD)` ↔ `Jira ADF` Mode Toggle & Bidirectional AST Converter (`src/components/Notes/NotesView.tsx`, `src/utils/adf.ts`):** Added a segmented per-note format switch (`note.format: 'markdown' | 'adf'`, `note.adfDoc?: AdfDocNode`) with full Atlassian Document Format Schema v1 (`version: 1`, `type: 'doc'`) AST support, `NoteHistorySnapshot`-backed undo/redo (`Ctrl+Z` / `Ctrl+Y`) across format switches, contextual view modes (`Edit | Split | Preview` in Markdown mode vs. `Visual | Split | ADF JSON` with live ADF Schema v1 validation and `Prettify` in Jira ADF mode), and lossless-first `markdownToAdf` ↔ `adfToMarkdown` conversion across headings (`H1`–`H6`), inline marks (`bold`, `italic`, `underline`, `strike`, `code`, `sub`/`sup`), links, smart cards, `[STATUS: LABEL | color]` lozenges, `@mentions`, `:emoji:`, dates, nested bullet/ordered lists, `- [ ]` / `- [x]` action checklists (`taskList`/`taskItem`), `<>` decisions (`decisionList`/`decisionItem`), blockquotes, `> [!INFO|NOTE|SUCCESS|WARNING|ERROR]` panels, fenced code blocks (including `mermaid`), Markdown tables with escaped pipes, `<details>` ↔ `expand`, and `---` dividers.
- **WYSIWYG Jira Cloud Description Editor & `/` Slash Command Menu (`src/components/Notes/JiraAdfEditor.tsx`, `src/components/Notes/JiraSlashMenu.tsx`, `src/utils/adfDom.ts`):** Added a sticky Jira Cloud-parity formatting toolbar (text styles `Normal text`/`H1`–`H6`/`Blockquote`, inline marks with ADF v1 mark-exclusion rules, Jira text & highlight color palettes with light-pastel luminance contrast guards, mutually exclusive `Left`/`Center`/`Right` alignment & `1..6` indentation, bullet/numbered/action `[]`/decision `<>` lists, `Link` / `inlineCard` Smart Card, `@Mention`, `Emoji`, `Status` lozenge, `Table`, `Code snippet`, `Panel`, and `+ Insert` menu), an interactive keyboard-navigable `/` Slash Command menu (30+ Jira blocks & inline widgets), live Markdown-style auto-formatting shortcuts (`# `, `- `, `1. `, `[] `, `<> `, `> `, `---`, ```` ```lang ````), and interactive Jira blocks/pills including inline table controls (header row toggle, `#` numbered column, add/remove row/col, cell background tinting), `info`/`note`/`success`/`warning`/`error` panels, collapsible `expand` blocks, content-preserving 2-column & 3-column `layoutSection` grids, click-to-edit 6-color `status` lozenges, `date` chips, `@mention` pills, `emoji` nodes, `inlineCard` smart links, and live Mermaid `codeBlock` SVG previews with one-click Flowchart opening.
- **Jira Cloud Clipboard Bridge & `.adf.json` Export (`src/utils/adf.ts`, `src/components/Notes/NotesView.tsx`, `src/test/JiraAdfNotes.test.tsx`):** Added **Copy for Jira** (`adfToJiraHtml` writing semantic ProseMirror-compatible `text/html` + `text/plain` `ClipboardItem` payloads for direct paste into Jira Cloud's browser Description Editor), **Copy ADF JSON**, `.adf.json` / `.md` file exports, and an automated Vitest + React Testing Library suite (`src/test/JiraAdfNotes.test.tsx`).
- **Instant Laptop Voice Dictation Mode, Background Warmup & Live Streaming HUD (`src/components/Notes/VoiceBar.tsx`, `src/components/Notes/NotesView.tsx`, `electron/main.ts`, `electron/preload.ts`):** Added an accessible **Instant Mode** toggle (`#voice-instant-mode-toggle`, `SttSettings.instantMode`, default `true`), `warmup-local-stt` IPC (`window.sideflow.warmupLocalStt`) for eager background engine/GEMM/shader pre-warming on Notes tab open and microphone hover, `550ms` intra-utterance rolling partial previews (`mergeRecentFloat32Chunks`), and a non-destructive floating `LIVE` transcript HUD (`note-live-interim-banner`) above the active Markdown or Jira ADF editor.

### Changed
- **Zero-Disk Persistent Windows SAPI Daemon & Laptop-Smart STT Routing (`electron/main.ts`, `electron/stt_worker.py`, `src/utils/whisperWorker.ts`, `src/utils/localSttEngine.ts`):** Replaced per-phrase temp `.wav` disk writes and cold `powershell.exe` process spawns (`~5.0s` under corporate EDR/Defender) with a persistent zero-disk `System.Speech` `MemoryStream` daemon (`~64ms` per phrase), bypassed integrated laptop iGPU (`Intel UHD`/`Iris Xe`) shader compilation stalls in favor of quantized SIMD WASM via `hasDiscreteWebGpuAdapter()`, serialized ONNX worker inference with a 2-slot `.dispose()`-aware LRU pipeline cache, switched audio capture to 16kHz `AudioWorkletNode` (`32ms` frames) with a zero-React-re-render GPU `scaleY` meter and `380ms` silence VAD + FIFO commit queue, removed dead `import torch` cold-boot overhead in `stt_worker.py`, and stabilized `<NotesView>`'s React `key` in `src/App.tsx` (`stableNotesResetEpochRef`) so toggling dictation never unmounts the editor or clears Undo history.
- **Cross-Tab Dictation, Flowchart Export & Command Palette Parity (`src/components/Notes/VoiceBar.tsx`, `src/App.tsx`, `src/components/CommandPalette.tsx`):** Updated `VoiceBar` and `NotesView` (`speechOriginNoteIdRef`) to stream cursor-aware speech-to-text into active Markdown or Jira ADF blocks (`JiraAdfEditorHandle.insertSnippetAtCursor`), updated Flowchart **"To Note"** export in `App.tsx` to append Mermaid `codeBlock` nodes natively onto ADF-mode notes, and added `Jira ADF` format badges and search keywords in `CommandPalette.tsx`.

### Security
- **ADF Schema v1 Validation, Detached Paste Sanitization & STT Daemon Hardening (`src/utils/adf.ts`, `src/utils/adfDom.ts`, `electron/main.ts`, `electron/stt_worker.py`):** Added detached-`DOMParser` clipboard paste sanitization (`parseClipboardToAdfInline`), strict `validateAndNormalizeAdfDoc` AST hardening (maximum nesting depth guard, `http(s):` / `mailto:` safe URL allowlisting, hex color sanitization, and epoch bounds checks), `adfDoc` schema normalization during JSON workspace backup imports, strict CTranslate2 model ID allowlisting + 2-slot LRU eviction in `stt_worker.py`, and `isMainSender`-guarded `warmup-local-stt` / `transcribe-audio-local` payload bounds with continuous `stderr` pipe draining and timeout process recycling in `electron/main.ts`.

## [1.3.0] - 2026-10-28

### Added
- **Global `Ctrl+K` / `Cmd+K` Command Palette (`src/components/CommandPalette.tsx`):** Added an accessible WAI-ARIA 1.2 `combobox` + `listbox` modal palette summonable from anywhere via `Ctrl+K` / `Cmd+K` (auto-opening the panel when retracted) or the Header quick-search trigger (`open-command-palette-btn`). Supports multi-token and subsequence fuzzy filtering, category pills (*All*, *Apps*, *Flows*, *Notes*, *Commands*), and instant execution across Dock Applications (with drawer-sort-aware `Alt+1..9` shortcut badges), Saved Flowchart Diagrams, Notes (`title`, `#tags`, and query-centered body snippets), and Workspace/Settings commands.
- **Interactive Flowchart Minimap Radar (`src/components/Flowchart/FlowMinimap.tsx`):** Added a collapsible bird's-eye SVG radar docked above the canvas HUD (`toggle-flow-minimap-btn`, persisted via `sideflow_flow_minimap`), rendering high-contrast (`>= 3:1` WCAG 1.4.11) subgraph enclosures, connector edges, shape- and color-coded node silhouettes, and a live cyan camera viewport frame with frozen-snapshot click/drag-to-pan and `role="application"` keyboard navigation (`Arrow*`, `Shift+Arrow*`, `Home`, `Escape`).

### Changed
- **Responsive Narrow-Bezel Header (`@container sf-header`) & Popover Stacking:** Added tiered `@container sf-header` breakpoints (`560px`, `520px`, `430px`, `380px`) in `src/index.css` and `src/components/Header.tsx` so the header scales down cleanly to `320px` panel widths with zero horizontal overflow, elevated `flow-canvas-stage` (`z-40`) while dimming `FlowMinimap` when node/edge popovers open, isolated `flowDiagramSyncEpoch` so `<NotesView>` preserves active editor state on diagram switches, and suppressed background `DockView` app hotkeys whenever any `<Modal>` is open.

### Security
- **Command Palette Icon Scheme & Diagram Storage Validation:** Enforced `isSafeCustomIconUrl` URI scheme allowlisting (`https:`, `http:`, and raster `data:image/*` types, rejecting `data:image/svg+xml`, `javascript:`, and `file:`) and structural schema validation (`readSavedDiagramsSnapshot`) before rendering saved flowchart entries in `CommandPalette`.

## [1.2.1] - 2026-10-26

### Changed
- **Panel-Intrinsic Container Queries for Notes & Flowchart Status:** Replaced remaining viewport `sm:` responsive utilities inside resizable side-panel views with `@container sf-panel` rules (`.cq-note-prose`, `.cq-note-search`, and `.cq-flow-status` in `src/index.css`) so typography, note search width, and flowchart status truncation adapt directly to the panel's actual width.
- **WCAG 2.2 AA 2.5.8 Minimum Hit Targets & Subgraph Keyboard Rename:** Enforced `24×24px` minimum interactive target dimensions on flowchart connector `+` label badges, flow direction pills, and note tag removal buttons, and converted subgraph headers into keyboard-accessible buttons supporting `F2` inline rename with focus restoration on `Enter` / `Escape`.

### Fixed
- **Cursor Offset Restoration on Note Clear `[Undo]`:** Restored `lastInsertPosMapRef` cursor insertion offset to the recovered note length when clicking `[Undo]` after **Clear Note**, ensuring subsequent voice dictation or timestamp insertions append at the end rather than index `0`.

### Security
- **Sandboxed SVG Image Rendering in Notes Preview:** Replaced inline `dangerouslySetInnerHTML` SVG injection in `NotesView` Markdown preview with encoded `data:image/svg+xml` `<img>` rendering (eliminating all `dangerouslySetInnerHTML` sinks across `src/`).

## [1.2.0] - 2026-10-26

### Added
- **Multi-Monitor Display & Screen Routing:** Added four configurable display routing modes (`primary`, `single`, `all`, and `custom` multi-monitor subsets) persisted under `sideflow_monitor_settings` and included in portable JSON workspace backups and resets.
- **Follow-Mouse Shortcut Summoning:** In `all` and `custom` multi-monitor modes, pressing the global shortcut (`Alt + Space` by default) automatically opens or moves the SideFlow panel onto the enabled monitor currently holding the OS mouse cursor.
- **Per-Monitor Bezel Edge Overrides & Outer-Bezel Preset:** Added per-display `Default`, `Left`, and `Right` screen-edge overrides (`edgeOverrides`), interactive 16:10 monitor bezel cards with resolution/DPI badges, one-click **Move Here** / **Use Screen** actions, and a quick **Use Outer Bezels** preset for dual/multi-screen workstations.
- **Native Companion Edge-Tab Windows:** Added lightweight, frameless, non-focus-stealing `40×96px` companion edge-tab windows (`electron/edge-tab.html`, `electron/edge-tab.js`) on secondary enabled monitors with dynamic click-through forwarding, shortcut tooltips, and live voice-dictation status indicators.
- **System Tray Monitor Switcher:** Added a **Monitor Display** submenu to the native OS System Tray context menu for quick switching between *Primary Monitor Only*, *All Monitors (Open at Mouse Cursor)*, individual connected displays, and custom monitor subsets.
- **Web Multi-Monitor Simulation Bar:** Added an interactive multi-monitor cursor and companion edge-tab bar in browser Desktop Simulation Mode when multiple displays and non-primary routing are active.
- **Multi-Monitor IPC & Display Hot-Plug Sync:** Added `get-display-state`, `set-monitor-settings`, `activate-display`, `display-state-changed`, `set-edge-handle-state`, `prepare-edge-tab-click`, `edge-tab-clicked`, `set-companion-ignore-mouse`, and `edge-tab-update` IPC channels, plus automatic topology reconciliation across `display-added`, `display-removed`, `display-metrics-changed`, and transient zero-display sleep/KVM/RDP transitions.
- **Accessible Modal Architecture & WCAG 2.2 AA Compliance:** Added reusable accessible `<Modal>` (`dialog` and `alertdialog` roles with `aria-modal`, automatic initial focus / `initialFocusRef`, circular `Tab` / `Shift+Tab` focus trapping, `Escape` layered dismissal, and opener focus restoration), un-nested primary launch buttons in `AppTile`, and WCAG 2.5.3 Label-in-Name compliance across header tabs and controls.
- **6-Second `[Undo]` Recovery & Destructive Action Guards:** Added non-blocking 6-second `[Undo]` toast recovery when removing dock apps, clearing or deleting notes, and clearing flowchart canvases, plus a confirmation `alertdialog` (with one-click **Export Backup First**) before **Reset Defaults**.
- **Power-User Keyboard Shortcuts & Settings Category Filters:** Added `Ctrl+1..4` quick tab switching, `Ctrl+F` context-aware search focus in Dock and Notes, `Alt+Enter` / `Ctrl+Enter` branch node spawning in `FlowCanvas` (eliminating `Tab` focus traps), Settings category filter pills (*All*, *Shortcuts*, *Monitors*, *Dock Style*, *Updates & Data*), and active-note targeting when exporting Mermaid blocks **To Note**.

### Changed
- **Cross-DPI Window Positioning & Panel Resizing:** Updated main window bounds placement (`setWindowBoundsCrossDpiSafe`) and interactive panel width drag/keyboard resizing to compute geometry relative to the active monitor's work area and effective per-monitor bezel edge.
- **Packaged Asset Path Resolution:** Prioritized unpacked `process.resourcesPath` assets (`electron/icon.png`, `electron/edge-tab.html`, `electron/stt_worker.py`) when running in packaged ASAR builds so external Python STT worker spawning and companion windows resolve reliably.

### Security
- **Renderer Sandbox, IPC Sender & Markdown Link Hardening:** Enabled `sandbox: true` on `mainWindow` and companion edge-tab `BrowserWindow` instances, restricted automatic `media` (microphone) permission grants strictly to `mainWindow.webContents`, enforced `isMainSender` and `isCompanionSender` verification across IPC handlers, sanitized `edgeOverrides` keys against prototype pollution, and restricted rendered Markdown links in Notes preview to safe URI schemes (`https://`, `http://`, `mailto:`).

## [1.1.0] - 2026-10-16

### Added
- **Local & Hybrid Speech-to-Text Engines:** Added offline local speech recognition via Python `faster-whisper` (`electron/stt_worker.py` with CUDA GPU and CPU `int8` support), in-browser WebGPU Whisper/Moonshine (`@huggingface/transformers`), and Windows SAPI fallback alongside Web Speech API dictation, plus a live pulsing dictation badge on the collapsed screen-edge handle.
- **GitHub Auto-Updater & Login Startup Toggle:** Integrated `electron-updater` for automatic background GitHub Release checks, download progress reporting, one-click **Restart & Install Update**, and **Start SideFlow at Login** (`sideflow_open_at_login`) controls in Settings and the System Tray menu.
- **Folder-Synced Drawers, Native Icons & Per-App Hotkeys:** Added live OS directory-backed drawers (`folderPath`), `.lnk`/executable shortcut resolution and native icon extraction, drawer sort modes (`manual`, `name`, `type`), configurable dock hover effects (`zoom`, `swing`, `glow`, `none`), icon sizes (`compact`, `normal`, `large`), icon lock protection, live CPU/RAM metrics, and per-tile launch hotkeys.
- **Expanded Mermaid Diagram Types & Shapes:** Added bi-directional support for `flowchart`, `stateDiagram-v2`, `sequenceDiagram`, `classDiagram`, and `erDiagram` diagrams, six additional flowchart node shapes (`database`, `subroutine`, `io`, `circle`, `hexagon`, `asymmetric`), subgraphs, layout directions (`TD`, `BT`, `LR`, `RL`), and edge routing curves (`bezier`, `orthogonal`, `straight`).
- **Left / Right Panel Edge & Custom Width:** Added configurable Left/Right screen-edge docking (`sideflow_panel_edge`) and customizable extended panel width (`15%`–`90%` of work area, `sideflow_panel_width_percent`) with Settings presets/slider and an interactive drag/keyboard resize handle.
- **Enhanced Notes & Workspace Import:** Added note pinning, accent colors, and tags in the Voice-Dictated Scratchpad, plus portable JSON workspace backup import.

## [1.0.0] - 2026-10-15

### Added
- **Core Desktop Slide-Out Utility Panel:** Initial release of SideFlow featuring a frameless, transparent, always-on-top Electron overlay (`skipTaskbar: true`), System Tray menu, configurable global hotkey recorder (`Alt + Space` default), Pin vs. Auto-Hide focus behavior, click-through screen-edge peek handle, and browser Desktop Simulation Mode.
- **ObjectDock Categorized App Drawers:** Collapsible application drawers with spring hover magnification, native OS drag-and-drop file/URL ingestion, native file browser dialog, real-time search & direct launch, and hybrid URL/URI/executable execution.
- **Flowchart Scratchpad with Lucidchart Mermaid Bridge:** Interactive node-and-connector diagramming canvas with bi-directional Mermaid.js synchronization and standalone SVG export.
- **Voice-Dictated Multi-Note Scratchpad:** Multi-note editor with continuous speech-to-text dictation, language selection, one-click timestamps, clipboard copy, and JSON workspace backup/reset.
- **Cross-Platform Build & Test Tooling:** Configured Windows NSIS/Portable and macOS DMG packaging via `electron-builder` with 256×256 application icons, WCAG accessibility support, and automated Vitest + React Testing Library suites.

[Unreleased]: https://github.com/NeoShadow7366/SideFlow/compare/v1.5.0...HEAD
[1.5.0]: https://github.com/NeoShadow7366/SideFlow/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/NeoShadow7366/SideFlow/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/NeoShadow7366/SideFlow/compare/v1.2.1...v1.3.0
[1.2.1]: https://github.com/NeoShadow7366/SideFlow/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/NeoShadow7366/SideFlow/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/NeoShadow7366/SideFlow/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/NeoShadow7366/SideFlow/releases/tag/v1.0.0

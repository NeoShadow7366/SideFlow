// @vitest-environment node
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import type { AxeResults } from 'axe-core';
import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(__dirname, '../../..');
const DIST_DIR = path.join(REPO_ROOT, 'dist');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

function ensureBuiltDist(): void {
  const distIndex = path.join(DIST_DIR, 'index.html');
  if (fs.existsSync(distIndex)) {
    return;
  }
  if (process.platform === 'win32') {
    execFileSync('cmd.exe', ['/c', 'npm', 'run', 'build'], {
      cwd: REPO_ROOT,
      timeout: 60_000,
      stdio: 'pipe',
      windowsHide: true,
    });
  } else {
    execFileSync('npm', ['run', 'build'], {
      cwd: REPO_ROOT,
      timeout: 60_000,
      stdio: 'pipe',
    });
  }
  if (!fs.existsSync(distIndex)) {
    throw new Error(`Expected built dist/index.html at ${distIndex}`);
  }
}

async function startDistStaticServer(
  distDir: string
): Promise<{ server: http.Server; baseUrl: string }> {
  const resolvedRoot = path.resolve(distDir);
  const server = http.createServer((req, res) => {
    const rawUrl = (req.url || '/').split('?')[0];
    let decodedUrl = '/';
    try {
      decodedUrl = decodeURIComponent(rawUrl);
    } catch {
      res.writeHead(400);
      res.end('Bad Request');
      return;
    }

    const relativePath =
      decodedUrl === '/' ? 'index.html' : decodedUrl.replace(/^\/+/, '');
    const targetPath = path.resolve(resolvedRoot, relativePath);

    if (
      targetPath !== resolvedRoot &&
      !targetPath.startsWith(resolvedRoot + path.sep)
    ) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    if (!fs.existsSync(targetPath) || fs.statSync(targetPath).isDirectory()) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }

    const ext = path.extname(targetPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(targetPath).pipe(res);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind ephemeral HTTP server port');
  }
  return { server, baseUrl: `http://127.0.0.1:${addr.port}` };
}

function findOfflineBrowserExecutables(): string[] {
  const candidates: string[] = [];
  const localAppData = process.env.LOCALAPPDATA;
  if (localAppData) {
    const msPlaywrightDir = path.join(localAppData, 'ms-playwright');
    if (fs.existsSync(msPlaywrightDir)) {
      const entries = fs
        .readdirSync(msPlaywrightDir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && d.name.startsWith('chromium-'))
        .map((d) => d.name)
        .sort()
        .reverse();
      for (const dirName of entries) {
        candidates.push(
          path.join(msPlaywrightDir, dirName, 'chrome-win64', 'chrome.exe'),
          path.join(msPlaywrightDir, dirName, 'chrome-win', 'chrome.exe')
        );
      }
    }
  }

  candidates.push(
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome'
  );

  return candidates.filter((p, idx) => candidates.indexOf(p) === idx && fs.existsSync(p));
}

async function launchOfflineChromium(): Promise<Browser> {
  try {
    return await chromium.launch({ headless: true });
  } catch (defaultErr) {
    const fallbacks = findOfflineBrowserExecutables();
    for (const executablePath of fallbacks) {
      try {
        return await chromium.launch({ headless: true, executablePath });
      } catch {
        // try next fallback executable
      }
    }
    throw new Error(
      `Unable to launch headless Chromium offline. Default error: ${
        defaultErr instanceof Error ? defaultErr.message : String(defaultErr)
      }; checked fallbacks: ${fallbacks.join(', ') || 'none found'}`
    );
  }
}

function formatViolations(
  label: string,
  violations: AxeResults['violations']
): string {
  return violations
    .map((v) => {
      const nodes = v.nodes
        .slice(0, 5)
        .map(
          (n) =>
            `  - ${n.target.join(' ')} :: ${n.failureSummary || n.html.slice(0, 140)}`
        )
        .join('\n');
      return `[${label}] ${v.id} (${v.impact || 'unknown'}): ${v.help}\n${nodes}`;
    })
    .join('\n');
}

async function assertNoAxeContrastOrCriticalViolations(
  page: Page,
  label: string
): Promise<void> {
  await page.waitForFunction(
    () =>
      !document.querySelector('[data-testid="lazy-panel-skeleton"]') &&
      !document.querySelector('[data-testid="jira-adf-loading-skeleton"]')
  );
  await page.waitForTimeout(120);

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();

  const contrastViolations = results.violations.filter(
    (v) => v.id === 'color-contrast'
  );
  expect(
    contrastViolations,
    formatViolations(`${label} color-contrast`, contrastViolations)
  ).toHaveLength(0);

  const criticalOrSerious = results.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious'
  );
  expect(
    criticalOrSerious,
    formatViolations(`${label} critical/serious`, criticalOrSerious)
  ).toHaveLength(0);
}

function parseRgbChannels(cssColor: string): [number, number, number] | null {
  const rgba = parseRgbaChannels(cssColor);
  return rgba ? [rgba[0], rgba[1], rgba[2]] : null;
}

function parseRgbaChannels(
  cssColor: string
): [number, number, number, number] | null {
  const commaMatch = cssColor.match(
    /rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d+(?:\.\d+)?))?\s*\)/i
  );
  if (commaMatch) {
    return [
      Number(commaMatch[1]),
      Number(commaMatch[2]),
      Number(commaMatch[3]),
      commaMatch[4] !== undefined ? Number(commaMatch[4]) : 1,
    ];
  }
  const spaceMatch = cssColor.match(
    /rgba?\(\s*(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?%?))?\s*\)/i
  );
  if (spaceMatch) {
    const rawAlpha = spaceMatch[4];
    const alpha = rawAlpha
      ? rawAlpha.endsWith('%')
        ? Number(rawAlpha.slice(0, -1)) / 100
        : Number(rawAlpha)
      : 1;
    return [
      Number(spaceMatch[1]),
      Number(spaceMatch[2]),
      Number(spaceMatch[3]),
      alpha,
    ];
  }
  return null;
}

function compositeOver(
  fg: [number, number, number, number],
  bg: [number, number, number]
): [number, number, number] {
  const a = Math.max(0, Math.min(1, fg[3]));
  return [
    fg[0] * a + bg[0] * (1 - a),
    fg[1] * a + bg[1] * (1 - a),
    fg[2] * a + bg[2] * (1 - a),
  ];
}

function relativeLuminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((v) => {
    const srgb = v / 255;
    return srgb <= 0.03928
      ? srgb / 12.92
      : Math.pow((srgb + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function wcagContrastRatio(
  fg: [number, number, number],
  bg: [number, number, number]
): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('Real-Browser Playwright + axe-core UI, Contrast, Portal & Narrow Layout E2E', () => {
  let server: http.Server;
  let baseUrl: string;
  let browser: Browser;

  beforeAll(async () => {
    ensureBuiltDist();
    const started = await startDistStaticServer(DIST_DIR);
    server = started.server;
    baseUrl = started.baseUrl;
    browser = await launchOfflineChromium();
  }, 60_000);

  afterAll(async () => {
    if (browser) {
      await browser.close();
    }
    if (server) {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  });

  it('audits WCAG 2.2 AA & color-contrast across dark, light, and high-contrast themes on Settings, Dock, Flowchart, and Notes (ADF + live interim)', async () => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    });

    // Stub SpeechRecognition & omit getUserMedia so clicking #voice-record-btn renders note-live-interim-banner offline
    await context.addInitScript(() => {
      try {
        Object.defineProperty(navigator, 'mediaDevices', {
          configurable: true,
          value: {
            enumerateDevices: async () => [],
          },
        });
      } catch {
        // ignore if read-only
      }

      class MockSpeechRecognition {
        continuous = true;
        interimResults = true;
        lang = 'en-US';
        onresult: ((event: unknown) => void) | null = null;
        onerror: ((event: unknown) => void) | null = null;
        onend: (() => void) | null = null;
        private timer: number | null = null;

        start(): void {
          this.timer = window.setTimeout(() => {
            this.onresult?.({
              resultIndex: 0,
              results: [
                {
                  isFinal: false,
                  0: { transcript: 'Live dictation contrast check' },
                },
              ],
            });
          }, 30);
        }

        stop(): void {
          if (this.timer !== null) {
            window.clearTimeout(this.timer);
            this.timer = null;
          }
          this.onend?.();
        }

        abort(): void {
          this.stop();
        }
      }

      (window as unknown as Record<string, unknown>).SpeechRecognition =
        MockSpeechRecognition;
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition =
        MockSpeechRecognition;
    });

    const page = await context.newPage();
    try {
      await page.goto(baseUrl, { waitUntil: 'networkidle' });
      await page.locator('#side-panel').waitFor({ state: 'visible' });

      // Exercise edge-peek-handle round-trip: hide panel, verify edge-peek-handle, reopen panel
      await page.locator('button[aria-label="Hide to System Tray"]').click();
      await page.locator('#edge-peek-handle').waitFor({ state: 'visible' });
      await page.locator('#edge-peek-handle').click();
      await page.locator('#tab-btn-drawers').waitFor({ state: 'visible' });

      // Landmark integrity: <nav> wraps [role="tablist"] (not on <nav> itself)
      const landmarkCheck = await page.evaluate(() => {
        const tablistInsideNav = document.querySelector('nav [role="tablist"]');
        const navEl = document.querySelector('nav');
        return {
          hasNavTablist: tablistInsideNav !== null,
          navRole: navEl?.getAttribute('role') ?? null,
        };
      });
      expect(landmarkCheck.hasNavTablist).toBe(true);
      expect(landmarkCheck.navRole).not.toBe('tablist');

      for (const theme of ['dark', 'light', 'high-contrast'] as const) {
        // 1. Settings view (onboarding-wizard-banner, electron-web-promo-card, pill switches)
        await page.locator('#tab-btn-settings').click();
        await page.locator('#tab-settings').waitFor({ state: 'visible' });
        await page.locator(`[data-testid="theme-preset-${theme}"]`).click();
        await page.waitForFunction(
          (t) => document.documentElement.getAttribute('data-theme') === t,
          theme
        );

        await page
          .locator('[data-testid="onboarding-wizard-banner"]')
          .waitFor({ state: 'visible' });
        await page
          .locator('[data-testid="electron-web-promo-card"]')
          .waitFor({ state: 'visible' });
        await page
          .locator('.sf-pill-switch-track')
          .first()
          .waitFor({ state: 'visible' });

        if (theme === 'light') {
          const lightCardStyles = await page.evaluate(() => {
            const banner = document.querySelector(
              '[data-testid="onboarding-wizard-banner"]'
            ) as HTMLElement | null;
            const promo = document.querySelector(
              '[data-testid="electron-web-promo-card"]'
            ) as HTMLElement | null;
            const bannerCs = banner ? getComputedStyle(banner) : null;
            const promoCs = promo ? getComputedStyle(promo) : null;
            return {
              bannerBgImage: bannerCs?.backgroundImage ?? '',
              bannerColor: bannerCs?.color ?? '',
              promoBgImage: promoCs?.backgroundImage ?? '',
              promoColor: promoCs?.color ?? '',
            };
          });

          const bannerRgb = parseRgbChannels(lightCardStyles.bannerColor);
          const promoRgb = parseRgbChannels(lightCardStyles.promoColor);
          expect(lightCardStyles.bannerBgImage).toContain('238, 242, 255');
          expect(lightCardStyles.promoBgImage).toContain('238, 242, 255');
          expect(bannerRgb).not.toBeNull();
          expect(promoRgb).not.toBeNull();
          expect(relativeLuminance(bannerRgb!)).toBeLessThan(0.15);
          expect(relativeLuminance(promoRgb!)).toBeLessThan(0.15);
        }

        await assertNoAxeContrastOrCriticalViolations(
          page,
          `${theme}/settings`
        );

        // 2. Dock view
        await page.locator('#tab-btn-drawers').click();
        await page.locator('#tab-drawers').waitFor({ state: 'visible' });
        await page
          .locator('[data-testid="objectdock-docklets-bar"]')
          .waitFor({ state: 'visible' });
        expect(
          await page.evaluate(
            () => document.querySelector('nav [role="tablist"]') !== null
          )
        ).toBe(true);
        await assertNoAxeContrastOrCriticalViolations(page, `${theme}/dock`);

        // 3. Flowchart view
        await page.locator('#tab-btn-flowchart').click();
        await page
          .locator('[data-testid="flow-canvas-hud"]')
          .waitFor({ state: 'visible' });
        await assertNoAxeContrastOrCriticalViolations(
          page,
          `${theme}/flowchart`
        );

        // 4. Notes view (Jira ADF mode + active ADF badge + live interim banner)
        await page.locator('#tab-btn-notes').click();
        await page.locator('#note-title-input').waitFor({ state: 'visible' });

        await page.locator('[data-testid="format-mode-adf"]').click();
        await page
          .locator('[data-testid="jira-adf-toolbar"]')
          .waitFor({ state: 'visible' });
        await expect
          .poll(async () =>
            page
              .locator('[data-testid="note-active-format-indicator"]')
              .textContent()
          )
          .toContain('Jira ADF v1');

        // Verify active ADF badge has high-contrast dark background + white text (>= 4.5:1 WCAG AA)
        const activeAdfBadge = page
          .locator('#notes-tabs-container button[aria-pressed="true"] span')
          .filter({ hasText: /^ADF$/ });
        await activeAdfBadge.waitFor({ state: 'visible' });
        const adfBadgeStyle = await activeAdfBadge.evaluate((el) => {
          const cs = getComputedStyle(el);
          const parentCs = el.parentElement
            ? getComputedStyle(el.parentElement)
            : null;
          return {
            bg: cs.backgroundColor,
            color: cs.color,
            parentBg: parentCs?.backgroundColor ?? 'rgb(2, 6, 23)',
          };
        });
        const adfTextRgba = parseRgbaChannels(adfBadgeStyle.color);
        const adfBgRgba = parseRgbaChannels(adfBadgeStyle.bg);
        const adfParentBgRgb = parseRgbChannels(adfBadgeStyle.parentBg) ?? [
          2, 6, 23,
        ];
        expect(adfTextRgba).not.toBeNull();
        expect(adfBgRgba).not.toBeNull();
        const effectiveAdfBgRgb = compositeOver(adfBgRgba!, adfParentBgRgb);
        const adfTextRgb = compositeOver(adfTextRgba!, effectiveAdfBgRgb);
        expect(relativeLuminance(adfTextRgb)).toBeGreaterThan(0.8);
        expect(
          wcagContrastRatio(adfTextRgb, effectiveAdfBgRgb),
          `${theme} active ADF badge contrast (${adfBadgeStyle.color} on ${adfBadgeStyle.bg})`
        ).toBeGreaterThanOrEqual(4.5);

        // Trigger live interim banner via mocked SpeechRecognition
        await page.locator('#voice-record-btn').click();
        await page
          .locator('[data-testid="note-live-interim-banner"]')
          .waitFor({ state: 'visible' });

        await assertNoAxeContrastOrCriticalViolations(
          page,
          `${theme}/notes-adf-interim`
        );

        // Stop dictation cleanly before moving to next theme
        await page.locator('#voice-record-btn').click();
        await page
          .locator('[data-testid="note-live-interim-banner"]')
          .waitFor({ state: 'hidden' });
      }
    } finally {
      await context.close();
    }
  }, 60_000);

  it('verifies Modal portal escapes narrow #side-panel, enforces Taskbar < Toast < Modal < FloatingPortal z-index hierarchy, and dismisses open FloatingPortals', async () => {
    const context = await browser.newContext({
      viewport: { width: 1200, height: 800 },
    });
    const page = await context.newPage();

    try {
      await page.goto(baseUrl, { waitUntil: 'networkidle' });
      await page.locator('#side-panel').waitFor({ state: 'visible' });

      // Set panel width to 30% of 1200px (= 360px narrow #side-panel)
      await page.locator('#tab-btn-settings').click();
      const widthInput = page.locator('#setting-panel-width-number');
      await widthInput.waitFor({ state: 'visible' });
      await widthInput.fill('30');
      await widthInput.press('Enter');

      await expect
        .poll(async () =>
          Math.round(
            (await page.locator('#side-panel').boundingBox())?.width ?? 0
          )
        )
        .toBeLessThanOrEqual(365);

      // Switch to Dock, spawn a Toast, and open a FloatingPortal menu
      await page.locator('#tab-btn-drawers').click();
      await page.locator('[data-testid="docklet-sys-meter"]').click();
      await page
        .locator('[data-testid="toast-item"]')
        .first()
        .waitFor({ state: 'visible' });

      await page
        .locator('[data-testid="drawer-actions-menu-drawer-dev"]')
        .click();
      const floatingPortal = page.locator(
        '[data-testid="drawer-actions-popover-drawer-dev"]'
      );
      await floatingPortal.waitFor({ state: 'visible' });

      const floatingPortalZ = await floatingPortal.evaluate((el) =>
        Number(getComputedStyle(el).zIndex)
      );

      // Open Add App Modal -> must dismiss existing FloatingPortal and portal backdrop to body
      await page.locator('button[aria-label="Add App"]').click();
      const modalBackdrop = page.locator(
        '[role="dialog"][aria-modal="true"][aria-label="Add Application to Dock Drawer"]'
      );
      await modalBackdrop.waitFor({ state: 'visible' });

      expect(await floatingPortal.count()).toBe(0);

      const geometry = await page.evaluate(() => {
        const panel = document.getElementById('side-panel')!;
        const taskbar = document.querySelector(
          '.fixed.bottom-0.inset-x-0'
        ) as HTMLElement;
        const toast = document.getElementById('app-launch-toast')!;
        const modal = document.querySelector(
          '[role="dialog"][aria-modal="true"][aria-label="Add Application to Dock Drawer"]'
        ) as HTMLElement;
        const modalPanel = modal.firstElementChild as HTMLElement;

        return {
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          panelRect: panel.getBoundingClientRect().toJSON(),
          modalBackdropRect: modal.getBoundingClientRect().toJSON(),
          modalPanelRect: modalPanel.getBoundingClientRect().toJSON(),
          modalParentTag: modal.parentElement?.tagName ?? '',
          taskbarZ: Number(getComputedStyle(taskbar).zIndex),
          toastZ: Number(getComputedStyle(toast).zIndex),
          modalZ: Number(getComputedStyle(modal).zIndex),
        };
      });

      // Modal is portaled to <body> and covers the full viewport, not clipped to 360px #side-panel
      expect(geometry.modalParentTag).toBe('BODY');
      expect(geometry.panelRect.width).toBeLessThanOrEqual(365);
      expect(geometry.modalBackdropRect.left).toBeLessThanOrEqual(1);
      expect(geometry.modalBackdropRect.top).toBeLessThanOrEqual(1);
      expect(geometry.modalBackdropRect.width).toBeGreaterThanOrEqual(
        geometry.viewportWidth - 2
      );
      expect(geometry.modalBackdropRect.height).toBeGreaterThanOrEqual(
        geometry.viewportHeight - 2
      );

      // Modal dialog card is centered in the viewport outside #side-panel's narrow right box
      expect(geometry.modalPanelRect.left).toBeLessThan(
        geometry.panelRect.left
      );

      // Strict z-index hierarchy: Taskbar (40) < Toast (50) < Modal (70) < FloatingPortal (90)
      expect(geometry.taskbarZ).toBe(40);
      expect(geometry.toastZ).toBe(50);
      expect(geometry.modalZ).toBe(70);
      expect(floatingPortalZ).toBe(90);
      expect(geometry.taskbarZ).toBeLessThan(geometry.toastZ);
      expect(geometry.toastZ).toBeLessThan(geometry.modalZ);
      expect(geometry.modalZ).toBeLessThan(floatingPortalZ);

      await page.keyboard.press('Escape');
      await modalBackdrop.waitFor({ state: 'hidden' });
    } finally {
      await context.close();
    }
  }, 45_000);

  it('verifies 360x720 narrow-width layout has no horizontal overflow across Header, DockView, FlowCanvas (HUD + subgraphs), NotesView, and SettingsView', async () => {
    const context = await browser.newContext({
      viewport: { width: 360, height: 720 },
    });
    const page = await context.newPage();

    try {
      await page.goto(baseUrl, { waitUntil: 'networkidle' });
      await page.locator('#side-panel').waitFor({ state: 'visible' });

      const assertNoHorizontalOverflow = async (
        containerSelector: string,
        viewName: string
      ) => {
        const metrics = await page.evaluate((sel) => {
          const doc = document.documentElement;
          const panel = document.getElementById('side-panel')!;
          const header = document.querySelector(
            'header.panel-cq-header'
          ) as HTMLElement;
          const container = document.querySelector(sel) as HTMLElement;

          const headerRect = header.getBoundingClientRect();
          const clippedHeaderControls = Array.from(
            header.querySelectorAll<HTMLElement>('button, [role="tab"]')
          )
            .filter((el) => {
              const cs = getComputedStyle(el);
              const r = el.getBoundingClientRect();
              return (
                cs.display !== 'none' &&
                cs.visibility !== 'hidden' &&
                r.width > 0 &&
                (r.left < headerRect.left - 1 || r.right > headerRect.right + 1)
              );
            })
            .map((el) => el.getAttribute('aria-label') || el.id || el.textContent);

          return {
            docScrollW: doc.scrollWidth,
            docClientW: doc.clientWidth,
            panelScrollW: panel.scrollWidth,
            panelClientW: panel.clientWidth,
            headerScrollW: header.scrollWidth,
            headerClientW: header.clientWidth,
            containerScrollW: container.scrollWidth,
            containerClientW: container.clientWidth,
            clippedHeaderControls,
            hasNavTablist: document.querySelector('nav [role="tablist"]') !== null,
          };
        }, containerSelector);

        expect(metrics.hasNavTablist, `${viewName} nav [role="tablist"]`).toBe(
          true
        );
        expect(
          metrics.docScrollW,
          `${viewName} documentElement overflow`
        ).toBeLessThanOrEqual(metrics.docClientW + 1);
        expect(
          metrics.panelScrollW,
          `${viewName} #side-panel overflow`
        ).toBeLessThanOrEqual(metrics.panelClientW + 1);
        expect(
          metrics.headerScrollW,
          `${viewName} Header overflow`
        ).toBeLessThanOrEqual(metrics.headerClientW + 1);
        expect(
          metrics.clippedHeaderControls,
          `${viewName} clipped header controls`
        ).toEqual([]);
        expect(
          metrics.containerScrollW,
          `${viewName} (${containerSelector}) overflow`
        ).toBeLessThanOrEqual(metrics.containerClientW + 1);
      };

      // 1. DockView
      await page.locator('#tab-drawers').waitFor({ state: 'visible' });
      await assertNoHorizontalOverflow('#tab-drawers', 'DockView');

      // 2. FlowCanvas (HUD + Subgraph header)
      await page.locator('#tab-btn-flowchart').click();
      await page
        .locator('[data-testid="flow-canvas-hud"]')
        .waitFor({ state: 'visible' });

      const compactToolsBtn = page.locator(
        '[data-testid="toggle-compact-flow-tools-btn"]'
      );
      if (await compactToolsBtn.isVisible()) {
        await compactToolsBtn.click();
      }
      await page.locator('button[aria-label="Add Subgraph Group"]').click();
      await page
        .locator('[data-testid^="subgraph-style-btn-"]')
        .first()
        .waitFor({ state: 'visible' });

      await assertNoHorizontalOverflow('#tab-flowchart', 'FlowCanvas');

      const flowLayoutBounds = await page.evaluate(() => {
        const panelRect = document
          .getElementById('side-panel')!
          .getBoundingClientRect();
        const hudRect = document
          .querySelector('[data-testid="flow-canvas-hud"]')!
          .getBoundingClientRect();
        const sgStyleBtn = document
          .querySelector('[data-testid^="subgraph-style-btn-"]')!
          .getBoundingClientRect();
        return {
          panelLeft: panelRect.left,
          panelRight: panelRect.right,
          hudLeft: hudRect.left,
          hudRight: hudRect.right,
          sgRight: sgStyleBtn.right,
        };
      });
      expect(flowLayoutBounds.hudLeft).toBeGreaterThanOrEqual(
        flowLayoutBounds.panelLeft - 1
      );
      expect(flowLayoutBounds.hudRight).toBeLessThanOrEqual(
        flowLayoutBounds.panelRight + 1
      );

      // 3. NotesView
      await page.locator('#tab-btn-notes').click();
      await page.locator('#note-title-input').waitFor({ state: 'visible' });
      await assertNoHorizontalOverflow('#tab-notes', 'NotesView');

      // 4. SettingsView
      await page.locator('#tab-btn-settings').click();
      await page.locator('#tab-settings').waitFor({ state: 'visible' });
      await assertNoHorizontalOverflow('#tab-settings', 'SettingsView');
    } finally {
      await context.close();
    }
  }, 45_000);
});

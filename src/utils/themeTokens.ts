import type { ThemePreset } from '../types/sideflow';

export type { ThemePreset };

export const DEFAULT_THEME_PRESET: ThemePreset = 'dark';

export interface ThemePresetMeta {
  id: ThemePreset;
  label: string;
  shortLabel: string;
  description: string;
}

export const THEME_PRESETS: readonly ThemePresetMeta[] = [
  {
    id: 'dark',
    label: 'Dark (Default)',
    shortLabel: 'Dark',
    description: 'Translucent slate glassmorphism with indigo accents',
  },
  {
    id: 'light',
    label: 'Light',
    shortLabel: 'Light',
    description: 'High-clarity daylight slate surfaces with crisp borders',
  },
  {
    id: 'high-contrast',
    label: 'High-Contrast',
    shortLabel: 'High-Contrast',
    description: 'Low-halation deep charcoal surfaces with high-visibility yellow focus rings',
  },
] as const;

export type ThemeCssTokenName =
  | '--sf-bg-app'
  | '--sf-bg-panel'
  | '--sf-bg-elevated'
  | '--sf-bg-card'
  | '--sf-bg-inset'
  | '--sf-bg-hover'
  | '--sf-text-primary'
  | '--sf-text-secondary'
  | '--sf-text-muted'
  | '--sf-border-subtle'
  | '--sf-border-default'
  | '--sf-border-strong'
  | '--sf-accent-bg'
  | '--sf-accent-text'
  | '--sf-focus-ring'
  | '--sf-scrollbar-track'
  | '--sf-scrollbar-thumb'
  | '--sf-scrollbar-thumb-hover'
  | '--sf-canvas-grid-line';

export type ThemePalette = Record<ThemeCssTokenName, string>;

export const THEME_PALETTES: Record<ThemePreset, ThemePalette> = {
  dark: {
    '--sf-bg-app': '#020617',
    '--sf-bg-panel': 'rgba(15, 23, 42, 0.90)',
    '--sf-bg-elevated': 'rgba(15, 23, 42, 0.96)',
    '--sf-bg-card': 'rgba(2, 6, 23, 0.72)',
    '--sf-bg-inset': 'rgba(2, 6, 23, 0.88)',
    '--sf-bg-hover': 'rgba(30, 41, 59, 0.90)',
    '--sf-text-primary': '#f1f5f9',
    '--sf-text-secondary': '#cbd5e1',
    '--sf-text-muted': '#94a3b8',
    '--sf-border-subtle': 'rgba(148, 163, 184, 0.16)',
    '--sf-border-default': 'rgba(116, 132, 154, 0.88)',
    '--sf-border-strong': '#94a3b8',
    '--sf-accent-bg': '#4f46e5',
    '--sf-accent-text': '#a5b4fc',
    '--sf-focus-ring': '#818cf8',
    '--sf-scrollbar-track': '#0f172a',
    '--sf-scrollbar-thumb': '#64748b',
    '--sf-scrollbar-thumb-hover': '#94a3b8',
    '--sf-canvas-grid-line': 'rgba(255, 255, 255, 0.05)',
  },
  light: {
    '--sf-bg-app': '#f1f5f9',
    '--sf-bg-panel': 'rgba(248, 250, 252, 0.96)',
    '--sf-bg-elevated': '#ffffff',
    '--sf-bg-card': '#ffffff',
    '--sf-bg-inset': '#f1f5f9',
    '--sf-bg-hover': '#e2e8f0',
    '--sf-text-primary': '#0f172a',
    '--sf-text-secondary': '#334155',
    '--sf-text-muted': '#475569',
    '--sf-border-subtle': '#cbd5e1',
    '--sf-border-default': '#64748b',
    '--sf-border-strong': '#475569',
    '--sf-accent-bg': '#4338ca',
    '--sf-accent-text': '#4338ca',
    '--sf-focus-ring': '#4338ca',
    '--sf-scrollbar-track': '#e2e8f0',
    '--sf-scrollbar-thumb': '#64748b',
    '--sf-scrollbar-thumb-hover': '#475569',
    '--sf-canvas-grid-line': 'rgba(15, 23, 42, 0.08)',
  },
  'high-contrast': {
    '--sf-bg-app': '#0a0a0f',
    '--sf-bg-panel': '#0a0a0f',
    '--sf-bg-elevated': '#11131c',
    '--sf-bg-card': '#11131c',
    '--sf-bg-inset': '#050508',
    '--sf-bg-hover': '#1e2433',
    '--sf-text-primary': '#f8fafc',
    '--sf-text-secondary': '#e2e8f0',
    '--sf-text-muted': '#cbd5e1',
    '--sf-border-subtle': '#64748b',
    '--sf-border-default': '#94a3b8',
    '--sf-border-strong': '#cbd5e1',
    '--sf-accent-bg': '#4f46e5',
    '--sf-accent-text': '#c7d2fe',
    '--sf-focus-ring': '#fde047',
    '--sf-scrollbar-track': '#0a0a0f',
    '--sf-scrollbar-thumb': '#94a3b8',
    '--sf-scrollbar-thumb-hover': '#e2e8f0',
    '--sf-canvas-grid-line': 'rgba(248, 250, 252, 0.14)',
  },
};

export function sanitizeThemePreset(raw: unknown): ThemePreset {
  if (raw === 'light' || raw === 'high-contrast' || raw === 'dark') {
    return raw;
  }
  return DEFAULT_THEME_PRESET;
}

interface RgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

function parseCssColor(raw: string): RgbaColor {
  const input = raw.trim().toLowerCase();
  if (input.startsWith('#')) {
    const hex = input.slice(1);
    if (hex.length === 3) {
      return {
        r: parseInt(hex[0] + hex[0], 16),
        g: parseInt(hex[1] + hex[1], 16),
        b: parseInt(hex[2] + hex[2], 16),
        a: 1,
      };
    }
    if (hex.length === 6 || hex.length === 8) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1,
      };
    }
  }
  const rgbMatch = input.match(
    /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)$/
  );
  if (rgbMatch) {
    return {
      r: Math.max(0, Math.min(255, Number(rgbMatch[1]))),
      g: Math.max(0, Math.min(255, Number(rgbMatch[2]))),
      b: Math.max(0, Math.min(255, Number(rgbMatch[3]))),
      a: rgbMatch[4] !== undefined ? Math.max(0, Math.min(1, Number(rgbMatch[4]))) : 1,
    };
  }
  throw new Error(`Unsupported CSS color format: "${raw}"`);
}

function compositeOver(fg: RgbaColor, bg: RgbaColor): RgbaColor {
  const a = fg.a;
  if (a >= 1) return { ...fg, a: 1 };
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
    a: 1,
  };
}

function channelToLinear(c255: number): number {
  const srgb = c255 / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

export function getRelativeLuminance(color: string): number {
  const parsed = parseCssColor(color);
  return (
    0.2126 * channelToLinear(parsed.r) +
    0.7152 * channelToLinear(parsed.g) +
    0.0722 * channelToLinear(parsed.b)
  );
}

export function getContrastRatio(
  foreground: string,
  background: string,
  backdropFallback?: string
): number {
  const rawBg = parseCssColor(background);
  const resolvedBg =
    rawBg.a < 1
      ? compositeOver(
          rawBg,
          parseCssColor(
            backdropFallback ||
              ((rawBg.r + rawBg.g + rawBg.b) / 3 >= 128 ? '#f1f5f9' : '#020617')
          )
        )
      : rawBg;

  const rawFg = parseCssColor(foreground);
  const resolvedFg = rawFg.a < 1 ? compositeOver(rawFg, resolvedBg) : rawFg;

  const lFg =
    0.2126 * channelToLinear(resolvedFg.r) +
    0.7152 * channelToLinear(resolvedFg.g) +
    0.0722 * channelToLinear(resolvedFg.b);
  const lBg =
    0.2126 * channelToLinear(resolvedBg.r) +
    0.7152 * channelToLinear(resolvedBg.g) +
    0.0722 * channelToLinear(resolvedBg.b);

  const lighter = Math.max(lFg, lBg);
  const darker = Math.min(lFg, lBg);
  return (lighter + 0.05) / (darker + 0.05);
}

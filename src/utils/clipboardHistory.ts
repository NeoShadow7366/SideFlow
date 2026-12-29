import {
  ClipboardHistoryEntry,
  ClipboardHistorySettings,
} from '../types/sideflow';
import { isSafeAppIconUrl } from './fileMeta';

export const MAX_CLIPBOARD_ENTRY_CHARS = 16_384;
const CLIPBOARD_IMAGE_DATA_URL_RE =
  /^data:image\/(?:png|jpeg|jpg|webp|gif)[;,]/i;

export function isSafeClipboardImageDataUrl(
  url?: string | null
): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!CLIPBOARD_IMAGE_DATA_URL_RE.test(trimmed)) return false;
  return isSafeAppIconUrl(trimmed);
}

export const DEFAULT_CLIPBOARD_HISTORY_SETTINGS: ClipboardHistorySettings = {
  enabled: false,
  paused: false,
  maxItems: 50,
  retentionHours: 24,
};

const SENSITIVE_CLIPBOARD_PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/,
  /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/,
  /\bglpat-[A-Za-z0-9_-]{16,}\b/,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bsk-[A-Za-z0-9_-]{20,}\b/,
];

/**
 * Detects private keys and common high-entropy API token prefixes so local
 * clipboard history never captures secrets by accident.
 */
export function isLikelySensitiveClipboardText(text: string): boolean {
  if (!text || typeof text !== 'string') return false;
  return SENSITIVE_CLIPBOARD_PATTERNS.some((pattern) => pattern.test(text));
}

function sortClipboardEntries(
  entries: ClipboardHistoryEntry[]
): ClipboardHistoryEntry[] {
  const pinned = entries
    .filter((e) => e.pinned)
    .sort((a, b) => b.capturedAt - a.capturedAt);
  const unpinned = entries
    .filter((e) => !e.pinned)
    .sort((a, b) => b.capturedAt - a.capturedAt);
  return [...pinned, ...unpinned];
}

export function normalizeClipboardHistoryEntries(
  raw: unknown
): ClipboardHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const valid: ClipboardHistoryEntry[] = [];
  const seenText = new Set<string>();
  const seenImage = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<ClipboardHistoryEntry>;
    if (
      typeof rec.id !== 'string' ||
      !rec.id ||
      typeof rec.capturedAt !== 'number' ||
      !Number.isFinite(rec.capturedAt)
    ) {
      continue;
    }

    if (rec.type === 'image') {
      if (!isSafeClipboardImageDataUrl(rec.imageDataUrl)) continue;
      const cleanDataUrl = rec.imageDataUrl.trim();
      if (seenImage.has(cleanDataUrl)) continue;
      seenImage.add(cleanDataUrl);
      const imageWidth =
        typeof rec.imageWidth === 'number' &&
        Number.isFinite(rec.imageWidth) &&
        rec.imageWidth > 0
          ? Math.round(rec.imageWidth)
          : undefined;
      const imageHeight =
        typeof rec.imageHeight === 'number' &&
        Number.isFinite(rec.imageHeight) &&
        rec.imageHeight > 0
          ? Math.round(rec.imageHeight)
          : undefined;
      const fallbackLabel =
        imageWidth && imageHeight
          ? `[PNG Image ${imageWidth}x${imageHeight}]`
          : '[PNG Image]';
      const label =
        typeof rec.text === 'string' && rec.text.trim()
          ? rec.text.slice(0, 200)
          : fallbackLabel;
      valid.push({
        id: rec.id,
        type: 'image',
        text: label,
        imageDataUrl: cleanDataUrl,
        ...(imageWidth ? { imageWidth } : {}),
        ...(imageHeight ? { imageHeight } : {}),
        capturedAt: rec.capturedAt,
        ...(rec.pinned ? { pinned: true } : {}),
      });
      continue;
    }

    if (
      typeof rec.text !== 'string' ||
      !rec.text.trim() ||
      rec.text.length > MAX_CLIPBOARD_ENTRY_CHARS
    ) {
      continue;
    }
    if (isLikelySensitiveClipboardText(rec.text)) continue;
    if (seenText.has(rec.text)) continue;
    seenText.add(rec.text);
    valid.push({
      id: rec.id,
      ...(rec.type === 'text' ? { type: 'text' as const } : {}),
      text: rec.text,
      capturedAt: rec.capturedAt,
      ...(rec.pinned ? { pinned: true } : {}),
    });
  }
  return sortClipboardEntries(valid);
}

/**
 * Drops unpinned entries older than `retentionHours` while always preserving pinned snippets.
 */
export function pruneExpiredClipboardEntries(
  entries: ClipboardHistoryEntry[],
  retentionHours: number,
  nowMs: number = Date.now()
): ClipboardHistoryEntry[] {
  if (!Array.isArray(entries) || entries.length === 0) return [];
  if (!Number.isFinite(retentionHours) || retentionHours <= 0) {
    return entries;
  }
  const cutoffMs = nowMs - retentionHours * 3_600_000;
  return entries.filter(
    (entry) => Boolean(entry.pinned) || entry.capturedAt >= cutoffMs
  );
}

/**
 * Inserts or deduplicates a captured clipboard text snippet, enforcing max-item
 * limits for unpinned entries while preserving pinned snippets at the top.
 */
export function upsertClipboardEntry(
  entries: ClipboardHistoryEntry[],
  rawText: string,
  settings: ClipboardHistorySettings = DEFAULT_CLIPBOARD_HISTORY_SETTINGS,
  nowMs: number = Date.now()
): ClipboardHistoryEntry[] {
  if (
    typeof rawText !== 'string' ||
    !rawText.trim() ||
    rawText.length > MAX_CLIPBOARD_ENTRY_CHARS ||
    isLikelySensitiveClipboardText(rawText)
  ) {
    return entries;
  }

  const maxUnpinned = Math.max(
    1,
    Math.min(200, Math.round(settings.maxItems || 50))
  );
  const retained = pruneExpiredClipboardEntries(
    entries,
    settings.retentionHours,
    nowMs
  );

  const existing = retained.find(
    (e) => (e.type ?? 'text') === 'text' && e.text === rawText
  );
  const remaining = retained.filter(
    (e) => !((e.type ?? 'text') === 'text' && e.text === rawText)
  );
  const updatedEntry: ClipboardHistoryEntry = existing
    ? { ...existing, type: 'text', capturedAt: nowMs }
    : {
        id: `clip-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
        type: 'text',
        text: rawText,
        capturedAt: nowMs,
      };

  const combined = [updatedEntry, ...remaining];
  const pinned = combined
    .filter((e) => e.pinned)
    .sort((a, b) => b.capturedAt - a.capturedAt);
  const unpinned = combined
    .filter((e) => !e.pinned)
    .sort((a, b) => b.capturedAt - a.capturedAt)
    .slice(0, maxUnpinned);

  return [...pinned, ...unpinned];
}

/**
 * Inserts or deduplicates a captured clipboard PNG image entry, enforcing
 * max-item limits for unpinned entries while preserving pinned items at the top.
 */
export function upsertClipboardImageEntry(
  entries: ClipboardHistoryEntry[],
  payload: { dataUrl: string; width?: number; height?: number },
  settings: ClipboardHistorySettings = DEFAULT_CLIPBOARD_HISTORY_SETTINGS,
  nowMs: number = Date.now()
): ClipboardHistoryEntry[] {
  if (!payload || !isSafeClipboardImageDataUrl(payload.dataUrl)) {
    return entries;
  }

  const cleanDataUrl = payload.dataUrl.trim();
  const imageWidth =
    typeof payload.width === 'number' &&
    Number.isFinite(payload.width) &&
    payload.width > 0
      ? Math.round(payload.width)
      : undefined;
  const imageHeight =
    typeof payload.height === 'number' &&
    Number.isFinite(payload.height) &&
    payload.height > 0
      ? Math.round(payload.height)
      : undefined;
  const label =
    imageWidth && imageHeight
      ? `[PNG Image ${imageWidth}x${imageHeight}]`
      : '[PNG Image]';

  const maxUnpinned = Math.max(
    1,
    Math.min(200, Math.round(settings.maxItems || 50))
  );
  const retained = pruneExpiredClipboardEntries(
    entries,
    settings.retentionHours,
    nowMs
  );

  const existing = retained.find(
    (e) => e.type === 'image' && e.imageDataUrl === cleanDataUrl
  );
  const remaining = retained.filter(
    (e) => !(e.type === 'image' && e.imageDataUrl === cleanDataUrl)
  );
  const updatedEntry: ClipboardHistoryEntry = existing
    ? {
        ...existing,
        type: 'image',
        text: existing.text || label,
        ...(imageWidth ? { imageWidth } : {}),
        ...(imageHeight ? { imageHeight } : {}),
        capturedAt: nowMs,
      }
    : {
        id: `clip-img-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
        type: 'image',
        text: label,
        imageDataUrl: cleanDataUrl,
        ...(imageWidth ? { imageWidth } : {}),
        ...(imageHeight ? { imageHeight } : {}),
        capturedAt: nowMs,
      };

  const combined = [updatedEntry, ...remaining];
  const pinned = combined
    .filter((e) => e.pinned)
    .sort((a, b) => b.capturedAt - a.capturedAt);
  const unpinned = combined
    .filter((e) => !e.pinned)
    .sort((a, b) => b.capturedAt - a.capturedAt)
    .slice(0, maxUnpinned);

  return [...pinned, ...unpinned];
}

export function togglePinClipboardEntry(
  entries: ClipboardHistoryEntry[],
  id: string
): ClipboardHistoryEntry[] {
  const next = entries.map((entry) =>
    entry.id === id ? { ...entry, pinned: !entry.pinned } : entry
  );
  return sortClipboardEntries(next);
}

export function removeClipboardEntry(
  entries: ClipboardHistoryEntry[],
  id: string
): ClipboardHistoryEntry[] {
  return entries.filter((entry) => entry.id !== id);
}

export function clearUnpinnedClipboardEntries(
  entries: ClipboardHistoryEntry[]
): ClipboardHistoryEntry[] {
  return entries.filter((entry) => Boolean(entry.pinned));
}

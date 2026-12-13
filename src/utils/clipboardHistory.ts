import {
  ClipboardHistoryEntry,
  ClipboardHistorySettings,
} from '../types/sideflow';

export const MAX_CLIPBOARD_ENTRY_CHARS = 16_384;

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
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<ClipboardHistoryEntry>;
    if (
      typeof rec.id !== 'string' ||
      !rec.id ||
      typeof rec.text !== 'string' ||
      !rec.text.trim() ||
      rec.text.length > MAX_CLIPBOARD_ENTRY_CHARS ||
      typeof rec.capturedAt !== 'number' ||
      !Number.isFinite(rec.capturedAt)
    ) {
      continue;
    }
    if (isLikelySensitiveClipboardText(rec.text)) continue;
    if (seenText.has(rec.text)) continue;
    seenText.add(rec.text);
    valid.push({
      id: rec.id,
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

  const existing = retained.find((e) => e.text === rawText);
  const remaining = retained.filter((e) => e.text !== rawText);
  const updatedEntry: ClipboardHistoryEntry = existing
    ? { ...existing, capturedAt: nowMs }
    : {
        id: `clip-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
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

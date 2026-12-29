import {
  AdfBlockNode,
  AdfDecisionItemNode,
  AdfInlineNode,
  AdfLayoutColumnNode,
  AdfListItemNode,
  AdfMark,
  AdfPanelType,
  AdfStatusColor,
  AdfTableCellNode,
  AdfTableRowNode,
  AdfTaskItemNode,
} from '../types/sideflow';
import {
  createAdfLocalId,
  isLightHexColor,
  isSafeAdfMediaUrl,
  isSafeAdfUrl,
  isValidEpochMs,
  JIRA_STATUS_COLORS,
  markdownToAdf,
  normalizeAdfBlockNode,
  normalizeAdfMarks,
  normalizeInlineNodes,
  sanitizeHexColor,
} from './adf';
import { isWordSpelledCorrectly } from './spellcheck';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateChipLabel(timestampStr: string): string {
  const num = Number(timestampStr);
  if (!isValidEpochMs(num)) return timestampStr;
  try {
    return new Date(num).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return timestampStr;
  }
}

function formatSmartCardLabel(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const pathPart =
      parsed.pathname && parsed.pathname !== '/'
        ? parsed.pathname.slice(0, 28) + (parsed.pathname.length > 28 ? '…' : '')
        : '';
    return `${parsed.hostname.replace(/^www\./, '')}${pathPart}`;
  } catch {
    return rawUrl.slice(0, 36);
  }
}

export interface AdfInlineEditorHtmlOptions {
  spellCheckEnabled?: boolean;
  customDictionary?: Iterable<string>;
  ignoredWords?: Iterable<string>;
  lang?: string;
}

function escapeAndHighlightTextNode(
  rawText: string,
  baseOffset: number,
  options?: AdfInlineEditorHtmlOptions
): string {
  if (!options?.spellCheckEnabled || !rawText) {
    return escapeHtml(rawText);
  }
  const urlOrMentionRegex =
    /\b(?:https?:\/\/|mailto:|www\.)[^\s<>()]+|\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b|(?:^|\s)[#@][a-zA-Z0-9_.-]+/gi;
  const skipIntervals: Array<[number, number]> = [];
  let skipMatch: RegExpExecArray | null;
  while ((skipMatch = urlOrMentionRegex.exec(rawText)) !== null) {
    skipIntervals.push([
      skipMatch.index,
      skipMatch.index + skipMatch[0].length,
    ]);
  }

  const wordRegex = /\b[A-Za-z]+(?:['’][A-Za-z]+)*\b/g;
  let out = '';
  let lastIdx = 0;
  let m: RegExpExecArray | null;

  while ((m = wordRegex.exec(rawText)) !== null) {
    const word = m[0];
    const start = m.index;
    const end = start + word.length;
    const skipped = skipIntervals.some(([s, e]) => start < e && end > s);
    if (
      !skipped &&
      !isWordSpelledCorrectly(
        word,
        options.customDictionary,
        options.ignoredWords,
        options.lang
      )
    ) {
      out += escapeHtml(rawText.slice(lastIdx, start));
      const globalStart = baseOffset + start;
      const globalEnd = baseOffset + end;
      out += `<span data-spellcheck-error="true" data-misspelled-word="${escapeHtml(
        word
      )}" data-spellcheck-start="${globalStart}" data-spellcheck-end="${globalEnd}" class="sf-misspelled-word">${escapeHtml(
        word
      )}</span>`;
      lastIdx = end;
    }
  }

  out += escapeHtml(rawText.slice(lastIdx));
  return out;
}

/**
 * Renders canonical `AdfInlineNode[]` into rich HTML for a single block's
 * `contentEditable` surface, including interactive `contenteditable="false"`
 * Jira inline pills (`status`, `mention`, `date`, `emoji`, `inlineCard`).
 */
export function adfInlineToEditorHtml(
  nodes?: AdfInlineNode[],
  options?: AdfInlineEditorHtmlOptions
): string {
  if (!nodes || nodes.length === 0) return '';

  let runningOffset = 0;

  return nodes
    .map((node, index) => {
      const nodeBaseOffset = runningOffset;
      runningOffset += node.type === 'text' ? node.text.length : 1;

      switch (node.type) {
        case 'text': {
          const marks = node.marks || [];
          const hasCodeOrLink = marks.some(
            (mk) => mk.type === 'code' || mk.type === 'link'
          );
          let html = hasCodeOrLink
            ? escapeHtml(node.text)
            : escapeAndHighlightTextNode(node.text, nodeBaseOffset, options);
          for (const m of marks) {
            switch (m.type) {
              case 'code':
                html = `<code data-adf-mark="code" spellcheck="false" class="px-1.5 py-0.5 rounded bg-slate-800/95 border border-slate-700 text-amber-300 font-mono text-[0.88em]">${html}</code>`;
                break;
              case 'strong':
                html = `<strong data-adf-mark="strong" class="font-bold text-white">${html}</strong>`;
                break;
              case 'em':
                html = `<em data-adf-mark="em" class="italic text-indigo-100">${html}</em>`;
                break;
              case 'underline':
                html = `<u data-adf-mark="underline" class="underline decoration-indigo-300/80 underline-offset-2">${html}</u>`;
                break;
              case 'strike':
                html = `<del data-adf-mark="strike" class="line-through text-slate-400">${html}</del>`;
                break;
              case 'subsup':
                html =
                  m.attrs.type === 'sub'
                    ? `<sub data-adf-mark="sub" class="text-[0.75em]">${html}</sub>`
                    : `<sup data-adf-mark="sup" class="text-[0.75em]">${html}</sup>`;
                break;
              case 'textColor': {
                const safeHex = sanitizeHexColor(m.attrs.color);
                if (safeHex) {
                  html = `<span data-adf-text-color="${safeHex}" style="color: ${safeHex}">${html}</span>`;
                }
                break;
              }
              case 'backgroundColor': {
                const safeBg = sanitizeHexColor(m.attrs.color);
                if (safeBg) {
                  const hasExplicitTextColor = marks.some(
                    (mk) => mk.type === 'textColor'
                  );
                  const contrastFg = !hasExplicitTextColor
                    ? isLightHexColor(safeBg)
                      ? '; color: #0f172a'
                      : '; color: #f8fafc'
                    : '';
                  html = `<span data-adf-bg-color="${safeBg}" style="background-color: ${safeBg}${contrastFg}; border-radius: 3px; padding: 0 3px">${html}</span>`;
                }
                break;
              }
              case 'link':
                if (isSafeAdfUrl(m.attrs.href)) {
                  html = `<a data-adf-link="${escapeHtml(
                    m.attrs.href
                  )}" href="${escapeHtml(
                    m.attrs.href
                  )}" spellcheck="false" target="_blank" rel="noopener noreferrer" class="text-sky-400 underline decoration-sky-400/60 hover:text-sky-300 cursor-pointer">${html}</a>`;
                }
                break;
            }
          }
          return html;
        }

        case 'hardBreak':
          return '<br data-adf-hard-break="true" />';

        case 'status': {
          const palette =
            JIRA_STATUS_COLORS.find((c) => c.id === node.attrs.color) ||
            JIRA_STATUS_COLORS[0];
          return `<span contenteditable="false" spellcheck="false" role="button" tabindex="0" aria-label="Status: ${escapeHtml(
            node.attrs.text
          )} (${escapeHtml(
            node.attrs.color
          )})" data-testid="adf-status-lozenge" data-adf-inline-index="${index}" data-adf-inline-type="status" data-status-text="${escapeHtml(
            node.attrs.text
          )}" data-status-color="${escapeHtml(
            node.attrs.color
          )}" data-status-id="${escapeHtml(
            node.attrs.localId || ''
          )}" class="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded border text-[11px] font-bold uppercase tracking-wider leading-none cursor-pointer select-none align-baseline hover:brightness-125 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 transition ${
            palette.pillClass
          }">${escapeHtml(node.attrs.text)}</span>`;
        }

        case 'mention': {
          const display = node.attrs.text || `@${node.attrs.id}`;
          return `<span contenteditable="false" spellcheck="false" role="button" tabindex="0" aria-label="Mention ${escapeHtml(
            display
          )}" data-testid="adf-mention-pill" data-adf-inline-index="${index}" data-adf-inline-type="mention" data-mention-id="${escapeHtml(
            node.attrs.id
          )}" data-mention-text="${escapeHtml(
            display
          )}" class="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded-full bg-indigo-500/25 text-indigo-200 border border-indigo-400/40 text-[11px] font-medium leading-none cursor-pointer select-none align-baseline hover:bg-indigo-500/35 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 transition">${escapeHtml(
            display
          )}</span>`;
        }

        case 'date': {
          const label = formatDateChipLabel(node.attrs.timestamp);
          return `<span contenteditable="false" spellcheck="false" role="button" tabindex="0" aria-label="Date: ${escapeHtml(
            label
          )}" data-testid="adf-date-chip" data-adf-inline-index="${index}" data-adf-inline-type="date" data-date-timestamp="${escapeHtml(
            node.attrs.timestamp
          )}" class="inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded bg-slate-800/95 text-sky-200 border border-slate-700 text-[11px] font-medium leading-none cursor-pointer select-none align-baseline hover:border-sky-500/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 transition">📅 ${escapeHtml(
            label
          )}</span>`;
        }

        case 'emoji': {
          const glyph = node.attrs.text || '🙂';
          return `<span contenteditable="false" spellcheck="false" data-testid="adf-emoji-node" data-adf-inline-index="${index}" data-adf-inline-type="emoji" data-emoji-shortname="${escapeHtml(
            node.attrs.shortName
          )}" data-emoji-text="${escapeHtml(
            glyph
          )}" class="inline-block mx-0.5 select-none">${escapeHtml(
            glyph
          )}</span>`;
        }

        case 'inlineCard': {
          if (!isSafeAdfUrl(node.attrs.url)) {
            return escapeHtml(node.attrs.url || '');
          }
          const label = formatSmartCardLabel(node.attrs.url);
          return `<span contenteditable="false" spellcheck="false" role="button" tabindex="0" aria-label="Smart link: ${escapeHtml(
            label
          )}" data-testid="adf-inline-card" data-adf-inline-index="${index}" data-adf-inline-type="inlineCard" data-card-url="${escapeHtml(
            node.attrs.url
          )}" class="inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded-md bg-slate-900 text-sky-300 border border-sky-500/40 text-[11px] font-medium leading-none cursor-pointer select-none align-baseline hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 transition">🔗 ${escapeHtml(
            label
          )}</span>`;
        }
      }
    })
    .join('');
}

/**
 * Walks a block `contentEditable` container's DOM tree and converts all text,
 * mark tags, and atomic inline chips back into canonical `AdfInlineNode[]`.
 */
export function parseEditorDomToAdfInline(
  container: HTMLElement
): AdfInlineNode[] {
  const collected: AdfInlineNode[] = [];
  const childNodes = Array.from(container.childNodes);

  // Ignore single browser-inserted placeholder <br> when container has no other content
  if (
    childNodes.length === 1 &&
    childNodes[0].nodeType === Node.ELEMENT_NODE &&
    (childNodes[0] as HTMLElement).tagName === 'BR' &&
    !(childNodes[0] as HTMLElement).hasAttribute('data-adf-hard-break')
  ) {
    return [];
  }

  const MAX_DOM_WALK_DEPTH = 32;

  const walk = (node: ChildNode, marks: AdfMark[], depth = 0) => {
    if (depth >= MAX_DOM_WALK_DEPTH) return;
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent || '').replace(/\u200B/g, '');
      if (text.length > 0) {
        collected.push({
          type: 'text',
          text,
          marks: normalizeAdfMarks(marks),
        });
      }
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const inlineType = el.getAttribute('data-adf-inline-type');

    if (inlineType === 'status') {
      collected.push({
        type: 'status',
        attrs: {
          text: el.getAttribute('data-status-text') || 'STATUS',
          color:
            (el.getAttribute('data-status-color') as AdfStatusColor) ||
            'neutral',
          localId: el.getAttribute('data-status-id') || undefined,
        },
      });
      return;
    }

    if (inlineType === 'mention') {
      collected.push({
        type: 'mention',
        attrs: {
          id: el.getAttribute('data-mention-id') || 'user',
          text: el.getAttribute('data-mention-text') || '@user',
        },
      });
      return;
    }

    if (inlineType === 'date') {
      collected.push({
        type: 'date',
        attrs: {
          timestamp:
            el.getAttribute('data-date-timestamp') || String(Date.now()),
        },
      });
      return;
    }

    if (inlineType === 'emoji') {
      collected.push({
        type: 'emoji',
        attrs: {
          shortName: el.getAttribute('data-emoji-shortname') || ':smile:',
          text: el.getAttribute('data-emoji-text') || el.textContent || '🙂',
        },
      });
      return;
    }

    if (inlineType === 'inlineCard') {
      const url = el.getAttribute('data-card-url') || '';
      if (isSafeAdfUrl(url)) {
        collected.push({
          type: 'inlineCard',
          attrs: { url },
        });
      }
      return;
    }

    // Support Jira Cloud / adfToJiraHtml inline attributes when pasting external Jira HTML
    const jiraNodeType = el.getAttribute('data-node-type');
    if (jiraNodeType === 'status') {
      const rawText = (el.textContent || '')
        .trim()
        .replace(/^\[(.*)\]$/, '$1')
        .trim();
      const rawColor = (el.getAttribute('data-color') || 'neutral') as AdfStatusColor;
      const validColor = JIRA_STATUS_COLORS.some((c) => c.id === rawColor)
        ? rawColor
        : 'neutral';
      if (rawText) {
        collected.push({
          type: 'status',
          attrs: {
            text: rawText.slice(0, 32),
            color: validColor,
            localId: createAdfLocalId('status'),
          },
        });
      }
      return;
    }
    if (jiraNodeType === 'date') {
      const rawTs = el.getAttribute('data-timestamp') || '';
      const parsedMs = /^\d{10,14}$/.test(rawTs)
        ? Number(rawTs)
        : Date.parse(el.textContent || rawTs);
      const ts = Number.isFinite(parsedMs)
        ? String(parsedMs)
        : String(Date.now());
      collected.push({ type: 'date', attrs: { timestamp: ts } });
      return;
    }
    if (el.hasAttribute('data-mention-id')) {
      const mentionId = el.getAttribute('data-mention-id') || 'user';
      const mentionText = (el.textContent || `@${mentionId}`).trim();
      collected.push({
        type: 'mention',
        attrs: { id: mentionId, text: mentionText },
      });
      return;
    }
    if (el.hasAttribute('data-emoji-short-name')) {
      const shortName =
        el.getAttribute('data-emoji-short-name') || ':smile:';
      collected.push({
        type: 'emoji',
        attrs: {
          shortName,
          text: (el.textContent || '🙂').trim() || '🙂',
        },
      });
      return;
    }
    if (
      el.tagName.toUpperCase() === 'A' &&
      el.getAttribute('data-inline-card') === 'true'
    ) {
      const url = el.getAttribute('href') || '';
      if (isSafeAdfUrl(url)) {
        collected.push({ type: 'inlineCard', attrs: { url } });
      }
      return;
    }

    const tag = el.tagName.toUpperCase();
    if (
      tag === 'SCRIPT' ||
      tag === 'STYLE' ||
      tag === 'NOSCRIPT' ||
      tag === 'TEMPLATE' ||
      tag === 'IFRAME' ||
      tag === 'OBJECT'
    ) {
      return;
    }
    if (tag === 'BR') {
      collected.push({ type: 'hardBreak' });
      return;
    }

    const isBlockWrapper =
      tag === 'DIV' ||
      tag === 'P' ||
      tag === 'LI' ||
      tag === 'BLOCKQUOTE' ||
      tag === 'PRE' ||
      /^H[1-6]$/.test(tag);
    if (
      isBlockWrapper &&
      collected.length > 0 &&
      collected[collected.length - 1].type !== 'hardBreak'
    ) {
      collected.push({ type: 'hardBreak' });
    }

    const nextMarks: AdfMark[] = [...marks];
    if (tag === 'STRONG' || tag === 'B') {
      nextMarks.push({ type: 'strong' });
    } else if (tag === 'EM' || tag === 'I') {
      nextMarks.push({ type: 'em' });
    } else if (tag === 'U') {
      nextMarks.push({ type: 'underline' });
    } else if (tag === 'DEL' || tag === 'S' || tag === 'STRIKE') {
      nextMarks.push({ type: 'strike' });
    } else if (tag === 'CODE') {
      nextMarks.push({ type: 'code' });
    } else if (tag === 'SUB') {
      nextMarks.push({ type: 'subsup', attrs: { type: 'sub' } });
    } else if (tag === 'SUP') {
      nextMarks.push({ type: 'subsup', attrs: { type: 'sup' } });
    } else if (tag === 'A') {
      const href = el.getAttribute('data-adf-link') || el.getAttribute('href');
      if (href && isSafeAdfUrl(href)) {
        nextMarks.push({ type: 'link', attrs: { href } });
      }
    }

    const textColor =
      el.getAttribute('data-adf-text-color') ||
      el.getAttribute('data-text-custom-color');
    if (textColor && sanitizeHexColor(textColor)) {
      nextMarks.push({ type: 'textColor', attrs: { color: textColor } });
    }

    const bgColor =
      el.getAttribute('data-adf-bg-color') ||
      el.getAttribute('data-background-custom-color');
    if (bgColor && sanitizeHexColor(bgColor)) {
      nextMarks.push({ type: 'backgroundColor', attrs: { color: bgColor } });
    }

    for (const child of Array.from(el.childNodes)) {
      walk(child, nextMarks, depth + 1);
    }
  };

  for (const child of childNodes) {
    walk(child, [], 0);
  }

  return normalizeInlineNodes(collected);
}

const MAX_CLIPBOARD_CHARS = 1_048_576;

/**
 * Safely parses clipboard `text/html` (via an inert detached `DOMParser`) or
 * `text/plain` into sanitized `AdfInlineNode[]` without injecting foreign DOM
 * into the live editor surface.
 */
export function parseClipboardToAdfInline(
  htmlData: string,
  plainText: string
): AdfInlineNode[] {
  const safeHtml =
    htmlData && htmlData.length > MAX_CLIPBOARD_CHARS
      ? htmlData.slice(0, MAX_CLIPBOARD_CHARS)
      : htmlData;
  const safePlain =
    plainText && plainText.length > MAX_CLIPBOARD_CHARS
      ? plainText.slice(0, MAX_CLIPBOARD_CHARS)
      : plainText;

  if (safeHtml && safeHtml.trim() && typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(safeHtml, 'text/html');
      if (doc && doc.body) {
        const parsed = parseEditorDomToAdfInline(doc.body);
        if (parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // Fall back to plainText below
    }
  }
  if (!safePlain) return [];
  const lines = safePlain.replace(/\r\n/g, '\n').split('\n');
  const out: AdfInlineNode[] = [];
  lines.forEach((line, idx) => {
    if (idx > 0) {
      out.push({ type: 'hardBreak' });
    }
    if (line.length > 0) {
      out.push({ type: 'text', text: line });
    }
  });
  return normalizeInlineNodes(out);
}

const SKIPPED_PASTE_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'IFRAME',
  'OBJECT',
  'SVG',
  'META',
  'LINK',
]);

const BLOCK_LEVEL_TAGS = new Set([
  'P',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'UL',
  'OL',
  'BLOCKQUOTE',
  'PRE',
  'HR',
  'TABLE',
  'DIV',
  'SECTION',
  'ARTICLE',
  'MAIN',
  'HEADER',
  'FOOTER',
  'ASIDE',
  'FIGURE',
  'FIGCAPTION',
]);

function isHtmlBlockElement(el: HTMLElement): boolean {
  const tag = el.tagName.toUpperCase();
  if (BLOCK_LEVEL_TAGS.has(tag)) return true;
  if (
    el.hasAttribute('data-panel-type') ||
    el.hasAttribute('data-layout-section') ||
    el.getAttribute('data-node-type') === 'expand' ||
    el.getAttribute('data-node-type') === 'nestedExpand'
  ) {
    return true;
  }
  return false;
}

function normalizeColorValue(raw?: string | null): string | null {
  if (!raw) return null;
  const hex = sanitizeHexColor(raw);
  if (hex) return hex;
  const rgbMatch = raw.match(
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i
  );
  if (!rgbMatch) return null;
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${toHex(Number(rgbMatch[1]))}${toHex(Number(rgbMatch[2]))}${toHex(
    Number(rgbMatch[3])
  )}`;
}

function parseListItemElement(
  li: HTMLElement,
  depth: number
): AdfListItemNode {
  const inlineHolder = document.createElement('div');
  const nestedLists: Array<
    Extract<AdfBlockNode, { type: 'bulletList' | 'orderedList' }>
  > = [];

  for (const child of Array.from(li.childNodes)) {
    if (child.nodeType === Node.ELEMENT_NODE) {
      const childEl = child as HTMLElement;
      const tag = childEl.tagName.toUpperCase();
      if (tag === 'UL' || tag === 'OL') {
        const subBlocks = parseHtmlElementToAdfBlocks(childEl, depth + 1);
        for (const sb of subBlocks) {
          if (sb.type === 'bulletList' || sb.type === 'orderedList') {
            nestedLists.push(sb);
          }
        }
        continue;
      }
    }
    inlineHolder.appendChild(child.cloneNode(true));
  }

  const inlineNodes = parseEditorDomToAdfInline(inlineHolder);
  const content: AdfListItemNode['content'] = [
    { type: 'paragraph', content: inlineNodes },
    ...nestedLists,
  ];
  return { type: 'listItem', content };
}

function parseHtmlElementToAdfBlocks(
  el: HTMLElement,
  depth = 0
): AdfBlockNode[] {
  if (depth > 16) return [];
  const tag = el.tagName.toUpperCase();
  if (SKIPPED_PASTE_TAGS.has(tag)) return [];

  // Jira Panel
  if (el.hasAttribute('data-panel-type')) {
    const rawType = el.getAttribute('data-panel-type') || 'info';
    const validPanelTypes = new Set<AdfPanelType>([
      'info',
      'note',
      'warning',
      'success',
      'error',
      'custom',
    ]);
    const panelType: AdfPanelType = validPanelTypes.has(rawType as AdfPanelType)
      ? (rawType as AdfPanelType)
      : 'info';
    const inner = parseHtmlChildrenToAdfBlocks(el, depth + 1).filter(
      (b) => b.type !== 'panel' && b.type !== 'layoutSection'
    );
    return [
      {
        type: 'panel',
        attrs: { panelType },
        content: inner.length > 0 ? inner : [{ type: 'paragraph', content: [] }],
      },
    ];
  }

  // Jira Layout Section
  if (el.getAttribute('data-layout-section') === 'true') {
    const colEls = Array.from(el.children).filter(
      (c) => (c as HTMLElement).getAttribute('data-layout-column') === 'true'
    ) as HTMLElement[];
    if (colEls.length >= 2) {
      const cols: AdfLayoutColumnNode[] = colEls.map((colEl) => {
        const rawWidth = Number(colEl.getAttribute('data-column-width'));
        const inner = parseHtmlChildrenToAdfBlocks(colEl, depth + 1).filter(
          (b) => b.type !== 'layoutSection'
        );
        return {
          type: 'layoutColumn',
          attrs: {
            width:
              Number.isFinite(rawWidth) && rawWidth > 0
                ? rawWidth
                : Math.round((100 / colEls.length) * 100) / 100,
          },
          content:
            inner.length > 0 ? inner : [{ type: 'paragraph', content: [] }],
        };
      });
      return [{ type: 'layoutSection', content: cols }];
    }
  }

  // Jira Expand
  const nodeTypeAttr = el.getAttribute('data-node-type');
  if (nodeTypeAttr === 'expand' || nodeTypeAttr === 'nestedExpand') {
    const title = el.getAttribute('data-title') || '';
    const inner = parseHtmlChildrenToAdfBlocks(el, depth + 1);
    return [
      {
        type: nodeTypeAttr,
        attrs: { title },
        content: inner.length > 0 ? inner : [{ type: 'paragraph', content: [] }],
      },
    ];
  }

  if (tag === 'HR') {
    return [{ type: 'rule' }];
  }

  if (/^H[1-6]$/.test(tag)) {
    const level = Number(tag[1]) as 1 | 2 | 3 | 4 | 5 | 6;
    return [
      {
        type: 'heading',
        attrs: { level },
        content: parseEditorDomToAdfInline(el),
      },
    ];
  }

  if (tag === 'P') {
    const imgs = Array.from(el.querySelectorAll('img'));
    const inline = parseEditorDomToAdfInline(el);
    if (imgs.length === 1 && inline.length === 0) {
      const src = imgs[0].getAttribute('src') || '';
      if (isSafeAdfMediaUrl(src)) {
        return [
          {
            type: 'mediaSingle',
            attrs: { layout: 'center' },
            content: [
              {
                type: 'media',
                attrs: {
                  type: 'external',
                  url: src,
                  alt: imgs[0].getAttribute('alt') || 'Image',
                },
              },
            ],
          },
        ];
      }
    }
    return [{ type: 'paragraph', content: inline }];
  }

  if (tag === 'PRE') {
    const codeEl = el.querySelector('code');
    const langClass = codeEl?.className.match(/language-([a-zA-Z0-9_+#.-]+)/i);
    const language =
      el.getAttribute('data-language') ||
      codeEl?.getAttribute('data-language') ||
      langClass?.[1] ||
      undefined;
    const rawCode = (codeEl ? codeEl.textContent : el.textContent) || '';
    return [
      {
        type: 'codeBlock',
        ...(language ? { attrs: { language: language.toLowerCase() } } : {}),
        content: rawCode.length > 0 ? [{ type: 'text', text: rawCode }] : [],
      },
    ];
  }

  if (tag === 'BLOCKQUOTE') {
    const inner = parseHtmlChildrenToAdfBlocks(el, depth + 1);
    return [
      {
        type: 'blockquote',
        content: inner.length > 0 ? inner : [{ type: 'paragraph', content: [] }],
      },
    ];
  }

  if (tag === 'UL' || tag === 'OL') {
    const liEls = Array.from(el.children).filter(
      (c) => c.tagName.toUpperCase() === 'LI'
    ) as HTMLElement[];

    if (
      tag === 'UL' &&
      (nodeTypeAttr === 'actionList' ||
        liEls.some((li) => Boolean(li.querySelector('input[type="checkbox"]'))))
    ) {
      const items: AdfTaskItemNode[] = liEls.map((li) => {
        const cb = li.querySelector('input[type="checkbox"]') as
          | HTMLInputElement
          | null;
        const stateAttr = li.getAttribute('data-task-state');
        const isDone =
          stateAttr === 'DONE' || Boolean(cb && cb.checked);
        return {
          type: 'taskItem',
          attrs: {
            localId:
              li.getAttribute('data-task-local-id') || createAdfLocalId('task'),
            state: isDone ? 'DONE' : 'TODO',
          },
          content: parseEditorDomToAdfInline(li),
        };
      });
      if (items.length > 0) {
        return [
          {
            type: 'taskList',
            attrs: { localId: createAdfLocalId('tasklist') },
            content: items,
          },
        ];
      }
    }

    if (tag === 'UL' && nodeTypeAttr === 'decisionList') {
      const items: AdfDecisionItemNode[] = liEls.map((li) => {
        const stateAttr = li.getAttribute('data-decision-state');
        const rawInline = parseEditorDomToAdfInline(li);
        if (
          rawInline.length > 0 &&
          rawInline[0].type === 'text' &&
          rawInline[0].text.startsWith('<> ')
        ) {
          rawInline[0] = {
            ...rawInline[0],
            text: rawInline[0].text.slice(3),
          };
        }
        return {
          type: 'decisionItem',
          attrs: {
            localId:
              li.getAttribute('data-decision-local-id') ||
              createAdfLocalId('dec'),
            state: stateAttr === 'UNDECIDED' ? 'UNDECIDED' : 'DECIDED',
          },
          content: normalizeInlineNodes(rawInline),
        };
      });
      if (items.length > 0) {
        return [
          {
            type: 'decisionList',
            attrs: { localId: createAdfLocalId('declist') },
            content: items,
          },
        ];
      }
    }

    const listItems = liEls.map((li) => parseListItemElement(li, depth));
    if (listItems.length === 0) return [];
    if (tag === 'OL') {
      const rawStart = Number(el.getAttribute('start'));
      return [
        {
          type: 'orderedList',
          ...(Number.isInteger(rawStart) && rawStart > 1
            ? { attrs: { order: rawStart } }
            : {}),
          content: listItems,
        },
      ];
    }
    return [{ type: 'bulletList', content: listItems }];
  }

  if (tag === 'TABLE') {
    const trEls = Array.from(el.querySelectorAll('tr')).filter(
      (tr) => tr.closest('table') === el
    );
    const rows: AdfTableRowNode[] = [];
    for (const tr of trEls) {
      const cellEls = Array.from(tr.children).filter((c) => {
        const t = c.tagName.toUpperCase();
        return t === 'TH' || t === 'TD';
      }) as HTMLElement[];
      if (cellEls.length === 0) continue;
      const cells: AdfTableCellNode[] = cellEls.map((cellEl) => {
        const isHeader = cellEl.tagName.toUpperCase() === 'TH';
        const inner = parseHtmlChildrenToAdfBlocks(cellEl, depth + 1).map((b) =>
          b.type === 'expand' ? { ...b, type: 'nestedExpand' as const } : b
        );
        const bg =
          normalizeColorValue(cellEl.getAttribute('data-cell-background')) ||
          normalizeColorValue(cellEl.style?.backgroundColor);
        const cell: AdfTableCellNode = {
          type: isHeader ? 'tableHeader' : 'tableCell',
          content:
            inner.length > 0 ? inner : [{ type: 'paragraph', content: [] }],
        };
        if (bg) {
          cell.attrs = { background: bg };
        }
        return cell;
      });
      rows.push({ type: 'tableRow', content: cells });
    }
    if (rows.length > 0) {
      return [
        {
          type: 'table',
          attrs: {
            isNumberColumnEnabled:
              el.getAttribute('data-number-column') === 'true',
            layout: 'default',
          },
          content: rows,
        },
      ];
    }
    return [];
  }

  if (tag === 'IMG') {
    const src = el.getAttribute('src') || '';
    if (isSafeAdfMediaUrl(src)) {
      return [
        {
          type: 'mediaSingle',
          attrs: { layout: 'center' },
          content: [
            {
              type: 'media',
              attrs: {
                type: 'external',
                url: src,
                alt: el.getAttribute('alt') || 'Image',
              },
            },
          ],
        },
      ];
    }
    return [];
  }

  return parseHtmlChildrenToAdfBlocks(el, depth + 1);
}

function parseHtmlChildrenToAdfBlocks(
  container: HTMLElement,
  depth = 0
): AdfBlockNode[] {
  if (depth > 16) return [];
  const blocks: AdfBlockNode[] = [];
  let inlineBuffer = document.createElement('div');

  const flushInline = () => {
    if (inlineBuffer.childNodes.length === 0) return;
    const inline = parseEditorDomToAdfInline(inlineBuffer);
    inlineBuffer = document.createElement('div');
    if (inline.length > 0) {
      blocks.push({ type: 'paragraph', content: inline });
    }
  };

  for (const child of Array.from(container.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      if ((child.textContent || '').replace(/\u200B/g, '').trim() !== '' || inlineBuffer.childNodes.length > 0) {
        inlineBuffer.appendChild(child.cloneNode(true));
      }
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const childEl = child as HTMLElement;
    const tag = childEl.tagName.toUpperCase();
    if (SKIPPED_PASTE_TAGS.has(tag)) continue;

    if (isHtmlBlockElement(childEl)) {
      flushInline();
      blocks.push(...parseHtmlElementToAdfBlocks(childEl, depth + 1));
    } else {
      inlineBuffer.appendChild(childEl.cloneNode(true));
    }
  }
  flushInline();
  return blocks;
}

function hasMultiBlockOrMarkdownStructure(plain: string): boolean {
  if (/\n\s*\n/.test(plain)) return true;
  const blockPattern =
    /^(?:#{1,6}\s+\S|\s*(?:[-*•]|\d+\.)\s+\S|\s*(?:[-*•]\s+)?\[[ xX]?\]\s+|\s*>\s?\S|\s*`{3,}|\s*(?:[-*_]){3,}\s*$|\s*(?:[-*]\s+)?<>\s+\S|\s*<details>\s*$)/m;
  if (blockPattern.test(plain)) return true;
  const lines = plain.split('\n');
  for (let i = 0; i < lines.length - 1; i++) {
    if (
      lines[i].includes('|') &&
      /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(lines[i + 1])
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Safely parses clipboard `text/html` (via an inert detached `DOMParser`) or
 * multi-block Markdown `text/plain` into sanitized `AdfBlockNode[]` so multi-block
 * pastes reconstruct headings, paragraphs, lists, tasks, code blocks, panels,
 * tables, and blockquotes cleanly inside the Jira ADF editor.
 */
export function parseClipboardToAdfBlocks(
  htmlData: string,
  plainText: string
): AdfBlockNode[] {
  const safeHtml =
    htmlData && htmlData.length > MAX_CLIPBOARD_CHARS
      ? htmlData.slice(0, MAX_CLIPBOARD_CHARS)
      : htmlData;
  const safePlain =
    plainText && plainText.length > MAX_CLIPBOARD_CHARS
      ? plainText.slice(0, MAX_CLIPBOARD_CHARS)
      : plainText;

  if (safeHtml && safeHtml.trim() && typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(safeHtml, 'text/html');
      if (doc && doc.body) {
        const rawBlocks = parseHtmlChildrenToAdfBlocks(doc.body, 0);
        const normalized = rawBlocks
          .map((b) => normalizeAdfBlockNode(b))
          .filter((b): b is AdfBlockNode => b !== null);
        const nonEmpty =
          normalized.length > 1
            ? normalized.filter(
                (b) =>
                  b.type !== 'paragraph' ||
                  (Array.isArray(b.content) && b.content.length > 0)
              )
            : normalized;
        if (nonEmpty.length > 0) {
          return nonEmpty;
        }
      }
    } catch {
      // Fall back to plainText below
    }
  }

  if (!safePlain || !safePlain.trim()) return [];
  const normalizedPlain = safePlain.replace(/\r\n/g, '\n');

  if (hasMultiBlockOrMarkdownStructure(normalizedPlain)) {
    const mdDoc = markdownToAdf(normalizedPlain);
    const normalized = mdDoc.content
      .map((b) => normalizeAdfBlockNode(b))
      .filter((b): b is AdfBlockNode => b !== null);
    if (normalized.length > 0) {
      return normalized;
    }
  }

  const inline = parseClipboardToAdfInline('', safePlain);
  if (inline.length === 0) return [];
  return [{ type: 'paragraph', content: inline }];
}

function getSubtreeInlineLength(node: Node): number {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent || '').replace(/\u200B/g, '').length;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return 0;
  const el = node as HTMLElement;
  if (el.hasAttribute('data-adf-inline-type')) return 1;
  if (el.tagName === 'BR') {
    return el.hasAttribute('data-adf-hard-break') ? 1 : 0;
  }
  let sum = 0;
  for (const ch of Array.from(el.childNodes)) {
    sum += getSubtreeInlineLength(ch);
  }
  return sum;
}

function resolveBoundaryOffset(
  root: HTMLElement,
  targetContainer: Node,
  targetOffset: number
): number {
  let offset = 0;
  let found = false;

  const walk = (current: Node) => {
    if (found) return;
    if (current === targetContainer) {
      if (current.nodeType === Node.TEXT_NODE) {
        const slice = (current.textContent || '')
          .slice(0, targetOffset)
          .replace(/\u200B/g, '');
        offset += slice.length;
      } else {
        const children = Array.from(current.childNodes);
        for (let i = 0; i < Math.min(targetOffset, children.length); i++) {
          offset += getSubtreeInlineLength(children[i]);
        }
      }
      found = true;
      return;
    }

    if (current.nodeType === Node.TEXT_NODE) {
      offset += (current.textContent || '').replace(/\u200B/g, '').length;
      return;
    }

    if (current.nodeType === Node.ELEMENT_NODE) {
      const el = current as HTMLElement;
      if (el.hasAttribute('data-adf-inline-type')) {
        if (el.contains(targetContainer)) {
          found = true;
          return;
        }
        offset += 1;
        return;
      }
      if (el.tagName === 'BR') {
        if (el.hasAttribute('data-adf-hard-break')) offset += 1;
        return;
      }
      for (const ch of Array.from(el.childNodes)) {
        walk(ch);
        if (found) return;
      }
    }
  };

  walk(root);
  return offset;
}

export function getInlineSelectionOffsets(
  container: HTMLElement
): { start: number; end: number } | null {
  if (typeof window === 'undefined' || !window.getSelection) return null;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (
    !container.contains(range.startContainer) ||
    !container.contains(range.endContainer)
  ) {
    return null;
  }
  const start = resolveBoundaryOffset(
    container,
    range.startContainer,
    range.startOffset
  );
  const end = resolveBoundaryOffset(
    container,
    range.endContainer,
    range.endOffset
  );
  return {
    start: Math.min(start, end),
    end: Math.max(start, end),
  };
}

function locateDomBoundaryAtOffset(
  root: HTMLElement,
  targetOffset: number
): { node: Node; offset: number } {
  let remaining = Math.max(0, targetOffset);

  const search = (current: Node): { node: Node; offset: number } | null => {
    if (current.nodeType === Node.TEXT_NODE) {
      const rawText = current.textContent || '';
      const cleanLen = rawText.replace(/\u200B/g, '').length;
      if (remaining <= cleanLen) {
        let visibleSeen = 0;
        let rawOffset = 0;
        while (rawOffset < rawText.length && visibleSeen < remaining) {
          if (rawText[rawOffset] !== '\u200B') {
            visibleSeen += 1;
          }
          rawOffset += 1;
        }
        return { node: current, offset: rawOffset };
      }
      remaining -= cleanLen;
      return null;
    }

    if (current.nodeType !== Node.ELEMENT_NODE) return null;
    const el = current as HTMLElement;

    if (
      el.hasAttribute('data-adf-inline-type') ||
      (el.tagName === 'BR' && el.hasAttribute('data-adf-hard-break'))
    ) {
      const parent = el.parentNode || root;
      const idx = Array.from(parent.childNodes).indexOf(el);
      if (remaining === 0) {
        return { node: parent, offset: idx };
      }
      remaining -= 1;
      if (remaining === 0) {
        return { node: parent, offset: idx + 1 };
      }
      return null;
    }

    for (const child of Array.from(el.childNodes)) {
      const hit = search(child);
      if (hit) return hit;
    }
    return null;
  };

  const match = search(root);
  if (match) return match;
  return { node: root, offset: root.childNodes.length };
}

export function setInlineSelectionOffsets(
  container: HTMLElement,
  start: number,
  end: number = start
): void {
  if (typeof window === 'undefined' || !window.getSelection) return;
  try {
    const sel = window.getSelection();
    if (!sel) return;
    const startPos = locateDomBoundaryAtOffset(container, start);
    const endPos =
      end === start ? startPos : locateDomBoundaryAtOffset(container, end);
    const range = document.createRange();
    range.setStart(startPos.node, startPos.offset);
    range.setEnd(endPos.node, endPos.offset);
    sel.removeAllRanges();
    sel.addRange(range);
  } catch {
    // Graceful no-op in non-DOM/test environments
  }
}

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Share2,
  X,
  Copy,
  ExternalLink,
  RefreshCw,
  Download,
  Eye,
  AlertTriangle,
} from 'lucide-react';
import { FlowchartState, NotifyFn } from '../../types/sideflow';
import {
  computeDagLayout,
  generateMermaidCode,
  hasSideflowLayoutMetadata,
  MermaidParseWarning,
  parseMermaidCodeWithWarnings,
  renderCachedMermaidPreview,
} from '../../utils/mermaid';
import { executeAppCommand } from '../../utils/fileMeta';
import { Modal } from '../Modal';

interface LucidModalProps {
  isOpen: boolean;
  flowData: FlowchartState;
  onClose: () => void;
  onUpdateFlowData?: (newFlow: FlowchartState) => void;
  onNotify: NotifyFn;
}

export const LucidModal: React.FC<LucidModalProps> = ({
  isOpen,
  flowData,
  onClose,
  onUpdateFlowData,
  onNotify,
}) => {
  const [initialMermaidText, setInitialMermaidText] = useState('');
  const [mermaidText, setMermaidText] = useState('');
  const [lucidUrl, setLucidUrl] = useState('https://lucid.app/documents');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [stripLayoutMetadata, setStripLayoutMetadata] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [showDirtyWarning, setShowDirtyWarning] = useState(false);
  const keepEditingBtnRef = useRef<HTMLButtonElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      const generated = generateMermaidCode(flowData);
      setInitialMermaidText(generated);
      setMermaidText(generated);
      setParseError(null);
      setUrlError(null);
      setShowDirtyWarning(false);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, flowData]);

  useEffect(() => {
    if (!showDirtyWarning) return;
    const rafId = window.requestAnimationFrame(() => {
      keepEditingBtnRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [showDirtyWarning]);

  const isDirty = isOpen && mermaidText !== initialMermaidText;

  const parseWarnings: MermaidParseWarning[] = useMemo(() => {
    if (!mermaidText.trim()) return [];
    return parseMermaidCodeWithWarnings(mermaidText, flowData.nodes).warnings;
  }, [mermaidText, flowData.nodes]);

  const livePreview = useMemo(
    () => renderCachedMermaidPreview(mermaidText),
    [mermaidText]
  );

  const requestClose = () => {
    if (isDirty) {
      setShowDirtyWarning(true);
      return;
    }
    setShowDirtyWarning(false);
    onClose();
  };

  const handleEscapeIntercept = () => {
    if (isDirty) {
      setShowDirtyWarning(true);
      return true;
    }
    return false;
  };

  const getExportMermaidText = () => {
    if (!stripLayoutMetadata) return mermaidText;
    return mermaidText
      .replace(/^\s*%%\s*@sideflow-layout\s+\{.+\}\s*(?:\r?\n|$)/gm, '')
      .trimEnd();
  };

  const handleDownloadMermaid = () => {
    try {
      const blob = new Blob([getExportMermaidText()], {
        type: 'text/plain;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'sideflow-diagram.mmd';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      onNotify(
        'Downloaded Mermaid File (.mmd)',
        'download',
        'sideflow-diagram.mmd saved',
        { variant: 'success' }
      );
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to save sideflow-diagram.mmd';
      onNotify('Download Failed', 'zap', msg, { variant: 'error' });
    }
  };

  const handleCopyMermaid = async () => {
    const textToCopy = getExportMermaidText();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(textToCopy);
      } else if (typeof document.execCommand === 'function') {
        const textarea = document.getElementById(
          'lucid-mermaid-output'
        ) as HTMLTextAreaElement | null;
        if (textarea && stripLayoutMetadata) {
          const prevVal = textarea.value;
          textarea.value = textToCopy;
          textarea.select();
          const copied = document.execCommand('copy');
          textarea.value = prevVal;
          if (!copied) {
            throw new Error('Clipboard access unavailable in this environment');
          }
        } else {
          textarea?.select();
          const copied = document.execCommand('copy');
          if (!copied) {
            throw new Error('Clipboard access unavailable in this environment');
          }
        }
      } else {
        throw new Error('Clipboard access unavailable in this environment');
      }
      onNotify(
        'Copied Mermaid Syntax for Lucidchart',
        'check',
        stripLayoutMetadata
          ? 'Clean Mermaid (layout metadata stripped) ready to paste'
          : 'Ready to paste into Lucidchart',
        { variant: 'success' }
      );
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Could not copy Mermaid code to clipboard';
      onNotify('Clipboard Copy Failed', 'zap', msg, { variant: 'error' });
    }
  };

  const handleApplyToCanvas = () => {
    const { state: parsed } = parseMermaidCodeWithWarnings(
      mermaidText,
      flowData.nodes
    );
    if (!parsed) {
      setParseError(
        'Could not parse Mermaid code. Include at least one node (e.g., n1["Step"]) or connection (n1 --> n2).'
      );
      onNotify(
        'Invalid Mermaid Syntax',
        'zap',
        'Check node or arrow syntax and try again',
        { variant: 'error' }
      );
      return;
    }

    const nextFlow: FlowchartState = {
      ...parsed,
      nodes: hasSideflowLayoutMetadata(mermaidText)
        ? parsed.nodes
        : computeDagLayout(parsed),
    };

    setParseError(null);
    setShowDirtyWarning(false);
    if (onUpdateFlowData) {
      onUpdateFlowData(nextFlow);
      onNotify(
        'Synced Mermaid Code to Canvas',
        'check',
        `${nextFlow.nodes.length} nodes • ${nextFlow.edges.length} connections`,
        { variant: 'success' }
      );
      onClose();
    }
  };

  const isValidLucidHttpUrl = (raw: string): boolean => {
    try {
      const parsed = new URL(raw);
      return (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        Boolean(parsed.hostname)
      );
    } catch {
      return false;
    }
  };

  const handleOpenLucidchart = async () => {
    const url = lucidUrl.trim() || 'https://lucid.app/documents';
    if (!isValidLucidHttpUrl(url)) {
      const msg = 'Enter a valid https:// or http:// Lucidchart URL.';
      setUrlError(msg);
      onNotify('Invalid Lucidchart URL', 'zap', msg, { variant: 'error' });
      return;
    }
    setUrlError(null);
    onNotify('Opening Lucidchart...', 'share-2', url);
    const res = await executeAppCommand(url);
    if (res && !res.success && res.error) {
      onNotify('Unable to Open Lucidchart', 'zap', res.error, {
        variant: 'error',
      });
    }
  };

  const describedByIds: string[] = [];
  if (parseError) describedByIds.push('lucid-mermaid-error');
  if (parseWarnings.length > 0) describedByIds.push('lucid-parse-warnings');

  return (
    <Modal
      id="modal-lucid"
      isOpen={isOpen}
      onClose={requestClose}
      onEscapeIntercept={handleEscapeIntercept}
      ariaLabel="Lucidchart Integration Hub"
      maxWidthClass="max-w-lg"
      panelClassName="border-slate-700 space-y-4"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400">
            <Share2 className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white">
              Lucidchart Integration Hub
            </h3>
            <p className="text-[11px] text-slate-400">
              Import your on-the-fly diagram directly into Lucidchart or sync
              Mermaid code
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Close Lucidchart modal"
          onClick={requestClose}
          className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {showDirtyWarning && (
        <div
          data-testid="lucid-dirty-warning"
          role="alert"
          className="rounded-xl bg-amber-950/70 border border-amber-500/50 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100"
        >
          <span className="flex items-center gap-1.5 font-medium">
            <AlertTriangle
              className="w-4 h-4 text-amber-400 shrink-0"
              aria-hidden="true"
            />
            <span>You have unapplied Mermaid edits. Discard changes?</span>
          </span>
          <div className="flex items-center gap-2">
            <button
              ref={keepEditingBtnRef}
              type="button"
              onClick={() => setShowDirtyWarning(false)}
              className="min-h-[26px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-500/80 text-xs text-slate-100 transition"
            >
              Keep Editing
            </button>
            <button
              type="button"
              onClick={() => {
                setShowDirtyWarning(false);
                onClose();
              }}
              className="min-h-[26px] px-2.5 py-1 rounded-lg bg-rose-700 hover:bg-rose-600 text-xs font-semibold text-white transition"
            >
              Discard Changes
            </button>
          </div>
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <label
            htmlFor="lucid-mermaid-output"
            className="text-xs font-medium text-slate-300"
          >
            Mermaid.js Code (Paste into Lucidchart: Insert → Mermaid)
          </label>
          <div className="flex items-center gap-2">
            {onUpdateFlowData && (
              <button
                type="button"
                onClick={handleApplyToCanvas}
                className="px-2 py-1 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-500/30 text-xs text-emerald-300 hover:text-emerald-200 flex items-center gap-1 transition"
                title="Parse edited Mermaid code back onto the canvas"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" /> Sync to
                Canvas
              </button>
            )}
            <button
              type="button"
              data-testid="lucid-download-mmd-btn"
              onClick={handleDownloadMermaid}
              title="Download diagram as a standalone .mmd Mermaid file"
              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 hover:text-white flex items-center gap-1 transition"
            >
              <Download className="w-3 h-3" aria-hidden="true" /> .mmd
            </button>
            <button
              type="button"
              onClick={handleCopyMermaid}
              className="px-2 py-1 rounded-lg bg-indigo-950/60 hover:bg-indigo-900/60 border border-indigo-500/30 text-xs text-indigo-300 hover:text-indigo-200 flex items-center gap-1 transition"
            >
              <Copy className="w-3 h-3" aria-hidden="true" /> Copy Code
            </button>
          </div>
        </div>
        <textarea
          id="lucid-mermaid-output"
          aria-invalid={Boolean(parseError)}
          aria-describedby={
            describedByIds.length > 0 ? describedByIds.join(' ') : undefined
          }
          value={mermaidText}
          onChange={(e) => {
            setMermaidText(e.target.value);
            if (parseError) setParseError(null);
            if (showDirtyWarning) setShowDirtyWarning(false);
          }}
          className="w-full h-36 bg-slate-950 border border-slate-500/80 rounded-xl p-3 font-mono text-xs text-emerald-300 focus:outline-none focus:border-indigo-500 select-text"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              data-testid="lucid-strip-metadata-checkbox"
              checked={stripLayoutMetadata}
              onChange={(e) => setStripLayoutMetadata(e.target.checked)}
              className="rounded border-slate-500/80 bg-slate-900 text-indigo-500 focus:ring-indigo-500"
            />
            <span>Strip SideFlow layout metadata</span>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-400 font-mono">
          <span>{`Shapes: ["Box"] {"Dec"} (["Term"]) [("DB")] [["Sub"]] [/"IO"/] (("Circ")) {{"Hex"}} >"Flag"] [\\"Man"/] [/"Trap"\\] @{shape:doc} @{shape:delay} @{shape:note}`}</span>
          <span>•</span>
          <span>{`Links: --> -.-> ==> <--> --- --o --x`}</span>
          <span>•</span>
          <span>Dirs: TD LR BT RL</span>
        </div>
        {parseError && (
          <p
            id="lucid-mermaid-error"
            role="alert"
            className="text-[11px] text-rose-300 bg-rose-950/50 border border-rose-500/40 rounded-lg px-2.5 py-1.5"
          >
            {parseError}
          </p>
        )}

        {parseWarnings.length > 0 && (
          <div
            id="lucid-parse-warnings"
            data-testid="lucid-parse-warnings"
            role="status"
            className="text-[11px] text-amber-200 bg-amber-950/45 border border-amber-500/40 rounded-lg px-2.5 py-1.5 space-y-0.5"
          >
            <div className="font-semibold text-amber-300">
              Skipped {parseWarnings.length} unrecognized line
              {parseWarnings.length === 1 ? '' : 's'}:
            </div>
            <ul className="list-disc list-inside space-y-0.5 font-mono text-[11px]">
              {parseWarnings.slice(0, 5).map((w) => (
                <li key={`${w.lineNumber}-${w.lineText}`}>
                  Line {w.lineNumber}: {w.reason} ({w.lineText.slice(0, 48)})
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Live Rendered SVG Preview or Accessible SVG Error Card */}
        {livePreview.svgMarkup && livePreview.laidOut ? (
          <div
            data-testid="lucid-live-svg-preview"
            className="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden"
          >
            <div className="px-2.5 py-1 bg-slate-900/80 border-b border-slate-800 flex items-center justify-between text-[11px] text-slate-300">
              <span className="flex items-center gap-1 font-medium text-indigo-300">
                <Eye className="w-3 h-3" aria-hidden="true" />
                <span>Live Diagram Preview</span>
              </span>
              <span className="font-mono text-slate-400">
                {livePreview.laidOut.nodes.length} nodes •{' '}
                {livePreview.laidOut.edges.length} links
              </span>
            </div>
            <div
              className="max-h-36 overflow-auto p-2 flex items-center justify-center [&>svg]:max-h-32 [&>svg]:w-auto"
              dangerouslySetInnerHTML={{ __html: livePreview.svgMarkup }}
            />
          </div>
        ) : (
          mermaidText.trim().length > 0 && (
            <div
              data-testid="lucid-preview-error"
              role="status"
              className="rounded-xl bg-slate-950 border border-amber-500/40 p-3 flex items-center gap-3 text-xs text-amber-200"
            >
              <svg
                viewBox="0 0 32 32"
                className="w-8 h-8 shrink-0"
                aria-hidden="true"
              >
                <rect
                  x="2"
                  y="2"
                  width="28"
                  height="28"
                  rx="6"
                  fill="var(--sf-flow-fill-amber, #451a03)"
                  stroke="var(--sf-flow-stroke-amber, #fbbf24)"
                  strokeWidth="2"
                />
                <path
                  d="M 16 9 V 18 M 16 22 V 23.5"
                  stroke="var(--sf-flow-stroke-amber, #fbbf24)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              </svg>
              <div className="space-y-0.5">
                <div className="font-semibold text-amber-300">
                  Live Preview Unavailable
                </div>
                <div className="text-[11px] text-slate-300">
                  Could not render diagram preview from current Mermaid syntax.
                  Include at least one valid node or connection.
                </div>
              </div>
            </div>
          )
        )}
      </div>

      <div className="p-3 rounded-xl bg-slate-950/90 border border-slate-800 space-y-2">
        <label
          htmlFor="lucid-url-input"
          className="text-xs font-medium text-slate-300 block"
        >
          Or Launch / Open a Lucidchart Document directly
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id="lucid-url-input"
            type="text"
            aria-invalid={Boolean(urlError)}
            aria-describedby={urlError ? 'lucid-url-error' : undefined}
            value={lucidUrl}
            onChange={(e) => {
              setLucidUrl(e.target.value);
              if (urlError) setUrlError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleOpenLucidchart();
            }}
            className="flex-1 min-w-0 bg-slate-900 border border-slate-500/80 rounded-xl px-3 py-1.5 text-xs text-white"
          />
          <button
            type="button"
            onClick={handleOpenLucidchart}
            className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center gap-1 shrink-0"
          >
            <span>Open Lucidchart</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
        {urlError && (
          <p
            id="lucid-url-error"
            data-testid="lucid-url-error"
            role="alert"
            className="text-[11px] text-rose-300"
          >
            {urlError}
          </p>
        )}
      </div>
    </Modal>
  );
};

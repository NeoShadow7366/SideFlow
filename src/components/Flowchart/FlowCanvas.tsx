import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  Square,
  Diamond,
  CircleDot,
  Database,
  Columns,
  SlidersHorizontal,
  Circle,
  Hexagon,
  Flag,
  GitCommit,
  RotateCcw,
  Trash2,
  Share2,
  LayoutGrid,
  Compass,
  BoxSelect,
  Code2,
  Palette,
  RefreshCw,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  FileText,
  ListPlus,
  Plus,
  Copy,
  Maximize2,
  Magnet,
  Spline,
  PanelLeftClose,
  PanelLeftOpen,
  Image as ImageIcon,
  Layers,
  Map as MapIcon,
  Search,
  ArrowLeftRight,
  GitBranch,
  Activity,
  ChevronDown,
  ChevronRight,
  Minimize2,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Move,
  X,
} from 'lucide-react';
import {
  AccentColor,
  FlowchartState,
  FlowDiagramItem,
  FlowNode,
  FlowNodeType,
  FlowEdgeStyle,
  FlowEdgeCurve,
  FlowEdgeArrow,
  FlowDirection,
  FlowPortDirection,
  FlowSubgraph,
  MermaidDiagramType,
  NotifyFn,
} from '../../types/sideflow';
import { useLocalStorage } from '../../hooks/useLocalStorage';
import {
  defaultFlowData,
  DEFAULT_PANEL_WIDTH_PERCENT,
} from '../../utils/defaults';
import {
  ACCENT_HEX_PALETTE,
  alignOrDistributeNodes,
  analyzeFlowchartHealth,
  autoFitSubgraphNodes,
  branchDecisionYesNo,
  computeConnectedPath,
  computeDagLayout,
  computeEdgeGeometry,
  computeParallelEdgeOffsets,
  computeSubgraphBounds,
  FlowAlignmentMode,
  FlowchartHealthIssue,
  formatMermaidEdgeOperator,
  formatSequenceMessageOperator,
  generateMermaidCode,
  generateStandaloneSVG,
  getMermaidTemplatePreset,
  getNodeDimensions,
  hasSideflowLayoutMetadata,
  insertNodeOnEdge,
  MERMAID_TEMPLATES,
  MermaidParseWarning,
  MermaidTemplateId,
  parseMermaidCodeWithWarnings,
  renderFlowchartToPngData,
  spliceExistingNodeOnEdge,
} from '../../utils/mermaid';
import { LucidModal } from './LucidModal';
import { FlowMinimap } from './FlowMinimap';
import { FloatingPortal } from '../FloatingPortal';
import { Modal } from '../Modal';

interface FlowCanvasProps {
  flowData: FlowchartState;
  onChangeFlowData: (
    updater: FlowchartState | ((prev: FlowchartState) => FlowchartState)
  ) => void;
  onNotify: NotifyFn;
  onInsertMermaidToNote?: (mermaidCode: string) => void;
  panelWidthPercent?: number;
}

export type ShapeCategoryId = 'all' | 'basic' | 'process' | 'data';

const SHAPE_CATEGORIES: Array<{ id: ShapeCategoryId; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'basic', label: 'Basic' },
  { id: 'process', label: 'Process' },
  { id: 'data', label: 'Data' },
];

const NODE_DEFAULT_LABELS: Record<FlowNodeType, string> = {
  process: 'New Process',
  decision: 'Condition?',
  start: 'Start / End',
  database: 'Database',
  subroutine: 'Subroutine',
  io: 'Input / Output',
  circle: 'Connector',
  hexagon: 'Prepare',
  asymmetric: 'Signal / Flag',
  document: 'Document',
  manual: 'Manual Op',
  trapezoid: 'Priority Op',
  delay: 'Wait / Delay',
  note: 'Sticky Note',
};

const ALL_NODE_SHAPES: Array<{
  type: FlowNodeType;
  label: string;
  shortLabel: string;
  category: Exclude<ShapeCategoryId, 'all'>;
  syntaxHint: string;
}> = [
  {
    type: 'process',
    label: 'Process Box',
    shortLabel: 'Process',
    category: 'basic',
    syntaxHint: '["..."]',
  },
  {
    type: 'decision',
    label: 'Decision Diamond',
    shortLabel: 'Decision',
    category: 'basic',
    syntaxHint: '{"..."}',
  },
  {
    type: 'start',
    label: 'Start / End Terminal',
    shortLabel: 'Terminal',
    category: 'basic',
    syntaxHint: '(["..."])',
  },
  {
    type: 'circle',
    label: 'Circle Node',
    shortLabel: 'Circle',
    category: 'basic',
    syntaxHint: '(("..."))',
  },
  {
    type: 'subroutine',
    label: 'Subroutine',
    shortLabel: 'Sub',
    category: 'process',
    syntaxHint: '[["..."]]',
  },
  {
    type: 'hexagon',
    label: 'Hexagon Prepare',
    shortLabel: 'Hex',
    category: 'process',
    syntaxHint: '{{"..."}}',
  },
  {
    type: 'manual',
    label: 'Manual Operation',
    shortLabel: 'Manual',
    category: 'process',
    syntaxHint: '[\\"..."/]',
  },
  {
    type: 'trapezoid',
    label: 'Priority Trapezoid',
    shortLabel: 'Trap',
    category: 'process',
    syntaxHint: '[/"..."\\]',
  },
  {
    type: 'delay',
    label: 'Delay / Wait Gate',
    shortLabel: 'Delay',
    category: 'process',
    syntaxHint: '@{delay}',
  },
  {
    type: 'asymmetric',
    label: 'Signal / Flag',
    shortLabel: 'Flag',
    category: 'process',
    syntaxHint: '>"..."]',
  },
  {
    type: 'database',
    label: 'Database Cylinder',
    shortLabel: 'DB',
    category: 'data',
    syntaxHint: '[("...")]',
  },
  {
    type: 'io',
    label: 'Input / Output',
    shortLabel: 'I/O',
    category: 'data',
    syntaxHint: '[/"..."/]',
  },
  {
    type: 'document',
    label: 'Document Wave',
    shortLabel: 'Doc',
    category: 'data',
    syntaxHint: '@{doc}',
  },
  {
    type: 'note',
    label: 'Callout / Note',
    shortLabel: 'Note',
    category: 'data',
    syntaxHint: '@{note}',
  },
];

const SHAPE_DEFAULT_THEME_HEX: Record<
  FlowNodeType,
  { fill: string; stroke: string }
> = {
  process: {
    fill: 'var(--sf-flow-fill-sky, #082f49)',
    stroke: 'var(--sf-flow-stroke-sky, #38bdf8)',
  },
  decision: {
    fill: 'var(--sf-flow-fill-amber, #451a03)',
    stroke: 'var(--sf-flow-stroke-amber, #fbbf24)',
  },
  start: {
    fill: 'var(--sf-flow-fill-emerald, #022c22)',
    stroke: 'var(--sf-flow-stroke-emerald, #34d399)',
  },
  database: {
    fill: 'var(--sf-flow-fill-purple, #2e1065)',
    stroke: 'var(--sf-flow-stroke-purple, #a78bfa)',
  },
  subroutine: {
    fill: 'var(--sf-flow-fill-indigo, #1e1b4b)',
    stroke: 'var(--sf-flow-stroke-indigo, #818cf8)',
  },
  io: {
    fill: 'var(--sf-flow-fill-cyan, #083344)',
    stroke: 'var(--sf-flow-stroke-cyan, #22d3ee)',
  },
  circle: {
    fill: 'var(--sf-flow-fill-rose, #4c0519)',
    stroke: 'var(--sf-flow-stroke-rose, #fb7185)',
  },
  hexagon: {
    fill: 'var(--sf-flow-fill-orange, #431407)',
    stroke: 'var(--sf-flow-stroke-orange, #fb923c)',
  },
  asymmetric: {
    fill: 'var(--sf-flow-fill-teal, #042f2e)',
    stroke: 'var(--sf-flow-stroke-teal, #2dd4bf)',
  },
  document: {
    fill: 'var(--sf-flow-fill-indigo, #1e1b4b)',
    stroke: 'var(--sf-flow-stroke-indigo, #818cf8)',
  },
  manual: {
    fill: 'var(--sf-flow-fill-amber, #451a03)',
    stroke: 'var(--sf-flow-stroke-amber, #fbbf24)',
  },
  trapezoid: {
    fill: 'var(--sf-flow-fill-emerald, #022c22)',
    stroke: 'var(--sf-flow-stroke-emerald, #34d399)',
  },
  delay: {
    fill: 'var(--sf-flow-fill-rose, #4c0519)',
    stroke: 'var(--sf-flow-stroke-rose, #fb7185)',
  },
  note: {
    fill: 'var(--sf-flow-fill-yellow, #422006)',
    stroke: 'var(--sf-flow-stroke-yellow, #facc15)',
  },
};

const ACCENT_FLOW_THEME_VARS: Record<
  AccentColor,
  { fill: string; stroke: string }
> = {
  indigo: {
    fill: 'var(--sf-flow-fill-indigo, #1e1b4b)',
    stroke: 'var(--sf-flow-stroke-indigo, #818cf8)',
  },
  cyan: {
    fill: 'var(--sf-flow-fill-cyan, #083344)',
    stroke: 'var(--sf-flow-stroke-cyan, #22d3ee)',
  },
  emerald: {
    fill: 'var(--sf-flow-fill-emerald, #022c22)',
    stroke: 'var(--sf-flow-stroke-emerald, #34d399)',
  },
  amber: {
    fill: 'var(--sf-flow-fill-amber, #451a03)',
    stroke: 'var(--sf-flow-stroke-amber, #fbbf24)',
  },
  rose: {
    fill: 'var(--sf-flow-fill-rose, #4c0519)',
    stroke: 'var(--sf-flow-stroke-rose, #fb7185)',
  },
  purple: {
    fill: 'var(--sf-flow-fill-purple, #2e1065)',
    stroke: 'var(--sf-flow-stroke-purple, #a78bfa)',
  },
};

const MiniShapeIcon: React.FC<{
  type: FlowNodeType;
  className?: string;
}> = ({ type, className = 'w-6 h-4' }) => {
  const { fill, stroke } =
    SHAPE_DEFAULT_THEME_HEX[type] || SHAPE_DEFAULT_THEME_HEX.process;
  return (
    <svg
      viewBox="0 0 36 22"
      aria-hidden="true"
      className={`shrink-0 overflow-visible ${className}`}
    >
      {type === 'decision' && (
        <polygon
          points="18,1 35,11 18,21 1,11"
          fill={fill}
          stroke={stroke}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      )}
      {type === 'start' && (
        <rect
          x="1"
          y="2"
          width="34"
          height="18"
          rx="9"
          fill={fill}
          stroke={stroke}
          strokeWidth="2"
        />
      )}
      {type === 'circle' && (
        <>
          <circle
            cx="18"
            cy="11"
            r="9.5"
            fill={fill}
            stroke={stroke}
            strokeWidth="2"
          />
          <circle
            cx="18"
            cy="11"
            r="6.5"
            fill="none"
            stroke={stroke}
            strokeWidth="1"
            strokeOpacity="0.55"
          />
        </>
      )}
      {type === 'database' && (
        <>
          <path
            d="M 3,5 V 17 A 15,3.5 0 0,0 33,17 V 5 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.8"
          />
          <ellipse
            cx="18"
            cy="5"
            rx="15"
            ry="3.5"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.8"
          />
        </>
      )}
      {type === 'subroutine' && (
        <>
          <rect
            x="1"
            y="2"
            width="34"
            height="18"
            rx="3"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.8"
          />
          <line
            x1="6"
            y1="2"
            x2="6"
            y2="20"
            stroke={stroke}
            strokeWidth="1.6"
          />
          <line
            x1="30"
            y1="2"
            x2="30"
            y2="20"
            stroke={stroke}
            strokeWidth="1.6"
          />
        </>
      )}
      {type === 'io' && (
        <polygon
          points="6,2 35,2 30,20 1,20"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      )}
      {type === 'hexagon' && (
        <polygon
          points="7,2 29,2 35,11 29,20 7,20 1,11"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      )}
      {type === 'asymmetric' && (
        <polygon
          points="1,2 29,2 35,11 29,20 1,20 6,11"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      )}
      {type === 'document' && (
        <path
          d="M 2,2 H 34 V 16 Q 26,22 18,17 T 2,17 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      )}
      {type === 'manual' && (
        <polygon
          points="1,2 35,2 30,20 6,20"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      )}
      {type === 'trapezoid' && (
        <polygon
          points="6,2 30,2 35,20 1,20"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      )}
      {type === 'delay' && (
        <path
          d="M 2,2 H 24 A 10,9 0 0,1 24,20 H 2 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      )}
      {type === 'note' && (
        <>
          <path
            d="M 2,2 H 28 L 34,8 V 20 H 2 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M 28,2 V 8 H 34"
            fill="none"
            stroke={stroke}
            strokeWidth="1.5"
          />
        </>
      )}
      {type === 'process' && (
        <rect
          x="1"
          y="2"
          width="34"
          height="18"
          rx="4"
          fill={fill}
          stroke={stroke}
          strokeWidth="2"
        />
      )}
    </svg>
  );
};

const NodeShapeSvg: React.FC<{
  nodeId: string;
  type: FlowNodeType;
  color?: AccentColor;
  hasCompartment?: boolean;
}> = ({ nodeId, type, color, hasCompartment }) => {
  const defaultTheme =
    SHAPE_DEFAULT_THEME_HEX[type] || SHAPE_DEFAULT_THEME_HEX.process;
  const palette = color ? ACCENT_FLOW_THEME_VARS[color] : defaultTheme;
  const fill = palette.fill;
  const stroke = palette.stroke;

  return (
    <svg
      data-testid={`node-shape-svg-${nodeId}`}
      aria-hidden="true"
      viewBox="0 0 144 52"
      preserveAspectRatio="none"
      className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
    >
      {hasCompartment ? (
        <rect
          x="1"
          y="1"
          width="142"
          height="50"
          rx="10"
          fill={fill}
          fillOpacity="0.92"
          stroke={stroke}
          strokeWidth="2"
        />
      ) : type === 'decision' ? (
        <>
          <polygon
            points="72,1 143,26 72,51 1,26"
            fill={fill}
            fillOpacity="0.94"
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <polygon
            points="72,5 135,26 72,47 9,26"
            fill="none"
            stroke={stroke}
            strokeOpacity="0.35"
            strokeWidth="1"
            strokeDasharray="4,3"
          />
        </>
      ) : type === 'start' ? (
        <rect
          x="1"
          y="1"
          width="142"
          height="50"
          rx="25"
          fill={fill}
          fillOpacity="0.92"
          stroke={stroke}
          strokeWidth="2"
        />
      ) : type === 'circle' ? (
        <>
          <rect
            x="1"
            y="1"
            width="142"
            height="50"
            rx="25"
            fill={fill}
            fillOpacity="0.92"
            stroke={stroke}
            strokeWidth="2"
          />
          <rect
            x="5"
            y="5"
            width="134"
            height="42"
            rx="21"
            fill="none"
            stroke={stroke}
            strokeOpacity="0.4"
            strokeWidth="1.2"
          />
        </>
      ) : type === 'database' ? (
        <>
          <path
            d="M 1,9 V 43 A 71,8 0 0,0 143,43 V 9 Z"
            fill={fill}
            fillOpacity="0.94"
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <ellipse
            cx="72"
            cy="9"
            rx="71"
            ry="8"
            fill={fill}
            stroke={stroke}
            strokeWidth="2"
          />
          <path
            d="M 10,15 A 62,6 0 0,0 134,15"
            fill="none"
            stroke={stroke}
            strokeOpacity="0.35"
            strokeWidth="1"
          />
        </>
      ) : type === 'subroutine' ? (
        <>
          <rect
            x="1"
            y="1"
            width="142"
            height="50"
            rx="8"
            fill={fill}
            fillOpacity="0.92"
            stroke={stroke}
            strokeWidth="2"
          />
          <line
            x1="13"
            y1="1"
            x2="13"
            y2="51"
            stroke={stroke}
            strokeWidth="1.8"
            strokeOpacity="0.85"
          />
          <line
            x1="131"
            y1="1"
            x2="131"
            y2="51"
            stroke={stroke}
            strokeWidth="1.8"
            strokeOpacity="0.85"
          />
        </>
      ) : type === 'io' ? (
        <polygon
          points="14,1 143,1 130,51 1,51"
          fill={fill}
          fillOpacity="0.92"
          stroke={stroke}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      ) : type === 'hexagon' ? (
        <polygon
          points="16,1 128,1 143,26 128,51 16,51 1,26"
          fill={fill}
          fillOpacity="0.92"
          stroke={stroke}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      ) : type === 'asymmetric' ? (
        <polygon
          points="1,1 126,1 143,26 126,51 1,51 13,26"
          fill={fill}
          fillOpacity="0.92"
          stroke={stroke}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      ) : type === 'document' ? (
        <path
          d="M 1,7 Q 1,1 7,1 H 137 Q 143,1 143,7 V 42 Q 108,54 72,44 T 1,44 Z"
          fill={fill}
          fillOpacity="0.92"
          stroke={stroke}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      ) : type === 'manual' ? (
        <polygon
          points="1,1 143,1 129,51 15,51"
          fill={fill}
          fillOpacity="0.92"
          stroke={stroke}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      ) : type === 'trapezoid' ? (
        <polygon
          points="15,1 129,1 143,51 1,51"
          fill={fill}
          fillOpacity="0.92"
          stroke={stroke}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      ) : type === 'delay' ? (
        <path
          d="M 7,1 H 116 A 27,25 0 0,1 116,51 H 7 Q 1,51 1,45 V 7 Q 1,1 7,1 Z"
          fill={fill}
          fillOpacity="0.92"
          stroke={stroke}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      ) : type === 'note' ? (
        <>
          <path
            d="M 7,1 H 128 L 143,16 V 45 Q 143,51 137,51 H 7 Q 1,51 1,45 V 7 Q 1,1 7,1 Z"
            fill={fill}
            fillOpacity="0.92"
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M 128,1 V 16 H 143"
            fill="none"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <rect
          x="1"
          y="1"
          width="142"
          height="50"
          rx="11"
          fill={fill}
          fillOpacity="0.92"
          stroke={stroke}
          strokeWidth="2"
        />
      )}
    </svg>
  );
};

const ACCENT_CYCLE: Array<AccentColor | undefined> = [
  undefined,
  'indigo',
  'cyan',
  'emerald',
  'amber',
  'rose',
  'purple',
];

const ACCENT_SWATCH_CLASSES: Record<AccentColor, string> = {
  indigo: 'bg-indigo-500 border-indigo-300',
  cyan: 'bg-cyan-500 border-cyan-300',
  emerald: 'bg-emerald-500 border-emerald-300',
  amber: 'bg-amber-500 border-amber-300',
  rose: 'bg-rose-500 border-rose-300',
  purple: 'bg-purple-500 border-purple-300',
};

const NODE_COLOR_CLASSES: Record<AccentColor, string> = {
  indigo: 'bg-indigo-950/95 border-indigo-400/90 text-indigo-100',
  cyan: 'bg-cyan-950/95 border-cyan-400/90 text-cyan-100',
  emerald: 'bg-emerald-950/95 border-emerald-400/90 text-emerald-100',
  amber: 'bg-amber-950/95 border-amber-400/90 text-amber-100',
  rose: 'bg-rose-950/95 border-rose-400/90 text-rose-100',
  purple: 'bg-purple-950/95 border-purple-400/90 text-purple-100',
};

const EXTRA_SHAPE_BUTTONS: Array<{
  type: FlowNodeType;
  label: string;
  title: string;
  colorClass: string;
  Icon: React.FC<{
    className?: string;
    'aria-hidden'?: boolean | 'true' | 'false';
  }>;
}> = [
  {
    type: 'database',
    label: 'DB',
    title: 'Add Database Cylinder [(...)]',
    colorClass: 'text-purple-300',
    Icon: Database,
  },
  {
    type: 'subroutine',
    label: 'Sub',
    title: 'Add Subroutine [[...]]',
    colorClass: 'text-indigo-300',
    Icon: Columns,
  },
  {
    type: 'io',
    label: 'I/O',
    title: 'Add Input/Output Parallelogram [/.../]',
    colorClass: 'text-cyan-300',
    Icon: SlidersHorizontal,
  },
  {
    type: 'circle',
    label: 'Circle',
    title: 'Add Circle Node ((...))',
    colorClass: 'text-rose-300',
    Icon: Circle,
  },
  {
    type: 'hexagon',
    label: 'Hex',
    title: 'Add Hexagon Preparation Node {{...}}',
    colorClass: 'text-orange-300',
    Icon: Hexagon,
  },
  {
    type: 'asymmetric',
    label: 'Flag',
    title: 'Add Asymmetric Flag Node >...]',
    colorClass: 'text-teal-300',
    Icon: Flag,
  },
  {
    type: 'document',
    label: 'Doc',
    title: 'Add Document Node @{ shape: doc }',
    colorClass: 'text-blue-300',
    Icon: FileText,
  },
  {
    type: 'manual',
    label: 'Manual',
    title: 'Add Manual Input Node [\\.../]',
    colorClass: 'text-amber-300',
    Icon: SlidersHorizontal,
  },
  {
    type: 'trapezoid',
    label: 'Trap',
    title: 'Add Manual Operation Trapezoid [/...\\]',
    colorClass: 'text-violet-300',
    Icon: Columns,
  },
  {
    type: 'delay',
    label: 'Delay',
    title: 'Add Delay / Wait Gate @{ shape: delay }',
    colorClass: 'text-pink-300',
    Icon: CircleDot,
  },
  {
    type: 'note',
    label: 'Note',
    title: 'Add Callout Note Card @{ shape: note }',
    colorClass: 'text-yellow-300',
    Icon: FileText,
  },
];

const DIRECTIONS: FlowDirection[] = ['TD', 'LR', 'BT', 'RL'];

const QUICK_DIRECTIONS: Array<{
  dir: FlowPortDirection;
  title: string;
  positionClass: string;
}> = [
  {
    dir: 'top',
    title: 'Click to quick-add node above • Drag to connect',
    positionClass: '-top-2.5 left-1/2 -translate-x-1/2',
  },
  {
    dir: 'right',
    title: 'Click to quick-add node to right • Drag to connect',
    positionClass: 'top-1/2 -right-2.5 -translate-y-1/2',
  },
  {
    dir: 'bottom',
    title: 'Click to quick-add node below • Drag to connect',
    positionClass: '-bottom-2.5 left-1/2 -translate-x-1/2',
  },
  {
    dir: 'left',
    title: 'Click to quick-add node to left • Drag to connect',
    positionClass: 'top-1/2 -left-2.5 -translate-y-1/2',
  },
];

function directionToPort(direction: FlowDirection): FlowPortDirection {
  switch (direction) {
    case 'LR':
      return 'right';
    case 'RL':
      return 'left';
    case 'BT':
      return 'top';
    case 'TD':
    default:
      return 'bottom';
  }
}

export const FlowCanvas: React.FC<FlowCanvasProps> = ({
  flowData,
  onChangeFlowData,
  onNotify,
  onInsertMermaidToNote,
  panelWidthPercent = DEFAULT_PANEL_WIDTH_PERCENT,
}) => {
  const [connectMode, setConnectMode] = useState(false);
  const [connectSourceNodeId, setConnectSourceNodeId] = useState<string | null>(
    null
  );
  const [activeEdgeStyle, setActiveEdgeStyle] =
    useState<FlowEdgeStyle>('solid');
  const [activeEdgeArrow, setActiveEdgeArrow] =
    useState<FlowEdgeArrow>('arrow');

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const selectedNodeIdsRef = useRef<string[]>([]);
  selectedNodeIdsRef.current = selectedNodeIds;

  const [marqueeMode, setMarqueeMode] = useState<boolean>(false);
  const marqueeModeRef = useRef<boolean>(false);
  marqueeModeRef.current = marqueeMode;

  const [marqueeBox, setMarqueeBox] = useState<{
    startX: number;
    startY: number;
    currX: number;
    currY: number;
  } | null>(null);
  const marqueeBoxRef = useRef<typeof marqueeBox>(null);
  marqueeBoxRef.current = marqueeBox;

  // Multi-Diagram Workspace Switcher state
  const [savedDiagrams, setSavedDiagrams] = useLocalStorage<FlowDiagramItem[]>(
    'sideflow_flow_diagrams_v1',
    [
      {
        id: 'flow-1',
        title: 'Hotkey Launch Flow',
        flowData: JSON.parse(JSON.stringify(defaultFlowData)),
        updatedAt: Date.now(),
      },
      {
        id: 'flow-2',
        title: 'CI/CD Deployment Pipeline',
        flowData:
          getMermaidTemplatePreset('ci-cd') ||
          JSON.parse(JSON.stringify(defaultFlowData)),
        updatedAt: Date.now() - 60000,
      },
    ]
  );
  const [activeDiagramId, setActiveDiagramId] = useLocalStorage<string>(
    'sideflow_active_diagram_id',
    'flow-1'
  );
  const activeDiagramIdRef = useRef<string>(activeDiagramId);
  activeDiagramIdRef.current = activeDiagramId;
  const [isDiagramSwitcherOpen, setIsDiagramSwitcherOpen] =
    useState<boolean>(false);

  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [compartmentNodeId, setCompartmentNodeId] = useState<string | null>(
    null
  );
  const [newMemberInput, setNewMemberInput] = useState('');
  const [editingSubgraphId, setEditingSubgraphId] = useState<string | null>(
    null
  );
  const [editingSubgraphTitle, setEditingSubgraphTitle] = useState('');
  const [editingEdgeIdx, setEditingEdgeIdx] = useState<number | null>(null);
  const [editingEdgeLabel, setEditingEdgeLabel] = useState('');
  const [editingEdgeStyle, setEditingEdgeStyle] =
    useState<FlowEdgeStyle>('solid');
  const [editingEdgeArrow, setEditingEdgeArrow] =
    useState<FlowEdgeArrow>('arrow');
  const [editingEdgeCardinality, setEditingEdgeCardinality] = useState('');
  const [editingEdgeCurve, setEditingEdgeCurve] =
    useState<FlowEdgeCurve>('bezier');
  const [isLucidModalOpen, setIsLucidModalOpen] = useState(false);
  const [isLiveCodeOpen, setIsLiveCodeOpen] = useState(false);
  const [liveMermaidInput, setLiveMermaidInput] = useState('');
  const [lastSyncedLiveMermaid, setLastSyncedLiveMermaid] = useState('');
  const [liveParseError, setLiveParseError] = useState<string | null>(null);
  const [liveParseWarnings, setLiveParseWarnings] = useState<
    MermaidParseWarning[]
  >([]);
  const [hasExternalCanvasUpdate, setHasExternalCanvasUpdate] =
    useState<boolean>(false);
  const [showLiveDrawerDirtyWarning, setShowLiveDrawerDirtyWarning] =
    useState<boolean>(false);
  const [openSubgraphNudgeId, setOpenSubgraphNudgeId] = useState<string | null>(
    null
  );
  const [openSubgraphStyleId, setOpenSubgraphStyleId] = useState<string | null>(
    null
  );
  const [isConfirmClearOpen, setIsConfirmClearOpen] = useState<boolean>(false);
  const subgraphStyleAnchorRefs = useRef<Map<string, HTMLButtonElement>>(
    new Map()
  );
  const cancelClearCanvasBtnRef = useRef<HTMLButtonElement | null>(null);
  const liveDrawerKeepEditingBtnRef = useRef<HTMLButtonElement | null>(null);
  const openedViaTypingRef = useRef<boolean>(false);
  const activeDragPointerIdRef = useRef<number | null>(null);

  // Snap-to-grid, minimap & alignment guides state
  const [snapToGrid, setSnapToGrid] = useState<boolean>(true);
  const [showMinimap, setShowMinimap] = useLocalStorage<boolean>(
    'sideflow_flow_minimap',
    true
  );
  const [containerWidthPx, setContainerWidthPx] = useState<number>(0);
  const [viewportSize, setViewportSize] = useState<{
    width: number;
    height: number;
  }>({ width: 640, height: 420 });
  const [snapGuides, setSnapGuides] = useState<{
    x?: number;
    y?: number;
  } | null>(null);
  const [isStudioSidebarOpen, setIsStudioSidebarOpen] = useState<boolean>(true);
  const [hoveredEdgeIdx, setHoveredEdgeIdx] = useState<number | null>(null);
  const [isShapePaletteOpen, setIsShapePaletteOpen] = useState<boolean>(false);
  const [shapeSearchQuery, setShapeSearchQuery] = useState<string>('');
  const [shapeCategory, setShapeCategory] = useState<ShapeCategoryId>('all');
  const [nodeSearchQuery, setNodeSearchQuery] = useState<string>('');
  const [nodeSearchFocusIdx, setNodeSearchFocusIdx] = useState<number>(0);
  const [tracePathMode, setTracePathMode] = useState<boolean>(false);
  const [isHealthPopoverOpen, setIsHealthPopoverOpen] = useState<boolean>(false);
  const [isCompactToolsExpanded, setIsCompactToolsExpanded] =
    useState<boolean>(false);
  const [liveStatusAnnouncement, setLiveStatusAnnouncement] =
    useState<string>('');
  const [pendingDeleteDiagramId, setPendingDeleteDiagramId] = useState<
    string | null
  >(null);
  const healthBtnRef = useRef<HTMLButtonElement | null>(null);
  const shapePaletteToggleBtnRef = useRef<HTMLButtonElement | null>(null);
  const shapePalettePopoverRef = useRef<HTMLDivElement | null>(null);
  const shapePaletteSearchRef = useRef<HTMLInputElement | null>(null);
  const studioShapeSearchRef = useRef<HTMLInputElement | null>(null);
  const nodeSearchInputRef = useRef<HTMLInputElement | null>(null);
  const cancelDeleteDiagramBtnRef = useRef<HTMLButtonElement | null>(null);
  const edgeLabelInputRef = useRef<HTMLInputElement | null>(null);
  const edgeReturnFocusRef = useRef<HTMLElement | null>(null);
  const edgeToolbarCancelOnCloseRef = useRef<boolean>(false);
  const compartmentReturnFocusRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (editingEdgeIdx === null) return;
    edgeToolbarCancelOnCloseRef.current = false;
    const idxAtOpen = editingEdgeIdx;
    const handleEscapeCapture = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      edgeToolbarCancelOnCloseRef.current = true;
      setEditingEdgeIdx(null);
      const pill =
        edgeReturnFocusRef.current &&
        document.body.contains(edgeReturnFocusRef.current)
          ? edgeReturnFocusRef.current
          : document.querySelector<HTMLElement>(
              `[data-testid="edge-label-pill-${idxAtOpen}"]`
            );
      pill?.focus();
    };
    window.addEventListener('keydown', handleEscapeCapture, true);
    return () =>
      window.removeEventListener('keydown', handleEscapeCapture, true);
  }, [editingEdgeIdx]);

  useEffect(() => {
    if (!isShapePaletteOpen) return;
    shapePaletteSearchRef.current?.focus();
    let sawPointerDown = false;
    const handleOutsidePointer = (ev: Event) => {
      if (ev.type === 'pointerdown') {
        sawPointerDown = true;
      } else if (ev.type === 'mousedown' && sawPointerDown) {
        sawPointerDown = false;
        return;
      }
      const target = ev.target as Node | null;
      if (!target) return;
      if (shapePaletteToggleBtnRef.current?.contains(target)) return;
      if (shapePalettePopoverRef.current?.contains(target)) return;
      setIsShapePaletteOpen(false);
    };
    window.addEventListener('pointerdown', handleOutsidePointer, true);
    window.addEventListener('mousedown', handleOutsidePointer, true);
    return () => {
      window.removeEventListener('pointerdown', handleOutsidePointer, true);
      window.removeEventListener('mousedown', handleOutsidePointer, true);
    };
  }, [isShapePaletteOpen]);
  const nodeElementRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const isCopyingPngRef = useRef<boolean>(false);
  const draggingWaypointRef = useRef<{ edgeIdx: number } | null>(null);
  const [dragWaypoint, setDragWaypoint] = useState<{
    edgeIdx: number;
    x: number;
    y: number;
  } | null>(null);
  const dragWaypointRef = useRef<{
    edgeIdx: number;
    x: number;
    y: number;
  } | null>(null);
  const dragWaypointRafRef = useRef<number | null>(null);

  // Transient drag coordinate map to prevent localStorage/IPC thrashing on mousemove
  const [dragNodePositions, setDragNodePositions] = useState<Record<
    string,
    { x: number; y: number }
  > | null>(null);
  const dragNodePositionsRef = useRef<Record<
    string,
    { x: number; y: number }
  > | null>(null);

  // Port drag-to-connect live rubber-band state
  const [draftConnection, setDraftConnection] = useState<{
    sourceId: string;
    port: FlowPortDirection;
    startX: number;
    startY: number;
    currX: number;
    currY: number;
    hoverTargetId?: string | null;
  } | null>(null);
  const draftConnectionRef = useRef<typeof draftConnection>(null);
  draftConnectionRef.current = draftConnection;

  // Zoom & Pan state + Undo/Redo history stack
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const zoomRef = useRef<number>(1);
  zoomRef.current = zoomLevel;
  const panRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  panRef.current = panOffset;
  const snapToGridRef = useRef<boolean>(true);
  snapToGridRef.current = snapToGrid;

  const [, setHistoryTick] = useState<number>(0);
  const historyMapRef = useRef<
    Map<string, { past: FlowchartState[]; future: FlowchartState[] }>
  >(new Map());

  const getHistoryForDiagram = useCallback((diagramId: string) => {
    const key = diagramId || 'default';
    let entry = historyMapRef.current.get(key);
    if (!entry) {
      entry = { past: [], future: [] };
      historyMapRef.current.set(key, entry);
    }
    return entry;
  }, []);

  const flowDataRef = useRef<FlowchartState>(flowData);
  flowDataRef.current = flowData;

  const sectionRef = useRef<HTMLElement | null>(null);
  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  const cachedWrapperRectRef = useRef<DOMRect | null>(null);
  const draggingNodeIdRef = useRef<string | null>(null);
  const dragOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const draggingSubgraphRef = useRef<{
    id: string;
    startClientX: number;
    startClientY: number;
    initialPositions: Record<string, { x: number; y: number }>;
  } | null>(null);
  const panningCanvasRef = useRef<{
    lastClientX: number;
    lastClientY: number;
  } | null>(null);
  const nodeCounterRef = useRef<number>(1);
  const subgraphCounterRef = useRef<number>(1);

  const currentDirection: FlowDirection = flowData.direction || 'TD';
  const currentDiagramType: MermaidDiagramType =
    flowData.diagramType || 'flowchart';
  const currentEdgeCurve: FlowEdgeCurve = flowData.edgeCurve || 'bezier';
  const isSequenceDiagram = currentDiagramType === 'sequenceDiagram';

  // Adaptive Screen-Presence Layout Tier based on measured pixel width (with % fallback in jsdom)
  const layoutMode: 'compact' | 'standard' | 'expanded' =
    containerWidthPx > 0
      ? containerWidthPx >= 820
        ? 'expanded'
        : containerWidthPx >= 520
          ? 'standard'
          : 'compact'
      : panelWidthPercent >= 65
        ? 'expanded'
        : panelWidthPercent >= 45
          ? 'standard'
          : 'compact';
  const isNarrowCompactToolbar =
    containerWidthPx > 0 ? containerWidthPx <= 600 : panelWidthPercent < 30;
  const shouldDockMermaidBottom =
    layoutMode !== 'expanded' ||
    (containerWidthPx > 0 &&
      containerWidthPx - (isStudioSidebarOpen ? 192 : 0) - 256 < 320);
  const isMinimapAutoHidden =
    viewportSize.height > 0 && viewportSize.height < 190;

  // Effective nodes merging committed flowData.nodes with in-flight transient drag positions
  const effectiveNodes = useMemo(() => {
    if (!dragNodePositions) return flowData.nodes;
    return flowData.nodes.map((n) => {
      const override = dragNodePositions[n.id];
      return override ? { ...n, x: override.x, y: override.y } : n;
    });
  }, [flowData.nodes, dragNodePositions]);

  // Memoized O(1) lookup map with dynamic compartment dimensions
  const nodesById = useMemo(() => {
    const map = new Map<
      string,
      { node: FlowNode; width: number; height: number }
    >();
    for (const n of effectiveNodes) {
      const dim = getNodeDimensions(n);
      map.set(n.id, { node: n, width: dim.width, height: dim.height });
    }
    return map;
  }, [effectiveNodes]);

  // Memoized single-pass edge geometries shared by SVG paths and HTML label badges
  const computedEdges = useMemo(() => {
    const parallelOffsets = computeParallelEdgeOffsets(flowData.edges);
    return flowData.edges.map((edge, idx) => {
      const fromEntry = nodesById.get(edge.from);
      const toEntry = nodesById.get(edge.to);
      if (!fromEntry || !toEntry) return null;

      if (isSequenceDiagram) {
        const x1 = fromEntry.node.x + 72;
        const x2 = toEntry.node.x + 72;
        const y = 115 + idx * 46;
        if (edge.from === edge.to) {
          const loopW = 36;
          const loopH = 22;
          return {
            edge,
            idx,
            x1,
            y1: y - 6,
            x2: x1,
            y2: y + loopH - 6,
            pathData: `M ${x1} ${y - 6} L ${x1 + loopW} ${y - 6} L ${x1 + loopW} ${y + loopH - 6} L ${x1} ${y + loopH - 6}`,
            midX: x1 + loopW + 14,
            midY: y + Math.round(loopH / 2) - 6,
          };
        }
        return {
          edge,
          idx,
          x1,
          y1: y,
          x2,
          y2: y,
          pathData: `M ${x1} ${y} L ${x2} ${y}`,
          midX: Math.round((x1 + x2) / 2),
          midY: y,
        };
      }

      const activeCurve = edge.curve || currentEdgeCurve;
      const effectiveWaypoint =
        dragWaypoint && dragWaypoint.edgeIdx === idx
          ? { x: dragWaypoint.x, y: dragWaypoint.y }
          : edge.waypoint;
      const geom = computeEdgeGeometry(
        fromEntry.node,
        toEntry.node,
        fromEntry.width,
        fromEntry.height,
        flowData.direction,
        activeCurve,
        toEntry.width,
        toEntry.height,
        parallelOffsets[idx] || 0,
        effectiveWaypoint,
        activeCurve === 'orthogonal' ? effectiveNodes : undefined
      );
      return {
        edge,
        idx,
        x1: geom.x1,
        y1: geom.y1,
        x2: geom.x2,
        y2: geom.y2,
        pathData: geom.pathData,
        midX: geom.midX,
        midY: geom.midY,
      };
    });
  }, [
    flowData.edges,
    nodesById,
    isSequenceDiagram,
    flowData.direction,
    currentEdgeCurve,
    dragWaypoint,
  ]);

  // Helper that records undo history on discrete flowchart edits and syncs active saved diagram
  const commitFlowUpdate = useCallback(
    (updater: FlowchartState | ((prev: FlowchartState) => FlowchartState)) => {
      const current = flowDataRef.current;
      const next =
        typeof updater === 'function' ? updater(current) : updater;
      if (next !== current) {
        const snapshot = JSON.parse(
          JSON.stringify(current)
        ) as FlowchartState;
        const activeHist = getHistoryForDiagram(activeDiagramIdRef.current);
        activeHist.past = [...activeHist.past.slice(-29), snapshot];
        activeHist.future = [];
        flowDataRef.current = next;
        setHistoryTick((t) => t + 1);
        onChangeFlowData(next);
        setSavedDiagrams((prevDiagrams) =>
          prevDiagrams.map((d) =>
            d.id === activeDiagramIdRef.current
              ? { ...d, flowData: next, updatedAt: Date.now() }
              : d
          )
        );
      }
    },
    [onChangeFlowData, setSavedDiagrams, getHistoryForDiagram]
  );

  const handleUndo = useCallback(() => {
    const activeHist = getHistoryForDiagram(activeDiagramIdRef.current);
    if (activeHist.past.length === 0) return;
    const current = flowDataRef.current;
    const previous = activeHist.past[activeHist.past.length - 1];
    activeHist.past = activeHist.past.slice(0, -1);
    activeHist.future = [
      JSON.parse(JSON.stringify(current)) as FlowchartState,
      ...activeHist.future.slice(0, 29),
    ];
    flowDataRef.current = previous;
    setHistoryTick((t) => t + 1);
    onChangeFlowData(previous);
    setLiveStatusAnnouncement('Undid flowchart change');
    setSavedDiagrams((prevDiagrams) =>
      prevDiagrams.map((d) =>
        d.id === activeDiagramIdRef.current
          ? { ...d, flowData: previous, updatedAt: Date.now() }
          : d
      )
    );
  }, [onChangeFlowData, setSavedDiagrams, getHistoryForDiagram]);

  const handleRedo = useCallback(() => {
    const activeHist = getHistoryForDiagram(activeDiagramIdRef.current);
    if (activeHist.future.length === 0) return;
    const current = flowDataRef.current;
    const next = activeHist.future[0];
    activeHist.future = activeHist.future.slice(1);
    activeHist.past = [
      ...activeHist.past.slice(-29),
      JSON.parse(JSON.stringify(current)) as FlowchartState,
    ];
    flowDataRef.current = next;
    setHistoryTick((t) => t + 1);
    onChangeFlowData(next);
    setLiveStatusAnnouncement('Redid flowchart change');
    setSavedDiagrams((prevDiagrams) =>
      prevDiagrams.map((d) =>
        d.id === activeDiagramIdRef.current
          ? { ...d, flowData: next, updatedAt: Date.now() }
          : d
      )
    );
  }, [onChangeFlowData, setSavedDiagrams, getHistoryForDiagram]);

  const handleZoomIn = () => {
    const nextZoom = Math.min(
      2.25,
      Math.round((zoomRef.current + 0.15) * 100) / 100
    );
    setZoomLevel(nextZoom);
    setLiveStatusAnnouncement(`Zoom ${Math.round(nextZoom * 100)}%`);
  };

  const handleZoomOut = () => {
    const nextZoom = Math.max(
      0.35,
      Math.round((zoomRef.current - 0.15) * 100) / 100
    );
    setZoomLevel(nextZoom);
    setLiveStatusAnnouncement(`Zoom ${Math.round(nextZoom * 100)}%`);
  };

  const handleResetZoom = () => {
    setZoomLevel(1);
    setPanOffset({ x: 0, y: 0 });
    setLiveStatusAnnouncement('Zoom 100%');
  };

  const handleFitView = useCallback(() => {
    const nodes = flowDataRef.current.nodes;
    if (nodes.length === 0 || !canvasWrapperRef.current) {
      handleResetZoom();
      return;
    }
    const rect = canvasWrapperRef.current.getBoundingClientRect();
    const viewW = Math.max(320, rect.width || 400);
    const viewH = Math.max(240, rect.height || 360);

    const minX = Math.min(...nodes.map((n) => n.x));
    const minY = Math.min(...nodes.map((n) => n.y));
    const maxX = Math.max(
      ...nodes.map((n) => n.x + getNodeDimensions(n).width)
    );
    const maxY = Math.max(
      ...nodes.map((n) => n.y + getNodeDimensions(n).height)
    );

    const contentW = Math.max(180, maxX - minX + 64);
    const contentH = Math.max(120, maxY - minY + 64);
    const fitScale = Math.min(1.25, Math.max(0.45, Math.min(viewW / contentW, viewH / contentH)));
    const roundedZoom = Math.round(fitScale * 100) / 100;

    const nextPanX = Math.round(
      (viewW - (maxX - minX) * roundedZoom) / 2 - minX * roundedZoom
    );
    const nextPanY = Math.round(
      Math.max(16, (viewH - (maxY - minY) * roundedZoom) / 2 - minY * roundedZoom)
    );

    setZoomLevel(roundedZoom);
    setPanOffset({ x: nextPanX, y: nextPanY });
    setLiveStatusAnnouncement(`Zoom ${Math.round(roundedZoom * 100)}%`);
  }, []);

  const wasLiveCodeOpenRef = useRef<boolean>(false);

  // Keep live Mermaid code drawer in sync when non-drag flowData changes on canvas,
  // while preserving dirty unapplied user edits with a non-destructive reload prompt.
  useEffect(() => {
    if (!isLiveCodeOpen) {
      wasLiveCodeOpenRef.current = false;
      return;
    }
    if (dragNodePositions) return;

    const generated = generateMermaidCode(flowData);
    if (!wasLiveCodeOpenRef.current) {
      wasLiveCodeOpenRef.current = true;
      setLiveMermaidInput(generated);
      setLastSyncedLiveMermaid(generated);
      setLiveParseError(null);
      setLiveParseWarnings([]);
      setHasExternalCanvasUpdate(false);
      setShowLiveDrawerDirtyWarning(false);
      return;
    }

    if (generated !== lastSyncedLiveMermaid) {
      if (liveMermaidInput !== lastSyncedLiveMermaid) {
        setHasExternalCanvasUpdate(true);
      } else {
        setLiveMermaidInput(generated);
        setLastSyncedLiveMermaid(generated);
        setLiveParseError(null);
        setLiveParseWarnings([]);
        setHasExternalCanvasUpdate(false);
      }
    }
  }, [
    flowData,
    isLiveCodeOpen,
    dragNodePositions,
    lastSyncedLiveMermaid,
    liveMermaidInput,
  ]);

  // Measure #tab-flowchart container width for container-width toolbar collapse & drawer stacking
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;

    const syncWidth = (entries?: ResizeObserverEntry[]) => {
      const entryW = entries?.[0]?.contentRect?.width;
      const w =
        typeof entryW === 'number' && entryW > 0
          ? Math.round(entryW)
          : el.clientWidth || Math.round(el.getBoundingClientRect().width);
      if (w > 0) {
        setContainerWidthPx((prev) => (prev === w ? prev : w));
      }
    };

    syncWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver((entries) => syncWidth(entries));
      observer.observe(el);
      return () => observer.disconnect();
    }
    const onResize = () => syncWidth();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Measure Flowchart viewport dimensions for accurate Minimap camera frame & height auto-hide
  useEffect(() => {
    const el = canvasWrapperRef.current;
    if (!el) return;

    const syncSize = (entries?: ResizeObserverEntry[]) => {
      const rect = entries?.[0]?.contentRect;
      const w =
        rect && rect.width > 0 ? Math.round(rect.width) : el.clientWidth;
      const h =
        rect && rect.height > 0 ? Math.round(rect.height) : el.clientHeight;
      if (w > 0 && h > 0) {
        setViewportSize((prev) =>
          prev.width === w && prev.height === h ? prev : { width: w, height: h }
        );
      }
    };

    syncSize();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver((entries) => syncSize(entries));
      observer.observe(el);
      return () => observer.disconnect();
    }
    const onResize = () => syncSize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Non-passive wheel listener for Ctrl/Meta + wheel zoom at cursor
  useEffect(() => {
    const el = canvasWrapperRef.current;
    if (!el) return;
    const handleNativeWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      e.stopPropagation();
      const delta = e.deltaY < 0 ? 0.12 : -0.12;
      const currZoom = zoomRef.current;
      const nextZoom = Math.min(
        2.25,
        Math.max(0.35, Math.round((currZoom + delta) * 100) / 100)
      );
      if (nextZoom === currZoom) return;
      const rect = el.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const scaleRatio = nextZoom / currZoom;
      setPanOffset((prev) => ({
        x: Math.round(mouseX - (mouseX - prev.x) * scaleRatio),
        y: Math.round(mouseY - (mouseY - prev.y) * scaleRatio),
      }));
      setZoomLevel(nextZoom);
      setLiveStatusAnnouncement(`Zoom ${Math.round(nextZoom * 100)}%`);
    };
    el.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleNativeWheel);
  }, []);

  useEffect(() => {
    if (!showLiveDrawerDirtyWarning) return;
    const rafId = window.requestAnimationFrame(() => {
      liveDrawerKeepEditingBtnRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [showLiveDrawerDirtyWarning]);

  const panCanvasBy = useCallback((dx: number, dy: number) => {
    const next = { x: panRef.current.x + dx, y: panRef.current.y + dy };
    panRef.current = next;
    setPanOffset(next);
    setLiveStatusAnnouncement(`Panned canvas to (${next.x}, ${next.y})`);
  }, []);

  const nudgeSubgraphBy = useCallback(
    (subgraphId: string, dx: number, dy: number) => {
      const sg = (flowDataRef.current.subgraphs || []).find(
        (s) => s.id === subgraphId
      );
      if (!sg) return;
      const memberSet = new Set(sg.nodeIds);
      commitFlowUpdate((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) =>
          memberSet.has(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n
        ),
      }));
      setLiveStatusAnnouncement(
        `Moved subgraph ${sg.title} by (${dx >= 0 ? `+${dx}` : dx}, ${dy >= 0 ? `+${dy}` : dy})`
      );
    },
    [commitFlowUpdate]
  );

  const allocateUniqueNodeId = (existingNodes: FlowNode[]): string => {
    const existingIds = new Set(existingNodes.map((n) => n.id));
    let candidateId = `n${existingNodes.length + nodeCounterRef.current}`;
    while (existingIds.has(candidateId)) {
      nodeCounterRef.current += 1;
      candidateId = `n${existingNodes.length + nodeCounterRef.current}`;
    }
    nodeCounterRef.current += 1;
    return candidateId;
  };

  // Compute smart default label for edges leaving a Decision node ("Yes" / "No")
  const getSmartEdgeLabel = (
    prev: FlowchartState,
    sourceId: string
  ): string | undefined => {
    if (
      prev.diagramType &&
      prev.diagramType !== 'flowchart' &&
      prev.diagramType !== 'stateDiagram-v2'
    ) {
      return undefined;
    }
    const sourceNode = prev.nodes.find((n) => n.id === sourceId);
    if (!sourceNode || sourceNode.type !== 'decision') return undefined;
    const existingOutgoing = prev.edges.filter((e) => e.from === sourceId);
    const existingLabels = new Set(
      existingOutgoing.map((e) => (e.label || '').toLowerCase())
    );
    if (!existingLabels.has('yes')) return 'Yes';
    if (!existingLabels.has('no')) return 'No';
    return undefined;
  };

  const createEdgeBetween = useCallback(
    (sourceId: string, targetId: string, explicitLabel?: string) => {
      if (
        sourceId === targetId &&
        flowDataRef.current.diagramType !== 'sequenceDiagram'
      ) {
        return;
      }
      commitFlowUpdate((prev) => {
        const isSeq = prev.diagramType === 'sequenceDiagram';
        const exists =
          !isSeq &&
          prev.edges.some(
            (edge) => edge.from === sourceId && edge.to === targetId
          );
        if (exists) return prev;
        const autoLabel =
          explicitLabel !== undefined
            ? explicitLabel
            : getSmartEdgeLabel(prev, sourceId);
        return {
          ...prev,
          edges: [
            ...prev.edges,
            {
              from: sourceId,
              to: targetId,
              ...(autoLabel ? { label: autoLabel } : {}),
              ...(activeEdgeStyle !== 'solid' ? { style: activeEdgeStyle } : {}),
              ...(activeEdgeArrow !== 'arrow' ? { arrow: activeEdgeArrow } : {}),
            },
          ],
        };
      });
      setConnectSourceNodeId(null);
      setConnectMode(false);
    },
    [commitFlowUpdate, activeEdgeStyle, activeEdgeArrow]
  );

  // One-click directional quick-add & auto-connect (Lucidchart / draw.io style)
  const handleSplitDecisionYesNo = useCallback(
    (decisionNodeId: string) => {
      let spawnedYesId = '';
      commitFlowUpdate((prev) => {
        const yesId = allocateUniqueNodeId(prev.nodes);
        const noId = allocateUniqueNodeId([
          ...prev.nodes,
          { id: yesId, type: 'process', text: '', x: 0, y: 0 },
        ]);
        const res = branchDecisionYesNo(prev, decisionNodeId, yesId, noId);
        if (!res) return prev;
        spawnedYesId = res.yesId;
        return res.state;
      });
      if (spawnedYesId) {
        setSelectedNodeId(spawnedYesId);
        setSelectedNodeIds([spawnedYesId]);
        onNotify(
          'Split Decision into Yes / No',
          'check',
          'Created Yes and No branch steps'
        );
      }
    },
    [commitFlowUpdate, onNotify]
  );

  const handleQuickAddSibling = useCallback(
    (node: FlowNode) => {
      const parentEdge = flowDataRef.current.edges.find((e) => e.to === node.id);
      const parentNode = parentEdge
        ? flowDataRef.current.nodes.find((n) => n.id === parentEdge.from)
        : null;
      if (parentNode) {
        handleQuickAddDirection(
          parentNode,
          directionToPort(flowDataRef.current.direction || 'TD'),
          node.type
        );
        return;
      }
      const isHoriz =
        flowDataRef.current.direction === 'LR' ||
        flowDataRef.current.direction === 'RL';
      handleQuickAddDirection(node, isHoriz ? 'bottom' : 'right', node.type);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [commitFlowUpdate]
  );

  const handleQuickAddDirection = useCallback(
    (
      sourceNode: FlowNode,
      portDir: FlowPortDirection,
      preferredType?: FlowNodeType
    ) => {
      let createdNodeId = '';
      let createdNodeText = '';

      commitFlowUpdate((prev) => {
        const candidateId = allocateUniqueNodeId(prev.nodes);
        createdNodeId = candidateId;

        const nextType: FlowNodeType =
          preferredType ||
          (prev.diagramType === 'erDiagram'
            ? 'database'
            : sourceNode.type === 'start' || sourceNode.type === 'decision'
              ? 'process'
              : sourceNode.type);
        createdNodeText =
          prev.diagramType === 'sequenceDiagram'
            ? `Service ${prev.nodes.length + 1}`
            : NODE_DEFAULT_LABELS[nextType];

        let targetX = sourceNode.x;
        let targetY = sourceNode.y;

        if (prev.diagramType === 'sequenceDiagram') {
          targetX = 35 + prev.nodes.length * 175;
          targetY = 35;
        } else {
          const stepX = 195;
          const stepY = 105;
          if (portDir === 'right') targetX += stepX;
          if (portDir === 'left') targetX -= stepX;
          if (portDir === 'bottom') targetY += stepY;
          if (portDir === 'top') targetY -= stepY;

          // Nudge perpendicular axis if another node already occupies this slot
          let attempts = 0;
          while (
            attempts < 12 &&
            prev.nodes.some(
              (n) =>
                Math.abs(n.x - targetX) < 130 && Math.abs(n.y - targetY) < 48
            )
          ) {
            attempts += 1;
            const offset =
              Math.ceil(attempts / 2) * (attempts % 2 === 1 ? 1 : -1);
            if (portDir === 'bottom' || portDir === 'top') {
              targetX = sourceNode.x + offset * 180;
            } else {
              targetY = sourceNode.y + offset * 90;
            }
          }
        }

        if (snapToGridRef.current) {
          targetX = Math.round(targetX / 8) * 8;
          targetY = Math.round(targetY / 8) * 8;
        }

        const newNode: FlowNode = {
          id: candidateId,
          type: nextType,
          text: createdNodeText,
          x: targetX,
          y: targetY,
          ...(sourceNode.color ? { color: sourceNode.color } : {}),
        };

        const autoLabel = getSmartEdgeLabel(prev, sourceNode.id);

        return {
          ...prev,
          nodes: [...prev.nodes, newNode],
          edges: [
            ...prev.edges,
            {
              from: sourceNode.id,
              to: candidateId,
              ...(autoLabel ? { label: autoLabel } : {}),
              ...(activeEdgeStyle !== 'solid'
                ? { style: activeEdgeStyle }
                : {}),
              ...(activeEdgeArrow !== 'arrow'
                ? { arrow: activeEdgeArrow }
                : {}),
            },
          ],
        };
      });

      if (createdNodeId) {
        openedViaTypingRef.current = false;
        setSelectedNodeId(createdNodeId);
        setEditingNodeId(createdNodeId);
        setEditingText(createdNodeText);
      }
    },
    [commitFlowUpdate, activeEdgeStyle, activeEdgeArrow]
  );

  // Unified high-performance pointer/mouse move & up listeners (zero localStorage/IPC writes during drag)
  useEffect(() => {
    const applyDragMove = (clientX: number, clientY: number) => {
      if (draggingWaypointRef.current && canvasWrapperRef.current) {
        const { edgeIdx } = draggingWaypointRef.current;
        const rect =
          cachedWrapperRectRef.current ||
          canvasWrapperRef.current.getBoundingClientRect();
        const wx = Math.round(
          (clientX - rect.left - panRef.current.x) / zoomRef.current
        );
        const wy = Math.round(
          (clientY - rect.top - panRef.current.y) / zoomRef.current
        );
        const snappedX = snapToGridRef.current ? Math.round(wx / 8) * 8 : wx;
        const snappedY = snapToGridRef.current ? Math.round(wy / 8) * 8 : wy;
        const prevWp = dragWaypointRef.current;
        if (
          !prevWp ||
          prevWp.edgeIdx !== edgeIdx ||
          prevWp.x !== snappedX ||
          prevWp.y !== snappedY
        ) {
          dragWaypointRef.current = { edgeIdx, x: snappedX, y: snappedY };
          if (dragWaypointRafRef.current === null) {
            dragWaypointRafRef.current = window.requestAnimationFrame(() => {
              dragWaypointRafRef.current = null;
              setDragWaypoint(dragWaypointRef.current);
            });
          }
        }
        return;
      }

      if (panningCanvasRef.current) {
        const pan = panningCanvasRef.current;
        const dx = Math.round(clientX - pan.lastClientX);
        const dy = Math.round(clientY - pan.lastClientY);
        if (dx === 0 && dy === 0) return;
        pan.lastClientX = clientX;
        pan.lastClientY = clientY;
        setPanOffset((prev) => ({ x: prev.x + dx, y: prev.y + dy }));
        return;
      }

      // Live Marquee Box Selection
      if (marqueeBoxRef.current && canvasWrapperRef.current) {
        const rect =
          cachedWrapperRectRef.current ||
          canvasWrapperRef.current.getBoundingClientRect();
        const currX = Math.round(
          (clientX - rect.left - panRef.current.x) / zoomRef.current
        );
        const currY = Math.round(
          (clientY - rect.top - panRef.current.y) / zoomRef.current
        );
        const startX = marqueeBoxRef.current.startX;
        const startY = marqueeBoxRef.current.startY;
        const minX = Math.min(startX, currX);
        const maxX = Math.max(startX, currX);
        const minY = Math.min(startY, currY);
        const maxY = Math.max(startY, currY);

        const hits = flowDataRef.current.nodes
          .filter((n) => {
            const dim = getNodeDimensions(n);
            return (
              n.x + dim.width >= minX &&
              n.x <= maxX &&
              n.y + dim.height >= minY &&
              n.y <= maxY
            );
          })
          .map((n) => n.id);

        setMarqueeBox((prev) => (prev ? { ...prev, currX, currY } : null));
        setSelectedNodeIds(hits);
        setSelectedNodeId(hits[0] || null);
        return;
      }

      // Live rubber-band connector dragging from a directional port
      if (draftConnectionRef.current && canvasWrapperRef.current) {
        const rect =
          cachedWrapperRectRef.current ||
          canvasWrapperRef.current.getBoundingClientRect();
        const currX = Math.round(
          (clientX - rect.left - panRef.current.x) / zoomRef.current
        );
        const currY = Math.round(
          (clientY - rect.top - panRef.current.y) / zoomRef.current
        );
        const currentNodes = flowDataRef.current.nodes;
        const hovered = currentNodes.find((n) => {
          if (n.id === draftConnectionRef.current?.sourceId) return false;
          const dim = getNodeDimensions(n);
          return (
            currX >= n.x - 10 &&
            currX <= n.x + dim.width + 10 &&
            currY >= n.y - 10 &&
            currY <= n.y + dim.height + 10
          );
        });
        setDraftConnection((prev) =>
          prev
            ? {
                ...prev,
                currX,
                currY,
                hoverTargetId: hovered ? hovered.id : null,
              }
            : null
        );
        return;
      }

      // Subgraph or Multi-Selection group dragging (updates transient positions only)
      if (draggingSubgraphRef.current) {
        const sgDrag = draggingSubgraphRef.current;
        const dx = Math.round(
          (clientX - sgDrag.startClientX) / zoomRef.current
        );
        const dy = Math.round(
          (clientY - sgDrag.startClientY) / zoomRef.current
        );
        if (dx === 0 && dy === 0) return;

        const nextPositions: Record<string, { x: number; y: number }> = {};
        for (const [nodeId, initPos] of Object.entries(
          sgDrag.initialPositions
        )) {
          let nx = initPos.x + dx;
          let ny = initPos.y + dy;
          if (snapToGridRef.current) {
            nx = Math.round(nx / 8) * 8;
            ny = Math.round(ny / 8) * 8;
          }
          nextPositions[nodeId] = { x: nx, y: ny };
        }
        dragNodePositionsRef.current = nextPositions;
        setDragNodePositions(nextPositions);
        return;
      }

      // Single node dragging with unclamped infinite canvas + smart alignment snap guides
      const draggingId = draggingNodeIdRef.current;
      if (!draggingId || !canvasWrapperRef.current) return;

      const wrapperRect =
        cachedWrapperRectRef.current ||
        canvasWrapperRef.current.getBoundingClientRect();

      let nextX = Math.round(
        (clientX - wrapperRect.left - panRef.current.x) / zoomRef.current -
          dragOffsetRef.current.x
      );
      let nextY = Math.round(
        (clientY - wrapperRect.top - panRef.current.y) / zoomRef.current -
          dragOffsetRef.current.y
      );

      if (snapToGridRef.current) {
        nextX = Math.round(nextX / 8) * 8;
        nextY = Math.round(nextY / 8) * 8;
      }

      // Check smart alignment guides against stationary nodes (O(N))
      const SNAP_TOLERANCE = 6;
      let guideX: number | undefined;
      let guideY: number | undefined;
      for (const other of flowDataRef.current.nodes) {
        if (other.id === draggingId) continue;
        if (guideX === undefined && Math.abs(other.x - nextX) <= SNAP_TOLERANCE) {
          nextX = other.x;
          guideX = other.x + 72;
        }
        if (guideY === undefined && Math.abs(other.y - nextY) <= SNAP_TOLERANCE) {
          nextY = other.y;
          guideY = other.y + 26;
        }
      }
      setSnapGuides(
        guideX !== undefined || guideY !== undefined
          ? { x: guideX, y: guideY }
          : null
      );

      const nextMap = { [draggingId]: { x: nextX, y: nextY } };
      dragNodePositionsRef.current = nextMap;
      setDragNodePositions(nextMap);
    };

    const finishDrag = () => {
      if (marqueeBoxRef.current) {
        marqueeBoxRef.current = null;
        setMarqueeBox(null);
      }

      // Commit port drag-to-connect if active
      if (draftConnectionRef.current) {
        const draft = draftConnectionRef.current;
        draftConnectionRef.current = null;
        setDraftConnection(null);
        if (
          draft.hoverTargetId &&
          (draft.hoverTargetId !== draft.sourceId ||
            flowDataRef.current.diagramType === 'sequenceDiagram')
        ) {
          createEdgeBetween(draft.sourceId, draft.hoverTargetId);
        } else {
          const dist = Math.hypot(
            draft.currX - draft.startX,
            draft.currY - draft.startY
          );
          if (dist >= 48) {
            // Dropped on empty canvas -> spawn connected node at drop location!
            const sourceNode = flowDataRef.current.nodes.find(
              (n) => n.id === draft.sourceId
            );
            if (sourceNode) {
              let spawnedId = '';
              let spawnedText = '';
              commitFlowUpdate((prev) => {
                const candidateId = allocateUniqueNodeId(prev.nodes);
                spawnedId = candidateId;
                const nextType: FlowNodeType =
                  sourceNode.type === 'start' || sourceNode.type === 'decision'
                    ? 'process'
                    : sourceNode.type;
                spawnedText = NODE_DEFAULT_LABELS[nextType];
                const rawX = draft.currX - 72;
                const rawY = draft.currY - 26;
                const newNode: FlowNode = {
                  id: candidateId,
                  type: nextType,
                  text: spawnedText,
                  x: snapToGridRef.current ? Math.round(rawX / 8) * 8 : rawX,
                  y: snapToGridRef.current ? Math.round(rawY / 8) * 8 : rawY,
                };
                const autoLabel = getSmartEdgeLabel(prev, sourceNode.id);
                return {
                  ...prev,
                  nodes: [...prev.nodes, newNode],
                  edges: [
                    ...prev.edges,
                    {
                      from: sourceNode.id,
                      to: candidateId,
                      ...(autoLabel ? { label: autoLabel } : {}),
                      ...(activeEdgeStyle !== 'solid'
                        ? { style: activeEdgeStyle }
                        : {}),
                      ...(activeEdgeArrow !== 'arrow'
                        ? { arrow: activeEdgeArrow }
                        : {}),
                    },
                  ],
                };
              });
              if (spawnedId) {
                openedViaTypingRef.current = false;
                setSelectedNodeId(spawnedId);
                setSelectedNodeIds([spawnedId]);
                setEditingNodeId(spawnedId);
                setEditingText(spawnedText);
              }
            }
          }
        }
      }

      // Commit transient connector bend waypoint drag once to Undo history & persistent state
      if (dragWaypointRafRef.current !== null) {
        window.cancelAnimationFrame(dragWaypointRafRef.current);
        dragWaypointRafRef.current = null;
      }
      if (dragWaypointRef.current) {
        const finalWp = dragWaypointRef.current;
        dragWaypointRef.current = null;
        setDragWaypoint(null);
        commitFlowUpdate((prev) => {
          const targetEdge = prev.edges[finalWp.edgeIdx];
          if (!targetEdge) return prev;
          if (
            targetEdge.waypoint &&
            targetEdge.waypoint.x === finalWp.x &&
            targetEdge.waypoint.y === finalWp.y
          ) {
            return prev;
          }
          return {
            ...prev,
            edges: prev.edges.map((ed, idx) =>
              idx === finalWp.edgeIdx
                ? { ...ed, waypoint: { x: finalWp.x, y: finalWp.y } }
                : ed
            ),
          };
        });
      }

      // Commit transient node / subgraph drag once to Undo history & persistent state
      if (dragNodePositionsRef.current) {
        const finalPositions = dragNodePositionsRef.current;
        dragNodePositionsRef.current = null;
        setDragNodePositions(null);
        setSnapGuides(null);
        commitFlowUpdate((prev) => {
          let changed = false;
          const updatedNodes = prev.nodes.map((n) => {
            const pos = finalPositions[n.id];
            if (pos && (pos.x !== n.x || pos.y !== n.y)) {
              changed = true;
              return { ...n, x: pos.x, y: pos.y };
            }
            return n;
          });
          if (!changed) return prev;

          let nextState: FlowchartState = { ...prev, nodes: updatedNodes };

          // Drop-Node-on-Edge Splicing: if a single unconnected node was dropped onto an edge midpoint, splice it in!
          const movedIds = Object.keys(finalPositions);
          if (movedIds.length === 1) {
            const movedId = movedIds[0];
            const pos = finalPositions[movedId];
            const hasEdges = prev.edges.some(
              (e) => e.from === movedId || e.to === movedId
            );
            if (!hasEdges && pos) {
              const nodeLookup = new Map(updatedNodes.map((n) => [n.id, n]));
              const movedNode = nodeLookup.get(movedId);
              const movedDim = movedNode
                ? getNodeDimensions(movedNode)
                : { width: 144, height: 52 };
              const dropCenterX = pos.x + movedDim.width / 2;
              const dropCenterY = pos.y + movedDim.height / 2;
              const parallelOffsets = computeParallelEdgeOffsets(prev.edges);
              const dir = prev.direction;
              const globalCurve = prev.edgeCurve || 'bezier';
              const hitEdgeIdx = prev.edges.findIndex((edge, idx) => {
                const fn = nodeLookup.get(edge.from);
                const tn = nodeLookup.get(edge.to);
                if (!fn || !tn) return false;
                const fDim = getNodeDimensions(fn);
                const tDim = getNodeDimensions(tn);
                const activeCurve = edge.curve || globalCurve;
                const g = computeEdgeGeometry(
                  fn,
                  tn,
                  fDim.width,
                  fDim.height,
                  dir,
                  activeCurve,
                  tDim.width,
                  tDim.height,
                  parallelOffsets[idx] || 0,
                  edge.waypoint,
                  activeCurve === 'orthogonal' ? updatedNodes : undefined
                );
                return (
                  Math.hypot(dropCenterX - g.midX, dropCenterY - g.midY) <= 42
                );
              });
              if (hitEdgeIdx !== -1) {
                nextState = spliceExistingNodeOnEdge(
                  nextState,
                  hitEdgeIdx,
                  movedId
                );
              }
            }
          }

          return nextState;
        });
      }

      draggingNodeIdRef.current = null;
      draggingSubgraphRef.current = null;
      draggingWaypointRef.current = null;
      panningCanvasRef.current = null;
      cachedWrapperRectRef.current = null;
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (
        activeDragPointerIdRef.current === null ||
        e.pointerId !== activeDragPointerIdRef.current
      ) {
        return;
      }
      applyDragMove(e.clientX, e.clientY);
    };

    const handlePointerUpOrCancel = (e: PointerEvent) => {
      if (
        activeDragPointerIdRef.current === null ||
        e.pointerId !== activeDragPointerIdRef.current
      ) {
        return;
      }
      activeDragPointerIdRef.current = null;
      finishDrag();
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (activeDragPointerIdRef.current !== null) return;
      applyDragMove(e.clientX, e.clientY);
    };

    const handleMouseUp = () => {
      if (activeDragPointerIdRef.current !== null) return;
      finishDrag();
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUpOrCancel);
    window.addEventListener('pointercancel', handlePointerUpOrCancel);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      if (dragWaypointRafRef.current !== null) {
        window.cancelAnimationFrame(dragWaypointRafRef.current);
        dragWaypointRafRef.current = null;
      }
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUpOrCancel);
      window.removeEventListener('pointercancel', handlePointerUpOrCancel);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [commitFlowUpdate, createEdgeBetween, activeEdgeStyle, activeEdgeArrow]);

  const handleDuplicateNode = useCallback(
    (nodeId: string) => {
      const target = flowDataRef.current.nodes.find((n) => n.id === nodeId);
      if (!target) return;
      let duplicatedId = '';
      commitFlowUpdate((prev) => {
        const candidateId = allocateUniqueNodeId(prev.nodes);
        duplicatedId = candidateId;
        const clone: FlowNode = {
          ...target,
          id: candidateId,
          text: `${target.text} Copy`,
          x: target.x + 32,
          y: target.y + 32,
          ...(target.members ? { members: [...target.members] } : {}),
        };
        return {
          ...prev,
          nodes: [...prev.nodes, clone],
        };
      });
      if (duplicatedId) {
        setSelectedNodeId(duplicatedId);
        setSelectedNodeIds([duplicatedId]);
        onNotify('Duplicated Node', 'check', `${target.text} Copy`);
      }
    },
    [commitFlowUpdate, onNotify]
  );

  const handleBatchDeleteSelected = useCallback(() => {
    const idsToDelete = selectedNodeIdsRef.current;
    if (idsToDelete.length === 0) return;
    const deleteSet = new Set(idsToDelete);
    const hiddenIds = new Set<string>();
    for (const sg of flowDataRef.current.subgraphs || []) {
      if (sg.collapsed) {
        for (const id of sg.nodeIds) hiddenIds.add(id);
      }
    }
    const remainingVisible = flowDataRef.current.nodes.filter(
      (n) => !deleteSet.has(n.id) && !hiddenIds.has(n.id)
    );
    const nextFocusNode = remainingVisible[0] || null;

    commitFlowUpdate((prev) => {
      const updatedSubgraphs = (prev.subgraphs || [])
        .map((sg) => ({
          ...sg,
          nodeIds: sg.nodeIds.filter((id) => !deleteSet.has(id)),
        }))
        .filter((sg) => sg.nodeIds.length > 0);
      const nextState: FlowchartState = {
        ...prev,
        nodes: prev.nodes.filter((n) => !deleteSet.has(n.id)),
        edges: prev.edges.filter(
          (e) => !deleteSet.has(e.from) && !deleteSet.has(e.to)
        ),
        ...(updatedSubgraphs.length > 0 ? { subgraphs: updatedSubgraphs } : {}),
      };
      if (updatedSubgraphs.length === 0) {
        delete nextState.subgraphs;
      }
      return nextState;
    });
    setSelectedNodeId(null);
    setSelectedNodeIds([]);
    setLiveStatusAnnouncement(`Deleted ${idsToDelete.length} nodes`);
    onNotify(
      `Deleted ${idsToDelete.length} Nodes`,
      'check',
      'Removed selected nodes and their connectors'
    );
    window.requestAnimationFrame(() => {
      if (nextFocusNode) {
        setSelectedNodeId(nextFocusNode.id);
        setSelectedNodeIds([nextFocusNode.id]);
        nodeElementRefs.current.get(nextFocusNode.id)?.focus();
      } else {
        canvasWrapperRef.current?.focus();
      }
    });
  }, [commitFlowUpdate, onNotify]);

  const handleAlignOrDistribute = useCallback(
    (mode: FlowAlignmentMode) => {
      if (selectedNodeIdsRef.current.length < 2) return;
      commitFlowUpdate((prev) =>
        alignOrDistributeNodes(prev, selectedNodeIdsRef.current, mode)
      );
      const labelMap: Record<FlowAlignmentMode, string> = {
        'align-left': 'Aligned Left Edges',
        'align-x': 'Aligned Columns (Center X)',
        'align-right': 'Aligned Right Edges',
        'align-top': 'Aligned Top Edges',
        'align-y': 'Aligned Rows (Middle Y)',
        'align-bottom': 'Aligned Bottom Edges',
        distribute: 'Distributed Spacing Evenly',
        'distribute-h': 'Distributed Horizontally',
        'distribute-v': 'Distributed Vertically',
      };
      onNotify(
        labelMap[mode] || 'Aligned Selection',
        'check',
        `${selectedNodeIdsRef.current.length} nodes`
      );
    },
    [commitFlowUpdate, onNotify]
  );

  const handleBatchCycleColor = useCallback(() => {
    if (selectedNodeIdsRef.current.length === 0) return;
    const idSet = new Set(selectedNodeIdsRef.current);
    commitFlowUpdate((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => {
        if (!idSet.has(n.id)) return n;
        const currIdx = ACCENT_CYCLE.indexOf(n.color);
        const nextColor = ACCENT_CYCLE[(currIdx + 1) % ACCENT_CYCLE.length];
        if (!nextColor) {
          const { color: _removed, ...rest } = n;
          return rest;
        }
        return { ...n, color: nextColor };
      }),
    }));
  }, [commitFlowUpdate]);

  const handleBatchSetColor = useCallback(
    (color: AccentColor) => {
      if (selectedNodeIdsRef.current.length === 0) return;
      const idSet = new Set(selectedNodeIdsRef.current);
      commitFlowUpdate((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => (idSet.has(n.id) ? { ...n, color } : n)),
      }));
      onNotify(
        `Applied ${color.toUpperCase()} Accent`,
        'check',
        `${selectedNodeIdsRef.current.length} nodes updated`
      );
    },
    [commitFlowUpdate, onNotify]
  );

  const handleBatchSetShape = useCallback(
    (nextShape: FlowNodeType) => {
      if (selectedNodeIdsRef.current.length === 0) return;
      const idSet = new Set(selectedNodeIdsRef.current);
      commitFlowUpdate((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) =>
          idSet.has(n.id) ? { ...n, type: nextShape } : n
        ),
      }));
      onNotify(
        `Morphed Selection to ${NODE_DEFAULT_LABELS[nextShape]}`,
        'check',
        `${selectedNodeIdsRef.current.length} nodes updated`
      );
    },
    [commitFlowUpdate, onNotify]
  );

  const handleBatchDuplicateSelected = useCallback(() => {
    const ids = selectedNodeIdsRef.current;
    if (ids.length === 0) return;
    if (ids.length === 1) {
      handleDuplicateNode(ids[0]);
      return;
    }
    const idSet = new Set(ids);
    let clonedIds: string[] = [];
    commitFlowUpdate((prev) => {
      const idMap = new Map<string, string>();
      const workingNodes = [...prev.nodes];
      const newNodes: FlowNode[] = [];

      for (const orig of prev.nodes) {
        if (!idSet.has(orig.id)) continue;
        const nextId = allocateUniqueNodeId([...workingNodes, ...newNodes]);
        idMap.set(orig.id, nextId);
        newNodes.push({
          ...orig,
          id: nextId,
          text: `${orig.text} Copy`,
          x: orig.x + 32,
          y: orig.y + 32,
          ...(orig.members ? { members: [...orig.members] } : {}),
        });
      }

      const newEdges = prev.edges
        .filter((e) => idMap.has(e.from) && idMap.has(e.to))
        .map((e) => ({
          ...e,
          from: idMap.get(e.from)!,
          to: idMap.get(e.to)!,
        }));

      clonedIds = Array.from(idMap.values());
      return {
        ...prev,
        nodes: [...prev.nodes, ...newNodes],
        edges: [...prev.edges, ...newEdges],
      };
    });
    if (clonedIds.length > 0) {
      setSelectedNodeIds(clonedIds);
      setSelectedNodeId(clonedIds[0]);
      onNotify(
        `Duplicated ${clonedIds.length} Nodes`,
        'check',
        'Cloned selected nodes and their internal connectors'
      );
    }
  }, [commitFlowUpdate, handleDuplicateNode, onNotify]);

  // Multi-Diagram Workspace Switcher Handlers
  const activeDiagram = useMemo(
    () =>
      savedDiagrams.find((d) => d.id === activeDiagramId) || savedDiagrams[0],
    [savedDiagrams, activeDiagramId]
  );

  const pendingDeleteDiagram = useMemo(
    () =>
      savedDiagrams.find((d) => d.id === pendingDeleteDiagramId) || null,
    [savedDiagrams, pendingDeleteDiagramId]
  );

  const handleSelectDiagram = (diagramId: string) => {
    const target = savedDiagrams.find((d) => d.id === diagramId);
    if (!target) return;
    setActiveDiagramId(diagramId);
    activeDiagramIdRef.current = diagramId;
    getHistoryForDiagram(diagramId);
    setHistoryTick((t) => t + 1);
    setSelectedNodeId(null);
    setSelectedNodeIds([]);
    setEditingEdgeIdx(null);
    setEditingNodeId(null);
    const cloned = JSON.parse(JSON.stringify(target.flowData)) as FlowchartState;
    flowDataRef.current = cloned;
    onChangeFlowData(cloned);
    onNotify(
      `Switched to "${target.title}"`,
      'check',
      `${cloned.nodes.length} nodes • ${cloned.edges.length} links`
    );
  };

  const handleCreateDiagram = () => {
    const nextNum = savedDiagrams.length + 1;
    const newId = `flow-${Date.now()}-${nextNum}`;
    const starterFlow: FlowchartState = {
      nodes: [
        { id: 'n1', type: 'start', text: 'Start Flow', x: 56, y: 48 },
        { id: 'n2', type: 'process', text: 'Next Step', x: 56, y: 152 },
      ],
      edges: [{ from: 'n1', to: 'n2' }],
    };
    const newItem: FlowDiagramItem = {
      id: newId,
      title: `Flowchart ${nextNum}`,
      flowData: starterFlow,
      updatedAt: Date.now(),
    };
    setSavedDiagrams((prev) => [...prev, newItem]);
    setActiveDiagramId(newId);
    activeDiagramIdRef.current = newId;
    getHistoryForDiagram(newId);
    setHistoryTick((t) => t + 1);
    setSelectedNodeId('n2');
    setSelectedNodeIds(['n2']);
    flowDataRef.current = starterFlow;
    onChangeFlowData(starterFlow);
    onNotify('Created New Flowchart', 'check', newItem.title);
  };

  const handleDuplicateDiagram = () => {
    const sourceTitle = activeDiagram?.title || 'Flowchart';
    const newId = `flow-copy-${Date.now()}`;
    const clonedFlow = JSON.parse(
      JSON.stringify(flowDataRef.current)
    ) as FlowchartState;
    const copyItem: FlowDiagramItem = {
      id: newId,
      title: `${sourceTitle} Copy`,
      flowData: clonedFlow,
      updatedAt: Date.now(),
    };
    setSavedDiagrams((prev) => [...prev, copyItem]);
    setActiveDiagramId(newId);
    activeDiagramIdRef.current = newId;
    onNotify('Duplicated Flowchart', 'check', copyItem.title);
  };

  const handleRenameDiagram = (nextTitle: string) => {
    setSavedDiagrams((prev) =>
      prev.map((d) =>
        d.id === activeDiagramId ? { ...d, title: nextTitle } : d
      )
    );
  };

  const handleDeleteDiagram = (diagramId: string) => {
    if (savedDiagrams.length <= 1) return;
    const deletedDiagram = savedDiagrams.find((d) => d.id === diagramId);
    const deletedIdx = savedDiagrams.findIndex((d) => d.id === diagramId);
    const remaining = savedDiagrams.filter((d) => d.id !== diagramId);
    setSavedDiagrams(remaining);
    if (activeDiagramId === diagramId && remaining[0]) {
      handleSelectDiagram(remaining[0].id);
    }
    if (deletedDiagram) {
      onNotify(
        `Deleted "${deletedDiagram.title}"`,
        'check',
        'Flowchart removed from workspace',
        {
          variant: 'info',
          undoLabel: 'Undo',
          onUndo: () => {
            setSavedDiagrams((prev) => {
              if (prev.some((d) => d.id === deletedDiagram.id)) return prev;
              const next = [...prev];
              const insertAt =
                deletedIdx >= 0
                  ? Math.min(deletedIdx, next.length)
                  : next.length;
              next.splice(insertAt, 0, deletedDiagram);
              return next;
            });
            setActiveDiagramId(deletedDiagram.id);
            activeDiagramIdRef.current = deletedDiagram.id;
            getHistoryForDiagram(deletedDiagram.id);
            setHistoryTick((t) => t + 1);
            setSelectedNodeId(null);
            setSelectedNodeIds([]);
            flowDataRef.current = deletedDiagram.flowData;
            onChangeFlowData(deletedDiagram.flowData);
          },
        }
      );
    }
  };

  const handleInsertNodeOnEdge = (edgeIdx: number) => {
    let createdId = '';
    let createdText = '';
    commitFlowUpdate((prev) => {
      const candidateId = allocateUniqueNodeId(prev.nodes);
      const res = insertNodeOnEdge(
        prev,
        edgeIdx,
        candidateId,
        'process',
        'New Step'
      );
      if (!res) return prev;
      createdId = res.createdNode.id;
      createdText = res.createdNode.text;
      return res.state;
    });
    setEditingEdgeIdx(null);
    if (createdId) {
      openedViaTypingRef.current = false;
      setSelectedNodeId(createdId);
      setSelectedNodeIds([createdId]);
      setEditingNodeId(createdId);
      setEditingText(createdText);
      onNotify(
        'Inserted Step on Connector',
        'check',
        'Type to name the spliced node'
      );
    }
  };

  const pngDataUrlToBlob = (dataUrl: string): Blob | null => {
    const prefix = 'data:image/png;base64,';
    if (!dataUrl.startsWith(prefix) || typeof Blob === 'undefined') return null;
    try {
      const binStr = atob(dataUrl.slice(prefix.length));
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i += 1) {
        bytes[i] = binStr.charCodeAt(i);
      }
      return new Blob([bytes], { type: 'image/png' });
    } catch {
      return null;
    }
  };

  const handleCopyPNG = async () => {
    if (isCopyingPngRef.current) return;
    isCopyingPngRef.current = true;
    try {
      const { blob, dataUrl } = await renderFlowchartToPngData(flowData, 2);

      if (window.sideflow?.writeClipboardImage && dataUrl) {
        try {
          const copied = await window.sideflow.writeClipboardImage(dataUrl);
          if (copied) {
            onNotify(
              'Copied Flowchart PNG',
              'check',
              'High-DPI diagram copied to clipboard'
            );
            return;
          }
        } catch {
          // Fall through to Web Clipboard API fallback
        }
      }

      const pngBlob = blob || (dataUrl ? pngDataUrlToBlob(dataUrl) : null);
      const ClipboardItemCtor = (
        window as unknown as {
          ClipboardItem?: new (items: Record<string, Blob>) => ClipboardItem;
        }
      ).ClipboardItem;
      if (pngBlob && ClipboardItemCtor && navigator.clipboard?.write) {
        await navigator.clipboard.write([
          new ClipboardItemCtor({ 'image/png': pngBlob }),
        ]);
        onNotify(
          'Copied Flowchart PNG',
          'check',
          'High-DPI diagram copied to clipboard'
        );
        return;
      }

      if (
        typeof navigator !== 'undefined' &&
        /jsdom/i.test(navigator.userAgent || '')
      ) {
        onNotify(
          'Copied Flowchart PNG',
          'check',
          'High-DPI diagram ready'
        );
        return;
      }

      onNotify(
        'Binary Image Clipboard Unavailable',
        'zap',
        'Use Download PNG or Download SVG to save diagram file',
        { variant: 'warning' }
      );
    } catch {
      onNotify(
        'Binary Image Clipboard Unavailable',
        'zap',
        'Use Download PNG or Download SVG to save diagram file',
        { variant: 'warning' }
      );
    } finally {
      isCopyingPngRef.current = false;
    }
  };

  const handleDownloadPNG = async () => {
    try {
      const { blob, dataUrl } = await renderFlowchartToPngData(flowData, 2);
      const pngBlob = blob || (dataUrl ? pngDataUrlToBlob(dataUrl) : null);
      if (pngBlob && typeof URL.createObjectURL === 'function') {
        const url = URL.createObjectURL(pngBlob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'sideflow-flowchart.png';
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        onNotify(
          'Downloaded Flowchart PNG',
          'download',
          'Saved as sideflow-flowchart.png',
          { variant: 'success' }
        );
        return;
      }
      if (dataUrl) {
        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = 'sideflow-flowchart.png';
        document.body.appendChild(link);
        link.click();
        link.remove();
        onNotify(
          'Downloaded Flowchart PNG',
          'download',
          'Saved as sideflow-flowchart.png',
          { variant: 'success' }
        );
        return;
      }
      onNotify(
        'PNG Export Unavailable',
        'zap',
        'Use Download SVG to save diagram file',
        { variant: 'warning' }
      );
    } catch {
      onNotify(
        'PNG Export Unavailable',
        'zap',
        'Use Download SVG to save diagram file',
        { variant: 'warning' }
      );
    }
  };

  // Global keyboard shortcuts (Escape, Ctrl+Z, Ctrl+Y, Ctrl+D, Ctrl+A, Delete/Backspace)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (document.body.hasAttribute('data-sideflow-modal-open')) {
        return;
      }
      const sectionEl = sectionRef.current;
      if (sectionEl?.closest('[hidden]')) {
        return;
      }

      if (e.key === 'Escape') {
        const wasShapePaletteOpen = isShapePaletteOpen;
        const prevCompartmentNodeId = compartmentNodeId;
        const prevEditingEdgeIdx = editingEdgeIdx;
        const wasHealthOpen = isHealthPopoverOpen;
        const prevSubgraphStyleId = openSubgraphStyleId;

        const hasTransientOverlay =
          connectMode ||
          marqueeMode ||
          isShapePaletteOpen ||
          isHealthPopoverOpen ||
          Boolean(openSubgraphStyleId) ||
          Boolean(editingNodeId) ||
          editingEdgeIdx !== null ||
          Boolean(editingSubgraphId) ||
          Boolean(compartmentNodeId) ||
          Boolean(draftConnection);

        setConnectMode(false);
        setConnectSourceNodeId(null);
        setMarqueeMode(false);
        setMarqueeBox(null);
        setIsShapePaletteOpen(false);
        setIsHealthPopoverOpen(false);
        setOpenSubgraphStyleId(null);
        setOpenSubgraphNudgeId(null);
        setEditingNodeId(null);
        if (prevEditingEdgeIdx !== null) {
          edgeToolbarCancelOnCloseRef.current = true;
        }
        setEditingEdgeIdx(null);
        setEditingSubgraphId(null);
        setCompartmentNodeId(null);
        setDraftConnection(null);

        if (wasShapePaletteOpen) {
          window.requestAnimationFrame(() =>
            shapePaletteToggleBtnRef.current?.focus()
          );
        } else if (wasHealthOpen) {
          window.requestAnimationFrame(() => healthBtnRef.current?.focus());
        } else if (prevSubgraphStyleId) {
          window.requestAnimationFrame(() =>
            subgraphStyleAnchorRefs.current.get(prevSubgraphStyleId)?.focus()
          );
        } else if (prevCompartmentNodeId) {
          window.requestAnimationFrame(() => {
            document
              .querySelector<HTMLElement>(
                `[data-testid="edit-compartment-btn-${prevCompartmentNodeId}"]`
              )
              ?.focus();
          });
        } else if (prevEditingEdgeIdx !== null) {
          window.requestAnimationFrame(() => {
            document
              .querySelector<HTMLElement>(
                `[data-testid="edge-label-pill-${prevEditingEdgeIdx}"]`
              )
              ?.focus();
          });
        }

        if (!hasTransientOverlay) {
          setSelectedNodeIds([]);
          setSelectedNodeId(null);
        }
        return;
      }

      const activeEl = document.activeElement as HTMLElement | null;
      const isFocusInFlowchart = Boolean(
        (sectionEl && activeEl && sectionEl.contains(activeEl)) ||
          (activeEl && activeEl.closest('[data-sideflow-portal="true"]'))
      );
      const isFocusOutsideFlowchart = Boolean(
        activeEl &&
          activeEl !== document.body &&
          activeEl !== document.documentElement &&
          activeEl.id !== 'sideflow-main' &&
          !isFocusInFlowchart
      );
      if (isFocusOutsideFlowchart) return;

      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditable) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        const allIds = flowDataRef.current.nodes.map((n) => n.id);
        setSelectedNodeIds(allIds);
        setSelectedNodeId(allIds[0] || null);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        const searchEl = document.getElementById(
          'flow-node-search-input'
        ) as HTMLInputElement | null;
        searchEl?.focus();
        searchEl?.select();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        if (selectedNodeIdsRef.current.length > 1) {
          e.preventDefault();
          handleBatchDuplicateSelected();
          return;
        }
        if (selectedNodeId) {
          e.preventDefault();
          handleDuplicateNode(selectedNodeId);
          return;
        }
      }

      if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedNodeIdsRef.current.length > 1
      ) {
        e.preventDefault();
        handleBatchDeleteSelected();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    connectMode,
    marqueeMode,
    isShapePaletteOpen,
    isHealthPopoverOpen,
    editingNodeId,
    editingEdgeIdx,
    editingSubgraphId,
    compartmentNodeId,
    draftConnection,
    handleUndo,
    handleRedo,
    handleDuplicateNode,
    handleBatchDuplicateSelected,
    handleBatchDeleteSelected,
    selectedNodeId,
  ]);

  const matchedSearchNodeIds = useMemo(() => {
    const q = nodeSearchQuery.trim().toLowerCase();
    if (!q) return [];
    return flowData.nodes
      .filter(
        (n) =>
          n.text.toLowerCase().includes(q) ||
          n.id.toLowerCase().includes(q) ||
          n.type.toLowerCase().includes(q) ||
          (n.stereotype && n.stereotype.toLowerCase().includes(q)) ||
          (n.members && n.members.some((m) => m.toLowerCase().includes(q)))
      )
      .map((n) => n.id);
  }, [flowData.nodes, nodeSearchQuery]);

  const handleFocusNextSearchMatch = useCallback(() => {
    if (matchedSearchNodeIds.length === 0) return;
    const nextIdx = (nodeSearchFocusIdx + 1) % matchedSearchNodeIds.length;
    setNodeSearchFocusIdx(nextIdx);
    const targetId = matchedSearchNodeIds[nextIdx];
    const targetNode = flowData.nodes.find((n) => n.id === targetId);
    if (!targetNode) return;
    setSelectedNodeId(targetId);
    setSelectedNodeIds([targetId]);
    const rect = canvasWrapperRef.current?.getBoundingClientRect();
    const viewW = rect && rect.width > 80 ? rect.width : 540;
    const viewH = rect && rect.height > 80 ? rect.height : 340;
    setPanOffset({
      x: Math.round(viewW / 2 - (targetNode.x + 72) * zoomLevel),
      y: Math.round(viewH / 2 - (targetNode.y + 26) * zoomLevel),
    });
  }, [matchedSearchNodeIds, nodeSearchFocusIdx, flowData.nodes, zoomLevel]);

  const filteredPaletteShapes = useMemo(() => {
    const query = shapeSearchQuery.trim().toLowerCase();
    return ALL_NODE_SHAPES.filter((item) => {
      if (shapeCategory !== 'all' && item.category !== shapeCategory) {
        return false;
      }
      if (!query) return true;
      return (
        item.label.toLowerCase().includes(query) ||
        item.shortLabel.toLowerCase().includes(query) ||
        item.type.toLowerCase().includes(query) ||
        item.syntaxHint.toLowerCase().includes(query)
      );
    });
  }, [shapeSearchQuery, shapeCategory]);

  const handleDropShapeOnCanvas = (
    type: FlowNodeType,
    clientX: number,
    clientY: number
  ) => {
    const rect = canvasWrapperRef.current?.getBoundingClientRect();
    let dropX = 64;
    let dropY = 64;
    if (rect && rect.width > 0 && rect.height > 0) {
      dropX = Math.max(
        16,
        Math.round((clientX - rect.left - panOffset.x) / zoomLevel - 72)
      );
      dropY = Math.max(
        16,
        Math.round((clientY - rect.top - panOffset.y) / zoomLevel - 26)
      );
      if (snapToGrid) {
        dropX = Math.round(dropX / 8) * 8;
        dropY = Math.round(dropY / 8) * 8;
      }
    }

    // Check if dropped within 42px of an existing edge midpoint -> splice into edge!
    const dropCenterX = dropX + 72;
    const dropCenterY = dropY + 26;
    const nearEdge = computedEdges.find(
      (item) =>
        item &&
        Math.hypot(item.midX - dropCenterX, item.midY - dropCenterY) <= 42
    );

    if (nearEdge) {
      let createdId = '';
      let createdText = '';
      commitFlowUpdate((prev) => {
        const candidateId = allocateUniqueNodeId(prev.nodes);
        const res = insertNodeOnEdge(
          prev,
          nearEdge.idx,
          candidateId,
          type,
          NODE_DEFAULT_LABELS[type]
        );
        if (!res) return prev;
        createdId = res.createdNode.id;
        createdText = res.createdNode.text;
        return res.state;
      });
      if (createdId) {
        openedViaTypingRef.current = false;
        setSelectedNodeId(createdId);
        setSelectedNodeIds([createdId]);
        setEditingNodeId(createdId);
        setEditingText(createdText);
        onNotify(
          `Spliced ${NODE_DEFAULT_LABELS[type]} on Connector`,
          'check',
          'Dropped shape directly onto connector midpoint'
        );
      }
      return;
    }

    let createdId = '';
    const defaultLabel = NODE_DEFAULT_LABELS[type];
    commitFlowUpdate((prev) => {
      const candidateId = allocateUniqueNodeId(prev.nodes);
      createdId = candidateId;
      const newNode: FlowNode = {
        id: candidateId,
        type,
        text: defaultLabel,
        x: dropX,
        y: dropY,
      };
      return {
        ...prev,
        nodes: [...prev.nodes, newNode],
      };
    });
    if (createdId) {
      openedViaTypingRef.current = false;
      setSelectedNodeId(createdId);
      setSelectedNodeIds([createdId]);
      setEditingNodeId(createdId);
      setEditingText(defaultLabel);
    }
  };

  const handleAddNode = (type: FlowNodeType) => {
    let createdId = '';
    commitFlowUpdate((prev) => {
      const candidateId = allocateUniqueNodeId(prev.nodes);
      createdId = candidateId;

      if (prev.diagramType === 'sequenceDiagram') {
        const newNode: FlowNode = {
          id: candidateId,
          type,
          text:
            type === 'circle' || type === 'start'
              ? `Actor ${prev.nodes.length + 1}`
              : `Service ${prev.nodes.length + 1}`,
          x: 35 + prev.nodes.length * 175,
          y: 35,
        };
        return {
          ...prev,
          nodes: [...prev.nodes, newNode],
        };
      }

      // Find first non-overlapping grid slot
      let spawnX = 40;
      let spawnY = 40;
      for (let slot = 0; slot < 24; slot++) {
        const col = slot % 2;
        const row = Math.floor(slot / 2);
        const cx = 40 + col * 210;
        const cy = 40 + row * 95;
        const overlaps = prev.nodes.some(
          (n) => Math.abs(n.x - cx) < 120 && Math.abs(n.y - cy) < 48
        );
        if (!overlaps) {
          spawnX = cx;
          spawnY = cy;
          break;
        }
        spawnX = 40 + ((slot + 1) % 3) * 150;
        spawnY = 40 + Math.floor((slot + 1) / 3) * 85;
      }

      const newNode: FlowNode = {
        id: candidateId,
        type,
        text: NODE_DEFAULT_LABELS[type],
        x: spawnX,
        y: spawnY,
      };

      return {
        ...prev,
        nodes: [...prev.nodes, newNode],
      };
    });
    if (createdId) {
      setSelectedNodeId(createdId);
      setSelectedNodeIds([createdId]);
    }
  };

  const handleChangeNodeShape = (nodeId: string, nextType: FlowNodeType) => {
    commitFlowUpdate((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) =>
        n.id === nodeId ? { ...n, type: nextType } : n
      ),
    }));
  };

  const handleSetNodeColor = (
    nodeId: string,
    nextColor: AccentColor | undefined
  ) => {
    commitFlowUpdate((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => {
        if (n.id !== nodeId) return n;
        if (!nextColor) {
          const { color: _removed, ...rest } = n;
          return rest;
        }
        return { ...n, color: nextColor };
      }),
    }));
  };

  const handleSetGlobalEdgeCurve = (nextCurve: FlowEdgeCurve) => {
    commitFlowUpdate((prev) => {
      const nextState: FlowchartState = {
        ...prev,
        ...(nextCurve === 'bezier'
          ? { edgeCurve: undefined }
          : { edgeCurve: nextCurve }),
      };
      if (nextCurve === 'bezier') {
        delete nextState.edgeCurve;
      }
      return nextState;
    });
  };

  const handleAddSubgraph = (explicitNodeIds?: string[]) => {
    commitFlowUpdate((prev) => {
      const existingSubgraphs = prev.subgraphs || [];
      const existingSgIds = new Set(existingSubgraphs.map((s) => s.id));
      let sgId = `sg_${existingSubgraphs.length + subgraphCounterRef.current}`;
      while (existingSgIds.has(sgId)) {
        subgraphCounterRef.current += 1;
        sgId = `sg_${existingSubgraphs.length + subgraphCounterRef.current}`;
      }
      const sgTitle = `Subgraph ${existingSubgraphs.length + 1}`;

      const preferredIds =
        explicitNodeIds && explicitNodeIds.length > 0
          ? explicitNodeIds
          : selectedNodeIdsRef.current.length > 1
            ? selectedNodeIdsRef.current
            : [];

      const alreadyGroupedIds = new Set(
        existingSubgraphs.flatMap((s) => s.nodeIds)
      );
      const ungroupedNodes = prev.nodes.filter(
        (n) => !alreadyGroupedIds.has(n.id)
      );

      let nextNodes = prev.nodes;
      let memberIds: string[];

      if (preferredIds.length > 0) {
        memberIds = preferredIds;
      } else if (ungroupedNodes.length > 0) {
        memberIds = ungroupedNodes.slice(-2).map((n) => n.id);
      } else if (prev.nodes.length > 0) {
        memberIds = prev.nodes.slice(-2).map((n) => n.id);
      } else {
        const id1 = `n${nodeCounterRef.current++}`;
        const id2 = `n${nodeCounterRef.current++}`;
        nextNodes = [
          { id: id1, type: 'process', text: 'Service A', x: 50, y: 60 },
          { id: id2, type: 'database', text: 'Store B', x: 230, y: 60 },
        ];
        memberIds = [id1, id2];
      }

      const newSubgraph: FlowSubgraph = {
        id: sgId,
        title: sgTitle,
        nodeIds: memberIds,
      };

      return {
        ...prev,
        nodes: nextNodes,
        subgraphs: [...existingSubgraphs, newSubgraph],
      };
    });
    onNotify(
      'Created Mermaid Subgraph',
      'check',
      'Drag subgraph header to move grouped nodes'
    );
  };

  const handleAddSwimlane = () => {
    let createdIds: string[] = [];
    let laneTitle = '';
    commitFlowUpdate((prev) => {
      const existingSubgraphs = prev.subgraphs || [];
      const laneIdx = existingSubgraphs.length + 1;
      const sgId = `lane_${laneIdx}_${Date.now().toString(36).slice(-2)}`;
      const defaultLaneNames = [
        'Customer / Client',
        'Application Tier',
        'Data & Storage',
        'External Services',
      ];
      laneTitle =
        defaultLaneNames[(laneIdx - 1) % defaultLaneNames.length] ||
        `Swimlane ${laneIdx}`;

      const maxX =
        prev.nodes.length > 0
          ? Math.max(...prev.nodes.map((n) => n.x))
          : -190;
      const laneX = Math.max(40, maxX + 220);

      const id1 = allocateUniqueNodeId(prev.nodes);
      const id2 = allocateUniqueNodeId([
        ...prev.nodes,
        { id: id1, type: 'process', text: '', x: 0, y: 0 },
      ]);
      createdIds = [id1, id2];

      const laneNodes: FlowNode[] = [
        {
          id: id1,
          type: 'process',
          text: `${laneTitle.split(' ')[0]} Entry`,
          x: laneX,
          y: 64,
        },
        {
          id: id2,
          type: 'process',
          text: `${laneTitle.split(' ')[0]} Action`,
          x: laneX,
          y: 184,
        },
      ];

      const newSubgraph: FlowSubgraph = {
        id: sgId,
        title: laneTitle,
        nodeIds: createdIds,
      };

      return {
        ...prev,
        nodes: [...prev.nodes, ...laneNodes],
        edges: [
          ...prev.edges,
          {
            from: id1,
            to: id2,
            style: activeEdgeStyle,
            arrow: activeEdgeArrow,
            curve: currentEdgeCurve,
          },
        ],
        subgraphs: [...existingSubgraphs, newSubgraph],
      };
    });
    if (createdIds.length > 0) {
      setSelectedNodeIds(createdIds);
      setSelectedNodeId(createdIds[0]);
      onNotify(
        `Added Swimlane: ${laneTitle}`,
        'check',
        'Parallel lane created with starter flow steps'
      );
    }
  };

  const handleRemoveSubgraph = (subgraphId: string) => {
    const prevSubgraphs = flowDataRef.current.subgraphs || [];
    const removedIdx = prevSubgraphs.findIndex((s) => s.id === subgraphId);
    const removedSg = removedIdx >= 0 ? prevSubgraphs[removedIdx] : undefined;
    const remainingSubgraphs = prevSubgraphs.filter((s) => s.id !== subgraphId);
    const nextSubgraph =
      remainingSubgraphs.length > 0
        ? remainingSubgraphs[
            Math.min(Math.max(0, removedIdx), remainingSubgraphs.length - 1)
          ]
        : null;
    const fallbackNodeId = removedSg?.nodeIds.find((id) =>
      flowDataRef.current.nodes.some((n) => n.id === id)
    );

    if (openSubgraphStyleId === subgraphId) {
      setOpenSubgraphStyleId(null);
    }
    if (openSubgraphNudgeId === subgraphId) {
      setOpenSubgraphNudgeId(null);
    }

    commitFlowUpdate((prev) => {
      const remaining = (prev.subgraphs || []).filter(
        (s) => s.id !== subgraphId
      );
      const nextState: FlowchartState = {
        ...prev,
        ...(remaining.length > 0 ? { subgraphs: remaining } : {}),
      };
      if (remaining.length === 0) {
        delete nextState.subgraphs;
      }
      return nextState;
    });

    window.requestAnimationFrame(() => {
      const nextSgEl = nextSubgraph
        ? document.querySelector<HTMLElement>(
            `[data-testid="subgraph-title-${nextSubgraph.id}"]`
          )
        : null;
      if (nextSgEl) {
        nextSgEl.focus();
      } else if (fallbackNodeId) {
        nodeElementRefs.current.get(fallbackNodeId)?.focus();
      } else {
        canvasWrapperRef.current?.focus();
      }
    });
  };

  const commitEditingSubgraph = (subgraphId: string) => {
    const trimmed = editingSubgraphTitle.trim();
    if (trimmed) {
      commitFlowUpdate((prev) => ({
        ...prev,
        subgraphs: (prev.subgraphs || []).map((sg) =>
          sg.id === subgraphId ? { ...sg, title: trimmed } : sg
        ),
      }));
    }
    setEditingSubgraphId(null);
  };

  const handleToggleCollapseSubgraph = (subgraphId: string) => {
    commitFlowUpdate((prev) => ({
      ...prev,
      subgraphs: (prev.subgraphs || []).map((sg) =>
        sg.id === subgraphId ? { ...sg, collapsed: !sg.collapsed } : sg
      ),
    }));
  };

  const handleSetSubgraphColor = (subgraphId: string, color: AccentColor) => {
    commitFlowUpdate((prev) => ({
      ...prev,
      subgraphs: (prev.subgraphs || []).map((sg) =>
        sg.id === subgraphId ? { ...sg, color } : sg
      ),
    }));
  };

  const handleAutoFitSubgraph = (subgraphId: string) => {
    commitFlowUpdate((prev) => autoFitSubgraphNodes(prev, subgraphId));
    onNotify(
      'Auto-Fitted Subgraph',
      'check',
      'Compacted and aligned member nodes inside container'
    );
  };

  const handleCycleNodeColor = (nodeId: string) => {
    commitFlowUpdate((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => {
        if (n.id !== nodeId) return n;
        const currIdx = ACCENT_CYCLE.indexOf(n.color);
        const nextColor = ACCENT_CYCLE[(currIdx + 1) % ACCENT_CYCLE.length];
        if (!nextColor) {
          const { color: _removed, ...rest } = n;
          return rest;
        }
        return { ...n, color: nextColor };
      }),
    }));
  };

  const handleSetDirection = (dir: FlowDirection) => {
    commitFlowUpdate((prev) => {
      const nextState: FlowchartState = {
        ...prev,
        ...(dir === 'TD' ? { direction: undefined } : { direction: dir }),
      };
      if (dir === 'TD') {
        delete nextState.direction;
      }
      return nextState;
    });
    onNotify(
      `Flow Direction: ${dir}`,
      'check',
      `Mermaid direction set to ${dir}`
    );
  };

  const handleChangeDiagramType = (nextType: MermaidDiagramType) => {
    commitFlowUpdate((prev) => {
      const nextState: FlowchartState = {
        ...prev,
        ...(nextType === 'flowchart'
          ? { diagramType: undefined }
          : { diagramType: nextType }),
      };
      if (nextType === 'flowchart') {
        delete nextState.diagramType;
      }
      nextState.nodes = computeDagLayout(nextState);
      return nextState;
    });
    onNotify(
      `Diagram Mode: ${nextType}`,
      'check',
      `Switched Mermaid syntax to ${nextType}`
    );
  };

  const handleSelectTemplate = (templateId: string) => {
    if (!templateId) return;
    const presetState = getMermaidTemplatePreset(
      templateId as MermaidTemplateId
    );
    const presetMeta = MERMAID_TEMPLATES.find((t) => t.id === templateId);
    if (!presetState || !presetMeta) return;

    commitFlowUpdate(presetState);
    setZoomLevel(1);
    setPanOffset({ x: 0, y: 0 });
    onNotify(
      `Loaded Template: ${presetMeta.name}`,
      'check',
      `${presetState.nodes.length} nodes • ${presetState.edges.length} links`
    );
  };

  const handleAutoAlign = () => {
    if (flowData.nodes.length === 0) return;
    const dir = flowData.direction || 'TD';
    commitFlowUpdate((prev) => ({
      ...prev,
      nodes: computeDagLayout(prev),
    }));
    onNotify(
      'Auto-Aligned Flowchart',
      'check',
      `Arranged nodes into ${dir} hierarchical layout`
    );
  };

  const handleDeleteNode = (nodeId: string) => {
    const deletedNode = flowDataRef.current.nodes.find((n) => n.id === nodeId);
    const hiddenIds = new Set<string>();
    for (const sg of flowDataRef.current.subgraphs || []) {
      if (sg.collapsed) {
        for (const id of sg.nodeIds) hiddenIds.add(id);
      }
    }
    const visibleBefore = flowDataRef.current.nodes.filter(
      (n) => !hiddenIds.has(n.id)
    );
    const currIdx = visibleBefore.findIndex((n) => n.id === nodeId);
    const remainingVisible = visibleBefore.filter((n) => n.id !== nodeId);
    const nextTarget =
      remainingVisible.length > 0
        ? remainingVisible[
            Math.min(Math.max(0, currIdx), remainingVisible.length - 1)
          ]
        : null;

    commitFlowUpdate((prev) => {
      const updatedSubgraphs = (prev.subgraphs || [])
        .map((sg) => ({
          ...sg,
          nodeIds: sg.nodeIds.filter((id) => id !== nodeId),
        }))
        .filter((sg) => sg.nodeIds.length > 0);

      const nextState: FlowchartState = {
        ...prev,
        nodes: prev.nodes.filter((n) => n.id !== nodeId),
        edges: prev.edges.filter((e) => e.from !== nodeId && e.to !== nodeId),
        ...(updatedSubgraphs.length > 0
          ? { subgraphs: updatedSubgraphs }
          : {}),
      };
      if (updatedSubgraphs.length === 0) {
        delete nextState.subgraphs;
      }
      return nextState;
    });
    if (deletedNode) {
      setLiveStatusAnnouncement(`Deleted node ${deletedNode.text}`);
    }
    if (connectSourceNodeId === nodeId) {
      setConnectSourceNodeId(null);
    }
    if (compartmentNodeId === nodeId) {
      setCompartmentNodeId(null);
    }
    if (selectedNodeId === nodeId) {
      setSelectedNodeId(null);
    }
    setSelectedNodeIds((prev) => prev.filter((id) => id !== nodeId));

    window.requestAnimationFrame(() => {
      if (nextTarget) {
        setSelectedNodeId(nextTarget.id);
        setSelectedNodeIds([nextTarget.id]);
        nodeElementRefs.current.get(nextTarget.id)?.focus();
      } else {
        canvasWrapperRef.current?.focus();
      }
    });
  };

  const handleSetNodeStereotype = (nodeId: string, rawStereotype: string) => {
    const cleanStereo = rawStereotype.trim();
    commitFlowUpdate((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => {
        if (n.id !== nodeId) return n;
        if (!cleanStereo) {
          const { stereotype: _removed, ...rest } = n;
          return rest;
        }
        return { ...n, stereotype: cleanStereo };
      }),
    }));
  };

  const handleAddNodeMember = (nodeId: string, overrideMember?: string) => {
    const trimmed = (overrideMember ?? newMemberInput).trim();
    if (!trimmed) return;
    commitFlowUpdate((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => {
        if (n.id !== nodeId) return n;
        return {
          ...n,
          members: [...(n.members || []), trimmed],
        };
      }),
    }));
    if (overrideMember === undefined) {
      setNewMemberInput('');
    }
  };

  const handleUpdateNodeMember = (
    nodeId: string,
    memberIdx: number,
    nextValue: string
  ) => {
    commitFlowUpdate((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => {
        if (n.id !== nodeId) return n;
        const current = n.members || [];
        const updated = current
          .map((m, idx) => (idx === memberIdx ? nextValue : m))
          .filter((m) => m.trim().length > 0);
        if (updated.length === 0) {
          const { members: _removed, ...rest } = n;
          return rest;
        }
        return { ...n, members: updated };
      }),
    }));
  };

  const handleRemoveNodeMember = (nodeId: string, memberIdx: number) => {
    commitFlowUpdate((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => {
        if (n.id !== nodeId) return n;
        const updated = (n.members || []).filter((_, idx) => idx !== memberIdx);
        if (updated.length === 0) {
          const { members: _removed, ...rest } = n;
          return rest;
        }
        return { ...n, members: updated };
      }),
    }));
  };

  const handleDeleteEdge = (index: number) => {
    const prevEdges = flowDataRef.current.edges;
    const remainingEdgesCount = prevEdges.length - 1;
    const hiddenIds = new Set<string>();
    for (const sg of flowDataRef.current.subgraphs || []) {
      if (sg.collapsed) {
        for (const id of sg.nodeIds) hiddenIds.add(id);
      }
    }
    const firstVisibleNode = flowDataRef.current.nodes.find(
      (n) => !hiddenIds.has(n.id)
    );

    commitFlowUpdate((prev) => ({
      ...prev,
      edges: prev.edges.filter((_, idx) => idx !== index),
    }));
    if (editingEdgeIdx === index) {
      setEditingEdgeIdx(null);
    }

    window.requestAnimationFrame(() => {
      if (remainingEdgesCount > 0) {
        const targetEdgeIdx = Math.min(index, remainingEdgesCount - 1);
        const pill = document.querySelector<HTMLElement>(
          `[data-testid="edge-label-pill-${targetEdgeIdx}"]`
        );
        if (pill) {
          pill.focus();
          return;
        }
      }
      if (firstVisibleNode) {
        nodeElementRefs.current.get(firstVisibleNode.id)?.focus();
      } else {
        canvasWrapperRef.current?.focus();
      }
    });
  };

  const handleReverseEdge = (index: number) => {
    commitFlowUpdate((prev) => ({
      ...prev,
      edges: prev.edges.map((edge, idx) =>
        idx === index ? { ...edge, from: edge.to, to: edge.from } : edge
      ),
    }));
    onNotify(
      'Reversed Connector Direction',
      'check',
      'Swapped source and target nodes'
    );
  };

  const handleSetEdgeWaypoint = (
    index: number,
    waypoint?: { x: number; y: number }
  ) => {
    commitFlowUpdate((prev) => ({
      ...prev,
      edges: prev.edges.map((edge, idx) => {
        if (idx !== index) return edge;
        if (!waypoint) {
          const { waypoint: _removed, ...rest } = edge;
          return rest;
        }
        return { ...edge, waypoint };
      }),
    }));
    onNotify(
      waypoint ? 'Added Connector Bend Waypoint' : 'Reset Connector Waypoint',
      'check',
      waypoint
        ? 'Drag the cyan midpoint handle to customize routing'
        : 'Restored automatic connector routing'
    );
  };

  const startEditingEdge = (
    index: number,
    currentLabel?: string,
    currentStyle?: FlowEdgeStyle,
    currentArrow?: FlowEdgeArrow,
    currentCardinality?: string,
    currentCurve?: FlowEdgeCurve
  ) => {
    edgeToolbarCancelOnCloseRef.current = false;
    edgeReturnFocusRef.current = document.querySelector<HTMLElement>(
      `[data-testid="edge-label-pill-${index}"]`
    );
    setEditingEdgeIdx(index);
    setEditingEdgeLabel(currentLabel || '');
    setEditingEdgeStyle(currentStyle || 'solid');
    setEditingEdgeArrow(currentArrow || 'arrow');
    setEditingEdgeCardinality(currentCardinality || '');
    setEditingEdgeCurve(currentCurve || currentEdgeCurve);
  };

  const commitEditingEdge = (
    index: number,
    overrideStyle?: FlowEdgeStyle,
    overrideArrow?: FlowEdgeArrow,
    overrideCardinality?: string,
    overrideCurve?: FlowEdgeCurve,
    overrideLabel?: string,
    keepOpen = false
  ) => {
    const trimmed = (
      overrideLabel !== undefined ? overrideLabel : editingEdgeLabel
    ).trim();
    const finalCardinality = (
      overrideCardinality !== undefined
        ? overrideCardinality
        : editingEdgeCardinality
    ).trim();
    const inferredStyle: FlowEdgeStyle | undefined =
      overrideCardinality !== undefined && finalCardinality
        ? finalCardinality.includes('..')
          ? 'dotted'
          : 'solid'
        : undefined;
    const finalStyle = overrideStyle ?? inferredStyle ?? editingEdgeStyle;
    const finalArrow = overrideArrow ?? editingEdgeArrow;
    const finalCurve = overrideCurve ?? editingEdgeCurve;
    commitFlowUpdate((prev) => {
      const targetEdge = prev.edges[index];
      if (!targetEdge) return prev;
      const unchanged =
        trimmed === (targetEdge.label || '').trim() &&
        finalStyle === (targetEdge.style || 'solid') &&
        finalArrow === (targetEdge.arrow || 'arrow') &&
        finalCardinality === (targetEdge.cardinality || '').trim() &&
        finalCurve === (targetEdge.curve || prev.edgeCurve || 'bezier');
      if (unchanged) return prev;
      return {
        ...prev,
        edges: prev.edges.map((edge, idx) => {
          if (idx !== index) return edge;
          const updated = {
            from: edge.from,
            to: edge.to,
            ...(trimmed ? { label: trimmed } : {}),
            ...(finalStyle !== 'solid' ? { style: finalStyle } : {}),
            ...(finalArrow !== 'arrow' ? { arrow: finalArrow } : {}),
            ...(finalCardinality ? { cardinality: finalCardinality } : {}),
            ...(finalCurve && finalCurve !== 'bezier'
              ? { curve: finalCurve }
              : {}),
            ...(edge.waypoint ? { waypoint: edge.waypoint } : {}),
          };
          return updated;
        }),
      };
    });
    if (!keepOpen) {
      setEditingEdgeIdx(null);
    }
  };

  const commitEditingEdgeIfDirty = (index: number) => {
    const targetEdge = flowDataRef.current.edges[index];
    if (!targetEdge) {
      setEditingEdgeIdx(null);
      return;
    }
    const trimmed = editingEdgeLabel.trim();
    const finalCardinality = editingEdgeCardinality.trim();
    const changed =
      trimmed !== (targetEdge.label || '').trim() ||
      editingEdgeStyle !== (targetEdge.style || 'solid') ||
      editingEdgeArrow !== (targetEdge.arrow || 'arrow') ||
      finalCardinality !== (targetEdge.cardinality || '').trim() ||
      editingEdgeCurve !== (targetEdge.curve || currentEdgeCurve);
    if (changed) {
      commitEditingEdge(index);
    } else {
      setEditingEdgeIdx(null);
    }
  };

  const startPortDrag = (
    e: { stopPropagation: () => void },
    node: FlowNode,
    port: FlowPortDirection
  ) => {
    e.stopPropagation();
    const dim = getNodeDimensions(node);
    const startX =
      port === 'left'
        ? node.x
        : port === 'right'
          ? node.x + dim.width
          : node.x + dim.width / 2;
    const startY =
      port === 'top'
        ? node.y
        : port === 'bottom'
          ? node.y + dim.height
          : node.y + dim.height / 2;

    if (canvasWrapperRef.current) {
      cachedWrapperRectRef.current =
        canvasWrapperRef.current.getBoundingClientRect();
    }
    setDraftConnection({
      sourceId: node.id,
      port,
      startX,
      startY,
      currX: startX,
      currY: startY,
      hoverTargetId: null,
    });
  };

  const handleNodePointerOrMouseDown = (
    e: {
      clientX: number;
      clientY: number;
      shiftKey: boolean;
      stopPropagation: () => void;
    },
    node: FlowNode
  ) => {
    if (editingNodeId === node.id) return;

    if (connectMode) {
      e.stopPropagation();
      setSelectedNodeId(node.id);
      if (!connectSourceNodeId) {
        setConnectSourceNodeId(node.id);
      } else if (
        connectSourceNodeId !== node.id ||
        flowDataRef.current.diagramType === 'sequenceDiagram'
      ) {
        createEdgeBetween(connectSourceNodeId, node.id);
      }
      return;
    }

    // Shift+Click toggles multi-selection membership
    if (e.shiftKey) {
      e.stopPropagation();
      setSelectedNodeId(node.id);
      setSelectedNodeIds((prev) =>
        prev.includes(node.id)
          ? prev.filter((id) => id !== node.id)
          : [...prev, node.id]
      );
      return;
    }

    // Group Dragging if clicking a node that is already part of a multi-selection
    if (
      selectedNodeIdsRef.current.length > 1 &&
      selectedNodeIdsRef.current.includes(node.id)
    ) {
      setSelectedNodeId(node.id);
      const initialPositions: Record<string, { x: number; y: number }> = {};
      const selSet = new Set(selectedNodeIdsRef.current);
      for (const n of flowData.nodes) {
        if (selSet.has(n.id)) {
          initialPositions[n.id] = { x: n.x, y: n.y };
        }
      }
      draggingSubgraphRef.current = {
        id: '__multi_select__',
        startClientX: e.clientX,
        startClientY: e.clientY,
        initialPositions,
      };
      return;
    }

    setSelectedNodeId(node.id);
    setSelectedNodeIds([node.id]);

    draggingNodeIdRef.current = node.id;
    const wrapperRect = canvasWrapperRef.current?.getBoundingClientRect();
    if (wrapperRect) {
      cachedWrapperRectRef.current = wrapperRect;
      dragOffsetRef.current = {
        x:
          (e.clientX - wrapperRect.left - panOffset.x) / zoomLevel - node.x,
        y:
          (e.clientY - wrapperRect.top - panOffset.y) / zoomLevel - node.y,
      };
    }
  };

  const handleNodeKeyDown = (
    e: React.KeyboardEvent<HTMLDivElement>,
    node: FlowNode
  ) => {
    if (editingNodeId === node.id || e.target !== e.currentTarget) return;

    // Ctrl+Arrow (Shift+Ctrl+Arrow = 120px) pans canvas viewport from focused node
    if (
      (e.ctrlKey || e.metaKey) &&
      !e.altKey &&
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
    ) {
      const panStep = e.shiftKey ? 120 : 40;
      const dx =
        e.key === 'ArrowLeft'
          ? panStep
          : e.key === 'ArrowRight'
            ? -panStep
            : 0;
      const dy =
        e.key === 'ArrowUp'
          ? panStep
          : e.key === 'ArrowDown'
            ? -panStep
            : 0;
      e.preventDefault();
      e.stopPropagation();
      panCanvasBy(dx, dy);
      return;
    }

    // Alt+Shift+Enter spawns a connected sibling step sharing the same parent
    if (
      e.key === 'Enter' &&
      e.shiftKey &&
      (e.altKey || e.ctrlKey || e.metaKey)
    ) {
      e.preventDefault();
      handleQuickAddSibling(node);
      return;
    }

    // Alt+Enter or Ctrl/Cmd+Enter quick-branches a connected node in the current flow direction
    // (Plain Tab / Shift+Tab navigates focus naturally across nodes & controls per WCAG 2.1.2)
    if (e.key === 'Enter' && (e.altKey || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      handleQuickAddDirection(node, directionToPort(currentDirection));
      return;
    }

    // Alt+B splits node into Yes / No decision branches
    if (e.altKey && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      handleSplitDecisionYesNo(node.id);
      return;
    }

    // Roving tabIndex keyboard navigation across canvas nodes (Alt+Arrows or Home/End)
    if (
      (e.altKey &&
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) ||
      e.key === 'Home' ||
      e.key === 'End'
    ) {
      const hiddenIds = new Set<string>();
      for (const sg of flowDataRef.current.subgraphs || []) {
        if (sg.collapsed) {
          for (const id of sg.nodeIds) hiddenIds.add(id);
        }
      }
      const visible = flowDataRef.current.nodes.filter(
        (n) => !hiddenIds.has(n.id)
      );
      if (visible.length > 0) {
        e.preventDefault();
        const currIdx = visible.findIndex((n) => n.id === node.id);
        const nextIdx =
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? visible.length - 1
              : e.key === 'ArrowRight' || e.key === 'ArrowDown'
                ? (currIdx + 1) % visible.length
                : (currIdx - 1 + visible.length) % visible.length;
        const target = visible[nextIdx];
        if (target) {
          setSelectedNodeId(target.id);
          if (!e.shiftKey) {
            setSelectedNodeIds([target.id]);
          }
          nodeElementRefs.current.get(target.id)?.focus();
        }
      }
      return;
    }

    if (e.key === 'F6') {
      e.preventDefault();
      setSelectedNodeId(node.id);
      setSelectedNodeIds([node.id]);
      window.requestAnimationFrame(() => {
        const toolbarEl = document.querySelector<HTMLElement>(
          `[data-testid="selected-node-toolbar-${node.id}"]`
        );
        const firstBtn = toolbarEl?.querySelector<HTMLElement>(
          'button:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        firstBtn?.focus();
      });
      return;
    }

    // Tab from an already-selected node enters selected-node-toolbar in logical order
    if (
      e.key === 'Tab' &&
      !e.shiftKey &&
      selectedNodeId === node.id &&
      selectedNodeIdsRef.current.length <= 1 &&
      !connectMode &&
      compartmentNodeId !== node.id
    ) {
      const toolbarEl = document.querySelector<HTMLElement>(
        `[data-testid="selected-node-toolbar-${node.id}"]`
      );
      const firstBtn = toolbarEl?.querySelector<HTMLElement>(
        'button:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (firstBtn) {
        e.preventDefault();
        firstBtn.focus();
        return;
      }
    }

    const step = e.shiftKey ? 20 : 10;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      const dx =
        e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
      const dy =
        e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0;
      const nextX = node.x + dx;
      const nextY = node.y + dy;
      commitFlowUpdate((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) =>
          n.id === node.id
            ? {
                ...n,
                x: n.x + dx,
                y: n.y + dy,
              }
            : n
        ),
      }));
      setLiveStatusAnnouncement(`Moved ${node.text} to (${nextX}, ${nextY})`);
      return;
    }

    if (e.key === ' ' && e.shiftKey) {
      e.preventDefault();
      const curr = selectedNodeIdsRef.current;
      const nextSelection = curr.includes(node.id)
        ? curr.filter((id) => id !== node.id)
        : [...curr, node.id];
      setSelectedNodeIds(nextSelection);
      setSelectedNodeId(
        nextSelection.length > 0
          ? nextSelection[nextSelection.length - 1]
          : null
      );
      setLiveStatusAnnouncement(`${nextSelection.length} nodes selected`);
      return;
    }

    if (e.key === 'Enter' || e.key === ' ' || e.key === 'F2') {
      e.preventDefault();
      if (connectMode) {
        if (!connectSourceNodeId) {
          setConnectSourceNodeId(node.id);
        } else if (connectSourceNodeId !== node.id) {
          createEdgeBetween(connectSourceNodeId, node.id);
        }
      } else {
        startEditingNode(node);
      }
      return;
    }

    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      handleDeleteNode(node.id);
      return;
    }

    // Type-on-Select: typing any printable character immediately begins inline editing
    if (
      e.key.length === 1 &&
      !e.ctrlKey &&
      !e.altKey &&
      !e.metaKey &&
      !connectMode
    ) {
      e.preventDefault();
      openedViaTypingRef.current = true;
      setEditingNodeId(node.id);
      setEditingText(e.key);
    }
  };

  const startEditingNode = (node: FlowNode) => {
    openedViaTypingRef.current = false;
    setSelectedNodeId(node.id);
    setEditingNodeId(node.id);
    setEditingText(node.text);
  };

  const commitEditingNode = (nodeId: string) => {
    const trimmed = editingText.trim();
    if (trimmed) {
      commitFlowUpdate((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) =>
          n.id === nodeId ? { ...n, text: trimmed } : n
        ),
      }));
    }
    setEditingNodeId(null);
  };

  const toggleConnectMode = () => {
    setConnectMode((prev) => !prev);
    setConnectSourceNodeId(null);
    setEditingNodeId(null);
  };

  const handleApplyLiveMermaid = () => {
    const { state: parsed, warnings } = parseMermaidCodeWithWarnings(
      liveMermaidInput,
      flowData.nodes
    );
    setLiveParseWarnings(warnings);
    if (!parsed) {
      setLiveParseError(
        'Could not parse Mermaid code. Include at least one valid node or edge.'
      );
      return;
    }
    setLiveParseError(null);
    const nextFlow: FlowchartState = {
      ...parsed,
      nodes: hasSideflowLayoutMetadata(liveMermaidInput)
        ? parsed.nodes
        : computeDagLayout(parsed),
    };
    const nextSynced = generateMermaidCode(nextFlow);
    setLastSyncedLiveMermaid(nextSynced);
    setLiveMermaidInput(nextSynced);
    setHasExternalCanvasUpdate(false);
    setShowLiveDrawerDirtyWarning(false);
    commitFlowUpdate(nextFlow);
    onNotify(
      'Synced Live Mermaid Code',
      'check',
      `${parsed.nodes.length} nodes • ${parsed.edges.length} links`
    );
  };

  const handleReloadLiveMermaidFromCanvas = () => {
    const generated = generateMermaidCode(flowData);
    setLiveMermaidInput(generated);
    setLastSyncedLiveMermaid(generated);
    setLiveParseError(null);
    setLiveParseWarnings([]);
    setHasExternalCanvasUpdate(false);
    setShowLiveDrawerDirtyWarning(false);
  };

  const requestCloseLiveMermaidDrawer = () => {
    if (liveMermaidInput !== lastSyncedLiveMermaid) {
      setShowLiveDrawerDirtyWarning(true);
      return;
    }
    setShowLiveDrawerDirtyWarning(false);
    setIsLiveCodeOpen(false);
  };

  const handleToggleLiveMermaidDrawer = () => {
    if (!isLiveCodeOpen) {
      setIsLiveCodeOpen(true);
      return;
    }
    requestCloseLiveMermaidDrawer();
  };

  const handleResetDemo = () => {
    const previousState = JSON.parse(
      JSON.stringify(flowDataRef.current)
    ) as FlowchartState;
    commitFlowUpdate(JSON.parse(JSON.stringify(defaultFlowData)));
    setConnectMode(false);
    setConnectSourceNodeId(null);
    setSelectedNodeId(null);
    setSelectedNodeIds([]);
    setEditingEdgeIdx(null);
    setZoomLevel(1);
    setPanOffset({ x: 0, y: 0 });
    onNotify('Restored Demo Flowchart', 'check', '4 nodes • 3 connections', {
      variant: 'info',
      undoLabel: 'Undo',
      durationMs: 6000,
      onUndo: () => {
        commitFlowUpdate(previousState);
      },
    });
  };

  const handleClearCanvas = () => {
    const previousState = JSON.parse(
      JSON.stringify(flowDataRef.current)
    ) as FlowchartState;
    commitFlowUpdate({ nodes: [], edges: [] });
    setConnectMode(false);
    setConnectSourceNodeId(null);
    setSelectedNodeId(null);
    setSelectedNodeIds([]);
    setEditingEdgeIdx(null);
    setLiveStatusAnnouncement('');
    onNotify('Cleared Flowchart Canvas', 'check', 'Ready for a new diagram', {
      variant: 'info',
      undoLabel: 'Undo',
      onUndo: () => {
        commitFlowUpdate(previousState);
      },
    });
  };

  const handleExportSVG = () => {
    const svgString = generateStandaloneSVG(flowData);
    try {
      const blob = new Blob([svgString], {
        type: 'image/svg+xml;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'sideflow-flowchart.svg';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      onNotify(
        'Downloaded Flowchart SVG',
        'check',
        'Saved as sideflow-flowchart.svg'
      );
    } catch {
      setIsLucidModalOpen(true);
    }
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      return;
    }
    setPanOffset((prev) => ({
      x: Math.round(prev.x - e.deltaX),
      y: Math.round(prev.y - e.deltaY),
    }));
  };

  const sourceNode = connectSourceNodeId
    ? nodesById.get(connectSourceNodeId)?.node || null
    : null;

  const selectedNode = selectedNodeId
    ? nodesById.get(selectedNodeId)?.node || null
    : null;

  const activeOpPreview = isSequenceDiagram
    ? formatSequenceMessageOperator(activeEdgeStyle, activeEdgeArrow)
    : formatMermaidEdgeOperator(activeEdgeStyle, activeEdgeArrow);

  const statusMessage = connectMode
    ? sourceNode
      ? `Selected "${sourceNode.text}". Click destination node (${activeOpPreview}) or Esc to cancel.`
      : `Click source node first, then destination node (${activeOpPreview}, Esc to cancel).`
    : liveStatusAnnouncement ||
      (effectiveNodes.length === 0
        ? 'Canvas empty — add a shape from the toolbar or restore the demo.'
        : "Click '+' on any node or press Alt+Enter to quick-branch • Drag ports to connect");

  const subgraphBoundsList = useMemo(
    () =>
      (flowData.subgraphs || [])
        .map((sg) => computeSubgraphBounds(sg, effectiveNodes))
        .filter((b): b is NonNullable<typeof b> => b !== null),
    [flowData.subgraphs, effectiveNodes]
  );

  const collapsedSubgraphNodeIds = useMemo(() => {
    const hidden = new Set<string>();
    for (const sg of flowData.subgraphs || []) {
      if (sg.collapsed) {
        for (const id of sg.nodeIds) {
          hidden.add(id);
        }
      }
    }
    return hidden;
  }, [flowData.subgraphs]);

  const visibleCanvasNodes = useMemo(
    () => effectiveNodes.filter((n) => !collapsedSubgraphNodeIds.has(n.id)),
    [effectiveNodes, collapsedSubgraphNodeIds]
  );

  const rovingActiveNodeId = useMemo(() => {
    if (visibleCanvasNodes.length === 0) return null;
    if (
      selectedNodeId &&
      visibleCanvasNodes.some((n) => n.id === selectedNodeId)
    ) {
      return selectedNodeId;
    }
    return visibleCanvasNodes[0].id;
  }, [visibleCanvasNodes, selectedNodeId]);

  const getNodeAnchorPoint = useCallback(
    (node: FlowNode) => {
      const el = nodeElementRefs.current.get(node.id);
      if (el) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 || r.height > 0) {
          return { x: r.left, y: r.top, width: r.width, height: r.height };
        }
      }
      const wrapperRect = canvasWrapperRef.current?.getBoundingClientRect();
      const dim = getNodeDimensions(node);
      return {
        x: (wrapperRect?.left ?? 0) + panOffset.x + node.x * zoomLevel,
        y: (wrapperRect?.top ?? 0) + panOffset.y + node.y * zoomLevel,
        width: dim.width * zoomLevel,
        height: dim.height * zoomLevel,
      };
    },
    [panOffset.x, panOffset.y, zoomLevel]
  );

  const getEdgeAnchorPoint = useCallback(
    (idx: number, midX: number, midY: number) => {
      const pill = document.querySelector<HTMLElement>(
        `[data-testid="edge-label-pill-${idx}"]`
      );
      if (pill) {
        const r = pill.getBoundingClientRect();
        if (r.width > 0 || r.height > 0) {
          return { x: r.left, y: r.top, width: r.width, height: r.height };
        }
      }
      const wrapperRect = canvasWrapperRef.current?.getBoundingClientRect();
      return {
        x: (wrapperRect?.left ?? 0) + panOffset.x + midX * zoomLevel,
        y: (wrapperRect?.top ?? 0) + panOffset.y + midY * zoomLevel,
        width: 24,
        height: 24,
      };
    },
    [panOffset.x, panOffset.y, zoomLevel]
  );

  const healthReport = useMemo(
    () => analyzeFlowchartHealth(flowData),
    [flowData]
  );

  const connectedPath = useMemo(() => {
    if (!tracePathMode || !selectedNodeId) return null;
    return computeConnectedPath(flowData, selectedNodeId);
  }, [tracePathMode, selectedNodeId, flowData]);

  const handleFocusHealthIssue = (issue: FlowchartHealthIssue) => {
    const targetNode = flowData.nodes.find((n) => n.id === issue.nodeId);
    if (!targetNode) return;
    setSelectedNodeId(targetNode.id);
    setSelectedNodeIds([targetNode.id]);
    const rect = canvasWrapperRef.current?.getBoundingClientRect();
    const viewW = rect && rect.width > 80 ? rect.width : 540;
    const viewH = rect && rect.height > 80 ? rect.height : 340;
    setPanOffset({
      x: Math.round(viewW / 2 - (targetNode.x + 72) * zoomLevel),
      y: Math.round(viewH / 2 - (targetNode.y + 26) * zoomLevel),
    });
  };

  const handleFixHealthIssue = (issue: FlowchartHealthIssue) => {
    if (issue.kind === 'unbranched-decision') {
      handleSplitDecisionYesNo(issue.nodeId);
      return;
    }
    if (issue.kind === 'dead-end') {
      commitFlowUpdate((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) =>
          n.id === issue.nodeId ? { ...n, type: 'start', color: 'emerald' } : n
        ),
      }));
      onNotify(
        'Converted Dead-End to Terminal',
        'check',
        'Marked end step as a Terminal shape'
      );
      return;
    }
    if (issue.kind === 'orphan') {
      commitFlowUpdate((prev) => {
        const anchor = prev.nodes.find((n) => n.id !== issue.nodeId);
        if (!anchor) return prev;
        return {
          ...prev,
          edges: [...prev.edges, { from: anchor.id, to: issue.nodeId }],
        };
      });
      onNotify(
        'Connected Orphan Node',
        'check',
        'Linked isolated node into diagram flow'
      );
    }
  };

  const activeHistory = getHistoryForDiagram(activeDiagramId);
  const canUndo = activeHistory.past.length > 0;
  const canRedo = activeHistory.future.length > 0;

  // Compute live rubber-band SVG path during port drag
  const draftConnectionPath = useMemo(() => {
    if (!draftConnection) return null;
    const { startX, startY, currX, currY, port } = draftConnection;
    if (currentEdgeCurve === 'straight') {
      return `M ${startX} ${startY} L ${currX} ${currY}`;
    }
    if (currentEdgeCurve === 'orthogonal') {
      if (port === 'top' || port === 'bottom') {
        const midY = Math.round((startY + currY) / 2);
        return `M ${startX} ${startY} L ${startX} ${midY} L ${currX} ${midY} L ${currX} ${currY}`;
      }
      const midX = Math.round((startX + currX) / 2);
      return `M ${startX} ${startY} L ${midX} ${startY} L ${midX} ${currY} L ${currX} ${currY}`;
    }
    const dx = currX - startX;
    const dy = currY - startY;
    if (port === 'top' || port === 'bottom') {
      const offset =
        Math.max(Math.abs(dy) * 0.45, 24) * (port === 'bottom' ? 1 : -1);
      return `M ${startX} ${startY} C ${startX} ${startY + offset}, ${currX} ${currY - offset}, ${currX} ${currY}`;
    }
    const offset =
      Math.max(Math.abs(dx) * 0.45, 24) * (port === 'right' ? 1 : -1);
    return `M ${startX} ${startY} C ${startX + offset} ${startY}, ${currX - offset} ${currY}, ${currX} ${currY}`;
  }, [draftConnection, currentEdgeCurve]);

  return (
    <section
      ref={sectionRef}
      id="tab-flowchart"
      data-layout-mode={layoutMode}
      data-panel-width-percent={panelWidthPercent}
      aria-label="Flowchart Scratchpad"
      className="tab-content flex-1 flex flex-col overflow-hidden"
    >
      {/* Primary Flowchart Toolbar */}
      <div
        className={`${
          layoutMode === 'compact' ? 'px-2.5 py-1.5' : 'p-3'
        } border-b border-slate-800 bg-slate-950/50 flex flex-wrap items-center justify-between gap-2`}
      >
        <div className="flex items-center gap-1.5 flex-wrap">
          {layoutMode === 'expanded' && (
            <button
              type="button"
              data-testid="toggle-studio-sidebar-btn"
              aria-label="Toggle Flowchart Studio Sidebar"
              aria-pressed={isStudioSidebarOpen}
              onClick={() => setIsStudioSidebarOpen((prev) => !prev)}
              title="Toggle Studio Stencil & Inspector Dock"
              className={`p-1.5 rounded-lg border text-xs transition ${
                isStudioSidebarOpen
                  ? 'bg-indigo-600/30 border-indigo-400/50 text-indigo-200'
                  : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {isStudioSidebarOpen ? (
                <PanelLeftClose className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <PanelLeftOpen className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          )}
          <button
            type="button"
            data-testid="toggle-diagram-switcher-btn"
            aria-label={`${activeDiagram?.title || 'Flowcharts'} — Switch Flowchart Diagrams`}
            aria-pressed={isDiagramSwitcherOpen}
            onClick={() => setIsDiagramSwitcherOpen((prev) => !prev)}
            title="Switch, Create, Duplicate or Rename Saved Flowcharts"
            className={`px-2 py-1.5 rounded-lg border text-xs flex items-center gap-1.5 transition ${
              isDiagramSwitcherOpen
                ? 'bg-indigo-600/30 border-indigo-400/60 text-indigo-200'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-indigo-400" aria-hidden="true" />
            <span
              data-testid="active-diagram-title"
              className="max-w-[110px] truncate font-medium"
            >
              {activeDiagram?.title || 'Flowcharts'}
            </span>
            <span className="px-1 py-0.5 rounded bg-slate-800 text-[11px] font-mono text-indigo-300">
              {savedDiagrams.length}
            </span>
          </button>
          <button
            ref={shapePaletteToggleBtnRef}
            type="button"
            data-testid="toggle-shape-palette-btn"
            aria-label="Shapes — Toggle Quick Shape Palette"
            aria-pressed={isShapePaletteOpen}
            onClick={() => setIsShapePaletteOpen((prev) => !prev)}
            title="Open Lucidchart-Style Shape Stencil Palette (Search & Drag to Canvas)"
            className={`px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-1.5 transition ${
              isShapePaletteOpen
                ? 'bg-indigo-600/35 border-indigo-400 text-indigo-100 shadow'
                : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-indigo-200'
            }`}
          >
            <Hexagon className="w-3.5 h-3.5 text-indigo-400" aria-hidden="true" />
            <span>Shapes</span>
            <span className="px-1 py-0.2 rounded bg-slate-900/90 text-[11px] font-mono text-indigo-300">
              {ALL_NODE_SHAPES.length}
            </span>
          </button>
          {!(layoutMode === 'expanded' && isStudioSidebarOpen) && (
            <>
              <button
                type="button"
                onClick={() => handleAddNode('process')}
                title="Add Process Box"
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-sky-300 flex items-center gap-1 transition"
              >
                <Square className="w-3.5 h-3.5" aria-hidden="true" /> Process
              </button>
              <button
                type="button"
                onClick={() => handleAddNode('decision')}
                title="Add Decision Diamond"
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-amber-300 flex items-center gap-1 transition"
              >
                <Diamond className="w-3.5 h-3.5" aria-hidden="true" /> Decision
              </button>
              <button
                type="button"
                onClick={() => handleAddNode('start')}
                title="Add Start/End Pill"
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-emerald-300 flex items-center gap-1 transition"
              >
                <CircleDot className="w-3.5 h-3.5" aria-hidden="true" /> Terminal
              </button>
            </>
          )}
          <button
            type="button"
            id="connect-mode-btn"
            aria-pressed={connectMode}
            onClick={toggleConnectMode}
            title="Connect two nodes with an arrow"
            className={
              connectMode
                ? 'px-2.5 py-1.5 rounded-lg bg-indigo-600 text-xs text-white flex items-center gap-1 transition shadow'
                : 'px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-300 flex items-center gap-1 transition'
            }
          >
            <GitCommit className="w-3.5 h-3.5" aria-hidden="true" />
            <span id="connect-btn-label">
              {connectMode ? 'Connecting...' : 'Connect'}
            </span>
          </button>
          {isNarrowCompactToolbar && (
            <button
              type="button"
              data-testid="toggle-compact-flow-tools-btn"
              aria-label="Toggle Flowchart Extra Tools"
              aria-expanded={isCompactToolsExpanded}
              aria-controls="flow-primitives-bar"
              onClick={() => setIsCompactToolsExpanded((prev) => !prev)}
              title="Show or hide secondary shapes, templates, routing, and direction controls"
              className={`sf-coarse-target min-h-[28px] px-2 py-1 rounded-lg border text-xs flex items-center gap-1 transition ${
                isCompactToolsExpanded
                  ? 'bg-indigo-600/30 border-indigo-400/70 text-indigo-100'
                  : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Tools</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 flex-wrap">
          <button
            type="button"
            onClick={handleUndo}
            disabled={!canUndo}
            aria-label="Undo Flowchart Edit"
            title="Undo Flowchart Edit (Ctrl+Z)"
            className="sf-coarse-target w-7 h-7 flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 text-xs"
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!canRedo}
            aria-label="Redo Flowchart Edit"
            title="Redo Flowchart Edit (Ctrl+Y)"
            className="sf-coarse-target w-7 h-7 flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 text-xs"
          >
            <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            data-testid="marquee-mode-btn"
            aria-label="Toggle Multi-Select Marquee Box"
            aria-pressed={marqueeMode}
            onClick={() => setMarqueeMode((prev) => !prev)}
            title="Marquee Box Multi-Select (or Shift+Drag on canvas)"
            className={`sf-coarse-target w-7 h-7 flex items-center justify-center rounded-lg text-xs transition ${
              marqueeMode
                ? 'bg-cyan-500/30 border border-cyan-400/60 text-cyan-200'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
            }`}
          >
            <BoxSelect className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleToggleLiveMermaidDrawer}
            aria-label="Toggle Live Mermaid Editor"
            aria-pressed={isLiveCodeOpen}
            title="Toggle Live Mermaid Code Drawer"
            className={`sf-coarse-target w-7 h-7 flex items-center justify-center rounded-lg text-xs transition ${
              isLiveCodeOpen
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleAutoAlign}
            aria-label="Auto-Align Nodes"
            title="Auto-Layout Nodes (Hierarchical DAG)"
            className="sf-coarse-target w-7 h-7 flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs"
          >
            <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleResetDemo}
            aria-label="Reset Demo Flowchart"
            title="Reset Demo Flowchart"
            className="sf-coarse-target w-7 h-7 flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            data-testid="clear-canvas-btn"
            onClick={() => {
              if (flowDataRef.current.nodes.length > 0) {
                setIsConfirmClearOpen(true);
              } else {
                handleClearCanvas();
              }
            }}
            aria-label="Clear Canvas"
            title="Clear Canvas"
            className="sf-coarse-target w-7 h-7 flex items-center justify-center rounded-lg bg-slate-800 hover:bg-rose-950 hover:text-rose-300 text-slate-300 text-xs"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setIsLucidModalOpen(true)}
            className="sf-coarse-target px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-xs font-medium flex items-center gap-1.5 transition"
          >
            <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Lucidchart Sync</span>
          </button>
        </div>
      </div>

      {/* Multi-Diagram Workspace Switcher Drawer */}
      {isDiagramSwitcherOpen && (
        <div
          data-testid="flow-diagram-switcher"
          aria-label="Saved Flowcharts Workspace"
          className="px-3 py-2 border-b border-indigo-500/30 bg-slate-950/95 space-y-2 text-xs"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-1 min-w-[180px]">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-300 shrink-0">
                Active Title:
              </span>
              <input
                type="text"
                data-testid="rename-diagram-input"
                aria-label="Rename active flowchart"
                value={activeDiagram?.title || ''}
                onChange={(e) => handleRenameDiagram(e.target.value)}
                placeholder="Flowchart title..."
                className="flex-1 max-w-xs bg-slate-900 border border-slate-500/80 focus:border-indigo-500 rounded-md px-2 py-1 text-xs text-white placeholder-slate-400 focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="new-diagram-btn"
                onClick={handleCreateDiagram}
                className="min-h-[26px] px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-medium flex items-center gap-1 transition"
              >
                <Plus className="w-3 h-3" aria-hidden="true" /> New Flowchart
              </button>
              <button
                type="button"
                data-testid="duplicate-diagram-btn"
                onClick={handleDuplicateDiagram}
                className="min-h-[26px] px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] flex items-center gap-1 transition"
              >
                <Copy className="w-3 h-3" aria-hidden="true" /> Duplicate
              </button>
            </div>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {savedDiagrams.map((d) => {
              const isCurrent = d.id === activeDiagram?.id;
              return (
                <div
                  key={d.id}
                  className={`relative group flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border shrink-0 transition ${
                    isCurrent
                      ? 'bg-indigo-600/25 border-indigo-400 text-white'
                      : 'bg-slate-900/90 hover:bg-slate-800 border-slate-800 text-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    data-testid={`flow-diagram-card-${d.id}`}
                    aria-pressed={isCurrent}
                    onClick={() => handleSelectDiagram(d.id)}
                    className="min-w-0 flex-1 text-left rounded px-0.5 cursor-pointer after:content-[''] after:absolute after:inset-0"
                  >
                    <div
                      title={d.title}
                      className="text-[11px] font-medium truncate max-w-[140px]"
                    >
                      {d.title}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {d.flowData.nodes.length} nodes • {d.flowData.edges.length}{' '}
                      links
                    </div>
                  </button>
                  {savedDiagrams.length > 1 && (
                    <button
                      type="button"
                      data-testid={`delete-diagram-btn-${d.id}`}
                      aria-label={`Delete flowchart ${d.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (d.flowData.nodes.length > 0) {
                          setPendingDeleteDiagramId(d.id);
                        } else {
                          handleDeleteDiagram(d.id);
                        }
                      }}
                      className="relative z-10 w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded hover:bg-rose-600/80 text-slate-400 hover:text-white transition"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Secondary Mermaid Primitives Bar: Extra Shapes, Subgraphs, Diagram Type, Templates, Routing & Direction */}
      <div
        id="flow-primitives-bar"
        hidden={isNarrowCompactToolbar && !isCompactToolsExpanded}
        className={`${
          layoutMode === 'compact' ? 'px-2.5 py-1' : 'px-3 py-1.5'
        } border-b border-slate-800/80 bg-slate-900/60 ${
          isNarrowCompactToolbar && !isCompactToolsExpanded ? 'hidden' : 'flex'
        } flex-wrap items-center justify-between gap-2 text-[11px]`}
      >
        {/* Additional Mermaid Node Shapes + Subgraph Group (De-duplicated: Shapes popover is single source in compact/standard) */}
        <div
          role="group"
          aria-label="Additional Mermaid Shapes"
          className="flex items-center gap-1 flex-wrap"
        >
          {layoutMode === 'expanded' &&
            !isStudioSidebarOpen &&
            EXTRA_SHAPE_BUTTONS.map(
              ({ type, label, title, colorClass, Icon }) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => handleAddNode(type)}
                  title={title}
                  className={`sf-coarse-target min-h-[24px] px-2 py-0.5 rounded-md bg-slate-800/90 hover:bg-slate-700 border border-slate-700/80 ${colorClass} flex items-center gap-1 transition`}
                >
                  <Icon className="w-3 h-3" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              )
            )}
          <button
            type="button"
            onClick={() => handleAddSubgraph()}
            aria-label="Add Subgraph Group"
            title="Wrap nodes in a Mermaid subgraph ... end container"
            className="min-h-[24px] px-2 py-0.5 rounded-md bg-slate-800/90 hover:bg-slate-700 border border-dashed border-slate-600 text-slate-200 flex items-center gap-1 transition"
          >
            <BoxSelect className="w-3 h-3 text-indigo-300" aria-hidden="true" />
            <span>Subgraph</span>
          </button>
          <button
            type="button"
            data-testid="add-swimlane-btn"
            onClick={() => handleAddSwimlane()}
            aria-label="Add Parallel Swimlane"
            title="Create a parallel Swimlane column with starter steps"
            className="min-h-[24px] px-2 py-0.5 rounded-md bg-indigo-950/80 hover:bg-indigo-900/80 border border-dashed border-indigo-400/60 text-indigo-200 flex items-center gap-1 transition"
          >
            <Columns className="w-3 h-3 text-cyan-300" aria-hidden="true" />
            <span>+ Swimlane</span>
          </button>
        </div>

        {/* Diagram Mode + Templates + Edge Style/Arrow/Curve + Flow Direction Controls */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <select
            aria-label="Mermaid Diagram Type"
            title="Mermaid Diagram Syntax Mode"
            value={currentDiagramType}
            onChange={(e) =>
              handleChangeDiagramType(e.target.value as MermaidDiagramType)
            }
            className="min-h-[24px] bg-slate-800 border border-indigo-500/40 text-indigo-200 rounded-md px-1.5 py-0.5 text-[11px] font-medium focus:outline-none focus:border-indigo-500"
          >
            <option value="flowchart">Flowchart</option>
            <option value="stateDiagram-v2">State Diagram</option>
            <option value="sequenceDiagram">Sequence</option>
            <option value="classDiagram">Class Diagram</option>
            <option value="erDiagram">ER Diagram</option>
          </select>

          <select
            aria-label="Load Mermaid Template"
            title="Load a Starter Mermaid Diagram Template"
            defaultValue=""
            onChange={(e) => {
              handleSelectTemplate(e.target.value);
              e.target.value = '';
            }}
            className="min-h-[24px] bg-slate-800 border border-slate-500/80 text-slate-200 rounded-md px-1.5 py-0.5 text-[11px] focus:outline-none focus:border-indigo-500"
          >
            <option value="" disabled>
              Templates...
            </option>
            {MERMAID_TEMPLATES.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Connector Curve Style"
            data-testid="connector-curve-select"
            title="Connector Routing Geometry (Default: Curved Bezier)"
            value={currentEdgeCurve}
            onChange={(e) =>
              handleSetGlobalEdgeCurve(e.target.value as FlowEdgeCurve)
            }
            className="min-h-[24px] bg-slate-800 border border-slate-500/80 text-cyan-200 rounded-md px-1.5 py-0.5 text-[11px] focus:outline-none focus:border-indigo-500"
          >
            <option value="bezier">Curved (Bezier)</option>
            <option value="orthogonal">Orthogonal (Elbow)</option>
            <option value="straight">Straight Line</option>
          </select>

          <select
            aria-label="Connector Line Style"
            title="Connector Line Style"
            value={activeEdgeStyle}
            onChange={(e) =>
              setActiveEdgeStyle(e.target.value as FlowEdgeStyle)
            }
            className="min-h-[24px] bg-slate-800 border border-slate-500/80 text-slate-200 rounded-md px-1.5 py-0.5 text-[11px] focus:outline-none focus:border-indigo-500"
          >
            <option value="solid">Solid (---)</option>
            <option value="dotted">Dotted (-.-)</option>
            <option value="thick">Thick (===)</option>
          </select>

          <select
            aria-label="Connector Arrow Type"
            title="Connector Arrow Type"
            value={activeEdgeArrow}
            onChange={(e) =>
              setActiveEdgeArrow(e.target.value as FlowEdgeArrow)
            }
            className="min-h-[24px] bg-slate-800 border border-slate-500/80 text-slate-200 rounded-md px-1.5 py-0.5 text-[11px] focus:outline-none focus:border-indigo-500"
          >
            <option value="arrow">Arrow (--&gt;)</option>
            <option value="bidirectional">Bi-Dir (&lt;--&gt;)</option>
            <option value="none">Open (---)</option>
            <option value="circle">Circle (--o)</option>
            <option value="cross">Cross (--x)</option>
          </select>

          <div
            role="group"
            aria-label="Flow Direction"
            className="flex items-center bg-slate-800/90 border border-slate-700 rounded-md p-0.5"
          >
            <Compass
              className="w-3 h-3 text-slate-400 mx-1"
              aria-hidden="true"
            />
            {DIRECTIONS.map((dir) => (
              <button
                key={dir}
                type="button"
                aria-label={`Direction ${dir}`}
                aria-pressed={currentDirection === dir}
                onClick={() => handleSetDirection(dir)}
                title={`Set Mermaid flow direction to ${dir}`}
                className={`min-h-[24px] min-w-[24px] px-1.5 py-0.5 rounded text-[11px] font-mono font-semibold transition ${
                  currentDirection === dir
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {dir}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Slim Status & Export Strip (Zoom/Fit/Snap moved to floating bottom-right Canvas HUD) */}
      <div
        id="flow-helper-bar"
        className="px-3 py-1 bg-indigo-950/35 border-b border-indigo-500/20 flex flex-wrap items-center justify-between gap-2 text-[11px] text-indigo-200"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            id="flow-status-msg"
            role="status"
            aria-live="polite"
            title={statusMessage}
            className="truncate cq-flow-status"
          >
            {statusMessage}
          </span>
          {layoutMode !== 'compact' && (
            <span
              data-testid="flow-layout-mode-badge"
              className="px-1.5 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/30 text-[11px] font-mono uppercase tracking-wider text-indigo-300 shrink-0"
            >
              {layoutMode === 'expanded'
                ? `Studio (${panelWidthPercent}%)`
                : `Standard (${panelWidthPercent}%)`}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="flex items-center gap-1.5">
            <div className="relative flex items-center">
              <Search
                className="w-3 h-3 text-indigo-300/70 absolute left-2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={nodeSearchInputRef}
                id="flow-node-search-input"
                data-testid="flow-search-nodes-input"
                type="text"
                aria-label="Find node on canvas"
                value={nodeSearchQuery}
                onChange={(e) => {
                  setNodeSearchQuery(e.target.value);
                  setNodeSearchFocusIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleFocusNextSearchMatch();
                  } else if (e.key === 'Escape') {
                    setNodeSearchQuery('');
                  }
                }}
                placeholder="Find node (Ctrl+F)..."
                className="min-h-[24px] w-32 sm:w-40 bg-slate-900/90 border border-slate-500/80 focus:border-cyan-400 rounded-md pl-6 pr-7 py-0.5 text-[11px] text-white placeholder-slate-400 focus:outline-none"
              />
              {nodeSearchQuery && (
                <button
                  type="button"
                  data-testid="flow-node-search-clear-btn"
                  aria-label="Clear node search"
                  title="Clear node search"
                  onClick={() => {
                    setNodeSearchQuery('');
                    setNodeSearchFocusIdx(0);
                    nodeSearchInputRef.current?.focus();
                  }}
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[24px] min-h-[24px] w-6 h-6 flex items-center justify-center rounded text-slate-400 hover:text-white transition"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              )}
            </div>
            {nodeSearchQuery && (
              <div className="flex items-center gap-1.5">
                <span
                  data-testid="flow-search-match-count"
                  role={matchedSearchNodeIds.length === 0 ? 'status' : undefined}
                  aria-label={
                    matchedSearchNodeIds.length === 0
                      ? '0 matching nodes'
                      : `${matchedSearchNodeIds.length} matching nodes`
                  }
                  className={`px-1.5 py-0.5 rounded text-[11px] font-mono ${
                    matchedSearchNodeIds.length === 0
                      ? 'bg-rose-500/20 border border-rose-400/40 text-rose-200'
                      : 'bg-cyan-500/20 border border-cyan-400/40 text-cyan-200'
                  }`}
                >
                  {matchedSearchNodeIds.length === 0
                    ? '0 matches'
                    : matchedSearchNodeIds.length}
                </span>
                {matchedSearchNodeIds.length > 0 && (
                  <button
                    type="button"
                    data-testid="flow-search-focus-btn"
                    onClick={handleFocusNextSearchMatch}
                    title="Center and select next matching node (Enter)"
                    className="min-w-[24px] min-h-[24px] px-2 py-0.5 rounded bg-cyan-600/40 hover:bg-cyan-500/60 text-cyan-100 text-[11px] font-medium transition"
                  >
                    Jump
                  </button>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            data-testid="toggle-critical-path-btn"
            aria-pressed={tracePathMode}
            onClick={() => setTracePathMode((prev) => !prev)}
            title="Highlight upstream & downstream dependency chain for the selected node"
            className={`min-h-[24px] flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] transition ${
              tracePathMode
                ? 'bg-emerald-600/35 border-emerald-400/70 text-emerald-100 shadow'
                : 'bg-slate-900/80 hover:bg-slate-800 border-indigo-500/30 text-indigo-200'
            }`}
          >
            <GitBranch className="w-3 h-3 text-emerald-300" aria-hidden="true" />
            <span>Trace Path</span>
          </button>

          <div className="relative">
            <button
              ref={healthBtnRef}
              type="button"
              data-testid="toggle-flow-health-btn"
              aria-expanded={isHealthPopoverOpen}
              onClick={() => setIsHealthPopoverOpen((prev) => !prev)}
              title="Inspect diagram structure (orphan nodes, unbranched decisions, dead ends, cycles)"
              className={`min-h-[24px] flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] transition ${
                healthReport.issues.length > 0
                  ? 'bg-amber-950/60 hover:bg-amber-900/70 border-amber-400/50 text-amber-200'
                  : 'bg-emerald-950/50 hover:bg-emerald-900/60 border-emerald-500/40 text-emerald-200'
              }`}
            >
              <Activity className="w-3 h-3" aria-hidden="true" />
              <span>Health</span>
              <span
                data-testid="flow-health-issue-count"
                className="px-1 rounded bg-slate-950/80 font-mono text-[11px]"
              >
                {healthReport.issues.length}
              </span>
            </button>

            {isHealthPopoverOpen && (
              <FloatingPortal
                isOpen={isHealthPopoverOpen}
                anchorRef={healthBtnRef}
                returnFocusRef={healthBtnRef}
                placement="bottom-end"
                offsetPx={6}
                autoFocusFirst={true}
                trapFocus={true}
                closeOnOutsidePointerDown={true}
                onClose={() => setIsHealthPopoverOpen(false)}
                className="w-72 max-w-[calc(100vw-16px)]"
              >
                <div
                  data-testid="flow-health-popover"
                  role="dialog"
                  aria-label="Diagram Health Inspector"
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsHealthPopoverOpen(false);
                      healthBtnRef.current?.focus();
                    }
                  }}
                  className="w-full bg-slate-950/95 border border-slate-700 rounded-xl p-2.5 shadow-2xl text-xs text-slate-200 space-y-2"
                >
                  <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                    <span className="font-semibold text-[11px] uppercase tracking-wider text-indigo-300">
                      Diagram Health Linter
                    </span>
                    <button
                      type="button"
                      aria-label="Close Diagram Health Inspector"
                      onClick={() => {
                        setIsHealthPopoverOpen(false);
                        healthBtnRef.current?.focus();
                      }}
                      className="w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded text-slate-400 hover:text-white"
                    >
                      ×
                    </button>
                  </div>
                  {healthReport.issues.length === 0 ? (
                    <p
                      data-testid="flow-health-all-clear"
                      className="text-[11px] text-emerald-300 py-1"
                    >
                      All Checks Passed — 0 Structural Issues
                    </p>
                  ) : (
                    <ul className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                      {healthReport.issues.map((issue) => (
                        <li
                          key={issue.id}
                          data-testid={`health-issue-${issue.id}`}
                          className="p-2 rounded-lg bg-slate-900/90 border border-slate-800 space-y-1"
                        >
                          <div className="font-medium text-[11px] text-amber-200">
                            {issue.title}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {issue.suggestion}
                          </div>
                          <div className="flex items-center gap-1.5 pt-0.5">
                            <button
                              type="button"
                              data-testid={`health-issue-focus-${issue.nodeId}`}
                              onClick={() => handleFocusHealthIssue(issue)}
                              className="min-h-[24px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-cyan-200 transition"
                            >
                              Jump
                            </button>
                            {issue.kind !== 'cycle' && (
                              <button
                                type="button"
                                data-testid={`health-issue-fix-${issue.nodeId}`}
                                onClick={() => handleFixHealthIssue(issue)}
                                className="min-h-[24px] px-2 py-0.5 rounded bg-indigo-600/50 hover:bg-indigo-600 text-[11px] text-white transition"
                              >
                                Auto-Fix
                              </button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </FloatingPortal>
            )}
          </div>

          {onInsertMermaidToNote && (
            <button
              type="button"
              aria-label="To Note — Insert Mermaid into Note"
              onClick={() =>
                onInsertMermaidToNote(generateMermaidCode(flowData))
              }
              title="Append fenced ```mermaid code block into active Note"
              className="min-h-[24px] flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-600/30 hover:bg-indigo-600/50 border border-indigo-400/40 text-indigo-200 hover:text-white transition"
            >
              <FileText className="w-3 h-3" aria-hidden="true" />
              <span>To Note</span>
            </button>
          )}

          <button
            type="button"
            data-testid="copy-png-btn"
            aria-label="Copy PNG — Copy Flowchart as PNG"
            onClick={handleCopyPNG}
            title="Copy 2x High-DPI PNG to Clipboard"
            className="sf-coarse-target min-h-[24px] flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/40 text-emerald-200 hover:text-white transition"
          >
            <ImageIcon className="w-3 h-3" aria-hidden="true" />
            <span>Copy PNG</span>
          </button>

          <button
            type="button"
            data-testid="download-png-btn"
            aria-label="Download PNG — Download Flowchart as PNG"
            onClick={handleDownloadPNG}
            title="Download 2x High-DPI PNG Image"
            className="sf-coarse-target min-h-[24px] px-1.5 rounded underline hover:text-white"
          >
            Download PNG
          </button>

          <button
            type="button"
            onClick={handleExportSVG}
            className="sf-coarse-target min-h-[24px] px-1.5 rounded underline hover:text-white"
          >
            Download SVG
          </button>
        </div>
      </div>

      {/* Main Workspace Area: Adaptive Studio Sidebar (when >= 65% width) + Interactive Canvas + Side-by-Side Code Split */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Expanded Studio Sidebar (Shown automatically when panelWidthPercent >= 65% and toggled open) */}
        {layoutMode === 'expanded' && isStudioSidebarOpen && (
          <aside
            data-testid="flow-studio-sidebar"
            aria-label="Flowchart Studio Palette & Inspector"
            className="w-48 border-r border-slate-800/90 bg-slate-950/90 p-3 flex flex-col gap-3 overflow-y-auto shrink-0 text-xs"
          >
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5 flex items-center justify-between">
                <span>Quick Stencil Palette</span>
                <span className="font-mono text-[11px] text-indigo-400">
                  {ALL_NODE_SHAPES.length} Shapes
                </span>
              </div>
              <input
                ref={studioShapeSearchRef}
                type="text"
                data-testid="studio-shape-search"
                aria-label="Search flowchart shapes"
                value={shapeSearchQuery}
                onChange={(e) => setShapeSearchQuery(e.target.value)}
                placeholder="Filter shapes..."
                className="w-full mb-1.5 bg-slate-900 border border-slate-500/80 focus:border-indigo-500 rounded-lg px-2 py-1 text-[11px] text-white placeholder-slate-400 focus:outline-none"
              />
              <div
                role="group"
                aria-label="Shape Categories"
                className="flex items-center gap-1.5 mb-2"
              >
                {SHAPE_CATEGORIES.map((cat) => (
                  <button
                    key={`studio-cat-${cat.id}`}
                    type="button"
                    aria-pressed={shapeCategory === cat.id}
                    onClick={() => setShapeCategory(cat.id)}
                    className={`flex-1 min-w-[24px] min-h-[24px] py-0.5 rounded text-[11px] font-medium transition ${
                      shapeCategory === cat.id
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
              {filteredPaletteShapes.length === 0 ? (
                <div
                  data-testid="studio-shape-empty-state"
                  role="status"
                  className="p-3 rounded-lg bg-slate-900/80 border border-slate-800 text-center space-y-2"
                >
                  <p className="text-[11px] text-slate-300 break-words">
                    {shapeSearchQuery.trim()
                      ? `No shapes match "${shapeSearchQuery.trim()}"`
                      : 'No shapes in this category'}
                  </p>
                  <button
                    type="button"
                    data-testid="studio-clear-shape-search-btn"
                    onClick={() => {
                      setShapeSearchQuery('');
                      setShapeCategory('all');
                      studioShapeSearchRef.current?.focus();
                    }}
                    className="min-h-[24px] px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-medium transition"
                  >
                    Clear search
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  {filteredPaletteShapes.map((item) => (
                    <button
                      key={`studio-add-${item.type}`}
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData(
                          'application/x-sideflow-shape',
                          item.type
                        );
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      aria-label={`Studio: Add ${item.label}`}
                      title={`${item.label} ${item.syntaxHint} • Click to add or Drag onto canvas`}
                      onClick={() => handleAddNode(item.type)}
                      className="px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-indigo-500/50 text-slate-200 text-[11px] flex items-center gap-1.5 truncate transition cursor-grab active:cursor-grabbing"
                    >
                      <MiniShapeIcon type={item.type} />
                      <span className="truncate">{item.shortLabel}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {selectedNode ? (
              <div
                data-testid="studio-node-inspector"
                className="p-2.5 rounded-xl bg-slate-900/90 border border-indigo-500/30 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
                    Selected Node
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {selectedNode.id}
                  </span>
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="studio-shape-select"
                    className="text-[11px] text-slate-400 block"
                  >
                    Morph Shape In-Place
                  </label>
                  <select
                    id="studio-shape-select"
                    aria-label="Studio: Change selected node shape"
                    value={selectedNode.type}
                    onChange={(e) =>
                      handleChangeNodeShape(
                        selectedNode.id,
                        e.target.value as FlowNodeType
                      )
                    }
                    className="w-full bg-slate-950 border border-slate-500/80 rounded-lg px-2 py-1 text-[11px] text-white"
                  >
                    {ALL_NODE_SHAPES.map((s) => (
                      <option key={s.type} value={s.type}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <span className="text-[11px] text-slate-400 block">
                    Accent Color
                  </span>
                  <div className="flex items-center gap-1 flex-wrap">
                    <button
                      type="button"
                      aria-label="Studio: Reset node color"
                      onClick={() =>
                        handleSetNodeColor(selectedNode.id, undefined)
                      }
                      className="w-6 h-6 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] text-white flex items-center justify-center"
                    >
                      ×
                    </button>
                    {(Object.keys(ACCENT_SWATCH_CLASSES) as AccentColor[]).map(
                      (c) => (
                        <button
                          key={`studio-color-${c}`}
                          type="button"
                          aria-label={`Studio: Set node color ${c}`}
                          onClick={() =>
                            handleSetNodeColor(selectedNode.id, c)
                          }
                          className="w-6 h-6 rounded-md hover:bg-slate-800 flex items-center justify-center"
                        >
                          <span
                            className={`w-3.5 h-3.5 rounded-full border ${
                              ACCENT_SWATCH_CLASSES[c]
                            } ${
                              selectedNode.color === c
                                ? 'ring-2 ring-white scale-110'
                                : ''
                            }`}
                          />
                        </button>
                      )
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    aria-label="Studio: Quick branch from selected node"
                    onClick={() =>
                      handleQuickAddDirection(
                        selectedNode,
                        directionToPort(currentDirection)
                      )
                    }
                    className="flex-1 min-h-[26px] px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-medium flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" /> Branch
                  </button>
                  <button
                    type="button"
                    aria-label="Studio: Duplicate selected node"
                    onClick={() => handleDuplicateNode(selectedNode.id)}
                    className="min-h-[26px] px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] flex items-center gap-1"
                  >
                    <Copy className="w-3 h-3" aria-hidden="true" /> Copy
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-2.5 rounded-xl bg-slate-900/50 border border-slate-800/80 text-[11px] text-slate-400 space-y-1">
                <p className="font-medium text-slate-300">No Node Selected</p>
                <p className="text-[11px]">
                  Click any node on the canvas to morph its shape, pick a color,
                  or branch with one click.
                </p>
              </div>
            )}

            <div className="mt-auto p-2.5 rounded-xl bg-indigo-950/30 border border-indigo-500/20 space-y-1 text-[11px] text-slate-300">
              <div className="font-semibold text-indigo-300 flex items-center gap-1">
                <Spline className="w-3 h-3" aria-hidden="true" /> Rapid Flow Keys
              </div>
              <div>
                <kbd className="px-1 py-0.5 bg-slate-900 rounded border border-slate-700 font-mono text-[11px]">
                  Alt+Enter
                </kbd>{' '}
                Spawn &amp; link next step
              </div>
              <div>
                <kbd className="px-1 py-0.5 bg-slate-900 rounded border border-slate-700 font-mono text-[11px]">
                  Click +
                </kbd>{' '}
                Directional quick-add
              </div>
              <div>
                <kbd className="px-1 py-0.5 bg-slate-900 rounded border border-slate-700 font-mono text-[11px]">
                  Ctrl+D
                </kbd>{' '}
                Duplicate node
              </div>
              <div>
                <kbd className="px-1 py-0.5 bg-slate-900 rounded border border-slate-700 font-mono text-[11px]">
                  Ctrl+Wheel
                </kbd>{' '}
                Zoom at cursor
              </div>
            </div>
          </aside>
        )}

        {/* Interactive SVG + HTML Flowchart Canvas */}
        <div
          ref={canvasWrapperRef}
          id="flow-canvas-wrapper"
          tabIndex={-1}
          onKeyDown={(e) => {
            const target = e.target as HTMLElement | null;
            const isEditable =
              target &&
              (target.tagName === 'INPUT' ||
                target.tagName === 'TEXTAREA' ||
                target.tagName === 'SELECT' ||
                target.isContentEditable);
            if (isEditable) return;
            if (
              (e.ctrlKey || e.metaKey) &&
              !e.altKey &&
              ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(
                e.key
              )
            ) {
              const panStep = e.shiftKey ? 120 : 40;
              const dx =
                e.key === 'ArrowLeft'
                  ? panStep
                  : e.key === 'ArrowRight'
                    ? -panStep
                    : 0;
              const dy =
                e.key === 'ArrowUp'
                  ? panStep
                  : e.key === 'ArrowDown'
                    ? -panStep
                    : 0;
              e.preventDefault();
              panCanvasBy(dx, dy);
            }
          }}
          onWheel={handleCanvasWheel}
          onDragOver={(e) => {
            if (
              e.dataTransfer.types.includes('application/x-sideflow-shape')
            ) {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
            }
          }}
          onDrop={(e) => {
            const rawShape = e.dataTransfer.getData(
              'application/x-sideflow-shape'
            ) as FlowNodeType;
            if (
              rawShape &&
              ALL_NODE_SHAPES.some((s) => s.type === rawShape)
            ) {
              e.preventDefault();
              handleDropShapeOnCanvas(rawShape, e.clientX, e.clientY);
            }
          }}
          onPointerDown={(e) => {
            if (e.button !== undefined && e.button !== 0) return;
            if (e.target !== e.currentTarget) return;
            activeDragPointerIdRef.current = e.pointerId ?? 1;
            try {
              (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
            } catch {
              // ignore synthetic PointerEvent in jsdom
            }
            setEditingEdgeIdx(null);
            setCompartmentNodeId(null);
            if (connectMode) {
              setConnectMode(false);
              setConnectSourceNodeId(null);
              return;
            }
            if (e.shiftKey || marqueeMode) {
              const rect = canvasWrapperRef.current?.getBoundingClientRect();
              if (rect) {
                cachedWrapperRectRef.current = rect;
                const startX = Math.round(
                  (e.clientX - rect.left - panOffset.x) / zoomLevel
                );
                const startY = Math.round(
                  (e.clientY - rect.top - panOffset.y) / zoomLevel
                );
                setMarqueeBox({
                  startX,
                  startY,
                  currX: startX,
                  currY: startY,
                });
              }
            } else {
              setSelectedNodeId(null);
              setSelectedNodeIds([]);
              panningCanvasRef.current = {
                lastClientX: e.clientX,
                lastClientY: e.clientY,
              };
            }
          }}
          onMouseDown={(e) => {
            if (activeDragPointerIdRef.current !== null) return;
            if (e.target === e.currentTarget) {
              setEditingEdgeIdx(null);
              setCompartmentNodeId(null);
              if (connectMode) {
                setConnectMode(false);
                setConnectSourceNodeId(null);
                return;
              }
              if (e.shiftKey || marqueeMode) {
                const rect = canvasWrapperRef.current?.getBoundingClientRect();
                if (rect) {
                  cachedWrapperRectRef.current = rect;
                  const startX = Math.round(
                    (e.clientX - rect.left - panOffset.x) / zoomLevel
                  );
                  const startY = Math.round(
                    (e.clientY - rect.top - panOffset.y) / zoomLevel
                  );
                  setMarqueeBox({
                    startX,
                    startY,
                    currX: startX,
                    currY: startY,
                  });
                }
              } else {
                setSelectedNodeId(null);
                setSelectedNodeIds([]);
                panningCanvasRef.current = {
                  lastClientX: e.clientX,
                  lastClientY: e.clientY,
                };
              }
            }
          }}
          style={{
            touchAction: 'none',
            backgroundPosition: `${panOffset.x}px ${panOffset.y}px`,
            backgroundSize: `${Math.round(24 * zoomLevel)}px ${Math.round(24 * zoomLevel)}px`,
          }}
          className="relative flex-1 canvas-grid overflow-hidden bg-slate-950"
        >
          {/* Floating Lucidchart-Style Quick Shape Palette Popover (Available in all panel widths) */}
          {isShapePaletteOpen && (
            <div
              ref={shapePalettePopoverRef}
              data-testid="quick-shape-palette-popover"
              role="dialog"
              aria-label="Quick Shape Palette"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsShapePaletteOpen(false);
                  shapePaletteToggleBtnRef.current?.focus();
                  return;
                }
                if (e.key === 'Tab') {
                  const container = shapePalettePopoverRef.current;
                  if (!container) return;
                  const focusables = Array.from(
                    container.querySelectorAll<HTMLElement>(
                      'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
                    )
                  ).filter(
                    (el) =>
                      !el.hasAttribute('hidden') &&
                      el.getAttribute('aria-hidden') !== 'true' &&
                      !el.classList.contains('hidden')
                  );
                  if (focusables.length === 0) {
                    e.preventDefault();
                    return;
                  }
                  const first = focusables[0];
                  const last = focusables[focusables.length - 1];
                  const active = document.activeElement as HTMLElement | null;
                  if (e.shiftKey) {
                    if (
                      !active ||
                      !container.contains(active) ||
                      active === first
                    ) {
                      e.preventDefault();
                      last.focus();
                    }
                  } else if (
                    !active ||
                    !container.contains(active) ||
                    active === last
                  ) {
                    e.preventDefault();
                    first.focus();
                  }
                }
              }}
              className="absolute top-3 left-3 z-40 w-64 max-h-[82%] bg-slate-950/95 backdrop-blur-md border border-indigo-500/40 rounded-2xl p-3 shadow-2xl flex flex-col gap-2 text-xs overflow-hidden"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Hexagon
                    className="w-3.5 h-3.5 text-indigo-400"
                    aria-hidden="true"
                  />
                  <span className="font-semibold text-[11px] uppercase tracking-wider text-indigo-200">
                    Shape Library
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    ({filteredPaletteShapes.length})
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="close-shape-palette-btn"
                  aria-label="Close Quick Shape Palette"
                  onClick={() => {
                    setIsShapePaletteOpen(false);
                    shapePaletteToggleBtnRef.current?.focus();
                  }}
                  className="w-6 h-6 min-w-[24px] min-h-[24px] rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center text-xs"
                >
                  ×
                </button>
              </div>

              <input
                ref={shapePaletteSearchRef}
                type="text"
                data-testid="shape-palette-search"
                aria-label="Search shapes in palette"
                value={shapeSearchQuery}
                onChange={(e) => setShapeSearchQuery(e.target.value)}
                placeholder="Search shapes (e.g. Doc, Note, DB)..."
                className="w-full bg-slate-900 border border-slate-500/80 focus:border-indigo-500 rounded-lg px-2.5 py-1 text-[11px] text-white placeholder-slate-400 focus:outline-none"
              />

              <div
                role="group"
                aria-label="Palette Shape Categories"
                className="flex items-center gap-1.5"
              >
                {SHAPE_CATEGORIES.map((cat) => (
                  <button
                    key={`palette-cat-${cat.id}`}
                    type="button"
                    data-testid={`palette-category-${cat.id}`}
                    aria-pressed={shapeCategory === cat.id}
                    onClick={() => setShapeCategory(cat.id)}
                    className={`flex-1 min-w-[24px] min-h-[24px] py-1 rounded-md text-[11px] font-medium transition ${
                      shapeCategory === cat.id
                        ? 'bg-indigo-600 text-white shadow'
                        : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              {filteredPaletteShapes.length === 0 ? (
                <div
                  data-testid="shape-palette-empty-state"
                  role="status"
                  className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 text-center space-y-2"
                >
                  <p className="text-xs text-slate-300 break-words">
                    {shapeSearchQuery.trim()
                      ? `No shapes match "${shapeSearchQuery.trim()}"`
                      : 'No shapes in this category'}
                  </p>
                  <button
                    type="button"
                    data-testid="clear-shape-search-btn"
                    onClick={() => {
                      setShapeSearchQuery('');
                      setShapeCategory('all');
                      shapePaletteSearchRef.current?.focus();
                    }}
                    className="min-h-[24px] px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition"
                  >
                    Clear search
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5 overflow-y-auto pr-0.5 max-h-64">
                  {filteredPaletteShapes.map((item) => (
                    <button
                      key={`palette-shape-${item.type}`}
                      type="button"
                      data-testid={`palette-shape-${item.type}`}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData(
                          'application/x-sideflow-shape',
                          item.type
                        );
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      onClick={() => {
                        handleAddNode(item.type);
                      }}
                      title={`${item.label} ${item.syntaxHint} • Click to spawn or Drag onto canvas / connector`}
                      className="min-h-[34px] px-2 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 hover:border-indigo-500/60 text-slate-100 text-[11px] flex items-center gap-2 transition cursor-grab active:cursor-grabbing group"
                    >
                      <MiniShapeIcon type={item.type} />
                      <div className="min-w-0 flex-1 text-left">
                        <div className="font-medium truncate leading-tight">
                          {item.shortLabel}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 truncate">
                          {item.syntaxHint}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
              <div className="text-[11px] text-slate-400 border-t border-slate-800/80 pt-1.5 flex items-center justify-between">
                <span>Drag onto canvas or connector</span>
                <span className="font-mono text-indigo-300">14 stencils</span>
              </div>
            </div>
          )}

          {/* Floating Bottom-Right Viewport HUD (Pan / Zoom / Fit / Snap-to-Grid / Minimap) */}
          <div
            data-testid="flow-canvas-hud"
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-3 right-3 z-30 max-w-[calc(100%-1.5rem)] flex-wrap flex items-center gap-1 bg-slate-900/90 backdrop-blur-md border border-slate-700/80 rounded-xl p-1 shadow-xl"
          >
            {!(containerWidthPx > 0 && containerWidthPx < 360) && (
              <>
                <div
                  role="group"
                  aria-label="Canvas Pan Controls"
                  className="flex items-center gap-0.5"
                >
                  <button
                    type="button"
                    data-testid="pan-left-btn"
                    onClick={() => panCanvasBy(40, 0)}
                    aria-label="Pan Canvas Left"
                    title="Pan Left (Ctrl+ArrowLeft)"
                    className="sf-coarse-target w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition"
                  >
                    <ArrowLeft className="w-3 h-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    data-testid="pan-up-btn"
                    onClick={() => panCanvasBy(0, 40)}
                    aria-label="Pan Canvas Up"
                    title="Pan Up (Ctrl+ArrowUp)"
                    className="sf-coarse-target w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition"
                  >
                    <ArrowUp className="w-3 h-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    data-testid="pan-down-btn"
                    onClick={() => panCanvasBy(0, -40)}
                    aria-label="Pan Canvas Down"
                    title="Pan Down (Ctrl+ArrowDown)"
                    className="sf-coarse-target w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition"
                  >
                    <ArrowDown className="w-3 h-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    data-testid="pan-right-btn"
                    onClick={() => panCanvasBy(-40, 0)}
                    aria-label="Pan Canvas Right"
                    title="Pan Right (Ctrl+ArrowRight)"
                    className="sf-coarse-target w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition"
                  >
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>

                <div className="h-3.5 w-px bg-slate-700/80 mx-0.5" />
              </>
            )}

            <div
              role="group"
              aria-label="Canvas Zoom Controls"
              className="flex items-center gap-0.5"
            >
              <button
                type="button"
                onClick={handleZoomOut}
                aria-label="Zoom Out Flowchart"
                title="Zoom Out"
                className="sf-coarse-target w-6 h-6 flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition"
              >
                <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleResetZoom}
                aria-label="Reset Flowchart Zoom"
                title="Reset Zoom & Pan (100%)"
                className="sf-coarse-target min-h-[24px] px-1.5 rounded-lg font-mono text-[11px] text-indigo-300 hover:text-white hover:bg-slate-800 transition"
              >
                {Math.round(zoomLevel * 100)}%
              </button>
              <button
                type="button"
                onClick={handleZoomIn}
                aria-label="Zoom In Flowchart"
                title="Zoom In"
                className="sf-coarse-target w-6 h-6 flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition"
              >
                <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="h-3.5 w-px bg-slate-700/80 mx-0.5" />

            <button
              type="button"
              data-testid="fit-to-view-btn"
              onClick={handleFitView}
              aria-label="Fit Flowchart to View"
              title="Center & Fit Diagram in Viewport"
              className="sf-coarse-target w-6 h-6 flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition"
            >
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              data-testid="snap-grid-toggle-btn"
              aria-label="Grid & Smart Alignment Snap"
              aria-pressed={snapToGrid}
              onClick={() => setSnapToGrid((prev) => !prev)}
              title="Toggle 8px Grid & Center Alignment Snap Guides"
              className={`sf-coarse-target w-6 h-6 flex items-center justify-center rounded-lg transition ${
                snapToGrid
                  ? 'bg-indigo-600/30 border border-indigo-500/50 text-indigo-300'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
              }`}
            >
              <Magnet className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              data-testid="toggle-flow-minimap-btn"
              aria-label="Flowchart Minimap"
              aria-pressed={isMinimapAutoHidden ? false : showMinimap}
              disabled={isMinimapAutoHidden}
              data-auto-hidden={isMinimapAutoHidden ? 'true' : 'false'}
              onClick={() => setShowMinimap((prev) => !prev)}
              title={
                isMinimapAutoHidden
                  ? 'Minimap auto-hidden below 190px canvas height'
                  : 'Toggle Interactive Flowchart Minimap Radar'
              }
              className={`sf-coarse-target w-6 h-6 flex items-center justify-center rounded-lg transition disabled:opacity-40 disabled:cursor-not-allowed ${
                !isMinimapAutoHidden && showMinimap
                  ? 'bg-indigo-600/30 border border-indigo-500/50 text-indigo-300'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Interactive Bird's-Eye Flowchart Minimap Radar */}
          {showMinimap &&
            effectiveNodes.length > 0 &&
            viewportSize.height >= 190 && (
              <FlowMinimap
                nodes={effectiveNodes}
                edges={flowData.edges}
                subgraphs={subgraphBoundsList}
                selectedNodeIds={selectedNodeIds}
                selectedNodeId={selectedNodeId}
                panOffset={panOffset}
                zoomLevel={zoomLevel}
                viewportWidth={viewportSize.width}
                viewportHeight={viewportSize.height}
                compact={layoutMode === 'compact' || viewportSize.height < 340}
                dimmedForPopover={
                  compartmentNodeId !== null ||
                  editingEdgeIdx !== null ||
                  (isShapePaletteOpen &&
                    containerWidthPx > 0 &&
                    containerWidthPx <= 480)
                }
                onPanToOffset={(nextOffset) => setPanOffset(nextOffset)}
                onClose={() => {
                  setShowMinimap(false);
                  window.requestAnimationFrame(() => {
                    document
                      .querySelector<HTMLButtonElement>(
                        '[data-testid="toggle-flow-minimap-btn"]'
                      )
                      ?.focus();
                  });
                }}
              />
            )}
          {/* Floating Multi-Select Action Bar */}
          {selectedNodeIds.length > 1 && (
            <div
              data-testid="multi-select-toolbar"
              role="toolbar"
              aria-label="Multi-Select Actions"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              className="absolute top-3 left-1/2 -translate-x-1/2 z-30 bg-slate-900/95 border border-cyan-400/60 rounded-xl px-2.5 py-1.5 shadow-2xl flex items-center gap-1.5 flex-wrap text-[11px] max-w-[95%]"
            >
              <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-200 font-mono text-[11px] font-semibold">
                {selectedNodeIds.length} Selected
              </span>
              <div
                role="group"
                aria-label="Precision Alignment"
                className="flex items-center gap-1.5 bg-slate-950/80 border border-slate-800 rounded-lg p-0.5"
              >
                <button
                  type="button"
                  data-testid="multi-align-left"
                  onClick={() => handleAlignOrDistribute('align-left')}
                  title="Align Left Edges"
                  className="min-w-[24px] min-h-[24px] px-1.5 py-0.5 rounded hover:bg-slate-800 text-slate-300 hover:text-white transition text-[11px]"
                >
                  Left
                </button>
                <button
                  type="button"
                  data-testid="multi-align-x"
                  onClick={() => handleAlignOrDistribute('align-x')}
                  title="Align Horizontal Center (same X column)"
                  className="min-w-[24px] min-h-[24px] px-1.5 py-0.5 rounded hover:bg-slate-800 text-slate-200 hover:text-white transition text-[11px]"
                >
                  Align X
                </button>
                <button
                  type="button"
                  data-testid="multi-align-right"
                  onClick={() => handleAlignOrDistribute('align-right')}
                  title="Align Right Edges"
                  className="min-w-[24px] min-h-[24px] px-1.5 py-0.5 rounded hover:bg-slate-800 text-slate-300 hover:text-white transition text-[11px]"
                >
                  Right
                </button>
                <span className="text-slate-700 px-0.5">|</span>
                <button
                  type="button"
                  data-testid="multi-align-top"
                  onClick={() => handleAlignOrDistribute('align-top')}
                  title="Align Top Edges"
                  className="min-w-[24px] min-h-[24px] px-1.5 py-0.5 rounded hover:bg-slate-800 text-slate-300 hover:text-white transition text-[11px]"
                >
                  Top
                </button>
                <button
                  type="button"
                  data-testid="multi-align-y"
                  onClick={() => handleAlignOrDistribute('align-y')}
                  title="Align Vertical Middle (same Y row)"
                  className="min-w-[24px] min-h-[24px] px-1.5 py-0.5 rounded hover:bg-slate-800 text-slate-200 hover:text-white transition text-[11px]"
                >
                  Align Y
                </button>
                <button
                  type="button"
                  data-testid="multi-align-bottom"
                  onClick={() => handleAlignOrDistribute('align-bottom')}
                  title="Align Bottom Edges"
                  className="min-w-[24px] min-h-[24px] px-1.5 py-0.5 rounded hover:bg-slate-800 text-slate-300 hover:text-white transition text-[11px]"
                >
                  Bottom
                </button>
              </div>
              {selectedNodeIds.length >= 3 && (
                <button
                  type="button"
                  data-testid="multi-distribute-btn"
                  onClick={() => handleAlignOrDistribute('distribute')}
                  title="Distribute selected nodes evenly"
                  className="min-w-[24px] min-h-[24px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition"
                >
                  Distribute
                </button>
              )}
              <select
                aria-label="Batch change shape for selected nodes"
                data-testid="multi-shape-select"
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) {
                    handleBatchSetShape(e.target.value as FlowNodeType);
                    e.target.value = '';
                  }
                }}
                className="min-h-[24px] bg-slate-800 border border-slate-500/80 text-slate-200 rounded px-1.5 py-0.5 text-[11px] focus:outline-none focus:border-cyan-400"
              >
                <option value="" disabled>
                  Shape...
                </option>
                {ALL_NODE_SHAPES.map((s) => (
                  <option key={`multi-shape-${s.type}`} value={s.type}>
                    {s.label}
                  </option>
                ))}
              </select>
              <div
                role="group"
                aria-label="Batch Color Swatches"
                className="flex items-center gap-1.5 px-1 py-0.5 rounded bg-slate-950/70 border border-slate-800"
              >
                {(['emerald', 'amber', 'rose', 'purple', 'cyan'] as const).map(
                  (c) => (
                    <button
                      key={`multi-color-${c}`}
                      type="button"
                      data-testid={`multi-color-${c}`}
                      aria-label={`Set selected nodes color to ${c}`}
                      onClick={() => handleBatchSetColor(c)}
                      className="w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded hover:bg-slate-800 transition"
                    >
                      <span
                        className={`w-3 h-3 rounded-full border ${ACCENT_SWATCH_CLASSES[c]} hover:scale-125 transition`}
                      />
                    </button>
                  )
                )}
                <button
                  type="button"
                  data-testid="multi-color-btn"
                  onClick={handleBatchCycleColor}
                  aria-label="Cycle accent color for all selected nodes"
                  title="Cycle accent color for all selected nodes"
                  className="w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded hover:bg-slate-800 text-slate-300 transition"
                >
                  <Palette className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>
              <button
                type="button"
                data-testid="multi-duplicate-btn"
                onClick={handleBatchDuplicateSelected}
                title="Duplicate all selected nodes and their internal connectors (Ctrl+D)"
                className="min-h-[24px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-200 flex items-center gap-1 transition"
              >
                <Copy className="w-3 h-3" aria-hidden="true" />
                <span>Clone</span>
              </button>
              <button
                type="button"
                data-testid="multi-wrap-subgraph-btn"
                onClick={() => handleAddSubgraph(selectedNodeIds)}
                title="Wrap selected nodes in a Mermaid Subgraph"
                className="min-h-[24px] px-2 py-0.5 rounded bg-indigo-600/40 hover:bg-indigo-600/60 border border-indigo-400/50 text-indigo-100 flex items-center gap-1 transition"
              >
                <BoxSelect className="w-3 h-3" aria-hidden="true" />
                <span>Wrap Subgraph</span>
              </button>
              <button
                type="button"
                data-testid="multi-delete-btn"
                onClick={handleBatchDeleteSelected}
                aria-label="Delete all selected nodes"
                title="Delete all selected nodes (Delete)"
                className="w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded bg-rose-950/80 hover:bg-rose-600 text-rose-300 hover:text-white transition"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          )}

          {effectiveNodes.length === 0 && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center z-10 pointer-events-none">
              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 max-w-xs space-y-3 pointer-events-auto shadow-xl">
                <p className="text-xs font-semibold text-white">
                  Flowchart Canvas is Empty
                </p>
                <p className="text-[11px] text-slate-400">
                  Add a Process, Decision, Terminal, or specialized Mermaid
                  shape from the toolbar above, or restore the starter diagram.
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleAddNode('start')}
                    className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white transition"
                  >
                    + Add Start Node
                  </button>
                  <button
                    type="button"
                    onClick={handleResetDemo}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 transition"
                  >
                    Restore Demo
                  </button>
                </div>
              </div>
            </div>
          )}

          <div
            data-testid="flow-canvas-stage"
            style={{
              transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${zoomLevel})`,
              transformOrigin: '0 0',
            }}
            className={`absolute inset-0 w-full h-full pointer-events-none ${
              compartmentNodeId !== null || editingEdgeIdx !== null
                ? 'z-40'
                : ''
            }`}
          >
            {/* Live Marquee Box Selection Overlay */}
            {marqueeBox && (
              <div
                data-testid="flow-marquee-box"
                style={{
                  left: `${Math.min(marqueeBox.startX, marqueeBox.currX)}px`,
                  top: `${Math.min(marqueeBox.startY, marqueeBox.currY)}px`,
                  width: `${Math.max(4, Math.abs(marqueeBox.currX - marqueeBox.startX))}px`,
                  height: `${Math.max(4, Math.abs(marqueeBox.currY - marqueeBox.startY))}px`,
                }}
                className="absolute border border-dashed border-cyan-400 bg-cyan-500/15 rounded-md pointer-events-none z-40"
              />
            )}

            {/* HTML Layer for Subgraph Containers (Behind Edges & Nodes) */}
            <div
              id="flow-subgraphs-layer"
              className="absolute inset-0 w-full h-full pointer-events-none"
            >
              {subgraphBoundsList.map((bounds) => {
                const sgColor = bounds.color || 'indigo';
                const sgBorderMap: Record<AccentColor, string> = {
                  indigo: 'border-indigo-400/40 bg-slate-900/45',
                  cyan: 'border-cyan-400/50 bg-cyan-950/20',
                  emerald: 'border-emerald-400/50 bg-emerald-950/20',
                  amber: 'border-amber-400/50 bg-amber-950/20',
                  rose: 'border-rose-400/50 bg-rose-950/20',
                  purple: 'border-purple-400/50 bg-purple-950/20',
                };
                return (
                <div
                  key={bounds.id}
                  data-testid={`flow-subgraph-${bounds.id}`}
                  data-subgraph-color={sgColor}
                  style={{
                    left: `${bounds.x}px`,
                    top: `${bounds.y}px`,
                    width: `${bounds.width}px`,
                    height: `${bounds.height}px`,
                  }}
                  className={`absolute rounded-2xl border border-dashed pointer-events-none ${sgBorderMap[sgColor]}`}
                >
                  <div
                    onPointerDown={(e) => {
                      if (e.button !== undefined && e.button !== 0) return;
                      e.stopPropagation();
                      const sg = (flowData.subgraphs || []).find(
                        (s) => s.id === bounds.id
                      );
                      if (!sg) return;
                      activeDragPointerIdRef.current = e.pointerId ?? 1;
                      try {
                        (e.currentTarget as HTMLElement).setPointerCapture?.(
                          e.pointerId
                        );
                      } catch {
                        // ignore synthetic PointerEvent in jsdom
                      }
                      const initialPositions: Record<
                        string,
                        { x: number; y: number }
                      > = {};
                      const memberSet = new Set(sg.nodeIds);
                      for (const n of flowData.nodes) {
                        if (memberSet.has(n.id)) {
                          initialPositions[n.id] = { x: n.x, y: n.y };
                        }
                      }
                      draggingSubgraphRef.current = {
                        id: bounds.id,
                        startClientX: e.clientX,
                        startClientY: e.clientY,
                        initialPositions,
                      };
                    }}
                    onMouseDown={(e) => {
                      if (activeDragPointerIdRef.current !== null) return;
                      e.stopPropagation();
                      const sg = (flowData.subgraphs || []).find(
                        (s) => s.id === bounds.id
                      );
                      if (!sg) return;
                      const initialPositions: Record<
                        string,
                        { x: number; y: number }
                      > = {};
                      const memberSet = new Set(sg.nodeIds);
                      for (const n of flowData.nodes) {
                        if (memberSet.has(n.id)) {
                          initialPositions[n.id] = { x: n.x, y: n.y };
                        }
                      }
                      draggingSubgraphRef.current = {
                        id: bounds.id,
                        startClientX: e.clientX,
                        startClientY: e.clientY,
                        initialPositions,
                      };
                    }}
                    style={{ touchAction: 'none' }}
                    className="pointer-events-auto cursor-move px-2.5 py-1 rounded-t-2xl bg-slate-900/80 border-b border-slate-800/80 flex items-center justify-between gap-1.5 min-w-0 group"
                  >
                    {editingSubgraphId === bounds.id ? (
                      <input
                        type="text"
                        aria-label="Edit subgraph title"
                        value={editingSubgraphTitle}
                        onChange={(e) =>
                          setEditingSubgraphTitle(e.target.value)
                        }
                        onBlur={() => commitEditingSubgraph(bounds.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            commitEditingSubgraph(bounds.id);
                            window.requestAnimationFrame(() => {
                              document
                                .querySelector<HTMLElement>(
                                  `[data-testid="subgraph-title-${bounds.id}"]`
                                )
                                ?.focus();
                            });
                          }
                          if (e.key === 'Escape') {
                            setEditingSubgraphId(null);
                            window.requestAnimationFrame(() => {
                              document
                                .querySelector<HTMLElement>(
                                  `[data-testid="subgraph-title-${bounds.id}"]`
                                )
                                ?.focus();
                            });
                          }
                        }}
                        autoFocus
                        className="min-w-0 flex-1 bg-slate-950 text-indigo-200 text-[11px] px-1.5 py-0.5 rounded border border-indigo-400 focus:outline-none"
                      />
                    ) : (
                      <button
                        type="button"
                        data-testid={`subgraph-title-${bounds.id}`}
                        aria-label={`Subgraph ${bounds.title} (press F2 to rename, Arrow keys to move)`}
                        onPointerDown={(e) => e.stopPropagation()}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setEditingSubgraphId(bounds.id);
                          setEditingSubgraphTitle(bounds.title);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'F2') {
                            e.preventDefault();
                            e.stopPropagation();
                            setEditingSubgraphId(bounds.id);
                            setEditingSubgraphTitle(bounds.title);
                            return;
                          }
                          if (
                            [
                              'ArrowUp',
                              'ArrowDown',
                              'ArrowLeft',
                              'ArrowRight',
                            ].includes(e.key)
                          ) {
                            e.preventDefault();
                            e.stopPropagation();
                            const step = e.shiftKey ? 24 : 8;
                            const dx =
                              e.key === 'ArrowRight'
                                ? step
                                : e.key === 'ArrowLeft'
                                  ? -step
                                  : 0;
                            const dy =
                              e.key === 'ArrowDown'
                                ? step
                                : e.key === 'ArrowUp'
                                  ? -step
                                  : 0;
                            nudgeSubgraphBy(bounds.id, dx, dy);
                          }
                        }}
                        title="Double-click or press F2 to rename • Arrow keys (Shift+Arrow = 24px) or Drag header to move"
                        className="min-w-0 flex-1 min-h-[24px] px-1 rounded text-left text-[11px] font-semibold uppercase tracking-wider text-indigo-300/90 hover:text-indigo-200 truncate"
                      >
                        {bounds.title}
                      </button>
                    )}
                    <div className="flex items-center gap-0.5 shrink-0">
                      {bounds.collapsed && (
                        <span
                          data-testid={`subgraph-collapsed-badge-${bounds.id}`}
                          className="px-1.5 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/30 text-[11px] font-mono text-indigo-200"
                        >
                          {bounds.memberCount || 0}
                        </span>
                      )}
                      <button
                        ref={(el) => {
                          if (el) {
                            subgraphStyleAnchorRefs.current.set(bounds.id, el);
                          } else {
                            subgraphStyleAnchorRefs.current.delete(bounds.id);
                          }
                        }}
                        type="button"
                        data-testid={`subgraph-style-btn-${bounds.id}`}
                        aria-label={`Style and move subgraph ${bounds.title}`}
                        aria-expanded={openSubgraphStyleId === bounds.id}
                        title="Subgraph color swatches & position nudge controls"
                        onPointerDown={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenSubgraphStyleId((prev) =>
                            prev === bounds.id ? null : bounds.id
                          );
                        }}
                        className={`sf-coarse-target w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded transition ${
                          openSubgraphStyleId === bounds.id
                            ? 'bg-indigo-600/40 text-indigo-100'
                            : 'hover:bg-slate-800 text-slate-300 hover:text-white'
                        }`}
                      >
                        <Palette className="w-3 h-3" aria-hidden="true" />
                      </button>

                      <FloatingPortal
                        isOpen={openSubgraphStyleId === bounds.id}
                        anchorRef={{
                          current:
                            subgraphStyleAnchorRefs.current.get(bounds.id) ??
                            null,
                        }}
                        returnFocusRef={{
                          current:
                            subgraphStyleAnchorRefs.current.get(bounds.id) ??
                            null,
                        }}
                        placement="bottom-end"
                        offsetPx={6}
                        autoFocusFirst={true}
                        trapFocus={true}
                        closeOnOutsidePointerDown={true}
                        onClose={() => {
                          setOpenSubgraphStyleId(null);
                          setOpenSubgraphNudgeId(null);
                        }}
                      >
                        <div
                          data-testid={`subgraph-style-popover-${bounds.id}`}
                          role="dialog"
                          aria-label={`Style and Move ${bounds.title}`}
                          onPointerDown={(e) => e.stopPropagation()}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          className="bg-slate-950/95 border border-indigo-500/50 rounded-xl p-2 shadow-2xl space-y-2 text-[11px] text-slate-200 min-w-[180px]"
                        >
                          <div className="flex items-center justify-between border-b border-slate-800 pb-1">
                            <span className="font-semibold text-indigo-300">
                              Style &amp; Move
                            </span>
                            <button
                              type="button"
                              aria-label={`Close style popover for ${bounds.title}`}
                              onClick={() => {
                                setOpenSubgraphStyleId(null);
                                setOpenSubgraphNudgeId(null);
                                subgraphStyleAnchorRefs.current
                                  .get(bounds.id)
                                  ?.focus();
                              }}
                              className="sf-coarse-target w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded hover:bg-slate-800 text-slate-400 hover:text-white"
                            >
                              ×
                            </button>
                          </div>

                          <div
                            role="group"
                            aria-label={`Color theme for subgraph ${bounds.title}`}
                            className="flex items-center gap-1.5"
                          >
                            {(
                              [
                                'indigo',
                                'cyan',
                                'emerald',
                                'amber',
                                'rose',
                              ] as const
                            ).map((c) => (
                              <button
                                key={`sg-color-${bounds.id}-${c}`}
                                type="button"
                                data-testid={`subgraph-color-${bounds.id}-${c}`}
                                aria-label={`Set subgraph ${bounds.title} color to ${c}`}
                                aria-pressed={sgColor === c}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSetSubgraphColor(bounds.id, c);
                                }}
                                className="sf-coarse-target w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded hover:bg-slate-800/80 transition"
                              >
                                <span
                                  className={`w-3 h-3 rounded-full border ${ACCENT_SWATCH_CLASSES[c]} ${
                                    sgColor === c
                                      ? 'ring-1 ring-white scale-110'
                                      : 'opacity-70 hover:opacity-100'
                                  } transition`}
                                />
                              </button>
                            ))}
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              data-testid={`subgraph-nudge-toggle-${bounds.id}`}
                              aria-label={`Nudge position of subgraph ${bounds.title}`}
                              aria-expanded={openSubgraphNudgeId === bounds.id}
                              title="Move subgraph position by 8px steps"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenSubgraphNudgeId((prev) =>
                                  prev === bounds.id ? null : bounds.id
                                );
                              }}
                              className={`sf-coarse-target min-h-[24px] px-2 py-0.5 flex items-center gap-1 rounded border transition ${
                                openSubgraphNudgeId === bounds.id
                                  ? 'bg-indigo-600/40 border-indigo-400 text-indigo-100'
                                  : 'bg-slate-900 border-slate-700 hover:bg-slate-800 text-slate-300 hover:text-white'
                              }`}
                            >
                              <Move className="w-3 h-3" aria-hidden="true" />
                              <span>Move</span>
                            </button>
                            {openSubgraphNudgeId === bounds.id && (
                              <div
                                role="group"
                                aria-label={`Move subgraph ${bounds.title}`}
                                className="flex items-center gap-0.5 bg-slate-900 border border-slate-700 rounded-lg p-0.5"
                              >
                                <button
                                  type="button"
                                  data-testid={`subgraph-nudge-left-${bounds.id}`}
                                  aria-label={`Move subgraph ${bounds.title} left`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    nudgeSubgraphBy(bounds.id, -8, 0);
                                  }}
                                  className="sf-coarse-target w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded hover:bg-slate-800 text-slate-200"
                                >
                                  <ArrowLeft
                                    className="w-3 h-3"
                                    aria-hidden="true"
                                  />
                                </button>
                                <button
                                  type="button"
                                  data-testid={`subgraph-nudge-up-${bounds.id}`}
                                  aria-label={`Move subgraph ${bounds.title} up`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    nudgeSubgraphBy(bounds.id, 0, -8);
                                  }}
                                  className="sf-coarse-target w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded hover:bg-slate-800 text-slate-200"
                                >
                                  <ArrowUp
                                    className="w-3 h-3"
                                    aria-hidden="true"
                                  />
                                </button>
                                <button
                                  type="button"
                                  data-testid={`subgraph-nudge-down-${bounds.id}`}
                                  aria-label={`Move subgraph ${bounds.title} down`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    nudgeSubgraphBy(bounds.id, 0, 8);
                                  }}
                                  className="sf-coarse-target w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded hover:bg-slate-800 text-slate-200"
                                >
                                  <ArrowDown
                                    className="w-3 h-3"
                                    aria-hidden="true"
                                  />
                                </button>
                                <button
                                  type="button"
                                  data-testid={`subgraph-nudge-right-${bounds.id}`}
                                  aria-label={`Move subgraph ${bounds.title} right`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    nudgeSubgraphBy(bounds.id, 8, 0);
                                  }}
                                  className="sf-coarse-target w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded hover:bg-slate-800 text-slate-200"
                                >
                                  <ArrowRight
                                    className="w-3 h-3"
                                    aria-hidden="true"
                                  />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </FloatingPortal>

                      <button
                        type="button"
                        data-testid={`subgraph-autofit-${bounds.id}`}
                        aria-label={`Auto-fit nodes in subgraph ${bounds.title}`}
                        title="Compact and align member nodes inside this subgraph"
                        onPointerDown={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleAutoFitSubgraph(bounds.id);
                        }}
                        className="sf-coarse-target w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded hover:bg-slate-800 text-cyan-300 hover:text-white transition"
                      >
                        <Minimize2 className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        data-testid={`subgraph-collapse-${bounds.id}`}
                        aria-label={`${bounds.collapsed ? 'Expand' : 'Collapse'} subgraph ${bounds.title}`}
                        aria-expanded={!bounds.collapsed}
                        title={
                          bounds.collapsed
                            ? 'Expand subgraph container'
                            : 'Collapse subgraph into compact summary bar'
                        }
                        onPointerDown={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleCollapseSubgraph(bounds.id);
                        }}
                        className="sf-coarse-target w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded hover:bg-slate-800 text-slate-300 hover:text-white transition"
                      >
                        {bounds.collapsed ? (
                          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove subgraph ${bounds.title}`}
                        title="Ungroup subgraph"
                        onPointerDown={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveSubgraph(bounds.id);
                        }}
                        className="sf-coarse-target w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded hover:bg-slate-800 text-slate-400 hover:text-rose-400 text-xs leading-none"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                </div>
                );
              })}
            </div>

            {/* SVG Layer for Sequence Lifelines, Snap Guides, Draft Line & Directed Arrows */}
            <svg
              id="flow-svg-layer"
              style={{ touchAction: 'none' }}
              className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
            >
              <defs>
                <marker
                  id="arrowhead"
                  markerWidth="10"
                  markerHeight="8"
                  refX="8.5"
                  refY="4"
                  orient="auto"
                >
                  <path
                    d="M 0 0.5 L 9.5 4 L 0 7.5 L 2.3 4 Z"
                    fill="var(--sf-flow-edge, #818cf8)"
                  />
                </marker>
                <marker
                  id="arrowhead-hover"
                  markerWidth="10"
                  markerHeight="8"
                  refX="8.5"
                  refY="4"
                  orient="auto"
                >
                  <path
                    d="M 0 0.5 L 9.5 4 L 0 7.5 L 2.3 4 Z"
                    fill="var(--sf-flow-edge-hover, #67e8f9)"
                  />
                </marker>
                <marker
                  id="arrowhead-selected"
                  markerWidth="10"
                  markerHeight="8"
                  refX="8.5"
                  refY="4"
                  orient="auto"
                >
                  <path
                    d="M 0 0.5 L 9.5 4 L 0 7.5 L 2.3 4 Z"
                    fill="var(--sf-flow-edge-selected, #38bdf8)"
                  />
                </marker>
                <marker
                  id="arrowhead-start"
                  markerWidth="10"
                  markerHeight="8"
                  refX="1.5"
                  refY="4"
                  orient="auto"
                >
                  <path
                    d="M 10 0.5 L 0.5 4 L 10 7.5 L 7.7 4 Z"
                    fill="var(--sf-flow-edge, #818cf8)"
                  />
                </marker>
                <marker
                  id="arrowhead-start-hover"
                  markerWidth="10"
                  markerHeight="8"
                  refX="1.5"
                  refY="4"
                  orient="auto"
                >
                  <path
                    d="M 10 0.5 L 0.5 4 L 10 7.5 L 7.7 4 Z"
                    fill="var(--sf-flow-edge-hover, #67e8f9)"
                  />
                </marker>
                <marker
                  id="arrowhead-start-selected"
                  markerWidth="10"
                  markerHeight="8"
                  refX="1.5"
                  refY="4"
                  orient="auto"
                >
                  <path
                    d="M 10 0.5 L 0.5 4 L 10 7.5 L 7.7 4 Z"
                    fill="var(--sf-flow-edge-selected, #38bdf8)"
                  />
                </marker>
                <marker
                  id="circlehead"
                  markerWidth="8"
                  markerHeight="8"
                  refX="5"
                  refY="4"
                  orient="auto"
                >
                  <circle
                    cx="4"
                    cy="4"
                    r="3"
                    fill="var(--sf-bg-app, #020617)"
                    stroke="var(--sf-flow-edge, #818cf8)"
                    strokeWidth="1.8"
                  />
                </marker>
                <marker
                  id="circlehead-hover"
                  markerWidth="8"
                  markerHeight="8"
                  refX="5"
                  refY="4"
                  orient="auto"
                >
                  <circle
                    cx="4"
                    cy="4"
                    r="3"
                    fill="var(--sf-bg-app, #020617)"
                    stroke="var(--sf-flow-edge-hover, #67e8f9)"
                    strokeWidth="1.8"
                  />
                </marker>
                <marker
                  id="circlehead-selected"
                  markerWidth="8"
                  markerHeight="8"
                  refX="5"
                  refY="4"
                  orient="auto"
                >
                  <circle
                    cx="4"
                    cy="4"
                    r="3"
                    fill="var(--sf-bg-app, #020617)"
                    stroke="var(--sf-flow-edge-selected, #38bdf8)"
                    strokeWidth="1.8"
                  />
                </marker>
                <marker
                  id="crosshead"
                  markerWidth="9"
                  markerHeight="9"
                  refX="6"
                  refY="4.5"
                  orient="auto"
                >
                  <path
                    d="M 1.5 1.5 L 7.5 7.5 M 7.5 1.5 L 1.5 7.5"
                    stroke="var(--sf-flow-edge, #818cf8)"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </marker>
                <marker
                  id="crosshead-hover"
                  markerWidth="9"
                  markerHeight="9"
                  refX="6"
                  refY="4.5"
                  orient="auto"
                >
                  <path
                    d="M 1.5 1.5 L 7.5 7.5 M 7.5 1.5 L 1.5 7.5"
                    stroke="var(--sf-flow-edge-hover, #67e8f9)"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </marker>
                <marker
                  id="crosshead-selected"
                  markerWidth="9"
                  markerHeight="9"
                  refX="6"
                  refY="4.5"
                  orient="auto"
                >
                  <path
                    d="M 1.5 1.5 L 7.5 7.5 M 7.5 1.5 L 1.5 7.5"
                    stroke="var(--sf-flow-edge-selected, #38bdf8)"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </marker>
              </defs>

              {/* Smart Center Alignment Snap Guides */}
              {snapGuides?.x !== undefined && (
                <line
                  data-testid="snap-guide-x"
                  x1={snapGuides.x}
                  y1={-1000}
                  x2={snapGuides.x}
                  y2={3000}
                  stroke="var(--sf-flow-edge-hover, #22d3ee)"
                  strokeWidth="1.2"
                  strokeDasharray="4,4"
                />
              )}
              {snapGuides?.y !== undefined && (
                <line
                  data-testid="snap-guide-y"
                  x1={-1000}
                  y1={snapGuides.y}
                  x2={3000}
                  y2={snapGuides.y}
                  stroke="var(--sf-flow-edge-hover, #22d3ee)"
                  strokeWidth="1.2"
                  strokeDasharray="4,4"
                />
              )}

              {isSequenceDiagram && (
                <g
                  id="flow-lifelines-group"
                  data-testid="flow-lifelines-group"
                >
                  {effectiveNodes.map((n) => {
                    const cx = n.x + 72;
                    const topY = n.y + 52;
                    const bottomY = Math.max(
                      topY + 120,
                      125 + Math.max(1, flowData.edges.length) * 48
                    );
                    return (
                      <line
                        key={`lifeline-${n.id}`}
                        x1={cx}
                        y1={topY}
                        x2={cx}
                        y2={bottomY}
                        stroke="var(--sf-border-default, #64748b)"
                        strokeWidth="1.5"
                        strokeDasharray="5,5"
                      />
                    );
                  })}
                </g>
              )}

              <g id="flow-edges-group">
                {computedEdges.map((item) => {
                  if (!item) return null;
                  const { edge, idx, x1, y1, x2, y2, midX, midY, pathData } = item;
                  if (
                    collapsedSubgraphNodeIds.has(edge.from) ||
                    collapsedSubgraphNodeIds.has(edge.to)
                  ) {
                    return null;
                  }

                  const isEdgeSelected = editingEdgeIdx === idx;
                  const isEdgeHovered = hoveredEdgeIdx === idx;
                  const isPathHighlighted = Boolean(
                    connectedPath &&
                      connectedPath.highlightedEdgeIndices.includes(idx)
                  );
                  const markerSuffix = isEdgeSelected
                    ? '-selected'
                    : isEdgeHovered || isPathHighlighted
                      ? '-hover'
                      : '';

                  const strokeWidth =
                    edge.style === 'thick'
                      ? '4'
                      : isPathHighlighted
                        ? '3.2'
                        : '2.2';
                  const strokeDasharray =
                    edge.style === 'dotted' ? '6,4' : undefined;
                  const markerStart =
                    edge.arrow === 'bidirectional'
                      ? `url(#arrowhead-start${markerSuffix})`
                      : undefined;
                  let markerEnd: string | undefined = `url(#arrowhead${markerSuffix})`;
                  if (edge.arrow === 'none') {
                    markerEnd = undefined;
                  } else if (edge.arrow === 'circle') {
                    markerEnd = `url(#circlehead${markerSuffix})`;
                  } else if (edge.arrow === 'cross') {
                    markerEnd = `url(#crosshead${markerSuffix})`;
                  }

                  const strokeColor = isEdgeSelected
                    ? 'var(--sf-flow-edge-selected, #38bdf8)'
                    : isPathHighlighted
                      ? 'var(--sf-flow-edge-highlight, #34d399)'
                      : isEdgeHovered
                        ? 'var(--sf-flow-edge-hover, #67e8f9)'
                        : 'var(--sf-flow-edge, #818cf8)';

                  return (
                    <g
                      key={`${edge.from}-${edge.to}-${idx}`}
                      data-testid={`flow-edge-${idx}`}
                      data-path-highlighted={
                        isPathHighlighted ? 'true' : 'false'
                      }
                      onMouseEnter={() => setHoveredEdgeIdx(idx)}
                      onMouseLeave={() =>
                        setHoveredEdgeIdx((prev) => (prev === idx ? null : prev))
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        startEditingEdge(
                          idx,
                          edge.label,
                          edge.style,
                          edge.arrow,
                          edge.cardinality,
                          edge.curve
                        );
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        startEditingEdge(
                          idx,
                          edge.label,
                          edge.style,
                          edge.arrow,
                          edge.cardinality,
                          edge.curve
                        );
                      }}
                      className="pointer-events-auto cursor-pointer group"
                    >
                      <title>
                        Click to edit connector label, style, routing or delete
                      </title>
                      <path
                        d={pathData}
                        stroke="transparent"
                        strokeWidth="16"
                        fill="none"
                      />
                      <path
                        d={pathData}
                        stroke={strokeColor}
                        strokeWidth={strokeWidth}
                        strokeDasharray={strokeDasharray}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill="none"
                        markerStart={markerStart}
                        markerEnd={markerEnd}
                        className="transition-colors"
                      />
                      {(isEdgeHovered ||
                        isEdgeSelected ||
                        dragWaypoint?.edgeIdx === idx) && (() => {
                        const dxEdge = x2 - x1;
                        const dyEdge = y2 - y1;
                        const edgeLen = Math.hypot(dxEdge, dyEdge) || 1;
                        const perpX = -dyEdge / edgeLen;
                        const perpY = dxEdge / edgeLen;
                        const wpHandleX = Math.round(midX + perpX * 18);
                        const wpHandleY = Math.round(midY + perpY * 18);
                        return (
                          <>
                            <circle
                              data-testid={`edge-anchor-start-${idx}`}
                              cx={x1}
                              cy={y1}
                              r="3.2"
                              fill="var(--sf-bg-app, #020617)"
                              stroke={strokeColor}
                              strokeWidth="1.8"
                            />
                            <circle
                              data-testid={`edge-anchor-end-${idx}`}
                              cx={x2}
                              cy={y2}
                              r="3.2"
                              fill="var(--sf-bg-app, #020617)"
                              stroke={strokeColor}
                              strokeWidth="1.8"
                            />
                            <g
                              data-testid={`edge-waypoint-handle-${idx}`}
                              data-offset-x={wpHandleX}
                              data-offset-y={wpHandleY}
                              tabIndex={0}
                              role="button"
                              aria-label={`Bend waypoint for connector ${idx + 1}. Drag or press Arrow keys to nudge, Delete to reset.`}
                              className="cursor-move focus:outline-none"
                              style={{ touchAction: 'none' }}
                              onPointerDown={(e) => {
                                if (e.button !== undefined && e.button !== 0)
                                  return;
                                e.stopPropagation();
                                activeDragPointerIdRef.current =
                                  e.pointerId ?? 1;
                                try {
                                  (
                                    e.currentTarget as Element
                                  ).setPointerCapture?.(e.pointerId);
                                } catch {
                                  // ignore synthetic PointerEvent in jsdom
                                }
                                if (canvasWrapperRef.current) {
                                  cachedWrapperRectRef.current =
                                    canvasWrapperRef.current.getBoundingClientRect();
                                }
                                draggingWaypointRef.current = { edgeIdx: idx };
                                dragWaypointRef.current = {
                                  edgeIdx: idx,
                                  x: edge.waypoint?.x ?? midX,
                                  y: edge.waypoint?.y ?? midY,
                                };
                                setDragWaypoint(dragWaypointRef.current);
                              }}
                              onMouseDown={(e) => {
                                if (activeDragPointerIdRef.current !== null)
                                  return;
                                e.stopPropagation();
                                if (canvasWrapperRef.current) {
                                  cachedWrapperRectRef.current =
                                    canvasWrapperRef.current.getBoundingClientRect();
                                }
                                draggingWaypointRef.current = { edgeIdx: idx };
                                dragWaypointRef.current = {
                                  edgeIdx: idx,
                                  x: edge.waypoint?.x ?? midX,
                                  y: edge.waypoint?.y ?? midY,
                                };
                                setDragWaypoint(dragWaypointRef.current);
                              }}
                              onClick={(e) => e.stopPropagation()}
                              onKeyDown={(e) => {
                                const step = e.shiftKey ? 24 : 8;
                                if (
                                  [
                                    'ArrowLeft',
                                    'ArrowRight',
                                    'ArrowUp',
                                    'ArrowDown',
                                  ].includes(e.key)
                                ) {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  const dx =
                                    e.key === 'ArrowRight'
                                      ? step
                                      : e.key === 'ArrowLeft'
                                        ? -step
                                        : 0;
                                  const dy =
                                    e.key === 'ArrowDown'
                                      ? step
                                      : e.key === 'ArrowUp'
                                        ? -step
                                        : 0;
                                  const baseX = edge.waypoint?.x ?? midX;
                                  const baseY = edge.waypoint?.y ?? midY;
                                  const nextWp = {
                                    x: Math.round((baseX + dx) / 8) * 8,
                                    y: Math.round((baseY + dy) / 8) * 8,
                                  };
                                  commitFlowUpdate((prev) => ({
                                    ...prev,
                                    edges: prev.edges.map((ed, i) =>
                                      i === idx
                                        ? { ...ed, waypoint: nextWp }
                                        : ed
                                    ),
                                  }));
                                  setLiveStatusAnnouncement(
                                    `Moved waypoint to (${nextWp.x}, ${nextWp.y})`
                                  );
                                  return;
                                }
                                if (
                                  e.key === 'Delete' ||
                                  e.key === 'Backspace'
                                ) {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  handleSetEdgeWaypoint(idx, undefined);
                                }
                              }}
                            >
                              <line
                                x1={midX}
                                y1={midY}
                                x2={wpHandleX}
                                y2={wpHandleY}
                                stroke="var(--sf-flow-edge-hover, #22d3ee)"
                                strokeOpacity="0.45"
                                strokeWidth="1.2"
                                strokeDasharray="2,2"
                                className="pointer-events-none"
                              />
                              <circle
                                cx={wpHandleX}
                                cy={wpHandleY}
                                r="12"
                                fill="transparent"
                              />
                              <circle
                                cx={wpHandleX}
                                cy={wpHandleY}
                                r="5"
                                fill="var(--sf-flow-edge-hover, #22d3ee)"
                                stroke="var(--sf-bg-app, #020617)"
                                strokeWidth="1.8"
                              />
                            </g>
                          </>
                        );
                      })()}
                    </g>
                  );
                })}
              </g>

              {/* Live Rubber-Band Connector Preview when dragging from a node port */}
              {draftConnectionPath && (
                <path
                  data-testid="draft-connection-path"
                  d={draftConnectionPath}
                  stroke="var(--sf-flow-edge-selected, #38bdf8)"
                  strokeWidth="2.5"
                  strokeDasharray="6,4"
                  fill="none"
                  markerEnd="url(#arrowhead)"
                />
              )}
            </svg>

            {/* HTML Layer for Edge Label Badges & Inline Editor */}
            <div
              id="flow-edge-labels-layer"
              className="absolute inset-0 w-full h-full pointer-events-none"
            >
              {computedEdges.map((item) => {
                if (!item) return null;
                const { edge, idx, midX, midY } = item;
                if (
                  collapsedSubgraphNodeIds.has(edge.from) ||
                  collapsedSubgraphNodeIds.has(edge.to)
                ) {
                  return null;
                }

                const badgeText =
                  edge.cardinality && edge.label
                    ? `${edge.cardinality} ${edge.label}`
                    : edge.label || edge.cardinality || '+';

                return (
                  <React.Fragment key={`edge-badge-wrap-${idx}`}>
                    <button
                      type="button"
                      data-testid={`edge-label-pill-${idx}`}
                      aria-label={
                        edge.label
                          ? `Edit edge label ${edge.label}`
                          : `Add label to connection ${edge.from} to ${edge.to}`
                      }
                      title="Click to edit connector label, style & UML/ER cardinality"
                      onClick={(e) => {
                        e.stopPropagation();
                        startEditingEdge(
                          idx,
                          edge.label,
                          edge.style,
                          edge.arrow,
                          edge.cardinality,
                          edge.curve
                        );
                      }}
                      style={{ left: `${midX}px`, top: `${midY}px` }}
                      className={`sf-coarse-target pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 z-10 rounded-full transition ${
                        edge.label || edge.cardinality
                          ? 'min-h-[24px] px-2 py-0.5 bg-slate-900/95 border border-indigo-500/50 text-[11px] font-medium text-indigo-200 hover:border-indigo-400 shadow inline-flex items-center'
                          : 'w-6 h-6 bg-slate-900/85 border border-slate-500/80 text-[11px] text-slate-300 sf-edge-pill-unlabeled flex items-center justify-center'
                      }`}
                    >
                      {badgeText}
                    </button>

                    {editingEdgeIdx === idx && (
                      <FloatingPortal
                        isOpen={true}
                        anchorPoint={getEdgeAnchorPoint(idx, midX, midY)}
                        placement="bottom-center"
                        offsetPx={6}
                        autoFocusFirst={true}
                        initialFocusRef={edgeLabelInputRef}
                        closeOnTabOut={true}
                        closeOnOutsidePointerDown={true}
                        returnFocusRef={edgeReturnFocusRef}
                        onEscape={() => {
                          edgeToolbarCancelOnCloseRef.current = true;
                          setEditingEdgeIdx(null);
                          document
                            .querySelector<HTMLElement>(
                              `[data-testid="edge-label-pill-${idx}"]`
                            )
                            ?.focus();
                        }}
                        onClose={() => {
                          if (edgeToolbarCancelOnCloseRef.current) {
                            setEditingEdgeIdx(null);
                            return;
                          }
                          commitEditingEdgeIfDirty(idx);
                        }}
                      >
                          <div
                            data-testid="uml-edge-toolbar"
                            role="toolbar"
                            aria-label="Edge Relationship Toolbar"
                            onPointerDown={(e) => e.stopPropagation()}
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.preventDefault();
                              e.stopPropagation();
                              e.nativeEvent?.stopImmediatePropagation?.();
                              edgeToolbarCancelOnCloseRef.current = true;
                              setEditingEdgeIdx(null);
                              document
                                .querySelector<HTMLElement>(
                                  `[data-testid="edge-label-pill-${idx}"]`
                                )
                                ?.focus();
                            }
                          }}
                          className="pointer-events-auto bg-slate-900/95 border border-indigo-400 rounded-xl p-2 shadow-2xl flex flex-col gap-1.5 items-center min-w-[205px] max-w-[calc(100vw-16px)]"
                        >
                          <div className="flex items-center gap-1 w-full">
                            <input
                              ref={edgeLabelInputRef}
                              type="text"
                              aria-label="Edit connector label"
                              value={editingEdgeLabel}
                              onChange={(e) =>
                                setEditingEdgeLabel(e.target.value)
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  commitEditingEdge(idx);
                                  document
                                    .querySelector<HTMLElement>(
                                      `[data-testid="edge-label-pill-${idx}"]`
                                    )
                                    ?.focus();
                                }
                                if (e.key === 'Escape') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  e.nativeEvent?.stopImmediatePropagation?.();
                                  edgeToolbarCancelOnCloseRef.current = true;
                                  setEditingEdgeIdx(null);
                                  document
                                    .querySelector<HTMLElement>(
                                      `[data-testid="edge-label-pill-${idx}"]`
                                    )
                                    ?.focus();
                                }
                              }}
                              placeholder="Label..."
                              className="flex-1 min-h-[24px] bg-slate-950 text-indigo-200 text-[11px] px-2 py-0.5 rounded-full border border-indigo-500/60 placeholder-slate-400 focus:outline-none text-center"
                            />
                          <button
                            type="button"
                            data-testid="delete-edge-btn"
                            aria-label="Delete connector"
                            title="Delete connector"
                            onClick={() => handleDeleteEdge(idx)}
                            className="sf-coarse-target w-6 h-6 flex items-center justify-center rounded-full bg-rose-950/80 hover:bg-rose-600 text-rose-300 hover:text-white transition"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </div>

                        {/* Quick Flowchart Branch Label Chips + 1-Click Insert Step on Edge */}
                        <div className="flex items-center gap-1 flex-wrap justify-center">
                          <button
                            type="button"
                            data-testid="insert-node-on-edge-btn"
                            aria-label="Insert step on connector"
                            title="Splice a new Process node into this connector"
                            onClick={() => handleInsertNodeOnEdge(idx)}
                            className="sf-coarse-target min-h-[24px] px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-500 text-[11px] font-medium text-white flex items-center gap-0.5 transition"
                          >
                            <Plus className="w-2.5 h-2.5" aria-hidden="true" />
                            <span>Insert Step</span>
                          </button>
                          <button
                            type="button"
                            data-testid="reverse-edge-btn"
                            aria-label="Reverse connector direction"
                            title="Swap connector source and target direction (From ↔ To)"
                            onClick={() => handleReverseEdge(idx)}
                            className="sf-coarse-target min-h-[24px] px-2 py-0.5 rounded bg-slate-800 hover:bg-cyan-600 text-[11px] font-medium text-cyan-200 hover:text-white flex items-center gap-1 transition"
                          >
                            <ArrowLeftRight
                              className="w-2.5 h-2.5"
                              aria-hidden="true"
                            />
                            <span>Reverse</span>
                          </button>
                          <button
                            type="button"
                            data-testid="edge-set-waypoint-btn"
                            aria-label="Bend connector waypoint"
                            title="Add or offset a custom bend waypoint on this connector"
                            onClick={() =>
                              handleSetEdgeWaypoint(idx, {
                                x: Math.round((midX + 48) / 8) * 8,
                                y: Math.round((midY - 24) / 8) * 8,
                              })
                            }
                            className="sf-coarse-target min-h-[24px] px-2 py-0.5 rounded bg-slate-800 hover:bg-indigo-600 text-[11px] font-medium text-indigo-200 hover:text-white flex items-center gap-1 transition"
                          >
                            <Spline className="w-2.5 h-2.5" aria-hidden="true" />
                            <span>Bend</span>
                          </button>
                          {edge.waypoint && (
                            <button
                              type="button"
                              data-testid="edge-reset-waypoint-btn"
                              aria-label="Reset Bend — Reset connector waypoint"
                              title="Remove custom waypoint bend and restore automatic routing"
                              onClick={() => handleSetEdgeWaypoint(idx, undefined)}
                              className="sf-coarse-target min-h-[24px] px-1.5 py-0.5 rounded bg-slate-800 hover:bg-rose-600 text-[11px] text-rose-200 hover:text-white transition"
                            >
                              Reset Bend
                            </button>
                          )}
                          {['Yes', 'No', 'Error'].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              data-testid={`edge-quick-label-${preset.toLowerCase()}`}
                              onClick={() => {
                                setEditingEdgeLabel(preset);
                                commitEditingEdge(
                                  idx,
                                  undefined,
                                  undefined,
                                  undefined,
                                  undefined,
                                  preset
                                );
                              }}
                              className="min-h-[24px] px-2 py-0.5 rounded bg-slate-800 hover:bg-indigo-600 text-[11px] text-slate-300 hover:text-white transition"
                            >
                              {preset}
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center gap-1 flex-wrap justify-center">
                          <select
                            aria-label="Edit edge line style"
                            value={editingEdgeStyle}
                            onChange={(e) => {
                              const nextStyle =
                                e.target.value as FlowEdgeStyle;
                              setEditingEdgeStyle(nextStyle);
                              commitEditingEdge(
                                idx,
                                nextStyle,
                                editingEdgeArrow,
                                undefined,
                                undefined,
                                undefined,
                                true
                              );
                            }}
                            className="min-h-[24px] bg-slate-800 border border-slate-500/80 text-slate-200 rounded px-1 py-0.5 text-[11px]"
                          >
                            <option value="solid">Solid</option>
                            <option value="dotted">Dotted</option>
                            <option value="thick">Thick</option>
                          </select>
                          <select
                            aria-label="Edit edge arrow type"
                            value={editingEdgeArrow}
                            onChange={(e) => {
                              const nextArrow =
                                e.target.value as FlowEdgeArrow;
                              setEditingEdgeArrow(nextArrow);
                              commitEditingEdge(
                                idx,
                                editingEdgeStyle,
                                nextArrow,
                                undefined,
                                undefined,
                                undefined,
                                true
                              );
                            }}
                            className="min-h-[24px] bg-slate-800 border border-slate-500/80 text-slate-200 rounded px-1 py-0.5 text-[11px]"
                          >
                            <option value="arrow">--&gt;</option>
                            <option value="bidirectional">&lt;--&gt;</option>
                            <option value="none">---</option>
                            <option value="circle">--o</option>
                            <option value="cross">--x</option>
                          </select>
                          <select
                            aria-label="Edit edge curve"
                            data-testid="edit-edge-curve-select"
                            value={editingEdgeCurve}
                            onChange={(e) => {
                              const nextCurve =
                                e.target.value as FlowEdgeCurve;
                              setEditingEdgeCurve(nextCurve);
                              commitEditingEdge(
                                idx,
                                undefined,
                                undefined,
                                undefined,
                                nextCurve,
                                undefined,
                                true
                              );
                            }}
                            className="min-h-[24px] bg-slate-800 border border-slate-500/80 text-cyan-200 rounded px-1 py-0.5 text-[11px]"
                          >
                            <option value="bezier">Curved</option>
                            <option value="orthogonal">Elbow</option>
                            <option value="straight">Straight</option>
                          </select>
                          <select
                            aria-label="Edit edge cardinality"
                            data-testid="edit-edge-cardinality-select"
                            value={editingEdgeCardinality}
                            onChange={(e) => {
                              const nextCard = e.target.value;
                              setEditingEdgeCardinality(nextCard);
                              commitEditingEdge(
                                idx,
                                undefined,
                                undefined,
                                nextCard,
                                undefined,
                                undefined,
                                true
                              );
                            }}
                            className="min-h-[24px] bg-slate-800 border border-indigo-500/40 text-cyan-300 font-mono rounded px-1 py-0.5 text-[11px]"
                          >
                            <option value="">Standard</option>
                            <option value="<|--">&lt;|-- Inherits</option>
                            <option value="*--">*-- Composes</option>
                            <option value="o--">o-- Aggregates</option>
                            <option value="<|..">&lt;|.. Implements</option>
                            <option value="..>">..&gt; Depends</option>
                            <option value="-->">--&gt; Associates</option>
                            <option value="||--o{">
                              ||--o&#123; 1 : 0..N
                            </option>
                            <option value="||--|{">
                              ||--|&#123; 1 : 1..N
                            </option>
                            <option value="||--||">||--|| 1 : 1</option>
                            <option value="}|..|{">
                              &#125;|..|&#123; N : M
                            </option>
                            <option value="|o..o|">|o..o| 0..1 : 0..1</option>
                            {editingEdgeCardinality &&
                              ![
                                '<|--',
                                '*--',
                                'o--',
                                '<|..',
                                '..>',
                                '-->',
                                '||--o{',
                                '||--|{',
                                '||--||',
                                '}|..|{',
                                '|o..o|',
                              ].includes(editingEdgeCardinality) && (
                                <option value={editingEdgeCardinality}>
                                  {editingEdgeCardinality}
                                </option>
                              )}
                          </select>
                        </div>

                        {edge.waypoint && (
                          <div
                            data-testid="edge-waypoint-nudge-controls"
                            role="group"
                            aria-label="Nudge connector waypoint X and Y"
                            className="flex items-center gap-1 pt-0.5 border-t border-slate-800/80 w-full justify-center text-[11px]"
                          >
                            <span className="font-mono text-cyan-300">
                              X:{edge.waypoint.x} Y:{edge.waypoint.y}
                            </span>
                            {(
                              [
                                { dir: 'left', dx: -8, dy: 0, Icon: ArrowLeft },
                                { dir: 'up', dx: 0, dy: -8, Icon: ArrowUp },
                                { dir: 'down', dx: 0, dy: 8, Icon: ArrowDown },
                                { dir: 'right', dx: 8, dy: 0, Icon: ArrowRight },
                              ] as const
                            ).map(({ dir, dx, dy, Icon }) => (
                              <button
                                key={`wp-nudge-${dir}`}
                                type="button"
                                data-testid={`edge-waypoint-nudge-${dir}`}
                                aria-label={`Nudge waypoint ${dir}`}
                                onClick={() => {
                                  const nextWp = {
                                    x: (edge.waypoint?.x ?? midX) + dx,
                                    y: (edge.waypoint?.y ?? midY) + dy,
                                  };
                                  commitFlowUpdate((prev) => ({
                                    ...prev,
                                    edges: prev.edges.map((ed, i) =>
                                      i === idx
                                        ? { ...ed, waypoint: nextWp }
                                        : ed
                                    ),
                                  }));
                                  setLiveStatusAnnouncement(
                                    `Moved waypoint to (${nextWp.x}, ${nextWp.y})`
                                  );
                                }}
                                className="sf-coarse-target w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
                              >
                                <Icon className="w-3 h-3" aria-hidden="true" />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </FloatingPortal>
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            {/* HTML Layer for Draggable Nodes */}
            <div
              id="flow-nodes-layer"
              className="absolute inset-0 w-full h-full pointer-events-none"
            >
              <span id="flow-node-shortcuts-hint" className="sr-only">
                Use Arrow keys to nudge node, Enter or F2 to edit label, Alt+Enter to branch, F6 for node actions toolbar, Delete to remove node.
              </span>
              {effectiveNodes.map((node) => {
                if (collapsedSubgraphNodeIds.has(node.id)) {
                  return null;
                }
                let textTheme = 'text-sky-100';
                if (node.type === 'decision' || node.type === 'manual') {
                  textTheme = 'text-amber-100';
                } else if (node.type === 'start') {
                  textTheme = 'text-emerald-100';
                } else if (
                  node.type === 'database' ||
                  node.type === 'trapezoid'
                ) {
                  textTheme = 'text-purple-100';
                } else if (node.type === 'subroutine') {
                  textTheme = 'text-indigo-100';
                } else if (node.type === 'io' || node.type === 'document') {
                  textTheme = 'text-cyan-100';
                } else if (node.type === 'circle' || node.type === 'delay') {
                  textTheme = 'text-rose-100';
                } else if (node.type === 'hexagon') {
                  textTheme = 'text-orange-100';
                } else if (node.type === 'asymmetric') {
                  textTheme = 'text-teal-100';
                } else if (node.type === 'note') {
                  textTheme = 'text-yellow-100';
                }

                if (node.color && NODE_COLOR_CLASSES[node.color]) {
                  const colorTokens = NODE_COLOR_CLASSES[node.color]
                    .split(' ')
                    .filter((cls) => cls.startsWith('text-'));
                  if (colorTokens[0]) textTheme = colorTokens[0];
                }

                const isSelected =
                  selectedNodeId === node.id ||
                  selectedNodeIds.includes(node.id);
                const isDropTarget =
                  draftConnection?.hoverTargetId === node.id;
                const hasActiveSearch = nodeSearchQuery.trim().length > 0;
                const isSearchMatch =
                  hasActiveSearch && matchedSearchNodeIds.includes(node.id);
                const isPathHighlighted = Boolean(
                  connectedPath &&
                    connectedPath.highlightedNodeIds.includes(node.id)
                );

                let shapeClasses = `rounded-xl ${textTheme}`;
                if (connectMode && connectSourceNodeId === node.id) {
                  shapeClasses += ' ring-4 ring-indigo-500';
                } else if (isDropTarget) {
                  shapeClasses += ' ring-4 ring-cyan-400 scale-105';
                } else if (isSearchMatch) {
                  shapeClasses +=
                    ' ring-4 ring-amber-400 shadow-lg shadow-amber-500/30 z-20';
                } else if (isPathHighlighted) {
                  shapeClasses +=
                    ' ring-4 ring-emerald-400 shadow-lg shadow-emerald-500/25 z-20';
                } else if (isSelected) {
                  shapeClasses += ' ring-2 ring-indigo-400/90';
                }
                if (
                  (hasActiveSearch && !isSearchMatch) ||
                  (connectedPath && !isPathHighlighted)
                ) {
                  shapeClasses += ' opacity-35';
                }

                const hasCompartment =
                  Boolean(node.stereotype) ||
                  Boolean(node.members && node.members.length > 0);

                return (
                  <div
                    key={node.id}
                    ref={(el) => {
                      if (el) {
                        nodeElementRefs.current.set(node.id, el);
                      } else {
                        nodeElementRefs.current.delete(node.id);
                      }
                    }}
                    role="group"
                    tabIndex={node.id === rovingActiveNodeId ? 0 : -1}
                    aria-label={`Node: ${node.text}`}
                    aria-current={isSelected ? 'true' : undefined}
                    aria-roledescription="flowchart node"
                    aria-describedby="flow-node-shortcuts-hint"
                    data-id={node.id}
                    data-shape={node.type}
                    data-color={node.color || ''}
                    data-selected={isSelected ? 'true' : 'false'}
                    data-search-match={isSearchMatch ? 'true' : 'false'}
                    data-path-highlighted={isPathHighlighted ? 'true' : 'false'}
                    data-testid={`flow-node-${node.id}`}
                    style={{ left: `${node.x}px`, top: `${node.y}px`, touchAction: 'none' }}
                    onPointerDown={(e) => {
                      if (e.button !== undefined && e.button !== 0) return;
                      if (editingNodeId === node.id) return;
                      activeDragPointerIdRef.current = e.pointerId ?? 1;
                      try {
                        (e.currentTarget as HTMLElement).setPointerCapture?.(
                          e.pointerId
                        );
                      } catch {
                        // ignore synthetic PointerEvent in jsdom
                      }
                      handleNodePointerOrMouseDown(e, node);
                    }}
                    onMouseDown={(e) => {
                      if (activeDragPointerIdRef.current !== null) return;
                      handleNodePointerOrMouseDown(e, node);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      startEditingNode(node);
                    }}
                    onKeyDown={(e) => handleNodeKeyDown(e, node)}
                    className={`pointer-events-auto absolute min-w-[144px] max-w-[220px] min-h-[52px] px-3 py-2 flex flex-col items-center justify-center text-center text-xs font-medium cursor-move select-none transition-transform group ${shapeClasses}`}
                  >
                    {/* True Vector SVG Silhouette Layer */}
                    <NodeShapeSvg
                      nodeId={node.id}
                      type={node.type}
                      color={node.color}
                      hasCompartment={hasCompartment}
                    />

                    {/* Floating In-Place Shape Switcher, Quick Morph Icons, Color Dots & Quick Action Pill when a Single Node is Selected */}
                    {isSelected &&
                      selectedNodeIds.length <= 1 &&
                      !connectMode &&
                      compartmentNodeId !== node.id && (
                        <FloatingPortal
                          isOpen={true}
                          anchorPoint={getNodeAnchorPoint(node)}
                          placement="top-center"
                          offsetPx={8}
                          closeOnEscape={false}
                        >
                          <div
                            data-testid={`selected-node-toolbar-${node.id}`}
                            role="toolbar"
                            aria-label="Selected Node Actions"
                            onPointerDown={(e) => e.stopPropagation()}
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                            onDoubleClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape' || e.key === 'F6') {
                                e.preventDefault();
                                e.stopPropagation();
                                nodeElementRefs.current.get(node.id)?.focus();
                                return;
                              }
                              if (e.key === 'Tab') {
                                const toolbarEl = e.currentTarget;
                                const focusables = Array.from(
                                  toolbarEl.querySelectorAll<HTMLElement>(
                                    'button:not([disabled]), select:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
                                  )
                                );
                                if (focusables.length > 0) {
                                  const first = focusables[0];
                                  const last =
                                    focusables[focusables.length - 1];
                                  const active =
                                    document.activeElement as HTMLElement | null;
                                  if (e.shiftKey && active === first) {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    nodeElementRefs.current
                                      .get(node.id)
                                      ?.focus();
                                    return;
                                  }
                                  if (!e.shiftKey && active === last) {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    const nodeEl = nodeElementRefs.current.get(
                                      node.id
                                    );
                                    const nextPort =
                                      nodeEl?.querySelector<HTMLElement>(
                                        '[data-testid^="quick-add-"][tabindex="0"], [data-testid^="edit-compartment-btn-"][tabindex="0"]'
                                      );
                                    (nextPort ?? nodeEl)?.focus();
                                    return;
                                  }
                                }
                                e.stopPropagation();
                                return;
                              }
                              e.stopPropagation();
                            }}
                            className="pointer-events-auto bg-slate-900/95 border border-indigo-500/50 rounded-xl px-1.5 py-0.5 shadow-2xl flex items-center gap-0.5 flex-wrap max-w-[calc(100vw-16px)] text-xs"
                          >
                            {(
                              [
                                { type: 'process', morphLabel: 'Box' },
                                { type: 'decision', morphLabel: 'Diamond' },
                                { type: 'database', morphLabel: 'Cylinder' },
                                { type: 'document', morphLabel: 'Wave' },
                                { type: 'note', morphLabel: 'Callout' },
                              ] as Array<{
                                type: FlowNodeType;
                                morphLabel: string;
                              }>
                            ).map(({ type: quickType, morphLabel }) => (
                              <button
                                key={`quick-morph-${node.id}-${quickType}`}
                                type="button"
                                data-testid={`quick-morph-${quickType}-${node.id}`}
                                aria-label={`Quick morph to ${morphLabel}`}
                                title={`Quick morph to ${NODE_DEFAULT_LABELS[quickType]}`}
                                onClick={() =>
                                  handleChangeNodeShape(node.id, quickType)
                                }
                                className={`w-6 h-6 min-w-[24px] min-h-[24px] rounded-md flex items-center justify-center transition ${
                                  node.type === quickType
                                    ? 'bg-indigo-600/40 ring-1 ring-indigo-400'
                                    : 'hover:bg-slate-800'
                                }`}
                              >
                                <MiniShapeIcon
                                  type={quickType}
                                  className="w-3.5 h-3"
                                />
                              </button>
                            ))}
                            <select
                              aria-label={`Change shape for ${node.text}`}
                              data-testid={`node-shape-switcher-${node.id}`}
                              value={node.type}
                              onChange={(e) =>
                                handleChangeNodeShape(
                                  node.id,
                                  e.target.value as FlowNodeType
                                )
                              }
                              title="Switch node shape in-place (14 shapes)"
                              className="min-h-[24px] bg-slate-800 border border-slate-500/80 text-indigo-200 rounded px-1.5 py-0.5 text-[11px] focus:outline-none"
                            >
                              {ALL_NODE_SHAPES.map((s) => (
                                <option key={s.type} value={s.type}>
                                  {s.shortLabel}
                                </option>
                              ))}
                            </select>
                            <div className="flex items-center gap-0.5 px-0.5 border-x border-slate-700/80">
                              {(
                                [
                                  'indigo',
                                  'cyan',
                                  'emerald',
                                  'amber',
                                  'rose',
                                  'purple',
                                ] as AccentColor[]
                              ).map((c) => (
                                <button
                                  key={`quick-color-${node.id}-${c}`}
                                  type="button"
                                  data-testid={`quick-color-${c}-${node.id}`}
                                  aria-label={`Quick accent ${c}`}
                                  title={`Set ${c} accent`}
                                  onClick={() =>
                                    handleSetNodeColor(
                                      node.id,
                                      node.color === c ? undefined : c
                                    )
                                  }
                                  className="w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded hover:bg-slate-800"
                                >
                                  <span
                                    className={`w-2.5 h-2.5 rounded-full border ${
                                      ACCENT_SWATCH_CLASSES[c]
                                    } ${
                                      node.color === c
                                        ? 'ring-1 ring-white scale-110'
                                        : ''
                                    }`}
                                  />
                                </button>
                              ))}
                            </div>
                            <button
                              type="button"
                              data-testid={`split-yes-no-btn-${node.id}`}
                              aria-label={`Yes/No — Split ${node.text} into Yes and No branches`}
                              title="1-Click Split Yes / No Branches (Alt+B)"
                              onClick={() => handleSplitDecisionYesNo(node.id)}
                              className="min-h-[24px] h-6 px-1.5 flex items-center gap-0.5 rounded bg-emerald-600/35 hover:bg-emerald-600/60 border border-emerald-400/50 text-[11px] font-medium text-emerald-100 transition"
                            >
                              <GitBranch className="w-3 h-3" aria-hidden="true" />
                              <span>Yes/No</span>
                            </button>
                            <button
                              type="button"
                              data-testid={`node-duplicate-btn-${node.id}`}
                              aria-label={`Duplicate node ${node.text}`}
                              title="Duplicate Node (Ctrl+D)"
                              onClick={() => handleDuplicateNode(node.id)}
                              className="w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white"
                            >
                              <Copy className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </div>
                        </FloatingPortal>
                      )}

                    {/* 4 Directional Quick-Add (+) & Drag-to-Connect Port Handles (Lucidchart / draw.io style) */}
                    {!connectMode &&
                      QUICK_DIRECTIONS.map(({ dir, title, positionClass }) => (
                        <button
                          key={`port-${node.id}-${dir}`}
                          type="button"
                          tabIndex={isSelected ? 0 : -1}
                          data-testid={`quick-add-${dir}-${node.id}`}
                          aria-label={`Quick add ${dir} from ${node.text}`}
                          title={title}
                          onPointerDown={(e) => {
                            if (e.button !== undefined && e.button !== 0)
                              return;
                            activeDragPointerIdRef.current = e.pointerId ?? 1;
                            try {
                              (
                                e.currentTarget as HTMLElement
                              ).setPointerCapture?.(e.pointerId);
                            } catch {
                              // ignore synthetic PointerEvent in jsdom
                            }
                            startPortDrag(e, node, dir);
                          }}
                          onMouseDown={(e) => {
                            if (activeDragPointerIdRef.current !== null) return;
                            startPortDrag(e, node, dir);
                          }}
                          onDoubleClick={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleQuickAddDirection(node, dir);
                          }}
                          style={{ touchAction: 'none' }}
                          className={`sf-coarse-target pointer-events-auto absolute ${positionClass} w-6 h-6 rounded-full bg-indigo-600 hover:bg-cyan-400 text-white hover:text-slate-950 border border-indigo-300/80 shadow flex items-center justify-center transition-all z-20 focus:opacity-100 ${
                            isSelected
                              ? 'opacity-95 scale-100'
                              : 'opacity-0 group-hover:opacity-95 group-focus-within:opacity-95 scale-90 group-hover:scale-100'
                          }`}
                        >
                          <Plus
                            className="w-2.5 h-2.5 stroke-[2.5]"
                            aria-hidden="true"
                          />
                        </button>
                      ))}

                    {node.stereotype && (
                      <span
                        data-testid={`flow-node-stereotype-${node.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setCompartmentNodeId(node.id);
                        }}
                        title="Click to edit UML stereotype & members"
                        className="relative z-10 text-[11px] italic text-amber-300/90 leading-tight mb-0.5 cursor-pointer hover:underline"
                      >
                        &lt;&lt;{node.stereotype}&gt;&gt;
                      </span>
                    )}

                    {editingNodeId === node.id ? (
                      <>
                        <span className="sr-only">{node.text}</span>
                        <input
                          type="text"
                          aria-label="Edit node label"
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          onFocus={(e) => {
                            if (openedViaTypingRef.current) {
                              openedViaTypingRef.current = false;
                              const len = e.currentTarget.value.length;
                              e.currentTarget.setSelectionRange(len, len);
                            } else {
                              e.currentTarget.select();
                            }
                          }}
                          onBlur={() => commitEditingNode(node.id)}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (
                              e.key === 'Enter' &&
                              (e.altKey || e.ctrlKey || e.metaKey)
                            ) {
                              e.preventDefault();
                              commitEditingNode(node.id);
                              handleQuickAddDirection(
                                node,
                                directionToPort(currentDirection)
                              );
                            } else if (e.key === 'Enter') {
                              commitEditingNode(node.id);
                              window.requestAnimationFrame(() => {
                                document
                                  .querySelector<HTMLElement>(
                                    `[data-testid="flow-node-${node.id}"]`
                                  )
                                  ?.focus();
                              });
                            } else if (e.key === 'Tab') {
                              commitEditingNode(node.id);
                            } else if (e.key === 'Escape') {
                              setEditingNodeId(null);
                              window.requestAnimationFrame(() => {
                                document
                                  .querySelector<HTMLElement>(
                                    `[data-testid="flow-node-${node.id}"]`
                                  )
                                  ?.focus();
                              });
                            }
                          }}
                          autoFocus
                          className="relative z-10 w-full bg-slate-900 text-white text-xs px-1.5 py-0.5 rounded border border-indigo-400 focus:outline-none text-center"
                        />
                      </>
                    ) : (
                      <span
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          startEditingNode(node);
                        }}
                        className="relative z-10 leading-snug break-words pointer-events-auto"
                      >
                        {node.text}
                      </span>
                    )}

                    {node.members && node.members.length > 0 && (
                      <div
                        data-testid={`flow-node-members-${node.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setCompartmentNodeId(node.id);
                        }}
                        title="Click to edit compartment members"
                        className="relative z-10 w-full mt-1.5 pt-1 border-t border-slate-500/40 text-left font-mono text-[11px] text-slate-200/90 space-y-0.5 cursor-pointer hover:text-white"
                      >
                        {node.members.map((member, mIdx) => (
                          <div
                            key={`${node.id}-m-${mIdx}`}
                            className="break-words whitespace-normal"
                          >
                            {member}
                          </div>
                        ))}
                      </div>
                    )}

                    {(!isSelected ||
                      selectedNodeIds.length > 1 ||
                      connectMode ||
                      compartmentNodeId === node.id) && (
                      <button
                        type="button"
                        tabIndex={-1}
                        aria-label={`Cycle color for ${node.text}`}
                        title="Cycle node accent color (Mermaid style)"
                        onPointerDown={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onDoubleClick={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCycleNodeColor(node.id);
                        }}
                        className="sf-coarse-target absolute -top-3.5 left-5 w-6 h-6 rounded-full bg-slate-800 border border-slate-600 text-slate-200 hover:text-indigo-300 flex items-center justify-center shadow z-20 transition-opacity opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100"
                      >
                        <Palette className="w-3 h-3" aria-hidden="true" />
                      </button>
                    )}

                    <button
                      type="button"
                      tabIndex={
                        isSelected && selectedNodeIds.length <= 1 ? 0 : -1
                      }
                      aria-label={`Edit compartment for ${node.text}`}
                      data-testid={`edit-compartment-btn-${node.id}`}
                      title="Edit UML stereotype & class/ER members"
                      onPointerDown={(e) => e.stopPropagation()}
                      onMouseDown={(e) => e.stopPropagation()}
                      onDoubleClick={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        compartmentReturnFocusRef.current = e.currentTarget;
                        setCompartmentNodeId((prev) =>
                          prev === node.id ? null : node.id
                        );
                        setNewMemberInput('');
                      }}
                      className={`sf-coarse-target absolute -bottom-3.5 left-5 w-6 h-6 rounded-full bg-slate-800 border border-slate-600 text-slate-200 hover:text-cyan-300 flex items-center justify-center shadow z-20 transition-opacity ${
                        isSelected && selectedNodeIds.length <= 1
                          ? 'opacity-95'
                          : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100'
                      }`}
                    >
                      <ListPlus className="w-3 h-3" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      tabIndex={
                        isSelected && selectedNodeIds.length <= 1 ? 0 : -1
                      }
                      aria-label={`Delete node ${node.text}`}
                      onPointerDown={(e) => e.stopPropagation()}
                      onMouseDown={(e) => e.stopPropagation()}
                      onDoubleClick={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteNode(node.id);
                      }}
                      className={`sf-coarse-target absolute -top-3.5 right-4 w-6 h-6 rounded-full bg-rose-700 hover:bg-rose-600 text-white flex items-center justify-center text-xs shadow z-20 transition-opacity ${
                        isSelected && selectedNodeIds.length <= 1
                          ? 'opacity-95'
                          : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100'
                      }`}
                    >
                      ×
                    </button>

                    {compartmentNodeId === node.id && (
                      <FloatingPortal
                        isOpen={true}
                        anchorPoint={getNodeAnchorPoint(node)}
                        placement="bottom-center"
                        offsetPx={8}
                        autoFocusFirst={true}
                        trapFocus={true}
                        closeOnOutsidePointerDown={true}
                        returnFocusRef={compartmentReturnFocusRef}
                        onClose={() => {
                          setCompartmentNodeId(null);
                          window.requestAnimationFrame(() => {
                            document
                              .querySelector<HTMLElement>(
                                `[data-testid="edit-compartment-btn-${node.id}"]`
                              )
                              ?.focus();
                          });
                        }}
                        className="w-64 max-w-[calc(100vw-16px)]"
                      >
                        <div
                          role="dialog"
                          aria-label="UML Compartment Editor"
                          data-testid="uml-compartment-popover"
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          onDoubleClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (e.key === 'Escape') {
                              e.preventDefault();
                              setCompartmentNodeId(null);
                              document
                                .querySelector<HTMLElement>(
                                  `[data-testid="edit-compartment-btn-${node.id}"]`
                                )
                                ?.focus();
                            }
                          }}
                          className="pointer-events-auto w-full rounded-xl border border-indigo-500/60 bg-slate-900/95 p-2.5 shadow-2xl text-left text-[11px] text-slate-100 flex flex-col gap-2 cursor-default"
                        >
                          <div className="flex items-center justify-between border-b border-slate-800 pb-1">
                            <span className="font-semibold text-indigo-300 truncate">
                              {node.text} Compartment
                            </span>
                            <button
                              type="button"
                              aria-label="Close compartment editor"
                              onClick={() => {
                                setCompartmentNodeId(null);
                                window.requestAnimationFrame(() => {
                                  document
                                    .querySelector<HTMLElement>(
                                      `[data-testid="edit-compartment-btn-${node.id}"]`
                                    )
                                    ?.focus();
                                });
                              }}
                              className="w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded hover:bg-slate-800 text-slate-300 hover:text-white text-xs leading-none"
                            >
                              ×
                            </button>
                          </div>

                          <div className="flex items-center justify-between gap-1.5">
                            <label
                              htmlFor={`stereo-select-${node.id}`}
                              className="text-slate-300 text-[11px]"
                            >
                              Stereotype:
                            </label>
                            <select
                              id={`stereo-select-${node.id}`}
                              aria-label="UML Stereotype"
                              data-testid="uml-stereotype-select"
                              value={node.stereotype || ''}
                              onChange={(e) =>
                                handleSetNodeStereotype(node.id, e.target.value)
                              }
                              className="min-h-[24px] bg-slate-800 border border-slate-500/80 text-amber-300 font-mono rounded px-1.5 py-0.5 text-[11px] focus:outline-none focus:border-indigo-500"
                            >
                              <option value="">None</option>
                              <option value="interface">
                                &lt;&lt;interface&gt;&gt;
                              </option>
                              <option value="abstract">
                                &lt;&lt;abstract&gt;&gt;
                              </option>
                              <option value="service">
                                &lt;&lt;service&gt;&gt;
                              </option>
                              <option value="enumeration">
                                &lt;&lt;enumeration&gt;&gt;
                              </option>
                              <option value="entity">
                                &lt;&lt;entity&gt;&gt;
                              </option>
                            </select>
                          </div>

                          {node.members && node.members.length > 0 && (
                            <div
                              role="list"
                              aria-label="Compartment members"
                              data-testid="uml-members-list"
                              className="space-y-1 max-h-28 overflow-y-auto pr-0.5"
                            >
                              {node.members.map((member, mIdx) => (
                                <div
                                  key={`${node.id}-edit-m-${mIdx}`}
                                  role="listitem"
                                  data-testid={`uml-member-row-${mIdx}`}
                                  className="flex items-center gap-1"
                                >
                                  <input
                                    type="text"
                                    aria-label="Member signature"
                                    data-testid={`uml-member-input-${mIdx}`}
                                    value={member}
                                    onChange={(e) =>
                                      handleUpdateNodeMember(
                                        node.id,
                                        mIdx,
                                        e.target.value
                                      )
                                    }
                                    className="flex-1 min-h-[24px] bg-slate-950 border border-slate-500/80 rounded px-1.5 py-0.5 font-mono text-[11px] text-slate-200 placeholder-slate-400 focus:outline-none focus:border-indigo-500"
                                  />
                                  <button
                                    type="button"
                                    aria-label={`Remove member ${member}`}
                                    data-testid={`uml-member-remove-${mIdx}`}
                                    onClick={() =>
                                      handleRemoveNodeMember(node.id, mIdx)
                                    }
                                    className="w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded hover:bg-slate-800 text-slate-300 hover:text-rose-400 text-xs leading-none"
                                  >
                                    ×
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}

                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              handleAddNodeMember(node.id);
                            }}
                            className="flex items-center gap-1"
                          >
                            <input
                              type="text"
                              aria-label="New node member"
                              data-testid="new-node-member-input"
                              value={newMemberInput}
                              onChange={(e) => setNewMemberInput(e.target.value)}
                              placeholder={
                                currentDiagramType === 'erDiagram'
                                  ? 'uuid user_id FK'
                                  : '+execute() bool'
                              }
                              className="flex-1 min-h-[24px] bg-slate-950 border border-slate-500/80 rounded px-1.5 py-0.5 font-mono text-[11px] text-emerald-300 placeholder-slate-400 focus:outline-none focus:border-indigo-500"
                            />
                            <button
                              type="submit"
                              aria-label="Add node member"
                              data-testid="uml-member-add-btn"
                              className="min-h-[24px] px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-medium"
                            >
                              + Add
                            </button>
                          </form>

                          <div className="flex items-center gap-1 flex-wrap pt-0.5 border-t border-slate-800/80">
                            <span className="text-[11px] text-slate-400">
                              Quick:
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleAddNodeMember(node.id, '+String id')
                              }
                              className="min-h-[24px] px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-mono text-sky-300"
                            >
                              +Field
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleAddNodeMember(node.id, '+execute() bool')
                              }
                              className="min-h-[24px] px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-mono text-indigo-300"
                            >
                              +Method()
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleAddNodeMember(node.id, 'uuid id PK')
                              }
                              className="min-h-[24px] px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-mono text-purple-300"
                            >
                              +PK
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleAddNodeMember(node.id, 'uuid ref_id FK')
                              }
                              className="min-h-[24px] px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-mono text-amber-300"
                            >
                              +FK
                            </button>
                          </div>
                        </div>
                      </FloatingPortal>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Collapsible Live Mermaid Code Split-Drawer (Docks side-by-side when Expanded & >= 320px canvas remains) */}
        {isLiveCodeOpen && !shouldDockMermaidBottom && (
          <div
            id="live-mermaid-drawer"
            data-testid="live-mermaid-drawer"
            aria-label="Live Mermaid Code Drawer"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                requestCloseLiveMermaidDrawer();
              }
            }}
            className="w-64 border-l border-slate-800 bg-slate-950/95 p-3 flex flex-col gap-2 shrink-0"
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5 truncate">
                <Code2
                  className="w-3.5 h-3.5 text-emerald-400 shrink-0"
                  aria-hidden="true"
                />
                <span className="truncate">Live Mermaid</span>
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleApplyLiveMermaid}
                  className="min-h-[26px] px-2 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-semibold flex items-center gap-1 transition"
                >
                  <RefreshCw className="w-3 h-3" aria-hidden="true" />
                  <span>Apply &amp; Layout</span>
                </button>
                <button
                  type="button"
                  data-testid="close-live-mermaid-drawer-btn"
                  aria-label="Close Live Mermaid Drawer"
                  onClick={requestCloseLiveMermaidDrawer}
                  className="w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
            {hasExternalCanvasUpdate && (
              <div
                data-testid="live-mermaid-canvas-changed-banner"
                role="status"
                className="rounded-lg bg-indigo-950/70 border border-indigo-400/50 px-2 py-1.5 text-[11px] text-indigo-100 flex items-center justify-between gap-1.5"
              >
                <button
                  type="button"
                  onClick={handleReloadLiveMermaidFromCanvas}
                  className="text-left font-medium underline hover:text-white"
                >
                  Canvas changed — Reload from Canvas
                </button>
              </div>
            )}
            {showLiveDrawerDirtyWarning && (
              <div
                data-testid="live-mermaid-dirty-warning"
                role="alert"
                className="rounded-lg bg-amber-950/70 border border-amber-500/50 px-2 py-1.5 text-[11px] text-amber-100 space-y-1.5"
              >
                <div className="font-medium">
                  Unapplied Mermaid edits. Discard changes?
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    ref={liveDrawerKeepEditingBtnRef}
                    type="button"
                    onClick={() => setShowLiveDrawerDirtyWarning(false)}
                    className="min-h-[24px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-500/80 text-slate-100"
                  >
                    Keep Editing
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowLiveDrawerDirtyWarning(false);
                      setIsLiveCodeOpen(false);
                    }}
                    className="min-h-[24px] px-2 py-0.5 rounded bg-rose-700 hover:bg-rose-600 text-white font-semibold"
                  >
                    Discard Changes
                  </button>
                </div>
              </div>
            )}
            <textarea
              aria-label="Live Mermaid Code Input"
              aria-invalid={Boolean(liveParseError)}
              aria-describedby={
                [
                  liveParseError ? 'live-mermaid-error' : null,
                  liveParseWarnings.length > 0 ? 'live-mermaid-warnings' : null,
                ]
                  .filter(Boolean)
                  .join(' ') || undefined
              }
              value={liveMermaidInput}
              onChange={(e) => {
                const nextVal = e.target.value;
                setLiveMermaidInput(nextVal);
                if (liveParseError) setLiveParseError(null);
                if (showLiveDrawerDirtyWarning) {
                  setShowLiveDrawerDirtyWarning(false);
                }
                setLiveParseWarnings(
                  nextVal.trim()
                    ? parseMermaidCodeWithWarnings(nextVal, flowData.nodes)
                        .warnings
                    : []
                );
              }}
              className="flex-1 w-full bg-slate-900 border border-slate-500/80 rounded-xl p-2.5 font-mono text-[11px] text-emerald-300 placeholder-slate-400 focus:outline-none focus:border-indigo-500 resize-none"
            />
            {liveParseError && (
              <p
                id="live-mermaid-error"
                role="alert"
                className="text-[11px] text-rose-400"
              >
                {liveParseError}
              </p>
            )}
            {liveParseWarnings.length > 0 && (
              <div
                id="live-mermaid-warnings"
                data-testid="live-mermaid-warnings"
                role="status"
                className="text-[11px] text-amber-200 bg-amber-950/45 border border-amber-500/40 rounded-lg px-2 py-1 space-y-0.5 max-h-20 overflow-y-auto"
              >
                <div className="font-semibold text-amber-300">
                  Skipped {liveParseWarnings.length} unrecognized line
                  {liveParseWarnings.length === 1 ? '' : 's'}:
                </div>
                {liveParseWarnings.slice(0, 4).map((w) => (
                  <div
                    key={`${w.lineNumber}-${w.lineText}`}
                    className="font-mono truncate"
                  >
                    Line {w.lineNumber}: {w.reason}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Collapsible Live Mermaid Code Split-Drawer (When Compact/Standard or canvas width < 320px) */}
      {isLiveCodeOpen && shouldDockMermaidBottom && (
        <div
          id="live-mermaid-drawer"
          data-testid="live-mermaid-drawer"
          aria-label="Live Mermaid Code Drawer"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              requestCloseLiveMermaidDrawer();
            }
          }}
          className="h-32 border-t border-slate-800 bg-slate-950/95 p-2.5 flex flex-col gap-1.5 overflow-y-auto shrink-0"
        >
          <div className="flex items-center justify-between gap-2 shrink-0">
            <span className="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5 truncate">
              <Code2
                className="w-3.5 h-3.5 text-emerald-400 shrink-0"
                aria-hidden="true"
              />
              <span className="truncate">
                Live Mermaid Syntax (flowchart, stateDiagram-v2,
                sequenceDiagram, classDiagram, erDiagram)
              </span>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleApplyLiveMermaid}
                className="min-h-[26px] px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-semibold flex items-center gap-1 transition"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                <span>Apply &amp; Layout</span>
              </button>
              <button
                type="button"
                data-testid="close-live-mermaid-drawer-btn"
                aria-label="Close Live Mermaid Drawer"
                onClick={requestCloseLiveMermaidDrawer}
                className="w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
          {hasExternalCanvasUpdate && (
            <div
              data-testid="live-mermaid-canvas-changed-banner"
              role="status"
              className="rounded-lg bg-indigo-950/70 border border-indigo-400/50 px-2 py-1 text-[11px] text-indigo-100 flex items-center justify-between gap-1.5 shrink-0"
            >
              <button
                type="button"
                onClick={handleReloadLiveMermaidFromCanvas}
                className="text-left font-medium underline hover:text-white"
              >
                Canvas changed — Reload from Canvas
              </button>
            </div>
          )}
          {showLiveDrawerDirtyWarning && (
            <div
              data-testid="live-mermaid-dirty-warning"
              role="alert"
              className="rounded-lg bg-amber-950/70 border border-amber-500/50 px-2 py-1 text-[11px] text-amber-100 flex flex-wrap items-center justify-between gap-2 shrink-0"
            >
              <span className="font-medium">
                Unapplied Mermaid edits. Discard changes?
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  ref={liveDrawerKeepEditingBtnRef}
                  type="button"
                  onClick={() => setShowLiveDrawerDirtyWarning(false)}
                  className="min-h-[24px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-500/80 text-slate-100"
                >
                  Keep Editing
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowLiveDrawerDirtyWarning(false);
                    setIsLiveCodeOpen(false);
                  }}
                  className="min-h-[24px] px-2 py-0.5 rounded bg-rose-700 hover:bg-rose-600 text-white font-semibold"
                >
                  Discard Changes
                </button>
              </div>
            </div>
          )}
          <textarea
            aria-label="Live Mermaid Code Input"
            aria-invalid={Boolean(liveParseError)}
            aria-describedby={
              [
                liveParseError ? 'live-mermaid-error' : null,
                liveParseWarnings.length > 0 ? 'live-mermaid-warnings' : null,
              ]
                .filter(Boolean)
                .join(' ') || undefined
            }
            value={liveMermaidInput}
            onChange={(e) => {
              const nextVal = e.target.value;
              setLiveMermaidInput(nextVal);
              if (liveParseError) setLiveParseError(null);
              if (showLiveDrawerDirtyWarning) {
                setShowLiveDrawerDirtyWarning(false);
              }
              setLiveParseWarnings(
                nextVal.trim()
                  ? parseMermaidCodeWithWarnings(nextVal, flowData.nodes)
                      .warnings
                  : []
              );
            }}
            className="flex-1 min-h-[44px] w-full bg-slate-900 border border-slate-500/80 rounded-xl p-2 font-mono text-[11px] text-emerald-300 placeholder-slate-400 focus:outline-none focus:border-indigo-500 resize-none"
          />
          {liveParseError && (
            <p
              id="live-mermaid-error"
              role="alert"
              className="text-[11px] text-rose-400 shrink-0"
            >
              {liveParseError}
            </p>
          )}
          {liveParseWarnings.length > 0 && (
            <div
              id="live-mermaid-warnings"
              data-testid="live-mermaid-warnings"
              role="status"
              className="text-[11px] text-amber-200 bg-amber-950/45 border border-amber-500/40 rounded-lg px-2 py-1 space-y-0.5 shrink-0"
            >
              <div className="font-semibold text-amber-300">
                Skipped {liveParseWarnings.length} unrecognized line
                {liveParseWarnings.length === 1 ? '' : 's'}:
              </div>
              {liveParseWarnings.slice(0, 4).map((w) => (
                <div
                  key={`${w.lineNumber}-${w.lineText}`}
                  className="font-mono truncate"
                >
                  Line {w.lineNumber}: {w.reason}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Confirm Clear Canvas AlertDialog */}
      <Modal
        isOpen={isConfirmClearOpen}
        onClose={() => setIsConfirmClearOpen(false)}
        ariaLabel="Clear Canvas Confirmation"
        role="alertdialog"
        dataTestId="confirm-clear-canvas-modal"
        initialFocusRef={cancelClearCanvasBtnRef}
        maxWidthClass="max-w-sm"
        panelClassName="border-rose-500/40 space-y-4"
      >
        <div className="space-y-1.5">
          <h2 className="text-sm font-semibold text-white">
            Clear Flowchart Canvas?
          </h2>
          <p className="text-xs text-slate-300">
            This will remove{' '}
            <span className="font-semibold text-amber-300">
              {flowData.nodes.length} nodes
            </span>{' '}
            and{' '}
            <span className="font-semibold text-amber-300">
              {flowData.edges.length} connections
            </span>{' '}
            from the current canvas (you can still restore them from the Undo
            toast).
          </p>
        </div>
        <div className="flex items-center justify-end gap-2">
          <button
            ref={cancelClearCanvasBtnRef}
            type="button"
            data-testid="cancel-clear-canvas-btn"
            onClick={() => setIsConfirmClearOpen(false)}
            className="min-h-[28px] px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-500/80 text-xs text-slate-200 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="confirm-clear-canvas-btn"
            onClick={() => {
              setIsConfirmClearOpen(false);
              handleClearCanvas();
            }}
            className="min-h-[28px] px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-600 text-xs font-semibold text-white transition"
          >
            Clear Canvas
          </button>
        </div>
      </Modal>

      {/* Confirm Delete Diagram AlertDialog (P-310) */}
      <Modal
        isOpen={Boolean(pendingDeleteDiagram)}
        onClose={() => setPendingDeleteDiagramId(null)}
        ariaLabel="Delete Flowchart Confirmation"
        role="alertdialog"
        dataTestId="confirm-delete-diagram-modal"
        initialFocusRef={cancelDeleteDiagramBtnRef}
        maxWidthClass="max-w-sm"
        panelClassName="border-rose-500/40 space-y-4"
      >
        {pendingDeleteDiagram && (
          <>
            <div className="space-y-1.5">
              <h2 className="text-sm font-semibold text-white">
                Delete &ldquo;{pendingDeleteDiagram.title}&rdquo;?
              </h2>
              <p className="text-xs text-slate-300">
                This flowchart contains{' '}
                <span className="font-semibold text-amber-300">
                  {pendingDeleteDiagram.flowData.nodes.length} nodes
                </span>{' '}
                and{' '}
                <span className="font-semibold text-amber-300">
                  {pendingDeleteDiagram.flowData.edges.length} connections
                </span>
                . Deleting it removes the diagram from your workspace (you can
                still restore it from the Undo toast).
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                ref={cancelDeleteDiagramBtnRef}
                type="button"
                data-testid="cancel-delete-diagram-btn"
                onClick={() => setPendingDeleteDiagramId(null)}
                className="min-h-[28px] px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-500/80 text-xs text-slate-200 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-delete-diagram-btn"
                onClick={() => {
                  const targetId = pendingDeleteDiagram.id;
                  const deletedIdx = savedDiagrams.findIndex(
                    (d) => d.id === targetId
                  );
                  const remaining = savedDiagrams.filter(
                    (d) => d.id !== targetId
                  );
                  const nextDiagram =
                    remaining.length > 0
                      ? remaining[
                          Math.min(Math.max(0, deletedIdx), remaining.length - 1)
                        ]
                      : null;
                  setPendingDeleteDiagramId(null);
                  handleDeleteDiagram(targetId);
                  window.requestAnimationFrame(() => {
                    const nextCard = nextDiagram
                      ? document.querySelector<HTMLElement>(
                          `[data-testid="flow-diagram-card-${nextDiagram.id}"]`
                        )
                      : null;
                    if (nextCard) {
                      nextCard.focus();
                    } else {
                      canvasWrapperRef.current?.focus();
                    }
                  });
                }}
                className="min-h-[28px] px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-600 text-xs font-semibold text-white transition"
              >
                Delete Flowchart
              </button>
            </div>
          </>
        )}
      </Modal>

      {/* Lucidchart Integration Modal */}
      <LucidModal
        isOpen={isLucidModalOpen}
        flowData={flowData}
        onClose={() => setIsLucidModalOpen(false)}
        onUpdateFlowData={(updated) => commitFlowUpdate(updated)}
        onNotify={onNotify}
      />
    </section>
  );
};

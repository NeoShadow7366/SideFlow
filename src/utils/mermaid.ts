import {
  AccentColor,
  FlowchartState,
  FlowNode,
  FlowEdge,
  FlowNodeType,
  FlowEdgeStyle,
  FlowEdgeCurve,
  FlowEdgeArrow,
  FlowDirection,
  FlowSubgraph,
  MermaidDiagramType,
} from '../types/sideflow';

export interface EdgeGeometry {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  midX: number;
  midY: number;
  pathData: string;
}

export interface SubgraphBounds {
  id: string;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  collapsed?: boolean;
  memberCount?: number;
  color?: AccentColor;
}

export type MermaidTemplateId =
  | 'default'
  | 'ci-cd'
  | 'state-machine'
  | 'microservice'
  | 'uml-class'
  | 'er-schema';

export interface MermaidTemplatePreset {
  id: MermaidTemplateId;
  name: string;
  diagramType: MermaidDiagramType;
  mermaidCode: string;
}

export const MERMAID_TEMPLATES: MermaidTemplatePreset[] = [
  {
    id: 'default',
    name: 'Hotkey Launch Flow (Flowchart)',
    diagramType: 'flowchart',
    mermaidCode: [
      'flowchart TD',
      '    n1(["Hotkey Pressed"])',
      '    n2{"Panel Open?"}',
      '    n3["Slide In Drawer"]',
      '    n4["Launch Selected App"]',
      '    n1 --> n2',
      '    n2 -->|No| n3',
      '    n3 --> n4',
    ].join('\n'),
  },
  {
    id: 'ci-cd',
    name: 'CI/CD Deployment Pipeline (Subgraphs)',
    diagramType: 'flowchart',
    mermaidCode: [
      'flowchart LR',
      '    subgraph ci ["CI Build & Test"]',
      '        commit(["Git Push"])',
      '        lint[["Lint & Unit Tests"]]',
      '        gate{"Checks Pass?"}',
      '    end',
      '    subgraph prod ["Production Cluster"]',
      '        deploy["Deploy Containers"]',
      '        db[("Primary DB")]',
      '    end',
      '    alert>"Alert Slack"]',
      '    commit --> lint --> gate',
      '    gate -->|Yes| deploy ==> db',
      '    gate -.->|No| alert',
      '    style deploy fill:#022c22,stroke:#34d399,stroke-width:2px',
      '    style alert fill:#4c0519,stroke:#fb7185,stroke-width:2px',
    ].join('\n'),
  },
  {
    id: 'state-machine',
    name: 'Worker Task Lifecycle (State Diagram)',
    diagramType: 'stateDiagram-v2',
    mermaidCode: [
      'stateDiagram-v2',
      '    direction LR',
      '    state "Idle Queue" as Idle',
      '    state "Executing Job" as Running',
      '    state Verify <<choice>>',
      '    state "Completed" as Done',
      '    state "Retry Backoff" as Retry',
      '    [*] --> Idle',
      '    Idle --> Running : Dispatch',
      '    Running --> Verify : Finish',
      '    Verify --> Done : Exit 0',
      '    Verify --> Retry : Timeout',
      '    Retry --> Running : Re-queue',
      '    Done --> [*]',
    ].join('\n'),
  },
  {
    id: 'microservice',
    name: 'OAuth Token Exchange (Sequence Diagram)',
    diagramType: 'sequenceDiagram',
    mermaidCode: [
      'sequenceDiagram',
      '    actor client as Client App',
      '    participant gw as API Gateway',
      '    participant auth as Auth Service',
      '    participant db as Token Store',
      '    client->>gw: POST /oauth/token',
      '    gw->>auth: Validate Credentials',
      '    auth->>db: Lookup Refresh Token',
      '    db-->>auth: Token Active',
      '    auth-->>gw: Signed JWT',
      '    gw-->>client: 200 OK (Bearer JWT)',
    ].join('\n'),
  },
  {
    id: 'uml-class',
    name: 'Domain Service Architecture (Class Diagram)',
    diagramType: 'classDiagram',
    mermaidCode: [
      'classDiagram',
      '    direction LR',
      '    class IRepository {',
      '        <<interface>>',
      '        +findById(id) Entity',
      '        +save(entity) bool',
      '    }',
      '    class UserService {',
      '        -IRepository repo',
      '        +register(email, pass) User',
      '        +authenticate(token) bool',
      '    }',
      '    class User {',
      '        +String id',
      '        +String email',
      '        +Date createdAt',
      '    }',
      '    IRepository <|.. UserService : implements',
      '    UserService --> User : manages',
    ].join('\n'),
  },
  {
    id: 'er-schema',
    name: 'E-Commerce Data Model (ER Diagram)',
    diagramType: 'erDiagram',
    mermaidCode: [
      'erDiagram',
      '    USER {',
      '        uuid id PK',
      '        string email UK',
      '        timestamp created_at',
      '    }',
      '    ORDER {',
      '        uuid id PK',
      '        uuid user_id FK',
      '        decimal total',
      '    }',
      '    LINE_ITEM {',
      '        uuid id PK',
      '        uuid order_id FK',
      '        int quantity',
      '    }',
      '    USER ||--o{ ORDER : places',
      '    ORDER ||--|{ LINE_ITEM : contains',
    ].join('\n'),
  },
];

export function getMermaidTemplatePreset(
  templateId: MermaidTemplateId
): FlowchartState | null {
  const preset = MERMAID_TEMPLATES.find((t) => t.id === templateId);
  if (!preset) return null;
  const parsed = parseMermaidCode(preset.mermaidCode);
  if (!parsed) return null;
  return {
    ...parsed,
    nodes: computeDagLayout(parsed),
  };
}

export const ACCENT_HEX_PALETTE: Record<
  AccentColor,
  { fill: string; stroke: string }
> = {
  indigo: { fill: '#1e1b4b', stroke: '#818cf8' },
  cyan: { fill: '#083344', stroke: '#22d3ee' },
  emerald: { fill: '#022c22', stroke: '#34d399' },
  amber: { fill: '#451a03', stroke: '#fbbf24' },
  rose: { fill: '#4c0519', stroke: '#fb7185' },
  purple: { fill: '#2e1065', stroke: '#a78bfa' },
};

function inferAccentColorFromStyle(raw: string): AccentColor | undefined {
  const lower = raw.toLowerCase();
  if (
    lower.includes('rose') ||
    lower.includes('red') ||
    lower.includes('error') ||
    lower.includes('danger') ||
    lower.includes('critical') ||
    lower.includes('#fb7185') ||
    lower.includes('#f43f5e') ||
    lower.includes('#ef4444') ||
    lower.includes('#4c0519')
  ) {
    return 'rose';
  }
  if (
    lower.includes('emerald') ||
    lower.includes('green') ||
    lower.includes('success') ||
    lower.includes('#34d399') ||
    lower.includes('#10b981') ||
    lower.includes('#22c55e') ||
    lower.includes('#022c22')
  ) {
    return 'emerald';
  }
  if (
    lower.includes('amber') ||
    lower.includes('yellow') ||
    lower.includes('orange') ||
    lower.includes('warn') ||
    lower.includes('#fbbf24') ||
    lower.includes('#f59e0b') ||
    lower.includes('#451a03')
  ) {
    return 'amber';
  }
  if (
    lower.includes('purple') ||
    lower.includes('violet') ||
    lower.includes('#a78bfa') ||
    lower.includes('#8b5cf6') ||
    lower.includes('#2e1065')
  ) {
    return 'purple';
  }
  if (
    lower.includes('cyan') ||
    lower.includes('sky') ||
    lower.includes('blue') ||
    lower.includes('info') ||
    lower.includes('#22d3ee') ||
    lower.includes('#38bdf8') ||
    lower.includes('#083344')
  ) {
    return 'cyan';
  }
  if (
    lower.includes('indigo') ||
    lower.includes('primary') ||
    lower.includes('#818cf8') ||
    lower.includes('#6366f1') ||
    lower.includes('#1e1b4b')
  ) {
    return 'indigo';
  }
  return undefined;
}

export function getNodeDimensions(
  node: FlowNode,
  baseWidth = 144,
  baseHeight = 52
): { width: number; height: number } {
  const memberCount = node.members?.length || 0;
  const height =
    memberCount > 0 || node.stereotype
      ? Math.max(
          baseHeight,
          34 + memberCount * 14 + (node.stereotype ? 14 : 0)
        )
      : baseHeight;
  return { width: baseWidth, height };
}

export function computeSubgraphBounds(
  subgraph: FlowSubgraph,
  nodes: FlowNode[],
  nodeWidth = 144,
  nodeHeight = 52
): SubgraphBounds | null {
  const memberSet = new Set(subgraph.nodeIds);
  const members = nodes.filter((n) => memberSet.has(n.id));
  if (members.length === 0) return null;

  const padX = 18;
  const padTop = 34;
  const padBottom = 16;

  const minX = Math.min(...members.map((n) => n.x)) - padX;
  const minY = Math.min(...members.map((n) => n.y)) - padTop;
  const maxX =
    Math.max(
      ...members.map(
        (n) => n.x + getNodeDimensions(n, nodeWidth, nodeHeight).width
      )
    ) + padX;
  const maxY =
    Math.max(
      ...members.map(
        (n) => n.y + getNodeDimensions(n, nodeWidth, nodeHeight).height
      )
    ) + padBottom;

  return {
    id: subgraph.id,
    title: subgraph.title,
    x: minX,
    y: minY,
    width: Math.max(180, maxX - minX),
    height: subgraph.collapsed ? 40 : Math.max(96, maxY - minY),
    collapsed: Boolean(subgraph.collapsed),
    memberCount: members.length,
    ...(subgraph.color ? { color: subgraph.color } : {}),
  };
}

export function computeDagLayout(flowData: FlowchartState): FlowNode[] {
  const { nodes, edges } = flowData;
  const dir: FlowDirection = flowData.direction || 'TD';
  if (nodes.length === 0) return [];

  // Sequence diagrams place participants horizontally along the top lifeline header
  if (flowData.diagramType === 'sequenceDiagram') {
    return nodes.map((n, index) => ({
      ...n,
      x: 35 + index * 175,
      y: 35,
    }));
  }

  // Fallback to directional grid if no edges exist
  if (edges.length === 0) {
    const total = nodes.length;
    const isHoriz = dir === 'LR' || dir === 'RL';
    if (isHoriz) {
      const rowHeights = [52, 52];
      nodes.forEach((n, index) => {
        const orderedIdx = dir === 'RL' ? total - 1 - index : index;
        const row = orderedIdx % 2;
        rowHeights[row] = Math.max(rowHeights[row], getNodeDimensions(n).height);
      });
      const rowY = [45, 45 + rowHeights[0] + 56];
      return nodes.map((n, index) => {
        const orderedIdx = dir === 'RL' ? total - 1 - index : index;
        const col = Math.floor(orderedIdx / 2);
        const row = orderedIdx % 2;
        return { ...n, x: 35 + col * 185, y: rowY[row] };
      });
    }
    const rowCount = Math.ceil(total / 2);
    const rowHeights = new Array<number>(rowCount).fill(52);
    nodes.forEach((n, index) => {
      const orderedIdx = dir === 'BT' ? total - 1 - index : index;
      const row = Math.floor(orderedIdx / 2);
      rowHeights[row] = Math.max(rowHeights[row], getNodeDimensions(n).height);
    });
    const rowY: number[] = [];
    let curY = 35;
    for (let r = 0; r < rowCount; r++) {
      rowY.push(curY);
      curY += rowHeights[r] + 52;
    }
    return nodes.map((n, index) => {
      const orderedIdx = dir === 'BT' ? total - 1 - index : index;
      const col = orderedIdx % 2;
      const row = Math.floor(orderedIdx / 2);
      return { ...n, x: 45 + col * 210, y: rowY[row] };
    });
  }

  const nodeIds = new Set(nodes.map((n) => n.id));
  const adj = new Map<string, string[]>();
  const parents = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  nodes.forEach((n) => {
    adj.set(n.id, []);
    parents.set(n.id, []);
    inDegree.set(n.id, 0);
  });

  edges.forEach((e) => {
    if (!nodeIds.has(e.from) || !nodeIds.has(e.to) || e.from === e.to) return;
    adj.get(e.from)!.push(e.to);
    parents.get(e.to)!.push(e.from);
    inDegree.set(e.to, (inDegree.get(e.to) || 0) + 1);
  });

  // Assign topological ranks via BFS with cycle protection
  const rankMap = new Map<string, number>();
  const roots = nodes.filter((n) => (inDegree.get(n.id) || 0) === 0);
  const queue: Array<{ id: string; rank: number }> =
    roots.length > 0
      ? roots.map((r) => ({ id: r.id, rank: 0 }))
      : [{ id: nodes[0].id, rank: 0 }];

  const visitCount = new Map<string, number>();
  const maxRankLimit = nodes.length;

  while (queue.length > 0) {
    const { id, rank } = queue.shift()!;
    const currentRank = rankMap.get(id) ?? -1;
    if (rank <= currentRank) continue;
    rankMap.set(id, rank);

    const visits = (visitCount.get(id) || 0) + 1;
    visitCount.set(id, visits);
    if (visits > maxRankLimit) continue;

    for (const nextId of adj.get(id) || []) {
      const nextRank = Math.min(maxRankLimit - 1, rank + 1);
      if ((rankMap.get(nextId) ?? -1) < nextRank) {
        queue.push({ id: nextId, rank: nextRank });
      }
    }
  }

  // Ensure any disconnected / cycle-isolated nodes get a rank
  nodes.forEach((n, idx) => {
    if (!rankMap.has(n.id)) {
      rankMap.set(n.id, idx % 3);
    }
  });

  const maxRank = Math.max(0, ...Array.from(rankMap.values()));
  const layers = new Map<number, FlowNode[]>();
  for (let r = 0; r <= maxRank; r++) {
    layers.set(r, []);
  }
  nodes.forEach((n) => {
    const r = rankMap.get(n.id) || 0;
    layers.get(r)!.push(n);
  });

  // Map node -> primary subgraph cluster (preserving subgraph boundaries when present)
  const nodeToCluster = new Map<string, string>();
  const clusterOrder = new Map<string, number>();
  (flowData.subgraphs || []).forEach((sg, idx) => {
    clusterOrder.set(sg.id, idx);
    sg.nodeIds.forEach((id) => {
      if (!nodeToCluster.has(id)) {
        nodeToCluster.set(id, sg.id);
      }
    });
  });

  // Barycenter heuristic ordering within each rank (grouped by subgraph cluster first)
  const orderIndex = new Map<string, number>();
  layers.get(0)?.sort((a, b) => {
    const ca = nodeToCluster.get(a.id);
    const cb = nodeToCluster.get(b.id);
    const oa = ca !== undefined ? (clusterOrder.get(ca) ?? 9999) : 9999;
    const ob = cb !== undefined ? (clusterOrder.get(cb) ?? 9999) : 9999;
    return oa - ob;
  });
  layers.get(0)?.forEach((n, idx) => orderIndex.set(n.id, idx));

  for (let r = 1; r <= maxRank; r++) {
    const layerNodes = layers.get(r)!;
    layerNodes.sort((a, b) => {
      const ca = nodeToCluster.get(a.id);
      const cb = nodeToCluster.get(b.id);
      const oa = ca !== undefined ? (clusterOrder.get(ca) ?? 9999) : 9999;
      const ob = cb !== undefined ? (clusterOrder.get(cb) ?? 9999) : 9999;
      if (oa !== ob) return oa - ob;
      const aParents = parents.get(a.id) || [];
      const bParents = parents.get(b.id) || [];
      const aBary =
        aParents.length > 0
          ? aParents.reduce((sum, p) => sum + (orderIndex.get(p) ?? 0), 0) /
            aParents.length
          : 0;
      const bBary =
        bParents.length > 0
          ? bParents.reduce((sum, p) => sum + (orderIndex.get(p) ?? 0), 0) /
            bParents.length
          : 0;
      return aBary - bBary;
    });
    layerNodes.forEach((n, idx) => orderIndex.set(n.id, idx));
  }

  const positionedById = new Map<string, { x: number; y: number }>();
  const isHoriz = dir === 'LR' || dir === 'RL';
  const hasSubgraphs =
    Boolean(flowData.subgraphs && flowData.subgraphs.length > 0);

  // Assign non-overlapping cross-axis bands for subgraph clusters whose rank spans overlap
  const clusterBand = new Map<string, number>();
  if (hasSubgraphs) {
    const clusterRanges = new Map<string, { minR: number; maxR: number }>();
    nodes.forEach((n) => {
      const cid = nodeToCluster.get(n.id) ?? '__ungrouped__';
      const r = rankMap.get(n.id) || 0;
      const prev = clusterRanges.get(cid);
      if (!prev) {
        clusterRanges.set(cid, { minR: r, maxR: r });
      } else {
        prev.minR = Math.min(prev.minR, r);
        prev.maxR = Math.max(prev.maxR, r);
      }
    });

    const orderedClusters = Array.from(clusterRanges.entries()).sort((a, b) => {
      const oa =
        a[0] === '__ungrouped__' ? 9999 : (clusterOrder.get(a[0]) ?? 9998);
      const ob =
        b[0] === '__ungrouped__' ? 9999 : (clusterOrder.get(b[0]) ?? 9998);
      return oa - ob;
    });

    const bandIntervals: Array<Array<{ minR: number; maxR: number }>> = [];
    for (const [cid, range] of orderedClusters) {
      let assigned = -1;
      for (let b = 0; b < bandIntervals.length; b++) {
        const collides = bandIntervals[b].some(
          (iv) => !(range.maxR < iv.minR || range.minR > iv.maxR)
        );
        if (!collides) {
          assigned = b;
          break;
        }
      }
      if (assigned === -1) {
        assigned = bandIntervals.length;
        bandIntervals.push([]);
      }
      bandIntervals[assigned].push(range);
      clusterBand.set(cid, assigned);
    }
  }

  // Compute rank start coordinates respecting tall UML/ER node heights & subgraph boundary padding
  const rankCoord = new Map<number, number>();
  if (isHoriz) {
    let curX = 35;
    for (let i = 0; i <= maxRank; i++) {
      const r = dir === 'RL' ? maxRank - i : i;
      const layerNodes = layers.get(r)!;
      const maxW = Math.max(
        144,
        ...layerNodes.map((n) => getNodeDimensions(n).width)
      );
      const prevLayer = i > 0 ? layers.get(dir === 'RL' ? maxRank - (i - 1) : i - 1)! : [];
      const prevClusters = new Set(prevLayer.map((n) => nodeToCluster.get(n.id) ?? '__ungrouped__'));
      const currClusters = new Set(layerNodes.map((n) => nodeToCluster.get(n.id) ?? '__ungrouped__'));
      const crossesSubgraphBoundary =
        hasSubgraphs &&
        i > 0 &&
        Array.from(currClusters).some((c) => !prevClusters.has(c));
      if (i > 0 && crossesSubgraphBoundary) {
        curX += 24;
      }
      rankCoord.set(r, curX);
      curX += maxW + 44;
    }
  } else {
    let curY = 35;
    for (let i = 0; i <= maxRank; i++) {
      const r = dir === 'BT' ? maxRank - i : i;
      const layerNodes = layers.get(r)!;
      const maxH = Math.max(
        52,
        ...layerNodes.map((n) => getNodeDimensions(n).height)
      );
      const prevLayer = i > 0 ? layers.get(dir === 'BT' ? maxRank - (i - 1) : i - 1)! : [];
      const prevClusters = new Set(prevLayer.map((n) => nodeToCluster.get(n.id) ?? '__ungrouped__'));
      const currClusters = new Set(layerNodes.map((n) => nodeToCluster.get(n.id) ?? '__ungrouped__'));
      const crossesSubgraphBoundary =
        hasSubgraphs &&
        i > 0 &&
        Array.from(currClusters).some((c) => !prevClusters.has(c));
      if (i > 0 && crossesSubgraphBoundary) {
        curY += 28;
      }
      rankCoord.set(r, curY);
      curY += maxH + 52;
    }
  }

  if (hasSubgraphs) {
    // Compute band cross-axis offsets so separate subgraph bands never overlap
    const bandCount = Math.max(1, ...Array.from(clusterBand.values())) + 1;
    const bandCrossExtent = new Array<number>(bandCount).fill(isHoriz ? 52 : 144);
    for (let r = 0; r <= maxRank; r++) {
      const layerNodes = layers.get(r)!;
      const perBandNodes = new Map<number, FlowNode[]>();
      layerNodes.forEach((n) => {
        const b = clusterBand.get(nodeToCluster.get(n.id) ?? '__ungrouped__') ?? 0;
        const arr = perBandNodes.get(b) || [];
        arr.push(n);
        perBandNodes.set(b, arr);
      });
      perBandNodes.forEach((bNodes, b) => {
        if (isHoriz) {
          const totalH =
            bNodes.reduce((s, n) => s + getNodeDimensions(n).height, 0) +
            Math.max(0, bNodes.length - 1) * 44;
          bandCrossExtent[b] = Math.max(bandCrossExtent[b], totalH);
        } else {
          const totalW =
            bNodes.reduce((s, n) => s + getNodeDimensions(n).width, 0) +
            Math.max(0, bNodes.length - 1) * 48;
          bandCrossExtent[b] = Math.max(bandCrossExtent[b], totalW);
        }
      });
    }

    const bandStart = new Array<number>(bandCount).fill(isHoriz ? 45 : 45);
    for (let b = 1; b < bandCount; b++) {
      bandStart[b] =
        bandStart[b - 1] + bandCrossExtent[b - 1] + (isHoriz ? 72 : 64);
    }

    for (let r = 0; r <= maxRank; r++) {
      const layerNodes = layers.get(r)!;
      const perBandNodes = new Map<number, FlowNode[]>();
      layerNodes.forEach((n) => {
        const b = clusterBand.get(nodeToCluster.get(n.id) ?? '__ungrouped__') ?? 0;
        const arr = perBandNodes.get(b) || [];
        arr.push(n);
        perBandNodes.set(b, arr);
      });

      perBandNodes.forEach((bNodes, b) => {
        if (isHoriz) {
          const groupH =
            bNodes.reduce((s, n) => s + getNodeDimensions(n).height, 0) +
            Math.max(0, bNodes.length - 1) * 44;
          let curY =
            bandStart[b] + Math.max(0, (bandCrossExtent[b] - groupH) / 2);
          bNodes.forEach((node) => {
            positionedById.set(node.id, {
              x: Math.round(rankCoord.get(r) ?? 35),
              y: Math.round(curY),
            });
            curY += getNodeDimensions(node).height + 44;
          });
        } else {
          const groupW =
            bNodes.reduce((s, n) => s + getNodeDimensions(n).width, 0) +
            Math.max(0, bNodes.length - 1) * 48;
          let curX =
            bandStart[b] + Math.max(0, (bandCrossExtent[b] - groupW) / 2);
          bNodes.forEach((node) => {
            positionedById.set(node.id, {
              x: Math.round(curX),
              y: Math.round(rankCoord.get(r) ?? 35),
            });
            curX += getNodeDimensions(node).width + 48;
          });
        }
      });
    }
  } else {
    const maxSpanCross = Math.max(
      1,
      ...Array.from(layers.values()).map((layerNodes) => {
        if (layerNodes.length === 0) return 0;
        if (isHoriz) {
          return (
            layerNodes.reduce((s, n) => s + getNodeDimensions(n).height, 0) +
            Math.max(0, layerNodes.length - 1) * 48
          );
        }
        return (
          layerNodes.reduce((s, n) => s + getNodeDimensions(n).width, 0) +
          Math.max(0, layerNodes.length - 1) * 51
        );
      })
    );

    for (let r = 0; r <= maxRank; r++) {
      const layerNodes = layers.get(r)!;
      if (isHoriz) {
        const layerSpanY =
          layerNodes.reduce((s, n) => s + getNodeDimensions(n).height, 0) +
          Math.max(0, layerNodes.length - 1) * 48;
        let curY = 45 + Math.max(0, (maxSpanCross - layerSpanY) / 2);
        layerNodes.forEach((node) => {
          positionedById.set(node.id, {
            x: Math.round(rankCoord.get(r) ?? 35),
            y: Math.round(curY),
          });
          curY += getNodeDimensions(node).height + 48;
        });
      } else {
        const layerSpanX =
          layerNodes.reduce((s, n) => s + getNodeDimensions(n).width, 0) +
          Math.max(0, layerNodes.length - 1) * 51;
        let curX = 45 + Math.max(0, (maxSpanCross - layerSpanX) / 2);
        layerNodes.forEach((node) => {
          positionedById.set(node.id, {
            x: Math.round(curX),
            y: Math.round(rankCoord.get(r) ?? 35),
          });
          curX += getNodeDimensions(node).width + 51;
        });
      }
    }
  }

  return nodes.map((n) => {
    const pos = positionedById.get(n.id);
    return pos ? { ...n, x: pos.x, y: pos.y } : n;
  });
}

export function computeEdgeGeometry(
  fromNode: FlowNode,
  toNode: FlowNode,
  nodeWidth = 144,
  nodeHeight = 52,
  direction?: FlowDirection,
  curve: FlowEdgeCurve = 'bezier',
  toNodeWidth = nodeWidth,
  toNodeHeight = nodeHeight,
  parallelOffset = 0,
  waypoint?: { x: number; y: number },
  obstacles?: FlowNode[]
): EdgeGeometry {
  const cx1 = fromNode.x + nodeWidth / 2;
  const cy1 = fromNode.y + nodeHeight / 2;
  const cx2 = toNode.x + toNodeWidth / 2;
  const cy2 = toNode.y + toNodeHeight / 2;

  let x1 = cx1;
  let y1 = cy1;
  let x2 = cx2;
  let y2 = cy2;
  let pathData: string;

  const isHorizontalFlow = direction === 'LR' || direction === 'RL';
  const verticalBiasRatio = isHorizontalFlow ? 1.15 : 0.35;
  const isVertical =
    Math.abs(cy2 - cy1) >= Math.abs(cx2 - cx1) * verticalBiasRatio;

  if (isVertical) {
    if (cy2 >= cy1) {
      y1 = fromNode.y + nodeHeight;
      y2 = toNode.y;
    } else {
      y1 = fromNode.y;
      y2 = toNode.y + toNodeHeight;
    }
    if (parallelOffset !== 0) {
      x1 = Math.round(x1 + parallelOffset);
      x2 = Math.round(x2 + parallelOffset);
    }
  } else {
    if (cx2 >= cx1) {
      x1 = fromNode.x + nodeWidth;
      x2 = toNode.x;
    } else {
      x1 = fromNode.x;
      x2 = toNode.x + toNodeWidth;
    }
    if (parallelOffset !== 0) {
      y1 = Math.round(y1 + parallelOffset);
      y2 = Math.round(y2 + parallelOffset);
    }
  }

  let effectiveWaypoint = waypoint ? { ...waypoint } : undefined;
  if (!effectiveWaypoint && obstacles && obstacles.length > 0) {
    const rawMidX = Math.round((x1 + x2) / 2);
    const rawMidY = Math.round((y1 + y2) / 2);
    const minSegX = Math.min(x1, x2) + 8;
    const maxSegX = Math.max(x1, x2) - 8;
    const minSegY = Math.min(y1, y2) + 8;
    const maxSegY = Math.max(y1, y2) - 8;
    const blockingNode = obstacles.find((obs) => {
      if (obs.id === fromNode.id || obs.id === toNode.id) return false;
      const dim = getNodeDimensions(obs, nodeWidth, nodeHeight);
      const boxLeft = obs.x - 10;
      const boxRight = obs.x + dim.width + 10;
      const boxTop = obs.y - 10;
      const boxBottom = obs.y + dim.height + 10;
      const hitsMid =
        rawMidX >= boxLeft &&
        rawMidX <= boxRight &&
        rawMidY >= boxTop &&
        rawMidY <= boxBottom;
      if (hitsMid) return true;
      if (isVertical && Math.abs(x1 - x2) < 40) {
        return (
          rawMidX >= boxLeft &&
          rawMidX <= boxRight &&
          boxTop >= minSegY &&
          boxBottom <= maxSegY
        );
      }
      if (!isVertical && Math.abs(y1 - y2) < 40) {
        return (
          rawMidY >= boxTop &&
          rawMidY <= boxBottom &&
          boxLeft >= minSegX &&
          boxRight <= maxSegX
        );
      }
      return false;
    });
    if (blockingNode) {
      const dim = getNodeDimensions(blockingNode, nodeWidth, nodeHeight);
      if (isVertical) {
        effectiveWaypoint = {
          x: Math.round(blockingNode.x + dim.width + 44),
          y: rawMidY,
        };
      } else {
        effectiveWaypoint = {
          x: rawMidX,
          y: Math.round(blockingNode.y - 36),
        };
      }
    }
  }

  if (effectiveWaypoint) {
    const wx = Math.round(effectiveWaypoint.x);
    const wy = Math.round(effectiveWaypoint.y);
    if (curve === 'straight') {
      pathData = `M ${x1} ${y1} L ${wx} ${wy} L ${x2} ${y2}`;
    } else if (curve === 'orthogonal') {
      if (isVertical) {
        pathData = `M ${x1} ${y1} L ${wx} ${y1} L ${wx} ${wy} L ${wx} ${y2} L ${x2} ${y2}`;
      } else {
        pathData = `M ${x1} ${y1} L ${wx} ${y1} L ${wx} ${wy} L ${x2} ${wy} L ${x2} ${y2}`;
      }
    } else {
      // Smooth quadratic curves meeting at the waypoint
      const c1x = Math.round((x1 + wx) / 2);
      const c1y = isVertical ? wy : y1;
      const c2x = Math.round((wx + x2) / 2);
      const c2y = isVertical ? wy : y2;
      pathData = `M ${x1} ${y1} Q ${c1x} ${c1y} ${wx} ${wy} Q ${c2x} ${c2y} ${x2} ${y2}`;
    }
    return {
      x1,
      y1,
      x2,
      y2,
      midX: wx,
      midY: wy,
      pathData,
    };
  }

  if (isVertical) {
    const midY = Math.round((y1 + y2) / 2);
    if (curve === 'straight') {
      pathData = `M ${x1} ${y1} L ${x2} ${y2}`;
    } else if (curve === 'orthogonal') {
      const dx = x2 - x1;
      const dy1 = midY - y1;
      const dy2 = y2 - midY;
      const r = Math.min(
        10,
        Math.floor(Math.abs(dx) / 2),
        Math.floor(Math.abs(dy1) / 2),
        Math.floor(Math.abs(dy2) / 2)
      );
      if (r >= 3) {
        const sx = dx >= 0 ? 1 : -1;
        const sy1 = dy1 >= 0 ? 1 : -1;
        const sy2 = dy2 >= 0 ? 1 : -1;
        pathData = `M ${x1} ${y1} L ${x1} ${midY - sy1 * r} Q ${x1} ${midY} ${x1 + sx * r} ${midY} L ${x2 - sx * r} ${midY} Q ${x2} ${midY} ${x2} ${midY + sy2 * r} L ${x2} ${y2}`;
      } else {
        pathData = `M ${x1} ${y1} L ${x1} ${midY} L ${x2} ${midY} L ${x2} ${y2}`;
      }
    } else {
      const dy = y2 - y1;
      const controlOffset =
        Math.max(Math.abs(dy) * 0.45, 24) * (dy >= 0 ? 1 : -1);
      pathData = `M ${x1} ${y1} C ${x1} ${y1 + controlOffset}, ${x2} ${y2 - controlOffset}, ${x2} ${y2}`;
    }
  } else {
    const midX = Math.round((x1 + x2) / 2);
    if (curve === 'straight') {
      pathData = `M ${x1} ${y1} L ${x2} ${y2}`;
    } else if (curve === 'orthogonal') {
      const dy = y2 - y1;
      const dx1 = midX - x1;
      const dx2 = x2 - midX;
      const r = Math.min(
        10,
        Math.floor(Math.abs(dy) / 2),
        Math.floor(Math.abs(dx1) / 2),
        Math.floor(Math.abs(dx2) / 2)
      );
      if (r >= 3) {
        const sy = dy >= 0 ? 1 : -1;
        const sx1 = dx1 >= 0 ? 1 : -1;
        const sx2 = dx2 >= 0 ? 1 : -1;
        pathData = `M ${x1} ${y1} L ${midX - sx1 * r} ${y1} Q ${midX} ${y1} ${midX} ${y1 + sy * r} L ${midX} ${y2 - sy * r} Q ${midX} ${y2} ${midX + sx2 * r} ${y2} L ${x2} ${y2}`;
      } else {
        pathData = `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`;
      }
    } else {
      const dx = x2 - x1;
      const controlOffset =
        Math.max(Math.abs(dx) * 0.45, 24) * (dx >= 0 ? 1 : -1);
      pathData = `M ${x1} ${y1} C ${x1 + controlOffset} ${y1}, ${x2 - controlOffset} ${y2}, ${x2} ${y2}`;
    }
  }

  return {
    x1,
    y1,
    x2,
    y2,
    midX: Math.round((x1 + x2) / 2),
    midY: Math.round((y1 + y2) / 2),
    pathData,
  };
}

export function formatMermaidEdgeOperator(
  style: FlowEdgeStyle = 'solid',
  arrow: FlowEdgeArrow = 'arrow'
): string {
  if (style === 'dotted') {
    switch (arrow) {
      case 'none':
        return '-.-';
      case 'bidirectional':
        return '<-.->';
      case 'circle':
        return '-.-o';
      case 'cross':
        return '-.-x';
      case 'arrow':
      default:
        return '-.->';
    }
  }

  if (style === 'thick') {
    switch (arrow) {
      case 'none':
        return '===';
      case 'bidirectional':
        return '<==>';
      case 'circle':
        return '==o';
      case 'cross':
        return '==x';
      case 'arrow':
      default:
        return '==>';
    }
  }

  switch (arrow) {
    case 'none':
      return '---';
    case 'bidirectional':
      return '<-->';
    case 'circle':
      return '--o';
    case 'cross':
      return '--x';
    case 'arrow':
    default:
      return '-->';
  }
}

export function formatSequenceMessageOperator(
  style: FlowEdgeStyle = 'solid',
  arrow: FlowEdgeArrow = 'arrow'
): string {
  const isDotted = style === 'dotted';
  if (arrow === 'cross') {
    return isDotted ? '--x' : '-x';
  }
  if (arrow === 'none') {
    return isDotted ? '-->' : '->';
  }
  return isDotted ? '-->>' : '->>';
}

function formatNodeMermaidLine(n: FlowNode, indent = '    '): string {
  const cleanText = n.text.replace(/"/g, "'");
  switch (n.type) {
    case 'decision':
      return `${indent}${n.id}{"${cleanText}"}\n`;
    case 'start':
      return `${indent}${n.id}(["${cleanText}"])\n`;
    case 'database':
      return `${indent}${n.id}[("${cleanText}")]\n`;
    case 'subroutine':
      return `${indent}${n.id}[["${cleanText}"]]\n`;
    case 'io':
      return `${indent}${n.id}[/"${cleanText}"/]\n`;
    case 'trapezoid':
      return `${indent}${n.id}[/"${cleanText}"\\]\n`;
    case 'manual':
      return `${indent}${n.id}[\\"${cleanText}"/]\n`;
    case 'circle':
      return `${indent}${n.id}(("${cleanText}"))\n`;
    case 'hexagon':
      return `${indent}${n.id}{{"${cleanText}"}}\n`;
    case 'asymmetric':
      return `${indent}${n.id}>"${cleanText}"]\n`;
    case 'document':
      return `${indent}${n.id}["${cleanText}"]@{ shape: doc }\n`;
    case 'delay':
      return `${indent}${n.id}(["${cleanText}"])@{ shape: delay }\n`;
    case 'note':
      return `${indent}${n.id}["${cleanText}"]@{ shape: note }\n`;
    case 'process':
    default:
      return `${indent}${n.id}["${cleanText}"]\n`;
  }
}

function formatStateDiagramNodeLine(n: FlowNode, indent = '    '): string {
  if (n.text.trim() === '[*]') return '';
  const cleanText = n.text.replace(/"/g, "'");
  let out = `${indent}state "${cleanText}" as ${n.id}\n`;
  if (n.type === 'decision') {
    out += `${indent}state ${n.id} <<choice>>\n`;
  } else if (n.stereotype === 'fork' || n.stereotype === 'join') {
    out += `${indent}state ${n.id} <<${n.stereotype}>>\n`;
  }
  return out;
}

function formatClassDiagramNodeLine(n: FlowNode, indent = '    '): string {
  const cleanText = n.text.replace(/"/g, "'");
  const hasLabelAlias = cleanText && cleanText !== n.id;
  const headerToken = hasLabelAlias ? `${n.id}["${cleanText}"]` : n.id;
  const members = n.members || [];
  const hasBody = Boolean(n.stereotype) || members.length > 0;

  if (!hasBody) {
    return `${indent}class ${headerToken}\n`;
  }

  let out = `${indent}class ${headerToken} {\n`;
  if (n.stereotype) {
    out += `${indent}    <<${n.stereotype}>>\n`;
  }
  for (const m of members) {
    out += `${indent}    ${m}\n`;
  }
  out += `${indent}}\n`;
  return out;
}

function formatClassRelationOperator(e: FlowEdge): string {
  if (e.cardinality && e.cardinality.trim()) {
    return e.cardinality.trim();
  }
  if (e.style === 'dotted') {
    if (e.arrow === 'none') return '..';
    if (e.arrow === 'bidirectional') return '<|..';
    return '..>';
  }
  if (e.style === 'thick') {
    if (e.arrow === 'circle') return '*--';
    return '--|>';
  }
  if (e.arrow === 'none') return '--';
  if (e.arrow === 'circle') return 'o--';
  if (e.arrow === 'bidirectional') return '<|--';
  return '-->';
}

interface SideflowLayoutMetadata {
  n?: Record<string, [number, number]>;
  e?: Record<string, { w?: [number, number]; c?: FlowEdgeCurve }>;
  s?: Record<string, { col?: boolean; clr?: AccentColor; t?: string }>;
  nc?: Record<string, AccentColor>;
  sg?: Array<{
    id: string;
    title: string;
    nodeIds: string[];
    collapsed?: boolean;
    color?: AccentColor;
  }>;
  ec?: FlowEdgeCurve;
}

const VALID_CURVES = new Set<FlowEdgeCurve>(['bezier', 'orthogonal', 'straight']);
const VALID_ACCENT_COLORS = new Set<AccentColor>([
  'indigo',
  'cyan',
  'emerald',
  'amber',
  'rose',
  'purple',
]);

function serializeSideflowLayoutComment(flowData: FlowchartState): string {
  if (flowData.nodes.length === 0) return '';
  const diagramType: MermaidDiagramType = flowData.diagramType || 'flowchart';
  const meta: SideflowLayoutMetadata = {};

  const nodeCoords: Record<string, [number, number]> = {};
  const nodeColors: Record<string, AccentColor> = {};
  for (const n of flowData.nodes) {
    if (Number.isFinite(n.x) && Number.isFinite(n.y)) {
      nodeCoords[n.id] = [Math.round(n.x), Math.round(n.y)];
    }
    if (
      diagramType !== 'flowchart' &&
      n.color &&
      VALID_ACCENT_COLORS.has(n.color)
    ) {
      nodeColors[n.id] = n.color;
    }
  }
  if (Object.keys(nodeCoords).length > 0) {
    meta.n = nodeCoords;
  }
  if (Object.keys(nodeColors).length > 0) {
    meta.nc = nodeColors;
  }

  const edgeMeta: Record<string, { w?: [number, number]; c?: FlowEdgeCurve }> =
    {};
  const edgePairCounts = new Map<string, number>();
  flowData.edges.forEach((e) => {
    const pairKey = `${e.from}->${e.to}`;
    const occIdx = edgePairCounts.get(pairKey) ?? 0;
    edgePairCounts.set(pairKey, occIdx + 1);
    const stableEdgeKey = `${pairKey}#${occIdx}`;

    const entry: { w?: [number, number]; c?: FlowEdgeCurve } = {};
    if (
      e.waypoint &&
      Number.isFinite(e.waypoint.x) &&
      Number.isFinite(e.waypoint.y)
    ) {
      entry.w = [Math.round(e.waypoint.x), Math.round(e.waypoint.y)];
    }
    if (e.curve && VALID_CURVES.has(e.curve)) {
      entry.c = e.curve;
    }
    if (entry.w || entry.c) {
      edgeMeta[stableEdgeKey] = entry;
    }
  });
  if (Object.keys(edgeMeta).length > 0) {
    meta.e = edgeMeta;
  }

  const sgMeta: Record<string, { col?: boolean; clr?: AccentColor; t?: string }> =
    {};
  for (const sg of flowData.subgraphs || []) {
    const entry: { col?: boolean; clr?: AccentColor; t?: string } = {};
    if (sg.collapsed) entry.col = true;
    if (sg.color && VALID_ACCENT_COLORS.has(sg.color)) entry.clr = sg.color;
    if (diagramType === 'classDiagram' && sg.title && sg.title !== sg.id) {
      entry.t = sg.title;
    }
    if (entry.col || entry.clr || entry.t) {
      const metaKey =
        diagramType === 'classDiagram'
          ? sg.id.replace(/[^A-Za-z0-9_-]/g, '_')
          : sg.id;
      sgMeta[metaKey] = entry;
    }
  }
  if (Object.keys(sgMeta).length > 0) {
    meta.s = sgMeta;
  }

  if (
    (diagramType === 'sequenceDiagram' || diagramType === 'erDiagram') &&
    flowData.subgraphs &&
    flowData.subgraphs.length > 0
  ) {
    const validNodeIds = new Set(flowData.nodes.map((n) => n.id));
    const serializedSubgraphs = flowData.subgraphs
      .map((sg) => {
        const nodeIds = sg.nodeIds.filter((id) => validNodeIds.has(id));
        if (nodeIds.length === 0) return null;
        return {
          id: sg.id,
          title: sg.title,
          nodeIds,
          ...(sg.collapsed ? { collapsed: true } : {}),
          ...(sg.color && VALID_ACCENT_COLORS.has(sg.color)
            ? { color: sg.color }
            : {}),
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
    if (serializedSubgraphs.length > 0) {
      meta.sg = serializedSubgraphs;
    }
  }

  if (flowData.edgeCurve && VALID_CURVES.has(flowData.edgeCurve)) {
    meta.ec = flowData.edgeCurve;
  }

  return `%% @sideflow-layout ${JSON.stringify(meta)}\n`;
}

export function hasSideflowLayoutMetadata(mermaidText: string): boolean {
  return /^\s*%%\s*@sideflow-layout\s+\{.+\}\s*$/m.test(mermaidText);
}

function extractSideflowLayoutMetadata(
  mermaidText: string
): SideflowLayoutMetadata | null {
  if (!mermaidText || mermaidText.length > 512_000) return null;
  const rawLines = mermaidText.split(/\r?\n/);
  for (let i = rawLines.length - 1; i >= 0; i--) {
    const m = rawLines[i].trim().match(/^%%\s*@sideflow-layout\s+(\{.+\})$/);
    if (m) {
      try {
        const parsed = JSON.parse(m[1]) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as SideflowLayoutMetadata;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

const MAX_LAYOUT_COORD_MAGNITUDE = 50_000;

function clampLayoutCoord(val: number): number {
  return Math.max(
    -MAX_LAYOUT_COORD_MAGNITUDE,
    Math.min(MAX_LAYOUT_COORD_MAGNITUDE, val)
  );
}

function applySideflowLayoutMetadata(
  state: FlowchartState | null,
  meta: SideflowLayoutMetadata | null
): FlowchartState | null {
  if (!state || !meta) return state;

  const nodes = state.nodes.map((node) => {
    const coords =
      meta.n && Object.prototype.hasOwnProperty.call(meta.n, node.id)
        ? meta.n[node.id]
        : undefined;
    const preservedColor =
      !node.color &&
      meta.nc &&
      Object.prototype.hasOwnProperty.call(meta.nc, node.id) &&
      VALID_ACCENT_COLORS.has(meta.nc[node.id])
        ? meta.nc[node.id]
        : undefined;
    const hasValidCoords =
      Array.isArray(coords) &&
      coords.length === 2 &&
      Number.isFinite(coords[0]) &&
      Number.isFinite(coords[1]);

    if (!hasValidCoords && !preservedColor) {
      return node;
    }
    return {
      ...node,
      ...(hasValidCoords
        ? {
            x: clampLayoutCoord(coords[0]),
            y: clampLayoutCoord(coords[1]),
          }
        : {}),
      ...(preservedColor ? { color: preservedColor } : {}),
    };
  });

  const edgePairCounts = new Map<string, number>();
  const edges = state.edges.map((edge, idx) => {
    const pairKey = `${edge.from}->${edge.to}`;
    const occIdx = edgePairCounts.get(pairKey) ?? 0;
    edgePairCounts.set(pairKey, occIdx + 1);
    const stableKey = `${pairKey}#${occIdx}`;
    const legacyKey = String(idx);
    const em =
      meta.e && Object.prototype.hasOwnProperty.call(meta.e, stableKey)
        ? meta.e[stableKey]
        : meta.e && Object.prototype.hasOwnProperty.call(meta.e, legacyKey)
          ? meta.e[legacyKey]
          : undefined;
    if (!em || typeof em !== 'object') return edge;
    const nextEdge: FlowEdge = { ...edge };
    if (
      Array.isArray(em.w) &&
      em.w.length === 2 &&
      Number.isFinite(em.w[0]) &&
      Number.isFinite(em.w[1])
    ) {
      nextEdge.waypoint = {
        x: clampLayoutCoord(em.w[0]),
        y: clampLayoutCoord(em.w[1]),
      };
    }
    if (em.c && VALID_CURVES.has(em.c)) {
      nextEdge.curve = em.c;
    }
    return nextEdge;
  });

  let baseSubgraphs = state.subgraphs;
  if (
    (!baseSubgraphs || baseSubgraphs.length === 0) &&
    Array.isArray(meta.sg) &&
    meta.sg.length > 0
  ) {
    const survivingNodeIds = new Set(nodes.map((n) => n.id));
    const restoredSubgraphs: FlowSubgraph[] = [];
    for (const rawSg of meta.sg) {
      if (
        !rawSg ||
        typeof rawSg !== 'object' ||
        typeof rawSg.id !== 'string' ||
        !rawSg.id.trim() ||
        typeof rawSg.title !== 'string' ||
        !Array.isArray(rawSg.nodeIds)
      ) {
        continue;
      }
      const filteredNodeIds = Array.from(
        new Set(
          rawSg.nodeIds.filter(
            (id): id is string =>
              typeof id === 'string' && survivingNodeIds.has(id)
          )
        )
      );
      if (filteredNodeIds.length === 0) continue;
      restoredSubgraphs.push({
        id: rawSg.id,
        title: rawSg.title,
        nodeIds: filteredNodeIds,
        ...(rawSg.collapsed ? { collapsed: true } : {}),
        ...(rawSg.color && VALID_ACCENT_COLORS.has(rawSg.color)
          ? { color: rawSg.color }
          : {}),
      });
    }
    if (restoredSubgraphs.length > 0) {
      baseSubgraphs = restoredSubgraphs;
    }
  }

  const subgraphs = baseSubgraphs?.map((sg) => {
    const sm =
      meta.s && Object.prototype.hasOwnProperty.call(meta.s, sg.id)
        ? meta.s[sg.id]
        : undefined;
    if (!sm || typeof sm !== 'object') return sg;
    return {
      ...sg,
      ...(typeof sm.t === 'string' && sm.t.trim() ? { title: sm.t } : {}),
      ...(sm.col ? { collapsed: true } : {}),
      ...(sm.clr && VALID_ACCENT_COLORS.has(sm.clr) ? { color: sm.clr } : {}),
    };
  });

  return {
    ...state,
    nodes,
    edges,
    ...(subgraphs ? { subgraphs } : {}),
    ...(meta.ec && VALID_CURVES.has(meta.ec) ? { edgeCurve: meta.ec } : {}),
  };
}

export function generateMermaidCode(flowData: FlowchartState): string {
  const diagramType: MermaidDiagramType = flowData.diagramType || 'flowchart';
  const layoutFooter = serializeSideflowLayoutComment(flowData);

  if (diagramType === 'classDiagram') {
    let mermaid = 'classDiagram\n';
    if (flowData.direction && flowData.direction !== 'TD') {
      mermaid += `    direction ${flowData.direction}\n`;
    }

    const nodesById = new Map<string, FlowNode>(
      flowData.nodes.map((n) => [n.id, n])
    );
    const emittedNodeIds = new Set<string>();

    if (flowData.subgraphs && flowData.subgraphs.length > 0) {
      flowData.subgraphs.forEach((sg) => {
        const validMembers = sg.nodeIds
          .map((id) => nodesById.get(id))
          .filter((n): n is FlowNode => Boolean(n && !emittedNodeIds.has(n.id)));
        if (validMembers.length === 0) return;
        const nsId = sg.id.replace(/[^A-Za-z0-9_.-]/g, '_');
        mermaid += `    namespace ${nsId} {\n`;
        validMembers.forEach((member) => {
          mermaid += formatClassDiagramNodeLine(member, '        ');
          emittedNodeIds.add(member.id);
        });
        mermaid += `    }\n`;
      });
    }

    flowData.nodes.forEach((n) => {
      if (!emittedNodeIds.has(n.id)) {
        mermaid += formatClassDiagramNodeLine(n, '    ');
      }
    });

    flowData.edges.forEach((e) => {
      const op = formatClassRelationOperator(e);
      if (e.label && e.label.trim()) {
        mermaid += `    ${e.from} ${op} ${e.to} : ${e.label.trim()}\n`;
      } else {
        mermaid += `    ${e.from} ${op} ${e.to}\n`;
      }
    });

    return mermaid + layoutFooter;
  }

  if (diagramType === 'erDiagram') {
    let mermaid = 'erDiagram\n';
    if (flowData.direction && flowData.direction !== 'TD') {
      mermaid += `    direction ${flowData.direction}\n`;
    }
    flowData.nodes.forEach((n) => {
      const cleanText = n.text.replace(/"/g, "'");
      const headerToken =
        cleanText && cleanText !== n.id ? `${n.id}["${cleanText}"]` : n.id;
      const members = n.members || [];
      if (members.length > 0) {
        mermaid += `    ${headerToken} {\n`;
        members.forEach((m) => {
          mermaid += `        ${m}\n`;
        });
        mermaid += `    }\n`;
      } else {
        mermaid += `    ${headerToken} {\n    }\n`;
      }
    });

    flowData.edges.forEach((e) => {
      const op =
        e.cardinality && e.cardinality.trim()
          ? e.cardinality.trim()
          : e.style === 'dotted'
            ? '||..o{'
            : '||--o{';
      const label = e.label && e.label.trim() ? e.label.trim() : 'relates';
      mermaid += `    ${e.from} ${op} ${e.to} : ${label}\n`;
    });

    return mermaid + layoutFooter;
  }

  if (diagramType === 'sequenceDiagram') {
    let mermaid = 'sequenceDiagram\n';
    flowData.nodes.forEach((n) => {
      const cleanText = n.text.replace(/"/g, "'");
      const keyword =
        n.type === 'circle' || n.type === 'start' ? 'actor' : 'participant';
      if (cleanText === n.id) {
        mermaid += `    ${keyword} ${n.id}\n`;
      } else {
        mermaid += `    ${keyword} ${n.id} as ${cleanText}\n`;
      }
    });
    flowData.edges.forEach((e) => {
      const op = formatSequenceMessageOperator(e.style, e.arrow);
      const msg = e.label && e.label.trim() ? e.label.trim() : 'Message';
      mermaid += `    ${e.from}${op}${e.to}: ${msg}\n`;
    });
    return mermaid + layoutFooter;
  }

  if (diagramType === 'stateDiagram-v2') {
    let mermaid = 'stateDiagram-v2\n';
    if (flowData.direction && flowData.direction !== 'TD') {
      mermaid += `    direction ${flowData.direction}\n`;
    }

    const nodesById = new Map<string, FlowNode>(
      flowData.nodes.map((n) => [n.id, n])
    );
    const emittedNodeIds = new Set<string>();

    if (flowData.subgraphs && flowData.subgraphs.length > 0) {
      flowData.subgraphs.forEach((sg) => {
        const validMembers = sg.nodeIds
          .map((id) => nodesById.get(id))
          .filter((n): n is FlowNode => Boolean(n && !emittedNodeIds.has(n.id)));
        if (validMembers.length === 0) return;
        const cleanTitle = sg.title.replace(/"/g, "'");
        mermaid += `    state "${cleanTitle}" as ${sg.id} {\n`;
        validMembers.forEach((member) => {
          mermaid += formatStateDiagramNodeLine(member, '        ');
          emittedNodeIds.add(member.id);
        });
        mermaid += `    }\n`;
      });
    }

    flowData.nodes.forEach((n) => {
      if (!emittedNodeIds.has(n.id)) {
        mermaid += formatStateDiagramNodeLine(n, '    ');
      }
    });

    flowData.edges.forEach((e) => {
      const fromNode = nodesById.get(e.from);
      const toNode = nodesById.get(e.to);
      const fromToken = fromNode?.text.trim() === '[*]' ? '[*]' : e.from;
      const toToken = toNode?.text.trim() === '[*]' ? '[*]' : e.to;
      const op =
        e.style === 'dotted' ? '-.->' : e.style === 'thick' ? '==>' : '-->';
      if (e.label && e.label.trim()) {
        mermaid += `    ${fromToken} ${op} ${toToken} : ${e.label.trim()}\n`;
      } else {
        mermaid += `    ${fromToken} ${op} ${toToken}\n`;
      }
    });

    return mermaid + layoutFooter;
  }

  const direction: FlowDirection = flowData.direction || 'TD';
  let mermaid = `flowchart ${direction}\n`;

  const nodesById = new Map<string, FlowNode>(
    flowData.nodes.map((n) => [n.id, n])
  );
  const emittedNodeIds = new Set<string>();

  if (flowData.subgraphs && flowData.subgraphs.length > 0) {
    flowData.subgraphs.forEach((sg) => {
      const validMembers = sg.nodeIds
        .map((id) => nodesById.get(id))
        .filter((n): n is FlowNode => Boolean(n && !emittedNodeIds.has(n.id)));
      if (validMembers.length === 0) return;

      const cleanTitle = sg.title.replace(/"/g, "'");
      mermaid += `    subgraph ${sg.id} ["${cleanTitle}"]\n`;
      validMembers.forEach((member) => {
        mermaid += formatNodeMermaidLine(member, '        ');
        emittedNodeIds.add(member.id);
      });
      mermaid += `    end\n`;
    });
  }

  flowData.nodes.forEach((n) => {
    if (!emittedNodeIds.has(n.id)) {
      mermaid += formatNodeMermaidLine(n, '    ');
    }
  });

  flowData.edges.forEach((e) => {
    const op = formatMermaidEdgeOperator(e.style, e.arrow);
    if (e.label && e.label.trim()) {
      const cleanLabel = e.label.trim().replace(/\|/g, '/');
      mermaid += `    ${e.from} ${op}|${cleanLabel}| ${e.to}\n`;
    } else {
      mermaid += `    ${e.from} ${op} ${e.to}\n`;
    }
  });

  // Emit style directives for nodes with custom AccentColor overrides
  flowData.nodes.forEach((n) => {
    if (n.color && ACCENT_HEX_PALETTE[n.color]) {
      const { fill, stroke } = ACCENT_HEX_PALETTE[n.color];
      mermaid += `    style ${n.id} fill:${fill},stroke:${stroke},stroke-width:2px\n`;
    }
  });

  return mermaid + layoutFooter;
}

interface ParsedNodeToken {
  id: string;
  type?: FlowNodeType;
  text?: string;
  className?: string;
}

function parseNodeToken(rawToken: string): ParsedNodeToken | null {
  let token = rawToken.trim();
  if (!token) return null;

  // Strip optional :::className suffix (e.g. n1["API"]:::rose)
  let className: string | undefined;
  const classMatch = token.match(/^(.*?):::([A-Za-z0-9_-]+)$/);
  if (classMatch) {
    token = classMatch[1].trim();
    className = classMatch[2];
  }

  // Strip optional Mermaid v10.8+ @{ shape: ..., label: ... } metadata suffix
  let shapeMetaType: FlowNodeType | undefined;
  let shapeMetaLabel: string | undefined;
  const metaMatch = token.match(/^(.*?)@\{\s*([^}]+)\s*\}$/);
  if (metaMatch) {
    token = metaMatch[1].trim();
    const metaBody = metaMatch[2];
    const shapeAttr = metaBody.match(/shape\s*:\s*["']?([A-Za-z0-9_-]+)["']?/i);
    const labelAttr = metaBody.match(/label\s*:\s*["']([^"']+)["']/i);
    if (labelAttr) {
      shapeMetaLabel = labelAttr[1];
    }
    if (shapeAttr) {
      const s = shapeAttr[1].toLowerCase();
      if (s === 'doc' || s === 'document' || s === 'docs') {
        shapeMetaType = 'document';
      } else if (s === 'delay' || s === 'd-shape') {
        shapeMetaType = 'delay';
      } else if (s === 'note' || s === 'br-rect' || s === 'comment') {
        shapeMetaType = 'note';
      } else if (s === 'trap-t' || s === 'manual') {
        shapeMetaType = 'manual';
      } else if (s === 'trap-b' || s === 'trapezoid') {
        shapeMetaType = 'trapezoid';
      } else if (s === 'cyl' || s === 'database') {
        shapeMetaType = 'database';
      } else if (s === 'diam' || s === 'decision') {
        shapeMetaType = 'decision';
      } else if (s === 'hex' || s === 'hexagon') {
        shapeMetaType = 'hexagon';
      } else if (s === 'stadium' || s === 'start') {
        shapeMetaType = 'start';
      }
    }
  }

  const withClass = (base: ParsedNodeToken): ParsedNodeToken => ({
    ...base,
    ...(shapeMetaType ? { type: shapeMetaType } : {}),
    ...(shapeMetaLabel && !base.text ? { text: shapeMetaLabel } : {}),
    ...(className ? { className } : {}),
  });

  // 1. Terminal / Stadium: id(["text"])
  const startMatch = token.match(/^([A-Za-z0-9_-]+)\(\[\s*"?(.*?)"?\s*\]\)$/);
  if (startMatch) {
    return withClass({ id: startMatch[1], type: 'start', text: startMatch[2] });
  }

  // 2. Database / Cylinder: id[("text")]
  const dbMatch = token.match(/^([A-Za-z0-9_-]+)\[\(\s*"?(.*?)"?\s*\)\]$/);
  if (dbMatch) {
    return withClass({ id: dbMatch[1], type: 'database', text: dbMatch[2] });
  }

  // 3. Subroutine / Subprocess: id[["text"]]
  const subroutineMatch = token.match(
    /^([A-Za-z0-9_-]+)\[\[\s*"?(.*?)"?\s*\]\]$/
  );
  if (subroutineMatch) {
    return withClass({
      id: subroutineMatch[1],
      type: 'subroutine',
      text: subroutineMatch[2],
    });
  }

  // 4. Circle / Double Circle: id(("text")) or id((("text")))
  const circleMatch = token.match(
    /^([A-Za-z0-9_-]+)\(\(\(?\s*"?(.*?)"?\s*\)?\)\)$/
  );
  if (circleMatch) {
    return withClass({ id: circleMatch[1], type: 'circle', text: circleMatch[2] });
  }

  // 5. Hexagon / Preparation: id{{"text"}}
  const hexagonMatch = token.match(
    /^([A-Za-z0-9_-]+)\{\{\s*"?(.*?)"?\s*\}\}$/
  );
  if (hexagonMatch) {
    return withClass({
      id: hexagonMatch[1],
      type: 'hexagon',
      text: hexagonMatch[2],
    });
  }

  // 6a. Trapezoid (bottom wider): id[/"text"\]
  const trapMatch = token.match(
    /^([A-Za-z0-9_-]+)\[\/\s*"?(.*?)"?\s*\\\]$/
  );
  if (trapMatch) {
    return withClass({
      id: trapMatch[1],
      type: 'trapezoid',
      text: trapMatch[2],
    });
  }

  // 6b. Manual Operation / Inverse Trapezoid (top wider): id[\"text"/]
  const manualMatch = token.match(
    /^([A-Za-z0-9_-]+)\[\\\s*"?(.*?)"?\s*\/\]$/
  );
  if (manualMatch) {
    return withClass({
      id: manualMatch[1],
      type: 'manual',
      text: manualMatch[2],
    });
  }

  // 6c. Parallelogram Input/Output: id[/"text"/] or id[\"text"\]
  const ioMatch = token.match(
    /^([A-Za-z0-9_-]+)\[([/\\])\s*"?(.*?)"?\s*\2\]$/
  );
  if (ioMatch) {
    return withClass({ id: ioMatch[1], type: 'io', text: ioMatch[3] });
  }

  // 7. Asymmetric / Flag: id>"text"]
  const asymmetricMatch = token.match(/^([A-Za-z0-9_-]+)>\s*"?(.*?)"?\s*\]$/);
  if (asymmetricMatch) {
    return withClass({
      id: asymmetricMatch[1],
      type: 'asymmetric',
      text: asymmetricMatch[2],
    });
  }

  // 8. Decision / Rhombus: id{"text"}
  const decisionMatch = token.match(/^([A-Za-z0-9_-]+)\{\s*"?(.*?)"?\s*\}$/);
  if (decisionMatch) {
    return withClass({
      id: decisionMatch[1],
      type: 'decision',
      text: decisionMatch[2],
    });
  }

  // 9. Process / Standard Box: id["text"] or rounded id("text")
  const processMatch =
    token.match(/^([A-Za-z0-9_-]+)\[\s*"?(.*?)"?\s*\]$/) ||
    token.match(/^([A-Za-z0-9_-]+)\(\s*"?(.*?)"?\s*\)$/);
  if (processMatch) {
    return withClass({
      id: processMatch[1],
      type: 'process',
      text: processMatch[2],
    });
  }

  // 10. Bare Node Identifier
  const bareMatch = token.match(/^([A-Za-z0-9_-]+)$/);
  if (bareMatch) {
    return withClass({ id: bareMatch[1] });
  }

  return null;
}

function maskDoubleQuotedLiterals(input: string): {
  masked: string;
  literals: string[];
} {
  const literals: string[] = [];
  const masked = input.replace(/"([^"]*)"/g, (_full, inner: string) => {
    const idx = literals.length;
    literals.push(inner);
    return `"\uE001${idx}\uE002"`;
  });
  return { masked, literals };
}

function unmaskDoubleQuotedLiterals(
  input: string | undefined,
  literals: string[]
): string | undefined {
  if (input === undefined || literals.length === 0) return input;
  return input.replace(/\uE001(\d+)\uE002/g, (_m, idxStr: string) => {
    const idx = Number(idxStr);
    return Number.isInteger(idx) && idx >= 0 && idx < literals.length
      ? literals[idx]
      : '';
  });
}

function parseAmpersandNodeGroup(rawSegment: string): ParsedNodeToken[] | null {
  const { masked, literals } = maskDoubleQuotedLiterals(rawSegment);
  const parts = masked
    .split(/\s+&\s+/)
    .map((p) => (unmaskDoubleQuotedLiterals(p, literals) || '').trim())
    .filter(Boolean);
  if (parts.length === 0) return null;

  const parsed: ParsedNodeToken[] = [];
  for (const part of parts) {
    const token = parseNodeToken(part);
    if (!token) return null;
    parsed.push(token);
  }
  return parsed;
}

interface EdgeHopOperator {
  label?: string;
  style: FlowEdgeStyle;
  arrow: FlowEdgeArrow;
}

interface ParsedEdgeMatch extends EdgeHopOperator {
  rawFrom: string;
  rawTo: string;
}

function classifyArrowSuffix(
  bidirPrefix: string | undefined,
  endChar: string | undefined
): FlowEdgeArrow {
  if (bidirPrefix === '<') return 'bidirectional';
  if (endChar === 'o') return 'circle';
  if (endChar === 'x') return 'cross';
  if (endChar === '>') return 'arrow';
  return 'none';
}

function parseEdgeLine(rawLine: string): ParsedEdgeMatch | null {
  const { masked: line, literals } = maskDoubleQuotedLiterals(rawLine);
  const finalize = (match: ParsedEdgeMatch): ParsedEdgeMatch => ({
    ...match,
    rawFrom: unmaskDoubleQuotedLiterals(match.rawFrom, literals) || match.rawFrom,
    rawTo: unmaskDoubleQuotedLiterals(match.rawTo, literals) || match.rawTo,
    ...(match.label !== undefined
      ? { label: unmaskDoubleQuotedLiterals(match.label, literals) }
      : {}),
  });

  // 1. Dotted inline label: A -. label .-> B, A <-. label .-> B, A -. label .- B, A -. label .-o B, A -. label .-x B
  const dottedInlineMatch = line.match(
    /^(.+?)\s*(<)?-\.\s*(.+?)\s*\.+-(>|o|x)?(?:\s+|$)(.+)$/
  );
  if (dottedInlineMatch) {
    const [, rawFrom, bidir, label, endChar, rawTo] = dottedInlineMatch;
    return finalize({
      rawFrom,
      rawTo,
      label,
      style: 'dotted',
      arrow: classifyArrowSuffix(bidir, endChar),
    });
  }

  // 2. Thick inline label: A == label ==> B, A <== label ==> B, A == label === B, A == label ==o B, A == label ==x B
  const thickInlineMatch = line.match(
    /^(.+?)\s*(<)?==\s*([^=]+?)\s*==+(>|o|x)?(?:\s+|$)(.+)$/
  );
  if (thickInlineMatch) {
    const [, rawFrom, bidir, label, endChar, rawTo] = thickInlineMatch;
    return finalize({
      rawFrom,
      rawTo,
      label,
      style: 'thick',
      arrow: classifyArrowSuffix(bidir, endChar),
    });
  }

  // 3. Solid inline label: A -- label --> B, A <-- label --> B, A -- label --- B, A -- label --o B, A -- label --x B
  const solidInlineMatch = line.match(
    /^(.+?)\s*(<)?--\s+([^-]+?)\s*--+(>|o|x)?(?:\s+|$)(.+)$/
  );
  if (solidInlineMatch) {
    const [, rawFrom, bidir, label, endChar, rawTo] = solidInlineMatch;
    return finalize({
      rawFrom,
      rawTo,
      label,
      style: 'solid',
      arrow: classifyArrowSuffix(bidir, endChar),
    });
  }

  // 4. Direct operator (with optional |label| pipe syntax)
  // Dotted direct: <-.->, -.->, -.-o, -.-x, -.-
  const dottedDirectMatch = line.match(
    /^(.+?)\s*(<)?-\.+-(>|o|x)?(?:\|([^|]+)\|)?(?:\s+|(?=\|)|$)\s*(.+)$/
  );
  if (dottedDirectMatch) {
    const [, rawFrom, bidir, endChar, label, rawTo] = dottedDirectMatch;
    return finalize({
      rawFrom,
      rawTo,
      label,
      style: 'dotted',
      arrow: classifyArrowSuffix(bidir, endChar),
    });
  }

  // Thick direct: <==>, ==>, ==o, ==x, ===
  const thickDirectMatch = line.match(
    /^(.+?)\s*(<)?==+(>|o|x)?(?:\|([^|]+)\|)?(?:\s+|(?=\|)|$)\s*(.+)$/
  );
  if (thickDirectMatch) {
    const [, rawFrom, bidir, endChar, label, rawTo] = thickDirectMatch;
    if (endChar || bidir || thickDirectMatch[0].includes('===')) {
      return finalize({
        rawFrom,
        rawTo,
        label,
        style: 'thick',
        arrow: classifyArrowSuffix(bidir, endChar),
      });
    }
  }

  // Solid direct: <-->, -->, --o, --x, ---
  const solidDirectMatch = line.match(
    /^(.+?)\s*(<)?(--+)(>|o|x)?(?:\|([^|]+)\|)?(?:\s+|(?=\|)|$)\s*(.+)$/
  );
  if (solidDirectMatch) {
    const [, rawFrom, bidir, dashes, endChar, label, rawTo] = solidDirectMatch;
    if (endChar || bidir || dashes.length >= 3) {
      return finalize({
        rawFrom,
        rawTo,
        label,
        style: 'solid',
        arrow: classifyArrowSuffix(bidir, endChar),
      });
    }
  }

  return null;
}

interface ExpandedEdgeChain {
  segments: string[];
  operators: EdgeHopOperator[];
}

function expandEdgeChain(expr: string): ExpandedEdgeChain {
  const match = parseEdgeLine(expr);
  if (!match) {
    return { segments: [expr], operators: [] };
  }
  const left = expandEdgeChain(match.rawFrom);
  const right = expandEdgeChain(match.rawTo);
  return {
    segments: [...left.segments, ...right.segments],
    operators: [
      ...left.operators,
      { label: match.label, style: match.style, arrow: match.arrow },
      ...right.operators,
    ],
  };
}

export interface MermaidParseWarning {
  lineNumber: number;
  lineText: string;
  reason: string;
}

interface NumberedMermaidLine {
  lineNumber: number;
  text: string;
  rawText: string;
}

function parseStateDiagramCode(
  lines: NumberedMermaidLine[],
  existingById: Map<string, FlowNode>,
  warnings: MermaidParseWarning[]
): FlowchartState | null {
  const nodesMap = new Map<string, FlowNode>();
  const edges: FlowEdge[] = [];
  const subgraphsMap = new Map<string, FlowSubgraph>();
  const subgraphStack: string[] = [];
  let parsedDirection: FlowDirection | undefined;
  let sgAutoIdx = 1;

  const registerInActiveSubgraphs = (nodeId: string) => {
    for (const sgId of subgraphStack) {
      const sg = subgraphsMap.get(sgId);
      if (sg && !sg.nodeIds.includes(nodeId)) {
        sg.nodeIds.push(nodeId);
      }
    }
  };

  const ensureStateNode = (
    id: string,
    type?: FlowNodeType,
    text?: string,
    stereotype?: string
  ): string => {
    const cleanId = id.trim();
    registerInActiveSubgraphs(cleanId);
    const existing = nodesMap.get(cleanId);
    if (existing) {
      if (text && (existing.text === existing.id || text !== cleanId)) {
        existing.text = text;
      }
      if (type) existing.type = type;
      if (stereotype) existing.stereotype = stereotype;
      return cleanId;
    }
    const prevNode = existingById.get(cleanId);
    const index = nodesMap.size;
    const col = index % 2;
    const row = Math.floor(index / 2);
    const resolvedStereo = stereotype || prevNode?.stereotype;
    nodesMap.set(cleanId, {
      id: cleanId,
      type: type || prevNode?.type || 'process',
      text: text || prevNode?.text || cleanId,
      x: prevNode ? prevNode.x : 45 + col * 210,
      y: prevNode ? prevNode.y : 35 + row * 105,
      ...(prevNode?.color ? { color: prevNode.color } : {}),
      ...(resolvedStereo ? { stereotype: resolvedStereo } : {}),
    });
    return cleanId;
  };

  for (const { lineNumber, text: line, rawText } of lines) {
    if (/^stateDiagram(?:-v2)?\b/i.test(line)) continue;

    const dirMatch = line.match(/^direction\s+(TD|TB|BT|LR|RL)\b/i);
    if (dirMatch) {
      const rawDir = dirMatch[1].toUpperCase();
      parsedDirection = (rawDir === 'TB' ? 'TD' : rawDir) as FlowDirection;
      continue;
    }

    // End of composite state block
    if (line === '}' || /^end$/i.test(line)) {
      if (subgraphStack.length > 0) {
        subgraphStack.pop();
      } else {
        warnings.push({
          lineNumber,
          lineText: rawText,
          reason: 'Unmatched block terminator outside composite state',
        });
      }
      continue;
    }

    // Composite state block start: state "Title" as id {  OR  state id {
    const compositeMatch =
      line.match(/^state\s+"([^"]+)"\s+as\s+([A-Za-z0-9_-]+)\s*\{$/i) ||
      line.match(/^state\s+([A-Za-z0-9_-]+)\s*\{$/i);
    if (compositeMatch) {
      const isAliased = compositeMatch.length === 3;
      const sgId = isAliased ? compositeMatch[2] : compositeMatch[1];
      const sgTitle = isAliased ? compositeMatch[1] : compositeMatch[1];
      if (!subgraphsMap.has(sgId)) {
        subgraphsMap.set(sgId, {
          id: sgId || `sg${sgAutoIdx++}`,
          title: sgTitle,
          nodeIds: [],
        });
      }
      subgraphStack.push(sgId);
      continue;
    }

    // Stereotype declaration: state id <<choice>> | <<fork>> | <<join>>
    const choiceMatch = line.match(
      /^state\s+(?:"([^"]+)"\s+as\s+)?([A-Za-z0-9_-]+)\s*<<\s*(choice|fork|join)\s*>>$/i
    );
    if (choiceMatch) {
      const [, optLabel, stateId, stereo] = choiceMatch;
      const lowerStereo = stereo.toLowerCase();
      const nodeType: FlowNodeType =
        lowerStereo === 'choice' ? 'decision' : 'hexagon';
      ensureStateNode(
        stateId,
        nodeType,
        optLabel,
        lowerStereo === 'fork' || lowerStereo === 'join'
          ? lowerStereo
          : undefined
      );
      continue;
    }

    // State alias declaration: state "Label" as id
    const stateAliasMatch = line.match(
      /^state\s+"([^"]+)"\s+as\s+([A-Za-z0-9_-]+)$/i
    );
    if (stateAliasMatch) {
      const [, label, stateId] = stateAliasMatch;
      ensureStateNode(stateId, undefined, label);
      continue;
    }

    // Transition line: StateA --> StateB : Optional Label
    const transitionMatch = line.match(
      /^(\[\*\]|[A-Za-z0-9_-]+?)\s*(-->|-\.->|==>)\s*(\[\*\]|[A-Za-z0-9_-]+)(?:\s*:\s*(.+))?$/
    );
    if (transitionMatch) {
      const [, rawFrom, op, rawTo, rawLabel] = transitionMatch;
      const fromId =
        rawFrom === '[*]'
          ? ensureStateNode('state_start', 'start', '[*]')
          : ensureStateNode(rawFrom);
      const toId =
        rawTo === '[*]'
          ? ensureStateNode('state_end', 'start', '[*]')
          : ensureStateNode(rawTo);
      const edgeStyle: FlowEdgeStyle =
        op === '-.->' ? 'dotted' : op === '==>' ? 'thick' : 'solid';
      edges.push({
        from: fromId,
        to: toId,
        ...(rawLabel && rawLabel.trim() ? { label: rawLabel.trim() } : {}),
        ...(edgeStyle !== 'solid' ? { style: edgeStyle } : {}),
      });
      continue;
    }

    // State description: StateId : Description
    const stateDescMatch = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.+)$/);
    if (stateDescMatch && !/^note\b/i.test(stateDescMatch[1])) {
      const [, stateId, desc] = stateDescMatch;
      ensureStateNode(stateId, undefined, desc.trim());
      continue;
    }

    if (/^note\s+(?:left|right)\s+of\b/i.test(line) || /^end\s+note$/i.test(line)) {
      continue;
    }

    warnings.push({
      lineNumber,
      lineText: rawText,
      reason: 'Unrecognized stateDiagram syntax',
    });
  }

  if (nodesMap.size === 0) return null;

  const nonEmptySubgraphs = Array.from(subgraphsMap.values()).filter(
    (sg) => sg.nodeIds.length > 0
  );

  return {
    nodes: Array.from(nodesMap.values()),
    edges,
    diagramType: 'stateDiagram-v2',
    ...(parsedDirection && parsedDirection !== 'TD'
      ? { direction: parsedDirection }
      : {}),
    ...(nonEmptySubgraphs.length > 0 ? { subgraphs: nonEmptySubgraphs } : {}),
  };
}

function parseSequenceDiagramCode(
  lines: NumberedMermaidLine[],
  existingById: Map<string, FlowNode>,
  warnings: MermaidParseWarning[]
): FlowchartState | null {
  const nodesMap = new Map<string, FlowNode>();
  const edges: FlowEdge[] = [];

  const ensureParticipant = (
    id: string,
    kind: 'participant' | 'actor' = 'participant',
    label?: string
  ) => {
    const cleanId = id.trim();
    if (!cleanId) return;
    const nodeType: FlowNodeType = kind === 'actor' ? 'circle' : 'process';
    const existing = nodesMap.get(cleanId);
    if (existing) {
      if (label) existing.text = label;
      if (kind === 'actor') existing.type = 'circle';
      return;
    }
    const prevNode = existingById.get(cleanId);
    const index = nodesMap.size;
    nodesMap.set(cleanId, {
      id: cleanId,
      type: prevNode?.type || nodeType,
      text: label || prevNode?.text || cleanId,
      x: prevNode ? prevNode.x : 35 + index * 175,
      y: prevNode ? prevNode.y : 35,
      ...(prevNode?.color ? { color: prevNode.color } : {}),
    });
  };

  for (const { lineNumber, text: line, rawText } of lines) {
    if (/^sequenceDiagram\b/i.test(line)) continue;
    if (
      /^(?:autonumber|activate|deactivate|note\s+|loop\b|alt\b|else\b|opt\b|par\b|rect\b|end\b)/i.test(
        line
      )
    ) {
      continue;
    }

    // participant / actor declaration: participant id as Label | participant id
    const partMatch = line.match(
      /^(participant|actor)\s+([A-Za-z0-9_-]+)(?:\s+as\s+(.+))?$/i
    );
    if (partMatch) {
      const kind = partMatch[1].toLowerCase() as 'participant' | 'actor';
      const id = partMatch[2].trim();
      const rawLabel = partMatch[3]?.trim().replace(/^["']|["']$/g, '');
      ensureParticipant(id, kind, rawLabel || id);
      continue;
    }

    // Sequence message: A->>B: Hello, A-->>B: World, A-xB: Error, A--xB: Fail, A->B: Ping, A-->B: Pong
    const msgMatch = line.match(
      /^([A-Za-z0-9_-]+?)\s*(-->>|->>|--x|-x|-->|->|--\)|-\))\s*[+-]?([A-Za-z0-9_-]+)\s*(?::\s*(.*))?$/
    );
    if (msgMatch) {
      const [, fromId, op, toId, rawLabel] = msgMatch;
      ensureParticipant(fromId);
      ensureParticipant(toId);

      const style: FlowEdgeStyle = op.startsWith('--') ? 'dotted' : 'solid';
      let arrow: FlowEdgeArrow = 'arrow';
      if (op.endsWith('x')) {
        arrow = 'cross';
      } else if (op === '->' || op === '-->') {
        arrow = 'none';
      }

      edges.push({
        from: fromId,
        to: toId,
        ...(rawLabel && rawLabel.trim() ? { label: rawLabel.trim() } : {}),
        ...(style !== 'solid' ? { style } : {}),
        ...(arrow !== 'arrow' ? { arrow } : {}),
      });
      continue;
    }

    warnings.push({
      lineNumber,
      lineText: rawText,
      reason: 'Unrecognized sequenceDiagram syntax',
    });
  }

  if (nodesMap.size === 0) return null;

  return {
    nodes: Array.from(nodesMap.values()),
    edges,
    diagramType: 'sequenceDiagram',
  };
}

function inferNodeTypeFromStereotype(
  stereotype: string | undefined,
  fallback?: FlowNodeType
): FlowNodeType {
  if (!stereotype) return fallback || 'process';
  const lower = stereotype.toLowerCase();
  if (lower.includes('interface') || lower.includes('enum')) {
    return 'hexagon';
  }
  if (lower.includes('abstract') || lower.includes('service')) {
    return 'subroutine';
  }
  return fallback || 'process';
}

function parseClassDiagramCode(
  lines: NumberedMermaidLine[],
  existingById: Map<string, FlowNode>,
  warnings: MermaidParseWarning[]
): FlowchartState | null {
  const nodesMap = new Map<string, FlowNode>();
  const edges: FlowEdge[] = [];
  const subgraphsMap = new Map<string, FlowSubgraph>();
  const subgraphStack: string[] = [];
  let activeClassId: string | null = null;
  let parsedDirection: FlowDirection | undefined;

  const registerInActiveSubgraphs = (nodeId: string) => {
    for (const sgId of subgraphStack) {
      const sg = subgraphsMap.get(sgId);
      if (sg && !sg.nodeIds.includes(nodeId)) {
        sg.nodeIds.push(nodeId);
      }
    }
  };

  const ensureClassNode = (
    id: string,
    opts?: {
      type?: FlowNodeType;
      text?: string;
      stereotype?: string;
      member?: string;
    }
  ): string => {
    const cleanId = id.trim();
    registerInActiveSubgraphs(cleanId);
    const existing = nodesMap.get(cleanId);
    if (existing) {
      if (opts?.text && (existing.text === existing.id || opts.text !== cleanId)) {
        existing.text = opts.text;
      }
      if (opts?.stereotype) {
        existing.stereotype = opts.stereotype;
        existing.type = inferNodeTypeFromStereotype(opts.stereotype, existing.type);
      } else if (opts?.type) {
        existing.type = opts.type;
      }
      if (opts?.member) {
        existing.members = [...(existing.members || []), opts.member];
      }
      return cleanId;
    }

    const prevNode = existingById.get(cleanId);
    const index = nodesMap.size;
    const col = index % 2;
    const row = Math.floor(index / 2);
    const stereo = opts?.stereotype || prevNode?.stereotype;
    const resolvedType =
      opts?.type || inferNodeTypeFromStereotype(stereo, prevNode?.type);

    nodesMap.set(cleanId, {
      id: cleanId,
      type: resolvedType,
      text: opts?.text || prevNode?.text || cleanId,
      x: prevNode ? prevNode.x : 45 + col * 215,
      y: prevNode ? prevNode.y : 35 + row * 125,
      ...(prevNode?.color ? { color: prevNode.color } : {}),
      ...(stereo ? { stereotype: stereo } : {}),
      ...(opts?.member
        ? { members: [opts.member] }
        : prevNode?.members
          ? { members: [...prevNode.members] }
          : {}),
    });
    return cleanId;
  };

  for (const { lineNumber, text: line, rawText } of lines) {
    if (/^classDiagram\b/i.test(line)) continue;

    // Inside a `class Foo { ... }` body
    if (activeClassId !== null) {
      if (line === '}') {
        activeClassId = null;
        continue;
      }
      const stereoMatch = line.match(/^<<\s*([^>]+?)\s*>>$/);
      if (stereoMatch) {
        ensureClassNode(activeClassId, { stereotype: stereoMatch[1].trim() });
        continue;
      }
      ensureClassNode(activeClassId, { member: line });
      continue;
    }

    const dirMatch = line.match(/^direction\s+(TD|TB|BT|LR|RL)\b/i);
    if (dirMatch) {
      const rawDir = dirMatch[1].toUpperCase();
      parsedDirection = (rawDir === 'TB' ? 'TD' : rawDir) as FlowDirection;
      continue;
    }

    if (line === '}' || /^end$/i.test(line)) {
      if (subgraphStack.length > 0) {
        subgraphStack.pop();
      } else {
        warnings.push({
          lineNumber,
          lineText: rawText,
          reason: 'Unmatched block terminator outside class/namespace',
        });
      }
      continue;
    }

    // Namespace block start: namespace Domain {
    const nsMatch = line.match(/^namespace\s+([A-Za-z0-9_.-]+)\s*\{$/i);
    if (nsMatch) {
      const rawNs = nsMatch[1].trim();
      const sgId = rawNs.replace(/[^A-Za-z0-9_-]/g, '_');
      if (!subgraphsMap.has(sgId)) {
        subgraphsMap.set(sgId, { id: sgId, title: rawNs, nodeIds: [] });
      }
      subgraphStack.push(sgId);
      continue;
    }

    // Empty single-line class block: class Foo["Label"] { }
    const emptyBlockMatch =
      line.match(
        /^class\s+([A-Za-z0-9_-]+)(?:\[\s*"([^"]+)"\s*\])?(?:\s*<<\s*([^>]+?)\s*>>)?\s*\{\s*\}$/i
      ) ||
      line.match(
        /^class\s+"([^"]+)"\s+as\s+([A-Za-z0-9_-]+)(?:\s*<<\s*([^>]+?)\s*>>)?\s*\{\s*\}$/i
      );
    if (emptyBlockMatch) {
      const isAsSyntax = /^class\s+"/i.test(line);
      const classId = isAsSyntax ? emptyBlockMatch[2] : emptyBlockMatch[1];
      const label = isAsSyntax ? emptyBlockMatch[1] : emptyBlockMatch[2];
      const stereo = emptyBlockMatch[3]?.trim();
      ensureClassNode(classId, { text: label, stereotype: stereo });
      continue;
    }

    // Multi-line class block opening: class Foo["Label"] <<interface>> {  OR  class "Label" as Foo {
    const classBlockMatch =
      line.match(
        /^class\s+([A-Za-z0-9_-]+)(?:\[\s*"([^"]+)"\s*\])?(?:\s*<<\s*([^>]+?)\s*>>)?\s*\{$/i
      ) ||
      line.match(
        /^class\s+"([^"]+)"\s+as\s+([A-Za-z0-9_-]+)(?:\s*<<\s*([^>]+?)\s*>>)?\s*\{$/i
      );
    if (classBlockMatch) {
      const isAsSyntax = /^class\s+"/i.test(line);
      const classId = isAsSyntax ? classBlockMatch[2] : classBlockMatch[1];
      const label = isAsSyntax ? classBlockMatch[1] : classBlockMatch[2];
      const stereo = classBlockMatch[3]?.trim();
      ensureClassNode(classId, { text: label, stereotype: stereo });
      activeClassId = classId;
      continue;
    }

    // Single-line class declaration: class "Label" as Foo <<interface>>  OR  class Foo["Label"] <<interface>>
    const classDeclMatch =
      line.match(
        /^class\s+"([^"]+)"\s+as\s+([A-Za-z0-9_-]+)(?:\s*<<\s*([^>]+?)\s*>>)?$/i
      ) ||
      line.match(
        /^class\s+([A-Za-z0-9_-]+)(?:\[\s*"([^"]+)"\s*\])?(?:\s*<<\s*([^>]+?)\s*>>)?$/i
      );
    if (classDeclMatch) {
      const isAsSyntax = /^class\s+"/i.test(line);
      const classId = isAsSyntax ? classDeclMatch[2] : classDeclMatch[1];
      const label = isAsSyntax ? classDeclMatch[1] : classDeclMatch[2];
      const stereo = classDeclMatch[3]?.trim();
      ensureClassNode(classId, { text: label, stereotype: stereo });
      continue;
    }

    // Standalone stereotype line: <<interface>> ClassName
    const standaloneStereoMatch = line.match(
      /^<<\s*([^>]+?)\s*>>\s+([A-Za-z0-9_-]+)$/
    );
    if (standaloneStereoMatch) {
      ensureClassNode(standaloneStereoMatch[2], {
        stereotype: standaloneStereoMatch[1].trim(),
      });
      continue;
    }

    // UML Relationship line: ClassA "1" <|-- "*" ClassB : inherits
    const relMatch = line.match(
      /^([A-Za-z0-9_-]+?)(?:\s+"([^"]+)")?\s*(<\|--|--\|>|\*--|--\*|o--|--o|<\|\.\.|\.\.\|>|<\.\.|\.\.>|-->|<--|--|\.\.)(?:\s+"([^"]+)")?\s*([A-Za-z0-9_-]+)(?:\s*:\s*(.+))?$/
    );
    if (relMatch) {
      const [, fromId, fromMult, op, toMult, toId, rawLabel] = relMatch;
      ensureClassNode(fromId);
      ensureClassNode(toId);
      const style: FlowEdgeStyle = op.includes('..') ? 'dotted' : 'solid';
      let arrow: FlowEdgeArrow = 'arrow';
      if (op === '--' || op === '..') {
        arrow = 'none';
      } else if (op.includes('*') || op.includes('o')) {
        arrow = 'circle';
      } else if (op === '<|--' || op === '<|..') {
        arrow = 'bidirectional';
      }

      const fullCardinality =
        fromMult || toMult
          ? `${fromMult ? `"${fromMult}" ` : ''}${op}${toMult ? ` "${toMult}"` : ''}`
          : op;

      edges.push({
        from: fromId,
        to: toId,
        cardinality: fullCardinality,
        ...(rawLabel && rawLabel.trim() ? { label: rawLabel.trim() } : {}),
        ...(style !== 'solid' ? { style } : {}),
        ...(arrow !== 'arrow' ? { arrow } : {}),
      });
      continue;
    }

    // Colon member / stereotype syntax: ClassName : +method()
    const colonMemberMatch = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.+)$/);
    if (colonMemberMatch && !/^note\b/i.test(colonMemberMatch[1])) {
      const [, classId, rhs] = colonMemberMatch;
      const trimmedRhs = rhs.trim();
      const inlineStereo = trimmedRhs.match(/^<<\s*([^>]+?)\s*>>$/);
      if (inlineStereo) {
        ensureClassNode(classId, { stereotype: inlineStereo[1].trim() });
      } else {
        ensureClassNode(classId, { member: trimmedRhs });
      }
      continue;
    }

    if (/^note\s+/i.test(line)) continue;

    warnings.push({
      lineNumber,
      lineText: rawText,
      reason: 'Unrecognized classDiagram syntax',
    });
  }

  if (nodesMap.size === 0) return null;

  const nonEmptySubgraphs = Array.from(subgraphsMap.values()).filter(
    (sg) => sg.nodeIds.length > 0
  );

  return {
    nodes: Array.from(nodesMap.values()),
    edges,
    diagramType: 'classDiagram',
    ...(parsedDirection && parsedDirection !== 'TD'
      ? { direction: parsedDirection }
      : {}),
    ...(nonEmptySubgraphs.length > 0 ? { subgraphs: nonEmptySubgraphs } : {}),
  };
}

function parseErDiagramCode(
  lines: NumberedMermaidLine[],
  existingById: Map<string, FlowNode>,
  warnings: MermaidParseWarning[]
): FlowchartState | null {
  const nodesMap = new Map<string, FlowNode>();
  const edges: FlowEdge[] = [];
  let activeEntityId: string | null = null;
  let parsedDirection: FlowDirection | undefined;

  const ensureEntityNode = (
    id: string,
    opts?: { text?: string; member?: string }
  ): string => {
    const cleanId = id.trim();
    const existing = nodesMap.get(cleanId);
    if (existing) {
      if (opts?.text && (existing.text === existing.id || opts.text !== cleanId)) {
        existing.text = opts.text;
      }
      if (opts?.member) {
        existing.members = [...(existing.members || []), opts.member];
      }
      return cleanId;
    }

    const prevNode = existingById.get(cleanId);
    const index = nodesMap.size;
    const col = index % 2;
    const row = Math.floor(index / 2);

    nodesMap.set(cleanId, {
      id: cleanId,
      type: prevNode?.type || 'database',
      text: opts?.text || prevNode?.text || cleanId,
      x: prevNode ? prevNode.x : 45 + col * 215,
      y: prevNode ? prevNode.y : 35 + row * 125,
      ...(prevNode?.color ? { color: prevNode.color } : {}),
      ...(opts?.member
        ? { members: [opts.member] }
        : prevNode?.members
          ? { members: [...prevNode.members] }
          : {}),
    });
    return cleanId;
  };

  for (const { lineNumber, text: line, rawText } of lines) {
    if (/^erDiagram\b/i.test(line)) continue;

    if (activeEntityId !== null) {
      if (line === '}') {
        activeEntityId = null;
        continue;
      }
      ensureEntityNode(activeEntityId, { member: line });
      continue;
    }

    const dirMatch = line.match(/^direction\s+(TD|TB|BT|LR|RL)\b/i);
    if (dirMatch) {
      const rawDir = dirMatch[1].toUpperCase();
      parsedDirection = (rawDir === 'TB' ? 'TD' : rawDir) as FlowDirection;
      continue;
    }

    // Empty entity block on a single line: USER["User Account"] { }
    const emptyEntityMatch = line.match(
      /^([A-Za-z0-9_-]+)(?:\[\s*"([^"]+)"\s*\])?\s*\{\s*\}$/
    );
    if (emptyEntityMatch) {
      ensureEntityNode(emptyEntityMatch[1], { text: emptyEntityMatch[2] });
      continue;
    }

    // Entity block start: USER["User Account"] {
    const entityBlockMatch = line.match(
      /^([A-Za-z0-9_-]+)(?:\[\s*"([^"]+)"\s*\])?\s*\{$/
    );
    if (entityBlockMatch) {
      const entityId = entityBlockMatch[1];
      ensureEntityNode(entityId, { text: entityBlockMatch[2] });
      activeEntityId = entityId;
      continue;
    }

    // Crow's Foot relationship: USER ||--o{ ORDER : places
    const relMatch = line.match(
      /^([A-Za-z0-9_-]+?)\s*((?:\|\||\|o|o\||\}\||\|\{|\}o|o\{)(?:--|\.\.)(?:\|\||o\||\|o|\|\{|\}\||o\{|\}o))\s*([A-Za-z0-9_-]+)\s*:\s*(.+)$/
    );
    if (relMatch) {
      const [, fromId, cardinalityOp, toId, rawLabel] = relMatch;
      ensureEntityNode(fromId);
      ensureEntityNode(toId);
      const cleanLabel = rawLabel.trim().replace(/^["']|["']$/g, '');
      const style: FlowEdgeStyle = cardinalityOp.includes('..')
        ? 'dotted'
        : 'solid';

      edges.push({
        from: fromId,
        to: toId,
        cardinality: cardinalityOp,
        ...(cleanLabel ? { label: cleanLabel } : {}),
        ...(style !== 'solid' ? { style } : {}),
      });
      continue;
    }

    // Standalone entity declaration: USER or USER["User Account"]
    const standaloneEntityMatch = line.match(
      /^([A-Za-z0-9_-]+)(?:\[\s*"([^"]+)"\s*\])?$/
    );
    if (standaloneEntityMatch) {
      ensureEntityNode(standaloneEntityMatch[1], {
        text: standaloneEntityMatch[2],
      });
      continue;
    }

    warnings.push({
      lineNumber,
      lineText: rawText,
      reason: 'Unrecognized erDiagram syntax',
    });
  }

  if (nodesMap.size === 0) return null;

  return {
    nodes: Array.from(nodesMap.values()),
    edges,
    diagramType: 'erDiagram',
    ...(parsedDirection && parsedDirection !== 'TD'
      ? { direction: parsedDirection }
      : {}),
  };
}

export function parseMermaidCodeWithWarnings(
  mermaidText: string,
  existingNodes?: FlowNode[]
): { state: FlowchartState | null; warnings: MermaidParseWarning[] } {
  const layoutMeta = extractSideflowLayoutMetadata(mermaidText);
  const warnings: MermaidParseWarning[] = [];
  const lines: NumberedMermaidLine[] = mermaidText
    .split(/\r?\n/)
    .map((raw, idx) => {
      const trimmed = raw.trim();
      const cleaned = trimmed.replace(/;$/, '').trim();
      return {
        lineNumber: idx + 1,
        text: cleaned,
        rawText: trimmed,
      };
    })
    .filter((entry) => entry.text && !entry.text.startsWith('%%'));

  if (lines.length === 0) return { state: null, warnings };

  const existingById = new Map<string, FlowNode>(
    (existingNodes || []).map((n) => [n.id, n])
  );

  // Delegate State, Sequence, Class, or ER Diagram syntax to specialized parsers
  if (/^stateDiagram(?:-v2)?\b/i.test(lines[0].text)) {
    return {
      state: applySideflowLayoutMetadata(
        parseStateDiagramCode(lines, existingById, warnings),
        layoutMeta
      ),
      warnings,
    };
  }
  if (/^sequenceDiagram\b/i.test(lines[0].text)) {
    return {
      state: applySideflowLayoutMetadata(
        parseSequenceDiagramCode(lines, existingById, warnings),
        layoutMeta
      ),
      warnings,
    };
  }
  if (/^classDiagram\b/i.test(lines[0].text)) {
    return {
      state: applySideflowLayoutMetadata(
        parseClassDiagramCode(lines, existingById, warnings),
        layoutMeta
      ),
      warnings,
    };
  }
  if (/^erDiagram\b/i.test(lines[0].text)) {
    return {
      state: applySideflowLayoutMetadata(
        parseErDiagramCode(lines, existingById, warnings),
        layoutMeta
      ),
      warnings,
    };
  }

  const nodesMap = new Map<string, FlowNode>();
  const edges: FlowEdge[] = [];
  const subgraphsMap = new Map<string, FlowSubgraph>();
  const subgraphStack: string[] = [];
  const classDefColors = new Map<string, AccentColor>();
  const pendingNodeClasses = new Map<string, string>();
  const pendingNodeColors = new Map<string, AccentColor>();
  let parsedDirection: FlowDirection | undefined;
  let subgraphAutoIdx = 1;

  const registerInActiveSubgraphs = (nodeId: string) => {
    for (const sgId of subgraphStack) {
      const sg = subgraphsMap.get(sgId);
      if (sg && !sg.nodeIds.includes(nodeId)) {
        sg.nodeIds.push(nodeId);
      }
    }
  };

  const ensureNode = (
    id: string,
    type?: FlowNodeType,
    text?: string,
    className?: string
  ) => {
    const cleanId = id.trim();
    if (!cleanId) return;
    if (className) {
      pendingNodeClasses.set(cleanId, className);
    }
    registerInActiveSubgraphs(cleanId);

    const existing = nodesMap.get(cleanId);
    if (existing) {
      if (text) existing.text = text;
      if (type) existing.type = type;
      return;
    }
    const prevNode = existingById.get(cleanId);
    const index = nodesMap.size;
    const col = index % 2;
    const row = Math.floor(index / 2);
    nodesMap.set(cleanId, {
      id: cleanId,
      type: type || prevNode?.type || 'process',
      text: text || prevNode?.text || cleanId,
      x: prevNode ? prevNode.x : 45 + col * 210,
      y: prevNode ? prevNode.y : 35 + row * 105,
      ...(prevNode?.color ? { color: prevNode.color } : {}),
    });
  };

  for (const { lineNumber, text: line, rawText } of lines) {
    const headerMatch = line.match(/^(?:flowchart|graph)\s+(TD|TB|BT|LR|RL)\b/i);
    if (headerMatch) {
      const rawDir = headerMatch[1].toUpperCase();
      parsedDirection = (rawDir === 'TB' ? 'TD' : rawDir) as FlowDirection;
      continue;
    }
    if (/^(flowchart|graph)\s+/i.test(line)) continue;
    if (/^direction\s+(TD|TB|BT|LR|RL)\b/i.test(line)) continue;

    // Subgraph start: subgraph id ["Title"] | subgraph "Title" | subgraph id
    const subgraphMatch = line.match(/^subgraph\s+(.+)$/i);
    if (subgraphMatch) {
      const rawRest = subgraphMatch[1].trim();
      const bracketMatch = rawRest.match(
        /^([A-Za-z0-9_-]+)\s*\[\s*"?(.*?)"?\s*\]$/
      );
      const quotedOnlyMatch = !bracketMatch
        ? rawRest.match(/^"([^"]+)"$/)
        : null;

      let sgId: string;
      let sgTitle: string;

      if (bracketMatch) {
        sgId = bracketMatch[1];
        sgTitle = bracketMatch[2] || sgId;
      } else if (quotedOnlyMatch) {
        sgId = `sg${subgraphAutoIdx++}`;
        sgTitle = quotedOnlyMatch[1];
      } else {
        const words = rawRest.replace(/^["']|["']$/g, '').trim();
        const slug = words.replace(/[^A-Za-z0-9_-]+/g, '_');
        sgId = slug || `sg${subgraphAutoIdx++}`;
        sgTitle = words || sgId;
      }

      if (!subgraphsMap.has(sgId)) {
        subgraphsMap.set(sgId, { id: sgId, title: sgTitle, nodeIds: [] });
      }
      subgraphStack.push(sgId);
      continue;
    }

    // Subgraph end
    if (/^end$/i.test(line)) {
      if (subgraphStack.length > 0) {
        subgraphStack.pop();
      } else {
        warnings.push({
          lineNumber,
          lineText: rawText,
          reason: 'Unmatched "end" outside subgraph block',
        });
      }
      continue;
    }

    // classDef <name> <styles>
    const classDefMatch = line.match(/^classDef\s+([A-Za-z0-9_-]+)\s+(.+)$/i);
    if (classDefMatch) {
      const [, className, styleBody] = classDefMatch;
      const inferred =
        inferAccentColorFromStyle(className) ||
        inferAccentColorFromStyle(styleBody);
      if (inferred) {
        classDefColors.set(className, inferred);
      }
      continue;
    }

    // class <node1,node2> <className>
    const classAssignMatch = line.match(
      /^class\s+([A-Za-z0-9_,\s-]+)\s+([A-Za-z0-9_-]+)$/i
    );
    if (classAssignMatch) {
      const [, rawNodeIds, className] = classAssignMatch;
      rawNodeIds
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((id) => pendingNodeClasses.set(id, className));
      continue;
    }

    // style <nodeId> <styleProps>
    const styleMatch = line.match(/^style\s+([A-Za-z0-9_-]+)\s+(.+)$/i);
    if (styleMatch) {
      const [, targetId, styleBody] = styleMatch;
      const inferred = inferAccentColorFromStyle(styleBody);
      if (inferred) {
        pendingNodeColors.set(targetId, inferred);
      }
      continue;
    }

    if (/^(click|linkStyle)\s+/i.test(line)) continue;

    // Expand chained edges (A --> B --> C) and multi-node (&) groups (A & B --> C & D)
    const chain = expandEdgeChain(line);
    if (chain.operators.length > 0) {
      const parsedGroups = chain.segments.map((seg) =>
        parseAmpersandNodeGroup(seg)
      );
      if (parsedGroups.every((g): g is ParsedNodeToken[] => g !== null)) {
        parsedGroups.forEach((group) => {
          group.forEach((token) =>
            ensureNode(token.id, token.type, token.text, token.className)
          );
        });

        for (let i = 0; i < chain.operators.length; i++) {
          const op = chain.operators[i];
          const fromGroup = parsedGroups[i];
          const toGroup = parsedGroups[i + 1];
          for (const fromToken of fromGroup) {
            for (const toToken of toGroup) {
              edges.push({
                from: fromToken.id,
                to: toToken.id,
                ...(op.label && op.label.trim()
                  ? { label: op.label.trim() }
                  : {}),
                ...(op.style !== 'solid' ? { style: op.style } : {}),
                ...(op.arrow !== 'arrow' ? { arrow: op.arrow } : {}),
              });
            }
          }
        }
        continue;
      }
      warnings.push({
        lineNumber,
        lineText: rawText,
        reason: 'Invalid node syntax in edge expression',
      });
      continue;
    }

    const standaloneNode = parseNodeToken(line);
    if (
      standaloneNode &&
      (standaloneNode.type || standaloneNode.text || standaloneNode.className)
    ) {
      ensureNode(
        standaloneNode.id,
        standaloneNode.type,
        standaloneNode.text,
        standaloneNode.className
      );
      continue;
    }

    warnings.push({
      lineNumber,
      lineText: rawText,
      reason: 'Unrecognized flowchart syntax',
    });
  }

  // Apply resolved classDef / :::className / style colors to nodes
  pendingNodeClasses.forEach((className, nodeId) => {
    const node = nodesMap.get(nodeId);
    if (!node) return;
    const color =
      classDefColors.get(className) || inferAccentColorFromStyle(className);
    if (color) {
      node.color = color;
    }
  });

  pendingNodeColors.forEach((color, nodeId) => {
    const node = nodesMap.get(nodeId);
    if (node) {
      node.color = color;
    }
  });

  if (nodesMap.size === 0) return { state: null, warnings };

  const nonEmptySubgraphs = Array.from(subgraphsMap.values()).filter(
    (sg) => sg.nodeIds.length > 0
  );

  return {
    state: applySideflowLayoutMetadata(
      {
        nodes: Array.from(nodesMap.values()),
        edges,
        ...(parsedDirection && parsedDirection !== 'TD'
          ? { direction: parsedDirection }
          : {}),
        ...(nonEmptySubgraphs.length > 0 ? { subgraphs: nonEmptySubgraphs } : {}),
      },
      layoutMeta
    ),
    warnings,
  };
}

export function parseMermaidCode(
  mermaidText: string,
  existingNodes?: FlowNode[]
): FlowchartState | null {
  return parseMermaidCodeWithWarnings(mermaidText, existingNodes).state;
}

export function computeParallelEdgeOffsets(edges: FlowEdge[]): number[] {
  const pairIndices = new Map<string, number[]>();
  edges.forEach((edge, idx) => {
    const key = [edge.from, edge.to].sort().join('::');
    const list = pairIndices.get(key) || [];
    list.push(idx);
    pairIndices.set(key, list);
  });

  const offsets = new Array<number>(edges.length).fill(0);
  pairIndices.forEach((indices) => {
    if (indices.length <= 1) return;
    const count = indices.length;
    indices.forEach((edgeIdx, rank) => {
      offsets[edgeIdx] = Math.round((rank - (count - 1) / 2) * 24);
    });
  });
  return offsets;
}

export function generateStandaloneSVG(flowData: FlowchartState): string {
  const isSequence = flowData.diagramType === 'sequenceDiagram';

  // Hide member nodes belonging to collapsed subgraphs (matching live FlowCanvas)
  const collapsedNodeIds = new Set<string>();
  for (const sg of flowData.subgraphs || []) {
    if (sg.collapsed) {
      for (const nodeId of sg.nodeIds) {
        collapsedNodeIds.add(nodeId);
      }
    }
  }
  const visibleNodes = flowData.nodes.filter(
    (n) => !collapsedNodeIds.has(n.id)
  );
  const nodesById = new Map<string, FlowNode>(
    visibleNodes.map((n) => [n.id, n])
  );

  const subgraphBoundsList = (flowData.subgraphs || [])
    .map((sg) => computeSubgraphBounds(sg, flowData.nodes))
    .filter((b): b is SubgraphBounds => b !== null);

  let minContentX = Infinity;
  let minContentY = Infinity;
  let maxRight = 0;
  let maxBottom = 0;

  for (const n of visibleNodes) {
    const dim = getNodeDimensions(n);
    minContentX = Math.min(minContentX, n.x);
    minContentY = Math.min(minContentY, n.y);
    maxRight = Math.max(maxRight, n.x + dim.width);
    maxBottom = Math.max(maxBottom, n.y + dim.height);
  }

  for (const b of subgraphBoundsList) {
    minContentX = Math.min(minContentX, b.x);
    minContentY = Math.min(minContentY, b.y);
    maxRight = Math.max(maxRight, b.x + b.width);
    maxBottom = Math.max(maxBottom, b.y + b.height);
  }

  for (const edge of flowData.edges) {
    if (!nodesById.has(edge.from) || !nodesById.has(edge.to)) continue;
    if (
      edge.waypoint &&
      Number.isFinite(edge.waypoint.x) &&
      Number.isFinite(edge.waypoint.y)
    ) {
      minContentX = Math.min(minContentX, edge.waypoint.x - 16);
      minContentY = Math.min(minContentY, edge.waypoint.y - 16);
      maxRight = Math.max(maxRight, edge.waypoint.x + 16);
      maxBottom = Math.max(maxBottom, edge.waypoint.y + 16);
    }
  }

  const seqMinBottom = isSequence
    ? 125 + Math.max(1, flowData.edges.length) * 48
    : 0;
  maxBottom = Math.max(maxBottom, seqMinBottom);

  const vbX =
    Number.isFinite(minContentX) && minContentX < 0
      ? Math.floor(minContentX - 36)
      : 0;
  const vbY =
    Number.isFinite(minContentY) && minContentY < 0
      ? Math.floor(minContentY - 36)
      : 0;
  const width = Math.max(600, Math.ceil(maxRight + 48 - vbX));
  const height = Math.max(460, Math.ceil(maxBottom + 48 - vbY));

  const escapeXml = (unsafe: string) =>
    unsafe
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  const subgraphsSvg = subgraphBoundsList
    .map((b) => {
      const palette = b.color ? ACCENT_HEX_PALETTE[b.color] : undefined;
      const sgFill = palette ? palette.fill : '#0f172a';
      const sgStroke = palette ? palette.stroke : '#64748b';
      const titleSuffix = b.collapsed ? ` (${b.memberCount} collapsed)` : '';
      return `<g id="subgraph-${escapeXml(b.id)}" transform="translate(${b.x}, ${b.y})">
      <rect width="${b.width}" height="${b.height}" rx="14" fill="${sgFill}" fill-opacity="0.65" stroke="${sgStroke}" stroke-width="1.5" stroke-dasharray="6,4" />
      <text x="14" y="20" fill="#94a3b8" font-family="Inter, sans-serif" font-size="11" font-weight="600">${escapeXml(b.title + titleSuffix)}</text>
    </g>`;
    })
    .join('\n    ');

  const lifelinesSvg = isSequence
    ? visibleNodes
        .map((n) => {
          const cx = n.x + 72;
          const topY = n.y + 52;
          const bottomY = Math.max(topY + 80, seqMinBottom);
          return `<line x1="${cx}" y1="${topY}" x2="${cx}" y2="${bottomY}" stroke="#64748b" stroke-width="1.5" stroke-dasharray="5,5" />`;
        })
        .join('\n    ')
    : '';

  const parallelOffsets = computeParallelEdgeOffsets(flowData.edges);

  const edgesSvg = flowData.edges
    .map((edge, idx) => {
      const fromNode = nodesById.get(edge.from);
      const toNode = nodesById.get(edge.to);
      if (!fromNode || !toNode) return '';

      let pathData: string;
      let midX: number;
      let midY: number;

      if (isSequence) {
        const x1 = fromNode.x + 72;
        const x2 = toNode.x + 72;
        const y = 115 + idx * 46;
        if (edge.from === edge.to) {
          const loopW = 36;
          const loopH = 22;
          pathData = `M ${x1} ${y - 6} L ${x1 + loopW} ${y - 6} L ${x1 + loopW} ${y + loopH - 6} L ${x1} ${y + loopH - 6}`;
          midX = x1 + loopW + 14;
          midY = y + Math.round(loopH / 2) - 6;
        } else {
          pathData = `M ${x1} ${y} L ${x2} ${y}`;
          midX = Math.round((x1 + x2) / 2);
          midY = y;
        }
      } else {
        const fromDim = getNodeDimensions(fromNode);
        const toDim = getNodeDimensions(toNode);
        const activeCurve = edge.curve || flowData.edgeCurve || 'bezier';
        const geom = computeEdgeGeometry(
          fromNode,
          toNode,
          fromDim.width,
          fromDim.height,
          flowData.direction,
          activeCurve,
          toDim.width,
          toDim.height,
          parallelOffsets[idx] || 0,
          edge.waypoint,
          activeCurve === 'orthogonal' ? visibleNodes : undefined
        );
        pathData = geom.pathData;
        midX = geom.midX;
        midY = geom.midY;
      }

      const strokeWidth = edge.style === 'thick' ? '4' : '2.2';
      const dashAttr =
        edge.style === 'dotted' ? ' stroke-dasharray="6,4"' : '';
      const markerStartAttr =
        edge.arrow === 'bidirectional'
          ? ' marker-start="url(#arrowhead-start)"'
          : '';
      let markerEndAttr = ' marker-end="url(#arrowhead)"';
      if (edge.arrow === 'none') {
        markerEndAttr = '';
      } else if (edge.arrow === 'circle') {
        markerEndAttr = ' marker-end="url(#circlehead)"';
      } else if (edge.arrow === 'cross') {
        markerEndAttr = ' marker-end="url(#crosshead)"';
      }

      const displayLabel = isSequence
        ? `${idx + 1}. ${edge.label || 'Message'}`
        : edge.cardinality && edge.label
          ? `${edge.cardinality} ${edge.label}`
          : edge.label || edge.cardinality;

      const labelPillSvg = displayLabel
        ? (() => {
            const pillW = Math.max(
              28,
              Math.round(displayLabel.length * 6.8 + 14)
            );
            const pillH = 19;
            const pillX = Math.round(midX - pillW / 2);
            const pillY = Math.round(midY - 20);
            return `<rect x="${pillX}" y="${pillY}" width="${pillW}" height="${pillH}" rx="6" fill="#0f172a" fill-opacity="0.92" stroke="#64748b" stroke-width="1" /><text x="${midX}" y="${midY - 6}" fill="#c7d2fe" font-family="Inter, sans-serif" font-size="11" text-anchor="middle">${escapeXml(displayLabel)}</text>`;
          })()
        : '';

      return `<path d="${pathData}" stroke="#818cf8" stroke-width="${strokeWidth}" fill="none"${dashAttr}${markerStartAttr}${markerEndAttr} />${labelPillSvg}`;
    })
    .join('\n    ');

  const nodesSvg = visibleNodes
    .map((node) => {
      const w = 144;
      const members = node.members || [];
      const hasCompartment = Boolean(node.stereotype) || members.length > 0;
      const h = hasCompartment
        ? Math.max(54, (node.stereotype ? 34 : 25) + 6 + members.length * 15)
        : 52;
      let fill = '#082f49';
      let stroke = '#38bdf8';
      let rx = 12;
      let dash = '';
      let shapeSvg = '';

      if (node.type === 'decision') {
        fill = '#451a03';
        stroke = '#fbbf24';
        rx = 16;
        dash = 'stroke-dasharray="5,4"';
      } else if (node.type === 'start') {
        fill = '#022c22';
        stroke = '#34d399';
        rx = 26;
      } else if (node.type === 'database') {
        fill = '#2e1065';
        stroke = '#a78bfa';
      } else if (node.type === 'subroutine') {
        fill = '#1e1b4b';
        stroke = '#818cf8';
      } else if (node.type === 'io') {
        fill = '#083344';
        stroke = '#22d3ee';
      } else if (node.type === 'circle') {
        fill = '#4c0519';
        stroke = '#fb7185';
        rx = 26;
      } else if (node.type === 'hexagon') {
        fill = '#431407';
        stroke = '#fb923c';
      } else if (node.type === 'asymmetric') {
        fill = '#042f2e';
        stroke = '#2dd4bf';
      } else if (node.type === 'document') {
        fill = '#1e1b4b';
        stroke = '#818cf8';
      } else if (node.type === 'manual') {
        fill = '#451a03';
        stroke = '#fbbf24';
      } else if (node.type === 'trapezoid') {
        fill = '#022c22';
        stroke = '#34d399';
      } else if (node.type === 'delay') {
        fill = '#4c0519';
        stroke = '#fb7185';
      } else if (node.type === 'note') {
        fill = '#422006';
        stroke = '#facc15';
      }

      // Override fill/stroke if node has explicit AccentColor styling
      if (node.color && ACCENT_HEX_PALETTE[node.color]) {
        fill = ACCENT_HEX_PALETTE[node.color].fill;
        stroke = ACCENT_HEX_PALETTE[node.color].stroke;
      }

      if (hasCompartment) {
        shapeSvg = `<rect width="${w}" height="${h}" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="2" />`;
      } else if (node.type === 'decision') {
        shapeSvg = `<polygon points="${w / 2},0 ${w},${h / 2} ${w / 2},${h} 0,${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="2" ${dash} />`;
      } else if (node.type === 'database') {
        shapeSvg = `<path d="M 0,8 V ${h - 8} A ${w / 2},8 0 0,0 ${w},${h - 8} V 8 Z" fill="${fill}" stroke="${stroke}" stroke-width="2" stroke-linejoin="round" />
      <ellipse cx="${w / 2}" cy="8" rx="${w / 2}" ry="8" fill="${fill}" stroke="${stroke}" stroke-width="2" />
      <path d="M 10,14 A ${w / 2 - 10},6 0 0,0 ${w - 10},14" fill="none" stroke="${stroke}" stroke-opacity="0.35" stroke-width="1" />`;
      } else if (node.type === 'circle') {
        shapeSvg = `<rect x="0" y="0" width="${w}" height="${h}" rx="26" fill="${fill}" stroke="${stroke}" stroke-width="2" />
      <rect x="4" y="4" width="${w - 8}" height="${h - 8}" rx="22" fill="none" stroke="${stroke}" stroke-opacity="0.45" stroke-width="1.2" />`;
      } else if (node.type === 'subroutine') {
        shapeSvg = `<rect width="${w}" height="${h}" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="2" />
      <line x1="12" y1="0" x2="12" y2="${h}" stroke="${stroke}" stroke-width="2" />
      <line x1="${w - 12}" y1="0" x2="${w - 12}" y2="${h}" stroke="${stroke}" stroke-width="2" />`;
      } else if (node.type === 'io') {
        shapeSvg = `<polygon points="14,0 ${w},0 ${w - 14},${h} 0,${h}" fill="${fill}" stroke="${stroke}" stroke-width="2" />`;
      } else if (node.type === 'hexagon') {
        shapeSvg = `<polygon points="16,0 ${w - 16},0 ${w},${h / 2} ${w - 16},${h} 16,${h} 0,${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="2" />`;
      } else if (node.type === 'asymmetric') {
        shapeSvg = `<polygon points="0,0 ${w - 16},0 ${w},${h / 2} ${w - 16},${h} 0,${h} 12,${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="2" />`;
      } else if (node.type === 'document') {
        shapeSvg = `<path d="M 0,6 Q 0,0 6,0 H ${w - 6} Q ${w},0 ${w},6 V ${h - 9} Q ${w * 0.75},${h + 3} ${w / 2},${h - 7} T 0,${h - 7} Z" fill="${fill}" stroke="${stroke}" stroke-width="2" />`;
      } else if (node.type === 'manual') {
        shapeSvg = `<polygon points="0,0 ${w},0 ${w - 14},${h} 14,${h}" fill="${fill}" stroke="${stroke}" stroke-width="2" />`;
      } else if (node.type === 'trapezoid') {
        shapeSvg = `<polygon points="14,0 ${w - 14},0 ${w},${h} 0,${h}" fill="${fill}" stroke="${stroke}" stroke-width="2" />`;
      } else if (node.type === 'delay') {
        shapeSvg = `<path d="M 6,0 H ${w - 26} A 26,${h / 2} 0 0,1 ${w - 26},${h} H 6 Q 0,${h} 0,${h - 6} V 6 Q 0,0 6,0 Z" fill="${fill}" stroke="${stroke}" stroke-width="2" />`;
      } else if (node.type === 'note') {
        shapeSvg = `<path d="M 0,6 Q 0,0 6,0 H ${w - 14} L ${w},14 V ${h - 6} Q ${w},${h} ${w - 6},${h} H 6 Q 0,${h} 0,${h - 6} Z" fill="${fill}" stroke="${stroke}" stroke-width="2" />
      <path d="M ${w - 14},0 V 14 H ${w}" fill="none" stroke="${stroke}" stroke-width="1.8" />`;
      }

      if (!shapeSvg) {
        shapeSvg = `<rect width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="2" ${dash} />`;
      }

      if (hasCompartment) {
        const titleY = node.stereotype ? 27 : 19;
        const dividerY = node.stereotype ? 34 : 25;
        const rawStereo = node.stereotype || '';
        const displayStereo =
          rawStereo.length > 16 ? `${rawStereo.slice(0, 15)}…` : rawStereo;
        const stereoSvg = node.stereotype
          ? `\n      <text x="${w / 2}" y="14" fill="#94a3b8" font-family="Inter, sans-serif" font-size="11" font-style="italic" text-anchor="middle">&lt;&lt;${escapeXml(displayStereo)}&gt;&gt;</text>`
          : '';
        const dividerSvg =
          members.length > 0
            ? `\n      <line x1="0" y1="${dividerY}" x2="${w}" y2="${dividerY}" stroke="${stroke}" stroke-opacity="0.45" stroke-width="1" />`
            : '';
        const membersSvg = members
          .map((m, mIdx) => {
            const displayMember = m.length > 21 ? `${m.slice(0, 20)}…` : m;
            return `\n      <text x="6" y="${dividerY + 14 + mIdx * 15}" fill="#cbd5e1" font-family="monospace" font-size="11">${escapeXml(displayMember)}</text>`;
          })
          .join('');
        return `<g transform="translate(${node.x}, ${node.y})">
      ${shapeSvg}${stereoSvg}
      <text x="${w / 2}" y="${titleY}" fill="#f1f5f9" font-family="Inter, sans-serif" font-size="11.5" font-weight="600" text-anchor="middle">${escapeXml(node.text)}</text>${dividerSvg}${membersSvg}
    </g>`;
      }

      return `<g transform="translate(${node.x}, ${node.y})">
      ${shapeSvg}
      <text x="${w / 2}" y="${h / 2 + 4}" fill="#f1f5f9" font-family="Inter, sans-serif" font-size="12" font-weight="500" text-anchor="middle">${escapeXml(node.text)}</text>
    </g>`;
    })
    .join('\n    ');

  const subgraphsGroupBlock = subgraphBoundsSvgBlock(subgraphsSvg);
  const lifelinesGroupBlock = lifelinesSvg
    ? `\n  <g id="lifelines">\n    ${lifelinesSvg}\n  </g>`
    : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vbX} ${vbY} ${width} ${height}" width="${width}" height="${height}">
  <defs>
    <marker id="arrowhead" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
      <polygon points="0 0, 10 3.5, 0 7" fill="#818cf8" />
    </marker>
    <marker id="arrowhead-start" markerWidth="10" markerHeight="7" refX="1" refY="3.5" orient="auto">
      <polygon points="10 0, 0 3.5, 10 7" fill="#818cf8" />
    </marker>
    <marker id="circlehead" markerWidth="8" markerHeight="8" refX="5" refY="4" orient="auto">
      <circle cx="4" cy="4" r="3" fill="#020617" stroke="#818cf8" stroke-width="1.8" />
    </marker>
    <marker id="crosshead" markerWidth="9" markerHeight="9" refX="6" refY="4.5" orient="auto">
      <path d="M 1.5 1.5 L 7.5 7.5 M 7.5 1.5 L 1.5 7.5" stroke="#818cf8" stroke-width="2" stroke-linecap="round" />
    </marker>
  </defs>
  <rect x="${vbX}" y="${vbY}" width="${width}" height="${height}" fill="#020617" />${subgraphsGroupBlock}${lifelinesGroupBlock}
  <g id="edges">
    ${edgesSvg}
  </g>
  <g id="nodes">
    ${nodesSvg}
  </g>
</svg>`;
}

function subgraphBoundsSvgBlock(subgraphsSvg: string): string {
  if (!subgraphsSvg) return '';
  return `\n  <g id="subgraphs">\n    ${subgraphsSvg}\n  </g>`;
}

/**
 * Splices a newly created node directly onto an existing edge (`from -> to` becomes `from -> newNodeId -> to`).
 * Automatically nudges the target node if needed so the spliced step has clean breathing room.
 */
export function insertNodeOnEdge(
  state: FlowchartState,
  edgeIndex: number,
  newNodeId: string,
  nodeType: FlowNodeType = 'process',
  nodeText = 'New Step'
): { state: FlowchartState; createdNode: FlowNode } | null {
  const edge = state.edges[edgeIndex];
  if (!edge) return null;
  const fromNode = state.nodes.find((n) => n.id === edge.from);
  const toNode = state.nodes.find((n) => n.id === edge.to);
  if (!fromNode || !toNode) return null;

  const dx = toNode.x - fromNode.x;
  const dy = toNode.y - fromNode.y;
  const isPrimarilyVertical = Math.abs(dy) >= Math.abs(dx) * 0.5;

  let adjustedToX = toNode.x;
  let adjustedToY = toNode.y;
  if (isPrimarilyVertical && Math.abs(dy) < 160) {
    adjustedToY = fromNode.y + (dy >= 0 ? 192 : -192);
  } else if (!isPrimarilyVertical && Math.abs(dx) < 260) {
    adjustedToX = fromNode.x + (dx >= 0 ? 320 : -320);
  }

  const midX = Math.round(((fromNode.x + adjustedToX) / 2) / 8) * 8;
  const midY = Math.round(((fromNode.y + adjustedToY) / 2) / 8) * 8;

  const createdNode: FlowNode = {
    id: newNodeId,
    type: nodeType,
    text: nodeText,
    x: midX,
    y: midY,
    ...(fromNode.color ? { color: fromNode.color } : {}),
  };

  const updatedNodes = state.nodes.map((n) =>
    n.id === toNode.id ? { ...n, x: adjustedToX, y: adjustedToY } : n
  );

  const firstEdge: FlowEdge = {
    from: edge.from,
    to: newNodeId,
    ...(edge.label ? { label: edge.label } : {}),
    ...(edge.style ? { style: edge.style } : {}),
    ...(edge.arrow ? { arrow: edge.arrow } : {}),
    ...(edge.cardinality ? { cardinality: edge.cardinality } : {}),
    ...(edge.curve ? { curve: edge.curve } : {}),
  };

  const secondEdge: FlowEdge = {
    from: newNodeId,
    to: edge.to,
    ...(edge.style ? { style: edge.style } : {}),
    ...(edge.arrow ? { arrow: edge.arrow } : {}),
    ...(edge.curve ? { curve: edge.curve } : {}),
  };

  const updatedEdges = [
    ...state.edges.slice(0, edgeIndex),
    firstEdge,
    secondEdge,
    ...state.edges.slice(edgeIndex + 1),
  ];

  const updatedSubgraphs = state.subgraphs?.map((sg) => {
    if (
      sg.nodeIds.includes(edge.from) &&
      sg.nodeIds.includes(edge.to) &&
      !sg.nodeIds.includes(newNodeId)
    ) {
      return { ...sg, nodeIds: [...sg.nodeIds, newNodeId] };
    }
    return sg;
  });

  return {
    createdNode,
    state: {
      ...state,
      nodes: [...updatedNodes, createdNode],
      edges: updatedEdges,
      ...(updatedSubgraphs ? { subgraphs: updatedSubgraphs } : {}),
    },
  };
}

/**
 * Splices an existing node onto an edge (`from -> to` becomes `from -> nodeId -> to`).
 */
export function spliceExistingNodeOnEdge(
  state: FlowchartState,
  edgeIndex: number,
  nodeId: string
): FlowchartState {
  const edge = state.edges[edgeIndex];
  if (!edge || edge.from === nodeId || edge.to === nodeId) return state;
  const nodeExists = state.nodes.some((n) => n.id === nodeId);
  if (!nodeExists) return state;

  const firstEdge: FlowEdge = {
    from: edge.from,
    to: nodeId,
    ...(edge.label ? { label: edge.label } : {}),
    ...(edge.style ? { style: edge.style } : {}),
    ...(edge.arrow ? { arrow: edge.arrow } : {}),
    ...(edge.cardinality ? { cardinality: edge.cardinality } : {}),
    ...(edge.curve ? { curve: edge.curve } : {}),
  };

  const secondEdge: FlowEdge = {
    from: nodeId,
    to: edge.to,
    ...(edge.style ? { style: edge.style } : {}),
    ...(edge.arrow ? { arrow: edge.arrow } : {}),
    ...(edge.curve ? { curve: edge.curve } : {}),
  };

  return {
    ...state,
    edges: [
      ...state.edges.slice(0, edgeIndex),
      firstEdge,
      secondEdge,
      ...state.edges.slice(edgeIndex + 1),
    ],
  };
}

export type FlowAlignmentMode =
  | 'align-left'
  | 'align-x'
  | 'align-right'
  | 'align-top'
  | 'align-y'
  | 'align-bottom'
  | 'distribute'
  | 'distribute-h'
  | 'distribute-v';

/**
 * Aligns or evenly distributes a multi-selection of nodes (`selectedIds.length >= 2`).
 */
export function alignOrDistributeNodes(
  state: FlowchartState,
  selectedIds: string[],
  mode: FlowAlignmentMode
): FlowchartState {
  if (selectedIds.length < 2) return state;
  const idSet = new Set(selectedIds);
  const selectedNodes = state.nodes.filter((n) => idSet.has(n.id));
  if (selectedNodes.length < 2) return state;

  if (mode === 'align-left') {
    const minX = Math.round(Math.min(...selectedNodes.map((n) => n.x)) / 8) * 8;
    return {
      ...state,
      nodes: state.nodes.map((n) => (idSet.has(n.id) ? { ...n, x: minX } : n)),
    };
  }

  if (mode === 'align-right') {
    const maxX = Math.round(Math.max(...selectedNodes.map((n) => n.x)) / 8) * 8;
    return {
      ...state,
      nodes: state.nodes.map((n) => (idSet.has(n.id) ? { ...n, x: maxX } : n)),
    };
  }

  if (mode === 'align-x') {
    const avgX =
      Math.round(
        selectedNodes.reduce((sum, n) => sum + n.x, 0) /
          selectedNodes.length /
          8
      ) * 8;
    return {
      ...state,
      nodes: state.nodes.map((n) => (idSet.has(n.id) ? { ...n, x: avgX } : n)),
    };
  }

  if (mode === 'align-top') {
    const minY = Math.round(Math.min(...selectedNodes.map((n) => n.y)) / 8) * 8;
    return {
      ...state,
      nodes: state.nodes.map((n) => (idSet.has(n.id) ? { ...n, y: minY } : n)),
    };
  }

  if (mode === 'align-bottom') {
    const maxY = Math.round(Math.max(...selectedNodes.map((n) => n.y)) / 8) * 8;
    return {
      ...state,
      nodes: state.nodes.map((n) => (idSet.has(n.id) ? { ...n, y: maxY } : n)),
    };
  }

  if (mode === 'align-y') {
    const avgY =
      Math.round(
        selectedNodes.reduce((sum, n) => sum + n.y, 0) /
          selectedNodes.length /
          8
      ) * 8;
    return {
      ...state,
      nodes: state.nodes.map((n) => (idSet.has(n.id) ? { ...n, y: avgY } : n)),
    };
  }

  // Distribute evenly along explicit or dominant span axis
  const minX = Math.min(...selectedNodes.map((n) => n.x));
  const maxX = Math.max(...selectedNodes.map((n) => n.x));
  const minY = Math.min(...selectedNodes.map((n) => n.y));
  const maxY = Math.max(...selectedNodes.map((n) => n.y));
  const distributeHorizontally =
    mode === 'distribute-h'
      ? true
      : mode === 'distribute-v'
        ? false
        : maxX - minX > maxY - minY;

  const sorted = [...selectedNodes].sort((a, b) =>
    distributeHorizontally ? a.x - b.x : a.y - b.y
  );
  const count = sorted.length;
  const startVal = distributeHorizontally ? sorted[0].x : sorted[0].y;
  const endVal = distributeHorizontally
    ? sorted[count - 1].x
    : sorted[count - 1].y;
  const minStep = distributeHorizontally ? 176 : 96;
  const step = Math.max(
    minStep,
    Math.round((endVal - startVal) / Math.max(1, count - 1))
  );

  const posMap = new Map<string, number>();
  sorted.forEach((n, idx) => {
    posMap.set(n.id, Math.round((startVal + idx * step) / 8) * 8);
  });

  return {
    ...state,
    nodes: state.nodes.map((n) => {
      const targetCoord = posMap.get(n.id);
      if (targetCoord === undefined) return n;
      return distributeHorizontally
        ? { ...n, x: targetCoord }
        : { ...n, y: targetCoord };
    }),
  };
}

function buildSvgDataUrl(svgString: string): string {
  try {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgString)}`;
  } catch {
    // Strip unpaired UTF-16 surrogates so encodeURIComponent never throws
    const sanitized = svgString.replace(
      /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:[^\uD800-\uDBFF]|^)[\uDC00-\uDFFF]/g,
      (m) => (m.length === 2 ? m[0] : '')
    );
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sanitized)}`;
  }
}

/**
 * Renders a FlowchartState into a standalone SVG and high-DPI PNG Data URL / Blob for clipboard or download.
 */
export async function renderFlowchartToPngData(
  state: FlowchartState,
  scale = 2
): Promise<{ blob: Blob | null; dataUrl: string; svgString: string }> {
  const svgString = generateStandaloneSVG(state);
  const getSvgDataUrl = () => buildSvgDataUrl(svgString);

  const widthMatch = svgString.match(/width="(\d+)"/);
  const heightMatch = svgString.match(/height="(\d+)"/);
  const width = widthMatch ? Number(widthMatch[1]) : 640;
  const height = heightMatch ? Number(heightMatch[1]) : 420;

  if (
    typeof document === 'undefined' ||
    (typeof navigator !== 'undefined' &&
      /jsdom/i.test(navigator.userAgent || ''))
  ) {
    const fallbackBlob =
      typeof Blob !== 'undefined'
        ? new Blob([svgString], { type: 'image/png' })
        : null;
    return { blob: fallbackBlob, dataUrl: getSvgDataUrl(), svgString };
  }

  return new Promise((resolve) => {
    let settled = false;
    let blobObjectUrl: string | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const cleanupObjectUrl = () => {
      if (blobObjectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        try {
          URL.revokeObjectURL(blobObjectUrl);
        } catch {
          // ignore
        }
        blobObjectUrl = null;
      }
    };

    const finish = (blob: Blob | null, dataUrl: string) => {
      if (settled) return;
      settled = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      cleanupObjectUrl();
      resolve({ blob, dataUrl, svgString });
    };

    // Safety timeout for non-headless environments where Image.onload or canvas.toBlob stalls
    timer = setTimeout(() => {
      finish(null, '');
    }, 5000);

    try {
      const safeScale = Math.max(
        0.1,
        Math.min(
          scale,
          8192 / Math.max(1, width),
          8192 / Math.max(1, height)
        )
      );
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * safeScale));
      canvas.height = Math.max(1, Math.round(height * safeScale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        finish(null, '');
        return;
      }

      const img = new Image();
      let triedDataUrlFallback = false;

      img.onload = () => {
        try {
          ctx.scale(safeScale, safeScale);
          ctx.fillStyle = '#020617';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const pngDataUrl = canvas.toDataURL('image/png');
          if (typeof canvas.toBlob === 'function') {
            canvas.toBlob((b) => {
              finish(b || null, pngDataUrl);
            }, 'image/png');
          } else {
            finish(null, pngDataUrl);
          }
        } catch {
          finish(null, '');
        }
      };

      img.onerror = () => {
        if (!triedDataUrlFallback && blobObjectUrl) {
          triedDataUrlFallback = true;
          cleanupObjectUrl();
          img.src = getSvgDataUrl();
          return;
        }
        finish(null, '');
      };

      if (
        typeof URL !== 'undefined' &&
        typeof URL.createObjectURL === 'function' &&
        typeof Blob !== 'undefined'
      ) {
        blobObjectUrl = URL.createObjectURL(
          new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' })
        );
        img.src = blobObjectUrl;
      } else {
        triedDataUrlFallback = true;
        img.src = getSvgDataUrl();
      }
    } catch {
      finish(null, '');
    }
  });
}

const MAX_MERMAID_PREVIEW_CACHE_ENTRIES = 32;
const mermaidPreviewCache = new Map<
  string,
  { laidOut: FlowchartState | null; svgMarkup: string | null }
>();

/**
 * Memoized helper that parses Mermaid source code, computes the Sugiyama/Kahn
 * DAG layout (unless explicit @sideflow-layout coordinates are embedded), and generates the standalone SVG preview string.
 */
export function renderCachedMermaidPreview(rawCode: string): {
  laidOut: FlowchartState | null;
  svgMarkup: string | null;
} {
  const key = (rawCode || '').trim();
  if (!key) {
    return { laidOut: null, svgMarkup: null };
  }
  const cached = mermaidPreviewCache.get(key);
  if (cached) {
    return cached;
  }
  const parsed = parseMermaidCode(rawCode);
  const laidOut: FlowchartState | null = parsed
    ? hasSideflowLayoutMetadata(rawCode)
      ? parsed
      : { ...parsed, nodes: computeDagLayout(parsed) }
    : null;
  const svgMarkup = laidOut
    ? generateStandaloneSVG(laidOut).replace(/^<\?xml[^>]*>\s*/i, '')
    : null;
  const result = { laidOut, svgMarkup };
  if (mermaidPreviewCache.size >= MAX_MERMAID_PREVIEW_CACHE_ENTRIES) {
    const oldestKey = mermaidPreviewCache.keys().next().value;
    if (oldestKey !== undefined) mermaidPreviewCache.delete(oldestKey);
  }
  mermaidPreviewCache.set(key, result);
  return result;
}

/**
 * Splits a Decision node into symmetric 'Yes' (emerald) and 'No' (rose) branches in 1 click.
 */
export function branchDecisionYesNo(
  state: FlowchartState,
  decisionNodeId: string,
  yesNodeId: string,
  noNodeId: string
): { state: FlowchartState; yesId: string; noId: string } | null {
  const source = state.nodes.find((n) => n.id === decisionNodeId);
  if (!source) return null;

  const dir = state.direction || 'TD';
  const isHorizontal = dir === 'LR' || dir === 'RL';
  const sign = dir === 'BT' || dir === 'RL' ? -1 : 1;

  const yesX = isHorizontal
    ? Math.max(16, Math.round((source.x + sign * 200) / 8) * 8)
    : Math.max(16, Math.round((source.x - 104) / 8) * 8);
  const yesY = isHorizontal
    ? Math.max(16, Math.round((source.y - 64) / 8) * 8)
    : Math.max(16, Math.round((source.y + sign * 112) / 8) * 8);

  const noX = isHorizontal
    ? Math.max(16, Math.round((source.x + sign * 200) / 8) * 8)
    : Math.max(16, Math.round((source.x + 104) / 8) * 8);
  const noY = isHorizontal
    ? Math.max(16, Math.round((source.y + 64) / 8) * 8)
    : Math.max(16, Math.round((source.y + sign * 112) / 8) * 8);

  const yesNode: FlowNode = {
    id: yesNodeId,
    type: 'process',
    text: 'Yes Path',
    x: yesX,
    y: yesY,
    color: 'emerald',
  };

  const noNode: FlowNode = {
    id: noNodeId,
    type: 'process',
    text: 'No Path',
    x: noX,
    y: noY,
    color: 'rose',
  };

  const updatedNodes = state.nodes
    .map((n) => (n.id === decisionNodeId ? { ...n, type: 'decision' as const } : n))
    .concat([yesNode, noNode]);

  const updatedEdges: FlowEdge[] = [
    ...state.edges,
    { from: decisionNodeId, to: yesNodeId, label: 'Yes' },
    { from: decisionNodeId, to: noNodeId, label: 'No', style: 'dotted' },
  ];

  const updatedSubgraphs = state.subgraphs?.map((sg) =>
    sg.nodeIds.includes(decisionNodeId)
      ? { ...sg, nodeIds: [...sg.nodeIds, yesNodeId, noNodeId] }
      : sg
  );

  return {
    yesId: yesNodeId,
    noId: noNodeId,
    state: {
      ...state,
      nodes: updatedNodes,
      edges: updatedEdges,
      ...(updatedSubgraphs ? { subgraphs: updatedSubgraphs } : {}),
    },
  };
}

/**
 * Neatly compacts and grid-aligns all member nodes inside a Subgraph container.
 */
export function autoFitSubgraphNodes(
  state: FlowchartState,
  subgraphId: string
): FlowchartState {
  const sg = (state.subgraphs || []).find((s) => s.id === subgraphId);
  if (!sg || sg.nodeIds.length === 0) return state;

  const memberSet = new Set(sg.nodeIds);
  const members = state.nodes.filter((n) => memberSet.has(n.id));
  if (members.length === 0) return state;

  const anchorX = Math.max(24, Math.round(Math.min(...members.map((n) => n.x)) / 8) * 8);
  const anchorY = Math.max(40, Math.round(Math.min(...members.map((n) => n.y)) / 8) * 8);
  const isHorizontal = state.direction === 'LR' || state.direction === 'RL';

  const sorted = [...members].sort((a, b) =>
    isHorizontal ? a.x - b.x || a.y - b.y : a.y - b.y || a.x - b.x
  );

  const posById = new Map<string, { x: number; y: number }>();
  sorted.forEach((node, idx) => {
    if (isHorizontal) {
      posById.set(node.id, {
        x: anchorX + idx * 176,
        y: anchorY,
      });
    } else {
      posById.set(node.id, {
        x: anchorX,
        y: anchorY + idx * 88,
      });
    }
  });

  return {
    ...state,
    subgraphs: (state.subgraphs || []).map((s) =>
      s.id === subgraphId ? { ...s, collapsed: false } : s
    ),
    nodes: state.nodes.map((n) => {
      const nextPos = posById.get(n.id);
      return nextPos ? { ...n, x: nextPos.x, y: nextPos.y } : n;
    }),
  };
}

export interface FlowchartHealthIssue {
  id: string;
  nodeId: string;
  kind: 'orphan' | 'dead-end' | 'unbranched-decision' | 'cycle';
  title: string;
  suggestion: string;
}

export interface FlowchartHealthReport {
  issues: FlowchartHealthIssue[];
  orphanNodeIds: string[];
  deadEndNodeIds: string[];
  unbranchedDecisionIds: string[];
  cycleNodeIds: string[];
}

/**
 * Analyzes a FlowchartState for structural issues: orphan nodes, dead-end steps,
 * unbranched Decision diamonds (<2 outgoing edges), and directed cycles.
 */
export function analyzeFlowchartHealth(
  state: FlowchartState
): FlowchartHealthReport {
  const issues: FlowchartHealthIssue[] = [];
  const orphanNodeIds: string[] = [];
  const deadEndNodeIds: string[] = [];
  const unbranchedDecisionIds: string[] = [];
  const cycleNodeIds: string[] = [];

  if (state.nodes.length === 0) {
    return {
      issues,
      orphanNodeIds,
      deadEndNodeIds,
      unbranchedDecisionIds,
      cycleNodeIds,
    };
  }

  const nodeIds = new Set(state.nodes.map((n) => n.id));
  const incomingCount = new Map<string, number>();
  const outgoingCount = new Map<string, number>();
  const adj = new Map<string, string[]>();

  state.nodes.forEach((n) => {
    incomingCount.set(n.id, 0);
    outgoingCount.set(n.id, 0);
    adj.set(n.id, []);
  });

  state.edges.forEach((e) => {
    if (!nodeIds.has(e.from) || !nodeIds.has(e.to)) return;
    outgoingCount.set(e.from, (outgoingCount.get(e.from) || 0) + 1);
    incomingCount.set(e.to, (incomingCount.get(e.to) || 0) + 1);
    adj.get(e.from)?.push(e.to);
  });

  for (const node of state.nodes) {
    if (node.type === 'note') continue;
    const inDeg = incomingCount.get(node.id) || 0;
    const outDeg = outgoingCount.get(node.id) || 0;

    if (state.nodes.length > 1 && inDeg === 0 && outDeg === 0) {
      orphanNodeIds.push(node.id);
      issues.push({
        id: `orphan-${node.id}`,
        nodeId: node.id,
        kind: 'orphan',
        title: `Orphan Node: "${node.text}"`,
        suggestion: 'Connect this node to the flow or remove it.',
      });
      continue;
    }

    if (node.type === 'decision' && outDeg < 2) {
      unbranchedDecisionIds.push(node.id);
      issues.push({
        id: `decision-${node.id}`,
        nodeId: node.id,
        kind: 'unbranched-decision',
        title: `Decision "${node.text}" has ${outDeg} branch${outDeg === 1 ? '' : 'es'}`,
        suggestion: 'Split into Yes / No branches for complete conditional coverage.',
      });
      continue;
    }

    if (
      state.nodes.length > 2 &&
      inDeg > 0 &&
      outDeg === 0 &&
      node.type !== 'start' &&
      node.type !== 'database'
    ) {
      deadEndNodeIds.push(node.id);
      issues.push({
        id: `deadend-${node.id}`,
        nodeId: node.id,
        kind: 'dead-end',
        title: `Non-Terminal End Step: "${node.text}"`,
        suggestion: 'Connect to a Terminal node or mark as Terminal shape.',
      });
    }
  }

  // Detect directed cycles via 3-color DFS
  const visitState = new Map<string, 0 | 1 | 2>();
  const inCycleSet = new Set<string>();

  const dfs = (u: string, stack: string[]) => {
    visitState.set(u, 1);
    stack.push(u);
    for (const v of adj.get(u) || []) {
      const st = visitState.get(v) || 0;
      if (st === 1) {
        const cycleStartIdx = stack.indexOf(v);
        if (cycleStartIdx !== -1) {
          for (let i = cycleStartIdx; i < stack.length; i++) {
            inCycleSet.add(stack[i]);
          }
        }
      } else if (st === 0) {
        dfs(v, stack);
      }
    }
    stack.pop();
    visitState.set(u, 2);
  };

  for (const n of state.nodes) {
    if ((visitState.get(n.id) || 0) === 0) {
      dfs(n.id, []);
    }
  }

  inCycleSet.forEach((cid) => {
    cycleNodeIds.push(cid);
    const node = state.nodes.find((n) => n.id === cid);
    if (node) {
      issues.push({
        id: `cycle-${cid}`,
        nodeId: cid,
        kind: 'cycle',
        title: `Loop Detected at "${node.text}"`,
        suggestion: 'Verify loop exit condition prevents infinite recursion.',
      });
    }
  });

  return {
    issues,
    orphanNodeIds,
    deadEndNodeIds,
    unbranchedDecisionIds,
    cycleNodeIds,
  };
}

/**
 * Computes the complete upstream + downstream dependency chain for a given node.
 */
export function computeConnectedPath(
  state: FlowchartState,
  rootNodeId: string
): {
  upstreamNodeIds: string[];
  downstreamNodeIds: string[];
  highlightedNodeIds: string[];
  highlightedEdgeIndices: number[];
} {
  const upstream = new Set<string>();
  const downstream = new Set<string>();

  // Forward BFS (downstream)
  const fwdQueue = [rootNodeId];
  while (fwdQueue.length > 0) {
    const curr = fwdQueue.shift()!;
    state.edges.forEach((e) => {
      if (e.from === curr && !downstream.has(e.to) && e.to !== rootNodeId) {
        downstream.add(e.to);
        fwdQueue.push(e.to);
      }
    });
  }

  // Backward BFS (upstream)
  const bwdQueue = [rootNodeId];
  while (bwdQueue.length > 0) {
    const curr = bwdQueue.shift()!;
    state.edges.forEach((e) => {
      if (e.to === curr && !upstream.has(e.from) && e.from !== rootNodeId) {
        upstream.add(e.from);
        bwdQueue.push(e.from);
      }
    });
  }

  const allHighlighted = new Set<string>([
    rootNodeId,
    ...Array.from(upstream),
    ...Array.from(downstream),
  ]);

  const highlightedEdgeIndices: number[] = [];
  state.edges.forEach((e, idx) => {
    if (allHighlighted.has(e.from) && allHighlighted.has(e.to)) {
      highlightedEdgeIndices.push(idx);
    }
  });

  return {
    upstreamNodeIds: Array.from(upstream),
    downstreamNodeIds: Array.from(downstream),
    highlightedNodeIds: Array.from(allHighlighted),
    highlightedEdgeIndices,
  };
}

/**
 * Converts a Markdown note's bullet list, numbered steps, or task checklist
 * directly into a laid-out FlowchartState.
 */
export function convertMarkdownListToFlowchart(
  markdown: string,
  fallbackTitle?: string
): FlowchartState | null {
  const rawLines = (markdown || '')
    .replace(/```[\s\S]*?```/g, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const listStepLines: { text: string; checked?: boolean }[] = [];
  for (const line of rawLines) {
    const taskMatch = line.match(/^[-*+]\s+\[([ xX])\]\s+(.+)$/);
    if (taskMatch) {
      listStepLines.push({
        text: taskMatch[2].replace(/[*_`~]/g, '').trim(),
        checked: taskMatch[1].toLowerCase() === 'x',
      });
      continue;
    }
    const bulletMatch = line.match(/^(?:[-*+]|\d+[.)])\s+(.+)$/);
    if (bulletMatch) {
      listStepLines.push({
        text: bulletMatch[1].replace(/[*_`~]/g, '').trim(),
      });
    }
  }

  const effectiveSteps: { text: string; checked?: boolean }[] =
    listStepLines.length > 0
      ? listStepLines
      : rawLines
          .filter((l) => !/^#{1,6}\s*$/.test(l))
          .slice(0, 12)
          .map((l) => ({
            text: l.replace(/^#{1,6}\s+/, '').replace(/[*_`~]/g, '').trim(),
          }))
          .filter((item) => item.text.length > 0);

  if (effectiveSteps.length === 0 && fallbackTitle?.trim()) {
    effectiveSteps.push({ text: fallbackTitle.trim() });
  }

  if (effectiveSteps.length === 0) return null;

  const nodes: FlowNode[] = effectiveSteps.map((step, idx) => {
    const cleanText = step.text.slice(0, 48);
    const isQuestion = cleanText.endsWith('?');
    const isStartOrEnd =
      idx === 0 && /^(start|begin|launch|open|init)/i.test(cleanText);
    const type: FlowNodeType = isQuestion
      ? 'decision'
      : isStartOrEnd
        ? 'start'
        : 'process';
    const color: AccentColor | undefined =
      step.checked === true
        ? 'emerald'
        : isQuestion
          ? 'amber'
          : idx === 0
            ? 'indigo'
            : undefined;
    return {
      id: `n${idx + 1}`,
      type,
      text: cleanText,
      x: 80,
      y: 40 + idx * 96,
      ...(color ? { color } : {}),
    };
  });

  const edges: FlowEdge[] = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    edges.push({
      from: nodes[i].id,
      to: nodes[i + 1].id,
      ...(nodes[i].type === 'decision' ? { label: 'Next' } : {}),
    });
  }

  const state: FlowchartState = {
    nodes,
    edges,
    direction: 'TD',
    diagramType: 'flowchart',
  };

  return {
    ...state,
    nodes: computeDagLayout(state),
  };
}





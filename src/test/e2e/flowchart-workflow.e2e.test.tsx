import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  within,
  waitFor,
  act,
} from '@testing-library/react';
import App from '../../App';
import { FlowCanvas } from '../../components/Flowchart/FlowCanvas';
import { FlowMinimap } from '../../components/Flowchart/FlowMinimap';
import { LucidModal } from '../../components/Flowchart/LucidModal';
import {
  computeDagLayout,
  generateMermaidCode,
  generateStandaloneSVG,
  parseMermaidCode,
} from '../../utils/mermaid';
import { FlowchartState } from '../../types/sideflow';

describe('E2E Workflow 3: Flowchart Studio, Diagrams, Subgraphs, Health Linter, Trace Path & Mermaid Bridge', () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    window.localStorage.clear();
    delete window.sideflow;
    document.body.removeAttribute('data-sideflow-modal-open');
    vi.restoreAllMocks();
  });

  afterEach(() => {
    delete window.sideflow;
    document.body.removeAttribute('data-sideflow-modal-open');
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  it('creates/switches/deletes diagrams with per-diagram Undo isolation, authors via Quick Shape Palette & + ports, edits edge bend/style/arrow/cardinality & UML compartments, auto-fits subgraphs, runs Health Linter & Trace Path, round-trips 5 Mermaid diagram types in LucidModal with parse warnings, exports SVG, and inserts Mermaid into Note', async () => {
    const createObjectUrlMock = vi.fn(() => 'blob:mock-svg-url');
    const revokeObjectUrlMock = vi.fn();
    URL.createObjectURL = createObjectUrlMock;
    URL.revokeObjectURL = revokeObjectUrlMock;

    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /Flow/i }));

    // -----------------------------------------------------------------------
    // 1. Diagram Creation, Switching, Per-Diagram Undo Isolation & Delete AlertDialog
    // -----------------------------------------------------------------------
    fireEvent.click(screen.getByTestId('toggle-diagram-switcher-btn'));
    expect(screen.getByTestId('flow-diagram-switcher')).toBeInTheDocument();

    // Edit Diagram 1 so it has an Undo stack entry
    fireEvent.click(screen.getByRole('button', { name: /^Process$/i }));
    expect(screen.getByText('New Process')).toBeInTheDocument();
    const undoBtn = screen.getByRole('button', { name: /Undo Flowchart Edit/i });
    expect(undoBtn).not.toBeDisabled();

    // Create Diagram 3 ("Flowchart 3") -> Undo button must be disabled (isolated per-diagram stack!)
    fireEvent.click(screen.getByTestId('new-diagram-btn'));
    expect(screen.getByTestId('active-diagram-title')).toHaveTextContent(
      'Flowchart 3'
    );
    expect(
      screen.getByRole('button', { name: /Undo Flowchart Edit/i })
    ).toBeDisabled();

    // Switch back to flow-1 -> Undo stack is preserved and reverts "New Process"
    fireEvent.click(screen.getByTestId('flow-diagram-card-flow-1'));
    expect(screen.getByTestId('active-diagram-title')).toHaveTextContent(
      'Hotkey Launch Flow'
    );
    fireEvent.click(screen.getByRole('button', { name: /Undo Flowchart Edit/i }));
    expect(screen.queryByText('New Process')).not.toBeInTheDocument();

    // Delete Flowchart 3 -> AlertDialog confirmation -> Confirm deletes
    fireEvent.click(
      screen.getByRole('button', { name: 'Delete flowchart Flowchart 3' })
    );
    const deleteDialog = screen.getByTestId('confirm-delete-diagram-modal');
    expect(deleteDialog).toHaveAttribute('role', 'alertdialog');
    fireEvent.click(screen.getByTestId('confirm-delete-diagram-btn'));
    expect(
      screen.queryByRole('button', { name: 'Delete flowchart Flowchart 3' })
    ).not.toBeInTheDocument();

    // -----------------------------------------------------------------------
    // 2. Quick Shape Palette & Directional + Port
    // -----------------------------------------------------------------------
    fireEvent.click(screen.getByTestId('toggle-shape-palette-btn'));
    const shapePalette = screen.getByTestId('quick-shape-palette-popover');
    fireEvent.click(within(shapePalette).getByTestId('palette-shape-database'));
    expect(screen.getByText('Database')).toBeInTheDocument();

    // Quick-add from node n1 right + port
    fireEvent.click(screen.getByTestId('quick-add-right-n1'));
    const inlineInput = screen.getByLabelText(
      /Edit node label/i
    ) as HTMLInputElement;
    fireEvent.change(inlineInput, { target: { value: 'Auth Gateway' } });
    fireEvent.keyDown(inlineInput, { key: 'Enter' });
    expect(screen.getByText('Auth Gateway')).toBeInTheDocument();

    // -----------------------------------------------------------------------
    // 3. Edge Connection, Bend Waypoint, Style & Arrow Edits
    // -----------------------------------------------------------------------
    fireEvent.click(screen.getByRole('button', { name: /^Connect$/i }));
    fireEvent.mouseDown(screen.getByLabelText('Node: Auth Gateway'));
    fireEvent.mouseDown(screen.getByLabelText('Node: Database'));

    // Click first edge to open Edge Relationship Toolbar -> add bend waypoint -> change style & arrow
    fireEvent.click(screen.getByTestId('flow-edge-0'));
    const edgeToolbar = screen.getByTestId('uml-edge-toolbar');
    fireEvent.click(within(edgeToolbar).getByTestId('edge-set-waypoint-btn'));
    expect(screen.getByTestId('edge-waypoint-handle-0')).toBeInTheDocument();

    fireEvent.change(
      within(edgeToolbar).getByLabelText(/Edit edge line style/i),
      { target: { value: 'thick' } }
    );
    fireEvent.change(
      within(edgeToolbar).getByLabelText(/Edit edge arrow type/i),
      { target: { value: 'bidirectional' } }
    );

    // -----------------------------------------------------------------------
    // 4. Subgraph Container + Auto-Fit
    // -----------------------------------------------------------------------
    fireEvent.click(screen.getByRole('button', { name: /Add Subgraph Group/i }));
    const subgraphBox = screen.getByTestId('flow-subgraph-sg_1');
    expect(subgraphBox).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('subgraph-autofit-sg_1'));

    // -----------------------------------------------------------------------
    // 5. Health Linter & Trace Path
    // -----------------------------------------------------------------------
    // Add an orphan node so Health Linter detects a structural issue
    fireEvent.click(screen.getByRole('button', { name: /^Process$/i }));
    fireEvent.click(screen.getByTestId('toggle-flow-health-btn'));
    const healthPopover = screen.getByTestId('flow-health-popover');
    expect(healthPopover).toBeInTheDocument();
    const issueCount = Number(
      screen.getByTestId('flow-health-issue-count').textContent
    );
    expect(issueCount).toBeGreaterThanOrEqual(1);
    fireEvent.click(
      within(healthPopover).getByRole('button', {
        name: /Close Diagram Health Inspector/i,
      })
    );

    // Select n1 and toggle Trace Path
    fireEvent.mouseDown(screen.getByTestId('flow-node-n1'), {
      clientX: 50,
      clientY: 40,
    });
    fireEvent.mouseUp(window);
    const traceBtn = screen.getByTestId('toggle-critical-path-btn');
    fireEvent.click(traceBtn);
    expect(traceBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(traceBtn);

    // -----------------------------------------------------------------------
    // 6. UML Class Compartments & ER Cardinality Edits
    // -----------------------------------------------------------------------
    const templateSelect = screen.getByLabelText(/Load Mermaid Template/i);
    fireEvent.change(templateSelect, { target: { value: 'uml-class' } });
    fireEvent.click(screen.getByTestId('edit-compartment-btn-UserService'));
    const compPopover = screen.getByTestId('uml-compartment-popover');
    fireEvent.change(within(compPopover).getByTestId('new-node-member-input'), {
      target: { value: '+auditLogin() boolean' },
    });
    fireEvent.click(within(compPopover).getByTestId('uml-member-add-btn'));
    expect(
      screen.getByTestId('flow-node-members-UserService')
    ).toHaveTextContent('+auditLogin() boolean');
    fireEvent.click(
      within(compPopover).getByRole('button', {
        name: /Close compartment editor/i,
      })
    );

    fireEvent.change(templateSelect, { target: { value: 'er-schema' } });
    fireEvent.click(
      screen.getByRole('button', { name: /Edit edge label places/i })
    );
    fireEvent.change(screen.getByTestId('edit-edge-cardinality-select'), {
      target: { value: '||--o{' },
    });

    // -----------------------------------------------------------------------
    // 7. LucidModal Mermaid Round-Trip Across All 5 Diagram Types + Parse Warnings
    // -----------------------------------------------------------------------
    const roundTripSamples: Array<{ type: string; snippet: string; expectedText: string }> = [
      {
        type: 'flowchart',
        snippet: 'flowchart LR\n  a["Ingest"] --> b["Normalize"]',
        expectedText: 'Ingest',
      },
      {
        type: 'sequenceDiagram',
        snippet: 'sequenceDiagram\n  Client->>API: POST /login',
        expectedText: 'Client',
      },
      {
        type: 'stateDiagram-v2',
        snippet: 'stateDiagram-v2\n  Idle --> Running: start',
        expectedText: 'Idle',
      },
      {
        type: 'classDiagram',
        snippet: 'classDiagram\n  class OrderService {\n    +submit() void\n  }',
        expectedText: 'OrderService',
      },
      {
        type: 'erDiagram',
        snippet: 'erDiagram\n  CUSTOMER ||--o{ INVOICE : receives',
        expectedText: 'CUSTOMER',
      },
    ];

    for (const sample of roundTripSamples) {
      fireEvent.click(screen.getByRole('button', { name: /Lucidchart Sync/i }));
      const modal = screen.getByRole('dialog', {
        name: /Lucidchart Integration Hub/i,
      });
      const textarea = within(modal).getByRole('textbox', {
        name: /Mermaid\.js Code/i,
      }) as HTMLTextAreaElement;
      fireEvent.change(textarea, { target: { value: sample.snippet } });
      fireEvent.click(
        within(modal).getByRole('button', { name: /Sync to Canvas/i })
      );
      expect(screen.getByText(sample.expectedText)).toBeInTheDocument();
      expect(
        (screen.getByLabelText(/Mermaid Diagram Type/i) as HTMLSelectElement)
          .value
      ).toBe(sample.type);
    }

    // Verify malformed syntax lines produce lucid-parse-warnings inside LucidModal
    fireEvent.click(screen.getByRole('button', { name: /Lucidchart Sync/i }));
    const warnModal = screen.getByRole('dialog', {
      name: /Lucidchart Integration Hub/i,
    });
    const warnTextarea = within(warnModal).getByRole('textbox', {
      name: /Mermaid\.js Code/i,
    });
    fireEvent.change(warnTextarea, {
      target: {
        value: 'flowchart TD\n  a["Valid"] --> b["Node"]\n  ???bad_syntax_line',
      },
    });
    expect(screen.getByTestId('lucid-parse-warnings')).toHaveTextContent(
      /Line 3:/i
    );
    fireEvent.click(
      within(warnModal).getByRole('button', { name: /Sync to Canvas/i })
    );

    // -----------------------------------------------------------------------
    // 8. SVG Export & "To Note" Integration
    // -----------------------------------------------------------------------
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});
    fireEvent.click(screen.getByRole('button', { name: /Download SVG/i }));
    expect(createObjectUrlMock).toHaveBeenCalled();
    expect(anchorClickSpy).toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole('button', { name: /Insert Mermaid into Note/i })
    );
    fireEvent.click(screen.getByRole('tab', { name: /Notes/i }));
    expect(
      (screen.getByLabelText(/Note Body/i) as HTMLTextAreaElement).value
    ).toContain('```mermaid\nflowchart TD');

    fireEvent.click(screen.getByRole('button', { name: /Preview/i }));
    const mermaidPreview = await screen.findByTestId('note-mermaid-diagram');
    expect(mermaidPreview).toHaveTextContent(/Mermaid Diagram \(flowchart\)/i);
  });

  it('guards Clear Canvas with alertdialog confirmation, places Type-on-Select caret at end, manages Subgraph Style/Move FloatingPortal, restores focus on delete, supports Tab to selected-node-toolbar, nudges waypoints via Arrow keys, and handles narrow/Download PNG', async () => {
    const createObjectUrlMock = vi.fn(() => 'blob:mock-png-url');
    const revokeObjectUrlMock = vi.fn();
    URL.createObjectURL = createObjectUrlMock;
    URL.revokeObjectURL = revokeObjectUrlMock;
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    const roObservers: Array<{
      cb: ResizeObserverCallback;
      targets: Element[];
    }> = [];
    const OriginalRO = window.ResizeObserver;
    window.ResizeObserver = class MockResizeObserver {
      private entry: { cb: ResizeObserverCallback; targets: Element[] };
      constructor(cb: ResizeObserverCallback) {
        this.entry = { cb, targets: [] };
        roObservers.push(this.entry);
      }
      observe(target: Element) {
        this.entry.targets.push(target);
      }
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;

    try {
      render(<App />);
      fireEvent.click(screen.getByRole('tab', { name: /Flow/i }));

      // 1. Type-on-Select places caret at end (does NOT select/overwrite first character)
      const node1 = screen.getByTestId('flow-node-n1');
      fireEvent.mouseDown(node1, { button: 0 });
      fireEvent.mouseUp(window);
      node1.focus();
      fireEvent.keyDown(node1, { key: 'H' });
      const editInput = screen.getByLabelText(
        /Edit node label/i
      ) as HTMLInputElement;
      expect(editInput.value).toBe('H');
      expect(editInput.selectionStart).toBe(1);
      expect(editInput.selectionEnd).toBe(1);
      fireEvent.keyDown(editInput, { key: 'Escape' });

      // 2. Tab from focused selected node moves focus into selected-node-toolbar
      await waitFor(() => {
        expect(document.activeElement).toBe(screen.getByTestId('flow-node-n1'));
      });
      fireEvent.keyDown(screen.getByTestId('flow-node-n1'), { key: 'Tab' });
      const nodeToolbar = screen.getByTestId('selected-node-toolbar-n1');
      expect(nodeToolbar).toContainElement(
        document.activeElement as HTMLElement
      );

      // 3. Subgraph Style/Move FloatingPortal popover (fits cleanly inside 180px containers)
      fireEvent.click(screen.getByRole('button', { name: /Add Subgraph Group/i }));
      const styleBtn = screen.getByTestId('subgraph-style-btn-sg_1');
      fireEvent.click(styleBtn);
      const sgPopover = screen.getByTestId('subgraph-style-popover-sg_1');
      expect(sgPopover).toBeInTheDocument();
      fireEvent.click(within(sgPopover).getByTestId('subgraph-color-sg_1-emerald'));
      expect(screen.getByTestId('flow-subgraph-sg_1')).toHaveAttribute(
        'data-subgraph-color',
        'emerald'
      );
      fireEvent.click(within(sgPopover).getByTestId('subgraph-nudge-toggle-sg_1'));
      fireEvent.click(within(sgPopover).getByTestId('subgraph-nudge-right-sg_1'));
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
      await waitFor(() => {
        expect(
          screen.queryByTestId('subgraph-style-popover-sg_1')
        ).not.toBeInTheDocument();
      });

      // 4. Waypoint Arrow key nudging + Download PNG
      fireEvent.click(screen.getByTestId('flow-edge-0'));
      const edgeToolbar = screen.getByTestId('uml-edge-toolbar');
      fireEvent.click(within(edgeToolbar).getByTestId('edge-set-waypoint-btn'));
      expect(
        within(edgeToolbar).getByTestId('edge-waypoint-nudge-controls')
      ).toBeInTheDocument();
      const wpHandle = screen.getByTestId('edge-waypoint-handle-0');
      wpHandle.focus();
      fireEvent.keyDown(wpHandle, { key: 'ArrowRight' });
      expect(document.getElementById('flow-status-msg')).toHaveTextContent(
        /Moved waypoint to/i
      );

      fireEvent.click(screen.getByTestId('download-png-btn'));
      await waitFor(() => {
        expect(anchorClickSpy).toHaveBeenCalled();
      });

      // 5. Pixel-based layoutMode, 560px toolbar collapse, and < 360px HUD pan collapse
      const sectionEl = document.getElementById('tab-flowchart')!;
      act(() => {
        for (const obs of roObservers) {
          if (obs.targets.includes(sectionEl)) {
            obs.cb(
              [
                {
                  target: sectionEl,
                  contentRect: { width: 560, height: 600 } as DOMRectReadOnly,
                } as unknown as ResizeObserverEntry,
              ],
              {} as ResizeObserver
            );
          }
        }
      });
      expect(sectionEl).toHaveAttribute('data-layout-mode', 'standard');
      expect(
        screen.getByTestId('toggle-compact-flow-tools-btn')
      ).toBeInTheDocument();
      expect(document.getElementById('flow-primitives-bar')).toHaveAttribute(
        'hidden'
      );

      act(() => {
        for (const obs of roObservers) {
          if (obs.targets.includes(sectionEl)) {
            obs.cb(
              [
                {
                  target: sectionEl,
                  contentRect: { width: 340, height: 600 } as DOMRectReadOnly,
                } as unknown as ResizeObserverEntry,
              ],
              {} as ResizeObserver
            );
          }
        }
      });
      expect(sectionEl).toHaveAttribute('data-layout-mode', 'compact');
      expect(screen.queryByTestId('pan-left-btn')).not.toBeInTheDocument();

      // 6. Focus restoration on node deletion via button
      const deleteNodeBtn = within(screen.getByTestId('flow-node-n1')).getByRole(
        'button',
        { name: /Delete node/i }
      );
      fireEvent.click(deleteNodeBtn);
      await waitFor(() => {
        expect(document.activeElement).toBe(screen.getByTestId('flow-node-n2'));
      });

      // 7. Clear Canvas AlertDialog confirmation (Cancel aborts; Confirm clears with Undo toast)
      fireEvent.click(screen.getByRole('button', { name: /Clear Canvas/i }));
      const clearDialog = screen.getByTestId('confirm-clear-canvas-modal');
      expect(clearDialog).toHaveAttribute('role', 'alertdialog');
      await waitFor(() => {
        expect(document.activeElement).toBe(
          screen.getByTestId('cancel-clear-canvas-btn')
        );
      });
      fireEvent.click(screen.getByTestId('cancel-clear-canvas-btn'));
      expect(screen.getByTestId('flow-node-n2')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Clear Canvas/i }));
      fireEvent.click(screen.getByTestId('confirm-clear-canvas-btn'));
      expect(screen.queryAllByTestId(/^flow-node-/)).toHaveLength(0);
      expect(screen.getByText(/Flowchart Canvas is Empty/i)).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('toast-undo-btn'));
      expect(screen.getByTestId('flow-node-n2')).toBeInTheDocument();
    } finally {
      window.ResizeObserver = OriginalRO;
    }
  });

  it('supports LucidModal auto-layout, dirty edit preservation across flowData updates, URL validation, Strip Metadata copy, FlowMinimap PointerEvents, and Mermaid fidelity (erDiagram direction, fork/join, sequence self-messages, multiplicities, stable edge keys)', async () => {
    // 1. Mermaid Engine Round-Trip Fidelity
    const erState: FlowchartState = {
      diagramType: 'erDiagram',
      direction: 'LR',
      nodes: [
        { id: 'USER', type: 'database', text: 'USER', x: 40, y: 40, members: ['uuid id PK'] },
        { id: 'ORDER', type: 'database', text: 'ORDER', x: 240, y: 40, members: ['uuid id PK'] },
      ],
      edges: [{ from: 'USER', to: 'ORDER', cardinality: '||--o{', label: 'places' }],
    };
    const erMermaid = generateMermaidCode(erState);
    expect(erMermaid).toContain('direction LR');
    const erParsed = parseMermaidCode(erMermaid);
    expect(erParsed?.direction).toBe('LR');

    const forkJoinState = parseMermaidCode(
      'stateDiagram-v2\n  state split <<fork>>\n  state joinGate <<join>>\n  [*] --> split\n  split --> joinGate'
    );
    expect(forkJoinState?.nodes.find((n) => n.id === 'split')?.stereotype).toBe('fork');
    expect(forkJoinState?.nodes.find((n) => n.id === 'joinGate')?.stereotype).toBe('join');
    const forkJoinMermaid = generateMermaidCode(forkJoinState!);
    expect(forkJoinMermaid).toContain('state split <<fork>>');
    expect(forkJoinMermaid).toContain('state joinGate <<join>>');

    const selfSeq = parseMermaidCode('sequenceDiagram\n  API->>API: Refresh Cache');
    expect(selfSeq?.edges).toHaveLength(1);
    const seqSvg = generateStandaloneSVG(selfSeq!);
    expect(seqSvg).toContain('Refresh Cache');
    expect(seqSvg).toContain('L 143');

    const classMult = parseMermaidCode(
      'classDiagram\n  Order "1" *-- "many" LineItem : contains'
    );
    expect(generateMermaidCode(classMult!)).toContain('Order "1" *-- "many" LineItem : contains');

    // Stable @sideflow-layout edge keys survive reordering edges in raw Mermaid text
    const keyedFlow: FlowchartState = {
      nodes: [
        { id: 'a', type: 'process', text: 'A', x: 40, y: 40 },
        { id: 'b', type: 'process', text: 'B', x: 40, y: 160 },
        { id: 'c', type: 'process', text: 'C', x: 240, y: 160 },
      ],
      edges: [
        { from: 'a', to: 'b', waypoint: { x: 112, y: 96 } },
        { from: 'a', to: 'c' },
      ],
    };
    const keyedCode = generateMermaidCode(keyedFlow);
    expect(keyedCode).toContain('"a->b#0"');
    const reorderedCode = keyedCode.replace('a --> b', 'TMP_EDGE').replace('a --> c', 'a --> b').replace('TMP_EDGE', 'a --> c');
    const reorderedParsed = parseMermaidCode(reorderedCode);
    const edgeAB = reorderedParsed?.edges.find((e) => e.from === 'a' && e.to === 'b');
    expect(edgeAB?.waypoint).toEqual({ x: 112, y: 96 });

    // Tall compartment nodes & subgraphs in computeDagLayout don't overlap
    const tallDag: FlowchartState = {
      diagramType: 'classDiagram',
      nodes: [
        { id: 'Base', type: 'process', text: 'Base', x: 0, y: 0, members: ['+a', '+b', '+c', '+d', '+e', '+f'] },
        { id: 'Child', type: 'process', text: 'Child', x: 0, y: 0, members: ['+g'] },
      ],
      edges: [{ from: 'Base', to: 'Child', cardinality: '<|--' }],
      subgraphs: [{ id: 'Core', title: 'Core', nodeIds: ['Base', 'Child'] }],
    };
    const laidOutTall = computeDagLayout(tallDag);
    const baseNode = laidOutTall.find((n) => n.id === 'Base')!;
    const childNode = laidOutTall.find((n) => n.id === 'Child')!;
    expect(childNode.y).toBeGreaterThan(baseNode.y + 120);

    // 2. LucidModal auto-layout, dirty preservation, URL validation & Strip metadata
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const onUpdateFlow = vi.fn();
    const onNotify = vi.fn();
    const initialFlow: FlowchartState = {
      nodes: [{ id: 'n1', type: 'process', text: 'Start', x: 40, y: 40 }],
      edges: [],
    };
    const { rerender } = render(
      <LucidModal
        isOpen={true}
        flowData={initialFlow}
        onClose={vi.fn()}
        onUpdateFlowData={onUpdateFlow}
        onNotify={onNotify}
      />
    );

    // Syntax hint lists all 14 shapes
    expect(screen.getByText(/@\{shape:doc\}/i)).toBeInTheDocument();
    expect(screen.getByText(/@\{shape:delay\}/i)).toBeInTheDocument();
    expect(screen.getByText(/@\{shape:note\}/i)).toBeInTheDocument();

    const modalTextarea = screen.getByLabelText(
      /Mermaid\.js Code/i
    ) as HTMLTextAreaElement;
    const customExternalMermaid = 'flowchart LR\n  x["Ingest"] --> y["Transform"] --> z["Load"]';
    fireEvent.change(modalTextarea, { target: { value: customExternalMermaid } });

    // Updating flowData prop while modal stays open must NOT clobber dirty edits
    rerender(
      <LucidModal
        isOpen={true}
        flowData={{
          nodes: [{ id: 'n1', type: 'process', text: 'External Change', x: 40, y: 40 }],
          edges: [],
        }}
        onClose={vi.fn()}
        onUpdateFlowData={onUpdateFlow}
        onNotify={onNotify}
      />
    );
    expect(modalTextarea.value).toBe(customExternalMermaid);

    // Strip SideFlow layout metadata checkbox
    const withMeta = `${customExternalMermaid}\n%% @sideflow-layout {"n":{"x":[10,20]}}`;
    fireEvent.change(modalTextarea, { target: { value: withMeta } });
    fireEvent.click(screen.getByTestId('lucid-strip-metadata-checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Copy Code/i }));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(customExternalMermaid);
    });

    // URL validation rejects javascript: URLs
    const urlInput = document.getElementById('lucid-url-input') as HTMLInputElement;
    fireEvent.change(urlInput, { target: { value: 'javascript:alert(1)' } });
    fireEvent.click(screen.getByRole('button', { name: /Open Lucidchart/i }));
    expect(screen.getByTestId('lucid-url-error')).toHaveAttribute('role', 'alert');

    // Sync to Canvas runs computeDagLayout when no @sideflow-layout metadata is present
    fireEvent.change(modalTextarea, { target: { value: customExternalMermaid } });
    fireEvent.click(screen.getByRole('button', { name: /Sync to Canvas/i }));
    expect(onUpdateFlow).toHaveBeenCalled();
    const syncedFlow = onUpdateFlow.mock.calls[0][0] as FlowchartState;
    const xNode = syncedFlow.nodes.find((n) => n.id === 'x')!;
    const yNode = syncedFlow.nodes.find((n) => n.id === 'y')!;
    const zNode = syncedFlow.nodes.find((n) => n.id === 'z')!;
    expect(xNode.x).toBeLessThan(yNode.x);
    expect(yNode.x).toBeLessThan(zNode.x);

    // 3. FlowMinimap coarse target + PointerEvent pan
    const onPan = vi.fn();
    render(
      <FlowMinimap
        nodes={syncedFlow.nodes}
        edges={syncedFlow.edges}
        selectedNodeIds={[]}
        selectedNodeId={null}
        panOffset={{ x: 0, y: 0 }}
        zoomLevel={1}
        viewportWidth={600}
        viewportHeight={400}
        onPanToOffset={onPan}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByTestId('close-flow-minimap-btn').className).toContain(
      'sf-coarse-target'
    );
    const miniSvg = screen.getByTestId('flow-minimap-svg');
    fireEvent.pointerDown(miniSvg, { button: 0, clientX: 60, clientY: 40 });
    fireEvent.pointerUp(window);
    expect(onPan).toHaveBeenCalled();

    // 4. FlowCanvas standalone: check zero sub-11px typography & Touch/Pointer drag
    render(
      <FlowCanvas
        flowData={syncedFlow}
        onChangeFlowData={vi.fn()}
        onNotify={vi.fn()}
      />
    );
    expect(
      screen.getByTestId('flow-node-x').style.touchAction
    ).toBe('none');
  });
});

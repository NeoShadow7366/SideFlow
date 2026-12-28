import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  within,
  waitFor,
} from '@testing-library/react';
import App from '../../App';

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
});

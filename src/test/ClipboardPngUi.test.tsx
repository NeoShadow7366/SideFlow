import { describe, expect, it, vi, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FlowCanvas } from '../components/Flowchart/FlowCanvas';
import { generateStandaloneSVG } from '../utils/mermaid';
import { FlowchartState } from '../types/sideflow';

const SAMPLE_FLOW: FlowchartState = {
  nodes: [
    { id: 'n1', type: 'start', text: 'Start', x: 40, y: 40 },
    { id: 'n2', type: 'process', text: 'Finish', x: 40, y: 140 },
  ],
  edges: [{ from: 'n1', to: 'n2' }],
};

describe('Flowchart Copy PNG UI & SVG sanitization', () => {
  afterEach(() => {
    delete window.sideflow;
    vi.restoreAllMocks();
  });

  it('strips XML 1.0 illegal control characters in generateStandaloneSVG labels', () => {
    const dirtyFlow: FlowchartState = {
      nodes: [
        {
          id: 'n1',
          type: 'process',
          text: 'Alpha\u0000\u0007\u000B\u001F & <Beta>',
          x: 40,
          y: 40,
        },
      ],
      edges: [],
    };
    const svg = generateStandaloneSVG(dirtyFlow);
    expect(svg).toContain('Alpha &amp; &lt;Beta&gt;');
    expect(svg).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/);
  });

  it('falls back to navigator.clipboard.write when window.sideflow.writeClipboardImage returns false or throws', async () => {
    const writeClipboardImage = vi
      .fn()
      .mockResolvedValueOnce(false)
      .mockRejectedValueOnce(new Error('IPC failure'));
    window.sideflow = {
      isElectron: true,
      writeClipboardImage,
    } as unknown as Window['sideflow'];

    const clipboardWriteMock = vi.fn().mockResolvedValue(undefined);
    class MockClipboardItem {
      items: Record<string, Blob>;
      constructor(items: Record<string, Blob>) {
        this.items = items;
      }
    }
    Object.defineProperty(window, 'ClipboardItem', {
      configurable: true,
      writable: true,
      value: MockClipboardItem,
    });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      writable: true,
      value: { write: clipboardWriteMock },
    });

    const onNotify = vi.fn();
    render(
      <FlowCanvas
        flowData={SAMPLE_FLOW}
        onChangeFlowData={vi.fn()}
        onNotify={onNotify}
      />
    );

    const copyBtn = screen.getByTestId('copy-png-btn');

    // 1. IPC returns false -> falls back to navigator.clipboard.write
    fireEvent.click(copyBtn);
    await waitFor(() => {
      expect(clipboardWriteMock).toHaveBeenCalledTimes(1);
    });
    expect(onNotify).toHaveBeenLastCalledWith(
      'Copied Flowchart PNG',
      'check',
      'High-DPI diagram copied to clipboard'
    );

    // 2. IPC rejects -> still falls back to navigator.clipboard.write
    fireEvent.click(copyBtn);
    await waitFor(() => {
      expect(clipboardWriteMock).toHaveBeenCalledTimes(2);
    });
    expect(onNotify).toHaveBeenLastCalledWith(
      'Copied Flowchart PNG',
      'check',
      'High-DPI diagram copied to clipboard'
    );
  });

  it('shows Binary Image Clipboard Unavailable warning and never falsely claims success when both IPC and Web Clipboard fail', async () => {
    const writeClipboardImage = vi.fn().mockResolvedValue(false);
    window.sideflow = {
      isElectron: true,
      writeClipboardImage,
    } as unknown as Window['sideflow'];

    const clipboardWriteMock = vi
      .fn()
      .mockRejectedValue(new Error('Clipboard blocked'));
    class MockClipboardItem {
      items: Record<string, Blob>;
      constructor(items: Record<string, Blob>) {
        this.items = items;
      }
    }
    Object.defineProperty(window, 'ClipboardItem', {
      configurable: true,
      writable: true,
      value: MockClipboardItem,
    });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      writable: true,
      value: { write: clipboardWriteMock },
    });

    const onNotify = vi.fn();
    render(
      <FlowCanvas
        flowData={SAMPLE_FLOW}
        onChangeFlowData={vi.fn()}
        onNotify={onNotify}
      />
    );

    fireEvent.click(screen.getByTestId('copy-png-btn'));

    await waitFor(() => {
      expect(onNotify).toHaveBeenCalledWith(
        'Binary Image Clipboard Unavailable',
        'zap',
        expect.stringMatching(/Use Download (?:PNG or Download )?SVG to save diagram file/),
        { variant: 'warning' }
      );
    });
    expect(onNotify).not.toHaveBeenCalledWith(
      'Copied Flowchart PNG',
      expect.anything(),
      expect.anything()
    );
  });
});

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
import * as localSttEngine from '../../utils/localSttEngine';

function setInlineCaretEnd(el: HTMLElement) {
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
}

describe('E2E Workflow 4: Notes, Jira ADF, Spellcheck Proofing & Voice STT', () => {
  const originalSpeechRecognition = (
    window as unknown as { SpeechRecognition?: unknown }
  ).SpeechRecognition;
  const originalWebkitSpeechRecognition = (
    window as unknown as { webkitSpeechRecognition?: unknown }
  ).webkitSpeechRecognition;
  const originalMediaDevicesDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'mediaDevices'
  );
  const originalAudioContext = window.AudioContext;
  const originalClipboardDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'clipboard'
  );

  beforeEach(async () => {
    window.localStorage.clear();
    delete window.sideflow;
    delete (window as unknown as { SpeechRecognition?: unknown })
      .SpeechRecognition;
    delete (window as unknown as { webkitSpeechRecognition?: unknown })
      .webkitSpeechRecognition;
    document.body.removeAttribute('data-sideflow-modal-open');
    await localSttEngine.disposeWhisperWorkerNow();
    localSttEngine.setWhisperWorkerFactoryForTests(null);
    localSttEngine.setWhisperProgressListener(null);
    vi.restoreAllMocks();
  });

  afterEach(async () => {
    delete window.sideflow;
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition =
      originalSpeechRecognition;
    (
      window as unknown as { webkitSpeechRecognition?: unknown }
    ).webkitSpeechRecognition = originalWebkitSpeechRecognition;
    if (originalMediaDevicesDescriptor) {
      Object.defineProperty(
        navigator,
        'mediaDevices',
        originalMediaDevicesDescriptor
      );
    } else {
      delete (navigator as unknown as { mediaDevices?: unknown }).mediaDevices;
    }
    window.AudioContext = originalAudioContext;
    if (originalClipboardDescriptor) {
      Object.defineProperty(navigator, 'clipboard', originalClipboardDescriptor);
    } else {
      delete (navigator as unknown as { clipboard?: unknown }).clipboard;
    }
    document.body.removeAttribute('data-sideflow-modal-open');
    await localSttEngine.disposeWhisperWorkerNow();
    localSttEngine.setWhisperWorkerFactoryForTests(null);
    localSttEngine.setWhisperProgressListener(null);
  });

  it('creates/renames/pins/tags/searches notes, runs Markdown Edit/Split/Preview + F7 Spellcheck Proofing/Context Menu/Fix All, edits Jira ADF with / Slash Menu & Raw JSON + Copy for Jira, captures Single-Mic & Dialogue Voice STT, shows Model Progress + Cancel and Strict Offline/Error Recovery, and deletes + restores note', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    const writeMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock, write: writeMock },
    });

    let capturedProgressCb:
      | ((info: { progress: number; status: string }) => void)
      | null = null;
    vi.spyOn(localSttEngine, 'setWhisperProgressListener').mockImplementation(
      (cb) => {
        capturedProgressCb = cb;
      }
    );
    const disposeSpy = vi
      .spyOn(localSttEngine, 'disposeWhisperWorkerNow')
      .mockResolvedValue(undefined);

    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /Notes/i }));

    // -----------------------------------------------------------------------
    // 1. Create / Rename / Pin / Tag / Search / Filter Notes
    // -----------------------------------------------------------------------
    fireEvent.click(screen.getByRole('button', { name: /New Note/i }));
    const titleInput = screen.getByLabelText(/Note Title/i) as HTMLInputElement;
    fireEvent.change(titleInput, { target: { value: 'Release Runbook' } });
    expect(titleInput.value).toBe('Release Runbook');

    fireEvent.click(screen.getByRole('button', { name: /Pin Note/i }));
    expect(
      screen.getByRole('button', { name: /Unpin Note/i })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Add Tag/i }));
    const tagInput = screen.getByLabelText(/New Note Tag/i);
    fireEvent.change(tagInput, { target: { value: 'ops' } });
    fireEvent.submit(tagInput.closest('form')!);
    expect(screen.getByTestId('note-tag-filter-ops')).toBeInTheDocument();

    const searchInput = screen.getByLabelText(/Search notes/i);
    fireEvent.change(searchInput, { target: { value: 'ops' } });
    expect(
      within(document.getElementById('notes-tabs-container')!).getAllByRole(
        'button'
      )
    ).toHaveLength(1);
    fireEvent.change(searchInput, { target: { value: '' } });

    // -----------------------------------------------------------------------
    // 2. Markdown Edit/Split/Preview + Spellcheck (F7) + Context Menu + Fix All
    // -----------------------------------------------------------------------
    const bodyInput = document.getElementById(
      'note-body-input'
    ) as HTMLTextAreaElement;
    fireEvent.change(bodyInput, {
      target: { value: 'We must seperate teh steps to recieve logs.' },
    });
    expect(screen.getByTestId('spellcheck-issue-count-badge')).toHaveTextContent(
      '3'
    );

    // Switch Split & Preview, then back to Edit
    fireEvent.click(screen.getByRole('button', { name: /^Split$/i }));
    expect(screen.getByTestId('note-markdown-preview')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Preview$/i }));
    expect(screen.queryByLabelText(/Note Body/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Edit$/i }));

    // Right-click context menu on "seperate" -> replace with "separate"
    const bodyAfter = document.getElementById(
      'note-body-input'
    ) as HTMLTextAreaElement;
    bodyAfter.focus();
    bodyAfter.setSelectionRange(10, 10);
    fireEvent.contextMenu(bodyAfter);
    const ctxMenu = screen.getByTestId('spellcheck-context-menu');
    fireEvent.click(
      within(ctxMenu).getByTestId('spellcheck-suggestion-separate')
    );
    expect(bodyAfter.value).toBe('We must separate teh steps to recieve logs.');

    // Press F7 to open Spellcheck Proofing Popover -> Fix All
    fireEvent.keyDown(bodyAfter, { key: 'F7' });
    const proofingPopover = await screen.findByTestId(
      'spellcheck-proofing-popover'
    );
    fireEvent.click(within(proofingPopover).getByTestId('proofing-fix-all-btn'));
    expect(bodyAfter.value).toBe('We must separate the steps to receive logs.');
    fireEvent.click(
      within(proofingPopover).getByTestId('close-proofing-popover-btn')
    );

    // -----------------------------------------------------------------------
    // 3. Convert to Jira ADF Visual Mode + / Slash Menu (Panel, Table, TaskList, Date, Status)
    // -----------------------------------------------------------------------
    fireEvent.click(screen.getByTestId('format-mode-adf'));
    expect(await screen.findByTestId('jira-adf-editor')).toBeInTheDocument();

    const triggerSlash = (cmdTestId: string) => {
      const blocks = document.querySelectorAll<HTMLElement>(
        '[contenteditable="true"]'
      );
      const targetBlock = blocks[0];
      fireEvent.focus(targetBlock);
      targetBlock.textContent = `${targetBlock.textContent || ''} /`;
      setInlineCaretEnd(targetBlock);
      fireEvent.input(targetBlock);
      const menu = screen.getByTestId('jira-slash-menu');
      fireEvent.click(within(menu).getByTestId(cmdTestId));
    };

    triggerSlash('slash-cmd-panel-info');
    expect(screen.getByTestId('adf-panel-info')).toBeInTheDocument();

    triggerSlash('slash-cmd-table');
    expect(screen.getByTestId('adf-table-block')).toBeInTheDocument();

    triggerSlash('slash-cmd-taskList');
    expect(screen.getByTestId('adf-task-list')).toBeInTheDocument();

    triggerSlash('slash-cmd-date');
    expect(screen.getByTestId('adf-date-chip')).toBeInTheDocument();

    triggerSlash('slash-cmd-status');
    expect(screen.getByTestId('adf-status-lozenge')).toBeInTheDocument();

    // -----------------------------------------------------------------------
    // 4. Raw ADF JSON Edit, Schema Validation & Copy for Jira
    // -----------------------------------------------------------------------
    const viewModeGroup = screen.getByRole('group', {
      name: 'Note Editor View Mode',
    });
    fireEvent.click(
      within(viewModeGroup).getByRole('button', { name: /ADF JSON/i })
    );
    const jsonTextarea = screen.getByTestId(
      'adf-json-textarea'
    ) as HTMLTextAreaElement;
    fireEvent.change(jsonTextarea, { target: { value: '{invalid json' } });
    expect(screen.getByTestId('adf-json-error-badge')).toBeInTheDocument();

    fireEvent.change(jsonTextarea, {
      target: {
        value: JSON.stringify(
          {
            version: 1,
            type: 'doc',
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: 'Validated ADF v1 paragraph' }],
              },
            ],
          },
          null,
          2
        ),
      },
    });
    expect(screen.getByTestId('adf-json-valid-badge')).toBeInTheDocument();
    fireEvent.click(
      within(viewModeGroup).getByRole('button', { name: /Visual/i })
    );

    fireEvent.click(screen.getByTestId('copy-for-jira-btn'));
    await waitFor(() => {
      expect(
        writeMock.mock.calls.length + writeTextMock.mock.calls.length
      ).toBeGreaterThanOrEqual(1);
    });

    // -----------------------------------------------------------------------
    // 5. Single-Mic WebAudio / Interim HUD Capture + Model Download Progressbar & Cancel
    // -----------------------------------------------------------------------
    let activeRecognition: {
      onresult: ((e: unknown) => void) | null;
      onend: (() => void) | null;
    } | null = null;
    class MockSpeechRec {
      lang = 'en-US';
      continuous = true;
      interimResults = true;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        activeRecognition = this;
      }
      stop() {
        this.onend?.();
      }
    }
    (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition =
      MockSpeechRec;

    fireEvent.click(
      screen.getByRole('button', { name: /Start voice dictation/i })
    );
    act(() => {
      activeRecognition?.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: false, 0: { transcript: 'interim single mic phrase' } },
        },
      });
      capturedProgressCb?.({
        progress: 60,
        status: 'Downloading Whisper...',
      });
    });

    expect(screen.getByTestId('note-live-interim-banner')).toHaveTextContent(
      'interim single mic phrase'
    );
    const pbContainer = screen.getByTestId('stt-model-progressbar-container');
    expect(
      within(pbContainer).getByRole('progressbar')
    ).toHaveAttribute('aria-valuenow', '60');

    fireEvent.click(screen.getByTestId('cancel-stt-download-btn'));
    expect(disposeSpy).toHaveBeenCalled();
    expect(
      screen.queryByTestId('stt-model-progressbar-container')
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('stt-download-status-live')).toHaveTextContent(
      /cancelled/i
    );

    act(() => {
      activeRecognition?.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: true, 0: { transcript: 'committed single mic line' } },
        },
      });
    });
    expect(screen.getByTestId('jira-adf-editor')).toHaveTextContent(
      'committed single mic line'
    );

    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: /Stop voice dictation/i })
      );
    });
    delete (window as unknown as { SpeechRecognition?: unknown })
      .SpeechRecognition;

    // -----------------------------------------------------------------------
    // 6. Dialogue Dual-Source Capture (You / External Lozenges) + Reconnect Source 2
    // -----------------------------------------------------------------------
    let nowMs = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => nowMs);

    const primaryTrack = { kind: 'audio', stop: vi.fn(), onended: null };
    const extAudioTrack = {
      kind: 'audio',
      stop: vi.fn(),
      onended: null as (() => void) | null,
    };
    const primaryStream = {
      getTracks: () => [primaryTrack],
      getAudioTracks: () => [primaryTrack],
      getVideoTracks: () => [],
    } as unknown as MediaStream;
    const extStream = {
      getTracks: () => [extAudioTrack],
      getAudioTracks: () => [extAudioTrack],
      getVideoTracks: () => [],
      removeTrack: vi.fn(),
    } as unknown as MediaStream;

    const processors: {
      primary: { onaudioprocess: ((ev: AudioProcessingEvent) => void) | null } | null;
      external: { onaudioprocess: ((ev: AudioProcessingEvent) => void) | null } | null;
    } = { primary: null, external: null };

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      writable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue(primaryStream),
        getDisplayMedia: vi.fn().mockResolvedValue(extStream),
        enumerateDevices: vi.fn().mockResolvedValue([]),
      },
    });
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      writable: true,
      value: class MockAudioCtx {
        sampleRate = 16000;
        state = 'running';
        destination = {};
        private stream: MediaStream | null = null;
        createMediaStreamSource(s: MediaStream) {
          this.stream = s;
          return { connect: vi.fn(), disconnect: vi.fn() };
        }
        createScriptProcessor() {
          const p = { onaudioprocess: null, connect: vi.fn(), disconnect: vi.fn() };
          if (this.stream === primaryStream) processors.primary = p;
          if (this.stream === extStream) processors.external = p;
          return p;
        }
        resume = vi.fn().mockResolvedValue(undefined);
        close = vi.fn().mockResolvedValue(undefined);
      },
    });

    const transcripts = ['Hello team.', 'Loud and clear.'];
    window.sideflow = {
      isElectron: true,
      getLocalSttStatus: vi.fn().mockResolvedValue({
        available: true,
        fasterWhisperAvailable: true,
        cudaAvailable: true,
        windowsSapiAvailable: true,
      }),
      warmupLocalStt: vi.fn().mockResolvedValue({ success: true }),
      transcribeAudioLocal: vi.fn().mockImplementation(async () => ({
        success: true,
        text: transcripts.shift() || 'Ok.',
      })),
    } as unknown as NonNullable<Window['sideflow']>;

    // Enable Dialogue Mode
    fireEvent.click(screen.getByTestId('dialogue-mode-toggle'));
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: /Start voice dictation/i })
      );
    });
    await waitFor(() => {
      expect(processors.primary?.onaudioprocess).toBeTypeOf('function');
      expect(processors.external?.onaudioprocess).toBeTypeOf('function');
    });

    const sendSamples = async (
      role: 'primary' | 'external',
      amp: number,
      dt: number
    ) => {
      nowMs += dt;
      const buf = new Float32Array(1024);
      for (let i = 0; i < buf.length; i++) buf[i] = i % 2 === 0 ? amp : -amp;
      processors[role]?.onaudioprocess?.({
        inputBuffer: { getChannelData: () => buf },
      } as unknown as AudioProcessingEvent);
    };

    await act(async () => {
      await sendSamples('primary', 0.14, 64);
      await sendSamples('primary', 0.14, 64);
      await sendSamples('primary', 0, 450);
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      await sendSamples('external', 0.14, 64);
      await sendSamples('external', 0.14, 64);
      await sendSamples('external', 0, 450);
      await Promise.resolve();
      await Promise.resolve();
    });

    await waitFor(() => {
      const adfEditor = screen.getByTestId('jira-adf-editor');
      expect(adfEditor).toHaveTextContent('YOU');
      expect(adfEditor).toHaveTextContent('EXTERNAL');
    });

    // Simulate external stream disconnection -> Reconnect Source 2 button appears & works
    act(() => {
      extAudioTrack.onended?.();
    });
    const reconnectBtn = await screen.findByTestId('reconnect-external-source-btn');
    await act(async () => {
      fireEvent.click(reconnectBtn);
    });
    await waitFor(() => {
      expect(
        screen.queryByTestId('reconnect-external-source-btn')
      ).not.toBeInTheDocument();
    });

    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: /Stop voice dictation/i })
      );
    });

    // -----------------------------------------------------------------------
    // 7. Strict Offline / STT Error Banner
    // -----------------------------------------------------------------------
    window.localStorage.setItem('sideflow_strict_offline', 'true');
    window.sideflow = {
      isElectron: true,
      warmupLocalStt: vi.fn().mockResolvedValue({
        success: false,
        error: 'Strict Offline Mode: model not cached locally',
      }),
      getLocalSttStatus: vi.fn().mockResolvedValue({
        available: true,
        fasterWhisperAvailable: false,
        windowsSapiAvailable: true,
      }),
    } as unknown as NonNullable<Window['sideflow']>;

    fireEvent.click(screen.getByTestId('dialogue-mode-toggle')); // back to single mic
    fireEvent.click(
      screen.getByRole('button', {
        name: /Configure Local STT Engine & Microphone/i,
      })
    );
    fireEvent.change(screen.getByLabelText(/Local STT Engine Mode/i), {
      target: { value: 'webgpu-whisper' },
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('preload-stt-model-btn'));
    });
    const errBanner = await screen.findByTestId('stt-error-banner');
    expect(errBanner).toHaveAttribute('role', 'alert');
    expect(errBanner).toHaveTextContent(/Strict Offline Mode/i);
    expect(screen.getByTestId('stt-error-retry-btn')).toBeInTheDocument();
    expect(screen.getByTestId('stt-error-recovery-btn')).toBeInTheDocument();

    // -----------------------------------------------------------------------
    // 8. Delete Note & Undo (Trash Restore)
    // -----------------------------------------------------------------------
    fireEvent.click(screen.getByRole('button', { name: 'Delete Note' }));
    expect(screen.getByLabelText(/Note Title/i)).not.toHaveValue(
      'Release Runbook'
    );

    const trashBtn = screen.getByTestId('toggle-notes-trash-btn');
    fireEvent.click(trashBtn);
    const trashDrawer = screen.getByTestId('notes-trash-drawer');
    const restoreBtn = within(trashDrawer).getByRole('button', {
      name: /Restore/i,
    });
    fireEvent.click(restoreBtn);
    expect(screen.getByLabelText(/Note Title/i)).toHaveValue(
      'Release Runbook'
    );
  });
});

// @vitest-environment node
import {
  ChildProcessWithoutNullStreams,
  spawn,
  spawnSync,
} from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as readline from 'node:readline';
import { afterEach, describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(__dirname, '../../..');
const STT_WORKER_PATH = path.join(REPO_ROOT, 'electron', 'stt_worker.py');

interface PythonCandidate {
  command: string;
  prefixArgs: string[];
  executable: string;
}

function resolveWorkingPython(): PythonCandidate {
  const candidates: Array<{ command: string; prefixArgs: string[] }> =
    process.platform === 'win32'
      ? [
          { command: 'python', prefixArgs: [] },
          { command: 'py', prefixArgs: ['-3'] },
          { command: 'python3', prefixArgs: [] },
        ]
      : [
          { command: 'python3', prefixArgs: [] },
          { command: 'python', prefixArgs: [] },
        ];

  for (const candidate of candidates) {
    try {
      const probe = spawnSync(
        candidate.command,
        [...candidate.prefixArgs, '-c', 'import sys; print(sys.executable)'],
        {
          shell: false,
          windowsHide: true,
          encoding: 'utf-8',
          timeout: 5000,
        }
      );
      if (probe.error) continue;
      // Windows Store alias stubs exit with 9009 or 49 and emit no executable path
      if (probe.status !== 0) continue;
      const exePath = (probe.stdout || '').trim().split(/\r?\n/)[0]?.trim();
      if (!exePath) continue;
      if (
        process.platform === 'win32' &&
        /\\Microsoft\\WindowsApps\\python/i.test(exePath)
      ) {
        continue;
      }
      return {
        command: candidate.command,
        prefixArgs: candidate.prefixArgs,
        executable: exePath,
      };
    } catch {
      // try next Python candidate
    }
  }

  throw new Error(
    'No working Python 3 interpreter found (checked python, py -3, python3).'
  );
}

interface WorkerHarness {
  proc: ChildProcessWithoutNullStreams;
  nextJsonLine: (timeoutMs?: number) => Promise<Record<string, unknown>>;
  sendRaw: (line: string) => void;
  sendBytes: (bytes: Buffer) => void;
  sendJson: (payload: Record<string, unknown>) => Promise<Record<string, unknown>>;
  closeStdinAndWaitExit: (timeoutMs?: number) => Promise<number | null>;
}

const activeProcesses = new Set<ChildProcessWithoutNullStreams>();

function killProcessTree(proc: ChildProcessWithoutNullStreams): void {
  try {
    if (proc.exitCode !== null || proc.killed) return;
    if (process.platform === 'win32' && proc.pid) {
      spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], {
        shell: false,
        windowsHide: true,
        stdio: 'ignore',
      });
    } else {
      proc.kill('SIGTERM');
    }
  } catch {
    // ignore cleanup failure
  }
}

function spawnSttWorker(python: PythonCandidate): WorkerHarness {
  const proc = spawn(
    python.command,
    [...python.prefixArgs, '-u', STT_WORKER_PATH],
    {
      cwd: REPO_ROOT,
      shell: false,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        ...process.env,
        PYTHONIOENCODING: 'utf-8',
        PYTHONUNBUFFERED: '1',
      },
    }
  );
  activeProcesses.add(proc);

  const stderrChunks: string[] = [];
  proc.stderr.on('data', (chunk: Buffer) => {
    stderrChunks.push(chunk.toString('utf-8'));
  });

  const lineQueue: string[] = [];
  const waiters: Array<{
    resolve: (line: string) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }> = [];

  const rl = readline.createInterface({
    input: proc.stdout,
    crlfDelay: Infinity,
  });

  rl.on('line', (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const waiter = waiters.shift();
    if (waiter) {
      clearTimeout(waiter.timer);
      waiter.resolve(trimmed);
    } else {
      lineQueue.push(trimmed);
    }
  });

  proc.on('exit', (code) => {
    activeProcesses.delete(proc);
    while (waiters.length > 0) {
      const waiter = waiters.shift()!;
      clearTimeout(waiter.timer);
      waiter.reject(
        new Error(
          `stt_worker.py exited prematurely (code=${code}); stderr=${stderrChunks.join('')}`
        )
      );
    }
  });

  const nextLine = (timeoutMs = 10_000): Promise<string> => {
    if (lineQueue.length > 0) {
      return Promise.resolve(lineQueue.shift()!);
    }
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = waiters.findIndex((w) => w.resolve === resolve);
        if (idx >= 0) waiters.splice(idx, 1);
        reject(
          new Error(
            `Timed out waiting ${timeoutMs}ms for stt_worker.py stdout line; stderr=${stderrChunks.join('')}`
          )
        );
      }, timeoutMs);
      waiters.push({ resolve, reject, timer });
    });
  };

  const nextJsonLine = async (
    timeoutMs = 10_000
  ): Promise<Record<string, unknown>> => {
    const raw = await nextLine(timeoutMs);
    return JSON.parse(raw) as Record<string, unknown>;
  };

  const sendRaw = (line: string): void => {
    proc.stdin.write(line.endsWith('\n') ? line : `${line}\n`, 'utf-8');
  };

  const sendBytes = (bytes: Buffer): void => {
    proc.stdin.write(bytes);
  };

  const sendJson = async (
    payload: Record<string, unknown>
  ): Promise<Record<string, unknown>> => {
    sendRaw(JSON.stringify(payload));
    return nextJsonLine();
  };

  const closeStdinAndWaitExit = (
    timeoutMs = 8000
  ): Promise<number | null> => {
    if (proc.exitCode !== null) {
      return Promise.resolve(proc.exitCode);
    }
    return new Promise<number | null>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('Timed out waiting for stt_worker.py EOF exit'));
      }, timeoutMs);
      proc.once('exit', (code) => {
        clearTimeout(timer);
        rl.close();
        resolve(code);
      });
      proc.stdin.end();
    });
  };

  return {
    proc,
    nextJsonLine,
    sendRaw,
    sendBytes,
    sendJson,
    closeStdinAndWaitExit,
  };
}

describe('Python stt_worker.py Subprocess E2E', () => {
  afterEach(() => {
    for (const proc of Array.from(activeProcesses)) {
      killProcessTree(proc);
      activeProcesses.delete(proc);
    }
  });

  it('completes init handshake, status, empty/short transcribe, unknown command, malformed JSON recovery, and clean EOF shutdown', async () => {
    expect(fs.existsSync(STT_WORKER_PATH)).toBe(true);
    const python = resolveWorkingPython();
    const worker = spawnSttWorker(python);

    try {
      // 1. Init NDJSON handshake
      const initMsg = await worker.nextJsonLine(15_000);
      expect(initMsg.id).toBe('init');
      expect(typeof initMsg.available).toBe('boolean');
      expect(typeof initMsg.fasterWhisperAvailable).toBe('boolean');
      expect(typeof initMsg.cudaAvailable).toBe('boolean');
      expect(typeof initMsg.cpuThreads).toBe('number');
      expect(initMsg.cpuThreads as number).toBeGreaterThanOrEqual(2);

      const fasterWhisperAvailable = Boolean(initMsg.fasterWhisperAvailable);

      // 2. Status command
      const statusResp = await worker.sendJson({
        id: 'status-1',
        cmd: 'status',
      });
      expect(statusResp).toMatchObject({
        id: 'status-1',
        available: initMsg.available,
        fasterWhisperAvailable,
        cudaAvailable: initMsg.cudaAvailable,
        cpuThreads: initMsg.cpuThreads,
      });
      expect(typeof statusResp.activeModel).toBe('string');

      // 3. Transcribe with empty audio buffer -> deterministic error without model load
      const emptyTranscribe = await worker.sendJson({
        id: 'transcribe-empty',
        cmd: 'transcribe',
        pcm16Base64: '',
        lang: 'en-US',
      });
      expect(emptyTranscribe.id).toBe('transcribe-empty');
      expect(emptyTranscribe.success).toBe(false);
      if (fasterWhisperAvailable) {
        expect(String(emptyTranscribe.error)).toMatch(/empty audio buffer/i);
      } else {
        expect(String(emptyTranscribe.error)).toMatch(/not installed/i);
      }

      // 4. Transcribe with short buffer (<800 int16 samples -> 100 samples = 200 bytes)
      //    Never triggers HuggingFace download; branches deterministically on fasterWhisperAvailable
      const shortPcm = Buffer.alloc(100 * 2).toString('base64');
      const shortTranscribe = await worker.sendJson({
        id: 'transcribe-short',
        cmd: 'transcribe',
        pcm16Base64: shortPcm,
        sampleRate: 16000,
        lang: 'en-US',
        strictOffline: true,
      });
      expect(shortTranscribe.id).toBe('transcribe-short');
      if (fasterWhisperAvailable) {
        expect(shortTranscribe).toMatchObject({
          id: 'transcribe-short',
          success: true,
          text: '',
          durationMs: 0,
        });
      } else {
        expect(shortTranscribe.success).toBe(false);
        expect(String(shortTranscribe.error)).toMatch(/not installed/i);
      }

      // 5. Unknown command -> clean error response
      const unknownResp = await worker.sendJson({
        id: 'unknown-1',
        cmd: 'bogus_command',
      });
      expect(unknownResp.id).toBe('unknown-1');
      expect(unknownResp.success).toBe(false);
      expect(String(unknownResp.error)).toMatch(/unknown command/i);

      // 6. Malformed JSON line -> returns JSON error and stays alive for subsequent status
      worker.sendRaw('{not-valid-json');
      const malformedResp = await worker.nextJsonLine();
      expect(malformedResp.id).toBeNull();
      expect(malformedResp.success).toBe(false);
      expect(typeof malformedResp.error).toBe('string');
      expect((malformedResp.error as string).length).toBeGreaterThan(0);

      const postErrorStatus = await worker.sendJson({
        id: 'status-after-malformed',
        cmd: 'status',
      });
      expect(postErrorStatus).toMatchObject({
        id: 'status-after-malformed',
        available: initMsg.available,
        fasterWhisperAvailable,
      });

      // 7. Raw non-UTF8 bytes on stdin -> structured JSON error without crashing, and worker stays alive
      worker.sendBytes(Buffer.from([0xff, 0xfe, 0x80, 0x81, 0x0a]));
      const nonUtf8Resp = await worker.nextJsonLine();
      expect(nonUtf8Resp.id).toBeNull();
      expect(nonUtf8Resp.success).toBe(false);
      expect(String(nonUtf8Resp.error)).toMatch(/utf-8/i);

      const postNonUtf8Status = await worker.sendJson({
        id: 'status-after-non-utf8',
        cmd: 'status',
      });
      expect(postNonUtf8Status).toMatchObject({
        id: 'status-after-non-utf8',
        available: initMsg.available,
        fasterWhisperAvailable,
      });

      // 8. Close stdin (EOF) -> exits cleanly with code 0
      const exitCode = await worker.closeStdinAndWaitExit();
      expect(exitCode).toBe(0);
    } finally {
      killProcessTree(worker.proc);
    }
  });

  it('preserves custom dictionary vocabulary ahead of prompt_context tail in build_initial_prompt', () => {
    const python = resolveWorkingPython();
    const pyScript = [
      'import json, sys',
      `sys.path.insert(0, ${JSON.stringify(path.join(REPO_ROOT, 'electron'))})`,
      'import stt_worker',
      'long_ctx = ("x" * 240) + " Recent meeting discussion about sprint retrospective."',
      'p1 = stt_worker.build_initial_prompt(long_ctx, ["SideFlow", "Kubernetes", "Anthropic"])',
      'many_vocab = [f"CustomWord{i:02d}" for i in range(40)]',
      'p2 = stt_worker.build_initial_prompt(long_ctx, many_vocab)',
      'p3 = stt_worker.build_initial_prompt(long_ctx, None)',
      'p4 = stt_worker.build_initial_prompt("", [])',
      'print(json.dumps({"p1": p1, "p2": p2, "p3": p3, "p4": p4}))',
    ].join('\n');

    const res = spawnSync(
      python.command,
      [...python.prefixArgs, '-c', pyScript],
      {
        cwd: REPO_ROOT,
        shell: false,
        windowsHide: true,
        encoding: 'utf-8',
        timeout: 10_000,
      }
    );
    expect(res.status, res.stderr).toBe(0);
    const out = JSON.parse((res.stdout || '').trim()) as {
      p1: string;
      p2: string;
      p3: string;
      p4: string;
    };

    // Vocabulary is preserved verbatim before the 120-char promptContext tail
    expect(out.p1).toContain('Vocabulary: SideFlow, Kubernetes, Anthropic');
    expect(out.p1).toContain('Recent meeting discussion about sprint retrospective.');
    expect(out.p1.indexOf('Vocabulary:')).toBe(0);

    // Long vocabulary lists stay bounded (~140 chars) without pushing out prompt_context[-120:]
    expect(out.p2.startsWith('Vocabulary: CustomWord00')).toBe(true);
    const vocabPart = out.p2.split('. ')[0];
    expect(vocabPart.length).toBeLessThanOrEqual(140);
    expect(out.p2).toContain('Recent meeting discussion about sprint retrospective.');

    // Fallback behavior without vocabulary
    expect(out.p3.length).toBeLessThanOrEqual(160);
    expect(out.p3).toContain('Recent meeting discussion about sprint retrospective.');
    expect(out.p4).toBe('Clear, accurately punctuated technical and professional notes.');
  });
});

import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFile } from 'node:child_process';
import { resolveWinSystem32Binary } from './updateVerifier';

const PNG_DATA_URL_PREFIX = 'data:image/png;base64,';
const MAX_PNG_DATA_URL_LENGTH = 40 * 1024 * 1024;
const DEFAULT_CAPTURED_PNG_MAX_DATA_URL_LENGTH = 500 * 1024;
const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const CLIPBOARD_RETRY_DELAYS_MS = [0, 40, 100, 200];

export interface ClipboardNativeImageLike {
  isEmpty(): boolean;
  getSize(): { width: number; height: number };
  toBitmap(): Buffer;
  toPNG?(): Buffer;
  resize?(options: { width?: number; height?: number }): ClipboardNativeImageLike;
}

export interface NativeImageFactoryLike {
  createFromBuffer(buffer: Buffer): ClipboardNativeImageLike;
  createFromDataURL(dataUrl: string): ClipboardNativeImageLike;
}

export interface ClipboardApiLike {
  writeImage(image: ClipboardNativeImageLike): void;
  readImage(): ClipboardNativeImageLike;
  clear?(): void;
}

export interface BitmapSampleSignature {
  width: number;
  height: number;
  sig: string;
}

export interface ReadPngClipboardOptions {
  lastCapturedKey?: string | null;
  ignoredSignature?: BitmapSampleSignature | null;
  maxDataUrlLength?: number;
}

export interface ReadPngClipboardResult {
  changed: boolean;
  key: string | null;
  dataUrl?: string;
  width?: number;
  height?: number;
  skippedSelfWrite?: boolean;
}

let lastSelfWrittenImageSig: BitmapSampleSignature | null = null;

export function clearLastSelfWrittenImageSignature(): void {
  lastSelfWrittenImageSig = null;
}

export function getLastSelfWrittenImageSignature(): BitmapSampleSignature | null {
  return lastSelfWrittenImageSig;
}

export interface WritePngClipboardDeps {
  nativeImage: NativeImageFactoryLike;
  clipboard: ClipboardApiLike;
  platform?: NodeJS.Platform;
  sleep?: (ms: number) => Promise<void>;
  windowsFallback?: (pngBuffer: Buffer) => Promise<boolean>;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Validates and decodes a `data:image/png;base64,...` payload into raw PNG bytes,
 * checking the 8-byte PNG signature and rejecting malformed or oversized inputs.
 */
export function decodePngDataUrl(dataUrl: unknown): Buffer | null {
  if (
    typeof dataUrl !== 'string' ||
    !dataUrl.startsWith(PNG_DATA_URL_PREFIX) ||
    dataUrl.length <= PNG_DATA_URL_PREFIX.length ||
    dataUrl.length > MAX_PNG_DATA_URL_LENGTH
  ) {
    return null;
  }

  const base64Payload = dataUrl.slice(PNG_DATA_URL_PREFIX.length).trim();
  if (!base64Payload) return null;

  let pngBuffer: Buffer;
  try {
    pngBuffer = Buffer.from(base64Payload, 'base64');
  } catch {
    return null;
  }

  if (pngBuffer.length < 24) return null;
  if (!pngBuffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    return null;
  }
  return pngBuffer;
}

/**
 * Computes a deterministic, lightweight RGB sample signature across up to 64
 * evenly-spaced pixels so clipboard read-back matches across Windows DIB/PNG
 * format conversions regardless of alpha channel normalization.
 */
export function computeBitmapSampleSignature(
  img: ClipboardNativeImageLike | null | undefined
): BitmapSampleSignature | null {
  if (!img) return null;
  try {
    if (img.isEmpty()) return null;
    const size = img.getSize();
    if (!size || size.width <= 0 || size.height <= 0) return null;
    const bmp = img.toBitmap();
    const totalPixels = size.width * size.height;
    if (!bmp || bmp.length < totalPixels * 4) return null;

    const step = Math.max(1, Math.floor(totalPixels / 64));
    const samples: string[] = [];
    for (let p = 0; p < totalPixels; p += step) {
      const offset = p * 4;
      samples.push(`${bmp[offset]},${bmp[offset + 1]},${bmp[offset + 2]}`);
    }
    return {
      width: size.width,
      height: size.height,
      sig: samples.join('|'),
    };
  } catch {
    return null;
  }
}

/**
 * Reads back the current OS clipboard image and verifies its dimensions and
 * sampled RGB signature match the expected image.
 */
export function verifyClipboardMatchesImage(
  clip: ClipboardApiLike,
  expectedSig: BitmapSampleSignature | null
): boolean {
  if (!expectedSig) return false;
  try {
    const readBack = clip.readImage();
    const actualSig = computeBitmapSampleSignature(readBack);
    if (!actualSig) return false;
    return (
      actualSig.width === expectedSig.width &&
      actualSig.height === expectedSig.height &&
      actualSig.sig === expectedSig.sig
    );
  } catch {
    return false;
  }
}

const WINDOWS_STA_CLIPBOARD_PS_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  'Add-Type -AssemblyName System.Windows.Forms',
  'Add-Type -AssemblyName System.Drawing',
  '$p = $env:SIDEFLOW_CLIP_PNG_PATH',
  "if (-not $p -or -not (Test-Path -LiteralPath $p)) { throw 'Missing PNG file' }",
  '$bytes = [System.IO.File]::ReadAllBytes($p)',
  '$pngStream = $null',
  '$bmpStream = $null',
  '$bmp = $null',
  'try {',
  '  $pngStream = New-Object System.IO.MemoryStream(,$bytes)',
  '  $bmpStream = New-Object System.IO.MemoryStream(,$bytes)',
  '  $bmp = New-Object System.Drawing.Bitmap($bmpStream)',
  '  $dataObj = New-Object System.Windows.Forms.DataObject',
  '  $dataObj.SetData([System.Windows.Forms.DataFormats]::Bitmap, $true, $bmp)',
  "  $dataObj.SetData('PNG', $false, $pngStream)",
  '  [System.Windows.Forms.Clipboard]::SetDataObject($dataObj, $true, 6, 50)',
  '} finally {',
  '  if ($bmp -ne $null) { $bmp.Dispose() }',
  '  if ($bmpStream -ne $null) { $bmpStream.Dispose() }',
  '  if ($pngStream -ne $null) { $pngStream.Dispose() }',
  '}',
].join('\n');

/**
 * Windows STA fallback using System.Windows.Forms.Clipboard.SetDataObject with
 * both Bitmap and PNG formats and built-in retry/flush semantics when Chromium's
 * clipboard.writeImage fails under Win32 OpenClipboard contention.
 */
export async function writePngViaWindowsStaFallback(
  pngBuffer: Buffer
): Promise<boolean> {
  if (process.platform !== 'win32' || !pngBuffer || pngBuffer.length < 24) {
    return false;
  }

  const tmpName = `sideflow-clip-${process.pid}-${crypto.randomBytes(8).toString('hex')}.png`;
  const tmpPath = path.join(os.tmpdir(), tmpName);

  try {
    await fs.promises.writeFile(tmpPath, pngBuffer);
    const psBin = resolveWinSystem32Binary(
      'WindowsPowerShell\\v1.0\\powershell.exe'
    );
    const encodedScript = Buffer.from(
      WINDOWS_STA_CLIPBOARD_PS_SCRIPT,
      'utf16le'
    ).toString('base64');

    const ok = await new Promise<boolean>((resolve) => {
      execFile(
        psBin,
        [
          '-NoProfile',
          '-NonInteractive',
          '-STA',
          '-EncodedCommand',
          encodedScript,
        ],
        {
          env: { ...process.env, SIDEFLOW_CLIP_PNG_PATH: tmpPath },
          windowsHide: true,
          timeout: 5000,
        },
        (err) => {
          resolve(!err);
        }
      );
    });
    return ok;
  } catch {
    return false;
  } finally {
    await fs.promises.unlink(tmpPath).catch(() => {});
  }
}

/**
 * Writes a PNG data URL to the OS clipboard, verifying read-back after each
 * attempt, retrying with clipboard.clear() on transient Win32 lock failures,
 * and falling back to Windows STA SetDataObject when needed. Fails closed.
 */
export async function writePngDataUrlToClipboard(
  dataUrl: unknown,
  deps: WritePngClipboardDeps
): Promise<boolean> {
  const pngBuffer = decodePngDataUrl(dataUrl);
  if (!pngBuffer) return false;

  const {
    nativeImage,
    clipboard,
    platform = process.platform,
    sleep = defaultSleep,
    windowsFallback = writePngViaWindowsStaFallback,
  } = deps;

  let img: ClipboardNativeImageLike;
  try {
    img = nativeImage.createFromBuffer(pngBuffer);
    if (img.isEmpty() && typeof dataUrl === 'string') {
      img = nativeImage.createFromDataURL(dataUrl);
    }
  } catch {
    return false;
  }

  const expectedSig = computeBitmapSampleSignature(img);
  if (!expectedSig) return false;

  for (let attempt = 0; attempt < CLIPBOARD_RETRY_DELAYS_MS.length; attempt += 1) {
    const delayMs = CLIPBOARD_RETRY_DELAYS_MS[attempt];
    if (attempt > 0) {
      if (delayMs > 0) {
        await sleep(delayMs);
      }
      try {
        clipboard.clear?.();
      } catch {
        // Ignore clear errors before retrying writeImage
      }
    }

    try {
      clipboard.writeImage(img);
    } catch {
      // Fall through to verification / retry
    }

    if (verifyClipboardMatchesImage(clipboard, expectedSig)) {
      lastSelfWrittenImageSig = expectedSig;
      return true;
    }
  }

  if (platform === 'win32') {
    try {
      const fallbackOk = await windowsFallback(pngBuffer);
      if (fallbackOk && verifyClipboardMatchesImage(clipboard, expectedSig)) {
        lastSelfWrittenImageSig = expectedSig;
        return true;
      }
    } catch {
      return false;
    }
  }

  return false;
}

/**
 * Reads the current OS clipboard image if it changed since `lastCapturedKey`,
 * skipping self-writes performed via `writePngDataUrlToClipboard` and bounding
 * the resulting PNG data URL length (scaling down when `resize()` is available).
 */
export function readPngFromClipboardIfChanged(
  clip: Pick<ClipboardApiLike, 'readImage'>,
  options?: ReadPngClipboardOptions
): ReadPngClipboardResult {
  let img: ClipboardNativeImageLike | null | undefined;
  try {
    img = clip.readImage();
  } catch {
    return { changed: false, key: options?.lastCapturedKey ?? null };
  }

  if (!img || img.isEmpty()) {
    return { changed: false, key: null };
  }

  const sampleSig = computeBitmapSampleSignature(img);
  if (!sampleSig) {
    return { changed: false, key: null };
  }

  let bmpHash: string;
  try {
    bmpHash = crypto.createHash('sha1').update(img.toBitmap()).digest('hex');
  } catch {
    return { changed: false, key: null };
  }
  const key = `${sampleSig.width}x${sampleSig.height}:${bmpHash}`;

  const ignoredSig =
    options?.ignoredSignature !== undefined
      ? options.ignoredSignature
      : lastSelfWrittenImageSig;

  if (
    ignoredSig &&
    ignoredSig.width === sampleSig.width &&
    ignoredSig.height === sampleSig.height &&
    ignoredSig.sig === sampleSig.sig
  ) {
    return { changed: false, key, skippedSelfWrite: true };
  }

  if (options?.ignoredSignature === undefined && lastSelfWrittenImageSig) {
    lastSelfWrittenImageSig = null;
  }

  if (options?.lastCapturedKey && key === options.lastCapturedKey) {
    return { changed: false, key };
  }

  if (typeof img.toPNG !== 'function') {
    return { changed: false, key };
  }

  let pngBuf: Buffer;
  try {
    pngBuf = img.toPNG();
  } catch {
    return { changed: false, key };
  }
  if (
    !pngBuf ||
    pngBuf.length < 24 ||
    !pngBuf.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)
  ) {
    return { changed: false, key };
  }

  const maxLen = Math.max(
    1024,
    Math.min(
      1_500_000,
      options?.maxDataUrlLength ?? DEFAULT_CAPTURED_PNG_MAX_DATA_URL_LENGTH
    )
  );
  let dataUrl = `${PNG_DATA_URL_PREFIX}${pngBuf.toString('base64')}`;

  if (dataUrl.length > maxLen && typeof img.resize === 'function') {
    let currentImg: ClipboardNativeImageLike = img;
    for (let attempt = 0; attempt < 3 && dataUrl.length > maxLen; attempt += 1) {
      const curSize = currentImg.getSize();
      if (!curSize || curSize.width <= 0 || curSize.height <= 0) break;
      const ratio = Math.min(
        0.75,
        Math.sqrt((maxLen * 0.78) / dataUrl.length)
      );
      const nextWidth = Math.max(64, Math.round(curSize.width * ratio));
      const nextHeight = Math.max(64, Math.round(curSize.height * ratio));
      if (nextWidth >= curSize.width && nextHeight >= curSize.height) break;
      if (typeof currentImg.resize !== 'function') break;
      try {
        const resized = currentImg.resize({
          width: nextWidth,
          height: nextHeight,
        });
        if (!resized || resized.isEmpty() || typeof resized.toPNG !== 'function') {
          break;
        }
        const nextPng = resized.toPNG();
        if (
          !nextPng ||
          nextPng.length < 24 ||
          !nextPng.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)
        ) {
          break;
        }
        currentImg = resized;
        pngBuf = nextPng;
        dataUrl = `${PNG_DATA_URL_PREFIX}${pngBuf.toString('base64')}`;
      } catch {
        break;
      }
    }
  }

  if (dataUrl.length > maxLen) {
    return { changed: false, key };
  }

  return {
    changed: true,
    key,
    dataUrl,
    width: sampleSig.width,
    height: sampleSig.height,
  };
}

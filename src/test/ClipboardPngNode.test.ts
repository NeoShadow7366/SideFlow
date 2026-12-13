// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  ClipboardApiLike,
  ClipboardNativeImageLike,
  computeBitmapSampleSignature,
  decodePngDataUrl,
  NativeImageFactoryLike,
  verifyClipboardMatchesImage,
  writePngDataUrlToClipboard,
} from '../../electron/clipboardImage';

// Valid 2x2 PNG bytes (8-byte PNG header + IHDR + IDAT + IEND)
const VALID_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGP4z8AARAwQCgAf7gP9i18U1AAAAABJRU5ErkJggg==';
const VALID_PNG_DATA_URL = `data:image/png;base64,${VALID_PNG_BASE64}`;

function makeFakeNativeImage(
  width: number,
  height: number,
  rgb: [number, number, number]
): ClipboardNativeImageLike {
  const buf = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const o = i * 4;
    buf[o] = rgb[0];
    buf[o + 1] = rgb[1];
    buf[o + 2] = rgb[2];
    buf[o + 3] = 255;
  }
  return {
    isEmpty: () => width <= 0 || height <= 0,
    getSize: () => ({ width, height }),
    toBitmap: () => buf,
  };
}

function makeEmptyNativeImage(): ClipboardNativeImageLike {
  return {
    isEmpty: () => true,
    getSize: () => ({ width: 0, height: 0 }),
    toBitmap: () => Buffer.alloc(0),
  };
}

describe('Electron clipboardImage helper', () => {
  it('validates PNG data URLs and rejects invalid prefixes, magic bytes, and oversized payloads', () => {
    const decoded = decodePngDataUrl(VALID_PNG_DATA_URL);
    expect(decoded).not.toBeNull();
    expect(decoded!.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    );

    expect(decodePngDataUrl(null)).toBeNull();
    expect(decodePngDataUrl(123)).toBeNull();
    expect(decodePngDataUrl('data:image/jpeg;base64,/9j/4AAQ')).toBeNull();
    expect(decodePngDataUrl('data:image/png;base64,')).toBeNull();

    // Valid base64 of >= 24 bytes, but not a PNG header
    const fakeBytes = Buffer.from('NOT_A_PNG_HEADER_PAYLOAD_1234567890').toString(
      'base64'
    );
    expect(decodePngDataUrl(`data:image/png;base64,${fakeBytes}`)).toBeNull();

    // Oversized (> 40 MB)
    const oversized = `data:image/png;base64,${'A'.repeat(40 * 1024 * 1024)}`;
    expect(decodePngDataUrl(oversized)).toBeNull();
  });

  it('succeeds on first attempt when clipboard read-back matches expected signature', async () => {
    const targetImg = makeFakeNativeImage(4, 4, [12, 34, 56]);
    let currentClipImg: ClipboardNativeImageLike = makeEmptyNativeImage();

    const nativeImage: NativeImageFactoryLike = {
      createFromBuffer: vi.fn(() => targetImg),
      createFromDataURL: vi.fn(() => targetImg),
    };
    const clipboard: ClipboardApiLike = {
      writeImage: vi.fn((img) => {
        currentClipImg = img;
      }),
      readImage: vi.fn(() => currentClipImg),
      clear: vi.fn(),
    };
    const windowsFallback = vi.fn(async () => true);

    const ok = await writePngDataUrlToClipboard(VALID_PNG_DATA_URL, {
      nativeImage,
      clipboard,
      platform: 'win32',
      sleep: async () => {},
      windowsFallback,
    });

    expect(ok).toBe(true);
    expect(clipboard.writeImage).toHaveBeenCalledTimes(1);
    expect(clipboard.clear).not.toHaveBeenCalled();
    expect(windowsFallback).not.toHaveBeenCalled();
  });

  it('retries with clipboard.clear() when initial writeImage silently fails and succeeds once read-back matches', async () => {
    const targetImg = makeFakeNativeImage(4, 4, [20, 40, 60]);
    const staleImg = makeFakeNativeImage(2, 2, [200, 200, 200]);
    let currentClipImg: ClipboardNativeImageLike = staleImg;
    let writeCalls = 0;

    const nativeImage: NativeImageFactoryLike = {
      createFromBuffer: vi.fn(() => targetImg),
      createFromDataURL: vi.fn(() => targetImg),
    };
    const clipboard: ClipboardApiLike = {
      writeImage: vi.fn((img) => {
        writeCalls += 1;
        // Simulate silent Win32 OpenClipboard lock on the first two attempts
        if (writeCalls >= 3) {
          currentClipImg = img;
        }
      }),
      readImage: vi.fn(() => currentClipImg),
      clear: vi.fn(() => {
        currentClipImg = makeEmptyNativeImage();
      }),
    };
    const sleep = vi.fn(async () => {});
    const windowsFallback = vi.fn(async () => true);

    const ok = await writePngDataUrlToClipboard(VALID_PNG_DATA_URL, {
      nativeImage,
      clipboard,
      platform: 'win32',
      sleep,
      windowsFallback,
    });

    expect(ok).toBe(true);
    expect(clipboard.writeImage).toHaveBeenCalledTimes(3);
    expect(clipboard.clear).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(windowsFallback).not.toHaveBeenCalled();
  });

  it('invokes Windows STA fallback after all writeImage attempts fail and returns true when verified', async () => {
    const targetImg = makeFakeNativeImage(4, 4, [99, 88, 77]);
    let currentClipImg: ClipboardNativeImageLike = makeEmptyNativeImage();

    const nativeImage: NativeImageFactoryLike = {
      createFromBuffer: vi.fn(() => targetImg),
      createFromDataURL: vi.fn(() => targetImg),
    };
    const clipboard: ClipboardApiLike = {
      writeImage: vi.fn(() => {
        // Always silently fails
      }),
      readImage: vi.fn(() => currentClipImg),
      clear: vi.fn(),
    };
    const windowsFallback = vi.fn(async () => {
      currentClipImg = makeFakeNativeImage(4, 4, [99, 88, 77]);
      return true;
    });

    const ok = await writePngDataUrlToClipboard(VALID_PNG_DATA_URL, {
      nativeImage,
      clipboard,
      platform: 'win32',
      sleep: async () => {},
      windowsFallback,
    });

    expect(ok).toBe(true);
    expect(clipboard.writeImage).toHaveBeenCalledTimes(4);
    expect(windowsFallback).toHaveBeenCalledTimes(1);
    expect(
      verifyClipboardMatchesImage(
        clipboard,
        computeBitmapSampleSignature(targetImg)
      )
    ).toBe(true);
  });

  it('fails closed (returns false) if both writeImage and Windows STA fallback fail verification', async () => {
    const targetImg = makeFakeNativeImage(4, 4, [15, 25, 35]);
    const staleImg = makeFakeNativeImage(4, 4, [255, 0, 0]);

    const nativeImage: NativeImageFactoryLike = {
      createFromBuffer: vi.fn(() => targetImg),
      createFromDataURL: vi.fn(() => targetImg),
    };
    const clipboard: ClipboardApiLike = {
      writeImage: vi.fn(),
      readImage: vi.fn(() => staleImg),
      clear: vi.fn(),
    };
    const windowsFallback = vi.fn(async () => true);

    const ok = await writePngDataUrlToClipboard(VALID_PNG_DATA_URL, {
      nativeImage,
      clipboard,
      platform: 'win32',
      sleep: async () => {},
      windowsFallback,
    });

    expect(ok).toBe(false);
    expect(windowsFallback).toHaveBeenCalledTimes(1);
  });
});

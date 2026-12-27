import { describe, expect, it, vi } from 'vitest';
import {
  decodePoolCode,
  encodePoolCode,
  MAX_POOL_ENCODED_LENGTH,
  MAX_POOL_PAYLOAD_BYTES,
} from '../poolCodec.ts';
import type { HeroId, PoolPayload } from '../types.ts';

function encodeRawBytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    const byte = bytes[i];
    if (byte !== undefined) {
      binary += String.fromCharCode(byte);
    }
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function encodeRawJsonToBase64Url(json: string): string {
  return encodeRawBytesToBase64Url(new TextEncoder().encode(json));
}

const VALID_HERO_IDS: ReadonlySet<HeroId> = new Set([
  'synthetic_alpha',
  'synthetic_beta',
  'synthetic_gamma',
  'synthetic_delta',
  'synthetic_epsilon',
]);

describe('poolCodec', () => {
  it('round-trips valid payloads deterministically using unpadded Base64URL', () => {
    const empty: PoolPayload = { version: 1, entries: {} };
    const emptyCode = encodePoolCode(empty, VALID_HERO_IDS);
    expect(decodePoolCode(emptyCode, VALID_HERO_IDS)).toEqual({
      ok: true,
      payload: empty,
    });

    const firstOrder: PoolPayload = {
      version: 1,
      entries: {
        synthetic_gamma: { tier: 'muted' },
        synthetic_alpha: { tier: 'main', wlDelta: 0.15 },
        synthetic_beta: { tier: 'comfort', wlDelta: -0.15 },
        synthetic_delta: { tier: 'unfamiliar' },
      },
    };
    const secondOrder: PoolPayload = {
      version: 1,
      entries: {
        synthetic_delta: { tier: 'unfamiliar' },
        synthetic_beta: { tier: 'comfort', wlDelta: -0.15 },
        synthetic_alpha: { tier: 'main', wlDelta: 0.15 },
        synthetic_gamma: { tier: 'muted' },
      },
    };

    const codeA = encodePoolCode(firstOrder, VALID_HERO_IDS);
    const codeB = encodePoolCode(secondOrder, VALID_HERO_IDS);
    expect(codeA).toBe(codeB);
    expect(codeA).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(codeA).not.toMatch(/[+/=]/);
    expect(decodePoolCode(codeA, VALID_HERO_IDS)).toEqual({
      ok: true,
      payload: {
        version: 1,
        entries: {
          synthetic_alpha: { tier: 'main', wlDelta: 0.15 },
          synthetic_beta: { tier: 'comfort', wlDelta: -0.15 },
          synthetic_delta: { tier: 'unfamiliar' },
          synthetic_gamma: { tier: 'muted' },
        },
      },
    });

    // Ensure Base64URL character mapping (`+` -> `-`, `/` -> `_`) is exercised.
    // Three consecutive '>' (0x3e) guarantee 62 ('+' -> '-') and '???' (0x3f) guarantee 63 ('/' -> '_').
    const urlCharHeroIds = new Set([
      ...VALID_HERO_IDS,
      'synthetic_>>>',
      'synthetic_???',
    ]);
    const urlCharPayload: PoolPayload = {
      version: 1,
      entries: {
        'synthetic_>>>': { tier: 'main' },
        'synthetic_???': { tier: 'comfort' },
      },
    };
    const urlCharCode = encodePoolCode(urlCharPayload, urlCharHeroIds);
    expect(urlCharCode).toContain('-');
    expect(urlCharCode).toContain('_');
    expect(urlCharCode).not.toMatch(/[+/=]/);
    expect(decodePoolCode(urlCharCode, urlCharHeroIds)).toEqual({
      ok: true,
      payload: urlCharPayload,
    });
  });

  it('rejects empty, non-Base64URL, overlong, and malformed-length inputs before calling atob', () => {
    const atobSpy = vi.spyOn(globalThis, 'atob');
    try {
      const invalidCases: Array<[string, 'INVALID_CHARSET' | 'ENCODED_TOO_LONG' | 'INVALID_BASE64']> = [
        ['', 'INVALID_CHARSET'],
        ['abc+def', 'INVALID_CHARSET'],
        ['abc/def', 'INVALID_CHARSET'],
        ['abc=', 'INVALID_CHARSET'],
        ['#pool=abc', 'INVALID_CHARSET'],
        ['abc def', 'INVALID_CHARSET'],
        ['a'.repeat(MAX_POOL_ENCODED_LENGTH + 1), 'ENCODED_TOO_LONG'],
        ['a'.repeat(5), 'INVALID_BASE64'],
      ];

      for (const [input, expectedCode] of invalidCases) {
        const result = decodePoolCode(input, VALID_HERO_IDS);
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.code).toBe(expectedCode);
        }
      }

      expect(atobSpy).not.toHaveBeenCalled();
    } finally {
      atobSpy.mockRestore();
    }
  });

  it('enforces the 4096-byte payload cap before UTF-8 decoding and rejects invalid UTF-8 and Base64 errors', () => {
    const prefix = '{"version":1,"entries":{"synthetic_';
    const suffix = '":{"tier":"main"}}}';
    const heroId4096 = `synthetic_${'x'.repeat(MAX_POOL_PAYLOAD_BYTES - prefix.length - suffix.length)}`;
    const heroId4097 = `${heroId4096}x`;
    const heroIds = new Set([heroId4096, heroId4097]);

    const payload4096: PoolPayload = {
      version: 1,
      entries: { [heroId4096]: { tier: 'main' } },
    };
    const encoded4096 = encodePoolCode(payload4096, heroIds);
    expect(encoded4096.length).toBeLessThanOrEqual(MAX_POOL_ENCODED_LENGTH);
    expect(decodePoolCode(encoded4096, heroIds)).toEqual({
      ok: true,
      payload: payload4096,
    });

    const payload4097: PoolPayload = {
      version: 1,
      entries: { [heroId4097]: { tier: 'main' } },
    };
    expect(() => encodePoolCode(payload4097, heroIds)).toThrow(/4096/);

    // 4097 bytes of invalid UTF-8 (0xff) produces 5463 unpadded chars (<= 5464)
    // and must fail with PAYLOAD_TOO_LARGE before TextDecoder.decode is called.
    const oversizedInvalidUtf8 = new Uint8Array(MAX_POOL_PAYLOAD_BYTES + 1).fill(0xff);
    const oversizedCode = encodeRawBytesToBase64Url(oversizedInvalidUtf8);
    expect(oversizedCode.length).toBeLessThanOrEqual(MAX_POOL_ENCODED_LENGTH);

    const decodeSpy = vi.spyOn(TextDecoder.prototype, 'decode');
    try {
      const result = decodePoolCode(oversizedCode, heroIds);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe('PAYLOAD_TOO_LARGE');
      }
      expect(decodeSpy).not.toHaveBeenCalled();
    } finally {
      decodeSpy.mockRestore();
    }

    const shortInvalidUtf8 = encodeRawBytesToBase64Url(new Uint8Array([0xff, 0xfe, 0xfd]));
    const utf8Result = decodePoolCode(shortInvalidUtf8, VALID_HERO_IDS);
    expect(utf8Result.ok).toBe(false);
    if (!utf8Result.ok) {
      expect(utf8Result.code).toBe('INVALID_UTF8');
    }

    const atobSpy = vi.spyOn(globalThis, 'atob').mockImplementationOnce(() => {
      throw new DOMException('Invalid character', 'InvalidCharacterError');
    });
    try {
      const b64Result = decodePoolCode('abcd', VALID_HERO_IDS);
      expect(b64Result.ok).toBe(false);
      if (!b64Result.ok) {
        expect(b64Result.code).toBe('INVALID_BASE64');
      }
    } finally {
      atobSpy.mockRestore();
    }
  });

  it('rejects malformed JSON and forbidden prototype-pollution keys on decode and encode', () => {
    const badJsonResult = decodePoolCode(
      encodeRawJsonToBase64Url('{not-json'),
      VALID_HERO_IDS,
    );
    expect(badJsonResult.ok).toBe(false);
    if (!badJsonResult.ok) {
      expect(badJsonResult.code).toBe('INVALID_JSON');
    }

    const forbiddenJsonPayloads = [
      '{"version":1,"entries":{},"__proto__":{"polluted":true}}',
      '{"version":1,"entries":{},"constructor":{"polluted":true}}',
      '{"version":1,"entries":{},"prototype":{"polluted":true}}',
      '{"version":1,"entries":{"__proto__":{"tier":"main"}}}',
      '{"version":1,"entries":{"constructor":{"tier":"main"}}}',
      '{"version":1,"entries":{"prototype":{"tier":"main"}}}',
      '{"version":1,"entries":{"synthetic_alpha":{"tier":"main","__proto__":{"polluted":true}}}}',
      '{"version":1,"entries":{"\\u005f\\u005fproto\\u005f\\u005f":{"tier":"main"}}}',
    ];

    for (const rawJson of forbiddenJsonPayloads) {
      const result = decodePoolCode(
        encodeRawJsonToBase64Url(rawJson),
        VALID_HERO_IDS,
      );
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe('FORBIDDEN_KEY');
      }
    }

    for (const key of ['__proto__', 'constructor', 'prototype'] as const) {
      const rootPoison: Record<string, unknown> = { version: 1, entries: {} };
      Object.defineProperty(rootPoison, key, {
        value: { polluted: true },
        enumerable: true,
      });
      expect(() =>
        encodePoolCode(rootPoison as unknown as PoolPayload, VALID_HERO_IDS),
      ).toThrow(/forbidden/i);

      const entryMap: Record<string, unknown> = {};
      Object.defineProperty(entryMap, key, {
        value: { tier: 'main' },
        enumerable: true,
      });
      expect(() =>
        encodePoolCode({ version: 1, entries: entryMap } as unknown as PoolPayload, VALID_HERO_IDS),
      ).toThrow(/forbidden/i);
    }
  });

  it('rejects schema-invalid payloads on decode and non-finite wlDelta values on encode', () => {
    const invalidJsonPayloads = [
      '{"version":2,"entries":{}}',
      '{"version":1,"entries":{},"extra":true}',
      '{"version":1,"entries":{"synthetic_alpha":{"tier":"main","extra":true}}}',
      '{"version":1,"entries":{"synthetic_alpha":{"tier":"invalid_tier"}}}',
      '{"version":1,"entries":{"synthetic_alpha":{"tier":"main","wlDelta":0.151}}}',
      '{"version":1,"entries":{"synthetic_alpha":{"tier":"main","wlDelta":-0.151}}}',
      '{"version":1,"entries":{"":{"tier":"main"}}}',
    ];

    for (const rawJson of invalidJsonPayloads) {
      const result = decodePoolCode(
        encodeRawJsonToBase64Url(rawJson),
        VALID_HERO_IDS,
      );
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe('SCHEMA_INVALID');
      }
    }

    for (const badDelta of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0.16, -0.16]) {
      expect(() =>
        encodePoolCode(
          {
            version: 1,
            entries: { synthetic_alpha: { tier: 'main', wlDelta: badDelta } },
          },
          VALID_HERO_IDS,
        ),
      ).toThrow();
    }

    expect(() =>
      encodePoolCode(
        { version: 2 as unknown as 1, entries: {} },
        VALID_HERO_IDS,
      ),
    ).toThrow();
  });

  it('requires validHeroIds and rejects unknown hero IDs including Object prototype names', () => {
    for (const heroId of ['synthetic_unknown', 'toString']) {
      const rawJson = JSON.stringify({
        version: 1,
        entries: { [heroId]: { tier: 'main' } },
      });
      const result = decodePoolCode(
        encodeRawJsonToBase64Url(rawJson),
        VALID_HERO_IDS,
      );
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe('UNKNOWN_HERO_ID');
      }

      expect(() =>
        encodePoolCode(
          {
            version: 1,
            entries: { [heroId]: { tier: 'main' } },
          },
          VALID_HERO_IDS,
        ),
      ).toThrow(/unknown hero id/i);
    }

    const _requireValidHeroIdsCompileCheck = (payload: PoolPayload, code: string) => {
      // @ts-expect-error validHeroIds is required on encodePoolCode
      encodePoolCode(payload);
      // @ts-expect-error validHeroIds is required on decodePoolCode
      decodePoolCode(code);
    };
    expect(typeof _requireValidHeroIdsCompileCheck).toBe('function');
  });
});

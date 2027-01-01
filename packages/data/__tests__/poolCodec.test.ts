import { describe, expect, it, vi } from 'vitest';
import {
  decodePoolCode,
  encodePoolCode,
  MAX_POOL_ENCODED_LENGTH,
  MAX_POOL_PAYLOAD_BYTES,
} from '../poolCodec.ts';
import {
  decodePoolCodePure,
  encodePoolCodePure,
  MAX_POOL_ENCODED_LENGTH as PURE_MAX_POOL_ENCODED_LENGTH,
  MAX_POOL_PAYLOAD_BYTES as PURE_MAX_POOL_PAYLOAD_BYTES,
} from '../poolCodecPure.ts';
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

describe('poolCodec & poolCodecPure parity', () => {
  it('exports identical size constants', () => {
    expect(PURE_MAX_POOL_ENCODED_LENGTH).toBe(MAX_POOL_ENCODED_LENGTH);
    expect(PURE_MAX_POOL_PAYLOAD_BYTES).toBe(MAX_POOL_PAYLOAD_BYTES);
    expect(MAX_POOL_ENCODED_LENGTH).toBe(5464);
    expect(MAX_POOL_PAYLOAD_BYTES).toBe(4096);
  });

  it('round-trips valid payloads deterministically using unpadded Base64URL with exact parity', () => {
    const empty: PoolPayload = { version: 1, entries: {} };
    const emptyCode = encodePoolCode(empty, VALID_HERO_IDS);
    expect(encodePoolCodePure(empty, VALID_HERO_IDS)).toBe(emptyCode);
    expect(decodePoolCodePure(emptyCode, VALID_HERO_IDS)).toEqual({
      ok: true,
      payload: empty,
    });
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
        synthetic_delta: { tier: 'unfamiliar', wlDelta: 0 },
        synthetic_epsilon: { tier: 'main', wlDelta: undefined },
      },
    };
    const secondOrder: PoolPayload = {
      version: 1,
      entries: {
        synthetic_epsilon: { tier: 'main' },
        synthetic_delta: { tier: 'unfamiliar', wlDelta: 0 },
        synthetic_beta: { tier: 'comfort', wlDelta: -0.15 },
        synthetic_alpha: { tier: 'main', wlDelta: 0.15 },
        synthetic_gamma: { tier: 'muted' },
      },
    };

    const codeA = encodePoolCode(firstOrder, VALID_HERO_IDS);
    const codeB = encodePoolCode(secondOrder, VALID_HERO_IDS);
    const pureCodeA = encodePoolCodePure(firstOrder, VALID_HERO_IDS);
    const pureCodeB = encodePoolCodePure(secondOrder, VALID_HERO_IDS);
    expect(codeA).toBe(codeB);
    expect(pureCodeA).toBe(codeA);
    expect(pureCodeB).toBe(codeB);
    expect(codeA).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(codeA).not.toMatch(/[+/=]/);

    const expectedDecoded = {
      ok: true as const,
      payload: {
        version: 1 as const,
        entries: {
          synthetic_alpha: { tier: 'main' as const, wlDelta: 0.15 },
          synthetic_beta: { tier: 'comfort' as const, wlDelta: -0.15 },
          synthetic_delta: { tier: 'unfamiliar' as const, wlDelta: 0 },
          synthetic_epsilon: { tier: 'main' as const },
          synthetic_gamma: { tier: 'muted' as const },
        },
      },
    };
    expect(decodePoolCode(codeA, VALID_HERO_IDS)).toEqual(expectedDecoded);
    expect(decodePoolCodePure(codeA, VALID_HERO_IDS)).toEqual(expectedDecoded);

    // Ensure Base64URL character mapping (`+` -> `-`, `/` -> `_`) is exercised.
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
    const urlCharCode = encodePoolCodePure(urlCharPayload, urlCharHeroIds);
    expect(encodePoolCode(urlCharPayload, urlCharHeroIds)).toBe(urlCharCode);
    expect(urlCharCode).toContain('-');
    expect(urlCharCode).toContain('_');
    expect(urlCharCode).not.toMatch(/[+/=]/);
    expect(decodePoolCodePure(urlCharCode, urlCharHeroIds)).toEqual({
      ok: true,
      payload: urlCharPayload,
    });
    expect(decodePoolCode(urlCharCode, urlCharHeroIds)).toEqual({
      ok: true,
      payload: urlCharPayload,
    });
  });

  it('rejects empty, non-Base64URL, overlong, and malformed-length inputs before calling atob', () => {
    const atobSpy = vi.spyOn(globalThis, 'atob');
    try {
      const invalidCases: Array<
        [string, 'INVALID_CHARSET' | 'ENCODED_TOO_LONG' | 'INVALID_BASE64']
      > = [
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
        const pureResult = decodePoolCodePure(input, VALID_HERO_IDS);
        const zodResult = decodePoolCode(input, VALID_HERO_IDS);
        expect(pureResult).toEqual(zodResult);
        expect(pureResult.ok).toBe(false);
        if (!pureResult.ok) {
          expect(pureResult.code).toBe(expectedCode);
        }
      }

      expect(atobSpy).not.toHaveBeenCalled();
    } finally {
      atobSpy.mockRestore();
    }
  });

  it('enforces the 4096-byte payload cap and 5464-char boundary before UTF-8 decoding and rejects invalid UTF-8 and Base64 errors', () => {
    const prefix = '{"version":1,"entries":{"synthetic_';
    const suffix = '":{"tier":"main"}}}';
    const heroId4096 = `synthetic_${'x'.repeat(MAX_POOL_PAYLOAD_BYTES - prefix.length - suffix.length)}`;
    const heroId4097 = `${heroId4096}x`;
    const heroIds = new Set([heroId4096, heroId4097]);

    const payload4096: PoolPayload = {
      version: 1,
      entries: { [heroId4096]: { tier: 'main' } },
    };
    const encoded4096 = encodePoolCodePure(payload4096, heroIds);
    expect(encodePoolCode(payload4096, heroIds)).toBe(encoded4096);
    expect(encoded4096.length).toBeLessThanOrEqual(MAX_POOL_ENCODED_LENGTH);
    expect(decodePoolCodePure(encoded4096, heroIds)).toEqual({
      ok: true,
      payload: payload4096,
    });
    expect(decodePoolCode(encoded4096, heroIds)).toEqual({
      ok: true,
      payload: payload4096,
    });

    const payload4097: PoolPayload = {
      version: 1,
      entries: { [heroId4097]: { tier: 'main' } },
    };
    expect(() => encodePoolCodePure(payload4097, heroIds)).toThrow(/4096/);
    expect(() => encodePoolCode(payload4097, heroIds)).toThrow(/4096/);

    // 4097 bytes of invalid UTF-8 (0xff) produces 5463 unpadded chars (<= 5464),
    // and 5464 chars of 'a' decodes to 4098 bytes (> 4096); both must fail
    // with PAYLOAD_TOO_LARGE before TextDecoder.decode is called.
    const oversizedInvalidUtf8 = new Uint8Array(MAX_POOL_PAYLOAD_BYTES + 1).fill(0xff);
    const oversizedCode = encodeRawBytesToBase64Url(oversizedInvalidUtf8);
    expect(oversizedCode.length).toBeLessThanOrEqual(MAX_POOL_ENCODED_LENGTH);
    const boundary5464Code = 'a'.repeat(MAX_POOL_ENCODED_LENGTH);

    const decodeSpy = vi.spyOn(TextDecoder.prototype, 'decode');
    try {
      for (const candidate of [oversizedCode, boundary5464Code]) {
        const pureResult = decodePoolCodePure(candidate, heroIds);
        const zodResult = decodePoolCode(candidate, heroIds);
        expect(pureResult).toEqual(zodResult);
        expect(pureResult.ok).toBe(false);
        if (!pureResult.ok) {
          expect(pureResult.code).toBe('PAYLOAD_TOO_LARGE');
        }
      }
      expect(decodeSpy).not.toHaveBeenCalled();
    } finally {
      decodeSpy.mockRestore();
    }

    const shortInvalidUtf8 = encodeRawBytesToBase64Url(
      new Uint8Array([0xff, 0xfe, 0xfd]),
    );
    const pureUtf8 = decodePoolCodePure(shortInvalidUtf8, VALID_HERO_IDS);
    const zodUtf8 = decodePoolCode(shortInvalidUtf8, VALID_HERO_IDS);
    expect(pureUtf8).toEqual(zodUtf8);
    expect(pureUtf8.ok).toBe(false);
    if (!pureUtf8.ok) {
      expect(pureUtf8.code).toBe('INVALID_UTF8');
    }

    const atobSpy = vi.spyOn(globalThis, 'atob').mockImplementation(() => {
      throw new DOMException('Invalid character', 'InvalidCharacterError');
    });
    try {
      const pureB64 = decodePoolCodePure('abcd', VALID_HERO_IDS);
      const zodB64 = decodePoolCode('abcd', VALID_HERO_IDS);
      expect(pureB64).toEqual(zodB64);
      expect(pureB64.ok).toBe(false);
      if (!pureB64.ok) {
        expect(pureB64.code).toBe('INVALID_BASE64');
      }
    } finally {
      atobSpy.mockRestore();
    }
  });

  it('rejects malformed JSON and forbidden prototype-pollution keys on decode and encode with exact parity', () => {
    const badJsonCases = ['{not-json', '{'];
    for (const rawJson of badJsonCases) {
      const code = encodeRawJsonToBase64Url(rawJson);
      const pureResult = decodePoolCodePure(code, VALID_HERO_IDS);
      const zodResult = decodePoolCode(code, VALID_HERO_IDS);
      expect(pureResult).toEqual(zodResult);
      expect(pureResult.ok).toBe(false);
      if (!pureResult.ok) {
        expect(pureResult.code).toBe('INVALID_JSON');
      }
    }

    const forbiddenJsonPayloads = [
      '{"version":1,"entries":{},"__proto__":{"polluted":true}}',
      '{"version":1,"entries":{},"constructor":{"polluted":true}}',
      '{"version":1,"entries":{},"prototype":{"polluted":true}}',
      '{"version":1,"entries":{"__proto__":{"tier":"main"}}}',
      '{"version":1,"entries":{"constructor":{"tier":"main"}}}',
      '{"version":1,"entries":{"prototype":{"tier":"main"}}}',
      '{"version":1,"entries":{"synthetic_alpha":{"tier":"main","__proto__":{"polluted":true}}}}',
      '{"version":1,"entries":{"synthetic_alpha":{"tier":"main","nested":{"constructor":{"x":1}}}}}',
      '{"version":1,"entries":{"\\u005f\\u005fproto\\u005f\\u005f":{"tier":"main"}}}',
      '{"version":1,"entries":{"synthetic_alpha":{"tier":"main","extra":{"__proto__":{"polluted":true}}}}}',
    ];

    for (const rawJson of forbiddenJsonPayloads) {
      const code = encodeRawJsonToBase64Url(rawJson);
      const pureResult = decodePoolCodePure(code, VALID_HERO_IDS);
      const zodResult = decodePoolCode(code, VALID_HERO_IDS);
      expect(pureResult).toEqual(zodResult);
      expect(pureResult.ok).toBe(false);
      if (!pureResult.ok) {
        expect(pureResult.code).toBe('FORBIDDEN_KEY');
      }
    }

    for (const key of ['__proto__', 'constructor', 'prototype'] as const) {
      for (const enumerable of [true, false]) {
        const rootPoison: Record<string, unknown> = { version: 1, entries: {} };
        Object.defineProperty(rootPoison, key, {
          value: { polluted: true },
          enumerable,
        });
        expect(() =>
          encodePoolCodePure(rootPoison as unknown as PoolPayload, VALID_HERO_IDS),
        ).toThrow(/forbidden/i);
        expect(() =>
          encodePoolCode(rootPoison as unknown as PoolPayload, VALID_HERO_IDS),
        ).toThrow(/forbidden/i);

        const entryMap: Record<string, unknown> = {};
        Object.defineProperty(entryMap, key, {
          value: { tier: 'main' },
          enumerable,
        });
        expect(() =>
          encodePoolCodePure(
            { version: 1, entries: entryMap } as unknown as PoolPayload,
            VALID_HERO_IDS,
          ),
        ).toThrow(/forbidden/i);
        expect(() =>
          encodePoolCode(
            { version: 1, entries: entryMap } as unknown as PoolPayload,
            VALID_HERO_IDS,
          ),
        ).toThrow(/forbidden/i);

        const nestedPoison: Record<string, unknown> = { tier: 'main' };
        Object.defineProperty(nestedPoison, key, {
          value: { polluted: true },
          enumerable,
        });
        expect(() =>
          encodePoolCodePure(
            {
              version: 1,
              entries: { synthetic_alpha: nestedPoison },
            } as unknown as PoolPayload,
            VALID_HERO_IDS,
          ),
        ).toThrow(/forbidden/i);
        expect(() =>
          encodePoolCode(
            {
              version: 1,
              entries: { synthetic_alpha: nestedPoison },
            } as unknown as PoolPayload,
            VALID_HERO_IDS,
          ),
        ).toThrow(/forbidden/i);
      }
    }
  });

  it('rejects schema-invalid, non-enumerable extra, and non-finite wlDelta payloads with exact parity', () => {
    const invalidJsonPayloads = [
      'null',
      '[]',
      '123',
      '"hello"',
      'true',
      '{"version":2,"entries":{}}',
      '{"version":"1","entries":{}}',
      '{"entries":{}}',
      '{"version":1}',
      '{"version":1,"entries":[]}',
      '{"version":1,"entries":null}',
      '{"version":1,"entries":{},"extra":true}',
      '{"version":1,"entries":{"synthetic_alpha":null}}',
      '{"version":1,"entries":{"synthetic_alpha":[]}}',
      '{"version":1,"entries":{"synthetic_alpha":"main"}}',
      '{"version":1,"entries":{"synthetic_alpha":{}}}',
      '{"version":1,"entries":{"synthetic_alpha":{"tier":"main","extra":true}}}',
      '{"version":1,"entries":{"synthetic_alpha":{"tier":"invalid_tier"}}}',
      '{"version":1,"entries":{"synthetic_alpha":{"tier":"main","wlDelta":null}}}',
      '{"version":1,"entries":{"synthetic_alpha":{"tier":"main","wlDelta":"0.03"}}}',
      '{"version":1,"entries":{"synthetic_alpha":{"tier":"main","wlDelta":true}}}',
      '{"version":1,"entries":{"synthetic_alpha":{"tier":"main","wlDelta":0.151}}}',
      '{"version":1,"entries":{"synthetic_alpha":{"tier":"main","wlDelta":-0.151}}}',
      '{"version":1,"entries":{"synthetic_alpha":{"tier":"main","wlDelta":1e309}}}',
      '{"version":1,"entries":{"synthetic_alpha":{"tier":"main","wlDelta":-1e309}}}',
      '{"version":1,"entries":{"":{"tier":"main"}}}',
    ];

    for (const rawJson of invalidJsonPayloads) {
      const code = encodeRawJsonToBase64Url(rawJson);
      const pureResult = decodePoolCodePure(code, VALID_HERO_IDS);
      const zodResult = decodePoolCode(code, VALID_HERO_IDS);
      expect(pureResult.ok).toBe(false);
      expect(zodResult.ok).toBe(false);
      if (!pureResult.ok && !zodResult.ok) {
        expect(pureResult.code).toBe('SCHEMA_INVALID');
        expect(zodResult.code).toBe('SCHEMA_INVALID');
      }
    }

    // Non-enumerable extra keys on root and entry must fail encode on both APIs.
    const nonEnumRoot: Record<string, unknown> = { version: 1, entries: {} };
    Object.defineProperty(nonEnumRoot, 'hidden', {
      value: true,
      enumerable: false,
    });
    expect(() =>
      encodePoolCodePure(nonEnumRoot as unknown as PoolPayload, VALID_HERO_IDS),
    ).toThrow(/invalid pool payload/i);
    expect(() =>
      encodePoolCode(nonEnumRoot as unknown as PoolPayload, VALID_HERO_IDS),
    ).toThrow(/invalid pool payload/i);

    const nonEnumEntry: Record<string, unknown> = { tier: 'main' };
    Object.defineProperty(nonEnumEntry, 'hidden', {
      value: 1,
      enumerable: false,
    });
    expect(() =>
      encodePoolCodePure(
        {
          version: 1,
          entries: { synthetic_alpha: nonEnumEntry },
        } as unknown as PoolPayload,
        VALID_HERO_IDS,
      ),
    ).toThrow(/invalid pool payload/i);
    expect(() =>
      encodePoolCode(
        {
          version: 1,
          entries: { synthetic_alpha: nonEnumEntry },
        } as unknown as PoolPayload,
        VALID_HERO_IDS,
      ),
    ).toThrow(/invalid pool payload/i);

    const nonEnumHeroMap: Record<string, unknown> = {};
    Object.defineProperty(nonEnumHeroMap, 'synthetic_alpha', {
      value: { tier: 'main' },
      enumerable: false,
    });
    expect(() =>
      encodePoolCodePure(
        { version: 1, entries: nonEnumHeroMap } as unknown as PoolPayload,
        VALID_HERO_IDS,
      ),
    ).toThrow(/invalid pool payload/i);
    expect(() =>
      encodePoolCode(
        { version: 1, entries: nonEnumHeroMap } as unknown as PoolPayload,
        VALID_HERO_IDS,
      ),
    ).toThrow(/invalid pool payload/i);

    for (const badDelta of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      0.16,
      -0.16,
    ]) {
      expect(() =>
        encodePoolCodePure(
          {
            version: 1,
            entries: { synthetic_alpha: { tier: 'main', wlDelta: badDelta } },
          },
          VALID_HERO_IDS,
        ),
      ).toThrow();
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
      encodePoolCodePure(
        { version: 2 as unknown as 1, entries: {} },
        VALID_HERO_IDS,
      ),
    ).toThrow();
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
      const code = encodeRawJsonToBase64Url(rawJson);
      const pureResult = decodePoolCodePure(code, VALID_HERO_IDS);
      const zodResult = decodePoolCode(code, VALID_HERO_IDS);
      expect(pureResult).toEqual(zodResult);
      expect(pureResult.ok).toBe(false);
      if (!pureResult.ok) {
        expect(pureResult.code).toBe('UNKNOWN_HERO_ID');
      }

      expect(() =>
        encodePoolCodePure(
          {
            version: 1,
            entries: { [heroId]: { tier: 'main' } },
          },
          VALID_HERO_IDS,
        ),
      ).toThrow(/unknown hero id/i);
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

    const _requireValidHeroIdsCompileCheck = (
      payload: PoolPayload,
      code: string,
    ) => {
      // @ts-expect-error validHeroIds is required on encodePoolCode
      encodePoolCode(payload);
      // @ts-expect-error validHeroIds is required on decodePoolCode
      decodePoolCode(code);
      // @ts-expect-error validHeroIds is required on encodePoolCodePure
      encodePoolCodePure(payload);
      // @ts-expect-error validHeroIds is required on decodePoolCodePure
      decodePoolCodePure(code);
    };
    expect(typeof _requireValidHeroIdsCompileCheck).toBe('function');
  });

  it('maintains parity for Object.create(null) root and entries including non-enumerable __proto__', () => {
    const nullEntry = Object.create(null) as { tier: 'main'; wlDelta: number };
    nullEntry.tier = 'main';
    nullEntry.wlDelta = 0.06;

    const nullEntries = Object.create(null) as Record<HeroId, typeof nullEntry>;
    nullEntries['synthetic_alpha'] = nullEntry;

    const nullRoot = Object.create(null) as PoolPayload;
    nullRoot.version = 1;
    nullRoot.entries = nullEntries;

    const pureCode = encodePoolCodePure(nullRoot, VALID_HERO_IDS);
    const zodCode = encodePoolCode(nullRoot, VALID_HERO_IDS);
    expect(pureCode).toBe(zodCode);

    const expected = {
      ok: true as const,
      payload: {
        version: 1 as const,
        entries: { synthetic_alpha: { tier: 'main' as const, wlDelta: 0.06 } },
      },
    };
    expect(decodePoolCodePure(pureCode, VALID_HERO_IDS)).toEqual(expected);
    expect(decodePoolCode(zodCode, VALID_HERO_IDS)).toEqual(expected);

    const poisonedRoot = Object.create(null) as Record<string, unknown>;
    poisonedRoot['version'] = 1;
    poisonedRoot['entries'] = Object.create(null);
    Object.defineProperty(poisonedRoot, '__proto__', {
      value: { polluted: true },
      enumerable: false,
    });
    expect(() =>
      encodePoolCodePure(poisonedRoot as unknown as PoolPayload, VALID_HERO_IDS),
    ).toThrow(/forbidden/i);
    expect(() =>
      encodePoolCode(poisonedRoot as unknown as PoolPayload, VALID_HERO_IDS),
    ).toThrow(/forbidden/i);

    const poisonedEntries = Object.create(null) as Record<string, unknown>;
    Object.defineProperty(poisonedEntries, '__proto__', {
      value: { tier: 'main' },
      enumerable: false,
    });
    const rootWithPoisonedEntries = Object.create(null) as Record<string, unknown>;
    rootWithPoisonedEntries['version'] = 1;
    rootWithPoisonedEntries['entries'] = poisonedEntries;
    expect(() =>
      encodePoolCodePure(
        rootWithPoisonedEntries as unknown as PoolPayload,
        VALID_HERO_IDS,
      ),
    ).toThrow(/forbidden/i);
    expect(() =>
      encodePoolCode(
        rootWithPoisonedEntries as unknown as PoolPayload,
        VALID_HERO_IDS,
      ),
    ).toThrow(/forbidden/i);
  });
});

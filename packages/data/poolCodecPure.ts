import type {
  HeroId,
  HeroPoolTier,
  PoolPayload,
  PoolPayloadEntry,
} from './types.ts';

export const MAX_POOL_ENCODED_LENGTH = 5464;
export const MAX_POOL_PAYLOAD_BYTES = 4096;

const BASE64URL_REGEX = /^[A-Za-z0-9_-]+$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_TIERS = new Set<string>(['main', 'comfort', 'unfamiliar', 'muted']);
const WL_DELTA_MIN = -0.15;
const WL_DELTA_MAX = 0.15;

export class ForbiddenKeyError extends Error {
  constructor(key: string) {
    super(`Forbidden key "${key}" detected in pool payload.`);
    this.name = 'ForbiddenKeyError';
  }
}

export type PoolDecodeErrorCode =
  | 'INVALID_CHARSET'
  | 'ENCODED_TOO_LONG'
  | 'INVALID_BASE64'
  | 'PAYLOAD_TOO_LARGE'
  | 'INVALID_UTF8'
  | 'INVALID_JSON'
  | 'FORBIDDEN_KEY'
  | 'SCHEMA_INVALID'
  | 'UNKNOWN_HERO_ID';

export type PoolDecodeResult =
  | { ok: true; payload: PoolPayload }
  | { ok: false; code: PoolDecodeErrorCode; message: string };

type SchemaValidationResult =
  | { ok: true; payload: PoolPayload }
  | { ok: false; message: string };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isHeroPoolTier(value: unknown): value is HeroPoolTier {
  return typeof value === 'string' && VALID_TIERS.has(value);
}

function assertNoForbiddenOwnKeys(
  value: unknown,
  seen = new WeakSet<object>(),
): void {
  if (typeof value !== 'object' || value === null || seen.has(value)) {
    return;
  }
  seen.add(value);
  for (const key of Object.getOwnPropertyNames(value)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new ForbiddenKeyError(key);
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor !== undefined && 'value' in descriptor) {
      assertNoForbiddenOwnKeys(descriptor.value, seen);
    }
  }
}

function validatePoolPayload(value: unknown): SchemaValidationResult {
  if (!isPlainObject(value)) {
    return { ok: false, message: 'Pool payload must be a plain object.' };
  }

  const rootKeys = Object.getOwnPropertyNames(value);
  let hasVersion = false;
  let hasEntries = false;
  for (const key of rootKeys) {
    if (!Object.prototype.propertyIsEnumerable.call(value, key)) {
      return {
        ok: false,
        message: `Pool payload contains non-enumerable key "${key}".`,
      };
    }
    if (key === 'version') {
      hasVersion = true;
    } else if (key === 'entries') {
      hasEntries = true;
    } else {
      return {
        ok: false,
        message: `Pool payload contains unexpected key "${key}".`,
      };
    }
  }

  if (!hasVersion || !hasEntries) {
    return {
      ok: false,
      message: 'Pool payload must contain "version" and "entries".',
    };
  }

  if (value['version'] !== 1) {
    return { ok: false, message: 'Pool payload version must be 1.' };
  }

  const rawEntries = value['entries'];
  if (!isPlainObject(rawEntries)) {
    return {
      ok: false,
      message: 'Pool payload "entries" must be a plain object.',
    };
  }

  for (const heroId of Object.getOwnPropertyNames(rawEntries)) {
    if (!Object.prototype.propertyIsEnumerable.call(rawEntries, heroId)) {
      return {
        ok: false,
        message: `Pool entries contains non-enumerable key "${heroId}".`,
      };
    }
    if (heroId.length < 1) {
      return {
        ok: false,
        message: 'Pool entry hero ID must be a non-empty string.',
      };
    }

    const rawEntry = rawEntries[heroId];
    if (!isPlainObject(rawEntry)) {
      return {
        ok: false,
        message: `Pool entry for "${heroId}" must be a plain object.`,
      };
    }

    let hasTier = false;
    let hasWlDelta = false;
    for (const entryKey of Object.getOwnPropertyNames(rawEntry)) {
      if (!Object.prototype.propertyIsEnumerable.call(rawEntry, entryKey)) {
        return {
          ok: false,
          message: `Pool entry for "${heroId}" contains non-enumerable key "${entryKey}".`,
        };
      }
      if (entryKey === 'tier') {
        hasTier = true;
      } else if (entryKey === 'wlDelta') {
        hasWlDelta = true;
      } else {
        return {
          ok: false,
          message: `Pool entry for "${heroId}" contains unexpected key "${entryKey}".`,
        };
      }
    }

    if (!hasTier || !isHeroPoolTier(rawEntry['tier'])) {
      return {
        ok: false,
        message: `Pool entry for "${heroId}" has an invalid tier.`,
      };
    }

    if (hasWlDelta) {
      const rawDelta = rawEntry['wlDelta'];
      if (
        rawDelta !== undefined &&
        (typeof rawDelta !== 'number' ||
          !Number.isFinite(rawDelta) ||
          rawDelta < WL_DELTA_MIN ||
          rawDelta > WL_DELTA_MAX)
      ) {
        return {
          ok: false,
          message: `Pool entry for "${heroId}" has an invalid wlDelta (must be finite within [-0.15, 0.15]).`,
        };
      }
    }
  }

  return { ok: true, payload: value as unknown as PoolPayload };
}

function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function findUnknownHeroId(
  entries: Record<HeroId, PoolPayloadEntry>,
  validHeroIds: ReadonlySet<HeroId>,
): HeroId | undefined {
  for (const heroId of Object.keys(entries)) {
    if (!validHeroIds.has(heroId)) {
      return heroId;
    }
  }
  return undefined;
}

function canonicalizePayload(payload: PoolPayload): PoolPayload {
  const sortedEntries = Object.create(null) as Record<HeroId, PoolPayloadEntry>;
  const heroIds = Object.keys(payload.entries).sort(compareCodeUnits);

  for (const heroId of heroIds) {
    if (!Object.hasOwn(payload.entries, heroId)) {
      continue;
    }
    const entry = payload.entries[heroId];
    if (entry !== undefined) {
      sortedEntries[heroId] =
        entry.wlDelta !== undefined
          ? { tier: entry.tier, wlDelta: entry.wlDelta }
          : { tier: entry.tier };
    }
  }

  return {
    version: payload.version,
    entries: sortedEntries,
  };
}

function bytesToBase64Url(bytes: Uint8Array): string {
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

function base64UrlToBytes(code: string): Uint8Array {
  const remainder = code.length % 4;
  const padding = remainder === 0 ? '' : '='.repeat(4 - remainder);
  const base64 = code.replace(/-/g, '+').replace(/_/g, '/') + padding;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodePoolCodePure(
  payload: PoolPayload,
  validHeroIds: ReadonlySet<HeroId>,
): string {
  assertNoForbiddenOwnKeys(payload);
  const validated = validatePoolPayload(payload);
  if (!validated.ok) {
    throw new Error(`Invalid pool payload: ${validated.message}`);
  }
  const unknownHeroId = findUnknownHeroId(validated.payload.entries, validHeroIds);
  if (unknownHeroId !== undefined) {
    throw new Error(`Unknown hero ID in pool payload: "${unknownHeroId}".`);
  }
  const canonical = canonicalizePayload(validated.payload);
  const bytes = new TextEncoder().encode(JSON.stringify(canonical));
  if (bytes.byteLength > MAX_POOL_PAYLOAD_BYTES) {
    throw new Error(
      `Pool payload exceeds maximum size of ${MAX_POOL_PAYLOAD_BYTES} bytes (got ${bytes.byteLength}).`,
    );
  }
  const encoded = bytesToBase64Url(bytes);
  if (encoded.length > MAX_POOL_ENCODED_LENGTH) {
    throw new Error(
      `Encoded pool code exceeds maximum length of ${MAX_POOL_ENCODED_LENGTH} characters (got ${encoded.length}).`,
    );
  }
  return encoded;
}

export function decodePoolCodePure(
  code: string,
  validHeroIds: ReadonlySet<HeroId>,
): PoolDecodeResult {
  if (typeof code !== 'string' || code.length === 0) {
    return {
      ok: false,
      code: 'INVALID_CHARSET',
      message: 'Pool code must be a non-empty Base64URL string.',
    };
  }
  if (code.length > MAX_POOL_ENCODED_LENGTH) {
    return {
      ok: false,
      code: 'ENCODED_TOO_LONG',
      message: `Pool code exceeds maximum length of ${MAX_POOL_ENCODED_LENGTH} characters.`,
    };
  }
  if (!BASE64URL_REGEX.test(code)) {
    return {
      ok: false,
      code: 'INVALID_CHARSET',
      message: 'Pool code contains characters outside Base64URL [A-Za-z0-9_-].',
    };
  }
  if (code.length % 4 === 1) {
    return {
      ok: false,
      code: 'INVALID_BASE64',
      message: 'Pool code has an invalid Base64URL length.',
    };
  }

  let bytes: Uint8Array;
  try {
    bytes = base64UrlToBytes(code);
  } catch {
    return {
      ok: false,
      code: 'INVALID_BASE64',
      message: 'Pool code could not be decoded as Base64URL.',
    };
  }

  if (bytes.byteLength > MAX_POOL_PAYLOAD_BYTES) {
    return {
      ok: false,
      code: 'PAYLOAD_TOO_LARGE',
      message: `Decoded pool payload exceeds maximum size of ${MAX_POOL_PAYLOAD_BYTES} bytes.`,
    };
  }

  let jsonText: string;
  try {
    jsonText = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return {
      ok: false,
      code: 'INVALID_UTF8',
      message: 'Decoded pool payload is not valid UTF-8.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText, (key, value: unknown) => {
      if (FORBIDDEN_KEYS.has(key)) {
        throw new ForbiddenKeyError(key);
      }
      return value;
    });
  } catch (error) {
    if (error instanceof ForbiddenKeyError) {
      return {
        ok: false,
        code: 'FORBIDDEN_KEY',
        message: error.message,
      };
    }
    return {
      ok: false,
      code: 'INVALID_JSON',
      message: 'Decoded pool payload is not valid JSON.',
    };
  }

  const validated = validatePoolPayload(parsed);
  if (!validated.ok) {
    return {
      ok: false,
      code: 'SCHEMA_INVALID',
      message: validated.message,
    };
  }

  const unknownHeroId = findUnknownHeroId(validated.payload.entries, validHeroIds);
  if (unknownHeroId !== undefined) {
    return {
      ok: false,
      code: 'UNKNOWN_HERO_ID',
      message: `Unknown hero ID in pool payload: "${unknownHeroId}".`,
    };
  }

  return { ok: true, payload: validated.payload };
}

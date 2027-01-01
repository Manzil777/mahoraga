import {
  decodePoolCodePure,
  encodePoolCodePure,
  MAX_POOL_ENCODED_LENGTH,
  MAX_POOL_PAYLOAD_BYTES,
  type PoolDecodeErrorCode,
  type PoolDecodeResult,
} from './poolCodecPure.ts';
import { PoolPayloadSchema } from './schemas.ts';
import type { HeroId, PoolPayload } from './types.ts';

export {
  MAX_POOL_ENCODED_LENGTH,
  MAX_POOL_PAYLOAD_BYTES,
  type PoolDecodeErrorCode,
  type PoolDecodeResult,
};

export function encodePoolCode(
  payload: PoolPayload,
  validHeroIds: ReadonlySet<HeroId>,
): string {
  const encoded = encodePoolCodePure(payload, validHeroIds);
  const parsed = PoolPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((issue) => issue.message).join('; ');
    throw new Error(`Invalid pool payload: ${detail}`);
  }
  return encoded;
}

export function decodePoolCode(
  code: string,
  validHeroIds: ReadonlySet<HeroId>,
): PoolDecodeResult {
  const result = decodePoolCodePure(code, validHeroIds);
  if (!result.ok) {
    return result;
  }
  const schemaResult = PoolPayloadSchema.safeParse(result.payload);
  if (!schemaResult.success) {
    const detail = schemaResult.error.issues
      .map((issue) => issue.message)
      .join('; ');
    return {
      ok: false,
      code: 'SCHEMA_INVALID',
      message: detail || 'Decoded pool payload failed schema validation.',
    };
  }
  return { ok: true, payload: schemaResult.data };
}

# 12 — Pool Code Base64URL Codec (`v1.1-01`)

* **Type:** AFK
* **Branch:** `feat/12-pool-code-codec` (merge `--no-ff` into `integration/v1.1-core`)
* **User stories / requirements:** FR-7 (codec), PRD Sections 3, 6, 7.2 & 11C

## What to build

Add the versioned Base64URL Hero Pool codec at `packages/data/poolCodec.ts` (never in `packages/engine`), its pure types (`HeroPoolTier`, `PoolPayloadEntry`, `PoolPayload`) in `packages/data/types.ts`, its strict Zod schema (`PoolPayloadSchema`, `HeroPoolTierSchema`, `PoolPayloadEntrySchema`) in `packages/data/schemas.ts`, the `./poolCodec` export in `packages/data/package.json`, and unit/security tests in `packages/data/__tests__/poolCodec.test.ts`. Enforce the full PRD Section 7.2 security contract with zero new packages and require `validHeroIds: ReadonlySet<HeroId>` on both `encodePoolCode` and `decodePoolCode` so strict `HeroId` validation can never be skipped.

## Acceptance criteria

- [ ] Lives in `packages/data/poolCodec.ts` and is exported as `@mahoraga/data/poolCodec`; `packages/engine` remains zero-dependency with its 10 exports unchanged.
- [ ] `encodePoolCode(payload, validHeroIds)` and `decodePoolCode(code, validHeroIds)` both require `validHeroIds: ReadonlySet<HeroId>` (no optional default bypassing strict `HeroId` checking).
- [ ] Pre-decode check rejects empty input, non-Base64URL characters outside `/^[A-Za-z0-9_-]+$/`, malformed Base64 length (`length % 4 === 1`), and encoded length `> 5464` **before** calling `atob()`.
- [ ] Decodes Base64URL → padded standard Base64 → `atob()` → `Uint8Array`, asserts `bytes.byteLength <= 4096` **before** calling `new TextDecoder('utf-8', { fatal: true }).decode(bytes)`, and rejects invalid UTF-8 sequences cleanly.
- [ ] `JSON.parse` reviver rejects `'__proto__'`, `'constructor'`, and `'prototype'` keys at any depth (prototype-pollution defense) before Zod validation runs.
- [ ] Validates against strict Zod `PoolPayloadSchema` (`version: 1`, closed objects, `tier` in `'main' | 'comfort' | 'unfamiliar' | 'muted'`, optional finite `wlDelta` in `[-0.15, 0.15]`, every key present in `validHeroIds`).
- [ ] Deterministic encode (lexically sorted keys, unpadded Base64URL output) round-trips cleanly through `decodePoolCode`, including boundary `4096`-byte pass vs `4097`-byte rejection (even with invalid UTF-8 bytes) and `5464`-char vs `5465`-char rejection.
- [ ] `tsc -p tsconfig.json --noEmit`, `tsc -p packages/data/tsconfig.json --noEmit`, `tsc -p packages/engine/tsconfig.json --noEmit`, `eslint .`, `vitest run --maxWorkers=2`, fresh-context Verifier, and Judge pass before `--no-ff` merge into `integration/v1.1-core`.

## Blocked by

- Track A (`chore/polish-engine-validator`, merged into `main`)

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export interface DriftSourceItemInput {
  id: string;
  upstreamUrl: string;
  rawTooltip?: string;
  tooltipHash?: string;
}

export interface DriftSourceHeroInput {
  id: string;
  upstreamUrl: string;
}

export interface DriftFixtureBundle {
  sourceName: string;
  upstreamUrl: string;
  syncedAtUtc?: string;
  items: DriftSourceItemInput[];
  heroes: DriftSourceHeroInput[];
}

export interface DriftCachedItem {
  id: string;
  tooltipHash: string;
  upstreamUrl: string;
}

export interface DriftCachedHero {
  id: string;
  upstreamUrl: string;
}

export interface DriftItemsCacheFile {
  schemaVersion: 1;
  sourceName: string;
  upstreamUrl: string;
  syncedAtUtc: string;
  items: Record<string, DriftCachedItem>;
}

export interface DriftHeroesCacheFile {
  schemaVersion: 1;
  sourceName: string;
  upstreamUrl: string;
  syncedAtUtc: string;
  heroes: Record<string, DriftCachedHero>;
}

export interface SyncDataOptions {
  phase: string;
  cacheDir?: string;
  fixtureDir?: string;
  loadFixture?: () => DriftFixtureBundle | Promise<DriftFixtureBundle>;
}

export interface SyncDataResult {
  ok: boolean;
  skipped: boolean;
  errors: string[];
  notices: string[];
  itemsCount?: number;
  heroesCount?: number;
}

const DEFAULT_CACHE_DIR = resolve(import.meta.dirname, '.drift_cache');
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SHA256_HEX_RE = /^[0-9a-f]{64}$/i;

const HTML_ENTITY_MAP: Readonly<Record<string, string>> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
};

const HTML_ENTITY_RE = /&(?:nbsp|amp|lt|gt|quot|#39);/gi;

export function normalizeTooltip(raw: string): string {
  const withoutTags = raw.replace(/<[^>]*>/g, ' ');
  const decoded = withoutTags.replace(HTML_ENTITY_RE, (entity) => {
    const key = entity.toLowerCase();
    return Object.hasOwn(HTML_ENTITY_MAP, key) ? (HTML_ENTITY_MAP[key] ?? entity) : entity;
  });
  const withoutMarkdown = decoded
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, ' $1 ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, ' $1 ')
    .replace(/^\s*#{1,6}\s+/gm, ' ')
    .replace(/^\s*>\s*/gm, ' ')
    .replace(/~~|`|\*|(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu, '');

  return withoutMarkdown
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s%+\-/]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function hashTooltip(raw: string): string {
  return createHash('sha256').update(normalizeTooltip(raw), 'utf8').digest('hex');
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSafeId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value === value.trim() && !FORBIDDEN_KEYS.has(value);
}

function isValidHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidIsoTimestamp(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && !Number.isNaN(Date.parse(value));
}

function loadFixtureFromDir(fixtureDir: string): { data: unknown } | { error: string } {
  const fixturePath = resolve(fixtureDir, 'drift_fixture.json');
  if (!existsSync(fixturePath)) {
    return { error: `missing required drift fixture file at ${fixturePath}` };
  }
  try {
    return { data: JSON.parse(readFileSync(fixturePath, 'utf8')) as unknown };
  } catch {
    return { error: `invalid JSON in drift fixture file at ${fixturePath}` };
  }
}

function validateAndSanitizeFixture(
  raw: unknown,
): { itemsCache: DriftItemsCacheFile; heroesCache: DriftHeroesCacheFile } | { errors: string[] } {
  const errors: string[] = [];
  if (!isPlainObject(raw)) {
    return { errors: ['drift fixture root must be a JSON object'] };
  }

  const sourceName = raw.sourceName;
  if (typeof sourceName !== 'string' || sourceName.trim().length === 0) {
    errors.push('fixture sourceName must be a non-empty string');
  }

  const upstreamUrl = raw.upstreamUrl;
  if (!isValidHttpUrl(upstreamUrl)) {
    errors.push('fixture upstreamUrl must be a valid http(s) URL');
  }

  let syncedAtUtc: string;
  if (Object.hasOwn(raw, 'syncedAtUtc') && raw.syncedAtUtc !== undefined) {
    if (!isValidIsoTimestamp(raw.syncedAtUtc)) {
      errors.push('fixture syncedAtUtc must be a valid ISO timestamp');
      syncedAtUtc = '';
    } else {
      syncedAtUtc = raw.syncedAtUtc;
    }
  } else {
    syncedAtUtc = new Date().toISOString();
  }

  const rawItems = raw.items;
  const cachedItemsList: DriftCachedItem[] = [];
  if (!Array.isArray(rawItems)) {
    errors.push('fixture items must be an array');
  } else {
    const seenItemIds = new Set<string>();
    for (let i = 0; i < rawItems.length; i += 1) {
      const entry = rawItems[i];
      if (!isPlainObject(entry)) {
        errors.push(`fixture items[${i}] must be an object`);
        continue;
      }

      const id = entry.id;
      if (!isSafeId(id)) {
        errors.push(`fixture items[${i}].id must be a non-empty safe identifier`);
        continue;
      }
      if (seenItemIds.has(id)) {
        errors.push(`fixture items[${i}].id duplicate id "${id}"`);
        continue;
      }
      seenItemIds.add(id);

      const itemUrl = entry.upstreamUrl;
      if (!isValidHttpUrl(itemUrl)) {
        errors.push(`fixture items[${i}] (${id}).upstreamUrl must be a valid http(s) URL`);
      }

      const hasRawTooltip = Object.hasOwn(entry, 'rawTooltip') && entry.rawTooltip !== undefined;
      const hasTooltipHash = Object.hasOwn(entry, 'tooltipHash') && entry.tooltipHash !== undefined;
      let resolvedHash: string | null = null;

      if (hasRawTooltip) {
        if (typeof entry.rawTooltip !== 'string') {
          errors.push(`fixture items[${i}] (${id}).rawTooltip must be a string`);
        } else {
          resolvedHash = hashTooltip(entry.rawTooltip);
        }
      }

      if (hasTooltipHash) {
        if (typeof entry.tooltipHash !== 'string' || !SHA256_HEX_RE.test(entry.tooltipHash)) {
          errors.push(`fixture items[${i}] (${id}).tooltipHash must be a 64-character hex SHA-256 digest`);
        } else {
          const normalizedHash = entry.tooltipHash.toLowerCase();
          if (resolvedHash !== null && resolvedHash !== normalizedHash) {
            errors.push(`fixture items[${i}] (${id}) tooltipHash does not match normalized rawTooltip hash`);
          } else {
            resolvedHash = normalizedHash;
          }
        }
      }

      if (!hasRawTooltip && !hasTooltipHash) {
        errors.push(`fixture items[${i}] (${id}) must provide rawTooltip or tooltipHash`);
      }

      if (resolvedHash !== null && isValidHttpUrl(itemUrl)) {
        cachedItemsList.push({
          id,
          tooltipHash: resolvedHash,
          upstreamUrl: itemUrl,
        });
      }
    }
  }

  const rawHeroes = raw.heroes;
  const cachedHeroesList: DriftCachedHero[] = [];
  if (!Array.isArray(rawHeroes)) {
    errors.push('fixture heroes must be an array');
  } else {
    const seenHeroIds = new Set<string>();
    for (let i = 0; i < rawHeroes.length; i += 1) {
      const entry = rawHeroes[i];
      if (!isPlainObject(entry)) {
        errors.push(`fixture heroes[${i}] must be an object`);
        continue;
      }

      const id = entry.id;
      if (!isSafeId(id)) {
        errors.push(`fixture heroes[${i}].id must be a non-empty safe identifier`);
        continue;
      }
      if (seenHeroIds.has(id)) {
        errors.push(`fixture heroes[${i}].id duplicate id "${id}"`);
        continue;
      }
      seenHeroIds.add(id);

      const heroUrl = entry.upstreamUrl;
      if (!isValidHttpUrl(heroUrl)) {
        errors.push(`fixture heroes[${i}] (${id}).upstreamUrl must be a valid http(s) URL`);
        continue;
      }

      cachedHeroesList.push({ id, upstreamUrl: heroUrl });
    }
  }

  if (errors.length > 0 || typeof sourceName !== 'string' || !isValidHttpUrl(upstreamUrl)) {
    return { errors };
  }

  cachedItemsList.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  cachedHeroesList.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const itemsRecord: Record<string, DriftCachedItem> = {};
  for (const item of cachedItemsList) {
    itemsRecord[item.id] = item;
  }

  const heroesRecord: Record<string, DriftCachedHero> = {};
  for (const hero of cachedHeroesList) {
    heroesRecord[hero.id] = hero;
  }

  return {
    itemsCache: {
      schemaVersion: 1,
      sourceName,
      upstreamUrl,
      syncedAtUtc,
      items: itemsRecord,
    },
    heroesCache: {
      schemaVersion: 1,
      sourceName,
      upstreamUrl,
      syncedAtUtc,
      heroes: heroesRecord,
    },
  };
}

function writeCacheFilesAtomically(
  cacheDir: string,
  itemsCache: DriftItemsCacheFile,
  heroesCache: DriftHeroesCacheFile,
): void {
  mkdirSync(cacheDir, { recursive: true });
  const itemsTmpPath = resolve(cacheDir, `items_raw.json.tmp.${process.pid}`);
  const heroesTmpPath = resolve(cacheDir, `heroes_raw.json.tmp.${process.pid}`);
  const itemsPath = resolve(cacheDir, 'items_raw.json');
  const heroesPath = resolve(cacheDir, 'heroes_raw.json');
  const itemsBackupPath = resolve(cacheDir, `items_raw.json.bak.${process.pid}`);
  const hadItems = existsSync(itemsPath);
  let itemsRenamed = false;

  try {
    writeFileSync(itemsTmpPath, `${JSON.stringify(itemsCache, null, 2)}\n`, 'utf8');
    writeFileSync(heroesTmpPath, `${JSON.stringify(heroesCache, null, 2)}\n`, 'utf8');
    if (hadItems) {
      copyFileSync(itemsPath, itemsBackupPath);
    }
    renameSync(itemsTmpPath, itemsPath);
    itemsRenamed = true;
    renameSync(heroesTmpPath, heroesPath);
  } catch (err) {
    if (itemsRenamed) {
      if (hadItems && existsSync(itemsBackupPath)) {
        renameSync(itemsBackupPath, itemsPath);
      } else {
        rmSync(itemsPath, { force: true });
      }
    }
    throw err;
  } finally {
    rmSync(itemsTmpPath, { force: true });
    rmSync(heroesTmpPath, { force: true });
    rmSync(itemsBackupPath, { force: true });
  }
}

export async function syncV11DriftCache(options: SyncDataOptions): Promise<SyncDataResult> {
  if (options.phase === 'v1.0') {
    return {
      ok: true,
      skipped: true,
      errors: [],
      notices: ['no-op: --phase=v1.0 uses committed seed files only'],
    };
  }

  if (options.phase !== 'v1.1') {
    return {
      ok: false,
      skipped: false,
      errors: [`unsupported phase "${options.phase}" (supported phases: v1.0, v1.1)`],
      notices: [],
    };
  }

  if (!options.loadFixture && !options.fixtureDir) {
    return {
      ok: false,
      skipped: false,
      errors: [
        'live network sync is deferred to v1.1-05; pass --fixture-dir or loadFixture for offline --phase=v1.1 sync',
      ],
      notices: [],
    };
  }

  let rawFixture: unknown;
  if (options.loadFixture) {
    try {
      rawFixture = await options.loadFixture();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'unknown error';
      return {
        ok: false,
        skipped: false,
        errors: [`failed to load drift fixture: ${message}`],
        notices: [],
      };
    }
  } else if (options.fixtureDir) {
    const loaded = loadFixtureFromDir(options.fixtureDir);
    if ('error' in loaded) {
      return {
        ok: false,
        skipped: false,
        errors: [loaded.error],
        notices: [],
      };
    }
    rawFixture = loaded.data;
  }

  const sanitized = validateAndSanitizeFixture(rawFixture);
  if ('errors' in sanitized) {
    return {
      ok: false,
      skipped: false,
      errors: sanitized.errors,
      notices: [],
    };
  }

  const cacheDir = options.cacheDir ?? DEFAULT_CACHE_DIR;
  try {
    writeCacheFilesAtomically(cacheDir, sanitized.itemsCache, sanitized.heroesCache);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unknown write error';
    return {
      ok: false,
      skipped: false,
      errors: [`failed to write drift cache files: ${message}`],
      notices: [],
    };
  }

  return {
    ok: true,
    skipped: false,
    errors: [],
    notices: [`wrote drift cache to ${cacheDir}`],
    itemsCount: Object.keys(sanitized.itemsCache.items).length,
    heroesCount: Object.keys(sanitized.heroesCache.heroes).length,
  };
}

function parseArgs(argv: string[]): SyncDataOptions | { error: string } {
  let phase = 'v1.0';
  let cacheDir: string | undefined;
  let fixtureDir: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg) continue;
    if (arg.startsWith('--phase=')) {
      phase = arg.slice('--phase='.length);
      if (!phase) return { error: 'flag --phase requires a value' };
    } else if (arg === '--phase') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) return { error: 'flag --phase requires a value' };
      phase = next;
      i += 1;
    } else if (arg.startsWith('--cache-dir=')) {
      const value = arg.slice('--cache-dir='.length);
      if (!value) return { error: 'flag --cache-dir requires a value' };
      cacheDir = resolve(value);
    } else if (arg === '--cache-dir') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) return { error: 'flag --cache-dir requires a value' };
      cacheDir = resolve(next);
      i += 1;
    } else if (arg.startsWith('--fixture-dir=')) {
      const value = arg.slice('--fixture-dir='.length);
      if (!value) return { error: 'flag --fixture-dir requires a value' };
      fixtureDir = resolve(value);
    } else if (arg === '--fixture-dir') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) return { error: 'flag --fixture-dir requires a value' };
      fixtureDir = resolve(next);
      i += 1;
    } else {
      return { error: `unknown CLI flag "${arg}"` };
    }
  }

  return {
    phase,
    ...(cacheDir ? { cacheDir } : {}),
    ...(fixtureDir ? { fixtureDir } : {}),
  };
}

const isCliEntry =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isCliEntry) {
  const args = parseArgs(process.argv.slice(2));
  if ('error' in args) {
    console.error(`ERROR: ${args.error}`);
    process.exit(1);
  }
  const result = await syncV11DriftCache(args);
  for (const notice of result.notices) {
    console.log(notice);
  }
  if (!result.ok) {
    for (const error of result.errors) {
      console.error(`ERROR: ${error}`);
    }
    console.error(`Drift sync FAILED (${result.errors.length} error(s)).`);
    process.exit(1);
  }
  if (result.skipped) {
    console.log(`Drift sync SKIPPED (--phase=${args.phase}).`);
  } else {
    console.log(
      `Drift sync PASSED (--phase=${args.phase}, items=${result.itemsCount ?? 0}, heroes=${result.heroesCount ?? 0}).`,
    );
  }
}

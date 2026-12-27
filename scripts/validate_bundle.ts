import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  EmblemsFileSchema,
  HeroesFileSchema,
  ItemAffinitySchema,
  ItemsFileSchema,
  OverridesFileSchema,
  PatchMetaSchema,
  RulesBundleSchema,
  SpellsFileSchema,
} from '../packages/data/schemas.ts';
import type { ArchetypeDef, ItemTagEntry } from '../packages/data/types.ts';
import {
  ARCHETYPES,
  RUSH_COMPONENTS_BY_CLASS,
} from '../packages/engine/archetypes.ts';

interface SafeParseIssue {
  path: ReadonlyArray<PropertyKey>;
  message: string;
}

interface SafeParseSchema<T> {
  safeParse(
    input: unknown,
  ): { success: true; data: T } | { success: false; error: { issues: ReadonlyArray<SafeParseIssue> } };
}

export const SVG_MAX_BYTES = 40 * 1024;
const DEFAULT_DRIFT_CACHE_DIR = resolve(import.meta.dirname, '.drift_cache');
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SHA256_HEX_RE = /^[0-9a-f]{64}$/i;
const KNOWN_RUSH_COMPONENTS = [
  'magic_blade',
  'silence_robe',
  'steel_legplates',
  'dreadnaught_armor',
] as const;

export type DriftIssueKind =
  | 'tooltip_hash_drift'
  | 'new_upstream_item'
  | 'missing_upstream_item'
  | 'new_upstream_hero'
  | 'missing_upstream_hero';

export interface DriftIssueEntry {
  kind: DriftIssueKind;
  itemId?: string;
  heroId?: string;
  oldTooltipHash?: string;
  newTooltipHash?: string;
  upstreamUrl: string;
  filesToReview: string[];
}

export interface ValidateBundleOptions {
  phase: string;
  svgAssetPath?: string;
  withAssets?: boolean;
  archetypes?: readonly ArchetypeDef[];
  rushComponentIds?: readonly string[];
  driftCacheDir?: string;
}

export interface ValidateBundleResult {
  ok: boolean;
  errors: string[];
  notices: string[];
  driftIssues?: DriftIssueEntry[];
}

interface ParsedItemsDriftCache {
  upstreamUrl: string;
  items: Record<string, { id: string; tooltipHash: string; upstreamUrl: string }>;
}

interface ParsedHeroesDriftCache {
  upstreamUrl: string;
  heroes: Record<string, { id: string; upstreamUrl: string }>;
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

function loadDriftCacheJson(driftCacheDir: string, file: string, errors: string[]): unknown {
  const fullPath = resolve(driftCacheDir, file);
  if (!existsSync(fullPath)) {
    errors.push(`${file}: missing required drift cache file at ${fullPath}`);
    return null;
  }
  try {
    return JSON.parse(readFileSync(fullPath, 'utf8')) as unknown;
  } catch {
    errors.push(`${file}: invalid JSON`);
    return null;
  }
}

function parseDriftCacheHeader(
  file: string,
  raw: unknown,
  collectionKey: 'items' | 'heroes',
  errors: string[],
): { upstreamUrl: string; collection: Record<string, unknown> } | null {
  if (!isPlainObject(raw)) {
    errors.push(`${file}: drift cache root must be a JSON object`);
    return null;
  }

  let valid = true;
  if (raw.schemaVersion !== 1) {
    errors.push(`${file}: [schemaVersion] expected 1`);
    valid = false;
  }
  if (typeof raw.sourceName !== 'string' || raw.sourceName.trim().length === 0) {
    errors.push(`${file}: [sourceName] must be a non-empty string`);
    valid = false;
  }
  if (!isValidHttpUrl(raw.upstreamUrl)) {
    errors.push(`${file}: [upstreamUrl] must be a valid http(s) URL`);
    valid = false;
  }
  if (!isValidIsoTimestamp(raw.syncedAtUtc)) {
    errors.push(`${file}: [syncedAtUtc] must be a valid ISO timestamp`);
    valid = false;
  }

  const collection = Object.hasOwn(raw, collectionKey) ? raw[collectionKey] : undefined;
  if (!isPlainObject(collection)) {
    errors.push(`${file}: [${collectionKey}] must be a JSON object`);
    return null;
  }
  if (!valid || !isValidHttpUrl(raw.upstreamUrl)) return null;
  return { upstreamUrl: raw.upstreamUrl, collection };
}

function loadItemsDriftCache(driftCacheDir: string, errors: string[]): ParsedItemsDriftCache | null {
  const file = 'items_raw.json';
  const raw = loadDriftCacheJson(driftCacheDir, file, errors);
  if (raw === null) return null;

  const header = parseDriftCacheHeader(file, raw, 'items', errors);
  if (!header) return null;

  const startErrors = errors.length;
  const items: Record<string, { id: string; tooltipHash: string; upstreamUrl: string }> = {};
  for (const key of Object.keys(header.collection)) {
    if (!isSafeId(key)) {
      errors.push(`${file}: [items] forbidden or invalid item key`);
      continue;
    }
    const entry = header.collection[key];
    if (!isPlainObject(entry)) {
      errors.push(`${file}: [items.${key}] must be a JSON object`);
      continue;
    }
    if (Object.hasOwn(entry, 'rawTooltip')) {
      errors.push(`${file}: [items.${key}] forbidden field "rawTooltip" is not permitted in drift cache`);
      continue;
    }
    if (entry.id !== key) {
      errors.push(`${file}: [items.${key}] record key does not match entry id`);
      continue;
    }
    if (typeof entry.tooltipHash !== 'string' || !SHA256_HEX_RE.test(entry.tooltipHash)) {
      errors.push(`${file}: [items.${key}.tooltipHash] must be a 64-character hex SHA-256 digest`);
      continue;
    }
    if (!isValidHttpUrl(entry.upstreamUrl)) {
      errors.push(`${file}: [items.${key}.upstreamUrl] must be a valid http(s) URL`);
      continue;
    }
    items[key] = {
      id: key,
      tooltipHash: entry.tooltipHash.toLowerCase(),
      upstreamUrl: entry.upstreamUrl,
    };
  }

  return errors.length === startErrors ? { upstreamUrl: header.upstreamUrl, items } : null;
}

function loadHeroesDriftCache(driftCacheDir: string, errors: string[]): ParsedHeroesDriftCache | null {
  const file = 'heroes_raw.json';
  const raw = loadDriftCacheJson(driftCacheDir, file, errors);
  if (raw === null) return null;

  const header = parseDriftCacheHeader(file, raw, 'heroes', errors);
  if (!header) return null;

  const startErrors = errors.length;
  const heroes: Record<string, { id: string; upstreamUrl: string }> = {};
  for (const key of Object.keys(header.collection)) {
    if (!isSafeId(key)) {
      errors.push(`${file}: [heroes] forbidden or invalid hero key`);
      continue;
    }
    const entry = header.collection[key];
    if (!isPlainObject(entry)) {
      errors.push(`${file}: [heroes.${key}] must be a JSON object`);
      continue;
    }
    if (Object.hasOwn(entry, 'rawTooltip')) {
      errors.push(`${file}: [heroes.${key}] forbidden field "rawTooltip" is not permitted in drift cache`);
      continue;
    }
    if (entry.id !== key) {
      errors.push(`${file}: [heroes.${key}] record key does not match entry id`);
      continue;
    }
    if (!isValidHttpUrl(entry.upstreamUrl)) {
      errors.push(`${file}: [heroes.${key}.upstreamUrl] must be a valid http(s) URL`);
      continue;
    }
    heroes[key] = {
      id: key,
      upstreamUrl: entry.upstreamUrl,
    };
  }

  return errors.length === startErrors ? { upstreamUrl: header.upstreamUrl, heroes } : null;
}

function formatZodIssues(file: string, issues: ReadonlyArray<SafeParseIssue>): string[] {
  return issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.map(String).join('.') : '<root>';
    return `${file}: [${path}] ${issue.message}`;
  });
}

export function formatDriftIssueMarkdown(issues: readonly DriftIssueEntry[]): string {
  if (issues.length === 0) return '';
  const escapeCell = (value: string): string =>
    value.replace(/[\r\n]+/g, ' ').replaceAll('|', '\\|').replaceAll('`', "'");
  const lines = [
    '### Drift Issues Detected',
    '',
    '| Kind | ID | Old Hash | New Hash | Upstream URL | Files to Review |',
    '| --- | --- | --- | --- | --- | --- |',
  ];
  for (const issue of issues) {
    const id = escapeCell(issue.itemId ?? issue.heroId ?? '-');
    const oldHash = issue.oldTooltipHash ? `\`${escapeCell(issue.oldTooltipHash)}\`` : '-';
    const newHash = issue.newTooltipHash ? `\`${escapeCell(issue.newTooltipHash)}\`` : '-';
    const url = escapeCell(issue.upstreamUrl);
    const files = issue.filesToReview.map((file) => `\`${escapeCell(file)}\``).join(', ');
    lines.push(`| \`${issue.kind}\` | \`${id}\` | ${oldHash} | ${newHash} | ${url} | ${files} |`);
  }
  return lines.join('\n');
}

function collectDriftIssues(
  items: Record<string, ItemTagEntry> | null,
  heroes: Record<string, { id: string }> | null,
  itemsCache: ParsedItemsDriftCache | null,
  heroesCache: ParsedHeroesDriftCache | null,
  errors: string[],
): DriftIssueEntry[] {
  const issues: DriftIssueEntry[] = [];

  if (items && itemsCache) {
    for (const itemId of Object.keys(items)) {
      if (!Object.hasOwn(items, itemId)) continue;
      const curated = items[itemId];
      if (!curated) continue;
      const oldTooltipHash = curated.verifiedTooltipHash.toLowerCase();
      if (!Object.hasOwn(itemsCache.items, itemId)) {
        issues.push({
          kind: 'missing_upstream_item',
          itemId,
          oldTooltipHash,
          upstreamUrl: itemsCache.upstreamUrl,
          filesToReview: [
            'packages/data/items_tags.json',
            'packages/data/item_affinity.json',
            'packages/data/overrides.json',
          ],
        });
        errors.push(`drift: missing_upstream_item "${itemId}" (${oldTooltipHash})`);
        continue;
      }
      const cached = itemsCache.items[itemId];
      if (!cached) continue;
      const newTooltipHash = cached.tooltipHash.toLowerCase();
      if (oldTooltipHash !== newTooltipHash) {
        issues.push({
          kind: 'tooltip_hash_drift',
          itemId,
          oldTooltipHash,
          newTooltipHash,
          upstreamUrl: cached.upstreamUrl,
          filesToReview: ['packages/data/items_tags.json'],
        });
        errors.push(`drift: tooltip_hash_drift "${itemId}" (${oldTooltipHash} -> ${newTooltipHash})`);
      }
    }

    for (const itemId of Object.keys(itemsCache.items)) {
      if (!Object.hasOwn(itemsCache.items, itemId)) continue;
      if (Object.hasOwn(items, itemId)) continue;
      const cached = itemsCache.items[itemId];
      if (!cached) continue;
      const newTooltipHash = cached.tooltipHash.toLowerCase();
      issues.push({
        kind: 'new_upstream_item',
        itemId,
        newTooltipHash,
        upstreamUrl: cached.upstreamUrl,
        filesToReview: ['packages/data/items_tags.json', 'packages/data/item_affinity.json'],
      });
      errors.push(`drift: new_upstream_item "${itemId}" (${newTooltipHash})`);
    }
  }

  if (heroes && heroesCache) {
    for (const heroId of Object.keys(heroes)) {
      if (!Object.hasOwn(heroes, heroId)) continue;
      if (!Object.hasOwn(heroesCache.heroes, heroId)) {
        issues.push({
          kind: 'missing_upstream_hero',
          heroId,
          upstreamUrl: heroesCache.upstreamUrl,
          filesToReview: ['packages/data/heroes.json', 'packages/data/overrides.json'],
        });
        errors.push(`drift: missing_upstream_hero "${heroId}"`);
      }
    }

    for (const heroId of Object.keys(heroesCache.heroes)) {
      if (!Object.hasOwn(heroesCache.heroes, heroId)) continue;
      if (Object.hasOwn(heroes, heroId)) continue;
      const cached = heroesCache.heroes[heroId];
      if (!cached) continue;
      issues.push({
        kind: 'new_upstream_hero',
        heroId,
        upstreamUrl: cached.upstreamUrl,
        filesToReview: ['packages/data/heroes.json', 'packages/data/overrides.json'],
      });
      errors.push(`drift: new_upstream_hero "${heroId}"`);
    }
  }

  issues.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind < b.kind ? -1 : 1;
    const idA = a.itemId ?? a.heroId ?? '';
    const idB = b.itemId ?? b.heroId ?? '';
    return idA < idB ? -1 : idA > idB ? 1 : 0;
  });

  return issues;
}

function loadAndParse<T>(
  dataDir: string,
  file: string,
  schema: SafeParseSchema<T>,
  errors: string[],
): T | null {
  const fullPath = resolve(dataDir, file);
  if (!existsSync(fullPath)) {
    errors.push(`${file}: missing required file at ${fullPath}`);
    return null;
  }

  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(fullPath, 'utf8'));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    errors.push(`${file}: invalid JSON (${message})`);
    return null;
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    errors.push(...formatZodIssues(file, parsed.error.issues));
    return null;
  }

  return parsed.data;
}

function checkRecordKeyMatches(
  file: string,
  map: Record<string, Record<string, unknown>>,
  idField: 'id' | 'heroId',
  errors: string[],
): void {
  for (const [key, entry] of Object.entries(map)) {
    if (entry[idField] !== key) {
      errors.push(
        `${file}: [${key}] record key "${key}" does not match ${idField} "${String(entry[idField])}"`,
      );
    }
  }
}

function checkItemBuildDag(
  items: Record<string, ItemTagEntry>,
  rushComponentIds: readonly string[],
  errors: string[],
): void {
  for (const item of Object.values(items)) {
    if (item.flags.includes('has_crit_stat') && item.goldenStaffInteraction === 'none') {
      errors.push(
        `items_tags.json: [${item.id}] flags includes "has_crit_stat" but goldenStaffInteraction is "none"`,
      );
    }

    const seenTargets = new Set<string>();
    for (const targetId of item.buildsInto) {
      if (seenTargets.has(targetId)) {
        errors.push(`items_tags.json: [${item.id}.buildsInto] duplicate target item "${targetId}"`);
        continue;
      }
      seenTargets.add(targetId);
      const target = items[targetId];
      if (!target) {
        errors.push(`items_tags.json: [${item.id}.buildsInto] unknown target item "${targetId}"`);
        continue;
      }
      if (target.tier <= item.tier) {
        errors.push(
          `items_tags.json: [${item.id}.buildsInto] invalid DAG edge to "${targetId}": target tier ${target.tier} must be > source tier ${item.tier}`,
        );
      }
    }
  }

  for (const rushId of rushComponentIds) {
    const item = items[rushId];
    if (!item) {
      errors.push(`items_tags.json: rush component "${rushId}" not found`);
      continue;
    }
    if (item.tier !== 2) {
      errors.push(
        `items_tags.json: [${rushId}] rush component must have tier 2 (got ${item.tier})`,
      );
    }
  }

  for (const knownRushId of KNOWN_RUSH_COMPONENTS) {
    if (rushComponentIds.includes(knownRushId)) continue;
    const item = items[knownRushId];
    if (item && item.tier !== 2) {
      errors.push(
        `items_tags.json: [${knownRushId}] rush component must have tier 2 (got ${item.tier})`,
      );
    }
  }
}

export function validateBundle(
  dataDir: string,
  options: ValidateBundleOptions,
): ValidateBundleResult {
  const errors: string[] = [];
  const notices: string[] = [];

  if (options.phase !== 'v1.0' && options.phase !== 'v1.1') {
    return {
      ok: false,
      errors: [`unsupported phase "${options.phase}" (supported phases: v1.0, v1.1)`],
      notices,
    };
  }

  const patchMeta = loadAndParse(dataDir, 'patch_meta.json', PatchMetaSchema, errors);
  const heroes = loadAndParse(dataDir, 'heroes.json', HeroesFileSchema, errors);
  const items = loadAndParse(dataDir, 'items_tags.json', ItemsFileSchema, errors);
  const itemAffinity = loadAndParse(dataDir, 'item_affinity.json', ItemAffinitySchema, errors);
  const emblems = loadAndParse(dataDir, 'emblems.json', EmblemsFileSchema, errors);
  const spells = loadAndParse(dataDir, 'spells.json', SpellsFileSchema, errors);
  const rules = loadAndParse(dataDir, 'rules.json', RulesBundleSchema, errors);
  const overrides = loadAndParse(dataDir, 'overrides.json', OverridesFileSchema, errors);

  if (patchMeta && patchMeta.phase !== options.phase) {
    notices.push(`patch_meta.json: phase is "${patchMeta.phase}" while validating --phase=${options.phase}`);
  }

  if (heroes) checkRecordKeyMatches('heroes.json', heroes, 'id', errors);
  if (items) checkRecordKeyMatches('items_tags.json', items, 'id', errors);
  if (emblems) checkRecordKeyMatches('emblems.json', emblems, 'id', errors);
  if (spells) checkRecordKeyMatches('spells.json', spells, 'id', errors);
  if (overrides) checkRecordKeyMatches('overrides.json', overrides, 'heroId', errors);

  if (items) {
    checkItemBuildDag(items, options.rushComponentIds ?? [], errors);
  }

  if (items && itemAffinity) {
    for (const itemId of Object.keys(itemAffinity)) {
      if (!items[itemId]) {
        errors.push(`item_affinity.json: [${itemId}] references unknown item "${itemId}"`);
      }
    }
  }

  if (heroes && spells) {
    for (const hero of Object.values(heroes)) {
      if (!spells[hero.defaultSpell]) {
        errors.push(
          `heroes.json: [${hero.id}.defaultSpell] unknown spell "${hero.defaultSpell}"`,
        );
      }
    }
  }

  if (heroes && emblems) {
    const tier1Ids = new Set<string>();
    const tier2Ids = new Set<string>();
    const tier3Ids = new Set<string>();
    for (const emblem of Object.values(emblems)) {
      for (const talent of emblem.tier1) tier1Ids.add(talent.id);
      for (const talent of emblem.tier2) tier2Ids.add(talent.id);
      for (const talent of emblem.tier3) tier3Ids.add(talent.id);
    }

    for (const hero of Object.values(heroes)) {
      if (!emblems[hero.emblemSetup.emblemId]) {
        errors.push(
          `heroes.json: [${hero.id}.emblemSetup.emblemId] unknown emblem "${hero.emblemSetup.emblemId}"`,
        );
      }
      if (!tier1Ids.has(hero.emblemSetup.tier1)) {
        errors.push(
          `heroes.json: [${hero.id}.emblemSetup.tier1] unknown tier1 talent "${hero.emblemSetup.tier1}"`,
        );
      }
      if (!tier2Ids.has(hero.emblemSetup.tier2)) {
        errors.push(
          `heroes.json: [${hero.id}.emblemSetup.tier2] unknown tier2 talent "${hero.emblemSetup.tier2}"`,
        );
      }
      if (!tier3Ids.has(hero.emblemSetup.tier3)) {
        errors.push(
          `heroes.json: [${hero.id}.emblemSetup.tier3] unknown tier3 talent "${hero.emblemSetup.tier3}"`,
        );
      }
    }
  }

  const ruleIds = new Set<string>();
  const allSeenRuleIds = new Set<string>();
  if (rules) {
    for (const rule of rules.rules) {
      if (allSeenRuleIds.has(rule.id)) {
        errors.push(`rules.json: duplicate rule id "${rule.id}"`);
      }
      allSeenRuleIds.add(rule.id);
      ruleIds.add(rule.id);
      if (rule.heroId && heroes && !heroes[rule.heroId]) {
        errors.push(`rules.json: [${rule.id}.heroId] unknown hero "${rule.heroId}"`);
      }
      if (rule.requiresBuiltItem && items && !items[rule.requiresBuiltItem]) {
        errors.push(
          `rules.json: [${rule.id}.requiresBuiltItem] unknown item "${rule.requiresBuiltItem}"`,
        );
      }
    }

    for (const [archetypeId, entries] of Object.entries(rules.archetypeBaselineRules)) {
      for (const entry of entries) {
        if (allSeenRuleIds.has(entry.id)) {
          errors.push(`rules.json: duplicate baseline rule id "${entry.id}"`);
        }
        allSeenRuleIds.add(entry.id);
        if (entry.archetypeId && entry.archetypeId !== archetypeId) {
          errors.push(
            `rules.json: [archetypeBaselineRules.${archetypeId}] rule "${entry.id}" declares mismatched archetypeId "${entry.archetypeId}"`,
          );
        }
        if (entry.heroId && heroes && !heroes[entry.heroId]) {
          errors.push(
            `rules.json: [archetypeBaselineRules.${archetypeId}.${entry.id}.heroId] unknown hero "${entry.heroId}"`,
          );
        }
        if (entry.requiresBuiltItem && items && !items[entry.requiresBuiltItem]) {
          errors.push(
            `rules.json: [archetypeBaselineRules.${archetypeId}.${entry.id}.requiresBuiltItem] unknown item "${entry.requiresBuiltItem}"`,
          );
        }
      }
    }
  }

  if (overrides) {
    for (const override of Object.values(overrides)) {
      if (heroes && !heroes[override.heroId]) {
        errors.push(`overrides.json: [${override.heroId}] unknown hero "${override.heroId}"`);
      }
      if (items) {
        if (override.forcedBoots) {
          const boot = items[override.forcedBoots];
          if (!boot) {
            errors.push(
              `overrides.json: [${override.heroId}.forcedBoots] unknown item "${override.forcedBoots}"`,
            );
          } else if (!boot.flags.includes('is_boots')) {
            errors.push(
              `overrides.json: [${override.heroId}.forcedBoots] item "${override.forcedBoots}" lacks "is_boots" flag`,
            );
          }
        }
        for (const coreId of override.coreOverrides ?? []) {
          if (!items[coreId]) {
            errors.push(
              `overrides.json: [${override.heroId}.coreOverrides] unknown item "${coreId}"`,
            );
          }
        }
        for (const bannedId of override.bannedItems ?? []) {
          if (!items[bannedId]) {
            errors.push(
              `overrides.json: [${override.heroId}.bannedItems] unknown item "${bannedId}"`,
            );
          }
        }
      }
      if (rules) {
        for (const ruleId of override.customRules ?? []) {
          if (!ruleIds.has(ruleId)) {
            if (allSeenRuleIds.has(ruleId)) {
              errors.push(
                `overrides.json: [${override.heroId}.customRules] "${ruleId}" references a baseline rule, not a rules[] RuleEntry.id`,
              );
            } else {
              errors.push(
                `overrides.json: [${override.heroId}.customRules] unknown RuleEntry.id "${ruleId}"`,
              );
            }
          }
        }
      }
    }
  }

  if (options.archetypes && items) {
    for (const archetype of options.archetypes) {
      const boot = items[archetype.defaultBoots];
      if (!boot) {
        errors.push(
          `archetypes: [${archetype.id}.defaultBoots] unknown item "${archetype.defaultBoots}"`,
        );
      } else if (!boot.flags.includes('is_boots')) {
        errors.push(
          `archetypes: [${archetype.id}.defaultBoots] item "${archetype.defaultBoots}" lacks "is_boots" flag`,
        );
      }
      for (const coreId of archetype.coreItems) {
        if (!items[coreId]) {
          errors.push(`archetypes: [${archetype.id}.coreItems] unknown item "${coreId}"`);
        }
      }
      for (const flexId of archetype.defaultFlexItems) {
        if (!items[flexId]) {
          errors.push(
            `archetypes: [${archetype.id}.defaultFlexItems] unknown item "${flexId}"`,
          );
        }
      }
    }
  }

  const svgPath =
    options.svgAssetPath ??
    resolve(import.meta.dirname, '../apps/web/src/graphics/svgBadges.ts');
  if (existsSync(svgPath)) {
    const sizeBytes = statSync(svgPath).size;
    if (sizeBytes >= SVG_MAX_BYTES) {
      errors.push(
        `assets: ${svgPath} is ${sizeBytes} bytes (must be < ${SVG_MAX_BYTES} bytes / 40 KB)`,
      );
    }
  } else if (options.withAssets) {
    errors.push(`assets: required SVG asset file missing at ${svgPath}`);
  } else {
    notices.push(`skipped: ${svgPath} not present (pass --with-assets to require it)`);
  }

  if (options.phase === 'v1.1') {
    const driftCacheDir = options.driftCacheDir ?? DEFAULT_DRIFT_CACHE_DIR;
    const itemsCache = loadItemsDriftCache(driftCacheDir, errors);
    const heroesCache = loadHeroesDriftCache(driftCacheDir, errors);
    const driftIssues = collectDriftIssues(items, heroes, itemsCache, heroesCache, errors);
    return { ok: errors.length === 0, errors, notices, driftIssues };
  }

  return { ok: errors.length === 0, errors, notices };
}

function parseArgs(argv: string[]): (ValidateBundleOptions & { dataDir: string }) | { error: string } {
  let phase = 'v1.0';
  let dataDir = resolve(import.meta.dirname, '../packages/data');
  let driftCacheDir: string | undefined;
  let withAssets = false;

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
    } else if (arg.startsWith('--data-dir=')) {
      const value = arg.slice('--data-dir='.length);
      if (!value) return { error: 'flag --data-dir requires a value' };
      dataDir = resolve(value);
    } else if (arg === '--data-dir') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) return { error: 'flag --data-dir requires a value' };
      dataDir = resolve(next);
      i += 1;
    } else if (arg.startsWith('--drift-cache-dir=')) {
      const value = arg.slice('--drift-cache-dir='.length);
      if (!value) return { error: 'flag --drift-cache-dir requires a value' };
      driftCacheDir = resolve(value);
    } else if (arg === '--drift-cache-dir') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        return { error: 'flag --drift-cache-dir requires a value' };
      }
      driftCacheDir = resolve(next);
      i += 1;
    } else if (arg === '--with-assets') {
      withAssets = true;
    } else {
      return { error: `unknown CLI flag "${arg}"` };
    }
  }

  return {
    phase,
    dataDir,
    withAssets,
    ...(driftCacheDir ? { driftCacheDir } : {}),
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
  const result = validateBundle(args.dataDir, {
    phase: args.phase,
    withAssets: args.withAssets,
    ...(args.driftCacheDir ? { driftCacheDir: args.driftCacheDir } : {}),
    archetypes: Object.values(ARCHETYPES),
    rushComponentIds: [
      ...new Set(Object.values(RUSH_COMPONENTS_BY_CLASS).flat()),
    ],
  });

  for (const notice of result.notices) {
    console.log(notice);
  }
  if (!result.ok) {
    for (const error of result.errors) {
      console.error(`ERROR: ${error}`);
    }
    if (args.phase === 'v1.1' && result.driftIssues && result.driftIssues.length > 0) {
      console.error(formatDriftIssueMarkdown(result.driftIssues));
    }
    console.error(`Bundle validation FAILED (${result.errors.length} error(s)).`);
    process.exit(1);
  }
  console.log(`Bundle validation PASSED (--phase=${args.phase}).`);
}

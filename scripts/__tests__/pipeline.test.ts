import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  makeSyntheticBundle,
  makeSyntheticHero,
  makeSyntheticItem,
  makeSyntheticOverride,
} from '../../packages/data/__tests__/fixtures/synthetic_bundle.ts';
import type { ArchetypeDef, DataBundle, PatchMeta } from '../../packages/data/types.ts';
import {
  type DriftFixtureBundle,
  hashTooltip,
  normalizeTooltip,
  syncV11DriftCache,
} from '../sync_data.ts';
import { formatDriftIssueMarkdown, validateBundle } from '../validate_bundle.ts';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'mahoraga-validate-'));
  tempDirs.push(dir);
  return dir;
}

function makePatchMeta(): PatchMeta {
  return {
    patchVersion: 'synthetic-0.0.1',
    syncedAtUtc: '2026-12-01T00:00:00.000Z',
    phase: 'v1.0',
    sources: [{ name: 'synthetic', status: 'ok' }],
  };
}

function writeJsonBundle(dir: string, bundle: DataBundle, patchMeta: PatchMeta = makePatchMeta()): void {
  writeFileSync(join(dir, 'patch_meta.json'), JSON.stringify(patchMeta));
  writeFileSync(join(dir, 'heroes.json'), JSON.stringify(bundle.heroes));
  writeFileSync(join(dir, 'items_tags.json'), JSON.stringify(bundle.items));
  writeFileSync(join(dir, 'item_affinity.json'), JSON.stringify(bundle.itemAffinity));
  writeFileSync(join(dir, 'emblems.json'), JSON.stringify(bundle.emblems));
  writeFileSync(join(dir, 'spells.json'), JSON.stringify(bundle.spells));
  writeFileSync(join(dir, 'rules.json'), JSON.stringify(bundle.rules));
  writeFileSync(join(dir, 'overrides.json'), JSON.stringify(bundle.overrides));
}

function makeValidSyntheticBundle(): DataBundle {
  const bundle = makeSyntheticBundle();
  bundle.overrides.syn_hero_alpha = makeSyntheticOverride({
    heroId: 'syn_hero_alpha',
    forcedBoots: 'syn_item_boots',
    coreOverrides: ['syn_item_blade'],
    bannedItems: [],
    customRules: ['syn_rule_custom'],
  });
  return bundle;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('validate_bundle --phase=v1.0', () => {
  it('fails loudly and names every missing JSON file in an empty directory', () => {
    const dir = createTempDir();
    const result = validateBundle(dir, { phase: 'v1.0' });

    expect(result.ok).toBe(false);
    for (const file of [
      'patch_meta.json',
      'heroes.json',
      'items_tags.json',
      'item_affinity.json',
      'emblems.json',
      'spells.json',
      'rules.json',
      'overrides.json',
    ]) {
      expect(result.errors.some((err) => err.includes(file) && err.includes('missing'))).toBe(true);
    }
  });

  it('passes offline on a valid synthetic bundle and skips absent SVG assets cleanly', () => {
    const dir = createTempDir();
    writeJsonBundle(dir, makeValidSyntheticBundle());

    const result = validateBundle(dir, {
      phase: 'v1.0',
      svgAssetPath: join(dir, 'missing_svgBadges.ts'),
    });

    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.notices.some((note) => note.includes('skipped'))).toBe(true);
  });

  it('reports Zod validation errors with file and issue path', () => {
    const dir = createTempDir();
    const bundle = makeValidSyntheticBundle();
    writeJsonBundle(dir, bundle);
    const badHeroes = {
      ...bundle.heroes,
      syn_hero_alpha: { ...bundle.heroes.syn_hero_alpha, squishiness: 9 },
    };
    writeFileSync(join(dir, 'heroes.json'), JSON.stringify(badHeroes));

    const result = validateBundle(dir, { phase: 'v1.0' });

    expect(result.ok).toBe(false);
    expect(result.errors.some((err) => err.includes('heroes.json') && err.includes('squishiness'))).toBe(true);
  });

  it('rejects broken buildsInto DAG edges where target.tier <= source.tier or target is missing', () => {
    const dir = createTempDir();
    const bundle = makeValidSyntheticBundle();
    bundle.items.syn_item_component = makeSyntheticItem({
      id: 'syn_item_component',
      tier: 3,
      flags: ['defensive'],
      buildsInto: ['syn_item_blade', 'syn_item_missing'],
    });
    writeJsonBundle(dir, bundle);

    const result = validateBundle(dir, { phase: 'v1.0' });

    expect(result.ok).toBe(false);
    expect(result.errors.some((err) => err.includes('syn_item_missing'))).toBe(true);
    expect(result.errors.some((err) => err.includes('buildsInto') && err.includes('tier'))).toBe(true);
  });

  it('rejects has_crit_stat contradicting goldenStaffInteraction === "none"', () => {
    const dir = createTempDir();
    const bundle = makeValidSyntheticBundle();
    bundle.items.syn_item_blade = makeSyntheticItem({
      id: 'syn_item_blade',
      tier: 3,
      flags: ['has_crit_stat'],
      goldenStaffInteraction: 'none',
    });
    writeJsonBundle(dir, bundle);

    const result = validateBundle(dir, { phase: 'v1.0' });

    expect(result.ok).toBe(false);
    expect(result.errors.some((err) => err.includes('has_crit_stat') && err.includes('goldenStaffInteraction'))).toBe(true);
  });

  it('rejects broken referential IDs including overrides.customRules and hero spells/emblems', () => {
    const dir = createTempDir();
    const bundle = makeValidSyntheticBundle();
    bundle.overrides.syn_hero_alpha = makeSyntheticOverride({
      heroId: 'syn_hero_alpha',
      forcedBoots: 'syn_item_blade',
      customRules: ['syn_rule_nonexistent'],
    });
    bundle.heroes.syn_hero_alpha = makeSyntheticHero({
      id: 'syn_hero_alpha',
      defaultSpell: 'syn_spell_missing',
    });
    writeJsonBundle(dir, bundle);

    const result = validateBundle(dir, { phase: 'v1.0' });

    expect(result.ok).toBe(false);
    expect(result.errors.some((err) => err.includes('syn_rule_nonexistent'))).toBe(true);
    expect(result.errors.some((err) => err.includes('forcedBoots') && err.includes('is_boots'))).toBe(true);
    expect(result.errors.some((err) => err.includes('syn_spell_missing'))).toBe(true);
  });

  it('rejects invalid archetype item IDs and non-tier-2 rush components when provided', () => {
    const dir = createTempDir();
    const bundle = makeValidSyntheticBundle();
    writeJsonBundle(dir, bundle);
    const badArchetype: ArchetypeDef = {
      id: 'mm_trinity',
      damageClass: 'physical',
      coreItems: ['syn_item_missing_core'],
      corePinPolicy: 'pin_all',
      defaultBoots: 'syn_item_blade',
      defaultFlexItems: ['syn_item_missing_flex'],
    };

    const result = validateBundle(dir, {
      phase: 'v1.0',
      archetypes: [badArchetype],
      rushComponentIds: ['syn_item_blade'],
    });

    expect(result.ok).toBe(false);
    expect(result.errors.some((err) => err.includes('syn_item_missing_core'))).toBe(true);
    expect(result.errors.some((err) => err.includes('defaultBoots') && err.includes('is_boots'))).toBe(true);
    expect(result.errors.some((err) => err.includes('syn_item_missing_flex'))).toBe(true);
    expect(result.errors.some((err) => err.includes('rush') && err.includes('tier'))).toBe(true);
  });

  it('enforces <40 KB SVG asset limit when --with-assets or asset file is present', () => {
    const dir = createTempDir();
    writeJsonBundle(dir, makeValidSyntheticBundle());
    const oversizedPath = join(dir, 'svgBadges.ts');
    writeFileSync(oversizedPath, 'x'.repeat(40 * 1024));

    const overResult = validateBundle(dir, { phase: 'v1.0', svgAssetPath: oversizedPath, withAssets: true });
    expect(overResult.ok).toBe(false);
    expect(overResult.errors.some((err) => err.includes('40 KB') || err.includes('40960'))).toBe(true);

    const missingResult = validateBundle(dir, {
      phase: 'v1.0',
      svgAssetPath: join(dir, 'absent.ts'),
      withAssets: true,
    });
    expect(missingResult.ok).toBe(false);
    expect(missingResult.errors.some((err) => err.includes('absent.ts'))).toBe(true);
  });

  it('validates the real apps/web/src/graphics/svgBadges.ts under 40 KB with --with-assets against a temp synthetic bundle', () => {
    const dir = createTempDir();
    writeJsonBundle(dir, makeValidSyntheticBundle());
    const svgAssetPath = resolve('apps/web/src/graphics/svgBadges.ts');

    expect(statSync(svgAssetPath).size).toBeLessThan(40 * 1024);

    const result = validateBundle(dir, {
      phase: 'v1.0',
      withAssets: true,
      svgAssetPath,
    });

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.notices.some((note) => note.includes('skipped:') && note.includes('svgBadges.ts'))).toBe(false);
  });

  it('exits non-zero via CLI when run against an empty data dir', { timeout: 15_000 }, () => {
    const dir = createTempDir();
    const scriptPath = resolve(import.meta.dirname, '../validate_bundle.ts');
    const tsxBin = resolve(import.meta.dirname, '../../node_modules/.bin/tsx');
    const proc = spawnSync(tsxBin, [scriptPath, '--phase=v1.0', '--data-dir', dir], {
      encoding: 'utf8',
    });

    expect(proc.status).toBe(1);
    expect(proc.stderr).toContain('patch_meta.json');
    expect(proc.stderr).toContain('heroes.json');
    expect(proc.stderr).toContain('items_tags.json');
  });

  it('exits non-zero via CLI when synthetic bundle lacks archetype or rush component IDs', { timeout: 15_000 }, () => {
    const dir = createTempDir();
    writeJsonBundle(dir, makeValidSyntheticBundle());
    const scriptPath = resolve(import.meta.dirname, '../validate_bundle.ts');
    const tsxBin = resolve(import.meta.dirname, '../../node_modules/.bin/tsx');
    const proc = spawnSync(tsxBin, [scriptPath, '--phase=v1.0', '--data-dir', dir], {
      encoding: 'utf8',
    });

    expect(proc.status).toBe(1);
    expect(proc.stderr).toContain('archetypes:');
    expect(proc.stderr).toContain('rush component');
  });

  it('rejects duplicate buildsInto edges, baseline customRules refs, and partial-bundle override errors', () => {
    const dir = createTempDir();
    const bundle = makeValidSyntheticBundle();
    bundle.items.syn_item_component = makeSyntheticItem({
      id: 'syn_item_component',
      tier: 2,
      flags: ['defensive'],
      buildsInto: ['syn_item_blade', 'syn_item_blade'],
    });
    bundle.overrides.syn_hero_alpha = makeSyntheticOverride({
      heroId: 'syn_hero_alpha',
      forcedBoots: 'syn_item_blade',
      bannedItems: [],
      customRules: ['syn_rule_base_mm_trinity'],
    });
    writeJsonBundle(dir, bundle);

    const fullResult = validateBundle(dir, { phase: 'v1.0' });
    expect(fullResult.ok).toBe(false);
    expect(fullResult.errors.some((err) => err.includes('duplicate target item'))).toBe(true);
    expect(fullResult.errors.some((err) => err.includes('baseline rule'))).toBe(true);

    writeFileSync(join(dir, 'rules.json'), '{not-json');
    const partialResult = validateBundle(dir, { phase: 'v1.0' });
    expect(partialResult.ok).toBe(false);
    expect(partialResult.errors.some((err) => err.includes('rules.json'))).toBe(true);
    expect(partialResult.errors.some((err) => err.includes('forcedBoots') && err.includes('is_boots'))).toBe(true);
  });

  it('exits non-zero via CLI on bare --phase', { timeout: 15_000 }, () => {
    const scriptPath = resolve(import.meta.dirname, '../validate_bundle.ts');
    const tsxBin = resolve(import.meta.dirname, '../../node_modules/.bin/tsx');
    const barePhase = spawnSync(tsxBin, [scriptPath, '--phase'], { encoding: 'utf8' });
    expect(barePhase.status).toBe(1);
    expect(barePhase.stderr).toContain('--phase requires a value');
  });

  it('exits non-zero via CLI on unknown flags', { timeout: 15_000 }, () => {
    const scriptPath = resolve(import.meta.dirname, '../validate_bundle.ts');
    const tsxBin = resolve(import.meta.dirname, '../../node_modules/.bin/tsx');
    const unknownFlag = spawnSync(tsxBin, [scriptPath, '--wat'], { encoding: 'utf8' });
    expect(unknownFlag.status).toBe(1);
    expect(unknownFlag.stderr).toContain('unknown CLI flag');
  });
});

describe('sync_data tooltip normalization & hashing', () => {
  it('strips HTML/entities/Markdown, applies NFKC + lowercase, preserves % + - /, and hashes formatting-only diffs identically', () => {
    const rawA =
      '<h2>**Passive** &mdash; `Strike`</h2><p>Deals <b>+50%</b> / -10% dmg &amp; &quot;crit&quot; &#39;hit&#39;.&nbsp;See ![icon](https://example.invalid/i.png) [wiki](https://example.invalid/w) _now_ ~~old~~!</p>\n> Note: １００％!';
    const rawB =
      'PASSIVE `strike` deals +50% / -10% dmg crit hit see icon wiki now old note 100%';

    expect(normalizeTooltip(rawA)).toBe(
      'passive mdash strike deals +50% / -10% dmg crit hit see icon wiki now old note 100%',
    );
    expect(normalizeTooltip('<b>Deals</b> &lt;100%&gt; &amp; &nbsp;<b>+20%</b>')).toBe(
      'deals 100% +20%',
    );
    expect(normalizeTooltip('## Heading\n> Quote with _italic_ and foo_bar')).toBe(
      'heading quote with italic and foo bar',
    );

    const hashA = hashTooltip('<div><strong>+25%</strong>&nbsp;Crit, [link](https://example.invalid/a)!</div>');
    const hashB = hashTooltip('  ＋２５％   crit  link  ');
    expect(hashA).toMatch(/^[0-9a-f]{64}$/);
    expect(hashA).toBe(hashB);
    expect(hashTooltip('Deals +25% dmg')).not.toBe(hashTooltip('Deals +30% dmg'));
    expect(normalizeTooltip(rawB)).toBe(
      'passive strike deals +50% / -10% dmg crit hit see icon wiki now old note 100%',
    );
    expect(normalizeTooltip('&amp;lt;b&amp;gt;safe&amp;lt;/b&amp;gt;')).not.toContain('<');
  });
});

const SENTINEL_PROSE = 'SENTINEL_CC_BY_SA_PROSE_DO_NOT_LEAK';

function makeDriftFixture(overrides: Partial<DriftFixtureBundle> = {}): DriftFixtureBundle {
  return {
    sourceName: 'synthetic_upstream',
    upstreamUrl: 'https://example.invalid/upstream',
    syncedAtUtc: '2026-12-27T00:00:00.000Z',
    items: [
      {
        id: 'syn_item_blade',
        upstreamUrl: 'https://example.invalid/items/syn_item_blade',
        rawTooltip: `${SENTINEL_PROSE} **+50%** phys dmg`,
      },
      {
        id: 'syn_item_boots',
        upstreamUrl: 'https://example.invalid/items/syn_item_boots',
        tooltipHash: 'A'.repeat(64),
      },
    ],
    heroes: [
      {
        id: 'syn_hero_alpha',
        upstreamUrl: 'https://example.invalid/heroes/syn_hero_alpha',
      },
    ],
    ...overrides,
  };
}

describe('syncV11DriftCache', () => {
  it('treats v1.0 as a no-op, rejects unsupported phases, and fails loudly without offline fixture input', async () => {
    const cacheDir = createTempDir();

    const v10 = await syncV11DriftCache({ phase: 'v1.0', cacheDir });
    expect(v10.ok).toBe(true);
    expect(v10.skipped).toBe(true);
    expect(v10.errors).toEqual([]);
    expect(v10.notices.some((note) => note.includes('no-op'))).toBe(true);

    const v12 = await syncV11DriftCache({ phase: 'v1.2', cacheDir });
    expect(v12.ok).toBe(false);
    expect(v12.skipped).toBe(false);
    expect(v12.errors.some((err) => err.includes('unsupported phase'))).toBe(true);

    const missingSource = await syncV11DriftCache({ phase: 'v1.1', cacheDir });
    expect(missingSource.ok).toBe(false);
    expect(missingSource.skipped).toBe(false);
    expect(missingSource.errors.some((err) => err.includes('v1.1-05') && err.includes('--fixture-dir'))).toBe(true);
  });

  it('writes hash-and-link-only cache files from loadFixture and fixtureDir without rawTooltip prose', async () => {
    const cacheDir = createTempDir();
    const fixture = makeDriftFixture();

    const loaderResult = await syncV11DriftCache({
      phase: 'v1.1',
      cacheDir,
      loadFixture: async () => fixture,
    });

    expect(loaderResult.ok).toBe(true);
    expect(loaderResult.skipped).toBe(false);
    expect(loaderResult.itemsCount).toBe(2);
    expect(loaderResult.heroesCount).toBe(1);

    const itemsText = readFileSync(join(cacheDir, 'items_raw.json'), 'utf8');
    const heroesText = readFileSync(join(cacheDir, 'heroes_raw.json'), 'utf8');
    expect(itemsText).not.toContain('rawTooltip');
    expect(itemsText).not.toContain(SENTINEL_PROSE);
    expect(heroesText).not.toContain(SENTINEL_PROSE);
    expect(JSON.stringify(loaderResult)).not.toContain(SENTINEL_PROSE);

    const itemsCache = JSON.parse(itemsText) as {
      schemaVersion: number;
      items: Record<string, { id: string; tooltipHash: string; upstreamUrl: string }>;
    };
    expect(itemsCache.schemaVersion).toBe(1);
    expect(itemsCache.items.syn_item_blade?.tooltipHash).toBe(
      hashTooltip(`${SENTINEL_PROSE} **+50%** phys dmg`),
    );
    expect(itemsCache.items.syn_item_boots?.tooltipHash).toBe('a'.repeat(64));

    const fixtureDir = createTempDir();
    const fileCacheDir = createTempDir();
    writeFileSync(join(fixtureDir, 'drift_fixture.json'), JSON.stringify(fixture));
    const fileResult = await syncV11DriftCache({
      phase: 'v1.1',
      fixtureDir,
      cacheDir: fileCacheDir,
    });
    expect(fileResult.ok).toBe(true);
    expect(readFileSync(join(fileCacheDir, 'items_raw.json'), 'utf8')).toBe(itemsText);
    expect(readFileSync(join(fileCacheDir, 'heroes_raw.json'), 'utf8')).toBe(heroesText);
  });

  it('preserves last known-good cache files byte-for-byte on loader, JSON, and validation failures', async () => {
    const cacheDir = createTempDir();
    const initial = await syncV11DriftCache({
      phase: 'v1.1',
      cacheDir,
      loadFixture: () => makeDriftFixture(),
    });
    expect(initial.ok).toBe(true);
    const savedItems = readFileSync(join(cacheDir, 'items_raw.json'), 'utf8');
    const savedHeroes = readFileSync(join(cacheDir, 'heroes_raw.json'), 'utf8');

    const thrown = await syncV11DriftCache({
      phase: 'v1.1',
      cacheDir,
      loadFixture: async () => {
        throw new Error('simulated upstream failure');
      },
    });
    expect(thrown.ok).toBe(false);
    expect(thrown.errors[0]).toContain('simulated upstream failure');

    const badFixtureDir = createTempDir();
    writeFileSync(join(badFixtureDir, 'drift_fixture.json'), `{not-json ${SENTINEL_PROSE}`);
    const badJson = await syncV11DriftCache({ phase: 'v1.1', cacheDir, fixtureDir: badFixtureDir });
    expect(badJson.ok).toBe(false);
    expect(JSON.stringify(badJson)).not.toContain(SENTINEL_PROSE);

    const invalidFixture = makeDriftFixture({
      items: [
        {
          id: '__proto__',
          upstreamUrl: 'https://example.invalid/items/proto',
          rawTooltip: SENTINEL_PROSE,
        },
        {
          id: 'syn_item_dup',
          upstreamUrl: 'ftp://example.invalid/bad',
          tooltipHash: `not-hex-${SENTINEL_PROSE}`,
        },
        {
          id: 'syn_item_dup',
          upstreamUrl: 'https://example.invalid/items/dup',
        },
        {
          id: 'syn_item_missing_tooltip',
          upstreamUrl: 'https://example.invalid/items/missing',
        },
      ],
      heroes: [
        { id: 'constructor', upstreamUrl: 'https://example.invalid/heroes/ctor' },
        { id: 'syn_hero_dup', upstreamUrl: 'https://example.invalid/heroes/dup' },
        { id: 'syn_hero_dup', upstreamUrl: 'https://example.invalid/heroes/dup2' },
      ],
    });
    const invalidResult = await syncV11DriftCache({
      phase: 'v1.1',
      cacheDir,
      loadFixture: () => invalidFixture,
    });
    expect(invalidResult.ok).toBe(false);
    expect(invalidResult.errors.some((err) => err.includes('safe identifier'))).toBe(true);
    expect(invalidResult.errors.some((err) => err.includes('http(s) URL'))).toBe(true);
    expect(invalidResult.errors.some((err) => err.includes('64-character hex'))).toBe(true);
    expect(invalidResult.errors.some((err) => err.includes('duplicate id'))).toBe(true);
    expect(invalidResult.errors.some((err) => err.includes('rawTooltip or tooltipHash'))).toBe(true);
    expect(JSON.stringify(invalidResult)).not.toContain(SENTINEL_PROSE);

    expect(readFileSync(join(cacheDir, 'items_raw.json'), 'utf8')).toBe(savedItems);
    expect(readFileSync(join(cacheDir, 'heroes_raw.json'), 'utf8')).toBe(savedHeroes);
    expect(readdirSync(cacheDir).sort()).toEqual(['heroes_raw.json', 'items_raw.json']);
  });

  it('rolls back items_raw.json and cleans up tmp/bak files when renaming heroes_raw.json fails', async () => {
    const existingCacheDir = createTempDir();
    const initial = await syncV11DriftCache({
      phase: 'v1.1',
      cacheDir: existingCacheDir,
      loadFixture: () => makeDriftFixture({ syncedAtUtc: '2026-12-01T00:00:00.000Z' }),
    });
    expect(initial.ok).toBe(true);
    const savedItems = readFileSync(join(existingCacheDir, 'items_raw.json'), 'utf8');
    rmSync(join(existingCacheDir, 'heroes_raw.json'));
    mkdirSync(join(existingCacheDir, 'heroes_raw.json'));

    const failedOverwrite = await syncV11DriftCache({
      phase: 'v1.1',
      cacheDir: existingCacheDir,
      loadFixture: () => makeDriftFixture({ syncedAtUtc: '2026-12-27T00:00:00.000Z' }),
    });
    expect(failedOverwrite.ok).toBe(false);
    expect(failedOverwrite.errors[0]).toContain('failed to write drift cache files');
    expect(readFileSync(join(existingCacheDir, 'items_raw.json'), 'utf8')).toBe(savedItems);
    expect(readdirSync(existingCacheDir).sort()).toEqual(['heroes_raw.json', 'items_raw.json']);

    const freshCacheDir = createTempDir();
    mkdirSync(join(freshCacheDir, 'heroes_raw.json'));
    const failedFresh = await syncV11DriftCache({
      phase: 'v1.1',
      cacheDir: freshCacheDir,
      loadFixture: () => makeDriftFixture(),
    });
    expect(failedFresh.ok).toBe(false);
    expect(readdirSync(freshCacheDir)).toEqual(['heroes_raw.json']);
  });

  it('supports CLI offline sync for v1.1, rejects bare/unknown flags, and leaks zero sentinel prose', { timeout: 15_000 }, () => {
    const fixtureDir = createTempDir();
    const cacheDir = createTempDir();
    writeFileSync(join(fixtureDir, 'drift_fixture.json'), JSON.stringify(makeDriftFixture()));
    const scriptPath = resolve(import.meta.dirname, '../sync_data.ts');
    const tsxBin = resolve(import.meta.dirname, '../../node_modules/.bin/tsx');

    const okProc = spawnSync(
      tsxBin,
      [scriptPath, '--phase=v1.1', '--fixture-dir', fixtureDir, '--cache-dir', cacheDir],
      { encoding: 'utf8' },
    );
    expect(okProc.status).toBe(0);
    expect(okProc.stdout).not.toContain(SENTINEL_PROSE);
    expect(okProc.stderr).not.toContain(SENTINEL_PROSE);
    expect(readFileSync(join(cacheDir, 'items_raw.json'), 'utf8')).not.toContain(SENTINEL_PROSE);

    const barePhase = spawnSync(tsxBin, [scriptPath, '--phase'], { encoding: 'utf8' });
    expect(barePhase.status).toBe(1);
    expect(barePhase.stderr).toContain('--phase requires a value');

    const unknownFlag = spawnSync(tsxBin, [scriptPath, '--bogus'], { encoding: 'utf8' });
    expect(unknownFlag.status).toBe(1);
    expect(unknownFlag.stderr).toContain('unknown CLI flag');
  });
});

function makeMatchingDriftFixture(bundle: DataBundle, tooltipByItemId: Record<string, string> = {}): DriftFixtureBundle {
  return {
    sourceName: 'synthetic_upstream',
    upstreamUrl: 'https://example.invalid/upstream',
    syncedAtUtc: '2026-12-27T00:00:00.000Z',
    items: Object.values(bundle.items).map((item) => {
      const rawTooltip = tooltipByItemId[item.id];
      return {
        id: item.id,
        upstreamUrl: `https://example.invalid/items/${item.id}`,
        ...(rawTooltip !== undefined
          ? { rawTooltip }
          : { tooltipHash: item.verifiedTooltipHash }),
      };
    }),
    heroes: Object.values(bundle.heroes).map((hero) => ({
      id: hero.id,
      upstreamUrl: `https://example.invalid/heroes/${hero.id}`,
    })),
  };
}

describe('validate_bundle --phase=v1.1', () => {
  it('passes cleanly when bundle and drift cache match, still enforces v1.0 checks, and rejects unsupported phase', async () => {
    const dataDir = createTempDir();
    const cacheDir = createTempDir();
    const bundle = makeValidSyntheticBundle();
    const bladeTooltip = '<b>+50%</b> Physical Damage, +10% Lifesteal!';
    bundle.items.syn_item_blade = makeSyntheticItem({
      id: 'syn_item_blade',
      verifiedTooltipHash: hashTooltip(bladeTooltip),
    });
    writeJsonBundle(dataDir, bundle);

    const synced = await syncV11DriftCache({
      phase: 'v1.1',
      cacheDir,
      loadFixture: () =>
        makeMatchingDriftFixture(bundle, {
          syn_item_blade: '  ＋５０％  physical damage   +10% lifesteal  ',
        }),
    });
    expect(synced.ok).toBe(true);

    const pass = validateBundle(dataDir, {
      phase: 'v1.1',
      driftCacheDir: cacheDir,
      svgAssetPath: join(dataDir, 'missing_svgBadges.ts'),
    });
    expect(pass.ok).toBe(true);
    expect(pass.errors).toEqual([]);
    expect(pass.driftIssues).toEqual([]);

    const emptyDataDir = createTempDir();
    const missingBundle = validateBundle(emptyDataDir, {
      phase: 'v1.1',
      driftCacheDir: cacheDir,
      svgAssetPath: join(emptyDataDir, 'missing_svgBadges.ts'),
    });
    expect(missingBundle.ok).toBe(false);
    expect(missingBundle.errors.some((err) => err.includes('heroes.json'))).toBe(true);

    const unsupported = validateBundle(dataDir, { phase: 'v1.2' });
    expect(unsupported.ok).toBe(false);
    expect(unsupported.errors.some((err) => err.includes('unsupported phase'))).toBe(true);
  });

  it('fails loudly on missing, malformed, or tampered drift cache without leaking sentinel prose', async () => {
    const dataDir = createTempDir();
    const emptyCacheDir = createTempDir();
    const bundle = makeValidSyntheticBundle();
    writeJsonBundle(dataDir, bundle);

    const missingCache = validateBundle(dataDir, {
      phase: 'v1.1',
      driftCacheDir: emptyCacheDir,
      svgAssetPath: join(dataDir, 'missing_svgBadges.ts'),
    });
    expect(missingCache.ok).toBe(false);
    expect(missingCache.errors.some((err) => err.includes('items_raw.json'))).toBe(true);
    expect(missingCache.errors.some((err) => err.includes('heroes_raw.json'))).toBe(true);

    const tamperedCacheDir = createTempDir();
    await syncV11DriftCache({
      phase: 'v1.1',
      cacheDir: tamperedCacheDir,
      loadFixture: () => makeMatchingDriftFixture(bundle),
    });
    const itemsCachePath = join(tamperedCacheDir, 'items_raw.json');
    const parsedItems = JSON.parse(readFileSync(itemsCachePath, 'utf8')) as {
      items: Record<string, Record<string, unknown>>;
    };
    parsedItems.items.syn_item_blade = {
      ...parsedItems.items.syn_item_blade,
      rawTooltip: SENTINEL_PROSE,
    };
    writeFileSync(itemsCachePath, JSON.stringify(parsedItems));

    const tamperedResult = validateBundle(dataDir, {
      phase: 'v1.1',
      driftCacheDir: tamperedCacheDir,
      svgAssetPath: join(dataDir, 'missing_svgBadges.ts'),
    });
    expect(tamperedResult.ok).toBe(false);
    expect(tamperedResult.errors.some((err) => err.includes('rawTooltip'))).toBe(true);
    expect(JSON.stringify(tamperedResult)).not.toContain(SENTINEL_PROSE);

    writeFileSync(itemsCachePath, `{broken ${SENTINEL_PROSE}`);
    const badJsonResult = validateBundle(dataDir, {
      phase: 'v1.1',
      driftCacheDir: tamperedCacheDir,
      svgAssetPath: join(dataDir, 'missing_svgBadges.ts'),
    });
    expect(badJsonResult.ok).toBe(false);
    expect(badJsonResult.errors.some((err) => err.includes('invalid JSON'))).toBe(true);
    expect(JSON.stringify(badJsonResult)).not.toContain(SENTINEL_PROSE);

    const heroTamperedDir = createTempDir();
    await syncV11DriftCache({
      phase: 'v1.1',
      cacheDir: heroTamperedDir,
      loadFixture: () => makeMatchingDriftFixture(bundle),
    });
    const heroesCachePath = join(heroTamperedDir, 'heroes_raw.json');
    const parsedHeroes = JSON.parse(readFileSync(heroesCachePath, 'utf8')) as {
      heroes: Record<string, Record<string, unknown>>;
    };
    parsedHeroes.heroes.syn_hero_alpha = {
      ...parsedHeroes.heroes.syn_hero_alpha,
      rawTooltip: SENTINEL_PROSE,
    };
    writeFileSync(heroesCachePath, JSON.stringify(parsedHeroes));

    const heroTamperedResult = validateBundle(dataDir, {
      phase: 'v1.1',
      driftCacheDir: heroTamperedDir,
      svgAssetPath: join(dataDir, 'missing_svgBadges.ts'),
    });
    expect(heroTamperedResult.ok).toBe(false);
    expect(heroTamperedResult.errors.some((err) => err.includes('heroes_raw.json') && err.includes('rawTooltip'))).toBe(true);
    expect(JSON.stringify(heroTamperedResult)).not.toContain(SENTINEL_PROSE);
  });

  it('omits driftIssues on v1.0 and neutralizes pipes, newlines, and backticks in formatDriftIssueMarkdown', () => {
    const dataDir = createTempDir();
    writeJsonBundle(dataDir, makeValidSyntheticBundle());
    const v10Result = validateBundle(dataDir, {
      phase: 'v1.0',
      svgAssetPath: join(dataDir, 'missing_svgBadges.ts'),
    });
    expect(v10Result.ok).toBe(true);
    expect('driftIssues' in v10Result).toBe(false);

    const markdown = formatDriftIssueMarkdown([
      {
        kind: 'tooltip_hash_drift',
        itemId: 'item|with`tick\ninjected',
        oldTooltipHash: 'a'.repeat(64),
        newTooltipHash: 'b'.repeat(64),
        upstreamUrl: 'https://example.invalid/a|b\r\n|fake|',
        filesToReview: ['packages/data/items_tags.json`extra\nline'],
      },
    ]);
    const lines = markdown.split('\n');
    expect(lines).toHaveLength(5);
    const dataRow = lines[4] ?? '';
    expect(dataRow).toContain('item\\|with\'tick injected');
    expect(dataRow).toContain('https://example.invalid/a\\|b \\|fake\\|');
    expect(dataRow).toContain('packages/data/items_tags.json\'extra line');
    expect(dataRow).not.toContain('\r');
    expect(dataRow).not.toContain('\n');
  });

  it('detects tooltip hash drift and symmetric item/hero diffs, ignores formatting-only changes, sorts deterministically, and formats hash-only Markdown', async () => {
    const dataDir = createTempDir();
    const cacheDir = createTempDir();
    const bundle = makeValidSyntheticBundle();
    const bootsTooltip = '<b>+40</b> Move Speed &amp; Magic Defense';
    const bladeTooltip = 'Deals +50% physical damage.';
    bundle.items.syn_item_boots = makeSyntheticItem({
      id: 'syn_item_boots',
      tier: 2,
      flags: ['is_boots'],
      damageClass: 'universal',
      defenseChannel: 'universal',
      uniquePassiveIds: [],
      verifiedTooltipHash: hashTooltip(bootsTooltip),
    });
    bundle.items.syn_item_blade = makeSyntheticItem({
      id: 'syn_item_blade',
      verifiedTooltipHash: hashTooltip(bladeTooltip),
    });
    writeJsonBundle(dataDir, bundle);

    const driftedBladeTooltip = `${SENTINEL_PROSE} Deals +60% physical damage.`;
    const newItemTooltip = `${SENTINEL_PROSE} Grants +25% attack speed.`;
    const synced = await syncV11DriftCache({
      phase: 'v1.1',
      cacheDir,
      loadFixture: () => ({
        sourceName: 'synthetic_upstream',
        upstreamUrl: 'https://example.invalid/upstream',
        syncedAtUtc: '2026-12-27T00:00:00.000Z',
        items: [
          {
            id: 'syn_item_boots',
            upstreamUrl: 'https://example.invalid/items/syn_item_boots',
            rawTooltip: '＋４０ move speed magic defense',
          },
          {
            id: 'syn_item_blade',
            upstreamUrl: 'https://example.invalid/items/syn_item_blade',
            rawTooltip: driftedBladeTooltip,
          },
          {
            id: 'syn_item_new_upstream',
            upstreamUrl: 'https://example.invalid/items/syn_item_new_upstream',
            rawTooltip: newItemTooltip,
          },
        ],
        heroes: [
          {
            id: 'syn_hero_alpha',
            upstreamUrl: 'https://example.invalid/heroes/syn_hero_alpha',
          },
          {
            id: 'syn_hero_135',
            upstreamUrl: 'https://example.invalid/heroes/syn_hero_135',
          },
        ],
      }),
    });
    expect(synced.ok).toBe(true);

    const result = validateBundle(dataDir, {
      phase: 'v1.1',
      driftCacheDir: cacheDir,
      svgAssetPath: join(dataDir, 'missing_svgBadges.ts'),
    });

    expect(result.ok).toBe(false);
    expect(result.driftIssues).toEqual([
      {
        kind: 'missing_upstream_hero',
        heroId: 'syn_hero_beta',
        upstreamUrl: 'https://example.invalid/upstream',
        filesToReview: ['packages/data/heroes.json', 'packages/data/overrides.json'],
      },
      {
        kind: 'missing_upstream_item',
        itemId: 'syn_item_component',
        oldTooltipHash: '0'.repeat(64),
        upstreamUrl: 'https://example.invalid/upstream',
        filesToReview: [
          'packages/data/items_tags.json',
          'packages/data/item_affinity.json',
          'packages/data/overrides.json',
        ],
      },
      {
        kind: 'new_upstream_hero',
        heroId: 'syn_hero_135',
        upstreamUrl: 'https://example.invalid/heroes/syn_hero_135',
        filesToReview: ['packages/data/heroes.json', 'packages/data/overrides.json'],
      },
      {
        kind: 'new_upstream_item',
        itemId: 'syn_item_new_upstream',
        newTooltipHash: hashTooltip(newItemTooltip),
        upstreamUrl: 'https://example.invalid/items/syn_item_new_upstream',
        filesToReview: ['packages/data/items_tags.json', 'packages/data/item_affinity.json'],
      },
      {
        kind: 'tooltip_hash_drift',
        itemId: 'syn_item_blade',
        oldTooltipHash: hashTooltip(bladeTooltip),
        newTooltipHash: hashTooltip(driftedBladeTooltip),
        upstreamUrl: 'https://example.invalid/items/syn_item_blade',
        filesToReview: ['packages/data/items_tags.json'],
      },
    ]);

    const markdown = formatDriftIssueMarkdown(result.driftIssues ?? []);
    expect(markdown).toContain('tooltip_hash_drift');
    expect(markdown).toContain('syn_item_blade');
    expect(markdown).toContain(hashTooltip(bladeTooltip));
    expect(markdown).toContain(hashTooltip(driftedBladeTooltip));
    expect(markdown).toContain('syn_hero_135');
    expect(markdown).toContain('https://example.invalid/heroes/syn_hero_135');
    expect(markdown).not.toContain(SENTINEL_PROSE);
    expect(JSON.stringify(result)).not.toContain(SENTINEL_PROSE);
    expect(formatDriftIssueMarkdown([])).toBe('');
  });

  it('exits non-zero via CLI on v1.1 drift with hash-only Markdown table, rejects bare --drift-cache-dir, and leaks zero sentinel prose', { timeout: 15_000 }, () => {
    const dataDir = createTempDir();
    const fixtureDir = createTempDir();
    const cacheDir = createTempDir();
    const bundle = makeValidSyntheticBundle();
    bundle.items.syn_item_blade = makeSyntheticItem({
      id: 'syn_item_blade',
      verifiedTooltipHash: hashTooltip('Old +10% dmg'),
    });
    writeJsonBundle(dataDir, bundle);

    const driftedFixture = makeMatchingDriftFixture(bundle, {
      syn_item_blade: `${SENTINEL_PROSE} New +99% dmg`,
    });
    driftedFixture.heroes.push({
      id: 'syn_hero_135',
      upstreamUrl: 'https://example.invalid/heroes/syn_hero_135',
    });
    writeFileSync(join(fixtureDir, 'drift_fixture.json'), JSON.stringify(driftedFixture));

    const tsxBin = resolve(import.meta.dirname, '../../node_modules/.bin/tsx');
    const syncScript = resolve(import.meta.dirname, '../sync_data.ts');
    const validateScript = resolve(import.meta.dirname, '../validate_bundle.ts');

    const syncProc = spawnSync(
      tsxBin,
      [syncScript, '--phase=v1.1', '--fixture-dir', fixtureDir, '--cache-dir', cacheDir],
      { encoding: 'utf8' },
    );
    expect(syncProc.status).toBe(0);
    expect(syncProc.stdout).not.toContain(SENTINEL_PROSE);
    expect(syncProc.stderr).not.toContain(SENTINEL_PROSE);

    const driftProc = spawnSync(
      tsxBin,
      [validateScript, '--phase=v1.1', '--data-dir', dataDir, '--drift-cache-dir', cacheDir],
      { encoding: 'utf8' },
    );
    expect(driftProc.status).toBe(1);
    expect(driftProc.stdout).not.toContain(SENTINEL_PROSE);
    expect(driftProc.stderr).not.toContain(SENTINEL_PROSE);
    expect(driftProc.stderr).toContain('### Drift Issues Detected');
    expect(driftProc.stderr).toContain('tooltip_hash_drift');
    expect(driftProc.stderr).toContain('new_upstream_hero');
    expect(driftProc.stderr).toContain('syn_hero_135');
    expect(driftProc.stderr.indexOf('### Drift Issues Detected')).toBeLessThan(
      driftProc.stderr.indexOf('Bundle validation FAILED'),
    );

    const bareDirFlag = spawnSync(tsxBin, [validateScript, '--drift-cache-dir'], { encoding: 'utf8' });
    expect(bareDirFlag.status).toBe(1);
    expect(bareDirFlag.stderr).toContain('--drift-cache-dir requires a value');
  });
});

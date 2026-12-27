import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
import { validateBundle } from '../validate_bundle.ts';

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

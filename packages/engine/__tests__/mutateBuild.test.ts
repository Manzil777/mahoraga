import { describe, expect, it } from 'vitest';
import { mutateBuild } from '../mutateBuild.ts';
import {
  createSyntheticMutateBundle,
  makeSyntheticHero,
  makeSyntheticSpell,
} from './fixtures/synthetic_mutate.ts';

describe('mutateBuild (slice 06 baseline)', () => {
  it('builds a baseline 6-slot output for mm_trinity with zero enemies', () => {
    const bundle = createSyntheticMutateBundle();
    const hero = bundle.heroes.synthetic_mm_trinity;
    if (!hero) {
      throw new Error('Missing synthetic_mm_trinity fixture hero.');
    }

    const result = mutateBuild(
      { heroId: hero.id, role: 'gold', enemyIds: [] },
      bundle,
    );

    expect(result.patch).toBe(bundle.patch);
    expect(result.rushTrigger).toBeNull();
    expect(result.lateGameSwap).toBeNull();
    expect(result.spell).toBe(hero.defaultSpell);
    expect(result.spellSwapHint).toBeNull();
    expect(result.emblem).toEqual(hero.emblemSetup);
    expect(result.emblem).not.toBe(hero.emblemSetup);
    expect(result.guardLogs.filter((log) => log.severity === 'error')).toEqual([]);

    expect(result.slots).toHaveLength(6);
    expect(result.slots.map((slot) => slot.slotIndex)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(result.slots[0]).toEqual({
      slotIndex: 1,
      kind: 'boot',
      itemId: 'swift_boots',
      modifier: null,
      overridden: false,
    });
    expect(result.slots.slice(1)).toEqual([
      { slotIndex: 2, kind: 'item', itemId: 'corrosion_scythe', origin: 'core' },
      { slotIndex: 3, kind: 'item', itemId: 'demon_hunter_sword', origin: 'core' },
      { slotIndex: 4, kind: 'item', itemId: 'golden_staff', origin: 'core' },
      { slotIndex: 5, kind: 'item', itemId: 'malefic_gun', origin: 'default_flex' },
      { slotIndex: 6, kind: 'item', itemId: 'wind_of_nature', origin: 'default_flex' },
    ]);
  });

  it('pre-seeds override bannedItems before default flex selection', () => {
    const bundle = createSyntheticMutateBundle({
      overrides: {
        synthetic_mm_trinity: {
          heroId: 'synthetic_mm_trinity',
          patchVerified: 'synthetic-0.0.0',
          bannedItems: ['malefic_gun'],
        },
      },
    });

    const result = mutateBuild(
      { heroId: 'synthetic_mm_trinity', role: 'gold', enemyIds: [] },
      bundle,
    );

    expect(result.slots.slice(1).map((slot) => slot.itemId)).toEqual([
      'corrosion_scythe',
      'demon_hunter_sword',
      'golden_staff',
      'wind_of_nature',
      'rose_gold_meteor',
    ]);
    expect(result.slots.slice(1).map((slot) => slot.itemId)).not.toContain(
      'malefic_gun',
    );
  });

  it('throws on unknown or prototype heroId and ignores unknown or prototype enemyIds', () => {
    const bundle = createSyntheticMutateBundle();

    for (const badId of ['missing_hero', 'toString', '__proto__', 'constructor']) {
      expect(() =>
        mutateBuild({ heroId: badId, role: 'gold', enemyIds: [] }, bundle),
      ).toThrow();
    }

    const result = mutateBuild(
      {
        heroId: 'synthetic_mm_trinity',
        role: 'gold',
        enemyIds: [
          'missing_enemy',
          'toString',
          '__proto__',
          'constructor',
          'enemy_cc',
          'enemy_cc',
        ],
      },
      bundle,
    );

    expect(result.slots).toHaveLength(6);
    expect(result.slots[0].itemId).toBe('swift_boots');
  });

  it('selects Slot-1 boots using override precedence and unique-enemy counts', () => {
    const heroes = {
      enemy_cc_1: makeSyntheticHero('enemy_cc_1', { threatTags: ['heavy_cc'] }),
      enemy_cc_2: makeSyntheticHero('enemy_cc_2', { threatTags: ['heavy_cc'] }),
      enemy_mb_1: makeSyntheticHero('enemy_mb_1', { threatTags: ['magic_burst'] }),
      enemy_mb_2: makeSyntheticHero('enemy_mb_2', { threatTags: ['magic_burst'] }),
      enemy_phys_all: makeSyntheticHero('enemy_phys_all', {
        threatTags: ['phys_dive_burst', 'atk_spd_onhit', 'crit_mm'],
      }),
      enemy_phys_2: makeSyntheticHero('enemy_phys_2', { threatTags: ['crit_mm'] }),
      enemy_phys_3: makeSyntheticHero('enemy_phys_3', { threatTags: ['atk_spd_onhit'] }),
    };

    const bundle = createSyntheticMutateBundle({ heroes });

    // 2 unique heavy_cc enemies -> tough_boots.
    expect(
      mutateBuild(
        { heroId: 'synthetic_mm_trinity', role: 'gold', enemyIds: ['enemy_cc_1', 'enemy_cc_2'] },
        bundle,
      ).slots[0],
    ).toMatchObject({ itemId: 'tough_boots', overridden: false });

    // 2 unique magic_burst enemies -> tough_boots.
    expect(
      mutateBuild(
        { heroId: 'synthetic_mm_trinity', role: 'gold', enemyIds: ['enemy_mb_1', 'enemy_mb_2'] },
        bundle,
      ).slots[0],
    ).toMatchObject({ itemId: 'tough_boots', overridden: false });

    // Duplicate enemyIds and 1 heavy_cc + 1 magic_burst count as 1 each -> defaultBoots.
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mm_trinity',
          role: 'gold',
          enemyIds: ['enemy_cc_1', 'enemy_cc_1', 'enemy_mb_1', 'enemy_mb_1'],
        },
        bundle,
      ).slots[0],
    ).toMatchObject({ itemId: 'swift_boots', overridden: false });

    // Single enemy carrying all 3 physical threat tags counts as 1 hero -> defaultBoots.
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mm_trinity',
          role: 'gold',
          enemyIds: ['enemy_phys_all', 'enemy_phys_all', 'enemy_phys_all'],
        },
        bundle,
      ).slots[0],
    ).toMatchObject({ itemId: 'swift_boots', overridden: false });

    // 3 unique physical threat enemies with ccCount < 2 -> warrior_boots.
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mm_trinity',
          role: 'gold',
          enemyIds: ['enemy_phys_all', 'enemy_phys_2', 'enemy_phys_3', 'enemy_cc_1'],
        },
        bundle,
      ).slots[0],
    ).toMatchObject({ itemId: 'warrior_boots', overridden: false });

    // 3 unique physical threat enemies with ccCount >= 2 -> tough_boots takes priority.
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mm_trinity',
          role: 'gold',
          enemyIds: ['enemy_phys_all', 'enemy_phys_2', 'enemy_phys_3', 'enemy_cc_1', 'enemy_cc_2'],
        },
        bundle,
      ).slots[0],
    ).toMatchObject({ itemId: 'tough_boots', overridden: false });

    // override.forcedBoots wins over tough_boots conditions.
    const forcedBundle = createSyntheticMutateBundle({
      heroes,
      overrides: {
        synthetic_mm_trinity: {
          heroId: 'synthetic_mm_trinity',
          patchVerified: 'synthetic-0.0.0',
          forcedBoots: 'magic_shoes',
        },
      },
    });
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mm_trinity',
          role: 'gold',
          enemyIds: ['enemy_cc_1', 'enemy_cc_2', 'enemy_mb_1', 'enemy_mb_2'],
        },
        forcedBundle,
      ).slots[0],
    ).toMatchObject({ itemId: 'magic_shoes', overridden: true });
  });

  it('assigns Jungle retribution and Roam blessings with forcedBlessing validation', () => {
    const heroes = {
      roam_healer: makeSyntheticHero('roam_healer', {
        archetypeId: 'support_enchanter',
        damageClass: 'magic',
        roles: ['roam'],
        selfTags: ['healer_shielder'],
        defaultSpell: 'synthetic_spell',
      }),
      roam_setter: makeSyntheticHero('roam_setter', {
        archetypeId: 'tank_roam',
        roles: ['roam'],
        selfTags: ['engage_setter'],
        defaultSpell: 'synthetic_spell',
      }),
      roam_damage: makeSyntheticHero('roam_damage', {
        archetypeId: 'assassin_phys_pen',
        roles: ['roam'],
        selfTags: ['damage_roamer'],
        defaultSpell: 'synthetic_spell',
      }),
      roam_plain: makeSyntheticHero('roam_plain', {
        archetypeId: 'fighter_sustain',
        roles: ['roam'],
        selfTags: [],
        defaultSpell: 'synthetic_spell',
      }),
      jungle_tank: makeSyntheticHero('jungle_tank', {
        archetypeId: 'tank_jungle',
        damageClass: 'magic',
        roles: ['jungle'],
        defaultSpell: 'synthetic_spell',
      }),
      jungle_assassin: makeSyntheticHero('jungle_assassin', {
        archetypeId: 'assassin_phys_pen',
        roles: ['jungle'],
        defaultSpell: 'synthetic_spell',
      }),
      jungle_magic_assassin: makeSyntheticHero('jungle_magic_assassin', {
        archetypeId: 'assassin_magic_dive',
        damageClass: 'magic',
        roles: ['jungle'],
        defaultSpell: 'synthetic_spell',
      }),
      jungle_fighter_burst: makeSyntheticHero('jungle_fighter_burst', {
        archetypeId: 'fighter_burst',
        roles: ['jungle'],
        defaultSpell: 'synthetic_spell',
      }),
      jungle_mm: makeSyntheticHero('jungle_mm', {
        archetypeId: 'mm_trinity',
        roles: ['jungle'],
        defaultSpell: 'synthetic_spell',
      }),
    };

    const bundle = createSyntheticMutateBundle({
      heroes,
      overrides: {
        jungle_mm: {
          heroId: 'jungle_mm',
          patchVerified: 'synthetic-0.0.0',
          forcedBlessing: 'bloody_retribution',
        },
        jungle_assassin: {
          heroId: 'jungle_assassin',
          patchVerified: 'synthetic-0.0.0',
          forcedBlessing: 'favor',
        },
        roam_plain: {
          heroId: 'roam_plain',
          patchVerified: 'synthetic-0.0.0',
          forcedBlessing: 'dire_hit',
        },
        roam_healer: {
          heroId: 'roam_healer',
          patchVerified: 'synthetic-0.0.0',
          forcedBlessing: 'ice_retribution',
        },
      },
    });

    // Jungle defaults & forcedBlessing validation.
    expect(mutateBuild({ heroId: 'jungle_tank', role: 'jungle', enemyIds: [] }, bundle))
      .toMatchObject({
        spell: 'retribution',
        slots: [{ modifier: { kind: 'retribution', id: 'bloody_retribution' } }, {}, {}, {}, {}, {}],
      });
    expect(
      mutateBuild({ heroId: 'jungle_magic_assassin', role: 'jungle', enemyIds: [] }, bundle),
    ).toMatchObject({
      spell: 'retribution',
      slots: [{ modifier: { kind: 'retribution', id: 'flame_retribution' } }, {}, {}, {}, {}, {}],
    });
    expect(
      mutateBuild({ heroId: 'jungle_fighter_burst', role: 'jungle', enemyIds: [] }, bundle),
    ).toMatchObject({
      spell: 'retribution',
      slots: [{ modifier: { kind: 'retribution', id: 'flame_retribution' } }, {}, {}, {}, {}, {}],
    });
    // Non-tank/non-assassin/non-fighter_burst falls back to ice_retribution when forcedBlessing is invalid.
    expect(
      mutateBuild({ heroId: 'jungle_assassin', role: 'jungle', enemyIds: [] }, bundle),
    ).toMatchObject({
      spell: 'retribution',
      slots: [{ modifier: { kind: 'retribution', id: 'flame_retribution' } }, {}, {}, {}, {}, {}],
    });
    expect(
      mutateBuild(
        { heroId: 'synthetic_mm_trinity', role: 'jungle', enemyIds: [] },
        bundle,
      ),
    ).toMatchObject({
      spell: 'retribution',
      slots: [{ modifier: { kind: 'retribution', id: 'ice_retribution' } }, {}, {}, {}, {}, {}],
    });
    expect(mutateBuild({ heroId: 'jungle_mm', role: 'jungle', enemyIds: [] }, bundle))
      .toMatchObject({
        spell: 'retribution',
        slots: [{ modifier: { kind: 'retribution', id: 'bloody_retribution' } }, {}, {}, {}, {}, {}],
      });

    // Roam defaults & forcedBlessing validation.
    expect(mutateBuild({ heroId: 'roam_healer', role: 'roam', enemyIds: [] }, bundle))
      .toMatchObject({
        spell: 'synthetic_spell',
        slots: [{ modifier: { kind: 'roam_blessing', id: 'favor' } }, {}, {}, {}, {}, {}],
      });
    expect(mutateBuild({ heroId: 'roam_setter', role: 'roam', enemyIds: [] }, bundle))
      .toMatchObject({
        spell: 'synthetic_spell',
        slots: [{ modifier: { kind: 'roam_blessing', id: 'conceal' } }, {}, {}, {}, {}, {}],
      });
    expect(mutateBuild({ heroId: 'roam_damage', role: 'roam', enemyIds: [] }, bundle))
      .toMatchObject({
        spell: 'synthetic_spell',
        slots: [{ modifier: { kind: 'roam_blessing', id: 'dire_hit' } }, {}, {}, {}, {}, {}],
      });
    expect(mutateBuild({ heroId: 'roam_plain', role: 'roam', enemyIds: [] }, bundle))
      .toMatchObject({
        spell: 'synthetic_spell',
        slots: [{ modifier: { kind: 'roam_blessing', id: 'dire_hit' } }, {}, {}, {}, {}, {}],
      });

    const plainBundle = createSyntheticMutateBundle({ heroes });
    expect(mutateBuild({ heroId: 'roam_plain', role: 'roam', enemyIds: [] }, plainBundle))
      .toMatchObject({
        spell: 'synthetic_spell',
        slots: [{ modifier: { kind: 'roam_blessing', id: 'encourage' } }, {}, {}, {}, {}, {}],
      });
  });

  it('evaluates spell swapTrigger with excludeRoles, minSquishiness, unique counts, and lexical tie-break', () => {
    const heroes = {
      enemy_cc_1: makeSyntheticHero('enemy_cc_1', { threatTags: ['heavy_cc'] }),
      enemy_cc_2: makeSyntheticHero('enemy_cc_2', { threatTags: ['heavy_cc'] }),
      hero_squishy: makeSyntheticHero('hero_squishy', {
        archetypeId: 'mm_trinity',
        squishiness: 4,
        defaultSpell: 'synthetic_spell',
      }),
      hero_tanky: makeSyntheticHero('hero_tanky', {
        archetypeId: 'fighter_sustain',
        squishiness: 2,
        defaultSpell: 'synthetic_spell',
      }),
    };

    const bundle = createSyntheticMutateBundle({
      heroes,
      spells: {
        zeta_hint: makeSyntheticSpell('zeta_hint', {
          swapTrigger: {
            minTagCounts: { heavy_cc: 2 },
            minSquishiness: 4,
            reason: 'zeta match',
          },
        }),
        empty_hint: makeSyntheticSpell('empty_hint', {
          swapTrigger: {
            minTagCounts: { heavy_cc: undefined },
            reason: 'must not match empty partial record',
          },
        }),
        purify: makeSyntheticSpell('purify', {
          swapTrigger: {
            minTagCounts: { heavy_cc: 2 },
            minSquishiness: 4,
            excludeRoles: ['jungle'],
            reason: 'cleanse heavy CC',
          },
        }),
      },
    });

    // Lexical tie-break: 'purify' < 'zeta_hint'; undefined minTagCounts ignored.
    expect(
      mutateBuild(
        { heroId: 'hero_squishy', role: 'gold', enemyIds: ['enemy_cc_1', 'enemy_cc_2'] },
        bundle,
      ).spellSwapHint,
    ).toEqual({ spellId: 'purify', reason: 'cleanse heavy CC' });

    // Duplicate enemy ID counts as 1 hero -> no swap hint.
    expect(
      mutateBuild(
        { heroId: 'hero_squishy', role: 'gold', enemyIds: ['enemy_cc_1', 'enemy_cc_1'] },
        bundle,
      ).spellSwapHint,
    ).toBeNull();

    // Below minSquishiness -> no swap hint.
    expect(
      mutateBuild(
        { heroId: 'hero_tanky', role: 'exp', enemyIds: ['enemy_cc_1', 'enemy_cc_2'] },
        bundle,
      ).spellSwapHint,
    ).toBeNull();

    // Jungle skips 'purify' (excludeRoles: ['jungle']) -> falls through to 'zeta_hint' if eligible.
    expect(
      mutateBuild(
        { heroId: 'hero_squishy', role: 'jungle', enemyIds: ['enemy_cc_1', 'enemy_cc_2'] },
        bundle,
      ).spellSwapHint,
    ).toEqual({ spellId: 'zeta_hint', reason: 'zeta match' });

    // When lockedSpell equals the matching spell, skip it.
    const lockedBundle = createSyntheticMutateBundle({
      heroes: {
        ...heroes,
        hero_squishy: makeSyntheticHero('hero_squishy', {
          archetypeId: 'mm_trinity',
          squishiness: 4,
          defaultSpell: 'purify',
        }),
      },
      spells: {
        purify: makeSyntheticSpell('purify', {
          swapTrigger: {
            minTagCounts: { heavy_cc: 2 },
            excludeRoles: ['jungle'],
            reason: 'cleanse heavy CC',
          },
        }),
      },
    });
    expect(
      mutateBuild(
        { heroId: 'hero_squishy', role: 'gold', enemyIds: ['enemy_cc_1', 'enemy_cc_2'] },
        lockedBundle,
      ).spellSwapHint,
    ).toBeNull();
    expect(
      mutateBuild(
        { heroId: 'hero_squishy', role: 'jungle', enemyIds: ['enemy_cc_1', 'enemy_cc_2'] },
        lockedBundle,
      ).spellSwapHint,
    ).toBeNull();
  });

  it('applies coreOverrides and backfills from UNIVERSAL_DEFENSE_FALLBACKS while skipping missing items, boots, and banned items', () => {
    const bundle = createSyntheticMutateBundle({
      overrides: {
        synthetic_mm_trinity: {
          heroId: 'synthetic_mm_trinity',
          patchVerified: 'synthetic-0.0.0',
          coreOverrides: ['war_axe'],
          bannedItems: ['malefic_gun', 'wind_of_nature', 'rose_gold_meteor'],
        },
      },
    });
    // Remove sea_halberd to verify missing items are skipped safely.
    delete bundle.items.sea_halberd;

    const result = mutateBuild(
      { heroId: 'synthetic_mm_trinity', role: 'gold', enemyIds: [] },
      bundle,
    );

    expect(result.slots.slice(1)).toEqual([
      { slotIndex: 2, kind: 'item', itemId: 'war_axe', origin: 'override' },
      { slotIndex: 3, kind: 'item', itemId: 'immortality', origin: 'fallback' },
      { slotIndex: 4, kind: 'item', itemId: 'guardian_helmet', origin: 'fallback' },
      { slotIndex: 5, kind: 'item', itemId: 'valkyries_shield', origin: 'fallback' },
      { slotIndex: 6, kind: 'item', itemId: 'antique_cuirass', origin: 'fallback' },
    ]);
  });

  it('skips guard-colliding items during backfill including roam conceal, honoring waivers', () => {
    // Roam conceal setter (support_enchanter defaultFlexItems ends with winter_crown).
    const heroes = {
      roam_setter_enchanter: makeSyntheticHero('roam_setter_enchanter', {
        archetypeId: 'support_enchanter',
        damageClass: 'magic',
        roles: ['roam'],
        selfTags: ['engage_setter'],
      }),
      mm_colliding: makeSyntheticHero('mm_colliding', {
        archetypeId: 'mm_trinity',
        damageClass: 'physical',
      }),
    };

    const bundle = createSyntheticMutateBundle({
      heroes,
      overrides: {
        roam_setter_enchanter: {
          heroId: 'roam_setter_enchanter',
          patchVerified: 'synthetic-0.0.0',
          bannedItems: ['fleeting_time', 'glowing_wand', 'valkyries_shield', 'immortality'],
        },
        mm_colliding: {
          heroId: 'mm_colliding',
          patchVerified: 'synthetic-0.0.0',
          // sea_halberd (lifebane), malefic_roar (synthetic_armor_buster), golden_staff (gs).
          coreOverrides: ['sea_halberd', 'malefic_roar', 'golden_staff'],
        },
      },
    });

    // conceal skips winter_crown and falls back to guardian_helmet.
    const concealResult = mutateBuild(
      { heroId: 'roam_setter_enchanter', role: 'roam', enemyIds: [] },
      bundle,
    );
    expect(concealResult.slots[0].modifier).toEqual({
      kind: 'roam_blessing',
      id: 'conceal',
    });
    expect(concealResult.slots.slice(1).map((slot) => slot.itemId)).not.toContain(
      'winter_crown',
    );
    expect(concealResult.slots.slice(2).map((slot) => slot.itemId)).toEqual([
      'guardian_helmet',
      'antique_cuirass',
      'radiant_armor',
      'oracle',
    ]);

    // forcedBlessing: 'favor' disables conceal, so winter_crown is allowed in backfill.
    const favorBundle = createSyntheticMutateBundle({
      heroes,
      overrides: {
        roam_setter_enchanter: {
          heroId: 'roam_setter_enchanter',
          patchVerified: 'synthetic-0.0.0',
          forcedBlessing: 'favor',
          bannedItems: ['fleeting_time', 'glowing_wand', 'valkyries_shield', 'immortality'],
        },
      },
    });
    expect(
      mutateBuild(
        { heroId: 'roam_setter_enchanter', role: 'roam', enemyIds: [] },
        favorBundle,
      ).slots.slice(1).map((slot) => slot.itemId),
    ).toContain('winter_crown');

    // SINGLE_ACTIVE_EQUIPMENT waiver allows winter_crown alongside conceal.
    const waivedConcealBundle = createSyntheticMutateBundle({
      heroes,
      overrides: {
        roam_setter_enchanter: {
          heroId: 'roam_setter_enchanter',
          patchVerified: 'synthetic-0.0.0',
          bannedItems: ['fleeting_time', 'glowing_wand', 'valkyries_shield', 'immortality'],
          waivers: [
            {
              guardId: 'SINGLE_ACTIVE_EQUIPMENT',
              reason: 'synthetic waiver test',
              verifiedPatch: 'synthetic-0.0.0',
            },
          ],
        },
      },
    });
    expect(
      mutateBuild(
        { heroId: 'roam_setter_enchanter', role: 'roam', enemyIds: [] },
        waivedConcealBundle,
      ).slots.slice(1).map((slot) => slot.itemId),
    ).toContain('winter_crown');

    // Core sea_halberd + malefic_roar + golden_staff:
    // backfill skips malefic_gun (uniquePassiveId) and picks wind_of_nature + rose_gold_meteor.
    const collisionBundle = createSyntheticMutateBundle({
      heroes,
      overrides: {
        mm_colliding: {
          heroId: 'mm_colliding',
          patchVerified: 'synthetic-0.0.0',
          coreOverrides: ['sea_halberd', 'malefic_roar', 'golden_staff'],
        },
      },
    });
    const mmResult = mutateBuild(
      { heroId: 'mm_colliding', role: 'gold', enemyIds: [] },
      collisionBundle,
    );
    expect(mmResult.slots.slice(1).map((slot) => slot.itemId)).toEqual([
      'sea_halberd',
      'malefic_roar',
      'golden_staff',
      'wind_of_nature',
      'rose_gold_meteor',
    ]);

    // Put dominance_ice (universal lifebane) in core; mage_burst defaultFlexItems has glowing_wand (lifebane)
    // and winter_crown (active). Skip glowing_wand during backfill -> picks divine_glaive, winter_crown, blood_wings.
    const coreWithGsAndBane = createSyntheticMutateBundle({
      heroes: {
        gs_mage: makeSyntheticHero('gs_mage', {
          archetypeId: 'mage_burst',
          damageClass: 'magic',
        }),
      },
      overrides: {
        gs_mage: {
          heroId: 'gs_mage',
          patchVerified: 'synthetic-0.0.0',
          coreOverrides: ['dominance_ice', 'genius_wand'],
        },
      },
    });
    const gsMageResult = mutateBuild(
      { heroId: 'gs_mage', role: 'mid', enemyIds: [] },
      coreWithGsAndBane,
    );
    expect(gsMageResult.slots.slice(1).map((slot) => slot.itemId)).toEqual([
      'dominance_ice',
      'genius_wand',
      'divine_glaive',
      'winter_crown',
      'blood_wings',
    ]);
  });

  it('skips dead_value crit item, duplicate active item, and universal pure offensive item during backfill', () => {
    const heroes = {
      gs_mm: makeSyntheticHero('gs_mm', {
        archetypeId: 'mm_trinity',
        damageClass: 'physical',
      }),
      tank_magic_core: makeSyntheticHero('tank_magic_core', {
        archetypeId: 'tank_roam',
        damageClass: 'physical',
      }),
    };

    const bundle = createSyntheticMutateBundle({
      heroes,
      items: {
        // Temporarily mark malefic_gun as dead_value crit with golden_staff to exercise backfill skipping.
        malefic_gun: {
          id: 'malefic_gun',
          name: 'Synthetic malefic_gun',
          cost: 1000,
          tier: 3,
          damageClass: 'physical',
          defenseChannel: 'none',
          buildsInto: [],
          uniquePassiveIds: [],
          flags: ['has_crit_stat'],
          goldenStaffInteraction: 'dead_value',
          verifiedTooltipHash: 'synthetic_hash_malefic_gun',
        },
        // Mark wind_of_nature as magic pure offensive to verify DAMAGE_CLASS_INTEGRITY skipping.
        wind_of_nature: {
          id: 'wind_of_nature',
          name: 'Synthetic wind_of_nature',
          cost: 1000,
          tier: 3,
          damageClass: 'magic',
          defenseChannel: 'none',
          buildsInto: [],
          uniquePassiveIds: [],
          flags: [],
          goldenStaffInteraction: 'none',
          verifiedTooltipHash: 'synthetic_hash_wind_of_nature',
        },
        // Mark dominance_ice as is_boots to confirm backfill never picks boots.
        dominance_ice: {
          id: 'dominance_ice',
          name: 'Synthetic dominance_ice',
          cost: 1000,
          tier: 3,
          damageClass: 'universal',
          defenseChannel: 'physical',
          buildsInto: [],
          uniquePassiveIds: [],
          flags: ['is_boots'],
          goldenStaffInteraction: 'none',
          verifiedTooltipHash: 'synthetic_hash_dominance_ice',
        },
      },
      overrides: {
        gs_mm: {
          heroId: 'gs_mm',
          patchVerified: 'synthetic-0.0.0',
          coreOverrides: ['golden_staff', 'sea_halberd', 'winter_crown'],
        },
      },
    });

    // golden_staff skips malefic_gun (dead_value), physical hero skips wind_of_nature (magic pure offensive),
    // sea_halberd skips glowing_wand/dominance_ice (also is_boots), leaving rose_gold_meteor + immortality.
    const gsResult = mutateBuild(
      { heroId: 'gs_mm', role: 'gold', enemyIds: [] },
      bundle,
    );
    expect(gsResult.slots.slice(1).map((slot) => slot.itemId)).toEqual([
      'golden_staff',
      'sea_halberd',
      'winter_crown',
      'rose_gold_meteor',
      'immortality',
    ]);

    // Universal archetype (tank_roam) skips dominance_ice (marked is_boots here) and picks defensive items.
    const tankResult = mutateBuild(
      { heroId: 'tank_magic_core', role: 'exp', enemyIds: [] },
      bundle,
    );
    expect(tankResult.slots.slice(1).map((slot) => slot.itemId)).not.toContain(
      'dominance_ice',
    );
    expect(tankResult.slots.slice(1).map((slot) => slot.itemId)).toEqual([
      'antique_cuirass',
      'valkyries_shield',
      'guardian_helmet',
      'immortality',
      'radiant_armor',
    ]);

    // Mark antique_cuirass as pure offensive physical on universal tank_roam -> skipped unless waived.
    const pureOffBundle = createSyntheticMutateBundle({
      heroes,
      items: {
        antique_cuirass: {
          id: 'antique_cuirass',
          name: 'Synthetic antique_cuirass',
          cost: 1000,
          tier: 3,
          damageClass: 'physical',
          defenseChannel: 'none',
          buildsInto: [],
          uniquePassiveIds: [],
          flags: [],
          goldenStaffInteraction: 'none',
          verifiedTooltipHash: 'synthetic_hash_antique_cuirass',
        },
      },
    });
    expect(
      mutateBuild(
        { heroId: 'tank_magic_core', role: 'exp', enemyIds: [] },
        pureOffBundle,
      ).slots.slice(1).map((slot) => slot.itemId),
    ).not.toContain('antique_cuirass');
  });

  it('integrates runGuards to repair conflicting coreOverrides and non-boot forcedBoots, tracking replacement origin/overridden and HERO_BANNED_ITEM warns', () => {
    const heroes = {
      conflict_mm: makeSyntheticHero('conflict_mm', {
        archetypeId: 'mm_trinity',
        damageClass: 'physical',
      }),
      bad_boot_roam: makeSyntheticHero('bad_boot_roam', {
        archetypeId: 'tank_roam',
        damageClass: 'physical',
        roles: ['roam'],
        selfTags: ['engage_setter'],
      }),
    };

    // Two lifebane items in coreOverrides without waiver: runGuards evicts the later one (dominance_ice).
    const conflictBundle = createSyntheticMutateBundle({
      heroes,
      overrides: {
        conflict_mm: {
          heroId: 'conflict_mm',
          patchVerified: 'synthetic-0.0.0',
          coreOverrides: ['sea_halberd', 'dominance_ice', 'golden_staff'],
          bannedItems: ['golden_staff'],
        },
      },
    });

    const conflictResult = mutateBuild(
      { heroId: 'conflict_mm', role: 'gold', enemyIds: [] },
      conflictBundle,
    );

    expect(conflictResult.slots).toHaveLength(6);
    expect(conflictResult.slots[1]).toEqual({
      slotIndex: 2,
      kind: 'item',
      itemId: 'sea_halberd',
      origin: 'override',
    });
    expect(conflictResult.slots[2].origin).toBe('fallback');
    expect(conflictResult.slots[2].itemId).not.toBe('dominance_ice');
    expect(conflictResult.slots[3]).toEqual({
      slotIndex: 4,
      kind: 'item',
      itemId: 'golden_staff',
      origin: 'override',
    });
    expect(conflictResult.guardLogs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          guardId: 'SINGLE_LIFEBANE_PER_HERO',
          severity: 'error',
          itemId: 'dominance_ice',
        }),
        expect.objectContaining({
          guardId: 'HERO_BANNED_ITEM',
          severity: 'warn',
          itemId: 'golden_staff',
        }),
      ]),
    );

    // Same conflict with waiver logs waived and preserves origin: 'override'.
    const waivedBundle = createSyntheticMutateBundle({
      heroes,
      overrides: {
        conflict_mm: {
          heroId: 'conflict_mm',
          patchVerified: 'synthetic-0.0.0',
          coreOverrides: ['sea_halberd', 'dominance_ice', 'golden_staff'],
          waivers: [
            {
              guardId: 'SINGLE_LIFEBANE_PER_HERO',
              reason: 'synthetic lifebane waiver',
              verifiedPatch: 'synthetic-0.0.0',
            },
          ],
        },
      },
    });
    const waivedResult = mutateBuild(
      { heroId: 'conflict_mm', role: 'gold', enemyIds: [] },
      waivedBundle,
    );
    expect(waivedResult.slots[2]).toEqual({
      slotIndex: 3,
      kind: 'item',
      itemId: 'dominance_ice',
      origin: 'override',
    });
    expect(waivedResult.guardLogs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          guardId: 'SINGLE_LIFEBANE_PER_HERO',
          severity: 'waived',
          itemId: 'dominance_ice',
        }),
      ]),
    );

    // Non-boot forcedBoots triggers SINGLE_BOOT_SLOT (and GUARD_CONVERGENCE_FAILURE because
    // fallbackCandidates holds archetype.defaultFlexItems with no boot items).
    const badBootBundle = createSyntheticMutateBundle({
      heroes,
      overrides: {
        bad_boot_roam: {
          heroId: 'bad_boot_roam',
          patchVerified: 'synthetic-0.0.0',
          forcedBoots: 'immortality',
        },
      },
    });
    const badBootResult = mutateBuild(
      { heroId: 'bad_boot_roam', role: 'roam', enemyIds: [] },
      badBootBundle,
    );
    expect(badBootResult.slots[0]).toMatchObject({
      slotIndex: 1,
      kind: 'boot',
      modifier: { kind: 'roam_blessing', id: 'conceal' },
    });
    expect(badBootResult.guardLogs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          guardId: 'SINGLE_BOOT_SLOT',
          severity: 'error',
          itemId: 'immortality',
        }),
        expect.objectContaining({
          guardId: 'GUARD_CONVERGENCE_FAILURE',
          severity: 'error',
          itemId: 'immortality',
        }),
      ]),
    );
  });

  it('does not mutate caller input or bundle objects', () => {
    const bundle = createSyntheticMutateBundle({
      heroes: {
        enemy_cc_1: makeSyntheticHero('enemy_cc_1', { threatTags: ['heavy_cc'] }),
        enemy_cc_2: makeSyntheticHero('enemy_cc_2', { threatTags: ['heavy_cc'] }),
      },
      overrides: {
        synthetic_mm_trinity: {
          heroId: 'synthetic_mm_trinity',
          patchVerified: 'synthetic-0.0.0',
          bannedItems: ['malefic_gun'],
        },
      },
    });
    const input = {
      heroId: 'synthetic_mm_trinity',
      role: 'gold' as const,
      enemyIds: ['enemy_cc_2', 'enemy_cc_1', 'enemy_cc_2'],
    };
    const inputSnapshot = JSON.parse(JSON.stringify(input)) as typeof input;
    const bundleSnapshot = JSON.parse(JSON.stringify(bundle)) as typeof bundle;

    const result = mutateBuild(input, bundle);
    result.emblem.tier1 = 'mutated';

    expect(input).toEqual(inputSnapshot);
    expect(bundle).toEqual(bundleSnapshot);
  });

  it.todo('real-hero regression: Claude/Karrie (mm_trinity) pending real patch data');
  it.todo('real-hero regression: Kagura (mage_burst) pending real patch data');
});

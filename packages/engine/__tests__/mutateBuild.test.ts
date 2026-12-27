import { describe, expect, it } from 'vitest';
import { mutateBuild } from '../mutateBuild.ts';
import {
  createSyntheticMutateBundle,
  makeSyntheticHero,
  makeSyntheticItem,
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
    expect(result.lateGameSwap).toEqual({
      replaceSlot: 1,
      itemId: 'rose_gold_meteor',
      reason: 'Replace swift_boots with rose_gold_meteor in late game.',
    });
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

describe('mutateBuild (slice 07 greedy flex picking & survival promotion)', () => {
  const emptyAffinity = () => ({}) as Record<string, number>;

  function makeAffinity(
    entries: Record<string, Record<string, number>>,
  ) {
    const map: Record<string, Record<string, number>> = {};
    for (const [itemId, row] of Object.entries(entries)) {
      map[itemId] = { ...emptyAffinity(), ...row };
    }
    return map as Parameters<typeof createSyntheticMutateBundle>[0] extends {
      itemAffinity?: infer T;
    }
      ? NonNullable<T>
      : never;
  }

  it('scores greedy flex picks with PRD orthogonal (93.744) > T2 (85.0) > redundant T1 (63.0)', () => {
    const heroes = {
      e_mb_1: makeSyntheticHero('e_mb_1', { threatTags: ['magic_burst'] }),
      e_mb_2: makeSyntheticHero('e_mb_2', { threatTags: ['magic_burst'] }),
      e_mb_3: makeSyntheticHero('e_mb_3', { threatTags: ['magic_burst'] }),
      e_phys_1: makeSyntheticHero('e_phys_1', { threatTags: ['phys_dive_burst'] }),
      e_phys_2: makeSyntheticHero('e_phys_2', { threatTags: ['phys_dive_burst'] }),
      e_heal: makeSyntheticHero('e_heal', { threatTags: ['heavy_heal_shield'] }),
    };

    // Synthetic affinities ONLY for sanity-check formula verification (not real MLBB data).
    const bundle = createSyntheticMutateBundle({
      heroes,
      itemAffinity: makeAffinity({
        // Iter 1: 100 * 1.25 * 1.12 * 1.00 = 140.0 (T1 physical, covers 'physical')
        wind_of_nature: { mm_caster_pen: 1.25 },
        // Iter 2: 100 * 1.05 * 1.24 * 0.72 = 93.744 (T1 universal orthogonal)
        rose_gold_meteor: { mm_caster_pen: 1.05 },
        // Iter 2/3: 85 * 1.00 * 1.00 * 1.00 = 85.0 (T2 anti-heal)
        sea_halberd: { mm_caster_pen: 1.0 },
        // Iter 2/3: 100 * 1.25 * 1.12 * 0.45 = 63.0 (T1 physical redundant)
        antique_cuirass: { mm_caster_pen: 1.25 },
      }),
    });

    const result = mutateBuild(
      {
        heroId: 'synthetic_mm_caster_pen',
        role: 'gold',
        enemyIds: ['e_mb_1', 'e_mb_2', 'e_mb_3', 'e_phys_1', 'e_phys_2', 'e_heal'],
      },
      bundle,
    );

    // mm_caster_pen has C=2 (core: blade_of_the_heptaseas, malefic_roar), flexBudget=3.
    expect(result.guardLogs.filter((log) => log.severity === 'error')).toEqual([]);
    expect(result.slots.slice(1)).toEqual([
      { slotIndex: 2, kind: 'item', itemId: 'blade_of_the_heptaseas', origin: 'core' },
      { slotIndex: 3, kind: 'item', itemId: 'malefic_roar', origin: 'core' },
      {
        slotIndex: 4,
        kind: 'item',
        itemId: 'wind_of_nature',
        origin: 'flex',
        tier: 'T1',
        matchedEnemyIds: ['e_phys_1', 'e_phys_2'],
      },
      {
        slotIndex: 5,
        kind: 'item',
        itemId: 'rose_gold_meteor',
        origin: 'flex',
        tier: 'T1',
        matchedEnemyIds: ['e_mb_1', 'e_mb_2', 'e_mb_3'],
      },
      {
        slotIndex: 6,
        kind: 'item',
        itemId: 'sea_halberd',
        origin: 'flex',
        tier: 'T2',
        matchedEnemyIds: ['e_heal'],
      },
    ]);
  });

  it('promotes t1Flex for C in {0, 1, 2, 3}, skips C > 3 and pin_all, and checks pick-time gate', () => {
    const heroes = {
      e_mb_1: makeSyntheticHero('e_mb_1', { threatTags: ['magic_burst'] }),
      e_mb_2: makeSyntheticHero('e_mb_2', { threatTags: ['magic_burst'] }),
      e_heal_1: makeSyntheticHero('e_heal_1', { threatTags: ['heavy_heal_shield'] }),
      e_heal_2: makeSyntheticHero('e_heal_2', { threatTags: ['heavy_heal_shield'] }),
      e_heal_3: makeSyntheticHero('e_heal_3', { threatTags: ['heavy_heal_shield'] }),
    };

    // C=3, allow_slot4_survival (mage_burst):
    // glowing_wand T2 scores 85 * 1.15 * 1.24 = 121.21 (pick 1),
    // winter_crown T1 h=2 scores 100 * 0.8 * 1.12 = 89.6 < 100 (pick 2, still qualifies via h>=2!).
    // t1Flex promotes to Slot 4, right-shifting core[2] (holy_crystal) to Slot 5!
    const c3Bundle = createSyntheticMutateBundle({
      heroes,
      itemAffinity: makeAffinity({
        glowing_wand: { mage_burst: 1.15 },
        winter_crown: { mage_burst: 0.8 },
      }),
    });
    const c3Result = mutateBuild(
      {
        heroId: 'synthetic_mage_burst',
        role: 'mid',
        enemyIds: ['e_mb_1', 'e_mb_2', 'e_heal_1', 'e_heal_2', 'e_heal_3'],
      },
      c3Bundle,
    );
    expect(c3Result.slots.slice(1)).toEqual([
      { slotIndex: 2, kind: 'item', itemId: 'genius_wand', origin: 'core' },
      { slotIndex: 3, kind: 'item', itemId: 'lightning_truncheon', origin: 'core' },
      {
        slotIndex: 4,
        kind: 'item',
        itemId: 'winter_crown',
        origin: 'flex',
        tier: 'T1',
        matchedEnemyIds: ['e_mb_1', 'e_mb_2'],
      },
      { slotIndex: 5, kind: 'item', itemId: 'holy_crystal', origin: 'core' },
      {
        slotIndex: 6,
        kind: 'item',
        itemId: 'glowing_wand',
        origin: 'flex',
        tier: 'T2',
        matchedEnemyIds: ['e_heal_1', 'e_heal_2', 'e_heal_3'],
      },
    ]);

    // C=2 (mage_dps_burn): t1Flex lands at Slot 4 ahead of higher-scoring T3/T4/T2 flex pick.
    // Use wishing_lantern (T3 via high_hp_tank) since glowing_wand is already core.
    const c2Bundle = createSyntheticMutateBundle({
      heroes: {
        ...heroes,
        e_tank_1: makeSyntheticHero('e_tank_1', { threatTags: ['high_hp_tank'] }),
        e_tank_2: makeSyntheticHero('e_tank_2', { threatTags: ['high_hp_tank'] }),
        e_tank_3: makeSyntheticHero('e_tank_3', { threatTags: ['high_hp_tank'] }),
      },
      itemAffinity: makeAffinity({
        // T3 h=3: 70 * 1.25 * 1.24 = 108.5 (pick 1)
        wishing_lantern: { mage_dps_burn: 1.25 },
        // T1 h=1: 100 * 1.00 * 1.00 = 100.0 (pick 2, qualifies via score >= 100!)
        winter_crown: { mage_dps_burn: 1.0 },
      }),
    });
    const c2Result = mutateBuild(
      {
        heroId: 'synthetic_mage_dps_burn',
        role: 'mid',
        enemyIds: ['e_mb_1', 'e_tank_1', 'e_tank_2', 'e_tank_3'],
      },
      c2Bundle,
    );
    expect(c2Result.slots.slice(1).map((s) => s.itemId)).toEqual([
      'enchanted_talisman',
      'glowing_wand',
      'winter_crown',
      'wishing_lantern',
      'ice_queen_wand',
    ]);
    expect(c2Result.slots[3]).toMatchObject({
      slotIndex: 4,
      origin: 'flex',
      tier: 'T1',
      matchedEnemyIds: ['e_mb_1'],
    });

    // C=1 (tank_jungle): t1Flex (h=2, score < 100) promotes to Slot 3 ahead of higher-scoring T2.
    const c1Bundle = createSyntheticMutateBundle({
      heroes,
      itemAffinity: makeAffinity({
        dominance_ice: { tank_jungle: 1.2 }, // T2 h=3 -> 126.48
        valkyries_shield: { tank_jungle: 0.7 }, // T1 h=2 -> 78.4 < 100
      }),
    });
    const c1Result = mutateBuild(
      {
        heroId: 'synthetic_tank_jungle',
        role: 'jungle',
        enemyIds: ['e_mb_1', 'e_mb_2', 'e_heal_1', 'e_heal_2', 'e_heal_3'],
      },
      c1Bundle,
    );
    expect(c1Result.slots.slice(1).map((s) => s.itemId)).toEqual([
      'guardian_helmet',
      'valkyries_shield',
      'dominance_ice',
      'antique_cuirass',
      'radiant_armor',
    ]);

    // C=0 (tank_roam, non-conceal via forcedBlessing): t1Flex promotes to Slot 2.
    const c0Bundle = createSyntheticMutateBundle({
      heroes,
      overrides: {
        synthetic_tank_roam: {
          heroId: 'synthetic_tank_roam',
          patchVerified: 'synthetic-0.0.0',
          forcedBlessing: 'favor',
        },
      },
      itemAffinity: makeAffinity({
        dominance_ice: { tank_roam: 1.2 }, // T2 h=3 -> 126.48
        valkyries_shield: { tank_roam: 0.7 }, // T1 h=2 -> 78.4
      }),
    });
    const c0Result = mutateBuild(
      {
        heroId: 'synthetic_tank_roam',
        role: 'roam',
        enemyIds: ['e_mb_1', 'e_mb_2', 'e_heal_1', 'e_heal_2', 'e_heal_3'],
      },
      c0Bundle,
    );
    expect(c0Result.slots.slice(1).map((s) => s.itemId)).toEqual([
      'valkyries_shield',
      'dominance_ice',
      'antique_cuirass',
      'guardian_helmet',
      'immortality',
    ]);

    // h_i === 1 && score < 100 does NOT promote.
    const noPromoteBundle = createSyntheticMutateBundle({
      heroes,
      itemAffinity: makeAffinity({
        glowing_wand: { mage_burst: 1.2 }, // T2 h=3 -> 126.48
        winter_crown: { mage_burst: 0.9 }, // T1 h=1 -> 90.0 < 100
      }),
    });
    const noPromoteResult = mutateBuild(
      {
        heroId: 'synthetic_mage_burst',
        role: 'mid',
        enemyIds: ['e_mb_1', 'e_heal_1', 'e_heal_2', 'e_heal_3'],
      },
      noPromoteBundle,
    );
    expect(noPromoteResult.slots.slice(1).map((s) => s.itemId)).toEqual([
      'genius_wand',
      'lightning_truncheon',
      'holy_crystal',
      'glowing_wand',
      'winter_crown',
    ]);

    // pin_all (mm_trinity) NEVER promotes even when t1Flex has h >= 2 and score >= 100.
    const pinAllBundle = createSyntheticMutateBundle({
      heroes,
      itemAffinity: makeAffinity({
        sea_halberd: { mm_trinity: 1.2 }, // T2 h=3 -> 126.48
        rose_gold_meteor: { mm_trinity: 1.05 }, // T1 h=2 -> 117.6
      }),
    });
    const pinAllResult = mutateBuild(
      {
        heroId: 'synthetic_mm_trinity',
        role: 'gold',
        enemyIds: ['e_mb_1', 'e_mb_2', 'e_heal_1', 'e_heal_2', 'e_heal_3'],
      },
      pinAllBundle,
    );
    expect(pinAllResult.slots.slice(1).map((s) => s.itemId)).toEqual([
      'corrosion_scythe',
      'demon_hunter_sword',
      'golden_staff',
      'sea_halberd',
      'rose_gold_meteor',
    ]);

    // C > 3 (coreOverrides with 4 items) never crashes or shifts core items.
    const c4Bundle = createSyntheticMutateBundle({
      heroes,
      overrides: {
        synthetic_mage_burst: {
          heroId: 'synthetic_mage_burst',
          patchVerified: 'synthetic-0.0.0',
          coreOverrides: [
            'genius_wand',
            'lightning_truncheon',
            'holy_crystal',
            'blood_wings',
          ],
        },
      },
      itemAffinity: makeAffinity({
        winter_crown: { mage_burst: 1.1 },
      }),
    });
    const c4Result = mutateBuild(
      {
        heroId: 'synthetic_mage_burst',
        role: 'mid',
        enemyIds: ['e_mb_1', 'e_mb_2'],
      },
      c4Bundle,
    );
    expect(c4Result.slots.slice(1)).toEqual([
      { slotIndex: 2, kind: 'item', itemId: 'genius_wand', origin: 'override' },
      { slotIndex: 3, kind: 'item', itemId: 'lightning_truncheon', origin: 'override' },
      { slotIndex: 4, kind: 'item', itemId: 'holy_crystal', origin: 'override' },
      { slotIndex: 5, kind: 'item', itemId: 'blood_wings', origin: 'override' },
      {
        slotIndex: 6,
        kind: 'item',
        itemId: 'winter_crown',
        origin: 'flex',
        tier: 'T1',
        matchedEnemyIds: ['e_mb_1', 'e_mb_2'],
      },
    ]);
    for (const slot of c4Result.slots.slice(1, 5)) {
      expect('tier' in slot).toBe(false);
      expect('matchedEnemyIds' in slot).toBe(false);
    }
    for (const slot of c3Result.slots.slice(1)) {
      if (slot.kind === 'item' && slot.origin !== 'flex') {
        expect('tier' in slot).toBe(false);
        expect('matchedEnemyIds' in slot).toBe(false);
      }
    }
  });

  it('keeps coveredChannels empty initially and marks both channels for universal T1 flex', () => {
    const heroes = {
      e_phys_1: makeSyntheticHero('e_phys_1', { threatTags: ['phys_dive_burst'] }),
      e_phys_2: makeSyntheticHero('e_phys_2', { threatTags: ['phys_dive_burst'] }),
      e_mdps_1: makeSyntheticHero('e_mdps_1', { threatTags: ['magic_dps'] }),
      e_mdps_2: makeSyntheticHero('e_mdps_2', { threatTags: ['magic_dps'] }),
      e_mb_1: makeSyntheticHero('e_mb_1', { threatTags: ['magic_burst'] }),
      e_mb_2: makeSyntheticHero('e_mb_2', { threatTags: ['magic_burst'] }),
      e_heal: makeSyntheticHero('e_heal', { threatTags: ['heavy_heal_shield'] }),
    };

    // tough_boots (magic) + valkyries_shield (magic defensive core) must NOT mark 'magic' covered.
    // Pick 1: wind_of_nature (physical, T1, h=2 -> 140.0).
    // Pick 2: radiant_armor (magic, T1, h=2 -> 100 * 1.0 * 1.12 * 0.72 = 80.64)
    //   beats sea_halberd (T2, h=1 -> 85 * 0.94 = 79.9).
    const magicBootAndCoreBundle = createSyntheticMutateBundle({
      heroes,
      overrides: {
        synthetic_mm_caster_pen: {
          heroId: 'synthetic_mm_caster_pen',
          patchVerified: 'synthetic-0.0.0',
          forcedBoots: 'tough_boots',
          coreOverrides: ['valkyries_shield', 'malefic_roar'],
        },
      },
      itemAffinity: makeAffinity({
        wind_of_nature: { mm_caster_pen: 1.25 },
        radiant_armor: { mm_caster_pen: 1.0 },
        sea_halberd: { mm_caster_pen: 0.94 },
      }),
    });
    const magicBootResult = mutateBuild(
      {
        heroId: 'synthetic_mm_caster_pen',
        role: 'gold',
        enemyIds: ['e_phys_1', 'e_phys_2', 'e_mdps_1', 'e_mdps_2', 'e_heal'],
      },
      magicBootAndCoreBundle,
    );
    expect(magicBootResult.slots[0].itemId).toBe('tough_boots');
    expect(magicBootResult.slots.slice(3).map((s) => s.itemId)).toEqual([
      'wind_of_nature',
      'radiant_armor',
      'sea_halberd',
    ]);

    // warrior_boots (physical) + antique_cuirass (physical defensive core) must NOT mark 'physical' covered.
    const physBootAndCoreBundle = createSyntheticMutateBundle({
      heroes,
      overrides: {
        synthetic_mm_caster_pen: {
          heroId: 'synthetic_mm_caster_pen',
          patchVerified: 'synthetic-0.0.0',
          forcedBoots: 'warrior_boots',
          coreOverrides: ['antique_cuirass', 'malefic_roar'],
        },
      },
      itemAffinity: makeAffinity({
        radiant_armor: { mm_caster_pen: 1.25 },
        wind_of_nature: { mm_caster_pen: 1.0 },
        sea_halberd: { mm_caster_pen: 0.94 },
      }),
    });
    const physBootResult = mutateBuild(
      {
        heroId: 'synthetic_mm_caster_pen',
        role: 'gold',
        enemyIds: ['e_phys_1', 'e_phys_2', 'e_mdps_1', 'e_mdps_2', 'e_heal'],
      },
      physBootAndCoreBundle,
    );
    expect(physBootResult.slots[0].itemId).toBe('warrior_boots');
    expect(physBootResult.slots.slice(3).map((s) => s.itemId)).toEqual([
      'radiant_armor',
      'wind_of_nature',
      'sea_halberd',
    ]);

    // Picking a 'universal' T1 flex item marks BOTH 'physical' and 'magic' covered.
    // Pick 1: rose_gold_meteor (universal, T1, h=2 -> 140.0).
    // Both wind_of_nature (physical, h=2 -> 50.4) and radiant_armor (magic, h=2 -> 50.4)
    // become redundant (0.45^1) and lose to sea_halberd (T2, h=1 -> 68.0).
    const universalBundle = createSyntheticMutateBundle({
      heroes,
      itemAffinity: makeAffinity({
        rose_gold_meteor: { mm_caster_pen: 1.25 },
        wind_of_nature: { mm_caster_pen: 1.0 },
        radiant_armor: { mm_caster_pen: 1.0 },
        sea_halberd: { mm_caster_pen: 0.8 },
      }),
    });
    const universalResult = mutateBuild(
      {
        heroId: 'synthetic_mm_caster_pen',
        role: 'gold',
        enemyIds: ['e_mb_1', 'e_mb_2', 'e_phys_1', 'e_phys_2', 'e_mdps_1', 'e_mdps_2', 'e_heal'],
      },
      universalBundle,
    );
    expect(universalResult.slots.slice(3).map((s) => s.itemId)).toEqual([
      'rose_gold_meteor',
      'sea_halberd',
      'wind_of_nature',
    ]);
  });

  it('applies carry h<2 redundant decay, 0.45^n, frontline 0.75^n, non-T1 0.60^n, vol cap at 1.36, and skips h=0 / affinity<=0', () => {
    const heroes = {
      e_phys_1: makeSyntheticHero('e_phys_1', { threatTags: ['phys_dive_burst'] }),
      e_phys_2: makeSyntheticHero('e_phys_2', { threatTags: ['phys_dive_burst'] }),
      e_mdps_1: makeSyntheticHero('e_mdps_1', { threatTags: ['magic_dps'] }),
      e_mb_1: makeSyntheticHero('e_mb_1', { threatTags: ['magic_burst'] }),
      e_mb_2: makeSyntheticHero('e_mb_2', { threatTags: ['magic_burst'] }),
      e_mb_5: makeSyntheticHero('e_mb_5', { threatTags: ['magic_burst'] }),
      e_heal: makeSyntheticHero('e_heal', { threatTags: ['heavy_heal_shield'] }),
      e_armor: makeSyntheticHero('e_armor', { threatTags: ['high_armor_stack'] }),
      e_poke: makeSyntheticHero('e_poke', { threatTags: ['poke_siege'] }),
      e_crit: makeSyntheticHero('e_crit', { threatTags: ['crit_mm'] }),
    };

    // Carry orthogonal with h_i = 1 gets redundant 0.45 (45.0), NOT 0.72 (72.0).
    // Sea Halberd T2 scores 85 * 0.7 = 59.5, sitting cleanly between 45.0 and 72.0.
    const h1ChannelBundle = createSyntheticMutateBundle({
      heroes,
      itemAffinity: makeAffinity({
        wind_of_nature: { mm_caster_pen: 1.25 }, // T1 phys h=2 -> 140.0
        radiant_armor: { mm_caster_pen: 1.0 }, // T1 magic h=1 -> 45.0 (redundant)
        sea_halberd: { mm_caster_pen: 0.7 }, // T2 h=1 -> 59.5
      }),
    });
    const h1ChannelResult = mutateBuild(
      {
        heroId: 'synthetic_mm_caster_pen',
        role: 'gold',
        enemyIds: ['e_phys_1', 'e_phys_2', 'e_mdps_1', 'e_heal'],
      },
      h1ChannelBundle,
    );
    expect(h1ChannelResult.slots.slice(3).map((s) => s.itemId)).toEqual([
      'wind_of_nature',
      'sea_halberd',
      'radiant_armor',
    ]);

    const h1UniversalBundle = createSyntheticMutateBundle({
      heroes,
      itemAffinity: makeAffinity({
        wind_of_nature: { mm_caster_pen: 1.25 }, // T1 phys h=2 -> 140.0
        rose_gold_meteor: { mm_caster_pen: 1.0 }, // T1 universal h=1 -> 45.0 (redundant)
        sea_halberd: { mm_caster_pen: 0.7 }, // T2 h=1 -> 59.5
      }),
    });
    const h1UniversalResult = mutateBuild(
      {
        heroId: 'synthetic_mm_caster_pen',
        role: 'gold',
        enemyIds: ['e_phys_1', 'e_phys_2', 'e_mb_1', 'e_heal'],
      },
      h1UniversalBundle,
    );
    expect(h1UniversalResult.slots.slice(3).map((s) => s.itemId)).toEqual([
      'wind_of_nature',
      'sea_halberd',
      'rose_gold_meteor',
    ]);

    // Carry 2nd redundant T1 uses 0.45^2 = 0.2025 (27.216), NOT 0.45 (60.48).
    // fighter_burst has C=1, flexBudget=4.
    const powBundle = createSyntheticMutateBundle({
      heroes,
      itemAffinity: makeAffinity({
        rose_gold_meteor: { fighter_burst: 1.25 }, // iter 1: 140.0 (n->1, covers both)
        wind_of_nature: { fighter_burst: 1.2 }, // iter 2: 100*1.2*1.12*0.45 = 60.48 (n->2)
        antique_cuirass: { fighter_burst: 1.2 }, // iter 3: 100*1.2*1.12*0.45^2 = 27.216
        sea_halberd: { fighter_burst: 0.5 }, // iter 3: 85*0.5 = 42.5 (> 27.216, < 60.48)
      }),
    });
    const powResult = mutateBuild(
      {
        heroId: 'synthetic_fighter_burst',
        role: 'exp',
        enemyIds: ['e_mb_1', 'e_mb_2', 'e_phys_1', 'e_phys_2', 'e_heal'],
      },
      powBundle,
    );
    expect(powResult.slots.slice(2).map((s) => s.itemId)).toEqual([
      'rose_gold_meteor',
      'antique_cuirass',
      'sea_halberd',
      'wind_of_nature',
    ]);

    // Frontline (tank_roam, C=0, flexBudget=5) applies 0.75^n on T1 even when channel covered & h=1.
    // Iter 1: antique_cuirass (T1 phys h=1 -> 120.0, n->1)
    // Iter 2: valkyries_shield ties blade_armor at 100*0.75 = 75.0 (> dominance_ice 68.0);
    //   valkyries_shield wins via tank_roam defaultFlexItems index (2 vs Infinity), n->2.
    // Iter 3: dominance_ice (T2 h=1 -> 68.0 > blade_armor 56.25)
    // Iter 4: blade_armor (T1 phys h=1 -> 100*0.75^2 = 56.25 > oracle 52.25)
    // Iter 5: oracle (T4 h=1 -> 55*0.95 = 52.25)
    const frontlineBundle = createSyntheticMutateBundle({
      heroes,
      overrides: {
        synthetic_tank_roam: {
          heroId: 'synthetic_tank_roam',
          patchVerified: 'synthetic-0.0.0',
          forcedBlessing: 'favor',
        },
      },
      itemAffinity: makeAffinity({
        antique_cuirass: { tank_roam: 1.2 },
        blade_armor: { tank_roam: 1.0 },
        dominance_ice: { tank_roam: 0.8 },
        valkyries_shield: { tank_roam: 1.0 },
        oracle: { tank_roam: 0.95 },
      }),
    });
    const frontlineResult = mutateBuild(
      {
        heroId: 'synthetic_tank_roam',
        role: 'roam',
        enemyIds: ['e_phys_1', 'e_crit', 'e_heal', 'e_mb_1'],
      },
      frontlineBundle,
    );
    expect(frontlineResult.slots.slice(1).map((s) => s.itemId)).toEqual([
      'antique_cuirass',
      'valkyries_shield',
      'dominance_ice',
      'blade_armor',
      'oracle',
    ]);

    // Non-T1 (T4) decay applies 0.60^n:
    // fighter_burst (C=1, flexBudget=4, defaultFlexItems includes 'immortality' at index 4):
    // Iter 1: immortality wins 66.0 tie via defaultFlexItems index (4 vs Infinity), n->1.
    // Iter 2: chastise_pauldron beats oracle at 55*1.2*0.60 = 39.6 via lexical order, n->2.
    // Iter 3: malefic_gun (T3 h=1 -> 70*0.4 = 28.0 > oracle 55*1.2*0.36 = 23.76).
    // Iter 4: oracle (T4 h=1 -> 23.76).
    const nonT1Bundle = createSyntheticMutateBundle({
      heroes,
      itemAffinity: makeAffinity({
        chastise_pauldron: { fighter_burst: 1.2 },
        oracle: { fighter_burst: 1.2 },
        immortality: { fighter_burst: 1.2 },
        malefic_gun: { fighter_burst: 0.4 },
      }),
    });
    const nonT1Result = mutateBuild(
      {
        heroId: 'synthetic_fighter_burst',
        role: 'exp',
        enemyIds: ['e_crit', 'e_poke', 'e_armor', 'e_phys_1'],
      },
      nonT1Bundle,
    );
    expect(nonT1Result.slots.slice(2).map((s) => s.itemId)).toEqual([
      'immortality',
      'chastise_pauldron',
      'malefic_gun',
      'oracle',
    ]);

    // vol(h) caps at 1.36 for 4+ enemies:
    // valkyries_shield hits 5 magic_burst (vol=1.36 -> 136.0);
    // antique_cuirass hits 4 phys_dive_burst (vol=1.36, affinity 1.01 -> 137.36 > 136.0).
    const volCapBundle = createSyntheticMutateBundle({
      heroes: {
        ...heroes,
        e_dual_1: makeSyntheticHero('e_dual_1', {
          threatTags: ['magic_burst', 'phys_dive_burst'],
        }),
        e_dual_2: makeSyntheticHero('e_dual_2', {
          threatTags: ['magic_burst', 'phys_dive_burst'],
        }),
        e_dual_3: makeSyntheticHero('e_dual_3', {
          threatTags: ['magic_burst', 'phys_dive_burst'],
        }),
        e_dual_4: makeSyntheticHero('e_dual_4', {
          threatTags: ['magic_burst', 'phys_dive_burst'],
        }),
      },
      itemAffinity: makeAffinity({
        valkyries_shield: { mm_caster_pen: 1.0 },
        antique_cuirass: { mm_caster_pen: 1.01 },
        // zero-hit (no high_hp_tank in enemyIds) and affinity <= 0 must be skipped.
        demon_hunter_sword: { mm_caster_pen: 1.25 },
        sea_halberd: { mm_caster_pen: 0 },
        oracle: { mm_caster_pen: -1.0 },
      }),
    });
    const volCapResult = mutateBuild(
      {
        heroId: 'synthetic_mm_caster_pen',
        role: 'gold',
        enemyIds: ['e_dual_1', 'e_dual_2', 'e_dual_3', 'e_dual_4', 'e_mb_5'],
      },
      volCapBundle,
    );
    expect(volCapResult.slots.slice(3, 5).map((s) => s.itemId)).toEqual([
      'antique_cuirass',
      'valkyries_shield',
    ]);
    expect(volCapResult.slots[5]).toEqual({
      slotIndex: 6,
      kind: 'item',
      itemId: 'blade_of_despair',
      origin: 'default_flex',
    });
  });

  it('skips dead_value and applies 0.65 penalty for converts_to_aspd and ult_passive_only under golden_staff', () => {
    const heroes = {
      e_phys: makeSyntheticHero('e_phys', { threatTags: ['phys_dive_burst'] }),
      e_mb: makeSyntheticHero('e_mb', { threatTags: ['magic_burst'] }),
      e_heal: makeSyntheticHero('e_heal', { threatTags: ['heavy_heal_shield'] }),
      e_armor: makeSyntheticHero('e_armor', { threatTags: ['high_armor_stack'] }),
    };

    const baseItems = createSyntheticMutateBundle().items;
    const customItems = {
      wind_of_nature: {
        ...baseItems.wind_of_nature!,
        flags: ['is_active_equipment', 'defensive', 'has_crit_stat'] as (
          | 'is_active_equipment'
          | 'defensive'
          | 'has_crit_stat'
        )[],
        goldenStaffInteraction: 'dead_value' as const,
      },
      rose_gold_meteor: {
        ...baseItems.rose_gold_meteor!,
        flags: ['defensive', 'has_crit_stat'] as ('defensive' | 'has_crit_stat')[],
        goldenStaffInteraction: 'converts_to_aspd' as const,
      },
      antique_cuirass: {
        ...baseItems.antique_cuirass!,
        flags: ['defensive', 'has_crit_stat'] as ('defensive' | 'has_crit_stat')[],
        goldenStaffInteraction: 'ult_passive_only' as const,
      },
    };

    const bundle = createSyntheticMutateBundle({
      heroes,
      items: customItems,
      // Waive NO_CRIT_WITH_GOLDEN_STAFF to prove Step 3 gsPenalty still skips dead_value.
      overrides: {
        synthetic_mm_trinity: {
          heroId: 'synthetic_mm_trinity',
          patchVerified: 'synthetic-0.0.0',
          waivers: [
            {
              guardId: 'NO_CRIT_WITH_GOLDEN_STAFF',
              reason: 'synthetic gs skip check',
              verifiedPatch: 'synthetic-0.0.0',
            },
          ],
        },
      },
      itemAffinity: makeAffinity({
        // dead_value -> skipped (0) even with waiver
        wind_of_nature: { mm_trinity: 1.25 },
        // ult_passive_only -> 100 * 1.2 * 0.65 = 78.0 (< 80.75)
        antique_cuirass: { mm_trinity: 1.2 },
        // converts_to_aspd -> 100 * 1.0 * 0.65 = 65.0 (< 70.0)
        rose_gold_meteor: { mm_trinity: 1.0 },
        // T2 -> 85 * 0.95 = 80.75
        sea_halberd: { mm_trinity: 0.95 },
        // T3 -> 70 * 1.0 = 70.0
        malefic_gun: { mm_trinity: 1.0 },
      }),
    });

    const result = mutateBuild(
      {
        heroId: 'synthetic_mm_trinity',
        role: 'gold',
        enemyIds: ['e_phys', 'e_mb', 'e_heal', 'e_armor'],
      },
      bundle,
    );
    expect(result.slots.slice(4).map((s) => s.itemId)).toEqual([
      'sea_halberd',
      'antique_cuirass',
    ]);

    // Ban antique_cuirass and sea_halberd: malefic_gun (70.0) beats rose_gold_meteor (65.0),
    // proving converts_to_aspd also took 0.65 instead of 1.0 (100.0).
    const convertsBundle = createSyntheticMutateBundle({
      heroes,
      items: customItems,
      overrides: {
        synthetic_mm_trinity: {
          heroId: 'synthetic_mm_trinity',
          patchVerified: 'synthetic-0.0.0',
          bannedItems: ['antique_cuirass', 'sea_halberd'],
        },
      },
      itemAffinity: bundle.itemAffinity,
    });
    const convertsResult = mutateBuild(
      {
        heroId: 'synthetic_mm_trinity',
        role: 'gold',
        enemyIds: ['e_phys', 'e_mb', 'e_heal', 'e_armor'],
      },
      convertsBundle,
    );
    expect(convertsResult.slots.slice(4).map((s) => s.itemId)).toEqual([
      'malefic_gun',
      'rose_gold_meteor',
    ]);
  });

  it('prunes colliding candidates in-loop from boot conceal, core, and prior flex picks while honoring waivers', () => {
    const heroes = {
      e_mb: makeSyntheticHero('e_mb', { threatTags: ['magic_burst'] }),
      e_phys: makeSyntheticHero('e_phys', { threatTags: ['phys_dive_burst'] }),
      e_heal: makeSyntheticHero('e_heal', { threatTags: ['heavy_heal_shield'] }),
      e_armor: makeSyntheticHero('e_armor', { threatTags: ['high_armor_stack'] }),
    };

    // Roam conceal setter: winter_crown outscores valkyries_shield but is pruned in Step 3.
    const concealBundle = createSyntheticMutateBundle({
      heroes,
      itemAffinity: makeAffinity({
        winter_crown: { tank_roam: 1.25 },
        valkyries_shield: { tank_roam: 1.0 },
      }),
    });
    const concealResult = mutateBuild(
      { heroId: 'synthetic_tank_roam', role: 'roam', enemyIds: ['e_mb'] },
      concealBundle,
    );
    expect(concealResult.guardLogs.filter((log) => log.severity === 'error')).toEqual([]);
    expect(concealResult.slots[1]).toEqual({
      slotIndex: 2,
      kind: 'item',
      itemId: 'valkyries_shield',
      origin: 'flex',
      tier: 'T1',
      matchedEnemyIds: ['e_mb'],
    });

    // Waiving SINGLE_ACTIVE_EQUIPMENT lets Step 3 pick winter_crown alongside conceal.
    const waivedBundle = createSyntheticMutateBundle({
      heroes,
      overrides: {
        synthetic_tank_roam: {
          heroId: 'synthetic_tank_roam',
          patchVerified: 'synthetic-0.0.0',
          waivers: [
            {
              guardId: 'SINGLE_ACTIVE_EQUIPMENT',
              reason: 'synthetic conceal waiver',
              verifiedPatch: 'synthetic-0.0.0',
            },
          ],
        },
      },
      itemAffinity: concealBundle.itemAffinity,
    });
    const waivedResult = mutateBuild(
      { heroId: 'synthetic_tank_roam', role: 'roam', enemyIds: ['e_mb'] },
      waivedBundle,
    );
    expect(waivedResult.slots[1]).toMatchObject({
      slotIndex: 2,
      itemId: 'winter_crown',
      origin: 'flex',
      tier: 'T1',
    });
    expect(waivedResult.guardLogs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          guardId: 'SINGLE_ACTIVE_EQUIPMENT',
          severity: 'waived',
        }),
      ]),
    );

    // Core sea_halberd (lifebane) + malefic_roar (uniquePassiveIds) + winter_crown (active)
    // prune dominance_ice, malefic_gun, and wind_of_nature inside Step 3.
    const corePruneBundle = createSyntheticMutateBundle({
      heroes,
      overrides: {
        synthetic_mm_trinity: {
          heroId: 'synthetic_mm_trinity',
          patchVerified: 'synthetic-0.0.0',
          coreOverrides: ['sea_halberd', 'malefic_roar', 'winter_crown'],
        },
      },
      itemAffinity: makeAffinity({
        dominance_ice: { mm_trinity: 1.25 },
        malefic_gun: { mm_trinity: 1.25 },
        wind_of_nature: { mm_trinity: 1.25 },
        rose_gold_meteor: { mm_trinity: 0.9 },
        antique_cuirass: { mm_trinity: 0.8 },
      }),
    });
    const corePruneResult = mutateBuild(
      {
        heroId: 'synthetic_mm_trinity',
        role: 'gold',
        enemyIds: ['e_mb', 'e_phys', 'e_heal', 'e_armor'],
      },
      corePruneBundle,
    );
    expect(corePruneResult.guardLogs.filter((log) => log.severity === 'error')).toEqual([]);
    expect(corePruneResult.slots.slice(4)).toEqual([
      {
        slotIndex: 5,
        kind: 'item',
        itemId: 'rose_gold_meteor',
        origin: 'flex',
        tier: 'T1',
        matchedEnemyIds: ['e_mb'],
      },
      {
        slotIndex: 6,
        kind: 'item',
        itemId: 'antique_cuirass',
        origin: 'flex',
        tier: 'T1',
        matchedEnemyIds: ['e_phys'],
      },
    ]);

    // Prior Step-3 flex pick wind_of_nature (active) prunes winter_crown (active) in iteration 2.
    const flexPruneBundle = createSyntheticMutateBundle({
      heroes,
      overrides: {
        synthetic_mm_trinity: {
          heroId: 'synthetic_mm_trinity',
          patchVerified: 'synthetic-0.0.0',
          coreOverrides: ['corrosion_scythe', 'demon_hunter_sword', 'blade_of_despair'],
        },
      },
      itemAffinity: makeAffinity({
        // wind_of_nature hits e_phys (h=1 -> 125.0); winter_crown hits e_mb+e_phys (h=2 -> 112.0).
        wind_of_nature: { mm_trinity: 1.25 },
        winter_crown: { mm_trinity: 1.0 },
        rose_gold_meteor: { mm_trinity: 0.9 },
      }),
    });
    const flexPruneResult = mutateBuild(
      {
        heroId: 'synthetic_mm_trinity',
        role: 'gold',
        enemyIds: ['e_mb', 'e_phys'],
      },
      flexPruneBundle,
    );
    expect(flexPruneResult.guardLogs.filter((log) => log.severity === 'error')).toEqual([]);
    expect(flexPruneResult.slots.slice(4).map((s) => s.itemId)).toEqual([
      'wind_of_nature',
      'rose_gold_meteor',
    ]);
  });

  it('breaks ties by score DESC -> h_i DESC -> defaultFlexItems index ASC -> lexical itemId ASC', () => {
    const heroes = {
      e_mb_1: makeSyntheticHero('e_mb_1', { threatTags: ['magic_burst'] }),
      e_mb_2: makeSyntheticHero('e_mb_2', { threatTags: ['magic_burst'] }),
      e_phys_1: makeSyntheticHero('e_phys_1', { threatTags: ['phys_dive_burst'] }),
      e_crit_1: makeSyntheticHero('e_crit_1', { threatTags: ['crit_mm'] }),
    };

    const mmCoreOverride = {
      synthetic_mm_caster_pen: {
        heroId: 'synthetic_mm_caster_pen',
        patchVerified: 'synthetic-0.0.0',
        coreOverrides: [
          'blade_of_the_heptaseas',
          'malefic_roar',
          'immortality',
          'blade_of_despair',
        ],
      },
    };

    // h_i DESC: valkyries_shield (h=2, affinity 1.0 -> 112.0) beats
    // wind_of_nature (h=1, affinity 1.12 -> 112.0), even though wind_of_nature is in defaultFlexItems.
    const hitCountTieBundle = createSyntheticMutateBundle({
      heroes,
      overrides: mmCoreOverride,
      itemAffinity: makeAffinity({
        wind_of_nature: { mm_caster_pen: 1.12 },
        valkyries_shield: { mm_caster_pen: 1.0 },
      }),
    });
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mm_caster_pen',
          role: 'gold',
          enemyIds: ['e_mb_1', 'e_mb_2', 'e_phys_1'],
        },
        hitCountTieBundle,
      ).slots[5].itemId,
    ).toBe('valkyries_shield');

    // defaultFlexItems index ASC: rose_gold_meteor (idx 2 in mm_caster_pen) beats
    // antique_cuirass (absent -> Infinity) despite 'antique_cuirass' < 'rose_gold_meteor'.
    const defaultIndexTieBundle = createSyntheticMutateBundle({
      heroes,
      overrides: mmCoreOverride,
      itemAffinity: makeAffinity({
        antique_cuirass: { mm_caster_pen: 1.0 },
        rose_gold_meteor: { mm_caster_pen: 1.0 },
      }),
    });
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mm_caster_pen',
          role: 'gold',
          enemyIds: ['e_mb_1', 'e_phys_1'],
        },
        defaultIndexTieBundle,
      ).slots[5].itemId,
    ).toBe('rose_gold_meteor');

    // Lexical itemId ASC for two items BOTH absent from defaultFlexItems (Infinity vs Infinity):
    // Insert 'blade_armor' before 'antique_cuirass' so insertion order disagrees with lexical order.
    const lexicalTieBundle = createSyntheticMutateBundle({
      heroes,
      overrides: mmCoreOverride,
      itemAffinity: makeAffinity({
        blade_armor: { mm_caster_pen: 1.0 },
        antique_cuirass: { mm_caster_pen: 1.0 },
      }),
    });
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mm_caster_pen',
          role: 'gold',
          enemyIds: ['e_crit_1', 'e_phys_1'],
        },
        lexicalTieBundle,
      ).slots[5].itemId,
    ).toBe('antique_cuirass');
  });

  it('handles prototype keys safely in bundle.itemAffinity', () => {
    const proto = {
      wind_of_nature: { mm_caster_pen: 1.25 },
    };
    const itemAffinity = Object.create(proto) as Record<
      string,
      Record<string, number>
    >;
    Object.defineProperty(itemAffinity, '__proto__', {
      value: { mm_caster_pen: 1.25 },
      enumerable: true,
    });
    Object.defineProperty(itemAffinity, 'toString', {
      value: { mm_caster_pen: 1.25 },
      enumerable: true,
    });
    Object.defineProperty(itemAffinity, 'constructor', {
      value: { mm_caster_pen: 1.25 },
      enumerable: true,
    });

    const bundle = createSyntheticMutateBundle({
      heroes: {
        e_phys: makeSyntheticHero('e_phys', { threatTags: ['phys_dive_burst'] }),
      },
      itemAffinity: itemAffinity as NonNullable<
        Parameters<typeof createSyntheticMutateBundle>[0]
      >['itemAffinity'],
    });

    const result = mutateBuild(
      { heroId: 'synthetic_mm_caster_pen', role: 'gold', enemyIds: ['e_phys'] },
      bundle,
    );
    expect(
      result.slots.slice(3).map((s) => (s.kind === 'item' ? s.origin : 'boot')),
    ).toEqual(['default_flex', 'default_flex', 'default_flex']);
  });
});

describe('mutateBuild (slice 08 rushTrigger & lateGameSwap)', () => {
  function makeAffinity(entries: Record<string, Record<string, number>>) {
    return entries as NonNullable<
      Parameters<typeof createSyntheticMutateBundle>[0]
    >['itemAffinity'];
  }

  it('filters rush components by damageClass, bundle presence, tier === 2, bannedItems, and lethal channel matching', () => {
    const heroes = {
      e_magic_lane: makeSyntheticHero('e_magic_lane', {
        damageClass: 'magic',
        lanePositions: ['mid'],
        threatTags: ['magic_burst'],
      }),
      e_magic_roam: makeSyntheticHero('e_magic_roam', {
        damageClass: 'magic',
        lanePositions: ['roam'],
        threatTags: ['magic_burst'],
      }),
      e_phys_excess_lane: makeSyntheticHero('e_phys_excess_lane', {
        damageClass: 'physical',
        lanePositions: ['exp'],
        threatTags: ['excess_single_burst'],
      }),
      e_magic_dash_lane: makeSyntheticHero('e_magic_dash_lane', {
        damageClass: 'magic',
        lanePositions: ['gold'],
        threatTags: ['dash_lock'],
      }),
      e_phys_dash_lane: makeSyntheticHero('e_phys_dash_lane', {
        damageClass: 'physical',
        lanePositions: ['gold'],
        threatTags: ['dash_lock'],
      }),
      e_non_lethal: makeSyntheticHero('e_non_lethal', {
        damageClass: 'magic',
        lanePositions: ['gold'],
        threatTags: ['high_hp_tank', 'poke_siege'],
      }),
    };

    // Physical archetype (mm_caster_pen, C=2) includes magic_blade:
    // custom cost 400 beats silence_robe (500), and magic_blade matches magic_burst.
    const physBundle = createSyntheticMutateBundle({
      heroes,
      items: {
        magic_blade: makeSyntheticItem('magic_blade', {
          tier: 2,
          cost: 400,
          damageClass: 'physical',
          defenseChannel: 'magic',
          buildsInto: ['rose_gold_meteor'],
          flags: ['defensive'],
        }),
        silence_robe: makeSyntheticItem('silence_robe', {
          tier: 2,
          cost: 500,
          damageClass: 'universal',
          defenseChannel: 'magic',
          buildsInto: ['valkyries_shield', 'radiant_armor', 'oracle'],
          flags: ['defensive'],
        }),
      },
    });
    const physResult = mutateBuild(
      {
        heroId: 'synthetic_mm_caster_pen',
        role: 'gold',
        enemyIds: ['e_magic_lane'],
      },
      physBundle,
    );
    expect(physResult.rushTrigger).toMatchObject({
      kind: 'build_path_rush',
      afterSlot: 2,
      componentId: 'magic_blade',
      targetItemId: 'rose_gold_meteor',
    });

    // Magic archetype (mage_dps_burn, C=2) NEVER emits magic_blade even when cheaper.
    const magicResult = mutateBuild(
      {
        heroId: 'synthetic_mage_dps_burn',
        role: 'mid',
        enemyIds: ['e_magic_lane'],
      },
      physBundle,
    );
    expect(magicResult.rushTrigger).toMatchObject({
      kind: 'temp_survival_hold',
      afterSlot: 2,
      componentId: 'silence_robe',
      sellAtSlot: 5,
    });

    // Universal archetype (tank_jungle, C=1) NEVER emits magic_blade even when cheaper.
    const universalResult = mutateBuild(
      {
        heroId: 'synthetic_tank_jungle',
        role: 'roam',
        enemyIds: ['e_magic_roam'],
      },
      physBundle,
    );
    expect(universalResult.rushTrigger).toMatchObject({
      kind: 'build_path_rush',
      afterSlot: 1,
      componentId: 'silence_robe',
      targetItemId: 'valkyries_shield',
    });

    // Banned magic_blade falls back to silence_robe.
    const bannedBundle = createSyntheticMutateBundle({
      heroes,
      items: physBundle.items,
      overrides: {
        synthetic_mm_caster_pen: {
          heroId: 'synthetic_mm_caster_pen',
          patchVerified: 'synthetic-0.0.0',
          bannedItems: ['magic_blade'],
        },
      },
    });
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mm_caster_pen',
          role: 'gold',
          enemyIds: ['e_magic_lane'],
        },
        bannedBundle,
      ).rushTrigger,
    ).toMatchObject({
      kind: 'temp_survival_hold',
      afterSlot: 2,
      componentId: 'silence_robe',
    });

    // Missing rush components or non-tier-2 rush components are skipped cleanly.
    const missingAndTier3Bundle = createSyntheticMutateBundle({
      heroes,
      items: {
        magic_blade: makeSyntheticItem('magic_blade', {
          tier: 3,
          cost: 100,
          damageClass: 'physical',
          defenseChannel: 'magic',
          buildsInto: ['rose_gold_meteor'],
          flags: ['defensive'],
        }),
      },
    });
    delete missingAndTier3Bundle.items.silence_robe;
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mm_caster_pen',
          role: 'gold',
          enemyIds: ['e_magic_lane'],
        },
        missingAndTier3Bundle,
      ).rushTrigger,
    ).toBeNull();

    // Channel matching: physical excess_single_burst matches physical (dreadnaught_armor), NOT magic.
    const physExcessResult = mutateBuild(
      {
        heroId: 'synthetic_mm_caster_pen',
        role: 'exp',
        enemyIds: ['e_phys_excess_lane'],
      },
      physBundle,
    );
    expect(physExcessResult.rushTrigger).toMatchObject({
      kind: 'temp_survival_hold',
      afterSlot: 2,
      componentId: 'dreadnaught_armor',
    });

    // Channel matching: magic dash_lock matches magic (magic_blade on physical hero).
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mm_caster_pen',
          role: 'gold',
          enemyIds: ['e_magic_dash_lane'],
        },
        physBundle,
      ).rushTrigger,
    ).toMatchObject({
      componentId: 'magic_blade',
    });

    // Channel matching: physical dash_lock matches physical (dreadnaught_armor).
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mm_caster_pen',
          role: 'gold',
          enemyIds: ['e_phys_dash_lane'],
        },
        physBundle,
      ).rushTrigger,
    ).toMatchObject({
      componentId: 'dreadnaught_armor',
    });

    // Non-lethal tags (high_hp_tank, poke_siege) emit null.
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mm_caster_pen',
          role: 'gold',
          enemyIds: ['e_non_lethal'],
        },
        physBundle,
      ).rushTrigger,
    ).toBeNull();
  });

  it('computes afterSlot for C in {0, 1, 2, 3, >3} and honors explicit laneOpponentId over inferred lanePositions', () => {
    const heroes = {
      e_lane_magic: makeSyntheticHero('e_lane_magic', {
        damageClass: 'magic',
        lanePositions: ['mid'],
        threatTags: ['magic_burst'],
      }),
      e_non_lane_diver: makeSyntheticHero('e_non_lane_diver', {
        damageClass: 'physical',
        lanePositions: ['jungle'],
        threatTags: ['phys_dive_burst'],
      }),
      e_non_lethal_mid: makeSyntheticHero('e_non_lethal_mid', {
        damageClass: 'magic',
        lanePositions: ['mid'],
        threatTags: ['poke_siege'],
      }),
    };
    const bundle = createSyntheticMutateBundle({ heroes });

    // C=0 (tank_roam): always suppressed.
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_tank_roam',
          role: 'mid',
          enemyIds: ['e_lane_magic'],
        },
        bundle,
      ).rushTrigger,
    ).toBeNull();

    // C=1 (support_enchanter): lethal lane -> afterSlot 1; non-lane diver only -> null.
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_support_enchanter',
          role: 'mid',
          enemyIds: ['e_lane_magic'],
        },
        bundle,
      ).rushTrigger,
    ).toMatchObject({ afterSlot: 1, componentId: 'silence_robe' });
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_support_enchanter',
          role: 'mid',
          enemyIds: ['e_non_lane_diver'],
        },
        bundle,
      ).rushTrigger,
    ).toBeNull();

    // C=2 (mage_dps_burn): lethal lane -> 2; non-lane diver only -> 2; no lethal -> null.
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mage_dps_burn',
          role: 'mid',
          enemyIds: ['e_lane_magic'],
        },
        bundle,
      ).rushTrigger,
    ).toMatchObject({ afterSlot: 2, componentId: 'silence_robe' });
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mage_dps_burn',
          role: 'mid',
          enemyIds: ['e_non_lane_diver'],
        },
        bundle,
      ).rushTrigger,
    ).toMatchObject({ afterSlot: 2, componentId: 'dreadnaught_armor' });
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mage_dps_burn',
          role: 'mid',
          enemyIds: ['e_non_lethal_mid'],
        },
        bundle,
      ).rushTrigger,
    ).toBeNull();

    // C=3 (mage_burst): lethal lane -> 2; non-lane diver only -> 3; no lethal -> null.
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mage_burst',
          role: 'mid',
          enemyIds: ['e_lane_magic', 'e_non_lane_diver'],
        },
        bundle,
      ).rushTrigger,
    ).toMatchObject({ afterSlot: 2, componentId: 'silence_robe' });
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mage_burst',
          role: 'mid',
          enemyIds: ['e_non_lane_diver', 'e_non_lethal_mid'],
        },
        bundle,
      ).rushTrigger,
    ).toMatchObject({ afterSlot: 3, componentId: 'dreadnaught_armor' });
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mage_burst',
          role: 'mid',
          enemyIds: ['e_non_lethal_mid'],
        },
        bundle,
      ).rushTrigger,
    ).toBeNull();

    // Explicit laneOpponentId overrides inferred lanePositions:
    // Mark e_non_lethal_mid as explicit laneOpponentId while e_lane_magic is also in mid.
    // Now laneIsLethal is false, e_lane_magic becomes non-lane diver -> afterSlot 3 on C=3!
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mage_burst',
          role: 'mid',
          laneOpponentId: 'e_non_lethal_mid',
          enemyIds: ['e_lane_magic', 'e_non_lethal_mid'],
        },
        bundle,
      ).rushTrigger,
    ).toMatchObject({ afterSlot: 3, componentId: 'silence_robe' });

    // Unknown/prototype laneOpponentId falls back to inferred lanePositions.
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mage_burst',
          role: 'mid',
          laneOpponentId: '__proto__',
          enemyIds: ['e_lane_magic'],
        },
        bundle,
      ).rushTrigger,
    ).toMatchObject({ afterSlot: 2, componentId: 'silence_robe' });

    // C > 3 (coreOverrides with 4 items) -> null.
    const c4Bundle = createSyntheticMutateBundle({
      heroes,
      overrides: {
        synthetic_mage_burst: {
          heroId: 'synthetic_mage_burst',
          patchVerified: 'synthetic-0.0.0',
          coreOverrides: [
            'genius_wand',
            'lightning_truncheon',
            'holy_crystal',
            'blood_wings',
          ],
        },
      },
      itemAffinity: makeAffinity({}),
    });
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mage_burst',
          role: 'mid',
          enemyIds: ['e_lane_magic'],
        },
        c4Bundle,
      ).rushTrigger,
    ).toBeNull();
  });

  it('suppresses rush for buildsInto, same-channel T1, or universal T1 at slot <= afterSlot + 1 and uses dynamic cost without extra fields', () => {
    const heroes = {
      e_lane_magic: makeSyntheticHero('e_lane_magic', {
        damageClass: 'magic',
        lanePositions: ['gold'],
        threatTags: ['magic_burst'],
      }),
      e_lane_phys: makeSyntheticHero('e_lane_phys', {
        damageClass: 'physical',
        lanePositions: ['mid'],
        threatTags: ['phys_dive_burst'],
      }),
      e_diver_magic: makeSyntheticHero('e_diver_magic', {
        damageClass: 'magic',
        lanePositions: ['jungle'],
        threatTags: ['magic_burst'],
      }),
    };

    // Custom non-default costs prove zero hardcoded prices (never 530g / 630g / 500g).
    const customItems = {
      magic_blade: makeSyntheticItem('magic_blade', {
        tier: 2,
        cost: 777,
        damageClass: 'physical',
        defenseChannel: 'magic',
        buildsInto: ['rose_gold_meteor'],
        flags: ['defensive'],
      }),
      silence_robe: makeSyntheticItem('silence_robe', {
        tier: 2,
        cost: 888,
        damageClass: 'universal',
        defenseChannel: 'magic',
        buildsInto: ['valkyries_shield', 'radiant_armor', 'oracle'],
        flags: ['defensive'],
      }),
      dreadnaught_armor: makeSyntheticItem('dreadnaught_armor', {
        tier: 2,
        cost: 642,
        damageClass: 'universal',
        defenseChannel: 'physical',
        buildsInto: ['antique_cuirass'],
        flags: ['defensive'],
      }),
      steel_legplates: makeSyntheticItem('steel_legplates', {
        tier: 2,
        cost: 913,
        damageClass: 'universal',
        defenseChannel: 'physical',
        buildsInto: ['dominance_ice', 'blade_armor'],
        flags: ['defensive'],
      }),
    };

    // buildsInto at slot <= afterSlot + 1 suppresses magic_blade, while non-T1 core
    // rose_gold_meteor (universal channel, tier undefined) does NOT suppress silence_robe.
    const coreBuildsIntoBundle = createSyntheticMutateBundle({
      heroes,
      items: customItems,
      overrides: {
        synthetic_mm_caster_pen: {
          heroId: 'synthetic_mm_caster_pen',
          patchVerified: 'synthetic-0.0.0',
          forcedBoots: 'tough_boots',
          coreOverrides: ['malefic_roar', 'rose_gold_meteor'],
        },
      },
    });
    const coreSuppressed = mutateBuild(
      {
        heroId: 'synthetic_mm_caster_pen',
        role: 'gold',
        enemyIds: ['e_lane_magic'],
      },
      coreBuildsIntoBundle,
    );
    expect(coreSuppressed.slots[0].itemId).toBe('tough_boots');
    expect(coreSuppressed.rushTrigger).toEqual({
      kind: 'temp_survival_hold',
      afterSlot: 2,
      componentId: 'silence_robe',
      sellAtSlot: 5,
      reason: 'Temp silence_robe (888g) after Slot 2 — hold until Slot 5, then sell',
    });
    expect('targetSlot' in coreSuppressed.rushTrigger!).toBe(false);
    expect('targetItemId' in coreSuppressed.rushTrigger!).toBe(false);

    // tough_boots (magic) alone does NOT suppress magic rush; build_path_rush omits sellAtSlot.
    const buildPathBundle = createSyntheticMutateBundle({
      heroes,
      items: customItems,
      overrides: {
        synthetic_mm_caster_pen: {
          heroId: 'synthetic_mm_caster_pen',
          patchVerified: 'synthetic-0.0.0',
          forcedBoots: 'tough_boots',
        },
      },
    });
    const buildPathResult = mutateBuild(
      {
        heroId: 'synthetic_mm_caster_pen',
        role: 'gold',
        enemyIds: ['e_lane_magic'],
      },
      buildPathBundle,
    );
    expect(buildPathResult.rushTrigger).toEqual({
      kind: 'build_path_rush',
      afterSlot: 2,
      componentId: 'magic_blade',
      targetSlot: 6,
      targetItemId: 'rose_gold_meteor',
      reason: 'Buy magic_blade (777g) after Slot 2 -> finishes into Slot 6 rose_gold_meteor',
    });
    expect('sellAtSlot' in buildPathResult.rushTrigger!).toBe(false);

    // Same-channel T1 flex item promoted to Slot 4 suppresses rush when afterSlot === 3 (4 <= 3 + 1).
    const t1SameChannelBundle = createSyntheticMutateBundle({
      heroes,
      items: customItems,
      itemAffinity: makeAffinity({
        valkyries_shield: { mage_burst: 1.2 },
      }),
    });
    const t1SameChannelResult = mutateBuild(
      {
        heroId: 'synthetic_mage_burst',
        role: 'mid',
        enemyIds: ['e_diver_magic'],
      },
      t1SameChannelBundle,
    );
    expect(t1SameChannelResult.slots[3]).toMatchObject({
      slotIndex: 4,
      itemId: 'valkyries_shield',
      origin: 'flex',
      tier: 'T1',
    });
    expect(t1SameChannelResult.rushTrigger).toBeNull();

    // Universal T1 flex item (winter_crown) promoted to Slot 4 suppresses physical rush
    // when afterSlot === 3 (4 <= 3 + 1).
    const t1UniversalBundle = createSyntheticMutateBundle({
      heroes,
      items: customItems,
      itemAffinity: makeAffinity({
        winter_crown: { mage_burst: 1.2 },
      }),
    });
    const t1UniversalResult = mutateBuild(
      {
        heroId: 'synthetic_mage_burst',
        role: 'gold',
        enemyIds: ['e_lane_phys'],
      },
      t1UniversalBundle,
    );
    expect(t1UniversalResult.slots[3]).toMatchObject({
      slotIndex: 4,
      itemId: 'winter_crown',
      origin: 'flex',
      tier: 'T1',
    });
    expect(t1UniversalResult.rushTrigger).toBeNull();

    // Physical buildsInto at Slot 3 (== afterSlot + 1 for C=2) suppresses dreadnaught_armor,
    // while steel_legplates remains eligible.
    const slot3SuppressedBundle = createSyntheticMutateBundle({
      heroes,
      items: customItems,
      overrides: {
        synthetic_mm_caster_pen: {
          heroId: 'synthetic_mm_caster_pen',
          patchVerified: 'synthetic-0.0.0',
          forcedBoots: 'warrior_boots',
          coreOverrides: ['malefic_roar', 'antique_cuirass'],
        },
      },
    });
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mm_caster_pen',
          role: 'mid',
          enemyIds: ['e_lane_phys'],
        },
        slot3SuppressedBundle,
      ).rushTrigger,
    ).toEqual({
      kind: 'temp_survival_hold',
      afterSlot: 2,
      componentId: 'steel_legplates',
      sellAtSlot: 5,
      reason: 'Temp steel_legplates (913g) after Slot 2 — hold until Slot 5, then sell',
    });
  });

  it('applies full rushTrigger tie-breaker: build_path_rush > temp_survival_hold -> matchesLaneOpponent DESC -> parentScore DESC -> cost ASC -> componentId ASC', () => {
    const heroes = {
      e_lane_magic: makeSyntheticHero('e_lane_magic', {
        damageClass: 'magic',
        lanePositions: ['gold'],
        threatTags: ['magic_burst'],
      }),
      e_diver_phys: makeSyntheticHero('e_diver_phys', {
        damageClass: 'physical',
        lanePositions: ['jungle'],
        threatTags: ['phys_dive_burst'],
      }),
    };

    // 1. build_path_rush beats temp_survival_hold even when temp matches lane opponent & is cheaper.
    // Non-lane e_diver_phys gives build_path_rush for dreadnaught_armor (antique_cuirass at Slot 4).
    // Lane e_lane_magic gives temp_survival_hold for magic_blade (cheaper at 100g, no rose_gold_meteor in slots 4..6).
    const kindWinsBundle = createSyntheticMutateBundle({
      heroes,
      items: {
        magic_blade: makeSyntheticItem('magic_blade', {
          tier: 2,
          cost: 100,
          damageClass: 'physical',
          defenseChannel: 'magic',
          buildsInto: ['rose_gold_meteor'],
          flags: ['defensive'],
        }),
        silence_robe: makeSyntheticItem('silence_robe', {
          tier: 2,
          cost: 150,
          damageClass: 'universal',
          defenseChannel: 'magic',
          buildsInto: ['oracle'],
          flags: ['defensive'],
        }),
        dreadnaught_armor: makeSyntheticItem('dreadnaught_armor', {
          tier: 2,
          cost: 900,
          damageClass: 'universal',
          defenseChannel: 'physical',
          buildsInto: ['antique_cuirass'],
          flags: ['defensive'],
        }),
      },
      overrides: {
        synthetic_mm_caster_pen: {
          heroId: 'synthetic_mm_caster_pen',
          patchVerified: 'synthetic-0.0.0',
          bannedItems: ['rose_gold_meteor'],
        },
      },
      itemAffinity: makeAffinity({
        antique_cuirass: { mm_caster_pen: 1.0 },
      }),
    });
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mm_caster_pen',
          role: 'gold',
          enemyIds: ['e_lane_magic', 'e_diver_phys'],
        },
        kindWinsBundle,
      ).rushTrigger,
    ).toMatchObject({
      kind: 'build_path_rush',
      componentId: 'dreadnaught_armor',
      targetSlot: 4,
      targetItemId: 'antique_cuirass',
    });

    // 2. matchesLaneOpponent DESC beats parentScore DESC & cost ASC.
    // Lane e_lane_magic -> magic_blade (parentScore lower, cost higher 900g).
    // Non-lane e_diver_phys -> dreadnaught_armor (parentScore higher, cost lower 100g).
    const laneWinsBundle = createSyntheticMutateBundle({
      heroes,
      items: {
        magic_blade: makeSyntheticItem('magic_blade', {
          tier: 2,
          cost: 900,
          damageClass: 'physical',
          defenseChannel: 'magic',
          buildsInto: ['rose_gold_meteor'],
          flags: ['defensive'],
        }),
        dreadnaught_armor: makeSyntheticItem('dreadnaught_armor', {
          tier: 2,
          cost: 100,
          damageClass: 'universal',
          defenseChannel: 'physical',
          buildsInto: ['antique_cuirass'],
          flags: ['defensive'],
        }),
      },
      itemAffinity: makeAffinity({
        antique_cuirass: { mm_caster_pen: 1.2 }, // T1 score 120 (slot 4)
        rose_gold_meteor: { mm_caster_pen: 0.8 }, // T1 score 80 (slot 5)
      }),
    });
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mm_caster_pen',
          role: 'gold',
          enemyIds: ['e_lane_magic', 'e_diver_phys'],
        },
        laneWinsBundle,
      ).rushTrigger,
    ).toMatchObject({
      kind: 'build_path_rush',
      componentId: 'magic_blade',
      targetItemId: 'rose_gold_meteor',
    });

    // 3. parentScore DESC beats cost ASC & lexical componentId ASC.
    // Both match lane e_lane_magic: silence_robe -> valkyries_shield (score 120, cost 900g)
    // beats magic_blade -> rose_gold_meteor (score 80, cost 100g, lexically smaller).
    const scoreWinsBundle = createSyntheticMutateBundle({
      heroes,
      items: {
        magic_blade: makeSyntheticItem('magic_blade', {
          tier: 2,
          cost: 100,
          damageClass: 'physical',
          defenseChannel: 'magic',
          buildsInto: ['rose_gold_meteor'],
          flags: ['defensive'],
        }),
        silence_robe: makeSyntheticItem('silence_robe', {
          tier: 2,
          cost: 900,
          damageClass: 'universal',
          defenseChannel: 'magic',
          buildsInto: ['valkyries_shield'],
          flags: ['defensive'],
        }),
      },
      itemAffinity: makeAffinity({
        valkyries_shield: { mm_caster_pen: 1.2 },
        rose_gold_meteor: { mm_caster_pen: 0.8 },
      }),
    });
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mm_caster_pen',
          role: 'gold',
          enemyIds: ['e_lane_magic'],
        },
        scoreWinsBundle,
      ).rushTrigger,
    ).toMatchObject({
      kind: 'build_path_rush',
      componentId: 'silence_robe',
      targetItemId: 'valkyries_shield',
    });

    // 4. cost ASC beats lexical componentId ASC (silence_robe 300g < magic_blade 400g).
    const costWinsBundle = createSyntheticMutateBundle({
      heroes,
      items: {
        magic_blade: makeSyntheticItem('magic_blade', {
          tier: 2,
          cost: 400,
          damageClass: 'physical',
          defenseChannel: 'magic',
          buildsInto: ['oracle'],
          flags: ['defensive'],
        }),
        silence_robe: makeSyntheticItem('silence_robe', {
          tier: 2,
          cost: 300,
          damageClass: 'universal',
          defenseChannel: 'magic',
          buildsInto: ['valkyries_shield'],
          flags: ['defensive'],
        }),
      },
      overrides: {
        synthetic_mm_caster_pen: {
          heroId: 'synthetic_mm_caster_pen',
          patchVerified: 'synthetic-0.0.0',
          bannedItems: ['rose_gold_meteor'],
        },
      },
    });
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mm_caster_pen',
          role: 'gold',
          enemyIds: ['e_lane_magic'],
        },
        costWinsBundle,
      ).rushTrigger,
    ).toMatchObject({
      kind: 'temp_survival_hold',
      componentId: 'silence_robe',
    });

    // 5. lexical componentId ASC breaks equal-cost ties ('magic_blade' < 'silence_robe').
    const lexicalWinsBundle = createSyntheticMutateBundle({
      heroes,
      items: {
        magic_blade: makeSyntheticItem('magic_blade', {
          tier: 2,
          cost: 500,
          damageClass: 'physical',
          defenseChannel: 'magic',
          buildsInto: ['oracle'],
          flags: ['defensive'],
        }),
        silence_robe: makeSyntheticItem('silence_robe', {
          tier: 2,
          cost: 500,
          damageClass: 'universal',
          defenseChannel: 'magic',
          buildsInto: ['valkyries_shield'],
          flags: ['defensive'],
        }),
      },
      overrides: {
        synthetic_mm_caster_pen: {
          heroId: 'synthetic_mm_caster_pen',
          patchVerified: 'synthetic-0.0.0',
          bannedItems: ['rose_gold_meteor'],
        },
      },
    });
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mm_caster_pen',
          role: 'gold',
          enemyIds: ['e_lane_magic'],
        },
        lexicalWinsBundle,
      ).rushTrigger,
    ).toMatchObject({
      kind: 'temp_survival_hold',
      componentId: 'magic_blade',
    });

    // Within a single component with two built targets at slot >= afterSlot + 2:
    // (a) pick highest parentScore even if it sits in a later slot (Slot 5 flex oracle vs Slot 4 core valkyries_shield);
    // (b) tie-break equal parentScore (all 0) by earliest slotIndex (Slot 4 valkyries_shield vs Slot 5 radiant_armor).
    const multiTargetScoreBundle = createSyntheticMutateBundle({
      heroes,
      items: {
        silence_robe: makeSyntheticItem('silence_robe', {
          tier: 2,
          cost: 500,
          damageClass: 'universal',
          defenseChannel: 'magic',
          buildsInto: ['valkyries_shield', 'radiant_armor', 'oracle'],
          flags: ['defensive'],
        }),
      },
      overrides: {
        synthetic_mm_trinity: {
          heroId: 'synthetic_mm_trinity',
          patchVerified: 'synthetic-0.0.0',
          coreOverrides: [
            'corrosion_scythe',
            'demon_hunter_sword',
            'valkyries_shield',
          ],
        },
      },
      itemAffinity: makeAffinity({
        oracle: { mm_trinity: 1.0 },
      }),
    });
    const multiTargetScoreResult = mutateBuild(
      {
        heroId: 'synthetic_mm_trinity',
        role: 'gold',
        enemyIds: ['e_lane_magic'],
      },
      multiTargetScoreBundle,
    );
    expect(multiTargetScoreResult.slots.slice(3, 5).map((s) => s.itemId)).toEqual([
      'valkyries_shield',
      'oracle',
    ]);
    expect(multiTargetScoreResult.rushTrigger).toMatchObject({
      kind: 'build_path_rush',
      afterSlot: 2,
      componentId: 'silence_robe',
      targetSlot: 5,
      targetItemId: 'oracle',
    });

    const multiTargetEarliestBundle = createSyntheticMutateBundle({
      heroes,
      items: {
        silence_robe: makeSyntheticItem('silence_robe', {
          tier: 2,
          cost: 500,
          damageClass: 'universal',
          defenseChannel: 'magic',
          buildsInto: ['valkyries_shield', 'radiant_armor', 'oracle'],
          flags: ['defensive'],
        }),
      },
      overrides: {
        synthetic_mm_trinity: {
          heroId: 'synthetic_mm_trinity',
          patchVerified: 'synthetic-0.0.0',
          coreOverrides: [
            'corrosion_scythe',
            'demon_hunter_sword',
            'valkyries_shield',
          ],
          bannedItems: [
            'malefic_gun',
            'wind_of_nature',
            'rose_gold_meteor',
            'sea_halberd',
            'immortality',
            'guardian_helmet',
            'antique_cuirass',
          ],
        },
      },
    });
    const multiTargetEarliestResult = mutateBuild(
      {
        heroId: 'synthetic_mm_trinity',
        role: 'gold',
        enemyIds: ['e_lane_magic'],
      },
      multiTargetEarliestBundle,
    );
    expect(multiTargetEarliestResult.slots.slice(3).map((s) => s.itemId)).toEqual([
      'valkyries_shield',
      'radiant_armor',
      'oracle',
    ]);
    expect(multiTargetEarliestResult.rushTrigger).toMatchObject({
      kind: 'build_path_rush',
      afterSlot: 2,
      componentId: 'silence_robe',
      targetSlot: 4,
      targetItemId: 'valkyries_shield',
    });
  });

  it('selects lateGameSwap deterministically across scored pool -> defaultFlexItems -> UNIVERSAL_DEFENSE_FALLBACKS and drops boot/conceal without leaking guard logs', () => {
    const heroes = {
      e_mb: makeSyntheticHero('e_mb', { threatTags: ['magic_burst'] }),
      e_phys: makeSyntheticHero('e_phys', { threatTags: ['phys_dive_burst'] }),
      e_heal: makeSyntheticHero('e_heal', { threatTags: ['heavy_heal_shield'] }),
      e_armor: makeSyntheticHero('e_armor', { threatTags: ['high_armor_stack'] }),
    };

    // 1. Roam conceal setter (tank_roam): winter_crown is blocked by conceal during Step 3,
    // yet in Step 7 (boot & conceal dropped) winter_crown is scored highest and ACCEPTED!
    const concealSwapBundle = createSyntheticMutateBundle({
      heroes,
      itemAffinity: makeAffinity({
        winter_crown: { tank_roam: 1.25 },
        valkyries_shield: { tank_roam: 1.0 },
      }),
    });
    const concealSwapResult = mutateBuild(
      { heroId: 'synthetic_tank_roam', role: 'roam', enemyIds: ['e_mb'] },
      concealSwapBundle,
    );
    expect(concealSwapResult.slots[0].modifier).toEqual({
      kind: 'roam_blessing',
      id: 'conceal',
    });
    expect(concealSwapResult.slots.slice(1).map((s) => s.itemId)).not.toContain(
      'winter_crown',
    );
    expect(concealSwapResult.lateGameSwap).toEqual({
      replaceSlot: 1,
      itemId: 'winter_crown',
      reason: 'Replace tough_boots with winter_crown in late game.',
    });
    expect(
      concealSwapResult.guardLogs.filter((log) => log.severity === 'error'),
    ).toEqual([]);

    // 2. Priority order: unbuilt Step 3 scored candidate beats defaultFlexItems and UNIVERSAL_DEFENSE_FALLBACKS.
    // mm_trinity with 0 enemies falls back to defaultFlexItems (malefic_gun, wind_of_nature built -> rose_gold_meteor).
    const defaultFlexBundle = createSyntheticMutateBundle({ heroes });
    const defaultFlexResult = mutateBuild(
      { heroId: 'synthetic_mm_trinity', role: 'gold', enemyIds: [] },
      defaultFlexBundle,
    );
    expect(defaultFlexResult.lateGameSwap).toEqual({
      replaceSlot: 1,
      itemId: 'rose_gold_meteor',
      reason: 'Replace swift_boots with rose_gold_meteor in late game.',
    });

    // When all defaultFlexItems are built or banned, falls back to UNIVERSAL_DEFENSE_FALLBACKS (immortality).
    const universalFallbackBundle = createSyntheticMutateBundle({
      heroes,
      overrides: {
        synthetic_mm_trinity: {
          heroId: 'synthetic_mm_trinity',
          patchVerified: 'synthetic-0.0.0',
          bannedItems: ['rose_gold_meteor', 'sea_halberd'],
        },
      },
    });
    expect(
      mutateBuild(
        { heroId: 'synthetic_mm_trinity', role: 'gold', enemyIds: [] },
        universalFallbackBundle,
      ).lateGameSwap,
    ).toEqual({
      replaceSlot: 1,
      itemId: 'immortality',
      reason: 'Replace swift_boots with immortality in late game.',
    });

    // With scored candidate: blade_armor (T1, not in defaultFlexItems) outscores defaultFlexItems in Step 7.
    const scoredSwapBundle = createSyntheticMutateBundle({
      heroes: {
        ...heroes,
        e_crit: makeSyntheticHero('e_crit', { threatTags: ['crit_mm'] }),
      },
      itemAffinity: makeAffinity({
        blade_armor: { mm_trinity: 1.0 },
      }),
      overrides: {
        synthetic_mm_trinity: {
          heroId: 'synthetic_mm_trinity',
          patchVerified: 'synthetic-0.0.0',
          coreOverrides: [
            'corrosion_scythe',
            'demon_hunter_sword',
            'golden_staff',
            'malefic_gun',
          ],
        },
      },
    });
    const scoredSwapResult = mutateBuild(
      { heroId: 'synthetic_mm_trinity', role: 'gold', enemyIds: ['e_crit'] },
      scoredSwapBundle,
    );
    expect(scoredSwapResult.slots[5].itemId).toBe('blade_armor');
    // Put another higher-scoring candidate (e.g. antique_cuirass) behind blade_armor in Step 3.
    const scoredSecondBundle = createSyntheticMutateBundle({
      heroes: {
        ...heroes,
        e_crit: makeSyntheticHero('e_crit', { threatTags: ['crit_mm'] }),
      },
      itemAffinity: makeAffinity({
        blade_armor: { mm_trinity: 1.2 },
        antique_cuirass: { mm_trinity: 1.0 },
      }),
      overrides: {
        synthetic_mm_trinity: {
          heroId: 'synthetic_mm_trinity',
          patchVerified: 'synthetic-0.0.0',
          coreOverrides: [
            'corrosion_scythe',
            'demon_hunter_sword',
            'golden_staff',
            'malefic_gun',
          ],
        },
      },
    });
    expect(
      mutateBuild(
        {
          heroId: 'synthetic_mm_trinity',
          role: 'gold',
          enemyIds: ['e_crit', 'e_phys'],
        },
        scoredSecondBundle,
      ).lateGameSwap,
    ).toEqual({
      replaceSlot: 1,
      itemId: 'antique_cuirass',
      reason: 'Replace swift_boots with antique_cuirass in late game.',
    });

    // 3. Skips colliding items (lifebane, active, duplicate uniquePassiveId, dead_value,
    // pure offensive on universal), is_boots, bannedItems, and guard-evicted items
    // WITHOUT leaking speculative swap errors into BuildOutput.guardLogs.
    const skipCollisionsBundle = createSyntheticMutateBundle({
      heroes: {
        ...heroes,
        e_excess: makeSyntheticHero('e_excess', {
          threatTags: ['excess_single_burst'],
        }),
      },
      items: {
        // Mark blade_of_despair as is_boots so Step 7 skips it.
        blade_of_despair: makeSyntheticItem('blade_of_despair', {
          damageClass: 'physical',
          flags: ['is_boots'],
        }),
      },
      overrides: {
        synthetic_mm_caster_pen: {
          heroId: 'synthetic_mm_caster_pen',
          patchVerified: 'synthetic-0.0.0',
          // Build has malefic_roar (uniquePassive), sea_halberd (lifebane),
          // winter_crown (active), golden_staff (gs), rose_gold_meteor.
          coreOverrides: [
            'malefic_roar',
            'sea_halberd',
            'winter_crown',
            'golden_staff',
            'rose_gold_meteor',
          ],
          bannedItems: ['immortality'],
        },
      },
      itemAffinity: makeAffinity({
        blade_of_despair: { mm_caster_pen: 1.25 }, // is_boots -> skip
        malefic_gun: { mm_caster_pen: 1.25 }, // duplicate uniquePassiveId -> skip
        dominance_ice: { mm_caster_pen: 1.25 }, // duplicate lifebane -> skip
        wind_of_nature: { mm_caster_pen: 1.25 }, // duplicate active -> skip
        berserkers_fury: { mm_caster_pen: 1.25 }, // dead_value with golden_staff -> skip
        immortality: { mm_caster_pen: 1.25 }, // banned -> skip
        guardian_helmet: { mm_caster_pen: 0.8 }, // legal!
      }),
    });
    const skipResult = mutateBuild(
      {
        heroId: 'synthetic_mm_caster_pen',
        role: 'gold',
        enemyIds: ['e_mb', 'e_phys', 'e_heal', 'e_armor', 'e_excess'],
      },
      skipCollisionsBundle,
    );
    expect(skipResult.guardLogs).toEqual([]);
    expect(skipResult.lateGameSwap).toEqual({
      replaceSlot: 1,
      itemId: 'guardian_helmet',
      reason: 'Replace tough_boots with guardian_helmet in late game.',
    });

    // Guard-evicted item (dominance_ice evicted from coreOverrides) is skipped by Step 7.
    const evictedSkipBundle = createSyntheticMutateBundle({
      heroes,
      overrides: {
        synthetic_mm_trinity: {
          heroId: 'synthetic_mm_trinity',
          patchVerified: 'synthetic-0.0.0',
          coreOverrides: ['sea_halberd', 'dominance_ice', 'golden_staff'],
          bannedItems: ['malefic_gun', 'wind_of_nature', 'rose_gold_meteor'],
        },
      },
      itemAffinity: makeAffinity({
        dominance_ice: { mm_trinity: 1.25 },
      }),
    });
    const evictedSkipResult = mutateBuild(
      { heroId: 'synthetic_mm_trinity', role: 'gold', enemyIds: ['e_heal'] },
      evictedSkipBundle,
    );
    expect(evictedSkipResult.guardLogs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          guardId: 'SINGLE_LIFEBANE_PER_HERO',
          itemId: 'dominance_ice',
        }),
      ]),
    );
    expect(evictedSkipResult.lateGameSwap?.itemId).not.toBe('dominance_ice');

    // Pure offensive item placed in defaultFlexItems? Even better: test when ALL candidates
    // collide or are banned/missing -> lateGameSwap is null and guardLogs stays clean.
    const allFailBundle = createSyntheticMutateBundle({
      heroes,
      overrides: {
        synthetic_mm_trinity: {
          heroId: 'synthetic_mm_trinity',
          patchVerified: 'synthetic-0.0.0',
          coreOverrides: [
            'corrosion_scythe',
            'demon_hunter_sword',
            'golden_staff',
            'sea_halberd',
            'winter_crown',
          ],
          bannedItems: [
            'malefic_gun',
            'wind_of_nature',
            'rose_gold_meteor',
            'immortality',
            'guardian_helmet',
            'valkyries_shield',
            'antique_cuirass',
            'radiant_armor',
            'oracle',
          ],
        },
      },
      itemAffinity: makeAffinity({
        dominance_ice: { mm_trinity: 1.25 },
        wind_of_nature: { mm_trinity: 1.25 },
        berserkers_fury: { mm_trinity: 1.25 },
      }),
    });
    const allFailResult = mutateBuild(
      {
        heroId: 'synthetic_mm_trinity',
        role: 'gold',
        enemyIds: ['e_mb', 'e_phys', 'e_heal'],
      },
      allFailBundle,
    );
    expect(allFailResult.lateGameSwap).toBeNull();
    expect(allFailResult.guardLogs).toEqual([]);

    // Also verify defaultFlexItems candidate that collides in runGuards (e.g. sea_halberd vs core dominance_ice)
    // is skipped WITHOUT leaking speculative error into BuildOutput.guardLogs.
    const defaultFlexCollisionBundle = createSyntheticMutateBundle({
      heroes,
      overrides: {
        synthetic_mm_trinity: {
          heroId: 'synthetic_mm_trinity',
          patchVerified: 'synthetic-0.0.0',
          coreOverrides: [
            'corrosion_scythe',
            'demon_hunter_sword',
            'golden_staff',
            'malefic_roar',
            'dominance_ice',
          ],
        },
      },
    });
    const dfcResult = mutateBuild(
      { heroId: 'synthetic_mm_trinity', role: 'gold', enemyIds: [] },
      defaultFlexCollisionBundle,
    );
    // defaultFlexItems order: malefic_gun (collides uniquePassive), wind_of_nature (legal!).
    expect(dfcResult.lateGameSwap).toEqual({
      replaceSlot: 1,
      itemId: 'wind_of_nature',
      reason: 'Replace swift_boots with wind_of_nature in late game.',
    });
    expect(dfcResult.guardLogs).toEqual([]);

    // Universal archetype skips pure offensive item (no defensive/is_boots) in Step 7
    // without leaking DAMAGE_CLASS_INTEGRITY into BuildOutput.guardLogs.
    const universalPureOffBundle = createSyntheticMutateBundle({
      heroes,
      items: {
        immortality: makeSyntheticItem('immortality', {
          damageClass: 'physical',
          defenseChannel: 'none',
          flags: [],
        }),
      },
      overrides: {
        synthetic_tank_roam: {
          heroId: 'synthetic_tank_roam',
          patchVerified: 'synthetic-0.0.0',
          forcedBlessing: 'favor',
          coreOverrides: [
            'dominance_ice',
            'antique_cuirass',
            'valkyries_shield',
            'guardian_helmet',
            'radiant_armor',
          ],
        },
      },
      itemAffinity: makeAffinity({
        immortality: { tank_roam: 1.25 },
      }),
    });
    const uResult = mutateBuild(
      { heroId: 'synthetic_tank_roam', role: 'roam', enemyIds: ['e_mb'] },
      universalPureOffBundle,
    );
    expect(uResult.lateGameSwap).toEqual({
      replaceSlot: 1,
      itemId: 'oracle',
      reason: 'Replace tough_boots with oracle in late game.',
    });
    expect(uResult.guardLogs).toEqual([]);
  });

  it('excludes a Tier-2 rush component evicted during Step 5 runGuards from rushTrigger even when not banned', () => {
    const heroes = {
      e_lane_magic: makeSyntheticHero('e_lane_magic', {
        damageClass: 'magic',
        lanePositions: ['mid'],
        threatTags: ['magic_burst'],
      }),
    };

    const bundle = createSyntheticMutateBundle({
      heroes,
      items: {
        silence_robe: makeSyntheticItem('silence_robe', {
          tier: 2,
          cost: 500,
          damageClass: 'universal',
          defenseChannel: 'magic',
          buildsInto: ['oracle'],
          flags: ['defensive', 'lifebane'],
        }),
      },
      overrides: {
        synthetic_mage_burst: {
          heroId: 'synthetic_mage_burst',
          patchVerified: 'synthetic-0.0.0',
          coreOverrides: ['dominance_ice', 'silence_robe'],
        },
      },
    });

    const result = mutateBuild(
      {
        heroId: 'synthetic_mage_burst',
        role: 'mid',
        enemyIds: ['e_lane_magic'],
      },
      bundle,
    );

    expect(result.guardLogs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          guardId: 'SINGLE_LIFEBANE_PER_HERO',
          itemId: 'silence_robe',
        }),
      ]),
    );
    expect(result.slots.map((slot) => slot.itemId)).not.toContain('silence_robe');
    expect(result.rushTrigger).toBeNull();
  });

  it('prefers primary lanePositions[0] enemy over lexically smaller secondary, falling back to includes(role)', () => {
    const heroes = {
      e_a_secondary_lethal: makeSyntheticHero('e_a_secondary_lethal', {
        damageClass: 'magic',
        lanePositions: ['exp', 'mid'],
        threatTags: ['magic_burst'],
      }),
      e_z_primary_safe: makeSyntheticHero('e_z_primary_safe', {
        damageClass: 'physical',
        lanePositions: ['mid', 'exp'],
        threatTags: [],
      }),
    };

    const bundle = createSyntheticMutateBundle({
      heroes,
      items: {
        silence_robe: makeSyntheticItem('silence_robe', {
          tier: 2,
          cost: 500,
          damageClass: 'universal',
          defenseChannel: 'magic',
          buildsInto: ['oracle'],
          flags: ['defensive'],
        }),
      },
    });

    // (i) Primary lanePositions[0] === 'mid' (e_z_primary_safe, non-lethal) beats
    // lexically smaller secondary (e_a_secondary_lethal, mid at index 1, lethal) -> afterSlot: 3.
    const primaryWins = mutateBuild(
      {
        heroId: 'synthetic_mage_burst',
        role: 'mid',
        enemyIds: ['e_z_primary_safe', 'e_a_secondary_lethal'],
      },
      bundle,
    );
    expect(primaryWins.rushTrigger).toMatchObject({
      kind: 'temp_survival_hold',
      afterSlot: 3,
      componentId: 'silence_robe',
    });

    // (ii) Fallback selects secondary lanePositions[1] === 'mid' (e_a_secondary_lethal)
    // when no enemy has lanePositions[0] === 'mid' -> afterSlot: 2.
    const fallbackToSecondary = mutateBuild(
      {
        heroId: 'synthetic_mage_burst',
        role: 'mid',
        enemyIds: ['e_a_secondary_lethal'],
      },
      bundle,
    );
    expect(fallbackToSecondary.rushTrigger).toMatchObject({
      kind: 'temp_survival_hold',
      afterSlot: 2,
      componentId: 'silence_robe',
    });

    // Explicit laneOpponentId still overrides inferred primary.
    const explicitWins = mutateBuild(
      {
        heroId: 'synthetic_mage_burst',
        role: 'mid',
        enemyIds: ['e_z_primary_safe', 'e_a_secondary_lethal'],
        laneOpponentId: 'e_a_secondary_lethal',
      },
      bundle,
    );
    expect(explicitWins.rushTrigger).toMatchObject({
      kind: 'temp_survival_hold',
      afterSlot: 2,
      componentId: 'silence_robe',
    });
  });
});

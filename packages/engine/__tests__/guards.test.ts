import { describe, expect, it } from 'vitest';
import type { GuardSlotInput } from '@mahoraga/data/types';
import { runGuards } from '../guards.ts';
import { createSyntheticGuardBundle } from './fixtures/synthetic_guards.ts';

const VALID_MM_BUILD: GuardSlotInput[] = [
  { itemId: 'swift_boots' },
  { itemId: 'corrosion_scythe' },
  { itemId: 'demon_hunter_sword' },
  { itemId: 'golden_staff' },
  { itemId: 'malefic_roar' },
  { itemId: 'rose_gold_meteor' },
];

const DEFAULT_TANK_BUILD: GuardSlotInput[] = [
  { itemId: 'tough_boots' },
  { itemId: 'dominance_ice' },
  { itemId: 'antique_cuirass' },
  { itemId: 'valkyries_shield' },
  { itemId: 'guardian_helmet' },
  { itemId: 'immortality' },
];

describe('runGuards', () => {
  it('accepts a valid 6-slot build with zero logs and full immutability', () => {
    const bundle = createSyntheticGuardBundle();
    const input: GuardSlotInput[] = VALID_MM_BUILD.map((slot) => ({ ...slot }));
    const rejectedInput = ['holy_crystal'];
    const result = runGuards(
      input,
      {
        heroId: 'synthetic_mm_hero',
        coreItemIds: ['corrosion_scythe', 'demon_hunter_sword', 'golden_staff'],
        rejectedIds: rejectedInput,
      },
      bundle,
    );

    expect(result.converged).toBe(true);
    expect(result.logs).toEqual([]);
    expect(result.slots).toEqual(VALID_MM_BUILD);
    expect(result.slots).not.toBe(input);
    expect(result.slots[0]).not.toBe(input[0]);
    expect(result.rejectedIds).toEqual(['holy_crystal']);
    expect(rejectedInput).toEqual(['holy_crystal']);
  });

  describe('structural guards (strictly non-waivable)', () => {
    it('fails EXACT_6_SLOTS when given fewer or more than 6 slots, ignoring waivers', () => {
      const bundle = createSyntheticGuardBundle();
      const shortSlots = VALID_MM_BUILD.slice(0, 5);
      const resultShort = runGuards(
        shortSlots,
        {
          heroId: 'synthetic_mm_hero',
          waivers: [
            {
              guardId: 'EXACT_6_SLOTS' as unknown as 'SINGLE_LIFEBANE_PER_HERO',
              reason: 'Should be ignored',
              verifiedPatch: 'synthetic-0.0.0',
            },
          ],
          defaultSlots: DEFAULT_TANK_BUILD,
        },
        bundle,
      );

      expect(resultShort.converged).toBe(false);
      expect(
        resultShort.logs.some(
          (log) => log.guardId === 'EXACT_6_SLOTS' && log.severity === 'error',
        ),
      ).toBe(true);
      expect(resultShort.slots).toEqual(DEFAULT_TANK_BUILD);
      expect(resultShort.slots[0]).not.toBe(DEFAULT_TANK_BUILD[0]);

      const longSlots: GuardSlotInput[] = [
        ...VALID_MM_BUILD,
        { itemId: 'immortality' },
      ];
      const resultLong = runGuards(
        longSlots,
        { heroId: 'synthetic_mm_hero' },
        bundle,
      );
      expect(resultLong.converged).toBe(false);
      expect(
        resultLong.logs.some(
          (log) => log.guardId === 'EXACT_6_SLOTS' && log.severity === 'error',
        ),
      ).toBe(true);
      expect(resultLong.slots).toHaveLength(7);
    });

    it('enforces SINGLE_BOOT_SLOT in normal mode and cannot be waived', () => {
      const bundle = createSyntheticGuardBundle();
      const missingBoot: GuardSlotInput[] = [
        { itemId: 'corrosion_scythe' },
        { itemId: 'demon_hunter_sword' },
        { itemId: 'golden_staff' },
        { itemId: 'malefic_roar' },
        { itemId: 'rose_gold_meteor' },
        { itemId: 'immortality' },
      ];
      const missingRes = runGuards(
        missingBoot,
        {
          heroId: 'synthetic_mm_hero',
          fallbackCandidates: ['swift_boots'],
          waivers: [
            {
              guardId: 'SINGLE_BOOT_SLOT' as unknown as 'SINGLE_LIFEBANE_PER_HERO',
              reason: 'Must not waive',
              verifiedPatch: 'synthetic-0.0.0',
            },
          ],
        },
        bundle,
      );

      expect(missingRes.converged).toBe(true);
      expect(missingRes.slots[0]?.itemId).toBe('swift_boots');
      expect(missingRes.rejectedIds).toContain('corrosion_scythe');
      expect(
        missingRes.logs.some(
          (log) => log.guardId === 'SINGLE_BOOT_SLOT' && log.severity === 'error',
        ),
      ).toBe(true);

      const extraBoot: GuardSlotInput[] = [
        { itemId: 'swift_boots' },
        { itemId: 'tough_boots' },
        { itemId: 'corrosion_scythe' },
        { itemId: 'demon_hunter_sword' },
        { itemId: 'golden_staff' },
        { itemId: 'malefic_roar' },
      ];
      const extraRes = runGuards(
        extraBoot,
        { heroId: 'synthetic_mm_hero' },
        bundle,
      );

      expect(extraRes.converged).toBe(true);
      expect(extraRes.slots[0]?.itemId).toBe('swift_boots');
      expect(extraRes.slots[1]?.itemId).not.toBe('tough_boots');
      expect(extraRes.rejectedIds).toContain('tough_boots');
      expect(
        extraRes.logs.some(
          (log) => log.guardId === 'SINGLE_BOOT_SLOT' && log.severity === 'error',
        ),
      ).toBe(true);
    });

    it('rejects any boot in slots 0..5 when allowBootlessLateGame is true', () => {
      const bundle = createSyntheticGuardBundle();
      const withBootInSlot0: GuardSlotInput[] = [
        { itemId: 'tough_boots', bootModifier: { kind: 'roam_blessing', id: 'conceal' } },
        { itemId: 'winter_crown' },
        { itemId: 'dominance_ice' },
        { itemId: 'antique_cuirass' },
        { itemId: 'valkyries_shield' },
        { itemId: 'guardian_helmet' },
      ];

      const res = runGuards(
        withBootInSlot0,
        {
          heroId: 'synthetic_tank_roam_hero',
          allowBootlessLateGame: true,
        },
        bundle,
      );

      expect(res.converged).toBe(true);
      expect(res.slots[0]?.itemId).toBe('immortality');
      expect(res.slots[0]?.bootModifier).toBeUndefined();
      expect(res.rejectedIds).toContain('tough_boots');
      expect(
        res.logs.some(
          (log) => log.guardId === 'SINGLE_BOOT_SLOT' && log.severity === 'error',
        ),
      ).toBe(true);
    });

    it('enforces NO_DUPLICATE_ITEM for non-boot duplicates, ignores waivers, and protects Slot-1 boot on duplicate boot', () => {
      const bundle = createSyntheticGuardBundle();
      const duplicateItem: GuardSlotInput[] = [
        { itemId: 'swift_boots' },
        { itemId: 'corrosion_scythe' },
        { itemId: 'demon_hunter_sword' },
        { itemId: 'corrosion_scythe' },
        { itemId: 'malefic_roar' },
        { itemId: 'rose_gold_meteor' },
      ];

      const dupRes = runGuards(
        duplicateItem,
        {
          heroId: 'synthetic_mm_hero',
          waivers: [
            {
              guardId: 'NO_DUPLICATE_ITEM' as unknown as 'SINGLE_LIFEBANE_PER_HERO',
              reason: 'Must not waive',
              verifiedPatch: 'synthetic-0.0.0',
            },
          ],
        },
        bundle,
      );

      expect(dupRes.converged).toBe(true);
      expect(dupRes.slots[1]?.itemId).toBe('corrosion_scythe');
      expect(dupRes.slots[3]?.itemId).toBe('immortality');
      expect(dupRes.rejectedIds).toContain('corrosion_scythe');
      expect(
        dupRes.logs.some(
          (log) => log.guardId === 'NO_DUPLICATE_ITEM' && log.severity === 'error',
        ),
      ).toBe(true);

      const duplicateBoot: GuardSlotInput[] = [
        { itemId: 'swift_boots' },
        { itemId: 'corrosion_scythe' },
        { itemId: 'demon_hunter_sword' },
        { itemId: 'swift_boots' },
        { itemId: 'malefic_roar' },
        { itemId: 'rose_gold_meteor' },
      ];

      const bootDupRes = runGuards(
        duplicateBoot,
        {
          heroId: 'synthetic_mm_hero',
          coreItemIds: ['swift_boots'],
          waivers: [
            {
              guardId: 'SINGLE_BOOT_SLOT' as unknown as 'SINGLE_LIFEBANE_PER_HERO',
              reason: 'Must not waive',
              verifiedPatch: 'synthetic-0.0.0',
            },
          ],
        },
        bundle,
      );

      expect(bootDupRes.converged).toBe(true);
      expect(bootDupRes.slots[0]?.itemId).toBe('swift_boots');
      expect(bootDupRes.slots[3]?.itemId).toBe('immortality');
      expect(bootDupRes.rejectedIds).toContain('swift_boots');
      expect(
        bootDupRes.logs.some(
          (log) => log.guardId === 'SINGLE_BOOT_SLOT' && log.severity === 'error',
        ),
      ).toBe(true);
    });

    it('preserves bootModifier when replacing a non-boot Slot-1 item in normal mode', () => {
      const bundle = createSyntheticGuardBundle();
      const nonBootWithModifier: GuardSlotInput[] = [
        {
          itemId: 'corrosion_scythe',
          bootModifier: { kind: 'roam_blessing', id: 'favor' },
        },
        { itemId: 'demon_hunter_sword' },
        { itemId: 'malefic_roar' },
        { itemId: 'rose_gold_meteor' },
        { itemId: 'immortality' },
        { itemId: 'guardian_helmet' },
      ];
      const res = runGuards(
        nonBootWithModifier,
        {
          heroId: 'synthetic_mm_hero',
          fallbackCandidates: ['tough_boots'],
        },
        bundle,
      );
      expect(res.converged).toBe(true);
      expect(res.slots[0]).toEqual({
        itemId: 'tough_boots',
        bootModifier: { kind: 'roam_blessing', id: 'favor' },
      });
    });
  });

  describe('waivable guards and eviction priority', () => {
    it('evicts flex lifebane before core lifebane, or later slot on tie, and honors waivers', () => {
      const bundle = createSyntheticGuardBundle();
      const build: GuardSlotInput[] = [
        { itemId: 'swift_boots' },
        { itemId: 'sea_halberd' },
        { itemId: 'dominance_ice' },
        { itemId: 'corrosion_scythe' },
        { itemId: 'demon_hunter_sword' },
        { itemId: 'malefic_roar' },
      ];

      const evictFlex = runGuards(
        build,
        {
          heroId: 'synthetic_mm_hero',
          coreItemIds: ['dominance_ice'],
        },
        bundle,
      );
      expect(evictFlex.converged).toBe(true);
      expect(evictFlex.slots[1]?.itemId).toBe('immortality');
      expect(evictFlex.slots[2]?.itemId).toBe('dominance_ice');
      expect(evictFlex.rejectedIds).toContain('sea_halberd');
      expect(
        evictFlex.logs.some(
          (log) =>
            log.guardId === 'SINGLE_LIFEBANE_PER_HERO' &&
            log.severity === 'error' &&
            log.itemId === 'sea_halberd' &&
            log.replacementId === 'immortality',
        ),
      ).toBe(true);

      const evictLater = runGuards(
        build,
        { heroId: 'synthetic_mm_hero' },
        bundle,
      );
      expect(evictLater.converged).toBe(true);
      expect(evictLater.slots[1]?.itemId).toBe('sea_halberd');
      expect(evictLater.slots[2]?.itemId).toBe('immortality');

      const waived = runGuards(
        build,
        {
          heroId: 'synthetic_waived_hero',
        },
        bundle,
      );
      expect(waived.converged).toBe(true);
      expect(waived.slots).toEqual(build);
      expect(
        waived.logs.some(
          (log) =>
            log.guardId === 'SINGLE_LIFEBANE_PER_HERO' &&
            log.severity === 'waived',
        ),
      ).toBe(true);
    });

    it('treats Slot-1 conceal as active equipment, preserves Slot-1 boot, and drops conceal in bootless mode', () => {
      const bundle = createSyntheticGuardBundle();
      const concealWithActive: GuardSlotInput[] = [
        {
          itemId: 'tough_boots',
          bootModifier: { kind: 'roam_blessing', id: 'conceal' },
        },
        { itemId: 'winter_crown' },
        { itemId: 'dominance_ice' },
        { itemId: 'antique_cuirass' },
        { itemId: 'valkyries_shield' },
        { itemId: 'guardian_helmet' },
      ];

      const normalRes = runGuards(
        concealWithActive,
        {
          heroId: 'synthetic_tank_roam_hero',
          coreItemIds: ['winter_crown'],
        },
        bundle,
      );
      expect(normalRes.converged).toBe(true);
      expect(normalRes.slots[0]?.itemId).toBe('tough_boots');
      expect(normalRes.slots[0]?.bootModifier).toEqual({
        kind: 'roam_blessing',
        id: 'conceal',
      });
      expect(normalRes.slots[1]?.itemId).toBe('immortality');
      expect(normalRes.rejectedIds).toContain('winter_crown');
      expect(
        normalRes.logs.some(
          (log) =>
            log.guardId === 'SINGLE_ACTIVE_EQUIPMENT' &&
            log.severity === 'error',
        ),
      ).toBe(true);

      const waivedRes = runGuards(
        concealWithActive,
        {
          heroId: 'synthetic_tank_roam_hero',
          waivers: [
            {
              guardId: 'SINGLE_ACTIVE_EQUIPMENT',
              reason: 'Allowed active pair',
              verifiedPatch: 'synthetic-0.0.0',
            },
          ],
        },
        bundle,
      );
      expect(waivedRes.converged).toBe(true);
      expect(waivedRes.slots[1]?.itemId).toBe('winter_crown');
      expect(
        waivedRes.logs.some(
          (log) =>
            log.guardId === 'SINGLE_ACTIVE_EQUIPMENT' &&
            log.severity === 'waived',
        ),
      ).toBe(true);

      const twoActives: GuardSlotInput[] = [
        { itemId: 'swift_boots' },
        { itemId: 'winter_crown' },
        { itemId: 'corrosion_scythe' },
        { itemId: 'demon_hunter_sword' },
        { itemId: 'wind_of_nature' },
        { itemId: 'rose_gold_meteor' },
      ];
      const twoActivesRes = runGuards(
        twoActives,
        {
          heroId: 'synthetic_mm_hero',
          coreItemIds: ['wind_of_nature'],
        },
        bundle,
      );
      expect(twoActivesRes.converged).toBe(true);
      expect(twoActivesRes.slots[1]?.itemId).toBe('immortality');
      expect(twoActivesRes.slots[4]?.itemId).toBe('wind_of_nature');

      // Bootless late-game mode ignores the dropped Slot-1 conceal modifier.
      const bootlessSwap: GuardSlotInput[] = [
        {
          itemId: 'immortality',
          bootModifier: { kind: 'roam_blessing', id: 'conceal' },
        },
        { itemId: 'winter_crown' },
        { itemId: 'dominance_ice' },
        { itemId: 'antique_cuirass' },
        { itemId: 'valkyries_shield' },
        { itemId: 'guardian_helmet' },
      ];
      const bootlessRes = runGuards(
        bootlessSwap,
        {
          heroId: 'synthetic_tank_roam_hero',
          allowBootlessLateGame: true,
        },
        bundle,
      );
      expect(bootlessRes.converged).toBe(true);
      expect(bootlessRes.slots[0]).toEqual({ itemId: 'immortality' });
      expect(bootlessRes.slots[0]?.bootModifier).toBeUndefined();
      expect('bootModifier' in (bootlessRes.slots[0] ?? {})).toBe(false);
      expect(bootlessRes.slots[1]?.itemId).toBe('winter_crown');
      expect(bootlessRes.logs).toEqual([]);
    });

    it('enforces NO_DUPLICATE_UNIQUE_PASSIVE and respects waivers', () => {
      const bundle = createSyntheticGuardBundle();
      const build: GuardSlotInput[] = [
        { itemId: 'swift_boots' },
        { itemId: 'malefic_roar' },
        { itemId: 'malefic_gun' },
        { itemId: 'corrosion_scythe' },
        { itemId: 'demon_hunter_sword' },
        { itemId: 'rose_gold_meteor' },
      ];

      const res = runGuards(build, { heroId: 'synthetic_mm_hero' }, bundle);
      expect(res.converged).toBe(true);
      expect(res.slots[1]?.itemId).toBe('malefic_roar');
      expect(res.slots[2]?.itemId).toBe('immortality');
      expect(
        res.logs.some(
          (log) =>
            log.guardId === 'NO_DUPLICATE_UNIQUE_PASSIVE' &&
            log.severity === 'error' &&
            log.itemId === 'malefic_gun',
        ),
      ).toBe(true);

      const waived = runGuards(
        build,
        {
          heroId: 'synthetic_mm_hero',
          waivers: [
            {
              guardId: 'NO_DUPLICATE_UNIQUE_PASSIVE',
              reason: 'Waived passive overlap',
              verifiedPatch: 'synthetic-0.0.0',
            },
          ],
        },
        bundle,
      );
      expect(waived.converged).toBe(true);
      expect(waived.slots[2]?.itemId).toBe('malefic_gun');
      expect(
        waived.logs.some(
          (log) =>
            log.guardId === 'NO_DUPLICATE_UNIQUE_PASSIVE' &&
            log.severity === 'waived',
        ),
      ).toBe(true);
    });

    it('enforces DAMAGE_CLASS_INTEGRITY for mismatched pure offense and universal tank lifebane items', () => {
      const bundle = createSyntheticGuardBundle();
      const mageWithPhys: GuardSlotInput[] = [
        { itemId: 'tough_boots' },
        { itemId: 'holy_crystal' },
        { itemId: 'blade_of_despair' },
        { itemId: 'universal_blade' },
        { itemId: 'rose_gold_meteor' },
        { itemId: 'valkyries_shield' },
      ];
      const mageRes = runGuards(
        mageWithPhys,
        { heroId: 'synthetic_mage_hero' },
        bundle,
      );
      expect(mageRes.converged).toBe(true);
      expect(mageRes.slots[1]?.itemId).toBe('holy_crystal');
      expect(mageRes.slots[2]?.itemId).toBe('immortality');
      expect(mageRes.slots[3]?.itemId).toBe('universal_blade');
      expect(mageRes.slots[4]?.itemId).toBe('rose_gold_meteor');
      expect(
        mageRes.logs.some(
          (log) =>
            log.guardId === 'DAMAGE_CLASS_INTEGRITY' &&
            log.severity === 'error' &&
            log.itemId === 'blade_of_despair',
        ),
      ).toBe(true);

      const tankWithOffenseLifebane: GuardSlotInput[] = [
        { itemId: 'tough_boots' },
        { itemId: 'sea_halberd' },
        { itemId: 'glowing_wand' },
        { itemId: 'dominance_ice' },
        { itemId: 'antique_cuirass' },
        { itemId: 'valkyries_shield' },
      ];
      const tankRes = runGuards(
        tankWithOffenseLifebane,
        { heroId: 'synthetic_tank_roam_hero' },
        bundle,
      );
      expect(tankRes.converged).toBe(true);
      expect(tankRes.rejectedIds).toEqual(['sea_halberd', 'glowing_wand']);
      expect(tankRes.slots[3]?.itemId).toBe('dominance_ice');

      const tankJungleRes = runGuards(
        [
          { itemId: 'tough_boots' },
          { itemId: 'glowing_wand' },
          { itemId: 'dominance_ice' },
          { itemId: 'antique_cuirass' },
          { itemId: 'valkyries_shield' },
          { itemId: 'guardian_helmet' },
        ],
        { heroId: 'synthetic_tank_jungle_hero' },
        bundle,
      );
      expect(tankJungleRes.converged).toBe(true);
      expect(tankJungleRes.rejectedIds).toEqual(['glowing_wand']);

      const explicitUniversalRes = runGuards(
        [
          { itemId: 'swift_boots' },
          { itemId: 'blade_of_despair' },
          { itemId: 'dominance_ice' },
          { itemId: 'antique_cuirass' },
          { itemId: 'valkyries_shield' },
          { itemId: 'guardian_helmet' },
        ],
        {
          heroId: 'synthetic_mm_hero',
          archetypeDamageClass: 'universal',
        },
        bundle,
      );
      expect(explicitUniversalRes.converged).toBe(true);
      expect(explicitUniversalRes.rejectedIds).toEqual(['blade_of_despair']);

      const waivedTankRes = runGuards(
        tankWithOffenseLifebane,
        {
          heroId: 'synthetic_tank_roam_hero',
          waivers: [
            {
              guardId: 'DAMAGE_CLASS_INTEGRITY',
              reason: 'Waived pure offense',
              verifiedPatch: 'synthetic-0.0.0',
            },
            {
              guardId: 'SINGLE_LIFEBANE_PER_HERO',
              reason: 'Waived lifebane overlap',
              verifiedPatch: 'synthetic-0.0.0',
            },
          ],
        },
        bundle,
      );
      expect(waivedTankRes.converged).toBe(true);
      expect(waivedTankRes.slots).toEqual(tankWithOffenseLifebane);
      expect(
        waivedTankRes.logs.some(
          (log) =>
            log.guardId === 'DAMAGE_CLASS_INTEGRITY' &&
            log.severity === 'waived',
        ),
      ).toBe(true);
    });

    it('enforces NO_CRIT_WITH_GOLDEN_STAFF: evicts dead_value unless waived, warns on converts_to_aspd and ult_passive_only', () => {
      const bundle = createSyntheticGuardBundle();
      const build: GuardSlotInput[] = [
        { itemId: 'swift_boots' },
        { itemId: 'berserkers_fury' },
        { itemId: 'golden_staff' },
        { itemId: 'haas_claws' },
        { itemId: 'windtalker' },
        { itemId: 'rose_gold_meteor' },
      ];

      const res = runGuards(
        build,
        { heroId: 'synthetic_mm_hero' },
        bundle,
      );
      expect(res.converged).toBe(true);
      expect(res.slots[1]?.itemId).toBe('immortality');
      expect(res.slots[2]?.itemId).toBe('golden_staff');
      expect(res.slots[3]?.itemId).toBe('haas_claws');
      expect(res.slots[4]?.itemId).toBe('windtalker');
      expect(
        res.logs.some(
          (log) =>
            log.guardId === 'NO_CRIT_WITH_GOLDEN_STAFF' &&
            log.severity === 'error' &&
            log.itemId === 'berserkers_fury',
        ),
      ).toBe(true);
      expect(
        res.logs.some(
          (log) =>
            log.guardId === 'NO_CRIT_WITH_GOLDEN_STAFF' &&
            log.severity === 'warn' &&
            log.itemId === 'haas_claws',
        ),
      ).toBe(true);
      expect(
        res.logs.some(
          (log) =>
            log.guardId === 'NO_CRIT_WITH_GOLDEN_STAFF' &&
            log.severity === 'warn' &&
            log.itemId === 'windtalker',
        ),
      ).toBe(true);

      const coreCritRes = runGuards(
        build,
        {
          heroId: 'synthetic_mm_hero',
          coreItemIds: ['berserkers_fury'],
        },
        bundle,
      );
      expect(coreCritRes.converged).toBe(true);
      expect(coreCritRes.slots[1]?.itemId).toBe('berserkers_fury');
      expect(coreCritRes.slots[2]?.itemId).toBe('immortality');

      const waivedRes = runGuards(
        build,
        {
          heroId: 'synthetic_mm_hero',
          waivers: [
            {
              guardId: 'NO_CRIT_WITH_GOLDEN_STAFF',
              reason: 'Kit exception',
              verifiedPatch: 'synthetic-0.0.0',
            },
          ],
        },
        bundle,
      );
      expect(waivedRes.converged).toBe(true);
      expect(waivedRes.slots[1]?.itemId).toBe('berserkers_fury');
      expect(
        waivedRes.logs.some(
          (log) =>
            log.guardId === 'NO_CRIT_WITH_GOLDEN_STAFF' &&
            log.severity === 'waived' &&
            log.itemId === 'berserkers_fury',
        ),
      ).toBe(true);
    });
  });

  it('logs HERO_BANNED_ITEM as warn without evicting', () => {
    const bundle = createSyntheticGuardBundle();
    const build: GuardSlotInput[] = [
      { itemId: 'swift_boots' },
      { itemId: 'blade_of_despair' },
      { itemId: 'corrosion_scythe' },
      { itemId: 'demon_hunter_sword' },
      { itemId: 'malefic_roar' },
      { itemId: 'rose_gold_meteor' },
    ];
    const res = runGuards(
      build,
      { heroId: 'synthetic_waived_hero' },
      bundle,
    );
    expect(res.converged).toBe(true);
    expect(res.slots[1]?.itemId).toBe('blade_of_despair');
    expect(
      res.logs.some(
        (log) =>
          log.guardId === 'HERO_BANNED_ITEM' &&
          log.severity === 'warn' &&
          log.itemId === 'blade_of_despair',
      ),
    ).toBe(true);

    // Explicit empty context arrays override bundle.overrides values.
    const overrideDisabled = runGuards(
      [
        { itemId: 'swift_boots' },
        { itemId: 'blade_of_despair' },
        { itemId: 'sea_halberd' },
        { itemId: 'dominance_ice' },
        { itemId: 'malefic_roar' },
        { itemId: 'rose_gold_meteor' },
      ],
      {
        heroId: 'synthetic_waived_hero',
        waivers: [],
        bannedItems: [],
      },
      bundle,
    );
    expect(overrideDisabled.converged).toBe(true);
    expect(overrideDisabled.rejectedIds).toContain('dominance_ice');
    expect(
      overrideDisabled.logs.some((log) => log.guardId === 'HERO_BANNED_ITEM'),
    ).toBe(false);
    expect(
      overrideDisabled.logs.some(
        (log) =>
          log.guardId === 'SINGLE_LIFEBANE_PER_HERO' &&
          log.severity === 'error',
      ),
    ).toBe(true);
  });

  it('replaces unknown itemIds cleanly without throwing', () => {
    const bundle = createSyntheticGuardBundle();
    const build: GuardSlotInput[] = [
      { itemId: 'swift_boots' },
      { itemId: 'unknown_ghost_item' },
      { itemId: 'corrosion_scythe' },
      { itemId: 'demon_hunter_sword' },
      { itemId: 'malefic_roar' },
      { itemId: 'rose_gold_meteor' },
    ];
    const res = runGuards(build, { heroId: 'synthetic_mm_hero' }, bundle);
    expect(res.converged).toBe(true);
    expect(res.slots[1]?.itemId).toBe('immortality');
    expect(res.rejectedIds).toContain('unknown_ghost_item');
    expect(
      res.logs.some(
        (log) =>
          log.guardId === 'GUARD_FALLBACK' &&
          log.severity === 'error' &&
          log.itemId === 'unknown_ghost_item',
      ),
    ).toBe(true);
  });

  it('guards against prototype-key lookups in items, fallbackCandidates, heroes, and overrides', () => {
    const bundle = createSyntheticGuardBundle();
    const protoItems: GuardSlotInput[] = [
      { itemId: 'swift_boots' },
      { itemId: 'toString' },
      { itemId: '__proto__' },
      { itemId: 'corrosion_scythe' },
      { itemId: 'demon_hunter_sword' },
      { itemId: 'rose_gold_meteor' },
    ];
    const res = runGuards(
      protoItems,
      {
        heroId: 'constructor',
        fallbackCandidates: ['toString', '__proto__', 'brute_force_breastplate'],
      },
      bundle,
    );

    expect(res.converged).toBe(true);
    expect(res.slots[1]?.itemId).toBe('brute_force_breastplate');
    expect(res.slots[2]?.itemId).toBe('immortality');
    expect(res.slots[3]?.itemId).toBe('corrosion_scythe');
    expect(res.slots[4]?.itemId).toBe('demon_hunter_sword');
    expect(res.slots[5]?.itemId).toBe('rose_gold_meteor');
    expect(res.rejectedIds).toEqual(['toString', '__proto__']);
    expect(
      res.logs.some((log) => log.guardId === 'DAMAGE_CLASS_INTEGRITY'),
    ).toBe(false);
    expect(
      res.logs.filter(
        (log) => log.guardId === 'GUARD_FALLBACK' && log.severity === 'error',
      ),
    ).toHaveLength(2);
  });

  it('halts with GUARD_CONVERGENCE_FAILURE and reverts to defaultSlots on MAX_ITERATIONS exhaustion', () => {
    const bundle = createSyntheticGuardBundle();
    const build: GuardSlotInput[] = [
      { itemId: 'swift_boots' },
      { itemId: 'golden_staff' },
      { itemId: 'bad_crit_01' },
      { itemId: 'corrosion_scythe' },
      { itemId: 'demon_hunter_sword' },
      { itemId: 'rose_gold_meteor' },
    ];
    const res = runGuards(
      build,
      {
        heroId: 'synthetic_mm_hero',
        coreItemIds: ['golden_staff'],
        fallbackCandidates: [
          'bad_crit_02',
          'bad_crit_03',
          'bad_crit_04',
          'bad_crit_05',
          'bad_crit_06',
          'bad_crit_07',
          'bad_crit_08',
          'bad_crit_09',
          'bad_crit_10',
          'bad_crit_11',
        ],
        defaultSlots: DEFAULT_TANK_BUILD,
      },
      bundle,
    );

    expect(res.converged).toBe(false);
    expect(res.slots).toEqual(DEFAULT_TANK_BUILD);
    expect(
      res.logs.some(
        (log) =>
          log.guardId === 'GUARD_CONVERGENCE_FAILURE' &&
          log.severity === 'error',
      ),
    ).toBe(true);
    expect(res.rejectedIds.length).toBeGreaterThanOrEqual(10);
  });

  it('halts with GUARD_CONVERGENCE_FAILURE and reverts when no valid replacement exists', () => {
    const bundle = createSyntheticGuardBundle();
    const build: GuardSlotInput[] = [
      { itemId: 'swift_boots' },
      { itemId: 'immortality' },
      { itemId: 'guardian_helmet' },
      { itemId: 'valkyries_shield' },
      { itemId: 'antique_cuirass' },
      { itemId: 'radiant_armor' },
    ];
    const res = runGuards(
      build,
      {
        heroId: 'synthetic_mm_hero',
        rejectedIds: ['oracle'],
        fallbackCandidates: [],
        defaultSlots: VALID_MM_BUILD,
      },
      bundle,
    );
    expect(res.converged).toBe(true);

    const unrecoverable = runGuards(
      [
        { itemId: 'corrosion_scythe' },
        { itemId: 'immortality' },
        { itemId: 'guardian_helmet' },
        { itemId: 'valkyries_shield' },
        { itemId: 'antique_cuirass' },
        { itemId: 'radiant_armor' },
      ],
      {
        heroId: 'synthetic_mm_hero',
        fallbackCandidates: [],
        defaultSlots: VALID_MM_BUILD,
      },
      bundle,
    );
    expect(unrecoverable.converged).toBe(false);
    expect(unrecoverable.slots).toEqual(VALID_MM_BUILD);
    expect(
      unrecoverable.logs.some(
        (log) =>
          log.guardId === 'GUARD_CONVERGENCE_FAILURE' &&
          log.severity === 'error',
      ),
    ).toBe(true);
  });

  it('prefers context.fallbackCandidates before UNIVERSAL_DEFENSE_FALLBACKS and emits GUARD_FALLBACK warn only on universal fallback', () => {
    const bundle = createSyntheticGuardBundle();
    const build: GuardSlotInput[] = [
      { itemId: 'swift_boots' },
      { itemId: 'malefic_roar' },
      { itemId: 'malefic_gun' },
      { itemId: 'corrosion_scythe' },
      { itemId: 'demon_hunter_sword' },
      { itemId: 'rose_gold_meteor' },
    ];

    const customFallback = runGuards(
      build,
      {
        heroId: 'synthetic_mm_hero',
        fallbackCandidates: ['brute_force_breastplate'],
      },
      bundle,
    );
    expect(customFallback.converged).toBe(true);
    expect(customFallback.slots[2]?.itemId).toBe('brute_force_breastplate');
    expect(
      customFallback.logs.some((log) => log.guardId === 'GUARD_FALLBACK'),
    ).toBe(false);

    const universalFallback = runGuards(
      build,
      { heroId: 'synthetic_mm_hero' },
      bundle,
    );
    expect(universalFallback.converged).toBe(true);
    expect(universalFallback.slots[2]?.itemId).toBe('immortality');
    expect(
      universalFallback.logs.some(
        (log) =>
          log.guardId === 'GUARD_FALLBACK' &&
          log.severity === 'warn' &&
          log.replacementId === 'immortality',
      ),
    ).toBe(true);
  });
});

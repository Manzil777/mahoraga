import { describe, expect, it } from 'vitest';

import { generateThreatRules } from '../threatRules.ts';
import {
  makeSyntheticBuild,
  makeSyntheticBundle,
  makeSyntheticHero,
  makeSyntheticInput,
  makeSyntheticRule,
} from './fixtures/synthetic_threat_rules.ts';

describe('generateThreatRules', () => {
  it('throws a clear error when input.heroId is missing or inherited from Object.prototype', () => {
    const bundle = makeSyntheticBundle();
    const build = makeSyntheticBuild([
      'syn_boots',
      'syn_core_a',
      'syn_core_b',
      'syn_flex_a',
      'syn_flex_b',
      'syn_winter_crown',
    ]);

    expect(() =>
      generateThreatRules(makeSyntheticInput({ heroId: 'syn_unknown_hero' }), build, bundle),
    ).toThrow(/syn_unknown_hero/);

    expect(() =>
      generateThreatRules(makeSyntheticInput({ heroId: 'toString' }), build, bundle),
    ).toThrow(/toString/);
  });

  it('deduplicates by topicKey using precedence (hero_override > self_x_enemy > enemy > lane_opponent)', () => {
    const bundle = makeSyntheticBundle({
      rules: [
        makeSyntheticRule({
          id: 'r_lane',
          topicKey: 'topic_shared',
          precedence: 'lane_opponent',
          enemyTag: 'crit_mm',
          priority: 99,
          templateWhenBuilt: 'lane text',
        }),
        makeSyntheticRule({
          id: 'r_enemy',
          topicKey: 'topic_shared',
          precedence: 'enemy',
          enemyTag: 'crit_mm',
          priority: 90,
          templateWhenBuilt: 'enemy text',
        }),
        makeSyntheticRule({
          id: 'r_self_x',
          topicKey: 'topic_shared',
          precedence: 'self_x_enemy',
          heroSelfTag: 'dash_dependent',
          enemyTag: 'dash_lock',
          priority: 20,
          templateWhenBuilt: 'self x enemy text',
        }),
        makeSyntheticRule({
          id: 'r_override',
          topicKey: 'topic_shared',
          precedence: 'hero_override',
          heroId: 'syn_self_mm',
          priority: 1,
          templateWhenBuilt: 'hero override text',
        }),
        makeSyntheticRule({
          id: 'r_enemy_only',
          topicKey: 'topic_self_vs_enemy',
          precedence: 'enemy',
          enemyTag: 'dash_lock',
          priority: 95,
          templateWhenBuilt: 'enemy wins only if higher precedence absent',
        }),
        makeSyntheticRule({
          id: 'r_self_wins',
          topicKey: 'topic_self_vs_enemy',
          precedence: 'self_x_enemy',
          heroSelfTag: 'squishy',
          enemyTag: 'magic_burst',
          priority: 15,
          templateWhenBuilt: 'self x enemy wins over enemy',
        }),
        makeSyntheticRule({
          id: 'r_lane_loses',
          topicKey: 'topic_enemy_vs_lane',
          precedence: 'lane_opponent',
          priority: 99,
          templateWhenBuilt: 'lane loses to enemy',
        }),
        makeSyntheticRule({
          id: 'r_enemy_wins',
          topicKey: 'topic_enemy_vs_lane',
          precedence: 'enemy',
          enemyTag: 'heavy_cc',
          priority: 5,
          templateWhenBuilt: 'enemy wins over lane',
        }),
      ],
    });
    const build = makeSyntheticBuild([
      'syn_boots',
      'syn_core_a',
      'syn_core_b',
      'syn_flex_a',
      'syn_flex_b',
      'syn_winter_crown',
    ]);

    const result = generateThreatRules(makeSyntheticInput(), build, bundle);
    const byTopic = new Map(result.rules.map((r) => [r.topicKey, r]));

    expect(byTopic.get('topic_shared')?.id).toBe('r_override');
    expect(byTopic.get('topic_self_vs_enemy')?.id).toBe('r_self_wins');
    expect(byTopic.get('topic_enemy_vs_lane')?.id).toBe('r_enemy_wins');
  });

  it('honors override.customRules references, skips mismatched heroId overrides, and tolerates undefined override', () => {
    const bundle = makeSyntheticBundle({
      rules: [
        makeSyntheticRule({
          id: 'r_custom_ref',
          topicKey: 'topic_custom',
          precedence: 'hero_override',
          priority: 80,
          templateWhenBuilt: 'custom override rule',
        }),
        makeSyntheticRule({
          id: 'r_custom_with_enemy_tag_hit',
          topicKey: 'topic_custom_tag_hit',
          precedence: 'hero_override',
          enemyTag: 'magic_burst',
          priority: 75,
          templateWhenBuilt: 'custom rule matching enemy tag',
        }),
        makeSyntheticRule({
          id: 'r_custom_with_enemy_tag_miss',
          topicKey: 'topic_custom_tag_miss',
          precedence: 'hero_override',
          enemyTag: 'poke_siege',
          priority: 74,
          templateWhenBuilt: 'should not match missing tag',
        }),
        makeSyntheticRule({
          id: 'r_wrong_hero_even_in_custom',
          topicKey: 'topic_wrong_hero',
          precedence: 'hero_override',
          heroId: 'syn_self_tank',
          priority: 99,
          templateWhenBuilt: 'must not match other hero',
        }),
        makeSyntheticRule({
          id: 'r_unlisted_override',
          topicKey: 'topic_unlisted',
          precedence: 'hero_override',
          priority: 99,
          templateWhenBuilt: 'unlisted override must not match',
        }),
        makeSyntheticRule({
          id: 'r_non_override_wrong_hero',
          topicKey: 'topic_non_override_wrong_hero',
          precedence: 'enemy',
          heroId: 'syn_self_tank',
          enemyTag: 'magic_burst',
          priority: 99,
          templateWhenBuilt: 'non-override rule for wrong hero',
        }),
      ],
      overrides: {
        syn_self_mm: {
          heroId: 'syn_self_mm',
          patchVerified: '0.0.0-synthetic',
          customRules: [
            'r_custom_ref',
            'r_custom_with_enemy_tag_hit',
            'r_custom_with_enemy_tag_miss',
            'r_wrong_hero_even_in_custom',
          ],
        },
      },
    });
    const build = makeSyntheticBuild([
      'syn_boots',
      'syn_core_a',
      'syn_core_b',
      'syn_flex_a',
      'syn_flex_b',
      'syn_winter_crown',
    ]);

    const resultWithOverride = generateThreatRules(makeSyntheticInput(), build, bundle);
    expect(resultWithOverride.rules.map((r) => r.id)).toEqual([
      'r_custom_ref',
      'r_custom_with_enemy_tag_hit',
    ]);
    expect(resultWithOverride.rules[1]?.matchedEnemyIds).toEqual(['syn_enemy_mage']);

    const resultWithoutOverride = generateThreatRules(
      makeSyntheticInput({ heroId: 'syn_self_support', role: 'roam' }),
      build,
      bundle,
    );
    expect(resultWithoutOverride.rules).toEqual([]);
  });

  it('binds requiresBuiltItem strictly to build.slots and omits unbuilt rules without templateWhenAbsent', () => {
    const bundle = makeSyntheticBundle({
      rules: [
        makeSyntheticRule({
          id: 'r_built',
          topicKey: 'topic_built',
          precedence: 'enemy',
          enemyTag: 'magic_burst',
          requiresBuiltItem: 'syn_winter_crown',
          priority: 90,
          templateWhenBuilt: 'Trigger syn_winter_crown against burst.',
          templateWhenAbsent: 'Play safe without immunity.',
        }),
        makeSyntheticRule({
          id: 'r_absent_fallback',
          topicKey: 'topic_absent_fallback',
          precedence: 'enemy',
          enemyTag: 'phys_dive_burst',
          requiresBuiltItem: 'syn_unbuilt_item',
          priority: 80,
          templateWhenBuilt: 'NEVER EMIT syn_unbuilt_item.',
          templateWhenAbsent: 'Hold dash and stay behind tank.',
        }),
        makeSyntheticRule({
          id: 'r_absent_omit',
          topicKey: 'topic_absent_omit',
          precedence: 'enemy',
          enemyTag: 'high_hp_tank',
          requiresBuiltItem: 'syn_unbuilt_item',
          priority: 95,
          templateWhenBuilt: 'NEVER EMIT unbuilt item rule.',
        }),
        makeSyntheticRule({
          id: 'r_override_unbuilt_dropped',
          topicKey: 'topic_fallback_after_skip',
          precedence: 'hero_override',
          heroId: 'syn_self_mm',
          requiresBuiltItem: 'syn_unbuilt_item',
          priority: 100,
          templateWhenBuilt: 'NEVER EMIT unbuilt override.',
        }),
        makeSyntheticRule({
          id: 'r_enemy_survives_skip',
          topicKey: 'topic_fallback_after_skip',
          precedence: 'enemy',
          enemyTag: 'crit_mm',
          priority: 40,
          templateWhenBuilt: 'Surviving rule on shared topicKey.',
        }),
      ],
    });
    const build = makeSyntheticBuild([
      'syn_boots',
      'syn_core_a',
      'syn_core_b',
      'syn_flex_a',
      'syn_flex_b',
      'syn_winter_crown',
    ]);

    const result = generateThreatRules(makeSyntheticInput(), build, bundle);

    expect(result.rules.map((r) => r.id)).toEqual([
      'r_built',
      'r_absent_fallback',
      'r_enemy_survives_skip',
    ]);

    const builtRule = result.rules[0];
    expect(builtRule?.text).toBe('Trigger syn_winter_crown against burst.');
    expect(builtRule?.boundItemId).toBe('syn_winter_crown');

    const fallbackRule = result.rules[1];
    expect(fallbackRule?.text).toBe('Hold dash and stay behind tank.');
    expect(fallbackRule).not.toHaveProperty('boundItemId');

    expect(result.rules.some((r) => r.text.includes('NEVER EMIT'))).toBe(false);
  });

  it('sorts by (priority DESC, matchedEnemyIds.length DESC, id ASC) and caps at 5 rules', () => {
    const bundle = makeSyntheticBundle({
      rules: [
        makeSyntheticRule({
          id: 'r_low',
          topicKey: 't1',
          precedence: 'enemy',
          enemyTag: 'heavy_cc',
          priority: 20,
        }),
        makeSyntheticRule({
          id: 'r_tie_b',
          topicKey: 't2',
          precedence: 'enemy',
          enemyTag: 'heavy_cc',
          priority: 50,
        }),
        makeSyntheticRule({
          id: 'r_tie_a',
          topicKey: 't3',
          precedence: 'enemy',
          enemyTag: 'heavy_cc',
          priority: 50,
        }),
        makeSyntheticRule({
          id: 'r_more_matches',
          topicKey: 't4',
          precedence: 'enemy',
          enemyTag: 'heavy_cc',
          priority: 50,
        }),
        makeSyntheticRule({
          id: 'r_single_match',
          topicKey: 't5',
          precedence: 'enemy',
          enemyTag: 'crit_mm',
          priority: 50,
        }),
        makeSyntheticRule({
          id: 'r_top',
          topicKey: 't6',
          precedence: 'enemy',
          enemyTag: 'magic_burst',
          priority: 90,
        }),
      ],
    });
    const build = makeSyntheticBuild([
      'syn_boots',
      'syn_core_a',
      'syn_core_b',
      'syn_flex_a',
      'syn_flex_b',
      'syn_winter_crown',
    ]);

    const result = generateThreatRules(makeSyntheticInput(), build, bundle);
    expect(result.rules).toHaveLength(5);
    expect(result.rules.map((r) => r.id)).toEqual([
      'r_top',
      'r_more_matches',
      'r_tie_a',
      'r_tie_b',
      'r_single_match',
    ]);
    expect(result.rules[1]?.matchedEnemyIds).toEqual(['syn_enemy_mage', 'syn_enemy_tank']);
  });

  it('backfills from archetypeBaselineRules while rules.length < 4, deduplicating topicKey and honoring requiresBuiltItem', () => {
    const bundle = makeSyntheticBundle({
      rules: [
        makeSyntheticRule({
          id: 'r_matched_1',
          topicKey: 'shared_baseline_topic',
          precedence: 'enemy',
          enemyTag: 'magic_burst',
          priority: 60,
        }),
        makeSyntheticRule({
          id: 'r_matched_2',
          topicKey: 'matched_topic_2',
          precedence: 'enemy',
          enemyTag: 'crit_mm',
          priority: 50,
        }),
        makeSyntheticRule({
          id: 'r_baseline_in_main_ignored',
          topicKey: 'should_not_enter_from_main',
          precedence: 'baseline',
          priority: 99,
        }),
      ],
      archetypeBaselineRules: {
        mm_trinity: [
          makeSyntheticRule({
            id: 'base_dup_topic',
            topicKey: 'shared_baseline_topic',
            precedence: 'baseline',
            priority: 10,
          }),
          makeSyntheticRule({
            id: 'base_unbuilt_skip',
            topicKey: 'base_topic_unbuilt',
            precedence: 'baseline',
            priority: 10,
            requiresBuiltItem: 'syn_unbuilt_item',
          }),
          makeSyntheticRule({
            id: 'base_z',
            topicKey: 'base_topic_z',
            precedence: 'baseline',
            priority: 10,
          }),
          makeSyntheticRule({
            id: 'base_a_built',
            topicKey: 'base_topic_a',
            precedence: 'baseline',
            priority: 10,
            requiresBuiltItem: 'syn_winter_crown',
            templateWhenBuilt: 'Use syn_winter_crown.',
          }),
          makeSyntheticRule({
            id: 'base_b_absent',
            topicKey: 'base_topic_b',
            precedence: 'baseline',
            priority: 10,
            requiresBuiltItem: 'syn_unbuilt_item',
            templateWhenBuilt: 'NEVER EMIT.',
            templateWhenAbsent: 'Baseline fallback without item.',
          }),
        ],
      },
    });
    const build = makeSyntheticBuild([
      'syn_boots',
      'syn_core_a',
      'syn_core_b',
      'syn_flex_a',
      'syn_flex_b',
      'syn_winter_crown',
    ]);

    const result = generateThreatRules(makeSyntheticInput(), build, bundle);
    expect(result.rules.map((r) => r.id)).toEqual([
      'r_matched_1',
      'r_matched_2',
      'base_a_built',
      'base_b_absent',
    ]);
    expect(result.rules[2]?.boundItemId).toBe('syn_winter_crown');
    expect(result.rules[3]).not.toHaveProperty('boundItemId');
    expect(result.rules[3]?.text).toBe('Baseline fallback without item.');
  });

  it('uses explicit laneOpponentId when in enemyIds, else infers lexically smallest enemy matching role', () => {
    const bundle = makeSyntheticBundle({
      heroes: [
        makeSyntheticHero({
          id: 'syn_self_mm',
          archetypeId: 'mm_trinity',
          roles: ['gold'],
          lanePositions: ['gold'],
        }),
        makeSyntheticHero({
          id: 'syn_gold_z',
          archetypeId: 'mm_crit',
          roles: ['gold'],
          lanePositions: ['gold'],
          threatTags: ['crit_mm', 'atk_spd_onhit'],
        }),
        makeSyntheticHero({
          id: 'syn_gold_a',
          archetypeId: 'mm_crit',
          roles: ['gold'],
          lanePositions: ['gold'],
          threatTags: ['crit_mm', 'heavy_cc'],
        }),
        makeSyntheticHero({
          id: 'syn_mid_only',
          archetypeId: 'mage_burst',
          roles: ['mid'],
          lanePositions: ['mid'],
          threatTags: ['magic_burst', 'heavy_cc'],
        }),
      ],
      rules: [
        makeSyntheticRule({
          id: 'r_lane_cc',
          topicKey: 'topic_lane_cc',
          precedence: 'lane_opponent',
          enemyTag: 'heavy_cc',
          priority: 50,
        }),
        makeSyntheticRule({
          id: 'r_lane_any',
          topicKey: 'topic_lane_any',
          precedence: 'lane_opponent',
          priority: 40,
        }),
      ],
    });
    const build = makeSyntheticBuild([
      'syn_boots',
      'syn_core_a',
      'syn_core_b',
      'syn_flex_a',
      'syn_flex_b',
      'syn_winter_crown',
    ]);

    const inferred = generateThreatRules(
      makeSyntheticInput({ enemyIds: ['syn_gold_z', 'syn_gold_a'] }),
      build,
      bundle,
    );
    expect(inferred.rules.map((r) => [r.id, r.matchedEnemyIds])).toEqual([
      ['r_lane_cc', ['syn_gold_a']],
      ['r_lane_any', ['syn_gold_a']],
    ]);

    const explicitValid = generateThreatRules(
      makeSyntheticInput({
        enemyIds: ['syn_gold_z', 'syn_gold_a'],
        laneOpponentId: 'syn_gold_z',
      }),
      build,
      bundle,
    );
    expect(explicitValid.rules.map((r) => [r.id, r.matchedEnemyIds])).toEqual([
      ['r_lane_any', ['syn_gold_z']],
    ]);

    const explicitOutsideEnemies = generateThreatRules(
      makeSyntheticInput({
        enemyIds: ['syn_gold_z', 'syn_gold_a'],
        laneOpponentId: 'syn_mid_only',
      }),
      build,
      bundle,
    );
    expect(explicitOutsideEnemies.rules.map((r) => [r.id, r.matchedEnemyIds])).toEqual([
      ['r_lane_cc', ['syn_gold_a']],
      ['r_lane_any', ['syn_gold_a']],
    ]);

    const noLaneMatch = generateThreatRules(
      makeSyntheticInput({ enemyIds: ['syn_mid_only'] }),
      build,
      bundle,
    );
    expect(noLaneMatch.rules).toEqual([]);
  });

  it('produces identical output regardless of enemyIds permutation or duplicates', () => {
    const bundle = makeSyntheticBundle({
      rules: [
        makeSyntheticRule({
          id: 'r_cc',
          topicKey: 'cc',
          precedence: 'enemy',
          enemyTag: 'heavy_cc',
          priority: 50,
        }),
        makeSyntheticRule({
          id: 'r_lane',
          topicKey: 'lane',
          precedence: 'lane_opponent',
          priority: 40,
        }),
      ],
      archetypeBaselineRules: {
        mm_trinity: [
          makeSyntheticRule({ id: 'b1', topicKey: 'b1', precedence: 'baseline', priority: 10 }),
          makeSyntheticRule({ id: 'b2', topicKey: 'b2', precedence: 'baseline', priority: 10 }),
        ],
      },
    });
    const build = makeSyntheticBuild([
      'syn_boots',
      'syn_core_a',
      'syn_core_b',
      'syn_flex_a',
      'syn_flex_b',
      'syn_winter_crown',
    ]);

    const first = generateThreatRules(
      makeSyntheticInput({
        enemyIds: ['syn_enemy_tank', 'syn_enemy_mage', 'syn_enemy_mm', 'syn_enemy_assassin'],
      }),
      build,
      bundle,
    );
    const second = generateThreatRules(
      makeSyntheticInput({
        enemyIds: [
          'syn_enemy_assassin',
          'syn_enemy_mm',
          'syn_enemy_mage',
          'syn_enemy_tank',
          'syn_enemy_tank',
          'syn_nonexistent_enemy',
        ],
      }),
      build,
      bundle,
    );

    expect(second).toEqual(first);
  });

  it('computes Target Priority for carry archetypes using archetypeId-prefix bonuses, exact formula math, tie-breakers, and top-3 cap', () => {
    const bundle = makeSyntheticBundle({
      heroes: [
        makeSyntheticHero({ id: 'syn_self_mm', archetypeId: 'mm_trinity' }),
        // mm: 5*20 + 5*15 - 0*25 + 20 = 195
        makeSyntheticHero({
          id: 'syn_z_mm',
          archetypeId: 'mm_crit',
          squishiness: 5,
          carryThreat: 5,
          frontlinePenalty: 0,
        }),
        // mage: 5*20 + 5*15 - 0*25 + 20 = 195 (tie with syn_z_mm on score & squishiness -> heroId ASC puts syn_a_mage first)
        makeSyntheticHero({
          id: 'syn_a_mage',
          archetypeId: 'mage_burst',
          squishiness: 5,
          carryThreat: 5,
          frontlinePenalty: 0,
        }),
        // assassin: 3*20 + 4*15 - 0*25 + 10 = 130 (squishiness 3)
        makeSyntheticHero({
          id: 'syn_assassin',
          archetypeId: 'assassin_magic_dive',
          squishiness: 3,
          carryThreat: 4,
          frontlinePenalty: 0,
        }),
        // support: 5*20 + 2*15 - 0*25 + 5 = 135? Let's make it tie at 130 with higher squishiness 4:
        // 4*20 + 3*15 - 0*25 + 5 = 130 (squishiness 4 beats syn_assassin squishiness 3)
        makeSyntheticHero({
          id: 'syn_support',
          archetypeId: 'support_enchanter',
          squishiness: 4,
          carryThreat: 3,
          frontlinePenalty: 0,
        }),
        // fighter: 2*20 + 3*15 - 1*25 + 0 = 60
        makeSyntheticHero({
          id: 'syn_fighter',
          archetypeId: 'fighter_burst',
          threatTags: ['phys_dive_burst', 'dash_lock'],
          squishiness: 2,
          carryThreat: 3,
          frontlinePenalty: 1,
        }),
        // tank: 1*20 + 1*15 - 3*25 - 15 = -55
        makeSyntheticHero({
          id: 'syn_tank',
          archetypeId: 'tank_roam',
          squishiness: 1,
          carryThreat: 1,
          frontlinePenalty: 3,
        }),
      ],
    });
    const build = makeSyntheticBuild([
      'syn_boots',
      'syn_core_a',
      'syn_core_b',
      'syn_flex_a',
      'syn_flex_b',
      'syn_winter_crown',
    ]);

    const result = generateThreatRules(
      makeSyntheticInput({
        enemyIds: [
          'syn_tank',
          'syn_fighter',
          'syn_assassin',
          'syn_support',
          'syn_z_mm',
          'syn_a_mage',
        ],
      }),
      build,
      bundle,
    );

    expect(result.targetPriorityLabel).toBe('Target Priority');
    expect(result.targetPriority).toEqual([
      { heroId: 'syn_a_mage', score: 195, squishiness: 5 },
      { heroId: 'syn_z_mm', score: 195, squishiness: 5 },
      { heroId: 'syn_support', score: 130, squishiness: 4 },
    ]);
  });

  it('switches to Priority CC / Peel Targets for tank_roam and support_enchanter with dive fighter +15 vs plain fighter 0', () => {
    const bundle = makeSyntheticBundle();
    const build = makeSyntheticBuild([
      'syn_boots',
      'syn_core_a',
      'syn_core_b',
      'syn_flex_a',
      'syn_flex_b',
      'syn_winter_crown',
    ]);

    // Scores under peel archetypes:
    // syn_enemy_assassin (assassin_): 4*20 + 4*15 - 0*25 + 20 = 160
    // syn_enemy_mm (mm_): 5*20 + 5*15 - 0*25 + 5 = 180
    // syn_enemy_fighter_dive (fighter_ + phys_dive_burst): 2*20 + 3*15 - 1*25 + 15 = 75
    // syn_enemy_fighter_plain (fighter_ no dive/dash_lock): 2*20 + 3*15 - 1*25 + 0 = 60
    // syn_enemy_support (support_): 4*20 + 2*15 - 1*25 + 0 = 85
    // syn_enemy_tank (tank_): 1*20 + 1*15 - 3*25 - 15 = -55
    const tankResult = generateThreatRules(
      makeSyntheticInput({
        heroId: 'syn_self_tank',
        role: 'roam',
        enemyIds: [
          'syn_enemy_fighter_plain',
          'syn_enemy_fighter_dive',
          'syn_enemy_assassin',
          'syn_enemy_tank',
        ],
      }),
      build,
      bundle,
    );

    expect(tankResult.targetPriorityLabel).toBe('Priority CC / Peel Targets');
    expect(tankResult.targetPriority).toEqual([
      { heroId: 'syn_enemy_assassin', score: 160, squishiness: 4 },
      { heroId: 'syn_enemy_fighter_dive', score: 75, squishiness: 2 },
      { heroId: 'syn_enemy_fighter_plain', score: 60, squishiness: 2 },
    ]);

    const supportResult = generateThreatRules(
      makeSyntheticInput({
        heroId: 'syn_self_support',
        role: 'roam',
        enemyIds: [
          'syn_enemy_mm',
          'syn_enemy_assassin',
          'syn_enemy_support',
          'syn_enemy_tank',
        ],
      }),
      build,
      bundle,
    );

    expect(supportResult.targetPriorityLabel).toBe('Priority CC / Peel Targets');
    expect(supportResult.targetPriority).toEqual([
      { heroId: 'syn_enemy_mm', score: 180, squishiness: 5 },
      { heroId: 'syn_enemy_assassin', score: 160, squishiness: 4 },
      { heroId: 'syn_enemy_support', score: 85, squishiness: 4 },
    ]);
  });

  it('gives +15 peel bonus to a fighter with dash_lock even without phys_dive_burst', () => {
    const bundle = makeSyntheticBundle({
      heroes: [
        makeSyntheticHero({ id: 'syn_self_tank', archetypeId: 'tank_roam', roles: ['roam'] }),
        makeSyntheticHero({
          id: 'syn_dash_fighter',
          archetypeId: 'fighter_sustain',
          threatTags: ['dash_lock', 'heavy_heal_shield'],
          squishiness: 2,
          carryThreat: 2,
          frontlinePenalty: 1,
        }),
        makeSyntheticHero({
          id: 'syn_mage_low',
          archetypeId: 'mage_dps_burn',
          threatTags: ['magic_dps', 'poke_siege'],
          squishiness: 2,
          carryThreat: 2,
          frontlinePenalty: 1,
        }),
        makeSyntheticHero({
          id: 'syn_tank_enemy',
          archetypeId: 'tank_jungle',
          threatTags: ['high_hp_tank', 'heavy_cc'],
          squishiness: 1,
          carryThreat: 1,
          frontlinePenalty: 3,
        }),
      ],
    });
    const build = makeSyntheticBuild([
      'syn_boots',
      'syn_core_a',
      'syn_core_b',
      'syn_flex_a',
      'syn_flex_b',
      'syn_winter_crown',
    ]);

    // syn_dash_fighter: 2*20 + 2*15 - 1*25 + 15 = 60
    // syn_mage_low:     2*20 + 2*15 - 1*25 + 5  = 50
    // syn_tank_enemy:   1*20 + 1*15 - 3*25 - 15 = -55
    const result = generateThreatRules(
      makeSyntheticInput({
        heroId: 'syn_self_tank',
        role: 'roam',
        enemyIds: ['syn_mage_low', 'syn_dash_fighter', 'syn_tank_enemy'],
      }),
      build,
      bundle,
    );

    expect(result.targetPriority).toEqual([
      { heroId: 'syn_dash_fighter', score: 60, squishiness: 2 },
      { heroId: 'syn_mage_low', score: 50, squishiness: 2 },
      { heroId: 'syn_tank_enemy', score: -55, squishiness: 1 },
    ]);
  });

  it('breaks same-precedence topicKey ties, filters heroSelfTag/archetypeId, handles empty enemies, and does not mutate baseline arrays', () => {
    const baselines = [
      makeSyntheticRule({ id: 'base_z', topicKey: 'bz', precedence: 'baseline', priority: 10 }),
      makeSyntheticRule({ id: 'base_a', topicKey: 'ba', precedence: 'baseline', priority: 10 }),
    ];
    const bundle = makeSyntheticBundle({
      rules: [
        makeSyntheticRule({
          id: 'dup_prio_low',
          topicKey: 't_prio',
          precedence: 'enemy',
          enemyTag: 'heavy_cc',
          priority: 30,
        }),
        makeSyntheticRule({
          id: 'dup_prio_high',
          topicKey: 't_prio',
          precedence: 'enemy',
          enemyTag: 'crit_mm',
          priority: 60,
        }),
        makeSyntheticRule({
          id: 'dup_count_one',
          topicKey: 't_count',
          precedence: 'enemy',
          enemyTag: 'crit_mm',
          priority: 50,
        }),
        makeSyntheticRule({
          id: 'dup_count_two',
          topicKey: 't_count',
          precedence: 'enemy',
          enemyTag: 'heavy_cc',
          priority: 50,
        }),
        makeSyntheticRule({
          id: 'dup_id_b',
          topicKey: 't_id',
          precedence: 'enemy',
          enemyTag: 'heavy_cc',
          priority: 50,
        }),
        makeSyntheticRule({
          id: 'dup_id_a',
          topicKey: 't_id',
          precedence: 'enemy',
          enemyTag: 'heavy_cc',
          priority: 50,
        }),
        makeSyntheticRule({
          id: 'filter_self_miss',
          topicKey: 't_filter_self',
          precedence: 'self_x_enemy',
          heroSelfTag: 'healer_shielder',
          enemyTag: 'magic_burst',
          priority: 99,
        }),
        makeSyntheticRule({
          id: 'filter_arch_miss_enemy',
          topicKey: 't_filter_arch_enemy',
          precedence: 'enemy',
          archetypeId: 'tank_roam',
          enemyTag: 'magic_burst',
          priority: 99,
        }),
        makeSyntheticRule({
          id: 'filter_arch_miss_lane',
          topicKey: 't_filter_arch_lane',
          precedence: 'lane_opponent',
          archetypeId: 'tank_roam',
          priority: 99,
        }),
        makeSyntheticRule({
          id: 'filter_arch_hit_self_x',
          topicKey: 't_filter_hit',
          precedence: 'self_x_enemy',
          heroSelfTag: 'dash_dependent',
          archetypeId: 'mm_trinity',
          enemyTag: 'dash_lock',
          priority: 45,
        }),
      ],
      archetypeBaselineRules: {
        mm_trinity: baselines,
      },
    });
    const build = makeSyntheticBuild([
      'syn_boots',
      'syn_core_a',
      'syn_core_b',
      'syn_flex_a',
      'syn_flex_b',
      'syn_winter_crown',
    ]);

    const result = generateThreatRules(makeSyntheticInput(), build, bundle);
    expect(result.rules.map((r) => r.id)).toEqual([
      'dup_prio_high',
      'dup_count_two',
      'dup_id_a',
      'filter_arch_hit_self_x',
    ]);
    expect(result.rules[3]?.matchedEnemyIds).toEqual(['syn_enemy_assassin']);

    const emptyResult = generateThreatRules(
      makeSyntheticInput({ enemyIds: [] }),
      build,
      bundle,
    );
    expect(emptyResult.targetPriority).toEqual([]);
    expect(emptyResult.rules.map((r) => r.id)).toEqual(['base_a', 'base_z']);
    expect(baselines.map((r) => r.id)).toEqual(['base_z', 'base_a']);
  });

  it('prefers primary lanePositions[0] enemy over lexically smaller secondary, falling back to includes(role)', () => {
    const bundle = makeSyntheticBundle({
      heroes: [
        makeSyntheticHero({
          id: 'syn_self_mm',
          archetypeId: 'mm_trinity',
          roles: ['gold'],
          lanePositions: ['gold'],
        }),
        makeSyntheticHero({
          id: 'syn_a_secondary',
          archetypeId: 'fighter_sustain',
          roles: ['exp', 'gold'],
          lanePositions: ['exp', 'gold'],
          threatTags: ['heavy_cc'],
        }),
        makeSyntheticHero({
          id: 'syn_z_primary',
          archetypeId: 'mm_crit',
          roles: ['gold', 'exp'],
          lanePositions: ['gold', 'exp'],
          threatTags: ['crit_mm'],
        }),
      ],
      rules: [
        makeSyntheticRule({
          id: 'r_lane_any',
          topicKey: 'topic_lane_any',
          precedence: 'lane_opponent',
          priority: 40,
        }),
      ],
    });
    const build = makeSyntheticBuild([
      'syn_boots',
      'syn_core_a',
      'syn_core_b',
      'syn_flex_a',
      'syn_flex_b',
      'syn_winter_crown',
    ]);

    // (i) Primary lanePositions[0] === 'gold' beats lexically smaller secondary.
    const primaryWins = generateThreatRules(
      makeSyntheticInput({
        role: 'gold',
        enemyIds: ['syn_z_primary', 'syn_a_secondary'],
      }),
      build,
      bundle,
    );
    expect(primaryWins.rules.map((r) => [r.id, r.matchedEnemyIds])).toEqual([
      ['r_lane_any', ['syn_z_primary']],
    ]);

    // (ii) Fallback selects secondary lanePositions[1] === 'gold' when no enemy has primary 'gold'.
    const fallbackToSecondary = generateThreatRules(
      makeSyntheticInput({
        role: 'gold',
        enemyIds: ['syn_a_secondary'],
      }),
      build,
      bundle,
    );
    expect(
      fallbackToSecondary.rules.map((r) => [r.id, r.matchedEnemyIds]),
    ).toEqual([['r_lane_any', ['syn_a_secondary']]]);

    // Explicit laneOpponentId still overrides inferred primary.
    const explicitWins = generateThreatRules(
      makeSyntheticInput({
        role: 'gold',
        enemyIds: ['syn_z_primary', 'syn_a_secondary'],
        laneOpponentId: 'syn_a_secondary',
      }),
      build,
      bundle,
    );
    expect(explicitWins.rules.map((r) => [r.id, r.matchedEnemyIds])).toEqual([
      ['r_lane_any', ['syn_a_secondary']],
    ]);
  });
});

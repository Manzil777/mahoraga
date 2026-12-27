import type {
  ArchetypeId,
  BuildOutput,
  DataBundle,
  EngineInput,
  HeroEntry,
  HeroId,
  ItemId,
  RuleEntry,
  RulePrecedence,
  TargetPriorityEntry,
  TargetPriorityLabel,
  ThreatRuleItem,
  ThreatRulesOutput,
  ThreatTag,
} from '@mahoraga/data/types';

const PRECEDENCE_RANK: Record<RulePrecedence, number> = {
  hero_override: 0,
  self_x_enemy: 1,
  enemy: 2,
  lane_opponent: 3,
  baseline: 4,
};

const PEEL_ARCHETYPES: ReadonlySet<ArchetypeId> = new Set([
  'tank_roam',
  'support_enchanter',
]);

const MIN_RULES_BEFORE_BACKFILL = 4;
const MAX_RULES = 5;
const MAX_TARGETS = 3;

interface BoundText {
  text: string;
  boundItemId?: ItemId;
}

interface MatchedCandidate {
  rule: RuleEntry;
  matchedEnemyIds: HeroId[];
  bound: BoundText;
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function resolveBuildBoundText(
  rule: RuleEntry,
  builtItems: ReadonlySet<ItemId>,
): BoundText | null {
  if (rule.requiresBuiltItem !== undefined) {
    if (builtItems.has(rule.requiresBuiltItem)) {
      return {
        text: rule.templateWhenBuilt,
        boundItemId: rule.requiresBuiltItem,
      };
    }
    if (rule.templateWhenAbsent !== undefined) {
      return { text: rule.templateWhenAbsent };
    }
    return null;
  }

  return { text: rule.templateWhenBuilt };
}

function getMatchedEnemyIds(
  enemies: readonly HeroEntry[],
  enemyTag: ThreatTag,
): HeroId[] {
  const matched: HeroId[] = [];
  for (const enemy of enemies) {
    if (enemy.threatTags.includes(enemyTag)) {
      matched.push(enemy.id);
    }
  }
  return matched;
}

function matchRule(
  rule: RuleEntry,
  hero: HeroEntry,
  inputHeroId: HeroId,
  customRuleIds: ReadonlySet<string>,
  enemies: readonly HeroEntry[],
  laneOpponent: HeroEntry | undefined,
): HeroId[] | null {
  if (rule.heroId !== undefined && rule.heroId !== inputHeroId) {
    return null;
  }

  switch (rule.precedence) {
    case 'hero_override': {
      if (!customRuleIds.has(rule.id) && rule.heroId !== inputHeroId) {
        return null;
      }
      if (rule.enemyTag !== undefined) {
        const matched = getMatchedEnemyIds(enemies, rule.enemyTag);
        return matched.length > 0 ? matched : null;
      }
      return [];
    }
    case 'self_x_enemy': {
      if (
        rule.heroSelfTag !== undefined &&
        !hero.selfTags.includes(rule.heroSelfTag)
      ) {
        return null;
      }
      if (
        rule.archetypeId !== undefined &&
        hero.archetypeId !== rule.archetypeId
      ) {
        return null;
      }
      if (rule.enemyTag === undefined) {
        return null;
      }
      const matched = getMatchedEnemyIds(enemies, rule.enemyTag);
      return matched.length > 0 ? matched : null;
    }
    case 'enemy': {
      if (
        rule.archetypeId !== undefined &&
        hero.archetypeId !== rule.archetypeId
      ) {
        return null;
      }
      if (rule.enemyTag === undefined) {
        return null;
      }
      const matched = getMatchedEnemyIds(enemies, rule.enemyTag);
      return matched.length > 0 ? matched : null;
    }
    case 'lane_opponent': {
      if (laneOpponent === undefined) {
        return null;
      }
      if (
        rule.archetypeId !== undefined &&
        hero.archetypeId !== rule.archetypeId
      ) {
        return null;
      }
      if (
        rule.enemyTag !== undefined &&
        !laneOpponent.threatTags.includes(rule.enemyTag)
      ) {
        return null;
      }
      return [laneOpponent.id];
    }
    case 'baseline':
      return null;
  }
}

function compareMatchedForDedup(
  a: MatchedCandidate,
  b: MatchedCandidate,
): number {
  return (
    PRECEDENCE_RANK[a.rule.precedence] - PRECEDENCE_RANK[b.rule.precedence] ||
    b.rule.priority - a.rule.priority ||
    b.matchedEnemyIds.length - a.matchedEnemyIds.length ||
    compareIds(a.rule.id, b.rule.id)
  );
}

function compareMatchedForSort(
  a: MatchedCandidate,
  b: MatchedCandidate,
): number {
  return (
    b.rule.priority - a.rule.priority ||
    b.matchedEnemyIds.length - a.matchedEnemyIds.length ||
    compareIds(a.rule.id, b.rule.id)
  );
}

function toThreatRuleItem(candidate: MatchedCandidate): ThreatRuleItem {
  return {
    id: candidate.rule.id,
    topicKey: candidate.rule.topicKey,
    precedence: candidate.rule.precedence,
    text: candidate.bound.text,
    matchedEnemyIds: candidate.matchedEnemyIds,
    ...(candidate.bound.boundItemId !== undefined
      ? { boundItemId: candidate.bound.boundItemId }
      : {}),
  };
}

function isDiveFighter(enemy: HeroEntry): boolean {
  return (
    enemy.threatTags.includes('phys_dive_burst') ||
    enemy.threatTags.includes('dash_lock')
  );
}

function getArchetypeRoleBonus(isPeel: boolean, enemy: HeroEntry): number {
  const { archetypeId } = enemy;
  if (isPeel) {
    if (archetypeId.startsWith('assassin_')) return 20;
    if (archetypeId.startsWith('fighter_')) return isDiveFighter(enemy) ? 15 : 0;
    if (archetypeId.startsWith('mm_')) return 5;
    if (archetypeId.startsWith('mage_')) return 5;
    if (archetypeId.startsWith('support_')) return 0;
    if (archetypeId.startsWith('tank_')) return -15;
    return 0;
  }

  if (archetypeId.startsWith('mm_')) return 20;
  if (archetypeId.startsWith('mage_')) return 20;
  if (archetypeId.startsWith('assassin_')) return 10;
  if (archetypeId.startsWith('support_')) return 5;
  if (archetypeId.startsWith('fighter_')) return 0;
  if (archetypeId.startsWith('tank_')) return -15;
  return 0;
}

function computeTargetPriority(
  isPeel: boolean,
  enemies: readonly HeroEntry[],
): TargetPriorityEntry[] {
  return enemies
    .map((enemy) => ({
      heroId: enemy.id,
      score:
        enemy.squishiness * 20 +
        enemy.carryThreat * 15 -
        enemy.frontlinePenalty * 25 +
        getArchetypeRoleBonus(isPeel, enemy),
      squishiness: enemy.squishiness,
    }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.squishiness - a.squishiness ||
        compareIds(a.heroId, b.heroId),
    )
    .slice(0, MAX_TARGETS);
}

export function generateThreatRules(
  input: EngineInput,
  build: BuildOutput,
  bundle: DataBundle,
): ThreatRulesOutput {
  const hero = Object.hasOwn(bundle.heroes, input.heroId)
    ? bundle.heroes[input.heroId]
    : undefined;
  if (hero === undefined) {
    throw new Error(`Unknown heroId "${input.heroId}" in bundle.heroes.`);
  }

  const override = Object.hasOwn(bundle.overrides, input.heroId)
    ? bundle.overrides[input.heroId]
    : undefined;
  const customRuleIds = new Set(override?.customRules ?? []);
  const builtItems = new Set<ItemId>(build.slots.map((slot) => slot.itemId));

  const enemyById = new Map<HeroId, HeroEntry>();
  for (const enemyId of input.enemyIds) {
    if (enemyById.has(enemyId) || !Object.hasOwn(bundle.heroes, enemyId)) {
      continue;
    }
    const enemy = bundle.heroes[enemyId];
    if (enemy !== undefined) {
      enemyById.set(enemyId, enemy);
    }
  }
  const enemies = [...enemyById.values()].sort((a, b) =>
    compareIds(a.id, b.id),
  );

  const laneOpponent =
    input.laneOpponentId !== undefined && enemyById.has(input.laneOpponentId)
      ? enemyById.get(input.laneOpponentId)
      : (enemies.find((enemy) => enemy.lanePositions[0] === input.role) ??
        enemies.find((enemy) => enemy.lanePositions.includes(input.role)));

  const bestByTopic = new Map<string, MatchedCandidate>();
  for (const rule of bundle.rules.rules) {
    const matchedEnemyIds = matchRule(
      rule,
      hero,
      input.heroId,
      customRuleIds,
      enemies,
      laneOpponent,
    );
    if (matchedEnemyIds === null) {
      continue;
    }
    const bound = resolveBuildBoundText(rule, builtItems);
    if (bound === null) {
      continue;
    }
    const candidate: MatchedCandidate = { rule, matchedEnemyIds, bound };
    const existing = bestByTopic.get(rule.topicKey);
    if (
      existing === undefined ||
      compareMatchedForDedup(candidate, existing) < 0
    ) {
      bestByTopic.set(rule.topicKey, candidate);
    }
  }

  const selected = [...bestByTopic.values()]
    .sort(compareMatchedForSort)
    .map(toThreatRuleItem);

  const usedTopics = new Set(selected.map((rule) => rule.topicKey));
  const baselinePool = Object.hasOwn(
    bundle.rules.archetypeBaselineRules,
    hero.archetypeId,
  )
    ? [...(bundle.rules.archetypeBaselineRules[hero.archetypeId] ?? [])].sort(
        (a, b) => b.priority - a.priority || compareIds(a.id, b.id),
      )
    : [];

  let baselineIndex = 0;
  while (
    selected.length < MIN_RULES_BEFORE_BACKFILL &&
    baselineIndex < baselinePool.length
  ) {
    const baselineRule = baselinePool[baselineIndex];
    baselineIndex += 1;
    if (baselineRule === undefined || usedTopics.has(baselineRule.topicKey)) {
      continue;
    }
    const bound = resolveBuildBoundText(baselineRule, builtItems);
    if (bound === null) {
      continue;
    }
    selected.push(
      toThreatRuleItem({ rule: baselineRule, matchedEnemyIds: [], bound }),
    );
    usedTopics.add(baselineRule.topicKey);
  }

  const isPeel = PEEL_ARCHETYPES.has(hero.archetypeId);
  const targetPriorityLabel: TargetPriorityLabel = isPeel
    ? 'Priority CC / Peel Targets'
    : 'Target Priority';

  return {
    rules: selected.slice(0, MAX_RULES),
    targetPriorityLabel,
    targetPriority: computeTargetPriority(isPeel, enemies),
  };
}

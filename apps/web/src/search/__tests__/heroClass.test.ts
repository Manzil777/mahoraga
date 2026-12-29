import { ARCHETYPES } from '@mahoraga/engine';
import { describe, expect, it } from 'vitest';
import type { ArchetypeId } from '@mahoraga/data/types';
import {
  HERO_CLASS_TABS,
  deriveHeroClass,
  matchesHeroClassTab,
  type HeroClass,
} from '../heroClass.ts';

const EXPECTED_CLASS_BY_ARCHETYPE: Record<ArchetypeId, HeroClass> = {
  mm_trinity: 'mm',
  mm_crit: 'mm',
  mm_caster_pen: 'mm',
  mm_magic_dps: 'mm',
  mage_burst: 'mage',
  mage_dps_burn: 'mage',
  assassin_phys_pen: 'assassin',
  assassin_magic_dive: 'assassin',
  fighter_sustain: 'fighter',
  fighter_burst: 'fighter',
  fighter_magic_bruiser: 'fighter',
  tank_roam: 'tank',
  tank_jungle: 'tank',
  support_enchanter: 'support',
};

const INVALID_ARCHETYPE_IDS = [
  '__proto__',
  '__proto___x',
  'constructor',
  'constructor_x',
  'prototype',
  'prototype_x',
  'toString',
  'toString_x',
  'valueOf',
  'valueOf_x',
  'hasOwnProperty',
  'hasOwnProperty_x',
  'tank',
  'fighter',
  'assassin',
  'mage',
  'mm',
  'support',
  'tankless_foo',
  '_tank',
  '',
];

describe('HERO_CLASS_TABS', () => {
  it('lists all 7 class tabs in canonical order', () => {
    expect(HERO_CLASS_TABS).toEqual([
      { id: 'all', label: 'All' },
      { id: 'tank', label: 'Tank' },
      { id: 'fighter', label: 'Fighter' },
      { id: 'assassin', label: 'Assassin' },
      { id: 'mage', label: 'Mage' },
      { id: 'mm', label: 'MM' },
      { id: 'support', label: 'Support' },
    ]);
  });
});

describe('deriveHeroClass', () => {
  it('maps all 14 ARCHETYPES to their expected class by prefix', () => {
    const archetypeIds = Object.keys(ARCHETYPES) as ArchetypeId[];
    expect(archetypeIds).toHaveLength(14);
    for (const id of archetypeIds) {
      expect(deriveHeroClass(id)).toBe(EXPECTED_CLASS_BY_ARCHETYPE[id]);
    }
  });

  it('returns null for prototype keys and malformed archetype strings', () => {
    for (const input of INVALID_ARCHETYPE_IDS) {
      expect(deriveHeroClass(input)).toBeNull();
    }
  });
});

describe('matchesHeroClassTab', () => {
  it('matches each of the 14 ARCHETYPES only on all and its own class tab', () => {
    const archetypeIds = Object.keys(ARCHETYPES) as ArchetypeId[];
    expect(archetypeIds).toHaveLength(14);
    for (const id of archetypeIds) {
      const expectedClass = EXPECTED_CLASS_BY_ARCHETYPE[id];
      for (const tab of HERO_CLASS_TABS) {
        expect(matchesHeroClassTab(id, tab.id)).toBe(
          tab.id === 'all' || tab.id === expectedClass,
        );
      }
    }
  });

  it('matches malformed and prototype-key strings only on the all tab', () => {
    for (const input of INVALID_ARCHETYPE_IDS) {
      for (const tab of HERO_CLASS_TABS) {
        expect(matchesHeroClassTab(input, tab.id)).toBe(tab.id === 'all');
      }
    }
  });
});

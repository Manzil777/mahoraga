import { describe, it } from 'vitest';
import type { ArchetypeId } from '@mahoraga/data/types';
import { ARCHETYPES } from '../index.ts';

const GOLDEN_SLOTS = [
  { id: 'dev-1', label: 'Dev/Regression' },
  { id: 'dev-2', label: 'Dev/Regression' },
  { id: 'holdout-1', label: 'Frozen Holdout' },
  { id: 'holdout-2', label: 'Frozen Holdout' },
] as const;

const ARCHETYPE_IDS = Object.keys(ARCHETYPES) as ArchetypeId[];

describe('golden benchmark suite (56 draft stubs, pending Slice #11)', () => {
  for (const archetypeId of ARCHETYPE_IDS) {
    describe(archetypeId, () => {
      for (const slot of GOLDEN_SLOTS) {
        it.todo(
          `${archetypeId} ${slot.id} (${slot.label} draft pending Slice #11 real patch 2.2.38 data)`,
        );
      }
    });
  }
});

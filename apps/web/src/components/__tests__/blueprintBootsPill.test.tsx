import { cleanup, render, screen } from '@testing-library/react';
import type { DataBundle } from '@mahoraga/data/types';
import { afterEach, describe, expect, it } from 'vitest';
import { BlueprintCard } from '../BlueprintCard.tsx';
import { createSyntheticWebBundle } from '../../data/fixtures/synthetic_web_bundle.ts';

function cloneBundleWithOverrides(
  overrides: DataBundle['overrides'],
): DataBundle {
  const base = createSyntheticWebBundle();
  return {
    ...base,
    overrides: { ...base.overrides, ...overrides },
  };
}

describe('BlueprintCard Slot 1 Boots fallback pill (§4.2)', () => {
  afterEach(() => {
    cleanup();
  });

  it('shows Boots pill when boot slot has no modifier and is not overridden', () => {
    const bundle = createSyntheticWebBundle();

    render(
      <BlueprintCard
        bundle={bundle}
        heroId="syn_ka_alpha"
        role="gold"
        enemyIds={[]}
        laneOpponentId={null}
        laneOpponentSource={null}
        phase="locked"
      />,
    );

    const card = screen.getByRole('region', { name: 'Blueprint Card' });
    const slot1 = card.querySelector('[data-slot-index="1"]');
    expect(slot1).not.toBeNull();
    const bootBadge = slot1!.querySelector('.slot-badge.slot-badge--boot');
    expect(bootBadge?.textContent).toBe('Boots');
    expect(slot1!.querySelector('.slot-badge--modifier')).toBeNull();
    expect(slot1!.querySelector('.slot-badge--override')).toBeNull();
  });

  it('omits Boots pill when boot slot has a modifier (e.g., Roam Conceal)', () => {
    const bundle = createSyntheticWebBundle();

    render(
      <BlueprintCard
        bundle={bundle}
        heroId="syn_tank_roam"
        role="roam"
        enemyIds={['syn_ka_beta']}
        laneOpponentId={null}
        laneOpponentSource={null}
        phase="locked"
      />,
    );

    const card = screen.getByRole('region', { name: 'Blueprint Card' });
    const slot1 = card.querySelector('[data-slot-index="1"]');
    expect(slot1).not.toBeNull();
    expect(slot1!.querySelector('.slot-badge--modifier')?.textContent).toBe('Conceal');
    expect(slot1!.querySelector('.slot-badge--boot')).toBeNull();
    expect(slot1!.textContent).not.toContain('Boots');
  });

  it('omits Boots pill when boot slot is overridden via forcedBoots', () => {
    const bundle = cloneBundleWithOverrides({
      syn_ka_alpha: {
        heroId: 'syn_ka_alpha',
        patchVerified: 'synthetic-0.0.0',
        forcedBoots: 'tough_boots',
      },
    });

    render(
      <BlueprintCard
        bundle={bundle}
        heroId="syn_ka_alpha"
        role="gold"
        enemyIds={[]}
        laneOpponentId={null}
        laneOpponentSource={null}
        phase="locked"
      />,
    );

    const card = screen.getByRole('region', { name: 'Blueprint Card' });
    const slot1 = card.querySelector('[data-slot-index="1"]');
    expect(slot1).not.toBeNull();
    expect(slot1!.querySelector('.slot-badge--override')?.textContent).toBe(
      'Forced by hero override.',
    );
    expect(slot1!.querySelector('.slot-badge--boot')).toBeNull();
    expect(slot1!.textContent).not.toContain('Boots');
  });

  it('never shows Boots pill on non-boot item slots (Slots 2-6)', () => {
    const bundle = createSyntheticWebBundle();

    render(
      <BlueprintCard
        bundle={bundle}
        heroId="syn_ka_alpha"
        role="gold"
        enemyIds={['syn_ka_beta', 'syn_ka_gamma', 'syn_ka_delta', 'syn_ka_epsilon']}
        laneOpponentId="syn_ka_beta"
        laneOpponentSource="explicit"
        phase="locked"
      />,
    );

    const card = screen.getByRole('region', { name: 'Blueprint Card' });
    for (const slotIndex of [2, 3, 4, 5, 6]) {
      const slot = card.querySelector(`[data-slot-index="${slotIndex}"]`);
      expect(slot).not.toBeNull();
      expect(slot!.querySelector('.slot-badge--boot')).toBeNull();
      expect(slot!.textContent).not.toContain('Boots');
    }
  });
});

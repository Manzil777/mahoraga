import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mutateBuild } from '@mahoraga/engine';
import { App } from '../App.tsx';
import { isSyntheticBundle, loadDataBundle } from '../data/loadDataBundle.ts';

describe('apps/web scaffold (slice 14)', () => {
  it('loads a clearly synthetic DataBundle and renders the non-dismissible warning banner', () => {
    const bundle = loadDataBundle();
    expect(isSyntheticBundle(bundle)).toBe(true);
    expect(bundle.patch).toBe('synthetic-0.0.0');
    expect(typeof window).toBe('object');

    const build = mutateBuild(
      {
        heroId: 'syn_ka_alpha',
        role: 'gold',
        enemyIds: ['syn_ka_beta', 'syn_ka_gamma'],
      },
      bundle,
    );
    expect(build.slots).toHaveLength(6);
    expect(build.guardLogs.filter((log) => log.severity === 'error')).toEqual([]);

    render(<App />);
    const banner = screen.getByRole('alert');
    expect(banner.textContent).toBe('SYNTHETIC FIXTURE DATA — NOT PATCH 2.2.38');
  });

  it('includes 5 distinct synthetic ka* collision heroes', () => {
    const bundle = loadDataBundle();
    const kaHeroes = Object.values(bundle.heroes).filter((hero) =>
      hero.name.toLowerCase().startsWith('ka'),
    );
    expect(kaHeroes).toHaveLength(5);
  });
});

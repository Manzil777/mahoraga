import { ARCHETYPES } from '@mahoraga/engine';
import { isSyntheticBundle, loadDataBundle } from './data/loadDataBundle.ts';

export function App() {
  const bundle = loadDataBundle();
  const isSynthetic = isSyntheticBundle(bundle);
  const heroCount = Object.keys(bundle.heroes).length;
  const archetypeCount = Object.keys(ARCHETYPES).length;

  return (
    <div className="app-shell">
      {isSynthetic && (
        <div className="synthetic-banner" role="alert">
          SYNTHETIC FIXTURE DATA — NOT PATCH 2.2.38
        </div>
      )}
      <main className="scaffold-main">
        <h1>Mahoraga</h1>
        <p className="scaffold-meta">
          Patch <code>{bundle.patch}</code> → {heroCount} synthetic heroes ·{' '}
          {archetypeCount} archetypes
        </p>
        <p className="scaffold-copy">
          Unofficial fan tool, not affiliated with Moonton. Game data © Moonton.
        </p>
      </main>
    </div>
  );
}

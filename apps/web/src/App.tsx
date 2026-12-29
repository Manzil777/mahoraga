import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DataBundle, HeroId } from '@mahoraga/data/types';
import { ARCHETYPES } from '@mahoraga/engine';
import { BlueprintCard } from './components/BlueprintCard.tsx';
import { Footer } from './components/Footer.tsx';
import { HeroPicker } from './components/HeroPicker.tsx';
import { RoleStrip } from './components/RoleStrip.tsx';
import { TelemetrySettings } from './components/TelemetrySettings.tsx';
import { UpdatePill } from './components/UpdatePill.tsx';
import { isSyntheticBundle, loadDataBundle } from './data/loadDataBundle.ts';
import type { StorageBacking } from './store/storage.ts';
import { useDraftStore } from './store/useDraftStore.ts';
import './styles/desktop.css';

export interface PwaUpdateProps {
  needRefresh: boolean;
  onReload: () => void;
}

export interface AppProps {
  bundle?: DataBundle;
  storage?: StorageBacking;
  now?: () => number;
  pwaUpdate?: PwaUpdateProps;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tagName = target.tagName;
  return (
    tagName === 'INPUT' ||
    tagName === 'TEXTAREA' ||
    tagName === 'SELECT' ||
    target.isContentEditable
  );
}

function formatMetaPatch(patch: string): string {
  return /^\d/.test(patch) ? `v${patch}` : patch;
}

export function App({ bundle, storage, now, pwaUpdate }: AppProps = {}) {
  const resolvedBundle = useMemo(
    () => bundle ?? loadDataBundle(),
    [bundle],
  );
  const isSynthetic = isSyntheticBundle(resolvedBundle);
  const heroCount = Object.keys(resolvedBundle.heroes).length;
  const archetypeCount = Object.keys(ARCHETYPES).length;

  const store = useDraftStore({
    bundle: resolvedBundle,
    storage,
    now,
  });

  const {
    phase,
    role,
    heroId,
    enemies,
    enemyIds,
    laneOpponentId,
    laneOpponentSource,
    activeSlot,
    canUndo,
    storageFallback,
    telemetryEnabled,
    telemetryEntries,
    setRole,
    setActiveSlot,
    selectHeroForActiveSlot,
    clearSlot,
    popPreviousSlot,
    undo,
    toggleLaneOpponent,
    lockBlueprint,
    unlockDraft,
    resetDraft,
    setTelemetryEnabled,
    exportTelemetry,
  } = store;

  const [query, setQuery] = useState('');
  const pickerInputRef = useRef<HTMLInputElement | null>(null);
  const isLocked = phase === 'locked';

  const handleSelectHero = useCallback(
    (selectedId: HeroId, options?: { autoAdvance?: boolean }): boolean => {
      const accepted = selectHeroForActiveSlot(selectedId, options);
      if (accepted) {
        setQuery('');
        pickerInputRef.current?.focus();
      }
      return accepted;
    },
    [selectHeroForActiveSlot],
  );

  const handleResetDraft = useCallback(() => {
    setQuery('');
    resetDraft();
    pickerInputRef.current?.focus();
  }, [resetDraft]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;

      if (mod && event.key === 'Enter') {
        if (phase === 'draft' && heroId !== null) {
          event.preventDefault();
          lockBlueprint();
        }
        return;
      }

      if (
        mod &&
        !event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === 'z'
      ) {
        if (phase === 'draft' && canUndo) {
          event.preventDefault();
          undo();
        }
        return;
      }

      if (mod || event.altKey || isEditableElement(event.target)) {
        return;
      }

      if (event.key === '/') {
        event.preventDefault();
        pickerInputRef.current?.focus();
        return;
      }

      if (event.key.toLowerCase() === 'l' && phase === 'draft') {
        const activeEnemyId =
          activeSlot.kind === 'enemy' ? enemies[activeSlot.index] : null;
        const targetEnemyId =
          activeEnemyId ?? laneOpponentId ?? enemyIds[0] ?? null;
        if (targetEnemyId !== null) {
          event.preventDefault();
          toggleLaneOpponent(targetEnemyId);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    activeSlot,
    canUndo,
    enemies,
    enemyIds,
    heroId,
    laneOpponentId,
    lockBlueprint,
    phase,
    toggleLaneOpponent,
    undo,
  ]);

  return (
    <div className="app-shell">
      {isSynthetic && (
        <div className="synthetic-banner" role="alert">
          SYNTHETIC FIXTURE DATA — NOT PATCH 2.2.38
        </div>
      )}

      {storageFallback && (
        <div className="storage-banner" role="status">
          Browser storage unavailable — using in-memory state for this session.
        </div>
      )}

      <header className="desktop-header">
        <div className="desktop-header__inner">
          <div className="desktop-brand">
            <h1>Mahoraga</h1>
            <p className="scaffold-meta">
              Patch <code>{formatMetaPatch(resolvedBundle.patch)}</code> ·{' '}
              {heroCount} {isSynthetic ? 'synthetic heroes' : 'heroes'} ·{' '}
              {archetypeCount} archetypes
            </p>
          </div>

          <div className="desktop-header__actions">
            {pwaUpdate !== undefined && (
              <UpdatePill
                patch={resolvedBundle.patch}
                needRefresh={pwaUpdate.needRefresh}
                onReload={pwaUpdate.onReload}
              />
            )}
            <TelemetrySettings
              telemetryEnabled={telemetryEnabled}
              telemetryEntries={telemetryEntries}
              onToggleTelemetry={setTelemetryEnabled}
              onExportTelemetry={exportTelemetry}
            />
          </div>
        </div>
      </header>

      <main className="desktop-grid">
        <div className="draft-column">
          <RoleStrip
            role={role}
            onSelectRole={setRole}
            disabled={isLocked}
          />

          <HeroPicker
            bundle={resolvedBundle}
            role={role}
            heroId={heroId}
            enemies={enemies}
            activeSlot={activeSlot}
            laneOpponentId={laneOpponentId}
            laneOpponentSource={laneOpponentSource}
            query={query}
            onQueryChange={setQuery}
            onSelectSlot={setActiveSlot}
            onSelectHero={handleSelectHero}
            onClearSlot={clearSlot}
            onPopPreviousSlot={popPreviousSlot}
            onToggleLaneOpponent={toggleLaneOpponent}
            disabled={isLocked}
            inputRef={pickerInputRef}
          />

          <div className="draft-actions">
            <div className="draft-actions__secondary">
              <button
                type="button"
                className="secondary-btn"
                disabled={isLocked || !canUndo}
                onClick={() => undo()}
              >
                Undo
              </button>
              <button
                type="button"
                className="secondary-btn"
                onClick={handleResetDraft}
              >
                Reset
              </button>
            </div>
            <button
              type="button"
              className="primary-btn"
              disabled={isLocked || heroId === null}
              onClick={() => lockBlueprint()}
            >
              Lock Blueprint
            </button>
          </div>
        </div>

        <div className="blueprint-column">
          {heroId !== null ? (
            <BlueprintCard
              bundle={resolvedBundle}
              heroId={heroId}
              role={role}
              enemyIds={enemyIds}
              laneOpponentId={laneOpponentId}
              laneOpponentSource={laneOpponentSource}
              phase={phase}
              onUnlockDraft={unlockDraft}
              onResetDraft={handleResetDraft}
            />
          ) : (
            <section
              className="blueprint-card blueprint-card--empty"
              aria-label="Blueprint placeholder"
            >
              <h2>Loading-Screen Blueprint</h2>
              <p>
                Pick Your Hero to preview the 6-slot buy order, rush trigger,
                matchup rules, and target priority.
              </p>
              <p>
                Press <kbd>/</kbd> to focus search, <kbd>1–4</kbd> to pick, and{' '}
                <kbd>Ctrl+Enter</kbd> to lock.
              </p>
            </section>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { DataBundle, HeroId } from '@mahoraga/data/types';
import { ARCHETYPES } from '@mahoraga/engine';
import { BlueprintCard } from './components/BlueprintCard.tsx';
import { Footer } from './components/Footer.tsx';
import { HeroPicker } from './components/HeroPicker.tsx';
import { HeroPoolPanel } from './components/HeroPoolPanel.tsx';
import { MatchFeedbackBanner } from './components/MatchFeedbackBanner.tsx';
import { MobileBottomSheet } from './components/MobileBottomSheet.tsx';
import { RoleStrip } from './components/RoleStrip.tsx';
import { TelemetrySettings } from './components/TelemetrySettings.tsx';
import { UpdatePill } from './components/UpdatePill.tsx';
import { isSyntheticBundle, loadDataBundle } from './data/loadDataBundle.ts';
import type { StorageBacking } from './store/storage.ts';
import { type DraftSlot, useDraftStore } from './store/useDraftStore.ts';
import './styles/desktop.css';
import './styles/mobile.css';

const MOBILE_MEDIA_QUERY = '(max-width: 767.98px)';

function subscribeMobileViewport(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const mql = window.matchMedia(MOBILE_MEDIA_QUERY);
  if (typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', onStoreChange);
    return () => {
      mql.removeEventListener('change', onStoreChange);
    };
  }
  if (typeof mql.addListener === 'function') {
    mql.addListener(onStoreChange);
    return () => {
      mql.removeListener(onStoreChange);
    };
  }
  return () => {};
}

function getMobileViewportSnapshot(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(MOBILE_MEDIA_QUERY).matches;
}

function getMobileViewportServerSnapshot(): boolean {
  return false;
}

function useIsMobileViewport(): boolean {
  return useSyncExternalStore(
    subscribeMobileViewport,
    getMobileViewportSnapshot,
    getMobileViewportServerSnapshot,
  );
}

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

const NON_TEXT_INPUT_TYPES: ReadonlySet<string> = new Set([
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'range',
  'color',
  'file',
  'image',
]);

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target instanceof HTMLInputElement) {
    return !NON_TEXT_INPUT_TYPES.has(target.type.toLowerCase());
  }
  const tagName = target.tagName;
  return (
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
    recentHeroIds,
    pendingFeedback,
    heroPool,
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
    setHeroPoolTier,
    recordMatchFeedback,
    dismissMatchFeedback,
    setTelemetryEnabled,
    exportTelemetry,
  } = store;

  const [query, setQuery] = useState('');
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const pickerInputRef = useRef<HTMLInputElement | null>(null);
  const isMobile = useIsMobileViewport();
  const [prevIsMobile, setPrevIsMobile] = useState(isMobile);
  if (prevIsMobile !== isMobile) {
    setPrevIsMobile(isMobile);
    if (!isMobile) {
      setIsSheetOpen(false);
    }
  }
  const isLocked = phase === 'locked';
  const sheetOpen = isMobile && !isLocked && isSheetOpen;

  const handleSelectSlot = useCallback(
    (slot: DraftSlot) => {
      setActiveSlot(slot);
      if (isMobile && phase === 'draft') {
        setIsSheetOpen(true);
      }
    },
    [isMobile, phase, setActiveSlot],
  );

  const handleSelectHero = useCallback(
    (selectedId: HeroId, options?: { autoAdvance?: boolean }): boolean => {
      const accepted = selectHeroForActiveSlot(selectedId, options);
      if (accepted) {
        setQuery('');
        if (!isMobile) {
          pickerInputRef.current?.focus();
        }
      }
      return accepted;
    },
    [isMobile, selectHeroForActiveSlot],
  );

  const handleResetDraft = useCallback(() => {
    setQuery('');
    setIsSheetOpen(false);
    resetDraft();
    if (!isMobile) {
      pickerInputRef.current?.focus();
    }
  }, [isMobile, resetDraft]);

  const handleLockBlueprint = useCallback(() => {
    setIsSheetOpen(false);
    lockBlueprint();
  }, [lockBlueprint]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (sheetOpen) {
        return;
      }

      const mod = event.ctrlKey || event.metaKey;

      if (mod && event.key === 'Enter') {
        if (phase === 'draft' && heroId !== null) {
          event.preventDefault();
          handleLockBlueprint();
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
        if (!isMobile) {
          event.preventDefault();
          pickerInputRef.current?.focus();
        }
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
    handleLockBlueprint,
    heroId,
    isMobile,
    laneOpponentId,
    phase,
    sheetOpen,
    toggleLaneOpponent,
    undo,
  ]);

  const pendingFeedbackHero =
    pendingFeedback !== null &&
    Object.hasOwn(resolvedBundle.heroes, pendingFeedback.heroId)
      ? resolvedBundle.heroes[pendingFeedback.heroId] ?? null
      : null;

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

      {pendingFeedback !== null && pendingFeedbackHero !== null && (
        <MatchFeedbackBanner
          heroName={pendingFeedbackHero.name}
          onRecordOutcome={recordMatchFeedback}
          onDismiss={dismissMatchFeedback}
        />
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
            <HeroPoolPanel
              heroes={resolvedBundle.heroes}
              heroPool={heroPool}
              onSetTier={setHeroPoolTier}
            />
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
            heroPool={heroPool}
            onQueryChange={setQuery}
            onSelectSlot={handleSelectSlot}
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
              onClick={handleLockBlueprint}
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

      {sheetOpen && (
        <MobileBottomSheet
          bundle={resolvedBundle}
          role={role}
          heroId={heroId}
          enemies={enemies}
          activeSlot={activeSlot}
          recentHeroIds={recentHeroIds}
          onSelectHero={handleSelectHero}
          onClose={() => setIsSheetOpen(false)}
          disabled={isLocked}
        />
      )}
    </div>
  );
}

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  decodePoolCodePure,
  type PoolDecodeErrorCode,
} from '@mahoraga/data/poolCodecPure';
import type { DataBundle, HeroId } from '@mahoraga/data/types';
import { ARCHETYPES } from '@mahoraga/engine';
import { BlueprintCard } from './components/BlueprintCard.tsx';
import { Footer } from './components/Footer.tsx';
import { HeroPicker } from './components/HeroPicker.tsx';
import { HeroPoolPanel } from './components/HeroPoolPanel.tsx';
import { MatchFeedbackBanner } from './components/MatchFeedbackBanner.tsx';
import { MobileBottomSheet } from './components/MobileBottomSheet.tsx';
import { PoolOverwriteModal } from './components/PoolOverwriteModal.tsx';
import { RoleStrip } from './components/RoleStrip.tsx';
import { TelemetrySettings } from './components/TelemetrySettings.tsx';
import { UpdatePill } from './components/UpdatePill.tsx';
import { isSyntheticBundle, loadDataBundle } from './data/loadDataBundle.ts';
import {
  arePoolTiersEqual,
  getHeroPoolEntry,
  type HeroPoolMap,
  mergeIncomingPool,
} from './store/heroPool.ts';
import {
  clearPoolHash,
  extractPoolCodeFromHash,
} from './store/poolHash.ts';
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

function isTargetInsideOpenPopover(
  target: EventTarget | null,
  popoverEl: HTMLElement | null,
): boolean {
  return (
    popoverEl !== null &&
    target instanceof Node &&
    popoverEl.contains(target)
  );
}

function formatMetaPatch(patch: string): string {
  return /^\d/.test(patch) ? `v${patch}` : patch;
}

interface PoolImportError {
  code: PoolDecodeErrorCode;
  message: string;
}

interface PendingPoolImport {
  incoming: HeroPoolMap;
  rawCode: string;
}

type PoolCodeEvaluation =
  | { kind: 'error'; code: PoolDecodeErrorCode; message: string }
  | { kind: 'noop' }
  | { kind: 'apply'; nextPool: HeroPoolMap; count: number }
  | { kind: 'confirm'; incoming: HeroPoolMap; rawCode: string };

function countPoolEntries(pool: HeroPoolMap): number {
  let count = 0;
  for (const heroId of Object.keys(pool)) {
    if (getHeroPoolEntry(pool, heroId) !== undefined) {
      count += 1;
    }
  }
  return count;
}

function evaluatePoolCode(
  rawCode: string,
  currentPool: HeroPoolMap,
  validHeroIds: ReadonlySet<HeroId>,
): PoolCodeEvaluation {
  const decoded = decodePoolCodePure(rawCode, validHeroIds);
  if (!decoded.ok) {
    return {
      kind: 'error',
      code: decoded.code,
      message: decoded.message,
    };
  }

  const incoming = decoded.payload.entries;
  if (arePoolTiersEqual(currentPool, incoming)) {
    return { kind: 'noop' };
  }

  if (countPoolEntries(currentPool) === 0) {
    return {
      kind: 'apply',
      nextPool: mergeIncomingPool(currentPool, incoming),
      count: countPoolEntries(incoming),
    };
  }

  return {
    kind: 'confirm',
    incoming,
    rawCode,
  };
}

export function App({ bundle, storage, now, pwaUpdate }: AppProps = {}) {
  const resolvedBundle = useMemo(
    () => bundle ?? loadDataBundle(),
    [bundle],
  );
  const validHeroIds = useMemo(
    () => new Set<HeroId>(Object.keys(resolvedBundle.heroes)),
    [resolvedBundle.heroes],
  );
  const isSynthetic = isSyntheticBundle(resolvedBundle);
  const heroCount = validHeroIds.size;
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
    replaceHeroPool,
    recordMatchFeedback,
    dismissMatchFeedback,
    setTelemetryEnabled,
    markExportedPng,
    exportTelemetry,
  } = store;

  const [query, setQuery] = useState('');
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [openPopover, setOpenPopover] = useState<'pool' | 'settings' | null>(
    null,
  );
  const [poolImportError, setPoolImportError] =
    useState<PoolImportError | null>(null);
  const [poolImportStatus, setPoolImportStatus] = useState<string | null>(null);
  const [pendingPoolImport, setPendingPoolImport] =
    useState<PendingPoolImport | null>(null);
  const pickerInputRef = useRef<HTMLInputElement | null>(null);
  const poolDetailsRef = useRef<HTMLDetailsElement | null>(null);
  const poolSummaryRef = useRef<HTMLElement | null>(null);
  const settingsDetailsRef = useRef<HTMLDetailsElement | null>(null);
  const settingsSummaryRef = useRef<HTMLElement | null>(null);
  const heroPoolRef = useRef<HeroPoolMap>(heroPool);
  const isMobile = useIsMobileViewport();
  const [prevIsMobile, setPrevIsMobile] = useState(isMobile);
  if (prevIsMobile !== isMobile) {
    setPrevIsMobile(isMobile);
    if (!isMobile) {
      setIsSheetOpen(false);
    }
  }
  const isLocked = phase === 'locked';
  const isPoolModalOpen = pendingPoolImport !== null;
  const sheetOpen = isMobile && !isLocked && !isPoolModalOpen && isSheetOpen;
  const isOverlayOpen = sheetOpen || isPoolModalOpen;

  useEffect(() => {
    heroPoolRef.current = heroPool;
  }, [heroPool]);

  const processPoolCode = useCallback(
    (rawCode: string, fromHash: boolean): boolean => {
      const evaluation = evaluatePoolCode(
        rawCode,
        heroPoolRef.current,
        validHeroIds,
      );

      if (evaluation.kind === 'error') {
        setPendingPoolImport(null);
        setPoolImportStatus(null);
        setPoolImportError({
          code: evaluation.code,
          message: evaluation.message,
        });
        if (fromHash) {
          clearPoolHash();
        }
        return false;
      }

      if (evaluation.kind === 'noop') {
        setPendingPoolImport(null);
        setPoolImportError(null);
        setPoolImportStatus(
          'Shared hero pool matches your current local pool — no changes made.',
        );
        if (fromHash) {
          clearPoolHash();
        }
        return true;
      }

      if (evaluation.kind === 'apply') {
        replaceHeroPool(evaluation.nextPool);
        heroPoolRef.current = evaluation.nextPool;
        setPendingPoolImport(null);
        setPoolImportError(null);
        setPoolImportStatus(
          `Applied shared hero pool (${evaluation.count} ${evaluation.count === 1 ? 'hero' : 'heroes'}).`,
        );
        if (fromHash) {
          clearPoolHash();
        }
        return true;
      }

      setPoolImportError(null);
      setPoolImportStatus(null);
      setIsSheetOpen(false);
      setPendingPoolImport({
        incoming: evaluation.incoming,
        rawCode: evaluation.rawCode,
      });
      return true;
    },
    [replaceHeroPool, validHeroIds],
  );

  const handleLoadPoolCode = useCallback(
    (rawCode: string): boolean => processPoolCode(rawCode, false),
    [processPoolCode],
  );

  const handleConfirmPoolOverwrite = useCallback(() => {
    if (pendingPoolImport === null) {
      return;
    }
    const merged = mergeIncomingPool(
      heroPoolRef.current,
      pendingPoolImport.incoming,
    );
    replaceHeroPool(merged);
    heroPoolRef.current = merged;
    setPendingPoolImport(null);
    setPoolImportError(null);
    setPoolImportStatus(
      'Replaced local hero pool (local W/L kept for retained heroes).',
    );
    clearPoolHash();
  }, [pendingPoolImport, replaceHeroPool]);

  const handleCancelPoolOverwrite = useCallback(() => {
    setPendingPoolImport(null);
    clearPoolHash();
  }, []);

  useEffect(() => {
    const consumeCurrentHash = () => {
      if (typeof window === 'undefined') {
        return;
      }
      const rawCode = extractPoolCodeFromHash(window.location.hash);
      if (rawCode !== null) {
        processPoolCode(rawCode, true);
      }
    };

    consumeCurrentHash();
    window.addEventListener('hashchange', consumeCurrentHash);
    return () => {
      window.removeEventListener('hashchange', consumeCurrentHash);
    };
  }, [processPoolCode]);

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
    if (openPopover === null || isOverlayOpen) {
      return;
    }

    const handleOutsideEvent = (event: Event) => {
      const activeDetails =
        openPopover === 'pool'
          ? poolDetailsRef.current
          : settingsDetailsRef.current;
      if (activeDetails === null) {
        return;
      }
      if (event.target instanceof Node && activeDetails.contains(event.target)) {
        return;
      }
      setOpenPopover(null);
    };

    document.addEventListener('pointerdown', handleOutsideEvent, true);
    document.addEventListener('mousedown', handleOutsideEvent, true);
    document.addEventListener('click', handleOutsideEvent, true);
    return () => {
      document.removeEventListener('pointerdown', handleOutsideEvent, true);
      document.removeEventListener('mousedown', handleOutsideEvent, true);
      document.removeEventListener('click', handleOutsideEvent, true);
    };
  }, [isOverlayOpen, openPopover]);

  useEffect(() => {
    if (openPopover === null || isOverlayOpen) {
      return;
    }

    const handlePopoverEscape = (event: KeyboardEvent) => {
      if (
        event.key !== 'Escape' ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      const summaryToFocus =
        openPopover === 'pool'
          ? poolSummaryRef.current
          : settingsSummaryRef.current;
      setOpenPopover(null);
      summaryToFocus?.focus();
    };

    window.addEventListener('keydown', handlePopoverEscape, true);
    return () => {
      window.removeEventListener('keydown', handlePopoverEscape, true);
    };
  }, [isOverlayOpen, openPopover]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (sheetOpen || isPoolModalOpen) {
        return;
      }

      const mod = event.ctrlKey || event.metaKey;
      const activePopoverEl =
        openPopover === 'pool'
          ? poolDetailsRef.current
          : openPopover === 'settings'
            ? settingsDetailsRef.current
            : null;
      const insidePopover =
        isTargetInsideOpenPopover(event.target, activePopoverEl) ||
        isTargetInsideOpenPopover(document.activeElement, activePopoverEl);

      if (insidePopover) {
        const editableTarget =
          isEditableElement(event.target) ||
          isEditableElement(document.activeElement);
        if (
          !mod &&
          !event.altKey &&
          event.key === '/' &&
          !editableTarget &&
          !isMobile
        ) {
          event.preventDefault();
          setOpenPopover(null);
          pickerInputRef.current?.focus();
        } else if (
          mod &&
          !event.shiftKey &&
          !event.altKey &&
          event.key.toLowerCase() === 'z' &&
          !editableTarget
        ) {
          // Prevent browser-level Undo from stealing focus back to #hero-search-input.
          event.preventDefault();
        }
        return;
      }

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
          setOpenPopover(null);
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
    isPoolModalOpen,
    laneOpponentId,
    openPopover,
    phase,
    sheetOpen,
    toggleLaneOpponent,
    undo,
  ]);

  const handleTogglePoolPopover = useCallback(() => {
    setOpenPopover((prev) => (prev === 'pool' ? null : 'pool'));
  }, []);

  const handleToggleSettingsPopover = useCallback(() => {
    setOpenPopover((prev) => (prev === 'settings' ? null : 'settings'));
  }, []);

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

      {poolImportError !== null && (
        <div className="pool-import-banner pool-import-banner--error" role="alert">
          <span className="pool-import-banner__text">
            Could not load hero pool ({poolImportError.code}):{' '}
            {poolImportError.message}
          </span>
          <button
            type="button"
            className="pool-import-banner__dismiss"
            aria-label="Dismiss pool import error"
            onClick={() => setPoolImportError(null)}
          >
            ×
          </button>
        </div>
      )}

      {poolImportStatus !== null && (
        <div className="pool-import-banner pool-import-banner--status" role="status">
          <span className="pool-import-banner__text">{poolImportStatus}</span>
          <button
            type="button"
            className="pool-import-banner__dismiss"
            aria-label="Dismiss pool import status"
            onClick={() => setPoolImportStatus(null)}
          >
            ×
          </button>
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
            <div className="desktop-header__popover-triggers">
              <HeroPoolPanel
                heroes={resolvedBundle.heroes}
                heroPool={heroPool}
                validHeroIds={validHeroIds}
                onSetTier={setHeroPoolTier}
                onLoadPoolCode={handleLoadPoolCode}
                open={openPopover === 'pool'}
                onToggle={handleTogglePoolPopover}
                detailsRef={poolDetailsRef}
                summaryRef={poolSummaryRef}
              />
              <TelemetrySettings
                telemetryEnabled={telemetryEnabled}
                telemetryEntries={telemetryEntries}
                onToggleTelemetry={setTelemetryEnabled}
                onExportTelemetry={exportTelemetry}
                open={openPopover === 'settings'}
                onToggle={handleToggleSettingsPopover}
                detailsRef={settingsDetailsRef}
                summaryRef={settingsSummaryRef}
              />
            </div>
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
              onExportedPng={markExportedPng}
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

      {pendingPoolImport !== null && (
        <PoolOverwriteModal
          localPool={heroPool}
          incomingPool={pendingPoolImport.incoming}
          onConfirm={handleConfirmPoolOverwrite}
          onCancel={handleCancelPoolOverwrite}
        />
      )}
    </div>
  );
}

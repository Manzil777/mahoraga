import { useMemo, useRef } from 'react';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap.ts';
import { getHeroPoolEntry, type HeroPoolMap } from '../store/heroPool.ts';

export interface PoolOverwriteModalProps {
  localPool: HeroPoolMap;
  incomingPool: HeroPoolMap;
  onConfirm: () => void;
  onCancel: () => void;
}

interface OverwriteSummary {
  incomingCount: number;
  localCount: number;
  preservedWlDeltaCount: number;
  removedCount: number;
}

function summarizeOverwrite(
  localPool: HeroPoolMap,
  incomingPool: HeroPoolMap,
): OverwriteSummary {
  const localIds = new Set<string>();
  for (const heroId of Object.keys(localPool)) {
    if (getHeroPoolEntry(localPool, heroId) !== undefined) {
      localIds.add(heroId);
    }
  }

  let incomingCount = 0;
  let preservedWlDeltaCount = 0;
  const incomingIds = new Set<string>();

  for (const heroId of Object.keys(incomingPool)) {
    const incomingEntry = getHeroPoolEntry(incomingPool, heroId);
    if (incomingEntry === undefined) {
      continue;
    }
    incomingIds.add(heroId);
    incomingCount += 1;

    const localEntry = getHeroPoolEntry(localPool, heroId);
    const hasIncomingWl =
      incomingEntry.wlDelta !== undefined &&
      Number.isFinite(incomingEntry.wlDelta);
    const hasLocalWl =
      localEntry?.wlDelta !== undefined && Number.isFinite(localEntry.wlDelta);
    if (!hasIncomingWl && hasLocalWl) {
      preservedWlDeltaCount += 1;
    }
  }

  let removedCount = 0;
  for (const heroId of localIds) {
    if (!incomingIds.has(heroId)) {
      removedCount += 1;
    }
  }

  return {
    incomingCount,
    localCount: localIds.size,
    preservedWlDeltaCount,
    removedCount,
  };
}

export function PoolOverwriteModal({
  localPool,
  incomingPool,
  onConfirm,
  onCancel,
}: PoolOverwriteModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useModalFocusTrap({
    containerRef,
    active: true,
    initialFocus: 'first',
    onEscape: onCancel,
  });

  const summary = useMemo(
    () => summarizeOverwrite(localPool, incomingPool),
    [localPool, incomingPool],
  );

  return (
    <div
      className="pool-modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onCancel();
        }
      }}
    >
      <div
        ref={containerRef}
        className="pool-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pool-overwrite-title"
        aria-describedby="pool-overwrite-desc"
        tabIndex={-1}
      >
        <h2 id="pool-overwrite-title" className="pool-modal__title">
          Replace Local Hero Pool?
        </h2>
        <p id="pool-overwrite-desc" className="pool-modal__desc">
          The incoming pool differs from your saved hero pool. Overwriting
          replaces hero membership and tiers while keeping local W/L adjustments
          for retained heroes when the incoming entry omits W/L.
        </p>

        <dl className="pool-modal__stats">
          <div className="pool-modal__stat">
            <dt>Incoming</dt>
            <dd>{summary.incomingCount}</dd>
          </div>
          <div className="pool-modal__stat">
            <dt>Current</dt>
            <dd>{summary.localCount}</dd>
          </div>
          <div className="pool-modal__stat">
            <dt>W/L Kept</dt>
            <dd>{summary.preservedWlDeltaCount}</dd>
          </div>
          <div className="pool-modal__stat">
            <dt>Removed</dt>
            <dd>{summary.removedCount}</dd>
          </div>
        </dl>

        <div className="pool-modal__actions">
          <button
            type="button"
            className="secondary-btn pool-modal__btn"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className="primary-btn pool-modal__btn"
            onClick={onConfirm}
          >
            Overwrite
          </button>
        </div>
      </div>
    </div>
  );
}

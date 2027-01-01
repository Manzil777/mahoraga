import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import type {
  DataBundle,
  EmblemTalent,
  EngineInput,
  HeroId,
  Role,
} from '@mahoraga/data/types';
import { generateThreatRules, mutateBuild } from '@mahoraga/engine';
import { isSyntheticBundle } from '../data/loadDataBundle.ts';
import {
  renderArchetypeBadgeSvg,
  renderDamageClassBadgeSvg,
  renderHeroBadgeSvg,
} from '../graphics/svgBadges.ts';
import type {
  DraftPhase,
  LaneOpponentSource,
} from '../store/useDraftStore.ts';

export interface BlueprintCardProps {
  bundle: DataBundle;
  heroId: HeroId;
  role: Role;
  enemyIds: readonly HeroId[];
  laneOpponentId: HeroId | null;
  laneOpponentSource: LaneOpponentSource;
  phase: DraftPhase;
  onUnlockDraft?: () => void;
  onResetDraft?: () => void;
  onExportedPng?: () => boolean | void;
}

type ExportState =
  | { kind: 'idle'; forKey: string }
  | { kind: 'preparing'; forKey: string }
  | {
      kind: 'ready';
      forKey: string;
      file: File;
      fileName: string;
      previewUrl: string | null;
      createDataUrl: () => string;
      title: string;
    }
  | {
      kind: 'fallback';
      forKey: string;
      file: File | null;
      blob: Blob;
      fileName: string;
      previewSrc: string;
      message: string;
    }
  | { kind: 'saved'; forKey: string; message: string }
  | { kind: 'error'; forKey: string; message: string };

function supportsFileShare(file: File): boolean {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function'
  ) {
    return false;
  }
  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

function getErrorName(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'name' in error) {
    return String((error as { name?: unknown }).name);
  }
  return '';
}

function getOwn<T>(record: Record<string, T>, key: string | undefined): T | undefined {
  if (key === undefined || !Object.hasOwn(record, key)) {
    return undefined;
  }
  return record[key];
}

function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function formatPatchBadge(patch: string): string {
  return /^\d/.test(patch) ? `v${patch}` : patch;
}

function formatToken(raw: string): string {
  return raw
    .split('_')
    .filter((part) => part.length > 0)
    .map((part) => `${part[0]?.toUpperCase() ?? ''}${part.slice(1)}`)
    .join(' ');
}

function findTalentName(
  talents: readonly EmblemTalent[] | undefined,
  talentId: string,
): string {
  const match = talents?.find((talent) => talent.id === talentId);
  return match ? match.name : talentId;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && /[A-Za-z0-9]/.test(ch);
}

function tokenizeBoldTerms(
  text: string,
  terms: readonly string[],
  keyPrefix: string,
): ReactNode[] {
  if (terms.length === 0 || text.length === 0) {
    return [text];
  }

  const pattern = new RegExp(terms.map(escapeRegExp).join('|'), 'gi');
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let tokenIndex = 0;

  let match = pattern.exec(text);
  while (match !== null) {
    const start = match.index;
    const matched = match[0];
    const end = start + matched.length;
    const prev = start > 0 ? text[start - 1] : undefined;
    const next = end < text.length ? text[end] : undefined;

    if (!isWordChar(prev) && !isWordChar(next)) {
      if (start > cursor) {
        nodes.push(text.slice(cursor, start));
      }
      nodes.push(
        <strong key={`${keyPrefix}-b-${tokenIndex}`} className="rule-keyword">
          {matched}
        </strong>,
      );
      tokenIndex += 1;
      cursor = end;
    } else {
      pattern.lastIndex = start + 1;
    }

    match = pattern.exec(text);
  }

  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }

  return nodes.length > 0 ? nodes : [text];
}

export function BlueprintCard({
  bundle,
  heroId,
  role,
  enemyIds,
  laneOpponentId,
  laneOpponentSource,
  phase,
  onUnlockDraft,
  onResetDraft,
  onExportedPng,
}: BlueprintCardProps) {
  const hero = getOwn(bundle.heroes, heroId);
  const isSynthetic = isSyntheticBundle(bundle);
  const blueprintKey = `${phase}|${heroId}|${role}|${enemyIds.join(',')}|${laneOpponentId ?? ''}`;

  const [exportState, setExportState] = useState<ExportState>({
    kind: 'idle',
    forKey: blueprintKey,
  });
  const activeUrlRef = useRef<string | null>(null);
  const downloadTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );
  const generationRef = useRef(0);

  const revokeUrlNow = (url: string | null) => {
    if (url === null) {
      return;
    }
    const timer = downloadTimersRef.current.get(url);
    if (timer !== undefined) {
      clearTimeout(timer);
      downloadTimersRef.current.delete(url);
    }
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(url);
    }
  };

  const revokeActiveUrl = () => {
    const currentUrl = activeUrlRef.current;
    activeUrlRef.current = null;
    revokeUrlNow(currentUrl);
  };

  useEffect(() => {
    const timers = downloadTimersRef.current;
    return () => {
      generationRef.current += 1;
      const currentUrl = activeUrlRef.current;
      activeUrlRef.current = null;
      if (
        currentUrl !== null &&
        typeof URL !== 'undefined' &&
        typeof URL.revokeObjectURL === 'function'
      ) {
        URL.revokeObjectURL(currentUrl);
      }
      for (const [url, timer] of timers.entries()) {
        clearTimeout(timer);
        if (
          typeof URL !== 'undefined' &&
          typeof URL.revokeObjectURL === 'function'
        ) {
          URL.revokeObjectURL(url);
        }
      }
      timers.clear();
    };
  }, [blueprintKey]);

  const activeExportState: ExportState =
    exportState.forKey === blueprintKey
      ? exportState
      : { kind: 'idle', forKey: blueprintKey };

  const triggerBlobDownload = (blob: Blob, fileName: string): boolean => {
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      return false;
    }
    let url: string;
    try {
      url = URL.createObjectURL(blob);
    } catch {
      return false;
    }
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    try {
      link.click();
    } finally {
      link.remove();
    }
    const timer = setTimeout(() => {
      downloadTimersRef.current.delete(url);
      if (typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(url);
      }
    }, 1000);
    downloadTimersRef.current.set(url, timer);
    return true;
  };

  const computed = useMemo(() => {
    if (!hero) {
      return null;
    }
    const input: EngineInput = {
      heroId: hero.id,
      role,
      enemyIds: [...enemyIds],
      ...(laneOpponentId !== null ? { laneOpponentId } : {}),
    };
    const build = mutateBuild(input, bundle);
    const threatRules = generateThreatRules(input, build, bundle);
    return { build, threatRules };
  }, [bundle, enemyIds, hero, laneOpponentId, role]);

  const highlightTerms = useMemo(() => {
    const unique = new Set<string>();
    for (const entry of Object.values(bundle.heroes)) {
      if (entry.name.trim().length >= 2) {
        unique.add(entry.name.trim());
      }
    }
    for (const item of Object.values(bundle.items)) {
      if (item.name.trim().length >= 2) {
        unique.add(item.name.trim());
      }
    }
    return [...unique].sort((a, b) => b.length - a.length);
  }, [bundle.heroes, bundle.items]);

  if (!hero || !computed) {
    return (
      <section className="blueprint-card blueprint-card--empty">
        <p>Select a valid hero to generate a blueprint.</p>
      </section>
    );
  }

  const { build, threatRules } = computed;
  const heroBadgeSrc = svgToDataUri(
    renderHeroBadgeSvg({
      id: hero.id,
      name: hero.name,
      iconSlug: hero.iconSlug,
      archetypeId: hero.archetypeId,
      damageClass: hero.damageClass,
      role,
      size: 56,
    }),
  );
  const archetypeBadgeSrc = svgToDataUri(
    renderArchetypeBadgeSvg(hero.archetypeId, 24),
  );
  const damageBadgeSrc = svgToDataUri(
    renderDamageClassBadgeSvg(hero.damageClass, 20),
  );

  const spell = getOwn(bundle.spells, build.spell);
  const swapSpell =
    build.spellSwapHint !== null
      ? getOwn(bundle.spells, build.spellSwapHint.spellId)
      : undefined;
  const emblem = getOwn(bundle.emblems, build.emblem.emblemId);

  const laneOpponentHero =
    laneOpponentId !== null ? getOwn(bundle.heroes, laneOpponentId) : undefined;

  const rushComponent =
    build.rushTrigger !== null
      ? getOwn(bundle.items, build.rushTrigger.componentId)
      : undefined;
  const rushTarget =
    build.rushTrigger?.targetItemId !== undefined
      ? getOwn(bundle.items, build.rushTrigger.targetItemId)
      : undefined;
  const lateSwapItem =
    build.lateGameSwap !== null
      ? getOwn(bundle.items, build.lateGameSwap.itemId)
      : undefined;

  const errorCount = build.guardLogs.filter(
    (log) => log.severity === 'error',
  ).length;
  const warnCount = build.guardLogs.filter(
    (log) => log.severity === 'warn',
  ).length;
  const waivedCount = build.guardLogs.filter(
    (log) => log.severity === 'waived',
  ).length;

  const handlePreparePng = async () => {
    const runId = generationRef.current + 1;
    generationRef.current = runId;
    const forKey = blueprintKey;
    revokeActiveUrl();
    setExportState({ kind: 'preparing', forKey });

    try {
      const { renderBlueprintPng } = await import('../export/renderPng.ts');
      const rendered = await renderBlueprintPng({
        bundle,
        heroId: hero.id,
        role,
        enemyIds,
        laneOpponentId,
        laneOpponentSource,
        isSynthetic,
        build,
        threatRules,
      });

      if (generationRef.current !== runId) {
        return;
      }

      const file =
        typeof File === 'function'
          ? new File([rendered.blob], rendered.fileName, { type: 'image/png' })
          : null;

      if (file !== null && supportsFileShare(file)) {
        let previewUrl: string | null = null;
        if (
          typeof URL !== 'undefined' &&
          typeof URL.createObjectURL === 'function'
        ) {
          try {
            previewUrl = URL.createObjectURL(rendered.blob);
            activeUrlRef.current = previewUrl;
          } catch {
            previewUrl = null;
          }
        }
        setExportState({
          kind: 'ready',
          forKey,
          file,
          fileName: rendered.fileName,
          previewUrl,
          createDataUrl: rendered.createDataUrl,
          title: `${hero.name} — Mahoraga Blueprint`,
        });
        return;
      }

      if (triggerBlobDownload(rendered.blob, rendered.fileName)) {
        onExportedPng?.();
        setExportState({
          kind: 'saved',
          forKey,
          message: `Saved ${rendered.fileName}.`,
        });
        return;
      }

      const previewSrc = rendered.createDataUrl();
      setExportState({
        kind: 'fallback',
        forKey,
        file,
        blob: rendered.blob,
        fileName: rendered.fileName,
        previewSrc,
        message: 'Long-press the image to save to Photos',
      });
    } catch (error) {
      if (generationRef.current !== runId) {
        return;
      }
      setExportState({
        kind: 'error',
        forKey,
        message:
          error instanceof Error
            ? error.message
            : 'Could not render 9:16 PNG share card.',
      });
    }
  };

  const handleSharePrepared = () => {
    if (activeExportState.kind !== 'ready') {
      return;
    }
    const runId = generationRef.current;
    const { forKey, file, fileName, previewUrl, createDataUrl, title } =
      activeExportState;

    const sharePromise = navigator.share({
      files: [file],
      title,
    });

    void sharePromise.then(
      () => {
        if (generationRef.current !== runId) {
          return;
        }
        onExportedPng?.();
        revokeActiveUrl();
        setExportState({
          kind: 'saved',
          forKey,
          message: `Shared ${fileName}.`,
        });
      },
      (error: unknown) => {
        if (generationRef.current !== runId) {
          return;
        }
        if (getErrorName(error) === 'AbortError') {
          return;
        }

        let previewSrc: string | null;
        try {
          previewSrc = createDataUrl();
        } catch {
          previewSrc = previewUrl;
        }
        if (previewSrc === null) {
          revokeActiveUrl();
          setExportState({
            kind: 'error',
            forKey,
            message: 'Share was unavailable and PNG preview could not be generated.',
          });
          return;
        }
        if (previewSrc.startsWith('data:')) {
          revokeActiveUrl();
        }
        setExportState({
          kind: 'fallback',
          forKey,
          file,
          blob: file,
          fileName,
          previewSrc,
          message: 'Long-press the image to save to Photos',
        });
      },
    );
  };

  const handleDownloadPrepared = () => {
    if (
      activeExportState.kind !== 'ready' &&
      activeExportState.kind !== 'fallback'
    ) {
      return;
    }
    const blob =
      activeExportState.kind === 'ready'
        ? activeExportState.file
        : activeExportState.blob;
    const { forKey, fileName } = activeExportState;
    if (triggerBlobDownload(blob, fileName)) {
      onExportedPng?.();
      revokeActiveUrl();
      setExportState({
        kind: 'saved',
        forKey,
        message: `Saved ${fileName}.`,
      });
    } else {
      setExportState({
        kind: 'error',
        forKey,
        message: 'Browser download is unavailable; long-press the preview image to save.',
      });
    }
  };

  return (
    <section
      className={
        phase === 'locked'
          ? 'blueprint-card blueprint-card--locked'
          : 'blueprint-card'
      }
      data-phase={phase}
      aria-label="Blueprint Card"
    >
      <header className="blueprint-header">
        <div className="blueprint-header__identity">
          <img
            src={heroBadgeSrc}
            alt={`${hero.name} badge`}
            width={56}
            height={56}
            className="blueprint-hero-badge"
          />
          <div>
            <div className="blueprint-title-row">
              <h2 className="blueprint-title">{hero.name}</h2>
              <span
                className={
                  phase === 'locked'
                    ? 'status-pill status-pill--locked'
                    : 'status-pill status-pill--live'
                }
              >
                {phase === 'locked' ? 'Locked Blueprint' : 'Live Preview'}
              </span>
            </div>
            <div className="blueprint-meta-row">
              <span className="archetype-tag">
                <img
                  src={archetypeBadgeSrc}
                  alt=""
                  aria-hidden="true"
                  width={18}
                  height={18}
                />
                <span>{hero.archetypeId}</span>
              </span>
              <span className="damage-tag">
                <img
                  src={damageBadgeSrc}
                  alt=""
                  aria-hidden="true"
                  width={16}
                  height={16}
                />
                <span>{formatToken(hero.damageClass)}</span>
              </span>
              <span className="patch-badge">{formatPatchBadge(build.patch)}</span>
              {laneOpponentHero && laneOpponentSource !== null && (
                <span className="lane-summary-pill">
                  Lane: {laneOpponentHero.name} ({laneOpponentSource})
                </span>
              )}
            </div>
          </div>
        </div>

        {phase === 'locked' && (
          <div className="blueprint-header__actions">
            <button
              type="button"
              className="primary-btn png-export-btn"
              disabled={activeExportState.kind === 'preparing'}
              onClick={() => {
                void handlePreparePng();
              }}
            >
              {activeExportState.kind === 'preparing'
                ? 'Preparing PNG…'
                : 'Save 9:16 PNG'}
            </button>
            {activeExportState.kind === 'ready' && (
              <>
                <button
                  type="button"
                  className="primary-btn png-export-btn"
                  onClick={handleSharePrepared}
                >
                  Share
                </button>
                <button
                  type="button"
                  className="secondary-btn png-export-btn"
                  onClick={handleDownloadPrepared}
                >
                  Download PNG
                </button>
              </>
            )}
            {onUnlockDraft && (
              <button
                type="button"
                className="secondary-btn"
                onClick={onUnlockDraft}
              >
                Edit Draft
              </button>
            )}
            {onResetDraft && (
              <button
                type="button"
                className="secondary-btn"
                onClick={onResetDraft}
              >
                New Draft
              </button>
            )}
          </div>
        )}
      </header>

      {phase === 'locked' && activeExportState.kind === 'saved' && (
        <p className="png-export-status" role="status">
          {activeExportState.message}
        </p>
      )}

      {phase === 'locked' && activeExportState.kind === 'error' && (
        <p className="png-export-status png-export-status--error" role="alert">
          {activeExportState.message}
        </p>
      )}

      {phase === 'locked' && activeExportState.kind === 'fallback' && (
        <div className="png-export-preview">
          <img
            src={activeExportState.previewSrc}
            alt={`${hero.name} 9:16 blueprint PNG`}
            className="png-export-preview__img"
          />
          <p className="png-export-preview__caption">
            {activeExportState.message}
          </p>
          <div className="png-export-preview__actions">
            <button
              type="button"
              className="secondary-btn png-export-btn"
              onClick={handleDownloadPrepared}
            >
              Download PNG
            </button>
          </div>
        </div>
      )}

      <div className="blueprint-section">
        <h3 className="blueprint-section__title">6-Slot Buy Order</h3>
        <ol className="buy-order-strip" aria-label="6-slot buy order">
          {build.slots.map((slot) => {
            const item = getOwn(bundle.items, slot.itemId);
            const itemName = item?.name ?? slot.itemId;
            return (
              <li
                key={slot.slotIndex}
                className={
                  slot.kind === 'boot'
                    ? 'slot-card slot-card--boot'
                    : slot.origin === 'core'
                      ? 'slot-card slot-card--core'
                      : 'slot-card slot-card--flex'
                }
                data-slot-index={slot.slotIndex}
              >
                <div className="slot-card__top">
                  <span className="slot-card__index">Slot {slot.slotIndex}</span>
                  {slot.kind === 'item' && slot.tier && (
                    <span className={`tier-badge tier-badge--${slot.tier}`}>
                      {slot.tier}
                    </span>
                  )}
                </div>
                <div className="slot-card__name">{itemName}</div>
                <div className="slot-card__badges">
                  {slot.kind === 'boot' ? (
                    <>
                      {slot.modifier !== null && (
                        <span className="slot-badge slot-badge--modifier">
                          {formatToken(slot.modifier.id)}
                        </span>
                      )}
                      {slot.overridden && (
                        <span className="slot-badge slot-badge--override">
                          {slot.reason ?? 'Override'}
                        </span>
                      )}
                      {slot.modifier === null && !slot.overridden && (
                        <span className="slot-badge slot-badge--boot">Boots</span>
                      )}
                    </>
                  ) : slot.origin === 'core' ? (
                    <span className="slot-badge slot-badge--core">Core</span>
                  ) : (
                    <>
                      <span className="slot-badge slot-badge--origin">
                        {formatToken(slot.origin)}
                      </span>
                      {slot.reason && (
                        <span className="slot-badge slot-badge--reason">
                          {slot.reason}
                        </span>
                      )}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ol>

        {(build.rushTrigger !== null || build.lateGameSwap !== null) && (
          <div className="blueprint-pills">
            {build.rushTrigger !== null && (
              <div
                className="blueprint-pill rush-trigger-pill"
                data-testid="rush-trigger-pill"
              >
                <span className="blueprint-pill__label">Rush</span>
                <span>
                  {rushComponent?.name ?? build.rushTrigger.componentId}
                  {rushComponent !== undefined ? ` (${rushComponent.cost}g)` : ''}{' '}
                  after Slot {build.rushTrigger.afterSlot}
                  {build.rushTrigger.kind === 'build_path_rush' &&
                  build.rushTrigger.targetSlot !== undefined
                    ? ` → Slot ${build.rushTrigger.targetSlot} ${rushTarget?.name ?? build.rushTrigger.targetItemId ?? ''}`
                    : build.rushTrigger.sellAtSlot !== undefined
                      ? ` — hold until Slot ${build.rushTrigger.sellAtSlot}, sell`
                      : ''}
                  {' · '}
                  {build.rushTrigger.reason}
                </span>
              </div>
            )}

            {build.lateGameSwap !== null && (
              <div
                className="blueprint-pill late-swap-pill"
                data-testid="late-game-swap-pill"
              >
                <span className="blueprint-pill__label">Late-Game Swap</span>
                <span>
                  Replace Slot 1 with{' '}
                  {lateSwapItem?.name ?? build.lateGameSwap.itemId} ·{' '}
                  {build.lateGameSwap.reason}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="blueprint-section">
        <h3 className="blueprint-section__title">Setup</h3>
        <div className="setup-strip">
          <div className="setup-cell">
            <span className="setup-cell__label">Battle Spell</span>
            <span className="setup-cell__value">
              {spell?.name ?? build.spell}
              {spell !== undefined ? ` (${spell.cooldownSec}s)` : ''}
            </span>
            {build.spellSwapHint !== null && (
              <span className="spell-swap-pill" data-testid="spell-swap-pill">
                Swap: {swapSpell?.name ?? build.spellSwapHint.spellId} —{' '}
                {build.spellSwapHint.reason}
              </span>
            )}
          </div>

          <div className="setup-cell">
            <span className="setup-cell__label">Emblem & Talents</span>
            <span className="setup-cell__value">
              {emblem?.name ?? build.emblem.emblemId}
            </span>
            <span className="setup-cell__sub">
              T1: {findTalentName(emblem?.tier1, build.emblem.tier1)} · T2:{' '}
              {findTalentName(emblem?.tier2, build.emblem.tier2)} · T3:{' '}
              {findTalentName(emblem?.tier3, build.emblem.tier3)}
            </span>
          </div>

          <div className="setup-cell">
            <span className="setup-cell__label">Skills</span>
            <span className="setup-cell__value">
              Level 1: {hero.level1Skill}
            </span>
            <span className="setup-cell__sub">
              Max: {hero.maxOrder.join(' → ')}
            </span>
          </div>
        </div>
      </div>

      <div className="blueprint-section">
        <h3 className="blueprint-section__title">Hard Matchup Rules</h3>
        <ul className="matchup-rules" aria-label="Hard matchup rules">
          {threatRules.rules.map((rule) => (
            <li key={rule.id} className="matchup-rules__item">
              {tokenizeBoldTerms(rule.text, highlightTerms, rule.id)}
            </li>
          ))}
        </ul>
      </div>

      <div className="blueprint-section">
        <h3 className="blueprint-section__title">
          {threatRules.targetPriorityLabel}
        </h3>
        {threatRules.targetPriority.length === 0 ? (
          <p className="priority-empty">
            Select enemy heroes to compute priority targets.
          </p>
        ) : (
          <p className="priority-strip" aria-label={threatRules.targetPriorityLabel}>
            {threatRules.targetPriority
              .map(
                (entry, index) =>
                  `${index + 1}. ${getOwn(bundle.heroes, entry.heroId)?.name ?? entry.heroId}`,
              )
              .join(' → ')}
          </p>
        )}
      </div>

      {build.guardLogs.length > 0 && (
        <div
          className="blueprint-section guard-status"
          aria-label="Guard status"
        >
          <div className="guard-status__header">
            <h3 className="blueprint-section__title">Guard Notes</h3>
            <span className="guard-status__counts">
              {[
                errorCount > 0 ? `${errorCount} error` : null,
                warnCount > 0 ? `${warnCount} warn` : null,
                waivedCount > 0 ? `${waivedCount} waived` : null,
              ]
                .filter((part): part is string => part !== null)
                .join(' · ')}
            </span>
          </div>
          <ul className="guard-status__list">
            {build.guardLogs.map((log, index) => (
              <li
                key={`${log.guardId}-${log.itemId}-${index}`}
                className={`guard-log guard-log--${log.severity}`}
              >
                <span className="guard-log__tag">{log.severity}</span>{' '}
                <code>{log.guardId}</code>: {log.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

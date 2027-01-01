import { type FormEvent, useState } from 'react';
import type { HeroId } from '@mahoraga/data/types';
import type { HeroPoolMap } from '../store/heroPool.ts';
import {
  buildPoolShareUrl,
  extractPoolCodeFromInput,
} from '../store/poolHash.ts';

export interface PoolShareControlsProps {
  heroPool: HeroPoolMap;
  validHeroIds: ReadonlySet<HeroId>;
  onLoadPoolCode: (rawCode: string) => boolean;
}

export function PoolShareControls({
  heroPool,
  validHeroIds,
  onLoadPoolCode,
}: PoolShareControlsProps) {
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState('');

  const handleCopyShareLink = async () => {
    let url: string;
    try {
      url = buildPoolShareUrl(heroPool, validHeroIds);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to encode hero pool.';
      setFallbackUrl(null);
      setShareStatus(message);
      return;
    }

    const clipboard =
      typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
    if (clipboard && typeof clipboard.writeText === 'function') {
      try {
        await clipboard.writeText(url);
        setFallbackUrl(null);
        setShareStatus('Share link copied (W/L omitted).');
        return;
      } catch {
        // Fall through to read-only fallback input when clipboard write fails.
      }
    }

    setFallbackUrl(url);
    setShareStatus('Clipboard unavailable — copy this link manually (W/L omitted).');
  };

  const handleSubmitCode = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const extracted = extractPoolCodeFromInput(codeInput);
    const accepted = onLoadPoolCode(extracted);
    if (accepted) {
      setCodeInput('');
    }
  };

  return (
    <div className="pool-share">
      <div className="pool-share__actions">
        <button
          type="button"
          className="secondary-btn pool-share__copy-btn"
          onClick={() => {
            void handleCopyShareLink();
          }}
        >
          Copy Share Link
        </button>
      </div>

      {shareStatus !== null && (
        <p className="pool-share__status" role="status">
          {shareStatus}
        </p>
      )}

      {fallbackUrl !== null && (
        <input
          type="text"
          readOnly
          className="pool-share__input pool-share__fallback-input"
          aria-label="Pool share link"
          value={fallbackUrl}
          onFocus={(event) => {
            event.currentTarget.select();
          }}
        />
      )}

      <form className="pool-share__load" onSubmit={handleSubmitCode}>
        <label htmlFor="pool-code-input" className="pool-share__label">
          Load pool code
        </label>
        <div className="pool-share__load-row">
          <input
            id="pool-code-input"
            type="text"
            className="pool-share__input"
            value={codeInput}
            placeholder="Paste pool code or share link"
            onChange={(event) => setCodeInput(event.target.value)}
          />
          <button type="submit" className="secondary-btn pool-share__apply-btn">
            Apply
          </button>
        </div>
      </form>
    </div>
  );
}

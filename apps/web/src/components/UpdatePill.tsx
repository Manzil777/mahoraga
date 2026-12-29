export interface UpdatePillProps {
  patch: string;
  needRefresh: boolean;
  onReload: () => void;
}

function formatPatchLabel(patch: string): string {
  return /^\d/.test(patch) ? `v${patch}` : patch;
}

export function UpdatePill({ patch, needRefresh, onReload }: UpdatePillProps) {
  if (!needRefresh) {
    return null;
  }

  return (
    <div className="update-pill" role="status" aria-live="polite">
      <span className="update-pill__text">
        Patch {formatPatchLabel(patch)} ready —{' '}
      </span>
      <button type="button" className="update-pill__btn" onClick={onReload}>
        Reload
      </button>
    </div>
  );
}

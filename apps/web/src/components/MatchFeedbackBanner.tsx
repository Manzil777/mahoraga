import type { MatchOutcome } from '../store/useDraftStore.ts';

export interface MatchFeedbackBannerProps {
  heroName: string;
  onRecordOutcome: (outcome: MatchOutcome) => void;
  onDismiss: () => void;
}

export function MatchFeedbackBanner({
  heroName,
  onRecordOutcome,
  onDismiss,
}: MatchFeedbackBannerProps) {
  return (
    <div
      className="match-feedback-banner"
      role="region"
      aria-label="Last match feedback"
    >
      <span className="match-feedback-banner__text">
        Last match ({heroName}):
      </span>
      <div className="match-feedback-banner__actions">
        <button
          type="button"
          className="match-feedback-btn match-feedback-btn--win"
          onClick={() => onRecordOutcome('win')}
        >
          Win
        </button>
        <button
          type="button"
          className="match-feedback-btn match-feedback-btn--loss"
          onClick={() => onRecordOutcome('loss')}
        >
          Loss
        </button>
        <button
          type="button"
          className="match-feedback-btn match-feedback-btn--dismiss"
          aria-label="Dismiss last match feedback"
          onClick={onDismiss}
        >
          ×
        </button>
      </div>
    </div>
  );
}

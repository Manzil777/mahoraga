import { type MouseEvent, type RefObject, useMemo, useState } from 'react';
import {
  computeTelemetrySummary,
  type TelemetryEntry,
} from '../store/telemetry.ts';

export interface TelemetrySettingsProps {
  telemetryEnabled: boolean;
  telemetryEntries: readonly TelemetryEntry[];
  onToggleTelemetry: (enabled: boolean) => void;
  onExportTelemetry: () => string;
  open?: boolean;
  onToggle?: () => void;
  detailsRef?: RefObject<HTMLDetailsElement | null>;
  summaryRef?: RefObject<HTMLElement | null>;
}

export function TelemetrySettings({
  telemetryEnabled,
  telemetryEntries,
  onToggleTelemetry,
  onExportTelemetry,
  open,
  onToggle,
  detailsRef,
  summaryRef,
}: TelemetrySettingsProps) {
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = open !== undefined;
  const isOpen = isControlled ? open : internalOpen;

  const handleSummaryClick = (event: MouseEvent<HTMLElement>) => {
    event.preventDefault();
    if (isControlled) {
      onToggle?.();
    } else {
      setInternalOpen((prev) => !prev);
    }
  };

  const summary = useMemo(
    () => computeTelemetrySummary(telemetryEntries),
    [telemetryEntries],
  );

  const handleExport = () => {
    const json = onExportTelemetry();
    if (
      typeof Blob === 'undefined' ||
      typeof URL === 'undefined' ||
      typeof URL.createObjectURL !== 'function'
    ) {
      setExportStatus('Local download unavailable in this environment.');
      return;
    }

    const blob = new Blob([json], { type: 'application/json' });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = 'mahoraga-playtest-telemetry.json';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    if (typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(objectUrl);
    }
    setExportStatus(`Exported ${summary.totalLocks} lock record(s) locally.`);
  };

  return (
    <details ref={detailsRef} className="settings-disclosure" open={isOpen}>
      <summary
        ref={summaryRef}
        className="settings-disclosure__summary"
        onClick={handleSummaryClick}
      >
        Settings
      </summary>
      <div className="settings-panel">
        <div className="settings-panel__header">
          <h2 className="settings-panel__title">Local Playtest Telemetry</h2>
          <p className="settings-panel__hint">
            Stored locally in this browser only. Never transmitted automatically.
          </p>
        </div>

        <label className="telemetry-toggle">
          <input
            type="checkbox"
            checked={telemetryEnabled}
            onChange={(event) => onToggleTelemetry(event.target.checked)}
          />
          <span>Enable Local Playtest Telemetry</span>
        </label>

        <dl className="telemetry-metrics">
          <div className="telemetry-metric">
            <dt>Total Locks</dt>
            <dd data-testid="telemetry-total-locks">{summary.totalLocks}</dd>
          </div>
          <div className="telemetry-metric">
            <dt>Undo Error Rate</dt>
            <dd data-testid="telemetry-undo-rate">
              {(summary.undoErrorRate * 100).toFixed(1)}%
            </dd>
          </div>
          <div className="telemetry-metric">
            <dt>Median Lock Duration</dt>
            <dd data-testid="telemetry-median-ms">
              {Math.round(summary.medianLockDurationMs)} ms
            </dd>
          </div>
        </dl>

        <div className="settings-panel__actions">
          <button
            type="button"
            className="secondary-btn"
            onClick={handleExport}
          >
            Export JSON
          </button>
          {exportStatus !== null && (
            <span className="settings-panel__status" role="status">
              {exportStatus}
            </span>
          )}
        </div>
      </div>
    </details>
  );
}

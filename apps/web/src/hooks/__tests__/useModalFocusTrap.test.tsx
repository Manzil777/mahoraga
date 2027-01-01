import { type ReactNode, useRef } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type ModalInitialFocus,
  useModalFocusTrap,
} from '../useModalFocusTrap.ts';

interface HarnessProps {
  active: boolean;
  initialFocus?: ModalInitialFocus;
  onEscape?: () => void;
  children?: ReactNode;
}

function TrapHarness({
  active,
  initialFocus,
  onEscape,
  children,
}: HarnessProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  useModalFocusTrap({
    containerRef,
    active,
    initialFocus,
    onEscape,
  });

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label="Test modal"
      tabIndex={-1}
    >
      {children}
    </div>
  );
}

describe('useModalFocusTrap', () => {
  afterEach(() => {
    cleanup();
  });

  it('focuses the container by default when active and restores focus on deactivate and unmount, skipping disconnected or disabled triggers', () => {
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.textContent = 'Open';
    document.body.appendChild(trigger);

    try {
      trigger.focus();
      expect(document.activeElement).toBe(trigger);

      const { rerender, unmount } = render(
        <TrapHarness active={false}>
          <button type="button">Inside</button>
        </TrapHarness>,
      );
      expect(document.activeElement).toBe(trigger);

      rerender(
        <TrapHarness active={true}>
          <button type="button">Inside</button>
        </TrapHarness>,
      );
      const dialog = screen.getByRole('dialog', { name: 'Test modal' });
      expect(document.activeElement).toBe(dialog);

      // Deactivating restores focus to the trigger.
      rerender(
        <TrapHarness active={false}>
          <button type="button">Inside</button>
        </TrapHarness>,
      );
      expect(document.activeElement).toBe(trigger);

      // Re-opening and unmounting also restores focus.
      rerender(
        <TrapHarness active={true}>
          <button type="button">Inside</button>
        </TrapHarness>,
      );
      expect(document.activeElement).toBe(dialog);
      unmount();
      expect(document.activeElement).toBe(trigger);

      // Disabled trigger is safely ignored on restore.
      trigger.focus();
      const second = render(
        <TrapHarness active={true}>
          <button type="button">Inside</button>
        </TrapHarness>,
      );
      trigger.disabled = true;
      second.unmount();
      expect(document.activeElement).not.toBe(trigger);

      // Disconnected trigger is safely ignored on restore.
      trigger.disabled = false;
      trigger.focus();
      const third = render(
        <TrapHarness active={true}>
          <button type="button">Inside</button>
        </TrapHarness>,
      );
      trigger.remove();
      expect(() => third.unmount()).not.toThrow();
      expect(document.activeElement).not.toBe(trigger);
    } finally {
      trigger.remove();
    }
  });

  it('focuses the first visible enabled focusable descendant when initialFocus is "first", falling back to the container', () => {
    const firstRender = render(
      <TrapHarness active={true} initialFocus="first">
        <button type="button" disabled>
          Disabled
        </button>
        <fieldset disabled>
          <button type="button">In disabled fieldset</button>
        </fieldset>
        <button type="button" hidden>
          Hidden attr
        </button>
        <div hidden>
          <button type="button">Inside hidden wrapper</button>
        </div>
        <div style={{ display: 'none' }}>
          <button type="button">Display none wrapper</button>
        </div>
        <button type="button" style={{ visibility: 'hidden' }}>
          Visibility hidden
        </button>
        <input type="hidden" value="secret" />
        <a>No href</a>
        <button type="button" tabIndex={-1}>
          Negative tabindex
        </button>
        <a href="#target">First valid link</a>
        <button type="button">Second valid button</button>
      </TrapHarness>,
    );

    expect(document.activeElement).toBe(
      screen.getByRole('link', { name: 'First valid link' }),
    );
    firstRender.unmount();

    // Zero focusable descendants falls back to the container.
    render(
      <TrapHarness active={true} initialFocus="first">
        <p>Non-interactive content</p>
        <button type="button" disabled>
          Disabled only
        </button>
      </TrapHarness>,
    );
    expect(document.activeElement).toBe(
      screen.getByRole('dialog', { name: 'Test modal' }),
    );
  });

  it('traps Tab and Shift+Tab inside the container, pulls escaped focus back, and pins focus on empty modals', () => {
    const outside = document.createElement('button');
    outside.type = 'button';
    outside.textContent = 'Outside';
    document.body.appendChild(outside);

    try {
      const trapped = render(
        <TrapHarness active={true}>
          <button type="button">First</button>
          <input type="text" aria-label="Middle" />
          <select aria-label="Select">
            <option value="a">A</option>
          </select>
          <textarea aria-label="Notes" />
          <details>
            <summary>Summary</summary>
          </details>
          <div tabIndex={0}>Custom tabbable</div>
          <button type="button" disabled>
            Disabled trailing
          </button>
          <div style={{ display: 'none' }}>
            <button type="button">Hidden trailing</button>
          </div>
          <button type="button" style={{ visibility: 'hidden' }}>
            Invisible trailing
          </button>
        </TrapHarness>,
      );

      const dialog = screen.getByRole('dialog', { name: 'Test modal' });
      const first = screen.getByRole('button', { name: 'First' });
      const middle = screen.getByLabelText('Middle');
      const last = screen.getByText('Custom tabbable');

      // Focus starts on container: Tab -> first, Shift+Tab -> last.
      expect(document.activeElement).toBe(dialog);
      const fromContainerTab = new KeyboardEvent('keydown', {
        key: 'Tab',
        bubbles: true,
        cancelable: true,
      });
      fireEvent(dialog, fromContainerTab);
      expect(fromContainerTab.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(first);

      const fromFirstShiftTab = new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      });
      fireEvent(first, fromFirstShiftTab);
      expect(fromFirstShiftTab.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(last);

      // Wrap forward from last -> first.
      const fromLastTab = new KeyboardEvent('keydown', {
        key: 'Tab',
        bubbles: true,
        cancelable: true,
      });
      fireEvent(last, fromLastTab);
      expect(fromLastTab.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(first);

      // Shift+Tab from container -> last.
      dialog.focus();
      const fromContainerShiftTab = new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      });
      fireEvent(dialog, fromContainerShiftTab);
      expect(fromContainerShiftTab.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(last);

      // Normal Tab from middle is left un-prevented.
      middle.focus();
      const fromMiddleTab = new KeyboardEvent('keydown', {
        key: 'Tab',
        bubbles: true,
        cancelable: true,
      });
      fireEvent(middle, fromMiddleTab);
      expect(fromMiddleTab.defaultPrevented).toBe(false);

      // Escaped focus outside container is pulled back in.
      outside.focus();
      expect(document.activeElement).toBe(outside);
      const escapedTab = new KeyboardEvent('keydown', {
        key: 'Tab',
        bubbles: true,
        cancelable: true,
      });
      fireEvent(outside, escapedTab);
      expect(escapedTab.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(first);

      outside.focus();
      const escapedShiftTab = new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      });
      fireEvent(outside, escapedShiftTab);
      expect(escapedShiftTab.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(last);

      trapped.unmount();

      // Zero focusables: Tab and Shift+Tab pin focus to the container.
      render(
        <TrapHarness active={true}>
          <p>Empty modal</p>
        </TrapHarness>,
      );
      const emptyDialog = screen.getByRole('dialog', { name: 'Test modal' });
      outside.focus();
      const emptyTab = new KeyboardEvent('keydown', {
        key: 'Tab',
        bubbles: true,
        cancelable: true,
      });
      fireEvent(outside, emptyTab);
      expect(emptyTab.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(emptyDialog);

      outside.focus();
      const emptyShiftTab = new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      });
      fireEvent(outside, emptyShiftTab);
      expect(emptyShiftTab.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(emptyDialog);
    } finally {
      outside.remove();
    }
  });

  it('calls the latest onEscape with preventDefault only while active without resetting focus on callback updates', () => {
    const firstEscape = vi.fn();
    const secondEscape = vi.fn();

    const { rerender } = render(
      <TrapHarness active={false} onEscape={firstEscape}>
        <button type="button">Action</button>
      </TrapHarness>,
    );

    // Inactive modal ignores Escape.
    const inactiveEsc = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    fireEvent(window, inactiveEsc);
    expect(inactiveEsc.defaultPrevented).toBe(false);
    expect(firstEscape).not.toHaveBeenCalled();

    // Activate, move focus to inner button, then swap onEscape identity.
    rerender(
      <TrapHarness active={true} onEscape={firstEscape}>
        <button type="button">Action</button>
      </TrapHarness>,
    );
    const actionBtn = screen.getByRole('button', { name: 'Action' });
    actionBtn.focus();
    expect(document.activeElement).toBe(actionBtn);

    rerender(
      <TrapHarness active={true} onEscape={secondEscape}>
        <button type="button">Action</button>
      </TrapHarness>,
    );
    // Focus stays on the inner button instead of snapping back to container.
    expect(document.activeElement).toBe(actionBtn);

    const activeEsc = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    fireEvent(window, activeEsc);
    expect(activeEsc.defaultPrevented).toBe(true);
    expect(firstEscape).not.toHaveBeenCalled();
    expect(secondEscape).toHaveBeenCalledTimes(1);

    // Without onEscape, Escape is not prevented.
    rerender(
      <TrapHarness active={true}>
        <button type="button">Action</button>
      </TrapHarness>,
    );
    const unhandledEsc = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    fireEvent(window, unhandledEsc);
    expect(unhandledEsc.defaultPrevented).toBe(false);
  });
});

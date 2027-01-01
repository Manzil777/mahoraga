import { type RefObject, useEffect, useRef } from 'react';

export type ModalInitialFocus = 'container' | 'first';

export interface UseModalFocusTrapOptions<T extends HTMLElement = HTMLElement> {
  containerRef: RefObject<T | null>;
  active: boolean;
  initialFocus?: ModalInitialFocus;
  onEscape?: () => void;
}

const FOCUSABLE_SELECTOR = [
  'button',
  'a[href]',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  'summary',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function isDisabledElement(element: HTMLElement): boolean {
  try {
    if (element.matches(':disabled')) {
      return true;
    }
  } catch {
    // Fall through to property check in environments without :disabled support.
  }
  return (
    'disabled' in element &&
    Boolean((element as { disabled?: unknown }).disabled)
  );
}

function isHiddenElement(element: HTMLElement, container: HTMLElement): boolean {
  const style = window.getComputedStyle(element);
  if (style.visibility === 'hidden' || style.visibility === 'collapse') {
    return true;
  }

  let current: HTMLElement | null = element;
  while (current !== null) {
    if (current.hidden || window.getComputedStyle(current).display === 'none') {
      return true;
    }
    if (current === container) {
      break;
    }
    current = current.parentElement;
  }

  return false;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
  const focusables: HTMLElement[] = [];

  for (const element of candidates) {
    if (isDisabledElement(element)) {
      continue;
    }
    const rawTabIndex = element.getAttribute('tabindex');
    if (rawTabIndex !== null && Number.parseInt(rawTabIndex, 10) < 0) {
      continue;
    }
    if (isHiddenElement(element, container)) {
      continue;
    }
    focusables.push(element);
  }

  return focusables;
}

/**
 * Traps modal keyboard focus inside `containerRef` while `active` is true and
 * restores focus to the previously active element on deactivate/unmount.
 * Callers should set `tabIndex={-1}` on the container element.
 */
export function useModalFocusTrap<T extends HTMLElement = HTMLElement>({
  containerRef,
  active,
  initialFocus = 'container',
  onEscape,
}: UseModalFocusTrapOptions<T>): void {
  const initialFocusRef = useRef<ModalInitialFocus>(initialFocus);
  const onEscapeRef = useRef<(() => void) | undefined>(onEscape);

  useEffect(() => {
    initialFocusRef.current = initialFocus;
  }, [initialFocus]);

  useEffect(() => {
    onEscapeRef.current = onEscape;
  }, [onEscape]);

  useEffect(() => {
    if (!active) {
      return;
    }
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    if (initialFocusRef.current === 'first') {
      const firstFocusable = getFocusableElements(container)[0];
      (firstFocusable ?? container).focus();
    } else {
      container.focus();
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (onEscapeRef.current) {
          event.preventDefault();
          onEscapeRef.current();
        }
        return;
      }

      if (event.key !== 'Tab') {
        return;
      }

      const focusables = getFocusableElements(container);
      if (focusables.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }

      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      const activeElement = document.activeElement;
      const isInside =
        activeElement instanceof HTMLElement &&
        container.contains(activeElement);

      if (!isInside || activeElement === container) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
      }

      if (event.shiftKey && activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (
        previouslyFocused &&
        previouslyFocused.isConnected &&
        !isDisabledElement(previouslyFocused)
      ) {
        previouslyFocused.focus();
      }
    };
  }, [active, containerRef]);
}

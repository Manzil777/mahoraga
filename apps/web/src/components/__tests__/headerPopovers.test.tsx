import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { encodePoolCodePure } from '@mahoraga/data/poolCodecPure';
import type { HeroId, PoolPayload } from '@mahoraga/data/types';
import { App } from '../../App.tsx';
import { createSyntheticWebBundle } from '../../data/fixtures/synthetic_web_bundle.ts';
import { HERO_POOL_KEY, type KeyValueStorage } from '../../store/storage.ts';
import { HeroPoolPanel } from '../HeroPoolPanel.tsx';
import { TelemetrySettings } from '../TelemetrySettings.tsx';

function createMemoryStorage(initialEntries: Record<string, string> = {}): {
  backing: KeyValueStorage;
  map: Map<string, string>;
} {
  const map = new Map<string, string>(Object.entries(initialEntries));
  const backing: KeyValueStorage = {
    getItem(key) {
      return map.get(key) ?? null;
    },
    setItem(key, value) {
      map.set(key, value);
    },
    removeItem(key) {
      map.delete(key);
    },
  };
  return { backing, map };
}

function getDisclosure(label: string): {
  summary: HTMLElement;
  details: HTMLDetailsElement;
} {
  const summary = screen.getByText(label);
  const details = summary.closest('details');
  expect(details).not.toBeNull();
  return { summary, details: details! };
}

function mockMobileViewport(matchesMobile: boolean): () => void {
  const original = Object.getOwnPropertyDescriptor(window, 'matchMedia');
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches: query === '(max-width: 767.98px)' ? matchesMobile : false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => true,
    })),
  });
  return () => {
    if (original) {
      Object.defineProperty(window, 'matchMedia', original);
    } else {
      delete (window as { matchMedia?: unknown }).matchMedia;
    }
  };
}

describe('Header popovers (§3.1 & §3.3)', () => {
  const bundle = createSyntheticWebBundle();

  afterEach(() => {
    cleanup();
    window.history.replaceState(null, '', '/');
    vi.restoreAllMocks();
  });

  it('keeps Hero Pool and Settings one-open-at-a-time and closes when clicking the active summary', () => {
    const { backing } = createMemoryStorage();
    render(<App bundle={bundle} storage={backing} />);

    const pool = getDisclosure('Hero Pool');
    const settings = getDisclosure('Settings');

    expect(pool.details.hasAttribute('open')).toBe(false);
    expect(settings.details.hasAttribute('open')).toBe(false);

    fireEvent.click(pool.summary);
    expect(pool.details.hasAttribute('open')).toBe(true);
    expect(settings.details.hasAttribute('open')).toBe(false);

    fireEvent.click(settings.summary);
    expect(pool.details.hasAttribute('open')).toBe(false);
    expect(settings.details.hasAttribute('open')).toBe(true);

    fireEvent.click(pool.summary);
    expect(pool.details.hasAttribute('open')).toBe(true);
    expect(settings.details.hasAttribute('open')).toBe(false);

    fireEvent.click(pool.summary);
    expect(pool.details.hasAttribute('open')).toBe(false);
    expect(settings.details.hasAttribute('open')).toBe(false);
  });

  it('supports uncontrolled standalone HeroPoolPanel and TelemetrySettings toggling', () => {
    const { unmount } = render(
      <HeroPoolPanel
        heroes={bundle.heroes}
        heroPool={Object.create(null)}
        onSetTier={() => {}}
      />,
    );
    const pool = getDisclosure('Hero Pool');
    expect(pool.details.hasAttribute('open')).toBe(false);
    fireEvent.click(pool.summary);
    expect(pool.details.hasAttribute('open')).toBe(true);
    fireEvent.click(pool.summary);
    expect(pool.details.hasAttribute('open')).toBe(false);
    unmount();

    render(
      <TelemetrySettings
        telemetryEnabled={false}
        telemetryEntries={[]}
        onToggleTelemetry={() => {}}
        onExportTelemetry={() => '{}'}
      />,
    );
    const settings = getDisclosure('Settings');
    expect(settings.details.hasAttribute('open')).toBe(false);
    fireEvent.click(settings.summary);
    expect(settings.details.hasAttribute('open')).toBe(true);
    fireEvent.click(settings.summary);
    expect(settings.details.hasAttribute('open')).toBe(false);
  });

  it('closes on outside pointerdown/mousedown/click and stays open for inside clicks including self-unmounting Clear', () => {
    const { backing } = createMemoryStorage({
      [HERO_POOL_KEY]: JSON.stringify({
        version: 1,
        entries: { syn_ka_alpha: { tier: 'main', wlDelta: 0.03 } },
      }),
    });
    render(<App bundle={bundle} storage={backing} />);

    const pool = getDisclosure('Hero Pool');
    const mainHeading = screen.getByRole('heading', { name: 'Mahoraga' });

    // Outside click closes Hero Pool
    fireEvent.click(pool.summary);
    expect(pool.details.hasAttribute('open')).toBe(true);
    fireEvent.click(mainHeading);
    expect(pool.details.hasAttribute('open')).toBe(false);

    // Outside mousedown closes Hero Pool
    fireEvent.click(pool.summary);
    expect(pool.details.hasAttribute('open')).toBe(true);
    fireEvent.mouseDown(mainHeading);
    expect(pool.details.hasAttribute('open')).toBe(false);

    // Outside pointerdown closes Settings
    const settings = getDisclosure('Settings');
    fireEvent.click(settings.summary);
    expect(settings.details.hasAttribute('open')).toBe(true);
    fireEvent.pointerDown(mainHeading);
    expect(settings.details.hasAttribute('open')).toBe(false);

    // Clicking inside Hero Pool, including Clear (which unmounts itself), keeps it open
    fireEvent.click(pool.summary);
    expect(pool.details.hasAttribute('open')).toBe(true);
    const clearBtn = screen.getByRole('button', {
      name: 'Clear pool tier for Kael-Syn',
    });
    fireEvent.pointerDown(clearBtn);
    fireEvent.mouseDown(clearBtn);
    fireEvent.click(clearBtn);
    expect(
      screen.queryByRole('button', { name: 'Clear pool tier for Kael-Syn' }),
    ).toBeNull();
    expect(pool.details.hasAttribute('open')).toBe(true);

    // Clicking other summary while one popover is open switches directly
    fireEvent.mouseDown(settings.summary);
    fireEvent.click(settings.summary);
    expect(pool.details.hasAttribute('open')).toBe(false);
    expect(settings.details.hasAttribute('open')).toBe(true);
  });

  it('isolates Escape to close only the open popover, preserving draft and search query even when #hero-search-input is focused, and restores focus to its summary', () => {
    const { backing } = createMemoryStorage();
    render(<App bundle={bundle} storage={backing} />);

    // Seed a draft hero and a non-empty search query
    const searchInput = screen.getByLabelText(/Search for/i) as HTMLInputElement;
    fireEvent.change(searchInput, { target: { value: 'ka1' } });
    fireEvent.keyDown(searchInput, { key: 'Enter' });
    fireEvent.change(searchInput, { target: { value: 'ka' } });

    const heroSlot = document.querySelector('[data-slot-label="Your Hero"]');
    expect(heroSlot?.textContent).toContain('Kael-Syn');
    expect(searchInput.value).toBe('ka');

    // Open Hero Pool, keep #hero-search-input focused, press Escape on searchInput
    const pool = getDisclosure('Hero Pool');
    fireEvent.click(pool.summary);
    expect(pool.details.hasAttribute('open')).toBe(true);
    searchInput.focus();
    expect(document.activeElement).toBe(searchInput);

    const escapeEvent = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    fireEvent(searchInput, escapeEvent);
    expect(escapeEvent.defaultPrevented).toBe(true);
    expect(pool.details.hasAttribute('open')).toBe(false);
    expect(searchInput.value).toBe('ka');
    expect(heroSlot?.textContent).toContain('Kael-Syn');
    expect(document.activeElement).toBe(pool.summary);

    // After Hero Pool closes, Escape in #hero-search-input clears query normally
    searchInput.focus();
    fireEvent.keyDown(searchInput, { key: 'Escape' });
    expect(searchInput.value).toBe('');

    // Settings popover Escape restores focus to Settings summary and preserves draft/query
    fireEvent.change(searchInput, { target: { value: 'zz' } });
    const settings = getDisclosure('Settings');
    fireEvent.click(settings.summary);
    expect(settings.details.hasAttribute('open')).toBe(true);
    const telemetryCheckbox = screen.getByLabelText(
      'Enable Local Playtest Telemetry',
    );
    telemetryCheckbox.focus();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(settings.details.hasAttribute('open')).toBe(false);
    expect(searchInput.value).toBe('zz');
    expect(heroSlot?.textContent).toContain('Kael-Syn');
    expect(document.activeElement).toBe(settings.summary);
  });

  it('closes popover and focuses #hero-search-input on / from non-editable popover controls, and ignores / from select and #pool-code-input', () => {
    const { backing } = createMemoryStorage();
    render(<App bundle={bundle} storage={backing} />);

    const searchInput = screen.getByLabelText(/Search for/i) as HTMLInputElement;
    const settings = getDisclosure('Settings');
    const pool = getDisclosure('Hero Pool');

    // Settings telemetry checkbox -> / closes Settings and focuses #hero-search-input
    fireEvent.click(settings.summary);
    const telemetryCheckbox = screen.getByLabelText(
      'Enable Local Playtest Telemetry',
    );
    telemetryCheckbox.focus();
    const checkboxSlash = new KeyboardEvent('keydown', {
      key: '/',
      bubbles: true,
      cancelable: true,
    });
    fireEvent(telemetryCheckbox, checkboxSlash);
    expect(checkboxSlash.defaultPrevented).toBe(true);
    expect(settings.details.hasAttribute('open')).toBe(false);
    expect(document.activeElement).toBe(searchInput);

    // Settings Export JSON button -> / closes Settings and focuses #hero-search-input
    fireEvent.click(settings.summary);
    const exportBtn = screen.getByRole('button', { name: 'Export JSON' });
    exportBtn.focus();
    fireEvent.keyDown(exportBtn, { key: '/' });
    expect(settings.details.hasAttribute('open')).toBe(false);
    expect(document.activeElement).toBe(searchInput);

    // Hero Pool summary -> / closes Hero Pool and focuses #hero-search-input
    fireEvent.click(pool.summary);
    pool.summary.focus();
    fireEvent.keyDown(pool.summary, { key: '/' });
    expect(pool.details.hasAttribute('open')).toBe(false);
    expect(document.activeElement).toBe(searchInput);

    // Hero Pool tier <select> -> / leaves Hero Pool open and keeps focus
    fireEvent.click(pool.summary);
    const kaelSelect = screen.getByLabelText('Pool tier for Kael-Syn');
    kaelSelect.focus();
    const selectSlash = new KeyboardEvent('keydown', {
      key: '/',
      bubbles: true,
      cancelable: true,
    });
    fireEvent(kaelSelect, selectSlash);
    expect(selectSlash.defaultPrevented).toBe(false);
    expect(pool.details.hasAttribute('open')).toBe(true);
    expect(document.activeElement).toBe(kaelSelect);

    // #pool-code-input -> / (direct and window-dispatched) leaves Hero Pool open and keeps focus
    const codeInput = screen.getByLabelText('Load pool code');
    codeInput.focus();
    const inputSlash = new KeyboardEvent('keydown', {
      key: '/',
      bubbles: true,
      cancelable: true,
    });
    fireEvent(codeInput, inputSlash);
    expect(inputSlash.defaultPrevented).toBe(false);
    expect(pool.details.hasAttribute('open')).toBe(true);
    expect(document.activeElement).toBe(codeInput);

    const windowSlashWhileEditing = new KeyboardEvent('keydown', {
      key: '/',
      bubbles: true,
      cancelable: true,
    });
    fireEvent(window, windowSlashWhileEditing);
    expect(windowSlashWhileEditing.defaultPrevented).toBe(false);
    expect(pool.details.hasAttribute('open')).toBe(true);
    expect(document.activeElement).toBe(codeInput);

    // Non-editable control outside the open popover (e.g. role button) -> / closes popover and focuses #hero-search-input
    const goldRoleBtn = screen.getByRole('button', { name: 'Gold' });
    goldRoleBtn.focus();
    const outsideSlash = new KeyboardEvent('keydown', {
      key: '/',
      bubbles: true,
      cancelable: true,
    });
    fireEvent(goldRoleBtn, outsideSlash);
    expect(outsideSlash.defaultPrevented).toBe(true);
    expect(pool.details.hasAttribute('open')).toBe(false);
    expect(document.activeElement).toBe(searchInput);
  });

  it('blocks draft shortcuts (1-4, L, Ctrl+Z, Ctrl+Enter) while focus is inside Hero Pool or Settings without preventing native editing', () => {
    const { backing } = createMemoryStorage();
    render(<App bundle={bundle} storage={backing} />);

    // Seed a draft where 1-4, L, Ctrl+Z, and Ctrl+Enter would mutate state
    const searchInput = screen.getByLabelText(/Search for/i) as HTMLInputElement;
    fireEvent.change(searchInput, { target: { value: 'ka1' } });
    fireEvent.keyDown(searchInput, { key: 'Enter' });
    fireEvent.change(searchInput, { target: { value: 'ka2' } });
    fireEvent.keyDown(searchInput, { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Mid' }));
    fireEvent.change(searchInput, { target: { value: 'ka' } });

    const heroSlot = document.querySelector('[data-slot-label="Your Hero"]')!;
    const enemy1Slot = document.querySelector('[data-slot-label="Enemy 1"]')!;
    const enemy2Slot = document.querySelector('[data-slot-label="Enemy 2"]')!;
    const blueprint = screen.getByRole('region', { name: 'Blueprint Card' });

    const assertDraftUnchanged = () => {
      expect(heroSlot.textContent).toContain('Kael-Syn');
      expect(enemy1Slot.textContent).toContain('Karo-Syn');
      expect(enemy2Slot.textContent).toContain('Empty');
      expect(enemy1Slot.querySelector('.lane-badge--inferred')?.textContent).toBe(
        'inferred',
      );
      expect(enemy1Slot.querySelector('.lane-badge--explicit')).toBeNull();
      expect(blueprint.getAttribute('data-phase')).toBe('draft');
      expect(searchInput.value).toBe('ka');
    };

    assertDraftUnchanged();

    const pool = getDisclosure('Hero Pool');
    fireEvent.click(pool.summary);

    const poolControls: Array<{ el: HTMLElement; editable: boolean }> = [
      { el: screen.getByLabelText('Pool tier for Kael-Syn'), editable: true },
      { el: screen.getByLabelText('Load pool code'), editable: true },
      { el: pool.summary, editable: false },
    ];

    for (const { el, editable } of poolControls) {
      el.focus();
      for (const digit of ['1', '2', '3', '4']) {
        const directEvt = new KeyboardEvent('keydown', {
          key: digit,
          bubbles: true,
          cancelable: true,
        });
        fireEvent(el, directEvt);
        if (editable) {
          expect(directEvt.defaultPrevented).toBe(false);
        }
        fireEvent.keyDown(window, { key: digit });
        assertDraftUnchanged();
      }

      const lEvt = new KeyboardEvent('keydown', {
        key: 'l',
        bubbles: true,
        cancelable: true,
      });
      fireEvent(el, lEvt);
      if (editable) {
        expect(lEvt.defaultPrevented).toBe(false);
      }
      fireEvent.keyDown(window, { key: 'l' });
      assertDraftUnchanged();

      const undoEvt = new KeyboardEvent('keydown', {
        key: 'z',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      fireEvent(el, undoEvt);
      expect(undoEvt.defaultPrevented).toBe(!editable);
      fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
      assertDraftUnchanged();

      fireEvent.keyDown(el, { key: 'Enter', ctrlKey: true });
      fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
      assertDraftUnchanged();
    }

    const settings = getDisclosure('Settings');
    fireEvent.click(settings.summary);

    const settingsControls: HTMLElement[] = [
      screen.getByLabelText('Enable Local Playtest Telemetry'),
      screen.getByRole('button', { name: 'Export JSON' }),
    ];

    for (const el of settingsControls) {
      el.focus();
      for (const digit of ['1', '2', '3', '4']) {
        fireEvent.keyDown(el, { key: digit });
        fireEvent.keyDown(window, { key: digit });
        assertDraftUnchanged();
      }
      fireEvent.keyDown(el, { key: 'l' });
      fireEvent.keyDown(window, { key: 'l' });
      assertDraftUnchanged();

      const settingsUndoEvt = new KeyboardEvent('keydown', {
        key: 'z',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      fireEvent(el, settingsUndoEvt);
      expect(settingsUndoEvt.defaultPrevented).toBe(true);
      fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
      assertDraftUnchanged();

      fireEvent.keyDown(el, { key: 'Enter', ctrlKey: true });
      fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
      assertDraftUnchanged();
    }
  });

  it('suspends popover outside-click and Escape while PoolOverwriteModal is open, restores focus to Apply, and closes Hero Pool on subsequent Escape', () => {
    const validHeroIds: ReadonlySet<HeroId> = new Set(Object.keys(bundle.heroes));
    const localPool: PoolPayload = {
      version: 1,
      entries: { syn_ka_alpha: { tier: 'main', wlDelta: 0.09 } },
    };
    const incoming: PoolPayload = {
      version: 1,
      entries: { syn_ka_beta: { tier: 'comfort' } },
    };
    const incomingCode = encodePoolCodePure(incoming, validHeroIds);
    const rawLocal = JSON.stringify(localPool);

    const exitCases: Array<'backdrop' | 'cancel' | 'escape' | 'overwrite'> = [
      'backdrop',
      'cancel',
      'escape',
      'overwrite',
    ];

    for (const exitCase of exitCases) {
      const { backing, map } = createMemoryStorage({
        [HERO_POOL_KEY]: rawLocal,
      });
      const { unmount } = render(<App bundle={bundle} storage={backing} />);

      const pool = getDisclosure('Hero Pool');
      fireEvent.click(pool.summary);
      expect(pool.details.hasAttribute('open')).toBe(true);

      const codeInput = screen.getByLabelText('Load pool code');
      fireEvent.change(codeInput, { target: { value: incomingCode } });

      const applyBtn = screen.getByRole('button', { name: 'Apply' });
      applyBtn.focus();
      fireEvent.pointerDown(applyBtn);
      fireEvent.mouseDown(applyBtn);
      fireEvent.click(applyBtn);

      const dialog = screen.getByRole('dialog');
      expect(pool.details.hasAttribute('open')).toBe(true);

      if (exitCase === 'backdrop') {
        const backdrop = dialog.parentElement!;
        fireEvent.pointerDown(backdrop);
        fireEvent.mouseDown(backdrop);
        fireEvent.click(backdrop);
      } else if (exitCase === 'cancel') {
        const cancelBtn = within(dialog).getByRole('button', { name: 'Cancel' });
        fireEvent.pointerDown(cancelBtn);
        fireEvent.mouseDown(cancelBtn);
        fireEvent.click(cancelBtn);
      } else if (exitCase === 'escape') {
        fireEvent.keyDown(window, { key: 'Escape' });
      } else {
        const overwriteBtn = within(dialog).getByRole('button', {
          name: 'Overwrite',
        });
        fireEvent.pointerDown(overwriteBtn);
        fireEvent.mouseDown(overwriteBtn);
        fireEvent.click(overwriteBtn);
      }

      expect(screen.queryByRole('dialog')).toBeNull();
      expect(pool.details.hasAttribute('open')).toBe(true);
      expect(document.activeElement).toBe(applyBtn);

      if (exitCase === 'overwrite') {
        expect(JSON.parse(map.get(HERO_POOL_KEY)!)).toEqual(incoming);
      } else {
        expect(map.get(HERO_POOL_KEY)).toBe(rawLocal);
      }

      // Subsequent Escape closes Hero Pool and restores focus to Hero Pool summary
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(pool.details.hasAttribute('open')).toBe(false);
      expect(document.activeElement).toBe(pool.summary);

      unmount();
    }
  });

  it('suspends popover outside-click and Escape while MobileBottomSheet is open at mobile viewport', () => {
    const restoreMatchMedia = mockMobileViewport(true);
    try {
      const { backing } = createMemoryStorage();
      render(<App bundle={bundle} storage={backing} />);

      const heroSlotBtn = within(
        document.querySelector('[data-slot-label="Your Hero"]') as HTMLElement,
      ).getByRole('button');
      const pool = getDisclosure('Hero Pool');

      // Case 1: backdrop click closes only the sheet
      fireEvent.click(heroSlotBtn);
      const sheet1 = screen.getByRole('dialog', { name: 'Pick Your Hero' });
      fireEvent.click(pool.summary);
      expect(pool.details.hasAttribute('open')).toBe(true);

      const backdrop1 = sheet1.parentElement!;
      fireEvent.pointerDown(backdrop1);
      fireEvent.mouseDown(backdrop1);
      fireEvent.click(backdrop1);
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(pool.details.hasAttribute('open')).toBe(true);

      // Close popover so next sub-case starts clean
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(pool.details.hasAttribute('open')).toBe(false);

      // Case 2: Escape closes only the sheet, subsequent Escape closes popover
      fireEvent.click(heroSlotBtn);
      expect(screen.getByRole('dialog', { name: 'Pick Your Hero' })).toBeTruthy();
      fireEvent.click(pool.summary);
      expect(pool.details.hasAttribute('open')).toBe(true);

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(pool.details.hasAttribute('open')).toBe(true);

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(pool.details.hasAttribute('open')).toBe(false);
      expect(document.activeElement).toBe(pool.summary);
    } finally {
      restoreMatchMedia();
    }
  });

  it('groups Hero Pool and Settings together inside .desktop-header__popover-triggers even when UpdatePill renders', () => {
    const { backing } = createMemoryStorage();
    render(
      <App
        bundle={bundle}
        storage={backing}
        pwaUpdate={{ needRefresh: true, onReload: () => {} }}
      />,
    );

    const actions = document.querySelector('.desktop-header__actions');
    expect(actions).not.toBeNull();
    const updatePill = actions?.querySelector('.update-pill');
    expect(updatePill).not.toBeNull();

    const triggerGroup = actions?.querySelector('.desktop-header__popover-triggers');
    expect(triggerGroup).not.toBeNull();
    const pool = getDisclosure('Hero Pool');
    const settings = getDisclosure('Settings');
    expect(triggerGroup?.contains(pool.details)).toBe(true);
    expect(triggerGroup?.contains(settings.details)).toBe(true);
    expect(triggerGroup?.contains(updatePill!)).toBe(false);
  });
});

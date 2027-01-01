import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  decodePoolCodePure,
  encodePoolCodePure,
  MAX_POOL_ENCODED_LENGTH,
} from '@mahoraga/data/poolCodecPure';
import type { HeroId, PoolPayload } from '@mahoraga/data/types';
import { App } from '../../App.tsx';
import { createSyntheticWebBundle } from '../../data/fixtures/synthetic_web_bundle.ts';
import {
  arePoolTiersEqual,
  type HeroPoolMap,
  mergeIncomingPool,
  stripWlDeltaForShare,
} from '../../store/heroPool.ts';
import {
  buildPoolShareHash,
  extractPoolCodeFromHash,
  extractPoolCodeFromInput,
} from '../../store/poolHash.ts';
import { HERO_POOL_KEY, type KeyValueStorage } from '../../store/storage.ts';

function encodeRawJsonToBase64Url(json: string): string {
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    const byte = bytes[i];
    if (byte !== undefined) {
      binary += String.fromCharCode(byte);
    }
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function createMemoryStorage(initialEntries: Record<string, string> = {}): {
  backing: KeyValueStorage;
  map: Map<string, string>;
  setItemSpy: ReturnType<typeof vi.fn>;
} {
  const map = new Map<string, string>(Object.entries(initialEntries));
  const setItemSpy = vi.fn((key: string, value: string) => {
    map.set(key, value);
  });
  const backing: KeyValueStorage = {
    getItem(key) {
      return map.get(key) ?? null;
    },
    setItem: setItemSpy,
    removeItem(key) {
      map.delete(key);
    },
  };
  return { backing, map, setItemSpy };
}

function getStoredPool(map: Map<string, string>): PoolPayload {
  const raw = map.get(HERO_POOL_KEY);
  expect(raw).toBeTruthy();
  return JSON.parse(raw!) as PoolPayload;
}

describe('Pool share helpers (slice 22)', () => {
  it('strips wlDelta when building share payloads, ignores wlDelta in equality, and preserves local wlDelta on merge', () => {
    const local: HeroPoolMap = {
      syn_ka_alpha: { tier: 'main', wlDelta: 0.09 },
      syn_ka_beta: { tier: 'comfort', wlDelta: -0.06 },
      syn_ka_gamma: { tier: 'muted', wlDelta: 0.03 },
    };

    const stripped = stripWlDeltaForShare(local);
    expect(stripped).toEqual({
      version: 1,
      entries: {
        syn_ka_alpha: { tier: 'main' },
        syn_ka_beta: { tier: 'comfort' },
        syn_ka_gamma: { tier: 'muted' },
      },
    });
    for (const entry of Object.values(stripped.entries)) {
      expect(Object.hasOwn(entry, 'wlDelta')).toBe(false);
    }

    expect(arePoolTiersEqual(local, stripped.entries)).toBe(true);
    expect(
      arePoolTiersEqual(local, {
        ...stripped.entries,
        syn_ka_beta: { tier: 'unfamiliar' },
      }),
    ).toBe(false);
    expect(
      arePoolTiersEqual(local, {
        syn_ka_alpha: { tier: 'main' },
        syn_ka_beta: { tier: 'comfort' },
      }),
    ).toBe(false);

    const incoming: HeroPoolMap = {
      syn_ka_alpha: { tier: 'comfort' },
      syn_ka_beta: { tier: 'main', wlDelta: 0.12 },
      syn_ka_delta: { tier: 'unfamiliar', wlDelta: -0.03 },
    };
    const merged = mergeIncomingPool(local, incoming);
    expect(merged).toEqual({
      syn_ka_alpha: { tier: 'comfort', wlDelta: 0.09 },
      syn_ka_beta: { tier: 'main', wlDelta: 0.12 },
      syn_ka_delta: { tier: 'unfamiliar', wlDelta: -0.03 },
    });
    expect(Object.hasOwn(merged, 'syn_ka_gamma')).toBe(false);

    expect(extractPoolCodeFromHash('')).toBeNull();
    expect(extractPoolCodeFromHash('#other=1')).toBeNull();
    expect(extractPoolCodeFromHash('#pool=')).toBe('');
    expect(extractPoolCodeFromHash('#pool=abc_123')).toBe('abc_123');
    expect(extractPoolCodeFromInput('  https://mahoraga.local/?x=1#pool=abc_123  ')).toBe(
      'abc_123',
    );
    expect(extractPoolCodeFromInput('  #pool=xyz  ')).toBe('xyz');
    expect(extractPoolCodeFromInput('  rawCode  ')).toBe('rawCode');
  });
});

describe('Pool #pool= share/load & overwrite modal (slice 22)', () => {
  const bundle = createSyntheticWebBundle();
  const validHeroIds: ReadonlySet<HeroId> = new Set(Object.keys(bundle.heroes));

  beforeEach(() => {
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    cleanup();
    window.history.replaceState(null, '', '/');
    vi.restoreAllMocks();
  });

  it('omits wlDelta from generated share links and copies via clipboard with fallback input', async () => {
    const initialPool: PoolPayload = {
      version: 1,
      entries: {
        syn_ka_alpha: { tier: 'main', wlDelta: 0.09 },
        syn_ka_beta: { tier: 'muted', wlDelta: -0.06 },
      },
    };
    const { backing } = createMemoryStorage({
      [HERO_POOL_KEY]: JSON.stringify(initialPool),
    });

    const hash = buildPoolShareHash(initialPool.entries, validHeroIds);
    const code = extractPoolCodeFromHash(hash);
    expect(code).toBeTruthy();
    const decoded = decodePoolCodePure(code!, validHeroIds);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.payload.entries.syn_ka_alpha).toEqual({ tier: 'main' });
      expect(decoded.payload.entries.syn_ka_beta).toEqual({ tier: 'muted' });
      expect(Object.hasOwn(decoded.payload.entries.syn_ka_alpha!, 'wlDelta')).toBe(false);
      expect(Object.hasOwn(decoded.payload.entries.syn_ka_beta!, 'wlDelta')).toBe(false);
    }

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    render(<App bundle={bundle} storage={backing} />);
    fireEvent.click(screen.getByText('Hero Pool'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy Share Link' }));
    });
    expect(writeText).toHaveBeenCalledTimes(1);
    const copiedUrl = writeText.mock.calls[0]![0] as string;
    expect(copiedUrl).toContain(hash);
    const copiedCode = extractPoolCodeFromInput(copiedUrl);
    const copiedDecoded = decodePoolCodePure(copiedCode, validHeroIds);
    expect(copiedDecoded.ok).toBe(true);
    if (copiedDecoded.ok) {
      expect(Object.hasOwn(copiedDecoded.payload.entries.syn_ka_alpha!, 'wlDelta')).toBe(false);
      expect(Object.hasOwn(copiedDecoded.payload.entries.syn_ka_beta!, 'wlDelta')).toBe(false);
    }

    // Fallback when clipboard rejects
    writeText.mockRejectedValueOnce(new Error('denied'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy Share Link' }));
    });
    const fallbackInput = screen.getByLabelText('Pool share link') as HTMLInputElement;
    expect(fallbackInput.readOnly).toBe(true);
    expect(fallbackInput.value).toBe(copiedUrl);
  });

  it('produces no modal and no data change when opening a #pool= link generated from the same pool with wlDelta', () => {
    const localPool: PoolPayload = {
      version: 1,
      entries: {
        syn_ka_alpha: { tier: 'main', wlDelta: 0.09 },
        syn_ka_beta: { tier: 'comfort', wlDelta: -0.06 },
      },
    };
    const rawBefore = JSON.stringify(localPool);
    const { backing, map, setItemSpy } = createMemoryStorage({
      [HERO_POOL_KEY]: rawBefore,
    });

    const shareHash = buildPoolShareHash(localPool.entries, validHeroIds);
    window.history.replaceState(null, '', `/${shareHash}`);

    render(<App bundle={bundle} storage={backing} />);

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.location.hash).toBe('');
    expect(map.get(HERO_POOL_KEY)).toBe(rawBefore);
    expect(setItemSpy).not.toHaveBeenCalledWith(HERO_POOL_KEY, expect.anything());
  });

  it('applies a valid #pool= with incoming wlDelta immediately on an empty local pool without modal', () => {
    const incoming: PoolPayload = {
      version: 1,
      entries: {
        syn_ka_alpha: { tier: 'main', wlDelta: 0.06 },
        syn_ka_gamma: { tier: 'unfamiliar', wlDelta: -0.03 },
      },
    };
    const code = encodePoolCodePure(incoming, validHeroIds);
    window.history.replaceState(null, '', `/#pool=${code}`);

    const { backing, map } = createMemoryStorage();
    render(<App bundle={bundle} storage={backing} />);

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.location.hash).toBe('');
    expect(getStoredPool(map)).toEqual(incoming);
    expect(
      screen.getAllByRole('status').some((el) => /applied/i.test(el.textContent ?? '')),
    ).toBe(true);
  });

  it('opens PoolOverwriteModal for differing pool, traps focus, blocks global shortcuts, supports Cancel/Escape/Backdrop, and preserves local wlDelta on Confirm', () => {
    const localPool: PoolPayload = {
      version: 1,
      entries: {
        syn_ka_alpha: { tier: 'main', wlDelta: 0.09 },
        syn_ka_beta: { tier: 'comfort', wlDelta: -0.06 },
        syn_ka_gamma: { tier: 'muted', wlDelta: 0.03 },
      },
    };
    const incoming: PoolPayload = {
      version: 1,
      entries: {
        syn_ka_alpha: { tier: 'comfort' },
        syn_ka_beta: { tier: 'main', wlDelta: 0.12 },
        syn_ka_delta: { tier: 'unfamiliar' },
      },
    };
    const rawBefore = JSON.stringify(localPool);
    const incomingCode = encodePoolCodePure(incoming, validHeroIds);

    // Cancel path + focus trap + exact stats + global shortcut suppression on a non-empty draft
    const storage1 = createMemoryStorage({ [HERO_POOL_KEY]: rawBefore });
    const { unmount } = render(<App bundle={bundle} storage={storage1.backing} />);

    // Build a non-empty draft where `/`, `L`, `Ctrl+Z`, and `Ctrl+Enter` would all mutate state if unsuppressed.
    const searchInput = screen.getByLabelText(/Search for/i);
    fireEvent.change(searchInput, { target: { value: 'ka1' } });
    fireEvent.keyDown(searchInput, { key: 'Enter' });
    fireEvent.change(searchInput, { target: { value: 'ka2' } });
    fireEvent.keyDown(searchInput, { key: 'Enter' });
    const midRoleBtn = screen.getByRole('button', { name: 'Mid' });
    fireEvent.click(midRoleBtn);

    const heroSlot = document.querySelector('[data-slot-label="Your Hero"]')!;
    const enemy1Slot = document.querySelector('[data-slot-label="Enemy 1"]')!;
    const blueprint = screen.getByRole('region', { name: 'Blueprint Card' });
    expect(heroSlot.textContent).toContain('Kael-Syn');
    expect(enemy1Slot.textContent).toContain('Karo-Syn');
    expect(enemy1Slot.querySelector('.lane-badge--inferred')?.textContent).toBe('inferred');
    expect(midRoleBtn.getAttribute('aria-pressed')).toBe('true');
    expect(blueprint.getAttribute('data-phase')).toBe('draft');

    act(() => {
      window.history.replaceState(null, '', `/#pool=${incomingCode}`);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const cancelBtn = within(dialog).getByRole('button', { name: 'Cancel' });
    const overwriteBtn = within(dialog).getByRole('button', { name: 'Overwrite' });

    // Cancel focused first by default
    expect(document.activeElement).toBe(cancelBtn);

    // Exact <dd> values for Incoming, Current, W/L Kept, and Removed
    const stats = Object.fromEntries(
      [...dialog.querySelectorAll('.pool-modal__stat')].map((stat) => [
        stat.querySelector('dt')?.textContent ?? '',
        stat.querySelector('dd')?.textContent ?? '',
      ]),
    );
    expect(stats).toEqual({
      Incoming: '3',
      Current: '3',
      'W/L Kept': '1',
      Removed: '1',
    });

    // Tab / Shift+Tab wrap inside modal
    fireEvent.keyDown(cancelBtn, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(overwriteBtn);
    fireEvent.keyDown(overwriteBtn, { key: 'Tab' });
    expect(document.activeElement).toBe(cancelBtn);

    // Global shortcuts `/`, `L`, `Ctrl+Z`, `Ctrl+Enter` are suppressed while modal is open
    fireEvent.keyDown(window, { key: '/' });
    expect(document.activeElement).toBe(cancelBtn);
    expect(document.activeElement).not.toBe(searchInput);

    fireEvent.keyDown(window, { key: 'l' });
    expect(enemy1Slot.querySelector('.lane-badge--inferred')?.textContent).toBe('inferred');
    expect(enemy1Slot.querySelector('.lane-badge--explicit')).toBeNull();

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(midRoleBtn.getAttribute('aria-pressed')).toBe('true');
    expect(heroSlot.textContent).toContain('Kael-Syn');
    expect(enemy1Slot.textContent).toContain('Karo-Syn');

    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
    expect(blueprint.getAttribute('data-phase')).toBe('draft');
    expect(screen.getByRole('dialog')).toBeTruthy();

    // Cancel leaves local pool untouched and clears hash
    fireEvent.click(cancelBtn);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.location.hash).toBe('');
    expect(storage1.map.get(HERO_POOL_KEY)).toBe(rawBefore);
    unmount();

    // Escape closes modal without modifying local pool
    const storage2 = createMemoryStorage({ [HERO_POOL_KEY]: rawBefore });
    window.history.replaceState(null, '', `/#pool=${incomingCode}`);
    const view2 = render(<App bundle={bundle} storage={storage2.backing} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.location.hash).toBe('');
    expect(storage2.map.get(HERO_POOL_KEY)).toBe(rawBefore);
    view2.unmount();

    // Backdrop click closes modal without modifying local pool
    const storage3 = createMemoryStorage({ [HERO_POOL_KEY]: rawBefore });
    window.history.replaceState(null, '', `/#pool=${incomingCode}`);
    const view3 = render(<App bundle={bundle} storage={storage3.backing} />);
    const backdrop = screen.getByRole('dialog').parentElement!;
    fireEvent.click(backdrop);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.location.hash).toBe('');
    expect(storage3.map.get(HERO_POOL_KEY)).toBe(rawBefore);
    view3.unmount();

    // Confirm overwrites tiers/membership and preserves local wlDelta for retained heroes omitting wlDelta
    const storage4 = createMemoryStorage({ [HERO_POOL_KEY]: rawBefore });
    window.history.replaceState(null, '', `/#pool=${incomingCode}`);
    render(<App bundle={bundle} storage={storage4.backing} />);
    fireEvent.click(screen.getByRole('button', { name: 'Overwrite' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.location.hash).toBe('');
    expect(getStoredPool(storage4.map)).toEqual({
      version: 1,
      entries: {
        syn_ka_alpha: { tier: 'comfort', wlDelta: 0.09 },
        syn_ka_beta: { tier: 'main', wlDelta: 0.12 },
        syn_ka_delta: { tier: 'unfamiliar' },
      },
    });
  });

  it('rejects malformed #pool= hashes with error banner naming PoolDecodeErrorCode, no modal, intact pool, and cleared hash', () => {
    const localPool: PoolPayload = {
      version: 1,
      entries: { syn_ka_alpha: { tier: 'main', wlDelta: 0.06 } },
    };
    const rawBefore = JSON.stringify(localPool);

    const cases: Array<[string, string]> = [
      ['#pool=', 'INVALID_CHARSET'],
      ['#pool=bad!char', 'INVALID_CHARSET'],
      [`#pool=${'a'.repeat(MAX_POOL_ENCODED_LENGTH + 1)}`, 'ENCODED_TOO_LONG'],
      [
        `#pool=${encodeRawJsonToBase64Url('{"version":1,"entries":{"__proto__":{"tier":"main"}}}')}`,
        'FORBIDDEN_KEY',
      ],
      [
        `#pool=${encodeRawJsonToBase64Url('{"version":1,"entries":{"synthetic_unknown":{"tier":"main"}}}')}`,
        'UNKNOWN_HERO_ID',
      ],
    ];

    for (const [hash, expectedCode] of cases) {
      const { backing, map } = createMemoryStorage({
        [HERO_POOL_KEY]: rawBefore,
      });
      window.history.replaceState(null, '', `/${hash}`);
      const { unmount } = render(<App bundle={bundle} storage={backing} />);

      expect(screen.queryByRole('dialog')).toBeNull();
      expect(window.location.hash).toBe('');
      expect(map.get(HERO_POOL_KEY)).toBe(rawBefore);

      const alerts = screen.getAllByRole('alert');
      expect(
        alerts.some((el) => (el.textContent ?? '').includes(expectedCode)),
      ).toBe(true);
      unmount();
    }
  });

  it('handles hashchange events dynamically after mount and manual Load Pool Code input', () => {
    const localPool: PoolPayload = {
      version: 1,
      entries: { syn_ka_alpha: { tier: 'main', wlDelta: 0.03 } },
    };
    const rawBefore = JSON.stringify(localPool);
    const { backing, map } = createMemoryStorage({
      [HERO_POOL_KEY]: rawBefore,
    });

    render(<App bundle={bundle} storage={backing} />);
    expect(screen.queryByRole('dialog')).toBeNull();

    // Dynamic hashchange with differing pool opens modal
    const differing: PoolPayload = {
      version: 1,
      entries: { syn_ka_beta: { tier: 'comfort' } },
    };
    const differingCode = encodePoolCodePure(differing, validHeroIds);
    act(() => {
      window.history.replaceState(null, '', `/#pool=${differingCode}`);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.location.hash).toBe('');
    expect(map.get(HERO_POOL_KEY)).toBe(rawBefore);

    // Manual load input accepts raw code or #pool= link
    fireEvent.click(screen.getByText('Hero Pool'));
    const codeInput = screen.getByLabelText('Load pool code') as HTMLInputElement;
    fireEvent.change(codeInput, { target: { value: `https://mahoraga.local/#pool=${differingCode}` } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Overwrite' }));
    expect(getStoredPool(map)).toEqual(differing);
    expect(codeInput.value).toBe('');
  });

  it('closes an open PoolOverwriteModal when a malformed or matching #pool= hashchange arrives', () => {
    const localPool: PoolPayload = {
      version: 1,
      entries: { syn_ka_alpha: { tier: 'main', wlDelta: 0.06 } },
    };
    const rawBefore = JSON.stringify(localPool);
    const differing: PoolPayload = {
      version: 1,
      entries: { syn_ka_beta: { tier: 'comfort' } },
    };
    const differingCode = encodePoolCodePure(differing, validHeroIds);
    const matchingHash = buildPoolShareHash(localPool.entries, validHeroIds);

    // (a) Malformed #pool= hashchange closes stale modal and surfaces error banner
    const storage1 = createMemoryStorage({ [HERO_POOL_KEY]: rawBefore });
    window.history.replaceState(null, '', `/#pool=${differingCode}`);
    const view1 = render(<App bundle={bundle} storage={storage1.backing} />);
    expect(screen.getByRole('dialog')).toBeTruthy();

    act(() => {
      window.history.replaceState(null, '', '/#pool=bad!char');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.location.hash).toBe('');
    expect(storage1.map.get(HERO_POOL_KEY)).toBe(rawBefore);
    expect(
      screen.getAllByRole('alert').some((el) => (el.textContent ?? '').includes('INVALID_CHARSET')),
    ).toBe(true);
    view1.unmount();

    // (b) Matching #pool= hashchange closes stale modal, shows status banner, and leaves pool untouched
    const storage2 = createMemoryStorage({ [HERO_POOL_KEY]: rawBefore });
    window.history.replaceState(null, '', `/#pool=${differingCode}`);
    render(<App bundle={bundle} storage={storage2.backing} />);
    expect(screen.getByRole('dialog')).toBeTruthy();

    act(() => {
      window.history.replaceState(null, '', `/${matchingHash}`);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.location.hash).toBe('');
    expect(storage2.map.get(HERO_POOL_KEY)).toBe(rawBefore);
    expect(storage2.setItemSpy).not.toHaveBeenCalledWith(HERO_POOL_KEY, expect.anything());
    expect(
      screen.getAllByRole('status').some((el) => /matches your current local pool/i.test(el.textContent ?? '')),
    ).toBe(true);
  });
});

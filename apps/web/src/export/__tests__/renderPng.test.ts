import { createElement } from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import type { ArchetypeId, DamageClass, DataBundle, Role } from '@mahoraga/data/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App, type AppProps } from '../../App.tsx';
import { createSyntheticWebBundle } from '../../data/fixtures/synthetic_web_bundle.ts';
import {
  getArchetypeBadgeSpec,
  getDamageClassBadgeSpec,
  getHeroBadgeSpec,
  getRoleBadgeSpec,
  renderArchetypeBadgeSvg,
  renderDamageClassBadgeSvg,
  renderHeroBadgeSvg,
  renderRoleBadgeSvg,
} from '../../graphics/svgBadges.ts';
import { createSafeStorage, type KeyValueStorage } from '../../store/storage.ts';
import {
  markLatestTelemetryLockExportedPng,
  readTelemetryEntries,
  recordTelemetryLock,
  TELEMETRY_ENABLED_KEY,
  TELEMETRY_ENTRIES_KEY,
  writeTelemetryEnabled,
} from '../../store/telemetry.ts';
import { useDraftStore } from '../../store/useDraftStore.ts';
import {
  CANVAS_FONT_SPECS,
  ensureCanvasFontsLoaded,
  NFR4_FOOTER_TEXT,
  PNG_HEIGHT,
  PNG_WIDTH,
  renderBlueprintPng,
  SYNTHETIC_WATERMARK_TEXT,
} from '../renderPng.ts';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createMemoryStorage(): {
  backing: KeyValueStorage;
  map: Map<string, string>;
} {
  const map = new Map<string, string>();
  const backing: KeyValueStorage = {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
  return { backing, map };
}

function cloneBundle(overrides: Partial<DataBundle> = {}): DataBundle {
  const base = createSyntheticWebBundle();
  return {
    ...base,
    heroes: { ...base.heroes },
    items: { ...base.items },
    emblems: { ...base.emblems },
    spells: { ...base.spells },
    overrides: { ...base.overrides },
    itemAffinity: { ...base.itemAffinity },
    rules: {
      rules: [...base.rules.rules],
      archetypeBaselineRules: { ...base.rules.archetypeBaselineRules },
    },
    ...overrides,
  };
}

interface RecordedFillText {
  text: string;
  x: number;
  y: number;
  font: string;
  fillStyle: string;
  textAlign: string;
}

class FakePath2D {
  readonly d: string;
  static created: string[] = [];

  constructor(path?: string | FakePath2D) {
    this.d = typeof path === 'string' ? path : path?.d ?? '';
    FakePath2D.created.push(this.d);
  }
}

interface CanvasMockState {
  width: number;
  height: number;
  fillTexts: RecordedFillText[];
  drawImageCalls: unknown[][];
  fillPathCalls: unknown[];
  strokePathCalls: unknown[];
  arcCalls: number;
  lineToCalls: number;
  setLineDashCalls: number[][];
  toBlobResult: Blob | null;
  toBlobError: Error | null;
  toDataUrlResult: string;
  contextUnavailable: boolean;
}

function createCanvasMock(overrides: Partial<CanvasMockState> = {}) {
  const state: CanvasMockState = {
    width: 0,
    height: 0,
    fillTexts: [],
    drawImageCalls: [],
    fillPathCalls: [],
    strokePathCalls: [],
    arcCalls: 0,
    lineToCalls: 0,
    setLineDashCalls: [],
    toBlobResult: new Blob(['fake-png-bytes'], { type: 'image/png' }),
    toBlobError: null,
    toDataUrlResult: 'data:image/png;base64,ZmFrZS1wbmctYnl0ZXM=',
    contextUnavailable: false,
    ...overrides,
  };

  let currentFont = '400 16px "Inter"';
  let currentFillStyle = '#000000';
  let currentTextAlign = 'left';

  const ctx = {
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(() => {
      state.lineToCalls += 1;
    }),
    quadraticCurveTo: vi.fn(),
    arc: vi.fn(() => {
      state.arcCalls += 1;
    }),
    arcTo: vi.fn(),
    rect: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    setLineDash: vi.fn((dash: number[]) => {
      state.setLineDashCalls.push(dash);
    }),
    fill: vi.fn((path?: unknown) => {
      if (path !== undefined) {
        state.fillPathCalls.push(path);
      }
    }),
    stroke: vi.fn((path?: unknown) => {
      if (path !== undefined) {
        state.strokePathCalls.push(path);
      }
    }),
    measureText: vi.fn((text: string) => ({
      width: text.length * 10,
    })),
    fillText: vi.fn((text: string, x: number, y: number) => {
      state.fillTexts.push({
        text: String(text),
        x,
        y,
        font: currentFont,
        fillStyle: currentFillStyle,
        textAlign: currentTextAlign,
      });
    }),
    drawImage: vi.fn((...args: unknown[]) => {
      state.drawImageCalls.push(args);
    }),
    get font() {
      return currentFont;
    },
    set font(value: string) {
      currentFont = value;
    },
    get fillStyle() {
      return currentFillStyle;
    },
    set fillStyle(value: string) {
      currentFillStyle = value;
    },
    get strokeStyle() {
      return '#ffffff';
    },
    set strokeStyle(_value: string) {},
    get lineWidth() {
      return 1;
    },
    set lineWidth(_value: number) {},
    get lineCap() {
      return 'butt';
    },
    set lineCap(_value: string) {},
    get lineJoin() {
      return 'miter';
    },
    set lineJoin(_value: string) {},
    get globalAlpha() {
      return 1;
    },
    set globalAlpha(_value: number) {},
    get textAlign() {
      return currentTextAlign;
    },
    set textAlign(value: string) {
      currentTextAlign = value;
    },
    get textBaseline() {
      return 'alphabetic';
    },
    set textBaseline(_value: string) {},
  };

  const getContextSpy = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockImplementation(function mockGetContext(this: HTMLCanvasElement, contextId: string) {
      if (contextId !== '2d' || state.contextUnavailable) {
        return null;
      }
      state.width = this.width;
      state.height = this.height;
      return ctx as unknown as CanvasRenderingContext2D;
    });

  const toBlobSpy = vi
    .spyOn(HTMLCanvasElement.prototype, 'toBlob')
    .mockImplementation(function mockToBlob(this: HTMLCanvasElement, callback: BlobCallback) {
      state.width = this.width;
      state.height = this.height;
      if (state.toBlobError !== null) {
        throw state.toBlobError;
      }
      callback(state.toBlobResult);
    });

  const toDataUrlSpy = vi
    .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
    .mockImplementation(function mockToDataUrl(this: HTMLCanvasElement) {
      state.width = this.width;
      state.height = this.height;
      return state.toDataUrlResult;
    });

  return { state, ctx, getContextSpy, toBlobSpy, toDataUrlSpy };
}

function makeFontsMock(options?: {
  ready?: Promise<unknown>;
  load?: (spec: string) => Promise<unknown>;
}) {
  const ready = options?.ready ?? Promise.resolve();
  const load = vi.fn(options?.load ?? (() => Promise.resolve([])));
  return { ready, load };
}

function lockSyntheticDraft(options?: { role?: 'Gold' | 'Roam'; heroQuery?: string; enemies?: string[] }) {
  const role = options?.role ?? 'Gold';
  const heroQuery = options?.heroQuery ?? 'ka1';
  const enemies = options?.enemies ?? ['ka2', 'ka3'];

  if (role !== 'Gold') {
    fireEvent.click(screen.getByRole('button', { name: role }));
  }
  const search = screen.getByLabelText(/Search for/i);
  fireEvent.change(search, { target: { value: heroQuery } });
  fireEvent.keyDown(search, { key: 'Enter' });
  for (const enemy of enemies) {
    fireEvent.change(search, { target: { value: enemy } });
    fireEvent.keyDown(search, { key: 'Enter' });
  }
  fireEvent.click(screen.getByRole('button', { name: 'Lock Blueprint' }));
}

describe('Slice 23 — 9:16 PNG share card', () => {
  const originalPath2D = (globalThis as { Path2D?: unknown }).Path2D;
  const originalImage = globalThis.Image;
  const originalFontsDescriptor = Object.getOwnPropertyDescriptor(document, 'fonts');
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const originalShareDescriptor = Object.getOwnPropertyDescriptor(navigator, 'share');
  const originalCanShareDescriptor = Object.getOwnPropertyDescriptor(navigator, 'canShare');

  beforeEach(() => {
    FakePath2D.created = [];
    Object.defineProperty(globalThis, 'Path2D', {
      configurable: true,
      writable: true,
      value: FakePath2D,
    });
    const fontsMock = makeFontsMock();
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: fontsMock,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    if (originalPath2D === undefined) {
      delete (globalThis as { Path2D?: unknown }).Path2D;
    } else {
      Object.defineProperty(globalThis, 'Path2D', {
        configurable: true,
        writable: true,
        value: originalPath2D,
      });
    }
    Object.defineProperty(globalThis, 'Image', {
      configurable: true,
      writable: true,
      value: originalImage,
    });
    if (originalFontsDescriptor) {
      Object.defineProperty(document, 'fonts', originalFontsDescriptor);
    } else {
      delete (document as { fonts?: unknown }).fonts;
    }
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: originalCreateObjectURL,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: originalRevokeObjectURL,
    });
    if (originalShareDescriptor) {
      Object.defineProperty(navigator, 'share', originalShareDescriptor);
    } else {
      delete (navigator as { share?: unknown }).share;
    }
    if (originalCanShareDescriptor) {
      Object.defineProperty(navigator, 'canShare', originalCanShareDescriptor);
    } else {
      delete (navigator as { canShare?: unknown }).canShare;
    }
  });

  it('keeps SVG badge outputs byte-for-byte identical and exposes reusable geometry/palette specs', () => {
    expect(
      renderHeroBadgeSvg({
        id: 'syn_ka_alpha',
        name: 'Kael-Syn',
        iconSlug: 'syn_ka_alpha',
        archetypeId: 'mm_trinity',
        damageClass: 'physical',
        role: 'gold',
        size: 56,
      }),
    ).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="56" height="56" role="img" aria-label="Kael-Syn badge"><polygon points="18,6 46,6 58,18 58,46 46,58 18,58 6,46 6,18" fill="hsl(10, 38%, 14%)" stroke="hsl(10, 78%, 62%)" stroke-width="2.5"/><circle cx="32" cy="32" r="21" fill="none" stroke="hsl(84, 75%, 64%)" stroke-width="1.2" stroke-opacity="0.65"/><circle cx="32" cy="11" r="2" fill="hsl(84, 82%, 68%)"/><text x="32" y="39" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="20" font-weight="700" letter-spacing="1" fill="#f1f5f9">KS</text></svg>',
    );

    expect(
      renderHeroBadgeSvg({
        id: 'syn_ka_gamma',
        name: 'Kavi-Syn',
        iconSlug: 'syn_ka_gamma',
        archetypeId: 'assassin_phys_pen',
        damageClass: 'physical',
        role: 'jungle',
        size: 56,
      }),
    ).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="56" height="56" role="img" aria-label="Kavi-Syn badge"><polygon points="32,4 56,16 56,48 32,60 8,48 8,16" fill="hsl(156, 38%, 14%)" stroke="hsl(156, 78%, 62%)" stroke-width="2.5"/><circle cx="32" cy="32" r="21" fill="none" stroke="hsl(260, 75%, 64%)" stroke-width="1.2" stroke-opacity="0.65"/><circle cx="32" cy="11" r="3" fill="hsl(260, 82%, 68%)"/><text x="32" y="39" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="20" font-weight="700" letter-spacing="1" fill="#f1f5f9">KS</text></svg>',
    );

    expect(renderRoleBadgeSvg('gold', 24)).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="24" height="24" role="img" aria-label="Gold role"><rect x="6" y="6" width="52" height="52" rx="14" fill="#131a26" stroke="#f59e0b" stroke-width="2.2" stroke-opacity="0.85"/><polygon points="32,14 48,32 32,50 16,32" fill="#f59e0b" fill-opacity="0.22" stroke="#f59e0b" stroke-width="2.5" stroke-linejoin="round"/><polygon points="32,22 40,32 32,42 24,32" fill="#fbbf24"/></svg>',
    );

    expect(renderRoleBadgeSvg('exp', 24)).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="24" height="24" role="img" aria-label="Exp role"><rect x="6" y="6" width="52" height="52" rx="14" fill="#131a26" stroke="#fb7185" stroke-width="2.2" stroke-opacity="0.85"/><path d="M18 16 L46 16 L46 31 L32 48 L18 31 Z" fill="#fb7185" fill-opacity="0.2" stroke="#fb7185" stroke-width="2.5" stroke-linejoin="round"/><path d="M23 26 L32 35 L41 26" fill="none" stroke="#fecdd3" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    );

    expect(renderRoleBadgeSvg('roam', 24)).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="24" height="24" role="img" aria-label="Roam role"><rect x="6" y="6" width="52" height="52" rx="14" fill="#131a26" stroke="#a78bfa" stroke-width="2.2" stroke-opacity="0.85"/><path d="M32 14 L48 21 L45 38 L32 50 L19 38 L16 21 Z" fill="#a78bfa" fill-opacity="0.2" stroke="#a78bfa" stroke-width="2.5" stroke-linejoin="round"/><path d="M32 23 V41 M23 32 H41" stroke="#ddd6fe" stroke-width="2.6" stroke-linecap="round"/></svg>',
    );

    expect(renderDamageClassBadgeSvg('physical', 20)).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="20" height="20" role="img" aria-label="Physical damage"><rect x="6" y="6" width="52" height="52" rx="14" fill="#131a26" stroke="#f97316" stroke-width="2.2" stroke-opacity="0.85"/><polygon points="32,12 37,37 32,42 27,37" fill="#f97316" fill-opacity="0.28" stroke="#f97316" stroke-width="2.2" stroke-linejoin="round"/><line x1="22" y1="39" x2="42" y2="39" stroke="#fdba74" stroke-width="2.6" stroke-linecap="round"/><line x1="32" y1="40" x2="32" y2="50" stroke="#fdba74" stroke-width="2.8" stroke-linecap="round"/></svg>',
    );

    expect(renderArchetypeBadgeSvg('mm_trinity', 24)).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="24" height="24" role="img" aria-label="Marksman trinity archetype"><rect x="6" y="6" width="52" height="52" rx="14" fill="#131a26" stroke="#f59e0b" stroke-width="2.2" stroke-opacity="0.85"/><path d="M18 42 L26 22 L34 42 M26 42 L34 22 L42 42 M34 42 L42 22 L48 37" fill="none" stroke="#f59e0b" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    );

    expect(renderArchetypeBadgeSvg('mm_caster_pen', 24)).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="24" height="24" role="img" aria-label="Marksman caster pen archetype"><rect x="6" y="6" width="52" height="52" rx="14" fill="#131a26" stroke="#f97316" stroke-width="2.2" stroke-opacity="0.85"/><circle cx="32" cy="32" r="12" fill="none" stroke="#f97316" stroke-width="2.2" stroke-dasharray="6 4"/><path d="M15 47 L47 17 M37 17 H47 V27" fill="none" stroke="#fdba74" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    );

    expect(renderRoleBadgeSvg('__proto__' as Role)).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="Role: __proto__"><rect x="6" y="6" width="52" height="52" rx="14" fill="#131a26" stroke="#94a3b8" stroke-width="2.2" stroke-opacity="0.85"/><circle cx="32" cy="32" r="10" fill="none" stroke="#94a3b8" stroke-width="2.5"/><circle cx="32" cy="32" r="3" fill="#94a3b8"/></svg>',
    );

    expect(
      renderHeroBadgeSvg({
        id: 'id" onerror="x',
        name: '<script>alert(1)</script>" onload="boom()&\'x\'',
        iconSlug: 'malicious',
      }),
    ).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="&lt;script&gt;alert(1)&lt;/script&gt;&quot; onload=&quot;boom()&amp;&#39;x&#39; badge"><polygon points="32,4 56,16 56,48 32,60 8,48 8,16" fill="hsl(83, 38%, 14%)" stroke="hsl(83, 78%, 62%)" stroke-width="2.5"/><circle cx="32" cy="32" r="21" fill="none" stroke="hsl(214, 75%, 64%)" stroke-width="1.2" stroke-opacity="0.65"/><circle cx="32" cy="11" r="2" fill="hsl(214, 82%, 68%)"/><text x="32" y="39" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="20" font-weight="700" letter-spacing="1" fill="#f1f5f9">&lt;O</text></svg>',
    );

    const heroSpec = getHeroBadgeSpec({
      id: 'id" onerror="x',
      name: '<script>alert(1)</script>" onload="boom()&\'x\'',
      iconSlug: 'malicious',
    });
    expect(heroSpec.kind).toBe('hero');
    expect(heroSpec.viewBoxSize).toBe(64);
    expect(heroSpec.monogram).toBe('<O');
    expect(heroSpec.ops.length).toBeGreaterThanOrEqual(3);

    expect(getRoleBadgeSpec('gold').accent).toBe('#f59e0b');
    expect(getDamageClassBadgeSpec('magic').accent).toBe('#818cf8');
    expect(getArchetypeBadgeSpec('tank_roam').accent).toBe('#2dd4bf');

    // Prototype-key lookups must resolve cleanly to fallback glyph specs.
    for (const protoKey of ['__proto__', 'constructor', 'toString']) {
      expect(getRoleBadgeSpec(protoKey as Role).accent).toBe('#94a3b8');
      expect(getDamageClassBadgeSpec(protoKey as DamageClass).accent).toBe('#94a3b8');
      expect(getArchetypeBadgeSpec(protoKey as ArchetypeId).accent).toBe('#94a3b8');
    }
  });

  it('awaits document.fonts.ready and every CANVAS_FONT_SPECS load promise before the first fillText call', async () => {
    const readyDeferred = createDeferred<void>();
    const loadDeferreds = new Map<string, Deferred<unknown>>();
    const requestedSpecs: string[] = [];

    const fontsMock = makeFontsMock({
      ready: readyDeferred.promise,
      load: (spec: string) => {
        requestedSpecs.push(spec);
        const deferred = createDeferred<unknown>();
        loadDeferreds.set(spec, deferred);
        return deferred.promise;
      },
    });
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: fontsMock,
    });

    const { state } = createCanvasMock();
    const bundle = createSyntheticWebBundle();

    const renderPromise = renderBlueprintPng({
      bundle,
      heroId: 'syn_ka_alpha',
      role: 'gold',
      enemyIds: ['syn_ka_beta', 'syn_ka_gamma'],
      laneOpponentId: 'syn_ka_beta',
      laneOpponentSource: 'explicit',
      isSynthetic: true,
    });

    // Ready pending -> no load calls, zero fillText calls.
    await Promise.resolve();
    expect(fontsMock.load).not.toHaveBeenCalled();
    expect(state.fillTexts).toHaveLength(0);

    // Resolve ready -> every spec requested, still zero fillText calls.
    readyDeferred.resolve(undefined);
    await waitFor(() => {
      expect(requestedSpecs).toEqual([...CANVAS_FONT_SPECS]);
    });
    expect(CANVAS_FONT_SPECS.some((s) => s.includes('Inter') && s.includes('400'))).toBe(true);
    expect(CANVAS_FONT_SPECS.some((s) => s.includes('Inter') && s.includes('600'))).toBe(true);
    expect(CANVAS_FONT_SPECS.some((s) => s.includes('Inter') && s.includes('700'))).toBe(true);
    expect(CANVAS_FONT_SPECS.some((s) => s.includes('JetBrains Mono') && s.includes('400'))).toBe(true);
    expect(CANVAS_FONT_SPECS.some((s) => s.includes('JetBrains Mono') && s.includes('600'))).toBe(true);
    expect(CANVAS_FONT_SPECS.some((s) => s.includes('JetBrains Mono') && s.includes('700'))).toBe(true);
    expect(state.fillTexts).toHaveLength(0);

    // Resolve all but the last font -> still zero fillText calls.
    const lastSpec = requestedSpecs[requestedSpecs.length - 1]!;
    for (const spec of requestedSpecs.slice(0, -1)) {
      loadDeferreds.get(spec)!.resolve([]);
    }
    await Promise.resolve();
    await Promise.resolve();
    expect(state.fillTexts).toHaveLength(0);

    // Resolve final font -> rendering completes and fillText runs.
    loadDeferreds.get(lastSpec)!.resolve([]);
    const rendered = await renderPromise;
    expect(rendered.width).toBe(PNG_WIDTH);
    expect(rendered.height).toBe(PNG_HEIGHT);
    expect(state.fillTexts.length).toBeGreaterThan(0);

    // Direct helper check succeeds cleanly when fonts resolve.
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: makeFontsMock(),
    });
    await expect(ensureCanvasFontsLoaded()).resolves.toBeUndefined();
  });

  it('renders exact 1080x1920 pure Canvas 2D with Path2D, zero Image/SVG drawImage, verbatim NFR-4 footer, and conditional synthetic watermark', async () => {
    Object.defineProperty(globalThis, 'Image', {
      configurable: true,
      writable: true,
      value: class ForbiddenImage {
        constructor() {
          throw new Error('new Image() must not be used in Canvas 2D PNG export');
        }
      },
    });

    const bundle = createSyntheticWebBundle();
    const { state, ctx } = createCanvasMock();

    const syntheticResult = await renderBlueprintPng({
      bundle,
      heroId: 'syn_ka_alpha',
      role: 'gold',
      enemyIds: ['syn_ka_beta', 'syn_ka_gamma', 'syn_ka_delta', 'syn_ka_epsilon'],
      laneOpponentId: 'syn_ka_beta',
      laneOpponentSource: 'inferred',
      isSynthetic: true,
    });

    expect(syntheticResult.width).toBe(1080);
    expect(syntheticResult.height).toBe(1920);
    expect(state.width).toBe(1080);
    expect(state.height).toBe(1920);
    expect(syntheticResult.fileName).toMatch(/\.png$/);
    expect(syntheticResult.blob.type).toBe('image/png');
    expect(state.drawImageCalls).toHaveLength(0);
    expect(FakePath2D.created.length).toBeGreaterThan(0);
    expect(state.fillPathCalls.length + state.strokePathCalls.length).toBeGreaterThan(0);

    const allSyntheticText = state.fillTexts.map((entry) => entry.text).join(' ');
    expect(allSyntheticText).toContain(SYNTHETIC_WATERMARK_TEXT);
    const carryHeading = state.fillTexts.find((entry) => entry.text === 'TARGET PRIORITY');
    expect(carryHeading).toBeDefined();
    expect(carryHeading!.x + ctx.measureText(carryHeading!.text).width).toBeLessThanOrEqual(
      PNG_WIDTH - 60,
    );
    expect(allSyntheticText).not.toContain('Target Priority');
    expect(allSyntheticText).toContain('1.');
    // Footer text drawn verbatim (wrapped lines joined with spaces match verbatim NFR-4 text).
    const footerSlice = state.fillTexts
      .filter((entry) => entry.y >= PNG_HEIGHT - 160)
      .map((entry) => entry.text)
      .join(' ');
    expect(footerSlice).toBe(NFR4_FOOTER_TEXT);
    expect(footerSlice).toContain('©');

    // Non-synthetic bundle omits synthetic watermark.
    state.fillTexts.length = 0;
    const realBundle = cloneBundle({ patch: '2.2.38' });
    await renderBlueprintPng({
      bundle: realBundle,
      heroId: 'syn_tank_roam',
      role: 'roam',
      enemyIds: ['syn_ka_beta'],
      laneOpponentId: null,
      laneOpponentSource: null,
      isSynthetic: false,
    });
    const allRealText = state.fillTexts.map((entry) => entry.text).join(' ');
    expect(allRealText).not.toContain(SYNTHETIC_WATERMARK_TEXT);
    const tankHeading = state.fillTexts.find(
      (entry) => entry.text === 'PRIORITY CC / PEEL TARGETS',
    );
    expect(tankHeading).toBeDefined();
    expect(tankHeading!.x + ctx.measureText(tankHeading!.text).width).toBeLessThanOrEqual(
      PNG_WIDTH - 60,
    );
    expect(allRealText).not.toContain('Priority CC / Peel Targets');
    expect(allRealText).toContain('v2.2.38');
  });

  it('draws deterministically across 0 through 5 enemies and rejects cleanly on null blob, missing context, or SecurityError', async () => {
    const bundle = createSyntheticWebBundle();
    const allEnemyPool = [
      'syn_ka_beta',
      'syn_ka_gamma',
      'syn_ka_delta',
      'syn_ka_epsilon',
      'syn_tank_roam',
    ];

    for (let count = 0; count <= 5; count += 1) {
      const mockA = createCanvasMock();
      await renderBlueprintPng({
        bundle,
        heroId: 'syn_ka_alpha',
        role: 'gold',
        enemyIds: allEnemyPool.slice(0, count),
        laneOpponentId: null,
        laneOpponentSource: null,
        isSynthetic: true,
      });
      const snapshotA = [...mockA.state.fillTexts];
      mockA.getContextSpy.mockRestore();
      mockA.toBlobSpy.mockRestore();
      mockA.toDataUrlSpy.mockRestore();

      const mockB = createCanvasMock();
      await renderBlueprintPng({
        bundle,
        heroId: 'syn_ka_alpha',
        role: 'gold',
        enemyIds: allEnemyPool.slice(0, count),
        laneOpponentId: null,
        laneOpponentSource: null,
        isSynthetic: true,
      });
      const snapshotB = [...mockB.state.fillTexts];
      mockB.getContextSpy.mockRestore();
      mockB.toBlobSpy.mockRestore();
      mockB.toDataUrlSpy.mockRestore();

      expect(snapshotA).toEqual(snapshotB);
      if (count === 0) {
        expect(snapshotA.map((t) => t.text).join(' ')).toContain(
          'Select enemy heroes to compute priority targets.',
        );
      }
      for (const entry of snapshotA) {
        expect(entry.y).toBeGreaterThanOrEqual(0);
        expect(entry.y).toBeLessThanOrEqual(PNG_HEIGHT);
      }
    }

    createCanvasMock({ contextUnavailable: true });
    await expect(
      renderBlueprintPng({
        bundle,
        heroId: 'syn_ka_alpha',
        role: 'gold',
        enemyIds: [],
        laneOpponentId: null,
        laneOpponentSource: null,
        isSynthetic: true,
      }),
    ).rejects.toThrow(/2D context/i);
    vi.restoreAllMocks();

    createCanvasMock({ toBlobResult: null });
    await expect(
      renderBlueprintPng({
        bundle,
        heroId: 'syn_ka_alpha',
        role: 'gold',
        enemyIds: [],
        laneOpponentId: null,
        laneOpponentSource: null,
        isSynthetic: true,
      }),
    ).rejects.toThrow(/blob/i);
    vi.restoreAllMocks();

    const secErr = new Error('Tainted canvases may not be exported.');
    secErr.name = 'SecurityError';
    createCanvasMock({ toBlobError: secErr });
    await expect(
      renderBlueprintPng({
        bundle,
        heroId: 'syn_ka_alpha',
        role: 'gold',
        enemyIds: [],
        laneOpponentId: null,
        laneOpponentSource: null,
        isSynthetic: true,
      }),
    ).rejects.toThrow(/Tainted/i);
  });

  it('updates exportedPng in-place on markLatestTelemetryLockExportedPng and useDraftStore.markExportedPng', () => {
    const { backing, map } = createMemoryStorage();
    const storage = createSafeStorage(backing);
    const setItemSpy = vi.spyOn(storage, 'setItem');

    // Disabled telemetry -> no-op.
    expect(markLatestTelemetryLockExportedPng(storage)).toEqual([]);
    expect(setItemSpy).not.toHaveBeenCalled();

    // Enabled telemetry with empty entries -> no-op.
    writeTelemetryEnabled(storage, true);
    setItemSpy.mockClear();
    expect(markLatestTelemetryLockExportedPng(storage)).toEqual([]);
    expect(setItemSpy).not.toHaveBeenCalled();

    // Multiple locks -> only last entry flips to true, length unchanged.
    recordTelemetryLock(storage, {
      nowMs: 1_700_000_000_000,
      lockDurationMs: 5000,
      selectionCount: 3,
      undoCount: 0,
      exportedPng: false,
    });
    recordTelemetryLock(storage, {
      nowMs: 1_700_000_010_000,
      lockDurationMs: 6000,
      selectionCount: 4,
      undoCount: 1,
      exportedPng: false,
    });
    setItemSpy.mockClear();

    const updated = markLatestTelemetryLockExportedPng(storage);
    expect(updated).toHaveLength(2);
    expect(updated[0]?.exportedPng).toBe(false);
    expect(updated[1]?.exportedPng).toBe(true);
    expect(setItemSpy).toHaveBeenCalledTimes(1);

    // Already true -> no-op (no duplicate rewrite).
    setItemSpy.mockClear();
    const again = markLatestTelemetryLockExportedPng(storage);
    expect(again).toHaveLength(2);
    expect(again[1]?.exportedPng).toBe(true);
    expect(setItemSpy).not.toHaveBeenCalled();

    // Disabled after recording -> no-op even when latest is false.
    writeTelemetryEnabled(storage, false);
    map.set(
      TELEMETRY_ENTRIES_KEY,
      JSON.stringify([
        {
          dayBucket: '2026-01-01',
          mode: 'fast',
          lockDurationMs: 1000,
          selectionCount: 2,
          undoCount: 0,
          exportedPng: false,
        },
      ]),
    );
    setItemSpy.mockClear();
    expect(markLatestTelemetryLockExportedPng(storage)[0]?.exportedPng).toBe(false);
    expect(setItemSpy).not.toHaveBeenCalled();

    // useDraftStore.markExportedPng respects phase, hasRecordedLock, and telemetryEnabled.
    const mem = createMemoryStorage();
    const bundle = createSyntheticWebBundle();
    const { result } = renderHook(() => useDraftStore({ bundle, storage: mem.backing }));

    act(() => {
      result.current.setTelemetryEnabled(true);
      result.current.selectHeroForActiveSlot('syn_ka_alpha');
    });
    expect(result.current.markExportedPng()).toBe(false);

    act(() => {
      result.current.lockBlueprint();
    });
    expect(result.current.telemetryEntries).toHaveLength(1);
    expect(result.current.telemetryEntries[0]?.exportedPng).toBe(false);

    act(() => {
      result.current.markExportedPng();
    });
    expect(result.current.telemetryEntries).toHaveLength(1);
    expect(result.current.telemetryEntries[0]?.exportedPng).toBe(true);
    expect(readTelemetryEntries(createSafeStorage(mem.backing))[0]?.exportedPng).toBe(true);
  });

  it('downloads PNG on desktop, flips exportedPng in-place, and avoids duplicate telemetry lock entries', async () => {
    createCanvasMock();
    const bundle = createSyntheticWebBundle();
    const { backing, map } = createMemoryStorage();
    map.set(TELEMETRY_ENABLED_KEY, 'true');

    const createdUrls: string[] = [];
    const revokedUrls: string[] = [];
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => {
        const url = `blob:desktop-${createdUrls.length + 1}`;
        createdUrls.push(url);
        return url;
      }),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn((url: string) => {
        revokedUrls.push(url);
      }),
    });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    render(createElement<AppProps>(App, { bundle, storage: backing }));
    lockSyntheticDraft();

    const entriesBefore = readTelemetryEntries(createSafeStorage(backing));
    expect(entriesBefore).toHaveLength(1);
    expect(entriesBefore[0]?.exportedPng).toBe(false);

    const blueprint = screen.getByRole('region', { name: 'Blueprint Card' });
    fireEvent.click(within(blueprint).getByRole('button', { name: 'Save 9:16 PNG' }));

    await waitFor(() => {
      expect(clickSpy).toHaveBeenCalledTimes(1);
    });
    expect(createdUrls).toHaveLength(1);

    const entriesAfter = readTelemetryEntries(createSafeStorage(backing));
    expect(entriesAfter).toHaveLength(1);
    expect(entriesAfter[0]?.exportedPng).toBe(true);
    expect(within(blueprint).getByText(/Saved mahoraga-.*\.png/i)).toBeTruthy();

    // Unmount cleans up the scheduled download object URL immediately.
    cleanup();
    expect(revokedUrls).toContain(createdUrls[0]!);
  });

  it('uses fresh-gesture [Share] flow on iOS Share Sheet and handles resolve, AbortError, and NotAllowedError', async () => {
    createCanvasMock({
      toDataUrlResult: 'data:image/png;base64,SU9TLUZBTExCQUNL',
    });
    const bundle = createSyntheticWebBundle();

    const canShareMock = vi.fn(() => true);
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: canShareMock,
    });

    // 1) Resolved share -> exportedPng flips to true only after [Share] resolves.
    const shareDeferred = createDeferred<void>();
    const shareMock = vi.fn(() => shareDeferred.promise);
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: shareMock,
    });

    const createdUrls: string[] = [];
    const revokedUrls: string[] = [];
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => {
        const url = `blob:ios-${createdUrls.length + 1}`;
        createdUrls.push(url);
        return url;
      }),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn((url: string) => {
        revokedUrls.push(url);
      }),
    });

    const mem1 = createMemoryStorage();
    mem1.map.set(TELEMETRY_ENABLED_KEY, 'true');
    const { unmount: unmount1 } = render(createElement<AppProps>(App, { bundle, storage: mem1.backing }));
    lockSyntheticDraft();

    const bp1 = screen.getByRole('region', { name: 'Blueprint Card' });
    fireEvent.click(within(bp1).getByRole('button', { name: 'Save 9:16 PNG' }));

    const shareBtn1 = await within(bp1).findByRole('button', { name: 'Share' });
    expect(within(bp1).getByRole('button', { name: 'Download PNG' })).toBeTruthy();
    expect(shareMock).not.toHaveBeenCalled();

    // Fresh gesture invokes navigator.share synchronously before any microtask.
    fireEvent.click(shareBtn1);
    expect(shareMock).toHaveBeenCalledTimes(1);
    const shareArg = (shareMock.mock.calls[0] as unknown as [ShareData])[0];
    expect(shareArg.files).toHaveLength(1);
    expect(shareArg.files?.[0]).toBeInstanceOf(File);
    expect(readTelemetryEntries(createSafeStorage(mem1.backing))[0]?.exportedPng).toBe(false);

    await act(async () => {
      shareDeferred.resolve(undefined);
      await shareDeferred.promise;
    });
    expect(readTelemetryEntries(createSafeStorage(mem1.backing))).toHaveLength(1);
    expect(readTelemetryEntries(createSafeStorage(mem1.backing))[0]?.exportedPng).toBe(true);
    expect(within(bp1).getByText(/Shared mahoraga-.*\.png/i)).toBeTruthy();
    expect(revokedUrls).toContain(createdUrls[0]!);
    unmount1();

    // 2) AbortError -> quiet no-op, no error, no fallback preview, exportedPng remains false.
    const abortErr = new Error('User cancelled share');
    abortErr.name = 'AbortError';
    const abortShareMock = vi.fn(() => Promise.reject(abortErr));
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: abortShareMock,
    });

    const mem2 = createMemoryStorage();
    mem2.map.set(TELEMETRY_ENABLED_KEY, 'true');
    const { unmount: unmount2 } = render(createElement<AppProps>(App, { bundle, storage: mem2.backing }));
    lockSyntheticDraft();

    const bp2 = screen.getByRole('region', { name: 'Blueprint Card' });
    fireEvent.click(within(bp2).getByRole('button', { name: 'Save 9:16 PNG' }));
    const shareBtn2 = await within(bp2).findByRole('button', { name: 'Share' });
    fireEvent.click(shareBtn2);

    await waitFor(() => {
      expect(abortShareMock).toHaveBeenCalledTimes(1);
    });
    // Flush rejection handler microtasks.
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(bp2.querySelector('.png-export-preview')).toBeNull();
    expect(within(bp2).queryByText(/Long-press the image/i)).toBeNull();
    expect(bp2.querySelector('[role="alert"]')).toBeNull();
    expect(readTelemetryEntries(createSafeStorage(mem2.backing))[0]?.exportedPng).toBe(false);
    unmount2();

    // 3) NotAllowedError -> inline data-URL <img> long-press fallback, exportedPng stays false until download.
    const notAllowedErr = new Error('Gesture expired');
    notAllowedErr.name = 'NotAllowedError';
    const deniedShareMock = vi.fn(() => Promise.reject(notAllowedErr));
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: deniedShareMock,
    });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    const mem3 = createMemoryStorage();
    mem3.map.set(TELEMETRY_ENABLED_KEY, 'true');
    render(createElement<AppProps>(App, { bundle, storage: mem3.backing }));
    lockSyntheticDraft();

    const bp3 = screen.getByRole('region', { name: 'Blueprint Card' });
    fireEvent.click(within(bp3).getByRole('button', { name: 'Save 9:16 PNG' }));
    const shareBtn3 = await within(bp3).findByRole('button', { name: 'Share' });
    fireEvent.click(shareBtn3);

    const caption = await within(bp3).findByText('Long-press the image to save to Photos');
    expect(caption).toBeTruthy();
    const previewImg = bp3.querySelector('.png-export-preview__img') as HTMLImageElement | null;
    expect(previewImg).not.toBeNull();
    expect(previewImg?.getAttribute('src')).toBe('data:image/png;base64,SU9TLUZBTExCQUNL');
    expect(readTelemetryEntries(createSafeStorage(mem3.backing))[0]?.exportedPng).toBe(false);

    fireEvent.click(within(bp3).getByRole('button', { name: 'Download PNG' }));
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(readTelemetryEntries(createSafeStorage(mem3.backing))[0]?.exportedPng).toBe(true);
  });

  it('invalidates prepared share state and revokes object URLs on blueprint change or unmount', async () => {
    createCanvasMock();
    const bundle = createSyntheticWebBundle();

    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: vi.fn(() => true),
    });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: vi.fn(() => Promise.resolve()),
    });

    const createdUrls: string[] = [];
    const revokedUrls: string[] = [];
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => {
        const url = `blob:invalidate-${createdUrls.length + 1}`;
        createdUrls.push(url);
        return url;
      }),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn((url: string) => {
        revokedUrls.push(url);
      }),
    });

    const mem = createMemoryStorage();
    const { unmount } = render(createElement<AppProps>(App, { bundle, storage: mem.backing }));
    lockSyntheticDraft();

    const blueprint = screen.getByRole('region', { name: 'Blueprint Card' });
    fireEvent.click(within(blueprint).getByRole('button', { name: 'Save 9:16 PNG' }));
    await within(blueprint).findByRole('button', { name: 'Share' });
    expect(createdUrls).toHaveLength(1);

    // Edit Draft changes phase -> revokes object URL and clears Share button.
    fireEvent.click(within(blueprint).getByRole('button', { name: 'Edit Draft' }));
    expect(revokedUrls).toContain(createdUrls[0]!);
    expect(within(blueprint).queryByRole('button', { name: 'Share' })).toBeNull();

    // Re-lock, prepare again, then unmount -> revokes second object URL.
    fireEvent.click(screen.getByRole('button', { name: 'Lock Blueprint' }));
    fireEvent.click(within(blueprint).getByRole('button', { name: 'Save 9:16 PNG' }));
    await within(blueprint).findByRole('button', { name: 'Share' });
    expect(createdUrls).toHaveLength(2);

    unmount();
    expect(revokedUrls).toContain(createdUrls[1]!);
  });
});

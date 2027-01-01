import type { ArchetypeId, DamageClass, Role } from '@mahoraga/data/types';

export interface HeroBadgeInput {
  id: string;
  name: string;
  iconSlug?: string;
  archetypeId?: ArchetypeId;
  damageClass?: DamageClass;
  role?: Role;
  size?: number;
}

export interface BadgeFillStyle {
  color: string;
  opacity?: number;
}

export interface BadgeStrokeStyle {
  color: string;
  width: number;
  opacity?: number;
  dashArray?: readonly number[];
  lineCap?: 'butt' | 'round' | 'square';
  lineJoin?: 'miter' | 'round' | 'bevel';
}

export interface BadgePolygonOp {
  kind: 'polygon';
  points: string;
  fill?: BadgeFillStyle | 'none';
  stroke?: BadgeStrokeStyle;
}

export interface BadgePathOp {
  kind: 'path';
  d: string;
  fill?: BadgeFillStyle | 'none';
  stroke?: BadgeStrokeStyle;
}

export interface BadgeCircleOp {
  kind: 'circle';
  cx: number;
  cy: number;
  r: number;
  fill?: BadgeFillStyle | 'none';
  stroke?: BadgeStrokeStyle;
}

export interface BadgeLineOp {
  kind: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stroke: BadgeStrokeStyle;
}

export interface BadgeRectOp {
  kind: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
  rx: number;
  fill?: BadgeFillStyle | 'none';
  stroke?: BadgeStrokeStyle;
}

export type BadgeDrawOp =
  | BadgePolygonOp
  | BadgePathOp
  | BadgeCircleOp
  | BadgeLineOp
  | BadgeRectOp;

export interface HeroBadgeSpec {
  kind: 'hero';
  viewBoxSize: 64;
  label: string;
  monogram: string;
  frameFill: string;
  frameStroke: string;
  accentStroke: string;
  pipFill: string;
  textColor: string;
  frame: BadgePolygonOp;
  ring: BadgeCircleOp;
  pip: BadgeCircleOp;
  ops: readonly BadgeDrawOp[];
}

export interface GlyphBadgeSpec {
  kind: 'glyph';
  viewBoxSize: 64;
  accent: string;
  label: string;
  frame: BadgeRectOp;
  ops: readonly BadgeDrawOp[];
}

const DEFAULT_SIZE = 64;
const MIN_SIZE = 16;
const MAX_SIZE = 512;
const VIEWBOX_SIZE = 64 as const;
const SVG_NS = 'http://www.w3.org/2000/svg';
const GLYPH_FRAME_FILL = '#131a26';
const HERO_TEXT_COLOR = '#f1f5f9';

function sanitizeSize(size: number | undefined): number {
  if (typeof size !== 'number' || !Number.isFinite(size) || size <= 0) {
    return DEFAULT_SIZE;
  }
  return Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(size)));
}

interface GlyphDef {
  accent: string;
  label: string;
  ops: readonly BadgeDrawOp[];
}

const FALLBACK_GLYPH: GlyphDef = {
  accent: '#94a3b8',
  label: 'Unknown',
  ops: [
    {
      kind: 'circle',
      cx: 32,
      cy: 32,
      r: 10,
      fill: 'none',
      stroke: { color: '#94a3b8', width: 2.5 },
    },
    { kind: 'circle', cx: 32, cy: 32, r: 3, fill: { color: '#94a3b8' } },
  ],
};

const ROLE_GLYPHS: Record<Role, GlyphDef> = {
  gold: {
    accent: '#f59e0b',
    label: 'Gold role',
    ops: [
      {
        kind: 'polygon',
        points: '32,14 48,32 32,50 16,32',
        fill: { color: '#f59e0b', opacity: 0.22 },
        stroke: { color: '#f59e0b', width: 2.5, lineJoin: 'round' },
      },
      {
        kind: 'polygon',
        points: '32,22 40,32 32,42 24,32',
        fill: { color: '#fbbf24' },
      },
    ],
  },
  mid: {
    accent: '#38bdf8',
    label: 'Mid role',
    ops: [
      {
        kind: 'path',
        d: 'M32 13 L39 27 L51 32 L39 37 L32 51 L25 37 L13 32 L25 27 Z',
        fill: { color: '#38bdf8', opacity: 0.22 },
        stroke: { color: '#38bdf8', width: 2.5, lineJoin: 'round' },
      },
      { kind: 'circle', cx: 32, cy: 32, r: 4, fill: { color: '#bae6fd' } },
    ],
  },
  exp: {
    accent: '#fb7185',
    label: 'Exp role',
    ops: [
      {
        kind: 'path',
        d: 'M18 16 L46 16 L46 31 L32 48 L18 31 Z',
        fill: { color: '#fb7185', opacity: 0.2 },
        stroke: { color: '#fb7185', width: 2.5, lineJoin: 'round' },
      },
      {
        kind: 'path',
        d: 'M23 26 L32 35 L41 26',
        fill: 'none',
        stroke: {
          color: '#fecdd3',
          width: 2.8,
          lineCap: 'round',
          lineJoin: 'round',
        },
      },
    ],
  },
  jungle: {
    accent: '#34d399',
    label: 'Jungle role',
    ops: [
      {
        kind: 'path',
        d: 'M20 46 L25 20 L29 31 L32 15 L35 31 L39 20 L44 46',
        fill: 'none',
        stroke: {
          color: '#34d399',
          width: 2.8,
          lineCap: 'round',
          lineJoin: 'round',
        },
      },
      {
        kind: 'line',
        x1: 20,
        y1: 48,
        x2: 44,
        y2: 48,
        stroke: { color: '#6ee7b7', width: 2, lineCap: 'round' },
      },
    ],
  },
  roam: {
    accent: '#a78bfa',
    label: 'Roam role',
    ops: [
      {
        kind: 'path',
        d: 'M32 14 L48 21 L45 38 L32 50 L19 38 L16 21 Z',
        fill: { color: '#a78bfa', opacity: 0.2 },
        stroke: { color: '#a78bfa', width: 2.5, lineJoin: 'round' },
      },
      {
        kind: 'path',
        d: 'M32 23 V41 M23 32 H41',
        stroke: { color: '#ddd6fe', width: 2.6, lineCap: 'round' },
      },
    ],
  },
};

const DAMAGE_CLASS_GLYPHS: Record<DamageClass, GlyphDef> = {
  physical: {
    accent: '#f97316',
    label: 'Physical damage',
    ops: [
      {
        kind: 'polygon',
        points: '32,12 37,37 32,42 27,37',
        fill: { color: '#f97316', opacity: 0.28 },
        stroke: { color: '#f97316', width: 2.2, lineJoin: 'round' },
      },
      {
        kind: 'line',
        x1: 22,
        y1: 39,
        x2: 42,
        y2: 39,
        stroke: { color: '#fdba74', width: 2.6, lineCap: 'round' },
      },
      {
        kind: 'line',
        x1: 32,
        y1: 40,
        x2: 32,
        y2: 50,
        stroke: { color: '#fdba74', width: 2.8, lineCap: 'round' },
      },
    ],
  },
  magic: {
    accent: '#818cf8',
    label: 'Magic damage',
    ops: [
      {
        kind: 'path',
        d: 'M32 13 L37 27 L51 32 L37 37 L32 51 L27 37 L13 32 L27 27 Z',
        fill: { color: '#818cf8', opacity: 0.24 },
        stroke: { color: '#818cf8', width: 2.2, lineJoin: 'round' },
      },
      {
        kind: 'circle',
        cx: 32,
        cy: 32,
        r: 5,
        fill: 'none',
        stroke: { color: '#c7d2fe', width: 2 },
      },
    ],
  },
  universal: {
    accent: '#2dd4bf',
    label: 'Universal damage',
    ops: [
      {
        kind: 'polygon',
        points: '32,14 48,23 48,41 32,50 16,41 16,23',
        fill: { color: '#2dd4bf', opacity: 0.18 },
        stroke: { color: '#2dd4bf', width: 2.2, lineJoin: 'round' },
      },
      {
        kind: 'circle',
        cx: 32,
        cy: 32,
        r: 7,
        fill: 'none',
        stroke: { color: '#99f6e4', width: 2 },
      },
      { kind: 'circle', cx: 32, cy: 32, r: 2.5, fill: { color: '#99f6e4' } },
    ],
  },
};

const ARCHETYPE_GLYPHS: Record<ArchetypeId, GlyphDef> = {
  mm_trinity: {
    accent: '#f59e0b',
    label: 'Marksman trinity archetype',
    ops: [
      {
        kind: 'path',
        d: 'M18 42 L26 22 L34 42 M26 42 L34 22 L42 42 M34 42 L42 22 L48 37',
        fill: 'none',
        stroke: {
          color: '#f59e0b',
          width: 2.5,
          lineCap: 'round',
          lineJoin: 'round',
        },
      },
    ],
  },
  mm_crit: {
    accent: '#fb923c',
    label: 'Marksman crit archetype',
    ops: [
      {
        kind: 'circle',
        cx: 32,
        cy: 32,
        r: 13,
        fill: 'none',
        stroke: { color: '#fb923c', width: 2.2 },
      },
      {
        kind: 'path',
        d: 'M32 13 V22 M32 42 V51 M13 32 H22 M42 32 H51',
        stroke: { color: '#fed7aa', width: 2.2, lineCap: 'round' },
      },
      {
        kind: 'polygon',
        points: '32,26 38,32 32,38 26,32',
        fill: { color: '#fb923c' },
      },
    ],
  },
  mm_caster_pen: {
    accent: '#f97316',
    label: 'Marksman caster pen archetype',
    ops: [
      {
        kind: 'circle',
        cx: 32,
        cy: 32,
        r: 12,
        fill: 'none',
        stroke: { color: '#f97316', width: 2.2, dashArray: [6, 4] },
      },
      {
        kind: 'path',
        d: 'M15 47 L47 17 M37 17 H47 V27',
        fill: 'none',
        stroke: {
          color: '#fdba74',
          width: 2.6,
          lineCap: 'round',
          lineJoin: 'round',
        },
      },
    ],
  },
  mm_magic_dps: {
    accent: '#38bdf8',
    label: 'Marksman magic dps archetype',
    ops: [
      {
        kind: 'circle',
        cx: 32,
        cy: 32,
        r: 14,
        fill: 'none',
        stroke: { color: '#38bdf8', width: 2 },
      },
      {
        kind: 'polygon',
        points: '24,41 33,19 31,32 41,25 32,45 34,33',
        fill: { color: '#7dd3fc' },
      },
    ],
  },
  mage_burst: {
    accent: '#a78bfa',
    label: 'Mage burst archetype',
    ops: [
      {
        kind: 'path',
        d: 'M32 12 L36 25 L49 18 L40 29 L52 32 L40 35 L49 46 L36 39 L32 52 L28 39 L15 46 L24 35 L12 32 L24 29 L15 18 L28 25 Z',
        fill: { color: '#a78bfa', opacity: 0.28 },
        stroke: { color: '#c4b5fd', width: 1.6, lineJoin: 'round' },
      },
    ],
  },
  mage_dps_burn: {
    accent: '#c084fc',
    label: 'Mage dps burn archetype',
    ops: [
      {
        kind: 'path',
        d: 'M32 13 C42 24 47 31 44 41 C41 48 36 51 32 51 C28 51 23 48 20 41 C17 31 24 26 28 20 C29 25 31 26 32 13 Z',
        fill: { color: '#c084fc', opacity: 0.24 },
        stroke: { color: '#c084fc', width: 2.2, lineJoin: 'round' },
      },
      {
        kind: 'polygon',
        points: '32,30 37,39 32,45 27,39',
        fill: { color: '#e9d5ff' },
      },
    ],
  },
  assassin_phys_pen: {
    accent: '#fb7185',
    label: 'Assassin physical pen archetype',
    ops: [
      {
        kind: 'path',
        d: 'M16 48 L43 16 L46 21 L23 47 Z',
        fill: { color: '#fb7185', opacity: 0.3 },
        stroke: { color: '#fb7185', width: 2, lineJoin: 'round' },
      },
      {
        kind: 'path',
        d: 'M22 48 L48 26 L44 20',
        fill: 'none',
        stroke: {
          color: '#fecdd3',
          width: 2.2,
          lineCap: 'round',
          lineJoin: 'round',
        },
      },
    ],
  },
  assassin_magic_dive: {
    accent: '#818cf8',
    label: 'Assassin magic dive archetype',
    ops: [
      {
        kind: 'path',
        d: 'M44 18 A15 15 0 1 0 44 46 A11 11 0 1 1 44 18 Z',
        fill: { color: '#818cf8', opacity: 0.28 },
        stroke: { color: '#818cf8', width: 2 },
      },
      {
        kind: 'polygon',
        points: '36,24 47,32 36,40 40,32',
        fill: { color: '#c7d2fe' },
      },
    ],
  },
  fighter_sustain: {
    accent: '#ef4444',
    label: 'Fighter sustain archetype',
    ops: [
      {
        kind: 'path',
        d: 'M18 16 H46 V32 C46 41 39 47 32 50 C25 47 18 41 18 32 Z',
        fill: { color: '#ef4444', opacity: 0.2 },
        stroke: { color: '#ef4444', width: 2.3, lineJoin: 'round' },
      },
      {
        kind: 'path',
        d: 'M32 23 V41 M25 32 H39',
        stroke: { color: '#fecaca', width: 3, lineCap: 'round' },
      },
    ],
  },
  fighter_burst: {
    accent: '#f43f5e',
    label: 'Fighter burst archetype',
    ops: [
      {
        kind: 'path',
        d: 'M16 20 L32 14 L48 20 L43 34 L32 29 L21 34 Z',
        fill: { color: '#f43f5e', opacity: 0.28 },
        stroke: { color: '#f43f5e', width: 2.2, lineJoin: 'round' },
      },
      {
        kind: 'line',
        x1: 32,
        y1: 29,
        x2: 32,
        y2: 50,
        stroke: { color: '#fda4af', width: 3, lineCap: 'round' },
      },
    ],
  },
  fighter_magic_bruiser: {
    accent: '#6366f1',
    label: 'Fighter magic bruiser archetype',
    ops: [
      {
        kind: 'polygon',
        points: '32,14 48,23 48,41 32,50 16,41 16,23',
        fill: { color: '#6366f1', opacity: 0.24 },
        stroke: { color: '#818cf8', width: 2.3, lineJoin: 'round' },
      },
      {
        kind: 'polygon',
        points: '32,22 40,32 32,42 24,32',
        fill: 'none',
        stroke: { color: '#c7d2fe', width: 2.2 },
      },
    ],
  },
  tank_roam: {
    accent: '#2dd4bf',
    label: 'Tank roam archetype',
    ops: [
      {
        kind: 'path',
        d: 'M17 17 H24 V22 H29 V17 H35 V22 H40 V17 H47 V33 C47 42 40 48 32 51 C24 48 17 42 17 33 Z',
        fill: { color: '#2dd4bf', opacity: 0.2 },
        stroke: { color: '#2dd4bf', width: 2.2, lineJoin: 'round' },
      },
      {
        kind: 'line',
        x1: 25,
        y1: 33,
        x2: 39,
        y2: 33,
        stroke: { color: '#99f6e4', width: 2.5, lineCap: 'round' },
      },
    ],
  },
  tank_jungle: {
    accent: '#34d399',
    label: 'Tank jungle archetype',
    ops: [
      {
        kind: 'path',
        d: 'M17 17 H47 V32 C47 41 40 47 32 50 C24 47 17 41 17 32 Z',
        fill: { color: '#34d399', opacity: 0.2 },
        stroke: { color: '#34d399', width: 2.2, lineJoin: 'round' },
      },
      {
        kind: 'path',
        d: 'M23 36 L28 24 L32 31 L36 24 L41 36',
        fill: 'none',
        stroke: {
          color: '#a7f3d0',
          width: 2.3,
          lineCap: 'round',
          lineJoin: 'round',
        },
      },
    ],
  },
  support_enchanter: {
    accent: '#22d3ee',
    label: 'Support enchanter archetype',
    ops: [
      {
        kind: 'path',
        d: 'M32 14 C38 22 38 30 32 36 C26 30 26 22 32 14 Z M15 36 C23 30 31 32 32 42 C24 44 18 42 15 36 Z M49 36 C41 30 33 32 32 42 C40 44 46 42 49 36 Z',
        fill: { color: '#22d3ee', opacity: 0.24 },
        stroke: { color: '#67e8f9', width: 2, lineJoin: 'round' },
      },
      { kind: 'circle', cx: 32, cy: 46, r: 3, fill: { color: '#cffafe' } },
    ],
  },
};

function getOwn<T>(record: Record<string, T>, key: string | undefined): T | undefined {
  if (key === undefined || !Object.hasOwn(record, key)) return undefined;
  return record[key];
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function serializePaintAttrs(
  fill: BadgeFillStyle | 'none' | undefined,
  stroke: BadgeStrokeStyle | undefined,
): string {
  let out = '';
  if (fill === 'none') {
    out += ' fill="none"';
  } else if (fill !== undefined) {
    out += ` fill="${fill.color}"`;
    if (fill.opacity !== undefined) {
      out += ` fill-opacity="${fill.opacity}"`;
    }
  }
  if (stroke !== undefined) {
    out += ` stroke="${stroke.color}" stroke-width="${stroke.width}"`;
    if (stroke.opacity !== undefined) {
      out += ` stroke-opacity="${stroke.opacity}"`;
    }
    if (stroke.dashArray !== undefined && stroke.dashArray.length > 0) {
      out += ` stroke-dasharray="${stroke.dashArray.join(' ')}"`;
    }
    if (stroke.lineCap !== undefined) {
      out += ` stroke-linecap="${stroke.lineCap}"`;
    }
    if (stroke.lineJoin !== undefined) {
      out += ` stroke-linejoin="${stroke.lineJoin}"`;
    }
  }
  return out;
}

function serializeOpSvg(op: BadgeDrawOp): string {
  switch (op.kind) {
    case 'polygon':
      return `<polygon points="${op.points}"${serializePaintAttrs(op.fill, op.stroke)}/>`;
    case 'path':
      return `<path d="${op.d}"${serializePaintAttrs(op.fill, op.stroke)}/>`;
    case 'circle':
      return `<circle cx="${op.cx}" cy="${op.cy}" r="${op.r}"${serializePaintAttrs(op.fill, op.stroke)}/>`;
    case 'line':
      return `<line x1="${op.x1}" y1="${op.y1}" x2="${op.x2}" y2="${op.y2}"${serializePaintAttrs(undefined, op.stroke)}/>`;
    case 'rect':
      return `<rect x="${op.x}" y="${op.y}" width="${op.width}" height="${op.height}" rx="${op.rx}"${serializePaintAttrs(op.fill, op.stroke)}/>`;
  }
}

function buildGlyphSpec(
  def: GlyphDef | undefined,
  rawKey: string,
  fallbackPrefix: string,
): GlyphBadgeSpec {
  const glyph = def ?? {
    ...FALLBACK_GLYPH,
    label: `${fallbackPrefix}: ${rawKey}`,
  };
  const frame: BadgeRectOp = {
    kind: 'rect',
    x: 6,
    y: 6,
    width: 52,
    height: 52,
    rx: 14,
    fill: { color: GLYPH_FRAME_FILL },
    stroke: { color: glyph.accent, width: 2.2, opacity: 0.85 },
  };
  return {
    kind: 'glyph',
    viewBoxSize: VIEWBOX_SIZE,
    accent: glyph.accent,
    label: glyph.label,
    frame,
    ops: [frame, ...glyph.ops],
  };
}

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function extractMonogram(name: string, fallback: string): string {
  const source = name.trim() || fallback.trim() || '?';
  const parts = source.split(/[\s_-]+/).filter((part) => part.length > 0);
  if (parts.length >= 2) {
    const first = Array.from(parts[0] ?? '')[0] ?? '';
    const second = Array.from(parts[1] ?? '')[0] ?? '';
    return `${first}${second}`.toUpperCase();
  }
  return Array.from(source).slice(0, 2).join('').toUpperCase();
}

function wrapSvg(size: number, ariaLabel: string, body: string): string {
  return `<svg xmlns="${SVG_NS}" viewBox="0 0 64 64" width="${size}" height="${size}" role="img" aria-label="${escapeXml(ariaLabel)}">${body}</svg>`;
}

export function getHeroBadgeSpec(input: HeroBadgeInput): HeroBadgeSpec {
  const seedKey = `${input.iconSlug || input.id}|${input.damageClass ?? ''}|${input.role ?? ''}|${input.archetypeId ?? ''}`;
  const hash = fnv1a32(seedKey);
  const hue = hash % 360;
  const accentHue = (hue + 48 + ((hash >>> 9) % 120)) % 360;
  const monogram = extractMonogram(input.name, input.id);
  const label = `${input.name.trim() || input.id} badge`;
  const frameFill = `hsl(${hue}, 38%, 14%)`;
  const frameStroke = `hsl(${hue}, 78%, 62%)`;
  const accentStroke = `hsl(${accentHue}, 75%, 64%)`;
  const pipFill = `hsl(${accentHue}, 82%, 68%)`;
  const framePoints =
    (hash >>> 16) % 2 === 0
      ? '32,4 56,16 56,48 32,60 8,48 8,16'
      : '18,6 46,6 58,18 58,46 46,58 18,58 6,46 6,18';
  const pipRadius = 2 + ((hash >>> 20) % 2);
  const frame: BadgePolygonOp = {
    kind: 'polygon',
    points: framePoints,
    fill: { color: frameFill },
    stroke: { color: frameStroke, width: 2.5 },
  };
  const ring: BadgeCircleOp = {
    kind: 'circle',
    cx: 32,
    cy: 32,
    r: 21,
    fill: 'none',
    stroke: { color: accentStroke, width: 1.2, opacity: 0.65 },
  };
  const pip: BadgeCircleOp = {
    kind: 'circle',
    cx: 32,
    cy: 11,
    r: pipRadius,
    fill: { color: pipFill },
  };
  return {
    kind: 'hero',
    viewBoxSize: VIEWBOX_SIZE,
    label,
    monogram,
    frameFill,
    frameStroke,
    accentStroke,
    pipFill,
    textColor: HERO_TEXT_COLOR,
    frame,
    ring,
    pip,
    ops: [frame, ring, pip],
  };
}

export function getRoleBadgeSpec(role: Role): GlyphBadgeSpec {
  return buildGlyphSpec(getOwn(ROLE_GLYPHS, role), String(role), 'Role');
}

export function getDamageClassBadgeSpec(damageClass: DamageClass): GlyphBadgeSpec {
  return buildGlyphSpec(
    getOwn(DAMAGE_CLASS_GLYPHS, damageClass),
    String(damageClass),
    'Damage class',
  );
}

export function getArchetypeBadgeSpec(archetypeId: ArchetypeId): GlyphBadgeSpec {
  return buildGlyphSpec(
    getOwn(ARCHETYPE_GLYPHS, archetypeId),
    String(archetypeId),
    'Archetype',
  );
}

export function renderHeroBadgeSvg(input: HeroBadgeInput): string {
  const spec = getHeroBadgeSpec(input);
  const body = `${spec.ops.map(serializeOpSvg).join('')}<text x="32" y="39" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="20" font-weight="700" letter-spacing="1" fill="${spec.textColor}">${escapeXml(spec.monogram)}</text>`;
  return wrapSvg(sanitizeSize(input.size), spec.label, body);
}

export function renderRoleBadgeSvg(role: Role, size?: number): string {
  const spec = getRoleBadgeSpec(role);
  return wrapSvg(sanitizeSize(size), spec.label, spec.ops.map(serializeOpSvg).join(''));
}

export function renderDamageClassBadgeSvg(
  damageClass: DamageClass,
  size?: number,
): string {
  const spec = getDamageClassBadgeSpec(damageClass);
  return wrapSvg(sanitizeSize(size), spec.label, spec.ops.map(serializeOpSvg).join(''));
}

export function renderArchetypeBadgeSvg(
  archetypeId: ArchetypeId,
  size?: number,
): string {
  const spec = getArchetypeBadgeSpec(archetypeId);
  return wrapSvg(sanitizeSize(size), spec.label, spec.ops.map(serializeOpSvg).join(''));
}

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

const DEFAULT_SIZE = 64;
const MIN_SIZE = 16;
const MAX_SIZE = 512;
const SVG_NS = 'http://www.w3.org/2000/svg';

function sanitizeSize(size: number | undefined): number {
  if (typeof size !== 'number' || !Number.isFinite(size) || size <= 0) {
    return DEFAULT_SIZE;
  }
  return Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(size)));
}

interface GlyphSpec {
  accent: string;
  label: string;
  shape: string;
}

const FALLBACK_GLYPH: GlyphSpec = {
  accent: '#94a3b8',
  label: 'Unknown',
  shape: '<circle cx="32" cy="32" r="10" fill="none" stroke="#94a3b8" stroke-width="2.5"/><circle cx="32" cy="32" r="3" fill="#94a3b8"/>',
};

const ROLE_GLYPHS: Record<Role, GlyphSpec> = {
  gold: {
    accent: '#f59e0b',
    label: 'Gold role',
    shape:
      '<polygon points="32,14 48,32 32,50 16,32" fill="#f59e0b" fill-opacity="0.22" stroke="#f59e0b" stroke-width="2.5" stroke-linejoin="round"/><polygon points="32,22 40,32 32,42 24,32" fill="#fbbf24"/>',
  },
  mid: {
    accent: '#38bdf8',
    label: 'Mid role',
    shape:
      '<path d="M32 13 L39 27 L51 32 L39 37 L32 51 L25 37 L13 32 L25 27 Z" fill="#38bdf8" fill-opacity="0.22" stroke="#38bdf8" stroke-width="2.5" stroke-linejoin="round"/><circle cx="32" cy="32" r="4" fill="#bae6fd"/>',
  },
  exp: {
    accent: '#fb7185',
    label: 'Exp role',
    shape:
      '<path d="M18 16 L46 16 L46 31 L32 48 L18 31 Z" fill="#fb7185" fill-opacity="0.2" stroke="#fb7185" stroke-width="2.5" stroke-linejoin="round"/><path d="M23 26 L32 35 L41 26" fill="none" stroke="#fecdd3" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  jungle: {
    accent: '#34d399',
    label: 'Jungle role',
    shape:
      '<path d="M20 46 L25 20 L29 31 L32 15 L35 31 L39 20 L44 46" fill="none" stroke="#34d399" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><line x1="20" y1="48" x2="44" y2="48" stroke="#6ee7b7" stroke-width="2" stroke-linecap="round"/>',
  },
  roam: {
    accent: '#a78bfa',
    label: 'Roam role',
    shape:
      '<path d="M32 14 L48 21 L45 38 L32 50 L19 38 L16 21 Z" fill="#a78bfa" fill-opacity="0.2" stroke="#a78bfa" stroke-width="2.5" stroke-linejoin="round"/><path d="M32 23 V41 M23 32 H41" stroke="#ddd6fe" stroke-width="2.6" stroke-linecap="round"/>',
  },
};

const DAMAGE_CLASS_GLYPHS: Record<DamageClass, GlyphSpec> = {
  physical: {
    accent: '#f97316',
    label: 'Physical damage',
    shape:
      '<polygon points="32,12 37,37 32,42 27,37" fill="#f97316" fill-opacity="0.28" stroke="#f97316" stroke-width="2.2" stroke-linejoin="round"/><line x1="22" y1="39" x2="42" y2="39" stroke="#fdba74" stroke-width="2.6" stroke-linecap="round"/><line x1="32" y1="40" x2="32" y2="50" stroke="#fdba74" stroke-width="2.8" stroke-linecap="round"/>',
  },
  magic: {
    accent: '#818cf8',
    label: 'Magic damage',
    shape:
      '<path d="M32 13 L37 27 L51 32 L37 37 L32 51 L27 37 L13 32 L27 27 Z" fill="#818cf8" fill-opacity="0.24" stroke="#818cf8" stroke-width="2.2" stroke-linejoin="round"/><circle cx="32" cy="32" r="5" fill="none" stroke="#c7d2fe" stroke-width="2"/>',
  },
  universal: {
    accent: '#2dd4bf',
    label: 'Universal damage',
    shape:
      '<polygon points="32,14 48,23 48,41 32,50 16,41 16,23" fill="#2dd4bf" fill-opacity="0.18" stroke="#2dd4bf" stroke-width="2.2" stroke-linejoin="round"/><circle cx="32" cy="32" r="7" fill="none" stroke="#99f6e4" stroke-width="2"/><circle cx="32" cy="32" r="2.5" fill="#99f6e4"/>',
  },
};

const ARCHETYPE_GLYPHS: Record<ArchetypeId, GlyphSpec> = {
  mm_trinity: {
    accent: '#f59e0b',
    label: 'Marksman trinity archetype',
    shape:
      '<path d="M18 42 L26 22 L34 42 M26 42 L34 22 L42 42 M34 42 L42 22 L48 37" fill="none" stroke="#f59e0b" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  mm_crit: {
    accent: '#fb923c',
    label: 'Marksman crit archetype',
    shape:
      '<circle cx="32" cy="32" r="13" fill="none" stroke="#fb923c" stroke-width="2.2"/><path d="M32 13 V22 M32 42 V51 M13 32 H22 M42 32 H51" stroke="#fed7aa" stroke-width="2.2" stroke-linecap="round"/><polygon points="32,26 38,32 32,38 26,32" fill="#fb923c"/>',
  },
  mm_caster_pen: {
    accent: '#f97316',
    label: 'Marksman caster pen archetype',
    shape:
      '<circle cx="32" cy="32" r="12" fill="none" stroke="#f97316" stroke-width="2.2" stroke-dasharray="6 4"/><path d="M15 47 L47 17 M37 17 H47 V27" fill="none" stroke="#fdba74" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  mm_magic_dps: {
    accent: '#38bdf8',
    label: 'Marksman magic dps archetype',
    shape:
      '<circle cx="32" cy="32" r="14" fill="none" stroke="#38bdf8" stroke-width="2"/><polygon points="24,41 33,19 31,32 41,25 32,45 34,33" fill="#7dd3fc"/>',
  },
  mage_burst: {
    accent: '#a78bfa',
    label: 'Mage burst archetype',
    shape:
      '<path d="M32 12 L36 25 L49 18 L40 29 L52 32 L40 35 L49 46 L36 39 L32 52 L28 39 L15 46 L24 35 L12 32 L24 29 L15 18 L28 25 Z" fill="#a78bfa" fill-opacity="0.28" stroke="#c4b5fd" stroke-width="1.6" stroke-linejoin="round"/>',
  },
  mage_dps_burn: {
    accent: '#c084fc',
    label: 'Mage dps burn archetype',
    shape:
      '<path d="M32 13 C42 24 47 31 44 41 C41 48 36 51 32 51 C28 51 23 48 20 41 C17 31 24 26 28 20 C29 25 31 26 32 13 Z" fill="#c084fc" fill-opacity="0.24" stroke="#c084fc" stroke-width="2.2" stroke-linejoin="round"/><polygon points="32,30 37,39 32,45 27,39" fill="#e9d5ff"/>',
  },
  assassin_phys_pen: {
    accent: '#fb7185',
    label: 'Assassin physical pen archetype',
    shape:
      '<path d="M16 48 L43 16 L46 21 L23 47 Z" fill="#fb7185" fill-opacity="0.3" stroke="#fb7185" stroke-width="2" stroke-linejoin="round"/><path d="M22 48 L48 26 L44 20" fill="none" stroke="#fecdd3" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  assassin_magic_dive: {
    accent: '#818cf8',
    label: 'Assassin magic dive archetype',
    shape:
      '<path d="M44 18 A15 15 0 1 0 44 46 A11 11 0 1 1 44 18 Z" fill="#818cf8" fill-opacity="0.28" stroke="#818cf8" stroke-width="2"/><polygon points="36,24 47,32 36,40 40,32" fill="#c7d2fe"/>',
  },
  fighter_sustain: {
    accent: '#ef4444',
    label: 'Fighter sustain archetype',
    shape:
      '<path d="M18 16 H46 V32 C46 41 39 47 32 50 C25 47 18 41 18 32 Z" fill="#ef4444" fill-opacity="0.2" stroke="#ef4444" stroke-width="2.3" stroke-linejoin="round"/><path d="M32 23 V41 M25 32 H39" stroke="#fecaca" stroke-width="3" stroke-linecap="round"/>',
  },
  fighter_burst: {
    accent: '#f43f5e',
    label: 'Fighter burst archetype',
    shape:
      '<path d="M16 20 L32 14 L48 20 L43 34 L32 29 L21 34 Z" fill="#f43f5e" fill-opacity="0.28" stroke="#f43f5e" stroke-width="2.2" stroke-linejoin="round"/><line x1="32" y1="29" x2="32" y2="50" stroke="#fda4af" stroke-width="3" stroke-linecap="round"/>',
  },
  fighter_magic_bruiser: {
    accent: '#6366f1',
    label: 'Fighter magic bruiser archetype',
    shape:
      '<polygon points="32,14 48,23 48,41 32,50 16,41 16,23" fill="#6366f1" fill-opacity="0.24" stroke="#818cf8" stroke-width="2.3" stroke-linejoin="round"/><polygon points="32,22 40,32 32,42 24,32" fill="none" stroke="#c7d2fe" stroke-width="2.2"/>',
  },
  tank_roam: {
    accent: '#2dd4bf',
    label: 'Tank roam archetype',
    shape:
      '<path d="M17 17 H24 V22 H29 V17 H35 V22 H40 V17 H47 V33 C47 42 40 48 32 51 C24 48 17 42 17 33 Z" fill="#2dd4bf" fill-opacity="0.2" stroke="#2dd4bf" stroke-width="2.2" stroke-linejoin="round"/><line x1="25" y1="33" x2="39" y2="33" stroke="#99f6e4" stroke-width="2.5" stroke-linecap="round"/>',
  },
  tank_jungle: {
    accent: '#34d399',
    label: 'Tank jungle archetype',
    shape:
      '<path d="M17 17 H47 V32 C47 41 40 47 32 50 C24 47 17 41 17 32 Z" fill="#34d399" fill-opacity="0.2" stroke="#34d399" stroke-width="2.2" stroke-linejoin="round"/><path d="M23 36 L28 24 L32 31 L36 24 L41 36" fill="none" stroke="#a7f3d0" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  support_enchanter: {
    accent: '#22d3ee',
    label: 'Support enchanter archetype',
    shape:
      '<path d="M32 14 C38 22 38 30 32 36 C26 30 26 22 32 14 Z M15 36 C23 30 31 32 32 42 C24 44 18 42 15 36 Z M49 36 C41 30 33 32 32 42 C40 44 46 42 49 36 Z" fill="#22d3ee" fill-opacity="0.24" stroke="#67e8f9" stroke-width="2" stroke-linejoin="round"/><circle cx="32" cy="46" r="3" fill="#cffafe"/>',
  },
};

function getOwn<T>(record: Record<string, T>, key: string | undefined): T | undefined {
  if (key === undefined || !Object.hasOwn(record, key)) return undefined;
  return record[key];
}

function renderGlyphBadge(
  spec: GlyphSpec | undefined,
  rawKey: string,
  fallbackPrefix: string,
  size: number | undefined,
): string {
  const glyph = spec ?? { ...FALLBACK_GLYPH, label: `${fallbackPrefix}: ${rawKey}` };
  const body = `<rect x="6" y="6" width="52" height="52" rx="14" fill="#131a26" stroke="${glyph.accent}" stroke-width="2.2" stroke-opacity="0.85"/>${glyph.shape}`;
  return wrapSvg(sanitizeSize(size), glyph.label, body);
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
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

export function renderHeroBadgeSvg(input: HeroBadgeInput): string {
  const seedKey = `${input.iconSlug || input.id}|${input.damageClass ?? ''}|${input.role ?? ''}|${input.archetypeId ?? ''}`;
  const hash = fnv1a32(seedKey);
  const hue = hash % 360;
  const accentHue = (hue + 48 + ((hash >>> 9) % 120)) % 360;
  const monogram = escapeXml(extractMonogram(input.name, input.id));
  const label = `${input.name.trim() || input.id} badge`;
  const frameShape =
    (hash >>> 16) % 2 === 0
      ? `<polygon points="32,4 56,16 56,48 32,60 8,48 8,16" fill="hsl(${hue}, 38%, 14%)" stroke="hsl(${hue}, 78%, 62%)" stroke-width="2.5"/>`
      : `<polygon points="18,6 46,6 58,18 58,46 46,58 18,58 6,46 6,18" fill="hsl(${hue}, 38%, 14%)" stroke="hsl(${hue}, 78%, 62%)" stroke-width="2.5"/>`;
  const pipRadius = 2 + ((hash >>> 20) % 2);
  const body = `${frameShape}<circle cx="32" cy="32" r="21" fill="none" stroke="hsl(${accentHue}, 75%, 64%)" stroke-width="1.2" stroke-opacity="0.65"/><circle cx="32" cy="11" r="${pipRadius}" fill="hsl(${accentHue}, 82%, 68%)"/><text x="32" y="39" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="20" font-weight="700" letter-spacing="1" fill="#f1f5f9">${monogram}</text>`;
  return wrapSvg(sanitizeSize(input.size), label, body);
}

export function renderRoleBadgeSvg(role: Role, size?: number): string {
  return renderGlyphBadge(getOwn(ROLE_GLYPHS, role), String(role), 'Role', size);
}

export function renderDamageClassBadgeSvg(damageClass: DamageClass, size?: number): string {
  return renderGlyphBadge(
    getOwn(DAMAGE_CLASS_GLYPHS, damageClass),
    String(damageClass),
    'Damage class',
    size,
  );
}

export function renderArchetypeBadgeSvg(archetypeId: ArchetypeId, size?: number): string {
  return renderGlyphBadge(
    getOwn(ARCHETYPE_GLYPHS, archetypeId),
    String(archetypeId),
    'Archetype',
    size,
  );
}

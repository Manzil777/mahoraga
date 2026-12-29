import type { ArchetypeId, DamageClass, Role } from '@mahoraga/data/types';
import { describe, expect, it } from 'vitest';
import { createSyntheticWebBundle } from '../../data/fixtures/synthetic_web_bundle.ts';
import {
  renderArchetypeBadgeSvg,
  renderDamageClassBadgeSvg,
  renderHeroBadgeSvg,
  renderRoleBadgeSvg,
} from '../svgBadges.ts';

const ALL_ROLES: readonly Role[] = ['gold', 'mid', 'exp', 'jungle', 'roam'];
const ALL_DAMAGE_CLASSES: readonly DamageClass[] = ['physical', 'magic', 'universal'];
const ALL_ARCHETYPES: readonly ArchetypeId[] = [
  'mm_trinity',
  'mm_crit',
  'mm_caster_pen',
  'mm_magic_dps',
  'mage_burst',
  'mage_dps_burn',
  'assassin_phys_pen',
  'assassin_magic_dive',
  'fighter_sustain',
  'fighter_burst',
  'fighter_magic_bruiser',
  'tank_roam',
  'tank_jungle',
  'support_enchanter',
];

function parseSvg(svg: string): SVGSVGElement {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const parserError = doc.querySelector('parsererror');
  expect(parserError).toBeNull();
  expect(doc.documentElement.tagName.toLowerCase()).toBe('svg');
  return doc.documentElement as unknown as SVGSVGElement;
}

describe('svgBadges', () => {
  it('renders deterministic, valid SVG markup for the same hero input', () => {
    const input = {
      id: 'syn_ka_alpha',
      name: 'Kael-Syn',
      iconSlug: 'syn_ka_alpha',
      archetypeId: 'mm_trinity' as const,
      damageClass: 'physical' as const,
      role: 'gold' as const,
    };

    const first = renderHeroBadgeSvg(input);
    const second = renderHeroBadgeSvg({ ...input });

    expect(first).toBe(second);
    const root = parseSvg(first);
    expect(root.getAttribute('xmlns')).toBe('http://www.w3.org/2000/svg');
    expect(root.getAttribute('viewBox')).toBe('0 0 64 64');
    expect(root.getAttribute('width')).toBe('64');
    expect(root.getAttribute('height')).toBe('64');
    expect(root.getAttribute('role')).toBe('img');
    expect(root.getAttribute('aria-label')).toContain('Kael-Syn');
    expect(root.textContent).toContain('KS');
  });

  it('renders distinct, deterministic, valid SVG badges for all 5 roles', () => {
    const rendered = ALL_ROLES.map((role) => {
      const svg = renderRoleBadgeSvg(role);
      expect(svg).toBe(renderRoleBadgeSvg(role));
      const root = parseSvg(svg);
      expect(root.getAttribute('xmlns')).toBe('http://www.w3.org/2000/svg');
      expect(root.getAttribute('viewBox')).toBe('0 0 64 64');
      expect(root.getAttribute('role')).toBe('img');
      expect(root.getAttribute('aria-label')).toBeTruthy();
      return svg;
    });
    expect(new Set(rendered).size).toBe(ALL_ROLES.length);
  });

  it('renders distinct, deterministic, valid SVG badges for all 3 damage classes', () => {
    const rendered = ALL_DAMAGE_CLASSES.map((damageClass) => {
      const svg = renderDamageClassBadgeSvg(damageClass);
      expect(svg).toBe(renderDamageClassBadgeSvg(damageClass));
      const root = parseSvg(svg);
      expect(root.getAttribute('xmlns')).toBe('http://www.w3.org/2000/svg');
      expect(root.getAttribute('viewBox')).toBe('0 0 64 64');
      expect(root.getAttribute('role')).toBe('img');
      expect(root.getAttribute('aria-label')).toBeTruthy();
      return svg;
    });
    expect(new Set(rendered).size).toBe(ALL_DAMAGE_CLASSES.length);
  });

  it('renders distinct, deterministic, valid SVG badges for all 14 archetypes', () => {
    const rendered = ALL_ARCHETYPES.map((archetypeId) => {
      const svg = renderArchetypeBadgeSvg(archetypeId);
      expect(svg).toBe(renderArchetypeBadgeSvg(archetypeId));
      const root = parseSvg(svg);
      expect(root.getAttribute('xmlns')).toBe('http://www.w3.org/2000/svg');
      expect(root.getAttribute('viewBox')).toBe('0 0 64 64');
      expect(root.getAttribute('role')).toBe('img');
      expect(root.getAttribute('aria-label')).toBeTruthy();
      return svg;
    });
    expect(new Set(rendered).size).toBe(ALL_ARCHETYPES.length);
  });

  it('sanitizes size safely across all renderers', () => {
    const cases: Array<[number | undefined, string]> = [
      [undefined, '64'],
      [32, '32'],
      [4, '16'],
      [999, '512'],
      [0, '64'],
      [-10, '64'],
      [Number.NaN, '64'],
      [Number.POSITIVE_INFINITY, '64'],
      [Number.NEGATIVE_INFINITY, '64'],
    ];

    for (const [size, expected] of cases) {
      const svgs = [
        renderHeroBadgeSvg({ id: 'syn_ka_alpha', name: 'Kael-Syn', size }),
        renderRoleBadgeSvg('gold', size),
        renderDamageClassBadgeSvg('physical', size),
        renderArchetypeBadgeSvg('mm_trinity', size),
      ];
      for (const svg of svgs) {
        const root = parseSvg(svg);
        expect(root.getAttribute('width')).toBe(expected);
        expect(root.getAttribute('height')).toBe(expected);
      }
    }
  });

  it('produces distinct badges for all 5 synthetic ka* heroes and all 14 synthetic heroes', () => {
    const bundle = createSyntheticWebBundle();
    const heroes = Object.values(bundle.heroes);
    const kaHeroes = heroes.filter((hero) => hero.id.startsWith('syn_ka_'));
    expect(kaHeroes).toHaveLength(5);

    const kaSvgs = kaHeroes.map((hero) =>
      renderHeroBadgeSvg({
        id: hero.id,
        name: hero.name,
        iconSlug: hero.iconSlug,
        archetypeId: hero.archetypeId,
        damageClass: hero.damageClass,
        role: hero.roles[0],
      }),
    );
    expect(new Set(kaSvgs).size).toBe(5);
    for (const svg of kaSvgs) parseSvg(svg);

    const allSvgs = heroes.map((hero) =>
      renderHeroBadgeSvg({
        id: hero.id,
        name: hero.name,
        iconSlug: hero.iconSlug,
        archetypeId: hero.archetypeId,
        damageClass: hero.damageClass,
        role: hero.roles[0],
      }),
    );
    expect(new Set(allSvgs).size).toBe(heroes.length);
  });

  it('omits defs, url(), image, foreignObject, script, and external links across all badges', () => {
    const bundle = createSyntheticWebBundle();
    const allSvgs = [
      ...Object.values(bundle.heroes).map((hero) =>
        renderHeroBadgeSvg({
          id: hero.id,
          name: hero.name,
          iconSlug: hero.iconSlug,
          archetypeId: hero.archetypeId,
          damageClass: hero.damageClass,
          role: hero.roles[0],
        }),
      ),
      ...ALL_ROLES.map((role) => renderRoleBadgeSvg(role)),
      ...ALL_DAMAGE_CLASSES.map((damageClass) => renderDamageClassBadgeSvg(damageClass)),
      ...ALL_ARCHETYPES.map((archetypeId) => renderArchetypeBadgeSvg(archetypeId)),
    ];

    for (const svg of allSvgs) {
      const root = parseSvg(svg);
      expect(root.getAttribute('xmlns')).toBe('http://www.w3.org/2000/svg');
      expect(root.querySelector('image, foreignObject, script, defs')).toBeNull();
      const withoutXmlns = svg.replace('xmlns="http://www.w3.org/2000/svg"', '');
      expect(withoutXmlns).not.toMatch(
        /<image|<foreignObject|<script|<defs|\bhref\b|xlink:href|\bsrc\b|http:\/\/|https:\/\/|data:|url\(/i,
      );
    }
  });

  it('escapes XML text and attributes to block tag or attribute injection', () => {
    const maliciousName = '<script>alert(1)</script>" onload="boom()&\'x\'';
    const svg = renderHeroBadgeSvg({
      id: 'id" onerror="x',
      name: maliciousName,
      iconSlug: 'malicious',
    });

    const root = parseSvg(svg);
    expect(root.querySelector('script')).toBeNull();
    expect(root.hasAttribute('onload')).toBe(false);
    expect(root.hasAttribute('onerror')).toBe(false);
    expect(root.getAttribute('aria-label')).toContain(maliciousName);
    expect(svg).not.toContain('<script>');
    expect(svg).not.toContain('" onload="');
  });

  it('handles prototype keys safely without throwing or leaking Object properties', () => {
    const protoKeys = ['__proto__', 'constructor', 'toString'];
    for (const key of protoKeys) {
      const svgs = [
        renderHeroBadgeSvg({
          id: key,
          name: key,
          iconSlug: key,
          role: key as Role,
          damageClass: key as DamageClass,
          archetypeId: key as ArchetypeId,
        }),
        renderRoleBadgeSvg(key as Role),
        renderDamageClassBadgeSvg(key as DamageClass),
        renderArchetypeBadgeSvg(key as ArchetypeId),
      ];
      for (const svg of svgs) {
        const root = parseSvg(svg);
        expect(root.getAttribute('role')).toBe('img');
        expect(svg).not.toContain('[object Object]');
        expect(svg).not.toContain('function ');
        expect(svg).not.toContain('native code');
      }
    }
  });
});

import type {
  BuildOutput,
  DataBundle,
  EmblemTalent,
  EngineInput,
  HeroId,
  Role,
  ThreatRulesOutput,
} from '@mahoraga/data/types';
import { generateThreatRules, mutateBuild } from '@mahoraga/engine';
import {
  type BadgeDrawOp,
  getArchetypeBadgeSpec,
  getDamageClassBadgeSpec,
  getHeroBadgeSpec,
  getRoleBadgeSpec,
  type GlyphBadgeSpec,
  type HeroBadgeSpec,
} from '../graphics/svgBadges.ts';
import type { LaneOpponentSource } from '../store/useDraftStore.ts';

export const PNG_WIDTH = 1080 as const;
export const PNG_HEIGHT = 1920 as const;
export const NFR4_FOOTER_TEXT =
  'Unofficial fan tool, not affiliated with Moonton. Game data © Moonton. Equipment metadata via MIT community datasets (p3hndrx/MLBB-API, Ceplin03/database-mlbb.Mobile-Legends-Bang-Bang).';
export const SYNTHETIC_WATERMARK_TEXT =
  'SYNTHETIC FIXTURE DATA — NOT PATCH 2.2.38';

export const CANVAS_FONT_SPECS = [
  '400 16px "Inter"',
  '600 16px "Inter"',
  '700 16px "Inter"',
  '400 16px "JetBrains Mono"',
  '600 16px "JetBrains Mono"',
  '700 16px "JetBrains Mono"',
] as const;

const PAD_X = 60;
const CONTENT_W = PNG_WIDTH - PAD_X * 2;
const INTER_STACK = '"Inter", system-ui, sans-serif';
const MONO_STACK = '"JetBrains Mono", ui-monospace, monospace';

const COLORS = {
  bg: '#0b0f17',
  surface: '#131a26',
  surfaceElevated: '#182132',
  border: '#263248',
  borderStrong: '#3b4d6d',
  bootBorder: '#475569',
  flexBorder: 'rgba(56, 189, 248, 0.55)',
  text: '#e6edf7',
  strongText: '#f8fafc',
  muted: '#9aa7bd',
  accent: '#38bdf8',
  accentText: '#bae6fd',
  accentSoft: 'rgba(56, 189, 248, 0.14)',
  ok: '#34d399',
  okText: '#a7f3d0',
  okSoft: 'rgba(52, 211, 153, 0.14)',
  warnBg: '#3b2606',
  warnBorder: '#d97706',
  warnText: '#fde68a',
  indigoBg: 'rgba(49, 46, 129, 0.42)',
  indigoBorder: '#6366f1',
  indigoText: '#c7d2fe',
} as const;

export interface RenderBlueprintPngInput {
  bundle: DataBundle;
  heroId: HeroId;
  role: Role;
  enemyIds: readonly HeroId[];
  laneOpponentId: HeroId | null;
  laneOpponentSource: LaneOpponentSource;
  isSynthetic: boolean;
  build?: BuildOutput;
  threatRules?: ThreatRulesOutput;
}

export interface RenderedBlueprintPng {
  blob: Blob;
  fileName: string;
  width: typeof PNG_WIDTH;
  height: typeof PNG_HEIGHT;
  createDataUrl: () => string;
}

interface TextSegment {
  text: string;
  bold: boolean;
}

function getOwn<T>(
  record: Record<string, T>,
  key: string | undefined,
): T | undefined {
  if (key === undefined || !Object.hasOwn(record, key)) {
    return undefined;
  }
  return record[key];
}

function formatPatchBadge(patch: string): string {
  return /^\d/.test(patch) ? `v${patch}` : patch;
}

function formatToken(raw: string): string {
  return raw
    .split('_')
    .filter((part) => part.length > 0)
    .map((part) => `${part[0]?.toUpperCase() ?? ''}${part.slice(1)}`)
    .join(' ');
}

function sanitizeFileToken(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned.length > 0 ? cleaned : 'blueprint';
}

function findTalentName(
  talents: readonly EmblemTalent[] | undefined,
  talentId: string,
): string {
  const match = talents?.find((talent) => talent.id === talentId);
  return match ? match.name : talentId;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && /[A-Za-z0-9]/.test(ch);
}

function tokenizeBoldSegments(
  text: string,
  terms: readonly string[],
): TextSegment[] {
  if (terms.length === 0 || text.length === 0) {
    return [{ text, bold: false }];
  }

  const pattern = new RegExp(terms.map(escapeRegExp).join('|'), 'gi');
  const segments: TextSegment[] = [];
  let cursor = 0;

  let match = pattern.exec(text);
  while (match !== null) {
    const start = match.index;
    const matched = match[0];
    const end = start + matched.length;
    const prev = start > 0 ? text[start - 1] : undefined;
    const next = end < text.length ? text[end] : undefined;

    if (!isWordChar(prev) && !isWordChar(next)) {
      if (start > cursor) {
        segments.push({ text: text.slice(cursor, start), bold: false });
      }
      segments.push({ text: matched, bold: true });
      cursor = end;
    } else {
      pattern.lastIndex = start + 1;
    }

    match = pattern.exec(text);
  }

  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), bold: false });
  }

  return segments.length > 0 ? segments : [{ text, bold: false }];
}

function polygonPointsToPathData(points: string): string {
  const coords = points
    .trim()
    .split(/[\s,]+/)
    .map((part) => Number(part))
    .filter((value) => Number.isFinite(value));
  if (coords.length < 4) {
    return '';
  }
  const commands: string[] = [`M ${coords[0]} ${coords[1]}`];
  for (let i = 2; i + 1 < coords.length; i += 2) {
    commands.push(`L ${coords[i]} ${coords[i + 1]}`);
  }
  commands.push('Z');
  return commands.join(' ');
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawRoundedPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  fillStyle: string,
  strokeStyle: string,
  lineWidth = 1.5,
): void {
  ctx.save();
  traceRoundedRect(ctx, x, y, width, height, radius);
  ctx.fillStyle = fillStyle;
  ctx.fill();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
  ctx.restore();
}

function applyBadgeStrokeAndFill(
  ctx: CanvasRenderingContext2D,
  op: BadgeDrawOp,
  path2d: Path2D | null,
): void {
  const fill = 'fill' in op ? op.fill : undefined;
  const stroke = op.stroke;

  if (fill !== undefined && fill !== 'none') {
    ctx.save();
    ctx.globalAlpha = fill.opacity ?? 1;
    ctx.fillStyle = fill.color;
    if (path2d !== null) {
      ctx.fill(path2d);
    } else {
      ctx.fill();
    }
    ctx.restore();
  }

  if (stroke !== undefined) {
    ctx.save();
    ctx.globalAlpha = stroke.opacity ?? 1;
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.width;
    ctx.lineCap = stroke.lineCap ?? 'butt';
    ctx.lineJoin = stroke.lineJoin ?? 'miter';
    if (
      stroke.dashArray !== undefined &&
      stroke.dashArray.length > 0 &&
      typeof ctx.setLineDash === 'function'
    ) {
      ctx.setLineDash([...stroke.dashArray]);
    }
    if (path2d !== null) {
      ctx.stroke(path2d);
    } else {
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function drawBadgeSpecToCanvas(
  ctx: CanvasRenderingContext2D,
  spec: HeroBadgeSpec | GlyphBadgeSpec,
  x: number,
  y: number,
  size: number,
): void {
  const scale = size / spec.viewBoxSize;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  for (const op of spec.ops) {
    ctx.save();
    if (op.kind === 'path') {
      const path2d = new Path2D(op.d);
      applyBadgeStrokeAndFill(ctx, op, path2d);
    } else if (op.kind === 'polygon') {
      const pathData = polygonPointsToPathData(op.points);
      if (pathData.length > 0) {
        const path2d = new Path2D(pathData);
        applyBadgeStrokeAndFill(ctx, op, path2d);
      }
    } else if (op.kind === 'circle') {
      ctx.beginPath();
      ctx.arc(op.cx, op.cy, op.r, 0, Math.PI * 2);
      applyBadgeStrokeAndFill(ctx, op, null);
    } else if (op.kind === 'line') {
      ctx.beginPath();
      ctx.moveTo(op.x1, op.y1);
      ctx.lineTo(op.x2, op.y2);
      applyBadgeStrokeAndFill(ctx, op, null);
    } else if (op.kind === 'rect') {
      traceRoundedRect(ctx, op.x, op.y, op.width, op.height, op.rx);
      applyBadgeStrokeAndFill(ctx, op, null);
    }
    ctx.restore();
  }

  if (spec.kind === 'hero') {
    ctx.fillStyle = spec.textColor;
    ctx.font = `700 20px ${INTER_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(spec.monogram, 32, 33);
  }

  ctx.restore();
}

function measureWidth(ctx: CanvasRenderingContext2D, text: string): number {
  return ctx.measureText(text).width;
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (maxWidth <= 0) {
    return '';
  }
  if (measureWidth(ctx, text) <= maxWidth) {
    return text;
  }
  const ellipsis = '…';
  const chars = Array.from(text);
  let low = 0;
  let high = chars.length;
  let best = ellipsis;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const candidate = `${chars.slice(0, mid).join('').trimEnd()}${ellipsis}`;
    if (measureWidth(ctx, candidate) <= maxWidth) {
      best = candidate;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return best;
}

function wrapPlainText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.trim().split(/\s+/).filter((word) => word.length > 0);
  if (words.length === 0) {
    return [];
  }
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current.length === 0 ? word : `${current} ${word}`;
    if (measureWidth(ctx, candidate) <= maxWidth) {
      current = candidate;
    } else if (current.length === 0) {
      lines.push(truncateText(ctx, word, maxWidth));
    } else {
      lines.push(current);
      if (measureWidth(ctx, word) <= maxWidth) {
        current = word;
      } else {
        lines.push(truncateText(ctx, word, maxWidth));
        current = '';
      }
    }
  }

  if (current.length > 0) {
    lines.push(current);
  }
  return lines;
}

function wrapRichSegments(
  ctx: CanvasRenderingContext2D,
  segments: readonly TextSegment[],
  maxWidth: number,
  normalFont: string,
  boldFont: string,
): TextSegment[][] {
  interface WordPiece {
    text: string;
    bold: boolean;
    leadingSpace: boolean;
  }

  const pieces: WordPiece[] = [];
  let pendingSpace = false;

  for (const seg of segments) {
    const parts = seg.text.split(/(\s+)/);
    for (const part of parts) {
      if (part.length === 0) {
        continue;
      }
      if (/^\s+$/.test(part)) {
        pendingSpace = true;
      } else {
        pieces.push({
          text: part,
          bold: seg.bold,
          leadingSpace: pieces.length > 0 && pendingSpace,
        });
        pendingSpace = false;
      }
    }
  }

  const lines: TextSegment[][] = [];
  let currentLine: TextSegment[] = [];
  let lineWidth = 0;

  for (const piece of pieces) {
    const prefix = currentLine.length > 0 && piece.leadingSpace ? ' ' : '';
    ctx.font = piece.bold ? boldFont : normalFont;
    const pieceWidth =
      (prefix.length > 0 ? measureWidth(ctx, prefix) : 0) +
      measureWidth(ctx, piece.text);

    if (currentLine.length > 0 && lineWidth + pieceWidth > maxWidth) {
      lines.push(currentLine);
      currentLine = [{ text: piece.text, bold: piece.bold }];
      lineWidth = measureWidth(ctx, piece.text);
    } else {
      const textToAdd = `${prefix}${piece.text}`;
      const last = currentLine[currentLine.length - 1];
      if (last !== undefined && last.bold === piece.bold) {
        last.text += textToAdd;
      } else {
        currentLine.push({ text: textToAdd, bold: piece.bold });
      }
      lineWidth += pieceWidth;
    }
  }

  if (currentLine.length > 0) {
    lines.push(currentLine);
  }
  return lines;
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  options: {
    font: string;
    textColor: string;
    bgColor: string;
    borderColor: string;
    padX?: number;
    height?: number;
    badge?: GlyphBadgeSpec;
    maxWidth?: number;
  },
): number {
  const padX = options.padX ?? 14;
  const height = options.height ?? 34;
  const badgeSize = options.badge ? 20 : 0;
  const badgeGap = options.badge ? 8 : 0;

  ctx.save();
  ctx.font = options.font;
  const availableTextW =
    options.maxWidth !== undefined
      ? Math.max(24, options.maxWidth - padX * 2 - badgeSize - badgeGap)
      : Number.POSITIVE_INFINITY;
  const drawnLabel = Number.isFinite(availableTextW)
    ? truncateText(ctx, label, availableTextW)
    : label;
  const textW = measureWidth(ctx, drawnLabel);
  const pillW = Math.ceil(padX * 2 + badgeSize + badgeGap + textW);

  drawRoundedPanel(
    ctx,
    x,
    y,
    pillW,
    height,
    height / 2,
    options.bgColor,
    options.borderColor,
    1.5,
  );

  let textX = x + padX;
  if (options.badge) {
    drawBadgeSpecToCanvas(
      ctx,
      options.badge,
      x + padX,
      y + (height - badgeSize) / 2,
      badgeSize,
    );
    textX += badgeSize + badgeGap;
  }

  ctx.font = options.font;
  ctx.fillStyle = options.textColor;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(drawnLabel, textX, y + height / 2 + 1);
  ctx.restore();

  return pillW;
}

export async function ensureCanvasFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) {
    return;
  }
  await document.fonts.ready;
  await Promise.all(
    CANVAS_FONT_SPECS.map((spec) => document.fonts.load(spec)),
  );
}

export async function renderBlueprintPng(
  input: RenderBlueprintPngInput,
): Promise<RenderedBlueprintPng> {
  const hero = getOwn(input.bundle.heroes, input.heroId);
  if (!hero) {
    throw new Error(`Hero "${input.heroId}" was not found in the active bundle.`);
  }

  await ensureCanvasFontsLoaded();

  const canvas = document.createElement('canvas');
  canvas.width = PNG_WIDTH;
  canvas.height = PNG_HEIGHT;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable.');
  }

  const engineInput: EngineInput = {
    heroId: hero.id,
    role: input.role,
    enemyIds: [...input.enemyIds],
    ...(input.laneOpponentId !== null
      ? { laneOpponentId: input.laneOpponentId }
      : {}),
  };
  const build = input.build ?? mutateBuild(engineInput, input.bundle);
  const threatRules =
    input.threatRules ?? generateThreatRules(engineInput, build, input.bundle);

  const highlightSet = new Set<string>();
  for (const entry of Object.values(input.bundle.heroes)) {
    const trimmed = entry.name.trim();
    if (trimmed.length >= 2) {
      highlightSet.add(trimmed);
    }
  }
  for (const item of Object.values(input.bundle.items)) {
    const trimmed = item.name.trim();
    if (trimmed.length >= 2) {
      highlightSet.add(trimmed);
    }
  }
  const highlightTerms = [...highlightSet].sort((a, b) => b.length - a.length);

  // Background and subtle outer frame
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, PNG_WIDTH, PNG_HEIGHT);
  drawRoundedPanel(
    ctx,
    28,
    28,
    PNG_WIDTH - 56,
    PNG_HEIGHT - 56,
    28,
    COLORS.bg,
    COLORS.border,
    2,
  );

  // Pre-measure bottom-anchored footer so rules never collide with it.
  const footerFont = `400 18px ${INTER_STACK}`;
  ctx.font = footerFont;
  const footerLines = wrapPlainText(ctx, NFR4_FOOTER_TEXT, CONTENT_W - 24);
  const footerLineHeight = 26;
  const footerBlockH = footerLines.length * footerLineHeight + 24;
  const footerTopY = PNG_HEIGHT - 44 - footerBlockH;

  let cursorY = 56;

  // Synthetic watermark banner or compact brand eyebrow
  if (input.isSynthetic) {
    drawRoundedPanel(
      ctx,
      PAD_X,
      cursorY,
      CONTENT_W,
      54,
      12,
      COLORS.warnBg,
      COLORS.warnBorder,
      2,
    );
    ctx.font = `700 20px ${INTER_STACK}`;
    ctx.fillStyle = COLORS.warnText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(SYNTHETIC_WATERMARK_TEXT, PNG_WIDTH / 2, cursorY + 28);
    cursorY += 80;
  } else {
    ctx.font = `600 18px ${MONO_STACK}`;
    ctx.fillStyle = COLORS.muted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('MAHORAGA · 9:16 BLUEPRINT', PAD_X, cursorY);
    cursorY += 46;
  }

  // Header: Hero badge, Hero name, Locked Blueprint pill, Meta pills
  const heroBadgeSize = 128;
  drawBadgeSpecToCanvas(
    ctx,
    getHeroBadgeSpec({
      id: hero.id,
      name: hero.name,
      iconSlug: hero.iconSlug,
      archetypeId: hero.archetypeId,
      damageClass: hero.damageClass,
      role: input.role,
      size: heroBadgeSize,
    }),
    PAD_X,
    cursorY + 6,
    heroBadgeSize,
  );

  const headerTextX = PAD_X + heroBadgeSize + 28;
  const lockedPillLabel = 'Locked Blueprint';
  ctx.font = `700 18px ${INTER_STACK}`;
  const lockedPillW = Math.ceil(measureWidth(ctx, lockedPillLabel) + 34);
  drawPill(
    ctx,
    PAD_X + CONTENT_W - lockedPillW,
    cursorY + 14,
    lockedPillLabel,
    {
      font: `700 18px ${INTER_STACK}`,
      textColor: COLORS.okText,
      bgColor: COLORS.okSoft,
      borderColor: COLORS.ok,
      padX: 16,
      height: 36,
    },
  );

  ctx.font = `700 52px ${INTER_STACK}`;
  ctx.fillStyle = COLORS.strongText;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const heroNameMaxW = CONTENT_W - heroBadgeSize - 28 - lockedPillW - 20;
  ctx.fillText(truncateText(ctx, hero.name, heroNameMaxW), headerTextX, cursorY + 8);

  const laneOpponentHero =
    input.laneOpponentId !== null
      ? getOwn(input.bundle.heroes, input.laneOpponentId)
      : undefined;

  const metaPills: Array<{
    label: string;
    font: string;
    badge?: GlyphBadgeSpec;
  }> = [
    {
      label: hero.archetypeId,
      font: `600 17px ${INTER_STACK}`,
      badge: getArchetypeBadgeSpec(hero.archetypeId),
    },
    {
      label: formatToken(hero.damageClass),
      font: `600 17px ${INTER_STACK}`,
      badge: getDamageClassBadgeSpec(hero.damageClass),
    },
    {
      label: formatToken(input.role),
      font: `600 17px ${INTER_STACK}`,
      badge: getRoleBadgeSpec(input.role),
    },
    {
      label: formatPatchBadge(build.patch),
      font: `600 17px ${MONO_STACK}`,
    },
  ];
  if (laneOpponentHero && input.laneOpponentSource !== null) {
    metaPills.push({
      label: `Lane: ${laneOpponentHero.name} (${input.laneOpponentSource})`,
      font: `600 17px ${INTER_STACK}`,
    });
  }

  let pillX = headerTextX;
  let pillY = cursorY + 76;
  const maxMetaX = PAD_X + CONTENT_W;
  for (const pill of metaPills) {
    ctx.font = pill.font;
    const estW =
      28 +
      (pill.badge ? 28 : 0) +
      Math.ceil(measureWidth(ctx, pill.label));
    if (pillX > headerTextX && pillX + estW > maxMetaX) {
      pillX = headerTextX;
      pillY += 42;
    }
    const usedW = drawPill(ctx, pillX, pillY, pill.label, {
      font: pill.font,
      textColor: COLORS.text,
      bgColor: COLORS.surface,
      borderColor: COLORS.borderStrong,
      padX: 12,
      height: 34,
      badge: pill.badge,
      maxWidth: maxMetaX - headerTextX,
    });
    pillX += usedW + 10;
  }

  cursorY = Math.max(cursorY + heroBadgeSize + 24, pillY + 52);
  ctx.beginPath();
  ctx.moveTo(PAD_X, cursorY);
  ctx.lineTo(PAD_X + CONTENT_W, cursorY);
  ctx.strokeStyle = COLORS.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  cursorY += 26;

  // 6-Slot Buy Order (2x3 grid)
  ctx.font = `700 19px ${INTER_STACK}`;
  ctx.fillStyle = COLORS.muted;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('6-SLOT BUY ORDER', PAD_X, cursorY);
  cursorY += 34;

  const slotGapX = 24;
  const slotGapY = 18;
  const slotW = (CONTENT_W - slotGapX) / 2;
  const slotH = 128;

  for (let i = 0; i < build.slots.length; i += 1) {
    const slot = build.slots[i];
    if (!slot) continue;
    const col = i % 2;
    const row = Math.floor(i / 2);
    const sx = PAD_X + col * (slotW + slotGapX);
    const sy = cursorY + row * (slotH + slotGapY);
    const item = getOwn(input.bundle.items, slot.itemId);
    const itemName = item?.name ?? slot.itemId;
    const borderColor =
      slot.kind === 'boot'
        ? COLORS.bootBorder
        : slot.origin === 'core'
          ? COLORS.border
          : COLORS.flexBorder;

    drawRoundedPanel(ctx, sx, sy, slotW, slotH, 16, COLORS.surface, borderColor, 1.8);

    ctx.font = `600 17px ${MONO_STACK}`;
    ctx.fillStyle = COLORS.muted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`Slot ${slot.slotIndex}`, sx + 18, sy + 16);

    if (slot.kind === 'item' && slot.tier) {
      const tierW = 48;
      drawRoundedPanel(
        ctx,
        sx + slotW - 18 - tierW,
        sy + 14,
        tierW,
        24,
        6,
        COLORS.accentSoft,
        COLORS.accent,
        1.2,
      );
      ctx.font = `700 14px ${MONO_STACK}`;
      ctx.fillStyle = COLORS.accentText;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(slot.tier, sx + slotW - 18 - tierW / 2, sy + 27);
    }

    ctx.font = `700 25px ${INTER_STACK}`;
    ctx.fillStyle = COLORS.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(truncateText(ctx, itemName, slotW - 36), sx + 18, sy + 46);

    let tagX = sx + 18;
    const tagY = sy + 86;
    const tags: Array<{ text: string; strong: boolean }> = [];
    if (slot.kind === 'boot') {
      if (slot.modifier !== null) {
        tags.push({ text: formatToken(slot.modifier.id), strong: true });
      }
      if (slot.overridden) {
        tags.push({ text: slot.reason ?? 'Override', strong: true });
      }
      if (tags.length === 0) {
        tags.push({ text: 'Boots', strong: false });
      }
    } else if (slot.origin === 'core') {
      tags.push({ text: 'Core', strong: false });
    } else {
      tags.push({ text: formatToken(slot.origin), strong: false });
      if (slot.reason) {
        tags.push({ text: slot.reason, strong: true });
      }
    }

    for (const tag of tags) {
      const remaining = sx + slotW - 18 - tagX;
      if (remaining < 56) break;
      const used = drawPill(ctx, tagX, tagY, tag.text, {
        font: `600 14px ${INTER_STACK}`,
        textColor: tag.strong ? COLORS.text : COLORS.muted,
        bgColor: COLORS.bg,
        borderColor: tag.strong ? COLORS.borderStrong : COLORS.border,
        padX: 10,
        height: 26,
        maxWidth: remaining,
      });
      tagX += used + 8;
    }
  }

  cursorY += slotH * 3 + slotGapY * 2 + 24;

  // Optional Rush Trigger and Late-Game Swap pills
  const triggerPills: Array<{
    label: string;
    text: string;
    bg: string;
    border: string;
    labelColor: string;
  }> = [];

  if (build.rushTrigger !== null) {
    const rushComponent = getOwn(input.bundle.items, build.rushTrigger.componentId);
    const rushTarget =
      build.rushTrigger.targetItemId !== undefined
        ? getOwn(input.bundle.items, build.rushTrigger.targetItemId)
        : undefined;
    const rushText =
      `${rushComponent?.name ?? build.rushTrigger.componentId}` +
      `${rushComponent !== undefined ? ` (${rushComponent.cost}g)` : ''} after Slot ${build.rushTrigger.afterSlot}` +
      `${
        build.rushTrigger.kind === 'build_path_rush' &&
        build.rushTrigger.targetSlot !== undefined
          ? ` → Slot ${build.rushTrigger.targetSlot} ${rushTarget?.name ?? build.rushTrigger.targetItemId ?? ''}`
          : build.rushTrigger.sellAtSlot !== undefined
            ? ` — hold until Slot ${build.rushTrigger.sellAtSlot}, sell`
            : ''
      } · ${build.rushTrigger.reason}`;
    triggerPills.push({
      label: 'RUSH',
      text: rushText,
      bg: COLORS.warnBg,
      border: COLORS.warnBorder,
      labelColor: COLORS.warnText,
    });
  }

  if (build.lateGameSwap !== null) {
    const swapItem = getOwn(input.bundle.items, build.lateGameSwap.itemId);
    triggerPills.push({
      label: 'LATE-GAME SWAP',
      text: `Replace Slot 1 with ${swapItem?.name ?? build.lateGameSwap.itemId} · ${build.lateGameSwap.reason}`,
      bg: COLORS.indigoBg,
      border: COLORS.indigoBorder,
      labelColor: COLORS.indigoText,
    });
  }

  for (const pill of triggerPills) {
    const pillFont = `600 18px ${INTER_STACK}`;
    ctx.font = pillFont;
    const lines = wrapPlainText(ctx, pill.text, CONTENT_W - 40);
    const boxH = 44 + lines.length * 25;
    drawRoundedPanel(ctx, PAD_X, cursorY, CONTENT_W, boxH, 12, pill.bg, pill.border, 1.5);
    ctx.font = `700 14px ${INTER_STACK}`;
    ctx.fillStyle = pill.labelColor;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(pill.label, PAD_X + 20, cursorY + 13);

    ctx.font = pillFont;
    ctx.fillStyle = COLORS.text;
    for (let i = 0; i < lines.length; i += 1) {
      ctx.fillText(lines[i] ?? '', PAD_X + 20, cursorY + 34 + i * 25);
    }
    cursorY += boxH + 12;
  }

  if (triggerPills.length > 0) {
    cursorY += 10;
  }

  // Setup strip (3 columns)
  ctx.font = `700 19px ${INTER_STACK}`;
  ctx.fillStyle = COLORS.muted;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('SETUP', PAD_X, cursorY);
  cursorY += 34;

  const spell = getOwn(input.bundle.spells, build.spell);
  const swapSpell =
    build.spellSwapHint !== null
      ? getOwn(input.bundle.spells, build.spellSwapHint.spellId)
      : undefined;
  const emblem = getOwn(input.bundle.emblems, build.emblem.emblemId);

  const setupGap = 16;
  const setupColW = (CONTENT_W - setupGap * 2) / 3;
  const spellValue = `${spell?.name ?? build.spell}${spell !== undefined ? ` (${spell.cooldownSec}s)` : ''}`;
  const swapHintText =
    build.spellSwapHint !== null
      ? `Swap: ${swapSpell?.name ?? build.spellSwapHint.spellId} — ${build.spellSwapHint.reason}`
      : null;
  const emblemSubText =
    `T1: ${findTalentName(emblem?.tier1, build.emblem.tier1)} · ` +
    `T2: ${findTalentName(emblem?.tier2, build.emblem.tier2)} · ` +
    `T3: ${findTalentName(emblem?.tier3, build.emblem.tier3)}`;

  ctx.font = `400 16px ${INTER_STACK}`;
  const swapHintLines =
    swapHintText !== null ? wrapPlainText(ctx, swapHintText, setupColW - 44) : [];
  const emblemSubLines = wrapPlainText(ctx, emblemSubText, setupColW - 32);
  ctx.font = `600 21px ${INTER_STACK}`;
  const spellValLines = wrapPlainText(ctx, spellValue, setupColW - 32);
  const emblemValLines = wrapPlainText(
    ctx,
    emblem?.name ?? build.emblem.emblemId,
    setupColW - 32,
  );
  const setupCellH = Math.max(
    144,
    56 + spellValLines.length * 26 + (swapHintLines.length > 0 ? swapHintLines.length * 22 + 22 : 0),
    56 + emblemValLines.length * 26 + emblemSubLines.length * 22 + 8,
  );

  const drawSetupCard = (
    colIndex: number,
    heading: string,
    valueLines: string[],
    subLines: string[],
    swapLines: string[],
  ) => {
    const cx = PAD_X + colIndex * (setupColW + setupGap);
    drawRoundedPanel(
      ctx,
      cx,
      cursorY,
      setupColW,
      setupCellH,
      14,
      COLORS.surface,
      COLORS.border,
      1.5,
    );
    ctx.font = `700 14px ${INTER_STACK}`;
    ctx.fillStyle = COLORS.muted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(heading, cx + 16, cursorY + 16);

    let ty = cursorY + 42;
    ctx.font = `600 21px ${INTER_STACK}`;
    ctx.fillStyle = COLORS.text;
    for (const line of valueLines) {
      ctx.fillText(line, cx + 16, ty);
      ty += 26;
    }

    if (subLines.length > 0) {
      ty += 4;
      ctx.font = `400 16px ${INTER_STACK}`;
      ctx.fillStyle = COLORS.muted;
      for (const line of subLines) {
        ctx.fillText(line, cx + 16, ty);
        ty += 22;
      }
    }

    if (swapLines.length > 0) {
      ty += 6;
      const boxH = swapLines.length * 22 + 12;
      drawRoundedPanel(
        ctx,
        cx + 12,
        ty,
        setupColW - 24,
        boxH,
        8,
        COLORS.warnBg,
        COLORS.warnBorder,
        1.2,
      );
      ctx.font = `600 15px ${INTER_STACK}`;
      ctx.fillStyle = COLORS.warnText;
      for (let i = 0; i < swapLines.length; i += 1) {
        ctx.fillText(swapLines[i] ?? '', cx + 22, ty + 7 + i * 22);
      }
    }
  };

  drawSetupCard(0, 'BATTLE SPELL', spellValLines, [], swapHintLines);
  drawSetupCard(1, 'EMBLEM & TALENTS', emblemValLines, emblemSubLines, []);
  drawSetupCard(
    2,
    'SKILLS',
    [`Level 1: ${hero.level1Skill}`],
    [`Max: ${hero.maxOrder.join(' → ')}`],
    [],
  );

  cursorY += setupCellH + 28;

  // Measure Target Priority block height so Hard Matchup Rules stay bounded above it.
  const priorityText =
    threatRules.targetPriority.length === 0
      ? 'Select enemy heroes to compute priority targets.'
      : threatRules.targetPriority
          .map(
            (entry, index) =>
              `${index + 1}. ${getOwn(input.bundle.heroes, entry.heroId)?.name ?? entry.heroId}`,
          )
          .join(' → ');
  const priorityFont = `600 22px ${INTER_STACK}`;
  ctx.font = priorityFont;
  const priorityLines = wrapPlainText(ctx, priorityText, CONTENT_W - 40);
  const priorityBoxH = Math.max(66, 28 + priorityLines.length * 30);
  const prioritySectionH = 34 + priorityBoxH;
  const prioritySectionTopY = footerTopY - 26 - prioritySectionH;

  // Hard Matchup Rules (bounded strictly above Target Priority)
  ctx.font = `700 19px ${INTER_STACK}`;
  ctx.fillStyle = COLORS.muted;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('HARD MATCHUP RULES', PAD_X, cursorY);
  cursorY += 34;

  const rulesMaxY = prioritySectionTopY - 22;
  const ruleNormalFont = `400 20px ${INTER_STACK}`;
  const ruleBoldFont = `700 20px ${INTER_STACK}`;
  const ruleLineH = 29;

  for (const rule of threatRules.rules) {
    if (cursorY + ruleLineH > rulesMaxY) {
      break;
    }
    const segments = tokenizeBoldSegments(rule.text, highlightTerms);
    const wrappedLines = wrapRichSegments(
      ctx,
      segments,
      CONTENT_W - 36,
      ruleNormalFont,
      ruleBoldFont,
    );

    ctx.fillStyle = COLORS.accent;
    ctx.beginPath();
    ctx.arc(PAD_X + 10, cursorY + 13, 4, 0, Math.PI * 2);
    ctx.fill();

    for (let li = 0; li < wrappedLines.length; li += 1) {
      if (cursorY + ruleLineH > rulesMaxY) {
        ctx.font = ruleNormalFont;
        ctx.fillStyle = COLORS.muted;
        ctx.fillText('…', PAD_X + 28, cursorY);
        cursorY += ruleLineH;
        break;
      }
      const lineSegments = wrappedLines[li] ?? [];
      let segX = PAD_X + 28;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      for (const seg of lineSegments) {
        ctx.font = seg.bold ? ruleBoldFont : ruleNormalFont;
        ctx.fillStyle = seg.bold ? COLORS.strongText : COLORS.text;
        ctx.fillText(seg.text, segX, cursorY);
        segX += measureWidth(ctx, seg.text);
      }
      cursorY += ruleLineH;
    }
    cursorY += 10;
  }

  // Target Priority / Priority CC / Peel Targets
  ctx.font = `700 19px ${INTER_STACK}`;
  ctx.fillStyle = COLORS.muted;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(threatRules.targetPriorityLabel.toUpperCase(), PAD_X, prioritySectionTopY);

  const priorityBoxY = prioritySectionTopY + 34;
  drawRoundedPanel(
    ctx,
    PAD_X,
    priorityBoxY,
    CONTENT_W,
    priorityBoxH,
    14,
    COLORS.surface,
    COLORS.borderStrong,
    1.5,
  );
  ctx.font = priorityFont;
  ctx.fillStyle =
    threatRules.targetPriority.length === 0 ? COLORS.muted : COLORS.strongText;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  for (let i = 0; i < priorityLines.length; i += 1) {
    ctx.fillText(priorityLines[i] ?? '', PAD_X + 20, priorityBoxY + 18 + i * 30);
  }

  // Verbatim NFR-4 Footer anchored at bottom
  ctx.beginPath();
  ctx.moveTo(PAD_X, footerTopY);
  ctx.lineTo(PAD_X + CONTENT_W, footerTopY);
  ctx.strokeStyle = COLORS.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.font = footerFont;
  ctx.fillStyle = COLORS.muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let i = 0; i < footerLines.length; i += 1) {
    ctx.fillText(
      footerLines[i] ?? '',
      PNG_WIDTH / 2,
      footerTopY + 18 + i * footerLineHeight,
    );
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    try {
      canvas.toBlob((result) => {
        if (result === null) {
          reject(new Error('Canvas PNG export returned an empty blob.'));
          return;
        }
        resolve(result);
      }, 'image/png');
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });

  const fileName = `mahoraga-${sanitizeFileToken(hero.id)}-${sanitizeFileToken(input.role)}-${sanitizeFileToken(build.patch)}.png`;

  const createDataUrl = (): string => {
    const dataUrl = canvas.toDataURL('image/png');
    if (!dataUrl || !dataUrl.startsWith('data:image/png')) {
      throw new Error('Canvas PNG data URL export failed.');
    }
    return dataUrl;
  };

  return {
    blob,
    fileName,
    width: PNG_WIDTH,
    height: PNG_HEIGHT,
    createDataUrl,
  };
}

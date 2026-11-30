import type { Document as EditorDocument, FontAsset, FontAxis, TextLayer } from '@pef/shared';
import { FONT_CATALOG } from './font-catalog.js';
export interface FontGlyph {
  id: number;
  bbox: { minX: number; minY: number; maxX: number; maxY: number };
  path: { toSVG(): string; commands: Array<{ command: string; args: number[] }> };
  codePoints: number[];
}
export interface ParsedFont {
  familyName: string;
  subfamilyName: string;
  unitsPerEm: number;
  variationAxes: Record<string, FontAxis>;
  layout(
    text: string,
    features?: Record<string, boolean>,
  ): {
    glyphs: FontGlyph[];
    positions: Array<{ xAdvance: number; yAdvance: number; xOffset: number; yOffset: number }>;
  };
  hasGlyphForCodePoint(point: number): boolean;
  getVariation(values: Record<string, number>): ParsedFont;
  copyright?: string;
  version?: string;
}
interface Face {
  font: ParsedFont;
  min: number;
  max: number;
  style: 'normal' | 'italic';
  url: string;
}
const faces = new Map<string, Face[]>(),
  pending = new Map<string, Promise<void>>();
let revision = 0;
export const fontRevision = () => revision;
export async function parseFont(bytes: Uint8Array): Promise<ParsedFont> {
  const { create } = await import('fontkit');
  const parsed = create(bytes) as ParsedFont;
  if (!parsed || typeof parsed.layout !== 'function')
    throw new Error('Choose a single TTF, OTF, WOFF or WOFF2 font, not a font collection.');
  return parsed;
}
function keepFace(family: string, face: Face): void {
  const existing = faces.get(family) ?? [];
  if (existing.some((f) => f.url === face.url)) return;
  faces.set(family, [...existing, face]);
  revision++;
}
export async function prepareFont(
  family: string,
  style: 'normal' | 'italic' = 'normal',
  weight = 400,
  doc?: EditorDocument,
): Promise<void> {
  const bundled = FONT_CATALOG.find((f) => f.family === family);
  if (!bundled) {
    if (doc) await prepareCustomFonts(doc);
    return;
  }
  const choices = bundled.faces ?? [],
    matching = choices.filter((f) => f.style === style),
    list = matching.length ? matching : choices;
  const face = [...list].sort(
    (a, b) =>
      Math.abs(Math.max(a.min, Math.min(a.max, weight)) - weight) -
      Math.abs(Math.max(b.min, Math.min(b.max, weight)) - weight),
  )[0];
  if (!face) return;
  if (!pending.has(face.url))
    pending.set(
      face.url,
      (async () => {
        const response = await fetch(face.url);
        if (!response.ok) throw new Error('The bundled font could not be loaded.');
        const font = await parseFont(new Uint8Array(await response.arrayBuffer()));
        keepFace(family, { font, ...face });
      })().catch((e) => {
        pending.delete(face.url);
        throw e;
      }),
    );
  await pending.get(face.url);
}
export async function prepareCustomFonts(doc: EditorDocument): Promise<void> {
  for (const [id, asset] of Object.entries(doc.fonts ?? {})) {
    const key = id + asset.dataUrl;
    if (!pending.has(key))
      pending.set(
        key,
        (async () => {
          const bytes = new Uint8Array(await (await fetch(asset.dataUrl)).arrayBuffer()),
            font = await parseFont(bytes);
          const range = asset.weight.split(' ').map(Number);
          keepFace(asset.family, {
            font,
            min: range[0] || 400,
            max: range[1] || range[0] || 400,
            style: asset.style,
            url: key,
          });
        })().catch((e) => {
          pending.delete(key);
          throw e;
        }),
      );
    await pending.get(key);
  }
}
export function fontFor(
  layer: Pick<TextLayer, 'fontFamily' | 'fontWeight' | 'fontStyle'>,
): ParsedFont | undefined {
  const all = faces.get(layer.fontFamily) ?? [],
    filtered = all.filter((f) => f.style === layer.fontStyle),
    list = filtered.length ? filtered : all;
  return [...list].sort(
    (a, b) =>
      Math.abs(Math.max(a.min, Math.min(a.max, layer.fontWeight)) - layer.fontWeight) -
      Math.abs(Math.max(b.min, Math.min(b.max, layer.fontWeight)) - layer.fontWeight),
  )[0]?.font;
}
const variants = new WeakMap<ParsedFont, Map<string, ParsedFont>>();
export function variedFont(
  layer: Pick<TextLayer, 'fontFamily' | 'fontWeight' | 'fontStyle' | 'fontAxes'>,
): ParsedFont | undefined {
  const font = fontFor(layer);
  if (!font) return;
  const axes = font.variationAxes ?? {},
    values: Record<string, number> = {};
  for (const [tag, axis] of Object.entries(axes))
    values[tag] = Math.max(
      axis.min,
      Math.min(
        axis.max,
        tag === 'wght' ? layer.fontWeight : (layer.fontAxes?.[tag] ?? axis.default),
      ),
    );
  if (!Object.keys(values).length) return font;
  const key = JSON.stringify(values);
  let cache = variants.get(font);
  if (!cache) {
    cache = new Map();
    variants.set(font, cache);
  }
  if (cache.has(key)) return cache.get(key);
  const result = font.getVariation(values);
  if (cache.size > 64) cache.delete(cache.keys().next().value!);
  cache.set(key, result);
  return result;
}
export function fontSupports(family: string, text: string): boolean {
  const list = faces.get(family);
  if (!list?.length) return false;
  return [...text].every(
    (ch) => /\s/.test(ch) || list.some((f) => f.font.hasGlyphForCodePoint(ch.codePointAt(0)!)),
  );
}
export async function importedFontAsset(file: File, dataUrl: string): Promise<FontAsset> {
  const font = await parseFont(new Uint8Array(await file.arrayBuffer())),
    axes = font.variationAxes ?? {},
    style = /italic|oblique/i.test(font.subfamilyName) ? 'italic' : 'normal';
  const weight = axes.wght
    ? `${axes.wght.min} ${axes.wght.max}`
    : /bold/i.test(font.subfamilyName)
      ? '700'
      : '400';
  return {
    family:
      file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9 _-]/g, '')
        .slice(0, 60) +
      '-' +
      crypto.randomUUID().slice(0, 6),
    dataUrl,
    weight,
    style,
    originalName: font.familyName,
    source: file.name,
    license: font.copyright ?? 'Imported font · check the supplied license before redistribution.',
    axes,
  };
}

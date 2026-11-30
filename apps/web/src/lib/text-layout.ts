import type { TextLayer } from '@pef/shared';
import { variedFont, fontRevision } from './font-engine.js';
export interface LayoutGlyph {
  d: string;
  commands: Array<{ command: string; args: number[] }>;
  matrix: [number, number, number, number, number, number];
}
export interface TextLayout {
  width: number;
  height: number;
  left: number;
  ascent: number;
  glyphs: LayoutGlyph[];
}
const cache = new Map<string, TextLayout>();
/** Shape OpenType glyphs, position kerning/ligatures, then bend their baselines. Units: 100px/em. */
export function textLayout(layer: TextLayer): TextLayout | undefined {
  if (layer.typographyVersion !== 2) return;
  const font = variedFont(layer);
  if (!font) return;
  const key = JSON.stringify([
    fontRevision(),
    layer.fontFamily,
    layer.fontWeight,
    layer.fontStyle,
    layer.fontAxes,
    layer.text,
    layer.letterSpacingEm,
    layer.lineHeight,
    layer.align,
    layer.kerning,
    layer.ligatures,
    layer.curve,
  ]);
  if (cache.has(key)) return cache.get(key);
  const scale = 100 / font.unitsPerEm,
    tracking = layer.letterSpacingEm * 100;
  const runs = layer.text.split('\n').map((line) =>
    font.layout(line, {
      kern: layer.kerning !== 'none',
      liga: layer.ligatures !== false && tracking === 0,
      clig: layer.ligatures !== false && tracking === 0,
    }),
  );
  const widths = runs.map(
      (run) =>
        run.positions.reduce((s, p) => s + p.xAdvance * scale, 0) +
        Math.max(0, run.glyphs.length - 1) * tracking,
    ),
    maxWidth = Math.max(1, ...widths);
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  const glyphs: LayoutGlyph[] = [];
  runs.forEach((run, line) => {
    const total = Math.max(1, widths[line]!),
      bend = ((layer.curve ?? 0) * Math.PI) / 180,
      radius = Math.abs(bend) < 1e-8 ? 0 : total / bend;
    const xShift =
      layer.align === 'center'
        ? (maxWidth - total) / 2
        : layer.align === 'right'
          ? maxWidth - total
          : 0;
    let pen = 0;
    run.glyphs.forEach((glyph, i) => {
      const p = run.positions[i]!,
        advance = p.xAdvance * scale,
        mid = pen + p.xOffset * scale + advance / 2,
        theta = radius ? (mid - total / 2) / radius : 0,
        c = Math.cos(theta),
        s = Math.sin(theta);
      const cx = (radius ? radius * Math.sin(theta) + total / 2 : mid) + xShift,
        cy = (radius ? radius * (1 - Math.cos(theta)) : 0) + line * layer.lineHeight * 100;
      const e = cx - (c * advance) / 2 + s * p.yOffset * scale,
        f = cy - (s * advance) / 2 - c * p.yOffset * scale;
      // Native italic face first; synthesize slant only if no italic outlines are available.
      const slant =
        layer.fontStyle === 'italic' && !/italic|oblique/i.test(font.subfamilyName) ? 0.2 : 0;
      const matrix: [number, number, number, number, number, number] = [
        c * scale,
        s * scale,
        (s + c * slant) * scale,
        (-c + s * slant) * scale,
        e,
        f,
      ];
      const d = glyph.path.toSVG();
      if (d) {
        glyphs.push({ d, matrix, commands: glyph.path.commands });
        for (const [x, y] of [
          [glyph.bbox.minX, glyph.bbox.minY],
          [glyph.bbox.maxX, glyph.bbox.minY],
          [glyph.bbox.maxX, glyph.bbox.maxY],
          [glyph.bbox.minX, glyph.bbox.maxY],
        ]) {
          const px = matrix[0] * x! + matrix[2] * y! + e,
            py = matrix[1] * x! + matrix[3] * y! + f;
          minX = Math.min(minX, px);
          maxX = Math.max(maxX, px);
          minY = Math.min(minY, py);
          maxY = Math.max(maxY, py);
        }
      }
      pen += advance + tracking;
    });
  });
  if (!glyphs.length) {
    minX = 0;
    minY = -75;
    maxX = maxWidth;
    maxY = 25 + (runs.length - 1) * layer.lineHeight * 100;
  }
  for (const g of glyphs) {
    g.matrix[4] -= minX;
    g.matrix[5] -= minY;
  }
  const result = {
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
    left: -minX,
    ascent: -minY,
    glyphs,
  };
  if (cache.size > 160) cache.delete(cache.keys().next().value!);
  cache.set(key, result);
  return result;
}
const combinedPaths = new WeakMap<TextLayout, Path2D>();
export function drawLayout(
  ctx: CanvasRenderingContext2D,
  layout: TextLayout,
  mode: 'fill' | 'stroke',
): void {
  let path = combinedPaths.get(layout);
  if (!path) {
    path = new Path2D();
    for (const glyph of layout.glyphs)
      path.addPath(new Path2D(glyph.d), new DOMMatrix(glyph.matrix));
    combinedPaths.set(layout, path);
  }
  if (mode === 'stroke') ctx.stroke(path);
  else ctx.fill(path);
}
/** Flatten affine glyph transforms for SVG so gradient space and stroke widths remain consistent. */
export function glyphSvgPath(glyph: LayoutGlyph): string {
  const tags: Record<string, string> = {
    moveTo: 'M',
    lineTo: 'L',
    quadraticCurveTo: 'Q',
    bezierCurveTo: 'C',
    closePath: 'Z',
  };
  return glyph.commands
    .map((command) => {
      const tag = tags[command.command];
      if (!tag) throw new Error('Unsupported outline command.');
      const values: number[] = [];
      for (let i = 0; i < command.args.length; i += 2) {
        const x = command.args[i]!,
          y = command.args[i + 1]!,
          m = glyph.matrix;
        values.push(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
      }
      return tag + values.map((n) => Number(n.toFixed(5))).join(' ');
    })
    .join(' ');
}

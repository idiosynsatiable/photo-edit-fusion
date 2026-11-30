import type { Document as EditorDocument, TextLayer, Quad } from '@pef/shared';
import { projectPoint, quadHomography } from '@pef/canvas-engine';
import { textLayout, glyphSvgPath } from './text-layout.js';
import { triangleMatrix, outsetTriangle } from './projective-canvas.js';
import { ensureProjectFonts } from './typography.js';
const xml = (s: string) =>
  s.replace(
    /[<>&"']/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!,
  );
const css = (c: number[]) =>
  `rgba(${Math.round(c[0]! * 255)},${Math.round(c[1]! * 255)},${Math.round(c[2]! * 255)},${c[3]})`;
/** Self-contained SVG of the selected local artwork; lettering is real vector outlines. */
export async function textSvg(doc: EditorDocument, layer: TextLayer): Promise<string> {
  const v = { ...layer, typographyVersion: 2 as const };
  await ensureProjectFonts({ ...doc, layers: { [v.id]: v } });
  const layout = textLayout(v);
  if (!layout) throw new Error('Import the font file to export its real vector outlines.');
  const k = v.fontSizePx / 100,
    w = layout.width * k,
    h = layout.height * k,
    pad = Math.ceil(
      Math.max(
        v.outline?.width ?? 0,
        (v.shadow?.blur ?? 0) * 3 + Math.abs(v.shadow?.x ?? 0),
        (v.shadow?.blur ?? 0) * 3 + Math.abs(v.shadow?.y ?? 0),
      ) + 3,
    ),
    pw = w + pad * 2,
    ph = h + pad * 2;
  const paths = layout.glyphs.map((g) => `<path d="${xml(glyphSvgPath(g))}"/>`).join('');
  let fill = css(v.color),
    defs = '';
  if (v.fill?.kind === 'linear') {
    const angle = (v.fill.angle * Math.PI) / 180,
      dx = Math.cos(angle),
      dy = Math.sin(angle),
      r = (Math.abs(layout.width * dx) + Math.abs(layout.height * dy)) / 2,
      cx = layout.width / 2,
      cy = layout.height / 2;
    defs += `<linearGradient id="paint" gradientUnits="userSpaceOnUse" x1="${cx - dx * r}" y1="${cy - dy * r}" x2="${cx + dx * r}" y2="${cy + dy * r}"><stop stop-color="${css(v.fill.colorA)}"/><stop offset="1" stop-color="${css(v.fill.colorB)}"/></linearGradient>`;
    fill = 'url(#paint)';
  }
  if (v.fill?.kind === 'image' && v.fill.bitmapId && doc.bitmaps[v.fill.bitmapId]) {
    defs += `<pattern id="paint" patternUnits="userSpaceOnUse" width="${layout.width}" height="${layout.height}"><image href="${xml(doc.bitmaps[v.fill.bitmapId]!)}" width="${layout.width}" height="${layout.height}" preserveAspectRatio="none"/></pattern>`;
    fill = 'url(#paint)';
  }
  if (v.shadow) {
    defs += `<filter id="shade" x="-100%" y="-100%" width="300%" height="300%"><feDropShadow dx="${v.shadow.x / k}" dy="${v.shadow.y / k}" stdDeviation="${v.shadow.blur / (2 * k)}" flood-color="${css(v.shadow.color)}"/></filter>`;
  }
  let body = `<g fill="${fill}" stroke="${v.outline ? css(v.outline.color) : 'none'}" stroke-width="${((v.outline?.width ?? 0) * 2) / k}" stroke-linejoin="round" paint-order="stroke fill"${v.shadow ? ' filter="url(#shade)"' : ''}>${paths}</g>`;
  if (v.emboss?.depth) {
    for (const [sign, name, color] of [
      [1, 'highlight', '#fff'],
      [-1, 'lowlight', '#000'],
    ] as const) {
      const a = (v.emboss.angle * Math.PI) / 180;
      defs += `<filter id="${name}" x="-100%" y="-100%" width="300%" height="300%"><feOffset in="SourceAlpha" dx="${(sign * Math.cos(a) * v.emboss.depth) / k}" dy="${(sign * Math.sin(a) * v.emboss.depth) / k}" result="shift"/><feComposite in="SourceAlpha" in2="shift" operator="out" result="rim"/><feFlood flood-color="${color}" flood-opacity="${v.emboss.strength}"/><feComposite in2="rim" operator="in"/></filter>`;
      body += `<g fill="${fill}" filter="url(#${name})">${paths}</g>`;
    }
  }
  defs += `<g id="art" transform="translate(${pad} ${pad}) scale(${k})">${body}</g>`;
  let visible = '<use href="#art"/>',
    minX = 0,
    minY = 0,
    width = pw,
    height = ph;
  if (
    v.warp &&
    v.warp.some(
      (p, i) =>
        Math.abs(p.x - [0, 1, 1, 0][i]!) > 0.0001 || Math.abs(p.y - [0, 0, 1, 1][i]!) > 0.0001,
    )
  ) {
    const H = quadHomography(v.warp),
      q = [
        { x: -pad / w, y: -pad / h },
        { x: (w + pad) / w, y: -pad / h },
        { x: (w + pad) / w, y: (h + pad) / h },
        { x: -pad / w, y: (h + pad) / h },
      ].map((p) => {
        const v = projectPoint(H, p);
        return { x: v.x * w, y: v.y * h };
      }) as Quad,
      mesh = quadHomography(q),
      n = 18;
    const output: string[] = [];
    let index = 0;
    minX = Math.min(...q.map((p) => p.x));
    minY = Math.min(...q.map((p) => p.y));
    width = Math.max(...q.map((p) => p.x)) - minX;
    height = Math.max(...q.map((p) => p.y)) - minY;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const uv = [
            { x: x / n, y: y / n },
            { x: (x + 1) / n, y: y / n },
            { x: (x + 1) / n, y: (y + 1) / n },
            { x: x / n, y: (y + 1) / n },
          ],
          src = uv.map((p) => ({ x: p.x * pw, y: p.y * ph })),
          dst = uv.map((p) => projectPoint(mesh, p));
        for (const ids of [
          [0, 1, 2],
          [0, 2, 3],
        ]) {
          const s = ids.map((i) => src[i]!),
            d = ids.map((i) => dst[i]!),
            m = triangleMatrix(s, d),
            id = 'clip' + index++;
          defs += `<clipPath id="${id}"><polygon points="${outsetTriangle(d).map((p) => p.x + ',' + p.y).join(' ')}"/></clipPath>`;
          output.push(
            `<g clip-path="url(#${id})"><use href="#art" transform="matrix(${m.join(' ')})"/></g>`,
          );
        }
      }
    visible = output.join('');
  }
  const metadata = {
    text: v.text,
    fontFamily: v.fontFamily,
    fontWeight: v.fontWeight,
    fontStyle: v.fontStyle,
    axes: v.fontAxes,
    curve: v.curve,
    kerning: v.kerning,
    source: 'Photo Edit Fusion Typography Lab',
    fontSource: doc.fonts
      ? Object.values(doc.fonts).find((f) => f.family === v.fontFamily)?.source
      : undefined,
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${minX} ${minY} ${width} ${height}"><title>${xml(v.text)}</title><metadata>${xml(JSON.stringify(metadata))}</metadata><defs>${defs}</defs><g opacity="${v.opacity}">${visible}</g></svg>`;
}

import type { TextLayer, Quad } from '@pef/shared';
import { projectPoint, quadHomography } from '@pef/canvas-engine';
import { drawLayout, type TextLayout } from './text-layout.js';
import { drawQuad } from './projective-canvas.js';
const rgba = (c: number[]) => `rgba(${c[0]! * 255},${c[1]! * 255},${c[2]! * 255},${c[3]})`;
export function textFill(
  ctx: CanvasRenderingContext2D,
  layer: TextLayer,
  layout: TextLayout,
  bitmaps?: Map<string, HTMLImageElement | HTMLCanvasElement>,
): string | CanvasGradient | CanvasPattern {
  if (layer.fill?.kind === 'linear') {
    const a = (layer.fill.angle * Math.PI) / 180,
      dx = Math.cos(a),
      dy = Math.sin(a),
      r = (Math.abs(layout.width * dx) + Math.abs(layout.height * dy)) / 2,
      cx = layout.width / 2,
      cy = layout.height / 2;
    const g = ctx.createLinearGradient(cx - dx * r, cy - dy * r, cx + dx * r, cy + dy * r);
    g.addColorStop(0, rgba(layer.fill.colorA));
    g.addColorStop(1, rgba(layer.fill.colorB));
    return g;
  }
  if (layer.fill?.kind === 'image' && layer.fill.bitmapId) {
    const img = bitmaps?.get(layer.fill.bitmapId);
    if (img) {
      const p = ctx.createPattern(img, 'no-repeat');
      if (p) {
        p.setTransform(
          new DOMMatrix([layout.width / img.width, 0, 0, layout.height / img.height, 0, 0]),
        );
        return p;
      }
    }
  }
  return rgba(layer.color);
}
function drawStyled(
  ctx: CanvasRenderingContext2D,
  layer: TextLayer,
  layout: TextLayout,
  scale: number,
  bitmaps?: Map<string, HTMLImageElement | HTMLCanvasElement>,
): void {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = textFill(ctx, layer, layout, bitmaps);
  ctx.lineJoin = 'round';
  if (layer.shadow) {
    const m = ctx.getTransform(),
      norm = Math.max(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d));
    ctx.shadowColor = rgba(layer.shadow.color);
    ctx.shadowBlur = (layer.shadow.blur * norm) / scale;
    ctx.shadowOffsetX = (m.a * layer.shadow.x + m.c * layer.shadow.y) / scale;
    ctx.shadowOffsetY = (m.b * layer.shadow.x + m.d * layer.shadow.y) / scale;
    drawLayout(ctx, layout, 'fill');
    ctx.shadowColor = 'transparent';
  }
  if (layer.outline?.width) {
    ctx.strokeStyle = rgba(layer.outline.color);
    ctx.lineWidth = (layer.outline.width * 2) / scale;
    drawLayout(ctx, layout, 'stroke');
  }
  drawLayout(ctx, layout, 'fill');
  ctx.restore();
}
const rasterCache = new WeakMap<
  TextLayer,
  { scale: number; texture: unknown; canvas: HTMLCanvasElement; pad: number }
>();
/** Layout and font outlines stay vector until effects or projective warping require a raster. */
export function paintAdvancedText(
  ctx: CanvasRenderingContext2D,
  layer: TextLayer,
  layout: TextLayout,
  bitmaps?: Map<string, HTMLImageElement | HTMLCanvasElement>,
): void {
  const k = layer.fontSizePx / 100,
    w = layout.width * k,
    h = layout.height * k,
    ox = -w * layer.transform.anchor.x,
    oy = -h * layer.transform.anchor.y;
  const warped =
    layer.warp &&
    layer.warp.some(
      (p, i) =>
        Math.abs(p.x - [0, 1, 1, 0][i]!) > 0.0001 || Math.abs(p.y - [0, 0, 1, 1][i]!) > 0.0001,
    );
  ctx.save();
  ctx.translate(ox, oy);
  if (!warped && !layer.emboss?.depth) {
    drawStyled(ctx, layer, layout, k, bitmaps);
    ctx.restore();
    return;
  }
  const pad = Math.ceil(
    Math.max(
      layer.outline?.width ?? 0,
      (layer.shadow?.blur ?? 0) * 3 + Math.abs(layer.shadow?.x ?? 0),
      (layer.shadow?.blur ?? 0) * 3 + Math.abs(layer.shadow?.y ?? 0),
    ) + 3,
  );
  const m = ctx.getTransform(),
    wanted = Math.max(1, Math.hypot(m.a, m.b), Math.hypot(m.c, m.d)),
    rw = w + pad * 2,
    rh = h + pad * 2;
  const ratio = Math.min(wanted, 8192 / rw, 8192 / rh, Math.sqrt(16_000_000 / (rw * rh))),
    texture = layer.fill?.bitmapId ? bitmaps?.get(layer.fill.bitmapId) : null;
  let cached = rasterCache.get(layer);
  if (!cached || Math.abs(cached.scale - ratio) > 0.01 || cached.texture !== texture) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(rw * ratio));
    c.height = Math.max(1, Math.ceil(rh * ratio));
    const cctx = c.getContext('2d')!;
    cctx.scale(ratio, ratio);
    cctx.translate(pad, pad);
    drawStyled(cctx, layer, layout, k, bitmaps);
    if (layer.emboss?.depth) {
      const mask = document.createElement('canvas');
      mask.width = c.width;
      mask.height = c.height;
      const a = mask.getContext('2d')!;
      a.scale(ratio, ratio);
      a.translate(pad, pad);
      a.scale(k, k);
      a.fillStyle = '#fff';
      drawLayout(a, layout, 'fill');
      const angle = (layer.emboss.angle * Math.PI) / 180,
        dx = Math.cos(angle) * layer.emboss.depth * ratio,
        dy = Math.sin(angle) * layer.emboss.depth * ratio;
      for (const [sign, color] of [
        [1, '255,255,255'],
        [-1, '0,0,0'],
      ] as const) {
        const rim = document.createElement('canvas');
        rim.width = c.width;
        rim.height = c.height;
        const r = rim.getContext('2d')!;
        r.drawImage(mask, 0, 0);
        r.globalCompositeOperation = 'destination-out';
        r.drawImage(mask, sign * dx, sign * dy);
        r.globalCompositeOperation = 'source-in';
        r.fillStyle = `rgba(${color},${layer.emboss.strength})`;
        r.fillRect(0, 0, rim.width, rim.height);
        cctx.save();
        cctx.setTransform(1, 0, 0, 1, 0, 0);
        cctx.drawImage(rim, 0, 0);
        cctx.restore();
      }
    }
    cached = { canvas: c, pad, scale: ratio, texture };
    rasterCache.set(layer, cached);
  }
  if (warped && layer.warp) {
    const H = quadHomography(layer.warp),
      corners = [
        { x: -pad / w, y: -pad / h },
        { x: (w + pad) / w, y: -pad / h },
        { x: (w + pad) / w, y: (h + pad) / h },
        { x: -pad / w, y: (h + pad) / h },
      ].map((p) => {
        const q = projectPoint(H, p);
        return { x: q.x * w, y: q.y * h };
      }) as Quad;
    drawQuad(ctx, cached.canvas, rw, rh, corners);
  } else ctx.drawImage(cached.canvas, -pad, -pad, rw, rh);
  ctx.restore();
}

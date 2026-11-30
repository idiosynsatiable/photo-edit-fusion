import type { Quad, Vec2 } from '@pef/shared';
import { quadHomography, projectPoint } from '@pef/canvas-engine';
/** Affine mapping source triangle to destination triangle. */
export function triangleMatrix(s: Vec2[], d: Vec2[]): number[] {
  const [p0, p1, p2] = s as [Vec2, Vec2, Vec2],
    [q0, q1, q2] = d as [Vec2, Vec2, Vec2];
  const sx1 = p1.x - p0.x,
    sx2 = p2.x - p0.x,
    sy1 = p1.y - p0.y,
    sy2 = p2.y - p0.y,
    det = sx1 * sy2 - sx2 * sy1;
  const dx1 = q1.x - q0.x,
    dx2 = q2.x - q0.x,
    dy1 = q1.y - q0.y,
    dy2 = q2.y - q0.y;
  const a = (dx1 * sy2 - dx2 * sy1) / det,
    c = (sx1 * dx2 - sx2 * dx1) / det,
    b = (dy1 * sy2 - dy2 * sy1) / det,
    e = (sx1 * dy2 - sx2 * dy1) / det;
  return [a, b, c, e, q0.x - a * p0.x - c * p0.y, q0.y - b * p0.x - e * p0.y];
}
/** Projective texture mapping with clipped affine triangles; no external WebGL dependency. */
export function drawQuad(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  width: number,
  height: number,
  quad: Quad,
  divisions = 18,
): void {
  const h = quadHomography(quad);
  for (let y = 0; y < divisions; y++)
    for (let x = 0; x < divisions; x++) {
      const uv = [
        { x: x / divisions, y: y / divisions },
        { x: (x + 1) / divisions, y: y / divisions },
        { x: (x + 1) / divisions, y: (y + 1) / divisions },
        { x: x / divisions, y: (y + 1) / divisions },
      ];
      const source = uv.map((p) => ({ x: p.x * width, y: p.y * height })),
        dest = uv.map((p) => projectPoint(h, p));
      for (const ids of [
        [0, 1, 2],
        [0, 2, 3],
      ]) {
        const s = ids.map((i) => source[i]!),
          d = ids.map((i) => dest[i]!),
          m = triangleMatrix(s, d),
          center = { x: (d[0]!.x + d[1]!.x + d[2]!.x) / 3, y: (d[0]!.y + d[1]!.y + d[2]!.y) / 3 };
        ctx.save();
        ctx.beginPath();
        d.forEach((p, i) => {
          const dx = p.x - center.x,
            dy = p.y - center.y,
            len = Math.max(0.001, Math.hypot(dx, dy)),
            px = p.x + (dx / len) * 0.35,
            py = p.y + (dy / len) * 0.35;
          if (!i) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.clip();
        ctx.transform(m[0]!, m[1]!, m[2]!, m[3]!, m[4]!, m[5]!);
        ctx.drawImage(image, 0, 0, width, height);
        ctx.restore();
      }
    }
}
/** Rectify an image quadrilateral into a straight text plane. */
export function rectifyQuad(
  source: HTMLCanvasElement,
  quad: Quad,
  width: number,
  height: number,
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(width));
  out.height = Math.max(1, Math.round(height));
  const ctx = out.getContext('2d')!,
    h = quadHomography(quad),
    n = 24;
  if (
    Math.abs(quad[0].x + quad[2].x - quad[1].x - quad[3].x) +
      Math.abs(quad[0].y + quad[2].y - quad[1].y - quad[3].y) <
    0.01
  ) {
    const m = triangleMatrix(
      [quad[0], quad[1], quad[3]],
      [
        { x: 0, y: 0 },
        { x: out.width, y: 0 },
        { x: 0, y: out.height },
      ],
    );
    ctx.setTransform(m[0]!, m[1]!, m[2]!, m[3]!, m[4]!, m[5]!);
    ctx.drawImage(source, 0, 0);
    return out;
  }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const uv = [
        { x: x / n, y: y / n },
        { x: (x + 1) / n, y: y / n },
        { x: (x + 1) / n, y: (y + 1) / n },
        { x: x / n, y: (y + 1) / n },
      ];
      const src = uv.map((p) => projectPoint(h, p)),
        dst = uv.map((p) => ({ x: p.x * out.width, y: p.y * out.height }));
      for (const ids of [
        [0, 1, 2],
        [0, 2, 3],
      ]) {
        const a = ids.map((i) => src[i]!),
          b = ids.map((i) => dst[i]!),
          m = triangleMatrix(a, b);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(b[0]!.x, b[0]!.y);
        ctx.lineTo(b[1]!.x, b[1]!.y);
        ctx.lineTo(b[2]!.x, b[2]!.y);
        ctx.closePath();
        ctx.clip();
        ctx.transform(m[0]!, m[1]!, m[2]!, m[3]!, m[4]!, m[5]!);
        ctx.drawImage(source, 0, 0);
        ctx.restore();
      }
    }
  return out;
}

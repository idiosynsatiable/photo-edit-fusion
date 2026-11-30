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
/** Expand each clip edge by half a pixel, including long thin mesh triangles. */
export function outsetTriangle(points: Vec2[], distance = 0.5): Vec2[] {
  const orientation = Math.sign((points[1]!.x - points[0]!.x) * (points[2]!.y - points[0]!.y) -
    (points[1]!.y - points[0]!.y) * (points[2]!.x - points[0]!.x));
  const normals = points.map((p, i) => {
    const q = points[(i + 1) % 3]!, dx = q.x - p.x, dy = q.y - p.y, length = Math.hypot(dx, dy) || 1;
    return { x: orientation * dy / length, y: -orientation * dx / length };
  });
  return points.map((p, i) => {
    const a = normals[(i + 2) % 3]!, b = normals[i]!,
      scale = distance / Math.max(0.0001, 1 + a.x * b.x + a.y * b.y);
    return { x: p.x + (a.x + b.x) * scale, y: p.y + (a.y + b.y) * scale };
  });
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
          m = triangleMatrix(s, d);
        ctx.save();
        ctx.beginPath();
        outsetTriangle(d).forEach((p, i) => {
          if (!i) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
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
    h = quadHomography(quad);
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
  // Inverse-sample once per output pixel. Triangle clips leave antialiased grid
  // seams in the reference, which can be mistaken for strokes during font fitting.
  const pixels = source.getContext('2d', { willReadFrequently: true })!
    .getImageData(0, 0, source.width, source.height).data;
  const output = ctx.createImageData(out.width, out.height);
  for (let y = 0; y < out.height; y++) for (let x = 0; x < out.width; x++) {
    const p = projectPoint(h, { x: (x + 0.5) / out.width, y: (y + 0.5) / out.height });
    const sx = Math.max(0, Math.min(source.width - 1, p.x - 0.5)),
      sy = Math.max(0, Math.min(source.height - 1, p.y - 0.5)),
      ix = Math.floor(sx), iy = Math.floor(sy), fx = sx - ix, fy = sy - iy;
    let alpha = 0, red = 0, green = 0, blue = 0;
    for (let dy = 0; dy <= 1; dy++) for (let dx = 0; dx <= 1; dx++) {
      const index = (Math.min(source.height - 1, iy + dy) * source.width + Math.min(source.width - 1, ix + dx)) * 4,
        weight = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy), a = pixels[index + 3]! * weight;
      alpha += a; red += pixels[index]! * a; green += pixels[index + 1]! * a; blue += pixels[index + 2]! * a;
    }
    const i = (y * out.width + x) * 4;
    output.data[i] = alpha ? red / alpha : 0;
    output.data[i + 1] = alpha ? green / alpha : 0;
    output.data[i + 2] = alpha ? blue / alpha : 0;
    output.data[i + 3] = alpha;
  }
  ctx.putImageData(output, 0, 0);
  return out;
}

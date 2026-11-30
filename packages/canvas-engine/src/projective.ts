import type { Quad, Vec2 } from '@pef/shared';
export function validQuad(q: Quad): boolean {
  if (!q.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))) return false;
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i]!,
      b = q[(i + 1) % 4]!,
      c = q[(i + 2) % 4]!,
      cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-8) return false;
    if (!sign) sign = Math.sign(cross);
    else if (Math.sign(cross) !== sign) return false;
  }
  return sign > 0;
}
/** Unit-square to convex quadrilateral homography, row-major, H33=1. */
export function quadHomography(q: Quad): number[] {
  if (!validQuad(q)) throw new Error('Use four clockwise, non-crossing perspective corners.');
  const [p0, p1, p2, p3] = q,
    dx1 = p1.x - p2.x,
    dx2 = p3.x - p2.x,
    dx3 = p0.x - p1.x + p2.x - p3.x,
    dy1 = p1.y - p2.y,
    dy2 = p3.y - p2.y,
    dy3 = p0.y - p1.y + p2.y - p3.y;
  const det = dx1 * dy2 - dx2 * dy1;
  const g = Math.abs(dx3) + Math.abs(dy3) < 1e-10 ? 0 : (dx3 * dy2 - dx2 * dy3) / det;
  const h = Math.abs(dx3) + Math.abs(dy3) < 1e-10 ? 0 : (dx1 * dy3 - dx3 * dy1) / det;
  return [
    p1.x - p0.x + g * p1.x,
    p3.x - p0.x + h * p3.x,
    p0.x,
    p1.y - p0.y + g * p1.y,
    p3.y - p0.y + h * p3.y,
    p0.y,
    g,
    h,
    1,
  ];
}
export function projectPoint(m: number[], p: Vec2): Vec2 {
  const d = m[6]! * p.x + m[7]! * p.y + 1;
  if (Math.abs(d) < 1e-8) throw new Error('Perspective is too extreme.');
  return { x: (m[0]! * p.x + m[1]! * p.y + m[2]!) / d, y: (m[3]! * p.x + m[4]! * p.y + m[5]!) / d };
}

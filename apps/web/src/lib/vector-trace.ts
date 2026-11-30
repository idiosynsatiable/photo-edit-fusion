import type { InkSample } from './visual-font-match.js';
import type { Vec2, Quad } from '@pef/shared';
import { quadHomography, projectPoint } from '@pef/canvas-engine';
function simplify(points: Vec2[], tolerance: number): Vec2[] {
  if (points.length < 4) return points;
  const start = points[0]!,
    end = points.at(-1)!,
    dx = end.x - start.x,
    dy = end.y - start.y,
    denom = dx * dx + dy * dy;
  let best = 0,
    index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!,
      t = denom
        ? Math.max(0, Math.min(1, ((p.x - start.x) * dx + (p.y - start.y) * dy) / denom))
        : 0,
      d = Math.hypot(p.x - start.x - t * dx, p.y - start.y - t * dy);
    if (d > best) {
      best = d;
      index = i;
    }
  }
  if (best <= tolerance) return [start, end];
  return [
    ...simplify(points.slice(0, index + 1), tolerance).slice(0, -1),
    ...simplify(points.slice(index), tolerance),
  ];
}
/** Trace the observed silhouettes, including counters; never invent an unseen alphabet. */
export function traceInk(
  sample: Pick<InkSample, 'width' | 'height' | 'mask'>,
  tolerance = 0.6,
): Vec2[][] {
  const { width: w, height: h, mask } = sample,
    edges = new Map<number, number[]>();
  let edgeCount = 0;
  const filled = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x]! >= 128;
  function edge(x0: number, y0: number, x1: number, y1: number) {
    if (++edgeCount > 250_000)
      throw new Error('The selection has too much texture. Crop a cleaner line of lettering.');
    const key = y0 * (w + 1) + x0,
      list = edges.get(key) ?? [];
    list.push(y1 * (w + 1) + x1);
    edges.set(key, list);
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (filled(x, y)) {
        if (!filled(x, y - 1)) edge(x, y, x + 1, y);
        if (!filled(x + 1, y)) edge(x + 1, y, x + 1, y + 1);
        if (!filled(x, y + 1)) edge(x + 1, y + 1, x, y + 1);
        if (!filled(x - 1, y)) edge(x, y + 1, x, y);
      }
  const paths: Vec2[][] = [];
  while (edges.size) {
    const start = edges.keys().next().value!,
      points: Vec2[] = [];
    let at = start,
      limit = 0;
    do {
      points.push({ x: at % (w + 1), y: Math.floor(at / (w + 1)) });
      const list = edges.get(at);
      if (!list?.length) break;
      at = list.pop()!;
      if (!list.length) edges.delete(points.at(-1)!.y * (w + 1) + points.at(-1)!.x);
      if (++limit > 250_000) throw new Error('The trace is too complex.');
    } while (at !== start);
    if (points.length < 4) continue;
    let area = 0;
    for (let i = 0; i < points.length; i++) {
      const a = points[i]!,
        b = points[(i + 1) % points.length]!;
      area += a.x * b.y - b.x * a.y;
    }
    if (Math.abs(area) < 4) continue;
    const half = Math.floor(points.length / 2),
      a = simplify(points.slice(0, half + 1), tolerance),
      b = simplify([...points.slice(half), points[0]!], tolerance);
    paths.push([...a.slice(0, -1), ...b.slice(0, -1)]);
  }
  return paths;
}
export function contoursPath(contours: Vec2[][], map: (p: Vec2) => Vec2 = (p) => p): string {
  return contours
    .map(
      (points) =>
        points
          .map((p, i) => {
            const q = map(p);
            return (i ? 'L' : 'M') + q.x.toFixed(3) + ' ' + q.y.toFixed(3);
          })
          .join(' ') + ' Z',
    )
    .join(' ');
}
export function traceInQuad(
  contours: Vec2[][],
  width: number,
  height: number,
  quad: Quad,
): { pathData: string; width: number; height: number; position: Vec2 } {
  const H = quadHomography(quad),
    minX = Math.min(...quad.map((p) => p.x)),
    minY = Math.min(...quad.map((p) => p.y)),
    w = Math.max(...quad.map((p) => p.x)) - minX,
    h = Math.max(...quad.map((p) => p.y)) - minY;
  return {
    pathData: contoursPath(contours, (p) => {
      const q = projectPoint(H, { x: p.x / width, y: p.y / height });
      return { x: q.x - minX, y: q.y - minY };
    }),
    width: w,
    height: h,
    position: { x: minX, y: minY },
  };
}
const xml = (s: string) =>
  s.replace(
    /[<>&"']/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!,
  );
export function traceSvg(
  width: number,
  height: number,
  pathData: string,
  color: number[],
  name = 'Observed lettering',
): string {
  const fill =
    '#' +
    color
      .slice(0, 3)
      .map((c) =>
        Math.round(c * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><title>${xml(name)}</title><desc>Vector contours of the selected visible lettering. This is artwork, not a recovered font.</desc><path fill="${fill}" fill-opacity="${color[3] ?? 1}" fill-rule="evenodd" d="${xml(pathData)}"/></svg>`;
}

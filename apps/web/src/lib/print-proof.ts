import type { Document, TextLayer } from '@pef/shared';
export const pointsToPixels = (points: number, ppi: number): number => points * ppi / 72;
export const pixelsToPoints = (pixels: number, ppi: number): number => pixels * 72 / ppi;
export function printMetrics(layer: TextLayer, ppi: number, exportScale = 1): { points: number; emPixels: number; inkPixels: number; thin: boolean } {
  const emPixels = layer.fontSizePx * Math.abs(layer.transform.scale.y) * exportScale;
  const inkPixels = emPixels * (layer.inkMetrics?.height ?? 0.75);
  return { points: pixelsToPoints(emPixels, ppi), emPixels, inkPixels, thin: inkPixels < 8 };
}
export function fineTextLayers(doc: Document, ppi: number, exportScale = 1): Array<{ id: string; name: string; points: number; inkPixels: number }> {
  return Object.values(doc.layers).filter((l): l is TextLayer => l.type === 'text' && l.visible && l.opacity > 0 && !!l.text.trim())
    .map((l) => ({ id: l.id, name: l.name, ...printMetrics(l, ppi, exportScale) }))
    .filter((l) => l.points < 6 || l.inkPixels < 8);
}
export function issuerUrl(input: string): string | undefined {
  try {
    const u = new URL(input);
    if (u.protocol !== 'https:' || u.username || u.password || !u.hostname.includes('.')) return;
    return u.href;
  } catch { return; }
}


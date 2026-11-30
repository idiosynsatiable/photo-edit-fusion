import { describe, expect, it } from 'vitest';
import { createDocument, addTextLayer } from '@pef/canvas-engine';
import { pointsToPixels, pixelsToPoints, printMetrics, fineTextLayers, issuerUrl } from '../lib/print-proof.js';
import { DocumentSchema } from '@pef/shared';
describe('print proof', () => {
  it('converts physical size and counts transformed raster detail at export scale', () => {
    expect(pointsToPixels(3, 600)).toBe(25); expect(pixelsToPoints(25, 600)).toBe(3);
    const d = structuredClone(addTextLayer(createDocument({ width: 800, height: 400 }), { text: 'SMALL', fontSizePx: 12 }));
    const l = Object.values(d.layers)[0]!;
    if (l.type !== 'text') throw new Error('text expected');
    l.transform.scale.y = 0.5; l.inkMetrics = { width: 3, height: 0.7, left: 0, ascent: 0.7 };
    expect(printMetrics(l, 300)).toMatchObject({ points: 1.44, emPixels: 6, inkPixels: 4.199999999999999, thin: true });
    expect(printMetrics(l, 600, 2).points).toBeCloseTo(1.44);
    expect(fineTextLayers(d, 300)).toHaveLength(1); l.visible = false; expect(fineTextLayers(d, 300)).toHaveLength(0);
  });
  it('preserves reference PPI through schema validation and rejects impossible values', () => {
    const d = createDocument({ width: 800, height: 400 }); d.printPpi = 600;
    expect(DocumentSchema.parse(d).printPpi).toBe(600);
    expect(DocumentSchema.safeParse({ ...d, printPpi: 0 }).success).toBe(false);
    expect(DocumentSchema.safeParse({ ...d, printPpi: 2401 }).success).toBe(false);
  });
  it('allows explicit HTTPS issuer shortcuts without credentials or executable schemes', () => {
    expect(issuerUrl('https://bank.example/portal')).toBe('https://bank.example/portal');
    for (const value of ['javascript:alert(1)', 'http://bank.example', 'https://user:secret@bank.example', 'file:///tmp/bank', 'garbage'])
      expect(issuerUrl(value)).toBeUndefined();
  });
});


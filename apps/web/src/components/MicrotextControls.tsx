import React, { useEffect, useRef, useState } from 'react';
import type { TextLayer, Document } from '@pef/shared';
import { layerWorldBounds } from '@pef/canvas-engine';
import { useEditorStore } from '../store/editor-store.js';
import { printMetrics, pointsToPixels, fineTextLayers } from '../lib/print-proof.js';
import { renderDocument, loadBitmaps } from '../lib/render.js';
import { Icon } from './Icon.js';
export function MicrotextControls({ layer }: { layer: TextLayer }): React.JSX.Element {
  const s = useEditorStore(), ppi = s.doc.printPpi ?? 300, metrics = printMetrics(layer, ppi);
  const [proof, setProof] = useState(false);
  function size(points: number): void {
    if (!Number.isFinite(points) || points < 0.1 || points > 300) return;
    s.patchLayer(layer.id, { fontSizePx: pointsToPixels(points, ppi) / Math.max(0.001, Math.abs(layer.transform.scale.y)) });
  }
  return <div className="microtext-controls">
    <h3>Microtext &amp; print proof</h3>
    <div className="field-grid">
      <label className="field">Effective size (pt)<input aria-label="Effective text size (pt)" type="number" min={0.1} max={300} step={0.1} value={Number(metrics.points.toFixed(3))} onChange={(e) => size(Number(e.target.value))} /></label>
      <label className="field">Project print PPI<input aria-label="Project print PPI" type="number" min={1} max={1200} value={ppi} onChange={(e) => { const v = Number(e.target.value); if (Number.isInteger(v) && v >= 1 && v <= 1200) s.commit('Set project print resolution', (d) => { d.printPpi = v; }); }} /></label>
    </div>
    <div className="button-row">{[1, 2, 3, 6].map((pt) => <button key={pt} onClick={() => size(pt)}>{pt} pt</button>)}</div>
    <p className="muted">{metrics.emPixels.toFixed(2)} px/em · about {metrics.inkPixels.toFixed(1)} pixels of ink height at project resolution.</p>
    {metrics.thin && <p role="status" className="error">Very little pixel detail remains. Inspect the magnified raster proof; increasing the PPI label alone will not restore detail.</p>}
    <p className="muted">Ordinary small text. This does not create certified security microprinting.</p>
    <button className="wide" onClick={() => setProof(true)}>Inspect microtext proof</button>
    {proof && <PrintProof doc={s.doc} layer={layer} onClose={() => setProof(false)} />}
  </div>;
}
function PrintProof({ doc, layer, onClose }: { doc: Document; layer: TextLayer; onClose: () => void }): React.JSX.Element {
  const raster = useRef<HTMLCanvasElement>(null), vector = useRef<HTMLCanvasElement>(null), [error, setError] = useState(''), [ready, setReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const cache = new Map<string, HTMLImageElement | HTMLCanvasElement>(); await loadBitmaps(doc, cache);
      if (cancelled) return;
      const b = layerWorldBounds(layer), x = Math.max(0, Math.floor(b.minX) - 6), y = Math.max(0, Math.floor(b.minY) - 6);
      const w = Math.max(1, Math.min(512, doc.width - x, Math.ceil(b.maxX) - x + 6)), h = Math.max(1, Math.min(128, doc.height - y, Math.ceil(b.maxY) - y + 6));
      if (x >= doc.width || y >= doc.height) throw new Error('Move the selected text onto the canvas to inspect it.');
      const native = document.createElement('canvas'); native.width = w; native.height = h;
      const n = native.getContext('2d')!; n.translate(-x, -y); renderDocument({ doc, ctx: n, bitmapCache: cache });
      const out = raster.current!, detail = vector.current!;
      out.width = detail.width = w * 8; out.height = detail.height = h * 8;
      const r = out.getContext('2d')!; r.imageSmoothingEnabled = false; r.drawImage(native, 0, 0, out.width, out.height);
      const v = detail.getContext('2d')!; v.scale(8, 8); v.translate(-x, -y); renderDocument({ doc, ctx: v, bitmapCache: cache });
      setReady(true);
    })().catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)); });
    return () => { cancelled = true; };
  }, [doc, layer]);
  return <div className="modal-backdrop" onClick={onClose}><section className="editor-modal micro-proof-modal" role="dialog" aria-modal="true" aria-label="Microtext proof" onClick={(e) => e.stopPropagation()}>
    <header><h2>Microtext proof</h2><button aria-label="Close microtext proof" onClick={onClose}><Icon name="close" /></button></header>
    <p className="muted">Cropped canvas detail at 8× magnification. The first view enlarges the actual pixels; the second redraws vectors at higher resolution for comparison. Display size is not a calibrated physical print size.</p>
    <h3>Actual project pixels · 8×</h3><div className="micro-proof-scroll checker"><canvas aria-label="Magnified raster proof" ref={raster} /></div>
    <h3>Higher-resolution redraw · 8×</h3><div className="micro-proof-scroll checker"><canvas aria-label="Higher-resolution text reference" ref={vector} /></div>
    <p className="muted">Raster imagery retains its original detail in both views. An actual paper proof is needed to assess the printer, ink, paper and scaling.</p>
    {ready && <p role="status">Proof ready · {doc.printPpi ?? 300} PPI project reference</p>}
    {fineTextLayers(doc, doc.printPpi ?? 300).length > 0 && <p className="muted">Use PNG or vector lettering exports when preserving fine edges matters.</p>}
    {error && <p role="alert" className="error">{error}</p>}
  </section></div>;
}


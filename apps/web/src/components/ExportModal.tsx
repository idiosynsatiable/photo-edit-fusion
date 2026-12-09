import React, { useEffect, useMemo, useState } from 'react';
import { useEditorStore } from '../store/editor-store.js';
import { createExportCanvas, exportImage, type ExportFormat } from '../lib/editor-files.js';
import { PRINT_PAPERS, printLayout, type Paper, type PrintPlacement } from '../lib/print-layout.js';
import { layerWorldBounds } from '@pef/canvas-engine';
import { Icon } from './Icon.js';

const INCHES_TO_MM = 25.4;
const POINTS_PER_INCH = 72;

export function ExportModal({ onClose }: { onClose: () => void }): React.JSX.Element {
  const doc = useEditorStore((s) => s.doc);
  const selectedId = useEditorStore((s) => s.selectedLayerId);
  const layer = selectedId ? doc.layers[selectedId] : null;
  const [onlyLayer, setOnlyLayer] = useState(false);
  const source = useMemo(() => {
    if (!onlyLayer || !layer) return doc;
    const bounds = layerWorldBounds(layer);
    const x = Math.floor(bounds.minX), y = Math.floor(bounds.minY);
    const position = { x: layer.transform.position.x - x, y: layer.transform.position.y - y };
    return {
      ...doc,
      width: Math.max(1, Math.ceil(bounds.maxX) - x),
      height: Math.max(1, Math.ceil(bounds.maxY) - y),
      background: [0, 0, 0, 0] as typeof doc.background,
      layerOrder: [layer.id],
      layers: { [layer.id]: { ...layer, visible: true, transform: { ...layer.transform, position } } },
    };
  }, [doc, layer, onlyLayer]);

  const [format, setFormat] = useState<ExportFormat>('png');
  const [customWidth, setCustomWidth] = useState<number | null>(null);
  const [quality, setQuality] = useState(.92);
  const [background, setBackground] = useState('transparent');
  const [ppi, setPpi] = useState(300);
  const [unit, setUnit] = useState<'in' | 'cm'>('in');
  const [paper, setPaper] = useState<Paper>('artwork');
  const [landscape, setLandscape] = useState(false);
  const [marginMm, setMarginMm] = useState(6.35);
  const [fit, setFit] = useState<PrintPlacement['fit']>('contain');
  const [grayscale, setGrayscale] = useState(false);
  const [proof, setProof] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pdf = format === 'pdf';
  const placement = useMemo<PrintPlacement | undefined>(() => pdf && paper !== 'artwork'
    ? { paper, landscape, margin: marginMm * POINTS_PER_INCH / INCHES_TO_MM, fit }
    : undefined, [pdf, paper, landscape, marginMm, fit]);
  const layout = useMemo(() => {
    if (!placement) return undefined;
    try { return printLayout(placement, source.width, source.height); }
    catch { return undefined; }
  }, [placement, source.width, source.height]);
  const invalidMargins = Boolean(placement && !layout);
  const artworkWidth = customWidth ?? source.width;
  const artworkHeight = Math.max(1, Math.round(artworkWidth * source.height / source.width));
  const width = layout ? Math.round(layout.pageWidth * ppi / POINTS_PER_INCH) : artworkWidth;
  const height = layout ? Math.round(layout.pageHeight * ppi / POINTS_PER_INCH) : artworkHeight;
  const unitsPerInch = unit === 'cm' ? 2.54 : 1;
  const printWidth = unitsPerInch * (layout ? layout.pageWidth / POINTS_PER_INCH : width / Math.max(1, ppi));
  const printHeight = unitsPerInch * (layout ? layout.pageHeight / POINTS_PER_INCH : height / Math.max(1, ppi));
  const artworkScale = layout ? layout.scale * ppi / POINTS_PER_INCH : width / source.width;
  const lowDetail = ppi < 240 || artworkScale > 1 || Object.values(source.layers).some((item) =>
    item.type === 'image' && item.visible &&
    ppi / Math.max(.001, Math.abs(item.transform.scale.x) * artworkScale, Math.abs(item.transform.scale.y) * artworkScale) < 240);

  useEffect(() => {
    setProof('');
    if (!pdf || invalidMargins) return;
    let current = true;
    const previewRatio = layout ? layout.pageWidth / layout.pageHeight : source.width / source.height;
    const previewWidth = Math.max(1, Math.min(360, Math.round(240 * previewRatio)));
    const previewHeight = Math.max(1, Math.round(previewWidth / previewRatio));
    const timer = window.setTimeout(() => {
      void createExportCanvas(source, previewWidth, previewHeight, background === 'transparent' ? '#ffffff' : background, layout)
        .then((ctx) => { if (current) setProof(ctx.canvas.toDataURL()); })
        .catch(() => { if (current) setProof('unavailable'); });
    }, 100);
    return () => { current = false; window.clearTimeout(timer); };
  }, [pdf, source, background, layout, invalidMargins]);

  function close() {
    if (!busy) onClose();
  }

  async function run() {
    setBusy(true);
    setError('');
    try {
      await exportImage(source, { format, width, height, quality, background, ppi, placement, grayscale });
      useEditorStore.getState().setNotice('Your export is ready. Check Downloads or your device share sheet.');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-backdrop" onClick={close}><section className="editor-modal" role="dialog" aria-modal="true" aria-label="Export image" onClick={(e) => e.stopPropagation()}>
    <header><h2>Export image</h2><button aria-label="Close export" disabled={busy} onClick={close}><Icon name="close" /></button></header>
    <fieldset disabled={busy}>
      {layer && <label className="check-field"><input type="checkbox" checked={onlyLayer} onChange={(e) => { setOnlyLayer(e.target.checked); setCustomWidth(null); }} />Export selected layer as a sticker</label>}
      <label className="field">Format<select aria-label="Format" value={format} onChange={(e) => setFormat(e.target.value as ExportFormat)}><option value="png">PNG · transparent, lossless</option><option value="jpeg">JPEG · smaller photo files</option><option value="webp">WebP · compact with transparency</option><option value="pdf">PDF · lossless print page</option></select></label>
      {pdf && <>
        <label className="field">Paper size<select aria-label="Paper size" value={paper} onChange={(e) => setPaper(e.target.value as Paper)}>
          <option value="artwork">Artwork size</option>
          {Object.entries(PRINT_PAPERS).map(([id, item]) => <option key={id} value={id}>{item.label}</option>)}
        </select></label>
        {placement && <>
          <div className="field-grid">
            <label className="field">Orientation<select aria-label="Orientation" value={landscape ? 'landscape' : 'portrait'} onChange={(e) => setLandscape(e.target.value === 'landscape')}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label>
            <label className="field">Placement<select aria-label="Placement" value={fit} onChange={(e) => setFit(e.target.value as PrintPlacement['fit'])}><option value="contain">Fit entire image</option><option value="cover">Fill and crop</option></select></label>
          </div>
          <label className="field">Margin on each edge (mm)<input type="number" min={0} step="any" value={marginMm} onChange={(e) => setMarginMm(Number(e.target.value))} /></label>
        </>}
        <label className="field">Print color<select aria-label="Print color" value={grayscale ? 'gray' : 'color'} onChange={(e) => setGrayscale(e.target.value === 'gray')}><option value="color">Color</option><option value="gray">Grayscale</option></select></label>
        {proof && proof !== 'unavailable' && <div className="print-proof"><img src={proof} alt="Print preview" style={{ filter: grayscale ? 'grayscale(1)' : undefined }} /></div>}
        {proof === 'unavailable' && <p className="muted">The print preview could not be displayed.</p>}
        {invalidMargins && <p role="alert" className="error">The margins leave no room for the artwork.</p>}
      </>}
      <div className="field-grid">
        <label className="field">Width (px)<input type="number" min={1} max={8192} value={width} readOnly={Boolean(placement)} onChange={(e) => setCustomWidth(Number(e.target.value))} /></label>
        <label className="field">Height (px)<input readOnly value={height} /></label>
      </div>
      <h3>Print size</h3>
      <div className="field-grid">
        <label className="field">Resolution (PPI)<input type="number" min={1} max={1200} value={ppi} onChange={(e) => setPpi(Number(e.target.value))} /></label>
        <label className="field">Units<select aria-label="Print units" value={unit} onChange={(e) => setUnit(e.target.value as 'in' | 'cm')}><option value="in">Inches</option><option value="cm">Centimeters</option></select></label>
      </div>
      <div className="field-grid">
        <label className="field">Print width ({unit})<input aria-label="Print width" type="number" min={.01} step={.01} readOnly={Boolean(placement)} value={Number(printWidth.toFixed(2))} onChange={(e) => setCustomWidth(Math.max(1, Math.round(Number(e.target.value) / unitsPerInch * ppi)))} /></label>
        <label className="field">Print height ({unit})<input aria-label="Print height" readOnly value={printHeight.toFixed(2)} /></label>
      </div>
      <p className="muted">{pdf ? 'Print at Actual Size to keep these dimensions.' : format === 'webp' ? 'WebP uses pixel dimensions. Choose PNG or JPEG to embed print density.' : 'Print density is embedded in the file. Your printer may apply its own scaling.'}</p>
      {lowDetail && <p role="status" className="error">Some imagery is below 240 effective PPI or will be enlarged. Inspect fine edges at 100% before printing.</p>}
      {(format === 'jpeg' || format === 'webp') && <label className="field">Quality · {Math.round(quality * 100)}%<input type="range" min={.1} max={1} step={.01} value={quality} onChange={(e) => setQuality(Number(e.target.value))} /></label>}
      <label className="field">Background<select aria-label="Background" value={background} onChange={(e) => setBackground(e.target.value)}><option value="transparent">{format === 'jpeg' || pdf ? 'White behind transparent areas' : 'Preserve transparency'}</option><option value="#ffffff">White</option><option value="#000000">Black</option></select></label>
    </fieldset>
    {error && <p role="alert" className="error">{error}</p>}
    <button className="primary wide" disabled={busy || invalidMargins} onClick={() => void run()}><Icon name="export" />{busy ? 'Exporting…' : `Export ${format.toUpperCase()}`}</button>
  </section></div>;
}

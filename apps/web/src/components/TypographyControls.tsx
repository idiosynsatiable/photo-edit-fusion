import React, { useEffect, useRef, useState } from 'react';
import type { Layer, TextLayer, Quad } from '@pef/shared';
import { useEditorStore, validSize } from '../store/editor-store.js';
import { FONT_CATALOG } from '../lib/font-catalog.js';
import { fontFor, fontSupports, prepareFont } from '../lib/font-engine.js';
import { ensureProjectFonts } from '../lib/typography.js';
import { textSvg } from '../lib/text-svg.js';
import { readFileAsDataUrl, loadImage, downloadBlob } from '../lib/file-utils.js';
const hex = (c: number[]) =>
  '#' +
  c
    .slice(0, 3)
    .map((v) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
const rgba = (h: string): [number, number, number, number] => [
  parseInt(h.slice(1, 3), 16) / 255,
  parseInt(h.slice(3, 5), 16) / 255,
  parseInt(h.slice(5, 7), 16) / 255,
  1,
];
const FLAT: Quad = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];
export function TypographyControls({ layer }: { layer: TextLayer }): React.JSX.Element {
  const s = useEditorStore(),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [, setVersion] = useState(0),
    request = useRef(0);
  useEffect(() => {
    let cancelled = false;
    setReady(false);
    const candidate = FONT_CATALOG.find((f) => f.family === layer.fontFamily);
    void Promise.all(
      (candidate?.weights ?? [layer.fontWeight]).map((weight) =>
        prepareFont(layer.fontFamily, layer.fontStyle, weight, s.doc),
      ),
    )
      .then(() => {
        if (!cancelled) {
          setReady(true);
          setVersion((v) => v + 1);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [layer.fontFamily, layer.fontStyle]);
  const font = fontFor(layer),
    axes = font?.variationAxes ?? {},
    catalog = FONT_CATALOG.find((f) => f.family === layer.fontFamily),
    asset = Object.values(s.doc.fonts ?? {}).find((f) => f.family === layer.fontFamily);
  function patch(value: Partial<TextLayer>): void {
    s.patchLayer(layer.id, { ...value, typographyVersion: 2 } as Partial<Layer>);
  }
  async function family(value: string): Promise<void> {
    const token = ++request.current;
    setBusy(true);
    setError('');
    try {
      await ensureProjectFonts({
        ...s.doc,
        layers: {
          ...s.doc.layers,
          [layer.id]: { ...layer, fontFamily: value, typographyVersion: 2, fontAxes: {} },
        },
      });
      if (token === request.current) patch({ fontFamily: value, fontAxes: {} });
    } catch (e) {
      setError(String(e));
    } finally {
      if (token === request.current) setBusy(false);
    }
  }
  async function style(value: 'normal' | 'italic'): Promise<void> {
    const token = ++request.current;
    setBusy(true);
    setError('');
    try {
      await Promise.all((catalog?.weights ?? [layer.fontWeight]).map((weight) =>
        prepareFont(layer.fontFamily, value, weight, s.doc),
      ));
      await ensureProjectFonts({ ...s.doc, layers: {
        [layer.id]: { ...layer, fontStyle: value, typographyVersion: 2 },
      } });
      if (token === request.current) patch({ fontStyle: value });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (token === request.current) setBusy(false);
    }
  }
  async function exportSvg(): Promise<void> {
    setBusy(true);
    setError('');
    try {
      const xml = await textSvg(useEditorStore.getState().doc, layer);
      await downloadBlob(new Blob([xml], { type: 'image/svg+xml' }), 'lettering-outlines.svg');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  async function texture(file?: File): Promise<void> {
    if (!file) return;
    setError('');
    try {
      if (file.size > 40 * 1024 * 1024) throw new Error('Choose an image smaller than 40 MB.');
      const data = await readFileAsDataUrl(file),
        img = await loadImage(data);
      if (!validSize(img.naturalWidth, img.naturalHeight))
        throw new Error('Choose a texture up to 8192 px per side and 16 megapixels.');
      const id = crypto.randomUUID();
      s.commit('Set text image fill', (d) => {
        d.bitmaps[id] = data;
        const l = d.layers[layer.id];
        if (l?.type === 'text') {
          l.typographyVersion = 2;
          l.fill = { kind: 'image', bitmapId: id, colorA: l.color, colorB: [1, 1, 1, 1], angle: 0 };
        }
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <div className="typography-controls">
      <h3>Typography Lab</h3>
      <label className="field">
        Font family
        <select
          aria-label="Font family"
          disabled={busy}
          value={layer.fontFamily}
          onChange={(e) => void family(e.target.value)}
        >
          {[
            ...new Set([
              layer.fontFamily,
              ...FONT_CATALOG.map((f) => f.family),
              ...Object.values(s.doc.fonts ?? {}).map((f) => f.family),
            ]),
          ].map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
      </label>
      <p className="muted">
        {asset?.originalName ?? layer.fontFamily} · {catalog?.license ?? 'Imported font'}
        <br />
        {asset?.source ?? catalog?.category ?? 'System font'}
      </p>
      {ready && font && !fontSupports(layer.fontFamily, layer.text) && (
        <p className="error">
          This font does not contain every character. Import a font with the required glyphs.
        </p>
      )}
      {ready && !font && (
        <p className="muted">
          Import this font file or choose a bundled family to use outline rendering, font axes and
          curved lettering.
        </p>
      )}
      <fieldset disabled={!ready || busy || !font}>
        {axes.wght ? (
          <Slider
            label="Font weight"
            value={layer.fontWeight}
            min={Math.max(100, axes.wght.min)}
            max={Math.min(900, axes.wght.max)}
            onChange={(v) => patch({ fontWeight: v })}
          />
        ) : (
          <label className="field">
            Font weight
            <select
              aria-label="Font weight"
              value={layer.fontWeight}
              onChange={(e) => patch({ fontWeight: Number(e.target.value) })}
            >
              {[
                ...new Set([
                  layer.fontWeight,
                  ...(catalog?.weights ?? [Number(asset?.weight) || 400]),
                ]),
              ].map((w) => (
                <option value={w} key={w}>
                  {w}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          Font style
          <select
            aria-label="Font style"
            value={layer.fontStyle}
            onChange={(e) => void style(e.target.value as 'normal' | 'italic')}
          >
            {[
              ...new Set([layer.fontStyle, ...(catalog?.styles ?? [asset?.style ?? 'normal'])]),
            ].map((style) => (
              <option key={style}>{style}</option>
            ))}
          </select>
        </label>
        {Object.entries(axes)
          .filter(([tag]) => tag !== 'wght' && tag !== 'ital')
          .map(([tag, a]) => (
            <label className="field" key={tag}>
              {a.name} ({tag})
              <input
                aria-label={`Font axis ${tag}`}
                type="number"
                min={a.min}
                max={a.max}
                step={0.1}
                value={layer.fontAxes?.[tag] ?? a.default}
                onChange={(e) =>
                  patch({
                    fontAxes: {
                      ...layer.fontAxes,
                      [tag]: Math.max(a.min, Math.min(a.max, Number(e.target.value))),
                    },
                  })
                }
              />
              <small>
                {a.min}–{a.max}
              </small>
            </label>
          ))}
        <div className="button-row">
          <button onClick={() => patch({ fontAxes: {} })}>Reset font axes</button>
        </div>
        <label className="check-field">
          <input
            aria-label="Use font kerning"
            type="checkbox"
            checked={layer.kerning !== 'none'}
            onChange={(e) => patch({ kerning: e.target.checked ? 'normal' : 'none' })}
          />
          Use font kerning
        </label>
        <label className="check-field">
          <input
            aria-label="Use ligatures"
            type="checkbox"
            checked={layer.ligatures !== false}
            onChange={(e) => patch({ ligatures: e.target.checked })}
          />
          Use ligatures
        </label>
        <Slider
          label="Letter arc (degrees)"
          value={layer.curve ?? 0}
          min={-160}
          max={160}
          onChange={(v) => patch({ curve: v })}
        />
        <h3>Perspective</h3>
        <div className="button-row">
          <button
            onClick={() => {
              if (!layer.warp) patch({ warp: FLAT });
              s.setActiveTool('text-perspective');
            }}
          >
            Edit perspective on canvas
          </button>
          <button
            onClick={() =>
              patch({
                warp: [
                  { x: 0.2, y: 0 },
                  { x: 0.8, y: 0 },
                  { x: 1, y: 1 },
                  { x: 0, y: 1 },
                ],
              })
            }
          >
            Recede top
          </button>
          <button onClick={() => patch({ warp: undefined })}>Reset perspective</button>
        </div>
        <h3>Fill &amp; relief</h3>
        <label className="field">
          Text fill
          <select
            aria-label="Text fill"
            value={layer.fill?.kind ?? 'solid'}
            onChange={(e) =>
              patch({
                fill:
                  e.target.value === 'solid'
                    ? undefined
                    : {
                        kind: e.target.value as 'linear' | 'image',
                        colorA: layer.color,
                        colorB: [1, 1, 1, 1],
                        angle: 0,
                        ...(layer.fill?.bitmapId ? { bitmapId: layer.fill.bitmapId } : {}),
                      },
              })
            }
          >
            <option value="solid">Solid color</option>
            <option value="linear">Gradient</option>
            <option value="image">Image texture</option>
          </select>
        </label>
        {layer.fill?.kind === 'linear' && (
          <>
            <div className="field-grid">
              {(['colorA', 'colorB'] as const).map((key, i) => (
                <label className="field" key={key}>
                  Gradient {i + 1}
                  <input
                    aria-label={`Gradient color ${i + 1}`}
                    type="color"
                    value={hex(layer.fill![key])}
                    onChange={(e) =>
                      patch({ fill: { ...layer.fill!, [key]: rgba(e.target.value) } })
                    }
                  />
                </label>
              ))}
            </div>
            <Slider
              label="Gradient angle"
              min={-180}
              max={180}
              value={layer.fill.angle}
              onChange={(v) => patch({ fill: { ...layer.fill!, angle: v } })}
            />
          </>
        )}
        {layer.fill?.kind === 'image' && (
          <label className="field">
            Fill image
            <input
              aria-label="Text fill image"
              type="file"
              accept="image/*"
              onChange={(e) => {
                void texture(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
        )}
        <label className="check-field">
          <input
            aria-label="Emboss lettering"
            type="checkbox"
            checked={!!layer.emboss}
            onChange={(e) =>
              patch({
                emboss: e.target.checked ? { depth: 2, strength: 0.65, angle: 45 } : undefined,
              })
            }
          />
          Emboss lettering
        </label>
        {layer.emboss && (
          <>
            <Slider
              label="Emboss depth"
              min={0}
              max={12}
              value={layer.emboss.depth}
              onChange={(v) => patch({ emboss: { ...layer.emboss!, depth: v } })}
            />
            <Slider
              label="Emboss strength"
              min={0}
              max={100}
              value={Math.round(layer.emboss.strength * 100)}
              onChange={(v) => patch({ emboss: { ...layer.emboss!, strength: v / 100 } })}
            />
            <Slider
              label="Emboss light angle"
              min={-180}
              max={180}
              value={layer.emboss.angle}
              onChange={(v) => patch({ emboss: { ...layer.emboss!, angle: v } })}
            />
          </>
        )}
        <button className="wide" disabled={busy} onClick={() => void exportSvg()}>
          {busy ? 'Preparing…' : 'Export lettering as SVG outlines'}
        </button>
        <p className="muted">
          SVG contains editable glyph paths. Save Project retains editable text and imported fonts.
        </p>
      </fieldset>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}
function Slider({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}): React.JSX.Element {
  const s = useEditorStore();
  return (
    <label className="field range-field">
      <span>
        {label}
        <output>{value}</output>
      </span>
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        value={value}
        onPointerDown={() => s.beginGesture()}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={() => s.endGesture('Change ' + label.toLowerCase())}
        onPointerCancel={() => s.cancelGesture()}
      />
    </label>
  );
}

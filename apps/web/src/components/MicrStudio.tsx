import React, { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon.js';
import { loadImage, readFileAsDataUrl, downloadBlob } from '../lib/file-utils.js';
import { readMicrImage, type OpticalRead } from '../lib/micr-reader.js';
import { micrSpecimen, loadMicrReference, MICR_REFERENCES, type MicrFormat } from '../lib/micr-reference.js';
import { issuerUrl } from '../lib/print-proof.js';
export function MicrStudio({ onClose }: { onClose: () => void }): React.JSX.Element {
  const [tab, setTab] = useState<'read' | 'sample' | 'issue'>('read'), [format, setFormat] = useState<MicrFormat>('e13b');
  const source = useRef<HTMLCanvasElement>(null), specimen = useRef<HTMLCanvasElement>(null), image = useRef<HTMLImageElement | null>(null), operation = useRef<AbortController | null>(null), session = useRef(0);
  const [fontsReady, setFontsReady] = useState(false);
  const [ready, setReady] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [reading, setReading] = useState<OpticalRead | null>(null);
  const [fileHash, setFileHash] = useState(''), [portal, setPortal] = useState(''), [savedPortal, setSavedPortal] = useState(''), [portalMessage, setPortalMessage] = useState('');
  useEffect(() => {
    let cancelled = false;
    void Promise.all([loadMicrReference('e13b'), loadMicrReference('cmc7')]).then(() => { if (!cancelled) setFontsReady(true); }).catch((e) => { if (!cancelled) setError(String(e)); });
    try { const value = localStorage.getItem('pef-issuer-portal') ?? ''; const url = issuerUrl(value) ?? ''; setPortal(url); setSavedPortal(url); } catch { setPortalMessage('This device cannot save the portal link. You can still open a valid address.'); }
    return () => { cancelled = true; session.current++; operation.current?.abort(); };
  }, []);
  useEffect(() => {
    let cancelled = false;
    if (tab === 'sample') {
      setReady(false); setError('');
      void micrSpecimen(format).then((canvas) => {
        if (cancelled || !specimen.current) return;
        specimen.current.width = canvas.width; specimen.current.height = canvas.height; specimen.current.getContext('2d')!.drawImage(canvas, 0, 0); setReady(true);
      }).catch((e) => { if (!cancelled) setError(String(e)); });
    }
    if (tab === 'read' && image.current && source.current) {
      source.current.width = image.current.naturalWidth; source.current.height = image.current.naturalHeight;
      source.current.getContext('2d')!.drawImage(image.current, 0, 0);
    }
    return () => { cancelled = true; };
  }, [tab, format]);
  function cancel(): void { session.current++; operation.current?.abort(); operation.current = null; setBusy(false); }
  async function choose(file?: File): Promise<void> {
    cancel(); const token = ++session.current; setError(''); setReading(null); setFileHash(''); image.current = null; setReady(false);
    if (!file) return;
    setBusy(true);
    try {
      if (!file.type.startsWith('image/')) throw new Error('Choose a PNG, JPEG or other supported scan image.');
      if (file.size > 20 * 1024 * 1024) throw new Error('Choose a cropped scan smaller than 20 MB.');
      const img = await loadImage(await readFileAsDataUrl(file));
      if (img.naturalWidth * img.naturalHeight > 4_000_000 || img.naturalWidth > 8192 || img.naturalHeight > 8192) throw new Error('Choose one cropped line up to 4 megapixels and 8192 px per side.');
      const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
      if (token !== session.current || !source.current) return;
      const canvas = source.current; canvas.width = img.naturalWidth; canvas.height = img.naturalHeight; canvas.getContext('2d')!.drawImage(img, 0, 0);
      image.current = img; setReady(true); setFileHash([...new Uint8Array(digest)].map((v) => v.toString(16).padStart(2, '0')).join(''));
    } catch (e) { if (token === session.current) setError(e instanceof Error ? e.message : String(e)); }
    finally { if (token === session.current) setBusy(false); }
  }
  async function read(): Promise<void> {
    if (!source.current || !image.current) return;
    const token = ++session.current, controller = new AbortController(); operation.current = controller; setBusy(true); setError(''); setReading(null);
    try {
      const c = source.current, result = await readMicrImage(c.getContext('2d')!.getImageData(0, 0, c.width, c.height), format, controller.signal);
      if (token === session.current && !controller.signal.aborted) setReading(result);
    } catch (e) { if (token === session.current && !controller.signal.aborted) setError(e instanceof Error ? e.message : String(e)); }
    finally { if (token === session.current) setBusy(false); }
  }
  async function exportSample(): Promise<void> {
    if (!ready) return;
    try { const c = await micrSpecimen(format); const blob = await new Promise<Blob>((resolve, reject) => c.toBlob((b) => b ? resolve(b) : reject(new Error('Could not export sample.')), 'image/png')); await downloadBlob(blob, 'SPECIMEN-' + MICR_REFERENCES[format].label + '.png'); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }
  function report(): void {
    if (!reading) return;
    void downloadBlob(new Blob([JSON.stringify({ kind: 'optical-reference-reading', version: 1, sourceSha256: fileHash, reading }, null, 2)], { type: 'application/json' }), 'micr-optical-review.json').catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }
  const validatedPortal = issuerUrl(portal);
  return <div className="modal-backdrop" onClick={() => { cancel(); onClose(); }}><section className="editor-modal micr-studio" role="dialog" aria-modal="true" aria-label="MICR workspace" onClick={(e) => e.stopPropagation()}>
    <header><div><span className="eyebrow">SPECIALIZED TYPOGRAPHY</span><h2>MICR workspace</h2></div><button aria-label="Close MICR workspace" onClick={() => { cancel(); onClose(); }}><Icon name="close" /></button></header>
    {fontsReady && <p className="muted" role="status">Reference fonts loaded on this device</p>}
    <div className="micr-tabs" role="tablist" aria-label="MICR workflows">{([['read', 'Read scan'], ['sample', 'Design sample'], ['issue', 'Authorized issuance']] as const).map(([id, title]) => <button key={id} role="tab" aria-selected={tab === id} disabled={busy} onClick={() => { setTab(id); setError(''); }}>{title}</button>)}</div>
    {tab !== 'issue' && <><label className="field">Reference format<select aria-label="MICR reference format" value={format} disabled={busy} onChange={(e) => { setFormat(e.target.value as MicrFormat); setReading(null); }}><option value="e13b">E-13B · Nimra optical reference</option><option value="cmc7">CMC-7 · visual reference</option></select></label><p className="muted">{MICR_REFERENCES[format].source}<br />{MICR_REFERENCES[format].note}</p></>}
    {tab === 'read' && <>
      <p>Read one straight, cropped line from an existing scan. The original file stays unchanged. Processing happens on this device.</p>
      <label className="field">Scan image<input aria-label="MICR scan image" type="file" accept="image/*" disabled={busy} onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ''; }} /></label>
      <div className="micr-source checker"><canvas aria-label="MICR source scan" ref={source} /></div>
      <button className="primary wide" disabled={busy || !image.current} onClick={() => void read()}>{busy ? 'Reading…' : 'Read optical lettering'}</button>
      {busy && <button onClick={cancel}>Cancel reading</button>}
      {reading && <div className="micr-reading">
        <h3>Optical reading · review required</h3>
        <label className="field">Recognized characters<textarea aria-label="MICR recognized characters" readOnly value={reading.text} /></label>
        <p className="muted">Visual fit {Math.round(reading.score * 100)} / 100. A question mark means the result is ambiguous. This score is not an accuracy probability.</p>
        <div className="micr-glyphs">{reading.glyphs.map((g, i) => <span key={i} className={g.text === '?' ? 'uncertain' : ''} title={'Suggestion: ' + g.suggestion + '; visual fit ' + Math.round(g.score * 100)}>{g.text}</span>)}</div>
        <p>{reading.note}</p><button onClick={report}>Export optical review report</button>
        <p className="muted">The report contains recognized text and a source-file fingerprint. It is not saved automatically with your project.</p>
      </div>}
    </>}
    {tab === 'sample' && <>
      <p>A fixed font-reference sheet with prominent specimen marks. It contains no bank, account, payee or payment fields.</p>
      <div className="micr-specimen"><canvas aria-label="MICR specimen artwork" ref={specimen} /></div>
      <button className="primary wide" disabled={!ready} onClick={() => void exportSample()}>Export labeled specimen PNG</button>
      <p className="muted">These reference fonts stay separate from the editable photo font catalog. The exported sheet retains its specimen marks.</p>
    </>}
    {tab === 'issue' && <>
      <h3>Use your bank or approved check provider</h3><p>Issue real checks through the service authorized for your account. This workspace can keep a shortcut to that service; it does not issue checks, connect to an account or transmit payment instructions.</p>
      <label className="field">Issuer portal address<input aria-label="Issuer portal address" type="url" placeholder="https://your-bank.example" value={portal} onChange={(e) => { setPortal(e.target.value); setPortalMessage(''); }} /></label>
      <button disabled={!validatedPortal} onClick={() => { if (!validatedPortal) return; try { localStorage.setItem('pef-issuer-portal', validatedPortal); setSavedPortal(validatedPortal); setPortalMessage('Issuer shortcut saved on this device.'); } catch { setPortalMessage('Could not save the shortcut.'); } }}>Save issuer shortcut</button>
      {validatedPortal && <a className="issuer-link" href={validatedPortal} target="_blank" rel="noopener noreferrer">Open issuer portal ↗</a>}
      {portal && !validatedPortal && <p role="alert" className="error">Enter an HTTPS address without embedded usernames or passwords.</p>}
      <p className="muted">User-supplied shortcut{savedPortal ? ' · saved locally' : ''}. The app has not verified or connected this provider. Review the address and sign in directly with your provider. Do not enter banking credentials here.</p>
      {portalMessage && <p role="status">{portalMessage}</p>}
    </>}
    {error && <p role="alert" className="error">{error}</p>}
  </section></div>;
}


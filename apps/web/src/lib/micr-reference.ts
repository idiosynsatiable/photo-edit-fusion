import e13bUrl from '../assets/micr-reference/nimra-reference.otf?url';
import cmc7Url from '../assets/micr-reference/cmc7-visual.ttf?url';
export type MicrFormat = 'e13b' | 'cmc7';
export const MICR_REFERENCES = {
  e13b: { label: 'E-13B', family: 'PEF E13B Reference', url: e13bUrl, alphabet: '0123456789\u2446\u2447\u2448\u2449',
    source: 'Nimra · Abdullah Arif · SIL Open Font License 1.1', note: 'Optical reference font. No magnetic or bank conformance certification.' },
  cmc7: { label: 'CMC-7', family: 'PEF CMC7 Visual Reference', url: cmc7Url, alphabet: '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    source: 'CMC7 · Harold Lohner · public domain', note: 'Visual imitation, including invented glyphs. Not a certified CMC-7 production font. Optical reads may need manual correction.' },
} as const;
const pending = new Map<MicrFormat, Promise<void>>();
export function loadMicrReference(format: MicrFormat): Promise<void> {
  if (!pending.has(format)) {
    const ref = MICR_REFERENCES[format];
    pending.set(format, (async () => {
      const face = new FontFace(ref.family, 'url("' + ref.url + '")');
      await face.load(); document.fonts.add(face);
    })().catch((error) => { pending.delete(format); throw error; }));
  }
  return pending.get(format)!;
}
/** Fixed nonpayment artwork. These reference faces never enter the editor's editable font catalog. */
export async function micrSpecimen(format: MicrFormat): Promise<HTMLCanvasElement> {
  await loadMicrReference(format);
  const ref = MICR_REFERENCES[format], canvas = document.createElement('canvas');
  canvas.width = 1200; canvas.height = 480;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f9f5ec'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#164d54'; ctx.font = 'bold 30px sans-serif'; ctx.fillText(ref.label + ' · FONT REFERENCE', 48, 62);
  ctx.font = '72px "' + ref.family + '"'; ctx.fillText('0123456789', 48, 200);
  ctx.font = '18px sans-serif'; ctx.fillText(ref.source, 48, 370);
  ctx.fillText('Fixed sample digits. Not a check, payment instruction or conformance proof.', 48, 404);
  ctx.save(); ctx.translate(600, 245); ctx.rotate(-0.12);
  ctx.font = 'bold 54px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(150,30,30,0.72)';
  ctx.fillText('SPECIMEN · NOT FOR PAYMENT', 0, 0); ctx.restore();
  ctx.fillStyle = '#961e1e'; ctx.font = 'bold 22px sans-serif'; ctx.fillText('SPECIMEN · NOT FOR PAYMENT', 48, 450);
  return canvas;
}


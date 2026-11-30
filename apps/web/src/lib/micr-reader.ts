import { sampleInk } from './visual-font-match.js';
import { loadMicrReference, MICR_REFERENCES, type MicrFormat } from './micr-reference.js';
interface Run { start: number; end: number }
interface Glyph { char: string; mask: Float32Array; aspect: number }
export interface OpticalGlyph { text: string; suggestion: string; score: number; margin: number; x: number; width: number }
export interface OpticalRead { format: MicrFormat; text: string; score: number; reviewRequired: boolean; glyphs: OpticalGlyph[]; note: string }
const GRID_W = 24, GRID_H = 40;
function runs(mask: Uint8ClampedArray, width: number, height: number): Run[] {
  const list: Run[] = []; let start = -1;
  for (let x = 0; x <= width; x++) {
    let ink = 0; if (x < width) for (let y = 0; y < height; y++) if (mask[y * width + x]! > 127) ink++;
    const active = ink >= Math.max(1, Math.round(height * 0.08));
    if (active && start < 0) start = x;
    if (!active && start >= 0) { list.push({ start, end: x }); start = -1; }
  }
  return list;
}
function shape(mask: Uint8ClampedArray, width: number, height: number, left: number, right: number): { mask: Float32Array; aspect: number } {
  let top = height, bottom = -1, minX = right, maxX = left;
  for (let y = 0; y < height; y++) for (let x = left; x < right; x++) if (mask[y * width + x]! > 127) {
    top = Math.min(top, y); bottom = Math.max(bottom, y); minX = Math.min(minX, x); maxX = Math.max(maxX, x);
  }
  if (bottom < top) return { mask: new Float32Array(GRID_W * GRID_H), aspect: 0 };
  const w = maxX - minX + 1, h = bottom - top + 1, out = new Float32Array(GRID_W * GRID_H);
  for (let y = 0; y < GRID_H; y++) for (let x = 0; x < GRID_W; x++) {
    let value = 0;
    for (const oy of [0.25, 0.75]) for (const ox of [0.25, 0.75]) {
      const sx = Math.min(maxX, minX + Math.floor((x + ox) * w / GRID_W)), sy = Math.min(bottom, top + Math.floor((y + oy) * h / GRID_H));
      value += mask[sy * width + sx]! / 255;
    }
    out[y * GRID_W + x] = value / 4;
  }
  return { mask: out, aspect: w / h };
}
const templates = new Map<MicrFormat, Promise<Glyph[]>>();
async function glyphs(format: MicrFormat): Promise<Glyph[]> {
  if (!templates.has(format)) templates.set(format, (async () => {
    await loadMicrReference(format);
    const canvas = document.createElement('canvas'); canvas.width = 240; canvas.height = 160;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const result: Glyph[] = [];
    for (const char of MICR_REFERENCES[format].alphabet) {
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 240, 160); ctx.fillStyle = '#000';
      ctx.font = '100px "' + MICR_REFERENCES[format].family + '"'; ctx.fillText(char, 20, 125);
      const ink = sampleInk(ctx.getImageData(0, 0, 240, 160));
      result.push({ char, ...shape(ink.mask, ink.width, ink.height, 0, ink.width) });
    }
    return result;
  })().catch((error) => { templates.delete(format); throw error; }));
  return templates.get(format)!;
}
function match(target: { mask: Float32Array; aspect: number }, refs: Glyph[]): { char: string; score: number; margin: number } {
  const scores = refs.map((ref) => {
    let diff = 0, mass = 0;
    for (let i = 0; i < target.mask.length; i++) { diff += Math.abs(target.mask[i]! - ref.mask[i]!); mass += target.mask[i]! + ref.mask[i]!; }
    return { char: ref.char, score: Math.max(0, 1 - diff / Math.max(1, mass) - 0.16 * Math.abs(Math.log(Math.max(0.01, target.aspect) / ref.aspect))) };
  }).sort((a, b) => b.score - a.score);
  return { ...scores[0]!, margin: scores[0]!.score - (scores[1]?.score ?? 0) };
}
/** Experimental optical transcription only. No magnetic-signal, account, routing or payment validation. */
export async function readMicrImage(image: ImageData, format: MicrFormat, signal?: AbortSignal): Promise<OpticalRead> {
  if (image.width * image.height > 4_000_000) throw new Error('Choose a cropped line up to 4 megapixels.');
  const ink = sampleInk(image);
  if (ink.height < 16) throw new Error('This lettering has too little detail. Use a clearer scan of the original line.');
  if (ink.width / ink.height < 1.2 || ink.height > 400) throw new Error('Choose one straight line with plain background, without other document content.');
  const columns = runs(ink.mask, ink.width, ink.height), refs = await glyphs(format);
  if (!columns.length || columns.length > 1200) throw new Error('Could not separate this line. Crop more tightly around the lettering.');
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  type Step = { cost: number; chars: OpticalGlyph[] };
  const dp: Array<Step | undefined> = new Array(columns.length + 1); dp[0] = { cost: 0, chars: [] };
  for (let i = 0; i < columns.length; i++) {
    if (!dp[i]) continue;
    const counts = format === 'cmc7' ? [7] : [1, 2, 3];
    for (const count of counts) {
      if (i + count > columns.length) continue;
      const left = columns[i]!.start, right = columns[i + count - 1]!.end;
      if (right - left > ink.height * 2) continue;
      const fit = match(shape(ink.mask, ink.width, ink.height, left, right), refs);
      const cost = dp[i]!.cost + 1.05 - fit.score;
      if (!dp[i + count] || cost < dp[i + count]!.cost) dp[i + count] = {
        cost, chars: [...dp[i]!.chars, { text: fit.score < 0.76 || fit.margin < 0.025 ? '?' : fit.char, suggestion: fit.char,
          score: fit.score, margin: fit.margin, x: ink.x + left, width: right - left }],
      };
    }
    if (i % 30 === 0) { await new Promise((r) => setTimeout(r, 0)); if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError'); }
  }
  const chosen = dp[columns.length];
  if (!chosen?.chars.length || chosen.chars.length > 180) throw new Error('The line does not match the reference layout. Verify the format or transcribe it manually.');
  const score = chosen.chars.reduce((sum, item) => sum + item.score, 0) / chosen.chars.length;
  if (score < 0.7) throw new Error('No reliable optical match. Keep the original scan and review this line manually.');
  return { format, text: chosen.chars.map((g) => g.text).join(''), score, glyphs: chosen.chars,
    reviewRequired: true, note: 'Experimental visual transcription. Every character needs comparison with the original. Not magnetic MICR verification, account validation or payment authorization.' };
}


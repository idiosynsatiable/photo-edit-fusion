/** A single-page PDF with a losslessly compressed rendition of the canvas. */
export async function encodePrintPdf(ctx: CanvasRenderingContext2D, ppi: number, options?: { pageWidth?: number; pageHeight?: number; grayscale?: boolean }): Promise<Blob> {
  const { width, height } = ctx.canvas;
  if (!Number.isFinite(ppi) || ppi < 1 || ppi > 1200) {
    throw new Error('Choose a PDF resolution from 1 to 1,200 PPI.');
  }
  const pageWidth = (options?.pageWidth ?? width * 72 / ppi).toFixed(5);
  const pageHeight = (options?.pageHeight ?? height * 72 / ppi).toFixed(5);
  if (Math.max(Number(pageWidth), Number(pageHeight)) > 14400) {
    throw new Error('The PDF page exceeds 200 inches. Increase PPI or reduce the pixel dimensions.');
  }
  if (typeof CompressionStream === 'undefined') {
    throw new Error('PDF compression is unavailable on this device. Update your browser or export PNG.');
  }

  const channels = options?.grayscale ? 1 : 3;
  let row = 0;
  const pixels = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(controller) {
      const rows = Math.min(32, height - row);
      const rgba = ctx.getImageData(0, row, width, rows).data;
      const samples = new Uint8Array(width * rows * channels);
      for (let source = 0, target = 0; source < rgba.length; source += 4, target += channels) {
        const r = rgba[source]!, g = rgba[source + 1]!, b = rgba[source + 2]!;
        if (channels === 1) {
          samples[target] = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
        } else {
          samples[target] = r;
          samples[target + 1] = g;
          samples[target + 2] = b;
        }
      }
      controller.enqueue(samples);
      row += rows;
      if (row === height) controller.close();
    },
  });
  const image = await new Response(pixels.pipeThrough(new CompressionStream('deflate'))).blob();

  const ascii = new TextEncoder();
  const parts: BlobPart[] = [];
  const offsets: number[] = [];
  let length = 0;
  const append = (part: string | Blob | Uint8Array<ArrayBuffer>) => {
    const bytes = typeof part === 'string' ? ascii.encode(part) : part;
    parts.push(bytes);
    length += bytes instanceof Blob ? bytes.size : bytes.byteLength;
  };
  const beginObject = () => {
    offsets.push(length);
    append(`${offsets.length} 0 obj\n`);
  };
  const object = (value: string) => {
    beginObject();
    append(`${value}\nendobj\n`);
  };

  append('%PDF-1.4\n');
  append(Uint8Array.of(37, 226, 227, 207, 211, 10));
  object('<< /Type /Catalog /Pages 2 0 R >>');
  object('<< /Type /Pages /Count 1 /Kids [3 0 R] >>');
  object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Photo 4 0 R >> >> /Contents 5 0 R >>`);
  beginObject();
  append(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /${channels === 1 ? 'DeviceGray' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /FlateDecode /Length ${image.size} >>\nstream\n`);
  append(image);
  append('\nendstream\nendobj\n');
  const drawing = `q\n${pageWidth} 0 0 ${pageHeight} 0 0 cm\n/Photo Do\nQ\n`;
  object(`<< /Length ${ascii.encode(drawing).byteLength} >>\nstream\n${drawing}endstream`);

  const startXref = length;
  const xref = offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  append(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${xref}trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${startXref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

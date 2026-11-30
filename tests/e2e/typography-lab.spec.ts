import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
test.beforeEach(async ({ page }) => {
  page.on('dialog', (d) => d.accept());
});
async function project(page: Page): Promise<any> {
  const e = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save Project', exact: true }).click();
  return JSON.parse(await readFile((await (await e).path())!, 'utf8'));
}
async function poster(page: Page): Promise<void> {
  await page.goto('/');
  const data = await page.evaluate(async () => {
    await document.fonts.load('400 90px "Bebas Neue"');
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 190;
    const x = c.getContext('2d')!;
    x.fillStyle = '#f9f5ec';
    x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = '#164d54';
    x.font = '400 90px "Bebas Neue"';
    x.fillText('OMEGA LAB', 45, 130);
    return c.toDataURL().split(',')[1]!;
  });
  await page
    .locator('#open-image-input')
    .setInputFiles({
      name: 'lettering.png',
      mimeType: 'image/png',
      buffer: Buffer.from(data, 'base64'),
    });
  await page.getByRole('tab', { name: 'Edit', exact: true }).click();
  await expect(page.getByText('Image properties', { exact: true })).toBeVisible();
}
async function selectLettering(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Font Extract (F)', exact: true }).click();
  const c = page.getByLabel('Font source image', { exact: true });
  await expect(page.getByRole('button', { name: 'Scan whole image', exact: true })).toBeEnabled();
  const b = (await c.boundingBox())!;
  await page.mouse.move(b.x + b.width * 0.04, b.y + b.height * 0.15);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.86, b.y + b.height * 0.84, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Export traced SVG', exact: true })).toBeVisible();
}
async function addText(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Text (T)', exact: true }).click();
  await page.getByLabel('Text', { exact: true }).fill('OMEGA LAB');
  await page.getByLabel('Font family', { exact: true }).selectOption('Archivo');
  await expect(page.getByLabel('Font axis wdth', { exact: true })).toBeEnabled();
  await page.getByLabel('Font size', { exact: true }).fill('130');
}
test('font axes change actual geometry and curved lettering exports as vector paths', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await addText(page);
  await page.getByLabel('Font axis wdth', { exact: true }).fill('75');
  const narrow = Number(await page.getByLabel('Layer width', { exact: true }).inputValue());
  await page.getByLabel('Font axis wdth', { exact: true }).fill('125');
  await expect
    .poll(async () => Number(await page.getByLabel('Layer width', { exact: true }).inputValue()))
    .toBeGreaterThan(narrow * 1.2);
  const flat = Number(await page.getByLabel('Layer height', { exact: true }).inputValue());
  await page.getByLabel('Letter arc (degrees)', { exact: true }).fill('100');
  await expect
    .poll(async () => Number(await page.getByLabel('Layer height', { exact: true }).inputValue()))
    .toBeGreaterThan(flat * 1.3);
  await page.getByLabel('Text fill', { exact: true }).selectOption('linear');
  await page.getByLabel('Gradient color 1', { exact: true }).fill('#d7fa86');
  await page.getByLabel('Gradient color 2', { exact: true }).fill('#2bc7ca');
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export lettering as SVG outlines', exact: true }).click();
  const svg = await readFile((await (await event).path())!, 'utf8');
  expect(svg).toContain('<path');
  expect(svg).not.toContain('<text');
  expect(svg).toContain('linearGradient');
  const decoded = await page.evaluate(async (svg) => {
    const i = new Image();
    i.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));
    await i.decode();
    const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight;
    const x = c.getContext('2d')!; x.drawImage(i, 0, 0);
    const pixels = x.getImageData(0, 0, c.width, c.height).data;
    let ink = 0, lime = 0, cyan = 0;
    for (let p = 0; p < pixels.length; p += 4) if (pixels[p + 3]! > 200) {
      ink++; if (pixels[p]! > pixels[p + 2]! + 30) lime++;
      if (pixels[p + 2]! > pixels[p]! + 30) cyan++;
    }
    return { w: i.naturalWidth, h: i.naturalHeight, ink, lime, cyan };
  }, svg);
  expect(decoded.w).toBeGreaterThan(300);
  expect(decoded.h).toBeGreaterThan(100);
  expect(decoded.ink).toBeGreaterThan(1000);
  expect(decoded.lime).toBeGreaterThan(100);
  expect(decoded.cyan).toBeGreaterThan(100);
  const saved = await project(page),
    text = saved.document.layers[saved.document.layerOrder[0]];
  expect(text.curve).toBe(100);
  expect(text.fontAxes.wdth).toBe(125);
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('tab', { name: 'Layers', exact: true }).click();
  await page.getByRole('button', { name: /Select Text/ }).click();
  await page.getByRole('tab', { name: 'Edit', exact: true }).click();
  await expect(page.getByLabel('Letter arc (degrees)', { exact: true })).toHaveValue('100');
  await page.screenshot({ path: test.info().outputPath('typography-lab-curve.png') });
});
test('source lettering traces into an editable vector layer and self-contained SVG', async ({
  page,
}) => {
  await poster(page);
  await selectLettering(page);
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export traced SVG', exact: true }).click();
  const svg = await readFile((await (await event).path())!, 'utf8');
  expect(svg).toContain('fill-rule="evenodd"');
  expect(svg.match(/M/g)!.length).toBeGreaterThan(8);
  await page.getByRole('button', { name: 'Add traced vector lettering', exact: true }).click();
  await expect(page.getByText('Vector properties', { exact: true })).toBeVisible();
  const saved = await project(page),
    l = saved.document.layers[saved.document.layerOrder.at(-1)];
  expect(l.shape).toBe('path');
  expect(l.pathData.length).toBeGreaterThan(100);
  expect(saved.document.layerOrder).toHaveLength(2);
  const first = /M([\d.]+) ([\d.]+)/.exec(l.pathData)!,
    canvas = (await page.locator('.artboard').boundingBox())!,
    x =
      canvas.x +
      ((l.transform.position.x + Number(first[1])) * canvas.width) / saved.document.width,
    y =
      canvas.y +
      ((l.transform.position.y + Number(first[2])) * canvas.height) / saved.document.height;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 3, y + 3, { steps: 3 });
  await page.mouse.up();
  const changed = await project(page);
  expect(changed.document.layers[l.id].pathData).not.toBe(l.pathData);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  expect((await project(page)).document.layers[l.id].pathData).toBe(l.pathData);
  await page.screenshot({ path: test.info().outputPath('typography-lab-vector.png') });
});
test('perspective corners are editable and undoable without flattening the text', async ({
  page,
}) => {
  await addText(page);
  await page.getByRole('button', { name: 'Recede top', exact: true }).click();
  const before = await project(page),
    layer = before.document.layers[before.document.layerOrder[0]];
  expect(layer.warp[0].x).toBe(0.2);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  expect((await project(page)).document.layers[layer.id].warp).toBeUndefined();
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await page.getByRole('button', { name: 'Edit perspective on canvas', exact: true }).click();
  const state = await project(page),
    l = state.document.layers[layer.id],
    box = (await page.locator('.artboard').boundingBox())!,
    width = l.inkMetrics.width * l.fontSizePx,
    height = l.inkMetrics.height * l.fontSizePx,
    scale = box.width / state.document.width;
  const x = box.x + (l.transform.position.x - width * 0.5 + l.warp[0].x * width) * scale,
    y = box.y + (l.transform.position.y - height * 0.5 + l.warp[0].y * height) * scale;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + width * 0.2 * scale, y + height * 0.1 * scale, { steps: 6 });
  await page.mouse.up();
  expect((await project(page)).document.layers[layer.id].warp[0].x).toBeGreaterThan(l.warp[0].x + 0.1);
});
test('source perspective is straightened before matching and reapplied to editable text', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('/');
  const quad = [
    { x: 60, y: 30 },
    { x: 570, y: 0 },
    { x: 620, y: 160 },
    { x: 10, y: 190 },
  ];
  const data = await page.evaluate(async (quad) => {
    const { drawQuad } = await import('/src/lib/projective-canvas.ts');
    await document.fonts.load('400 90px "Bebas Neue"');
    const src = document.createElement('canvas');
    src.width = 640;
    src.height = 190;
    const c = src.getContext('2d')!;
    c.fillStyle = '#f9f5ec';
    c.fillRect(0, 0, 640, 190);
    c.fillStyle = '#164d54';
    c.font = '400 90px "Bebas Neue"';
    c.fillText('OMEGA LAB', 45, 130);
    const out = document.createElement('canvas');
    out.width = 640;
    out.height = 190;
    const x = out.getContext('2d')!;
    x.fillStyle = '#f9f5ec';
    x.fillRect(0, 0, 640, 190);
    drawQuad(x, src, 640, 190, quad as any);
    return out.toDataURL().split(',')[1]!;
  }, quad);
  await page
    .locator('#open-image-input')
    .setInputFiles({
      name: 'perspective-lettering.png',
      mimeType: 'image/png',
      buffer: Buffer.from(data, 'base64'),
    });
  await selectLettering(page);
  const source = (await page.getByLabel('Font source image', { exact: true }).boundingBox())!;
  for (let i = 0; i < 4; i++) {
    const handle = (await page
      .getByRole('button', { name: 'Source perspective corner ' + (i + 1), exact: true })
      .boundingBox())!;
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      source.x + (quad[i]!.x / 640) * source.width,
      source.y + (quad[i]!.y / 190) * source.height,
      { steps: 5 },
    );
    await page.mouse.up();
  }
  const opacity = await page.getByLabel('Straightened lettering reference', { exact: true }).evaluate((c: HTMLCanvasElement) => {
    const pixels = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let min = 255;
    for (let y = 2; y < c.height - 2; y++) for (let x = 2; x < c.width - 2; x++)
      min = Math.min(min, pixels[(y * c.width + x) * 4 + 3]!);
    return min;
  });
  expect(opacity).toBe(255);
  await page.getByLabel('Recognized wording', { exact: true }).fill('OMEGA LAB');
  await page.getByRole('button', { name: 'Auto-match font & appearance', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Add matched editable text', exact: true }),
  ).toBeVisible({ timeout: 60_000 });
  await page.screenshot({ path: test.info().outputPath('typography-lab-fit.png') });
  await page.getByRole('button', { name: 'Add matched editable text', exact: true }).click();
  const doc = (await project(page)).document,
    layer = doc.layers[doc.layerOrder.at(-1)];
  expect(layer.type).toBe('text');
  expect(layer.typographyVersion).toBe(2);
  expect(layer.warp).toHaveLength(4);
  expect(layer.fontAxes).toBeDefined();
  expect(layer.fontFamily).toBe('Bebas Neue');
});
test('image fill and emboss change pixels and survive project reopening', async ({ page }) => {
  await addText(page);
  await page.getByLabel('Text fill', { exact: true }).selectOption('image');
  const data = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 50;
    c.height = 20;
    const x = c.getContext('2d')!;
    x.fillStyle = '#eb3421';
    x.fillRect(0, 0, 25, 20);
    x.fillStyle = '#1679e2';
    x.fillRect(25, 0, 25, 20);
    return c.toDataURL().split(',')[1]!;
  });
  await page
    .getByLabel('Text fill image', { exact: true })
    .setInputFiles({
      name: 'texture.png',
      mimeType: 'image/png',
      buffer: Buffer.from(data, 'base64'),
    });
  await expect
    .poll(() =>
      page.getByLabel('Photo editing canvas').evaluate((c: HTMLCanvasElement) => {
        const a = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
        let red = 0,
          blue = 0;
        for (let i = 0; i < a.length; i += 4)
          if (a[i + 3]! > 200) {
            if (a[i]! > a[i + 2]! + 80) red++;
            if (a[i + 2]! > a[i]! + 80) blue++;
          }
        return Math.min(red, blue);
      }),
    )
    .toBeGreaterThan(100);
  await page.getByLabel('Emboss lettering', { exact: true }).check();
  const doc = (await project(page)).document,
    l = doc.layers[doc.layerOrder[0]];
  expect(doc.bitmaps[l.fill.bitmapId]).toBeTruthy();
  expect(l.emboss.depth).toBe(2);
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Photo editing canvas')).toBeVisible();
});
test('missing glyphs produce an explicit import instruction instead of a fake font identity', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await poster(page);
  await selectLettering(page);
  await page.getByLabel('Recognized wording', { exact: true }).fill('漢字');
  await page.getByRole('button', { name: 'Auto-match font & appearance', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText(
    'No loaded font contains all these characters',
    { timeout: 60_000 },
  );
});
test('typography lab stays usable on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await poster(page);
  await selectLettering(page);
  await expect(page.getByRole('button', { name: 'Export traced SVG', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('typography-lab-mobile.png') });
});
test('first italic selection measures the loaded italic outlines before storing bounds', async ({ page }) => {
  await addText(page);
  await page.getByLabel('Font family', { exact: true }).selectOption('Lora');
  await expect(page.getByLabel('Font style', { exact: true })).toBeEnabled();
  await page.getByLabel('Font style', { exact: true }).selectOption('italic');
  await expect(page.getByLabel('Font style', { exact: true })).toHaveValue('italic');
  const doc = (await project(page)).document, l = doc.layers[doc.layerOrder[0]];
  const actual = await page.evaluate(async (layer) => {
    const { measureInk } = await import('/src/lib/typography.ts');
    return measureInk(layer);
  }, l);
  expect(l.inkMetrics).toEqual(actual);
});

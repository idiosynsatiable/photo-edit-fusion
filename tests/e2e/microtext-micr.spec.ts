import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
test.beforeEach(async ({ page }) => { page.on('dialog', (d) => d.accept()); });
async function project(page: Page): Promise<any> {
  const event = page.waitForEvent('download'); await page.getByRole('button', { name: 'Save Project', exact: true }).click();
  return JSON.parse(await readFile((await (await event).path())!, 'utf8'));
}
async function workspace(page: Page): Promise<void> {
  await page.goto('/'); await page.getByRole('button', { name: 'MICR Workspace', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'MICR workspace', exact: true })).toBeVisible();
}
test('microtext point sizing persists and raster proof exposes real pixel detail', async ({ page }) => {
  await page.goto('/'); await page.getByRole('button', { name: 'Text (T)', exact: true }).click();
  await page.getByLabel('Text', { exact: true }).fill('MICROTEXT PROOF');
  await page.getByLabel('Font family', { exact: true }).selectOption('Source Code Pro');
  await page.getByLabel('Project print PPI', { exact: true }).fill('600');
  await page.getByLabel('Effective text size (pt)', { exact: true }).fill('0.5');
  expect(Number(await page.getByLabel('Font size', { exact: true }).inputValue())).toBeCloseTo(4.1667, 3);
  await expect(page.getByText(/Very little pixel detail remains/)).toBeVisible();
  const doc = (await project(page)).document; expect(doc.printPpi).toBe(600);
  await page.getByRole('button', { name: 'Inspect microtext proof', exact: true }).click();
  await expect(page.getByText('Proof ready · 600 PPI project reference', { exact: true })).toBeVisible();
  const dimensions = await page.getByLabel('Magnified raster proof').evaluate((c: HTMLCanvasElement) => ({ w: c.width, h: c.height }));
  expect(dimensions.w).toBeGreaterThan(100); expect(dimensions.h).toBeGreaterThan(50);
  await page.screenshot({ path: test.info().outputPath('microtext-proof-desktop.png') });
  await page.getByRole('button', { name: 'Close microtext proof' }).click();
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(page.getByLabel('Resolution (PPI)', { exact: true })).toHaveValue('600');
  await page.getByLabel('Format', { exact: true }).selectOption('jpeg');
  await expect(page.getByText(/JPEG compression can damage fine edges/)).toBeVisible();
});
for (const format of ['e13b', 'cmc7'] as const) {
  test('optically transcribes a clean ' + format + ' reference scan without changing the project', async ({ page }) => {
    await workspace(page);
    const data = await page.evaluate(async (format) => {
      const { loadMicrReference, MICR_REFERENCES } = await import('/src/lib/micr-reference.ts');
      await loadMicrReference(format);
      const c = document.createElement('canvas'); c.width = 1200; c.height = 180;
      const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      x.fillStyle = '#000'; x.font = '100px "' + MICR_REFERENCES[format].family + '"'; x.fillText('0123456789', 30, 130);
      return c.toDataURL().split(',')[1]!;
    }, format);
    await page.getByLabel('MICR reference format').selectOption(format);
    await page.getByLabel('MICR scan image').setInputFiles({ name: 'SPECIMEN-digits.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') });
    await page.getByRole('button', { name: 'Read optical lettering', exact: true }).click();
    await expect(page.getByLabel('MICR recognized characters')).toHaveValue('0123456789', { timeout: 30_000 });
    await expect(page.getByText(/Every character needs comparison with the original/)).toBeVisible();
    const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'Export optical review report' }).click();
    const report = JSON.parse(await readFile((await (await download).path())!, 'utf8'));
    expect(report.reading.reviewRequired).toBe(true); expect(report.sourceSha256).toMatch(/^[a-f0-9]{64}$/);
    await page.getByRole('button', { name: 'Close MICR workspace' }).click();
    expect((await project(page)).document.layerOrder).toHaveLength(0);
  });
}
test('both font specimens export with permanent visible sample marks and stay outside the editable catalog', async ({ page }) => {
  await workspace(page); await page.getByRole('tab', { name: 'Design sample', exact: true }).click();
  for (const format of ['e13b', 'cmc7']) {
    await page.getByLabel('MICR reference format').selectOption(format);
    const button = page.getByRole('button', { name: 'Export labeled specimen PNG', exact: true });
    await expect(button).toBeEnabled();
    const event = page.waitForEvent('download'); await button.click();
    const bytes = await readFile((await (await event).path())!);
    const result = await page.evaluate(async (data) => {
      const i = new Image(); i.src = 'data:image/png;base64,' + data; await i.decode();
      const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d')!; x.drawImage(i, 0, 0);
      const pixels = x.getImageData(0, 210, c.width, c.height - 210).data; let red = 0;
      for (let p = 0; p < pixels.length; p += 4) if (pixels[p]! > pixels[p + 1]! + 40 && pixels[p]! > pixels[p + 2]! + 40) red++;
      return { red, w: c.width, h: c.height };
    }, bytes.toString('base64'));
    expect(result).toMatchObject({ w: 1200, h: 480 }); expect(result.red).toBeGreaterThan(5000);
  }
  await page.screenshot({ path: test.info().outputPath('micr-specimen-desktop.png') });
  await page.getByRole('button', { name: 'Close MICR workspace' }).click();
  await page.getByRole('button', { name: 'Text (T)', exact: true }).click();
  expect(await page.getByLabel('Font family', { exact: true }).locator('option').allTextContents()).not.toEqual(expect.arrayContaining(['PEF E13B Reference', 'PEF CMC7 Visual Reference']));
});
test('unreadable scans fail explicitly and issuer shortcuts require safe HTTPS addresses', async ({ page }) => {
  await workspace(page);
  const data = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 150; c.height = 50; const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, 150, 50); return c.toDataURL().split(',')[1]!; });
  await page.getByLabel('MICR scan image').setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') });
  await page.getByRole('button', { name: 'Read optical lettering', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('No clear lettering found');
  await page.getByRole('tab', { name: 'Authorized issuance' }).click();
  await page.getByLabel('Issuer portal address').fill('javascript:alert(1)');
  await expect(page.getByRole('button', { name: 'Save issuer shortcut' })).toBeDisabled();
  await expect(page.getByRole('link', { name: 'Open issuer portal ↗' })).toHaveCount(0);
  await page.getByLabel('Issuer portal address').fill('https://bank.example/portal');
  await page.getByRole('button', { name: 'Save issuer shortcut' }).click();
  await expect(page.getByText('Issuer shortcut saved on this device.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open issuer portal ↗' })).toHaveAttribute('href', 'https://bank.example/portal');
  await page.reload(); await page.getByRole('button', { name: 'MICR Workspace' }).click(); await page.getByRole('tab', { name: 'Authorized issuance' }).click();
  await expect(page.getByLabel('Issuer portal address')).toHaveValue('https://bank.example/portal');
  await expect(page.getByText(/The app has not verified or connected this provider/)).toBeVisible();
});
test('MICR workspace remains usable on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 }); await workspace(page);
  await page.getByRole('tab', { name: 'Design sample' }).click();
  await expect(page.getByRole('button', { name: 'Export labeled specimen PNG' })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('micr-mobile.png') });
});

test('modal workflows isolate keyboard shortcuts from the editable document', async ({ page }) => {
  await page.goto('/'); await page.getByRole('button', { name: 'Text (T)', exact: true }).click();
  await page.getByLabel('Text', { exact: true }).fill('PRESERVE ORIGINAL PROJECT');
  const before = await project(page);
  await page.getByRole('button', { name: 'MICR Workspace', exact: true }).click();
  await page.getByRole('tab', { name: 'Read scan', exact: true }).click();
  for (const key of ['Delete', 't', 'Control+z', 'ArrowLeft', 'f']) await page.keyboard.press(key);
  await expect(page.getByRole('dialog', { name: 'MICR workspace', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close MICR workspace' }).click();
  expect(await project(page)).toEqual(before);
  await page.getByRole('button', { name: 'Inspect microtext proof' }).click();
  await page.getByRole('button', { name: 'Close microtext proof' }).focus();
  await page.keyboard.press('Delete'); await page.keyboard.press('t');
  await page.getByRole('button', { name: 'Close microtext proof' }).click();
  expect(await project(page)).toEqual(before);
});

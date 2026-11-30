import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
const root = resolve(process.argv[2] ?? 'apps/web/dist/assets');
const files = await readdir(root);
const payloads = await Promise.all(files.filter((f) => /\.(js|otf|ttf)$/.test(f)).map((f) => readFile(resolve(root, f))));
for (const name of ['nimra-reference.otf', 'cmc7-visual.ttf']) {
  const source = await readFile(new URL('../apps/web/src/assets/micr-reference/' + name, import.meta.url));
  if (!payloads.some((bytes) => bytes.includes(source) || bytes.includes(source.toString('base64'))))
    throw new Error('MICR reference asset missing from distribution: ' + name);
  console.log('Bundled MICR reference verified: ' + name);
}


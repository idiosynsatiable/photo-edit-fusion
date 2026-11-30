import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
const pkg = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
const packages = Object.keys(pkg.dependencies).filter((name) => name.startsWith('@fontsource'));
const imports = [], catalog = [], css = [];
const licenseDir = new URL('public/font-licenses/', root); await mkdir(licenseDir, { recursive: true });
for (const name of packages.sort()) {
  const directory = new URL('node_modules/' + name + '/', root), meta = JSON.parse(await readFile(new URL('metadata.json', directory), 'utf8'));
  const files = await readdir(new URL('files/', directory)), variable = name.startsWith('@fontsource-variable/'), faces = [];
  const weights = variable ? [300,400,500,600,700,800,900].filter((w) => meta.weights.includes(w)) : [400,700].filter((w) => meta.weights.includes(w));
  if (!weights.length) weights.push(meta.weights[0]);
  for (const style of meta.styles) for (const weight of variable ? [0] : weights) {
    const suffix = variable ? ['full','standard','wght'].map((axis) => `${meta.id}-latin-${axis}-${style}.woff2`).find((f) => files.includes(f)) : `${meta.id}-latin-${weight}-${style}.woff2`;
    if (!suffix || !files.includes(suffix)) continue;
    const id = 'face' + imports.length; imports.push(`import ${id} from '${name}/files/${suffix}?url';`);
    const min = variable ? Math.min(...meta.weights) : weight, max = variable ? Math.max(...meta.weights) : weight;
    faces.push({ id, min, max, style });
    css.push(`@font-face{font-family:"${meta.family}";font-style:${style};font-weight:${min} ${max};font-display:block;src:url("${name}/files/${suffix}") format("woff2");}`);
  }
  catalog.push({ family: meta.family, weights, styles: [...new Set(faces.map((f) => f.style))], category: meta.category, license: meta.license.type, source: meta.source, faces });
  await writeFile(new URL(meta.id + '.txt', licenseDir), await readFile(new URL('LICENSE', directory), 'utf8'));
}
const rows = catalog.map((f) => `{family:${JSON.stringify(f.family)},weights:${JSON.stringify(f.weights)},styles:${JSON.stringify(f.styles)},category:${JSON.stringify(f.category)},license:${JSON.stringify(f.license)},source:${JSON.stringify(f.source)},faces:[${f.faces.map((face) => `{url:${face.id},min:${face.min},max:${face.max},style:${JSON.stringify(face.style)}}`).join(',')}]}`);
const types = `export interface FontFaceAsset {url:string;min:number;max:number;style:'normal'|'italic'}\nexport interface FontCandidate {family:string;weights:number[];styles:('normal'|'italic')[];category?:string;license?:string;source?:string;faces?:FontFaceAsset[]}\n`;
await writeFile(new URL('src/lib/font-catalog.ts', root), imports.join('\n') + '\n' + types + 'export const FONT_CATALOG:FontCandidate[]=[\n' + rows.join(',\n') + '\n];\n');
await writeFile(new URL('src/styles/editor-fonts.css', root), css.join('\n') + '\n');
console.log(`Prepared ${catalog.length} bundled font families and their licenses.`);

await writeFile(new URL('fontkit.txt',licenseDir),await readFile(new URL('node_modules/fontkit/LICENSE',root),'utf8'));

for (const [source, target] of [['NIMRA-OFL.txt','nimra-reference.txt'],['CMC7-NOTICE.txt','cmc7-visual-reference.txt']]) {
  await writeFile(new URL(target, licenseDir), await readFile(new URL('src/assets/micr-reference/' + source, root), 'utf8'));
}

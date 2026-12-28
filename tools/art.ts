/** Packs downloaded art into small files for the game: `npx vite-node tools/art.ts <folder with the raw files>`. See CREDITS.md. */
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, mergeDocuments, prune, quantize, textureCompress, unpartition } from '@gltf-transform/functions';
import sharp from 'sharp';

const raw = process.argv[2], out = 'public/art';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

/** One file with every model as a named root node, so shared textures are stored once. */
async function pack(files: string[], target: string, textureSize: number) {
  const all = new Document();
  for (const file of files) {
    const doc = await io.read(file), name = file.split('/').pop()!.replace(/\.gl(tf|b)$/, '');
    const root = doc.createNode(name);
    for (const scene of doc.getRoot().listScenes()) for (const child of scene.listChildren()) root.addChild(child);
    doc.getRoot().listScenes()[0].addChild(root);
    mergeDocuments(all, doc);
  }
  const [first, ...rest] = all.getRoot().listScenes();
  for (const scene of rest) { for (const child of scene.listChildren()) first.addChild(child); scene.dispose(); }
  await all.transform(dedup(), prune({ keepAttributes: false }), quantize(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [textureSize, textureSize], quality: 82 }), unpartition());
  await io.write(target, all);
}

mkdirSync(out, { recursive: true });
const gltf = (dir: string, ext: string) => readdirSync(join(raw, dir)).filter((f) => f.endsWith(ext)).sort().map((f) => join(raw, dir, f));
await pack(gltf('nature', '.gltf'), join(out, 'nature.glb'), 1024);
await pack([...gltf('units', '.glb'), ...gltf('towers', '.glb')], join(out, 'units.glb'), 512);
for (const [from, to] of [['leafy_grass', 'grass'], ['brown_mud_03', 'dirt']]) {
  // Only the light and dark of the photo is used; the colours are painted in the shader.
  await sharp(join(raw, 'ground', `${from}_Diffuse.jpg`)).greyscale().normalise().webp({ quality: 72 }).toFile(join(out, `${to}.webp`));
  await sharp(join(raw, 'ground', `${from}_nor_gl.jpg`)).resize(512).webp({ quality: 80 }).toFile(join(out, `${to}-normal.webp`));
}
let total = 0;
for (const f of readdirSync(out)) { const { size } = statSync(join(out, f)); total += size; console.log(f, Math.round(size / 1024), 'KB'); }
console.log('total', (total / 1e6).toFixed(1), 'MB');

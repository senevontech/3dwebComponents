/**
 * Compresses item source models in place, losslessly (see gltf.ts). Run it after every export
 * from Blender; `pnpm registry:build` refuses uncompressed sources.
 *
 *   pnpm registry:compress              all items
 *   pnpm registry:compress voxel-hand   only these slugs
 */
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { Logger } from '@gltf-transform/core';
import { ITEMS_DIR } from './paths.ts';
import { compressSource, io, isCompressed } from './gltf.ts';

const only = process.argv.slice(2);
const slugs = only.length
  ? only
  : (await readdir(ITEMS_DIR, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();

const kb = (n: number) => `${(n / 1024).toFixed(0)} KB`;
let failed = false;
for (const slug of slugs) {
  const metaPath = path.join(ITEMS_DIR, slug, 'item.json');
  if (!existsSync(metaPath)) {
    console.error(`  x ${slug}: no such item`);
    failed = true;
    continue;
  }
  const meta = JSON.parse(await readFile(metaPath, 'utf8'));
  if (!meta.model?.source) {
    console.log(`  - ${slug.padEnd(22)} no model`);
    continue;
  }
  const file = path.join(ITEMS_DIR, slug, meta.model.source);
  if (!existsSync(file)) {
    console.error(`  x ${slug}: missing ${meta.model.source}`);
    failed = true;
    continue;
  }
  const before = (await stat(file)).size;
  const doc = await io.read(file);
  doc.setLogger(new Logger(Logger.Verbosity.WARN));
  if (isCompressed(doc)) {
    console.log(`  = ${slug.padEnd(22)} already compressed (${kb(before)})`);
    continue;
  }
  await compressSource(doc);
  const bytes = await io.writeBinary(doc);
  await writeFile(file, bytes);
  console.log(`  ok ${slug.padEnd(21)} ${kb(before)} -> ${kb(bytes.byteLength)}`);
}
if (failed) process.exit(1);

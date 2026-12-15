/**
 * Registry pipeline: registry/items/* -> optimized models, manifests, zips, catalog.
 * Runs locally (`pnpm registry:build`), on Render before the site build, and in CI before upload.
 *
 * Outputs
 *   .registry-out/public-assets/items/<slug>/<version>/...   (public bucket / served by the site)
 *   .registry-out/pro-assets/items/<slug>/<version>/...      (private bucket, uploaded by CI only)
 *   apps/web/public/registry-assets/...                       (copy of public-assets for the static site)
 *   apps/web/public/r/<slug>.json | <slug>.md | index.json  (manifests for the CLI and AI tools)
 *   apps/web/src/generated/catalog.json                     (what the site renders)
 */
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { Logger, NodeIO, type Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { strToU8, zipSync, type Zippable } from 'fflate';
import { CATEGORIES, ItemMeta, Manifest, PEER_DEPENDENCIES, toUsage, type CatalogItem, type ModelStats } from '@fw3d/types';
import { ITEMS_DIR, OUT_DIR, OUT_PRO, OUT_PUBLIC, WEB_GENERATED, WEB_PUBLIC } from './paths.ts';

const SITE_URL = (process.env.PUBLIC_SITE_URL || 'http://localhost:4321').replace(/\/$/, '');
/** Absolute base for public assets in manifests (CLI downloads). Defaults to the site itself. */
const ASSET_BASE = (process.env.PUBLIC_ASSET_BASE_URL || `${SITE_URL}/registry-assets`).replace(/\/$/, '');
/** Base the site uses for previews (relative when served by the site itself). */
const SITE_ASSET_BASE = process.env.PUBLIC_ASSET_BASE_URL ? ASSET_BASE : '/registry-assets';
const CLI = 'npx fw3d@latest';

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

// --- Model helpers -------------------------------------------

function modelStats(doc: Document): Omit<ModelStats, 'bytes'> {
  let triangles = 0;
  let vertices = 0;
  const root = doc.getRoot();
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const count = prim.getAttribute('POSITION')?.getCount() ?? 0;
      vertices += count;
      if (prim.getMode() === 4) triangles += (prim.getIndices()?.getCount() ?? count) / 3;
    }
  }
  return {
    triangles: Math.round(triangles),
    vertices,
    meshes: root.listMeshes().length,
    materials: root.listMaterials().length,
    textures: root.listTextures().length,
  };
}

async function optimize(source: string, variant: 'full' | 'preview') {
  const doc = await io.read(source);
  doc.setLogger(new Logger(Logger.Verbosity.WARN));
  const size = variant === 'full' ? 2048 : 1024;
  await doc.transform(
    dedup(),
    prune(),
    weld(),
    ...(variant === 'preview' ? [simplify({ simplifier: MeshoptSimplifier, ratio: 0.5, error: 0.002 })] : []),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size] }),
  );
  const stats = modelStats(doc);
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const bytes = await io.writeBinary(doc);
  return { bytes, stats };
}

// --- Text generators -----------------------------------------

const itemUrl = (slug: string) => `${SITE_URL}/items/${slug}`;

function prompt(meta: ItemMeta): string {
  const props = meta.props.map((p) => `${p.name} (${p.type}, default ${JSON.stringify(p.default)})`).join(', ');
  const lines = [
    `Add the "${meta.title}" 3D section from FutureWeb3D to this project.`,
    '',
    `1. Run: ${CLI} add ${meta.slug}`,
    meta.tier === 'pro'
      ? '   This is a Pro item: run `npx fw3d@latest login` first, or set FW3D_TOKEN in the environment.'
      : '   (Free item: no login needed.)',
    `   It writes the component to src/components/fw3d/${meta.slug}/${meta.model ? ` and the model to public/${meta.model.target}` : ''}, and installs three, @react-three/fiber and @react-three/drei if missing.`,
    `2. Use it where it fits best (${CATEGORIES[meta.category].toLowerCase()}): import { ${meta.exportName} } from '@/components/fw3d/${meta.slug}'.`,
    props ? `   Props: ${props}.` : '',
    '3. It renders a WebGL canvas. In Next.js App Router, load it with next/dynamic and { ssr: false }.',
    '4. Match its colors to this project\'s brand colors. Do not remove the built-in fallbacks (reduced motion, no-WebGL).',
    `Docs: ${itemUrl(meta.slug)}`,
  ];
  return lines.filter((l) => l !== '').join('\n');
}

function markdown(meta: ItemMeta, stats?: ModelStats): string {
  return [
    `# ${meta.title}`,
    '',
    meta.summary,
    '',
    `- Category: ${CATEGORIES[meta.category]}`,
    `- Tier: ${meta.tier}`,
    `- Version: ${meta.version}`,
    stats ? `- Model: ${stats.triangles.toLocaleString('en')} triangles, ${(stats.bytes / 1024).toFixed(0)} KB` : '- Model: none (procedural)',
    '',
    '## Install',
    '',
    '```bash',
    `${CLI} add ${meta.slug}`,
    '```',
    '',
    '## Usage',
    '',
    '```tsx',
    toUsage(meta),
    '```',
    '',
    '## Props',
    '',
    '| Name | Type | Default |',
    '|---|---|---|',
    ...meta.props.map((p) => `| ${p.name} | ${p.type}${p.options ? ` (${p.options.join(' / ')})` : ''} | \`${JSON.stringify(p.default)}\` |`),
    '',
    '## AI prompt',
    '',
    '```text',
    prompt(meta),
    '```',
    '',
  ].join('\n');
}

const LICENSE = {
  free: `FutureWeb3D Free License (DRAFT: replace with reviewed text)\n\nYou may use this item in personal and commercial projects.\nYou may not resell or redistribute it as a standalone asset, template or asset pack.\n`,
  pro: `FutureWeb3D Pro License (DRAFT: replace with reviewed text)\n\nLicensed to an active FutureWeb3D Pro subscriber for use in unlimited end products.\nProjects published during the subscription remain licensed after cancellation.\nYou may not resell or redistribute the models or code as standalone assets.\n`,
};

function readme(meta: ItemMeta, modelFile?: string) {
  return `# ${meta.title} (v${meta.version})\n\n${meta.summary}\n\n## Quick install (recommended)\n\n    ${CLI} add ${meta.slug}\n\n## Manual install\n\n1. Install peer dependencies:\n\n       npm i three @react-three/fiber @react-three/drei${Object.keys(meta.dependencies).length ? ' ' + Object.keys(meta.dependencies).join(' ') : ''}\n\n2. Copy \`components/\` into your project (e.g. \`src/components/fw3d/${meta.slug}/\`).\n${modelFile ? `3. Copy \`models/${modelFile}\` into your public folder at \`public/${meta.model!.target}\`.\n` : ''}\n## Usage\n\n\`\`\`tsx\n${toUsage(meta)}\n\`\`\`\n\nNext.js App Router: import with \`next/dynamic\` and \`{ ssr: false }\`.\n\nDocs: ${itemUrl(meta.slug)}\n`;
}

// --- Main ----------------------------------------------------

async function buildItem(dir: string): Promise<CatalogItem> {
  const raw = JSON.parse(await readFile(path.join(dir, 'item.json'), 'utf8'));
  const parsed = ItemMeta.safeParse(raw);
  if (!parsed.success) throw new Error(`${path.basename(dir)}/item.json invalid:\n${parsed.error.message}`);
  const meta = parsed.data;
  if (meta.slug !== path.basename(dir)) throw new Error(`${meta.slug}: slug must equal folder name`);
  if (!meta.files.includes(meta.entry)) throw new Error(`${meta.slug}: entry must be listed in files`);

  const files = await Promise.all(
    meta.files.map(async (f) => {
      const p = path.join(dir, f);
      if (!existsSync(p)) throw new Error(`${meta.slug}: missing file ${f}`);
      return { path: `${meta.slug}/${f}`, content: await readFile(p, 'utf8') };
    }),
  );

  const rel = `items/${meta.slug}/${meta.version}`;
  const pubDir = path.join(OUT_PUBLIC, rel);
  const proDir = path.join(OUT_PRO, rel);
  await mkdir(pubDir, { recursive: true });
  if (meta.tier === 'pro') await mkdir(proDir, { recursive: true });
  const fullDir = meta.tier === 'pro' ? proDir : pubDir;

  let stats: ModelStats | undefined;
  let previewModelUrl: string | undefined;
  const assets: Manifest['assets'] = [];
  const zip: Zippable = {
    'README.md': strToU8(readme(meta, meta.model ? path.basename(meta.model.target) : undefined)),
    'LICENSE.md': strToU8(LICENSE[meta.tier]),
    components: Object.fromEntries(meta.files.map((f, i) => [f, strToU8(files[i].content)])),
  };

  if (meta.model) {
    const source = path.join(dir, meta.model.source);
    if (!existsSync(source)) throw new Error(`${meta.slug}: missing model ${meta.model.source} (run pnpm registry:fixtures for samples)`);
    const fileName = path.basename(meta.model.target);
    const full = await optimize(source, 'full');
    stats = { ...full.stats, bytes: full.bytes.byteLength };
    if (meta.budgets && full.bytes.byteLength > meta.budgets.maxGlbKB * 1024) {
      throw new Error(`${meta.slug}: model is ${(full.bytes.byteLength / 1024).toFixed(0)} KB, budget ${meta.budgets.maxGlbKB} KB`);
    }
    await writeFile(path.join(fullDir, fileName), full.bytes);
    zip.models = { [fileName]: full.bytes };
    assets.push({
      url: meta.tier === 'pro' ? `storage://pro-assets/${rel}/${fileName}` : `${ASSET_BASE}/${rel}/${fileName}`,
      target: meta.model.target,
      bytes: full.bytes.byteLength,
    });

    if (meta.tier === 'pro' && meta.model.preview) {
      // Public preview uses a simplified, lower-resolution variant
      const preview = await optimize(source, 'preview');
      const previewName = fileName.replace(/\.glb$/, '.preview.glb');
      await writeFile(path.join(pubDir, previewName), preview.bytes);
      stats.previewBytes = preview.bytes.byteLength;
      previewModelUrl = `${SITE_ASSET_BASE}/${rel}/${previewName}`;
    } else if (meta.tier === 'free') {
      previewModelUrl = `${SITE_ASSET_BASE}/${rel}/${fileName}`;
    } else {
      throw new Error(`${meta.slug}: Pro items must set model.preview = true so the full model never goes public`);
    }
    if (meta.tier === 'pro') zip.source = { [path.basename(source)]: new Uint8Array(await readFile(source)) };
  }

  const zipName = `${meta.slug}-${meta.version}.zip`;
  await writeFile(path.join(fullDir, zipName), zipSync(zip, { level: 6 }));

  const manifest: Manifest = {
    slug: meta.slug,
    title: meta.title,
    version: meta.version,
    tier: meta.tier,
    framework: 'react',
    peerDependencies: { ...PEER_DEPENDENCIES },
    dependencies: meta.dependencies,
    files,
    assets,
    usage: toUsage(meta),
    docs: itemUrl(meta.slug),
  };
  Manifest.parse(manifest);

  const rDir = path.join(WEB_PUBLIC, 'r');
  if (meta.tier === 'pro') {
    // Full manifest stays private; the public one is a stub that tells the CLI to authenticate.
    await writeFile(path.join(proDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    await writeFile(path.join(rDir, `${meta.slug}.json`), JSON.stringify({ ...manifest, files: [], assets: [] }, null, 2));
  } else {
    await writeFile(path.join(rDir, `${meta.slug}.json`), JSON.stringify(manifest, null, 2));
  }
  await writeFile(path.join(rDir, `${meta.slug}.md`), markdown(meta, stats));

  console.log(`  ok ${meta.slug.padEnd(22)} ${meta.tier.padEnd(4)} ${stats ? `${stats.triangles} tris, ${(stats.bytes / 1024).toFixed(0)} KB` : 'procedural'}`);

  return {
    ...meta,
    stats,
    previewModelUrl,
    bundleUrl: meta.tier === 'free' ? `${SITE_ASSET_BASE}/${rel}/${zipName}` : undefined,
    sourceFiles: meta.tier === 'free' ? files : [],
    usage: toUsage(meta),
    prompt: prompt(meta),
  };
}

async function main() {
  console.log('registry-build');
  await rm(OUT_DIR, { recursive: true, force: true });
  await rm(path.join(WEB_PUBLIC, 'r'), { recursive: true, force: true });
  await rm(path.join(WEB_PUBLIC, 'registry-assets'), { recursive: true, force: true });
  await mkdir(path.join(WEB_PUBLIC, 'r'), { recursive: true });
  await mkdir(WEB_GENERATED, { recursive: true });

  const slugs = (await readdir(ITEMS_DIR, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  const catalog: CatalogItem[] = [];
  const errors: string[] = [];
  for (const slug of slugs) {
    try {
      catalog.push(await buildItem(path.join(ITEMS_DIR, slug)));
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  if (errors.length) {
    console.error('\nx registry-build failed:\n' + errors.map((e) => `  - ${e}`).join('\n'));
    process.exit(1);
  }

  await writeFile(path.join(WEB_GENERATED, 'catalog.json'), JSON.stringify(catalog, null, 2));
  await writeFile(
    path.join(WEB_PUBLIC, 'r', 'index.json'),
    JSON.stringify(
      catalog.map(({ slug, title, summary, category, tier, version, tags }) => ({ slug, title, summary, category, tier, version, tags })),
      null,
      2,
    ),
  );
  if (!process.env.PUBLIC_ASSET_BASE_URL) {
    await cp(OUT_PUBLIC, path.join(WEB_PUBLIC, 'registry-assets'), { recursive: true });
  }
  console.log(`\n${catalog.length} items -> apps/web/src/generated/catalog.json, apps/web/public/r/`);
}

await main();

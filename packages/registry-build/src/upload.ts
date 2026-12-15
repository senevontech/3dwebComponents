/**
 * CI-only: uploads registry outputs to Supabase Storage and upserts item metadata.
 * Requires SUPABASE_URL (or PUBLIC_SUPABASE_URL) and a server key: SUPABASE_SECRET_KEY (sb_secret_…) or the legacy
 * SUPABASE_SERVICE_ROLE_KEY. Read from the environment or the git-ignored root .env. Run after `pnpm registry:build`.
 *
 *   pnpm registry:upload
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import type { CatalogItem } from '@fw3d/types';
import { existsSync } from 'node:fs';
import { OUT_PRO, OUT_PUBLIC, ROOT, WEB_GENERATED } from './paths.ts';

// Local runs: pick up the git-ignored root .env (real env vars win; CI sets them directly).
const envFile = path.join(ROOT, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const url = process.env.SUPABASE_URL || process.env.PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('Set SUPABASE_URL and SUPABASE_SECRET_KEY (sb_secret_…) in .env or the environment. Never commit or expose it.');
  process.exit(1);
}
const supabase = createClient(url, key, { auth: { persistSession: false } });

const CONTENT_TYPES: Record<string, string> = {
  '.glb': 'model/gltf-binary',
  '.json': 'application/json',
  '.zip': 'application/zip',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.blend': 'application/octet-stream',
};

async function* walk(dir: string): AsyncGenerator<string> {
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(p);
    else yield p;
  }
}

async function uploadDir(localDir: string, bucket: string) {
  let n = 0;
  for await (const file of walk(localDir)) {
    const key = path.relative(localDir, file).split(path.sep).join('/');
    const { error } = await supabase.storage.from(bucket).upload(key, await readFile(file), {
      upsert: true,
      contentType: CONTENT_TYPES[path.extname(file)] ?? 'application/octet-stream',
      cacheControl: '31536000', // paths are versioned, so cache forever
    });
    if (error) throw new Error(`${bucket}/${key}: ${error.message}`);
    n++;
  }
  console.log(`  ${bucket}: ${n} files`);
}

await uploadDir(OUT_PRO, 'pro-assets');
if (process.env.PUBLIC_ASSET_BASE_URL) await uploadDir(OUT_PUBLIC, 'public-assets');

const catalog: CatalogItem[] = JSON.parse(await readFile(path.join(WEB_GENERATED, 'catalog.json'), 'utf8'));
const rows = catalog.map((item) => {
  const rel = `items/${item.slug}/${item.version}`;
  return {
    slug: item.slug,
    title: item.title,
    summary: item.summary,
    category_slug: item.category,
    tags: item.tags,
    tier: item.tier,
    version: item.version,
    featured: item.featured,
    preview_model_path: item.previewModelUrl ?? null,
    manifest_path: item.tier === 'pro' ? `${rel}/manifest.json` : `/r/${item.slug}.json`,
    bundle_path: `${rel}/${item.slug}-${item.version}.zip`,
    stats: item.stats ?? {},
    dependencies: item.dependencies,
    updated_at: new Date().toISOString(),
  };
});
// New items are inserted as drafts (column default); existing rows keep their status.
const { error } = await supabase.from('items').upsert(rows, { onConflict: 'slug' });
if (error) throw new Error(`items upsert: ${error.message}`);
console.log(`  items: ${rows.length} rows upserted`);

// `pnpm registry:upload -- --publish`: publish every draft (staging convenience until the admin panel exists).
if (process.argv.includes('--publish')) {
  const { data, error: pubError } = await supabase
    .from('items')
    .update({ status: 'published', published_at: new Date().toISOString() })
    .eq('status', 'draft')
    .in('slug', rows.map((r) => r.slug))
    .select('slug');
  if (pubError) throw new Error(`publish: ${pubError.message}`);
  console.log(`  published: ${data?.map((d) => d.slug).join(', ') || 'nothing new'}`);
}

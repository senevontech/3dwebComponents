// GET ?slug=<slug>&channel=cli|prompt  (Bearer: Supabase JWT or fw3d_ API token) → full Pro manifest
// Asset URLs are replaced with signed URLs that expire after 5 minutes.
import { HttpError, json, serve, siteUrl } from '../_shared/http.ts';
import { adminClient, enforceDownloadLimit, getPublishedItem, requireCaller, requirePro } from '../_shared/supabase.ts';

const SIGNED_URL_TTL = 300;
const STORAGE_PREFIX = 'storage://pro-assets/';

interface Manifest {
  assets: { url: string; target: string; bytes: number }[];
  [key: string]: unknown;
}

serve(['GET'], async (req) => {
  const url = new URL(req.url);
  const slug = url.searchParams.get('slug') ?? '';
  const channel = url.searchParams.get('channel') === 'prompt' ? 'prompt' : 'cli';
  if (!/^[a-z0-9-]+$/.test(slug)) throw new HttpError(400, 'Invalid slug');

  const item = await getPublishedItem(slug);
  if (item.tier === 'free') {
    // Free manifests are static files on the site; no auth needed.
    return json(req, { redirect: `${siteUrl()}/r/${slug}.json` }, 200);
  }

  const user = await requireCaller(req, { allowApiToken: true });
  await requirePro(user.id);
  await enforceDownloadLimit(user.id);

  const storage = adminClient().storage.from('pro-assets');
  const { data: file, error } = await storage.download(item.manifest_path);
  if (error || !file) throw new Error(`manifest missing for ${slug}: ${error?.message}`);
  const manifest = JSON.parse(await file.text()) as Manifest;

  manifest.assets = await Promise.all(
    manifest.assets.map(async (a) => {
      if (!a.url.startsWith(STORAGE_PREFIX)) return a;
      const { data, error: signError } = await storage.createSignedUrl(a.url.slice(STORAGE_PREFIX.length), SIGNED_URL_TTL);
      if (signError || !data) throw new Error(`sign failed: ${signError?.message}`);
      return { ...a, url: data.signedUrl };
    }),
  );

  await adminClient().from('downloads').insert({ user_id: user.id, item_id: item.id, channel });
  return json(req, manifest);
});

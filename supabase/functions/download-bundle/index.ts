// POST { slug }  (user JWT) → { url }: a 5-minute signed URL for the item's zip.
import { HttpError, json, readJson, serve, siteUrl } from '../_shared/http.ts';
import { adminClient, enforceDownloadLimit, getPublishedItem, requireCaller, requirePro } from '../_shared/supabase.ts';

serve(['POST'], async (req) => {
  const { slug } = await readJson<{ slug: string }>(req);
  if (!/^[a-z0-9-]+$/.test(slug ?? '')) throw new HttpError(400, 'Invalid slug');

  const item = await getPublishedItem(slug);
  if (item.tier === 'free') {
    return json(req, { url: `${siteUrl()}/registry-assets/items/${slug}/${item.version}/${slug}-${item.version}.zip` });
  }

  const user = await requireCaller(req);
  await requirePro(user.id);
  await enforceDownloadLimit(user.id);

  const { data, error } = await adminClient()
    .storage.from('pro-assets')
    .createSignedUrl(item.bundle_path, 300, { download: `${slug}-${item.version}.zip` });
  if (error || !data) throw new Error(`sign failed: ${error?.message}`);

  await adminClient().from('downloads').insert({ user_id: user.id, item_id: item.id, channel: 'zip' });
  return json(req, { url: data.signedUrl });
});

import { useState } from 'react';
import { callFunction } from '../lib/supabase';
import { loginHref, usePro, useSession } from '../lib/auth';

/** Download button for Pro items: signed-URL download for subscribers, upgrade link for everyone else. */
export default function ProDownload({ slug, version, compact = false }: { slug: string; version: string; compact?: boolean }) {
  const session = useSession();
  const pro = usePro(session);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (session === undefined || (session && pro === undefined)) {
    return <span className="btn btn-ghost opacity-50">…</span>;
  }
  if (!pro) {
    return (
      <a href={session ? '/pricing' : loginHref('/pricing')} className="btn btn-primary">
        {compact ? 'Unlock with Pro' : 'Subscribe to download'}
      </a>
    );
  }

  return (
    <span className="inline-flex flex-col gap-2">
      <button
        type="button"
        className="btn btn-primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            const { url } = await callFunction<{ url: string }>('download-bundle', { body: { slug } });
            location.href = url;
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Preparing…' : compact ? 'Download zip' : `Download ${slug}-${version}.zip`}
      </button>
      {error && (
        <span role="alert" className="text-xs text-red-400">
          {error}
        </span>
      )}
    </span>
  );
}

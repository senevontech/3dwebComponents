import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { loginHref, usePro, useSession } from '../lib/auth';

export default function AuthMenu() {
  const session = useSession();
  const pro = usePro(session);
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !menu.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  if (session === undefined) return <div className="h-10 w-44" aria-hidden />;

  if (!session) {
    return (
      <div className="flex items-center gap-3">
        <a href={loginHref()} className="btn btn-ghost hidden sm:inline-flex">
          Sign in
        </a>
        <a href="/pricing" className="btn btn-primary">
          Get Pro
        </a>
      </div>
    );
  }

  const email = session.user.email ?? 'Account';
  const avatar = session.user.user_metadata?.avatar_url as string | undefined;

  return (
    <div className="flex items-center gap-3">
      {pro === false && (
        <a href="/pricing" className="btn btn-primary">
          Get Pro
        </a>
      )}
      {pro && <span className="badge badge-pro">Pro</span>}
      <div className="relative" ref={menu}>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label="Account menu"
          className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-none border border-ink-700 bg-ink-800 text-sm font-semibold text-white hover:border-ink-600"
        >
          {avatar ? <img src={avatar} alt="" className="h-full w-full object-cover" /> : email[0]?.toUpperCase()}
        </button>
        {open && (
          <div role="menu" className="card absolute right-0 mt-2 w-60 overflow-hidden p-1 text-sm shadow-2xl">
            <p className="truncate px-3 py-2 text-xs text-neutral-500">{email}</p>
            <a role="menuitem" href="/account" className="block rounded-lg px-3 py-2 hover:bg-ink-800">
              Account &amp; billing
            </a>
            <a role="menuitem" href="/account#tokens" className="block rounded-lg px-3 py-2 hover:bg-ink-800">
              API tokens
            </a>
            <button
              role="menuitem"
              type="button"
              className="block w-full rounded-lg px-3 py-2 text-left text-neutral-400 hover:bg-ink-800 hover:text-white"
              onClick={async () => {
                await supabase?.auth.signOut();
                location.href = '/';
              }}
            >
              Sign out
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

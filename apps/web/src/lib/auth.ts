import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';

/** undefined = still loading, null = signed out. */
export function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null);
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  return session;
}

// One is_pro() request per user per page, shared by every island on the page.
const proCache = new Map<string, Promise<boolean>>();
const listeners = new Set<() => void>();

export function invalidatePro() {
  proCache.clear();
  listeners.forEach((l) => l());
}

function fetchPro(userId: string): Promise<boolean> {
  if (!proCache.has(userId)) {
    proCache.set(
      userId,
      Promise.resolve(supabase!.rpc('is_pro')).then(({ data, error }) => (error ? false : data === true), () => false),
    );
  }
  return proCache.get(userId)!;
}

/** UI hint only. Real enforcement happens in the Edge Functions. undefined = loading. */
export function usePro(session: Session | null | undefined): boolean | undefined {
  const [pro, setPro] = useState<boolean | undefined>(undefined);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const l = () => setVersion((v) => v + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  useEffect(() => {
    if (session === undefined) return setPro(undefined);
    if (!session || !supabase) return setPro(false);
    let alive = true;
    fetchPro(session.user.id).then((v) => alive && setPro(v));
    return () => {
      alive = false;
    };
  }, [session?.user.id, session === undefined, version]);
  return pro;
}

export const loginHref = (next?: string) =>
  `/login?next=${encodeURIComponent(next ?? (typeof location !== 'undefined' ? location.pathname + location.search : '/account'))}`;

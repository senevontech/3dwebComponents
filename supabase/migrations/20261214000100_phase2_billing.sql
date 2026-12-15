-- Phase 2: billing and delivery support

-- Edge Functions (service role) call has_pro(uid) directly; the init migration revoked it from PUBLIC.
grant execute on function public.has_pro(uuid) to service_role;

-- Fast lookups used by create/cancel-subscription and the account page
create index if not exists subscriptions_user_status_idx on public.subscriptions (user_id, status, created_at desc);
create index if not exists api_tokens_user_idx on public.api_tokens (user_id) where revoked_at is null;

-- Users can read the items they downloaded even if an item is later archived
create policy "items via own downloads" on public.items for select
  using (exists (select 1 from public.downloads d where d.item_id = items.id and d.user_id = auth.uid()));

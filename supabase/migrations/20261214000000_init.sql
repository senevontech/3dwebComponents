-- FutureWeb3D: initial schema (see docs/03-database.md)

-- ─── Profiles ────────────────────────────────────────────────
create table public.profiles (
  id                    uuid primary key references auth.users on delete cascade,
  username              text unique,
  full_name             text,
  avatar_url            text,
  role                  text not null default 'user' check (role in ('user','admin')),
  razorpay_customer_id  text unique,
  created_at            timestamptz not null default now()
);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, avatar_url)
  values (new.id, new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'avatar_url');
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ─── Catalog ─────────────────────────────────────────────────
create table public.categories (
  slug        text primary key,
  name        text not null,
  sort_order  int  not null default 0
);

insert into public.categories (slug, name, sort_order) values
  ('hero', 'Hero sections', 1),
  ('showcase', 'Product showcases', 2),
  ('background', 'Interactive backgrounds', 3),
  ('scroll', 'Scroll stories', 4),
  ('typography', '3D typography', 5),
  ('cards', 'Cards & badges', 6),
  ('loaders', 'Loaders', 7),
  ('cta', 'Footers & CTAs', 8),
  ('models', 'Standalone models', 9);

create table public.items (
  id                 uuid primary key default gen_random_uuid(),
  slug               text unique not null,
  title              text not null,
  summary            text,
  category_slug      text references public.categories(slug),
  tags               text[] not null default '{}',
  tier               text not null check (tier in ('free','pro')),
  status             text not null default 'draft' check (status in ('draft','published','archived')),
  featured           boolean not null default false,
  version            text not null default '1.0.0',
  poster_path        text,
  preview_model_path text,
  manifest_path      text,
  bundle_path        text,
  stats              jsonb not null default '{}',
  dependencies       jsonb not null default '{}',
  published_at       timestamptz,
  updated_at         timestamptz not null default now()
);

-- ─── Billing (written only by Edge Functions with the service role) ──
create table public.subscriptions (
  id                        uuid primary key default gen_random_uuid(),
  user_id                   uuid not null references auth.users on delete cascade,
  razorpay_subscription_id  text unique not null,
  razorpay_plan_id          text not null,
  status                    text not null,
  current_start             timestamptz,
  current_end               timestamptz,
  cancel_at_cycle_end       boolean not null default false,
  ended_at                  timestamptz,
  raw                       jsonb,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);
create index subscriptions_user_id_idx on public.subscriptions (user_id);

create table public.payments (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null references auth.users on delete cascade,
  subscription_id       uuid references public.subscriptions on delete set null,
  razorpay_payment_id   text unique not null,
  razorpay_invoice_id   text,
  amount                int  not null,
  currency              text not null,
  status                text not null,
  created_at            timestamptz not null default now()
);

create table public.webhook_events (
  event_id      text primary key,
  event         text not null,
  payload       jsonb not null,
  received_at   timestamptz not null default now(),
  processed_at  timestamptz,
  error         text
);

-- ─── CLI / API access ────────────────────────────────────────
create table public.api_tokens (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users on delete cascade,
  name          text not null,
  token_prefix  text not null,
  token_hash    text unique not null,
  last_used_at  timestamptz,
  revoked_at    timestamptz,
  created_at    timestamptz not null default now()
);

create table public.cli_auth_requests (
  device_code_hash  text primary key,
  user_code         text unique not null,
  user_id           uuid references auth.users on delete cascade,
  status            text not null default 'pending' check (status in ('pending','approved','consumed','expired')),
  expires_at        timestamptz not null,
  created_at        timestamptz not null default now()
);

-- ─── Usage ───────────────────────────────────────────────────
create table public.downloads (
  id          bigint generated always as identity primary key,
  user_id     uuid references auth.users on delete set null,
  item_id     uuid not null references public.items on delete cascade,
  channel     text not null check (channel in ('cli','zip','prompt','web')),
  created_at  timestamptz not null default now()
);
create index downloads_user_idx on public.downloads (user_id, created_at desc);
create index downloads_item_idx on public.downloads (item_id, created_at desc);

create table public.favorites (
  user_id     uuid references auth.users on delete cascade,
  item_id     uuid references public.items on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, item_id)
);

-- ─── Entitlement helpers ─────────────────────────────────────
-- Keep in sync with the access table in docs/04-payments-razorpay.md
create function public.has_pro(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.subscriptions s
    where s.user_id = uid
      and (
        s.status = 'active'
        or (s.status = 'pending'   and s.current_end > now() - interval '3 days')
        or (s.status = 'cancelled' and s.current_end > now())
      )
  );
$$;
revoke execute on function public.has_pro(uuid) from public, anon, authenticated;

create function public.is_pro() returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_pro(auth.uid());
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- ─── Row Level Security ──────────────────────────────────────
alter table public.profiles          enable row level security;
alter table public.categories        enable row level security;
alter table public.items             enable row level security;
alter table public.subscriptions     enable row level security;
alter table public.payments          enable row level security;
alter table public.webhook_events    enable row level security;
alter table public.api_tokens        enable row level security;
alter table public.cli_auth_requests enable row level security;
alter table public.downloads         enable row level security;
alter table public.favorites         enable row level security;

create policy "own profile read" on public.profiles for select
  using (id = auth.uid() or public.is_admin());
create policy "own profile update" on public.profiles for update
  using (id = auth.uid());
-- Users may edit their profile but never their role
revoke update on public.profiles from anon, authenticated;
grant update (username, full_name, avatar_url) on public.profiles to authenticated;

create policy "categories public" on public.categories for select using (true);
create policy "items public" on public.items for select
  using (status = 'published' or public.is_admin());
create policy "items admin update" on public.items for update using (public.is_admin());

create policy "own subs" on public.subscriptions for select
  using (user_id = auth.uid() or public.is_admin());
create policy "own payments" on public.payments for select
  using (user_id = auth.uid() or public.is_admin());

create policy "own tokens read" on public.api_tokens for select using (user_id = auth.uid());
create policy "own tokens revoke" on public.api_tokens for update using (user_id = auth.uid());
revoke select, insert, update, delete on public.api_tokens from anon, authenticated;
grant select (id, user_id, name, token_prefix, last_used_at, revoked_at, created_at)
  on public.api_tokens to authenticated;
grant update (name, revoked_at) on public.api_tokens to authenticated;

create policy "own downloads" on public.downloads for select
  using (user_id = auth.uid() or public.is_admin());
create policy "own favorites" on public.favorites for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ─── Storage ─────────────────────────────────────────────────
-- public-assets: optional CDN for previews/free items (the site can also serve them itself)
-- pro-assets: private; only Edge Functions hand out short-lived signed URLs
insert into storage.buckets (id, name, public) values
  ('public-assets', 'public-assets', true),
  ('pro-assets', 'pro-assets', false)
on conflict (id) do nothing;
-- No storage policies for anon/authenticated: uploads happen only from CI with the service role.

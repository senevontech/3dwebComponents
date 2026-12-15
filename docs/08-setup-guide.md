# 08 · Setup Guide: Supabase, Razorpay, Render

How to connect the code to real services. Do it in **test mode** first (staging), then repeat with live keys for production.
Never paste secret keys into chat, commits or the Render environment. They belong only in `.env` files that git ignores and in Supabase secrets.

## 1. Supabase

1. Create a project at supabase.com and note the **Project URL** and the **publishable key** (`sb_publishable_…`, Project Settings → API Keys). Older projects show a legacy **anon** key instead; either works in `PUBLIC_SUPABASE_ANON_KEY`. The **secret key** (`sb_secret_…`) goes only in the git-ignored root `.env` as `SUPABASE_SECRET_KEY`; Edge Functions get their server key from the platform automatically.
2. Link the project and apply the migrations:
   ```bash
   supabase login
   supabase link --project-ref <project-ref>   # asks for the database password: type it in your terminal, never share it
   supabase db push                 # runs supabase/migrations/*.sql
   ```
3. **Auth → URL configuration**
   - Site URL: `https://<your-domain>`
   - Redirect URLs: `https://<your-domain>/auth/callback`, `http://localhost:4321/auth/callback`, and your `*.onrender.com` URL plus `/auth/callback`
4. **Auth → Providers**
   - GitHub: create an OAuth app (callback `https://<project-ref>.supabase.co/auth/v1/callback`) and paste its client ID and secret.
   - Google: same, using a Google Cloud OAuth client.
5. **Auth → SMTP:** set up Resend (or another provider). The built-in mailer is rate-limited and not meant for production.
6. Make yourself an admin (for the Phase 4 admin panel):
   ```sql
   update public.profiles set role = 'admin' where id = (select id from auth.users where email = '<you>');
   ```

## 2. Razorpay (test mode)

1. Dashboard → **Subscriptions → Plans → Create plan**: monthly, ₹799 (or your final price). Copy the `plan_…` ID.
2. Dashboard → **Account & Settings → API keys** → generate test keys (`rzp_test_…` plus a secret).
3. Dashboard → **Webhooks → Add**
   - URL: `https://<project-ref>.supabase.co/functions/v1/razorpay-webhook`
   - Secret: a long random string
   - Events: `subscription.*` (authenticated, activated, charged, pending, halted, cancelled, completed, paused, resumed, updated) and `payment.failed`

## 3. Edge Functions

```bash
cp supabase/functions/.env.example supabase/functions/.env   # fill in the values (git-ignored)
supabase secrets set --env-file supabase/functions/.env
supabase functions deploy                                     # deploys all functions with the settings in supabase/config.toml
```

All functions deploy with `verify_jwt = false`. Each one authenticates the caller itself (`requireCaller` → `auth.getUser`, a `fw3d_` API token, or the Razorpay signature). The gateway check is off because it does not work with the new JWT signing keys and publishable keys, and it would reject `fw3d_` tokens. The admin client reads `SUPABASE_SECRET_KEYS` or `SUPABASE_SERVICE_ROLE_KEY`, whichever the platform provides. If neither is present, run `supabase secrets set FW3D_SECRET_KEY=sb_secret_…` (the CLI reserves the `SUPABASE_` prefix).

Local development (needs Docker Desktop running):
```bash
supabase start
supabase functions serve --env-file supabase/functions/.env
```

## 4. Upload the registry (Pro assets + item rows)

```bash
# Locally: reads PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY from the git-ignored root .env.
# In CI: set SUPABASE_URL and SUPABASE_SECRET_KEY as GitHub Actions secrets. Never put the secret key on Render.
pnpm registry:build
pnpm registry:upload -- --publish
```
`--publish` marks new items as published. Without it they stay as drafts until an admin publishes them.

## 5. Site environment

Local `.env` at the repo root (copy `.env.example`), and the same keys in **Render → Environment**:

| Key | Value |
|---|---|
| `PUBLIC_SITE_URL` | `https://<your-domain>` (local: `http://localhost:4321`) |
| `PUBLIC_SUPABASE_URL` | Project URL |
| `PUBLIC_SUPABASE_ANON_KEY` | publishable key `sb_publishable_…` (or legacy anon key). Public by design: RLS protects the data |
| `PUBLIC_RAZORPAY_KEY_ID` | `rzp_test_…` / `rzp_live_…` (the key **id**, not the secret) |

## 6. Test the payment flow (test mode)

Run through the checklist in [04-payments-razorpay.md](04-payments-razorpay.md#testing-checklist). Quick path:

1. Sign in, go to `/pricing`, click **Subscribe**, and pay with a Razorpay test card or UPI ID (see Razorpay's "Test card details" docs).
2. `/account` shows Pro with a renewal date, and the Pro item page shows **Download zip**.
3. Razorpay Dashboard → Webhooks shows deliveries returning 200, and the `webhook_events` rows have `processed_at` set.
4. Cancel on `/account`. You still have Pro until the period ends.

## 7. Going live

- Complete Razorpay KYC and enable Subscriptions, plus International Payments if needed.
- Create the **live** plan, keys and webhook, update the Supabase secrets and the Render env, then redeploy.
- Make one real ₹ payment, check that everything works, then refund it.

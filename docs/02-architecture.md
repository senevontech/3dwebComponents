# 02 · Architecture

## System overview

```mermaid
flowchart LR
  subgraph Client
    B[Browser<br/>Astro static pages + React islands]
    C[fw3d CLI]
    AI[AI coding tool<br/>runs the CLI from a copied prompt]
  end

  subgraph Render
    S[Static Site<br/>HTML, JS, free manifests /r/*.json]
  end

  subgraph Supabase
    AU[Auth]
    DB[(Postgres + RLS)]
    ST[(Storage<br/>public-assets / pro-assets)]
    EF[Edge Functions]
  end

  RZ[Razorpay]
  GH[GitHub repo + Actions]

  B --> S
  B -- supabase-js --> AU & DB
  B -- JWT --> EF
  B -- Checkout.js --> RZ
  C -- API token --> EF
  C --> S
  AI --> C
  EF --> DB & ST
  EF -- REST API --> RZ
  RZ -- webhooks --> EF
  GH -- registry:publish --> ST & DB
  GH -- push / deploy hook --> S
```

**Rule:** the static site is public and holds no secrets. Every access decision (Pro gating, payment state, tokens) is made in an Edge Function or by RLS.

## Repository layout (monorepo)

```
futureweb3d/
├─ apps/
│  └─ web/                      Astro site (static output)
│     ├─ src/pages/             index, items/[slug], categories/[slug], pricing, docs/*,
│     │                         account, cli/authorize, admin, auth/callback, legal pages
│     ├─ src/islands/           React islands: ItemPreview, PropsPlayground, InstallTabs,
│     │                         AuthMenu, CheckoutButton, AccountApp, AdminApp
│     ├─ src/lib/               supabase client, razorpay loader, entitlement hook
│     └─ src/content.config.ts  content collection that reads ../../registry/items/*/item.json
├─ registry/
│  ├─ items/<slug>/             item.json, component .tsx files, poster, source .glb (lossless Meshopt) + generator script; no .blend
│  └─ shared/                   shared helpers shipped with items (e.g. useInView, Fallback)
├─ packages/
│  ├─ cli/                      `fw3d` npm package
│  ├─ registry-build/           optimize models → manifests → zips → upload → upsert DB
│  └─ types/                    ItemMeta, Manifest, Entitlement (shared by web, cli, functions)
├─ supabase/
│  ├─ migrations/               SQL schema + RLS (see 03-database.md)
│  ├─ functions/                Edge Functions (see below)
│  └─ config.toml
├─ .github/workflows/           ci.yml, registry-publish.yml
├─ render.yaml                  Render Blueprint for the static site
└─ docs/
```

## Edge Functions

| Function | Auth | Purpose |
|---|---|---|
| `create-subscription` | User JWT | Create a Razorpay subscription for the user and return its `subscription_id` |
| `verify-subscription` | User JWT | Verify the Checkout signature, then sync the subscription from the Razorpay API |
| `cancel-subscription` | User JWT | Cancel at the end of the billing cycle |
| `razorpay-webhook` | Razorpay signature (no JWT) | Source of truth for subscription and payment state |
| `registry-item` | JWT **or** API token | Return the Pro manifest with short-lived signed asset URLs, log the download, rate-limit |
| `download-bundle` | User JWT | Return a signed URL for an item's zip |
| `cli-auth-start` / `cli-auth-poll` | None (device code) | CLI login, device-code flow |
| `cli-auth-approve` | User JWT | The user approves a CLI login in the browser |
| `api-tokens` | User JWT | Create a named API token (for CI and AI agents) and return the plaintext once |

Shared code lives in `supabase/functions/_shared/`: CORS for the site origin only, a Supabase admin client, Razorpay REST client, HMAC helpers, the entitlement check and the rate limiter.

## Key flows

### 1. Browse and preview (anonymous)
1. Render serves pre-rendered HTML for `/items/hero-orb`.
2. The `ItemPreview` island hydrates with `client:only` and loads the **preview-quality** `.glb` from `/registry-assets/…`, served by Render's CDN with the site. Set `PUBLIC_ASSET_BASE_URL` to move these to the Supabase `public-assets` bucket instead.
3. The code tab shows highlighted source. For Pro items it shows only the usage snippet and props table.

### 2. Subscribe
Covered in detail in [04-payments-razorpay.md](04-payments-razorpay.md). In short: Checkout → `verify-subscription` → webhooks keep `subscriptions` correct → the client reads `is_pro()`.

### 3. Get a Pro item
```mermaid
sequenceDiagram
  participant U as Browser / CLI
  participant EF as registry-item (Edge Fn)
  participant DB as Postgres
  participant ST as Storage (pro-assets)
  U->>EF: GET ?slug=hero-orb (Authorization: Bearer JWT | fw3d_ token)
  EF->>DB: resolve user (JWT or hashed token) → has_pro(user)?
  alt not Pro
    EF-->>U: 402 {upgrade_url}
  else Pro
    EF->>DB: rate-limit check, insert downloads row
    EF->>ST: createSignedUrl(manifest, assets…, 300s)
    EF-->>U: manifest {files[], assets[{url,target}], dependencies}
  end
```
Free items skip the function entirely: the manifest is a static file at `/r/<slug>.json`, and the assets are served from `/registry-assets/` on the site.

### 4. Publishing content
1. A developer adds or edits `registry/items/<slug>/` and opens a PR. CI type-checks it, validates `item.json`, runs the model budget checks and takes a Playwright screenshot of the preview.
2. On merge to `main`, `registry-publish.yml` runs:
   - optimizes the model with glTF-Transform, producing a **full** variant and a **preview** variant;
   - generates `manifest.json` and `<slug>.zip`;
   - uploads free assets to `public-assets` and Pro assets to `pro-assets`;
   - upserts the item's metadata row in `items` (`status` defaults to `draft` for new items).
3. An admin clicks **Publish** in `/admin`. A database webhook calls the Render **deploy hook**, and the static site rebuilds with the new page.

## Deployment (Render Static Site)

The actual blueprint is [render.yaml](../render.yaml) at the repo root. A summary of it:

`render.yaml`:
```yaml
services:
  - type: web
    name: futureweb3d-web
    runtime: static
    buildCommand: corepack enable && pnpm install --frozen-lockfile && pnpm turbo run build --filter=web
    staticPublishPath: ./apps/web/dist
    pullRequestPreviewsEnabled: true
    envVars:
      - key: PUBLIC_SUPABASE_URL
        sync: false
      - key: PUBLIC_SUPABASE_ANON_KEY
        sync: false
      - key: PUBLIC_RAZORPAY_KEY_ID
        sync: false
    headers:
      - path: /*
        name: X-Frame-Options
        value: SAMEORIGIN
      - path: /_astro/*
        name: Cache-Control
        value: public, max-age=31536000, immutable
    routes:
      - type: rewrite
        source: /account/*
        destination: /account/index.html
      - type: rewrite
        source: /admin/*
        destination: /admin/index.html
```

- Only **public** values go into Render env vars: the anon key and the Razorpay **key id**.
- Secrets (Supabase secret key `sb_secret_…` / legacy `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) live only in **Supabase Edge Function secrets** and **GitHub Actions secrets**.
- Custom domain on Render. Supabase Auth redirect URLs must include the production URL, the `*.onrender.com` URL and PR-preview URLs.

## Environments
| | Supabase | Razorpay | Render |
|---|---|---|---|
| Local | `supabase start` (Docker) | Test mode | `pnpm dev` |
| Staging | Separate project | Test mode | PR previews / staging service |
| Production | Production project | Live mode | Production service |

## Security checklist
- RLS enabled on **every** table. The client never writes `subscriptions`, `payments` or `api_tokens.token_hash`.
- Edge Functions check the `Origin` header for browser calls and verify the HMAC on the Razorpay webhook.
- Signed URLs expire after 5 minutes or less. Downloads are rate-limited per user (e.g. 100/day) and unusual patterns are flagged in admin.
- API tokens are stored as SHA-256 hashes, shown in plaintext once, and can be revoked.
- **Known limit:** anything rendered in the browser can be extracted, including Pro previews. We reduce this by previewing **lower-quality** models and keeping full-resolution models and clean source files gated. The real value of Pro is the clean source, the commercial license and the one-command install.

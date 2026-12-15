# FutureWeb3D: Project Details (Product Requirements)

> Working name: **FutureWeb3D**. The CLI is `fw3d`. Both are placeholders until the brand and domain are final.
> Status: planning · Last updated: 2026-12-14

## 1. What we are building

FutureWeb3D is a library of **ready-made 3D web sections**, such as hero scenes, product showcases, interactive backgrounds and scroll stories. Developers drop these into their own sites. Sites like ReactBits, UIverse and Origin UI share 2D UI components. We share **3D models wired into working React sections**.

A developer can take an item in three ways:

| Channel | How it works | Who it's for |
|---|---|---|
| **CLI** | `npx fw3d add hero-orb` writes the component, downloads the optimized model and installs dependencies | Developers in a terminal |
| **AI prompt** | "Copy prompt" gives a ready-made instruction for Cursor, Claude Code, v0, Bolt and similar tools. The prompt installs and integrates the section | People who build with AI |
| **Download** | A zip with the component, the `.glb` model, a README and the license | Anyone, including non-React users who only want the model |

## 2. Business model

**Free tier + Pro (monthly subscription), billed through Razorpay.**

| | Free | Pro (monthly) |
|---|---|---|
| Browse and live-preview every item | ✅ | ✅ |
| Free items (code + model) | ✅ | ✅ |
| Pro items | ❌ (preview only) | ✅ |
| CLI install | Free items | All items |
| Source files (full-resolution `.glb`, `.blend` where provided) | ❌ | ✅ |
| License | Personal and commercial use of free items | Commercial license for all items |
| Account required | Only for downloads | ✅ |

- Suggested starting price: **₹799/month (INR)**. Add a USD plan only after Razorpay international payments are enabled on the account (see [docs/04-payments-razorpay.md](docs/04-payments-razorpay.md)). **Not decided yet.**
- An annual plan and a Team plan are post-launch items.
- Content ratio at launch: about 30% free and 70% Pro. Free items bring SEO traffic and trust.

## 3. Users

1. **Frontend developers** (React, Next.js, Vite, Astro) who want a striking 3D hero without learning Blender or three.js.
2. **AI-first builders** who build sites with AI coding tools and need a prompt they can paste.
3. **Agencies and freelancers** who build client sites quickly. They are the main Pro buyers.

## 4. Scope

### MVP (launch)
- Public catalog: home, catalog with category and tag filters plus search, item detail pages, pricing, docs, legal pages.
- Item page: live interactive preview, props playground, code view, install tabs (CLI / Prompt / Download), model stats (triangle count, file size), license.
- Auth: email magic link, GitHub, Google (Supabase Auth).
- Razorpay subscription: subscribe, see status, cancel at the end of the billing cycle, view invoices.
- Pro gating enforced on the server (Supabase Edge Functions plus signed URLs).
- CLI `fw3d`: `init`, `login`, `logout`, `add`, `list`, `whoami`.
- Account page: subscription, API tokens, download history.
- Minimal admin: users, subscriptions, download stats, and item status (publish, unpublish, feature).
- 20–30 items at launch, in at least 5 categories.

### Post-launch
- MCP server, so AI agents can search and install items directly.
- Annual plan, Team plan (seats), coupons.
- Vanilla three.js and Web Component versions of items for non-React sites.
- shadcn-registry compatibility (`npx shadcn add @fw3d/hero-orb`).
- Favorites and collections, item request voting, changelog and update notifications.

### Out of scope
- A community or creator marketplace. All content is made by our team.
- Hosting or building users' websites.

## 5. Item categories (initial)
Hero sections · Product showcases · Interactive backgrounds · Scroll stories · 3D typography · Cards and badges · Loaders · Footers and CTAs · Standalone models (model plus a minimal viewer)

## 6. Site map
```
/                       Home = component browser: every item, category/tier filters, search
/items                  Redirects to / (keeps ?category= links working)
/items/[slug]           Item detail: preview · code · install · license
/categories/[slug]      Category landing pages (SEO)
/pricing                Free vs Pro, FAQ, Razorpay checkout
/docs/*                 Getting started, CLI, AI prompts, performance, license, FAQ
/login, /auth/callback  Supabase Auth
/account                Profile, subscription, API tokens, downloads
/cli/authorize          Approve a CLI login (device code)
/admin                  Admin only (role-gated)
/terms /privacy /refunds /contact /license /shipping   Required for Razorpay activation
```

## 7. Non-functional requirements
- **Hosting:** Render **Static Site** (no Node server). Everything dynamic goes through Supabase.
- **Performance:** item pages score 90+ in Lighthouse on desktop. 3D loads only when the preview is in view. Each item stays within the model budgets in [docs/06-content-pipeline.md](docs/06-content-pipeline.md).
- **Security:** no secrets in the static bundle. Row Level Security (RLS) is on for every table. Razorpay signatures are verified. API tokens are stored only as hashes.
- **SEO:** every item and category page is pre-rendered, with Open Graph images, a sitemap and `llms.txt`.
- **Accessibility:** a poster-image fallback when WebGL is unavailable, `prefers-reduced-motion` support, keyboard-reachable controls.

## 8. Documents

| # | Document | Contents |
|---|---|---|
| 1 | [Tech stack](docs/01-tech-stack.md) | Every technology choice and the reason for it |
| 2 | [Architecture](docs/02-architecture.md) | System diagram, repo layout, request flows, Render deployment |
| 3 | [Database](docs/03-database.md) | Supabase schema, RLS, storage buckets, Edge Functions |
| 4 | [Payments (Razorpay)](docs/04-payments-razorpay.md) | Subscription lifecycle, webhooks, access rules, compliance |
| 5 | [Delivery: CLI, prompts, downloads](docs/05-delivery-cli-prompts.md) | How users get items, CLI design, auth device flow |
| 6 | [Content pipeline](docs/06-content-pipeline.md) | Item format, 3D model standards, budgets, QA checklist |
| 7 | [Roadmap and open questions](docs/07-roadmap.md) | Phases, launch checklist, decisions still needed |
| 8 | [Setup guide](docs/08-setup-guide.md) | Connecting Supabase, Razorpay and Render step by step |

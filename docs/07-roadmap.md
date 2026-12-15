# 07 · Roadmap, Launch Checklist, Open Questions

## Phases

### Phase 0: Foundations (week 1)
- [ ] Finalize the brand name and domain. Check the npm package name.
- [ ] **Start Razorpay KYC now**, because activation takes days and needs the legal pages live.
- [ ] Create Supabase projects (staging + production) and the Render static site, and connect GitHub.
- [x] Monorepo scaffold: Astro site, `packages/types`, `packages/registry-build`, `registry/`, `supabase/` (CLI package comes in Phase 3)
- [x] Write the first migration (schema + RLS from [03-database.md](03-database.md)), in `supabase/migrations/`. **Not yet applied** to a database.

### Phase 1: Public catalog (weeks 2–3)
- [x] Design system and site shell (home, catalog, item page, docs, legal pages)
- [x] Registry pipeline: `item.json` → optimize → manifests → zips → catalog (Supabase upload script written, not yet run)
- [x] Item page: live preview island, props playground, code tab, install tabs
- [x] Sitemap, `llms.txt`, per-item `/r/<slug>.md`
- [ ] Pagefind search (catalog uses client-side filtering for now), OG images, auto-rendered posters for cards
- [ ] **5–8 free items** built to the standards in [06-content-pipeline.md](06-content-pipeline.md). Done so far: 3 samples (2 free, 1 Pro) with placeholder models
- [ ] Deploy to Render. Legal pages go live, which unblocks Razorpay activation.

### Phase 2: Accounts and subscriptions (weeks 4–5)
- [x] Supabase Auth UI: magic link, GitHub, Google (`/login`, `/auth/callback`, nav menu). Providers and Resend SMTP still need configuring in the dashboard ([08-setup-guide.md](08-setup-guide.md))
- [x] Edge Functions: `create-subscription`, `verify-subscription`, `cancel-subscription`, `razorpay-webhook`, plus `api-tokens`. Type-checked, with unit tests for signatures and webhook parsing; **not yet deployed**
- [x] Pricing page with Razorpay Checkout. Account page with billing, cancel, payments, API tokens, downloads
- [x] `registry-item` and `download-bundle` with signed URLs and a daily download cap
- [ ] Full payment test checklist in Test mode ([04-payments-razorpay.md](04-payments-razorpay.md#testing-checklist)). Needs real test keys. The UI flows pass a mocked browser test.

### Phase 3: CLI (week 6)
- [ ] `fw3d init / add / list / login / logout / whoami`.
- [ ] Device-code login, and API tokens in the account page.
- [ ] CI smoke tests: `fw3d add` in fresh Next.js and Vite projects.
- [ ] AI-prompt generator on item pages.

### Phase 4: Launch prep (weeks 7–8)
- [ ] 20–30 items in total (about 30% free).
- [ ] Admin: publish/feature items, users, subscriptions, download stats, suspicious-download view.
- [ ] Analytics funnels (PostHog), Sentry, uptime monitoring for the Edge Functions.
- [ ] Switch Razorpay to Live mode, then make a real ₹ payment and refund it to confirm.
- [ ] Launch: Product Hunt, X/Twitter, Reddit (r/threejs, r/webdev), a YouTube demo reel.

### Post-launch
MCP server · annual plan and coupons · USD plan · Team plan · vanilla and Web Component versions · `fw3d update/diff` · favorites and collections · item request voting · shadcn-registry compatibility.

> The timeline assumes 1–2 developers plus at least one 3D artist working in parallel. Building content is usually the critical path, so the 3D artist should start items in week 1.

## Launch checklist
- [ ] RLS is on for every table. Confirmed by testing as the `anon` and `authenticated` roles.
- [ ] No secrets in the built `dist/` (CI runs a grep for `service_role` and `key_secret`).
- [ ] Webhook signature verification and idempotency tested.
- [ ] Supabase Auth redirect URLs list only the production domain (and staging).
- [ ] Custom SMTP set up and magic-link emails arriving (not in spam).
- [ ] Lighthouse 90+ on the home and item pages. 3D loads only when in view.
- [ ] The CLI works on Windows, macOS and Linux.
- [ ] Legal pages reviewed: Terms, Privacy, Refunds, License, Contact, Shipping.
- [ ] Backups: Supabase point-in-time recovery (on a paid plan) or a scheduled `pg_dump`.

## Open questions (need your decision)
1. **Brand name and domain.** "FutureWeb3D" / `fw3d` are placeholders.
2. **Price.** ₹799/month is a suggestion. Will there also be a USD price for international buyers? That depends on Razorpay international payments being approved.
3. **License after cancellation.** Proposed: projects published while subscribed stay licensed. OK?
4. **Refund policy.** Proposed: 7 days after the first charge, if fewer than 5 Pro items were downloaded.
5. **GST registration** and an LUT for exports. Confirm with your CA.
6. **Team.** Who makes the 3D models? How many items per week is realistic?
7. **Design direction** for the site itself (dark/neon, minimal/editorial, playful…). Any reference sites?
8. **Annual plan at launch?** A discount such as 2 months free improves cash flow and retention.

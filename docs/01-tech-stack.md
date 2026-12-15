# 01 · Tech Stack

Constraint: the site is deployed as a **static site on Render**, so there is no app server. Supabase handles auth, data, files and server-side logic (Edge Functions). Razorpay handles billing.

## Summary

| Layer | Choice | Why |
|---|---|---|
| Site framework | **Astro** (static output) + **React** islands | Pre-renders every catalog and item page to HTML for SEO and fast first paint. Ships JS only where it's needed: the 3D previews and account UI. Content collections suit a git-based item registry. |
| Language | **TypeScript** everywhere | Item manifests, CLI, site and Edge Functions share one set of types. |
| Styling | **Tailwind CSS** + **shadcn/ui** (site UI only) | Fast, consistent UI. Items themselves don't depend on Tailwind, so they work in any React project. |
| 3D runtime (items) | **three.js** + **@react-three/fiber** + **@react-three/drei** | The standard React 3D stack. `useGLTF` decodes Meshopt-compressed models out of the box. Most customers will already know it. |
| 3D extras | `@react-three/postprocessing`, `maath`, **GSAP** (ScrollTrigger) / `motion` | Effects, easing and scroll-driven scenes. Each item declares only what it uses. |
| Model tooling | **Blender** → glTF, **glTF-Transform** CLI, **gltfjsx** | Export, then optimize (Meshopt + WebP textures, deduplication, pruning), then generate typed React components. |
| Code display | **Shiki** (built into Astro) | Syntax highlighting at build time, no runtime cost. |
| Search | **Pagefind** | Full-text search for static sites, built at build time, no server needed. |
| Backend | **Supabase**: Postgres, Auth, Storage, Edge Functions (Deno) | One managed backend. RLS for data access, signed URLs for Pro files, Edge Functions for Razorpay and the CLI. |
| Payments | **Razorpay Subscriptions** + Checkout.js | Recurring billing in India (cards, UPI Autopay, e-mandate). |
| CLI | Node + TypeScript, `citty` or `commander`, `@clack/prompts`, built with `tsup`, published to npm | Small, fast `npx fw3d` with a good interactive UX. |
| Monorepo | **pnpm workspaces** + **Turborepo** | Site, CLI, registry build and shared types in one repo, with cached builds. |
| Email | **Resend** as Supabase Auth custom SMTP | Reliable magic-link delivery. The default Supabase SMTP is heavily rate-limited. |
| Analytics | **PostHog** (or Plausible) | Funnels from view to preview to install to subscribe. |
| Errors | **Sentry** (browser + CLI) | Catch WebGL and loader errors on real devices. |
| CI/CD | **GitHub Actions** + Render auto-deploy and deploy hooks | Actions build and upload registry assets. Render builds the static site. |
| Testing | **Vitest** (units, manifests), **Playwright** (site flows, screenshot of each preview) | Catch broken items before release. |

## Key decisions

### Astro instead of Next.js static export
`next build` with `output: 'export'` also works on Render. But it disables middleware, API routes, ISR and image optimization, so most of Next.js's value is lost. Astro is built for static output: zero JS by default, React islands only where needed (`client:visible` for 3D previews, so WebGL loads only when scrolled into view), and a content-collection API for the registry. Items are still **plain React components**, so customers on Next.js, Vite, Remix or Astro can all use them.

### Git-based item registry (not a CMS)
Each item is code plus assets plus metadata. Code needs review, type-checking and visual testing, which a CMS upload form can't do. So:
- **Source of truth:** the `registry/items/<slug>/` folders in the repo. Source `.glb` files are kept in plain git so Render can build them, with lossless Meshopt compression (`pnpm registry:compress`, about a fifth of the raw size). `.blend` files are not in git: scripted models are rebuilt from their generator script, and hand-made `.blend` files go to the private Supabase bucket. Raw textures, if ever needed, use **Git LFS**.
- A CI script optimizes the models, builds manifests and zips, and uploads them to Supabase Storage. It also upserts each item's metadata row into Postgres (used for gating, stats and admin).
- The admin panel manages **state** (publish, feature, archive), not code.

### Supabase Edge Functions as the "server"
With no app server, all trusted operations run as Edge Functions:
- Razorpay: create, verify and cancel subscriptions, plus the webhook.
- Pro delivery: check the subscription, then return short-lived signed URLs.
- CLI device-login and API token issuing.

### Model compression: Meshopt + WebP
KTX2/Basis textures use less GPU memory, but customers would need to configure a `KTX2Loader` with a transcoder path, which is friction for every user. Meshopt geometry plus WebP textures work with drei's `useGLTF` as-is. KTX2 can be offered later as an optional "performance" variant.

## Versions
Use the latest stable release of each package when the repo is created, and pin them with the lockfile. Items declare **peer-version ranges** for `three`, `@react-three/fiber` and `@react-three/drei` in their manifests, and the CLI warns when the user's project is out of range.

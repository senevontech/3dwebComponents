# FutureWeb3D

Ready-made 3D website sections for React. Install with the CLI, an AI prompt or a download.
Product docs: [projectDetails.md](projectDetails.md) and [docs/](docs/).

## Quick start

```bash
pnpm install
cp .env.example .env          # values are optional for local dev
pnpm dev                      # builds the registry, then starts Astro on http://localhost:4321
```

| Command | What it does |
|---|---|
| `pnpm dev` | Registry build + Astro dev server |
| `pnpm build` | Full production build → `apps/web/dist` (what Render runs) |
| `pnpm registry:build` | Validate items, optimize models, write manifests, zips and catalog |
| `pnpm registry:compress [slug…]` | Losslessly compress item source models in place (required after every export) |
| `pnpm registry:fixtures` | Regenerate the placeholder sample models |
| `pnpm registry:upload` | CI only: upload Pro assets to Supabase and upsert `items` |

## Layout

```
apps/web/                 Astro static site (pages, React islands)
registry/items/<slug>/    One folder per item: item.json, component(s), source/ model (+ generator script)
packages/types/           Zod schemas: ItemMeta, Manifest, CatalogItem
packages/registry-build/  Model optimization (glTF-Transform + Meshopt), manifests, zips, upload
supabase/migrations/      Postgres schema + RLS
render.yaml               Render static-site blueprint
```

## Adding an item

1. Create `registry/items/<slug>/` with `item.json` (schema in `packages/types`), the component file(s), and `source/<slug>.glb` if the item uses a model.
2. Run `pnpm registry:compress <slug>` after every model export. Do not commit `.blend` files (they are git-ignored).
3. Follow the standards and QA checklist in [docs/06-content-pipeline.md](docs/06-content-pipeline.md).
4. Run `pnpm registry:build`. It fails on schema errors, missing files, uncompressed sources or blown model budgets.
5. `pnpm dev`, then check the item at `/items/<slug>`.

Pro items must set `"model": { …, "preview": true }`. The site then serves only a simplified preview model, and the full model and zip go to `.registry-out/pro-assets/` (private bucket).

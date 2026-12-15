# 06 · Content Pipeline: Item Format, 3D Standards, QA

Quality is the product. This document defines what makes an item ready to ship.

## Item folder

```
registry/items/hero-orb/
├─ item.json            metadata (below)
├─ HeroOrb.tsx          public component: props, Canvas, lighting, layout, fallback
├─ HeroOrbModel.tsx     model component (generated with gltfjsx, then cleaned up)
├─ index.ts             exports
├─ source/
│  ├─ hero-orb.glb      exported from Blender, full precision, lossless Meshopt (plain git)
│  └─ hero_orb.py       generator script, when the model is built in code (headless Blender)
├─ poster.webp          1600×900 fallback and catalog thumbnail
└─ preview.mp4          optional 6–10s loop for catalog hover
```

### Source files (built to scale past 100 items)
- **Source `.glb`: in git, compressed.** Run `pnpm registry:compress <slug>` after every export. It applies lossless Meshopt compression (no quantization, every float kept), about 5× smaller than Blender's raw export. `pnpm registry:build` fails on an uncompressed source.
- **Models built in code:** commit the generator script (`source/<slug>.py`, run with headless Blender). The script is the source of truth. Its `.blend` output is optional and git-ignored.
- **Hand-made `.blend` files: never in git** (`*.blend` is git-ignored). Keep them in the private `pro-assets` Supabase bucket. *Not wired yet:* the Pro zip currently includes the source `.glb` only.

### `item.json`
```json
{
  "slug": "hero-orb",
  "title": "Hero Orb",
  "summary": "Glassy morphing orb with orbiting particles and a headline.",
  "category": "hero",
  "tags": ["glass", "particles", "dark", "saas"],
  "tier": "pro",
  "version": "1.2.0",
  "entry": "HeroOrb.tsx",
  "files": ["HeroOrb.tsx", "HeroOrbModel.tsx", "index.ts"],
  "model": { "source": "source/hero-orb.glb", "target": "models/hero-orb.glb" },
  "dependencies": { "maath": "^0.10" },
  "props": [
    { "name": "title",    "type": "string",  "default": "Build the future" },
    { "name": "accent",   "type": "color",   "default": "#7c3aed" },
    { "name": "modelUrl", "type": "string",  "default": "/models/hero-orb.glb" }
  ],
  "budgets": { "maxGlbKB": 2500 },
  "credits": "Modelled by <artist>",
  "changelog": [{ "version": "1.2.0", "note": "Mobile DPR clamp, smaller textures" }]
}
```
CI validates `item.json` with a Zod schema from `packages/types`. The site's props playground is generated from `props`.

## 3D model standards

### Export (Blender → glTF)
- Format **.glb**, **+Y up**, units in **meters**, transforms applied, origin at the base center.
- Clean names for nodes, materials and animation clips. Code refers to these names.
- PBR metallic-roughness materials only. Bake complex shader node setups to textures.
- Animations are baked and named (`Idle`, `Hover`, `Intro`). No unused actions.
- No hidden or unused objects, cameras or lights (lighting is set up in code).

### Optimization (run by CI)
```bash
# Full-quality variant (Pro download / installed by the CLI)
gltf-transform optimize source.glb full.glb \
  --compress meshopt --texture-compress webp --texture-size 2048

# Preview variant (public site preview: lower quality, harder to reuse)
gltf-transform optimize source.glb preview.glb \
  --compress meshopt --texture-compress webp --texture-size 1024 --simplify true
```
Meshopt + WebP load with drei's `useGLTF` without any extra decoder setup in customers' projects.

### Budgets (CI fails the build if exceeded)
| Item type | Max `.glb` (full) | Triangles | Textures | Draw calls |
|---|---|---|---|---|
| Hero / showcase | 2.5 MB | 150k | ≤ 2048² | ≤ 50 |
| Background / ambient | 1 MB | 60k | ≤ 1024² | ≤ 20 |
| Small object / badge / loader | 400 KB | 20k | ≤ 1024² | ≤ 10 |

Use `gltf-transform inspect` for the triangle, texture and size report. It is stored in `items.stats` and shown on the item page.

## Component standards (every item)
- **Self-contained:** depends only on React, three, R3F, drei and the libraries declared in `dependencies`. No Tailwind and no site-specific imports. Styling uses inline styles or CSS variables.
- **Props for customization:** text, colors, `modelUrl`, `className` and `style`. Sensible defaults.
- **Lazy and efficient:**
  - Render the Canvas only when in view (`IntersectionObserver`). Pause the frame loop when off-screen.
  - `dpr={[1, 2]}`, and clamp to 1.5 on mobile. Use `frameloop="demand"` for static scenes.
  - `<Suspense>` with the poster as the loading state. Preload with `useGLTF.preload`.
  - Dispose of geometries and textures on unmount when you create them manually.
- **Fallbacks:** show the poster image when WebGL is unavailable or the context is lost. Respect `prefers-reduced-motion`, with no auto-rotation or scroll-jacking.
- **Responsive:** works from 360px to 2560px wide. The camera and layout adapt on mobile.
- **SSR-safe:** importing the component on the server must not touch `window`. Document `next/dynamic` usage for Next.js.
- **Accessible:** the canvas gets `aria-hidden` or a label. All text is real HTML, not baked into the model.

## QA checklist (PR template)
- [ ] `item.json` is valid. Version bumped and changelog updated.
- [ ] Within the model budgets (the CI report is attached).
- [ ] Tested in Chrome, Safari (macOS + iOS) and Firefox, plus a mid-range Android phone at 50+ fps.
- [ ] No console errors or warnings. No memory growth after mounting and unmounting 10 times.
- [ ] Reduced-motion and no-WebGL fallbacks checked.
- [ ] `fw3d add` tested in fresh **Next.js (App Router)** and **Vite React** projects (CI smoke test).
- [ ] The zip opens and its README steps work.
- [ ] Poster and preview video generated. The Playwright screenshot looks right.
- [ ] We have the rights to the model (made in-house, or a license that allows resale as part of a product).

## Release cadence
- Launch: 20–30 items across 5 or more categories.
- After launch: **2–4 new items per week**. A steady flow of new items keeps people subscribed. Announce them on the changelog page and by email.

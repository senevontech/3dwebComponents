# 05 · Delivery: CLI, AI Prompts, Downloads

Every item can be taken in three ways. All three use the same **manifest**, so they always install exactly the same files.

## The manifest (registry item)

Free items are served statically at `https://<site>/r/<slug>.json`. Pro items come from the `registry-item` Edge Function, with signed URLs.

```json
{
  "$schema": "https://<site>/schema/manifest.json",
  "slug": "hero-orb",
  "title": "Hero Orb",
  "version": "1.2.0",
  "tier": "pro",
  "framework": "react",
  "peerDependencies": {
    "three": ">=0.170",
    "@react-three/fiber": ">=9",
    "@react-three/drei": ">=10"
  },
  "dependencies": { "maath": "^0.10" },
  "files": [
    { "path": "hero-orb/HeroOrb.tsx", "type": "component", "content": "…" },
    { "path": "hero-orb/HeroOrbModel.tsx", "type": "component", "content": "…" },
    { "path": "hero-orb/index.ts", "type": "component", "content": "…" }
  ],
  "assets": [
    { "url": "https://…/hero-orb/1.2.0/hero-orb.glb?token=…", "target": "models/hero-orb.glb", "bytes": 1840221 }
  ],
  "usage": "import { HeroOrb } from '@/components/fw3d/hero-orb'\n\n<HeroOrb title=\"Build the future\" accent=\"#7c3aed\" />",
  "docs": "https://<site>/items/hero-orb"
}
```

`assets[].target` is relative to the user's **public/static folder**. The component loads the model from `/models/hero-orb.glb` by default and accepts a `modelUrl` prop to override it.

---

## 1. CLI: `fw3d`

Published to npm as `futureweb3d` (binary `fw3d`). The name is a placeholder.

### Commands
| Command | What it does |
|---|---|
| `npx fw3d init` | Detects the framework (Next.js / Vite / Astro / Remix / CRA), TypeScript, package manager, path alias and public dir. Writes `fw3d.json`. Offers to install the peer deps. |
| `npx fw3d add <slug…>` | Fetches manifests, writes files, downloads assets, installs deps, prints usage |
| `npx fw3d list [--category hero] [--free]` | Lists available items |
| `npx fw3d login` | Device-code login in the browser. Stores the token in `~/.config/fw3d/auth.json` |
| `npx fw3d logout` / `whoami` | Manage the session; `whoami` shows plan status |
| `npx fw3d diff <slug>` / `update <slug>` (post-MVP) | Compare or upgrade an installed item to the latest version |

`FW3D_TOKEN` (env var) overrides the stored login. It's used for CI and AI agents.

### `fw3d.json` (written by `init`)
```json
{
  "framework": "next",
  "typescript": true,
  "componentsDir": "src/components/fw3d",
  "importAlias": "@/components/fw3d",
  "publicDir": "public",
  "modelsDir": "models",
  "packageManager": "pnpm"
}
```

### `add` algorithm
1. Read `fw3d.json`. If it's missing, run `init` inline.
2. Fetch `/r/<slug>.json`. If `tier` is `pro`, call `registry-item` with the token (`401` → suggest `fw3d login`; `402` → print the upgrade URL).
3. Check the peer-dependency ranges against the project's `package.json` and warn about mismatches.
4. Write the files to `componentsDir`. Ask before overwriting, or use `--overwrite`. JS projects get transpiled `.jsx` versions.
5. **Next.js App Router:** add `'use client'` at the top, and print the `next/dynamic` (`ssr: false`) usage.
6. Download the assets to `publicDir/modelsDir` and check `bytes`.
7. Install the missing dependencies with the detected package manager.
8. Print the usage snippet and the docs link.

### CLI login (device-code flow)
```mermaid
sequenceDiagram
  participant C as fw3d CLI
  participant F as Edge Functions
  participant B as Browser (/cli/authorize)
  C->>F: POST cli-auth-start
  F-->>C: {device_code (secret), user_code "QWRT-7KDM", verify_url, interval 3s, expires 10m}
  C->>B: opens verify_url?code=QWRT-7KDM (prints it too)
  B->>F: POST cli-auth-approve (JWT, user_code) after the user clicks "Approve"
  loop every 3s
    C->>F: POST cli-auth-poll {device_code}
  end
  F-->>C: {token: "fw3d_…"} (once; the request is then marked consumed)
```
- The token format is `fw3d_<32 random bytes, base64url>`. Only `sha256(token)` is stored.
- Tokens appear in **Account → API tokens**, with name, last used time and revoke.
- A token gives access only while the owner's subscription is valid. It is **not** a license by itself.

---

## 2. AI prompt

Each item page has a **Copy prompt** button. The prompt is generated at build time from the manifest:

```text
Add the "Hero Orb" 3D hero section from FutureWeb3D to this project.

1. Run: npx fw3d@latest add hero-orb
   (Pro item: requires `npx fw3d login` or FW3D_TOKEN in the environment.)
2. Place <HeroOrb /> as the first section of the home page, replacing the current hero.
   Props: title (string), subtitle (string), accent (hex color), modelUrl (string, default "/models/hero-orb.glb").
3. It renders a WebGL canvas: in Next.js App Router, import it with next/dynamic and ssr:false.
4. Keep the section full-viewport height on desktop and 70vh on mobile. Do not remove the poster fallback.
5. Match accent to this project's primary brand color.
Docs: https://<site>/items/hero-orb
```

Machine-readable docs for AI tools:
- `/llms.txt`: what FutureWeb3D is, how to install, and the item index.
- `/r/<slug>.md`: per-item Markdown docs (props, usage, constraints).
- **Post-launch:** an MCP server (`fw3d mcp`) with `search_items`, `get_item` and `add_item` tools, so agents can install without a prompt.

---

## 3. Download (zip)

The zip is built in CI for each version:
```
hero-orb-1.2.0.zip
├─ README.md              install steps for React / Next / Vite, props, credits
├─ LICENSE.md             Free or Pro license text
├─ components/            .tsx files (plus .jsx versions)
├─ models/hero-orb.glb    optimized model (full quality)
├─ source/                Pro only: unoptimized .glb, .blend where provided, textures
└─ poster.webp            fallback image
```
- Free item zips are public URLs. Pro item zips go through `download-bundle`, which returns a signed URL (5 minutes) and records a `downloads` row.

---

## Licensing (summary, final text to be decided)
- **Free items:** use in personal and commercial projects. Credit is appreciated but not required. You may not resell or redistribute them as an asset pack.
- **Pro items:** commercial license for unlimited end products while subscribed. **Proposed:** projects published while you were subscribed stay licensed after you cancel, but you can't download new items. Redistributing or reselling the models or code as assets is never allowed.

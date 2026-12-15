---
layout: ../../layouts/Prose.astro
title: Docs
description: Install FutureWeb3D 3D sections with the CLI, an AI prompt, or a download.
---

# Getting started

FutureWeb3D items are **React components** built on [three.js](https://threejs.org) and [React Three Fiber](https://r3f.docs.pmnd.rs). Each one is a complete section (layout, lighting, animation, fallbacks) plus an optimized `.glb` model where needed.

## Requirements

- React 18 or 19, in Next.js, Vite, Remix or Astro (React islands)
- `three`, `@react-three/fiber` v9+, `@react-three/drei` v10+ (the CLI installs them for you)

## 1. Install with the CLI (recommended)

```bash
npx fw3d@latest init          # once per project: detects framework, paths and package manager
npx fw3d@latest add crystal-hero
```

`add` writes the component to `src/components/fw3d/<item>/`, downloads the model to `public/models/`, and installs missing dependencies.

For **Pro** items, log in once:

```bash
npx fw3d@latest login         # opens your browser to approve this device
```

In CI or for AI agents, set an API token from your account page instead: `FW3D_TOKEN=fw3d_…`.

## 2. Install with an AI prompt

Every item page has an **AI prompt** tab. Copy it into Cursor, Claude Code, v0, Bolt or any coding agent. The prompt tells the agent to run the CLI and wire the section into your page. Per-item Markdown docs live at `/r/<item>.md`, and the whole catalog is summarized at [/llms.txt](/llms.txt).

## 3. Download

Download the zip from the item page. It contains `components/`, `models/`, a README and the license. Copy the files in and install the dependencies listed in the README.

## Next.js (App Router)

Items render a WebGL canvas, so load them on the client only:

```tsx
'use client';
import dynamic from 'next/dynamic';

const CrystalHero = dynamic(
  () => import('@/components/fw3d/crystal-hero').then((m) => m.CrystalHero),
  { ssr: false },
);

export default function Home() {
  return <CrystalHero title="Hello, 3D" />;
}
```

## Astro

```astro
---
import { CrystalHero } from '../components/fw3d/crystal-hero';
---
<CrystalHero client:only="react" />
```

## Performance built in

Every item:

- renders only when scrolled into view and pauses when off-screen
- clamps pixel ratio on phones
- respects `prefers-reduced-motion`
- falls back gracefully when WebGL is unavailable
- ships Meshopt-compressed models that `useGLTF` decodes with no extra setup

## Custom models

Items that use a model accept a `modelUrl` prop. Point it at your own `.glb` with the same node names (listed in the component's header comment) to swap in your product.

## License

See the [license page](/license). Free items can be used in personal and commercial projects. Pro items come with a commercial license while you're subscribed.

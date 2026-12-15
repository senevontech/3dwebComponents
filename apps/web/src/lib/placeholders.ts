/**
 * Placeholder entries shown in the component browser as "Coming soon" cards.
 * Site-only: they are not registry items, so they have no item page, CLI manifest, zip or prompt.
 * When an item ships, add it under registry/items/<slug>/ and delete its entry here.
 */
import type { CategorySlug } from '@fw3d/types';

export interface PlaceholderItem {
  slug: string;
  title: string;
  summary: string;
  category: CategorySlug;
  tier: 'free' | 'pro';
  tags: string[];
}

export const placeholders: PlaceholderItem[] = [
  // Hero sections
  { slug: 'aurora-hero', title: 'Aurora Hero', category: 'hero', tier: 'pro', tags: ['aurora', 'gradient', 'pointer'], summary: 'Slow-moving aurora ribbons behind a bold headline, with cursor-reactive light and a call to action.' },
  { slug: 'monolith-hero', title: 'Monolith Hero', category: 'hero', tier: 'pro', tags: ['obsidian', 'scroll', 'minimal'], summary: 'A floating obsidian slab that catches the light as the page scrolls, framed by a centered headline.' },
  { slug: 'portal-hero', title: 'Portal Hero', category: 'hero', tier: 'free', tags: ['portal', 'ring', 'particles'], summary: 'A glowing ring portal with depth particles that drift toward the pointer.' },

  // Product showcases
  { slug: 'sneaker-spin', title: 'Sneaker Spin', category: 'showcase', tier: 'pro', tags: ['product', 'hotspots', 'variants'], summary: 'Hover-to-spin product stage with hotspot callouts and a color-variant switcher.' },
  { slug: 'exploded-watch', title: 'Exploded Watch', category: 'showcase', tier: 'pro', tags: ['exploded view', 'scroll', 'parts'], summary: 'Scroll-driven exploded view that separates a product into labeled parts.' },
  { slug: 'bottle-studio', title: 'Bottle Studio', category: 'showcase', tier: 'free', tags: ['glass', 'studio', 'label'], summary: 'Glass product shot with studio lighting, soft caustics and a label-swap prop.' },

  // Interactive backgrounds
  { slug: 'liquid-gold', title: 'Liquid Gold', category: 'background', tier: 'pro', tags: ['metal', 'fluid', 'ripple'], summary: 'Metallic fluid surface that ripples under the cursor. Drops in behind any section.' },
  { slug: 'grid-horizon', title: 'Grid Horizon', category: 'background', tier: 'free', tags: ['retro', 'wireframe', 'fog'], summary: 'Retro wireframe horizon with an endlessly scrolling grid and distance fog.' },
  { slug: 'noise-field', title: 'Noise Field', category: 'background', tier: 'free', tags: ['noise', 'mesh', 'ambient'], summary: 'Soft noise-driven mesh that breathes in the background, with configurable colors.' },

  // Scroll stories
  { slug: 'camera-flythrough', title: 'Camera Flythrough', category: 'scroll', tier: 'pro', tags: ['camera path', 'pinned', 'captions'], summary: 'Scrolling moves the camera along a path through a 3D scene, with pinned captions.' },
  { slug: 'product-story', title: 'Product Story', category: 'scroll', tier: 'pro', tags: ['pinned', 'features', 'rotate'], summary: 'A pinned product rotates and reveals its features step by step as you scroll.' },
  { slug: 'layer-stack', title: 'Layer Stack', category: 'scroll', tier: 'pro', tags: ['ui layers', 'depth', 'saas'], summary: 'Stacked UI layers fan apart in 3D as the section scrolls into view.' },

  // 3D typography
  { slug: 'extruded-title', title: 'Extruded Title', category: 'typography', tier: 'free', tags: ['extrude', 'bevel', 'tilt'], summary: 'Thick 3D lettering with bevels and studio light that tilts toward the pointer.' },
  { slug: 'chrome-type', title: 'Chrome Type', category: 'typography', tier: 'pro', tags: ['chrome', 'reflection', 'headline'], summary: 'Reflective chrome headline with an environment map and a slow drift.' },
  { slug: 'kinetic-letters', title: 'Kinetic Letters', category: 'typography', tier: 'pro', tags: ['physics', 'hover', 'spring'], summary: 'Letters that scatter on hover and spring back into the word.' },

  // Cards & badges
  { slug: 'holo-card', title: 'Holo Card', category: 'cards', tier: 'free', tags: ['holographic', 'tilt', 'foil'], summary: 'Holographic card effect with tilt, glare and a foil shimmer.' },
  { slug: 'rope-badge', title: 'Rope Badge', category: 'cards', tier: 'pro', tags: ['physics', 'drag', 'event'], summary: 'Event badge hanging on a physics rope that visitors can drag and swing.' },
  { slug: 'glass-pricing', title: 'Glass Pricing Card', category: 'cards', tier: 'pro', tags: ['glass', 'pricing', 'blur'], summary: 'Frosted-glass pricing card floating over a soft 3D shape.' },

  // Loaders
  { slug: 'orbit-loader', title: 'Orbit Loader', category: 'loaders', tier: 'free', tags: ['spinner', 'spheres', 'light'], summary: 'Three spheres orbiting a core. A lightweight loading state for WebGL scenes.' },
  { slug: 'cube-fold', title: 'Cube Fold', category: 'loaders', tier: 'pro', tags: ['cube', 'progress', 'fold'], summary: 'A cube that folds and unfolds while assets load, driven by a progress prop.' },
  { slug: 'particle-progress', title: 'Particle Progress', category: 'loaders', tier: 'pro', tags: ['particles', 'logo', 'progress'], summary: 'Particles assemble into your logo as loading progress climbs.' },

  // Footers & CTAs
  { slug: 'planet-footer', title: 'Planet Footer', category: 'cta', tier: 'pro', tags: ['planet', 'footer', 'slow'], summary: 'A slowly rotating planet rises behind the footer links.' },
  { slug: 'magnetic-cta', title: 'Magnetic CTA', category: 'cta', tier: 'free', tags: ['button', 'magnetic', 'pointer'], summary: 'Call-to-action block with a 3D button that leans toward the cursor.' },
  { slug: 'tunnel-cta', title: 'Tunnel CTA', category: 'cta', tier: 'pro', tags: ['tunnel', 'light', 'signup'], summary: 'Endless light tunnel behind a closing headline and a sign-up button.' },

  // Standalone models
  { slug: 'astronaut', title: 'Astronaut', category: 'models', tier: 'pro', tags: ['character', 'idle', 'viewer'], summary: 'Stylized astronaut with an idle animation and a minimal orbit viewer.' },
  { slug: 'desk-setup', title: 'Desk Setup', category: 'models', tier: 'free', tags: ['low poly', 'workspace', 'portfolio'], summary: 'Low-poly workspace scene with laptop, lamp and plant, ready for a portfolio.' },
  { slug: 'abstract-shapes', title: 'Abstract Shapes Pack', category: 'models', tier: 'pro', tags: ['pack', 'sculpted', 'materials'], summary: 'Twelve sculpted abstract shapes with matching materials and a viewer.' },
];

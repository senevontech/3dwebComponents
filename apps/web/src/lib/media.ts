/**
 * Card videos.
 *
 * Phase 1: free stock clips from Mixkit (Mixkit License, free for commercial use, https://mixkit.co/license/#videoFree),
 * streamed from their CDN, with 4:3 posters cut from the same clips in public/media/posters.
 * Phase 2: replace each entry with a screen recording of the real component, e.g.
 *   'crystal-hero': { src: '/media/videos/crystal-hero.mp4', poster: '/media/posters/crystal-hero.webp' }
 * Nothing else needs to change: every card reads from here.
 */
export interface CardMedia {
  src: string;
  poster: string;
}

const mixkit = (id: number): CardMedia => ({
  src: `https://assets.mixkit.co/videos/${id}/${id}-720.mp4`,
  poster: `/media/posters/${id}.webp`,
});

/** One clip per catalog item (keyed by slug). */
const ITEMS: Record<string, CardMedia> = {
  'crystal-hero': mixkit(31491), // golden rings
  'orbit-showcase': mixkit(31497), // tunnel of black cubes
  'particle-field': mixkit(14154), // golden particles
  // Phase 2: real recording of the component (scroll story played forward, then back, so it loops)
  'voxel-hand': { src: '/media/videos/voxel-hand.mp4', poster: '/media/posters/voxel-hand.webp' },
};

/** Clips for site sections that are not items. */
export const SECTION_MEDIA = {
  login: mixkit(46392), // gold stardust
} as const;

/**
 * Fallbacks for items without their own clip (placeholders included).
 * Ordered so warm, mono and dark clips alternate; cards pick by grid position so neighbors never repeat.
 */
const POOL: CardMedia[] = [
  mixkit(31491), // golden rings
  mixkit(12496), // smoke on black
  mixkit(46392), // gold stardust
  mixkit(46317), // amber glitter
  mixkit(31435), // water spray on black
  mixkit(14157), // gold particle wave
  mixkit(3460), // amber bokeh
  mixkit(4426), // embers
  mixkit(46316), // golden particles
  mixkit(14154), // golden light
  mixkit(31497), // black cubes tunnel
];

/** Clip for a card: the item's own clip if it has one, else a pool clip by grid position (or slug hash). */
export function mediaFor(slug: string, index?: number): CardMedia {
  if (ITEMS[slug]) return ITEMS[slug];
  if (index !== undefined) return POOL[index % POOL.length];
  let h = 0;
  for (const ch of slug) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return POOL[h % POOL.length];
}

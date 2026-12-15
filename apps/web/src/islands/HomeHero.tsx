// The home page hero is itself a registry item, so the site shows its own product.
import { CrystalHero } from '../../../../registry/items/crystal-hero/index.ts';

export default function HomeHero({ modelUrl }: { modelUrl?: string }) {
  return (
    <CrystalHero
      modelUrl={modelUrl}
      title="3D sections for the modern web"
      subtitle="Hero scenes, product showcases and interactive backgrounds for React. Install with one command, an AI prompt, or a download."
      ctaLabel="Browse components"
      ctaHref="/items"
      accent="#8b5cf6"
      background="#07070b"
      height="calc(100svh - 4rem)"
    />
  );
}

import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const ITEMS_DIR = path.join(ROOT, 'registry/items');
/** Everything the pipeline produces, split by destination bucket. */
export const OUT_DIR = path.join(ROOT, '.registry-out');
export const OUT_PUBLIC = path.join(OUT_DIR, 'public-assets');
export const OUT_PRO = path.join(OUT_DIR, 'pro-assets');
export const WEB_DIR = path.join(ROOT, 'apps/web');
export const WEB_PUBLIC = path.join(WEB_DIR, 'public');
export const WEB_GENERATED = path.join(WEB_DIR, 'src/generated');

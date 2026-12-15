import { Component, lazy, Suspense, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import type { PropSpec } from '@fw3d/types';

type Mod = Record<string, ComponentType<Record<string, unknown>>>;
// Every registry item is code-split: the page only downloads the item it shows.
const modules = import.meta.glob<Mod>('../../../../registry/items/*/index.ts');

export interface ItemPreviewProps {
  slug: string;
  exportName: string;
  props: PropSpec[];
  modelUrl?: string;
  /** Show the props playground. */
  controls?: boolean;
  height?: number | string;
}

class Boundary extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error)
      return (
        <div className="flex h-full items-center justify-center p-6 text-center text-sm text-neutral-400">
          Preview failed to load: {this.state.error.message}
        </div>
      );
    return this.props.children;
  }
}

function Loading() {
  return (
    <div className="flex h-full items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-ink-600 border-t-primary" aria-label="Loading preview" />
    </div>
  );
}

const toJsx = (name: string, specs: PropSpec[], values: Record<string, unknown>) => {
  const changed = specs.filter((s) => values[s.name] !== s.default);
  if (!changed.length) return `<${name} />`;
  const attrs = changed.map((s) => {
    const v = values[s.name];
    return typeof v === 'string' ? `${s.name}="${v}"` : `${s.name}={${JSON.stringify(v)}}`;
  });
  return `<${name}\n  ${attrs.join('\n  ')}\n/>`;
};

export default function ItemPreview({ slug, exportName, props: specs, modelUrl, controls = true, height = 560 }: ItemPreviewProps) {
  const Comp = useMemo(
    () =>
      lazy(async () => {
        const load = modules[`../../../../registry/items/${slug}/index.ts`];
        if (!load) throw new Error(`Unknown item "${slug}"`);
        const mod = await load();
        return { default: mod[exportName] };
      }),
    [slug, exportName],
  );
  const defaults = useMemo(() => Object.fromEntries(specs.map((s) => [s.name, s.default])), [specs]);
  const [values, setValues] = useState<Record<string, unknown>>(defaults);
  const [copied, setCopied] = useState(false);
  const frame = useRef<HTMLDivElement>(null);

  const set = (name: string, v: unknown) => setValues((prev) => ({ ...prev, [name]: v }));
  const jsx = toJsx(exportName, specs, values);

  return (
    <div className={controls ? 'grid gap-4 lg:grid-cols-[1fr_300px]' : ''}>
      <div ref={frame} className="relative overflow-hidden rounded-[var(--radius-card)] border border-ink-700 bg-ink-900" style={{ height }}>
        <Boundary>
          <Suspense fallback={<Loading />}>
            <Comp {...values} {...(modelUrl ? { modelUrl } : {})} height="100%" style={{ minHeight: 0 }} />
          </Suspense>
        </Boundary>
        <button
          type="button"
          onClick={() => (document.fullscreenElement ? document.exitFullscreen() : frame.current?.requestFullscreen())}
          className="absolute right-3 bottom-3 z-10 rounded-none border border-white/15 bg-black/50 px-3 py-1.5 text-xs text-white backdrop-blur hover:bg-black/70"
        >
          Fullscreen
        </button>
      </div>

      {controls && specs.length > 0 && (
        <aside className="card flex flex-col gap-4 p-4" aria-label="Customize props">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Customize</h3>
            <button type="button" className="text-xs text-neutral-400 hover:text-white" onClick={() => setValues(defaults)}>
              Reset
            </button>
          </div>
          {specs.map((s) => {
            const id = `prop-${slug}-${s.name}`;
            const v = values[s.name];
            return (
              <label key={s.name} htmlFor={id} className="flex flex-col gap-1.5 text-xs">
                <span className="flex justify-between font-mono text-neutral-400">
                  {s.name}
                  {s.type === 'number' && <span className="text-neutral-500">{String(v)}</span>}
                </span>
                {s.type === 'string' && (
                  <input id={id} className="rounded-lg border border-ink-700 bg-ink-850 px-2.5 py-1.5 text-sm text-white" value={String(v)} onChange={(e) => set(s.name, e.target.value)} />
                )}
                {s.type === 'color' && (
                  <span className="flex items-center gap-2">
                    <input id={id} type="color" className="h-8 w-10 cursor-pointer rounded border border-ink-700 bg-transparent" value={String(v)} onChange={(e) => set(s.name, e.target.value)} />
                    <span className="font-mono text-neutral-300">{String(v)}</span>
                  </span>
                )}
                {s.type === 'number' && (
                  <input id={id} type="range" min={s.min ?? 0} max={s.max ?? 10} step={s.step ?? 0.1} value={Number(v)} onChange={(e) => set(s.name, Number(e.target.value))} className="accent-primary" />
                )}
                {s.type === 'boolean' && (
                  <input id={id} type="checkbox" checked={Boolean(v)} onChange={(e) => set(s.name, e.target.checked)} className="h-4 w-4 accent-primary" />
                )}
                {s.type === 'select' && (
                  <select id={id} value={String(v)} onChange={(e) => set(s.name, e.target.value)} className="rounded-lg border border-ink-700 bg-ink-850 px-2 py-1.5 text-sm text-white">
                    {s.options?.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                )}
              </label>
            );
          })}
          <div className="mt-auto space-y-2 border-t border-ink-700 pt-4">
            <pre className="max-h-40 overflow-auto rounded-lg bg-ink-950 p-3 font-mono text-[12px] leading-5 text-neutral-300">{jsx}</pre>
            <button
              type="button"
              className="btn btn-ghost w-full"
              onClick={async () => {
                await navigator.clipboard.writeText(jsx);
                setCopied(true);
                setTimeout(() => setCopied(false), 1400);
              }}
            >
              {copied ? 'Copied!' : 'Copy JSX'}
            </button>
          </div>
        </aside>
      )}
    </div>
  );
}

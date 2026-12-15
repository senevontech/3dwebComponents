'use client';
/**
 * Orbit Showcase: FutureWeb3D Pro (https://futureweb3d.com/items/orbit-showcase)
 * Requires: react, three, @react-three/fiber, @react-three/drei
 * Model: place orbit-showcase.glb at /public/models/ (the CLI does this for you) or pass `modelUrl`.
 * Swap in your own product: pass `modelUrl` to a .glb whose main mesh is named "Sculpture".
 */
import { Suspense, useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer, PresentationControls, useGLTF } from '@react-three/drei';
import * as THREE from 'three';

type Finish = 'chrome' | 'matte' | 'gold';

export interface OrbitShowcaseProps {
  title?: string;
  eyebrow?: string;
  specs?: { label: string; value: string }[];
  ctaLabel?: string;
  ctaHref?: string;
  accent?: string;
  finish?: Finish;
  background?: string;
  autoRotate?: boolean;
  modelUrl?: string;
  height?: CSSProperties['height'];
  className?: string;
  style?: CSSProperties;
}

const DEFAULT_MODEL = '/models/orbit-showcase.glb';

const FINISHES: Record<Finish, { color: string; metalness: number; roughness: number }> = {
  chrome: { color: '#e8e8ee', metalness: 1, roughness: 0.12 },
  matte: { color: '#2a2a30', metalness: 0.1, roughness: 0.75 },
  gold: { color: '#e9b44c', metalness: 1, roughness: 0.22 },
};

type ShowcaseNodes = { Sculpture: THREE.Mesh; Pedestal: THREE.Mesh };

function Product({ url, accent, finish, autoRotate }: { url: string; accent: string; finish: Finish; autoRotate: boolean }) {
  const { nodes } = useGLTF(url) as unknown as { nodes: ShowcaseNodes };
  const sculpture = useRef<THREE.Mesh>(null!);
  const ringA = useRef<THREE.Mesh>(null!);
  const ringB = useRef<THREE.Mesh>(null!);
  const f = FINISHES[finish];

  useFrame((state, delta) => {
    const d = Math.min(delta, 0.05);
    if (autoRotate) sculpture.current.rotation.y += d * 0.4;
    ringA.current.rotation.z += d * 0.25;
    ringB.current.rotation.z -= d * 0.18;
    sculpture.current.position.y = nodes.Sculpture.position.y + Math.sin(state.clock.elapsedTime * 1.2) * 0.05;
  });

  return (
    <group position={[0, -0.2, 0]}>
      <mesh ref={sculpture} geometry={nodes.Sculpture.geometry} position={nodes.Sculpture.position} castShadow>
        <meshStandardMaterial color={f.color} metalness={f.metalness} roughness={f.roughness} envMapIntensity={1.8} />
      </mesh>
      <mesh geometry={nodes.Pedestal.geometry} position={nodes.Pedestal.position} receiveShadow>
        <meshStandardMaterial color="#111116" metalness={0.6} roughness={0.35} />
      </mesh>
      {/* Glowing rim on the pedestal */}
      <mesh position={[0, nodes.Pedestal.position.y + 0.18, 0]} rotation-x={-Math.PI / 2}>
        <torusGeometry args={[1.12, 0.012, 16, 128]} />
        <meshBasicMaterial color={accent} toneMapped={false} />
      </mesh>
      {/* Orbit rings */}
      <mesh ref={ringA} rotation={[Math.PI / 2.4, 0.3, 0]}>
        <torusGeometry args={[1.9, 0.006, 8, 160]} />
        <meshBasicMaterial color={accent} transparent opacity={0.6} toneMapped={false} />
      </mesh>
      <mesh ref={ringB} rotation={[Math.PI / 1.8, -0.4, 0]}>
        <torusGeometry args={[2.3, 0.004, 8, 160]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.25} toneMapped={false} />
      </mesh>
    </group>
  );
}

function Studio({ accent }: { accent: string }) {
  return (
    // Studio softboxes: polished metal needs bright, large shapes to reflect.
    <Environment resolution={256} frames={1}>
      <color attach="background" args={['#15151b']} />
      <Lightformer form="rect" intensity={6} position={[0, 5, -6]} scale={[14, 3, 1]} />
      <Lightformer form="rect" intensity={4} position={[-6, 1, 0]} rotation-y={Math.PI / 2} scale={[8, 6, 1]} />
      <Lightformer form="rect" intensity={3} color={accent} position={[6, 0, 2]} rotation-y={-Math.PI / 2} scale={[6, 8, 1]} />
      <Lightformer form="rect" intensity={2} position={[0, 1, 7]} rotation-y={Math.PI} scale={[10, 1.5, 1]} />
      <Lightformer form="circle" intensity={4} position={[0, 7, 0]} rotation-x={Math.PI / 2} scale={4} />
    </Environment>
  );
}

function useInView<T extends Element>(rootMargin = '200px') {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return setInView(true);
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { rootMargin });
    io.observe(el);
    return () => io.disconnect();
  }, [rootMargin]);
  return [ref, inView] as const;
}

/** Width of an element: layout follows the section's own size, not the window. */
function useWidth(ref: RefObject<Element | null>) {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

export function OrbitShowcase({
  title = 'Model K‑1 Sculpture',
  eyebrow = 'New release',
  specs = [
    { label: 'Material', value: 'Polished alloy' },
    { label: 'Height', value: '42 cm' },
    { label: 'Edition', value: '1 of 250' },
  ],
  ctaLabel = 'Pre-order',
  ctaHref = '#',
  accent = '#f97316',
  finish = 'chrome',
  background = '#0b0b0f',
  autoRotate = true,
  modelUrl = DEFAULT_MODEL,
  height = '100svh',
  className,
  style,
}: OrbitShowcaseProps) {
  const [ref, inView] = useInView<HTMLElement>();
  const [mounted, setMounted] = useState(false);
  const [env, setEnv] = useState({ webgl: true, reducedMotion: false, mobile: false });
  useEffect(() => {
    let webgl = false;
    try {
      const c = document.createElement('canvas');
      webgl = !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch {
      webgl = false;
    }
    setEnv({
      webgl,
      reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      mobile: window.matchMedia('(max-width: 768px)').matches,
    });
  }, []);
  useEffect(() => {
    if (inView) setMounted(true);
  }, [inView]);
  const width = useWidth(ref);
  const compact = width > 0 && width < 720;

  return (
    <section
      ref={ref}
      className={className}
      style={{
        position: 'relative',
        overflow: 'hidden',
        height,
        minHeight: 480,
        containerType: 'inline-size',
        background: `radial-gradient(50% 50% at 62% 55%, ${accent}22, transparent 70%), ${background}`,
        color: '#fff',
        display: 'grid',
        gridTemplateColumns: compact ? '1fr' : 'minmax(260px, 0.85fr) 1.15fr',
        gridTemplateRows: compact ? '1.2fr auto' : '1fr',
        ...style,
      }}
    >
      <div
        style={{
          order: compact ? 2 : 1,
          padding: 'clamp(20px, 5cqi, 64px)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          gap: 18,
          zIndex: 1,
        }}
      >
        <span style={{ color: accent, fontSize: 13, fontWeight: 600, letterSpacing: '0.18em', textTransform: 'uppercase' }}>{eyebrow}</span>
        <h2 style={{ fontSize: 'clamp(1.8rem, 4.6cqi, 3.4rem)', lineHeight: 1.05, textWrap: 'balance', fontWeight: 700, letterSpacing: '-0.02em', margin: 0 }}>{title}</h2>
        <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '10px 24px', margin: '8px 0 12px', fontSize: 15 }}>
          {specs.map((s) => (
            <div key={s.label} style={{ display: 'contents' }}>
              <dt style={{ opacity: 0.55 }}>{s.label}</dt>
              <dd style={{ margin: 0 }}>{s.value}</dd>
            </div>
          ))}
        </dl>
        {ctaLabel && (
          <a
            href={ctaHref}
            style={{ alignSelf: 'flex-start', padding: '13px 24px', borderRadius: 12, border: `1px solid ${accent}`, color: '#fff', textDecoration: 'none', fontWeight: 600, background: `${accent}22` }}
          >
            {ctaLabel}
          </a>
        )}
      </div>

      <div style={{ order: compact ? 1 : 2, position: 'relative', minHeight: 300, cursor: 'grab' }}>
        {env.webgl && mounted && (
          <Canvas
            aria-label={`${title}: drag to rotate`}
            frameloop={inView ? 'always' : 'never'}
            dpr={[1, env.mobile ? 1.5 : 2]}
            shadows
            camera={{ position: [0, 1.2, 6.2], fov: 35 }}
            gl={{ antialias: true, alpha: true }}
            eventSource={ref as RefObject<HTMLElement>}
            eventPrefix="client"
            style={{ position: 'absolute', inset: 0 }}
          >
            <Suspense fallback={null}>
              <PresentationControls
                global
                snap
                speed={1.4}
                rotation={[0.05, -0.4, 0]}
                polar={[-0.15, 0.25]}
                azimuth={[-Math.PI / 2, Math.PI / 2]}
              >
                <Product url={modelUrl} accent={accent} finish={finish} autoRotate={autoRotate && !env.reducedMotion} />
              </PresentationControls>
              <ContactShadows position={[0, -1.75, 0]} opacity={0.6} scale={8} blur={2.4} far={3} />
              <Studio accent={accent} />
            </Suspense>
          </Canvas>
        )}
      </div>
    </section>
  );
}

export default OrbitShowcase;

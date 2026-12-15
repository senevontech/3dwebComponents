'use client';
/**
 * Crystal Hero: FutureWeb3D (https://futureweb3d.com/items/crystal-hero)
 * Requires: react, three, @react-three/fiber, @react-three/drei
 * Model: place crystal-hero.glb at /public/models/ (the CLI does this for you) or pass `modelUrl`.
 */
import { Suspense, useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Float, Lightformer, useGLTF } from '@react-three/drei';
import * as THREE from 'three';

export interface CrystalHeroProps {
  title?: string;
  subtitle?: string;
  ctaLabel?: string;
  ctaHref?: string;
  /** Crystal and highlight color. */
  accent?: string;
  background?: string;
  /** Animation speed multiplier (0 = still). */
  speed?: number;
  /** URL of crystal-hero.glb. */
  modelUrl?: string;
  /** Image shown while loading and when WebGL is unavailable. */
  poster?: string;
  /** CSS height of the section. */
  height?: CSSProperties['height'];
  className?: string;
  style?: CSSProperties;
}

const DEFAULT_MODEL = '/models/crystal-hero.glb';

type CrystalNodes = { Crystal: THREE.Mesh; Shards: THREE.Mesh };

function Crystal({ url, accent, speed }: { url: string; accent: string; speed: number }) {
  const { nodes } = useGLTF(url) as unknown as { nodes: CrystalNodes };
  const root = useRef<THREE.Group>(null!);
  const crystal = useRef<THREE.Mesh>(null!);
  const shards = useRef<THREE.Mesh>(null!);

  useFrame((state, delta) => {
    const d = Math.min(delta, 0.05);
    crystal.current.rotation.y += d * 0.35 * speed;
    shards.current.rotation.y -= d * 0.18 * speed;
    // Pointer parallax: ease toward the cursor
    root.current.rotation.x = THREE.MathUtils.damp(root.current.rotation.x, -state.pointer.y * 0.2, 3, d);
    root.current.rotation.z = THREE.MathUtils.damp(root.current.rotation.z, -state.pointer.x * 0.12, 3, d);
  });

  return (
    <group ref={root}>
      <Float speed={1.4 * speed} rotationIntensity={0.25 * speed} floatIntensity={0.6 * speed}>
        <mesh ref={crystal} geometry={nodes.Crystal.geometry}>
          <meshPhysicalMaterial
            color={accent}
            metalness={0.25}
            roughness={0.08}
            clearcoat={1}
            clearcoatRoughness={0.05}
            iridescence={1}
            iridescenceIOR={1.4}
            iridescenceThicknessRange={[120, 900]}
            envMapIntensity={1.6}
            flatShading
          />
        </mesh>
      </Float>
      <mesh ref={shards} geometry={nodes.Shards.geometry}>
        <meshStandardMaterial
          color={accent}
          emissive={accent}
          emissiveIntensity={0.35}
          metalness={0.7}
          roughness={0.2}
          flatShading
        />
      </mesh>
    </group>
  );
}

function Lights({ accent }: { accent: string }) {
  // Studio lighting baked into an environment map: no external HDR download.
  return (
    <Environment resolution={256} frames={1}>
      <group rotation={[-Math.PI / 3, 0, 1]}>
        <Lightformer form="circle" intensity={4} rotation-x={Math.PI / 2} position={[0, 5, -9]} scale={2} />
        <Lightformer form="circle" intensity={2} rotation-y={Math.PI / 2} position={[-5, 1, -1]} scale={2} />
        <Lightformer form="ring" color={accent} intensity={6} rotation-y={Math.PI / 2} position={[-6, 2, 3]} scale={8} />
        <Lightformer form="rect" intensity={2} rotation-y={-Math.PI / 2} position={[10, 1, 0]} scale={[50, 2, 1]} />
      </group>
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

function useEnvironmentSupport() {
  const [state, setState] = useState({ webgl: true, reducedMotion: false, mobile: false });
  useEffect(() => {
    let webgl = false;
    try {
      const c = document.createElement('canvas');
      webgl = !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch {
      webgl = false;
    }
    setState({
      webgl,
      reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      mobile: window.matchMedia('(max-width: 768px)').matches,
    });
  }, []);
  return state;
}

export function CrystalHero({
  title = 'Build websites in three dimensions',
  subtitle = 'Drop-in 3D sections for React. One command, zero Blender.',
  ctaLabel = 'Get started',
  ctaHref = '#',
  accent = '#8b5cf6',
  background = '#07060d',
  speed = 1,
  modelUrl = DEFAULT_MODEL,
  poster,
  height = '100svh',
  className,
  style,
}: CrystalHeroProps) {
  const [ref, inView] = useInView<HTMLElement>();
  const [mounted, setMounted] = useState(false);
  const { webgl, reducedMotion, mobile } = useEnvironmentSupport();
  const width = useWidth(ref);
  const compact = width > 0 && width < 720; // layout follows the section's own width
  useEffect(() => {
    if (inView) setMounted(true); // mount once, then keep (pause when off-screen)
  }, [inView]);

  const effectiveSpeed = reducedMotion ? 0 : speed;

  return (
    <section
      ref={ref}
      className={className}
      style={{
        position: 'relative',
        overflow: 'hidden',
        height,
        minHeight: 420,
        containerType: 'inline-size',
        background: `radial-gradient(60% 60% at 70% 45%, ${accent}33 0%, transparent 70%), ${background}`,
        color: '#fff',
        ...style,
      }}
    >
      {poster && (
        <img src={poster} alt="" aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: mounted && webgl ? 0 : 1, transition: 'opacity .6s' }} />
      )}

      {webgl && mounted && (
        <Canvas
          aria-hidden
          frameloop={inView ? 'always' : 'never'}
          dpr={[1, mobile ? 1.5 : 2]}
          camera={{ position: [0, 0, 6], fov: 35 }}
          gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
          style={{ position: 'absolute', inset: 0 }}
        >
          <Suspense fallback={null}>
            <group position={compact ? [0, 1.1, 0] : [1.6, 0, 0]} scale={compact ? 0.75 : 1}>
              <Crystal url={modelUrl} accent={accent} speed={effectiveSpeed} />
            </group>
            <Lights accent={accent} />
          </Suspense>
        </Canvas>
      )}

      <div
        style={{
          position: 'relative',
          zIndex: 1,
          height: '100%',
          maxWidth: 1200,
          margin: '0 auto',
          padding: 'clamp(24px, 6cqi, 72px)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: compact ? 'flex-end' : 'center',
          pointerEvents: 'none',
        }}
      >
        <h1 style={{ fontSize: 'clamp(2.2rem, 6.5cqi, 4.5rem)', lineHeight: 1.02, fontWeight: 700, letterSpacing: '-0.03em', maxWidth: '12ch', margin: 0 }}>
          {title}
        </h1>
        <p style={{ fontSize: 'clamp(1rem, 1.6vw, 1.25rem)', opacity: 0.72, maxWidth: '38ch', margin: '20px 0 32px' }}>{subtitle}</p>
        {ctaLabel && (
          <a
            href={ctaHref}
            style={{
              pointerEvents: 'auto',
              alignSelf: 'flex-start',
              padding: '14px 26px',
              borderRadius: 999,
              background: accent,
              color: '#fff',
              fontWeight: 600,
              textDecoration: 'none',
              boxShadow: `0 10px 40px -10px ${accent}`,
            }}
          >
            {ctaLabel}
          </a>
        )}
      </div>
    </section>
  );
}

export default CrystalHero;

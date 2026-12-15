'use client';
/**
 * Particle Field: FutureWeb3D (https://futureweb3d.com/items/particle-field)
 * Requires: react, three, @react-three/fiber
 * Fully procedural: no model file needed. Put your content inside as children.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

export interface ParticleFieldProps {
  color?: string;
  secondaryColor?: string;
  background?: string;
  /** Particles per side (total = density²). */
  density?: number;
  /** Wave height. */
  amplitude?: number;
  /** Animation speed multiplier (0 = still). */
  speed?: number;
  height?: CSSProperties['height'];
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uAmp;
  uniform vec2  uPointer;
  uniform float uPixelRatio;
  varying float vHeight;
  varying float vGlow;

  void main() {
    vec3 p = position;
    float wave = sin(p.x * 0.9 + uTime) * 0.5 + cos(p.z * 1.2 + uTime * 0.8) * 0.5;
    float d = distance(p.xz, uPointer);
    float ripple = exp(-d * 1.4) * sin(d * 6.0 - uTime * 4.0) * 0.6;
    p.y += (wave + ripple) * uAmp;
    vHeight = p.y;
    vGlow = exp(-d * 0.9);

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = (2.2 + vGlow * 3.0) * uPixelRatio * (8.0 / -mv.z);
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uColor2;
  varying float vHeight;
  varying float vGlow;

  void main() {
    float r = length(gl_PointCoord - 0.5);
    if (r > 0.5) discard;
    float alpha = smoothstep(0.5, 0.0, r);
    vec3 col = mix(uColor2, uColor, clamp(vHeight * 1.2 + 0.5, 0.0, 1.0));
    col += vGlow * 0.35;
    gl_FragColor = vec4(col, alpha * (0.55 + vGlow * 0.45));
  }
`;

function Field({ color, secondaryColor, density, amplitude, speed }: Required<Pick<ParticleFieldProps, 'color' | 'secondaryColor' | 'density' | 'amplitude' | 'speed'>>) {
  const material = useRef<THREE.ShaderMaterial>(null!);
  const pointer = useRef(new THREE.Vector2(0, 0));

  const positions = useMemo(() => {
    const size = 14;
    const arr = new Float32Array(density * density * 3);
    let i = 0;
    for (let x = 0; x < density; x++) {
      for (let z = 0; z < density; z++) {
        arr[i++] = (x / (density - 1) - 0.5) * size;
        arr[i++] = 0;
        arr[i++] = (z / (density - 1) - 0.5) * size;
      }
    }
    return arr;
  }, [density]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uAmp: { value: amplitude },
      uPointer: { value: new THREE.Vector2() },
      uPixelRatio: { value: 1 },
      uColor: { value: new THREE.Color(color) },
      uColor2: { value: new THREE.Color(secondaryColor) },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useFrame((state, delta) => {
    const u = material.current.uniforms;
    u.uTime.value += Math.min(delta, 0.05) * speed;
    u.uAmp.value = amplitude;
    u.uPixelRatio.value = state.gl.getPixelRatio();
    (u.uColor.value as THREE.Color).set(color);
    (u.uColor2.value as THREE.Color).set(secondaryColor);
    // Map the pointer onto the field plane (approximation for this camera angle)
    pointer.current.lerp(new THREE.Vector2(state.pointer.x * 6, -state.pointer.y * 4 + 1), 0.08);
    (u.uPointer.value as THREE.Vector2).copy(pointer.current);
  });

  return (
    <points rotation={[0, 0, 0]}>
      <bufferGeometry key={density}>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <shaderMaterial
        ref={material}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

function useInView<T extends Element>(rootMargin = '100px') {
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

export function ParticleField({
  color = '#22d3ee',
  secondaryColor = '#8b5cf6',
  background = '#05060a',
  density = 160,
  amplitude = 0.45,
  speed = 1,
  height = '100svh',
  className,
  style,
  children,
}: ParticleFieldProps) {
  const [ref, inView] = useInView<HTMLElement>();
  const [env, setEnv] = useState({ webgl: false, reducedMotion: false, mobile: false });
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

  // Fewer particles on phones
  const effectiveDensity = Math.round(env.mobile ? Math.min(density, 110) : density);

  return (
    <section
      ref={ref}
      className={className}
      style={{
        position: 'relative',
        overflow: 'hidden',
        height,
        minHeight: 360,
        background: `radial-gradient(80% 60% at 50% 100%, ${secondaryColor}26, transparent 70%), ${background}`,
        color: '#fff',
        ...style,
      }}
    >
      {env.webgl && (
        <Canvas
          aria-hidden
          frameloop={inView ? 'always' : 'never'}
          dpr={[1, env.mobile ? 1.5 : 2]}
          camera={{ position: [0, 3.2, 7], fov: 45 }}
          gl={{ antialias: false, alpha: true }}
          onCreated={({ camera }) => camera.lookAt(0, 0, 0)}
          // Track the pointer over the whole section, even above children
          eventSource={ref as RefObject<HTMLElement>}
          eventPrefix="client"
          style={{ position: 'absolute', inset: 0 }}
        >
          <Field
            color={color}
            secondaryColor={secondaryColor}
            density={effectiveDensity}
            amplitude={amplitude}
            speed={env.reducedMotion ? 0 : speed}
          />
        </Canvas>
      )}
      {children && <div style={{ position: 'relative', zIndex: 1, height: '100%' }}>{children}</div>}
    </section>
  );
}

export default ParticleField;

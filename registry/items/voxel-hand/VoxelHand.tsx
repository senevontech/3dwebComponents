'use client';
/**
 * Voxel Hand: FutureWeb3D Pro (https://futureweb3d.com/items/voxel-hand)
 * Requires: react, three, @react-three/fiber, @react-three/drei
 * Model: place voxel-hand.glb at /public/models/ (the CLI does this for you) or pass `modelUrl`.
 *
 * A rigged hand built in Blender from ~2,700 small textured cubes. Scrolling scrubs its baked
 * "Gestures" clip (open, fist, point, peace, wave). Before that, the cubes fly in and assemble.
 * The pointer pushes nearby cubes aside.
 *
 * Scroll length: the section is `height` tall (default 400svh) and its stage stays pinned while you
 * scroll through it. If the section is one screen tall or less, it plays while it passes through
 * the viewport instead.
 */
import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer, useGLTF } from '@react-three/drei';
import * as THREE from 'three';

type Finish = 'clay' | 'gloss' | 'metal';

export interface VoxelHandStep {
  label: string;
  /** `{count}` is replaced with the number of cubes in the model. */
  title: string;
  body?: string;
}

export interface VoxelHandProps {
  eyebrow?: string;
  /** Five captions, one per gesture: assemble, fist, point, peace, wave. */
  steps?: VoxelHandStep[];
  /** Main cube color. */
  color?: string;
  /** Color of the accent cubes and the rim light. */
  accent?: string;
  background?: string;
  finish?: Finish;
  /** Cubes fly in and assemble at the start of the scroll. */
  assemble?: boolean;
  /** The pointer pushes cubes aside. */
  interactive?: boolean;
  modelUrl?: string;
  /** CSS height of the section, which is also the scroll length. */
  height?: CSSProperties['height'];
  className?: string;
  style?: CSSProperties;
}

const DEFAULT_MODEL = '/models/voxel-hand.glb';

const DEFAULT_STEPS: VoxelHandStep[] = [
  { label: 'Assemble', title: 'Built from {count} tiny cubes', body: 'One textured mesh, rigged and animated in Blender. Keep scrolling.' },
  { label: 'Grip', title: 'Every joint is rigged', body: 'Seventeen bones drive the wrist, palm, fingers and thumb.' },
  { label: 'Point', title: 'Scroll drives the timeline', body: 'The baked clip plays forward and backward with the page.' },
  { label: 'Peace', title: 'Touch it', body: 'Move your cursor over the hand and the cubes get out of the way.' },
  { label: 'Wave', title: 'Say hello', body: 'Drop it into any page as a scroll story.' },
];

/** Clip time (s) at which each step starts. Matches the keyframes in source/voxel_hand.py. */
const STEP_AT = [0, 1.6, 4.3, 6.4, 8.4];
/** Scroll progress where the clip starts and where the cubes finish assembling. */
const CLIP_START = 0.12;
const ASSEMBLE_END = 0.15;

const FINISHES: Record<Finish, { roughness: number; metalness: number; clearcoat: number; env: number }> = {
  clay: { roughness: 0.62, metalness: 0, clearcoat: 0, env: 0.9 },
  gloss: { roughness: 0.28, metalness: 0, clearcoat: 0.7, env: 1.1 },
  metal: { roughness: 0.3, metalness: 0.85, clearcoat: 0, env: 1.6 },
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// --- Per-cube attributes -------------------------------------------------------------------
// Cubes are found at load time: vertices joined by a triangle, or sharing a position (flat-shaded
// faces have their own vertices), belong to the same cube. Cubes never touch, so this is exact,
// and it survives any vertex reordering done by mesh optimizers.

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function prepareCubes(geometry: THREE.BufferGeometry): number {
  if (geometry.userData.fw3dCubes) return geometry.userData.fw3dCubes as number;
  const pos = geometry.attributes.position;
  const n = pos.count;
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (i: number) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const unite = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };
  const corner = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
    const j = corner.get(key);
    if (j === undefined) corner.set(key, i);
    else unite(i, j);
  }
  const index = geometry.index;
  const triCount = index ? index.count : n;
  for (let i = 0; i < triCount; i += 3) {
    const a = index ? index.getX(i) : i;
    unite(a, index ? index.getX(i + 1) : i + 1);
    unite(a, index ? index.getX(i + 2) : i + 2);
  }

  const cubeOf = new Int32Array(n);
  const ids = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    let id = ids.get(r);
    if (id === undefined) ids.set(r, (id = ids.size));
    cubeOf[i] = id;
  }
  const count = ids.size;
  const sum = new Float64Array(count * 4);
  for (let i = 0; i < n; i++) {
    const c = cubeOf[i] * 4;
    sum[c] += pos.getX(i);
    sum[c + 1] += pos.getY(i);
    sum[c + 2] += pos.getZ(i);
    sum[c + 3] += 1;
  }
  geometry.computeBoundingBox();
  const mid = geometry.boundingBox!.getCenter(new THREE.Vector3());

  // Accent cubes and shading come from the model's vertex colors when present.
  const col = geometry.attributes.color as THREE.BufferAttribute | undefined;
  const firstVertex = new Int32Array(count).fill(-1);
  for (let i = 0; i < n; i++) if (firstVertex[cubeOf[i]] < 0) firstVertex[cubeOf[i]] = i;

  const cubeData = new Float32Array(count * 9); // center xyz, rand xyzw, tone xy
  const v = new THREE.Vector3();
  const out = new THREE.Vector3();
  for (let c = 0; c < count; c++) {
    const k = sum[c * 4 + 3];
    const cx = sum[c * 4] / k;
    const cy = sum[c * 4 + 1] / k;
    const cz = sum[c * 4 + 2] / k;
    const rand = mulberry32(Math.round(cx * 7919) * 73856093 ^ Math.round(cy * 7919) * 19349663 ^ Math.round(cz * 7919) * 83492791);
    // Fly-in offset: a random direction, biased outward from the hand.
    const th = rand() * Math.PI * 2;
    const u = rand() * 2 - 1;
    const s = Math.sqrt(1 - u * u);
    out.set(cx - mid.x, cy - mid.y, cz - mid.z).normalize();
    v.set(Math.cos(th) * s, u, Math.sin(th) * s).multiplyScalar(0.8).addScaledVector(out, 1).normalize();
    v.multiplyScalar(0.55 + rand() * 0.9);

    let shade = 0.82 + rand() * 0.18;
    let accent = rand() < 0.05 ? 1 : 0;
    if (col) {
      const i = firstVertex[c];
      const r = col.getX(i);
      const b = col.getZ(i);
      accent = r - b > 0.35 ? 1 : 0;
      shade = THREE.MathUtils.clamp(accent ? r / 0.98 : r / 0.86, 0.6, 1.1);
    }
    cubeData.set([cx, cy, cz, v.x, v.y, v.z, rand(), shade, accent], c * 9);
  }

  const center = new Float32Array(n * 3);
  const rnd = new Float32Array(n * 4);
  const tone = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const d = cubeOf[i] * 9;
    center.set(cubeData.subarray(d, d + 3), i * 3);
    rnd.set(cubeData.subarray(d + 3, d + 7), i * 4);
    tone.set(cubeData.subarray(d + 7, d + 9), i * 2);
  }
  geometry.setAttribute('aCenter', new THREE.BufferAttribute(center, 3));
  geometry.setAttribute('aRand', new THREE.BufferAttribute(rnd, 4));
  geometry.setAttribute('aTone', new THREE.BufferAttribute(tone, 2));
  geometry.userData.fw3dCubes = count;
  return count;
}

// --- Material ------------------------------------------------------------------------------

type Uniforms = {
  uExplode: { value: number };
  uSpread: { value: number };
  uPointer: { value: THREE.Vector3 };
  uToCam: { value: THREE.Vector3 };
  uPush: { value: number };
  uRadius: { value: number };
  uColor: { value: THREE.Color };
  uAccent: { value: THREE.Color };
  uGlow: { value: number };
};

const VERTEX_HEAD = /* glsl */ `
uniform float uExplode;
uniform float uSpread;
uniform vec3 uPointer;
uniform vec3 uToCam;
uniform float uPush;
uniform float uRadius;
attribute vec3 aCenter;
attribute vec4 aRand;
attribute vec2 aTone;
varying vec2 vTone;
mat3 fw3dRot(vec3 a, float t) {
  a = normalize(a);
  float s = sin(t), c = cos(t), oc = 1.0 - c;
  return mat3(
    oc * a.x * a.x + c,       oc * a.x * a.y + a.z * s, oc * a.z * a.x - a.y * s,
    oc * a.x * a.y - a.z * s, oc * a.y * a.y + c,       oc * a.y * a.z + a.x * s,
    oc * a.z * a.x + a.y * s, oc * a.y * a.z - a.x * s, oc * a.z * a.z + c
  );
}
`;

function makeMaterial(source: THREE.MeshStandardMaterial, uniforms: Uniforms) {
  const m = new THREE.MeshPhysicalMaterial({
    map: source.map ?? null,
    normalMap: source.normalMap ?? null,
    normalScale: source.normalScale?.clone(),
  });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_HEAD}`)
      .replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `#include <beginnormal_vertex>
        // Each cube assembles at its own moment and tumbles on the way in.
        float fw3dK = clamp((uExplode - aRand.w * 0.45) / 0.55, 0.0, 1.0);
        fw3dK = fw3dK * fw3dK * (3.0 - 2.0 * fw3dK);
        mat3 fw3dR = fw3dRot(aRand.xyz + vec3(0.0, 0.0, 0.001), fw3dK * (2.5 + 5.0 * aRand.w));
        objectNormal = fw3dR * objectNormal;
        vTone = aTone;`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        transformed = aCenter + fw3dR * (transformed - aCenter);`,
      )
      .replace(
        '#include <skinning_vertex>',
        /* glsl */ `#include <skinning_vertex>
        // Posed cube center: every cube follows exactly one bone.
        vec3 fw3dC = aCenter;
        #ifdef USE_SKINNING
          vec4 fw3dB = bindMatrix * vec4(aCenter, 1.0);
          vec4 fw3dS = boneMatX * fw3dB * skinWeight.x + boneMatY * fw3dB * skinWeight.y
                     + boneMatZ * fw3dB * skinWeight.z + boneMatW * fw3dB * skinWeight.w;
          fw3dC = (bindMatrixInverse * fw3dS).xyz;
        #endif
        vec3 fw3dD = fw3dC - uPointer;
        float fw3dF = 1.0 - smoothstep(0.0, uRadius, length(fw3dD));
        fw3dF = uPush * fw3dF * fw3dF;
        vec3 fw3dOff = normalize(fw3dD + uToCam * 0.001) * fw3dF * uRadius * 0.45 + uToCam * fw3dF * uRadius * 0.3;
        fw3dOff += (aRand.xyz + vec3(0.0, 0.3 * aRand.w, 0.0)) * uSpread * fw3dK;
        transformed += fw3dOff;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 uColor;\nuniform vec3 uAccent;\nuniform float uGlow;\nvarying vec2 vTone;`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>\ndiffuseColor.rgb *= mix(uColor, uAccent, vTone.y) * vTone.x;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\ntotalEmissiveRadiance += uAccent * vTone.y * uGlow;`,
      );
  };
  m.customProgramCacheKey = () => 'fw3d-voxel-hand';
  return m;
}

// --- Scene ---------------------------------------------------------------------------------

interface HandProps {
  url: string;
  color: string;
  accent: string;
  finish: Finish;
  assemble: boolean;
  interactive: boolean;
  reducedMotion: boolean;
  track: RefObject<HTMLElement | null>;
  hover: RefObject<boolean>;
  rail: RefObject<HTMLDivElement | null>;
  onStep: (i: number) => void;
  onCount: (n: number) => void;
}

function scrollProgress(el: HTMLElement) {
  const rect = el.getBoundingClientRect();
  const vh = window.innerHeight || 1;
  const travel = rect.height - vh;
  // Pinned: progress through the scroll track. Otherwise: progress while passing through the viewport.
  if (travel > 8) return clamp01(-rect.top / travel);
  return clamp01((vh * 0.85 - rect.top) / (vh * 0.7 + rect.height));
}

const tmpBox = new THREE.Box3();
const tmpVec = new THREE.Vector3();
const tmpPlane = new THREE.Plane();
const tmpRay = new THREE.Raycaster();
const tmpInv = new THREE.Matrix4();
const tmpDir = new THREE.Vector3();

function Hand({ url, color, accent, finish, assemble, interactive, reducedMotion, track, hover, rail, onStep, onCount }: HandProps) {
  const { scene, animations } = useGLTF(url);
  const root = useRef<THREE.Group>(null!);
  const progress = useRef(-1);
  const step = useRef(-1);
  const push = useRef(0);
  const pointerLocal = useRef(new THREE.Vector3(0, 0, 100));

  const uniforms = useMemo<Uniforms>(
    () => ({
      uExplode: { value: assemble && !reducedMotion ? 1 : 0 },
      uSpread: { value: 2.4 },
      uPointer: { value: new THREE.Vector3(0, 0, 100) },
      uToCam: { value: new THREE.Vector3(0, 0, 1) },
      uPush: { value: 0 },
      uRadius: { value: 0.45 },
      uColor: { value: new THREE.Color() },
      uAccent: { value: new THREE.Color() },
      uGlow: { value: 0.35 },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const { mesh, count, fit } = useMemo(() => {
    let found: THREE.SkinnedMesh | undefined;
    scene.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh && !found) found = o as THREE.SkinnedMesh;
    });
    if (!found) throw new Error('voxel-hand: the model has no skinned mesh');
    found.frustumCulled = false; // cubes fly well outside the rest-pose bounds
    const n = prepareCubes(found.geometry);
    scene.updateMatrixWorld(true);
    tmpBox.setFromObject(scene);
    const size = tmpBox.getSize(new THREE.Vector3());
    const center = tmpBox.getCenter(new THREE.Vector3());
    return { mesh: found, count: n, fit: { size, center } };
  }, [scene]);

  const material = useMemo(() => makeMaterial(mesh.material as THREE.MeshStandardMaterial, uniforms), [mesh, uniforms]);
  useEffect(() => {
    const original = mesh.material;
    mesh.material = material;
    return () => {
      mesh.material = original;
      material.dispose();
    };
  }, [mesh, material]);

  useEffect(() => {
    const f = FINISHES[finish];
    material.roughness = f.roughness;
    material.metalness = f.metalness;
    material.clearcoat = f.clearcoat;
    material.clearcoatRoughness = 0.25;
    material.envMapIntensity = f.env;
    material.needsUpdate = true;
  }, [material, finish]);
  useEffect(() => {
    uniforms.uColor.value.set(color);
    uniforms.uAccent.value.set(accent);
  }, [uniforms, color, accent]);
  useEffect(() => onCount(count), [count, onCount]);

  const { mixer, action, duration } = useMemo(() => {
    const clip = animations.find((a) => a.name === 'Gestures') ?? animations[0];
    const m = new THREE.AnimationMixer(scene);
    const a = clip ? m.clipAction(clip) : null;
    if (a) {
      a.setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = true;
      a.play();
    }
    return { mixer: m, action: a, duration: clip?.duration ?? 0 };
  }, [scene, animations]);
  useEffect(
    () => () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(scene);
    },
    [mixer, scene],
  );

  useFrame((state, delta) => {
    const d = Math.min(delta, 0.05);
    const el = track.current;
    const target = el ? scrollProgress(el) : 0;
    progress.current = progress.current < 0 ? target : THREE.MathUtils.damp(progress.current, target, reducedMotion ? 20 : 5, d);
    const p = progress.current;

    // Timeline
    const t = clamp01((p - CLIP_START) / (1 - CLIP_START - 0.02)) * duration;
    if (action) {
      action.time = Math.min(t, duration - 1e-4);
      mixer.update(0);
    }
    let s = 0;
    while (s + 1 < STEP_AT.length && t >= STEP_AT[s + 1]) s++;
    if (s !== step.current) {
      step.current = s;
      onStep(s);
    }
    if (rail.current) rail.current.style.transform = `scaleY(${p.toFixed(4)})`;
    uniforms.uExplode.value = assemble && !reducedMotion ? 1 - smoothstep(0.01, ASSEMBLE_END, p) : 0;

    // Layout: hand on the right on wide stages, centered above the text on narrow ones.
    const { width, height } = state.viewport;
    const narrow = width / height < 1;
    const scale = Math.min((height * (narrow ? 0.55 : 0.78)) / fit.size.y, (width * (narrow ? 0.8 : 0.48)) / fit.size.x);
    const g = root.current;
    g.scale.setScalar(scale);
    const float = reducedMotion ? 0 : Math.sin(state.clock.elapsedTime * 0.9) * 0.04;
    g.position.set(narrow ? 0 : width * 0.17, (narrow ? height * 0.14 : -height * 0.02) + float, 0);
    const pointerOn = hover.current ? 1 : 0;
    g.rotation.y = THREE.MathUtils.damp(g.rotation.y, -0.45 + p * 0.75 + state.pointer.x * 0.3 * pointerOn, 3, d);
    g.rotation.x = THREE.MathUtils.damp(g.rotation.x, -state.pointer.y * 0.15 * pointerOn, 3, d);

    // Pointer push: intersect the pointer ray with a plane through the hand, facing the camera.
    push.current = THREE.MathUtils.damp(push.current, interactive && hover.current ? 1 : 0, 4, d);
    uniforms.uPush.value = push.current;
    if (push.current > 0.001) {
      g.getWorldPosition(tmpVec);
      state.camera.getWorldDirection(tmpDir);
      tmpPlane.setFromNormalAndCoplanarPoint(tmpDir.negate(), tmpVec);
      tmpRay.setFromCamera(state.pointer, state.camera);
      if (tmpRay.ray.intersectPlane(tmpPlane, tmpVec)) {
        tmpInv.copy(mesh.matrixWorld).invert();
        const local = tmpVec.applyMatrix4(tmpInv);
        pointerLocal.current.lerp(local, 1 - Math.exp(-d * 14));
        uniforms.uPointer.value.copy(pointerLocal.current);
      }
      tmpDir.copy(state.camera.position).applyMatrix4(tmpInv).sub(uniforms.uPointer.value).normalize();
      uniforms.uToCam.value.copy(tmpDir);
    }
    // World-space distances, converted to the mesh's own units.
    mesh.getWorldScale(tmpDir);
    const unit = 1 / Math.max(tmpDir.x, 1e-6);
    uniforms.uRadius.value = 0.55 * unit;
    uniforms.uSpread.value = 2.2 * unit;
  });

  return (
    <group ref={root}>
      <primitive object={scene} position={[-fit.center.x, -fit.center.y, -fit.center.z]} />
    </group>
  );
}

function Studio({ accent }: { accent: string }) {
  return (
    <Environment resolution={256} frames={1}>
      <Lightformer form="rect" intensity={3} position={[0, 4, 5]} scale={[10, 4, 1]} />
      <Lightformer form="rect" intensity={1.6} position={[-6, 1, 2]} rotation-y={Math.PI / 2} scale={[6, 6, 1]} />
      <Lightformer form="rect" intensity={1.4} color={accent} position={[6, 0, -2]} rotation-y={-Math.PI / 2} scale={[4, 8, 1]} />
      <Lightformer form="circle" intensity={2} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={3} />
    </Environment>
  );
}

// --- Section -------------------------------------------------------------------------------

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

export function VoxelHand({
  eyebrow = 'Scroll story',
  steps = DEFAULT_STEPS,
  color = '#f3efe7',
  accent = '#fcba03',
  background = '#0b0b0f',
  finish = 'clay',
  assemble = true,
  interactive = true,
  modelUrl = DEFAULT_MODEL,
  height = '400svh',
  className,
  style,
}: VoxelHandProps) {
  const [track, inView] = useInView<HTMLElement>();
  const stage = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const hover = useRef(false);
  const [mounted, setMounted] = useState(false);
  const [step, setStep] = useState(0);
  const [count, setCount] = useState<number | null>(null);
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
  const width = useWidth(stage);
  const compact = width > 0 && width < 720;
  const fill = (s: string) => s.replace('{count}', count ? count.toLocaleString('en') : 'thousands of');

  return (
    <section
      ref={track}
      className={className}
      style={{ position: 'relative', height, minHeight: 480, background, color: '#fff', overflow: 'clip', ...style }}
    >
      <div
        ref={stage}
        onPointerEnter={() => (hover.current = true)}
        onPointerLeave={() => (hover.current = false)}
        style={{
          position: 'sticky',
          top: 0,
          height: 'min(100svh, 100%)',
          overflow: 'hidden',
          containerType: 'inline-size',
          background: `radial-gradient(45% 55% at ${compact ? '50% 35%' : '66% 50%'}, ${accent}1f, transparent 70%)`,
        }}
      >
        {env.webgl && mounted && (
          <Canvas
            aria-label="A hand made of small cubes that changes gesture as you scroll"
            frameloop={inView ? 'always' : 'never'}
            dpr={[1, env.mobile ? 1.5 : 2]}
            // Slightly above the hand: a camera at eye level would look straight down the gaps between rows of cubes.
            camera={{ position: [0, 1.1, 6.2], fov: 32 }}
            onCreated={({ camera }) => camera.lookAt(0, 0.05, 0)}
            gl={{ antialias: true, alpha: true }}
            eventSource={stage as RefObject<HTMLElement>}
            eventPrefix="client"
            style={{ position: 'absolute', inset: 0 }}
          >
            <Suspense fallback={null}>
              <ambientLight intensity={0.4} />
              <directionalLight position={[3, 5, 4]} intensity={1.8} />
              <directionalLight position={[-4, -1, -3]} intensity={0.8} color={accent} />
              <Hand
                url={modelUrl}
                color={color}
                accent={accent}
                finish={finish}
                assemble={assemble}
                interactive={interactive}
                reducedMotion={env.reducedMotion}
                track={track}
                hover={hover}
                rail={rail}
                onStep={setStep}
                onCount={setCount}
              />
              <Studio accent={accent} />
            </Suspense>
          </Canvas>
        )}

        {/* Captions: real HTML, one visible at a time */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: compact ? 0 : '46%',
            bottom: compact ? 0 : undefined,
            top: compact ? undefined : 0,
            height: compact ? '42%' : '100%',
            padding: 'clamp(20px, 5cqi, 64px)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: compact ? 'flex-end' : 'center',
            pointerEvents: 'none',
            background: compact ? `linear-gradient(to top, ${background} 35%, transparent)` : undefined,
          }}
        >
          <span style={{ color: accent, fontSize: 13, fontWeight: 600, letterSpacing: '0.18em', textTransform: 'uppercase', marginBottom: 14 }}>
            {eyebrow}
          </span>
          <div style={{ display: 'grid' }}>
            {steps.map((s, i) => (
              <div
                key={i}
                aria-hidden={i !== step}
                style={{
                  gridArea: '1 / 1',
                  opacity: i === step ? 1 : 0,
                  transform: `translateY(${i === step ? 0 : i < step ? -14 : 14}px)`,
                  transition: env.reducedMotion ? 'none' : 'opacity 400ms ease, transform 500ms cubic-bezier(.2,.7,.2,1)',
                }}
              >
                <span style={{ display: 'block', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 13, opacity: 0.6, marginBottom: 10 }}>
                  {String(i + 1).padStart(2, '0')} / {s.label}
                </span>
                <h2 style={{ fontSize: 'clamp(1.7rem, 4.4cqi, 3.4rem)', lineHeight: 1.05, textWrap: 'balance', fontWeight: 700, letterSpacing: '-0.02em', margin: 0 }}>
                  {fill(s.title)}
                </h2>
                {s.body && <p style={{ margin: '14px 0 0', maxWidth: '38ch', fontSize: 16, lineHeight: 1.55, opacity: 0.7 }}>{fill(s.body)}</p>}
              </div>
            ))}
          </div>
        </div>

        {/* Progress rail */}
        <div
          aria-hidden
          style={{
            position: 'absolute',
            right: compact ? 14 : 'clamp(16px, 3cqi, 40px)',
            top: '50%',
            transform: 'translateY(-50%)',
            display: 'flex',
            gap: 14,
            alignItems: 'stretch',
            pointerEvents: 'none',
          }}
        >
          {!compact && (
            <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', textAlign: 'right', fontSize: 12, gap: 18 }}>
              {steps.map((s, i) => (
                <li key={i} style={{ opacity: i === step ? 1 : 0.35, color: i === step ? accent : '#fff', transition: 'opacity 300ms, color 300ms' }}>
                  {s.label}
                </li>
              ))}
            </ol>
          )}
          <div style={{ position: 'relative', width: 2, minHeight: compact ? 120 : undefined, background: 'rgba(255,255,255,0.14)' }}>
            <div ref={rail} style={{ position: 'absolute', inset: 0, background: accent, transformOrigin: 'top', transform: 'scaleY(0)' }} />
          </div>
        </div>

        {step === 0 && !compact && (
          <span
            aria-hidden
            style={{ position: 'absolute', left: '50%', bottom: 18, transform: 'translateX(-50%)', fontSize: 12, letterSpacing: '0.2em', textTransform: 'uppercase', opacity: 0.5, pointerEvents: 'none' }}
          >
            Scroll ↓
          </span>
        )}
      </div>
    </section>
  );
}

export default VoxelHand;

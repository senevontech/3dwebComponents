/**
 * Generates placeholder SOURCE models for the sample items, so the pipeline can run end to end
 * before the 3D artists deliver real Blender exports. Real items replace these files.
 *
 *   pnpm registry:fixtures
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { Document, type Buffer as GBuffer, type Scene } from '@gltf-transform/core';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ITEMS_DIR } from './paths.ts';
import { compressSource, io } from './gltf.ts';

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function addMesh(
  doc: Document,
  buffer: GBuffer,
  scene: Scene,
  name: string,
  geo: THREE.BufferGeometry,
  color: [number, number, number, number],
  metallic: number,
  roughness: number,
  translation: [number, number, number] = [0, 0, 0],
) {
  const attr = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, type: 'VEC2' | 'VEC3') =>
    doc.createAccessor().setType(type).setArray(new Float32Array(a.array as ArrayLike<number>)).setBuffer(buffer);

  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', attr(geo.attributes.position, 'VEC3'))
    .setAttribute('NORMAL', attr(geo.attributes.normal, 'VEC3'));
  if (geo.attributes.uv) prim.setAttribute('TEXCOORD_0', attr(geo.attributes.uv, 'VEC2'));
  if (geo.index) {
    prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(geo.index.array)).setBuffer(buffer));
  }
  prim.setMaterial(doc.createMaterial(name).setBaseColorFactor(color).setMetallicFactor(metallic).setRoughnessFactor(roughness));
  const node = doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)).setTranslation(translation);
  scene.addChild(node);
}

async function write(doc: Document, slug: string) {
  const dir = path.join(ITEMS_DIR, slug, 'source');
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${slug}.glb`);
  await io.write(file, await compressSource(doc));
  console.log('wrote', path.relative(process.cwd(), file));
}

async function crystalHero() {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene('Scene');

  // Faceted crystal: a low-segment lathe, flat-shaded
  const profile = [
    [0, -1.3],
    [0.42, -0.72],
    [0.56, 0.3],
    [0.4, 0.95],
    [0, 1.45],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const crystal = new THREE.LatheGeometry(profile, 7).toNonIndexed();
  crystal.computeVertexNormals();
  addMesh(doc, buffer, scene, 'Crystal', crystal, [0.55, 0.36, 0.96, 1], 0.2, 0.1);

  // Ring of small shards
  const rand = mulberry32(7);
  const shards: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + rand() * 0.3;
    const r = 1.35 + rand() * 0.45;
    const g = new THREE.OctahedronGeometry(0.07 + rand() * 0.11, 0);
    g.scale(1, 1.6 + rand(), 1);
    g.rotateX(rand() * Math.PI);
    g.rotateZ(rand() * Math.PI);
    g.translate(Math.cos(a) * r, (rand() - 0.5) * 1.6, Math.sin(a) * r);
    shards.push(g);
  }
  addMesh(doc, buffer, scene, 'Shards', mergeGeometries(shards)!, [0.55, 0.36, 0.96, 1], 0.7, 0.2);
  await write(doc, 'crystal-hero');
}

async function orbitShowcase() {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene('Scene');
  const knot = new THREE.TorusKnotGeometry(0.62, 0.2, 400, 48, 2, 3);
  addMesh(doc, buffer, scene, 'Sculpture', knot, [0.9, 0.9, 0.93, 1], 1, 0.12, [0, 0.15, 0]);
  const pedestal = new THREE.CylinderGeometry(1.1, 1.25, 0.36, 96, 1);
  addMesh(doc, buffer, scene, 'Pedestal', pedestal, [0.07, 0.07, 0.09, 1], 0.6, 0.35, [0, -1.38, 0]);
  await write(doc, 'orbit-showcase');
}

await crystalHero();
await orbitShowcase();

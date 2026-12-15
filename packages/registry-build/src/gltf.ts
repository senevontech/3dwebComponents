/**
 * Shared glTF I/O for the registry scripts, with Meshopt encode/decode ready.
 *
 * Source models (registry/items/<slug>/source/<slug>.glb) are committed with lossless Meshopt
 * compression (EXT_meshopt_compression, no quantization): every float is kept exactly, at roughly
 * a fifth of the raw size. That keeps the repo small at 100+ items while the Pro source download
 * stays full precision. The build re-optimizes them (quantization, WebP) for delivery.
 */
import { NodeIO, type Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);

export const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

export const MESHOPT = EXTMeshoptCompression.EXTENSION_NAME;

/** True if the document already uses Meshopt compression. */
export const isCompressed = (doc: Document) => doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === MESHOPT);

/** Lossless Meshopt compression for a source model: reorders vertices for better compression, never quantizes. */
export async function compressSource(doc: Document) {
  await doc.transform(reorder({ encoder: MeshoptEncoder }));
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  return doc;
}

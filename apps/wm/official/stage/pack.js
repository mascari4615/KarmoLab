// Models are stored gzipped, because hosts do not compress .glb on the way.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'; import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
export async function model(url) {
  const answer = await fetch(url); if (!answer.ok) throw new Error(`${url}: ${answer.status}`); let bytes = await answer.arrayBuffer(); const head = new Uint8Array(bytes, 0, 2);
  if (head[0] === 0x1f && head[1] === 0x8b) bytes = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, '');
}

/**
 * Real geometric face descriptor derived from MediaPipe Face Landmarker's
 * 468+ point face mesh.
 *
 * The descriptor is a 40-dimensional z-scored vector of scale-normalised
 * distances between stable craniofacial landmarks. It is computed identically
 * at enrollment and verification time, serialized as base64 JSON of a
 * Float32Array, and compared server-side with cosine similarity.
 */

export const FACE_DESCRIPTOR_DIM = 40;

export interface FaceLandmarkPoint {
  x: number;
  y: number;
  z?: number;
}

/**
 * 40 landmark pairs covering eyes, brows, nose, mouth, cheeks, forehead and
 * jaw geometry. Indices are canonical MediaPipe Face Mesh landmark ids.
 */
const FACE_PAIRS: ReadonlyArray<readonly [number, number]> = [
  [33, 133], // right eye width
  [362, 263], // left eye width
  [133, 362], // intercanthal distance
  [33, 70], // right outer eye -> brow
  [133, 105], // right inner eye -> brow
  [362, 334], // left inner eye -> brow
  [263, 300], // left outer eye -> brow
  [168, 1], // nasion -> nose tip
  [1, 4], // nose tip -> bridge
  [4, 10], // bridge -> forehead top
  [1, 152], // nose tip -> chin
  [168, 152], // nasion -> chin
  [10, 152], // forehead -> chin (face height)
  [1, 129], // nose tip -> right nostril
  [1, 358], // nose tip -> left nostril
  [129, 358], // nose width
  [61, 291], // mouth width
  [13, 14], // inner lip gap
  [0, 17], // outer lip height
  [78, 308], // inner mouth width
  [61, 234], // right mouth corner -> cheek edge
  [291, 454], // left mouth corner -> cheek edge
  [234, 454], // face width
  [10, 168], // forehead -> nasion
  [10, 1], // forehead -> nose tip
  [234, 152], // right cheek edge -> chin
  [454, 152], // left cheek edge -> chin
  [127, 356], // temple width
  [132, 361], // brow ridge width
  [172, 397], // forehead mid width
  [136, 365], // upper forehead width
  [50, 280], // cheek width
  [205, 425], // inner cheek width
  [117, 346], // outer brow/cheek width
  [13, 61], // upper lip right half
  [14, 61], // lower lip right half
  [13, 291], // upper lip left half
  [14, 291], // lower lip left half
  [33, 362], // right outer eye -> left inner eye
  [263, 133], // left outer eye -> right inner eye
];

const MAX_LANDMARK_INDEX = 467;

function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function computeFaceDescriptor(
  landmarks: readonly FaceLandmarkPoint[] | null | undefined,
  aspect = 4 / 3
): Float32Array | null {
  if (!landmarks || landmarks.length <= MAX_LANDMARK_INDEX) return null;
  const safeAspect = Number.isFinite(aspect) && aspect > 0.2 ? aspect : 4 / 3;

  const point = (index: number) => {
    const p = landmarks[index];
    return { x: p.x * safeAspect, y: p.y };
  };

  // Inter-ocular outer distance normalises for camera distance / face scale.
  const interocular = dist(point(33), point(263));
  if (!(interocular > 1e-5)) return null;

  const features = new Array<number>(FACE_PAIRS.length);
  for (let i = 0; i < FACE_PAIRS.length; i++) {
    const [a, b] = FACE_PAIRS[i];
    features[i] = dist(point(a), point(b)) / interocular;
  }

  // Z-score so cosine similarity compares relative facial proportions rather
  // than the overall magnitude of positive distances.
  let mean = 0;
  for (const v of features) mean += v;
  mean /= features.length;
  let variance = 0;
  for (const v of features) variance += (v - mean) * (v - mean);
  const std = Math.sqrt(variance / features.length);
  if (!(std > 1e-6)) return null;

  const out = new Float32Array(features.length);
  for (let i = 0; i < features.length; i++) {
    out[i] = (features[i] - mean) / std;
  }
  return out;
}

/** Base64-encoded JSON array of rounded floats, as expected by /api/auth-gate. */
export function encodeFaceSignature(descriptor: Float32Array): string {
  const rounded = Array.from(descriptor, (v) => Number(v.toFixed(5)));
  const json = JSON.stringify(rounded);
  if (typeof btoa === 'function') return btoa(json);
  // Node fallback (tests / non-browser environments).
  const g = globalThis as unknown as { Buffer?: { from: (s: string, enc: string) => { toString: (enc: string) => string } } };
  if (g.Buffer) return g.Buffer.from(json, 'utf8').toString('base64');
  throw new Error('Base64 encoder unavailable.');
}

export function decodeFaceSignature(signatureBase64: string): Float32Array | null {
  try {
    const json =
      typeof atob === 'function'
        ? atob(signatureBase64)
        : (globalThis as unknown as { Buffer: { from: (s: string, enc: string) => { toString: (enc: string) => string } } }).Buffer.from(
            signatureBase64,
            'base64'
          ).toString('utf8');
    const parsed = JSON.parse(json) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    return Float32Array.from(parsed.map((n) => Number(n)));
  } catch {
    return null;
  }
}

/** Cosine similarity helper used in tests and diagnostics. */
export function faceDescriptorSimilarity(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

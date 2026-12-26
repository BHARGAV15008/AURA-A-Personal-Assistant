import { describe, expect, it } from 'vitest';
import {
  FACE_DESCRIPTOR_DIM,
  computeFaceDescriptor,
  decodeFaceSignature,
  encodeFaceSignature,
  faceDescriptorSimilarity,
  type FaceLandmarkPoint,
} from '@/lib/face-descriptor';

function makeLandmarks(): FaceLandmarkPoint[] {
  const points: FaceLandmarkPoint[] = [];
  for (let i = 0; i < 468; i++) {
    points.push({
      x: 0.2 + ((i * 37) % 100) / 250,
      y: 0.1 + ((i * 53) % 100) / 250,
      z: ((i * 17) % 100) / 1000,
    });
  }
  return points;
}

describe('real face landmark descriptor', () => {
  it('produces a deterministic 40-D unit-scale descriptor', () => {
    const a = computeFaceDescriptor(makeLandmarks(), 4 / 3);
    const b = computeFaceDescriptor(makeLandmarks(), 4 / 3);
    expect(a).toBeTruthy();
    expect(a!.length).toBe(FACE_DESCRIPTOR_DIM);
    expect(faceDescriptorSimilarity(a!, b!)).toBeCloseTo(1, 5);
    const mean = Array.from(a!).reduce((s, v) => s + v, 0) / FACE_DESCRIPTOR_DIM;
    expect(Math.abs(mean)).toBeLessThan(1e-5);
  });

  it('is invariant to face distance, roll-free scaling and horizontal mirroring', () => {
    const base = computeFaceDescriptor(makeLandmarks(), 4 / 3)!;
    const scaled = computeFaceDescriptor(
      makeLandmarks().map((p) => ({ x: p.x * 1.15, y: p.y * 1.15, z: p.z })),
      4 / 3
    )!;
    const mirrored = computeFaceDescriptor(
      makeLandmarks().map((p) => ({ x: 1 - p.x, y: p.y, z: p.z })),
      4 / 3
    )!;
    expect(faceDescriptorSimilarity(base, scaled)).toBeGreaterThan(0.9999);
    expect(faceDescriptorSimilarity(base, mirrored)).toBeGreaterThan(0.9999);
  });

  it('round-trips base64 JSON signatures and separates different geometry', () => {
    const base = computeFaceDescriptor(makeLandmarks(), 4 / 3)!;
    const other = computeFaceDescriptor(
      makeLandmarks().map((p, i) => ({
        x: p.x + Math.sin(i * 0.7) * 0.04,
        y: p.y + Math.cos(i * 0.3) * 0.04,
        z: p.z,
      })),
      4 / 3
    )!;
    const encoded = encodeFaceSignature(base);
    const decoded = decodeFaceSignature(encoded);
    expect(decoded).toBeTruthy();
    expect(decoded!.length).toBe(FACE_DESCRIPTOR_DIM);
    expect(faceDescriptorSimilarity(base, decoded!)).toBeCloseTo(1, 4);
    expect(faceDescriptorSimilarity(base, other)).toBeLessThan(0.98);
  });

  it('rejects missing or degenerate landmarks', () => {
    expect(computeFaceDescriptor([], 4 / 3)).toBeNull();
    const degenerate = Array.from({ length: 468 }, () => ({ x: 0.5, y: 0.5 }));
    expect(computeFaceDescriptor(degenerate, 4 / 3)).toBeNull();
  });
});

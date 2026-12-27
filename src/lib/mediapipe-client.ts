'use client';

import type { FaceLandmarker, HandLandmarker } from '@mediapipe/tasks-vision';

/**
 * Lazy loader for MediaPipe Tasks Vision running fully locally:
 *   - WASM runtime: /mediapipe/wasm (vendored from @mediapipe/tasks-vision)
 *   - Hand landmark model: /models/hand_landmarker.task
 *   - Face landmark model: /models/face_landmarker.task
 *
 * No CDN or network access is required after the app loads.
 */

let visionPromise: Promise<typeof import('@mediapipe/tasks-vision')> | null = null;
let handPromise: Promise<HandLandmarker> | null = null;
let facePromise: Promise<FaceLandmarker> | null = null;

export const HAND_MODEL_URL = '/models/hand_landmarker.task';
export const FACE_MODEL_URL = '/models/face_landmarker.task';
export const VISION_WASM_PATH = '/mediapipe/wasm';

function loadVision() {
  if (!visionPromise) {
    visionPromise = import('@mediapipe/tasks-vision').catch((err) => {
      visionPromise = null;
      throw err;
    });
  }
  return visionPromise;
}

export function loadHandLandmarker(): Promise<HandLandmarker> {
  if (!handPromise) {
    handPromise = (async () => {
      const vision = await loadVision();
      const fileset = await vision.FilesetResolver.forVisionTasks(VISION_WASM_PATH);
      const create = (delegate: 'GPU' | 'CPU') =>
        vision.HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      try {
        return await create('CPU');
      } catch {
        return await create('GPU');
      }
    })().catch((err) => {
      handPromise = null;
      throw err;
    });
  }
  return handPromise;
}

export function loadFaceLandmarker(): Promise<FaceLandmarker> {
  if (!facePromise) {
    facePromise = (async () => {
      const vision = await loadVision();
      const fileset = await vision.FilesetResolver.forVisionTasks(VISION_WASM_PATH);
      const create = (delegate: 'GPU' | 'CPU') =>
        vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate },
          runningMode: 'IMAGE',
          numFaces: 1,
          minFaceDetectionConfidence: 0.5,
          minFacePresenceConfidence: 0.5,
          // Blendshapes drive the server-side liveness challenge (blink / smile / open-mouth).
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: false,
        });
      try {
        return await create('CPU');
      } catch {
        return await create('GPU');
      }
    })().catch((err) => {
      facePromise = null;
      throw err;
    });
  }
  return facePromise;
}

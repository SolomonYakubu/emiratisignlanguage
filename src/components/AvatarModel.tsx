'use client';

import * as THREE from 'three';
import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { findHumanoidRig, captureBindPose, HumanoidRig } from '@/lib/rig';
import { buildGestureClip, buildCustomGestureClip, GestureName } from '@/lib/gestures';
import { SignStep } from '@/lib/signDictionary';

export type OutfitId = 'casual' | 'police';

export interface AvatarModelHandle {
  playSequence: (steps: SignStep[], onStep?: (index: number) => void, onDone?: () => void) => void;
  setOutfit: (outfit: OutfitId) => void;
  enqueueSteps: (steps: SignStep[]) => void;
}

interface AvatarModelProps {
  url: string;
  outfit: OutfitId;
}

const POLICE_COLOR = new THREE.Color('#1c2b4a');

const CROSSFADE_DURATION = 0.15;
const OVERLAP_OFFSET = 0.35;

const AvatarModel = forwardRef<AvatarModelHandle, AvatarModelProps>(function AvatarModel({ url, outfit }, ref) {
  const { scene, animations } = useGLTF(url);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const rigRef = useRef<HumanoidRig | null>(null);
  const clipCacheRef = useRef<Map<string, THREE.AnimationClip>>(new Map());
  const currentActionRef = useRef<THREE.AnimationAction | null>(null);
  const originalMaterials = useRef<Map<THREE.Mesh, { color: THREE.Color; mat: THREE.Material }[]>>(new Map());
  const queueRef = useRef<{ steps: SignStep[]; index: number; onStep?: (i: number) => void; onDone?: () => void } | null>(null);
  const stepTimerRef = useRef(0);

  useEffect(() => {
    const rig = findHumanoidRig(scene);
    captureBindPose(rig);
    rigRef.current = rig;
    clipCacheRef.current.clear();

    const mixer = new THREE.AnimationMixer(scene);
    mixerRef.current = mixer;

    const idleClip = buildGestureClip(rig, 'idle');
    if (idleClip) {
      const idleAction = mixer.clipAction(idleClip);
      idleAction.setLoop(THREE.LoopRepeat, Infinity);
      idleAction.weight = 1.0;
      idleAction.play();
    }

    originalMaterials.current.clear();
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const snapshot = mats
          .filter((m): m is THREE.Material & { color: THREE.Color } => 'color' in m)
          .map((m) => ({ color: m.color.clone(), mat: m }));
        if (snapshot.length) originalMaterials.current.set(mesh, snapshot);
      }
    });

    return () => {
      mixer.stopAllAction();
    };
  }, [scene, animations]);

  useEffect(() => {
    if (!originalMaterials.current.size) return;
    originalMaterials.current.forEach((snapshot) => {
      snapshot.forEach(({ color, mat }) => {
        if (outfit === 'police') {
          (mat as THREE.MeshStandardMaterial).color = POLICE_COLOR.clone();
        } else {
          (mat as THREE.MeshStandardMaterial).color = color.clone();
        }
      });
    });
  }, [outfit, scene]);

  useImperativeHandle(ref, () => ({
    playSequence(steps, onStep, onDone) {
      queueRef.current = { steps, index: 0, onStep, onDone };
      stepTimerRef.current = 0;
      advanceQueue();
    },
    enqueueSteps(newSteps) {
      if (!queueRef.current) {
        // If queue was empty/done, restart it with these new steps
        queueRef.current = { steps: [...newSteps], index: 0 };
        stepTimerRef.current = 0;
        advanceQueue();
      } else {
        // Just append to the existing active queue
        queueRef.current.steps.push(...newSteps);
      }
    },
    setOutfit(o) {
      originalMaterials.current.forEach((snapshot) => {
        snapshot.forEach(({ color, mat }) => {
          if (o === 'police') {
            (mat as THREE.MeshStandardMaterial).color = POLICE_COLOR.clone();
          } else {
            (mat as THREE.MeshStandardMaterial).color = color.clone();
          }
        });
      });
    },
  }));

  function advanceQueue() {
    const q = queueRef.current;
    const rig = rigRef.current;
    const mixer = mixerRef.current;
    if (!q || !rig || !mixer) return;

    if (q.index >= q.steps.length) {
      if (currentActionRef.current) {
        currentActionRef.current.fadeOut(CROSSFADE_DURATION);
        currentActionRef.current = null;
      }
      q.onDone?.();
      queueRef.current = null;
      return;
    }

    const step = q.steps[q.index];
    q.onStep?.(q.index);

    let clip = clipCacheRef.current.get(step.gesture);
    if (!clip) {
      const built = step.customGesture
        ? buildCustomGestureClip(rig, step.gesture, step.customGesture)
        : buildGestureClip(rig, step.gesture as GestureName);
      if (built) {
        clipCacheRef.current.set(step.gesture, built);
        clip = built;
        console.log(`[AvatarModel] Built clip "${step.gesture}" (${built.tracks.length} tracks, ${built.duration.toFixed(2)}s)`);
      } else {
        console.warn(`[AvatarModel] buildGestureClip/buildCustomGestureClip for "${step.gesture}" returned null`);
      }
    } else {
      console.log(`[AvatarModel] Using cached clip "${step.gesture}"`);
    }

    if (clip) {
      const nextAction = mixer.clipAction(clip);
      nextAction.reset();
      nextAction.setLoop(THREE.LoopOnce, 1);
      nextAction.clampWhenFinished = false;
      nextAction.weight = 1.0;
      nextAction.play();

      if (currentActionRef.current) {
        currentActionRef.current.crossFadeTo(nextAction, CROSSFADE_DURATION, false);
      } else {
        nextAction.fadeIn(0.15);
      }

      currentActionRef.current = nextAction;
      stepTimerRef.current = Math.max(clip.duration - OVERLAP_OFFSET, 0.1);
    } else {
      if (currentActionRef.current) {
        currentActionRef.current.fadeOut(0.2);
        currentActionRef.current = null;
      }
      stepTimerRef.current = 0.4;
    }
  }

  useFrame((_, delta) => {
    mixerRef.current?.update(delta);

    if (queueRef.current) {
      stepTimerRef.current -= delta;
      if (stepTimerRef.current <= 0) {
        queueRef.current.index += 1;
        advanceQueue();
      }
    }
  });

  const isPolice = url.includes('police.glb');
  const scale = isPolice ? 0.82 : 1.0;
  const positionY = isPolice ? -0.05 : 0;

  return <primitive object={scene} scale={scale} position={[0, positionY, 0]} />;
});

export default AvatarModel;

useGLTF.preload('/models/police.glb');
useGLTF.preload('/models/readyplayer-me.glb');
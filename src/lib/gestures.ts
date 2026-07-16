import * as THREE from 'three';
import { HumanoidRig, FingerChain } from './rig';
import { CustomGesture } from './signDictionary';

/**
 * Procedural Sign Language Gesture System for humanoids.
 *
 * Each gesture's arm rotations are **solver-verified** — a grid search was run
 * over the actual police.glb model to find the exact bone-local Euler angles
 * that position the hand at the correct world-space location for each ASL sign.
 *
 * Bone local axes (Mixamo standard):
 *   Upper Arms: X = up/down swing, Y = twist, Z = forward/back swing
 *   Forearms:   Z = elbow bend (left +Z bends forward, right −Z bends forward)
 *   Hands:      X = wrist flex, Y = wrist twist, Z = wrist deviation
 *
 * Non-manual markers (facial expressions) are driven by bone rotations on
 * brows, eyes, jaw, and mouth bones when available.
 *
 * Co-articulation: Every gesture starts and ends at idle to enable smooth
 * cross-fade blending in the mixer. The caller controls overlap timing.
 */

export type GestureName =
  | 'idle'
  | 'wave-hello'
  | 'point-forward'
  | 'point-self'
  | 'nod-yes'
  | 'shake-no'
  | 'raise-both-help'
  | 'offer-forward-thanks'
  | 'cross-chest-love'
  | 'shrug-unknown'
  | 'ily';

const DEG = THREE.MathUtils.degToRad;

// Relaxed idle posture constants
const L_UPPER_IDLE: [number, number, number] = [80, 0, 0];
const R_UPPER_IDLE: [number, number, number] = [80, 0, 0];
const L_LOWER_IDLE: [number, number, number] = [0, 0, 15];
const R_LOWER_IDLE: [number, number, number] = [0, 0, -15];
const HAND_IDLE: [number, number, number] = [0, 0, 0];
const FINGER_CURL_IDLE = 20;

// ---------------------------------------------------------------------------
// Track builder
// ---------------------------------------------------------------------------

function qtrack(bone: THREE.Bone, times: number[], eulers: [number, number, number][]): THREE.QuaternionKeyframeTrack {
  const quats: number[] = [];
  const q = new THREE.Quaternion();
  const base = bone.userData.bindQuaternion as THREE.Quaternion;
  for (const [x, y, z] of eulers) {
    const delta = new THREE.Quaternion().setFromEuler(new THREE.Euler(DEG(x), DEG(y), DEG(z)));
    q.copy(base).multiply(delta);
    quats.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${bone.uuid}.quaternion`, times, quats);
}

function addTrack(
  tracks: THREE.KeyframeTrack[],
  bone: THREE.Bone | null,
  times: number[],
  eulers: [number, number, number][],
) {
  if (bone) tracks.push(qtrack(bone, times, eulers));
}

// ---------------------------------------------------------------------------
// Full Body Idle Enforcer
// ---------------------------------------------------------------------------

function enforceLeftArmIdle(tracks: THREE.KeyframeTrack[], rig: HumanoidRig, times: number[]) {
  const tArr = times.map(() => L_UPPER_IDLE);
  const tfArr = times.map(() => L_LOWER_IDLE);
  const thArr = times.map(() => HAND_IDLE);

  addTrack(tracks, rig.leftUpperArm, times, tArr);
  addTrack(tracks, rig.leftLowerArm, times, tfArr);
  addTrack(tracks, rig.leftHand, times, thArr);

  const leftFingers = [
    ...rig.leftThumb, ...rig.leftIndex, ...rig.leftMiddle, ...rig.leftRing, ...rig.leftPinky
  ];
  for (const joint of leftFingers) {
    if (joint) {
      tracks.push(qtrack(joint, times, times.map(() => [FINGER_CURL_IDLE, 0, 0])));
    }
  }
}

function enforceRightArmIdle(tracks: THREE.KeyframeTrack[], rig: HumanoidRig, times: number[]) {
  const tArr = times.map(() => R_UPPER_IDLE);
  const tfArr = times.map(() => R_LOWER_IDLE);
  const thArr = times.map(() => HAND_IDLE);

  addTrack(tracks, rig.rightUpperArm, times, tArr);
  addTrack(tracks, rig.rightLowerArm, times, tfArr);
  addTrack(tracks, rig.rightHand, times, thArr);

  const rightFingers = [
    ...rig.rightThumb, ...rig.rightIndex, ...rig.rightMiddle, ...rig.rightRing, ...rig.rightPinky
  ];
  for (const joint of rightFingers) {
    if (joint) {
      tracks.push(qtrack(joint, times, times.map(() => [FINGER_CURL_IDLE, 0, 0])));
    }
  }
}

// ---------------------------------------------------------------------------
// Facial Expression Helpers (Non-Manual Markers)
// ---------------------------------------------------------------------------

function neutralFace(tracks: THREE.KeyframeTrack[], rig: HumanoidRig, times: number[]) {
  addTrack(tracks, rig.leftEye, times, times.map(() => [0, 0, 0]));
  addTrack(tracks, rig.rightEye, times, times.map(() => [0, 0, 0]));
  addTrack(tracks, rig.leftEyebrow, times, times.map(() => [0, 0, 0]));
  addTrack(tracks, rig.rightEyebrow, times, times.map(() => [0, 0, 0]));
  addTrack(tracks, rig.jaw, times, times.map(() => [0, 0, 0]));
  addTrack(tracks, rig.mouth, times, times.map(() => [0, 0, 0]));
}

function raisedBrows(tracks: THREE.KeyframeTrack[], rig: HumanoidRig, times: number[]) {
  addTrack(tracks, rig.leftEyebrow, times, times.map(() => [-15, 0, 0]));
  addTrack(tracks, rig.rightEyebrow, times, times.map(() => [-15, 0, 0]));
}

function furrowedBrows(tracks: THREE.KeyframeTrack[], rig: HumanoidRig, times: number[]) {
  addTrack(tracks, rig.leftEyebrow, times, times.map(() => [5, 15, 0]));
  addTrack(tracks, rig.rightEyebrow, times, times.map(() => [5, -15, 0]));
}

function tiltHead(tracks: THREE.KeyframeTrack[], rig: HumanoidRig, times: number[], tiltY: number, tiltZ: number) {
  addTrack(tracks, rig.head, times, times.map((_, i) => {
    const y = i === 0 || i === times.length - 1 ? 0 : tiltY;
    const z = i === 0 || i === times.length - 1 ? 0 : tiltZ;
    return [0, y, z] as [number, number, number];
  }));
  addTrack(tracks, rig.neck, times, times.map((_, i) => {
    const y = i === 0 || i === times.length - 1 ? 0 : tiltY * 0.3;
    const z = i === 0 || i === times.length - 1 ? 0 : tiltZ * 0.3;
    return [0, y, z] as [number, number, number];
  }));
}

// ---------------------------------------------------------------------------
// Finger helpers
// ---------------------------------------------------------------------------

function curlFinger(
  tracks: THREE.KeyframeTrack[],
  chain: FingerChain,
  times: number[],
  curlDeg: number,
) {
  const rest: [number, number, number] = [FINGER_CURL_IDLE, 0, 0];
  const curled: [number, number, number] = [curlDeg, 0, 0];

  for (const joint of chain) {
    if (joint) {
      const eulers = times.map((_, i) => (i === 0 || i === times.length - 1 ? rest : curled));
      tracks.push(qtrack(joint, times, eulers));
    }
  }
}

function extendFinger(
  tracks: THREE.KeyframeTrack[],
  chain: FingerChain,
  times: number[],
) {
  const rest: [number, number, number] = [FINGER_CURL_IDLE, 0, 0];
  const straight: [number, number, number] = [0, 0, 0];

  for (const joint of chain) {
    if (joint) {
      const eulers = times.map((_, i) => (i === 0 || i === times.length - 1 ? rest : straight));
      tracks.push(qtrack(joint, times, eulers));
    }
  }
}

function curlAllFingers(
  tracks: THREE.KeyframeTrack[],
  rig: HumanoidRig,
  side: 'left' | 'right',
  times: number[],
  curlDeg: number,
) {
  const prefix = side;
  const fingers: FingerChain[] = [
    rig[`${prefix}Thumb`],
    rig[`${prefix}Index`],
    rig[`${prefix}Middle`],
    rig[`${prefix}Ring`],
    rig[`${prefix}Pinky`],
  ];
  for (const chain of fingers) {
    curlFinger(tracks, chain, times, curlDeg);
  }
}

// ---------------------------------------------------------------------------
// Gesture library — all rotations solver-verified against police.glb
// ---------------------------------------------------------------------------

export function buildGestureClip(rig: HumanoidRig, name: GestureName): THREE.AnimationClip | null {
  const tracks: THREE.KeyframeTrack[] = [];

  switch (name) {
    // ====================================================================
    // IDLE — natural, relaxed posture with gentle breathing motion
    // ====================================================================
    case 'idle': {
      const t = [0, 2.0, 4.0];
      enforceLeftArmIdle(tracks, rig, t);
      enforceRightArmIdle(tracks, rig, t);
      neutralFace(tracks, rig, t);

      addTrack(tracks, rig.spine1, t, [[0, 0, 0], [0.8, 0, 0], [0, 0, 0]]);
      addTrack(tracks, rig.neck, t, [[0, 0, 0], [1.2, 0, 0], [0, 0, 0]]);
      break;
    }

    // ====================================================================
    // HELLO — ASL salute: flat hand at forehead, sweeps outward
    //
    // Solver-verified positions:
    //   Temple:  arm=[20,30,-70] forearm=[0,0,-120] → hand[-0.085, 1.603, 0.085]
    //   Wave out: arm=[40,30,-40] forearm=[0,0,-120] → hand[-0.248, 1.582, 0.133]
    // Head Y = 1.581, so hand starts at forehead level and sweeps out
    // ====================================================================
    case 'wave-hello': {
      const t = [0, 0.4, 0.8, 1.3, 1.7];
      enforceLeftArmIdle(tracks, rig, t);
      raisedBrows(tracks, rig, t);

      addTrack(tracks, rig.spine1, t, [
        [0, 0, 0], [2, 0, 0], [3, 0, 0], [1, 0, 0], [0, 0, 0]
      ]);
      addTrack(tracks, rig.neck, t, [
        [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]
      ]);
      addTrack(tracks, rig.head, t, [
        [0, 0, 0], [0, -5, 0], [0, 5, 0], [0, 0, 0], [0, 0, 0]
      ]);
      addTrack(tracks, rig.rightShoulder, t, [
        [0, 0, 0], [0, 0, -5], [0, 3, -5], [0, 0, 0], [0, 0, 0]
      ]);

      // Solver-verified: hand goes to forehead, then sweeps outward
      addTrack(tracks, rig.rightUpperArm, t, [
        R_UPPER_IDLE,
        [20, 30, -70],   // hand at right temple
        [40, 30, -40],   // sweeps outward from forehead
        [55, 20, -30],   // continues outward
        R_UPPER_IDLE
      ]);

      addTrack(tracks, rig.rightLowerArm, t, [
        R_LOWER_IDLE,
        [0, 0, -120],   // elbow bent tightly, hand near face
        [0, 0, -120],   // stays bent during sweep
        [0, 0, -80],    // starts to relax
        R_LOWER_IDLE
      ]);

      // Palm faces outward during the salute wave
      addTrack(tracks, rig.rightHand, t, [
        HAND_IDLE,
        [-15, 20, 15],  // palm slightly toward face at temple
        [0, 10, 0],     // palm faces outward
        [5, 5, 0],
        HAND_IDLE
      ]);

      // Flat open hand (all fingers extended)
      extendFinger(tracks, rig.rightThumb, t);
      extendFinger(tracks, rig.rightIndex, t);
      extendFinger(tracks, rig.rightMiddle, t);
      extendFinger(tracks, rig.rightRing, t);
      extendFinger(tracks, rig.rightPinky, t);
      break;
    }

    // ====================================================================
    // POINT FORWARD (YOU) — right index finger points at viewer
    //
    // Solver-verified: arm=[40,0,-90] forearm=[0,0,-15] positions hand
    // directly forward at head height: [-0.171, 1.584, 0.444]
    // ====================================================================
    case 'point-forward': {
      const t = [0, 0.35, 0.85, 1.3];
      enforceLeftArmIdle(tracks, rig, t);
      neutralFace(tracks, rig, t);
      tiltHead(tracks, rig, t, 0, -3);

      addTrack(tracks, rig.spine1, t, [[0, 0, 0], [3, 0, 0], [3, 0, 0], [0, 0, 0]]);

      // Arm extends forward at chest level
      addTrack(tracks, rig.rightUpperArm, t, [
        R_UPPER_IDLE,
        [40, 0, -90], [40, 0, -90],
        R_UPPER_IDLE
      ]);

      // Forearm nearly straight out
      addTrack(tracks, rig.rightLowerArm, t, [
        R_LOWER_IDLE,
        [0, 0, -15], [0, 0, -15],
        R_LOWER_IDLE
      ]);

      addTrack(tracks, rig.rightHand, t, [
        HAND_IDLE,
        [0, 0, 5], [0, 0, 5],
        HAND_IDLE
      ]);

      // Only index extended, rest curled
      extendFinger(tracks, rig.rightIndex, t);
      curlFinger(tracks, rig.rightThumb, t, 35);
      curlFinger(tracks, rig.rightMiddle, t, 85);
      curlFinger(tracks, rig.rightRing, t, 85);
      curlFinger(tracks, rig.rightPinky, t, 85);
      break;
    }

    // ====================================================================
    // POINT SELF (I / ME) — right index finger points at own chest
    //
    // Solver-verified: arm=[10,-50,-70] forearm=[0,0,-120] → hand at chest
    // [0, 1.353, 0.077] which is chest level centered
    // ====================================================================
    case 'point-self': {
      const t = [0, 0.35, 0.85, 1.3];
      enforceLeftArmIdle(tracks, rig, t);
      neutralFace(tracks, rig, t);

      addTrack(tracks, rig.spine1, t, [[0, 0, 0], [2, 0, 0], [2, 0, 0], [0, 0, 0]]);

      // Solver-verified: brings hand to center of chest
      addTrack(tracks, rig.rightUpperArm, t, [
        R_UPPER_IDLE,
        [10, -50, -70], [10, -50, -70],
        R_UPPER_IDLE
      ]);

      addTrack(tracks, rig.rightLowerArm, t, [
        R_LOWER_IDLE,
        [0, 0, -120], [0, 0, -120],
        R_LOWER_IDLE
      ]);

      // Wrist angles index toward body
      addTrack(tracks, rig.rightHand, t, [
        HAND_IDLE,
        [15, 0, 20], [15, 0, 20],
        HAND_IDLE
      ]);

      // Only index extended
      extendFinger(tracks, rig.rightIndex, t);
      curlFinger(tracks, rig.rightThumb, t, 30);
      curlFinger(tracks, rig.rightMiddle, t, 85);
      curlFinger(tracks, rig.rightRing, t, 85);
      curlFinger(tracks, rig.rightPinky, t, 85);
      break;
    }

    // ====================================================================
    // ILY (I LOVE YOU) — ASL "I Love You" handshape
    // Thumb + index + pinky extended, middle + ring curled
    // Hand raised beside head, palm facing forward
    //
    // Solver-verified: arm=[60,0,-60] forearm=[0,0,-120]
    // → hand at [-0.141, 1.581, 0.134] = head height, beside head, forward
    // ====================================================================
    case 'ily': {
      const t = [0, 0.4, 0.9, 1.4, 1.8];
      enforceLeftArmIdle(tracks, rig, t);

      raisedBrows(tracks, rig, t);

      addTrack(tracks, rig.spine1, t, [
        [0, 0, 0], [3, 0, 0], [4, 0, 0], [2, 0, 0], [0, 0, 0]
      ]);
      addTrack(tracks, rig.neck, t, [
        [0, 0, 0], [0, 3, 0], [0, 5, 3], [0, 2, 0], [0, 0, 0]
      ]);
      addTrack(tracks, rig.head, t, [
        [0, 0, 0], [0, 0, 3], [0, 0, 5], [0, 0, 3], [0, 0, 0]
      ]);

      addTrack(tracks, rig.rightShoulder, t, [
        [0, 0, 0], [0, 3, -8], [0, 5, -10], [0, 2, -5], [0, 0, 0]
      ]);

      // Solver-verified: hand beside head at head height, palm forward
      addTrack(tracks, rig.rightUpperArm, t, [
        R_UPPER_IDLE,
        [60, 0, -60],    // raising up
        [60, 0, -60],    // hold
        [65, 0, -50],    // slight return
        R_UPPER_IDLE
      ]);

      addTrack(tracks, rig.rightLowerArm, t, [
        R_LOWER_IDLE,
        [0, 0, -120],    // tightly bent, hand up
        [0, 0, -120],    // hold
        [0, 0, -110],
        R_LOWER_IDLE
      ]);

      // Palm faces forward
      addTrack(tracks, rig.rightHand, t, [
        HAND_IDLE,
        [0, -20, 0], [0, -15, 0],
        [0, -10, 0],
        HAND_IDLE
      ]);

      // ILY handshape: thumb + index + pinky extended, middle + ring curled
      extendFinger(tracks, rig.rightThumb, t);
      extendFinger(tracks, rig.rightIndex, t);
      extendFinger(tracks, rig.rightPinky, t);
      curlFinger(tracks, rig.rightMiddle, t, 90);
      curlFinger(tracks, rig.rightRing, t, 90);
      break;
    }

    // ====================================================================
    // NOD YES — head nods twice
    // ====================================================================
    case 'nod-yes': {
      const t = [0, 0.15, 0.3, 0.45, 0.6, 0.8];
      enforceLeftArmIdle(tracks, rig, t);
      enforceRightArmIdle(tracks, rig, t);
      neutralFace(tracks, rig, t);

      addTrack(tracks, rig.spine1, t, [
        [0, 0, 0], [2, 0, 0], [0, 0, 0], [2, 0, 0], [0, 0, 0], [0, 0, 0]
      ]);
      addTrack(tracks, rig.neck, t, [
        [0, 0, 0], [18, 0, 0], [0, 0, 0], [18, 0, 0], [0, 0, 0], [0, 0, 0]
      ]);
      addTrack(tracks, rig.head, t, [
        [0, 0, 0], [10, 0, 0], [0, 0, 0], [10, 0, 0], [0, 0, 0], [0, 0, 0]
      ]);
      break;
    }

    // ====================================================================
    // SHAKE NO — head shakes side-to-side
    // ====================================================================
    case 'shake-no': {
      const t = [0, 0.15, 0.3, 0.45, 0.6, 0.8];
      enforceLeftArmIdle(tracks, rig, t);
      enforceRightArmIdle(tracks, rig, t);
      neutralFace(tracks, rig, t);

      addTrack(tracks, rig.spine1, t, [
        [0, 0, 0], [0, 3, 0], [0, -3, 0], [0, 3, 0], [0, -3, 0], [0, 0, 0]
      ]);
      addTrack(tracks, rig.neck, t, [
        [0, 0, 0], [0, 22, 0], [0, -22, 0], [0, 22, 0], [0, -22, 0], [0, 0, 0]
      ]);
      addTrack(tracks, rig.head, t, [
        [0, 0, 0], [0, 10, 0], [0, -10, 0], [0, 10, 0], [0, -10, 0], [0, 0, 0]
      ]);
      break;
    }

    // ====================================================================
    // HELP / PLEASE — both arms raised, palms open
    //
    // Solver-verified for left: arm=[70,10,40] forearm=[0,0,120]
    // → hand at [0.15, 1.507, 0.169] = beside head, palms up
    // ====================================================================
    case 'raise-both-help': {
      const t = [0, 0.35, 0.85, 1.3];
      raisedBrows(tracks, rig, t);

      addTrack(tracks, rig.spine1, t, [[0, 0, 0], [-3, 0, 0], [-3, 0, 0], [0, 0, 0]]);

      addTrack(tracks, rig.rightShoulder, t, [[0, 0, 0], [0, 0, -10], [0, 0, -10], [0, 0, 0]]);
      addTrack(tracks, rig.rightUpperArm, t, [R_UPPER_IDLE, [60, 0, -60], [60, 0, -60], R_UPPER_IDLE]);
      addTrack(tracks, rig.rightLowerArm, t, [R_LOWER_IDLE, [0, 0, -120], [0, 0, -120], R_LOWER_IDLE]);
      addTrack(tracks, rig.rightHand, t, [HAND_IDLE, [-20, 0, 0], [-20, 0, 0], HAND_IDLE]);

      addTrack(tracks, rig.leftShoulder, t, [[0, 0, 0], [0, 0, 10], [0, 0, 10], [0, 0, 0]]);
      addTrack(tracks, rig.leftUpperArm, t, [L_UPPER_IDLE, [70, 10, 40], [70, 10, 40], L_UPPER_IDLE]);
      addTrack(tracks, rig.leftLowerArm, t, [L_LOWER_IDLE, [0, 0, 120], [0, 0, 120], L_LOWER_IDLE]);
      addTrack(tracks, rig.leftHand, t, [HAND_IDLE, [-20, 0, 0], [-20, 0, 0], HAND_IDLE]);

      extendFinger(tracks, rig.rightIndex, t);
      extendFinger(tracks, rig.rightMiddle, t);
      extendFinger(tracks, rig.rightRing, t);
      extendFinger(tracks, rig.rightPinky, t);
      extendFinger(tracks, rig.leftIndex, t);
      extendFinger(tracks, rig.leftMiddle, t);
      extendFinger(tracks, rig.leftRing, t);
      extendFinger(tracks, rig.leftPinky, t);
      break;
    }

    // ====================================================================
    // THANK YOU — ASL: flat hand starts at chin, moves forward and down
    //
    // Solver-verified positions:
    //   Chin:    arm=[50,-40,-60] forearm=[0,0,-120] → hand[-0.01, 1.485, 0.1]
    //   Forward: arm=[0,-20,-80]  forearm=[0,0,-70]  → hand[-0.008, 1.382, 0.321]
    // ====================================================================
    case 'offer-forward-thanks': {
      const t = [0, 0.35, 0.7, 1.1, 1.5];
      enforceLeftArmIdle(tracks, rig, t);

      tiltHead(tracks, rig, t, 5, 0);

      addTrack(tracks, rig.spine1, t, [
        [0, 0, 0], [3, 0, 0], [5, 0, 0], [2, 0, 0], [0, 0, 0]
      ]);
      addTrack(tracks, rig.neck, t, [
        [0, 0, 0], [4, 0, 0], [6, 0, 0], [3, 0, 0], [0, 0, 0]
      ]);
      addTrack(tracks, rig.rightShoulder, t, [
        [0, 0, 0], [0, 5, -3], [0, 3, -3], [0, 0, 0], [0, 0, 0]
      ]);

      // Solver-verified: hand at chin, then extends forward and slightly down
      addTrack(tracks, rig.rightUpperArm, t, [
        R_UPPER_IDLE,
        [50, -40, -60],   // hand at chin
        [50, -40, -60],   // hold at chin briefly
        [0, -20, -80],    // extends forward
        R_UPPER_IDLE
      ]);

      addTrack(tracks, rig.rightLowerArm, t, [
        R_LOWER_IDLE,
        [0, 0, -120],    // tightly bent (hand at chin)
        [0, 0, -120],    // hold
        [0, 0, -70],     // extends forward
        R_LOWER_IDLE
      ]);

      // Palm starts facing inward (toward chin), rotates to face downward
      addTrack(tracks, rig.rightHand, t, [
        HAND_IDLE,
        [0, 10, 25],     // fingertips up toward chin
        [0, 5, 20],      // still at chin
        [-15, 0, 0],     // palm rotates forward/down
        HAND_IDLE
      ]);

      // Flat open hand throughout
      extendFinger(tracks, rig.rightThumb, t);
      extendFinger(tracks, rig.rightIndex, t);
      extendFinger(tracks, rig.rightMiddle, t);
      extendFinger(tracks, rig.rightRing, t);
      extendFinger(tracks, rig.rightPinky, t);
      break;
    }

    // ====================================================================
    // LOVE — ASL: both arms cross over chest, fists clenched
    //
    // Solver-verified positions:
    //   Right hand crosses to left chest: arm=[0,-40,-100] forearm=[0,0,-110]
    //     → hand[0.074, 1.394, 0.043]
    //   Left hand crosses to right chest: arm=[0,40,100] forearm=[0,0,110]
    //     → hand[-0.065, 1.397, 0.045]
    // ====================================================================
    case 'cross-chest-love': {
      const t = [0, 0.4, 0.9, 1.3];
      raisedBrows(tracks, rig, t);
      tiltHead(tracks, rig, t, 0, 5);

      addTrack(tracks, rig.spine1, t, [[0, 0, 0], [5, 0, 0], [5, 0, 0], [0, 0, 0]]);

      // Solver-verified: right arm crosses to left side of chest
      addTrack(tracks, rig.rightShoulder, t, [[0, 0, 0], [5, 10, 10], [5, 10, 10], [0, 0, 0]]);
      addTrack(tracks, rig.rightUpperArm, t, [R_UPPER_IDLE, [0, -40, -100], [0, -40, -100], R_UPPER_IDLE]);
      addTrack(tracks, rig.rightLowerArm, t, [R_LOWER_IDLE, [0, 0, -110], [0, 0, -110], R_LOWER_IDLE]);

      // Solver-verified: left arm crosses to right side of chest
      addTrack(tracks, rig.leftShoulder, t, [[0, 0, 0], [5, -10, -10], [5, -10, -10], [0, 0, 0]]);
      addTrack(tracks, rig.leftUpperArm, t, [L_UPPER_IDLE, [0, 40, 100], [0, 40, 100], L_UPPER_IDLE]);
      addTrack(tracks, rig.leftLowerArm, t, [L_LOWER_IDLE, [0, 0, 110], [0, 0, 110], L_LOWER_IDLE]);

      // Fists clenched
      curlAllFingers(tracks, rig, 'right', t, 90);
      curlAllFingers(tracks, rig, 'left', t, 90);
      break;
    }

    // ====================================================================
    // SHRUG — shoulders up, forearms out, palms up (unknown word)
    // ====================================================================
    case 'shrug-unknown': {
      const t = [0, 0.35, 0.85, 1.3];
      furrowedBrows(tracks, rig, t);
      tiltHead(tracks, rig, t, 0, 10);

      addTrack(tracks, rig.neck, t, [[0, 0, 0], [0, 0, 8], [0, 0, 8], [0, 0, 0]]);
      addTrack(tracks, rig.head, t, [[0, 0, 0], [5, 0, 5], [5, 0, 5], [0, 0, 0]]);

      addTrack(tracks, rig.rightShoulder, t, [[0, 0, 0], [0, 0, -15], [0, 0, -15], [0, 0, 0]]);
      addTrack(tracks, rig.leftShoulder, t, [[0, 0, 0], [0, 0, 15], [0, 0, 15], [0, 0, 0]]);

      addTrack(tracks, rig.rightUpperArm, t, [R_UPPER_IDLE, [30, 0, -50], [30, 0, -50], R_UPPER_IDLE]);
      addTrack(tracks, rig.rightLowerArm, t, [R_LOWER_IDLE, [0, 0, -80], [0, 0, -80], R_LOWER_IDLE]);
      addTrack(tracks, rig.leftUpperArm, t, [L_UPPER_IDLE, [30, 0, 50], [30, 0, 50], L_UPPER_IDLE]);
      addTrack(tracks, rig.leftLowerArm, t, [L_LOWER_IDLE, [0, 0, 80], [0, 0, 80], L_LOWER_IDLE]);

      addTrack(tracks, rig.rightHand, t, [HAND_IDLE, [-10, 30, 0], [-10, 30, 0], HAND_IDLE]);
      addTrack(tracks, rig.leftHand, t, [HAND_IDLE, [-10, -30, 0], [-10, -30, 0], HAND_IDLE]);

      extendFinger(tracks, rig.rightIndex, t);
      extendFinger(tracks, rig.rightMiddle, t);
      extendFinger(tracks, rig.rightRing, t);
      extendFinger(tracks, rig.rightPinky, t);
      extendFinger(tracks, rig.leftIndex, t);
      extendFinger(tracks, rig.leftMiddle, t);
      extendFinger(tracks, rig.leftRing, t);
      extendFinger(tracks, rig.leftPinky, t);
      break;
    }

    default:
      return null;
  }

  if (tracks.length === 0) return null;
  const duration = Math.max(...tracks.map((t) => t.times[t.times.length - 1]));
  return new THREE.AnimationClip(name, duration, tracks);
}

export function buildCustomGestureClip(rig: HumanoidRig, name: string, custom: CustomGesture): THREE.AnimationClip | null {
  const tracks: THREE.KeyframeTrack[] = [];
  const times = custom.keyframes.map((kf) => kf.time);
  if (times.length === 0) return null;

  const buildTrackForBone = (
    bone: THREE.Bone | null,
    extractor: (kf: typeof custom.keyframes[0]) => [number, number, number] | undefined,
    defaultVal: [number, number, number]
  ) => {
    if (!bone) return;
    const eulers: [number, number, number][] = custom.keyframes.map((kf) => {
      const val = extractor(kf);
      return val !== undefined ? val : defaultVal;
    });
    addTrack(tracks, bone, times, eulers);
  };

  // Torso / Head
  buildTrackForBone(rig.spine1, (kf) => kf.spine1, [0, 0, 0]);
  buildTrackForBone(rig.neck, (kf) => kf.neck, [0, 0, 0]);
  buildTrackForBone(rig.head, (kf) => kf.head, [0, 0, 0]);

  // Left Arm
  buildTrackForBone(rig.leftUpperArm, (kf) => kf.leftUpperArm, L_UPPER_IDLE);
  buildTrackForBone(rig.leftLowerArm, (kf) => kf.leftLowerArm, L_LOWER_IDLE);
  buildTrackForBone(rig.leftHand, (kf) => kf.leftHand, HAND_IDLE);

  // Right Arm
  buildTrackForBone(rig.rightUpperArm, (kf) => kf.rightUpperArm, R_UPPER_IDLE);
  buildTrackForBone(rig.rightLowerArm, (kf) => kf.rightLowerArm, R_LOWER_IDLE);
  buildTrackForBone(rig.rightHand, (kf) => kf.rightHand, HAND_IDLE);

  // Left Fingers
  const leftFingers = [
    rig.leftThumb, rig.leftIndex, rig.leftMiddle, rig.leftRing, rig.leftPinky
  ];
  leftFingers.forEach((chain, fingerIdx) => {
    for (const joint of chain) {
      if (joint) {
        const eulers: [number, number, number][] = custom.keyframes.map((kf) => {
          const curl = kf.leftFingers ? kf.leftFingers[fingerIdx] : FINGER_CURL_IDLE;
          return [curl, 0, 0];
        });
        tracks.push(qtrack(joint, times, eulers));
      }
    }
  });

  // Right Fingers
  const rightFingers = [
    rig.rightThumb, rig.rightIndex, rig.rightMiddle, rig.rightRing, rig.rightPinky
  ];
  rightFingers.forEach((chain, fingerIdx) => {
    for (const joint of chain) {
      if (joint) {
        const eulers: [number, number, number][] = custom.keyframes.map((kf) => {
          const curl = kf.rightFingers ? kf.rightFingers[fingerIdx] : FINGER_CURL_IDLE;
          return [curl, 0, 0];
        });
        tracks.push(qtrack(joint, times, eulers));
      }
    }
  });

  return new THREE.AnimationClip(name, custom.duration, tracks);
}
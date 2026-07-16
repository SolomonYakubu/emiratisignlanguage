import * as THREE from 'three';

/**
 * Comprehensive humanoid rig detection for sign-language avatars.
 *
 * Supports all naming conventions found in the project's models:
 *   - Mixamo:   "mixamorig:LeftArm", "mixamorig:LeftForeArm_010", etc.
 *   - RPM:      "LeftArm", "LeftForeArm", "LeftHand", etc.
 *   - Khronos:  "Skeleton_arm_joint_L", "Skeleton_arm_joint_L__2_", etc.
 *   - VRM:      "J_Bip_L_UpperArm", etc.
 *
 * Instead of fragile hierarchy walking, we scan ALL bones and classify each
 * one by matching its name against a table of patterns for every standard
 * humanoid bone. This flat-map approach is immune to twist-bone forks,
 * renamed prefixes, and numeric suffixes.
 */

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export type FingerChain = [THREE.Bone | null, THREE.Bone | null, THREE.Bone | null];

export interface HumanoidRig {
  // Core / torso
  hips: THREE.Bone | null;
  spine: THREE.Bone | null;
  spine1: THREE.Bone | null;   // chest
  spine2: THREE.Bone | null;   // upper chest
  neck: THREE.Bone | null;
  head: THREE.Bone | null;

  // Face (for non-manual markers)
  jaw: THREE.Bone | null;
  leftEye: THREE.Bone | null;
  rightEye: THREE.Bone | null;
  leftEyebrow: THREE.Bone | null;
  rightEyebrow: THREE.Bone | null;
  leftEyelid: THREE.Bone | null;
  rightEyelid: THREE.Bone | null;
  mouth: THREE.Bone | null;

  // Arms – left
  leftShoulder: THREE.Bone | null;   // clavicle
  leftUpperArm: THREE.Bone | null;
  leftLowerArm: THREE.Bone | null;   // forearm
  leftHand: THREE.Bone | null;

  // Arms – right
  rightShoulder: THREE.Bone | null;
  rightUpperArm: THREE.Bone | null;
  rightLowerArm: THREE.Bone | null;
  rightHand: THREE.Bone | null;

  // Fingers – left (proximal, intermediate, distal)
  leftThumb: FingerChain;
  leftIndex: FingerChain;
  leftMiddle: FingerChain;
  leftRing: FingerChain;
  leftPinky: FingerChain;

  // Fingers – right
  rightThumb: FingerChain;
  rightIndex: FingerChain;
  rightMiddle: FingerChain;
  rightRing: FingerChain;
  rightPinky: FingerChain;

  // Every bone discovered (for captureBindPose)
  allBones: THREE.Bone[];
}

// ---------------------------------------------------------------------------
// Bone-name classification table
// ---------------------------------------------------------------------------

/**
 * Each entry maps a HumanoidRig key to an ordered list of regex patterns.
 * The first pattern that matches a bone name wins.
 *
 * RULES for the patterns:
 *  – Case-insensitive (`i` flag applied automatically).
 *  – Must NOT match twist/roll/auxiliary bones.
 *  – Bone names may carry arbitrary prefixes (`mixamorig:`) or numeric
 *    suffixes (`_010`, `_03`), so anchoring is loose.
 */
const BONE_MAP: [keyof Omit<HumanoidRig, 'allBones'>, RegExp[]][] = [
  // ---- Core ----
  ['hips',   [/(?:^|[:_])hips(?:_\d+)?$/i, /pelvis/i]],
  ['spine',  [/(?:^|[:_])spine(?:_\d+)?$/i]],
  ['spine1', [/(?:^|[:_])spine[_.]?1(?:_\d+)?$/i, /(?:^|[:_])chest(?:_\d+)?$/i]],
  ['spine2', [/(?:^|[:_])spine[_.]?2(?:_\d+)?$/i, /upper.?chest/i]],
  ['neck',   [/(?:^|[:_])neck(?:_\d+)?$/i]],
  ['head',   [/(?:^|[:_])head(?:_\d+)?$/i]],

  // ---- Face (non-manual markers) ----
  ['jaw',        [/jaw/i, /mandible/i]],
  ['leftEye',    [/left.?eye/i, /eye[^a-z]*_?l/i]],
  ['rightEye',   [/right.?eye/i, /eye[^a-z]*_?r/i]],
  ['leftEyebrow',  [/left.?brow/i, /left.?eyebrow/i, /brow[^a-z]*_?l/i]],
  ['rightEyebrow', [/right.?brow/i, /right.?eyebrow/i, /brow[^a-z]*_?r/i]],
  ['leftEyelid',   [/left.?lid/i, /left.?eyelid/i]],
  ['rightEyelid',  [/right.?lid/i, /right.?eyelid/i]],
  ['mouth',      [/mouth/i, /lips?/i]],

  // ---- Left arm ----
  ['leftShoulder', [/left.?shoulder/i, /left.?clavicle/i, /left.?collar/i, /shoulder[^a-z]*_?l(?:\b|_|\d)/i]],
  ['leftUpperArm', [/left.?(?:up(?:per)?)?arm(?!.*(?:fore|twist|roll))/i, /arm[^a-z]*_?l(?:\b|_|\d)(?!.*\d_)/i]],
  ['leftLowerArm', [/left.?fore.?arm/i, /left.?lower.?arm/i, /forearm[^a-z]*_?l/i]],
  ['leftHand',     [/left.?hand(?:_\d+)?$/i, /hand[^a-z]*_?l(?:_\d+)?$/i]],

  // ---- Right arm ----
  ['rightShoulder', [/right.?shoulder/i, /right.?clavicle/i, /right.?collar/i, /shoulder[^a-z]*_?r(?:\b|_|\d)/i]],
  ['rightUpperArm', [/right.?(?:up(?:per)?)?arm(?!.*(?:fore|twist|roll))/i, /arm[^a-z]*_?r(?:\b|_|\d)(?!.*\d_)/i]],
  ['rightLowerArm', [/right.?fore.?arm/i, /right.?lower.?arm/i, /forearm[^a-z]*_?r/i]],
  ['rightHand',     [/right.?hand(?:_\d+)?$/i, /hand[^a-z]*_?r(?:_\d+)?$/i]],

  // ---- Left fingers ----
  ['leftThumb',  []],   // handled by finger-specific logic below
  ['leftIndex',  []],
  ['leftMiddle', []],
  ['leftRing',   []],
  ['leftPinky',  []],

  // ---- Right fingers ----
  ['rightThumb',  []],
  ['rightIndex',  []],
  ['rightMiddle', []],
  ['rightRing',   []],
  ['rightPinky',  []],
];

// ---------------------------------------------------------------------------
// Khronos / CesiumMan special handling
// ---------------------------------------------------------------------------

/**
 * The Khronos CesiumMan model uses a positional naming scheme without any
 * left/right, arm/shoulder, or hand keywords. We identify it by checking for
 * the characteristic "Skeleton_arm_joint_" prefix and map by convention:
 *
 *   Skeleton_arm_joint_R        → rightUpperArm  (1st in R chain)
 *   Skeleton_arm_joint_R__2_   → rightLowerArm  (2nd)
 *   Skeleton_arm_joint_R__3_   → rightHand      (3rd)
 *   Skeleton_arm_joint_L__4_   → leftUpperArm   (despite "4" – it's 1st in L chain)
 *   Skeleton_arm_joint_L__3_   → leftHand       (3rd = deepest)
 *   Skeleton_arm_joint_L__2_   → leftLowerArm   (2nd)
 *
 * Plus torso/neck:
 *   Skeleton_torso_joint_1     → spine
 *   Skeleton_torso_joint_2     → spine1 (chest)
 *   torso_joint_3              → spine2 (upper chest)
 *   Skeleton_neck_joint_1      → neck
 *   Skeleton_neck_joint_2      → head
 */
function tryKhronosMapping(bones: THREE.Bone[], rig: HumanoidRig): boolean {
  const armBones = bones.filter((b) => /skeleton_arm_joint/i.test(b.name));
  if (armBones.length === 0) return false; // not a Khronos model

  // Torso
  rig.spine  = bones.find((b) => /torso_joint_1/i.test(b.name)) ?? null;
  rig.spine1 = bones.find((b) => /torso_joint_2/i.test(b.name)) ?? null;
  rig.spine2 = bones.find((b) => /torso_joint_3/i.test(b.name)) ?? null;
  rig.neck   = bones.find((b) => /neck_joint_1/i.test(b.name)) ?? null;
  rig.head   = bones.find((b) => /neck_joint_2/i.test(b.name)) ?? null;

  // Split arm bones by side
  const rightArm = armBones
    .filter((b) => /_r/i.test(b.name))
    .sort((a, b) => a.name.localeCompare(b.name));
  const leftArm = armBones
    .filter((b) => /_l/i.test(b.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  // Right: first → upperArm, second → lowerArm, third → hand
  if (rightArm[0]) rig.rightUpperArm = rightArm[0];
  if (rightArm[1]) rig.rightLowerArm = rightArm[1];
  if (rightArm[2]) rig.rightHand     = rightArm[2];

  // Left: the joint numbers aren't sequential (4, 2, 3), so sort by
  // hierarchy depth instead
  const leftSorted = [...leftArm].sort((a, b) => {
    const depthA = getDepth(a);
    const depthB = getDepth(b);
    return depthA - depthB;
  });
  if (leftSorted[0]) rig.leftUpperArm = leftSorted[0];
  if (leftSorted[1]) rig.leftLowerArm = leftSorted[1];
  if (leftSorted[2]) rig.leftHand     = leftSorted[2];

  return true;
}

function getDepth(obj: THREE.Object3D): number {
  let depth = 0;
  let current = obj;
  while (current.parent) {
    depth++;
    current = current.parent;
  }
  return depth;
}

// ---------------------------------------------------------------------------
// Finger detection
// ---------------------------------------------------------------------------

type FingerName = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';
type Side = 'left' | 'right';

const FINGER_PATTERNS: Record<FingerName, RegExp> = {
  thumb:  /thumb/i,
  index:  /index/i,
  middle: /middle/i,
  ring:   /ring/i,
  pinky:  /pinky|little/i,
};

const SIDE_PATTERNS: Record<Side, RegExp> = {
  left:  /left|_l(?:\b|_|\d)/i,
  right: /right|_r(?:\b|_|\d)/i,
};

/**
 * Extract the joint index (1, 2, 3) from a finger bone name.
 * E.g. "mixamorig:LeftHandThumb2_013" → 2
 *      "LeftHandIndex3" → 3
 *
 * Joint 4 in Mixamo is the end-effector (fingertip), not a real joint.
 */
function fingerJointIndex(name: string): number | null {
  // Match the digit that comes right after the finger name portion
  const m = name.match(/(?:thumb|index|middle|ring|pinky|little)\D*(\d)/i);
  if (!m) return null;
  const idx = parseInt(m[1], 10);
  return idx >= 1 && idx <= 3 ? idx : null;
}

function mapFingers(bones: THREE.Bone[], rig: HumanoidRig) {
  const fingerBones = bones.filter((b) => /thumb|index|middle|ring|pinky|little/i.test(b.name));

  for (const side of ['left', 'right'] as Side[]) {
    for (const [finger, pattern] of Object.entries(FINGER_PATTERNS) as [FingerName, RegExp][]) {
      const matching = fingerBones.filter(
        (b) => pattern.test(b.name) && SIDE_PATTERNS[side].test(b.name),
      );

      const chain: FingerChain = [null, null, null];
      for (const bone of matching) {
        const idx = fingerJointIndex(bone.name);
        if (idx !== null && idx >= 1 && idx <= 3) {
          chain[idx - 1] = bone;
        }
      }

      const key = `${side}${finger.charAt(0).toUpperCase() + finger.slice(1)}` as keyof HumanoidRig;
      (rig as unknown as Record<string, unknown>)[key] = chain;
    }
  }
}

// ---------------------------------------------------------------------------
// Main rig detection
// ---------------------------------------------------------------------------

function collectBones(root: THREE.Object3D): THREE.Bone[] {
  const bones: THREE.Bone[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) bones.push(obj as THREE.Bone);
  });
  return bones;
}

export function findHumanoidRig(root: THREE.Object3D): HumanoidRig {
  const allBones = collectBones(root);

  const rig: HumanoidRig = {
    hips: null, spine: null, spine1: null, spine2: null,
    neck: null, head: null,
    jaw: null, leftEye: null, rightEye: null,
    leftEyebrow: null, rightEyebrow: null,
    leftEyelid: null, rightEyelid: null, mouth: null,
    leftShoulder: null, leftUpperArm: null, leftLowerArm: null, leftHand: null,
    rightShoulder: null, rightUpperArm: null, rightLowerArm: null, rightHand: null,
    leftThumb: [null, null, null], leftIndex: [null, null, null],
    leftMiddle: [null, null, null], leftRing: [null, null, null], leftPinky: [null, null, null],
    rightThumb: [null, null, null], rightIndex: [null, null, null],
    rightMiddle: [null, null, null], rightRing: [null, null, null], rightPinky: [null, null, null],
    allBones,
  };

  // ---- Try Khronos CesiumMan first (has no standard naming) ----
  const isKhronos = tryKhronosMapping(allBones, rig);

  if (!isKhronos) {
    // ---- Standard pattern matching (Mixamo / RPM / VRM) ----
    const claimed = new Set<THREE.Bone>();

    for (const [key, patterns] of BONE_MAP) {
      if (patterns.length === 0) continue; // fingers handled separately
      for (const bone of allBones) {
        if (claimed.has(bone)) continue;
        for (const pat of patterns) {
          if (pat.test(bone.name)) {
            (rig as unknown as Record<string, unknown>)[key] = bone;
            claimed.add(bone);
            break;
          }
        }
        if (rig[key] !== null) break;
      }
    }

    // ---- Finger detection ----
    mapFingers(allBones, rig);
  }

  return rig;
}

// ---------------------------------------------------------------------------
// Bind-pose capture (must be called once after loading, before any gestures)
// ---------------------------------------------------------------------------

export function captureBindPose(rig: HumanoidRig) {
  for (const bone of rig.allBones) {
    bone.userData.bindQuaternion = bone.quaternion.clone();
  }
}

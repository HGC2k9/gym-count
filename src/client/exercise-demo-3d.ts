import {
  AmbientLight,
  BoxGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  GridHelper,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PointLight,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer
} from 'three';
import type { AppLanguage, MuscleGroupId } from './types';

export type JointName =
  | 'head'
  | 'neck'
  | 'spine'
  | 'lShoulder'
  | 'rShoulder'
  | 'lElbow'
  | 'rElbow'
  | 'lWrist'
  | 'rWrist'
  | 'lHip'
  | 'rHip'
  | 'lKnee'
  | 'rKnee'
  | 'lAnkle'
  | 'rAnkle';

export type Vec3 = readonly [number, number, number];
export type SkeletonPose = Record<JointName, Vec3>;
export type DemoViewPreset = 'three_quarter' | 'side' | 'front';
export type DemoPropType = 'floor' | 'bar' | 'dip_bars' | 'bench';
export type MuscleZone = 'chest' | 'lats' | 'biceps' | 'triceps' | 'shoulders' | 'forearms' | 'core' | 'legs';
export type DumbbellGripMode = 'horizontal' | 'neutral';
export type FootMode = 'flat' | 'prone_toes' | 'hang';

export interface DemoKeyframe {
  t: number;
  pose: SkeletonPose;
}

export interface LocalizedCues {
  tempo: string;
  muscles: string;
  mistakes: readonly [string, string];
}

export interface ExerciseDemoConfig {
  id: string;
  prop: DemoPropType;
  hasDumbbells: boolean;
  singleRightDumbbell?: boolean;
  gripMode?: DumbbellGripMode;
  footMode: FootMode;
  cycleMs: number;
  centerY: number;
  highlightMuscles: readonly MuscleZone[];
  keyframes: readonly DemoKeyframe[];
  cues: Record<AppLanguage, LocalizedCues>;
}

// Rigid human anatomical constants (meters, Y-up, floor y = 0)
export const ANATOMY = {
  UPPER_ARM: 0.28,
  FOREARM: 0.26,
  THIGH: 0.42,
  CALF: 0.41,
  HIP_HALF_W: 0.115,
  SHOULDER_HALF_W: 0.205,
  ANKLE_FLOOR_Y: 0.06,
  BAR_Y: 2.02,
  DIP_BAR_Y: 0.96,
  BENCH_TOP_Y: 0.45
} as const;

export function computeJointAngleDeg(a: Vec3, b: Vec3, c: Vec3): number {
  const ab = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cb = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
  const lenAB = Math.hypot(ab[0], ab[1], ab[2]);
  const lenCB = Math.hypot(cb[0], cb[1], cb[2]);
  if (lenAB < 1e-6 || lenCB < 1e-6) return 180;
  const dot = (ab[0] * cb[0] + ab[1] * cb[1] + ab[2] * cb[2]) / (lenAB * lenCB);
  return (Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI;
}

/**
 * Analytic 2-bone Inverse Kinematics solver.
 * Guarantees constant bone lengths and prevents anatomical backward elbow/knee bending.
 */
export function solveTwoBoneIK(
  root: Vec3,
  target: Vec3,
  len1: number,
  len2: number,
  poleHint: Vec3
): { mid: Vec3; end: Vec3 } {
  const r = new Vector3(root[0], root[1], root[2]);
  const tgt = new Vector3(target[0], target[1], target[2]);
  const delta = new Vector3().subVectors(tgt, r);
  const rawDist = delta.length();
  const maxReach = len1 + len2 - 0.004;
  const minReach = Math.abs(len1 - len2) + 0.05;
  const dist = Math.max(minReach, Math.min(maxReach, rawDist));

  const dir = rawDist > 1e-6 ? delta.clone().divideScalar(rawDist) : new Vector3(0, -1, 0);
  const end = r.clone().addScaledVector(dir, dist);

  // Law of cosines for bend offset perpendicular to root->target line
  const a = (len1 * len1 - len2 * len2 + dist * dist) / (2 * dist);
  const hSq = Math.max(0, len1 * len1 - a * a);
  const h = Math.sqrt(hSq);

  const pole = new Vector3(poleHint[0], poleHint[1], poleHint[2]).sub(r);
  const perp = pole.addScaledVector(dir, -pole.dot(dir));
  if (perp.lengthSq() < 1e-8) {
    perp.set(0, 0, 1).addScaledVector(dir, -dir.z);
    if (perp.lengthSq() < 1e-8) perp.set(1, 0, 0);
  }
  perp.normalize();

  const mid = r.clone().addScaledVector(dir, a).addScaledVector(perp, h);
  return {
    mid: [mid.x, mid.y, mid.z],
    end: [end.x, end.y, end.z]
  };
}

function buildStandingBase(
  lWrist: Vec3,
  rWrist: Vec3,
  lPole: Vec3,
  rPole: Vec3,
  torsoTiltRad = 0,
  hipPos: readonly [number, number, number] = [0, 0.89, 0],
  kneeZ = 0.05
): SkeletonPose {
  const sinT = Math.sin(torsoTiltRad);
  const cosT = Math.cos(torsoTiltRad);
  const hipY = hipPos[1];
  const hipZ = hipPos[2];

  const spine: Vec3 = [0, hipY + 0.27 * cosT, hipZ + 0.27 * sinT];
  const neck: Vec3 = [0, hipY + 0.54 * cosT, hipZ + 0.54 * sinT];
  const head: Vec3 = [0, neck[1] + 0.17 * cosT + 0.02, neck[2] + 0.17 * sinT + 0.02];
  const shY = neck[1] - 0.04 * cosT;
  const shZ = neck[2] - 0.04 * sinT;
  const lShoulder: Vec3 = [-ANATOMY.SHOULDER_HALF_W, shY, shZ];
  const rShoulder: Vec3 = [ANATOMY.SHOULDER_HALF_W, shY, shZ];

  const lArm = solveTwoBoneIK(lShoulder, lWrist, ANATOMY.UPPER_ARM, ANATOMY.FOREARM, lPole);
  const rArm = solveTwoBoneIK(rShoulder, rWrist, ANATOMY.UPPER_ARM, ANATOMY.FOREARM, rPole);

  const lHip: Vec3 = [-ANATOMY.HIP_HALF_W, hipY, hipZ];
  const rHip: Vec3 = [ANATOMY.HIP_HALF_W, hipY, hipZ];
  const ankleX = 0.14;
  const lAnkleTarget: Vec3 = [-ankleX, ANATOMY.ANKLE_FLOOR_Y, 0];
  const rAnkleTarget: Vec3 = [ankleX, ANATOMY.ANKLE_FLOOR_Y, 0];
  const lLeg = solveTwoBoneIK(lHip, lAnkleTarget, ANATOMY.THIGH, ANATOMY.CALF, [-0.18, hipY * 0.55, kneeZ + 0.45]);
  const rLeg = solveTwoBoneIK(rHip, rAnkleTarget, ANATOMY.THIGH, ANATOMY.CALF, [0.18, hipY * 0.55, kneeZ + 0.45]);

  return {
    head,
    neck,
    spine,
    lShoulder,
    rShoulder,
    lElbow: lArm.mid,
    rElbow: rArm.mid,
    lWrist: lArm.end,
    rWrist: rArm.end,
    lHip,
    rHip,
    lKnee: lLeg.mid,
    rKnee: rLeg.mid,
    lAnkle: lLeg.end,
    rAnkle: rLeg.end
  };
}

function buildPullBarPose(liftY: number, gripX: number, elbowPoleZ: number, elbowPoleX: number): SkeletonPose {
  // Base hang shoulder height at safe taut reach (0.525m < maxReach) so wrists stay 100% locked on BAR_Y
  const dx = Math.max(0, gripX - ANATOMY.SHOULDER_HALF_W);
  const vertSpan = Math.sqrt(Math.max(0.04, 0.525 * 0.525 - dx * dx));
  const baseShY = ANATOMY.BAR_Y - vertSpan;
  const shY = Math.min(ANATOMY.BAR_Y - 0.06, baseShY + liftY);
  const lShoulder: Vec3 = [-ANATOMY.SHOULDER_HALF_W, shY, 0];
  const rShoulder: Vec3 = [ANATOMY.SHOULDER_HALF_W, shY, 0];
  const neck: Vec3 = [0, shY + 0.04, 0];
  const head: Vec3 = [0, neck[1] + 0.17, 0.02];
  const spine: Vec3 = [0, shY - 0.24, 0];
  const hipY = spine[1] - 0.25;
  const lHip: Vec3 = [-ANATOMY.HIP_HALF_W, hipY, 0];
  const rHip: Vec3 = [ANATOMY.HIP_HALF_W, hipY, 0];

  // Slight natural knee tuck when hanging so feet stay well above floor y=0
  const lAnkleTgt: Vec3 = [-0.11, Math.max(0.18, hipY - 0.74), -0.22];
  const rAnkleTgt: Vec3 = [0.11, Math.max(0.18, hipY - 0.74), -0.22];
  const lLeg = solveTwoBoneIK(lHip, lAnkleTgt, ANATOMY.THIGH, ANATOMY.CALF, [-0.12, hipY - 0.35, 0.32]);
  const rLeg = solveTwoBoneIK(rHip, rAnkleTgt, ANATOMY.THIGH, ANATOMY.CALF, [0.12, hipY - 0.35, 0.32]);

  const lWrist: Vec3 = [-gripX, ANATOMY.BAR_Y, 0];
  const rWrist: Vec3 = [gripX, ANATOMY.BAR_Y, 0];
  const lArm = solveTwoBoneIK(lShoulder, lWrist, ANATOMY.UPPER_ARM, ANATOMY.FOREARM, [-elbowPoleX, shY - 0.15, elbowPoleZ]);
  const rArm = solveTwoBoneIK(rShoulder, rWrist, ANATOMY.UPPER_ARM, ANATOMY.FOREARM, [elbowPoleX, shY - 0.15, elbowPoleZ]);

  return {
    head,
    neck,
    spine,
    lShoulder,
    rShoulder,
    lElbow: lArm.mid,
    rElbow: rArm.mid,
    lWrist: lArm.end,
    rWrist: rArm.end,
    lHip,
    rHip,
    lKnee: lLeg.mid,
    rKnee: rLeg.mid,
    lAnkle: lLeg.end,
    rAnkle: rLeg.end
  };
}

function buildDipBarPose(dropY: number, torsoLeanRad: number): SkeletonPose {
  const railX = 0.28;
  const shY = ANATOMY.DIP_BAR_Y + 0.51 - dropY;
  const shZ = 0.04 + dropY * Math.tan(torsoLeanRad) * 1.4;
  const lShoulder: Vec3 = [-0.21, shY, shZ];
  const rShoulder: Vec3 = [0.21, shY, shZ];
  const neck: Vec3 = [0, shY + 0.04, shZ];
  const head: Vec3 = [0, neck[1] + 0.17, shZ + 0.03];

  const hipZ = shZ - 0.50 * Math.sin(torsoLeanRad);
  const hipY = shY - 0.50 * Math.cos(torsoLeanRad);
  const spine: Vec3 = [0, (shY + hipY) * 0.5, (shZ + hipZ) * 0.5];
  const lHip: Vec3 = [-ANATOMY.HIP_HALF_W, hipY, hipZ];
  const rHip: Vec3 = [ANATOMY.HIP_HALF_W, hipY, hipZ];

  const lAnkleTgt: Vec3 = [-0.11, Math.max(0.18, hipY - 0.68), hipZ - 0.30];
  const rAnkleTgt: Vec3 = [0.11, Math.max(0.18, hipY - 0.68), hipZ - 0.30];
  const lLeg = solveTwoBoneIK(lHip, lAnkleTgt, ANATOMY.THIGH, ANATOMY.CALF, [-0.12, hipY - 0.35, hipZ + 0.35]);
  const rLeg = solveTwoBoneIK(rHip, rAnkleTgt, ANATOMY.THIGH, ANATOMY.CALF, [0.12, hipY - 0.35, hipZ + 0.35]);

  // Wrists locked onto parallel bars; elbow pole drives straight backward & slightly outward
  const lWrist: Vec3 = [-railX, ANATOMY.DIP_BAR_Y, 0.02];
  const rWrist: Vec3 = [railX, ANATOMY.DIP_BAR_Y, 0.02];
  const lArm = solveTwoBoneIK(lShoulder, lWrist, ANATOMY.UPPER_ARM, ANATOMY.FOREARM, [-0.36, shY + 0.05, -0.85]);
  const rArm = solveTwoBoneIK(rShoulder, rWrist, ANATOMY.UPPER_ARM, ANATOMY.FOREARM, [0.36, shY + 0.05, -0.85]);

  return {
    head,
    neck,
    spine,
    lShoulder,
    rShoulder,
    lElbow: lArm.mid,
    rElbow: rArm.mid,
    lWrist: lArm.end,
    rWrist: rArm.end,
    lHip,
    rHip,
    lKnee: lLeg.mid,
    rKnee: rLeg.mid,
    lAnkle: lLeg.end,
    rAnkle: rLeg.end
  };
}

function buildPushupPose(pitchRad: number): SkeletonPose {
  // Collinear straight body pivoting cleanly around ankles fixed at floor [±0.11, 0.06, -0.80]
  const ankleZ = -0.78;
  const ankleY = 0.06;
  const c = Math.cos(pitchRad);
  const s = Math.sin(pitchRad);

  const atDist = (d: number): readonly [number, number] => [ankleY + d * s, ankleZ + d * c];
  const [kneeY, kneeZ] = atDist(ANATOMY.CALF);
  const [hipY, hipZ] = atDist(ANATOMY.CALF + ANATOMY.THIGH);
  const [spineY, spineZ] = atDist(ANATOMY.CALF + ANATOMY.THIGH + 0.25);
  const [neckY, neckZ] = atDist(ANATOMY.CALF + ANATOMY.THIGH + 0.51);
  const [headY, headZ] = atDist(ANATOMY.CALF + ANATOMY.THIGH + 0.67);

  const lShoulder: Vec3 = [-ANATOMY.SHOULDER_HALF_W, neckY - 0.02, neckZ - 0.02];
  const rShoulder: Vec3 = [ANATOMY.SHOULDER_HALF_W, neckY - 0.02, neckZ - 0.02];
  // Hands fixed on floor slightly wider than shoulders
  const handZ = ankleZ + (ANATOMY.CALF + ANATOMY.THIGH + 0.49) * Math.cos(0.36);
  const lWrist: Vec3 = [-0.27, 0.04, handZ];
  const rWrist: Vec3 = [0.27, 0.04, handZ];

  // Elbows tuck ~45 deg backward-outward (NEVER flared out 90 deg)
  const lArm = solveTwoBoneIK(lShoulder, lWrist, ANATOMY.UPPER_ARM, ANATOMY.FOREARM, [-0.52, neckY + 0.16, handZ - 0.45]);
  const rArm = solveTwoBoneIK(rShoulder, rWrist, ANATOMY.UPPER_ARM, ANATOMY.FOREARM, [0.52, neckY + 0.16, handZ - 0.45]);

  return {
    head: [0, headY, headZ],
    neck: [0, neckY, neckZ],
    spine: [0, spineY, spineZ],
    lShoulder,
    rShoulder,
    lElbow: lArm.mid,
    rElbow: rArm.mid,
    lWrist: lArm.end,
    rWrist: rArm.end,
    lHip: [-ANATOMY.HIP_HALF_W, hipY, hipZ],
    rHip: [ANATOMY.HIP_HALF_W, hipY, hipZ],
    lKnee: [-ANATOMY.HIP_HALF_W, kneeY, kneeZ],
    rKnee: [ANATOMY.HIP_HALF_W, kneeY, kneeZ],
    lAnkle: [-0.11, ankleY, ankleZ],
    rAnkle: [0.11, ankleY, ankleZ]
  };
}

function buildPlankPose(breathOffset: number): SkeletonPose {
  // Forearms rest horizontally flat on floor (y = 0.045); body straight & parallel above floor
  const ankleZ = -0.82;
  const ankleY = 0.06;
  const shY = 0.325 + breathOffset * 0.5;
  const shZ = 0.44;
  const pitch = Math.atan2(shY - ankleY, shZ - ankleZ);
  const c = Math.cos(pitch);
  const s = Math.sin(pitch);

  const atDist = (d: number): readonly [number, number] => [ankleY + d * s, ankleZ + d * c];
  const [kneeY, kneeZ] = atDist(ANATOMY.CALF);
  const [hipY, hipZ] = atDist(ANATOMY.CALF + ANATOMY.THIGH);
  const [spineY, spineZ] = atDist(ANATOMY.CALF + ANATOMY.THIGH + 0.25);
  const [neckY, neckZ] = atDist(ANATOMY.CALF + ANATOMY.THIGH + 0.51);
  const [headY, headZ] = atDist(ANATOMY.CALF + ANATOMY.THIGH + 0.67);

  return {
    head: [0, headY, headZ],
    neck: [0, neckY, neckZ],
    spine: [0, spineY, spineZ],
    lShoulder: [-0.20, neckY - 0.02, neckZ],
    rShoulder: [0.20, neckY - 0.02, neckZ],
    lElbow: [-0.20, 0.045, neckZ],
    rElbow: [0.20, 0.045, neckZ],
    lWrist: [-0.14, 0.04, neckZ + ANATOMY.FOREARM],
    rWrist: [0.14, 0.04, neckZ + ANATOMY.FOREARM],
    lHip: [-ANATOMY.HIP_HALF_W, hipY, hipZ],
    rHip: [ANATOMY.HIP_HALF_W, hipY, hipZ],
    lKnee: [-ANATOMY.HIP_HALF_W, kneeY, kneeZ],
    rKnee: [ANATOMY.HIP_HALF_W, kneeY, kneeZ],
    lAnkle: [-0.11, ankleY, ankleZ],
    rAnkle: [0.11, ankleY, ankleZ]
  };
}

function buildSitupPose(torsoLiftRad: number): SkeletonPose {
  // Hips seated on mat (y=0.09, z=-0.10), knees flexed ~90 deg, ankles pinned flat on floor
  const hipY = 0.095;
  const hipZ = -0.10;
  const lHip: Vec3 = [-ANATOMY.HIP_HALF_W, hipY, hipZ];
  const rHip: Vec3 = [ANATOMY.HIP_HALF_W, hipY, hipZ];
  const lAnkle: Vec3 = [-0.13, ANATOMY.ANKLE_FLOOR_Y, 0.48];
  const rAnkle: Vec3 = [0.13, ANATOMY.ANKLE_FLOOR_Y, 0.48];
  const lLeg = solveTwoBoneIK(lHip, lAnkle, ANATOMY.THIGH, ANATOMY.CALF, [-0.14, 0.75, 0.20]);
  const rLeg = solveTwoBoneIK(rHip, rAnkle, ANATOMY.THIGH, ANATOMY.CALF, [0.14, 0.75, 0.20]);

  // Torso rotates cleanly from horizontal supine (0 rad -> -Z) upward toward +Y / +Z
  const sinA = Math.sin(torsoLiftRad);
  const cosA = Math.cos(torsoLiftRad);
  const spine: Vec3 = [0, hipY + 0.25 * sinA, hipZ - 0.25 * cosA];
  const neck: Vec3 = [0, hipY + 0.51 * sinA, hipZ - 0.51 * cosA];
  const head: Vec3 = [0, neck[1] + 0.16 * sinA + 0.05 * cosA, neck[2] - 0.16 * cosA + 0.05 * sinA];

  const shY = neck[1] - 0.03 * sinA + 0.02 * cosA;
  const shZ = neck[2] + 0.03 * cosA;
  const lShoulder: Vec3 = [-ANATOMY.SHOULDER_HALF_W, shY, shZ];
  const rShoulder: Vec3 = [ANATOMY.SHOULDER_HALF_W, shY, shZ];

  // Hands lightly beside ears/temples
  const lWrist: Vec3 = [-0.13, head[1] - 0.02, head[2] + 0.03];
  const rWrist: Vec3 = [0.13, head[1] - 0.02, head[2] + 0.03];
  const lArm = solveTwoBoneIK(lShoulder, lWrist, ANATOMY.UPPER_ARM, ANATOMY.FOREARM, [-0.36, shY + 0.18 * cosA, shZ + 0.18 * sinA]);
  const rArm = solveTwoBoneIK(rShoulder, rWrist, ANATOMY.UPPER_ARM, ANATOMY.FOREARM, [0.36, shY + 0.18 * cosA, shZ + 0.18 * sinA]);

  return {
    head,
    neck,
    spine,
    lShoulder,
    rShoulder,
    lElbow: lArm.mid,
    rElbow: rArm.mid,
    lWrist: lArm.end,
    rWrist: rArm.end,
    lHip,
    rHip,
    lKnee: lLeg.mid,
    rKnee: rLeg.mid,
    lAnkle: lLeg.end,
    rAnkle: rLeg.end
  };
}

function buildDumbbellFlyPose(openAngleRad: number): SkeletonPose {
  // Supine on bench (y = 0.52), constant ~155 deg elbow arc opening symmetrically
  const yT = ANATOMY.BENCH_TOP_Y + 0.075;
  const lHip: Vec3 = [-ANATOMY.HIP_HALF_W, yT - 0.01, 0.14];
  const rHip: Vec3 = [ANATOMY.HIP_HALF_W, yT - 0.01, 0.14];
  const lAnkle: Vec3 = [-0.17, ANATOMY.ANKLE_FLOOR_Y, 0.52];
  const rAnkle: Vec3 = [0.17, ANATOMY.ANKLE_FLOOR_Y, 0.52];
  const lLeg = solveTwoBoneIK(lHip, lAnkle, ANATOMY.THIGH, ANATOMY.CALF, [-0.18, yT + 0.15, 0.52]);
  const rLeg = solveTwoBoneIK(rHip, rAnkle, ANATOMY.THIGH, ANATOMY.CALF, [0.18, yT + 0.15, 0.52]);

  const lShoulder: Vec3 = [-ANATOMY.SHOULDER_HALF_W, yT, -0.34];
  const rShoulder: Vec3 = [ANATOMY.SHOULDER_HALF_W, yT, -0.34];

  // Constant arc radius ~0.49m around shoulder pivot
  const armChord = 0.49;
  const wrX = ANATOMY.SHOULDER_HALF_W + armChord * Math.sin(openAngleRad) - (1 - Math.sin(openAngleRad)) * 0.11;
  const wrY = yT + armChord * Math.cos(openAngleRad);
  const lWrist: Vec3 = [-wrX, Math.max(yT - 0.03, wrY), -0.32];
  const rWrist: Vec3 = [wrX, Math.max(yT - 0.03, wrY), -0.32];

  // Pole slightly outward/downward to keep slight 15-20 deg elbow bend
  const lArm = solveTwoBoneIK(lShoulder, lWrist, ANATOMY.UPPER_ARM, ANATOMY.FOREARM, [-0.75, yT - 0.25, -0.34]);
  const rArm = solveTwoBoneIK(rShoulder, rWrist, ANATOMY.UPPER_ARM, ANATOMY.FOREARM, [0.75, yT - 0.25, -0.34]);

  return {
    head: [0, yT + 0.04, -0.54],
    neck: [0, yT, -0.38],
    spine: [0, yT, -0.12],
    lShoulder,
    rShoulder,
    lElbow: lArm.mid,
    rElbow: rArm.mid,
    lWrist: lArm.end,
    rWrist: rArm.end,
    lHip,
    rHip,
    lKnee: lLeg.mid,
    rKnee: rLeg.mid,
    lAnkle: lLeg.end,
    rAnkle: rLeg.end
  };
}

function buildRowPose(pullProgress: number): SkeletonPose {
  // Hinged ~45 deg straight neutral back, left hand braced on bench (y = 0.45)
  const hipPos: readonly [number, number, number] = [0, 0.82, -0.16];
  const tiltRad = 0.92; // ~52 deg flat hinged back
  const sinT = Math.sin(tiltRad);
  const cosT = Math.cos(tiltRad);

  const spine: Vec3 = [0, hipPos[1] + 0.27 * cosT, hipPos[2] + 0.27 * sinT];
  const neck: Vec3 = [0, hipPos[1] + 0.54 * cosT, hipPos[2] + 0.54 * sinT];
  const head: Vec3 = [0, neck[1] + 0.14 * cosT + 0.04, neck[2] + 0.14 * sinT + 0.04];
  const shY = neck[1] - 0.03 * cosT;
  const shZ = neck[2] - 0.03 * sinT;
  const lShoulder: Vec3 = [-ANATOMY.SHOULDER_HALF_W, shY, shZ];
  const rShoulder: Vec3 = [ANATOMY.SHOULDER_HALF_W, shY, shZ];

  const lHip: Vec3 = [-ANATOMY.HIP_HALF_W, hipPos[1], hipPos[2]];
  const rHip: Vec3 = [ANATOMY.HIP_HALF_W, hipPos[1], hipPos[2]];
  const lAnkle: Vec3 = [-0.14, ANATOMY.ANKLE_FLOOR_Y, -0.18];
  const rAnkle: Vec3 = [0.14, ANATOMY.ANKLE_FLOOR_Y, -0.18];
  const lLeg = solveTwoBoneIK(lHip, lAnkle, ANATOMY.THIGH, ANATOMY.CALF, [-0.16, 0.45, 0.35]);
  const rLeg = solveTwoBoneIK(rHip, rAnkle, ANATOMY.THIGH, ANATOMY.CALF, [0.16, 0.45, 0.35]);

  // Left arm braced straight onto bench top
  const lWristTgt: Vec3 = [-0.20, ANATOMY.BENCH_TOP_Y + 0.04, 0.34];
  const lArm = solveTwoBoneIK(lShoulder, lWristTgt, ANATOMY.UPPER_ARM, ANATOMY.FOREARM, [-0.22, 0.72, 0.10]);

  // Right arm rows dumbbell vertically-back toward right hip
  const rWrY = 0.58 + pullProgress * 0.28;
  const rWrZ = 0.26 - pullProgress * 0.22;
  const rWristTgt: Vec3 = [0.22, rWrY, rWrZ];
  const rArm = solveTwoBoneIK(rShoulder, rWristTgt, ANATOMY.UPPER_ARM, ANATOMY.FOREARM, [0.28, 1.15, -0.45]);

  return {
    head,
    neck,
    spine,
    lShoulder,
    rShoulder,
    lElbow: lArm.mid,
    rElbow: rArm.mid,
    lWrist: lArm.end,
    rWrist: rArm.end,
    lHip,
    rHip,
    lKnee: lLeg.mid,
    rKnee: rLeg.mid,
    lAnkle: lLeg.end,
    rAnkle: rLeg.end
  };
}

function buildCurlPose(forearmUpRad: number, widthX = 0.22): SkeletonPose {
  // Upper arm LOCKED strictly vertical beside ribs: shoulder [±0.205, 1.38, 0], elbow [±0.22, 1.10, 0.02]
  const base = buildStandingBase([0, 0, 0], [0, 0, 0], [0, 1, -1], [0, 1, -1]);
  const lEl: Vec3 = [-widthX, base.lShoulder[1] - ANATOMY.UPPER_ARM, 0.02];
  const rEl: Vec3 = [widthX, base.rShoulder[1] - ANATOMY.UPPER_ARM, 0.02];
  // Rotate forearm purely forward (+Z) and up (+Y) around fixed elbow pivot
  const dy = Math.sin(forearmUpRad) * ANATOMY.FOREARM;
  const dz = Math.cos(forearmUpRad) * ANATOMY.FOREARM;
  return {
    ...base,
    lElbow: lEl,
    rElbow: rEl,
    lWrist: [-widthX, lEl[1] + dy, lEl[2] + dz],
    rWrist: [widthX, rEl[1] + dy, rEl[2] + dz]
  };
}

function buildOverheadTricepPose(forearmExtRad: number): SkeletonPose {
  // Upper arm LOCKED overhead pointing straight up beside head
  const base = buildStandingBase([0, 0, 0], [0, 0, 0], [0, 1, 1], [0, 1, 1]);
  const elX = 0.14;
  const elY = base.lShoulder[1] + ANATOMY.UPPER_ARM - 0.02;
  const lEl: Vec3 = [-elX, elY, 0.01];
  const rEl: Vec3 = [elX, elY, 0.01];
  // 0 rad = straight up (+Y), -PI*0.72 = behind neck (-Z, down -Y)
  const dy = Math.cos(forearmExtRad) * ANATOMY.FOREARM;
  const dz = Math.sin(forearmExtRad) * ANATOMY.FOREARM;
  return {
    ...base,
    lElbow: lEl,
    rElbow: rEl,
    lWrist: [-0.08, lEl[1] + dy, lEl[2] + dz],
    rWrist: [0.08, rEl[1] + dy, rEl[2] + dz]
  };
}

function buildWristCurlPose(wristUpOffset: number): SkeletonPose {
  // Seated with forearms resting horizontally forward on bench/thighs; only wrist flexes
  const hipY = 0.51;
  const hipZ = -0.10;
  const lHip: Vec3 = [-ANATOMY.HIP_HALF_W, hipY, hipZ];
  const rHip: Vec3 = [ANATOMY.HIP_HALF_W, hipY, hipZ];
  const lAnkle: Vec3 = [-0.16, ANATOMY.ANKLE_FLOOR_Y, 0.34];
  const rAnkle: Vec3 = [0.16, ANATOMY.ANKLE_FLOOR_Y, 0.34];
  const lLeg = solveTwoBoneIK(lHip, lAnkle, ANATOMY.THIGH, ANATOMY.CALF, [-0.16, 0.72, 0.32]);
  const rLeg = solveTwoBoneIK(rHip, rAnkle, ANATOMY.THIGH, ANATOMY.CALF, [0.16, 0.72, 0.32]);

  const tilt = 0.25;
  const spine: Vec3 = [0, hipY + 0.26 * Math.cos(tilt), hipZ + 0.26 * Math.sin(tilt)];
  const neck: Vec3 = [0, hipY + 0.52 * Math.cos(tilt), hipZ + 0.52 * Math.sin(tilt)];
  const head: Vec3 = [0, neck[1] + 0.16, neck[2] + 0.05];
  const shY = neck[1] - 0.04;
  const shZ = neck[2];
  const lShoulder: Vec3 = [-ANATOMY.SHOULDER_HALF_W, shY, shZ];
  const rShoulder: Vec3 = [ANATOMY.SHOULDER_HALF_W, shY, shZ];

  const elbowZ = 0.22;
  const elbowY = 0.54;
  const lElbow: Vec3 = [-0.17, elbowY, elbowZ];
  const rElbow: Vec3 = [0.17, elbowY, elbowZ];
  const dz = Math.sqrt(Math.max(0.01, ANATOMY.FOREARM * ANATOMY.FOREARM - wristUpOffset * wristUpOffset));

  return {
    head,
    neck,
    spine,
    lShoulder,
    rShoulder,
    lElbow,
    rElbow,
    lWrist: [-0.16, elbowY + wristUpOffset, elbowZ + dz],
    rWrist: [0.16, elbowY + wristUpOffset, elbowZ + dz],
    lHip,
    rHip,
    lKnee: lLeg.mid,
    rKnee: rLeg.mid,
    lAnkle: lLeg.end,
    rAnkle: rLeg.end
  };
}

function buildSquatPose(dropFraction: number): SkeletonPose {
  // Smooth squat: feet pinned at floor, knees track forward over toes, chest upright ~28 deg
  const hipY = 0.89 - dropFraction * 0.39;
  const hipZ = -dropFraction * 0.22;
  const torsoTilt = dropFraction * 0.48;
  const reachFwd = 0.28 + dropFraction * 0.22;
  const wristY = 1.05 - dropFraction * 0.16;
  return buildStandingBase(
    [-0.17, wristY, reachFwd],
    [0.17, wristY, reachFwd],
    [-0.22, wristY - 0.2, 0.1],
    [0.22, wristY - 0.2, 0.1],
    torsoTilt,
    [0, hipY, hipZ],
    0.25 + dropFraction * 0.35
  );
}

const DEMO_CONFIGS: Record<string, ExerciseDemoConfig> = {
  pullup: {
    id: 'pullup',
    prop: 'bar',
    hasDumbbells: false,
    footMode: 'hang',
    cycleMs: 2800,
    centerY: 1.15,
    highlightMuscles: ['lats', 'biceps'],
    keyframes: [
      { t: 0, pose: buildPullBarPose(0.0, 0.36, -0.25, 0.45) },
      { t: 0.42, pose: buildPullBarPose(0.37, 0.36, -0.45, 0.55) },
      { t: 0.56, pose: buildPullBarPose(0.37, 0.36, -0.45, 0.55) },
      { t: 1, pose: buildPullBarPose(0.0, 0.36, -0.25, 0.45) }
    ],
    cues: {
      vi: {
        tempo: 'Kéo 1s • Giữ 0.5s • Hạ 2s',
        muscles: 'Cơ xô (Lats), Lưng trên, Tay trước',
        mistakes: ['Vung chân lấy đà hoặc rụt vai sát tai', 'Không duỗi hết tay ở điểm dưới cùng']
      },
      en: {
        tempo: 'Pull 1s • Pause 0.5s • Lower 2s',
        muscles: 'Latissimus Dorsi, Upper Back, Biceps',
        mistakes: ['Kipping legs or shrugging shoulders', 'Cutting bottom range short before full extension']
      }
    }
  },
  chinup: {
    id: 'chinup',
    prop: 'bar',
    hasDumbbells: false,
    footMode: 'hang',
    cycleMs: 2800,
    centerY: 1.15,
    highlightMuscles: ['biceps', 'lats'],
    keyframes: [
      { t: 0, pose: buildPullBarPose(0.0, 0.20, 0.35, 0.22) },
      { t: 0.42, pose: buildPullBarPose(0.38, 0.20, 0.55, 0.22) },
      { t: 0.56, pose: buildPullBarPose(0.38, 0.20, 0.55, 0.22) },
      { t: 1, pose: buildPullBarPose(0.0, 0.20, 0.35, 0.22) }
    ],
    cues: {
      vi: {
        tempo: 'Kéo 1s • Giữ 0.5s • Hạ 2s',
        muscles: 'Tay trước (Biceps), Cơ xô dưới',
        mistakes: ['Thả rơi tự do khi hạ người xuống', 'Gù lưng trên thay vì mở ngực chạm xà']
      },
      en: {
        tempo: 'Pull 1s • Pause 0.5s • Lower 2s',
        muscles: 'Biceps Brachii, Lower Lats',
        mistakes: ['Dropping rapidly without control', 'Rounding upper back instead of chest to bar']
      }
    }
  },
  dead_hang: {
    id: 'dead_hang',
    prop: 'bar',
    hasDumbbells: false,
    footMode: 'hang',
    cycleMs: 3200,
    centerY: 1.12,
    highlightMuscles: ['forearms', 'shoulders'],
    keyframes: [
      { t: 0, pose: buildPullBarPose(0.0, 0.32, 0.1, 0.28) },
      { t: 0.5, pose: buildPullBarPose(0.025, 0.32, 0.1, 0.28) },
      { t: 1, pose: buildPullBarPose(0.0, 0.32, 0.1, 0.28) }
    ],
    cues: {
      vi: {
        tempo: 'Giữ tĩnh • Thở đều sâu',
        muscles: 'Lực nắm cẳng tay, Vai & Giãn cột sống',
        mistakes: ['Nín thở khi treo xà', 'Để thân người đung đưa mất kiểm soát']
      },
      en: {
        tempo: 'Isometric Hold • Steady Breathing',
        muscles: 'Grip, Forearms, Shoulders, Spine Decompression',
        mistakes: ['Holding breath under bar tension', 'Swinging body excessively']
      }
    }
  },
  dip: {
    id: 'dip',
    prop: 'dip_bars',
    hasDumbbells: false,
    footMode: 'hang',
    cycleMs: 2400,
    centerY: 0.96,
    highlightMuscles: ['triceps', 'chest'],
    keyframes: [
      { t: 0, pose: buildDipBarPose(0.0, 0.08) },
      { t: 0.45, pose: buildDipBarPose(0.30, 0.22) },
      { t: 1, pose: buildDipBarPose(0.0, 0.08) }
    ],
    cues: {
      vi: {
        tempo: 'Hạ xuống 2s • Đẩy thẳng tay 1s',
        muscles: 'Tay sau (Triceps), Ngực dưới, Vai trước',
        mistakes: ['Hạ chưa đủ độ sâu (~90° khuỷu tay)', 'Nhún vai lên cổ thay vì ghì vai xuống chắc']
      },
      en: {
        tempo: 'Descend 2s • Press up 1s',
        muscles: 'Triceps, Lower Chest, Front Delts',
        mistakes: ['Stopping high above 90° elbow bend', 'Letting shoulders shrug toward ears']
      }
    }
  },
  pushup: {
    id: 'pushup',
    prop: 'floor',
    hasDumbbells: false,
    footMode: 'prone_toes',
    cycleMs: 2200,
    centerY: 0.35,
    highlightMuscles: ['chest', 'triceps'],
    keyframes: [
      { t: 0, pose: buildPushupPose(0.36) },
      { t: 0.48, pose: buildPushupPose(0.11) },
      { t: 1, pose: buildPushupPose(0.36) }
    ],
    cues: {
      vi: {
        tempo: 'Xuống 2s • Đẩy lên 1s',
        muscles: 'Ngực (Chest), Vai trước, Tay sau',
        mistakes: ['Võng thắt lưng hoặc nhổng hông cao', 'Bành khuỷu tay 90° dễ đau khớp vai']
      },
      en: {
        tempo: 'Lower 2s • Press up 1s',
        muscles: 'Pectorals, Anterior Delts, Triceps',
        mistakes: ['Letting hips sag or piking glutes up', 'Flaring elbows 90° instead of tucking 45°']
      }
    }
  },
  plank: {
    id: 'plank',
    prop: 'floor',
    hasDumbbells: false,
    footMode: 'prone_toes',
    cycleMs: 3200,
    centerY: 0.28,
    highlightMuscles: ['core', 'shoulders'],
    keyframes: [
      { t: 0, pose: buildPlankPose(0.0) },
      { t: 0.5, pose: buildPlankPose(0.018) },
      { t: 1, pose: buildPlankPose(0.0) }
    ],
    cues: {
      vi: {
        tempo: 'Giữ thân thẳng • Siết bụng & mông',
        muscles: 'Cơ lõi sâu (Core), Cơ bụng ngang, Vai',
        mistakes: ['Võng thắt lưng xuống sàn khi mệt', 'Chổng mông cao quá đường thẳng vai-gót']
      },
      en: {
        tempo: 'Hold straight line • Brace core & glutes',
        muscles: 'Deep Core, Transverse Abdominis, Shoulders',
        mistakes: ['Sinking lower back toward floor', 'Piking hips above shoulder-ankle line']
      }
    }
  },
  situp: {
    id: 'situp',
    prop: 'floor',
    hasDumbbells: false,
    footMode: 'flat',
    cycleMs: 2300,
    centerY: 0.34,
    highlightMuscles: ['core'],
    keyframes: [
      { t: 0, pose: buildSitupPose(0.04) },
      { t: 0.46, pose: buildSitupPose(1.18) },
      { t: 1, pose: buildSitupPose(0.04) }
    ],
    cues: {
      vi: {
        tempo: 'Cuộn lên 1s • Hạ từng đốt sống 2s',
        muscles: 'Cơ bụng thẳng (Rectus Abdominis)',
        mistakes: ['Kéo giật cổ bằng hai tay sau gáy', 'Nhấc bổng bàn chân khỏi mặt sàn']
      },
      en: {
        tempo: 'Crunch up 1s • Lower slowly 2s',
        muscles: 'Rectus Abdominis, Hip Flexors',
        mistakes: ['Yanking neck forward with hands behind head', 'Yanking feet off ground']
      }
    }
  },
  dumbbell_curl: {
    id: 'dumbbell_curl',
    prop: 'floor',
    hasDumbbells: true,
    gripMode: 'horizontal',
    footMode: 'flat',
    cycleMs: 2200,
    centerY: 0.92,
    highlightMuscles: ['biceps'],
    keyframes: [
      { t: 0, pose: buildCurlPose(-1.22, 0.22) },
      { t: 0.45, pose: buildCurlPose(0.95, 0.22) },
      { t: 1, pose: buildCurlPose(-1.22, 0.22) }
    ],
    cues: {
      vi: {
        tempo: 'Cuộn lên 1s • Hạ kiểm soát 2s',
        muscles: 'Bắp tay trước (Biceps Brachii)',
        mistakes: ['Đu đưa lưng dưới lấy đà hất tạ', 'Đưa khuỷu tay trôi ra trước quá nhiều']
      },
      en: {
        tempo: 'Curl 1s • Controlled lower 2s',
        muscles: 'Biceps Brachii',
        mistakes: ['Swinging lower back for momentum', 'Drifting elbows forward past ribcage']
      }
    }
  },
  hammer_curl: {
    id: 'hammer_curl',
    prop: 'floor',
    hasDumbbells: true,
    gripMode: 'neutral',
    footMode: 'flat',
    cycleMs: 2200,
    centerY: 0.92,
    highlightMuscles: ['biceps', 'forearms'],
    keyframes: [
      { t: 0, pose: buildCurlPose(-1.22, 0.20) },
      { t: 0.45, pose: buildCurlPose(0.95, 0.20) },
      { t: 1, pose: buildCurlPose(-1.22, 0.20) }
    ],
    cues: {
      vi: {
        tempo: 'Kéo lên 1s • Hạ chậm 2s',
        muscles: 'Cẳng tay quay (Brachioradialis), Tay trước',
        mistakes: ['Xoay ngửa cổ tay giữa hiệp', 'Thả rơi tạ nhanh không kiểm soát']
      },
      en: {
        tempo: 'Curl 1s • Lower 2s',
        muscles: 'Brachialis, Brachioradialis, Biceps',
        mistakes: ['Supinating wrists mid-rep', 'Dropping weight fast during eccentric phase']
      }
    }
  },
  wrist_curl: {
    id: 'wrist_curl',
    prop: 'bench',
    hasDumbbells: true,
    gripMode: 'horizontal',
    footMode: 'flat',
    cycleMs: 1800,
    centerY: 0.62,
    highlightMuscles: ['forearms'],
    keyframes: [
      { t: 0, pose: buildWristCurlPose(-0.08) },
      { t: 0.45, pose: buildWristCurlPose(0.11) },
      { t: 1, pose: buildWristCurlPose(-0.08) }
    ],
    cues: {
      vi: {
        tempo: 'Gập cổ tay 1s • Duỗi chậm 1.5s',
        muscles: 'Cẳng tay trong (Forearm Flexors)',
        mistakes: ['Nhấc cẳng tay lên khỏi đùi/ghế', 'Dùng tạ quá nặng làm giật khuỷu tay']
      },
      en: {
        tempo: 'Flex 1s • Extend 1.5s',
        muscles: 'Forearm Flexors',
        mistakes: ['Lifting forearms off thighs or bench', 'Using excess weight that pulls elbows']
      }
    }
  },
  overhead_tricep: {
    id: 'overhead_tricep',
    prop: 'floor',
    hasDumbbells: true,
    gripMode: 'horizontal',
    footMode: 'flat',
    cycleMs: 2300,
    centerY: 1.05,
    highlightMuscles: ['triceps'],
    keyframes: [
      { t: 0, pose: buildOverheadTricepPose(-0.05) },
      { t: 0.48, pose: buildOverheadTricepPose(-2.15) },
      { t: 1, pose: buildOverheadTricepPose(-0.05) }
    ],
    cues: {
      vi: {
        tempo: 'Hạ sau gáy 2s • Duỗi đỉnh 1s',
        muscles: 'Đầu dài tay sau (Triceps Long Head)',
        mistakes: ['Khuỷu tay mở rộng hai bên khi mỏi', 'Ưỡn cong lưng dưới để bù biên độ vai']
      },
      en: {
        tempo: 'Lower behind head 2s • Extend 1s',
        muscles: 'Triceps Brachii (Long Head)',
        mistakes: ['Flaring elbows wide under fatigue', 'Hyperextending lower back']
      }
    }
  },
  lateral_raise: {
    id: 'lateral_raise',
    prop: 'floor',
    hasDumbbells: true,
    gripMode: 'neutral',
    footMode: 'flat',
    cycleMs: 2300,
    centerY: 0.96,
    highlightMuscles: ['shoulders'],
    keyframes: [
      { t: 0, pose: buildStandingBase([-0.26, 0.86, 0.08], [0.26, 0.86, 0.08], [-0.28, 1.12, -0.30], [0.28, 1.12, -0.30]) },
      { t: 0.42, pose: buildStandingBase([-0.72, 1.38, 0.12], [0.72, 1.38, 0.12], [-0.50, 1.39, -0.35], [0.50, 1.39, -0.35]) },
      { t: 0.56, pose: buildStandingBase([-0.72, 1.38, 0.12], [0.72, 1.38, 0.12], [-0.50, 1.39, -0.35], [0.50, 1.39, -0.35]) },
      { t: 1, pose: buildStandingBase([-0.26, 0.86, 0.08], [0.26, 0.86, 0.08], [-0.28, 1.12, -0.30], [0.28, 1.12, -0.30]) }
    ],
    cues: {
      vi: {
        tempo: 'Nâng 1s • Giữ 0.5s • Hạ chậm 2s',
        muscles: 'Cơ vai giữa (Lateral Deltoids)',
        mistakes: ['Nhún cầu vai quá cao tạo lực vào cơ thang', 'Giật thân lấy đà hất tạ quá đầu']
      },
      en: {
        tempo: 'Raise 1s • Pause 0.5s • Lower 2s',
        muscles: 'Lateral Deltoids',
        mistakes: ['Shrugging upper traps above ear level', 'Swinging torso and lifting weights too high']
      }
    }
  },
  front_raise: {
    id: 'front_raise',
    prop: 'floor',
    hasDumbbells: true,
    gripMode: 'horizontal',
    footMode: 'flat',
    cycleMs: 2300,
    centerY: 0.96,
    highlightMuscles: ['shoulders'],
    keyframes: [
      { t: 0, pose: buildStandingBase([-0.22, 0.86, 0.12], [0.22, 0.86, 0.12], [-0.24, 1.10, -0.30], [0.24, 1.10, -0.30]) },
      { t: 0.45, pose: buildStandingBase([-0.22, 1.39, 0.52], [0.22, 1.39, 0.52], [-0.24, 1.15, 0.28], [0.24, 1.15, 0.28]) },
      { t: 1, pose: buildStandingBase([-0.22, 0.86, 0.12], [0.22, 0.86, 0.12], [-0.24, 1.10, -0.30], [0.24, 1.10, -0.30]) }
    ],
    cues: {
      vi: {
        tempo: 'Đưa trước 1.5s • Hạ 2s',
        muscles: 'Cơ vai trước (Anterior Deltoids)',
        mistakes: ['Ngả người ra sau khi tạ lên ngang mặt', 'Thả tạ đập xuống đùi không kiểm soát']
      },
      en: {
        tempo: 'Lift front 1.5s • Lower 2s',
        muscles: 'Anterior Deltoids',
        mistakes: ['Leaning backward at top of lift', 'Dropping dumbbells rapidly']
      }
    }
  },
  shoulder_press: {
    id: 'shoulder_press',
    prop: 'floor',
    hasDumbbells: true,
    gripMode: 'horizontal',
    footMode: 'flat',
    cycleMs: 2300,
    centerY: 1.05,
    highlightMuscles: ['shoulders', 'triceps'],
    keyframes: [
      { t: 0, pose: buildStandingBase([-0.33, 1.48, 0.05], [0.33, 1.48, 0.05], [-0.36, 1.16, 0.06], [0.36, 1.16, 0.06]) },
      { t: 0.45, pose: buildStandingBase([-0.17, 1.88, 0.02], [0.17, 1.88, 0.02], [-0.25, 1.62, 0.04], [0.25, 1.62, 0.04]) },
      { t: 1, pose: buildStandingBase([-0.33, 1.48, 0.05], [0.33, 1.48, 0.05], [-0.36, 1.16, 0.06], [0.36, 1.16, 0.06]) }
    ],
    cues: {
      vi: {
        tempo: 'Đẩy qua đầu 1s • Hạ vai 2s',
        muscles: 'Vai trước & giữa, Tay sau',
        mistakes: ['Ưỡn thắt lưng quá mức khi đẩy lên', 'Không hạ tạ xuống ngang tai/vai']
      },
      en: {
        tempo: 'Press overhead 1s • Lower 2s',
        muscles: 'Anterior & Lateral Delts, Triceps',
        mistakes: ['Arching lower back excessively overhead', 'Cutting bottom range above chin level']
      }
    }
  },
  dumbbell_row: {
    id: 'dumbbell_row',
    prop: 'bench',
    hasDumbbells: true,
    singleRightDumbbell: true,
    gripMode: 'neutral',
    footMode: 'flat',
    cycleMs: 2400,
    centerY: 0.72,
    highlightMuscles: ['lats', 'biceps'],
    keyframes: [
      { t: 0, pose: buildRowPose(0.0) },
      { t: 0.44, pose: buildRowPose(1.0) },
      { t: 1, pose: buildRowPose(0.0) }
    ],
    cues: {
      vi: {
        tempo: 'Kéo về hông 1s • Hạ chậm 2s',
        muscles: 'Xô giữa, Lưng giữa (Rhomboids)',
        mistakes: ['Xoay vặn người quá mức để giật tạ', 'Kéo thẳng lên ngực thay vì kéo chéo về hông']
      },
      en: {
        tempo: 'Row to hip 1s • Lower 2s',
        muscles: 'Mid Back, Lats, Rhomboids',
        mistakes: ['Twisting torso aggressively to heave weight', 'Pulling straight up instead of sweeping toward hip']
      }
    }
  },
  dumbbell_fly: {
    id: 'dumbbell_fly',
    prop: 'bench',
    hasDumbbells: true,
    gripMode: 'neutral',
    footMode: 'flat',
    cycleMs: 2600,
    centerY: 0.58,
    highlightMuscles: ['chest', 'shoulders'],
    keyframes: [
      { t: 0, pose: buildDumbbellFlyPose(0.15) },
      { t: 0.48, pose: buildDumbbellFlyPose(1.42) },
      { t: 1, pose: buildDumbbellFlyPose(0.15) }
    ],
    cues: {
      vi: {
        tempo: 'Mở rộng 2s • Siết ngực khép 1s',
        muscles: 'Ngực giữa & rìa ngoài (Pectorals)',
        mistakes: ['Duỗi thẳng tắp khuỷu tay tạo áp lực lên khớp', 'Hạ tạ xuống quá sâu vượt ngang mặt ghế']
      },
      en: {
        tempo: 'Open 2s • Squeeze chest 1s',
        muscles: 'Inner & Outer Pectorals',
        mistakes: ['Locking elbows straight instead of soft 20° bend', 'Dropping dumbbells below torso plane']
      }
    }
  },
  squat: {
    id: 'squat',
    prop: 'floor',
    hasDumbbells: false,
    footMode: 'flat',
    cycleMs: 2500,
    centerY: 0.82,
    highlightMuscles: ['legs'],
    keyframes: [
      { t: 0, pose: buildSquatPose(0.0) },
      { t: 0.48, pose: buildSquatPose(1.0) },
      { t: 1, pose: buildSquatPose(0.0) }
    ],
    cues: {
      vi: {
        tempo: 'Hạ hông 2s • Đạp gót lên 1s',
        muscles: 'Đùi trước (Quads), Mông (Glutes)',
        mistakes: ['Đầu gối sụp vào trong (knee valgus)', 'Nhấc gót chân hoặc gù tròn lưng dưới']
      },
      en: {
        tempo: 'Lower 2s • Drive up 1s',
        muscles: 'Quadriceps, Glutes, Core',
        mistakes: ['Letting knees cave inward', 'Lifting heels or rounding lower spine']
      }
    }
  }
};

export const ALL_BUILTIN_DEMO_IDS: readonly string[] = Object.keys(DEMO_CONFIGS);

export function getExerciseDemoConfig(exerciseId: string, fallbackGroup?: MuscleGroupId): ExerciseDemoConfig {
  if (DEMO_CONFIGS[exerciseId]) return DEMO_CONFIGS[exerciseId];
  const groupMap: Record<MuscleGroupId, string> = {
    back: 'pullup',
    chest: 'pushup',
    biceps: 'dumbbell_curl',
    triceps: 'dip',
    shoulders: 'shoulder_press',
    legs_core: 'squat'
  };
  const fallbackId = fallbackGroup ? groupMap[fallbackGroup] : 'pushup';
  return DEMO_CONFIGS[fallbackId] ?? DEMO_CONFIGS.pushup;
}

export function interpolatePose(keyframes: readonly DemoKeyframe[], phase01: number): SkeletonPose {
  const safePhase = ((phase01 % 1) + 1) % 1;
  if (keyframes.length === 0) return buildSquatPose(0);
  if (keyframes.length === 1) return keyframes[0].pose;

  let prev = keyframes[0];
  let next = keyframes[keyframes.length - 1];
  for (let i = 0; i < keyframes.length - 1; i += 1) {
    if (safePhase >= keyframes[i].t && safePhase <= keyframes[i + 1].t) {
      prev = keyframes[i];
      next = keyframes[i + 1];
      break;
    }
  }

  const span = Math.max(0.0001, next.t - prev.t);
  const linearU = Math.max(0, Math.min(1, (safePhase - prev.t) / span));
  const u = (1 - Math.cos(linearU * Math.PI)) / 2;

  const result = {} as SkeletonPose;
  for (const key of Object.keys(prev.pose) as JointName[]) {
    const a = prev.pose[key];
    const b = next.pose[key];
    result[key] = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
  }
  return result;
}

export const VIEW_PRESETS: Record<DemoViewPreset, { yaw: number; pitch: number }> = {
  three_quarter: { yaw: 0.62, pitch: 0.24 },
  side: { yaw: 1.48, pitch: 0.14 },
  front: { yaw: 0.0, pitch: 0.14 }
};

function toV(v: Vec3): Vector3 {
  return new Vector3(v[0], v[1], v[2]);
}

/**
 * Orient any cylindrical/sculpted limb or torso segment using an explicit orthonormal basis
 * so wide chest/core scaling NEVER twists sideways or flips at +/-Y singularities.
 */
function orientOrthoSegment(
  mesh: Mesh,
  a: Vector3,
  b: Vector3,
  rawRight: Vector3,
  scaleX = 1,
  scaleZ = 1
): void {
  const mid = new Vector3().addVectors(a, b).multiplyScalar(0.5);
  const yAxis = new Vector3().subVectors(b, a);
  const len = Math.max(0.04, yAxis.length());
  yAxis.normalize();

  const zAxis = new Vector3().crossVectors(rawRight, yAxis);
  if (zAxis.lengthSq() < 1e-6) {
    zAxis.set(0, 0, 1).crossVectors(new Vector3(0, 1, 0), yAxis);
    if (zAxis.lengthSq() < 1e-6) zAxis.set(0, 0, 1);
  }
  zAxis.normalize();
  const xAxis = new Vector3().crossVectors(yAxis, zAxis).normalize();

  const basis = new Matrix4().makeBasis(xAxis, yAxis, zAxis);
  mesh.position.copy(mid);
  mesh.quaternion.setFromRotationMatrix(basis);
  mesh.scale.set(scaleX, len, scaleZ);
}

interface DumbbellMesh {
  group: Group;
}

function createDumbbell(metalMat: MeshStandardMaterial, plateMat: MeshStandardMaterial): DumbbellMesh {
  const group = new Group();
  const handle = new Mesh(new CylinderGeometry(0.015, 0.015, 0.22, 12), metalMat);
  handle.rotation.z = Math.PI / 2;
  const pLeft = new Mesh(new CylinderGeometry(0.058, 0.058, 0.042, 6), plateMat);
  pLeft.rotation.z = Math.PI / 2;
  pLeft.position.x = -0.085;
  const pRight = new Mesh(new CylinderGeometry(0.058, 0.058, 0.042, 6), plateMat);
  pRight.rotation.z = Math.PI / 2;
  pRight.position.x = 0.085;
  group.add(handle, pLeft, pRight);
  return { group };
}

function orientDumbbell(
  group: Group,
  wrist: Vector3,
  elbow: Vector3,
  rightRef: Vector3,
  torsoUp: Vector3,
  mode: DumbbellGripMode
): void {
  const fAxis = new Vector3().subVectors(wrist, elbow);
  if (fAxis.lengthSq() < 1e-6) fAxis.set(0, -1, 0);
  fAxis.normalize();

  // Stable orthogonal lateral axis relative to forearm
  let side = rightRef.clone().addScaledVector(fAxis, -rightRef.dot(fAxis));
  if (side.lengthSq() < 1e-4) {
    side = torsoUp.clone().addScaledVector(fAxis, -torsoUp.dot(fAxis));
  }
  if (side.lengthSq() < 1e-4) side.set(0, 0, 1);
  side.normalize();

  const neutralAxis = new Vector3().crossVectors(fAxis, side).normalize();
  const barX = mode === 'horizontal' ? side : neutralAxis;
  const barY = fAxis;
  const barZ = new Vector3().crossVectors(barX, barY).normalize();

  group.position.copy(wrist);
  group.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(barX, barY, barZ));
}

export class ExerciseDemo3dPlayer {
  private canvas: HTMLCanvasElement;
  private renderer: WebGLRenderer | null = null;
  private scene: Scene;
  private camera: PerspectiveCamera;
  private propGroup: Group;
  private dummyMeshGroup: Group;

  private config: ExerciseDemoConfig;
  private yaw = VIEW_PRESETS.three_quarter.yaw;
  private pitch = VIEW_PRESETS.three_quarter.pitch;
  private camRadius = 3.25;
  private speed: 0.5 | 1 = 1;
  private paused = false;
  private phase = 0;
  private lastTs = 0;
  private rafId = 0;
  private frameCount = 0;
  private dragging = false;
  private dragX = 0;
  private dragY = 0;
  private cleanupDrag: (() => void) | null = null;

  private baseBodyMat: MeshStandardMaterial;
  private torsoMat: MeshStandardMaterial;
  private jointMat: MeshStandardMaterial;
  private highlightMat: MeshStandardMaterial;
  private metalMat: MeshStandardMaterial;
  private propPadMat: MeshStandardMaterial;
  private plateMat: MeshStandardMaterial;

  // Anatomical Volumetric Rig (unit cylinders + sphere joint caps = 0 distortion)
  private headMesh: Mesh;
  private neckMesh: Mesh;
  private chestMesh: Mesh;
  private coreMesh: Mesh;
  private pelvisMesh: Mesh;
  private lShoulderCap: Mesh;
  private rShoulderCap: Mesh;
  private lElbowCap: Mesh;
  private rElbowCap: Mesh;
  private lUpperArm: Mesh;
  private rUpperArm: Mesh;
  private lForearm: Mesh;
  private rForearm: Mesh;
  private lHand: Mesh;
  private rHand: Mesh;
  private lHipCap: Mesh;
  private rHipCap: Mesh;
  private lKneeCap: Mesh;
  private rKneeCap: Mesh;
  private lThigh: Mesh;
  private rThigh: Mesh;
  private lCalf: Mesh;
  private rCalf: Mesh;
  private lFoot: Mesh;
  private rFoot: Mesh;
  private lDumb: DumbbellMesh;
  private rDumb: DumbbellMesh;

  constructor(canvas: HTMLCanvasElement, exerciseId: string, fallbackGroup?: MuscleGroupId) {
    this.canvas = canvas;
    this.config = getExerciseDemoConfig(exerciseId, fallbackGroup);
    this.scene = new Scene();
    this.scene.background = new Color(0x070b14);

    const w = canvas.clientWidth || 320;
    const h = canvas.clientHeight || 260;
    this.camera = new PerspectiveCamera(38, w / Math.max(1, h), 0.1, 25);

    this.baseBodyMat = new MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.42, metalness: 0.18 });
    this.torsoMat = new MeshStandardMaterial({ color: 0x64748b, roughness: 0.45, metalness: 0.2 });
    this.jointMat = new MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.25 });
    this.highlightMat = new MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.72,
      roughness: 0.3,
      metalness: 0.16
    });
    this.metalMat = new MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.65 });
    this.propPadMat = new MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.1 });
    this.plateMat = new MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3, metalness: 0.4 });

    const ambient = new AmbientLight(0xdbeafe, 0.7);
    const keyLight = new DirectionalLight(0xfff7ed, 1.45);
    keyLight.position.set(2.5, 4.5, 3.8);
    const rimLight = new DirectionalLight(0x38bdf8, 0.85);
    rimLight.position.set(-3.0, 2.8, -3.5);
    const bounceLight = new PointLight(0xf97316, 0.55, 8);
    bounceLight.position.set(0.5, 1.4, 2.2);
    this.scene.add(ambient, keyLight, rimLight, bounceLight);

    const grid = new GridHelper(3.2, 12, 0x334155, 0x172033);
    this.scene.add(grid);

    this.propGroup = new Group();
    this.dummyMeshGroup = new Group();
    this.scene.add(this.propGroup, this.dummyMeshGroup);

    // Sculpted anatomical unit cylinders (exact height = 1.0) + spheres at all rotating joints
    this.headMesh = new Mesh(new SphereGeometry(0.105, 20, 16), this.baseBodyMat);
    this.neckMesh = new Mesh(new CylinderGeometry(0.044, 0.052, 1, 14), this.baseBodyMat);
    this.chestMesh = new Mesh(new CylinderGeometry(0.165, 0.125, 1, 18), this.torsoMat);
    this.coreMesh = new Mesh(new CylinderGeometry(0.124, 0.112, 1, 16), this.torsoMat);
    this.pelvisMesh = new Mesh(new CylinderGeometry(0.088, 0.088, 1, 14), this.jointMat);

    this.lShoulderCap = new Mesh(new SphereGeometry(0.072, 16, 12), this.baseBodyMat);
    this.rShoulderCap = new Mesh(new SphereGeometry(0.072, 16, 12), this.baseBodyMat);
    this.lElbowCap = new Mesh(new SphereGeometry(0.048, 12, 10), this.jointMat);
    this.rElbowCap = new Mesh(new SphereGeometry(0.048, 12, 10), this.jointMat);
    this.lUpperArm = new Mesh(new CylinderGeometry(0.056, 0.046, 1, 14), this.baseBodyMat);
    this.rUpperArm = new Mesh(new CylinderGeometry(0.056, 0.046, 1, 14), this.baseBodyMat);
    this.lForearm = new Mesh(new CylinderGeometry(0.044, 0.032, 1, 14), this.baseBodyMat);
    this.rForearm = new Mesh(new CylinderGeometry(0.044, 0.032, 1, 14), this.baseBodyMat);
    this.lHand = new Mesh(new SphereGeometry(0.04, 12, 10), this.jointMat);
    this.rHand = new Mesh(new SphereGeometry(0.04, 12, 10), this.jointMat);

    this.lHipCap = new Mesh(new SphereGeometry(0.078, 14, 12), this.jointMat);
    this.rHipCap = new Mesh(new SphereGeometry(0.078, 14, 12), this.jointMat);
    this.lKneeCap = new Mesh(new SphereGeometry(0.06, 12, 10), this.jointMat);
    this.rKneeCap = new Mesh(new SphereGeometry(0.06, 12, 10), this.jointMat);
    this.lThigh = new Mesh(new CylinderGeometry(0.078, 0.06, 1, 14), this.baseBodyMat);
    this.rThigh = new Mesh(new CylinderGeometry(0.078, 0.06, 1, 14), this.baseBodyMat);
    this.lCalf = new Mesh(new CylinderGeometry(0.058, 0.038, 1, 14), this.baseBodyMat);
    this.rCalf = new Mesh(new CylinderGeometry(0.058, 0.038, 1, 14), this.baseBodyMat);
    this.lFoot = new Mesh(new BoxGeometry(0.085, 0.055, 0.19), this.jointMat);
    this.rFoot = new Mesh(new BoxGeometry(0.085, 0.055, 0.19), this.jointMat);

    this.dummyMeshGroup.add(
      this.headMesh,
      this.neckMesh,
      this.chestMesh,
      this.coreMesh,
      this.pelvisMesh,
      this.lShoulderCap,
      this.rShoulderCap,
      this.lElbowCap,
      this.rElbowCap,
      this.lUpperArm,
      this.rUpperArm,
      this.lForearm,
      this.rForearm,
      this.lHand,
      this.rHand,
      this.lHipCap,
      this.rHipCap,
      this.lKneeCap,
      this.rKneeCap,
      this.lThigh,
      this.rThigh,
      this.lCalf,
      this.rCalf,
      this.lFoot,
      this.rFoot
    );

    this.lDumb = createDumbbell(this.metalMat, this.plateMat);
    this.rDumb = createDumbbell(this.metalMat, this.plateMat);
    this.scene.add(this.lDumb.group, this.rDumb.group);

    try {
      this.renderer = new WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true
      });
      this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    } catch {
      this.renderer = null;
    }

    this.applyExerciseSetup();
    this.bindDragRotation();
    this.startLoop();
  }

  public getFrameCount(): number {
    return this.frameCount;
  }

  public setSpeed(speed: 0.5 | 1): void {
    this.speed = speed;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public setViewPreset(preset: DemoViewPreset): void {
    this.yaw = VIEW_PRESETS[preset].yaw;
    this.pitch = VIEW_PRESETS[preset].pitch;
    this.drawCurrentFrame();
  }

  public setExercise(exerciseId: string, fallbackGroup?: MuscleGroupId): void {
    this.config = getExerciseDemoConfig(exerciseId, fallbackGroup);
    this.phase = 0;
    this.applyExerciseSetup();
    this.drawCurrentFrame();
  }

  private applyExerciseSetup(): void {
    const m = new Set<MuscleZone>(this.config.highlightMuscles);
    this.chestMesh.material = m.has('chest') || m.has('lats') ? this.highlightMat : this.torsoMat;
    this.coreMesh.material = m.has('core') || m.has('lats') ? this.highlightMat : this.torsoMat;
    this.lShoulderCap.material = m.has('shoulders') ? this.highlightMat : this.baseBodyMat;
    this.rShoulderCap.material = m.has('shoulders') ? this.highlightMat : this.baseBodyMat;
    const upperArmHL = m.has('biceps') || m.has('triceps');
    this.lUpperArm.material = upperArmHL ? this.highlightMat : this.baseBodyMat;
    this.rUpperArm.material = upperArmHL ? this.highlightMat : this.baseBodyMat;
    const forearmHL = m.has('forearms');
    this.lForearm.material = forearmHL ? this.highlightMat : this.baseBodyMat;
    this.rForearm.material = forearmHL ? this.highlightMat : this.baseBodyMat;
    const legsHL = m.has('legs');
    this.lThigh.material = legsHL ? this.highlightMat : this.baseBodyMat;
    this.rThigh.material = legsHL ? this.highlightMat : this.baseBodyMat;
    this.lCalf.material = legsHL ? this.highlightMat : this.baseBodyMat;
    this.rCalf.material = legsHL ? this.highlightMat : this.baseBodyMat;

    this.lDumb.group.visible = this.config.hasDumbbells && !this.config.singleRightDumbbell;
    this.rDumb.group.visible = this.config.hasDumbbells;

    while (this.propGroup.children.length > 0) {
      this.propGroup.remove(this.propGroup.children[0]);
    }
    if (this.config.prop === 'bar') {
      const topBar = new Mesh(new CylinderGeometry(0.022, 0.022, 1.44, 14), this.metalMat);
      topBar.rotation.z = Math.PI / 2;
      topBar.position.set(0, ANATOMY.BAR_Y, 0);
      const lPost = new Mesh(new CylinderGeometry(0.024, 0.026, ANATOMY.BAR_Y + 0.04, 12), this.metalMat);
      lPost.position.set(-0.7, (ANATOMY.BAR_Y + 0.04) * 0.5, 0);
      const rPost = new Mesh(new CylinderGeometry(0.024, 0.026, ANATOMY.BAR_Y + 0.04, 12), this.metalMat);
      rPost.position.set(0.7, (ANATOMY.BAR_Y + 0.04) * 0.5, 0);
      this.propGroup.add(topBar, lPost, rPost);
    } else if (this.config.prop === 'dip_bars') {
      for (const sx of [-0.28, 0.28]) {
        const rail = new Mesh(new CylinderGeometry(0.022, 0.022, 0.78, 14), this.metalMat);
        rail.rotation.x = Math.PI / 2;
        rail.position.set(sx, ANATOMY.DIP_BAR_Y, 0);
        const legFront = new Mesh(new CylinderGeometry(0.022, 0.024, ANATOMY.DIP_BAR_Y, 10), this.metalMat);
        legFront.position.set(sx, ANATOMY.DIP_BAR_Y * 0.5, -0.34);
        this.propGroup.add(rail, legFront);
      }
    } else if (this.config.prop === 'bench') {
      const cushion = new Mesh(new BoxGeometry(0.34, 0.08, 1.12), this.propPadMat);
      cushion.position.set(0, ANATOMY.BENCH_TOP_Y - 0.04, -0.09);
      const l1 = new Mesh(new CylinderGeometry(0.022, 0.022, ANATOMY.BENCH_TOP_Y - 0.08, 10), this.metalMat);
      l1.position.set(0, (ANATOMY.BENCH_TOP_Y - 0.08) * 0.5, -0.5);
      const l2 = new Mesh(new CylinderGeometry(0.022, 0.022, ANATOMY.BENCH_TOP_Y - 0.08, 10), this.metalMat);
      l2.position.set(0, (ANATOMY.BENCH_TOP_Y - 0.08) * 0.5, 0.35);
      this.propGroup.add(cushion, l1, l2);
    }
  }

  private bindDragRotation(): void {
    const onDown = (e: PointerEvent) => {
      this.dragging = true;
      this.dragX = e.clientX;
      this.dragY = e.clientY;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Optional
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.dragX;
      const dy = e.clientY - this.dragY;
      this.dragX = e.clientX;
      this.dragY = e.clientY;
      this.yaw -= dx * 0.012;
      this.pitch = Math.max(-0.25, Math.min(0.95, this.pitch + dy * 0.008));
      this.drawCurrentFrame();
    };
    const onUp = () => {
      this.dragging = false;
    };

    this.canvas.addEventListener('pointerdown', onDown);
    this.canvas.addEventListener('pointermove', onMove);
    this.canvas.addEventListener('pointerup', onUp);
    this.canvas.addEventListener('pointercancel', onUp);
    this.cleanupDrag = () => {
      this.canvas.removeEventListener('pointerdown', onDown);
      this.canvas.removeEventListener('pointermove', onMove);
      this.canvas.removeEventListener('pointerup', onUp);
      this.canvas.removeEventListener('pointercancel', onUp);
    };
  }

  private startLoop(): void {
    const step = (ts: number) => {
      if (this.lastTs > 0 && !this.paused) {
        const dt = Math.min(64, ts - this.lastTs);
        this.phase = (this.phase + (dt * this.speed) / this.config.cycleMs) % 1;
      }
      this.lastTs = ts;
      this.drawCurrentFrame();
      this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  }

  public drawCurrentFrame(): void {
    const pose = interpolatePose(this.config.keyframes, this.phase);
    const vHead = toV(pose.head);
    const vNeck = toV(pose.neck);
    const vSpine = toV(pose.spine);
    const vLSh = toV(pose.lShoulder);
    const vRSh = toV(pose.rShoulder);
    const vLEl = toV(pose.lElbow);
    const vREl = toV(pose.rElbow);
    const vLWr = toV(pose.lWrist);
    const vRWr = toV(pose.rWrist);
    const vLHip = toV(pose.lHip);
    const vRHip = toV(pose.rHip);
    const vHipMid = new Vector3().addVectors(vLHip, vRHip).multiplyScalar(0.5);
    const vLKnee = toV(pose.lKnee);
    const vRKnee = toV(pose.rKnee);
    const vLAnk = toV(pose.lAnkle);
    const vRAnk = toV(pose.rAnkle);

    const shRight = new Vector3().subVectors(vRSh, vLSh).normalize();
    const hipRight = new Vector3().subVectors(vRHip, vLHip).normalize();
    const torsoUp = new Vector3().subVectors(vNeck, vSpine).normalize();

    this.headMesh.position.copy(vHead);
    orientOrthoSegment(this.neckMesh, vNeck, vHead, shRight, 1, 1);
    orientOrthoSegment(this.chestMesh, vSpine, vNeck, shRight, 1.18, 0.68);
    orientOrthoSegment(this.coreMesh, vHipMid, vSpine, hipRight, 1.06, 0.68);
    orientOrthoSegment(this.pelvisMesh, vLHip, vRHip, new Vector3(0, 1, 0), 0.72, 1.0);

    this.lShoulderCap.position.copy(vLSh);
    this.rShoulderCap.position.copy(vRSh);
    this.lElbowCap.position.copy(vLEl);
    this.rElbowCap.position.copy(vREl);
    orientOrthoSegment(this.lUpperArm, vLSh, vLEl, shRight, 1, 1);
    orientOrthoSegment(this.rUpperArm, vRSh, vREl, shRight, 1, 1);
    orientOrthoSegment(this.lForearm, vLEl, vLWr, shRight, 1, 1);
    orientOrthoSegment(this.rForearm, vREl, vRWr, shRight, 1, 1);
    this.lHand.position.copy(vLWr);
    this.rHand.position.copy(vRWr);

    this.lHipCap.position.copy(vLHip);
    this.rHipCap.position.copy(vRHip);
    this.lKneeCap.position.copy(vLKnee);
    this.rKneeCap.position.copy(vRKnee);
    orientOrthoSegment(this.lThigh, vLHip, vLKnee, hipRight, 1, 1);
    orientOrthoSegment(this.rThigh, vRHip, vRKnee, hipRight, 1, 1);
    orientOrthoSegment(this.lCalf, vLKnee, vLAnk, hipRight, 1, 1);
    orientOrthoSegment(this.rCalf, vRKnee, vRAnk, hipRight, 1, 1);

    // Anatomically grounded feet (flat on floor vs prone toe balance vs free hang)
    const positionFoot = (foot: Mesh, ankle: Vector3, knee: Vector3) => {
      if (this.config.footMode === 'prone_toes') {
        foot.position.set(ankle.x, 0.085, ankle.z - 0.01);
        foot.rotation.set(1.22, 0, 0);
      } else if (this.config.footMode === 'hang') {
        const calfDir = new Vector3().subVectors(ankle, knee).normalize();
        const footTip = ankle.clone().addScaledVector(calfDir, 0.08).add(new Vector3(0, 0, 0.05));
        foot.position.set(footTip.x, Math.max(0.05, footTip.y), footTip.z);
        foot.rotation.set(0.45, 0, 0);
      } else {
        foot.position.set(ankle.x, 0.028, ankle.z + 0.055);
        foot.rotation.set(0, 0, 0);
      }
    };
    positionFoot(this.lFoot, vLAnk, vLKnee);
    positionFoot(this.rFoot, vRAnk, vRKnee);

    const gripMode = this.config.gripMode ?? 'horizontal';
    orientDumbbell(this.lDumb.group, vLWr, vLEl, shRight, torsoUp, gripMode);
    orientDumbbell(this.rDumb.group, vRWr, vREl, shRight, torsoUp, gripMode);

    if (this.renderer) {
      const w = this.canvas.clientWidth || 320;
      const h = this.canvas.clientHeight || 260;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / Math.max(1, h);
      this.camera.updateProjectionMatrix();

      const lookY = this.config.centerY;
      const camX = Math.sin(this.yaw) * Math.cos(this.pitch) * this.camRadius;
      const camY = lookY + Math.sin(this.pitch) * this.camRadius;
      const camZ = Math.cos(this.yaw) * Math.cos(this.pitch) * this.camRadius;
      this.camera.position.set(camX, camY, camZ);
      this.camera.lookAt(0, lookY, 0);
      this.renderer.render(this.scene, this.camera);
    }

    this.frameCount += 1;
  }

  public dispose(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.cleanupDrag?.();
    this.cleanupDrag = null;
    this.renderer?.dispose();
    this.renderer = null;
  }
}

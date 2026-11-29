import { describe, expect, it } from 'vitest';
import {
  ALL_BUILTIN_DEMO_IDS,
  ANATOMY,
  computeJointAngleDeg,
  getExerciseDemoConfig,
  interpolatePose,
  VIEW_PRESETS,
  type DemoKeyframe,
  type JointName
} from '../src/client/exercise-demo-3d';
import { BUILTIN_EXERCISES } from '../src/client/exercises';

describe('exercise-demo-3d biomechanics & kinematics (all 17 exercises)', () => {
  it('covers all 17 built-in exercises with valid highlights, cues, and muscle fallback', () => {
    expect(ALL_BUILTIN_DEMO_IDS).toHaveLength(17);
    for (const ex of BUILTIN_EXERCISES) {
      expect(ALL_BUILTIN_DEMO_IDS).toContain(ex.id);
      const cfg = getExerciseDemoConfig(ex.id, ex.muscleGroup);
      expect(cfg.highlightMuscles.length).toBeGreaterThanOrEqual(1);
      expect(cfg.cues.vi.mistakes).toHaveLength(2);
      expect(cfg.cues.en.mistakes).toHaveLength(2);
    }
    expect(getExerciseDemoConfig('custom_123', 'legs_core').id).toBe('squat');
  });

  it('guarantees zero NaNs, ground clearance, and healthy elbow/knee joint ranges across all frames for all 17 exercises', () => {
    for (const id of ALL_BUILTIN_DEMO_IDS) {
      const cfg = getExerciseDemoConfig(id);
      for (let i = 0; i <= 20; i += 1) {
        const phase = i / 20;
        const pose = interpolatePose(cfg.keyframes, phase);
        for (const jName of Object.keys(pose) as JointName[]) {
          const [x, y, z] = pose[jName];
          expect(Number.isFinite(x), `${id} phase=${phase} ${jName}.x`).toBe(true);
          expect(Number.isFinite(y), `${id} phase=${phase} ${jName}.y`).toBe(true);
          expect(Number.isFinite(z), `${id} phase=${phase} ${jName}.z`).toBe(true);
          expect(y, `${id} phase=${phase} ${jName}.y above floor`).toBeGreaterThanOrEqual(0.02);
        }

        const lElbowDeg = computeJointAngleDeg(pose.lShoulder, pose.lElbow, pose.lWrist);
        const rElbowDeg = computeJointAngleDeg(pose.rShoulder, pose.rElbow, pose.rWrist);
        const lKneeDeg = computeJointAngleDeg(pose.lHip, pose.lKnee, pose.lAnkle);
        const rKneeDeg = computeJointAngleDeg(pose.rHip, pose.rKnee, pose.rAnkle);

        expect(lElbowDeg, `${id} lElbow`).toBeGreaterThanOrEqual(25);
        expect(lElbowDeg, `${id} lElbow`).toBeLessThanOrEqual(180);
        expect(rElbowDeg, `${id} rElbow`).toBeGreaterThanOrEqual(25);
        expect(rElbowDeg, `${id} rElbow`).toBeLessThanOrEqual(180);
        expect(lKneeDeg, `${id} lKnee`).toBeGreaterThanOrEqual(30);
        expect(lKneeDeg, `${id} lKnee`).toBeLessThanOrEqual(180);
        expect(rKneeDeg, `${id} rKnee`).toBeGreaterThanOrEqual(30);
        expect(rKneeDeg, `${id} rKnee`).toBeLessThanOrEqual(180);
      }
    }
  });

  it('pins hands/feet to fixed props and preserves straight line & locked curls', () => {
    // 1. Pull-up / Chin-up / Dead Hang wrists stay locked at ANATOMY.BAR_Y
    for (const barId of ['pullup', 'chinup', 'dead_hang']) {
      const cfg = getExerciseDemoConfig(barId);
      for (let i = 0; i <= 10; i += 1) {
        const pose = interpolatePose(cfg.keyframes, i / 10);
        expect(pose.lWrist[1], `${barId} wrist Y`).toBeCloseTo(ANATOMY.BAR_Y, 2);
        expect(pose.rWrist[1], `${barId} wrist Y`).toBeCloseTo(ANATOMY.BAR_Y, 2);
      }
    }

    // 2. Dip wrists stay locked at ANATOMY.DIP_BAR_Y
    const dipCfg = getExerciseDemoConfig('dip');
    for (let i = 0; i <= 10; i += 1) {
      const pose = interpolatePose(dipCfg.keyframes, i / 10);
      expect(pose.lWrist[1]).toBeCloseTo(ANATOMY.DIP_BAR_Y, 2);
      expect(pose.rWrist[1]).toBeCloseTo(ANATOMY.DIP_BAR_Y, 2);
    }

    // 3. Push-up & Plank preserve collinear straight body (angle ankle-hip-neck ~180 deg) & hands on floor
    for (const proneId of ['pushup', 'plank']) {
      const cfg = getExerciseDemoConfig(proneId);
      for (let i = 0; i <= 10; i += 1) {
        const pose = interpolatePose(cfg.keyframes, i / 10);
        expect(pose.lWrist[1]).toBeLessThanOrEqual(0.06);
        const midHip: readonly [number, number, number] = [0, pose.lHip[1], pose.lHip[2]];
        const midAnkle: readonly [number, number, number] = [0, pose.lAnkle[1], pose.lAnkle[2]];
        const bodyLine = computeJointAngleDeg(midAnkle, midHip, pose.neck);
        expect(bodyLine, `${proneId} body straightness`).toBeGreaterThanOrEqual(170);
      }
    }

    // 4. Bicep Curl & Hammer Curl keep upper-arm elbows pinned stationary
    for (const curlId of ['dumbbell_curl', 'hammer_curl']) {
      const cfg = getExerciseDemoConfig(curlId);
      const start = interpolatePose(cfg.keyframes, 0);
      const peak = interpolatePose(cfg.keyframes, 0.45);
      expect(start.rElbow[1]).toBeCloseTo(peak.rElbow[1], 3);
      expect(start.rElbow[2]).toBeCloseTo(peak.rElbow[2], 3);
      expect(peak.rWrist[1]).toBeGreaterThan(start.rWrist[1]);
    }
  });

  it('handles edge cases and exposes valid camera presets', () => {
    const cfg = getExerciseDemoConfig('dumbbell_curl');
    const wrapped = interpolatePose(cfg.keyframes, 1.0);
    expect(wrapped.rWrist[1]).toBeCloseTo(cfg.keyframes[cfg.keyframes.length - 1].pose.rWrist[1], 4);
    const single: DemoKeyframe[] = [cfg.keyframes[1]];
    expect(interpolatePose(single, 0.5).head[1]).toBe(cfg.keyframes[1].pose.head[1]);
    expect(VIEW_PRESETS.three_quarter.yaw).toBeGreaterThan(0);
    expect(VIEW_PRESETS.side.yaw).toBeGreaterThan(1);
    expect(VIEW_PRESETS.front.yaw).toBe(0);
  });
});

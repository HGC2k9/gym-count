import { describe, expect, it } from 'vitest';
import {
  ALL_BUILTIN_DEMO_IDS,
  getExerciseDemoConfig,
  interpolatePose,
  project3DPoint,
  VIEW_PRESETS,
  type DemoKeyframe
} from '../src/client/exercise-demo';
import { BUILTIN_EXERCISES } from '../src/client/exercises';

describe('exercise-demo 3D vector simulator', () => {
  it('covers all 17 built-in exercises and falls back cleanly by muscle group', () => {
    for (const ex of BUILTIN_EXERCISES) {
      expect(ALL_BUILTIN_DEMO_IDS).toContain(ex.id);
      const cfg = getExerciseDemoConfig(ex.id, ex.muscleGroup);
      expect(cfg.cues.vi.mistakes).toHaveLength(2);
      expect(cfg.cues.en.mistakes).toHaveLength(2);
    }
    expect(getExerciseDemoConfig('custom_123', 'legs_core').id).toBe('squat');
  });

  it('smoothly interpolates 3D joint positions between keyframes using cosine easing', () => {
    const cfg = getExerciseDemoConfig('dumbbell_curl');
    const k0 = cfg.keyframes[0];
    const kPeak = cfg.keyframes[1];
    const start = interpolatePose(cfg.keyframes, k0.t);
    const mid = interpolatePose(cfg.keyframes, (k0.t + kPeak.t) / 2);
    const peak = interpolatePose(cfg.keyframes, kPeak.t);

    expect(start.rWrist[1]).toBeCloseTo(k0.pose.rWrist[1], 4);
    expect(peak.rWrist[1]).toBeCloseTo(kPeak.pose.rWrist[1], 4);
    expect(mid.rWrist[1]).toBeGreaterThan(start.rWrist[1]);
    expect(mid.rWrist[1]).toBeLessThan(peak.rWrist[1]);

    // Handles phase wrap-around and empty/single keyframes safely
    const wrapped = interpolatePose(cfg.keyframes, 1.0);
    expect(wrapped.rWrist[1]).toBeCloseTo(cfg.keyframes[cfg.keyframes.length - 1].pose.rWrist[1], 4);
    const single: DemoKeyframe[] = [kPeak];
    expect(interpolatePose(single, 0.5).head[1]).toBe(kPeak.pose.head[1]);
  });

  it('projects 3D points cleanly across all 3 camera presets', () => {
    const pt: readonly [number, number, number] = [0.3, 1.5, 0.4];
    for (const preset of Object.values(VIEW_PRESETS)) {
      const proj = project3DPoint(pt, preset.yaw, preset.pitch, 160, 125, 110, 0.9);
      expect(Number.isFinite(proj.x)).toBe(true);
      expect(Number.isFinite(proj.y)).toBe(true);
      expect(Number.isFinite(proj.depth)).toBe(true);
      expect(proj.persp).toBeGreaterThan(0);
    }
  });
});

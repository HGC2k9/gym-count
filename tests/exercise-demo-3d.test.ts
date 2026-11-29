import { describe, expect, it } from 'vitest';
import {
  ALL_BUILTIN_DEMO_IDS,
  getExerciseDemoConfig,
  interpolatePose,
  VIEW_PRESETS,
  type DemoKeyframe
} from '../src/client/exercise-demo-3d';
import { BUILTIN_EXERCISES } from '../src/client/exercises';

describe('exercise-demo-3d Volumetric Mannequin simulator', () => {
  it('covers all 17 built-in exercises with muscle highlights and falls back by muscle group', () => {
    for (const ex of BUILTIN_EXERCISES) {
      expect(ALL_BUILTIN_DEMO_IDS).toContain(ex.id);
      const cfg = getExerciseDemoConfig(ex.id, ex.muscleGroup);
      expect(cfg.highlightMuscles.length).toBeGreaterThanOrEqual(1);
      expect(cfg.cues.vi.mistakes).toHaveLength(2);
      expect(cfg.cues.en.mistakes).toHaveLength(2);
    }
    expect(getExerciseDemoConfig('custom_123', 'legs_core').id).toBe('squat');
  });

  it('smoothly interpolates 3D joint positions across exercise keyframes', () => {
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

    const wrapped = interpolatePose(cfg.keyframes, 1.0);
    expect(wrapped.rWrist[1]).toBeCloseTo(cfg.keyframes[cfg.keyframes.length - 1].pose.rWrist[1], 4);

    const single: DemoKeyframe[] = [kPeak];
    expect(interpolatePose(single, 0.5).head[1]).toBe(kPeak.pose.head[1]);
  });

  it('exposes valid camera presets for 3/4, side, and front views', () => {
    expect(VIEW_PRESETS.three_quarter.yaw).toBeGreaterThan(0);
    expect(VIEW_PRESETS.side.yaw).toBeGreaterThan(1);
    expect(VIEW_PRESETS.front.yaw).toBe(0);
  });
});

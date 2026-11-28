import { describe, expect, it } from 'vitest';
import { BUILTIN_EXERCISES, resolveExercise } from '../src/client/exercises';
import { EXERCISE_POSE_CONFIGS } from '../src/client/pose-counter';

describe('BUILTIN_EXERCISES library (v2.1.1)', () => {
  it('excludes the 4 removed exercises and preserves 17 clean internationalized exercises', () => {
    const ids = new Set(BUILTIN_EXERCISES.map((e) => e.id));
    expect(ids.has('diamond_pushup')).toBe(false);
    expect(ids.has('pike_pushup')).toBe(false);
    expect(ids.has('wide_pushup')).toBe(false);
    expect(ids.has('lunge')).toBe(false);

    expect(BUILTIN_EXERCISES).toHaveLength(17);
    expect(BUILTIN_EXERCISES.map((e) => e.name)).toEqual([
      'Bicep Curl',
      'Hammer Curl',
      'Wrist Curl',
      'Dead Hang',
      'Dip',
      'Overhead Tricep Extension',
      'Lateral Raise',
      'Front Raise',
      'Shoulder Press',
      'Pull-up',
      'Chin-up',
      'Dumbbell Row',
      'Push-up',
      'Dumbbell Fly',
      'Squat',
      'Sit-up',
      'Plank'
    ]);
  });

  it('maps every built-in posePreset to a valid RTMPose config and resolves safely', () => {
    for (const ex of BUILTIN_EXERCISES) {
      if (ex.posePreset !== 'manual') {
        expect(EXERCISE_POSE_CONFIGS[ex.posePreset]).toBeDefined();
      }
    }
    expect(resolveExercise('diamond_pushup', []).id).toBe('pullup');
  });
});

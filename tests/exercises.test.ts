import { describe, expect, it } from 'vitest';
import { BUILTIN_EXERCISES, BUILTIN_TEMPLATES, resolveExercise } from '../src/client/exercises';
import { ALL_BUILTIN_DEMO_IDS, getExerciseDemoConfig } from '../src/client/exercise-demo';

describe('BUILTIN_EXERCISES & BUILTIN_TEMPLATES library', () => {
  it('preserves 17 clean internationalized exercises across 6 muscle groups', () => {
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

  it('provides 3D demo configs for every built-in exercise and valid default workout templates', () => {
    expect(ALL_BUILTIN_DEMO_IDS).toHaveLength(17);
    for (const ex of BUILTIN_EXERCISES) {
      const cfg = getExerciseDemoConfig(ex.id, ex.muscleGroup);
      expect(cfg.id).toBe(ex.id);
      expect(cfg.keyframes.length).toBeGreaterThanOrEqual(2);
    }
    expect(resolveExercise('unknown_id', []).id).toBe('pullup');

    expect(BUILTIN_TEMPLATES.length).toBeGreaterThanOrEqual(4);
    for (const tpl of BUILTIN_TEMPLATES) {
      expect(tpl.exerciseIds.length).toBeGreaterThanOrEqual(3);
      for (const exId of tpl.exerciseIds) {
        expect(resolveExercise(exId, []).id).toBe(exId);
      }
    }
  });
});

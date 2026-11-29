import { describe, expect, it } from 'vitest';
import { BUILTIN_EXERCISES, resolveExercise, WEEKDAY_ORDER } from '../src/client/exercises';
import { ALL_BUILTIN_DEMO_IDS, getExerciseDemoConfig } from '../src/client/exercise-demo-3d';

describe('BUILTIN_EXERCISES & WEEKDAY_ORDER', () => {
  it('preserves 17 clean internationalized exercises across 6 muscle groups and 7 weekdays', () => {
    expect(WEEKDAY_ORDER).toEqual(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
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

  it('maps every built-in exercise to a 3D demo config and resolves safely', () => {
    expect(ALL_BUILTIN_DEMO_IDS).toHaveLength(17);
    for (const ex of BUILTIN_EXERCISES) {
      const cfg = getExerciseDemoConfig(ex.id, ex.muscleGroup);
      expect(cfg.id).toBe(ex.id);
      expect(cfg.keyframes.length).toBeGreaterThanOrEqual(2);
    }
    expect(resolveExercise('unknown_id', []).id).toBe('pullup');
  });
});

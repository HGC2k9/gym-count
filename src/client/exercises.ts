import type { ExerciseDefinition } from './types';

export const BUILTIN_EXERCISES: readonly ExerciseDefinition[] = [
  {
    id: 'pullup',
    name: 'Kéo xà',
    subtitle: 'Pull-up',
    posePreset: 'pullup',
    isCustom: false
  },
  {
    id: 'pushup',
    name: 'Chống đẩy',
    subtitle: 'Push-up',
    posePreset: 'pushup',
    isCustom: false
  },
  {
    id: 'dip',
    name: 'Xà kép',
    subtitle: 'Dip',
    posePreset: 'dip',
    isCustom: false
  },
  {
    id: 'situp',
    name: 'Gập bụng',
    subtitle: 'Sit-up',
    posePreset: 'situp',
    isCustom: false
  },
  {
    id: 'squat',
    name: 'Squat',
    subtitle: 'Bodyweight Squat',
    posePreset: 'squat',
    isCustom: false
  }
];

export function resolveExercise(
  id: string,
  customExercises: readonly ExerciseDefinition[]
): ExerciseDefinition {
  return (
    BUILTIN_EXERCISES.find((e) => e.id === id) ??
    customExercises.find((e) => e.id === id) ??
    BUILTIN_EXERCISES[0]
  );
}

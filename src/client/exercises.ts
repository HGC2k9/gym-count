import type { ExerciseDefinition, MuscleGroupId, MuscleGroupMeta } from './types';

export const MUSCLE_GROUPS: readonly MuscleGroupMeta[] = [
  { id: 'back', name: 'Back', shortName: 'Back' },
  { id: 'chest', name: 'Chest', shortName: 'Chest' },
  { id: 'biceps', name: 'Biceps & Forearms', shortName: 'Biceps' },
  { id: 'triceps', name: 'Triceps', shortName: 'Triceps' },
  { id: 'shoulders', name: 'Shoulders', shortName: 'Shoulders' },
  { id: 'legs_core', name: 'Legs & Core', shortName: 'Legs/Core' }
];

export const BUILTIN_EXERCISES: readonly ExerciseDefinition[] = [
  // 1. Biceps & Forearms
  {
    id: 'dumbbell_curl',
    name: 'Bicep Curl',
    subtitle: 'Dumbbell Bicep Curl',
    muscleGroup: 'biceps',
    posePreset: 'curl',
    trackingType: 'reps',
    defaultAim: 40,
    isCustom: false
  },
  {
    id: 'hammer_curl',
    name: 'Hammer Curl',
    subtitle: 'Neutral-Grip Curl',
    muscleGroup: 'biceps',
    posePreset: 'curl',
    trackingType: 'reps',
    defaultAim: 40,
    isCustom: false
  },
  {
    id: 'wrist_curl',
    name: 'Wrist Curl',
    subtitle: 'Forearm Flexion',
    muscleGroup: 'biceps',
    posePreset: 'wrist_curl',
    trackingType: 'reps',
    defaultAim: 50,
    isCustom: false
  },
  {
    id: 'dead_hang',
    name: 'Dead Hang',
    subtitle: 'Isometric Bar Hang (s)',
    muscleGroup: 'biceps',
    posePreset: 'dead_hang',
    trackingType: 'hold',
    defaultAim: 90,
    isCustom: false
  },

  // 2. Triceps
  {
    id: 'dip',
    name: 'Dip',
    subtitle: 'Parallel Bar Dip',
    muscleGroup: 'triceps',
    posePreset: 'dip',
    trackingType: 'reps',
    defaultAim: 40,
    isCustom: false
  },
  {
    id: 'overhead_tricep',
    name: 'Overhead Tricep Extension',
    subtitle: 'Tricep Extension',
    muscleGroup: 'triceps',
    posePreset: 'overhead_tricep',
    trackingType: 'reps',
    defaultAim: 40,
    isCustom: false
  },

  // 3. Shoulders
  {
    id: 'lateral_raise',
    name: 'Lateral Raise',
    subtitle: 'Side Delt Raise',
    muscleGroup: 'shoulders',
    posePreset: 'lateral_raise',
    trackingType: 'reps',
    defaultAim: 45,
    isCustom: false
  },
  {
    id: 'front_raise',
    name: 'Front Raise',
    subtitle: 'Anterior Delt Raise',
    muscleGroup: 'shoulders',
    posePreset: 'front_raise',
    trackingType: 'reps',
    defaultAim: 45,
    isCustom: false
  },
  {
    id: 'shoulder_press',
    name: 'Shoulder Press',
    subtitle: 'Overhead Press',
    muscleGroup: 'shoulders',
    posePreset: 'shoulder_press',
    trackingType: 'reps',
    defaultAim: 40,
    isCustom: false
  },

  // 4. Back
  {
    id: 'pullup',
    name: 'Pull-up',
    subtitle: 'Overhand Vertical Pull',
    muscleGroup: 'back',
    posePreset: 'pullup',
    trackingType: 'reps',
    defaultAim: 30,
    isCustom: false
  },
  {
    id: 'chinup',
    name: 'Chin-up',
    subtitle: 'Underhand Vertical Pull',
    muscleGroup: 'back',
    posePreset: 'pullup',
    trackingType: 'reps',
    defaultAim: 30,
    isCustom: false
  },
  {
    id: 'dumbbell_row',
    name: 'Dumbbell Row',
    subtitle: 'Single-Arm Bent Row',
    muscleGroup: 'back',
    posePreset: 'row',
    trackingType: 'reps',
    defaultAim: 40,
    isCustom: false
  },

  // 5. Chest
  {
    id: 'pushup',
    name: 'Push-up',
    subtitle: 'Standard Horizontal Push',
    muscleGroup: 'chest',
    posePreset: 'pushup',
    trackingType: 'reps',
    defaultAim: 60,
    isCustom: false
  },
  {
    id: 'dumbbell_fly',
    name: 'Dumbbell Fly',
    subtitle: 'Chest Isolation Fly',
    muscleGroup: 'chest',
    posePreset: 'fly',
    trackingType: 'reps',
    defaultAim: 40,
    isCustom: false
  },

  // 6. Legs & Core
  {
    id: 'squat',
    name: 'Squat',
    subtitle: 'Bodyweight Squat',
    muscleGroup: 'legs_core',
    posePreset: 'squat',
    trackingType: 'reps',
    defaultAim: 60,
    isCustom: false
  },
  {
    id: 'situp',
    name: 'Sit-up',
    subtitle: 'Core Crunch / Sit-up',
    muscleGroup: 'legs_core',
    posePreset: 'situp',
    trackingType: 'reps',
    defaultAim: 60,
    isCustom: false
  },
  {
    id: 'plank',
    name: 'Plank',
    subtitle: 'Isometric Core Hold (s)',
    muscleGroup: 'legs_core',
    posePreset: 'plank',
    trackingType: 'hold',
    defaultAim: 120,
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
    BUILTIN_EXERCISES.find((e) => e.id === 'pullup') ??
    BUILTIN_EXERCISES[0]
  );
}

export function getExercisesByGroup(
  groupId: MuscleGroupId | 'all',
  customExercises: readonly ExerciseDefinition[]
): ExerciseDefinition[] {
  const all = [...BUILTIN_EXERCISES, ...customExercises];
  return groupId === 'all' ? all : all.filter((e) => e.muscleGroup === groupId);
}

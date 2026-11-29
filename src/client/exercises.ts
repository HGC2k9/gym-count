import type { ExerciseDefinition, MuscleGroupId, MuscleGroupMeta, WorkoutTemplate } from './types';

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
    trackingType: 'reps',
    defaultAim: 40,
    isCustom: false
  },
  {
    id: 'hammer_curl',
    name: 'Hammer Curl',
    subtitle: 'Neutral-Grip Curl',
    muscleGroup: 'biceps',
    trackingType: 'reps',
    defaultAim: 40,
    isCustom: false
  },
  {
    id: 'wrist_curl',
    name: 'Wrist Curl',
    subtitle: 'Forearm Flexion',
    muscleGroup: 'biceps',
    trackingType: 'reps',
    defaultAim: 50,
    isCustom: false
  },
  {
    id: 'dead_hang',
    name: 'Dead Hang',
    subtitle: 'Isometric Bar Hang (s)',
    muscleGroup: 'biceps',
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
    trackingType: 'reps',
    defaultAim: 40,
    isCustom: false
  },
  {
    id: 'overhead_tricep',
    name: 'Overhead Tricep Extension',
    subtitle: 'Tricep Extension',
    muscleGroup: 'triceps',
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
    trackingType: 'reps',
    defaultAim: 45,
    isCustom: false
  },
  {
    id: 'front_raise',
    name: 'Front Raise',
    subtitle: 'Anterior Delt Raise',
    muscleGroup: 'shoulders',
    trackingType: 'reps',
    defaultAim: 45,
    isCustom: false
  },
  {
    id: 'shoulder_press',
    name: 'Shoulder Press',
    subtitle: 'Overhead Press',
    muscleGroup: 'shoulders',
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
    trackingType: 'reps',
    defaultAim: 30,
    isCustom: false
  },
  {
    id: 'chinup',
    name: 'Chin-up',
    subtitle: 'Underhand Vertical Pull',
    muscleGroup: 'back',
    trackingType: 'reps',
    defaultAim: 30,
    isCustom: false
  },
  {
    id: 'dumbbell_row',
    name: 'Dumbbell Row',
    subtitle: 'Single-Arm Bent Row',
    muscleGroup: 'back',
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
    trackingType: 'reps',
    defaultAim: 60,
    isCustom: false
  },
  {
    id: 'dumbbell_fly',
    name: 'Dumbbell Fly',
    subtitle: 'Chest Isolation Fly',
    muscleGroup: 'chest',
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
    trackingType: 'reps',
    defaultAim: 60,
    isCustom: false
  },
  {
    id: 'situp',
    name: 'Sit-up',
    subtitle: 'Core Crunch / Sit-up',
    muscleGroup: 'legs_core',
    trackingType: 'reps',
    defaultAim: 60,
    isCustom: false
  },
  {
    id: 'plank',
    name: 'Plank',
    subtitle: 'Isometric Core Hold (s)',
    muscleGroup: 'legs_core',
    trackingType: 'hold',
    defaultAim: 120,
    isCustom: false
  }
];

export const BUILTIN_TEMPLATES: readonly WorkoutTemplate[] = [
  {
    id: 'tpl_push',
    name: 'Đẩy (Push)',
    nameEn: 'Push',
    exerciseIds: ['pushup', 'dip', 'shoulder_press', 'lateral_raise', 'overhead_tricep'],
    isCustom: false
  },
  {
    id: 'tpl_pull',
    name: 'Kéo (Pull)',
    nameEn: 'Pull',
    exerciseIds: ['pullup', 'chinup', 'dumbbell_row', 'dumbbell_curl', 'hammer_curl'],
    isCustom: false
  },
  {
    id: 'tpl_legs_core',
    name: 'Chân & Bụng',
    nameEn: 'Legs & Core',
    exerciseIds: ['squat', 'situp', 'plank', 'dead_hang'],
    isCustom: false
  },
  {
    id: 'tpl_full_body',
    name: 'Toàn thân (Full Body)',
    nameEn: 'Full Body',
    exerciseIds: ['pullup', 'pushup', 'squat', 'shoulder_press', 'plank'],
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

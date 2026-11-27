import type { ExerciseDefinition, MuscleGroupId, MuscleGroupMeta } from './types';

export const MUSCLE_GROUPS: readonly MuscleGroupMeta[] = [
  { id: 'back', name: 'Lưng', shortName: 'Lưng' },
  { id: 'chest', name: 'Ngực', shortName: 'Ngực' },
  { id: 'biceps', name: 'Tay trước & Cẳng tay', shortName: 'Tay trước' },
  { id: 'triceps', name: 'Tay sau', shortName: 'Tay sau' },
  { id: 'shoulders', name: 'Vai', shortName: 'Vai' },
  { id: 'legs_core', name: 'Chân & Bụng', shortName: 'Chân/Bụng' }
];

export const BUILTIN_EXERCISES: readonly ExerciseDefinition[] = [
  // 1. Tay trước & Cẳng tay
  {
    id: 'dumbbell_curl',
    name: 'Gập tạ đơn',
    subtitle: 'Dumbbell Curl',
    muscleGroup: 'biceps',
    posePreset: 'curl',
    trackingType: 'reps',
    defaultAim: 40,
    isCustom: false
  },
  {
    id: 'hammer_curl',
    name: 'Gập tạ búa',
    subtitle: 'Hammer Curl',
    muscleGroup: 'biceps',
    posePreset: 'curl',
    trackingType: 'reps',
    defaultAim: 40,
    isCustom: false
  },
  {
    id: 'wrist_curl',
    name: 'Cuốn cổ tay',
    subtitle: 'Wrist Curl',
    muscleGroup: 'biceps',
    posePreset: 'wrist_curl',
    trackingType: 'reps',
    defaultAim: 50,
    isCustom: false
  },
  {
    id: 'dead_hang',
    name: 'Treo xà tĩnh',
    subtitle: 'Dead Hang (giây)',
    muscleGroup: 'biceps',
    posePreset: 'dead_hang',
    trackingType: 'hold',
    defaultAim: 90,
    isCustom: false
  },

  // 2. Tay sau
  {
    id: 'dip',
    name: 'Xà kép',
    subtitle: 'Dip',
    muscleGroup: 'triceps',
    posePreset: 'dip',
    trackingType: 'reps',
    defaultAim: 40,
    isCustom: false
  },
  {
    id: 'diamond_pushup',
    name: 'Chống đẩy kim cương',
    subtitle: 'Diamond Push-up',
    muscleGroup: 'triceps',
    posePreset: 'pushup',
    trackingType: 'reps',
    defaultAim: 45,
    isCustom: false
  },
  {
    id: 'overhead_tricep',
    name: 'Đẩy tạ sau đầu',
    subtitle: 'Overhead Tricep Extension',
    muscleGroup: 'triceps',
    posePreset: 'overhead_tricep',
    trackingType: 'reps',
    defaultAim: 40,
    isCustom: false
  },

  // 3. Vai
  {
    id: 'lateral_raise',
    name: 'Nâng tạ ngang',
    subtitle: 'Lateral Raise',
    muscleGroup: 'shoulders',
    posePreset: 'lateral_raise',
    trackingType: 'reps',
    defaultAim: 45,
    isCustom: false
  },
  {
    id: 'front_raise',
    name: 'Nâng tạ trước',
    subtitle: 'Front Raise',
    muscleGroup: 'shoulders',
    posePreset: 'front_raise',
    trackingType: 'reps',
    defaultAim: 45,
    isCustom: false
  },
  {
    id: 'shoulder_press',
    name: 'Đẩy tạ qua đầu',
    subtitle: 'Shoulder Press',
    muscleGroup: 'shoulders',
    posePreset: 'shoulder_press',
    trackingType: 'reps',
    defaultAim: 40,
    isCustom: false
  },
  {
    id: 'pike_pushup',
    name: 'Chống đẩy dốc đầu',
    subtitle: 'Pike Push-up',
    muscleGroup: 'shoulders',
    posePreset: 'pike_pushup',
    trackingType: 'reps',
    defaultAim: 30,
    isCustom: false
  },

  // 4. Lưng
  {
    id: 'pullup',
    name: 'Kéo xà đơn',
    subtitle: 'Pull-up',
    muscleGroup: 'back',
    posePreset: 'pullup',
    trackingType: 'reps',
    defaultAim: 30,
    isCustom: false
  },
  {
    id: 'chinup',
    name: 'Kéo xà ngược tay',
    subtitle: 'Chin-up',
    muscleGroup: 'back',
    posePreset: 'pullup',
    trackingType: 'reps',
    defaultAim: 30,
    isCustom: false
  },
  {
    id: 'dumbbell_row',
    name: 'Kéo tạ đơn một tay',
    subtitle: 'Dumbbell Row',
    muscleGroup: 'back',
    posePreset: 'row',
    trackingType: 'reps',
    defaultAim: 40,
    isCustom: false
  },

  // 5. Ngực
  {
    id: 'pushup',
    name: 'Chống đẩy chuẩn',
    subtitle: 'Push-up',
    muscleGroup: 'chest',
    posePreset: 'pushup',
    trackingType: 'reps',
    defaultAim: 60,
    isCustom: false
  },
  {
    id: 'wide_pushup',
    name: 'Chống đẩy rộng tay',
    subtitle: 'Wide Push-up',
    muscleGroup: 'chest',
    posePreset: 'pushup',
    trackingType: 'reps',
    defaultAim: 60,
    isCustom: false
  },
  {
    id: 'dumbbell_fly',
    name: 'Ép tạ nằm',
    subtitle: 'Dumbbell Fly',
    muscleGroup: 'chest',
    posePreset: 'fly',
    trackingType: 'reps',
    defaultAim: 40,
    isCustom: false
  },

  // 6. Chân & Bụng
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
    id: 'lunge',
    name: 'Chùng chân',
    subtitle: 'Lunge',
    muscleGroup: 'legs_core',
    posePreset: 'lunge',
    trackingType: 'reps',
    defaultAim: 40,
    isCustom: false
  },
  {
    id: 'situp',
    name: 'Gập bụng',
    subtitle: 'Sit-up / Crunch',
    muscleGroup: 'legs_core',
    posePreset: 'situp',
    trackingType: 'reps',
    defaultAim: 60,
    isCustom: false
  },
  {
    id: 'plank',
    name: 'Plank',
    subtitle: 'Isometric Plank (giây)',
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
    BUILTIN_EXERCISES[11]
  );
}

export function getExercisesByGroup(
  groupId: MuscleGroupId | 'all',
  customExercises: readonly ExerciseDefinition[]
): ExerciseDefinition[] {
  const all = [...BUILTIN_EXERCISES, ...customExercises];
  return groupId === 'all' ? all : all.filter((e) => e.muscleGroup === groupId);
}

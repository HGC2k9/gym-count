export type MuscleGroupId =
  | 'biceps'
  | 'triceps'
  | 'shoulders'
  | 'back'
  | 'chest'
  | 'legs_core';

export type BuiltinPosePreset =
  | 'pullup'
  | 'dip'
  | 'pushup'
  | 'pike_pushup'
  | 'curl'
  | 'wrist_curl'
  | 'overhead_tricep'
  | 'lateral_raise'
  | 'front_raise'
  | 'shoulder_press'
  | 'row'
  | 'fly'
  | 'squat'
  | 'lunge'
  | 'situp'
  | 'plank'
  | 'dead_hang';

export type PosePresetId = BuiltinPosePreset | 'manual';
export type TrackingType = 'reps' | 'hold';

export interface MuscleGroupMeta {
  id: MuscleGroupId;
  name: string;
  shortName: string;
}

export interface ExerciseDefinition {
  id: string;
  name: string;
  subtitle: string;
  muscleGroup: MuscleGroupId;
  posePreset: PosePresetId;
  trackingType: TrackingType;
  defaultAim: number;
  isCustom: boolean;
}

export const WEIGHT_TAGS = [
  'Bodyweight',
  '+5kg',
  '+10kg',
  '+15kg',
  'Dây kháng lực'
] as const;

export interface WorkoutSet {
  id: string;
  exerciseId: string;
  /** Number of reps or hold duration in seconds for isometric exercises */
  reps: number;
  timestamp: number;
  /** Local calendar date key YYYY-MM-DD */
  dateKey: string;
  source: 'manual' | 'ai' | 'repeat';
  tag?: string;
}

export interface ProgressPhotoEntry {
  id: string;
  dateKey: string;
  timestamp: number;
  fileName: string;
  mimeType: string;
  weightKg?: number;
  note?: string;
  totalRepsThatDay: number;
  /** Inline compressed fallback for non-native Web / JSON export portability */
  inlineDataUrl?: string;
}

export interface AppSettings {
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  autoStartRestTimer: boolean;
  restPresetSec: 60 | 90 | 120;
  setupDelaySec: 0 | 3 | 5 | 10;
  volumeShortcutEnabled: boolean;
  dailyReminderEnabled: boolean;
  dailyReminderHour: number;
  dailyReminderMinute: number;
  otaAutoCheck: boolean;
  otaBaseUrl: string;
}

export interface DailySeriesPoint {
  dateKey: string;
  label: string;
  totalReps: number;
  setCount: number;
}

export interface HeatmapDay {
  dateKey: string;
  dayOfMonth: number;
  totalReps: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface BackupPayload {
  schemaVersion: 2;
  exportedAt: string;
  sets: WorkoutSet[];
  customExercises: ExerciseDefinition[];
  aims: Record<string, number>;
  settings: AppSettings;
  photos: ProgressPhotoEntry[];
}

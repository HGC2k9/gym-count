export type MuscleGroupId =
  | 'biceps'
  | 'triceps'
  | 'shoulders'
  | 'back'
  | 'chest'
  | 'legs_core';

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
  trackingType: TrackingType;
  defaultAim: number;
  isCustom: boolean;
}

export interface WorkoutSet {
  id: string;
  exerciseId: string;
  /** Number of reps or hold duration in seconds for isometric exercises */
  reps: number;
  timestamp: number;
  /** Local calendar date key YYYY-MM-DD */
  dateKey: string;
  source: 'manual' | 'repeat' | 'ai';
}

export interface ProgressPhotoEntry {
  id: string;
  dateKey: string;
  timestamp: number;
  fileName: string;
  mimeType: string;
  totalRepsThatDay: number;
  /** Inline compressed fallback for non-native Web / JSON export portability */
  inlineDataUrl?: string;
}

export type WeekdayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export interface WeekdayPlan {
  isRestDay: boolean;
  exerciseIds: string[];
}

export type WeeklySchedule = Record<WeekdayKey, WeekdayPlan>;

export type AppLanguage = 'vi' | 'en';

export interface AppSettings {
  language: AppLanguage;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  autoStartRestTimer: boolean;
  restPresetSec: 60 | 90 | 120;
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
  isPad?: boolean;
  isRestDay?: boolean;
}

export interface BackupPayload {
  schemaVersion: 2;
  exportedAt: string;
  sets: WorkoutSet[];
  customExercises: ExerciseDefinition[];
  aims: Record<string, number>;
  settings: AppSettings;
  photos: ProgressPhotoEntry[];
  restDates?: string[];
  weeklySchedule?: WeeklySchedule;
}

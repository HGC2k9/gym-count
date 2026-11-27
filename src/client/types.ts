export type BuiltinPosePreset = 'pullup' | 'pushup' | 'dip' | 'situp' | 'squat';
export type PosePresetId = BuiltinPosePreset | 'manual';

export interface ExerciseDefinition {
  id: string;
  name: string;
  subtitle: string;
  posePreset: PosePresetId;
  isCustom: boolean;
}

export interface WorkoutSet {
  id: string;
  exerciseId: string;
  reps: number;
  timestamp: number;
  /** Local calendar date key YYYY-MM-DD */
  dateKey: string;
  source: 'manual' | 'ai' | 'repeat';
}

export interface AppSettings {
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

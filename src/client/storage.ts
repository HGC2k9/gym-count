import { Preferences } from '@capacitor/preferences';
import type { AppSettings, DailySeriesPoint, ExerciseDefinition, WorkoutSet } from './types';

export const STORAGE_KEYS = {
  SETS: 'gymcount.sets.v1',
  CUSTOM_EXERCISES: 'gymcount.custom_exercises.v1',
  SETTINGS: 'gymcount.settings.v1'
} as const;

export interface PreferencesAdapter {
  get(opts: { key: string }): Promise<{ value: string | null }>;
  set(opts: { key: string; value: string }): Promise<void>;
}

export interface PersistedState {
  sets: WorkoutSet[];
  customExercises: ExerciseDefinition[];
  settings: AppSettings;
}

export function getDefaultSettings(): AppSettings {
  const defaultOta = typeof __OTA_BASE_URL__ === 'string' ? __OTA_BASE_URL__ : '';
  return {
    soundEnabled: true,
    hapticsEnabled: true,
    autoStartRestTimer: true,
    restPresetSec: 90,
    dailyReminderEnabled: false,
    dailyReminderHour: 18,
    dailyReminderMinute: 0,
    otaAutoCheck: true,
    otaBaseUrl: defaultOta
  };
}

export function toLocalDateKey(ts = Date.now()): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function readLocalCache(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeLocalCache(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage quota errors
  }
}

/** Synchronous 0ms snapshot from localStorage cache for instant initial paint. */
export function loadSyncSnapshot(): PersistedState {
  const defaults = getDefaultSettings();
  const sets = safeParse<WorkoutSet[]>(readLocalCache(STORAGE_KEYS.SETS), []);
  const customExercises = safeParse<ExerciseDefinition[]>(
    readLocalCache(STORAGE_KEYS.CUSTOM_EXERCISES),
    []
  );
  const savedSettings = safeParse<Partial<AppSettings>>(
    readLocalCache(STORAGE_KEYS.SETTINGS),
    {}
  );
  return {
    sets: Array.isArray(sets) ? sets : [],
    customExercises: Array.isArray(customExercises) ? customExercises : [],
    settings: {
      ...defaults,
      ...savedSettings,
      otaBaseUrl: savedSettings.otaBaseUrl || defaults.otaBaseUrl
    }
  };
}

/** Hydrate from native Capacitor Preferences (source of truth on iOS) and sync cache. */
export async function hydrateFromPreferences(
  prefs: PreferencesAdapter = Preferences
): Promise<PersistedState> {
  const sync = loadSyncSnapshot();
  try {
    const [setsRes, exRes, settingsRes] = await Promise.all([
      prefs.get({ key: STORAGE_KEYS.SETS }),
      prefs.get({ key: STORAGE_KEYS.CUSTOM_EXERCISES }),
      prefs.get({ key: STORAGE_KEYS.SETTINGS })
    ]);

    const sets = setsRes.value ? safeParse<WorkoutSet[]>(setsRes.value, sync.sets) : sync.sets;
    const customExercises = exRes.value
      ? safeParse<ExerciseDefinition[]>(exRes.value, sync.customExercises)
      : sync.customExercises;
    const savedSettings = settingsRes.value
      ? safeParse<Partial<AppSettings>>(settingsRes.value, {})
      : {};

    const defaults = getDefaultSettings();
    const state: PersistedState = {
      sets: Array.isArray(sets) ? sets : [],
      customExercises: Array.isArray(customExercises) ? customExercises : [],
      settings: {
        ...defaults,
        ...sync.settings,
        ...savedSettings,
        otaBaseUrl: savedSettings.otaBaseUrl || sync.settings.otaBaseUrl || defaults.otaBaseUrl
      }
    };

    writeLocalCache(STORAGE_KEYS.SETS, JSON.stringify(state.sets));
    writeLocalCache(STORAGE_KEYS.CUSTOM_EXERCISES, JSON.stringify(state.customExercises));
    writeLocalCache(STORAGE_KEYS.SETTINGS, JSON.stringify(state.settings));
    return state;
  } catch {
    return sync;
  }
}

export async function saveSets(
  sets: WorkoutSet[],
  prefs: PreferencesAdapter = Preferences
): Promise<void> {
  const raw = JSON.stringify(sets);
  writeLocalCache(STORAGE_KEYS.SETS, raw);
  await prefs.set({ key: STORAGE_KEYS.SETS, value: raw }).catch(() => {});
}

export async function saveCustomExercises(
  exercises: ExerciseDefinition[],
  prefs: PreferencesAdapter = Preferences
): Promise<void> {
  const raw = JSON.stringify(exercises);
  writeLocalCache(STORAGE_KEYS.CUSTOM_EXERCISES, raw);
  await prefs.set({ key: STORAGE_KEYS.CUSTOM_EXERCISES, value: raw }).catch(() => {});
}

export async function saveSettings(
  settings: AppSettings,
  prefs: PreferencesAdapter = Preferences
): Promise<void> {
  const raw = JSON.stringify(settings);
  writeLocalCache(STORAGE_KEYS.SETTINGS, raw);
  await prefs.set({ key: STORAGE_KEYS.SETTINGS, value: raw }).catch(() => {});
}

export function createWorkoutSet(
  exerciseId: string,
  reps: number,
  source: WorkoutSet['source'] = 'manual',
  nowMs = Date.now()
): WorkoutSet {
  const safeReps = Math.max(1, Math.round(reps));
  return {
    id: `set_${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
    exerciseId,
    reps: safeReps,
    timestamp: nowMs,
    dateKey: toLocalDateKey(nowMs),
    source
  };
}

export function getTodaySets(
  sets: readonly WorkoutSet[],
  nowMs = Date.now(),
  exerciseId?: string
): WorkoutSet[] {
  const today = toLocalDateKey(nowMs);
  return sets
    .filter((s) => s.dateKey === today && (!exerciseId || s.exerciseId === exerciseId))
    .sort((a, b) => b.timestamp - a.timestamp);
}

export function getTodayTotalReps(
  sets: readonly WorkoutSet[],
  nowMs = Date.now(),
  exerciseId?: string
): number {
  return getTodaySets(sets, nowMs, exerciseId).reduce((sum, s) => sum + s.reps, 0);
}

export function getExercisePR(sets: readonly WorkoutSet[], exerciseId: string): number {
  let max = 0;
  for (const s of sets) {
    if (s.exerciseId === exerciseId && s.reps > max) max = s.reps;
  }
  return max;
}

const WEEKDAY_VI = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;

export function getLast7DaysSeries(
  sets: readonly WorkoutSet[],
  nowMs = Date.now(),
  exerciseId?: string
): DailySeriesPoint[] {
  const points: DailySeriesPoint[] = [];
  const byDay = new Map<string, { reps: number; count: number }>();

  for (const s of sets) {
    if (exerciseId && s.exerciseId !== exerciseId) continue;
    const prev = byDay.get(s.dateKey) ?? { reps: 0, count: 0 };
    prev.reps += s.reps;
    prev.count += 1;
    byDay.set(s.dateKey, prev);
  }

  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(nowMs);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - offset);
    const key = toLocalDateKey(d.getTime());
    const entry = byDay.get(key) ?? { reps: 0, count: 0 };
    points.push({
      dateKey: key,
      label: offset === 0 ? 'Hôm nay' : WEEKDAY_VI[d.getDay()],
      totalReps: entry.reps,
      setCount: entry.count
    });
  }

  return points;
}

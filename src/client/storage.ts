import { Preferences } from '@capacitor/preferences';
import { resolveExercise } from './exercises';
import type {
  AppLanguage,
  AppSettings,
  BackupPayload,
  DailySeriesPoint,
  ExerciseDefinition,
  HeatmapDay,
  ProgressPhotoEntry,
  TrackingType,
  WorkoutSet
} from './types';

export const STORAGE_KEYS = {
  SETS: 'gymcount.sets.v1',
  CUSTOM_EXERCISES: 'gymcount.custom_exercises.v1',
  AIMS: 'gymcount.aims.v1',
  PHOTOS: 'gymcount.photos.v1',
  SETTINGS: 'gymcount.settings.v1',
  REST_ENDS_AT: 'gymcount.rest_ends_at.v1'
} as const;

export interface PreferencesAdapter {
  get(opts: { key: string }): Promise<{ value: string | null }>;
  set(opts: { key: string; value: string }): Promise<void>;
}

export interface PersistedState {
  sets: WorkoutSet[];
  customExercises: ExerciseDefinition[];
  aims: Record<string, number>;
  photos: ProgressPhotoEntry[];
  settings: AppSettings;
}

export function getDefaultSettings(): AppSettings {
  const defaultOta = typeof __OTA_BASE_URL__ === 'string' ? __OTA_BASE_URL__ : '';
  return {
    language: 'vi',
    soundEnabled: true,
    hapticsEnabled: true,
    autoStartRestTimer: true,
    restPresetSec: 90,
    dailyReminderEnabled: false,
    dailyReminderHour: 18,
    dailyReminderMinute: 0,
    otaAutoCheck: true,
    otaBaseUrl: defaultOta,
    aiSensitivity: 'strict',
    aiPreferredSide: 'auto'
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

function sanitizeSets(raw: unknown): WorkoutSet[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (s): s is WorkoutSet =>
        Boolean(
          s &&
            typeof s === 'object' &&
            typeof (s as WorkoutSet).id === 'string' &&
            typeof (s as WorkoutSet).exerciseId === 'string' &&
            typeof (s as WorkoutSet).reps === 'number'
        )
    )
    .map((s) => ({
      id: s.id,
      exerciseId: s.exerciseId,
      reps: s.reps,
      timestamp: s.timestamp,
      dateKey: s.dateKey,
      source: s.source
    }));
}

function sanitizePhotos(raw: unknown): ProgressPhotoEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (p): p is ProgressPhotoEntry =>
        Boolean(p && typeof p === 'object' && typeof (p as ProgressPhotoEntry).id === 'string')
    )
    .map((p) => ({
      id: p.id,
      dateKey: p.dateKey,
      timestamp: p.timestamp,
      fileName: p.fileName,
      mimeType: p.mimeType,
      ...(p.note ? { note: p.note } : {}),
      totalRepsThatDay: p.totalRepsThatDay,
      ...(p.inlineDataUrl ? { inlineDataUrl: p.inlineDataUrl } : {})
    }));
}

/** Synchronous 0ms snapshot from localStorage cache for instant initial paint. */
export function loadSyncSnapshot(): PersistedState {
  const defaults = getDefaultSettings();
  const sets = sanitizeSets(safeParse<unknown>(readLocalCache(STORAGE_KEYS.SETS), []));
  const customExercises = safeParse<ExerciseDefinition[]>(
    readLocalCache(STORAGE_KEYS.CUSTOM_EXERCISES),
    []
  );
  const aims = safeParse<Record<string, number>>(readLocalCache(STORAGE_KEYS.AIMS), {});
  const photos = sanitizePhotos(safeParse<unknown>(readLocalCache(STORAGE_KEYS.PHOTOS), []));
  const savedSettings = safeParse<Partial<AppSettings>>(
    readLocalCache(STORAGE_KEYS.SETTINGS),
    {}
  );
  return {
    sets,
    customExercises: Array.isArray(customExercises) ? customExercises : [],
    aims: aims && typeof aims === 'object' ? aims : {},
    photos,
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
    const [setsRes, exRes, aimsRes, photosRes, settingsRes] = await Promise.all([
      prefs.get({ key: STORAGE_KEYS.SETS }),
      prefs.get({ key: STORAGE_KEYS.CUSTOM_EXERCISES }),
      prefs.get({ key: STORAGE_KEYS.AIMS }),
      prefs.get({ key: STORAGE_KEYS.PHOTOS }),
      prefs.get({ key: STORAGE_KEYS.SETTINGS })
    ]);

    const sets = setsRes.value ? sanitizeSets(safeParse<unknown>(setsRes.value, sync.sets)) : sync.sets;
    const customExercises = exRes.value
      ? safeParse<ExerciseDefinition[]>(exRes.value, sync.customExercises)
      : sync.customExercises;
    const aims = aimsRes.value ? safeParse<Record<string, number>>(aimsRes.value, sync.aims) : sync.aims;
    const photos = photosRes.value
      ? sanitizePhotos(safeParse<unknown>(photosRes.value, sync.photos))
      : sync.photos;
    const savedSettings = settingsRes.value
      ? safeParse<Partial<AppSettings>>(settingsRes.value, {})
      : {};

    const defaults = getDefaultSettings();
    const state: PersistedState = {
      sets,
      customExercises: Array.isArray(customExercises) ? customExercises : [],
      aims: aims && typeof aims === 'object' ? aims : {},
      photos,
      settings: {
        ...defaults,
        ...sync.settings,
        ...savedSettings,
        otaBaseUrl: savedSettings.otaBaseUrl || sync.settings.otaBaseUrl || defaults.otaBaseUrl
      }
    };

    writeLocalCache(STORAGE_KEYS.SETS, JSON.stringify(state.sets));
    writeLocalCache(STORAGE_KEYS.CUSTOM_EXERCISES, JSON.stringify(state.customExercises));
    writeLocalCache(STORAGE_KEYS.AIMS, JSON.stringify(state.aims));
    writeLocalCache(STORAGE_KEYS.PHOTOS, JSON.stringify(state.photos));
    writeLocalCache(STORAGE_KEYS.SETTINGS, JSON.stringify(state.settings));
    return state;
  } catch {
    return sync;
  }
}

async function persistKey(
  key: string,
  payload: unknown,
  prefs: PreferencesAdapter
): Promise<void> {
  const raw = JSON.stringify(payload);
  writeLocalCache(key, raw);
  await prefs.set({ key, value: raw }).catch(() => {});
}

export async function saveSets(
  sets: WorkoutSet[],
  prefs: PreferencesAdapter = Preferences
): Promise<void> {
  await persistKey(STORAGE_KEYS.SETS, sets, prefs);
}

export async function saveCustomExercises(
  exercises: ExerciseDefinition[],
  prefs: PreferencesAdapter = Preferences
): Promise<void> {
  await persistKey(STORAGE_KEYS.CUSTOM_EXERCISES, exercises, prefs);
}

export async function saveAims(
  aims: Record<string, number>,
  prefs: PreferencesAdapter = Preferences
): Promise<void> {
  await persistKey(STORAGE_KEYS.AIMS, aims, prefs);
}

export async function savePhotos(
  photos: ProgressPhotoEntry[],
  prefs: PreferencesAdapter = Preferences
): Promise<void> {
  await persistKey(STORAGE_KEYS.PHOTOS, photos, prefs);
}

export async function saveSettings(
  settings: AppSettings,
  prefs: PreferencesAdapter = Preferences
): Promise<void> {
  await persistKey(STORAGE_KEYS.SETTINGS, settings, prefs);
}

export function loadPersistedRestEndsAt(): number | null {
  const raw = readLocalCache(STORAGE_KEYS.REST_ENDS_AT);
  if (!raw) return null;
  const val = Number.parseInt(raw, 10);
  if (!Number.isFinite(val) || val <= Date.now()) {
    writeLocalCache(STORAGE_KEYS.REST_ENDS_AT, '');
    return null;
  }
  return val;
}

export async function saveRestEndsAt(
  endsAtMs: number | null,
  prefs: PreferencesAdapter = Preferences
): Promise<void> {
  const val = endsAtMs && endsAtMs > Date.now() ? String(endsAtMs) : '';
  writeLocalCache(STORAGE_KEYS.REST_ENDS_AT, val);
  await prefs.set({ key: STORAGE_KEYS.REST_ENDS_AT, value: val }).catch(() => {});
}

export async function clearAllAppData(prefs: PreferencesAdapter = Preferences): Promise<void> {
  const defaults = getDefaultSettings();
  await Promise.all([
    persistKey(STORAGE_KEYS.SETS, [], prefs),
    persistKey(STORAGE_KEYS.CUSTOM_EXERCISES, [], prefs),
    persistKey(STORAGE_KEYS.AIMS, {}, prefs),
    persistKey(STORAGE_KEYS.PHOTOS, [], prefs),
    persistKey(STORAGE_KEYS.SETTINGS, defaults, prefs),
    saveRestEndsAt(null, prefs)
  ]);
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

export function getExerciseAim(
  exerciseId: string,
  aims: Record<string, number>,
  customExercises: readonly ExerciseDefinition[]
): number {
  const saved = aims[exerciseId];
  if (typeof saved === 'number' && saved > 0) return saved;
  return resolveExercise(exerciseId, customExercises).defaultAim;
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
  exerciseId?: string,
  customExercises: readonly ExerciseDefinition[] = []
): number {
  return getTodaySets(sets, nowMs, exerciseId)
    .filter((s) => exerciseId || resolveExercise(s.exerciseId, customExercises).trackingType === 'reps')
    .reduce((sum, s) => sum + s.reps, 0);
}

export function getTodayTotalHoldSeconds(
  sets: readonly WorkoutSet[],
  nowMs = Date.now(),
  customExercises: readonly ExerciseDefinition[] = []
): number {
  return getTodaySets(sets, nowMs)
    .filter((s) => resolveExercise(s.exerciseId, customExercises).trackingType === 'hold')
    .reduce((sum, s) => sum + s.reps, 0);
}

/** Dynamically compute the all-time single-set Personal Record from current sets. */
export function getExercisePR(sets: readonly WorkoutSet[], exerciseId: string): number {
  let max = 0;
  for (const s of sets) {
    if (s.exerciseId === exerciseId && s.reps > max) max = s.reps;
  }
  return max;
}

/** Dynamically determine which set IDs currently hold the single-set PR for their exercise. */
export function getCurrentPrSetIds(sets: readonly WorkoutSet[]): Set<string> {
  const bestByEx = new Map<string, WorkoutSet>();
  for (const s of sets) {
    const prev = bestByEx.get(s.exerciseId);
    if (!prev || s.reps > prev.reps || (s.reps === prev.reps && s.timestamp > prev.timestamp)) {
      bestByEx.set(s.exerciseId, s);
    }
  }
  return new Set(Array.from(bestByEx.values(), (s) => s.id));
}

export function getExerciseBestDailyTotal(
  sets: readonly WorkoutSet[],
  exerciseId: string
): number {
  const byDay = new Map<string, number>();
  let max = 0;
  for (const s of sets) {
    if (s.exerciseId !== exerciseId) continue;
    const next = (byDay.get(s.dateKey) ?? 0) + s.reps;
    byDay.set(s.dateKey, next);
    if (next > max) max = next;
  }
  return max;
}

export interface PrCheckResult {
  newSetPR: boolean;
  newDailyPR: boolean;
  previousSetPR: number;
  previousDailyPR: number;
}

/** Check before inserting newSet whether it breaks Single-Set PR or Daily Volume PR. */
export function evaluateNewSetPR(
  existingSets: readonly WorkoutSet[],
  newSet: WorkoutSet
): PrCheckResult {
  const previousSetPR = getExercisePR(existingSets, newSet.exerciseId);
  const previousDailyPR = getExerciseBestDailyTotal(existingSets, newSet.exerciseId);
  const todayBefore = existingSets
    .filter((s) => s.dateKey === newSet.dateKey && s.exerciseId === newSet.exerciseId)
    .reduce((sum, s) => sum + s.reps, 0);
  const todayAfter = todayBefore + newSet.reps;

  return {
    newSetPR: newSet.reps > previousSetPR,
    newDailyPR: previousDailyPR > 0 && todayAfter > previousDailyPR,
    previousSetPR,
    previousDailyPR
  };
}

/** Consecutive workout days ending today (or yesterday if not logged today yet). */
export function getWorkoutStreak(sets: readonly WorkoutSet[], nowMs = Date.now()): number {
  if (sets.length === 0) return 0;
  const activeDays = new Set(sets.map((s) => s.dateKey));
  const d = new Date(nowMs);
  d.setHours(12, 0, 0, 0);

  if (!activeDays.has(toLocalDateKey(d.getTime()))) {
    d.setDate(d.getDate() - 1);
    if (!activeDays.has(toLocalDateKey(d.getTime()))) return 0;
  }

  let streak = 0;
  while (activeDays.has(toLocalDateKey(d.getTime()))) {
    streak += 1;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}

export interface HeatmapOptions {
  year?: number;
  month?: number;
  exerciseId?: string;
  customExercises?: readonly ExerciseDefinition[];
  trackingType?: TrackingType;
}

/** Generate Monday-first (T2–CN) calendar heatmap cells for a given month with leading pad cells. */
export function getMonthlyHeatmap(
  sets: readonly WorkoutSet[],
  nowMs = Date.now(),
  options: HeatmapOptions = {}
): HeatmapDay[] {
  const ref = new Date(nowMs);
  const year = options.year ?? ref.getFullYear();
  const month = options.month ?? ref.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDow = new Date(year, month, 1).getDay(); // 0=Sun..6=Sat
  const leadingPads = (firstDow + 6) % 7; // Mon=0..Sun=6
  const customEx = options.customExercises ?? [];
  const targetType = options.trackingType ?? 'reps';

  const totals = new Map<string, number>();
  for (const s of sets) {
    if (options.exerciseId) {
      if (s.exerciseId !== options.exerciseId) continue;
    } else if (resolveExercise(s.exerciseId, customEx).trackingType !== targetType) {
      continue;
    }
    totals.set(s.dateKey, (totals.get(s.dateKey) ?? 0) + s.reps);
  }

  const cells: HeatmapDay[] = [];
  for (let p = 0; p < leadingPads; p += 1) {
    cells.push({ dateKey: '', dayOfMonth: 0, totalReps: 0, level: 0, isPad: true });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const totalReps = totals.get(key) ?? 0;
    const level: HeatmapDay['level'] =
      totalReps === 0
        ? 0
        : totalReps < 25
          ? 1
          : totalReps < 60
            ? 2
            : totalReps < 120
              ? 3
              : 4;
    cells.push({ dateKey: key, dayOfMonth: day, totalReps, level });
  }
  return cells;
}

const WEEKDAY_VI = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;
const WEEKDAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export interface SeriesOptions {
  customExercises?: readonly ExerciseDefinition[];
  trackingType?: TrackingType;
  language?: AppLanguage;
}

export function getLast7DaysSeries(
  sets: readonly WorkoutSet[],
  nowMs = Date.now(),
  exerciseId?: string,
  options: SeriesOptions = {}
): DailySeriesPoint[] {
  const points: DailySeriesPoint[] = [];
  const byDay = new Map<string, { reps: number; count: number }>();
  const customEx = options.customExercises ?? [];
  const targetType = options.trackingType ?? 'reps';
  const lang = options.language ?? 'vi';

  for (const s of sets) {
    if (exerciseId) {
      if (s.exerciseId !== exerciseId) continue;
    } else if (resolveExercise(s.exerciseId, customEx).trackingType !== targetType) {
      continue;
    }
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
    const weekdays = lang === 'en' ? WEEKDAY_EN : WEEKDAY_VI;
    points.push({
      dateKey: key,
      label: offset === 0 ? (lang === 'en' ? 'Today' : 'Hôm nay') : weekdays[d.getDay()],
      totalReps: entry.reps,
      setCount: entry.count
    });
  }

  return points;
}

export function buildBackupJson(state: PersistedState): string {
  const payload: BackupPayload = {
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    sets: state.sets,
    customExercises: state.customExercises,
    aims: state.aims,
    settings: state.settings,
    photos: state.photos
  };
  return JSON.stringify(payload, null, 2);
}

export function parseBackupJson(raw: string): PersistedState {
  const parsed = JSON.parse(raw) as Partial<BackupPayload>;
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.sets)) {
    throw new Error('File backup JSON không hợp lệ.');
  }

  const defaults = getDefaultSettings();
  return {
    sets: sanitizeSets(parsed.sets),
    customExercises: Array.isArray(parsed.customExercises) ? parsed.customExercises : [],
    aims: parsed.aims && typeof parsed.aims === 'object' ? parsed.aims : {},
    photos: sanitizePhotos(parsed.photos),
    settings: {
      ...defaults,
      ...(parsed.settings ?? {})
    }
  };
}

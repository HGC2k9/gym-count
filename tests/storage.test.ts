import { beforeEach, describe, expect, it } from 'vitest';
import { getExercisesByGroup } from '../src/client/exercises';
import {
  buildBackupJson,
  createWorkoutSet,
  evaluateNewSetPR,
  getDefaultSettings,
  getExerciseAim,
  getExercisePR,
  getLast7DaysSeries,
  getMonthlyHeatmap,
  getTodaySets,
  getTodayTotalReps,
  getWorkoutStreak,
  hydrateFromPreferences,
  parseBackupJson,
  saveAims,
  saveCustomExercises,
  savePhotos,
  saveSets,
  saveSettings,
  toLocalDateKey,
  type PreferencesAdapter
} from '../src/client/storage';
import type { ProgressPhotoEntry } from '../src/client/types';

function createMemoryPrefs(): PreferencesAdapter & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    async get({ key }) {
      return { value: store.get(key) ?? null };
    },
    async set({ key, value }) {
      store.set(key, value);
    }
  };
}

describe('exercise library, aims, streak, heatmap, vault & backup', () => {
  beforeEach(() => {
    const map = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => map.get(k) ?? null,
        setItem: (k: string, v: string) => map.set(k, v),
        removeItem: (k: string) => map.delete(k)
      }
    });
  });

  it('organizes exercises across all 6 muscle groups', () => {
    expect(getExercisesByGroup('biceps', []).length).toBeGreaterThanOrEqual(4);
    expect(getExercisesByGroup('triceps', []).length).toBeGreaterThanOrEqual(3);
    expect(getExercisesByGroup('shoulders', []).length).toBeGreaterThanOrEqual(4);
    expect(getExercisesByGroup('back', []).length).toBeGreaterThanOrEqual(3);
    expect(getExercisesByGroup('chest', []).length).toBeGreaterThanOrEqual(3);
    expect(getExercisesByGroup('legs_core', []).length).toBeGreaterThanOrEqual(4);
  });

  it('persists sets with tags, custom exercises, aims, and photos via Preferences', async () => {
    const prefs = createMemoryPrefs();
    const s1 = createWorkoutSet('pullup', 12, 'ai', 1_700_000_000_000, '+10kg');
    const ex = [
      {
        id: 'c1',
        name: 'Muscle-up',
        subtitle: 'AI: pullup',
        muscleGroup: 'back' as const,
        posePreset: 'pullup' as const,
        trackingType: 'reps' as const,
        defaultAim: 20,
        isCustom: true
      }
    ];
    const photo: ProgressPhotoEntry = {
      id: 'p1',
      dateKey: '2026-11-27',
      timestamp: 1_700_000_000_000,
      fileName: 'p1.jpg',
      mimeType: 'image/jpeg',
      weightKg: 68.5,
      note: 'Check-in',
      totalRepsThatDay: 50,
      inlineDataUrl: 'data:image/jpeg;base64,AAAA'
    };
    const settings = { ...getDefaultSettings(), soundEnabled: false, setupDelaySec: 5 as const };

    await saveSets([s1], prefs);
    await saveCustomExercises(ex, prefs);
    await saveAims({ pullup: 80 }, prefs);
    await savePhotos([photo], prefs);
    await saveSettings(settings, prefs);

    const hydrated = await hydrateFromPreferences(prefs);
    expect(hydrated.sets[0].tag).toBe('+10kg');
    expect(hydrated.customExercises[0].name).toBe('Muscle-up');
    expect(getExerciseAim('pullup', hydrated.aims, hydrated.customExercises)).toBe(80);
    expect(hydrated.photos[0].weightKg).toBe(68.5);
    expect(hydrated.settings.setupDelaySec).toBe(5);
  });

  it('evaluates PR celebration, streak, 7-day chart, monthly heatmap, and JSON backup round-trip', () => {
    const now = new Date(2026, 10, 27, 15, 0, 0).getTime();
    const day1 = new Date(2026, 10, 26, 18, 0, 0).getTime();
    const day2 = new Date(2026, 10, 25, 18, 0, 0).getTime();

    const sets = [
      createWorkoutSet('pullup', 10, 'manual', day2),
      createWorkoutSet('pullup', 12, 'manual', day1),
      createWorkoutSet('pullup', 15, 'ai', now)
    ];

    expect(getTodaySets(sets, now)).toHaveLength(1);
    expect(getTodayTotalReps(sets, now)).toBe(15);
    expect(getExercisePR(sets, 'pullup')).toBe(15);
    expect(getWorkoutStreak(sets, now)).toBe(3);

    const nextPrSet = createWorkoutSet('pullup', 18, 'ai', now + 5000);
    const prEval = evaluateNewSetPR(sets, nextPrSet);
    expect(prEval.newSetPR).toBe(true);
    expect(prEval.newDailyPR).toBe(true);

    const series = getLast7DaysSeries(sets, now);
    expect(series).toHaveLength(7);
    expect(series[6].dateKey).toBe(toLocalDateKey(now));

    const heatmap = getMonthlyHeatmap(sets, now);
    expect(heatmap.length).toBe(30); // November has 30 days
    expect(heatmap[26].totalReps).toBe(15);

    const rawBackup = buildBackupJson({
      sets,
      customExercises: [],
      aims: { pullup: 60 },
      photos: [],
      settings: getDefaultSettings()
    });
    const parsed = parseBackupJson(rawBackup);
    expect(parsed.sets).toHaveLength(3);
    expect(parsed.aims.pullup).toBe(60);
  });
});

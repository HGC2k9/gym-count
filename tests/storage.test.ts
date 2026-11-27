import { beforeEach, describe, expect, it } from 'vitest';
import {
  createWorkoutSet,
  getDefaultSettings,
  getExercisePR,
  getLast7DaysSeries,
  getTodaySets,
  getTodayTotalReps,
  hydrateFromPreferences,
  saveCustomExercises,
  saveSets,
  saveSettings,
  toLocalDateKey,
  type PreferencesAdapter
} from '../src/client/storage';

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

describe('workout storage & stats', () => {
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

  it('persists and hydrates sets, custom exercises, and settings via Preferences', async () => {
    const prefs = createMemoryPrefs();
    const s1 = createWorkoutSet('pullup', 12, 'ai', 1_700_000_000_000);
    const ex = [
      { id: 'c1', name: 'Chin-up', subtitle: 'AI: pullup', posePreset: 'pullup' as const, isCustom: true }
    ];
    const settings = { ...getDefaultSettings(), soundEnabled: false, restPresetSec: 120 as const };

    await saveSets([s1], prefs);
    await saveCustomExercises(ex, prefs);
    await saveSettings(settings, prefs);

    const hydrated = await hydrateFromPreferences(prefs);
    expect(hydrated.sets).toHaveLength(1);
    expect(hydrated.sets[0].reps).toBe(12);
    expect(hydrated.customExercises[0].name).toBe('Chin-up');
    expect(hydrated.settings.soundEnabled).toBe(false);
    expect(hydrated.settings.restPresetSec).toBe(120);
  });

  it('computes today totals, PR, and 7-day progress series accurately', () => {
    const now = new Date(2026, 10, 27, 15, 0, 0).getTime();
    const yesterday = new Date(2026, 10, 26, 18, 0, 0).getTime();
    const oldDay = new Date(2026, 10, 10, 12, 0, 0).getTime();

    const sets = [
      createWorkoutSet('pullup', 10, 'manual', now - 1000),
      createWorkoutSet('pullup', 15, 'ai', now),
      createWorkoutSet('pushup', 25, 'manual', yesterday),
      createWorkoutSet('pullup', 20, 'manual', oldDay)
    ];

    expect(getTodaySets(sets, now)).toHaveLength(2);
    expect(getTodayTotalReps(sets, now)).toBe(25);
    expect(getTodayTotalReps(sets, now, 'pullup')).toBe(25);
    expect(getExercisePR(sets, 'pullup')).toBe(20);
    expect(getExercisePR(sets, 'dip')).toBe(0);

    const series = getLast7DaysSeries(sets, now);
    expect(series).toHaveLength(7);
    expect(series[6].dateKey).toBe(toLocalDateKey(now));
    expect(series[6].totalReps).toBe(25);
    expect(series[5].totalReps).toBe(25);
    expect(series[0].totalReps).toBe(0);
  });
});

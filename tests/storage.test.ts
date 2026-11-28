import { describe, expect, it } from 'vitest';
import {
  buildBackupJson,
  createWorkoutSet,
  evaluateNewSetPR,
  getCurrentPrSetIds,
  getDefaultSettings,
  getExerciseAim,
  getExercisePR,
  getLast7DaysSeries,
  getMonthlyHeatmap,
  getTodayTotalHoldSeconds,
  getTodayTotalReps,
  getWorkoutStreak,
  hydrateFromPreferences,
  parseBackupJson,
  saveSets,
  toLocalDateKey,
  type PreferencesAdapter
} from '../src/client/storage';

describe('storage analytics & dynamic PR', () => {
  it('computes dynamic single-set PR and updates immediately when the best set is deleted', () => {
    const day = new Date(2026, 3, 10, 9, 0, 0).getTime();
    const s1 = createWorkoutSet('pullup', 12, 'manual', day);
    const s2 = createWorkoutSet('pullup', 20, 'ai', day + 5000);
    const s3 = createWorkoutSet('pushup', 35, 'manual', day + 10000);

    const all = [s1, s2, s3];
    expect(getExercisePR(all, 'pullup')).toBe(20);
    expect(getCurrentPrSetIds(all)).toEqual(new Set([s2.id, s3.id]));

    // Delete highest set -> PR must dynamically recalculate down to 12
    const afterDelete = all.filter((s) => s.id !== s2.id);
    expect(getExercisePR(afterDelete, 'pullup')).toBe(12);
    expect(getCurrentPrSetIds(afterDelete)).toEqual(new Set([s1.id, s3.id]));

    // Delete remaining pullup set -> PR resets to 0
    const afterEmpty = afterDelete.filter((s) => s.id !== s1.id);
    expect(getExercisePR(afterEmpty, 'pullup')).toBe(0);
    expect(getCurrentPrSetIds(afterEmpty)).toEqual(new Set([s3.id]));
  });

  it('evaluates single-set PR and daily volume PR', () => {
    const day1 = new Date(2026, 3, 10, 9, 0, 0).getTime();
    const day2 = new Date(2026, 3, 11, 9, 0, 0).getTime();

    const s1 = createWorkoutSet('pullup', 12, 'manual', day1);
    const s2 = createWorkoutSet('pullup', 14, 'manual', day1 + 1000);
    const existing = [s1, s2];

    const prSet = createWorkoutSet('pullup', 16, 'ai', day2);
    const res1 = evaluateNewSetPR(existing, prSet);
    expect(res1.newSetPR).toBe(true);
    expect(res1.newDailyPR).toBe(false);

    const dailySet = createWorkoutSet('pullup', 12, 'manual', day2 + 2000);
    const res2 = evaluateNewSetPR([...existing, prSet], dailySet);
    expect(res2.newSetPR).toBe(false);
    expect(res2.newDailyPR).toBe(true);
  });

  it('computes workout streak and last 7 days chart points', () => {
    const now = new Date(2026, 3, 12, 14, 0, 0).getTime();
    const oneDay = 24 * 60 * 60 * 1000;
    const sets = [
      createWorkoutSet('pushup', 20, 'manual', now),
      createWorkoutSet('pushup', 30, 'manual', now - oneDay),
      createWorkoutSet('squat', 40, 'manual', now - 2 * oneDay),
      createWorkoutSet('squat', 25, 'manual', now - 5 * oneDay)
    ];

    expect(getWorkoutStreak(sets, now)).toBe(3);

    const series = getLast7DaysSeries(sets, now);
    expect(series).toHaveLength(7);
    expect(series[6].dateKey).toBe(toLocalDateKey(now));
    expect(series[6].label).toBe('Hôm nay');
    expect(series[6].totalReps).toBe(20);
  });

  it('hydrates from Capacitor Preferences and round-trips clean schema v2 JSON backups', async () => {
    const store = new Map<string, string>();
    const fakePrefs: PreferencesAdapter = {
      async get({ key }) {
        return { value: store.get(key) ?? null };
      },
      async set({ key, value }) {
        store.set(key, value);
      }
    };

    const s1 = createWorkoutSet('dip', 18, 'manual', 1775800000000);
    await saveSets([s1], fakePrefs);
    const hydrated = await hydrateFromPreferences(fakePrefs);
    expect(hydrated.sets).toHaveLength(1);
    expect(hydrated.sets[0].exerciseId).toBe('dip');
    expect(hydrated.sets[0].reps).toBe(18);
    expect(getExerciseAim('dip', hydrated.aims, hydrated.customExercises)).toBe(40);

    const json = buildBackupJson({
      ...hydrated,
      settings: getDefaultSettings()
    });
    const parsed = parseBackupJson(json);
    expect(parsed.sets).toHaveLength(1);
    expect(parsed.sets[0].reps).toBe(18);
  });

  it('separates reps from isometric hold seconds and aligns calendar heatmap to Monday', () => {
    const aug10 = new Date(2026, 7, 10, 10, 0, 0).getTime(); // August 2026 (Aug 1 = Saturday -> 5 leading pads)
    const sets = [
      createWorkoutSet('pushup', 25, 'manual', aug10),
      createWorkoutSet('plank', 90, 'manual', aug10 + 2000)
    ];

    expect(getTodayTotalReps(sets, aug10)).toBe(25);
    expect(getTodayTotalHoldSeconds(sets, aug10)).toBe(90);

    const repSeries = getLast7DaysSeries(sets, aug10);
    expect(repSeries[6].totalReps).toBe(25);

    const holdSeries = getLast7DaysSeries(sets, aug10, undefined, { trackingType: 'hold' });
    expect(holdSeries[6].totalReps).toBe(90);

    const cells = getMonthlyHeatmap(sets, aug10, { year: 2026, month: 7 });
    const pads = cells.filter((c) => c.isPad);
    expect(pads).toHaveLength(5);
    expect(cells[5].dayOfMonth).toBe(1);
    expect(cells[5 + 9].totalReps).toBe(25); // Aug 10 ignores plank seconds
  });
});

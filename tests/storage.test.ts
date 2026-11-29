import { describe, expect, it } from 'vitest';
import {
  buildBackupJson,
  createWorkoutSet,
  evaluateNewSetPR,
  getCurrentPrSetIds,
  getDailyWorkoutSummary,
  getDefaultSettings,
  getExerciseAim,
  getExercisePR,
  getLast7DaysSeries,
  getMonthlyHeatmap,
  getPreviousSessionSummary,
  getTodayTotalHoldSeconds,
  getTodayTotalReps,
  getWorkoutStreak,
  hydrateFromPreferences,
  parseBackupJson,
  saveCustomTemplates,
  saveRestDates,
  saveSets,
  toggleRestDateInList,
  toLocalDateKey,
  type PreferencesAdapter
} from '../src/client/storage';

describe('storage analytics & dynamic PR', () => {
  it('computes dynamic single-set PR and updates immediately when the best set is deleted', () => {
    const day = new Date(2026, 3, 10, 9, 0, 0).getTime();
    const s1 = createWorkoutSet('pullup', 12, 'manual', day);
    const s2 = createWorkoutSet('pullup', 20, 'manual', day + 5000);
    const s3 = createWorkoutSet('pushup', 35, 'manual', day + 10000);

    const all = [s1, s2, s3];
    expect(getExercisePR(all, 'pullup')).toBe(20);
    expect(getCurrentPrSetIds(all)).toEqual(new Set([s2.id, s3.id]));

    const afterDelete = all.filter((s) => s.id !== s2.id);
    expect(getExercisePR(afterDelete, 'pullup')).toBe(12);
    expect(getCurrentPrSetIds(afterDelete)).toEqual(new Set([s1.id, s3.id]));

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

    const prSet = createWorkoutSet('pullup', 16, 'manual', day2);
    const res1 = evaluateNewSetPR(existing, prSet);
    expect(res1.newSetPR).toBe(true);
    expect(res1.newDailyPR).toBe(false);

    const dailySet = createWorkoutSet('pullup', 12, 'manual', day2 + 2000);
    const res2 = evaluateNewSetPR([...existing, prSet], dailySet);
    expect(res2.newSetPR).toBe(false);
    expect(res2.newDailyPR).toBe(true);
  });

  it('preserves streak across Rest Days without inflating workout day count', () => {
    const now = new Date(2026, 3, 15, 14, 0, 0).getTime();
    const oneDay = 24 * 60 * 60 * 1000;
    const todayKey = toLocalDateKey(now);
    const yestKey = toLocalDateKey(now - oneDay);
    const gapKey = toLocalDateKey(now - 2 * oneDay);

    const sets = [
      createWorkoutSet('pushup', 20, 'manual', now),
      createWorkoutSet('pushup', 30, 'manual', now - oneDay),
      createWorkoutSet('squat', 40, 'manual', now - 3 * oneDay)
    ];

    // Without rest day on gapKey, streak breaks at 2
    expect(getWorkoutStreak(sets, now, [])).toBe(2);
    // Marking gapKey as a rest day preserves streak across it (2 + 1 = 3 workout days, NOT 4)
    expect(getWorkoutStreak(sets, now, [gapKey])).toBe(3);

    // If today is marked as a rest day without sets today yet, yesterday's streak stays intact
    const onlyPastSets = sets.filter((s) => s.dateKey !== todayKey);
    expect(getWorkoutStreak(onlyPastSets, now, [todayKey, gapKey])).toBe(2);
    // Unmarking gapKey & yestKey -> 0
    expect(getWorkoutStreak(onlyPastSets, now, [])).toBe(1);
    expect(toggleRestDateInList([yestKey], yestKey)).toEqual([]);
  });

  it('computes previous session summary and daily workout breakdown accurately', () => {
    const day1 = new Date(2026, 10, 26, 18, 0, 0).getTime();
    const day2 = new Date(2026, 10, 29, 10, 0, 0).getTime();
    const sets = [
      createWorkoutSet('pullup', 12, 'manual', day1),
      createWorkoutSet('pullup', 10, 'manual', day1 + 10000),
      createWorkoutSet('pullup', 9, 'manual', day1 + 20000),
      createWorkoutSet('plank', 60, 'manual', day1 + 30000),
      createWorkoutSet('pullup', 15, 'manual', day2)
    ];

    const prev = getPreviousSessionSummary(sets, 'pullup', day2);
    expect(prev).not.toBeNull();
    expect(prev?.dateLabel).toBe('26/11');
    expect(prev?.setsReps).toEqual([12, 10, 9]);
    expect(prev?.totalReps).toBe(31);

    const daily = getDailyWorkoutSummary(sets, toLocalDateKey(day1));
    expect(daily.totalReps).toBe(31);
    expect(daily.totalHoldSeconds).toBe(60);
    expect(daily.setCount).toBe(4);
    expect(daily.exercises).toHaveLength(2);
    expect(daily.exercises[0].subtotal).toBe(31);
  });

  it('hydrates restDates and customTemplates and round-trips schema v2 JSON backups', async () => {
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
    await saveRestDates(['2026-11-28'], fakePrefs);
    await saveCustomTemplates(
      [{ id: 'tpl_c1', name: 'Home Arms', exerciseIds: ['dumbbell_curl', 'dip'], isCustom: true }],
      fakePrefs
    );

    const hydrated = await hydrateFromPreferences(fakePrefs);
    expect(hydrated.sets).toHaveLength(1);
    expect(hydrated.restDates).toEqual(['2026-11-28']);
    expect(hydrated.customTemplates).toHaveLength(1);
    expect(getExerciseAim('dip', hydrated.aims, hydrated.customExercises)).toBe(40);

    const json = buildBackupJson({
      ...hydrated,
      settings: getDefaultSettings()
    });
    const parsed = parseBackupJson(json);
    expect(parsed.sets).toHaveLength(1);
    expect(parsed.restDates).toEqual(['2026-11-28']);
    expect(parsed.customTemplates[0].name).toBe('Home Arms');
  });

  it('separates reps from isometric hold seconds and marks Rest Days in Monday-first heatmap', () => {
    const aug10 = new Date(2026, 7, 10, 10, 0, 0).getTime();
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

    const cells = getMonthlyHeatmap(sets, aug10, {
      year: 2026,
      month: 7,
      restDates: ['2026-08-11']
    });
    const pads = cells.filter((c) => c.isPad);
    expect(pads).toHaveLength(5);
    expect(cells[5].dayOfMonth).toBe(1);
    expect(cells[5 + 9].totalReps).toBe(25);
    expect(cells[5 + 10].isRestDay).toBe(true);
  });
});

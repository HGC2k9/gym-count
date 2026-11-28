import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  actionListeners: [] as Array<(event: { actionId: string; notification?: { id?: number } }) => void>,
  checkPermissions: vi.fn(async () => ({ display: 'granted' })),
  requestPermissions: vi.fn(async () => ({ display: 'granted' })),
  registerActionTypes: vi.fn(async () => {}),
  schedule: vi.fn(async () => {}),
  cancel: vi.fn(async () => {}),
  isNative: true
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => mocks.isNative
  }
}));

vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: mocks.checkPermissions,
    requestPermissions: mocks.requestPermissions,
    registerActionTypes: mocks.registerActionTypes,
    addListener: vi.fn(async (_name: string, cb: (ev: { actionId: string }) => void) => {
      mocks.actionListeners.push(cb);
      return { remove: vi.fn() };
    }),
    schedule: mocks.schedule,
    cancel: mocks.cancel
  }
}));

import {
  ADD_30S_ACTION_ID,
  DAILY_REMINDER_NOTIFICATION_ID,
  initNativeNotifications,
  REST_TIMER_NOTIFICATION_ID,
  scheduleRestTimerNotification,
  START_WORKOUT_ACTION_ID,
  syncDailyReminderNotification
} from '../src/client/notifications';

describe('native local notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isNative = true;
  });

  it('registers actionable notification categories and dispatches handlers', async () => {
    const onStartWorkout = vi.fn();
    const onAddRest30s = vi.fn();

    await initNativeNotifications({ onStartWorkout, onAddRest30s });
    expect(mocks.registerActionTypes).toHaveBeenCalledTimes(1);

    mocks.actionListeners[0]({ actionId: START_WORKOUT_ACTION_ID });
    expect(onStartWorkout).toHaveBeenCalledTimes(1);

    mocks.actionListeners[0]({ actionId: ADD_30S_ACTION_ID });
    expect(onAddRest30s).toHaveBeenCalledTimes(1);
  });

  it('cancels prior rest notification and schedules new native alert with pop_ding.wav', async () => {
    const ok = await scheduleRestTimerNotification(90, 'Pull-up');
    expect(ok).toBe(true);
    expect(mocks.cancel).toHaveBeenCalledWith({
      notifications: [{ id: REST_TIMER_NOTIFICATION_ID }]
    });
    expect(mocks.schedule).toHaveBeenCalledTimes(1);
    const arg = (mocks.schedule.mock.calls[0] as unknown[])[0] as {
      notifications: Array<{ sound: string }>;
    };
    expect(arg.notifications[0].sound).toBe('pop_ding.wav');
  });

  it('syncs daily repeating reminder and cancels when disabled', async () => {
    await syncDailyReminderNotification({ enabled: false, hour: 18, minute: 30 });
    expect(mocks.cancel).toHaveBeenCalledWith({
      notifications: [{ id: DAILY_REMINDER_NOTIFICATION_ID }]
    });
    expect(mocks.schedule).not.toHaveBeenCalled();

    const scheduled = await syncDailyReminderNotification({ enabled: true, hour: 18, minute: 30 });
    expect(scheduled).toBe(true);
    expect(mocks.schedule).toHaveBeenCalledTimes(1);
  });
});

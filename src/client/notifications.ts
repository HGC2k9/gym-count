import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

export const REST_TIMER_NOTIFICATION_ID = 1001;
export const DAILY_REMINDER_NOTIFICATION_ID = 1002;
export const WORKOUT_REMINDER_ACTION_TYPE = 'GYM_REMINDER_ACTIONS';
export const REST_TIMER_ACTION_TYPE = 'GYM_REST_ACTIONS';
export const START_WORKOUT_ACTION_ID = 'start_workout';
export const NEXT_SET_ACTION_ID = 'next_set';
export const ADD_30S_ACTION_ID = 'add_30s';

let initialized = false;

export async function ensureNotificationPermission(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const current = await LocalNotifications.checkPermissions();
    if (current.display === 'granted') return true;
    const req = await LocalNotifications.requestPermissions();
    return req.display === 'granted';
  } catch {
    return false;
  }
}

export async function initNativeNotifications(handlers: {
  onStartWorkout: () => void;
  onAddRest30s: () => void;
}): Promise<void> {
  if (initialized || !Capacitor.isNativePlatform()) return;
  initialized = true;

  try {
    await LocalNotifications.registerActionTypes({
      types: [
        {
          id: WORKOUT_REMINDER_ACTION_TYPE,
          actions: [
            {
              id: START_WORKOUT_ACTION_ID,
              title: 'Bắt đầu tập',
              foreground: true
            }
          ]
        },
        {
          id: REST_TIMER_ACTION_TYPE,
          actions: [
            {
              id: NEXT_SET_ACTION_ID,
              title: 'Vào hiệp tiếp',
              foreground: true
            },
            {
              id: ADD_30S_ACTION_ID,
              title: 'Thêm 30s',
              foreground: true
            }
          ]
        }
      ]
    });

    await LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
      if (event.actionId === ADD_30S_ACTION_ID) {
        handlers.onAddRest30s();
        return;
      }
      if (
        event.actionId === START_WORKOUT_ACTION_ID ||
        event.actionId === NEXT_SET_ACTION_ID ||
        event.notification?.id === DAILY_REMINDER_NOTIFICATION_ID ||
        event.notification?.id === REST_TIMER_NOTIFICATION_ID
      ) {
        handlers.onStartWorkout();
      }
    });
  } catch {
    // Non-fatal outside native runtime
  }
}

export async function scheduleRestTimerNotification(
  durationSec: number,
  exerciseName: string
): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  const granted = await ensureNotificationPermission();
  if (!granted) return false;

  try {
    await LocalNotifications.cancel({ notifications: [{ id: REST_TIMER_NOTIFICATION_ID }] });
    await LocalNotifications.schedule({
      notifications: [
        {
          id: REST_TIMER_NOTIFICATION_ID,
          title: 'Hết giờ nghỉ giữa hiệp!',
          body: `Vào hiệp tiếp theo — ${exerciseName}`,
          sound: 'pop_ding.wav',
          actionTypeId: REST_TIMER_ACTION_TYPE,
          schedule: {
            at: new Date(Date.now() + Math.max(1, durationSec) * 1000),
            allowWhileIdle: true
          }
        }
      ]
    });
    return true;
  } catch {
    return false;
  }
}

export async function cancelRestTimerNotification(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.cancel({ notifications: [{ id: REST_TIMER_NOTIFICATION_ID }] });
  } catch {
    // Ignore
  }
}

export async function syncDailyReminderNotification(options: {
  enabled: boolean;
  hour: number;
  minute: number;
}): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;

  try {
    await LocalNotifications.cancel({ notifications: [{ id: DAILY_REMINDER_NOTIFICATION_ID }] });
    if (!options.enabled) return true;

    const granted = await ensureNotificationPermission();
    if (!granted) return false;

    await LocalNotifications.schedule({
      notifications: [
        {
          id: DAILY_REMINDER_NOTIFICATION_ID,
          title: 'Đến giờ tập luyện cùng GYM Count!',
          body: 'Mở app để đếm reps AI hoặc ghi nhanh hiệp tập hôm nay.',
          sound: 'pop_ding.wav',
          actionTypeId: WORKOUT_REMINDER_ACTION_TYPE,
          schedule: {
            on: {
              hour: options.hour,
              minute: options.minute
            },
            repeats: true,
            allowWhileIdle: true
          }
        }
      ]
    });
    return true;
  } catch {
    return false;
  }
}

import { beforeEach, describe, expect, it, vi } from 'vitest';

const hapticsMock = vi.hoisted(() => ({
  impact: vi.fn(async () => {}),
  notification: vi.fn(async () => {})
}));

vi.mock('@capacitor/haptics', () => ({
  Haptics: {
    impact: hapticsMock.impact,
    notification: hapticsMock.notification
  },
  ImpactStyle: { Light: 'LIGHT', Medium: 'MEDIUM' },
  NotificationType: { Success: 'SUCCESS' }
}));

import { playRepFeedback, playTapHaptic } from '../src/client/feedback';

describe('audio and haptic feedback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fires light tap haptic only when enabled', async () => {
    await playTapHaptic(false);
    expect(hapticsMock.impact).not.toHaveBeenCalled();

    await playTapHaptic(true);
    expect(hapticsMock.impact).toHaveBeenCalledWith({ style: 'LIGHT' });
  });

  it('uses medium impact for reps and success notification for saves and PRs', async () => {
    await playRepFeedback({ sound: false, haptics: true, kind: 'rep' });
    expect(hapticsMock.impact).toHaveBeenCalledWith({ style: 'MEDIUM' });

    await playRepFeedback({ sound: false, haptics: true, kind: 'pr' });
    expect(hapticsMock.notification).toHaveBeenCalledWith({ type: 'SUCCESS' });
  });
});

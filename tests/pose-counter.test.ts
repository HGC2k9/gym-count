import { describe, expect, it } from 'vitest';
import {
  calculateAngle,
  EXERCISE_POSE_CONFIGS,
  RepCounterEngine,
  type PosePoint
} from '../src/client/pose-counter';
import type { BuiltinPosePreset } from '../src/client/types';

function makeLandmarks(): PosePoint[] {
  return Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.99 }));
}

function setTripletAngle(
  landmarks: PosePoint[],
  triplet: readonly [number, number, number],
  angleDeg: number
): void {
  const [aIdx, bIdx, cIdx] = triplet;
  const rad = (angleDeg * Math.PI) / 180;
  landmarks[aIdx] = { x: 0.5, y: 0.2, visibility: 0.98 };
  landmarks[bIdx] = { x: 0.5, y: 0.5, visibility: 0.98 };
  // Vector BA points straight up (0, -0.3). Place C at angleDeg from BA.
  landmarks[cIdx] = {
    x: 0.5 + 0.3 * Math.sin(rad),
    y: 0.5 - 0.3 * Math.cos(rad),
    visibility: 0.98
  };
}

describe('calculateAngle', () => {
  it('computes 90, 180, and 45 degree angles accurately', () => {
    expect(
      calculateAngle({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 })
    ).toBeCloseTo(90, 4);

    expect(
      calculateAngle({ x: 0, y: -1 }, { x: 0, y: 0 }, { x: 0, y: 1 })
    ).toBeCloseTo(180, 4);

    expect(
      calculateAngle({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 1 })
    ).toBeCloseTo(45, 4);
  });

  it('returns 0 for degenerate overlapping points', () => {
    expect(calculateAngle({ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 2 })).toBe(0);
  });
});

describe('RepCounterEngine', () => {
  const presets: BuiltinPosePreset[] = ['pullup', 'pushup', 'dip', 'situp', 'squat'];

  it.each(presets)('counts full reps for %s and ignores partial reps', (preset) => {
    const cfg = EXERCISE_POSE_CONFIGS[preset];
    const engine = new RepCounterEngine(preset);
    let t = 1000;

    const feed = (angle: number) => {
      const lm = makeLandmarks();
      setTripletAngle(lm, cfg.leftTriplet, angle);
      setTripletAngle(lm, cfg.rightTriplet, angle);
      let completedCount = 0;
      let last = engine.update(lm, t);
      for (let i = 0; i < 4; i += 1) {
        t += 120;
        last = engine.update(lm, t);
        if (last.repCompleted) completedCount += 1;
      }
      return { last, completedCount };
    };

    // Start in extended posture
    const ready = feed(cfg.startAngle + 15);
    expect(ready.last.detected).toBe(true);
    expect(ready.last.reps).toBe(0);

    // Partial rep (halfway down, never hits peakAngle) -> must not count
    feed((cfg.startAngle + cfg.peakAngle) / 2 + 12);
    const partialReturn = feed(cfg.startAngle + 10);
    expect(partialReturn.last.reps).toBe(0);
    expect(partialReturn.completedCount).toBe(0);

    // Full rep 1
    feed(cfg.peakAngle - 12);
    const rep1 = feed(cfg.startAngle + 10);
    expect(rep1.completedCount).toBe(1);
    expect(rep1.last.reps).toBe(1);

    // Full rep 2
    feed(cfg.peakAngle - 10);
    const rep2 = feed(cfg.startAngle + 12);
    expect(rep2.completedCount).toBe(1);
    expect(rep2.last.reps).toBe(2);
  });

  it('falls back to visible side when opposite side is occluded', () => {
    const cfg = EXERCISE_POSE_CONFIGS.pushup;
    const engine = new RepCounterEngine('pushup');

    const feedRightOnly = (angle: number, t: number) => {
      const lm = makeLandmarks();
      setTripletAngle(lm, cfg.rightTriplet, angle);
      for (const idx of cfg.leftTriplet) {
        lm[idx] = { x: 0, y: 0, visibility: 0.05 };
      }
      engine.update(lm, t);
      return engine.update(lm, t + 400);
    };

    feedRightOnly(165, 1000);
    feedRightOnly(75, 2000);
    const done = feedRightOnly(165, 3000);
    expect(done.detected).toBe(true);
    expect(done.reps).toBe(1);
  });

  it('does not detect when landmarks are missing or low visibility', () => {
    const engine = new RepCounterEngine('pullup');
    expect(engine.update(undefined, 1000).detected).toBe(false);

    const hidden = makeLandmarks().map((p) => ({ ...p, visibility: 0.1 }));
    expect(engine.update(hidden, 1500).detected).toBe(false);
  });
});

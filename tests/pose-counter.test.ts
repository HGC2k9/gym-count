import { describe, expect, it } from 'vitest';
import {
  calculateAngle,
  RepCounterEngine,
  type PosePoint
} from '../src/client/pose-counter';

function makeLandmarks(): PosePoint[] {
  return Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.99 }));
}

function setTriplet(
  lm: PosePoint[],
  triplet: readonly [number, number, number],
  a: PosePoint,
  b: PosePoint,
  c: PosePoint
): void {
  lm[triplet[0]] = { ...a, visibility: 0.98 };
  lm[triplet[1]] = { ...b, visibility: 0.98 };
  lm[triplet[2]] = { ...c, visibility: 0.98 };
}

/** Build a realistic horizontal push-up / plank pose with collinear shoulder-hip-ankle (~175°). */
function makeHorizontalPushupPose(elbowAngleDeg: number): PosePoint[] {
  const lm = makeLandmarks();
  const isBottom = elbowAngleDeg < 110;
  const sPos = isBottom ? { x: 0.3, y: 0.74 } : { x: 0.3, y: 0.62 };
  const ePos = isBottom ? { x: 0.19, y: 0.77 } : { x: 0.3, y: 0.74 };
  const wPos = { x: 0.3, y: 0.86 };
  const h = isBottom ? { x: 0.58, y: 0.76 } : { x: 0.58, y: 0.66 };
  const k = isBottom ? { x: 0.72, y: 0.77 } : { x: 0.72, y: 0.68 };
  const a = isBottom ? { x: 0.86, y: 0.78 } : { x: 0.86, y: 0.7 };

  setTriplet(lm, [11, 13, 15], sPos, ePos, wPos);
  setTriplet(lm, [12, 14, 16], sPos, ePos, wPos);
  lm[23] = { ...h, visibility: 0.98 };
  lm[24] = { ...h, visibility: 0.98 };
  lm[25] = { ...k, visibility: 0.98 };
  lm[26] = { ...k, visibility: 0.98 };
  lm[27] = { ...a, visibility: 0.98 };
  lm[28] = { ...a, visibility: 0.98 };
  return lm;
}

/** Build a standing upright pose waving arms (push-up cheat test). */
function makeStandingArmWavePose(elbowAngleDeg: number): PosePoint[] {
  const lm = makeLandmarks();
  const s = { x: 0.5, y: 0.3 };
  const e = { x: 0.5, y: 0.45 };
  const rad = ((180 - elbowAngleDeg) * Math.PI) / 180;
  const w = { x: e.x + 0.15 * Math.sin(rad), y: e.y + 0.15 * Math.cos(rad) };
  setTriplet(lm, [11, 13, 15], s, e, w);
  setTriplet(lm, [12, 14, 16], s, e, w);
  lm[23] = { x: 0.5, y: 0.6, visibility: 0.98 };
  lm[24] = { x: 0.5, y: 0.6, visibility: 0.98 };
  lm[25] = { x: 0.5, y: 0.78, visibility: 0.98 };
  lm[26] = { x: 0.5, y: 0.78, visibility: 0.98 };
  lm[27] = { x: 0.5, y: 0.95, visibility: 0.98 };
  lm[28] = { x: 0.5, y: 0.95, visibility: 0.98 };
  return lm;
}

function makePullupPose(phase: 'hang' | 'top', cheatStaticShoulder = false): PosePoint[] {
  const lm = makeLandmarks();
  const wristY = 0.15;
  const shoulderY = phase === 'hang' || cheatStaticShoulder ? 0.38 : 0.24;
  const hipY = shoulderY + 0.28;
  const elbow =
    phase === 'hang'
      ? { x: 0.42, y: 0.265 }
      : { x: 0.28, y: 0.3 }; // flexed ~70°
  setTriplet(lm, [11, 13, 15], { x: 0.42, y: shoulderY }, elbow, { x: 0.42, y: wristY });
  setTriplet(lm, [12, 14, 16], { x: 0.58, y: shoulderY }, { x: 1 - elbow.x, y: elbow.y }, { x: 0.58, y: wristY });
  lm[23] = { x: 0.43, y: hipY, visibility: 0.98 };
  lm[24] = { x: 0.57, y: hipY, visibility: 0.98 };
  return lm;
}

function makeCurlPose(elbowAngleDeg: number, swingElbowX = 0): PosePoint[] {
  const lm = makeLandmarks();
  const s = { x: 0.45, y: 0.3 };
  const e = { x: 0.45 + swingElbowX, y: 0.48 };
  const rad = ((180 - elbowAngleDeg) * Math.PI) / 180;
  const w = { x: e.x + 0.18 * Math.sin(rad), y: e.y + 0.18 * Math.cos(rad) };
  setTriplet(lm, [11, 13, 15], s, e, w);
  setTriplet(lm, [12, 14, 16], s, e, w);
  lm[23] = { x: 0.45, y: 0.6, visibility: 0.98 };
  lm[24] = { x: 0.45, y: 0.6, visibility: 0.98 };
  return lm;
}

function makeLateralRaisePose(abductionDeg: number, torsoShiftX = 0): PosePoint[] {
  const lm = makeLandmarks();
  const s = { x: 0.4 + torsoShiftX, y: 0.32 };
  const h = { x: 0.4, y: 0.62 };
  const rad = (abductionDeg * Math.PI) / 180;
  const e = { x: s.x - 0.18 * Math.sin(rad), y: s.y + 0.18 * Math.cos(rad) };
  lm[23] = { ...h, visibility: 0.98 };
  lm[24] = { ...h, visibility: 0.98 };
  lm[11] = { ...s, visibility: 0.98 };
  lm[12] = { ...s, visibility: 0.98 };
  lm[13] = { ...e, visibility: 0.98 };
  lm[14] = { ...e, visibility: 0.98 };
  lm[15] = { x: e.x - 0.12 * Math.sin(rad), y: e.y + 0.12 * Math.cos(rad), visibility: 0.98 };
  lm[16] = { ...lm[15] };
  return lm;
}

function makeSquatPose(kneeAngleDeg: number, dropHips: boolean): PosePoint[] {
  const lm = makeLandmarks();
  const isBottom = kneeAngleDeg < 120;
  if (!isBottom) {
    const s = { x: 0.5, y: 0.24 };
    const h = { x: 0.5, y: 0.52 };
    const k = { x: 0.51, y: 0.73 };
    const a = { x: 0.5, y: 0.94 };
    lm[11] = { ...s, visibility: 0.98 };
    lm[12] = { ...s, visibility: 0.98 };
    setTriplet(lm, [23, 25, 27], h, k, a);
    setTriplet(lm, [24, 26, 28], h, k, a);
    return lm;
  }

  const h = { x: 0.45, y: dropHips ? 0.72 : 0.52 };
  const s = { x: 0.48, y: h.y - 0.26 };
  const k = { x: 0.6, y: h.y };
  const a = { x: 0.6, y: h.y + 0.22 };
  lm[11] = { ...s, visibility: 0.98 };
  lm[12] = { ...s, visibility: 0.98 };
  setTriplet(lm, [23, 25, 27], h, k, a);
  setTriplet(lm, [24, 26, 28], h, k, a);
  return lm;
}

describe('calculateAngle', () => {
  it('computes 90, 180, and 45 degree angles accurately', () => {
    expect(calculateAngle({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(90, 4);
    expect(calculateAngle({ x: 0, y: -1 }, { x: 0, y: 0 }, { x: 0, y: 1 })).toBeCloseTo(180, 4);
    expect(calculateAngle({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 1 })).toBeCloseTo(45, 4);
  });
});

describe('Anti-Cheat RepCounterEngine', () => {
  function stepFrames(engine: RepCounterEngine, lm: PosePoint[], startMs: number, count = 4) {
    let completed = 0;
    let last = engine.update(lm, startMs);
    if (last.repCompleted) completed += 1;
    for (let i = 1; i < count; i += 1) {
      last = engine.update(lm, startMs + i * 140);
      if (last.repCompleted) completed += 1;
    }
    return { last, completed };
  }

  it('Push-up: counts horizontal straight-body reps and rejects standing arm waves', () => {
    const engine = new RepCounterEngine('pushup');

    // Anti-cheat: standing upright waving elbows must trigger invalid horizontal warning & 0 reps
    const cheat1 = stepFrames(engine, makeStandingArmWavePose(165), 1000);
    expect(cheat1.last.formQuality).toBe('invalid');
    expect(cheat1.last.formWarning).toContain('nằm ngang');
    stepFrames(engine, makeStandingArmWavePose(80), 2000);
    const cheatEnd = stepFrames(engine, makeStandingArmWavePose(165), 3000);
    expect(cheatEnd.last.reps).toBe(0);

    // Real horizontal push-up counts +1
    stepFrames(engine, makeHorizontalPushupPose(165), 4000);
    stepFrames(engine, makeHorizontalPushupPose(82), 5000);
    const valid = stepFrames(engine, makeHorizontalPushupPose(165), 6000);
    expect(valid.completed).toBe(1);
    expect(valid.last.reps).toBe(1);
  });

  it('Pull-up: requires vertical shoulder rise and rejects static-body arm bending', () => {
    const engine = new RepCounterEngine('pullup');

    stepFrames(engine, makePullupPose('hang'), 1000);
    // Cheat: bend arms without lifting shoulders upward
    const fakePeak = stepFrames(engine, makePullupPose('top', true), 2000);
    expect(fakePeak.last.formQuality).toBe('invalid');
    const fakeEnd = stepFrames(engine, makePullupPose('hang'), 3000);
    expect(fakeEnd.last.reps).toBe(0);

    // Valid pull-up: shoulders lift toward wrists
    stepFrames(engine, makePullupPose('top', false), 4000);
    const real = stepFrames(engine, makePullupPose('hang'), 5000);
    expect(real.completed).toBe(1);
    expect(real.last.reps).toBe(1);
  });

  it('Dumbbell Curl: counts strict curls and rejects elbow swinging', () => {
    const engine = new RepCounterEngine('curl');
    stepFrames(engine, makeCurlPose(165, 0), 1000);

    // Cheat: swing elbow far away from torso
    const swing = stepFrames(engine, makeCurlPose(48, 0.25), 2000);
    expect(swing.last.formQuality).toBe('invalid');
    const swingEnd = stepFrames(engine, makeCurlPose(165, 0), 3000);
    expect(swingEnd.last.reps).toBe(0);

    // Strict curl
    stepFrames(engine, makeCurlPose(45, 0), 4000);
    const valid = stepFrames(engine, makeCurlPose(165, 0), 5000);
    expect(valid.completed).toBe(1);
    expect(valid.last.reps).toBe(1);
  });

  it('Lateral Raise: tracks increasing abduction angle and blocks torso swaying', () => {
    const engine = new RepCounterEngine('lateral_raise');
    stepFrames(engine, makeLateralRaisePose(18, 0), 1000);
    stepFrames(engine, makeLateralRaisePose(85, 0), 2000);
    const valid = stepFrames(engine, makeLateralRaisePose(18, 0), 3000);
    expect(valid.completed).toBe(1);
    expect(valid.last.reps).toBe(1);

    // Sway torso sideways mid-raise -> invalid
    const sway = stepFrames(engine, makeLateralRaisePose(85, 0.18), 4000);
    expect(sway.last.formQuality).toBe('invalid');
  });

  it('Squat: requires hip Y drop near knee and rejects shallow/no-hip-drop cheat', () => {
    const engine = new RepCounterEngine('squat');
    stepFrames(engine, makeSquatPose(170, false), 1000);

    // Knee angle low without hip dropping -> blocked
    const noDrop = stepFrames(engine, makeSquatPose(90, false), 2000);
    expect(noDrop.last.formQuality).toBe('invalid');
    const noDropEnd = stepFrames(engine, makeSquatPose(170, false), 3000);
    expect(noDropEnd.last.reps).toBe(0);

    // Full depth squat with hip drop
    stepFrames(engine, makeSquatPose(90, true), 4000);
    const valid = stepFrames(engine, makeSquatPose(170, false), 5000);
    expect(valid.completed).toBe(1);
    expect(valid.last.reps).toBe(1);
  });

  it('Isometric Hold (Plank): accumulates seconds while straight and pauses when posture breaks', () => {
    const engine = new RepCounterEngine('plank');
    const validPlank = makeHorizontalPushupPose(170);
    const standing = makeStandingArmWavePose(170);

    engine.update(validPlank, 1000);
    engine.update(validPlank, 1400);
    engine.update(validPlank, 1800);
    const held = engine.update(validPlank, 2200);
    expect(held.trackingType).toBe('hold');
    expect(held.phase).toBe('holding');
    expect(held.holdSeconds).toBe(1);

    // Break form -> pauses cleanly
    const paused = engine.update(standing, 3000);
    expect(paused.formQuality).toBe('invalid');
    expect(paused.holdSeconds).toBe(1);
  });
});

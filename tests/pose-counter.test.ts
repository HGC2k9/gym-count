import { describe, expect, it } from 'vitest';
import {
  COCO,
  COCO_KEYPOINT_COUNT,
  RTMPOSE_MODEL_H,
  RTMPOSE_MODEL_W,
  RTMPOSE_SIMCC_SPLIT,
  RepCounterEngine,
  decodeSimCC,
  type PosePoint
} from '../src/client/pose-counter';

function makeCocoLandmarks(overrides: Partial<Record<number, PosePoint>>): PosePoint[] {
  const pts: PosePoint[] = Array.from({ length: COCO_KEYPOINT_COUNT }, () => ({
    x: 0.5,
    y: 0.5,
    visibility: 0.85
  }));
  for (const [idx, pt] of Object.entries(overrides)) {
    if (pt) pts[Number(idx)] = { visibility: 0.92, ...pt };
  }
  return pts;
}

describe('decodeSimCC', () => {
  it('decodes SimCC peaks with sub-pixel refinement and letterbox unprojection', () => {
    const xBins = RTMPOSE_MODEL_W * RTMPOSE_SIMCC_SPLIT;
    const yBins = RTMPOSE_MODEL_H * RTMPOSE_SIMCC_SPLIT;
    const simccX = new Float32Array(COCO_KEYPOINT_COUNT * xBins);
    const simccY = new Float32Array(COCO_KEYPOINT_COUNT * yBins);

    // Place COCO.NOSE at exact bin x=192 (with right neighbor higher -> 192.25 -> 96.125px), y=256 (128px)
    simccX[COCO.NOSE * xBins + 191] = 0.2;
    simccX[COCO.NOSE * xBins + 192] = 0.88;
    simccX[COCO.NOSE * xBins + 193] = 0.4;

    simccY[COCO.NOSE * yBins + 255] = 0.3;
    simccY[COCO.NOSE * yBins + 256] = 0.72;
    simccY[COCO.NOSE * yBins + 257] = 0.3;

    const points = decodeSimCC(simccX, simccY, {
      scale: 0.3,
      padX: 0,
      padY: 56,
      srcW: 640,
      srcH: 480
    });

    expect(points).toHaveLength(COCO_KEYPOINT_COUNT);
    expect(points[COCO.NOSE].x).toBeCloseTo(96.125 / 192, 4);
    expect(points[COCO.NOSE].y).toBeCloseTo((128 - 56) / 144, 4);
    expect(points[COCO.NOSE].visibility).toBeCloseTo(0.72, 4);
  });
});

describe('RepCounterEngine (COCO-17 RTMPose Anti-Cheat)', () => {
  it('counts a full horizontal push-up and rejects standing upright arm bends', () => {
    const engine = new RepCounterEngine('pushup');
    let t = 1000;

    // Anti-cheat: standing upright flexing elbow must be rejected
    const standingCheat = makeCocoLandmarks({
      [COCO.L_SHOULDER]: { x: 0.5, y: 0.25 },
      [COCO.R_SHOULDER]: { x: 0.52, y: 0.25, visibility: 0.4 },
      [COCO.L_ELBOW]: { x: 0.56, y: 0.38 },
      [COCO.L_WRIST]: { x: 0.46, y: 0.28 },
      [COCO.L_HIP]: { x: 0.5, y: 0.55 },
      [COCO.L_KNEE]: { x: 0.5, y: 0.75 },
      [COCO.L_ANKLE]: { x: 0.5, y: 0.92 }
    });
    const cheatTick = engine.update(standingCheat, t);
    expect(cheatTick.formQuality).toBe('invalid');
    expect(cheatTick.formWarning).toContain('nằm ngang');
    expect(cheatTick.reps).toBe(0);

    // Valid horizontal top plank position
    const topPlank = makeCocoLandmarks({
      [COCO.L_SHOULDER]: { x: 0.3, y: 0.5 },
      [COCO.R_SHOULDER]: { x: 0.3, y: 0.5, visibility: 0.4 },
      [COCO.L_ELBOW]: { x: 0.3, y: 0.65 },
      [COCO.L_WRIST]: { x: 0.32, y: 0.8 },
      [COCO.L_HIP]: { x: 0.55, y: 0.52 },
      [COCO.L_KNEE]: { x: 0.7, y: 0.52 },
      [COCO.L_ANKLE]: { x: 0.85, y: 0.52 }
    });
    // Valid bottom position (hands stay anchored on floor at y=0.80, body lowers horizontally)
    const bottomPlank = makeCocoLandmarks({
      [COCO.L_SHOULDER]: { x: 0.3, y: 0.72 },
      [COCO.R_SHOULDER]: { x: 0.3, y: 0.72, visibility: 0.4 },
      [COCO.L_ELBOW]: { x: 0.4, y: 0.73 },
      [COCO.L_WRIST]: { x: 0.32, y: 0.8 },
      [COCO.L_HIP]: { x: 0.55, y: 0.7 },
      [COCO.L_KNEE]: { x: 0.7, y: 0.69 },
      [COCO.L_ANKLE]: { x: 0.85, y: 0.68 }
    });

    for (let i = 0; i < 3; i += 1) {
      t += 120;
      engine.update(topPlank, t);
    }
    for (let i = 0; i < 4; i += 1) {
      t += 120;
      engine.update(bottomPlank, t);
    }
    let lastTick = engine.update(topPlank, (t += 120));
    for (let i = 0; i < 4; i += 1) {
      lastTick = engine.update(topPlank, (t += 120));
    }

    expect(engine.getReps()).toBe(1);
    expect(lastTick.reps).toBe(1);
  });

  it('requires real shoulder vertical displacement on pull-ups', () => {
    const engine = new RepCounterEngine('pullup');
    let t = 1000;

    const hang = makeCocoLandmarks({
      [COCO.L_WRIST]: { x: 0.42, y: 0.2 },
      [COCO.L_ELBOW]: { x: 0.41, y: 0.34 },
      [COCO.L_SHOULDER]: { x: 0.42, y: 0.48 },
      [COCO.L_HIP]: { x: 0.42, y: 0.72 }
    });

    // Cheat: bend arms to <= peakAngle while shoulders fail to rise >= 0.04
    const fakePull = makeCocoLandmarks({
      [COCO.L_WRIST]: { x: 0.42, y: 0.28 },
      [COCO.L_ELBOW]: { x: 0.32, y: 0.42 },
      [COCO.L_SHOULDER]: { x: 0.42, y: 0.46 },
      [COCO.L_HIP]: { x: 0.42, y: 0.7 }
    });

    for (let i = 0; i < 3; i += 1) engine.update(hang, (t += 120));
    let blockedTick = engine.update(fakePull, (t += 120));
    for (let i = 0; i < 4; i += 1) blockedTick = engine.update(fakePull, (t += 120));
    expect(blockedTick.formWarning).toContain('Kéo thân người lên cao');
    for (let i = 0; i < 4; i += 1) engine.update(hang, (t += 120));
    expect(engine.getReps()).toBe(0);

    // Real pull-up: wrists fixed at bar (y=0.20), shoulders pulled way up (y=0.28)
    const topPull = makeCocoLandmarks({
      [COCO.L_WRIST]: { x: 0.42, y: 0.2 },
      [COCO.L_ELBOW]: { x: 0.3, y: 0.35 },
      [COCO.L_SHOULDER]: { x: 0.42, y: 0.28 },
      [COCO.L_HIP]: { x: 0.42, y: 0.54 }
    });
    for (let i = 0; i < 4; i += 1) engine.update(topPull, (t += 120));
    for (let i = 0; i < 4; i += 1) engine.update(hang, (t += 120));
    expect(engine.getReps()).toBe(1);
  });

  it('locks elbow against torso on curls and blocks swinging elbows', () => {
    const engine = new RepCounterEngine('curl');
    let t = 1000;

    const curlDown = makeCocoLandmarks({
      [COCO.L_SHOULDER]: { x: 0.45, y: 0.25 },
      [COCO.L_ELBOW]: { x: 0.46, y: 0.42 },
      [COCO.L_WRIST]: { x: 0.47, y: 0.58 },
      [COCO.L_HIP]: { x: 0.45, y: 0.55 }
    });
    const curlUpStrict = makeCocoLandmarks({
      [COCO.L_SHOULDER]: { x: 0.45, y: 0.25 },
      [COCO.L_ELBOW]: { x: 0.46, y: 0.42 },
      [COCO.L_WRIST]: { x: 0.44, y: 0.26 },
      [COCO.L_HIP]: { x: 0.45, y: 0.55 }
    });
    const curlSwingCheat = makeCocoLandmarks({
      [COCO.L_SHOULDER]: { x: 0.45, y: 0.25 },
      [COCO.L_ELBOW]: { x: 0.7, y: 0.42 },
      [COCO.L_WRIST]: { x: 0.65, y: 0.25 },
      [COCO.L_HIP]: { x: 0.45, y: 0.55 }
    });

    for (let i = 0; i < 3; i += 1) engine.update(curlDown, (t += 120));
    const swingTick = engine.update(curlSwingCheat, (t += 120));
    expect(swingTick.formQuality).toBe('invalid');
    expect(swingTick.formWarning).toContain('khuỷu tay');

    for (let i = 0; i < 3; i += 1) engine.update(curlDown, (t += 120));
    for (let i = 0; i < 4; i += 1) engine.update(curlUpStrict, (t += 120));
    for (let i = 0; i < 4; i += 1) engine.update(curlDown, (t += 120));
    expect(engine.getReps()).toBe(1);
  });

  it('counts lateral raises using hip-shoulder-elbow abduction angle', () => {
    const engine = new RepCounterEngine('lateral_raise');
    let t = 1000;

    const armDown = makeCocoLandmarks({
      [COCO.L_HIP]: { x: 0.45, y: 0.55 },
      [COCO.L_SHOULDER]: { x: 0.45, y: 0.25 },
      [COCO.L_ELBOW]: { x: 0.42, y: 0.45 }
    });
    const armRaised = makeCocoLandmarks({
      [COCO.L_HIP]: { x: 0.45, y: 0.55 },
      [COCO.L_SHOULDER]: { x: 0.45, y: 0.25 },
      [COCO.L_ELBOW]: { x: 0.22, y: 0.25 }
    });

    for (let i = 0; i < 3; i += 1) engine.update(armDown, (t += 120));
    for (let i = 0; i < 4; i += 1) engine.update(armRaised, (t += 120));
    for (let i = 0; i < 4; i += 1) engine.update(armDown, (t += 120));
    expect(engine.getReps()).toBe(1);
  });

  it('verifies hip drop depth on squats and blocks shallow knee bends', () => {
    const engine = new RepCounterEngine('squat');
    let t = 1000;

    const stand = makeCocoLandmarks({
      [COCO.L_SHOULDER]: { x: 0.5, y: 0.22 },
      [COCO.L_HIP]: { x: 0.5, y: 0.5 },
      [COCO.L_KNEE]: { x: 0.5, y: 0.72 },
      [COCO.L_ANKLE]: { x: 0.5, y: 0.92 }
    });
    const shallowCheat = makeCocoLandmarks({
      [COCO.L_SHOULDER]: { x: 0.5, y: 0.24 },
      [COCO.L_HIP]: { x: 0.5, y: 0.52 },
      [COCO.L_KNEE]: { x: 0.7, y: 0.7 },
      [COCO.L_ANKLE]: { x: 0.5, y: 0.92 }
    });
    const deepSquat = makeCocoLandmarks({
      [COCO.L_SHOULDER]: { x: 0.46, y: 0.48 },
      [COCO.L_HIP]: { x: 0.44, y: 0.72 },
      [COCO.L_KNEE]: { x: 0.58, y: 0.72 },
      [COCO.L_ANKLE]: { x: 0.52, y: 0.92 }
    });

    for (let i = 0; i < 3; i += 1) engine.update(stand, (t += 120));
    let cheatTick = engine.update(shallowCheat, (t += 120));
    for (let i = 0; i < 4; i += 1) cheatTick = engine.update(shallowCheat, (t += 120));
    expect(cheatTick.formWarning).toContain('Hạ thấp hông');
    for (let i = 0; i < 4; i += 1) engine.update(stand, (t += 120));
    expect(engine.getReps()).toBe(0);

    for (let i = 0; i < 4; i += 1) engine.update(deepSquat, (t += 120));
    for (let i = 0; i < 4; i += 1) engine.update(stand, (t += 120));
    expect(engine.getReps()).toBe(1);
  });

  it('accumulates hold seconds on plank only when aligned horizontally', () => {
    const engine = new RepCounterEngine('plank');
    const goodPlank = makeCocoLandmarks({
      [COCO.L_SHOULDER]: { x: 0.25, y: 0.6 },
      [COCO.L_HIP]: { x: 0.55, y: 0.6 },
      [COCO.L_ANKLE]: { x: 0.85, y: 0.6 }
    });
    const standingPose = makeCocoLandmarks({
      [COCO.L_SHOULDER]: { x: 0.5, y: 0.2 },
      [COCO.L_HIP]: { x: 0.5, y: 0.55 },
      [COCO.L_ANKLE]: { x: 0.5, y: 0.9 }
    });

    engine.update(goodPlank, 1000);
    engine.update(goodPlank, 1500);
    engine.update(goodPlank, 2000);
    engine.update(goodPlank, 2500);
    const held = engine.update(goodPlank, 3000);
    expect(held.phase).toBe('holding');
    expect(held.holdSeconds).toBe(2);
    expect(held.avgConfidence).toBeGreaterThanOrEqual(80);

    const paused = engine.update(standingPose, 4000);
    expect(paused.formQuality).toBe('invalid');
    expect(paused.holdSeconds).toBe(2);
  });

  it('supports easy sensitivity relaxed peak thresholds and preferred side', () => {
    const easyEngine = new RepCounterEngine('squat', {
      sensitivity: 'easy',
      preferredSide: 'left'
    });
    let t = 1000;
    const stand = makeCocoLandmarks({
      [COCO.L_SHOULDER]: { x: 0.5, y: 0.22 },
      [COCO.L_HIP]: { x: 0.5, y: 0.5 },
      [COCO.L_KNEE]: { x: 0.5, y: 0.72 },
      [COCO.L_ANKLE]: { x: 0.5, y: 0.92 }
    });
    // Squat at ~110 deg (strict peakAngle=102 rejects it, easy peakAngle=114 counts it)
    const moderateSquat = makeCocoLandmarks({
      [COCO.L_SHOULDER]: { x: 0.48, y: 0.35 },
      [COCO.L_HIP]: { x: 0.46, y: 0.63 },
      [COCO.L_KNEE]: { x: 0.58, y: 0.72 },
      [COCO.L_ANKLE]: { x: 0.52, y: 0.92 }
    });

    const strictEngine = new RepCounterEngine('squat', { sensitivity: 'strict' });
    let st = 1000;
    for (let i = 0; i < 3; i += 1) strictEngine.update(stand, (st += 120));
    for (let i = 0; i < 4; i += 1) strictEngine.update(moderateSquat, (st += 120));
    for (let i = 0; i < 4; i += 1) strictEngine.update(stand, (st += 120));
    expect(strictEngine.getReps()).toBe(0);

    for (let i = 0; i < 3; i += 1) easyEngine.update(stand, (t += 120));
    for (let i = 0; i < 4; i += 1) easyEngine.update(moderateSquat, (t += 120));
    for (let i = 0; i < 4; i += 1) easyEngine.update(stand, (t += 120));
    expect(easyEngine.getReps()).toBe(1);
  });
});

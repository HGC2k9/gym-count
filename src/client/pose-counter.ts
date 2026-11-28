import * as ort from 'onnxruntime-web';
import type {
  AiPreferredSide,
  AiSensitivity,
  BuiltinPosePreset,
  TrackingType
} from './types';

export const RTMPOSE_MODEL_W = 192;
export const RTMPOSE_MODEL_H = 256;
export const RTMPOSE_SIMCC_SPLIT = 2;
export const COCO_KEYPOINT_COUNT = 17;

/** Standard COCO-17 keypoint indices emitted by RTMPose. */
export const COCO = {
  NOSE: 0,
  L_EYE: 1,
  R_EYE: 2,
  L_EAR: 3,
  R_EAR: 4,
  L_SHOULDER: 5,
  R_SHOULDER: 6,
  L_ELBOW: 7,
  R_ELBOW: 8,
  L_WRIST: 9,
  R_WRIST: 10,
  L_HIP: 11,
  R_HIP: 12,
  L_KNEE: 13,
  R_KNEE: 14,
  L_ANKLE: 15,
  R_ANKLE: 16
} as const;

export interface PosePoint {
  x: number;
  y: number;
  visibility?: number;
}

export type JointTriplet = readonly [number, number, number];

export type FormValidationMode =
  | 'vertical_pull'
  | 'vertical_dip'
  | 'horizontal_push'
  | 'curl_strict'
  | 'wrist_curl'
  | 'overhead_tricep'
  | 'shoulder_raise'
  | 'shoulder_press'
  | 'bent_row'
  | 'chest_fly'
  | 'lower_depth'
  | 'core_situp'
  | 'hold_plank'
  | 'hold_hang';

export interface ExercisePoseConfig {
  id: BuiltinPosePreset;
  label: string;
  trackingType: TrackingType;
  leftTriplet: JointTriplet;
  rightTriplet: JointTriplet;
  direction: 'decreasing' | 'increasing';
  startAngle: number;
  peakAngle: number;
  minVisibility: number;
  validationMode: FormValidationMode;
  hint: string;
}

export type RepPhase = 'waiting' | 'ready' | 'active' | 'peak' | 'holding';
export type FormQuality = 'good' | 'partial' | 'invalid';

export interface RepTickResult {
  detected: boolean;
  trackingType: TrackingType;
  reps: number;
  holdSeconds: number;
  repCompleted: boolean;
  phase: RepPhase;
  formQuality: FormQuality;
  formWarning: string | null;
  angleDeg: number | null;
  romProgress: number;
  activeTriplet: JointTriplet | null;
  avgConfidence: number;
  fps?: number;
  statusText: string;
}

export const EXERCISE_POSE_CONFIGS: Record<BuiltinPosePreset, ExercisePoseConfig> = {
  pullup: {
    id: 'pullup',
    label: 'Pull-up / Chin-up',
    trackingType: 'reps',
    leftTriplet: [COCO.L_SHOULDER, COCO.L_ELBOW, COCO.L_WRIST],
    rightTriplet: [COCO.R_SHOULDER, COCO.R_ELBOW, COCO.R_WRIST],
    direction: 'decreasing',
    startAngle: 145,
    peakAngle: 80,
    minVisibility: 0.12,
    validationMode: 'vertical_pull',
    hint: 'Treo thẳng người, tay cố định trên xà và kéo vai lên cao'
  },
  dip: {
    id: 'dip',
    label: 'Dip',
    trackingType: 'reps',
    leftTriplet: [COCO.L_SHOULDER, COCO.L_ELBOW, COCO.L_WRIST],
    rightTriplet: [COCO.R_SHOULDER, COCO.R_ELBOW, COCO.R_WRIST],
    direction: 'decreasing',
    startAngle: 150,
    peakAngle: 95,
    minVisibility: 0.12,
    validationMode: 'vertical_dip',
    hint: 'Khóa thẳng tay trên xà, hạ thấp vai sâu rồi đẩy thẳng lên'
  },
  pushup: {
    id: 'pushup',
    label: 'Push-up',
    trackingType: 'reps',
    leftTriplet: [COCO.L_SHOULDER, COCO.L_ELBOW, COCO.L_WRIST],
    rightTriplet: [COCO.R_SHOULDER, COCO.R_ELBOW, COCO.R_WRIST],
    direction: 'decreasing',
    startAngle: 150,
    peakAngle: 95,
    minVisibility: 0.12,
    validationMode: 'horizontal_push',
    hint: 'Nằm ngang thẳng vai–hông–cổ chân (160°–180°), hạ ngực sâu'
  },
  curl: {
    id: 'curl',
    label: 'Bicep / Hammer Curl',
    trackingType: 'reps',
    leftTriplet: [COCO.L_SHOULDER, COCO.L_ELBOW, COCO.L_WRIST],
    rightTriplet: [COCO.R_SHOULDER, COCO.R_ELBOW, COCO.R_WRIST],
    direction: 'decreasing',
    startAngle: 145,
    peakAngle: 55,
    minVisibility: 0.12,
    validationMode: 'curl_strict',
    hint: 'Đứng thẳng, khóa khuỷu tay áp sát thân không vung vai'
  },
  wrist_curl: {
    id: 'wrist_curl',
    label: 'Wrist Curl',
    trackingType: 'reps',
    leftTriplet: [COCO.L_SHOULDER, COCO.L_ELBOW, COCO.L_WRIST],
    rightTriplet: [COCO.R_SHOULDER, COCO.R_ELBOW, COCO.R_WRIST],
    direction: 'decreasing',
    startAngle: 148,
    peakAngle: 105,
    minVisibility: 0.12,
    validationMode: 'wrist_curl',
    hint: 'Giữ khuỷu tay cố định, gập cẳng và cổ tay hết biên độ'
  },
  overhead_tricep: {
    id: 'overhead_tricep',
    label: 'Overhead Tricep Extension',
    trackingType: 'reps',
    leftTriplet: [COCO.L_SHOULDER, COCO.L_ELBOW, COCO.L_WRIST],
    rightTriplet: [COCO.R_SHOULDER, COCO.R_ELBOW, COCO.R_WRIST],
    direction: 'decreasing',
    startAngle: 155,
    peakAngle: 75,
    minVisibility: 0.12,
    validationMode: 'overhead_tricep',
    hint: 'Giữ khuỷu tay hướng lên cao cạnh đầu, hạ tạ sau gáy rồi duỗi thẳng'
  },
  lateral_raise: {
    id: 'lateral_raise',
    label: 'Lateral Raise',
    trackingType: 'reps',
    leftTriplet: [COCO.L_HIP, COCO.L_SHOULDER, COCO.L_ELBOW],
    rightTriplet: [COCO.R_HIP, COCO.R_SHOULDER, COCO.R_ELBOW],
    direction: 'increasing',
    startAngle: 32,
    peakAngle: 76,
    minVisibility: 0.12,
    validationMode: 'shoulder_raise',
    hint: 'Đứng thẳng, giang tay ngang vai tới 75°–90° rồi hạ chậm'
  },
  front_raise: {
    id: 'front_raise',
    label: 'Front Raise',
    trackingType: 'reps',
    leftTriplet: [COCO.L_HIP, COCO.L_SHOULDER, COCO.L_ELBOW],
    rightTriplet: [COCO.R_HIP, COCO.R_SHOULDER, COCO.R_ELBOW],
    direction: 'increasing',
    startAngle: 32,
    peakAngle: 76,
    minVisibility: 0.12,
    validationMode: 'shoulder_raise',
    hint: 'Đứng thẳng giữ lưng cố định, nâng thẳng tay ra trước ngang vai'
  },
  shoulder_press: {
    id: 'shoulder_press',
    label: 'Shoulder Press',
    trackingType: 'reps',
    leftTriplet: [COCO.L_SHOULDER, COCO.L_ELBOW, COCO.L_WRIST],
    rightTriplet: [COCO.R_SHOULDER, COCO.R_ELBOW, COCO.R_WRIST],
    direction: 'increasing',
    startAngle: 90,
    peakAngle: 155,
    minVisibility: 0.12,
    validationMode: 'shoulder_press',
    hint: 'Đứng thẳng, đưa tay ngang vai rồi đẩy thẳng qua đầu'
  },
  row: {
    id: 'row',
    label: 'Dumbbell Row',
    trackingType: 'reps',
    leftTriplet: [COCO.L_SHOULDER, COCO.L_ELBOW, COCO.L_WRIST],
    rightTriplet: [COCO.R_SHOULDER, COCO.R_ELBOW, COCO.R_WRIST],
    direction: 'decreasing',
    startAngle: 150,
    peakAngle: 88,
    minVisibility: 0.12,
    validationMode: 'bent_row',
    hint: 'Gập hông nghiêng lưng về trước, kéo khuỷu tay sát hông'
  },
  fly: {
    id: 'fly',
    label: 'Dumbbell Fly',
    trackingType: 'reps',
    leftTriplet: [COCO.L_HIP, COCO.L_SHOULDER, COCO.L_WRIST],
    rightTriplet: [COCO.R_HIP, COCO.R_SHOULDER, COCO.R_WRIST],
    direction: 'decreasing',
    startAngle: 135,
    peakAngle: 82,
    minVisibility: 0.12,
    validationMode: 'chest_fly',
    hint: 'Nằm ngửa trên ghế, mở rộng hai tay rồi ép tạ lên trước ngực'
  },
  squat: {
    id: 'squat',
    label: 'Squat',
    trackingType: 'reps',
    leftTriplet: [COCO.L_HIP, COCO.L_KNEE, COCO.L_ANKLE],
    rightTriplet: [COCO.R_HIP, COCO.R_KNEE, COCO.R_ANKLE],
    direction: 'decreasing',
    startAngle: 155,
    peakAngle: 102,
    minVisibility: 0.12,
    validationMode: 'lower_depth',
    hint: 'Đứng thẳng toàn thân, hạ hông xuống ngang/thấp hơn gối rồi đứng lên'
  },
  situp: {
    id: 'situp',
    label: 'Sit-up',
    trackingType: 'reps',
    leftTriplet: [COCO.L_SHOULDER, COCO.L_HIP, COCO.L_KNEE],
    rightTriplet: [COCO.R_SHOULDER, COCO.R_HIP, COCO.R_KNEE],
    direction: 'decreasing',
    startAngle: 122,
    peakAngle: 80,
    minVisibility: 0.12,
    validationMode: 'core_situp',
    hint: 'Quay ngang người, giữ hông cố định và gập ngực về phía gối'
  },
  plank: {
    id: 'plank',
    label: 'Plank',
    trackingType: 'hold',
    leftTriplet: [COCO.L_SHOULDER, COCO.L_HIP, COCO.L_ANKLE],
    rightTriplet: [COCO.R_SHOULDER, COCO.R_HIP, COCO.R_ANKLE],
    direction: 'increasing',
    startAngle: 155,
    peakAngle: 175,
    minVisibility: 0.12,
    validationMode: 'hold_plank',
    hint: 'Giữ thân ngang thẳng hàng vai–hông–cổ chân để máy tự bấm giây'
  },
  dead_hang: {
    id: 'dead_hang',
    label: 'Dead Hang',
    trackingType: 'hold',
    leftTriplet: [COCO.L_SHOULDER, COCO.L_ELBOW, COCO.L_WRIST],
    rightTriplet: [COCO.R_SHOULDER, COCO.R_ELBOW, COCO.R_WRIST],
    direction: 'increasing',
    startAngle: 145,
    peakAngle: 175,
    minVisibility: 0.12,
    validationMode: 'hold_hang',
    hint: 'Hai tay duỗi thẳng nắm cố định trên xà đơn để tự bấm giờ'
  }
};

export const SKELETON_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [COCO.NOSE, COCO.L_SHOULDER],
  [COCO.NOSE, COCO.R_SHOULDER],
  [COCO.L_SHOULDER, COCO.R_SHOULDER],
  [COCO.L_SHOULDER, COCO.L_ELBOW],
  [COCO.L_ELBOW, COCO.L_WRIST],
  [COCO.R_SHOULDER, COCO.R_ELBOW],
  [COCO.R_ELBOW, COCO.R_WRIST],
  [COCO.L_SHOULDER, COCO.L_HIP],
  [COCO.R_SHOULDER, COCO.R_HIP],
  [COCO.L_HIP, COCO.R_HIP],
  [COCO.L_HIP, COCO.L_KNEE],
  [COCO.L_KNEE, COCO.L_ANKLE],
  [COCO.R_HIP, COCO.R_KNEE],
  [COCO.R_KNEE, COCO.R_ANKLE]
];

export interface LetterboxMeta {
  scale: number;
  padX: number;
  padY: number;
  srcW: number;
  srcH: number;
}

const IMAGENET_MEAN = [123.675, 116.28, 103.53] as const;
const IMAGENET_STD = [58.395, 57.12, 57.375] as const;

/**
 * Aspect-preserving letterbox resize of a video frame into 192x256 RGB NCHW tensor.
 */
export function preprocessVideoToRtmposeTensor(
  video: HTMLVideoElement,
  prepCanvas: HTMLCanvasElement,
  tensorBuffer: Float32Array
): LetterboxMeta {
  const srcW = video.videoWidth || 640;
  const srcH = video.videoHeight || 480;
  if (prepCanvas.width !== RTMPOSE_MODEL_W || prepCanvas.height !== RTMPOSE_MODEL_H) {
    prepCanvas.width = RTMPOSE_MODEL_W;
    prepCanvas.height = RTMPOSE_MODEL_H;
  }

  const scale = Math.min(RTMPOSE_MODEL_W / srcW, RTMPOSE_MODEL_H / srcH);
  const drawW = Math.round(srcW * scale);
  const drawH = Math.round(srcH * scale);
  const padX = Math.floor((RTMPOSE_MODEL_W - drawW) / 2);
  const padY = Math.floor((RTMPOSE_MODEL_H - drawH) / 2);

  const ctx = prepCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { scale, padX, padY, srcW, srcH };

  ctx.fillStyle = '#727272';
  ctx.fillRect(0, 0, RTMPOSE_MODEL_W, RTMPOSE_MODEL_H);
  ctx.drawImage(video, 0, 0, srcW, srcH, padX, padY, drawW, drawH);

  const imgData = ctx.getImageData(0, 0, RTMPOSE_MODEL_W, RTMPOSE_MODEL_H).data;
  const planeSize = RTMPOSE_MODEL_W * RTMPOSE_MODEL_H;

  for (let i = 0; i < planeSize; i += 1) {
    const px = i * 4;
    tensorBuffer[i] = (imgData[px] - IMAGENET_MEAN[0]) / IMAGENET_STD[0];
    tensorBuffer[planeSize + i] = (imgData[px + 1] - IMAGENET_MEAN[1]) / IMAGENET_STD[1];
    tensorBuffer[planeSize * 2 + i] = (imgData[px + 2] - IMAGENET_MEAN[2]) / IMAGENET_STD[2];
  }

  return { scale, padX, padY, srcW, srcH };
}

/**
 * Decode RTMPose SimCC 1D outputs (`simcc_x` [1,17,384], `simcc_y` [1,17,512])
 * with sub-pixel refinement and project back to normalized [0..1] video coordinates.
 */
export function decodeSimCC(
  simccX: Float32Array | readonly number[],
  simccY: Float32Array | readonly number[],
  meta: LetterboxMeta
): PosePoint[] {
  const xBins = RTMPOSE_MODEL_W * RTMPOSE_SIMCC_SPLIT; // 384
  const yBins = RTMPOSE_MODEL_H * RTMPOSE_SIMCC_SPLIT; // 512
  const keypoints: PosePoint[] = new Array(COCO_KEYPOINT_COUNT);

  const denomW = Math.max(1, meta.srcW * meta.scale);
  const denomH = Math.max(1, meta.srcH * meta.scale);

  for (let k = 0; k < COCO_KEYPOINT_COUNT; k += 1) {
    const xBase = k * xBins;
    let bestX = 0;
    let maxX = -Infinity;
    for (let i = 0; i < xBins; i += 1) {
      const v = simccX[xBase + i];
      if (v > maxX) {
        maxX = v;
        bestX = i;
      }
    }

    const yBase = k * yBins;
    let bestY = 0;
    let maxY = -Infinity;
    for (let j = 0; j < yBins; j += 1) {
      const v = simccY[yBase + j];
      if (v > maxY) {
        maxY = v;
        bestY = j;
      }
    }

    // Sub-pixel quadratic nudge using neighboring SimCC bins
    let subX = bestX;
    if (bestX > 0 && bestX < xBins - 1) {
      const left = simccX[xBase + bestX - 1];
      const right = simccX[xBase + bestX + 1];
      if (right !== left) subX += right > left ? 0.25 : -0.25;
    }

    let subY = bestY;
    if (bestY > 0 && bestY < yBins - 1) {
      const up = simccY[yBase + bestY - 1];
      const down = simccY[yBase + bestY + 1];
      if (down !== up) subY += down > up ? 0.25 : -0.25;
    }

    const modelPxX = subX / RTMPOSE_SIMCC_SPLIT;
    const modelPxY = subY / RTMPOSE_SIMCC_SPLIT;

    const normX = Math.max(0, Math.min(1, (modelPxX - meta.padX) / denomW));
    const normY = Math.max(0, Math.min(1, (modelPxY - meta.padY) / denomH));
    const score = Math.max(0, Math.min(1, Math.min(maxX, maxY)));

    keypoints[k] = { x: normX, y: normY, visibility: score };
  }

  return keypoints;
}

/** Compute interior joint angle ABC in degrees [0..180]. */
export function calculateAngle(a: PosePoint, b: PosePoint, c: PosePoint): number {
  const bax = a.x - b.x;
  const bay = a.y - b.y;
  const bcx = c.x - b.x;
  const bcy = c.y - b.y;
  const magA = Math.hypot(bax, bay);
  const magC = Math.hypot(bcx, bcy);
  if (magA < 1e-6 || magC < 1e-6) return 0;

  const cosTheta = Math.max(-1, Math.min(1, (bax * bcx + bay * bcy) / (magA * magC)));
  return (Math.acos(cosTheta) * 180) / Math.PI;
}

function isVisible(pt: PosePoint | undefined, minVis = 0.1): pt is PosePoint {
  return Boolean(pt && (pt.visibility ?? 1) >= minVis);
}

function tripletVisibility(landmarks: readonly PosePoint[], triplet: JointTriplet): number {
  const [i, j, k] = triplet;
  const a = landmarks[i];
  const b = landmarks[j];
  const c = landmarks[k];
  if (!a || !b || !c) return 0;
  return Math.min(a.visibility ?? 1, b.visibility ?? 1, c.visibility ?? 1);
}

function pickBestSide(
  landmarks: readonly PosePoint[],
  leftTriplet: JointTriplet,
  rightTriplet: JointTriplet,
  minVis: number,
  preferredSide: 'left' | 'right' | null
): { side: 'left' | 'right'; triplet: JointTriplet; angle: number } | null {
  const lv = tripletVisibility(landmarks, leftTriplet);
  const rv = tripletVisibility(landmarks, rightTriplet);
  if (lv < minVis && rv < minVis) return null;

  let useLeft: boolean;
  if (preferredSide === 'left' && lv >= minVis) useLeft = true;
  else if (preferredSide === 'right' && rv >= minVis) useLeft = false;
  else useLeft = lv >= rv;

  const t = useLeft ? leftTriplet : rightTriplet;
  const angle = calculateAngle(landmarks[t[0]], landmarks[t[1]], landmarks[t[2]]);
  return { side: useLeft ? 'left' : 'right', triplet: t, angle };
}

function getTorsoMetrics(landmarks: readonly PosePoint[], side: 'left' | 'right') {
  const s = landmarks[side === 'left' ? COCO.L_SHOULDER : COCO.R_SHOULDER];
  const e = landmarks[side === 'left' ? COCO.L_ELBOW : COCO.R_ELBOW];
  const w = landmarks[side === 'left' ? COCO.L_WRIST : COCO.R_WRIST];
  const h = landmarks[side === 'left' ? COCO.L_HIP : COCO.R_HIP];
  const k = landmarks[side === 'left' ? COCO.L_KNEE : COCO.R_KNEE];
  const a = landmarks[side === 'left' ? COCO.L_ANKLE : COCO.R_ANKLE];

  const dx = Math.abs(s.x - h.x);
  const dy = Math.abs(s.y - h.y);
  const torsoLen = Math.hypot(dx, dy);
  const angleFromVertical = (Math.atan2(dx, Math.max(1e-4, dy)) * 180) / Math.PI;
  const bodyLineAngle =
    isVisible(h, 0.1) && isVisible(a, 0.1) ? calculateAngle(s, h, a) : 175;

  return { s, e, w, h, k, a, torsoLen, angleFromVertical, bodyLineAngle };
}

interface Baseline {
  shoulderX: number;
  shoulderY: number;
  elbowX: number;
  elbowY: number;
  wristY: number;
  hipY: number;
}

/**
 * Full-body & anti-cheat COCO-17 pose engine supporting rep counting and isometric holds.
 */
export class RepCounterEngine {
  private config: ExercisePoseConfig;
  private reps = 0;
  private holdMs = 0;
  private lastHoldTickMs: number | null = null;
  private phase: RepPhase = 'waiting';
  private smoothedAngle: number | null = null;
  private lastRepAt = 0;
  private baseline: Baseline | null = null;
  private peakReachedWithValidForm = false;
  private lockedSide: 'left' | 'right' | null = null;
  private sensitivity: AiSensitivity;
  private preferredSide: AiPreferredSide;

  constructor(
    preset: BuiltinPosePreset,
    options: { sensitivity?: AiSensitivity; preferredSide?: AiPreferredSide } = {}
  ) {
    this.config = EXERCISE_POSE_CONFIGS[preset];
    this.sensitivity = options.sensitivity ?? 'strict';
    this.preferredSide = options.preferredSide ?? 'auto';
  }

  setOptions(options: { sensitivity?: AiSensitivity; preferredSide?: AiPreferredSide }): void {
    if (options.sensitivity) this.sensitivity = options.sensitivity;
    if (options.preferredSide) this.preferredSide = options.preferredSide;
  }

  setExercise(preset: BuiltinPosePreset): void {
    if (this.config.id === preset) return;
    this.config = EXERCISE_POSE_CONFIGS[preset];
    this.reset(true);
  }

  reset(resetScore = true): void {
    if (resetScore) {
      this.reps = 0;
      this.holdMs = 0;
    }
    this.lastHoldTickMs = null;
    this.phase = 'waiting';
    this.smoothedAngle = null;
    this.lastRepAt = 0;
    this.baseline = null;
    this.peakReachedWithValidForm = false;
    this.lockedSide = null;
  }

  getReps(): number {
    return this.reps;
  }

  getHoldSeconds(): number {
    return Math.floor(this.holdMs / 1000);
  }

  getConfig(): ExercisePoseConfig {
    return this.config;
  }

  private captureBaseline(m: ReturnType<typeof getTorsoMetrics>): Baseline {
    return {
      shoulderX: m.s.x,
      shoulderY: m.s.y,
      elbowX: m.e.x,
      elbowY: m.e.y,
      wristY: m.w.y,
      hipY: m.h.y
    };
  }

  private validatePosture(
    landmarks: readonly PosePoint[],
    side: 'left' | 'right',
    angle: number
  ): { valid: boolean; warning: string | null } {
    const m = getTorsoMetrics(landmarks, side);
    const hasHip = isVisible(m.h, 0.1);

    switch (this.config.validationMode) {
      case 'horizontal_push': {
        if (!hasHip || m.angleFromVertical < 48) {
          return { valid: false, warning: 'Vào tư thế nằm ngang' };
        }
        if (isVisible(m.a, 0.1) && m.bodyLineAngle < 150) {
          return { valid: false, warning: 'Giữ thẳng vai – hông – cổ chân (160°–180°)' };
        }
        if (this.baseline && Math.abs(m.w.y - this.baseline.wristY) > 0.11) {
          return { valid: false, warning: 'Giữ hai tay cố định trên sàn' };
        }
        return { valid: true, warning: null };
      }

      case 'vertical_pull': {
        if (hasHip && m.angleFromVertical > 40) {
          return { valid: false, warning: 'Giữ thân người thẳng đứng trên xà' };
        }
        if (m.w.y > m.s.y + 0.05) {
          return { valid: false, warning: 'Đưa tay nắm xà phía trên vai' };
        }
        if (this.baseline && Math.abs(m.w.y - this.baseline.wristY) > 0.095) {
          return { valid: false, warning: 'Giữ tay cố định trên xà — không vung tay' };
        }
        return { valid: true, warning: null };
      }

      case 'vertical_dip': {
        if (hasHip && m.angleFromVertical > 42) {
          return { valid: false, warning: 'Giữ thân trên thẳng đứng trên xà kép' };
        }
        if (this.baseline && Math.abs(m.w.y - this.baseline.wristY) > 0.095) {
          return { valid: false, warning: 'Giữ tay cố định trên xà kép' };
        }
        return { valid: true, warning: null };
      }

      case 'curl_strict': {
        if (hasHip && m.angleFromVertical > 30) {
          return { valid: false, warning: 'Đứng thẳng — không ngả lưng lấy đà' };
        }
        const torsoScale = Math.max(0.18, m.torsoLen);
        if (Math.abs(m.e.x - m.s.x) > torsoScale * 0.72) {
          return { valid: false, warning: 'Khóa khuỷu tay áp sát thân người' };
        }
        if (this.baseline && Math.abs(m.e.y - this.baseline.elbowY) > 0.095) {
          return { valid: false, warning: 'Không vung khuỷu tay lên theo tạ' };
        }
        return { valid: true, warning: null };
      }

      case 'wrist_curl': {
        if (this.baseline && Math.abs(m.e.y - this.baseline.elbowY) > 0.085) {
          return { valid: false, warning: 'Giữ khuỷu tay cố định, chỉ gập cổ tay' };
        }
        return { valid: true, warning: null };
      }

      case 'overhead_tricep': {
        if (hasHip && m.angleFromVertical > 30) {
          return { valid: false, warning: 'Đứng/ngồi thẳng lưng' };
        }
        if (m.e.y > m.s.y + 0.08) {
          return { valid: false, warning: 'Giữ khuỷu tay giơ cao qua đầu' };
        }
        return { valid: true, warning: null };
      }

      case 'shoulder_raise': {
        if (hasHip && m.angleFromVertical > 28) {
          return { valid: false, warning: 'Đứng thẳng — không đánh võng lưng' };
        }
        if (this.baseline && Math.abs(m.s.x - this.baseline.shoulderX) > 0.085) {
          return { valid: false, warning: 'Giữ vai ổn định, không lắc thân' };
        }
        return { valid: true, warning: null };
      }

      case 'shoulder_press': {
        if (hasHip && m.angleFromVertical > 30) {
          return { valid: false, warning: 'Đứng thẳng lưng khi đẩy vai' };
        }
        if (m.w.y > m.s.y + 0.06) {
          return { valid: false, warning: 'Giữ tạ từ ngang vai trở lên' };
        }
        return { valid: true, warning: null };
      }

      case 'bent_row': {
        if (!hasHip || m.angleFromVertical < 22 || m.angleFromVertical > 84) {
          return { valid: false, warning: 'Gập hông nghiêng thân về trước 30°–70°' };
        }
        return { valid: true, warning: null };
      }

      case 'chest_fly': {
        if (!hasHip || m.angleFromVertical < 45) {
          return { valid: false, warning: 'Vào tư thế nằm ngửa trên ghế' };
        }
        return { valid: true, warning: null };
      }

      case 'lower_depth': {
        if (hasHip && m.angleFromVertical > 55) {
          return { valid: false, warning: 'Giữ thẳng lưng — tránh cúi gập người' };
        }
        return { valid: true, warning: null };
      }

      case 'core_situp': {
        if (this.baseline && Math.abs(m.h.y - this.baseline.hipY) > 0.1) {
          return { valid: false, warning: 'Giữ hông cố định trên thảm' };
        }
        return { valid: true, warning: null };
      }

      case 'hold_plank': {
        if (!hasHip || m.angleFromVertical < 48) {
          return { valid: false, warning: 'Vào tư thế nằm ngang để bấm giờ Plank' };
        }
        if (isVisible(m.a, 0.1) && m.bodyLineAngle < 152) {
          return { valid: false, warning: 'Giữ thẳng vai – hông – cổ chân — tạm dừng' };
        }
        return { valid: true, warning: null };
      }

      case 'hold_hang': {
        if (m.w.y > m.s.y - 0.05) {
          return { valid: false, warning: 'Đưa hai tay nắm cao trên xà — tạm dừng' };
        }
        if (angle < this.config.startAngle) {
          return { valid: false, warning: 'Duỗi thẳng tay treo người để bấm giờ' };
        }
        return { valid: true, warning: null };
      }
    }
  }

  private verifyPeakDisplacement(
    landmarks: readonly PosePoint[],
    side: 'left' | 'right'
  ): { ok: boolean; warning: string | null } {
    if (!this.baseline) return { ok: true, warning: null };
    const m = getTorsoMetrics(landmarks, side);

    switch (this.config.validationMode) {
      case 'vertical_pull': {
        if (this.baseline.shoulderY - m.s.y < 0.04) {
          return { ok: false, warning: 'Kéo thân người lên cao — không gập tay tại chỗ' };
        }
        return { ok: true, warning: null };
      }
      case 'vertical_dip': {
        if (m.s.y - this.baseline.shoulderY < 0.04) {
          return { ok: false, warning: 'Hạ thấp toàn thân xuống sâu hơn' };
        }
        return { ok: true, warning: null };
      }
      case 'lower_depth': {
        const hipDropped = m.h.y - this.baseline.hipY >= 0.055;
        const hipNearKnee = !isVisible(m.k, 0.1) || m.h.y >= m.k.y - 0.14;
        if (!hipDropped || !hipNearKnee) {
          return { ok: false, warning: 'Hạ thấp hông ngang đầu gối' };
        }
        return { ok: true, warning: null };
      }
      default:
        return { ok: true, warning: null };
    }
  }

  update(landmarks: readonly PosePoint[] | undefined, nowMs = Date.now()): RepTickResult {
    if (!landmarks || landmarks.length < COCO_KEYPOINT_COUNT) {
      this.lastHoldTickMs = null;
      return {
        detected: false,
        trackingType: this.config.trackingType,
        reps: this.reps,
        holdSeconds: this.getHoldSeconds(),
        repCompleted: false,
        phase: this.phase,
        formQuality: 'invalid',
        formWarning: 'Đứng vào khung hình để RTMPose nhận diện toàn thân',
        angleDeg: this.smoothedAngle === null ? null : Math.round(this.smoothedAngle),
        romProgress: 0,
        activeTriplet: null,
        avgConfidence: 0,
        statusText: 'Đứng vào khung hình để AI nhận diện'
      };
    }

    const sideHint =
      this.phase === 'active' || this.phase === 'peak' || this.phase === 'holding'
        ? this.lockedSide
        : this.preferredSide === 'auto'
          ? null
          : this.preferredSide;

    const picked = pickBestSide(
      landmarks,
      this.config.leftTriplet,
      this.config.rightTriplet,
      this.config.minVisibility,
      sideHint
    );

    if (!picked) {
      this.lastHoldTickMs = null;
      this.lockedSide = null;
      return {
        detected: false,
        trackingType: this.config.trackingType,
        reps: this.reps,
        holdSeconds: this.getHoldSeconds(),
        repCompleted: false,
        phase: this.phase,
        formQuality: 'invalid',
        formWarning: 'Chưa thấy rõ khớp tập — lùi xa để thấy toàn thân',
        angleDeg: this.smoothedAngle === null ? null : Math.round(this.smoothedAngle),
        romProgress: 0,
        activeTriplet: null,
        avgConfidence: 0,
        statusText: 'Chưa thấy rõ khớp tập'
      };
    }

    const avgConfidence = Math.min(
      100,
      Math.max(
        0,
        Math.round(
          (picked.triplet.reduce((acc, idx) => acc + (landmarks[idx]?.visibility ?? 1), 0) / 3) * 100
        )
      )
    );

    this.lockedSide = picked.side;
    this.smoothedAngle =
      this.smoothedAngle === null ? picked.angle : this.smoothedAngle * 0.4 + picked.angle * 0.6;
    const angle = this.smoothedAngle;
    const metrics = getTorsoMetrics(landmarks, picked.side);
    const posture = this.validatePosture(landmarks, picked.side, angle);

    if (this.config.trackingType === 'hold') {
      if (posture.valid) {
        if (this.lastHoldTickMs !== null) {
          const dt = Math.max(0, Math.min(500, nowMs - this.lastHoldTickMs));
          this.holdMs += dt;
        }
        this.lastHoldTickMs = nowMs;
        this.phase = 'holding';
        const sec = this.getHoldSeconds();
        return {
          detected: true,
          trackingType: 'hold',
          reps: sec,
          holdSeconds: sec,
          repCompleted: false,
          phase: 'holding',
          formQuality: 'good',
          formWarning: null,
          angleDeg: Math.round(angle),
          romProgress: 1,
          activeTriplet: picked.triplet,
          avgConfidence,
          statusText: `Giữ chuẩn form • ${sec}s`
        };
      }

      this.lastHoldTickMs = null;
      this.phase = 'waiting';
      return {
        detected: true,
        trackingType: 'hold',
        reps: this.getHoldSeconds(),
        holdSeconds: this.getHoldSeconds(),
        repCompleted: false,
        phase: 'waiting',
        formQuality: 'invalid',
        formWarning: posture.warning,
        angleDeg: Math.round(angle),
        romProgress: 0,
        activeTriplet: picked.triplet,
        avgConfidence,
        statusText: posture.warning ?? 'Tạm dừng — vào đúng tư thế'
      };
    }

    const { startAngle: rawStart, peakAngle: rawPeak, direction } = this.config;
    const startAngle =
      this.sensitivity === 'easy'
        ? direction === 'decreasing'
          ? rawStart - 8
          : rawStart + 8
        : rawStart;
    const peakAngle =
      this.sensitivity === 'easy'
        ? direction === 'decreasing'
          ? rawPeak + 12
          : rawPeak - 12
        : rawPeak;

    const isStart = direction === 'decreasing' ? angle >= startAngle : angle <= startAngle;
    const isPeak = direction === 'decreasing' ? angle <= peakAngle : angle >= peakAngle;
    const isFinish =
      direction === 'decreasing' ? angle >= startAngle - 5 : angle <= startAngle + 5;

    const span = Math.max(1, Math.abs(startAngle - peakAngle));
    const romProgress =
      direction === 'decreasing'
        ? Math.max(0, Math.min(1, (startAngle - angle) / span))
        : Math.max(0, Math.min(1, (angle - startAngle) / span));

    if (!posture.valid) {
      if (this.phase === 'active' || this.phase === 'peak') {
        this.phase = 'waiting';
        this.peakReachedWithValidForm = false;
      }
      return {
        detected: true,
        trackingType: 'reps',
        reps: this.reps,
        holdSeconds: 0,
        repCompleted: false,
        phase: this.phase,
        formQuality: 'invalid',
        formWarning: posture.warning,
        angleDeg: Math.round(angle),
        romProgress,
        activeTriplet: picked.triplet,
        avgConfidence,
        statusText: posture.warning ?? 'Sai tư thế'
      };
    }

    let repCompleted = false;
    let statusText = 'Sẵn sàng';
    let formQuality: FormQuality = 'partial';
    let formWarning: string | null = null;

    switch (this.phase) {
      case 'waiting':
        if (isStart) {
          this.phase = 'ready';
          this.baseline = this.captureBaseline(metrics);
          this.peakReachedWithValidForm = false;
          formQuality = 'good';
          statusText = 'Tư thế chuẩn — bắt đầu động tác';
        } else {
          statusText = `Vào vị trí chuẩn bị (${direction === 'decreasing' ? `>${startAngle}°` : `<${startAngle}°`})`;
        }
        break;

      case 'ready':
        formQuality = 'good';
        if (isPeak) {
          const disp = this.verifyPeakDisplacement(landmarks, picked.side);
          if (disp.ok) {
            this.phase = 'peak';
            this.peakReachedWithValidForm = true;
            statusText = 'Đạt biên độ chuẩn! Trở về vị trí ban đầu';
          } else {
            formQuality = 'invalid';
            formWarning = disp.warning;
            statusText = disp.warning ?? 'Chưa đạt độ dịch chuyển thân';
          }
        } else if (romProgress > 0.18) {
          this.phase = 'active';
          formQuality = 'partial';
          statusText = `Đang thực hiện (${Math.round(romProgress * 100)}%)`;
        } else {
          if (isStart) {
            this.baseline = this.captureBaseline(metrics);
          }
          statusText = 'Sẵn sàng — thực hiện rep';
        }
        break;

      case 'active':
        if (isPeak) {
          const disp = this.verifyPeakDisplacement(landmarks, picked.side);
          if (disp.ok) {
            this.phase = 'peak';
            this.peakReachedWithValidForm = true;
            formQuality = 'good';
            statusText = 'Đạt độ sâu chuẩn! Trở về ban đầu';
          } else {
            formQuality = 'invalid';
            formWarning = disp.warning;
            statusText = disp.warning ?? 'Chưa đạt độ sâu chuẩn';
          }
        } else if (isStart) {
          this.phase = 'ready';
          this.baseline = this.captureBaseline(metrics);
          formQuality = 'partial';
          formWarning = 'Thiếu biên độ — xuống/kéo sâu hơn';
          statusText = formWarning;
        } else {
          formQuality = 'partial';
          statusText = `Biên độ ${Math.round(romProgress * 100)}%`;
        }
        break;

      case 'peak':
        formQuality = 'good';
        if (isFinish) {
          if (this.peakReachedWithValidForm && nowMs - this.lastRepAt >= 320) {
            this.reps += 1;
            this.lastRepAt = nowMs;
            repCompleted = true;
          }
          this.phase = 'ready';
          this.peakReachedWithValidForm = false;
          this.baseline = this.captureBaseline(metrics);
          statusText = 'Chuẩn form +1 rep!';
        } else {
          statusText = 'Hoàn tất pha trở về để tính rep';
        }
        break;
    }

    return {
      detected: true,
      trackingType: 'reps',
      reps: this.reps,
      holdSeconds: 0,
      repCompleted,
      phase: this.phase,
      formQuality,
      formWarning,
      angleDeg: Math.round(angle),
      romProgress,
      activeTriplet: picked.triplet,
      avgConfidence,
      statusText
    };
  }
}

/** Draw 60fps COCO-17 skeleton overlay color-coded by real-time form quality. */
export function drawPoseOverlay(
  ctx: CanvasRenderingContext2D,
  landmarks: readonly PosePoint[] | undefined,
  width: number,
  height: number,
  tick: RepTickResult,
  mirror = true
): void {
  ctx.clearRect(0, 0, width, height);
  if (!landmarks || landmarks.length < COCO_KEYPOINT_COUNT) return;

  const px = (pt: PosePoint) => ({
    x: (mirror ? 1 - pt.x : pt.x) * width,
    y: pt.y * height
  });

  const activeColor =
    tick.formQuality === 'invalid'
      ? '#EF4444'
      : tick.phase === 'peak' || tick.phase === 'holding'
        ? '#22C55E'
        : '#F97316';

  ctx.lineCap = 'round';
  ctx.lineWidth = 3.5;
  ctx.strokeStyle =
    tick.formQuality === 'invalid'
      ? 'rgba(239, 68, 68, 0.72)'
      : tick.phase === 'peak' || tick.phase === 'holding'
        ? '#22C55E'
        : 'rgba(248, 250, 252, 0.78)';

  for (const [aIdx, bIdx] of SKELETON_CONNECTIONS) {
    const a = landmarks[aIdx];
    const b = landmarks[bIdx];
    if (!a || !b) continue;
    if ((a.visibility ?? 1) < 0.1 || (b.visibility ?? 1) < 0.1) continue;
    const pa = px(a);
    const pb = px(b);
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
  }

  if (tick.activeTriplet) {
    const [i, j, k] = tick.activeTriplet;
    const pA = px(landmarks[i]);
    const pB = px(landmarks[j]);
    const pC = px(landmarks[k]);

    ctx.lineWidth = 6;
    ctx.strokeStyle = activeColor;
    ctx.beginPath();
    ctx.moveTo(pA.x, pA.y);
    ctx.lineTo(pB.x, pB.y);
    ctx.lineTo(pC.x, pC.y);
    ctx.stroke();

    if (tick.angleDeg !== null) {
      const label = `${tick.angleDeg}°`;
      ctx.font = '700 15px -apple-system, BlinkMacSystemFont, sans-serif';
      const padX = 8;
      const tw = ctx.measureText(label).width;
      const bx = Math.min(width - tw - 24, Math.max(8, pB.x + 12));
      const by = Math.max(28, Math.min(height - 12, pB.y - 10));

      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(bx - padX, by - 17, tw + padX * 2, 24, 8);
      } else {
        ctx.rect(bx - padX, by - 17, tw + padX * 2, 24);
      }
      ctx.fill();

      ctx.fillStyle = activeColor;
      ctx.fillText(label, bx, by);
    }
  }

  const activeSet = new Set(tick.activeTriplet ?? []);
  for (let idx = 0; idx < COCO_KEYPOINT_COUNT; idx += 1) {
    const lm = landmarks[idx];
    if (!lm || (lm.visibility ?? 1) < 0.1) continue;
    const p = px(lm);
    const isActive = activeSet.has(idx);
    ctx.beginPath();
    ctx.arc(p.x, p.y, isActive ? 6.5 : 4, 0, Math.PI * 2);
    ctx.fillStyle = isActive ? activeColor : '#F8FAFC';
    ctx.fill();
  }
}

export interface CameraControllerCallbacks {
  onTick: (result: RepTickResult) => void;
  onStatus: (status: 'loading' | 'running' | 'error', message?: string) => void;
}

const MIN_INFER_INTERVAL_MS = 50; // ~20fps ONNX inference cap while keeping 60fps overlay smooth

/**
 * 100% Offline RTMPose ONNX controller running immediately with zero setup delay.
 * Explicitly disposes every input/output ort.Tensor per frame to prevent WKWebView memory leaks.
 */
export class AiCameraController {
  private session: ort.InferenceSession | null = null;
  private stream: MediaStream | null = null;
  private rafId: number | null = null;
  private prepCanvas: HTMLCanvasElement | null = null;
  private tensorBuffer = new Float32Array(3 * RTMPOSE_MODEL_H * RTMPOSE_MODEL_W);
  private smoothedPose: PosePoint[] | null = null;
  private lastTick: RepTickResult | null = null;
  private inferring = false;
  private lastInferAtMs = 0;
  private prevTickPerfMs = 0;
  private measuredFps = 0;
  private running = false;
  private facingMode: 'user' | 'environment' = 'user';
  private engine: RepCounterEngine;

  constructor(
    preset: BuiltinPosePreset,
    options: { sensitivity?: AiSensitivity; preferredSide?: AiPreferredSide } = {}
  ) {
    this.engine = new RepCounterEngine(preset, options);
  }

  setExercise(preset: BuiltinPosePreset): void {
    this.engine.setExercise(preset);
    this.smoothedPose = null;
  }

  setAiOptions(options: { sensitivity?: AiSensitivity; preferredSide?: AiPreferredSide }): void {
    this.engine.setOptions(options);
  }

  setFacingMode(mode: 'user' | 'environment'): void {
    this.facingMode = mode;
  }

  getFacingMode(): 'user' | 'environment' {
    return this.facingMode;
  }

  isMirrored(): boolean {
    return this.facingMode === 'user';
  }

  resetReps(): void {
    this.engine.reset(true);
  }

  private async ensureSession(): Promise<ort.InferenceSession> {
    if (this.session) return this.session;

    ort.env.wasm.wasmPaths =
      typeof document !== 'undefined'
        ? new URL('./models/rtmpose/', document.baseURI).href
        : './models/rtmpose/';
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.proxy = false;

    const modelRes = await fetch('./models/rtmpose/rtmpose-t.onnx');
    if (!modelRes.ok) {
      throw new Error('Không tìm thấy model RTMPose offline');
    }
    const modelBytes = new Uint8Array(await modelRes.arrayBuffer());

    // Prefer deterministic WASM SIMD on iOS WKWebView to avoid WebGPU JSEP buffer Jetsam crashes
    this.session = await ort.InferenceSession.create(modelBytes, {
      executionProviders: ['wasm']
    });
    return this.session;
  }

  private smoothKeypoints(next: PosePoint[]): PosePoint[] {
    if (!this.smoothedPose || this.smoothedPose.length !== next.length) {
      this.smoothedPose = next;
      return next;
    }
    const blended = next.map((pt, idx) => {
      const prev = this.smoothedPose![idx];
      if ((pt.visibility ?? 0) < 0.08 || (prev.visibility ?? 0) < 0.08) return pt;
      return {
        x: prev.x * 0.35 + pt.x * 0.65,
        y: prev.y * 0.35 + pt.y * 0.65,
        visibility: pt.visibility
      };
    });
    this.smoothedPose = blended;
    return blended;
  }

  async start(
    video: HTMLVideoElement,
    canvas: HTMLCanvasElement,
    callbacks: CameraControllerCallbacks
  ): Promise<void> {
    if (this.running) return;
    this.running = true;
    callbacks.onStatus('loading', 'Đang nạp RTMPose AI offline...');

    const openCameraStream = async () => {
      const tryOnce = async () => {
        try {
          return await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: this.facingMode,
              width: { ideal: 640 },
              height: { ideal: 480 }
            },
            audio: false
          });
        } catch {
          return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
      };

      let lastErr: unknown;
      for (const delayMs of [0, 180, 350]) {
        if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
        if (!this.running) throw new Error('Stopped');
        try {
          return await tryOnce();
        } catch (err) {
          lastErr = err;
          const name = err instanceof Error ? err.name : '';
          if (name === 'NotAllowedError' || name === 'SecurityError') throw err;
        }
      }
      throw lastErr;
    };

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Thiết bị không hỗ trợ camera WebRTC');
      }

      const [stream] = await Promise.all([openCameraStream(), this.ensureSession()]);

      if (!this.running) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }

      this.stream = stream;
      video.srcObject = stream;
      video.setAttribute('playsinline', 'true');
      video.muted = true;
      await video.play();

      if (!this.prepCanvas) {
        this.prepCanvas = document.createElement('canvas');
      }

      this.prevTickPerfMs = 0;
      this.measuredFps = 0;
      callbacks.onStatus('running', 'RTMPose AI sẵn sàng');
      const ctx = canvas.getContext('2d');

      const runInferenceFrame = async () => {
        if (!this.running || !this.session || !this.prepCanvas) {
          this.inferring = false;
          return;
        }
        let inputTensor: ort.Tensor | null = null;
        let outputs: ort.InferenceSession.OnnxValueMapType | null = null;
        try {
          const meta = preprocessVideoToRtmposeTensor(video, this.prepCanvas, this.tensorBuffer);
          inputTensor = new ort.Tensor('float32', this.tensorBuffer, [
            1,
            3,
            RTMPOSE_MODEL_H,
            RTMPOSE_MODEL_W
          ]);
          const inputName = this.session.inputNames[0] ?? 'input';
          outputs = await this.session.run({ [inputName]: inputTensor });
          if (!this.running || !this.session) return;

          const sxTensor = outputs[this.session.outputNames[0] ?? 'simcc_x'];
          const syTensor = outputs[this.session.outputNames[1] ?? 'simcc_y'];
          const rawPts = decodeSimCC(
            sxTensor.data as Float32Array,
            syTensor.data as Float32Array,
            meta
          );
          const pts = this.smoothKeypoints(rawPts);
          const nowPerf = performance.now();
          if (this.prevTickPerfMs > 0) {
            const instFps = 1000 / Math.max(16, nowPerf - this.prevTickPerfMs);
            this.measuredFps =
              this.measuredFps === 0 ? instFps : this.measuredFps * 0.7 + instFps * 0.3;
          }
          this.prevTickPerfMs = nowPerf;

          const tick = this.engine.update(pts, Date.now());
          tick.fps = Math.round(this.measuredFps);
          this.lastTick = tick;
          callbacks.onTick(tick);
        } catch {
          // Ignore transient frame failure
        } finally {
          inputTensor?.dispose();
          if (outputs) {
            for (const tensor of Object.values(outputs)) {
              (tensor as { dispose?: () => void }).dispose?.();
            }
          }
          this.inferring = false;
        }
      };

      const loop = (nowPerf: number) => {
        if (!this.running) return;
        if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
          if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
          }

          if (ctx && this.smoothedPose && this.lastTick) {
            drawPoseOverlay(
              ctx,
              this.smoothedPose,
              canvas.width,
              canvas.height,
              this.lastTick,
              this.isMirrored()
            );
          }

          if (
            !this.inferring &&
            this.session &&
            this.prepCanvas &&
            nowPerf - this.lastInferAtMs >= MIN_INFER_INTERVAL_MS
          ) {
            this.inferring = true;
            this.lastInferAtMs = nowPerf;
            void runInferenceFrame();
          }
        }
        this.rafId = requestAnimationFrame(loop);
      };

      this.rafId = requestAnimationFrame(loop);
    } catch (err) {
      this.stop(video, canvas);
      const msg = err instanceof Error ? err.message : 'Không thể bật RTMPose Camera AI';
      callbacks.onStatus('error', msg);
    }
  }

  stop(video?: HTMLVideoElement | null, canvas?: HTMLCanvasElement | null): void {
    this.running = false;
    this.inferring = false;
    this.lastInferAtMs = 0;
    this.smoothedPose = null;
    this.lastTick = null;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.prepCanvas) {
      this.prepCanvas.width = 0;
      this.prepCanvas.height = 0;
      this.prepCanvas = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    if (video) {
      video.pause();
      video.srcObject = null;
    }
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  dispose(): void {
    this.stop();
    const sess = this.session;
    this.session = null;
    if (sess) {
      void sess.release().catch(() => {});
    }
  }
}

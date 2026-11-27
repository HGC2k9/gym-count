import { FilesetResolver, PoseLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { BuiltinPosePreset, TrackingType } from './types';

export interface PosePoint {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export type JointTriplet = readonly [number, number, number];

export type FormValidationMode =
  | 'vertical_pull'
  | 'vertical_dip'
  | 'horizontal_push'
  | 'pike_pushup'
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
  /** 'decreasing' = startAngle -> peakAngle -> startAngle; 'increasing' = startAngle -> peakAngle (higher) -> startAngle */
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
  statusText: string;
}

export const EXERCISE_POSE_CONFIGS: Record<BuiltinPosePreset, ExercisePoseConfig> = {
  pullup: {
    id: 'pullup',
    label: 'Kéo xà / Chin-up',
    trackingType: 'reps',
    leftTriplet: [11, 13, 15],
    rightTriplet: [12, 14, 16],
    direction: 'decreasing',
    startAngle: 145,
    peakAngle: 80,
    minVisibility: 0.45,
    validationMode: 'vertical_pull',
    hint: 'Treo thẳng người, tay cố định trên xà và kéo vai lên cao'
  },
  dip: {
    id: 'dip',
    label: 'Xà kép (Dip)',
    trackingType: 'reps',
    leftTriplet: [11, 13, 15],
    rightTriplet: [12, 14, 16],
    direction: 'decreasing',
    startAngle: 150,
    peakAngle: 95,
    minVisibility: 0.45,
    validationMode: 'vertical_dip',
    hint: 'Khóa thẳng tay trên xà, hạ thấp vai sâu rồi đẩy thẳng lên'
  },
  pushup: {
    id: 'pushup',
    label: 'Chống đẩy (Push-up)',
    trackingType: 'reps',
    leftTriplet: [11, 13, 15],
    rightTriplet: [12, 14, 16],
    direction: 'decreasing',
    startAngle: 150,
    peakAngle: 95,
    minVisibility: 0.45,
    validationMode: 'horizontal_push',
    hint: 'Nằm ngang thẳng vai–hông–cổ chân (160°–180°), hạ ngực sâu'
  },
  pike_pushup: {
    id: 'pike_pushup',
    label: 'Chống đẩy dốc đầu (Pike)',
    trackingType: 'reps',
    leftTriplet: [11, 13, 15],
    rightTriplet: [12, 14, 16],
    direction: 'decreasing',
    startAngle: 150,
    peakAngle: 95,
    minVisibility: 0.45,
    validationMode: 'pike_pushup',
    hint: 'Đẩy hông cao tạo chữ V ngược, gập khuỷu hạ đầu xuống'
  },
  curl: {
    id: 'curl',
    label: 'Gập tạ đơn / Tạ búa',
    trackingType: 'reps',
    leftTriplet: [11, 13, 15],
    rightTriplet: [12, 14, 16],
    direction: 'decreasing',
    startAngle: 145,
    peakAngle: 55,
    minVisibility: 0.45,
    validationMode: 'curl_strict',
    hint: 'Đứng thẳng, khóa khuỷu tay áp sát thân không vung vai'
  },
  wrist_curl: {
    id: 'wrist_curl',
    label: 'Cuốn cổ tay (Wrist Curl)',
    trackingType: 'reps',
    leftTriplet: [13, 15, 19],
    rightTriplet: [14, 16, 20],
    direction: 'decreasing',
    startAngle: 168,
    peakAngle: 130,
    minVisibility: 0.4,
    validationMode: 'wrist_curl',
    hint: 'Giữ cẳng tay cố định, chỉ gập và duỗi cổ tay hết biên độ'
  },
  overhead_tricep: {
    id: 'overhead_tricep',
    label: 'Đẩy tạ sau đầu',
    trackingType: 'reps',
    leftTriplet: [11, 13, 15],
    rightTriplet: [12, 14, 16],
    direction: 'decreasing',
    startAngle: 155,
    peakAngle: 75,
    minVisibility: 0.45,
    validationMode: 'overhead_tricep',
    hint: 'Giữ khuỷu tay hướng lên cao cạnh đầu, hạ tạ sau gáy rồi duỗi thẳng'
  },
  lateral_raise: {
    id: 'lateral_raise',
    label: 'Nâng tạ ngang (Lateral)',
    trackingType: 'reps',
    leftTriplet: [23, 11, 13],
    rightTriplet: [24, 12, 14],
    direction: 'increasing',
    startAngle: 32,
    peakAngle: 76,
    minVisibility: 0.45,
    validationMode: 'shoulder_raise',
    hint: 'Đứng thẳng, giang tay ngang vai tới 75°–90° rồi hạ chậm'
  },
  front_raise: {
    id: 'front_raise',
    label: 'Nâng tạ trước (Front)',
    trackingType: 'reps',
    leftTriplet: [23, 11, 13],
    rightTriplet: [24, 12, 14],
    direction: 'increasing',
    startAngle: 32,
    peakAngle: 76,
    minVisibility: 0.45,
    validationMode: 'shoulder_raise',
    hint: 'Đứng thẳng giữ lưng cố định, nâng thẳng tay ra trước ngang vai'
  },
  shoulder_press: {
    id: 'shoulder_press',
    label: 'Đẩy tạ qua đầu',
    trackingType: 'reps',
    leftTriplet: [11, 13, 15],
    rightTriplet: [12, 14, 16],
    direction: 'increasing',
    startAngle: 90,
    peakAngle: 155,
    minVisibility: 0.45,
    validationMode: 'shoulder_press',
    hint: 'Đứng thẳng, đưa tay ngang vai rồi đẩy thẳng qua đầu'
  },
  row: {
    id: 'row',
    label: 'Kéo tạ đơn một tay',
    trackingType: 'reps',
    leftTriplet: [11, 13, 15],
    rightTriplet: [12, 14, 16],
    direction: 'decreasing',
    startAngle: 150,
    peakAngle: 88,
    minVisibility: 0.45,
    validationMode: 'bent_row',
    hint: 'Gập hông nghiêng lưng về trước, kéo khuỷu tay sát hông'
  },
  fly: {
    id: 'fly',
    label: 'Ép tạ nằm (Dumbbell Fly)',
    trackingType: 'reps',
    leftTriplet: [23, 11, 15],
    rightTriplet: [24, 12, 16],
    direction: 'decreasing',
    startAngle: 135,
    peakAngle: 82,
    minVisibility: 0.4,
    validationMode: 'chest_fly',
    hint: 'Nằm ngửa trên ghế, mở rộng hai tay rồi ép tạ lên trước ngực'
  },
  squat: {
    id: 'squat',
    label: 'Squat',
    trackingType: 'reps',
    leftTriplet: [23, 25, 27],
    rightTriplet: [24, 26, 28],
    direction: 'decreasing',
    startAngle: 155,
    peakAngle: 102,
    minVisibility: 0.45,
    validationMode: 'lower_depth',
    hint: 'Đứng thẳng toàn thân, hạ hông xuống ngang/thấp hơn gối rồi đứng lên'
  },
  lunge: {
    id: 'lunge',
    label: 'Chùng chân (Lunge)',
    trackingType: 'reps',
    leftTriplet: [23, 25, 27],
    rightTriplet: [24, 26, 28],
    direction: 'decreasing',
    startAngle: 155,
    peakAngle: 105,
    minVisibility: 0.45,
    validationMode: 'lower_depth',
    hint: 'Bước chân chùng gối, hạ hông thẳng xuống rồi đẩy về tư thế đứng'
  },
  situp: {
    id: 'situp',
    label: 'Gập bụng (Sit-up)',
    trackingType: 'reps',
    leftTriplet: [11, 23, 25],
    rightTriplet: [12, 24, 26],
    direction: 'decreasing',
    startAngle: 122,
    peakAngle: 80,
    minVisibility: 0.4,
    validationMode: 'core_situp',
    hint: 'Quay ngang người, giữ hông cố định và gập ngực về phía gối'
  },
  plank: {
    id: 'plank',
    label: 'Plank (Đếm giây)',
    trackingType: 'hold',
    leftTriplet: [11, 23, 27],
    rightTriplet: [12, 24, 28],
    direction: 'increasing',
    startAngle: 155,
    peakAngle: 175,
    minVisibility: 0.4,
    validationMode: 'hold_plank',
    hint: 'Giữ thân ngang thẳng hàng vai–hông–cổ chân để máy tự bấm giây'
  },
  dead_hang: {
    id: 'dead_hang',
    label: 'Treo xà tĩnh (Đếm giây)',
    trackingType: 'hold',
    leftTriplet: [11, 13, 15],
    rightTriplet: [12, 14, 16],
    direction: 'increasing',
    startAngle: 145,
    peakAngle: 175,
    minVisibility: 0.45,
    validationMode: 'hold_hang',
    hint: 'Hai tay duỗi thẳng nắm cố định trên xà đơn để tự bấm giờ'
  }
};

export const SKELETON_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28]
];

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

function isVisible(pt: PosePoint | undefined, minVis = 0.35): pt is PosePoint {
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
  const s = landmarks[side === 'left' ? 11 : 12];
  const e = landmarks[side === 'left' ? 13 : 14];
  const w = landmarks[side === 'left' ? 15 : 16];
  const h = landmarks[side === 'left' ? 23 : 24];
  const k = landmarks[side === 'left' ? 25 : 26];
  const a = landmarks[side === 'left' ? 27 : 28];

  const dx = Math.abs(s.x - h.x);
  const dy = Math.abs(s.y - h.y);
  const torsoLen = Math.hypot(dx, dy);
  // 0 deg = strictly vertical, 90 deg = strictly horizontal
  const angleFromVertical = (Math.atan2(dx, Math.max(1e-4, dy)) * 180) / Math.PI;
  const bodyLineAngle =
    isVisible(h, 0.35) && isVisible(a, 0.35) ? calculateAngle(s, h, a) : 175;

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
 * Full-body & anti-cheat pose engine supporting rep counting and isometric hold timing.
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

  constructor(preset: BuiltinPosePreset) {
    this.config = EXERCISE_POSE_CONFIGS[preset];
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
    const hasHip = isVisible(m.h, 0.35);

    switch (this.config.validationMode) {
      case 'horizontal_push': {
        if (!hasHip || m.angleFromVertical < 48) {
          return { valid: false, warning: 'Vào tư thế nằm ngang' };
        }
        if (isVisible(m.a, 0.35) && m.bodyLineAngle < 150) {
          return { valid: false, warning: 'Giữ thẳng vai – hông – cổ chân (160°–180°)' };
        }
        if (this.baseline && Math.abs(m.w.y - this.baseline.wristY) > 0.11) {
          return { valid: false, warning: 'Giữ hai tay cố định trên sàn' };
        }
        return { valid: true, warning: null };
      }

      case 'pike_pushup': {
        if (!hasHip || m.h.y >= m.s.y - 0.02) {
          return { valid: false, warning: 'Đẩy hông cao hơn vai tạo chữ V ngược' };
        }
        if (m.w.y <= m.s.y + 0.03) {
          return { valid: false, warning: 'Chống tay cố định dưới sàn' };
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
          return { valid: false, warning: 'Giữ cẳng tay cố định, chỉ gập cổ tay' };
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
        if (isVisible(m.a, 0.35) && m.bodyLineAngle < 152) {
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
        // Shoulders must rise toward wrists during pull-up
        if (this.baseline.shoulderY - m.s.y < 0.04) {
          return { ok: false, warning: 'Kéo thân người lên cao — không gập tay tại chỗ' };
        }
        return { ok: true, warning: null };
      }
      case 'vertical_dip': {
        // Shoulders must descend during dip
        if (m.s.y - this.baseline.shoulderY < 0.04) {
          return { ok: false, warning: 'Hạ thấp toàn thân xuống sâu hơn' };
        }
        return { ok: true, warning: null };
      }
      case 'lower_depth': {
        // Hips must drop vertically near/below knee level
        const hipDropped = m.h.y - this.baseline.hipY >= 0.055;
        const hipNearKnee = !isVisible(m.k, 0.35) || m.h.y >= m.k.y - 0.14;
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
    if (!landmarks || landmarks.length < 29) {
      this.lastHoldTickMs = null;
      return {
        detected: false,
        trackingType: this.config.trackingType,
        reps: this.reps,
        holdSeconds: this.getHoldSeconds(),
        repCompleted: false,
        phase: this.phase,
        formQuality: 'invalid',
        formWarning: 'Đứng vào khung hình để AI nhận diện toàn thân',
        angleDeg: this.smoothedAngle === null ? null : Math.round(this.smoothedAngle),
        romProgress: 0,
        activeTriplet: null,
        statusText: 'Đứng vào khung hình để AI nhận diện'
      };
    }

    const picked = pickBestSide(
      landmarks,
      this.config.leftTriplet,
      this.config.rightTriplet,
      this.config.minVisibility,
      this.phase === 'active' || this.phase === 'peak' || this.phase === 'holding'
        ? this.lockedSide
        : null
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
        statusText: 'Chưa thấy rõ khớp tập'
      };
    }

    this.lockedSide = picked.side;

    this.smoothedAngle =
      this.smoothedAngle === null ? picked.angle : this.smoothedAngle * 0.4 + picked.angle * 0.6;
    const angle = this.smoothedAngle;
    const metrics = getTorsoMetrics(landmarks, picked.side);
    const posture = this.validatePosture(landmarks, picked.side, angle);

    // Handle Isometric Hold exercises (Plank & Dead Hang)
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
        statusText: posture.warning ?? 'Tạm dừng — vào đúng tư thế'
      };
    }

    // Dynamic Rep exercises
    const { startAngle, peakAngle, direction } = this.config;
    const isStart =
      direction === 'decreasing' ? angle >= startAngle : angle <= startAngle;
    const isPeak =
      direction === 'decreasing' ? angle <= peakAngle : angle >= peakAngle;
    const isFinish =
      direction === 'decreasing' ? angle >= startAngle - 5 : angle <= startAngle + 5;

    const span = Math.max(1, Math.abs(startAngle - peakAngle));
    const romProgress =
      direction === 'decreasing'
        ? Math.max(0, Math.min(1, (startAngle - angle) / span))
        : Math.max(0, Math.min(1, (angle - startAngle) / span));

    if (!posture.valid) {
      // Reset active half-rep if posture breaks (prevents standing up to cheat mid-rep)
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
      statusText
    };
  }
}

/** Draw 60fps skeleton overlay color-coded by real-time form quality (green/orange/red). */
export function drawPoseOverlay(
  ctx: CanvasRenderingContext2D,
  landmarks: readonly PosePoint[] | undefined,
  width: number,
  height: number,
  tick: RepTickResult,
  mirror = true
): void {
  ctx.clearRect(0, 0, width, height);
  if (!landmarks || landmarks.length < 29) return;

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
    if ((a.visibility ?? 1) < 0.35 || (b.visibility ?? 1) < 0.35) continue;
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
  for (let idx = 11; idx <= 28; idx += 1) {
    const lm = landmarks[idx];
    if (!lm || (lm.visibility ?? 1) < 0.35) continue;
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

/**
 * Offline MediaPipe PoseLandmarker controller with Screen Wake Lock.
 */
export class AiCameraController {
  private landmarker: PoseLandmarker | null = null;
  private stream: MediaStream | null = null;
  private rafId: number | null = null;
  private lastVideoTime = -1;
  private engine: RepCounterEngine;
  private running = false;
  private countingEnabled = true;
  private wakeLock: WakeLockSentinel | null = null;

  constructor(preset: BuiltinPosePreset) {
    this.engine = new RepCounterEngine(preset);
  }

  setExercise(preset: BuiltinPosePreset): void {
    this.engine.setExercise(preset);
  }

  setCountingEnabled(enabled: boolean): void {
    this.countingEnabled = enabled;
  }

  resetReps(): void {
    this.engine.reset(true);
  }

  private async requestWakeLock(): Promise<void> {
    try {
      if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
        this.wakeLock = await navigator.wakeLock.request('screen');
      }
    } catch {
      // WakeLock optional on unsupported browsers
    }
  }

  private async releaseWakeLock(): Promise<void> {
    if (this.wakeLock) {
      await this.wakeLock.release().catch(() => {});
      this.wakeLock = null;
    }
  }

  async start(
    video: HTMLVideoElement,
    canvas: HTMLCanvasElement,
    callbacks: CameraControllerCallbacks
  ): Promise<void> {
    if (this.running) return;
    this.running = true;
    callbacks.onStatus('loading', 'Đang nạp model AI offline...');

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Thiết bị không hỗ trợ camera WebRTC');
      }

      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 }
        },
        audio: false
      });

      video.srcObject = this.stream;
      video.setAttribute('playsinline', 'true');
      video.muted = true;
      await video.play();
      void this.requestWakeLock();

      if (!this.landmarker) {
        const vision = await FilesetResolver.forVisionTasks('./mediapipe/wasm');
        try {
          this.landmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: './mediapipe/pose_landmarker_lite.task',
              delegate: 'GPU'
            },
            runningMode: 'VIDEO',
            numPoses: 1,
            minPoseDetectionConfidence: 0.5,
            minPosePresenceConfidence: 0.5,
            minTrackingConfidence: 0.5
          });
        } catch {
          this.landmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: './mediapipe/pose_landmarker_lite.task',
              delegate: 'CPU'
            },
            runningMode: 'VIDEO',
            numPoses: 1,
            minPoseDetectionConfidence: 0.5,
            minPosePresenceConfidence: 0.5,
            minTrackingConfidence: 0.5
          });
        }
      }

      if (!this.running) {
        this.stop(video, canvas);
        return;
      }

      callbacks.onStatus('running', 'AI Camera sẵn sàng');
      const ctx = canvas.getContext('2d');

      const loop = () => {
        if (!this.running) return;
        if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
          if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
          }
          if (video.currentTime !== this.lastVideoTime && this.landmarker) {
            this.lastVideoTime = video.currentTime;
            const res = this.landmarker.detectForVideo(video, performance.now());
            const landmarks = res.landmarks?.[0] as NormalizedLandmark[] | undefined;
            if (this.countingEnabled) {
              const tick = this.engine.update(landmarks, Date.now());
              if (ctx) {
                drawPoseOverlay(ctx, landmarks, canvas.width, canvas.height, tick, true);
              }
              callbacks.onTick(tick);
            } else if (ctx) {
              drawPoseOverlay(
                ctx,
                landmarks,
                canvas.width,
                canvas.height,
                {
                  detected: Boolean(landmarks),
                  trackingType: this.engine.getConfig().trackingType,
                  reps: 0,
                  holdSeconds: 0,
                  repCompleted: false,
                  phase: 'waiting',
                  formQuality: 'partial',
                  formWarning: null,
                  angleDeg: null,
                  romProgress: 0,
                  activeTriplet: null,
                  statusText: 'Chuẩn bị vào vị trí...'
                },
                true
              );
            }
          }
        }
        this.rafId = requestAnimationFrame(loop);
      };

      this.rafId = requestAnimationFrame(loop);
    } catch (err) {
      this.stop(video, canvas);
      const msg = err instanceof Error ? err.message : 'Không thể bật camera AI';
      callbacks.onStatus('error', msg);
    }
  }

  stop(video?: HTMLVideoElement | null, canvas?: HTMLCanvasElement | null): void {
    this.running = false;
    void this.releaseWakeLock();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.lastVideoTime = -1;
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
    this.landmarker?.close();
    this.landmarker = null;
  }
}

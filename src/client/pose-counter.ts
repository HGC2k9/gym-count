import { FilesetResolver, PoseLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { BuiltinPosePreset } from './types';

export interface PosePoint {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export type JointTriplet = readonly [number, number, number];

export interface ExercisePoseConfig {
  id: BuiltinPosePreset;
  label: string;
  leftTriplet: JointTriplet;
  rightTriplet: JointTriplet;
  /** Extended starting/finishing angle in degrees */
  startAngle: number;
  /** Contracted peak/bottom angle in degrees */
  peakAngle: number;
  minVisibility: number;
  hint: string;
}

export type RepPhase = 'waiting' | 'ready' | 'active' | 'peak';

export interface RepTickResult {
  detected: boolean;
  reps: number;
  repCompleted: boolean;
  phase: RepPhase;
  angleDeg: number | null;
  romProgress: number;
  activeTriplet: JointTriplet | null;
  statusText: string;
}

export const EXERCISE_POSE_CONFIGS: Record<BuiltinPosePreset, ExercisePoseConfig> = {
  pullup: {
    id: 'pullup',
    label: 'Kéo xà (Pull-up)',
    leftTriplet: [11, 13, 15],
    rightTriplet: [12, 14, 16],
    startAngle: 145,
    peakAngle: 78,
    minVisibility: 0.45,
    hint: 'Duỗi tay treo người, kéo cằm qua xà rồi hạ thẳng tay'
  },
  pushup: {
    id: 'pushup',
    label: 'Chống đẩy (Push-up)',
    leftTriplet: [11, 13, 15],
    rightTriplet: [12, 14, 16],
    startAngle: 150,
    peakAngle: 95,
    minVisibility: 0.45,
    hint: 'Đặt máy ngang hông, xuống sâu góc khuỷu < 95° rồi đẩy thẳng'
  },
  dip: {
    id: 'dip',
    label: 'Xà kép (Dip)',
    leftTriplet: [11, 13, 15],
    rightTriplet: [12, 14, 16],
    startAngle: 150,
    peakAngle: 95,
    minVisibility: 0.45,
    hint: 'Khóa thẳng tay trên xà kép, hạ vai sâu rồi đẩy lên hết biên độ'
  },
  situp: {
    id: 'situp',
    label: 'Gập bụng (Sit-up)',
    leftTriplet: [11, 23, 25],
    rightTriplet: [12, 24, 26],
    startAngle: 125,
    peakAngle: 78,
    minVisibility: 0.4,
    hint: 'Quay ngang người, ngả lưng xuống > 125° rồi gập sát gối'
  },
  squat: {
    id: 'squat',
    label: 'Squat',
    leftTriplet: [23, 25, 27],
    rightTriplet: [24, 26, 28],
    startAngle: 155,
    peakAngle: 100,
    minVisibility: 0.45,
    hint: 'Đứng thẳng toàn thân, hạ hông sâu dưới góc gối 100° rồi đứng lên'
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

function tripletVisibility(landmarks: readonly PosePoint[], triplet: JointTriplet): number {
  const [i, j, k] = triplet;
  const a = landmarks[i];
  const b = landmarks[j];
  const c = landmarks[k];
  if (!a || !b || !c) return 0;
  return Math.min(a.visibility ?? 1, b.visibility ?? 1, c.visibility ?? 1);
}

/**
 * Stateful joint-angle rep counter with EMA smoothing, hysteresis, and min-rep debounce.
 */
export class RepCounterEngine {
  private config: ExercisePoseConfig;
  private reps = 0;
  private phase: RepPhase = 'waiting';
  private smoothedAngle: number | null = null;
  private lastRepAt = 0;

  constructor(preset: BuiltinPosePreset) {
    this.config = EXERCISE_POSE_CONFIGS[preset];
  }

  setExercise(preset: BuiltinPosePreset): void {
    if (this.config.id === preset) return;
    this.config = EXERCISE_POSE_CONFIGS[preset];
    this.reset(false);
  }

  reset(resetReps = true): void {
    if (resetReps) this.reps = 0;
    this.phase = 'waiting';
    this.smoothedAngle = null;
    this.lastRepAt = 0;
  }

  getReps(): number {
    return this.reps;
  }

  getConfig(): ExercisePoseConfig {
    return this.config;
  }

  update(landmarks: readonly PosePoint[] | undefined, nowMs = Date.now()): RepTickResult {
    if (!landmarks || landmarks.length < 29) {
      return {
        detected: false,
        reps: this.reps,
        repCompleted: false,
        phase: this.phase,
        angleDeg: this.smoothedAngle,
        romProgress: 0,
        activeTriplet: null,
        statusText: 'Đứng vào khung hình để AI nhận diện'
      };
    }

    const leftVis = tripletVisibility(landmarks, this.config.leftTriplet);
    const rightVis = tripletVisibility(landmarks, this.config.rightTriplet);
    const minVis = this.config.minVisibility;

    let rawAngle: number | null = null;
    let activeTriplet: JointTriplet | null = null;

    if (leftVis >= minVis && rightVis >= minVis) {
      const l = this.config.leftTriplet;
      const r = this.config.rightTriplet;
      const la = calculateAngle(landmarks[l[0]], landmarks[l[1]], landmarks[l[2]]);
      const ra = calculateAngle(landmarks[r[0]], landmarks[r[1]], landmarks[r[2]]);
      rawAngle = (la + ra) / 2;
      activeTriplet = leftVis >= rightVis ? l : r;
    } else if (leftVis >= minVis) {
      const l = this.config.leftTriplet;
      rawAngle = calculateAngle(landmarks[l[0]], landmarks[l[1]], landmarks[l[2]]);
      activeTriplet = l;
    } else if (rightVis >= minVis) {
      const r = this.config.rightTriplet;
      rawAngle = calculateAngle(landmarks[r[0]], landmarks[r[1]], landmarks[r[2]]);
      activeTriplet = r;
    }

    if (rawAngle === null) {
      return {
        detected: false,
        reps: this.reps,
        repCompleted: false,
        phase: this.phase,
        angleDeg: this.smoothedAngle,
        romProgress: 0,
        activeTriplet: null,
        statusText: 'Chưa thấy rõ khớp tập — điều chỉnh góc camera'
      };
    }

    this.smoothedAngle =
      this.smoothedAngle === null ? rawAngle : this.smoothedAngle * 0.4 + rawAngle * 0.6;
    const angle = this.smoothedAngle;
    const { startAngle, peakAngle } = this.config;
    const finishThreshold = startAngle - 5;
    const span = Math.max(1, startAngle - peakAngle);
    const romProgress = Math.max(0, Math.min(1, (startAngle - angle) / span));

    let repCompleted = false;
    let statusText = 'Sẵn sàng';

    switch (this.phase) {
      case 'waiting':
        if (angle >= startAngle) {
          this.phase = 'ready';
          statusText = 'Sẵn sàng — bắt đầu động tác';
        } else {
          statusText = `Vào tư thế chuẩn bị (duỗi > ${startAngle}°)`;
        }
        break;

      case 'ready':
        if (angle <= peakAngle) {
          this.phase = 'peak';
          statusText = 'Đạt biên độ! Trở về vị trí ban đầu';
        } else if (romProgress > 0.2) {
          this.phase = 'active';
          statusText = 'Tiếp tục xuống/kéo hết biên độ';
        } else {
          statusText = 'Sẵn sàng — thực hiện rep';
        }
        break;

      case 'active':
        if (angle <= peakAngle) {
          this.phase = 'peak';
          statusText = 'Đạt đỉnh! Quay về vị trí ban đầu';
        } else if (angle >= startAngle) {
          this.phase = 'ready';
          statusText = 'Chưa đạt hết biên độ ROM';
        } else {
          statusText = `Biên độ ${Math.round(romProgress * 100)}%`;
        }
        break;

      case 'peak':
        if (angle >= finishThreshold) {
          if (nowMs - this.lastRepAt >= 320) {
            this.reps += 1;
            this.lastRepAt = nowMs;
            repCompleted = true;
          }
          this.phase = 'ready';
          statusText = 'Hoàn thành +1 rep!';
        } else {
          statusText = 'Hoàn tất pha trở về để cộng rep';
        }
        break;
    }

    return {
      detected: true,
      reps: this.reps,
      repCompleted,
      phase: this.phase,
      angleDeg: Math.round(angle),
      romProgress,
      activeTriplet,
      statusText
    };
  }
}

/** Draw mirrored 60fps skeleton overlay and active joint angle onto canvas. */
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
    y: pt.y * height,
    vis: pt.visibility ?? 1
  });

  // Draw bones
  ctx.lineCap = 'round';
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = tick.phase === 'peak' ? '#22C55E' : 'rgba(248, 250, 252, 0.78)';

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

  // Highlight active tracked triplet
  if (tick.activeTriplet) {
    const [i, j, k] = tick.activeTriplet;
    const pA = px(landmarks[i]);
    const pB = px(landmarks[j]);
    const pC = px(landmarks[k]);

    ctx.lineWidth = 6;
    ctx.strokeStyle = tick.phase === 'peak' ? '#22C55E' : '#F97316';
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

      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(bx - padX, by - 17, tw + padX * 2, 24, 8);
      } else {
        ctx.rect(bx - padX, by - 17, tw + padX * 2, 24);
      }
      ctx.fill();

      ctx.fillStyle = tick.phase === 'peak' ? '#4ADE80' : '#FB923C';
      ctx.fillText(label, bx, by);
    }
  }

  // Draw joint dots
  const activeSet = new Set(tick.activeTriplet ?? []);
  for (let idx = 11; idx <= 28; idx += 1) {
    const lm = landmarks[idx];
    if (!lm || (lm.visibility ?? 1) < 0.35) continue;
    const p = px(lm);
    const isActive = activeSet.has(idx);
    ctx.beginPath();
    ctx.arc(p.x, p.y, isActive ? 6.5 : 4, 0, Math.PI * 2);
    ctx.fillStyle = isActive
      ? tick.phase === 'peak'
        ? '#22C55E'
        : '#F97316'
      : '#F8FAFC';
    ctx.fill();
  }
}

export interface CameraControllerCallbacks {
  onTick: (result: RepTickResult) => void;
  onStatus: (status: 'loading' | 'running' | 'error', message?: string) => void;
}

/**
 * Offline MediaPipe PoseLandmarker controller running on front camera frames at 60fps.
 */
export class AiCameraController {
  private landmarker: PoseLandmarker | null = null;
  private stream: MediaStream | null = null;
  private rafId: number | null = null;
  private lastVideoTime = -1;
  private engine: RepCounterEngine;
  private running = false;

  constructor(preset: BuiltinPosePreset) {
    this.engine = new RepCounterEngine(preset);
  }

  setExercise(preset: BuiltinPosePreset): void {
    this.engine.setExercise(preset);
  }

  resetReps(): void {
    this.engine.reset(true);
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
            const tick = this.engine.update(landmarks, Date.now());
            if (ctx) {
              drawPoseOverlay(ctx, landmarks, canvas.width, canvas.height, tick, true);
            }
            callbacks.onTick(tick);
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

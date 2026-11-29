import {
  AmbientLight,
  BoxGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  GridHelper,
  Group,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PointLight,
  Quaternion,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer
} from 'three';
import type { AppLanguage, MuscleGroupId } from './types';

export type JointName =
  | 'head'
  | 'neck'
  | 'spine'
  | 'lShoulder'
  | 'rShoulder'
  | 'lElbow'
  | 'rElbow'
  | 'lWrist'
  | 'rWrist'
  | 'lHip'
  | 'rHip'
  | 'lKnee'
  | 'rKnee'
  | 'lAnkle'
  | 'rAnkle';

export type Vec3 = readonly [number, number, number];
export type SkeletonPose = Record<JointName, Vec3>;
export type DemoViewPreset = 'three_quarter' | 'side' | 'front';
export type DemoPropType = 'floor' | 'bar' | 'dip_bars' | 'bench';
export type MuscleZone = 'chest' | 'lats' | 'biceps' | 'triceps' | 'shoulders' | 'forearms' | 'core' | 'legs';

export interface DemoKeyframe {
  t: number;
  pose: SkeletonPose;
}

export interface LocalizedCues {
  tempo: string;
  muscles: string;
  mistakes: readonly [string, string];
}

export interface ExerciseDemoConfig {
  id: string;
  prop: DemoPropType;
  hasDumbbells: boolean;
  singleRightDumbbell?: boolean;
  cycleMs: number;
  centerY: number;
  highlightMuscles: readonly MuscleZone[];
  keyframes: readonly DemoKeyframe[];
  cues: Record<AppLanguage, LocalizedCues>;
}

const BASE_STANDING: SkeletonPose = {
  head: [0, 1.66, 0.02],
  neck: [0, 1.46, 0],
  spine: [0, 1.18, -0.02],
  lShoulder: [-0.21, 1.41, 0],
  rShoulder: [0.21, 1.41, 0],
  lElbow: [-0.25, 1.13, 0.03],
  rElbow: [0.25, 1.13, 0.03],
  lWrist: [-0.26, 0.86, 0.08],
  rWrist: [0.26, 0.86, 0.08],
  lHip: [-0.12, 0.92, 0],
  rHip: [0.12, 0.92, 0],
  lKnee: [-0.13, 0.49, 0.02],
  rKnee: [0.13, 0.49, 0.02],
  lAnkle: [-0.13, 0.07, -0.02],
  rAnkle: [0.13, 0.07, -0.02]
};

function p(overrides: Partial<SkeletonPose>): SkeletonPose {
  return { ...BASE_STANDING, ...overrides };
}

function symArm(
  sh: readonly [number, number, number],
  el: readonly [number, number, number],
  wr: readonly [number, number, number]
): Partial<SkeletonPose> {
  return {
    lShoulder: [-sh[0], sh[1], sh[2]],
    rShoulder: [sh[0], sh[1], sh[2]],
    lElbow: [-el[0], el[1], el[2]],
    rElbow: [el[0], el[1], el[2]],
    lWrist: [-wr[0], wr[1], wr[2]],
    rWrist: [wr[0], wr[1], wr[2]]
  };
}

function pronePose(
  head: Vec3,
  neck: Vec3,
  spine: Vec3,
  hipY: number,
  hipZ: number,
  shX: number,
  shY: number,
  shZ: number,
  elX: number,
  elY: number,
  elZ: number,
  wrX: number,
  wrY: number,
  wrZ: number,
  kneeY: number,
  kneeZ: number,
  ankleY: number,
  ankleZ: number
): SkeletonPose {
  return p({
    head,
    neck,
    spine,
    lShoulder: [-shX, shY, shZ],
    rShoulder: [shX, shY, shZ],
    lElbow: [-elX, elY, elZ],
    rElbow: [elX, elY, elZ],
    lWrist: [-wrX, wrY, wrZ],
    rWrist: [wrX, wrY, wrZ],
    lHip: [-0.11, hipY, hipZ],
    rHip: [0.11, hipY, hipZ],
    lKnee: [-0.11, kneeY, kneeZ],
    rKnee: [0.11, kneeY, kneeZ],
    lAnkle: [-0.1, ankleY, ankleZ],
    rAnkle: [0.1, ankleY, ankleZ]
  });
}

function pullPose(liftY: number, gripX: number, elbowX: number, elbowY: number, elbowZ: number): SkeletonPose {
  return p({
    head: [0, 1.56 + liftY, 0.03],
    neck: [0, 1.38 + liftY, 0.01],
    spine: [0, 1.12 + liftY, 0],
    lShoulder: [-0.21, 1.35 + liftY, 0],
    rShoulder: [0.21, 1.35 + liftY, 0],
    lElbow: [-elbowX, elbowY, elbowZ],
    rElbow: [elbowX, elbowY, elbowZ],
    lWrist: [-gripX, 2.02, 0],
    rWrist: [gripX, 2.02, 0],
    lHip: [-0.11, 0.86 + liftY, 0],
    rHip: [0.11, 0.86 + liftY, 0],
    lKnee: [-0.11, 0.45 + liftY, -0.06],
    rKnee: [0.11, 0.45 + liftY, -0.06],
    lAnkle: [-0.11, 0.08 + liftY, -0.14],
    rAnkle: [0.11, 0.08 + liftY, -0.14]
  });
}

function dipPose(dropY: number, elbowZ: number, elbowY: number): SkeletonPose {
  return p({
    head: [0, 1.66 - dropY, 0.14],
    neck: [0, 1.48 - dropY, 0.1],
    spine: [0, 1.2 - dropY, 0.05],
    lShoulder: [-0.23, 1.42 - dropY, 0.08],
    rShoulder: [0.23, 1.42 - dropY, 0.08],
    lElbow: [-0.29, elbowY, elbowZ],
    rElbow: [0.29, elbowY, elbowZ],
    lWrist: [-0.3, 0.96, 0.04],
    rWrist: [0.3, 0.96, 0.04],
    lHip: [-0.12, 0.95 - dropY, 0.02],
    rHip: [0.12, 0.95 - dropY, 0.02],
    lKnee: [-0.12, 0.56 - dropY * 0.85, -0.08],
    rKnee: [0.12, 0.56 - dropY * 0.85, -0.08],
    lAnkle: [-0.11, 0.25 - dropY * 0.65, -0.22],
    rAnkle: [0.11, 0.25 - dropY * 0.65, -0.22]
  });
}

const DEMO_CONFIGS: Record<string, ExerciseDemoConfig> = {
  pullup: {
    id: 'pullup',
    prop: 'bar',
    hasDumbbells: false,
    cycleMs: 2800,
    centerY: 1.12,
    highlightMuscles: ['lats', 'biceps'],
    keyframes: [
      { t: 0, pose: pullPose(0.0, 0.38, 0.3, 1.72, 0.04) },
      { t: 0.42, pose: pullPose(0.47, 0.38, 0.42, 1.62, 0.08) },
      { t: 0.56, pose: pullPose(0.47, 0.38, 0.42, 1.62, 0.08) },
      { t: 1, pose: pullPose(0.0, 0.38, 0.3, 1.72, 0.04) }
    ],
    cues: {
      vi: {
        tempo: 'Kéo 1s • Giữ 0.5s • Hạ 2s',
        muscles: 'Cơ xô (Lats), Lưng trên, Tay trước',
        mistakes: ['Vung chân lấy đà hoặc rụt vai sát tai', 'Không duỗi hết tay ở điểm dưới cùng']
      },
      en: {
        tempo: 'Pull 1s • Pause 0.5s • Lower 2s',
        muscles: 'Latissimus Dorsi, Upper Back, Biceps',
        mistakes: ['Kipping legs or shrugging shoulders', 'Cutting bottom range short before full extension']
      }
    }
  },
  chinup: {
    id: 'chinup',
    prop: 'bar',
    hasDumbbells: false,
    cycleMs: 2800,
    centerY: 1.12,
    highlightMuscles: ['biceps', 'lats'],
    keyframes: [
      { t: 0, pose: pullPose(0.0, 0.2, 0.21, 1.72, 0.08) },
      { t: 0.42, pose: pullPose(0.5, 0.2, 0.26, 1.56, 0.24) },
      { t: 0.56, pose: pullPose(0.5, 0.2, 0.26, 1.56, 0.24) },
      { t: 1, pose: pullPose(0.0, 0.2, 0.21, 1.72, 0.08) }
    ],
    cues: {
      vi: {
        tempo: 'Kéo 1s • Giữ 0.5s • Hạ 2s',
        muscles: 'Tay trước (Biceps), Cơ xô dưới',
        mistakes: ['Thả rơi tự do khi hạ người xuống', 'Gù lưng trên thay vì mở ngực chạm xà']
      },
      en: {
        tempo: 'Pull 1s • Pause 0.5s • Lower 2s',
        muscles: 'Biceps Brachii, Lower Lats',
        mistakes: ['Dropping rapidly without control', 'Rounding upper back instead of chest to bar']
      }
    }
  },
  dumbbell_row: {
    id: 'dumbbell_row',
    prop: 'bench',
    hasDumbbells: true,
    singleRightDumbbell: true,
    cycleMs: 2400,
    centerY: 0.72,
    highlightMuscles: ['lats', 'biceps'],
    keyframes: [
      {
        t: 0,
        pose: p({
          head: [0.02, 1.06, 0.52],
          neck: [0.02, 0.99, 0.36],
          spine: [0.01, 0.94, 0.12],
          lShoulder: [-0.2, 0.97, 0.32],
          rShoulder: [0.22, 0.95, 0.3],
          lElbow: [-0.2, 0.72, 0.36],
          rElbow: [0.24, 0.64, 0.3],
          lWrist: [-0.18, 0.47, 0.38],
          rWrist: [0.24, 0.34, 0.3],
          lHip: [-0.12, 0.88, -0.14],
          rHip: [0.12, 0.86, -0.14],
          lKnee: [-0.14, 0.48, 0.05],
          rKnee: [0.16, 0.46, -0.22],
          lAnkle: [-0.14, 0.45, -0.32],
          rAnkle: [0.16, 0.07, -0.26]
        })
      },
      {
        t: 0.44,
        pose: p({
          head: [0.02, 1.08, 0.52],
          neck: [0.02, 1.01, 0.36],
          spine: [0.01, 0.96, 0.12],
          lShoulder: [-0.2, 0.98, 0.32],
          rShoulder: [0.23, 0.99, 0.28],
          lElbow: [-0.2, 0.72, 0.36],
          rElbow: [0.28, 1.1, 0.04],
          lWrist: [-0.18, 0.47, 0.38],
          rWrist: [0.26, 0.83, 0.05],
          lHip: [-0.12, 0.88, -0.14],
          rHip: [0.12, 0.86, -0.14],
          lKnee: [-0.14, 0.48, 0.05],
          rKnee: [0.16, 0.46, -0.22],
          lAnkle: [-0.14, 0.45, -0.32],
          rAnkle: [0.16, 0.07, -0.26]
        })
      },
      {
        t: 1,
        pose: p({
          head: [0.02, 1.06, 0.52],
          neck: [0.02, 0.99, 0.36],
          spine: [0.01, 0.94, 0.12],
          lShoulder: [-0.2, 0.97, 0.32],
          rShoulder: [0.22, 0.95, 0.3],
          lElbow: [-0.2, 0.72, 0.36],
          rElbow: [0.24, 0.64, 0.3],
          lWrist: [-0.18, 0.47, 0.38],
          rWrist: [0.24, 0.34, 0.3],
          lHip: [-0.12, 0.88, -0.14],
          rHip: [0.12, 0.86, -0.14],
          lKnee: [-0.14, 0.48, 0.05],
          rKnee: [0.16, 0.46, -0.22],
          lAnkle: [-0.14, 0.45, -0.32],
          rAnkle: [0.16, 0.07, -0.26]
        })
      }
    ],
    cues: {
      vi: {
        tempo: 'Kéo về hông 1s • Hạ chậm 2s',
        muscles: 'Xô giữa, Lưng giữa (Rhomboids)',
        mistakes: ['Xoay vặn người quá mức để giật tạ', 'Kéo thẳng lên ngực thay vì kéo chéo về hông']
      },
      en: {
        tempo: 'Row to hip 1s • Lower 2s',
        muscles: 'Mid Back, Lats, Rhomboids',
        mistakes: ['Twisting torso aggressively to heave weight', 'Pulling straight up instead of sweeping toward hip']
      }
    }
  },
  pushup: {
    id: 'pushup',
    prop: 'floor',
    hasDumbbells: false,
    cycleMs: 2200,
    centerY: 0.38,
    highlightMuscles: ['chest', 'triceps'],
    keyframes: [
      { t: 0, pose: pronePose([0, 0.57, 0.66], [0, 0.51, 0.5], [0, 0.43, 0.22], 0.35, -0.12, 0.21, 0.5, 0.48, 0.24, 0.29, 0.48, 0.25, 0.06, 0.49, 0.23, -0.46, 0.1, -0.82) },
      { t: 0.48, pose: pronePose([0, 0.28, 0.72], [0, 0.24, 0.56], [0, 0.21, 0.26], 0.18, -0.1, 0.21, 0.23, 0.54, 0.35, 0.28, 0.36, 0.25, 0.06, 0.49, 0.14, -0.46, 0.1, -0.82) },
      { t: 1, pose: pronePose([0, 0.57, 0.66], [0, 0.51, 0.5], [0, 0.43, 0.22], 0.35, -0.12, 0.21, 0.5, 0.48, 0.24, 0.29, 0.48, 0.25, 0.06, 0.49, 0.23, -0.46, 0.1, -0.82) }
    ],
    cues: {
      vi: {
        tempo: 'Xuống 2s • Đẩy lên 1s',
        muscles: 'Ngực (Chest), Vai trước, Tay sau',
        mistakes: ['Võng thắt lưng hoặc nhổng hông cao', 'Bành khuỷu tay 90° dễ đau khớp vai']
      },
      en: {
        tempo: 'Lower 2s • Press up 1s',
        muscles: 'Pectorals, Anterior Delts, Triceps',
        mistakes: ['Letting hips sag or piking glutes up', 'Flaring elbows 90° instead of tucking 45°']
      }
    }
  },
  dumbbell_fly: {
    id: 'dumbbell_fly',
    prop: 'bench',
    hasDumbbells: true,
    cycleMs: 2600,
    centerY: 0.58,
    highlightMuscles: ['chest', 'shoulders'],
    keyframes: [
      {
        t: 0,
        pose: p({
          head: [0, 0.53, -0.58],
          neck: [0, 0.51, -0.42],
          spine: [0, 0.49, -0.15],
          lShoulder: [-0.21, 0.5, -0.34],
          rShoulder: [0.21, 0.5, -0.34],
          lElbow: [-0.18, 0.78, -0.3],
          rElbow: [0.18, 0.78, -0.3],
          lWrist: [-0.08, 1.05, -0.28],
          rWrist: [0.08, 1.05, -0.28],
          lHip: [-0.12, 0.48, 0.12],
          rHip: [0.12, 0.48, 0.12],
          lKnee: [-0.16, 0.47, 0.5],
          rKnee: [0.16, 0.47, 0.5],
          lAnkle: [-0.17, 0.07, 0.54],
          rAnkle: [0.17, 0.07, 0.54]
        })
      },
      {
        t: 0.48,
        pose: p({
          head: [0, 0.53, -0.58],
          neck: [0, 0.51, -0.42],
          spine: [0, 0.49, -0.15],
          lShoulder: [-0.21, 0.5, -0.34],
          rShoulder: [0.21, 0.5, -0.34],
          lElbow: [-0.52, 0.48, -0.32],
          rElbow: [0.52, 0.48, -0.32],
          lWrist: [-0.76, 0.54, -0.28],
          rWrist: [0.76, 0.54, -0.28],
          lHip: [-0.12, 0.48, 0.12],
          rHip: [0.12, 0.48, 0.12],
          lKnee: [-0.16, 0.47, 0.5],
          rKnee: [0.16, 0.47, 0.5],
          lAnkle: [-0.17, 0.07, 0.54],
          rAnkle: [0.17, 0.07, 0.54]
        })
      },
      {
        t: 1,
        pose: p({
          head: [0, 0.53, -0.58],
          neck: [0, 0.51, -0.42],
          spine: [0, 0.49, -0.15],
          lShoulder: [-0.21, 0.5, -0.34],
          rShoulder: [0.21, 0.5, -0.34],
          lElbow: [-0.18, 0.78, -0.3],
          rElbow: [0.18, 0.78, -0.3],
          lWrist: [-0.08, 1.05, -0.28],
          rWrist: [0.08, 1.05, -0.28],
          lHip: [-0.12, 0.48, 0.12],
          rHip: [0.12, 0.48, 0.12],
          lKnee: [-0.16, 0.47, 0.5],
          rKnee: [0.16, 0.47, 0.5],
          lAnkle: [-0.17, 0.07, 0.54],
          rAnkle: [0.17, 0.07, 0.54]
        })
      }
    ],
    cues: {
      vi: {
        tempo: 'Mở rộng 2s • Siết ngực khép 1s',
        muscles: 'Ngực giữa & rìa ngoài (Pectorals)',
        mistakes: ['Duỗi thẳng tắp khuỷu tay tạo áp lực lên khớp', 'Hạ tạ xuống quá sâu vượt ngang mặt ghế']
      },
      en: {
        tempo: 'Open 2s • Squeeze chest 1s',
        muscles: 'Inner & Outer Pectorals',
        mistakes: ['Locking elbows straight instead of soft 20° bend', 'Dropping dumbbells below torso plane']
      }
    }
  },
  dumbbell_curl: {
    id: 'dumbbell_curl',
    prop: 'floor',
    hasDumbbells: true,
    cycleMs: 2200,
    centerY: 0.92,
    highlightMuscles: ['biceps'],
    keyframes: [
      { t: 0, pose: p(symArm([0.22, 1.41, 0], [0.24, 1.13, 0.04], [0.25, 0.85, 0.08])) },
      { t: 0.45, pose: p(symArm([0.22, 1.41, 0], [0.23, 1.14, 0.08], [0.21, 1.38, 0.22])) },
      { t: 1, pose: p(symArm([0.22, 1.41, 0], [0.24, 1.13, 0.04], [0.25, 0.85, 0.08])) }
    ],
    cues: {
      vi: {
        tempo: 'Cuộn lên 1s • Hạ kiểm soát 2s',
        muscles: 'Bắp tay trước (Biceps Brachii)',
        mistakes: ['Đu đưa lưng dưới lấy đà hất tạ', 'Đưa khuỷu tay trôi ra trước quá nhiều']
      },
      en: {
        tempo: 'Curl 1s • Controlled lower 2s',
        muscles: 'Biceps Brachii',
        mistakes: ['Swinging lower back for momentum', 'Drifting elbows forward past ribcage']
      }
    }
  },
  hammer_curl: {
    id: 'hammer_curl',
    prop: 'floor',
    hasDumbbells: true,
    cycleMs: 2200,
    centerY: 0.92,
    highlightMuscles: ['biceps', 'forearms'],
    keyframes: [
      { t: 0, pose: p(symArm([0.22, 1.41, 0], [0.24, 1.13, 0.05], [0.24, 0.85, 0.1])) },
      { t: 0.45, pose: p(symArm([0.22, 1.41, 0], [0.22, 1.14, 0.08], [0.16, 1.37, 0.26])) },
      { t: 1, pose: p(symArm([0.22, 1.41, 0], [0.24, 1.13, 0.05], [0.24, 0.85, 0.1])) }
    ],
    cues: {
      vi: {
        tempo: 'Kéo lên 1s • Hạ chậm 2s',
        muscles: 'Cẳng tay quay (Brachioradialis), Tay trước',
        mistakes: ['Xoay ngửa cổ tay giữa hiệp', 'Thả rơi tạ nhanh không kiểm soát']
      },
      en: {
        tempo: 'Curl 1s • Lower 2s',
        muscles: 'Brachialis, Brachioradialis, Biceps',
        mistakes: ['Supinating wrists mid-rep', 'Dropping weight fast during eccentric phase']
      }
    }
  },
  wrist_curl: {
    id: 'wrist_curl',
    prop: 'bench',
    hasDumbbells: true,
    cycleMs: 1800,
    centerY: 0.64,
    highlightMuscles: ['forearms'],
    keyframes: [
      {
        t: 0,
        pose: p({
          head: [0, 1.24, 0.12],
          neck: [0, 1.07, 0.06],
          spine: [0, 0.82, 0],
          lShoulder: [-0.21, 1.03, 0.08],
          rShoulder: [0.21, 1.03, 0.08],
          lElbow: [-0.18, 0.64, 0.3],
          rElbow: [0.18, 0.64, 0.3],
          lWrist: [-0.16, 0.56, 0.58],
          rWrist: [0.16, 0.56, 0.58],
          lHip: [-0.14, 0.52, -0.04],
          rHip: [0.14, 0.52, -0.04],
          lKnee: [-0.17, 0.52, 0.36],
          rKnee: [0.17, 0.52, 0.36],
          lAnkle: [-0.17, 0.08, 0.38],
          rAnkle: [0.17, 0.08, 0.38]
        })
      },
      {
        t: 0.45,
        pose: p({
          head: [0, 1.24, 0.12],
          neck: [0, 1.07, 0.06],
          spine: [0, 0.82, 0],
          lShoulder: [-0.21, 1.03, 0.08],
          rShoulder: [0.21, 1.03, 0.08],
          lElbow: [-0.18, 0.64, 0.3],
          rElbow: [0.18, 0.64, 0.3],
          lWrist: [-0.16, 0.72, 0.54],
          rWrist: [0.16, 0.72, 0.54],
          lHip: [-0.14, 0.52, -0.04],
          rHip: [0.14, 0.52, -0.04],
          lKnee: [-0.17, 0.52, 0.36],
          rKnee: [0.17, 0.52, 0.36],
          lAnkle: [-0.17, 0.08, 0.38],
          rAnkle: [0.17, 0.08, 0.38]
        })
      },
      {
        t: 1,
        pose: p({
          head: [0, 1.24, 0.12],
          neck: [0, 1.07, 0.06],
          spine: [0, 0.82, 0],
          lShoulder: [-0.21, 1.03, 0.08],
          rShoulder: [0.21, 1.03, 0.08],
          lElbow: [-0.18, 0.64, 0.3],
          rElbow: [0.18, 0.64, 0.3],
          lWrist: [-0.16, 0.56, 0.58],
          rWrist: [0.16, 0.56, 0.58],
          lHip: [-0.14, 0.52, -0.04],
          rHip: [0.14, 0.52, -0.04],
          lKnee: [-0.17, 0.52, 0.36],
          rKnee: [0.17, 0.52, 0.36],
          lAnkle: [-0.17, 0.08, 0.38],
          rAnkle: [0.17, 0.08, 0.38]
        })
      }
    ],
    cues: {
      vi: {
        tempo: 'Gập cổ tay 1s • Duỗi chậm 1.5s',
        muscles: 'Cẳng tay trong (Forearm Flexors)',
        mistakes: ['Nhấc cẳng tay lên khỏi đùi/ghế', 'Dùng tạ quá nặng làm giật khuỷu tay']
      },
      en: {
        tempo: 'Flex 1s • Extend 1.5s',
        muscles: 'Forearm Flexors',
        mistakes: ['Lifting forearms off thighs or bench', 'Using excess weight that pulls elbows']
      }
    }
  },
  dead_hang: {
    id: 'dead_hang',
    prop: 'bar',
    hasDumbbells: false,
    cycleMs: 3200,
    centerY: 1.05,
    highlightMuscles: ['forearms', 'shoulders'],
    keyframes: [
      { t: 0, pose: pullPose(0.0, 0.32, 0.27, 1.72, 0.02) },
      { t: 0.5, pose: pullPose(0.04, 0.32, 0.27, 1.73, 0.02) },
      { t: 1, pose: pullPose(0.0, 0.32, 0.27, 1.72, 0.02) }
    ],
    cues: {
      vi: {
        tempo: 'Giữ tĩnh • Thở đều sâu',
        muscles: 'Lực nắm cẳng tay, Vai & Giãn cột sống',
        mistakes: ['Nín thở khi treo xà', 'Để thân người đung đưa mất kiểm soát']
      },
      en: {
        tempo: 'Isometric Hold • Steady Breathing',
        muscles: 'Grip, Forearms, Shoulders, Spine Decompression',
        mistakes: ['Holding breath under bar tension', 'Swinging body excessively']
      }
    }
  },
  dip: {
    id: 'dip',
    prop: 'dip_bars',
    hasDumbbells: false,
    cycleMs: 2400,
    centerY: 0.92,
    highlightMuscles: ['triceps', 'chest'],
    keyframes: [
      { t: 0, pose: dipPose(0.0, -0.02, 1.19) },
      { t: 0.45, pose: dipPose(0.32, -0.18, 1.18) },
      { t: 1, pose: dipPose(0.0, -0.02, 1.19) }
    ],
    cues: {
      vi: {
        tempo: 'Hạ xuống 2s • Đẩy thẳng tay 1s',
        muscles: 'Tay sau (Triceps), Ngực dưới, Vai trước',
        mistakes: ['Hạ chưa đủ độ sâu (~90° khuỷu tay)', 'Nhún vai lên cổ thay vì ghì vai xuống chắc']
      },
      en: {
        tempo: 'Descend 2s • Press up 1s',
        muscles: 'Triceps, Lower Chest, Front Delts',
        mistakes: ['Stopping high above 90° elbow bend', 'Letting shoulders shrug toward ears']
      }
    }
  },
  overhead_tricep: {
    id: 'overhead_tricep',
    prop: 'floor',
    hasDumbbells: true,
    cycleMs: 2300,
    centerY: 1.05,
    highlightMuscles: ['triceps'],
    keyframes: [
      { t: 0, pose: p(symArm([0.2, 1.42, 0], [0.13, 1.72, -0.02], [0.06, 2.02, 0.02])) },
      { t: 0.48, pose: p(symArm([0.2, 1.42, 0], [0.14, 1.71, -0.04], [0.06, 1.48, -0.22])) },
      { t: 1, pose: p(symArm([0.2, 1.42, 0], [0.13, 1.72, -0.02], [0.06, 2.02, 0.02])) }
    ],
    cues: {
      vi: {
        tempo: 'Hạ sau gáy 2s • Duỗi đỉnh 1s',
        muscles: 'Đầu dài tay sau (Triceps Long Head)',
        mistakes: ['Khuỷu tay mở rộng hai bên khi mỏi', 'Ưỡn cong lưng dưới để bù biên độ vai']
      },
      en: {
        tempo: 'Lower behind head 2s • Extend 1s',
        muscles: 'Triceps Brachii (Long Head)',
        mistakes: ['Flaring elbows wide under fatigue', 'Hyperextending lower back']
      }
    }
  },
  lateral_raise: {
    id: 'lateral_raise',
    prop: 'floor',
    hasDumbbells: true,
    cycleMs: 2300,
    centerY: 0.96,
    highlightMuscles: ['shoulders'],
    keyframes: [
      { t: 0, pose: p(symArm([0.22, 1.41, 0], [0.27, 1.13, 0.05], [0.3, 0.87, 0.08])) },
      { t: 0.42, pose: p(symArm([0.22, 1.43, 0], [0.54, 1.42, 0.08], [0.85, 1.39, 0.14])) },
      { t: 0.56, pose: p(symArm([0.22, 1.43, 0], [0.54, 1.42, 0.08], [0.85, 1.39, 0.14])) },
      { t: 1, pose: p(symArm([0.22, 1.41, 0], [0.27, 1.13, 0.05], [0.3, 0.87, 0.08])) }
    ],
    cues: {
      vi: {
        tempo: 'Nâng 1s • Giữ 0.5s • Hạ chậm 2s',
        muscles: 'Cơ vai giữa (Lateral Deltoids)',
        mistakes: ['Nhún cầu vai quá cao tạo lực vào cơ thang', 'Giật thân lấy đà hất tạ quá đầu']
      },
      en: {
        tempo: 'Raise 1s • Pause 0.5s • Lower 2s',
        muscles: 'Lateral Deltoids',
        mistakes: ['Shrugging upper traps above ear level', 'Swinging torso and lifting weights too high']
      }
    }
  },
  front_raise: {
    id: 'front_raise',
    prop: 'floor',
    hasDumbbells: true,
    cycleMs: 2300,
    centerY: 0.96,
    highlightMuscles: ['shoulders'],
    keyframes: [
      { t: 0, pose: p(symArm([0.22, 1.41, 0], [0.24, 1.13, 0.06], [0.25, 0.86, 0.14])) },
      { t: 0.45, pose: p(symArm([0.22, 1.42, 0], [0.24, 1.42, 0.34], [0.24, 1.42, 0.66])) },
      { t: 1, pose: p(symArm([0.22, 1.41, 0], [0.24, 1.13, 0.06], [0.25, 0.86, 0.14])) }
    ],
    cues: {
      vi: {
        tempo: 'Đưa trước 1.5s • Hạ 2s',
        muscles: 'Cơ vai trước (Anterior Deltoids)',
        mistakes: ['Ngả người ra sau khi tạ lên ngang mặt', 'Thả tạ đập xuống đùi không kiểm soát']
      },
      en: {
        tempo: 'Lift front 1.5s • Lower 2s',
        muscles: 'Anterior Deltoids',
        mistakes: ['Leaning backward at top of lift', 'Dropping dumbbells rapidly']
      }
    }
  },
  shoulder_press: {
    id: 'shoulder_press',
    prop: 'floor',
    hasDumbbells: true,
    cycleMs: 2300,
    centerY: 1.05,
    highlightMuscles: ['shoulders', 'triceps'],
    keyframes: [
      { t: 0, pose: p(symArm([0.22, 1.41, 0], [0.4, 1.32, 0.05], [0.36, 1.58, 0.06])) },
      { t: 0.45, pose: p(symArm([0.22, 1.44, 0], [0.2, 1.72, 0.02], [0.15, 2.02, 0.02])) },
      { t: 1, pose: p(symArm([0.22, 1.41, 0], [0.4, 1.32, 0.05], [0.36, 1.58, 0.06])) }
    ],
    cues: {
      vi: {
        tempo: 'Đẩy qua đầu 1s • Hạ vai 2s',
        muscles: 'Vai trước & giữa, Tay sau',
        mistakes: ['Ưỡn thắt lưng quá mức khi đẩy lên', 'Không hạ tạ xuống ngang tai/vai']
      },
      en: {
        tempo: 'Press overhead 1s • Lower 2s',
        muscles: 'Anterior & Lateral Delts, Triceps',
        mistakes: ['Arching lower back excessively overhead', 'Cutting bottom range above chin level']
      }
    }
  },
  squat: {
    id: 'squat',
    prop: 'floor',
    hasDumbbells: false,
    cycleMs: 2500,
    centerY: 0.85,
    highlightMuscles: ['legs'],
    keyframes: [
      { t: 0, pose: p(symArm([0.21, 1.41, 0], [0.24, 1.18, 0.14], [0.2, 1.24, 0.34])) },
      {
        t: 0.48,
        pose: p({
          head: [0, 1.18, 0.14],
          neck: [0, 1.01, 0.06],
          spine: [0, 0.78, -0.06],
          lShoulder: [-0.21, 0.98, 0.06],
          rShoulder: [0.21, 0.98, 0.06],
          lElbow: [-0.2, 0.94, 0.32],
          rElbow: [0.2, 0.94, 0.32],
          lWrist: [-0.16, 1.0, 0.56],
          rWrist: [0.16, 1.0, 0.56],
          lHip: [-0.15, 0.49, -0.18],
          rHip: [0.15, 0.49, -0.18],
          lKnee: [-0.2, 0.48, 0.22],
          rKnee: [0.2, 0.48, 0.22],
          lAnkle: [-0.16, 0.07, -0.02],
          rAnkle: [0.16, 0.07, -0.02]
        })
      },
      { t: 1, pose: p(symArm([0.21, 1.41, 0], [0.24, 1.18, 0.14], [0.2, 1.24, 0.34])) }
    ],
    cues: {
      vi: {
        tempo: 'Hạ hông 2s • Đạp gót lên 1s',
        muscles: 'Đùi trước (Quads), Mông (Glutes)',
        mistakes: ['Đầu gối sụp vào trong (knee valgus)', 'Nhấc gót chân hoặc gù tròn lưng dưới']
      },
      en: {
        tempo: 'Lower 2s • Drive up 1s',
        muscles: 'Quadriceps, Glutes, Core',
        mistakes: ['Letting knees cave inward', 'Lifting heels or rounding lower spine']
      }
    }
  },
  situp: {
    id: 'situp',
    prop: 'floor',
    hasDumbbells: false,
    cycleMs: 2300,
    centerY: 0.4,
    highlightMuscles: ['core'],
    keyframes: [
      {
        t: 0,
        pose: p({
          head: [0, 0.14, -0.78],
          neck: [0, 0.13, -0.6],
          spine: [0, 0.11, -0.34],
          lShoulder: [-0.21, 0.13, -0.54],
          rShoulder: [0.21, 0.13, -0.54],
          lElbow: [-0.3, 0.18, -0.66],
          rElbow: [0.3, 0.18, -0.66],
          lWrist: [-0.12, 0.21, -0.72],
          rWrist: [0.12, 0.21, -0.72],
          lHip: [-0.12, 0.12, -0.08],
          rHip: [0.12, 0.12, -0.08],
          lKnee: [-0.14, 0.46, 0.26],
          rKnee: [0.14, 0.46, 0.26],
          lAnkle: [-0.14, 0.08, 0.44],
          rAnkle: [0.14, 0.08, 0.44]
        })
      },
      {
        t: 0.46,
        pose: p({
          head: [0, 0.72, -0.14],
          neck: [0, 0.56, -0.18],
          spine: [0, 0.34, -0.16],
          lShoulder: [-0.21, 0.54, -0.14],
          rShoulder: [0.21, 0.54, -0.14],
          lElbow: [-0.24, 0.56, 0.08],
          rElbow: [0.24, 0.56, 0.08],
          lWrist: [-0.13, 0.68, -0.06],
          rWrist: [0.13, 0.68, -0.06],
          lHip: [-0.12, 0.12, -0.08],
          rHip: [0.12, 0.12, -0.08],
          lKnee: [-0.14, 0.46, 0.26],
          rKnee: [0.14, 0.46, 0.26],
          lAnkle: [-0.14, 0.08, 0.44],
          rAnkle: [0.14, 0.08, 0.44]
        })
      },
      {
        t: 1,
        pose: p({
          head: [0, 0.14, -0.78],
          neck: [0, 0.13, -0.6],
          spine: [0, 0.11, -0.34],
          lShoulder: [-0.21, 0.13, -0.54],
          rShoulder: [0.21, 0.13, -0.54],
          lElbow: [-0.3, 0.18, -0.66],
          rElbow: [0.3, 0.18, -0.66],
          lWrist: [-0.12, 0.21, -0.72],
          rWrist: [0.12, 0.21, -0.72],
          lHip: [-0.12, 0.12, -0.08],
          rHip: [0.12, 0.12, -0.08],
          lKnee: [-0.14, 0.46, 0.26],
          rKnee: [0.14, 0.46, 0.26],
          lAnkle: [-0.14, 0.08, 0.44],
          rAnkle: [0.14, 0.08, 0.44]
        })
      }
    ],
    cues: {
      vi: {
        tempo: 'Cuộn lên 1s • Hạ từng đốt sống 2s',
        muscles: 'Cơ bụng thẳng (Rectus Abdominis)',
        mistakes: ['Kéo giật cổ bằng hai tay sau gáy', 'Nhấc bổng bàn chân khỏi mặt sàn']
      },
      en: {
        tempo: 'Crunch up 1s • Lower slowly 2s',
        muscles: 'Rectus Abdominis, Hip Flexors',
        mistakes: ['Yanking neck forward with hands behind head', 'Yanking feet off ground']
      }
    }
  },
  plank: {
    id: 'plank',
    prop: 'floor',
    hasDumbbells: false,
    cycleMs: 3200,
    centerY: 0.34,
    highlightMuscles: ['core', 'shoulders'],
    keyframes: [
      { t: 0, pose: pronePose([0, 0.44, 0.64], [0, 0.38, 0.48], [0, 0.34, 0.2], 0.3, -0.14, 0.21, 0.36, 0.46, 0.22, 0.1, 0.46, 0.16, 0.07, 0.68, 0.2, -0.48, 0.09, -0.84) },
      { t: 0.5, pose: pronePose([0, 0.45, 0.64], [0, 0.39, 0.48], [0, 0.36, 0.2], 0.32, -0.14, 0.21, 0.37, 0.46, 0.22, 0.1, 0.46, 0.16, 0.07, 0.68, 0.21, -0.48, 0.09, -0.84) },
      { t: 1, pose: pronePose([0, 0.44, 0.64], [0, 0.38, 0.48], [0, 0.34, 0.2], 0.3, -0.14, 0.21, 0.36, 0.46, 0.22, 0.1, 0.46, 0.16, 0.07, 0.68, 0.2, -0.48, 0.09, -0.84) }
    ],
    cues: {
      vi: {
        tempo: 'Giữ thân thẳng • Siết bụng & mông',
        muscles: 'Cơ lõi sâu (Core), Cơ bụng ngang, Vai',
        mistakes: ['Võng thắt lưng xuống sàn khi mệt', 'Chổng mông cao quá đường thẳng vai-gót']
      },
      en: {
        tempo: 'Hold straight line • Brace core & glutes',
        muscles: 'Deep Core, Transverse Abdominis, Shoulders',
        mistakes: ['Sinking lower back toward floor', 'Piking hips above shoulder-ankle line']
      }
    }
  }
};

export const ALL_BUILTIN_DEMO_IDS: readonly string[] = Object.keys(DEMO_CONFIGS);

export function getExerciseDemoConfig(exerciseId: string, fallbackGroup?: MuscleGroupId): ExerciseDemoConfig {
  if (DEMO_CONFIGS[exerciseId]) return DEMO_CONFIGS[exerciseId];
  const groupMap: Record<MuscleGroupId, string> = {
    back: 'pullup',
    chest: 'pushup',
    biceps: 'dumbbell_curl',
    triceps: 'dip',
    shoulders: 'shoulder_press',
    legs_core: 'squat'
  };
  const fallbackId = fallbackGroup ? groupMap[fallbackGroup] : 'pushup';
  return DEMO_CONFIGS[fallbackId] ?? DEMO_CONFIGS.pushup;
}

export function interpolatePose(keyframes: readonly DemoKeyframe[], phase01: number): SkeletonPose {
  const safePhase = ((phase01 % 1) + 1) % 1;
  if (keyframes.length === 0) return BASE_STANDING;
  if (keyframes.length === 1) return keyframes[0].pose;

  let prev = keyframes[0];
  let next = keyframes[keyframes.length - 1];
  for (let i = 0; i < keyframes.length - 1; i += 1) {
    if (safePhase >= keyframes[i].t && safePhase <= keyframes[i + 1].t) {
      prev = keyframes[i];
      next = keyframes[i + 1];
      break;
    }
  }

  const span = Math.max(0.0001, next.t - prev.t);
  const linearU = Math.max(0, Math.min(1, (safePhase - prev.t) / span));
  const u = (1 - Math.cos(linearU * Math.PI)) / 2;

  const result = {} as SkeletonPose;
  for (const key of Object.keys(BASE_STANDING) as JointName[]) {
    const a = prev.pose[key];
    const b = next.pose[key];
    result[key] = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
  }
  return result;
}

export const VIEW_PRESETS: Record<DemoViewPreset, { yaw: number; pitch: number }> = {
  three_quarter: { yaw: 0.62, pitch: 0.24 },
  side: { yaw: 1.48, pitch: 0.14 },
  front: { yaw: 0.0, pitch: 0.14 }
};

const UP_VEC = new Vector3(0, 1, 0);

function toV(v: Vec3): Vector3 {
  return new Vector3(v[0], v[1], v[2]);
}

function orientSegment(mesh: Mesh, a: Vector3, b: Vector3, baseLen: number): void {
  const mid = new Vector3().addVectors(a, b).multiplyScalar(0.5);
  const dir = new Vector3().subVectors(b, a);
  const len = Math.max(0.04, dir.length());
  mesh.position.copy(mid);
  dir.normalize();
  mesh.quaternion.copy(new Quaternion().setFromUnitVectors(UP_VEC, dir));
  mesh.scale.set(mesh.scale.x, len / baseLen, mesh.scale.z);
}

interface DumbbellMesh {
  group: Group;
  handle: Mesh;
}

function createDumbbell(metalMat: MeshStandardMaterial, plateMat: MeshStandardMaterial): DumbbellMesh {
  const group = new Group();
  const handle = new Mesh(new CylinderGeometry(0.016, 0.016, 0.22, 12), metalMat);
  handle.rotation.z = Math.PI / 2;
  const pLeft = new Mesh(new CylinderGeometry(0.062, 0.062, 0.045, 6), plateMat);
  pLeft.rotation.z = Math.PI / 2;
  pLeft.position.x = -0.085;
  const pRight = new Mesh(new CylinderGeometry(0.062, 0.062, 0.045, 6), plateMat);
  pRight.rotation.z = Math.PI / 2;
  pRight.position.x = 0.085;
  group.add(handle, pLeft, pRight);
  return { group, handle };
}

export class ExerciseDemo3dPlayer {
  private canvas: HTMLCanvasElement;
  private renderer: WebGLRenderer | null = null;
  private scene: Scene;
  private camera: PerspectiveCamera;
  private propGroup: Group;
  private dummyMeshGroup: Group;

  private config: ExerciseDemoConfig;
  private yaw = VIEW_PRESETS.three_quarter.yaw;
  private pitch = VIEW_PRESETS.three_quarter.pitch;
  private camRadius = 3.25;
  private speed: 0.5 | 1 = 1;
  private paused = false;
  private phase = 0;
  private lastTs = 0;
  private rafId = 0;
  private frameCount = 0;
  private dragging = false;
  private dragX = 0;
  private dragY = 0;
  private cleanupDrag: (() => void) | null = null;

  // Materials
  private baseBodyMat: MeshStandardMaterial;
  private torsoMat: MeshStandardMaterial;
  private jointMat: MeshStandardMaterial;
  private highlightMat: MeshStandardMaterial;
  private metalMat: MeshStandardMaterial;
  private propPadMat: MeshStandardMaterial;
  private plateMat: MeshStandardMaterial;

  // Anatomical Volumetric Meshes
  private headMesh: Mesh;
  private neckMesh: Mesh;
  private chestMesh: Mesh;
  private coreMesh: Mesh;
  private pelvisMesh: Mesh;
  private lShoulderCap: Mesh;
  private rShoulderCap: Mesh;
  private lUpperArm: Mesh;
  private rUpperArm: Mesh;
  private lForearm: Mesh;
  private rForearm: Mesh;
  private lHand: Mesh;
  private rHand: Mesh;
  private lThigh: Mesh;
  private rThigh: Mesh;
  private lCalf: Mesh;
  private rCalf: Mesh;
  private lFoot: Mesh;
  private rFoot: Mesh;
  private lDumb: DumbbellMesh;
  private rDumb: DumbbellMesh;

  constructor(canvas: HTMLCanvasElement, exerciseId: string, fallbackGroup?: MuscleGroupId) {
    this.canvas = canvas;
    this.config = getExerciseDemoConfig(exerciseId, fallbackGroup);
    this.scene = new Scene();
    this.scene.background = new Color(0x070b14);

    const w = canvas.clientWidth || 320;
    const h = canvas.clientHeight || 260;
    this.camera = new PerspectiveCamera(38, w / Math.max(1, h), 0.1, 25);

    this.baseBodyMat = new MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.42, metalness: 0.18 });
    this.torsoMat = new MeshStandardMaterial({ color: 0x64748b, roughness: 0.45, metalness: 0.2 });
    this.jointMat = new MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.25 });
    this.highlightMat = new MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.72,
      roughness: 0.3,
      metalness: 0.16
    });
    this.metalMat = new MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.65 });
    this.propPadMat = new MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.1 });
    this.plateMat = new MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3, metalness: 0.4 });

    // Studio 3-point lighting
    const ambient = new AmbientLight(0xdbeafe, 0.7);
    const keyLight = new DirectionalLight(0xfff7ed, 1.45);
    keyLight.position.set(2.5, 4.5, 3.8);
    const rimLight = new DirectionalLight(0x38bdf8, 0.85);
    rimLight.position.set(-3.0, 2.8, -3.5);
    const bounceLight = new PointLight(0xf97316, 0.55, 8);
    bounceLight.position.set(0.5, 1.4, 2.2);
    this.scene.add(ambient, keyLight, rimLight, bounceLight);

    // Subtle ground grid
    const grid = new GridHelper(3.2, 12, 0x334155, 0x172033);
    this.scene.add(grid);

    this.propGroup = new Group();
    this.dummyMeshGroup = new Group();
    this.scene.add(this.propGroup, this.dummyMeshGroup);

    // Build Volumetric Anatomical Rig
    this.headMesh = new Mesh(new SphereGeometry(0.108, 20, 16), this.baseBodyMat);
    this.neckMesh = new Mesh(new CylinderGeometry(0.044, 0.052, 1, 14), this.baseBodyMat);
    this.chestMesh = new Mesh(new CylinderGeometry(0.165, 0.125, 1, 18), this.torsoMat);
    this.chestMesh.scale.set(1.16, 1, 0.66);
    this.coreMesh = new Mesh(new CylinderGeometry(0.124, 0.112, 1, 16), this.torsoMat);
    this.coreMesh.scale.set(1.06, 1, 0.66);
    this.pelvisMesh = new Mesh(new CapsuleGeometry(0.086, 1, 8, 14), this.jointMat);

    this.lShoulderCap = new Mesh(new SphereGeometry(0.072, 16, 12), this.baseBodyMat);
    this.rShoulderCap = new Mesh(new SphereGeometry(0.072, 16, 12), this.baseBodyMat);
    this.lUpperArm = new Mesh(new CapsuleGeometry(0.052, 1, 8, 14), this.baseBodyMat);
    this.rUpperArm = new Mesh(new CapsuleGeometry(0.052, 1, 8, 14), this.baseBodyMat);
    this.lForearm = new Mesh(new CylinderGeometry(0.043, 0.032, 1, 14), this.baseBodyMat);
    this.rForearm = new Mesh(new CylinderGeometry(0.043, 0.032, 1, 14), this.baseBodyMat);
    this.lHand = new Mesh(new SphereGeometry(0.041, 12, 10), this.jointMat);
    this.rHand = new Mesh(new SphereGeometry(0.041, 12, 10), this.jointMat);

    this.lThigh = new Mesh(new CapsuleGeometry(0.074, 1, 8, 14), this.baseBodyMat);
    this.rThigh = new Mesh(new CapsuleGeometry(0.074, 1, 8, 14), this.baseBodyMat);
    this.lCalf = new Mesh(new CylinderGeometry(0.055, 0.038, 1, 14), this.baseBodyMat);
    this.rCalf = new Mesh(new CylinderGeometry(0.055, 0.038, 1, 14), this.baseBodyMat);
    this.lFoot = new Mesh(new BoxGeometry(0.085, 0.055, 0.19), this.jointMat);
    this.rFoot = new Mesh(new BoxGeometry(0.085, 0.055, 0.19), this.jointMat);

    this.dummyMeshGroup.add(
      this.headMesh,
      this.neckMesh,
      this.chestMesh,
      this.coreMesh,
      this.pelvisMesh,
      this.lShoulderCap,
      this.rShoulderCap,
      this.lUpperArm,
      this.rUpperArm,
      this.lForearm,
      this.rForearm,
      this.lHand,
      this.rHand,
      this.lThigh,
      this.rThigh,
      this.lCalf,
      this.rCalf,
      this.lFoot,
      this.rFoot
    );

    this.lDumb = createDumbbell(this.metalMat, this.plateMat);
    this.rDumb = createDumbbell(this.metalMat, this.plateMat);
    this.scene.add(this.lDumb.group, this.rDumb.group);

    try {
      this.renderer = new WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true
      });
      this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    } catch {
      this.renderer = null;
    }

    this.applyExerciseSetup();
    this.bindDragRotation();
    this.startLoop();
  }

  public getFrameCount(): number {
    return this.frameCount;
  }

  public setSpeed(speed: 0.5 | 1): void {
    this.speed = speed;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public setViewPreset(preset: DemoViewPreset): void {
    this.yaw = VIEW_PRESETS[preset].yaw;
    this.pitch = VIEW_PRESETS[preset].pitch;
    this.drawCurrentFrame();
  }

  public setExercise(exerciseId: string, fallbackGroup?: MuscleGroupId): void {
    this.config = getExerciseDemoConfig(exerciseId, fallbackGroup);
    this.phase = 0;
    this.applyExerciseSetup();
    this.drawCurrentFrame();
  }

  private applyExerciseSetup(): void {
    // 1. Highlight volumetric muscle materials
    const m = new Set<MuscleZone>(this.config.highlightMuscles);
    this.chestMesh.material = m.has('chest') || m.has('lats') ? this.highlightMat : this.torsoMat;
    this.coreMesh.material = m.has('core') || m.has('lats') ? this.highlightMat : this.torsoMat;
    this.lShoulderCap.material = m.has('shoulders') ? this.highlightMat : this.baseBodyMat;
    this.rShoulderCap.material = m.has('shoulders') ? this.highlightMat : this.baseBodyMat;
    const upperArmHL = m.has('biceps') || m.has('triceps');
    this.lUpperArm.material = upperArmHL ? this.highlightMat : this.baseBodyMat;
    this.rUpperArm.material = upperArmHL ? this.highlightMat : this.baseBodyMat;
    const forearmHL = m.has('forearms');
    this.lForearm.material = forearmHL ? this.highlightMat : this.baseBodyMat;
    this.rForearm.material = forearmHL ? this.highlightMat : this.baseBodyMat;
    const legsHL = m.has('legs');
    this.lThigh.material = legsHL ? this.highlightMat : this.baseBodyMat;
    this.rThigh.material = legsHL ? this.highlightMat : this.baseBodyMat;
    this.lCalf.material = legsHL ? this.highlightMat : this.baseBodyMat;
    this.rCalf.material = legsHL ? this.highlightMat : this.baseBodyMat;

    // 2. Dumbbells visibility
    this.lDumb.group.visible = this.config.hasDumbbells && !this.config.singleRightDumbbell;
    this.rDumb.group.visible = this.config.hasDumbbells;

    // 3. Rebuild 3D props
    while (this.propGroup.children.length > 0) {
      this.propGroup.remove(this.propGroup.children[0]);
    }
    if (this.config.prop === 'bar') {
      const topBar = new Mesh(new CylinderGeometry(0.022, 0.022, 1.44, 14), this.metalMat);
      topBar.rotation.z = Math.PI / 2;
      topBar.position.set(0, 2.04, 0);
      const lPost = new Mesh(new CylinderGeometry(0.024, 0.026, 2.06, 12), this.metalMat);
      lPost.position.set(-0.7, 1.03, 0);
      const rPost = new Mesh(new CylinderGeometry(0.024, 0.026, 2.06, 12), this.metalMat);
      rPost.position.set(0.7, 1.03, 0);
      this.propGroup.add(topBar, lPost, rPost);
    } else if (this.config.prop === 'dip_bars') {
      for (const sx of [-0.32, 0.32]) {
        const rail = new Mesh(new CylinderGeometry(0.024, 0.024, 0.78, 14), this.metalMat);
        rail.rotation.x = Math.PI / 2;
        rail.position.set(sx, 0.96, 0);
        const legFront = new Mesh(new CylinderGeometry(0.022, 0.024, 0.96, 10), this.metalMat);
        legFront.position.set(sx, 0.48, -0.32);
        this.propGroup.add(rail, legFront);
      }
    } else if (this.config.prop === 'bench') {
      const cushion = new Mesh(new BoxGeometry(0.34, 0.08, 1.12), this.propPadMat);
      cushion.position.set(0, 0.42, -0.09);
      const l1 = new Mesh(new CylinderGeometry(0.022, 0.022, 0.4, 10), this.metalMat);
      l1.position.set(0, 0.2, -0.5);
      const l2 = new Mesh(new CylinderGeometry(0.022, 0.022, 0.4, 10), this.metalMat);
      l2.position.set(0, 0.2, 0.35);
      this.propGroup.add(cushion, l1, l2);
    }
  }

  private bindDragRotation(): void {
    const onDown = (e: PointerEvent) => {
      this.dragging = true;
      this.dragX = e.clientX;
      this.dragY = e.clientY;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Optional
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.dragX;
      const dy = e.clientY - this.dragY;
      this.dragX = e.clientX;
      this.dragY = e.clientY;
      this.yaw -= dx * 0.012;
      this.pitch = Math.max(-0.25, Math.min(0.95, this.pitch + dy * 0.008));
      this.drawCurrentFrame();
    };
    const onUp = () => {
      this.dragging = false;
    };

    this.canvas.addEventListener('pointerdown', onDown);
    this.canvas.addEventListener('pointermove', onMove);
    this.canvas.addEventListener('pointerup', onUp);
    this.canvas.addEventListener('pointercancel', onUp);
    this.cleanupDrag = () => {
      this.canvas.removeEventListener('pointerdown', onDown);
      this.canvas.removeEventListener('pointermove', onMove);
      this.canvas.removeEventListener('pointerup', onUp);
      this.canvas.removeEventListener('pointercancel', onUp);
    };
  }

  private startLoop(): void {
    const step = (ts: number) => {
      if (this.lastTs > 0 && !this.paused) {
        const dt = Math.min(64, ts - this.lastTs);
        this.phase = (this.phase + (dt * this.speed) / this.config.cycleMs) % 1;
      }
      this.lastTs = ts;
      this.drawCurrentFrame();
      this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  }

  public drawCurrentFrame(): void {
    const pose = interpolatePose(this.config.keyframes, this.phase);
    const vHead = toV(pose.head);
    const vNeck = toV(pose.neck);
    const vSpine = toV(pose.spine);
    const vLSh = toV(pose.lShoulder);
    const vRSh = toV(pose.rShoulder);
    const vLEl = toV(pose.lElbow);
    const vREl = toV(pose.rElbow);
    const vLWr = toV(pose.lWrist);
    const vRWr = toV(pose.rWrist);
    const vLHip = toV(pose.lHip);
    const vRHip = toV(pose.rHip);
    const vHipMid = new Vector3().addVectors(vLHip, vRHip).multiplyScalar(0.5);
    const vLKnee = toV(pose.lKnee);
    const vRKnee = toV(pose.rKnee);
    const vLAnk = toV(pose.lAnkle);
    const vRAnk = toV(pose.rAnkle);

    this.headMesh.position.copy(vHead);
    orientSegment(this.neckMesh, vNeck, vHead, 1);
    orientSegment(this.chestMesh, vSpine, vNeck, 1);
    orientSegment(this.coreMesh, vHipMid, vSpine, 1);
    orientSegment(this.pelvisMesh, vLHip, vRHip, 1);

    this.lShoulderCap.position.copy(vLSh);
    this.rShoulderCap.position.copy(vRSh);
    orientSegment(this.lUpperArm, vLSh, vLEl, 1);
    orientSegment(this.rUpperArm, vRSh, vREl, 1);
    orientSegment(this.lForearm, vLEl, vLWr, 1);
    orientSegment(this.rForearm, vREl, vRWr, 1);
    this.lHand.position.copy(vLWr);
    this.rHand.position.copy(vRWr);

    orientSegment(this.lThigh, vLHip, vLKnee, 1);
    orientSegment(this.rThigh, vRHip, vRKnee, 1);
    orientSegment(this.lCalf, vLKnee, vLAnk, 1);
    orientSegment(this.rCalf, vRKnee, vRAnk, 1);
    this.lFoot.position.set(vLAnk.x, Math.max(0.028, vLAnk.y - 0.03), vLAnk.z + 0.05);
    this.rFoot.position.set(vRAnk.x, Math.max(0.028, vRAnk.y - 0.03), vRAnk.z + 0.05);

    this.lDumb.group.position.copy(vLWr);
    this.rDumb.group.position.copy(vRWr);

    if (this.renderer) {
      const w = this.canvas.clientWidth || 320;
      const h = this.canvas.clientHeight || 260;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / Math.max(1, h);
      this.camera.updateProjectionMatrix();

      const lookY = this.config.centerY;
      const camX = Math.sin(this.yaw) * Math.cos(this.pitch) * this.camRadius;
      const camY = lookY + Math.sin(this.pitch) * this.camRadius;
      const camZ = Math.cos(this.yaw) * Math.cos(this.pitch) * this.camRadius;
      this.camera.position.set(camX, camY, camZ);
      this.camera.lookAt(0, lookY, 0);
      this.renderer.render(this.scene, this.camera);
    }

    this.frameCount += 1;
  }

  public dispose(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.cleanupDrag?.();
    this.cleanupDrag = null;
    this.renderer?.dispose();
    this.renderer = null;
  }
}

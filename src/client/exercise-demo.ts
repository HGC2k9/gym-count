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
  highlightJoints: readonly JointName[];
  keyframes: readonly DemoKeyframe[];
  cues: Record<AppLanguage, LocalizedCues>;
}

export const SKELETON_BONES: readonly [JointName, JointName][] = [
  ['head', 'neck'],
  ['neck', 'spine'],
  ['neck', 'lShoulder'],
  ['neck', 'rShoulder'],
  ['lShoulder', 'lElbow'],
  ['rShoulder', 'rElbow'],
  ['lElbow', 'lWrist'],
  ['rElbow', 'rWrist'],
  ['spine', 'lHip'],
  ['spine', 'rHip'],
  ['lHip', 'rHip'],
  ['lHip', 'lKnee'],
  ['rHip', 'rKnee'],
  ['lKnee', 'lAnkle'],
  ['rKnee', 'rAnkle']
];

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
  const shift = liftY;
  return p({
    head: [0, 1.56 + shift, 0.03],
    neck: [0, 1.38 + shift, 0.01],
    spine: [0, 1.12 + shift, 0],
    lShoulder: [-0.21, 1.35 + shift, 0],
    rShoulder: [0.21, 1.35 + shift, 0],
    lElbow: [-elbowX, elbowY, elbowZ],
    rElbow: [elbowX, elbowY, elbowZ],
    lWrist: [-gripX, 2.02, 0],
    rWrist: [gripX, 2.02, 0],
    lHip: [-0.11, 0.86 + shift, 0],
    rHip: [0.11, 0.86 + shift, 0],
    lKnee: [-0.11, 0.45 + shift, -0.06],
    rKnee: [0.11, 0.45 + shift, -0.06],
    lAnkle: [-0.11, 0.08 + shift, -0.14],
    rAnkle: [0.11, 0.08 + shift, -0.14]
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
    centerY: 1.15,
    highlightJoints: ['neck', 'spine', 'lShoulder', 'rShoulder', 'lElbow', 'rElbow'],
    keyframes: [
      { t: 0, pose: pullPose(0.0, 0.38, 0.3, 1.72, 0.04) },
      { t: 0.38, pose: pullPose(0.47, 0.38, 0.42, 1.62, 0.08) },
      { t: 0.55, pose: pullPose(0.47, 0.38, 0.42, 1.62, 0.08) },
      { t: 1, pose: pullPose(0.0, 0.38, 0.3, 1.72, 0.04) }
    ],
    cues: {
      vi: {
        tempo: 'Kéo 1s • Giữ 0.5s • Hạ 2s',
        muscles: 'Cơ xô (Lats), Lưng trên, Tay trước',
        mistakes: ['Vung chân lấy đà (kipping) hoặc rụt cổ sát tai', 'Không hạ hết tay xuống vị trí treo chuẩn']
      },
      en: {
        tempo: 'Pull 1s • Pause 0.5s • Lower 2s',
        muscles: 'Latissimus Dorsi, Upper Back, Biceps',
        mistakes: ['Swinging legs for momentum or shrugging shoulders', 'Cutting bottom range short before full extension']
      }
    }
  },
  chinup: {
    id: 'chinup',
    prop: 'bar',
    hasDumbbells: false,
    cycleMs: 2800,
    centerY: 1.15,
    highlightJoints: ['lElbow', 'rElbow', 'lShoulder', 'rShoulder', 'spine'],
    keyframes: [
      { t: 0, pose: pullPose(0.0, 0.2, 0.21, 1.72, 0.08) },
      { t: 0.38, pose: pullPose(0.5, 0.2, 0.26, 1.56, 0.24) },
      { t: 0.55, pose: pullPose(0.5, 0.2, 0.26, 1.56, 0.24) },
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
        mistakes: ['Dropping rapidly without eccentric control', 'Rounding upper back instead of chest to bar']
      }
    }
  },
  dumbbell_row: {
    id: 'dumbbell_row',
    prop: 'bench',
    hasDumbbells: true,
    singleRightDumbbell: true,
    cycleMs: 2400,
    centerY: 0.78,
    highlightJoints: ['rShoulder', 'rElbow', 'spine'],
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
        t: 0.42,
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
        mistakes: ['Xoay vặn người quá mức để giật tạ lên', 'Kéo thẳng lên ngực thay vì kéo chéo về phía hông']
      },
      en: {
        tempo: 'Row to hip 1s • Lower 2s',
        muscles: 'Mid Back, Lats, Rhomboids',
        mistakes: ['Twisting torso aggressively to heave the dumbbell', 'Pulling straight up instead of sweeping toward the hip']
      }
    }
  },
  pushup: {
    id: 'pushup',
    prop: 'floor',
    hasDumbbells: false,
    cycleMs: 2200,
    centerY: 0.42,
    highlightJoints: ['lShoulder', 'rShoulder', 'lElbow', 'rElbow', 'spine'],
    keyframes: [
      { t: 0, pose: pronePose([0, 0.57, 0.66], [0, 0.51, 0.5], [0, 0.43, 0.22], 0.35, -0.12, 0.21, 0.5, 0.48, 0.24, 0.29, 0.48, 0.25, 0.06, 0.49, 0.23, -0.46, 0.1, -0.82) },
      { t: 0.48, pose: pronePose([0, 0.28, 0.72], [0, 0.24, 0.56], [0, 0.21, 0.26], 0.18, -0.1, 0.21, 0.23, 0.54, 0.35, 0.28, 0.36, 0.25, 0.06, 0.49, 0.14, -0.46, 0.1, -0.82) },
      { t: 1, pose: pronePose([0, 0.57, 0.66], [0, 0.51, 0.5], [0, 0.43, 0.22], 0.35, -0.12, 0.21, 0.5, 0.48, 0.24, 0.29, 0.48, 0.25, 0.06, 0.49, 0.23, -0.46, 0.1, -0.82) }
    ],
    cues: {
      vi: {
        tempo: 'Xuống 2s • Đẩy lên 1s',
        muscles: 'Ngực (Chest), Vai trước, Tay sau',
        mistakes: ['Võng lưng dưới hoặc nhổng hông quá cao', 'Bành khuỷu tay ngang 90° dễ chấn thương khớp vai']
      },
      en: {
        tempo: 'Lower 2s • Press up 1s',
        muscles: 'Pectorals, Anterior Delts, Triceps',
        mistakes: ['Letting hips sag or piking glutes upward', 'Flaring elbows out 90° instead of tucking 45°']
      }
    }
  },
  dumbbell_fly: {
    id: 'dumbbell_fly',
    prop: 'bench',
    hasDumbbells: true,
    cycleMs: 2600,
    centerY: 0.66,
    highlightJoints: ['lShoulder', 'rShoulder', 'lElbow', 'rElbow'],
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
        mistakes: ['Locking elbows straight instead of a soft 20° bend', 'Dropping dumbbells far below torso plane']
      }
    }
  },
  dumbbell_curl: {
    id: 'dumbbell_curl',
    prop: 'floor',
    hasDumbbells: true,
    cycleMs: 2200,
    centerY: 0.92,
    highlightJoints: ['lShoulder', 'rShoulder', 'lElbow', 'rElbow', 'lWrist', 'rWrist'],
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
        mistakes: ['Swinging lower back for momentum', 'Drifting elbows way forward past ribcage']
      }
    }
  },
  hammer_curl: {
    id: 'hammer_curl',
    prop: 'floor',
    hasDumbbells: true,
    cycleMs: 2200,
    centerY: 0.92,
    highlightJoints: ['lElbow', 'rElbow', 'lWrist', 'rWrist'],
    keyframes: [
      { t: 0, pose: p(symArm([0.22, 1.41, 0], [0.24, 1.13, 0.05], [0.24, 0.85, 0.1])) },
      { t: 0.45, pose: p(symArm([0.22, 1.41, 0], [0.22, 1.14, 0.08], [0.16, 1.37, 0.26])) },
      { t: 1, pose: p(symArm([0.22, 1.41, 0], [0.24, 1.13, 0.05], [0.24, 0.85, 0.1])) }
    ],
    cues: {
      vi: {
        tempo: 'Kéo lên 1s • Hạ chậm 2s',
        muscles: 'Cơ cánh tay quay (Brachioradialis), Tay trước',
        mistakes: ['Xoay cổ tay ngửa lên làm mất lực cẳng tay', 'Thả rơi tạ tự do ở nửa cuối biên độ']
      },
      en: {
        tempo: 'Curl 1s • Lower 2s',
        muscles: 'Brachialis, Brachioradialis, Biceps',
        mistakes: ['Supinating wrists mid-rep into standard curl', 'Dropping weight fast during eccentric phase']
      }
    }
  },
  wrist_curl: {
    id: 'wrist_curl',
    prop: 'bench',
    hasDumbbells: true,
    cycleMs: 1800,
    centerY: 0.68,
    highlightJoints: ['lWrist', 'rWrist', 'lElbow', 'rElbow'],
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
    highlightJoints: ['lWrist', 'rWrist', 'lElbow', 'rElbow', 'lShoulder', 'rShoulder'],
    keyframes: [
      { t: 0, pose: pullPose(0.0, 0.32, 0.27, 1.72, 0.02) },
      { t: 0.5, pose: pullPose(0.04, 0.32, 0.27, 1.73, 0.02) },
      { t: 1, pose: pullPose(0.0, 0.32, 0.27, 1.72, 0.02) }
    ],
    cues: {
      vi: {
        tempo: 'Giữ tĩnh • Thở đều sâu',
        muscles: 'Lực nắm cẳng tay, Vai & Giải nén cột sống',
        mistakes: ['Nín thở khi treo xà', 'Để thân người đung đưa mất kiểm soát']
      },
      en: {
        tempo: 'Isometric Hold • Steady Breathing',
        muscles: 'Grip, Forearms, Shoulders, Spine Decompression',
        mistakes: ['Holding breath under bar tension', 'Swinging body excessively side to side']
      }
    }
  },
  dip: {
    id: 'dip',
    prop: 'dip_bars',
    hasDumbbells: false,
    cycleMs: 2400,
    centerY: 0.98,
    highlightJoints: ['lElbow', 'rElbow', 'lShoulder', 'rShoulder'],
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
        mistakes: ['Stopping high above 90° elbow bend', 'Letting shoulders shrug up toward ears']
      }
    }
  },
  overhead_tricep: {
    id: 'overhead_tricep',
    prop: 'floor',
    hasDumbbells: true,
    cycleMs: 2300,
    centerY: 1.05,
    highlightJoints: ['lShoulder', 'rShoulder', 'lElbow', 'rElbow'],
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
        mistakes: ['Flaring elbows wide under fatigue', 'Hyperextending lower back instead of bracing ribs']
      }
    }
  },
  lateral_raise: {
    id: 'lateral_raise',
    prop: 'floor',
    hasDumbbells: true,
    cycleMs: 2300,
    centerY: 0.96,
    highlightJoints: ['lShoulder', 'rShoulder', 'lElbow', 'rElbow'],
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
    highlightJoints: ['lShoulder', 'rShoulder', 'lElbow', 'rElbow'],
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
        mistakes: ['Leaning backward at top of lift', 'Letting dumbbells drop down into thighs']
      }
    }
  },
  shoulder_press: {
    id: 'shoulder_press',
    prop: 'floor',
    hasDumbbells: true,
    cycleMs: 2300,
    centerY: 1.05,
    highlightJoints: ['lShoulder', 'rShoulder', 'lElbow', 'rElbow'],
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
    highlightJoints: ['lHip', 'rHip', 'lKnee', 'rKnee', 'lAnkle', 'rAnkle'],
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
        mistakes: ['Letting knees cave inward', 'Lifting heels off floor or rounding lower spine']
      }
    }
  },
  situp: {
    id: 'situp',
    prop: 'floor',
    hasDumbbells: false,
    cycleMs: 2300,
    centerY: 0.4,
    highlightJoints: ['spine', 'neck', 'lHip', 'rHip'],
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
        mistakes: ['Yanking neck forward with hands behind head', 'Yanking feet off the ground for momentum']
      }
    }
  },
  plank: {
    id: 'plank',
    prop: 'floor',
    hasDumbbells: false,
    cycleMs: 3200,
    centerY: 0.34,
    highlightJoints: ['spine', 'lShoulder', 'rShoulder', 'lHip', 'rHip'],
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

export interface ProjectedPoint {
  x: number;
  y: number;
  depth: number;
  persp: number;
}

export function project3DPoint(
  pt: Vec3,
  yawRad: number,
  pitchRad: number,
  centerX: number,
  centerY: number,
  scale: number,
  modelOffsetY = 0
): ProjectedPoint {
  const x0 = pt[0];
  const y0 = pt[1] - modelOffsetY;
  const z0 = pt[2];

  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  const x1 = x0 * cosY - z0 * sinY;
  const z1 = x0 * sinY + z0 * cosY;

  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);
  const y2 = y0 * cosP - z1 * sinP;
  const z2 = y0 * sinP + z1 * cosP;

  const fov = 3.8;
  const persp = fov / Math.max(0.8, fov + z2);
  return {
    x: centerX + x1 * persp * scale,
    y: centerY - y2 * persp * scale,
    depth: z2,
    persp
  };
}

export const VIEW_PRESETS: Record<DemoViewPreset, { yaw: number; pitch: number }> = {
  three_quarter: { yaw: 0.62, pitch: 0.22 },
  side: { yaw: 1.44, pitch: 0.14 },
  front: { yaw: 0.0, pitch: 0.14 }
};

export class ExerciseDemoPlayer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private config: ExerciseDemoConfig;
  private yaw = VIEW_PRESETS.three_quarter.yaw;
  private pitch = VIEW_PRESETS.three_quarter.pitch;
  private speed: 0.5 | 1 = 1;
  private paused = false;
  private phase = 0;
  private lastTs = 0;
  private rafId = 0;
  private frameCount = 0;
  private dragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private cleanupDrag: (() => void) | null = null;

  constructor(canvas: HTMLCanvasElement, exerciseId: string, fallbackGroup?: MuscleGroupId) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.config = getExerciseDemoConfig(exerciseId, fallbackGroup);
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
    this.drawCurrentFrame();
  }

  private bindDragRotation(): void {
    const onDown = (e: PointerEvent) => {
      this.dragging = true;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Optional
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.dragStartX;
      const dy = e.clientY - this.dragStartY;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      this.yaw += dx * 0.012;
      this.pitch = Math.max(-0.35, Math.min(0.85, this.pitch + dy * 0.008));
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
    const ctx = this.ctx;
    if (!ctx) return;

    const cssW = this.canvas.clientWidth || 320;
    const cssH = this.canvas.clientHeight || 260;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssW, cssH);

    // Subtle radial arena backdrop
    const bg = ctx.createRadialGradient(cssW * 0.5, cssH * 0.45, 16, cssW * 0.5, cssH * 0.5, cssW * 0.72);
    bg.addColorStop(0, '#1B2844');
    bg.addColorStop(1, '#080E1B');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cssW, cssH);

    const cx = cssW * 0.5;
    const cy = cssH * 0.53;
    const scale = Math.min(cssW, cssH) * 0.48;
    const pose = interpolatePose(this.config.keyframes, this.phase);

    const project = (pt: Vec3) => project3DPoint(pt, this.yaw, this.pitch, cx, cy, scale, this.config.centerY);

    // Draw ground perspective grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let g = -1.2; g <= 1.21; g += 0.4) {
      const a = project([g, 0, -1.0]);
      const b = project([g, 0, 1.0]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      const c = project([-1.2, 0, g * 0.83]);
      const d = project([1.2, 0, g * 0.83]);
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.stroke();
    }

    // Draw exercise props
    this.drawProp(ctx, project);

    // Project all joints
    const proj = {} as Record<JointName, ProjectedPoint>;
    for (const j of Object.keys(pose) as JointName[]) {
      proj[j] = project(pose[j]);
    }

    const highlightSet = new Set<JointName>(this.config.highlightJoints);

    // Depth-sort bones far-to-near
    const sortedBones = [...SKELETON_BONES].sort((a, b) => {
      const da = (proj[a[0]].depth + proj[a[1]].depth) * 0.5;
      const db = (proj[b[0]].depth + proj[b[1]].depth) * 0.5;
      return db - da;
    });

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const [jA, jB] of sortedBones) {
      const pA = proj[jA];
      const pB = proj[jB];
      const isHighlight = highlightSet.has(jA) && highlightSet.has(jB);
      const baseW = (jA === 'neck' || jA === 'spine' ? 12 : 9) * ((pA.persp + pB.persp) * 0.5);

      if (isHighlight) {
        ctx.strokeStyle = 'rgba(249, 115, 22, 0.36)';
        ctx.lineWidth = baseW * 1.95;
        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.stroke();
      }

      ctx.strokeStyle = isHighlight ? '#F97316' : '#CBD5E1';
      ctx.lineWidth = baseW;
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.stroke();
    }

    // Draw dumbbells at wrists
    if (this.config.hasDumbbells) {
      const drawBell = (wrist: ProjectedPoint) => {
        const rx = 11 * wrist.persp;
        ctx.fillStyle = '#38BDF8';
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(wrist.x - rx, wrist.y - 4.5, rx * 2, 9, 3);
        ctx.fill();
        ctx.stroke();
      };
      if (!this.config.singleRightDumbbell) drawBell(proj.lWrist);
      drawBell(proj.rWrist);
    }

    // Draw joints & head
    for (const j of Object.keys(proj) as JointName[]) {
      const pt = proj[j];
      const isHead = j === 'head';
      const r = (isHead ? 15 : highlightSet.has(j) ? 5.5 : 4.2) * pt.persp;
      ctx.fillStyle = isHead ? '#F8FAFC' : highlightSet.has(j) ? '#FDBA74' : '#E2E8F0';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, Math.max(2.5, r), 0, Math.PI * 2);
      ctx.fill();
      if (isHead) {
        ctx.strokeStyle = '#F97316';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    this.frameCount += 1;
    ctx.restore();
  }

  private drawProp(ctx: CanvasRenderingContext2D, project: (pt: Vec3) => ProjectedPoint): void {
    const drawSeg = (a: Vec3, b: Vec3, color: string, width: number) => {
      const p1 = project(a);
      const p2 = project(b);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    };

    if (this.config.prop === 'bar') {
      drawSeg([-0.7, 2.02, 0], [0.7, 2.02, 0], '#64748B', 5);
      drawSeg([-0.68, 0, 0], [-0.68, 2.02, 0], 'rgba(100,116,139,0.55)', 3.5);
      drawSeg([0.68, 0, 0], [0.68, 2.02, 0], 'rgba(100,116,139,0.55)', 3.5);
    } else if (this.config.prop === 'dip_bars') {
      drawSeg([-0.32, 0.96, -0.35], [-0.32, 0.96, 0.35], '#64748B', 5);
      drawSeg([0.32, 0.96, -0.35], [0.32, 0.96, 0.35], '#64748B', 5);
      drawSeg([-0.32, 0, -0.32], [-0.32, 0.96, -0.32], 'rgba(100,116,139,0.55)', 3.5);
      drawSeg([0.32, 0, -0.32], [0.32, 0.96, -0.32], 'rgba(100,116,139,0.55)', 3.5);
    } else if (this.config.prop === 'bench') {
      drawSeg([-0.17, 0.45, -0.62], [0.17, 0.45, -0.62], '#475569', 6);
      drawSeg([-0.17, 0.45, 0.44], [0.17, 0.45, 0.44], '#475569', 6);
      drawSeg([-0.17, 0.45, -0.62], [-0.17, 0.45, 0.44], '#64748B', 6);
      drawSeg([0.17, 0.45, -0.62], [0.17, 0.45, 0.44], '#64748B', 6);
      drawSeg([0, 0, -0.5], [0, 0.45, -0.5], '#475569', 4);
      drawSeg([0, 0, 0.35], [0, 0.45, 0.35], '#475569', 4);
    }
  }

  public dispose(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.cleanupDrag?.();
    this.cleanupDrag = null;
  }
}

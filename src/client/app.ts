import { App as CapApp } from '@capacitor/app';
import { BUILTIN_EXERCISES, getExercisesByGroup, MUSCLE_GROUPS, resolveExercise } from './exercises';
import { playRepFeedback, playTapHaptic, primeFeedbackAudio } from './feedback';
import { ICONS } from './icons';
import {
  cancelRestTimerNotification,
  initNativeNotifications,
  scheduleRestTimerNotification,
  syncDailyReminderNotification
} from './notifications';
import {
  checkAndApplyOtaUpdate,
  confirmOtaBoot,
  getAppVersion,
  loadOtaState
} from './ota-updater';
import {
  captureVideoFrameCompressed,
  deleteVaultPhotoFile,
  loadVaultPhotoSrc,
  pickLocalImageFile,
  restoreVaultPhotoFiles,
  saveCompressedVaultPhoto,
  saveVaultPhoto
} from './photo-vault';
import {
  AiCameraController,
  EXERCISE_POSE_CONFIGS,
  type RepTickResult
} from './pose-counter';
import {
  buildBackupJson,
  createWorkoutSet,
  evaluateNewSetPR,
  getCurrentPrSetIds,
  getExerciseAim,
  getExercisePR,
  getLast7DaysSeries,
  getMonthlyHeatmap,
  getTodaySets,
  getTodayTotalReps,
  getWorkoutStreak,
  hydrateFromPreferences,
  loadSyncSnapshot,
  parseBackupJson,
  saveAims,
  saveCustomExercises,
  savePhotos,
  saveSets,
  saveSettings,
  toLocalDateKey
} from './storage';
import type {
  AppSettings,
  ExerciseDefinition,
  MuscleGroupId,
  PosePresetId,
  ProgressPhotoEntry,
  TrackingType,
  WorkoutSet
} from './types';
import { GlobalWakeLock } from './wake-lock';

type AppTab = 'workout' | 'stats' | 'vault' | 'settings';
type WorkoutMode = 'manual' | 'camera';

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatTimeHHMM(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatClockMMSS(totalSec: number): string {
  const safe = Math.max(0, totalSec);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export class GymCountApp {
  private root: HTMLElement;
  private sets: WorkoutSet[];
  private customExercises: ExerciseDefinition[];
  private aims: Record<string, number>;
  private photos: ProgressPhotoEntry[];
  private settings: AppSettings;

  private activeTab: AppTab = 'workout';
  private workoutMode: WorkoutMode = 'manual';
  private activeGroup: MuscleGroupId = 'back';
  private activeExerciseId = 'pullup';
  private pendingReps = 0;

  // Manual isometric hold timer state (Plank / Dead Hang)
  private manualHoldRunning = false;
  private manualHoldInterval: ReturnType<typeof setInterval> | null = null;

  // RTMPose AI Camera state
  private cameraController: AiCameraController | null = null;
  private cameraActive = false;
  private cameraStatus: 'idle' | 'loading' | 'running' | 'error' = 'idle';
  private cameraMessage = 'Nhấn "Bật Camera AI" để nhận diện RTMPose tức thì 100% offline';
  private lastTick: RepTickResult | null = null;
  private prevAiReps = 0;

  // Rest Timer state
  private restEndsAtMs: number | null = null;
  private restInterval: ReturnType<typeof setInterval> | null = null;

  private popNumberAnim = false;
  private wakeLock = new GlobalWakeLock();

  // Pull-to-refresh state
  private ptrRefreshing = false;

  // Modals
  private customModalOpen = false;
  private customModalError = '';
  private aimModalOpen = false;

  // Private In-App Photo Vault Camera state
  private vaultCameraOpen = false;
  private vaultCameraFacing: 'user' | 'environment' = 'environment';
  private vaultStream: MediaStream | null = null;
  private vaultNoteDraft = '';
  private photoSrcCache = new Map<string, string>();
  private beforePhotoId = '';
  private afterPhotoId = '';
  private compareSplitPct = 50;
  private vaultActiveIndex = 0;
  private vaultBusy = false;

  private toastMessage = '';
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private otaBusy = false;

  private videoEl: HTMLVideoElement | null = null;
  private canvasEl: HTMLCanvasElement | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    const snap = loadSyncSnapshot();
    this.sets = snap.sets;
    this.customExercises = snap.customExercises;
    this.aims = snap.aims;
    this.photos = snap.photos;
    this.settings = snap.settings;

    const ex = this.getActiveExercise();
    this.activeGroup = ex.muscleGroup;
    this.syncDefaultComparePhotos();

    this.wakeLock.start();
    this.render();
    this.bindGlobalShortcuts();
    void confirmOtaBoot();
    void this.bootstrapNativeAsync();
  }

  private async bootstrapNativeAsync(): Promise<void> {
    const hydrated = await hydrateFromPreferences();
    this.sets = hydrated.sets;
    this.customExercises = hydrated.customExercises;
    this.aims = hydrated.aims;
    this.photos = hydrated.photos;
    this.settings = hydrated.settings;
    this.syncDefaultComparePhotos();
    this.render();

    await initNativeNotifications({
      onStartWorkout: () => {
        this.activeTab = 'workout';
        this.render();
      },
      onAddRest30s: () => {
        this.activeTab = 'workout';
        this.adjustRestTimer(30);
        this.render();
      }
    });

    try {
      await CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          this.syncRestTimerTick();
          this.render();
        }
      });
    } catch {
      // Non-native browser
    }

    if (this.settings.otaAutoCheck && this.settings.otaBaseUrl) {
      void checkAndApplyOtaUpdate(this.settings.otaBaseUrl, undefined, { autoApply: false }).then(
        (res) => {
          if (res.message.startsWith('Có bản mới') && res.remoteVersion) {
            this.showToast(`Có bản mới v${res.remoteVersion} — vào Cài đặt để cập nhật`);
          }
          if (this.activeTab === 'settings') this.render();
        }
      );
    }
  }

  private bindGlobalShortcuts(): void {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (this.customModalOpen || this.aimModalOpen || this.vaultCameraOpen) {
          this.stopVaultCamera();
          this.customModalOpen = false;
          this.aimModalOpen = false;
          this.render();
        }
      }
    });

    window.addEventListener('pagehide', () => {
      this.cameraController?.dispose();
      this.stopVaultCamera();
      this.wakeLock.dispose();
    });
  }

  private getAllExercises(): ExerciseDefinition[] {
    return [...BUILTIN_EXERCISES, ...this.customExercises];
  }

  private getActiveExercise(): ExerciseDefinition {
    return resolveExercise(this.activeExerciseId, this.customExercises);
  }

  private showToast(msg: string): void {
    this.toastMessage = msg;
    const toastEl = this.root.querySelector<HTMLElement>('#app-toast');
    if (toastEl) {
      toastEl.textContent = msg;
      toastEl.classList.remove('hidden');
    }
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastMessage = '';
      this.root.querySelector<HTMLElement>('#app-toast')?.classList.add('hidden');
    }, 3200);
  }

  private triggerConfettiCelebration(): void {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const layer = document.createElement('div');
    layer.className = 'confetti-layer';
    const colors = ['#F97316', '#22C55E', '#38BDF8', '#FACC15', '#F472B6'];
    for (let i = 0; i < 24; i += 1) {
      const p = document.createElement('span');
      p.className = 'confetti-piece';
      p.style.left = `${4 + Math.random() * 92}%`;
      p.style.background = colors[i % colors.length];
      p.style.animationDelay = `${Math.random() * 0.25}s`;
      layer.appendChild(p);
    }
    document.body.appendChild(layer);
    setTimeout(() => layer.remove(), 1900);
  }

  private adjustManualReps(delta: number): void {
    void primeFeedbackAudio();
    const next = Math.max(0, this.pendingReps + delta);
    if (next === this.pendingReps) return;
    this.pendingReps = next;
    this.popNumberAnim = true;
    if (delta > 0) {
      void playRepFeedback({
        sound: this.settings.soundEnabled,
        haptics: this.settings.hapticsEnabled,
        kind: 'rep'
      });
    } else {
      void playTapHaptic(this.settings.hapticsEnabled);
    }
    this.updateWorkoutCountersOnly();
  }

  private toggleManualHold(): void {
    if (this.manualHoldRunning) {
      this.stopManualHold();
      this.render();
      return;
    }
    void primeFeedbackAudio();
    this.manualHoldRunning = true;
    this.manualHoldInterval = setInterval(() => {
      this.pendingReps += 1;
      this.updateWorkoutCountersOnly();
    }, 1000);
    this.render();
  }

  private stopManualHold(): void {
    this.manualHoldRunning = false;
    if (this.manualHoldInterval) {
      clearInterval(this.manualHoldInterval);
      this.manualHoldInterval = null;
    }
  }

  private saveCurrentSet(): void {
    if (this.pendingReps <= 0) return;
    this.stopManualHold();

    const ex = this.getActiveExercise();
    const source: WorkoutSet['source'] = this.workoutMode === 'camera' ? 'ai' : 'manual';
    const newSet = createWorkoutSet(ex.id, this.pendingReps, source, Date.now());
    const prCheck = evaluateNewSetPR(this.sets, newSet);

    this.sets = [newSet, ...this.sets];
    this.pendingReps = 0;
    this.prevAiReps = 0;
    this.cameraController?.resetReps();

    void saveSets(this.sets);
    void playRepFeedback({
      sound: this.settings.soundEnabled,
      haptics: this.settings.hapticsEnabled,
      kind: prCheck.newSetPR || prCheck.newDailyPR ? 'pr' : 'save'
    });

    if (this.settings.autoStartRestTimer) {
      this.startRestTimer(this.settings.restPresetSec);
    }

    const unit = ex.trackingType === 'hold' ? 's' : ' reps';
    if (prCheck.newSetPR) {
      this.triggerConfettiCelebration();
      this.showToast(`Kỷ lục mới! ${newSet.reps}${unit} ${ex.name}`);
    } else if (prCheck.newDailyPR) {
      this.triggerConfettiCelebration();
      this.showToast(`Phá kỷ lục ngày ${ex.name}!`);
    } else {
      this.showToast(`Đã lưu ${newSet.reps}${unit} ${ex.name}`);
    }

    this.render();
  }

  private deleteSet(setId: string): void {
    const removed = this.sets.find((s) => s.id === setId);
    if (!removed) return;
    this.sets = this.sets.filter((s) => s.id !== setId);
    void saveSets(this.sets);
    void playTapHaptic(this.settings.hapticsEnabled);
    this.showToast(`Đã xóa hiệp ${removed.reps}`);
    this.render();
  }

  private repeatSet(setId: string): void {
    const target = this.sets.find((s) => s.id === setId);
    if (!target) return;
    const ex = resolveExercise(target.exerciseId, this.customExercises);
    const copy = createWorkoutSet(target.exerciseId, target.reps, 'repeat', Date.now());
    this.sets = [copy, ...this.sets];
    void saveSets(this.sets);
    void playRepFeedback({
      sound: this.settings.soundEnabled,
      haptics: this.settings.hapticsEnabled,
      kind: 'save'
    });
    if (this.settings.autoStartRestTimer) {
      this.startRestTimer(this.settings.restPresetSec);
    }
    this.showToast(`Lặp lại ${copy.reps} ${ex.name}`);
    this.render();
  }

  private async triggerPullToRefresh(): Promise<void> {
    if (this.ptrRefreshing) return;
    this.ptrRefreshing = true;
    this.updatePtrDom(58, true);

    try {
      const hydrated = await hydrateFromPreferences();
      this.sets = hydrated.sets;
      this.customExercises = hydrated.customExercises;
      this.aims = hydrated.aims;
      this.photos = hydrated.photos;
      this.settings = hydrated.settings;
      this.syncDefaultComparePhotos();

      if (this.settings.otaAutoCheck && this.settings.otaBaseUrl) {
        const res = await checkAndApplyOtaUpdate(this.settings.otaBaseUrl, undefined, {
          autoApply: false
        });
        if (res.message.startsWith('Có bản mới') && res.remoteVersion) {
          this.showToast(`Có bản mới v${res.remoteVersion} — vào Cài đặt để cập nhật`);
        } else {
          this.showToast('Đã làm mới dữ liệu & PR');
        }
      } else {
        this.showToast('Đã làm mới dữ liệu & PR');
      }
    } finally {
      this.ptrRefreshing = false;
      this.render();
    }
  }

  private updatePtrDom(heightPx: number, spinning: boolean): void {
    const ptr = this.root.querySelector<HTMLElement>('#ptr-indicator');
    const spinner = this.root.querySelector<HTMLElement>('#ptr-spinner');
    const label = this.root.querySelector<HTMLElement>('#ptr-label');
    if (!ptr || !spinner || !label) return;
    ptr.style.height = `${heightPx}px`;
    ptr.classList.toggle('ptr-indicator--dragging', !spinning && heightPx > 0);
    spinner.classList.toggle('ptr-spinner--spinning', spinning);
    if (!spinning) {
      spinner.style.transform = `rotate(${Math.round(heightPx * 4)}deg)`;
      label.textContent = heightPx >= 58 ? 'Thả để làm mới...' : 'Kéo xuống để làm mới';
    } else {
      label.textContent = 'Đang đồng bộ...';
    }
  }

  private getRestRemainingSec(): number {
    if (!this.restEndsAtMs) return 0;
    return Math.max(0, Math.ceil((this.restEndsAtMs - Date.now()) / 1000));
  }

  private startRestTimer(seconds: number): void {
    const safeSec = Math.max(5, seconds);
    this.restEndsAtMs = Date.now() + safeSec * 1000;
    const ex = this.getActiveExercise();
    void scheduleRestTimerNotification(safeSec, ex.name);

    if (this.restInterval) clearInterval(this.restInterval);
    this.restInterval = setInterval(() => this.syncRestTimerTick(), 250);
    this.updateRestTimerDom();
  }

  private stopRestTimer(): void {
    this.restEndsAtMs = null;
    if (this.restInterval) {
      clearInterval(this.restInterval);
      this.restInterval = null;
    }
    void cancelRestTimerNotification();
    this.updateRestTimerDom();
  }

  private adjustRestTimer(deltaSec: number): void {
    const base = this.restEndsAtMs ? this.getRestRemainingSec() : 0;
    const nextRemaining = base + deltaSec;
    if (nextRemaining <= 0) {
      this.stopRestTimer();
      return;
    }
    this.startRestTimer(nextRemaining);
  }

  private syncRestTimerTick(): void {
    if (!this.restEndsAtMs) return;
    const remaining = this.getRestRemainingSec();
    if (remaining <= 0) {
      this.restEndsAtMs = null;
      if (this.restInterval) {
        clearInterval(this.restInterval);
        this.restInterval = null;
      }
      void playRepFeedback({
        sound: this.settings.soundEnabled,
        haptics: this.settings.hapticsEnabled,
        kind: 'save'
      });
      this.showToast('Hết giờ nghỉ! Vào hiệp tiếp');
    }
    this.updateRestTimerDom();
  }

  private async startCamera(): Promise<void> {
    const ex = this.getActiveExercise();
    if (ex.posePreset === 'manual') {
      this.showToast('Bài tập này dùng đếm thủ công');
      return;
    }
    if (!this.videoEl || !this.canvasEl) return;

    void primeFeedbackAudio();
    const preset = ex.posePreset;
    if (!this.cameraController) {
      this.cameraController = new AiCameraController(preset);
    } else {
      this.cameraController.setExercise(preset);
    }

    this.cameraActive = true;
    this.cameraStatus = 'loading';
    this.prevAiReps = 0;
    this.pendingReps = 0;
    this.cameraController.resetReps();
    this.updateCameraHud();

    await this.cameraController.start(this.videoEl, this.canvasEl, {
      onStatus: (status, message) => {
        this.cameraStatus = status === 'error' ? 'error' : status;
        if (status === 'error') {
          this.cameraActive = false;
        }
        this.cameraMessage = message ?? '';
        this.updateCameraHud();
      },
      onTick: (tick) => {
        this.lastTick = tick;
        if (tick.trackingType === 'hold') {
          if (tick.holdSeconds !== this.pendingReps) {
            this.pendingReps = tick.holdSeconds;
            if (tick.holdSeconds > 0 && tick.holdSeconds % 10 === 0) {
              void playRepFeedback({
                sound: this.settings.soundEnabled,
                haptics: this.settings.hapticsEnabled,
                kind: 'rep'
              });
            }
          }
        } else if (tick.reps > this.prevAiReps) {
          const added = tick.reps - this.prevAiReps;
          this.prevAiReps = tick.reps;
          this.pendingReps += added;
          void playRepFeedback({
            sound: this.settings.soundEnabled,
            haptics: this.settings.hapticsEnabled,
            kind: 'rep'
          });
        }
        this.updateCameraHud();
        this.updateWorkoutCountersOnly();
      }
    });
  }

  private stopCamera(): void {
    this.cameraActive = false;
    this.cameraStatus = 'idle';
    this.cameraController?.stop(this.videoEl, this.canvasEl);
    this.updateCameraHud();
  }

  private switchMuscleGroup(groupId: MuscleGroupId): void {
    this.activeGroup = groupId;
    const list = getExercisesByGroup(groupId, this.customExercises);
    if (list.length > 0 && !list.some((e) => e.id === this.activeExerciseId)) {
      this.switchExercise(list[0].id);
      return;
    }
    void playTapHaptic(this.settings.hapticsEnabled);
    this.render();
  }

  private switchExercise(id: string): void {
    this.stopManualHold();
    this.activeExerciseId = id;
    const ex = this.getActiveExercise();
    this.activeGroup = ex.muscleGroup;

    if (ex.posePreset === 'manual' && this.workoutMode === 'camera') {
      this.stopCamera();
      this.workoutMode = 'manual';
    } else if (this.cameraController && ex.posePreset !== 'manual') {
      this.cameraController.setExercise(ex.posePreset);
      this.prevAiReps = 0;
    }
    this.pendingReps = 0;
    void playTapHaptic(this.settings.hapticsEnabled);
    this.render();
  }

  private switchMode(mode: WorkoutMode): void {
    if (this.workoutMode === mode) return;
    if (mode === 'camera' && this.getActiveExercise().posePreset === 'manual') {
      this.showToast('Bài tập tùy chỉnh này chỉ hỗ trợ đếm thủ công');
      return;
    }
    this.stopManualHold();
    if (mode === 'manual' && this.cameraActive) {
      this.stopCamera();
    }
    this.workoutMode = mode;
    this.render();
  }

  private updateWorkoutCountersOnly(): void {
    const manualVal = this.root.querySelector<HTMLElement>('#manual-rep-value');
    if (manualVal) {
      const ex = this.getActiveExercise();
      manualVal.textContent =
        ex.trackingType === 'hold' ? formatClockMMSS(this.pendingReps) : String(this.pendingReps);
      if (this.popNumberAnim) {
        manualVal.classList.remove('counter-number--pop');
        void manualVal.offsetWidth;
        manualVal.classList.add('counter-number--pop');
        this.popNumberAnim = false;
      }
    }

    const saveBtns = this.root.querySelectorAll<HTMLButtonElement>('[data-action="save-set"]');
    saveBtns.forEach((btn) => {
      btn.disabled = this.pendingReps <= 0;
    });
  }

  private updateCameraHud(): void {
    const placeholder = this.root.querySelector<HTMLElement>('#camera-placeholder');
    const placeholderMsg = this.root.querySelector<HTMLElement>('#camera-placeholder-msg');
    const toggleBtn = this.root.querySelector<HTMLButtonElement>('#btn-toggle-camera');
    const repVal = this.root.querySelector<HTMLElement>('#hud-rep-val');
    const statusBadge = this.root.querySelector<HTMLElement>('#hud-status-badge');
    const romFill = this.root.querySelector<HTMLElement>('#hud-rom-fill');
    const romPct = this.root.querySelector<HTMLElement>('#hud-rom-pct');
    const angleText = this.root.querySelector<HTMLElement>('#hud-angle-text');

    if (placeholder) {
      placeholder.classList.toggle('hidden', this.cameraStatus === 'running');
    }
    if (placeholderMsg) {
      placeholderMsg.textContent = this.cameraMessage;
    }
    if (toggleBtn) {
      toggleBtn.textContent = this.cameraActive ? 'Tạm dừng AI' : 'Bật Camera AI';
    }
    const ex = this.getActiveExercise();
    if (repVal) {
      repVal.textContent =
        ex.trackingType === 'hold' ? formatClockMMSS(this.pendingReps) : String(this.pendingReps);
    }
    if (statusBadge) {
      const tick = this.lastTick;
      statusBadge.textContent = tick?.formWarning ?? tick?.statusText ?? 'RTMPose AI Offline';
      statusBadge.classList.toggle('hud-badge--invalid', tick?.formQuality === 'invalid');
      statusBadge.classList.toggle('hud-badge--good', tick?.formQuality === 'good');
    }
    const rom = Math.round((this.lastTick?.romProgress ?? 0) * 100);
    if (romFill) {
      romFill.style.width = `${rom}%`;
      romFill.classList.toggle('rom-fill--invalid', this.lastTick?.formQuality === 'invalid');
    }
    if (romPct) romPct.textContent = `${rom}%`;
    if (angleText) {
      angleText.textContent =
        this.lastTick?.angleDeg !== null && this.lastTick?.angleDeg !== undefined
          ? `Góc khớp: ${this.lastTick.angleDeg}°`
          : 'Góc khớp: --°';
    }
  }

  private updateRestTimerDom(): void {
    const remaining = this.getRestRemainingSec();
    const liveRow = this.root.querySelector<HTMLElement>('#rest-live-row');
    const clockEl = this.root.querySelector<HTMLElement>('#rest-clock-val');
    if (liveRow) liveRow.classList.toggle('hidden', remaining <= 0);
    if (clockEl) clockEl.textContent = formatClockMMSS(remaining);
  }

  private syncDefaultComparePhotos(): void {
    if (this.photos.length >= 2) {
      const sortedAsc = [...this.photos].sort((a, b) => a.timestamp - b.timestamp);
      if (!this.photos.some((p) => p.id === this.beforePhotoId)) {
        this.beforePhotoId = sortedAsc[0].id;
      }
      if (!this.photos.some((p) => p.id === this.afterPhotoId)) {
        this.afterPhotoId = sortedAsc[sortedAsc.length - 1].id;
      }
    } else {
      this.beforePhotoId = '';
      this.afterPhotoId = '';
    }
  }

  private async hydrateVisibleVaultImages(): Promise<void> {
    if (this.activeTab !== 'vault' || this.photos.length === 0) return;
    let updated = false;
    for (const p of this.photos) {
      if (this.photoSrcCache.has(p.id)) continue;
      const src = await loadVaultPhotoSrc(p);
      if (src) {
        this.photoSrcCache.set(p.id, src);
        updated = true;
      }
    }
    if (updated && this.activeTab === 'vault') {
      this.root.querySelectorAll<HTMLImageElement>('[data-photo-id]').forEach((img) => {
        const id = img.dataset.photoId;
        if (id && this.photoSrcCache.has(id)) {
          img.src = this.photoSrcCache.get(id)!;
        }
      });
    }
  }

  private async openVaultCamera(): Promise<void> {
    this.vaultNoteDraft = this.root.querySelector<HTMLInputElement>('#vault-note-input')?.value ?? '';
    if (!navigator.mediaDevices?.getUserMedia) {
      this.showToast('Trình duyệt không hỗ trợ camera trực tiếp');
      return;
    }
    this.vaultCameraOpen = true;
    this.render();
    await this.startVaultCameraStream();
  }

  private async startVaultCameraStream(): Promise<void> {
    this.stopVaultStreamOnly();
    const acquireStream = async () => {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: this.vaultCameraFacing,
            width: { ideal: 1080 },
            height: { ideal: 1440 }
          },
          audio: false
        });
      } catch {
        return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
    };

    try {
      let stream: MediaStream;
      try {
        stream = await acquireStream();
      } catch {
        // Retry once briefly in case previous WebRTC/AVFoundation track is still releasing
        await new Promise((r) => setTimeout(r, 220));
        if (!this.vaultCameraOpen) return;
        stream = await acquireStream();
      }

      if (!this.vaultCameraOpen) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }

      this.vaultStream = stream;
      const vid = this.root.querySelector<HTMLVideoElement>('#vault-live-video');
      if (vid && this.vaultStream) {
        vid.srcObject = this.vaultStream;
        vid.setAttribute('playsinline', 'true');
        vid.muted = true;
        await vid.play();
      }
    } catch {
      this.stopVaultCamera();
      this.showToast('Không thể mở camera — kiểm tra quyền Camera');
      this.render();
    }
  }

  private stopVaultStreamOnly(): void {
    const vid = this.root.querySelector<HTMLVideoElement>('#vault-live-video');
    if (vid) {
      vid.pause();
      vid.srcObject = null;
    }
    if (this.vaultStream) {
      for (const track of this.vaultStream.getTracks()) track.stop();
      this.vaultStream = null;
    }
  }

  private stopVaultCamera(): void {
    this.stopVaultStreamOnly();
    this.vaultCameraOpen = false;
  }

  private async captureVaultCameraPhoto(): Promise<void> {
    const vid = this.root.querySelector<HTMLVideoElement>('#vault-live-video');
    if (!vid || this.vaultBusy) return;
    this.vaultBusy = true;
    try {
      const compressed = captureVideoFrameCompressed(vid, this.vaultCameraFacing === 'user');
      const entry = await saveCompressedVaultPhoto({
        compressed,
        note: this.vaultNoteDraft,
        totalRepsThatDay: getTodayTotalReps(this.sets)
      });
      this.photos = [entry, ...this.photos];
      this.vaultActiveIndex = 0;
      if (entry.inlineDataUrl) this.photoSrcCache.set(entry.id, entry.inlineDataUrl);
      this.syncDefaultComparePhotos();
      await savePhotos(this.photos);
      this.vaultNoteDraft = '';
      this.stopVaultCamera();
      void playRepFeedback({
        sound: this.settings.soundEnabled,
        haptics: this.settings.hapticsEnabled,
        kind: 'save'
      });
      this.showToast('Đã lưu ảnh riêng tư trong app');
    } catch (err) {
      this.showToast(err instanceof Error ? err.message : 'Không thể chụp ảnh');
    } finally {
      this.vaultBusy = false;
      this.render();
    }
  }

  private async handleImportVaultFile(): Promise<void> {
    if (this.vaultBusy) return;
    this.vaultNoteDraft = this.root.querySelector<HTMLInputElement>('#vault-note-input')?.value ?? '';
    const src = await pickLocalImageFile();
    if (!src) return;
    this.vaultBusy = true;
    this.render();
    try {
      const entry = await saveVaultPhoto({
        sourceSrc: src,
        note: this.vaultNoteDraft,
        totalRepsThatDay: getTodayTotalReps(this.sets)
      });
      this.photos = [entry, ...this.photos];
      this.vaultActiveIndex = 0;
      if (entry.inlineDataUrl) this.photoSrcCache.set(entry.id, entry.inlineDataUrl);
      this.syncDefaultComparePhotos();
      await savePhotos(this.photos);
      this.vaultNoteDraft = '';
      this.showToast('Đã lưu ảnh nội bộ trong app');
    } catch (err) {
      this.showToast(err instanceof Error ? err.message : 'Không thể lưu ảnh');
    } finally {
      this.vaultBusy = false;
      this.render();
    }
  }

  private async handleDeletePhoto(photoId: string): Promise<void> {
    const target = this.photos.find((p) => p.id === photoId);
    if (!target) return;
    this.photos = this.photos.filter((p) => p.id !== photoId);
    this.photoSrcCache.delete(photoId);
    this.syncDefaultComparePhotos();
    await deleteVaultPhotoFile(target);
    await savePhotos(this.photos);
    this.showToast('Đã xóa ảnh check-in');
    this.render();
  }

  private exportBackupFile(): void {
    const json = buildBackupJson({
      sets: this.sets,
      customExercises: this.customExercises,
      aims: this.aims,
      photos: this.photos,
      settings: this.settings
    });
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gym-count-backup-${toLocalDateKey()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.showToast('Đã xuất file backup .json');
  }

  private importBackupFile(file: File): void {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const raw = typeof reader.result === 'string' ? reader.result : '';
        const imported = parseBackupJson(raw);
        this.sets = imported.sets;
        this.customExercises = imported.customExercises;
        this.aims = imported.aims;
        this.photos = imported.photos;
        this.settings = imported.settings;
        this.syncDefaultComparePhotos();

        await Promise.all([
          saveSets(this.sets),
          saveCustomExercises(this.customExercises),
          saveAims(this.aims),
          savePhotos(this.photos),
          saveSettings(this.settings),
          restoreVaultPhotoFiles(this.photos)
        ]);
        this.showToast(`Đã khôi phục ${this.sets.length} hiệp & ${this.photos.length} ảnh`);
        this.render();
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Lỗi đọc file backup');
      }
    };
    reader.readAsText(file);
  }

  private renderHeader(): string {
    const todayTotal = getTodayTotalReps(this.sets);
    const streak = getWorkoutStreak(this.sets);
    const activeEx = this.getActiveExercise();
    const pr = getExercisePR(this.sets, activeEx.id);

    return `
      <header class="app-header">
        <div class="brand-wrap">
          <div class="brand-mark">
            <img src="./icon-192.png" alt="Logo GYM Count" width="36" height="36" />
          </div>
          <div class="brand-text">
            <h1 class="brand-title">GYM Count</h1>
            <p class="brand-sub">RTMPose Offline &bull; v${esc(getAppVersion())}</p>
          </div>
        </div>
        <div class="header-pills">
          <span class="stat-pill stat-pill--streak tabular" aria-label="Chuỗi ngày tập">${ICONS.flame} ${streak}d</span>
          <span class="stat-pill tabular" aria-label="Tổng hôm nay">${todayTotal}</span>
          <span class="stat-pill stat-pill--accent tabular" aria-label="Kỷ lục">PR ${pr}</span>
        </div>
      </header>
      <div class="ptr-indicator" id="ptr-indicator" aria-hidden="true">
        <span class="ptr-spinner" id="ptr-spinner"></span>
        <span id="ptr-label">Kéo xuống để làm mới</span>
      </div>
    `;
  }

  private renderWorkoutTab(): string {
    const groupExercises = getExercisesByGroup(this.activeGroup, this.customExercises);
    const activeEx = this.getActiveExercise();
    const todayTotalEx = getTodayTotalReps(this.sets, Date.now(), activeEx.id);
    const aim = getExerciseAim(activeEx.id, this.aims, this.customExercises);
    const aimPct = Math.min(100, Math.round((todayTotalEx / Math.max(1, aim)) * 100));
    const ringRadius = 20;
    const ringCirc = 2 * Math.PI * ringRadius;
    const ringOffset = ringCirc * (1 - aimPct / 100);
    const prEx = getExercisePR(this.sets, activeEx.id);
    const currentPrIds = getCurrentPrSetIds(this.sets);
    const todaySets = getTodaySets(this.sets);
    const poseCfg =
      activeEx.posePreset !== 'manual' ? EXERCISE_POSE_CONFIGS[activeEx.posePreset] : null;
    const remaining = this.getRestRemainingSec();
    const isHold = activeEx.trackingType === 'hold';
    const unitLabel = isHold ? 'giây' : 'reps';

    return `
      <div class="tab-enter">
        <!-- 6 Muscle Groups + Filtered Exercises -->
        <section class="strip-stack" aria-label="Nhóm cơ và bài tập">
          <div class="exercise-strip" role="tablist" aria-label="6 nhóm cơ chính">
            ${MUSCLE_GROUPS.map(
      (g) => `
              <button
                type="button"
                role="tab"
                aria-selected="${g.id === this.activeGroup}"
                class="group-pill ${g.id === this.activeGroup ? 'group-pill--active' : ''}"
                data-group-id="${g.id}"
              >
                ${esc(g.shortName)}
              </button>
            `
    ).join('')}
          </div>

          <div class="exercise-strip" role="tablist" aria-label="Bài tập theo nhóm cơ">
            ${groupExercises
        .map(
          (ex) => `
                <button
                  type="button"
                  role="tab"
                  aria-selected="${ex.id === activeEx.id}"
                  class="chip ${ex.id === activeEx.id ? 'chip--active' : ''}"
                  data-exercise-id="${esc(ex.id)}"
                >
                  ${esc(ex.name)}
                </button>
              `
        )
        .join('')}
            <button type="button" class="chip chip--add" id="btn-open-custom-modal">
              ${ICONS.plus}
              <span>Thêm bài</span>
            </button>
          </div>
        </section>

        <!-- Daily Aim Fitness Ring -->
        <div class="aim-bar">
          <div class="aim-left">
            <svg class="ring-svg" viewBox="0 0 50 50" aria-hidden="true">
              <circle class="ring-track" cx="25" cy="25" r="${ringRadius}" />
              <circle
                class="ring-fill ${aimPct >= 100 ? 'ring-fill--done' : ''}"
                cx="25"
                cy="25"
                r="${ringRadius}"
                stroke-dasharray="${ringCirc.toFixed(1)}"
                stroke-dashoffset="${ringOffset.toFixed(1)}"
              />
            </svg>
            <div class="aim-info">
              <div style="font-weight:800;font-size:0.92rem" class="tabular">
                Aim: ${todayTotalEx} / ${aim} ${unitLabel} (${aimPct}%)
              </div>
              <div class="muted-text tabular">
                ${aimPct >= 100 ? 'Hoàn thành mục tiêu hôm nay!' : `Còn ${Math.max(0, aim - todayTotalEx)} ${unitLabel} để đạt Aim`}
              </div>
            </div>
          </div>
          <button type="button" class="aim-edit-btn" id="btn-open-aim-modal">
            ${ICONS.target}
            <span>Đặt Aim</span>
          </button>
        </div>

        <!-- Mode Segmented Control -->
        <div class="segmented" role="tablist" aria-label="Chế độ đếm">
          <button
            type="button"
            role="tab"
            aria-selected="${this.workoutMode === 'manual'}"
            class="segmented-btn ${this.workoutMode === 'manual' ? 'segmented-btn--active' : ''}"
            data-mode="manual"
          >
            ${ICONS.hand}
            <span>Đếm Thủ Công</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected="${this.workoutMode === 'camera'}"
            class="segmented-btn ${this.workoutMode === 'camera' ? 'segmented-btn--active' : ''}"
            data-mode="camera"
          >
            ${ICONS.camera}
            <span>AI Camera</span>
          </button>
        </div>

        <!-- Manual Panel -->
        <section class="card ${this.workoutMode === 'manual' ? '' : 'hidden'}" aria-label="Bộ đếm thủ công">
          <div class="counter-display">
            <div class="counter-exercise-label">${esc(activeEx.name)} &bull; ${esc(activeEx.subtitle)}</div>
            <div id="manual-rep-value" class="counter-number tabular" aria-live="polite">
              ${isHold ? formatClockMMSS(this.pendingReps) : this.pendingReps}
            </div>
            <div class="counter-sub tabular">Kỷ lục cá nhân (PR): <strong id="manual-pr-val">${prEx}${isHold ? 's' : ''}</strong>/hiệp</div>
          </div>

          ${isHold
        ? `<div class="manual-grid">
                  <button type="button" class="btn-rep btn-rep--minus" data-delta="-5">-5s</button>
                  <button type="button" class="btn-rep btn-rep--plus" data-delta="10">+10s</button>
                  <button type="button" class="btn-rep btn-rep--plus" data-delta="30">+30s</button>
                  <button type="button" class="btn-rep btn-rep--plus" id="btn-toggle-manual-hold">
                    ${this.manualHoldRunning ? 'Dừng' : 'Chạy'}
                  </button>
                </div>`
        : `<div class="manual-grid">
                  <button type="button" class="btn-rep btn-rep--minus" data-delta="-1" aria-label="Giảm 1 rep">-1</button>
                  <button type="button" class="btn-rep btn-rep--plus" data-delta="1" aria-label="Cộng 1 rep">+1</button>
                  <button type="button" class="btn-rep btn-rep--plus" data-delta="5" aria-label="Cộng 5 rep">+5</button>
                  <button type="button" class="btn-rep btn-rep--plus" data-delta="10" aria-label="Cộng 10 rep">+10</button>
                </div>`
      }

          <button
            type="button"
            class="btn-primary-cta"
            data-action="save-set"
            ${this.pendingReps <= 0 ? 'disabled' : ''}
          >
            ${ICONS.check}
            <span>Lưu hiệp tập (Save Set)</span>
          </button>
        </section>

        <!-- RTMPose Instant AI Camera Panel (Zero Delay) -->
        <section class="card ${this.workoutMode === 'camera' ? '' : 'hidden'}" aria-label="AI Camera RTMPose đếm reps">
          <div class="section-header">
            <h2 class="section-title">${esc(activeEx.name)} &mdash; RTMPose AI</h2>
            <span class="muted-text">Quét tức thì 0s</span>
          </div>

          <div class="camera-stage" id="camera-stage-host">
            <div class="camera-hud-top">
              <div class="hud-badge" id="hud-status-badge">${esc(this.lastTick?.statusText ?? 'RTMPose AI Offline')}</div>
              <div class="hud-rep-box">
                <div class="hud-rep-val tabular" id="hud-rep-val">${isHold ? formatClockMMSS(this.pendingReps) : this.pendingReps}</div>
                <div class="hud-rep-lbl">${isHold ? 'GIÂY' : 'REPS'}</div>
              </div>
            </div>
            <div class="camera-hud-bottom">
              <div class="rom-row">
                <span id="hud-angle-text" class="tabular">Góc khớp: --°</span>
                <span id="hud-rom-pct" class="tabular">0%</span>
              </div>
              <div class="rom-track"><div class="rom-fill" id="hud-rom-fill"></div></div>
              <div class="muted-text">${esc(poseCfg?.hint ?? 'Giữ toàn thân trong khung hình')}</div>
            </div>
            <div class="camera-placeholder ${this.cameraStatus === 'running' ? 'hidden' : ''}" id="camera-placeholder">
              ${ICONS.camera}
              <p id="camera-placeholder-msg" class="muted-text">${esc(this.cameraMessage)}</p>
            </div>
          </div>

          <div class="camera-actions-row">
            <button type="button" class="btn-secondary" id="btn-toggle-camera">
              ${this.cameraActive ? 'Tạm dừng AI' : 'Bật Camera AI'}
            </button>
            <button type="button" class="btn-secondary" id="btn-reset-ai">Đặt lại 0</button>
          </div>

          <button
            type="button"
            class="btn-primary-cta"
            data-action="save-set"
            ${this.pendingReps <= 0 ? 'disabled' : ''}
          >
            ${ICONS.check}
            <span>Lưu hiệp tập (Save Set)</span>
          </button>
        </section>

        <!-- Rest Timer -->
        <section class="card" aria-label="Đồng hồ nghỉ giữa hiệp">
          <div class="section-header">
            <h2 class="section-title">${ICONS.timer} Nghỉ giữa hiệp (Rest Timer)</h2>
            <span class="muted-text">Tự chạy khi lưu hiệp</span>
          </div>

          <div class="rest-presets">
            ${([60, 90, 120] as const)
        .map(
          (sec) => `
              <button
                type="button"
                class="rest-pill tabular ${this.settings.restPresetSec === sec ? 'rest-pill--active' : ''}"
                data-rest-start="${sec}"
              >
                ${sec}s
              </button>
            `
        )
        .join('')}
          </div>

          <div id="rest-live-row" class="rest-live-row ${remaining <= 0 ? 'hidden' : ''}">
            <div>
              <div class="muted-text">Đang đếm ngược nền</div>
              <div id="rest-clock-val" class="rest-clock tabular">${formatClockMMSS(remaining)}</div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button type="button" class="btn-secondary" data-rest-adjust="30">+30s</button>
              <button type="button" class="btn-secondary" id="btn-rest-next" style="background:var(--color-accent);color:var(--color-on-accent)">Vào hiệp tiếp</button>
            </div>
          </div>
        </section>

        <!-- Today's Sets with iOS Swipe Actions -->
        <section class="card" aria-label="Các hiệp tập hôm nay">
          <div class="section-header">
            <h2 class="section-title">Hiệp tập hôm nay (${todaySets.length})</h2>
            <span class="muted-text">Vuốt phải: Lặp lại &bull; Vuốt trái: Xóa</span>
          </div>

          ${todaySets.length === 0
        ? '<p class="muted-text" style="margin:4px 0">Chưa có hiệp tập nào hôm nay. Hãy hoàn thành hiệp đầu tiên!</p>'
        : `<div class="sets-list">
                  ${todaySets
          .map((s) => {
            const ex = resolveExercise(s.exerciseId, this.customExercises);
            const srcLabel =
              s.source === 'ai' ? 'RTMPose' : s.source === 'repeat' ? 'Lặp lại' : 'Thủ công';
            const isPr = currentPrIds.has(s.id);
            const u = ex.trackingType === 'hold' ? 's' : ' reps';
            return `
                        <div class="swipe-row" data-set-id="${esc(s.id)}">
                          <div class="swipe-bg" aria-hidden="true">
                            <div class="swipe-action-bg swipe-action-bg--repeat">${ICONS.repeat} Lặp lại</div>
                            <div class="swipe-action-bg swipe-action-bg--delete">${ICONS.trash} Xóa</div>
                          </div>
                          <div class="swipe-front">
                            <div class="set-meta">
                              <span class="set-title">${esc(ex.name)}</span>
                              <span class="set-time tabular">
                                ${formatTimeHHMM(s.timestamp)} &bull; ${srcLabel}
                                ${isPr ? '<span class="pr-badge">Kỷ lục PR</span>' : ''}
                              </span>
                            </div>
                            <div class="set-right">
                              <span class="set-reps-badge tabular">${s.reps}${u}</span>
                              <button type="button" class="icon-action-btn" data-repeat-id="${esc(s.id)}" aria-label="Lặp lại hiệp ${esc(ex.name)}">${ICONS.repeat}</button>
                              <button type="button" class="icon-action-btn icon-action-btn--danger" data-delete-id="${esc(s.id)}" aria-label="Xóa hiệp ${esc(ex.name)}">${ICONS.trash}</button>
                            </div>
                          </div>
                        </div>
                      `;
          })
          .join('')}
                </div>`
      }
        </section>
      </div>
    `;
  }

  private renderStatsTab(): string {
    const todayTotal = getTodayTotalReps(this.sets);
    const streak = getWorkoutStreak(this.sets);
    const activeEx = this.getActiveExercise();
    const activePr = getExercisePR(this.sets, activeEx.id);
    const series = getLast7DaysSeries(this.sets);
    const heatmap = getMonthlyHeatmap(this.sets);
    const maxVal = Math.max(10, ...series.map((p) => p.totalReps));
    const hasAnyData = series.some((p) => p.totalReps > 0);
    const allExercises = this.getAllExercises();
    const todayKey = toLocalDateKey();

    const svgW = 320;
    const svgH = 156;
    const barW = 26;
    const gap = 16;
    const startX = 18;
    const baseLineY = 126;
    const maxBarH = 92;

    return `
      <div class="tab-enter">
        <div class="kpi-grid">
          <div class="kpi-card">
            <span class="kpi-val tabular" style="color:var(--color-primary)">${todayTotal}</span>
            <span class="kpi-lbl">Hôm nay</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-val tabular" style="color:#FDBA74">${streak} ngày</span>
            <span class="kpi-lbl">Chuỗi liên tiếp</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-val tabular" style="color:#4ADE80">${activePr}</span>
            <span class="kpi-lbl">PR ${esc(activeEx.name)}</span>
          </div>
        </div>

        <section class="card" aria-label="Biểu đồ tiến độ 7 ngày">
          <div class="section-header">
            <h2 class="section-title">Tiến độ 7 ngày gần nhất</h2>
            <span class="muted-text tabular">Tổng ${series.reduce((s, p) => s + p.totalReps, 0)}</span>
          </div>

          ${!hasAnyData
        ? '<p class="muted-text">Chưa có dữ liệu tập luyện trong 7 ngày qua.</p>'
        : `<div class="chart-wrap">
                  <svg viewBox="0 0 ${svgW} ${svgH}" width="100%" role="img" aria-label="Biểu đồ cột tổng số reps 7 ngày qua">
                    ${series
          .map((pt, idx) => {
            const x = startX + idx * (barW + gap);
            const barH = pt.totalReps > 0 ? Math.max(8, Math.round((pt.totalReps / maxVal) * maxBarH)) : 4;
            const y = baseLineY - barH;
            const isToday = idx === series.length - 1;
            const fill = pt.totalReps === 0 ? '#334155' : isToday ? '#22C55E' : '#F97316';
            return `
                          <g>
                            <text x="${x + barW / 2}" y="${y - 6}" text-anchor="middle" fill="#F8FAFC" font-size="11" font-weight="700">${pt.totalReps || ''}</text>
                            <rect x="${x}" y="${y}" width="${barW}" height="${barH}" rx="6" fill="${fill}" />
                            <text x="${x + barW / 2}" y="146" text-anchor="middle" fill="${isToday ? '#4ADE80' : '#CBD5E1'}" font-size="10.5" font-weight="${isToday ? '800' : '600'}">${esc(pt.label)}</text>
                          </g>
                        `;
          })
          .join('')}
                  </svg>
                </div>`
      }
        </section>

        <section class="card" aria-label="Lịch nhiệt cường độ tháng này">
          <div class="section-header">
            <h2 class="section-title">${ICONS.flame} Lịch nhiệt tháng này</h2>
            <span class="muted-text">Ít &rarr; Nhiều</span>
          </div>
          <div class="heatmap-grid">
            ${heatmap
        .map(
          (cell) => `
              <div
                class="heat-cell heat-lvl-${cell.level}"
                title="${esc(cell.dateKey)}: ${cell.totalReps}"
                aria-label="Ngày ${cell.dayOfMonth}: ${cell.totalReps} reps"
                style="${cell.dateKey === todayKey ? 'border:2px solid #F8FAFC;' : ''}"
              >
                <span class="tabular">${cell.dayOfMonth}</span>
              </div>
            `
        )
        .join('')}
          </div>
        </section>

        <section class="card" aria-label="Bảng kỷ lục cá nhân">
          <div class="section-header">
            <h2 class="section-title">${ICONS.trophy} Kỷ lục cá nhân &amp; Aim</h2>
          </div>
          <div class="pr-list">
            ${allExercises
        .map((ex) => {
          const pr = getExercisePR(this.sets, ex.id);
          const todayEx = getTodayTotalReps(this.sets, Date.now(), ex.id);
          const aim = getExerciseAim(ex.id, this.aims, this.customExercises);
          const u = ex.trackingType === 'hold' ? 's' : '';
          return `
                  <div class="pr-row">
                    <div>
                      <div style="font-weight:700">${esc(ex.name)}</div>
                      <div class="muted-text tabular">Hôm nay: ${todayEx}/${aim}${u}</div>
                    </div>
                    <span class="set-reps-badge tabular">PR ${pr}${u}</span>
                  </div>
                `;
        })
        .join('')}
          </div>
        </section>

        <section class="card" aria-label="Sao lưu và khôi phục dữ liệu">
          <h2 class="section-title">Sao lưu dữ liệu Offline (.json)</h2>
          <p class="muted-text" style="margin:0">Xuất toàn bộ lịch sử tập, Aim và Kho ảnh để không mất dữ liệu khi cài lại app.</p>
          <div class="camera-actions-row">
            <button type="button" class="btn-secondary" id="btn-export-backup">
              ${ICONS.download}
              <span>Xuất .json</span>
            </button>
            <button type="button" class="btn-secondary" id="btn-import-backup">
              ${ICONS.upload}
              <span>Nhập .json</span>
            </button>
            <input type="file" accept=".json,application/json" id="input-import-backup" class="hidden" />
          </div>
        </section>
      </div>
    `;
  }

  private renderVaultTab(): string {
    const beforePhoto = this.photos.find((p) => p.id === this.beforePhotoId);
    const afterPhoto = this.photos.find((p) => p.id === this.afterPhotoId);
    const beforeSrc = beforePhoto ? this.photoSrcCache.get(beforePhoto.id) ?? '' : '';
    const afterSrc = afterPhoto ? this.photoSrcCache.get(afterPhoto.id) ?? '' : '';

    return `
      <div class="tab-enter">
        <section class="card" aria-label="Check-in ảnh tiến độ riêng tư">
          <div class="section-header">
            <h2 class="section-title">${ICONS.vault} Kho Ảnh Riêng Tư (Chỉ lưu trong App)</h2>
            <span class="muted-text tabular">${this.photos.length} ảnh</span>
          </div>

          <p class="muted-text" style="margin:0">
            Ảnh chụp được nén và lưu nội bộ riêng tư (<code>Directory.Data</code>), tuyệt đối không lưu vào Album Ảnh của iPhone.
          </p>

          <label style="display:flex;flex-direction:column;gap:4px">
            <span class="setting-desc">Ghi chú buổi tập hôm nay</span>
            <input type="text" maxlength="60" class="input-field" id="vault-note-input" value="${esc(this.vaultNoteDraft)}" placeholder="Ví dụ: Pump lưng, nét vai..." />
          </label>

          <div class="camera-actions-row">
            <button type="button" class="btn-primary-cta" id="btn-vault-camera" ${this.vaultBusy ? 'disabled' : ''}>
              ${ICONS.camera}
              <span>Chụp trực tiếp</span>
            </button>
            <button type="button" class="btn-secondary" id="btn-vault-import" ${this.vaultBusy ? 'disabled' : ''}>
              ${ICONS.upload}
              <span>Nhập tệp ảnh</span>
            </button>
          </div>
        </section>

        ${this.photos.length >= 2 && beforePhoto && afterPhoto
        ? `<section class="card" aria-label="So sánh Trước và Sau">
                <div class="section-header">
                  <h2 class="section-title">${ICONS.sliders} So sánh Trước &ndash; Sau</h2>
                  <span class="muted-text tabular">${this.compareSplitPct}%</span>
                </div>

                <div class="camera-actions-row">
                  <label style="display:flex;flex-direction:column;gap:4px;min-width:0">
                    <span class="setting-desc">Ngày Trước</span>
                    <select class="input-field" id="select-before-photo">
                      ${this.photos
          .map(
            (p) =>
              `<option value="${esc(p.id)}" ${p.id === beforePhoto.id ? 'selected' : ''}>${esc(p.dateKey)}</option>`
          )
          .join('')}
                    </select>
                  </label>
                  <label style="display:flex;flex-direction:column;gap:4px;min-width:0">
                    <span class="setting-desc">Ngày Sau</span>
                    <select class="input-field" id="select-after-photo">
                      ${this.photos
          .map(
            (p) =>
              `<option value="${esc(p.id)}" ${p.id === afterPhoto.id ? 'selected' : ''}>${esc(p.dateKey)}</option>`
          )
          .join('')}
                    </select>
                  </label>
                </div>

                <div class="ba-viewport" id="ba-viewport" style="--split:${this.compareSplitPct}%">
                  <img class="ba-img" data-photo-id="${esc(beforePhoto.id)}" src="${esc(beforeSrc)}" alt="Ảnh Trước ${esc(beforePhoto.dateKey)}" />
                  <div class="ba-after-wrap" id="ba-after-wrap">
                    <img class="ba-img" data-photo-id="${esc(afterPhoto.id)}" src="${esc(afterSrc)}" alt="Ảnh Sau ${esc(afterPhoto.dateKey)}" />
                  </div>
                  <div class="ba-divider" id="ba-divider"><div class="ba-handle">${ICONS.sliders}</div></div>
                  <span class="ba-label ba-label--before">Trước: ${esc(beforePhoto.dateKey)}</span>
                  <span class="ba-label ba-label--after">Sau: ${esc(afterPhoto.dateKey)}</span>
                </div>

                <label style="display:flex;flex-direction:column;gap:4px">
                  <span class="setting-desc">Thanh trượt so sánh</span>
                  <input type="range" min="0" max="100" value="${this.compareSplitPct}" id="ba-range-slider" aria-label="Thanh trượt so sánh Trước Sau" />
                </label>
              </section>`
        : ''
      }

        <section class="card" aria-label="Kho ảnh tiến độ vuốt chuyển thẻ">
          <div class="section-header">
            <h2 class="section-title">Thẻ ảnh tiến độ (Vuốt chuyển)</h2>
            <span class="muted-text">${this.photos.length > 1 ? 'Vuốt trái/phải để xem' : ''}</span>
          </div>
          ${(() => {
        if (this.photos.length === 0) {
          return '<p class="muted-text" style="margin:0">Chưa có ảnh check-in nào. Chụp trực tiếp ngay trong app để lưu riêng tư!</p>';
        }
        const total = this.photos.length;
        const activeIdx = Math.max(0, Math.min(this.vaultActiveIndex, total - 1));
        this.vaultActiveIndex = activeIdx;
        const stackSlices = [0, 1, 2]
          .map((offset) => ({ offset, idx: activeIdx + offset, photo: this.photos[activeIdx + offset] }))
          .filter((item): item is { offset: number; idx: number; photo: ProgressPhotoEntry } => Boolean(item.photo));

        return `
              <div class="vault-deck-wrap">
                <div class="vault-deck" id="vault-card-deck">
                  ${stackSlices
            .reverse()
            .map(({ offset, photo }) => {
              const cached = this.photoSrcCache.get(photo.id) ?? '';
              return `
                        <article class="vault-card vault-card--pos-${offset}" data-vault-pos="${offset}" data-vault-id="${esc(photo.id)}">
                          <img class="vault-card-img" data-photo-id="${esc(photo.id)}" src="${esc(cached)}" alt="Ảnh tiến độ ${esc(photo.dateKey)}" />
                          <button type="button" class="vault-card-delete" data-delete-photo="${esc(photo.id)}" aria-label="Xóa ảnh ${esc(photo.dateKey)}">
                            ${ICONS.trash}
                          </button>
                          <div class="vault-card-overlay">
                            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                              <strong class="tabular" style="font-size:0.9rem">${esc(photo.dateKey)}</strong>
                              <span class="set-reps-badge tabular">${photo.totalRepsThatDay} reps</span>
                            </div>
                            ${photo.note ? `<div class="muted-text" style="font-size:0.8rem">${esc(photo.note)}</div>` : ''}
                          </div>
                        </article>
                      `;
            })
            .join('')}
                </div>
                <div class="vault-deck-nav">
                  <button type="button" class="btn-secondary" id="btn-vault-prev" data-vault-nav="prev" ${activeIdx <= 0 ? 'disabled' : ''} aria-label="Ảnh trước">
                    ${ICONS.chevronLeft}
                    <span>Trước</span>
                  </button>
                  <span class="vault-deck-counter tabular" id="vault-deck-counter">${activeIdx + 1} / ${total}</span>
                  <button type="button" class="btn-secondary" id="btn-vault-next" data-vault-nav="next" ${activeIdx >= total - 1 ? 'disabled' : ''} aria-label="Ảnh tiếp theo">
                    <span>Tiếp</span>
                    ${ICONS.chevronRight}
                  </button>
                </div>
              </div>
            `;
      })()}
        </section>
      </div>
    `;
  }

  private renderSettingsTab(): string {
    const ota = loadOtaState();
    const version = ota.activeVersion || getAppVersion();
    const timeVal = `${String(this.settings.dailyReminderHour).padStart(2, '0')}:${String(this.settings.dailyReminderMinute).padStart(2, '0')}`;

    return `
      <div class="tab-enter">
        <section class="card" aria-label="Cài đặt phản hồi và màn hình">
          <h2 class="section-title">Âm thanh, Haptic &amp; Màn hình</h2>

          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-title">Âm thanh hoàn thành rep</span>
              <span class="setting-desc">Phát pop_ding.wav khi đủ biên độ chuẩn</span>
            </div>
            <button type="button" role="switch" aria-checked="${this.settings.soundEnabled}" aria-label="Bật tắt âm thanh" class="switch" data-toggle="soundEnabled">
              <span class="switch-knob"></span>
            </button>
          </div>

          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-title">Rung Haptic Feedback</span>
              <span class="setting-desc">Rung đồng bộ khi đếm rep, đạt PR và kéo làm mới</span>
            </div>
            <button type="button" role="switch" aria-checked="${this.settings.hapticsEnabled}" aria-label="Bật tắt rung haptic" class="switch" data-toggle="hapticsEnabled">
              <span class="switch-knob"></span>
            </button>
          </div>

          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-title">Tự bật Rest Timer sau khi lưu hiệp</span>
              <span class="setting-desc">Chạy đếm ngược nền kèm thông báo iOS</span>
            </div>
            <button type="button" role="switch" aria-checked="${this.settings.autoStartRestTimer}" aria-label="Tự động bật đồng hồ nghỉ" class="switch" data-toggle="autoStartRestTimer">
              <span class="switch-knob"></span>
            </button>
          </div>

          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-title">Giữ màn hình luôn sáng toàn cục</span>
              <span class="setting-desc">Đang bật (Always-On Wake Lock khi mở app)</span>
            </div>
            <span class="pr-badge">Active</span>
          </div>
        </section>

        <section class="card" aria-label="Thông báo lịch tập iOS">
          <h2 class="section-title">${ICONS.bell} Nhắc lịch tập hàng ngày (Native iOS)</h2>

          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-title">Bật nhắc nhở hàng ngày</span>
              <span class="setting-desc">Kèm nút hành động nhanh "Bắt đầu tập"</span>
            </div>
            <button type="button" role="switch" aria-checked="${this.settings.dailyReminderEnabled}" aria-label="Bật tắt nhắc lịch tập" class="switch" data-toggle="dailyReminderEnabled">
              <span class="switch-knob"></span>
            </button>
          </div>

          <label class="setting-field">
            <span class="setting-desc">Giờ nhắc tập</span>
            <input type="time" class="input-field" id="input-reminder-time" value="${timeVal}" />
          </label>
        </section>

        <section class="card" aria-label="Cập nhật OTA và Phiên bản">
          <div class="section-header">
            <h2 class="section-title">Phiên bản &amp; OTA Update</h2>
            <span class="stat-pill tabular">v${esc(version)}</span>
          </div>

          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-title">Tự động kiểm tra OTA khi mở app</span>
              <span class="setting-desc">Timeout 4 giây, tự rollback nếu lỗi sau 3 giây</span>
            </div>
            <button type="button" role="switch" aria-checked="${this.settings.otaAutoCheck}" aria-label="Tự kiểm tra OTA" class="switch" data-toggle="otaAutoCheck">
              <span class="switch-knob"></span>
            </button>
          </div>

          <label class="setting-field">
            <span class="setting-desc">URL GitHub Pages OTA</span>
            <input type="url" class="input-field" id="input-ota-url" value="${esc(this.settings.otaBaseUrl)}" placeholder="https://username.github.io/repo/" />
          </label>

          <div class="muted-text" id="ota-status-line">Trạng thái: ${esc(ota.lastStatus)}</div>

          <button type="button" class="btn-secondary" id="btn-check-ota" ${this.otaBusy ? 'disabled' : ''}>
            ${ICONS.refresh}
            <span>${this.otaBusy ? 'Đang kiểm tra...' : 'Kiểm tra cập nhật OTA'}</span>
          </button>
        </section>
      </div>
    `;
  }

  private renderModals(): string {
    if (this.vaultCameraOpen) {
      return `
        <div class="modal-backdrop" id="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="vault-cam-title">
          <div class="modal-sheet">
            <div class="section-header">
              <h2 class="section-title" id="vault-cam-title">${ICONS.camera} Chụp riêng tư (Lưu nội bộ)</h2>
              <button type="button" class="icon-action-btn" id="btn-close-modals" aria-label="Đóng camera">${ICONS.close}</button>
            </div>

            <div class="camera-stage" style="max-height:380px">
              <video
                id="vault-live-video"
                class="camera-video ${this.vaultCameraFacing === 'environment' ? 'camera-video--rear' : ''}"
                playsinline
                autoplay
                muted
              ></video>
            </div>

            <div class="vault-shutter-bar">
              <button type="button" class="btn-secondary" id="btn-vault-flip-cam">
                ${ICONS.flip}
                <span>Đổi cam</span>
              </button>
              <button type="button" class="btn-shutter" id="btn-vault-shutter" aria-label="Chụp ảnh lưu riêng tư">
                ${ICONS.camera}
              </button>
              <button type="button" class="btn-secondary" id="btn-close-modals-alt">Hủy</button>
            </div>
          </div>
        </div>
      `;
    }

    if (this.customModalOpen) {
      return `
        <div class="modal-backdrop" id="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="custom-modal-title">
          <form class="modal-sheet" id="custom-exercise-form">
            <div class="section-header">
              <h2 class="section-title" id="custom-modal-title">Thêm bài tập tùy chỉnh</h2>
              <button type="button" class="icon-action-btn" id="btn-close-modals" aria-label="Đóng hộp thoại">${ICONS.close}</button>
            </div>

            <label class="setting-field">
              <span class="setting-title">Tên bài tập *</span>
              <input type="text" class="input-field" id="custom-name-input" placeholder="Ví dụ: Bulgarian Split Squat..." maxlength="40" />
            </label>

            <label class="setting-field">
              <span class="setting-title">Nhóm cơ</span>
              <select class="input-field" id="custom-group-select">
                ${MUSCLE_GROUPS.map(
        (g) => `<option value="${g.id}" ${g.id === this.activeGroup ? 'selected' : ''}>${esc(g.name)}</option>`
      ).join('')}
              </select>
            </label>

            <label class="setting-field">
              <span class="setting-title">Kiểu đếm</span>
              <select class="input-field" id="custom-tracking-select">
                <option value="reps">Đếm số lần (Reps)</option>
                <option value="hold">Giữ tĩnh theo giây (Hold)</option>
              </select>
            </label>

            <label class="setting-field">
              <span class="setting-title">RTMPose AI nhận diện</span>
              <select class="input-field" id="custom-preset-select">
                <option value="manual">Manual only</option>
                <option value="pullup">Pull-up / Chin-up (Back)</option>
                <option value="pushup">Push-up (Chest)</option>
                <option value="dip">Dip (Triceps)</option>
                <option value="curl">Bicep / Hammer Curl (Biceps)</option>
                <option value="lateral_raise">Lateral Raise (Shoulders)</option>
                <option value="squat">Squat (Legs)</option>
                <option value="plank">Plank (Hold seconds)</option>
              </select>
            </label>

            ${this.customModalError ? `<div class="error-text" role="alert">${esc(this.customModalError)}</div>` : ''}

            <button type="submit" class="btn-primary-cta">
              ${ICONS.plus}
              <span>Tạo bài tập</span>
            </button>
          </form>
        </div>
      `;
    }

    if (this.aimModalOpen) {
      const ex = this.getActiveExercise();
      const currentAim = getExerciseAim(ex.id, this.aims, this.customExercises);
      return `
        <div class="modal-backdrop" id="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="aim-modal-title">
          <form class="modal-sheet" id="aim-form">
            <div class="section-header">
              <h2 class="section-title" id="aim-modal-title">Mục tiêu ngày (Aim): ${esc(ex.name)}</h2>
              <button type="button" class="icon-action-btn" id="btn-close-modals" aria-label="Đóng hộp thoại">${ICONS.close}</button>
            </div>

            <div class="rest-presets">
              ${[20, 40, 60, 100, 150]
          .map(
            (v) =>
              `<button type="button" class="rest-pill tabular" data-aim-preset="${v}">${v}${ex.trackingType === 'hold' ? 's' : ''}</button>`
          )
          .join('')}
            </div>

            <label style="display:flex;flex-direction:column;gap:6px">
              <span class="setting-title">Số lượng mục tiêu (${ex.trackingType === 'hold' ? 'giây' : 'reps'})</span>
              <input type="number" min="5" max="1000" class="input-field" id="aim-value-input" value="${currentAim}" />
            </label>

            <button type="submit" class="btn-primary-cta">
              ${ICONS.check}
              <span>Lưu mục tiêu Aim</span>
            </button>
          </form>
        </div>
      `;
    }

    return '';
  }

  private ensureVideoNodesAttached(): void {
    const host = this.root.querySelector<HTMLElement>('#camera-stage-host');
    if (!host) return;
    if (!this.videoEl) {
      this.videoEl = document.createElement('video');
      this.videoEl.className = 'camera-video';
      this.videoEl.setAttribute('playsinline', 'true');
      this.videoEl.setAttribute('autoplay', 'true');
      this.videoEl.muted = true;
    }
    if (!this.canvasEl) {
      this.canvasEl = document.createElement('canvas');
      this.canvasEl.className = 'camera-canvas';
    }
    if (this.videoEl.parentElement !== host) {
      host.prepend(this.canvasEl);
      host.prepend(this.videoEl);
    }
  }

  private bindPullToRefresh(): void {
    const shell = this.root.querySelector<HTMLElement>('.app-shell');
    if (!shell) return;

    let startY = 0;
    let startX = 0;
    let active = false;
    let hapticFired = false;
    let pullDist = 0;

    shell.addEventListener(
      'touchstart',
      (e) => {
        if (this.ptrRefreshing || this.customModalOpen || this.aimModalOpen || this.vaultCameraOpen) return;
        if (window.scrollY > 2) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest('.exercise-strip, .ba-viewport, .swipe-front, .vault-deck')) return;
        if (e.touches.length !== 1) return;
        startY = e.touches[0].clientY;
        startX = e.touches[0].clientX;
        pullDist = 0;
        hapticFired = false;
        active = true;
      },
      { passive: true }
    );

    shell.addEventListener(
      'touchmove',
      (e) => {
        if (!active || e.touches.length !== 1) return;
        const dy = e.touches[0].clientY - startY;
        const dx = Math.abs(e.touches[0].clientX - startX);
        if (dy <= 0 || dx > dy) {
          if (pullDist > 0) this.updatePtrDom(0, false);
          active = false;
          return;
        }
        if (window.scrollY > 2) {
          active = false;
          this.updatePtrDom(0, false);
          return;
        }
        pullDist = Math.min(92, dy * 0.45);
        this.updatePtrDom(pullDist, false);
        if (pullDist >= 58 && !hapticFired) {
          hapticFired = true;
          void playTapHaptic(this.settings.hapticsEnabled);
        }
      },
      { passive: true }
    );

    const endPull = () => {
      if (!active) return;
      active = false;
      if (pullDist >= 58) {
        void this.triggerPullToRefresh();
      } else {
        this.updatePtrDom(0, false);
      }
      pullDist = 0;
    };

    shell.addEventListener('touchend', endPull, { passive: true });
    shell.addEventListener('touchcancel', endPull, { passive: true });
  }

  private bindSwipeRows(): void {
    const rows = this.root.querySelectorAll<HTMLElement>('.swipe-row');
    rows.forEach((row) => {
      const setId = row.dataset.setId;
      const front = row.querySelector<HTMLElement>('.swipe-front');
      if (!setId || !front) return;

      let startX = 0;
      let startY = 0;
      let dx = 0;
      let dragging = false;
      let lockedVertical = false;

      front.addEventListener('pointerdown', (e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        if (e.clientX < 20) return;
        startX = e.clientX;
        startY = e.clientY;
        dx = 0;
        dragging = true;
        lockedVertical = false;
        front.classList.add('swipe-front--dragging');
        front.setPointerCapture(e.pointerId);
      });

      front.addEventListener('pointermove', (e) => {
        if (!dragging || lockedVertical) return;
        const moveX = e.clientX - startX;
        const moveY = e.clientY - startY;
        if (Math.abs(moveY) > 12 && Math.abs(moveY) > Math.abs(moveX)) {
          lockedVertical = true;
          front.style.transform = '';
          return;
        }
        if (Math.abs(moveX) > 10) {
          dx = Math.max(-145, Math.min(145, moveX));
          front.style.transform = `translateX(${dx}px)`;
        }
      });

      const finishSwipe = () => {
        if (!dragging) return;
        dragging = false;
        front.classList.remove('swipe-front--dragging');
        if (dx <= -95) {
          this.deleteSet(setId);
          return;
        }
        if (dx >= 95) {
          this.repeatSet(setId);
          return;
        }
        front.style.transform = '';
      };

      front.addEventListener('pointerup', finishSwipe);
      front.addEventListener('pointercancel', finishSwipe);
    });
  }

  private bindBeforeAfterSlider(): void {
    const viewport = this.root.querySelector<HTMLElement>('#ba-viewport');
    const range = this.root.querySelector<HTMLInputElement>('#ba-range-slider');
    if (!viewport || !range) return;

    const applySplit = (pct: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(pct)));
      this.compareSplitPct = clamped;
      viewport.style.setProperty('--split', `${clamped}%`);
      range.value = String(clamped);
    };

    range.addEventListener('input', () => {
      applySplit(Number.parseInt(range.value, 10));
    });

    let dragging = false;
    const updateFromPointer = (clientX: number) => {
      const rect = viewport.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((clientX - rect.left) / rect.width) * 100;
      applySplit(pct);
    };

    viewport.addEventListener('pointerdown', (e) => {
      dragging = true;
      viewport.setPointerCapture(e.pointerId);
      updateFromPointer(e.clientX);
    });
    viewport.addEventListener('pointermove', (e) => {
      if (dragging) updateFromPointer(e.clientX);
    });
    viewport.addEventListener('pointerup', () => {
      dragging = false;
    });
    viewport.addEventListener('pointercancel', () => {
      dragging = false;
    });
  }

  private navigateVaultDeck(delta: number): void {
    const next = Math.max(0, Math.min(this.photos.length - 1, this.vaultActiveIndex + delta));
    if (next === this.vaultActiveIndex) return;
    this.vaultActiveIndex = next;
    void playTapHaptic(this.settings.hapticsEnabled);
    this.render();
  }

  private bindVaultDeckSwipe(): void {
    const deck = this.root.querySelector<HTMLElement>('#vault-card-deck');
    const activeCard = deck?.querySelector<HTMLElement>('.vault-card--pos-0');
    if (!deck || !activeCard || this.photos.length <= 1) return;

    let startX = 0;
    let startY = 0;
    let dx = 0;
    let dragging = false;
    let lockedVertical = false;
    let swipeDone = false;

    activeCard.addEventListener('pointerdown', (e) => {
      if (swipeDone) return;
      if ((e.target as HTMLElement).closest('button')) return;
      if (e.clientX < 18) return;
      startX = e.clientX;
      startY = e.clientY;
      dx = 0;
      dragging = true;
      lockedVertical = false;
      activeCard.classList.add('vault-card--dragging');
      activeCard.setPointerCapture(e.pointerId);
    });

    activeCard.addEventListener('pointermove', (e) => {
      if (!dragging || lockedVertical || swipeDone) return;
      const moveX = e.clientX - startX;
      const moveY = e.clientY - startY;
      if (Math.abs(moveY) > 12 && Math.abs(moveY) > Math.abs(moveX)) {
        lockedVertical = true;
        activeCard.style.transform = '';
        return;
      }
      if (Math.abs(moveX) > 6) {
        const atStart = this.vaultActiveIndex === 0 && moveX > 0;
        const atEnd = this.vaultActiveIndex >= this.photos.length - 1 && moveX < 0;
        dx = atStart || atEnd ? moveX * 0.28 : Math.max(-220, Math.min(220, moveX));
        activeCard.style.transform = `translate3d(${dx}px, 0, 0) rotate(${(dx * 0.035).toFixed(2)}deg)`;
      }
    });

    const finishDrag = () => {
      if (!dragging || swipeDone) return;
      dragging = false;
      activeCard.classList.remove('vault-card--dragging');
      if (dx <= -52 && this.vaultActiveIndex < this.photos.length - 1) {
        swipeDone = true;
        activeCard.style.transform = 'translate3d(-115%, 0, 0) rotate(-8deg)';
        activeCard.style.opacity = '0';
        setTimeout(() => this.navigateVaultDeck(1), 160);
        return;
      }
      if (dx >= 52 && this.vaultActiveIndex > 0) {
        swipeDone = true;
        activeCard.style.transform = 'translate3d(115%, 0, 0) rotate(8deg)';
        activeCard.style.opacity = '0';
        setTimeout(() => this.navigateVaultDeck(-1), 160);
        return;
      }
      activeCard.style.transform = '';
      activeCard.style.opacity = '';
    };

    activeCard.addEventListener('pointerup', finishDrag);
    activeCard.addEventListener('pointercancel', finishDrag);
  }

  private bindEvents(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.tab as AppTab;
        if (nextTab !== 'workout' && this.cameraActive) this.stopCamera();
        if (nextTab !== 'vault' && this.vaultCameraOpen) this.stopVaultCamera();
        this.activeTab = nextTab;
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-group-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const gid = btn.dataset.groupId as MuscleGroupId | undefined;
        if (gid) this.switchMuscleGroup(gid);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-exercise-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.exerciseId) this.switchExercise(btn.dataset.exerciseId);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => this.switchMode(btn.dataset.mode as WorkoutMode));
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-delta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const delta = Number.parseInt(btn.dataset.delta ?? '0', 10);
        this.adjustManualReps(delta);
      });
    });

    this.root.querySelector('#btn-toggle-manual-hold')?.addEventListener('click', () => {
      this.toggleManualHold();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-action="save-set"]').forEach((btn) => {
      btn.addEventListener('click', () => this.saveCurrentSet());
    });

    this.root.querySelector('#btn-toggle-camera')?.addEventListener('click', () => {
      if (this.cameraActive) this.stopCamera();
      else void this.startCamera();
    });

    this.root.querySelector('#btn-reset-ai')?.addEventListener('click', () => {
      this.pendingReps = 0;
      this.prevAiReps = 0;
      this.cameraController?.resetReps();
      this.updateCameraHud();
      this.updateWorkoutCountersOnly();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-rest-start]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sec = Number.parseInt(btn.dataset.restStart ?? '90', 10) as 60 | 90 | 120;
        this.settings = { ...this.settings, restPresetSec: sec };
        void saveSettings(this.settings);
        this.startRestTimer(sec);
        this.root.querySelectorAll<HTMLButtonElement>('[data-rest-start]').forEach((p) => {
          p.classList.toggle('rest-pill--active', p === btn);
        });
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-rest-adjust]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const delta = Number.parseInt(btn.dataset.restAdjust ?? '0', 10);
        this.adjustRestTimer(delta);
      });
    });

    this.root.querySelector('#btn-rest-next')?.addEventListener('click', () => {
      this.stopRestTimer();
      this.showToast('Sẵn sàng vào hiệp tiếp!');
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-delete-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.deleteId) this.deleteSet(btn.dataset.deleteId);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-repeat-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.repeatId) this.repeatSet(btn.dataset.repeatId);
      });
    });

    // Modals
    this.root.querySelector('#btn-open-custom-modal')?.addEventListener('click', () => {
      this.customModalOpen = true;
      this.customModalError = '';
      this.render();
      this.root.querySelector<HTMLInputElement>('#custom-name-input')?.focus();
    });

    this.root.querySelector('#btn-open-aim-modal')?.addEventListener('click', () => {
      this.aimModalOpen = true;
      this.render();
      this.root.querySelector<HTMLInputElement>('#aim-value-input')?.focus();
    });

    const closeModals = () => {
      this.stopVaultCamera();
      this.customModalOpen = false;
      this.aimModalOpen = false;
      this.render();
    };
    this.root.querySelector('#btn-close-modals')?.addEventListener('click', closeModals);
    this.root.querySelector('#btn-close-modals-alt')?.addEventListener('click', closeModals);
    this.root.querySelector('#modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeModals();
    });

    this.root.querySelector('#custom-exercise-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = this.root.querySelector<HTMLInputElement>('#custom-name-input')?.value.trim() ?? '';
      if (!name) {
        this.customModalError = 'Vui lòng nhập tên bài tập.';
        this.render();
        return;
      }
      const group = (this.root.querySelector<HTMLSelectElement>('#custom-group-select')?.value ??
        this.activeGroup) as MuscleGroupId;
      const tracking = (this.root.querySelector<HTMLSelectElement>('#custom-tracking-select')?.value ??
        'reps') as TrackingType;
      const preset = (this.root.querySelector<HTMLSelectElement>('#custom-preset-select')?.value ??
        'manual') as PosePresetId;

      const newEx: ExerciseDefinition = {
        id: `custom_${Date.now()}`,
        name,
        subtitle: preset === 'manual' ? 'Tùy chỉnh' : `AI: ${preset}`,
        muscleGroup: group,
        posePreset: preset,
        trackingType: tracking,
        defaultAim: tracking === 'hold' ? 90 : 40,
        isCustom: true
      };

      this.customExercises = [...this.customExercises, newEx];
      this.activeGroup = group;
      this.activeExerciseId = newEx.id;
      this.customModalOpen = false;
      this.customModalError = '';
      void saveCustomExercises(this.customExercises);
      this.showToast(`Đã thêm "${name}"`);
      this.render();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-aim-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const input = this.root.querySelector<HTMLInputElement>('#aim-value-input');
        if (input && btn.dataset.aimPreset) input.value = btn.dataset.aimPreset;
      });
    });

    this.root.querySelector('#aim-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = Number.parseInt(
        this.root.querySelector<HTMLInputElement>('#aim-value-input')?.value ?? '0',
        10
      );
      if (Number.isFinite(val) && val >= 5) {
        this.aims = { ...this.aims, [this.activeExerciseId]: val };
        void saveAims(this.aims);
        this.showToast('Đã cập nhật mục tiêu Aim');
      }
      this.aimModalOpen = false;
      this.render();
    });

    // Stats backup
    this.root.querySelector('#btn-export-backup')?.addEventListener('click', () => {
      this.exportBackupFile();
    });
    this.root.querySelector('#btn-import-backup')?.addEventListener('click', () => {
      this.root.querySelector<HTMLInputElement>('#input-import-backup')?.click();
    });
    this.root.querySelector<HTMLInputElement>('#input-import-backup')?.addEventListener('change', (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) this.importBackupFile(file);
    });

    // Private Photo Vault
    this.root.querySelector('#btn-vault-camera')?.addEventListener('click', () => {
      void this.openVaultCamera();
    });
    this.root.querySelector('#btn-vault-import')?.addEventListener('click', () => {
      void this.handleImportVaultFile();
    });
    this.root.querySelector('#btn-vault-flip-cam')?.addEventListener('click', () => {
      this.vaultCameraFacing = this.vaultCameraFacing === 'environment' ? 'user' : 'environment';
      const vid = this.root.querySelector<HTMLVideoElement>('#vault-live-video');
      vid?.classList.toggle('camera-video--rear', this.vaultCameraFacing === 'environment');
      void this.startVaultCameraStream();
    });
    this.root.querySelector('#btn-vault-shutter')?.addEventListener('click', () => {
      void this.captureVaultCameraPhoto();
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-delete-photo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.deletePhoto) void this.handleDeletePhoto(btn.dataset.deletePhoto);
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-vault-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.navigateVaultDeck(btn.dataset.vaultNav === 'next' ? 1 : -1);
      });
    });
    this.root.querySelector<HTMLSelectElement>('#select-before-photo')?.addEventListener('change', (e) => {
      this.beforePhotoId = (e.target as HTMLSelectElement).value;
      this.render();
    });
    this.root.querySelector<HTMLSelectElement>('#select-after-photo')?.addEventListener('change', (e) => {
      this.afterPhotoId = (e.target as HTMLSelectElement).value;
      this.render();
    });

    // Settings
    this.root.querySelectorAll<HTMLButtonElement>('[data-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.toggle as keyof Pick<
          AppSettings,
          'soundEnabled' | 'hapticsEnabled' | 'autoStartRestTimer' | 'dailyReminderEnabled' | 'otaAutoCheck'
        >;
        this.settings = { ...this.settings, [key]: !this.settings[key] };
        void saveSettings(this.settings);
        if (key === 'dailyReminderEnabled') {
          void syncDailyReminderNotification({
            enabled: this.settings.dailyReminderEnabled,
            hour: this.settings.dailyReminderHour,
            minute: this.settings.dailyReminderMinute
          });
        }
        this.render();
      });
    });

    this.root.querySelector<HTMLInputElement>('#input-reminder-time')?.addEventListener('change', (e) => {
      const [hStr, mStr] = (e.target as HTMLInputElement).value.split(':');
      const hour = Number.parseInt(hStr, 10);
      const minute = Number.parseInt(mStr, 10);
      if (Number.isFinite(hour) && Number.isFinite(minute)) {
        this.settings = { ...this.settings, dailyReminderHour: hour, dailyReminderMinute: minute };
        void saveSettings(this.settings);
        if (this.settings.dailyReminderEnabled) {
          void syncDailyReminderNotification({ enabled: true, hour, minute });
        }
      }
    });

    this.root.querySelector<HTMLInputElement>('#input-ota-url')?.addEventListener('change', (e) => {
      this.settings = { ...this.settings, otaBaseUrl: (e.target as HTMLInputElement).value.trim() };
      void saveSettings(this.settings);
    });

    this.root.querySelector('#btn-check-ota')?.addEventListener('click', async () => {
      if (this.otaBusy) return;
      this.otaBusy = true;
      this.render();
      const result = await checkAndApplyOtaUpdate(this.settings.otaBaseUrl);
      this.otaBusy = false;
      this.showToast(result.message);
      this.render();
    });

    this.bindPullToRefresh();
    this.bindSwipeRows();
    this.bindBeforeAfterSlider();
    this.bindVaultDeckSwipe();
  }

  public render(): void {
    if (this.videoEl?.parentElement) this.videoEl.remove();
    if (this.canvasEl?.parentElement) this.canvasEl.remove();

    const bodyHtml =
      this.activeTab === 'workout'
        ? this.renderWorkoutTab()
        : this.activeTab === 'stats'
          ? this.renderStatsTab()
          : this.activeTab === 'vault'
            ? this.renderVaultTab()
            : this.renderSettingsTab();

    this.root.innerHTML = `
      <div class="app-shell">
        ${this.renderHeader()}
        <main class="main-content" id="main-region">
          ${bodyHtml}
        </main>
        <nav class="tab-bar" aria-label="Điều hướng chính">
          <button type="button" class="tab-btn ${this.activeTab === 'workout' ? 'tab-btn--active' : ''}" data-tab="workout" aria-current="${this.activeTab === 'workout' ? 'page' : 'false'}">
            ${ICONS.dumbbell}
            <span>Tập luyện</span>
          </button>
          <button type="button" class="tab-btn ${this.activeTab === 'stats' ? 'tab-btn--active' : ''}" data-tab="stats" aria-current="${this.activeTab === 'stats' ? 'page' : 'false'}">
            ${ICONS.chart}
            <span>Thống kê</span>
          </button>
          <button type="button" class="tab-btn ${this.activeTab === 'vault' ? 'tab-btn--active' : ''}" data-tab="vault" aria-current="${this.activeTab === 'vault' ? 'page' : 'false'}">
            ${ICONS.vault}
            <span>Kho Ảnh</span>
          </button>
          <button type="button" class="tab-btn ${this.activeTab === 'settings' ? 'tab-btn--active' : ''}" data-tab="settings" aria-current="${this.activeTab === 'settings' ? 'page' : 'false'}">
            ${ICONS.settings}
            <span>Cài đặt</span>
          </button>
        </nav>
        ${this.renderModals()}
        <div id="app-toast" class="toast ${this.toastMessage ? '' : 'hidden'}" role="status" aria-live="polite">${esc(this.toastMessage)}</div>
      </div>
    `;

    if (this.activeTab === 'workout') {
      this.ensureVideoNodesAttached();
      this.updateCameraHud();
    } else if (this.activeTab === 'vault') {
      void this.hydrateVisibleVaultImages();
    }
    this.bindEvents();
  }
}

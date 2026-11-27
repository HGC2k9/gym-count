import { App as CapApp } from '@capacitor/app';
import { BUILTIN_EXERCISES, resolveExercise } from './exercises';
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
  AiCameraController,
  EXERCISE_POSE_CONFIGS,
  type RepTickResult
} from './pose-counter';
import {
  createWorkoutSet,
  getExercisePR,
  getLast7DaysSeries,
  getTodaySets,
  getTodayTotalReps,
  hydrateFromPreferences,
  loadSyncSnapshot,
  saveCustomExercises,
  saveSets,
  saveSettings
} from './storage';
import type { AppSettings, BuiltinPosePreset, ExerciseDefinition, PosePresetId, WorkoutSet } from './types';

type AppTab = 'workout' | 'stats' | 'settings';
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
  private settings: AppSettings;

  private activeTab: AppTab = 'workout';
  private workoutMode: WorkoutMode = 'manual';
  private activeExerciseId: string = BUILTIN_EXERCISES[0].id;
  private pendingReps = 0;

  private cameraController: AiCameraController | null = null;
  private cameraActive = false;
  private cameraStatus: 'idle' | 'loading' | 'running' | 'error' = 'idle';
  private cameraMessage = 'Nhấn "Bật Camera AI" để đếm reps tự động 100% offline';
  private lastTick: RepTickResult | null = null;
  private prevAiReps = 0;

  private restEndsAtMs: number | null = null;
  private restInterval: ReturnType<typeof setInterval> | null = null;

  private customModalOpen = false;
  private customModalError = '';
  private toastMessage = '';
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private otaBusy = false;

  // Persistent DOM refs for 60fps camera view so video/canvas are never recreated mid-stream
  private videoEl: HTMLVideoElement | null = null;
  private canvasEl: HTMLCanvasElement | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    const snap = loadSyncSnapshot();
    this.sets = snap.sets;
    this.customExercises = snap.customExercises;
    this.settings = snap.settings;

    this.render();
    void confirmOtaBoot();
    void this.bootstrapNativeAsync();
  }

  private async bootstrapNativeAsync(): Promise<void> {
    const hydrated = await hydrateFromPreferences();
    this.sets = hydrated.sets;
    this.customExercises = hydrated.customExercises;
    this.settings = hydrated.settings;
    this.render();

    await initNativeNotifications(() => {
      this.activeTab = 'workout';
      this.render();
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
      void checkAndApplyOtaUpdate(this.settings.otaBaseUrl).then((res) => {
        if (res.status === 'updated') {
          this.showToast(`Đã tải OTA v${res.remoteVersion}`);
        }
        if (this.activeTab === 'settings') this.render();
      });
    }
  }

  private getAllExercises(): ExerciseDefinition[] {
    return [...BUILTIN_EXERCISES, ...this.customExercises];
  }

  private getActiveExercise(): ExerciseDefinition {
    return resolveExercise(this.activeExerciseId, this.customExercises);
  }

  private getPosePresetForExercise(ex: ExerciseDefinition): BuiltinPosePreset {
    return ex.posePreset === 'manual' ? 'pushup' : ex.posePreset;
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

  private adjustManualReps(delta: number): void {
    void primeFeedbackAudio();
    const next = Math.max(0, this.pendingReps + delta);
    if (next === this.pendingReps) return;
    this.pendingReps = next;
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

  private saveCurrentSet(): void {
    if (this.pendingReps <= 0) return;
    const ex = this.getActiveExercise();
    const source: WorkoutSet['source'] = this.workoutMode === 'camera' ? 'ai' : 'manual';
    const newSet = createWorkoutSet(ex.id, this.pendingReps, source);
    this.sets = [newSet, ...this.sets];
    this.pendingReps = 0;
    this.prevAiReps = 0;
    this.cameraController?.resetReps();

    void saveSets(this.sets);
    void playRepFeedback({
      sound: this.settings.soundEnabled,
      haptics: this.settings.hapticsEnabled,
      kind: 'save'
    });

    if (this.settings.autoStartRestTimer) {
      this.startRestTimer(this.settings.restPresetSec);
    }
    this.showToast(`Đã lưu ${newSet.reps} reps ${ex.name}`);
    this.render();
  }

  private deleteSet(setId: string): void {
    const removed = this.sets.find((s) => s.id === setId);
    if (!removed) return;
    this.sets = this.sets.filter((s) => s.id !== setId);
    void saveSets(this.sets);
    void playTapHaptic(this.settings.hapticsEnabled);
    this.showToast(`Đã xóa hiệp ${removed.reps} reps`);
    this.render();
  }

  private repeatSet(setId: string): void {
    const target = this.sets.find((s) => s.id === setId);
    if (!target) return;
    const ex = resolveExercise(target.exerciseId, this.customExercises);
    const copy = createWorkoutSet(target.exerciseId, target.reps, 'repeat');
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
    this.showToast(`Lặp lại ${copy.reps} reps ${ex.name}`);
    this.render();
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
    if (!this.restEndsAtMs) return;
    const nextRemaining = this.getRestRemainingSec() + deltaSec;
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
      this.showToast('Hết giờ nghỉ! Vào hiệp mới');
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
    const preset = this.getPosePresetForExercise(ex);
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
        if (status === 'error') this.cameraActive = false;
        this.cameraMessage = message ?? '';
        this.updateCameraHud();
      },
      onTick: (tick) => {
        this.lastTick = tick;
        if (tick.reps > this.prevAiReps) {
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

  private switchExercise(id: string): void {
    this.activeExerciseId = id;
    const ex = this.getActiveExercise();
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
    if (mode === 'manual' && this.cameraActive) {
      this.stopCamera();
    }
    this.workoutMode = mode;
    this.render();
  }

  private updateWorkoutCountersOnly(): void {
    const manualVal = this.root.querySelector<HTMLElement>('#manual-rep-value');
    if (manualVal) manualVal.textContent = String(this.pendingReps);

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
    if (repVal) {
      repVal.textContent = String(this.pendingReps);
    }
    if (statusBadge) {
      statusBadge.textContent = this.lastTick?.statusText ?? 'AI Offline • Pose Lite';
    }
    const rom = Math.round((this.lastTick?.romProgress ?? 0) * 100);
    if (romFill) romFill.style.width = `${rom}%`;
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

  private renderHeader(): string {
    const todayTotal = getTodayTotalReps(this.sets);
    const activeEx = this.getActiveExercise();
    const pr = getExercisePR(this.sets, activeEx.id);

    return `
      <header class="app-header">
        <div class="brand-wrap">
          <div class="brand-mark">${ICONS.dumbbell}</div>
          <div>
            <h1 class="brand-title">GYM Count</h1>
            <p class="brand-sub">Offline AI &bull; v${esc(getAppVersion())}</p>
          </div>
        </div>
        <div class="header-pills">
          <span class="stat-pill tabular" aria-label="Tổng rep hôm nay">${todayTotal} reps</span>
          <span class="stat-pill stat-pill--accent tabular" aria-label="Kỷ lục cá nhân">PR ${pr}</span>
        </div>
      </header>
    `;
  }

  private renderWorkoutTab(): string {
    const exercises = this.getAllExercises();
    const activeEx = this.getActiveExercise();
    const todayTotalEx = getTodayTotalReps(this.sets, Date.now(), activeEx.id);
    const prEx = getExercisePR(this.sets, activeEx.id);
    const todaySets = getTodaySets(this.sets);
    const poseCfg =
      activeEx.posePreset !== 'manual' ? EXERCISE_POSE_CONFIGS[activeEx.posePreset] : null;
    const remaining = this.getRestRemainingSec();

    return `
      <section aria-label="Chọn bài tập">
        <div class="exercise-strip" role="tablist" aria-label="Danh sách bài tập">
          ${exercises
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
          <div id="manual-rep-value" class="counter-number tabular" aria-live="polite">${this.pendingReps}</div>
          <div class="counter-sub tabular">Hôm nay: <strong>${todayTotalEx}</strong> reps &bull; Kỷ lục: <strong>${prEx}</strong>/hiệp</div>
        </div>

        <div class="manual-grid">
          <button type="button" class="btn-rep btn-rep--minus" data-delta="-1" aria-label="Giảm 1 rep">-1</button>
          <button type="button" class="btn-rep btn-rep--plus" data-delta="1" aria-label="Cộng 1 rep">+1</button>
          <button type="button" class="btn-rep btn-rep--plus" data-delta="5" aria-label="Cộng 5 rep">+5</button>
          <button type="button" class="btn-rep btn-rep--plus" data-delta="10" aria-label="Cộng 10 rep">+10</button>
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

      <!-- AI Camera Panel (video/canvas nodes mounted dynamically to preserve stream) -->
      <section class="card ${this.workoutMode === 'camera' ? '' : 'hidden'}" aria-label="AI Camera đếm reps">
        <div class="section-header">
          <h2 class="section-title">${esc(activeEx.name)} &mdash; AI Pose</h2>
          <span class="muted-text">100% Offline</span>
        </div>

        <div class="camera-stage" id="camera-stage-host">
          <div class="camera-hud-top">
            <div class="hud-badge" id="hud-status-badge">${esc(this.lastTick?.statusText ?? 'AI Offline • Pose Lite')}</div>
            <div class="hud-rep-box">
              <div class="hud-rep-val tabular" id="hud-rep-val">${this.pendingReps}</div>
              <div class="hud-rep-lbl">REPS</div>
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
          <span class="muted-text">Thông báo khóa màn hình</span>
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
            <div class="muted-text">Đang đếm ngược</div>
            <div id="rest-clock-val" class="rest-clock tabular">${formatClockMMSS(remaining)}</div>
          </div>
          <div style="display:flex;gap:8px">
            <button type="button" class="btn-secondary" data-rest-adjust="-15">-15s</button>
            <button type="button" class="btn-secondary" data-rest-adjust="15">+15s</button>
            <button type="button" class="btn-secondary" id="btn-rest-stop">Dừng</button>
          </div>
        </div>
      </section>

      <!-- Today's Sets with iOS Swipe Actions -->
      <section class="card" aria-label="Các hiệp tập hôm nay">
        <div class="section-header">
          <h2 class="section-title">Hiệp tập hôm nay (${todaySets.length})</h2>
          <span class="muted-text">Vuốt phải: Lặp lại &bull; Vuốt trái: Xóa</span>
        </div>

        ${
          todaySets.length === 0
            ? '<p class="muted-text" style="margin:4px 0">Chưa có hiệp tập nào hôm nay. Hãy hoàn thành hiệp đầu tiên!</p>'
            : `<div class="sets-list">
                ${todaySets
                  .map((s) => {
                    const ex = resolveExercise(s.exerciseId, this.customExercises);
                    const srcLabel =
                      s.source === 'ai' ? 'AI Camera' : s.source === 'repeat' ? 'Lặp lại' : 'Thủ công';
                    return `
                      <div class="swipe-row" data-set-id="${esc(s.id)}">
                        <div class="swipe-bg" aria-hidden="true">
                          <div class="swipe-action-bg swipe-action-bg--repeat">${ICONS.repeat} Lặp lại</div>
                          <div class="swipe-action-bg swipe-action-bg--delete">${ICONS.trash} Xóa</div>
                        </div>
                        <div class="swipe-front">
                          <div class="set-meta">
                            <span class="set-title">${esc(ex.name)}</span>
                            <span class="set-time tabular">${formatTimeHHMM(s.timestamp)} &bull; ${srcLabel}</span>
                          </div>
                          <div class="set-right">
                            <span class="set-reps-badge tabular">${s.reps} reps</span>
                            <button type="button" class="icon-action-btn" data-repeat-id="${esc(s.id)}" aria-label="Lặp lại hiệp ${s.reps} reps ${esc(ex.name)}">${ICONS.repeat}</button>
                            <button type="button" class="icon-action-btn icon-action-btn--danger" data-delete-id="${esc(s.id)}" aria-label="Xóa hiệp ${s.reps} reps ${esc(ex.name)}">${ICONS.trash}</button>
                          </div>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>`
        }
      </section>
    `;
  }

  private renderStatsTab(): string {
    const todayTotal = getTodayTotalReps(this.sets);
    const todayCount = getTodaySets(this.sets).length;
    const activeEx = this.getActiveExercise();
    const activePr = getExercisePR(this.sets, activeEx.id);
    const series = getLast7DaysSeries(this.sets);
    const maxVal = Math.max(10, ...series.map((p) => p.totalReps));
    const hasAnyData = series.some((p) => p.totalReps > 0);
    const allExercises = this.getAllExercises();

    const svgW = 320;
    const svgH = 156;
    const barW = 26;
    const gap = 16;
    const startX = 18;
    const baseLineY = 126;
    const maxBarH = 92;

    return `
      <div class="kpi-grid">
        <div class="kpi-card">
          <span class="kpi-val tabular" style="color:var(--color-primary)">${todayTotal}</span>
          <span class="kpi-lbl">Reps hôm nay</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-val tabular">${todayCount}</span>
          <span class="kpi-lbl">Hiệp hôm nay</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-val tabular" style="color:#4ADE80">${activePr}</span>
          <span class="kpi-lbl">PR ${esc(activeEx.name)}</span>
        </div>
      </div>

      <section class="card" aria-label="Biểu đồ tiến độ 7 ngày">
        <div class="section-header">
          <h2 class="section-title">Tiến độ 7 ngày gần nhất</h2>
          <span class="muted-text tabular">Tổng ${series.reduce((s, p) => s + p.totalReps, 0)} reps</span>
        </div>

        ${
          !hasAnyData
            ? '<p class="muted-text">Chưa có dữ liệu tập luyện trong 7 ngày qua. Hãy lưu hiệp tập đầu tiên để xem biểu đồ!</p>'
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

      <section class="card" aria-label="Kỷ lục cá nhân PR">
        <div class="section-header">
          <h2 class="section-title">${ICONS.trophy} Kỷ lục cá nhân (PR / 1 hiệp)</h2>
        </div>
        <div class="pr-list">
          ${allExercises
            .map((ex) => {
              const pr = getExercisePR(this.sets, ex.id);
              const todayEx = getTodayTotalReps(this.sets, Date.now(), ex.id);
              return `
                <div class="pr-row">
                  <div>
                    <div style="font-weight:700">${esc(ex.name)}</div>
                    <div class="muted-text tabular">Hôm nay: ${todayEx} reps</div>
                  </div>
                  <span class="set-reps-badge tabular">${pr} reps</span>
                </div>
              `;
            })
            .join('')}
        </div>
      </section>
    `;
  }

  private renderSettingsTab(): string {
    const ota = loadOtaState();
    const version = ota.activeVersion || getAppVersion();
    const timeVal = `${String(this.settings.dailyReminderHour).padStart(2, '0')}:${String(this.settings.dailyReminderMinute).padStart(2, '0')}`;

    return `
      <section class="card" aria-label="Cài đặt phản hồi">
        <h2 class="section-title">Âm thanh &amp; Phản hồi</h2>

        <div class="setting-row">
          <div class="setting-info">
            <span class="setting-title">Âm thanh hoàn thành rep</span>
            <span class="setting-desc">Phát pop_ding.wav khi đủ chu kỳ</span>
          </div>
          <button type="button" role="switch" aria-checked="${this.settings.soundEnabled}" aria-label="Bật tắt âm thanh" class="switch" data-toggle="soundEnabled">
            <span class="switch-knob"></span>
          </button>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <span class="setting-title">Rung Haptic Feedback</span>
            <span class="setting-desc">Rung iPhone mỗi khi cộng rep hoặc lưu hiệp</span>
          </div>
          <button type="button" role="switch" aria-checked="${this.settings.hapticsEnabled}" aria-label="Bật tắt rung haptic" class="switch" data-toggle="hapticsEnabled">
            <span class="switch-knob"></span>
          </button>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <span class="setting-title">Tự bật đồng hồ nghỉ sau khi lưu</span>
            <span class="setting-desc">Chạy ngay Rest Timer &amp; thông báo iOS</span>
          </div>
          <button type="button" role="switch" aria-checked="${this.settings.autoStartRestTimer}" aria-label="Tự động bật đồng hồ nghỉ" class="switch" data-toggle="autoStartRestTimer">
            <span class="switch-knob"></span>
          </button>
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

        <label style="display:flex;flex-direction:column;gap:6px">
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
            <span class="setting-desc">Timeout 4 giây, tự khôi phục nếu lỗi sau 3 giây</span>
          </div>
          <button type="button" role="switch" aria-checked="${this.settings.otaAutoCheck}" aria-label="Tự kiểm tra OTA" class="switch" data-toggle="otaAutoCheck">
            <span class="switch-knob"></span>
          </button>
        </div>

        <label style="display:flex;flex-direction:column;gap:6px">
          <span class="setting-desc">URL GitHub Pages OTA (tự nhận từ git remote)</span>
          <input type="url" class="input-field" id="input-ota-url" value="${esc(this.settings.otaBaseUrl)}" placeholder="https://username.github.io/repo/" />
        </label>

        <div class="muted-text" id="ota-status-line">Trạng thái: ${esc(ota.lastStatus)}</div>

        <button type="button" class="btn-secondary" id="btn-check-ota" ${this.otaBusy ? 'disabled' : ''}>
          ${ICONS.refresh}
          <span>${this.otaBusy ? 'Đang kiểm tra...' : 'Kiểm tra cập nhật OTA'}</span>
        </button>
      </section>
    `;
  }

  private renderCustomModal(): string {
    if (!this.customModalOpen) return '';
    return `
      <div class="modal-backdrop" id="custom-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="custom-modal-title">
        <form class="modal-sheet" id="custom-exercise-form">
          <div class="section-header">
            <h2 class="section-title" id="custom-modal-title">Thêm bài tập tùy chỉnh</h2>
            <button type="button" class="icon-action-btn" id="btn-close-custom-modal" aria-label="Đóng hộp thoại">${ICONS.close}</button>
          </div>

          <label style="display:flex;flex-direction:column;gap:6px">
            <span class="setting-title">Tên bài tập *</span>
            <input type="text" class="input-field" id="custom-name-input" placeholder="Ví dụ: Chin-up, Pike Push-up..." maxlength="40" />
          </label>

          <label style="display:flex;flex-direction:column;gap:6px">
            <span class="setting-title">Chế độ nhận diện AI</span>
            <select class="input-field" id="custom-preset-select">
              <option value="manual">Chỉ đếm thủ công</option>
              <option value="pullup">Nhóm Kéo xà (góc khuỷu kéo lên)</option>
              <option value="pushup">Nhóm Chống đẩy (góc khuỷu đẩy)</option>
              <option value="dip">Nhóm Xà kép (góc khuỷu Dip)</option>
              <option value="situp">Nhóm Gập bụng (góc hông)</option>
              <option value="squat">Nhóm Squat (góc gối)</option>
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
        if (e.clientX < 20) return; // Preserve iOS system edge back gesture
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

  private bindEvents(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.tab as AppTab;
        if (nextTab !== 'workout' && this.cameraActive) {
          this.stopCamera();
        }
        this.activeTab = nextTab;
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-exercise-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.exerciseId) this.switchExercise(btn.dataset.exerciseId);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mode as WorkoutMode;
        this.switchMode(mode);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-delta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const delta = Number.parseInt(btn.dataset.delta ?? '0', 10);
        this.adjustManualReps(delta);
      });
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

    this.root.querySelector('#btn-rest-stop')?.addEventListener('click', () => this.stopRestTimer());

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

    this.root.querySelector('#btn-open-custom-modal')?.addEventListener('click', () => {
      this.customModalOpen = true;
      this.customModalError = '';
      this.render();
      this.root.querySelector<HTMLInputElement>('#custom-name-input')?.focus();
    });

    this.root.querySelector('#btn-close-custom-modal')?.addEventListener('click', () => {
      this.customModalOpen = false;
      this.render();
    });

    this.root.querySelector('#custom-modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) {
        this.customModalOpen = false;
        this.render();
      }
    });

    this.root.querySelector('#custom-modal-backdrop')?.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Escape') {
        this.customModalOpen = false;
        this.render();
      }
    });

    this.root.querySelector('#custom-exercise-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const nameInput = this.root.querySelector<HTMLInputElement>('#custom-name-input');
      const presetSelect = this.root.querySelector<HTMLSelectElement>('#custom-preset-select');
      const name = nameInput?.value.trim() ?? '';
      if (!name) {
        this.customModalError = 'Vui lòng nhập tên bài tập.';
        this.render();
        this.root.querySelector<HTMLInputElement>('#custom-name-input')?.focus();
        return;
      }
      const preset = (presetSelect?.value ?? 'manual') as PosePresetId;
      const newEx: ExerciseDefinition = {
        id: `custom_${Date.now()}`,
        name,
        subtitle: preset === 'manual' ? 'Tùy chỉnh' : `AI: ${preset}`,
        posePreset: preset,
        isCustom: true
      };
      this.customExercises = [...this.customExercises, newEx];
      this.activeExerciseId = newEx.id;
      this.customModalOpen = false;
      this.customModalError = '';
      void saveCustomExercises(this.customExercises);
      this.showToast(`Đã thêm bài tập "${name}"`);
      this.render();
    });

    // Settings switches & inputs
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
      const val = (e.target as HTMLInputElement).value;
      const [hStr, mStr] = val.split(':');
      const hour = Number.parseInt(hStr, 10);
      const minute = Number.parseInt(mStr, 10);
      if (Number.isFinite(hour) && Number.isFinite(minute)) {
        this.settings = { ...this.settings, dailyReminderHour: hour, dailyReminderMinute: minute };
        void saveSettings(this.settings);
        if (this.settings.dailyReminderEnabled) {
          void syncDailyReminderNotification({
            enabled: true,
            hour,
            minute
          });
        }
      }
    });

    this.root.querySelector<HTMLInputElement>('#input-ota-url')?.addEventListener('change', (e) => {
      const url = (e.target as HTMLInputElement).value.trim();
      this.settings = { ...this.settings, otaBaseUrl: url };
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

    this.bindSwipeRows();
  }

  public render(): void {
    // Detach video/canvas before replacing innerHTML so active MediaStream isn't disrupted
    if (this.videoEl?.parentElement) this.videoEl.remove();
    if (this.canvasEl?.parentElement) this.canvasEl.remove();

    const bodyHtml =
      this.activeTab === 'workout'
        ? this.renderWorkoutTab()
        : this.activeTab === 'stats'
          ? this.renderStatsTab()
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
          <button type="button" class="tab-btn ${this.activeTab === 'settings' ? 'tab-btn--active' : ''}" data-tab="settings" aria-current="${this.activeTab === 'settings' ? 'page' : 'false'}">
            ${ICONS.settings}
            <span>Cài đặt</span>
          </button>
        </nav>
        ${this.renderCustomModal()}
        <div id="app-toast" class="toast ${this.toastMessage ? '' : 'hidden'}" role="status" aria-live="polite">${esc(this.toastMessage)}</div>
      </div>
    `;

    if (this.activeTab === 'workout') {
      this.ensureVideoNodesAttached();
      this.updateCameraHud();
    }
    this.bindEvents();
  }
}

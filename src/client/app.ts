import { App as CapApp } from '@capacitor/app';
import {
  type DemoViewPreset,
  ExerciseDemoPlayer,
  getExerciseDemoConfig
} from './exercise-demo';
import {
  BUILTIN_EXERCISES,
  BUILTIN_TEMPLATES,
  getExercisesByGroup,
  MUSCLE_GROUPS,
  resolveExercise
} from './exercises';
import { playRepFeedback, playTapHaptic, primeFeedbackAudio } from './feedback';
import { getWeekdayLabels, GROUP_LABELS, t, type UiKey } from './i18n';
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
  buildBackupJson,
  clearAllAppData,
  createWorkoutSet,
  evaluateNewSetPR,
  getCurrentPrSetIds,
  getDailyWorkoutSummary,
  getExerciseAim,
  getExercisePR,
  getLast7DaysSeries,
  getMonthlyHeatmap,
  getPreviousSessionSummary,
  getTodaySets,
  getTodayTotalHoldSeconds,
  getTodayTotalReps,
  getWorkoutStreak,
  hydrateFromPreferences,
  loadPersistedRestEndsAt,
  loadSyncSnapshot,
  parseBackupJson,
  saveAims,
  saveCustomExercises,
  saveCustomTemplates,
  savePhotos,
  saveRestDates,
  saveRestEndsAt,
  saveSets,
  saveSettings,
  toggleRestDateInList,
  toLocalDateKey
} from './storage';
import type {
  AppSettings,
  ExerciseDefinition,
  MuscleGroupId,
  ProgressPhotoEntry,
  TrackingType,
  WorkoutSet,
  WorkoutTemplate
} from './types';
import { GlobalWakeLock } from './wake-lock';

type AppTab = 'workout' | 'stats' | 'vault' | 'settings';

interface ConfirmDialogState {
  title: string;
  body: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
}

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

function formatDateKeyHuman(dateKey: string): string {
  const [y, m, d] = dateKey.split('-');
  if (!y || !m || !d) return dateKey;
  return `${d}/${m}/${y}`;
}

export class GymCountApp {
  private root: HTMLElement;
  private sets: WorkoutSet[];
  private customExercises: ExerciseDefinition[];
  private aims: Record<string, number>;
  private photos: ProgressPhotoEntry[];
  private restDates: string[];
  private customTemplates: WorkoutTemplate[];
  private settings: AppSettings;

  private activeTab: AppTab = 'workout';
  private activeGroup: MuscleGroupId = 'back';
  private activeExerciseId = 'pullup';
  private activeTemplateId: string | null = null;
  private pendingReps = 0;

  private manualHoldRunning = false;
  private manualHoldInterval: ReturnType<typeof setInterval> | null = null;

  private restEndsAtMs: number | null = null;
  private restPausedRemainingSec: number | null = null;
  private restInterval: ReturnType<typeof setInterval> | null = null;

  private popNumberAnim = false;
  private wakeLock = new GlobalWakeLock();
  private ptrRefreshing = false;

  // Modals & CRUD states
  private customModalOpen = false;
  private customModalError = '';
  private editingCustomExerciseId: string | null = null;
  private aimModalOpen = false;
  private editingSetId: string | null = null;
  private editingPhotoNoteId: string | null = null;
  private lightboxPhotoId: string | null = null;
  private confirmModal: ConfirmDialogState | null = null;
  private lastFocusBeforeModal: HTMLElement | null = null;

  // 3D Exercise Demo state
  private demoModalOpen = false;
  private demoSpeed: 0.5 | 1 = 1;
  private demoPaused = false;
  private demoView: DemoViewPreset = 'three_quarter';
  private demoPlayer: ExerciseDemoPlayer | null = null;

  // Daily detail & Workout Templates modal state
  private detailDateKey: string | null = null;
  private templateModalOpen = false;
  private templateModalError = '';

  // Stats state
  private statsExerciseFilter = 'all_reps';
  private heatmapMonthOffset = 0;

  // Photo Vault state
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
  private toastUndoAction: (() => void) | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private otaBusy = false;

  constructor(root: HTMLElement) {
    this.root = root;
    const snap = loadSyncSnapshot();
    this.sets = snap.sets;
    this.customExercises = snap.customExercises;
    this.aims = snap.aims;
    this.photos = snap.photos;
    this.restDates = snap.restDates;
    this.customTemplates = snap.customTemplates;
    this.settings = snap.settings;

    const ex = this.getActiveExercise();
    this.activeGroup = ex.muscleGroup;
    this.syncDefaultComparePhotos();

    // Restore persisted rest timer countdown across app restarts
    this.restEndsAtMs = loadPersistedRestEndsAt();
    if (this.restEndsAtMs) {
      this.restInterval = setInterval(() => this.syncRestTimerTick(), 250);
    }

    this.wakeLock.start();
    this.render();
    this.bindGlobalShortcuts();
    void confirmOtaBoot();
    void this.bootstrapNativeAsync();
  }

  private tr(key: UiKey): string {
    return t(this.settings.language, key);
  }

  private isEn(): boolean {
    return this.settings.language === 'en';
  }

  private getTemplateLabel(tpl: WorkoutTemplate): string {
    return this.isEn() && tpl.nameEn ? tpl.nameEn : tpl.name;
  }

  private getAllTemplates(): WorkoutTemplate[] {
    return [...BUILTIN_TEMPLATES, ...this.customTemplates];
  }

  private getActiveTemplate(): WorkoutTemplate | null {
    if (!this.activeTemplateId) return null;
    return this.getAllTemplates().find((tpl) => tpl.id === this.activeTemplateId) ?? null;
  }

  private hasOpenModal(): boolean {
    return Boolean(
      this.demoModalOpen ||
        this.detailDateKey ||
        this.templateModalOpen ||
        this.vaultCameraOpen ||
        this.customModalOpen ||
        this.aimModalOpen ||
        this.editingSetId ||
        this.editingPhotoNoteId ||
        this.lightboxPhotoId ||
        this.confirmModal
    );
  }

  private disposeDemoPlayer(): void {
    this.demoPlayer?.dispose();
    this.demoPlayer = null;
  }

  private closeAllModals(): void {
    this.stopVaultCamera();
    this.disposeDemoPlayer();
    this.demoModalOpen = false;
    this.detailDateKey = null;
    this.templateModalOpen = false;
    this.templateModalError = '';
    this.customModalOpen = false;
    this.customModalError = '';
    this.editingCustomExerciseId = null;
    this.aimModalOpen = false;
    this.editingSetId = null;
    this.editingPhotoNoteId = null;
    this.lightboxPhotoId = null;
    this.confirmModal = null;
    const restore = this.lastFocusBeforeModal;
    this.lastFocusBeforeModal = null;
    this.render();
    restore?.focus?.();
  }

  private openConfirmDialog(dialog: ConfirmDialogState): void {
    this.lastFocusBeforeModal = document.activeElement as HTMLElement | null;
    this.confirmModal = dialog;
    this.render();
  }

  private async bootstrapNativeAsync(): Promise<void> {
    const hydrated = await hydrateFromPreferences();
    this.sets = hydrated.sets;
    this.customExercises = hydrated.customExercises;
    this.aims = hydrated.aims;
    this.photos = hydrated.photos;
    this.restDates = hydrated.restDates;
    this.customTemplates = hydrated.customTemplates;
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
            this.showToast(
              this.isEn()
                ? `Update v${res.remoteVersion} available in Settings`
                : `Có bản mới v${res.remoteVersion} — vào Cài đặt để cập nhật`
            );
          }
          if (this.activeTab === 'settings') this.render();
        }
      );
    }
  }

  private bindGlobalShortcuts(): void {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.hasOpenModal()) {
        e.preventDefault();
        this.closeAllModals();
        return;
      }
      if (e.key === 'Tab' && this.hasOpenModal()) {
        const dialog = this.root.querySelector<HTMLElement>('#modal-backdrop');
        if (!dialog) return;
        const focusables = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    });

    window.addEventListener('pagehide', () => {
      this.disposeDemoPlayer();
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

  private showToast(msg: string, onUndo?: () => void): void {
    this.toastMessage = msg;
    this.toastUndoAction = onUndo ?? null;
    this.syncToastDom();
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(
      () => {
        this.toastMessage = '';
        this.toastUndoAction = null;
        this.root.querySelector<HTMLElement>('#app-toast')?.classList.add('hidden');
      },
      onUndo ? 4500 : 3200
    );
  }

  private syncToastDom(): void {
    const toastEl = this.root.querySelector<HTMLElement>('#app-toast');
    if (!toastEl) return;
    if (!this.toastMessage) {
      toastEl.classList.add('hidden');
      toastEl.innerHTML = '';
      return;
    }
    toastEl.classList.remove('hidden');
    toastEl.innerHTML = `<span>${esc(this.toastMessage)}</span>${
      this.toastUndoAction
        ? `<button type="button" class="toast-undo-btn" id="btn-toast-undo">${this.isEn() ? 'Undo' : 'Hoàn tác'}</button>`
        : ''
    }`;
    toastEl.querySelector('#btn-toast-undo')?.addEventListener('click', () => {
      const fn = this.toastUndoAction;
      this.toastUndoAction = null;
      this.toastMessage = '';
      this.syncToastDom();
      fn?.();
    });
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

  private toggleRestDate(dateKey: string): void {
    this.restDates = toggleRestDateInList(this.restDates, dateKey);
    void saveRestDates(this.restDates);
    const active = this.restDates.includes(dateKey);
    void playTapHaptic(this.settings.hapticsEnabled);
    this.showToast(
      active
        ? this.isEn()
          ? `Marked ${formatDateKeyHuman(dateKey)} as Rest Day (Streak safe)`
          : `Đã đánh dấu ${formatDateKeyHuman(dateKey)} là Ngày nghỉ phục hồi`
        : this.isEn()
          ? `Removed Rest Day for ${formatDateKeyHuman(dateKey)}`
          : `Đã bỏ đánh dấu ngày nghỉ ${formatDateKeyHuman(dateKey)}`
    );
    this.render();
  }

  private selectTemplate(templateId: string): void {
    const tpl = this.getAllTemplates().find((item) => item.id === templateId);
    if (!tpl || tpl.exerciseIds.length === 0) return;

    this.activeTemplateId = tpl.id;
    const todaySetIds = new Set(getTodaySets(this.sets).map((s) => s.exerciseId));
    const nextPending = tpl.exerciseIds.find((id) => !todaySetIds.has(id)) ?? tpl.exerciseIds[0];
    this.switchExercise(nextPending);
  }

  private advanceTemplateExercise(): void {
    const tpl = this.getActiveTemplate();
    if (!tpl || tpl.exerciseIds.length === 0) return;
    const idx = tpl.exerciseIds.indexOf(this.activeExerciseId);
    const nextId = tpl.exerciseIds[(idx + 1) % tpl.exerciseIds.length];
    this.switchExercise(nextId);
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

  private commitNewSet(newSet: WorkoutSet, ex: ExerciseDefinition): void {
    const prCheck = evaluateNewSetPR(this.sets, newSet);
    this.sets = [newSet, ...this.sets];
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
      this.showToast(
        this.isEn() ? `New PR! ${newSet.reps}${unit} ${ex.name}` : `Kỷ lục mới! ${newSet.reps}${unit} ${ex.name}`
      );
    } else if (prCheck.newDailyPR) {
      this.triggerConfettiCelebration();
      this.showToast(
        this.isEn() ? `New Daily Volume PR for ${ex.name}!` : `Phá kỷ lục ngày ${ex.name}!`
      );
    } else {
      this.showToast(
        this.isEn() ? `Saved ${newSet.reps}${unit} ${ex.name}` : `Đã lưu ${newSet.reps}${unit} ${ex.name}`
      );
    }
  }

  private saveCurrentSet(): void {
    if (this.pendingReps <= 0) return;
    this.stopManualHold();
    const ex = this.getActiveExercise();
    const newSet = createWorkoutSet(ex.id, this.pendingReps, 'manual', Date.now());
    this.pendingReps = 0;
    this.commitNewSet(newSet, ex);
    this.render();
  }

  private deleteSet(setId: string): void {
    const idx = this.sets.findIndex((s) => s.id === setId);
    if (idx < 0) return;
    const removed = this.sets[idx];
    this.sets = this.sets.filter((s) => s.id !== setId);
    void saveSets(this.sets);
    void playTapHaptic(this.settings.hapticsEnabled);

    this.render();
    this.showToast(
      this.isEn() ? `Deleted set (${removed.reps})` : `Đã xóa hiệp ${removed.reps}`,
      () => {
        if (this.sets.some((s) => s.id === removed.id)) return;
        const copy = [...this.sets];
        copy.splice(Math.min(idx, copy.length), 0, removed);
        this.sets = copy;
        void saveSets(this.sets);
        this.render();
      }
    );
  }

  private repeatSet(setId: string): void {
    const target = this.sets.find((s) => s.id === setId);
    if (!target) return;
    const ex = resolveExercise(target.exerciseId, this.customExercises);
    const copy = createWorkoutSet(target.exerciseId, target.reps, 'repeat', Date.now());
    this.commitNewSet(copy, ex);
    this.render();
  }

  private updateSetReps(setId: string, nextReps: number): void {
    const target = this.sets.find((s) => s.id === setId);
    if (!target) return;
    const safe = Math.max(1, Math.round(nextReps));
    this.sets = this.sets.map((s) => (s.id === setId ? { ...s, reps: safe } : s));
    void saveSets(this.sets);
    this.editingSetId = null;
    this.showToast(this.isEn() ? `Updated set to ${safe}` : `Đã cập nhật thành ${safe}`);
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
      this.restDates = hydrated.restDates;
      this.customTemplates = hydrated.customTemplates;
      this.settings = hydrated.settings;
      this.syncDefaultComparePhotos();

      if (this.settings.otaAutoCheck && this.settings.otaBaseUrl) {
        const res = await checkAndApplyOtaUpdate(this.settings.otaBaseUrl, undefined, {
          autoApply: false
        });
        if (res.message.startsWith('Có bản mới') && res.remoteVersion) {
          this.showToast(
            this.isEn()
              ? `Update v${res.remoteVersion} available`
              : `Có bản mới v${res.remoteVersion} — vào Cài đặt để cập nhật`
          );
        } else {
          this.showToast(this.isEn() ? 'Synced data & PR' : 'Đã làm mới dữ liệu & PR');
        }
      } else {
        this.showToast(this.isEn() ? 'Synced data & PR' : 'Đã làm mới dữ liệu & PR');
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
      label.textContent = heightPx >= 58 ? this.tr('pullRelease') : this.tr('pullHint');
    } else {
      label.textContent = this.tr('pullSyncing');
    }
  }

  private getRestRemainingSec(): number {
    if (this.restPausedRemainingSec !== null) return Math.max(0, this.restPausedRemainingSec);
    if (!this.restEndsAtMs) return 0;
    return Math.max(0, Math.ceil((this.restEndsAtMs - Date.now()) / 1000));
  }

  private startRestTimer(seconds: number): void {
    const safeSec = Math.max(5, seconds);
    this.restPausedRemainingSec = null;
    this.restEndsAtMs = Date.now() + safeSec * 1000;
    void saveRestEndsAt(this.restEndsAtMs);
    const ex = this.getActiveExercise();
    void scheduleRestTimerNotification(safeSec, ex.name);

    if (this.restInterval) clearInterval(this.restInterval);
    this.restInterval = setInterval(() => this.syncRestTimerTick(), 250);
    this.updateRestTimerDom();
  }

  private pauseOrResumeRestTimer(): void {
    if (this.restPausedRemainingSec !== null) {
      const rem = Math.max(5, this.restPausedRemainingSec);
      this.startRestTimer(rem);
      this.render();
      return;
    }
    const rem = this.getRestRemainingSec();
    if (rem <= 0) return;
    this.restPausedRemainingSec = rem;
    this.restEndsAtMs = null;
    void saveRestEndsAt(null);
    if (this.restInterval) {
      clearInterval(this.restInterval);
      this.restInterval = null;
    }
    void cancelRestTimerNotification();
    this.render();
  }

  private stopRestTimer(): void {
    this.restEndsAtMs = null;
    this.restPausedRemainingSec = null;
    void saveRestEndsAt(null);
    if (this.restInterval) {
      clearInterval(this.restInterval);
      this.restInterval = null;
    }
    void cancelRestTimerNotification();
    this.updateRestTimerDom();
  }

  private adjustRestTimer(deltaSec: number): void {
    const base = this.getRestRemainingSec();
    const nextRemaining = base + deltaSec;
    if (nextRemaining <= 0) {
      this.stopRestTimer();
      return;
    }
    if (this.restPausedRemainingSec !== null) {
      this.restPausedRemainingSec = nextRemaining;
      this.updateRestTimerDom();
      return;
    }
    this.startRestTimer(nextRemaining);
  }

  private syncRestTimerTick(): void {
    if (!this.restEndsAtMs) return;
    const remaining = this.getRestRemainingSec();
    if (remaining <= 0) {
      this.restEndsAtMs = null;
      this.restPausedRemainingSec = null;
      void saveRestEndsAt(null);
      if (this.restInterval) {
        clearInterval(this.restInterval);
        this.restInterval = null;
      }
      void playRepFeedback({
        sound: this.settings.soundEnabled,
        haptics: this.settings.hapticsEnabled,
        kind: 'save'
      });
      this.showToast(this.isEn() ? 'Rest finished! Next set!' : 'Hết giờ nghỉ! Vào hiệp tiếp');
    }
    this.updateRestTimerDom();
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
    this.pendingReps = 0;
    void playTapHaptic(this.settings.hapticsEnabled);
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
    this.root.querySelectorAll<HTMLButtonElement>('[data-action="save-set"]').forEach((btn) => {
      btn.disabled = this.pendingReps <= 0;
    });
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
      if (!this.photos.some((p) => p.id === this.beforePhotoId)) this.beforePhotoId = sortedAsc[0].id;
      if (!this.photos.some((p) => p.id === this.afterPhotoId)) {
        this.afterPhotoId = sortedAsc[sortedAsc.length - 1].id;
      }
    } else {
      this.beforePhotoId = '';
      this.afterPhotoId = '';
    }
    if (this.photos.length === 0) this.vaultActiveIndex = 0;
    else this.vaultActiveIndex = Math.max(0, Math.min(this.vaultActiveIndex, this.photos.length - 1));
  }

  private async hydrateVisibleVaultImages(): Promise<void> {
    if (this.activeTab !== 'vault' && !this.lightboxPhotoId) return;
    if (this.photos.length === 0) return;
    let updated = false;
    for (const p of this.photos) {
      if (this.photoSrcCache.has(p.id)) continue;
      const src = await loadVaultPhotoSrc(p);
      if (src) {
        this.photoSrcCache.set(p.id, src);
        updated = true;
      }
    }
    if (updated) {
      this.root.querySelectorAll<HTMLImageElement>('[data-photo-id]').forEach((img) => {
        const id = img.dataset.photoId;
        if (id && this.photoSrcCache.has(id)) img.src = this.photoSrcCache.get(id)!;
      });
    }
  }

  private async openVaultCamera(): Promise<void> {
    this.vaultNoteDraft = this.root.querySelector<HTMLInputElement>('#vault-note-input')?.value ?? '';
    if (!navigator.mediaDevices?.getUserMedia) {
      this.showToast(this.isEn() ? 'Camera unsupported' : 'Trình duyệt không hỗ trợ camera trực tiếp');
      return;
    }
    this.lastFocusBeforeModal = document.activeElement as HTMLElement | null;
    this.vaultCameraOpen = true;
    this.render();
    await this.startVaultCameraStream();
  }

  private async startVaultCameraStream(): Promise<void> {
    this.stopVaultStreamOnly();
    const acquireStream = async () => {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: { facingMode: this.vaultCameraFacing, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false
        });
      } catch {
        return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
    };

    try {
      let stream: MediaStream | null = null;
      let lastErr: unknown;
      for (const delayMs of [0, 200, 350, 500]) {
        if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
        if (!this.vaultCameraOpen) return;
        try {
          stream = await acquireStream();
          break;
        } catch (err) {
          lastErr = err;
          const name = err instanceof Error ? err.name : '';
          if (name === 'NotAllowedError' || name === 'SecurityError') throw err;
        }
      }
      if (!stream) throw lastErr ?? new Error('Camera unavailable');

      if (!this.vaultCameraOpen) {
        for (const track of stream.getTracks()) track.stop();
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
      this.showToast(
        this.isEn() ? 'Unable to open camera — check permissions' : 'Không thể mở camera — kiểm tra quyền Camera'
      );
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
        totalRepsThatDay: getTodayTotalReps(this.sets, Date.now(), undefined, this.customExercises)
      });
      this.photos = [entry, ...this.photos];
      this.vaultActiveIndex = 0;
      this.photoSrcCache.set(entry.id, compressed.dataUrl);
      this.syncDefaultComparePhotos();
      await savePhotos(this.photos);
      this.vaultNoteDraft = '';
      this.stopVaultCamera();
      void playRepFeedback({
        sound: this.settings.soundEnabled,
        haptics: this.settings.hapticsEnabled,
        kind: 'save'
      });
      this.showToast(this.isEn() ? 'Saved private photo inside app' : 'Đã lưu ảnh riêng tư trong app');
    } catch (err) {
      this.showToast(err instanceof Error ? err.message : 'Error');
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
        totalRepsThatDay: getTodayTotalReps(this.sets, Date.now(), undefined, this.customExercises)
      });
      this.photos = [entry, ...this.photos];
      this.vaultActiveIndex = 0;
      const loadedSrc = entry.inlineDataUrl ?? (await loadVaultPhotoSrc(entry));
      if (loadedSrc) this.photoSrcCache.set(entry.id, loadedSrc);
      this.syncDefaultComparePhotos();
      await savePhotos(this.photos);
      this.vaultNoteDraft = '';
      this.showToast(this.isEn() ? 'Imported photo privately' : 'Đã lưu ảnh nội bộ trong app');
    } catch (err) {
      this.showToast(err instanceof Error ? err.message : 'Error');
    } finally {
      this.vaultBusy = false;
      this.render();
    }
  }

  private async handleDeletePhotoConfirmed(photoId: string): Promise<void> {
    const target = this.photos.find((p) => p.id === photoId);
    if (!target) return;
    this.photos = this.photos.filter((p) => p.id !== photoId);
    this.photoSrcCache.delete(photoId);
    this.syncDefaultComparePhotos();
    await deleteVaultPhotoFile(target);
    await savePhotos(this.photos);
    this.showToast(this.isEn() ? 'Deleted photo' : 'Đã xóa ảnh check-in');
    this.render();
  }

  private async exportBackupFile(): Promise<void> {
    const portablePhotos: ProgressPhotoEntry[] = await Promise.all(
      this.photos.map(async (p) => {
        if (p.inlineDataUrl) return p;
        const src = this.photoSrcCache.get(p.id) || (await loadVaultPhotoSrc(p));
        return src ? { ...p, inlineDataUrl: src } : p;
      })
    );
    const json = buildBackupJson({
      sets: this.sets,
      customExercises: this.customExercises,
      aims: this.aims,
      photos: portablePhotos,
      restDates: this.restDates,
      customTemplates: this.customTemplates,
      settings: this.settings
    });
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gym-count-backup-${toLocalDateKey()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.showToast(this.isEn() ? 'Exported .json backup' : 'Đã xuất file backup .json');
  }

  private importBackupFile(file: File): void {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const raw = typeof reader.result === 'string' ? reader.result : '';
        const imported = parseBackupJson(raw);
        this.openConfirmDialog({
          title: this.isEn() ? 'Confirm Backup Restore' : 'Xác nhận khôi phục Backup',
          body: this.isEn()
            ? `Replace current data with ${imported.sets.length} sets and ${imported.photos.length} photos?`
            : `Ghi đè dữ liệu hiện tại bằng ${imported.sets.length} hiệp và ${imported.photos.length} ảnh?`,
          danger: true,
          onConfirm: async () => {
            this.sets = imported.sets;
            this.customExercises = imported.customExercises;
            this.aims = imported.aims;
            this.photos = imported.photos;
            this.restDates = imported.restDates;
            this.customTemplates = imported.customTemplates;
            this.settings = imported.settings;
            this.photoSrcCache.clear();
            this.syncDefaultComparePhotos();
            await Promise.all([
              saveSets(this.sets),
              saveCustomExercises(this.customExercises),
              saveAims(this.aims),
              savePhotos(this.photos),
              saveRestDates(this.restDates),
              saveCustomTemplates(this.customTemplates),
              saveSettings(this.settings),
              restoreVaultPhotoFiles(this.photos)
            ]);
            this.showToast(
              this.isEn()
                ? `Restored ${this.sets.length} sets & ${this.photos.length} photos`
                : `Đã khôi phục ${this.sets.length} hiệp & ${this.photos.length} ảnh`
            );
            this.render();
          }
        });
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Error reading backup JSON');
      }
    };
    reader.readAsText(file);
  }

  private renderHeader(): string {
    const todayReps = getTodayTotalReps(this.sets, Date.now(), undefined, this.customExercises);
    const streak = getWorkoutStreak(this.sets, Date.now(), this.restDates);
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
            <p class="brand-sub">100% Offline &bull; v${esc(getAppVersion())}</p>
          </div>
        </div>
        <div class="header-pills">
          <span class="stat-pill stat-pill--streak tabular" aria-label="Streak">${ICONS.flame} ${streak}d</span>
          <span class="stat-pill tabular" aria-label="Today reps">${todayReps}</span>
          <span class="stat-pill stat-pill--accent tabular" aria-label="PR">PR ${pr}</span>
        </div>
      </header>
      <div class="ptr-indicator" id="ptr-indicator" aria-hidden="true">
        <span class="ptr-spinner" id="ptr-spinner"></span>
        <span id="ptr-label">${esc(this.tr('pullHint'))}</span>
      </div>
    `;
  }

  private renderWorkoutTab(): string {
    const lang = this.settings.language;
    const todayKey = toLocalDateKey();
    const isRestToday = this.restDates.includes(todayKey);
    const groupExercises = getExercisesByGroup(this.activeGroup, this.customExercises);
    const activeEx = this.getActiveExercise();
    const todayTotalEx = getTodayTotalReps(this.sets, Date.now(), activeEx.id, this.customExercises);
    const aim = getExerciseAim(activeEx.id, this.aims, this.customExercises);
    const aimPct = Math.min(100, Math.round((todayTotalEx / Math.max(1, aim)) * 100));
    const ringRadius = 20;
    const ringCirc = 2 * Math.PI * ringRadius;
    const ringOffset = ringCirc * (1 - aimPct / 100);
    const prEx = getExercisePR(this.sets, activeEx.id);
    const currentPrIds = getCurrentPrSetIds(this.sets);
    const todaySets = getTodaySets(this.sets);
    const todayDoneExIds = new Set(todaySets.map((s) => s.exerciseId));
    const prevSession = getPreviousSessionSummary(this.sets, activeEx.id);
    const allTemplates = this.getAllTemplates();
    const activeTemplate = this.getActiveTemplate();
    const remaining = this.getRestRemainingSec();
    const isHold = activeEx.trackingType === 'hold';
    const unitLabel = isHold ? (this.isEn() ? 'sec' : 'giây') : 'reps';
    const unitShort = isHold ? 's' : '';
    const isPaused = this.restPausedRemainingSec !== null;

    return `
      <div class="tab-enter">
        <section class="template-bar" id="templates-bar" aria-label="Workout Templates and Rest Day">
          <div class="template-top-row">
            <span class="section-title" style="font-size:0.86rem">${ICONS.list} ${esc(this.tr('templatesTitle'))}</span>
            <div class="template-actions-inline">
              <button
                type="button"
                class="rest-day-btn ${isRestToday ? 'rest-day-btn--active' : ''}"
                id="btn-toggle-rest-today"
                aria-pressed="${isRestToday}"
              >
                ${ICONS.moon}
                <span>${esc(this.tr('restDayTodayBtn'))}</span>
              </button>
              <button type="button" class="chip-mini-btn" id="btn-open-templates-modal">
                ${ICONS.plus}
                <span>${esc(this.tr('templatesManageBtn'))}</span>
              </button>
            </div>
          </div>

          <div class="exercise-strip" role="listbox" aria-label="Routine Presets">
            ${allTemplates
              .map(
                (tpl) => `
              <button
                type="button"
                class="template-chip ${tpl.id === this.activeTemplateId ? 'template-chip--active' : ''}"
                data-template-id="${esc(tpl.id)}"
              >
                ${esc(this.getTemplateLabel(tpl))}
              </button>
            `
              )
              .join('')}
          </div>

          ${
            activeTemplate
              ? `<div class="routine-box" id="active-routine-box">
                  <div class="routine-steps">
                    ${activeTemplate.exerciseIds
                      .map((exId) => {
                        const rex = resolveExercise(exId, this.customExercises);
                        const done = todayDoneExIds.has(rex.id);
                        const active = rex.id === activeEx.id;
                        return `
                          <button
                            type="button"
                            class="routine-step ${done ? 'routine-step--done' : ''} ${active ? 'routine-step--active' : ''}"
                            data-routine-ex="${esc(rex.id)}"
                          >
                            ${done ? ICONS.check : ''}
                            <span>${esc(rex.name)}</span>
                          </button>
                        `;
                      })
                      .join('')}
                  </div>
                  <div class="routine-footer">
                    <button type="button" class="chip-mini-btn" id="btn-routine-exit">${esc(this.tr('templateExit'))}</button>
                    <button type="button" class="chip-mini-btn" id="btn-routine-next" style="background:var(--color-primary);color:var(--color-on-primary)">
                      <span>${esc(this.tr('templateNextEx'))}</span>
                      ${ICONS.chevronRight}
                    </button>
                  </div>
                </div>`
              : ''
          }
        </section>

        <section class="strip-stack" aria-label="${this.isEn() ? 'Muscle groups and exercises' : 'Nhóm cơ và bài tập'}">
          <div class="exercise-strip" role="tablist" aria-label="Muscle Groups">
            ${MUSCLE_GROUPS.map(
              (g) => `
              <button
                type="button"
                role="tab"
                aria-selected="${g.id === this.activeGroup}"
                class="group-pill ${g.id === this.activeGroup ? 'group-pill--active' : ''}"
                data-group-id="${g.id}"
              >
                ${esc(GROUP_LABELS[lang][g.id].short)}
              </button>
            `
            ).join('')}
          </div>

          <div class="exercise-strip" role="tablist" aria-label="Exercises">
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
              <span>${esc(this.tr('addExercise'))}</span>
            </button>
          </div>
        </section>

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
                ${
                  isRestToday
                    ? esc(this.tr('restDayActiveBadge'))
                    : aimPct >= 100
                      ? this.isEn()
                        ? 'Daily Aim completed!'
                        : 'Hoàn thành mục tiêu hôm nay!'
                      : this.isEn()
                        ? `${Math.max(0, aim - todayTotalEx)} ${unitLabel} left to Aim`
                        : `Còn ${Math.max(0, aim - todayTotalEx)} ${unitLabel} để đạt Aim`
                }
              </div>
            </div>
          </div>
          <button type="button" class="aim-edit-btn" id="btn-open-aim-modal">
            ${ICONS.target}
            <span>Aim</span>
          </button>
        </div>

        <section class="card" aria-label="Rep Counter & Form Guide">
          <div class="counter-top-meta">
            <div class="counter-exercise-label">${esc(activeEx.name)} &bull; ${esc(activeEx.subtitle)}</div>
            <button type="button" class="demo-trigger-btn" id="btn-open-demo-modal">
              ${ICONS.cube}
              <span>${esc(this.tr('viewDemo3d'))}</span>
            </button>
          </div>

          <div class="counter-display">
            ${
              activeEx.isCustom
                ? `<div class="custom-ex-actions">
                    <button type="button" class="chip-mini-btn" id="btn-edit-custom-ex">${ICONS.edit} ${esc(this.tr('editExercise'))}</button>
                    <button type="button" class="chip-mini-btn chip-mini-btn--danger" id="btn-delete-custom-ex">${ICONS.trash} ${esc(this.tr('deleteExercise'))}</button>
                  </div>`
                : ''
            }
            <div id="manual-rep-value" class="counter-number tabular" aria-live="polite">
              ${isHold ? formatClockMMSS(this.pendingReps) : this.pendingReps}
            </div>
            <div class="counter-sub tabular">
              ${this.isEn() ? 'Personal Record (PR)' : 'Kỷ lục cá nhân (PR)'}:
              <strong id="manual-pr-val">${prEx}${unitShort}</strong>${this.isEn() ? '/set' : '/hiệp'}
            </div>
            <div class="prev-session-pill tabular" id="prev-session-line">
              ${
                prevSession
                  ? `${esc(this.tr('prevSessionPrefix'))} (${esc(prevSession.dateLabel)}): ${prevSession.setsReps
                      .map((r) => `${r}${unitShort}`)
                      .join(' · ')}`
                  : esc(this.tr('noPrevSession'))
              }
            </div>
          </div>

          ${
            isHold
              ? `<div class="manual-grid">
                  <button type="button" class="btn-rep btn-rep--minus" data-delta="-5">-5s</button>
                  <button type="button" class="btn-rep btn-rep--plus" data-delta="10">+10s</button>
                  <button type="button" class="btn-rep btn-rep--plus" data-delta="30">+30s</button>
                  <button type="button" class="btn-rep btn-rep--plus" id="btn-toggle-manual-hold">
                    ${this.manualHoldRunning ? (this.isEn() ? 'Stop' : 'Dừng') : this.isEn() ? 'Start' : 'Chạy'}
                  </button>
                </div>`
              : `<div class="manual-grid">
                  <button type="button" class="btn-rep btn-rep--minus" data-delta="-1" aria-label="-1 rep">-1</button>
                  <button type="button" class="btn-rep btn-rep--plus" data-delta="1" aria-label="+1 rep">+1</button>
                  <button type="button" class="btn-rep btn-rep--plus" data-delta="5" aria-label="+5 reps">+5</button>
                  <button type="button" class="btn-rep btn-rep--plus" data-delta="10" aria-label="+10 reps">+10</button>
                </div>`
          }

          <button type="button" class="btn-primary-cta" data-action="save-set" ${this.pendingReps <= 0 ? 'disabled' : ''}>
            ${ICONS.check}
            <span>${esc(this.tr('saveSet'))}</span>
          </button>
        </section>

        <section class="card" aria-label="Rest Timer">
          <div class="section-header">
            <h2 class="section-title">${ICONS.timer} ${esc(this.tr('restTimerTitle'))}</h2>
            <span class="muted-text">${esc(this.tr('restTimerAuto'))}</span>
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
              <div class="muted-text">${
                isPaused ? (this.isEn() ? 'Paused' : 'Đang tạm dừng') : this.isEn() ? 'Counting down' : 'Đang đếm ngược nền'
              }</div>
              <div id="rest-clock-val" class="rest-clock tabular">${formatClockMMSS(remaining)}</div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="btn-secondary" data-rest-adjust="-30">-30s</button>
              <button type="button" class="btn-secondary" data-rest-adjust="-15">-15s</button>
              <button type="button" class="btn-secondary" data-rest-adjust="30">+30s</button>
              <button type="button" class="btn-secondary" id="btn-rest-pause">
                ${isPaused ? ICONS.play : ICONS.pause}
                <span>${isPaused ? esc(this.tr('restResume')) : esc(this.tr('restPause'))}</span>
              </button>
              <button type="button" class="btn-secondary" id="btn-rest-next" style="background:var(--color-accent);color:var(--color-on-accent)">
                ${esc(this.tr('restNext'))}
              </button>
            </div>
          </div>
        </section>

        <section class="card" aria-label="Today sets">
          <div class="section-header">
            <h2 class="section-title">${esc(this.tr('todaySetsTitle'))} (${todaySets.length})</h2>
            <span class="muted-text">${esc(this.tr('swipeHint'))}</span>
          </div>

          ${
            todaySets.length === 0
              ? `<p class="muted-text" style="margin:4px 0">${esc(this.tr('emptySets'))}</p>`
              : `<div class="sets-list">
                  ${todaySets
                    .map((s) => {
                      const ex = resolveExercise(s.exerciseId, this.customExercises);
                      const srcLabel =
                        s.source === 'repeat'
                          ? this.isEn()
                            ? 'Repeat'
                            : 'Lặp lại'
                          : this.isEn()
                            ? 'Manual'
                            : 'Thủ công';
                      const isPr = currentPrIds.has(s.id);
                      const u = ex.trackingType === 'hold' ? 's' : ' reps';
                      return `
                        <div class="swipe-row" data-set-id="${esc(s.id)}">
                          <div class="swipe-bg" aria-hidden="true">
                            <div class="swipe-action-bg swipe-action-bg--repeat">${ICONS.repeat}</div>
                            <div class="swipe-action-bg swipe-action-bg--delete">${ICONS.trash}</div>
                          </div>
                          <div class="swipe-front">
                            <div class="set-meta">
                              <span class="set-title">${esc(ex.name)}</span>
                              <span class="set-time tabular">
                                ${formatTimeHHMM(s.timestamp)} &bull; ${srcLabel}
                                ${isPr ? '<span class="pr-badge">PR</span>' : ''}
                              </span>
                            </div>
                            <div class="set-right">
                              <span class="set-reps-badge tabular">${s.reps}${u}</span>
                              <button type="button" class="icon-action-btn" data-edit-set-id="${esc(s.id)}" aria-label="Edit ${esc(ex.name)}">${ICONS.edit}</button>
                              <button type="button" class="icon-action-btn" data-repeat-id="${esc(s.id)}" aria-label="Repeat ${esc(ex.name)}">${ICONS.repeat}</button>
                              <button type="button" class="icon-action-btn icon-action-btn--danger" data-delete-id="${esc(s.id)}" aria-label="Delete ${esc(ex.name)}">${ICONS.trash}</button>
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
    const lang = this.settings.language;
    const todayReps = getTodayTotalReps(this.sets, Date.now(), undefined, this.customExercises);
    const todayHoldSec = getTodayTotalHoldSeconds(this.sets, Date.now(), this.customExercises);
    const streak = getWorkoutStreak(this.sets, Date.now(), this.restDates);
    const activeEx = this.getActiveExercise();
    const activePr = getExercisePR(this.sets, activeEx.id);
    const allExercises = this.getAllExercises();

    const filterExId =
      this.statsExerciseFilter !== 'all_reps' && this.statsExerciseFilter !== 'all_hold'
        ? this.statsExerciseFilter
        : undefined;
    const filterTracking: TrackingType =
      this.statsExerciseFilter === 'all_hold'
        ? 'hold'
        : filterExId
          ? resolveExercise(filterExId, this.customExercises).trackingType
          : 'reps';

    const series = getLast7DaysSeries(this.sets, Date.now(), filterExId, {
      customExercises: this.customExercises,
      trackingType: filterTracking,
      language: lang
    });

    const targetDate = new Date();
    targetDate.setDate(1);
    targetDate.setMonth(targetDate.getMonth() + this.heatmapMonthOffset);
    const hmYear = targetDate.getFullYear();
    const hmMonth = targetDate.getMonth();
    const hmLabel = `${String(hmMonth + 1).padStart(2, '0')}/${hmYear}`;
    const heatmap = getMonthlyHeatmap(this.sets, Date.now(), {
      year: hmYear,
      month: hmMonth,
      exerciseId: filterExId,
      customExercises: this.customExercises,
      trackingType: filterTracking,
      restDates: this.restDates
    });

    const maxVal = Math.max(10, ...series.map((p) => p.totalReps));
    const hasAnyData = series.some((p) => p.totalReps > 0);
    const todayKey = toLocalDateKey();
    const unit = filterTracking === 'hold' ? 's' : ' reps';
    const weekdays = getWeekdayLabels(lang);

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
            <span class="kpi-val tabular" style="color:var(--color-primary)">${todayReps}</span>
            <span class="kpi-lbl">${esc(this.tr('statsToday'))} (reps${todayHoldSec > 0 ? ` • ${todayHoldSec}s` : ''})</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-val tabular" style="color:#FDBA74">${streak}${this.isEn() ? 'd' : ' ngày'}</span>
            <span class="kpi-lbl">${esc(this.tr('statsStreak'))}</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-val tabular" style="color:#4ADE80">${activePr}${activeEx.trackingType === 'hold' ? 's' : ''}</span>
            <span class="kpi-lbl">PR ${esc(activeEx.name)}</span>
          </div>
        </div>

        <section class="card" aria-label="7 days chart">
          <div class="section-header">
            <h2 class="section-title">${esc(this.tr('stats7Days'))}</h2>
            <span class="muted-text tabular">${series.reduce((s, p) => s + p.totalReps, 0)}${unit}</span>
          </div>

          <select class="input-field" id="select-stats-exercise" aria-label="Filter exercise stats">
            <option value="all_reps" ${this.statsExerciseFilter === 'all_reps' ? 'selected' : ''}>${esc(this.tr('statsAllReps'))}</option>
            <option value="all_hold" ${this.statsExerciseFilter === 'all_hold' ? 'selected' : ''}>${
              this.isEn() ? 'All Hold Exercises (Seconds)' : 'Tất cả bài giữ tĩnh (Giây)'
            }</option>
            ${allExercises
              .map(
                (ex) =>
                  `<option value="${esc(ex.id)}" ${this.statsExerciseFilter === ex.id ? 'selected' : ''}>${esc(ex.name)} (${ex.trackingType === 'hold' ? 's' : 'reps'})</option>`
              )
              .join('')}
          </select>

          ${
            !hasAnyData
              ? `<p class="muted-text">${this.isEn() ? 'No data in the last 7 days for this filter.' : 'Chưa có dữ liệu trong 7 ngày qua cho mục này.'}</p>`
              : `<div class="chart-wrap">
                  <svg viewBox="0 0 ${svgW} ${svgH}" width="100%" role="img" aria-label="7 days bar chart">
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

        <section class="card" aria-label="Monthly calendar heatmap">
          <div class="section-header">
            <h2 class="section-title">${ICONS.flame} ${esc(this.tr('statsHeatmap'))} (${hmLabel})</h2>
            <div class="heatmap-nav">
              <button type="button" class="icon-action-btn" id="btn-heatmap-prev" aria-label="Previous month">${ICONS.chevronLeft}</button>
              <button type="button" class="icon-action-btn" id="btn-heatmap-next" ${this.heatmapMonthOffset >= 0 ? 'disabled' : ''} aria-label="Next month">${ICONS.chevronRight}</button>
            </div>
          </div>

          <div class="muted-text" style="margin:-4px 0 2px">${esc(this.tr('statsHeatmapHint'))}</div>

          <div class="heatmap-weekdays">
            ${weekdays.map((w) => `<span>${esc(w)}</span>`).join('')}
          </div>
          <div class="heatmap-grid">
            ${heatmap
              .map((cell) =>
                cell.isPad
                  ? '<div class="heat-cell heat-cell--pad" aria-hidden="true"></div>'
                  : `<button
                      type="button"
                      class="heat-cell heat-cell--btn heat-lvl-${cell.level} ${cell.isRestDay ? 'heat-cell--rest' : ''}"
                      data-heatmap-date="${esc(cell.dateKey)}"
                      title="${esc(cell.dateKey)}: ${cell.totalReps}${unit}"
                      aria-label="${esc(cell.dateKey)}: ${cell.totalReps}${unit}${cell.isRestDay ? ' (Rest Day)' : ''}"
                      style="${cell.dateKey === todayKey ? 'border:2px solid #F8FAFC;' : ''}"
                    >
                      ${cell.isRestDay ? '<span class="heat-rest-dot" aria-hidden="true"></span>' : ''}
                      <span class="tabular">${cell.dayOfMonth}</span>
                    </button>`
              )
              .join('')}
          </div>
        </section>

        <section class="card" aria-label="PR table">
          <div class="section-header">
            <h2 class="section-title">${ICONS.trophy} ${esc(this.tr('statsPrTable'))}</h2>
          </div>
          <div class="pr-list">
            ${allExercises
              .map((ex) => {
                const pr = getExercisePR(this.sets, ex.id);
                const todayEx = getTodayTotalReps(this.sets, Date.now(), ex.id, this.customExercises);
                const aim = getExerciseAim(ex.id, this.aims, this.customExercises);
                const u = ex.trackingType === 'hold' ? 's' : '';
                return `
                  <div class="pr-row">
                    <div>
                      <div style="font-weight:700">${esc(ex.name)}</div>
                      <div class="muted-text tabular">${this.isEn() ? 'Today' : 'Hôm nay'}: ${todayEx}/${aim}${u}</div>
                    </div>
                    <span class="set-reps-badge tabular">PR ${pr}${u}</span>
                  </div>
                `;
              })
              .join('')}
          </div>
        </section>

        <section class="card" aria-label="Offline Backup">
          <h2 class="section-title">${esc(this.tr('statsBackupTitle'))}</h2>
          <p class="muted-text" style="margin:0">${esc(this.tr('statsBackupDesc'))}</p>
          <div class="camera-actions-row">
            <button type="button" class="btn-secondary" id="btn-export-backup">
              ${ICONS.download}
              <span>${esc(this.tr('statsExport'))}</span>
            </button>
            <button type="button" class="btn-secondary" id="btn-import-backup">
              ${ICONS.upload}
              <span>${esc(this.tr('statsImport'))}</span>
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
        <section class="card" aria-label="Progress Photo Vault">
          <div class="section-header">
            <h2 class="section-title">${ICONS.vault} ${esc(this.tr('vaultTitle'))}</h2>
            <span class="muted-text tabular">${this.photos.length}</span>
          </div>
          <p class="muted-text" style="margin:0">${esc(this.tr('vaultDesc'))}</p>

          <label class="setting-field">
            <span class="setting-desc">${esc(this.tr('vaultNoteLabel'))}</span>
            <input type="text" maxlength="60" class="input-field" id="vault-note-input" value="${esc(this.vaultNoteDraft)}" placeholder="${esc(this.tr('vaultNotePlaceholder'))}" />
          </label>

          <div class="camera-actions-row">
            <button type="button" class="btn-primary-cta" id="btn-vault-camera" ${this.vaultBusy ? 'disabled' : ''}>
              ${ICONS.camera}
              <span>${esc(this.tr('vaultCapture'))}</span>
            </button>
            <button type="button" class="btn-secondary" id="btn-vault-import" ${this.vaultBusy ? 'disabled' : ''}>
              ${ICONS.upload}
              <span>${esc(this.tr('vaultImport'))}</span>
            </button>
          </div>
        </section>

        ${
          this.photos.length >= 2 && beforePhoto && afterPhoto
            ? `<section class="card" aria-label="Before and After">
                <div class="section-header">
                  <h2 class="section-title">${ICONS.sliders} ${esc(this.tr('vaultCompare'))}</h2>
                  <span class="muted-text tabular">${this.compareSplitPct}%</span>
                </div>

                <div class="camera-actions-row">
                  <label class="setting-field">
                    <span class="setting-desc">${this.isEn() ? 'Before' : 'Ngày Trước'}</span>
                    <select class="input-field" id="select-before-photo">
                      ${this.photos
                        .map(
                          (p) =>
                            `<option value="${esc(p.id)}" ${p.id === beforePhoto.id ? 'selected' : ''}>${esc(p.dateKey)}</option>`
                        )
                        .join('')}
                    </select>
                  </label>
                  <label class="setting-field">
                    <span class="setting-desc">${this.isEn() ? 'After' : 'Ngày Sau'}</span>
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
                  <img class="ba-img" data-photo-id="${esc(beforePhoto.id)}" src="${esc(beforeSrc)}" alt="Before ${esc(beforePhoto.dateKey)}" />
                  <div class="ba-after-wrap" id="ba-after-wrap">
                    <img class="ba-img" data-photo-id="${esc(afterPhoto.id)}" src="${esc(afterSrc)}" alt="After ${esc(afterPhoto.dateKey)}" />
                  </div>
                  <div class="ba-divider" id="ba-divider"><div class="ba-handle">${ICONS.sliders}</div></div>
                  <span class="ba-label ba-label--before">${this.isEn() ? 'Before' : 'Trước'}: ${esc(beforePhoto.dateKey)}</span>
                  <span class="ba-label ba-label--after">${this.isEn() ? 'After' : 'Sau'}: ${esc(afterPhoto.dateKey)}</span>
                </div>

                <label class="setting-field">
                  <span class="setting-desc">${this.isEn() ? 'Compare Slider' : 'Thanh trượt so sánh'}</span>
                  <input type="range" min="0" max="100" value="${this.compareSplitPct}" id="ba-range-slider" aria-label="Before After Slider" />
                </label>
              </section>`
            : ''
        }

        <section class="card" aria-label="Swipeable Progress Card Stack">
          <div class="section-header">
            <h2 class="section-title">${esc(this.tr('vaultStackTitle'))}</h2>
            <span class="muted-text">${this.photos.length > 0 ? esc(this.tr('vaultStackHint')) : ''}</span>
          </div>
          ${(() => {
            if (this.photos.length === 0) {
              return `<p class="muted-text" style="margin:0">${esc(this.tr('vaultEmpty'))}</p>`;
            }
            const total = this.photos.length;
            const activeIdx = Math.max(0, Math.min(this.vaultActiveIndex, total - 1));
            this.vaultActiveIndex = activeIdx;
            const stackSlices = [0, 1, 2]
              .map((offset) => ({ offset, photo: this.photos[activeIdx + offset] }))
              .filter((item): item is { offset: number; photo: ProgressPhotoEntry } => Boolean(item.photo));

            return `
              <div class="vault-deck-wrap">
                <div class="vault-deck" id="vault-card-deck">
                  ${stackSlices
                    .reverse()
                    .map(({ offset, photo }) => {
                      const cached = this.photoSrcCache.get(photo.id) ?? '';
                      return `
                        <article class="vault-card vault-card--pos-${offset}" data-vault-pos="${offset}" data-vault-id="${esc(photo.id)}">
                          <img class="vault-card-img" data-photo-id="${esc(photo.id)}" data-zoom-photo="${esc(photo.id)}" src="${esc(cached)}" alt="Progress ${esc(photo.dateKey)}" />
                          <div class="vault-card-actions">
                            <button type="button" class="vault-card-action-btn" data-edit-photo-note="${esc(photo.id)}" aria-label="Edit note ${esc(photo.dateKey)}">
                              ${ICONS.edit}
                            </button>
                            <button type="button" class="vault-card-action-btn vault-card-action-btn--danger" data-delete-photo="${esc(photo.id)}" aria-label="Delete photo ${esc(photo.dateKey)}">
                              ${ICONS.trash}
                            </button>
                          </div>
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
                  <button type="button" class="btn-secondary" id="btn-vault-prev" data-vault-nav="prev" ${activeIdx <= 0 ? 'disabled' : ''} aria-label="Previous photo">
                    ${ICONS.chevronLeft}
                    <span>${esc(this.tr('vaultPrev'))}</span>
                  </button>
                  <span class="vault-deck-counter tabular" id="vault-deck-counter">${activeIdx + 1} / ${total}</span>
                  <button type="button" class="btn-secondary" id="btn-vault-next" data-vault-nav="next" ${activeIdx >= total - 1 ? 'disabled' : ''} aria-label="Next photo">
                    <span>${esc(this.tr('vaultNext'))}</span>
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
        <section class="card" aria-label="Feedback and Display">
          <h2 class="section-title">${esc(this.tr('settingsFeedback'))}</h2>

          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-title">${esc(this.tr('settingsLanguage'))}</span>
              <span class="setting-desc">${esc(this.tr('settingsLanguageDesc'))}</span>
            </div>
            <div style="display:flex;gap:6px">
              <button type="button" class="rest-pill ${this.settings.language === 'vi' ? 'rest-pill--active' : ''}" data-set-lang="vi">VI</button>
              <button type="button" class="rest-pill ${this.settings.language === 'en' ? 'rest-pill--active' : ''}" data-set-lang="en">EN</button>
            </div>
          </div>

          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-title">${esc(this.tr('settingsSound'))}</span>
              <span class="setting-desc">${esc(this.tr('settingsSoundDesc'))}</span>
            </div>
            <button type="button" role="switch" aria-checked="${this.settings.soundEnabled}" aria-label="Toggle Sound" class="switch" data-toggle="soundEnabled">
              <span class="switch-knob"></span>
            </button>
          </div>

          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-title">${esc(this.tr('settingsHaptics'))}</span>
              <span class="setting-desc">${esc(this.tr('settingsHapticsDesc'))}</span>
            </div>
            <button type="button" role="switch" aria-checked="${this.settings.hapticsEnabled}" aria-label="Toggle Haptics" class="switch" data-toggle="hapticsEnabled">
              <span class="switch-knob"></span>
            </button>
          </div>

          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-title">${esc(this.tr('settingsAutoRest'))}</span>
              <span class="setting-desc">${esc(this.tr('settingsAutoRestDesc'))}</span>
            </div>
            <button type="button" role="switch" aria-checked="${this.settings.autoStartRestTimer}" aria-label="Toggle Auto Rest" class="switch" data-toggle="autoStartRestTimer">
              <span class="switch-knob"></span>
            </button>
          </div>

          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-title">${esc(this.tr('settingsWakeLock'))}</span>
              <span class="setting-desc">${esc(this.tr('settingsWakeLockDesc'))}</span>
            </div>
            <span class="pr-badge">Active</span>
          </div>
        </section>

        <section class="card" aria-label="Daily Notification">
          <h2 class="section-title">${ICONS.bell} ${esc(this.tr('settingsNotifyTitle'))}</h2>

          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-title">${esc(this.tr('settingsDailyReminder'))}</span>
              <span class="setting-desc">${esc(this.tr('settingsDailyReminderDesc'))}</span>
            </div>
            <button type="button" role="switch" aria-checked="${this.settings.dailyReminderEnabled}" aria-label="Toggle Daily Reminder" class="switch" data-toggle="dailyReminderEnabled">
              <span class="switch-knob"></span>
            </button>
          </div>

          <label class="setting-field">
            <span class="setting-desc">${esc(this.tr('settingsReminderTime'))}</span>
            <input type="time" class="input-field" id="input-reminder-time" value="${timeVal}" />
          </label>
        </section>

        <section class="card" aria-label="OTA Update">
          <div class="section-header">
            <h2 class="section-title">${esc(this.tr('settingsOtaTitle'))}</h2>
            <span class="stat-pill tabular">v${esc(version)}</span>
          </div>

          <div class="setting-row">
            <div class="setting-info">
              <span class="setting-title">${esc(this.tr('settingsOtaAuto'))}</span>
              <span class="setting-desc">${esc(this.tr('settingsOtaAutoDesc'))}</span>
            </div>
            <button type="button" role="switch" aria-checked="${this.settings.otaAutoCheck}" aria-label="Toggle OTA" class="switch" data-toggle="otaAutoCheck">
              <span class="switch-knob"></span>
            </button>
          </div>

          <label class="setting-field">
            <span class="setting-desc">${esc(this.tr('settingsOtaUrl'))}</span>
            <input type="url" class="input-field" id="input-ota-url" value="${esc(this.settings.otaBaseUrl)}" placeholder="https://username.github.io/repo/" />
          </label>

          <div class="muted-text" id="ota-status-line">${this.isEn() ? 'Status' : 'Trạng thái'}: ${esc(ota.lastStatus)}</div>

          <button type="button" class="btn-secondary" id="btn-check-ota" ${this.otaBusy ? 'disabled' : ''}>
            ${ICONS.refresh}
            <span>${this.otaBusy ? (this.isEn() ? 'Checking...' : 'Đang kiểm tra...') : esc(this.tr('settingsOtaCheckBtn'))}</span>
          </button>
        </section>

        <section class="card" aria-label="Reset App Data">
          <h2 class="section-title">${esc(this.tr('settingsDangerTitle'))}</h2>
          <button type="button" class="btn-danger" id="btn-reset-all-data">
            ${ICONS.trash}
            <span>${esc(this.tr('settingsResetBtn'))}</span>
          </button>
        </section>
      </div>
    `;
  }

  private renderModals(): string {
    if (this.confirmModal) {
      return `
        <div class="modal-backdrop" id="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="confirm-modal-title">
          <div class="modal-sheet">
            <div class="section-header">
              <h2 class="section-title" id="confirm-modal-title">${esc(this.confirmModal.title)}</h2>
              <button type="button" class="icon-action-btn" id="btn-close-modals" aria-label="Close">${ICONS.close}</button>
            </div>
            <p class="muted-text" style="margin:0">${esc(this.confirmModal.body)}</p>
            <div class="modal-actions-row">
              <button type="button" class="btn-secondary" id="btn-confirm-cancel">${esc(this.tr('confirmCancel'))}</button>
              <button type="button" class="${this.confirmModal.danger ? 'btn-danger' : 'btn-primary-cta'}" id="btn-confirm-proceed">
                ${esc(this.tr('confirmProceed'))}
              </button>
            </div>
          </div>
        </div>
      `;
    }

    if (this.demoModalOpen) {
      const ex = this.getActiveExercise();
      const cfg = getExerciseDemoConfig(ex.id, ex.muscleGroup);
      const cues = cfg.cues[this.settings.language];
      return `
        <div class="modal-backdrop" id="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="demo-modal-title">
          <div class="modal-sheet">
            <div class="section-header">
              <h2 class="section-title" id="demo-modal-title">${ICONS.cube} ${esc(ex.name)} &mdash; 3D</h2>
              <button type="button" class="icon-action-btn" id="btn-close-modals" aria-label="Close">${ICONS.close}</button>
            </div>

            <div class="demo-stage">
              <canvas id="demo-canvas" class="demo-canvas" width="320" height="250"></canvas>
              <div class="demo-drag-hint">${esc(this.tr('demoDragHint'))}</div>
            </div>

            <div class="demo-controls-row">
              <div class="demo-pill-group">
                <button type="button" class="chip-mini-btn" id="btn-demo-speed" style="${this.demoSpeed === 0.5 ? 'border-color:var(--color-primary);color:#FDBA74' : ''}">
                  ${this.demoSpeed === 0.5 ? esc(this.tr('demoSlow')) : esc(this.tr('demoNormal'))}
                </button>
                <button type="button" class="chip-mini-btn" id="btn-demo-play-pause">
                  ${this.demoPaused ? ICONS.play : ICONS.pause}
                  <span>${this.demoPaused ? esc(this.tr('demoPlay')) : esc(this.tr('demoPause'))}</span>
                </button>
              </div>

              <div class="demo-pill-group">
                <button type="button" class="chip-mini-btn" data-demo-view="three_quarter" style="${this.demoView === 'three_quarter' ? 'border-color:var(--color-primary);color:#FDBA74' : ''}">${esc(this.tr('demoView3q'))}</button>
                <button type="button" class="chip-mini-btn" data-demo-view="side" style="${this.demoView === 'side' ? 'border-color:var(--color-primary);color:#FDBA74' : ''}">${esc(this.tr('demoViewSide'))}</button>
                <button type="button" class="chip-mini-btn" data-demo-view="front" style="${this.demoView === 'front' ? 'border-color:var(--color-primary);color:#FDBA74' : ''}">${esc(this.tr('demoViewFront'))}</button>
              </div>
            </div>

            <div class="demo-cues-box">
              <div style="font-size:0.84rem;font-weight:800;color:var(--color-secondary)">${esc(cues.tempo)}</div>
              <div style="font-size:0.82rem"><strong>${esc(this.tr('demoPrimaryMuscles'))}:</strong> ${esc(cues.muscles)}</div>
              <div style="font-size:0.82rem;font-weight:700">${esc(this.tr('demoMistakes'))}:</div>
              <ul class="demo-mistake-list">
                ${cues.mistakes.map((m) => `<li>${esc(m)}</li>`).join('')}
              </ul>
            </div>
          </div>
        </div>
      `;
    }

    if (this.detailDateKey) {
      const dateKey = this.detailDateKey;
      const summary = getDailyWorkoutSummary(this.sets, dateKey, this.customExercises);
      const isRest = this.restDates.includes(dateKey);
      return `
        <div class="modal-backdrop" id="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="day-detail-title">
          <div class="modal-sheet">
            <div class="section-header">
              <h2 class="section-title" id="day-detail-title">${esc(this.tr('dayDetailTitle'))}: ${esc(formatDateKeyHuman(dateKey))}</h2>
              <button type="button" class="icon-action-btn" id="btn-close-modals" aria-label="Close">${ICONS.close}</button>
            </div>

            <div class="day-summary-kpis">
              <div class="kpi-card">
                <span class="kpi-val tabular" style="color:var(--color-primary)">${summary.totalReps}</span>
                <span class="kpi-lbl">Reps</span>
              </div>
              <div class="kpi-card">
                <span class="kpi-val tabular" style="color:#38BDF8">${summary.totalHoldSeconds}s</span>
                <span class="kpi-lbl">${this.isEn() ? 'Hold' : 'Giữ tĩnh'}</span>
              </div>
              <div class="kpi-card">
                <span class="kpi-val tabular" style="color:#4ADE80">${summary.setCount}</span>
                <span class="kpi-lbl">${this.isEn() ? 'Sets' : 'Hiệp'}</span>
              </div>
            </div>

            ${
              isRest
                ? `<div class="rest-day-btn rest-day-btn--active" style="justify-content:center;padding:8px 12px">
                    ${ICONS.moon}
                    <span>${esc(this.tr('dayDetailRestNote'))}</span>
                  </div>`
                : ''
            }

            ${
              summary.exercises.length === 0
                ? `<p class="muted-text" style="margin:2px 0">${esc(this.tr('dayDetailEmpty'))}</p>`
                : `<div class="day-ex-list">
                    ${summary.exercises
                      .map((grp) => {
                        const u = grp.exercise.trackingType === 'hold' ? 's' : '';
                        const breakdown = grp.sets.map((s) => `${s.reps}${u}`).join(' · ');
                        return `
                          <div class="day-ex-row">
                            <div>
                              <div style="font-weight:700;font-size:0.9rem">${esc(grp.exercise.name)}</div>
                              <div class="muted-text tabular">${grp.sets.length} ${this.isEn() ? 'sets' : 'hiệp'}: ${esc(breakdown)}</div>
                            </div>
                            <span class="set-reps-badge tabular">${grp.subtotal}${u || ' reps'}</span>
                          </div>
                        `;
                      })
                      .join('')}
                  </div>`
            }

            <button
              type="button"
              class="btn-secondary ${isRest ? 'rest-day-btn--active' : ''}"
              id="btn-toggle-rest-detail"
              data-rest-date="${esc(dateKey)}"
            >
              ${ICONS.moon}
              <span>${isRest ? esc(this.tr('restDayUnmarkAction')) : esc(this.tr('restDayMarkAction'))}</span>
            </button>
          </div>
        </div>
      `;
    }

    if (this.templateModalOpen) {
      const allEx = this.getAllExercises();
      return `
        <div class="modal-backdrop" id="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="template-modal-title">
          <form class="modal-sheet" id="template-form">
            <div class="section-header">
              <h2 class="section-title" id="template-modal-title">${esc(this.tr('templateCreateTitle'))}</h2>
              <button type="button" class="icon-action-btn" id="btn-close-modals" aria-label="Close">${ICONS.close}</button>
            </div>

            ${
              this.customTemplates.length > 0
                ? `<div class="day-ex-list" style="max-height:130px">
                    ${this.customTemplates
                      .map(
                        (tpl) => `
                        <div class="day-ex-row">
                          <div>
                            <div style="font-weight:700;font-size:0.88rem">${esc(tpl.name)}</div>
                            <div class="muted-text tabular">${tpl.exerciseIds.length} ${this.isEn() ? 'exercises' : 'bài tập'}</div>
                          </div>
                          <div style="display:flex;gap:6px">
                            <button type="button" class="chip-mini-btn" data-use-custom-tpl="${esc(tpl.id)}">${this.isEn() ? 'Start' : 'Chọn'}</button>
                            <button type="button" class="chip-mini-btn chip-mini-btn--danger" data-delete-custom-tpl="${esc(tpl.id)}" aria-label="Delete ${esc(tpl.name)}">${ICONS.trash}</button>
                          </div>
                        </div>
                      `
                      )
                      .join('')}
                  </div>`
                : ''
            }

            <label class="setting-field">
              <span class="setting-title">${esc(this.tr('templateNameLabel'))}</span>
              <input type="text" class="input-field" id="template-name-input" placeholder="e.g. Upper Calisthenics..." maxlength="36" />
            </label>

            <div class="setting-field">
              <span class="setting-title">${esc(this.tr('templateExercisesLabel'))}</span>
              <div class="template-ex-checklist">
                ${allEx
                  .map(
                    (ex) => `
                    <label class="template-ex-option">
                      <input type="checkbox" name="tpl-ex" value="${esc(ex.id)}" ${ex.id === this.activeExerciseId ? 'checked' : ''} />
                      <span>${esc(ex.name)}</span>
                    </label>
                  `
                  )
                  .join('')}
              </div>
            </div>

            ${this.templateModalError ? `<div class="error-text" role="alert">${esc(this.templateModalError)}</div>` : ''}

            <button type="submit" class="btn-primary-cta">
              ${ICONS.check}
              <span>${esc(this.tr('templateSaveBtn'))}</span>
            </button>
          </form>
        </div>
      `;
    }

    if (this.lightboxPhotoId) {
      const p = this.photos.find((item) => item.id === this.lightboxPhotoId);
      const src = p ? this.photoSrcCache.get(p.id) ?? '' : '';
      return `
        <div class="modal-backdrop" id="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="lightbox-title">
          <div class="lightbox-sheet">
            <div class="section-header">
              <h2 class="section-title tabular" id="lightbox-title">${p ? `${esc(p.dateKey)} • ${p.totalRepsThatDay} reps` : ''}</h2>
              <button type="button" class="icon-action-btn" id="btn-close-modals" aria-label="Close zoom">${ICONS.close}</button>
            </div>
            <img class="lightbox-img" data-photo-id="${esc(p?.id ?? '')}" src="${esc(src)}" alt="Zoomed progress photo" />
            ${p?.note ? `<div class="muted-text">${esc(p.note)}</div>` : ''}
          </div>
        </div>
      `;
    }

    if (this.editingPhotoNoteId) {
      const target = this.photos.find((p) => p.id === this.editingPhotoNoteId);
      return `
        <div class="modal-backdrop" id="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="edit-note-title">
          <form class="modal-sheet" id="edit-photo-note-form">
            <div class="section-header">
              <h2 class="section-title" id="edit-note-title">${this.isEn() ? 'Edit Photo Note' : 'Sửa ghi chú ảnh'}</h2>
              <button type="button" class="icon-action-btn" id="btn-close-modals" aria-label="Close">${ICONS.close}</button>
            </div>
            <label class="setting-field">
              <span class="setting-title">${esc(this.tr('vaultNoteLabel'))}</span>
              <input type="text" class="input-field" id="edit-photo-note-input" maxlength="60" value="${esc(target?.note ?? '')}" />
            </label>
            <button type="submit" class="btn-primary-cta">${ICONS.check} <span>${this.isEn() ? 'Save Note' : 'Lưu ghi chú'}</span></button>
          </form>
        </div>
      `;
    }

    if (this.editingSetId) {
      const targetSet = this.sets.find((s) => s.id === this.editingSetId);
      const ex = targetSet ? resolveExercise(targetSet.exerciseId, this.customExercises) : null;
      return `
        <div class="modal-backdrop" id="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="edit-set-title">
          <form class="modal-sheet" id="edit-set-form">
            <div class="section-header">
              <h2 class="section-title" id="edit-set-title">${this.isEn() ? 'Edit Set' : 'Sửa hiệp tập'}: ${esc(ex?.name ?? '')}</h2>
              <button type="button" class="icon-action-btn" id="btn-close-modals" aria-label="Close">${ICONS.close}</button>
            </div>
            <label class="setting-field">
              <span class="setting-title">${ex?.trackingType === 'hold' ? (this.isEn() ? 'Seconds' : 'Số giây') : 'Reps'}</span>
              <input type="number" min="1" max="5000" class="input-field" id="edit-set-reps-input" value="${targetSet?.reps ?? 1}" />
            </label>
            <button type="submit" class="btn-primary-cta">${ICONS.check} <span>${this.isEn() ? 'Update Set' : 'Cập nhật hiệp'}</span></button>
          </form>
        </div>
      `;
    }

    if (this.vaultCameraOpen) {
      return `
        <div class="modal-backdrop" id="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="vault-cam-title">
          <div class="modal-sheet">
            <div class="section-header">
              <h2 class="section-title" id="vault-cam-title">${ICONS.camera} ${this.isEn() ? 'Private Camera (App-Only)' : 'Chụp riêng tư (Lưu nội bộ)'}</h2>
              <button type="button" class="icon-action-btn" id="btn-close-modals" aria-label="Close camera">${ICONS.close}</button>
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
                <span>${esc(this.tr('flipCamera'))}</span>
              </button>
              <button type="button" class="btn-shutter" id="btn-vault-shutter" aria-label="Capture photo">
                ${ICONS.camera}
              </button>
              <button type="button" class="btn-secondary" id="btn-close-modals-alt">${esc(this.tr('confirmCancel'))}</button>
            </div>
          </div>
        </div>
      `;
    }

    if (this.customModalOpen) {
      const editingEx = this.editingCustomExerciseId
        ? this.customExercises.find((e) => e.id === this.editingCustomExerciseId)
        : null;
      return `
        <div class="modal-backdrop" id="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="custom-modal-title">
          <form class="modal-sheet" id="custom-exercise-form">
            <div class="section-header">
              <h2 class="section-title" id="custom-modal-title">${
                editingEx
                  ? this.isEn()
                    ? 'Edit Custom Exercise'
                    : 'Sửa bài tập tùy chỉnh'
                  : this.isEn()
                    ? 'Add Custom Exercise'
                    : 'Thêm bài tập tùy chỉnh'
              }</h2>
              <button type="button" class="icon-action-btn" id="btn-close-modals" aria-label="Close">${ICONS.close}</button>
            </div>

            <label class="setting-field">
              <span class="setting-title">${this.isEn() ? 'Exercise Name *' : 'Tên bài tập *'}</span>
              <input type="text" class="input-field" id="custom-name-input" value="${esc(editingEx?.name ?? '')}" placeholder="e.g. Bulgarian Split Squat..." maxlength="40" />
            </label>

            <label class="setting-field">
              <span class="setting-title">${this.isEn() ? 'Muscle Group' : 'Nhóm cơ'}</span>
              <select class="input-field" id="custom-group-select">
                ${MUSCLE_GROUPS.map(
                  (g) =>
                    `<option value="${g.id}" ${g.id === (editingEx?.muscleGroup ?? this.activeGroup) ? 'selected' : ''}>${esc(GROUP_LABELS[this.settings.language][g.id].name)}</option>`
                ).join('')}
              </select>
            </label>

            <label class="setting-field">
              <span class="setting-title">${this.isEn() ? 'Tracking Mode' : 'Kiểu đếm'}</span>
              <select class="input-field" id="custom-tracking-select">
                <option value="reps" ${(editingEx?.trackingType ?? 'reps') === 'reps' ? 'selected' : ''}>Reps</option>
                <option value="hold" ${editingEx?.trackingType === 'hold' ? 'selected' : ''}>Hold (Seconds)</option>
              </select>
            </label>

            ${this.customModalError ? `<div class="error-text" role="alert">${esc(this.customModalError)}</div>` : ''}

            <button type="submit" class="btn-primary-cta">
              ${editingEx ? ICONS.check : ICONS.plus}
              <span>${editingEx ? (this.isEn() ? 'Save Changes' : 'Lưu thay đổi') : this.isEn() ? 'Create Exercise' : 'Tạo bài tập'}</span>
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
              <h2 class="section-title" id="aim-modal-title">Daily Aim: ${esc(ex.name)}</h2>
              <button type="button" class="icon-action-btn" id="btn-close-modals" aria-label="Close">${ICONS.close}</button>
            </div>

            <div class="rest-presets">
              ${[20, 40, 60, 100, 150]
                .map(
                  (v) =>
                    `<button type="button" class="rest-pill tabular" data-aim-preset="${v}">${v}${ex.trackingType === 'hold' ? 's' : ''}</button>`
                )
                .join('')}
            </div>

            <label class="setting-field">
              <span class="setting-title">${this.isEn() ? 'Target amount' : 'Số lượng mục tiêu'} (${ex.trackingType === 'hold' ? 'sec' : 'reps'})</span>
              <input type="number" min="5" max="1000" class="input-field" id="aim-value-input" value="${currentAim}" />
            </label>

            <button type="submit" class="btn-primary-cta">
              ${ICONS.check}
              <span>${this.isEn() ? 'Save Daily Aim' : 'Lưu mục tiêu Aim'}</span>
            </button>
          </form>
        </div>
      `;
    }

    return '';
  }

  private mountDemoPlayerIfOpen(): void {
    this.disposeDemoPlayer();
    if (!this.demoModalOpen) return;
    const canvas = this.root.querySelector<HTMLCanvasElement>('#demo-canvas');
    if (!canvas) return;
    const ex = this.getActiveExercise();
    this.demoPlayer = new ExerciseDemoPlayer(canvas, ex.id, ex.muscleGroup);
    this.demoPlayer.setSpeed(this.demoSpeed);
    this.demoPlayer.setPaused(this.demoPaused);
    this.demoPlayer.setViewPreset(this.demoView);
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
        if (this.ptrRefreshing || this.hasOpenModal()) return;
        if (window.scrollY > 2) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest('.exercise-strip, .routine-steps, .ba-viewport, .swipe-front, .vault-deck')) return;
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
      if (pullDist >= 58) void this.triggerPullToRefresh();
      else this.updatePtrDom(0, false);
      pullDist = 0;
    };

    shell.addEventListener('touchend', endPull, { passive: true });
    shell.addEventListener('touchcancel', endPull, { passive: true });
  }

  private bindSwipeRows(): void {
    this.root.querySelectorAll<HTMLElement>('.swipe-row').forEach((row) => {
      const setId = row.dataset.setId;
      const front = row.querySelector<HTMLElement>('.swipe-front');
      if (!setId || !front) return;

      let startX = 0;
      let startY = 0;
      let dx = 0;
      let dragging = false;
      let lockedVertical = false;

      front.addEventListener('pointerdown', (e) => {
        if ((e.target as HTMLElement).closest('button') || e.clientX < 20) return;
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

    range.addEventListener('input', () => applySplit(Number.parseInt(range.value, 10)));
    let dragging = false;
    const updateFromPointer = (clientX: number) => {
      const rect = viewport.getBoundingClientRect();
      if (rect.width > 0) applySplit(((clientX - rect.left) / rect.width) * 100);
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
    let hasCapture = false;
    let lockedVertical = false;
    let swipeDone = false;
    let activePointerId = -1;

    activeCard.addEventListener('pointerdown', (e) => {
      if (swipeDone || (e.target as HTMLElement).closest('button') || e.clientX < 18) return;
      startX = e.clientX;
      startY = e.clientY;
      dx = 0;
      dragging = true;
      hasCapture = false;
      activePointerId = e.pointerId;
      lockedVertical = false;
    });

    activeCard.addEventListener('pointermove', (e) => {
      if (!dragging || lockedVertical || swipeDone) return;
      const moveX = e.clientX - startX;
      const moveY = e.clientY - startY;
      if (Math.abs(moveY) > 12 && Math.abs(moveY) > Math.abs(moveX)) {
        lockedVertical = true;
        activeCard.classList.remove('vault-card--dragging');
        activeCard.style.transform = '';
        return;
      }
      if (Math.abs(moveX) > 8) {
        if (!hasCapture) {
          hasCapture = true;
          activeCard.classList.add('vault-card--dragging');
          try {
            activeCard.setPointerCapture(activePointerId);
          } catch {
            // Pointer capture optional
          }
        }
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

    // Templates & Rest Day
    this.root.querySelectorAll<HTMLButtonElement>('[data-template-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.templateId) this.selectTemplate(btn.dataset.templateId);
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-routine-ex]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.routineEx) this.switchExercise(btn.dataset.routineEx);
      });
    });
    this.root.querySelector('#btn-routine-next')?.addEventListener('click', () => this.advanceTemplateExercise());
    this.root.querySelector('#btn-routine-exit')?.addEventListener('click', () => {
      this.activeTemplateId = null;
      this.render();
    });
    this.root.querySelector('#btn-open-templates-modal')?.addEventListener('click', (e) => {
      this.lastFocusBeforeModal = e.currentTarget as HTMLElement;
      this.templateModalOpen = true;
      this.templateModalError = '';
      this.render();
    });
    this.root.querySelector('#btn-toggle-rest-today')?.addEventListener('click', () => {
      this.toggleRestDate(toLocalDateKey());
    });

    // 3D Form Simulator Modal
    this.root.querySelector('#btn-open-demo-modal')?.addEventListener('click', (e) => {
      this.lastFocusBeforeModal = e.currentTarget as HTMLElement;
      this.demoModalOpen = true;
      this.demoPaused = false;
      this.demoSpeed = 1;
      this.demoView = 'three_quarter';
      this.render();
    });
    this.root.querySelector('#btn-demo-speed')?.addEventListener('click', (e) => {
      this.demoSpeed = this.demoSpeed === 1 ? 0.5 : 1;
      this.demoPlayer?.setSpeed(this.demoSpeed);
      const btn = e.currentTarget as HTMLButtonElement;
      btn.textContent = this.demoSpeed === 0.5 ? this.tr('demoSlow') : this.tr('demoNormal');
      btn.style.borderColor = this.demoSpeed === 0.5 ? 'var(--color-primary)' : '';
      btn.style.color = this.demoSpeed === 0.5 ? '#FDBA74' : '';
    });
    this.root.querySelector('#btn-demo-play-pause')?.addEventListener('click', (e) => {
      this.demoPaused = !this.demoPaused;
      this.demoPlayer?.setPaused(this.demoPaused);
      const btn = e.currentTarget as HTMLButtonElement;
      btn.innerHTML = `${this.demoPaused ? ICONS.play : ICONS.pause}<span>${esc(
        this.demoPaused ? this.tr('demoPlay') : this.tr('demoPause')
      )}</span>`;
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-demo-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const view = btn.dataset.demoView as DemoViewPreset | undefined;
        if (!view) return;
        this.demoView = view;
        this.demoPlayer?.setViewPreset(view);
        this.root.querySelectorAll<HTMLButtonElement>('[data-demo-view]').forEach((b) => {
          const active = b.dataset.demoView === view;
          b.style.borderColor = active ? 'var(--color-primary)' : '';
          b.style.color = active ? '#FDBA74' : '';
        });
      });
    });

    // Manual Counter
    this.root.querySelectorAll<HTMLButtonElement>('[data-delta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.adjustManualReps(Number.parseInt(btn.dataset.delta ?? '0', 10));
      });
    });
    this.root.querySelector('#btn-toggle-manual-hold')?.addEventListener('click', () => this.toggleManualHold());
    this.root.querySelectorAll<HTMLButtonElement>('[data-action="save-set"]').forEach((btn) => {
      btn.addEventListener('click', () => this.saveCurrentSet());
    });

    // Rest Timer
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
        this.adjustRestTimer(Number.parseInt(btn.dataset.restAdjust ?? '0', 10));
      });
    });
    this.root.querySelector('#btn-rest-pause')?.addEventListener('click', () => this.pauseOrResumeRestTimer());
    this.root.querySelector('#btn-rest-next')?.addEventListener('click', () => {
      this.stopRestTimer();
      this.showToast(this.isEn() ? 'Ready for next set!' : 'Sẵn sàng vào hiệp tiếp!');
    });

    // Today's Set CRUD
    this.root.querySelectorAll<HTMLButtonElement>('[data-edit-set-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.lastFocusBeforeModal = btn;
        this.editingSetId = btn.dataset.editSetId ?? null;
        this.render();
      });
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

    // Custom exercise add/edit/delete
    this.root.querySelector('#btn-open-custom-modal')?.addEventListener('click', (e) => {
      this.lastFocusBeforeModal = e.currentTarget as HTMLElement;
      this.editingCustomExerciseId = null;
      this.customModalOpen = true;
      this.customModalError = '';
      this.render();
    });
    this.root.querySelector('#btn-edit-custom-ex')?.addEventListener('click', (e) => {
      this.lastFocusBeforeModal = e.currentTarget as HTMLElement;
      this.editingCustomExerciseId = this.activeExerciseId;
      this.customModalOpen = true;
      this.customModalError = '';
      this.render();
    });
    this.root.querySelector('#btn-delete-custom-ex')?.addEventListener('click', () => {
      const ex = this.getActiveExercise();
      this.openConfirmDialog({
        title: this.isEn() ? 'Delete Custom Exercise' : 'Xóa bài tập tùy chỉnh',
        body: this.isEn() ? `Delete "${ex.name}" from your exercise list?` : `Xóa "${ex.name}" khỏi danh sách bài tập?`,
        danger: true,
        onConfirm: async () => {
          this.customExercises = this.customExercises.filter((item) => item.id !== ex.id);
          await saveCustomExercises(this.customExercises);
          this.activeExerciseId = BUILTIN_EXERCISES[0].id;
          this.activeGroup = BUILTIN_EXERCISES[0].muscleGroup;
          this.showToast(this.isEn() ? `Deleted "${ex.name}"` : `Đã xóa "${ex.name}"`);
          this.render();
        }
      });
    });

    this.root.querySelector('#btn-open-aim-modal')?.addEventListener('click', (e) => {
      this.lastFocusBeforeModal = e.currentTarget as HTMLElement;
      this.aimModalOpen = true;
      this.render();
    });

    // Modal handlers
    this.root.querySelector('#btn-close-modals')?.addEventListener('click', () => this.closeAllModals());
    this.root.querySelector('#btn-close-modals-alt')?.addEventListener('click', () => this.closeAllModals());
    this.root.querySelector('#modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) this.closeAllModals();
    });

    this.root.querySelector('#btn-confirm-cancel')?.addEventListener('click', () => this.closeAllModals());
    this.root.querySelector('#btn-confirm-proceed')?.addEventListener('click', () => {
      const handler = this.confirmModal?.onConfirm;
      this.confirmModal = null;
      this.render();
      if (handler) void handler();
    });

    this.root.querySelector('#btn-toggle-rest-detail')?.addEventListener('click', (e) => {
      const dk = (e.currentTarget as HTMLButtonElement).dataset.restDate;
      if (dk) this.toggleRestDate(dk);
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-use-custom-tpl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tid = btn.dataset.useCustomTpl;
        this.templateModalOpen = false;
        if (tid) this.selectTemplate(tid);
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-delete-custom-tpl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tid = btn.dataset.deleteCustomTpl;
        if (!tid) return;
        this.customTemplates = this.customTemplates.filter((item) => item.id !== tid);
        if (this.activeTemplateId === tid) this.activeTemplateId = null;
        void saveCustomTemplates(this.customTemplates);
        this.render();
      });
    });

    this.root.querySelector('#template-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = this.root.querySelector<HTMLInputElement>('#template-name-input')?.value.trim() ?? '';
      const selectedIds = Array.from(
        this.root.querySelectorAll<HTMLInputElement>('input[name="tpl-ex"]:checked')
      ).map((inp) => inp.value);

      if (!name) {
        this.templateModalError = this.isEn() ? 'Please enter a template name.' : 'Vui lòng nhập tên buổi tập mẫu.';
        this.render();
        return;
      }
      if (selectedIds.length === 0) {
        this.templateModalError = this.isEn() ? 'Select at least 1 exercise.' : 'Chọn ít nhất 1 bài tập.';
        this.render();
        return;
      }

      const newTpl: WorkoutTemplate = {
        id: `tpl_custom_${Date.now()}`,
        name,
        exerciseIds: selectedIds,
        isCustom: true
      };
      this.customTemplates = [...this.customTemplates, newTpl];
      void saveCustomTemplates(this.customTemplates);
      this.templateModalOpen = false;
      this.templateModalError = '';
      this.selectTemplate(newTpl.id);
      this.showToast(this.isEn() ? `Saved template "${name}"` : `Đã lưu mẫu "${name}"`);
    });

    this.root.querySelector('#edit-set-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!this.editingSetId) return;
      const val = Number.parseInt(
        this.root.querySelector<HTMLInputElement>('#edit-set-reps-input')?.value ?? '0',
        10
      );
      if (Number.isFinite(val) && val >= 1) this.updateSetReps(this.editingSetId, val);
    });

    this.root.querySelector('#edit-photo-note-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!this.editingPhotoNoteId) return;
      const nextNote = this.root.querySelector<HTMLInputElement>('#edit-photo-note-input')?.value.trim() ?? '';
      this.photos = this.photos.map((p) => {
        if (p.id !== this.editingPhotoNoteId) return p;
        if (!nextNote) {
          const { note: _removed, ...rest } = p;
          return rest;
        }
        return { ...p, note: nextNote };
      });
      this.editingPhotoNoteId = null;
      void savePhotos(this.photos);
      this.showToast(this.isEn() ? 'Updated photo note' : 'Đã cập nhật ghi chú ảnh');
      this.render();
    });

    this.root.querySelector('#custom-exercise-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = this.root.querySelector<HTMLInputElement>('#custom-name-input')?.value.trim() ?? '';
      if (!name) {
        this.customModalError = this.isEn() ? 'Please enter an exercise name.' : 'Vui lòng nhập tên bài tập.';
        this.render();
        return;
      }
      const group = (this.root.querySelector<HTMLSelectElement>('#custom-group-select')?.value ??
        this.activeGroup) as MuscleGroupId;
      const tracking = (this.root.querySelector<HTMLSelectElement>('#custom-tracking-select')?.value ??
        'reps') as TrackingType;

      if (this.editingCustomExerciseId) {
        this.customExercises = this.customExercises.map((ex) =>
          ex.id === this.editingCustomExerciseId
            ? {
                ...ex,
                name,
                subtitle: 'Custom',
                muscleGroup: group,
                trackingType: tracking
              }
            : ex
        );
        this.activeGroup = group;
        this.editingCustomExerciseId = null;
        this.customModalOpen = false;
        this.customModalError = '';
        void saveCustomExercises(this.customExercises);
        this.showToast(this.isEn() ? `Updated "${name}"` : `Đã cập nhật "${name}"`);
        this.render();
        return;
      }

      const newEx: ExerciseDefinition = {
        id: `custom_${Date.now()}`,
        name,
        subtitle: 'Custom',
        muscleGroup: group,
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
      this.showToast(this.isEn() ? `Created "${name}"` : `Đã thêm "${name}"`);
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
        this.showToast(this.isEn() ? 'Daily Aim updated' : 'Đã cập nhật mục tiêu Aim');
      }
      this.aimModalOpen = false;
      this.render();
    });

    // Stats & Heatmap controls
    this.root.querySelector<HTMLSelectElement>('#select-stats-exercise')?.addEventListener('change', (e) => {
      this.statsExerciseFilter = (e.target as HTMLSelectElement).value;
      this.render();
    });
    this.root.querySelector('#btn-heatmap-prev')?.addEventListener('click', () => {
      this.heatmapMonthOffset -= 1;
      this.render();
    });
    this.root.querySelector('#btn-heatmap-next')?.addEventListener('click', () => {
      if (this.heatmapMonthOffset < 0) {
        this.heatmapMonthOffset += 1;
        this.render();
      }
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-heatmap-date]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dk = btn.dataset.heatmapDate;
        if (!dk) return;
        this.lastFocusBeforeModal = btn;
        this.detailDateKey = dk;
        this.render();
      });
    });

    this.root.querySelector('#btn-export-backup')?.addEventListener('click', () => void this.exportBackupFile());
    this.root.querySelector('#btn-import-backup')?.addEventListener('click', () => {
      this.root.querySelector<HTMLInputElement>('#input-import-backup')?.click();
    });
    this.root.querySelector<HTMLInputElement>('#input-import-backup')?.addEventListener('change', (e) => {
      const inp = e.target as HTMLInputElement;
      const file = inp.files?.[0];
      inp.value = '';
      if (file) this.importBackupFile(file);
    });

    // Photo Vault
    this.root.querySelector('#btn-vault-camera')?.addEventListener('click', () => void this.openVaultCamera());
    this.root.querySelector('#btn-vault-import')?.addEventListener('click', () => void this.handleImportVaultFile());
    this.root.querySelector('#btn-vault-flip-cam')?.addEventListener('click', () => {
      this.vaultCameraFacing = this.vaultCameraFacing === 'environment' ? 'user' : 'environment';
      const vid = this.root.querySelector<HTMLVideoElement>('#vault-live-video');
      vid?.classList.toggle('camera-video--rear', this.vaultCameraFacing === 'environment');
      void this.startVaultCameraStream();
    });
    this.root.querySelector('#btn-vault-shutter')?.addEventListener('click', () => void this.captureVaultCameraPhoto());
    this.root.querySelectorAll<HTMLButtonElement>('[data-delete-photo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.dataset.deletePhoto;
        if (!pid) return;
        this.openConfirmDialog({
          title: this.isEn() ? 'Delete Photo' : 'Xóa ảnh check-in',
          body: this.isEn() ? 'Permanently delete this progress photo?' : 'Xóa vĩnh viễn ảnh tiến độ này khỏi Kho Ảnh?',
          danger: true,
          onConfirm: () => this.handleDeletePhotoConfirmed(pid)
        });
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-edit-photo-note]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.lastFocusBeforeModal = btn;
        this.editingPhotoNoteId = btn.dataset.editPhotoNote ?? null;
        this.render();
      });
    });
    this.root.querySelectorAll<HTMLImageElement>('[data-zoom-photo]').forEach((img) => {
      img.addEventListener('click', () => {
        this.lastFocusBeforeModal = img;
        this.lightboxPhotoId = img.dataset.zoomPhoto ?? null;
        this.render();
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
    this.root.querySelectorAll<HTMLButtonElement>('[data-set-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lang = btn.dataset.setLang === 'en' ? 'en' : 'vi';
        this.settings = { ...this.settings, language: lang };
        void saveSettings(this.settings);
        this.render();
      });
    });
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
    this.root.querySelector('#btn-reset-all-data')?.addEventListener('click', () => {
      this.openConfirmDialog({
        title: this.isEn() ? 'Reset All App Data' : 'Xóa toàn bộ dữ liệu',
        body: this.isEn()
          ? 'This clears all workout history, custom exercises, Aims, Rest Days, Templates, and Progress Vault photos.'
          : 'Hành động này sẽ xóa sạch toàn bộ lịch sử tập, bài tập tùy chỉnh, Aim, Ngày nghỉ, Buổi tập mẫu và Kho ảnh.',
        danger: true,
        onConfirm: async () => {
          for (const p of this.photos) await deleteVaultPhotoFile(p);
          await clearAllAppData();
          this.stopRestTimer();
          this.sets = [];
          this.customExercises = [];
          this.aims = {};
          this.photos = [];
          this.restDates = [];
          this.customTemplates = [];
          this.activeTemplateId = null;
          this.photoSrcCache.clear();
          this.vaultActiveIndex = 0;
          this.activeExerciseId = BUILTIN_EXERCISES[0].id;
          this.activeGroup = BUILTIN_EXERCISES[0].muscleGroup;
          this.showToast(this.isEn() ? 'All data reset' : 'Đã đặt lại toàn bộ dữ liệu');
          this.render();
        }
      });
    });

    this.bindPullToRefresh();
    this.bindSwipeRows();
    this.bindBeforeAfterSlider();
    this.bindVaultDeckSwipe();
  }

  public render(): void {
    document.documentElement.lang = this.settings.language;
    this.disposeDemoPlayer();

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
        <nav class="tab-bar" aria-label="Main Navigation">
          <button type="button" class="tab-btn ${this.activeTab === 'workout' ? 'tab-btn--active' : ''}" data-tab="workout" aria-current="${this.activeTab === 'workout' ? 'page' : 'false'}">
            ${ICONS.dumbbell}
            <span>${esc(this.tr('tabWorkout'))}</span>
          </button>
          <button type="button" class="tab-btn ${this.activeTab === 'stats' ? 'tab-btn--active' : ''}" data-tab="stats" aria-current="${this.activeTab === 'stats' ? 'page' : 'false'}">
            ${ICONS.chart}
            <span>${esc(this.tr('tabStats'))}</span>
          </button>
          <button type="button" class="tab-btn ${this.activeTab === 'vault' ? 'tab-btn--active' : ''}" data-tab="vault" aria-current="${this.activeTab === 'vault' ? 'page' : 'false'}">
            ${ICONS.vault}
            <span>${esc(this.tr('tabVault'))}</span>
          </button>
          <button type="button" class="tab-btn ${this.activeTab === 'settings' ? 'tab-btn--active' : ''}" data-tab="settings" aria-current="${this.activeTab === 'settings' ? 'page' : 'false'}">
            ${ICONS.settings}
            <span>${esc(this.tr('tabSettings'))}</span>
          </button>
        </nav>
        ${this.renderModals()}
        <div id="app-toast" class="toast ${this.toastMessage ? '' : 'hidden'}" role="status" aria-live="polite"></div>
      </div>
    `;

    this.syncToastDom();
    if (this.demoModalOpen) {
      this.mountDemoPlayerIfOpen();
    } else if (this.activeTab === 'vault' || this.lightboxPhotoId) {
      void this.hydrateVisibleVaultImages();
    }
    this.bindEvents();

    // Auto-focus first control inside open modal for WCAG keyboard/screen-reader focus containment
    if (this.hasOpenModal()) {
      const firstInput = this.root.querySelector<HTMLElement>(
        '#modal-backdrop input:not([disabled]), #modal-backdrop button:not([disabled])'
      );
      firstInput?.focus();
    }
  }
}

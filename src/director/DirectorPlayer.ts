import {
  CHAPTER_SCRIPTS,
  evaluateDirectorAt,
  getChapterScript,
  resolveGlobalTime,
} from './directorScript';
import type { ChapterId, EvaluatedDirectorFrame, SavedTourProgress } from './DirectorTypes';
import type { RandomWalkCheckpoint, RandomWalkEngine } from '../physics/randomWalkEngine';
import type { AppState } from '../state/types';

const STORAGE_KEY = 'semi_tour_progress_v1';

export class DirectorPlayer {
  private active = false;
  private continuous = false;
  isContinuous(){ return this.continuous; }
  private playing = false;
  private pausedByTakeover = false;
  private chapterId: ChapterId = 'prologue';
  private localTimeSec = 0;
  private playbackRate = 1.0;
  private savedExperimentCopy: AppState | null = null;
  private checkpoints = new Map<string, RandomWalkCheckpoint[]>();
  private lastSavedWallMs = 0;

  isActive(): boolean {
    return this.active;
  }

  isPlaying(): boolean {
    return this.active && this.playing && !this.pausedByTakeover;
  }

  isTakenOver(): boolean {
    return this.active && this.pausedByTakeover;
  }

  getCurrentChapterId(): ChapterId {
    return this.chapterId;
  }

  getLocalTimeSec(): number {
    return this.localTimeSec;
  }

  getSavedExperimentCopy(): AppState | null {
    return this.savedExperimentCopy;
  }

  start(chapterId: ChapterId = 'prologue', localTimeSec = 0, continuous = chapterId === 'prologue'): EvaluatedDirectorFrame {
    this.continuous = continuous;
    this.savedExperimentCopy = null;
    this.active = true;
    this.playing = true;
    this.pausedByTakeover = false;
    this.chapterId = chapterId;
    this.localTimeSec = Math.max(0, Math.min(getChapterScript(chapterId).durationSec, localTimeSec));
    this.persistProgress(true);
    return this.getFrame();
  }

  stop(): void {
    this.active = false;
    this.playing = false;
    this.pausedByTakeover = false;
  }

  togglePlay(): boolean {
    if (!this.active) return false;
    if (this.pausedByTakeover) {
      this.resumeFromTakeover();
      return true;
    }
    this.playing = !this.playing;
    return this.playing;
  }

  pause(): void {
    this.playing = false;
  }

  resume(): void {
    if (!this.active) return;
    this.pausedByTakeover = false;
    this.playing = true;
  }

  triggerTakeover(userState: AppState): void {
    if (!this.active || this.pausedByTakeover) return;
    this.pausedByTakeover = true;
    this.playing = false;
    this.savedExperimentCopy = structuredClone(userState);
  }

  resumeFromTakeover(): EvaluatedDirectorFrame {
    this.pausedByTakeover = false;
    this.playing = true;
    return this.getFrame();
  }

  leaveInExperiment(): AppState | null {
    const copy = this.savedExperimentCopy;
    this.stop();
    return copy;
  }

  seek(chapterId: ChapterId, localTimeSec: number): EvaluatedDirectorFrame {
    const ch = getChapterScript(chapterId);
    this.chapterId = ch.id;
    this.localTimeSec = Math.max(0, Math.min(ch.durationSec, localTimeSec));
    this.persistProgress(true);
    return this.getFrame();
  }

  seekGlobal(globalSec: number): EvaluatedDirectorFrame {
    const r = resolveGlobalTime(globalSec);
    return this.seek(r.chapterId, r.localTimeSec);
  }

  stepCue(delta: 1 | -1): EvaluatedDirectorFrame {
    const ch = getChapterScript(this.chapterId);
    const curIdx = ch.cues.findIndex((c) => this.localTimeSec >= c.startSec && this.localTimeSec < c.endSec);
    const idx = curIdx >= 0 ? curIdx : ch.cues.length - 1;
    const targetIdx = idx + delta;
    if (targetIdx >= 0 && targetIdx < ch.cues.length) {
      return this.seek(ch.id, ch.cues[targetIdx].startSec);
    }
    if (!this.continuous) return this.getFrame();
    const chIdx = CHAPTER_SCRIPTS.findIndex((c) => c.id === ch.id);
    if (delta > 0 && chIdx < CHAPTER_SCRIPTS.length - 1) {
      return this.seek(CHAPTER_SCRIPTS[chIdx + 1].id, 0);
    }
    if (delta < 0 && chIdx > 0) {
      const prev = CHAPTER_SCRIPTS[chIdx - 1];
      return this.seek(prev.id, prev.cues[prev.cues.length - 1].startSec);
    }
    return this.getFrame();
  }

  tick(dtSec: number, speed=1): { frame: EvaluatedDirectorFrame; chapterChanged: boolean; finished: boolean } {
    if (!this.isPlaying()) {
      return { frame: this.getFrame(), chapterChanged: false, finished: false };
    }
    const ch = getChapterScript(this.chapterId);
    let nextT = this.localTimeSec + Math.max(0, Math.min(0.1, dtSec)) * this.playbackRate * speed;
    let chapterChanged = false;
    let finished = false;
    if (nextT >= ch.durationSec) {
      const chIdx = CHAPTER_SCRIPTS.findIndex((c) => c.id === ch.id);
      if (this.continuous && chIdx < CHAPTER_SCRIPTS.length - 1) {
        this.chapterId = CHAPTER_SCRIPTS[chIdx + 1].id;
        this.localTimeSec = nextT - ch.durationSec;
        chapterChanged = true;
      } else {
        this.localTimeSec = ch.durationSec;
        this.playing = false;
        finished = true;
      }
    } else {
      this.localTimeSec = nextT;
    }
    this.persistProgress(false);
    return { frame: this.getFrame(), chapterChanged, finished };
  }

  getFrame(): EvaluatedDirectorFrame {
    return evaluateDirectorAt(this.chapterId, this.localTimeSec);
  }

  /**
   * Deterministic RandomWalk checkpoint sync:
   * Given target time `tSec` in a random-walk chapter (e.g. 'transport'), restores the nearest
   * checkpoint <= tSec (or resets to deterministic seed at t = 0) and advances in fixed 0.05 s steps.
   */
  syncRandomWalkAt(
    engine: RandomWalkEngine,
    chapterId: ChapterId,
    tSec: number,
    applyAtTime: (simT: number, engine: RandomWalkEngine, forceReset: boolean) => void
  ): void {
    const key = chapterId;
    let list = this.checkpoints.get(key);
    if (!list) {
      list = [];
      this.checkpoints.set(key, list);
    }

    // Find latest cached checkpoint at or before tSec
    let best: RandomWalkCheckpoint | null = null;
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].directorTime <= tSec + 1e-6) {
        best = list[i];
        break;
      }
    }

    const fixedDt = 0.05;
    let curT = 0;
    if (best) {
      engine.restoreCheckpoint(best);
      curT = best.directorTime;
    } else {
      const chIdx = CHAPTER_SCRIPTS.findIndex((c) => c.id === chapterId);
      engine.reseed(20260401 + Math.max(0, chIdx) * 997);
      applyAtTime(0, engine, true);
      curT = 0;
      list.push(engine.captureCheckpoint(0));
    }

    let nextCpAt = Math.floor(curT) + 1;
    while (curT + 1e-6 < tSec) {
      const step = Math.min(fixedDt, tSec - curT);
      applyAtTime(curT + step, engine, false);
      engine.step(step);
      curT += step;
      if (curT + 1e-6 >= nextCpAt) {
        // Store at most 1 checkpoint per integer second
        if (!list.some((cp) => Math.abs(cp.directorTime - nextCpAt) < 0.05)) {
          list.push(engine.captureCheckpoint(curT));
          list.sort((a, b) => a.directorTime - b.directorTime);
        }
        nextCpAt += 1;
      }
    }
  }

  clearCheckpoints(): void {
    this.checkpoints.clear();
  }

  private persistProgress(force: boolean): void {
    if (!this.continuous) return;
    if (typeof localStorage === 'undefined') return;
    const now = Date.now();
    if (!force && now - this.lastSavedWallMs < 1500) return;
    this.lastSavedWallMs = now;
    const data: SavedTourProgress = {
      chapterId: this.chapterId,
      localTimeSec: this.localTimeSec,
      updatedAt: now,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // ignore storage quota errors
    }
  }

  static loadSavedProgress(): SavedTourProgress | null {
    if (typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SavedTourProgress;
      if (!parsed || typeof parsed.chapterId !== 'string' || typeof parsed.localTimeSec !== 'number') return null;
      return parsed;
    } catch {
      return null;
    }
  }

  static formatClock(sec: number): string {
    const s = Math.max(0, Math.floor(sec));
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  }
}

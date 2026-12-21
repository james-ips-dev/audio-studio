import { expandChordNotes, type ModulizerProject } from '../types';
import type { ModulationEngine } from './ModulationEngine';
import type { ModulizerAudioEngine } from './ModulizerAudioEngine';

export interface SchedulerCallbacks {
  onStepChange: (stepIndex: number) => void;
  onPatternCommit?: (patternId: ModulizerProject['activePatternId']) => void;
  onSongBlockChange?: (blockIndex: number) => void;
  onPlaybackEnd?: () => void;
}

const LOOKAHEAD_SEC = 0.1; // Schedule 100ms ahead
const INTERVAL_MS = 25; // Timer poll rate
const MOD_TICK_MS = 33; // ~30Hz continuous CV modulation

export class ModularScheduler {
  private engine: ModulizerAudioEngine;
  private modEngine: ModulationEngine | null;
  private getProject: () => ModulizerProject;
  private callbacks: SchedulerCallbacks;

  private timerId: number | null = null;
  private modTimerId: number | null = null;
  private isPlaying = false;
  private currentStep = 0;
  private songBlockIndex = 0;
  private songBlockRepeat = 0;
  private nextNoteTime = 0;
  private pendingTimeouts: number[] = [];

  constructor(
    engine: ModulizerAudioEngine,
    getProject: () => ModulizerProject,
    callbacks: SchedulerCallbacks,
    modEngine?: ModulationEngine
  ) {
    this.engine = engine;
    this.modEngine = modEngine ?? null;
    this.getProject = getProject;
    this.callbacks = callbacks;
  }

  public get playing(): boolean {
    return this.isPlaying;
  }

  public async start(): Promise<void> {
    if (this.isPlaying) return;
    const project = this.getProject();
    const ctx = await this.engine.ensureStarted(project);

    this.isPlaying = true;
    this.currentStep = 0;
    this.songBlockIndex = 0;
    this.songBlockRepeat = 0;
    this.nextNoteTime = ctx.currentTime + 0.04;

    if (project.playbackMode === 'song' && project.songTimeline.length > 0) {
      this.callbacks.onSongBlockChange?.(0);
    }

    this.timerId = window.setInterval(() => {
      this.scheduleAhead();
    }, INTERVAL_MS);

    if (this.modEngine) {
      this.modTimerId = window.setInterval(() => {
        if (!this.isPlaying || !this.modEngine) return;
        this.modEngine.applyContinuousModulation(
          this.getProject(),
          this.engine,
          performance.now() / 1000
        );
      }, MOD_TICK_MS);
    }
  }

  public stop(): void {
    this.isPlaying = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.modTimerId !== null) {
      window.clearInterval(this.modTimerId);
      this.modTimerId = null;
    }
    this.pendingTimeouts.forEach((id) => window.clearTimeout(id));
    this.pendingTimeouts = [];
    this.callbacks.onStepChange(-1);
    this.callbacks.onSongBlockChange?.(-1);
  }

  public clampStep(totalSteps: number): void {
    if (totalSteps > 0 && this.currentStep >= totalSteps) {
      this.currentStep = this.currentStep % totalSteps;
    }
  }

  private resolveCurrentPatternId(project: ModulizerProject): {
    patternId: ModulizerProject['activePatternId'];
    mutedTracks: number[];
  } {
    if (project.playbackMode === 'song' && project.songTimeline.length > 0) {
      const idx = Math.min(this.songBlockIndex, project.songTimeline.length - 1);
      const block = project.songTimeline[idx];
      if (block) {
        return { patternId: block.patternId, mutedTracks: block.mutedTracks };
      }
    }
    return { patternId: project.activePatternId, mutedTracks: [] };
  }

  private scheduleAhead(): void {
    const ctx = this.engine.audioContext;
    if (!ctx || !this.isPlaying) return;

    while (this.nextNoteTime < ctx.currentTime + LOOKAHEAD_SEC) {
      const project = this.getProject();
      const { patternId, mutedTracks } = this.resolveCurrentPatternId(project);
      const pattern = project.patterns[patternId];
      if (!pattern) break;

      const totalSteps = pattern.bars * 16;
      const stepInPattern = this.currentStep % totalSteps;

      this.scheduleStep(project, patternId, mutedTracks, stepInPattern, this.nextNoteTime);

      // Compute UI step callback timing
      const delayMs = Math.max(0, (this.nextNoteTime - ctx.currentTime) * 1000);
      const stepForUi = stepInPattern;
      const tid = window.setTimeout(() => {
        if (this.isPlaying) {
          this.callbacks.onStepChange(stepForUi);
        }
      }, delayMs);
      this.pendingTimeouts.push(tid);
      if (this.pendingTimeouts.length > 64) {
        this.pendingTimeouts.shift();
      }

      // Advance clock with 16th-note swing
      const baseSixteenthSec = 60 / Math.max(40, Math.min(240, project.bpm)) / 4;
      const swingAmt = Math.max(0, Math.min(75, project.swing)) / 100;
      const isOddStep = stepInPattern % 2 === 1;
      const stepDuration = isOddStep
        ? baseSixteenthSec * (1 - swingAmt * 0.45)
        : baseSixteenthSec * (1 + swingAmt * 0.45);

      this.nextNoteTime += stepDuration;
      const nextStep = stepInPattern + 1;

      if (project.playbackMode === 'song' && project.songTimeline.length > 0) {
        if (nextStep >= totalSteps) {
          this.currentStep = 0;
          const activeBlock = project.songTimeline[this.songBlockIndex];
          const repeats = activeBlock?.repeats ?? 1;
          this.songBlockRepeat++;
          if (this.songBlockRepeat >= repeats) {
            this.songBlockRepeat = 0;
            this.songBlockIndex++;
            if (this.songBlockIndex >= project.songTimeline.length) {
              if (project.songLoop) {
                this.songBlockIndex = 0;
              } else {
                this.stop();
                this.callbacks.onPlaybackEnd?.();
                break;
              }
            }
            const nextBlockIdx = this.songBlockIndex;
            const nextBlock = project.songTimeline[nextBlockIdx];
            window.setTimeout(() => {
              if (this.isPlaying) {
                this.callbacks.onSongBlockChange?.(nextBlockIdx);
                if (nextBlock) this.callbacks.onPatternCommit?.(nextBlock.patternId);
              }
            }, delayMs);
          }
        } else {
          this.currentStep = nextStep;
        }
      } else {
        this.currentStep = nextStep % totalSteps;

        // Quantized pattern launch commit in pattern mode
        if (project.queuedPatternId && project.queuedPatternId !== project.activePatternId) {
          const q = project.launchQuantize;
          const shouldCommit =
            q === 'immediate' ||
            (q === '1-beat' && this.currentStep % 4 === 0) ||
            (q === '1-bar' && this.currentStep % 16 === 0) ||
            (q === '2-bars' && this.currentStep % 32 === 0);

          if (shouldCommit) {
            const targetId = project.queuedPatternId;
            this.callbacks.onPatternCommit?.(targetId);
          }
        }
      }
    }
  }

  private scheduleStep(
    project: ModulizerProject,
    patternId: ModulizerProject['activePatternId'],
    mutedTracks: number[],
    stepIndex: number,
    time: number
  ): void {
    const pattern = project.patterns[patternId];
    if (!pattern) return;

    const anySolo = project.tracks.some((t) => t.mixer.solo);
    const sixteenthSec = 60 / Math.max(40, Math.min(240, project.bpm)) / 4;
    const nowPerfSec = performance.now() / 1000;
    this.modEngine?.advanceStepClock(stepIndex);

    for (let t = 0; t < 8; t++) {
      if (mutedTracks.includes(t)) continue;
      const track = project.tracks[t];
      if (!track) continue;

      const audible = anySolo ? track.mixer.solo : !track.mixer.mute;
      if (!audible) continue;

      // In LIVE (pattern) mode, each track can pull its part from any pattern slot independently (null = stopped)
      let trackPatternId: ModulizerProject['activePatternId'] | null = patternId;
      if (project.playbackMode === 'pattern' && project.activeTrackPatterns) {
        trackPatternId = project.activeTrackPatterns[t] ?? null;
      }
      if (!trackPatternId) continue;
      const trackPattern = project.patterns[trackPatternId] ?? pattern;
      const trackTotalSteps = trackPattern.bars * 16;
      const seq = trackPattern.tracks[t];
      if (!seq) continue;

      const step = seq.steps[stepIndex % trackTotalSteps];
      if (!step || !step.active) continue;

      this.modEngine?.notifyTrigger(t, step.pitch, step.velocity, nowPerfSec);
      const overrides = this.modEngine
        ? this.modEngine.evaluateVoiceOverrides(project, t, {
            stepIndex,
            pitch: step.pitch,
            velocity: step.velocity,
            timeSec: nowPerfSec,
          })
        : undefined;

      const gateSec = Math.max(0.03, step.gate * sixteenthSec);
      const chordNotes =
        !track.isDrum && step.chord && step.chord !== 'none'
          ? expandChordNotes(
              step.pitch,
              step.chord,
              project.rootNote ?? 0,
              project.scaleId ?? 'minor'
            )
          : [step.pitch];
      const chordVelScale = chordNotes.length > 1 ? 0.68 : 1;

      for (const midi of chordNotes) {
        this.engine.triggerStepNote(
          t,
          midi,
          step.velocity * chordVelScale,
          gateSec,
          time,
          overrides
        );
      }
    }
  }
}

import type { ArpState, StepNoteEvent } from '../state/types';
import { parseNoteToMidi } from './grooveboxAdapter';

export interface ScheduledArpTrigger {
  midiNote: number;
  offsetSec: number;
  gateSec: number;
  velocity: number;
}

/**
 * Step-synced Arpeggiator locked to the 16-step bar lookahead clock.
 * Supports up / down / upDown / random directions, 1-3 octave range, and 8n / 16n / 32n rates.
 */
export class StepArpeggiator {
  private cursor: number = 0;

  public reset(): void {
    this.cursor = 0;
  }

  public computeTriggersForStep(
    step: number,
    stepDurSec: number,
    events: StepNoteEvent[],
    arp: ArpState
  ): ScheduledArpTrigger[] {
    if (!arp.enabled || events.length === 0) return [];
    if (arp.rate === '8n' && step % 2 !== 0) return [];

    // Find notes active (triggered or held via lengthSteps) on this 16th-note step
    const activeEvents = events.filter((ev) => {
      const end = ev.step + Math.max(1, ev.lengthSteps);
      return step >= ev.step && step < end;
    });

    if (activeEvents.length === 0) return [];

    // Extract unique sorted base MIDI notes + average velocity
    const baseMidis: number[] = [];
    let velSum = 0;
    for (const ev of activeEvents) {
      const midi = parseNoteToMidi(ev.note);
      if (midi !== null && !baseMidis.includes(midi)) {
        baseMidis.push(midi);
      }
      velSum += ev.velocity;
    }
    if (baseMidis.length === 0) return [];
    baseMidis.sort((a, b) => a - b);

    const avgVel = Math.min(1, Math.max(0.15, velSum / activeEvents.length));

    // Expand across requested octave range
    const pool: number[] = [];
    for (let oct = 0; oct < arp.octaves; oct++) {
      for (const m of baseMidis) {
        const shifted = m + oct * 12;
        if (shifted <= 104) {
          pool.push(shifted);
        }
      }
    }
    if (pool.length === 0) return [];

    const ordered = this.buildOrderedSequence(pool, arp.mode);
    const subCount = arp.rate === '32n' ? 2 : 1;
    const subWindowSec =
      arp.rate === '8n'
        ? stepDurSec * 2
        : arp.rate === '32n'
          ? stepDurSec * 0.5
          : stepDurSec;
    const gateSec = Math.max(0.035, subWindowSec * arp.gate);

    const out: ScheduledArpTrigger[] = [];
    for (let s = 0; s < subCount; s++) {
      let chosenMidi: number;
      if (arp.mode === 'random') {
        chosenMidi = ordered[Math.floor(Math.random() * ordered.length)];
      } else {
        chosenMidi = ordered[this.cursor % ordered.length];
        this.cursor++;
      }
      out.push({
        midiNote: chosenMidi,
        offsetSec: s * subWindowSec,
        gateSec,
        velocity: s === 1 ? avgVel * 0.85 : avgVel,
      });
    }

    return out;
  }

  private buildOrderedSequence(
    ascendingPool: number[],
    mode: ArpState['mode']
  ): number[] {
    if (mode === 'down') {
      return [...ascendingPool].reverse();
    }
    if (mode === 'upDown' && ascendingPool.length > 2) {
      const middleDown = ascendingPool.slice(1, -1).reverse();
      return [...ascendingPool, ...middleDown];
    }
    return ascendingPool;
  }
}

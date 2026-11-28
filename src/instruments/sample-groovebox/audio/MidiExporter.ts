/**
 * src/instruments/sample-groovebox/audio/MidiExporter.ts
 *
 * Multi-Track Standard MIDI File (`.mid` Format 1) Binary Encoder & Web MIDI Input Manager
 * for Sampler Groovebox.
 */

import type { SamplerGrooveboxProject } from '../types';

const TICKS_PER_QUARTER = 480;
const TICKS_PER_16TH = TICKS_PER_QUARTER / 4;

function writeVarLen(value: number): number[] {
  let v = Math.max(0, Math.round(value));
  const bytes: number[] = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function stringToBytes(str: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < str.length; i++) {
    out.push(str.charCodeAt(i) & 0xff);
  }
  return out;
}

function int32Bytes(val: number): number[] {
  return [
    (val >> 24) & 0xff,
    (val >> 16) & 0xff,
    (val >> 8) & 0xff,
    val & 0xff,
  ];
}

function int16Bytes(val: number): number[] {
  return [(val >> 8) & 0xff, val & 0xff];
}

interface RawMidiEvent {
  tick: number;
  data: number[];
}

function buildMidiTrackChunk(events: RawMidiEvent[], trackName: string): number[] {
  const sorted = [...events].sort((a, b) => a.tick - b.tick);
  const body: number[] = [];

  const nameBytes = stringToBytes(trackName);
  body.push(0x00, 0xff, 0x03, nameBytes.length, ...nameBytes);

  let lastTick = 0;
  for (const ev of sorted) {
    const delta = Math.max(0, ev.tick - lastTick);
    lastTick = ev.tick;
    body.push(...writeVarLen(delta), ...ev.data);
  }

  body.push(0x00, 0xff, 0x2f, 0x00);
  return [
    ...stringToBytes('MTrk'),
    ...int32Bytes(body.length),
    ...body,
  ];
}

export function encodeProjectPatternToMidiBlob(
  project: SamplerGrooveboxProject
): Blob {
  const pat = project.patterns[project.activePatternId];
  const totalSteps = (pat?.bars ?? 1) * 16;
  const usPerBeat = Math.round(60_000_000 / Math.max(40, project.bpm));

  const tempoEvents: RawMidiEvent[] = [
    {
      tick: 0,
      data: [
        0xff,
        0x51,
        0x03,
        (usPerBeat >> 16) & 0xff,
        (usPerBeat >> 8) & 0xff,
        usPerBeat & 0xff,
      ],
    },
  ];

  const trackChunks: number[][] = [
    buildMidiTrackChunk(tempoEvents, project.name || 'Sampler Groovebox'),
  ];

  for (let t = 0; t < project.tracks.length; t++) {
    const trk = project.tracks[t];
    const seq = pat?.tracks[t];
    if (!trk || !seq) continue;

    const channel = trk.isDrum ? 9 : t % 8;
    const events: RawMidiEvent[] = [];

    for (let s = 0; s < totalSteps; s++) {
      const st = seq.steps[s % Math.max(1, seq.lengthSteps)];
      if (!st || !st.active) continue;
      const swingTicks = s % 2 === 1 ? Math.round(project.swing * 32) : 0;
      const baseTick = Math.max(
        0,
        s * TICKS_PER_16TH + swingTicks + Math.round(st.microTiming * TICKS_PER_16TH)
      );

      for (const n of st.notes) {
        const vel7 = Math.max(
          1,
          Math.min(127, Math.round((n.velocity ?? st.velocity) * 127))
        );
        const durTicks = Math.max(30, Math.round(n.durationSteps * TICKS_PER_16TH * 0.9));
        const midi = Math.max(0, Math.min(127, Math.round(n.midiNote)));
        events.push({ tick: baseTick, data: [0x90 | channel, midi, vel7] });
        events.push({ tick: baseTick + durTicks, data: [0x80 | channel, midi, 0] });
      }
    }

    trackChunks.push(buildMidiTrackChunk(events, `${t + 1}-${trk.name}`));
  }

  const header = [
    ...stringToBytes('MThd'),
    ...int32Bytes(6),
    ...int16Bytes(1),
    ...int16Bytes(trackChunks.length),
    ...int16Bytes(TICKS_PER_QUARTER),
  ];

  const totalLen =
    header.length + trackChunks.reduce((acc, c) => acc + c.length, 0);
  const bytes = new Uint8Array(totalLen);
  bytes.set(header, 0);
  let pos = header.length;
  for (const c of trackChunks) {
    bytes.set(c, pos);
    pos += c.length;
  }

  return new Blob([bytes.buffer], { type: 'audio/midi' });
}

export function downloadMidiFile(project: SamplerGrooveboxProject): void {
  const blob = encodeProjectPatternToMidiBlob(project);
  const slug =
    project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'sampler-pattern';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}-${project.activePatternId}.mid`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface WebMidiCallbacks {
  onNoteOn: (midiNote: number, velocity: number, channel: number) => void;
  onControlChange?: (cc: number, valueNorm: number, channel: number) => void;
}

export class SamplerMidiManager {
  private callbacks: WebMidiCallbacks;
  private access: MIDIAccess | null = null;

  constructor(callbacks: WebMidiCallbacks) {
    this.callbacks = callbacks;
  }

  public async connect(): Promise<string[]> {
    if (typeof navigator === 'undefined' || !('requestMIDIAccess' in navigator)) {
      return [];
    }
    try {
      const access = await navigator.requestMIDIAccess();
      this.access = access;
      const names: string[] = [];
      access.inputs.forEach((input) => {
        names.push(input.name || 'MIDI Input');
        input.onmidimessage = (ev: MIDIMessageEvent) => {
          const d = ev.data;
          if (!d || d.length < 3) return;
          const status = d[0] & 0xf0;
          const ch = d[0] & 0x0f;
          if (status === 0x90 && d[2] > 0) {
            this.callbacks.onNoteOn(d[1], d[2] / 127, ch);
          } else if (status === 0xb0 && this.callbacks.onControlChange) {
            this.callbacks.onControlChange(d[1], d[2] / 127, ch);
          }
        };
      });
      return names;
    } catch {
      return [];
    }
  }

  public dispose(): void {
    if (!this.access) return;
    this.access.inputs.forEach((input) => {
      input.onmidimessage = null;
    });
    this.access = null;
  }
}

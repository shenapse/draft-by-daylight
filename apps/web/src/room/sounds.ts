// Optional notification sounds, synthesized with Web Audio (no audio files). Off by default; the
// choice is kept per browser. Browsers only allow audio after a user gesture, so switching sounds on
// (a click) also unlocks playback, and any later click resumes a suspended context.
import { useCallback, useEffect, useState } from 'react';

export type Cue = 'turn' | 'commit' | 'toss' | 'warn' | 'timeUp' | 'done';

/** A turn that follows another action is announced this much later, by sound and on screen. */
export const TURN_DELAY_MS = 450;

const KEY = 'pb.sounds';
const EVENT = 'pb-sounds-change';

export function soundsOn(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/** Whether this browser has ever chosen (on or off): until then the lobby asks once. */
export function soundsChosen(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return true;
  }
}

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (ctx) return ctx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  try {
    ctx = new AC();
  } catch {
    return null;
  }
  return ctx;
}

/** Call from a user gesture: create or resume the audio context. */
export function unlockAudio(): void {
  const c = audio();
  if (c && c.state === 'suspended') void c.resume().catch(() => undefined);
}

/** One note: frequency (Hz), start offset and length (s), peak gain, waveform. */
type Note = [freq: number, at: number, len: number, gain?: number, type?: OscillatorType];

const CUES: Record<Cue, Note[]> = {
  // Rising two-note chime: it is your turn.
  turn: [
    [660, 0, 0.16, 0.16, 'triangle'],
    [990, 0.13, 0.28, 0.16, 'triangle'],
  ],
  // Short soft pluck: an action was confirmed.
  commit: [[520, 0, 0.09, 0.1, 'sine']],
  // Quick ticks, then a bright ding.
  toss: [
    [1200, 0, 0.03, 0.06, 'square'],
    [1200, 0.09, 0.03, 0.06, 'square'],
    [1200, 0.18, 0.03, 0.06, 'square'],
    [1320, 0.32, 0.4, 0.14, 'triangle'],
  ],
  // Two short beeps: 10 seconds left.
  warn: [
    [880, 0, 0.08, 0.12, 'square'],
    [880, 0.16, 0.08, 0.12, 'square'],
  ],
  // Low falling tone: time is up (the action stays pending).
  timeUp: [
    [440, 0, 0.18, 0.14, 'sawtooth'],
    [330, 0.16, 0.3, 0.14, 'sawtooth'],
  ],
  // Major arpeggio: the draft is complete.
  done: [
    [523, 0, 0.14, 0.12, 'triangle'],
    [659, 0.12, 0.14, 0.12, 'triangle'],
    [784, 0.24, 0.32, 0.12, 'triangle'],
  ],
};

export function play(cue: Cue): void {
  if (!soundsOn()) return;
  const c = audio();
  if (!c || c.state !== 'running') return;
  const t0 = c.currentTime + 0.01;
  for (const [freq, at, len, gain = 0.12, type = 'sine'] of CUES[cue]) {
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    // Fast attack, exponential release: no clicks.
    g.gain.setValueAtTime(0.0001, t0 + at);
    g.gain.exponentialRampToValueAtTime(gain, t0 + at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
    osc.connect(g).connect(c.destination);
    osc.start(t0 + at);
    osc.stop(t0 + at + len + 0.02);
  }
}

/** The sound preference, shared by every room tab of this browser. */
export function useSoundPref(): [boolean, (on: boolean) => void] {
  const [on, setOnState] = useState(soundsOn);
  useEffect(() => {
    const sync = () => setOnState(soundsOn());
    const onStorage = (e: StorageEvent) => e.key === KEY && sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  // While sounds are on, any click resumes audio the browser suspended (e.g. after a reload).
  useEffect(() => {
    if (!on) return;
    const resume = () => unlockAudio();
    window.addEventListener('pointerdown', resume);
    window.addEventListener('keydown', resume);
    return () => {
      window.removeEventListener('pointerdown', resume);
      window.removeEventListener('keydown', resume);
    };
  }, [on]);
  const setOn = useCallback((next: boolean) => {
    try {
      localStorage.setItem(KEY, next ? '1' : '0');
    } catch {
      /* storage unavailable: lasts for this page */
    }
    if (next) {
      unlockAudio();
      setTimeout(() => play('commit'), 50);
    }
    setOnState(next);
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return [on, setOn];
}

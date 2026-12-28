// Sound alerts, synthesized with Web Audio (no audio files). Off by default; the choice is kept per
// browser. Browsers only allow audio after a user gesture, so switching the alerts on (a click) also
// unlocks playback, and any later gesture resumes a suspended context.
import { useEffect, useSyncExternalStore } from 'react';

export type Cue = 'turn' | 'commit' | 'toss' | 'warn' | 'timeUp' | 'done';

/** A turn that follows another action is announced this much later, by sound and on screen. */
export const TURN_DELAY_MS = 450;

const KEY = 'pb.sounds';
const ON = '1';
/**
 * Switched off knowingly. An earlier version stored '0', often before anyone could tell what the choice
 * was about: that also keeps the alerts off, but they are offered again.
 */
const OFF = 'off';

/**
 * unset: this browser never chose (nothing plays); blocked: switched on, but the browser holds audio
 * back until the next click, tap or key press on the page.
 */
export type SoundState = 'unset' | 'off' | 'on' | 'blocked';

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** The choice while it cannot be stored: lasts for this page. */
let unsaved: string | null = null;

function choice(): string | null {
  if (unsaved !== null) return unsaved;
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export const soundsOn = (): boolean => choice() === ON;

/** "Not now": this tab does not offer the alerts again. The next visit does. */
const LATER_KEY = 'pb.sounds.later';
/** The same while it cannot be stored: lasts for this page. */
let laterUnsaved = false;

function putOff(): boolean {
  if (laterUnsaved) return true;
  try {
    return sessionStorage.getItem(LATER_KEY) !== null;
  } catch {
    return false;
  }
}

/** Whether to offer the alerts: until this browser has switched them on, or off knowingly, or this tab put it off. */
const soundsOffered = (): boolean => !soundsOn() && choice() !== OFF && !putOff();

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
  ctx.onstatechange = emit;
  return ctx;
}

export function soundState(): SoundState {
  const c = choice();
  if (c === null) return 'unset';
  if (c !== ON) return 'off';
  return ctx && ctx.state !== 'running' ? 'blocked' : 'on';
}

/** Call from a user gesture: create or resume the audio context. Resolves once it may play. */
async function unlockAudio(): Promise<void> {
  const c = audio();
  // Not only "suspended": iOS also has "interrupted" (a call, another app).
  if (c && c.state !== 'running') await c.resume().catch(() => undefined);
}

/** A preview that could not start within this time is dropped: later it would pass for a real turn. */
const PREVIEW_MS = 1000;

/** How the preview went. superseded: another choice was made meanwhile, so there is nothing to report. */
export type PreviewResult = 'played' | 'failed' | 'superseded';
let choices = 0;

/** Store the choice for every room tab of this browser. */
function store(on: boolean): void {
  const next = on ? ON : OFF;
  try {
    localStorage.setItem(KEY, next);
    unsaved = null;
  } catch {
    unsaved = next;
  }
  choices++;
}

export function soundsOff(): void {
  store(false);
  emit();
}

/** Stop offering the alerts in this tab, without a choice: they stay as they are. */
export function soundsLater(): void {
  try {
    sessionStorage.setItem(LATER_KEY, '1');
  } catch {
    laterUnsaved = true;
  }
  emit();
}

/** Call from a user gesture: switch on (or, when on already, release held audio) and play the turn sound. */
export async function soundsOnWithPreview(): Promise<PreviewResult> {
  store(true);
  const mine = choices;
  // A browser that holds audio back may leave the resume pending for good.
  const ready = Promise.race([unlockAudio(), new Promise((done) => setTimeout(done, PREVIEW_MS))]);
  emit();
  await ready;
  if (mine !== choices || !soundsOn()) return 'superseded';
  return play('turn') ? 'played' : 'failed';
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

/** Returns whether the cue was started: not while the alerts are off or the browser holds audio back. */
export function play(cue: Cue): boolean {
  if (!soundsOn()) return false;
  const c = audio();
  if (!c || c.state !== 'running') return false;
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
  return true;
}

function subscribe(onChange: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    // A null key: the whole storage was cleared.
    if (e.key === KEY || e.key === null) onChange();
  };
  listeners.add(onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener('storage', onStorage);
  };
}

/** The sound choice, in step with every other control and room tab of this browser. */
export const useSoundState = (): SoundState => useSyncExternalStore(subscribe, soundState);
export const useSoundsOffered = (): boolean => useSyncExternalStore(subscribe, soundsOffered);

/** `pointerdown` alone does not count as a user gesture on touch screens. */
const GESTURES = ['pointerdown', 'pointerup', 'click', 'keydown'] as const;

/** While the alerts are on, any gesture resumes audio the browser holds back (e.g. after a reload). */
export function useAudioUnlock(): void {
  const state = useSoundState();
  const on = state === 'on' || state === 'blocked';
  useEffect(() => {
    if (!on) return;
    // Created up front, to learn whether the browser holds it back.
    audio();
    emit();
    const resume = () => void unlockAudio();
    for (const g of GESTURES) window.addEventListener(g, resume);
    return () => {
      for (const g of GESTURES) window.removeEventListener(g, resume);
    };
  }, [on]);
}

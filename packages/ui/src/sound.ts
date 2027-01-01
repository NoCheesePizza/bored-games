import { useEffect, useRef } from "react";
import { getPrefs } from "./prefs.js";

interface Note {
  /** Pitch in hertz. For noise, the pitch it is centred on. */
  from: number;
  /** Slides to this pitch. */
  to?: number;
  /** Seconds after the sound starts. */
  at?: number;
  seconds: number;
  volume: number;
  shape?: OscillatorType | "noise";
}

const melody = (pitches: number[], gap: number, seconds: number, volume: number): Note[] =>
  pitches.map((from, i) => ({ from, at: i * gap, seconds, volume, shape: "triangle" }));

/** Every sound is described here and made by the browser, so there are no audio files. */
const SOUNDS = {
  /** A button. */
  click: [{ from: 620, to: 480, seconds: 0.04, volume: 0.14 }],
  /** Picking something up. */
  pick: [{ from: 3200, to: 4200, seconds: 0.05, volume: 0.14, shape: "noise" }],
  /** A card sliding over the table. */
  card: [{ from: 2600, to: 1100, seconds: 0.13, volume: 0.4, shape: "noise" }],
  /** A card springing up under the mouse, like running a thumb over a deck. */
  flick: [
    { from: 2300, to: 3600, seconds: 0.035, volume: 0.3, shape: "noise" },
    { from: 3000, to: 1700, at: 0.03, seconds: 0.06, volume: 0.24, shape: "noise" },
    { from: 420, to: 300, at: 0.01, seconds: 0.035, volume: 0.06, shape: "triangle" },
  ],
  /** Something set down on a board. */
  place: [
    { from: 230, to: 130, seconds: 0.09, volume: 0.45 },
    { from: 1200, seconds: 0.03, volume: 0.2, shape: "noise" },
  ],
  /** A few soft steps on dry ground. */
  steps: [0, 0.13, 0.26].flatMap((at): Note[] => [
    { from: 420, to: 260, at, seconds: 0.06, volume: 0.3, shape: "noise" },
    { from: 110, to: 70, at, seconds: 0.07, volume: 0.22 },
  ]),
  /** Wood hitting wood. */
  knock: [
    { from: 520, to: 340, seconds: 0.06, volume: 0.32, shape: "triangle" },
    { from: 1900, seconds: 0.02, volume: 0.2, shape: "noise" },
  ],
  /** Something falls into water, and a few drops after it. */
  splash: [
    { from: 340, to: 85, seconds: 0.14, volume: 0.4 },
    { from: 1500, to: 520, seconds: 0.42, volume: 0.6, shape: "noise" },
    { from: 3600, to: 1900, at: 0.05, seconds: 0.34, volume: 0.28, shape: "noise" },
    { from: 620, to: 1150, at: 0.34, seconds: 0.06, volume: 0.07 },
    { from: 760, to: 1400, at: 0.47, seconds: 0.05, volume: 0.05 },
  ],
  coin: [
    { from: 1568, seconds: 0.09, volume: 0.13 },
    { from: 2093, at: 0.07, seconds: 0.3, volume: 0.13 },
  ],
  /** Poker chips touching. */
  clink: [
    { from: 2900, to: 2500, seconds: 0.05, volume: 0.16, shape: "triangle" },
    { from: 3700, to: 3300, at: 0.035, seconds: 0.06, volume: 0.1, shape: "triangle" },
    { from: 1700, seconds: 0.03, volume: 0.25, shape: "noise" },
  ],
  /** An alarm bell, and then a siren. */
  alarm: [0, 0.34, 0.68].flatMap((at): Note[] => [
    { from: 620, to: 930, at, seconds: 0.17, volume: 0.13, shape: "sawtooth" },
    { from: 930, to: 620, at: at + 0.17, seconds: 0.17, volume: 0.13, shape: "sawtooth" },
  ]),
  /** Something special happened. */
  chime: melody([659, 880, 1175], 0.08, 0.3, 0.15),
  /** Something was destroyed. */
  crash: [
    { from: 900, to: 90, seconds: 0.7, volume: 0.6, shape: "noise" },
    { from: 180, to: 40, seconds: 0.5, volume: 0.4, shape: "triangle" },
  ],
  /** Something heavy made of stone moves, deep down. */
  rumble: [
    { from: 62, to: 41, seconds: 1.5, volume: 0.5, shape: "triangle" },
    { from: 47, to: 70, at: 0.15, seconds: 1.1, volume: 0.35, shape: "triangle" },
    { from: 190, to: 110, seconds: 1.3, volume: 0.45, shape: "noise" },
    { from: 330, to: 220, at: 0.9, seconds: 0.8, volume: 0.1 },
  ],
  /** Something flies off. */
  takeoff: [
    { from: 260, to: 1500, seconds: 1.5, volume: 0.28, shape: "noise" },
    { from: 1400, to: 420, at: 1.1, seconds: 1.5, volume: 0.2, shape: "noise" },
    { from: 75, to: 150, seconds: 1.3, volume: 0.12, shape: "triangle" },
  ],
  /** A rubber stamp on paper. */
  stamp: [
    { from: 150, to: 70, seconds: 0.12, volume: 0.6 },
    { from: 900, to: 500, seconds: 0.05, volume: 0.35, shape: "noise" },
  ],
  /** A large stamp, and everyone agrees. */
  verdict: [
    { from: 120, to: 48, seconds: 0.22, volume: 0.7 },
    { from: 700, to: 320, seconds: 0.09, volume: 0.45, shape: "noise" },
    ...melody([523, 659], 0.08, 0.25, 0.14).map((note) => ({ ...note, at: note.at! + 0.1 })),
  ],
  /** It is your turn. */
  turn: melody([523, 784], 0.13, 0.28, 0.2),
  /** Someone joined. */
  join: melody([392, 587], 0.09, 0.18, 0.14),
  /** That is not allowed. */
  refuse: [{ from: 190, to: 140, seconds: 0.14, volume: 0.22, shape: "triangle" }],
  /** Everything worked out in the end. */
  fanfare: [
    ...[0, 0.14, 0.28].map((at): Note => ({ from: 523, at, seconds: 0.16, volume: 0.18, shape: "triangle" })),
    ...[523, 659, 784, 1047].map((from): Note => ({ from, at: 0.44, seconds: 1.3, volume: 0.13, shape: "triangle" })),
    ...melody([1568, 2093, 2637], 0.1, 0.5, 0.05).map((note) => ({ ...note, at: note.at! + 0.6 })),
  ],
  /** An icy gust. */
  wind: [
    { from: 300, to: 900, seconds: 1.6, volume: 0.3, shape: "noise" },
    { from: 900, to: 260, at: 0.8, seconds: 1.8, volume: 0.28, shape: "noise" },
    ...melody([392, 330, 262], 0.4, 0.9, 0.12),
  ],
  /** An engine coughs and stops. */
  sputter: [
    ...[0, 0.16, 0.36, 0.64, 1].map((at, i): Note => ({ from: 120 - i * 12, to: 60, at, seconds: 0.12, volume: 0.4, shape: "triangle" })),
    { from: 500, to: 90, at: 1.1, seconds: 1, volume: 0.25, shape: "noise" },
    { from: 330, to: 110, at: 1.1, seconds: 1, volume: 0.14 },
  ],
  win: melody([523, 659, 784, 1047], 0.13, 0.45, 0.2),
  /** The game ended and you did not win. */
  end: melody([523, 440, 392], 0.16, 0.4, 0.16),
} satisfies Record<string, Note[]>;

export type Sound = keyof typeof SOUNDS;

/** Many cards landing together should sound like one. */
const SHORTEST_GAP_MS = 55;

let audio: AudioContext | null = null;
let hiss: AudioBuffer | null = null;
const lastPlayed = new Map<Sound, number>();

/** Browsers allow sound only after the player has touched the page. */
function unlock(): void {
  if (typeof AudioContext === "undefined") return;
  audio ??= new AudioContext();
  if (audio.state !== "running") void audio.resume().catch(() => {});
}
if (typeof window !== "undefined") {
  for (const type of ["pointerdown", "pointerup", "keydown"]) window.addEventListener(type, unlock, true);
}

/** Plays a shared sound. Does nothing when muted, or before the player first touches the page. */
export function playSound(name: Sound, volume = 1): void {
  if (getPrefs().muted || audio?.state !== "running") return;
  const now = performance.now();
  if (now - (lastPlayed.get(name) ?? -Infinity) < SHORTEST_GAP_MS) return;
  lastPlayed.set(name, now);
  for (const note of SOUNDS[name]) playNote(audio, note, volume);
}

function playNote(context: AudioContext, note: Note, volume: number): void {
  const { from, to = from, at = 0, seconds, shape = "sine" } = note;
  const start = context.currentTime + at;
  const end = start + seconds;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, note.volume * volume), start + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  gain.connect(context.destination);

  const slide = (pitch: AudioParam) => {
    pitch.setValueAtTime(from, start);
    pitch.exponentialRampToValueAtTime(to, end);
  };
  if (shape === "noise") {
    const source = context.createBufferSource();
    source.buffer = hiss ??= makeHiss(context);
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    slide(filter.frequency);
    source.connect(filter).connect(gain);
    source.start(start, Math.random() * 0.5);
    source.stop(end);
  } else {
    const source = context.createOscillator();
    source.type = shape;
    slide(source.frequency);
    source.connect(gain);
    source.start(start);
    source.stop(end);
  }
}

function makeHiss(context: AudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; ++i) samples[i] = Math.random() * 2 - 1;
  return buffer;
}

/**
 * Plays a sound whenever a number goes up or a condition becomes true. The first value is silent,
 * unless `atStart` is set.
 */
export function useSoundWhen(name: Sound, value: number | boolean, { atStart = false } = {}): void {
  const before = useRef(atStart ? 0 : Number(value));
  useEffect(() => {
    if (Number(value) > before.current) playSound(name);
    before.current = Number(value);
  }, [name, value]);
}

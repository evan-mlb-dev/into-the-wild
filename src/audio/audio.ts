import type { PokeType } from '../engine';

/**
 * Game audio, all generated with the Web Audio API: retro sound effects and original chiptune
 * music loops. Tracks dropped into public/music/ and listed in public/music/manifest.json are
 * played instead of the chiptune for their slot. Volumes are saved in localStorage.
 */

export type MusicSlot = 'map' | 'battle' | 'boss' | 'legendary';
export type Sfx =
  | 'click'
  | 'hover'
  | 'select'
  | 'step'
  | 'hit'
  | 'superHit'
  | 'weakHit'
  | 'bump'
  | 'ko'
  | 'status'
  | 'building'
  | 'spawn'
  | 'levelUp'
  | 'evolve'
  | 'victory'
  | 'defeat'
  | 'turn'
  | 'deny'
  | 'coin';

export interface AudioSettings {
  music: number;
  sfx: number;
  muted: boolean;
}

const STORAGE_KEY = 'into-the-wild:audio';

class AudioManager {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private noise!: AudioBuffer;
  settings: AudioSettings = { music: 0.5, sfx: 0.7, muted: false };
  private musicSlot: MusicSlot | null = null;
  private musicTimer: number | null = null;
  private fileTrack: HTMLAudioElement | null = null;
  private manifest: Partial<Record<MusicSlot, string[]>> = {};

  constructor() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as AudioSettings | null;
      if (saved) this.settings = { ...this.settings, ...saved };
    } catch {
      // Ignore broken settings.
    }
    void fetch('music/manifest.json')
      .then((r) => (r.ok ? r.json() : {}))
      .then((m) => (this.manifest = m as Partial<Record<MusicSlot, string[]>>))
      .catch(() => undefined);
    // Browsers only allow audio after a user gesture.
    const unlock = () => {
      this.ensure();
      void this.ctx?.resume();
      if (this.musicSlot) this.startMusic(this.musicSlot);
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.musicBus = this.ctx.createGain();
    this.musicBus.connect(this.master);
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.connect(this.master);
    this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.applySettings();
    return this.ctx;
  }

  private applySettings(): void {
    if (!this.ctx) return;
    this.master.gain.value = this.settings.muted ? 0 : 1;
    this.musicBus.gain.value = this.settings.music * 0.35;
    this.sfxBus.gain.value = this.settings.sfx * 0.6;
    if (this.fileTrack) this.fileTrack.volume = this.settings.muted ? 0 : this.settings.music;
  }

  update(patch: Partial<AudioSettings>): void {
    this.settings = { ...this.settings, ...patch };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    this.applySettings();
  }

  // ---------------------------------------------------------------- synthesis helpers

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, at = 0, slideTo?: number, bus = this.sfxBus): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private hiss(dur: number, vol: number, filter: BiquadFilterType, freq: number, at = 0, freqTo?: number, bus = this.sfxBus): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(freq, t);
    if (freqTo) f.frequency.exponentialRampToValueAtTime(freqTo, t + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(gain).connect(bus);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  // ---------------------------------------------------------------- sound effects

  play(sfx: Sfx): void {
    if (!this.ensure() || this.settings.muted) return;
    switch (sfx) {
      case 'click':
        this.tone(880, 0.05, 'square', 0.15);
        this.tone(1320, 0.05, 'square', 0.1, 0.04);
        break;
      case 'hover':
        this.tone(1200, 0.025, 'square', 0.05);
        break;
      case 'select':
        this.tone(660, 0.06, 'square', 0.14);
        this.tone(990, 0.08, 'square', 0.12, 0.05);
        break;
      case 'step':
        this.hiss(0.04, 0.12, 'lowpass', 900);
        break;
      case 'hit':
        this.hiss(0.12, 0.35, 'lowpass', 2200, 0, 300);
        this.tone(180, 0.1, 'square', 0.18, 0, 70);
        break;
      case 'superHit':
        this.hiss(0.18, 0.45, 'lowpass', 4000, 0, 300);
        this.tone(260, 0.16, 'square', 0.2, 0, 60);
        this.tone(1300, 0.06, 'square', 0.1, 0.02);
        break;
      case 'weakHit':
        this.hiss(0.08, 0.2, 'lowpass', 900, 0, 300);
        break;
      case 'bump':
        this.tone(90, 0.18, 'triangle', 0.4, 0, 45);
        this.hiss(0.1, 0.25, 'lowpass', 600);
        break;
      case 'ko':
        this.tone(520, 0.5, 'square', 0.18, 0, 80);
        this.hiss(0.3, 0.15, 'bandpass', 800, 0.05, 200);
        break;
      case 'status':
        this.tone(400, 0.08, 'triangle', 0.18);
        this.tone(300, 0.08, 'triangle', 0.18, 0.07);
        this.tone(420, 0.12, 'triangle', 0.15, 0.14);
        break;
      case 'building':
        this.hiss(0.45, 0.4, 'lowpass', 1600, 0, 120);
        this.tone(70, 0.35, 'triangle', 0.35, 0, 40);
        break;
      case 'spawn':
        this.hiss(0.35, 0.25, 'bandpass', 300, 0, 1500);
        this.tone(140, 0.3, 'sawtooth', 0.08, 0, 280);
        break;
      case 'levelUp':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.12, 'square', 0.14, i * 0.09));
        break;
      case 'evolve':
        [392, 523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.16, 'triangle', 0.18, i * 0.1));
        break;
      case 'victory':
        [523, 523, 523, 659, 784, 659, 784, 1047].forEach((f, i) => this.tone(f, i === 7 ? 0.5 : 0.12, 'square', 0.15, i * 0.12));
        break;
      case 'defeat':
        [392, 349, 311, 262].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.2, i * 0.25));
        break;
      case 'turn':
        this.tone(330, 0.08, 'square', 0.12);
        this.tone(494, 0.12, 'square', 0.12, 0.08);
        break;
      case 'deny':
        this.tone(180, 0.12, 'square', 0.12);
        break;
      case 'coin':
        this.tone(988, 0.06, 'square', 0.12);
        this.tone(1319, 0.18, 'square', 0.12, 0.06);
        break;
    }
  }

  /** Attack sound shaped by the move's type. */
  attack(type: PokeType, big = false): void {
    if (!this.ensure() || this.settings.muted) return;
    const v = big ? 1.4 : 1;
    switch (type) {
      case 'fire':
        this.hiss(0.35, 0.3 * v, 'bandpass', 600, 0, 2500);
        this.hiss(0.25, 0.2 * v, 'lowpass', 400, 0.05);
        break;
      case 'water':
        for (let i = 0; i < 4; i++) this.tone(500 + Math.random() * 600, 0.07, 'sine', 0.15 * v, i * 0.05, 1200);
        this.hiss(0.3, 0.15 * v, 'highpass', 2000, 0, 800);
        break;
      case 'electric':
        for (let i = 0; i < 5; i++) this.tone(1500 + Math.random() * 1500, 0.04, 'sawtooth', 0.09 * v, i * 0.035);
        this.hiss(0.2, 0.2 * v, 'highpass', 3000);
        break;
      case 'grass':
      case 'bug':
        this.hiss(0.25, 0.2 * v, 'bandpass', 3000, 0, 1500);
        this.tone(700, 0.12, 'triangle', 0.08 * v, 0.05, 900);
        break;
      case 'poison':
        for (let i = 0; i < 3; i++) this.tone(220 + i * 60, 0.12, 'sine', 0.14 * v, i * 0.07, 120);
        break;
      case 'ground':
      case 'rock':
        this.tone(80, 0.35, 'triangle', 0.35 * v, 0, 40);
        this.hiss(0.35, 0.3 * v, 'lowpass', 500, 0, 150);
        break;
      case 'psychic':
      case 'ghost':
        this.tone(600, 0.35, 'sine', 0.12 * v, 0, 1200);
        this.tone(900, 0.35, 'sine', 0.08 * v, 0.05, 450);
        break;
      case 'ice':
        for (let i = 0; i < 4; i++) this.tone(2000 + i * 300, 0.08, 'triangle', 0.08 * v, i * 0.04);
        break;
      case 'flying':
        this.hiss(0.3, 0.25 * v, 'bandpass', 1200, 0, 2400);
        break;
      default:
        this.hiss(0.12, 0.25 * v, 'lowpass', 1800, 0, 400);
        this.tone(300, 0.08, 'square', 0.1 * v, 0, 150);
    }
  }

  // ---------------------------------------------------------------- music

  /** Starts a music slot (no-op if already playing it). */
  music(slot: MusicSlot | null): void {
    if (slot === this.musicSlot) return;
    this.stopMusic();
    this.musicSlot = slot;
    if (slot && this.ctx && this.ctx.state === 'running') this.startMusic(slot);
  }

  private stopMusic(): void {
    if (this.musicTimer !== null) window.clearTimeout(this.musicTimer);
    this.musicTimer = null;
    this.fileTrack?.pause();
    this.fileTrack = null;
  }

  private startMusic(slot: MusicSlot): void {
    this.stopMusic();
    const files = this.manifest[slot] ?? (slot === 'boss' || slot === 'legendary' ? this.manifest.battle : undefined);
    if (files?.length) {
      // A track provided by the player in public/music/.
      const audio = new Audio(`music/${files[Math.floor(Math.random() * files.length)]}`);
      audio.loop = true;
      audio.volume = this.settings.muted ? 0 : this.settings.music;
      void audio.play().catch(() => undefined);
      this.fileTrack = audio;
      return;
    }
    this.chiptune(slot);
  }

  /** Original looping chiptune: lead, bass and drums, scheduled one bar ahead. */
  private chiptune(slot: MusicSlot): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const song = SONGS[slot];
    const beat = 60 / song.bpm / 2; // eighth notes
    let bar = 0;
    const scheduleBar = () => {
      if (this.musicSlot !== slot) return;
      const chord = song.chords[bar % song.chords.length]!;
      const lead = song.lead[bar % song.lead.length]!;
      for (let i = 0; i < 8; i++) {
        const at = i * beat;
        // Bass: root and fifth, eighth notes.
        this.tone(midi(chord - 24 + (i % 2 ? 7 : 0)), beat * 0.9, 'triangle', 0.5, at, undefined, this.musicBus);
        const n = lead[i];
        if (n !== null && n !== undefined) this.tone(midi(chord + n), beat * 0.85, 'square', 0.16, at, undefined, this.musicBus);
        // Drums: kick on beats, snare on 2 and 4, hats on offbeats.
        if (i % 4 === 0) this.tone(120, 0.12, 'sine', 0.6, at, 40, this.musicBus);
        if (i % 4 === 2 && song.snare) this.hiss(0.1, 0.25, 'highpass', 1500, at, undefined, this.musicBus);
        if (song.hats) this.hiss(0.03, 0.08, 'highpass', 7000, at + beat / 2, undefined, this.musicBus);
      }
      bar++;
      this.musicTimer = window.setTimeout(scheduleBar, beat * 8 * 1000);
    };
    scheduleBar();
  }
}

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

interface Song {
  bpm: number;
  /** Chord roots (MIDI). */
  chords: number[];
  /** Per bar, 8 lead notes as offsets from the chord root (null = rest). */
  lead: (number | null)[][];
  snare: boolean;
  hats: boolean;
}

const SONGS: Record<MusicSlot, Song> = {
  map: {
    bpm: 96,
    chords: [60, 57, 65, 67],
    lead: [
      [12, null, 16, null, 19, null, 16, null],
      [12, null, 15, null, 19, null, 15, null],
      [12, null, 16, 19, 21, null, 19, null],
      [11, null, 14, null, 17, null, 19, null],
    ],
    snare: false,
    hats: false,
  },
  battle: {
    bpm: 150,
    chords: [57, 57, 53, 55, 57, 57, 60, 55],
    lead: [
      [12, 12, 15, 12, 17, 15, 12, 10],
      [12, null, 19, 17, 15, 17, 15, 12],
      [12, 15, 17, 19, 17, 15, 12, 15],
      [14, null, 14, 17, 19, 17, 14, 12],
    ],
    snare: true,
    hats: true,
  },
  boss: {
    bpm: 168,
    chords: [52, 52, 48, 50, 52, 55, 53, 50],
    lead: [
      [12, 13, 12, 15, 12, 13, 12, 19],
      [17, 15, 13, 12, 13, 15, 17, 19],
      [24, null, 22, 20, 19, 20, 22, 19],
      [12, 13, 15, 17, 18, 17, 15, 13],
    ],
    snare: true,
    hats: true,
  },
  legendary: {
    bpm: 140,
    chords: [50, 46, 48, 45, 50, 53, 52, 45],
    lead: [
      [12, null, 19, null, 17, 15, 14, 12],
      [15, null, 14, null, 12, 10, 9, null],
      [12, 15, 19, 24, 22, 19, 15, 12],
      [13, null, 12, null, 9, null, 8, null],
    ],
    snare: true,
    hats: true,
  },
};

/** The single audio manager of the game. */
export const audio = new AudioManager();

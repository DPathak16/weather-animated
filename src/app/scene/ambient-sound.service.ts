import { Injectable, OnDestroy } from '@angular/core';

import { DEFAULT_SCENE, precipitationLevel } from './scene-params';
import { SceneParams, clamp, lerp, rand } from './scene-types';

/** How loud each part of the soundscape is for a scene, from 0 to 1. */
export interface SoundMix {
  rain: number;
  wind: number;
  birds: number;
  crickets: number;
  owl: number;
}

/**
 * Picks the sounds for a scene: rain by how hard it's raining, wind by wind speed, birds on dry
 * days, crickets on warm dry nights (10 °C and up) and an occasional owl on cooler dry nights.
 * Thunder isn't here: it follows each lightning strike.
 */
export function soundMix(p: SceneParams): SoundMix {
  const level = precipitationLevel(p.code);
  const snowing = p.theme === 'snow';
  const dry = level === 0;
  const windScale = p.theme === 'fog' ? 0.5 : snowing ? 1.15 : 1;
  return {
    rain: snowing ? 0 : [0, 0.35, 0.6, 0.9][level],
    wind: clamp((p.windKmh / 45) * windScale, 0.08, 0.75),
    birds: !p.isNight && dry && p.theme !== 'fog' ? (p.tempC < 0 ? 0.35 : p.code === 3 ? 0.5 : 1) : 0,
    crickets: p.isNight && dry && p.tempC >= 10 ? (p.code <= 2 ? 1 : 0.6) : 0,
    owl: p.isNight && dry && p.tempC < 10 ? 1 : 0,
  };
}

/** Which parts of the soundscape are switched on. */
export interface SoundParts {
  rain: boolean;
  wind: boolean;
  /** Birds by day; crickets and owls by night. */
  wildlife: boolean;
  thunder: boolean;
}

export const ALL_SOUNDS: SoundParts = { rain: true, wind: true, wildlife: true, thunder: true };

/** The scene's mix with the parts that are switched off silenced. */
export function filterMix(m: SoundMix, parts: SoundParts): SoundMix {
  return {
    rain: parts.rain ? m.rain : 0,
    wind: parts.wind ? m.wind : 0,
    birds: parts.wildlife ? m.birds : 0,
    crickets: parts.wildlife ? m.crickets : 0,
    owl: parts.wildlife ? m.owl : 0,
  };
}

interface Cricket {
  gain: GainNode;
  /** Seconds between chirps. */
  period: number;
  pulses: number;
  volume: number;
  /** When its next chirp is due, on the audio clock. */
  next: number;
}

/**
 * Ambient weather sound, made on the fly with the Web Audio API: no audio files.
 * Browsers only allow sound after the person interacts with the page, so it starts off and
 * `enable()` must be called from a click.
 */
@Injectable({ providedIn: 'root' })
export class AmbientSoundService implements OnDestroy {
  private ctx?: AudioContext;
  private master?: GainNode;
  private whiteNoise?: AudioBuffer;
  private brownNoise?: AudioBuffer;
  private rainGain?: GainNode;
  private rainSwell?: GainNode;
  private rainTone?: BiquadFilterNode;
  private windGain?: GainNode;
  private windGusts?: GainNode;
  private windTone?: BiquadFilterNode;
  private crickets: Cricket[] = [];

  private sceneMix: SoundMix = soundMix(DEFAULT_SCENE);
  private mix: SoundMix = this.sceneMix;
  private parts: SoundParts = ALL_SOUNDS;
  /** Overall loudness, 0 to 1. */
  private volume = 1;
  private on = false;
  private schedulerId = 0;
  private nextBird = 0;
  private nextOwl = 0;
  private nextDrip = 0;

  get enabled(): boolean {
    return this.on;
  }

  /** Turns sound on. Call it from a click or tap. Throws if the browser has no Web Audio. */
  async enable(): Promise<void> {
    if (!this.ctx) this.build();
    const ctx = this.ctx!;
    await ctx.resume();
    this.on = true;

    const now = ctx.currentTime;
    this.master!.gain.cancelScheduledValues(now);
    this.master!.gain.setTargetAtTime(0.8 * this.volume, now, 0.5);
    this.nextBird = now + rand(1, 3);
    this.nextOwl = now + rand(4, 10);
    this.nextDrip = now;
    for (const c of this.crickets) c.next = now + rand(0, c.period);
    this.applyMix();

    window.clearInterval(this.schedulerId);
    this.schedulerId = window.setInterval(() => this.schedule(), 100);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  /** Fades sound out and pauses the audio engine. */
  disable(): void {
    this.on = false;
    window.clearInterval(this.schedulerId);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(0, now, 0.15);
    window.setTimeout(() => {
      if (!this.on) void ctx.suspend();
    }, 700);
  }

  setScene(p: SceneParams): void {
    this.sceneMix = soundMix(p);
    this.mix = filterMix(this.sceneMix, this.parts);
    if (this.on) this.applyMix();
  }

  /** Overall loudness from 0 (silent) to 1. */
  setVolume(volume: number): void {
    this.volume = clamp(volume, 0, 1);
    const ctx = this.ctx;
    if (this.on && ctx && this.master) this.master.gain.setTargetAtTime(0.8 * this.volume, ctx.currentTime, 0.1);
  }

  /** Switches rain, wind, wildlife and thunder on or off. */
  setParts(parts: SoundParts): void {
    this.parts = { ...parts };
    this.mix = filterMix(this.sceneMix, this.parts);
    if (this.on) this.applyMix();
  }

  get currentMix(): SoundMix {
    return this.mix;
  }

  /** A roll of thunder after a strike: sooner, louder and with a sharp crack when it's close. */
  thunder(nearness: number): void {
    const ctx = this.ctx;
    if (!this.on || !this.parts.thunder || !ctx || !this.master || !this.brownNoise || !this.whiteNoise) return;
    const start = ctx.currentTime + lerp(2.8, 0.25, nearness) + rand(0, 0.3);
    const loudness = lerp(0.35, 1, nearness);

    // A main rumble and one or two later ones that roll on after it.
    const rumbles = 1 + Math.floor(rand(1, 3));
    for (let i = 0; i < rumbles; i++) {
      const t = start + (i === 0 ? 0 : rand(0.3, 1.3));
      const length = lerp(4.5, 3.2, nearness) + rand(0, 1.5);
      const peak = loudness * (i === 0 ? 1 : rand(0.4, 0.7));
      const src = ctx.createBufferSource();
      src.buffer = this.brownNoise;
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.frequency.setValueAtTime(lerp(260, 750, nearness), t);
      tone.frequency.exponentialRampToValueAtTime(80, t + length);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(peak, t + lerp(0.45, 0.06, nearness));
      gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
      src.connect(tone).connect(gain).connect(this.master);
      src.start(t, rand(0, this.brownNoise.duration - length - 0.2));
      src.stop(t + length + 0.1);
      src.onended = () => [src, tone, gain].forEach((n) => n.disconnect());
    }

    if (nearness > 0.6) {
      const src = ctx.createBufferSource();
      src.buffer = this.whiteNoise;
      const tone = ctx.createBiquadFilter();
      tone.type = 'highpass';
      tone.frequency.value = 1100;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.5 * nearness, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.4);
      src.connect(tone).connect(gain).connect(this.master);
      src.start(start, rand(0, 3));
      src.stop(start + 0.45);
      src.onended = () => [src, tone, gain].forEach((n) => n.disconnect());
    }
  }

  ngOnDestroy(): void {
    this.disable();
    void this.ctx?.close();
  }

  private readonly onVisibilityChange = () => {
    if (!this.on || !this.ctx) return;
    void (document.hidden ? this.ctx.suspend() : this.ctx.resume());
  };

  private build(): void {
    const ctx = new AudioContext();
    this.ctx = ctx;

    // Keeps loud thunder from clipping.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 4;
    limiter.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(limiter);

    this.whiteNoise = this.noiseBuffer(4, false);
    this.brownNoise = this.noiseBuffer(8, true);

    // Rain: steady hiss with a slow swell.
    const rain = this.loop(this.whiteNoise);
    const rainLow = ctx.createBiquadFilter();
    rainLow.type = 'highpass';
    rainLow.frequency.value = 450;
    this.rainTone = ctx.createBiquadFilter();
    this.rainTone.type = 'lowpass';
    this.rainTone.frequency.value = 5000;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    rain.connect(rainLow).connect(this.rainTone).connect(this.rainGain).connect(this.master);
    this.rainSwell = this.lfo(0.21, 0, this.rainGain.gain);

    // Wind: deep rumble whose pitch and loudness wander, for gusts.
    const wind = this.loop(this.brownNoise);
    this.windTone = ctx.createBiquadFilter();
    this.windTone.type = 'lowpass';
    this.windTone.frequency.value = 500;
    this.windTone.Q.value = 0.8;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    wind.connect(this.windTone).connect(this.windGain).connect(this.master);
    this.lfo(0.07, 260, this.windTone.frequency);
    this.windGusts = this.lfo(0.13, 0, this.windGain.gain);

    // Crickets: a few high, steady tones, pulsed into chirps by the scheduler.
    this.crickets = Array.from({ length: 3 }, () => {
      const osc = ctx.createOscillator();
      osc.frequency.value = rand(4200, 4900);
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const pan = ctx.createStereoPanner();
      pan.pan.value = rand(-0.8, 0.8);
      osc.connect(gain).connect(pan).connect(this.master!);
      osc.start();
      return { gain, period: rand(0.45, 0.9), pulses: Math.random() < 0.5 ? 3 : 4, volume: rand(0.5, 1), next: 0 };
    });
  }

  /** Noise that loops without a click: the end is blended into the start. */
  private noiseBuffer(seconds: number, brown: boolean): AudioBuffer {
    const ctx = this.ctx!;
    const length = Math.floor(seconds * ctx.sampleRate);
    const fade = Math.floor(0.05 * ctx.sampleRate);
    const raw = new Float32Array(length + fade);
    let last = 0;
    for (let i = 0; i < raw.length; i++) {
      const white = Math.random() * 2 - 1;
      if (brown) {
        last = (last + 0.02 * white) / 1.02;
        raw[i] = last * 3.5;
      } else {
        raw[i] = white;
      }
    }
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = i < fade ? raw[i] * (i / fade) + raw[length + i] * (1 - i / fade) : raw[i];
    }
    return buffer;
  }

  private loop(buffer: AudioBuffer): AudioBufferSourceNode {
    const src = this.ctx!.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.start();
    return src;
  }

  /** A slow wobble added onto an audio setting. Returns its depth control. */
  private lfo(rate: number, depth: number, target: AudioParam): GainNode {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.frequency.value = rate;
    const amount = ctx.createGain();
    amount.gain.value = depth;
    osc.connect(amount).connect(target);
    osc.start();
    return amount;
  }

  private applyMix(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const m = this.mix;
    // Swells stay smaller than the level itself, so silence stays silent.
    this.rainGain!.gain.setTargetAtTime(m.rain * 0.5, now, 0.8);
    this.rainSwell!.gain.setTargetAtTime(m.rain * 0.06, now, 0.8);
    this.rainTone!.frequency.setTargetAtTime(lerp(3500, 8000, m.rain), now, 0.8);
    this.windGain!.gain.setTargetAtTime(m.wind * 0.55, now, 1);
    this.windGusts!.gain.setTargetAtTime(m.wind * 0.25, now, 1);
    this.windTone!.frequency.setTargetAtTime(lerp(300, 900, m.wind), now, 1);
  }

  /** Runs every 100 ms and books the next few hundred milliseconds of chirps, songs and drips. */
  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const horizon = now + 0.3;
    const m = this.mix;

    for (const c of this.crickets) {
      if (m.crickets <= 0) {
        c.next = Math.max(c.next, now);
        continue;
      }
      while (c.next < horizon) {
        const t = Math.max(c.next, now);
        this.chirp(c, t);
        c.next = t + c.period * rand(0.85, 1.25);
      }
    }

    if (m.birds > 0 && now >= this.nextBird) {
      this.birdSong(now + 0.05);
      this.nextBird = now + rand(2.5, 7) / m.birds;
    }

    if (m.owl > 0 && now >= this.nextOwl) {
      this.owl(now + 0.05);
      this.nextOwl = now + rand(14, 30);
    }

    if (m.rain > 0) {
      while (this.nextDrip < horizon) {
        const t = Math.max(this.nextDrip, now);
        this.drip(t);
        this.nextDrip = t + rand(0.03, 0.12) / (0.4 + m.rain);
      }
    } else {
      this.nextDrip = now;
    }
  }

  private chirp(c: Cricket, t: number): void {
    const amp = 0.045 * this.mix.crickets * c.volume;
    const g = c.gain.gain;
    for (let i = 0; i < c.pulses; i++) {
      const s = t + i * 0.032;
      g.setValueAtTime(0, s);
      g.linearRampToValueAtTime(amp, s + 0.004);
      g.linearRampToValueAtTime(0, s + 0.02);
    }
  }

  /** A short phrase of rising and falling whistles. */
  private birdSong(t: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const pan = ctx.createStereoPanner();
    pan.pan.value = rand(-0.7, 0.7);
    osc.connect(gain).connect(pan).connect(this.master!);

    const base = rand(2600, 4200);
    const rising = Math.random() < 0.6;
    let s = t;
    const notes = Math.floor(rand(2, 6));
    for (let i = 0; i < notes; i++) {
      const length = rand(0.05, 0.12);
      const from = base * rand(0.85, 1.15);
      const to = from * (rising ? rand(1.15, 1.5) : rand(0.65, 0.85));
      osc.frequency.setValueAtTime(from, s);
      osc.frequency.exponentialRampToValueAtTime(to, s + length);
      gain.gain.setValueAtTime(0, s);
      gain.gain.linearRampToValueAtTime(0.035 * this.mix.birds, s + 0.01);
      gain.gain.linearRampToValueAtTime(0, s + length);
      s += length + rand(0.03, 0.09);
    }
    osc.start(t);
    osc.stop(s + 0.05);
    osc.onended = () => [osc, gain, pan].forEach((n) => n.disconnect());
  }

  /** "Hoo, hoo-hoo" from somewhere off to the side. */
  private owl(t: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const pan = ctx.createStereoPanner();
    pan.pan.value = rand(-0.9, 0.9);
    osc.connect(gain).connect(pan).connect(this.master!);
    const pitch = rand(340, 420);
    for (const [at, length] of [[0, 0.45], [0.75, 0.22], [1.05, 0.5]]) {
      const s = t + at;
      osc.frequency.setValueAtTime(pitch, s);
      osc.frequency.linearRampToValueAtTime(pitch * 0.88, s + length);
      gain.gain.setValueAtTime(0, s);
      gain.gain.linearRampToValueAtTime(0.06, s + 0.08);
      gain.gain.linearRampToValueAtTime(0, s + length);
    }
    osc.start(t);
    osc.stop(t + 1.7);
    osc.onended = () => [osc, gain, pan].forEach((n) => n.disconnect());
  }

  /** One raindrop tapping something nearby. */
  private drip(t: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoise!;
    const tone = ctx.createBiquadFilter();
    tone.type = 'bandpass';
    tone.frequency.value = rand(1800, 6000);
    tone.Q.value = rand(4, 10);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(rand(0.08, 0.25) * this.mix.rain, t + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    const pan = ctx.createStereoPanner();
    pan.pan.value = rand(-1, 1);
    src.connect(tone).connect(gain).connect(pan).connect(this.master!);
    src.start(t, rand(0, 3.5));
    src.stop(t + 0.05);
    src.onended = () => [src, tone, gain, pan].forEach((n) => n.disconnect());
  }
}

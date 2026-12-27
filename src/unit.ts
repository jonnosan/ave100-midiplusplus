/** The demo unit: a model of an AVE-100 with our firmware, answering the same messages. Its panel rules were read from the
 *  firmware and checked in an emulator; it holds none of Audota's code. It has no MIDI clock and no sound of its own. */
import { Simulator, answerMonitor } from "jtx-panel-kit/core/simulator";
import { AT, CC, NEWEST, DEFAULT_CHANNEL, FULL, chordChannel, monitor, u16 } from "./device.js";

const RAM = 0x20000000;
const S = AT.state - RAM;
const HOLD = 200; // loops of 10 ms
type RGB = readonly [number, number, number];
const OFF: RGB = [0, 0, 0], RED: RGB = [255, 0, 0], GREEN: RGB = [0, 255, 0], BLUE: RGB = [0, 0, 255], YELLOW: RGB = [255, 242, 0], ORANGE: RGB = [255, 48, 0];
interface Lamp { c: RGB; blink: number }

export class DemoUnit extends Simulator {
  readonly name = "Demo unit";
  private mem = new Uint8Array(0x40000);
  private table: Lamp[] = Array.from({ length: 28 }, () => ({ c: OFF, blink: 0 }));
  private phase = new Uint16Array(28);
  private held: number[] = [];
  private lastNote = -1;
  private age = HOLD;
  private tick = 0;
  private wrapDark = 0;
  channel: number = DEFAULT_CHANNEL;
  /** notes held on the chord channel, oldest first, three at most */
  chord: number[] = [];
  /** what CC 104 and 105 were last set to */
  sync = { loop: 0, echo: 0 };

  constructor() {
    super(10);
    this.switchOn();
  }

  /** As the unit comes up with its pads latching. */
  private switchOn() {
    this.mem.set([0, 0, 0, 6, 0, 1, 0, 0, 0, 1, 1], S);
    this.mem[S + 0xae] = this.mem[S + 0xaf] = 1;
    this.word(0x18, 2660);
    this.word(0x1a, 1230);
    this.word(0x1c, 900);
    this.word(0x1e, 1430);
    this.word(0x28, FULL);
    this.raw = [2660, 1230, 900, 1430];
  }
  private raw = [0, 0, 0, 0];
  private word(at: number, v?: number) {
    if (v !== undefined) {
      this.mem[S + at] = v & 255;
      this.mem[S + at + 1] = v >> 8;
    }
    return u16(this.mem, S + at);
  }
  private get(at: number) {
    return this.mem[S + at] ?? 0;
  }
  private put(at: number, v: number) {
    this.mem[S + at] = v;
  }
  /** 0 silent, 1 good, 2 high, 3 too high: the sound the demo singer makes */
  level(n: number) {
    this.put(8, n);
  }
  get guide() {
    return this.get(0) === 1 && this.get(4) === 1;
  }
  /** the note the voice should follow, or -1 */
  get target() {
    return this.held.length || this.age < HOLD ? this.lastNote : -1;
  }
  /** Somebody at the box turns a knob or presses a button there. */
  byHand(what: { knob: number; value: number } | { event: number }) {
    if ("event" in what) this.event(what.event);
    else this.turn(what.knob, what.value);
  }

  protected answer(m: Uint8Array) {
    if (m[4] === 5 && (m.length === 6 || (m.length === 7 && (m[5] ?? 16) < 16))) {
      if (m.length === 7) {
        this.channel = (m[5] as number) + 1;
        this.held = this.chord = [];
      }
      return Uint8Array.from([0xf0, 0x7d, 0x41, 0x56, 0x45, this.channel - 1, 0xf7]);
    }
    return answerMonitor(monitor, m, {
      info: [NEWEST, 1, 2, 0],
      memory: (a, n) => (a >= AT.state - 0x1000 && a >= RAM && a + n <= RAM + this.mem.length ? this.mem.subarray(a - RAM, a - RAM + n) : null),
      call: () => null,
    });
  }
  protected short(m: Uint8Array) {
    const kind = (m[0] ?? 0) >> 4, ch = ((m[0] ?? 0) & 15) + 1, n = m[1] ?? 0, v = m[2] ?? 0;
    const chords = chordChannel(this.channel);
    if (kind === 11 && (n === 123 || n === 120) && (ch === this.channel || ch === chords)) {
      this.chord = [];
      if (ch === this.channel) (this.held = []), (this.age = HOLD);
      return;
    }
    if (ch === chords && (kind === 8 || kind === 9)) {
      this.chord = this.chord.filter((k) => k !== n);
      if (kind === 9 && v) this.chord = [...this.chord, n].slice(-3);
      return;
    }
    if (ch !== this.channel) return;
    if (kind === 11) return this.controller(n, v);
    const had = this.held.length;
    if (kind === 8 || kind === 9) {
      this.held = this.held.filter((k) => k !== n);
      if (kind === 9 && v) this.held.push(n);
      if (this.held.length) this.lastNote = this.held[this.held.length - 1] ?? -1;
      else if (had) this.age = 0;
    }
  }
  private controller(n: number, v: number) {
    const scaled = Math.floor((v * FULL) / 127);
    const knob = ([CC.tune, CC.echo, CC.harmony, CC.reverb] as number[]).indexOf(n);
    if (knob >= 0) return this.turn(knob, scaled);
    if (n === CC.pitch || n === CC.effects) return this.pad(n - CC.pitch, v >= 64);
    if (n === CC.key && v <= 6) return this.event(v);
    if (n === CC.mode && v <= 2) return this.set(4, v);
    if (n === CC.scale && v <= 1) return this.put(0, v);
    if (n === CC.accidental && v <= 2) return this.put(5, v);
    if (n === CC.doubling && v <= 2) return this.put(1, v);
    if (n === CC.erase) return this.put(2, v ? 1 : 0);
    if (n === CC.feedback && v <= 3) return this.put(6, v);
    if (n === CC.recorder && v >= 1 && v <= 3) return this.event([8, 0x1f, 0x1e][v - 1] as number);
    if (n === CC.loopSync && (v <= 16 || v >= 64)) this.sync.loop = v >= 64 ? 4 : v;
    if (n === CC.echoSync && v <= 5) this.sync.echo = v;
  }
  private set(at: number, v: number) {
    if (this.get(at) === v) return;
    this.put(at, v);
    if (at === 4) this.put(0xf, v === 1 ? 0 : 10);
  }
  private pad(i: number, on: boolean) {
    if (this.get(0xac + i)) {
      if (i === 1) this.word(0x28, on ? FULL : 0);
      else (this.word(0x18, on ? (this.raw[0] ?? 0) : 0), this.word(0x1a, on ? (this.raw[1] ?? 0) : 0));
      return;
    }
    this.put(0xae + i, on ? 1 : 0);
    this.put(9 + i, on ? 1 : 0);
    if (i === 1) this.word(0x28, on ? FULL : 0);
  }
  /** Momentary or latching pads, as holding a pad at power-on chooses on the unit (for tests). */
  padsMomentary(on: boolean) {
    this.put(0xac, on ? 1 : 0);
    this.put(0xad, on ? 1 : 0);
  }

  private event(n: number) {
    if (n <= 6) {
      if (this.get(4) !== 1) this.put(3, 6 - n);
      else if (!this.guide && [0, 10].includes(this.get(0xf))) {
        this.put(0xf, 1);
        this.tick = 0;
      }
    }
    if (n === 7) this.put(6, (this.get(6) + 1) % 4);
    const r = this.get(0xb);
    if (n === 8) {
      this.put(0xb, [1, 2, 3, 2, 2][r] ?? 0);
      if (r === 0) (this.word(0x14, 0), this.word(0x16, 0));
      if (r === 1) (this.word(0x16, Math.max(1, this.word(0x14))), this.word(0x14, 0));
    }
    if (n === 0x1f && (r === 2 || r === 3)) this.put(0xb, 4);
    if (n === 0x1e && r >= 2) this.put(0xb, 0);
    const set: Record<number, [number, number, number?]> = {
      0x09: [0, 1], 0x14: [0, 0], 0x0a: [2, 0], 0x15: [2, 1], 0x0e: [1, 0], 0x0f: [1, 2], 0x18: [1, 1, 0], 0x19: [1, 1, 2],
      0x10: [5, 0], 0x11: [5, 2], 0x1a: [5, 1, 0], 0x1b: [5, 1, 2], 0x0c: [4, 2], 0x0d: [4, 0], 0x16: [4, 1, 0], 0x17: [4, 1, 2],
    };
    const s = set[n];
    if (!s || (s[2] !== undefined && this.get(s[0]) !== s[2])) return;
    this.put(s[0], s[1]);
    if (s[0] === 4) this.put(0xf, s[1] === 1 ? 0 : 10);
  }
  private turn(i: number, v: number) {
    const at = [0x18, 0x1c, 0x1a, 0x1e][i] ?? 0x18;
    this.raw[(at - 0x18) / 2] = v;
    this.word(at, v);
  }

  protected loop() {
    this.tick++;
    // the lights' driver runs before the drawing, so a change shows two loops later
    const f = AT.lights - RAM;
    this.table.forEach((l, n) => {
      const dark = l.blink > 0 && (this.phase[n] = ((this.phase[n] ?? 0) + 1) % (2 * l.blink)) >= l.blink;
      for (let k = 0; k < 3; k++) this.mem[f + 3 * n + k] = dark ? 0 : (l.c[k as 0 | 1 | 2] ?? 0);
    });
    if (!this.held.length && this.age < HOLD) this.age++;
    const k = this.get(0xf);
    if (this.get(4) === 1 && !this.guide && k >= 1 && k <= 9 && this.tick % 50 === 0) {
      this.put(0xf, k + 1);
      if (k === 8) (this.put(0x10, 9), this.put(0x11, 1)); // the demo singer sings in A minor
    }
    const r = this.get(0xb);
    if (r >= 1 && r <= 3 && this.tick % 10 === 0) {
      const p = this.word(0x14) + 1;
      if (r === 1) {
        this.word(0x14, p);
        if (p >= 0x294) (this.word(0x16, p), this.word(0x14, 0), this.put(0xb, 2));
      } else if (p >= this.word(0x16)) (this.word(0x14, 0), (this.wrapDark = 20));
      else this.word(0x14, p);
    }
    if (this.wrapDark) this.wrapDark--;
    this.draw();
  }
  private lamp(n: number, c: RGB, blink = 0) {
    const l = this.table[n];
    if (l && l.blink !== blink) this.phase[n] = 0;
    this.table[n] = { c, blink };
  }
  private draw() {
    const part = (c: RGB, p: number): RGB => [Math.floor(c[0] * p), Math.floor(c[1] * p), Math.floor(c[2] * p)];
    const pitch = this.get(9), fx = this.get(10) ? this.word(0x28) / FULL : 0;
    ([[YELLOW, 0x18, pitch], [[86, 240, 244], 0x1a, pitch], [[64, 171, 0], 0x1c, fx], [[137, 45, 203], 0x1e, fx]] as [RGB, number, number][]).forEach(([c, at, on], i) => {
      for (let j = 0; j < 4; j++) this.lamp(4 * i + j, part(c, (this.word(at) / FULL) * on));
    });
    const keys: { c: RGB; blink: number }[] = Array.from({ length: 7 }, () => ({ c: OFF, blink: 0 }));
    const show = (semitone: number, c: RGB, blink = 0) => {
      const names = [0, 2, 4, 5, 7, 9, 11];
      names.forEach((s, i) => {
        if (s === semitone || (!names.includes(semitone) && Math.abs(s - semitone) === 1)) keys[i] = { c, blink };
      });
    };
    const mode = this.get(4), k = this.get(0xf);
    if (this.guide) {
      if (this.target >= 0) show(this.target % 12, this.held.length ? ORANGE : BLUE);
    } else if (mode !== 1) keys[6 - this.get(3)] = { c: mode === 2 ? BLUE : ORANGE, blink: 0 };
    else if (k === 0) keys.fill({ c: RED, blink: 25 });
    else if (k === 1) keys[0] = { c: RED, blink: 15 };
    else if (k <= 8) for (let i = 0; i < k - 1; i++) keys[i] = { c: RED, blink: 0 };
    else show(this.get(0x10), this.get(0x11) ? BLUE : ORANGE, k === 9 ? 10 : 0);
    keys.forEach((l, i) => this.lamp(0x16 - i, l.c, l.blink));
    this.lamp(0x17, pitch ? BLUE : OFF);
    this.lamp(0x1a, part([255, 74, 16], fx));
    this.lamp(0x18, [OFF, YELLOW, ORANGE, RED][this.get(6)] ?? OFF);
    const r = this.get(0xb);
    this.lamp(0x19, r === 1 || r === 3 ? RED : r === 2 ? (this.wrapDark ? OFF : GREEN) : r === 4 ? BLUE : OFF, r === 4 ? 40 : 0);
    this.lamp(0x1b, [OFF, GREEN, YELLOW, RED][this.get(8)] ?? OFF);
  }
}

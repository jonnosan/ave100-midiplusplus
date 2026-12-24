/** The page's one source of truth: which unit, does it answer, what it last said, and what a hand is changing just now. */
import { useEffect, useReducer } from "preact/hooks";
import { holdUnit } from "../../kit/core/guards.js";
import { Log } from "../../kit/core/log.js";
import { MidiPorts, midiSupport, requestMidi, type Side } from "../../kit/core/midi.js";
import { Poller } from "../../kit/core/poller.js";
import { tap, type Port } from "../../kit/core/port.js";
import { Session } from "../../kit/core/session.js";
import type { Action, Control } from "../../kit/view/types.js";
import {
  CC, DEFAULT_CHANNEL, RECORDER, act, allOff, channelJob, chordChannel, control, controlChange, describer, featuresOf, note,
  parseSettings, percent, ping, read, readLights, readState, settingsOf, type Features, type PanelState,
} from "./device.js";
import { Singer } from "./sound.js";
import { DemoUnit } from "./unit.js";

export const VERSION = "1.0, 24 Dec 2026";
type Topic = "lights" | "state";

/** Shown while no unit answers: every knob down, no light, the switches at their middle or left. */
const REST = new Uint8Array(180);
REST.set([0, 1, 0, 6, 0, 1]);
const REMEMBER = "ave100-ports"; // the only thing this page keeps: the two port names

function remembered(): Partial<Record<Side, string>> {
  try {
    return JSON.parse(localStorage.getItem(REMEMBER) ?? "{}") as Partial<Record<Side, string>>;
  } catch {
    return {};
  }
}

export class Model {
  unit: DemoUnit | null = null;
  ports: MidiPorts | null = null;
  session: Session | null = null;
  private poller: Poller | null = null;
  private undo: (() => void)[] = [];
  lights: Uint8Array = new Uint8Array(84);
  bytes: Uint8Array = REST.slice();
  log = new Log(describer());
  message = "";
  /** the patch's build number, once it has answered */
  build = 0;
  channel: number = DEFAULT_CHANNEL;
  /** what this page last set CC 104 and 105 to: the unit can't report them, and both are off on a new connection */
  sync = { loop: 0, echo: 0 };
  /** what the hand says, until a reading that began after the unit took it */
  private hands = new Map<string, { v: number; settled: number }>();
  private readings = 0;
  private ears: Record<Topic, Set<() => void>> = { lights: new Set(), state: new Set() };
  readonly singer = new Singer(() => (this.unit && this.linked ? this.state : null), () => this.unit?.target ?? -1, (n) => this.unit?.level(n), () => this.unit?.chord ?? []);

  on(t: Topic, fn: () => void) {
    this.ears[t].add(fn);
    return () => void this.ears[t].delete(fn);
  }
  tell(t: Topic = "state") {
    for (const e of [...this.ears[t]]) e();
  }
  notice(text: string, ms = 5000) {
    this.message = text;
    this.tell();
    setTimeout(() => this.message === text && ((this.message = ""), this.tell()), ms);
  }
  get features(): Features | null {
    return featuresOf(this.build);
  }
  /** it answers and its build is one this page knows */
  get linked() {
    return this.session?.status.phase === "ready" && !!this.features;
  }
  get controllable() {
    return this.linked && !!this.features?.cc;
  }
  get state(): PanelState {
    return read(this.bytes);
  }

  demo() {
    this.stop();
    const u = new DemoUnit();
    u.start();
    this.unit = u;
    this.link(u);
  }
  /** Only from a click: the browser may ask for permission. */
  async connect() {
    this.stop();
    const can = midiSupport();
    if (!can.ok)
      return this.notice(can.reason === "insecure" ? "This page must be opened over https." : "This browser has no Web MIDI. Use Chrome or Edge on a computer.", 15000);
    let ports: MidiPorts;
    try {
      ports = new MidiPorts(await requestMidi(), remembered());
    } catch {
      return this.notice("The browser did not allow MIDI. Allow it for this site and try again.", 15000);
    }
    this.ports = ports;
    this.undo.push(
      ports.watch((link, back) => {
        if (link !== "open") this.session?.unplugged();
        if (back) this.session?.recheck();
        this.tell();
      }),
    );
    this.link(ports.port);
    // a port that names itself an AVE-100, if exactly one does; nothing but a ping goes out until it answers
    for (const side of ["input", "output"] as const) {
      const named = ports.ports(side).filter((p) => /AVE[-_]100/.test(p.name));
      if (!ports.chosen[side] && named.length === 1) void ports.choose(side, named[0]!.id);
    }
    if (ports.link !== "open") this.session?.unplugged();
    this.tell();
  }
  remember() {
    const c = this.ports?.chosen;
    try {
      localStorage.setItem(REMEMBER, JSON.stringify({ input: c?.input?.name, output: c?.output?.name }));
    } catch { /* private window: forgotten at reload */ }
  }

  private link(port: Port) {
    const s = new Session(tap(port, (d, m) => this.log.add(d, m)), ping, 500);
    this.session = s;
    // the kit's session only notes that the ping was answered, so read the build number as it goes by
    this.undo.push(port.listen((m) => {
      const b = ping.match(m);
      if (b !== undefined && b !== this.build) (this.build = b), this.tell();
    }));
    this.undo.push(holdUnit("ave100-unit", s.busy));
    let was = "";
    this.undo.push(
      s.subscribe((now) => {
        if (now.phase !== was) {
          was = now.phase;
          if (now.phase === "ready") void this.greet(s);
          else if (now.phase !== "checking") this.forget();
        }
        this.tell();
      }),
    );
    let turn = 0;
    this.poller = new Poller(
      s,
      [
        { every: 1, job: async (x) => {
          if (!this.features) return;
          const taking = this.state.recorder === 1 || this.state.recorder === 3;
          if (taking && turn++ % 10) return; // go easy on the unit during a take
          this.lights = await readLights(x);
          this.tell("lights");
        } },
        { every: 3, job: async (x) => {
          if (!this.features) return;
          const began = ++this.readings;
          const b = await readState(x);
          const changed = b.some((v, i) => v !== this.bytes[i] && (i < 0x14 || i > 0x15));
          this.bytes = b;
          let freed = false;
          for (const [k, h] of this.hands) if (began > h.settled) freed = this.hands.delete(k) || freed;
          if (changed || freed) this.tell();
        } },
      ],
      { gapMs: 30, retryMs: 1000, paused: () => document.hidden },
    );
    this.tell();
  }
  /** A unit that has just answered: its channel. Clock following is off again on a new connection. */
  private async greet(s: Session) {
    this.sync = { loop: 0, echo: 0 };
    this.channel = DEFAULT_CHANNEL;
    if (this.features?.channel) {
      try {
        this.channel = (await s.run(channelJob())) as number;
      } catch {
        return;
      }
    }
    this.tell();
  }
  private forget() {
    this.lights = new Uint8Array(84); // what it showed last may not be so any more
    this.bytes = REST.slice();
    this.playing.clear();
    this.hands.clear();
    this.tell("lights");
  }
  stop() {
    this.allNotesOff();
    this.singer.stop();
    this.poller?.stop();
    for (const f of this.undo.splice(0)) f();
    this.session?.close();
    this.ports?.close();
    this.unit?.close();
    this.unit = this.ports = this.session = this.poller = null;
    this.build = 0;
    this.channel = DEFAULT_CHANNEL;
    this.forget();
    this.tell();
  }

  value(c: Control): number {
    const h = this.hands.get(c.id);
    if (h) return h.v;
    const s = this.bytes;
    if (c.kind === "knob") return (s[c.state] ?? 0) | ((s[c.state + 1] ?? 0) << 8);
    return c.kind === "switch" || c.kind === "pad" ? (s[c.state] ?? 0) : 0;
  }
  act(id: string, a: Action) {
    const s = this.session;
    if (!s || !this.controllable) return;
    if (a.do === "set") this.hands.set(id, { v: a.value, settled: Infinity });
    const mine = this.hands.get(id);
    act(s, id, a, this.bytes, this.channel)
      .then(() => mine && (mine.settled = this.readings))
      .catch(() => {
        this.hands.delete(id);
        this.notice("That change was not sent: the unit is not ready.");
      });
    this.tell();
    this.tell("lights");
  }
  say(c: Control): string {
    const s = this.state;
    if (c.kind === "knob") return percent(this.value(c));
    if (c.kind === "pad") return this.value(c) ? "on" : "off";
    if (c.id === "feedback") return s.feedback ? `level ${s.feedback} of 3` : "off";
    if (c.id === "recorder") return RECORDER[s.recorder] ?? "";
    if (c.kind === "switch") {
      const v = this.value(c);
      return c.positions.find((p) => p.value === v)?.label || ({ doubling: "unison", mode: "KeyLearn", accidental: "natural" }[c.id] ?? "");
    }
    return "";
  }

  setSync(what: "loop" | "echo", value: number) {
    if (!this.linked || !this.features?.clock) return;
    this.sync[what] = value;
    this.session?.port.send(controlChange(this.channel, what === "loop" ? CC.loopSync : CC.echoSync, value));
    this.tell();
  }
  /** The unit writes this to its flash, so only on the owner's click. */
  async saveChannel(n: number) {
    const s = this.session;
    if (!s || !this.linked || !this.features?.channel) return;
    this.allNotesOff();
    try {
      this.channel = (await s.run(channelJob(n), { control: true })) as number;
      this.notice(`The unit is now on MIDI channel ${this.channel}, chords on ${chordChannel(this.channel)}.`);
    } catch {
      this.notice("The unit did not answer. It was not sent again: reconnect and see which channel it says.", 10000);
    }
    this.tell();
  }

  settingsText() {
    return JSON.stringify(settingsOf(this.bytes), null, 1);
  }
  /** Send a saved panel back, control by control, at the unit's pace. */
  async loadSettings(text: string) {
    let s;
    try {
      s = parseSettings(text);
    } catch (e) {
      return this.notice((e as Error).message);
    }
    const momentary = !!(this.bytes[0xac] || this.bytes[0xad]);
    for (const [id, v] of [...Object.entries(s.pads), ...Object.entries(s.knobs), ...Object.entries(s.switches)]) {
      if (!this.controllable) return this.notice("Stopped: the unit went away part way through.");
      const c = control(id);
      if (c.kind === "pad") {
        if (!momentary && v !== this.value(c)) this.act(id, { do: "down" });
      } else this.act(id, { do: "set", value: v });
      await new Promise((r) => setTimeout(r, 40));
    }
    this.notice(momentary ? "Sent. The pads are momentary, so they were left alone." : "Sent.");
  }

  /** notes this page holds down, as channel * 128 + note */
  playing = new Set<number>();
  isPlaying(n: number, chord = false) {
    return this.playing.has((chord ? chordChannel(this.channel) : this.channel) * 128 + n);
  }
  note(n: number, on: boolean, chord = false) {
    const ch = chord ? chordChannel(this.channel) : this.channel;
    if (!this.linked || this.playing.has(ch * 128 + n) === on) return;
    if (on) this.playing.add(ch * 128 + n);
    else this.playing.delete(ch * 128 + n);
    this.session?.port.send(note(ch, n, on));
    this.tell();
  }
  allNotesOff() {
    this.playing.clear();
    if (this.linked) {
      this.session?.port.send(allOff(this.channel));
      this.session?.port.send(allOff(chordChannel(this.channel)));
    }
    this.tell();
  }
  guide(on: boolean) {
    this.act("mode", { do: "set", value: on ? 1 : 0 });
    this.act("scale", { do: "set", value: on ? 1 : 0 });
  }
}
export const byId = control;

/** Draw again when that part of the model changes. */
export function useModel(m: Model, t: Topic = "state") {
  const [, again] = useReducer((n: number) => n + 1, 0);
  useEffect(() => m.on(t, () => again(0)), [m, t]);
}
